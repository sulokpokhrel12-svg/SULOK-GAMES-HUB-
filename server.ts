import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  db,
  runInTransaction,
  UPLOADS_PAYMENTS_DIR,
  UPLOADS_PUBLIC_DIR,
} from './src/server/db.ts';
import {
  isSmtpConfigured,
  sendOrderNotificationEmail,
  sendWalletNotificationEmail,
} from './src/server/mailer.ts';
import {
  detectImageExtensionFromBuffer,
  hashPassword,
  maskOrderCode,
  maskUid,
  safeResolveInDir,
  sanitizeCsvCell,
  signSessionToken,
  signSurpriseToken,
  verifyPassword,
  verifySessionToken,
  verifySurpriseToken,
  type SessionPayload,
} from './src/server/security.ts';
import { OCCUPATION_OPTIONS, type AdminRole, type OrderStatus } from './src/shared/types.ts';

dotenv.config();

interface AuthRequest extends Request {
  auth?: SessionPayload;
}

const VALID_STATUSES: readonly OrderStatus[] = [
  'Pending',
  'Verified',
  'Processing',
  'Completed',
  'Rejected',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function extractBearer(req: Request): SessionPayload | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  return verifySessionToken(token);
}

function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (session) req.auth = session;
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to your account to continue.' });
    return;
  }
  if (session.userId > 0) {
    const userRow = db
      .prepare('SELECT status FROM users WHERE id = ?')
      .get(session.userId) as { status?: string } | undefined;
    if (!userRow || userRow.status === 'suspended') {
      res.status(403).json({
        error: 'Your account has been suspended. Please contact SULOK GAMES HUB support.',
      });
      return;
    }
  }
  req.auth = session;
  next();
}

function resolveAdminRecord(email: string): { email: string; role: AdminRole; active: boolean } | null {
  const lower = email.trim().toLowerCase();
  const envAdmin = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const row = db
    .prepare('SELECT email, role, active FROM admins WHERE lower(email) = ?')
    .get(lower) as { email: string; role: string; active: number } | undefined;
  if (row) {
    return {
      email: row.email,
      role: row.role === 'staff_admin' ? 'staff_admin' : 'super_admin',
      active: Boolean(row.active),
    };
  }
  if (envAdmin && lower === envAdmin) {
    return { email: lower, role: 'super_admin', active: true };
  }
  return null;
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Administrator access required.' });
    return;
  }
  const record = resolveAdminRecord(session.email);
  if (record && !record.active) {
    res.status(403).json({ error: 'This administrator account has been deactivated.' });
    return;
  }
  session.adminRole = record?.role || session.adminRole || 'super_admin';
  req.auth = session;
  next();
}

function requireSuperAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAdmin(req, res, () => {
    if (req.auth?.adminRole !== 'super_admin') {
      res.status(403).json({
        error: 'Forbidden: Super Admin privileges are required for this action.',
      });
      return;
    }
    next();
  });
}

function logAdminLogin(
  email: string,
  adminRole: string,
  method: string,
  req: Request,
  status: 'success' | 'failed'
): void {
  try {
    const ip =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
        .split(',')[0]
        .trim()
        .slice(0, 64);
    db.prepare(
      `INSERT INTO admin_login_logs (admin_email, admin_role, method, ip_address, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(email.toLowerCase(), adminRole, method, ip, status, new Date().toISOString());

    if (status === 'success') {
      db.prepare('UPDATE admins SET last_login_at = ? WHERE lower(email) = lower(?)').run(
        new Date().toISOString(),
        email
      );
    }
  } catch (err) {
    console.error('Admin login log error:', err);
  }
}

function logAdminActivity(
  req: AuthRequest,
  action: string,
  targetType: string,
  targetId: string | number,
  details: string
): void {
  try {
    db.prepare(
      `INSERT INTO admin_activity_logs (
        admin_email, admin_role, action, target_type, target_id, details, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.auth?.email || 'system',
      req.auth?.adminRole || 'super_admin',
      action,
      targetType,
      String(targetId),
      details.slice(0, 500),
      new Date().toISOString()
    );
  } catch (err) {
    console.error('Admin activity log error:', err);
  }
}

function pushAdminNotification(
  type: string,
  title: string,
  message: string,
  orderCode: string | null = null
): void {
  try {
    db.prepare(
      `INSERT INTO admin_notifications (type, title, message, order_code, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(type, title, message, orderCode, new Date().toISOString());
  } catch (err) {
    console.error('Admin notification error:', err);
  }
}

function mapUserRow(row: Record<string, unknown>) {
  const role = row.role === 'admin' ? ('admin' as const) : ('customer' as const);
  const adminRec = role === 'admin' ? resolveAdminRecord(String(row.email)) : null;
  return {
    id: Number(row.id),
    uid: String(row.uid),
    email: String(row.email),
    fullName: String(row.full_name),
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    country: String(row.country || 'Nepal'),
    phone: String(row.phone || ''),
    occupation: String(row.occupation || 'Gamer'),
    role,
    adminRole: adminRec?.role,
    status: row.status === 'suspended' ? ('suspended' as const) : ('active' as const),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    profileComplete: Boolean(row.profile_complete),
    createdAt: String(row.created_at),
  };
}

function generateCode(prefix: string): string {
  const year = new Date().getFullYear();
  const hex = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${hex}`;
}

function ensureWallet(userId: number): {
  id: number;
  user_id: number;
  balance_npr: number;
  total_deposits_npr: number;
  total_spent_npr: number;
  created_at: string;
  updated_at: string;
} {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO wallets (user_id, balance_npr, total_deposits_npr, total_spent_npr, created_at, updated_at)
     VALUES (?, 0, 0, 0, ?, ?)`
  ).run(userId, now, now);
  return db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId) as {
    id: number;
    user_id: number;
    balance_npr: number;
    total_deposits_npr: number;
    total_spent_npr: number;
    created_at: string;
    updated_at: string;
  };
}

function mapDepositRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    depositCode: String(row.deposit_code),
    userId: Number(row.user_id),
    userName: String(row.user_name),
    userEmail: String(row.user_email),
    amountNpr: Number(row.amount_npr),
    transactionRef: String(row.transaction_ref),
    screenshotUrl: row.screenshot_filename
      ? `/api/uploads/payments/${encodeURIComponent(String(row.screenshot_filename))}`
      : '',
    status: String(row.status) as 'Pending' | 'Approved' | 'Rejected',
    rejectionReason: String(row.rejection_reason || ''),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapWalletTxRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    txCode: String(row.tx_code),
    walletId: Number(row.wallet_id),
    userId: Number(row.user_id),
    userName: row.user_name ? String(row.user_name) : undefined,
    userEmail: row.user_email ? String(row.user_email) : undefined,
    type: String(row.type) as 'Deposit' | 'Purchase' | 'Refund' | 'Admin Credit' | 'Admin Debit',
    amountNpr: Number(row.amount_npr),
    previousBalance: Number(row.previous_balance),
    newBalance: Number(row.new_balance),
    status: String(row.status) as 'Completed' | 'Pending' | 'Rejected',
    referenceId: String(row.reference_id || ''),
    reason: String(row.reason || ''),
    adminEmail: row.admin_email ? String(row.admin_email) : null,
    createdAt: String(row.created_at),
  };
}

function mapOrderRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    orderCode: String(row.order_code),
    userId: row.user_id !== null && row.user_id !== undefined ? Number(row.user_id) : null,
    categorySlug: String(row.category_slug),
    gameName: String(row.game_name),
    productId: Number(row.product_id),
    packageName: String(row.package_name),
    playerUid: String(row.player_uid),
    playerName: row.player_name ? String(row.player_name) : null,
    serverRegion: row.server_region ? String(row.server_region) : null,
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone || ''),
    customerEmail: String(row.customer_email),
    originalAmount: Number(row.original_amount),
    discountAmount: Number(row.discount_amount),
    payableAmount: Number(row.payable_amount),
    paymentMethod: row.payment_method === 'Wallet' ? ('Wallet' as const) : ('eSewa' as const),
    refunded: Boolean(row.refunded),
    status: String(row.status) as OrderStatus,
    archived: Boolean(row.archived),
    adminNotes: String(row.admin_notes || ''),
    transactionRef: String(row.transaction_ref || ''),
    screenshotUrl: row.screenshot_filename
      ? `/api/uploads/payments/${encodeURIComponent(String(row.screenshot_filename))}`
      : '',
    paymentStatus: String(row.verification_status || 'Pending'),
    rejectionReason: String(row.rejection_reason || ''),
    verifiedBy: row.verified_by ? String(row.verified_by) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapProductRow(p: Record<string, unknown>) {
  const avail = String(p.availability || 'in_stock');
  return {
    id: Number(p.id),
    categorySlug: String(p.category_slug),
    name: String(p.name),
    amountLabel: String(p.amount_label),
    description: String(p.description || ''),
    imageUrl: String(p.image_url || ''),
    availability:
      avail === 'out_of_stock' || avail === 'limited'
        ? (avail as 'out_of_stock' | 'limited')
        : ('in_stock' as const),
    priceNpr: Number(p.price_npr),
    badge: p.badge ? String(p.badge) : null,
    discountEligible: Boolean(p.discount_eligible),
    active: Boolean(p.active),
    sortOrder: Number(p.sort_order),
  };
}

function mapSettingsRow(settingsRow: Record<string, unknown>) {
  return {
    siteName: String(settingsRow.site_name),
    tagline: String(settingsRow.tagline),
    logoUrl: String(settingsRow.logo_url || ''),
    heroBannerUrl: String(settingsRow.hero_banner_url),
    announcement: String(settingsRow.announcement),
    esewaQrUrl: String(settingsRow.esewa_qr_url || ''),
    esewaEnabled: settingsRow.esewa_enabled !== undefined ? Boolean(settingsRow.esewa_enabled) : true,
    paymentInstructions: String(settingsRow.payment_instructions),
    contactEmail: String(settingsRow.contact_email),
    whatsappNumber: String(settingsRow.whatsapp_number || ''),
    whatsappUrl: String(settingsRow.whatsapp_url),
    facebookUrl: String(settingsRow.facebook_url),
    tiktokUrl: String(settingsRow.tiktok_url),
    supportInfo: String(settingsRow.support_info || ''),
    maintenanceMode: Boolean(settingsRow.maintenance_mode),
    maintenanceMessage: String(settingsRow.maintenance_message || ''),
  };
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Public uploaded assets (logo, banners, eSewa QR, product images)
  app.get('/uploads/public/:filename', (req, res) => {
    const resolved = safeResolveInDir(UPLOADS_PUBLIC_DIR, req.params.filename || '');
    if (!resolved) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // Protected payment screenshot download (Admin or Order Owner only)
  app.get('/api/uploads/payments/:filename', requireAuth, (req: AuthRequest, res) => {
    const filename = req.params.filename || '';
    const resolved = safeResolveInDir(UPLOADS_PAYMENTS_DIR, filename);
    if (!resolved) {
      res.status(404).json({ error: 'Payment proof not found' });
      return;
    }

    if (req.auth!.role !== 'admin') {
      const baseName = path.basename(resolved);
      const ownedOrder = db
        .prepare(
          `SELECT o.id FROM payments p
           INNER JOIN orders o ON o.id = p.order_id
           WHERE p.screenshot_filename = ?
             AND (o.user_id = ? OR lower(o.customer_email) = lower(?))
           LIMIT 1`
        )
        .get(baseName, req.auth!.userId, req.auth!.email);

      const ownedDeposit = !ownedOrder
        ? db
            .prepare(
              `SELECT id FROM deposit_requests
               WHERE screenshot_filename = ?
                 AND (user_id = ? OR lower(user_email) = lower(?))
               LIMIT 1`
            )
            .get(baseName, req.auth!.userId, req.auth!.email)
        : null;

      if (!ownedOrder && !ownedDeposit) {
        res.status(403).json({ error: 'Forbidden: You cannot view this payment proof.' });
        return;
      }
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // --- AUTH ROUTES ---
  app.post('/api/auth/register', (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const ageRaw = Number(body.age);
      const country = String(body.country || '').trim();
      const occupation = String(body.occupation || '').trim();

      if (fullName.length < 2 || fullName.length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }
      if (!Number.isInteger(ageRaw) || ageRaw < 10 || ageRaw > 120) {
        res.status(400).json({ error: 'Please enter a valid age (10–120).' });
        return;
      }
      if (country.length < 2 || country.length > 60) {
        res.status(400).json({ error: 'Please enter your country.' });
        return;
      }
      if (!(OCCUPATION_OPTIONS as readonly string[]).includes(occupation)) {
        res.status(400).json({ error: 'Please select a valid occupation.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const uid = `usr_${crypto.randomUUID().replace(/-/g, '')}`;
      const passwordHash = hashPassword(password);
      const now = new Date().toISOString();

      const result = db
        .prepare(
          `INSERT INTO users (
            uid, email, password_hash, full_name, age, country, phone, occupation,
            role, status, profile_complete, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 'customer', 'active', 1, ?, ?)`
        )
        .run(uid, email, passwordHash, fullName, ageRaw, country, occupation, now, now);

      const userRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
      const user = mapUserRow(userRow);
      const token = signSessionToken({
        uid: user.uid,
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      pushAdminNotification(
        'NEW_CUSTOMER',
        'New Customer Registered',
        `${user.fullName} (${user.email}) created a new account from ${user.country}.`
      );

      res.status(201).json({ token, user });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Failed to create account.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db
        .prepare('SELECT * FROM users WHERE lower(email) = ?')
        .get(email) as Record<string, unknown> | undefined;
      if (!row || !row.password_hash || !verifyPassword(password, String(row.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (row.status === 'suspended') {
        res.status(403).json({
          error: 'This account is currently suspended. Contact support for assistance.',
        });
        return;
      }

      const user = mapUserRow(row);
      const token = signSessionToken({
        uid: user.uid,
        userId: user.id,
        email: user.email,
        role: user.role,
        adminRole: user.adminRole,
      });
      res.json({ token, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Sign-in failed.' });
    }
  });

  app.post('/api/auth/google', (_req, res) => {
    res.status(403).json({
      error: 'Google Sign-In is disabled. Please sign in with your email and password.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    if (req.auth!.userId === 0 && req.auth!.role === 'admin') {
      res.json({
        user: {
          id: 0,
          uid: req.auth!.uid,
          email: req.auth!.email,
          fullName: 'SULOK GAMES HUB Admin',
          age: null,
          country: 'Nepal',
          phone: '',
          occupation: 'Business Owner',
          role: 'admin',
          adminRole: req.auth!.adminRole || 'super_admin',
          status: 'active',
          avatarUrl: null,
          profileComplete: true,
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }

    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    res.json({ user: mapUserRow(row) });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthRequest, res) => {
    try {
      if (req.auth!.userId === 0) {
        res.status(400).json({ error: 'System admin session does not have a customer profile.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const fullName = String(body.fullName || '').trim();
      const ageRaw = Number(body.age);
      const country = String(body.country || '').trim();
      const occupation = String(body.occupation || '').trim();

      if (fullName.length < 2 || fullName.length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }
      if (!Number.isInteger(ageRaw) || ageRaw < 10 || ageRaw > 120) {
        res.status(400).json({ error: 'Please enter a valid age (10–120).' });
        return;
      }
      if (country.length < 2 || country.length > 60) {
        res.status(400).json({ error: 'Please enter your country.' });
        return;
      }
      if (!(OCCUPATION_OPTIONS as readonly string[]).includes(occupation)) {
        res.status(400).json({ error: 'Please select a valid occupation.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE users
         SET full_name = ?, age = ?, country = ?, occupation = ?, profile_complete = 1, updated_at = ?
         WHERE id = ?`
      ).run(fullName, ageRaw, country, occupation, now, req.auth!.userId);

      const updated = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(req.auth!.userId) as Record<string, unknown>;
      res.json({ user: mapUserRow(updated) });
    } catch (err) {
      console.error('Profile update error:', err);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // --- ADMIN AUTH & BOOTSTRAP ROUTES ---
  app.get('/api/admin/auth-status', (_req, res) => {
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const claimedRow = db
      .prepare('SELECT id FROM admins WHERE passcode_hash IS NOT NULL LIMIT 1')
      .get();
    res.json({
      envPasscodeSet,
      claimed: Boolean(claimedRow),
    });
  });

  app.post('/api/admin/claim-passcode', (req, res) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        res.status(403).json({
          error: 'Admin passcode is managed via server Secrets. Please enter it to sign in.',
        });
        return;
      }

      const alreadyClaimed = db
        .prepare('SELECT id FROM admins WHERE passcode_hash IS NOT NULL LIMIT 1')
        .get();
      if (alreadyClaimed) {
        res.status(403).json({
          error: 'Admin access has already been claimed. Sign in with your admin passcode.',
        });
        return;
      }

      const passcode = String((req.body as Record<string, unknown>).passcode || '');
      if (passcode.length < 6 || passcode.length > 128) {
        res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
        return;
      }

      const hashed = hashPassword(passcode);
      const primaryEmail =
        process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'sulokpokhrel12@gmail.com';
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO admins (email, name, passcode_hash, role, active, created_at)
         VALUES (?, 'Super Admin', ?, 'super_admin', 1, ?)
         ON CONFLICT(email) DO UPDATE SET passcode_hash = excluded.passcode_hash`
      ).run(primaryEmail, hashed, now);

      logAdminLogin(primaryEmail, 'super_admin', 'passcode_claim', req, 'success');

      const token = signSessionToken({
        uid: 'admin_console',
        userId: 0,
        email: primaryEmail,
        role: 'admin',
        adminRole: 'super_admin',
      });

      res.json({
        token,
        user: {
          id: 0,
          uid: 'admin_console',
          email: primaryEmail,
          fullName: 'SULOK GAMES HUB Super Admin',
          age: null,
          country: 'Nepal',
          phone: '',
          occupation: 'Business Owner',
          role: 'admin' as const,
          adminRole: 'super_admin' as const,
          status: 'active' as const,
          avatarUrl: null,
          profileComplete: true,
          createdAt: now,
        },
      });
    } catch (err) {
      console.error('Claim admin error:', err);
      res.status(500).json({ error: 'Failed to initialize admin passcode.' });
    }
  });

  app.post('/api/admin/verify-passcode', (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const passcode = String(body.passcode || '');
      const requestedEmail = String(body.username || body.email || '').trim().toLowerCase();
      if (!requestedEmail || !passcode) {
        res.status(400).json({ error: 'Admin username and passcode are required.' });
        return;
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      const matched = db
        .prepare('SELECT email, name, role, active, passcode_hash FROM admins WHERE lower(email) = ?')
        .get(requestedEmail) as
        | { email: string; name: string; role: string; active: number; passcode_hash: string | null }
        | undefined;

      if (!matched || !matched.active) {
        logAdminLogin(requestedEmail, 'unknown', 'passcode', req, 'failed');
        res.status(401).json({ error: 'Invalid admin username or passcode.' });
        return;
      }

      const adminEmail = matched.email;
      const adminName = matched.name || 'Admin';
      const adminRole: AdminRole = matched.role === 'staff_admin' ? 'staff_admin' : 'super_admin';
      let valid = false;

      if (matched.passcode_hash) {
        valid = verifyPassword(passcode, matched.passcode_hash);
      } else if (envPasscode && adminRole === 'super_admin') {
        valid = constantTimeStringMatch(passcode, envPasscode);
      }

      if (!valid) {
        logAdminLogin(adminEmail, adminRole, 'passcode', req, 'failed');
        res.status(401).json({ error: 'Invalid admin username or passcode.' });
        return;
      }

      logAdminLogin(adminEmail, adminRole, 'passcode', req, 'success');

      const token = signSessionToken({
        uid: 'admin_console',
        userId: 0,
        email: adminEmail,
        role: 'admin',
        adminRole,
      });

      res.json({
        token,
        user: {
          id: 0,
          uid: 'admin_console',
          email: adminEmail,
          fullName: adminName,
          age: null,
          country: 'Nepal',
          phone: '',
          occupation: 'Business Owner',
          role: 'admin' as const,
          adminRole,
          status: 'active' as const,
          avatarUrl: null,
          profileComplete: true,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.error('Verify admin passcode error:', err);
      res.status(500).json({ error: 'Admin verification failed.' });
    }
  });

  // --- PUBLIC STOREFRONT ROUTES ---
  app.get('/api/storefront', (_req, res) => {
    try {
      const categories = db
        .prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort_order ASC, id ASC')
        .all()
        .map((c: Record<string, unknown>) => ({
          id: Number(c.id),
          slug: String(c.slug),
          name: String(c.name),
          currencyName: String(c.currency_name),
          tagline: String(c.tagline),
          bannerUrl: String(c.banner_url),
          requiresServer: Boolean(c.requires_server),
          requiresPlayerName: Boolean(c.requires_player_name),
          uidLabel: String(c.uid_label),
          active: Boolean(c.active),
          sortOrder: Number(c.sort_order),
        }));

      const products = db
        .prepare('SELECT * FROM products WHERE active = 1 ORDER BY sort_order ASC, price_npr ASC')
        .all()
        .map(mapProductRow);

      const settingsRow = db
        .prepare('SELECT * FROM website_settings WHERE id = 1')
        .get() as Record<string, unknown>;
      const discountRow = db
        .prepare('SELECT * FROM discount_settings WHERE id = 1')
        .get() as Record<string, unknown>;

      res.json({
        categories,
        products,
        settings: mapSettingsRow(settingsRow),
        discountSettings: {
          enabled: Boolean(discountRow.enabled),
          minAmount: Number(discountRow.min_amount),
          maxAmount: Number(discountRow.max_amount),
        },
      });
    } catch (err) {
      console.error('Storefront load error:', err);
      res.status(500).json({ error: 'Failed to load storefront data.' });
    }
  });

  app.get('/api/orders/recent', (_req, res) => {
    try {
      const rows = db
        .prepare(
          `SELECT order_code, game_name, package_name, status, created_at
           FROM orders
           WHERE archived = 0
           ORDER BY id DESC
           LIMIT 12`
        )
        .all() as Array<Record<string, unknown>>;

      res.json({
        orders: rows.map((r) => ({
          maskedOrderCode: maskOrderCode(String(r.order_code)),
          gameName: String(r.game_name),
          packageName: String(r.package_name),
          status: String(r.status) as OrderStatus,
          createdAt: String(r.created_at),
        })),
      });
    } catch (err) {
      console.error('Recent orders error:', err);
      res.status(500).json({ error: 'Failed to load recent orders.' });
    }
  });

  app.get('/api/orders/track/:orderCode', optionalAuth, (req: AuthRequest, res) => {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({ error: 'Please enter an Order ID.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           WHERE upper(o.order_code) = ?
           LIMIT 1`
        )
        .get(orderCode) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: `No order found matching ID "${orderCode}".` });
        return;
      }

      const isOwnerOrAdmin =
        req.auth &&
        (req.auth.role === 'admin' ||
          (row.user_id && Number(row.user_id) === req.auth.userId) ||
          String(row.customer_email).toLowerCase() === req.auth.email.toLowerCase());

      if (isOwnerOrAdmin) {
        res.json({ order: mapOrderRow(row), fullAccess: true });
        return;
      }

      res.json({
        order: {
          orderCode: String(row.order_code),
          gameName: String(row.game_name),
          packageName: String(row.package_name),
          playerUid: maskUid(String(row.player_uid)),
          originalAmount: Number(row.original_amount),
          discountAmount: Number(row.discount_amount),
          payableAmount: Number(row.payable_amount),
          status: String(row.status) as OrderStatus,
          paymentStatus: String(row.verification_status || 'Pending'),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
        },
        fullAccess: false,
      });
    } catch (err) {
      console.error('Track order error:', err);
      res.status(500).json({ error: 'Order tracking lookup failed.' });
    }
  });

  // Server-authoritative surprise discount roll (Login required)
  app.post('/api/discounts/roll', requireAuth, (req, res) => {
    try {
      const productId = Number((req.body as Record<string, unknown>).productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ error: 'Invalid product selected.' });
        return;
      }

      const product = db
        .prepare('SELECT id, price_npr, discount_eligible, active, availability FROM products WHERE id = ?')
        .get(productId) as
        | { id: number; price_npr: number; discount_eligible: number; active: number; availability: string }
        | undefined;

      if (!product || !product.active || product.availability === 'out_of_stock') {
        res.status(404).json({ error: 'Product is not available right now.' });
        return;
      }

      const settings = db
        .prepare('SELECT enabled, min_amount, max_amount FROM discount_settings WHERE id = 1')
        .get() as { enabled: number; min_amount: number; max_amount: number };

      if (!settings.enabled || !product.discount_eligible) {
        res.json({
          eligible: false,
          discountAmount: 0,
          finalAmount: product.price_npr,
          surpriseToken: null,
        });
        return;
      }

      const minD = Math.max(1, Math.min(settings.min_amount, settings.max_amount));
      const maxD = Math.max(minD, settings.max_amount);
      const rawDiscount = crypto.randomInt(0, 2) === 0 ? minD : maxD;
      const safeDiscount = Math.max(0, Math.min(rawDiscount, product.price_npr - 1));
      const finalAmount = Math.max(1, product.price_npr - safeDiscount);
      const surpriseToken = signSurpriseToken(product.id, safeDiscount);

      res.json({
        eligible: true,
        discountAmount: safeDiscount,
        finalAmount,
        surpriseToken,
      });
    } catch (err) {
      console.error('Discount roll error:', err);
      res.status(500).json({ error: 'Could not calculate reward.' });
    }
  });

  // Order Submission (STRICT LOGIN REQUIRED — supports eSewa QR and SULOK Wallet Balance)
  app.post('/api/orders', requireAuth, upload.single('screenshot'), (req: AuthRequest, res) => {
    let screenshotDiskPath: string | null = null;
    try {
      const siteCfg = db
        .prepare('SELECT esewa_enabled, maintenance_mode, maintenance_message FROM website_settings WHERE id = 1')
        .get() as { esewa_enabled: number; maintenance_mode: number; maintenance_message: string };

      if (siteCfg.maintenance_mode) {
        res.status(503).json({
          error:
            siteCfg.maintenance_message ||
            'SULOK GAMES HUB is in maintenance mode. Top-ups are temporarily paused.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const paymentMethod = body.paymentMethod === 'Wallet' ? 'Wallet' : 'eSewa';
      const productId = Number(body.productId);
      const playerUid = String(body.playerUid || '').trim();
      const playerName = String(body.playerName || '').trim();
      const serverRegion = String(body.serverRegion || '').trim();
      const customerName = String(body.customerName || '').trim();
      const customerEmail = String(body.customerEmail || req.auth!.email).trim().toLowerCase();
      const transactionRef = String(body.transactionRef || '').trim();
      const idempotencyKey = String(body.idempotencyKey || '').trim();
      const surpriseToken = String(body.surpriseToken || '').trim();

      if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ error: 'Please select a valid package.' });
        return;
      }
      if (playerUid.length < 3 || playerUid.length > 60) {
        res.status(400).json({ error: 'Please enter a valid Player UID / User ID.' });
        return;
      }
      if (customerName.length < 2 || customerName.length > 80) {
        res.status(400).json({ error: 'Please enter your name.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (idempotencyKey.length < 8 || idempotencyKey.length > 80) {
        res.status(400).json({ error: 'Invalid submission key. Please refresh and try again.' });
        return;
      }

      if (paymentMethod === 'eSewa') {
        if (!siteCfg.esewa_enabled) {
          res.status(400).json({
            error: 'eSewa payments are currently paused by the administrator. Please use Wallet Balance or check back shortly.',
          });
          return;
        }
        if (transactionRef.length < 4 || transactionRef.length > 64) {
          res.status(400).json({ error: 'Please enter your eSewa Transaction Reference ID.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Please upload your eSewa payment screenshot.' });
          return;
        }
      } else {
        if (req.auth!.userId <= 0) {
          res.status(403).json({ error: 'Please sign in with a customer account to pay via wallet balance.' });
          return;
        }
      }

      let screenshotFilename = '';
      if (paymentMethod === 'eSewa' && req.file) {
        const imgExt = detectImageExtensionFromBuffer(req.file.buffer);
        if (!imgExt) {
          res.status(400).json({
            error: 'Invalid screenshot file. Only PNG, JPG, or WEBP images are accepted.',
          });
          return;
        }
        screenshotFilename = `pay_${crypto.randomUUID().replace(/-/g, '')}${imgExt}`;
        screenshotDiskPath = path.join(UPLOADS_PAYMENTS_DIR, screenshotFilename);
        fs.writeFileSync(screenshotDiskPath, req.file.buffer);
      }

      const product = db
        .prepare(
          `SELECT p.*, c.name AS game_name, c.requires_server
           FROM products p
           INNER JOIN categories c ON c.slug = p.category_slug
           WHERE p.id = ? AND p.active = 1 AND c.active = 1`
        )
        .get(productId) as Record<string, unknown> | undefined;

      if (!product || product.availability === 'out_of_stock') {
        if (screenshotDiskPath && fs.existsSync(screenshotDiskPath)) fs.unlinkSync(screenshotDiskPath);
        res.status(404).json({ error: 'Selected package is currently out of stock or unavailable.' });
        return;
      }

      if (Boolean(product.requires_server) && serverRegion.length < 2) {
        if (screenshotDiskPath && fs.existsSync(screenshotDiskPath)) fs.unlinkSync(screenshotDiskPath);
        res.status(400).json({ error: 'Server / Zone ID is required for this game.' });
        return;
      }

      const originalAmount = Number(product.price_npr);
      let discountAmount = 0;

      if (surpriseToken && Boolean(product.discount_eligible)) {
        const settings = db
          .prepare('SELECT enabled FROM discount_settings WHERE id = 1')
          .get() as { enabled: number };
        if (settings.enabled) {
          const verifiedDiscount = verifySurpriseToken(surpriseToken, productId);
          if (verifiedDiscount !== null) {
            discountAmount = Math.max(0, Math.min(verifiedDiscount, originalAmount - 1));
          }
        }
      }

      const payableAmount = Math.max(1, originalAmount - discountAmount);
      const orderCode = generateCode('SGH');
      const now = new Date().toISOString();
      const userId = req.auth!.userId > 0 ? req.auth!.userId : null;
      let txRefToRecord = transactionRef;

      try {
        runInTransaction(() => {
          const existingOrder = db
            .prepare('SELECT order_code FROM orders WHERE idempotency_key = ?')
            .get(idempotencyKey) as { order_code: string } | undefined;
          if (existingOrder) {
            const err = new Error('DUPLICATE_ORDER') as Error & { code?: string; orderCode?: string };
            err.code = 'DUPLICATE_ORDER';
            err.orderCode = existingOrder.order_code;
            throw err;
          }

          if (paymentMethod === 'Wallet') {
            const wallet = ensureWallet(req.auth!.userId);
            if (wallet.balance_npr < payableAmount) {
              const err = new Error('INSUFFICIENT_BALANCE') as Error & { code?: string };
              err.code = 'INSUFFICIENT_BALANCE';
              throw err;
            }
            const deductRes = db
              .prepare(
                `UPDATE wallets
                 SET balance_npr = balance_npr - ?, total_spent_npr = total_spent_npr + ?, updated_at = ?
                 WHERE id = ? AND balance_npr >= ?`
              )
              .run(payableAmount, payableAmount, now, wallet.id, payableAmount);

            if (deductRes.changes !== 1) {
              const err = new Error('INSUFFICIENT_BALANCE') as Error & { code?: string };
              err.code = 'INSUFFICIENT_BALANCE';
              throw err;
            }

            const prevBalance = wallet.balance_npr;
            const newBalance = prevBalance - payableAmount;
            const walletTxCode = generateCode('WTX');
            txRefToRecord = `WALLET-${walletTxCode}`;

            db.prepare(
              `INSERT INTO wallet_transactions (
                tx_code, wallet_id, user_id, type, amount_npr, previous_balance,
                new_balance, status, reference_id, reason, admin_email, created_at
              ) VALUES (?, ?, ?, 'Purchase', ?, ?, ?, 'Completed', ?, ?, NULL, ?)`
            ).run(
              walletTxCode,
              wallet.id,
              req.auth!.userId,
              payableAmount,
              prevBalance,
              newBalance,
              orderCode,
              `Top-up purchase: ${product.name} (${product.game_name})`,
              now
            );
          }

          const orderInsert = db
            .prepare(
              `INSERT INTO orders (
                order_code, idempotency_key, user_id, category_slug, game_name, product_id,
                package_name, player_uid, player_name, server_region, customer_name,
                customer_phone, customer_email, original_amount, discount_amount,
                payable_amount, payment_method, refunded, status, archived, admin_notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 0, 'Pending', 0, '', ?, ?)`
            )
            .run(
              orderCode,
              idempotencyKey,
              userId,
              String(product.category_slug),
              String(product.game_name),
              productId,
              String(product.name),
              playerUid,
              playerName || null,
              serverRegion || null,
              customerName,
              customerEmail,
              originalAmount,
              discountAmount,
              payableAmount,
              paymentMethod,
              now,
              now
            );

          const orderId = Number(orderInsert.lastInsertRowid);

          db.prepare(
            `INSERT INTO payments (
              order_id, order_code, method, transaction_ref, screenshot_filename,
              amount_npr, verification_status, rejection_reason, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)`
          ).run(
            orderId,
            orderCode,
            paymentMethod,
            txRefToRecord,
            screenshotFilename,
            payableAmount,
            paymentMethod === 'Wallet' ? 'Verified' : 'Pending',
            now
          );

          if (discountAmount > 0) {
            db.prepare(
              `INSERT INTO discount_logs (
                order_code, product_id, product_name, original_price,
                discount_amount, final_price, customer_email, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              orderCode,
              productId,
              String(product.name),
              originalAmount,
              discountAmount,
              payableAmount,
              customerEmail,
              now
            );
          }

          db.prepare(
            `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, 'info', 0, ?)`
          ).run(
            userId,
            customerEmail,
            orderCode,
            paymentMethod === 'Wallet'
              ? 'Order Paid via Wallet — Processing Queue'
              : 'Order Submitted — Pending Verification',
            paymentMethod === 'Wallet'
              ? `Order ${orderCode} (${product.name}) paid Rs. ${payableAmount} from your SULOK Wallet. Our team will deliver your top-up shortly.`
              : `Your order ${orderCode} (${product.name}) has been received. Our team is verifying your eSewa payment.`,
            now
          );
        });
      } catch (txErr) {
        if (screenshotDiskPath && fs.existsSync(screenshotDiskPath)) fs.unlinkSync(screenshotDiskPath);
        const typedErr = txErr as Error & { code?: string; orderCode?: string };
        if (typedErr.code === 'DUPLICATE_ORDER') {
          res.status(409).json({
            error: 'This order has already been submitted.',
            orderCode: typedErr.orderCode,
          });
          return;
        }
        if (typedErr.code === 'INSUFFICIENT_BALANCE') {
          res.status(400).json({
            error: 'INSUFFICIENT BALANCE! PLEASE ADD FUNDS TO YOUR WALLET.',
          });
          return;
        }
        throw txErr;
      }

      pushAdminNotification(
        'NEW_ORDER',
        paymentMethod === 'Wallet'
          ? `New Wallet Order: ${orderCode}`
          : `New Order & Payment Proof: ${orderCode}`,
        `${customerName} ordered ${product.name} (${product.game_name}) for Rs. ${payableAmount} via ${paymentMethod} · Ref: ${txRefToRecord}`,
        orderCode
      );

      void sendOrderNotificationEmail('NEW_ORDER', {
        orderCode,
        customerName,
        customerEmail,
        gameName: String(product.game_name),
        packageName: String(product.name),
        playerUid,
        payableAmount,
        discountAmount,
        transactionRef: txRefToRecord,
        status: 'Pending',
      });

      res.status(201).json({
        orderCode,
        originalAmount,
        discountAmount,
        payableAmount,
        paymentMethod,
        status: 'Pending',
      });
    } catch (err) {
      if (screenshotDiskPath && fs.existsSync(screenshotDiskPath)) fs.unlinkSync(screenshotDiskPath);
      console.error('Order submit error:', err);
      res.status(500).json({ error: 'Failed to submit order. Please try again.' });
    }
  });

  // --- CUSTOMER AUTHENTICATED ROUTES ---
  app.get('/api/my/orders', requireAuth, (req: AuthRequest, res) => {
    try {
      const rows = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           WHERE (o.user_id = ? OR lower(o.customer_email) = lower(?))
             AND o.archived = 0
           ORDER BY o.id DESC
           LIMIT 100`
        )
        .all(req.auth!.userId, req.auth!.email) as Array<Record<string, unknown>>;

      res.json({ orders: rows.map(mapOrderRow) });
    } catch (err) {
      console.error('My orders error:', err);
      res.status(500).json({ error: 'Failed to fetch your orders.' });
    }
  });

  app.get('/api/my/notifications', requireAuth, (req: AuthRequest, res) => {
    try {
      const rows = db
        .prepare(
          `SELECT id, order_code, title, message, type, is_read, created_at
           FROM notifications
           WHERE user_id = ? OR lower(user_email) = lower(?)
           ORDER BY id DESC
           LIMIT 40`
        )
        .all(req.auth!.userId, req.auth!.email) as Array<Record<string, unknown>>;

      res.json({
        notifications: rows.map((n) => ({
          id: Number(n.id),
          orderCode: n.order_code ? String(n.order_code) : null,
          title: String(n.title),
          message: String(n.message),
          type: String(n.type) as 'info' | 'success' | 'warning' | 'error',
          isRead: Boolean(n.is_read),
          createdAt: String(n.created_at),
        })),
      });
    } catch (err) {
      console.error('Notifications error:', err);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/my/notifications/read', requireAuth, (req: AuthRequest, res) => {
    try {
      db.prepare(
        `UPDATE notifications SET is_read = 1 WHERE user_id = ? OR lower(user_email) = lower(?)`
      ).run(req.auth!.userId, req.auth!.email);
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark notifications read error:', err);
      res.status(500).json({ error: 'Failed to update notifications.' });
    }
  });

  // --- CUSTOMER WALLET ROUTES ---
  app.get('/api/wallet', requireAuth, (req: AuthRequest, res) => {
    try {
      if (req.auth!.userId <= 0) {
        res.status(403).json({ error: 'Wallet is available for customer accounts.' });
        return;
      }
      const wallet = ensureWallet(req.auth!.userId);
      const pendingStats = db
        .prepare(
          `SELECT COUNT(*) as cnt, COALESCE(SUM(amount_npr), 0) as total
           FROM deposit_requests
           WHERE user_id = ? AND status = 'Pending'`
        )
        .get(req.auth!.userId) as { cnt: number; total: number };

      const deposits = db
        .prepare('SELECT * FROM deposit_requests WHERE user_id = ? ORDER BY id DESC LIMIT 100')
        .all(req.auth!.userId) as Array<Record<string, unknown>>;

      const transactions = db
        .prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 150')
        .all(req.auth!.userId) as Array<Record<string, unknown>>;

      res.json({
        wallet: {
          id: wallet.id,
          userId: wallet.user_id,
          availableBalance: Number(wallet.balance_npr),
          totalDeposits: Number(wallet.total_deposits_npr),
          totalSpending: Number(wallet.total_spent_npr),
          pendingDepositsAmount: Number(pendingStats.total || 0),
          pendingDepositsCount: Number(pendingStats.cnt || 0),
          updatedAt: wallet.updated_at,
        },
        deposits: deposits.map(mapDepositRow),
        transactions: transactions.map(mapWalletTxRow),
      });
    } catch (err) {
      console.error('Customer wallet fetch error:', err);
      res.status(500).json({ error: 'Failed to load wallet.' });
    }
  });

  app.post('/api/wallet/deposit', requireAuth, upload.single('screenshot'), (req: AuthRequest, res) => {
    let screenshotDiskPath: string | null = null;
    try {
      if (req.auth!.userId <= 0) {
        res.status(403).json({ error: 'Please sign in with your customer account to add funds.' });
        return;
      }

      const siteCfg = db
        .prepare('SELECT esewa_enabled, maintenance_mode, maintenance_message FROM website_settings WHERE id = 1')
        .get() as { esewa_enabled: number; maintenance_mode: number; maintenance_message: string };

      if (siteCfg.maintenance_mode) {
        res.status(503).json({
          error: siteCfg.maintenance_message || 'Deposits are paused during maintenance.',
        });
        return;
      }
      if (!siteCfg.esewa_enabled) {
        res.status(400).json({
          error: 'eSewa deposits are temporarily paused by the administrator.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const amountNpr = Number(body.amountNpr);
      const transactionRef = String(body.transactionRef || '').trim();
      const idempotencyKey = String(body.idempotencyKey || '').trim();

      if (!Number.isInteger(amountNpr) || amountNpr < 50 || amountNpr > 500000) {
        res.status(400).json({ error: 'Minimum deposit is Rs. 50 (whole NPR up to Rs. 5,00,000).' });
        return;
      }
      if (transactionRef.length < 4 || transactionRef.length > 64) {
        res.status(400).json({ error: 'Please enter a valid eSewa Transaction ID / Reference.' });
        return;
      }
      if (idempotencyKey.length < 8 || idempotencyKey.length > 80) {
        res.status(400).json({ error: 'Invalid request token. Please try again.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please upload your eSewa payment screenshot.' });
        return;
      }

      const imgExt = detectImageExtensionFromBuffer(req.file.buffer);
      if (!imgExt) {
        res.status(400).json({
          error: 'Invalid screenshot image. Only PNG, JPG, or WEBP formats are allowed.',
        });
        return;
      }

      const duplicate = db
        .prepare('SELECT deposit_code FROM deposit_requests WHERE idempotency_key = ?')
        .get(idempotencyKey) as { deposit_code: string } | undefined;
      if (duplicate) {
        res.status(409).json({
          error: 'This deposit request was already submitted.',
          depositCode: duplicate.deposit_code,
        });
        return;
      }

      const userRow = db
        .prepare('SELECT id, full_name, email FROM users WHERE id = ?')
        .get(req.auth!.userId) as { id: number; full_name: string; email: string } | undefined;
      if (!userRow) {
        res.status(404).json({ error: 'Customer account not found.' });
        return;
      }

      const screenshotFilename = `dep_${crypto.randomUUID().replace(/-/g, '')}${imgExt}`;
      screenshotDiskPath = path.join(UPLOADS_PAYMENTS_DIR, screenshotFilename);
      fs.writeFileSync(screenshotDiskPath, req.file.buffer);

      const depositCode = generateCode('DEP');
      const now = new Date().toISOString();

      const createdDeposit = runInTransaction(() => {
        ensureWallet(userRow.id);
        const ins = db
          .prepare(
            `INSERT INTO deposit_requests (
              deposit_code, idempotency_key, user_id, user_name, user_email,
              amount_npr, transaction_ref, screenshot_filename, status,
              rejection_reason, reviewed_by, reviewed_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', '', NULL, NULL, ?, ?)`
          )
          .run(
            depositCode,
            idempotencyKey,
            userRow.id,
            userRow.full_name,
            userRow.email,
            amountNpr,
            transactionRef,
            screenshotFilename,
            now,
            now
          );

        db.prepare(
          `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, 'info', 0, ?)`
        ).run(
          userRow.id,
          userRow.email,
          depositCode,
          'Deposit Request Submitted',
          `Your wallet deposit ${depositCode} for Rs. ${amountNpr} is pending admin verification.`,
          now
        );

        return db
          .prepare('SELECT * FROM deposit_requests WHERE id = ?')
          .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
      });

      pushAdminNotification(
        'NEW_DEPOSIT',
        `New Wallet Deposit: ${depositCode}`,
        `${userRow.full_name} requested Rs. ${amountNpr} wallet credit · Ref: ${transactionRef}`,
        depositCode
      );

      void sendWalletNotificationEmail('NEW_DEPOSIT', {
        referenceCode: depositCode,
        customerName: userRow.full_name,
        customerEmail: userRow.email,
        amountNpr,
        transactionRef,
      });

      res.status(201).json({ deposit: mapDepositRow(createdDeposit) });
    } catch (err) {
      if (screenshotDiskPath && fs.existsSync(screenshotDiskPath)) fs.unlinkSync(screenshotDiskPath);
      console.error('Wallet deposit submit error:', err);
      res.status(500).json({ error: 'Failed to submit deposit request.' });
    }
  });

  // --- PROTECTED SUPER ADMIN & STAFF ADMIN ROUTES ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    try {
      const now = new Date();
      const todayPrefix = now.toISOString().slice(0, 10); // YYYY-MM-DD
      const monthPrefix = now.toISOString().slice(0, 7); // YYYY-MM

      const statusCounts = db
        .prepare(
          `SELECT
            COUNT(*) as totalOrders,
            SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pendingOrders,
            SUM(CASE WHEN status = 'Verified' THEN 1 ELSE 0 END) as verifiedOrders,
            SUM(CASE WHEN status = 'Processing' THEN 1 ELSE 0 END) as processingOrders,
            SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completedOrders,
            SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) as rejectedOrders,
            SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as totalRevenueNpr,
            SUM(CASE WHEN status = 'Completed' AND substr(updated_at, 1, 10) = ? THEN payable_amount ELSE 0 END) as todayRevenueNpr,
            SUM(CASE WHEN status = 'Completed' AND substr(updated_at, 1, 7) = ? THEN payable_amount ELSE 0 END) as monthlyRevenueNpr,
            SUM(CASE WHEN status != 'Rejected' THEN discount_amount ELSE 0 END) as totalDiscountsNpr,
            SUM(CASE WHEN discount_amount > 0 AND status != 'Rejected' THEN 1 ELSE 0 END) as discountedOrdersCount
           FROM orders
           WHERE archived = 0`
        )
        .get(todayPrefix, monthPrefix) as Record<string, unknown>;

      const customerStats = db
        .prepare(
          `SELECT
            COUNT(*) as totalCustomers,
            SUM(CASE WHEN substr(created_at, 1, 7) = ? THEN 1 ELSE 0 END) as newCustomersCount
           FROM users WHERE role = 'customer'`
        )
        .get(monthPrefix) as { totalCustomers: number; newCustomersCount: number };

      const productStats = db
        .prepare(
          `SELECT
            COUNT(*) as totalProducts,
            SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) as activeProducts
           FROM products`
        )
        .get() as { totalProducts: number; activeProducts: number };

      const unreadNotifs = db
        .prepare('SELECT COUNT(*) as count FROM admin_notifications WHERE is_read = 0')
        .get() as { count: number };

      const walletStats = db
        .prepare('SELECT COALESCE(SUM(balance_npr), 0) as liability FROM wallets')
        .get() as { liability: number };

      const pendingDepStats = db
        .prepare("SELECT COUNT(*) as cnt FROM deposit_requests WHERE status = 'Pending'")
        .get() as { cnt: number };

      const discountLogs = db
        .prepare('SELECT * FROM discount_logs ORDER BY id DESC LIMIT 80')
        .all()
        .map((d: Record<string, unknown>) => ({
          id: Number(d.id),
          orderCode: String(d.order_code),
          productName: String(d.product_name),
          originalPrice: Number(d.original_price),
          discountAmount: Number(d.discount_amount),
          finalPrice: Number(d.final_price),
          customerEmail: String(d.customer_email),
          createdAt: String(d.created_at),
        }));

      const emailLogs = db
        .prepare('SELECT * FROM email_logs ORDER BY id DESC LIMIT 50')
        .all()
        .map((e: Record<string, unknown>) => ({
          id: Number(e.id),
          orderCode: String(e.order_code),
          recipient: String(e.recipient),
          subject: String(e.subject),
          eventType: String(e.event_type),
          status: String(e.status),
          errorMessage: e.error_message ? String(e.error_message) : null,
          createdAt: String(e.created_at),
        }));

      const totalRevenueNpr = Number(statusCounts.totalRevenueNpr || 0);

      res.json({
        overview: {
          totalRevenueNpr,
          todayRevenueNpr: Number(statusCounts.todayRevenueNpr || 0),
          monthlyRevenueNpr: Number(statusCounts.monthlyRevenueNpr || 0),
          totalOrders: Number(statusCounts.totalOrders || 0),
          pendingOrders: Number(statusCounts.pendingOrders || 0),
          verifiedOrders: Number(statusCounts.verifiedOrders || 0),
          processingOrders: Number(statusCounts.processingOrders || 0),
          completedOrders: Number(statusCounts.completedOrders || 0),
          rejectedOrders: Number(statusCounts.rejectedOrders || 0),
          totalCustomers: Number(customerStats.totalCustomers || 0),
          newCustomersCount: Number(customerStats.newCustomersCount || 0),
          totalProducts: Number(productStats.totalProducts || 0),
          activeProducts: Number(productStats.activeProducts || 0),
          totalSalesNpr: totalRevenueNpr,
          totalDiscountsNpr: Number(statusCounts.totalDiscountsNpr || 0),
          discountedOrdersCount: Number(statusCounts.discountedOrdersCount || 0),
          unreadAdminNotifications: Number(unreadNotifs.count || 0),
          pendingDeposits: Number(pendingDepStats.cnt || 0),
          totalWalletLiabilityNpr: Number(walletStats.liability || 0),
          smtpConfigured: isSmtpConfigured(),
        },
        discountLogs,
        emailLogs,
      });
    } catch (err) {
      console.error('Admin overview error:', err);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  app.get('/api/admin/analytics', requireAdmin, (req, res) => {
    try {
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);
      const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
      const monthStr = now.toISOString().slice(0, 7);
      const yearStr = now.toISOString().slice(0, 4);

      const dateConditions: string[] = ['archived = 0'];
      const dateParams: string[] = [];
      if (from) {
        dateConditions.push('substr(created_at, 1, 10) >= ?');
        dateParams.push(from);
      }
      if (to) {
        dateConditions.push('substr(created_at, 1, 10) <= ?');
        dateParams.push(to);
      }
      const whereClause = dateConditions.join(' AND ');

      const agg = db
        .prepare(
          `SELECT
            SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as completedRevenue,
            SUM(CASE WHEN status = 'Completed' AND substr(updated_at, 1, 10) = ? THEN payable_amount ELSE 0 END) as dailyRevenue,
            SUM(CASE WHEN status = 'Completed' AND updated_at >= ? THEN payable_amount ELSE 0 END) as weeklyRevenue,
            SUM(CASE WHEN status = 'Completed' AND substr(updated_at, 1, 7) = ? THEN payable_amount ELSE 0 END) as monthlyRevenue,
            SUM(CASE WHEN status = 'Completed' AND substr(updated_at, 1, 4) = ? THEN payable_amount ELSE 0 END) as yearlyRevenue,
            SUM(CASE WHEN status IN ('Pending', 'Verified', 'Processing') THEN payable_amount ELSE 0 END) as pendingAmount,
            SUM(CASE WHEN status != 'Rejected' THEN discount_amount ELSE 0 END) as totalDiscounts,
            SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completedCount
           FROM orders
           WHERE ${whereClause}`
        )
        .get(todayStr, weekAgo, monthStr, yearStr, ...dateParams) as Record<string, unknown>;

      const topGameRow = db
        .prepare(
          `SELECT game_name, COUNT(*) as cnt
           FROM orders WHERE status = 'Completed' AND ${whereClause}
           GROUP BY game_name ORDER BY cnt DESC LIMIT 1`
        )
        .get(...dateParams) as { game_name: string; cnt: number } | undefined;

      const topPkgRow = db
        .prepare(
          `SELECT package_name, COUNT(*) as cnt
           FROM orders WHERE status = 'Completed' AND ${whereClause}
           GROUP BY package_name ORDER BY cnt DESC LIMIT 1`
        )
        .get(...dateParams) as { package_name: string; cnt: number } | undefined;

      const seriesRows = db
        .prepare(
          `SELECT substr(created_at, 1, 10) as day,
                  SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as revenue,
                  COUNT(*) as orders
           FROM orders
           WHERE ${whereClause}
           GROUP BY substr(created_at, 1, 10)
           ORDER BY day ASC
           LIMIT 30`
        )
        .all(...dateParams) as Array<{ day: string; revenue: number; orders: number }>;

      const gameRows = db
        .prepare(
          `SELECT game_name as gameName,
                  SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as revenue,
                  COUNT(*) as orders
           FROM orders
           WHERE ${whereClause}
           GROUP BY game_name
           ORDER BY revenue DESC, orders DESC`
        )
        .all(...dateParams) as Array<{ gameName: string; revenue: number; orders: number }>;

      const completedRevenue = Number(agg.completedRevenue || 0);
      const completedCount = Number(agg.completedCount || 0);

      res.json({
        analytics: {
          totalRevenueNpr: completedRevenue,
          dailyRevenueNpr: Number(agg.dailyRevenue || 0),
          weeklyRevenueNpr: Number(agg.weeklyRevenue || 0),
          monthlyRevenueNpr: Number(agg.monthlyRevenue || 0),
          yearlyRevenueNpr: Number(agg.yearlyRevenue || 0),
          completedOrderRevenueNpr: completedRevenue,
          pendingPaymentAmountNpr: Number(agg.pendingAmount || 0),
          totalDiscountsNpr: Number(agg.totalDiscounts || 0),
          mostPopularGame: topGameRow?.game_name || 'No completed orders yet',
          mostPurchasedPackage: topPkgRow?.package_name || 'No completed orders yet',
          averageOrderValueNpr: completedCount > 0 ? Math.round(completedRevenue / completedCount) : 0,
          completedCount,
          salesSeries: seriesRows.map((r) => ({
            date: r.day,
            revenue: Number(r.revenue || 0),
            orders: Number(r.orders || 0),
          })),
          gameBreakdown: gameRows.map((g) => ({
            gameName: String(g.gameName),
            revenue: Number(g.revenue || 0),
            orders: Number(g.orders || 0),
          })),
        },
      });
    } catch (err) {
      console.error('Admin analytics error:', err);
      res.status(500).json({ error: 'Failed to load revenue analytics.' });
    }
  });

  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    try {
      const archivedParam = String(req.query.archived || '0');
      let where = 'WHERE o.archived = 0';
      if (archivedParam === '1') where = 'WHERE o.archived = 1';
      else if (archivedParam === 'all') where = '';

      const rows = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           ${where}
           ORDER BY o.id DESC
           LIMIT 500`
        )
        .all() as Array<Record<string, unknown>>;

      res.json({ orders: rows.map(mapOrderRow) });
    } catch (err) {
      console.error('Admin orders error:', err);
      res.status(500).json({ error: 'Failed to load orders.' });
    }
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const body = req.body as Record<string, unknown>;
      const status = String(body.status || '') as OrderStatus;
      const adminNotes = body.adminNotes !== undefined ? String(body.adminNotes) : undefined;
      const rejectionReason =
        body.rejectionReason !== undefined ? String(body.rejectionReason).trim() : undefined;

      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      if (!VALID_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }

      const existing = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.rejection_reason
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           WHERE o.id = ?`
        )
        .get(orderId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const now = new Date().toISOString();
      const paymentVerification =
        status === 'Rejected' ? 'Rejected' : status === 'Pending' ? 'Pending' : 'Verified';

      const prevStatus = String(existing.status);
      const notesToSave =
        adminNotes !== undefined ? adminNotes.slice(0, 500) : String(existing.admin_notes || '');
      const reasonToSave =
        status === 'Rejected'
          ? (rejectionReason ?? (notesToSave || String(existing.rejection_reason || ''))).slice(0, 400)
          : '';

      db.exec('BEGIN');
      try {
        db.prepare('UPDATE orders SET status = ?, admin_notes = ?, updated_at = ? WHERE id = ?').run(
          status,
          notesToSave,
          now,
          orderId
        );
        db.prepare(
          `UPDATE payments
           SET verification_status = ?, rejection_reason = ?, verified_by = ?, verified_at = ?
           WHERE order_id = ?`
        ).run(paymentVerification, reasonToSave, req.auth!.email, now, orderId);

        if (prevStatus !== status) {
          const notifMap: Record<OrderStatus, { title: string; message: string; type: string }> = {
            Pending: {
              title: 'Order Returned to Pending',
              message: `Order ${existing.order_code} is awaiting payment verification.`,
              type: 'info',
            },
            Verified: {
              title: 'Payment Verified!',
              message: `Your eSewa payment for ${existing.order_code} (${existing.package_name}) has been verified.`,
              type: 'success',
            },
            Processing: {
              title: 'Top-Up Processing',
              message: `We are currently delivering ${existing.package_name} to UID ${existing.player_uid}.`,
              type: 'info',
            },
            Completed: {
              title: 'Order Completed!',
              message: `${existing.package_name} has been successfully topped up for order ${existing.order_code}. Thank you for choosing SULOK GAMES HUB!`,
              type: 'success',
            },
            Rejected: {
              title: 'Payment Rejected',
              message: `Payment verification failed for order ${existing.order_code}. ${reasonToSave ? `Reason: ${reasonToSave}` : 'Please contact support with your eSewa receipt.'}`,
              type: 'error',
            },
          };

          const notif = notifMap[status];
          db.prepare(
            `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
          ).run(
            existing.user_id !== null && existing.user_id !== undefined
              ? Number(existing.user_id)
              : null,
            String(existing.customer_email),
            String(existing.order_code),
            notif.title,
            notif.message,
            notif.type,
            now
          );
        }
        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }

      logAdminActivity(
        req,
        `ORDER_STATUS_${status.toUpperCase()}`,
        'order',
        String(existing.order_code),
        `Changed status from ${prevStatus} to ${status}${reasonToSave ? ` · Reason: ${reasonToSave}` : ''}`
      );

      if (
        prevStatus !== status &&
        (status === 'Verified' || status === 'Rejected' || status === 'Completed')
      ) {
        const eventType =
          status === 'Verified'
            ? 'PAYMENT_VERIFIED'
            : status === 'Rejected'
            ? 'PAYMENT_REJECTED'
            : 'ORDER_COMPLETED';
        void sendOrderNotificationEmail(eventType, {
          orderCode: String(existing.order_code),
          customerName: String(existing.customer_name),
          customerEmail: String(existing.customer_email),
          gameName: String(existing.game_name),
          packageName: String(existing.package_name),
          playerUid: String(existing.player_uid),
          payableAmount: Number(existing.payable_amount),
          discountAmount: Number(existing.discount_amount),
          transactionRef: String(existing.transaction_ref || ''),
          status,
        });
      }

      const updated = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           WHERE o.id = ?`
        )
        .get(orderId) as Record<string, unknown>;

      res.json({ order: mapOrderRow(updated) });
    } catch (err) {
      console.error('Admin update order status error:', err);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  });

  app.patch('/api/admin/orders/:id/notes', requireAdmin, (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const adminNotes = String((req.body as Record<string, unknown>).adminNotes || '').slice(0, 500);
      const existing = db.prepare('SELECT order_code FROM orders WHERE id = ?').get(orderId) as
        | { order_code: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      db.prepare('UPDATE orders SET admin_notes = ?, updated_at = ? WHERE id = ?').run(
        adminNotes,
        new Date().toISOString(),
        orderId
      );
      logAdminActivity(req, 'UPDATE_ORDER_NOTE', 'order', existing.order_code, 'Updated private order note');
      res.json({ ok: true });
    } catch (err) {
      console.error('Save order note error:', err);
      res.status(500).json({ error: 'Failed to save private note.' });
    }
  });

  app.patch('/api/admin/orders/:id/archive', requireAdmin, (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const archived = Boolean((req.body as Record<string, unknown>).archived) ? 1 : 0;
      const existing = db.prepare('SELECT order_code FROM orders WHERE id = ?').get(orderId) as
        | { order_code: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      db.prepare('UPDATE orders SET archived = ?, updated_at = ? WHERE id = ?').run(
        archived,
        new Date().toISOString(),
        orderId
      );
      logAdminActivity(
        req,
        archived ? 'ARCHIVE_ORDER' : 'RESTORE_ORDER',
        'order',
        existing.order_code,
        archived ? 'Archived order from active queue' : 'Restored archived order'
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('Archive order error:', err);
      res.status(500).json({ error: 'Failed to update archive state.' });
    }
  });

  app.delete('/api/admin/orders/:id', requireSuperAdmin, (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const existing = db
        .prepare(
          `SELECT o.order_code, p.screenshot_filename
           FROM orders o LEFT JOIN payments p ON p.order_id = o.id WHERE o.id = ?`
        )
        .get(orderId) as { order_code: string; screenshot_filename?: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM payments WHERE order_id = ?').run(orderId);
        db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      if (existing.screenshot_filename) {
        const proofPath = safeResolveInDir(UPLOADS_PAYMENTS_DIR, existing.screenshot_filename);
        if (proofPath && fs.existsSync(proofPath)) {
          fs.unlinkSync(proofPath);
        }
      }

      logAdminActivity(req, 'DELETE_ORDER', 'order', existing.order_code, 'Permanently deleted order');
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete order error:', err);
      res.status(500).json({ error: 'Failed to delete order.' });
    }
  });

  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    try {
      const rows = db
        .prepare(
          `SELECT u.*,
            (SELECT COUNT(*) FROM orders o WHERE (o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) AND o.archived = 0) as order_count,
            (SELECT COALESCE(SUM(o.payable_amount), 0) FROM orders o WHERE (o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) AND o.status = 'Completed' AND o.archived = 0) as total_spent,
            (SELECT o.order_code FROM orders o WHERE (o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) AND o.archived = 0 ORDER BY o.id DESC LIMIT 1) as latest_order_code,
            (SELECT o.created_at FROM orders o WHERE (o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) AND o.archived = 0 ORDER BY o.id DESC LIMIT 1) as latest_order_at
           FROM users u
           ORDER BY u.id DESC
           LIMIT 500`
        )
        .all() as Array<Record<string, unknown>>;

      res.json({
        customers: rows.map((r) => ({
          ...mapUserRow(r),
          status: r.status === 'suspended' ? ('suspended' as const) : ('active' as const),
          orderCount: Number(r.order_count || 0),
          totalSpent: Number(r.total_spent || 0),
          latestOrderCode: r.latest_order_code ? String(r.latest_order_code) : null,
          latestOrderAt: r.latest_order_at ? String(r.latest_order_at) : null,
        })),
      });
    } catch (err) {
      console.error('Admin customers error:', err);
      res.status(500).json({ error: 'Failed to load customers.' });
    }
  });

  app.get('/api/admin/customers/:id/orders', requireAdmin, (req, res) => {
    try {
      const userId = Number(req.params.id);
      const userRow = db
        .prepare('SELECT id, email FROM users WHERE id = ?')
        .get(userId) as { id: number; email: string } | undefined;
      if (!userRow) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }
      const rows = db
        .prepare(
          `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
           FROM orders o
           LEFT JOIN payments p ON p.order_id = o.id
           WHERE o.user_id = ? OR lower(o.customer_email) = lower(?)
           ORDER BY o.id DESC`
        )
        .all(userRow.id, userRow.email) as Array<Record<string, unknown>>;
      res.json({ orders: rows.map(mapOrderRow) });
    } catch (err) {
      console.error('Customer orders error:', err);
      res.status(500).json({ error: 'Failed to load customer order history.' });
    }
  });

  app.patch('/api/admin/customers/:id/status', requireAdmin, (req: AuthRequest, res) => {
    try {
      const userId = Number(req.params.id);
      const status = String((req.body as Record<string, unknown>).status || '');
      if (status !== 'active' && status !== 'suspended') {
        res.status(400).json({ error: 'Invalid account status.' });
        return;
      }
      const userRow = db
        .prepare('SELECT id, email, role FROM users WHERE id = ?')
        .get(userId) as { id: number; email: string; role: string } | undefined;
      if (!userRow) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }
      if (userRow.role === 'admin') {
        res.status(400).json({ error: 'Manage admin accounts inside Admin Security.' });
        return;
      }
      db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(
        status,
        new Date().toISOString(),
        userId
      );
      logAdminActivity(
        req,
        status === 'suspended' ? 'SUSPEND_CUSTOMER' : 'REACTIVATE_CUSTOMER',
        'customer',
        userRow.email,
        `Set customer account status to ${status}`
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('Customer status error:', err);
      res.status(500).json({ error: 'Failed to update customer status.' });
    }
  });

  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    try {
      const categories = db
        .prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC')
        .all()
        .map((c: Record<string, unknown>) => ({
          id: Number(c.id),
          slug: String(c.slug),
          name: String(c.name),
          currencyName: String(c.currency_name),
          tagline: String(c.tagline),
          bannerUrl: String(c.banner_url),
          requiresServer: Boolean(c.requires_server),
          requiresPlayerName: Boolean(c.requires_player_name),
          uidLabel: String(c.uid_label),
          active: Boolean(c.active),
          sortOrder: Number(c.sort_order),
        }));

      const products = db
        .prepare('SELECT * FROM products ORDER BY category_slug ASC, sort_order ASC, price_npr ASC')
        .all()
        .map(mapProductRow);

      res.json({ categories, products });
    } catch (err) {
      console.error('Admin products error:', err);
      res.status(500).json({ error: 'Failed to load products.' });
    }
  });

  app.post('/api/admin/products', requireAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const categorySlug = String(body.categorySlug || '').trim();
      const name = String(body.name || '').trim();
      const amountLabel = String(body.amountLabel || name).trim();
      const description = String(body.description || '').trim();
      const imageUrl = String(body.imageUrl || '').trim();
      const availability =
        body.availability === 'out_of_stock' || body.availability === 'limited'
          ? body.availability
          : 'in_stock';
      const priceNpr = Number(body.priceNpr);
      const badge = body.badge ? String(body.badge).trim() : null;
      const discountEligible = body.discountEligible ? 1 : 0;
      const active = body.active !== false ? 1 : 0;

      if (!categorySlug || !name || !Number.isInteger(priceNpr) || priceNpr <= 0) {
        res.status(400).json({ error: 'Category, product name, and positive NPR price are required.' });
        return;
      }

      const cat = db.prepare('SELECT slug FROM categories WHERE slug = ?').get(categorySlug);
      if (!cat) {
        res.status(404).json({ error: 'Target game category not found.' });
        return;
      }

      const maxOrder = db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM products WHERE category_slug = ?')
        .get(categorySlug) as { m: number };

      const result = db
        .prepare(
          `INSERT INTO products (
            category_slug, name, amount_label, description, image_url, availability,
            price_npr, badge, discount_eligible, active, sort_order, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          categorySlug,
          name,
          amountLabel,
          description,
          imageUrl,
          availability,
          priceNpr,
          badge,
          discountEligible,
          active,
          maxOrder.m + 1,
          new Date().toISOString()
        );

      logAdminActivity(req, 'CREATE_PRODUCT', 'product', Number(result.lastInsertRowid), `Added ${name} (${categorySlug}) at Rs. ${priceNpr}`);
      res.status(201).json({ id: Number(result.lastInsertRowid) });
    } catch (err) {
      console.error('Create product error:', err);
      res.status(500).json({ error: 'Failed to create product.' });
    }
  });

  app.patch('/api/admin/products/:id', requireAdmin, (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const body = req.body as Record<string, unknown>;
      const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      const name = body.name !== undefined ? String(body.name).trim() : String(existing.name);
      const amountLabel =
        body.amountLabel !== undefined ? String(body.amountLabel).trim() : String(existing.amount_label);
      const description =
        body.description !== undefined ? String(body.description).trim() : String(existing.description || '');
      const imageUrl =
        body.imageUrl !== undefined ? String(body.imageUrl).trim() : String(existing.image_url || '');
      const availability =
        body.availability !== undefined
          ? body.availability === 'out_of_stock' || body.availability === 'limited'
            ? body.availability
            : 'in_stock'
          : String(existing.availability || 'in_stock');
      const priceNpr =
        body.priceNpr !== undefined ? Number(body.priceNpr) : Number(existing.price_npr);
      const badge =
        body.badge !== undefined
          ? body.badge
            ? String(body.badge).trim()
            : null
          : (existing.badge as string | null);
      const discountEligible =
        body.discountEligible !== undefined
          ? body.discountEligible
            ? 1
            : 0
          : Number(existing.discount_eligible);
      const active =
        body.active !== undefined ? (body.active ? 1 : 0) : Number(existing.active);

      if (!name || !Number.isInteger(priceNpr) || priceNpr <= 0) {
        res.status(400).json({ error: 'Product name and positive NPR price are required.' });
        return;
      }

      db.prepare(
        `UPDATE products
         SET name = ?, amount_label = ?, description = ?, image_url = ?, availability = ?,
             price_npr = ?, badge = ?, discount_eligible = ?, active = ?
         WHERE id = ?`
      ).run(
        name,
        amountLabel,
        description,
        imageUrl,
        availability,
        priceNpr,
        badge,
        discountEligible,
        active,
        id
      );

      logAdminActivity(req, 'UPDATE_PRODUCT', 'product', id, `Updated ${name} (Rs. ${priceNpr}, ${availability})`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Update product error:', err);
      res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT name FROM products WHERE id = ?').get(id) as
        | { name: string }
        | undefined;
      const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      logAdminActivity(req, 'DELETE_PRODUCT', 'product', id, `Deleted package ${existing?.name || id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete product error:', err);
      res.status(500).json({ error: 'Failed to delete product.' });
    }
  });

  app.post('/api/admin/categories', requireAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = String(body.name || '').trim().toUpperCase();
      const currencyName = String(body.currencyName || '').trim();
      const tagline = String(body.tagline || '').trim();
      const uidLabel = String(body.uidLabel || 'Player UID').trim();
      const bannerUrl = String(body.bannerUrl || '').trim();
      const requiresServer = body.requiresServer ? 1 : 0;
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      if (!slug || !name || !currencyName) {
        res.status(400).json({ error: 'Game name and currency label are required.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug);
      if (existing) {
        res.status(409).json({ error: 'A game category with this name already exists.' });
        return;
      }

      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM categories').get() as {
        m: number;
      };

      db.prepare(
        `INSERT INTO categories (
          slug, name, currency_name, tagline, banner_url,
          requires_server, requires_player_name, uid_label, active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 1, ?)`
      ).run(
        slug,
        name,
        currencyName,
        tagline || `Instant ${name} ${currencyName} Top-Ups`,
        bannerUrl || '/src/assets/images/hero_gaming_arena_1797393666924.jpg',
        requiresServer,
        uidLabel,
        maxOrder.m + 1
      );

      logAdminActivity(req, 'CREATE_CATEGORY', 'category', slug, `Created category ${name}`);
      res.status(201).json({ slug });
    } catch (err) {
      console.error('Create category error:', err);
      res.status(500).json({ error: 'Failed to create game category.' });
    }
  });

  app.patch('/api/admin/categories/:slug', requireAdmin, (req: AuthRequest, res) => {
    try {
      const slug = String(req.params.slug || '');
      const body = req.body as Record<string, unknown>;
      const existing = db.prepare('SELECT * FROM categories WHERE slug = ?').get(slug) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Category not found.' });
        return;
      }

      const name = body.name !== undefined ? String(body.name).trim() : String(existing.name);
      const tagline =
        body.tagline !== undefined ? String(body.tagline).trim() : String(existing.tagline);
      const bannerUrl =
        body.bannerUrl !== undefined ? String(body.bannerUrl).trim() : String(existing.banner_url);
      const active =
        body.active !== undefined ? (body.active ? 1 : 0) : Number(existing.active);

      db.prepare(
        `UPDATE categories SET name = ?, tagline = ?, banner_url = ?, active = ? WHERE slug = ?`
      ).run(name, tagline, bannerUrl, active, slug);

      logAdminActivity(req, 'UPDATE_CATEGORY', 'category', slug, `Updated category ${name}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Update category error:', err);
      res.status(500).json({ error: 'Failed to update category.' });
    }
  });

  app.patch('/api/admin/discounts', requireAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const enabled = body.enabled ? 1 : 0;
      const minAmount = Number(body.minAmount);
      const maxAmount = Number(body.maxAmount);

      if (!Number.isInteger(minAmount) || minAmount < 1 || !Number.isInteger(maxAmount) || maxAmount < minAmount) {
        res.status(400).json({ error: 'Invalid discount amount range.' });
        return;
      }

      db.prepare(
        `UPDATE discount_settings SET enabled = ?, min_amount = ?, max_amount = ?, updated_at = ? WHERE id = 1`
      ).run(enabled, minAmount, maxAmount, new Date().toISOString());

      logAdminActivity(req, 'UPDATE_DISCOUNT_RULES', 'discount_settings', '1', `Enabled=${Boolean(enabled)}, Range Rs.${minAmount}-${maxAmount}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Update discount settings error:', err);
      res.status(500).json({ error: 'Failed to update discount settings.' });
    }
  });

  app.post('/api/admin/upload-asset', requireAdmin, upload.single('image'), (req: AuthRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please choose an image file to upload.' });
        return;
      }
      const ext = detectImageExtensionFromBuffer(req.file.buffer);
      if (!ext) {
        res.status(400).json({ error: 'Only PNG, JPG, and WEBP image files are allowed.' });
        return;
      }
      const prefix = String((req.body as Record<string, unknown>).purpose || 'asset').replace(/[^a-z0-9_]/gi, '');
      const filename = `${prefix || 'asset'}_${crypto.randomUUID().replace(/-/g, '')}${ext}`;
      fs.writeFileSync(path.join(UPLOADS_PUBLIC_DIR, filename), req.file.buffer);
      logAdminActivity(req, 'UPLOAD_ASSET', 'asset', filename, `Uploaded ${prefix || 'image'} asset`);
      res.json({ url: `/uploads/public/${filename}` });
    } catch (err) {
      console.error('Upload asset error:', err);
      res.status(500).json({ error: 'Image upload failed.' });
    }
  });

  app.patch('/api/admin/settings', requireSuperAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const current = db
        .prepare('SELECT * FROM website_settings WHERE id = 1')
        .get() as Record<string, unknown>;

      const safeUrl = (val: unknown, fallback: string): string => {
        if (val === undefined) return fallback;
        const str = String(val).trim();
        if (!str) return '';
        if (str.startsWith('/uploads/') || str.startsWith('/src/assets/') || str.startsWith('/sulok-')) return str;
        if (/^https?:\/\//i.test(str)) return str;
        return fallback;
      };

      const esewaEnabled =
        body.esewaEnabled !== undefined ? (body.esewaEnabled ? 1 : 0) : Number(current.esewa_enabled ?? 1);
      const maintenanceMode =
        body.maintenanceMode !== undefined
          ? body.maintenanceMode
            ? 1
            : 0
          : Number(current.maintenance_mode ?? 0);

      db.prepare(
        `UPDATE website_settings SET
          site_name = ?,
          tagline = ?,
          logo_url = ?,
          hero_banner_url = ?,
          announcement = ?,
          esewa_qr_url = ?,
          esewa_enabled = ?,
          payment_instructions = ?,
          contact_email = ?,
          whatsapp_number = ?,
          whatsapp_url = ?,
          facebook_url = ?,
          tiktok_url = ?,
          support_info = ?,
          maintenance_mode = ?,
          maintenance_message = ?,
          updated_at = ?
         WHERE id = 1`
      ).run(
        body.siteName !== undefined ? String(body.siteName).trim() || 'SULOK GAMES HUB' : String(current.site_name),
        body.tagline !== undefined ? String(body.tagline).trim() : String(current.tagline),
        safeUrl(body.logoUrl, String(current.logo_url || '')),
        safeUrl(body.heroBannerUrl, String(current.hero_banner_url)),
        body.announcement !== undefined ? String(body.announcement).trim() : String(current.announcement),
        safeUrl(body.esewaQrUrl, String(current.esewa_qr_url || '')),
        esewaEnabled,
        body.paymentInstructions !== undefined
          ? String(body.paymentInstructions).trim()
          : String(current.payment_instructions),
        body.contactEmail !== undefined ? String(body.contactEmail).trim() : String(current.contact_email),
        body.whatsappNumber !== undefined ? String(body.whatsappNumber).trim() : String(current.whatsapp_number || ''),
        safeUrl(body.whatsappUrl, String(current.whatsapp_url)),
        safeUrl(body.facebookUrl, String(current.facebook_url)),
        safeUrl(body.tiktokUrl, String(current.tiktok_url)),
        body.supportInfo !== undefined ? String(body.supportInfo).trim() : String(current.support_info || ''),
        maintenanceMode,
        body.maintenanceMessage !== undefined
          ? String(body.maintenanceMessage).trim()
          : String(current.maintenance_message || ''),
        new Date().toISOString()
      );

      logAdminActivity(
        req,
        'UPDATE_SETTINGS',
        'website_settings',
        '1',
        `Updated website & payment settings (eSewa=${Boolean(esewaEnabled)}, Maintenance=${Boolean(maintenanceMode)})`
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('Update website settings error:', err);
      res.status(500).json({ error: 'Failed to update website settings.' });
    }
  });

  // Live Monitoring Feed
  app.get('/api/admin/live', requireAdmin, (_req, res) => {
    try {
      const selectOrder = (whereExtra: string) =>
        (
          db
            .prepare(
              `SELECT o.*, p.transaction_ref, p.screenshot_filename, p.verification_status, p.rejection_reason, p.verified_by, p.verified_at
               FROM orders o LEFT JOIN payments p ON p.order_id = o.id
               WHERE o.archived = 0 ${whereExtra}
               ORDER BY o.updated_at DESC, o.id DESC LIMIT 12`
            )
            .all() as Array<Record<string, unknown>>
        ).map(mapOrderRow);

      const newCustomers = (
        db
          .prepare(`SELECT * FROM users WHERE role = 'customer' ORDER BY id DESC LIMIT 12`)
          .all() as Array<Record<string, unknown>>
      ).map(mapUserRow);

      res.json({
        latestOrders: selectOrder(''),
        recentPayments: selectOrder("AND o.status = 'Pending'"),
        verifiedOrders: selectOrder("AND o.status = 'Verified'"),
        completedOrders: selectOrder("AND o.status = 'Completed'"),
        rejectedOrders: selectOrder("AND o.status = 'Rejected'"),
        newCustomers,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Live feed error:', err);
      res.status(500).json({ error: 'Failed to load live monitoring feed.' });
    }
  });

  // Admin Notifications Center
  app.get('/api/admin/notifications', requireAdmin, (_req, res) => {
    try {
      const rows = db
        .prepare('SELECT * FROM admin_notifications ORDER BY id DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>;
      res.json({
        notifications: rows.map((n) => ({
          id: Number(n.id),
          type: String(n.type),
          title: String(n.title),
          message: String(n.message),
          orderCode: n.order_code ? String(n.order_code) : null,
          isRead: Boolean(n.is_read),
          createdAt: String(n.created_at),
        })),
      });
    } catch (err) {
      console.error('Admin notifications error:', err);
      res.status(500).json({ error: 'Failed to load admin notifications.' });
    }
  });

  app.post('/api/admin/notifications/read', requireAdmin, (req, res) => {
    try {
      const id = (req.body as Record<string, unknown>).id;
      if (id !== undefined) {
        db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(Number(id));
      } else {
        db.prepare('UPDATE admin_notifications SET is_read = 1').run();
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark admin notifications read error:', err);
      res.status(500).json({ error: 'Failed to update notifications.' });
    }
  });

  // Test Gmail SMTP Notification
  app.post('/api/admin/test-email', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await sendOrderNotificationEmail('TEST_EMAIL', {
        orderCode: `TEST-${Date.now().toString().slice(-6)}`,
        customerName: req.auth!.email,
        customerEmail: req.auth!.email,
        gameName: 'System Diagnostics',
        packageName: 'Gmail SMTP Verification',
        playerUid: 'ADMIN-TEST',
        payableAmount: 0,
        discountAmount: 0,
        transactionRef: 'SMTP-TEST-OK',
        status: 'Verified',
      });
      logAdminActivity(req, 'TEST_GMAIL_SMTP', 'email', 'sulokpokhrel12@gmail.com', `SMTP test status: ${result.status}`);
      res.json(result);
    } catch (err) {
      console.error('Test email error:', err);
      res.status(500).json({ error: 'Failed to trigger test email.' });
    }
  });

  // Reports & CSV/Excel Export
  app.get('/api/admin/reports', requireAdmin, (req: AuthRequest, res) => {
    try {
      const type = String(req.query.type || 'orders');
      const format = String(req.query.format || 'json');
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      let headers: string[] = [];
      let rows: Array<Array<string | number>> = [];

      const buildDateWhere = (col: string) => {
        const conds: string[] = [];
        const params: string[] = [];
        if (from) {
          conds.push(`substr(${col}, 1, 10) >= ?`);
          params.push(from);
        }
        if (to) {
          conds.push(`substr(${col}, 1, 10) <= ?`);
          params.push(to);
        }
        return { clause: conds.length ? ` AND ${conds.join(' AND ')}` : '', params };
      };

      if (type === 'daily_sales') {
        const { clause, params } = buildDateWhere('created_at');
        const data = db
          .prepare(
            `SELECT substr(created_at, 1, 10) as period,
                    COUNT(*) as total_orders,
                    SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed_orders,
                    SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as completed_revenue,
                    SUM(CASE WHEN status != 'Rejected' THEN discount_amount ELSE 0 END) as discounts_given
             FROM orders WHERE archived = 0 ${clause}
             GROUP BY substr(created_at, 1, 10) ORDER BY period DESC`
          )
          .all(...params) as Array<Record<string, unknown>>;
        headers = ['Date', 'Total Orders', 'Completed Orders', 'Completed Revenue (NPR)', 'Discounts Given (NPR)'];
        rows = data.map((r) => [
          String(r.period),
          Number(r.total_orders),
          Number(r.completed_orders),
          Number(r.completed_revenue || 0),
          Number(r.discounts_given || 0),
        ]);
      } else if (type === 'monthly_sales') {
        const data = db
          .prepare(
            `SELECT substr(created_at, 1, 7) as period,
                    COUNT(*) as total_orders,
                    SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed_orders,
                    SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as completed_revenue,
                    SUM(CASE WHEN status != 'Rejected' THEN discount_amount ELSE 0 END) as discounts_given
             FROM orders WHERE archived = 0
             GROUP BY substr(created_at, 1, 7) ORDER BY period DESC`
          )
          .all() as Array<Record<string, unknown>>;
        headers = ['Month', 'Total Orders', 'Completed Orders', 'Completed Revenue (NPR)', 'Discounts Given (NPR)'];
        rows = data.map((r) => [
          String(r.period),
          Number(r.total_orders),
          Number(r.completed_orders),
          Number(r.completed_revenue || 0),
          Number(r.discounts_given || 0),
        ]);
      } else if (type === 'yearly_sales') {
        const data = db
          .prepare(
            `SELECT substr(created_at, 1, 4) as period,
                    COUNT(*) as total_orders,
                    SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed_orders,
                    SUM(CASE WHEN status = 'Completed' THEN payable_amount ELSE 0 END) as completed_revenue,
                    SUM(CASE WHEN status != 'Rejected' THEN discount_amount ELSE 0 END) as discounts_given
             FROM orders WHERE archived = 0
             GROUP BY substr(created_at, 1, 4) ORDER BY period DESC`
          )
          .all() as Array<Record<string, unknown>>;
        headers = ['Year', 'Total Orders', 'Completed Orders', 'Completed Revenue (NPR)', 'Discounts Given (NPR)'];
        rows = data.map((r) => [
          String(r.period),
          Number(r.total_orders),
          Number(r.completed_orders),
          Number(r.completed_revenue || 0),
          Number(r.discounts_given || 0),
        ]);
      } else if (type === 'customers') {
        const data = db
          .prepare(
            `SELECT u.full_name, u.email, u.country, u.age, u.occupation, u.status, u.created_at,
                    (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) as order_count,
                    (SELECT COALESCE(SUM(o.payable_amount), 0) FROM orders o WHERE (o.user_id = u.id OR lower(o.customer_email) = lower(u.email)) AND o.status = 'Completed') as total_spent
             FROM users u WHERE u.role = 'customer' ORDER BY u.id DESC`
          )
          .all() as Array<Record<string, unknown>>;
        headers = ['Full Name', 'Email', 'Country', 'Age', 'Occupation', 'Status', 'Total Orders', 'Total Spent (NPR)', 'Registered At'];
        rows = data.map((r) => [
          String(r.full_name),
          String(r.email),
          String(r.country),
          r.age ? Number(r.age) : '',
          String(r.occupation),
          String(r.status || 'active'),
          Number(r.order_count || 0),
          Number(r.total_spent || 0),
          String(r.created_at),
        ]);
      } else if (type === 'payments') {
        const { clause, params } = buildDateWhere('p.created_at');
        const data = db
          .prepare(
            `SELECT p.order_code, p.method, p.transaction_ref, p.amount_npr, p.verification_status, p.verified_by, p.verified_at, p.rejection_reason, p.created_at
             FROM payments p WHERE 1=1 ${clause} ORDER BY p.id DESC`
          )
          .all(...params) as Array<Record<string, unknown>>;
        headers = ['Order ID', 'Method', 'eSewa Ref', 'Amount (NPR)', 'Verification Status', 'Verified By', 'Verified At', 'Rejection Reason', 'Submitted At'];
        rows = data.map((r) => [
          String(r.order_code),
          String(r.method),
          String(r.transaction_ref),
          Number(r.amount_npr),
          String(r.verification_status),
          String(r.verified_by || ''),
          String(r.verified_at || ''),
          String(r.rejection_reason || ''),
          String(r.created_at),
        ]);
      } else if (type === 'discounts') {
        const { clause, params } = buildDateWhere('created_at');
        const data = db
          .prepare(
            `SELECT order_code, product_name, customer_email, original_price, discount_amount, final_price, created_at
             FROM discount_logs WHERE 1=1 ${clause} ORDER BY id DESC`
          )
          .all(...params) as Array<Record<string, unknown>>;
        headers = ['Order ID', 'Package', 'Customer Email', 'Original (NPR)', 'Discount (NPR)', 'Final Payable (NPR)', 'Date'];
        rows = data.map((r) => [
          String(r.order_code),
          String(r.product_name),
          String(r.customer_email),
          Number(r.original_price),
          Number(r.discount_amount),
          Number(r.final_price),
          String(r.created_at),
        ]);
      } else {
        const { clause, params } = buildDateWhere('o.created_at');
        const data = db
          .prepare(
            `SELECT o.order_code, o.customer_name, o.customer_email, o.game_name, o.package_name, o.player_uid, o.server_region,
                    o.original_amount, o.discount_amount, o.payable_amount, o.status, p.transaction_ref, o.created_at
             FROM orders o LEFT JOIN payments p ON p.order_id = o.id
             WHERE o.archived = 0 ${clause} ORDER BY o.id DESC`
          )
          .all(...params) as Array<Record<string, unknown>>;
        headers = ['Order ID', 'Customer', 'Email', 'Game', 'Package', 'Player UID', 'Server/Zone', 'Original (NPR)', 'Discount (NPR)', 'Payable (NPR)', 'Status', 'eSewa Ref', 'Created At'];
        rows = data.map((r) => [
          String(r.order_code),
          String(r.customer_name),
          String(r.customer_email),
          String(r.game_name),
          String(r.package_name),
          String(r.player_uid),
          String(r.server_region || ''),
          Number(r.original_amount),
          Number(r.discount_amount),
          Number(r.payable_amount),
          String(r.status),
          String(r.transaction_ref || ''),
          String(r.created_at),
        ]);
      }

      if (format === 'csv' || format === 'excel') {
        const csvBody = [headers, ...rows]
          .map((row) => row.map(sanitizeCsvCell).join(','))
          .join('\r\n');
        const bom = '\uFEFF';
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="sulok_${type}_report_${new Date().toISOString().slice(0, 10)}.csv"`
        );
        logAdminActivity(req, 'EXPORT_REPORT', 'report', type, `Exported ${rows.length} rows as ${format}`);
        res.send(bom + csvBody);
        return;
      }

      res.json({ headers, rows });
    } catch (err) {
      console.error('Report generation error:', err);
      res.status(500).json({ error: 'Failed to generate report.' });
    }
  });

  // Admin Security, Roles, Password Change, Login & Activity Logs
  app.get('/api/admin/security', requireAdmin, (req: AuthRequest, res) => {
    try {
      const admins = db
        .prepare('SELECT id, email, name, role, active, passcode_hash, last_login_at, created_at FROM admins ORDER BY id ASC')
        .all()
        .map((a: Record<string, unknown>) => ({
          id: Number(a.id),
          email: String(a.email),
          name: String(a.name || 'Admin'),
          role: a.role === 'staff_admin' ? ('staff_admin' as const) : ('super_admin' as const),
          active: Boolean(a.active),
          hasPasscode: Boolean(a.passcode_hash),
          lastLoginAt: a.last_login_at ? String(a.last_login_at) : null,
          createdAt: String(a.created_at),
        }));

      const loginLogs = db
        .prepare('SELECT * FROM admin_login_logs ORDER BY id DESC LIMIT 50')
        .all()
        .map((l: Record<string, unknown>) => ({
          id: Number(l.id),
          adminEmail: String(l.admin_email),
          adminRole: String(l.admin_role),
          method: String(l.method),
          ipAddress: String(l.ip_address),
          status: String(l.status),
          createdAt: String(l.created_at),
        }));

      const activityLogs = db
        .prepare('SELECT * FROM admin_activity_logs ORDER BY id DESC LIMIT 80')
        .all()
        .map((a: Record<string, unknown>) => ({
          id: Number(a.id),
          adminEmail: String(a.admin_email),
          adminRole: String(a.admin_role),
          action: String(a.action),
          targetType: String(a.target_type),
          targetId: String(a.target_id),
          details: String(a.details),
          createdAt: String(a.created_at),
        }));

      res.json({
        currentAdminEmail: req.auth!.email,
        currentAdminRole: req.auth!.adminRole || 'super_admin',
        sessionExpiresAt: new Date(req.auth!.exp).toISOString(),
        envPasscodeOverride: Boolean(process.env.ADMIN_PASSCODE?.trim()),
        admins,
        loginLogs,
        activityLogs,
      });
    } catch (err) {
      console.error('Admin security error:', err);
      res.status(500).json({ error: 'Failed to load security audit data.' });
    }
  });

  app.post('/api/admin/security/change-password', requireSuperAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const currentPasscode = String(body.currentPasscode || '');
      const newPasscode = String(body.newPasscode || '');
      if (newPasscode.length < 6 || newPasscode.length > 128) {
        res.status(400).json({ error: 'New admin passcode must be between 6 and 128 characters.' });
        return;
      }

      const row = db
        .prepare('SELECT id, passcode_hash FROM admins WHERE lower(email) = lower(?)')
        .get(req.auth!.email) as { id: number; passcode_hash: string | null } | undefined;

      if (row?.passcode_hash) {
        if (!currentPasscode || !verifyPassword(currentPasscode, row.passcode_hash)) {
          res.status(401).json({ error: 'Current passcode is incorrect.' });
          return;
        }
      }

      const newHash = hashPassword(newPasscode);
      if (row) {
        db.prepare('UPDATE admins SET passcode_hash = ? WHERE id = ?').run(newHash, row.id);
      } else {
        db.prepare(
          `INSERT INTO admins (email, name, passcode_hash, role, active, created_at)
           VALUES (?, 'Super Admin', ?, 'super_admin', 1, ?)`
        ).run(req.auth!.email, newHash, new Date().toISOString());
      }

      logAdminActivity(req, 'CHANGE_ADMIN_PASSWORD', 'admin', req.auth!.email, 'Updated administrator passcode');
      res.json({ ok: true });
    } catch (err) {
      console.error('Change admin password error:', err);
      res.status(500).json({ error: 'Failed to update admin passcode.' });
    }
  });

  app.post('/api/admin/security/staff', requireSuperAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || 'Staff Admin').trim();
      const role: AdminRole = body.role === 'super_admin' ? 'super_admin' : 'staff_admin';
      const passcode = String(body.passcode || '').trim();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid administrator email is required.' });
        return;
      }
      if (passcode && passcode.length < 6) {
        res.status(400).json({ error: 'Staff passcode must be at least 6 characters.' });
        return;
      }

      const passcodeHash = passcode ? hashPassword(passcode) : null;
      db.prepare(
        `INSERT INTO admins (email, name, passcode_hash, role, active, created_at)
         VALUES (?, ?, ?, ?, 1, ?)
         ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = excluded.role, active = 1,
           passcode_hash = COALESCE(excluded.passcode_hash, admins.passcode_hash)`
      ).run(email, name, passcodeHash, role, new Date().toISOString());

      logAdminActivity(req, 'ADD_ADMIN_USER', 'admin', email, `Granted ${role} role to ${email}`);
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('Add staff admin error:', err);
      res.status(500).json({ error: 'Failed to add administrator account.' });
    }
  });

  app.patch('/api/admin/security/staff/:id', requireSuperAdmin, (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const body = req.body as Record<string, unknown>;
      const target = db.prepare('SELECT email, role, active FROM admins WHERE id = ?').get(id) as
        | { email: string; role: string; active: number }
        | undefined;
      if (!target) {
        res.status(404).json({ error: 'Administrator record not found.' });
        return;
      }
      if (target.email.toLowerCase() === req.auth!.email.toLowerCase() && body.active === false) {
        res.status(400).json({ error: 'You cannot deactivate your own active session.' });
        return;
      }

      const nextRole: AdminRole =
        body.role !== undefined
          ? body.role === 'super_admin'
            ? 'super_admin'
            : 'staff_admin'
          : target.role === 'staff_admin'
          ? 'staff_admin'
          : 'super_admin';
      const nextActive = body.active !== undefined ? (body.active ? 1 : 0) : target.active;

      db.prepare('UPDATE admins SET role = ?, active = ? WHERE id = ?').run(nextRole, nextActive, id);
      logAdminActivity(req, 'UPDATE_ADMIN_ROLE', 'admin', target.email, `Role=${nextRole}, Active=${Boolean(nextActive)}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('Update staff admin error:', err);
      res.status(500).json({ error: 'Failed to update administrator.' });
    }
  });

  // --- ADMIN WALLET MANAGEMENT & REFUND ROUTES ---
  app.get('/api/admin/wallet/overview', requireAdmin, (req, res) => {
    try {
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      const txStatus = String(req.query.status || '').trim();
      const txType = String(req.query.type || '').trim();

      const walletAgg = db
        .prepare(
          `SELECT COALESCE(SUM(balance_npr), 0) as totalLiabilityNpr,
                  COALESCE(SUM(total_deposits_npr), 0) as totalDepositsApprovedNpr,
                  COUNT(*) as activeWalletsCount
           FROM wallets`
        )
        .get() as Record<string, unknown>;

      const pendingDepAgg = db
        .prepare(
          `SELECT COUNT(*) as pendingDepositsCount,
                  COALESCE(SUM(amount_npr), 0) as pendingDepositsNpr
           FROM deposit_requests WHERE status = 'Pending'`
        )
        .get() as Record<string, unknown>;

      const refundAgg = db
        .prepare('SELECT COALESCE(SUM(amount_npr), 0) as totalRefundsNpr FROM refunds')
        .get() as Record<string, unknown>;

      const walletRows = db
        .prepare(
          `SELECT u.id as user_id, u.full_name, u.email, u.status as account_status,
                  COALESCE(w.balance_npr, 0) as available_balance,
                  COALESCE(w.total_deposits_npr, 0) as total_deposits,
                  COALESCE(w.total_spent_npr, 0) as total_spending,
                  COALESCE(w.updated_at, u.created_at) as updated_at,
                  (SELECT COUNT(*) FROM deposit_requests dr WHERE dr.user_id = u.id AND dr.status = 'Pending') as pending_deposits_count
           FROM users u
           LEFT JOIN wallets w ON w.user_id = u.id
           WHERE u.role = 'customer'
           ORDER BY COALESCE(w.balance_npr, 0) DESC, u.id DESC
           LIMIT 300`
        )
        .all() as Array<Record<string, unknown>>;

      const deposits = db
        .prepare('SELECT * FROM deposit_requests ORDER BY id DESC LIMIT 300')
        .all() as Array<Record<string, unknown>>;

      const txWhere: string[] = ['1=1'];
      const txParams: string[] = [];
      if (from) {
        txWhere.push('substr(wt.created_at, 1, 10) >= ?');
        txParams.push(from);
      }
      if (to) {
        txWhere.push('substr(wt.created_at, 1, 10) <= ?');
        txParams.push(to);
      }
      if (txStatus) {
        txWhere.push('wt.status = ?');
        txParams.push(txStatus);
      }
      if (txType) {
        txWhere.push('wt.type = ?');
        txParams.push(txType);
      }

      const transactions = db
        .prepare(
          `SELECT wt.*, u.full_name as user_name, u.email as user_email
           FROM wallet_transactions wt
           LEFT JOIN users u ON u.id = wt.user_id
           WHERE ${txWhere.join(' AND ')}
           ORDER BY wt.id DESC
           LIMIT 400`
        )
        .all(...txParams) as Array<Record<string, unknown>>;

      res.json({
        summary: {
          totalLiabilityNpr: Number(walletAgg.totalLiabilityNpr || 0),
          totalDepositsApprovedNpr: Number(walletAgg.totalDepositsApprovedNpr || 0),
          pendingDepositsCount: Number(pendingDepAgg.pendingDepositsCount || 0),
          pendingDepositsNpr: Number(pendingDepAgg.pendingDepositsNpr || 0),
          totalRefundsNpr: Number(refundAgg.totalRefundsNpr || 0),
          activeWalletsCount: Number(walletAgg.activeWalletsCount || 0),
        },
        wallets: walletRows.map((w) => ({
          userId: Number(w.user_id),
          fullName: String(w.full_name),
          email: String(w.email),
          accountStatus: w.account_status === 'suspended' ? 'suspended' : 'active',
          availableBalance: Number(w.available_balance || 0),
          totalDeposits: Number(w.total_deposits || 0),
          totalSpending: Number(w.total_spending || 0),
          pendingDepositsCount: Number(w.pending_deposits_count || 0),
          updatedAt: String(w.updated_at),
        })),
        deposits: deposits.map(mapDepositRow),
        transactions: transactions.map(mapWalletTxRow),
      });
    } catch (err) {
      console.error('Admin wallet overview error:', err);
      res.status(500).json({ error: 'Failed to load wallet management data.' });
    }
  });

  app.post('/api/admin/wallet/deposits/:id/approve', requireAdmin, (req: AuthRequest, res) => {
    try {
      const depositId = Number(req.params.id);
      if (!Number.isInteger(depositId) || depositId <= 0) {
        res.status(400).json({ error: 'Invalid deposit ID.' });
        return;
      }

      const now = new Date().toISOString();
      const outcome = runInTransaction(() => {
        const dep = db
          .prepare('SELECT * FROM deposit_requests WHERE id = ?')
          .get(depositId) as Record<string, unknown> | undefined;

        if (!dep) {
          const err = new Error('NOT_FOUND') as Error & { code?: string };
          err.code = 'NOT_FOUND';
          throw err;
        }
        if (dep.status !== 'Pending') {
          const err = new Error('ALREADY_PROCESSED') as Error & { code?: string };
          err.code = 'ALREADY_PROCESSED';
          throw err;
        }

        const lockRes = db
          .prepare(
            `UPDATE deposit_requests
             SET status = 'Approved', reviewed_by = ?, reviewed_at = ?, updated_at = ?
             WHERE id = ? AND status = 'Pending'`
          )
          .run(req.auth!.email, now, now, depositId);

        if (lockRes.changes !== 1) {
          const err = new Error('ALREADY_PROCESSED') as Error & { code?: string };
          err.code = 'ALREADY_PROCESSED';
          throw err;
        }

        const userId = Number(dep.user_id);
        const amountNpr = Number(dep.amount_npr);
        const depositCode = String(dep.deposit_code);
        const wallet = ensureWallet(userId);
        const prevBalance = Number(wallet.balance_npr);
        const newBalance = prevBalance + amountNpr;
        const txCode = generateCode('WTX');

        db.prepare(
          `UPDATE wallets
           SET balance_npr = balance_npr + ?, total_deposits_npr = total_deposits_npr + ?, updated_at = ?
           WHERE id = ?`
        ).run(amountNpr, amountNpr, now, wallet.id);

        db.prepare(
          `INSERT INTO wallet_transactions (
            tx_code, wallet_id, user_id, type, amount_npr, previous_balance,
            new_balance, status, reference_id, reason, admin_email, created_at
          ) VALUES (?, ?, ?, 'Deposit', ?, ?, ?, 'Completed', ?, ?, ?, ?)`
        ).run(
          txCode,
          wallet.id,
          userId,
          amountNpr,
          prevBalance,
          newBalance,
          depositCode,
          `Verified eSewa Deposit (Ref: ${dep.transaction_ref})`,
          req.auth!.email,
          now
        );

        db.prepare(
          `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, 'success', 0, ?)`
        ).run(
          userId,
          String(dep.user_email),
          depositCode,
          'Wallet Deposit Approved!',
          `Rs. ${amountNpr} has been credited to your SULOK Wallet (${depositCode}). New balance: Rs. ${newBalance}.`,
          now
        );

        return {
          depositCode,
          userName: String(dep.user_name),
          userEmail: String(dep.user_email),
          amountNpr,
          newBalance,
          transactionRef: String(dep.transaction_ref),
          txCode,
        };
      });

      logAdminActivity(
        req,
        'APPROVE_DEPOSIT',
        'deposit',
        outcome.depositCode,
        `Approved Rs. ${outcome.amountNpr} deposit for ${outcome.userEmail} (Tx: ${outcome.txCode})`
      );

      void sendWalletNotificationEmail('DEPOSIT_APPROVED', {
        referenceCode: outcome.depositCode,
        customerName: outcome.userName,
        customerEmail: outcome.userEmail,
        amountNpr: outcome.amountNpr,
        newBalance: outcome.newBalance,
        transactionRef: outcome.transactionRef,
      });

      res.json({ ok: true, ...outcome });
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'NOT_FOUND') {
        res.status(404).json({ error: 'Deposit request not found.' });
        return;
      }
      if (typed.code === 'ALREADY_PROCESSED') {
        res.status(409).json({ error: 'This deposit request has already been processed.' });
        return;
      }
      console.error('Approve deposit error:', err);
      res.status(500).json({ error: 'Failed to approve deposit.' });
    }
  });

  app.post('/api/admin/wallet/deposits/:id/reject', requireAdmin, (req: AuthRequest, res) => {
    try {
      const depositId = Number(req.params.id);
      const body = req.body as Record<string, unknown>;
      const reason = String(body.reason || '').trim().slice(0, 400);

      if (!Number.isInteger(depositId) || depositId <= 0) {
        res.status(400).json({ error: 'Invalid deposit ID.' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Please provide a clear rejection reason.' });
        return;
      }

      const now = new Date().toISOString();
      const outcome = runInTransaction(() => {
        const dep = db
          .prepare('SELECT * FROM deposit_requests WHERE id = ?')
          .get(depositId) as Record<string, unknown> | undefined;

        if (!dep) {
          const err = new Error('NOT_FOUND') as Error & { code?: string };
          err.code = 'NOT_FOUND';
          throw err;
        }
        if (dep.status !== 'Pending') {
          const err = new Error('ALREADY_PROCESSED') as Error & { code?: string };
          err.code = 'ALREADY_PROCESSED';
          throw err;
        }

        const upd = db
          .prepare(
            `UPDATE deposit_requests
             SET status = 'Rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
             WHERE id = ? AND status = 'Pending'`
          )
          .run(reason, req.auth!.email, now, now, depositId);

        if (upd.changes !== 1) {
          const err = new Error('ALREADY_PROCESSED') as Error & { code?: string };
          err.code = 'ALREADY_PROCESSED';
          throw err;
        }

        const depositCode = String(dep.deposit_code);
        db.prepare(
          `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, 'error', 0, ?)`
        ).run(
          Number(dep.user_id),
          String(dep.user_email),
          depositCode,
          'Wallet Deposit Rejected',
          `Deposit request ${depositCode} (Rs. ${dep.amount_npr}) was rejected. Reason: ${reason}`,
          now
        );

        return {
          depositCode,
          userName: String(dep.user_name),
          userEmail: String(dep.user_email),
          amountNpr: Number(dep.amount_npr),
          transactionRef: String(dep.transaction_ref),
        };
      });

      logAdminActivity(
        req,
        'REJECT_DEPOSIT',
        'deposit',
        outcome.depositCode,
        `Rejected Rs. ${outcome.amountNpr} deposit for ${outcome.userEmail}. Reason: ${reason}`
      );

      void sendWalletNotificationEmail('DEPOSIT_REJECTED', {
        referenceCode: outcome.depositCode,
        customerName: outcome.userName,
        customerEmail: outcome.userEmail,
        amountNpr: outcome.amountNpr,
        transactionRef: outcome.transactionRef,
        reason,
      });

      res.json({ ok: true });
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'NOT_FOUND') {
        res.status(404).json({ error: 'Deposit request not found.' });
        return;
      }
      if (typed.code === 'ALREADY_PROCESSED') {
        res.status(409).json({ error: 'This deposit request has already been processed.' });
        return;
      }
      console.error('Reject deposit error:', err);
      res.status(500).json({ error: 'Failed to reject deposit.' });
    }
  });

  app.post('/api/admin/wallet/adjust', requireAdmin, (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const userId = Number(body.userId);
      const type = body.type === 'Admin Debit' ? 'Admin Debit' : 'Admin Credit';
      const amountNpr = Number(body.amountNpr);
      const reason = String(body.reason || '').trim().slice(0, 300);

      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Please select a valid customer account.' });
        return;
      }
      if (!Number.isInteger(amountNpr) || amountNpr < 1 || amountNpr > 500000) {
        res.status(400).json({ error: 'Amount must be a whole number between Rs. 1 and Rs. 5,00,000.' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Please enter an adjustment reason.' });
        return;
      }

      const now = new Date().toISOString();
      const outcome = runInTransaction(() => {
        const userRow = db
          .prepare('SELECT id, full_name, email FROM users WHERE id = ?')
          .get(userId) as { id: number; full_name: string; email: string } | undefined;

        if (!userRow) {
          const err = new Error('USER_NOT_FOUND') as Error & { code?: string };
          err.code = 'USER_NOT_FOUND';
          throw err;
        }

        const wallet = ensureWallet(userId);
        const prevBalance = Number(wallet.balance_npr);

        if (type === 'Admin Debit') {
          if (prevBalance < amountNpr) {
            const err = new Error('NEGATIVE_BALANCE') as Error & { code?: string };
            err.code = 'NEGATIVE_BALANCE';
            throw err;
          }
          const deb = db
            .prepare(
              `UPDATE wallets SET balance_npr = balance_npr - ?, updated_at = ?
               WHERE id = ? AND balance_npr >= ?`
            )
            .run(amountNpr, now, wallet.id, amountNpr);
          if (deb.changes !== 1) {
            const err = new Error('NEGATIVE_BALANCE') as Error & { code?: string };
            err.code = 'NEGATIVE_BALANCE';
            throw err;
          }
        } else {
          db.prepare(
            `UPDATE wallets SET balance_npr = balance_npr + ?, updated_at = ? WHERE id = ?`
          ).run(amountNpr, now, wallet.id);
        }

        const newBalance = type === 'Admin Debit' ? prevBalance - amountNpr : prevBalance + amountNpr;
        const txCode = generateCode('WTX');

        db.prepare(
          `INSERT INTO wallet_transactions (
            tx_code, wallet_id, user_id, type, amount_npr, previous_balance,
            new_balance, status, reference_id, reason, admin_email, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?, ?)`
        ).run(
          txCode,
          wallet.id,
          userId,
          type,
          amountNpr,
          prevBalance,
          newBalance,
          txCode,
          reason,
          req.auth!.email,
          now
        );

        db.prepare(
          `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
        ).run(
          userId,
          userRow.email,
          txCode,
          type === 'Admin Credit' ? 'Wallet Balance Credited' : 'Wallet Balance Adjusted',
          `${type === 'Admin Credit' ? 'Added' : 'Deducted'} Rs. ${amountNpr}. Reason: ${reason}. New balance: Rs. ${newBalance}.`,
          type === 'Admin Credit' ? 'success' : 'warning',
          now
        );

        return {
          txCode,
          userName: userRow.full_name,
          userEmail: userRow.email,
          prevBalance,
          newBalance,
        };
      });

      logAdminActivity(
        req,
        type === 'Admin Credit' ? 'ADMIN_WALLET_CREDIT' : 'ADMIN_WALLET_DEBIT',
        'wallet',
        outcome.txCode,
        `${type} Rs. ${amountNpr} for ${outcome.userEmail}. Reason: ${reason}`
      );

      void sendWalletNotificationEmail('WALLET_ADJUSTMENT', {
        referenceCode: outcome.txCode,
        customerName: outcome.userName,
        customerEmail: outcome.userEmail,
        amountNpr,
        newBalance: outcome.newBalance,
        reason: `${type}: ${reason}`,
      });

      res.json({ ok: true, ...outcome });
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'USER_NOT_FOUND') {
        res.status(404).json({ error: 'Customer account not found.' });
        return;
      }
      if (typed.code === 'NEGATIVE_BALANCE') {
        res.status(400).json({ error: 'Cannot deduct more than available wallet balance.' });
        return;
      }
      console.error('Admin wallet adjustment error:', err);
      res.status(500).json({ error: 'Failed to adjust wallet balance.' });
    }
  });

  app.post('/api/admin/orders/:id/refund', requireAdmin, (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const body = req.body as Record<string, unknown>;
      const reason = String(body.reason || '').trim().slice(0, 400);

      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Please provide a refund reason.' });
        return;
      }

      const now = new Date().toISOString();
      const outcome = runInTransaction(() => {
        const order = db
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as Record<string, unknown> | undefined;

        if (!order) {
          const err = new Error('ORDER_NOT_FOUND') as Error & { code?: string };
          err.code = 'ORDER_NOT_FOUND';
          throw err;
        }
        if (order.payment_method !== 'Wallet') {
          const err = new Error('NOT_WALLET_ORDER') as Error & { code?: string };
          err.code = 'NOT_WALLET_ORDER';
          throw err;
        }
        if (Boolean(order.refunded)) {
          const err = new Error('ALREADY_REFUNDED') as Error & { code?: string };
          err.code = 'ALREADY_REFUNDED';
          throw err;
        }

        const existingRefund = db
          .prepare('SELECT refund_code FROM refunds WHERE order_id = ?')
          .get(orderId) as { refund_code: string } | undefined;
        if (existingRefund) {
          const err = new Error('ALREADY_REFUNDED') as Error & { code?: string };
          err.code = 'ALREADY_REFUNDED';
          throw err;
        }

        const userId = Number(order.user_id || 0);
        if (userId <= 0) {
          const err = new Error('NO_CUSTOMER_WALLET') as Error & { code?: string };
          err.code = 'NO_CUSTOMER_WALLET';
          throw err;
        }

        const lockOrder = db
          .prepare(
            `UPDATE orders
             SET refunded = 1, status = 'Rejected', admin_notes = ?, updated_at = ?
             WHERE id = ? AND refunded = 0`
          )
          .run(reason, now, orderId);

        if (lockOrder.changes !== 1) {
          const err = new Error('ALREADY_REFUNDED') as Error & { code?: string };
          err.code = 'ALREADY_REFUNDED';
          throw err;
        }

        db.prepare(
          `UPDATE payments
           SET verification_status = 'Rejected', rejection_reason = ?, verified_by = ?, verified_at = ?
           WHERE order_id = ?`
        ).run(`Refunded to Wallet: ${reason}`, req.auth!.email, now, orderId);

        const refundAmount = Number(order.payable_amount);
        const orderCode = String(order.order_code);
        const wallet = ensureWallet(userId);
        const prevBalance = Number(wallet.balance_npr);
        const newBalance = prevBalance + refundAmount;
        const refundCode = generateCode('REF');
        const txCode = generateCode('WTX');

        db.prepare(
          `UPDATE wallets SET balance_npr = balance_npr + ?, updated_at = ? WHERE id = ?`
        ).run(refundAmount, now, wallet.id);

        db.prepare(
          `INSERT INTO wallet_transactions (
            tx_code, wallet_id, user_id, type, amount_npr, previous_balance,
            new_balance, status, reference_id, reason, admin_email, created_at
          ) VALUES (?, ?, ?, 'Refund', ?, ?, ?, 'Completed', ?, ?, ?, ?)`
        ).run(
          txCode,
          wallet.id,
          userId,
          refundAmount,
          prevBalance,
          newBalance,
          orderCode,
          `Order refund (${refundCode}): ${reason}`,
          req.auth!.email,
          now
        );

        db.prepare(
          `INSERT INTO refunds (
            refund_code, order_id, order_code, user_id, amount_npr, reason, admin_email, wallet_tx_code, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(refundCode, orderId, orderCode, userId, refundAmount, reason, req.auth!.email, txCode, now);

        db.prepare(
          `INSERT INTO notifications (user_id, user_email, order_code, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, 'success', 0, ?)`
        ).run(
          userId,
          String(order.customer_email),
          orderCode,
          'Order Refund Credited to Wallet',
          `Rs. ${refundAmount} for cancelled/rejected order ${orderCode} has been refunded to your SULOK Wallet (${refundCode}).`,
          now
        );

        return {
          refundCode,
          txCode,
          orderCode,
          customerName: String(order.customer_name),
          customerEmail: String(order.customer_email),
          refundAmount,
          newBalance,
        };
      });

      logAdminActivity(
        req,
        'REFUND_ORDER_TO_WALLET',
        'order',
        outcome.orderCode,
        `Refunded Rs. ${outcome.refundAmount} to ${outcome.customerEmail} wallet (${outcome.refundCode})`
      );

      void sendWalletNotificationEmail('WALLET_REFUND', {
        referenceCode: outcome.refundCode,
        customerName: outcome.customerName,
        customerEmail: outcome.customerEmail,
        amountNpr: outcome.refundAmount,
        newBalance: outcome.newBalance,
        reason,
      });

      res.json({ ok: true, ...outcome });
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'ORDER_NOT_FOUND') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (typed.code === 'NOT_WALLET_ORDER') {
        res.status(400).json({ error: 'Only orders paid using SULOK Wallet Balance can be refunded to wallet.' });
        return;
      }
      if (typed.code === 'ALREADY_REFUNDED') {
        res.status(409).json({ error: 'This order has already been refunded.' });
        return;
      }
      if (typed.code === 'NO_CUSTOMER_WALLET') {
        res.status(400).json({ error: 'Order has no linked customer wallet.' });
        return;
      }
      console.error('Order wallet refund error:', err);
      res.status(500).json({ error: 'Failed to process refund.' });
    }
  });

  app.get('/api/admin/wallet/export', requireAdmin, (req: AuthRequest, res) => {
    try {
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      const status = String(req.query.status || '').trim();
      const where: string[] = ['1=1'];
      const params: string[] = [];
      if (from) {
        where.push('substr(wt.created_at, 1, 10) >= ?');
        params.push(from);
      }
      if (to) {
        where.push('substr(wt.created_at, 1, 10) <= ?');
        params.push(to);
      }
      if (status) {
        where.push('wt.status = ?');
        params.push(status);
      }

      const data = db
        .prepare(
          `SELECT wt.tx_code, wt.created_at, u.full_name, u.email, wt.type, wt.amount_npr,
                  wt.previous_balance, wt.new_balance, wt.status, wt.reference_id, wt.reason, wt.admin_email
           FROM wallet_transactions wt
           LEFT JOIN users u ON u.id = wt.user_id
           WHERE ${where.join(' AND ')}
           ORDER BY wt.id DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const headers = [
        'Transaction ID',
        'Date & Time',
        'Customer Name',
        'Customer Email',
        'Type',
        'Amount (NPR)',
        'Previous Balance',
        'New Balance',
        'Status',
        'Reference ID',
        'Reason',
        'Admin Identity',
      ];
      const rows = data.map((r) => [
        String(r.tx_code),
        String(r.created_at),
        String(r.full_name || ''),
        String(r.email || ''),
        String(r.type),
        Number(r.amount_npr),
        Number(r.previous_balance),
        Number(r.new_balance),
        String(r.status),
        String(r.reference_id || ''),
        String(r.reason || ''),
        String(r.admin_email || ''),
      ]);

      const csvBody = [headers, ...rows]
        .map((row) => row.map(sanitizeCsvCell).join(','))
        .join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="sulok_wallet_report_${new Date().toISOString().slice(0, 10)}.csv"`
      );
      logAdminActivity(req, 'EXPORT_WALLET_REPORT', 'wallet', 'csv', `Exported ${rows.length} wallet transactions`);
      res.send('\uFEFF' + csvBody);
    } catch (err) {
      console.error('Wallet export error:', err);
      res.status(500).json({ error: 'Failed to export wallet report.' });
    }
  });

  const httpServer = http.createServer(app);

  // Vite / Static SPA Middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SULOK GAMES HUB server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

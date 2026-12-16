import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Session & HMAC signing secret: reads from process.env with a cryptographically random in-memory fallback
const EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface SessionPayload {
  uid: string;
  userId: number;
  email: string;
  role: 'customer' | 'admin';
  adminRole?: 'super_admin' | 'staff_admin';
  exp: number;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface SurpriseTokenPayload {
  productId: number;
  discountAmount: number;
  nonce: string;
  exp: number;
}

export function signSurpriseToken(productId: number, discountAmount: number): string {
  const payload: SurpriseTokenPayload = {
    productId,
    discountAmount,
    nonce: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + 30 * 60 * 1000, // 30 minutes
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(`surprise:${body}`).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySurpriseToken(token: string, expectedProductId: number): number | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`surprise:${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SurpriseTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.productId !== expectedProductId) return null;
    if (typeof parsed.discountAmount !== 'number' || parsed.discountAmount < 0) return null;
    return parsed.discountAmount;
  } catch {
    return null;
  }
}

export function detectImageExtensionFromBuffer(buffer: Buffer): '.png' | '.jpg' | '.webp' | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return '.png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

export function safeResolveInDir(baseDir: string, filename: string): string | null {
  const cleanName = path.basename(filename);
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(cleanName)) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolvedTarget)) {
    return null;
  }
  return resolvedTarget;
}

export function maskOrderCode(orderCode: string): string {
  const parts = orderCode.split('-');
  if (parts.length < 3) return 'SGH-****';
  return `${parts[0]}-****-${parts[parts.length - 1]}`;
}

export function maskUid(uid: string): string {
  const trimmed = uid.trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.max(2, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

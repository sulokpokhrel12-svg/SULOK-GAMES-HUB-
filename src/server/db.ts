import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'sulok_games_hub.db');

export const UPLOADS_PUBLIC_DIR = path.resolve(process.cwd(), 'uploads', 'public');
export const UPLOADS_PAYMENTS_DIR = path.resolve(process.cwd(), 'uploads', 'payments');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_PUBLIC_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_PAYMENTS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure if not in transaction
    }
    throw err;
  }
}

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    full_name TEXT NOT NULL,
    age INTEGER,
    country TEXT NOT NULL DEFAULT 'Nepal',
    phone TEXT NOT NULL DEFAULT '',
    occupation TEXT NOT NULL DEFAULT 'Gamer',
    role TEXT NOT NULL DEFAULT 'customer',
    status TEXT NOT NULL DEFAULT 'active',
    avatar_url TEXT,
    profile_complete INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL DEFAULT 'Admin',
    passcode_hash TEXT,
    role TEXT NOT NULL DEFAULT 'super_admin',
    active INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    currency_name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    banner_url TEXT NOT NULL,
    requires_server INTEGER NOT NULL DEFAULT 0,
    requires_player_name INTEGER NOT NULL DEFAULT 1,
    uid_label TEXT NOT NULL DEFAULT 'Player UID',
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_slug TEXT NOT NULL,
    name TEXT NOT NULL,
    amount_label TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    availability TEXT NOT NULL DEFAULT 'in_stock',
    price_npr INTEGER NOT NULL,
    badge TEXT,
    discount_eligible INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discount_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 1,
    min_amount INTEGER NOT NULL DEFAULT 5,
    max_amount INTEGER NOT NULL DEFAULT 10,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discount_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    original_price INTEGER NOT NULL,
    discount_amount INTEGER NOT NULL,
    final_price INTEGER NOT NULL,
    customer_email TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT UNIQUE NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    user_id INTEGER,
    category_slug TEXT NOT NULL,
    game_name TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    package_name TEXT NOT NULL,
    player_uid TEXT NOT NULL,
    player_name TEXT,
    server_region TEXT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    customer_email TEXT NOT NULL,
    original_amount INTEGER NOT NULL,
    discount_amount INTEGER NOT NULL DEFAULT 0,
    payable_amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    archived INTEGER NOT NULL DEFAULT 0,
    admin_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    order_code TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'eSewa',
    transaction_ref TEXT NOT NULL,
    screenshot_filename TEXT NOT NULL,
    amount_npr INTEGER NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'Pending',
    rejection_reason TEXT NOT NULL DEFAULT '',
    verified_by TEXT,
    verified_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_email TEXT NOT NULL,
    order_code TEXT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    order_code TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_login_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_email TEXT NOT NULL,
    admin_role TEXT NOT NULL,
    method TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_email TEXT NOT NULL,
    admin_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS website_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    site_name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    hero_banner_url TEXT NOT NULL,
    announcement TEXT NOT NULL,
    esewa_qr_url TEXT NOT NULL DEFAULT '',
    esewa_enabled INTEGER NOT NULL DEFAULT 1,
    payment_instructions TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    whatsapp_number TEXT NOT NULL DEFAULT '',
    whatsapp_url TEXT NOT NULL,
    facebook_url TEXT NOT NULL,
    tiktok_url TEXT NOT NULL,
    support_info TEXT NOT NULL DEFAULT '',
    maintenance_mode INTEGER NOT NULL DEFAULT 0,
    maintenance_message TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL,
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    event_type TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL,
    balance_npr INTEGER NOT NULL DEFAULT 0 CHECK (balance_npr >= 0),
    total_deposits_npr INTEGER NOT NULL DEFAULT 0,
    total_spent_npr INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS deposit_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    deposit_code TEXT UNIQUE NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL,
    user_name TEXT NOT NULL,
    user_email TEXT NOT NULL,
    amount_npr INTEGER NOT NULL CHECK (amount_npr >= 50),
    transaction_ref TEXT NOT NULL,
    screenshot_filename TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    rejection_reason TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tx_code TEXT UNIQUE NOT NULL,
    wallet_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount_npr INTEGER NOT NULL,
    previous_balance INTEGER NOT NULL,
    new_balance INTEGER NOT NULL CHECK (new_balance >= 0),
    status TEXT NOT NULL DEFAULT 'Completed',
    reference_id TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    admin_email TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    refund_code TEXT UNIQUE NOT NULL,
    order_id INTEGER UNIQUE NOT NULL,
    order_code TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    amount_npr INTEGER NOT NULL,
    reason TEXT NOT NULL,
    admin_email TEXT NOT NULL,
    wallet_tx_code TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

// Safe idempotent column migrations for existing databases
ensureColumn('users', 'status', "TEXT NOT NULL DEFAULT 'active'");
ensureColumn('admins', 'name', "TEXT NOT NULL DEFAULT 'Admin'");
ensureColumn('admins', 'active', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('admins', 'last_login_at', 'TEXT');
ensureColumn('products', 'description', "TEXT NOT NULL DEFAULT ''");
ensureColumn('products', 'image_url', "TEXT NOT NULL DEFAULT ''");
ensureColumn('products', 'availability', "TEXT NOT NULL DEFAULT 'in_stock'");
ensureColumn('orders', 'archived', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('orders', 'payment_method', "TEXT NOT NULL DEFAULT 'eSewa'");
ensureColumn('orders', 'refunded', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('payments', 'rejection_reason', "TEXT NOT NULL DEFAULT ''");
ensureColumn('website_settings', 'esewa_enabled', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('website_settings', 'whatsapp_number', "TEXT NOT NULL DEFAULT '+977 9800000000'");
ensureColumn(
  'website_settings',
  'support_info',
  "TEXT NOT NULL DEFAULT 'Support Hours: 7:00 AM – 11:00 PM NPT daily. Average delivery time: 2–10 minutes after eSewa verification.'"
);
ensureColumn('website_settings', 'maintenance_mode', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn(
  'website_settings',
  'maintenance_message',
  "TEXT NOT NULL DEFAULT 'SULOK GAMES HUB is undergoing scheduled maintenance. Top-ups will resume shortly.'"
);

const HQ_BANNERS: Record<string, string> = {
  'free-fire': '/src/assets/images/hq_free_fire_banner_1797395002710.jpg',
  'pubg-mobile': '/src/assets/images/hq_pubg_banner_1797395002508.jpg',
  'mobile-legends': '/src/assets/images/hq_mlbb_banner_1797395003598.jpg',
  roblox: '/src/assets/images/hq_roblox_banner_1797395004325.jpg',
};

const OLD_BANNERS: Record<string, string> = {
  'free-fire': '/src/assets/images/banner_free_fire_1797393668955.jpg',
  'pubg-mobile': '/src/assets/images/banner_pubg_mobile_1797393669825.jpg',
  'mobile-legends': '/src/assets/images/banner_mobile_legends_1797393668377.jpg',
  roblox: '/src/assets/images/banner_roblox_1797393669458.jpg',
};

export function seedInitialData(): void {
  const now = new Date().toISOString();

  // Seed Website Settings
  const existingSettings = db.prepare('SELECT id FROM website_settings WHERE id = 1').get();
  if (!existingSettings) {
    db.prepare(`
      INSERT INTO website_settings (
        id, site_name, tagline, logo_url, hero_banner_url, announcement,
        esewa_qr_url, esewa_enabled, payment_instructions, contact_email,
        whatsapp_number, whatsapp_url, facebook_url, tiktok_url,
        support_info, maintenance_mode, maintenance_message, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      'SULOK GAMES HUB',
      'YOUR GAME. YOUR POWER. YOUR HUB.',
      '',
      '/src/assets/images/hero_gaming_arena_1797393666924.jpg',
      'Instant Verified Top-Ups Across Nepal · Pay via SULOK Wallet or Verified eSewa QR',
      '',
      '1. Scan the official eSewa QR code using your eSewa app.\n2. Pay the exact final payable NPR amount shown at checkout.\n3. Enter your eSewa Transaction Code / Reference ID.\n4. Upload a clear screenshot of the payment receipt.\n5. Our team verifies your payment and completes top-up within minutes.',
      'sulokpokhrel12@gmail.com',
      '+977 9800000000',
      'https://wa.me/9779800000000',
      'https://facebook.com',
      'https://tiktok.com',
      'Support Hours: 7:00 AM – 11:00 PM NPT daily. Average delivery time: 2–10 minutes after eSewa verification.',
      'SULOK GAMES HUB is undergoing scheduled maintenance. Top-ups will resume shortly.',
      now
    );
  } else {
    db.prepare(`
      UPDATE website_settings
      SET announcement = ?
      WHERE id = 1 AND lower(announcement) LIKE '%surprise%'
    `).run('Instant Verified Top-Ups Across Nepal · Pay via SULOK Wallet or Verified eSewa QR');
    db.prepare(`
      UPDATE website_settings
      SET payment_instructions = ?
      WHERE id = 1 AND lower(payment_instructions) LIKE '%reward check%'
    `).run(
      '1. Scan the official eSewa QR code using your eSewa app.\n2. Pay the exact final payable NPR amount shown at checkout.\n3. Enter your eSewa Transaction Code / Reference ID.\n4. Upload a clear screenshot of the payment receipt.\n5. Our team verifies your payment and completes top-up within minutes.'
    );
  }

  // Seed Discount Settings
  const existingDiscountSettings = db.prepare('SELECT id FROM discount_settings WHERE id = 1').get();
  if (!existingDiscountSettings) {
    db.prepare(`
      INSERT INTO discount_settings (id, enabled, min_amount, max_amount, updated_at)
      VALUES (1, 1, 5, 10, ?)
    `).run(now);
  }

  // Seed Super Admins (stored exclusively as scrypt salt:hash; never plaintext)
  const DEFAULT_PRIMARY_ADMIN_HASH =
    '75e7cc9730449e696630edd6c0d5ddd4:0a98c0cb3e8c4a6c982e691a636b97cf23183fb3d63f1ead2abf11b17338ba07981011cbf73b06ea0fdc0e537b1a3e08f7615c9ad1a0c52180c18cd39bbce527';
  const adminEmails = [
    'sulokpokhrel12@gmail.com',
    'sulokthe@gmail.com',
    process.env.ADMIN_EMAIL?.trim().toLowerCase(),
  ].filter((e): e is string => Boolean(e));

  const insertAdmin = db.prepare(`
    INSERT OR IGNORE INTO admins (email, name, passcode_hash, role, active, created_at)
    VALUES (?, 'Super Admin', ?, 'super_admin', 1, ?)
  `);
  for (const email of new Set(adminEmails)) {
    const initialHash = email === 'sulokpokhrel12@gmail.com' ? DEFAULT_PRIMARY_ADMIN_HASH : null;
    insertAdmin.run(email, initialHash, now);
  }
  db.prepare(
    `UPDATE admins
     SET passcode_hash = ?
     WHERE lower(email) = 'sulokpokhrel12@gmail.com' AND passcode_hash IS NULL`
  ).run(DEFAULT_PRIMARY_ADMIN_HASH);

  // Seed Categories
  const categoryCount = db.prepare('SELECT COUNT(*) as count FROM categories').get() as { count: number };
  if (categoryCount.count === 0) {
    const insertCat = db.prepare(`
      INSERT INTO categories (
        slug, name, currency_name, tagline, banner_url,
        requires_server, requires_player_name, uid_label, active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    insertCat.run(
      'free-fire',
      'FREE FIRE',
      'Diamonds',
      'Instant Garena Free Fire UID Diamond Top-Ups & Memberships',
      HQ_BANNERS['free-fire'],
      0,
      1,
      'Free Fire Player UID',
      1
    );
    insertCat.run(
      'pubg-mobile',
      'PUBG MOBILE',
      'UC',
      'Official Unknown Cash (UC) Direct Character ID Delivery',
      HQ_BANNERS['pubg-mobile'],
      0,
      1,
      'PUBG Character ID',
      2
    );
    insertCat.run(
      'mobile-legends',
      'MOBILE LEGENDS',
      'Diamonds',
      'MLBB Diamonds & Weekly Diamond Pass by User ID + Zone ID',
      HQ_BANNERS['mobile-legends'],
      1,
      1,
      'MLBB User ID',
      3
    );
    insertCat.run(
      'roblox',
      'ROBLOX',
      'Robux',
      'Fast Roblox Robux Top-Up Packs for Avatars & Experiences',
      HQ_BANNERS.roblox,
      0,
      1,
      'Roblox Username / User ID',
      4
    );
  } else {
    // Upgrade seeded default banners to the high-quality artworks if still using old seeded banners
    const updateBanner = db.prepare(
      'UPDATE categories SET banner_url = ? WHERE slug = ? AND banner_url = ?'
    );
    for (const [slug, newUrl] of Object.entries(HQ_BANNERS)) {
      updateBanner.run(newUrl, slug, OLD_BANNERS[slug]);
    }
  }

  // Seed Exact Price Lists
  const productCount = db.prepare('SELECT COUNT(*) as count FROM products').get() as { count: number };
  if (productCount.count === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (
        category_slug, name, amount_label, description, image_url, availability,
        price_npr, badge, discount_eligible, active, sort_order, created_at
      ) VALUES (?, ?, ?, ?, '', 'in_stock', ?, ?, ?, 1, ?, ?)
    `);

    const freeFireItems: Array<[string, string, number, string | null, number]> = [
      ['Weekly Membership', 'Weekly', 250, 'Membership', 1],
      ['Monthly Membership', 'Monthly', 1150, 'Best Value', 1],
      ['Weekly + Monthly Combo', 'Weekly + Monthly', 1350, 'Combo Pack', 1],
      ['25 Diamonds', '25 Diamonds', 38, null, 0],
      ['115 Diamonds', '115 Diamonds', 130, null, 0],
      ['240 Diamonds', '240 Diamonds', 240, null, 1],
      ['355 Diamonds', '355 Diamonds', 330, null, 1],
      ['480 Diamonds', '480 Diamonds', 460, null, 1],
      ['610 Diamonds', '610 Diamonds', 625, 'Popular', 1],
      ['850 Diamonds', '850 Diamonds', 840, null, 1],
      ['1090 Diamonds', '1090 Diamonds', 1060, null, 1],
      ['1240 Diamonds', '1240 Diamonds', 1150, null, 1],
      ['5060 Diamonds', '5060 Diamonds', 4400, 'Pro Bundle', 1],
    ];
    freeFireItems.forEach(([name, amountLabel, price, badge, eligible], idx) => {
      insertProd.run(
        'free-fire',
        name,
        amountLabel,
        `Direct UID top-up for Free Fire (${name})`,
        price,
        badge,
        eligible,
        idx + 1,
        now
      );
    });

    const pubgItems: Array<[string, string, number, string | null, number]> = [
      ['60 UC', '60 UC', 170, null, 0],
      ['120 UC', '120 UC', 330, null, 1],
      ['180 UC', '180 UC', 490, null, 1],
      ['326 UC', '326 UC', 820, 'Popular', 1],
      ['660 UC', '660 UC', 1625, 'Royale Pass', 1],
      ['1800 UC', '1800 UC', 4060, 'Pro Pack', 1],
    ];
    pubgItems.forEach(([name, amountLabel, price, badge, eligible], idx) => {
      insertProd.run(
        'pubg-mobile',
        name,
        amountLabel,
        `Official PUBG Mobile UC delivery (${name})`,
        price,
        badge,
        eligible,
        idx + 1,
        now
      );
    });

    const mlbbItems: Array<[string, string, number, string | null, number]> = [
      ['Weekly Diamond Pass', 'Weekly Pass', 295, 'Best Seller', 1],
      ['55 Diamonds', '55 Diamonds', 165, null, 0],
      ['86 Diamonds', '86 Diamonds', 235, null, 0],
      ['172 Diamonds', '172 Diamonds', 465, null, 1],
      ['344 Diamonds', '344 Diamonds', 960, 'Popular', 1],
      ['514 Diamonds', '514 Diamonds', 1470, null, 1],
      ['706 Diamonds', '706 Diamonds', 1795, null, 1],
      ['1050 Diamonds', '1050 Diamonds', 2770, null, 1],
      ['2195 Diamonds', '2195 Diamonds', 5950, 'Mythic Pack', 1],
    ];
    mlbbItems.forEach(([name, amountLabel, price, badge, eligible], idx) => {
      insertProd.run(
        'mobile-legends',
        name,
        amountLabel,
        `MLBB instant User ID + Zone ID top-up (${name})`,
        price,
        badge,
        eligible,
        idx + 1,
        now
      );
    });

    const robloxItems: Array<[string, string, number, string | null, number]> = [
      ['80 Robux', '80 Robux', 205, null, 0],
      ['160 Robux', '160 Robux', 405, null, 1],
      ['240 Robux', '240 Robux', 550, null, 1],
      ['400 Robux', '400 Robux', 980, 'Popular', 1],
      ['800 Robux', '800 Robux', 1900, null, 1],
      ['1000 Robux', '1000 Robux', 1820, 'Best Value', 1],
    ];
    robloxItems.forEach(([name, amountLabel, price, badge, eligible], idx) => {
      insertProd.run(
        'roblox',
        name,
        amountLabel,
        `Verified Roblox Robux bundle (${name})`,
        price,
        badge,
        eligible,
        idx + 1,
        now
      );
    });
  }
}

seedInitialData();

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = path.join(dataDir, 'shipping.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'merchant', 'courier')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      shipping_fee REAL NOT NULL DEFAULT 50,
      return_fee REAL NOT NULL DEFAULT 25,
      extra_kg_fee REAL NOT NULL DEFAULT 10,
      estimated_days TEXT NOT NULL DEFAULT '1-2 يوم',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      store_name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      address TEXT,
      zone_id INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      payout_method TEXT NOT NULL DEFAULT 'تحويل بنكي',
      payout_account TEXT,
      custom_discount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS couriers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      national_id TEXT,
      vehicle_type TEXT NOT NULL DEFAULT 'دراجة نارية',
      vehicle_plate TEXT,
      zone_id INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      commission_per_delivery REAL NOT NULL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'on_route', 'off_duty')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_no TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('courier_handover', 'merchant_payout')),
      entity_id INTEGER NOT NULL,
      entity_name TEXT NOT NULL,
      shipments_count INTEGER NOT NULL DEFAULT 0,
      total_cod REAL NOT NULL DEFAULT 0,
      total_shipping_fees REAL NOT NULL DEFAULT 0,
      total_return_fees REAL NOT NULL DEFAULT 0,
      total_commissions REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'كاش',
      notes TEXT,
      created_by TEXT NOT NULL DEFAULT 'النظام',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS shipments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_number TEXT NOT NULL UNIQUE,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id),
      courier_id INTEGER REFERENCES couriers(id) ON DELETE SET NULL,
      zone_id INTEGER NOT NULL REFERENCES zones(id),
      recipient_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      recipient_alt_phone TEXT,
      recipient_city TEXT NOT NULL,
      recipient_address TEXT NOT NULL,
      item_description TEXT NOT NULL,
      weight_kg REAL NOT NULL DEFAULT 1,
      pieces_count INTEGER NOT NULL DEFAULT 1,
      fragile INTEGER NOT NULL DEFAULT 0,
      allow_open INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      payment_type TEXT NOT NULL DEFAULT 'cod' CHECK(payment_type IN ('cod', 'prepaid')),
      cod_amount REAL NOT NULL DEFAULT 0,
      shipping_fee REAL NOT NULL DEFAULT 0,
      return_fee REAL NOT NULL DEFAULT 0,
      courier_commission REAL NOT NULL DEFAULT 0,
      merchant_net REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN ('pending', 'picked_up', 'in_hub', 'out_for_delivery', 'delivered', 'postponed', 'returned', 'cancelled')
      ),
      cod_collected INTEGER NOT NULL DEFAULT 0,
      courier_settled INTEGER NOT NULL DEFAULT 0,
      merchant_settled INTEGER NOT NULL DEFAULT 0,
      courier_settlement_id INTEGER REFERENCES settlements(id) ON DELETE SET NULL,
      merchant_settlement_id INTEGER REFERENCES settlements(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      delivered_at TEXT
    );

    CREATE TABLE IF NOT EXISTS shipment_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id INTEGER NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      location TEXT NOT NULL,
      note TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      ip TEXT,
      email TEXT,
      path TEXT,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
    CREATE INDEX IF NOT EXISTS idx_security_events_ip ON security_events(ip, type, created_at);

    -- Admin audit trail. No API can edit or delete it; kept permanently (rows are small).
    CREATE TABLE IF NOT EXISTS admin_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT,
      user_email TEXT,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT,
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_user ON admin_audit(user_id, id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);
    CREATE INDEX IF NOT EXISTS idx_shipments_merchant ON shipments(merchant_id);
    CREATE INDEX IF NOT EXISTS idx_shipments_courier ON shipments(courier_id);
    CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
    CREATE INDEX IF NOT EXISTS idx_events_shipment ON shipment_events(shipment_id);
  `);

  // Safe migration: add signature_data column to shipments if missing
  const cols = db.prepare('PRAGMA table_info(shipments)').all().map((c) => c.name);
  if (!cols.includes('signature_data')) {
    db.exec('ALTER TABLE shipments ADD COLUMN signature_data TEXT;');
  }

  // Safe migration: return reasons + the cash the courier actually collected
  // (COD on delivery, or only the shipping fee when the customer refuses but pays shipping)
  if (!db.prepare('PRAGMA table_info(shipments)').all().some((c) => c.name === 'cash_collected')) {
    db.exec(`
      ALTER TABLE shipments ADD COLUMN return_reason TEXT;
      ALTER TABLE shipments ADD COLUMN cash_collected REAL NOT NULL DEFAULT 0;
      UPDATE shipments SET cash_collected = cod_amount WHERE status = 'delivered' AND cod_collected = 1 AND payment_type = 'cod';
    `);
  }
  if (!db.prepare('PRAGMA table_info(shipments)').all().some((c) => c.name === 'returned_to_merchant_at')) {
    // a return stays status 'returned' for all accounting; this marks when it was handed back to the merchant
    db.exec('ALTER TABLE shipments ADD COLUMN returned_to_merchant_at TEXT;');
  }
  if (!db.prepare('PRAGMA table_info(shipments)').all().some((c) => c.name === 'return_received_at')) {
    // when the office took the returned parcel back from the courier (before it goes back to the merchant)
    db.exec('ALTER TABLE shipments ADD COLUMN return_received_at TEXT;');
  }
  if (!db.prepare('PRAGMA table_info(merchants)').all().some((c) => c.name === 'charge_return_on_paid_shipping')) {
    // per merchant: still charge the return fee when the customer refused but paid shipping
    db.exec('ALTER TABLE merchants ADD COLUMN charge_return_on_paid_shipping INTEGER NOT NULL DEFAULT 0;');
  }

  // Safe migration: password policy + session revocation columns on users
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('password_changed_at')) {
    db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;');
    db.exec('ALTER TABLE users ADD COLUMN password_changed_at INTEGER NOT NULL DEFAULT 0;');
    // One-time: end every session issued before this upgrade, so each account logs in again and gets its password checked
    db.prepare('UPDATE users SET password_changed_at = ?').run(Date.now()); // milliseconds
  }

  // Safe migration: admin two-step verification (authenticator app codes)
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'totp_secret')) {
    db.exec(`
      ALTER TABLE users ADD COLUMN totp_secret TEXT;
      ALTER TABLE users ADD COLUMN totp_pending TEXT;
      ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN totp_recovery TEXT;
    `);
  }

  // Office staff: an admin account without money, accounts or prices (owner = staff 0)
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'staff')) {
    db.exec('ALTER TABLE users ADD COLUMN staff INTEGER NOT NULL DEFAULT 0;');
  }

  // Default barcode & waybill settings
  const defaults = {
    company_name: 'A&A للشحن',
    company_tagline: 'للشحن السريع وتوصيل الطلبات',
    company_hotline: '19850',
    barcode_prefix: 'AA',
    barcode_include_year: '1',
    barcode_separator: '-',
    barcode_digits: '6',
    barcode_next_seq: '104600',
    barcode_height: '58',
    barcode_bar_width: '2',
    barcode_show_text: '1',
    barcode_show_qr: '1',
    waybill_size: 'a6',
    waybill_footer_note: 'يرجى فحص الشحنة قبل التوقيع. شكراً لاختياركم A&A للشحن.',
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v);
  }
}

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) obj[r.key] = r.value;
  return obj;
}

export function updateSettings(updates = {}) {
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined && v !== null) {
      upsert.run(String(k), String(v));
    }
  }
  return getSettings();
}

export function calculateShippingFee({ zone, weightKg = 1, customDiscount = 0 }) {
  const base = Number(zone.shipping_fee) || 0;
  const extraKg = Math.max(0, Math.ceil((Number(weightKg) || 1) - 3));
  const extraFee = extraKg * (Number(zone.extra_kg_fee) || 0);
  const discount = Number(customDiscount) || 0;
  return Math.max(0, Math.round((base + extraFee - discount) * 100) / 100);
}

export const MIN_RANDOM_DIGITS = 8;

// Random digits (crypto-grade) so one waybill doesn't reveal its neighbours' numbers.
// At least 8 digits (100 million possibilities) so guessing real shipments is impractical.
export function generateTrackingNumber() {
  const s = getSettings();
  // digits only (no letters or separators): easier to read out and type, and the barcode packs two digits per symbol
  const includeYear = s.barcode_include_year === '1' || s.barcode_include_year === 'true';
  const digits = Math.min(10, Math.max(MIN_RANDOM_DIGITS, Number(s.barcode_digits) || MIN_RANDOM_DIGITS));
  const exists = db.prepare('SELECT 1 FROM shipments WHERE tracking_number = ?');

  for (let attempt = 0; attempt < 20; attempt++) {
    const num = String(crypto.randomInt(0, 10 ** digits)).padStart(digits, '0');
    const candidate = `${includeYear ? new Date().getFullYear() : ''}${num}`;
    if (!exists.get(candidate)) return candidate;
  }
  throw new Error('Could not generate a unique tracking number'); // 20 collisions in a row means the space is nearly full
}

export function generateSettlementRef(type) {
  const prefix = type === 'courier_handover' ? 'CHV' : 'MPY';
  const year = new Date().getFullYear();
  const taken = db.prepare('SELECT 1 FROM settlements WHERE reference_no = ?');
  for (;;) {
    const ref = `${prefix}-${year}-${crypto.randomInt(10000, 100000)}`;
    if (!taken.get(ref)) return ref; // reference_no is UNIQUE: a repeat would crash the payout
  }
}

// Security log: failed logins, blocked IPs, forbidden access, server errors. Kept for 90 days.
export function logEvent(type, req, { email = null, detail = null } = {}) {
  try {
    db.prepare('INSERT INTO security_events (type, ip, email, path, detail) VALUES (?, ?, ?, ?, ?)').run(
      type,
      req?.ip || null,
      email ? String(email).slice(0, 200) : null,
      req ? `${req.method} ${req.originalUrl}`.slice(0, 300) : null,
      detail ? String(detail).slice(0, 1000) : null
    );
    db.prepare("DELETE FROM security_events WHERE created_at < datetime('now', 'localtime', '-90 days')").run();
  } catch (err) {
    console.error('logEvent failed', err);
  }
  console.warn(`[security] ${type} ip=${req?.ip} ${email || ''} ${detail || ''}`);
}

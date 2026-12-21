import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, dbPath, logEvent } from './db.js';

// Without BARQ_SECRET, use a random secret kept next to the database (never a value from the source code).
function loadSecret() {
  if (process.env.BARQ_SECRET) return process.env.BARQ_SECRET;
  const file = path.join(path.dirname(dbPath), 'token-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}
const TOKEN_SECRET = loadSecret();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// ttlSeconds overrides the session length (used for the 5-minute two-step login challenge)
export function signToken(payload, ttlSeconds) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      iat_ms: Date.now(), // millisecond issue time, compared with users.password_changed_at
      exp: Math.floor(Date.now() / 1000) + (ttlSeconds ?? 60 * 60 * 24 * (payload.role === 'admin' ? 1 : 7)),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', TOKEN_SECRET)
      .update(`${header}.${body}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function hydrateUser(userId) {
  const user = db
    .prepare(
      'SELECT id, name, email, phone, role, staff, active, must_change_password, (totp_secret IS NOT NULL) AS two_factor_enabled, created_at FROM users WHERE id = ?'
    )
    .get(userId);
  if (!user || !user.active) return null;

  let merchant = null;
  let courier = null;
  if (user.role === 'merchant') {
    merchant = db
      .prepare('SELECT id, store_name, custom_discount, zone_id, status FROM merchants WHERE user_id = ?')
      .get(user.id);
  } else if (user.role === 'courier') {
    courier = db
      .prepare('SELECT id, name, vehicle_type, zone_id, commission_per_delivery, status FROM couriers WHERE user_id = ?')
      .get(user.id);
  }

  return {
    ...user,
    merchant_id: merchant ? merchant.id : null,
    store_name: merchant ? merchant.store_name : null,
    custom_discount: merchant ? merchant.custom_discount : null, // the merchant's own price discount, for the fee preview
    courier_id: courier ? courier.id : null,
    courier_zone_id: courier ? courier.zone_id : null,
  };
}

// What an admin without two-step verification may still reach: enough to set it up
const SETUP_PATHS = new Set(['/api/auth/me', '/api/auth/password', '/api/auth/2fa/setup', '/api/auth/2fa/enable']);

export function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const payload = verifyToken(token);
  if (!payload || payload.purpose) {
    // purpose tokens (the two-step login challenge) are never a session
    return res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
  }
  const user = hydrateUser(payload.id);
  if (!user) {
    return res.status(401).json({ error: 'الحساب غير مفعل أو غير موجود' });
  }
  // A password change ends every session issued before it
  const { password_changed_at } = db.prepare('SELECT password_changed_at FROM users WHERE id = ?').get(user.id);
  if ((payload.iat_ms ?? (payload.iat || 0) * 1000) < password_changed_at) {
    return res.status(401).json({ error: 'انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى' });
  }
  const path = req.originalUrl.split('?')[0];
  if (user.must_change_password && path !== '/api/auth/me' && path !== '/api/auth/password') {
    return res.status(403).json({ error: 'يجب تغيير كلمة المرور أولاً', code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  if (user.role === 'admin' && !user.two_factor_enabled && !SETUP_PATHS.has(path)) {
    return res.status(403).json({ error: 'يجب تفعيل كود التأكيد لحساب المدير أولاً', code: 'TWO_FACTOR_SETUP_REQUIRED' });
  }
  req.user = user;
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      logEvent('forbidden', req, { email: req.user?.email, detail: `role=${req.user?.role}` });
      return res.status(403).json({ error: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
    }
    next();
  };
}

// Owner-only admin actions: money out, accounts, prices, deletes, security. Use after requireRole('admin').
export function requireOwner(req, res, next) {
  if (req.user?.staff) {
    logEvent('forbidden', req, { email: req.user.email, detail: 'staff' });
    return res.status(403).json({ error: 'الإجراء ده للمدير بس', code: 'OWNER_ONLY' });
  }
  next();
}

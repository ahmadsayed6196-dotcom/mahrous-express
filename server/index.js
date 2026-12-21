import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  dbPath,
  initSchema,
  getSettings,
  updateSettings,
  calculateShippingFee,
  generateTrackingNumber,
  generateSettlementRef,
  logEvent,
} from './db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  hydrateUser,
  requireAuth,
  requireRole,
  requireOwner,
} from './auth.js';
import { seedIfEmpty } from './seed.js';
import { vapidPublicKey, saveSubscription, removeSubscription, notifyUser, alertAdmins } from './push.js';
import { newSecret, verifyCode, otpauthUri, newRecoveryCodes, hashRecovery } from './totp.js';
import QRCode from 'qrcode';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

initSchema();
seedIfEmpty();

const app = express();
// Railway's edge proxy puts the real client IP last in X-Forwarded-For
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(express.json({ limit: '2mb' }));

// =======================
// Admin audit trail: every successful change an admin makes
// =======================
const AUDIT_ACTIONS = {
  'POST /api/admins': 'إضافة مدير',
  'PUT /api/admins/:id': 'تعديل حساب مدير',
  'PUT /api/auth/password': 'تغيير كلمة المرور الخاصة به',
  'POST /api/auth/2fa/enable': 'تفعيل كود التأكيد لحسابه',
  'POST /api/auth/2fa/recovery': 'إنشاء أكواد احتياطية جديدة لحسابه',
  'PUT /api/settings': 'تعديل إعدادات الشركة والباركود',
  'POST /api/zones': 'إضافة محافظة',
  'PUT /api/zones/:id': 'تعديل محافظة أو أسعارها',
  'POST /api/merchants': 'إضافة تاجر',
  'PUT /api/merchants/:id': 'تعديل بيانات تاجر',
  'POST /api/couriers': 'إضافة مندوب',
  'PUT /api/couriers/:id': 'تعديل بيانات مندوب',
  'POST /api/shipments': 'إضافة شحنة',
  'POST /api/shipments/bulk': 'استيراد شحنات من إكسل',
  'PATCH /api/shipments/:id/assign': 'إسناد شحنة لمندوب',
  'PATCH /api/shipments/:id/status': 'تغيير حالة شحنة',
  'PATCH /api/shipments/:id/receive-return': 'استلام مرتجع من مندوب',
  'DELETE /api/shipments/:id': 'حذف شحنة',
  'PUT /api/shipments/:id': 'تعديل بيانات وسعر شحنة',
  'POST /api/finance/courier-handover': 'استلام عهدة نقدية من مندوب',
  'POST /api/finance/merchant-payout': 'تحويل مستحقات تاجر',
};

const SECRET_KEYS = /password|signature|subscription|token|code|challenge/i;
function auditDetails(body) {
  const out = {};
  for (const [k, v] of Object.entries(body || {})) {
    if (SECRET_KEYS.test(k)) out[k] = v ? '•••' : v;
    else if (Array.isArray(v)) out[k] = `[${v.length} صف]`;
    else out[k] = v;
  }
  const json = JSON.stringify(out);
  return json === '{}' ? null : json.slice(0, 1500);
}

// A short human description of what was changed, taken from the route's own JSON reply
function auditTarget(reply, note) {
  if (note) return note;
  if (!reply) return null;
  const sh = reply.shipment;
  if (sh) return [sh.tracking_number, sh.recipient_name, sh.returned_to_merchant_at ? 'تم التسليم للتاجر' : sh.status && STATUS_LABELS[sh.status], sh.courier_name && `المندوب: ${sh.courier_name}`].filter(Boolean).join(' — ');
  const st = reply.settlement;
  if (st) return `${st.reference_no} — ${st.entity_name}: ${st.net_amount} ج.م (${st.shipments_count} شحنة)`;
  if (reply.merchant) return reply.merchant.store_name;
  if (reply.courier) return reply.courier.name;
  if (reply.zone) return reply.zone.name;
  if (reply.total_imported !== undefined) return `${reply.total_imported} شحنة مستوردة`;
  return null;
}

app.use('/api', (req, res, next) => {
  if (req.method === 'GET') return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    res.locals.auditReply = body;
    return json(body);
  };
  res.on('finish', () => {
    if (req.user?.role !== 'admin' || res.statusCode >= 400 || !req.route) return;
    const action = AUDIT_ACTIONS[`${req.method} ${req.route.path}`];
    if (!action) return;
    try {
      db.prepare(
        'INSERT INTO admin_audit (user_id, user_name, user_email, action, target, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        req.user.id,
        req.user.name,
        req.user.email,
        action,
        auditTarget(res.locals.auditReply, res.locals.auditNote) || (req.params?.id ? `#${req.params.id}` : null),
        auditDetails(req.body),
        req.ip
      );
    } catch (err) {
      console.error('audit write failed', err);
    }
  });
  next();
});

const MAX_COD = 1_000_000; // ج.م per shipment
const clampNum = (v, min, max, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : dflt;
};
const codError = (v) => {
  const n = Number(v || 0);
  return Number.isFinite(n) && n >= 0 && n <= MAX_COD ? null : `مبلغ التحصيل لازم يكون رقم من 0 لحد ${MAX_COD.toLocaleString('en')} ج.م`;
};

const STATUS_LABELS = {
  pending: 'جديدة - بانتظار الاستلام',
  picked_up: 'تم الاستلام من التاجر',
  in_hub: 'في المخزن الرئيسي',
  out_for_delivery: 'خرجت للتوصيل مع المندوب',
  delivered: 'تم التسليم بنجاح',
  postponed: 'مؤجلة بطلب العميل',
  returned: 'مرتجعة',
  cancelled: 'ملغاة',
};

const COURIER_STATUSES = new Set(['picked_up', 'out_for_delivery', 'postponed', 'delivered', 'returned']);
// the signature pad sends a PNG data URL; anything else (links, huge blobs) is refused
const SIGNATURE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{1,700000}$/;

const RETURN_REASONS = {
  evaded: 'العميل تهرب',
  refused: 'العميل رفض الاستلام',
  paid_shipping: 'العميل رفض الاستلام ودفع الشحن',
};

function nowLocal() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function getShipmentFull(id) {
  const shipment = db
    .prepare(
      `SELECT s.*,
        m.store_name AS merchant_store,
        m.owner_name AS merchant_owner,
        m.phone AS merchant_phone,
        m.address AS merchant_address,
        m.charge_return_on_paid_shipping AS merchant_charges_paid_return,
        c.name AS courier_name,
        c.phone AS courier_phone,
        c.vehicle_type AS courier_vehicle,
        z.name AS zone_name,
        z.code AS zone_code,
        z.estimated_days AS zone_estimated_days
      FROM shipments s
      JOIN merchants m ON m.id = s.merchant_id
      JOIN zones z ON z.id = s.zone_id
      LEFT JOIN couriers c ON c.id = s.courier_id
      WHERE s.id = ?`
    )
    .get(id);
  if (!shipment) return null;
  const events = db
    .prepare('SELECT * FROM shipment_events WHERE shipment_id = ? ORDER BY created_at DESC, id DESC')
    .all(id);
  return { ...shipment, events };
}

// =======================
// Auth Routes
// =======================
const MAX_LOGIN_FAILS = 10; // per IP in 15 minutes
const DUMMY_HASH = hashPassword('timing-equaliser');

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
  }
  const recentFails = db
    .prepare(
      "SELECT COUNT(*) AS n FROM security_events WHERE ip = ? AND type = 'login_failed' AND created_at > datetime('now', 'localtime', '-15 minutes')"
    )
    .get(req.ip).n;
  if (recentFails >= MAX_LOGIN_FAILS) {
    logEvent('login_blocked', req, { email });
    alertAdmins(`blocked:${req.ip}`, {
      title: '⚠️ تم حظر IP بسبب محاولات دخول خاطئة',
      body: `${req.ip} حاول الدخول ${recentFails} مرات خلال 15 دقيقة (آخر بريد: ${String(email).slice(0, 60)})`,
    });
    return res.status(429).json({ error: 'محاولات دخول خاطئة كثيرة. حاول مرة أخرى بعد 15 دقيقة' });
  }
  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(String(email).trim());
  // verify against a dummy hash when the email is unknown, so timing doesn't reveal which emails exist
  if (!verifyPassword(password, userRow?.password_hash || DUMMY_HASH) || !userRow) {
    logEvent('login_failed', req, { email });
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
  }
  if (!userRow.active) {
    return res.status(403).json({ error: 'هذا الحساب موقوف حالياً' });
  }
  if (passwordError(password)) {
    db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(userRow.id);
  }
  if (userRow.totp_secret) {
    // Password is right; the session is issued only after the authenticator code (POST /api/auth/2fa/verify)
    return res.json({ two_factor_required: true, challenge: signToken({ id: userRow.id, role: userRow.role, purpose: '2fa' }, 300) });
  }
  issueSession(req, res, userRow.id);
});

function issueSession(req, res, userId) {
  const user = hydrateUser(userId);
  if (user.role === 'admin') {
    const seen = db.prepare("SELECT ip FROM security_events WHERE type = 'admin_login' AND email = ? AND created_at > datetime('now', 'localtime', '-30 days')").all(user.email);
    if (seen.length && !seen.some((r) => r.ip === req.ip)) {
      alertAdmins(`admin-new-ip:${user.id}:${req.ip}`, {
        title: '🔐 دخول لحساب مدير من جهاز جديد',
        body: `${user.name} (${user.email}) دخل من IP جديد: ${req.ip}. لو مش انت، غيّر كلمة السر فوراً.`,
      }, { cooldownMs: 0 });
    }
    logEvent('admin_login', req, { email: user.email });
  }
  const token = signToken({ id: user.id, role: user.role });
  res.json({ token, user });
}

// =======================
// Two-step verification (admins): authenticator app codes + one-time recovery codes
// =======================
const MAX_2FA_FAILS = 5; // per account in 15 minutes

app.post('/api/auth/2fa/verify', (req, res) => {
  const { challenge, code } = req.body || {};
  const c = verifyToken(challenge);
  if (!c || c.purpose !== '2fa') {
    return res.status(401).json({ error: 'انتهت مهلة الدخول، أعد إدخال البريد وكلمة المرور', code: 'CHALLENGE_EXPIRED' });
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(c.id);
  if (!row || !row.active || !row.totp_secret || (c.iat_ms ?? 0) < row.password_changed_at) {
    return res.status(401).json({ error: 'انتهت مهلة الدخول، أعد إدخال البريد وكلمة المرور', code: 'CHALLENGE_EXPIRED' });
  }
  const fails = db
    .prepare(
      "SELECT COUNT(*) AS n FROM security_events WHERE type = '2fa_failed' AND email = ? AND created_at > datetime('now', 'localtime', '-15 minutes')"
    )
    .get(row.email).n;
  if (fails >= MAX_2FA_FAILS) {
    alertAdmins(`2fa-blocked:${row.id}`, {
      title: '⚠️ محاولات كود تأكيد خاطئة على حساب مدير',
      body: `حساب ${row.email}: كلمة المرور صحيحة لكن كود التأكيد خطأ ${fails} مرات، من IP ${req.ip}. لو مش انت، غيّر كلمة السر فوراً.`,
    });
    return res.status(429).json({ error: 'محاولات خاطئة كثيرة. حاول مرة أخرى بعد 15 دقيقة' });
  }

  const step = verifyCode(row.totp_secret, code);
  if (step !== null && step > row.totp_last_step) {
    db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, row.id); // each code works once
    return issueSession(req, res, row.id);
  }
  const hashes = JSON.parse(row.totp_recovery || '[]');
  const h = hashRecovery(code);
  if (String(code || '').replace(/[^A-Za-z2-7]/g, '').length === 8 && hashes.includes(h)) {
    db.prepare('UPDATE users SET totp_recovery = ? WHERE id = ?').run(JSON.stringify(hashes.filter((x) => x !== h)), row.id);
    logEvent('2fa_recovery_used', req, { email: row.email, detail: `باقي ${hashes.length - 1} أكواد احتياطية` });
    alertAdmins(`2fa-recovery:${row.id}:${Date.now()}`, {
      title: '🔑 تم الدخول بكود احتياطي',
      body: `${row.email} دخل بكود احتياطي من IP ${req.ip} (باقي ${hashes.length - 1}). لو مش انت، أعد تعيين كود التأكيد فوراً.`,
    }, { cooldownMs: 0 });
    return issueSession(req, res, row.id);
  }
  logEvent('2fa_failed', req, { email: row.email });
  res.status(401).json({ error: 'كود التأكيد غير صحيح' });
});

app.post('/api/auth/2fa/setup', requireAuth, requireRole('admin'), async (req, res) => {
  if (req.user.two_factor_enabled) return res.status(400).json({ error: 'كود التأكيد مفعّل بالفعل' });
  const secret = newSecret();
  db.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').run(secret, req.user.id);
  const issuer = getSettings().company_name || 'A&A';
  const uri = otpauthUri(secret, req.user.email, issuer);
  res.json({ secret, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 240 }) });
});

app.post('/api/auth/2fa/enable', requireAuth, requireRole('admin'), (req, res) => {
  const row = db.prepare('SELECT totp_secret, totp_pending FROM users WHERE id = ?').get(req.user.id);
  if (row.totp_secret) return res.status(400).json({ error: 'كود التأكيد مفعّل بالفعل' });
  if (!row.totp_pending) return res.status(400).json({ error: 'ابدأ الإعداد أولاً' });
  const step = verifyCode(row.totp_pending, req.body?.code);
  if (step === null) return res.status(400).json({ error: 'الكود غير صحيح. تأكد من وقت الموبايل واكتب الكود الحالي' });
  const codes = newRecoveryCodes();
  db.prepare('UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ?, totp_recovery = ? WHERE id = ?').run(
    step,
    JSON.stringify(codes.map(hashRecovery)),
    req.user.id
  );
  res.json({ recovery_codes: codes, user: hydrateUser(req.user.id) });
});

app.post('/api/auth/2fa/recovery', requireAuth, requireRole('admin'), (req, res) => {
  const row = db.prepare('SELECT totp_secret, totp_last_step FROM users WHERE id = ?').get(req.user.id);
  const step = row.totp_secret ? verifyCode(row.totp_secret, req.body?.code) : null;
  if (step === null || step <= row.totp_last_step) return res.status(400).json({ error: 'كود التأكيد غير صحيح' });
  const codes = newRecoveryCodes();
  db.prepare('UPDATE users SET totp_last_step = ?, totp_recovery = ? WHERE id = ?').run(step, JSON.stringify(codes.map(hashRecovery)), req.user.id);
  res.json({ recovery_codes: codes });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// =======================
// Push Notifications
// =======================
app.get('/api/push/key', (_req, res) => res.json({ publicKey: vapidPublicKey }));

app.post('/api/push/subscribe', requireAuth, (req, res) => {
  if (!saveSubscription(req.user.id, req.body?.subscription)) {
    return res.status(400).json({ error: 'اشتراك الإشعارات غير صالح' });
  }
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', requireAuth, (req, res) => {
  removeSubscription(req.user.id, req.body?.endpoint);
  res.json({ ok: true });
});

const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '11223344',
  'password', 'password1', 'qwerty123', 'abcd1234', 'asdf1234', 'aa123456', 'a1234567',
]);

// Returns an error message, or null when the password is acceptable
function passwordError(pw) {
  const p = String(pw || '');
  if (p.length < 8) return 'كلمة المرور يجب ألا تقل عن 8 أحرف';
  if (COMMON_PASSWORDS.has(p.toLowerCase()) || /^(.)\1+$/.test(p)) return 'كلمة المرور سهلة التخمين، اختر كلمة أقوى';
  return null;
}

// mustChange: the admin chose this password for someone else, so they must pick their own at next login.
// Updating password_changed_at ends that account's existing sessions.
function setUserPassword(userId, pw, { mustChange = false } = {}) {
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = ?, password_changed_at = ? WHERE id = ?').run(
    hashPassword(pw),
    mustChange ? 1 : 0,
    Date.now(),
    userId
  );
}

app.put('/api/auth/password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(current_password || '', row.password_hash)) {
    return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
  }
  const err = passwordError(new_password);
  if (err) return res.status(400).json({ error: err });
  if (verifyPassword(new_password, row.password_hash)) {
    return res.status(400).json({ error: 'اختر كلمة مرور مختلفة عن الحالية' });
  }
  setUserPassword(req.user.id, new_password);
  res.json({ token: signToken({ id: req.user.id, role: req.user.role }), user: hydrateUser(req.user.id) });
});

// =======================
// Admin Accounts Routes
// =======================
app.get('/api/admins', requireAuth, requireRole('admin'), requireOwner, (_req, res) => {
  const admins = db
    .prepare(
      "SELECT id, name, email, phone, staff, active, (totp_secret IS NOT NULL) AS two_factor_enabled, created_at FROM users WHERE role = 'admin' ORDER BY id"
    )
    .all();
  res.json({ admins });
});

app.post('/api/admins', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const { name, email, phone, password, staff } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: 'يرجى إدخال الاسم والبريد الإلكتروني' });
  const err = passwordError(password);
  if (err) return res.status(400).json({ error: err });
  try {
    const r = db
      .prepare('INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .run(String(name).trim(), String(email).trim().toLowerCase(), String(phone || '').trim(), hashPassword(password), 'admin');
    db.prepare('UPDATE users SET must_change_password = 1, staff = ? WHERE id = ?').run(staff ? 1 : 0, Number(r.lastInsertRowid));
    res.locals.auditNote = `${String(name).trim()} (${String(email).trim().toLowerCase()})`;
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch {
    res.status(400).json({ error: 'البريد الإلكتروني مستخدم مسبقاً' });
  }
});

app.put('/api/admins/:id', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'admin'").get(id);
  if (!existing) return res.status(404).json({ error: 'الحساب غير موجود' });
  res.locals.auditNote = `${existing.name} (${existing.email})`;
  const { name, phone, active, password } = req.body || {};
  if (active !== undefined && !active && id === req.user.id) {
    return res.status(400).json({ error: 'لا يمكنك إيقاف حسابك الحالي' });
  }
  if (req.body?.staff !== undefined) {
    // the caller is an owner and can't demote themself, so one owner always remains
    if (id === req.user.id) return res.status(400).json({ error: 'لا يمكنك تغيير صلاحية حسابك الحالي' });
    db.prepare('UPDATE users SET staff = ? WHERE id = ?').run(req.body.staff ? 1 : 0, id);
  }
  if (req.body?.reset_2fa) {
    if (id === req.user.id) return res.status(400).json({ error: 'لا يمكنك إعادة تعيين كود التأكيد لحسابك من هنا' });
    // they must set it up again; their open sessions end
    db.prepare(
      'UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_recovery = NULL, totp_last_step = 0, password_changed_at = ? WHERE id = ?'
    ).run(Date.now(), id);
  }
  if (password) {
    const err = passwordError(password);
    if (err) return res.status(400).json({ error: err });
    setUserPassword(id, password, { mustChange: id !== req.user.id });
  }
  db.prepare('UPDATE users SET name = ?, phone = ?, active = ? WHERE id = ?').run(
    name ?? existing.name,
    phone ?? existing.phone,
    active !== undefined ? (active ? 1 : 0) : existing.active,
    id
  );
  res.json({ ok: true });
});

// =======================
// Public Tracking Routes
// =======================
const MAX_TRACK_MISSES = 30; // unknown tracking numbers per IP in 15 minutes

// "أحمد محمد علي" -> "أحمد م." so a guessed tracking number does not reveal the full name
function maskName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
}

app.get('/api/public/track/:trackingNumber', (req, res) => {
  const misses = db
    .prepare(
      "SELECT COUNT(*) AS n FROM security_events WHERE ip = ? AND type = 'track_not_found' AND created_at > datetime('now', 'localtime', '-15 minutes')"
    )
    .get(req.ip).n;
  if (misses >= MAX_TRACK_MISSES) {
    alertAdmins(`track:${req.ip}`, {
      title: '⚠️ محاولة تخمين أرقام الشحنات',
      body: `${req.ip} جرّب ${misses} رقم شحنة غير موجود خلال 15 دقيقة وتم إيقافه مؤقتاً`,
    });
    return res.status(429).json({ error: 'محاولات بحث كثيرة. حاول مرة أخرى بعد 15 دقيقة' });
  }
  const tn = String(req.params.trackingNumber || '').trim().toUpperCase().slice(0, 40);
  const s = db
    .prepare(
      `SELECT s.id, s.tracking_number, s.status, s.recipient_name, s.recipient_city,
        s.item_description, s.pieces_count, s.weight_kg, s.payment_type, s.cod_amount,
        s.allow_open, s.fragile, s.created_at, s.updated_at, s.delivered_at,
        m.store_name AS merchant_store,
        z.name AS zone_name, z.estimated_days,
        c.name AS courier_name, c.phone AS courier_phone
      FROM shipments s
      JOIN merchants m ON m.id = s.merchant_id
      JOIN zones z ON z.id = s.zone_id
      LEFT JOIN couriers c ON c.id = s.courier_id
      WHERE upper(s.tracking_number) = ?`
    )
    .get(tn);

  if (!s) {
    logEvent('track_not_found', req, { detail: tn });
    return res.status(404).json({ error: 'لم يتم العثور على شحنة بهذا الرقم، يرجى التأكد من رقم التتبع' });
  }
  s.recipient_name = maskName(s.recipient_name);

  const events = db
    .prepare(
      'SELECT id, status, location, note, created_at FROM shipment_events WHERE shipment_id = ? ORDER BY created_at DESC, id DESC'
    )
    .all(s.id);

  res.json({ shipment: { ...s, events } });
});

// =======================
// Dashboard Route (Role-Aware)
// =======================
app.get('/api/dashboard', requireAuth, (req, res) => {
  const { role, merchant_id, courier_id } = req.user;
  let where = '1=1';
  const params = [];

  if (role === 'merchant') {
    where = 's.merchant_id = ?';
    params.push(merchant_id);
  } else if (role === 'courier') {
    where = 's.courier_id = ?';
    params.push(courier_id);
  }

  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS total_shipments,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
        SUM(CASE WHEN status IN ('picked_up', 'in_hub') THEN 1 ELSE 0 END) AS processing_count,
        SUM(CASE WHEN status = 'out_for_delivery' THEN 1 ELSE 0 END) AS out_for_delivery_count,
        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
        SUM(CASE WHEN status = 'postponed' THEN 1 ELSE 0 END) AS postponed_count,
        SUM(CASE WHEN status = 'returned' THEN 1 ELSE 0 END) AS returned_count,
        SUM(CASE WHEN status = 'delivered' AND payment_type = 'cod' THEN cod_amount ELSE 0 END) AS delivered_cod,
        SUM(CASE WHEN status = 'delivered' OR (status = 'returned' AND return_reason = 'paid_shipping') THEN shipping_fee ELSE 0 END) AS shipping_revenue,
        SUM(CASE WHEN status = 'returned' AND merchant_net < 0 THEN return_fee ELSE 0 END) AS return_revenue,
        SUM(CASE WHEN status = 'delivered' THEN courier_commission ELSE 0 END) AS total_commissions,
        SUM(CASE WHEN cod_collected = 1 AND courier_settled = 0 THEN cash_collected ELSE 0 END) AS courier_unsettled_cod,
        SUM(CASE WHEN status IN ('delivered', 'returned') AND merchant_settled = 0 THEN merchant_net ELSE 0 END) AS merchant_pending_balance,
        SUM(CASE WHEN status IN ('delivered', 'returned') AND merchant_settled = 1 THEN merchant_net ELSE 0 END) AS merchant_paid_balance
      FROM shipments s
      WHERE ${where}`
    )
    .get(...params);

  const byStatus = db
    .prepare(
      `SELECT status, COUNT(*) AS count
       FROM shipments s
       WHERE ${where}
       GROUP BY status`
    )
    .all(...params);

  const dailyTrend = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day,
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered
       FROM shipments s
       WHERE ${where}
       GROUP BY substr(created_at, 1, 10)
       ORDER BY day DESC
       LIMIT 7`
    )
    .all(...params)
    .reverse();

  const topZones = db
    .prepare(
      `SELECT z.name, COUNT(*) AS count,
        SUM(CASE WHEN s.status = 'delivered' THEN 1 ELSE 0 END) AS delivered
       FROM shipments s
       JOIN zones z ON z.id = s.zone_id
       WHERE ${where}
       GROUP BY z.id
       ORDER BY count DESC
       LIMIT 6`
    )
    .all(...params);

  const recentShipments = db
    .prepare(
      `SELECT s.id, s.tracking_number, s.recipient_name, s.recipient_city, s.status,
        s.cod_amount, s.shipping_fee, s.payment_type, s.created_at,
        m.store_name AS merchant_store, z.name AS zone_name, c.name AS courier_name
       FROM shipments s
       JOIN merchants m ON m.id = s.merchant_id
       JOIN zones z ON z.id = s.zone_id
       LEFT JOIN couriers c ON c.id = s.courier_id
       WHERE ${where}
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT 8`
    )
    .all(...params);

  const counts =
    role === 'admin'
      ? {
          merchants: db.prepare('SELECT COUNT(*) AS c FROM merchants').get().c,
          couriers: db.prepare('SELECT COUNT(*) AS c FROM couriers').get().c,
          zones: db.prepare('SELECT COUNT(*) AS c FROM zones WHERE active = 1').get().c,
        }
      : null;

  if (req.user.staff) for (const k of ['shipping_revenue', 'return_revenue', 'total_commissions']) delete totals[k]; // company income is the owner's
  res.json({ totals, byStatus, dailyTrend, topZones, recentShipments, counts });
});

// =======================
// Settings & Barcode Config Routes
// =======================
app.get('/api/settings', requireAuth, (_req, res) => {
  res.json({ settings: getSettings() });
});

app.put('/api/settings', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const allowed = [
    'company_name',
    'company_tagline',
    'company_hotline',
    'barcode_prefix',
    'barcode_include_year',
    'barcode_separator',
    'barcode_digits',
    'barcode_next_seq',
    'barcode_height',
    'barcode_bar_width',
    'barcode_show_text',
    'barcode_show_qr',
    'waybill_size',
    'waybill_footer_note',
  ];
  const patch = {};
  for (const key of allowed) {
    if (req.body && req.body[key] !== undefined) {
      patch[key] = req.body[key];
    }
  }
  const settings = updateSettings(patch);
  res.json({ settings });
});

// =======================
// Zones & Shipping Rates
// =======================
app.get('/api/zones', requireAuth, (_req, res) => {
  const zones = db
    .prepare(
      `SELECT z.*,
        (SELECT COUNT(*) FROM shipments s WHERE s.zone_id = z.id) AS shipments_count
       FROM zones z
       ORDER BY z.id ASC`
    )
    .all();
  res.json({ zones });
});

app.post('/api/zones', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const { name, code, shipping_fee, return_fee, extra_kg_fee, estimated_days } = req.body || {};
  if (!name || !code) {
    return res.status(400).json({ error: 'اسم المحافظة/المنطقة والكود مطلوبان' });
  }
  try {
    const r = db
      .prepare(
        `INSERT INTO zones (name, code, shipping_fee, return_fee, extra_kg_fee, estimated_days)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        String(code).trim().toUpperCase(),
        Number(shipping_fee) || 50,
        Number(return_fee) || 25,
        Number(extra_kg_fee) || 10,
        String(estimated_days || '1-2 يوم').trim()
      );
    const zone = db.prepare('SELECT * FROM zones WHERE id = ?').get(Number(r.lastInsertRowid));
    res.status(201).json({ zone });
  } catch (err) {
    res.status(400).json({ error: 'اسم المنطقة أو الكود مستخدم مسبقاً' });
  }
});

app.put('/api/zones/:id', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM zones WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'المنطقة غير موجودة' });

  const { name, code, shipping_fee, return_fee, extra_kg_fee, estimated_days, active } = req.body || {};
  try {
    db.prepare(
      `UPDATE zones SET name = ?, code = ?, shipping_fee = ?, return_fee = ?, extra_kg_fee = ?, estimated_days = ?, active = ?
       WHERE id = ?`
    ).run(
      name !== undefined ? String(name).trim() : existing.name,
      code !== undefined ? String(code).trim().toUpperCase() : existing.code,
      shipping_fee !== undefined ? Number(shipping_fee) : existing.shipping_fee,
      return_fee !== undefined ? Number(return_fee) : existing.return_fee,
      extra_kg_fee !== undefined ? Number(extra_kg_fee) : existing.extra_kg_fee,
      estimated_days !== undefined ? String(estimated_days).trim() : existing.estimated_days,
      active !== undefined ? (active ? 1 : 0) : existing.active,
      id
    );
    const zone = db.prepare('SELECT * FROM zones WHERE id = ?').get(id);
    res.json({ zone });
  } catch {
    res.status(400).json({ error: 'تعذر تحديث بيانات المنطقة (ربما الكود مكرر)' });
  }
});

// =======================
// Merchants Routes
// =======================
app.get('/api/merchants', requireAuth, requireRole('admin'), (_req, res) => {
  const merchants = db
    .prepare(
      `SELECT m.*, z.name AS zone_name, u.email AS login_email,
        (SELECT COUNT(*) FROM shipments s WHERE s.merchant_id = m.id) AS total_shipments,
        (SELECT COUNT(*) FROM shipments s WHERE s.merchant_id = m.id AND s.status = 'delivered') AS delivered_shipments,
        (SELECT COALESCE(SUM(s.merchant_net), 0) FROM shipments s WHERE s.merchant_id = m.id AND s.status IN ('delivered', 'returned') AND s.merchant_settled = 0) AS pending_balance
       FROM merchants m
       LEFT JOIN zones z ON z.id = m.zone_id
       LEFT JOIN users u ON u.id = m.user_id
       ORDER BY m.id DESC`
    )
    .all();
  res.json({ merchants });
});

app.post('/api/merchants', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const {
    store_name,
    owner_name,
    phone,
    email,
    password,
    address,
    zone_id,
    payout_method,
    payout_account,
    custom_discount,
    notes,
  } = req.body || {};

  if (!store_name || !owner_name || !phone || !email) {
    return res.status(400).json({ error: 'يرجى استكمال اسم المتجر واسم المسؤول والهاتف والبريد الإلكتروني' });
  }
  const pwErr = passwordError(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  try {
    const pass = hashPassword(password);
    const u = db
      .prepare('INSERT INTO users (name, email, phone, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?, 1)')
      .run(String(owner_name).trim(), String(email).trim().toLowerCase(), String(phone).trim(), pass, 'merchant');

    const r = db
      .prepare(
        `INSERT INTO merchants (user_id, store_name, owner_name, phone, email, address, zone_id, payout_method, payout_account, custom_discount, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(u.lastInsertRowid),
        String(store_name).trim(),
        String(owner_name).trim(),
        String(phone).trim(),
        String(email).trim().toLowerCase(),
        String(address || '').trim(),
        zone_id ? Number(zone_id) : null,
        String(payout_method || 'تحويل بنكي').trim(),
        String(payout_account || '').trim(),
        Number(custom_discount) || 0,
        String(notes || '').trim()
      );

    if (req.body.charge_return_on_paid_shipping) {
      db.prepare('UPDATE merchants SET charge_return_on_paid_shipping = 1 WHERE id = ?').run(Number(r.lastInsertRowid));
    }
    const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(Number(r.lastInsertRowid));
    res.status(201).json({ merchant });
  } catch (err) {
    res.status(400).json({ error: 'البريد الإلكتروني مستخدم مسبقاً' });
  }
});

app.put('/api/merchants/:id', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM merchants WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'التاجر غير موجود' });

  const {
    store_name,
    owner_name,
    phone,
    address,
    zone_id,
    payout_method,
    payout_account,
    custom_discount,
    status,
    notes,
    charge_return_on_paid_shipping,
  } = req.body || {};

  if (req.body?.password) {
    const err = passwordError(req.body.password);
    if (err) return res.status(400).json({ error: err });
    if (existing.user_id) setUserPassword(existing.user_id, req.body.password, { mustChange: true });
  }

  db.prepare(
    `UPDATE merchants
     SET store_name = ?, owner_name = ?, phone = ?, address = ?, zone_id = ?,
         payout_method = ?, payout_account = ?, custom_discount = ?, status = ?, notes = ?,
         charge_return_on_paid_shipping = ?
     WHERE id = ?`
  ).run(
    store_name ?? existing.store_name,
    owner_name ?? existing.owner_name,
    phone ?? existing.phone,
    address ?? existing.address,
    zone_id !== undefined ? (zone_id ? Number(zone_id) : null) : existing.zone_id,
    payout_method ?? existing.payout_method,
    payout_account ?? existing.payout_account,
    custom_discount !== undefined ? Number(custom_discount) : existing.custom_discount,
    status ?? existing.status,
    notes ?? existing.notes,
    charge_return_on_paid_shipping !== undefined ? (charge_return_on_paid_shipping ? 1 : 0) : existing.charge_return_on_paid_shipping,
    id
  );

  if (existing.user_id && status) {
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(status === 'active' ? 1 : 0, existing.user_id);
  }

  const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(id);
  res.json({ merchant });
});

// =======================
// Couriers Routes
// =======================
app.get('/api/couriers', requireAuth, requireRole('admin'), (_req, res) => {
  const couriers = db
    .prepare(
      `SELECT c.*, z.name AS zone_name, u.email AS login_email,
        (SELECT COUNT(*) FROM shipments s WHERE s.courier_id = c.id AND s.status IN ('picked_up', 'out_for_delivery', 'postponed')) AS active_shipments,
        (SELECT COUNT(*) FROM shipments s WHERE s.courier_id = c.id AND s.status = 'delivered') AS delivered_shipments,
        (SELECT COALESCE(SUM(s.cash_collected), 0) FROM shipments s WHERE s.courier_id = c.id AND s.cod_collected = 1 AND s.courier_settled = 0) AS cash_in_hand,
        (SELECT COALESCE(SUM(s.courier_commission), 0) FROM shipments s WHERE s.courier_id = c.id AND s.status = 'delivered' AND s.courier_settled = 0) AS unpaid_commission
       FROM couriers c
       LEFT JOIN zones z ON z.id = c.zone_id
       LEFT JOIN users u ON u.id = c.user_id
       ORDER BY c.id DESC`
    )
    .all();
  res.json({ couriers });
});

app.post('/api/couriers', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const {
    name,
    phone,
    email,
    password,
    national_id,
    vehicle_type,
    vehicle_plate,
    zone_id,
    commission_per_delivery,
  } = req.body || {};

  if (!name || !phone || !email) {
    return res.status(400).json({ error: 'يرجى إدخال اسم المندوب ورقم الهاتف والبريد الإلكتروني' });
  }
  const pwErr = passwordError(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  try {
    const pass = hashPassword(password);
    const u = db
      .prepare('INSERT INTO users (name, email, phone, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?, 1)')
      .run(String(name).trim(), String(email).trim().toLowerCase(), String(phone).trim(), pass, 'courier');

    const r = db
      .prepare(
        `INSERT INTO couriers (user_id, name, phone, national_id, vehicle_type, vehicle_plate, zone_id, commission_per_delivery)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(u.lastInsertRowid),
        String(name).trim(),
        String(phone).trim(),
        String(national_id || '').trim(),
        String(vehicle_type || 'دراجة نارية').trim(),
        String(vehicle_plate || '').trim(),
        zone_id ? Number(zone_id) : null,
        Number(commission_per_delivery) || 20
      );

    const courier = db.prepare('SELECT * FROM couriers WHERE id = ?').get(Number(r.lastInsertRowid));
    res.status(201).json({ courier });
  } catch {
    res.status(400).json({ error: 'البريد الإلكتروني مستخدم مسبقاً' });
  }
});

app.put('/api/couriers/:id', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM couriers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'المندوب غير موجود' });

  const { name, phone, national_id, vehicle_type, vehicle_plate, zone_id, commission_per_delivery, status } =
    req.body || {};

  if (req.body?.password) {
    const err = passwordError(req.body.password);
    if (err) return res.status(400).json({ error: err });
    if (existing.user_id) setUserPassword(existing.user_id, req.body.password, { mustChange: true });
  }

  db.prepare(
    `UPDATE couriers
     SET name = ?, phone = ?, national_id = ?, vehicle_type = ?, vehicle_plate = ?, zone_id = ?, commission_per_delivery = ?, status = ?
     WHERE id = ?`
  ).run(
    name ?? existing.name,
    phone ?? existing.phone,
    national_id ?? existing.national_id,
    vehicle_type ?? existing.vehicle_type,
    vehicle_plate ?? existing.vehicle_plate,
    zone_id !== undefined ? (zone_id ? Number(zone_id) : null) : existing.zone_id,
    commission_per_delivery !== undefined ? Number(commission_per_delivery) : existing.commission_per_delivery,
    status ?? existing.status,
    id
  );

  const courier = db.prepare('SELECT * FROM couriers WHERE id = ?').get(id);
  res.json({ courier });
});

// =======================
// Shipments Routes
// =======================
app.get('/api/shipments', requireAuth, (req, res) => {
  const { search, status, zone_id, courier_id, merchant_id } = req.query;
  const conditions = ['1=1'];
  const params = [];

  if (req.user.role === 'merchant') {
    conditions.push('s.merchant_id = ?');
    params.push(req.user.merchant_id);
  } else if (req.user.role === 'courier') {
    conditions.push('s.courier_id = ?');
    params.push(req.user.courier_id);
  } else {
    if (merchant_id) {
      conditions.push('s.merchant_id = ?');
      params.push(Number(merchant_id));
    }
    if (courier_id) {
      conditions.push('s.courier_id = ?');
      params.push(Number(courier_id));
    }
  }

  // merchant app groups: still moving, needs the merchant's attention, added today
  if (status === 'on_way') {
    conditions.push("s.status IN ('pending', 'picked_up', 'in_hub', 'out_for_delivery')");
  } else if (status === 'attention') {
    conditions.push("(s.status = 'postponed' OR (s.status = 'returned' AND s.returned_to_merchant_at IS NULL))");
  } else if (status === 'today') {
    conditions.push('substr(s.created_at, 1, 10) = ?');
    params.push(nowLocal().slice(0, 10));
  } else if (status === 'at_office') {
    conditions.push("s.status IN ('pending', 'picked_up', 'in_hub')");
  } else if (status === 'with_courier') {
    // what a courier still owes the office: parcels out, returns not handed in, cash not handed over
    conditions.push(
      "(s.status IN ('picked_up', 'out_for_delivery', 'postponed') OR (s.status = 'returned' AND s.return_received_at IS NULL AND s.returned_to_merchant_at IS NULL) OR (s.cod_collected = 1 AND s.courier_settled = 0))"
    );
  } else if (status === 'returned_to_merchant') {
    conditions.push("s.status = 'returned' AND s.returned_to_merchant_at IS NOT NULL");
  } else if (status === 'returned') {
    conditions.push("s.status = 'returned' AND s.returned_to_merchant_at IS NULL");
  } else if (status && status !== 'all') {
    conditions.push('s.status = ?');
    params.push(String(status));
  }
  // the shipments one payout covered (role filter above keeps it to the caller's own)
  if (req.query.settlement_id) {
    conditions.push('s.merchant_settlement_id = ?');
    params.push(Number(req.query.settlement_id));
  }
  if (zone_id) {
    conditions.push('s.zone_id = ?');
    params.push(Number(zone_id));
  }
  if (search) {
    const q = `%${String(search).trim()}%`;
    conditions.push(
      '(s.tracking_number LIKE ? OR s.recipient_name LIKE ? OR s.recipient_phone LIKE ? OR s.recipient_city LIKE ? OR m.store_name LIKE ?)'
    );
    params.push(q, q, q, q, q);
  }

  // optional paging: ?limit=100&offset=200 (without limit everything is returned, as before)
  const page = req.query.limit
    ? [Math.min(500, Math.max(1, Math.trunc(Number(req.query.limit)) || 100)), Math.max(0, Math.trunc(Number(req.query.offset)) || 0)]
    : [];
  const shipments = db
    .prepare(
      `SELECT s.*,
        m.store_name AS merchant_store,
        m.phone AS merchant_phone,
        c.name AS courier_name,
        c.phone AS courier_phone,
        z.name AS zone_name,
        z.code AS zone_code
      FROM shipments s
      JOIN merchants m ON m.id = s.merchant_id
      JOIN zones z ON z.id = s.zone_id
      LEFT JOIN couriers c ON c.id = s.courier_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY s.created_at DESC, s.id DESC${page.length ? ' LIMIT ? OFFSET ?' : ''}`
    )
    .all(...params, ...page);

  // paged callers (the shipments table) also get the total so they can offer "show more"
  if (!page.length) return res.json({ shipments });
  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM shipments s JOIN merchants m ON m.id = s.merchant_id WHERE ${conditions.join(' AND ')}`)
    .get(...params);
  res.json({ shipments, total });
});

app.get('/api/shipments/by-tracking/:trackingNumber', requireAuth, (req, res) => {
  const tn = String(req.params.trackingNumber || '').trim().toUpperCase();
  const row = db.prepare('SELECT id FROM shipments WHERE upper(tracking_number) = ?').get(tn);
  if (!row) return res.status(404).json({ error: `لم يتم العثور على شحنة برقم الباركود ${tn}` });
  const shipment = getShipmentFull(row.id);
  if (req.user.role === 'merchant' && shipment.merchant_id !== req.user.merchant_id) {
    return res.status(403).json({ error: 'هذه الشحنة غير تابعة لحسابك' });
  }
  if (req.user.role === 'courier' && shipment.courier_id && shipment.courier_id !== req.user.courier_id) {
    return res.status(403).json({ error: 'هذه الشحنة مسندة لمندوب آخر' });
  }
  res.json({ shipment });
});

app.post('/api/shipments/bulk', requireAuth, requireRole('admin', 'merchant'), (req, res) => {
  const { rows = [], default_merchant_id, default_courier_id } = req.body || {};
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'ملف الإكسل لا يحتوي على شحنات للاستيراد' });
  }
  if (rows.length > 500) {
    return res.status(400).json({ error: 'الحد الأقصى للاستيراد في الدفعة الواحدة 500 شحنة' });
  }

  const merchantId =
    req.user.role === 'merchant' ? req.user.merchant_id : Number(default_merchant_id);
  if (!merchantId) {
    return res.status(400).json({ error: 'يرجى تحديد التاجر الافتراضي للشحنات المستوردة' });
  }

  const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(merchantId);
  if (!merchant) return res.status(404).json({ error: 'التاجر المحدد غير موجود' });

  const allZones = db.prepare('SELECT * FROM zones WHERE active = 1').all();
  const courierId = req.user.role === 'admin' && default_courier_id ? Number(default_courier_id) : null;
  let courierCommission = 0;
  if (courierId) {
    const c = db.prepare('SELECT commission_per_delivery FROM couriers WHERE id = ?').get(courierId);
    courierCommission = c ? Number(c.commission_per_delivery) : 0;
  }

  const normalizeAr = (str) =>
    String(str || '')
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي');

  function matchZone(input) {
    if (!input) return allZones[0] || null;
    const raw = String(input).trim();
    const byId = allZones.find((z) => String(z.id) === raw);
    if (byId) return byId;
    const byCode = allZones.find((z) => z.code.toLowerCase() === raw.toLowerCase());
    if (byCode) return byCode;
    const norm = normalizeAr(raw);
    const exact = allZones.find((z) => normalizeAr(z.name) === norm);
    if (exact) return exact;
    const partial = allZones.find(
      (z) => normalizeAr(z.name).includes(norm) || norm.includes(normalizeAr(z.name))
    );
    return partial || null;
  }

  const insertShipment = db.prepare(
    `INSERT INTO shipments (
      tracking_number, merchant_id, courier_id, zone_id,
      recipient_name, recipient_phone, recipient_alt_phone, recipient_city, recipient_address,
      item_description, weight_kg, pieces_count, fragile, allow_open, notes,
      payment_type, cod_amount, shipping_fee, return_fee, courier_commission, merchant_net,
      status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  );
  const insertEvent = db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, 'pending', ?, ?, ?, ?, ?)`
  );

  const created = [];
  const errors = [];
  const now = nowLocal();

  rows.forEach((row, idx) => {
    const lineNo = idx + 2;
    const recipientName = String(row.recipient_name || '').trim();
    const recipientPhone = String(row.recipient_phone || '').trim();
    const recipientAddress = String(row.recipient_address || '').trim();
    const itemDesc = String(row.item_description || 'طرد شحن').trim();

    if (!recipientName || !recipientPhone || !recipientAddress) {
      errors.push({
        row: lineNo,
        reason: 'بيانات ناقصة (اسم المستلم، الهاتف، والعنوان مطلوبة)',
      });
      return;
    }

    const zone = matchZone(row.zone_id || row.zone_name);
    if (!zone) {
      errors.push({
        row: lineNo,
        reason: `المحافظة/المنطقة غير معروفة: "${row.zone_name || ''}"`,
      });
      return;
    }

    const weightKg = clampNum(row.weight_kg, 0.1, 1000, 1);
    const piecesCount = Math.round(clampNum(row.pieces_count, 1, 1000, 1));
    const rawPay = String(row.payment_type || 'cod').toLowerCase();
    const paymentType = rawPay === 'prepaid' || rawPay.includes('مدفوع') ? 'prepaid' : 'cod';
    if (codError(row.cod_amount)) {
      errors.push({ row: lineNo, reason: codError(row.cod_amount) });
      return;
    }
    const codAmount = paymentType === 'cod' ? Number(row.cod_amount) || 0 : 0;
    const shippingFee = calculateShippingFee({
      zone,
      weightKg,
      customDiscount: merchant.custom_discount,
    });
    const returnFee = Number(zone.return_fee) || 0;
    const merchantNet = paymentType === 'cod' ? codAmount - shippingFee : -shippingFee;
    const trackingNumber = generateTrackingNumber();

    const r = insertShipment.run(
      trackingNumber,
      merchant.id,
      courierId,
      zone.id,
      recipientName,
      recipientPhone,
      String(row.recipient_alt_phone || '').trim() || null,
      String(row.recipient_city || zone.name).trim(),
      recipientAddress,
      itemDesc,
      weightKg,
      piecesCount,
      row.fragile ? 1 : 0,
      row.allow_open !== undefined ? (row.allow_open ? 1 : 0) : 1,
      String(row.notes || '').trim(),
      paymentType,
      codAmount,
      shippingFee,
      returnFee,
      courierCommission,
      merchantNet,
      now,
      now
    );

    const newId = Number(r.lastInsertRowid);
    insertEvent.run(
      newId,
      req.user.role === 'merchant' ? 'استيراد إكسل (التاجر)' : 'استيراد إكسل (الإدارة)',
      `تم إنشاء الشحنة عبر استيراد شيت إكسل لمتجر ${merchant.store_name}`,
      req.user.name,
      req.user.role,
      now
    );
    created.push(getShipmentFull(newId));
  });

  res.status(201).json({ created, errors, total_imported: created.length });
});

app.get('/api/shipments/:id', requireAuth, (req, res) => {
  const shipment = getShipmentFull(Number(req.params.id));
  if (!shipment) return res.status(404).json({ error: 'الشحنة غير موجودة' });

  if (req.user.role === 'merchant' && shipment.merchant_id !== req.user.merchant_id) {
    return res.status(403).json({ error: 'غير مصرح بالوصول لهذه الشحنة' });
  }
  if (req.user.role === 'courier' && shipment.courier_id !== req.user.courier_id) {
    return res.status(403).json({ error: 'غير مصرح بالوصول لهذه الشحنة' });
  }

  res.json({ shipment });
});

app.post('/api/shipments', requireAuth, requireRole('admin', 'merchant'), (req, res) => {
  const body = req.body || {};
  const merchantId = req.user.role === 'merchant' ? req.user.merchant_id : Number(body.merchant_id);

  if (!merchantId) return res.status(400).json({ error: 'يرجى تحديد التاجر' });
  if (!body.zone_id) return res.status(400).json({ error: 'يرجى تحديد المحافظة/المنطقة' });
  if (!body.recipient_name || !body.recipient_phone || !body.recipient_address || !body.item_description) {
    return res.status(400).json({ error: 'يرجى استكمال بيانات المستلم والعنوان ووصف الشحنة' });
  }

  const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(merchantId);
  const zone = db.prepare('SELECT * FROM zones WHERE id = ?').get(Number(body.zone_id));
  if (!merchant || !zone) return res.status(400).json({ error: 'التاجر أو المنطقة غير صالحة' });

  const weightKg = clampNum(body.weight_kg, 0.1, 1000, 1);
  const paymentType = body.payment_type === 'prepaid' ? 'prepaid' : 'cod';
  if (codError(body.cod_amount)) return res.status(400).json({ error: codError(body.cod_amount) });
  const codAmount = paymentType === 'cod' ? Number(body.cod_amount) || 0 : 0;
  const shippingFee = calculateShippingFee({
    zone,
    weightKg,
    customDiscount: merchant.custom_discount,
  });
  const returnFee = Number(zone.return_fee) || 0;
  const courierId = req.user.role === 'admin' && body.courier_id ? Number(body.courier_id) : null;
  let courierCommission = 0;
  if (courierId) {
    const courier = db.prepare('SELECT commission_per_delivery FROM couriers WHERE id = ?').get(courierId);
    courierCommission = courier ? Number(courier.commission_per_delivery) : 0;
  }

  const merchantNet = paymentType === 'cod' ? codAmount - shippingFee : -shippingFee;
  const trackingNumber = generateTrackingNumber();
  const now = nowLocal();

  const resInsert = db
    .prepare(
      `INSERT INTO shipments (
        tracking_number, merchant_id, courier_id, zone_id,
        recipient_name, recipient_phone, recipient_alt_phone, recipient_city, recipient_address,
        item_description, weight_kg, pieces_count, fragile, allow_open, notes,
        payment_type, cod_amount, shipping_fee, return_fee, courier_commission, merchant_net,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
    .run(
      trackingNumber,
      merchantId,
      courierId,
      zone.id,
      String(body.recipient_name).trim(),
      String(body.recipient_phone).trim(),
      String(body.recipient_alt_phone || '').trim() || null,
      String(body.recipient_city || zone.name).trim(),
      String(body.recipient_address).trim(),
      String(body.item_description).trim(),
      weightKg,
      Math.round(clampNum(body.pieces_count, 1, 1000, 1)),
      body.fragile ? 1 : 0,
      body.allow_open !== undefined ? (body.allow_open ? 1 : 0) : 1,
      String(body.notes || '').trim(),
      paymentType,
      codAmount,
      shippingFee,
      returnFee,
      courierCommission,
      merchantNet,
      now,
      now
    );

  const shipmentId = Number(resInsert.lastInsertRowid);
  db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, 'pending', ?, ?, ?, ?, ?)`
  ).run(
    shipmentId,
    req.user.role === 'merchant' ? 'بوابة التاجر' : 'لوحة الإدارة',
    `تم تسجيل الشحنة وإصدار البوليصة رقم ${trackingNumber} لمتجر ${merchant.store_name}`,
    req.user.name,
    req.user.role,
    now
  );

  res.status(201).json({ shipment: getShipmentFull(shipmentId) });
});

// Edit a shipment's details and prices (admin). Money is recomputed for its current status.
app.put('/api/shipments/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id);
  if (!old) return res.status(404).json({ error: 'الشحنة غير موجودة' });
  if (old.merchant_settled || old.courier_settlement_id) {
    return res.status(400).json({ error: 'لا يمكن تعديل الشحنة دي لأنها اتسوّت مالياً (اتحاسب عليها التاجر أو المندوب)' });
  }
  const b = req.body || {};
  if (req.user.staff && ['shipping_fee', 'return_fee'].some((k) => b[k] !== undefined && b[k] !== '' && Number(b[k]) !== Number(old[k]))) {
    return res.status(403).json({ error: 'تغيير سعر الشحن أو المرتجع للمدير بس', code: 'OWNER_ONLY' });
  }
  const text = (k, required) => {
    if (b[k] === undefined) return old[k];
    const v = String(b[k] ?? '').trim();
    if (required && !v) throw new Error('يرجى استكمال بيانات المستلم والعنوان ووصف الشحنة');
    return v;
  };
  const money = (k) => {
    if (b[k] === undefined || b[k] === '') return null;
    const v = Number(b[k]);
    if (!Number.isFinite(v) || v < 0 || v > MAX_COD) throw new Error('المبالغ لازم تكون أرقام موجبة ومعقولة');
    return v;
  };
  let f;
  try {
    const zone = b.zone_id !== undefined ? db.prepare('SELECT * FROM zones WHERE id = ?').get(Number(b.zone_id)) : null;
    if (b.zone_id !== undefined && !zone) throw new Error('المنطقة غير صالحة');
    const paymentType = b.payment_type === undefined ? old.payment_type : b.payment_type === 'prepaid' ? 'prepaid' : 'cod';
    const weightKg = b.weight_kg !== undefined ? clampNum(b.weight_kg, 0.1, 1000, 1) : old.weight_kg;
    const zoneChanged = zone && zone.id !== old.zone_id;
    const merchant = db.prepare('SELECT custom_discount FROM merchants WHERE id = ?').get(old.merchant_id);
    // shipping fee: the admin's price if given, else recalculated when area or weight changed, else unchanged
    const shippingFee =
      money('shipping_fee') ??
      (zoneChanged || weightKg !== old.weight_kg
        ? calculateShippingFee({ zone: zone || db.prepare('SELECT * FROM zones WHERE id = ?').get(old.zone_id), weightKg, customDiscount: merchant?.custom_discount })
        : old.shipping_fee);
    const returnFee = money('return_fee') ?? (zoneChanged ? Number(zone.return_fee) || 0 : old.return_fee);
    const cod = money('cod_amount'); // validated even when prepaid ignores it
    const codAmount = paymentType === 'cod' ? cod ?? old.cod_amount : 0;
    f = {
      zone_id: zone ? zone.id : old.zone_id,
      recipient_name: text('recipient_name', true),
      recipient_phone: text('recipient_phone', true),
      recipient_alt_phone: text('recipient_alt_phone') || null,
      recipient_city: text('recipient_city') || (zone ? zone.name : old.recipient_city),
      recipient_address: text('recipient_address', true),
      item_description: text('item_description', true),
      weight_kg: weightKg,
      pieces_count: b.pieces_count !== undefined ? Math.round(clampNum(b.pieces_count, 1, 1000, 1)) : old.pieces_count,
      fragile: b.fragile !== undefined ? (b.fragile ? 1 : 0) : old.fragile,
      allow_open: b.allow_open !== undefined ? (b.allow_open ? 1 : 0) : old.allow_open,
      notes: text('notes'),
      payment_type: paymentType,
      cod_amount: codAmount,
      shipping_fee: shippingFee,
      return_fee: returnFee,
    };
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  // Same money rules as the status update, applied to the current status
  let merchantNet;
  let cash = old.cash_collected;
  if (old.status === 'returned') {
    merchantNet = old.merchant_net < 0 ? -f.return_fee : 0; // keeps "merchant charged or not" as decided at return time
    if (old.return_reason === 'paid_shipping') cash = f.shipping_fee;
  } else {
    merchantNet = f.payment_type === 'cod' ? f.cod_amount - f.shipping_fee : -f.shipping_fee;
    if (old.status === 'delivered') cash = f.payment_type === 'cod' ? f.cod_amount : 0;
  }

  db.prepare(
    `UPDATE shipments SET zone_id = ?, recipient_name = ?, recipient_phone = ?, recipient_alt_phone = ?, recipient_city = ?,
       recipient_address = ?, item_description = ?, weight_kg = ?, pieces_count = ?, fragile = ?, allow_open = ?, notes = ?,
       payment_type = ?, cod_amount = ?, shipping_fee = ?, return_fee = ?, merchant_net = ?, cash_collected = ?,
       cod_collected = CASE WHEN ? > 0 THEN cod_collected ELSE 0 END, updated_at = ?
     WHERE id = ?`
  ).run(
    f.zone_id, f.recipient_name, f.recipient_phone, f.recipient_alt_phone, f.recipient_city,
    f.recipient_address, f.item_description, f.weight_kg, f.pieces_count, f.fragile, f.allow_open, f.notes,
    f.payment_type, f.cod_amount, f.shipping_fee, f.return_fee, merchantNet, cash,
    cash, nowLocal(), id
  );

  // History line listing what changed
  const LABELS = { recipient_name: 'اسم المستلم', recipient_phone: 'الهاتف', recipient_alt_phone: 'هاتف بديل', recipient_city: 'المدينة', recipient_address: 'العنوان', item_description: 'المحتوى', weight_kg: 'الوزن', pieces_count: 'القطع', payment_type: 'طريقة الدفع', cod_amount: 'التحصيل', shipping_fee: 'مصاريف الشحن', return_fee: 'رسوم المرتجع', zone_id: 'المحافظة', notes: 'الملاحظات', fragile: 'قابل للكسر', allow_open: 'مسموح بالفتح' };
  const changes = Object.keys(LABELS)
    .filter((k) => String(old[k] ?? '') !== String(f[k] ?? ''))
    .map((k) => (['cod_amount', 'shipping_fee', 'return_fee'].includes(k) ? `${LABELS[k]} من ${old[k]} إلى ${f[k]}` : LABELS[k]));
  if (changes.length) {
    db.prepare(
      `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, old.returned_to_merchant_at ? 'returned_to_merchant' : old.status, 'لوحة الإدارة', `تعديل بيانات الشحنة — ${changes.join('، ')}`, req.user.name, req.user.role, nowLocal());
  }
  res.json({ shipment: getShipmentFull(id), changes });
});

app.patch('/api/shipments/:id/assign', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { courier_id } = req.body || {};
  const shipment = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id);
  if (!shipment) return res.status(404).json({ error: 'الشحنة غير موجودة' });
  // moving a finished shipment to another courier would move its cash and commission with it
  if (['delivered', 'returned', 'cancelled'].includes(shipment.status)) {
    return res.status(400).json({ error: `الشحنة ${shipment.tracking_number} خلصت (${STATUS_LABELS[shipment.status]}) ومينفعش تتسند لمندوب` });
  }

  const cid = courier_id ? Number(courier_id) : null;
  let courier = null;
  if (cid) {
    courier = db.prepare('SELECT * FROM couriers WHERE id = ?').get(cid);
    if (!courier) return res.status(404).json({ error: 'المندوب غير موجود' });
  }

  const now = nowLocal();
  // taken off a courier before delivery: back at the office
  const nextStatus =
    cid && (shipment.status === 'in_hub' || shipment.status === 'pending')
      ? 'out_for_delivery'
      : !cid && shipment.status === 'out_for_delivery'
        ? 'in_hub'
        : shipment.status;

  db.prepare(
    `UPDATE shipments
     SET courier_id = ?, courier_commission = ?, status = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    cid,
    courier ? Number(courier.commission_per_delivery) : 0,
    nextStatus,
    now,
    id
  );

  db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    nextStatus,
    'مركز التوزيع',
    courier
      ? `تم إسناد الشحنة للمندوب ${courier.name} (${courier.phone})`
      : 'تم إلغاء إسناد المندوب عن الشحنة',
    req.user.name,
    req.user.role,
    now
  );

  if (courier && courier.id !== shipment.courier_id) {
    notifyUser(courier.user_id, {
      title: 'شحنة جديدة مسندة إليك',
      body: `${shipment.tracking_number} — ${shipment.recipient_name} (${shipment.recipient_city || ''})`,
      url: '/courier',
    });
  }

  res.json({ shipment: getShipmentFull(id) });
});

// A return physically handed back to the merchant. Money is unchanged (it was settled as a return).
function markReturnedToMerchant(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
  const id = Number(req.params.id);
  const shipment = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id);
  if (!shipment) return res.status(404).json({ error: 'الشحنة غير موجودة' });
  if (shipment.status !== 'returned') {
    return res.status(400).json({ error: 'لازم الشحنة تكون مرتجعة الأول عشان تتسلّم للتاجر' });
  }
  if (shipment.returned_to_merchant_at) return res.status(400).json({ error: 'المرتجع ده اتسلّم للتاجر قبل كده' });
  const now = nowLocal();
  db.prepare('UPDATE shipments SET returned_to_merchant_at = ?, return_received_at = COALESCE(return_received_at, ?), updated_at = ? WHERE id = ?').run(now, now, now, id);
  const note = String(req.body?.note || '').trim();
  db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, 'returned_to_merchant', ?, ?, ?, ?, ?)`
  ).run(id, String(req.body?.location || 'مقر التاجر').trim(), note ? `تم تسليم المرتجع للتاجر — ${note}` : 'تم تسليم المرتجع للتاجر', req.user.name, req.user.role, now);
  const m = db.prepare('SELECT user_id FROM merchants WHERE id = ?').get(shipment.merchant_id);
  notifyUser(m?.user_id, { title: `تم تسليمك المرتجع ${shipment.tracking_number}`, body: `${shipment.recipient_name} — اتسلّم لك`, url: '/merchant' });
  res.json({ shipment: getShipmentFull(id) });
}

// The office takes a returned parcel back from the courier. Money is unchanged; it only records who has the parcel.
app.patch('/api/shipments/:id/receive-return', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const shipment = db.prepare('SELECT s.*, c.name AS courier_name FROM shipments s LEFT JOIN couriers c ON c.id = s.courier_id WHERE s.id = ?').get(id);
  if (!shipment) return res.status(404).json({ error: 'الشحنة غير موجودة' });
  if (shipment.status !== 'returned') return res.status(400).json({ error: `${shipment.tracking_number} مش مرتجع` });
  if (req.body?.courier_id != null && Number(req.body.courier_id) !== shipment.courier_id) {
    return res.status(400).json({ error: `${shipment.tracking_number} مش مع المندوب ده${shipment.courier_name ? ` (مع ${shipment.courier_name})` : ''}` });
  }
  if (shipment.return_received_at || shipment.returned_to_merchant_at) {
    return res.status(400).json({ error: `${shipment.tracking_number} اتسلّم في المكتب قبل كده` });
  }
  const now = nowLocal();
  db.prepare('UPDATE shipments SET return_received_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
  db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, 'returned', 'المكتب', ?, ?, ?, ?)`
  ).run(id, `المرتجع اتسلّم في المكتب${shipment.courier_name ? ` من المندوب ${shipment.courier_name}` : ''}`, req.user.name, req.user.role, now);
  res.json({ shipment: getShipmentFull(id) });
});

app.patch('/api/shipments/:id/status', requireAuth, requireRole('admin', 'courier'), (req, res) => {
  const id = Number(req.params.id);
  const { status, note, location, signature_data, return_reason } = req.body || {};
  if (status === 'returned_to_merchant') return markReturnedToMerchant(req, res);
  if (!STATUS_LABELS[status]) {
    return res.status(400).json({ error: 'حالة الشحنة غير صالحة' });
  }
  if (return_reason != null && (status !== 'returned' || !RETURN_REASONS[return_reason])) {
    return res.status(400).json({ error: 'سبب المرتجع غير صالح' });
  }
  if (status === 'returned' && req.user.role === 'courier' && !return_reason) {
    return res.status(400).json({ error: 'اختر سبب المرتجع' });
  }

  const shipment = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id);
  if (!shipment) return res.status(404).json({ error: 'الشحنة غير موجودة' });

  if (req.user.role === 'courier' && shipment.courier_id && shipment.courier_id !== req.user.courier_id) {
    return res.status(403).json({ error: 'هذه الشحنة مسندة لمندوب آخر' });
  }
  if (req.user.role === 'courier') {
    if (!COURIER_STATUSES.has(status)) {
      return res.status(403).json({ error: 'المندوب مش مسموح له يحط الحالة دي' });
    }
    // a finished shipment is final for the courier: flipping delivered -> returned would hide collected cash
    if (['delivered', 'returned', 'cancelled'].includes(shipment.status)) {
      return res.status(403).json({ error: 'الشحنة دي اتقفلت. لو فيه غلط، كلّم الإدارة تعدّلها' });
    }
    // an unassigned shipment can only be picked up by scanning, not jumped straight to delivered/returned
    if (!shipment.courier_id && !['picked_up', 'out_for_delivery'].includes(status)) {
      return res.status(403).json({ error: 'استلم الشحنة الأول قبل ما تغيّر حالتها' });
    }
  }
  if (signature_data != null && !SIGNATURE_RE.test(String(signature_data))) {
    return res.status(400).json({ error: 'التوقيع غير صالح' });
  }
  // Changing the status would rewrite money that was already paid out / handed over
  if (shipment.merchant_settled || shipment.courier_settlement_id) {
    return res.status(400).json({
      error: 'لا يمكن تغيير حالة الشحنة دي لأنها اتسوّت مالياً (اتحاسب عليها التاجر أو المندوب)',
    });
  }

  // If courier scans & picks up an unassigned shipment, auto-assign it to them
  let assignedCourierId = shipment.courier_id;
  let assignedCommission = shipment.courier_commission;
  if (req.user.role === 'courier' && !shipment.courier_id) {
    const c = db.prepare('SELECT id, commission_per_delivery FROM couriers WHERE id = ?').get(req.user.courier_id);
    if (c) {
      assignedCourierId = c.id;
      assignedCommission = Number(c.commission_per_delivery) || 0;
    }
  }

  const now = nowLocal();
  const isDelivered = status === 'delivered';
  const isReturned = status === 'returned';
  const paidShipping = isReturned && return_reason === 'paid_shipping';
  // Cash the courier now holds for this shipment and must hand over
  const cashCollected = isDelivered && shipment.payment_type === 'cod'
    ? Number(shipment.cod_amount)
    : paidShipping
    ? Number(shipment.shipping_fee)
    : isDelivered || isReturned
    ? 0
    : shipment.cash_collected;
  const codCollected = isDelivered || isReturned ? (cashCollected > 0 ? 1 : 0) : shipment.cod_collected;
  const chargeReturn = paidShipping
    ? db.prepare('SELECT charge_return_on_paid_shipping AS c FROM merchants WHERE id = ?').get(shipment.merchant_id)?.c === 1
    : true;
  const merchantNet = isReturned
    ? (chargeReturn ? -Number(shipment.return_fee) : 0)
    : shipment.payment_type === 'cod'
    ? Number(shipment.cod_amount) - Number(shipment.shipping_fee)
    : -Number(shipment.shipping_fee);

  const courierSettled =
    isDelivered && shipment.payment_type === 'prepaid'
      ? 1
      : isReturned
      ? (paidShipping ? 0 : 1) // the collected shipping fee still has to be handed over
      : shipment.courier_settled;

  db.prepare(
    `UPDATE shipments
     SET status = ?, courier_id = ?, courier_commission = ?, cod_collected = ?, cash_collected = ?, return_reason = ?, courier_settled = ?, merchant_net = ?,
         returned_to_merchant_at = NULL,
         signature_data = COALESCE(?, signature_data),
         delivered_at = CASE WHEN ? = 1 THEN ? ELSE delivered_at END,
         updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    assignedCourierId,
    assignedCommission,
    codCollected,
    cashCollected,
    isReturned ? return_reason || null : null,
    courierSettled,
    merchantNet,
    signature_data || null,
    isDelivered ? 1 : 0,
    now,
    now,
    id
  );
  // a return the office already took back stays received while it is still a return
  if (!isReturned) db.prepare('UPDATE shipments SET return_received_at = NULL WHERE id = ?').run(id);

  const defaultNote =
    isDelivered && shipment.payment_type === 'cod'
      ? `تم تسليم الشحنة للعميل وتحصيل مبلغ ${shipment.cod_amount} ج.م بنجاح`
      : paidShipping
      ? `${RETURN_REASONS.paid_shipping} — تم تحصيل ${shipment.shipping_fee} ج.م`
      : isReturned && return_reason
      ? `مرتجعة: ${RETURN_REASONS[return_reason]}`
      : STATUS_LABELS[status];

  db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    status,
    String(location || shipment.recipient_city || 'المركز الرئيسي').trim(),
    String(note ? (isReturned && return_reason ? `${defaultNote} — ${note}` : note) : defaultNote).trim(),
    req.user.name,
    req.user.role,
    now
  );

  if (status !== shipment.status) {
    const m = db.prepare('SELECT user_id FROM merchants WHERE id = ?').get(shipment.merchant_id);
    notifyUser(m?.user_id, {
      title: `تحديث الشحنة ${shipment.tracking_number}`,
      body: `${isReturned && return_reason ? `مرتجعة (${RETURN_REASONS[return_reason]})` : STATUS_LABELS[status]} — ${shipment.recipient_name}`,
      url: '/merchant',
    });
  }

  res.json({ shipment: getShipmentFull(id) });
});

app.delete('/api/shipments/:id', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, tracking_number, recipient_name, cod_amount, courier_settled, merchant_settled FROM shipments WHERE id = ?')
    .get(id);
  if (!existing) return res.status(404).json({ error: 'الشحنة غير موجودة' });
  if (existing.courier_settled || existing.merchant_settled) {
    return res.status(400).json({ error: 'لا يمكن حذف شحنة تمت تسويتها مالياً' });
  }
  res.locals.auditNote = `${existing.tracking_number} — ${existing.recipient_name} (تحصيل ${existing.cod_amount} ج.م)`;
  db.prepare('DELETE FROM shipments WHERE id = ?').run(id);
  res.json({ ok: true });
});

// =======================
// Finance & COD Settlements
// =======================
app.get('/api/finance/summary', requireAuth, requireRole('admin', 'merchant', 'courier'), (req, res) => {
  if (req.user.role === 'merchant') {
    const mId = req.user.merchant_id;
    const stats = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN status = 'delivered' AND payment_type = 'cod' THEN cod_amount ELSE 0 END), 0) AS total_cod,
          COALESCE(SUM(CASE WHEN status = 'delivered' THEN shipping_fee ELSE 0 END), 0) AS total_shipping_fees,
          COALESCE(SUM(CASE WHEN status = 'returned' AND merchant_net < 0 THEN return_fee ELSE 0 END), 0) AS total_return_fees,
          COALESCE(SUM(CASE WHEN status IN ('delivered', 'returned') AND merchant_settled = 0 THEN merchant_net ELSE 0 END), 0) AS pending_payout,
          COALESCE(SUM(CASE WHEN status IN ('delivered', 'returned') AND merchant_settled = 1 THEN merchant_net ELSE 0 END), 0) AS settled_payout,
          -- how pending_payout adds up: collected - delivery fees - return charges = pending_payout
          COALESCE(SUM(CASE WHEN status = 'delivered' AND merchant_settled = 0 AND payment_type = 'cod' THEN cod_amount ELSE 0 END), 0) AS pending_collected,
          COALESCE(SUM(CASE WHEN status = 'delivered' AND merchant_settled = 0 THEN (CASE WHEN payment_type = 'cod' THEN cod_amount ELSE 0 END) - merchant_net ELSE 0 END), 0) AS pending_delivery_fees,
          COALESCE(SUM(CASE WHEN status = 'returned' AND merchant_settled = 0 THEN -merchant_net ELSE 0 END), 0) AS pending_return_charges,
          COALESCE(SUM(CASE WHEN status = 'delivered' AND merchant_settled = 0 THEN 1 ELSE 0 END), 0) AS pending_delivered_count,
          COALESCE(SUM(CASE WHEN status = 'returned' AND merchant_settled = 0 AND merchant_net <> 0 THEN 1 ELSE 0 END), 0) AS pending_returned_count
        FROM shipments WHERE merchant_id = ?`
      )
      .get(mId);
    const settlements = db
      .prepare("SELECT * FROM settlements WHERE type = 'merchant_payout' AND entity_id = ? ORDER BY created_at DESC")
      .all(mId);
    return res.json({ stats, settlements });
  }

  if (req.user.role === 'courier') {
    const cId = req.user.courier_id;
    const stats = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN cod_collected = 1 AND courier_settled = 0 THEN cash_collected ELSE 0 END), 0) AS cash_in_hand,
          COALESCE(SUM(CASE WHEN status = 'delivered' AND courier_settled = 0 THEN courier_commission ELSE 0 END), 0) AS pending_commission,
          COALESCE(SUM(CASE WHEN status = 'delivered' AND courier_settled = 1 THEN courier_commission ELSE 0 END), 0) AS earned_commission,
          COUNT(CASE WHEN cod_collected = 1 AND courier_settled = 0 THEN 1 END) AS unsettled_count
        FROM shipments WHERE courier_id = ?`
      )
      .get(cId);
    const settlements = db
      .prepare("SELECT * FROM settlements WHERE type = 'courier_handover' AND entity_id = ? ORDER BY created_at DESC")
      .all(cId);
    return res.json({ stats, settlements });
  }

  // Admin complete financial view
  const overview = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'delivered' AND payment_type = 'cod' THEN cod_amount ELSE 0 END), 0) AS total_cod_collected,
        COALESCE(SUM(CASE WHEN cod_collected = 1 AND courier_settled = 0 THEN cash_collected ELSE 0 END), 0) AS unremitted_courier_cash,
        COALESCE(SUM(CASE WHEN status IN ('delivered', 'returned') AND merchant_settled = 0 THEN merchant_net ELSE 0 END), 0) AS pending_merchant_payouts,
        COALESCE(SUM(CASE WHEN status = 'delivered' OR (status = 'returned' AND return_reason = 'paid_shipping') THEN shipping_fee ELSE 0 END), 0) AS gross_shipping_revenue,
        COALESCE(SUM(CASE WHEN status = 'returned' AND merchant_net < 0 THEN return_fee ELSE 0 END), 0) AS gross_return_revenue,
        COALESCE(SUM(CASE WHEN status = 'delivered' THEN courier_commission ELSE 0 END), 0) AS total_courier_commissions
      FROM shipments`
    )
    .get();

  overview.net_company_profit =
    overview.gross_shipping_revenue + overview.gross_return_revenue - overview.total_courier_commissions;
  if (req.user.staff) {
    for (const k of ['gross_shipping_revenue', 'gross_return_revenue', 'total_courier_commissions', 'net_company_profit']) delete overview[k];
  }

  const courierBalances = db
    .prepare(
      `SELECT c.id, c.name, c.phone, c.vehicle_type,
        COUNT(s.id) AS shipments_count,
        COALESCE(SUM(s.cash_collected), 0) AS total_cod,
        COALESCE(SUM(CASE WHEN s.status = 'delivered' THEN s.courier_commission ELSE 0 END), 0) AS total_commission,
        COALESCE(SUM(s.cash_collected), 0) - COALESCE(SUM(CASE WHEN s.status = 'delivered' THEN s.courier_commission ELSE 0 END), 0) AS net_handover
      FROM couriers c
      JOIN shipments s ON s.courier_id = c.id
      WHERE s.cod_collected = 1 AND s.courier_settled = 0
      GROUP BY c.id
      ORDER BY total_cod DESC`
    )
    .all();

  const merchantBalances = db
    .prepare(
      `SELECT m.id, m.store_name, m.owner_name, m.phone, m.payout_method, m.payout_account,
        COUNT(s.id) AS shipments_count,
        SUM(CASE WHEN s.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
        SUM(CASE WHEN s.status = 'returned' THEN 1 ELSE 0 END) AS returned_count,
        COALESCE(SUM(CASE WHEN s.status = 'delivered' AND s.payment_type = 'cod' THEN s.cod_amount ELSE 0 END), 0) AS total_cod,
        COALESCE(SUM(CASE WHEN s.status = 'delivered' THEN s.shipping_fee ELSE 0 END), 0) AS total_shipping_fees,
        COALESCE(SUM(CASE WHEN s.status = 'returned' THEN s.return_fee ELSE 0 END), 0) AS total_return_fees,
        COALESCE(SUM(s.merchant_net), 0) AS net_payout,
        -- same breakdown the merchant sees in their app: collected - delivery fees - return charges = net_payout
        COALESCE(SUM(CASE WHEN s.status = 'delivered' AND s.payment_type = 'cod' THEN s.cod_amount ELSE 0 END), 0) AS pending_collected,
        COALESCE(SUM(CASE WHEN s.status = 'delivered' THEN (CASE WHEN s.payment_type = 'cod' THEN s.cod_amount ELSE 0 END) - s.merchant_net ELSE 0 END), 0) AS pending_delivery_fees,
        COALESCE(SUM(CASE WHEN s.status = 'returned' THEN -s.merchant_net ELSE 0 END), 0) AS pending_return_charges,
        SUM(CASE WHEN s.status = 'returned' AND s.merchant_net <> 0 THEN 1 ELSE 0 END) AS charged_returns,
        MIN(COALESCE(s.delivered_at, s.updated_at)) AS oldest
      FROM merchants m
      JOIN shipments s ON s.merchant_id = m.id
      WHERE s.status IN ('delivered', 'returned') AND s.merchant_settled = 0
      GROUP BY m.id
      ORDER BY net_payout DESC`
    )
    .all();

  const settlements = db.prepare('SELECT * FROM settlements ORDER BY created_at DESC, id DESC LIMIT 50').all();

  res.json({ overview, courierBalances, merchantBalances, settlements });
});

app.post('/api/finance/courier-handover', requireAuth, requireRole('admin'), (req, res) => {
  const { courier_id, payment_method, notes } = req.body || {};
  const courier = db.prepare('SELECT * FROM couriers WHERE id = ?').get(Number(courier_id));
  if (!courier) return res.status(404).json({ error: 'المندوب غير موجود' });

  const shipments = db
    .prepare(
      `SELECT * FROM shipments
       WHERE courier_id = ? AND cod_collected = 1 AND courier_settled = 0`
    )
    .all(courier.id);

  if (shipments.length === 0) {
    return res.status(400).json({ error: 'لا توجد مبالغ تحصيل غير موردة لهذا المندوب' });
  }

  // cash_collected: the COD of delivered shipments, or the shipping fee a refusing customer paid
  const totalCod = shipments.reduce((sum, s) => sum + Number(s.cash_collected), 0);
  const totalShipping = shipments.reduce((sum, s) => sum + Number(s.shipping_fee), 0);
  // commission is earned on deliveries only, as before
  const totalCommissions = shipments.reduce((sum, s) => sum + (s.status === 'delivered' ? Number(s.courier_commission) : 0), 0);
  const netHandover = totalCod - totalCommissions;
  // the office counted the amount on screen; a delivery recorded since then changes it
  const expected = req.body?.expected_amount;
  if (expected !== undefined && Math.abs(Number(expected) - netHandover) > 0.001) {
    return res.status(409).json({ error: `الحساب اتغيّر (بقى ${netHandover} ج.م) — راجع الشحنات وعدّ تاني`, code: 'AMOUNT_CHANGED', net_amount: netHandover });
  }
  const ref = generateSettlementRef('courier_handover');
  const now = nowLocal();

  const r = db
    .prepare(
      `INSERT INTO settlements (
        reference_no, type, entity_id, entity_name, shipments_count,
        total_cod, total_shipping_fees, total_return_fees, total_commissions, net_amount,
        payment_method, notes, created_by, created_at
      ) VALUES (?, 'courier_handover', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      ref,
      courier.id,
      courier.name,
      shipments.length,
      totalCod,
      totalShipping,
      totalCommissions,
      netHandover,
      String(payment_method || 'كاش').trim(),
      String(notes || `توريد عهدة ${shipments.length} شحنات مسلمة`).trim(),
      req.user.name,
      now
    );

  const settlementId = Number(r.lastInsertRowid);
  const markStmt = db.prepare(
    'UPDATE shipments SET courier_settled = 1, courier_settlement_id = ?, updated_at = ? WHERE id = ?'
  );
  for (const s of shipments) {
    markStmt.run(settlementId, now, s.id);
  }

  const settlement = db.prepare('SELECT * FROM settlements WHERE id = ?').get(settlementId);
  res.status(201).json({ settlement });
});

app.post('/api/finance/merchant-payout', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const { merchant_id, payment_method, notes } = req.body || {};
  const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(Number(merchant_id));
  if (!merchant) return res.status(404).json({ error: 'التاجر غير موجود' });

  const shipments = db
    .prepare(
      `SELECT * FROM shipments
       WHERE merchant_id = ? AND status IN ('delivered', 'returned') AND merchant_settled = 0`
    )
    .all(merchant.id);

  if (shipments.length === 0) {
    return res.status(400).json({ error: 'لا توجد شحنات جاهزة للتسوية لهذا التاجر' });
  }

  const totalCod = shipments.reduce(
    (sum, s) => sum + (s.status === 'delivered' && s.payment_type === 'cod' ? Number(s.cod_amount) : 0),
    0
  );
  const totalShipping = shipments.reduce(
    (sum, s) => sum + (s.status === 'delivered' ? Number(s.shipping_fee) : 0),
    0
  );
  const totalReturn = shipments.reduce(
    (sum, s) => sum + (s.status === 'returned' && Number(s.merchant_net) < 0 ? Number(s.return_fee) : 0),
    0
  );
  const netPayout = shipments.reduce((sum, s) => sum + Number(s.merchant_net), 0);
  // the owner transferred the amount on screen; a shipment closed since then changes it
  const expected = req.body?.expected_amount;
  if (expected !== undefined && Math.abs(Number(expected) - netPayout) > 0.001) {
    return res.status(409).json({ error: `المستحق اتغيّر (بقى ${netPayout} ج.م) — راجع قبل ما تحوّل`, code: 'AMOUNT_CHANGED', net_amount: netPayout });
  }
  const ref = generateSettlementRef('merchant_payout');
  const now = nowLocal();

  const r = db
    .prepare(
      `INSERT INTO settlements (
        reference_no, type, entity_id, entity_name, shipments_count,
        total_cod, total_shipping_fees, total_return_fees, total_commissions, net_amount,
        payment_method, notes, created_by, created_at
      ) VALUES (?, 'merchant_payout', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
    )
    .run(
      ref,
      merchant.id,
      merchant.store_name,
      shipments.length,
      totalCod,
      totalShipping,
      totalReturn,
      netPayout,
      String(payment_method || merchant.payout_method || 'تحويل بنكي').trim(),
      String(notes || `تسوية ${shipments.length} شحنات — ${merchant.payout_account || ''}`).trim(),
      req.user.name,
      now
    );

  const settlementId = Number(r.lastInsertRowid);
  const markStmt = db.prepare(
    'UPDATE shipments SET merchant_settled = 1, merchant_settlement_id = ?, updated_at = ? WHERE id = ?'
  );
  for (const s of shipments) {
    markStmt.run(settlementId, now, s.id);
  }

  notifyUser(merchant.user_id, {
    title: 'تم تحويل مستحقاتك',
    body: `${netPayout} ج.م عن ${shipments.length} شحنة — ${ref}`,
    url: '/merchant',
  });

  const settlement = db.prepare('SELECT * FROM settlements WHERE id = ?').get(settlementId);
  res.status(201).json({ settlement });
});

app.get('/api/security-events', requireAuth, requireRole('admin'), requireOwner, (_req, res) => {
  const events = db.prepare('SELECT * FROM security_events ORDER BY id DESC LIMIT 300').all();
  const last24h = db
    .prepare(
      "SELECT type, COUNT(*) AS n FROM security_events WHERE created_at > datetime('now', 'localtime', '-1 day') GROUP BY type"
    )
    .all();
  const topIps = db
    .prepare(
      "SELECT ip, COUNT(*) AS n FROM security_events WHERE type IN ('login_failed', 'login_blocked', 'forbidden') AND created_at > datetime('now', 'localtime', '-1 day') GROUP BY ip ORDER BY n DESC LIMIT 5"
    )
    .all();
  res.json({ events, last24h, topIps });
});

app.get('/api/admin/audit', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const where = [];
  const params = [];
  if (req.query.user_id) {
    where.push('user_id = ?');
    params.push(Number(req.query.user_id));
  }
  if (req.query.q) {
    where.push("(action LIKE ? OR target LIKE ? OR details LIKE ? OR user_name LIKE ?)");
    const like = `%${String(req.query.q).slice(0, 100)}%`;
    params.push(like, like, like, like);
  }
  const entries = db
    .prepare(`SELECT * FROM admin_audit ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`)
    .all(...params);
  res.json({ entries });
});

// Consistent copy of the whole database (safe while the app is running), for the admin to keep off Railway
// The admin home: what needs doing today. Money totals only for the owner.
app.get('/api/admin/today', requireAuth, requireRole('admin'), (req, res) => {
  const today = nowLocal().slice(0, 10);
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const unassigned = one("SELECT COUNT(*) AS n FROM shipments WHERE status IN ('pending', 'picked_up', 'in_hub') AND courier_id IS NULL").n;
  const couriers = db
    .prepare(
      `SELECT c.id, c.name, c.phone,
        COALESCE(SUM(CASE WHEN s.cod_collected = 1 AND s.courier_settled = 0 THEN s.cash_collected ELSE 0 END), 0) AS cash,
        COALESCE(SUM(CASE WHEN s.cod_collected = 1 AND s.courier_settled = 0 AND s.status = 'delivered' THEN s.courier_commission ELSE 0 END), 0) AS commission,
        COALESCE(SUM(CASE WHEN s.status = 'returned' AND s.return_received_at IS NULL AND s.returned_to_merchant_at IS NULL THEN 1 ELSE 0 END), 0) AS returns_with_him,
        COALESCE(SUM(CASE WHEN s.status = 'out_for_delivery' THEN 1 ELSE 0 END), 0) AS out_now
      FROM couriers c JOIN shipments s ON s.courier_id = c.id
      GROUP BY c.id
      HAVING cash > 0 OR returns_with_him > 0 OR out_now > 0
      ORDER BY cash DESC, c.name`
    )
    .all()
    .map((c) => ({ ...c, handover: c.cash - c.commission }));
  const returnsAtOffice = one(
    `SELECT COUNT(*) AS n, MIN(return_received_at) AS oldest FROM shipments
     WHERE status = 'returned' AND return_received_at IS NOT NULL AND returned_to_merchant_at IS NULL`
  );
  const merchantsDue = one(
    `SELECT COUNT(*) AS n, COALESCE(SUM(due), 0) AS total, MIN(oldest) AS oldest FROM (
       SELECT merchant_id, SUM(merchant_net) AS due, MIN(COALESCE(delivered_at, updated_at)) AS oldest FROM shipments
       WHERE status IN ('delivered', 'returned') AND merchant_settled = 0 GROUP BY merchant_id HAVING due > 0)`
  );
  const counts = one(
    `SELECT
      SUM(CASE WHEN status = 'postponed' THEN 1 ELSE 0 END) AS postponed,
      SUM(CASE WHEN status = 'out_for_delivery' THEN 1 ELSE 0 END) AS out_for_delivery,
      SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END) AS created_today,
      SUM(CASE WHEN status = 'delivered' AND substr(delivered_at, 1, 10) = ? THEN 1 ELSE 0 END) AS delivered_today
     FROM shipments`,
    today,
    today
  );
  const body = { today, unassigned, couriers, returns_at_office: returnsAtOffice, merchants_due: merchantsDue, counts };
  if (!req.user.staff) {
    // shortcut: a return's day is taken from updated_at (no returned_at column), so a later edit moves it; add returned_at if reports need it exact
    const profit = (from) =>
      one(
        `SELECT COALESCE(SUM(
           CASE WHEN status = 'delivered' OR (status = 'returned' AND return_reason = 'paid_shipping') THEN shipping_fee ELSE 0 END
           + CASE WHEN status = 'returned' AND merchant_net < 0 THEN return_fee ELSE 0 END
           - CASE WHEN status = 'delivered' THEN courier_commission ELSE 0 END), 0) AS v
         FROM shipments WHERE status IN ('delivered', 'returned') AND substr(COALESCE(delivered_at, updated_at), 1, 10) >= ?`,
        from
      ).v;
    body.money = {
      profit_today: profit(today),
      profit_month: profit(today.slice(0, 8) + '01'),
      courier_cash: couriers.reduce((a, c) => a + c.cash, 0),
      merchant_dues: merchantsDue.total,
    };
  }
  res.json(body);
});

app.get('/api/admin/backup', requireAuth, requireRole('admin'), requireOwner, (req, res) => {
  const file = path.join(os.tmpdir(), `aa-backup-${Date.now()}.db`);
  db.prepare('VACUUM INTO ?').run(file);
  logEvent('backup_downloaded', req, { email: req.user.email });
  alertAdmins(`backup:${req.user.id}`, {
    title: '💾 تم تنزيل نسخة احتياطية من البيانات',
    body: `${req.user.name} (${req.user.email}) نزّل نسخة من قاعدة البيانات من IP ${req.ip}`,
  }, { cooldownMs: 60 * 1000, exceptUserId: req.user.id });
  const stamp = new Date().toISOString().slice(0, 10);
  res.download(file, `aa-shipping-backup-${stamp}.db`, () => fs.unlink(file, () => {}));
});

// Unknown API routes and unexpected server errors
app.use('/api', (_req, res) => res.status(404).json({ error: 'المسار غير موجود' }));
app.use('/api', (err, req, res, _next) => {
  const status = err?.status && err.status < 500 ? err.status : 500;
  logEvent(status === 500 ? 'server_error' : 'bad_request', req, { email: req.user?.email, detail: err?.stack || String(err) });
  if (status === 500) {
    alertAdmins('server-error', {
      title: '🛠️ حصل خطأ في السيرفر',
      body: `${req.method} ${req.originalUrl.slice(0, 80)} — التفاصيل في صفحة الأمان`,
    }, { cooldownMs: 60 * 60 * 1000 });
  }
  res.status(status).json({ error: status === 500 ? 'حدث خطأ في الخادم' : 'طلب غير صالح' });
});

// =======================
// Serve Built Frontend (Production Mode)
// =======================
const distDir = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { dotfiles: 'allow' }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distDir, 'index.html'), { dotfiles: 'allow' });
    }
    next();
  });
}

// A copy of the database every day on the same volume, the last 7 kept: undoes a wrong delete or a bad bulk edit.
// shortcut: it sits on the same disk as the live data, so losing the volume loses it too; the admin's download
// (security page) or Railway Pro backups cover that.
const backupDir = path.join(path.dirname(dbPath), 'backups');
const BACKUP_NAME = /^shipping-\d{4}-\d{2}-\d{2}\.db$/;
function dailyBackup() {
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    const file = path.join(backupDir, `shipping-${nowLocal().slice(0, 10)}.db`);
    if (!fs.existsSync(file)) db.prepare('VACUUM INTO ?').run(file);
    const old = fs.readdirSync(backupDir).filter((f) => BACKUP_NAME.test(f)).sort().slice(0, -7);
    for (const f of old) fs.unlinkSync(path.join(backupDir, f));
  } catch (err) {
    console.error('daily backup failed:', err);
  }
}
dailyBackup();
setInterval(dailyBackup, 60 * 60 * 1000).unref(); // checked hourly, written once a day

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => {
  console.log(`Barq Express Shipping API running on http://localhost:${PORT}`);
});

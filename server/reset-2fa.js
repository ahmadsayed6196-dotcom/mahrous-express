// Emergency: turn off two-step verification for one admin when no other admin can reset it.
// Run on the server (Railway: service → Console):  node server/reset-2fa.js admin@example.com
import { db, initSchema } from './db.js';

initSchema();
const email = String(process.argv[2] || '').trim().toLowerCase();
const user = email && db.prepare("SELECT id, name FROM users WHERE lower(email) = ? AND role = 'admin'").get(email);
if (!user) {
  console.error(email ? `No admin account with email ${email}` : 'Usage: node server/reset-2fa.js <admin email>');
  process.exit(1);
}
db.prepare(
  'UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_recovery = NULL, totp_last_step = 0, password_changed_at = ? WHERE id = ?'
).run(Date.now(), user.id);
db.prepare('INSERT INTO admin_audit (user_id, user_name, user_email, action, target, ip) VALUES (?, ?, ?, ?, ?, ?)').run(
  user.id, user.name, email, 'إعادة تعيين كود التأكيد من Console السيرفر', `${user.name} (${email})`, 'server console'
);
console.log(`Two-step verification reset for ${user.name} <${email}>. They will set it up again at next login.`);

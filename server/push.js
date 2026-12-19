import fs from 'node:fs';
import path from 'node:path';
import { generateVAPIDKeys, setVapidDetails, sendNotification } from 'web-push';
import { db, dbPath } from './db.js';

// Keys live next to the database (on the volume), never in the settings table that clients can read.
const keyFile = path.join(path.dirname(dbPath), 'vapid.json');
let keys;
if (fs.existsSync(keyFile)) {
  keys = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
} else {
  keys = generateVAPIDKeys();
  fs.writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600 });
}
setVapidDetails(process.env.PUSH_CONTACT || 'mailto:support@aa-shipping.app', keys.publicKey, keys.privateKey);

export const vapidPublicKey = keys.publicKey;

export function saveSubscription(userId, sub) {
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth || !/^https:\/\//.test(sub.endpoint)) return false;
  db.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
  ).run(userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth);
  return true;
}

export function removeSubscription(userId, endpoint) {
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, String(endpoint || ''));
}

// Fire-and-forget: a failed push must never break the request that triggered it.
export function notifyUser(userId, { title, body, url }) {
  if (!userId) return;
  const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId);
  const payload = JSON.stringify({ title, body, url });
  for (const s of subs) {
    sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 })
      .catch((err) => {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id); // device unsubscribed
        } else {
          console.error('push failed', err?.statusCode, err?.body || err?.message);
        }
      });
  }
}

// Security alerts to every active admin. Each kind of alert is sent at most once per `cooldownMs`
// (in memory: fine for the single Railway replica; resets on restart).
const lastAlert = new Map();
export function alertAdmins(key, { title, body }, { cooldownMs = 15 * 60 * 1000, exceptUserId = null } = {}) {
  const now = Date.now();
  if (now - (lastAlert.get(key) || 0) < cooldownMs) return;
  lastAlert.set(key, now);
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all();
  for (const a of admins) if (a.id !== exceptUserId) notifyUser(a.id, { title, body, url: '/' });
}

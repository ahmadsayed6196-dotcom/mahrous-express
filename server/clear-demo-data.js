// One-time cleanup before real use: removes the demo merchants, couriers and their shipments/payouts
// that seed.js created. Keeps admins, zones (price list), settings and anything added later.
// Run on the server (Railway: service → Console):
//   node server/clear-demo-data.js         → shows what would be deleted
//   node server/clear-demo-data.js --yes   → backs up the database, then deletes
import path from 'node:path';
import { db, dbPath, initSchema } from './db.js';

const DEMO_MERCHANTS = ['merchant@barq.eg', 'hoda@alhoda.eg', 'yasser@futuretech.eg', 'mariam@sharqperfumes.eg'];
const DEMO_COURIERS = ['courier@barq.eg', 'islam@barq.eg', 'omar@barq.eg', 'mostafa@barq.eg'];

initSchema();
const ids = (sql, emails) => db.prepare(sql.replace('?', emails.map(() => '?').join(','))).all(...emails).map((r) => r.id);
const merchantIds = ids('SELECT m.id FROM merchants m JOIN users u ON u.id = m.user_id WHERE lower(u.email) IN (?)', DEMO_MERCHANTS);
const courierIds = ids('SELECT c.id FROM couriers c JOIN users u ON u.id = c.user_id WHERE lower(u.email) IN (?)', DEMO_COURIERS);
const userIds = ids('SELECT id FROM users WHERE lower(email) IN (?)', [...DEMO_MERCHANTS, ...DEMO_COURIERS]);
const inList = (a) => (a.length ? a.join(',') : 'NULL');

const shipments = db.prepare(`SELECT id FROM shipments WHERE merchant_id IN (${inList(merchantIds)})`).all().map((r) => r.id);
// Real shipments touching demo couriers: stop rather than guess (their cash/commission would be lost)
const mixed = db
  .prepare(`SELECT tracking_number FROM shipments WHERE courier_id IN (${inList(courierIds)}) AND merchant_id NOT IN (${inList(merchantIds)})`)
  .all();
if (mixed.length) {
  console.error(`Stopped: ${mixed.length} real shipment(s) are assigned to demo couriers: ${mixed.map((r) => r.tracking_number).join(', ')}`);
  console.error('Assign them to a real courier first, then run this again. Nothing was deleted.');
  process.exit(1);
}
const settlements = db
  .prepare(
    `SELECT id FROM settlements WHERE (type = 'merchant_payout' AND entity_id IN (${inList(merchantIds)}))
       OR (type = 'courier_handover' AND entity_id IN (${inList(courierIds)}))`
  )
  .all()
  .map((r) => r.id);

console.log(`Demo data found: ${merchantIds.length} merchants, ${courierIds.length} couriers, ${userIds.length} login accounts, ${shipments.length} shipments, ${settlements.length} payouts/handovers.`);
if (!userIds.length && !shipments.length) {
  console.log('Nothing to delete.');
  process.exit(0);
}
if (!process.argv.includes('--yes')) {
  console.log('Nothing deleted. Run again with --yes to back up the database and delete these.');
  process.exit(0);
}

const backup = path.join(path.dirname(dbPath), `backup-before-demo-clear-${Date.now()}.db`);
db.prepare('VACUUM INTO ?').run(backup);
console.log(`Backup saved: ${backup}`);

db.exec('BEGIN');
try {
  db.exec(`DELETE FROM shipments WHERE id IN (${inList(shipments)})`); // history rows go with them (ON DELETE CASCADE)
  db.exec(`DELETE FROM settlements WHERE id IN (${inList(settlements)})`);
  db.exec(`DELETE FROM merchants WHERE id IN (${inList(merchantIds)})`);
  db.exec(`DELETE FROM couriers WHERE id IN (${inList(courierIds)})`);
  db.exec(`DELETE FROM users WHERE id IN (${inList(userIds)})`);
  db.prepare('INSERT INTO admin_audit (action, target, ip) VALUES (?, ?, ?)').run(
    'حذف البيانات التجريبية من Console السيرفر',
    `${merchantIds.length} تجار، ${courierIds.length} مناديب، ${shipments.length} شحنة، ${settlements.length} تسوية`,
    'server console'
  );
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  console.error('Failed, nothing deleted:', err.message);
  process.exit(1);
}
console.log('Demo data deleted. Admin accounts, zones and settings were kept.');

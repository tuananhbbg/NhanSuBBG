import { plain } from './util.mjs';
import { DatabaseSync } from 'node:sqlite';

export const LIMITS = { max: 28, warn: 25, min_cost: 300000, camp_min: 50000, goal: 350000000, thb: 760, usd: 26000, cancelled: false };
const TABLES = `
CREATE TABLE kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE tokens(id INTEGER PRIMARY KEY, label TEXT NOT NULL, box TEXT NOT NULL, error TEXT);
CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL, token_id INTEGER REFERENCES tokens(id) ON DELETE SET NULL, fee REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, currency TEXT, tz TEXT);
CREATE TABLE staff(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, pos_id TEXT UNIQUE, keywords TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE pos_people(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE camps(id TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL, running INTEGER);
CREATE TABLE spend(day TEXT NOT NULL, camp_id TEXT NOT NULL, account_id TEXT NOT NULL, spend REAL, data INTEGER, views INTEGER, clicks INTEGER, PRIMARY KEY(day,camp_id));
-- Lần đọc gần nhất của từng nguồn cho từng ngày. ok_at trống = chưa đọc được lần nào.
CREATE TABLE pulls(source TEXT NOT NULL, day TEXT NOT NULL, ok_at INTEGER, error TEXT, PRIMARY KEY(source,day));
-- Gán tay: hiệu lực từ from_day trở đi. staff_id 0 = không thuộc đội, NULL = quay lại từ khóa.
CREATE TABLE owners(camp_id TEXT NOT NULL, from_day TEXT NOT NULL, staff_id INTEGER, PRIMARY KEY(camp_id,from_day));
CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pw TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('owner','all','staff')), staff_id INTEGER);
CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, until INTEGER NOT NULL);
`;
// Đơn trên POSCake gộp theo ngày tạo, marketer và nguồn quảng cáo. kind: ok, cancel (đã hủy), nostore (chưa chọn kho), other (không phải THB).
const ORDERS = `
CREATE TABLE orders(day TEXT NOT NULL, pos_id TEXT NOT NULL, ad_id TEXT NOT NULL, utm TEXT NOT NULL, kind TEXT NOT NULL, orders INTEGER NOT NULL, thb REAL NOT NULL, PRIMARY KEY(day,pos_id,ad_id,utm,kind));
CREATE TABLE ads(id TEXT PRIMARY KEY, camp_id TEXT NOT NULL);
`;
// Tên marketer ghi ngay trên đơn, vì tài khoản đó có thể không còn trong danh sách nhân viên của POSCake.
const MAKERS = 'CREATE TABLE makers(id TEXT PRIMARY KEY, name TEXT NOT NULL); PRAGMA user_version=3;';

export function openStore(path) {
  const db = new DatabaseSync(path); db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  const all = (q, ...a) => db.prepare(q).all(...a), one = (q, ...a) => db.prepare(q).get(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const v = one('PRAGMA user_version').user_version; if (!v) tx(() => db.exec(TABLES + ORDERS + MAKERS));
  // v1.0 đếm đơn đã xác nhận; v1.1 đếm đơn tạo nên bỏ số bán cũ và đọc lại.
  if (v === 1) tx(() => db.exec("DROP TABLE sales; DROP TABLE camp_sales; DELETE FROM pulls WHERE source IN('pos','poscamp'); DELETE FROM kv WHERE key='crew';" + ORDERS + MAKERS));
  // v1.4 cần tên marketer trên từng đơn nên đọc lại đơn; số cũ vẫn hiện tới khi đọc xong từng ngày.
  if (v === 2) tx(() => db.exec("UPDATE pulls SET ok_at=1 WHERE source='pos' AND ok_at IS NOT NULL;" + MAKERS));
  // v1.7: mục tiêu tháng của từng người. Ô để trống (NULL) thì lấy mức KPI chung.
  if (one('PRAGMA user_version').user_version === 3) tx(() => db.exec('CREATE TABLE targets(month TEXT NOT NULL, staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE, sales REAL, ratio REAL, at INTEGER NOT NULL, by TEXT NOT NULL, PRIMARY KEY(month,staff_id)); PRAGMA user_version=4;'));
  if (one('PRAGMA user_version').user_version === 4) tx(() => db.exec('ALTER TABLE staff ADD COLUMN ord INTEGER; PRAGMA user_version=5;'));
  const get = (k, d = null) => { const r = one('SELECT value FROM kv WHERE key=?', k); return r ? JSON.parse(r.value) : d; };
  const set = (k, v) => run('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));
  return { db, all, one, run, tx, get, set, limits: () => ({ ...LIMITS, ...get('limits', {}) }), close: () => db.close() };
}
// Thứ tự tên trên bảng, xếp sẵn một lần; sau đó sửa ở mục Nhân sự.
const ORDER = [['tuan anh'], ['xuan chinh'], ['duong chung'], ['danh kiet'], ['thu thao'], ['pham hien', 'phan hien']];
export function seedOrder(store) {
  if (store.get('ord_seeded') || !store.one('SELECT 1 FROM staff')) return;
  store.tx(() => { for (const s of store.all('SELECT id,name FROM staff WHERE ord IS NULL')) { const i = ORDER.findIndex(n => n.includes(plain(s.name))); if (i >= 0) store.run('UPDATE staff SET ord=? WHERE id=?', i + 1, s.id); } store.set('ord_seeded', true); });
}
// v1.9: trần CP/DS của đội là 28%. Đổi mức cũ đã lưu đúng một lần, sau đó sửa ở trang KPI.
export function capTo28(store) {
  if (store.get('cap28')) return; const l = store.get('limits');
  store.tx(() => { if (l) store.set('limits', { ...l, max: 28, warn: Math.min(l.warn ?? 25, 25) }); store.set('cap28', true); });
}

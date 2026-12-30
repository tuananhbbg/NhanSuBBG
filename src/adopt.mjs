// Bản mới mở lần đầu: tự lấy dữ liệu của bản BBG Nhân sự cũ nằm cạnh đó. Chỉ đọc bản cũ, không sửa hay xóa.
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const DB = 'bbg-nhan-su.db', KEY = 'khoa-bi-mat', list = d => { try { return readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory() && /^BBG-Nhan-Su/i.test(e.name)).map(e => join(d, e.name)); } catch { return []; } };
export function findOld(root) {
  const me = resolve(root), up = dirname(me), near = [...new Set([up, dirname(up)])].flatMap(list), when = f => existsSync(f) ? statSync(f).mtimeMs : 0;
  return [...new Set([...near, ...near.flatMap(list)])].filter(d => d !== me && existsSync(join(d, 'du-lieu', DB)) && existsSync(join(d, 'du-lieu', KEY))).map(d => ({ d, t: Math.max(when(join(d, 'du-lieu', DB)), when(join(d, 'du-lieu', DB + '-wal'))) })).sort((a, b) => b.t - a.t)[0]?.d ?? null;
}
export function adopt(root) {
  const dir = join(root, 'du-lieu'); if (existsSync(join(dir, DB)) || existsSync(join(dir, KEY))) return null;
  const old = findOld(root); if (!old) return null;
  mkdirSync(dir, { recursive: true }); const part = join(dir, 'dang-chep.db'); rmSync(part, { force: true });
  // VACUUM INTO lấy trọn dữ liệu, kể cả phần chưa ghi hẳn vào file chính.
  const db = new DatabaseSync(join(old, 'du-lieu', DB)); try { db.exec('PRAGMA busy_timeout=5000'); if (!db.prepare("SELECT 1 FROM users WHERE role='owner'").get()) return null; db.prepare('VACUUM INTO ?').run(part); } finally { db.close(); }
  copyFileSync(join(old, 'du-lieu', KEY), join(dir, KEY)); renameSync(part, join(dir, DB)); return old;
}

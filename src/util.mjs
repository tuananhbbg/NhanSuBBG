import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Ngày luôn theo giờ Việt Nam/Thái Lan (UTC+7).
const H7 = 7 * 3600e3, DAY = 86400e3;
export const dayOf = t => new Date(t + H7).toISOString().slice(0, 10);
export const startOf = d => Date.parse(d + 'T00:00:00+07:00');
export const endOf = d => startOf(d) + DAY;
export const plus = (d, n) => dayOf(startOf(d) + n * DAY);
export const monthOf = d => d.slice(0, 8) + '01';
export const monthDays = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
export const isDay = d => typeof d === 'string' && /^20\d\d-\d\d-\d\d$/.test(d) && !Number.isNaN(startOf(d)) && dayOf(startOf(d)) === d;
export const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b; d = plus(d, 1)) out.push(d); return out; };

export const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const clean = (s, max = 160) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max) : '';

// Khóa bí mật: AES-256-GCM, gắn với tên ngăn chứa để không tráo được giữa các ngăn.
export function lock(key, text, slot) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(slot));
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function unlock(key, box, slot) {
  const b = Buffer.from(box, 'base64'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAAD(Buffer.from(slot)); d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 << 20 };
export const hash = pw => { const salt = randomBytes(16); return `${salt.toString('base64')}.${scryptSync(pw.normalize('NFC'), salt, 32, COST).toString('base64')}`; };
export function verify(pw, stored) { const [salt, want] = stored.split('.').map(x => Buffer.from(x, 'base64')); return timingSafeEqual(scryptSync(pw.normalize('NFC'), salt, 32, COST), want); }
export const ticket = () => randomBytes(32).toString('base64url');
export const sha = s => createHash('sha256').update(s).digest('hex');

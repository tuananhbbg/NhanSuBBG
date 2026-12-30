// Ghép tài khoản POSCake với nhân sự. Một người có thể có nhiều tài khoản trùng tên (tạo lại, đổi máy...): nối một là tính cả nhóm.
import { plain } from './util.mjs';
export function accounts(store) {
  const map = new Map(store.all('SELECT id,name FROM makers').map(p => [p.id, p])); for (const p of store.all('SELECT id,name FROM pos_people')) map.set(p.id, p);
  return [...map.values()].map(p => ({ ...p, key: plain(p.name) || p.id }));
}
// id tài khoản -> id nhân sự. Hai người cùng nối vào một nhóm trùng tên thì ai giữ đúng tài khoản người nấy, phần còn lại không đoán.
export function posOwner(store) {
  const direct = new Map(store.all('SELECT id,pos_id FROM staff WHERE pos_id IS NOT NULL').map(s => [s.pos_id, s.id])), out = new Map(direct);
  for (const group of Map.groupBy(accounts(store), p => p.key).values()) { const who = new Set(group.map(p => direct.get(p.id)).filter(x => x != null)); if (who.size === 1) for (const p of group) out.set(p.id, [...who][0]); }
  return out;
}
// Danh sách để chọn: mỗi tên một dòng, cộng đơn của mọi tài khoản trùng tên.
export function choices(store) {
  const linked = new Set(store.all('SELECT pos_id FROM staff WHERE pos_id IS NOT NULL').map(r => r.pos_id)), count = new Map(store.all("SELECT pos_id,SUM(orders) n FROM orders WHERE kind='ok' GROUP BY pos_id").map(r => [r.pos_id, r.n]));
  const rows = [...Map.groupBy(accounts(store), p => p.key).values()].flatMap(g => {
    const l = g.map(p => ({ id: p.id, name: p.name, orders: count.get(p.id) ?? 0, same: 1 })).sort((a, b) => linked.has(b.id) - linked.has(a.id) || b.orders - a.orders);
    return l.filter(p => linked.has(p.id)).length > 1 ? l : [{ ...l[0], orders: l.reduce((n, p) => n + p.orders, 0), same: l.length }];
  }).map(p => { const n = plain(p.name); return { ...p, tag: n.includes('bbg'), mkt: /mkt|marketing/.test(n) }; }).sort((a, b) => b.tag - a.tag || b.mkt - a.mkt || b.orders - a.orders || a.name.localeCompare(b.name, 'vi'));
  return { list: rows.filter(p => p.tag || linked.has(p.id)), others: rows.filter(p => !p.tag && p.orders && !linked.has(p.id)) };
}

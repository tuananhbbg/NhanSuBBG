// `goal.part`: mục tiêu tháng chia đều theo ngày, cộng cho đúng những ngày đang xem.
// Tính bảng nhân sự. Mọi con số trên web đều ra từ đây.
import { posOwner } from './people.mjs';
import { TEXT } from './sources.mjs';
import { dayOf, daysBetween, monthDays, monthOf, plain, startOf } from './util.mjs';

// Người chạy camp theo từ khóa: khớp nguyên từ, ở đầu tên thắng giữa tên, từ khóa dài thắng ngắn. Hai người ngang nhau thì để trống.
export function keywordOwner(staff) {
  const keys = staff.filter(s => s.active).flatMap(s => s.keywords.split(',').map(plain).filter(Boolean).map(k => [k, s.id]));
  return name => {
    const text = plain(name) + ' '; let best = 0, who = new Set();
    for (const [k, id] of keys) { const score = text.startsWith(k + ' ') ? 1000 + k.length : (' ' + text).includes(` ${k} `) ? k.length : 0; if (!score || score < best) continue; if (score > best) { best = score; who = new Set(); } who.add(id); }
    return who.size === 1 ? [...who][0] : null;
  };
}
// Vì sao tên camp không ra người nào: trùng từ khóa của nhiều người, viết dính liền, từ khóa của người đã nghỉ, hoặc không có từ khóa nào.
export function nameFault(staff) {
  const keys = staff.flatMap(s => s.keywords.split(',').map(plain).filter(Boolean).map(k => ({ k, name: s.name, active: s.active }))), uniq = l => [...new Set(l)];
  return name => {
    const text = ` ${plain(name)} `, glued = text.replace(/ /g, ''), hit = keys.filter(x => text.includes(` ${x.k} `)), live = hit.filter(x => x.active);
    if (uniq(live.map(x => x.name)).length > 1) return { type: 'many', who: uniq(live.map(x => x.name)), keys: uniq(live.map(x => x.k)) };
    if (hit.length && !live.length) return { type: 'left', who: uniq(hit.map(x => x.name)), keys: uniq(hit.map(x => x.k)) };
    const near = keys.filter(x => x.active && x.k.replace(/ /g, '').length >= 3 && glued.includes(x.k.replace(/ /g, ''))); if (near.length) return { type: 'near', who: uniq(near.map(x => x.name)), keys: uniq(near.map(x => x.k)) };
    return { type: 'none', who: [], keys: [] };
  };
}
export function ownerFinder(store) {
  const byKey = keywordOwner(store.all('SELECT * FROM staff')), names = new Map(store.all('SELECT id,name FROM camps').map(c => [c.id, byKey(c.name)])), manual = Map.groupBy(store.all('SELECT * FROM owners ORDER BY from_day'), o => o.camp_id);
  // undefined = chưa rõ của ai, 0 = không thuộc đội.
  return (camp, day) => { const m = manual.get(camp)?.findLast(o => o.from_day <= day); return (m && m.staff_id != null ? m.staff_id : names.get(camp)) ?? undefined; };
}
// Mức báo động. Chi phí thiếu chỉ làm tỷ lệ thật CAO hơn, nên đã vượt là chắc chắn vượt; còn "ổn" mà thiếu chi phí thì chỉ là tạm ổn.
export function level({ cost, sales, ratio, known }, lim, early = false) {
  if (!known) return 'unknown';
  if (!sales) return cost >= lim.min_cost ? early ? 'warn' : 'over' : 'idle';
  return ratio > lim.max ? 'over' : ratio > lim.warn ? 'warn' : 'ok';
}
// Múi giờ có đang lệch với giờ Việt Nam (+7) không. Nhiều vùng khác tên nhưng vẫn cùng +7, ví dụ Asia/Tomsk.
const shifted = (tz, now) => { try { return new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(now).find(p => p.type === 'timeZoneName').value !== 'GMT+07:00'; } catch { return true; } };
// Mục tiêu một tháng (YYYY-MM): người chưa điền thì lấy KPI chung. Mục tiêu CP/DS cả đội tính theo tỷ trọng doanh số mục tiêu.
export function targets(store, month) {
  const lim = store.limits(), mine = new Map(store.all('SELECT * FROM targets WHERE month=?', month).map(t => [t.staff_id, t])), one = id => { const t = mine.get(id); return { target: t?.sales ?? lim.goal, cp: t?.ratio ?? lim.max, own: t?.sales != null, own_cp: t?.ratio != null, at: t?.at ?? null, by: t?.by ?? null }; };
  const crew = store.all('SELECT id FROM staff WHERE active=1').map(s => one(s.id)), sum = crew.reduce((n, t) => n + t.target, 0);
  return { of: one, team: { target: sum || lim.goal, cp: sum ? crew.reduce((n, t) => n + t.target * t.cp, 0) / sum : lim.max } };
}
export function buildBoard(store, { from, to, now, only = null }) {
  const lim = store.limits(), { all } = store, today = dayOf(now), days = daysBetween(from, to), find = ownerFinder(store);
  const accounts = new Map(all('SELECT * FROM accounts').map(a => [a.id, a])), camps = new Map(all('SELECT * FROM camps').map(c => [c.id, c])), staff = all('SELECT * FROM staff ORDER BY name');
  const fx = { VND: 1, THB: lim.thb, USD: lim.usd }, factor = a => fx[a.currency] == null ? null : fx[a.currency] * (1 + a.fee / 100);
  const pulls = Map.groupBy(all('SELECT * FROM pulls WHERE day BETWEEN ? AND ?', from, to), p => p.source), good = src => new Set((pulls.get(src) ?? []).filter(p => p.ok_at).map(p => p.day));
  const posDays = good('pos'), notes = [];
  const errorOf = src => TEXT[(pulls.get(src) ?? []).filter(p => p.error).at(-1)?.error] ?? null;
  let costGap = false;
  for (const a of accounts.values()) if (a.active) {
    const ok = good('acc:' + a.id), miss = days.filter(d => !ok.has(d)).length, err = errorOf('acc:' + a.id);
    if (!a.token_id) { costGap = true; notes.push(`${a.name}: chưa có token đọc số.`); }
    else if (a.currency && factor(a) == null) { costGap = true; notes.push(`${a.name}: chưa có tỷ giá ${a.currency}, chi phí chưa được cộng.`); }
    else if (miss) { costGap = true; notes.push(`${a.name}: thiếu số ${miss}/${days.length} ngày. ${err ?? 'BBG đang đọc bù.'}`); }
    else if (err) notes.push(`${a.name}: ${err} Đang dùng số của lần đọc trước.`);
    if (a.tz && shifted(a.tz, now)) notes.push(`${a.name}: đặt múi giờ ${a.tz}, ngày quảng cáo lệch với ngày trên POS.`);
  }
  if (![...accounts.values()].some(a => a.active)) { costGap = true; notes.push('Chưa có tài khoản quảng cáo nào.'); }
  if (posDays.size < days.length) notes.push(`POSCake: thiếu số ${days.length - posDays.size}/${days.length} ngày. ${errorOf('pos') ?? 'BBG đang đọc bù.'}`);

  const blank = () => ({ cost: 0, matched: 0, data: 0, dataGap: false, orders: 0, sales: 0, cancelled: 0, camps: new Map() }), people = new Map(staff.map(s => [s.id, blank()])), loose = new Map(); let looseCost = 0;
  const campRow = (map, id) => { if (!map.has(id)) { const c = camps.get(id); map.set(id, { id, name: c?.name ?? id, account: accounts.get(c?.account_id)?.name ?? '', account_id: c?.account_id ?? '', running: c?.running == null ? null : !!c.running, cost: 0, data: 0, dataGap: false, views: 0, clicks: 0, orders: 0, sales: 0 }); } return map.get(id); };
  for (const r of all('SELECT * FROM spend WHERE day BETWEEN ? AND ?', from, to)) {
    const a = accounts.get(r.account_id); if (!a?.active) continue;
    const f = a.currency ? factor(a) : null, who = find(r.camp_id, r.day); if (who === 0) continue;
    const cost = f == null || r.spend == null ? 0 : r.spend * f, p = people.get(who); if (r.spend == null) costGap = true;
    if (!p) { if (!cost && !r.data) continue; looseCost += cost; }
    else { p.cost += cost; if (posDays.has(r.day)) p.matched += cost; if (r.data == null) p.dataGap = true; else p.data += r.data; }
    const c = campRow(p ? p.camps : loose, r.camp_id); c.cost += cost; if (r.data == null) c.dataGap = true; else c.data += r.data; c.views += r.views ?? 0; c.clicks += r.clicks ?? 0;
  }
  const byPos = posOwner(store);
  // Doanh số = đơn tạo trong ngày có gắn marketer. Đơn hủy tách riêng, chỉ cộng khi bật ở Cài đặt.
  const counts = r => r.kind === 'ok' || r.kind === 'cancel' && lim.cancelled, ads = new Map(all('SELECT * FROM ads').map(a => [a.id, a.camp_id])); let nostore = 0, other = 0;
  for (const r of all('SELECT * FROM orders WHERE day BETWEEN ? AND ?', from, to)) {
    const id = byPos.get(r.pos_id), p = people.get(id); if (!p) continue;
    if (r.kind === 'cancel') p.cancelled += r.orders; if (r.kind === 'nostore') nostore += r.orders; if (r.kind === 'other') other += r.orders; if (!counts(r)) continue;
    p.orders += r.orders; p.sales += r.thb * lim.thb; const camp = ads.get(r.ad_id) ?? (camps.has(r.utm) ? r.utm : null);
    if (camp && camps.has(camp) && find(camp, r.day) === id) { const c = campRow(p.camps, camp); c.orders += r.orders; c.sales += r.thb * lim.thb; }
  }
  if (nostore) notes.push(`${nostore} đơn của đội chưa chọn kho trên POSCake nên chưa tính vào doanh số.`);
  if (other) notes.push(`${other} đơn của đội không dùng tiền baht nên chưa tính vào doanh số.`);

  // Tiến độ doanh số của tháng chứa ngày cuối, không phụ thuộc khoảng đang xem.
  const first = monthOf(to), mEnd = to.slice(0, 7) === today.slice(0, 7) ? today : first.slice(0, 8) + String(monthDays(first)).padStart(2, '0'), over = mEnd < today, mGood = new Set(all("SELECT day FROM pulls WHERE source='pos' AND ok_at IS NOT NULL AND day BETWEEN ? AND ?", first, mEnd).map(r => r.day)), past = [...mGood].filter(d => d < today);
  const month = new Map(); for (const r of all('SELECT * FROM orders WHERE day BETWEEN ? AND ?', first, mEnd)) { if (!counts(r)) continue; const id = byPos.get(r.pos_id), m = month.get(id) ?? { sum: 0, past: 0 }; m.sum += r.thb * lim.thb; if (r.day < today) m.past += r.thb * lim.thb; month.set(id, m); }
  const plan = targets(store, first.slice(0, 7)), shares = [...Map.groupBy(days, d => d.slice(0, 7))].map(([m, l]) => [targets(store, m), l.length / monthDays(l[0])]), partOf = f => shares.reduce((n, [p, k]) => n + f(p).target * k, 0), goalOf = (m = { sum: 0, past: 0 }, { target, cp, own = true }, part) => { const forecast = over ? m.sum : past.length >= 3 ? m.past / past.length * monthDays(first) : null; return { target, cp, own, part, days: monthDays(first), sales: m.sum, percent: m.sum * 100 / target, forecast, short: m.sum >= target ? false : over ? mGood.size === monthDays(first) || null : forecast == null ? null : forecast < target, complete: mGood.size === daysBetween(first, mEnd).length }; };

  const early = from === today && now - startOf(today) < 12 * 3600e3, div = (a, b) => b > 0 ? a / b : null, r0 = Math.round;
  const finish = (p, known) => { const cost = r0(p.cost), sales = r0(p.sales), ratio = sales > 0 ? r0(p.matched) * 100 / sales : null; return { cost, sales, orders: p.orders, cancelled: p.cancelled, data: p.data, dataGap: p.dataGap, ratio, price: p.dataGap ? null : div(cost, p.data), close: p.dataGap || posDays.size < days.length ? null : div(p.orders * 100, p.data), level: level({ cost: r0(p.matched), sales, ratio, known }, lim, early), over_by: sales > 0 && ratio > lim.max ? r0(p.matched - sales * lim.max / 100) : !sales && p.matched >= lim.min_cost && known ? r0(p.matched) : 0, need: ratio > lim.max || !sales && p.matched >= lim.min_cost ? r0(p.matched * 100 / lim.max - sales) : 0 }; };
  const campList = (map, avg) => [...map.values()].map(c => { const price = c.dataGap ? null : div(c.cost, c.data); return { ...c, cost: r0(c.cost), sales: r0(c.sales), price, ctr: div(c.clicks * 100, c.views), ratio: c.sales > 0 ? c.cost * 100 / c.sales : null, flag: c.cost < lim.camp_min || c.dataGap ? null : !c.data ? 'nodata' : avg && price > avg * 1.5 ? 'pricey' : null }; }).filter(c => c.cost || c.data || c.orders).sort((a, b) => b.cost - a.cost);
  // Camp của từng người: đang chạy lên trên, chưa rõ ở giữa, đang tắt xuống dưới; trong mỗi nhóm chi nhiều đứng trước.
  const ON = c => c.running ? 0 : c.running == null ? 1 : 2;
  const fault = nameFault(staff), RANK = { over: 0, warn: 1, unknown: 2, ok: 3, idle: 4 };
  const list = staff.filter(s => only == null || s.id === only).map(s => {
    const p = people.get(s.id), f = finish(p, !!s.pos_id && posDays.size > 0), rows = campList(p.camps, f.price).sort((a, b) => ON(a) - ON(b) || b.cost - a.cost), traced = rows.reduce((n, c) => n + c.orders, 0);
    return { id: s.id, name: s.name, ord: s.ord, active: !!s.active, linked: !!s.pos_id, ...f, camps: rows, flags: rows.filter(c => c.flag).length, traced: posDays.size ? traced : null, goal: s.pos_id ? goalOf(month.get(s.id), plan.of(s.id), partOf(p => p.of(s.id))) : null };
  }).filter(s => s.active || s.cost || s.sales).sort((a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9) || RANK[a.level] - RANK[b.level] || (b.ratio ?? 1e9) - (a.ratio ?? 1e9) || b.cost - a.cost);
  const team = blank(); for (const p of people.values()) for (const k of ['cost', 'matched', 'data', 'orders', 'sales', 'cancelled']) team[k] += p[k]; for (const p of people.values()) team.dataGap ||= p.dataGap;
  const everyone = only == null, whole = { sum: 0, past: 0 }; for (const [id, m] of month) if (people.has(id)) { whole.sum += m.sum; whole.past += m.past; }
  return { from, to, today, limits: { max: lim.max, warn: lim.warn, goal: lim.goal, min_cost: lim.min_cost, camp_min: lim.camp_min, cancelled: lim.cancelled, thb: lim.thb }, early, people: list, low: costGap || looseCost > 0, pos_gap: days.length - posDays.size,
    team: everyone ? { ...finish(team, posDays.size > 0), goal: goalOf(whole, plan.team, partOf(p => p.team)) } : null, loose: everyone ? campList(loose, null).map(c => ({ ...c, why: fault(c.name) })) : [], words: everyone ? staff.filter(s => s.active).map(s => ({ name: s.name, ord: s.ord, keywords: s.keywords })).sort((a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9)) : [], loose_cost: everyone ? r0(looseCost) : 0, notes: everyone ? notes : notes.length ? ['Số liệu chưa đủ, báo quản lý kiểm tra.'] : [] };
}

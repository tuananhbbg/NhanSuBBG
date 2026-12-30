// Meta và POSCake giả, trả đúng dạng dữ liệu thật. Tên người và camp đều bịa.
import { dayOf, daysBetween, startOf } from '../src/util.mjs';
export const TOKEN = 'FAKE'.padEnd(40, 'x'), KEY = 'khoa-gia-lap-123456', SHOP = '1234567', id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const TEAM = [['Lan', 'lan', .47, 9e6], ['Bình', 'binh', .37, 11e6], ['Hương', 'huong', .31, 13e6], ['Quân', 'quan', .24, 16e6], ['Mai', 'mai', .19, 12e6], ['Dũng', 'dung', .27, 6e6]];
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
export function fake(clock) {
  const w = { calls: [], fail: null, stores: [{ id: id(901), name: 'Kho BIG BOOM' }, { id: id(902), name: 'Kho khác' }], part: d => d === dayOf(clock()) ? Math.min(1, (clock() - startOf(d)) / 864e5) : 1 };
  const wave = (i, d) => .85 + ((i * 7 + +d.slice(8) * 3) % 10) / 33, camps = TEAM.flatMap(([, k], i) => [0, 1, 2].map(j => ({ id: String(120240000000 + i * 10 + j), acc: String(100001 + (i + j) % 3), i, j, name: `${k} ${['ao khoac', 'vay hoa', 'so mi'][j]} 2${j}.12` }))).concat({ id: '120240000099', acc: '100001', i: 0, j: 9, name: 'test moi khong ten' });
  w.camps = camps; w.cost = (c, d) => Math.round(c.j === 9 ? 4e5 * w.part(d) : TEAM[c.i][3] * TEAM[c.i][2] * wave(c.i, d) * w.part(d) * [.5, .3, .2][c.j] / 1.03);
  w.fetch = async url => {
    const u = new URL(url), q = u.searchParams, p = u.pathname; w.calls.push(u); const f = w.fail?.(u); if (f) return f;
    if (u.hostname === 'graph.facebook.com') {
      if (p.endsWith('/adaccounts')) return J({ data: ['BBG 01', 'BBG 02', 'BBG 03', 'Tài khoản lạ', 'KAG - ĐÌNH VŨ 69127 (BBG)', 'Kload.net - SIIM BBG 0252', 'Kload.net - BBG3'].map((name, i) => ({ account_id: String(100001 + i), name, currency: 'VND', timezone_name: 'Asia/Ho_Chi_Minh' })) });
      const acc = /act_(\d+)/.exec(p)?.[1]; if (p.endsWith('/campaigns')) return J({ data: camps.filter(c => c.acc === acc && c.j !== 2).map(c => ({ id: c.id })) }); if (!p.endsWith('/insights')) return J({ id: 'act_' + acc, account_id: acc, currency: 'VND', timezone_name: 'Asia/Ho_Chi_Minh' });
      const r = JSON.parse(q.get('time_range')); if (q.get('level') === 'ad') return J({ data: camps.filter(c => c.acc === acc).map(c => ({ ad_id: c.id + '7', campaign_id: c.id })) }); return J({ data: daysBetween(r.since, r.until).flatMap(d => camps.filter(c => c.acc === acc).map(c => { const spend = w.cost(c, d), n = c.i === 0 && c.j === 2 ? 0 : Math.round(spend / (c.i === 1 && c.j === 1 ? 210000 : 70000 + c.i * 6000)); return { campaign_id: c.id, campaign_name: c.name, spend: String(spend), date_start: d, date_stop: d, impressions: String(Math.round(spend / 45)), clicks: String(Math.round(spend / 2600)), ...(n ? { actions: [{ action_type: 'comment', value: String(Math.floor(n / 3)) }, { action_type: 'onsite_conversion.messaging_conversation_started_7d', value: String(n - Math.floor(n / 3)) }] } : {}) }; })) });
    }
    if (p.endsWith('/users')) return J({ success: true, data: [...TEAM.map((x, i) => [i, x[0] + ' MKT BBG']), [50, 'Kho Hàng'], [60, w.hien ?? 'Phạm Hiền'], [64, 'Thu Phương SALE - BBG'], [61, 'Lan MKT BBG'], [62, 'DUY MKT APEX'], [63, 'Bảo MKT Vinny'], ...(w.thao ? [[70, 'THAO MKT BBG']] : [])].map(([i, name]) => ({ user_id: id(i + 1), user: { id: id(i + 1), name } })) });
    if (p.endsWith('/warehouses')) return J({ data: w.stores });
    if (!p.endsWith('/orders')) return J({ success: false }, 404);
    const a = +q.get('startDateTime') * 1000, d = dayOf(a), size = +q.get('page_size'), n = +q.get('page_number'), all = w.orders(d); w.last = all;
    return J({ success: true, page_number: n, page_size: size, total_entries: all.length, total_pages: Math.max(1, Math.ceil(all.length / size)), data: all.slice((n - 1) * size, n * size).map(o => q.has('fields[]') ? Object.fromEntries(q.getAll('fields[]').filter(k => k in o).map(k => [k, o[k]])) : { ...o, bill_full_name: 'KHACH BI MAT' }) });
  };
  // Đơn thật của đội cộng các đơn gây nhiễu: hủy, xóa, kho khác, chưa chọn kho, không marketer, không phải baht.
  w.orders = d => {
    const out = [], at = new Date(startOf(d) + 60e3).toISOString().slice(0, 19), add = (who, o = {}) => out.push({ id: out.length + 1, inserted_at: at, status: [0, 1, 2, 3, 5, 17][out.length % 6], marketer: who && { id: id(who), name: who < 7 ? TEAM[who - 1][0] + ' MKT BBG' : { 61: w.hien ?? 'Phạm Hiền', 63: 'DUY MKT APEX', 77: 'THAO MKT BBG' }[who] }, warehouse_id: id(901), order_currency: 'THB', total_price: 70000, total_discount: 5000, ad_id: null, p_utm_campaign: null, ...o });
    TEAM.forEach((t, i) => { const sum = t[3] * wave(i, d) * w.part(d), n = Math.round(sum / 480000); for (let k = 0; k < n; k++) { const u = k / n, j = u < .45 ? 0 : u < .65 ? 1 : u < .75 ? 2 : -1, c = j < 0 ? null : `${120240000000 + i * 10 + j}`; add(i + 1, { total_price: Math.round(sum / n / 760 * 100) + 5000, ...(j === 0 || j === 1 ? { ad_id: c + '7' } : j === 2 ? { p_utm_campaign: c } : {}) }); } });
    add(1, { status: 6, total_price: 9e6 }); add(1, { status: 7, total_price: 9e6 }); add(1, { warehouse_id: id(902), total_price: 9e6 }); add(null, { total_price: 9e6 }); if (w.thao) for (let k = 0; k < 4; k++) add(77); if (w.odd) { add(1, { warehouse_id: null }); add(1, { order_currency: 'VND', total_price: 5e8 }); } add(61); add(63, { warehouse_id: id(902) }); return out;
  };
  return w;
}

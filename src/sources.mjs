// Đọc Meta Ads và POSCake. CHỈ ĐỌC: mọi yêu cầu đều là GET. Không ghi URL hay nội dung lỗi gốc ra log vì có thể chứa key.
import { clean, dayOf, startOf, endOf, isDay } from './util.mjs';
const GRAPH = 'https://graph.facebook.com/v27.0', PANCAKE = 'https://pos.pages.fm/api/v1/shops/';
export const TEXT = {
  meta_token: 'Token Meta hết hạn hoặc sai. Dán token mới ở mục Token Meta.', meta_denied: 'Token không có quyền xem tài khoản này. Cấp quyền "Xem hiệu quả" trong BM.', meta_busy: 'Meta đang giới hạn lượt đọc. BBG tự thử lại sau.',
  pos_denied: 'POSCake từ chối key hoặc key thiếu quyền xem đơn hàng.', pos_busy: 'POSCake đang giới hạn lượt đọc. BBG tự thử lại sau.', pos_param: 'POSCake không nhận yêu cầu đọc đơn.', pos_store: 'Chưa rõ kho nào là BIG BOOM. Chọn kho ở mục POSCake.',
  offline: 'Không kết nối được. Kiểm tra mạng.', down: 'Máy chủ nguồn đang lỗi. BBG tự thử lại.', shape: 'Nguồn trả dữ liệu lạ, BBG không ghi nhận.', missing_key: 'Chưa nhập token hoặc key.', bad_key: 'Không mở được khóa đã lưu. Nhập lại ở Cài đặt.',
};
export class Fault extends Error { constructor(code) { super(code); this.code = code; } }

async function get(fetcher, url, headers, judge) {
  let res, body;
  try { res = await fetcher(url.href, { headers: { Accept: 'application/json', ...headers }, redirect: 'error', signal: AbortSignal.timeout(30000) }); body = JSON.parse(await res.text()); }
  catch (e) { if (!res) throw new Fault('offline'); if (e.name !== 'SyntaxError') throw new Fault('offline'); body = null; }
  const code = judge(res.status, body, res.ok); if (code) throw new Fault(code);
  if (!body || !Array.isArray(body.data) && !body.id) throw new Fault('shape');
  return body;
}
const num = v => (typeof v === 'number' || typeof v === 'string' && v.trim() !== '') && Number.isFinite(+v) ? +v : null;
const whole = v => { const n = num(v); return Number.isInteger(n) && n >= 0 ? n : null; };

// ---------- Meta ----------
function judgeMeta(status, body, ok) {
  if (ok && body && !body.error) return null;
  const c = Number(body?.error?.code);
  if (c === 190 || c === 102 || status === 401) return 'meta_token';
  if ([10, 200, 294].includes(c) || status === 403 || c === 100 && body.error.error_subcode === 33) return 'meta_denied';
  if (status === 429 || [4, 17, 32, 613].includes(c) || c >= 80000 && c <= 80014) return 'meta_busy';
  return ok ? 'shape' : 'down';
}
const graph = (fetcher, token, path, q) => { const u = new URL(GRAPH + path); for (const k in q) u.searchParams.set(k, q[k]); return get(fetcher, u, { Authorization: 'Bearer ' + token }, judgeMeta); };
// Tự ghép con trỏ trang, không đi theo đường dẫn "next" vì trong đó có token.
async function pages(fetcher, token, path, q, each) {
  let after; const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const b = await graph(fetcher, token, path, { ...q, limit: 200, ...(after ? { after } : {}) }); if (!Array.isArray(b.data)) throw new Fault('shape');
    b.data.forEach(each); if (!b.paging?.next) return;
    after = b.paging.cursors?.after; if (!after || seen.has(after)) throw new Fault('shape'); seen.add(after);
  }
  throw new Fault('shape');
}
export async function metaAccounts(fetcher, token) {
  const out = []; await pages(fetcher, token, '/me/adaccounts', { fields: 'account_id,name,currency,timezone_name' }, r => { if (/^\d{5,24}$/.test(r?.account_id ?? '')) out.push({ id: r.account_id, name: clean(r.name) || r.account_id, currency: clean(r.currency, 3) || null, tz: clean(r.timezone_name, 64) || null }); });
  return out;
}
export async function metaAccount(fetcher, token, id) { const r = await graph(fetcher, token, '/act_' + id, { fields: 'account_id,currency,timezone_name' }); if (r.account_id !== id || !/^[A-Z]{3}$/.test(r.currency ?? '')) throw new Fault('shape'); return { currency: r.currency, tz: clean(r.timezone_name, 64) }; }
const count = (actions, type) => { const a = actions.filter(x => x?.action_type === type); return a.length ? whole(a[0].value) : 0; };
// Số từng camp, từng ngày trong khoảng. Meta báo quá nặng thì chia đôi khoảng ngày.
export async function metaSpend(fetcher, token, id, from, to) {
  const out = new Map();
  try {
    await pages(fetcher, token, `/act_${id}/insights`, { level: 'campaign', time_increment: 1, time_range: JSON.stringify({ since: from, until: to }), fields: 'campaign_id,campaign_name,spend,actions,impressions,clicks,date_start,date_stop' }, r => {
      const day = r?.date_start; if (!/^\d{5,24}$/.test(r?.campaign_id ?? '') || !isDay(day) || r.date_stop !== day || day < from || day > to || out.has(day + r.campaign_id)) throw new Fault('shape');
      const act = Array.isArray(r.actions) ? r.actions : null, a = act && count(act, 'comment'), m = act && count(act, 'onsite_conversion.messaging_conversation_started_7d');
      // Meta bỏ hẳn "actions" khi camp chưa có tương tác nào.
      out.set(day + r.campaign_id, { day, id: r.campaign_id, name: clean(r.campaign_name) || r.campaign_id, spend: num(r.spend), data: act ? (a == null || m == null ? null : a + m) : 0, views: whole(r.impressions), clicks: whole(r.clicks) });
    });
  } catch (e) {
    if (e.code !== 'down' || from === to) throw e;
    const mid = dayOf((startOf(from) + startOf(to)) / 2); return [...await metaSpend(fetcher, token, id, from, mid), ...await metaSpend(fetcher, token, id, dayOf(endOf(mid)), to)];
  }
  return [...out.values()];
}
export async function metaRunning(fetcher, token, id) { const on = new Set(); await pages(fetcher, token, `/act_${id}/campaigns`, { fields: 'id', effective_status: '["ACTIVE"]' }, r => on.add(String(r?.id))); return on; }

// Quảng cáo nào thuộc camp nào, để biết đơn đến từ camp nào.
export async function metaAds(fetcher, token, id, from, to) { const out = []; await pages(fetcher, token, `/act_${id}/insights`, { level: 'ad', time_range: JSON.stringify({ since: from, until: to }), fields: 'ad_id,campaign_id' }, r => { if (/^\d{5,24}$/.test(r?.ad_id ?? '') && /^\d{5,24}$/.test(r.campaign_id ?? '')) out.push([r.ad_id, r.campaign_id]); }); return out; }

// ---------- POSCake ----------
function judgePos(status, body, ok) {
  if (ok && body && body.success !== false) return null;
  if (status === 401 || status === 403) return 'pos_denied'; if (status === 429) return 'pos_busy'; if ([400, 404, 422].includes(status)) return 'pos_param';
  return ok ? 'shape' : 'down';
}
const pos = (fetcher, { shop, key }, path, fill = () => {}) => { const u = new URL(PANCAKE + shop + path); u.searchParams.set('api_key', key); fill(u.searchParams); return get(fetcher, u, {}, judgePos); };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const single = b => { if (b.total_pages > 1 || b.next_cursor) throw new Fault('shape'); return b.data; }; // không nhận danh sách bị cắt trang
export const posPeople = async (f, c) => single(await pos(f, c, '/users')).flatMap(r => UUID.test(r?.user_id ?? '') && clean(r.user?.name) ? [{ id: r.user_id, name: clean(r.user.name, 120) }] : []);
export const posStores = async (f, c) => single(await pos(f, c, '/warehouses')).flatMap(r => UUID.test(r?.id ?? '') && clean(r.name) ? [{ id: r.id, name: clean(r.name, 120) }] : []);
const FIELDS = ['id', 'inserted_at', 'status', 'marketer', 'pke_mkter', 'warehouse_id', 'order_currency', 'total_price', 'total_price_after_sub_discount', 'total_discount', 'ad_id', 'p_utm_campaign'];
const digits = v => /^\d{8,24}$/.test(String(v ?? '')) ? String(v) : '';
// Mọi đơn TẠO trong ngày có gắn marketer, gộp theo marketer và quảng cáo. Không giữ tên, số điện thoại hay địa chỉ khách.
export async function posOrders(fetcher, cred, { day, store }) {
  const a = startOf(day), z = endOf(day);
  async function read(size, slim) {
    const seen = new Map(); let total = 0, last = 1;
    for (let page = 1; page <= last; page++) {
      const b = await pos(fetcher, cred, '/orders', q => { q.set('updateStatus', 'inserted_at'); q.set('startDateTime', a / 1000); q.set('endDateTime', z / 1000 - 1); q.set('option_sort', 'inserted_at_asc'); q.set('page_size', size); q.set('page_number', page); if (slim) for (const f of FIELDS) q.append('fields[]', f); });
      last = whole(b.total_pages); total = whole(b.total_entries); if (!Array.isArray(b.data) || last == null || total == null || last > 500) throw new Fault('shape');
      for (const o of b.data) {
        const at = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(o?.inserted_at ?? '') ? o.inserted_at : o?.inserted_at + 'Z');
        // Lệch quá một ngày nghĩa là POSCake không lọc theo ngày như yêu cầu.
        if (o?.id == null || whole(o.status) == null || !(at > a - 864e5 && at < z + 864e5)) throw new Fault('shape'); seen.set(String(o.id), o);
      }
    }
    if (seen.size < total) throw new Fault('shape'); // thiếu đơn thì không ghi, lượt sau đọc lại
    const list = [...seen.values()]; if (list.length && !list.some(o => 'marketer' in o || 'pke_mkter' in o)) throw new Fault('shape'); return list;
  }
  let list; try { list = await read(200, true); } catch (e) { if (!['shape', 'pos_param', 'down'].includes(e.code)) throw e; list = await read(100, false); }
  const out = new Map();
  for (const o of list) {
    const id = String(o.marketer?.id ?? o.pke_mkter ?? ''), status = +o.status; if (!id || status === 7) continue; // 7 = đã xóa
    const wh = o.warehouse_id || null; if (store && wh && wh !== store) continue;
    const thb = (o.order_currency || 'THB') === 'THB', minor = num(o.total_price_after_sub_discount) ?? (num(o.total_price) == null ? null : num(o.total_price) - (num(o.total_discount) ?? 0)); if (minor == null) throw new Fault('shape');
    const kind = store && !wh ? 'nostore' : !thb ? 'other' : status === 6 ? 'cancel' : 'ok', ad = digits(o.ad_id), utm = digits(o.p_utm_campaign), k = [id, ad, utm, kind].join('|');
    const r = out.get(k) ?? { id, name: clean(o.marketer?.name ?? '', 120), ad, utm, kind, orders: 0, thb: 0 }; r.orders++; if (thb) r.thb += minor / 100; out.set(k, r); // POSCake lưu baht × 100
  }
  return [...out.values()];
}

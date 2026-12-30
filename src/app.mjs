import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { buildBoard, targets } from './board.mjs';
import { qr } from './qr.mjs';
import { Fault, TEXT, metaAccounts, posOrders, posPeople, posStores } from './sources.mjs';
import { clean, dayOf, daysBetween, hash, isDay, lock, plain, sha, ticket, verify } from './util.mjs';

const WEB = new URL('../web/', import.meta.url), FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
const HEAD = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' };
class No extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const need = (ok, msg, status) => { if (!ok) throw new No(msg, status); };
const LEVELS = { staff: 1, all: 2, owner: 3 }, WEEK = 7 * 86400e3;

export const VERSION = '1.13';
export function createApp({ store, key, puller, fetcher = fetch, clock = Date.now, origin, phone = null, mock = false, log = () => {} }) {
  const { all, one, run, tx, get, set } = store, name = 'bbgns', tries = new Map(), dummy = hash('x');
  const hasOwner = () => !!one("SELECT 1 FROM users WHERE role='owner'");
  const whoami = req => { const t = (req.headers.cookie ?? '').split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1); return t ? one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.until>?', sha(t), clock()) ?? null : null; };
  // Địa chỉ mà yêu cầu này đi vào: máy đang chạy BBG, Wi-Fi nội bộ hoặc đường dẫn từ xa. Lạ thì từ chối.
  const via = req => [origin, ...(phone?.origins() ?? [])].find(o => new URL(o).host === req.headers.host), onPc = req => via(req) === origin && local(req);
  // Mật khẩu, token, key và quyền xem chỉ đổi được trên máy tính, để lộ điện thoại cũng không mất.
  const PC_ONLY = new Set(['/api/token', '/api/token/drop', '/api/accounts/find', '/api/pos', '/api/stores', '/api/store', '/api/user', '/api/user/drop', '/api/phone']);
  const cookie = (v, age, req) => `${name}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${via(req)?.startsWith('https:') ? '; Secure' : ''}`;
  const enter = (id, req) => { const t = ticket(); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), id, clock() + WEEK); return { headers: { 'Set-Cookie': cookie(t, WEEK / 1000, req) }, body: { ok: true } }; };
  const kick = () => { puller.pull(); };
  const source = async p => { try { return await p; } catch (e) { if (e instanceof Fault) throw new No(TEXT[e.code] ?? 'Nguồn báo lỗi.'); throw e; } };
  const text = (v, label, max = 80) => { const s = clean(v, max); need(s, `Nhập ${label}.`); return s; };
  const password = v => { need(typeof v === 'string' && v.length >= 10 && v.length <= 200, 'Mật khẩu cần ít nhất 10 ký tự.'); return v; };
  const amount = (v, lo, hi, label) => { need(typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, `${label} không hợp lệ.`); return v; };
  const staffId = v => { need(Number.isInteger(v) && one('SELECT 1 FROM staff WHERE id=?', v), 'Nhân sự không hợp lệ.'); return v; };

  // Mục tiêu: chỉ tài khoản chủ sửa. Người khác chỉ xem, nhân viên chỉ thấy của mình.
  const aMonth = v => { need(/^20\d\d-(0[1-9]|1[0-2])$/.test(v ?? ''), 'Tháng không hợp lệ.'); return v; }, mayTarget = u => u.role === 'owner';
  const phoneState = async () => { need(phone, 'Bản xem thử không mở được cho điện thoại.'); const s = await phone.status(), draw = u => ({ url: u, qr: qr(u) }); return { wifi: { ...s.wifi, urls: s.wifi.urls.map(draw) }, online: { ...s.online, url: s.online.url ? draw(s.online.url) : null }, viewers: all("SELECT name FROM users WHERE role<>'owner' ORDER BY id").map(x => x.name) }; };
  const GET = {
    '/api/phone': [3, phoneState],
    '/api/board': [1, (q, u) => {
      const today = dayOf(clock()), from = q.get('from') ?? today, to = q.get('to') ?? today; need(isDay(from) && isDay(to) && from <= to && to <= today && daysBetween(from, to).length <= 31, 'Chọn khoảng ngày hợp lệ, tối đa 31 ngày.');
      const b = buildBoard(store, { from, to, now: clock(), only: u.role === 'staff' ? u.staff_id ?? -1 : null }); if (q.has('brief')) { for (const p of b.people) p.camps = []; b.loose = []; }
      return { ...b, pulled: puller.last(), busy: puller.busy() };
    }],
    '/api/pos-live': [3, async q => {
      const today = dayOf(clock()), from = q.get('from') ?? today, to = q.get('to') ?? today;
      need(isDay(from) && isDay(to) && from <= to && to <= today && daysBetween(from, to).length <= 7, 'Chọn khoảng ngày hợp lệ, tối đa 7 ngày.');
      let cred; try { cred = puller.cred(); } catch (e) {
        if (e.code === 'missing_key') return { configured: false, message: TEXT.missing_key, from, to, fetched_at: clock(), store: null, totals: null, rows: [] };
        throw new No(TEXT[e.code] ?? 'Chưa cấu hình POSCake.');
      }
      const selected = get('store'), warehouse = selected?.id && selected.id !== 'all' ? selected.id : null, details = [];
      for (const day of daysBetween(from, to)) {
        const list = await source(posOrders(fetcher, cred, { day, store: warehouse }));
        for (const row of list) details.push({ day, ...row });
      }
      const people = new Map();
      for (const row of details) {
        const id = row.id || 'unknown', p = people.get(id) ?? { id, name: row.name || id, orders: 0, valid_orders: 0, cancelled: 0, no_store: 0, other_currency: 0, sales_thb: 0 };
        p.orders += row.orders;
        if (row.kind === 'ok') { p.valid_orders += row.orders; p.sales_thb += row.thb; }
        else if (row.kind === 'cancel') p.cancelled += row.orders;
        else if (row.kind === 'nostore') p.no_store += row.orders;
        else if (row.kind === 'other') p.other_currency += row.orders;
        people.set(id, p);
      }
      const rows = [...people.values()].sort((a, b) => b.sales_thb - a.sales_thb || b.valid_orders - a.valid_orders || a.name.localeCompare(b.name, 'vi'));
      const totals = rows.reduce((t, p) => {
        t.orders += p.orders; t.valid_orders += p.valid_orders; t.cancelled += p.cancelled; t.no_store += p.no_store; t.other_currency += p.other_currency; t.sales_thb += p.sales_thb; return t;
      }, { orders: 0, valid_orders: 0, cancelled: 0, no_store: 0, other_currency: 0, sales_thb: 0 });
      return { configured: true, from, to, store: selected?.name ?? 'Tất cả kho', fetched_at: clock(), totals, rows };
    }],
    '/api/targets': [1, (q, u) => {
      const month = aMonth(q.get('month') ?? dayOf(clock()).slice(0, 7)), plan = targets(store, month), rows = all('SELECT id,name FROM staff WHERE active=1 ORDER BY ord IS NULL, ord, name').filter(s => u.role !== 'staff' || s.id === u.staff_id);
      return { month, today: dayOf(clock()), can: mayTarget(u), kpi: { sales: store.limits().goal, ratio: store.limits().max }, rows: rows.map(s => { const t = plan.of(s.id); return { ...s, sales: t.own ? t.target : null, ratio: t.own_cp ? t.cp : null, at: t.at, by: t.by }; }) };
    }],
    '/api/setup-data': [3, async () => { await puller.freshen(); const people = puller.crewList(), bad = get('pos') && one("SELECT error FROM pulls WHERE source='pos' AND error IS NOT NULL ORDER BY day DESC")?.error, at = get('store'); return { tokens: all('SELECT id,label,error FROM tokens').map(t => ({ ...t, error: TEXT[t.error] ?? null })), accounts: all('SELECT id,name,token_id,fee,active,currency,tz FROM accounts ORDER BY name'), staff: all('SELECT * FROM staff ORDER BY ord IS NULL, ord, name'), pos: get('pos') ? { shop: get('pos').shop, store: at } : null, crew_error: bad ? TEXT[bad] ?? 'Nguồn báo lỗi.' : null, pos_people: people.list, pos_others: people.others, users: all('SELECT id,name,role,staff_id FROM users ORDER BY id'), limits: store.limits() }; }],
  };
  const POST = {
    '/api/phone': [3, async b => { need(phone, 'Bản xem thử không mở được cho điện thoại.'); const v = {}; for (const k of ['wifi', 'online']) if (typeof b[k] === 'boolean') v[k] = b[k]; await phone.set(v); return { body: await phoneState() }; }],
    '/api/logout': [1, (b, u, req) => { const t = req.headers.cookie.split('; ').find(c => c.startsWith(name + '=')).slice(name.length + 1); run('DELETE FROM sessions WHERE id=?', sha(t)); return { headers: { 'Set-Cookie': cookie('', 0, req) }, body: { ok: true } }; }],
    '/api/password': [1, (b, u, req) => { need(verify(String(b.old ?? ''), u.pw), 'Mật khẩu hiện tại không đúng.', 403); run('UPDATE users SET pw=? WHERE id=?', hash(password(b.next)), u.id); run('DELETE FROM sessions WHERE user_id=?', u.id); return enter(u.id, req); }],
    '/api/targets': [3, (b, u) => {
      const month = aMonth(b.month); need(Array.isArray(b.rows) && b.rows.length && b.rows.length <= 500, 'Chưa có mục tiêu nào.');
      tx(() => { for (const r of b.rows) {
        staffId(r?.id); const s = r.sales == null ? null : amount(r.sales, 1e6, 1e11, 'Mục tiêu doanh số'), c = r.ratio == null ? null : amount(r.ratio, 1, 100, 'Mục tiêu CP/DS'), old = one('SELECT * FROM targets WHERE month=? AND staff_id=?', month, r.id);
        if ((old?.sales ?? null) === s && (old?.ratio ?? null) === c) continue; if (s == null && c == null) run('DELETE FROM targets WHERE month=? AND staff_id=?', month, r.id); else run('INSERT OR REPLACE INTO targets VALUES(?,?,?,?,?,?)', month, r.id, s, c, clock(), u.name);
      } });
    }],
    '/api/pull': [2, () => { kick(); }],
    '/api/token': [3, async b => {
      const t = String(b.token ?? '').trim(); need(/^[\w-]{20,4096}$/.test(t), 'Token không đúng dạng.'); const found = await source(metaAccounts(fetcher, t)), id = b.id == null ? null : one('SELECT id FROM tokens WHERE id=?', b.id)?.id; need(b.id == null || id, 'Token cần thay không còn.');
      const row = id ?? Number(run('INSERT INTO tokens(label,box) VALUES(?,?)', text(b.label, 'tên gợi nhớ'), '').lastInsertRowid); run('UPDATE tokens SET label=?,box=?,error=NULL WHERE id=?', text(b.label, 'tên gợi nhớ'), lock(key, t, 'token:' + row), row);
      for (const a of found) run('UPDATE accounts SET token_id=? WHERE id=? AND token_id IS NULL', row, a.id); kick(); return { body: { ok: true, id: row, found: found.length } };
    }],
    '/api/token/drop': [3, b => { run('DELETE FROM tokens WHERE id=?', b.id); }],
    '/api/accounts/find': [3, async b => { let t; try { t = puller.token(b.id); } catch (e) { throw new No(TEXT[e.code]); } const have = new Set(all('SELECT id FROM accounts').map(a => a.id)); return { body: { ok: true, list: (await source(metaAccounts(fetcher, t))).filter(a => !have.has(a.id)) } }; }],
    '/api/accounts/add': [3, b => {
      need(one('SELECT 1 FROM tokens WHERE id=?', b.token_id), 'Token không còn.'); need(Array.isArray(b.list) && b.list.length && b.list.length <= 200 && b.list.every(a => /^\d{5,24}$/.test(a?.id)), 'Tích ít nhất một tài khoản.'); const fee = amount(b.fee, 0, 100, 'Phụ phí');
      tx(() => { for (const a of b.list) run('INSERT OR IGNORE INTO accounts(id,name,token_id,fee) VALUES(?,?,?,?)', a.id, clean(a.name) || a.id, b.token_id, fee); }); kick();
    }],
    '/api/accounts/edit': [3, b => { need(one('SELECT 1 FROM accounts WHERE id=?', String(b.id)), 'Tài khoản không còn.'); run('UPDATE accounts SET name=?,fee=?,active=? WHERE id=?', text(b.name, 'tên'), amount(b.fee, 0, 100, 'Phụ phí'), b.active ? 1 : 0, b.id); kick(); }],
    '/api/pos': [3, async b => {
      const c = { shop: String(b.shop ?? '').trim(), key: String(b.key ?? '').trim() }; need(/^\d{3,20}$/.test(c.shop), 'Shop ID chỉ gồm chữ số.'); need(/^[\w-]{10,500}$/.test(c.key), 'API key không đúng dạng.');
      const list = await source(posPeople(fetcher, c)), stores = await source(posStores(fetcher, c)), old = get('pos'), big = stores.filter(s => plain(s.name).replace(/ /g, '').includes('bigboom'));
      tx(() => { set('pos', { shop: c.shop, box: lock(key, JSON.stringify(c), 'pos') }); if (old?.shop !== c.shop || !get('store')) set('store', big.length === 1 ? big[0] : null); store.db.exec('DELETE FROM pos_people'); for (const p of list) run('INSERT OR REPLACE INTO pos_people VALUES(?,?)', p.id, p.name); });
      puller.resetSales(); kick(); return { body: { ok: true, people: list.length, store: get('store')?.name ?? null } };
    }],
    '/api/stores': [3, async () => { let c; try { c = puller.cred(); } catch (e) { throw new No(TEXT[e.code]); } return { body: { ok: true, list: await source(posStores(fetcher, c)) } }; }],
    '/api/store': [3, async b => { let w = { id: 'all', name: 'Tất cả kho' }; if (b.id !== 'all') { let c; try { c = puller.cred(); } catch (e) { throw new No(TEXT[e.code]); } w = (await source(posStores(fetcher, c))).find(s => s.id === b.id); need(w, 'Kho không có trong shop.'); } if (get('store')?.id !== w.id) { set('store', w); puller.resetSales(); } kick(); }],
    '/api/staff': [3, b => {
      const n = text(b.name, 'tên nhân sự', 60), pos = b.pos_id || null, ord = b.ord == null ? null : amount(b.ord, 1, 999, 'Thứ tự'), words = [...new Set(String(b.keywords ?? '').split(/[,;\n]/).map(plain).filter(Boolean))].join(', ').slice(0, 500); if (b.id != null) staffId(b.id);
      need(!pos || puller.crewList().list.some(p => p.id === pos) || b.id && one('SELECT pos_id FROM staff WHERE id=?', b.id).pos_id === pos, 'Chọn tên POS trong danh sách.'); need(!one('SELECT 1 FROM staff WHERE name=? AND id<>?', n, b.id ?? 0), 'Tên này đã có.'); need(!pos || !one('SELECT 1 FROM staff WHERE pos_id=? AND id<>?', pos, b.id ?? 0), 'Tên POS này đã gắn với người khác.');
      if (b.id == null) run('INSERT INTO staff(name,pos_id,keywords,ord) VALUES(?,?,?,?)', n, pos, words, ord); else run('UPDATE staff SET name=?,pos_id=?,keywords=?,active=?,ord=? WHERE id=?', n, pos, words, b.active === false ? 0 : 1, ord, b.id);
    }],
    '/api/owner': [3, b => { need(Array.isArray(b.ids) && b.ids.length && b.ids.length <= 500 && b.ids.every(i => typeof i === 'string' && one('SELECT 1 FROM camps WHERE id=?', i)), 'Chọn camp.'); const who = b.staff_id === null || b.staff_id === 0 ? b.staff_id : staffId(b.staff_id), from = b.all_days ? '2000-01-01' : dayOf(clock()); tx(() => { for (const i of b.ids) { run('DELETE FROM owners WHERE camp_id=? AND from_day>=?', i, from); run('INSERT INTO owners VALUES(?,?,?)', i, from, who); } }); }],
    '/api/limits': [3, b => { const v = { max: amount(b.max, 1, 100, 'Mức trần'), warn: amount(b.warn, 0, 100, 'Mức cảnh báo'), goal: amount(b.goal, 1e6, 1e11, 'Doanh số tháng'), min_cost: amount(b.min_cost, 0, 1e9, 'Mức chi tối thiểu'), camp_min: amount(b.camp_min ?? store.limits().camp_min, 0, 1e9, 'Mức chi của camp cần xem'), thb: amount(b.thb, 1, 1e5, 'Tỷ giá baht'), usd: amount(b.usd, 1, 1e6, 'Tỷ giá đô'), cancelled: b.cancelled === true }; need(v.warn < v.max, 'Mức sắp vượt phải thấp hơn mức trần.'); set('limits', { ...get('limits', {}), ...v }); }],
    '/api/user': [3, b => { need(['all', 'staff'].includes(b.role), 'Chọn quyền xem.'); const n = text(b.name, 'tên đăng nhập', 40); need(!one('SELECT 1 FROM users WHERE name=?', n), 'Tên đăng nhập đã có.'); run('INSERT INTO users(name,pw,role,staff_id) VALUES(?,?,?,?)', n, hash(password(b.password)), b.role, b.role === 'staff' ? staffId(b.staff_id) : null); }],
    '/api/user/drop': [3, b => { need(one("SELECT 1 FROM users WHERE id=? AND role<>'owner'", b.id), 'Không xóa được chủ sở hữu.'); run('DELETE FROM users WHERE id=?', b.id); }],
  };
  const home = ip => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);
  // Cho phép thao tác quản trị qua reverse proxy chỉ khi proxy đã gắn bí mật riêng
  // và xác nhận yêu cầu đi qua HTTPS. Không tin X-Forwarded-* đơn lẻ từ client.
  const local = req => {
    const direct = home(req.socket.remoteAddress) && home(req.socket.localAddress) && !req.headers['x-forwarded-for'];
    const proxied = !!process.env.BBG_PROXY_SECRET
      && req.headers['x-bbg-trusted-proxy'] === process.env.BBG_PROXY_SECRET
      && req.headers['x-forwarded-proto'] === 'https'
      && typeof req.headers['x-forwarded-for'] === 'string';
    return direct || proxied;
  };
  function login(b, req) {
    const far = phone?.isOnline(via(req));
    const forwardedIp = local(req) && typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim().slice(0, 64)
      : '';
    const peer = far
      ? 'xa:' + String(req.headers['cf-connecting-ip'] ?? '').slice(0, 64)
      : forwardedIp || req.socket.remoteAddress;
    const k = peer || 'unknown', t = tries.get(k) ?? { n: 0, at: 0 }; if (clock() - t.at > 15 * 60e3) t.n = 0; need(t.n < 8, 'Sai quá nhiều lần. Chờ 15 phút rồi thử lại.', 429); t.n++; t.at = clock(); tries.set(k, t);
    const u = one('SELECT * FROM users WHERE name=?', String(b.name ?? '')), ok = verify(String(b.password ?? '').slice(0, 200), u?.pw ?? dummy); need(u && ok, 'Sai tên đăng nhập hoặc mật khẩu.', 401); tries.delete(k); return enter(u.id, req);
  }
  async function body(req) { let n = 0; const parts = []; for await (const c of req) { n += c.length; need(n <= 2e5, 'Dữ liệu quá lớn.', 413); parts.push(c); } try { const j = JSON.parse(Buffer.concat(parts)); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* báo bên dưới */ } throw new No('Dữ liệu không hợp lệ.'); }

  const server = createServer(async (req, res) => {
    const send = (status, data, headers = {}) => { const raw = typeof data === 'string' || Buffer.isBuffer(data); res.writeHead(status, { ...HEAD, ...(via(req)?.startsWith('https:') ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), 'Content-Type': 'application/json; charset=utf-8', ...headers }); res.end(raw ? data : JSON.stringify(data)); };
    try {
      const here = via(req); need(here, 'Sai địa chỉ truy cập.', 421); const url = new URL(req.url, origin), path = url.pathname;
      if (req.method === 'GET') {
        if (Object.hasOwn(FILES, path)) return send(200, readFileSync(new URL(FILES[path][0], WEB)), { 'Content-Type': FILES[path][1] + '; charset=utf-8' });
        const u = whoami(req); if (path === '/api/boot') return send(200, { version: VERSION, pc: onPc(req), setup: !hasOwner(), mock, today: dayOf(clock()), user: u && { name: u.name, role: u.role } });
        need(Object.hasOwn(GET, path), 'Không có trang này.', 404); need(u, 'Cần đăng nhập.', 401); need(LEVELS[u.role] >= GET[path][0], 'Tài khoản này không có quyền xem.', 403); need(onPc(req) || !PC_ONLY.has(path), 'Mục này chỉ mở được trên máy tính đang chạy BBG.', 403); return send(200, await GET[path][1](url.searchParams, u));
      }
      need(req.method === 'POST', 'Không hỗ trợ.', 405);
      const browserOrigin = local(req) && req.headers['x-forwarded-proto'] === 'https' && req.headers['x-forwarded-host']
        ? 'https://' + String(req.headers['x-forwarded-host']).split(',')[0].trim()
        : here;
      need((req.headers.origin === here || req.headers.origin === browserOrigin) && req.headers['content-type']?.startsWith('application/json'), 'Yêu cầu bị từ chối.', 403);
      const b = await body(req); let r;
      if (path === '/api/setup') { need(!hasOwner(), 'Đã có chủ sở hữu.', 409); need(onPc(req), 'Tạo tài khoản đầu tiên trên chính máy đang chạy BBG.', 403); r = enter(Number(run("INSERT INTO users(name,pw,role) VALUES(?,?,'owner')", text(b.name, 'tên đăng nhập', 40), hash(password(b.password))).lastInsertRowid), req); }
      else if (path === '/api/login') r = login(b, req);
      else { need(Object.hasOwn(POST, path), 'Không có thao tác này.', 404); const u = whoami(req); need(u, 'Cần đăng nhập.', 401); need(LEVELS[u.role] >= POST[path][0], 'Tài khoản này không có quyền.', 403); need(onPc(req) || !PC_ONLY.has(path), 'Mục này chỉ sửa được trên máy tính đang chạy BBG.', 403); r = await POST[path][1](b, u, req); }
      send(200, r?.body ?? { ok: true }, r?.headers);
    } catch (e) { if (!(e instanceof No)) log('request', e.message); if (!res.headersSent) send(e instanceof No ? e.status : 500, { ok: false, message: e instanceof No ? e.message : 'BBG gặp lỗi. Thử lại sau.' }); }
  });
  phone?.attach(server.listeners('request')[0]);
  return { server, routes: { get: GET, post: POST } };
}

// Lịch đọc số: hôm nay mỗi 5 phút; ngày cũ chỉ đọc lại khi thiếu hoặc lần đọc cuối diễn ra trước khi ngày đó khép lại.
import { choices } from './people.mjs';
import { Fault, metaAccount, metaRunning, metaAds, metaSpend, posOrders, posPeople, posStores } from './sources.mjs';
import { dayOf, daysBetween, endOf, monthOf, plain, plus, unlock } from './util.mjs';
const SETTLE = 6 * 3600e3; // số quảng cáo còn chỉnh nhẹ vài giờ sau nửa đêm

export function createPuller({ store, key, fetcher = fetch, clock = Date.now, every = 300e3, log = () => {} }) {
  const { all, one, run, tx, get, set } = store, rest = new Map(), adsAt = new Map(); let busy = null, timer = null, again = false, last = null;
  const token = id => { const t = one('SELECT box FROM tokens WHERE id=?', id); if (!t) throw new Fault('missing_key'); try { return unlock(key, t.box, 'token:' + id); } catch { throw new Fault('bad_key'); } };
  const cred = () => { const p = get('pos'); if (!p) throw new Fault('missing_key'); try { return JSON.parse(unlock(key, p.box, 'pos')); } catch { throw new Fault('bad_key'); } };
  const mark = (source, days, error) => { for (const d of days) run('INSERT INTO pulls VALUES(?,?,?,?) ON CONFLICT(source,day) DO UPDATE SET ok_at=COALESCE(excluded.ok_at,ok_at),error=excluded.error', source, d, error ? null : clock(), error); };
  const code = (e, where) => { if (e instanceof Fault) return e.code; log(where, e.message); return 'shape'; };
  const windowDays = () => { const t = dayOf(clock()); const a = monthOf(t), b = plus(t, -7); return daysBetween(a < b ? a : b, t); };
  // Ngày đã khép: đọc lại sau khi số chốt. Ba ngày gần nhất đọc lại mỗi 6 giờ vì đơn còn đổi trạng thái; đơn cũ hơn thì mỗi ngày một lần.
  const stale = source => {
    const t = dayOf(clock()), at = new Map(all('SELECT day,ok_at FROM pulls WHERE source=?', source).map(r => [r.day, r.ok_at ?? 0]));
    return windowDays().filter(d => { const x = at.get(d) ?? 0; return d === t || x < endOf(d) || d >= plus(t, -3) && clock() - x > SETTLE || source === 'pos' && clock() - x > 864e5 || x < endOf(d) + SETTLE && clock() > endOf(d) + SETTLE; });
  };

  async function account(a) {
    const source = 'acc:' + a.id; if (rest.get(source) > clock()) return;
    const days = stale(source), from = days[0], to = days.at(-1), span = daysBetween(from, to);
    try {
      const t = token(a.token_id);
      if (!a.currency) { const i = await metaAccount(fetcher, t, a.id); run('UPDATE accounts SET currency=?,tz=? WHERE id=?', i.currency, i.tz, a.id); }
      const rows = await metaSpend(fetcher, t, a.id, from, to); let on = null; try { on = await metaRunning(fetcher, t, a.id); } catch (e) { code(e, 'running'); }
      tx(() => {
        run('DELETE FROM spend WHERE account_id=? AND day BETWEEN ? AND ?', a.id, from, to);
        for (const r of rows.sort((x, y) => x.day < y.day ? -1 : 1)) { run('INSERT INTO camps VALUES(?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET name=excluded.name', r.id, a.id, r.name); run('INSERT INTO spend VALUES(?,?,?,?,?,?,?)', r.day, r.id, a.id, r.spend, r.data, r.views, r.clicks); }
        if (on) { run('UPDATE camps SET running=0 WHERE account_id=?', a.id); for (const id of on) run('UPDATE camps SET running=1 WHERE id=?', id); }
        mark(source, span, null); run('UPDATE tokens SET error=NULL WHERE id=?', a.token_id);
      });
      rest.delete(source);
      if (clock() - (adsAt.get(a.id) ?? 0) > 1800e3) {
        const t0 = dayOf(clock()), w = windowDays(); let list = null;
        for (const d of [w[0], plus(t0, -6)]) try { list = await metaAds(fetcher, t, a.id, d, t0); break; } catch (e) { if (code(e, 'ads') !== 'down') break; }
        adsAt.set(a.id, clock()); if (list) tx(() => { for (const [ad, camp] of list) run('INSERT OR REPLACE INTO ads VALUES(?,?)', ad, camp); });
      }
    } catch (e) { const c = code(e, 'meta'); mark(source, days, c); if (c === 'meta_busy') rest.set(source, clock() + 15 * 60e3); if (c === 'meta_token') run('UPDATE tokens SET error=? WHERE id=?', c, a.token_id); }
  }
  // Đổi kho hoặc shop: đơn cũ thuộc phạm vi khác nên đọc lại hết.
  const resetSales = () => tx(() => { store.db.exec("DELETE FROM orders; DELETE FROM pulls WHERE source='pos'"); set('pos_rev', get('pos_rev', 0) + 1); });
  async function shop(c) {
    const saved = get('store'); if (saved) return saved;
    const hit = (await posStores(fetcher, c)).filter(s => plain(s.name).replace(/ /g, '').includes('bigboom')); if (hit.length !== 1) throw new Fault('pos_store');
    set('store', hit[0]); return hit[0];
  }
  let looked = 0; // vừa đổi tên trên POSCake thì mở lại Cài đặt là thấy
  async function freshen() { if (!get('pos') || clock() - Math.max(looked, get('people_at', 0)) < 60e3) return; looked = clock(); try { await people(); } catch (e) { code(e, 'people'); } }
  async function people() { const list = await posPeople(fetcher, cred()); tx(() => { store.db.exec('DELETE FROM pos_people'); for (const p of list) run('INSERT OR REPLACE INTO pos_people VALUES(?,?)', p.id, p.name); }); set('people_at', clock()); return list.length; }
  // Chỉ nối được tên có chữ BBG (MKT xếp trước). `others`: có đơn tại kho mà tên chưa có chữ BBG, chỉ để nhắc.
  const crewList = () => choices(store);
  async function sales() {
    if (!get('pos') || rest.get('pos') > clock()) return;
    const rev = get('pos_rev', 0);
    try { if (clock() - get('people_at', 0) > 6 * 3600e3) await people(); } catch (e) { code(e, 'people'); }
    for (const day of stale('pos').reverse()) {
      try {
        const c = cred(), s = await shop(c), rows = await posOrders(fetcher, c, { day, store: s.id === 'all' ? null : s.id });
        if (get('pos_rev', 0) !== rev) { again = true; return; } // cài đặt vừa đổi trong lúc đọc
        tx(() => { run('DELETE FROM orders WHERE day=?', day); for (const r of rows) run('INSERT INTO orders VALUES(?,?,?,?,?,?,?)', day, r.id, r.ad, r.utm, r.kind, r.orders, r.thb); for (const r of rows) if (r.name) run('INSERT INTO makers VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name', r.id, r.name); mark('pos', [day], null); });
      } catch (e) { const x = code(e, 'pos'); mark('pos', [day], x); if (x === 'pos_busy') rest.set('pos', clock() + 5 * 60e3); break; }
    }
  }
  async function cycle() {
    const ads = async () => { for (const a of all('SELECT * FROM accounts WHERE active=1 AND token_id IS NOT NULL ORDER BY name')) await account(a); };
    await Promise.all([ads(), sales()]); last = clock(); run('DELETE FROM sessions WHERE until<?', clock());
  }
  // Mỗi lúc chỉ một lượt đọc; bấm thêm thì xếp đúng một lượt nối tiếp.
  function pull() { if (busy) { again = true; return busy; } busy = (async () => { do { again = false; await cycle(); } while (again); })().catch(e => log('cycle', e.message)).finally(() => { busy = null; }); return busy; }
  return { pull, people, crewList, freshen, resetSales, token, cred, last: () => last, busy: () => !!busy, start() { pull(); timer = setInterval(pull, every); }, stop() { clearInterval(timer); } };
}

// Nhập một lần từ BBG cũ: người dùng chép `.env` và `data-live` vào thư mục này trước khi mở lần đầu. Chỉ đọc file cũ.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lock, unlock } from './util.mjs';

export function importOld(root, store, key) {
  const file = join(root, 'data-live', 'bbg.db'), env = join(root, '.env'); if (!existsSync(file) || !existsSync(env)) return null;
  const old = new DatabaseSync(file, { readOnly: true }), rows = q => old.prepare(q).all(), oldKey = Buffer.from(/^BBG_MASTER_KEY=(.+)$/m.exec(readFileSync(env, 'utf8'))?.[1]?.trim() ?? '', 'base64');
  const setting = k => { const r = old.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; }, lost = [];
  try {
    store.tx(() => {
      for (const c of rows('SELECT * FROM credentials ORDER BY id')) {
        let text; try { text = unlock(oldKey, c.blob, `${c.kind}:${c.id}`); } catch { lost.push(c.kind === 'meta' ? 'token Meta' : 'key POSCake'); continue; }
        if (c.kind === 'meta') store.run('INSERT INTO tokens(id,label,box) VALUES(?,?,?)', c.id, c.label, lock(key, text, 'token:' + c.id)); else store.set('pos', { shop: JSON.parse(text).shop, box: lock(key, text, 'pos') });
      }
      const fees = new Map(rows('SELECT * FROM account_fees ORDER BY effective_from').map(f => [f.account_id, f.rate_bp / 100])), scope = new Map(rows('SELECT * FROM account_scope ORDER BY effective_from').map(s => [s.account_id, s.in_scope && s.in_kpi])), have = new Set(store.all('SELECT id FROM tokens').map(t => t.id));
      for (const a of rows('SELECT * FROM ad_accounts')) store.run('INSERT INTO accounts VALUES(?,?,?,?,?,?,?)', a.id, a.name, have.has(a.credential_id) ? a.credential_id : null, fees.get(a.id) ?? 0, a.enabled && scope.get(a.id) !== 0 ? 1 : 0, a.currency, a.timezone);
      const words = Map.groupBy(rows('SELECT * FROM rules WHERE confirmed=1'), r => r.employee_id);
      for (const e of rows('SELECT * FROM employees')) store.run('INSERT INTO staff(id,name,pos_id,keywords,active) VALUES(?,?,?,?,?)', e.id, e.name, e.pos_user_id, [...new Set((words.get(e.id) ?? []).map(r => r.keyword))].join(', '), e.active);
      for (const p of rows('SELECT * FROM pos_staff')) store.run('INSERT INTO pos_people VALUES(?,?)', p.id, p.name);
      for (const o of rows("SELECT * FROM assignments WHERE source='manual' AND revoked_at IS NULL ORDER BY id")) store.run('INSERT OR REPLACE INTO owners VALUES(?,?,?)', o.campaign_id, o.effective_from, o.employee_id ?? 0);
      const grouped = new Set(old.prepare("SELECT name FROM pragma_table_info('users')").all().map(c => c.name)).has('group_id');
      // Quản lý nhóm không có vai trò tương đương ở web này nên không nhập, tránh mở rộng quyền xem.
      for (const u of rows('SELECT * FROM users WHERE active=1')) if (!(grouped && u.group_id) && (u.role !== 'marketer' || u.employee_id)) store.run('INSERT INTO users(name,pw,role,staff_id) VALUES(?,?,?,?)', u.username, u.password, { owner: 'owner', manager: 'all', marketer: 'staff' }[u.role], u.role === 'marketer' ? u.employee_id : null);
      const pick = {}; const max = setting('kpi_ratio_bp'), goal = setting('kpi_sales_vnd'); if (max) pick.max = max / 100; if (goal) pick.goal = goal; if (Object.keys(pick).length) store.set('limits', pick);
      const wh = setting('pos_warehouse'); if (wh) store.set('store', wh);
    });
  } finally { old.close(); }
  return { accounts: store.one('SELECT COUNT(*) n FROM accounts').n, staff: store.one('SELECT COUNT(*) n FROM staff').n, lost };
}

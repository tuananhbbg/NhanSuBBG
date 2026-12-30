// Giao diện BBG Nhân sự. Mọi chữ lấy từ dữ liệu đều đi qua t`` nên không chèn được mã.
class Raw { constructor(s) { this.s = s; } }
const esc = v => v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('') : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const t = (s, ...v) => new Raw(s.reduce((o, x, i) => o + esc(v[i - 1]) + x));
const $ = (q, el = document) => el.querySelector(q), app = $('#app');
const nf = (v, d = 0) => v == null ? '—' : v.toLocaleString('vi-VN', { maximumFractionDigits: d }), dong = v => v == null ? '—' : nf(Math.round(v)) + 'đ', pc = v => v == null ? '—' : nf(v, 1) + '%', short = v => Math.abs(v) >= 1e9 ? nf(v / 1e9, 2) + ' tỷ' : Math.abs(v) >= 1e6 ? nf(v / 1e6, 1) + ' triệu' : dong(v);
const date = d => d.split('-').reverse().join('/'), move = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
let me = null, today = '', view = { key: 'today', from: '', to: '' }, board = null, week = null, month = null, weekNo = 0, aim = null, aimMonth = '', conf = null, opened = new Set(), wide = new Map(), shown = new Set(), look = { on: false, who: null, n: 20 }, alert = null, alarmed = null, seq = 0, liveRange = { from: '', to: '' };

async function api(path, body) {
  let r; try { r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); } catch { throw Error('Không kết nối được BBG. Kiểm tra cửa sổ BBG trên máy tính còn mở không.'); }
  const j = await r.json(); if (!r.ok) { if (r.status === 401 && me) { me = null; gate(false); } throw Error(j.message); } return j;
}
let timer; function say(msg, bad) { const e = $('#toast'); e.textContent = msg; e.className = bad ? 'bad' : ''; e.hidden = false; clearTimeout(timer); timer = setTimeout(() => e.hidden = true, bad ? 8000 : 4000); }

function gate(first) {
  app.innerHTML = t`<div class="gate"><img src="/icon.svg" alt=""><h1>${first ? 'Tạo tài khoản chủ' : 'Đăng nhập BBG'}</h1>${first ? t`<p>Tự đặt tên và mật khẩu. Tài khoản này xem được tất cả và sửa cài đặt.</p><p>Đã dùng bản trước? Đừng tạo mới: đóng cửa sổ đen, chép thư mục <b>du-lieu</b> của bản cũ đè vào thư mục này rồi mở lại.</p>` : ''}<form data-do="${first ? 'setup' : 'login'}"><label>Tên đăng nhập<input name="name" autocomplete="username" required maxlength="40"></label><label>Mật khẩu${first ? ' (từ 10 ký tự)' : ''}<input name="password" type="password" autocomplete="${first ? 'new-password' : 'current-password'}" required ${first ? 'minlength=10' : ''}></label><button class="btn main">${first ? 'Tạo tài khoản' : 'Đăng nhập'}</button></form></div>`.s;
}
// Menu dọc: mỗi đầu mục là một trang.
const ICON = { dienthoai: 'M7 3h10v18H7zM11 18h2', muctieu: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01', bang: 'M4 5h16M4 12h11M4 19h7', camp: 'M4 10v4h4l7 4V6l-7 4zM18 9v6', token: 'M8 15a4 4 0 1 1 3.5-6H20v4h-3v3h-3v-3h-2.5A4 4 0 0 1 8 15z', taikhoan: 'M4 7h16v11H4zM4 11h16', pos: 'M4 9l2-4h12l2 4v10H4zM4 9h16', poslive: 'M3 4h18v16H3zM7 8h10M7 12h10M7 16h6', nhansu: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-4 12-4 12 0M16 6a3 3 0 0 1 0 5M18 14c2 .6 3 2 3 5', kpi: 'M5 19V11M12 19V5M19 19v-6', nguoixem: 'M12 4l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V7z', matkhau: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3' };
const MENU = [['Theo dõi', [['bang', 'Bảng nhân sự'], ['poslive', 'POSCake trực tiếp', 'owner'], ['muctieu', 'Mục tiêu'], ['camp', 'Camp chưa rõ của ai', 'all']]], ['Cài đặt', [['kpi', 'KPI', 'owner'], ['nhansu', 'Nhân sự', 'owner'], ['taikhoan', 'Tài khoản quảng cáo', 'owner'], ['token', 'Token Meta', 'owner'], ['pos', 'POSCake', 'owner']]], ['Người dùng', [['dienthoai', 'Xem trên điện thoại', 'pc'], ['nguoixem', 'Người được xem', 'owner'], ['matkhau', 'Đổi mật khẩu']]]];
const PC = new Set(['token', 'pos', 'nguoixem']); let onPc = true;
const may = need => need === 'pc' ? me?.role === 'owner' && onPc : !need || me?.role === 'owner' || need === 'all' && me?.role === 'all', page = () => { const h = location.hash.slice(1); return MENU.some(g => g[1].some(x => x[0] === h && may(x[2]) && (onPc || !PC.has(h)))) ? h : 'bang'; };
// Phần camp mở ra luôn vừa khung nhìn, dù bảng bên ngoài rộng hơn.
function fit() { const b = $('.card .staff')?.parentNode; if (!b) return; for (const e of b.querySelectorAll('.fit')) e.style.width = innerWidth > 760 ? b.clientWidth - 44 + 'px' : ''; const hint = $('#more-cols'); if (hint) hint.hidden = innerWidth <= 760 || b.scrollWidth <= b.clientWidth + 2; }
addEventListener('resize', fit);
function frame(inner) {
  const p = page(), left = [...document.querySelectorAll('.card .staff')].map(e => e.parentNode.scrollLeft), over = board?.people.filter(x => x.level === 'over').length, count = { bang: over, camp: board?.loose.length };
  app.innerHTML = t`<div class="shell"><aside class="side"><div class="brand"><img src="/icon.svg" alt=""><div><strong>BBG</strong><small>Nhân sự v1.13</small></div><button class="burger" data-act="menu" aria-expanded="false" aria-controls="menu">Menu</button></div><nav id="menu" aria-label="Đầu mục">${MENU.map(([g, l]) => { const own = l.filter(x => may(x[2]) && (onPc || !PC.has(x[0]))); return own.length ? t`<h2>${g}</h2>${own.map(([k, name]) => t`<a href="#${k}" ${new Raw(k === p ? 'aria-current="page"' : '')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg><span>${name}</span>${count[k] ? t`<b class="red">${count[k]}</b>` : ''}</a>`)}` : ''; })}</nav><div class="me"><span>${me.name}</span><button data-act="logout">Thoát</button></div></aside><div class="page">${frame.mock ? t`<div class="mock">Dữ liệu giả lập, chỉ để xem thử giao diện</div>` : ''}<main>${inner}</main></div></div>`.s;
  [...document.querySelectorAll('.card .staff')].forEach((e, i) => { if (left[i]) e.parentNode.scrollLeft = left[i]; });
  fit();
  // Độ rộng đặt bằng mã vì trang cấm style viết thẳng trong HTML.
  for (const e of app.querySelectorAll('[data-w]')) e.style.width = e.dataset.w + '%'; for (const e of app.querySelectorAll('[data-x]')) e.style.left = e.dataset.x + '%';
}

// ---------- Bảng nhân sự ----------
const STATE = { over: 'Vượt mức', warn: 'Sắp vượt', ok: 'Trong mức', idle: 'Chưa chạy', unknown: 'Chưa có số bán' };
const stateText = s => s.linked === false ? 'Chưa nối POS' : ['over', 'warn'].includes(s.level) && !s.sales ? 'Chi mà chưa có đơn' : STATE[s.level];
// Thanh nhỏ dưới tỷ lệ: vạch đứng là trần KPI.
const rate = (s, b) => { const m = b.limits.max, span = m * 2; return t`<td class="rate" data-l="Tổng CP/DS"><b>${pc(s.ratio)}${b.low && s.ratio != null ? '*' : ''}</b><span class="meter"><span class="f-${s.level}" data-w="${Math.min(100, (s.ratio ?? 0) * 100 / span)}"></span><i data-x="50"></i></span></td>`; };
// Ô mục tiêu: mục tiêu tháng chia đều theo ngày. Ngày đi với ngày, tuần với cả tuần, tháng với cả tháng.
const aimName = (b, kind) => kind === 'week' ? 'Mục tiêu tuần' : kind === 'month' ? 'Mục tiêu tháng' : b.from === b.to ? 'Mục tiêu ngày' : `Mục tiêu ${(Date.parse(b.to) - Date.parse(b.from)) / 864e5 + 1} ngày`, aimOf = (g, b, kind) => kind === 'week' ? g.target * weekDays(b) / g.days : kind === 'month' ? g.target : g.part;
function goal(s, b, kind) {
  const g = s.goal, name = aimName(b, kind); if (!g) return t`<td class="goal" data-l="${name}">—</td>`;
  const target = aimOf(g, b, kind), done = s.sales * 100 / target, judged = s.ratio != null, hit = s.ratio <= g.cp;
  return t`<td class="goal" data-l="${name}">${nf(done)}%<small>của ${short(target)}${kind === 'month' && g.short ? ', dễ hụt' : ''}</small><span class="meter"><span class="f-goal" data-w="${Math.min(100, done)}"></span></span><small class="${judged ? hit ? 'yes' : 'no' : ''}">CP/DS ≤ ${pc(g.cp)}${judged ? hit ? ', đạt' : ', chưa đạt' : ''}</small></td>`;
}
// Tuần 1: ngày 1-7, tuần 2: 8-14, tuần 3: 15-21, tuần 4: 22 đến hết tháng.
const lastDay = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate(), weekOf = d => Math.min(4, Math.ceil(+d.slice(8) / 7)), weekSpan = (m, n) => [`${m}-${String(n * 7 - 6).padStart(2, '0')}`, `${m}-${String(n < 4 ? n * 7 : lastDay(m)).padStart(2, '0')}`], weekDays = b => { const [a, z] = weekSpan(b.from.slice(0, 7), weekOf(b.from)); return +z.slice(8) - +a.slice(8) + 1; };
// Dưới nhãn đánh giá: CP/DS vượt bao nhiêu và doanh số còn thiếu so với mục tiêu của đúng kỳ đang xem.
function verdict(s, b, kind) {
  const max = b.limits.max, g = s.goal, lack = g ? aimOf(g, b, kind) - s.sales : null;
  return t`${s.ratio > max ? t`<small class="no">CP/DS vượt ${pc(s.ratio - max)}</small>` : ''}${lack == null ? '' : lack > 0 ? t`<small class="no">DS thiếu ${short(lack)}</small>` : t`<small class="yes">DS đạt mục tiêu</small>`}`;
}
// Các ô số dùng chung cho từng người và dòng Toàn đội.
function cells(s, b = board, kind = 'day') {
  const L = b.limits, sold = s.linked !== false, spare = s.sales ? s.sales * L.max / 100 - s.cost : null;
  // Thứ tự cột theo mẫu báo cáo của đội.
  return t`<td data-l="DATA">${s.dataGap ? '—' : nf(s.data)}</td><td data-l="CPQC">${dong(s.cost)}</td><td class="more" data-l="Giá DATA">${dong(s.price)}</td><td data-l="Đơn">${sold ? nf(s.orders) : '—'}</td><td class="more" data-l="CP đơn">${s.orders ? dong(s.cost / s.orders) : '—'}</td><td data-l="Tổng DS">${sold ? dong(s.sales) : '—'}</td><td class="more" data-l="TLC">${sold ? pc(s.close) : '—'}</td>${rate(s, b)}${goal(s, b, kind)}<td class="mark" data-l="Đánh giá"><span class="pill p-${s.linked === false ? 'none' : s.level}">${stateText(s)}</span>${verdict(s, b, kind)}</td><td class="more" data-l="Doanh số cần thêm">${s.need ? dong(s.need) : '—'}</td><td data-l="CP vượt quá">${s.over_by ? t`<span class="pill p-over">${dong(s.over_by)}</span><small class="no">${s.ratio == null ? 'chưa có đơn' : `vượt ${pc(s.ratio - L.max)}`}</small>` : spare > 0 ? t`<span class="pill p-ok">còn ${dong(spare)}</span>` : '—'}</td>`;
}
const STEP = 20;
// Bảng nhân viên dùng chung cho phần II, III, IV. `more` là phần mở ra dưới tên (chỉ phần II có).
function staffTable(b, kind, row) {
  return t`<div class="scroll"><table class="staff cards"><thead><tr><th>Tên NV</th><th>DATA</th><th>CPQC</th><th>Giá DATA</th><th>Đơn</th><th>CP đơn</th><th>Tổng DS</th><th>TLC</th><th>Tổng CP/DS</th><th>${aimName(b, kind)}</th><th class="mid">Đánh giá</th><th>Doanh số cần thêm</th><th>CP vượt quá</th></tr></thead><tbody>${b.people.map(row ?? (s => t`<tr class="line r-${s.level}"><td><b>${s.name}</b></td>${cells(s, b, kind)}</tr>`))}${b.team ? t`<tr class="total"><td>Toàn đội<small>${b.people.length} người</small></td>${cells(b.team, b, kind)}</tr>` : ''}</tbody></table></div>`;
}
const part = (no, name, note = '') => t`<header><h2><i>${no}</i>${name}</h2><span>${note}</span></header>`, gap = b => b.pos_gap || b.low ? t`<footer>Số chưa đủ: ${b.pos_gap ? `thiếu đơn POSCake ${b.pos_gap} ngày` : 'CPQC có thể cao hơn số đang hiện'}.</footer>` : '';
function periods() {
  if (!week || !month) return ''; const m = month.from.slice(0, 7), cur = weekOf(week.from), upto = b => `${date(b.from)} đến ${date(b.to)}`;
  // Thu gọn sẵn: chỉ hiện một dòng tổng, bấm Xem thêm mới mở bảng.
  const fold = (k, b, kind, body) => { const T = b.team ?? b.people[0], on = shown.has(k), g = T?.goal, aimed = g && aimOf(g, b, kind); return t`${T && !on ? t`<p class="sum">${b.team ? 'Toàn đội' : T.name}: doanh số <b>${dong(T.sales)}</b>${g ? t`, đạt <b>${nf(T.sales * 100 / aimed)}%</b> mục tiêu ${short(aimed)}` : ''}, CPQC <b>${dong(T.cost)}</b>, CP/DS <b class="${T.level === 'over' ? 'no' : ''}">${pc(T.ratio)}</b></p>` : ''}${on ? body : ''}<div class="foldbar"><button class="btn" data-act="fold" data-k="${k}" aria-expanded="${on}">${on ? 'Thu gọn' : 'Xem thêm'}</button></div>`; };
  return t`<section class="card">${part('III', 'KQ Tuần', upto(week))}<div class="weeks"><div class="tabs">${[1, 2, 3, 4].map(n => { const [a, z] = weekSpan(m, n); return t`<button data-act="week" data-n="${n}" aria-pressed="${n === cur}" ${a > today ? 'disabled' : ''}>Tuần ${n}<small>${+a.slice(8)}-${+z.slice(8)}/${+m.slice(5)}</small></button>`; })}</div></div>${fold('week', week, 'week', t`${staffTable(week, 'week')}${gap(week)}`)}</section>
  <section class="card">${part('IV', 'KQ Tháng', `Tháng ${+m.slice(5)}/${m.slice(0, 4)}, ${upto(month)}`)}${fold('month', month, 'month', t`${staffTable(month, 'month')}${gap(month)}`)}</section>`;
}
function camps(s) {
  const all = s.camps.length, shown = Math.min(all, wide.get(s.id) ?? STEP), left = all - shown, off = s.camps.filter(c => c.running === false);
  const f = { nodata: 'Chi mà chưa có DATA', pricey: 'Giá DATA cao' };
  return s.camps.length ? t`<div class="inner scroll"><table class="cards"><thead><tr><th>Camp</th><th>CPQC</th><th>DATA</th><th>Giá DATA</th><th>CTR</th><th>Đơn (POS)</th><th>Doanh số (POS)</th><th>CPQC / doanh số</th></tr></thead><tbody>${s.camps.slice(0, shown).map(c => t`<tr><td><span class="dot ${c.running ? 'on' : ''}" title="${c.running == null ? 'Chưa rõ' : c.running ? 'Đang chạy' : 'Đang tắt'}"></span>${c.name}<small>${c.account}${c.running === false ? ', đang tắt' : ''}</small>${c.flag ? t`<span class="flag">${f[c.flag]}</span>` : ''}</td><td data-l="CPQC">${dong(c.cost)}</td><td data-l="DATA">${c.dataGap ? '—' : nf(c.data)}</td><td data-l="Giá DATA">${dong(c.price)}</td><td data-l="CTR">${pc(c.ctr)}</td><td data-l="Đơn">${s.traced == null ? '—' : nf(c.orders)}</td><td data-l="Doanh số">${s.traced == null ? '—' : dong(c.sales)}</td><td data-l="CPQC/DS">${pc(c.ratio)}</td></tr>`)}</tbody></table></div><div class="more-bar"><span>Đang hiện ${nf(shown)}/${nf(all)} camp${off.length ? `. ${nf(off.length)} camp đang tắt xếp ở cuối, đã chi ${dong(off.reduce((n, c) => n + c.cost, 0))}` : ''}</span>${left ? t`<button class="btn main" data-act="wide" data-id="${s.id}" data-n="${shown + STEP}">Xem thêm ${Math.min(STEP, left)} camp</button>${left > STEP ? t`<button class="btn" data-act="wide" data-id="${s.id}" data-n="${all}">Xem hết ${nf(all)} camp</button>` : ''}` : ''}${shown > STEP ? t`<button class="btn" data-act="wide" data-id="${s.id}" data-n="${STEP}">Thu gọn</button>` : ''}</div><p class="foot">${s.traced == null ? 'Chưa đọc được đơn trên POSCake.' : `${nf(s.traced)} trong ${nf(s.orders)} đơn của ${s.name} có mã quảng cáo khớp với camp của ${s.name}. Đơn còn lại chỉ tính vào tổng của người, nên doanh số từng camp có thể thấp hơn thật.`}</p>` : t`<p>Không có camp nào chi tiền trong khoảng này.</p>`;
}
function advice(s) {
  const g = s.goal, L = board.limits, out = [];
  if (!s.linked) out.push('Vào mục Nhân sự, chọn tên POSCake cho người này để có doanh số.');
  if (s.level === 'over') out.push(s.sales ? `CPQC đang vượt ${dong(s.over_by)} so với trần ${nf(L.max, 1)}%. Giữ nguyên chi thì cần thêm ${dong(s.need)} doanh số để về mức.` : `Đã chi ${dong(s.cost)} mà POS chưa ghi đơn nào. Kiểm tra tên POSCake đã nối ở mục Nhân sự có đúng người không, rồi xem đơn trên POS.`);
  if (g) out.push(`Tháng này ${short(g.sales)}, bằng ${nf(g.percent)}% mục tiêu ${short(g.target)}.${g.forecast != null && g.short ? ` Giữ tốc độ này thì cả tháng được khoảng ${short(g.forecast)}, chưa đạt.` : ''}${g.complete ? '' : ' Tháng còn ngày chưa đọc đủ.'}`);
  if (s.price != null) out.push(`${nf(s.data)} DATA, giá ${dong(s.price)}${s.close != null ? `, tỷ lệ chốt ${pc(s.close)}` : ''}.`); if (s.cancelled) out.push(`${nf(s.cancelled)} đơn tạo đã bị hủy, ${L.cancelled ? 'vẫn đang tính' : 'không tính'} vào doanh số.`); return out.join(' ');
}
const span = () => board.from === board.to ? 'Ngày ' + date(board.from) : `Từ ${date(board.from)} đến ${date(board.to)}`;
function top(title, text) {
  const d = board, mine = me.role === 'staff', ask = 'Notification' in window && Notification.permission === 'default';
  return t`<div class="head"><div><h1>${title}</h1><p>${text}</p></div><span class="stamp">${d.busy ? 'Đang đọc số…' : d.pulled ? 'Đọc lúc ' + new Date(d.pulled).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : 'Chưa đọc lần nào'}${ask ? t`<button class="btn" data-act="bell">Bật báo trên máy</button>` : ''}${mine ? '' : t`<button class="btn" data-act="pull">Đọc lại ngay</button>`}</span></div>
  <div class="when"><div class="tabs">${[['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['week', '7 ngày'], ['month', 'Tháng này']].map(([k, l]) => t`<button data-act="when" data-k="${k}" aria-pressed="${view.key === k}">${l}</button>`)}</div><form data-do="range"><input type="date" name="from" aria-label="Từ ngày" value="${d.from}" max="${today}" required><span>đến</span><input type="date" name="to" aria-label="Đến ngày" value="${d.to}" max="${today}" required><button class="btn">Xem</button></form></div>`;
}
// Chi tiết một người khi bấm vào tên trên dải cảnh báo.
function detail(p) {
  const L = board.limits, g = p.goal, kind = aimName(board, 'day').toLowerCase(), lack = g ? g.part - p.sales : null, left = g ? g.target - g.sales : null, cell = (name, value, note, bad) => t`<div><span>${name}</span><b class="${bad ? 'no' : ''}">${value}</b><small>${note}</small></div>`;
  return t`<div class="detail"><h3>${p.name}</h3><div class="facts">
  ${cell('CP/DS vượt', p.ratio == null ? 'Chưa có đơn' : p.ratio > L.max ? pc(p.ratio - L.max) : 'Chưa vượt', p.ratio == null ? `Mức cho phép ≤ ${pc(L.max)}` : `Đang ${pc(p.ratio)}, cho phép ≤ ${pc(L.max)}`, p.level === 'over')}
  ${cell('CPQC vượt', p.over_by ? dong(p.over_by) : '—', p.sales ? `Đã chi ${dong(p.cost)}, cho phép ${dong(p.sales * L.max / 100)}` : `Đã chi ${dong(p.cost)}`, p.over_by > 0)}
  ${cell(`Doanh số cần thêm để về ${pc(L.max)}`, p.need ? dong(p.need) : '—', 'Nếu giữ nguyên mức chi hiện tại', p.need > 0)}
  ${g ? cell(`Thiếu so với ${kind}`, lack > 0 ? dong(lack) : 'Đã đạt', `Đạt ${dong(p.sales)} trên ${dong(g.part)}`, lack > 0) : cell('Mục tiêu', '—', 'Chưa nối tên POSCake')}
  ${g ? cell('Thiếu so với mục tiêu tháng', left > 0 ? dong(left) : 'Đã đạt', `Đạt ${short(g.sales)} trên ${short(g.target)}`, left > 0) : ''}
  </div><button class="btn" data-act="gocamp" data-id="${p.id}">Xem camp của ${p.name}</button></div>`;
}
// Danh sách camp cần xem của cả đội: đang chạy trước, chi nhiều trước, lọc được theo người.
function lookList(list) {
  const who = Map.groupBy(list, c => c.who), pickd = who.has(look.who) ? look.who : null, l = (pickd ? who.get(pickd) : list).toSorted((a, b) => (b.running === true) - (a.running === true) || b.cost - a.cost), n = Math.min(l.length, look.n), L = board.limits;
  const head = t`<section class="card looks"><header><h2>Camp cần xem</h2><span>Camp đã chi từ ${dong(L.camp_min)} mà chưa có DATA, hoặc giá DATA cao hơn 1,5 lần mức trung bình của người chạy</span></header>`;
  if (!list.length) return t`${head}<p class="sum">${span()} không có camp nào chạm mức này.${me.role === 'owner' ? t` Muốn soi kỹ hơn thì hạ mức chi ở <a href="#kpi">trang KPI</a>.` : ''}</p><div class="foldbar"><button class="btn" data-act="look">Đóng</button></div></section>`;
  return t`${head}
  <div class="who">${[[null, 'Tất cả', list.length], ...[...who].map(([id, x]) => [id, x[0].owner, x.length])].map(([id, name, k]) => t`<button data-act="lookwho" data-id="${id ?? ''}" aria-pressed="${id === pickd}">${name} <b>${nf(k)}</b></button>`)}</div>
  <div class="scroll"><table class="cards wrong"><thead><tr><th class="l">Camp</th><th class="l">Nhân viên</th><th class="l">Lý do</th><th>CPQC</th><th>DATA</th><th>Giá DATA</th><th>Đơn (POS)</th><th>Doanh số (POS)</th></tr></thead><tbody>${l.slice(0, n).map(c => t`<tr><td class="l"><span class="dot ${c.running ? 'on' : ''}"></span><b>${c.name}</b><small>${c.account}, ${c.running == null ? 'chưa rõ trạng thái' : c.running ? 'đang chạy' : 'đang tắt'}</small></td><td class="l" data-l="Nhân viên">${c.owner}</td><td class="l why" data-l="Lý do">${c.flag === 'nodata' ? 'Chi mà chưa có DATA' : t`Giá DATA cao gấp ${nf(c.price / c.avg, 1)} lần<small>Trung bình của ${c.owner}: ${dong(c.avg)}</small>`}</td><td data-l="CPQC">${dong(c.cost)}</td><td data-l="DATA">${nf(c.data)}</td><td data-l="Giá DATA">${dong(c.price)}</td><td data-l="Đơn (POS)">${nf(c.orders)}</td><td data-l="Doanh số (POS)">${dong(c.sales)}</td></tr>`)}</tbody></table></div>
  <footer><div class="more-bar"><span>Đang hiện ${nf(n)}/${nf(l.length)} camp, tổng đã chi ${dong(l.reduce((x, c) => x + c.cost, 0))}. ${nf(l.filter(c => c.running).length)} camp đang chạy.</span>${n < l.length ? t`<button class="btn main" data-act="lookmore" data-n="${n + STEP}">Xem thêm ${Math.min(STEP, l.length - n)} camp</button>${l.length - n > STEP ? t`<button class="btn" data-act="lookmore" data-n="${l.length}">Xem hết ${nf(l.length)} camp</button>` : ''}` : ''}<button class="btn" data-act="look">Đóng</button></div></footer></section>`;
}
const accountsOf = l => new Set(l.map(c => c.account_id)).size;
function misnamed() {
  const l = board.loose, top3 = l.slice(0, 3);
  return t`<div class="alarm warn"><b>${l.length} camp đặt tên sai từ khóa</b><span>ở ${accountsOf(l)} tài khoản quảng cáo, đã chi ${dong(board.loose_cost)} chưa tính cho ai</span><ul>${top3.map(c => t`<li><b>${c.name}</b> ở tài khoản ${c.account}</li>`)}</ul><a href="#camp">${l.length > 3 ? `Xem đủ ${l.length} camp` : 'Xem chi tiết và xử lý'}</a></div>`;
}
const FAULT = { many: w => `Trùng từ khóa của ${w.who.join(' và ')} (${w.keys.join(', ')})`, left: w => `Từ khóa “${w.keys.join(', ')}” của ${w.who.join(', ')}, người đã nghỉ`, near: w => `Gần đúng từ khóa “${w.keys.join(', ')}” của ${w.who.join(', ')}, nhưng viết dính hoặc sai dấu cách`, none: () => 'Không có từ khóa nào đã khai báo' };
function drawBoard() {
  const d = board, L = d.limits, over = d.people.filter(p => p.level === 'over'), warn = d.people.filter(p => p.level === 'warn'), mine = me.role === 'staff', T = d.team ?? d.people[0], star = d.low ? '*' : '';
  const title = mine ? (over.length ? 'Bạn đang vượt mức CPQC' : warn.length ? 'Bạn sắp vượt mức CPQC' : 'CPQC của bạn trong mức') : over.length ? `${over.length} người vượt mức CPQC` : warn.length ? `${warn.length} người sắp vượt mức` : d.people.some(p => p.level === 'ok') ? 'Không ai vượt mức CPQC' : 'Chưa có đủ số để đánh giá';
  const hot = [...(over.length ? over : warn)].sort((a, b) => (b.ratio ?? 1e9) - (a.ratio ?? 1e9)), tone = over.length ? '' : warn.length ? 'warn' : d.people.some(p => p.level === 'ok') ? 'ok' : 'warn', off = d.people.filter(p => !p.linked && p.cost), camps_ = d.people.flatMap(p => p.camps), flagged = d.people.flatMap(p => p.camps.filter(c => c.flag).map(c => ({ ...c, who: p.id, owner: p.name, avg: p.price })));
  const kpi = (name, value, note, bad) => t`<div class="${bad ? 'bad' : ''}"><span>${name}</span><b>${value}</b><small>${note}</small></div>`;
  frame(t`${top('Bảng nhân sự', `${span()}. CP/DS ≤ ${nf(L.max, 1)}%, báo sớm từ ${nf(L.warn, 1)}%. Ngày chọn ở đây áp dụng cho phần I và II.`)}
  ${d.people.length ? t`<div class="alarm ${tone}" role="status"><b>${title}</b>${hot.length ? t`<div class="who">${hot.map(p => t`<button data-act="alert" data-id="${p.id}" aria-expanded="${alert === p.id}">${p.name} ${p.ratio == null ? 'chưa có đơn' : pc(p.ratio)}</button>`)}</div>` : ''}${hot.some(p => p.id === alert) ? detail(hot.find(p => p.id === alert)) : ''}</div>` : ''}
  ${d.loose.length ? misnamed() : ''}
  ${d.notes.length ? t`<div class="notes"><b>${d.low || d.pos_gap ? 'Số chưa đủ.' : 'Lưu ý'}</b>${d.low ? ' CPQC thật có thể cao hơn số đang hiện.' : ''}<ul>${d.notes.slice(0, 8).map(n => t`<li>${n}</li>`)}${d.notes.length > 8 ? t`<li>Và ${d.notes.length - 8} mục khác.</li>` : ''}</ul></div>` : ''}
  ${T ? t`<section class="base">${part('I', 'KQ Cơ Sở', span())}<div class="kpis">${kpi('Doanh số', dong(T.sales), `${nf(T.orders)} đơn tạo, ${nf(T.sales / L.thb)} ฿`)}${kpi('CPQC sau phí', dong(T.cost) + star, 'Đã gồm phụ phí')}${kpi('CP/DS', pc(T.ratio) + star, `CP/DS ≤ ${nf(L.max, 1)}%${T.ratio > L.max ? `, vượt ${pc(T.ratio - L.max)}` : ''}`, T.level === 'over')}${kpi('Giá DATA', dong(T.price), 'CPQC / DATA')}${kpi('Chi phí / đơn', T.orders ? dong(T.cost / T.orders) + star : '—', 'CPQC / đơn tạo')}${kpi('Tỷ lệ chốt', pc(T.close), 'Đơn / DATA')}</div>${d.team && d.people.length ? t`<div class="chips"><span class="${over.length ? 'bad' : ''}"><b>${over.length}</b>nhân viên vượt mức</span><span><b>${warn.length}</b>nhân viên sắp vượt</span><span><b>${nf(camps_.filter(c => c.cost).length)}</b>camp có chi tiêu</span>${t`<button class="${flagged.length ? 'bad' : ''}" data-act="look" aria-expanded="${look.on}"><b>${nf(flagged.length)}</b>camp cần xem<i>${look.on ? 'Đóng' : 'Xem'}</i></button>`}<span class="${d.loose.length ? 'bad' : ''}"><b>${d.loose.length}</b>${d.loose.length ? t`<a href="#camp">camp chưa rõ của ai</a>, đã chi ${dong(d.loose_cost)}` : 'camp chưa rõ của ai'}</span></div>${look.on ? lookList(flagged) : ''}` : ''}</section>` : ''}
  ${d.people.length ? t`<section class="card">${part('II', 'KQ Nhân Viên', t`${span()}. Bấm vào một người để xem camp<span id="more-cols" hidden>, kéo ngang để xem đủ cột</span>${d.low ? '. Dấu * là số tạm tính' : ''}`)}${staffTable(d, 'day', s => t`<tr class="man r-${s.level} ${opened.has(s.id) ? 'on' : ''}" data-act="open" data-id="${s.id}"><td><button class="name" aria-expanded="${opened.has(s.id)}">${s.name}</button></td>${cells(s)}</tr>${opened.has(s.id) ? t`<tr class="open"><td colspan="13"><div class="fit"><p class="why">${advice(s)}</p>${camps(s)}</div></td></tr>` : ''}`)}
  <footer>${off.length && !mine ? t`<p>${off.map(p => p.name).join(', ')} chưa nối POSCake: chi phí đã cộng vào Toàn đội nhưng chưa có doanh số, nên CP/DS của đội đang cao hơn thật.</p>` : ''}<p>Doanh số là đơn tạo trong ngày trên POSCake có gắn marketer, sau giảm giá, ${L.cancelled ? 'gồm cả đơn đã hủy' : 'không tính đơn đã hủy'}, 1 baht = ${nf(L.thb, 1)}đ. Vượt mức khi CP/DS quá ${nf(L.max, 1)}%, hoặc chi từ ${dong(L.min_cost)} mà chưa có đơn (trước 12 giờ trưa chỉ báo sớm vì đơn thường về sau).</p></footer></section>` : t`<div class="notes">Chưa có nhân sự nào. ${me.role === 'owner' ? t`<a href="#nhansu">Vào mục Nhân sự để thêm</a>.` : ''}</div>`}
  ${d.people.length ? periods() : ''}`);
  document.title = (over.length ? `(${over.length}) ` : '') + 'BBG Nhân sự';
}
function drawLoose() {
  const d = board, own = me.role === 'owner';
  frame(t`${top('Camp chưa rõ của ai', `${span()}. Camp có tên không khớp từ khóa của người nào nên chưa tính được cho ai.`)}
  ${d.loose.length ? t`<div class="alarm warn" role="status"><b>${d.loose.length} camp đặt tên sai từ khóa</b><span>ở ${accountsOf(d.loose)} tài khoản quảng cáo, đã chi ${dong(d.loose_cost)}. CPQC của người chạy đang thấp hơn thật.</span></div>
  <form data-do="owner"><section class="card"><header><h2>Camp cần sửa tên</h2><span>Sửa tên trên Trình quản lý quảng cáo${own ? ', hoặc tích camp rồi giao cho đúng người' : ''}</span></header><div class="scroll"><table class="cards wrong"><thead><tr>${own ? t`<th></th>` : ''}<th class="l">Tên camp đang sai</th><th class="l">Tài khoản quảng cáo</th><th class="l">Lỗi</th><th>CPQC</th><th>DATA</th></tr></thead><tbody>${d.loose.map(c => t`<tr>${own ? t`<td class="tickbox"><input type="checkbox" name="camp" value="${c.id}" aria-label="Chọn ${c.name}"></td>` : ''}<td class="l"><span class="dot ${c.running ? 'on' : ''}"></span><b>${c.name}</b><small>${c.running == null ? 'Chưa rõ trạng thái' : c.running ? 'Đang chạy' : 'Đang tắt'}</small></td><td class="l" data-l="Tài khoản quảng cáo">${c.account}<small>ID ${c.account_id}</small></td><td class="l why" data-l="Lỗi">${FAULT[c.why.type](c.why)}</td><td data-l="CPQC">${dong(c.cost)}</td><td data-l="DATA">${c.dataGap ? '—' : nf(c.data)}</td></tr>`)}</tbody></table></div><footer>${me.role === 'owner' ? t`<div class="fields"><label>Giao cho<select name="staff" required><option value="">Chọn…</option>${d.people.map(p => t`<option value="${p.id}">${p.name}</option>`)}<option value="0">Không thuộc đội</option></select></label><label>Tính từ<select name="days"><option value="1">Tất cả các ngày</option><option value="0">Từ hôm nay</option></select></label><button class="btn main">Giao camp</button></div>` : ''}</footer></section></form>` : t`<div class="alarm ok" role="status"><b>Mọi camp đều đặt tên đúng từ khóa hoặc đã được giao người</b></div>`}
  <section class="card"><header><h2>Từ khóa đã khai báo</h2><span>Tên camp phải có một trong các từ này, đứng riêng thành từ</span></header><div class="scroll"><table class="words"><thead><tr><th>Tên NV</th><th class="l">Từ khóa</th></tr></thead><tbody>${d.words.map(w => t`<tr><td><b>${w.name}</b></td><td class="l">${w.keywords || t`<span class="err">Chưa khai báo từ khóa</span>`}</td></tr>`)}</tbody></table></div>${own ? t`<footer><a href="#nhansu">Sửa từ khóa ở mục Nhân sự</a></footer>` : ''}</section>`);
}
// ---------- Mục tiêu ----------
const shift = (m, n) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7), tidy = v => v == null ? '' : String(+v.toFixed(3));
function drawAim() {
  const a = aim, now = a.today.slice(0, 7), dis = a.can ? '' : 'disabled';
  frame(t`<section class="set"><h1>Mục tiêu tháng ${+a.month.slice(5)}/${a.month.slice(0, 4)}</h1><p>${a.can ? `Điền doanh số và CP/DS muốn đạt trong tháng, rồi bấm Lưu. Ô để trống thì lấy KPI chung: ${short(a.kpi.sales)} và ${pc(a.kpi.ratio)}.` : 'Chỉ tài khoản chủ sửa được mục tiêu, bạn đang ở chế độ xem.'} Bảng nhân sự lấy số từ đây; mục tiêu ngày và tuần tự chia đều từ mục tiêu tháng.</p>
  <div class="tabs aims">${[-1, 0, 1].map(n => { const m = shift(now, n); return t`<button data-act="aim" data-m="${m}" aria-pressed="${m === a.month}">Tháng ${+m.slice(5)}${n === 0 ? ' (này)' : ''}</button>`; })}</div>
  ${a.rows.length ? t`<form data-do="aim"><div class="scroll"><table class="aim"><thead><tr><th>Tên NV</th><th class="l">Doanh số (triệu đồng)</th><th class="l">CP/DS tối đa (%)</th><th class="l">Sửa gần nhất</th></tr></thead><tbody>${a.rows.map(r => t`<tr data-id="${r.id}"><td><b>${r.name}</b></td><td class="l"><input name="s" type="number" step="any" min="1" max="100000" inputmode="decimal" value="${r.sales == null ? '' : tidy(r.sales / 1e6)}" placeholder="${tidy(a.kpi.sales / 1e6)}" aria-label="Mục tiêu doanh số của ${r.name}, triệu đồng" ${dis}></td><td class="l"><input name="c" type="number" step="any" min="1" max="100" inputmode="decimal" value="${tidy(r.ratio)}" placeholder="${tidy(a.kpi.ratio)}" aria-label="Mục tiêu CP/DS của ${r.name}, phần trăm" ${dis}></td><td class="l"><small>${r.at ? `${r.by}, ${new Date(r.at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Chưa điền, đang lấy KPI chung'}</small></td></tr>`)}</tbody>${a.rows.length > 1 ? t`<tfoot><tr class="total"><td>Toàn đội</td><td class="l" id="aim-s"></td><td class="l" id="aim-c"></td><td></td></tr></tfoot>` : ''}</table></div>${a.can ? t`<div class="fields"><button class="btn main">Lưu mục tiêu</button></div>` : ''}</form>` : t`<p>Chưa có nhân sự đang làm.</p>`}</section>`); sumAim();
}
const aimRows = () => [...document.querySelectorAll('.aim tbody tr')].map(r => { const [s, c] = ['s', 'c'].map(n => { const v = $(`[name=${n}]`, r).value; return v === '' ? null : +v; }); return { id: +r.dataset.id, sales: s == null ? null : Math.round(s * 1e6), ratio: c }; });
// Tổng nhảy ngay khi gõ. CP/DS cả đội tính theo tỷ trọng doanh số, không phải trung bình cộng.
function sumAim() { if (!$('#aim-s')) return; const l = aimRows().map(r => [r.sales ?? aim.kpi.sales, r.ratio ?? aim.kpi.ratio]), n = l.reduce((x, r) => x + r[0], 0); $('#aim-s').textContent = short(n); $('#aim-c').textContent = pc(n ? l.reduce((x, r) => x + r[0] * r[1], 0) / n : null); }
document.addEventListener('input', ev => { if (ev.target.closest('.aim')) sumAim(); });
// ---------- Xem trên điện thoại ----------
const code = q => { const n = q.length; return new Raw(`<svg class="qr" viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="Mã QR để mở trên điện thoại" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path fill="#000" d="${q.map((r, y) => [...r].map((c, x) => c === '1' ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')}"/></svg>`); };
let phoneTimer;
async function showPhone(n = seq, state) {
  clearTimeout(phoneTimer); const p = state ?? await api('/api/phone'); if (n !== seq || page() !== 'dienthoai') return;
  const link = u => t`<div class="scan">${code(u.qr)}<div><b>Mở camera điện thoại, quét mã này</b><p>hoặc gõ vào trình duyệt trên điện thoại:</p><p class="url">${u.url}</p><button class="btn" data-act="copy" data-url="${u.url}">Chép đường dẫn</button></div></div>`, sw = (k, on) => t`<button class="btn ${on ? 'danger' : 'main'}" data-act="phone" data-k="${k}" data-on="${on ? '' : 1}">${on ? 'Tắt' : 'Bật'}</button>`, W = p.wifi, O = p.online;
  frame(t`<section class="set"><h1>Xem trên điện thoại</h1><p>Điện thoại chỉ là màn hình xem: máy tính này phải bật và cửa sổ đen phải mở. Trên điện thoại vẫn phải đăng nhập.</p></section>
  <section class="set"><div class="swap"><div><h2>Cùng Wi-Fi</h2><p>Điện thoại và máy tính nối chung một mạng Wi-Fi. Nhanh, không cần cài thêm gì.</p></div>${sw('wifi', W.on)}</div>${W.error ? t`<p class="err">${W.error}</p>` : ''}${W.on && W.urls.length ? t`${W.urls.map(link)}<p class="foot">Lần đầu bật, Windows có thể hỏi về tường lửa cho Node.js: tích “Private networks” rồi bấm Allow access. Quét mà không vào được thì kiểm tra hai máy có chung Wi-Fi không. Chỉ bật ở Wi-Fi nhà hoặc công ty.</p>` : ''}</section>
  <section class="set"><div class="swap"><div><h2>Ở bất cứ đâu</h2><p>Xem bằng 4G hoặc Wi-Fi khác, qua đường dẫn https tạm thời của Cloudflare. Mỗi lần bật là một đường dẫn mới.</p></div>${sw('online', O.on)}</div>${O.error === 'missing' ? t`<div class="notes"><b>Cần cài công cụ một lần</b><p>Mở thư mục BBG Nhân sự, bấm đúp <b>CAI-XEM-TU-XA.bat</b>. Cài xong quay lại đây bấm Bật.</p></div>` : O.error ? t`<p class="err">${O.error}</p>` : ''}${O.on && !O.url ? t`<p role="status">Đang lấy đường dẫn, chờ khoảng 10 giây…</p>` : ''}${O.url ? t`${link(O.url)}<p class="foot">Ai có đường dẫn cũng thấy trang đăng nhập, nên đừng đăng công khai và hãy dùng mật khẩu khó đoán. Không dùng nữa thì bấm Tắt.</p>` : ''}</section>
  <section class="set"><h2>Cho nhân viên xem</h2><p>${p.viewers.length ? `Đã có tài khoản xem: ${p.viewers.join(', ')}.` : 'Chưa có tài khoản nào cho nhân viên.'} Đừng đưa tài khoản chủ cho người khác: tạo cho mỗi người một tài khoản, họ chỉ thấy số của mình.</p><p><a href="#nguoixem">Tạo tài khoản ở mục Người được xem</a></p></section>`);
  if (O.on && !O.url) phoneTimer = setTimeout(() => showPhone(n).catch(() => {}), 2000);
}
const BOARD = new Set(['bang', 'camp']), draw = () => page() === 'camp' ? drawLoose() : drawBoard();
// Báo trên máy khi có người MỚI vượt mức hôm nay so với lần xem trước.
function ring() { if (view.key !== 'today') return; const now = new Map(board.people.filter(p => p.level === 'over').map(p => [p.id, p])); if (alarmed && 'Notification' in window && Notification.permission === 'granted') { const fresh = [...now].filter(([id]) => !alarmed.has(id)).map(x => x[1]); if (fresh.length) new Notification('BBG: vượt mức CPQC', { body: fresh.map(p => `${p.name}: ${p.ratio == null ? 'chi mà chưa có đơn' : pc(p.ratio)}`).join('\n'), icon: '/icon.svg' }); } alarmed = new Set(now.keys()); }
function dates() { const m = today.slice(0, 8) + '01'; return { today: [today, today], yesterday: [move(today, -1), move(today, -1)], week: [move(today, -7), move(today, -1)], month: [m, today] }[view.key] ?? [view.from, view.to]; }

// ---------- Cài đặt ----------
function drawConf() {
  const at = k => new Raw(k === page() ? '' : 'hidden'), c = conf, L = c.limits, pick = (list, cur, none) => t`<option value="">${none}</option>${list.map(p => t`<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${p.name}</option>`)}`;
  const whole = c.pos?.store?.id === 'all', posList = c.pos_people.map(p => ({ id: p.id, name: c.crew_error ? p.name : `${p.name} (${p.orders ? nf(p.orders) + ' đơn' : 'chưa có đơn'}${p.same > 1 ? `, gộp ${p.same} tài khoản trùng tên` : ''})` })), form = (id, act) => t`<form id="${id}" data-do="${act}"></form>`;
  frame(t`<section class="set" ${at('token')}><h1>Token Meta</h1><p>Chỉ cần quyền ads_read. Token được mã hóa trên máy này và không hiện lại.</p>
  ${c.tokens.map(k => t`<div class="fields"><label class="wide">${k.label}<span>${k.error ? t`<span class="err">${k.error}</span>` : 'Đã lưu'}</span></label><button class="btn" data-act="find" data-id="${k.id}">Tìm tài khoản để thêm</button><button class="btn danger" data-act="droptoken" data-id="${k.id}">Xóa</button></div>`)}<div id="found"></div>
  <form class="fields" data-do="token"><label>Tên gợi nhớ<input name="label" required maxlength="80" value="BBG"></label><label class="wide">Token<input name="token" type="password" autocomplete="off" required></label><label>Lưu vào<select name="id"><option value="">Token mới</option>${c.tokens.map(k => t`<option value="${k.id}">Thay “${k.label}”</option>`)}</select></label><button class="btn main">Kiểm tra và lưu token</button></form></section>
  <section class="set" ${at('taikhoan')}><h1>Tài khoản quảng cáo</h1><p>${c.accounts.length ? 'Phụ phí áp dụng cho mọi ngày. Bỏ tích “Tính” thì chi phí tài khoản đó không vào bảng.' : 'Chưa có. Bấm “Tìm tài khoản để thêm” ở mục Token Meta.'}</p>${c.accounts.length ? t`${c.accounts.map(a => form('a' + a.id, 'account'))}<div class="scroll"><table><thead><tr><th>Tên</th><th class="l">ID</th><th>Phụ phí %</th><th>Tính</th><th></th></tr></thead><tbody>${c.accounts.map(a => t`<tr><td><input type="hidden" name="id" value="${a.id}" form="a${a.id}"><input name="name" value="${a.name}" form="a${a.id}" required aria-label="Tên tài khoản"></td><td class="l">${a.id}<small>${a.currency ?? ''}</small></td><td><input name="fee" type="number" step="0.01" min="0" max="100" value="${a.fee}" form="a${a.id}" required aria-label="Phụ phí của ${a.name}"></td><td><input type="checkbox" name="active" ${a.active ? 'checked' : ''} form="a${a.id}" aria-label="Tính ${a.name}"></td><td><button class="btn" form="a${a.id}">Lưu</button></td></tr>`)}</tbody></table></div>` : ''}</section>
  <section class="set" ${at('pos')}><h1>POSCake</h1><p>${c.pos ? t`Shop ${c.pos.shop}. Kho đang tính: <b>${c.pos.store?.name ?? 'chưa chọn'}</b>.` : 'Chưa kết nối. BBG tự chọn kho tên BIG BOOM.'}</p>${c.pos ? t`<button class="btn" data-act="stores">Đổi kho</button><div id="stores"></div>` : ''}<form class="fields" data-do="pos"><label>Shop ID<input name="shop" inputmode="numeric" required value="${c.pos?.shop ?? ''}"></label><label class="wide">API key chỉ đọc<input name="key" type="password" autocomplete="off" required></label><button class="btn main">Kiểm tra và lưu key</button></form></section>
  <section class="set" ${at('nhansu')}><h1>Nhân sự</h1><p>Từ khóa là chữ có trong tên camp để BBG biết camp của ai, ví dụ “tuan anh, ta”. Nhiều từ khóa cách nhau bằng dấu phẩy.</p>${c.pos ? t`<p>Danh sách POSCake chỉ gồm tên có chữ BBG.${whole ? '' : ' Số trong ngoặc là đơn tạo tại kho có gắn người đó, từ đầu tháng; tài khoản trùng tên được gộp làm một.'}</p>` : ''}${c.crew_error ? t`<p class="err">Chưa đọc được đơn của kho: ${c.crew_error}</p>` : ''}${c.pos_others.length ? t`<div class="notes"><b>Có đơn ở kho nhưng tên POSCake chưa có chữ BBG</b><p>${c.pos_others.slice(0, 15).map(p => `${p.name} (${nf(p.orders)} đơn)`).join(', ')}${c.pos_others.length > 15 ? ` và ${c.pos_others.length - 15} người khác` : ''}. Nếu là người của đội, thêm chữ BBG vào tên trên POSCake rồi mở lại trang này sau một phút.</p></div>` : ''}${[...c.staff, { id: 'moi', active: 1 }].map(s => form('s' + s.id, 'staff'))}<div class="scroll"><table><thead><tr><th>Tên</th><th class="l">Thứ tự</th><th class="l">Tên trên POSCake</th><th class="l">Từ khóa camp</th><th>Đang làm</th><th></th></tr></thead><tbody>${[...c.staff, { id: 'moi', active: 1 }].map(s => { const f = 's' + s.id, fresh = s.id === 'moi'; return t`<tr><td>${fresh ? '' : t`<input type="hidden" name="id" value="${s.id}" form="${f}">`}<input name="name" value="${s.name ?? ''}" placeholder="${fresh ? 'Thêm người mới' : ''}" form="${f}" required maxlength="60" aria-label="Tên nhân sự"></td><td class="ord"><input name="ord" type="number" min="1" max="999" value="${s.ord ?? ''}" form="${f}" aria-label="Thứ tự hiển thị"></td><td><select name="pos_id" form="${f}" aria-label="Tên trên POSCake">${pick(posList, s.pos_id, 'Chưa nối')}${s.pos_id && !posList.some(p => p.id === s.pos_id) ? t`<option value="${s.pos_id}" selected>Không còn trên POS</option>` : ''}</select></td><td><input name="keywords" value="${s.keywords ?? ''}" form="${f}" maxlength="500" aria-label="Từ khóa camp"></td><td><input type="checkbox" name="active" ${s.active ? 'checked' : ''} ${fresh ? 'disabled' : ''} form="${f}" aria-label="Đang làm"></td><td><button class="btn ${fresh ? 'main' : ''}" form="${f}">${fresh ? 'Thêm' : 'Lưu'}</button></td></tr>`; })}</tbody></table></div></section>
  <section class="set" ${at('kpi')}><h1>KPI</h1><p>Mức để BBG tô đỏ, tô vàng và tính tiến độ tháng của từng người. Người chưa điền ở trang Mục tiêu thì lấy KPI doanh số và trần CPQC ở đây làm mục tiêu.</p><form class="fields kpi" data-do="limits"><label>Trần CPQC %, vượt là đỏ<input name="max" type="number" step="0.1" value="${L.max}" required></label><label>Sắp vượt từ %, báo vàng<input name="warn" type="number" step="0.1" value="${L.warn}" required></label><label>KPI doanh số tháng mỗi người (triệu)<input name="goal" type="number" step="0.1" value="${L.goal / 1e6}" required></label><label>Báo người chưa có đơn khi đã chi từ (đồng)<input name="min_cost" type="number" value="${L.min_cost}" required></label><label>Camp cần xem khi đã chi từ (đồng)<input name="camp_min" type="number" min="0" value="${L.camp_min}" required></label><label>1 baht = đồng<input name="thb" type="number" step="0.1" value="${L.thb}" required></label><label>1 đô = đồng<input name="usd" type="number" value="${L.usd}" required></label><label class="tick"><input name="cancelled" type="checkbox" ${L.cancelled ? 'checked' : ''}><span>Tính cả đơn đã hủy vào doanh số</span></label><button class="btn main">Lưu KPI</button></form></section>
  <section class="set" ${at('nguoixem')}><h1>Người được xem</h1><p>“Chỉ số của mình” dành cho nhân viên: họ không thấy số của người khác.</p>${c.users.map(u => t`<div class="fields"><label class="wide">${u.name}<span>${u.role === 'owner' ? 'Chủ, toàn quyền' : u.role === 'all' ? 'Xem cả đội' : 'Chỉ số của ' + (c.staff.find(s => s.id === u.staff_id)?.name ?? '?')}</span></label>${u.role === 'owner' ? '' : t`<button class="btn danger" data-act="dropuser" data-id="${u.id}">Xóa</button>`}</div>`)}<form class="fields" data-do="user"><label>Tên đăng nhập<input name="name" required maxlength="40" autocomplete="off"></label><label>Mật khẩu (từ 10 ký tự)<input name="password" type="password" minlength="10" required autocomplete="new-password"></label><label>Được xem<select name="who" required><option value="all">Cả đội</option>${c.staff.map(s => t`<option value="${s.id}">Chỉ số của ${s.name}</option>`)}</select></label><button class="btn main">Thêm người xem</button></form></section>`);
}

const drawPass = () => frame(t`<section class="set"><h1>Đổi mật khẩu</h1><form class="fields" data-do="password"><label>Mật khẩu hiện tại của bạn<input name="old" type="password" required autocomplete="current-password"></label><label>Mật khẩu mới<input name="next" type="password" minlength="10" required autocomplete="new-password"></label><button class="btn">Đổi mật khẩu</button></form></section>`);

// Hiển thị số liệu gọi trực tiếp từ POSCake API; dòng đơn chỉ xử lý trong bộ nhớ của Backend.
function drawPosLive(data) {
  const baht = v => v == null ? '—' : nf(v, 2) + ' ฿';
  const stamp = data.fetched_at ? new Date(data.fetched_at).toLocaleString('vi-VN') : '—';
  frame(t`<section class="set">
    <div class="head"><div><h1>POSCake trực tiếp</h1><p>Đọc dữ liệu trực tiếp từ API POSCake. Kho: <b>${data.store ?? 'Chưa chọn'}</b>.</p></div><span class="stamp">Cập nhật ${stamp} <button class="btn" data-act="posrefresh">Đọc lại ngay</button></span></div>
    <form class="fields" data-do="poslive">
      <label>Từ ngày<input type="date" name="from" value="${data.from}" max="${today}" required></label>
      <label>Đến ngày<input type="date" name="to" value="${data.to}" max="${today}" required></label>
      <button class="btn main">Lấy dữ liệu API</button>
    </form>
    ${!data.configured ? t`<div class="notes"><b>Chưa kết nối POSCake.</b><p>Anh vào <a href="#pos">Cài đặt POSCake</a>, nhập Shop ID và API Key có quyền đọc, rồi quay lại trang này.</p></div>` : t`
      <div class="kpis">
        <div><span>ĐƠN HỢP LỆ</span><b>${nf(data.totals.valid_orders)}</b><small>Đơn được tính doanh số</small></div>
        <div><span>DOANH SỐ POSCAKE</span><b>${baht(data.totals.sales_thb)}</b><small>Tiền baht trước quy đổi</small></div>
        <div><span>ĐƠN HỦY</span><b>${nf(data.totals.cancelled)}</b><small>Tách riêng, không cộng doanh số</small></div>
        <div><span>ĐƠN CẦN KIỂM TRA</span><b>${nf(data.totals.no_store + data.totals.other_currency)}</b><small>Chưa chọn kho hoặc ngoại tệ</small></div>
      </div>
      <div class="scroll"><table class="cards pos-live-table">
        <thead><tr><th>NGƯỜI BÁN / MARKETER</th><th>TỔNG ĐƠN</th><th>ĐƠN HỢP LỆ</th><th>DOANH SỐ</th><th>ĐƠN HỦY</th><th>CHƯA CHỌN KHO</th><th>NGOẠI TỆ</th></tr></thead>
        <tbody>${data.rows.length ? data.rows.map(r => t`<tr><td><b>${r.name}</b><small>${r.id}</small></td><td data-l="Tổng đơn">${nf(r.orders)}</td><td data-l="Đơn hợp lệ">${nf(r.valid_orders)}</td><td data-l="Doanh số">${baht(r.sales_thb)}</td><td data-l="Đơn hủy">${nf(r.cancelled)}</td><td data-l="Chưa chọn kho">${nf(r.no_store)}</td><td data-l="Ngoại tệ">${nf(r.other_currency)}</td></tr>`) : t`<tr><td colspan="7">Không có đơn hàng phù hợp trong khoảng ngày này.</td></tr>`}</tbody>
      </table></div>
      <p class="foot">Dữ liệu được gọi mới từ POSCake mỗi lần mở hoặc bấm tải lại. BBG chỉ tổng hợp theo người bán; không đưa tên, số điện thoại hoặc địa chỉ khách hàng lên màn hình này.</p>
    `}
  </section>`);
}

async function show() {
  if (!me) return; const n = ++seq;
  try {
    if (page() === 'poslive') {
      const from = liveRange.from || today, to = liveRange.to || today;
      const data = await api(`/api/pos-live?from=${from}&to=${to}`);
      if (n === seq) drawPosLive(data);
    } else if (page() === 'matkhau') drawPass(); else if (page() === 'dienthoai') await showPhone(n); else if (page() === 'muctieu') { const a = await api('/api/targets' + (aimMonth ? '?month=' + aimMonth : '')); if (n === seq) { aim = a; drawAim(); } } else if (!BOARD.has(page())) { const c = await api('/api/setup-data'); if (n === seq) { conf = c; drawConf(); } }
    else { const [from, to] = dates(), m = to.slice(0, 7), end = z => z < today ? z : today, w = weekSpan(m, weekNo && weekSpan(m, weekNo)[0] <= today ? weekNo : weekOf(to)), get = (a, z, x = '') => api(`/api/board?from=${a}&to=${z}${x}`), full = page() === 'bang';
      const [b, wk, mo] = await Promise.all([get(from, to), full && get(w[0], end(w[1]), '&brief=1'), full && get(m + '-01', end(`${m}-${lastDay(m)}`), '&brief=1')]); if (n === seq) { board = b; if (full) { week = wk; month = mo; } draw(); ring(); } }
  } catch (e) { if (n === seq && me) say(e.message, true); }
}
function frontendOnly() {
  app.innerHTML = t`<div class="shell">
    <aside class="side on">
      <div class="brand"><img src="/icon.svg" alt=""><span><strong>BBG</strong><small>NHÂN SỰ</small></span></div>
      <nav>
        <h2>THEO DÕI</h2>
        <a aria-current="page" href="#"><svg viewBox="0 0 24 24"><path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z"/></svg>Bảng nhân sự</a>
        <a aria-disabled="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Mục tiêu</a>
        <a aria-disabled="true"><svg viewBox="0 0 24 24"><path d="M4 10v4h4l7 4V6l-7 4zM18 9v6"/></svg>Camp chưa phân bổ</a>
        <h2>ĐỘI NGŨ</h2>
        <a aria-disabled="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-4 12-4 12 0M17 5a3 3 0 0 1 0 6M18 15c2 .5 3 2 3 5"/></svg>Nhân sự</a>
        <a aria-disabled="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 9h8M8 13h8M8 17h5"/></svg>Người dùng & quyền</a>
        <h2>HỆ THỐNG</h2>
        <a aria-disabled="true"><svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8m-7.2 7.2-2.8 2.8"/></svg>Cài đặt kết nối</a>
      </nav>
      <div class="me"><span>Chế độ xem giao diện</span><span class="pill p-warn">Preview</span></div>
    </aside>
    <main>
      <div class="head">
        <div><h1>Bảng nhân sự BBG</h1><p>Giao diện quản trị nhân sự và hiệu quả marketing</p></div>
        <div class="stamp"><span class="pill p-warn">CHƯA KẾT NỐI DỮ LIỆU</span></div>
      </div>
      <div class="notes"><b>Giao diện đã được triển khai.</b><ul><li>Đây là chế độ xem trước: chưa đăng nhập và chưa đọc dữ liệu nhân sự.</li><li>Backend, database và đồng bộ Meta/POSCake sẽ được kết nối ở giai đoạn tiếp theo.</li></ul></div>
      <div class="when"><div class="tabs"><button aria-pressed="true" disabled>Hôm nay</button><button disabled>Hôm qua</button><button disabled>7 ngày</button><button disabled>Tháng này</button></div><span class="stamp">Bộ lọc ngày sẽ hoạt động khi kết nối Backend</span></div>
      <div class="kpis">
        <div><span>DOANH SỐ ĐỘI</span><b>—</b><small>Chờ kết nối dữ liệu POS</small></div>
        <div><span>CHI PHÍ QUẢNG CÁO</span><b>—</b><small>Chờ kết nối Meta Ads</small></div>
        <div><span>CPQC / DOANH SỐ</span><b>—</b><small>Chưa tính toán</small></div>
      </div>
      <section class="card">
        <header><h2>Nhân viên</h2><span>Danh sách và chỉ số sẽ hiển thị sau khi kết nối dữ liệu</span></header>
        <div class="scroll"><table class="staff"><thead><tr><th>NHÂN VIÊN</th><th>CP/DS</th><th>CPQC</th><th>DOANH SỐ</th><th>ĐƠN</th><th>DATA</th><th>GIÁ DATA</th><th>ĐÁNH GIÁ</th></tr></thead><tbody><tr><td colspan="8" class="preview-empty"><b>Chưa có dữ liệu để hiển thị</b><small>Phần giao diện đã sẵn sàng; số liệu sẽ được lấy từ Backend BBG sau.</small></td></tr></tbody></table></div>
        <footer>Chế độ xem trước không sử dụng số liệu giả và không cho phép thao tác nghiệp vụ.</footer>
      </section>
    </main>
  </div>`.s;
}
async function boot() { try { const b = await api('/api/boot'); me = b.user; today = b.today; onPc = b.pc; frame.mock = b.mock; if (me) await show(); else gate(b.setup); } catch (e) { if (e.message.includes('BBG chưa kết nối Backend')) { frontendOnly(); return; } say(e.message, true); setTimeout(boot, 5000); } }

// Lọc danh sách tài khoản: không phân biệt dấu, hoa thường; nhiều từ thì phải có đủ. Tài khoản đã tích vẫn giữ khi bị lọc ẩn.
const fold = v => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase(), accRows = () => [...document.querySelectorAll('#found .pick label')];
function sift() {
  const box = $('[data-find]'); if (!box) return; const words = fold(box.value).replace(/\bact_/g, '').split(/\s+/).filter(Boolean), rows = accRows(); let seen = 0;
  for (const x of rows) { const i = $('input', x), hay = fold(i.dataset.n) + ' ' + i.value; x.hidden = !words.every(w => hay.includes(w)); if (!x.hidden) seen++; }
  const n = rows.filter(x => $('input', x).checked).length; $('#found-none').hidden = seen > 0; $('#found-n').textContent = `Hiện ${seen}/${rows.length}, đã tích ${n}`; $('[data-act=tickall]').disabled = !seen;
}
document.addEventListener('input', ev => { if (ev.target.closest('#found')) sift(); });

const DO = {
  poslive: async f => {
    if (!f.from || !f.to || f.from > f.to) throw Error('Chọn khoảng ngày hợp lệ.');
    if ((Date.parse(f.to) - Date.parse(f.from)) / 864e5 >= 7) throw Error('Mỗi lần chỉ đọc tối đa 7 ngày.');
    liveRange = { from: f.from, to: f.to }; await show();
  },
  aim: async () => { await api('/api/targets', { month: aim.month, rows: aimRows() }); await show(); return 'Đã lưu mục tiêu.'; },
  setup: async f => { await api('/api/setup', f); location.hash = '#token'; await boot(); }, login: async f => { await api('/api/login', f); alarmed = null; await boot(); },
  range: async f => { if (f.from > f.to) throw Error('Ngày đầu phải trước ngày cuối.'); view = { key: 'custom', from: f.from, to: f.to }; await show(); },
  owner: async (f, el) => { const ids = [...el.querySelectorAll('[name=camp]:checked')].map(x => x.value); if (!ids.length) throw Error('Tích ít nhất một camp.'); await api('/api/owner', { ids, staff_id: +f.staff, all_days: f.days === '1' }); await show(); return `Đã giao ${ids.length} camp.`; },
  token: async f => { const r = await api('/api/token', { label: f.label, token: f.token, id: f.id ? +f.id : null }); await show(); return `Đã lưu token. Thấy ${r.found} tài khoản quảng cáo.`; },
  add: async (f, el) => { const list = [...el.querySelectorAll('[name=acc]:checked')].map(x => ({ id: x.value, name: x.dataset.n })); await api('/api/accounts/add', { token_id: +f.token_id, fee: +f.fee, list }); await show(); return `Đã thêm ${list.length} tài khoản. BBG đang đọc số từ đầu tháng.`; },
  account: async f => { await api('/api/accounts/edit', { id: f.id, name: f.name, fee: +f.fee, active: !!f.active }); await show(); return 'Đã lưu tài khoản.'; },
  pos: async f => { const r = await api('/api/pos', f); await show(); return `Đã lưu key. Thấy ${r.people} người. ${r.store ? 'Kho đang tính: ' + r.store + '.' : 'Chưa rõ kho BIG BOOM, bấm “Đổi kho” để chọn.'}`; },
  store: async f => { await api('/api/store', f); await show(); return 'Đã đổi kho. BBG đang đọc lại số bán.'; },
  staff: async f => { await api('/api/staff', { id: f.id ? +f.id : null, name: f.name, pos_id: f.pos_id || null, ord: f.ord ? +f.ord : null, keywords: f.keywords, active: f.id ? !!f.active : true }); await show(); return `Đã lưu ${f.name}.`; },
  limits: async f => { await api('/api/limits', { max: +f.max, warn: +f.warn, goal: Math.round(f.goal * 1e6), min_cost: +f.min_cost, camp_min: +f.camp_min, thb: +f.thb, usd: +f.usd, cancelled: !!f.cancelled }); await show(); return 'Đã lưu KPI.'; },
  user: async f => { await api('/api/user', { name: f.name, password: f.password, role: f.who === 'all' ? 'all' : 'staff', staff_id: f.who === 'all' ? null : +f.who }); await show(); return `Đã thêm ${f.name}.`; },
  password: async f => { await api('/api/password', f); await show(); return 'Đã đổi mật khẩu.'; },
};
const ACT = {
  posrefresh: async () => { await show(); },
  phone: async b => { b.disabled = true; try { const s = await api('/api/phone', { [b.dataset.k]: !!b.dataset.on }); await showPhone(seq, s); } finally { b.disabled = false; } }, copy: async b => { await navigator.clipboard.writeText(b.dataset.url); say('Đã chép đường dẫn.'); },
  look: () => { look = { on: !look.on, who: null, n: STEP }; draw(); $('.chips [data-act=look]')?.focus({ preventScroll: true }); }, lookwho: b => { look = { ...look, who: +b.dataset.id || null, n: STEP }; draw(); }, lookmore: b => { look.n = +b.dataset.n; draw(); },
  alert: b => { const id = +b.dataset.id; alert = alert === id ? null : id; draw(); $(`[data-act=alert][data-id="${id}"]`)?.focus({ preventScroll: true }); },
  gocamp: b => { const id = +b.dataset.id; opened.add(id); draw(); $(`.man[data-id="${id}"]`)?.scrollIntoView({ block: 'start' }); },
  fold: b => { const k = b.dataset.k; shown.has(k) ? shown.delete(k) : shown.add(k); draw(); $(`[data-act=fold][data-k=${k}]`)?.focus({ preventScroll: true }); },
  aim: async b => { aimMonth = b.dataset.m; await show(); }, week: async b => { weekNo = +b.dataset.n; await show(); $('.weeks [aria-pressed=true]')?.focus({ preventScroll: true }); },
  logout: async () => { await api('/api/logout', {}); me = null; gate(false); }, when: async b => { view = { key: b.dataset.k }; await show(); },
  open: b => { const id = +b.dataset.id; opened.has(id) ? opened.delete(id) : opened.add(id); draw(); $(`.man[data-id="${id}"] .name`)?.focus({ preventScroll: true }); },
  wide: b => { const id = +b.dataset.id, n = +b.dataset.n; wide.set(id, n); draw(); if (n === STEP) $(`.man[data-id="${id}"]`)?.scrollIntoView({ block: 'start' }); }, menu: b => { const on = $('.side').classList.toggle('on'); b.setAttribute('aria-expanded', on); },
  pull: async () => { await api('/api/pull', {}); say('BBG đang đọc lại. Bảng tự cập nhật khi xong.'); setTimeout(show, 1500); },
  bell: async () => { await Notification.requestPermission(); draw(); },
  find: async b => { const r = await api('/api/accounts/find', { id: +b.dataset.id }); $('#found').innerHTML = r.list.length ? t`<div class="find"><input type="search" data-find placeholder="Tìm theo tên hoặc ID tài khoản" aria-label="Tìm theo tên hoặc ID tài khoản" autocomplete="off"><button class="btn" data-act="tickall">Tích hết đang hiện</button><span id="found-n" role="status"></span></div><form data-do="add"><input type="hidden" name="token_id" value="${b.dataset.id}"><div class="pick">${r.list.map(a => t`<label><input type="checkbox" name="acc" value="${a.id}" data-n="${a.name}"><span>${a.name}<small> ${a.id}, ${a.currency}</small></span></label>`)}<p id="found-none" hidden>Không có tài khoản nào khớp. Thử gõ ít chữ hơn hoặc vài số cuối của ID.</p></div><div class="fields"><label>Phụ phí % cho các tài khoản đã tích<input name="fee" type="number" step="0.01" min="0" max="100" required></label><button class="btn main">Thêm tài khoản đã tích</button></div></form>`.s : t`<p>Mọi tài khoản token này thấy đều đã được thêm.</p>`.s; sift(); },
  tickall: () => { const l = accRows().filter(x => !x.hidden).map(x => $('input', x)), on = l.some(x => !x.checked); for (const x of l) x.checked = on; sift(); },
  stores: async () => { const r = await api('/api/stores', {}); $('#stores').innerHTML = t`<form class="fields" data-do="store"><label class="wide">Kho<select name="id">${r.list.map(s => t`<option value="${s.id}" ${s.id === conf.pos.store?.id ? 'selected' : ''}>${s.name}</option>`)}<option value="all" ${conf.pos.store?.id === 'all' ? 'selected' : ''}>Tất cả kho</option></select></label><button class="btn main">Dùng kho này</button></form>`.s; },
  droptoken: async b => { if (!confirm('Xóa token này? Các tài khoản dùng nó sẽ ngừng đọc số.')) return; await api('/api/token/drop', { id: +b.dataset.id }); await show(); }, dropuser: async b => { if (!confirm('Xóa người xem này?')) return; await api('/api/user/drop', { id: +b.dataset.id }); await show(); },
};
document.addEventListener('submit', async ev => { ev.preventDefault(); const f = ev.target, btn = ev.submitter; if (btn) btn.disabled = true; try { const m = await DO[f.dataset.do](Object.fromEntries(new FormData(f)), f); if (m) say(m); } catch (e) { say(e.message, true); } finally { if (btn) btn.disabled = false; } });
document.addEventListener('click', ev => {
  if (ev.target.closest('.side nav a')) $('.side')?.classList.remove('on');
});
document.addEventListener('click', async ev => { const b = ev.target.closest('[data-act]'); if (!b) return; try { await ACT[b.dataset.act](b); } catch (e) { say(e.message, true); } });
addEventListener('hashchange', () => { scrollTo(0, 0); show(); });
// Tự làm mới bảng; không vẽ lại khi đang chọn camp hoặc gõ ngày, và không đụng trang Cài đặt.
setInterval(async () => { if (!me || !BOARD.has(page()) || document.activeElement?.matches('input,select') || $('[name=camp]:checked')) return; try { today = (await api('/api/boot')).today; } catch { /* báo ở show */ } show(); }, 60e3);
boot();

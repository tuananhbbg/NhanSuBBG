// Mở BBG: tạo khóa lần đầu, nhập dữ liệu BBG cũ nếu có, chạy web và mở trình duyệt.
import { spawn } from 'node:child_process'; import { randomBytes } from 'node:crypto'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { join } from 'node:path';
process.removeAllListeners('warning'); process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w.message); });
const [a, b] = process.versions.node.split('.').map(Number); if (a < 22 || a === 22 && b < 13) { console.error('Node.js quá cũ. Cài bản LTS mới ở https://nodejs.org rồi mở lại.'); process.exit(1); }
const { openStore, seedOrder, capTo28 } = await import('./src/store.mjs'), { createPuller } = await import('./src/pull.mjs'), { createApp, VERSION } = await import('./src/app.mjs'), { importOld } = await import('./src/import.mjs'), { adopt } = await import('./src/adopt.mjs'), { createPhone } = await import('./src/phone.mjs');
const root = fileURLToPath(new URL('.', import.meta.url)), dir = join(root, 'du-lieu'), port = +(process.env.PORT ?? 8092), origin = process.env.BBG_ORIGIN ?? `http://localhost:${port}`, log = (w, m) => console.error(`[${new Date().toLocaleTimeString('vi-VN')}] ${w}: ${m}`);
const open = () => { if (process.env.BBG_NO_BROWSER) return; const [c, x] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', origin]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [origin]]; spawn(c, x, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); };
const running = async () => { try { const r = await fetch(origin + '/api/boot', { signal: AbortSignal.timeout(1500) }); return r.ok ? (await r.json()).version ?? 'cũ' : null; } catch { return null; } };
let now = await running(); if (now === VERSION) { console.log('BBG đang chạy sẵn: ' + origin); open(); process.exit(0); }
if (now) { console.log(`\n BẢN CŨ VẪN ĐANG CHẠY. Hãy đóng cửa sổ đen của bản cũ.\n Đóng xong, bản ${VERSION} sẽ tự chạy tiếp, không cần làm gì thêm...`); while (await running()) await new Promise(r => setTimeout(r, 1000)); }
try { const old = adopt(root); if (old) console.log('Đã lấy dữ liệu và cài đặt từ bản cũ: ' + old); } catch (e) { console.error('Không lấy được dữ liệu bản cũ (' + e.message + '). Đóng cửa sổ này, chép thư mục du-lieu của bản cũ vào đây rồi mở lại.'); process.exit(1); }
mkdirSync(dir, { recursive: true }); const kf = join(dir, 'khoa-bi-mat'), df = join(dir, 'bbg-nhan-su.db'), fresh = !existsSync(df);
if (!existsSync(kf)) writeFileSync(kf, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 });
const key = Buffer.from(readFileSync(kf, 'utf8').trim(), 'base64'); if (key.length !== 32) { console.error('File du-lieu/khoa-bi-mat bị hỏng.'); process.exit(1); }
const store = openStore(df);
if (fresh || !store.get('import_checked')) { try { const r = importOld(root, store, key); if (r) console.log(`Đã nhập từ BBG cũ: ${r.accounts} tài khoản quảng cáo, ${r.staff} nhân sự.${r.lost.length ? ' Cần nhập lại: ' + r.lost.join(', ') + '.' : ''}`); store.set('import_checked', true); } catch (e) { console.error('Không nhập được dữ liệu BBG cũ (' + e.message + '). Có thể nhập tay ở Cài đặt.'); } }
seedOrder(store); capTo28(store);
const puller = createPuller({ store, key, log }), phone = createPhone({ port, root, store, log }), app = createApp({ store, key, puller, origin, phone, log });
app.server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Cổng ${port} đang bị phần mềm khác dùng.` : e.message); process.exit(1); });
app.server.listen(port, process.env.BBG_HOST ?? '127.0.0.1', () => { console.log(`\n==========================================\n BBG Nhân sự đang chạy: ${origin}\n GIỮ cửa sổ này mở. Đóng là web dừng.\n==========================================\n`); puller.start(); phone.resume().catch(e => log('wifi', e.message)); open(); });
const stop = () => { puller.stop(); phone.stop(); app.server.close(); app.server.closeAllConnections(); store.close(); process.exit(0); }; process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop);

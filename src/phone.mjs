// Mở BBG cho điện thoại. Mặc định TẮT cả hai cách; chỉ bật từ chính máy đang chạy BBG.
//  wifi  : nghe thêm trên địa chỉ mạng nội bộ của máy, chỉ thiết bị cùng Wi-Fi vào được.
//  online: chạy cloudflared để có một đường dẫn https tạm thời, vào được từ mọi nơi.
import { spawn } from 'node:child_process'; import { existsSync } from 'node:fs'; import { createServer } from 'node:http'; import { networkInterfaces } from 'node:os'; import { delimiter, join } from 'node:path';
const INSIDE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/, FAKE = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|tailscale|zerotier|bluetooth|loopback/i;
export const lanAddresses = (nets = networkInterfaces()) => Object.entries(nets).filter(([n]) => !FAKE.test(n)).flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && INSIDE.test(a.address)).map(a => ({ ip: a.address, wifi: /wi-?fi|wlan|wireless/i.test(n) }))).sort((a, b) => b.wifi - a.wifi).map(a => a.ip);
export function findTunnel(root, env = process.env, has = existsSync) {
  const exe = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared', dirs = [root, ...(env.PATH ?? env.Path ?? '').split(delimiter), env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], 'cloudflared'), env.ProgramFiles && join(env.ProgramFiles, 'cloudflared'), env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')].filter(Boolean);
  return dirs.map(d => join(d, exe)).find(f => has(f)) ?? null;
}
export function createPhone({ port, root, store, log = () => {}, addresses = lanAddresses, tunnel = () => findTunnel(root), run = spawn }) {
  let handler, wifi = [], wifiOn = false, wifiError = null, child = null, url = null, onlineError = null, giveUp;
  const closeWifi = () => { for (const w of wifi) { w.server.close(); w.server.closeAllConnections(); } wifi = []; };
  async function openWifi() {
    const ips = addresses(); if (wifi.length && wifi.map(w => w.ip).join() === ips.join()) return; closeWifi(); wifiError = ips.length ? null : 'Máy này chưa nối Wi-Fi hoặc mạng nội bộ.';
    for (const ip of ips) await new Promise(done => { const server = createServer(handler); server.once('error', e => { wifiError = e.code === 'EADDRINUSE' ? `Cổng ${port} đang bị phần mềm khác dùng.` : 'Không mở được trên mạng nội bộ.'; log('wifi', e.message); done(); }); server.listen(port, ip, () => { wifi.push({ ip, server }); done(); }); });
    if (wifi.length) wifiError = null;
  }
  const stopOnline = () => { clearTimeout(giveUp); const c = child; child = null; url = null; c?.kill(); };
  function openOnline() {
    if (child) return; const bin = tunnel(); onlineError = null; if (!bin) { onlineError = 'missing'; return; }
    const me = child = run(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'] }); let tail = '';
    const fail = m => { if (child !== me) return; stopOnline(); onlineError = m; };
    me.stderr.on('data', d => { if (url || child !== me) return; tail = (tail + d).slice(-8000); const hit = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(tail); if (hit) { url = hit[0]; clearTimeout(giveUp); } });
    me.on('error', () => fail('Không chạy được cloudflared.')); me.on('exit', () => fail(url ? 'Kết nối từ xa đã ngắt. Bấm Bật để lấy đường dẫn mới.' : 'Cloudflare chưa cấp đường dẫn. Kiểm tra mạng rồi bấm Bật lại.'));
    giveUp = setTimeout(() => fail('Chờ quá lâu mà chưa có đường dẫn. Kiểm tra mạng rồi bấm Bật lại.'), 60e3); giveUp.unref?.();
  }
  return {
    attach(h) { handler = h; }, origins: () => [...wifi.map(w => `http://${w.ip}:${port}`), ...(url ? [url] : [])], isOnline: o => !!url && o === url,
    async set({ wifi: w, online: o }) { if (w !== undefined) { wifiOn = w; store.set('phone_wifi', w); if (w) await openWifi(); else { closeWifi(); wifiError = null; } } if (o === true) openOnline(); if (o === false) { stopOnline(); onlineError = null; } },
    async resume() { if (store.get('phone_wifi')) { wifiOn = true; await openWifi(); } },
    async status() { if (wifiOn) await openWifi(); return { wifi: { on: wifiOn, urls: wifi.map(w => `http://${w.ip}:${port}`), error: wifiError }, online: { on: !!child, url, error: onlineError } }; },
    stop() { closeWifi(); stopOnline(); },
  };
}

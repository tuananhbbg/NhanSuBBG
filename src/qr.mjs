// Mã QR cho một đường dẫn ngắn: chế độ byte, mức sửa lỗi M, phiên bản 1-6. Trả về các hàng '0'/'1'.
const SPEC = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]]; // số byte dữ liệu, byte sửa lỗi mỗi khối, số khối
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function ecc(data, n) {
  let gen = [1]; for (let i = 0; i < n; i++) { const next = Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rem = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); }); } return rem.slice(data.length);
}
const MASK = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
export function qr(text) {
  const bytes = [...Buffer.from(text)], v = SPEC.findIndex(s => s && bytes.length + 2 <= s[0]); if (v < 0) throw Error('Đường dẫn quá dài cho mã QR');
  const [cap, ec, blocks] = SPEC[v], size = 17 + 4 * v; let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000'; bits = bits.slice(0, cap * 8); bits += '0'.repeat((8 - bits.length % 8) % 8);
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 0x11 : 0xec);
  const len = cap / blocks, parts = Array.from({ length: blocks }, (_, i) => data.slice(i * len, (i + 1) * len)), codes = parts.map(p => ecc(p, ec)), all = [];
  for (let i = 0; i < len; i++) for (const p of parts) all.push(p[i]); for (let i = 0; i < ec; i++) for (const p of codes) all.push(p[i]);
  const g = Array.from({ length: size }, () => Array(size).fill(null)), box = (r, c, s, f) => { for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) if (g[r + i]?.[c + j] !== undefined) g[r + i][c + j] = f(i, j) ? 1 : 0; };
  for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]]) box(r - 1, c - 1, 9, (i, j) => { const d = Math.max(Math.abs(i - 4), Math.abs(j - 4)); return d === 3 || d <= 1; });
  if (v > 1) box(size - 9, size - 9, 5, (i, j) => Math.max(Math.abs(i - 2), Math.abs(j - 2)) !== 1);
  for (let i = 8; i < size - 8; i++) { g[6][i] = g[i][6] = i % 2 ? 0 : 1; }
  const fmt = [[...[0, 1, 2, 3, 4, 5, 7, 8].map(c => [8, c]), ...[7, 5, 4, 3, 2, 1, 0].map(r => [r, 8])], [...[1, 2, 3, 4, 5, 6, 7].map(i => [size - i, 8]), ...[8, 7, 6, 5, 4, 3, 2, 1].map(i => [8, size - i])]];
  for (const l of fmt) for (const [r, c] of l) g[r][c] = 0; g[size - 8][8] = 1;
  const free = []; for (let c = size - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < size; i++) for (const k of [c, c - 1]) { const r = up ? size - 1 - i : i; if (g[r][k] === null) free.push([r, k]); } }
  const stream = all.map(b => b.toString(2).padStart(8, '0')).join(''); let best, low = Infinity;
  for (let m = 0; m < 8; m++) {
    const h = g.map(r => [...r]); free.forEach(([r, c], i) => { h[r][c] = +(stream[i] ?? 0) ^ (MASK[m](r, c) === 0 ? 1 : 0); });
    let f = m << 10; for (let i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << i - 10; f = (m << 10 | f) ^ 0x5412; // mức M có mã 00
    for (const l of fmt) l.forEach(([r, c], i) => { h[r][c] = f >> 14 - i & 1; });
    let bad = 0, dark = 0; for (const l of [h, h[0].map((_, i) => h.map(r => r[i]))]) for (const r of l) { let n = 1; for (let i = 1; i <= size; i++) if (r[i] === r[i - 1]) n++; else { if (n > 4) bad += n - 2; n = 1; } }
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { dark += h[r][c]; if (r && c && h[r][c] === h[r - 1][c] && h[r][c] === h[r][c - 1] && h[r][c] === h[r - 1][c - 1]) bad += 3; } bad += Math.floor(Math.abs(dark / size / size - .5) * 20) * 10;
    if (bad < low) { low = bad; best = h; }
  }
  return best.map(r => r.join(''));
}

// Coord3D: element colors of the 3D view by palette, and the resolution recorded in saved PNG images.

// Colors of Jmol by atomic number from 1 (the usual colors of molecular viewers), for the elements without a color of their own
// below, so that the metals of a structure can be told apart.
const JMOL = Object.fromEntries((
  'ffffff d9ffff cc80ff c2ff00 ffb5b5 909090 3050f8 ff0d0d 90e050 b3e3f5 ab5cf2 8aff00 bfa6a6 f0c8a0 ff8000 ffff30 1ff01f 80d1e3 ' +
  '8f40d4 3dff00 e6e6e6 bfc2c7 a6a6ab 8a99c7 9c7ac7 e06633 f090a0 50d050 c88033 7d80b0 c28f8f 668f8f bd80e3 ffa100 a62929 5cb8d1 ' +
  '702eb0 00ff00 94ffff 94e0e0 73c2c9 54b5b5 3b9e9e 248f8f 0a7d8c 006985 c0c0c0 ffd98f a67573 668080 9e63b5 d47a00 940094 429eb0 ' +
  '57178f 00c900 70d4ff ffffc7 d9ffc7 c7ffc7 a3ffc7 8fffc7 61ffc7 45ffc7 30ffc7 1fffc7 00ff9c 00e675 00d452 00bf38 00ab24 4dc2ff ' +
  '4da6ff 2194d6 267dab 266696 175487 d0d0e0 ffd123 b8b8d0 a6544d 575961 9e4fb5 ab5c00 754f45 428296 420066 007d00 70abfa 00baff ' +
  '00a1ff 008fff 0080ff 006bff 545cf2 785ce3 8a4fe3 a136d4 b31fd4 b31fba b30da6 bd0d87 c70066 cc0059 d1004f d90045 e00038 e6002e ' +
  'eb0026'
).split(' ').map((c, i) => [i + 1, '#' + c]));

// Element colors by palette; other elements use DEFAULT_COLOR.
const STANDARD = { ...JMOL, 0: '#ef88d0', 1: '#f7f7f7', 6: '#909090', 7: '#2563eb', 8: '#dc2626', 9: '#22c55e', 15: '#f97316', 16: '#eab308', 17: '#16a34a', 35: '#92400e', 53: '#7e22ce' };
const MONO = {}; for (let z = 0; z < 119; z++) MONO[z] = '#666666';
export const PALETTES = {
  standard: STANDARD,
  publication: { ...STANDARD, 0: '#d977b7', 1: '#fafafa', 6: '#5b6573', 7: '#2457c5', 8: '#d52b2b', 15: '#d96c12', 16: '#c79a08' },
  pastel: { ...STANDARD, 1: '#efefe8', 6: '#91bdc2', 8: '#ef7361' },
  contrast: { ...STANDARD, 1: '#e0e6ed', 6: '#2e3b47', 7: '#2e57cc', 8: '#d41c24' },
  mono: { ...MONO, 1: '#f5f5f5', 6: '#999999', 8: '#303030' },
};
// lighter colors for a dark background (standard palette only)
const ON_DARK = { 1: '#eeeeee', 6: '#94b3cc', 8: '#fa4738' };
export const DEFAULT_COLOR = '#8b9bb4';
// (dark colors, such as those of Pd and Ir, are mixed with white on a dark background: contrast of at least 3)
const luminance = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const DARK_MIN = 3 * (luminance('#101418') + 0.05) - 0.05;
const lighten = c => { let x = c; for (let k = 1; luminance(x) < DARK_MIN && k < 20; k++) x = '#' + [1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k / 20).toString(16).padStart(2, '0'); }).join(''); return x; };
const OWN = new Set([0, 1, 6, 7, 8, 9, 15, 16, 17, 35, 53]);
export function paletteColor(z, palette = 'standard', dark = false) {
  if (palette === 'standard' && dark && ON_DARK[z]) return ON_DARK[z];
  const c = (PALETTES[palette] || STANDARD)[z] || DEFAULT_COLOR;
  return dark && palette !== 'mono' && !OWN.has(z) ? lighten(c) : c;
}

// ---- PNG resolution (pHYs chunk) ----
const CRC = new Uint32Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// Insert (or replace) the pHYs chunk so that the PNG records `dpi`.
export function setPngDpi(png, dpi) {
  const bytes = png instanceof Uint8Array ? png : new Uint8Array(png), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); cv.setUint32(8, ppm); cv.setUint32(12, ppm); chunk[16] = 1;
  cv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const parts = [bytes.subarray(0, 8)]; let pos = 8, done = false;
  while (pos < bytes.length) {
    const len = view.getUint32(pos), type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8)), end = pos + 12 + len;
    if (type === 'pHYs') { pos = end; continue; }
    if (!done && (type === 'IDAT' || type === 'IEND')) { parts.push(chunk); done = true; }
    parts.push(bytes.subarray(pos, end)); pos = end;
  }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

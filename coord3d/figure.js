// Coord3D: element colors of the 3D view by palette, and the resolution recorded in saved PNG images.

// Element colors by palette; other elements use DEFAULT_COLOR.
const STANDARD = { 0: '#ef88d0', 1: '#f7f7f7', 6: '#374151', 7: '#2563eb', 8: '#dc2626', 9: '#22c55e', 15: '#f97316', 16: '#eab308', 17: '#16a34a', 35: '#92400e', 53: '#7e22ce' };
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
export function paletteColor(z, palette = 'standard', dark = false) {
  if (palette === 'standard' && dark && ON_DARK[z]) return ON_DARK[z];
  return (PALETTES[palette] || STANDARD)[z] || DEFAULT_COLOR;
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

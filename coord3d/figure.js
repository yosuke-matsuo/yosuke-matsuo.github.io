// Coord3D: figures for papers. Shaded spheres and bonds as SVG, and the same drawing as a PNG.
// Pure functions without the page: app.js passes the atoms, the bonds and the rotation of the 3D view.
// The shading (concentric discs for spheres, parallel bands for bonds, depth-sorted short bond pieces)
// is ported from the author's desktop molecular viewer (BSD-3-Clause, Copyright (c) 2026 Yosuke Matsuo).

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

export const MATERIALS = ['classic', 'smooth', 'matte', 'glossy', 'outlined'];
const ATOM_OUTLINE = '#111827', OUTLINED_COLOR = '#17212c';

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export function blend(color, target, f) {
  const a = hex(color), b = hex(target);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, '0')).join('');
}
export function contrastColor(color) {
  const [r, g, b] = hex(color).map(v => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#111827' : '#ffffff';
}

// Shadow color and shades from the edge (index count-1) to the highlight (index 0).
export function shades(color, material, strength = 1, highlight = 1) {
  const shadow = blend(color, '#000000', Math.min(0.8, 0.42 * strength));
  const lift = material === 'glossy' ? 0.62 : material === 'matte' ? 0.16 : 0.30;
  const light = blend(color, '#ffffff', Math.min(0.9, lift * strength * highlight));
  const count = material === 'outlined' ? 4 : 16, out = [];
  for (let i = 0; i < count; i++) {
    const f = (1 - i / count) ** 0.65;
    // glossy: a small glint; the rest of the sphere keeps the element color
    out.push(material === 'glossy'
      ? blend(blend(shadow, color, f), '#ffffff', Math.min(0.9, 0.62 * strength * highlight) * (1 - i / count) ** 12)
      : blend(shadow, light, f));
  }
  return { shadow, shades: out };
}
// classic: radial gradient colors
export function gradientColors(color, strength = 1, highlight = 1) {
  return { base: color, dark: blend(color, '#000000', Math.min(0.8, 0.35 * strength)), light: blend(color, '#ffffff', Math.min(0.95, 0.58 * strength * highlight)) };
}

// Rotate a point by the quaternion [x, y, z, w] (as 3Dmol.js getView() gives it).
export function rotate([px, py, pz], [qx, qy, qz, qw]) {
  const ix = qw * px + qy * pz - qz * py, iy = qw * py + qz * px - qx * pz, iz = qw * pz + qx * py - qy * px, iw = -qx * px - qy * py - qz * pz;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
}

// Radii in angstrom matching the 3D view's styles.
export function geometryOf(style, z, lone, vdw) {
  if (style === 'spacefill') return { r: vdw, bond: 0 };
  if (style === 'stick') return { r: lone ? 0.3 : 0.17, bond: 0.34 };
  if (style === 'line') return { r: lone ? 0.2 : 0.05, bond: 0.1 };
  return { r: z === 1 ? 0.25 : 0.36, bond: 0.24 };
}

// Project the atoms: x right, y down, depth toward the viewer. The figure is cropped to the molecule.
// atoms: [{ z, pos: [x, y, z], color, r, label }], bonds: [[i, j]], width: figure width in px.
export function buildScene(atoms, bonds, quaternion, { width = 800, bondWidth = 0.24, margin = 0.06, numbers = false } = {}) {
  if (!atoms.length) return null;
  const c = [0, 1, 2].map(k => atoms.reduce((s, a) => s + a.pos[k], 0) / atoms.length);
  const rot = atoms.map(a => rotate([a.pos[0] - c[0], a.pos[1] - c[1], a.pos[2] - c[2]], quaternion));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  rot.forEach((p, i) => { const r = atoms[i].r; x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r); });
  const span = Math.max(x1 - x0, 1e-6), pad = margin * Math.max(span, y1 - y0);
  const k = width / (span + 2 * pad), height = Math.max(1, Math.round((y1 - y0 + 2 * pad) * k));
  const projected = rot.map((p, i) => ({ x: (p[0] - x0 + pad) * k, y: (y1 - p[1] + pad) * k, depth: p[2], radius: atoms[i].r * k, color: atoms[i].color, label: atoms[i].label }));
  return { width, height, k, atoms: projected, bonds: bonds.map(([i, j]) => [projected[i], projected[j]]), bondWidth: bondWidth * k, numbers };
}

// Length of the line, from the endpoint inward, that lies inside the atom's sphere.
function inside(atom, x, y, dx, dy, length, inward, unit) {
  const ox = x - atom.x, oy = y - atom.y, along = (ox * dx + oy * dy) / length;
  const perp2 = Math.max(0, ox * ox + oy * oy - along * along), r = Math.max(0, atom.radius - 0.25 * unit);
  return Math.max(0, Math.sqrt(Math.max(0, r * r - perp2)) - inward * along);
}

// Drawing primitives in depth order: ['polygon', [x1, y1, ...], fill] or ['ellipse', [cx, cy, r], fill].
// Not used for the classic material (gradient spheres), which drawFigure handles itself.
export function primitives(scene, { material = 'smooth', strength = 1, highlight = 1 } = {}) {
  const unit = 0.0257 * scene.k, width = scene.bondWidth, out = [];
  const pieces = scene.atoms.map(a => [a.depth, 1, a]);
  if (width > 0) for (const [a, b] of scene.bonds) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-9) continue;
    const start = inside(a, a.x, a.y, dx, dy, length, 1, unit) / length, stop = 1 - inside(b, b.x, b.y, dx, dy, length, -1, unit) / length;
    if (start >= stop) continue;
    const colors = [blend(a.color, '#000000', 0.12), blend(b.color, '#000000', 0.12)];
    let steps = Math.max(4, Math.min(32, Math.ceil(length / Math.max(width, 4 * unit)))); if (steps % 2) steps++;
    for (let i = 0; i < steps; i++) {
      const lo = Math.max(start, i / steps), hi = Math.min(stop, (i + 1) / steps);
      if (lo >= hi) continue;
      const mid = (lo + hi) / 2;
      pieces.push([(1 - mid) * a.depth + mid * b.depth, 0, [a.x + dx * lo, a.y + dy * lo, a.x + dx * hi, a.y + dy * hi, -dy / length, dx / length, colors[i < steps / 2 ? 0 : 1]]]);
    }
  }
  pieces.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (const [, kind, v] of pieces) {
    if (kind === 0) {
      const [x1, y1, x2, y2, nx, ny, color] = v, { shades: sh } = shades(color, material, strength, highlight);
      const bands = material === 'outlined' ? 3 : 7;
      for (let i = 0; i < bands; i++) {
        const lo = (i / bands - 0.5) * width, hi = ((i + 1) / bands - 0.5) * width, level = 1 - Math.abs((i + 0.5) / bands * 2 - 1);
        const fill = sh[Math.min(sh.length - 1, Math.trunc((1 - level * 0.85) * (sh.length - 1)))];
        out.push(['polygon', [x1 + nx * lo, y1 + ny * lo, x2 + nx * lo, y2 + ny * lo, x2 + nx * hi, y2 + ny * hi, x1 + nx * hi, y1 + ny * hi], fill]);
      }
    } else {
      const { x, y, radius: r, color } = v, { shadow, shades: sh } = shades(color, material, strength, highlight);
      if (material === 'outlined') out.push(['ellipse', [x, y, r + Math.max(0.6, 0.82 * unit)], OUTLINED_COLOR]);
      out.push(['ellipse', [x, y, r], shadow]);
      // concentric shifted discs: vector shading that looks the same in SVG and PNG
      for (let i = sh.length - 1; i >= 0; i--) {
        const f = (i + 1) / (sh.length + 1), off = -r * (1 - f) * 0.25;
        out.push(['ellipse', [x + off, y + off, r * f], sh[i]]);
      }
    }
  }
  return out;
}

const n = v => Number(v.toFixed(3));
const escXml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const labelSize = (a, unit) => Math.max(9 * unit, a.radius * 0.72);

// The figure as SVG text. background: a color, or null for transparent.
export function figureSvg(scene, { material = 'smooth', strength = 1, highlight = 1, background = '#ffffff', title = 'Molecular structure' } = {}) {
  const { width: W, height: H } = scene, unit = 0.0257 * scene.k, parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`, `<title>${escXml(title)}</title>`);
  if (background) parts.push(`<rect width="100%" height="100%" fill="${background}"/>`);
  if (material === 'classic') {
    const ids = new Map(), defs = [];
    for (const a of scene.atoms) if (!ids.has(a.color)) {
      const g = gradientColors(a.color, strength, highlight), id = `g${ids.size}`; ids.set(a.color, id);
      defs.push(`<radialGradient id="${id}" cx="32%" cy="26%" r="72%"><stop offset="0%" stop-color="${g.light}"/><stop offset="58%" stop-color="${g.base}"/><stop offset="100%" stop-color="${g.dark}"/></radialGradient>`);
    }
    parts.push('<defs>', ...defs, '</defs>');
    for (const [a, b] of [...scene.bonds].sort((p, q) => p[0].depth + p[1].depth - q[0].depth - q[1].depth)) {
      if (!scene.bondWidth) break;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      for (const [p, q, c] of [[a, { x: mx, y: my }, a.color], [{ x: mx, y: my }, b, b.color]])
        parts.push(`<line x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}" stroke="${blend(c, '#000000', 0.12)}" stroke-width="${n(scene.bondWidth)}" stroke-linecap="round"/>`);
    }
    for (const a of [...scene.atoms].sort((p, q) => p.depth - q.depth))
      parts.push(`<circle cx="${n(a.x)}" cy="${n(a.y)}" r="${n(a.radius)}" fill="url(#${ids.get(a.color)})" stroke="${ATOM_OUTLINE}" stroke-width="${n(Math.max(0.6, 0.98 * unit))}"/>`);
  } else {
    for (const [kind, p, fill] of primitives(scene, { material, strength, highlight })) {
      // a thin stroke of the same color hides the hairline seams between adjacent bands
      if (kind === 'polygon') parts.push(`<polygon points="${p.map(n).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="${n(0.25 * unit)}"/>`);
      else parts.push(`<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(p[2])}" fill="${fill}"/>`);
    }
  }
  if (scene.numbers) for (const a of scene.atoms) if (a.label != null)
    parts.push(`<text x="${n(a.x)}" y="${n(a.y)}" fill="${contrastColor(a.color)}" font-family="Arial, Helvetica, sans-serif" font-size="${n(labelSize(a, unit))}" font-weight="700" text-anchor="middle" dominant-baseline="central">${escXml(a.label)}</text>`);
  parts.push('</svg>');
  return parts.join('\n') + '\n';
}

// The same figure on a 2D canvas context, scaled by `scale`.
export function drawFigure(ctx, scene, { material = 'smooth', strength = 1, highlight = 1, background = '#ffffff', scale = 1 } = {}) {
  const unit = 0.0257 * scene.k;
  ctx.save(); ctx.scale(scale, scale);
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, scene.width, scene.height); }
  if (material === 'classic') {
    ctx.lineCap = 'round';
    for (const [a, b] of [...scene.bonds].sort((p, q) => p[0].depth + p[1].depth - q[0].depth - q[1].depth)) {
      if (!scene.bondWidth) break;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      ctx.lineWidth = scene.bondWidth;
      for (const [p, q, c] of [[a, { x: mx, y: my }, a.color], [{ x: mx, y: my }, b, b.color]]) { ctx.strokeStyle = blend(c, '#000000', 0.12); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
    }
    for (const a of [...scene.atoms].sort((p, q) => p.depth - q.depth)) {
      const g = gradientColors(a.color, strength, highlight), r = a.radius;
      // SVG radialGradient cx=32% cy=26% r=72% of the bounding box
      const grad = ctx.createRadialGradient(a.x - r + 0.64 * r, a.y - r + 0.52 * r, 0, a.x - r + 0.64 * r, a.y - r + 0.52 * r, 1.44 * r);
      grad.addColorStop(0, g.light); grad.addColorStop(0.58, g.base); grad.addColorStop(1, g.dark);
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = ATOM_OUTLINE; ctx.lineWidth = Math.max(0.6, 0.98 * unit); ctx.stroke();
    }
  } else {
    ctx.lineJoin = 'miter'; ctx.lineWidth = 0.25 * unit;
    for (const [kind, p, fill] of primitives(scene, { material, strength, highlight })) {
      ctx.fillStyle = fill; ctx.beginPath();
      if (kind === 'polygon') { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); ctx.strokeStyle = fill; ctx.stroke(); }
      else { ctx.arc(p[0], p[1], p[2], 0, 2 * Math.PI); ctx.fill(); }
    }
  }
  if (scene.numbers) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const a of scene.atoms) if (a.label != null) { ctx.fillStyle = contrastColor(a.color); ctx.font = `700 ${labelSize(a, unit)}px Arial, Helvetica, sans-serif`; ctx.fillText(String(a.label), a.x, a.y); }
  }
  ctx.restore();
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

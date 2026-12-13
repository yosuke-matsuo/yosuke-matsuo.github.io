// Composition, molecular weight, bonds from distances, and checks of a structure read by parse.js.
import { SYMBOLS, covalentRadius, BOND_TOLERANCE } from './elements.js?v=20261213-13';
import { ATOMIC_WEIGHTS } from './atomic-weights.js?v=20261213-13';

export const CLOSE_LIMIT = 0.5; // angstrom: two atoms closer than this are reported
// Metals of groups 1 and 2 (Li, Na, K, Rb, Cs; Mg, Ca, Sr, Ba) with the charge of their ion: their contacts with other
// atoms are ionic (coordination of the cation, a cation-pi contact), not covalent bonds, and are drawn dashed
export const IONIC = new Map([[3, 1], [11, 1], [19, 1], [37, 1], [55, 1], [12, 2], [20, 2], [38, 2], [56, 2]]);

// Geometry of atoms picked in the view (with distance below): angle a-b-c and dihedral a-b-c-d (degrees).
// The dihedral is in (-180, 180], positive when, looking along b->c, a turns clockwise onto d (IUPAC).
const sub = (p, q) => [p.x - q.x, p.y - q.y, p.zc - q.zc];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const DEG = 180 / Math.PI;
export function angle(a, b, c) {
  const u = sub(a, b), v = sub(c, b), n = Math.hypot(...u) * Math.hypot(...v);
  return n ? Math.acos(Math.max(-1, Math.min(1, dot(u, v) / n))) * DEG : NaN;
}
export function dihedral(a, b, c, d) {
  const b1 = sub(b, a), b2 = sub(c, b), b3 = sub(d, c), n1 = cross(b1, b2), n2 = cross(b2, b3), l = Math.hypot(...b2);
  if (!l || !Math.hypot(...n1) || !Math.hypot(...n2)) return NaN;
  const x = dot(n1, n2), y = dot(cross(n1, n2), b2) / l, w = Math.atan2(y, x) * DEG;
  return w <= -180 ? 180 : w;
}
// the mirror image: x changes sign
export function mirrorImage(structure) { return { ...structure, atoms: structure.atoms.map(a => ({ ...a, x: a.x === 0 ? 0 : -a.x })) }; }

// Hill order: C, H, then the other symbols in alphabetical order (all alphabetical without carbon).
export function composition(atoms) {
  const n = {};
  for (const a of atoms) n[a.sym] = (n[a.sym] || 0) + 1;
  const keys = Object.keys(n).sort();
  const order = n.C ? ['C', ...(n.H ? ['H'] : []), ...keys.filter(k => k !== 'C' && k !== 'H')] : keys;
  return order.map(sym => [sym, n[sym]]);
}
export const formulaText = atoms => composition(atoms).map(([s, n]) => s + (n > 1 ? n : '')).join('');

// Molecular weight from the abridged standard atomic weights, as text. Decimals: those of the coarsest
// atomic weight used, at most two. null if an element has no standard atomic weight.
// The sum is taken in whole units of 0.0001 and rounded half up, as in HRMS Calc (108.005 -> 108.01, not 108.00).
export function molecularWeight(atoms) {
  let units = 0, decimals = 2;
  for (const [sym, n] of composition(atoms)) {
    const w = ATOMIC_WEIGHTS[sym];
    if (!w) return null;
    units += Math.round(Number(w) * 10000) * n; decimals = Math.min(decimals, (w.split('.')[1] || '').length);
  }
  const step = 10 ** (4 - decimals);
  return (Math.floor(units / step + 0.5) / 10 ** decimals).toFixed(decimals);
}

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc);

// Pairs of atoms [i, j] (i < j) drawn as bonds: distance <= 1.2 x (sum of the covalent radii). Such pairs with a metal
// of IONIC are contacts, returned separately, as are pairs closer than CLOSE_LIMIT. Uses a grid, so large structures
// stay fast.
export function findBonds(atoms) {
  const bonds = [], contacts = [], close = [], cell = 2 * 2.6 * BOND_TOLERANCE, grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`, at = v => Math.floor(v / cell);
  atoms.forEach((a, i) => { const k = key(at(a.x), at(a.y), at(a.zc)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  atoms.forEach((a, i) => {
    const cx = at(a.x), cy = at(a.y), cz = at(a.zc);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const j of grid.get(key(cx + dx, cy + dy, cz + dz)) || []) {
        if (j <= i) continue;
        const d = distance(a, atoms[j]);
        if (d < CLOSE_LIMIT) close.push([i, j, d]);
        else if (d <= BOND_TOLERANCE * (covalentRadius(a.z) + covalentRadius(atoms[j].z))) (IONIC.has(a.z) || IONIC.has(atoms[j].z) ? contacts : bonds).push([i, j]);
      }
    }
  });
  const order = (p, q) => p[0] - q[0] || p[1] - q[1];
  return { bonds: bonds.sort(order), contacts: contacts.sort(order), close: close.sort(order) };
}

// Checks of one structure: { formula, weight, bonds, contacts, close, isolated, countMismatch, electrons }
export function analyze(structure) {
  const { atoms } = structure, { bonds, contacts, close } = findBonds(atoms);
  const bonded = new Set(); for (const [i, j] of [...bonds, ...contacts, ...close]) { bonded.add(i); bonded.add(j); }
  const isolated = atoms.length > 1 ? atoms.map((a, i) => i).filter(i => !bonded.has(i)) : [];
  return {
    composition: composition(atoms), formula: formulaText(atoms), weight: molecularWeight(atoms), bonds, contacts, close, isolated,
    countMismatch: structure.declared != null && structure.declared !== atoms.length,
    electrons: atoms.reduce((s, a) => s + a.z, 0),
  };
}

// A multiplicity is possible when (electrons - charge) and (multiplicity - 1) are both even or both odd.
export const spinPossible = (electrons, charge, mult) => Number.isInteger(charge) && Number.isInteger(mult) && mult >= 1 && electrons - charge >= 0 && (electrons - charge - (mult - 1)) % 2 === 0 && mult - 1 <= electrons - charge;

// Corrections grouped by kind: [{ kind, lines: [..], examples: [text, ...] }] in a fixed order.
const ORDER = ['column', 'sideBySide', 'joined', 'pageSplit', 'skippedInside', 'minus', 'signSpace', 'minusJoined', 'symbolJoined', 'numbersJoined', 'downloadCut', 'spacedDigits', 'fullwidth', 'decimalComma', 'dExponent', 'extraColumns', 'comment', 'frozen', 'isotope', 'isotopeLabel', 'dummy', 'altLoc'];
export function summarizeFixes(fixes) {
  const by = new Map();
  for (const f of fixes) { if (!by.has(f.kind)) by.set(f.kind, { kind: f.kind, lines: [], items: [] }); const g = by.get(f.kind); if (!g.lines.includes(f.line)) { g.lines.push(f.line); g.items.push(f); } }
  return [...by.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
// 3, 4, 5, 9 -> "3–5, 9"
export function lineRanges(lines) {
  const s = [...new Set(lines)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}–${s[j]}` : String(s[i])); i = j; }
  return out.join(', ');
}
export { SYMBOLS };

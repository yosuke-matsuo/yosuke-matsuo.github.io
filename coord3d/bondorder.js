// Coord3D: bond orders and formal charges from the bonds found from distances and the total charge.
// Pure functions without the page. The result is one Lewis structure (aromatic rings get one Kekulé form);
// it is refused, with a reason, when the molecule is outside what this can decide.
//
// Method (after xyz2mol: Kim, Y.; Kim, W. Y. Bull. Korean Chem. Soc. 2015, 36, 1769–1777):
//   1. Groups drawn one way only get their form first: a nitro (or nitrate) N is N+(=O)O-; sulfur bonded to two or
//      more atoms keeps single bonds to the rest (thioether, sulfonium S+) and =O to its terminal O (sulfoxide,
//      sulfone, sulfonate with O- beyond S(VI)); a P(V) with terminal O gets one P=O and O- for the others.
//      When no structure fits the charge, a sulfur with three neighbours that took S(VI) is tried as S(IV): one S=O
//      and O- for its other terminal O (sulfite SO3 2-).
//   2. Every other atom gets a valence (C 4, N 3, O 2, ...; charged atoms N+ 4, O- 1, ...). The free valence of each
//      atom (valence minus the number of bonds) is shared out as extra bond orders between bonded neighbours, so that
//      every atom ends with no free valence. Charged atoms are tried when the uncharged ones give no structure:
//      first the fewest charges, heteroatoms before carbon.
//   3. The bond orders must fit the shape: an atom of B, C, N or O with a triple bond or two double bonds must be
//      nearly linear (at least 150°) and one with a double bond and three neighbours nearly planar (sum of angles at
//      least 340°). A double or triple bond between C, N and O must also be shorter than a single bond: shorter than
//      the sum of the covalent radii, and a triple bond shorter than 0.85 times that sum (C≡C 1.20 Å against 1.52 Å).
//      A structure without all its hydrogens usually fails here instead of being read as another molecule.
// Open-shell structures (multiplicity above 1, odd electron count) and elements other than H, B, C, N, O, F, Si, P, S,
// Cl, Se, Br, I are refused.

import { covalentRadius } from './elements.js?v=20261225-2';
import { IONIC } from './analyze.js?v=20261225-2';

const HALOGEN = new Set([9, 17, 35, 53]);
const SUPPORTED = new Set([1, 5, 6, 7, 8, 9, 14, 15, 16, 17, 34, 35, 53]);
const NEUTRAL = { 1: 1, 5: 3, 6: 4, 7: 3, 8: 2, 9: 1, 14: 4, 15: 3, 16: 2, 17: 1, 34: 2, 35: 1, 53: 1 };
// valence with a formal charge of +1 / -1 (undefined: not tried)
// (a halogen with two neighbours and no heteroatom among them is a halonium ion: Ph2I+, a bromonium ion)
const PLUS = { 6: 3, 7: 4, 8: 3, 15: 4, 16: 3, 34: 3, 17: 2, 35: 2, 53: 2 };
const MINUS = { 5: 4, 6: 3, 7: 2, 8: 1, 16: 1, 34: 1 };
const PLUS5 = new Set([16, 34]); // (with four neighbors: a sulfoxonium ion, R3S+=O)
// higher valences of uncharged atoms (P=O, S=O, sulfoximine S=N, P=S, I(III)); tried lowest first. A halogen with one
// neighbour keeps valence 1 (no N≡Cl, no Cl=O on a terminal Cl)
const HIGHER = { 15: [5], 16: [4, 6], 34: [4, 6], 17: [3, 5, 7], 35: [3, 5, 7], 53: [3, 5, 7] };
// ... and a halogen takes a higher valence only with a heteroatom neighbour (PhI=O, PhI(OAc)2), so that a diaryliodonium
// ion is not written as Ar-I=C with a carbocation (polyhalide anions such as ICl2- are not covered)
const higherOf = (atoms, nb, i) => {
  const z = atoms[i].z;
  if (!HALOGEN.has(z)) return HIGHER[z] || [];
  return nb[i].length < 2 || !nb[i].some(([j]) => ![1, 6].includes(atoms[j].z)) ? [] : HIGHER[z] || [];
};
const CHOICE_LIMIT = 729;
// order in which charges are tried: heteroatoms before carbon
// (a halogen with two neighbours, one of them a heteroatom, may be the halonium of F-I+-F)
const PLUS_ORDER = [7, 15, 16, 34, 8, 53, 35, 17, 6], MINUS_ORDER = [8, 16, 34, 7, 5, 6];
const SHAPE_CHECKED = new Set([5, 6, 7, 8]);
const SP_MIN_ANGLE = 150, SP2_MIN_ANGLE_SUM = 340;
const LENGTH_CHECKED = new Set([6, 7, 8]), DOUBLE_MAX = 1, TRIPLE_MAX = 0.85;
const STEP_LIMIT = 400000;
// the search also stops after this many milliseconds (a structure without its hydrogen atoms can take long)
const TIME_LIMIT = 1500;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let deadline = Infinity;
// a C=O with an uncharged terminal O must be shorter than this (a carbonyl is 1.19–1.29 Å; a phenol C–O, 1.36 Å, is not
// read as C=O when the H of the OH is missing)
const CO_DOUBLE_MAX = 1.32;
// atoms closer than this are one atom read twice: no bond orders
const OVERLAP = 0.5;
// connected parts (fragments) of a structure: each is tried with charges from -MAX_PART_CHARGE to +MAX_PART_CHARGE
const MAX_PARTS = 100, MAX_PART_CHARGE = 4;

// pairs of opposite formal charges tried beyond the net charge
const MAX_PAIRS = 3;
class TooComplex extends Error {}

// Fixed form of a centre: { charge, double: terminal O with =O, minus: terminal O with O- } or null.
// sulfur4: a sulfur with three neighbours and terminal O gets the S(IV) form in place of S(VI).
function fixedForm(z, degree, terminalO, sulfur4 = false) {
  const others = degree - terminalO;
  if (z === 7) return degree === 3 && terminalO === 2 ? { charge: 1, double: 1, minus: 1 } : null;
  if (z === 15) {
    if (degree === 4 && terminalO >= 1) return { charge: 0, double: 1, minus: terminalO - 1 };
    return null;
  }
  if (z !== 16 || degree < 2) return null;
  if (!terminalO) return others === 2 ? { charge: 0, double: 0, minus: 0 } : others === 3 ? { charge: 1, double: 0, minus: 0 } : null;
  const valence = others + 2 * terminalO;
  if (sulfur4 && valence === 6 && degree === 3) return { charge: 0, double: 1, minus: terminalO - 1, alternative: true };
  if (valence === 4 || valence === 6) return { charge: 0, double: terminalO, minus: 0 };
  if (valence > 6 && valence - 6 <= terminalO) return { charge: 0, double: terminalO - (valence - 6), minus: valence - 6 };
  return null;
}

// Extra bond orders so that every atom's free valence is used. free: array (changed in place), open: list of
// [i, j, bondIndex] between atoms that are not fixed. Returns extra orders by bond index, or null.
function share(free, open, nAtoms, counter, single = null) {
  const extra = new Map(), around = Array.from({ length: nAtoms }, () => []);
  for (const e of open) { around[e[0]].push(e); around[e[1]].push(e); extra.set(e[2], 0); }
  // (bonds in single stay single bonds)
  const cap = e => (single && single.has(e[2]) ? 0 : Math.min(2 - extra.get(e[2]), free[e[0]], free[e[1]]));
  const add = (e, k) => { extra.set(e[2], extra.get(e[2]) + k); free[e[0]] -= k; free[e[1]] -= k; };
  const atoms = [...new Set(open.flatMap(e => [e[0], e[1]]))];
  if (free.some((f, i) => f > 0 && !around[i].length)) return null;
  function solve() {
    if (++counter.steps > STEP_LIMIT || (counter.steps % 256 === 0 && now() > counter.deadline)) throw new TooComplex();
    const undo = [];
    const rollback = () => { for (let k = undo.length - 1; k >= 0; k--) add(undo[k][0], -undo[k][1]); };
    // propagation: an atom whose free valence equals what its bonds can still take uses all of it
    let changed = true;
    while (changed) {
      changed = false;
      for (const i of atoms) {
        if (free[i] <= 0) continue;
        let room = 0; for (const e of around[i]) room += Math.max(0, cap(e));
        if (room < free[i]) { rollback(); return false; }
        if (room === free[i]) for (const e of around[i]) { const c = cap(e); if (c > 0) { add(e, c); undo.push([e, c]); changed = true; } }
      }
    }
    // branch on the atom with free valence and the fewest bonds that can take more
    let pick = -1, best = Infinity;
    for (const i of atoms) if (free[i] > 0) { const n = around[i].filter(e => cap(e) > 0).length; if (n < best) { best = n; pick = i; } }
    if (pick < 0) { if (free.every(f => f === 0)) return true; rollback(); return false; }
    for (const e of around[pick]) {
      if (cap(e) <= 0) continue;
      add(e, 1);
      if (solve()) return true;
      add(e, -1);
    }
    rollback();
    return false;
  }
  return solve() ? extra : null;
}

function angle(a, c, b) {
  const u = [a.x - c.x, a.y - c.y, a.zc - c.zc], v = [b.x - c.x, b.y - c.y, b.zc - c.zc];
  const n = Math.hypot(...u) * Math.hypot(...v);
  if (n < 1e-12) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / n))) * 180 / Math.PI;
}

// True when every sp atom of B, C, N, O is nearly linear and every sp2 one with three neighbours nearly planar.
// Terminal O (or S) atoms on the same atom that are either double bonded (X=O) or single bonded with charge -1 (X-O-),
// as in a carboxylate, carbonate, nitro group or sulfonate, are equivalent forms: the double bonds go to the shortest
// bonds, so that a C=O is not placed on the longer C-O of a structure that is not symmetric.
function shortestDoubles(atoms, bonds, orders, charges) {
  const ends = new Map();
  bonds.forEach(([i, j], k) => { for (const [c, t] of [[i, j], [j, i]]) { if (!ends.has(c)) ends.set(c, []); ends.get(c).push([t, k]); } });
  const degree = i => ends.get(i)?.length || 0;
  for (const [c, list] of ends) for (const z of [8, 16]) {
    const group = list.filter(([t, k]) => atoms[t].z === z && degree(t) === 1 && ((orders[k] === 2 && !charges[t]) || (orders[k] === 1 && charges[t] === -1)));
    const doubles = group.filter(([, k]) => orders[k] === 2).length;
    if (group.length < 2 || !doubles || doubles === group.length) continue;
    const length = t => Math.hypot(atoms[t].x - atoms[c].x, atoms[t].y - atoms[c].y, atoms[t].zc - atoms[c].zc);
    group.sort((p, q) => length(p[0]) - length(q[0])).forEach(([t, k], m) => { orders[k] = m < doubles ? 2 : 1; charges[t] = m < doubles ? 0 : -1; });
  }
}

// longBonds: when given (a Set), the multiple bonds that are too long are added to it.
function fitsShape(atoms, bonds, orders, charges, longBonds = null) {
  const nb = atoms.map(() => []);
  bonds.forEach(([i, j], k) => { nb[i].push([j, orders[k]]); nb[j].push([i, orders[k]]); });
  const long = bonds.map((b, k) => k).filter(k => {
    const [i, j] = bonds[k];
    const a = atoms[i], b = atoms[j];
    if (orders[k] < 2 || !LENGTH_CHECKED.has(a.z) || !LENGTH_CHECKED.has(b.z)) return false;
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc), single = covalentRadius(a.z) + covalentRadius(b.z);
    if (orders[k] === 2 && a.z + b.z === 14 && a.z !== b.z) { const o = a.z === 8 ? i : j; if (nb[o].length === 1 && !charges[o] && d >= CO_DOUBLE_MAX) return true; }
    return d >= single * (orders[k] === 3 ? TRIPLE_MAX : DOUBLE_MAX);
  });
  if (longBonds) for (const k of long) longBonds.add(k);
  if (long.length) return false;
  return atoms.every((a, c) => {
    if (!SHAPE_CHECKED.has(a.z)) return true;
    const list = nb[c], triple = list.filter(x => x[1] === 3).length, double = list.filter(x => x[1] === 2).length;
    if ((triple || double >= 2) && list.length === 2) return angle(atoms[list[0][0]], a, atoms[list[1][0]]) >= SP_MIN_ANGLE;
    // (a carbocation with three single bonds is planar too: a tetrahedral carbon that lost an H is not C+)
    if ((double === 1 && triple === 0 && list.length === 3) || (a.z === 6 && charges[c] > 0 && !double && !triple && list.length === 3)) {
      const [p, q, r] = list.map(x => atoms[x[0]]);
      return angle(p, a, q) + angle(q, a, r) + angle(p, a, r) >= SP2_MIN_ANGLE_SUM;
    }
    return true;
  });
}

const combinations = function* (items, k, start = 0, chosen = []) {
  if (chosen.length === k) { yield chosen; return; }
  for (let i = start; i <= items.length - (k - chosen.length); i++) yield* combinations(items, k, i + 1, [...chosen, items[i]]);
};

// atoms: [{ z, x, y, zc }], bonds: [[i, j]] (from findBonds). Returns
//   { ok: true, orders: [1|2|3 per bond], charges: [per atom], ions?: [indices of the ions] }
//   { ok: false, reason: 'openShell' | 'oddElectrons' | 'element' | 'hydrogen' | 'valence' | 'noStructure' | 'shape' |
//     'tooComplex' | 'overlap' | 'fragments', sym? }
// Metals of groups 1 and 2 (IONIC) are cations (K+, Mg2+) with no bonds (findBonds gives their contacts separately), and
// a halogen atom without bonds is a halide ion (Cl-): the bond orders are found for the other atoms, with the charge of
// the ions taken from the total charge.
export function perceiveBondOrders(atoms, bonds, charge = 0, mult = 1) {
  deadline = now() + TIME_LIMIT;
  for (let i = 0; i < atoms.length; i++) for (let j = i + 1; j < atoms.length; j++) {
    const a = atoms[i], b = atoms[j];
    if (Math.abs(a.x - b.x) < OVERLAP && Math.abs(a.y - b.y) < OVERLAP && Math.abs(a.zc - b.zc) < OVERLAP && Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc) < OVERLAP) return { ok: false, reason: 'overlap' };
  }
  const bonded = new Set(bonds.flat());
  const ionCharge = (a, i) => IONIC.get(a.z) ?? (HALOGEN.has(a.z) && !bonded.has(i) ? -1 : null);
  if (!atoms.some((a, i) => ionCharge(a, i) != null)) return perceiveCovalent(atoms, bonds, charge, mult);
  if (!Number.isInteger(charge)) return { ok: false, reason: 'noStructure' };
  const keep = [], place = new Map();
  atoms.forEach((a, i) => { if (ionCharge(a, i) == null) { place.set(i, keep.length); keep.push(i); } });
  if (bonds.some(([i, j]) => !place.has(i) || !place.has(j))) return { ok: false, reason: 'noStructure' };
  const ions = atoms.reduce((s, a, i) => s + (ionCharge(a, i) || 0), 0);
  // ions only (Na+, Cl-, NaCl, MgCl2): no bonds, when their charges make up the total charge
  if (!keep.length) {
    if (mult !== 1) return { ok: false, reason: 'openShell' };
    if ((atoms.reduce((s, a) => s + a.z, 0) - charge) % 2) return { ok: false, reason: 'oddElectrons' };
    return ions === charge ? { ok: true, orders: [], charges: atoms.map((a, i) => ionCharge(a, i)), ions: atoms.map((a, i) => i) } : { ok: false, reason: 'noStructure' };
  }
  const r = perceiveCovalent(keep.map(i => atoms[i]), bonds.map(([i, j]) => [place.get(i), place.get(j)]), charge - ions, mult);
  if (!r.ok) return r;
  return { ok: true, orders: r.orders, charges: atoms.map((a, i) => (place.has(i) ? r.charges[place.get(i)] : ionCharge(a, i))), ions: atoms.map((a, i) => i).filter(i => !place.has(i)) };
}

function perceiveCovalent(atoms, bonds, charge, mult) {
  const n = atoms.length;
  if (!Number.isInteger(charge) || !Number.isInteger(mult)) return { ok: false, reason: 'noStructure' };
  if (mult !== 1) return { ok: false, reason: 'openShell' };
  const bad = atoms.find(a => !SUPPORTED.has(a.z));
  if (bad) return { ok: false, reason: 'element', sym: bad.sym };
  if ((atoms.reduce((s, a) => s + a.z, 0) - charge) % 2) return { ok: false, reason: 'oddElectrons' };
  const nb = atoms.map(() => []);
  bonds.forEach(([i, j], k) => { nb[i].push([j, k]); nb[j].push([i, k]); });
  const degree = nb.map(l => l.length);
  if (atoms.some((a, i) => a.z === 1 && degree[i] !== 1)) return { ok: false, reason: 'hydrogen' };
  if (atoms.some((a, i) => degree[i] === 0) && n > 1) return { ok: false, reason: 'noStructure' };
  // fragments: the charge of each is not known, only the total. Every fragment is tried with each charge; the
  // charges that add up to the total with the smallest sum of their sizes are used. When two ways tie (sulfite with
  // N2 at -2: SO3 2- with N2, or SO3 with N2 2-), the structure is refused.
  const part = atoms.map(() => -1); let parts = 0;
  for (let i = 0; i < n; i++) if (part[i] < 0) { const stack = [i]; part[i] = parts; while (stack.length) { const c = stack.pop(); for (const [j] of nb[c]) if (part[j] < 0) { part[j] = parts; stack.push(j); } } parts++; }
  if (parts >= 2 && parts <= MAX_PARTS) return byFragments(atoms, bonds, charge, part, parts);
  // more parts than that: only when the total charge is 0 and every part is a neutral molecule (the one way with no
  // charges); otherwise which parts carry the charge is not worked out
  if (parts > MAX_PARTS) {
    if (charge !== 0) return { ok: false, reason: 'fragments' };
    const r = byFragments(atoms, bonds, 0, part, parts, true);
    return r.ok ? r : { ok: false, reason: r.reason === 'tooComplex' ? 'tooComplex' : r.reason === 'valence' || r.reason === 'shape' ? r.reason : 'tooComplex', ...(r.sym ? { sym: r.sym } : {}) };
  }
  return wholeStructure(atoms, bonds, charge, nb, degree);
}

function wholeStructure(atoms, bonds, charge, nb, degree) {
  let first = assign(atoms, bonds, charge, nb, degree, false);
  if (!first.ok && first.reason === 'noStructure' && first.sulfur4) { const second = assign(atoms, bonds, charge, nb, degree, true); if (second.ok) first = second; }
  // a charged carbon beside a sulfur with two neighbours and no terminal O, which was kept S(II): tried again with that
  // sulfur free to be S+ (a thiopyrylium ion is written with S+, not with C+)
  if (first.ok && first.charges.some((q, i) => q && atoms[i].z === 6) && atoms.some((a, i) => a.z === 16 && degree[i] === 2 && !first.charges[i])) {
    const second = assign(atoms, bonds, charge, nb, degree, false, true);
    if (second.ok && second.charges.filter((q, i) => q && atoms[i].z === 6).length < first.charges.filter((q, i) => q && atoms[i].z === 6).length) return second;
  }
  return first;
}

// neutralOnly: every fragment uncharged, or no structure.
function byFragments(atoms, bonds, charge, part, parts, neutralOnly = false) {
  const groups = Array.from({ length: parts }, () => []);
  atoms.forEach((a, i) => groups[part[i]].push(i));
  const frags = groups.map(g => {
    const place = new Map(g.map((i, k) => [i, k])), sub = g.map(i => atoms[i]);
    const subBonds = [], index = [];
    bonds.forEach(([i, j], k) => { if (place.has(i) && place.has(j)) { subBonds.push([place.get(i), place.get(j)]); index.push(k); } });
    const nb = sub.map(() => []);
    subBonds.forEach(([i, j], k) => { nb[i].push([j, k]); nb[j].push([i, k]); });
    return { g, index, sub, subBonds, nb, degree: nb.map(l => l.length), electrons: sub.reduce((t, a) => t + a.z, 0), out: new Map() };
  });
  // the result of a fragment with charge q, worked out only when a sum of charges needs it, so that charged states
  // that are not needed (a neutral molecule beside another one) cost no time
  const state = (k, q) => {
    const f = frags[k];
    if (!f.out.has(q)) f.out.set(q, (f.electrons - q) % 2 ? { ok: false } : wholeStructure(f.sub, f.subBonds, q, f.nb, f.degree));
    return f.out.get(q);
  };
  // the ways to give each fragment a charge that add up to the total, by the sum of their sizes, smallest first: the
  // first sum with a way decides (one way: that one; several: the charges are not known)
  if (neutralOnly) {
    const orders = bonds.map(() => 1), charges = atoms.map(() => 0);
    for (let k = 0; k < parts; k++) {
      const x = state(k, 0); if (!x.ok) return x.reason ? x : { ok: false, reason: 'noStructure' };
      frags[k].index.forEach((b, m) => { orders[b] = x.orders[m]; }); frags[k].g.forEach((i, m) => { charges[i] = x.charges[m]; });
    }
    return { ok: true, orders, charges };
  }
  let complex = false;
  for (let size = Math.abs(charge); size <= parts * MAX_PART_CHARGE; size++) {
    const found = [];
    const walk = (k, left, budget, chosen) => {
      if (complex || found.length > 1) return;
      if (now() > deadline) { complex = true; return; }
      if (k === parts) { if (left === 0 && budget === 0) found.push([...chosen]); return; }
      for (let a = 0; a <= Math.min(budget, MAX_PART_CHARGE); a++) for (const q of a ? [a, -a] : [0]) {
        // the fragments after this one must still be able to make up the rest of the charge and of the size
        if (Math.abs(left - q) > budget - a || (parts - k - 1) * MAX_PART_CHARGE < budget - a) continue;
        const r = state(k, q);
        if (r.reason === 'tooComplex') { complex = true; return; }
        if (r.ok) walk(k + 1, left - q, budget - a, [...chosen, q]);
      }
    };
    walk(0, charge, size, []);
    if (complex) return { ok: false, reason: 'tooComplex' };
    if (found.length > 1) return { ok: false, reason: 'fragments' };
    if (found.length === 1) {
      const pick = found[0], orders = bonds.map(() => 1), charges = atoms.map(() => 0);
      frags.forEach((f, k) => { const x = f.out.get(pick[k]); f.index.forEach((b, m) => { orders[b] = x.orders[m]; }); f.g.forEach((i, m) => { charges[i] = x.charges[m]; }); });
      return { ok: true, orders, charges };
    }
  }
  // no way: the reason of a fragment that has no charge at all that fits
  for (let k = 0; k < parts; k++) {
    let reason = null, any = false;
    for (let q = -MAX_PART_CHARGE; q <= MAX_PART_CHARGE; q++) {
      const r = state(k, q);
      if (r.reason === 'tooComplex') return { ok: false, reason: 'tooComplex' };
      if (r.ok) any = true; else if (r.reason === 'valence' || r.reason === 'shape') reason ??= r;
    }
    if (!any) return reason || { ok: false, reason: 'noStructure' };
  }
  return { ok: false, reason: 'noStructure' };
}

// Steps 1 to 3 of perceiveBondOrders; sulfur4: the S(IV) form for sulfur with three neighbours (see fixedForm).
// A failed result has sulfur4: true when such a sulfur took the S(VI) form, so that the other form can be tried.
// freeS: a sulfur with two neighbours and no terminal O is not fixed as S(II) and may be S+ (not S(IV) or S(VI)).
function assign(atoms, bonds, charge, nb, degree, sulfur4, freeS = false) {
  const plainS = i => freeS && atoms[i].z === 16 && degree[i] === 2 && !nb[i].some(([j]) => atoms[j].z === 8 && degree[j] === 1);
  const n = atoms.length;
  let couldBeSulfur4 = false;
  const orders = bonds.map(() => 1), charges = atoms.map(() => 0), done = atoms.map(() => false);
  // 1. fixed groups
  atoms.forEach((a, c) => {
    if (done[c]) return;
    const terminal = nb[c].filter(([j]) => atoms[j].z === 8 && degree[j] === 1 && !done[j]);
    const form = plainS(c) ? null : fixedForm(a.z, degree[c], terminal.length, sulfur4);
    if (!form) return;
    if (!sulfur4 && fixedForm(a.z, degree[c], terminal.length, true)?.alternative) couldBeSulfur4 = true;
    done[c] = true; charges[c] = form.charge;
    terminal.forEach(([j, k], t) => { done[j] = true; if (t < form.double) orders[k] = 2; else if (t < form.double + form.minus) charges[j] = -1; else orders[k] = 1; });
  });
  const fixedCharge = charges.reduce((s, q) => s + q, 0);

  // 2. the rest: free valence shared out as extra bond orders, trying charged atoms when needed
  const open = [];
  bonds.forEach(([i, j], k) => { if (!done[i] && !done[j]) open.push([i, j, k]); });
  const rest = atoms.map((a, i) => i).filter(i => !done[i]);
  const plus = i => (PLUS5.has(atoms[i].z) && degree[i] === 4 ? 5 : PLUS[atoms[i].z]);
  const valenceOf = (i, q) => (q === 0 ? NEUTRAL[atoms[i].z] : q > 0 ? plus(i) : MINUS[atoms[i].z]);
  // atoms that must be charged: more bonds than the neutral valence allows (ammonium N+, borate B-, oxonium O+)
  const forced = new Map();
  for (const i of rest) {
    const z = atoms[i].z;
    if (degree[i] <= NEUTRAL[z] || (plainS(i) ? [] : higherOf(atoms, nb, i)).some(v => v >= degree[i])) continue;
    if (PLUS[z] != null && degree[i] <= PLUS[z]) forced.set(i, 1);
    else if (MINUS[z] != null && degree[i] <= MINUS[z]) forced.set(i, -1);
    else return { ok: false, reason: 'valence', sym: atoms[i].sym };
  }
  const left = charge - fixedCharge - [...forced.values()].reduce((s, q) => s + q, 0);
  // within an element: a negative charge on the atom with the fewest neighbours first (the end N of an azide),
  // a positive one on the atom with the most
  const plusSites = PLUS_ORDER.flatMap(z => rest.filter(i => atoms[i].z === z && !forced.has(i) && (HALOGEN.has(z) ? degree[i] === 2 : degree[i] <= plus(i))).sort((p, q) => degree[q] - degree[p]));
  const minusSites = MINUS_ORDER.flatMap(z => rest.filter(i => atoms[i].z === z && !forced.has(i) && degree[i] <= MINUS[z]).sort((p, q) => degree[p] - degree[q]));
  const counter = { steps: 0, deadline };
  // uncharged atoms that may take a higher valence: every choice is tried, the lowest total first
  const choosers = rest.filter(i => HIGHER[atoms[i].z]);
  // bonds kept single in a second search (see below)
  let single = null;
  const attempt = extraCharges => {
    const q = new Map(forced); for (const [i, s] of extraCharges) q.set(i, s);
    const base = atoms.map(() => 0);
    for (const i of rest) { const v = valenceOf(i, q.get(i) || 0); if (v == null) return null; base[i] = v; }
    const options = choosers.filter(i => !q.get(i)).map(i => [base[i], ...(plainS(i) ? [] : higherOf(atoms, nb, i))].filter(v => v >= degree[i]));
    let choices = [[]];
    for (const o of options) { if (!o.length) return null; choices = choices.flatMap(c => o.map(v => [...c, v])); if (choices.length > CHOICE_LIMIT) { choices = [options.map(x => x[0])]; break; } }
    choices.sort((a, b) => a.reduce((s, v) => s + v, 0) - b.reduce((s, v) => s + v, 0));
    const who = choosers.filter(i => !q.get(i));
    for (const c of choices) {
      if (++counter.steps > STEP_LIMIT || now() > counter.deadline) throw new TooComplex();
      const free = atoms.map(() => 0), v = base.slice();
      who.forEach((i, k) => { v[i] = c[k]; });
      let bad = false;
      for (const i of rest) { free[i] = v[i] - degree[i]; if (free[i] < 0) bad = true; }
      if (bad || free.reduce((s, f) => s + f, 0) % 2) continue;
      const extra = share(free, open, n, counter, single);
      if (extra) return { extra, q };
    }
    return null;
  };
  // With pairs of charges added beyond the net charge, a charged carbon must be bonded to an atom of the opposite charge
  // other than carbon (isocyanide, CO, ylide, carbene adduct): otherwise a structure missing two H atoms would be read as
  // a zwitterion with C+ and C- (or O-) apart. Carbons that carry the net charge itself need no partner.
  const carbonsPaired = (P, M) => {
    const q = new Map(); charges.forEach((v, i) => { if (v) q.set(i, v); });
    for (const [i, v] of forced) q.set(i, v);
    for (const i of P) q.set(i, 1); for (const i of M) q.set(i, -1);
    // (up to |left| carbons of the sign of the net charge carry it, as the acetylide of -C≡C-CH2-N+≡C- does)
    let net = Math.abs(left);
    // (the partner is not a carbon: a chain C+-C--C+-C- is not a molecule missing H atoms)
    for (const [i, v] of q) if (atoms[i].z === 6 && !nb[i].some(([j]) => (q.get(j) || 0) * v < 0 && atoms[j].z !== 6)) { if (v * left > 0 && net > 0) net--; else return false; }
    return true;
  };
  // fewest charges first: |left| of one sign, then one, two or three more pairs of opposite charges (a molecule
  // with several charge-separated groups, such as two isocyanides); every try counts toward the step limit
  const search = maxPairs => {
    for (let pairs = 0; pairs <= maxPairs; pairs++) {
      const nPlus = Math.max(left, 0) + pairs, nMinus = Math.max(-left, 0) + pairs;
      if (nPlus > plusSites.length || nMinus > minusSites.length) continue;
      for (const P of combinations(plusSites, nPlus)) {
        for (const M of combinations(minusSites, nMinus)) {
          if (P.some(i => M.includes(i))) continue;
          if (++counter.steps > STEP_LIMIT) throw new TooComplex();
          if (pairs && !carbonsPaired(P, M)) continue;
          const r = attempt([...P.map(i => [i, 1]), ...M.map(i => [i, -1])]);
          if (r) return { ...r, pairs };
        }
      }
    }
    return null;
  };
  try {
    let found = search(MAX_PAIRS);
    if (!found) return { ok: false, reason: 'noStructure', sulfur4: couldBeSulfur4 };
    // (a search again does not put a charge on more carbon atoms than the first structure: not C+ in a pyrylium ring
    // whose C=O+ is long in a force-field geometry)
    const chargedC = f => [...f.q].filter(([i, v]) => v && atoms[i].z === 6).length, firstC = chargedC(found);
    for (;;) {
      if (chargedC(found) > firstC) return { ok: false, reason: 'shape' };
      const o = orders.slice(), c = charges.slice();
      for (const [k, e] of found.extra) o[k] = 1 + e;
      for (const [i, v] of found.q) c[i] = v;
      shortestDoubles(atoms, bonds, o, c);
      const long = new Set();
      if (fitsShape(atoms, bonds, o, c, long)) return { ok: true, orders: o, charges: c };
      // a multiple bond too long for one (another Kekulé form puts it on the shorter bonds: a porphyrin from a force
      // field): searched again with those bonds kept single, with no more pairs of charges than the first structure
      // (not C+ and C- in place of a long C=C)
      const more = [...long].filter(k => !single?.has(k));
      if (!more.length) return { ok: false, reason: 'shape' };
      single = new Set([...(single || []), ...more]);
      found = search(found.pairs);
      if (!found) return { ok: false, reason: 'shape' };
    }
  } catch (e) {
    if (e instanceof TooComplex) return { ok: false, reason: 'tooComplex' };
    throw e;
  }
}

// Compares the result of perceiveBondOrders with the bond table and formal charges written in a MOL/SDF or MOL2 file
// (input: { bonds: [[i, j, type]], charges: [per atom], unchecked }; type 1-3, 4 aromatic; atoms: the atoms, for their elements). The file's table is not
// used for the output; a result that contradicts it is refused. What is not a contradiction:
//   - Kekulé forms of a ring: for each atom the sum of bond orders and the formal charge are compared; an aromatic
//     (type 4) bond must be single or double, and the other bonds of an atom with aromatic bonds must be as written;
//   - another form of a group of terminal atoms on one centre (carboxylate with =O on the other O, N(=O)=O for
//     N+(=O)O-, S=O for S+-O-): the group (centre and its terminal atoms other than H) has the same total charge and
//     the centre's other bonds are as written;
//   - a bond to a metal of IONIC written in the file (some programs write K-O as a bond): it is left out, and the atom
//     at its other end is compared by its other bonds only (not by its charge).
// Returns null when they agree, otherwise { reason, ... } for the message:
//   inputRadical (radicals written in the file), inputUnchecked (bond types other than 1-4, or bonds to atoms not read), inputBond { a, b, missing } (a bond only
//   in the file, or only in the bonds found from distances), inputCharge { total, written }, inputAtomCharge { a,
//   written, found }, inputOrder { a, b, written, found }.
export function checkInputBonds(bonds, input, result, charge, atoms = []) {
  if (!input) return null;
  // radicals written in the file (M  RAD, RAD=, charge code 4): a closed-shell bond table would lose them
  if (input.radicals) return { reason: 'inputRadical' };
  if (input.unchecked) return { reason: 'inputUnchecked' };
  // (only a metal of IONIC: a bond written to a halogen that was taken for a halide ion, C-Cl stretched to 2.4 Å, is
  // compared as any other bond)
  const ionic = i => (result.ions || []).includes(i) && IONIC.has(atoms[i]?.z);
  const metalBond = input.bonds.filter(([i, j]) => ionic(i) || ionic(j)), loose = new Set(metalBond.flatMap(([i, j]) => [i, j]));
  if (metalBond.length) input = { ...input, bonds: input.bonds.filter(([i, j]) => !ionic(i) && !ionic(j)) };
  const key = (i, j) => (i < j ? `${i} ${j}` : `${j} ${i}`);
  const written = new Map(input.bonds.map(([i, j, t]) => [key(i, j), t]));
  const found = new Map(bonds.map(([i, j], k) => [key(i, j), k]));
  for (const [i, j] of input.bonds) if (!found.has(key(i, j))) return { reason: 'inputBond', a: i, b: j, missing: true };
  for (const [i, j] of bonds) if (!written.has(key(i, j))) return { reason: 'inputBond', a: i, b: j, missing: false };
  // charges: null when the file has no formal charges (a MOL2 file without UNITY_ATOM_ATTR); only bond orders are compared
  const total = input.charges ? input.charges.reduce((x, y) => x + y, 0) : charge;
  if (total !== charge) return { reason: 'inputCharge', total: charge, written: total };
  const n = result.charges.length, sumIn = Array(n).fill(0), sumOut = Array(n).fill(0), aromatic = Array(n).fill(false);
  const order = (i, j) => result.orders[found.get(key(i, j))];
  const nb = Array.from({ length: n }, () => []);
  for (const [i, j, t] of input.bonds) {
    nb[i].push(j); nb[j].push(i);
    const o = order(i, j);
    if (t === 4) { aromatic[i] = aromatic[j] = true; if (o > 2) return { reason: 'inputOrder', a: i, b: j, written: 4, found: o }; continue; }
    sumIn[i] += t; sumIn[j] += t; sumOut[i] += o; sumOut[j] += o;
  }
  const differs = ([i, j, t]) => t !== 4 && t !== order(i, j);
  const orderError = b => ({ reason: 'inputOrder', a: b[0], b: b[1], written: b[2], found: order(b[0], b[1]) });
  // the bonds other than aromatic ones of an atom with aromatic bonds are compared one by one
  { const b = input.bonds.find(x => (aromatic[x[0]] || aromatic[x[1]]) && differs(x)); if (b) return orderError(b); }
  // the charge of an atom as written; an atom bonded to a metal in the file (K-O) may carry the charge that the metal's
  // bond stands for (K+ O-), and the metal's charge is not compared
  // (not when the metal is written with its charge, K+ bonded to O-: then the O carries its own charge)
  const metalBonds = i => metalBond.filter(b => (b[0] === i || b[1] === i) && !(input.charges && input.charges[b[0] === i ? b[1] : b[0]] > 0)).length;
  const qIn = i => (input.charges ? input.charges[i] - metalBonds(i) : result.charges[i]);
  const chargeOk = i => ionic(i) || qIn(i) === result.charges[i] || (input.charges && input.charges[i] === result.charges[i]);
  const bad = i => !aromatic[i] && (sumIn[i] !== sumOut[i] || !chargeOk(i));
  // a usual valence for the written charge (a nitro N written as N(=O)=O has 5)
  const usual = i => {
    const e = atoms[i]?.z, q = qIn(i), v = sumIn[i];
    if (e == null || aromatic[i]) return false;
    // (a terminal halogen has valence 1)
    if (q === 0) return v === NEUTRAL[e] || (HALOGEN.has(e) && nb[i].length < 2 ? [] : HIGHER[e] || []).includes(v) || (e === 7 && v === 5);
    // the forms with charges in place of double bonds that PubChem writes: S2+ and Se2+ with four single bonds
    // (sulfate, sulfone), Cl3+ with four (perchlorate)
    if ((e === 16 || e === 34) && q === 2) return v === 4;
    if (HALOGEN.has(e) && e !== 9 && q === 3) return v === 4;
    return q === 1 ? v === PLUS[e] : q === -1 ? v === MINUS[e] : false;
  };
  // groups of terminal atoms on a centre that are another form of the same group
  const same = new Set();
  const terminal = j => nb[j].length === 1 && result.charges.length > j;
  for (let c = 0; c < n; c++) {
    const T = nb[c].filter(terminal);
    if (!T.length || ![c, ...T].some(bad)) continue;
    const others = input.bonds.filter(([i, j]) => (i === c || j === c) && !T.includes(i === c ? j : i));
    const q = g => g.reduce((s, i) => s + i, 0);
    // (and the file's group is itself a usual structure: no carbene C=O for a CO whose H atoms are missing)
    if (others.every(x => !differs(x)) && [c, ...T].every(i => usual(i)) && q([c, ...T].map(qIn)) === q([c, ...T].map(i => result.charges[i]))) for (const i of [c, ...T]) same.add(i);
  }
  for (let i = 0; i < n; i++) {
    if (same.has(i) || aromatic[i] || sumIn[i] === sumOut[i]) continue;
    // name a bond of this atom whose order differs
    const b = input.bonds.find(x => (x[0] === i || x[1] === i) && differs(x) && !(same.has(x[0]) && same.has(x[1])));
    if (b) return orderError(b);
  }
  if (input.charges) for (let i = 0; i < n; i++) if (!same.has(i) && !chargeOk(i)) return { reason: 'inputAtomCharge', a: i, written: input.charges[i], found: result.charges[i] };
  return null;
}

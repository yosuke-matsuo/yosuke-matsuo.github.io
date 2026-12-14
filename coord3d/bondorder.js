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

import { covalentRadius } from './elements.js?v=20261214-17';
import { IONIC } from './analyze.js?v=20261214-17';

const SUPPORTED = new Set([1, 5, 6, 7, 8, 9, 14, 15, 16, 17, 34, 35, 53]);
const NEUTRAL = { 1: 1, 5: 3, 6: 4, 7: 3, 8: 2, 9: 1, 14: 4, 15: 3, 16: 2, 17: 1, 34: 2, 35: 1, 53: 1 };
// valence with a formal charge of +1 / -1 (undefined: not tried)
const PLUS = { 6: 3, 7: 4, 8: 3, 15: 4, 16: 3, 34: 3 };
const MINUS = { 5: 4, 6: 3, 7: 2, 8: 1, 16: 1, 34: 1 };
// higher valences of uncharged atoms (P=O, S=O, sulfoximine S=N, P=S, I(III)); tried lowest first
const HIGHER = { 15: [5], 16: [4, 6], 34: [4, 6], 17: [3, 5, 7], 35: [3, 5, 7], 53: [3, 5, 7] };
const CHOICE_LIMIT = 729;
// order in which charges are tried: heteroatoms before carbon
const PLUS_ORDER = [7, 15, 16, 34, 8, 6], MINUS_ORDER = [8, 16, 34, 7, 5, 6];
const SHAPE_CHECKED = new Set([5, 6, 7, 8]);
const SP_MIN_ANGLE = 150, SP2_MIN_ANGLE_SUM = 340;
const LENGTH_CHECKED = new Set([6, 7, 8]), DOUBLE_MAX = 1, TRIPLE_MAX = 0.85;
const STEP_LIMIT = 400000;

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
function share(free, open, nAtoms, counter) {
  const extra = new Map(), around = Array.from({ length: nAtoms }, () => []);
  for (const e of open) { around[e[0]].push(e); around[e[1]].push(e); extra.set(e[2], 0); }
  const cap = e => Math.min(2 - extra.get(e[2]), free[e[0]], free[e[1]]);
  const add = (e, k) => { extra.set(e[2], extra.get(e[2]) + k); free[e[0]] -= k; free[e[1]] -= k; };
  const atoms = [...new Set(open.flatMap(e => [e[0], e[1]]))];
  if (free.some((f, i) => f > 0 && !around[i].length)) return null;
  function solve() {
    if (++counter.steps > STEP_LIMIT) throw new TooComplex();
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
function fitsShape(atoms, bonds, orders) {
  const nb = atoms.map(() => []);
  bonds.forEach(([i, j], k) => { nb[i].push([j, orders[k]]); nb[j].push([i, orders[k]]); });
  const tooLong = bonds.some(([i, j], k) => {
    const a = atoms[i], b = atoms[j];
    if (orders[k] < 2 || !LENGTH_CHECKED.has(a.z) || !LENGTH_CHECKED.has(b.z)) return false;
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc), single = covalentRadius(a.z) + covalentRadius(b.z);
    return d >= single * (orders[k] === 3 ? TRIPLE_MAX : DOUBLE_MAX);
  });
  if (tooLong) return false;
  return atoms.every((a, c) => {
    if (!SHAPE_CHECKED.has(a.z)) return true;
    const list = nb[c], triple = list.filter(x => x[1] === 3).length, double = list.filter(x => x[1] === 2).length;
    if ((triple || double >= 2) && list.length === 2) return angle(atoms[list[0][0]], a, atoms[list[1][0]]) >= SP_MIN_ANGLE;
    if (double === 1 && triple === 0 && list.length === 3) {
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
//   { ok: true, orders: [1|2|3 per bond], charges: [per atom], ions?: [indices of the metal cations] }
//   { ok: false, reason: 'openShell' | 'oddElectrons' | 'element' | 'hydrogen' | 'valence' | 'noStructure' | 'shape' | 'tooComplex', sym? }
// Metals of groups 1 and 2 (IONIC) are cations (K+, Mg2+) with no bonds (findBonds gives their contacts separately):
// the bond orders are found for the other atoms, with the charge of the cations taken from the total charge.
export function perceiveBondOrders(atoms, bonds, charge = 0, mult = 1) {
  if (!atoms.some(a => IONIC.has(a.z))) return perceiveCovalent(atoms, bonds, charge, mult);
  if (!Number.isInteger(charge)) return { ok: false, reason: 'noStructure' };
  const keep = [], place = new Map();
  atoms.forEach((a, i) => { if (!IONIC.has(a.z)) { place.set(i, keep.length); keep.push(i); } });
  if (!keep.length || bonds.some(([i, j]) => !place.has(i) || !place.has(j))) return { ok: false, reason: 'noStructure' };
  const ions = atoms.reduce((s, a) => s + (IONIC.get(a.z) || 0), 0);
  const r = perceiveCovalent(keep.map(i => atoms[i]), bonds.map(([i, j]) => [place.get(i), place.get(j)]), charge - ions, mult);
  if (!r.ok) return r;
  return { ok: true, orders: r.orders, charges: atoms.map((a, i) => (place.has(i) ? r.charges[place.get(i)] : IONIC.get(a.z))), ions: atoms.map((a, i) => i).filter(i => !place.has(i)) };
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
  const first = assign(atoms, bonds, charge, nb, degree, false);
  if (first.ok || first.reason !== 'noStructure' || !first.sulfur4) return first;
  const second = assign(atoms, bonds, charge, nb, degree, true);
  return second.ok ? second : first;
}

// Steps 1 to 3 of perceiveBondOrders; sulfur4: the S(IV) form for sulfur with three neighbours (see fixedForm).
// A failed result has sulfur4: true when such a sulfur took the S(VI) form, so that the other form can be tried.
function assign(atoms, bonds, charge, nb, degree, sulfur4) {
  const n = atoms.length;
  let couldBeSulfur4 = false;
  const orders = bonds.map(() => 1), charges = atoms.map(() => 0), done = atoms.map(() => false);
  // 1. fixed groups
  atoms.forEach((a, c) => {
    if (done[c]) return;
    const terminal = nb[c].filter(([j]) => atoms[j].z === 8 && degree[j] === 1 && !done[j]);
    const form = fixedForm(a.z, degree[c], terminal.length, sulfur4);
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
  const valenceOf = (i, q) => (q === 0 ? NEUTRAL[atoms[i].z] : q > 0 ? PLUS[atoms[i].z] : MINUS[atoms[i].z]);
  // atoms that must be charged: more bonds than the neutral valence allows (ammonium N+, borate B-, oxonium O+)
  const forced = new Map();
  for (const i of rest) {
    const z = atoms[i].z;
    if (degree[i] <= NEUTRAL[z] || (HIGHER[z] || []).some(v => v >= degree[i])) continue;
    if (PLUS[z] != null && degree[i] <= PLUS[z]) forced.set(i, 1);
    else if (MINUS[z] != null && degree[i] <= MINUS[z]) forced.set(i, -1);
    else return { ok: false, reason: 'valence', sym: atoms[i].sym };
  }
  const left = charge - fixedCharge - [...forced.values()].reduce((s, q) => s + q, 0);
  // within an element: a negative charge on the atom with the fewest neighbours first (the end N of an azide),
  // a positive one on the atom with the most
  const plusSites = PLUS_ORDER.flatMap(z => rest.filter(i => atoms[i].z === z && !forced.has(i) && degree[i] <= PLUS[z]).sort((p, q) => degree[q] - degree[p]));
  const minusSites = MINUS_ORDER.flatMap(z => rest.filter(i => atoms[i].z === z && !forced.has(i) && degree[i] <= MINUS[z]).sort((p, q) => degree[p] - degree[q]));
  const counter = { steps: 0 };
  // uncharged atoms that may take a higher valence: every choice is tried, the lowest total first
  const choosers = rest.filter(i => HIGHER[atoms[i].z]);
  const attempt = extraCharges => {
    const q = new Map(forced); for (const [i, s] of extraCharges) q.set(i, s);
    const base = atoms.map(() => 0);
    for (const i of rest) { const v = valenceOf(i, q.get(i) || 0); if (v == null) return null; base[i] = v; }
    const options = choosers.filter(i => !q.get(i)).map(i => [base[i], ...HIGHER[atoms[i].z]].filter(v => v >= degree[i]));
    let choices = [[]];
    for (const o of options) { if (!o.length) return null; choices = choices.flatMap(c => o.map(v => [...c, v])); if (choices.length > CHOICE_LIMIT) { choices = [options.map(x => x[0])]; break; } }
    choices.sort((a, b) => a.reduce((s, v) => s + v, 0) - b.reduce((s, v) => s + v, 0));
    const who = choosers.filter(i => !q.get(i));
    for (const c of choices) {
      const free = atoms.map(() => 0), v = base.slice();
      who.forEach((i, k) => { v[i] = c[k]; });
      let bad = false;
      for (const i of rest) { free[i] = v[i] - degree[i]; if (free[i] < 0) bad = true; }
      if (bad || free.reduce((s, f) => s + f, 0) % 2) continue;
      const extra = share(free, open, n, counter);
      if (extra) return { extra, q };
    }
    return null;
  };
  let found = null;
  try {
    // fewest charges first: |left| of one sign, then one, two or three more pairs of opposite charges (a molecule
    // with several charge-separated groups, such as two isocyanides); every try counts toward the step limit
    for (let pairs = 0; pairs <= MAX_PAIRS && !found; pairs++) {
      const nPlus = Math.max(left, 0) + pairs, nMinus = Math.max(-left, 0) + pairs;
      if (nPlus > plusSites.length || nMinus > minusSites.length) continue;
      outer: for (const P of combinations(plusSites, nPlus)) {
        for (const M of combinations(minusSites, nMinus)) {
          if (P.some(i => M.includes(i))) continue;
          if (++counter.steps > STEP_LIMIT) throw new TooComplex();
          const r = attempt([...P.map(i => [i, 1]), ...M.map(i => [i, -1])]);
          if (r) { found = r; break outer; }
        }
      }
    }
  } catch (e) {
    if (e instanceof TooComplex) return { ok: false, reason: 'tooComplex' };
    throw e;
  }
  if (!found) return { ok: false, reason: 'noStructure', sulfur4: couldBeSulfur4 };
  for (const [k, e] of found.extra) orders[k] = 1 + e;
  for (const [i, s] of found.q) charges[i] = s;
  if (!fitsShape(atoms, bonds, orders)) return { ok: false, reason: 'shape' };
  return { ok: true, orders, charges };
}

// Compares the result of perceiveBondOrders with the bond table and formal charges written in a MOL/SDF or MOL2 file
// (input: { bonds: [[i, j, type]], charges: [per atom], unchecked }; type 1-3, 4 aromatic). The file's table is not
// used for the output; a result that contradicts it is refused. Kekulé forms of a ring are not a contradiction:
// for each atom the sum of bond orders and the formal charge are compared, and atoms with aromatic (type 4) bonds
// only by charge (an aromatic bond must then be single or double).
// Returns null when they agree, otherwise { reason, ... } for the message:
//   inputUnchecked (bond types other than 1-4, or bonds to atoms not read), inputBond { a, b, missing } (a bond only
//   in the file, or only in the bonds found from distances), inputCharge { total, written }, inputAtomCharge { a,
//   written, found }, inputOrder { a, b, written, found }.
export function checkInputBonds(bonds, input, result, charge) {
  if (!input) return null;
  if (input.unchecked) return { reason: 'inputUnchecked' };
  // a bond to a metal of IONIC written in the file (some programs write K-O as a bond) is a contact here: it is left out,
  // and the atoms at its ends are compared only through the total charge
  const ionic = i => (result.ions || []).includes(i);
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
  for (const [i, j, t] of input.bonds) {
    const o = result.orders[found.get(key(i, j))];
    if (t === 4) { aromatic[i] = aromatic[j] = true; if (o > 2) return { reason: 'inputOrder', a: i, b: j, written: 4, found: o }; continue; }
    sumIn[i] += t; sumIn[j] += t; sumOut[i] += o; sumOut[j] += o;
  }
  for (let i = 0; i < n; i++) {
    if (aromatic[i] || loose.has(i) || sumIn[i] === sumOut[i]) continue;
    // name a bond of this atom whose order differs
    const b = input.bonds.find(([x, y, t]) => (x === i || y === i) && t !== 4 && t !== result.orders[found.get(key(x, y))]);
    if (b) return { reason: 'inputOrder', a: b[0], b: b[1], written: b[2], found: result.orders[found.get(key(b[0], b[1]))] };
  }
  if (input.charges) for (let i = 0; i < n; i++) if (!loose.has(i) && input.charges[i] !== result.charges[i]) return { reason: 'inputAtomCharge', a: i, written: input.charges[i], found: result.charges[i] };
  return null;
}

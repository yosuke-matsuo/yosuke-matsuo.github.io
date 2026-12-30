// Composition, molecular weight, bonds from distances, and checks of a structure read by parse.js.
import { SYMBOLS, covalentRadius, BOND_TOLERANCE, BOHR } from './elements.js?v=20261230-4';
import { ATOMIC_WEIGHTS } from './atomic-weights.js?v=20261230-4';

const ROUNDING = 1e-6; // angstrom: a distance at the limit is the same wherever the molecule is placed
export const CLOSE_LIMIT = 0.5; // angstrom: two atoms closer than this are reported
// Metals of groups 1 and 2 (Li, Na, K, Rb, Cs; Mg, Ca, Sr, Ba) with the charge of their ion: their contacts with other
// atoms are ionic (coordination of the cation, a cation-pi contact), not covalent bonds, and are drawn dashed
// the atoms a cation (of IONIC or RARE_EARTHS) is drawn in contact with: H, C, N, O, F, P, S, Cl, As, Se, Br, Te, I
const DONORS = new Set([1, 6, 7, 8, 9, 15, 16, 17, 33, 34, 35, 52, 53]);
// and with Si, Ge, Sn, Pb, Sb and Bi that have a lone pair or a negative charge: at most three bonds to nonmetals (a silyl or
// stannyl anion, a cluster such as Sn4 4-), not SiR4
const HEAVY_DONORS = new Set([14, 32, 50, 51, 82, 83]);
export const IONIC = new Map([[3, 1], [11, 1], [19, 1], [37, 1], [55, 1], [12, 2], [20, 2], [38, 2], [56, 2]]);
// Scandium, yttrium and the lanthanides (La to Lu): their bonds to ligands are mostly ionic too (Ln3+ coordinated by O
// and N), and are drawn as contacts like those of IONIC. Their charge is not fixed (Sm2+, Eu2+, Yb2+, Ce4+), so they are
// not ions of a known charge for the bond orders (bondorder.js leaves structures with them out).
export const RARE_EARTHS = new Set([21, 39, ...Array.from({ length: 15 }, (_, k) => 57 + k)]);
const isCation = z => IONIC.has(z) || RARE_EARTHS.has(z);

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
// Superposition of structure b onto structure a (Horn, J. Opt. Soc. Am. A 1987, 4, 629): the proper rotation and
// translation that give the least root-mean-square deviation over the atoms other than hydrogen (all atoms when there are
// only hydrogens). Only for the same elements in the same order; otherwise null.
export function superpose(a, b) {
  if (!a || !b || a.atoms.length !== b.atoms.length || !a.atoms.length || a.atoms.some((p, i) => p.z !== b.atoms[i].z)) return null;
  let use = a.atoms.map((p, i) => i).filter(i => a.atoms[i].z !== 1);
  if (!use.length) use = a.atoms.map((p, i) => i);
  const n = use.length, P = i => [a.atoms[i].x, a.atoms[i].y, a.atoms[i].zc], Q = i => [b.atoms[i].x, b.atoms[i].y, b.atoms[i].zc];
  const ca = [0, 0, 0], cb = [0, 0, 0];
  for (const i of use) { const p = P(i), q = Q(i); for (let k = 0; k < 3; k++) { ca[k] += p[k] / n; cb[k] += q[k] / n; } }
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let ga = 0, gb = 0;
  for (const i of use) {
    const p = P(i).map((v, k) => v - ca[k]), q = Q(i).map((v, k) => v - cb[k]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += q[r] * p[c];
    ga += p[0] ** 2 + p[1] ** 2 + p[2] ** 2; gb += q[0] ** 2 + q[1] ** 2 + q[2] ** 2;
  }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const { values, vectors } = jacobi4(N);
  let k = 0; for (let m = 1; m < 4; m++) if (values[m] > values[k]) k = m;
  const [w, x, y, z] = vectors.map(row => row[k]);
  const R = [[w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]];
  const rmsd = Math.sqrt(Math.max(0, (ga + gb - 2 * values[k]) / n));
  const place = q => { const d = [q.x - cb[0], q.y - cb[1], q.zc - cb[2]]; return R.map((row, r) => row[0] * d[0] + row[1] * d[1] + row[2] * d[2] + ca[r]); };
  return { rmsd, count: n, hydrogens: use.length === a.atoms.length && a.atoms.some(p => p.z === 1), atoms: b.atoms.map(q => { const [px, py, pz] = place(q); return { ...q, x: px, y: py, zc: pz }; }) };
}
// eigenvalues and eigenvectors (columns) of a symmetric 4 x 4 matrix (Jacobi rotations)
function jacobi4(m) {
  const A = m.map(r => [...r]), V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0; for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += A[p][q] ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { values: A.map((r, i) => r[i]), vectors: V };
}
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

// Bonds between two light atoms that are longer than 1.2 x (sum of the covalent radii), with the longest one in angstrom.
// H-H: the radius of H (0.31 A) puts the limit at 0.744 A, hardly above H2 (0.741 A); H2 from most calculations (0.745 to
// 0.77 A) and an H2 ligand on a metal (0.8 to 1.0 A) are longer, the H atoms of a dihydride are 1.5 A or more apart.
// F-F: 1.41 A in F2 (1.24 x). F-H: 1.14 A in the hydrogen difluoride ion F-H-F- (1.30 x), 1.5 A or more in a hydrogen bond.
// Only when neither atom is bonded to a nonmetal other than these two elements: an H on C and an F on C as near as this are two
// parts of a structure that was read or built wrongly.
const LONG_PAIRS = new Map([['1-1', 1.0], ['1-9', 1.2], ['9-9', 1.5]]);

// Pairs of atoms [i, j] (i < j) drawn as bonds: distance <= 1.2 x (sum of the covalent radii). Such pairs with a metal
// of IONIC or RARE_EARTHS are contacts (with the atoms of DONORS only), returned separately, as are pairs closer than CLOSE_LIMIT. Uses a grid, so large structures
// stay fast.
export function findBonds(atoms) {
  const bonds = [], contacts = [], others = [], close = [], long = [], cell = 2 * 2.6 * BOND_TOLERANCE, grid = new Map();
  // (the key of a cell: one number while the cell numbers are small, which is much faster than text; text for the others)
  const H = 65536, key = (x, y, z) => (Math.abs(x) < H && Math.abs(y) < H && Math.abs(z) < H ? ((x + H) * 2 * H + y + H) * 2 * H + z + H : `${x},${y},${z}`), at = v => Math.floor(v / cell);
  atoms.forEach((a, i) => { const k = key(at(a.x), at(a.y), at(a.zc)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  atoms.forEach((a, i) => {
    const cx = at(a.x), cy = at(a.y), cz = at(a.zc);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const j of grid.get(key(cx + dx, cy + dy, cz + dz)) || []) {
        if (j <= i) continue;
        const d = distance(a, atoms[j]);
        if (d < CLOSE_LIMIT) close.push([i, j, d]);
        else if (d <= BOND_TOLERANCE * (covalentRadius(a.z) + covalentRadius(atoms[j].z)) + ROUNDING) {
          const ionic = isCation(a.z) || isCation(atoms[j].z);
          // a cation is in contact with atoms that give electrons (N, O, halides, a pi system, a hydride), not with another
          // cation or a silicon atom that is only near it (Sr...Sr and Sr...Si across a Sr2N2 ring)
          if (!ionic) bonds.push([i, j]);
          else if (DONORS.has(isCation(a.z) ? atoms[j].z : a.z)) contacts.push([i, j]);
          else others.push([i, j]);
        } else if (d <= 1.5 && d <= (LONG_PAIRS.get(a.z < atoms[j].z ? `${a.z}-${atoms[j].z}` : `${atoms[j].z}-${a.z}`) ?? 0) + ROUNDING) long.push([i, j]);
      }
    }
  });
  if (long.length) {
    // (the nonmetals each atom is bonded to)
    const on = new Map();
    for (const [i, j] of bonds) for (const [p, q] of [[i, j], [j, i]]) if (NONMETALS.has(atoms[q].z)) on.set(p, [...on.get(p) || [], atoms[q].z]);
    bonds.push(...long.filter(([i, j]) => ![...on.get(i) || [], ...on.get(j) || []].some(z => z !== atoms[i].z && z !== atoms[j].z)));
  }
  if (others.some(([i, j]) => HEAVY_DONORS.has(atoms[i].z) || HEAVY_DONORS.has(atoms[j].z))) {
    const n = atoms.map(() => 0);
    for (const [i, j] of bonds) { if (NONMETALS.has(atoms[j].z)) n[i]++; if (NONMETALS.has(atoms[i].z)) n[j]++; }
    for (let k = others.length - 1; k >= 0; k--) { const [i, j] = others[k], x = isCation(atoms[i].z) ? j : i; if (HEAVY_DONORS.has(atoms[x].z) && n[x] <= 3) contacts.push(...others.splice(k, 1)); }
  }
  // (a cation with no such atom near it is bound to what there is: Lu-Re, La-B or Yb-Si without other ligands. With other ligands,
  // it is bound to an atom at most DIRECT_LIMIT away with at most three bonds to nonmetals that no third atom holds near it: Li-B of
  // a boryllithium, Mg-Mg)
  if (others.length) {
    const has = new Set(contacts.flat()), at = new Map(); for (const [i, j] of [...bonds, ...contacts]) for (const [p, q] of [[i, j], [j, i]]) { if (!at.has(p)) at.set(p, new Set()); at.get(p).add(q); }
    const around = i => [...at.get(i) || []], full = i => around(i).filter(k => NONMETALS.has(atoms[k].z) && !(atoms[k].z === 5 && atoms[i].z === 5)).length > 3;
    const direct = (i, j) => { const r = ratioOf(atoms, i, j); return r <= DIRECT_LIMIT && r >= DIRECT_LEAST && !full(i) && !full(j) && !around(i).some(k => at.get(j)?.has(k)); };
    contacts.push(...others.filter(([i, j]) => (!(isCation(atoms[i].z) && isCation(atoms[j].z)) && !has.has(isCation(atoms[i].z) ? i : j)) || direct(i, j)));
  }
  // rings first, from all contacts (the N of an azine ring is nearer than its C), then the contacts through donors
  const near = contacts.length ? withDonors(atoms, bonds, contacts) : contacts;
  const kept = near.length ? throughDonor(atoms, bonds, near, ringContacts(atoms, bonds, near)) : near;
  const order = (p, q) => p[0] - q[0] || p[1] - q[1];
  const lines = atMetals(atoms, bonds);
  return { bonds: lines.bonds.sort(order), contacts: [...kept, ...lines.weak].sort(order), close: close.sort(order) };
}
const DIRECT_LIMIT = 1.1, DIRECT_LEAST = 0.8; // (nearer ones overlap: a structure read wrongly)
const ratioOf = (atoms, i, j) => distance(atoms[i], atoms[j]) / (covalentRadius(atoms[i].z) + covalentRadius(atoms[j].z));

// The lines at the metals (and at Ge, As, B, ...) among the pairs within BOND_TOLERANCE: { bonds, weak }. The pairs that are only held
// near each other by the atoms between them are left out (the four functions below), and weak, drawn dashed like the contacts of
// a cation, are
// - two transition metals farther apart than WEAK_METALS x (sum of the covalent radii): Au...Au 3.05 A, Pd...Pd 3.1 A between two
//   flat complexes, also the long and weak Cr-Cr bond of Cp2Cr2(CO)6, 3.28 A; the distance alone does not tell a bond from a
//   contact there (In, Tl, Sn, ... are drawn bonded: the edges of a cluster such as Sn9 4- are as long),
// - a metal and an H that keeps its bond to C, Si, N, ... (at most NORMAL x the sum) and is farther than the sum: an agostic C-H
//   (Ir...H 1.8 to 2.0 A, C-H 1.12 A). The H of a hydride or of B-H-M is bonded, and so is an H on its way between two atoms.
//   A C-H bond in contact with a metal is longer, 1.16 to 1.20 A (up to AGOSTIC x the sum; a C-H that breaks is longer than 1.23 A).
const WEAK_METALS = 1.1, NORMAL = 1.08, AGOSTIC = 1.13;
// (whether a C-H bond near a metal is kept: one test, with the rounding of the distances, for both places that ask)
const keepsCH = (atoms, i, j) => distance(atoms[i], atoms[j]) <= AGOSTIC * (covalentRadius(6) + covalentRadius(1)) + ROUNDING;
function atMetals(atoms, bonds) {
  const metal = i => !NONMETALS.has(atoms[i].z);
  if (!atoms.some((a, i) => metal(i) || RING_METALS.has(a.z)) && !bonds.some(([i, j]) => P_BLOCK.has(atoms[i].z) && P_BLOCK.has(atoms[j].z))) return { bonds, weak: [] };
  const near = atoms.map(() => new Set()), ratio = (i, j) => ratioOf(atoms, i, j);
  for (const [i, j] of bonds) { near[i].add(j); near[j].add(i); }
  const at = { atoms, bonds, near, ratio, metal }, drop = new Set([...bridgedPairs(at), ...saturatedAtoms(at), ...behindDonors(at)]), weak = ringsUnder(at);
  const kept = bonds.filter(p => {
    if (drop.has(p)) return false;
    const [i, j] = p, m = metal(i) ? i : metal(j) ? j : -1, x = m === i ? j : i;
    if (m < 0 || (metal(x) ? P_BLOCK.has(atoms[i].z) || P_BLOCK.has(atoms[j].z) || ratio(i, j) <= WEAK_METALS + ROUNDING : atoms[x].z !== 1 || ratio(i, j) <= 1 || ![...near[x]].some(k => !metal(k) && atoms[k].z !== 1 && atoms[k].z !== 5 && (atoms[k].z === 6 ? keepsCH(atoms, k, x) : ratio(k, x) <= NORMAL)))) return true;
    weak.push(p); return false;
  });
  return { bonds: kept, weak };
}

// Two metals held by a bridging atom with lone pairs (Mo-F-Mo, Pd-Cl-Pd, Cu-O-Cu) and farther apart than BRIDGE_LIMIT x (sum of
// the covalent radii) are not drawn as bonded (Mo...Mo 3.53 A in a Mo2(mu-F)2 ring): the bridge explains the distance.
const BRIDGED_HEAVY = new Set([32, 50, 51, 82, 83]), P_BLOCK = new Set([5, 13, 14, 15, 16, 31, 32, 33, 34, 49, 50, 51, 52, 81, 82, 83]), GROUP_13 = new Set([4, 5, 13, 31, 49]);
const BRIDGE_LIMIT = 1.1, BRIDGES = new Set([7, 8, 9, 15, 16, 17, 33, 34, 35, 52, 53]);
function bridgedPairs({ atoms, bonds, near, ratio, metal }) {
  const common = (i, j, ok) => { let n = 0; for (const k of near[i]) if (near[j].has(k) && ok(atoms[k].z)) n++; return n; }, both = (set, i, j) => set.has(atoms[i].z) && set.has(atoms[j].z);
  return bonds.filter(([i, j]) => {
    // two atoms of the p block across a four-membered ring with two such bridges of another element (Si2O2, Si2N2, S2N2; not P4), however
    // near (Si...Si 2.31 A in Si2O2), and two atoms of B, Al, ... held by two three-center bonds: B-H-B in B2H6, Al-C-Al in Al2Me6
    if (both(P_BLOCK, i, j) && common(i, j, z => BRIDGES.has(z) && z !== atoms[i].z && z !== atoms[j].z) >= 2) return true;
    if (both(GROUP_13, i, j) && common(i, j, z => z === 1 || (z === 6 && (metal(i) || metal(j)))) >= 2) return true;
    if (ratio(i, j) <= BRIDGE_LIMIT + ROUNDING) return false;
    // two Ge, Sn, Pb, Sb or Bi atoms as far apart that share an Al or Ga atom: the edge of the cluster is a three-center bond
    // through that atom (Sn-Al-Sn in Sn4{Al(NR2)2}2 4-, Sn...Sn 3.28 A), not a bond between the two
    return (metal(i) && metal(j) && common(i, j, z => BRIDGES.has(z)) > 0) || (both(BRIDGED_HEAVY, i, j) && common(i, j, z => z === 13 || z === 31) > 0);
  });
}

// An atom with four bonds to nonmetals and no lone pair (C of an alkyl group, P, As or S(VI), Si, a borate) is not drawn as bonded
// to a metal farther than SATURATED_LIMIT x (sum of the covalent radii): it is held there by a neighbor bound to the metal (Rh...P
// 2.76 A across the ring Rh-N-P-C, Th...Si 3.56 A in Th-N(SiMe3)2, Ir...C 2.45 A with an agostic H). Nearer ones are drawn: a P-C
// bond being formed or broken at the metal, bonds of up to 1.06 x the sum in transition states. (A bond being formed is not one of
// the four: Ru...Si 2.84 A while the Si moves to an S at 2.46 A.) A C needs no such neighbor. An atom farther than the sum behind a
// neighbor that is much nearer is not drawn either (Th...Si 3.35 A, 1.06 x, with Th-N 2.35 A, 0.85 x), nor is a B with two of its H on the
// metal (M(mu-H)2BH2), at any distance.
const SATURATED = new Set([5, 6, 7, 14, 15, 16, 17, 32, 33, 34]), SATURATED_LIMIT = 1.08;
function saturatedAtoms({ atoms, bonds, near, ratio, metal }) {
  return bonds.filter(([i, j]) => {
    if (metal(i) === metal(j)) return false;
    const [m, e] = metal(i) ? [i, j] : [j, i], z = atoms[e].z; if (!SATURATED.has(z)) return false;
    const around = [...near[e]].filter(k => !metal(k) && !(z === 5 && atoms[k].z === 5) && (z === 6 && atoms[k].z === 1 && near[k].has(m) && ratio(k, m) > 1 ? keepsCH(atoms, k, e) : ratio(k, e) <= SATURATED_LIMIT)); if (around.length < 4) return false;
    if (z === 5 && around.filter(k => atoms[k].z === 1 && near[k].has(m)).length >= 2) return true;
    const r = ratio(m, e), via = z === 6 ? 0 : Math.min(...around.filter(k => atoms[k].z !== 1 && near[k].has(m)).map(k => ratio(k, m)));
    return r > SATURATED_LIMIT ? via <= SATURATED_LIMIT : r > 1 && z !== 6 && via < r - BEHIND_MARGIN;
  });
}

// The atom between two N, O, S or Se atoms that are both bound to the same metal (the C of a chelating carboxylate or amidinate, the N
// of a nitrate, the S of a sulfonate) lies near the metal across the four-membered ring (Pd...C 2.40 A with Pd-O 2.07 A) and is not
// drawn as bonded to it when both of these neighbors are nearer to the metal in units of the sum of the covalent radii, and it is
// farther than SATURATED_LIMIT or, for a large metal (Zr...C 2.61 A, 1.04 x), farther than the sum with both neighbors nearer by more
// than CHELATE_MARGIN. The atoms of a ring over a metal, as in an eta5 ring with N atoms, are as near as their neighbors and stay.
// The same holds for a C or B behind one such atom that is much nearer (Ac...C 3.41 A, 1.17 x, with Ac-O 0.87 x), and for the H on it
// (Th...H of Th-O-H).
const CHELATING = new Set([7, 8, 16, 34]), CHELATE_MARGIN = 0.05, BEHIND_MARGIN = 0.2;
function behindDonors({ atoms, bonds, near, ratio, metal }) {
  return bonds.filter(([i, j]) => {
    if (metal(i) === metal(j)) return false;
    const [m, e] = metal(i) ? [i, j] : [j, i], r = ratio(m, e), z = atoms[e].z; if (r <= 1) return false;
    const via = [...near[e]].filter(k => near[k].has(m) && (z === 1 ? BRIDGES : CHELATING).has(atoms[k].z)).map(k => ratio(k, m));
    if (z === 1) return via.length > 0;
    return via.filter(x => x < r - (r > SATURATED_LIMIT ? 0 : CHELATE_MARGIN)).length >= 2 || ((z === 6 || z === 5) && r > SATURATED_LIMIT && via.some(x => x < r - BEHIND_MARGIN));
  });
}

// Ge, In, Sn, Tl, Pb or Bi over a cyclopentadienyl ring (Cp2Sn, CpTl): the five C atoms are 1.2 to 1.35 x the sum of the radii away, too
// far for bonds by the limit. All five are given when all are at most RING_LIMIT x the sum away and the metal is bonded to none of them.
const RING_METALS = new Set([32, 49, 50, 81, 82, 83]), RING_LIMIT = 1.4, RING_CELL = 4; // (angstrom; more than RING_LIMIT x the largest sum, Bi and C)
function ringsUnder({ atoms, near, ratio }) {
  const found = [], cells = new Map(), at = v => Math.floor(v / RING_CELL), key = (x, y, z) => `${x},${y},${z}`;
  if (!atoms.some(a => RING_METALS.has(a.z))) return found;
  // (the C atoms by cells, so that not all of them are compared with each of many metal atoms)
  atoms.forEach((a, k) => { if (a.z === 6) { const c = key(at(a.x), at(a.y), at(a.zc)); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); } });
  if (!cells.size) return found;
  atoms.forEach((a, m) => {
    if (!RING_METALS.has(a.z)) return;
    const around = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const k of cells.get(key(at(a.x) + x, at(a.y) + y, at(a.zc) + z)) || []) if (ratio(m, k) <= RING_LIMIT) around.push(k);
    const under = new Set(around.sort((p, q) => p - q)); if (under.size < 5 || under.size > 40) return;
    // (the atoms bonded to the metal are left out: another ring of the same metal may have dashed lines)
    for (const k of near[m]) under.delete(k);
    const inRing = new Set(), next = k => [...near[k]].filter(q => under.has(q));
    for (const p of under) for (const q of next(p)) for (const r of next(q)) if (r !== p) for (const s of next(r)) if (s !== p && s !== q) for (const u of next(s)) if (u !== q && u !== r && near[u].has(p) && u !== p) for (const k of [p, q, r, s, u]) inRing.add(k);
    for (const k of inRing) found.push(m < k ? [m, k] : [k, m]);
  });
  return found;
}

// A cation is in contact with a C only when the C has at most three bonds to nonmetals (a pi system, also one bound to a
// transition metal as in ferrocene, or a carbanion), and with an H only when the H is not bonded to C, N, O or another atom
// of DONORS (a hydride of B, Al or a metal): the C of an alkyl group and the H of a C-H bond near a cation are not drawn
// in contact with it.
const NONMETALS = new Set([1, 2, 5, 6, 7, 8, 9, 10, 14, 15, 16, 17, 18, 32, 33, 34, 35, 36, 52, 53, 54]);
function withDonors(atoms, bonds, contacts) {
  const n = atoms.map(() => 0), covalentH = new Set();
  for (const [i, j] of bonds) {
    if (NONMETALS.has(atoms[j].z)) n[i]++;
    if (NONMETALS.has(atoms[i].z)) n[j]++;
    // (not the H of H2: a cation is in contact with both atoms of an H2 molecule beside it)
    if (atoms[i].z === 1 && atoms[j].z !== 1 && DONORS.has(atoms[j].z)) covalentH.add(i);
    if (atoms[j].z === 1 && atoms[i].z !== 1 && DONORS.has(atoms[i].z)) covalentH.add(j);
  }
  return contacts.filter(([i, j]) => {
    const a = isCation(atoms[i].z) ? j : i;
    return atoms[a].z === 6 ? n[a] <= 3 : atoms[a].z !== 1 || !covalentH.has(a);
  });
}

// A cation bound to an atom with lone pairs (O, N, S, halogen, ...) is not in contact with the atoms bonded to that atom
// that are farther from the cation: K+ chelated by the two O of a carboxylate is in contact with the O, not with the C
// between them (nor the N of a nitrate, the S of a sulfonate, the P of a phosphine oxide, or the H of a water molecule).
// the elements with lone pairs, with the most bonds such an atom has while it still has a lone pair (N of an amine or a
// pyridine, not of an ammonium; P of a phosphine, not of a phosphate; S of a sulfide or a sulfoxide, not of a sulfonate)
// (an atom that has a lone pair itself and is less than SIDE_ON_MARGIN farther than its neighbor is side-on to the cation with it, not
// behind it: the two O of a peroxide, the two N of a pyrazolate. Both are drawn, whichever is a little nearer)
const SIDE_ON_MARGIN = 0.3; // angstrom
const LONE_PAIRS = new Map([[7, 3], [8, 2], [9, 1], [15, 3], [16, 3], [17, 1], [33, 3], [34, 3], [35, 1], [52, 3], [53, 1]]);
function throughDonor(atoms, bonds, contacts, rings) {
  const adj = atoms.map(() => []);
  for (const [i, j] of bonds) { adj[i].push(j); adj[j].push(i); }
  const near = new Map();
  for (const [i, j] of contacts) {
    const [c, a] = isCation(atoms[i].z) ? [i, j] : [j, i];
    if (!near.has(c)) near.set(c, new Set());
    near.get(c).add(a);
  }
  return contacts.filter(([i, j]) => {
    if (rings.has(i + ',' + j)) return true;
    const [c, a] = isCation(atoms[i].z) ? [i, j] : [j, i], d = distance(atoms[c], atoms[a]) - (adj[a].length <= (LONE_PAIRS.get(atoms[a].z) ?? -1) ? SIDE_ON_MARGIN : 0);
    return !adj[a].some(b => near.get(c).has(b) && adj[b].length <= (LONE_PAIRS.get(atoms[b].z) ?? -1) && distance(atoms[c], atoms[b]) < d);
  });
}

// A cation over a ring (eta5 or eta6, as with an arene or a cyclopentadienide): when it is in contact with most atoms of a 5-
// or 6-membered ring of atoms with at most three bonds each (an aromatic or conjugated ring) and the other atoms of the ring
// are at most RING_MARGIN x the contact limit away, it is drawn in contact with all atoms of the ring. The atoms of such a ring
// are at nearly equal distances, and the limit would otherwise leave one or two of them out. Returns the pairs of the cation
// and the atoms of such rings ("i,j").
const RING_MARGIN = 1.1;
function ringContacts(atoms, bonds, contacts) {
  const adj = atoms.map(() => []);
  for (const [i, j] of bonds) { adj[i].push(j); adj[j].push(i); }
  const near = new Map(), have = new Set(contacts.map(([i, j]) => i + ',' + j)), rings = new Set();
  for (const [i, j] of contacts) {
    const [c, a] = isCation(atoms[i].z) ? [i, j] : [j, i];
    if (!near.has(c)) near.set(c, new Set());
    near.get(c).add(a);
  }
  // an atom of such a ring: not H, an atom of DONORS with at most three bonds to nonmetals. Only these are walked over, which
  // keeps the number of paths small, also where many atoms overlap (structures read on top of each other)
  const flat = atoms.map((x, k) => x.z !== 1 && DONORS.has(x.z) && adj[k].filter(m => NONMETALS.has(atoms[m].z)).length <= 3);
  const limit = (c, k) => RING_MARGIN * BOND_TOLERANCE * (covalentRadius(atoms[c].z) + covalentRadius(atoms[k].z));
  for (const [c, set] of near) {
    const seen = new Set(), inRing = k => flat[k] && (set.has(k) || distance(atoms[c], atoms[k]) <= limit(c, k));
    for (const a of set) {
      if (!inRing(a)) continue;
      // the rings of 5 or 6 atoms through a, along bonds
      const path = [a];
      const walk = () => {
        const last = path[path.length - 1];
        for (const b of adj[last]) {
          if (b === a && path.length >= 5) {
            const ring = [...path], key = [...ring].sort((p, q) => p - q).join(',');
            if (seen.has(key)) continue;
            seen.add(key);
            const inside = ring.filter(k => set.has(k)).length;
            if (inside < ring.length - 2) continue;
            for (const k of ring) {
              const pair = c < k ? [c, k] : [k, c];
              rings.add(pair.join(','));
              if (set.has(k)) continue;
              set.add(k);
              if (!have.has(pair.join(','))) { have.add(pair.join(',')); contacts.push(pair); }
            }
          } else if (path.length < 6 && !path.includes(b) && inRing(b)) { path.push(b); walk(); path.pop(); }
        }
      };
      walk();
    }
  }
  return rings;
}

// An atom with no line that is on its way between two others in a transition state is joined to the nearest ones, at most two, by
// dashed lines when they are at most PARTIAL_LIMIT x (sum of the covalent radii) away: an H between two nonmetal atoms (O...H...O 1.17
// and 1.24 A, C...H...O 1.32 and 1.20 A), an O, S, Se or halogen (C...Cl 2.34 A of an SN2 reaction, also the Cl- of a hydrogen
// bond, H...Cl 1.65 A). An H near one atom only, and a C, N or P without a bond, are signs of missing atoms and stay alone, as does
// every atom where many are alone (coordinates in another unit) or where two atoms are on top of each other. Returns pairs [i, j].
const PARTIAL = new Set([1, 8, 9, 16, 17, 34, 35, 53]), PARTIAL_LIMIT = 1.5, PARTIAL_MOST = 10;
function partialBonds(atoms, bonds, alone) {
  if (alone.length > PARTIAL_MOST) return [];
  const found = [], lone = new Set(alone), bonded = new Set(bonds.map(p => p.join()));
  for (const i of alone) {
    const h = atoms[i].z === 1; if (!PARTIAL.has(atoms[i].z)) continue;
    let near = atoms.map((b, j) => [lone.has(j) || (h && !NONMETALS.has(b.z)) ? Infinity : ratioOf(atoms, i, j), j]).filter(([r]) => r <= PARTIAL_LIMIT).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(([, j]) => j);
    // (not to the atom behind the H of a hydrogen bond: Cl...H-S)
    near = near.filter(j => atoms[j].z === 1 || !near.some(k => atoms[k].z === 1 && bonded.has(Math.min(j, k) + ',' + Math.max(j, k)))).slice(0, 2);
    if (near.length > (h ? 1 : 0)) found.push(...near.map(j => (i < j ? [i, j] : [j, i])));
  }
  return found;
}

// An H that moves between a metal and another atom in a transition state, with its bond to the metal longer than MOVING_LEAST x (sum of the
// covalent radii) and no other bond: a dashed line to the nearest nonmetal atom at most MOVING_LIMIT x the sum away (Bi-H 1.99 A and
// C...H 1.64 A, Zn-H 1.73 A and C...H 1.34 A). The H of a hydride is nearer its metal and farther from the other atoms. Returns pairs [i, j].
const MOVING_LEAST = 1.05, MOVING_LIMIT = 1.55;
function movingH(atoms, bonds, contacts) {
  const on = new Map(), found = [];
  for (const [i, j] of bonds) for (const [p, q] of [[i, j], [j, i]]) if (atoms[p].z === 1) on.set(p, [...on.get(p) || [], q]);
  const held = new Set(contacts.flat());
  for (const [h, [m, ...more]] of on) {
    if (more.length || atoms[m].z === 1 || NONMETALS.has(atoms[m].z) || held.has(h) || ratioOf(atoms, h, m) <= MOVING_LEAST) continue;
    // (the nearest one; two at the same distance are both given, so that the lines do not depend on the order of the atoms)
    const near = []; atoms.forEach((a, j) => { if (j === h || a.z === 1 || !NONMETALS.has(a.z)) return; const r = ratioOf(atoms, h, j); if (r <= MOVING_LIMIT) near.push([r, j]); });
    const least = Math.min(...near.map(x => x[0])) + ROUNDING;
    for (const [r, j] of near) if (r <= least) found.push(h < j ? [h, j] : [j, h]);
  }
  return found;
}

// Checks of one structure: { formula, weight, bonds, contacts, close, isolated, countMismatch, electrons }
export function analyze(structure) {
  const { atoms } = structure, { bonds, contacts, close } = findBonds(atoms);
  const bonded = new Set(), join = list => { for (const [i, j] of list) { bonded.add(i); bonded.add(j); } }, alone = () => atoms.map((a, i) => i).filter(i => !bonded.has(i));
  join([...bonds, ...contacts, ...close]);
  if (atoms.length > 2 && !close.length && bonded.size < atoms.length) { const partial = partialBonds(atoms, bonds, alone()); join(partial); contacts.push(...partial); contacts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); }
  if (!close.length) { const moving = movingH(atoms, bonds, contacts); if (moving.length) { join(moving); contacts.push(...moving); contacts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); } }
  const isolated = atoms.length > 1 ? alone() : [];
  return {
    composition: composition(atoms), formula: formulaText(atoms), weight: molecularWeight(atoms), bonds, contacts, close, isolated,
    countMismatch: structure.declared != null && structure.declared !== atoms.length,
    // no negative coordinate at all and atoms on top of each other: minus signs lost in copying (a structure centered on
    // the origin, as programs give it, has negative coordinates; with the signs dropped, atoms related by them coincide)
    signsLost: atoms.length >= 4 && close.length > 0 && atoms.every(a => a.x >= 0 && a.y >= 0 && a.zc >= 0),
    electrons: atoms.reduce((s, a) => s + a.z, 0),
    looksBohr: looksBohr(structure, isolated.length),
  };
}

// Values in Å by the text (or by default) that are in Bohr: nearly all atoms are bonded to no other atom, and read in
// Bohr nearly all of them are (a table labeled "(Å)" whose values are in Bohr, 1.89 times as large).
function looksBohr(structure, alone) {
  const { atoms } = structure, n = atoms.length;
  if (structure.unit !== 'angstrom' || structure.unitFixed || n < 8 || alone < 0.9 * n) return false;
  const scaled = atoms.map(a => ({ ...a, x: a.x * BOHR, y: a.y * BOHR, zc: a.zc * BOHR })), { bonds, contacts, close } = findBonds(scaled);
  if (close.length) return false;
  const bonded = new Set(); for (const [i, j] of [...bonds, ...contacts]) { bonded.add(i); bonded.add(j); }
  return n - bonded.size <= n / 10;
}

// A multiplicity is possible when (electrons - charge) and (multiplicity - 1) are both even or both odd.
export const spinPossible = (electrons, charge, mult) => Number.isInteger(charge) && Number.isInteger(mult) && mult >= 1 && electrons - charge >= 0 && (electrons - charge - (mult - 1)) % 2 === 0 && mult - 1 <= electrons - charge;

// Corrections grouped by kind: [{ kind, lines: [..], examples: [text, ...] }] in a fixed order.
// (the order of the kinds in text.js)
const ORDER = ['column', 'symbolBlock', 'sideBySide', 'joined', 'numberJoined', 'blankJoined', 'figureJoined', 'headingCut', 'runOn', 'atomicRows', 'tailCut', 'valueLines', 'columnCopy', 'pairedTables', 'poscar', 'structureColumns', 'gaussianRows', 'twoColumns', 'centerRows', 'pageSplit', 'pageGlued', 'skippedInside', 'doubled', 'minus', 'minusLine', 'minusLost', 'minusDoubled', 'signSpace', 'minusJoined', 'symbolJoined', 'downloadCut', 'headGlued', 'markCut', 'numbersJoined', 'spacedDigits', 'fullwidth', 'decimalComma', 'dExponent', 'extraColumns', 'comment', 'frozen', 'isotope', 'isotopeLabel', 'dummy', 'altLoc'];
export const FIX_ORDER = ORDER;
export function summarizeFixes(fixes) {
  // (seen: the lines of each kind, so that thousands of corrections are grouped at once)
  const by = new Map(), seen = new Map();
  for (const f of fixes) {
    if (!by.has(f.kind)) { by.set(f.kind, { kind: f.kind, lines: [], items: [] }); seen.set(f.kind, new Set()); }
    const g = by.get(f.kind), lines = seen.get(f.kind);
    if (!lines.has(f.line)) { lines.add(f.line); g.lines.push(f.line); g.items.push(f); }
  }
  return [...by.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
// 3, 4, 5, 9 -> "3–5, 9"
export function lineRanges(lines) {
  const s = [...new Set(lines)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}–${s[j]}` : String(s[i])); i = j; }
  return out.join(', ');
}
export { SYMBOLS };

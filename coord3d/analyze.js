// Composition, molecular weight, bonds from distances, and checks of a structure read by parse.js.
import { SYMBOLS, covalentRadius, BOND_TOLERANCE, BOHR } from './elements.js?v=20261225-2';
import { ATOMIC_WEIGHTS } from './atomic-weights.js?v=20261225-2';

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

// Pairs of atoms [i, j] (i < j) drawn as bonds: distance <= 1.2 x (sum of the covalent radii). Such pairs with a metal
// of IONIC or RARE_EARTHS are contacts (with the atoms of DONORS only), returned separately, as are pairs closer than CLOSE_LIMIT. Uses a grid, so large structures
// stay fast.
export function findBonds(atoms) {
  const bonds = [], contacts = [], others = [], close = [], cell = 2 * 2.6 * BOND_TOLERANCE, grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`, at = v => Math.floor(v / cell);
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
        }
      }
    }
  });
  if (others.some(([i, j]) => HEAVY_DONORS.has(atoms[i].z) || HEAVY_DONORS.has(atoms[j].z))) {
    const n = atoms.map(() => 0);
    for (const [i, j] of bonds) { if (NONMETALS.has(atoms[j].z)) n[i]++; if (NONMETALS.has(atoms[i].z)) n[j]++; }
    for (let k = others.length - 1; k >= 0; k--) { const [i, j] = others[k], x = isCation(atoms[i].z) ? j : i; if (HEAVY_DONORS.has(atoms[x].z) && n[x] <= 3) contacts.push(...others.splice(k, 1)); }
  }
  // (a cation with no such atom near it is bound to what there is: Lu-Re, La-B or Yb-Si without other ligands)
  if (others.length) {
    const has = new Set(contacts.flat());
    contacts.push(...others.filter(([i, j]) => !(isCation(atoms[i].z) && isCation(atoms[j].z)) && !has.has(isCation(atoms[i].z) ? i : j)));
  }
  // rings first, from all contacts (the N of an azine ring is nearer than its C), then the contacts through donors
  const near = contacts.length ? withDonors(atoms, bonds, contacts) : contacts;
  const kept = near.length ? throughDonor(atoms, bonds, near, ringContacts(atoms, bonds, near)) : near;
  const order = (p, q) => p[0] - q[0] || p[1] - q[1];
  return { bonds: withoutSaturated(atoms, withoutBridged(atoms, bonds)).sort(order), contacts: kept.sort(order), close: close.sort(order) };
}

// Two metals held by a bridging atom with lone pairs (Mo-F-Mo, Pd-Cl-Pd, Cu-O-Cu) and farther apart than 1.1 x (sum of the
// covalent radii) are not drawn as bonded (Mo...Mo 3.53 A in a Mo2(mu-F)2 ring): the bridge explains the distance. Metals
// without such a bridge are drawn up to BOND_TOLERANCE (the long Cr-Cr bond of Cp2Cr2(CO)6, 3.28 A).
const BRIDGED_HEAVY = new Set([32, 50, 51, 82, 83]);
const BRIDGE_LIMIT = 1.1, BRIDGES = new Set([7, 8, 9, 15, 16, 17, 33, 34, 35, 52, 53]);
function withoutBridged(atoms, bonds) {
  const isMetal = i => !NONMETALS.has(atoms[i].z);
  const long = bonds.filter(([i, j]) => distance(atoms[i], atoms[j]) > BRIDGE_LIMIT * (covalentRadius(atoms[i].z) + covalentRadius(atoms[j].z)) + ROUNDING);
  const far = long.filter(([i, j]) => isMetal(i) && isMetal(j)), heavy = long.filter(([i, j]) => BRIDGED_HEAVY.has(atoms[i].z) && BRIDGED_HEAVY.has(atoms[j].z));
  if (!far.length && !heavy.length) return bonds;
  const bridges = new Map();
  for (const [i, j] of bonds) for (const [m, b] of [[i, j], [j, i]]) if (isMetal(m) && BRIDGES.has(atoms[b].z)) { if (!bridges.has(m)) bridges.set(m, new Set()); bridges.get(m).add(b); }
  const drop = new Set(far.filter(([i, j]) => [...bridges.get(i) || []].some(b => bridges.get(j)?.has(b))));
  // two Ge, Sn, Pb, Sb or Bi atoms as far apart that share an Al or Ga atom: the edge of the cluster is a three-center bond
  // through that atom (Sn-Al-Sn in Sn4{Al(NR2)2}2 4-, Sn...Sn 3.28 A), not a bond between the two
  if (heavy.length) {
    const metal = new Map();
    for (const [i, j] of bonds) for (const [m, b] of [[i, j], [j, i]]) if (atoms[b].z === 13 || atoms[b].z === 31) { if (!metal.has(m)) metal.set(m, new Set()); metal.get(m).add(b); }
    for (const p of heavy) if ([...metal.get(p[0]) || []].some(b => metal.get(p[1])?.has(b))) drop.add(p);
  }
  return drop.size ? bonds.filter(p => !drop.has(p)) : bonds;
}

// A P, As or Si atom with four bonds to nonmetals has no lone pair. When one of these neighbors (not H) is bound to a metal, the
// P or Si itself lies near the metal (Rh...P 2.76 A across the ring Rh-N-P-C, Th...Si 3.56 A in Th-N(SiMe3)2) and is not drawn as
// bonded to it when it is farther than 1.08 x (sum of the covalent radii). Nearer ones are drawn: a P-C bond being formed or
// broken at the metal, bonds of up to 1.06 x the sum in transition states. (A bond being formed is not one of the four: Ru...Si
// 2.84 A while the Si moves to an S at 2.46 A.)
const SATURATED = new Set([14, 15, 33]), SATURATED_LIMIT = 1.08;
function withoutSaturated(atoms, bonds) {
  const ratio = (i, j) => distance(atoms[i], atoms[j]) / (covalentRadius(atoms[i].z) + covalentRadius(atoms[j].z)), metal = i => !NONMETALS.has(atoms[i].z);
  const far = bonds.filter(([i, j]) => (metal(i) && SATURATED.has(atoms[j].z)) || (metal(j) && SATURATED.has(atoms[i].z))).filter(([i, j]) => ratio(i, j) > SATURATED_LIMIT);
  if (!far.length) return bonds;
  const near = atoms.map(() => []);
  for (const [i, j] of bonds) { near[i].push(j); near[j].push(i); }
  const drop = new Set(far.filter(([i, j]) => {
    const [m, e] = metal(i) ? [i, j] : [j, i], around = near[e].filter(k => !metal(k) && ratio(k, e) <= SATURATED_LIMIT);
    return around.length >= 4 && around.some(k => atoms[k].z !== 1 && near[k].includes(m) && ratio(k, m) <= SATURATED_LIMIT);
  }));
  return drop.size ? bonds.filter(p => !drop.has(p)) : bonds;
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
    if (atoms[i].z === 1 && DONORS.has(atoms[j].z)) covalentH.add(i);
    if (atoms[j].z === 1 && DONORS.has(atoms[i].z)) covalentH.add(j);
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
    const [c, a] = isCation(atoms[i].z) ? [i, j] : [j, i], d = distance(atoms[c], atoms[a]);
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

// Checks of one structure: { formula, weight, bonds, contacts, close, isolated, countMismatch, electrons }
export function analyze(structure) {
  const { atoms } = structure, { bonds, contacts, close } = findBonds(atoms);
  const bonded = new Set(); for (const [i, j] of [...bonds, ...contacts, ...close]) { bonded.add(i); bonded.add(j); }
  const isolated = atoms.length > 1 ? atoms.map((a, i) => i).filter(i => !bonded.has(i)) : [];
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

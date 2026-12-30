// Checks with the geometry: bonds between rows, pieces of a molecule, and the division of rows of two structures side by side.
import { covalentRadius, BOHR } from './elements.js?v=20261230-4';
import { findBonds, IONIC } from './analyze.js?v=20261230-4';
import { elementOf } from './tokens.js?v=20261230-4';

// coordinates of an atom read from a line, as numbers (a minus sign may be U+2212)
export const coordsOf = a => a.coords.map(v => parseFloat(String(v).replace(/[−–]/, '-')));
// whether atoms of one part are bonded to the other and none of them coincide (coordinates times f give angstrom);
// atoms are put in cells of 3 A, and only atoms in the cells around are compared (a bond is shorter than 6 A). A row
// printed twice does not part them when the last two rows or more before are repeated in the same order at the start or the end
// of the rows after (a table that prints rows again after a page break), and fewer than half of the rows after are repeated; the overlap
// is reported with the structure. Two structures with one atom at the same place (an O or a metal at the origin) stay apart.
export function joinsOn(before, after, f = 1) {
  const C = 3, key = (i, j, k) => `${i},${j},${k}`, cells = new Map();
  for (const b of before) {
    const p = coordsOf(b).map(v => v * f), c = p.map(v => Math.floor(v / C)), k = key(...c);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push([b, p]);
  }
  const sameRow = (a, b) => a.el.z === b.el.z && coordsOf(a).every((v, k) => v === coordsOf(b)[k]);
  let bond = false, repeated = 0;
  for (const a of after) {
    const p = coordsOf(a).map(v => v * f), c = p.map(v => Math.floor(v / C));
    let same = false;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      for (const [b, q] of cells.get(key(c[0] + i, c[1] + j, c[2] + k)) || []) {
        const x = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), r = covalentRadius(a.el.z) + covalentRadius(b.el.z);
        if (x === 0 && a.el.z === b.el.z) { same = true; continue; }
        if (x < 0.5 * r) return false;
        if (x < 1.2 * r) bond = true;
      }
    }
    if (same) repeated++;
  }
  if (!repeated || !bond || 2 * repeated >= after.length) return bond && !repeated;
  // (the last rows before again at the start of the rows after, or rows over the page break again at their end)
  const n0 = before.length, last = before.slice(-repeated);
  if (repeated >= 2 && last.every((b, k) => sameRow(after[k], b))) return true;
  const o = after.findIndex(a => sameRow(a, last[0])), all = [...before, ...after], n = after.length - o;
  return n >= 2 && 2 * n < after.length && n >= repeated && after.slice(o).every((a, k) => sameRow(a, all[n0 - repeated + k]));
}

// The atoms of a structure read so far, with their bonds (cells of 3 A, connected pieces and the number of bonds of
// each atom), kept as rows are added so that each empty line inside a structure costs only the rows after it.
// Coordinates times f give angstrom.
const bondOf = (a, b, d) => { const r = covalentRadius(a.el.z) + covalentRadius(b.el.z); return d < 0.5 * r ? 'close' : d < 1.2 * r ? 'bond' : null; };
// (the key of a cell: one number while the cell numbers are small, which is much faster than text; text for the others)
const CELL_HALF = 65536;
const cellKey = (x, y, z) => (Math.abs(x) < CELL_HALF && Math.abs(y) < CELL_HALF && Math.abs(z) < CELL_HALF ? ((x + CELL_HALF) * 2 * CELL_HALF + y + CELL_HALF) * 2 * CELL_HALF + z + CELL_HALF : `${x},${y},${z}`);
// the atoms in the cells around the point p, in the order of the cells and of the atoms in each
export function near(cells, p) {
  const cx = Math.floor(p[0] / 3), cy = Math.floor(p[1] / 3), cz = Math.floor(p[2] / 3), found = [];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    const list = cells.get(cellKey(cx + x, cy + y, cz + z));
    if (list) for (let k = 0; k < list.length; k++) found.push(list[k]);
  }
  return found;
}
export function pieceGraph(f) {
  const g = { f, atoms: [], p: [], cells: new Map(), parent: [], degree: [], count: 0 };
  g.find = i => { while (g.parent[i] !== i) i = g.parent[i] = g.parent[g.parent[i]]; return i; };
  g.add = list => {
    for (const a of list) {
      const i = g.atoms.length, q = coordsOf(a).map(v => v * f);
      g.atoms.push(a); g.p.push(q); g.parent.push(i); g.degree.push(0); g.count++;
      for (const j of near(g.cells, q)) {
        const d = Math.hypot(q[0] - g.p[j][0], q[1] - g.p[j][1], q[2] - g.p[j][2]);
        if (d > 0.5 * (covalentRadius(a.el.z) + covalentRadius(g.atoms[j].el.z)) && bondOf(a, g.atoms[j], d) === 'bond') {
          g.degree[i]++; g.degree[j]++;
          const x = g.find(i), y = g.find(j);
          if (x !== y) { g.parent[x] = y; g.count--; }
        }
      }
      const k = cellKey(Math.floor(q[0] / 3), Math.floor(q[1] / 3), Math.floor(q[2] / 3));
      if (!g.cells.has(k)) g.cells.set(k, []);
      g.cells.get(k).push(i);
    }
  };
  return g;
}
// whether no atom of a pieceGraph lacks a bond, as far as the places show: every C has four or more bonds, three in one plane or two in a
// line, every Si has four or more, and every other atom has one
const isMetal = z => (z > 2 && z < 5) || (z > 10 && z < 14) || (z > 18 && z < 32) || (z > 36 && z < 51) || (z > 54 && z < 84) || z > 86;
export function saturated(g) {
  return g.atoms.every((a, i) => {
    if (a.el.z !== 6) return g.degree[i] > (a.el.z === 14 ? 3 : 0);
    // (the sum of the directions of the bonds: near 0 in a line and in a plane, near 1 when the fourth of a tetrahedron is missing.
    // A metal takes the place of a missing atom only when it stands there, not over the plane of a ring)
    const p = g.p[i], sum = [0, 0, 0], metals = []; let n = 0;
    for (const j of near(g.cells, p)) if (j !== i) {
      const v = g.p[j].map((x, k) => x - p[k]), d = Math.hypot(...v);
      if (bondOf(a, g.atoms[j], d) !== 'bond') continue;
      if (isMetal(g.atoms[j].el.z)) metals.push(v.map(x => x / d)); else { n++; v.forEach((x, k) => { sum[k] += x / d; }); }
    }
    return n > 3 || (n > 0 && [[0, 0, 0], ...metals].some(m => Math.hypot(...sum.map((x, k) => x + m[k])) < 0.6));
  });
}

// whether two parts that an empty line separates are pieces of one molecule: they are bonded to each other with no atoms
// coinciding (as in joinsOn), together they make fewer molecules than apart, at least one part is not a whole molecule
// by itself (a lone atom, or more than one piece), and no H or halogen gets a second bond. Two whole molecules after
// each other stay apart. `above` is the pieceGraph of the atoms before the empty line.
export function piecesJoin(above, after, title = null) {
  const f = above.f, below = pieceGraph(f);
  below.add(after);
  const cross = [];
  for (let i = 0; i < after.length; i++) {
    const q = below.p[i];
    for (const j of near(above.cells, q)) {
      const kind = bondOf(after[i], above.atoms[j], Math.hypot(q[0] - above.p[j][0], q[1] - above.p[j][1], q[2] - above.p[j][2]));
      if (kind === 'close') return false;
      if (kind === 'bond') cross.push([j, i]);
    }
  }
  // (two single rows under the title "H2" or "F2": these bonds are longer than the radii say, see findBonds)
  if (!cross.length && title && above.atoms.length === 1 && after.length === 1) {
    const z = above.atoms[0].el.z;
    if (z === after[0].el.z && (z === 1 ? /^H[2₂]$/.test(title.trim()) : z === 9 && /^F[2₂]$/.test(title.trim()))) {
      return findBonds([above.p[0], below.p[0]].map(([x, y, zc]) => ({ z, x, y, zc }))).bonds.length === 1;
    }
  }
  if (!cross.length) return false;
  if (!(above.atoms.length === 1 || after.length === 1 || above.count > 1 || below.count > 1)) return false;
  // bonds between two atoms that are not too close (an atom at exactly half the distance joins but is not bonded)
  const real = cross.filter(([j, i]) => { const q = below.p[i], d = Math.hypot(q[0] - above.p[j][0], q[1] - above.p[j][1], q[2] - above.p[j][2]); return d > 0.5 * (covalentRadius(after[i].el.z) + covalentRadius(above.atoms[j].el.z)); });
  // a single atom is a piece of one whole molecule only at the distance of a bond from its atoms, and with as many bonds as it can
  // have: an ion or an atom written at the origin is within a bond of an atom of most molecules (Na+ in the middle of benzene)
  if (above.count === 1 && below.count === 1 && (above.atoms.length === 1 || after.length === 1)) {
    const z = (above.atoms.length === 1 ? above.atoms[0] : after[0]).el.z, most = z === 6 || z === 7 ? 4 : z === 8 ? 3 : Infinity;
    const metal = x => (x >= 21 && x <= 30) || (x >= 39 && x <= 48) || (x >= 57 && x <= 80) || (x >= 89 && x <= 103);
    const short = ([j, i]) => { const q = below.p[i], a = after[i].el.z, b = above.atoms[j].el.z, d = Math.hypot(q[0] - above.p[j][0], q[1] - above.p[j][1], q[2] - above.p[j][2]); return d < (metal(a) || metal(b) ? 0.62 : 0.72) * (covalentRadius(a) + covalentRadius(b)); };
    if (cross.length > most || cross.some(short)) return false;
  }
  const upper = new Map(), lower = new Map();
  for (const [j, i] of real) { upper.set(j, (upper.get(j) || 0) + 1); lower.set(i, (lower.get(i) || 0) + 1); }
  const single = z => z === 1 || z === 9 || z === 17 || z === 35 || z === 53;
  for (const [j, n] of upper) if (single(above.atoms[j].el.z) && above.degree[j] + n > 1) return false;
  for (const [i, n] of lower) if (single(after[i].el.z) && below.degree[i] + n > 1) return false;
  // a bond between the parts joins two pieces that were apart
  return real.length > 0;
}

// Columns of a side-by-side table are separate molecules when no bond or close contact joins two columns (a molecule cut into columns
// has bonds between the end of one column and the start of the next), when the columns overlap in space, or when the
// headings give each column its own name and every column is one connected molecule. Coordinates in angstrom.
export function columnsSeparate(atoms, partOf, named) {
  const found = findBonds(atoms), close = found.close, bonds = [...found.bonds, ...found.contacts];
  const across = ([p, q]) => partOf(atoms[p]) !== partOf(atoms[q]);
  if (!bonds.some(across) && !close.some(across)) return true;
  // columns that overlap in space are separate (one molecule cannot overlap itself; molecules each placed at the
  // origin do): atoms of two columns closer than 0.5 A or than 0.6 times a bond. Without names and without overlap the
  // columns stay together (bridged molecules such as diborane included); with names each column must be one molecule.
  const clash = ([p, q]) => { const a = atoms[p], b = atoms[q]; return Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc) < 0.6 * (covalentRadius(a.z) + covalentRadius(b.z)); };
  const overlap = close.some(across) || bonds.filter(across).some(clash);
  if (!named && !overlap) return false;
  const columns = new Map();
  atoms.forEach(a => columns.set(partOf(a), (columns.get(partOf(a)) || 0) + 1));
  if (overlap) return [...columns.values()].every(n => n >= 2); // a column may hold a dimer or a complex
  const root = atoms.map((a, i) => i), find = i => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const [p, q] of bonds) if (partOf(atoms[p]) === partOf(atoms[q])) root[find(p)] = find(q);
  const groups = new Map();
  atoms.forEach((a, i) => { const k = partOf(a); if (!groups.has(k)) groups.set(k, new Set()); groups.get(k).add(find(i)); });
  return [...groups.values()].every(g => g.size === 1) && [...groups.keys()].every(k => atoms.filter(a => partOf(a) === k).length >= 2);
}

// A table of two structures side by side that a PDF viewer copied column by column: on each page the rows of the left
// column come first, then those of the right column, so the rows read as one structure (or as one structure and pieces
// after a running head) hold two molecules that overlap in space. The rows are cut into 2, 3 or 4 parts that belong to
// the left and the right column in turn (one or two pages). A cut is taken when both columns are then connected
// molecules with no close atoms and no H with two bonds, and one such cut (with the fewest cuts) has the fewest long
// bonds. A "1 2" line above the table is the column headings, not a charge and multiplicity.
export function regroupColumnCopies(structures, notices, fixes, sidesOf = () => null, source = null) {
  cutWork = 0;
  // ("TS1 (1)" without a "TS1 (2)" after it, as the next part has a name of its own: "TS1")
  structures.forEach((s, i) => { const m = s.copy === 1 && /^(.*) \(1\)$/.exec(s.name); if (m && structures[i + 1]?.name !== `${m[1]} (2)`) s.name = m[1]; });
  for (const s of structures) delete s.copy;
  for (let i = 0; i < structures.length; i++) {
    const first = structures[i];
    if (first.atoms.length < 6 || first.atoms.length > 600) continue;
    const found = findBonds(first.atoms), at = first.atoms;
    const short = ([p, q]) => Math.hypot(at[p].x - at[q].x, at[p].y - at[q].y, at[p].zc - at[q].zc) < 0.7 * (covalentRadius(at[p].z) + covalentRadius(at[q].z));
    if (!found.close.length && !found.bonds.some(short)) continue;
    // (not when a number of atoms above them is theirs)
    // (the rows of both columns in one line, "C x1 y1 z1 C x2 y2 z2 ...", as a copy without line breaks has them: in turns)
    const turns = source && first.declared !== at.length && source[first.from - 1] === source[first.to - 1] ? alternateCut(at) : null;
    // most bonds of the right length: a structure read in a wrong unit (all bonds short) is not regrouped
    const ratio = found.bonds.map(([p, q]) => Math.hypot(at[p].x - at[q].x, at[p].y - at[q].y, at[p].zc - at[q].zc) / (covalentRadius(at[p].z) + covalentRadius(at[q].z))).sort((x, y) => x - y);
    if (!turns && (!ratio.length || ratio[ratio.length >> 1] < 0.85)) continue;
    // two copies of one molecule have up to one such pair per atom; a structure read in a wrong unit has more
    if (!turns && found.bonds.filter(short).length > 0.5 * at.length) continue;
    // the pages after it: structures with no count and no charge line whose atoms are not one molecule by themselves
    const segs = [first];
    for (let j = i + 1; j < structures.length && segs.length < 2; j++) {
      const s = structures[j];
      if (s.declared != null || s.charge != null || s.from - first.to > 8 || s.unit !== first.unit) break;
      if (!(s.atoms.length === 1 || piecesOf(s.atoms) > 1)) break;
      segs.push(s);
    }
    // each column one molecule; else, when atoms overlap, two forms of a complex (two pieces at most in each column, the
    // same atoms in both; a dimer with no close atoms is kept). The structure after it may be the next table instead:
    // then the first structure alone.
    const overlap = found.close.length > 0;
    // (the same rows printed twice, as over a page break, in one molecule: kept as they are, with the close atoms reported)
    if (overlap && found.close.every(([p, q]) => at[p].z === at[q].z && ['x', 'y', 'zc'].every(c => at[p][c] === at[q][c]))) {
      const twice = new Set(found.close.map(([p, q]) => Math.max(p, q))), once = at.filter((_, k) => !twice.has(k));
      // (not when every row is there twice: two copies of one structure)
      if (twice.size < once.length && piecesOf(once) === 1) continue;
    }
    // rows joined over lines that were passed over (a page break, or a number and a running title taken for one): when the rows
    // before and after that place are each one molecule with no atoms on top of each other and no bond too short, they are two
    // structures and are cut there; the cut by the bonds alone may give an atom of the first to the second
    const gapCut = rows => {
      const gaps = []; for (let k = 1; k < rows.length; k++) if (rows[k].line - rows[k - 1].line > 1) gaps.push(k);
      if (gaps.length !== 1) return null;
      const g = gaps[0], whole = part => {
        if (part.length < 2 || piecesOf(part) !== 1) return false;
        const f = findBonds(part);
        return !f.close.length && !f.bonds.some(([p, q]) => Math.hypot(part[p].x - part[q].x, part[p].y - part[q].y, part[p].zc - part[q].zc) < 0.7 * (covalentRadius(part[p].z) + covalentRadius(part[q].z)));
      };
      return whole(rows.slice(0, g)) && whole(rows.slice(g)) ? k => (k < g ? 0 : 1) : null;
    };
    const cutOf = rows => {
      const one = gapCut(rows) || bestColumnCut(rows, 1, overlap);
      if (one || !overlap) return one;
      const two = bestColumnCut(rows, 2, true), atomsOf = c => rows.filter((a, k) => two(k) === c).map(a => a.z).sort((x, y) => x - y).join();
      return two && atomsOf(0) === atomsOf(1) ? two : null;
    };
    let cut = null, rows = at;
    // (rows in turns that make two whole molecules go before any other cut)
    if (turns?.whole) { cut = turns; segs.length = 1; }
    // a structure with a count of atoms keeps its rows together (overlapping or repeated atoms are reported, not split),
    // unless rows of the table go on after it (the count was a page number above the table)
    for (let m = segs.length; m >= (first.declared != null ? 2 : 1) && !cut; m--) {
      rows = segs.slice(0, m).flatMap(s => s.atoms);
      if ((cut = cutOf(rows))) segs.length = m;
    }
    if (!cut && turns) { cut = turns; rows = at; segs.length = 1; }
    if (!cut) continue;
    // a heading of two labels such as "IM3 IM4", "TS7 TS8" or "11 12" names the columns
    const w = (first.name || '').trim().split(/\s+/), names = w.length === 2 && w.every(x => /^[A-Za-z]{0,5}-?\d+[a-z]?['′″]*$/.test(x)) ? w : sidesOf(first.from - 1);
    const last = segs[segs.length - 1], labels = first.charge === 1 && first.mult === 2;
    const made = [0, 1].map(c => ({ ...first, name: names ? names[c] : first.name ? `${first.name} (${c + 1})` : '', declared: null,
      charge: labels ? null : first.charge, mult: labels ? null : first.mult, to: last.to,
      atoms: rows.filter((a, k) => cut(k) === c) }));
    // the rows of the next pages (of a cluster in a ring, bonded to nothing above): the part of each column goes to its
    // structure when one cut is the best; else it is said that atoms are missing
    const rest = [];
    for (let j = i + segs.length, to = last.to; j < structures.length; j++) {
      const s = structures[j];
      // (a page number above the rows is not their number)
      if ((s.declared != null && s.declared === s.atoms.length) || s.charge != null || s.name || s.from - to > 8 || s.unit !== first.unit || !(s.atoms.length === 1 || piecesOf(s.atoms) > 1)) break;
      const c = restCut(made[0].atoms, made[1].atoms, s.atoms);
      if (c === null) { notices.push({ kind: 'columnRest', from: s.from, to: s.to, first: first.from, last: to }); break; }
      made[0].atoms = [...made[0].atoms, ...s.atoms.slice(0, c)]; made[1].atoms = [...made[1].atoms, ...s.atoms.slice(c)];
      made[0].to = made[1].to = to = s.to; rest.push(s);
    }
    segs.push(...rest);
    // (also for the rows of one line of the text that were divided in another way: this is worked out from the distances just as well)
    if (cut === turns || (source && source[first.from - 1] === source[first.to - 1])) notices.push({ kind: 'inTurns', line: first.from });
    else fixes.push({ line: first.from, kind: 'columnCopy', text: `${first.from}–${made[0].to}` });
    structures.splice(i, segs.length, ...made);
    for (const x of notices) if (x.structure != null && x.structure > i) x.structure = x.structure <= i + segs.length - 1 ? i : x.structure - segs.length + 2;
    i++;
  }
}

// the bonds of each atom, [j, long] (long: more than 1.1 times the sum of the covalent radii), and the atoms on top of it
// (a bond shorter than 0.7 times the sum of the covalent radii counts as close atoms: a triple bond is about 0.8 times)
function bondLists(rows) {
  const found = findBonds(rows), nb = rows.map(() => []), cl = rows.map(() => []);
  for (const [p, q] of [...found.bonds, ...found.contacts]) {
    const A = rows[p], B = rows[q], d = Math.hypot(A.x - B.x, A.y - B.y, A.zc - B.zc), r = covalentRadius(A.z) + covalentRadius(B.z);
    if (d < 0.7 * r) { cl[p].push(q); cl[q].push(p); } else { nb[p].push([q, d > 1.1 * r]); nb[q].push([p, d > 1.1 * r]); }
  }
  for (const [p, q] of found.close) { cl[p].push(q); cl[q].push(p); }
  return { rows, nb, cl, tables: null };
}

// Rows of two columns read in turns, left and right, up to the end of the shorter column; the rows after it belong to the
// longer one. Which column a row belongs to, as a function of the row index, or null when no division leaves both columns
// without close atoms and without an H with two bonds. The division with the fewest pieces (at most two each) is taken, and of
// two that are as good (an H that fits on both) the one whose bonds are nearer to the sums of the radii.
function alternateCut(rows, least = Math.max(3, Math.ceil(rows.length / 5))) {
  const n = rows.length;
  if (n < 12 || n > 1200) return null;
  const lists = bondLists(rows);
  const half = n >> 1; let best = null;
  // long: the column that goes on alone (its rows: every second one, and all after row 2m)
  for (const long of [1, 0]) {
    const S = growingSet(lists), L = growingSet(lists), short = [];
    const state = X => (X.close || X.hOver || X.pieces > 2 ? null : [X.pieces, X.long, X.narrow]);
    for (let m = 1; m <= half; m++) { S.add(2 * (m - 1) + 1 - long); short[m] = state(S); }
    for (let m = 1; m <= half; m++) L.add(2 * (m - 1) + long);
    if (n % 2) L.add(n - 1);
    for (let m = half; m >= least; m--) {
      if (m < half) L.add(2 * m + 1 - long);
      if (L.close) break;
      const a = short[m], b = state(L);
      if (!a || !b || (!long && 2 * m === n)) continue;
      const key = a.map((x, k) => x + b[k]), cmp = best ? key.findIndex((x, k) => x !== best.key[k]) : -2;
      if (cmp === -2 || (cmp >= 0 && key[cmp] < best.key[cmp])) best = { key, cuts: [{ m, long }] };
      else if (cmp === -1) best.cuts.push({ m, long });
    }
  }
  if (!best) return null;
  const cutAt = ({ m, long }) => k => (k < 2 * m ? k % 2 : long);
  const strain = cut => rows.reduce((sum, a, i) => sum + lists.nb[i].reduce((t, [j]) => {
    if (j < i || cut(i) !== cut(j)) return t;
    const b = rows[j]; return t + Math.abs(Math.hypot(a.x - b.x, a.y - b.y, a.zc - b.zc) / (covalentRadius(a.z) + covalentRadius(b.z)) - 1);
  }, 0), 0);
  const cuts = best.cuts.map(cutAt), sums = cuts.length > 1 ? cuts.map(strain) : [0];
  // (whole: one piece each, with no long bond and no narrow angle)
  return Object.assign(cuts[sums.indexOf(Math.min(...sums))], { whole: best.key.join() === '2,0,0' });
}

// Where the rows of a further page are cut into the ends of two structures: no atoms on top of each other, no H with two
// bonds, and the fewest pieces, long bonds and narrow angles, reached by one cut only. null if there is none.
function restCut(left, right, rows) {
  if (left.length + right.length + rows.length > 1200) return null;
  let best = null, ties = 0;
  const grown = (base, more) => {
    const S = growingSet(bondLists([...base, ...more])), steps = [];
    base.forEach((_, k) => S.add(k));
    for (let k = 0; ; k++) { steps.push(S.close || S.hOver ? null : [S.pieces, S.long, S.narrow]); if (k === more.length) break; S.add(base.length + k); }
    return steps;
  };
  const A = grown(left, rows), B = grown(right, [...rows].reverse());
  for (let c = 0; c <= rows.length; c++) {
    const a = A[c], b = B[rows.length - c]; if (!a || !b) continue;
    const key = a.map((x, k) => x + b[k]), cmp = best ? key.findIndex((x, k) => x !== best.key[k]) : -2;
    if (cmp === -2 || (cmp >= 0 && key[cmp] < best.key[cmp])) { best = { key, c }; ties = 0; } else if (cmp === -1) ties++;
  }
  return best && !ties ? best.c : null;
}

// number of connected pieces of the atoms
function piecesOf(atoms) {
  const { bonds, contacts } = findBonds(atoms), root = atoms.map((a, k) => k), find = k => (root[k] === k ? k : (root[k] = find(root[k])));
  for (const [p, q] of [...bonds, ...contacts]) root[find(p)] = find(q);
  return atoms.filter((a, k) => find(k) === k).length;
}

// Tables of bondLists for growingSet, made once: the bonds as flat lists (of atom k: from start[k] to start[k + 1]; to: the
// other atom, back: the place of k in the list of that atom), the coordinates, and for each atom the pairs of its bonds
// found so far to make a narrow angle (-1: not looked at yet). The cuts of a table are tried thousands of times over the
// same atoms, so each angle is worked out once.
const COS_NARROW = Math.cos(75 * Math.PI / 180);
function bondTables(lists) {
  if (lists.tables) return lists.tables;
  const { rows, nb } = lists, n = rows.length, start = new Int32Array(n + 1), first = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) { start[k + 1] = start[k] + nb[k].length; first[k + 1] = first[k] + nb[k].length ** 2; }
  const to = new Int32Array(start[n]), long = new Uint8Array(start[n]), back = new Int32Array(start[n]);
  nb.forEach((list, k) => list.forEach((x, i) => { to[start[k] + i] = x[0]; long[start[k] + i] = x[1] ? 1 : 0; back[start[k] + i] = nb[x[0]].findIndex(y => y[0] === k); }));
  const x = Float64Array.from(rows, a => a.x), y = Float64Array.from(rows, a => a.y), z = Float64Array.from(rows, a => a.zc);
  const known = new Int8Array(first[n]).fill(-1);
  // two atoms bonded to atom c (the bonds i and j of c) and not to each other, at an angle under 75 degrees
  const narrow = (c, i, j) => {
    const d = start[c + 1] - start[c], at = first[c] + i * d + j;
    if (known[at] >= 0) return known[at];
    const p = to[start[c] + i], q = to[start[c] + j];
    let v = 0, bonded = false;
    for (let e = start[p]; e < start[p + 1]; e++) if (to[e] === q) { bonded = true; break; }
    if (!bonded) {
      const u0 = x[p] - x[c], u1 = y[p] - y[c], u2 = z[p] - z[c], v0 = x[q] - x[c], v1 = y[q] - y[c], v2 = z[q] - z[c];
      v = (u0 * v0 + u1 * v1 + u2 * v2) / (Math.hypot(u0, u1, u2) * Math.hypot(v0, v1, v2)) > COS_NARROW ? 1 : 0;
    }
    return (known[at] = v);
  };
  const isH = Uint8Array.from(rows, a => (a.z === 1 ? 1 : 0));
  return (lists.tables = { n, start, to, long, back, narrow, isH, cl: lists.cl, mine: new Int32Array(Math.max(1, ...nb.map(l => l.length))), marks: new Uint8Array(n) });
}

// Atoms added one at a time to a set: connected pieces, a close pair, an H with two bonds, the number of long bonds
// (longer than 1.1 times the sum of the covalent radii) and of narrow angles. lists: the bondLists of the atoms.
function growingSet(lists, maxPieces = 1) {
  const { n, start, to, long, back, narrow, isH, cl, mine, marks } = bondTables(lists), to_ = to;
  const inS = new Uint8Array(n), root = new Int32Array(n), deg = new Int32Array(n);
  const find = k => { while (root[k] !== k) k = root[k] = root[root[k]]; return k; };
  // (work: how much was done, which grows with the square of the number of bonds of an atom where several molecules overlap)
  const S = { pieces: 0, close: false, hOver: false, long: 0, narrow: 0, size: 0, work: 0, inS, root, deg };
  // (the set emptied or made a copy of another set of the same atoms, to be used again: the cuts of a table take
  // thousands of sets that begin with the same rows)
  S.clear = () => { inS.fill(0); deg.fill(0); S.pieces = S.long = S.narrow = S.size = S.work = 0; S.close = S.hOver = false; return S; };
  S.copy = T => { inS.set(T.inS); root.set(T.root); deg.set(T.deg); S.pieces = T.pieces; S.long = T.long; S.narrow = T.narrow; S.size = T.size; S.work = T.work; S.close = T.close; S.hOver = T.hOver; return S; };
  S.add = k => {
    inS[k] = 1; root[k] = k; S.pieces++; S.size++;
    const near = cl[k];
    for (let i = 0; i < near.length; i++) if (inS[near[i]]) S.close = true;
    // mine: the bonds of k (their places in its list) to atoms of the set
    const s = start[k], d = start[k + 1] - s; let m = 0, angles = 0;
    for (let i = 0; i < d; i++) if (inS[to[s + i]]) mine[m++] = i;
    S.work += 1 + d + m * m * 4;
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) angles += narrow(k, mine[a], mine[b]);
    for (let a = 0; a < m; a++) {
      const e = s + mine[a], j = to[e], sj = start[j], dj = start[j + 1] - sj, mk = back[e];
      for (let i = 0; i < dj; i++) if (i !== mk && inS[to[sj + i]]) angles += narrow(j, mk, i);
    }
    S.narrow += angles;
    for (let a = 0; a < m; a++) {
      const e = s + mine[a], j = to[e];
      if (++deg[k] > 1 && isH[k]) S.hOver = true;
      if (++deg[j] > 1 && isH[j]) S.hOver = true;
      if (long[e]) S.long++;
      const p = find(k), q = find(j); if (p !== q) { root[p] = q; S.pieces--; }
    }
  };
  S.ok = () => S.size > 0 && S.pieces <= maxPieces && !S.close && !S.hOver;
  // The rows from `from` up or down to `to` (not included) as add() would take them, without adding them: the row at which
  // two atoms come on top of each other (S.stop; `to` if none) and the work up to it (S.ahead). Much less than adding.
  S.tryRows = (from, to, step) => {
    marks.set(inS); S.ahead = 0;
    for (let k = from; k !== to; k += step) {
      marks[k] = 1;
      const near = cl[k], s = start[k], e = start[k + 1]; let m = 0, hit = false;
      for (let i = 0; i < near.length; i++) if (marks[near[i]]) hit = true;
      for (let i = s; i < e; i++) m += marks[to_[i]];
      S.ahead += 1 + e - s + m * m * 4;
      if (hit) { S.stop = k; return; }
    }
    S.stop = to;
  };
  return S;
}

// The cut of the rows into the left (0) and right (1) column, as a function of the row index, or null. On each page
// but the last, the left and the right column have the same number of rows (within 2); on the last page the cut may
// fall anywhere (the right column may have no rows there). Up to three pages. For each cut of the pages before the
// last, both columns are grown one row at a time over the last page, so the checks take about n² steps per page.
let cutWork = 0; // the work of all cuts of one text
function bestColumnCut(rows, maxPieces = 1, sameAtoms = false) {
  const n = rows.length;
  if (n > 600) return null;
  const lists = bondLists(rows), cl = lists.cl;
  // unlike: atoms of each element in one column but not in the other, from the counts of the elements up to each row
  const els = [...new Set(rows.map(a => a.z))], upTo = [els.map(() => 0)];
  rows.forEach((a, k) => { upTo.push(upTo[k].slice()); upTo[k + 1][els.indexOf(a.z)]++; });
  const unlike = (pre, c) => {
    const left = els.map(() => 0);
    for (const [f, t, col] of [...pre, [pre.length ? pre[pre.length - 1][1] : 0, c, 0]]) if (!col) els.forEach((e, i) => { left[i] += upTo[t][i] - upTo[f][i]; });
    return left.reduce((sum, x, i) => sum + Math.abs(2 * x - upTo[n][i]), 0);
  };
  // (given up past a limit of steps and of work: three or more molecules on top of each other are not two columns)
  let steps = 0, work = 0;
  const tooMuch = () => steps > 1e6 || work > 1.5e7 || cutWork > 1e9;
  const A = growingSet(lists, maxPieces), B = growingSet(lists, maxPieces);
  // A column with its rows of the pages before the last, as lastPage begins: the rows are added in their order. The sets
  // after each page are kept (kept[column][page]: the set and its rows of that page, from and to), since the next cut
  // mostly has the same rows on the pages before and the same or a few more on this one; only the new rows are added.
  const kept = [0, 1].map(() => [0, 1].map(() => ({ set: null, from: -1, to: -1 })));
  const startOf = (S, column, pre) => {
    let last = null;
    for (let page = 0; 2 * page < pre.length; page++) {
      const [from, to] = pre[2 * page + column], x = kept[column][page];
      const again = x.from !== from || x.to > to;
      if (again) { x.set = x.set || growingSet(lists, maxPieces); if (last) x.set.copy(last); else x.set.clear(); x.from = x.to = from; }
      // (the sets kept for the pages after this one began with other rows)
      if (again || x.to < to) for (let later = page + 1; later < kept[column].length; later++) kept[column][later].from = -1;
      for (; x.to < to; x.to++) x.set.add(x.to);
      last = x.set;
    }
    if (last) S.copy(last); else S.clear();
  };
  const backOk = new Uint8Array(n + 1), backLong = new Int32Array(n + 1), backNarrow = new Int32Array(n + 1);
  // the pairs of close atoms p < q in the order of q (those of q: from closeAt[q] to closeAt[q + 1])
  const closeP = [], closeQ = [], closeAt = new Int32Array(n + 1);
  cl.forEach((list, q) => { for (const p of list) if (p < q) { closeP.push(p); closeQ.push(q); } closeAt[q + 1] = closeP.length; });
  for (let pages = 1; pages <= 3; pages++) {
    let best = null, ties = 0;
    // pre: [from, to, column] of the rows on the pages before the last
    const lastPage = (pre, slack) => {
      const pos = pre.length ? pre[pre.length - 1][1] : 0;
      startOf(A, 0, pre); startOf(B, 1, pre);
      if (A.close || B.close) { work += A.work + B.work; cutWork += A.work + B.work; return; }
      steps += n - pos;
      // first where atoms come on top of each other in each column as its rows are added (the right one from the end
      // upward, the left one downward): mostly before the two meet, and then no cut of this page is taken
      const max = n - (pages === 1 ? 1 : 0);
      B.tryRows(n - 1, pos, -1); A.tryRows(pos, max, 1);
      if (B.stop >= A.stop) { const w = A.work + A.ahead + B.work + B.ahead; work += w; cutWork += w; return; }
      // the right column from row c to the end: backOk[c] (0: atoms on top of each other from there on, 1: not a column,
      // 2: a column), its long bonds and its narrow angles
      backOk.fill(0, pos + 1);
      backOk[n] = B.ok() ? 2 : 1; backLong[n] = B.long; backNarrow[n] = B.narrow;
      for (let c = n - 1; c > pos; c--) { B.add(c); if (B.close) break; backOk[c] = B.ok() ? 2 : 1; backLong[c] = B.long; backNarrow[c] = B.narrow; }
      for (let c = pos + 1; c <= max; c++) {
        A.add(c - 1); if (A.close) break;
        if (backOk[c] !== 2 || !A.ok()) continue;
        // fewest long bonds, then fewest narrow angles, then the closest numbers of rows in the two columns of a page,
        // then, for two forms of one structure, the fewest atoms that one column has and the other lacks
        const key = [A.long + backLong[c], A.narrow + backNarrow[c], slack, sameAtoms ? unlike(pre, c) : 0], cmp = best ? key.findIndex((x, i) => x !== best.key[i]) : -2;
        if (cmp === -2 || (cmp >= 0 && key[cmp] < best.key[cmp])) { best = { key, cuts: [...pre.map(x => x[1]), c] }; ties = 0; }
        else if (cmp === -1) ties++;
      }
      work += A.work + B.work; cutWork += A.work + B.work;
    };
    // pairs of close atoms must fall in different columns (the pairs up to the pages before were looked at there)
    const walk = (pre, page, slack) => {
      if (tooMuch()) return;
      if (pre.length) {
        const from = pre[pre.length - 2][0], end = pre[pre.length - 1][1], colorOf = k => { for (const [f, t, c] of pre) if (k >= f && k < t) return c; return -1; };
        for (let k = closeAt[from]; k < closeAt[end]; k++) if (colorOf(closeP[k]) === colorOf(closeQ[k])) return;
      }
      if (page === pages) { lastPage(pre, slack); return; }
      const pos = pre.length ? pre[pre.length - 1][1] : 0;
      for (let L = 1; pos + 2 * L - 2 < n; L++) for (let d = -2; d <= 2; d++) {
        const mid = pos + L, end = pos + 2 * L + d;
        if (end <= mid || end >= n) continue;
        walk([...pre, [pos, mid, 0], [mid, end, 1]], page + 1, slack + Math.abs(d));
      }
    };
    walk([], 1, 0);
    if (tooMuch()) return null;
    if (!best) continue;
    if (ties) return null;
    const cuts = best.cuts;
    return k => { let c = 0; for (const x of cuts) if (k >= x) c ^= 1; return c; };
  }
  return null;
}
// Whether rows under the heading of a table of other values are the coordinates of a molecule all the same ("Conformer 1
// for NMR calculation", "MMFF force field"): no two atoms closer than half the sum of their radii, and each atom bonded to
// another (in angstrom or in Bohr). The three values of a table of shifts, charges or forces give points far apart or
// on top of each other.
export function looksMolecule(atoms) {
  const list = atoms.filter(a => a.el && a.el.z);
  if (list.length < 2 || list.length > 2000) return false;
  return [1, BOHR].some(f => {
    const g = pieceGraph(f), p = list.map(a => coordsOf(a).map(v => v * f));
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) {
      const d = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1], p[i][2] - p[j][2]);
      if (d <= 0.5 * (covalentRadius(list[i].el.z) + covalentRadius(list[j].el.z))) return false;
    }
    g.add(list);
    // (a halide or a metal ion of groups 1 and 2 bonded to nothing, within 5 Å of another atom, is a counter-ion of a salt:
    // the Cl- of a pyridinium chloride)
    const ion = i => (HALOGENS.has(list[i].el.z) || IONIC.has(list[i].el.z)) && p.some((q, j) => j !== i && Math.hypot(q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]) <= 5);
    const ions = g.degree.filter((d, i) => !d && ion(i)).length;
    return g.degree.every((d, i) => d > 0 || ion(i)) && g.count - ions <= Math.ceil(list.length / 3) && ions < list.length - 1;
  });
}
const HALOGENS = new Set([9, 17, 35, 53]);
// Rows that can only be coordinates, whatever the heading says ("DFT calculation for 77Se shieldings, model for CH2Cl2"):
// ten atoms or more that make a molecule, four decimals or more in every value, and values of both signs in two columns
export function surelyXyz(atoms) {
  if (atoms.length < 10 || atoms.length > 2000) return false;
  const rows = atoms.map(a => a.coords.map(String));
  return rows.every(r => r.every(v => /\.\d{4,}$/.test(v))) && [0, 1, 2].filter(c => rows.some(r => +r[c] > 0) && rows.some(r => +r[c] < 0)).length >= 2 && looksMolecule(atoms);
}
// The atoms of rows ([symbol, x, y, z] as text) bonded to another of them or of the rows read before them, none too close.
export function bondedCount(rows, before, f = 1) {
  const at = r => { const e = elementOf(r[0]), p = r.slice(1, 4).map(v => f * parseFloat(String(v).replace(/[\u2212\u2013]/, '-'))); return e && e.z && p.every(Number.isFinite) ? { z: e.z, p } : null; };
  const mine = rows.map(at), all = [...mine, ...before.map(at)].filter(Boolean);
  let n = 0;
  for (const a of mine) {
    if (!a) continue;
    let bonded = false;
    for (const b of all) {
      if (b === a) continue;
      const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]), r = covalentRadius(a.z) + covalentRadius(b.z);
      if (d < 0.5 * r) return -1;
      if (d < 1.2 * r) bonded = true;
    }
    if (bonded) n++;
  }
  return n;
}
// the usual distance between the lines of two rows (2 in a text with an empty line after each row)
export function usualStep(atoms) {
  const steps = []; for (let k = Math.max(1, atoms.length - 40); k < atoms.length; k++) if (atoms[k].line !== atoms[k - 1].line) steps.push(atoms[k].line - atoms[k - 1].line);
  return steps.length ? steps.sort((a, b) => a - b)[steps.length >> 1] : 1;
}
// Whether the atoms `from` to `to` of two tables side by side go on with them: two in one line, or bonded to one of the tables
// (without line breaks, also in turns to both)
export function goesOn(atoms, from, to) {
  const before = atoms.slice(0, from), rows = atoms.slice(from, to).map(xyzRow), run = before.length > 2 && before[0].line === before[2].line;
  if (!run && atoms.slice(from, to).some((a, k, all) => k && a.line === all[k - 1].line)) return true;
  const side = sidesOfPairs(before); if (!side) return true;
  const [L, R] = [0, 1].map(c => before.filter((_, k) => side[k] === c).map(xyzRow)), [even, odd] = [0, 1].map(c => rows.filter((_, k) => k % 2 === c));
  return joinsOn(L, rows) || joinsOn(R, rows) || (run && odd.length > 0 && ((joinsOn(L, even) && joinsOn(R, odd)) || (joinsOn(R, even) && joinsOn(L, odd))));
}
const xyzRow = a => ({ el: a.el, coords: [a.x, a.y, a.zc] });
// The table (0 or 1) of each atom of two tables side by side, or null: on their lines the first and the second of each row, and all
// rows with one atom to the same table; without line breaks one by one, up to the end of the shorter table.
export function sidesOfPairs(atoms) {
  const at = new Map(); atoms.forEach((a, k) => { if (at.has(a.line)) at.get(a.line).push(k); else at.set(a.line, [k]); });
  const rows = [...at.values()], pairs = rows.filter(r => r.length === 2).length;
  if (rows.some(r => r.length > 2)) { const cut = alternateCut(atoms, 3); return cut ? atoms.map((_, k) => cut(k)) : null; }
  if (pairs < 3 || rows.findIndex(r => r.length === 1) !== (pairs === rows.length ? -1 : pairs) || atoms.length > 1200) return null;
  const sides = long => { const s = []; for (const r of rows) r.forEach((k, c) => { s[k] = r.length === 2 ? c : long; }); return s; };
  if (pairs === rows.length) return sides(0);
  // (close pairs and H atoms with two bonds, then pieces, long bonds and narrow angles)
  const score = s => {
    const lists = bondLists(atoms), sum = [0, 0, 0, 0];
    for (const c of [0, 1]) { const S = growingSet(lists); atoms.forEach((_, k) => { if (s[k] === c) S.add(k); }); [S.close + S.hOver, S.pieces, S.long, S.narrow].forEach((x, k) => { sum[k] += x; }); }
    return sum;
  };
  const [p, q] = [0, 1].map(c => score(sides(c))), k = p.findIndex((x, i) => x !== q[i]);
  return k < 0 ? null : sides(p[k] < q[k] ? 0 : 1);
}

// Whether atoms of two sets of rows lie on top of each other (closer than 0.6 times a bond, in angstrom and in Bohr)
export function overlaps(above, below) {
  const p = above.map(a => coordsOf(a)), q = below.map(a => coordsOf(a));
  return q.some((v, i) => p.some((u, j) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 0.6 * (covalentRadius(above[j].el.z) + covalentRadius(below[i].el.z))));
}

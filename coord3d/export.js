// Files written by Coord3D: XYZ, Gaussian input, ORCA input, CSV, PDB, MOL, SDF, MOL2. Coordinates are in angstrom.
import { BOHR } from './elements.js?v=20261222-8';
// (a value too long for its field is still set off by a space: "Cl -900000.00000000 -900000.00000000")
const num = (v, d = 8, w = 16) => ' ' + (Object.is(Number(v.toFixed(d)), -0) ? 0 : v).toFixed(d).padStart(w - 1);
const sym = a => a.sym.padEnd(2);
const oneLine = s => String(s || '').replace(/\s+/g, ' ').trim();

// A title for formats that take ASCII only (MOL, SDF, PDB, MOL2): superscript and subscript digits, primes, dashes and
// letters with marks become their ASCII forms (Davidiin ¹C₄ -> Davidiin 1C4, Å -> A), Greek letters their names; what
// is left outside ASCII becomes "?".
const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Δ: 'Delta', Ω: 'Omega' };
// (µ, the micro sign, is μ after NFKD; ∆, the increment sign, is Delta)
const asciiTitle = name => oneLine(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‐-―−]/g, '-').replace(/[′‘’]/g, "'").replace(/[″“”]/g, '"')
  .replace(/∆/g, 'Δ').replace(/[αβγδεζηθκλμνξπρστφχψωΔΩ]/g, c => GREEK[c]).replace(/[^\x20-\x7E]/g, '?');

export const defaultName = index => `structure-${index + 1}`;

// A file name from the name of a structure: characters that file systems do not accept become "_".
export function fileName(name, fallback = 'structure') {
  let s = oneLine(name).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, '_').replace(/\s/g, '_').replace(/_+/g, '_').replace(/^[._]+|[._]+$/g, '');
  if (s.length > 80) s = s.slice(0, 80).replace(/[._]+$/, '');
  if (!s) s = fallback;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = '_' + s;
  return s;
}

export function toXyz(structure, name) {
  return [String(structure.atoms.length), oneLine(name), ...structure.atoms.map(a => `${sym(a)}${num(a.x)}${num(a.y)}${num(a.zc)}`)].join('\n') + '\n';
}
export const toXyzAll = (structures, names) => structures.map((s, i) => toXyz(s, names[i])).join('');

// Unit of the coordinates set by the Units keyword of a Gaussian route line (Units=AU, Units(AU), Units=(AU,Rad),
// Units=Ang): 'bohr', 'angstrom', 'conflict' (both) or null when the keyword is absent. Commas may already be spaces.
// A comment (from ! to the end of the line) is not read.
export function gaussianUnits(route) {
  // (every Units keyword counts: "Units=AU Units=Ang" gives both)
  const all = [...String(route).replace(/!.*/g, '').matchAll(/\bunits\s*(?:=\s*(\([^)]*\)|[^\s/()]+)|(\([^)]*\)))/gi)];
  if (!all.length) return null;
  const opts = all.map(m => (m[1] || m[2]).replace(/[()]/g, ' ')).join(' '), au = /\bau\b/i.test(opts), ang = /\bang\b/i.test(opts);
  return au && ang ? 'conflict' : au ? 'bohr' : ang ? 'angstrom' : null;
}

// Gaussian input: route, blank, title, blank, charge and multiplicity, atoms, blank.
// With Units=AU in the route, the coordinates are written in Bohr; with both AU and Ang the unit is unclear and null
// is returned. Link 0 commands typed before the route ("%nprocshared=8 # opt") are written on lines of their own. A title
// starting with ! (a comment for Gaussian), @ (a file to include) or # is written without them.
// The route as written to the file and the Link 0 commands before it: { link0, route }, or null when a word before the
// route is not a Link 0 command.
export function gjfRoute(route) {
  let r = oneLine(route) || '#', link0 = [];
  if (r.startsWith('%')) {
    const h = r.indexOf('#');
    link0 = (h < 0 ? r : r.slice(0, h)).split(' ').filter(Boolean);
    r = h < 0 ? '#' : r.slice(h);
    if (link0.some(x => !x.startsWith('%'))) return null;
  }
  return { link0, route: r.startsWith('#') ? r : '# ' + r };
}
export function toGjf(structure, name, { route, charge = 0, mult = 1 }) {
  const g = gjfRoute(route); if (!g) return null;
  const { link0, route: r } = g;
  const u = gaussianUnits(r);
  if (u === 'conflict') return null;
  const k = u === 'bohr' ? 1 / BOHR : 1;
  return [...link0, r, '', oneLine(name).replace(/^[!@#\s]+/, '') || 'Title', '', `${charge} ${mult}`, ...structure.atoms.map(a => ` ${sym(a)}${num(a.x * k)}${num(a.y * k)}${num(a.zc * k)}`), '', ''].join('\n');
}

// Unit of the coordinates set on an ORCA keyword line: 'bohr' with Bohrs, 'angstrom' with Angs or neither,
// null when both are given (ORCA 6 manual, 2.2.1: Angstrom is the default; ! Bohrs reads the coordinates in Bohr).
// A comment (from # to the next # or the end of the line) is not read.
export function orcaUnits(keywords) {
  const s = String(keywords || '').replace(/#[^#]*(?:#|$)/g, ' '), bohr = /(?:^|[\s!])bohrs(?=\s|$)/i.test(s), ang = /(?:^|[\s!])angs(?=\s|$)/i.test(s);
  return bohr && ang ? null : bohr ? 'bohr' : 'angstrom';
}

// ORCA input: keyword line, "* xyz charge multiplicity", atoms, "*". With Bohrs on the keyword line the coordinates
// are written in Bohr; with both Angs and Bohrs the unit is unclear and null is returned.
export function toOrca(structure, name, { keywords, charge = 0, mult = 1 }) {
  const k = oneLine(keywords) || '!', u = orcaUnits(k);
  if (!u) return null;
  const f = u === 'bohr' ? 1 / BOHR : 1;
  // a # in the name would end the comment line ("Conformer #1")
  return [`# ${oneLine(name).replace(/#/g, '')}`, k.startsWith('!') ? k : '! ' + k, '', `* xyz ${charge} ${mult}`, ...structure.atoms.map(a => `  ${sym(a)}${num(a.x * f)}${num(a.y * f)}${num(a.zc * f)}`), '*', ''].join('\n');
}

const csvCell = v => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
// CSV: one row per atom. Names starting with = + - @ get a leading apostrophe so that spreadsheets do not run them.
export function toCsv(structures, names) {
  const rows = [['structure', 'atom', 'element', 'atomic_number', 'x_angstrom', 'y_angstrom', 'z_angstrom']];
  structures.forEach((s, k) => s.atoms.forEach((a, i) => rows.push([/^[=+\-@]/.test(oneLine(names[k])) ? "'" + oneLine(names[k]) : oneLine(names[k]), i + 1, a.sym, a.z, num(a.x, 8, 0).trim(), num(a.y, 8, 0).trim(), num(a.zc, 8, 0).trim()])));
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// PDB (wwPDB format 3.3): one HETATM record per atom in residue UNL 1 (2, 3, ... when atom names run out) of chain A, then CONECT records for the bonds
// found from distances. PDB has no bond orders. Coordinates have three decimals (8.3 columns), so values must lie
// between -999.999 and 9999.999; atom serial numbers have five columns. Returns null when the structure does not fit.
export function toPdb(structure, name, bonds) {
  const atoms = structure.atoms;
  const f3 = v => (Object.is(Number(v.toFixed(3)), -0) ? 0 : v).toFixed(3).padStart(8);
  // check the written text itself, so values such as -999.9995 that round to -1000.000 are refused
  if (atoms.length > 99999 || atoms.some(a => [a.x, a.y, a.zc].some(v => !Number.isFinite(v) || f3(v).length > 8))) return null;
  let count = {}, residue = 1;
  const lines = [];
  const title = asciiTitle(name).slice(0, 70);
  if (title) lines.push(('COMPND    ' + title).padEnd(80).trimEnd());
  atoms.forEach((a, i) => {
    const el = a.sym.toUpperCase();
    // atom names: element and its count in the residue (C1, H12), unique within the residue; a name that no longer
    // fits four columns (C1000, CL100) starts the next residue. One-letter elements start in column 14.
    if ((el + ((count[el] || 0) + 1)).length > 4) { count = {}; residue++; }
    const nm = el + (count[el] = (count[el] || 0) + 1);
    const name4 = (el.length === 1 && nm.length < 4 ? ' ' + nm : nm).padEnd(4);
    lines.push(`HETATM${String(i + 1).padStart(5)} ${name4} UNL A${String(residue).padStart(4)}    ${f3(a.x)}${f3(a.y)}${f3(a.zc)}  1.00  0.00          ${el.padStart(2)}`);
  });
  const partners = atoms.map(() => []);
  for (const [i, j] of bonds || []) { partners[i].push(j + 1); partners[j].push(i + 1); }
  partners.forEach((list, i) => { list.sort((p, q) => p - q); for (let k = 0; k < list.length; k += 4) lines.push('CONECT' + [i + 1, ...list.slice(k, k + 4)].map(v => String(v).padStart(5)).join('')); });
  lines.push('END');
  return lines.join('\n') + '\n';
}

// MOL (CTfile V2000) with the bond orders and formal charges from perceiveBondOrders (aromatic rings in one Kekulé
// form, charges in M  CHG lines). V2000 holds at most 999 atoms and bonds, and coordinates in 10.4 columns.
// Returns null when the structure does not fit.
export function toMol(structure, name, bonds, { orders, charges }) {
  const atoms = structure.atoms;
  const f4 = v => (Object.is(Number(v.toFixed(4)), -0) ? 0 : v).toFixed(4).padStart(10);
  if (atoms.length > 999 || bonds.length > 999 || atoms.some(a => [a.x, a.y, a.zc].some(v => !Number.isFinite(v) || f4(v).length > 10))) return null;
  const p3 = v => String(v).padStart(3);
  const lines = [asciiTitle(name).slice(0, 80), '  Coord3D' + ' '.repeat(11) + '3D', '',
    `${p3(atoms.length)}${p3(bonds.length)}  0  0  0  0  0  0  0  0999 V2000`];
  for (const a of atoms) lines.push(`${f4(a.x)}${f4(a.y)}${f4(a.zc)} ${a.sym.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`);
  bonds.forEach(([i, j], k) => lines.push(`${p3(i + 1)}${p3(j + 1)}${p3(orders[k])}  0`));
  const charged = charges.map((q, i) => [i + 1, q]).filter(([, q]) => q);
  for (let k = 0; k < charged.length; k += 8) {
    const part = charged.slice(k, k + 8);
    lines.push('M  CHG' + p3(part.length) + part.map(([i, q]) => ` ${String(i).padStart(3)} ${String(q).padStart(3)}`).join(''));
  }
  lines.push('M  END');
  return lines.join('\n') + '\n';
}

// SDF: MOL blocks, each followed by $$$$. items: [{ structure, name, bonds, perceived }]. Null when one does not fit.
export function toSdf(items) {
  const blocks = items.map(x => toMol(x.structure, x.name, x.bonds, x.perceived));
  return blocks.some(b => b == null) ? null : blocks.map(b => b + '$$$$\n').join('');
}

// SYBYL atom type (Tripos MOL2) from the element, bond orders and formal charges.
function sybylType(i, atoms, nb, charges) {
  const a = atoms[i], list = nb[i], degree = list.length;
  const double = list.filter(x => x.order === 2).length, triple = list.filter(x => x.order === 3).length;
  const multipleAt = j => nb[j].some(x => x.order > 1);
  switch (a.sym) {
    case 'C':
      if (triple || double >= 2) return 'C.1';
      if (double) return 'C.2';
      // C.cat is for the centre of a guanidinium or amidinium ion (C bonded to two or three N) in the Tripos table; other
      // carbocations are planar C.2
      if (charges[i] > 0 && degree === 3) return list.filter(x => atoms[x.j].sym === 'N').length >= 2 ? 'C.cat' : 'C.2';
      return 'C.3';
    case 'N':
      if (triple || double >= 2) return 'N.1';
      if (degree === 4) return 'N.4';
      if (double) return charges[i] > 0 && degree === 3 ? 'N.pl3' : 'N.2';
      // amide N: bonded to a carbon with =O or =S
      if (list.some(x => atoms[x.j].sym === 'C' && nb[x.j].some(y => y.order === 2 && (atoms[y.j].sym === 'O' || atoms[y.j].sym === 'S')))) return 'N.am';
      if (degree === 3 && list.some(x => multipleAt(x.j))) return 'N.pl3';
      return 'N.3';
    case 'O': {
      if (degree === 1) {
        const c = list[0].j, s = atoms[c].sym;
        // carboxylate, phosphate and sulfonate O (terminal O on a centre that also carries O-)
        const terminal = nb[c].filter(x => atoms[x.j].sym === 'O' && nb[x.j].length === 1);
        if ((s === 'C' || s === 'P' || s === 'S') && terminal.length >= 2 && terminal.some(x => charges[x.j] < 0)) return 'O.co2';
      }
      return double ? 'O.2' : 'O.3';
    }
    case 'S': {
      const oxo = list.filter(x => x.order === 2 && atoms[x.j].sym === 'O' && nb[x.j].length === 1).length;
      const oMinus = list.filter(x => atoms[x.j].sym === 'O' && nb[x.j].length === 1 && charges[x.j] < 0).length;
      if (oxo + oMinus >= 2 && oxo >= 1) return 'S.O2';
      if (oxo === 1) return 'S.O';
      if (double) return 'S.2';
      return 'S.3';
    }
    case 'P': return 'P.3';
    default: return a.sym;
  }
}

// Six-membered rings of C and pyridine-type N whose bonds alternate single and double (one Kekulé form) and that are
// planar within 0.1 Å: written as aromatic (C.ar, N.ar, bond type ar). Other rings keep their Kekulé bonds.
function aromaticRings(atoms, nb) {
  const n = atoms.length, rings = [], seen = new Set();
  const okAtom = i => (atoms[i].sym === 'C' && nb[i].length <= 3) || (atoms[i].sym === 'N' && nb[i].length === 2);
  for (let a = 0; a < n; a++) {
    if (!okAtom(a)) continue;
    const path = [a];
    const walk = () => {
      const last = path[path.length - 1];
      for (const { j } of nb[last]) {
        if (path.length === 6) { if (j === a) { const key = [...path].sort((x, y) => x - y).join(','); if (!seen.has(key)) { seen.add(key); rings.push([...path]); } } continue; }
        if (j <= a || path.includes(j) || !okAtom(j)) continue;
        path.push(j); walk(); path.pop();
      }
    };
    walk();
  }
  const orderOf = (i, j) => nb[i].find(x => x.j === j).order;
  const planar = ring => {
    const p = ring.map(i => [atoms[i].x, atoms[i].y, atoms[i].zc]), c = [0, 1, 2].map(k => p.reduce((s, q) => s + q[k], 0) / 6);
    const m = [0, 0, 0];
    for (let k = 0; k < 6; k++) { const u = p[k], v = p[(k + 1) % 6]; m[0] += (u[1] - v[1]) * (u[2] + v[2]); m[1] += (u[2] - v[2]) * (u[0] + v[0]); m[2] += (u[0] - v[0]) * (u[1] + v[1]); }
    const len = Math.hypot(...m); if (!len) return false;
    return p.every(q => Math.abs(((q[0] - c[0]) * m[0] + (q[1] - c[1]) * m[1] + (q[2] - c[2]) * m[2]) / len) < 0.1);
  };
  return rings.filter(ring => {
    const o = ring.map((i, k) => orderOf(i, ring[(k + 1) % 6]));
    return o.every((x, k) => (x === 1 || x === 2) && x !== o[(k + 1) % 6]) && planar(ring);
  });
}

// MOL2 (Tripos): SYBYL atom types, bond orders 1, 2, 3 and ar (see aromaticRings) and formal charges in
// UNITY_ATOM_ATTR. The partial charge column is 0 (NO_CHARGES).
export function toMol2(structure, name, bonds, { orders, charges }) {
  const atoms = structure.atoms;
  // a space before each coordinate, also when a value fills its width (-20000.0000)
  const f4 = v => ' ' + (Object.is(Number(v.toFixed(4)), -0) ? 0 : v).toFixed(4).padStart(10);
  if (atoms.some(a => [a.x, a.y, a.zc].some(v => !Number.isFinite(v)))) return null;
  const nb = atoms.map(() => []);
  bonds.forEach(([i, j], k) => { nb[i].push({ j, order: orders[k] }); nb[j].push({ j: i, order: orders[k] }); });
  const count = {}, w = String(Math.max(atoms.length, bonds.length)).length + 1;
  const arAtom = new Set(), arBond = new Set();
  for (const ring of aromaticRings(atoms, nb)) ring.forEach((i, k) => { const j = ring[(k + 1) % 6]; arAtom.add(i); arBond.add(i < j ? `${i},${j}` : `${j},${i}`); });
  const typeOf = i => arAtom.has(i) && !charges[i] ? (atoms[i].sym === 'C' ? 'C.ar' : 'N.ar') : sybylType(i, atoms, nb, charges);
  // (a name starting with # or @ would be read as a comment or a section heading)
  const title = asciiTitle(name).replace(/^[#@\s]+/, '') || 'structure';
  const lines = ['@<TRIPOS>MOLECULE', title, ` ${atoms.length} ${bonds.length} 1 0 0`, 'SMALL', 'NO_CHARGES', '', '@<TRIPOS>ATOM'];
  atoms.forEach((a, i) => {
    const n = (count[a.sym] = (count[a.sym] || 0) + 1);
    lines.push(`${String(i + 1).padStart(w)} ${(a.sym + n).padEnd(5)}${f4(a.x)}${f4(a.y)}${f4(a.zc)} ${typeOf(i).padEnd(5)}  1 UNL1    0.0000`);
  });
  // formal charges in the UNITY_ATOM_ATTR section (read by Open Babel; RDKit does not read this section and sets the
  // charges of N and O from their types, so a charged C becomes a radical there)
  const charged = charges.map((q, i) => [i + 1, q]).filter(([, q]) => q);
  if (charged.length) { lines.push('@<TRIPOS>UNITY_ATOM_ATTR'); for (const [i, q] of charged) lines.push(`${i} 1`, `charge ${q}`); }
  lines.push('@<TRIPOS>BOND');
  bonds.forEach(([i, j], k) => lines.push(`${String(k + 1).padStart(w)}${String(i + 1).padStart(w)}${String(j + 1).padStart(w)} ${arBond.has(i < j ? `${i},${j}` : `${j},${i}`) ? 'ar' : orders[k]}`));
  return lines.join('\n') + '\n';
}

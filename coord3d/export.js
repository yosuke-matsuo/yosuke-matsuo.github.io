// Files written by Coord3D: XYZ, Gaussian input, ORCA input, CSV, PDB. Coordinates are in angstrom.
const num = (v, d = 8, w = 16) => (Object.is(Number(v.toFixed(d)), -0) ? 0 : v).toFixed(d).padStart(w);
const sym = a => a.sym.padEnd(2);
const oneLine = s => String(s || '').replace(/\s+/g, ' ').trim();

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

// Gaussian input: route, blank, title, blank, charge and multiplicity, atoms, blank.
export function toGjf(structure, name, { route, charge = 0, mult = 1 }) {
  const r = oneLine(route) || '#';
  return [r.startsWith('#') ? r : '# ' + r, '', oneLine(name) || 'Title', '', `${charge} ${mult}`, ...structure.atoms.map(a => ` ${sym(a)}${num(a.x)}${num(a.y)}${num(a.zc)}`), '', ''].join('\n');
}

// ORCA input: keyword line, "* xyz charge multiplicity", atoms, "*".
export function toOrca(structure, name, { keywords, charge = 0, mult = 1 }) {
  const k = oneLine(keywords) || '!';
  return [`# ${oneLine(name)}`, k.startsWith('!') ? k : '! ' + k, '', `* xyz ${charge} ${mult}`, ...structure.atoms.map(a => `  ${sym(a)}${num(a.x)}${num(a.y)}${num(a.zc)}`), '*', ''].join('\n');
}

const csvCell = v => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
// CSV: one row per atom. Names starting with = + - @ get a leading apostrophe so that spreadsheets do not run them.
export function toCsv(structures, names) {
  const rows = [['structure', 'atom', 'element', 'atomic_number', 'x_angstrom', 'y_angstrom', 'z_angstrom']];
  structures.forEach((s, k) => s.atoms.forEach((a, i) => rows.push([/^[=+\-@\t]/.test(oneLine(names[k])) ? "'" + oneLine(names[k]) : oneLine(names[k]), i + 1, a.sym, a.z, num(a.x, 8, 0), num(a.y, 8, 0), num(a.zc, 8, 0)])));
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
  const title = oneLine(name).replace(/[^\x20-\x7E]/g, '?').slice(0, 70);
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

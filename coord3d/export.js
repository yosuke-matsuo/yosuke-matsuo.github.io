// Files written by Coord3D: XYZ, Gaussian input, ORCA input, CSV. Coordinates are in angstrom.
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

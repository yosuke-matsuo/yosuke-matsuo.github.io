// Coord3D: reading pasted coordinates, checks and written files (Node, no browser).
//   node --test _dev/tests/coord3d.test.mjs   (in the website repository)
//   node --test tests/*.test.mjs              (in a release copy, where coord3d/ is next to tests/)
// Checks that need the rest of the website (the atomic weights of HRMS Calc, the script that writes the English page)
// are skipped where it is not there.
// All samples are made up for these tests (textbook molecules); no text from a real SI is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// the folder that holds coord3d/: the website repository (two levels up) or a release copy (one level up)
const root = (() => { let d = path.dirname(fileURLToPath(import.meta.url)); for (let i = 0; i < 3; i++, d = path.dirname(d)) if (fs.existsSync(path.join(d, 'coord3d', 'parse.js'))) return d; throw Error('coord3d/ not found'); })();
const load = f => import(pathToFileURL(path.join(root, ...f.split('/'))).href);
const { parseCoordinates } = await load('coord3d/parse.js');
const { cleanLine, elementOf, readAtom } = await load('coord3d/tokens.js');
const { plainTitle } = await load('coord3d/titles.js');
const { analyze, formulaText, molecularWeight, findBonds, spinPossible, summarizeFixes, lineRanges, distance, angle, dihedral, mirrorImage, superpose, FIX_ORDER } = await load('coord3d/analyze.js');
const { toXyz, toXyzAll, toGjf, toOrca, toCsv, toPdb, toMol, toSdf, toMol2, fileName, gaussianUnits } = await load('coord3d/export.js');
const { perceiveBondOrders, checkInputBonds } = await load('coord3d/bondorder.js');
const { setPngDpi, crc32, paletteColor } = await load('coord3d/figure.js');
const { BOHR, SYMBOLS, Z_OF, covalentRadius } = await load('coord3d/elements.js');
const { ATOMIC_WEIGHTS } = await load('coord3d/atomic-weights.js');
const { strings } = await load('coord3d/text.js');
const { trimCif } = await load('coord3d/formats.js');
const inSite = fs.existsSync(path.join(root, 'hrms-calc', 'atomic-weights.js')) && fs.existsSync(path.join(root, '_dev', 'build_coord3d_en.mjs'));
const siteOnly = inSite ? {} : { skip: 'needs the website repository' };
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
// expected: [symbol, x, y, z] per atom
function same(structure, expected, eps = 1e-9) {
  assert.equal(structure.atoms.length, expected.length, 'number of atoms');
  expected.forEach(([sym, x, y, z], i) => {
    const a = structure.atoms[i];
    assert.equal(a.sym, sym, `symbol of atom ${i + 1}`);
    assert.ok(close(a.x, x, eps) && close(a.y, y, eps) && close(a.zc, z, eps), `coordinates of atom ${i + 1}: ${a.x} ${a.y} ${a.zc}`);
  });
}
// the processor time of this process in ms, for the limits of time (other jobs on the machine do not count)
const cpuMs = () => { const c = process.cpuUsage(); return Math.round((c.user + c.system) / 1000); };
const one = (text, options) => { const r = parseCoordinates(text, options); assert.equal(r.structures.length, 1, 'one structure'); return Object.assign(r.structures[0], { result: r }); };
const kinds = r => [...new Set(r.fixes.map(f => f.kind))].sort();

const ETHANE = [['C', -0.756, 0, 0], ['C', 0.756, 0, 0], ['H', -1.1404, 0.6586, 0.7845], ['H', -1.1404, 0.3501, -0.9626], ['H', -1.1404, -1.0087, 0.1781], ['H', 1.1404, -0.3501, 0.9626], ['H', 1.1404, 1.0087, -0.1781], ['H', 1.1404, -0.6586, -0.7845]];
const WATER = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]];
const inBohr = list => list.map(([e, ...v]) => [e, ...v.map(x => +(x / 0.529177210903).toFixed(6))]);
const rows = (atoms, f = v => v.toFixed(4)) => atoms.map(([s, x, y, z]) => `${s}  ${f(x)}  ${f(y)}  ${f(z)}`).join('\n');

test('1. atom lines only, without a count line', () => {
  const s = one(rows(ETHANE));
  same(s, ETHANE); assert.equal(s.declared, null); assert.equal(s.name, ''); assert.equal(s.unit, 'angstrom'); assert.equal(s.unitStated, false);
  assert.equal(formulaText(s.atoms), 'C2H6'); assert.equal(molecularWeight(s.atoms), '30.07');
  assert.deepEqual(s.result.unread, []); assert.deepEqual(s.result.fixes, []);
});

test('2. XYZ with count and title lines, several structures in a row', () => {
  const r = parseCoordinates(`8\nethane\n${rows(ETHANE)}\n3\nwater\n${rows(WATER)}\n3\n\n${rows(WATER)}\n`);
  assert.equal(r.structures.length, 3);
  same(r.structures[0], ETHANE); same(r.structures[1], WATER); same(r.structures[2], WATER);
  assert.deepEqual(r.structures.map(s => [s.name, s.declared]), [['ethane', 8], ['water', 3], ['', 3]]);
  assert.ok(r.structures.every(s => !analyze(s).countMismatch)); assert.deepEqual(r.unread, []);
  // an incomplete block does not take the atoms of the next block (review 2026-12)
  const two = parseCoordinates('4\nA\nO 0 0 0\nH 0 0 0.97\n\n2\nB\nH 0 0 0\nH 0 0 0.74\n');
  assert.deepEqual(two.structures.map(s => [s.name, s.declared, s.atoms.length, analyze(s).countMismatch]), [['A', 4, 2, true], ['B', 2, 2, false]]);
  // the count line disagrees with the atoms
  const bad = one(`4\nwater\n${rows(WATER)}\n`); assert.equal(analyze(bad).countMismatch, true); assert.equal(bad.declared, 4); assert.equal(bad.atoms.length, 3);
});

test('3. atomic numbers in place of symbols', () => {
  const s = one('6  -0.756  0.000  0.000\n6  0.756  0.000  0.000\n1  -1.1404  0.6586  0.7845\n');
  same(s, ETHANE.slice(0, 3)); assert.deepEqual(s.result.notices, []);
  // 1, 2, 3 … in the first column: serial numbers (a table of 13C shifts), not read as a structure
  const serial = parseCoordinates('Table S2. 13C NMR data\nC δC (natural) δC (synthetic) ΔδC\n1 53.0 52.2 0.8\n2 85.8 85.0 0.8\n3 97.1 96.4 0.7\n4 101.3 100.5 0.8\n');
  assert.equal(serial.structures.length, 0); assert.deepEqual(serial.unread.map(u => [u.line, u.reason]), [[3, 'valueTable'], [4, 'valueTable'], [5, 'valueTable'], [6, 'valueTable']]);
  // the same numbers out of order are atomic numbers
  assert.equal(parseCoordinates('6 0.000 0.000 0.000\n1 0.000 0.000 1.090\n8 1.200 0.000 0.000\n').structures.length, 1);
});

test('4. numbered labels: C1, H12, C(1), 1 C', () => {
  const s = one('C1  0.0 0.0 0.0\nH12  1.0 0.0 0.0\nC(1)  2.0 0.0 0.0\n1 C  3.0 0.0 0.0\n2. Cl  4.0 0.0 0.0\nBR3  5.0 0.0 0.0\nc_2  6.0 0.0 0.0\n');
  same(s, [['C', 0, 0, 0], ['H', 1, 0, 0], ['C', 2, 0, 0], ['C', 3, 0, 0], ['Cl', 4, 0, 0], ['Br', 5, 0, 0], ['C', 6, 0, 0]]);
  assert.equal(elementOf('Xy1'), null); assert.equal(elementOf('C12').sym, 'C'); assert.equal(elementOf('Cl').sym, 'Cl'); assert.equal(elementOf('CA').sym, 'Ca');
});

test('5. Gaussian orientation tables with headings and separator lines', () => {
  const table = (title, atoms) => `                         ${title}:\n ---------------------------------------------------------------------\n Center     Atomic      Atomic             Coordinates (Angstroms)\n Number     Number       Type             X           Y           Z\n ---------------------------------------------------------------------\n${atoms.map(([z, x, y, zz], i) => `      ${i + 1}          ${z}           0       ${x.toFixed(6)}    ${y.toFixed(6)}    ${zz.toFixed(6)}`).join('\n')}\n ---------------------------------------------------------------------\n`;
  const r = parseCoordinates(`Compound 1\n${table('Input orientation', [[8, 0, 0, 0.1173], [1, 0, 0.7572, -0.4692], [1, 0, -0.7572, -0.4692]])}\n SCF Done:  E(RB3LYP) =  -76.4089533236     A.U. after   10 cycles\n${table('Standard orientation', [[6, -0.756, 0, 0], [6, 0.756, 0, 0]])}`);
  assert.equal(r.structures.length, 2);
  same(r.structures[0], WATER); same(r.structures[1], ETHANE.slice(0, 2));
  assert.equal(r.structures[0].name, 'Compound 1'); assert.equal(r.structures[0].unitStated, true); assert.equal(r.structures[1].unit, 'angstrom');
  assert.deepEqual(r.unread, []);
});

test('6. molecule specification of Gaussian input, with freeze codes', () => {
  const s = one('%chk=water.chk\n# opt b3lyp/6-31g(d)\n\nwater anion\n\n-1 2\nO 0 0.0000 0.0000 0.1173\nH -1 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n\n');
  same(s, WATER); assert.equal(s.name, 'water anion'); assert.equal(s.charge, -1); assert.equal(s.mult, 2);
  // "Charge = 1, Spin = 1" under energies whose unit runs onto a line of its own: the name is the file name above
  const t = one('INT1H.log\nEnergy (E) = -76.40 Hartree\nGibbs free energy (G) = -76.41\nHartree\nCharge = 1, Spin = 1\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n');
  same(t, WATER); assert.equal(t.name, 'INT1H.log'); assert.equal(t.charge, 1); assert.equal(t.mult, null);
  assert.deepEqual(kinds(s.result), ['frozen']); assert.deepEqual(s.result.fixes.map(f => f.line), [7, 8]);
  // integer coordinates after a freeze code (review 2026-12)
  const f = one('C 0 0 0 0\nH -1 0 0 1\nH 0 1.0 0.0 0.0\n'); same(f, [['C', 0, 0, 0], ['H', 0, 0, 1], ['H', 1, 0, 0]]); assert.deepEqual(f.result.fixes.map(x => x.kind), ['frozen', 'frozen', 'frozen']);
  // integers mixed with decimals after a freeze code are not guessed
  assert.deepEqual(parseCoordinates('C 0 0.0 0.0 0.0\nH -1 0.0000 0.0000 1\n').unread.map(u => [u.line, u.reason]), [[2, 'unclear']]);
});

test('7. tabs, several spaces and commas as separators; decimal commas', () => {
  same(one('C\t-0.756\t0.0\t0.0\nC     0.756      0.0   0.0\nH,-1.1404,0.6586,0.7845\nH, -1.1404, 0.3501, -0.9626\n'), ETHANE.slice(0, 4));
  const s = one('O 0,0000 0,0000 0,1173\nH 0,0000 0,7572 -0,4692\nH 0,0000 -0,7572 -0,4692\n');
  same(s, WATER); assert.deepEqual(kinds(s.result), ['decimalComma']);
});

test('8. text copied from a PDF: minus signs, full-width characters, split lines, page headers', () => {
  // U+2212, U+2013, U+2010; a space after the sign
  const s = one('C −0.756 0.000 0.000\nC 0.756 0.000 0.000\nH –1.1404 0.6586 0.7845\nH ‐1.1404 0.3501 − 0.9626\n');
  same(s, ETHANE.slice(0, 4)); assert.deepEqual(kinds(s.result), ['minus']);
  const sp = one('O 0.0 0.0 0.1173\nH 0.0 0.7572 - 0.4692\nH 0.0 - 0.7572 -0.4692\n'); same(sp, WATER); assert.deepEqual(sp.result.fixes.map(x => [x.line, x.kind]), [[2, 'signSpace'], [3, 'signSpace']]);
  assert.deepEqual(s.result.fixes.filter(f => f.kind === 'minus').map(f => f.line), [1, 3, 4]);
  // full-width digits, signs and spaces
  const f = one('Ｏ　０．００００　０．００００　０．１１７３\nＨ　０．００００　０．７５７２　－０．４６９２\nH 0.0000 －0.7572 －0.4692\n');
  same(f, WATER); assert.ok(kinds(f.result).includes('fullwidth'));
  // an atom line split in two, and a number split after its sign
  const j = one('O 0.0000 0.0000\n0.1173\nH 0.0000 0.7572 -\n0.4692\nH\n0.0000 -0.7572 -0.4692\n');
  same(j, WATER); assert.deepEqual(j.result.fixes.filter(x => x.kind === 'joined' || x.kind === 'minusLine').map(x => [x.line, x.kind]).sort(), [[1, 'joined'], [3, 'minusLine'], [5, 'joined']]);
  // a page number, a running head and a footnote between atom lines of an XYZ block and of a Gaussian table
  const p = one(`8\nethane\n${rows(ETHANE.slice(0, 5))}\nS12\nSupporting Information\n${rows(ETHANE.slice(5))}\n`);
  same(p, ETHANE); assert.deepEqual(p.result.fixes.map(x => [x.line, x.kind]), [[8, 'skippedInside'], [9, 'skippedInside']]);
  const g = one('1 6 0 -0.756000 0.000000 0.000000\n2 6 0 0.756000 0.000000 0.000000\n\nJournal of Examples\nS5\n\n3 1 0 -1.140400 0.658600 0.784500\n');
  same(g, ETHANE.slice(0, 3)); assert.deepEqual(kinds(g.result), ['skippedInside']);
  // only a page number between atom lines, no count line
  const n = one(`${rows(ETHANE.slice(0, 4))}\n17\n${rows(ETHANE.slice(4))}\n`); same(n, ETHANE);
  // a compound number right above the atoms and page numbers between them, none of them the number of atoms
  const c = one(`Table S1. Optimized structures\n2\n${rows(ETHANE.slice(0, 4))}\n42\n${rows(ETHANE.slice(4, 6))}\n43\n${rows(ETHANE.slice(6))}\n`);
  same(c, ETHANE); assert.equal(c.declared, null); assert.equal(analyze(c).countMismatch, false);
  assert.deepEqual(c.result.fixes.map(x => [x.line, x.kind]), [[7, 'skippedInside'], [10, 'skippedInside']]);
  // a count line right above the atoms that agrees with them is still the number of atoms
  const w = one(`3\n${rows(WATER)}\n`); assert.equal(w.declared, 3);
  // a blank line or a name between atom lines starts another structure
  assert.equal(parseCoordinates(`${rows(WATER)}\n\n${rows(WATER)}\n`).structures.length, 2);
  assert.deepEqual(parseCoordinates(`A\n${rows(WATER)}\nB\n${rows(WATER)}\n`).structures.map(x => x.name), ['A', 'B']);
});

test('8. a table copied column by column is rebuilt and reported', () => {
  const col = [...WATER.map(a => a[0]), ...WATER.map(a => a[1].toFixed(4)), ...WATER.map(a => a[2].toFixed(4)), ...WATER.map(a => a[3].toFixed(4))].join('\n');
  const r = parseCoordinates(col); assert.equal(r.structures.length, 1); same(r.structures[0], WATER);
  assert.deepEqual(r.notices, [{ kind: 'column', from: 1, to: 12, atoms: 3 }]); assert.ok(kinds(r).includes('column'));
  // one line per column
  const line = parseCoordinates('C C H H\n-0.756 0.756 -1.1404 -1.1404\n0.0 0.0 0.6586 0.3501\n0.0 0.0 0.7845 -0.9626\n');
  same(line.structures[0], ETHANE.slice(0, 4)); assert.equal(line.notices[0].kind, 'column');
  // numbers that do not fit the symbols: reported, not guessed
  const bad = parseCoordinates('O\nH\nH\n0.0\n0.0\n0.0\n0.0\n0.7572\n-0.7572\n0.1173\n-0.4692\n');
  assert.equal(bad.structures.length, 0); assert.deepEqual(bad.notices.map(n => n.kind), ['columnSuspect']); assert.ok(bad.unread.length >= 8 && bad.unread.every(u => u.reason === 'column'));
});

test('9. several structures with names and energy lines between them', () => {
  const r = parseCoordinates(`Cartesian coordinates of the optimized structures\n\nCompound 3a\nE = -79.830421 Hartree\n${rows(ETHANE)}\n\nTS1: -76.408953 Hartree\nNumber of imaginary frequencies: 1\n${rows(WATER)}\n\n Water dimer (B3LYP/6-31G(d))\n SCF Done:  E(RB3LYP) =  -152.1 A.U. after 9 cycles\n Sum of electronic and thermal Free Energies= -152.0\n${rows(WATER)}\n`);
  assert.deepEqual(r.structures.map(s => s.name), ['Compound 3a', 'TS1', 'Water dimer (B3LYP/6-31G(d))']);
  same(r.structures[0], ETHANE); same(r.structures[1], WATER); same(r.structures[2], WATER);
  assert.deepEqual(r.unread, []); assert.ok(r.structures.every(s => s.unit === 'angstrom' && !s.unitStated));
  assert.deepEqual(r.ignored.filter(x => x.name).map(x => x.line), [3, 14, 20]);
});

test('10. coordinates in Bohr are converted; without a unit, angstrom is assumed', () => {
  assert.equal(BOHR, 0.529177210544); // CODATA 2022
  const s = one('Coordinates (Bohr)\nH 0.0 0.0 0.0\nH 0.0 0.0 1.4\n');
  assert.equal(s.unit, 'bohr'); assert.equal(s.unitStated, true); same(s, [['H', 0, 0, 0], ['H', 0, 0, 1.4 * 0.529177210544]], 1e-12);
  assert.equal(one('Cartesian coordinates in atomic units\nH 0 0 0\nH 0 0 1.4\n').unit, 'bohr');
  assert.equal(one('Cartesian coordinates (a.u.)\nH 0 0 0\nH 0 0 1.4\n').unit, 'bohr');
  // an energy in a.u. or a gradient in Hartree/Bohr says nothing about the coordinates
  const e = one('Gradients in Hartree/Bohr are listed in Table S3.\nH2\nE = -1.17 a.u.\nH 0 0 0\nH 0 0 0.74\n'); assert.equal(e.unit, 'angstrom'); assert.equal(e.unitStated, false); assert.equal(e.name, 'H2');
  // a unit stated once holds for the structures after it, until another unit is stated
  const r = parseCoordinates('All coordinates are in Bohr.\n\nA\nH 0 0 0\nH 0 0 1.4\n\nB\nH 0 0 0\nH 0 0 1.4\n\nC (angstrom)\nH 0 0 0\nH 0 0 0.74\n');
  assert.deepEqual(r.structures.map(x => [x.name, x.unit]), [['A', 'bohr'], ['B', 'bohr'], ['C (angstrom)', 'angstrom']]);
  assert.deepEqual(parseCoordinates('Benzene, coordinates (Bohr)\nC 0 0 0\nC 0 0 2.6\n\nCartesian coordinates (\u00C5)\nH 0 0 0\nH 0 0 0.74\n').structures.map(x => [x.name, x.unit]), [['Benzene, coordinates (Bohr)', 'bohr'], ['', 'angstrom']]);
  // the unit chosen on the page wins
  assert.ok(close(one('H 0 0 0\nH 0 0 1.4\n', { unit: 'bohr' }).atoms[1].zc, 1.4 * 0.529177210544, 1e-12));
  assert.equal(one('Coordinates (Bohr)\nH 0 0 0\nH 0 0 0.74\n', { unit: 'angstrom' }).atoms[1].zc, 0.74);
});

test('lines that cannot be read are listed with their line number and reason', () => {
  const r = parseCoordinates('C 0.0 0.0 0.0\nH 1.0 0.0\nZz 2.0 0.0 0.0\nH 0.0 1.O 0.0\n0.5 0.5 0.5\nH 0.0 0.0 1.0\n');
  assert.deepEqual(r.unread.map(u => [u.line, u.reason]), [[2, 'tooFew'], [3, 'unknownElement'], [4, 'badNumber'], [5, 'noElement']]);
  assert.equal(r.unread[1].text, 'Zz 2.0 0.0 0.0');
  // internal coordinates
  const z = parseCoordinates('C\nH 1 1.09\nH 1 1.09 2 109.5\nH 1 1.09 2 109.5 3 120.0\n');
  assert.equal(z.structures.length, 0); assert.deepEqual(z.unread.map(u => u.reason), ['zmatrix', 'zmatrix', 'zmatrix']);
  // a number split by a space is not taken for internal coordinates
  assert.deepEqual(parseCoordinates('O 0 0 0.1173\nH 0 -0.75 72 -0.4692\n').unread.map(u => [u.line, u.reason]), [[2, 'unclear']]);
  // ordinary text is not reported as unreadable
  const t = parseCoordinates('General remarks\nAll calculations used 1.2 equiv of base at 25.0 C.\nTable 1  -1234.5  -1234.4  -1234.3\n');
  assert.deepEqual(t.unread, []); assert.equal(t.structures.length, 0); assert.equal(t.ignored.length, 3);
});

test('other forms: dummy atoms, D, extra columns, MOL atom lines, CRLF, large input', () => {
  const s = one('O 0.0 0.0 0.1173 -0.8\nD 0.0 0.7572 -0.4692 0.4\nH 0.0 -0.7572 -0.4692 0.4\nX 0.0 0.0 0.0\nBq 1.0 1.0 1.0\n');
  same(s, WATER); assert.deepEqual(kinds(s.result), ['dummy', 'extraColumns', 'isotope']);
  same(one('    0.0000    0.0000    0.1173 O   0  0  0  0\r\n    0.0000    0.7572   -0.4692 H   0  0  0  0\r\n    0.0000   -0.7572   -0.4692 H   0  0  0  0\r\n'), WATER);
  same(one('0.1D+01 0 0 x'.replace('0.1D+01 0 0 x', 'H 0.1D+01 0.0 0.0\nH 0.0 0.0 0.0')), [['H', 1, 0, 0], ['H', 0, 0, 0]]);
  const big = Array.from({ length: 5000 }, (_, i) => `C ${(i * 1.5).toFixed(4)} 0.0000 0.0000`).join('\n');
  const t0 = cpuMs(), b = one(big); assert.equal(b.atoms.length, 5000); assert.equal(findBonds(b.atoms).bonds.length, 4999); assert.ok(cpuMs() - t0 < 5000);
  assert.deepEqual(cleanLine('H −1.0, 2.0;3.0').text, 'H -1.0  2.0 3.0'); assert.equal(readAtom(['H', '1', '1.09', '2', '109.5']).zmatrix, true);
});

test('program output: a table of forces is not a structure; MOL and ORCA files', () => {
  const log = ` Standard orientation:\n ---------------------------------------------------------------------\n Center     Atomic      Atomic             Coordinates (Angstroms)\n Number     Number       Type             X           Y           Z\n ---------------------------------------------------------------------\n      1          8           0        0.000000    0.000000    0.117300\n      2          1           0        0.000000    0.757200   -0.469200\n      3          1           0        0.000000   -0.757200   -0.469200\n ---------------------------------------------------------------------\n SCF Done:  E(RB3LYP) =  -76.4089533236     A.U. after   10 cycles\n Center     Atomic                   Forces (Hartrees/Bohr)\n Number     Number              X              Y              Z\n -------------------------------------------------------------------\n      1        8           0.000000000    0.000000000   -0.000012345\n      2        1           0.000000000    0.000004321    0.000006172\n      3        1           0.000000000   -0.000004321    0.000006172\n -------------------------------------------------------------------\n`;
  const r = parseCoordinates(`water\n${log}`); assert.equal(r.structures.length, 1); same(r.structures[0], WATER); assert.equal(r.structures[0].name, 'water'); assert.deepEqual(r.unread, []);
  const mol = one('water\n  made up\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.1173 O   0  0  0  0  0  0  0  0  0  0  0  0\n    0.0000    0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0\n    0.0000   -0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  1  0\n  1  3  1  0\nM  END\n');
  same(mol, WATER); assert.deepEqual(mol.result.unread, []);
  const orca = one('CARTESIAN COORDINATES (ANGSTROEM)\n---------------------------------\n  O      0.000000    0.000000    0.117300\n  H      0.000000    0.757200   -0.469200\n  H      0.000000   -0.757200   -0.469200\n');
  same(orca, WATER); assert.equal(orca.unitStated, true);
});

// ---- file formats (made-up samples) ----
const formatOf = r => r.notices.filter(n => n.kind === 'format').map(n => n.format).join();
const molV2000 = (name, tail = '') => `${name}
  made-up

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.1173 O   0  0  0  0  0  0  0  0  0  0  0  0
    0.0000    0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.0000   -0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0
  1  3  1  0
${tail}M  END
`;

test('formats: MOL and SDF (V2000, V3000), names, charges, two-dimensional drawings', () => {
  let s = one(molV2000('water'));
  same(s, WATER); assert.equal(s.name, 'water'); assert.equal(s.charge, 0); assert.equal(s.unitStated, true); assert.equal(formatOf(s.result), 'MOL/SDF');
  assert.deepEqual(s.atoms.map(a => a.line), [5, 6, 7]);
  // SDF: two records with data fields; charges from M  CHG and from the atom block
  const sdf = molV2000('first', 'M  CHG  2   1  -1   2   2\n') + '> <ID>\n12\n\n$$$$\n' + molV2000('second').replace('O   0  0', 'O   0  5') + '$$$$\n';
  let r = parseCoordinates(sdf);
  assert.deepEqual(r.structures.map(x => [x.name, x.atoms.length, x.charge]), [['first', 3, 1], ['second', 3, -1]]);
  same(r.structures[1], WATER);
  // the same block with its leading spaces lost by copying
  same(one(molV2000('water').split('\n').map(l => l.trim()).join('\n')), WATER);
  s = one(`mol3
  made-up

  0  0  0     0  0            999 V3000
M  V30 BEGIN CTAB
M  V30 COUNTS 3 2 0 0 0
M  V30 BEGIN ATOM
M  V30 1 O 0 0 0.1173 0 CHG=-1
M  V30 2 H 0 0.7572 -0.4692 0
M  V30 3 R# 0 -0.7572 -0.4692 0
M  V30 END ATOM
M  V30 BEGIN BOND
M  V30 1 1 1 2
M  V30 END BOND
M  V30 END CTAB
M  END
`);
  same(s, WATER.slice(0, 2)); assert.equal(s.name, 'mol3'); assert.equal(s.charge, -1); assert.deepEqual(kinds(s.result), ['dummy']);
  // a drawing: every z is 0
  r = parseCoordinates(molV2000('flat').replace('0.1173', '0.0000').replace(/-0\.4692/g, ' 0.0000'));
  assert.deepEqual(r.notices.filter(n => n.kind === 'flat'), [{ kind: 'flat', structure: 0 }]);
  assert.equal(parseCoordinates(molV2000('water')).notices.some(n => n.kind === 'flat'), false);
});

test('formats: MOL2 with SYBYL types and with force-field types', () => {
  const r = parseCoordinates(`@<TRIPOS>MOLECULE
chlorobenzene part
 5 0 1
SMALL

@<TRIPOS>ATOM
      1 C1          1.2000    0.0000    0.0000 C.ar    1  LIG1        0.0000
      2 CL1         2.9300    0.0000    0.0000 Cl      1  LIG1        0.0000
      3 H1          0.6600    0.9400    0.0000 H       1  LIG1        0.0000
      4 CA          0.5000   -1.2000    0.0000 ca      1  LIG1        0.0000
      5 Cl2        -1.2000   -1.2000    0.0000 cl      1  LIG1        0.0000
      6 LP1         0.0000    0.0000    1.0000 LP      1  LIG1        0.0000
@<TRIPOS>BOND
     1     1     2    1
`);
  assert.equal(formatOf(r), 'MOL2');
  same(r.structures[0], [['C', 1.2, 0, 0], ['Cl', 2.93, 0, 0], ['H', 0.66, 0.94, 0], ['C', 0.5, -1.2, 0], ['Cl', -1.2, -1.2, 0]]);
  assert.equal(r.structures[0].name, 'chlorobenzene part'); assert.deepEqual(kinds(r), ['dummy']);
});

test('formats: PDB with models, element columns, atom names and alternate locations', () => {
  const r = parseCoordinates(`HEADER    MADE-UP SAMPLE
MODEL        1
ATOM      1  N   ALA A   1      11.104   6.134  -6.504  1.00  0.00           N
ATOM      2  CA  ALA A   1      11.639   6.071  -5.147  1.00  0.00
ATOM      3 HG11 VAL A   2      10.100   5.000  -4.000  1.00  0.00
ATOM      4  CB AALA A   1      12.500   7.300  -4.900  0.50  0.00           C
ATOM      5  CB BALA A   1      12.700   7.100  -4.800  0.50  0.00           C
HETATM    6 CA    CA A 101       1.000   2.000   3.000  1.00  0.00
HETATM    7 FE   HEM A 102    -100.000-200.000 300.000  1.00  0.00          FE
ENDMDL
MODEL        2
ATOM      1  N   ALA A   1      11.204   6.134  -6.504  1.00  0.00           N
ENDMDL
END
`);
  assert.equal(formatOf(r), 'PDB');
  assert.deepEqual(r.structures.map(s => s.name), ['MADE-UP SAMPLE MODEL 1', 'MADE-UP SAMPLE MODEL 2']);
  same(r.structures[0], [['N', 11.104, 6.134, -6.504], ['C', 11.639, 6.071, -5.147], ['H', 10.1, 5, -4], ['C', 12.5, 7.3, -4.9], ['Ca', 1, 2, 3], ['Fe', -100, -200, 300]]);
  assert.deepEqual(r.fixes.map(f => [f.line, f.kind]), [[7, 'altLoc']]);
  // alternate locations are chosen in each residue: A of residue 1 and C of residue 2 are kept
  const alt = parseCoordinates(`ATOM      1  CB AALA A   1       1.000   0.000   0.000  0.50  0.00           C
ATOM      2  CB BALA A   1       1.200   0.000   0.000  0.50  0.00           C
ATOM      3  OG CSER A   2       5.000   0.000   0.000  0.50  0.00           O
ATOM      4  OG DSER A   2       5.300   0.000   0.000  0.50  0.00           O
ATOM      5  N   GLY A   3       9.000   0.000   0.000  1.00  0.00           N
`);
  same(alt.structures[0], [['C', 1, 0, 0], ['O', 5, 0, 0], ['N', 9, 0, 0]]); assert.deepEqual(alt.fixes.map(f => f.line), [2, 4]);
  const altCif = parseCoordinates(`data_x
loop_
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
C CB A ALA A 1 1.000 0.000 0.000
C CB B ALA A 1 1.200 0.000 0.000
O OG C SER A 2 5.000 0.000 0.000
O OG D SER A 2 5.300 0.000 0.000
N N . GLY A 3 9.000 0.000 0.000
`);
  same(altCif.structures[0], [['C', 1, 0, 0], ['O', 5, 0, 0], ['N', 9, 0, 0]]);
  // columns lost by copying; the element is the last column
  same(one('HETATM 1 O1 UNL 1 0.000 0.000 0.117 1.00 0.00 O\nHETATM 2 H1 UNL 1 0.000 0.757 -0.469 1.00 0.00 H\n'), [['O', 0, 0, 0.117], ['H', 0, 0.757, -0.469]]);
});

test('parse: many empty lines inside one structure are joined without rebuilding the bonds each time', () => {
  // a chain of 800 carbons with an empty line after every row but the first (each join used to rescan all atoms above)
  const lines = [];
  for (let i = 0; i < 800; i++) { lines.push(`C ${(1.5 * i).toFixed(4)} 0.0000 0.0000`); if (i > 0) lines.push(''); }
  const t = cpuMs(), r = parseCoordinates(lines.join('\n'));
  assert.equal(r.structures.length, 1);
  assert.equal(r.structures[0].atoms.length, 800);
  assert.ok(cpuMs() - t < 3000, `${cpuMs() - t} ms`);
});

test('bonds: contacts of group 1 and 2 metals are not bonds, and the metals are cations in the bond orders', () => {
  // potassium methoxide: K+ at 2.6 A from the O; sodium over the middle of a benzene ring (a cation-pi contact)
  const meok = 'C 0.0000 0.0000 0.0000\nO 1.3600 0.0000 0.0000\nH -0.3900 1.0200 0.0000\nH -0.3900 -0.5100 0.8830\nH -0.3900 -0.5100 -0.8830\nK 3.9600 0.0000 0.0000';
  const ring = [[1.397, 0], [0.6985, 1.2098], [-0.6985, 1.2098], [-1.397, 0], [-0.6985, -1.2098], [0.6985, -1.2098]];
  const bzna = [...ring.map(([x, y]) => `C ${x} ${y} 0`), ...ring.map(([x, y]) => `H ${x * 1.776} ${y * 1.776} 0`), 'Na 0 0 2.4'].join('\n');
  const s1 = parseCoordinates(meok).structures[0], a1 = analyze(s1);
  assert.deepEqual([a1.bonds.length, a1.contacts, a1.isolated], [4, [[1, 5]], []]);
  const b1 = perceiveBondOrders(s1.atoms, a1.bonds, 0, 1);
  assert.deepEqual([b1.ok, b1.charges, b1.ions], [true, [0, -1, 0, 0, 0, 1], [5]]);
  assert.match(toMol(s1, 'MeOK', a1.bonds, b1), /M {2}CHG {2}2 {3}2 {2}-1 {3}6 {3}1/);
  assert.ok(!/CONECT\s+6\b/.test(toPdb(s1, 'MeOK', a1.bonds)));
  assert.equal(perceiveBondOrders(s1.atoms, a1.bonds, 1, 1).reason, 'oddElectrons');
  const s2 = parseCoordinates(bzna).structures[0], a2 = analyze(s2), b2 = perceiveBondOrders(s2.atoms, a2.bonds, 1, 1);
  assert.deepEqual([a2.bonds.length, a2.contacts.length], [12, 6]);
  assert.deepEqual([b2.ok, b2.orders.filter(o => o === 2).length, b2.charges[12]], [true, 3, 1]);
  // a MOL file that writes the K-O contact as a bond with no charges agrees with the result (only the total charge is
  // compared for the atoms of that bond); a wrong order elsewhere is still found
  const mol = (bonds, extra = '') => ['MeOK', '  test              3D', '', `  6${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
    ...meok.split('\n').map(l => { const [e, x, y, z] = l.split(' '); return `${(+x).toFixed(4).padStart(10)}${(+y).toFixed(4).padStart(10)}${(+z).toFixed(4).padStart(10)} ${e.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`; }),
    ...bonds.map(([p, q, t]) => `${String(p).padStart(3)}${String(q).padStart(3)}${String(t).padStart(3)}  0  0  0  0`), ...(extra ? [extra] : []), 'M  END'].join('\n');
  const check = text => { const s = parseCoordinates(text).structures[0], a = analyze(s), b = perceiveBondOrders(s.atoms, a.bonds, s.charge ?? 0, 1); return checkInputBonds(a.bonds, s.input, b, s.charge ?? 0, s.atoms); };
  const ch = [[1, 3, 1], [1, 4, 1], [1, 5, 1]];
  assert.equal(check(mol([[1, 2, 1], ...ch, [2, 6, 1]])), null);
  assert.equal(check(mol([[1, 2, 1], ...ch], 'M  CHG  2   2  -1   6   1')), null);
  assert.equal(check(mol([[1, 2, 2], ...ch, [2, 6, 1]])).reason, 'inputOrder');
});

test('formats: a large CIF is read without its reflection data and embedded files', () => {
  const cell = '_cell_length_a 5\n_cell_length_b 5\n_cell_length_c 5\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\n';
  const atoms = 'loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nO1 O 0 0 0.0235\nH1 H 0 0.1514 -0.0938\nH2 H 0 -0.1514 -0.0938\n';
  const hkl = '   1   2   3   1234.56   12.34\n'.repeat(5000), refln = 'loop_\n_refln_index_h\n_refln_index_k\n_refln_index_l\n_refln_F_squared_meas\n_refln_F_squared_sigma\n' + hkl;
  const cif = `data_w\n_chemical_formula_sum 'H2 O'\n${cell}${atoms}\n_shelx_hkl_file\n;\n${hkl};\n${refln}_shelx_res_checksum 123\nloop_\n_geom_bond_atom_site_label_1\n_geom_bond_atom_site_label_2\n_geom_bond_distance\nO1 H1 0.96\n`;
  const { text, removed } = trimCif(cif);
  assert.ok(removed >= 10000 && text.length < 2000, `${removed} lines left out, ${text.length} characters left`);
  assert.ok(text.includes('_shelx_hkl_file\n?') && text.includes('_shelx_res_checksum 123') && text.includes('O1 H1 0.96'));
  const a = parseCoordinates(cif).structures, b = parseCoordinates(text).structures;
  assert.deepEqual(b.map(s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc])), a.map(s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc])));
  assert.equal(b[0].atoms.length, 3);
  // short text fields (a title, a method) and other loops stay as they are
  const small = `data_s\n_publ_section_title\n;\nA short title\n;\n${cell}${atoms}`;
  assert.deepEqual(trimCif(small), { text: small, removed: 0 });
});

test('formats: a CIF with fewer atoms than its formula is flagged as part of a molecule', () => {
  // synthetic: half of ethylene (an inversion center at the origin), hydrogen not counted
  const cell = '_cell_length_a 5\n_cell_length_b 5\n_cell_length_c 5\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\n';
  const atoms = 'loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nC1 C 0.1334 0 0\nH1 H 0.2468 0.1847 0\nH2 H 0.2468 -0.1847 0\n';
  const half = parseCoordinates(`data_half\n_chemical_formula_sum 'C2 H4'\n${cell}${atoms}`);
  assert.deepEqual(half.notices.filter(n => n.kind.startsWith('cif')), [{ kind: 'cifPart', structure: 0, got: 1, want: 2 }]);
  // the whole molecule in the file, hydrogen missing from the file, or no formula: the usual note only
  const whole = parseCoordinates(`data_whole\n_chemical_formula_sum 'C1 H2'\n${cell}${atoms}`);
  assert.deepEqual(whole.notices.filter(n => n.kind.startsWith('cif')).map(n => n.kind), ['cifAsym']);
  const noH = parseCoordinates(`data_noh\n_chemical_formula_sum 'C H6'\n${cell}${atoms}`);
  assert.deepEqual(noH.notices.filter(n => n.kind.startsWith('cif')).map(n => n.kind), ['cifAsym']);
  const none = parseCoordinates(`data_none\n${cell}${atoms}`);
  assert.deepEqual(none.notices.filter(n => n.kind.startsWith('cif')).map(n => n.kind), ['cifAsym']);
  // the notice gives the share when it is close to 1/2, 1/3, 1/4 or 1/6
  assert.ok(strings.ja.warnCifPart('half', 1, 2).includes('約 1/2')); assert.ok(strings.en.warnCifPart('half', 1, 2).includes('about 1/2'));
  assert.ok(!strings.en.warnCifPart('x', 5, 7).includes('about'));
});

test('formats: CIF fractional coordinates in a triclinic cell, mmCIF Cartesian coordinates', () => {
  // expected values: fractional coordinates times the cell matrix, computed with ASE (Cell.fromcellpar)
  let r = parseCoordinates(`data_sample1
_cell_length_a    7.1000(3)
_cell_length_b    8.2000(4)
_cell_length_c    9.3000(5)
_cell_angle_alpha 81.00(1)
_cell_angle_beta  95.00(1)
_cell_angle_gamma 107.00(1)
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_U_iso_or_equiv
C1 C 0.5280(3) 0.1686(2) 0.2179(4) 0.021(1)
'O 1' O2- 0.2033 0.1906 0.2179 0.02
BR1 ? -0.1 0.5 1.25 .
H9 H ? ? ? .
`);
  assert.equal(formatOf(r), 'CIF'); assert.equal(r.structures[0].name, 'sample1');
  same(r.structures[0], [['C', 3.167972, 1.599607, 1.999595], ['O', 0.809858, 1.772125, 1.999595], ['Br', -2.921909, 5.512731, 11.470832]], 2e-6);
  assert.ok(r.notices.some(n => n.kind === 'cifAsym')); assert.deepEqual(r.unread.map(u => [u.line, u.reason]), [[18, 'badNumber']]);
  r = parseCoordinates(`data_1ABC
loop_
_atom_site.group_PDB
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.pdbx_PDB_model_num
ATOM N N 11.104 6.134 -6.504 1
ATOM C CA 11.639 6.071 -5.147 1
ATOM N N 11.204 6.134 -6.504 2
`);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.map(a => a.sym).join('')]), [['1ABC MODEL 1', 'NC'], ['1ABC MODEL 2', 'N']]);
  assert.equal(r.notices.some(n => n.kind === 'cifAsym'), false);
  // without cell parameters the fractional coordinates are not taken as Cartesian coordinates
  r = parseCoordinates('data_x\nloop_\n_atom_site_label\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nC1 0.1 0.2 0.3\nC2 0.2 0.3 0.4\n');
  assert.equal(r.structures.length, 0); assert.ok(r.notices.some(n => n.kind === 'cifNoCell'));
});

test('formats: CML, Gaussian cube, Molden, Chemical JSON', () => {
  let s = one(`<?xml version="1.0"?>
<molecule id="m1" title="water" xmlns="http://www.xml-cml.org/schema">
 <atomArray>
  <atom id="a1" elementType="O" x3="0.0" y3="0.0" z3="0.1173"/>
  <atom id="a2" elementType="H"
        x3="0.0" y3="0.7572" z3="-0.4692"/>
  <atom id="a3" elementType="H" x3="0.0" y3="-0.7572" z3="-0.4692"/>
 </atomArray>
</molecule>
`);
  same(s, WATER); assert.equal(s.name, 'water'); assert.equal(formatOf(s.result), 'CML');
  // every atom tag with its attributes on the next line
  same(one('<molecule>\n<atom id="a1"\n elementType="O" x3="0" y3="0" z3="0.1173"/>\n<atom\n elementType="H" x3="0" y3="0.7572" z3="-0.4692"/>\n</molecule>\n'), WATER.slice(0, 2)); assert.deepEqual(s.atoms.map(a => a.line), [4, 5, 7]);
  // cube: coordinates in Bohr; the grid values after the atoms are not read
  s = one(`water density
made-up cube
    3   -3.000000   -3.000000   -3.000000
    2    6.000000    0.000000    0.000000
    2    0.000000    6.000000    0.000000
    2    0.000000    0.000000    6.000000
    8    8.000000    0.000000    0.000000    0.221664
    1    1.000000    0.000000    1.430900   -0.886660
    1    1.000000    0.000000   -1.430900   -0.886660
  1.00000E-03  2.00000E-03  3.00000E-03  4.00000E-03  5.00000E-03  6.00000E-03
  7.00000E-03  8.00000E-03
`);
  same(s, [['O', 0, 0, 0.221664 * BOHR], ['H', 0, 1.4309 * BOHR, -0.88666 * BOHR], ['H', 0, -1.4309 * BOHR, -0.88666 * BOHR]]);
  assert.equal(s.unit, 'bohr'); assert.equal(s.name, 'water density'); assert.equal(formatOf(s.result), 'cube');
  s = one('[Molden Format]\n[Atoms] AU\nO1 1 8 0.0 0.0 0.221664\nH2 2 1 0.0 1.4309 -0.88666\n[GTO]\n  1 0\n s 1 1.0\n  0.5 1.0\n');
  same(s, [['O', 0, 0, 0.221664 * BOHR], ['H', 0, 1.4309 * BOHR, -0.88666 * BOHR]]);
  same(one('[Molden Format]\n[Atoms] Angs\nO 1 8 0.0 0.0 0.1173\nH 2 1 0.0 0.7572 -0.4692\nH 3 1 0.0 -0.7572 -0.4692\n'), WATER);
  s = one(JSON.stringify({ chemicalJson: 1, name: 'water', atoms: { elements: { number: [8, 1, 1] }, coords: { '3d': [0, 0, 0.1173, 0, 0.7572, -0.4692, 0, -0.7572, -0.4692] } }, properties: { totalCharge: 0, totalSpinMultiplicity: 1 } }, null, 1));
  same(s, WATER); assert.equal(s.name, 'water');
});

test('formats: GAMESS, MOPAC and Turbomole input are read as atom lines', () => {
  let s = one(' $DATA\nwater\nC1\nO   8.0   0.0000   0.0000   0.1173\nH   1.0   0.0000   0.7572  -0.4692\nH   1.0   0.0000  -0.7572  -0.4692\n $END\n');
  same(s, WATER); assert.deepEqual(kinds(s.result), ['extraColumns']);
  same(one('PM7\nwater\n\nO   0.00000 1  0.00000 1  0.11730 1\nH   0.00000 1  0.75720 1 -0.46920 1\nH   0.00000 0 -0.75720 0 -0.46920 0\n'), WATER);
  s = one('$coord\n  0.0  0.0  0.221664  o\n  0.0  1.4309  -0.88666  h  f\n$end\n');
  same(s, [['O', 0, 0, 0.221664 * BOHR], ['H', 0, 1.4309 * BOHR, -0.88666 * BOHR]]);
  // an ordinary line with a fourth number is still x, y, z and one more column
  same(one('C 6.5 1.0 2.0 0.3\nO 7.5 1.0 2.0 0.3\n'), [['C', 6.5, 1, 2], ['O', 7.5, 1, 2]]);
});

test('formats: several files in one text, each read in its own format; lines count from the top', () => {
  const text = `=== h2o.mol ===\n${molV2000('')}\n=== pair.xyz ===\n2\n\nH 0 0 0\nH 0 0 0.74\n\n3\ntitled\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n\n=== bad.pdb ===\nHETATM    1  O   HOH A   1       0.000   0.000   0.117  1.00  0.00           O\nHETATM    2  Q   UNK A   2       1.000   0.000   0.117  1.00  0.00           Zz\n`;
  const r = parseCoordinates(text), lines = text.split('\n');
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length, s.file]), [['h2o', 3, 'h2o.mol'], ['pair', 2, 'pair.xyz'], ['titled', 3, 'pair.xyz'], ['bad', 1, 'bad.pdb']]);
  for (const s of r.structures) for (const a of s.atoms) assert.match(lines[a.line - 1], new RegExp(`\\b${a.sym}\\b`));
  assert.equal(r.unread.length, 1); assert.match(lines[r.unread[0].line - 1], /Zz/); assert.equal(r.unread[0].reason, 'unknownElement');
  assert.equal(formatOf(r), 'MOL/SDF,PDB');
  // text before the first file line is read as pasted text
  assert.deepEqual(parseCoordinates('He 0 0 0\nHe 0 0 3\n=== a.xyz ===\n1\n\nNe 0 0 0\n').structures.map(s => s.atoms.map(a => a.sym).join('')), ['HeHe', 'Ne']);
});

test('checks: composition in Hill order, molecular weight, bonds, close and isolated atoms', () => {
  const s = one(rows(ETHANE)), a = analyze(s);
  assert.equal(a.formula, 'C2H6'); assert.equal(a.weight, '30.07'); assert.equal(a.electrons, 18);
  assert.deepEqual(a.bonds, [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 6], [1, 7]]); assert.deepEqual(a.close, []); assert.deepEqual(a.isolated, []);
  // C-C 1.512 <= 1.2 x (0.76 + 0.76); H...H 1.78 > 1.2 x 0.62
  assert.equal(covalentRadius(6), 0.76); assert.equal(covalentRadius(1), 0.31); assert.equal(covalentRadius(118), 0.77);
  const odd = analyze(one('C 0 0 0\nH 0 0 0.3\nO 0 0 1.2\nHe 8 8 8\n'));
  assert.deepEqual(odd.close.map(([i, j]) => [i, j]), [[0, 1]]); assert.ok(close(odd.close[0][2], 0.3)); assert.deepEqual(odd.isolated, [3]);
  assert.equal(formulaText(one('Na 0 0 0\nCl 0 0 2.4\n').atoms), 'ClNa'); assert.equal(formulaText(one('Br 0 0 0\nC 0 0 1.9\nH 0 1 2\nO 3 3 3\nH 4 4 4\n').atoms), 'CH2BrO');
  assert.equal(molecularWeight(one('Pb 0 0 0\nO 0 0 1.9\n').atoms), '223.2'); assert.equal(molecularWeight(one('Tc 0 0 0\nO 0 0 1.7\n').atoms), null);
  assert.equal(SYMBOLS[6], 'C'); assert.equal(SYMBOLS[118], 'Og'); assert.equal(SYMBOLS.length, 119);
  // multiplicity: ethane has 18 electrons
  assert.ok(spinPossible(18, 0, 1) && spinPossible(18, 0, 3) && spinPossible(18, 1, 2) && spinPossible(18, -1, 2));
  assert.ok(!spinPossible(18, 0, 2) && !spinPossible(18, 1, 1) && !spinPossible(18, 0, 0) && !spinPossible(18, 0, NaN) && !spinPossible(2, 0, 5));
  assert.equal(lineRanges([3, 4, 5, 9, 4]), '3–5, 9');
  assert.deepEqual(summarizeFixes([{ line: 2, kind: 'minus' }, { line: 1, kind: 'joined' }, { line: 3, kind: 'minus' }]).map(g => [g.kind, g.lines]), [['joined', [1]], ['minus', [2, 3]]]);
});

test('written files are read back with the same atoms and coordinates', () => {
  const s = one(`ethane\n${rows(ETHANE)}`);
  for (const text of [toXyz(s, 'ethane'), toGjf(s, 'ethane', { route: '# opt', charge: 0, mult: 1 }), toOrca(s, 'ethane', { keywords: '! opt', charge: 0, mult: 1 })]) same(one(text), ETHANE, 1e-8);
  assert.equal(toXyz(s, 'eth\nane').split('\n')[1], 'eth ane'); assert.equal(toXyz(s, 'x').split('\n')[0], '8');
  const gjf = toGjf(s, 'ethane', { route: 'opt freq', charge: -1, mult: 2 }).split('\n');
  assert.deepEqual(gjf.slice(0, 5), ['# opt freq', '', 'ethane', '', '-1 2']); assert.equal(gjf[gjf.length - 2], ''); assert.equal(gjf[5], ' C      -0.75600000      0.00000000      0.00000000');
  assert.equal(toGjf(s, '', { route: '' }).split('\n')[0], '#'); assert.equal(toGjf(s, '', { route: '' }).split('\n')[2], 'Title');
  const back = one(toGjf(s, 'ethane', { route: '# opt', charge: -1, mult: 2 })); assert.equal(back.charge, -1); assert.equal(back.mult, 2); assert.equal(back.name, 'ethane');
  const orca = toOrca(s, 'ethane', { keywords: 'B3LYP def2-SVP', charge: 1, mult: 2 }).split('\n');
  assert.deepEqual([orca[1], orca[3], orca[orca.length - 2]], ['! B3LYP def2-SVP', '* xyz 1 2', '*']); assert.equal(one(orca.join('\n')).charge, 1);
  const all = parseCoordinates(toXyzAll([s, one(rows(WATER))], ['ethane', 'water']));
  assert.deepEqual(all.structures.map(x => [x.name, x.atoms.length, x.declared]), [['ethane', 8, 8], ['water', 3, 3]]);
  const csv = toCsv([s], ['=SUM(A1),"x"']).split('\r\n');
  assert.equal(csv[0], 'structure,atom,element,atomic_number,x_angstrom,y_angstrom,z_angstrom'); assert.equal(csv[1], `"'=SUM(A1),""x""",1,C,6,-0.75600000,0.00000000,0.00000000`); assert.equal(csv.length, 10);
  assert.ok(!toXyz(one('H -0.0000000001 0 0\nH 0 0 0.74\n'), 'h2').includes('-0.00000000'));
});

test('side-by-side rows wrapped over lines: lone minus signs and a row split by a page break', () => {
  // synthetic: two ethanes side by side; minus signs that did not fit in a cell stand alone on the line above their
  // digits, and at the foot of a page a row keeps only the signs of two values whose digits follow the page number
  const text = ['Ethane A Ethane B', 'X Y Z X Y Z',
    'C -0.7560 0.0000 0.0000 C', '-', '6.7560 0.0000 0.0000',
    'C 0.7560 0.0000 0.0000 C', '-', '5.2440 0.0000 0.0000',
    'H', '-', '1.1404 0.6586 0.7845 H', '-', '7.1404 0.6586 0.7845',
    'H -1.1404 0.3501 - H - 0.3501 -0.9626', 'S - 3', '0.9626 7.1404',
    'H -1.1404 -1.0087 0.1781 H -7.1404 -1.0087 0.1781',
    'H 1.1404 -0.3501 0.9626 H', '−', '4.8596 -0.3501 0.9626',
    'H 1.1404 1.0087', '-', '0.1781 H', '-', '4.8596 1.0087 -0.1781',
    'H 1.1404 -0.6586', '-', '0.7845 H -4.8596 -0.6586 -0.7845'].join('\n');
  const r = parseCoordinates(text);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Ethane A', 8], ['Ethane B', 8]]);
  same(r.structures[0], ETHANE); same(r.structures[1], ETHANE.map(([el, x, y, z]) => [el, x - 6, y, z]));
  assert.deepEqual(r.unread, []);
  assert.ok(['joined', 'pageSplit', 'sideBySide'].every(k => kinds(r).includes(k)));
  // a run that is not accepted lists no page-split correction (review 2026-12)
  assert.ok(!kinds(parseCoordinates(text + '\nH 1.0000')).includes('pageSplit'));
  // the right column runs out first: the last rows hold one atom each (a complete row shows the width)
  const short = parseCoordinates(['C -0.7560 0.0000 0.0000 O', '-', '6.0000 0.0000 0.1173', 'C 0.7560 0.0000 0.0000 H', '-', '6.0000 0.7572 -0.4692',
    'H -1.1404 0.6586 0.7845 H -6.0000 -0.7572 -0.4692', ...ETHANE.slice(3).map(([el, x, y, z]) => `${el} ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`)].join('\n'));
  assert.deepEqual(short.structures.map(s => s.atoms.length), [8, 3]); same(short.structures[0], ETHANE);
  // the numbers after the page number do not match the lone signs: the lines are not put together
  const bad = parseCoordinates(['C -0.7560 0.0000 0.0000 C', '-', '6.7560 0.0000 0.0000', 'C 0.7560 0.0000 - C - 0.0000 0.0000', 'S - 3', '5.2440'].join('\n'));
  assert.ok(!kinds(bad).includes('pageSplit'));
  // structures apart from the table are kept, also when they are next to it (review 2026-12)
  const apart = parseCoordinates('H 0.0 0.0 0.0\nH 0.0 0.0 0.74\n\nO 10.0 0.0 0.0 N 20.0 0.0 0.0\nH 10.0 0.0 0.96 H 20.0 0.0 1.0');
  assert.deepEqual(apart.structures.map(s => s.atoms.length), [2, 2, 2]);
  const before = parseCoordinates(['H 0.0000 0.0000 0.0000', 'H 0.0000 0.0000 0.7400', '', 'C -0.7560 0.0000 0.0000 C', '-', '6.7560 0.0000 0.0000',
    'C 0.7560 0.0000 0.0000 C -5.2440 0.0000 0.0000'].join('\n'));
  assert.deepEqual(before.structures.map(s => s.atoms.length), [2, 2, 2]);
  // a long single-column list does not overflow (review 2026-12)
  assert.equal(parseCoordinates('C 0.0 0.0 0.0\n'.repeat(130000)).structures[0].atoms.length, 130000);
});

test('side-by-side columns with different molecules become one structure each', () => {
  // synthetic: water and ammonia side by side under a name for each column, a page line between rows,
  // and an atom of the left column after a page break
  const text = ['Ammonia Water', 'X Y Z X Y Z',
    'N 0.000000 0.000000 0.110000 O 0.000000 0.000000 0.117300',
    'H 0.000000 0.940000 -0.260000 H 0.000000 0.757200 -0.469200',
    'S - 8',
    'H 0.814000 -0.470000 -0.260000 H 0.000000 -0.757200 -0.469200',
    'S-9', 'H -0.814000 -0.470000 -0.260000'].join('\n');
  const r = parseCoordinates(text);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.map(a => a.sym).join('')]), [['Ammonia', 'NHHH'], ['Water', 'OHH']]);
  same(r.structures[1], WATER, 1e-9);
  assert.ok(r.notices.some(n => n.kind === 'sideBySide' && n.separate && n.cols === 2));
  // without names: columns far apart are split, a molecule cut into columns (bonds across) is not
  const far = ['N 10.000000 0.000000 0.110000 O 0.000000 0.000000 0.117300', 'H 10.000000 0.940000 -0.260000 H 0.000000 0.757200 -0.469200',
    'H 10.814000 -0.470000 -0.260000 H 0.000000 -0.757200 -0.469200', 'H 9.186000 -0.470000 -0.260000'].join('\n');
  assert.deepEqual(parseCoordinates(far).structures.map(s => s.atoms.length), [4, 3]);
  const cut = ['C -0.756000 0.000000 0.000000 H -1.140400 -0.508200 0.880300', 'C 0.756000 0.000000 0.000000 H 1.140400 1.016400 0.000000',
    'H -1.140400 1.016400 0.000000 H 1.140400 -0.508200 -0.880300', 'H -1.140400 -0.508200 -0.880300 H 1.140400 -0.508200 0.880300'].join('\n');
  const one1 = parseCoordinates(cut); assert.equal(one1.structures.length, 1); assert.equal(one1.structures[0].atoms.length, 8);
  assert.ok(!one1.notices.find(n => n.kind === 'sideBySide').separate);
  // a two-word title over a molecule cut into columns is not two names: the columns are not each one molecule
  const titled = parseCoordinates('Ethane geometry\n' + cut); assert.equal(titled.structures.length, 1); assert.equal(titled.structures[0].atoms.length, 8);
  // bonds are found after the unit is applied: H2 in Bohr (1.4 Bohr = 0.74 A) set in two columns stays one molecule
  const h2 = parseCoordinates('H 0.000 0.000 0.000 H 1.398 0.000 0.000', { unit: 'bohr' });
  assert.equal(h2.structures.length, 1); assert.equal(h2.structures[0].atoms.length, 2);
  // atoms of two columns closer than 0.5 A stay in one structure, which reports them as too close
  const near = parseCoordinates('H 0.000 0.000 0.000 H 0.100 0.000 0.000');
  assert.equal(near.structures.length, 1); assert.equal(analyze(near.structures[0]).close.length, 1);
});

test('spaces inside numbers from PDF text are removed only when there is one way to join the pieces', () => {
  // synthetic water: "0 . 0 00000" is 0.000000, "- 0 .757200" is -0.757200 (the space after the sign is removed first)
  const r = parseCoordinates('O 0 . 0 00000 0.000000 0.117300\nH 0.000000 0 . 7 57200 -0.469200\nH 0.000000 - 0 .757200 -0.469200\n');
  assert.equal(r.structures.length, 1); same(r.structures[0], WATER, 1e-9);
  assert.ok(r.fixes.some(f => f.kind === 'spacedDigits' && f.line === 1) && r.fixes.some(f => f.kind === 'spacedDigits' && f.line === 3));
  assert.equal(cleanLine('C 1 2 . 5 3.0').text, 'C 1 2 . 5 3.0');            // decimals of different lengths: not joined
  assert.equal(cleanLine('C 0 1.0 2.0 3.0').text, 'C 0 1.0 2.0 3.0');      // freeze code: no lone point, not joined
  assert.equal(cleanLine('C 1 . 5 1 . 5 1 . 5').text, 'C 1.5 1.5 1.5');
  assert.equal(cleanLine('C   2 . 6 70845   -0.406676  0.101199').text, 'C 2.670845 -0.406676 0.101199'); // runs of spaces
  // a Z-matrix row is not joined, and is reported as a Z-matrix
  assert.equal(cleanLine('H 1 1.09 2 109.50 3 .00').text, 'H 1 1.09 2 109.50 3 .00');
  // a MOPAC row with optimization flags is kept
  assert.equal(cleanLine('C 1. 1 2. 1 3. 1').text, 'C 1. 1 2. 1 3. 1');
  const mo = one('C 1. 1 2. 1 3. 1\nH 1. 1 2. 1 4.09 1\n'); assert.deepEqual([mo.atoms[0].x, mo.atoms[0].y, mo.atoms[0].zc], [1, 2, 3]);
  const zm = parseCoordinates('C\nH 1 1.09\nH 1 1.09 2 109.50\nH 1 1.09 2 109.50 3 .00\n');
  assert.equal(zm.structures.length, 0); assert.ok(zm.unread.some(u => u.reason === 'zmatrix'));
  // a row that already reads as serial number or freeze code and three coordinates is kept
  assert.equal(cleanLine('C 12 .500 1.500 2.500').text, 'C 12 .500 1.500 2.500');
  assert.equal(cleanLine('C -1 .500 1.500 2.500').text, 'C -1 .500 1.500 2.500');
  assert.equal(one('C -1 .500 1.500 2.500\nH -1 .500 1.500 3.590\n').atoms[0].x, 0.5);
  // ... unless the line shows a split: a leading zero elsewhere, or a sign apart from its digits
  assert.equal(cleanLine('N -1 .419704 0.264676 0.529651').text, 'N -1.419704 0.264676 0.529651');
  assert.equal(cleanLine('N - 1 .419704 1.264676 1.529651').text, 'N -1.419704 1.264676 1.529651');
});

test('PDB: HETATM columns, CONECT from the bonds found, read back within 0.0005 A', () => {
  const s = one(`ethane\n${rows(ETHANE)}`), bonds = analyze(s).bonds;
  const pdb = toPdb(s, 'ethane', bonds), lines = pdb.split('\n');
  assert.equal(lines[0], 'COMPND    ethane');
  assert.equal(lines[1], 'HETATM    1  C1  UNL A   1      -0.756   0.000   0.000  1.00  0.00           C');
  assert.equal(lines[1].length, 78); assert.equal(lines[1].slice(30, 38), '  -0.756'); assert.equal(lines[1].slice(76, 78), ' C');
  assert.deepEqual(lines.filter(L => L.startsWith('CONECT')).slice(0, 2), ['CONECT    1    2    3    4    5', 'CONECT    2    1    6    7    8']);
  assert.equal(lines[lines.length - 2], 'END');
  const back = one(pdb); assert.equal(back.name, 'ethane'); same(back, ETHANE, 5e-4);
  // two-letter element in column 13, more than four partners on continuation lines
  const sf6 = one('S 0 0 0\nF 1.56 0 0\nF -1.56 0 0\nF 0 1.56 0\nF 0 -1.56 0\nF 0 0 1.56\nF 0 0 -1.56\nCl 5 0 0\n');
  const t = toPdb(sf6, '', analyze(sf6).bonds).split('\n');
  assert.ok(!t[0].startsWith('COMPND')); assert.equal(t[7].slice(12, 16), 'CL1 '); assert.equal(t[7].slice(76, 78), 'CL');
  assert.deepEqual(t.filter(L => L.startsWith('CONECT    1')), ['CONECT    1    2    3    4    5', 'CONECT    1    6    7']);
  assert.equal(toPdb(one('C -1000.5 0 0\nH -1001.5 0 0\n'), 'x', []), null);
  // atom names stay unique: C1000 does not fit, so the 1000th carbon starts residue 2 as C1; Cl after 99 likewise
  const many = { atoms: [...Array.from({ length: 1001 }, (_, i) => ({ sym: 'C', z: 6, x: i * 2, y: 0, zc: 0 })), ...Array.from({ length: 100 }, (_, i) => ({ sym: 'Cl', z: 17, x: i * 2, y: 5, zc: 0 }))] };
  const het = toPdb(many, 'x', []).split('\n').filter(L => L.startsWith('HETATM'));
  const ids = het.map(L => L.slice(12, 16) + L.slice(22, 26));
  assert.equal(new Set(ids).size, het.length);
  assert.equal(het[998].slice(12, 26), 'C999 UNL A   1'); assert.equal(het[999].slice(12, 26), ' C1  UNL A   2');
  assert.equal(het[1001].slice(12, 26), 'CL1  UNL A   2'); assert.equal(het[1100].slice(12, 26), 'CL1  UNL A   3');
  assert.ok(toPdb(one('C 9999.9994 0 0\nH 9999.0 0 0\n'), 'x', []) !== null);
  assert.equal(toPdb(one('C -999.9995 0 0\nH -999.0 0 0\n'), 'x', []), null);
  assert.ok(toPdb(one('C -999.9994 0 0\nH -999.0 0 0\n'), 'x', []) !== null);
});

test('file names from structure names', () => {
  assert.equal(fileName('Compound 3a'), 'Compound_3a'); assert.equal(fileName('TS1: C–C / "anti"?'), 'TS1_C–C_anti');
  assert.equal(fileName('  ..a\\b|c<d>e*  '), 'a_b_c_d_e'); assert.equal(fileName('', 'structure-2'), 'structure-2'); assert.equal(fileName('???', 'structure-1'), 'structure-1');
  assert.equal(fileName('con'), '_con'); assert.equal(fileName('LPT1'), '_LPT1'); assert.equal(fileName('化合物 3a'), '化合物_3a'); assert.equal(fileName('a'.repeat(200)).length, 80);
  assert.ok(!/[\\/:*?"<>|\s]/.test(fileName('a\tb\nc/d')));
});

test('text: both languages have the same keys; no strings are sent anywhere', () => {
  const keys = o => Object.keys(o).sort();
  assert.deepEqual(keys(strings.ja), keys(strings.en));
  for (const k of ['fix', 'reason']) assert.deepEqual(keys(strings.ja[k]), keys(strings.en[k]));
  const js = fs.readdirSync(path.join(root, 'coord3d')).filter(f => f.endsWith('.js'));
  for (const f of js) assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Image\(/.test(fs.readFileSync(path.join(root, 'coord3d', f), 'utf8')), `${f} has no network calls`);
  for (const p of ['index.html', 'en/index.html']) {
    const html = fs.readFileSync(path.join(root, 'coord3d', p), 'utf8');
    assert.ok(html.includes(p === 'index.html' ? strings.ja.privacy : strings.en.privacy), `${p} states that nothing is sent`);
    assert.ok(!/<(?:script|link|img|iframe)\b[^>]*(?:src|href)="https?:/i.test(html.replace(/<link rel="(?:canonical|alternate)"[^>]*>/g, '')), `${p} loads nothing from other hosts`);
  }
});

test('files: one version string, pages up to date, licenses present', () => {
  const versions = new Set();
  for (const f of ['index.html', 'en/index.html', 'app.js']) for (const m of fs.readFileSync(path.join(root, 'coord3d', f), 'utf8').matchAll(/\?v=([\w-]+)/g)) versions.add(m[1]);
  assert.equal(versions.size, 1, `one version: ${[...versions]}`);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'LICENSE.txt'), 'utf8'), /^MIT License/);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'vendor', '3Dmol-LICENSE.txt'), 'utf8'), /BSD-3-Clause/);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'vendor', '3Dmol-min.js.LICENSE.txt'), 'utf8'), /3dmol v2\.5\.5/);
  // dependencies bundled in 3Dmol-min.js, whose notices are not in the 3Dmol.js license file
  const third = fs.readFileSync(path.join(root, 'coord3d', 'vendor', '3Dmol-third-party-LICENSES.txt'), 'utf8');
  for (const who of ['Vitaly Puzrin and Andrei Tuputcyn', 'Photopea', 'cheminfo', 'Michaël Zasso', 'Jean-loup Gailly and Mark Adler', 'mmtf-javascript', 'msgpack-js-browser', 'Rendu', 'Mol*']) assert.ok(third.includes(who), who);
  for (const page of ['index.html', 'en/index.html']) assert.match(fs.readFileSync(path.join(root, 'coord3d', page), 'utf8'), /href="(\.\.\/)?vendor\/3Dmol-third-party-LICENSES\.txt"/);
});

test('site: the same atomic weights as HRMS Calc, and the English page written from index.html and text.js', siteOnly, async () => {
  const { ATOMIC_WEIGHTS: HRMS_WEIGHTS } = await load('hrms-calc/atomic-weights.js');
  assert.deepEqual(ATOMIC_WEIGHTS, HRMS_WEIGHTS);
  assert.match(execFileSync('node', [path.join(root, '_dev', 'build_coord3d_en.mjs'), '--check'], { encoding: 'utf8' }), /up to date/);
});

test('figure: element colors by palette', () => {
  assert.equal(paletteColor(6), '#909090'); assert.equal(paletteColor(6, 'standard', true), '#94b3cc'); assert.equal(paletteColor(6, 'mono'), '#999999'); assert.equal(paletteColor(92, 'mono'), '#666666'); assert.equal(paletteColor(92), '#008fff');
  // metals have the colors of Jmol, one for each element; dark ones are lighter on a dark background
  assert.deepEqual([13, 19, 26, 46, 50].map(z => paletteColor(z)), ['#bfa6a6', '#8f40d4', '#e06633', '#006985', '#668080']);
  assert.equal(new Set(Array.from({ length: 109 }, (_, i) => paletteColor(i + 1))).size, 109); assert.equal(paletteColor(112), '#8b9bb4');
  assert.notEqual(paletteColor(77, 'standard', true), paletteColor(77)); assert.equal(paletteColor(77, 'mono', true), '#666666'); assert.equal(paletteColor(7, 'standard', true), '#2563eb');
});

test('figure: the PNG records the resolution in a pHYs chunk', () => {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  assert.equal(crc32(Buffer.from('IEND')), 0xae426082);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', Buffer.alloc(13)), chunk('pHYs', Buffer.alloc(9)), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0))]);
  const out = Buffer.from(setPngDpi(png, 600)), at = out.indexOf('pHYs');
  assert.equal(out.indexOf('pHYs', at + 1), -1, 'the old pHYs chunk is replaced'); assert.ok(at < out.indexOf('IDAT'));
  assert.equal(out.readUInt32BE(at + 4), 23622); assert.equal(out.readUInt32BE(at + 8), 23622); assert.equal(out[at + 12], 1);
  assert.equal(out.readUInt32BE(at + 13), crc32(out.subarray(at, at + 13)));
  assert.equal(out.length, png.length);
});

test('atoms set side by side in columns are read column by column, also across a page break', () => {
  // made-up ethane, 3 columns: atoms 1-3 in the left column, 4-6 in the middle, 7-8 on the right
  const A = [['C', '0.000000', '0.000000', '0.765000'], ['C', '0.000000', '0.000000', '-0.765000'], ['H', '1.018000', '0.000000', '1.164000'],
    ['H', '-0.509000', '0.882000', '1.164000'], ['H', '-0.509000', '-0.882000', '1.164000'], ['H', '-1.018000', '0.000000', '-1.164000'],
    ['H', '0.509000', '-0.882000', '-1.164000'], ['H', '0.509000', '0.882000', '-1.164000']];
  const row = (...k) => k.map(i => A[i].join('   ')).join('      ');
  const text = ['Ethane', row(0, 3, 6), row(1, 4, 7), '', 'S12', '', row(2, 5)].join('\n');
  const r = parseCoordinates(text), s = r.structures[0];
  assert.equal(r.structures.length, 1); assert.equal(s.name, 'Ethane'); assert.equal(r.unread.length, 0);
  assert.deepEqual(s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), A.map(a => [a[0], ...a.slice(1).map(Number)]));
  assert.deepEqual(r.notices.find(n => n.kind === 'sideBySide'), { kind: 'sideBySide', from: 2, to: 7, cols: 3, atoms: 8, separate: false });
  assert.ok(r.fixes.some(f => f.kind === 'skippedInside' && f.text === 'S12'));
  assert.equal(analyze(s).bonds.length, 7);
  // two columns with PDF minus signs; one ordinary atom line is not a table
  const two = parseCoordinates(['O   0.000000   0.000000   0.117300      H   0.000000   −0.757200   −0.469200', 'H   0.000000   0.757200   −0.469200'].join('\n'));
  assert.deepEqual(two.structures[0].atoms.map(a => a.sym), ['O', 'H', 'H']); assert.deepEqual(two.structures[0].atoms.map(a => a.y), [0, 0.7572, -0.7572]);
  assert.ok(!parseCoordinates('O 0.0 0.0 0.1173\nH 0.0 -0.7572 -0.4692').notices.some(n => n.kind === 'sideBySide'));
  // the last column shorter by two rows (lengths 5, 5, 3): one table, atoms 1-13 in order
  const P = Array.from({ length: 13 }, (_, k) => `C ${k + 1}.000 0.000 0.000`);
  const rows13 = [0, 1, 2, 3, 4].map(r => [P[r], P[r + 5], r < 3 ? P[r + 10] : ''].join('   ').trim());
  const r13 = parseCoordinates(rows13.join('\n'));
  assert.equal(r13.structures.length, 1); assert.deepEqual(r13.structures[0].atoms.map(a => a.x), Array.from({ length: 13 }, (_, k) => k + 1));
  // integer coordinates of one atom in a table row (atom at the origin)
  const zero = parseCoordinates('C 0 0 0   H 1.0 0 0\nH 0.0 1 0   H 0.0 0 1');
  assert.deepEqual(zero.structures[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), [['C', 0, 0, 0], ['H', 0, 1, 0], ['H', 1, 0, 0], ['H', 0, 0, 1]]);
});

test('charge and multiplicity written in the title line', () => {
  const w = 'O 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n', read = t => { const s = parseCoordinates(`3\n${t}\n${w}`).structures[0]; return [s.name, s.charge, s.mult]; };
  assert.deepEqual(read('I12, charge 0, mult 2'), ['I12', 0, 2]);
  assert.deepEqual(read('TS1 (charge = +1, multiplicity = 2)'), ['TS1', 1, 2]);
  assert.deepEqual(read('水 電荷 -1、多重度 2'), ['水', -1, 2]);
  assert.deepEqual(read('Cation charge 1'), ['Cation', 1, null]);
  assert.deepEqual(read('Water'), ['Water', null, null]);
  // partial charges and decimals are not a charge
  assert.deepEqual(read('Mulliken charges 0.12'), ['Mulliken charges 0.12', null, null]);
  // PDF minus signs and full-width digits (review 2026-12)
  assert.deepEqual(read('Ion charge −1, mult 2'), ['Ion', -1, 2]);
  assert.deepEqual(read('Ion charge -1, mult ２'), ['Ion', -1, 2]);
  assert.deepEqual(read('陽イオン　電荷　＋１、多重度　２'), ['陽イオン', 1, 2]);
  // an energy after them does not cut them off (review 2026-12)
  assert.deepEqual(read('Ion charge = -1, mult = 2, energy = -75.0 Hartree'), ['Ion', -1, 2]);
  assert.deepEqual(read('charge 0 mult 2'), ['', 0, 2]);
  // a "0 1" line wins over the title
  const g = parseCoordinates(`Title, charge 1, mult 2\n\n0 1\n${w}`).structures[0]; assert.deepEqual([g.charge, g.mult], [0, 1]);
});

// synthetic geometries (RDKit ETKDG + MMFF of textbook molecules), angstrom
const BO = {
  benzene: { charge: 0, xyz: `C -0.7974 1.1439 0.0332
C -1.3888 -0.1160 -0.0579
C -0.5914 -1.2600 -0.0911
C 0.7974 -1.1439 -0.0332
C 1.3888 0.1160 0.0579
C 0.5914 1.2600 0.0911
H -1.4187 2.0352 0.0591
H -2.4708 -0.2064 -0.1030
H -1.0522 -2.2416 -0.1620
H 1.4187 -2.0352 -0.0591
H 2.4708 0.2064 0.1030
H 1.0522 2.2416 0.1620` },
  acetate: { charge: -1, xyz: `C -0.6360 -0.0778 -0.0011
C 0.8723 0.1001 0.0008
O 1.5408 -0.9635 -0.1223
O 1.2646 1.2942 0.1258
H -1.0540 0.2927 0.9397
H -0.9133 -1.1305 -0.1121
H -1.0745 0.4847 -0.8308` },
  dmso: { charge: 0, xyz: `C -1.2696 0.1461 -0.4618
S -0.0772 -1.0257 0.2294
C 1.3528 0.0754 0.1045
O -0.3961 -1.1873 1.6862
H -2.2592 -0.3169 -0.4507
H -0.9930 0.3829 -1.4918
H -1.2893 1.0575 0.1406
H 1.1693 0.9912 0.6714
H 2.2244 -0.4378 0.5174
H 1.5380 0.3146 -0.9453` },
  acetonitrile: { charge: 0, xyz: `C -0.4862 0.0037 -0.0080
C 0.9754 -0.0075 0.0161
N 2.1355 -0.0164 0.0353
H -0.8696 -0.7591 -0.6922
H -0.8930 -0.1973 0.9875
H -0.8621 0.9765 -0.3387` },
  isocyanide: { charge: 0, xyz: `C 2.1116 0.0284 0.0246
N 0.9407 0.0127 0.0110
C -0.4849 -0.0065 -0.0057
H -0.8375 -0.7431 -0.7328
H -0.8639 -0.2718 0.9851
H -0.8660 0.9803 -0.2822` },
  pyridinium: { charge: 1, xyz: `C 1.3912 -0.0082 0.0296
C 0.6991 1.1991 0.0209
C -0.6894 1.1812 -0.0088
N -1.3432 0.0079 -0.0286
C -0.7030 -1.1730 -0.0208
C 0.6852 -1.2072 0.0086
H 2.4809 -0.0146 0.0528
H 1.2402 2.1429 0.0371
H -1.2941 2.0819 -0.0173
H -2.3640 0.0139 -0.0504
H -1.3181 -2.0665 -0.0384
H 1.2153 -2.1574 0.0152` },
  nitromethane: { charge: 0, xyz: `C -0.6479 -0.0863 -0.0036
N 0.8267 0.1087 -0.0029
O 1.5257 -0.8911 0.2001
O 1.2414 1.2594 -0.1856
H -0.9920 0.0524 1.0230
H -0.8613 -1.0968 -0.3585
H -1.0926 0.6537 -0.6725` },
};

const boAtoms = xyz => one(xyz).atoms;
const perceive = (key, charge = BO[key].charge, mult = 1) => { const atoms = boAtoms(BO[key].xyz), { bonds } = findBonds(atoms); return { atoms, bonds, r: perceiveBondOrders(atoms, bonds, charge, mult) }; };
// bond orders as "C-O:2" counts, without H
const orderList = ({ atoms, bonds, r }) => bonds.map(([i, j], k) => [atoms[i].sym, atoms[j].sym].sort().join('') + r.orders[k]).filter(s => !s.includes('H')).sort().join(' ');
const chargeList = ({ atoms, r }) => atoms.map((a, i) => (r.charges[i] ? a.sym + (r.charges[i] > 0 ? '+' : '-') : '')).filter(Boolean).sort().join(' ');

test('bond orders: textbook molecules get one Lewis structure', () => {
  const b = perceive('benzene'); assert.ok(b.r.ok);
  assert.equal(orderList(b), 'CC1 CC1 CC1 CC2 CC2 CC2');
  // every carbon of benzene has exactly one double bond (one Kekulé form)
  assert.ok(b.atoms.every((a, i) => a.sym !== 'C' || b.bonds.filter(([p, q], k) => (p === i || q === i) && b.r.orders[k] === 2).length === 1));
  const ac = perceive('acetate'); assert.equal(orderList(ac), 'CC1 CO1 CO2'); assert.equal(chargeList(ac), 'O-');
  const no = perceive('nitromethane'); assert.equal(orderList(no), 'CN1 NO1 NO2'); assert.equal(chargeList(no), 'N+ O-');
  const so = perceive('dmso'); assert.equal(orderList(so), 'CS1 CS1 OS2'); assert.equal(chargeList(so), '');
  const py = perceive('pyridinium'); assert.equal(chargeList(py), 'N+'); assert.equal(orderList(py).split(' ').filter(s => s.endsWith('2')).length, 3);
  const nc = perceive('isocyanide'); assert.equal(orderList(nc), 'CN1 CN3'); assert.equal(chargeList(nc), 'C- N+');
  const cn = perceive('acetonitrile'); assert.equal(orderList(cn), 'CC1 CN3');
  // two charge-separated groups need two pairs of opposite charges (review 2026-12)
  const di = one('C 2.9335 -0.2419 0.1588\nN 1.8248 0.1335 0.1197\nC 0.4710 0.5900 0.0719\nC -0.4710 -0.5900 -0.0719\nN -1.8248 -0.1335 -0.1197\nC -2.9335 0.2419 -0.1588\nH 0.2512 1.1505 0.9876\nH 0.3571 1.2805 -0.7714\nH -0.2512 -1.1505 -0.9876\nH -0.3571 -1.2805 0.7714');
  const dib = findBonds(di.atoms).bonds, dr = perceiveBondOrders(di.atoms, dib, 0, 1); assert.ok(dr.ok, dr.reason);
  assert.equal(orderList({ atoms: di.atoms, bonds: dib, r: dr }), 'CC1 CN1 CN1 CN3 CN3'); assert.equal(chargeList({ atoms: di.atoms, r: dr }), 'C- C- N+ N+');
});

test('bond orders: refused with a reason outside what can be decided', () => {
  assert.equal(perceive('acetate', 0).r.reason, 'oddElectrons');
  assert.equal(perceive('benzene', 0, 3).r.reason, 'openShell');
  // benzene without its H atoms: no Lewis structure for C6 as a ring of CH-less carbons with charge 0 fits the shape
  const bare = boAtoms(BO.benzene.xyz).filter(a => a.sym !== 'H'), r = perceiveBondOrders(bare, findBonds(bare).bonds, 0, 1);
  assert.equal(r.ok, false); assert.ok(['noStructure', 'shape'].includes(r.reason), r.reason);
  const fe = one('Fe 0 0 0\nC 0 0 1.8\nO 0 0 2.95\n'); assert.deepEqual(perceiveBondOrders(fe.atoms, findBonds(fe.atoms).bonds, 0, 1), { ok: false, reason: 'element', sym: 'Fe' });
  const h3 = one('H 0 0 0\nH 0 0 0.74\nH 0 0.74 0.37\nH 5 5 5\n'); assert.equal(perceiveBondOrders(h3.atoms, findBonds(h3.atoms).bonds, 0, 1).reason, 'hydrogen');
});

test('MOL, SDF and MOL2: bond orders, charges and atom types; read back by Coord3D', () => {
  const no = perceive('nitromethane'), s = { atoms: no.atoms };
  const mol = toMol(s, 'nitromethane', no.bonds, no.r), lines = mol.split('\n');
  assert.equal(lines[3], '  7  6  0  0  0  0  0  0  0  0999 V2000');
  assert.match(lines[2 + 2], /^ {0,4}-?\d+\.\d{4} {0,4}-?\d+\.\d{4} {0,4}-?\d+\.\d{4} C   0  0/);
  assert.equal(lines.filter(l => l.startsWith('M  CHG')).length, 1);
  assert.match(mol, /M  CHG  2 +\d+ +1 +\d+ +-1\nM  END\n$/);
  same(one(mol), no.atoms.map(a => [a.sym, a.x, a.y, a.zc]), 5e-5 + 1e-9);
  const sdf = toSdf([{ structure: s, name: 'a', bonds: no.bonds, perceived: no.r }, { structure: s, name: 'b', bonds: no.bonds, perceived: no.r }]);
  assert.equal(sdf.split('$$$$\n').length, 3); assert.equal(parseCoordinates(sdf).structures.length, 2);
  const mol2 = toMol2(s, 'nitromethane', no.bonds, no.r);
  const types = mol2.split('@<TRIPOS>ATOM\n')[1].split('@<TRIPOS>')[0].trim().split('\n').map(l => l.trim().split(/\s+/)[5]).sort().join(' ');
  assert.equal(types, 'C.3 H H H N.pl3 O.2 O.3');
  assert.match(mol2, /@<TRIPOS>UNITY_ATOM_ATTR\n\d+ 1\ncharge 1\n\d+ 1\ncharge -1\n@<TRIPOS>BOND/);
  same(one(mol2), no.atoms.map(a => [a.sym, a.x, a.y, a.zc]), 5e-5 + 1e-9);
  const ac = perceive('acetate'), t2 = toMol2({ atoms: ac.atoms }, 'acetate', ac.bonds, ac.r);
  assert.equal((t2.match(/ O\.co2 /g) || []).length, 2);
  // a coordinate that fills its width is still a separate field (review 2026-12)
  const wide = { atoms: no.atoms.map(a => ({ ...a, x: a.x - 20000, y: a.y - 20000, zc: a.zc - 20000 })) };
  const row = toMol2(wide, 'w', no.bonds, no.r).split('@<TRIPOS>ATOM\n')[1].split('\n')[0].trim().split(/\s+/);
  assert.equal(row.length, 9); assert.ok(row.slice(2, 5).every(v => Number(v) < -19990));
  same(one(toMol2(wide, 'w', no.bonds, no.r)), wide.atoms.map(a => [a.sym, a.x, a.y, a.zc]), 5e-5 + 1e-9);
  const far = one('C 0 0 0\nC 1.5 0 0\n'); far.atoms[0].x = 100000;
  assert.equal(toMol(far, 'x', [], { orders: [], charges: [0, 0] }), null);
});

// ---- review 2026-12-11 (all samples synthetic) ----
const dist = (s, i, j) => Math.hypot(s.atoms[i].x - s.atoms[j].x, s.atoms[i].y - s.atoms[j].y, s.atoms[i].zc - s.atoms[j].zc);

test('unreadable atom lines are listed and do not split the structure; comments after the coordinates', () => {
  const c = one('C 0 0 0\nO 0 0 1.2\nH 0.9 0.0 -0.5 ! comment\nH -0.9 0 -0.5');
  same(c, [['C', 0, 0, 0], ['O', 0, 0, 1.2], ['H', 0.9, 0, -0.5], ['H', -0.9, 0, -0.5]]);
  assert.equal(c.name, ''); assert.deepEqual(kinds(c.result), ['comment']); assert.deepEqual(c.result.unread, []);
  assert.equal(one('C 0 0 0 # first\nH 0 0 1.09 // second').atoms.length, 2);
  // an element with a charge, a value with its uncertainty: listed, and the structure goes on; an isotope is its element
  const u = one('C 0 0 0\nNa+ 0 0 2.4\n13C 0 0 1.5\nC 1.200(3) 0 0\nH 0 0 -1.09');
  same(u, [['C', 0, 0, 0], ['C', 0, 0, 1.5], ['H', 0, 0, -1.09]]); assert.equal(u.name, ''); assert.deepEqual(kinds(u.result), ['isotopeLabel']);
  assert.deepEqual(u.result.unread.map(x => [x.line, x.reason]), [[2, 'unclear'], [4, 'badNumber']]);
  // with an empty line around it, the line is still listed and is not a name
  const r = parseCoordinates('C 0 0 0\nO 0 0 1.2\n\nNa+ 0 0 0\nCl 0 0 2.4');
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['', 2], ['', 1]]);
  assert.deepEqual(r.unread.map(x => x.line), [4]);
});

test('a negative first coordinate joined to the element symbol is split, and an unsplit one is listed', () => {
  // "C-2.519495 ..." in the middle of a structure: read as an atom, not a line that ends the structure
  const rows = ['C 0.000000 0.000000 0.000000', 'C-1.530000 0.000000 0.000000', 'Cl 1.770000 0.000000 0.000000'];
  const s = one(rows.join('\n'));
  same(s, [['C', 0, 0, 0], ['C', -1.53, 0, 0], ['Cl', 1.77, 0, 0]]);
  assert.deepEqual(kinds(s.result), ['symbolJoined']);
  same(one('C 0.0 0.0 0.0\nCl-1.77-0.5 0.0'), [['C', 0, 0, 0], ['Cl', -1.77, -0.5, 0]]);
  // not a symbol: left as it is
  assert.equal(cleanLine('Qq-1.5 0.0 0.0').text, 'Qq-1.5 0.0 0.0');
  assert.equal(cleanLine('C-1 0.0 0.0').text, 'C-1 0.0 0.0');
  // a positive coordinate joined to the symbol is listed as unreadable and does not split the structure
  const r = parseCoordinates([rows[0], 'C1.530000 0.000000 0.000000', rows[2]].join('\n'));
  assert.deepEqual([r.structures.map(x => x.atoms.length), r.unread.map(u => [u.line, u.reason])], [[2], [[2, 'unclear']]]);
});

test('two numbers joined with no sign are split by the decimals of the line; a download line after a row is cut', () => {
  same(one('C 0.0000000000 0.0000000000 0.0000000000\nH -0.62627012353.4880819841 0.0000000000\nH 1.0000000000 0.0000000000 0.0000000000'),
    [['C', 0, 0, 0], ['H', -0.6262701235, 3.4880819841, 0], ['H', 1, 0, 0]]);
  // trailing zeros left out ("1.49382" for 1.493820)
  same(one('C 0.000000 0.0 0.0\nC -0.127118 1.4587181.49382\nH 1.09 0.0 0.0'), [['C', 0, 0, 0], ['C', -0.127118, 1.458718, 1.49382], ['H', 1.09, 0, 0]]);
  const r = parseCoordinates('C 0.000000 0.0 0.0\nC -0.127118 1.4587181.49382\nH 1.09 0.0 0.0');
  assert.deepEqual(r.fixes.map(f => [f.line, f.kind]), [[2, 'numbersJoined']]);
  // a number with fewer decimals than the line is not split, and neither is a version number
  assert.equal(cleanLine('C 1.23456.789 0.1').text, 'C 1.23456.789 0.1');
  // XYZ rows with the download line run on after the coordinates and the page number on the next line
  const rows = ['8 0.000000 0.000000 0.000000', '6 1.200000 0.000000 0.000000', '1 1.800000 0.930000 0.000000', '1 1.800000 -0.930000 0.000000'];
  const t = ['4', 'formaldehyde', rows[0], rows[1] + ' Downloaded from pubs. acs. org/ joceah/ article-supplement/ 1/ pdf/ x_si_001/ by A. Researcher on 13 December 2026', 'S10', rows[2], rows[3]].join('\n');
  const x = parseCoordinates(t);
  assert.deepEqual([x.structures.map(q => q.atoms.length), x.unread.length, x.fixes.some(f => f.kind === 'downloadCut' && f.line === 4)], [[4], 0, true]);
  // a sentence that only mentions a download is not cut
  assert.equal(cleanLine('Downloaded from the journal on 13 December 2026').text, 'Downloaded from the journal on 13 December 2026');
});

test('numbers joined by a minus sign are split', () => {
  const s = one('C -1.234567-2.345678 0.000000\nH -2.234567-2.345678 0.000000\nH -0.234567-2.345678 1.000000');
  same(s, [['C', -1.234567, -2.345678, 0], ['H', -2.234567, -2.345678, 0], ['H', -0.234567, -2.345678, 1]]);
  assert.deepEqual(kinds(s.result), ['minusJoined']);
  // exponents are kept
  same(one('H 1.5E-3 0.0 0.0\nH 0.0 0.0 0.74'), [['H', 0.0015, 0, 0], ['H', 0, 0, 0.74]]);
});

test('units: a.u. of an energy in the heading; Units=AU in a Gaussian route line, also when writing', () => {
  const w = one(`Cartesian coordinates of 1 (E = -76.40 a.u.)\n${rows(WATER)}`);
  assert.equal(w.unit, 'angstrom'); assert.ok(close(dist(w, 0, 1), 0.9578, 1e-4));
  assert.equal(one(`Coordinates (a.u.)\n${rows(inBohr(WATER))}`).unit, 'bohr');
  const g = one('# HF/STO-3G Units=AU\n\nH2\n\n0 1\nH 0 0 0\nH 0 0 1.4\n');
  assert.equal(g.unit, 'bohr'); assert.ok(close(dist(g, 0, 1), 1.4 * BOHR, 1e-9)); assert.equal(g.name, 'H2');
  assert.equal(one('#p hf/sto-3g units=(au,rad)\n\nH2\n\n0 1\nH 0 0 0\nH 0 0 1.4\n').unit, 'bohr');
  assert.equal(one('# HF/STO-3G\n\nH2\n\n0 1\nH 0 0 0\nH 0 0 0.74\n').unit, 'angstrom');
  // writing: coordinates in Bohr when the route has Units=AU, read back as 0.74 A
  const h2 = one('H 0 0 0\nH 0 0 0.74');
  const au = toGjf(h2, 'H2', { route: '# HF/STO-3G Units=AU' });
  assert.match(au.split('\n')[6], /^ H +0\.00000000 +0\.00000000 +1\.39839\d+$/);
  same(one(au), [['H', 0, 0, 0], ['H', 0, 0, 0.74]], 1e-8);
  assert.match(toGjf(h2, 'H2', { route: '# HF/STO-3G' }).split('\n')[6], / 0\.74000000$/);
});

test('units: the unit after "coordinates" wins over units of energies, dipoles and lengths on the same line', () => {
  for (const [head, unit] of [
    ['Cartesian coordinates (Å), E (a.u.)', 'angstrom'], ['Cartesian coordinates (Å) and energies (a.u.)', 'angstrom'],
    ['Cartesian coordinates (Å), energy in atomic units', 'angstrom'], ['E (a.u.), Cartesian coordinates (Å)', 'angstrom'],
    ['Coordinates (Å) E = -76.4 a.u.', 'angstrom'], ['Cartesian coordinates (a.u.) and bond lengths (Å)', 'bohr'],
    ['Units=AU', 'bohr'], ['Coordinates (Bohr)', 'bohr'], ['Cartesian coordinates (Å)', 'angstrom'],
    ['Cartesian coordinates, dipole moment (Debye), E (a.u.)', 'angstrom'],
  ]) {
    const x = unit === 'bohr' ? 2.32 : 1.23, r = parseCoordinates(`2\n${head}\nC 0 0 0\nO ${x} 0 0`);
    assert.equal(r.structures.length, 1, head); const s = r.structures[0];
    assert.equal(s.unit, unit, head); assert.equal(s.unitStated, head !== 'Cartesian coordinates, dipole moment (Debye), E (a.u.)', head);
    assert.ok(close(s.atoms[1].x, x * (unit === 'bohr' ? BOHR : 1), 1e-9), head); assert.equal(s.unitProblem, undefined, head);
  }
});

test('units: nm and pm are converted to Å; two units for the coordinates are reported and the structure is marked; other "nm" is not a unit', () => {
  for (const [head, x, unit] of [['Units=nm', 0.123, 'nm'], ['Cartesian coordinates (pm)', 123, 'pm'], ['Coordinates in nm', 0.123, 'nm'], ['Coordinates (in nanometers)', 0.123, 'nm']]) {
    const r = parseCoordinates(`2\n${head}\nC 0 0 0\nO ${x} 0 0`), s = r.structures[0];
    assert.equal(s.unit, unit, head); assert.equal(s.unitStated, true, head); assert.equal(s.unitProblem, undefined, head);
    assert.ok(Math.abs(s.atoms[1].x - 1.23) < 1e-9, head);
  }
  const head = 'Cartesian coordinates (Å), coordinates (Bohr)', r = parseCoordinates(`2\n${head}\nC 0 0 0\nO 1.23 0 0`), s = r.structures[0];
  assert.equal(s.unitProblem, 'conflict'); assert.equal(s.unitStated, false); assert.equal(s.atoms[1].x, 1.23);
  assert.deepEqual(r.notices.filter(n => n.kind === 'unitProblem'), [{ kind: 'unitProblem', structure: 0, unit: 'conflict', line: 2, text: head }]);
  // a unit chosen on the page settles two units given
  assert.equal(parseCoordinates(`2\n${head}\nC 0 0 0\nO 1.23 0 0`, { unit: 'angstrom' }).structures[0].unitProblem, undefined);
  // a wavelength, a time and a name with "nm" or "pm" in it are not units of the coordinates
  for (const head of ['irradiated at 254 nm for 3 h', 'TS-pm1', 'NMe2 complex (nm)', 'Conformer 1 (589.3 nm, +15 nm shift)']) {
    const s = parseCoordinates(`2\n${head}\nC 0 0 0\nO 1.23 0 0`).structures[0];
    assert.equal(s.unitProblem, undefined, head); assert.equal(s.unit, 'angstrom', head); assert.equal(s.unitStated, false, head);
  }
  // each structure has its own heading
  const two = parseCoordinates('A\nCartesian coordinates (pm)\nC 0 0 0\nO 123 0 0\n\nB\nCartesian coordinates (Å)\nC 0 0 0\nO 1.23 0 0');
  assert.deepEqual(two.structures.map(s => [s.name, s.unit, Math.round(s.atoms[1].x * 100) / 100]), [['A', 'pm', 1.23], ['B', 'angstrom', 1.23]]);
});

test('units: a unit in the title of one structure holds for that structure only; a heading holds for the structures after it', () => {
  const xyz = '3\nWater (Bohr)\nO 0 0 0.2217\nH 0 1.4309 -0.8867\nH 0 -1.4309 -0.8867\n2\nConformer 2, E = -1.175482\nH 0 0 0\nH 0 0 0.74';
  const r = parseCoordinates(xyz);
  assert.deepEqual(r.structures.map(s => [s.unit, s.unitStated]), [['bohr', true], ['angstrom', false]]);
  assert.ok(Math.abs(r.structures[1].atoms[1].zc - 0.74) < 1e-9);
  for (const head of ['All coordinates are in Bohr.', 'Cartesian coordinates (Bohr)']) {
    const g = parseCoordinates(`${head}\n\nConformer 1\nH 0 0 0\nH 0 0 1.4\n\nConformer 2\nH 0 0 0\nH 0 0 1.4`);
    assert.deepEqual(g.structures.map(s => s.unit), ['bohr', 'bohr'], head);
  }
});

test('PDB without the element column: atoms of standard residues by their first letter; two-letter names elsewhere noted', () => {
  const pdb = ['ATOM      1 CA   ALA A   1       1.000   2.000   3.000  1.00  0.00',
    'ATOM      2 CD1  LEU A   2       4.000   2.000   3.000  1.00  0.00',
    'ATOM      3 OG   SER A   3       5.500   2.000   3.000  1.00  0.00',
    'ATOM      4 SD   MET A   4       7.000   2.000   3.000  1.00  0.00',
    'ATOM      5 NE2  GLN A   5       8.500   2.000   3.000  1.00  0.00',
    'ATOM      6 SG   CYS A   6      10.000   2.000   3.000  1.00  0.00',
    'ATOM      7 NH1  ARG A   7      11.500   2.000   3.000  1.00  0.00',
    'ATOM      8 SE   MSE A   8      13.000   2.000   3.000  1.00  0.00',
    'HETATM    9 CL1  LIG A   9      14.500   2.000   3.000  1.00  0.00',
    'HETATM   10 CA    CA A  10      16.000   2.000   3.000  1.00  0.00',
    'HETATM   11 CA   LIG A  11      19.000   2.000   3.000  1.00  0.00', 'END'].join('\n');
  const r = parseCoordinates(pdb);
  assert.deepEqual(r.structures[0].atoms.map(a => a.sym), ['C', 'C', 'O', 'S', 'N', 'S', 'N', 'Se', 'Cl', 'Ca', 'Ca']);
  // calcium as residue CA is not noted; a CA of another residue (calcium or a carbon) is
  assert.deepEqual(r.notices.filter(n => n.kind === 'pdbName'), [{ kind: 'pdbName', structure: 0, names: ['CA'] }]);
  // free-form rows: NH1 and HS are noted like CA and OG
  for (const [row, name] of [['NH1 1.0 0.0 0.0', 'NH'], ['HS1 1.0 0.0 0.0', 'HS']]) {
    const n = parseCoordinates(`${row}\nC 2.0 0.0 0.0`).notices.find(x => x.kind === 'pdbName');
    assert.ok(n && n.names.includes(name), row);
  }
});

test('MOL2: planar six-membered rings with alternating bonds are written as C.ar, N.ar and ar bonds; other rings keep 1 and 2', () => {
  const mol2Of = text => { const s = parseCoordinates(text).structures[0], a = analyze(s); return toMol2(s, 'x', a.bonds, perceiveBondOrders(s.atoms, a.bonds, 0)); };
  const ring = (els, r = 1.395) => els.map((e, k) => `${e} ${(r * Math.cos(k * Math.PI / 3)).toFixed(4)} ${(r * Math.sin(k * Math.PI / 3)).toFixed(4)} 0`);
  const hs = (n, r = 2.48) => Array.from({ length: n }, (_, k) => `H ${(r * Math.cos(k * Math.PI / 3)).toFixed(4)} ${(r * Math.sin(k * Math.PI / 3)).toFixed(4)} 0`);
  const benzene = mol2Of([...ring(['C', 'C', 'C', 'C', 'C', 'C']), ...hs(6)].join('\n'));
  assert.equal((benzene.match(/ C\.ar /g) || []).length, 6);
  assert.equal((benzene.match(/ ar$/gm) || []).length, 6);
  assert.equal((benzene.match(/ 1$/gm) || []).length, 6);
  // pyridine: N.ar
  const py = mol2Of([...ring(['N', 'C', 'C', 'C', 'C', 'C'], 1.39), ...hs(6).slice(1)].join('\n'));
  assert.equal((py.match(/ N\.ar /g) || []).length, 1);
  assert.equal((py.match(/ C\.ar /g) || []).length, 5);
  // a non-aromatic ring (cyclohexene) keeps C.2 and the bond orders
  const chx = mol2Of(`C 1.335 0 0\nC 0 0 0\nC -0.76 1.28 0.2\nC -0.03 2.55 -0.2\nC 1.45 2.5 0.25\nC 2.12 1.25 -0.25
H 1.9 -0.93 0\nH -0.56 -0.93 0\nH -1.2 1.3 1.2\nH -1.6 1.25 -0.5\nH -0.5 3.4 0.3\nH -0.1 2.7 -1.29\nH 1.6 2.5 1.33\nH 1.95 3.4 -0.1\nH 2.2 1.2 -1.34\nH 3.15 1.3 0.1`);
  assert.ok(!/C\.ar| ar$/m.test(chx));
});

test('ghost atoms: ORCA H: in a * xyz block and Gaussian H-Bq are left out', () => {
  const o = one('* xyz 0 1\nHe 0 0 0\nH: 0 0 2\n*\n');
  same(o, [['He', 0, 0, 0]]); assert.deepEqual(kinds(o.result), ['dummy']);
  same(one('He 0 0 0\nH-Bq 0 0 2\n'), [['He', 0, 0, 0]]);
  // numbered labels with a colon are atoms, also in ORCA input
  assert.equal(formulaText(one('* xyz 0 1\nC1: 0 0 0\nH1: 0 0 1.09\n*\n').atoms), 'CH');
});

test('XYZ: a comment line that looks like an atom line', () => {
  const s = one('2\nC 9 9 9\nH 0 0 0\nH 0 0 0.74\n');
  same(s, [['H', 0, 0, 0], ['H', 0, 0, 0.74]]); assert.equal(s.declared, 2); assert.equal(analyze(s).countMismatch, false);
  assert.ok(s.result.ignored.some(x => x.line === 2));
});

test('headings and upper-case labels: ANGSTROEM, protein atom names', () => {
  assert.equal(one(`CARTESIAN COORDINATES (ANGSTROEM)\n---------------------------------\n${rows(WATER)}`).name, '');
  const p = one('CA 0 0 0\nCD 1.5 0 0');
  assert.equal(formulaText(p.atoms), 'CaCd');
  assert.deepEqual(p.result.notices, [{ kind: 'pdbName', structure: 0, names: ['CA', 'CD'] }]);
  assert.deepEqual(one('CL 0 0 0\nNA 0 0 2.4').result.notices, []);
  assert.ok(strings.ja.warnPdbName('x', 'CA').includes('CA') && strings.en.warnPdbName('x', 'CA').includes('CA'));
});

test('formats: MOL2 force-field types and formal charges, MOL atom count, V3000 continuation, CML prefixes, JSON nulls, CIF disorder', () => {
  const amber = parseCoordinates(`@<TRIPOS>MOLECULE
sample
 4 3 1 0 0
SMALL
bcc

@<TRIPOS>ATOM
      1 C1          0.0000    0.0000    0.0000 CA         1 UNL     -0.1000
      2 O1          1.3600    0.0000    0.0000 OH         1 UNL     -0.5000
      3 H1          1.7000    0.9000    0.0000 HO         1 UNL      0.4000
      4 O2         -1.2000    0.7000    0.0000 OS         1 UNL     -0.4000
@<TRIPOS>BOND
     1     1     2    1
`);
  assert.deepEqual(amber.structures[0].atoms.map(a => a.sym), ['C', 'O', 'H', 'O']);
  // hydroxide written by Coord3D is read back with its charge
  const oh = one('O 0 0 0\nH 0.96 0 0'), ohBonds = findBonds(oh.atoms).bonds, ohBo = perceiveBondOrders(oh.atoms, ohBonds, -1, 1);
  assert.ok(ohBo.ok);
  const back = one(toMol2(oh, 'hydroxide', ohBonds, ohBo)); assert.equal(back.charge, -1);
  assert.equal(one(toMol2(oh, 'water-like', ohBonds, { orders: [1], charges: [0, 0] })).charge, null);
  // V2000 with fewer atom lines than the counts line
  const mol = one('water\n  Coord3D\n\n  3  0  0  0  0  0  0  0  0  0999 V2000\n0.0000 0.0000 0.0000 O 0 0\n0.9600 0.0000 0.0000 H 0 0\nM  END\n');
  assert.equal(mol.declared, 3); assert.equal(analyze(mol).countMismatch, true);
  // V3000 continuation line
  const na = one('Na\n  test\n\n  0  0  0     0  0            999 V3000\nM  V30 BEGIN CTAB\nM  V30 COUNTS 1 0 0 0 0\nM  V30 BEGIN ATOM\nM  V30 1 Na 0.0000 0.0000 0.0000 0 -\nM  V30 CHG=1\nM  V30 END ATOM\nM  V30 END CTAB\nM  END\n');
  same(na, [['Na', 0, 0, 0]]); assert.equal(na.charge, 1);
  // CML with a namespace prefix
  const cml = parseCoordinates('<cml:molecule xmlns:cml="http://www.xml-cml.org/schema"><cml:atomArray>\n<cml:atom id="a1" elementType="He" x3="0" y3="0" z3="0"/>\n<cml:atom id="a2" elementType="Ne" x3="0" y3="0" z3="3.1"/>\n</cml:atomArray></cml:molecule>\n');
  assert.equal(formatOf(cml), 'CML'); same(cml.structures[0], [['He', 0, 0, 0], ['Ne', 0, 0, 3.1]]);
  // Chemical JSON: null is not a coordinate
  const cj = parseCoordinates('{"chemicalJson":1,"atoms":{"elements":{"number":[6]},"coords":{"3d":[null,1,2]}}}');
  assert.equal(cj.structures.length, 0); assert.deepEqual(cj.unread.map(u => u.reason), ['badNumber']);
  // CIF disorder groups 1 and 2: group 1 is read
  const cif = parseCoordinates('data_test\n_cell_length_a 10\n_cell_length_b 10\n_cell_length_c 10\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n_atom_site_occupancy\n_atom_site_disorder_group\nO1 O 0.3 0.3 0.3 1 .\nC1A C 0.1 0.1 0.1 0.5 1\nC1B C 0.2 0.1 0.1 0.5 2\n');
  same(cif.structures[0], [['O', 3, 3, 3], ['C', 1, 1, 1]], 1e-9); assert.deepEqual(kinds(cif), ['altLoc']);
  // groups are chosen in each disorder assembly: A keeps group 1, B keeps group 3
  const cifAsm = parseCoordinates('data_test\n_cell_length_a 10\n_cell_length_b 10\n_cell_length_c 10\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n_atom_site_disorder_assembly\n_atom_site_disorder_group\nO1 O 0.3 0.3 0.3 . .\nC1A C 0.1 0.1 0.1 A 1\nC1B C 0.2 0.1 0.1 A 2\nN2A N 0.5 0.5 0.5 B 3\nN2B N 0.6 0.5 0.5 B 4\n');
  same(cifAsm.structures[0], [['O', 3, 3, 3], ['C', 1, 1, 1], ['N', 5, 5, 5]], 1e-9);
  assert.equal(summarizeFixes([{ line: 2, kind: 'altLoc' }, { line: 1, kind: 'dummy' }]).map(g => g.kind).join(' '), 'dummy altLoc');
});

test('molecular weight is rounded as in HRMS Calc', () => {
  const atomsOf = f => [...f.matchAll(/([A-Z][a-z]?)(\d*)/g)].flatMap(([, s, n]) => Array(Number(n || 1)).fill({ sym: s }));
  assert.equal(molecularWeight(atomsOf('CO6')), '108.01');
  assert.equal(molecularWeight(atomsOf('CHNO')), '43.03');
  assert.equal(molecularWeight(atomsOf('C2H6O')), '46.07');
});

test('bond orders: sulfite (pyramidal SO3 2-) gets one S=O and two O-', () => {
  const s = one('S 0.0000 0.0000 0.0000\nO 1.3925 0.0000 -0.5840\nO -0.6962 1.2059 -0.5840\nO -0.6962 -1.2059 -0.5840');
  const bonds = findBonds(s.atoms).bonds, r = perceiveBondOrders(s.atoms, bonds, -2, 1);
  assert.ok(r.ok, r.reason); assert.deepEqual([...r.orders].sort(), [1, 1, 2]);
  assert.equal(chargeList({ atoms: s.atoms, r }), 'O- O-');
  // sulfur trioxide stays S(VI)
  assert.deepEqual(perceiveBondOrders(s.atoms, bonds, 0, 1).orders, [2, 2, 2]);
});

test('files: every import between Coord3D modules carries the version of the page', () => {
  const version = /app\.js\?v=([\w-]+)/.exec(fs.readFileSync(path.join(root, 'coord3d', 'index.html'), 'utf8'))[1];
  for (const f of fs.readdirSync(path.join(root, 'coord3d')).filter(x => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(root, 'coord3d', f), 'utf8');
    for (const m of src.matchAll(/\bfrom\s+'(\.[^']*)'|\bimport\s*\(\s*'(\.[^']*)'|\bimport\s+'(\.[^']*)'/g)) {
      const spec = m[1] || m[2] || m[3];
      assert.ok(spec.endsWith(`.js?v=${version}`), `${f}: ${spec}`);
    }
  }
});

test('style: placeholder text and the message on the black view have a contrast of at least 4.5:1', () => {
  const css = fs.readFileSync(path.join(root, 'coord3d', 'style.css'), 'utf8');
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q); return (y + 0.05) / (x + 0.05); };
  const placeholder = /textarea::placeholder\{color:(#[0-9a-f]{6})/i.exec(css), dark = /\.viewer-box\.dark \.viewer-empty\{color:(#[0-9a-f]{6})/i.exec(css);
  assert.ok(placeholder && ratio(placeholder[1], '#ffffff') >= 4.5, 'placeholder on white');
  assert.ok(dark && ratio(dark[1], '#101418') >= 4.5, 'empty-view message on #101418');
});

test('distance, angle and dihedral of picked atoms; the mirror image', () => {
  const P = (x, y, zc) => ({ x, y, zc });
  assert.equal(distance(P(0, 0, 0), P(1, 2, 2)), 3);
  assert.ok(Math.abs(angle(P(1, 0, 0), P(0, 0, 0), P(0, 1, 0)) - 90) < 1e-12);
  assert.ok(Math.abs(angle(P(1, 0, 0), P(0, 0, 0), P(-1, 0, 0)) - 180) < 1e-12);
  assert.ok(Number.isNaN(angle(P(0, 0, 0), P(0, 0, 0), P(1, 0, 0))));
  // looking along b->c (+z), a on +x turns clockwise by 90 degrees onto d on +y: +90 (IUPAC sign)
  const a = P(1, 0, 0), b = P(0, 0, 0), c = P(0, 0, 1);
  assert.ok(Math.abs(dihedral(a, b, c, P(0, 1, 1)) - 90) < 1e-9);
  assert.ok(Math.abs(dihedral(a, b, c, P(0, -1, 1)) + 90) < 1e-9);
  assert.ok(Math.abs(dihedral(a, b, c, P(1, 0, 1))) < 1e-9);
  assert.equal(dihedral(a, b, c, P(-1, 0, 1)), 180);
  assert.ok(Number.isNaN(dihedral(P(0, 0, -1), b, c, P(1, 0, 1))));
  // the mirror image changes the sign of x and of every dihedral, and keeps distances and angles
  const s = one(rows(ETHANE)), m = mirrorImage(s), k = [2, 0, 1, 5];
  assert.deepEqual(m.atoms.map(q => [q.sym, -q.x, q.y, q.zc]), s.atoms.map(q => [q.sym, q.x, q.y, q.zc]));
  assert.ok(m.atoms.every(q => !Object.is(q.x, -0)));
  assert.ok(Math.abs(dihedral(...k.map(i => m.atoms[i])) + dihedral(...k.map(i => s.atoms[i]))) < 1e-9);
  assert.ok(Math.abs(distance(m.atoms[0], m.atoms[2]) - distance(s.atoms[0], s.atoms[2])) < 1e-12);
  assert.equal(s.atoms[0].x, -0.756);
});

test('units: Units=AU on a route continuation line, "a.u." alone on the comment line; ORCA output with Bohrs', () => {
  const h = 'H 0.0 0.0 0.0\nH 1.4 0.0 0.0', d = s => distance(...s.atoms);
  for (const t of ['#p HF/STO-3G\n Units=AU\n\ntest\n\n0 1\n' + h, '2\na.u.\n' + h]) {
    const s = parseCoordinates(t).structures[0];
    assert.equal(s.unit, 'bohr', t);
    assert.ok(Math.abs(d(s) - 1.4 * BOHR) < 1e-12);
  }
  // the title line of a Gaussian input and an energy in a.u. do not set the unit
  for (const t of ['#p HF/STO-3G\n\ntest Units=AU\n\n0 1\n' + h, '2\nE = -1.17 a.u.\n' + h]) assert.equal(parseCoordinates(t).structures[0].unit, 'angstrom', t);
  const h2 = parseCoordinates('H 0.0 0.0 0.0\nH 0.74 0.0 0.0').structures[0];
  const o = toOrca(h2, 'H2', { keywords: '! HF STO-3G Bohrs' });
  assert.match(o, /^ {2}H\s+1\.398397\d*\s/m);
  assert.ok(Math.abs(d(parseCoordinates(o).structures[0]) - 0.74) < 1e-6);
  assert.match(toOrca(h2, 'H2', { keywords: '! HF STO-3G' }), /^ {2}H\s+0\.740000/m);
  assert.equal(toOrca(h2, 'H2', { keywords: '! HF Angs Bohrs' }), null);
});

test('isotope labels (Iso=, M  ISO, mass difference, V3000 MASS=) are reported as skipped', () => {
  const mol = d => `x\n  test\n\n  2  1  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C  ${d}  0  0  0  0  0  0  0  0  0  0  0\n    1.2200    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  2  0\n`;
  const kinds = t => parseCoordinates(t).fixes.filter(f => f.kind === 'isotopeLabel').map(f => f.line);
  assert.deepEqual(kinds('C(Iso=13) 0.0 0.0 0.0\nO 1.22 0.0 0.0'), [1]);
  assert.deepEqual(kinds(mol(' 0') + 'M  ISO  1   1  13\nM  END\n'), [8]);
  assert.deepEqual(kinds(mol(' 1') + 'M  END\n'), [5]);
  assert.deepEqual(kinds(mol(' 0') + 'M  END\n'), []);
  const v3 = 'x\n  test\n\n  0  0  0     0  0            999 V3000\nM  V30 BEGIN CTAB\nM  V30 COUNTS 2 1 0 0 0\nM  V30 BEGIN ATOM\nM  V30 1 C 0 0 0 0 MASS=13\nM  V30 2 O 1.22 0 0 0\nM  V30 END ATOM\nM  V30 END CTAB\nM  END\n';
  assert.deepEqual(kinds(v3), [8]);
  assert.ok(strings.ja.fix.isotopeLabel && strings.en.fix.isotopeLabel);
});

test('bond orders: a multiple bond as long as a single bond is refused (C2 of ethane without H)', () => {
  const B = atoms => { const a = atoms.map(([sym, z, x]) => ({ sym, z, x, y: 0, zc: 0 })); return perceiveBondOrders(a, findBonds(a).bonds, 0, 1); };
  // (C2 with no H: refused, as too long for C≡C, or as no structure once C+ next to C- is not tried)
  for (const d of [1.54, 1.33]) assert.ok(['shape', 'noStructure'].includes(B([['C', 6, 0], ['C', 6, d]]).reason), String(d));
  assert.deepEqual(B([['C', 6, 0], ['O', 8, 1.128]]), { ok: true, orders: [3], charges: [-1, 1] });
  assert.deepEqual(B([['N', 7, 0], ['N', 7, 1.128], ['O', 8, 2.312]]).orders, [3, 1]);
});

test('Gaussian normal-mode displacements after a structure are not read as another structure', () => {
  const t = 'H 0.000 0.000 0.000\nH 0.740 0.000 0.000\n\n                      1                      2\n                      A                      A\n Frequencies --   4400.2841              4500.1000\n Red. masses --      1.0078                 1.0000\n Frc consts  --     11.4975                 1.0000\n IR Inten    --      0.0000                 0.0000\n  Atom  AN      X      Y      Z        X      Y      Z\n     1   1     0.71   0.00   0.00     0.00   0.71   0.00\n     2   1    -0.71   0.00   0.00     0.00  -0.71   0.00\n';
  const r = parseCoordinates(t);
  assert.equal(r.structures.length, 1);
  assert.ok(Math.abs(distance(...r.structures[0].atoms) - 0.74) < 1e-12);
  const one = 'H 0.000 0.000 0.000\nH 0.740 0.000 0.000\n\n Frequencies -- 4400.284\n Red. masses -- 1.008\n Frc consts  -- 5.750\n IR Inten    -- 0.000\n Atom  AN      X      Y      Z\n  1 1 0.71 0.00 0.00\n  2 1 -0.71 0.00 0.00\n';
  assert.equal(parseCoordinates(one).structures.length, 1);
});

test('side-by-side columns chosen by the user; lines of atomic numbers', () => {
  const far = ['N 10.000000 0.000000 0.110000 O 0.000000 0.000000 0.117300', 'H 10.000000 0.940000 -0.260000 H 0.000000 0.757200 -0.469200',
    'H 10.814000 -0.470000 -0.260000 H 0.000000 -0.757200 -0.469200', 'H 9.186000 -0.470000 -0.260000'].join('\n');
  const joined = parseCoordinates(far, { columns: 'join' });
  assert.deepEqual(joined.structures.map(s => s.atoms.length), [7]);
  assert.ok(!joined.notices.find(n => n.kind === 'sideBySide').separate);
  const cut = ['C -0.756000 0.000000 0.000000 H -1.140400 -0.508200 0.880300', 'C 0.756000 0.000000 0.000000 H 1.140400 1.016400 0.000000',
    'H -1.140400 1.016400 0.000000 H 1.140400 -0.508200 -0.880300', 'H -1.140400 -0.508200 -0.880300 H 1.140400 -0.508200 0.880300'].join('\n');
  const split = parseCoordinates(cut, { columns: 'split' });
  assert.deepEqual(split.structures.map(s => s.atoms.map(a => a.sym).join('')), ['CCHH', 'HHHH']);
  const n = split.notices.find(x => x.kind === 'sideBySide'); assert.ok(n.separate && n.chosen);
  // an atomic number with integer coordinates is not read as an atom line (it may be a count or serial line); the user is told
  const z = parseCoordinates('6 0 0 0\n8 1.23 0 0');
  assert.equal(z.structures.length, 0);
  assert.deepEqual(z.notices.find(x => x.kind === 'zInteger'), { kind: 'zInteger', from: 1, to: 2, count: 2 });
  assert.ok(!parseCoordinates('page 3\n12\n2 3 4 5').notices.some(x => x.kind === 'zInteger'));
});

test('MOL/SDF: a result that contradicts the bond table of the file is refused (review 2026-12)', () => {
  const mol = (name, atoms, bonds, extra = '') => [name, '  test              3D', '',
    `${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
    ...atoms.map(([e, x, y, z, c = 0]) => `${x.toFixed(4).padStart(10)}${y.toFixed(4).padStart(10)}${z.toFixed(4).padStart(10)} ${e.padEnd(3)} 0${String(c).padStart(3)}  0  0  0  0  0  0  0  0  0  0`),
    ...bonds.map(([a, b, t]) => `${String(a).padStart(3)}${String(b).padStart(3)}${String(t).padStart(3)}  0  0  0  0`), ...(extra ? [extra] : []), 'M  END'].join('\n');
  const check = text => {
    const s = parseCoordinates(text).structures[0], a = analyze(s), q = s.charge ?? 0, bo = perceiveBondOrders(s.atoms, a.bonds, q, 1);
    assert.ok(bo.ok, JSON.stringify(bo));
    return { s, c: checkInputBonds(a.bonds, s.input, bo, q, s.atoms) };
  };
  // C=O written in the file without the H atoms: the distance-based result C-≡O+ is not used
  let r = check(mol('formaldehyde', [['C', 0, 0, -0.6], ['O', 0, 0, 0.6]], [[1, 2, 2]]));
  assert.deepEqual(r.c, { reason: 'inputOrder', a: 0, b: 1, written: 2, found: 3 });
  assert.match(strings.ja.boConflict(r.c, r.s.atoms), /入力の C1=O2 と推定結果の C1≡O2 が一致しません。.*XYZ/);
  assert.match(strings.en.boConflict(r.c, r.s.atoms), /input specifies C1=O2, but the inferred bond is C1≡O2/);
  // controls: CH2O with all H, CO with its charges written (atom block codes and M  CHG)
  assert.equal(check(mol('CH2O', [['C', 0, 0, 0], ['O', 0, 0, 1.205], ['H', 0.943, 0, -0.588], ['H', -0.943, 0, -0.588]], [[1, 2, 2], [1, 3, 1], [1, 4, 1]])).c, null);
  assert.equal(check(mol('CO', [['C', 0, 0, 0], ['O', 0, 0, 1.128]], [[1, 2, 3]], 'M  CHG  2   1  -1   2   1')).c, null);
  assert.equal(check(mol('CO', [['C', 0, 0, 0, 5], ['O', 0, 0, 1.128, 3]], [[1, 2, 3]])).c, null);
  // benzene: aromatic bonds and either Kekulé form agree with the result
  const ring = [[1.397, 0], [0.6985, 1.2098], [-0.6985, 1.2098], [-1.397, 0], [-0.6985, -1.2098], [0.6985, -1.2098]];
  const benz = [...ring.map(([x, y]) => ['C', x, y, 0]), ...ring.map(([x, y]) => ['H', x * 1.776, y * 1.776, 0])];
  const hb = [1, 2, 3, 4, 5, 6].map(i => [i, i + 6, 1]);
  for (const types of [[4, 4, 4, 4, 4, 4], [1, 2, 1, 2, 1, 2], [2, 1, 2, 1, 2, 1]])
    assert.equal(check(mol('benzene', benz, [...types.map((t, k) => [k + 1, (k + 1) % 6 + 1, t]), ...hb])).c, null, types.join(''));
  // a bond only in the file, a formal charge that does not add up, and query bond types
  r = check(mol('CH2O', [['C', 0, 0, 0], ['O', 0, 0, 1.205], ['H', 0.943, 0, -0.588], ['H', -0.943, 0, -0.588]], [[1, 2, 2], [1, 3, 1], [1, 4, 1], [3, 4, 1]]));
  assert.deepEqual(r.c, { reason: 'inputBond', a: 2, b: 3, missing: true });
  r = check(mol('CH2O', [['C', 0, 0, 0], ['O', 0, 0, 1.205], ['H', 0.943, 0, -0.588], ['H', -0.943, 0, -0.588]], [[1, 2, 8], [1, 3, 1], [1, 4, 1]]));
  assert.deepEqual(r.c, { reason: 'inputUnchecked' });
  const s = parseCoordinates(mol('CH2O', [['C', 0, 0, 0], ['O', 0, 0, 1.205], ['H', 0.943, 0, -0.588], ['H', -0.943, 0, -0.588]], [[1, 2, 2], [1, 3, 1], [1, 4, 1]])).structures[0];
  const a = analyze(s), bo = perceiveBondOrders(s.atoms, a.bonds, 1, 1);
  assert.equal(bo.ok ? checkInputBonds(a.bonds, s.input, bo, 1, s.atoms).reason : 'refused', bo.ok ? 'inputCharge' : 'refused');
  // V3000: bonds and CHG= are read the same way
  const v3 = ['formaldehyde', '  test', '', '  0  0  0     0  0            999 V3000', 'M  V30 BEGIN CTAB', 'M  V30 COUNTS 2 1 0 0 0',
    'M  V30 BEGIN ATOM', 'M  V30 1 C 0 0 -0.6 0', 'M  V30 2 O 0 0 0.6 0', 'M  V30 END ATOM', 'M  V30 BEGIN BOND', 'M  V30 1 2 1 2', 'M  V30 END BOND', 'M  V30 END CTAB', 'M  END'].join('\n');
  assert.equal(check(v3).c.reason, 'inputOrder');
  // XYZ input has no bond table: nothing to compare
  const x = parseCoordinates('C 0 0 -0.6\nO 0 0 0.6').structures[0];
  assert.equal(x.input ?? null, null);
});

test('MOL2: a result that contradicts the BOND section is refused like MOL (review 4e69767)', () => {
  const mol2 = (atoms, bonds, attr = '') => ['@<TRIPOS>MOLECULE', 'test', ` ${atoms.length} ${bonds.length} 0 0 0`, 'SMALL', 'USER_CHARGES', '', '@<TRIPOS>ATOM',
    ...atoms.map(([e, x, y, z, type, pq = 0], k) => ` ${k + 1} ${e}${k + 1} ${x} ${y} ${z} ${type} 1 MOL ${pq}`), ...(attr ? ['@<TRIPOS>UNITY_ATOM_ATTR', attr] : []),
    '@<TRIPOS>BOND', ...bonds.map(([a, b, t], k) => ` ${k + 1} ${a} ${b} ${t}`)].join('\n');
  const check = text => {
    const s = parseCoordinates(text).structures[0], a = analyze(s), q = s.charge ?? 0, bo = perceiveBondOrders(s.atoms, a.bonds, q, 1);
    assert.ok(bo.ok, JSON.stringify(bo));
    return checkInputBonds(a.bonds, s.input, bo, q, s.atoms);
  };
  // C=O without its H atoms (partial charges in the ATOM lines are not formal charges): C-≡O+ is not used
  assert.deepEqual(check(mol2([['C', 0, 0, -0.6, 'C.2', 0.3], ['O', 0, 0, 0.6, 'O.2', -0.3]], [[1, 2, 2]])), { reason: 'inputOrder', a: 0, b: 1, written: 2, found: 3 });
  // controls: CH2O with all H; CO with its formal charges in UNITY_ATOM_ATTR
  const ch2o = [['C', 0, 0, 0, 'C.2'], ['O', 0, 0, 1.205, 'O.2'], ['H', 0.943, 0, -0.588, 'H'], ['H', -0.943, 0, -0.588, 'H']];
  assert.equal(check(mol2(ch2o, [[1, 2, 2], [1, 3, 1], [1, 4, 1]])), null);
  assert.equal(check(mol2([['C', 0, 0, 0, 'C.1'], ['O', 0, 0, 1.128, 'O.2']], [[1, 2, 3]], '1 1\ncharge -1\n2 1\ncharge 1')), null);
  // types du, un and nc, and a bond to an atom ID that is not in the ATOM section, are not compared
  for (const t of ['du', 'un', 'nc']) assert.deepEqual(check(mol2(ch2o, [[1, 2, t], [1, 3, 1], [1, 4, 1]])), { reason: 'inputUnchecked' }, t);
  assert.deepEqual(check(mol2(ch2o, [[1, 2, 2], [1, 3, 1], [1, 4, 1], [1, 9, 1]])), { reason: 'inputUnchecked' });
  // benzene: ar bonds agree with either Kekulé form
  const ring = [[1.397, 0], [0.6985, 1.2098], [-0.6985, 1.2098], [-1.397, 0], [-0.6985, -1.2098], [0.6985, -1.2098]];
  const benz = [...ring.map(([x, y]) => ['C', x, y, 0, 'C.ar']), ...ring.map(([x, y]) => ['H', x * 1.776, y * 1.776, 0, 'H'])];
  assert.equal(check(mol2(benz, [...[1, 2, 3, 4, 5, 6].map(k => [k, k % 6 + 1, 'ar']), ...[1, 2, 3, 4, 5, 6].map(k => [k, k + 6, 1])])), null);
  // a MOL2 file written by Coord3D reads back without a conflict
  const no = perceive('nitromethane'), back = parseCoordinates(toMol2({ atoms: no.atoms }, 'nitromethane', no.bonds, no.r)).structures[0];
  const a = analyze(back), bo = perceiveBondOrders(back.atoms, a.bonds, back.charge ?? 0, 1);
  assert.equal(back.input.bonds.length, 6); assert.equal(checkInputBonds(a.bonds, back.input, bo, back.charge ?? 0, back.atoms), null);
});

test('PDF copies: digits spaced one by one, running heads at page breaks, continued tables, overlapping columns', () => {
  // synthetic ethane; text as PDF readers give it
  const line = ([el, x, y, z], f) => `${el} ${[x, y, z].map(v => f(v.toFixed(6))).join(' ')}`;
  // every glyph apart (Firefox, text drawn with character spacing): "C − 0 . 7 5 6 0 0 0 0 . 0 0 0 0 0 0 ..."
  const spaced = parseCoordinates(['Ethane', ...ETHANE.map(a => line(a, v => v.replace('-', '−').split('').join(' ')))].join('\n'));
  same(spaced.structures[0], ETHANE); assert.ok(kinds(spaced).includes('spacedDigits'));
  // a page break with the page number, the running head of the next page and the empty lines a reader puts around them
  const rowsOf = atoms => atoms.map(a => line(a, v => v));
  const broken = ['Supporting Information', '', 'Ethane', ...rowsOf(ETHANE.slice(0, 5)), '', 'S2', '\fSupporting Information', '', ...rowsOf(ETHANE.slice(5)), '', 'S3'].join('\n');
  const b = parseCoordinates(broken);
  assert.deepEqual(b.structures.map(s => [s.name, s.atoms.length]), [['Ethane', 8]]); same(b.structures[0], ETHANE);
  assert.ok(b.fixes.some(f => f.kind === 'skippedInside' && f.text === 'Supporting Information'));
  // the same text once, not next to a page number, is a title: two structures
  const titled = parseCoordinates(['Ethane', ...rowsOf(ETHANE.slice(0, 5)), '', 'Ethane cation', ...rowsOf(ETHANE.slice(5))].join('\n'));
  assert.equal(titled.structures.length, 2);
  // a long chain cut by its name repeated at a page break is read without a long wait
  const chain = Array.from({ length: 6000 }, (_, i) => `C ${(i * 1.5).toFixed(4)} 0.0000 0.0000`);
  let t1 = cpuMs();
  const long = parseCoordinates(['Chain', ...chain.slice(0, 3000), 'S1', 'Chain', ...chain.slice(3000), 'S2'].join('\n'));
  assert.deepEqual(long.structures.map(s => s.atoms.length), [6000]); assert.ok(cpuMs() - t1 < 3000, `${cpuMs() - t1} ms`);
  // two structures of the same name with page numbers after each stay two structures
  const pages = parseCoordinates(['Water', ...rowsOf(WATER), 'S1', 'Water', ...rowsOf(WATER), 'S2'].join('\n'));
  assert.deepEqual(pages.structures.map(s => s.atoms.length), [3, 3]);
  const pages2 = parseCoordinates(['Water', ...rowsOf(WATER), 'S1', 'Water', ...rowsOf(WATER.map(([s, x, y, z]) => [s, x + 4, y, z])), 'S2'].join('\n'));
  assert.deepEqual(pages2.structures.map(s => s.atoms.length), [3, 3]);
  // a table that goes on under "(continued)", e.g. in the next column of the page
  const cont = parseCoordinates(['Ethane', ...rowsOf(ETHANE.slice(0, 4)), 'Ethane (continued)', ...rowsOf(ETHANE.slice(4))].join('\n'));
  assert.deepEqual(cont.structures.map(s => [s.name, s.atoms.length]), [['Ethane', 8]]);
  // side-by-side columns without names that overlap in space (each molecule at the origin) are separate molecules
  const over = ['C -0.7560 0.0000 0.0000 O 0.0000 0.0000 0.1173', 'C 0.7560 0.0000 0.0000 H 0.0000 0.7572 -0.4692', 'H -1.1404 0.6586 0.7845 H 0.0000 -0.7572 -0.4692',
    ...rowsOf(ETHANE.slice(3)).map(r => r.replace(/(\d\.\d{4})00/g, '$1'))].join('\n');
  const o = parseCoordinates(over);
  assert.deepEqual(o.structures.map(s => s.atoms.map(a => a.sym).join('')), ['CCHHHHHH', 'OHH']); same(o.structures[1], WATER);
  // a bridged molecule cut into two columns stays one molecule (diborane: each column BH3 with one bridging H)
  const dib = parseCoordinates(['B -0.885 0.000 0.000 B 0.885 0.000 0.000', 'H -1.475 0.935 0.000 H 1.475 0.935 0.000',
    'H -1.475 -0.935 0.000 H 1.475 -0.935 0.000', 'H 0.000 0.000 0.980 H 0.000 0.000 -0.980'].join('\n'));
  assert.deepEqual(dib.structures.map(s => s.atoms.length), [8]);
});

test('PDF copies: atomic numbers side by side, row numbers, right columns that go on alone, repeated names in continued tables', () => {
  const Z = { H: 1, C: 6, O: 8 }, f = v => v.toFixed(6);
  const cell = ([s, x, y, z], byZ) => `${byZ ? Z[s] : s} ${f(x)} ${f(y)} ${f(z)}`;
  const pairs = (left, right, byZ, num) => Array.from({ length: Math.max(left.length, right.length) }, (_, i) =>
    [num ? String(i + 1) : '', left[i] ? cell(left[i], byZ) : '', right[i] ? cell(right[i], byZ) : ''].filter(Boolean).join(' '));
  // atomic numbers in both columns (each molecule at the origin): two structures
  const z = parseCoordinates(['Ethane Water', ...pairs(ETHANE, WATER, true)].join('\n'));
  assert.deepEqual(z.structures.map(s => s.name), ['Ethane', 'Water']); same(z.structures[0], ETHANE); same(z.structures[1], WATER);
  // a symbol-led row with four more numbers keeps them as extra columns, not as an atom by its atomic number
  const extra = parseCoordinates(WATER.map(a => `${cell(a)} 1 0.0000 0.0000 0.0000`).join('\n'));
  assert.equal(extra.structures.length, 1); same(extra.structures[0], WATER); assert.ok(kinds(extra).includes('extraColumns'));
  // two numbered rows of numbers only are not taken as atoms
  assert.equal(parseCoordinates(pairs(ETHANE.slice(0, 2), WATER.slice(0, 2), true).join('\n')).structures.length, 0);
  // the atom number only before the left column; a running foot with the page number inside the table; a dimer
  // (two waters) in the left column and a water in the right
  const DIMER = [...WATER, ...WATER.map(([s, x, y, zz]) => [s, x + 3, y, zz])];
  const numbered = pairs(DIMER, WATER, false, true);
  numbered.splice(4, 0, 'Version December 7, 2019 submitted to a journal S7 of S31');
  const d = parseCoordinates(['Index Atom x y z Atom x y z', ...numbered].join('\n'));
  assert.deepEqual(d.structures.map(s => s.atoms.length), [6, 3]); same(d.structures[0], DIMER); same(d.structures[1], WATER);
  // the left column ends first: the rows after it belong to the right column (bonds decide)
  const r = parseCoordinates(['Water Ethane', ...pairs(WATER, ETHANE).map((l, i) => (i < 3 ? l : l.trim()))].join('\n'));
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Water', 3], ['Ethane', 8]]); same(r.structures[1], ETHANE);
  // a dimer in the left column next to a monomer: the second molecule of the dimer stays in the left column
  const shifted = dx => WATER.map(([s, x, y, zz]) => [s, x + dx, y, zz]);
  const DIMER2 = [...shifted(-1.5), ...shifted(1.5)];
  const dm = parseCoordinates(['Dimer Monomer', ...pairs(DIMER2, WATER)].join('\n'), { columns: 'split' });
  assert.deepEqual(dm.structures.map(s => s.atoms.length), [6, 3]); same(dm.structures[0], DIMER2); same(dm.structures[1], WATER);
  // a side-by-side table interrupted by a "(continued)" heading and its column headings stays one table
  const AMMONIA = [['N', 0, 0, 0.11], ['H', 0, 0.94, -0.26], ['H', 0.814, -0.47, -0.26], ['H', -0.814, -0.47, -0.26]];
  const sbs = pairs(AMMONIA, WATER);
  const ct = parseCoordinates(['Ammonia Water', ...sbs.slice(0, 2), 'S5', 'Table S2 (continued)', 'Atom x y z Atom x y z', ...sbs.slice(2)].join('\n'));
  assert.deepEqual(ct.structures.map(s => [s.name, s.atoms.length]), [['Ammonia', 4], ['Water', 3]]); same(ct.structures[1], WATER);
  // two side-by-side tables with their own column headings, only an empty line between them, stay two tables
  const W4 = WATER.map(([s, x, y, zz]) => [s, x + 4, y, zz]);
  const two = parseCoordinates(['Atom X Y Z Atom X Y Z', ...pairs(WATER, W4), '', 'Atom X Y Z Atom X Y Z', ...pairs(WATER, W4)].join('\n'), { columns: 'split' });
  assert.deepEqual(two.structures.map(s => s.atoms.length), [3, 3, 3, 3]);
  // a side-by-side table that goes on in single rows after a page number (rows with comments the column reader leaves)
  const goes = parseCoordinates([...pairs(ETHANE.slice(0, 3), ETHANE.slice(3, 6)), 'S2', ...ETHANE.slice(6).map(a => `${cell(a)} ! end`)].join('\n'));
  assert.deepEqual(goes.structures.map(s => s.atoms.length), [8]);
  // long bonds (C-Cl) are not taken for bohr: the chlorines after the end of the right column stay with carbon
  const q = 1.77 / Math.sqrt(3), C0 = [-2.75, -1.5, 0];
  const CCL4 = [['C', ...C0], ...[[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(([a, b, c]) => ['Cl', C0[0] + a * q, C0[1] + b * q, C0[2] + c * q])];
  const CO2 = [['C', 0, 0, 0], ['O', 1.16, 0, 0], ['O', -1.16, 0, 0]];
  for (const opts of [{ columns: 'split' }, { columns: 'split', unit: 'angstrom' }]) {
    const cc = parseCoordinates(pairs(CCL4, CO2).join('\n'), opts);
    assert.deepEqual(cc.structures.map(s => s.atoms.length), [5, 3]); same(cc.structures[0], CCL4, 1e-6);
  }
  // a table continued on the next page under its caption, column headings and the name again; the name also in the
  // middle of the rows (a cell spanning them); "0 1 - -" is the charge and multiplicity row of the table
  const lines = ETHANE.map(a => cell(a));
  const cont = parseCoordinates(['Table S2. Coordinates', 'IM x y z', 'IM2', '0 1 - -', ...lines.slice(0, 3), 'IM2', ...lines.slice(3, 5),
    'S4', 'Table S2. Cont.', 'IM x y z', 'IM2', ...lines.slice(5)].join('\n'));
  assert.deepEqual(cont.structures.map(s => [s.name, s.atoms.length, s.charge, s.mult]), [['IM2', 8, 0, 1]]); same(cont.structures[0], ETHANE);
  // the same in bohr (given as an option or above the table): the bonds between the parts are found in angstrom
  const B = 1 / 0.529177210544, inBohr = ETHANE.map(([e, x, y, zz]) => cell([e, x * B, y * B, zz * B]));
  for (const [head, opts] of [[[], { unit: 'bohr' }], [['Units: Bohr'], {}]]) {
    const bo = parseCoordinates([...head, 'Ethane', inBohr[0], 'Ethane', ...inBohr.slice(1)].join('\n'), opts);
    assert.deepEqual(bo.structures.map(s => s.atoms.length), [8]); same(bo.structures[0], ETHANE, 1e-5);
  }
  // two structures of the same name one after the other stay two structures
  const twice = parseCoordinates(['Water', ...WATER.map(a => cell(a)), 'Water', ...WATER.map(a => cell(a))].join('\n'));
  assert.deepEqual(twice.structures.map(s => s.atoms.length), [3, 3]);
  const apart = parseCoordinates(['Water', ...WATER.map(a => cell(a)), 'Water', ...WATER.map(([s, x, y, zz]) => cell([s, x + 5, y, zz]))].join('\n'));
  assert.deepEqual(apart.structures.map(s => s.atoms.length), [3, 3]);
  // a large side-by-side table is read without a long wait (all rows full, and with the left column ending first)
  const big = n => Array.from({ length: n }, (_, i) => `C ${f(i * 1.5)} 0.000000 0.000000 C ${f(i * 1.5)} 9.000000 0.000000`);
  let t0 = cpuMs(); assert.equal(parseCoordinates(big(6000).join('\n'), { columns: 'join' }).structures[0].atoms.length, 12000);
  assert.ok(cpuMs() - t0 < 5000, `${cpuMs() - t0} ms`);
  t0 = cpuMs(); const tail = Array.from({ length: 3000 }, (_, i) => `C ${f(i * 1.5)} 20.000000 0.000000`);
  assert.equal(parseCoordinates([...big(3000), ...tail].join('\n'), { columns: 'join' }).structures[0].atoms.length, 9000);
  assert.ok(cpuMs() - t0 < 10000, `${cpuMs() - t0} ms`);
});

test('PDF copies (Chrome/PDFium): atomic number on its own line, rows split, the last digit 0 carried to the next line', () => {
  const f = v => v.toFixed(6), Z = { C: 6, H: 1 };
  // a table with columns Z, symbol, x, y, z, copied with each cell group on its own line
  const shapes = [([s, x, y, z]) => [s, `${x} ${y}`, z], ([s, x, y, z]) => [`${s} ${x}`, y, z],
    ([s, x, y, z]) => [`${s} ${x} ${y}`, z], ([s, x, y, z]) => [s, `${x} ${y} ${z}`]];
  const lines = ['Table S1. Cartesian coordinates of ethane', 'Z Atom x y z'];
  ETHANE.forEach((a, i) => lines.push(String(Z[a[0]]), ...shapes[i % 4]([a[0], ...a.slice(1).map(f)])));
  same(one(lines.join('\n')), ETHANE);
  // XYZ blocks whose count is the atomic number of an atom-like title stay apart ("1 ⏎ H 0.0 0.0 0.0 ⏎ H 0.0 0.0 1.0")
  const block = '1\nH 0.0 0.0 0.0\nH 0.0 0.0 1.0';
  assert.deepEqual(parseCoordinates([block, block, block].join('\n')).structures.map(s => s.atoms.length), [1, 1, 1]);
  // "0.658600" copied as "0.65860" with the 0 at the start of the next line
  const torn = ETHANE.map(([s, ...v]) => `${s} ${v.map(f).join(' ')}`).join('\n')
    .replace('H -1.140400 0.658600 0.784500', 'H -1.140400 0.65860\n0 0.784500');
  const t = one(torn); same(t, ETHANE); assert.ok(kinds(t.result).includes('joined'));
  // two values of one atom torn in a row
  const twice = ETHANE.map(([s, ...v]) => `${s} ${v.map(f).join(' ')}`).join('\n')
    .replace('H -1.140400 0.658600 0.784500', 'H -1.140400 0.65860\n0 0.78450\n0');
  same(one(twice), ETHANE);
  // a zero coordinate and a charge and multiplicity line after a value with fewer decimals are kept
  same(one('C 1.000000 2.000000 3.000000\nH 1.00000\n0 3.000000'), [['C', 1, 2, 3], ['H', 1, 0, 3]]);
  const two = parseCoordinates('A\n0 1\nC 1.000000 2.000000 3.000000\nH 1.000000 2.000000 4.00000\n0 1\nO 5.000000 5.000000 5.000000\nH 5.000000 5.000000 6.000000');
  assert.deepEqual(two.structures.map(s => [s.charge, s.mult, s.atoms.length]), [[0, 1, 2], [0, 1, 2]]);
});

test('tables of energies, distances and page numbers in an SI are not read as atoms', () => {
  // energies (Hartree) of intermediates named IM1, s-IM1, TS1: no structure
  const energies = ['Table S5. Energies', 'IM1 0.56325 0.48645 -1728.55868 -1727.99542 -1728.07223',
    's-IM1 0.33175 0.26121 -2547.66195 -2547.33020 -2547.40074', 'TS1 0.32913 0.26057 -2547.63402 -2547.30489 -2547.37345'].join('\n');
  assert.equal(parseCoordinates(energies).structures.length, 0);
  // distances in a table ("C-Pd 2.20 2.12 2.18"): no structure
  assert.equal(parseCoordinates('Bond lengths\nC-Pd 2.20 2.12 2.18\nN-Pd 2.06 2.10 2.07').structures.length, 0);
  // an atom with a large coordinate and a small extra column is still read
  assert.equal(one('H 4520.27 5114.03 7794.27 20\nH 4451.31 3109.54 7794.27 26').atoms.length, 2);
  // PDB-style names (CB, HB) are still read
  assert.deepEqual(one('CB 0.0 0.0 0.0\nHB 0.0 0.0 1.09').atoms.map(a => a.sym), ['C', 'H']);
  // "SI32" between the rows of one structure is a page number
  const lines = rows(ETHANE).split('\n');
  same(one(['Ethane', ...lines.slice(0, 4), 'SI32', ...lines.slice(4)].join('\n')), ETHANE);
});

test('SI files saved by the owner: running foot at the end, a compound number over the name, lone signs, spreadsheet cells', () => {
  const L = rows(ETHANE).split('\n'), head = 'Downloaded from example.org on 1 January 2026';
  // a running foot on every page, the last one at the end of the text without a page number after it
  const pages = ['Ethane', ...L.slice(0, 4), head, 'S2', ...L.slice(4), head, 'S3', 'References', head].join('\n');
  same(one(pages), ETHANE);
  // the same, also when one page number of five is torn in the copy ("S ⏎ 4")
  const torn = ['Intro', head, 'S', '4', 'Text', head, 'S5', 'Ethane', ...L.slice(0, 3), head, 'S6', ...L.slice(3, 6), head, 'S7', ...L.slice(6), head, 'S8', 'End'].join('\n');
  assert.deepEqual(parseCoordinates(torn).structures.filter(s => s.atoms.length > 2).map(s => s.atoms.length), [8]);
  // many repeated lines are checked in reasonable time
  const t0 = cpuMs(); parseCoordinates('Supporting information\n\n'.repeat(20000) + rows(WATER)); assert.ok(cpuMs() - t0 < 3000, `${cpuMs() - t0} ms`);
  // a publisher's download line that appears once (a copy of one page break; the comma of the date is read as a space), with or without the page number after it
  for (const stamp of ['Downloaded from pubs. acs. org/ joceah/ article-supplement/ 1234567/ pdf/ jo5c00000_si_001/ by A. Researcher on 13 December 2026',
    'Downloaded via EXAMPLE UNIV on December 13, 2026 at 01:23:45 (UTC).', 'Published on 01 May 2026. Downloaded by Example University on 5/13/2026 9:00:00 AM.'])
    for (const page of [['S40'], []]) same(one(['TS1', ...L.slice(0, 4), stamp, ...page, ...L.slice(4)].join('\n')), ETHANE);
  // two structures on either side of it are not joined when the rows below are not bonded to those above
  assert.deepEqual(parseCoordinates([rows(WATER), 'Downloaded from example.org by A. Researcher on 13 December 2026', 'S41', rows(WATER)].join('\n')).structures.map(s => s.atoms.length), [3, 3]);
  // empty lines inside a structure: the rows after them are joined when they are bonded to the rows above and one side
  // is not a whole molecule by itself; whole molecules after each other stay apart
  const W3 = rows(WATER).split('\n'), far = W3.map(l => l.replace(/^(\S+) (\S+)/, (m, e, x) => `${e} ${(+x + 10).toFixed(4)}`));
  for (const t of [[...L.slice(0, 4), '', ...L.slice(4)], [...L.slice(0, 4), '', '', ...L.slice(4)], [L[0], L[1], '', L[2], L[3], L[4], '', L[5], '', '', L[6], L[7]],
    [L[0], '', ...L.slice(1)], [...L.slice(0, 7), '', L[7]]]) {
    const p = one(t.join('\n')); same(p, ETHANE); assert.ok(p.result.fixes.some(f => f.kind === 'blankJoined'));
  }
  same(one([W3[0], '', W3[1], '', W3[2]].join('\n')), WATER);
  for (const t of [[...W3, '', ...W3], [...L, '', ...far], ['A', ...W3, '', 'B', ...W3]])
    assert.deepEqual(parseCoordinates(t.join('\n')).structures.map(s => s.atoms.length), [t.length > 10 ? 8 : 3, 3]);
  // a figure and a page break inside a structure (many lines of labels and a caption): the rows after it are joined
  // when they have no heading of their own and are a piece of the same molecule
  const fig = ['AcO', 'OAc', 'TS1Ac_DCM', '(4.6)', 'Friedel-Crafts reaction', 'ωB97X-D/6-311++G** (SMD, DCM)', 'S9'];
  const ethaneFig = one(['ethane.log', 'Charge = 0, Spin = 1', ...L.slice(0, 3), ...fig, ...L.slice(3)].join('\n'));
  same(ethaneFig, ETHANE); assert.equal(ethaneFig.name, 'ethane.log'); assert.ok(ethaneFig.result.fixes.some(f => f.kind === 'figureJoined'));
  // whole molecules on either side of a figure, the rows after a charge and multiplicity line, and a piece that is far
  // from the rows above stay apart
  for (const t of [[...W3, ...fig, ...W3], [...L.slice(0, 3), ...fig, 'Charge = 0, Spin = 1', ...L.slice(3)], [...L.slice(0, 3), ...fig, ...L.slice(3).map(l => l.replace(/^(\S+)\s+(\S+)/, (m, e, x) => `${e} ${(+x + 10).toFixed(4)}`))]])
    assert.equal(parseCoordinates(t.join('\n')).structures.length, 2, t.join(' / '));
  // a heading above a method caption, a name on the caption line and a file name keep the second structure and its
  // charge and multiplicity
  for (const h of [['TS2 (charge 1, mult 2)', 'B3LYP/6-31G(d)'], ['TS2 B3LYP/6-31G(d)'], ['TS2.log', 'B3LYP/6-31G(d)']]) {
    const r = parseCoordinates(['TS1', ...L.slice(0, 3), ...h, ...L.slice(3)].join('\n'));
    assert.equal(r.structures.length, 2, h.join(' / ')); assert.match(r.structures[1].name, /^TS2/, h.join(' / '));
    if (h.length === 2 && /charge/.test(h[0])) { assert.equal(r.structures[1].charge, 1); assert.equal(r.structures[1].mult, 2); }
  }
  // a number broken by a line break in a row short of coordinates is put back when every other coordinate has the
  // same number of decimals; a whole row is not changed (the line after it may be a page number) and the line after
  // it is listed as skipped
  const [e0, x0, y0, z0] = L[0].trim().split(/\s+/);
  const split0 = one([`${e0} ${x0} ${y0.slice(0, -2)}`, `${y0.slice(-2)} ${z0}`, ...L.slice(1)].join('\n'));
  same(split0, ETHANE); assert.ok(split0.result.fixes.some(f => f.kind === 'numberJoined'));
  // also in the last row, where only the rows above show the number of decimals
  const [e7, x7, y7, z7] = L[7].trim().split(/\s+/);
  const split7 = one([...L.slice(0, 7), `${e7} ${x7} ${y7.slice(0, -2)}`, `${y7.slice(-2)} ${z7}`].join('\n'));
  same(split7, ETHANE); assert.ok(split7.result.fixes.some(f => f.kind === 'numberJoined'));
  for (const cut of [2, 3]) {
    const row = L[0], end = row.length - cut, t = [row.slice(0, end), row.slice(end), ...L.slice(1)];
    const p = parseCoordinates(t.join('\n'));
    assert.deepEqual([p.structures.map(s => s.atoms.length), p.fixes.filter(f => f.kind === 'numberJoined').length, p.fixes.some(f => f.kind === 'skippedInside' && f.line === 2)], [[8], 0, true], t[0]);
  }
  assert.deepEqual(parseCoordinates([L[0].slice(0, -4), L[0].slice(-4), ...L.slice(1)].join('\n')).unread.map(u => [u.line, u.reason]), [[1, 'splitNumber']]);
  const pageAfter = 'C 0.0000 0.0000 0.765\n2\nC 0.0000 0.0000 -0.7650\nH 0.0000 1.0200 1.1600\nH 0.0000 -1.0200 1.1600\nH 1.0200 0.0000 -1.1600\nH -1.0200 0.0000 -1.1600';
  assert.equal(parseCoordinates(pageAfter).structures[0].atoms[0].zc, 0.765);
  // a page number after a whole row is not taken, also when the zeros at the end are left out in the table
  same(one([...L.slice(0, 4), '40', ...L.slice(4)].join('\n')), ETHANE);
  same(one([...L.slice(0, 4), '40', ...L.slice(4)].map(l => l.replace(/0+(?=\s|$)/g, m => m.length > 1 ? '0' : m)).join('\n')), ETHANE);
  // the count line of the next XYZ block (with or without a comment line) is not taken as the rest of a short number
  for (const title of ['water2', '']) {
    const xyz = `3\nwater\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.469\n3\n${title}\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692`;
    assert.deepEqual(parseCoordinates(xyz).structures.map(s => [s.atoms.length, s.atoms[2].zc]), [[3, -0.469], [3, -0.4692]]);
  }
  // a row ending in "0." before a line of digits, with no other evidence, is listed as unreadable, not read as 0
  const u = parseCoordinates('C 0.00 0.00 0.\n7650\nC 0.00 0.00 -0.77\nH 1.02 0.00 1.16');
  assert.deepEqual(u.unread.map(x => [x.line, x.reason]), [[1, 'splitNumber']]);
  // XYZ blocks written with "0." stay as they are
  const fortran = '3\nwater\nO 0. 0. 0.1173\nH 0. 0.7572 -0.4692\nH 0. -0.7572 0.\n3\nwater2\nO 0. 0. 0.1173\nH 0. 0.7572 -0.4692\nH 0. -0.7572 -0.4692';
  assert.deepEqual(parseCoordinates(fortran).structures.map(s => s.atoms.length), [3, 3]);
  // a lone number over the name ("1 ⏎ IM1", the label "1IM1") is not the number of atoms: the table goes on over a page number
  same(one(['1', 'IM1', ...L.slice(0, 5), '4', ...L.slice(5)].join('\n')), ETHANE);
  // a minus sign alone on its line, between the numbers of a split row ("N -1.6 ⏎ -3.3 ⏎ - ⏎ 0.07")
  const split = ['Water', 'O', '0.0000', '0.0000', '0.1173', 'H 0.0000', '0.7572', '-', '0.4692', 'H 0.0000 -0.7572 -0.4692'].join('\n');
  same(one(split), WATER);
  // cells copied from a spreadsheet: atomic numbers with "0" for 0.000000, decimal commas, x y z before the element
  const cells = f => WATER.map(f).join('\n');
  same(one(cells(([s, x, y, z]) => [s === 'O' ? 8 : 1, x, y, z].join('\t'))), WATER);
  same(one(cells(([s, x, y, z]) => [s, x, y, z].map(String).join('\t').replace(/\./g, ','))), WATER);
  same(one(cells(([s, x, y, z]) => [x, y, z, s].join('\t'))), WATER);
  same(one('No.\tAN\tX\tY\tZ\n' + WATER.map(([s, x, y, z], i) => [i + 1, s === 'O' ? 8 : 1, x, y, z].join('\t')).join('\n')), WATER);
  // other rows with tabs are left as they are: a Z-matrix row is not read as a Cartesian atom, a MOPAC row keeps its flags
  assert.equal(cleanLine('H\t1\t1.09\t2\t109.5').text, 'H 1 1.09 2 109.5');
  assert.equal(parseCoordinates('O\nH\t1\t0.96\nH\t1\t0.96\t2\t104.5').structures.length, 0);
  same(one(WATER.map(([s, x, y, z]) => [s, x.toFixed(4), 1, y.toFixed(4), 1, z.toFixed(4), 1].join('\t')).join('\n')), WATER);
});

test('superposition: a turned and moved copy gives RMSD 0, the mirror image does not, other elements are not superposed', () => {
  const read = text => parseCoordinates(text).structures[0];
  const a = read('C 0.0 0.0 0.0\nC 1.53 0.0 0.0\nO 2.05 1.35 0.0\nC -0.52 -0.72 1.25\nH 2.9 1.4 0.4');
  // turned 120 degrees about (1, 1, 1) (x -> y -> z -> x) and moved
  const b = { atoms: a.atoms.map(p => ({ ...p, x: p.zc + 3, y: p.x - 1, zc: p.y + 2 })) };
  const fit = superpose(a, b);
  assert.equal(fit.count, 4); assert.ok(fit.rmsd < 1e-6);
  fit.atoms.forEach((p, i) => assert.ok(distance(p, a.atoms[i]) < 1e-6));
  const m = superpose(a, mirrorImage(b));
  assert.ok(m.rmsd > 0.1, `the mirror image is not turned onto the structure (${m.rmsd})`);
  // one atom of four moved by 0.4 A: the RMSD without a turn is 0.4 / 2; the best fit gives less, but not 0
  const c = { atoms: a.atoms.map((p, i) => (i === 2 ? { ...p, zc: p.zc + 0.4 } : p)) };
  const r = superpose(a, c).rmsd; assert.ok(r > 0.05 && r < 0.2, String(r));
  assert.equal(superpose(a, { atoms: a.atoms.slice(0, 4) }), null);
  assert.equal(superpose(a, { atoms: a.atoms.map((p, i) => (i === 2 ? { ...p, sym: 'N', z: 7 } : p)) }), null);
  // only hydrogens: all the atoms are used
  const h = read('H 0 0 0\nH 0.74 0 0'), hf = superpose(h, { atoms: h.atoms.map(p => ({ ...p, y: p.y + 1 })) });
  assert.equal(hf.count, 2); assert.equal(hf.hydrogens, true);
});

test('structures of published papers: each one listed in app.js is a file of this site and is read without changes', async () => {
  const app = fs.readFileSync(path.join(root, 'coord3d/app.js'), 'utf8');
  const listed = [...app.matchAll(/'([a-z0-9-]+)': \{ doi: '(10\.[0-9]+\/[^']+)', source: '[^']+', load: \(\) => import\('\.\/structures\/([a-z0-9-]+)\.js\?v=[0-9-]+'\) \}/g)];
  assert.ok(listed.length >= 1);
  assert.deepEqual(listed.map(m => m[3] + '.js').sort(), fs.readdirSync(path.join(root, 'coord3d/structures')).sort());
  for (const [, key, doi, file] of listed) {
    assert.equal(key, file);
    // the DOI linked in the note is the paper named in the provenance comment of the file
    assert.ok(fs.readFileSync(path.join(root, `coord3d/structures/${file}.js`), 'utf8').split('\n')[0].includes(`doi:${doi}`), file);
    const { default: text } = await load(`coord3d/structures/${file}.js`);
    const r = parseCoordinates(text);
    assert.ok(r.structures.length >= 1); assert.equal(r.fixes.length, 0); assert.equal(r.unread.length, 0);
    for (const st of r.structures) { const a = analyze(st); assert.equal(a.close.length, 0); assert.equal(a.isolated.length, 0); }
  }
  const { default: trimer } = await load('coord3d/structures/epicatechin-trimer.js');
  assert.equal(formulaText(parseCoordinates(trimer).structures[0].atoms), 'C45H36O18');
  // mallotusinin: the 1C4 and 3S1 conformers, the same atoms in the same order (superposed in the comparison)
  const { default: mal } = await load('coord3d/structures/mallotusinin.js');
  const [c1, c2] = parseCoordinates(mal).structures;
  assert.equal(formulaText(c1.atoms), 'C41H26O25'); assert.ok(superpose(c1, c2).rmsd > 0.5);
});

test('a table of two structures side by side copied column by column (left column, then right, on each page)', () => {
  // chlorobenzene (left column) and fluorobenzene (right column) with the same ring: read together they overlap
  const ring = k => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)], f = v => v.toFixed(6);
  const make = (x, d) => [...[0, 1, 2, 3, 4, 5].map(k => ['C', 1.39 * ring(k)[0], 1.39 * ring(k)[1], 0]),
    [x, (1.39 + d) * ring(0)[0], (1.39 + d) * ring(0)[1], 0], ...[1, 2, 3, 4, 5].map(k => ['H', 2.47 * ring(k)[0], 2.47 * ring(k)[1], 0])];
  const left = make('Cl', 1.74), right = make('F', 1.35), row = ([e, x, y, z]) => `${e} ${f(x)} ${f(y)} ${f(z)}`;
  const round = a => a.map(([e, x, y, z]) => [e, +f(x), +f(y), +f(z)]);
  // two pages: 7 rows of each column on the first page, the rest on the second page after a running head
  const text = ['Conformer 1', 'MP2/cc-pVDZ', '1 2', ...left.slice(0, 7).map(row), ...right.slice(0, 7).map(row), 'Supplementary Information for a journal',
    ...left.slice(7).map(row), ...right.slice(7).map(row)].join('\n');
  const r = parseCoordinates(text);
  assert.equal(r.structures.length, 2);
  same(r.structures[0], round(left), 1e-6); same(r.structures[1], round(right), 1e-6);
  // "1 2" above the table heads the columns; it is not a charge and multiplicity
  assert.deepEqual(r.structures.map(s => [s.charge, s.mult]), [[null, null], [null, null]]);
  assert.deepEqual(r.fixes.filter(x => x.kind === 'columnCopy').map(x => x.text), ['4–28']);
  // the same with no line between the pages
  const plain = parseCoordinates([...left.slice(0, 7), ...right.slice(0, 7), ...left.slice(7), ...right.slice(7)].map(row).join('\n'));
  assert.equal(plain.structures.length, 2); same(plain.structures[0], round(left), 1e-6); same(plain.structures[1], round(right), 1e-6);
  // one page
  const page = parseCoordinates([...left, ...right].map(row).join('\n'));
  assert.equal(page.structures.length, 2); same(page.structures[0], round(left), 1e-6);
  // a structure with two overlapping molecules that do not split into two connected molecules stays as it was
  const broken = parseCoordinates([...left.slice(0, 7), ...right.slice(0, 3)].map(row).join('\n'));
  assert.equal(broken.structures.length, 1); assert.equal(broken.structures[0].atoms.length, 10);
});

test('thermochemistry lines of Gaussian above the atoms are not taken as the name', () => {
  const s = one('Thermal correction to Enthalpy= 0.346960\nSum of electronic and thermal Enthalpies= -1636.524903\nSum of electronic and thermal Free Energies= -1636.607812\nE= -1636.8718634 a.u., number of negative frequencies = 0\n0 1\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n');
  assert.equal(s.name, ''); assert.deepEqual([s.charge, s.mult], [0, 1]);
});

test('a running head that appears once and a page number between the rows of one molecule are skipped', () => {
  // ethanol cut after the heavy atoms by "Author et al. / Journal" and the page number 13
  const text = 'Structure no.: 1\nC -0.0076 0.5527 0.0000\nC -1.2440 -0.3196 0.0000\nO 1.1497 -0.2817 0.0000\nAuthor et al. / Some Journal\n13\nH -0.0485 1.2056 0.8823\nH -0.0485 1.2056 -0.8823\nH -1.2667 -0.9612 0.8855\nH -1.2667 -0.9612 -0.8855\nH -2.1474 0.2953 0.0000\nH 1.9290 0.2851 0.0000\n';
  const s = one(text);
  assert.equal(s.atoms.length, 9); assert.equal(s.name, 'Structure no.: 1');
  assert.deepEqual(s.result.fixes.filter(x => x.kind === 'skippedInside').map(x => x.text), ['Author et al. / Some Journal', '13']);
  // two whole molecules with a title and a number between them stay apart
  const two = parseCoordinates('O 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\nMethane\n5\nC 0 0 0\nH 0.629 0.629 0.629\nH -0.629 -0.629 0.629\nH -0.629 0.629 -0.629\nH 0.629 -0.629 -0.629\n');
  assert.equal(two.structures.length, 2);
});

test('atoms run on in one line after a heading, over several lines with page labels, are read in the order of the text', () => {
  // propane: ten atoms after "Optimized geometry coordinates:", a page label, then the last atom on its own line
  const at = ['C 0.0000 0.5863 0.0000', 'C -1.2681 -0.2626 0.0000', 'C 1.2681 -0.2626 0.0000', 'H 0.0000 1.2449 0.8760', 'H 0.0000 1.2449 -0.8760',
    'H -2.1648 0.3605 0.0000', 'H -1.3010 -0.9087 0.8814', 'H -1.3010 -0.9087 -0.8814', 'H 2.1648 0.3605 0.0000', 'H 1.3010 -0.9087 0.8814', 'H 1.3010 -0.9087 -0.8814'];
  const text = `Optimized geometry coordinates: ${at.slice(0, 10).join(' ')}\nS49\n${at[10]}\n`;
  const r = parseCoordinates(text);
  assert.equal(r.structures.length, 1);
  assert.equal(r.structures[0].atoms.map(a => a.sym).join(''), 'CCCHHHHHHHH');
  assert.deepEqual(r.structures[0].atoms.map(a => a.x), at.map(t => +t.split(' ')[1]));
  assert.ok(r.fixes.some(x => x.kind === 'runOn' && x.line === 1));
  assert.ok(!r.notices.some(n => n.kind === 'sideBySide'));
  // six atoms on a line followed by a longer line, across a page label, are run on as well
  const r2 = parseCoordinates(`${at.slice(0, 4).join(' ')} ${at.slice(4, 6).join(' ')}\nS50\n${at.slice(6).join(' ')} ${at.slice(0, 3).map(t => t.replace(/0\.0000$/, '9.0000')).join(' ')}\n`);
  assert.ok(r2.fixes.some(x => x.kind === 'runOn'));
  // a heading with a single atom after it stays a title line
  assert.ok(!parseCoordinates('Energy: H 1.0 2.0 3.0\n').fixes.some(x => x.kind === 'headingCut'));
});

test('column headings copied one per line between the title and the atoms are not taken as the name', () => {
  const rows = ['C 0.0000 0.0000 0.0000', 'O 0.0000 0.0000 1.2050', 'H 0.0000 0.9430 -0.5870', 'H 0.0000 -0.9430 -0.5870'];
  const text = ['Table S3. Cartesian coordinates of formaldehyde', 'Symbol', 'X', 'Y', 'Z', ...rows.flatMap(r => r.split(' '))].join('\n');
  const r = parseCoordinates(text);
  assert.equal(r.structures.length, 1); assert.equal(r.structures[0].atoms.length, 4);
  assert.equal(r.structures[0].name, 'Table S3. Cartesian coordinates of formaldehyde');
  assert.equal(parseCoordinates(`Atom X Y Z\n${rows.join('\n')}\n`).structures[0].name, '');
});

test('a column heading line led by Number is not taken as the name', () => {
  const rows = ['1 C 0.0000 0.0000 0.0000', '2 O 0.0000 0.0000 1.2050', '3 H 0.0000 0.9430 -0.5870', '4 H 0.0000 -0.9430 -0.5870'];
  const r = parseCoordinates(['Table S6 XYZ coordinate of formaldehyde.', 'Number Symbol X Y Z', ...rows].join('\n'));
  assert.equal(r.structures.length, 1); assert.equal(r.structures[0].atoms.length, 4);
  assert.equal(r.structures[0].name, 'Table S6 XYZ coordinate of formaldehyde.');
  assert.equal(parseCoordinates(`Number Symbol X Y Z\n${rows.join('\n')}\n`).structures[0].name, '');
});

test('a Gaussian orientation table copied one value per line, row by row, is rebuilt into atom rows', () => {
  // water: center number, atomic number, atomic type, X, Y, Z; the column headings one per line
  const rows = [[1, 8, 0, '0.000000', '0.000000', '0.117300'], [2, 1, 0, '0.000000', '0.757200', '-0.469200'], [3, 1, 0, '0.000000', '-0.757200', '-0.469200']];
  const head = ['Table S8. M06-2X/6-31G(d,p) Cartesian coordinates and electronic energy (E, au) of water', 'HF=-76.4089', '-'.repeat(40), 'Center', 'Atomic', 'Atomic', 'Coordinates (Angstroms)', 'Number', 'Number', 'Type', 'X', 'Y', 'Z', '-'.repeat(40)];
  const r = parseCoordinates([...head, ...rows.flat()].join('\n') + '\n');
  assert.equal(r.structures.length, 1);
  const s = r.structures[0];
  assert.equal(s.atoms.map(a => a.sym).join(''), 'OHH');
  assert.deepEqual(s.atoms.map(a => a.y), [0, 0.7572, -0.7572]);
  assert.equal(s.name, head[0]);
  assert.ok(r.fixes.some(x => x.kind === 'valueLines' || x.kind === 'gaussianRows'));
  // without the atomic type column (older Gaussian)
  const five = parseCoordinates(rows.map(x => [x[0], x[1], x[3], x[4], x[5]]).flat().join('\n') + '\n');
  assert.equal(five.structures[0].atoms.map(a => a.sym).join(''), 'OHH');
  // numbers that do not count up from 1 are not taken as such a table
  assert.ok(!parseCoordinates(['1', '8', '0', '0.1', '0.2', '0.3', '3', '1', '0', '0.4', '0.5', '0.6'].join('\n')).fixes.some(x => x.kind === 'valueLines'));
});

test('a table copied one cell per line, row by row, with one or several structures side by side', () => {
  // "Conformer 1 ⏎ ... ⏎ Row ⏎ Symbol ⏎ X ⏎ Y ⏎ Z ⏎ X ⏎ Y ⏎ Z ⏎ 1 ⏎ C ⏎ x ⏎ y ⏎ z ⏎ x ⏎ y ⏎ z ⏎ 2 ⏎ ...", with a publisher's
  // line run on after the last value of a row and a page number before the next row
  const moved = c => ETHANE.map(([e, x, y, z]) => [e, x + 10 * c, y, z]);
  const cells = w => {
    const out = [];
    for (let c = 0; c < w; c++) out.push(`Conformer ${c + 9}`);
    out.push('Row', 'Symbol'); for (let c = 0; c < w; c++) out.push('X', 'Y', 'Z');
    ETHANE.forEach((a, r) => {
      out.push(String(r + 1), a[0]);
      for (let c = 0; c < w; c++) out.push(...moved(c)[r].slice(1).map(v => v.toFixed(6)));
      if (r === 4) { out[out.length - 1] += ' Downloaded from pubs. acs. org/ doi/ suppl/ by guest on 14 December 2026'; out.push('91'); }
    });
    return out.join('\n');
  };
  for (const w of [1, 2, 4]) {
    const r = parseCoordinates(cells(w));
    assert.equal(r.structures.length, w, `width ${w}`);
    r.structures.forEach((s, c) => {
      assert.equal(s.name, `Conformer ${c + 9}`);
      assert.deepEqual(s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), moved(c));
    });
    assert.equal(r.unread.length, 0);
    assert.ok(r.fixes.some(x => x.kind === 'valueLines'));
  }
  // without the names of the structures, the columns are still separate structures
  const noNames = parseCoordinates(cells(2).split('\n').slice(2).join('\n'));
  assert.equal(noNames.structures.length, 2); assert.deepEqual(noNames.structures.map(s => s.atoms.length), [8, 8]);
  // a page number between rows 1 and 2, before the number of structures is known
  for (const w of [1, 2]) {
    const pg = cells(w).split('\n'); pg.splice(pg.indexOf('2'), 0, '57');
    assert.deepEqual(parseCoordinates(pg.join('\n')).structures.map(s => s.atoms.length), Array(w).fill(8), `page number, width ${w}`);
  }
  // a long table of two structures without names is read in a short time (each cell is looked at a bounded number of times)
  const many = ['Row', 'Symbol', 'X', 'Y', 'Z', 'X', 'Y', 'Z'];
  for (let r = 0; r < 20000; r++) many.push(String(r + 1), 'C', ...[r * 1.5, 0, 0, r * 1.5, 0, 10].map(v => v.toFixed(4)));
  const t0 = cpuMs(), big = parseCoordinates(many.join('\n'));
  assert.deepEqual(big.structures.map(s => s.atoms.length), [20000, 20000]);
  assert.ok(cpuMs() - t0 < 20000, `took ${cpuMs() - t0} ms`);
  // row numbers that do not count up, or a coordinate missing in a row, are not read as such a table
  const bad = cells(2).split('\n'); bad[bad.indexOf('2')] = '3';
  assert.ok(!parseCoordinates(bad.join('\n')).fixes.some(x => x.kind === 'valueLines'));
  const short = cells(1).split('\n'); short.splice(short.indexOf('2') - 1, 1);
  assert.ok(!parseCoordinates(short.join('\n')).fixes.some(x => x.kind === 'valueLines'));
});

test('a page number with a space between its digits ("-S1 5-") inside a structure', () => {
  const L = rows(ETHANE).split('\n');
  const r = parseCoordinates(['EQ5', ...L.slice(0, 4), '-S1 5-', ...L.slice(4)].join('\n'));
  assert.equal(r.structures.length, 1); assert.equal(r.structures[0].name, 'EQ5'); assert.equal(r.structures[0].atoms.length, 8);
});

test('structures copied into one line without line breaks, with names and page numbers between the atoms', () => {
  const run = (name, atoms) => `${name} ${atoms.map(([e, x, y, z]) => `${e}    ${x.toFixed(6)}  ${y.toFixed(6)}  ${z.toFixed(6)}`).join(' ')}`;
  const moved = ETHANE.map(([e, x, y, z]) => [e, x + 5, y, z]);
  const line = `${run('CPb-Li', [...ETHANE, ...moved.slice(0, 3)])} S11 ${moved.slice(3).map(([e, x, y, z]) => `${e} ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`).join(' ')} `
    + `4-2. Direct Oxidative Addition ${run('CP1-Zn', ETHANE)}`;
  const r = parseCoordinates(line);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['CPb-Li', 16], ['CP1-Zn', 8]]);
  assert.deepEqual(r.structures[1].atoms.map(a => [a.sym, a.x, a.y, a.zc]), ETHANE);
  assert.ok(r.structures.every(s => s.atoms.every(a => a.line === 1)));
  assert.equal(r.unread.length, 0); assert.ok(r.fixes.some(x => x.kind === 'runOn' && x.line === 1));
  // a sentence with fewer atoms in it is left as it is
  assert.equal(parseCoordinates(`See ${run('', ETHANE.slice(0, 3))} for details`).structures.length, 0);
});

test('a run-on line and the shorter lines after it keep the text order; split columns stay split', () => {
  const g = k => `C ${(1.4 * k).toFixed(4)} 0.0000 0.0000`, seq = (a, b) => Array.from({ length: b - a }, (_, n) => g(a + n)).join(' ');
  const xs = Array.from({ length: 18 }, (_, k) => +(1.4 * k).toFixed(4));
  for (const head of ['', 'Name ']) {
    const r = parseCoordinates([head + seq(0, 10), 'S49', seq(10, 14), seq(14, 18)].join('\n'));
    assert.equal(r.structures.length, 1); assert.deepEqual(r.structures[0].atoms.map(a => a.x), xs);
  }
  // ten waters side by side in three rows: one structure per column when asked
  const col = f => Array.from({ length: 10 }, (_, k) => f(k)).join('  ');
  const table = [k => `O ${(3 * k).toFixed(4)} 0.0000 0.0000`, k => `H ${(3 * k + 0.96).toFixed(4)} 0.0000 0.0000`, k => `H ${(3 * k - 0.24).toFixed(4)} 0.9300 0.0000`].map(col).join('\n');
  assert.deepEqual(parseCoordinates(table, { columns: 'split' }).structures.map(s => s.atoms.length), Array(10).fill(3));
});

test('a large ionic lattice (46656 K and Cl, 136080 contacts) is analyzed without exceeding the argument limit', () => {
  const atoms = [], n = 36;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) {
    const cl = (a + b + c) % 2; atoms.push({ z: cl ? 17 : 19, sym: cl ? 'Cl' : 'K', x: 2.8 * a, y: 2.8 * b, zc: 2.8 * c });
  }
  assert.equal(findBonds(atoms).contacts.length, 136080);
});

test('a one-line copy with integer coordinates ("0") keeps those atoms', () => {
  const line = 'Name ' + Array.from({ length: 12 }, (_, k) => `C ${(1.4 * k).toFixed(4)} ${k < 2 ? '0' : '0.0000'} 0.0000`).join(' ');
  const r = parseCoordinates(line);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Name', 12]]);
  // other integers are text (a table of shifts after the coordinates: "C 3 79.29 0.13")
  const more = parseCoordinates(line + ' Table S2 13C NMR C 3 79.29 0.13 C 4 74.63 0.13');
  assert.deepEqual(more.structures.map(s => [s.name, s.atoms.length]), [['Name', 12]]);
});

test('a decimal of a Gaussian table row split by a space is joined', () => {
  const g = ETHANE.map(([e, x, y, z], k) => `${k + 1} ${e === 'C' ? 6 : 1} 0 ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
  const split = [...g]; split[2] = split[2].replace(/(\.\d{3})(\d{3}) /, '$1 $2 '); split[5] = split[5].replace(/(\.\d{5})(\d) /, '$1 $2 ');
  const r = parseCoordinates(['TS', ...split].join('\n'));
  assert.equal(r.structures.length, 1); assert.deepEqual(r.structures[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), ETHANE);
  assert.ok(r.fixes.some(x => x.kind === 'numberJoined' && x.line === 4));
  // parts that do not make up the decimals of the other coordinates are not joined
  const odd = [...g]; odd[2] = odd[2].replace(/(\.\d{3})\d{3} /, '$1 12 ');
  assert.ok(!parseCoordinates(['TS', ...odd].join('\n')).fixes.some(x => x.kind === 'numberJoined'));
});

test('a minus sign copied twice ("--1.572863") is one minus sign', () => {
  const g = ETHANE.map(([e, x, y, z]) => `${e === 'C' ? 6 : 1} ${[x, y, z].map(v => v.toFixed(9).replace('-', '--')).join(' ')}`);
  const r = parseCoordinates(['1aaa (gas)', ...g, 'G0 = --571.78662 hartrees, E (DLPNO--CCSD(T)/CBS) = -571.1235933 hartrees'].join('\n'));
  assert.equal(r.structures.length, 1); assert.equal(r.structures[0].name, '1aaa (gas)');
  assert.deepEqual(r.structures[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), ETHANE);
  assert.ok(r.fixes.some(x => x.kind === 'minusDoubled'));
});

test('minus signs lost in copying: no negative coordinate and atoms on top of each other', () => {
  const st = atoms => ({ atoms: atoms.map(([sym, x, y, zc]) => ({ sym, z: sym === 'C' ? 6 : 1, x, y, zc })) });
  assert.equal(analyze(st(ETHANE.map(([e, ...v]) => [e, ...v.map(Math.abs)]))).signsLost, true);
  assert.equal(analyze(st(ETHANE)).signsLost, false);
  // all coordinates positive (moved away from the origin) with no atoms on top of each other
  assert.equal(analyze(st(ETHANE.map(([e, x, y, z]) => [e, x + 5, y + 5, z + 5]))).signsLost, false);
});

test('a decimal left from a row cut off at the top of a copy is not the name', () => {
  const r = parseCoordinates(['2.578231', ...rows(ETHANE).split('\n')].join('\n'));
  assert.equal(r.structures.length, 1); assert.equal(r.structures[0].name, ''); assert.equal(r.structures[0].atoms.length, 8);
  assert.equal(parseCoordinates(['TS-2.5', ...rows(ETHANE).split('\n')].join('\n')).structures[0].name, 'TS-2.5');
});

test('energy lines of an SCF value and a wavenumber run on into cm-1 are not the name', () => {
  const r = parseCoordinates(['4-M.log', 'SCF (wB97XD) = -1234.95240292', 'E(SCF)+ZPE(0 K)= -1233.332437', 'S71', 'H(298 K)= -1233.254072',
    'G(298 K)= -1233.452687', 'Lowest Frequency = 11.5986cm-1', ...rows(ETHANE).split('\n')].join('\n'));
  assert.equal(r.structures[0].name, '4-M.log');
});

test('a Gaussian ONIOM input: atom types and charges, freeze codes, layers and link atoms', () => {
  const text = ['%chk=ts.chk', '#p opt oniom(b3lyp/6-31g(d):amber=hardfirst) geom=connectivity', '', 'ethane ONIOM', '', '0 1 0 1 0 1',
    ...ETHANE.map(([e, x, y, z], k) => `${e}-${e === 'C' ? 'CT' : 'HC'}-${e === 'C' ? '-0.0180' : '0.0060'} ${k < 2 ? 0 : -1} ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)} ${k < 2 ? 'H' : 'L'}${k === 2 ? ' H-HC 1' : ''}`), ''].join('\n');
  const r = parseCoordinates(text);
  assert.equal(r.structures.length, 1);
  const s = r.structures[0];
  assert.equal(s.name, 'ethane ONIOM'); assert.equal(s.charge, 0); assert.equal(s.mult, 1);
  assert.deepEqual(s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), ETHANE);
  assert.equal(r.unread.length, 0);
  // a 2-layer line of charges and multiplicities gives the whole system's
  const two = parseCoordinates(['TS', '-1 2 0 1', ...text.split('\n').slice(6)].join('\n')).structures[0];
  assert.equal(two.charge, -1); assert.equal(two.mult, 2);
});

test('SI layouts found in the Drive SI files: headings run on into a row, tables of energies, labels and captions', () => {
  // the first row of a Gaussian table run on after the column headings and the dashes, or after the dashes only
  const g = ETHANE.map(([e, x, y, z], k) => `${k + 1} ${e === 'C' ? 6 : 1} 0 ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
  for (const head of [['Center Atomic Atomic Coordinates (Angstroms)', `Number Number Type X Y Z ${'-'.repeat(40)} ${g[0]}`], ['Number Number Type X Y Z', `${'-'.repeat(40)} ${g[0]}`]]) {
    const s = one(['Input orientation:', ...head, ...g.slice(1), '-'.repeat(40)].join('\n'));
    assert.deepEqual(s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), ETHANE);
  }
  // rows of tables of energies, wavenumbers, crystal data and corrections are not atoms ("TS", "HF" and "n-INT" are not
  // tennessine, hafnium and nitrogen)
  for (const t of ['INT1 -6074.36321309 0.00000000 0.00\nTS -6074.34083626 0.02237683 14.04\nn-INT -6074.38064121 -0.01742801 -10.94',
    'Int2 -6097.562953177457 0.008855646095 5.56\nTS3 -6097.505988406580 0.065820416972 41.30',
    'H-corr_B3LYP 0.145944 0.568880 0.271700 0.089143 0.026576', 'O(6) 1138.90 0.01 1050.5 0.00\nO(7) 1263.50 0.05 1248.2 0.24',
    'F(000) 5368 2656 2492', 'HF -6.85 +0.85 7.70\nHF -5.36 -0.19 5.17', 'O\n10.7\n28.2\n36.5\nS\n8\n1\n3'])
    assert.equal(parseCoordinates(t).structures.length, 0, t);
  // the label of an energy value is not a name; a charge sign carried to the next line stays with the name above it
  const named = one(['Activation of A with BH3', '+ (Table S1, entry 1)', 'B3LYP-D3/def2-SVP free energy: -3101.068799 (a.u.)',
    'M06/def2-TZVP/SMD(MeOH) single point energy: -3102.68317574 (a.u.)', rows(ETHANE)].join('\n'));
  assert.equal(named.name, 'Activation of A with BH3+ (Table S1, entry 1)');
  // a table of energies (with a page number) set inside the rows of one structure: the rows are joined
  const L = rows(ETHANE, v => v.toFixed(12)).split('\n');
  const split = parseCoordinates(['TS1a', ...L.slice(0, 3), 'geometry E', '(hartree)', 'TS1a -3377.303692 0.395394 -3378.228746 -3377.833352',
    '2a + NBnS + 2HFIP -3495.091316 0.476093 -3496.027743 -3495.551650', 'S8', ...L.slice(3)].join('\n'));
  assert.equal(split.structures.length, 1); assert.equal(split.structures[0].name, 'TS1a'); assert.equal(split.structures[0].atoms.length, 8);
});

test('contacts of a group 1 or 2 cation: with atoms that give electrons, not with another cation or silicon', () => {
  const atoms = [['Sr', 0, 0, 0], ['Sr', 3.85, 0, 0], ['N', 1.9, 1.8, 0], ['Si', 1.9, 0, 3.4], ['C', -3.2, 0, 0]].map(([sym, x, y, zc], k) => ({ sym, z: { Sr: 38, N: 7, Si: 14, C: 6 }[sym], x, y, zc, line: k + 1 }));
  const { bonds, contacts } = findBonds(atoms);
  assert.deepEqual(contacts, [[0, 2], [0, 4], [1, 2]]); assert.deepEqual(bonds, []);
});

test('a cation bound to atoms with lone pairs is not in contact with the atoms behind them', () => {
  const mk = list => list.map(([sym, x, y, zc], k) => ({ sym, z: { K: 19, Na: 11, C: 6, H: 1, O: 8, P: 15 }[sym], x, y, zc, line: k + 1 }));
  const pairs = atoms => findBonds(atoms).contacts.map(([i, j]) => atoms[i].sym + (i + 1) + '-' + atoms[j].sym + (j + 1));
  // K+ chelated by a formate: K...O 2.51 A twice, K...C 2.80 A between them
  const formate = mk([['C', 0, 0, 0], ['O', 0.57, 1.11, 0], ['O', 0.57, -1.11, 0], ['H', -1.1, 0, 0], ['K', 2.8, 0, 0]]);
  assert.deepEqual(pairs(formate), ['O2-K5', 'O3-K5']);
  // Na+ on two O of a phosphate: the P (four bonds, no lone pair) does not take the contact of an O away
  const phosphate = mk([['P', 0, 0, 0], ['O', 0.9, 1.2, 0], ['O', 0.9, -1.2, 0], ['O', -0.9, 0, 1.2], ['O', -0.9, 0, -1.2], ['Na', 2.6, 0, 0]]);
  assert.deepEqual(pairs(phosphate), ['O2-Na6', 'O3-Na6']);
  // the H of a water molecule on Na+ (Na...O 2.33 A, Na...H 2.35 A, within the limit of 2.36 A) is not in contact
  const water = mk([['O', 0, 0, 0], ['H', 0.18, 0.953, 0], ['H', -0.3, 0.92, 0], ['Na', 2.33, 0, 0]]);
  assert.deepEqual(pairs(water), ['O1-Na4']);
});

test('a cation over an aromatic ring is in contact with all atoms of the ring', () => {
  // K+ above benzene, off the axis: five C within the contact limit (3.35 A), one at 3.41 A
  const ring = (cx, zc, r = 1.39, rh = 2.48) => [0, 1, 2, 3, 4, 5].flatMap(k => {
    const t = k * Math.PI / 3;
    return [['C', cx + r * Math.cos(t), r * Math.sin(t), zc], ['H', cx + rh * Math.cos(t), rh * Math.sin(t), zc]];
  });
  const mk = list => list.map(([sym, x, y, zc], k) => ({ sym, z: { K: 19, C: 6, H: 1 }[sym], x, y, zc, line: k + 1 }));
  const ringC = atoms => findBonds(atoms).contacts.filter(([i, j]) => atoms[j].sym === 'C').length;
  assert.equal(ringC(mk([['K', 0.4, 0, 2.9], ...ring(0, 0)])), 6);
  // fewer than four of the six atoms in contact, or the others far beyond the limit: as found from the distances
  assert.equal(ringC(mk([['K', 1.2, 0, 2.9], ...ring(0, 0)])), 3);
  assert.equal(ringC(mk([['K', 0, 0, 2.9], ...ring(0, 0, 1.39).map(a => a[0] === 'C' && Math.abs(a[1] + 1.39) < 1e-9 ? ['C', -1.39, 0, -0.6] : a)])), 5);
  // an azine ring (N nearer than C): the ring is found from all contacts, so its C keep their contacts beside the N
  const azine = [0, 1, 2, 3, 4, 5].flatMap(k => {
    const t = k * Math.PI / 3, n = k % 2 === 0;
    return n ? [['N', 1.36 * Math.cos(t), 1.36 * Math.sin(t), 0]] : [['C', 1.36 * Math.cos(t), 1.36 * Math.sin(t), 0], ['H', 2.44 * Math.cos(t), 2.44 * Math.sin(t), 0]];
  });
  const az = mk([['K', 0.1, 0, 2.8], ...azine].map(([e, ...v]) => [e, ...v])).map(a => a.sym === 'N' ? { ...a, z: 7 } : a);
  assert.deepEqual(findBonds(az).contacts.map(([i, j]) => az[j].sym).sort().join(''), 'CCCNNN');
  // a ring of atoms with four bonds (cyclohexane-like) is not completed, and its C are not in contact (no pi system)
  const chex = ring(0, 0).filter(a => a[0] === 'C').flatMap(([, x, y, zc]) => [['C', x, y, zc], ['H', x * 1.5, y * 1.5, zc + 0.9], ['H', x * 1.5, y * 1.5, zc - 0.9]]);
  assert.equal(ringC(mk([['K', 0.4, 0, 2.9], ...chex])), 0);
});

test('two metals bridged by F and far apart are not bonded; a short bridged pair is, and a long pair without a bridge is drawn dashed', () => {
  const Z = { Mo: 42, Cr: 24, F: 9, Cl: 17 };
  const mk = list => list.map(([sym, x, y, zc], k) => ({ sym, z: Z[sym], x, y, zc, line: k + 1 }));
  const metals = atoms => findBonds(atoms).bonds.filter(([i, j]) => atoms[i].z > 20 && atoms[j].z > 20).length;
  const ring = (d, x, r) => { const h = Math.sqrt(r * r - d * d / 4); return mk([['Mo', -d / 2, 0, 0], ['Mo', d / 2, 0, 0], [x, 0, h, 0], [x, 0, -h, 0]]); };
  const open = ring(3.53, 'F', 2.11);
  assert.equal(metals(open), 0);
  assert.equal(findBonds(open).bonds.length, 4);
  // a Mo-Mo bond with bridging Cl (2.66 A)
  assert.equal(metals(ring(2.66, 'Cl', 2.5)), 1);
  // the long Cr-Cr bond of Cp2Cr2(CO)6 (3.28 A), with no bridge: a dashed line, as for Au...Au 3.05 A (a Cr-Cr bond of 2.9 A is solid)
  const pair = d => { const b = findBonds(mk([['Cr', 0, 0, 0], ['Cr', d, 0, 0]])); return [b.bonds.length, b.contacts.length]; };
  assert.deepEqual([pair(3.28), pair(2.9), pair(3.4)], [[0, 1], [1, 0], [0, 0]]);
});

test('a cation is not in contact with the C of an alkyl group or the H of a C-H bond, but is with a pi system and a hydride', () => {
  const Z = { Cs: 55, Li: 3, Na: 11, K: 19, Fe: 26, C: 6, H: 1, O: 8, B: 5 };
  const mk = list => list.map(([sym, x, y, zc], k) => ({ sym, z: Z[sym], x, y, zc, line: k + 1 }));
  const pairs = atoms => findBonds(atoms).contacts.map(([i, j]) => atoms[i].sym + (i + 1) + '-' + atoms[j].sym + (j + 1));
  // Cs+ on a carbonate O (3.1 A), near a methyl group: C at 3.6 A, one H at 3.0 A
  const methyl = mk([['O', 0, 0, 0], ['C', 1.25, 0, 0], ['O', 1.9, 1.08, 0], ['O', 1.9, -1.08, 0], ['Cs', -3.1, 0, 0],
    ['C', -3.1, 3.6, 0], ['H', -3.1, 2.95, 0.9], ['H', -2.2, 3.95, -0.5], ['H', -4.0, 3.95, -0.5], ['H', -3.1, 4.7, 0]]);
  assert.deepEqual(pairs(methyl), ['O1-Cs5']);
  // methyllithium: the C has three bonds (a carbanion) and stays in contact with Li+
  const meli = mk([['Li', 0, 0, 0], ['C', 2.0, 0, 0], ['H', 2.4, 1.0, 0], ['H', 2.4, -0.5, 0.87], ['H', 2.4, -0.5, -0.87]]);
  assert.deepEqual(pairs(meli), ['Li1-C2']);
  // a C of a ring bound to Fe (three bonds to nonmetals, as in ferrocene) stays in contact with K+
  const fc = mk([['C', 0, 0, 0], ['C', 1.42, 0, 0], ['C', -0.71, 1.23, 0], ['H', -0.55, -0.95, 0], ['Fe', 0.35, 0.4, 1.98], ['K', 0, 0, -2.9]]);
  assert.ok(pairs(fc).includes('C1-K6'));
  // a borohydride on Na+: the H bonded to B are in contact
  const bh4 = mk([['B', 0, 0, 0], ['H', 0.7, 0.7, 0.7], ['H', -0.7, -0.7, 0.7], ['H', -0.7, 0.7, -0.7], ['H', 0.7, -0.7, -0.7], ['Na', 2.6, 0, 0]]);
  assert.deepEqual(pairs(bh4), ['H2-Na6', 'H5-Na6']);
});

test('a name run on after the last row with a tab, and a title line of the charge and multiplicity only', () => {
  const w = ['O 0.000000 0.000000 0.117300', 'H 0.000000 0.757200 -0.469200', 'H 0.000000 -0.757200 -0.469200'];
  const text = ` water_A\nΔG = -76.400000 Hartree\n Charge = 0 Multiplicity = 1\n${w.join('\n')}\twater_B\nΔG = -76.300000 Hartree\n Charge = +1 Multiplicity = 2\n${w.join('\n')}\n`;
  const r = parseCoordinates(text);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length, s.charge, s.mult]), [['water_A', 3, 0, 1], ['water_B', 3, 1, 2]]);
  assert.equal(r.unread.length, 0);
  assert.ok(r.fixes.some(x => x.kind === 'tailCut'));
  // cells of a spreadsheet keep their last column on the row
  assert.ok(!parseCoordinates('O\t0.0\t0.0\t0.1173\tx\nH\t0.0\t0.7572\t-0.4692\tx\n').fixes.some(x => x.kind === 'tailCut'));
});

test('an XYZ block with a count of atoms is not regrouped into columns, even with repeated atoms', () => {
  const w = 'O 0.000000 0.000000 0.117300\nH 0.000000 0.757200 -0.469200\nH 0.000000 -0.757200 -0.469200';
  const r = parseCoordinates(`6\ntwo waters on top of each other\n${w}\n${w}\n`);
  assert.equal(r.structures.length, 1);
  assert.equal(r.structures[0].atoms.length, 6); assert.equal(r.structures[0].declared, 6);
  assert.ok(!r.fixes.some(x => x.kind === 'columnCopy'));
  assert.ok(analyze(r.structures[0]).close.length > 0);
});

test('a side-by-side table of six or more columns is still a table, not atoms run on in one line', () => {
  const row = a => Array(6).fill(a).join(' ');
  const text = `${row('O 0.000000 0.000000 0.117300')}\n${row('H 0.000000 0.757200 -0.469200')}\n${row('H 0.000000 -0.757200 -0.469200')}\n`;
  const r = parseCoordinates(text);
  assert.ok(r.notices.some(n => n.kind === 'sideBySide'));
  assert.ok(!r.fixes.some(x => x.kind === 'runOn'));
  assert.equal(parseCoordinates(text, { columns: 'split' }).structures.length, 6);
});

test('a side-by-side table whose right column ends early is still a table', () => {
  const w = (dx, el) => el === 'He' ? `He ${dx}.000000 0.000000 0.000000` : null;
  const cell = (k, r) => k === 5 ? (r === 0 ? `He ${k * 10}.000000 0.000000 0.000000` : null)
    : [`O ${k * 10}.000000 0.000000 0.117300`, `H ${k * 10}.000000 0.757200 -0.469200`, `H ${k * 10}.000000 -0.757200 -0.469200`][r];
  void w;
  const text = [0, 1, 2].map(r => [0, 1, 2, 3, 4, 5].map(k => cell(k, r)).filter(Boolean).join(' ')).join('\n') + '\n';
  const r = parseCoordinates(text);
  assert.ok(r.notices.some(n => n.kind === 'sideBySide'));
  assert.ok(!r.fixes.some(x => x.kind === 'runOn'));
  assert.deepEqual(r.structures.map(s => s.atoms.length), [3, 3, 3, 3, 3, 1]);
});

test('footnote letters, numbered side-by-side columns, Gaussian rows run on in a line, rows of a table of values', () => {
  // a lower-case footnote letter alone on its line is not deuterium joined to the numbers below it
  const d = parseCoordinates('Cl–H interaction (\nd\nC) (Cs)\nd\n 2.4148 2.3179 0.097\n');
  assert.equal(d.structures.length, 0);
  // atom numbers in every column: one structure in the order of the numbers, the right column of a page after its left
  // column, over a page break, and a last page with one column
  const E = ETHANE.map(([s, x, y, z]) => `${s} ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
  const text = ['Table S1. Cartesian coordinates of ethane', 'Atom x y z Atom x y z',
    `1 ${E[0]} 3 ${E[2]}`, `2 ${E[1]} 4 ${E[3]}`, 'S2', `5 ${E[4]} 7 ${E[6]}`, `6 ${E[5]}`, `8 ${E[7]}`].join('\n');
  const n = one(text);
  same(n, ETHANE); assert.match(n.name, /ethane/);
  // the same numbers in both columns are two molecules side by side
  assert.equal(parseCoordinates(`1 ${E[0]} 1 ${E[1]}\n2 ${E[2]} 2 ${E[3]}\n3 ${E[4]} 3 ${E[5]}\n`).structures.length, 1);
  // "atomic number, atomic type, x y z" run on in a line after "Standard orientation"; a heading on the line of the first
  // atom starts a new structure
  const W = WATER.map(([s, x, y, z]) => `${s === 'O' ? 8 : 1} 0 ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
  const g = parseCoordinates(['Water', 'Standard orientation', W.join(' '), 'Water again', 'Energy = -76.4 au',
    `Standard orientation ${W[0]}`, 'S3', `${W[1]} ${W[2]}`, 'Water 3', `Standard orientation ${W[0]}`, ` ${W[1]}`, ` ${W[2]}`].join('\n'));
  assert.equal(g.structures.length, 3);
  for (const s of g.structures) same(s, WATER);
  // two geometries one after the other, each first row starting with its heading, with no text between
  const W5 = WATER.map(([s, x, y, z]) => `${s === 'O' ? 8 : 1} 0 ${(x + 5).toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
  const h = parseCoordinates(`Standard orientation ${W.join(' ')}\nStandard orientation ${W5.join(' ')}\n`);
  assert.equal(h.structures.length, 2);
  same(h.structures[0], WATER);
  // numbered columns 1–3 | 4–6: one structure, or one per column when a structure per column is asked for
  const L = WATER.map(([s, x, y, z]) => `${s} ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
  const R = WATER.map(([s, x, y, z]) => `${s} ${(x + 5).toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
  const cols = L.map((l, k) => `${k + 1} ${l} ${k + 4} ${R[k]}`).join('\n');
  assert.equal(parseCoordinates(cols).structures.length, 1);
  assert.equal(parseCoordinates(cols).structures[0].atoms.length, 6);
  const sp = parseCoordinates(cols, { columns: 'split' });
  assert.equal(sp.structures.length, 2);
  same(sp.structures[0], WATER);
  // two complexes (water beside ethane, not bonded) in columns copied one after the other: split in half, named by the
  // two words of the heading
  const cx = d => [...ETHANE.map(([s, x, y, z]) => [s, x + d, y, z]), ...WATER.map(([s, x, y, z]) => [s, x + d, y + 3.2, z])]
    .map(([s, x, y, z]) => `${s} ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
  const pair = parseCoordinates(['IM3 IM4', ...cx(0), ...cx(0.05)].join('\n'));
  assert.deepEqual(pair.structures.map(s => [s.name, s.atoms.length]), [['IM3', 11], ['IM4', 11]]);
  // the same over two pages: each column's rows of the first page, a page number, then each column's other rows
  const left = cx(0), right = cx(0.05), paged = parseCoordinates(['TS7 TS8', ...left.slice(0, 5), ...right.slice(0, 5), '11', ...left.slice(5), ...right.slice(5)].join('\n'));
  assert.deepEqual(paged.structures.map(s => [s.name, s.atoms.length, s.atoms.map(a => a.sym).join('')]), [['TS7', 11, 'CCHHHHHHOHH'], ['TS8', 11, 'CCHHHHHHOHH']]);
  // an atom line between rows of the same shape labelled with no element is a row of a table of values
  const v = parseCoordinates('A -0.06 -0.06 -0.31 -0.24 -0.48\nI 0.5 0.5 0.19 -0.72 0.35\nχ -0.89 -0.89 -0.75 0.86 -0.21\n');
  assert.equal(v.structures.length, 0);
});

test('tables of other values and breaks inside a structure (drive2 set, 2026-12-20; samples made up)', () => {
  // a table of normal modes numbered from 0, and its rows going on after a page break from 27: serial numbers, not
  // atomic numbers (He, Li, … and Co, Ni, Cu, … in a row)
  const modes = ['Mode w v Ratio', ...Array.from({ length: 8 }, (_, k) => `${k} ${(100 + 50 * k).toFixed(2)} ${(95 + 50 * k).toFixed(2)} 0.9${k}00`)].join('\n');
  const m = parseCoordinates(modes);
  assert.equal(m.structures.length, 0); assert.equal(m.unread.filter(u => u.reason === 'serialNumber').length, 8);
  const later = Array.from({ length: 6 }, (_, k) => `${27 + k} ${(1400 + 20 * k).toFixed(2)} ${(1380 + 20 * k).toFixed(2)} 0.9${k}00`).join('\n');
  assert.equal(parseCoordinates(later).structures.length, 0);
  // four rows in a row from 27 and three atomic numbers out of order are still atoms
  assert.equal(parseCoordinates('6 0.000 0.000 0.000\n7 1.150 0.000 0.000\n1 -1.070 0.000 0.000\n').structures.length, 1);
  // rows of NMR shifts with one decimal and wavenumbers with mixed decimals: not atoms
  for (const t of ['C4 112.2 116.5 4.3 115.7 0.9\nC5 60.8 64.7 3.9 61.3 0.5\nC6 53.0 56.5 3.5 53.1 0.1\n', 'O(5) 858.1 0.02 863.3 0.04\nC(2) 917.2 0.39 927.0 0.01\n'])
    assert.equal(parseCoordinates(t).structures.length, 0, t);
  // coordinates with one more column, and coordinates times 10^4 with a trailing zero left out, are still read
  assert.equal(one('C 6.5 1.0 2.0 0.3\nO 7.5 1.0 2.0 0.3\n').atoms.length, 2);
  assert.equal(one('H1 6171.38 4050.8 4184.84 42\nH2 8085.07 5951.98 5264.19 44\n').atoms.length, 2);
  // a running head joined to the last coordinate with no space
  const c = cleanLine('C 3.828599 -1.572843 -1.840154Supplementary Information for Some Journal');
  assert.equal(c.text, 'C 3.828599 -1.572843 -1.840154'); assert.ok(c.fixes.has('headGlued'));
  assert.equal(cleanLine('C 1.0 2.0 3.0 Methyl group').text, 'C 1.0 2.0 3.0 Methyl group');
  const L = rows(ETHANE).split('\n');
  const glued = one(['ethane', ...L.slice(0, 4), L[4] + 'Supplementary Information for Some Journal', 'S3', ...L.slice(5)].join('\n'));
  same(glued, ETHANE); assert.ok(glued.result.fixes.some(f => f.kind === 'headGlued'));
  // a stray letter or footnote mark joined to the last coordinate: removed, and the XYZ block is read whole
  for (const mark of ['a', '*', '†']) {
    const k = cleanLine('C          1.51590       -1.77310        5.01850' + mark);
    assert.equal(k.text.trim().split(/\s+/).join(' '), 'C 1.51590 -1.77310 5.01850', mark); assert.ok(k.fixes.has('markCut'), mark);
  }
  // (not e, E, d or D, which may be an exponent cut off, nor a value with fewer than three decimals)
  for (const t of ['C 1.51590 -1.77310 5.01850e', 'C 1.51590 -1.77310 5.01850D', 'C 1.5 -1.7 5.0a']) assert.ok(!cleanLine(t).fixes.has('markCut'), t);
  const xyz = ['8', 'ethane', ...L.slice(0, 4), L[4] + 'a', ...L.slice(5)].join('\n');
  const marked = parseCoordinates(xyz);
  assert.deepEqual(marked.structures.map(x => [x.name, x.atoms.length]), [['ethane', 8]]); assert.deepEqual(marked.unread, []);
  assert.ok(marked.fixes.some(f => f.kind === 'markCut'));
  // a page number after a publisher's download line equal to the number of rows after it: a page break, as the rows are
  // bonded to the rows above
  const dl = 'Downloaded from example.org by A. Researcher on 13 December 2026';
  same(one(['ethane', ...L.slice(0, 4), dl, '4', ...L.slice(4)].join('\n')), ETHANE);
  // whole molecules on either side stay apart
  assert.deepEqual(parseCoordinates([rows(WATER), dl, '3', rows(WATER)].join('\n')).structures.map(s => s.atoms.length), [3, 3]);
  // a footnote of running text and a page number inside a structure: the rows after them are joined
  const note = ['b) The purple teapot on the third shelf was moved twice before the kettle', 'began to sing a quiet song about the long winter and the river of pancakes', 'near the old mill. The parrot then counted every spoon in the drawer and left them alone.', 'S 12'];
  const fn = one(['ethane', ...L.slice(0, 3), ...note, ...L.slice(3)].join('\n'));
  same(fn, ETHANE); assert.equal(fn.name, 'ethane'); assert.ok(fn.result.fixes.some(f => f.kind === 'figureJoined'));
  // a title of the next structure stays a title
  assert.equal(parseCoordinates([...rows(WATER).split('\n'), 'Water dimer', ...rows(WATER).split('\n')].join('\n')).structures.length, 2);
});

test('rows of a Gaussian orientation table with spaces between the digits (PDF.js with some fonts; samples made up)', () => {
  // [center, atomic number, x, y, z]
  const R = [[1, 6, 0.512345, -0.321987, -0.254321], [2, 6, 1.301234, -1.512345, 1.801234], [3, 8, -1.712345, 2.532858, -0.322285],
    [4, 1, 1.707520, -2.593573, 1.123681], [5, 1, 0.000000, 0.000000, 2.000000], [6, 1, 2.100000, 1.000000, -1.000000],
    [7, 7, -0.925868, -0.279334, 1.264851], [8, 1, 3.123456, 0.100000, 0.200000], [9, 1, -3.200000, 1.500000, 0.700000],
    [10, 1, 2.154493, -3.365970, -0.885538], [11, 6, 10.250000, 0.400000, -0.500000], [12, 1, -12.300000, 1.100000, 2.200000]];
  const f = v => v.toFixed(6), plain = ([c, z, x, y, w]) => `${c} ${z} 0 ${f(x)} ${f(y)} ${f(w)}`;
  // every character apart ("1 0 1 0 2 . 1 5 0 8 3 5 - 3 . 3 6 1 4 1 0 …"), and apart at odd places ("1 2 1 0 - 1 2 .3 0000 0 1. 10 0000 …")
  const apart = r => plain(r).replace(/\s+/g, '').split('').join(' ');
  const odd = r => plain(r).replace(/\s+/g, '').replace(/(\d)(\d)(\d)/g, '$1$2 $3').replace(/\./g, ' .');
  const head = ['Standard orientation:', '---------------------------------------------------------------------', 'Center Atomic Atomic Coordinates (Angstroms)', 'Number Number Type X Y Z', '---------------------------------------------------------------------'];
  const lines = R.map((r, k) => [0, 9, 11].includes(k) ? apart(r) : k === 6 ? odd(r) : plain(r));
  const s = one([...head, ...lines, '---------------------------------------------------------------------'].join('\n'));
  same(s, R.map(([c, z, x, y, w]) => [SYMBOLS[z], x, y, w]));
  assert.deepEqual(s.result.fixes.filter(x => x.kind === 'spacedDigits').map(x => x.line), [6, 12, 15, 17]);
  // the same rows without the table around them (no column headings, no row above) are not read
  assert.equal(parseCoordinates(apart(R[9])).structures.length, 0);
  // a row whose center number does not go on from the row above is not read
  const wrong = [...head, plain(R[0]), apart([5, 6, 1.0, 2.0, 3.0])].join('\n');
  assert.equal(one(wrong).atoms.length, 1);
  // a row that already reads as six values, with fewer decimals in one coordinate, is kept as it is
  const fewer = one([...head, '1 6 0 0.12345 12.345678 0.123456', apart([2, 1, 1.0, 0.5, 0.25])].join('\n'));
  same(fewer, [['C', 0.12345, 12.345678, 0.123456], ['H', 1, 0.5, 0.25]]);
});

test('rows of other tables read as lone atoms (drive2, epmc and real sets, 2026-12-20; samples made up)', () => {
  // a table of fractional coordinates with uncertainties: the rows of riding hydrogen atoms between them are not read
  const cryst = ['Table S1. Atomic coordinates', 'C1 0.50319(15) 0.18958(11) 0.65191(9)', 'C2 0.60827(15) 0.10233(10) 0.74721(9)', 'H2 0.5435 -0.0892 0.9312',
    'C3 0.79373(17) -0.03192(11) 0.89257(9)', 'H3A 0.7415 0.3559 0.798', 'H3B 0.7572 0.3935 0.681', 'C4 0.88460(16) 0.03797(11) 0.82420(9)'].join('\n');
  const r = parseCoordinates(cryst);
  assert.equal(r.structures.length, 0);
  assert.deepEqual(r.unread.filter(u => u.reason === 'esd').map(u => u.line), [2, 3, 4, 5, 6, 7, 8]);
  // a structure after such a table is read
  assert.equal(parseCoordinates(cryst + '\n\nWater\n' + rows(WATER)).structures.length, 1);
  // rows of an NBO table, one at a time between lines of text, and a row of angles: not structures
  const nbo = ['Occupation Number % %s %p %d', 'P-N1 1.96 P 31.32 17.93 81.65 0.38', 'N1 68.68 26.10 73.20 0.69', 'N1-N2 1.99 N1 49.49 28.63 70.76 0.57', 'N2 50.51 29.67 70.18 0.14'].join('\n');
  const rn = parseCoordinates(nbo);
  assert.equal(rn.structures.length, 0); assert.equal(rn.unread.filter(u => u.reason === 'unclear').length, 3);
  assert.equal(parseCoordinates('Table S5\nb 3.0521 2.2791 90.00 180.00 -90.00 -42.80\nnote').structures.length, 0);
  // a lone atom with an extra column under a number of atoms is still read
  assert.equal(parseCoordinates('1\nOxygen atom\nO 0.000000 0.000000 0.000000 0\n').structures.length, 1);
  // labels of descriptors with a small letter before a capital ("nN", "nO") and small "d" (a distance) are no symbols
  assert.equal(elementOf('nN'), null); assert.equal(elementOf('nO'), null); assert.equal(elementOf('d'), null);
  assert.equal(elementOf('D').isotope, 'D'); assert.equal(elementOf('CB').sym, 'C'); assert.equal(elementOf('cl').sym, 'Cl');
  assert.equal(parseCoordinates('Descriptors PC1 PC2 PC3\nnN 0.161124 0.346828 -0.313496\nnO 0.377264 -0.037512 0.064633\n').structures.length, 0);
  assert.equal(parseCoordinates('Table S3\nd 2.4387 2.4148 0.024\nnote').structures.length, 0);
  // energies in hartree after atomic numbers: not a structure
  assert.equal(parseCoordinates('Table S2. Energies\n15 -807.157374 0.241721 -806.870487\n20 -536.979277 0.156531 -536.767506\nnote').structures.length, 0);
  // coordinates of 100 A or more with six decimals in an XYZ block, and with element symbols, are read (Codex review of PR 219)
  const far = '3\nwater far away\nO 100.000000 100.000000 0.117300\nH 100.000000 100.757200 -0.469200\nH 100.000000 99.242800 -0.469200\n';
  assert.equal(one(far).atoms.length, 3);
  assert.equal(one(far.split('\n').slice(2).join('\n')).atoms.length, 3);
  assert.equal(one('3\nwater\n8 100.000000 100.000000 0.117300\n1 100.000000 100.757200 -0.469200\n1 100.000000 99.242800 -0.469200\n').atoms.length, 3);
  // one atom in GAMESS (nuclear charge) and MOPAC (optimization flags) input is read (Codex review of PR 219)
  assert.equal(one(' $DATA\nHelium\nC1\nHe 2.0 0.000000 0.000000 0.000000\n $END\n').atoms.length, 1);
  assert.equal(one('He 0.000000 1 0.000000 1 0.000000 1\n').atoms.length, 1);
});

// ---- external reviews before release 1.0.0 (2026-12-20; all samples made up) ----
const WROWS = rows(WATER);
const brief = text => { const r = parseCoordinates(text); return r.structures.map(s => ({ name: s.name, unit: s.unit, charge: s.charge, mult: s.mult, n: s.atoms.length })); };

test('review 1.0.0: units, gold and a.u., titles written out without another unit', async () => {

  const { orcaUnits } = await load('coord3d/export.js');
  // Au is gold, not a.u.
  assert.equal(brief('Water Au cluster\n' + WROWS)[0].unit, 'angstrom');
  assert.equal(brief('Coordinates in a.u.\n' + rows(inBohr(WATER)))[0].unit, 'bohr');
  assert.equal(brief('Atom X (a.u.) Y (a.u.) Z (a.u.)\n' + rows(inBohr(WATER)))[0].unit, 'bohr');
  assert.equal(brief('The coordinates are given in nm\nO 0.00000 0.00000 0.01173\nH 0.00000 0.07572 -0.04692\nH 0.00000 -0.07572 -0.04692')[0].unit, 'nm');
  // an energy in a.u. is not the unit of the coordinates
  assert.equal(brief('E = -76.4 a.u.\n' + WROWS)[0].unit, 'angstrom');
  // the unit spelled out in capitals (Codex review of PR 223)
  assert.equal(brief('3\nATOMIC UNITS\nO 0 0 0.2217\nH 0 1.4309 -0.8867\nH 0 -1.4309 -0.8867')[0].unit, 'bohr');
  // Molpro geometry table (bohr), its header not the name
  assert.deepEqual(brief('nr atom charge x y z\n1 O 8.00 0.000000 0.000000 0.221664\n2 H 1.00 0.000000 1.430900 -0.886656\n3 H 1.00 0.000000 -1.430900 -0.886656')[0], { name: '', unit: 'bohr', charge: null, mult: null, n: 3 });
  // a title with another unit than the file is written without it
  assert.equal(plainTitle('water (coordinates in bohr)', 'angstrom'), 'water');
  assert.equal(plainTitle('water', 'angstrom'), 'water');
  assert.equal(plainTitle('water in a.u.', 'bohr'), 'water in a.u.');
  // route and keyword lines: comments are not read; both units are unclear
  assert.deepEqual([gaussianUnits('#p b3lyp/6-31g(d) units=au ! comment angstrom'), gaussianUnits('# hf units=(au,ang)'), gaussianUnits('# hf ! units=au')], ['bohr', 'conflict', null]);
  assert.deepEqual([orcaUnits('! B3LYP def2-SVP # Bohrs #'), orcaUnits('! B3LYP Bohrs'), orcaUnits('! Bohrs Angs')], ['angstrom', 'bohr', null]);
  const s = one(WROWS);
  assert.equal(toGjf(s, 'water', { route: '# hf units=(au,ang)' }), null);
  assert.equal(toOrca(s, 'water', { keywords: '! Bohrs Angs' }), null);
  // Link 0 commands before the route go on lines of their own; a # in the name would end the ORCA comment
  assert.deepEqual(toGjf(s, 'water', { route: '%nprocshared=4 %mem=8GB #p b3lyp/6-31g(d) opt' }).split('\n').slice(0, 3), ['%nprocshared=4', '%mem=8GB', '#p b3lyp/6-31g(d) opt']);
  assert.equal(toOrca(s, 'water #1', { keywords: '! B3LYP' }).split('\n')[0], '# water 1');
  // CSV cells that a spreadsheet would run
  assert.match(toCsv([s], ['@cmd']).split('\r\n')[1], /^'@cmd,/);
});

test('review 1.0.0: charge and multiplicity lines', () => {
  assert.deepEqual(brief('+1 2\n' + WROWS).map(s => [s.charge, s.mult]), [[1, 2]]);
  assert.deepEqual(brief('0 3 ! triplet\n' + WROWS).map(s => [s.charge, s.mult]), [[0, 3]]);
  assert.deepEqual(brief('* xyz +1 2\n' + WROWS + '\n*').map(s => [s.charge, s.mult]), [[1, 2]]);
  // separate lines are combined; a missing value stays unknown
  assert.deepEqual(brief('Charge = -2\nMultiplicity = 1\n' + WROWS).map(s => [s.charge, s.mult]), [[-2, 1]]);
  assert.deepEqual(brief('water anion, charge 1-\n' + WROWS).map(s => [s.name, s.charge, s.mult]), [['water anion', -1, null]]);
  assert.deepEqual(brief('cation, charge 1, singlet\n' + WROWS).map(s => [s.charge, s.mult]), [[1, 1]]);
  // ORCA %coords block
  assert.deepEqual(brief('%coords\n ctyp xyz\n charge -2\n mult 1\n units angs\n coords\n' + WROWS + '\n end\nend'), [{ name: '', unit: 'angstrom', charge: -2, mult: 1, n: 3 }]);
});

test('review 1.0.0: rows broken in copying, labelled rows and tables of other values', () => {
  const M = '\u2212';
  same(one(`O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 ${M}0.4692\nH 0.0000 ${M}0.7572 ${M}0.4692`), WATER);
  same(one(`O 0.0000 0.0000 0.1173\nH 0.0000 0.7572\n${M}\n0.4692\nH 0.0000 -0.7572 -0.4692`), WATER);
  // the last decimal split into two ("-0.4 692")
  same(one('O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4 692\nH 0.0000 -0.7572 -0.4692'), WATER);
  // two structures side by side, separated by a tab
  assert.equal(parseCoordinates('O 0.0000 0.0000 0.1173\tO 5.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\tH 5.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\tH 5.0000 -0.7572 -0.4692').structures.length, 2);
  // a label and the element ("O1 O"), an index, the element and the nuclear charge ("1 O 8.0000")
  same(one('O1 O 0.0000 0.0000 0.1173\nH1 H 0.0000 0.7572 -0.4692\nH2 H 0.0000 -0.7572 -0.4692'), WATER);
  same(one('1 O 8.0000 0.0000 0.0000 0.1173\n2 H 1.0000 0.0000 0.7572 -0.4692\n3 H 1.0000 0.0000 -0.7572 -0.4692'), WATER);
  // a page number inside an XYZ block with its count
  same(one('3\nwater\nO 0.0000 0.0000 0.1173\n12\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n'), WATER);
  // tables of shifts and charges under their heading are not structures, and are listed as not read
  for (const t of ['Calculated 13C NMR shifts (ppm)\nC1 12.3456 23.4567 34.5678\nC2 22.3456 33.4567 44.5678\n', 'Mulliken charges\nO -0.6543 0.1234 0.2345\nH 0.3271 0.1111 0.2222\nH 0.3272 0.1111 0.2222\n']) {
    const r = parseCoordinates(t);
    assert.equal(r.structures.length, 0); assert.ok(r.unread.length >= 2 && r.unread.every(u => u.reason === 'valueTable'));
  }
  // a heading of coordinates under a title about NMR: the rows are coordinates (Codex review of PR 223)
  same(one('NMR shielding\nCartesian coordinates (Angstrom)\n' + WROWS), WATER);
  same(one('NMR shielding\n3\n\n' + WROWS), WATER);
  // other lines that start with a symbol and hold three decimals are listed as not read
  const h = parseCoordinates('Table\nH = -0.9400 0.0000 -0.5400\ntext');
  assert.equal(h.structures.length, 0); assert.equal(h.unread.length, 1);
});

test('review 1.0.0: file formats', () => {
  const read = t => { const r = parseCoordinates(t); return { r, s: r.structures[0] }; };
  // MOL with one radical centre: doublet
  const methyl = ['methyl', '  made up', '', '  4  3  0  0  0  0  0  0  0  0999 V2000',
    '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0', '    1.0790    0.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '   -0.5395    0.9344    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0', '   -0.5395   -0.9344    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '  1  2  1  0', '  1  3  1  0', '  1  4  1  0', 'M  RAD  1   1   2', 'M  END', ''].join('\n');
  let { s } = read(methyl);
  assert.equal(s.mult, 2); assert.equal(s.input.unchecked, false);
  // a count of atoms that does not match the rows: the bonds of the file are not compared
  assert.equal(read(methyl.replace('  4  3  0', '  5  3  0')).s.input.unchecked, true);
  // V3000 with fewer bonds than its COUNTS line
  ({ s } = read(['x', '  made up', '', '  0  0  0     0  0            999 V3000', 'M  V30 BEGIN CTAB', 'M  V30 COUNTS 3 2 0 0 0', 'M  V30 BEGIN ATOM',
    'M  V30 1 O 0 0 0.1173 0', 'M  V30 2 H 0 0.7572 -0.4692 0', 'M  V30 3 H 0 -0.7572 -0.4692 0', 'M  V30 END ATOM', 'M  V30 BEGIN BOND', 'M  V30 1 1 1 2', 'M  V30 END BOND', 'M  V30 END CTAB', 'M  END', ''].join('\n')));
  assert.equal(s.input.unchecked, true);
  // PDB: formal charges in columns 79-80 are summed; NA of a heme copied without its columns is flagged
  assert.equal(read('HETATM    1 NA    NA A   1       0.000   0.000   0.000  1.00  0.00          NA1+\nHETATM    2 CL    CL A   2       2.800   0.000   0.000  1.00  0.00          CL1-\nEND\n').s.charge, 0);
  const heme = read('HETATM 1 FE HEM A 1 0.000 0.000 0.000\nHETATM 2 NA HEM A 1 2.000 0.000 0.000\nEND\n').r;
  assert.ok(heme.notices.some(n => n.kind === 'pdbName' && n.names.includes('NA')));
  // MOL2: an atom name that is also the residue name is a two-letter element
  assert.equal(read('@<TRIPOS>MOLECULE\nsalt\n 1 0 0 0 0\nSMALL\nNO_CHARGES\n\n@<TRIPOS>ATOM\n      1 NA         0.0000    0.0000    0.0000 NA        1 NA        1.0000\n').s.atoms[0].sym, 'Na');
  // CML: comments are not read; the charge and multiplicity of the molecule are
  ({ s } = read('<?xml version="1.0"?>\n<!-- <atom elementType="U" x3="9" y3="9" z3="9"/> -->\n<molecule formalCharge="1" spinMultiplicity="2"><atomArray>\n<atom id="a1" elementType="O" x3="0" y3="0" z3="0.1173"/>\n<atom id="a2" elementType="H" x3="0" y3="0.7572" z3="-0.4692"/>\n<atom id="a3" elementType="H" x3="0" y3="-0.7572" z3="-0.4692"/>\n</atomArray></molecule>\n'));
  assert.deepEqual([s.atoms.map(a => a.sym).join(''), s.charge, s.mult], ['OHH', 1, 2]);
  // CIF with several tags on one line
  assert.equal(read('data_x\n_cell_length_a 10 _cell_length_b 10 _cell_length_c 10\n_cell_angle_alpha 90 _cell_angle_beta 90 _cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nO1 O 0.0 0.0 0.0\nH1 H 0.096 0.0 0.0\n').s.atoms.length, 2);
  // Chemical JSON: an atomic number that is not an integer is not read
  const cj = read(JSON.stringify({ chemicalJson: 1, atoms: { elements: { number: [8, 1.5, 1] }, coords: { '3d': [0, 0, 0, 0.96, 0, 0, -0.24, 0.93, 0] } } })).r;
  assert.equal(cj.structures.length, 0); assert.equal(cj.unread[0].reason, 'badNumber');
  // cube with an origin of integers
  assert.equal(read('made up\ncube\n    2    0    0    0\n    1    0.200000    0.000000    0.000000\n    1    0.000000    0.200000    0.000000\n    1    0.000000    0.000000    0.200000\n    1    1.000000    0.000000    0.000000    0.000000\n    1    1.000000    0.000000    0.000000    1.400000\n 0.1\n').s.atoms.length, 2);
  // a Gaussian fchk file is not read (the format is not supported)
  assert.equal(parseCoordinates('water\nSP RHF STO-3G\nNumber of atoms                            I                3\nAtomic numbers                             I   N=           3\n           8           1           1\nCurrent cartesian coordinates              R   N=           9\n  0.00000000E+00  0.00000000E+00  0.22166400E+00  0.00000000E+00  1.43090000E+00 -0.88665600E+00\n  0.00000000E+00 -1.43090000E+00 -0.88665600E+00\n').structures.length, 0);
});

test('review 1.0.0: bond orders', () => {
  const bo = (text, q = 0) => { const s = parseCoordinates(text).structures[0], a = analyze(s); return { s, a, b: perceiveBondOrders(s.atoms, a.bonds, q, 1) }; };
  // two fragments whose charges can be split more than one way (sulfite and N2 with -2): not guessed
  assert.equal(bo('S 0 0 0\nO 1.51 0 0\nO -0.755 1.3077 0\nO -0.755 -1.3077 0\nN 5 0 0\nN 6.1 0 0', -2).b.reason, 'fragments');
  assert.equal(bo('S 0 0 0.3\nO 1.51 0 0\nO -0.755 1.3077 0\nO -0.755 -1.3077 0', -2).b.ok, true);
  // NH4+ and a lone chloride ion
  assert.equal(bo('N 0 0 0\nH 0.629 0.629 0.629\nH -0.629 -0.629 0.629\nH -0.629 0.629 -0.629\nH 0.629 -0.629 -0.629\nCl 4 0 0').b.ok, true);
  // a halogen with one bond has no higher valence (N=Cl)
  assert.equal(bo('N 0 0 0\nCl 1.70 0 0').b.reason, 'noStructure');
  // atoms on top of each other
  assert.equal(bo('O 0 0 0\nH 0.96 0 0\nH 0.2 0 0').b.reason, 'overlap');
  // a C-O bond of 1.37 A is not C=O (hydroquinone without its OH hydrogens); 1.23 A is (benzoquinone)
  const ring = [...Array(6)].map((_, i) => ['C', 1.39 * Math.cos(i * Math.PI / 3), 1.39 * Math.sin(i * Math.PI / 3), 0]);
  const quinone = d => rows([...ring, ['O', 1.39 + d, 0, 0], ['O', -1.39 - d, 0, 0], ...[1, 2, 4, 5].map(i => ['H', 2.47 * Math.cos(i * Math.PI / 3), 2.47 * Math.sin(i * Math.PI / 3), 0])]);
  assert.equal(bo(quinone(1.37)).b.reason, 'shape'); assert.equal(bo(quinone(1.23)).b.ok, true);
  // equivalent O on one atom: the C=O goes to the shortest C-O (carbonate whose C-O are 1.28, 1.41 and 1.39 A; found by
  // coord3d_bondorder_check.py with RDKit)
  const co3 = bo('C 0 0 0\nO 1.279 0 0\nO -0.7025 1.2167 0\nO -0.6965 -1.2063 0', -2).b;
  assert.equal(co3.ok, true); assert.deepEqual([co3.orders, co3.charges], [[2, 1, 1], [0, 0, -1, -1]]);
  assert.equal(bo('O -1.16 0 0\nC 0 0 0\nO 1.16 0 0').b.ok, true);
  // a large structure without hydrogens stops within the time limit
  const sheet = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) { const x = i * 1.42 * Math.sqrt(3) + (j % 2) * 1.42 * Math.sqrt(3) / 2, y = j * 1.5 * 1.42; sheet.push(['C', x, y, 0], ['C', x, y + 1.42, 0]); }
  const t0 = cpuMs(), big = bo(rows(sheet)).b;
  assert.equal(big.reason, 'tooComplex'); assert.ok(cpuMs() - t0 < 5000);
  // a neutral molecule beside another: the charged states of the large one are not tried (Codex review of PR 223)
  const D = fs.readFileSync(path.join(root, 'coord3d', 'structures', 'davidiin.js'), 'utf8').replace(/^[\s\S]*?`|`[\s\S]*$/g, '');
  const dav = parseCoordinates(D).structures[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]);
  const t1 = cpuMs(), pair = bo(rows([...dav, ...WATER.map(([e, x, y, z]) => [e, x + 100, y, z])], v => String(v))).b;
  assert.equal(pair.ok, true); assert.ok(cpuMs() - t1 < 1000);
});

test('review 1.0.0: bonds of a MOL file that are equivalent to the inferred ones', () => {
  const mol = (atoms, bonds, chg = []) => ['x', '  made up', '', `${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
    ...atoms.map(([s, x, y, z]) => `${x.toFixed(4).padStart(10)}${y.toFixed(4).padStart(10)}${z.toFixed(4).padStart(10)} ${s.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`),
    ...bonds.map(([a, b, o]) => `${String(a).padStart(3)}${String(b).padStart(3)}${String(o).padStart(3)}  0`),
    ...(chg.length ? [`M  CHG${String(chg.length).padStart(3)}` + chg.map(([i, q]) => `${String(i).padStart(4)}${String(q).padStart(4)}`).join('')] : []), 'M  END', ''].join('\n');
  const check = (t, q) => { const s = parseCoordinates(t).structures[0], a = analyze(s), b = perceiveBondOrders(s.atoms, a.bonds, q, 1); assert.ok(b.ok); return checkInputBonds(a.bonds, s.input, b, q, s.atoms)?.reason ?? null; };
  const F = [['C', 0, 0, 0], ['O', 1.25, 0, 0], ['O', -0.625, 1.0825, 0], ['H', -0.55, -0.95, 0]];
  // formate and nitrite with the double bond on either O
  assert.equal(check(mol(F, [[1, 2, 2], [1, 3, 1], [1, 4, 1]], [[3, -1]]), -1), null);
  assert.equal(check(mol(F, [[1, 2, 1], [1, 3, 2], [1, 4, 1]], [[2, -1]]), -1), null);
  const N = [['N', 0, 0, 0], ['O', 1.24, 0, 0], ['O', -0.5, 1.135, 0]];
  assert.equal(check(mol(N, [[1, 2, 2], [1, 3, 1]], [[3, -1]]), -1), null);
  assert.equal(check(mol(N, [[1, 2, 1], [1, 3, 2]], [[2, -1]]), -1), null);
  // not equivalent: two C=O, and C=O of a carbene for carbon monoxide
  assert.equal(check(mol(F, [[1, 2, 2], [1, 3, 2], [1, 4, 1]]), -1), 'inputCharge');
  assert.equal(check(mol([['C', 0, 0, 0], ['O', 1.128, 0, 0]], [[1, 2, 2]]), 0), 'inputOrder');
  assert.equal(check(mol([['C', 0, 0, 0], ['O', 1.128, 0, 0]], [[1, 2, 3]], [[1, -1], [2, 1]]), 0), null);
});

// ---- second review before 1.0.0 (all inputs made up) ----
const W2 = 'O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692';
const ETH2 = 'C -0.0476 0.5638 0.0000\nC -1.2332 -0.3818 0.0000\nO 1.1497 -0.2050 0.0000\nH -0.0897 1.2116 0.8826\nH -0.0897 1.2116 -0.8826\nH -2.1709 0.1781 0.0000\nH -1.2077 -1.0216 0.8818\nH -1.2077 -1.0216 -0.8818\nH 1.9011 0.3940 0.0000';
const read2 = (t, o) => parseCoordinates(t, o).structures;

test('review 2: coordinates under a title with words of other tables are read; the tables are not', () => {
  for (const title of ['Conformer 1 for NMR calculation', '1a-conf2 (NMR)', 'TS2 (NBO analysis performed)', 'Conformer 2, MMFF force field', 'TS1 after displacement along the imaginary mode']) {
    const s = read2(`${title}\n${ETH2}`);
    assert.equal(s.length, 1, title); assert.equal(s[0].atoms.length, 9, title); assert.equal(s[0].name, title);
  }
  // the heading of an energy whose value is on the next line is not the name
  assert.equal(read2(`Compound 1\nEnergy (Hartree)\n-79.823456\n${ETH2}`)[0].name, 'Compound 1');
  // an XYZ block whose comment line has such words, also one Coord3D wrote
  assert.equal(read2(`3\nforce calculation on water\n${W2}`)[0].atoms.length, 3);
  assert.equal(read2(toXyz(read2(W2)[0], 'MMFF force field conformer 3'))[0].atoms.length, 3);
  assert.equal(read2(`9\n\nEthanol (NMR)\n${ETH2}`)[0].atoms.length, 9);
  // tables of charges and shifts, also under a long heading or one ending with a period, are reported as not read
  for (const t of ['Mulliken charges.\nO -0.6543 0.1234 0.2345\nH 0.3271 0.1111 0.2222\nH 0.3272 0.1111 0.2222',
    'Table S3. Calculated and experimental 13C NMR chemical shifts for compounds 1 and 2\nC1 12.3456 23.4567 34.5678\nC2 22.3456 33.4567 44.5678',
    'Relative energies (kcal mol-1)\nC 12.3456 23.4567 34.5678\nC 22.3456 33.4567 44.5678']) {
    const r = parseCoordinates(t); assert.equal(r.structures.length, 0, t); assert.ok(r.unread.length >= 2, t);
  }
});

test('review 2: a footnote that mentions gradients above the rest of a structure after a page break', () => {
  const rows = ['C 0.0000 0.0000 0.0000', 'C 1.3900 0.0000 0.0000', 'C 2.0850 1.2038 0.0000', 'C 1.3900 2.4077 0.0000', 'C 0.0000 2.4077 0.0000', 'C -0.6950 1.2038 0.0000', 'H -0.5400 -0.9353 0.0000', 'H 1.9300 -0.9353 0.0000', 'H 3.1650 1.2038 0.0000', 'H 1.9300 3.3430 0.0000', 'H -0.5400 3.3430 0.0000', 'H -1.7750 1.2038 0.0000'];
  const t = ['Benzene', ...rows.slice(0, 8).map((r, i) => r.replace(' ', `${i + 1} `)), 'a) Frequencies were computed semi-numerically in this solvent model (numerical differentiation of analytical gradients). The', 'nature of the stationary point was confirmed by animating the mode of the imaginary frequency.', 'S 7', ...rows.slice(8)].join('\n');
  const s = read2(t);
  assert.equal(s.length, 1); assert.equal(s[0].atoms.length, 12);
});

test('review 2: units (Au, AU, a U, jobs after --Link1--, ORCA comments, fixed units of formats)', () => {
  const d = s => distance(s.atoms[0], s.atoms[1]);
  // gold is not the atomic unit
  for (const t of ['Geometry in Au cluster\nAu 0.0000 0.0000 0.0000\nAu 2.8800 0.0000 0.0000', 'CARTESIAN COORDINATES OF THE AU COMPLEX\nAu 0.0 0.0 0.0\nAu 2.88 0.0 0.0'])
    { const s = read2(t)[0]; assert.equal(s.unit, 'angstrom', t); assert.ok(close(d(s), 2.88, 1e-9)); }
  assert.equal(read2('Coordinates in a U-shaped pocket\nC 0 0 0\nO 1.23 0 0')[0].unit, 'angstrom');
  // "Au (Bohr)" names the structure, and its unit holds for it only
  const two = read2('1\nAu (Bohr)\nAu 0.0000 0.0000 0.0000\n2\nH2\nH 0.0000 0.0000 0.0000\nH 0.0000 0.0000 0.7400');
  assert.equal(two[0].name, 'Au (Bohr)'); assert.equal(two[0].unit, 'bohr'); assert.equal(two[1].unit, 'angstrom');
  assert.equal(plainTitle('Water Au cluster (Bohr)', 'angstrom'), 'Water Au cluster');
  assert.equal(plainTitle('Geometry in Au cluster (Bohr)', 'angstrom'), 'Geometry in Au cluster');
  // the unit of a Gaussian job holds for that job only
  const jobs = read2('#p HF/STO-3G\nUnits=AU\n\nJob1\n\n0 1\nH 0.0 0.0 0.0\nH 0.0 0.0 1.4\n\n--Link1--\n#p HF/STO-3G\n\nJob2\n\n0 1\nH 0.0 0.0 0.0\nH 0.0 0.0 0.74');
  assert.equal(jobs[0].unit, 'bohr'); assert.equal(jobs[1].unit, 'angstrom'); assert.ok(close(d(jobs[1]), 0.74, 1e-9));
  assert.equal(gaussianUnits('# B3LYP/6-31G(d) Units=AU Units=Ang'), 'conflict');
  assert.equal(gaussianUnits('# HF Units=Ang Units=AU'), 'conflict');
  assert.equal(toGjf(read2(W2)[0], 'w', { route: '# HF Units=AU Units=Ang' }), null);
  // ORCA: Bohrs in a comment is not read; Bohrs before a comment is
  assert.equal(read2(`! HF def2-SVP # Bohrs was tried #\n* xyz 0 1\n${W2}\n*`)[0].unit, 'angstrom');
  assert.equal(read2(`! Bohrs # force calculation #\n* xyz 0 1\n${W2}\n*`)[0].unit, 'bohr');
  // the unit chosen on the page does not change the unit of a file format, $coord or an ORCA table in atomic units
  const mol = 'water\n  made\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.1173 O   0  0  0  0  0  0  0  0  0  0  0  0\n    0.0000    0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0\n    0.0000   -0.7572   -0.4692 H   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  1  0\n  1  3  1  0\nM  END\n';
  const m = read2(mol, { unit: 'bohr' })[0]; assert.equal(m.unit, 'angstrom'); assert.ok(close(distance(m.atoms[0], m.atoms[1]), 0.9584, 1e-3));
  const c = read2('$coord\n 0.0 0.0 0.2217 o\n 0.0 1.4309 -0.8867 h\n 0.0 -1.4309 -0.8867 h\n$end', { unit: 'angstrom' })[0];
  assert.equal(c.unit, 'bohr'); assert.ok(close(distance(c.atoms[0], c.atoms[1]), 0.9584, 1e-3));
  // Molden: a unit in brackets with spaces
  assert.equal(read2('[Molden Format]\n[Atoms] ( Angs )\nO 1 8 0.0000 0.0000 0.1173\nH 2 1 0.0000 0.7572 -0.4692\nH 3 1 0.0000 -0.7572 -0.4692')[0].unit, 'angstrom');
});

test('review 2 (Codex): a line with only AU is the unit; AU over a column of energies is not', () => {
  for (const u of ['AU', '(AU)', '[AU]']) {
    const [s] = read2(`2\n${u}\nH 0.0 0.0 0.0\nH 0.0 0.0 1.4\n`);
    assert.equal(s.unit, 'bohr'); assert.ok(s.unitStated); assert.ok(Math.abs(s.atoms[1].zc - 1.4 * 0.529177210544) < 1e-9);
  }
  assert.equal(read2('2\nCARTESIAN COORDINATES OF THE AU COMPLEX\nH 0.0 0.0 0.0\nH 0.0 0.0 0.74\n')[0].unit, 'angstrom');
  const t = ['Table 1', 'G(gas)', '[AU]', '-460.1324', '-460.4935', '', 'Coordinates', 'water', '3', '', 'O 0.0000 0.0000 0.1173', 'H 0.0000 0.7572 -0.4692', 'H 0.0000 -0.7572 -0.4692'].join('\n');
  const [w] = read2(t);
  assert.equal(w.unit, 'angstrom'); assert.equal(w.atoms[1].y, 0.7572);
  // (a table heading copied one cell to a line, far above the coordinates)
  const [v] = read2(['Compound', 'Form', 'G(gas)', '[AU]', 'GB', '[kcal/mol]', 'SCF(gas)', '[AU]', '1', 'Cation', '-460.1324', '-12.3', '-460.4935', '', 'Coordinates', 'water', '3', '', 'O 0.0000 0.0000 0.1173', 'H 0.0000 0.7572 -0.4692', 'H 0.0000 -0.7572 -0.4692'].join('\n'));
  assert.equal(v.unit, 'angstrom'); assert.equal(v.atoms[1].y, 0.7572);
  // ("Units au" is not an ORCA %coords unit, but it states the unit)
  for (const h of ['Units au', 'Units AU']) assert.equal(read2(`${h}\nH 0.0 0.0 0.0\nH 0.0 0.0 1.4\n`)[0].unit, 'bohr', h);
  // (other units in capitals hold also far above the atoms)
  for (const h of ['CARTESIAN COORDINATES (BOHR)', 'COORDINATES IN A.U.']) {
    const [b] = read2(`${h}\nAtom\nX\nY\nZ\nH 0.0 0.0 0.0\nH 0.0 0.0 1.4\n`);
    assert.equal(b.unit, 'bohr', h); assert.ok(b.unitStated);
  }
});

test('review 2: lines copied from PDFs', () => {
  // a right half with numbered labels or another minus sign is a second structure
  for (const t of ['O 0.0000 0.0000 0.1173\tO1 5.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\tH1 5.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\tH2 5.0000 -0.7572 -0.4692',
    'O 0.0000 0.0000 0.1173\tO 5.0000 0.0000 0.1173\nH 0.0000 0.7572 \u20130.4692\tH 5.0000 0.7572 \u20130.4692\nH 0.0000 \u20130.7572 \u20130.4692\tH 5.0000 \u20130.7572 \u20130.4692'])
    assert.deepEqual(read2(t).map(s => s.atoms.length), [3, 3], t);
  // a minus sign of a PDF in an exponent
  same(read2('O 0.0000 0.0000 1.173E\u221201\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692')[0], [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]]);
  // three positive numbers joined
  const e = read2(ETH2.replace('H -0.0897 1.2116 0.8826', 'H 1.2213000.8867000.889500'));
  assert.equal(e.length, 1); assert.equal(e[0].atoms.length, 9); assert.deepEqual([e[0].atoms[3].x, e[0].atoms[3].y, e[0].atoms[3].zc], [1.2213, 0.8867, 0.8895]);
  // "0" for a coordinate on an axis in layouts that name the element twice
  for (const t of ['O1 O 0 0 0.1173\nH1 H 0 0.7572 -0.4692\nH2 H 0.0000 -0.7572 -0.4692', '1 O 8 0.0000 0.0000 0.1173\n2 H 1 0 0.7572 -0.4692\n3 H 1 0.0000 -0.7572 -0.4692'])
    same(read2(t)[0], [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]]);
  // the number of a compound is not a number of atoms that joins two structures
  assert.deepEqual(read2(`12\n${W2}\n\n13\n${ETH2}`).map(s => s.atoms.length), [3, 9]);
  // ghost atoms of an ORCA %coords block
  assert.equal(read2(`%coords\n ctyp xyz\n charge 0\n mult 1\n units angs\n coords\n${W2}\nH: 3.0 3.0 3.0\n end\nend`)[0].atoms.length, 3);
});

test('review 2: names, charges and multiplicities', () => {
  const s = read2(W2)[0];
  // an ORCA input written by Coord3D keeps its name; the keyword line is not a name
  const o = read2(toOrca(s, 'ethanol', { keywords: '! B3LYP def2-SVP', charge: 0, mult: 1 }))[0]; assert.equal(o.name, 'ethanol');
  const k = read2(`! B3LYP def2-SVP Opt\n* xyz 0 1\n${W2}\n*`)[0]; assert.equal(k.name, '');
  // a Gaussian title does not start with ! or @
  assert.equal(toGjf(s, '! B3LYP def2-SVP Opt', { route: '# HF' }).split('\n')[2], 'B3LYP def2-SVP Opt');
  assert.equal(toGjf(s, '@file', { route: '# HF' }).split('\n')[2], 'file');
  // a charge or multiplicity on lines of their own on either side of the name
  for (const t of [`Charge = -1\nMultiplicity = 2\nWater anion\n${W2}`, `Charge = -1\nwater\nMultiplicity = 2\n${W2}`, `charge -1 mult 2\nWater\n${W2}`]) {
    const x = read2(t)[0]; assert.equal(x.charge, -1, t); assert.equal(x.mult, 2, t);
  }
  const c = read2(`Water\n0 3 # triplet\n${W2}`)[0]; assert.equal(c.name, 'Water'); assert.equal(c.mult, 3);
});

test('review 2: elements and bond tables of file formats', () => {
  const syms = t => read2(t)[0].atoms.map(a => a.sym);
  // PQR of Open Babel: the element is the last item
  assert.deepEqual(syms('HETATM    1 CU   UNL     1       0.000   0.000   0.000  0.00000000   2.000 Cu  \nHETATM    2 CL   UNL     1       2.200   0.000   0.000  0.00000000   1.750 Cl  \nHETATM    3 LI   UNL     1       0.000   4.000   0.000  0.00000000   1.810 Li  \nHETATM    4 RH   UNL     2       0.000  -4.000   0.000  0.00000000   2.000 Rh  \nEND'), ['Cu', 'Cl', 'Li', 'Rh']);
  // PDB whose columns were lost: HO1 is H, CF1 is not californium; an element before a charge
  assert.deepEqual(syms('HETATM 1 C1 LIG A 1 0.000 0.000 0.000\nHETATM 2 HO1 LIG A 1 1.000 0.000 0.000\nHETATM 3 CF1 LIG A 1 2.000 0.000 0.000\nEND'), ['C', 'H', 'C']);
  const q = read2('HETATM 1 SI LIG A 1 0.000 0.000 0.000 1.00 0.00 S 1+\nEND')[0]; assert.equal(q.atoms[0].sym, 'S'); assert.equal(q.charge, 1);
  // MOL2: a metal with its own type, a numbered ion name, an unnamed molecule, an empty bond table
  assert.deepEqual(syms('@<TRIPOS>MOLECULE\nheme\n 1 0 0 0 0\nSMALL\nNO_CHARGES\n\n@<TRIPOS>ATOM\n 1 FE 0.0000 0.0000 0.0000 fe 1 HEM 0.0000'), ['Fe']);
  assert.deepEqual(syms('@<TRIPOS>MOLECULE\nsalt\n2 0 0 0 0\nSMALL\nNO_CHARGES\n@<TRIPOS>ATOM\n1 NA1 0.000 0.000 0.000 NA 1 NA\n2 CL1 2.800 0.000 0.000 CL 2 CL'), ['Na', 'Cl']);
  const u = read2('@<TRIPOS>MOLECULE\n\n 3 2 0 0 0\nSMALL\nNO_CHARGES\n\n@<TRIPOS>ATOM\n 1 O1 0.0000 0.0000 0.1173 O.3 1 UNL1 0.0000\n 2 H1 0.0000 0.7572 -0.4692 H 1 UNL1 0.0000\n 3 H2 0.0000 -0.7572 -0.4692 H 1 UNL1 0.0000\n@<TRIPOS>BOND\n 1 1 2 1\n 2 1 3 1')[0];
  assert.equal(u.name, ''); assert.equal(u.declared, 3); assert.equal(u.input.unchecked, false);
  const h2 = read2('@<TRIPOS>MOLECULE\ntwo H atoms\n2 0 0 0 0\nSMALL\nNO_CHARGES\n@<TRIPOS>ATOM\n1 H1 0.000 0.000 0.000 H\n2 H2 0.740 0.000 0.000 H\n@<TRIPOS>BOND\n')[0];
  const r = perceiveBondOrders(h2.atoms, analyze(h2).bonds, 0, 1); assert.equal(checkInputBonds(analyze(h2).bonds, h2.input, r, 0, h2.atoms).reason, 'inputBond');
  // CIF without type symbols: the formula decides FE1, PD1, SI1; without it they are reported
  const cif = f => `data_t\n${f}_cell_length_a 10\n_cell_length_b 10\n_cell_length_c 10\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nFE1 0 0 0\nPD1 0.3 0 0\nSI1 0 0.3 0\nC1 0 0 0.3`;
  assert.deepEqual(syms(cif("_chemical_formula_sum 'C Fe Pd Si'\n")), ['Fe', 'Pd', 'Si', 'C']);
  assert.deepEqual(parseCoordinates(cif('')).notices.find(n => n.kind === 'labelOne').names, ['FE', 'PD', 'SI']);
  assert.deepEqual(syms('data_test\nloop_\n_atom_site.label_atom_id\n_atom_site.label_comp_id\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\nCA MSE 0 0 0\nSE MSE 2 0 0\nO MSE 0 2 0'), ['C', 'Se', 'O']);
  // radicals written in a MOL file (RAD=1 of a singlet too): not written as a closed shell
  const v3 = 'CH2\n  made\n\n  0  0  0     0  0            999 V3000\nM  V30 BEGIN CTAB\nM  V30 COUNTS 3 2 0 0 0\nM  V30 BEGIN ATOM\nM  V30 1 C 0 0 0 0 RAD=1\nM  V30 2 H 1.08 0 0 0\nM  V30 3 H -0.54 0.9353 0 0\nM  V30 END ATOM\nM  V30 BEGIN BOND\nM  V30 1 1 1 2\nM  V30 2 1 1 3\nM  V30 END BOND\nM  V30 END CTAB\nM  END\n';
  const ch2 = read2(v3)[0]; assert.equal(checkInputBonds(analyze(ch2).bonds, ch2.input, { ok: true, orders: [1, 1], charges: [0, 0, 0] }, 0, ch2.atoms).reason, 'inputRadical');
});

test('review 2: the compact atomArray of CML and cube files with grid vectors written as integers', () => {
  const cml = '<cml><molecule id="water"><atomArray atomID="a1 a2 a3" elementType="O H H" x3="0.0 0.0 0.0" y3="0.0 0.7572 -0.7572" z3="0.1173 -0.4692 -0.4692"/></molecule></cml>';
  const [w] = read2(cml);
  assert.deepEqual(w.atoms.map(a => [a.sym, a.y, a.zc]), [['O', 0, 0.1173], ['H', 0.7572, -0.4692], ['H', -0.7572, -0.4692]]);
  assert.equal(w.name, 'water'); assert.equal(w.format, 'CML');
  // lists of different lengths: the line is reported as not read, not passed on to be read as text
  const bad = parseCoordinates(cml.replace('x3="0.0 0.0 0.0"', 'x3="0.0 0.0"'));
  assert.equal(bad.structures.length, 0); assert.equal(bad.unread[0].reason, 'tooFew');
  const cube = 'title\ncube\n2 0 0 0\n1 1 0 0\n1 0 1 0\n1 0 0 1\n8 8.0 0.0 0.0 0.0\n1 1.0 1.8 0.0 0.0\n0.1\n';
  const [c] = read2(cube);
  assert.equal(c.format, 'cube'); assert.equal(c.unit, 'bohr'); assert.deepEqual(c.atoms.map(a => a.sym), ['O', 'H']);
  // integer lines alone (no decimals in the atom rows, or a zero grid vector) are not taken for a cube file
  assert.notEqual(parseCoordinates(cube.replace('8 8.0 0.0 0.0 0.0\n1 1.0 1.8 0.0 0.0', '8 8 0 0 0\n1 1 1 0 0')).notices.find(n => n.kind === 'format')?.format, 'cube');
  assert.notEqual(parseCoordinates(cube.replace('1 1 0 0\n', '1 0 0 0\n')).notices.find(n => n.kind === 'format')?.format, 'cube');
});

test('review 2 (Codex): the element column of a PDB record with a charge and a blank occupancy is not taken for PQR', () => {
  const l1 = 'HETATM    1 CA   LIG A   1'.padEnd(30) + '   0.000   0.000   0.000' + '      ' + ' 20.00' + ''.padEnd(10) + ' C1-';
  const l2 = 'HETATM    2  O1  LIG A   1'.padEnd(30) + '   1.200   0.000   0.000' + '  1.00' + ' 20.00' + ''.padEnd(10) + ' O  ';
  assert.deepEqual(read2(`${l1}\n${l2}\nEND\n`)[0].atoms.map(a => a.sym), ['C', 'O']);
  // (Open Babel's PQR, with the element in columns 76-77, is still read from the last item)
  const q = 'ATOM      1  CL  LIG     1       0.000   0.000   0.000 -0.1000 1.7500     Cl\nATOM      2  C1  LIG     1       1.750   0.000   0.000  0.1000 1.7000     C\nEND\n';
  assert.deepEqual(read2(q)[0].atoms.map(a => a.sym), ['Cl', 'C']);
});

test('review 2: bond orders', () => {
  const run = (t, q = 0) => { const s = read2(t)[0]; return perceiveBondOrders(s.atoms, analyze(s).bonds, q, 1); };
  // F with two neighbours, one of them a heteroatom: a failure, not an exception (Codex); nor for random small structures
  for (const q of [-1, 0, 1]) assert.equal(run('O 0 0 0\nF 1.3 0 0\nH 2.2 0 0', q).ok, false);
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ELS = ['H', 'C', 'N', 'O', 'F', 'Cl', 'Br', 'I', 'S', 'P', 'Se', 'B', 'Na', 'Li', 'Si'];
  for (let t = 0; t < 3000; t++) {
    const rows = []; let p = [0, 0, 0];
    for (let i = 0, k = 2 + Math.floor(rnd() * 5); i < k; i++) {
      rows.push([ELS[Math.floor(rnd() * ELS.length)], ...p]);
      const b = rows[Math.floor(rnd() * rows.length)], d = 0.9 + rnd() * 1.3, th = rnd() * Math.PI, ph = rnd() * 2 * Math.PI;
      p = [b[1] + d * Math.sin(th) * Math.cos(ph), b[2] + d * Math.sin(th) * Math.sin(ph), b[3] + d * Math.cos(th)];
    }
    const text = rows.map(([e, ...x]) => `${e} ${x.map(v => v.toFixed(3)).join(' ')}`).join('\n');
    for (const q of [-1, 0, 1]) assert.doesNotThrow(() => run(text, q), text);
  }
  // a divinyliodonium ion is I+, not I=C with a carbocation
  const iod = run('C 2.9276 -1.1993 -0.2795\nC 2.1263 -0.1468 -0.2188\nI 0.0000 0.0000 0.3000\nC -2.1263 0.1468 -0.2188\nC -2.9276 1.1993 -0.2795\nH 3.9851 -1.0709 -0.4928\nH 2.5666 -2.2095 -0.1187\nH 2.5217 0.8515 -0.3841\nH -2.5217 -0.8515 -0.3841\nH -3.9851 1.0709 -0.4928\nH -2.5666 2.2095 -0.1187', 1);
  assert.equal(iod.ok, true); assert.deepEqual(iod.charges, [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]); assert.deepEqual(iod.orders.filter(o => o === 2).length, 2);
  // ethanol missing two H atoms is not read as a zwitterion with C+ and O- apart
  assert.equal(run('C 1.1663 -0.2504 0.0000\nC -0.0012 0.5677 0.0000\nO -1.1602 -0.2291 0.0000\nH 1.2213 -0.8867 -0.8895\nH 2.0687 0.3675 0.0000\nH -0.0192 1.2098 0.8899\nH -0.0192 1.2098 -0.8899').ok, false);
  // a thiopyrylium ion is written with S+
  const tp = run('S 0.0000 1.6900 0.0000\nC 1.4100 0.6900 0.0000\nC 1.2300 -0.6900 0.0000\nC 0.0000 -1.3000 0.0000\nC -1.2300 -0.6900 0.0000\nC -1.4100 0.6900 0.0000\nH 2.3700 1.1900 0.0000\nH 2.1100 -1.3200 0.0000\nH 0.0000 -2.3900 0.0000\nH -2.1100 -1.3200 0.0000\nH -2.3700 1.1900 0.0000', 1);
  assert.equal(tp.ok, true); assert.equal(tp.charges[0], 1);
  // a Kekulé form with a double bond too long is replaced by the other one (cyclobutadiene with 1.33 and 1.58 A sides,
  // the atoms in the order that gave the long sides first)
  const cb = run('C 0 0 0\nC 0 1.58 0\nC 1.33 1.58 0\nC 1.33 0 0\nH -0.75 -0.55 0\nH -0.75 2.13 0\nH 2.08 2.13 0\nH 2.08 -0.55 0');
  assert.equal(cb.ok, true);
  const s = read2('C 0 0 0\nC 0 1.58 0\nC 1.33 1.58 0\nC 1.33 0 0\nH -0.75 -0.55 0\nH -0.75 2.13 0\nH 2.08 2.13 0\nH 2.08 -0.55 0')[0], b = analyze(s).bonds;
  b.forEach(([i, j], k) => { if (i < 4 && j < 4 && cb.orders[k] === 2) assert.ok(close(distance(s.atoms[i], s.atoms[j]), 1.33, 1e-9)); });
  // ions only
  assert.deepEqual(run('Cl 0 0 0', -1).charges, [-1]);
  assert.deepEqual(run('Na 0 0 0', 1).charges, [1]);
  assert.deepEqual(run('Na 0 0 0\nCl 2.4 0 0').charges, [1, -1]);
  assert.equal(run('Cl 0 0 0').reason, 'oddElectrons');
  // more parts than can be searched: refused unless every part is neutral with a total charge of 0
  const n2 = n => Array.from({ length: n }, (_, i) => `N ${5 * i} 0 0\nN ${5 * i + 1.1} 0 0`).join('\n');
  assert.equal(run(n2(12), -2).reason, 'fragments'); assert.equal(run(n2(101), -2).reason, 'fragments'); assert.equal(run(n2(101), 0).ok, true);
  const water = n => Array.from({ length: n }, (_, i) => `O ${4 * i} 0 0.1173\nH ${4 * i} 0.7572 -0.4692\nH ${4 * i} -0.7572 -0.4692`).join('\n');
  assert.equal(run(water(40) + '\nN -5 0 0\nH -5 0 1.02\nH -5 0.96 -0.34\nH -5.83 -0.48 -0.34\nH -4.17 -0.48 -0.34', 1).ok, true);
});

test('review 2: bond tables of MOL files compared with the bond orders', () => {
  const mol = (atoms, bonds, chg = '') => `x\n  t\n\n${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000\n` + atoms.map(([e, x, y, z]) => `${x.toFixed(4).padStart(10)}${y.toFixed(4).padStart(10)}${z.toFixed(4).padStart(10)} ${e.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`).join('\n') + '\n' + bonds.map(([a, b, t]) => `${String(a).padStart(3)}${String(b).padStart(3)}${String(t).padStart(3)}  0`).join('\n') + '\n' + chg + 'M  END\n';
  const check = (t, q) => { const s = read2(t)[0], b = analyze(s).bonds, r = perceiveBondOrders(s.atoms, b, q, 1); return r.ok ? checkInputBonds(b, s.input, r, q, s.atoms) : r; };
  // potassium formate with K-O written as a bond, in either order of the O atoms
  assert.equal(check(mol([['C', 0, 0, 0], ['O', 1.25, 0, 0], ['O', -0.625, 1.0825, 0], ['H', -0.55, -0.95, 0], ['K', -2.8, 2.2, 0]], [[1, 2, 2], [1, 3, 1], [1, 4, 1], [3, 5, 1]]), 0), null);
  assert.equal(check(mol([['C', 0, 0, 0], ['O', -0.625, 1.0825, 0], ['O', 1.25, 0, 0], ['H', -0.55, -0.95, 0], ['K', -2.8, 2.2, 0]], [[1, 3, 2], [1, 2, 1], [1, 4, 1], [2, 5, 1]]), 0), null);
  // sulfate as PubChem writes it (S2+ and four O-)
  const d = 1.49 / Math.sqrt(3);
  assert.equal(check(mol([['S', 0, 0, 0], ['O', d, d, d], ['O', -d, -d, d], ['O', -d, d, -d], ['O', d, -d, -d]], [[1, 2, 1], [1, 3, 1], [1, 4, 1], [1, 5, 1]], 'M  CHG  5   1   2   2  -1   3  -1   4  -1   5  -1\n'), -2), null);
  // a C-Cl bond written in the file is not dropped because the Cl was taken for a halide ion (a planar CH3+ with Cl-)
  assert.equal(check(mol([['C', 0, 0, 0], ['Cl', 0, 0, 2.4], ['H', 1.08, 0, 0], ['H', -0.54, 0.9353, 0], ['H', -0.54, -0.9353, 0]], [[1, 2, 1], [1, 3, 1], [1, 4, 1], [1, 5, 1]]), 0).reason, 'inputBond');
});

test('review 2: written files', () => {
  // numbers too long for their field are still set apart
  const far = read2('2\nCoordinates in nm\nCl -90000 -90000 -90000\nCl -90000 -90000 -89999.8')[0];
  assert.equal(toXyz(far, 'x').split('\n')[2].split(/\s+/).length, 4);
  // titles in ASCII
  assert.equal(toMol(read2(W2)[0], 'Davidiin ¹C₄ – α′ Å', [[0, 1], [0, 2]], { orders: [1, 1], charges: [0, 0, 0] }).split('\n')[0], "Davidiin 1C4 - alpha' A");
  // every kind of correction has its place in the summary
  for (const k of Object.keys(strings.ja.fix)) assert.ok(FIX_ORDER.includes(k), k);
});

// ---- review 3 (2026-12-21; three reports, all samples synthetic) ----
const pd = (s, i, j) => Math.hypot(s.atoms[i].x - s.atoms[j].x, s.atoms[i].y - s.atoms[j].y, s.atoms[i].zc - s.atoms[j].zc);
const bo3 = (text, q = 0, m = 1) => { const s = parseCoordinates(text).structures[0], a = analyze(s); return { s, a, r: perceiveBondOrders(s.atoms, a.bonds, q, m) }; };

test('review 3: units (cube header, XYZ comment and route lines, AU and gold, energies with a.u.)', () => {
  // a table with a column of atomic numbers under "Cartesian coordinates (Angstrom)" is not a cube file
  const ch4 = one('Cartesian coordinates (Angstrom)\nIndex AtomicNo X Y Z\n1 6 0.000 0.000 0.000\n2 1 0.630 0.630 0.630\n3 1 -0.630 -0.630 0.630\n4 1 -0.630 0.630 -0.630\n5 1 0.630 -0.630 -0.630');
  assert.equal(ch4.atoms.length, 5); assert.equal(ch4.unit, 'angstrom');
  // a comment line "# ... (Bohr)" of an XYZ block holds for that block
  assert.equal(one('2\n# Cartesian coordinates (Bohr)\nH 0 0 0\nH 1.4 0 0').unit, 'bohr');
  // a comment after ! or # on an input line is not a unit
  assert.equal(one('#p HF/STO-3G Units=Ang\n\nH2\n\n0 1 ! Bohrs previously\nH 0 0 0\nH 0.74 0 0').unit, 'angstrom');
  assert.equal(one('! HF Angs\n# Units=AU\n* xyz 0 1\nH 0 0 0\nH 0.74 0 0\n*').unit, 'angstrom');
  // a unit on the route of a job with no atoms (Geom=AllCheck) does not hold for the next job
  const jobs = read2('%chk=h2.chk\n# HF/STO-3G\n\nA\n\n0 1\nH 0 0 0\nH 0.74 0 0\n\n--Link1--\n%chk=h2.chk\n# HF/STO-3G Geom=AllCheck Units=AU\n\n--Link1--\n# HF/STO-3G\n\nB\n\n0 1\nH 0 0 0\nH 0.74 0 0');
  assert.deepEqual(jobs.map(s => s.unit), ['angstrom', 'angstrom']);
  // the unit on the comment line of an XYZ block ("AU", "a.u.") holds for that block only
  for (const u of ['AU', 'a.u.']) assert.deepEqual(read2(`2\n${u}\nH 0 0 0\nH 1.4 0 0\n2\nH2\nH 0 0 0\nH 0.74 0 0`).map(s => s.unit), ['bohr', 'angstrom'], u);
  // [AU] or [a.u.] over a column of energies far from the atoms is not the unit of the coordinates
  for (const u of ['[AU]', '[a.u.]', '(a.u.)']) assert.equal(read2(`G (gas)\n${u}\nGB\n[kcal/mol]\n1\n-460.1324\n\nwater\n${W2}`).at(-1).unit, 'angstrom', u);
  assert.equal(read2('G (gas)\n[AU]\n-4.1E+2\n-4.2E+2\nH 0 0 0\nH 0.74 0 0')[0].unit, 'angstrom');
  // gold in capitals, and a.U. in mixed case, are not the atomic unit
  for (const t of ['GEOMETRY IN AU CLUSTER', 'Coordinates (a.U.)']) assert.ok(close(pd(read2(`${t}\nAu 0 0 0\nAu 2.88 0 0`)[0], 0, 1), 2.88), t);
  // "force field" in a title with the unit (Bohr) names the unit
  assert.equal(one('Force field optimized coordinates (Bohr)\nH 0 0 0\nH 1.4 0 0').unit, 'bohr');
  // a.u. of an energy carried to the line under its value is not the unit of the coordinates
  for (const t of ['Compound 2\nE = -76.408953\na.u.', 'Compound 2: -76.408953\n(a.u.)']) assert.equal(read2(`${t}\n${W2}`)[0].unit, 'angstrom', t);
  // headings that name the structure, atomic positions or the orientation with a.u. or atomic units
  for (const t of ['Optimized structure (atomic units)', 'Atomic positions (a.u.)', 'Standard orientation (a.u.)']) assert.equal(read2(`${t}\nO 0.0000 0.0000 0.2217\nH 0.0000 1.4309 -0.8866\nH 0.0000 -1.4309 -0.8866`)[0].unit, 'bohr', t);
  // a unit stated in a title: Units = nm, and a.u. of an energy that stays in the name
  assert.equal(plainTitle('Conformer 1, Units = nm', 'angstrom'), 'Conformer 1');
  assert.equal(plainTitle('Cluster (Units: pm)', 'angstrom'), 'Cluster');
  assert.equal(plainTitle('Conformer 1 (E = -460.12 a.u., coordinates in Bohr)', 'angstrom'), 'Conformer 1 (E = -460.12 a.u.)');
});

test('review 3: tables of values and titles with words of other tables', () => {
  // headings of quantities of each atom: not read even when the rows look like a molecule
  for (const t of ['Table S2. Relative energies (kcal mol-1)\nC1 12.3456 23.4567 34.5678\nC2 22.3456 33.4567 44.5678', 'NMR chemical shifts (ppm)\nH1 3.1000 3.2000 3.3000\nH2 3.5000 3.6000 3.7300']) {
    const r = parseCoordinates(t); assert.equal(r.structures.length, 0, t); assert.equal(r.unread.length, 2, t);
  }
  // a footnote sentence that mentions gradients does not take the H atom after it
  assert.equal(read2('O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\na) Analytical gradients were computed with tight convergence criteria.\nS 7\nH 0.0000 -0.7572 -0.4692')[0].atoms.length, 3);
  // an XYZ block whose count matches its rows is read under any comment
  assert.equal(one('2\nForce field.\nNa 0 0 0\nCl 8.0 0 0').atoms.length, 2);
  // a salt and a structure split by a page break under a title with NMR
  assert.equal(one('Pyridinium chloride (NMR)\nN 0.000 1.390 0.000\nC 1.200 0.700 0.000\nC 1.200 -0.700 0.000\nC 0.000 -1.390 0.000\nC -1.200 -0.700 0.000\nC -1.200 0.700 0.000\nH 0.000 2.410 0.000\nH 2.140 1.240 0.000\nH 2.140 -1.240 0.000\nH 0.000 -2.470 0.000\nH -2.140 -1.240 0.000\nH -2.140 1.240 0.000\nCl 0.000 4.500 0.000').atoms.length, 13);
  assert.equal(one('Conformer 1 (NMR)\nO -1.8000 0.0000 0.0000\nO 1.8000 0.0000 0.0000\nS12\nC -0.7000 0.0000 0.0000\nC 0.7000 0.0000 0.0000\nH -0.7000 1.0800 0.0000\nH 0.7000 -1.0800 0.0000').atoms.length, 6);
  // a short heading of forces with rows that make a molecule ("max gradient ... Hartree/Bohr"); Gaussian's forces are not read
  assert.equal(one(`Optimized geometry (Å); max gradient 0.00003 Hartree/Bohr\n${ETH2}`).atoms.length, 9);
  assert.equal(one(toXyz(one(W2), 'water, max force 1e-5 Hartree/Bohr')).atoms.length, 3);
  assert.equal(parseCoordinates('Center Atomic Forces (Hartrees/Bohr)\n1 8 0.000000000 0.000000000 0.000123456\n2 1 0.000000000 0.000087654 -0.000061728\n3 1 0.000000000 -0.000087654 -0.000061728').structures.length, 0);
});

test('review 3: rows (atomic numbers, ghost atoms, compound numbers, side by side, exponents, Gaussian atoms, UFF types, CI)', () => {
  // a column of atomic numbers: a coordinate without its leading zero, and the atom at the origin
  same(one('Index Element Atomic Number X Y Z\n1 O 8 0.0000 0.0000 0.1173\n2 H 1 .7572 0.0000 -0.4692\n3 H 1 -.7572 0.0000 -0.4692'), [['O', 0, 0, 0.1173], ['H', 0.7572, 0, -0.4692], ['H', -0.7572, 0, -0.4692]]);
  assert.equal(one('Index Element Atomic Number X Y Z\n1 O 8 0 0 0\n2 H 1 0.96 0 0\n3 H 1 -0.24 0.93 0').atoms.length, 3);
  // a ghost atom of an ORCA %coords block after an empty line under "coords"
  assert.equal(one('%coords\nctyp xyz\ncharge 0\nmult 1\ncoords\n\nH 0.0 0.0 0.0\nH 0.74 0.0 0.0\nHe: 3.0 0.0 0.0\nend\nend').atoms.length, 2);
  // compound numbers: 11 and 12 over molecules that are not bonded, and 12 and 13 with names
  assert.deepEqual(read2('11\nO 0.0 0.0 0.0\nH 0.96 0.0 0.0\nH -0.24 0.93 0.0\n\n12\nH 9.0 0.0 0.0\nH 9.74 0.0 0.0').map(s => s.atoms.length), [3, 2]);
  assert.deepEqual(read2('12\nwater\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n13\nethanol\nC 0.9524 1.5638 0.0000\nC -0.2332 0.6182 0.0000\nO 2.1497 0.7950 0.0000\nH 0.9103 2.2116 0.8826\nH 0.9103 2.2116 -0.8826\nH -1.1709 1.1781 0.0000\nH -0.2077 -0.0216 0.8818\nH -0.2077 -0.0216 -0.8818\nH 2.9011 1.3940 0.0000').map(s => s.name), ['water', 'ethanol']);
  // side by side: a D exponent with a minus sign of a PDF, and numbers joined by a minus sign, in the right column
  for (const t of ['O 0.0000 0.0000 0.1173\tO 5.0000 0.0000 1.173D\u221201\nH 0.0000 0.7572 -0.4692\tH 5.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\tH 5.0000 -0.7572 -0.4692',
    'O 0.0000 0.0000 0.1173\tO 5.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\tH 5.0000 0.7572-0.4692\nH 0.0000 -0.7572 -0.4692\tH 5.0000 -0.7572 -0.4692'])
    assert.deepEqual(read2(t).map(s => s.atoms.map(a => a.sym).join('')), ['OHH', 'OHH'], t);
  // a soft hyphen as the minus sign of an exponent
  assert.ok(close(one('O 0.0000 0.0000 1.173E\u00AD01\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692').atoms[0].zc, 0.1173));
  // "Charge = − 2" with a space after the sign
  assert.equal(one('Charge = \u2212 2\nMultiplicity = 1\nCarbonate\nC 0.0000 0.0000 0.0000\nO 1.2800 0.0000 0.0000\nO -0.6400 1.1085 0.0000\nO -0.6400 -1.1085 0.0000').charge, -2);
  // three numbers joined, the first negative
  same(one('O 0.000000 0.000000 0.117300\nH -1.2213000.8867000.889500\nH 0.000000 -0.757200 -0.469200'), [['O', 0, 0, 0.1173], ['H', -1.2213, 0.8867, 0.8895], ['H', 0, -0.7572, -0.4692]]);
  // Gaussian atoms with several parameters in parentheses
  const cd = one('#p HF/STO-3G\n\nCH2D2\n\n0 1\nC(Fragment=1) 0.0000 0.0000 0.0000\nH(Fragment=1,Iso=2) 0.6291 0.6291 0.6291\nH(Fragment=1,Iso=2) -0.6291 -0.6291 0.6291\nH(Fragment=1) -0.6291 0.6291 -0.6291\nH(Fragment=1) 0.6291 -0.6291 -0.6291');
  assert.equal(cd.atoms.length, 5);
  // UFF types H_ and C_R
  assert.equal(one('C_3 0.000 0.000 0.000\nH_ 1.090 0.000 0.000\nC_R 0.000 1.500 0.000\nO_3 -1.400 -0.300 0.000').atoms.length, 4);
  // CI (Cl with a capital I) is read as a carbon atom name, with a note
  const ci = parseCoordinates('C 0.0000 0.0000 0.0000\nCI 0.0000 0.0000 1.7800\nH 1.0300 0.0000 -0.3600\nH -0.5150 0.8920 -0.3600\nH -0.5150 -0.8920 -0.3600');
  assert.ok(ci.notices.some(n => n.kind === 'ciName' && n.structure === 0));
  assert.equal(typeof strings.ja.warnCiName, 'function'); assert.equal(typeof strings.en.warnCiName, 'function');
});

test('review 3: file formats (cube, CIF, PDB, CML, MOL2, MOL radicals, empty records)', () => {
  // CIF: IN1 and YB1 with the formula
  const cif = (lab, f) => `data_x\n_chemical_formula_sum 'Cl3 ${f}'\nloop_\n_atom_site_label\n_atom_site_Cartn_x\n_atom_site_Cartn_y\n_atom_site_Cartn_z\n${lab} 0 0 0\nCL1 2.3 0 0\nCL2 -1.15 2.0 0\nCL3 -1.15 -2.0 0`;
  assert.equal(one(cif('IN1', 'In')).atoms[0].sym, 'In'); assert.equal(one(cif('YB1', 'Yb')).atoms[0].sym, 'Yb');
  // PDB: an element with its charge in one item ("S1+", "Ca2+"), a blank occupancy with a segment identifier
  const s1 = one('HETATM 1 SI LIG A 1 0.000 0.000 0.000 S1+'); assert.equal(s1.atoms[0].sym, 'S'); assert.equal(s1.charge, 1);
  assert.equal(one('HETATM 1 CA LIG A 1 0.000 0.000 0.000 C1-\nHETATM 2 O LIG A 1 1.400 0.000 0.000 O').atoms[0].sym, 'C');
  assert.deepEqual(one('ATOM      1  O   TIP3    1       0.000   0.000   0.117        0.00      W   \nATOM      2  H1  TIP3    1       0.000   0.757  -0.469        0.00      W   \nATOM      3  H2  TIP3    1       0.000  -0.757  -0.469        0.00      W   \nEND').atoms.map(a => a.sym), ['O', 'H', 'H']);
  // CML: atomID and formalCharge lists that do not match the atoms; a ">" in a quoted value
  assert.equal(parseCoordinates('<molecule><atomArray atomID="a1 a2" elementType="O H" x3="0 0.97" y3="0 0" z3="0 0" formalCharge="-1"/></molecule>').structures.length, 0);
  const t = one('<cml><molecule title="1a -> 1b" formalCharge="-1" spinMultiplicity="2">\n  <atomArray elementType="O H" x3="0.0 0.0" y3="0.0 0.0" z3="0.0 0.96"/>\n</molecule></cml>');
  assert.deepEqual([t.name, t.charge, t.mult], ['1a -> 1b', -1, 2]);
  // MOL2: AMBER ions (type Na+, name NA+ or residue NA1); names that start with # or @
  const mol2 = rows => `@<TRIPOS>MOLECULE\nsalt\n${rows.length} 0 0 0 0\nSMALL\nNO_CHARGES\n@<TRIPOS>ATOM\n${rows.join('\n')}\n`;
  assert.deepEqual(one(mol2(['1 NA 0.000 0.000 0.000 Na+ 1 NA1 1.0000', '2 CL 2.800 0.000 0.000 Cl- 2 CL1 -1.0000'])).atoms.map(a => a.sym), ['Na', 'Cl']);
  assert.deepEqual(one(mol2([' 1 NA+ 0.0000 0.0000 0.0000 Na+ 1 NA+ 1.0000'])).atoms.map(a => a.sym), ['Na']);
  const w = one(W2), wb = analyze(w).bonds, wr = perceiveBondOrders(w.atoms, wb, 0, 1);
  for (const n of ['#1', '@1']) { const back = one(toMol2(w, n, wb, wr)); assert.equal(back.atoms.length, 3, n); assert.equal(back.declared, 3, n); }
  // MOL: RAD=0 and M  RAD with 0 are no radicals
  const v3 = 'w\n  made\n\n  0  0  0     0  0            999 V3000\nM  V30 BEGIN CTAB\nM  V30 COUNTS 3 2 0 0 0\nM  V30 BEGIN ATOM\nM  V30 1 O 0 0 0.1173 0 RAD=0\nM  V30 2 H 0 0.7572 -0.4692 0\nM  V30 3 H 0 -0.7572 -0.4692 0\nM  V30 END ATOM\nM  V30 BEGIN BOND\nM  V30 1 1 1 2\nM  V30 2 1 1 3\nM  V30 END BOND\nM  V30 END CTAB\nM  END\n';
  const rv = one(v3), ra = analyze(rv), rr = perceiveBondOrders(rv.atoms, ra.bonds, 0, 1);
  assert.equal(rv.input.radicals, undefined); assert.equal(checkInputBonds(ra.bonds, rv.input, rr, 0, rv.atoms), null);
  // an empty record before a record with radicals: the notice points to the structure read
  const rec = (n, atoms, extra) => `r${n}\n  made\n\n${String(atoms.length).padStart(3)}  0  0  0  0  0  0  0  0  0999 V2000\n${atoms.map(([e, x]) => `${x.toFixed(4).padStart(10)}    0.0000    0.0000 ${e.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`).join('\n')}${atoms.length ? '\n' : ''}${extra}M  END\n$$$$\n`;
  const sdf = parseCoordinates(rec(1, [], '') + rec(2, [['C', 0], ['C', 3]], 'M  RAD  2   1   2   2   2\n'));
  assert.equal(sdf.structures.length, 1); assert.ok(sdf.notices.filter(n => n.structure != null).every(n => n.structure === 0));
  // a Gaussian fchk file is not read
  assert.equal(parseCoordinates('water\nSP RHF STO-3G\nNumber of atoms I 3\nAtomic numbers I N= 3\n 8 1 1\nCurrent cartesian coordinates R N= 9\n 0.0 0.0 0.2 0.0 1.4 -0.9\n 0.0 -1.4 -0.9').structures.length, 0);
});

test('review 3: bond orders (charged carbons, halonium, carbocations, SF6 and PF6-, ions only)', () => {
  // -C≡C-CH2-N+≡C-: the acetylide carries the net charge
  const iso = bo3('C -2.6600 0.0000 0.0000\nC -1.4600 0.0000 0.0000\nC 0.0000 0.0000 0.0000\nN 0.4800 1.3600 0.0000\nC 0.8600 2.4400 0.0000\nH 0.3600 -0.5100 0.8900\nH 0.3600 -0.5100 -0.8900', -1);
  assert.equal(iso.r.ok, true); assert.deepEqual(iso.r.charges, [-1, 0, 0, 1, -1, 0, 0]);
  // naphthalene without two H atoms is not a chain of C+ and C-
  assert.equal(bo3('C 2.27793 1.10373 -0.04589\nC 2.51745 -0.26443 0.04298\nC 1.44663 -1.15876 0.08825\nC 0.12168 -0.69505 0.04514\nC -0.96697 -1.5812 0.08972\nC -2.27793 -1.10373 0.04588\nC -2.51745 0.26443 -0.04298\nC -1.44663 1.15876 -0.08826\nC -0.12168 0.69505 -0.04516\nC 0.96697 1.5812 -0.08972\nH 3.53768 -0.63735 0.07718\nH -0.79976 -2.65359 0.15919\nH -3.11083 -1.80098 0.08119\nH -3.53769 0.63734 -0.07717\nH -1.65367 2.22418 -0.15768\nH 0.79977 2.65359 -0.15916').r.ok, false);
  // F-I+-F and [Ph-I-F]+: the charge on I
  const fif = bo3('I 0 0 0\nF 1.90 0 0\nF 0 1.90 0', 1); assert.deepEqual([fif.r.ok, fif.r.charges], [true, [1, 0, 0]]);
  const phif = bo3('C 1.390 0.000 0.000\nC 0.695 1.204 0.000\nC -0.695 1.204 0.000\nC -1.390 0.000 0.000\nC -0.695 -1.204 0.000\nC 0.695 -1.204 0.000\nH 1.235 2.140 0.000\nH -1.235 2.140 0.000\nH -2.470 0.000 0.000\nH -1.235 -2.140 0.000\nH 1.235 -2.140 0.000\nI 3.490 0.000 0.000\nF 3.490 1.950 0.000', 1);
  assert.equal(phif.r.ok, true); assert.equal(phif.r.charges[11], 1); assert.ok(phif.r.charges.every((q, i) => i === 11 || q === 0));
  // a tetrahedral carbon that lost an H is not C+; a planar one is
  assert.equal(bo3('C 0.0000 0.0000 0.0000\nO 1.4300 0.0000 0.0000\nC -0.5067 1.2411 0.7165\nC -0.5067 -1.2411 0.7165\nH 1.7500 0.9045 0.0000\nH -1.5967 1.2411 0.7165\nH -0.1433 2.1311 0.1950\nH -0.1433 1.2411 1.7450\nH -1.5967 -1.2411 0.7165\nH -0.1433 -2.1311 0.1950\nH -0.1433 -1.2411 1.7450', 1).r.ok, false);
  assert.equal(bo3('C 0 0 0\nC 1.5 0 0\nC -0.75 1.299 0\nC -0.75 -1.299 0\nH 1.9 1.0 0\nH 1.9 -0.5 0.87\nH 1.9 -0.5 -0.87\nH -0.3 2.3 0\nH -1.84 1.3 0\nH -1.2 1.0 0.95\nH -0.3 -2.3 0\nH -1.84 -1.3 0\nH -1.2 -1.0 0.95', 1).r.ok, true);
  // SF6 is assigned (six single bonds); PF6- is not covered
  const oct = c => `${c} 0 0 0\nF -1.57 0 0\nF 1.57 0 0\nF 0 -1.57 0\nF 0 1.57 0\nF 0 0 -1.57\nF 0 0 1.57`;
  const sf6 = bo3(oct('S')); assert.deepEqual([sf6.r.ok, sf6.r.orders, sf6.r.charges], [true, [1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0]]);
  assert.equal(bo3(oct('P'), -1).r.reason, 'valence');
  // ions only: an open shell is named before odd electrons
  assert.equal(perceiveBondOrders([{ sym: 'Cl', z: 17, x: 0, y: 0, zc: 0 }], [], 0, 2).reason, 'openShell');
  // K+ and O- written with a K-O bond: another form of the carboxylate is not a contradiction
  const kf = ['potassium formate', '  made', '', '  5  4  0  0  0  0  0  0  0  0999 V2000', '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0', '   -0.6200    1.0739    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0', '    1.2600    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0', '   -0.5500   -0.9500    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0', '   -2.8000    2.2000    0.0000 K   0  0  0  0  0  0  0  0  0  0  0  0', '  1  2  1  0', '  1  3  2  0', '  1  4  1  0', '  2  5  1  0', 'M  CHG  2   2  -1   5   1', 'M  END', ''].join('\n');
  const k = bo3(kf); assert.equal(k.r.ok, true); assert.equal(checkInputBonds(k.a.bonds, k.s.input, k.r, 0, k.s.atoms), null);
});

test('review 3: written titles and texts', () => {
  // MOL2 title without a leading # or @; ASCII titles with µ and ∆
  assert.equal(toMol2(one(W2), '#1', analyze(one(W2)).bonds, perceiveBondOrders(one(W2).atoms, analyze(one(W2)).bonds, 0, 1)).split('\n')[1], '1');
  assert.equal(toMol(one(W2), '\u2206G 5 \u00B5M', [[0, 1], [0, 2]], { orders: [1, 1], charges: [0, 0, 0] }).split('\n')[0], 'DeltaG 5 muM');
  // the checks and the MOL2 note as the page says them
  assert.match(strings.en.check1, /closer than 0\.5 Å are not bonded/); assert.match(strings.en.mol2Note, /may not be read/);
  assert.ok(!/fchk/i.test(strings.ja.read2 + strings.en.read2));
});

test('review 3 (benchmark): tables under long headings, a page number in a structure, rows of excited states', () => {
  // a long heading of NBO values and a heading of charges over a line of column names: not read
  assert.equal(parseCoordinates('Table S4. NBO analysis of the chosen bonds of compound 2\nOccupation % s % p\nP–N 1.95\nP 30.10 18.00 81.00 0.40\nN 69.90 25.00 74.00 0.70').structures.length, 0);
  assert.equal(parseCoordinates('Table S5. Natural charges of key atoms\n1a 2a 3a\nN1 -1.916 -1.919 -1.909\nN2 -1.912 -1.918 -1.906').structures.length, 0);
  // a page number after an empty line inside a structure of two molecules (a transition state): one structure
  const w2 = W2.split('\n').map(l => l.replace(/^(\S+) (\S+)/, (m, e, x) => `${e} ${(+x + 3).toFixed(4)}`)).join('\n');
  assert.equal(one(`TS1\n${W2}\n\n2\n${w2}`).atoms.length, 6);
  // a row of a table of excited states (number, wavelength, wavenumber, oscillator strength) is no atom
  assert.equal(parseCoordinates('1  320.4636796 31204.7843  1.2752').structures.length, 0);
});

test('a table of several structures side by side with one column of elements is read as one structure per set of X, Y, Z', () => {
  // ethanol and the same atoms moved by (5, 0, 0) and mirrored in x: three sets of X, Y, Z after the element
  const rows = ETH2.split('\n').map(l => { const [e, x, y, z] = l.split(' '); return [e, x, y, z, (+x + 5).toFixed(4), y, z, (-x).toFixed(4), y, z].join(' '); });
  const head = 'Table S1. Conformers of ethanol\nAtom conf_1 conf_2 conf_3\nX (Å) Y (Å) Z (Å) X (Å) Y (Å) Z (Å) X (Å) Y (Å) Z (Å)';
  for (const text of [`${head}\n${rows.join('\n')}`,
    // copied without line breaks, with the line of a page between the rows
    `${head}\n${rows.slice(0, 5).join('\n')}\n\nDownloaded from the publisher on 1 January 2026\nS12\n${rows.slice(5).join('\n')}`.replace(/\n+/g, ' '),
    // the names on a line of their own over "Atom" (pdftotext -layout)
    `      conf_1      conf_2      conf_3\n Atom\n   X (Å)  Y (Å)  Z (Å)  X (Å)  Y (Å)  Z (Å)  X (Å)  Y (Å)  Z (Å)\n${rows.map(r => ' ' + r.replace(/ /g, '    ')).join('\n')}`]) {
    const r = parseCoordinates(text), s = r.structures;
    assert.deepEqual(s.map(x => x.name), ['conf_1', 'conf_2', 'conf_3'], text.slice(0, 40));
    assert.deepEqual(s.map(x => x.atoms.length), [9, 9, 9]);
    assert.equal(s[1].atoms[0].x, -0.0476 + 5); assert.equal(s[2].atoms[2].x, -1.1497); assert.equal(s[0].atoms[8].y, 0.394);
    assert.ok(r.fixes.some(f => f.kind === 'structureColumns'));
  }
  // without names: (1), (2), (3); the rows numbered as in the input
  const s = parseCoordinates(rows.join('\n')).structures;
  assert.deepEqual(s.map(x => [x.name, x.from, x.to]), [['(1)', 1, 9], ['(2)', 1, 9], ['(3)', 1, 9]]);
  // a set of three values that does not place the atoms as a molecule (forces after the coordinates): not split
  const forces = ETH2.split('\n').map((l, i) => `${l} 0.00${i}1 -0.00${i}2 0.00${i}3`).join('\n');
  assert.equal(parseCoordinates(forces).structures.length, 1);
  // two rows only: not split
  assert.equal(parseCoordinates(rows.slice(0, 2).join('\n')).structures.length <= 1, true);
  // two tables one after another: the heading or the names of the second table end the first (review of PR 229)
  const W = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]];
  const tab = d => W.map(([e, x, y, z]) => [e, ...[x + d, y, z, x + d + 5, y, z].map(v => v.toFixed(4))].join(' ')).join('\n');
  for (const sep of ['Atom w3 w4', 'w3 w4']) {
    assert.deepEqual(parseCoordinates(`Atom w1 w2\n${tab(0)}\n${sep}\n${tab(10)}`).structures.map(x => [x.name, x.atoms.length]), [['w1', 3], ['w2', 3], ['w3', 3], ['w4', 3]], sep);
  }
  // a page break inside one table does not end it
  assert.deepEqual(parseCoordinates(`Atom w1 w2\n${tab(0).split('\n').slice(0, 2).join('\n')}\nS12\nSupporting Information\n${tab(0).split('\n')[2]}`).structures.map(x => x.atoms.length), [3, 3]);
});

test('a copy without line breaks whose second page is copied column by column (symbols, then X, Y and Z values)', () => {
  const a = ETH2.split('\n').map(l => l.split(' ')), rest = a.slice(5);
  const first = a.slice(0, 5).map(r => r.join('   ')).join(' ');
  const cols = [1, 2, 3].map(c => rest.map(r => r[c]).join('      ')).join('      ');
  // the year of the line of the publisher takes the first symbol ("2026H")
  for (const glue of ['', ' ']) {
    const text = `Table S3. Ethanol  Energy = -155.03 a.u.  ${first} Downloaded from the publisher on 1 January 2026${glue}${rest.map(r => r[0]).join('          ')}          ${cols}`;
    const s = one(text);
    assert.deepEqual(s.atoms.map(x => [x.sym, x.x, x.y, x.zc]), a.map(r => [r[0], +r[1], +r[2], +r[3]]));
  }
  // the numbers must be three for each symbol
  assert.ok(!parseCoordinates(`Ethanol ${first} H H H H ${rest.map(r => r[1]).join(' ')}`).structures.some(s => s.atoms.length > 5));
});

test('a Gaussian table copied with a page line glued to a center number, and a page written twice', () => {
  const Z = { C: 6, O: 8, H: 1 }, a = ETH2.split('\n').map(l => l.split(' '));
  const rows = a.map((r, i) => [String(i + 1), String(Z[r[0]]), '0', r[1], r[2], r[3]]);
  const want = a.map(r => [r[0], +r[1], +r[2], +r[3]]);
  const atoms = s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc]);
  const foot = 'Downloaded from the publisher by guest on 21 December 2026';
  const head = 'Table S5. Cartesian coordinates of ethanol at B3LYP/6-31G(d).  EtOH-1 Standard Orientation (Ångstroms) Center Number Atomic Number Atomic Type X Y Z';
  // Chrome: one line; the year of the line of the publisher takes the next center number ("20267")
  const chrome = `${head} ${rows.slice(0, 6).flat().join(' ')} ${foot}${rows.slice(6).flat().join(' ')}`;
  const r1 = parseCoordinates(chrome);
  assert.equal(r1.structures.length, 1); assert.deepEqual(atoms(r1.structures[0]), want); assert.equal(r1.structures[0].name, 'EtOH-1');
  // a number that ends in the next center number after fewer than four other digits is not taken for it
  assert.notEqual(parseCoordinates(`${head} ${rows.slice(0, 6).flat().join(' ')} ${rows.slice(6).flat().join(' ').replace(/^7/, '447')}`).structures[0]?.atoms.length, 9);
  // Acrobat: one value per line, a minus sign on a line of its own; after the line of the publisher each value is
  // written twice ("7", "7", ..., "-", "-1.20771.2077")
  const one = v => v.startsWith('-') ? ['-', v.slice(1)] : [v];
  const twice = v => v.startsWith('-') ? ['-', `${v}${v.slice(1)}`] : [v, v];
  const acrobat = ['EtOH-1 Standard Orientation (Ångstroms)', 'Center', 'Number', 'Atomic', 'Number', 'Atomic', 'Type', 'X', 'Y', 'Z',
    ...rows.slice(0, 6).flat().flatMap(one), foot, ...rows.slice(6).flat().flatMap(twice)].join('\n');
  const r2 = parseCoordinates(acrobat);
  assert.equal(r2.structures.length, 1, acrobat); assert.deepEqual(atoms(r2.structures[0]), want);
  assert.ok(['doubled', 'minusLine', 'gaussianRows'].every(k => r2.fixes.some(f => f.kind === k)));
  // the line of the publisher, cut at the edge of the page, is not the name
  const layout = parseCoordinates(`${foot.slice(0, -1)}\nEtOH-2            Standard Orientation (Ångstroms)\n${rows.map(r => r.join('  ')).join('\n')}`);
  assert.equal(layout.structures[0].name, 'EtOH-2');
  assert.equal(parseCoordinates(`${foot.slice(0, -1)}\n${rows.map(r => r.join('  ')).join('\n')}`).structures[0].name, '');
});

test('minus signs set apart from their numbers: left at the end of a line, or lost with the space before the number', () => {
  // two atoms on each row of the table; the signs of the PDF stand in a column of their own
  const a = ETH2.split('\n').map(l => l.split(' ')).map(([e, x, y, z]) => [e, (+x - 1).toFixed(6), (+y).toFixed(6), (+z + 0.5).toFixed(6)]);
  const want = a.map(([e, x, y, z]) => [e, +x, +y, +z]).sort().join(';');
  const got = r => r.structures.flatMap(s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc])).sort().join(';');
  const head = 'Table S14. Atomic coordinates (Å) of 1a-6 obtained at the B3LYP-D3(BJ)/6-31G(d) level of theory.';
  const rows = []; for (let i = 0; i < a.length; i += 2) rows.push(a.slice(i, i + 2));
  // Acrobat: a sign at the end of a line, its number on the next line; a sign alone on a line
  const acro = rows.map(r => r.map(c => c.join(' ')).join(' ')).join('\n').replace(/ -/g, ' -\n').replace(/\n-\n?(?=\d)/g, '\n-\n');
  const r1 = parseCoordinates(`${head}\n${acro}`);
  assert.equal(got(r1), want, acro); assert.equal(r1.structures.length, 1); assert.ok(r1.fixes.some(f => f.kind === 'minusLine'));
  // Chrome: the sign and the space before it are gone ("C 2.1174021.078008", "O0.554156")
  const chrome = `${head} ${rows.map(r => r.map(c => c.join(' ')).join(' ')).join(' ').replace(/ -/g, '')}`;
  const r2 = parseCoordinates(chrome);
  assert.equal(got(r2), want, chrome); assert.ok(r2.fixes.some(f => f.kind === 'minusLost'));
  // numbers with different numbers of decimals are not cut
  assert.ok(!parseCoordinates(`${head} C 1.21.3 0.5 O 0.2531.2 2.1 H 1.10.4 0.33 C 2.20.1 1.0`).fixes.some(f => f.kind === 'minusLost'));
  // a long run of digits and points (text extracted from a PDF) is passed over quickly
  const t0 = cpuMs(); parseCoordinates(`C ${'12.'.repeat(40)}x ${'1.2'.repeat(3)} O0.1.2.3.4.5.6.7.8.9.0.1.2.3.4.5.6.7.8.9.0.1.2.3.4.5x ${'0.123456'.repeat(5)}`);
  assert.ok(cpuMs() - t0 < 1000);
});

test('a lanthanide is drawn in contact with the atoms coordinated to it, not with the atoms behind them', () => {
  // La3+ with a sulfonate O (La-O 2.50 Å, La-O-S 130°: the S is 3.61 Å away, within 1.2 x the sum of the radii) and two waters
  const xyz = `La 0 0 0
O 2.5 0 0
S 3.432 1.111 0
O 3.832 1.644 1.211
O 3.832 1.644 -1.211
C 4.494 -0.305 0
O -2.5 0 0
H -3.1 0.75 0
H -3.1 -0.75 0
O 0 2.5 0
H 0.75 3.1 0
H -0.75 3.1 0`;
  for (const metal of ['La', 'Y', 'Eu', 'Lu']) {
    const s = parseCoordinates(xyz.replace('La', metal)).structures[0], a = analyze(s);
    const withMetal = list => list.filter(p => p.includes(0)).map(p => s.atoms[p[0] || p[1]].sym + (p[0] || p[1])).sort();
    assert.deepEqual(withMetal(a.bonds), [], metal);
    assert.deepEqual(withMetal(a.contacts), ['O1', 'O6', 'O9'], metal);
    assert.equal(a.isolated.length, 0);
    // its charge is not fixed (Eu2+, Ce4+): no bond orders, and no MOL or SDF
    assert.equal(perceiveBondOrders(s.atoms, a.bonds, 1, 1).ok, false);
  }
});

test('a Gaussian table of center number, atomic number and X, Y, Z in two columns of a page', () => {
  const Z = { C: 6, O: 8, H: 1 }, a = ETH2.split('\n').map(l => l.split(' ')).map(([e, x, y, z]) => [e, (+x - 0.5).toFixed(6), (+y + 0.25).toFixed(6), (+z - 0.125).toFixed(6)]);
  const want = a.map(([e, x, y, z]) => [e, +x, +y, +z]), atoms = s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc]);
  const rows = a.map(([e, x, y, z], i) => [i + 1, Z[e], x, y, z].join(' ')), half = 5;
  const pairs = rows.slice(0, half).map((r, i) => rows[half + i] ? `${r} ${rows[half + i]}` : r);
  const head = 'Table S7. Cartesian coordinates of all conformers of Isomer 2-1';
  // Acrobat: the column headings broken over lines, a row of two atoms per line, the line of the publisher at the side
  const acrobat = `${head}\nCenter\nNumber\nAtomic\nNumber\nX Y Z Center\nNumber\nAtomic\nNumber\nX Y Z\n${pairs.slice(0, 3).join('\n')}\nDownloaded from pubs.example.org/journal/\n${pairs.slice(3).join('\n')}`;
  // Chrome: all in one line, with no space before the minus signs ("6-0.547600 0.813800-0.125000")
  const chrome = `${head} Center Number Atomic Number X Y Z Center Number Atomic Number X Y Z ${pairs.join(' ').replace(/ -/g, '-')}`;
  for (const [text, kind] of [[acrobat, 'sideBySide'], [chrome, 'centerRows']]) {
    const r = parseCoordinates(text);
    assert.equal(r.structures.length, 1, text); assert.deepEqual(atoms(r.structures[0]), want, text);
    assert.equal(r.structures[0].name, head); assert.ok(r.fixes.some(f => f.kind === kind), kind);
  }
  // two tables in one line: each in the order of its own center numbers
  const r = parseCoordinates(`${chrome} ${chrome.replace('S7', 'S8')}`);
  assert.deepEqual(r.structures.map(s => s.atoms.length), [9, 9]); assert.deepEqual(atoms(r.structures[1]), want);
  // two tables in one line, each under its own heading and unit
  const bohr = inBohr(a.map(([e, ...v]) => [e, ...v.map(Number)])).map(([e, ...v], i) => [i + 1, Z[e], ...v.map(x => x.toFixed(6))].join(' '));
  const chromeBohr = chrome.replace('S7. Cartesian coordinates', 'S8. Cartesian coordinates (Bohr)').replace(pairs.join(' ').replace(/ -/g, '-'), rows.slice(0, half).map((r, i) => [bohr[i], bohr[half + i]].filter(Boolean).join(' ')).join(' ').replace(/ -/g, '-'));
  const u = parseCoordinates(`${chrome} ${chromeBohr}`).structures;
  assert.deepEqual(u.map(s => [s.name.slice(0, 9), s.unit]), [['Table S7.', 'angstrom'], ['Table S8.', 'bohr']]);
  assert.ok(Math.abs(u[1].atoms[0].x - want[0][1]) < 1e-6);
  // the unit given in the column headings
  const v = parseCoordinates(chromeBohr.replace('S8. Cartesian coordinates (Bohr)', 'S7. Cartesian coordinates').replace('X Y Z Center Number Atomic Number X Y Z', 'X (Bohr) Y (Bohr) Z (Bohr) Center Number Atomic Number X (Bohr) Y (Bohr) Z (Bohr)')).structures[0];
  assert.deepEqual([v.name, v.unit], [head, 'bohr']); assert.ok(Math.abs(v.atoms[0].x - want[0][1]) < 1e-6);
  // rows of atomic number and atomic type run on ("6 1 x y z 8 1 x y z"), not numbered 1 to n: Gaussian rows as before
  const gt = '6 1 0.000 0.000 0.000 8 1 1.400 0.000 0.000\n1 0 1.000 1.000 0.000 1 0 2.000 1.000 0.000\n1 0 1.000 -1.000 0.000 1 0 2.000 -1.000 0.000';
  assert.deepEqual(parseCoordinates(gt).structures.map(s => s.atoms.map(x => x.sym).join('')), ['COHHHH']);
  // numbers in a line that are not such rows are left as they are ("Isomer 1-1", a paragraph with a few values)
  const prose = 'The energies of 1-1 and 1-2 were 0.123456 and 0.234567 kcal/mol. ' + 'Isomer 1-1 is lower. '.repeat(10);
  assert.equal(parseCoordinates(prose).structures.length, 0);
});

test('values in Bohr under a heading in Å are reported; a year joined to the symbol of the next atom is split', () => {
  const a = ETH2.split('\n').map(l => l.split(' ')), inBohr = a.map(([e, x, y, z]) => [e, (x / BOHR).toFixed(6), (y / BOHR).toFixed(6), (z / BOHR).toFixed(6)]);
  const head = 'Energy minimized coordinates of 2b at the basis set def-SVP for all atoms (Å).';
  const r = parseCoordinates(`${head}\n${inBohr.map(c => c.join(' ')).join('\n')}`).structures[0];
  assert.equal(r.unit, 'angstrom'); assert.equal(analyze(r).looksBohr, true);
  const b = parseCoordinates(`${head}\n${inBohr.map(c => c.join(' ')).join('\n')}`, { unit: 'bohr' }).structures[0];
  assert.equal(analyze(b).looksBohr, false); assert.equal(analyze(b).isolated.length, 0);
  assert.equal(analyze(parseCoordinates(`${head}\n${ETH2}`).structures[0]).looksBohr, false);
  // atoms far apart in Å and in Bohr: not reported
  assert.equal(analyze(parseCoordinates('C 0 0 0\nC 5 0 0\nC 0 5 0\nC 0 0 5').structures[0]).looksBohr, false);
  // Chrome: one line, with the line of the publisher between atoms and its year joined to the next symbol
  const foot = 'Downloaded from the publisher on 1 January 2026';
  const two = [...a, ...a.map(([e, x, y, z]) => [e, (+x + 8).toFixed(4), y, z])];
  const line = `${head} Atom X Y Z ${two.slice(0, 4).map(c => c.join(' ')).join(' ')} ${foot}${two.slice(4).map(c => c.join(' ')).join(' ')}`;
  const c = parseCoordinates(line).structures.flatMap(s => s.atoms);
  assert.deepEqual(c.map(x => [x.sym, x.x, x.y, x.zc]), two.map(([e, x, y, z]) => [e, +x, +y, +z]));
});

test('a structure in one line, with column headings after the title and a page number joined to the year of the publisher', () => {
  // benzene, split by the line of the publisher after the seventh atom
  const two = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.000000']));
  const head = 'Table S8. Calculated orientation for intermediate R5 (E = -2105.017847 hartree). Atomic Coordinates (Angstroms) Name X Y Z';
  const line = `${head} ${two.slice(0, 7).map(c => c.join(' ')).join(' ')} Downloaded from the publisher by a reader on 1 January 2026S21  ${two.slice(7).map(c => c.join(' ')).join(' ')}`;
  const r = parseCoordinates(line).structures;
  assert.deepEqual(r.map(s => [s.name, s.atoms.length]), [['Table S8. Calculated orientation for intermediate R5', 12]]);
});

test('structures set in two columns per page and copied row by row are put back in column order', () => {
  const a = ETH2.split('\n').map(l => l.split(' '));
  const conf = k => a.map(r => [r[0], (+r[1] + 5 * k).toFixed(4), r[2], r[3]]);
  const cells = [0, 1, 2].flatMap(k => [[`conf-${k + 1}`], ...conf(k)]);
  // pages of 8 rows: cells 0-7 in the left column and 8-15 in the right column of the first page, then 16-22 and 23-29
  const pages = [cells.slice(0, 16), cells.slice(16)], rowMajor = p => { const h = Math.ceil(p.length / 2), o = []; for (let i = 0; i < h; i++) { o.push(p[i]); if (p[h + i]) o.push(p[h + i]); } return o; };
  const foot = 'Downloaded from the publisher on 1 January 2026';
  const chrome = `Table S20. Cartesian coordinates  ${pages.map(p => rowMajor(p).map(c => c.join(' ')).join('  ')).join(`  ${foot}S12  `)}`;
  const acrobat = `Table S20. Cartesian coordinates\n${pages.map(p => rowMajor(p).flat().join('\n')).join(` ${foot}\nS12\n`)}`;
  for (const text of [chrome, acrobat]) {
    const r = parseCoordinates(text);
    assert.deepEqual(r.structures.map(s => s.name), ['conf-1', 'conf-2', 'conf-3'], text.slice(0, 60));
    r.structures.forEach((s, k) => assert.deepEqual(s.atoms.map(x => [x.sym, x.x, x.y, x.zc]), conf(k).map(c => [c[0], +c[1], +c[2], +c[3]])));
    assert.ok(r.fixes.some(f => f.kind === 'twoColumns'));
  }
  // a selection that starts in the right column of the third row: the atoms of the left column it took come out as a
  // structure of their own
  const part = `${rowMajor(pages[0]).slice(5).map(c => c.join(' ')).join('  ')}  ${foot}S12  ${rowMajor(pages[1]).map(c => c.join(' ')).join('  ')}`;
  const p = parseCoordinates(part).structures;
  assert.deepEqual(p.map(s => [s.name, s.atoms.length]), [['', 5], ['conf-2', 9], ['conf-3', 9]]);
  assert.deepEqual(p[1].atoms.map(x => [x.sym, x.x, x.y, x.zc]), conf(1).map(c => [c[0], +c[1], +c[2], +c[3]]));
  // the same structures run on in their own order: read as they are
  const r = parseCoordinates(cells.map(c => c.join(' ')).join('  '));
  assert.deepEqual(r.structures.map(s => s.atoms.length), [9, 9, 9]);
  assert.ok(!r.fixes.some(f => f.kind === 'twoColumns'));
});

test('rows of a Gaussian orientation table copied out of their lines are put back by their center numbers', () => {
  const Z = { C: 6, O: 8, H: 1 }, a = ETH2.split('\n').map(l => l.split(' '));
  const rows = a.map((r, i) => [i + 1, Z[r[0]], 0, r[1], r[2], r[3]].map(String));
  const head = 'Table S5. Standard orientation of ethanol.\nCenter Number Atomic Number Atomic Type Coordinates (Angstroms) X Y Z';
  const want = a.map(r => [r[0], +r[1], +r[2], +r[3]]);
  const atoms = s => s.atoms.map(x => [x.sym, x.x, x.y, x.zc]);
  // run on in one line, with the line of the publisher and a page number between rows (a copy from Chrome)
  const chrome = `${head} ${rows.slice(0, 4).map(r => r.join(' ')).join(' ')} Downloaded from the publisher on 1 January 2026S12  ${rows.slice(4).map(r => r.join(' ')).join(' ')}`.replace(/\n/g, ' ');
  // one value per line, the line of the publisher after a value (a copy from Acrobat)
  const acrobat = `${head.replace(/ /g, '\n')}\n${rows.slice(0, 4).flat().join('\n')} Downloaded from the publisher on 1 January 2026\nS12\n${rows.slice(4).flat().join('\n')}`;
  for (const text of [chrome, acrobat]) {
    const r = parseCoordinates(text);
    assert.equal(r.structures.length, 1, text.slice(0, 60));
    assert.deepEqual(atoms(r.structures[0]), want);
    assert.ok(r.fixes.some(f => f.kind === 'gaussianRows'));
    assert.equal(r.notices.filter(x => x.kind === 'missingCenters').length, 0);
  }
  // a missing center number is reported, in rows on lines of their own too
  const gap = rows.filter(r => r[0] !== '4');
  for (const text of [`${head}\n${gap.map(r => r.join(' ')).join('\n')}`, `${head}\n${gap.flat().join('\n')}`]) {
    const r = parseCoordinates(text);
    assert.equal(r.structures[0].atoms.length, 8);
    assert.deepEqual(r.notices.filter(x => x.kind === 'missingCenters').map(x => x.text), ['4']);
  }
  // rows on lines of their own are read as before
  assert.ok(!parseCoordinates(`${head}\n${rows.map(r => r.join(' ')).join('\n')}`).fixes.some(f => f.kind === 'gaussianRows'));
});

test('a table copied page by page as a column of symbols, then of x, y and z, with minus signs in place of spaces', () => {
  // benzene tilted out of the plane; the first page row by row, the second as columns with the page number between y and z
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), (-0.3 * Math.cos(i * Math.PI / 3)).toFixed(6)]));
  const glue = v => v.join(' ').replace(/ (?=-)/g, '');
  const first = rows.slice(0, 5).map(c => c[0] + glue(c.slice(1)).replace(/^(?=\d)/, ' ')).join(' '), rest = rows.slice(5);
  const text = `Table S4. Cartesian Coordinates (Å) of 1. Coordinates (Angstroms) Atomic Type x y z ${first} Downloaded from the publisher by a reader on 1 January 2026${rest.map(c => c[0]).join(' ')} ${glue(rest.map(c => c[1]))} ${glue(rest.map(c => c[2]))} S47${glue(rest.map(c => c[3]))}`;
  const r = parseCoordinates(text).structures;
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), rows.map(c => [c[0], +c[1], +c[2], +c[3]]));
});

test('rows that a table prints twice after a page break are kept with the structure and reported as overlapping', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => `${k ? 'H' : 'C'} ${(r * Math.cos(i * Math.PI / 3)).toFixed(6)} ${(r * Math.sin(i * Math.PI / 3)).toFixed(6)} 0.000000`));
  // (the line of the publisher on every page is a running head: the rows after it must be bonded to the rows above)
  const stamp = n => ['Downloaded from the publisher by a reader on 1 January 2026', `S${n}`];
  const text = ['Table S2. Cartesian coordinates of 1', ...rows.slice(0, 3), ...stamp(41), ...rows.slice(3, 6), ...stamp(42), ...rows.slice(6, 9), ...stamp(43), ...rows.slice(9), ...rows.slice(7, 9)].join('\n');
  const r = parseCoordinates(text).structures;
  assert.deepEqual(r.map(s => s.atoms.length), [14]);
  assert.deepEqual(analyze(r[0]).close.map(c => c.slice(0, 2)), [[7, 12], [8, 13]]);
  // a second structure on the same place after a page break is still a structure of its own
  const two = ['Table S2. Cartesian coordinates of 1', ...rows, 'Downloaded from the publisher by a reader on 1 January 2026', 'S43', ...rows].join('\n');
  assert.deepEqual(parseCoordinates(two).structures.map(s => s.atoms.length), [12, 12]);
});

test('a Gaussian table in one line whose last row is joined to the year of the publisher and to the dashes after it', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 1 : 6, (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.000000']));
  const row = (c, k) => `${k + 1} ${c[0]} 0 ${c.slice(1).join(' ')}`, dashes = '-'.repeat(60);
  const text = `TS1 of benzene E = −232.123456 Hartree ${dashes} Center Atomic Atomic Coordinates (Angstroms) Number Number Type X Y Z${dashes} ${rows.slice(0, 11).map(row).join(' ')} Downloaded from the publisher by a reader on 1 January 2026${row(rows[11], 11)}${dashes}`;
  const r = parseCoordinates(text).structures;
  assert.deepEqual(r.map(s => [s.name, s.atoms.length]), [['TS1 of benzene', 12]]);
  assert.deepEqual(r[0].atoms.map(a => [a.z, a.x, a.y]), rows.map(c => [c[0], +c[1], +c[2]]));
});

test('a Gaussian table with spaces inside its numbers and headings, over a page break with the line of the publisher', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 1 : 6, (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.000000']));
  // "1 6 0 1 .397000 ...", "3 6 0 - 0.698500 ..." as a PDF copy gives them
  const row = (c, k) => `${k + 1} ${c[0]} 0 ${c[1].replace(/^-/, '- ').replace(/^(-? ?\d)\./, '$1 .')} ${c[2]} ${c[3]}`;
  const dashes = '-'.repeat(60);
  const text = ['2 (B3LYP/6-31G(d,p), gas phase) E = −232.123456 Hartree', dashes, 'Center Atomic A tomic C o ordinates (Angstroms)', 'Number Number T ype X Y Z', dashes,
    ...rows.slice(0, 7).map(row), 'Downloaded from the publisher by a reader on 1 January 2026', 'S6', ...rows.slice(7).map((c, k) => row(c, k + 7))].join('\n');
  const r = parseCoordinates(text).structures;
  assert.deepEqual(r.map(s => [s.name, s.atoms.length]), [['2 (B3LYP/6-31G(d,p), gas phase)', 12]]);
  assert.deepEqual(r[0].atoms.map(a => [a.z, a.x, a.y]), rows.map(c => [c[0], +c[1], +c[2]]));
});

test('a table of numbers and X, Y, Z in two columns, without elements, is not read as atomic numbers', () => {
  // "Number X Y Z Number X Y Z" from a Word table: 1–63 on the left, 64–126 on the right
  const v = k => [Math.sin(k), Math.cos(2 * k), Math.sin(3 * k)].map(x => (4 * x).toFixed(6));
  const lines = ['Total Energy = -2475.978 Hartree', 'Number\tX\tY\tZ\tNumber\tX\tY\tZ', ...Array.from({ length: 63 }, (_, k) => [k + 1, ...v(k), k + 64, ...v(k + 63)].join('\t'))];
  const r = parseCoordinates(lines.join('\n'));
  assert.equal(r.structures.length, 0);
  assert.ok(r.unread.length >= 100 && r.unread.every(u => u.reason === 'serialNumber'));
  assert.ok(!r.notices.some(x => x.kind === 'sideBySide'));
});

test('the comment line of an XYZ block between exclamation marks names the structure; an ORCA keyword line does not', () => {
  const block = title => `3\n${title}\nO 0.000000 0.000000 0.117300\nH 0.000000 0.757200 -0.469200\nH 0.000000 -0.757200 -0.469200`;
  const r = parseCoordinates(`${block('!2-Dy-cis, s=5/2!')}\n\n${block('!4-Dy, s=4, large core!')}`).structures;
  assert.deepEqual(r.map(s => s.name), ['2-Dy-cis, s=5/2', '4-Dy, s=4, large core']);
  assert.equal(parseCoordinates(block('! B3LYP def2-SVP')).structures[0].name, '');
});

test('a page number with the number of pages ("149 / 279") between atoms run on in one line', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.000000']));
  const text = `TS3-B ${rows.slice(0, 10).map(c => c.join(' ')).join(' ')} 149 / 279  150 / 279  ${rows.slice(10).map(c => c.join(' ')).join(' ')}`;
  assert.deepEqual(parseCoordinates(text).structures.map(s => [s.name, s.atoms.length]), [['TS3-B', 12]]);
});

test('a page number joined to the last value of a page, and a name with its imaginary frequency, in one line', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(8), (r * Math.sin(i * Math.PI / 3)).toFixed(8), '-0.10000000']));
  const text = `TS2c (-312.45 i cm-1) ${rows.slice(0, 7).map(c => c.join('   ')).join(' ')}S12 ${rows.slice(7).map(c => c.join('   ')).join(' ')}`;
  const r = parseCoordinates(text).structures;
  assert.deepEqual(r.map(s => [s.name, s.atoms.length]), [['TS2c (-312.45 i cm-1)', 12]]);
  assert.deepEqual(r[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), rows.map(c => [c[0], +c[1], +c[2], +c[3]]));
});

test('a Gaussian title block run on in one line: the title between rules of dashes names the structure, the charge and multiplicity are read', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(5), (r * Math.sin(i * Math.PI / 3)).toFixed(5), '0.10000']));
  const rule = '-'.repeat(40);
  const text = `${rule}  Coordinates of complex-2 ${rule} Symbolic Z-matrix: S12   Charge =  1 Multiplicity = 2  ${rows.map(c => c.join('   ')).join('  ')}`;
  const r = parseCoordinates(text).structures;
  assert.deepEqual(r.map(x => [x.name, x.charge, x.mult, x.atoms.length]), [['Coordinates of complex-2', 1, 2, 12]]);
  // in lines, "Symbolic Z-matrix:" (Gaussian's heading of the input geometry) is not taken as the name
  const lines = parseCoordinates(['complex-2', 'Symbolic Z-matrix:', 'Charge = 1 Multiplicity = 2', ...rows.map(c => c.join(' '))].join('\n')).structures;
  assert.deepEqual(lines.map(x => [x.name, x.charge, x.mult]), [['complex-2', 1, 2]]);
});

test('a page number joined to the running title does not split a structure, and the corrections to the energy are not its name', () => {
  const ring = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.100000']));
  const energies = ['E= -232.24865012', 'G correction = 0.071230', 'D3(0) correction= -0.00406571'];
  const row = c => c.join(' '), show = t => parseCoordinates(t).structures.map(x => [x.name, x.atoms.length]);
  for (const page of ['S70Supporting Information', 'S70 Supporting Information', 'Supporting Information S70']) {
    const one = ['Compound 7c', ...energies, ...ring.slice(0, 5).map(row), page, ...ring.slice(5).map(row)];
    assert.deepEqual(show(one.join(' ')), [['Compound 7c', 12]], page);
    assert.deepEqual(show(one.join('\n')), [['Compound 7c', 12]], page);
  }
  // the title of the next structure after the page break
  const two = ['Compound 7c', ...energies, ...ring.map(row), 'S71Supporting Information', 'Compound 8', ...energies, ...ring.map(row)];
  assert.deepEqual(show(two.join(' ')), [['Compound 7c', 12], ['Compound 8', 12]]);
  assert.deepEqual(show(two.join('\n')), [['Compound 7c', 12], ['Compound 8', 12]]);
});

test('a page number joined to the symbol of the next atom ("S52N") is not read as sulfur; the labels S1A and S1B are', () => {
  const rows = [1.39, 2.48].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : i ? 'C' : 'N', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.100000'])).slice(0, 11);
  rows.unshift(rows.splice(3, 1)[0]);
  const at = rows.findIndex(c => c[0] === 'N'), symbols = rows.map(c => c[0]), line = c => c.join(' ');
  const stamp = 'Downloaded from pubs.example.org/ by guest on 22 December 2026';
  const read = t => parseCoordinates(t).structures.map(x => x.atoms.map(a => a.sym));
  const before = rows.slice(0, at).map(line), after = [`S52${line(rows[at])}`, ...rows.slice(at + 1).map(line)];
  assert.deepEqual(read(['Table S24. Complex-5', ...before, stamp, ...after].join(' ')), [symbols]);
  assert.deepEqual(read(['Complex-5', ...before, stamp, ...after].join('\n')), [symbols]);
  assert.ok(parseCoordinates(['Complex-5', ...before, stamp, ...after].join('\n')).fixes.some(f => f.kind === 'pageGlued' && /^S52N/.test(f.text)));
  // two parts of a disordered sulfur atom
  const labels = ['S1A 0.000 0.000 0.000', 'S1B 0.000 0.000 3.100', ...rows.map(c => `${c[0]} ${(+c[1] + 9).toFixed(6)} ${c[2]} ${c[3]}`)];
  assert.deepEqual(read(labels.join('\n')).flat().slice(0, 2), ['S', 'S']);
});

test('the text of a page break joined to the atoms before or after it, in one line and in lines', () => {
  const ring = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : i ? 'C' : 'N', (r * Math.cos(i * Math.PI / 3)).toFixed(6), (r * Math.sin(i * Math.PI / 3)).toFixed(6), '0.100000'])).slice(0, 11);
  const row = c => c.join(' '), stamp = 'Downloaded from pubs.example.org/ by guest on 22 December 2026', title = 'Supporting Information';
  // [joined to the value before, before the symbol after]
  const breaks = [['', ' S52'], ['', ' 52'], ['S52', ' '], ['', ` ${stamp} S52`], ['', ` ${stamp}S52 `], ['', ` ${stamp}`], ['', ` S52${title}`], ['', ` S52 ${title}`], ['', ` ${title} S52`], ['', ` ${title}S52 `], [title, ' S52 '], ['', ' S52 of S130 ']];
  for (const at of [3, 7]) for (const [after, before] of breaks) {
    const top = ring.slice(0, at).map(row), low = ring.slice(at).map(row);
    const line = `Compound 7c ${top.join(' ')}${after}${before}${low.join(' ')}`;
    const lines = `Compound 7c\n${top.join('\n')}${after}\n${before.trim()}${/\s$/.test(before) ? '\n' : ''}${low.join('\n')}`;
    for (const text of [line, lines]) {
      const r = parseCoordinates(text).structures;
      assert.deepEqual(r.map(x => [x.name, x.atoms.map(a => row([a.sym, a.x.toFixed(6), a.y.toFixed(6), a.zc.toFixed(6)]).replace(/-0\.000000/g, '0.000000'))]),
        [['Compound 7c', ring.map(c => row(c).replace(/-0\.000000/g, '0.000000'))]], text);
    }
  }
});

test('a page copied as a run of symbols, then x y z of each row in turn, is read row by row', () => {
  const rows = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => [k ? 'H' : 'C', (r * Math.cos(i * Math.PI / 3)).toFixed(8), (r * Math.sin(i * Math.PI / 3)).toFixed(8), (0.2 * Math.sin(i)).toFixed(8)]));
  const text = `Product ${rows.slice(0, 4).map(c => c.join(' ')).join(' ')} ${rows.slice(4).map(c => c[0]).join(' ')} ${rows.slice(4).map(c => c.slice(1).join(' ')).join(' ')}`;
  const r = parseCoordinates(text).structures;
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), rows.map(c => [c[0], +c[1], +c[2], +c[3]]));
});

// The findings of the fourth external review (samples made for the tests).
const list4 = text => parseCoordinates(text).structures.map(s => [s.name, analyze(s).formula, s.charge, s.mult]);
const has4 = (text, kind) => parseCoordinates(text).notices.some(n => n.kind === kind);
const ATOMS4 = [['C', -0.0476, 1.2215, 0.1031], ['C', 0.0123, -0.2911, -0.0412], ['O', 1.337, -0.7412, 0.221], ['H', 0.67, 1.7, -0.57], ['H', -1.05, 1.58, -0.15], ['H', 0.19, 1.51, 1.13], ['H', -0.25, -0.58, -1.065], ['H', -0.7, -0.76, 0.645], ['H', 1.35, -1.695, 0.12]];
const xyz4 = (a, d = 0) => a.slice(1).map((v, k) => (v + (k ? 0 : d)).toFixed(4)).join(' ');

test('review 4: known formats and XYZ files are read before any repair, and one file does not change another', () => {
  const cif = ['data_x', 'loop_', ...['type_symbol', 'label', 'occupancy', 'Cartn_x', 'Cartn_y', 'Cartn_z'].map(k => `_atom_site_${k}`), 'C C 1.000 0.260 0.260 0.260', 'H H 1.000 0.890 -0.370 -0.370', 'F F 1.000 -0.520 1.040 -0.520', 'Br Br 1.000 -0.857 -0.857 1.377', 'Cl Cl 1.000 3.162 0.810 0.810', 'S S1C 1.000 1.300 1.300 1.300'].join('\n');
  assert.deepEqual([one(cif).atoms[5].sym, one(cif).atoms[5].x], ['S', 1.3]);
  assert.equal(parseCoordinates(cif + ' 0.5').unread.length, 1);
  const so2 = '=== so2.xyz ===\n3\nSO2\nO -1.230 0.720 0.000\nS1O 0.000 0.000 0.000\nO 1.230 0.720 0.000\n\n', water = '=== water.xyz ===\n3\nH2O\nO 0.000 0.000 0.000\nH 0.757 0.586 0.000\nH -0.757 0.586 0.000\n';
  assert.deepEqual(list4(so2 + water).map(x => x[1]), ['O2S', 'H2O']);
  const a = '=== a.txt ===\nO 0.00 0.00 0.00 0.00 0.00 0.00\nH 0.96 0.00 0.00 -0.96 0.00 0.00\nH -0.25 0.93 0.00 0.25 0.93 0.00\n\n', c = '=== c.txt ===\nCl 0 0 0\nCl 1.99 0 0\n\n';
  assert.deepEqual(list4(a + c + a).map(x => x[1]), ['H2O', 'H2O', 'Cl2', 'H2O', 'H2O']);
  const r = parseCoordinates(c + water);
  assert.deepEqual([r.structures[1].file, r.structures[1].atoms[0].line], ['water.xyz', 8]);
  // the forces of an extended XYZ file are not a second structure
  assert.deepEqual(list4('3\nProperties=species:S:1:pos:R:3:forces:R:3\nO 0.000 0.000 0.000 0.200 0.400 0.000\nH 0.970 0.000 0.000 -0.500 0.000 0.000\nH -0.245 0.940 0.000 0.300 -0.400 0.000').map(x => x[1]), ['H2O']);
});

test('review 4: a minus sign is not put in where signs are left, and signs put in are reported', () => {
  const s = one('CHBrClF\nC 2.0002.000 0.000 H 2.6302.630 0.630 F 2.7801.220 -0.780 Cl 0.9773.023 -1.023 Br 0.8830.883 1.117');
  assert.deepEqual(s.atoms.map(a => a.y), [2, 2.63, 1.22, 3.023, 0.883]);
  // the spaces between two columns lost, not the signs
  const t = one('C 4.80000014.000000 5.000000 C 3.30000014.000000 5.000000 F 5.30000015.250000 5.000000 Cl 5.40000013.200000 6.400000 Br 5.50000013.050000 3.400000 H 2.90000015.020000 5.000000 H 2.90000013.500000 5.900000 H 2.90000013.500000 4.100000');
  assert.ok(t.atoms.every(a => a.y > 0));
  // a dash at the end of a title or in it
  const rows4 = ATOMS4.map(a => `${a.slice(1).map(v => (v + 3).toFixed(4)).join(' ')} ${a[0]}`);
  assert.equal(parseCoordinates(['Conformer 1 –', ...rows4].join('\n')).structures[0].atoms.length, 9);
  const signs = ['TS1 - gas phase', ...ATOMS4.map(a => `${a[0]} ${xyz4(a)}`.replace(/-/g, '-\n'))].join('\n');
  same(one(signs), ATOMS4);
});

test('review 4: a label of sulfur and an isotope are not a page number', () => {
  const ring = s => ['C -0.750 0.000 0.000', 'C 0.750 0.000 0.000', `${s} 0.000 1.630 0.000`, 'H -1.100 -0.500 0.900', 'H -1.100 -0.500 -0.900', 'H 1.100 -0.500 0.900', 'H 1.100 -0.500 -0.900'];
  assert.equal(analyze(one(ring('S1C').join('\n'))).formula, 'C2H4S');
  // two digits and no text of a page break: read as a page number and reported; after the line of the publisher, not reported
  assert.equal(analyze(one(ring('S52N').join('\n'))).formula, 'C2H4N'); assert.ok(has4(ring('S52N').join('\n'), 'pageSymbol'));
  const l = ring('S52N'); l.splice(2, 0, 'Downloaded from example.org on 21 December 2026');
  assert.equal(analyze(one(l.join('\n'))).formula, 'C2H4N'); assert.ok(!has4(l.join('\n'), 'pageSymbol'));
  const iso = one('8\nEthane\n13C -0.765 0.000 0.000\nC 0.765 0.000 0.000\n2H -1.128 1.028 0.000\nH -1.128 -0.514 0.890\nH 1.128 -1.028 0.000\nH 1.128 0.514 -0.890');
  assert.deepEqual([analyze(iso).formula, iso.declared, analyze(iso).countMismatch], ['C2H4', 8, true]); assert.deepEqual(kinds(iso.result), ['isotopeLabel']);
});

test('review 4: a table of structures side by side keeps all rows, units and charges', () => {
  const two = (f = x => x) => ['Atom c1 c2', ...ATOMS4.map((a, k) => f(`${a[0]} ${xyz4(a)} ${xyz4(a, 5)}`, k))].join('\n');
  assert.deepEqual(list4(two()).map(x => x.slice(0, 2)), [['c1', 'C2H6O'], ['c2', 'C2H6O']]);
  // two values joined by a minus sign, and the integer 0
  assert.deepEqual(list4(two((r, k) => (k === 4 ? r.replace('1.5800 -0.1500', '1.5800-0.1500') : r))).map(x => x[1]), ['C2H6O', 'C2H6O']);
  assert.deepEqual(list4('Atom c1 c2\nO 0.000 0.000 0.000 5.000 0.000 0.000\nH -0.240 0.930 0.000 4.760 0.930 0\nO 1.480 0.000 0.000 6.480 0.000 0.000\nH 1.720 0.000 0.930 6.720 0.000 0.930').map(x => x[1]), ['H2O2', 'H2O2']);
  // a row without the values of one set: the first set only, reported
  const short = two((r, k) => (k === 8 ? r.split(' ').slice(0, 4).join(' ') : r));
  assert.deepEqual(list4(short).map(x => x[1]), ['C2H6O']); assert.ok(has4(short, 'tablePartial'));
  const w = (x, y = 0) => [`O ${x.toFixed(3)} 0.000 0.000 ${(x + 5).toFixed(3)} 0.000 0.000`, `H ${(x + 0.96).toFixed(3)} 0.000 0.000 ${(x + 5.96).toFixed(3)} 0.000 0.000`, `H ${(x - 0.24).toFixed(3)} 0.930 0.000 ${(x + 4.76).toFixed(3)} 0.930 0.000`];
  assert.deepEqual(list4(['alpha beta', ...w(0), 'gamma delta', ...w(10)].join('\n')).map(x => x.slice(0, 2)), [['alpha', 'H2O'], ['beta', 'H2O'], ['gamma', 'H2O'], ['delta', 'H2O']]);
  assert.deepEqual(list4(['Charge = 1 Multiplicity = 2', 'Atom c1 c2', 'X (Å) Y (Å) Z (Å) X (Å) Y (Å) Z (Å)', ...w(0)].join('\n')), [['c1', 'H2O', 1, 2], ['c2', 'H2O', 1, 2]]);
  const units = parseCoordinates(['Cartesian coordinates (Bohr)', 'O 0 0 0', 'H 1.814 0 0', 'H -0.454 1.757 0', '', 'Atom c1 c2', 'X (Å) Y (Å) Z (Å) X (Å) Y (Å) Z (Å)', ...w(0)].join('\n')).structures;
  assert.deepEqual(units.map(s => s.unit), ['bohr', 'angstrom', 'angstrom']); assert.equal(units[2].atoms[0].x, 5);
});

test('review 4: a Gaussian table is not cut short, and a table that starts again at 1 is another structure', () => {
  const Z = { C: 6, O: 8, H: 1 }, row = (a, k, type = ' 0') => `${k + 1} ${Z[a[0]]}${type} ${xyz4(a)}`, six = ATOMS4.map((a, k) => row(a, k));
  const text = rows => `ethanol Standard orientation Center Number Atomic Number Atomic Type X Y Z ${rows.join(' ')}`;
  same(one(text(six)), ATOMS4);
  same(one(text(six).replace('1.5800 -0.1500', '1.5800-0.1500')), ATOMS4);
  same(one(text(six).replace('-0.5700 5', '-0.5700S71 5')), ATOMS4);
  // a row that cannot be read: no part of the table is taken for the molecule
  const bad = text(six).replace('5 1 0 -1.0500', '5 1 0 -1.O5OO');
  assert.deepEqual(list4(bad), []); assert.ok(has4(bad, 'tablePartial'));
  const w = x => ATOMS4.map((a, k) => row([a[0], a[1] + x, a[2], a[3]], k));
  assert.deepEqual(list4(text([...w(0), ...w(9)])).map(s => s[1]), ['C2H6O', 'C2H6O']);
  // without the atomic type: an integer 0, a new table, a missing row
  const five = ATOMS4.map((a, k) => row(a, k, '')), order = [0, 5, 1, 6, 2, 7, 3, 8, 4], head = 'Center Number Atomic Number X Y Z ';
  same(one(head + order.map(k => five[k]).join(' ')), ATOMS4);
  assert.equal(one(head + order.map(k => five[k].replace('0.1031', '0')).join(' ')).atoms.length, 9);
  assert.deepEqual(list4(head + [...five, ...ATOMS4.map((a, k) => row([a[0], a[1] + 9, a[2], a[3]], k, ''))].join(' ')).map(s => s[1]), ['C2H6O', 'C2H6O']);
  assert.ok(has4(head + five.filter((_, k) => k !== 4).join(' '), 'missingCenters'));
  // empty lines after the table still part the structures after it
  assert.deepEqual(list4('Standard orientation\n1 8 0 0.000 0.000 0.000 2 1 0 0.960 0.000 0.000 3 1 0 -0.240 0.930 0.000\n\nO 9.000 0.000 0.000\nO 10.220 0.000 0.000\n\nO 15.000 0.000 0.000\nO 16.220 0.000 0.000').map(s => s[1]), ['H2O', 'O2', 'O2']);
  // each value written twice, with the same value in x and y
  const d = [[1, 8, 0, '0.7400', '0.1500', '0.6000'], [2, 1, 0, '1.5200', '0.2500', '1.1500'], [3, 1, 0, '0.0000', '0.0000', '1.2000']].flat();
  same(one(`Standard orientation\n${d.flatMap(v => [v, v]).join('\n')}`), [['O', 0.74, 0.15, 0.6], ['H', 1.52, 0.25, 1.15], ['H', 0, 0, 1.2]]);
});

test('review 4: atoms listed in symmetric pairs keep their order and their structures', () => {
  const chain = d => Array.from({ length: 12 }, (_, i) => [1, -1].map(k => `C ${(k * 1.27 * i + d).toFixed(3)} ${(k * (i % 2 ? 0.42 : -0.42)).toFixed(3)} ${(2 * k).toFixed(3)}`)).flat();
  const r = parseCoordinates(`dim-1 ${chain(0).join(' ')} dim-2 ${chain(0.4).join(' ')}`);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['dim-1', 24], ['dim-2', 24]]);
  assert.deepEqual(r.structures[0].atoms.map(a => `C ${a.x.toFixed(3)} ${a.y.toFixed(3)} ${a.zc.toFixed(3)}`.replace('-0.000', '0.000')), chain(0).map(x => x.replace('-0.000', '0.000')));
});

test('review 4: the structure before a title does not decide the order of values after symbols', () => {
  const syms = ATOMS4.map(a => a[0]).join(' '), A = ATOMS4.map(a => `${a[0]} ${xyz4(a)}`).join(' '), moved = ATOMS4.map(a => [a[0], +(a[1] + 0.3).toFixed(4), a[2], a[3]]);
  for (const vals of [moved.map(a => xyz4(a)).join(' '), [1, 2, 3].map(k => moved.map(a => a[k].toFixed(4)).join(' ')).join(' ')]) {
    const r = parseCoordinates(`Compound 1a ${A} Compound 1b ${syms} ${vals}`);
    assert.equal(r.structures.length, 2); same(r.structures[1], moved);
  }
  assert.ok(has4(`Compound 1b ${syms} ${moved.map(a => xyz4(a)).join(' ')} Compound 1a ${A}`, 'valueOrder'));
  // three atoms, in both orders
  for (const v of ['0.0000 0.0000 0.0000 0.9700 0.0000 0.0000 -0.2450 0.9400 0.0000', '0.0000 0.9700 -0.2450 0.0000 0.0000 0.9400 0.0000 0.0000 0.0000']) {
    same(one(`Water O H H ${v}`), [['O', 0, 0, 0], ['H', 0.97, 0, 0], ['H', -0.245, 0.94, 0]]); assert.ok(has4(`Water O H H ${v}`, 'valueOrder'));
  }
});

test('review 4: structures with an atom at the same place, titles with an energy, atomic numbers in order, a count of all atoms', () => {
  assert.deepEqual(list4('Run\nO 0.0000 0.0000 0.0000\nH 0.9700 0.0000 0.0000\nH -0.2450 0.9400 0.0000\nRun\nO 0.000 0.000 0.000\nF -1.42 0.000 0.000\nF 0.320 -1.390 0.000').map(x => x[1]), ['H2O', 'F2O']);
  const A = ATOMS4.map(a => `${a[0]} ${xyz4(a)}`).join(' ');
  assert.deepEqual(list4(`TS1 Charge = 0 Multiplicity = 3 E= -154.5 ${A} H 9.0 9.0 9.0`).map(x => [x[0], x[2], x[3]]), [['TS1', 0, 3]]);
  assert.equal(one('Water\nG correction = 1.23E-03\nO 0 0 0\nH 0.97 0 0\nH -0.245 0.94 0').name, 'Water');
  assert.equal(one('TS7b ( -178.93 i cm-1)\nO 0 0 0\nH 0.97 0 0\nH -0.245 0.94 0').name, 'TS7b (-178.93 i cm-1)');
  assert.equal(one('Symbolic Z-matrix: Charge = 0 Multiplicity = 1\nO 0 0 0\nH 0.97 0 0\nH -0.245 0.94 0').name, '');
  assert.equal(analyze(one('1 0.630 0.630 0.630\n6 0.000 0.000 0.000\n9 0.780 -0.780 -0.780\n17 -1.023 1.023 -1.023\n35 -1.117 -1.117 1.117')).formula, 'CHBrClF');
  assert.equal(one('6\nsilyl fragment\nF -2.2 0 0   Si 3.0 0 0\nYb 0 0 0   H 3.5 1.4 0\n           H 3.5 -0.7 1.21\n           H 3.5 -0.7 -1.21').atoms.length, 6);
});

test('review 4: contacts and bonds at the limits', () => {
  const lines = text => { const a = analyze(one(text)); return [a.bonds.length, a.contacts.map(c => c.slice(0, 2).join('-')), a.isolated.length]; };
  // an H of an O-H...O bridge is not part of a ring in contact with the metal
  assert.ok(!lines('Yb 0.0 0.6 2.72\nO -1.13 0.0 0.0\nH 0.0 0.0 0.0\nO 1.13 0.0 0.0\nC 0.69 1.24 0.0\nC -0.69 1.24 0.0')[1].includes('0-2'));
  // the same distance at the limit, wherever the molecule is
  for (const d of [0, 13]) assert.equal(lines(`Mo ${d} 0 0\nMo ${(d + 3.388).toFixed(3)} 0 0\nF ${(d + 1.694).toFixed(3)} 1.3 0`)[0], 3);
  // a rare earth without N, O or halogens near it is in contact with the atoms it is bound to
  assert.deepEqual(lines('Lu 0 0 0\nRe 2.96 0 0\nRe -1.48 2.56 0\nRe -1.48 -2.56 0'), [0, ['0-1', '0-2', '0-3'], 0]);
  assert.deepEqual(lines('La 0 0 0\nB 2.75 0 0\nH 3.4 1.0 0\nH 3.4 -1.0 0')[2], 0);
});

test('review 4: Gaussian rows of atomic number and type 1, page text inside tables, rows printed twice', () => {
  const ring = [0, 1, 2, 3, 4, 5].flatMap(i => [[6, 1.397], [9, 2.727]].map(([z, r]) => `${z} 1 ${(r * Math.cos(i * Math.PI / 3)).toFixed(4)} ${(r * Math.sin(i * Math.PI / 3)).toFixed(4)} 0.0000`));
  assert.equal(analyze(one(ring.join(' '))).formula, 'C6F6');
  assert.equal(analyze(one(`${ring.slice(0, 5).join(' ')}\n${ring.slice(5).join(' ')}`)).formula, 'C6F6');
  // two columns of center number, atomic number, X, Y, Z in one line, with the page number joined to a value
  const Z = { C: 6, O: 8, H: 1 }, five = ATOMS4.map((a, k) => `${k + 1} ${Z[a[0]]} ${xyz4(a, 0.5)}`), order = [0, 5, 1, 6, 2, 7, 3, 8, 4].map(k => five[k]);
  const paged = `Table S7. Isomer 2-1 Center Number Atomic Number X Y Z ${order.slice(0, 5).join(' ')} Downloaded from example.org by guest on 21 December 2026 ${order[5]}S12 ${order.slice(6).join(' ')}`;
  assert.deepEqual(one(paged).atoms.map(a => a.sym).join(''), 'CCOHHHHHH');
  // the last bonded rows of a page again at the start of the next: one structure with the atoms reported as too close
  const benz = [1.397, 2.481].flatMap((r, k) => [0, 1, 2, 3, 4, 5].map(i => `${k ? 'H' : 'C'} ${(r * Math.cos(i * Math.PI / 3)).toFixed(6)} ${(r * Math.sin(i * Math.PI / 3)).toFixed(6)} 0.000000`));
  const twice = one([...benz.slice(0, 6), 'S41', ...benz.slice(4)].join('\n'));
  assert.deepEqual([twice.atoms.length, analyze(twice).close.length], [14, 2]);
  // the page number at the end of a row of two atoms, and before a symbol
  assert.equal(one([0, 1, 2, 3, 4, 5].map(k => `${benz[k]}   ${benz[k + 6]}${k === 2 ? 'S71' : ''}`).join('\n')).atoms.length, 12);
  assert.equal(analyze(one([...benz.slice(0, 5), `S52 ${benz[5]}`, ...benz.slice(6)].join('\n'))).formula, 'C6H6');
  // (a name of a structure in the cell of a column is not a page number)
  const far = benz.map(r => r.split(' ')).map(([e, x, y, z]) => `${e}    ${(+x + 8).toFixed(6)}    ${y}    ${z}`);
  const cell = parseCoordinates(benz.map((r, k) => `${k === 0 ? 'S1             ' : r}             ${far[k]}`).join('\n'));
  assert.ok(!cell.structures.some(s => s.atoms.length === 1));
});

test('review 4: names that look like numbers, units of values after symbols, corrections, contacts of a ring on a metal', () => {
  const w = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]].map(([e, x, y, z]) => [e, ...[x, y, z, x + 5, y, z].map(v => v.toFixed(4))].join(' ')).join('\n');
  for (const [a, b] of [['1', '2'], ['S1', 'S2']]) assert.deepEqual(list4(`Atom ${a} ${b}\nX Y Z X Y Z\n${w}`).map(x => x.slice(0, 2)), [[a, 'H2O'], [b, 'H2O']]);
  const bohr = ATOMS4.map(a => [a[0], ...a.slice(1).map(v => (v / BOHR).toFixed(6))]);
  const r = one(`Table S3. Coordinates (Bohr) ${bohr.slice(0, 4).map(a => a.join(' ')).join(' ')} ${bohr.slice(4).map(a => a[0]).join(' ')} ${bohr.slice(4).map(a => a.slice(1).join(' ')).join(' ')}`);
  assert.equal(r.unit, 'bohr'); assert.deepEqual(analyze(r).isolated, []);
  for (const c of ['ΔG correction = 0.071230', 'BSSE correction = 0.001234']) assert.equal(one(`Compound 7c\n${c}\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692`).name, 'Compound 7c');
  const cp = [0, 1, 2, 3, 4].flatMap(i => [['C', 1.21], ['H', 2.28]].map(([e, d]) => `${e} ${(d * Math.cos(2 * Math.PI * i / 5)).toFixed(4)} ${(d * Math.sin(2 * Math.PI * i / 5)).toFixed(4)} 0.0000`));
  assert.equal(analyze(one([...cp, 'Fe 0.0000 0.0000 1.6600', 'K 0.4500 0.0000 -3.0200'].join('\n'))).contacts.length, 5);
});

test('review 4: a method named in the heading of side-by-side structures is not a table of forces', () => {
  const w = ['Atom conf1 conf2', 'O 0.000 0.000 0.000 5.000 0.000 0.000', 'H 0.960 0.000 0.000 5.960 0.000 0.000', 'H -0.240 0.930 0.000 4.760 0.930 0.000'];
  for (const h of ['Force field optimized coordinates (Angstrom)', 'Force-field geometries', 'Generalized gradient approximation, coordinates']) assert.deepEqual(list4([h, ...w].join('\n')).map(x => x.slice(0, 2)), [['conf1', 'H2O'], ['conf2', 'H2O']], h);
  for (const h of ['Coordinates and forces', 'Coordinates and gradient']) assert.equal(list4([h, ...w].join('\n')).length, 1, h);
});

test('review 4: text after a run-on Gaussian table does not make it a damaged table, a page break does not hide one', () => {
  const table = 'Standard orientation\n1 8 0 0.000 0.000 0.000 2 1 0 0.960 0.000 0.000 3 1 0 -0.240 0.930 0.000';
  for (const after of ['\nE = -76.400000', ' E = -76.400000', '\nE -76.400000', '\nHF=-76.4 ZPE=0.02', '\n--------\n12.500 13.100', '\nG(298 K): -76.38', '\nImaginary frequency -120.51', '\nE(RB3LYP) = -76.4 A.U.', '\n0.123456 (Hartree/Particle)', '\n12.3456 23.4567 34.5678']) {
    const r = parseCoordinates(table + after);
    assert.deepEqual([r.structures.map(s => analyze(s).formula), r.notices.some(n => n.kind === 'tablePartial')], [['H2O'], false], after);
  }
  const centers = ATOMS4.map((a, k) => `${k + 1} ${{ C: 6, O: 8, H: 1 }[a[0]]} ${xyz4(a)}`);
  for (const order of [[0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 5, 1, 6, 2, 7, 3, 8, 4]]) for (const after of ['0.123456 (Hartree/Particle)', '12.3456 23.4567', 'E = -76.4']) same(one(`mol-1 Center Number Atomic Number X Y Z ${order.map(k => centers[k]).join(' ')} ${after}`), ATOMS4);
  const Z = { C: 6, O: 8, H: 1 }, six = ATOMS4.map((a, k) => `${k + 1} ${Z[a[0]]} 0 ${xyz4(a)}`), stamp = 'Downloaded from example.org on 21 December 2026 S71';
  const bad = ['ethanol Standard orientation', six.slice(0, 4).join(' '), stamp, six[4].replace('-1.0500', '-1.O5OO'), six.slice(5).join(' ')].join(' ');
  assert.deepEqual(list4(bad), []); assert.ok(has4(bad, 'tablePartial'));
});

test('review 4: a structure after the side-by-side table is not a damaged row of it', () => {
  const w = ['Atom conf1 conf2', 'O 0.000 0.000 0.000 5.000 0.000 0.000', 'H 0.960 0.000 0.000 5.960 0.000 0.000', 'H -0.240 0.930 0.000 4.760 0.930 0.000'].join('\n');
  for (const gap of ['\n', '\n\n', '\nS12\n']) for (const d of [0, 9]) assert.deepEqual(list4(`${w}${gap}O ${d}.000 0.000 0.000\nH ${d}.960 0.000 0.000\nH ${(d - 0.24).toFixed(3)} 0.930 0.000`).map(x => x[1]), ['H2O', 'H2O', 'H2O']);
  // the same right before a table without a heading
  assert.deepEqual(list4(`O 10.000 0.000 0.000\nH 10.960 0.000 0.000\nH 9.760 0.930 0.000\n${w.split('\n').slice(1).join('\n')}`).map(x => x[1]), ['H2O', 'H2O', 'H2O']);
  // rows bonded to the atoms of the table still belong to it
  const e = ['Atom c1 c2', ...ATOMS4.slice(0, 7).map(a => `${a[0]} ${xyz4(a)} ${xyz4(a, 5)}`)].join('\n'), rest = ATOMS4.slice(7).map(a => `${a[0]} ${xyz4(a)}`).join('\n');
  for (const gap of ['\n\n', '\nS12\n']) assert.ok(has4(e + gap + rest, 'tablePartial'));
});

test('review 4: side-by-side tables one after another without headings are read one by one', () => {
  const w = d => ['O 0.000 0.000 0.000', 'H 0.960 0.000 0.000', 'H -0.240 0.930 0.000'].map(r => r.split(' ')).map(([e, x, y, z]) => [e, ...[d, d + 5].flatMap(k => [(+x + k).toFixed(3), y, z])].join(' ')).join('\n');
  for (const gap of ['\n\n', '\nS12\n', '\n\nS12\n\n']) for (const d of [0, 1]) assert.deepEqual(list4([w(0), w(d), w(0)].join(gap)).map(x => x[1]), Array(6).fill('H2O'), JSON.stringify([gap, d]));
  // one table over a page break stays one table
  const e = ATOMS4.map(a => `${a[0]} ${xyz4(a)} ${xyz4(a, 6)}`);
  assert.deepEqual(list4([...e.slice(0, 4), 'S12', ...e.slice(4)].join('\n')).map(x => x[1]), ['C2H6O', 'C2H6O']);
});

test('review 4: a structure of atomic numbers after a run-on Gaussian table is not a damaged row of it', () => {
  const table = 'Standard orientation\n1 8 0 0.000 0.000 0.000 2 1 0 0.960 0.000 0.000 3 1 0 -0.240 0.930 0.000', next = '8 10.000 0.000 0.000\n1 10.960 0.000 0.000\n1 9.760 0.930 0.000';
  for (const gap of ['\n\n', '\nmol-2\n', '\n']) { const r = parseCoordinates(table + gap + next); assert.equal(r.structures.reduce((n, s) => n + s.atoms.length, 0), 6, JSON.stringify(gap)); assert.ok(!r.notices.some(n => n.kind === 'tablePartial')); }
});

// ethanol, with values in every position of both signs
const FLOW = [['C', -1.168, -0.402, 0.012], ['C', 0.041, 0.548, -0.021], ['O', 1.213, -0.241, 0.034], ['H', -2.098, 0.178, -0.041], ['H', -1.171, -1.012, 0.921], ['H', -1.149, -1.083, -0.845], ['H', 0.021, 1.231, 0.838], ['H', 0.019, 1.161, -0.931], ['H', 1.982, 0.339, 0.011]];
const flowRows = sym => FLOW.map(a => [sym ? a[0] : { C: '6', O: '8', H: '1' }[a[0]], ...a.slice(1).map(v => v.toFixed(6))]);
const FLOW_FOOT = 'Downloaded from pubs.example.org/x/pdf/x_si_001/ by guest on 22 December 2026';

test('rows of atomic number (or symbol), x, y, z whose line breaks were lost or moved are put back', () => {
  const head = '(1) P1 E= -154.12 a.u. G= -154.05 a.u.\nCartesian coordinates\nAtom X Y Z\n';
  for (const sym of [false, true]) {
    const rows = flowRows(sym), line = rows.map(r => r.join(' ')).join(' ');
    const copies = {
      line: head + line, one: (head + line).replace(/\n/g, ' '), minus: head + line.replace(/ -/g, '\n-'), values: head + rows.flat().join('\n'),
      foot: head + rows.slice(0, 4).flat().join('\n') + ` ${FLOW_FOOT}\nS12\n` + rows.slice(4).flat().join('\n'),
    };
    copies.si = head + line.replace(rows[4].slice(2).join(' '), `SI- 13 ${rows[4].slice(2).join(' ')}`).replace(/ -/g, '\n-');
    copies.inside = head + rows.slice(0, 4).flat().join('\n') + `\n${rows[4].slice(0, 2).join('\n')} ${FLOW_FOOT}\nS12\n${rows[4].slice(2).join('\n')}\n` + rows.slice(5).flat().join('\n');
    for (const [k, t] of Object.entries(copies)) {
      const r = parseCoordinates(t);
      assert.deepEqual(r.structures.map(s => [s.name, s.atoms.map(a => [a.sym, a.x, a.y, a.zc])]), [['(1) P1', FLOW]], `${k} ${sym}`);
      assert.equal(r.unread.length, 0, k);
    }
  }
  assert.ok(parseCoordinates(flowRows(false).flat().join('\n')).fixes.some(f => f.kind === 'atomicRows'));
  // other text among the rows: the atoms after it are read too (the H atoms come last, bonded to the atoms before it)
  const cut = flowRows(true).map(r => r.join(' ')); cut.splice(3, 0, 'Some other text');
  assert.equal(parseCoordinates(cut.join(' ').replace(/ -/g, '\n-')).structures.reduce((n, s) => n + s.atoms.length, 0), 9);
  // structures before such a table keep the empty line between them
  const water = d => [['O', 0, 0, 0], ['H', 0.96, 0, 0], ['H', -0.24, 0.93, 0]].map(([e, x, y, z]) => `${e} ${(x + d).toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`).join('\n');
  assert.deepEqual(parseCoordinates(`${water(0)}\n\n${water(20)}\n\nEtOH\n${flowRows(false).map(r => r.join(' ')).join(' ')}`).structures.map(s => [s.atoms.length, s.name]), [[3, ''], [3, ''], [9, 'EtOH']]);
  // also with whole numbers as coordinates, and with one value per line
  const whole = d => `O ${d} 0 0\nH ${d + 0.96} 0 0\nH ${d - 0.24} 0.93 0`, run = flowRows(false).map(r => r.join(' ')).join(' ');
  for (const w of [whole, d => water(d).replace(/ /g, '\n')]) assert.deepEqual(parseCoordinates(`${w(0)}\n\n${w(20)}\n\nEtOH\n${run}`).structures.map(s => [s.atoms.length, s.name]), [[3, ''], [3, ''], [9, 'EtOH']]);
  // rows on lines of their own are read as they are
  assert.ok(!parseCoordinates(flowRows(false).map(r => r.join(' ')).join('\n')).fixes.some(f => f.kind === 'atomicRows'));
  // an atomic number missing in the copy is told
  const lost = flowRows(false); lost.splice(5, 1, lost[5].slice(1));
  assert.ok(parseCoordinates(lost.flat().join('\n')).notices.some(x => x.kind === 'tablePartial'));
});

test('a Gaussian table in one line whose atomic type is joined to a negative value ("6 0-0.691058")', () => {
  const heads = 'Center Atomic Atomic Coordinates(Angstroms) Number Number Type X Y Z';
  const table = flowRows(false).map((r, i) => `${i + 1} ${r[0]} 0${r.slice(1).map(v => (v[0] === '-' ? '' : ' ') + v).join('')}`);
  const at = s => s.atoms.map(a => [a.sym, a.x, a.y, a.zc]);
  const r = parseCoordinates(`3-01 ${heads} ${table.join(' ')} 3-02 ${heads} ${table.slice(0, 4).join(' ')} ${FLOW_FOOT}56 ${table.slice(4).join(' ')}`);
  assert.deepEqual(r.structures.map(s => [s.name, at(s)]), [['3-01', FLOW], ['3-02', FLOW]]); assert.equal(r.unread.length, 0);
});

test('the first atom on the line of the title; a page number over a title is not the number of atoms', () => {
  const rows = flowRows(true).map(r => r.join(' ')), at = s => s.atoms.map(a => [a.sym, a.x, a.y, a.zc]);
  for (const [title, name] of [['1b-01 Energy = -154.12000000 a.u.', /^1b-01/], ['[2]2-', /^\[2\]2-$/]]) {
    const r = parseCoordinates(`${title} ${rows.join('\n')}`);
    assert.deepEqual(r.structures.map(at), [FLOW], title); assert.match(r.structures[0].name, name);
  }
  // a page break after five atoms, and the page number 6 over the title
  const r = parseCoordinates(`6\nTS-3\n${rows.slice(0, 5).join('\n')}\n\n${FLOW_FOOT}\n${rows.slice(5).join('\n')}`);
  assert.deepEqual(r.structures.map(at), [FLOW]);
});

test('names: a table title that mentions the energy, a row of an energy table, a heading with the energies', () => {
  const rows = flowRows(true).map(r => r.join(' ')).join('\n'), name = t => one(`${t}\n${rows}`).name;
  assert.equal(name('1 -154.120000 0 100.00%\nTable S8. The coordinates for the lowest energy conformers of 2. 2-01'), '2-01');
  assert.equal(name('Cartesian Coordinates and Raw Hartree Energies for 1DFT 1DFT SCF (BP86) Energy = -154.12000000 Lowest Frequency = 9.2649 cm-1'), '1DFT');
});

test('a Sn4 cluster bridged by Al: no line along the bridged edges, contacts of K+ with Sn, not with the Sn or Si of SnR4 and SiR4', () => {
  const pairs = (atoms, list) => list.map(([i, j]) => [atoms[i].sym + (i + 1), atoms[j].sym + (j + 1)].join('-'));
  // a tetrahedron of Sn with two edges of 3.28 A (Sn1-Sn2, Sn3-Sn4), each bridged by Al, and four of 2.95 A; K+ over an edge
  const h = 1.64, z = Math.sqrt(2.95 ** 2 - 2 * h * h) / 2, al = Math.sqrt(2.85 ** 2 - h * h), f = v => v.toFixed(6);
  const s = one([`Sn ${f(h)} 0 ${f(z)}`, `Sn ${f(-h)} 0 ${f(z)}`, `Sn 0 ${f(h)} ${f(-z)}`, `Sn 0 ${f(-h)} ${f(-z)}`, `Al 0 0 ${f(z + al)}`, `Al 0 0 ${f(-z - al)}`, `K ${f(3.27)} ${f(3.27)} 0`].map(l => l.replace(/ 0(?= |$)/g, ' 0.000000')).join('\n'));
  const b = findBonds(s.atoms);
  assert.deepEqual(pairs(s.atoms, b.bonds), ['Sn1-Sn3', 'Sn1-Sn4', 'Sn1-Al5', 'Sn2-Sn3', 'Sn2-Sn4', 'Sn2-Al5', 'Sn3-Al6', 'Sn4-Al6']);
  assert.deepEqual(pairs(s.atoms, b.contacts), ['Sn1-K7', 'Sn3-K7']);
  // Ge too (Ge...Ge 2.76 A bridged by Al)
  const ge = one('Ge -1.380000 0.000000 0.000000\nGe 1.380000 0.000000 0.000000\nAl 0.000000 1.800000 0.000000').atoms;
  assert.deepEqual(pairs(ge, findBonds(ge).bonds), ['Ge1-Al3', 'Ge2-Al3']); assert.deepEqual(pairs(ge, findBonds(ge.slice(0, 2)).bonds), ['Ge1-Ge2']);
  // without Al the same distance is drawn
  assert.equal(findBonds(s.atoms.filter(a => a.sym === 'Sn')).bonds.length, 6);
  // K+ next to E(CH3)4 (no contact with E) and to E(CH3)3 - (contact)
  for (const [el, d] of [['Sn', 2.15], ['Si', 1.88]]) {
    const q = d / Math.sqrt(3), me = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map(v => `C ${v.map(x => f(x * q)).join(' ')}`), k = `K ${[-1, -1, -1].map(x => f(x * 3.4 / Math.sqrt(3))).join(' ')}`;
    const at = n => { const t = one([`${el} 0.000000 0.000000 0.000000`, ...me.slice(4 - n), k, 'O ' + [-1, -1, -1].map(x => f(x * 6.1 / Math.sqrt(3))).join(' ')].join('\n')); return pairs(t.atoms, findBonds(t.atoms).contacts).filter(x => x.startsWith(el)).length; };
    assert.deepEqual([at(4), at(3)], [0, 1], el);
  }
});

test('a list on every other line stays whole when a table whose line breaks were lost follows it', () => {
  const list = flowRows(true).map(r => r.join(' ')).join('\n\n'), run = flowRows(false).map(r => r.join(' ')).join(' ');
  const r = parseCoordinates(`EtOH-1\n\n${list}\n\n\nEtOH-2\n\n${run}\n\n\nEtOH-3\n\n${list}\n`);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['EtOH-1', 9], ['EtOH-2', 9], ['EtOH-3', 9]]);
  // with a column of charges after the coordinates, or center numbers before the elements: two waters 10 A apart are one list
  const waters = [0, 10].flatMap(d => [['O', d, 0, 0], ['H', d + 0.96, 0, 0], ['H', d - 0.24, 0.93, 0]]).map(([e, ...v]) => `${e} ${v.map(x => x.toFixed(6)).join(' ')}`);
  for (const rows of [waters, waters.map(l => `${l} 0.123456`), waters.map((l, i) => `${i + 1} ${l}`)]) {
    const x = parseCoordinates(`W2\n\n${rows.join('\n\n')}\n\n\nEtOH-2\n\n${run}\n`);
    assert.deepEqual(x.structures.map(s => [s.name, s.atoms.length]), [['W2', 6], ['EtOH-2', 9]], rows[0]);
  }
  // four atoms (two H2 10 A apart)
  const h2 = [0, 0.74, 10, 10.74].map(x => `H ${x.toFixed(6)} 0.000000 0.000000`).join('\n\n');
  assert.deepEqual(parseCoordinates(`H2-2\n\n${h2}\n\n\nEtOH-2\n\n${run}\n`).structures.map(s => [s.name, s.atoms.length]), [['H2-2', 4], ['EtOH-2', 9]]);
});

test('lines of many whole numbers next to a table whose line breaks were lost are read in a moment', () => {
  const run = flowRows(false).map(r => r.join(' ')).join(' ');
  const wide = ['1 6', 'C'].map(h => `${h} ${Array.from({ length: 24 }, (_, i) => 1000000 + i).join(' ')} 0.5 end`).join('\n');
  const t = cpuMs(), r = parseCoordinates(`${wide}\n\nEtOH\n${run}\n`);
  assert.ok(cpuMs() - t < 3000, `${cpuMs() - t} ms`);
  assert.equal(r.structures.at(-1).atoms.length, 9);
});

test('a.u. of energies or of another table is not the unit of rows that are bonded in angstrom', () => {
  const read = (t, o) => parseCoordinates(t, o), bond = s => dist(s, 0, 1);
  // the heading names the energies: no unit of the coordinates, no notice
  const h = read(`Cartesian coordinates and energetic data (a.u.) of the optimized species.\n\nW1\n${rows(WATER)}\n\nW2\n${rows(WATER)}`);
  assert.deepEqual(h.structures.map(s => [s.name, s.unit]), [['W1', 'angstrom'], ['W2', 'angstrom']]); assert.ok(!h.notices.some(n => n.kind === 'unitNotBohr'));
  // the unit of a table on a line of its own, or a heading in Bohr over values in angstrom: read in angstrom with a notice
  for (const head of ['(a.u.).', '(au)   (au)', 'Cartesian coordinates (Bohr)']) {
    const r = read(`${head}\n\nW1\n${rows(WATER)}\n\nW2\n${rows(WATER)}`);
    assert.ok(r.structures.every(s => s.unit === 'angstrom' && close(bond(s), 0.9578, 1e-4)), head);
    assert.deepEqual(r.notices.filter(n => n.kind === 'unitNotBohr').map(n => [n.count, n.line]), [[2, 1]], head);
  }
  // values in Bohr stay in Bohr; the unit chosen on the page and that of an input are kept
  const b = read(`Cartesian coordinates (Bohr)\n${rows(inBohr(WATER))}`);
  assert.equal(b.structures[0].unit, 'bohr'); assert.ok(close(bond(b.structures[0]), 0.9578, 1e-3)); assert.ok(!b.notices.some(n => n.kind === 'unitNotBohr'));
  assert.equal(read(`Cartesian coordinates (Bohr)\n${rows(WATER)}`, { unit: 'bohr' }).structures[0].unit, 'bohr');
  assert.equal(read(`# HF/STO-3G Units=AU\n\nW\n\n0 1\n${rows(WATER)}\n`).structures[0].unit, 'bohr');
});

test('an unreadable row at a page break does not split the structure', () => {
  const l = ETH2.split('\n'), bad = 'O 1.149700 -0.205000 447278 -1.458177';
  for (const t of [`TS1\n${l.slice(0, 5).join('\n')}\n${bad}\n\n   S71\n Supporting Information\n\n${l.slice(5).join('\n')}`,
    `TS1 ${l.slice(0, 5).join(' ')} ${bad} S71Supporting Information ${l.slice(5).join(' ')}`]) {
    const r = parseCoordinates(t);
    assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['TS1', 9]], t); assert.ok(r.unread.length === 1 && r.unread[0].text.startsWith(bad));
  }
});

test('a name of one letter at the end of the row above, or after the page number, starts the next structure', () => {
  const l = ETH2.split('\n'), one = l.map(r => r.replace(/ /g, '\n')).join('\n');
  // rows on their lines, and one value per line; B and C are also the symbols of elements
  for (const body of [ETH2.replace(/(\d\.\d{4})/g, '$100'), one]) {
    const last = 'H 1.901100 0.394000 0.000000', cut = body.replace(/\nH[\s]1\.9011(?:00)?[\s\S]*$/, '\n' + last);
    const r = parseCoordinates(`TS5\n${cut} A\n${cut} B\n${cut} C\n${cut}\nS43 D\n${cut}`);
    assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['TS5', 9], ['A', 9], ['B', 9], ['C', 9], ['D', 9]], body);
    assert.equal(r.unread.length, 0);
  }
  // a row with its symbol at the end, before rows with the symbol first, keeps its atom
  const ends = ETH2.split('\n').map((r, i) => i ? r : r.replace(/^(\w+) (.*)$/, '$2 $1'));
  assert.deepEqual(parseCoordinates([...ends, '', 'Ethanol, conformer 2', ...ETH2.split('\n')].join('\n')).structures.map(s => s.atoms.length), [9, 9]);
  // the symbol of the next atom, whose values follow on the next line, is not a name
  const w = parseCoordinates('O 0.000000 0.000000 0.117300 H\n0.000000 0.757200 -0.469200');
  assert.ok(w.structures.every(s => !s.name));
});

test('the last rows of structures side by side, copied with line breaks inside them', () => {
  const l = ETH2.split('\n').map(r => r.split(' ')), set = (r, c) => [r[0], (+r[1] + 0.4 * c).toFixed(4), (+r[2] - 0.3 * c).toFixed(4), r[3]];
  const row = r => [0, 1, 2].map(c => set(r, c).join(' ')), full = l.slice(0, 7).map(r => row(r).join(' '));
  const broken = l.slice(7).flatMap(r => row(r).map((x, c) => c === 1 ? x.replace(' ', '\r').replace(/ /g, '\n').replace('\r', ' ') : x.replace(/ /g, '\n')));
  const r = parseCoordinates(['Conformer 4 Conformer 5 Conformer 6', ...full, ...broken, 'Table S7. Shieldings'].join('\n'));
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Conformer 4', 9], ['Conformer 5', 9], ['Conformer 6', 9]]);
  r.structures.forEach((s, c) => assert.deepEqual(s.atoms.map(a => a.x), l.map(x => +set(x, c)[1])));
});

test('pages copied as all symbols, then all values: rows, columns within the values, the symbol after the page number', () => {
  const cell = v => (v < 0 ? '' : ' ') + v.toFixed(6), l = ETH2.split('\n').map(r => r.split(' ')).map(([e, ...v]) => [e, ...v.map(x => +x)]);
  const moved = l.map(([e, x, y, z]) => [e, x + 1.5, y + 3.4, z + 0.8]), all = [...l, ...moved], sorted = list => list.map(([e, ...v]) => [e, ...v.map(x => +x.toFixed(6) + 0)].join()).sort();
  const got = r => sorted(r.structures.flatMap(s => s.atoms.map(a => [a.sym, a.x, a.y, a.zc])));
  const row = ([, ...v]) => v.map(cell).join('   ').trim(), rowWith = r => r[0] + ' '.repeat(18) + row(r), syms = list => list.map(r => r[0] + ' '.repeat(18)).join('');
  // values of rows; the line of the next row starts after one space, or at once with a minus sign
  const lines = list => list.reduce((s, x) => s + (s && !x.startsWith('-') ? ' ' : '') + x, '');
  const head = `TS1 ${l.slice(0, 2).map(rowWith).join(' ')} `;
  const rest = all.slice(2);
  assert.deepEqual(got(parseCoordinates(head + syms(rest) + lines(rest.map(row)))), sorted(all));
  // some rows as columns: x of n rows and the first y z, then y z; and x, (first y), y, z
  const xs = g => g.map(r => cell(r[1]).trim()), A = rest.slice(3, 7), B = rest.slice(9, 14), num = v => cell(v).trim();
  const pairs = [[...xs(A), num(A[0][2]), num(A[0][3])].join('    '), ...A.slice(1).map(r => `${num(r[2])}   ${num(r[3])}`)];
  for (const first of [[...xs(B), ...B.map(r => num(r[2]))], [num(B[0][1]), num(B[0][2]), ...xs(B).slice(1), ...B.slice(1).map(r => num(r[2]))]]) {
    const split = [[...first, num(B[0][3])].join('    '), ...B.slice(1).map(r => num(r[3]))];
    const text = head + syms(rest) + lines([...rest.slice(0, 3).map(row), ...pairs, ...rest.slice(7, 9).map(row), ...split, ...rest.slice(14).map(row)]) + ' S49S50';
    const r = parseCoordinates(text);
    assert.deepEqual(got(r), sorted(all)); assert.ok(r.fixes.some(f => f.kind === 'symbolBlock'));
  }
  // the symbol of the last atom of a page after the values, before the page number
  const p1 = all.slice(2, 10), p2 = all.slice(11);
  const pages = head + syms(p1.slice(0, -1)) + lines(p1.map(row)) + ` Downloaded from example.org ${p1[7][0]}${' '.repeat(18)}S40 ${rowWith(all[10])} ` + syms(p2) + lines(p2.map(row));
  assert.deepEqual(got(parseCoordinates(pages)), sorted(all));
  // the first page without its symbols: not read, and reported with the number of rows; so is the last atom when its symbol is missing
  const cut = parseCoordinates('C ' + lines(all.slice(0, 10).map(row)) + ` Downloaded from example.org C${' '.repeat(18)}S40 ${rowWith(moved[0])} ` + syms(moved.slice(1, 7)) + lines(moved.slice(1, 8).map(row)) + ` H${' '.repeat(18)}S41`);
  assert.deepEqual(got(cut), sorted(moved.slice(0, 8))); assert.deepEqual(cut.notices.filter(n => n.kind === 'symbolsMissing').map(n => n.count), [10]);
  // an order that is not certain (two H far from the others, bonded in neither order): not read, and reported
  const lone = [...rest.slice(0, 5), ['H', 20, 21, 22], ['H', 30, 31, 32]], odd = [[20, 30, 21, 31, 22].map(num).join('    '), num(32)];
  const no = parseCoordinates(head + syms(lone) + lines([...rest.slice(0, 5).map(row), ...odd]) + ' S49S50');
  assert.deepEqual(no.notices.filter(n => n.kind === 'orderUnsure').map(n => n.count), [7]); assert.ok(no.structures.every(s => s.atoms.length <= 2));
  // a numbered table on its own lines in the same text is left as it is
  const numbered = l.map(([e, ...v], i) => `${i + 1} ${e} ${v.map(x => x.toFixed(6)).join(' ')}`).join('\n');
  assert.deepEqual(parseCoordinates(`Conformer 1\n${numbered}\n\nConformer 2\n${syms(moved)}${lines(moved.map(row))}`).structures.map(s => [s.name, s.atoms.length]), [['Conformer 1', 9], ['Conformer 2', 9]]);
  // one order in angstrom, another in Bohr: not certain
  const six = parseCoordinates(`Coordinates (Bohr) ${'C'.padEnd(19).repeat(6)}0.000000   0.000000   0.000000 1.800000   0.000000   0.000000 1.800000   1.800000   0.000000 0.000000   1.800000   0.000000 3.209285    -2.212019    3.997213    -1.302083    -0.385130-0.449854`);
  assert.ok(six.notices.some(n => n.kind === 'orderUnsure')); assert.equal(six.structures.length, 0);
  // numbers of symbols and values that do not match: no atoms made up
  assert.ok(!parseCoordinates(head + syms(rest.slice(0, -3)) + lines(rest.map(row))).fixes.some(f => f.kind === 'symbolBlock'));
});

test('a number on its own next to a page number of the form S31 is the name of the next structure', () => {
  const a = ETH2, b = ETH2.replace(/^(\w+) (\S+)/gm, (_, e, x) => `${e} ${(+x + 0.3).toFixed(4)}`);
  assert.deepEqual(parseCoordinates(`TS2\n${a}\n51\nS31\n${b}`).structures.map(s => [s.name, s.atoms.length]), [['TS2', 9], ['51', 9]]);
  // the page number alone does not split a structure
  const l = a.split('\n'); assert.deepEqual(parseCoordinates(`TS2\n${l.slice(0, 5).join('\n')}\nS31\n${l.slice(5).join('\n')}`).structures.map(s => s.atoms.length), [9]);
});

// a zigzag alkane with n carbon atoms, unit by unit (C, H, H), moved by d; `sym` gives another order: all C, then all H
function alkane(n, d = [0, 0, 0], carbonsFirst = false) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1, x = 1.27 * i, y = 0.42 * s;
    out.push(['C', x, y, 0], ['H', x, y + 0.63 * s, 0.89], ['H', x, y + 0.63 * s, -0.89]);
    if (i === 0) out.push(['H', x - 0.89, y - 0.63 * s, 0]);
    if (i === n - 1) out.push(['H', x + 0.89, y - 0.63 * s, 0]);
  }
  const moved = out.map(([e, ...v]) => [e, ...v.map((c, k) => +(c + d[k]).toFixed(6))]);
  return carbonsFirst ? [...moved.filter(a => a[0] === 'C'), ...moved.filter(a => a[0] === 'H')] : moved;
}
const line6 = ([e, ...v]) => `${e} ${v.map(x => x.toFixed(6)).join(' ')}`;
const sizes = r => r.structures.map(s => [s.name, s.atoms.length]);

test('a minus sign copied as hyphen, soft hyphen and hyphen', () => {
  const m = alkane(3), r = parseCoordinates(`TS1\n${m.map(line6).join('\n').replace(/-/g, '-\u00AD\u2010')}`);
  assert.deepEqual(sizes(r), [['TS1', 11]]); same(r.structures[0], m);
});

test('coordinates under a heading of shieldings are read; a table of distances between atoms is not', () => {
  const m = alkane(5), r = parseCoordinates(`Geometry used in the calculation for 77Se shieldings\n${m.map(line6).join('\n')}`);
  assert.deepEqual(r.structures.map(s => s.atoms.length), [17]); same(r.structures[0], m);
  const el = ['U', 'N', 'C', 'C', 'O', 'H'], d = (i, j) => (i === j ? 0 : 1.2 + 0.37 * (i - j) + 0.11 * j).toFixed(6);
  const matrix = el.map((e, i) => `${i + 1} ${e} ${el.slice(0, i + 1).map((_, j) => d(i, j)).join(' ')}`).join('\n');
  assert.equal(parseCoordinates(`Distance matrix (angstroms):\n1 2 3 4 5 6\n${matrix}`).structures.length, 0);
});

test('numbered rows that start again at 1 without a name between them are separate structures', () => {
  const set = d => alkane(4, d).map((a, i) => `${a[0]}${i + 1} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`);
  const a = set([0, 0, 0]), b = set([0.2, 0.1, 0]), c = set([-0.1, 0.25, 0.1]);
  assert.deepEqual(sizes(parseCoordinates(['TS9-10', ...a, ...b, ...c].join('\n'))), [['TS9-10 (1)', 14], ['TS9-10 (2)', 14], ['TS9-10 (3)', 14]]);
  // over a page number too
  assert.deepEqual(sizes(parseCoordinates(['TS9-10', ...a, 'S41', ...b].join('\n'))), [['TS9-10 (1)', 14], ['TS9-10 (2)', 14]]);
  // two molecules of one complex, each numbered from 1, apart from each other: kept as they were
  assert.equal(parseCoordinates(['complex', ...a, ...set([0, 5, 0])].join('\n')).structures.length, 1);
});

test('numbered structures side by side over several pages, copied column by column, are put back by the numbers', () => {
  const set = (n, d) => alkane(n, d, true).map((a, i) => `${a[0]}${i + 1} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`);
  const A = set(16, [0, 0, 0]), B = set(16, [0.3, 0.2, 0.1]), C = set(17, [-0.2, 0.3, 0]), D = set(17, [0.1, -0.3, 0.2]);
  // 20 rows per column: A | B, then the rest of A and the start of C | the rest of B and the start of D, and so on
  const left = ['TS1', ...A, 'TS3', ...C], right = ['TS2', ...B, 'TS4', ...D], text = [];
  for (let p = 0; p * 20 < left.length; p++) text.push(...left.slice(p * 20, p * 20 + 20), ...right.slice(p * 20, p * 20 + 20), `S${40 + p}`);
  const r = parseCoordinates(text.join('\n'));
  assert.deepEqual(sizes(r).sort(), [['TS1', 50], ['TS2', 50], ['TS3', 53], ['TS4', 53]]);
  for (const [name, n, d] of [['TS1', 16, [0, 0, 0]], ['TS2', 16, [0.3, 0.2, 0.1]], ['TS3', 17, [-0.2, 0.3, 0]], ['TS4', 17, [0.1, -0.3, 0.2]]]) same(r.structures.find(s => s.name === name), alkane(n, d, true));
  assert.ok(r.fixes.some(f => f.kind === 'columnCopy'));
  // copied row by row in one column: nothing to put back
  const plain = parseCoordinates(['TS1', ...A, 'TS2', ...B].join('\n'));
  assert.deepEqual(sizes(plain), [['TS1', 50], ['TS2', 50]]); assert.ok(!plain.fixes.some(f => f.kind === 'columnCopy'));
});

test('a running head with "Supporting Information" and no page number does not split a structure', () => {
  const m = alkane(12), text = ['TS1']; m.forEach((a, i) => { text.push(line6(a)); if (i % 9 === 8) text.push(i % 2 ? 'SUPPORTING INFORMATION\tJournal of Examples' : 'Journal of Examples\tSUPPORTING INFORMATION'); });
  const more = alkane(12, [0.2, 0, 0]); text.push('TS2'); more.forEach((a, i) => { text.push(line6(a)); if (i % 9 === 4) text.push(i % 2 ? 'SUPPORTING INFORMATION\tJournal of Examples' : 'Journal of Examples\tSUPPORTING INFORMATION'); });
  const r = parseCoordinates(text.join('\n')); assert.deepEqual(sizes(r), [['TS1', 38], ['TS2', 38]]); same(r.structures[0], m);
});

test('a page number that equals the number of rows after it does not split a structure', () => {
  const m = alkane(12, [0, 0, 0], true), a = alkane(8), b = alkane(9, [0.1, 0, 0]);
  const cut = (l, k) => [l.slice(0, k).map(line6).join('\n'), l.slice(k).map(line6).join('\n')];
  const [a1, a2] = cut(a, 14), [m1, m2] = cut(m, 38 - 22), [b1, b2] = cut(b, 12);
  const r = parseCoordinates(`int5\n${a1}\n21\n${a2}\nint6\n${m1}\n22\n${m2}\nint7\n${b1}\n23\n${b2}`);
  assert.deepEqual(sizes(r), [['int5', 26], ['int6', 38], ['int7', 29]]); same(r.structures[1], m);
});

test('numbers between structures that lie on top of each other are their names, not page numbers', () => {
  const m = k => alkane(3, [0.1 * k, 0.15 * k, 0]).map(line6).join('\n');
  assert.deepEqual(sizes(parseCoordinates(`Isomers at the same level\n3\n${m(0)}\n4\n${m(1)}\n5\n${m(2)}`)), [['3', 11], ['4', 11], ['5', 11]]);
});

test('the first atom joined to the end of the name of its structure is read', () => {
  const m = alkane(4), l = m.map(line6), r = parseCoordinates(`1 R1 + Cl${l[0]}\n${l.slice(1).join('\n')}`);
  assert.deepEqual(sizes(r), [['1 R1 + Cl', 14]]); same(r.structures[0], m);
});

test('the symbols one per line, then x, y and z of each atom on one line', () => {
  const m = alkane(4), v = m.map(a => a.slice(1).map(x => x.toFixed(6)).join(' '));
  const r = parseCoordinates(`Propane anion\n${m.map((_, i) => i + 1).join('\n')}\n${m.map(a => a[0]).join('\n')}\n${v.join('\n')}`);
  assert.deepEqual(r.structures.map(s => s.atoms.length), [14]); same(r.structures[0], m); assert.deepEqual(r.unread, []);
  assert.equal(r.structures[0].name, 'Propane anion');
  // a name that looks like the label of an atom
  same(parseCoordinates(`X1\n${m.map(a => a[0]).join('\n')}\n${v.join('\n')}`).structures[0], m);
  // a page number of the form S120 between symbols without values and the next page
  const paged = parseCoordinates(`TS21\nC\nH\nH\nS120\n${m.map(a => a[0]).join('\n')}\n${v.join('\n')}\nS121`);
  assert.deepEqual(paged.structures.map(s => s.atoms.length), [14]); same(paged.structures[0], m); assert.ok(paged.notices.some(x => x.kind === 'columnSuspect' && x.from === 2 && x.to === 4));
  // one line of values or one symbol too few: nothing is read (an atom could get the values of another), and it is reported
  // (also when the name looks like the label of an atom, "X1", and makes the numbers equal)
  for (const [e, w, name] of [[m, v.slice(1), 'Propane anion'], [m, v.slice(0, -1), 'Propane anion'], [m.slice(1), v, 'Propane anion'], [m.slice(0, -1), v, 'Propane anion'], [m.slice(1), v, 'X1'], [m.slice(0, -1), v, 'C1']]) {
    const bad = parseCoordinates(`${name}\n${e.map(a => a[0]).join('\n')}\n${w.join('\n')}`);
    assert.equal(bad.structures.length, 0); assert.ok(bad.notices.some(x => x.kind === 'columnSuspect'));
  }
});

test('many atoms on top of each other are checked in a short time', () => {
  const atoms = []; for (let k = 0; k < 6; k++) atoms.push(...alkane(16, [0.12 * k, 0.1 * k, 0.05 * k]));
  const t = cpuMs(), r = parseCoordinates(`mixed\n${atoms.map(line6).join('\n')}`); r.structures.forEach(s => analyze(s));
  assert.equal(r.structures.reduce((n, s) => n + s.atoms.length, 0), 300); assert.ok(cpuMs() - t < 20000);
});

test('structures of the same atoms with only page numbers between them, on top of each other, are separate', () => {
  const a = alkane(6), b = alkane(6, [0.1, 9, 0]), c = alkane(6, [0.05, 0.1, 0.1], true), all = [...a, ...b, ...c].map(line6);
  // pages of 15 rows, so the page numbers fall inside the structures; the last one lists its carbon atoms first
  const paged = list => list.flatMap((l, i) => (i && i % 15 === 0 ? [String(24 + i / 15), l] : [l]));
  const r = parseCoordinates(['TS1 and its minima', ...paged(all)].join('\n'));
  assert.deepEqual(r.structures.map(s => s.atoms.length), [20, 20, 20]); same(r.structures[0], a); same(r.structures[1], b); same(r.structures[2], c);
  // two molecules of one complex, not on top of each other: one structure
  assert.deepEqual(parseCoordinates(['dimer', ...[...a, ...b].map(line6)].join('\n')).structures.map(s => s.atoms.length), [40]);
  // the next part has a name of its own: no "(1)" on the first
  assert.deepEqual(sizes(parseCoordinates(['TS1', ...a.map(line6), '25', 'TS2', ...c.map(line6)].join('\n'))), [['TS1', 20], ['TS2', 20]]);
  // two dimers: not cut into four
  const d = [...a, ...b, ...alkane(6, [0.1, 0.1, 0.1]), ...alkane(6, [0.2, 9.1, 0.1])];
  assert.deepEqual(parseCoordinates(['dimers', ...paged(d.map(line6))].join('\n')).structures.map(s => s.atoms.length), [40, 40]);
});

test('two columns with a separate atom group in each: the rows of the last page go to their structures, or a notice is given', () => {
  const ion = d => [['Cl', 3 + d, 4.2, 0], ['O', 3.2 + d, 7.6, 0], ['H', 3.2 + d, 8.2, 0.75], ['H', 3.2 + d, 8.2, -0.75]];
  const A = [...alkane(8), ...ion(0)], B = [...alkane(8, [0.3, 0.2, 0.1]), ...ion(0.4)];
  const text = (k, rest) => ['X@A X@B', ...A.slice(0, k), ...B.slice(0, k), ...rest].map(x => (Array.isArray(x) ? line6(x) : x)).join('\n');
  // (everything on one page is one table; the ions come after a page break)
  const r = parseCoordinates(text(26, ['Supplementary Material', '4', '', ...A.slice(26), ...B.slice(26)]));
  assert.equal(r.structures.length, 2); same(r.structures[0], A); same(r.structures[1], B);
  // where the ions of the two columns cannot be told apart (four single atoms): not given to either, and reported
  const lone = [['Cl', 3, 4.2, 0], ['Cl', 3.5, 9, 0], ['Cl', 4, -5, 0], ['Cl', 4.5, -9, 0]], no = parseCoordinates(text(26, ['Supplementary Material', '7', '', ...lone]));
  assert.deepEqual(no.structures.map(s => s.atoms.length), [26, 26, 4]); assert.ok(no.notices.some(n => n.kind === 'columnRest'));
  for (const lang of ['ja', 'en']) assert.ok(strings[lang].warnColumnRest(5, 6, 1, 4).includes('5'));
});

test('rows with the number of each atom in one line, and last digits set apart by the copy', () => {
  const rows = [[1, 'Zn', '0.10000', '0.00200', '0.02000'], [2, 'C', '-1.80000', '-0.03000', '0.47000'], [3, 'H', '-2.17000', '-1.04000', '0.30000'], [4, 'H', '-1.90000', '0.13000', '1.55000'],
    [5, 'C', '2.00000', '0.04000', '-0.42578'], [6, 'H', '2.10000', '0.30000', '-1.48000'], [7, 'H', '2.40000', '-0.97000', '-0.34000']];
  const cut = l => l.replace('-0.42578', '-0.425 78'), head = ['ZnMe2 (staggered) CPCM toluene', 'Centre number Atom type', 'Coordinates (Angstroms)', 'X Y Z'];
  const lines = [...head, ...rows.map(r => r.join(' '))], ok = (r, name) => {
    assert.equal(r.structures.length, 1); const s = r.structures[0];
    assert.deepEqual(s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), rows.map(([, e, ...v]) => [e, ...v.map(Number)])); if (name) assert.equal(s.name, name);
  };
  ok(parseCoordinates(lines.join('\n')), head[0]);
  const r = parseCoordinates(cut(lines.join('\n'))); ok(r, head[0]); assert.ok(r.fixes.some(f => f.kind === 'spacedDigits' && /-0\.425 78/.test(f.text)));
  ok(parseCoordinates(lines.join(' '))); ok(parseCoordinates(cut(lines.join(' ')))); ok(parseCoordinates(cut(rows.map(x => x.join(' ')).join(' '))));
  // a value whose last zeros were left out, before the number of the next atom, is not joined with it
  const short = rows.map((x, i) => i === 4 ? [...x.slice(0, 4), '-0.4257'] : x), q = parseCoordinates(short.map(x => x.join(' ')).join(' '));
  assert.equal(q.structures[0].atoms.length, 7); assert.equal(q.structures[0].atoms[4].zc, -0.4257);
  // a column after the coordinates in every row is kept apart
  const charged = parseCoordinates(rows.map((x, i) => [...x.slice(0, 4), i === 4 ? '-0.425' : x[4], 10 + i].join(' ')).join('\n'));
  assert.equal(charged.structures[0].atoms[4].zc, -0.425);
});

test('a heading that names no structure: the number or the label above it is the name', () => {
  const h = ['Final structure in terms of initial', 'Cartesian coordinates:'], w = z => [`O 0.000000 0.000000 ${z}.117300`, `H 0.000000 0.757200 ${z - 0}.704000`, `H 0.000000 -0.757200 ${z}.704000`];
  const text = ['5', ...h, ...w(0), '6', ...h, ...w(0), 'TS1-7', ...h, ...w(0), '7', ...h, ...w(0)];
  assert.deepEqual(parseCoordinates(text.join('\n')).structures.map(s => [s.name, s.atoms.length]), [['5', 3], ['6', 3], ['TS1-7', 3], ['7', 3]]);
  // a charge carried to the line under the formula
  assert.equal(parseCoordinates(['[Zn(OH2)6]', '2+ CPCM water', 'X Y Z', ...w(0)].join('\n')).structures[0].name, '[Zn(OH2)6] 2+ CPCM water');
});

test('two structures side by side under a caption with (left) and (right): names, rows of the longer column, rows in one line', () => {
  const A = alkane(4), B = alkane(6, [0.3, 0.2, 0.4]), C = [...A.map(([s, x, y, z]) => [s, x + 0.2, y + 0.1, z + 0.3]), ['O', 4, 6, 0], ['H', 4, 6.76, 0.59], ['H', 4, 6.76, -0.59]];
  const table = (l, r) => ['Table S5. Cartesian coordinates of the optimized structures of 4b (left) and 4a (right) in the gas', 'phase; PBE0, def2-TZVP.',
    ...Array.from({ length: Math.max(l.length, r.length) }, (_, i) => [l[i], r[i]].filter(Boolean).map(line6).join(' '))];
  for (const [l, r] of [[A, B], [B, A]]) for (const text of [table(l, r).join('\n'), table(l, r).join(' ')]) {
    const p = parseCoordinates(text);
    assert.deepEqual(sizes(p), [['4b', l.length], ['4a', r.length]]); same(p.structures[0], l); same(p.structures[1], r);
  }
  // the number of all atoms above them, as in an XYZ block: kept as one structure
  const counted = parseCoordinates(['34', 'cluster', table(A, B).slice(2).join(' ')].join('\n'));
  assert.deepEqual(counted.structures.map(s => [s.atoms.length, s.declared]), [[34, 34]]);
  // a water bonded to neither column that lies on none: reported
  const q = parseCoordinates(table(A, C).join('\n')); assert.equal(q.structures.length, 2); assert.ok(q.notices.some(n => n.kind === 'columnTail'));
  for (const lang of ['ja', 'en']) assert.ok(strings[lang].warnColumnTail(5, 6).includes('5'));
  // a group bonded to neither column that would lie on the left one goes to the right one
  const W = [['O', 0.1, 0.1, 0.1], ['H', 0.1, 0.86, 0.69], ['H', 0.1, 0.86, -0.49]], far = A.map(([s, x, y, z]) => [s, x + 9, y, z]), D = [...far, ...W];
  const p = parseCoordinates(table(A, D).join('\n')); assert.deepEqual(sizes(p), [['4b', 14], ['4a', 17]]); same(p.structures[1], D);
});

test('the page number inside a row, before the rest of the page copied column by column', () => {
  const A = alkane(8), v = x => x.toFixed(6), k = 17, cols = [1, 2, 3].map(c => A.slice(k + 1).map(a => v(a[c])));
  const top = ['Octane', 'atom x y z', ...A.slice(0, k).map(line6)], [e, x, y, z] = A[k], syms = A.slice(k + 1).map(a => a[0]);
  for (const cut of [[[e, v(x)], [v(y), v(z)]], [[e, v(x), v(y)], [v(z)]]]) {
    const lines = [...top, cut[0].join(' '), 'S6', cut[1].join(' ')];
    for (const text of [[...lines, ...syms, ...cols.flat()].join('\n'), [...lines, ...syms, ...cols.flat()].join(' ')]) {
      const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['Octane', 26]]); same(r.structures[0], A); assert.equal(r.unread.length, 0);
    }
  }
});

test('names over energies, between rules and with a mark of a transition state; tables with labels like atoms', () => {
  const w = WATER.map(line6), rule = '-'.repeat(60), name = (...head) => parseCoordinates([...head, ...w].join('\n')).structures.map(s => s.name);
  assert.deepEqual(name('3', 'E SCF Done: -76.4257329 A.U.'), ['E']); assert.deepEqual(name('3', 'TS-DE2 SCF Done: -76.4257329 A.U.'), ['TS-DE2']);
  assert.deepEqual(name(rule, "[2'-3']w0", '‡', rule, 'Number of imaginary frequencies:1', 'Electronic energy:HF=-76.16', '......', 'Cartesian Coordinates'), ["[2'-3']w0‡"]);
  assert.deepEqual(name(rule, '2', rule, 'Electronic energy:HF=-76.16', '............', 'Cartesian Coordinates', '............'), ['2']);
  const line = ['84 TS-DE2 SCF Done: -11.5 A.U.', ...alkane(8).map(line6)].join(' ');
  assert.deepEqual(sizes(parseCoordinates(line)), [['TS-DE2', 26]]);
  // atoms in picometers, and one atom with a symbol in small letters, are still read
  assert.equal(parseCoordinates('Coordinates (pm)\nC 0.00 0.00 0.00\nC 154.00 0.00 0.00').structures[0].atoms.length, 2);
  for (const t of ['! HF def2-SVP\n* xyz 0 1\nhe 0.000 0.000 0.000\n*', 'he 0.000 0.000 0.000']) assert.equal(parseCoordinates(t).structures.length, 1, t);
  // the same tables in a document that states a unit elsewhere
  assert.equal(parseCoordinates('Cartesian coordinates are given in angstrom\nC─H…O\nb2 0.01 -0.008 0.007 -0.016 -2.5\nb3 0.009 -0.007 0.006 -0.014 -2.2').structures.length, 0);
  // atoms of one element far from each other and from the origin are still read
  assert.equal(parseCoordinates('Cartesian coordinates (angstrom)\nCs 100.00 0.00 0.00\nCs 104.65 0.00 0.00').structures[0]?.atoms.length, 2);
  // labels in small letters with one more column are still read, with and without a stated unit
  for (const head of ['Coordinates (angstrom)\n', '']) assert.equal(parseCoordinates(head + 'c1 -0.7560 0.0000 0.0000 0.5\nc2 0.7560 0.0000 0.0000 0.5').structures[0]?.atoms.length, 2, head);
  // angles of conformers, and properties of bond critical points
  assert.equal(parseCoordinates('Φ1 Φ2 ΔG\nC1 143.2 16.2 18.9\nC2 133.3 6.3 19.9\nC3 123.2 -3.1 19.9\nC4 113.3 -13.3 19.9').structures.length, 0);
  assert.equal(parseCoordinates('b2 0.01 -0.008 0.007 -0.016 -2.5\nb3 0.009 -0.007 0.006 -0.014 -2.2\nb4 0.006 -0.006 0.005 -0.011 -1.7').structures.length, 0);
});

test('the examples of the page are read in full: no unread rows, and every bond in place', async () => {
  const { findBonds } = await load('coord3d/analyze.js');
  const app = fs.readFileSync(path.join(root, 'coord3d/app.js'), 'utf8');
  const want = { ONE_LINE_EXAMPLE: [['Methanol', 6, 5], ['Dimethyl ether', 9, 8]], COLUMNS_EXAMPLE: [['Acetic acid', 8, 7]], CELLS_EXAMPLE: [['Acetonitrile', 6, 5], ['Methylamine', 7, 6]] };
  for (const [key, list] of Object.entries(want)) {
    const r = parseCoordinates(app.match(new RegExp('const ' + key + ' = `([^`]*)`'))[1]);
    assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length, findBonds(s.atoms).bonds.length]), list, key); assert.equal(r.unread.length, 0, key);
  }
});

test('the heading of the table before the name on one line is not part of the name', () => {
  const w = WATER.map(line6), name = head => parseCoordinates([head, ...w].join('\n')).structures.map(s => s.name);
  assert.deepEqual(name('Cartesian coordinates (Å) Water dimer'), ['Water dimer']); assert.deepEqual(name('Optimized Cartesian coordinates (in Angstrom): TS1'), ['TS1']);
});

test('names whose first part is on the lines above, and names before energies', () => {
  const w = WATER.map(line6), name = (...head) => parseCoordinates([...head, ...w].join('\n')).structures.map(s => s.name);
  assert.deepEqual(name('S0-Min [1', '--K2CO3(H+', ')] (DFT)'), ['S0-Min [1--K2CO3(H+)] (DFT)']);
  assert.deepEqual(name('TS1-Min (2', 'a )'), ['TS1-Min (2a)']);
  assert.deepEqual(name('CH2=CH2(Benchmark, Fig.', 'S13,S14)'), ['CH2=CH2(Benchmark, Fig. S13,S14)']);
  assert.deepEqual(name('Proton transfer with water as', 'proton donor'), ['Proton transfer with water as proton donor']);
  assert.deepEqual(name('SE-ES, E = -76.4257329'), ['SE-ES']); assert.deepEqual(name('SE-ES, E = - 76.4257329'), ['SE-ES']);
  assert.deepEqual(name('cP5 S0 B3LYP/6-31G* E(au): -76.4257329'), ['cP5 S0']);
  assert.deepEqual(name('5) XYZ Coordinates 3-dimer.log SCF (B3PW91) =  -76.4257329 H(298 K)=  -76.4'), ['3-dimer.log']);
  // a row of atoms above is no part of a name
  assert.deepEqual(parseCoordinates([...w, 'x)', ...w].join('\n')).structures.length, 2);
});

test('rows of tables and page numbers that look like one atom are not structures', () => {
  assert.equal(parseCoordinates('M11 -4.6 -3.7 4.4\nMN12-SX -2.2 -1.4 6.8\nMN15 -5.4 -4.5 3.6').structures.length, 0);
  assert.equal(parseCoordinates('0.0209 N + 0.0399 odd\n.\nS18\n0.000\n0.025\n0.050\n0.075').structures.length, 0);
  assert.equal(parseCoordinates('Goodness-of-fit on\nF\n2\n1.058 1.074 1.085').structures.length, 0);
  // a manganese atom labelled MN12 is still read
  assert.equal(parseCoordinates('MN12 0.1000 0.2000 0.3000\nO1 1.9000 0.2000 0.3000').structures[0].atoms[0].sym, 'Mn');
});

test('POSCAR files of VASP in a text: Cartesian coordinates from the lattice, with page numbers between the lines', () => {
  const file = (mode, rows, scale = '1.00000000000000') => ['1) CO on a cell', 'C O', scale, ' 10.0000000000000000 0.0000000000000000 0.0000000000000000', ' -5.0000000000000000 8.0000000000000000 0.0000000000000000', 'S82', ' 0.0000000000000000 0.0000000000000000 20.0000000000000000',
    ' C O', ' 1 2', 'Selective dynamics', mode, rows[0], 'S83', ...rows.slice(1)].join('\n');
  const want = [['C', 0, 4, 2], ['O', 1, 4, 2], ['O', 5, 0, 10]];
  const r = one(file('Direct', [' 0.2500000000000000 0.5000000000000000 0.1000000000000000 F F F', ' 0.3500000000000000 0.5000000000000000 0.1000000000000000 T T T', ' 0.5000000000000000 0.0000000000000000 0.5000000000000000 T T T']));
  same(r, want, 1e-5); assert.equal(r.name, '1) CO on a cell'); assert.ok(kinds(r.result).includes('poscar')); assert.equal(r.result.unread.length, 0);
  same(one(file('Cartesian', want.map(a => ' ' + a.slice(1).map(v => v.toFixed(12)).join(' ') + ' T T T'))), want, 1e-5);
  for (const lang of ['ja', 'en']) assert.ok(JSON.stringify(strings[lang]).includes('POSCAR'));
  // integers in the lattice, the scale and the rows
  same(one('water\n1\n10 0 0\n0 10 0\n0 0 10\nO H\n1 2\nCartesian\n0 0 0.1173\n0 0.7572 -0.4692\n0 -0.7572 -0.4692'), WATER, 1e-5);
  // the converted rows are in angstrom, whatever unit the text states or is chosen on the page
  const text = file('Cartesian', want.map(a => ' ' + a.slice(1).map(v => v.toFixed(12)).join(' ') + ' T T T'));
  for (const s of [one(text, { unit: 'bohr' }), one('All coordinates are given in bohr.\n\n' + text)]) { same(s, want, 1e-5); assert.equal(s.unit, 'angstrom'); assert.equal(s.unitFixed, true); }
});

test('PDB records of several structures without END, with frequencies between them', () => {
  const rec = (a, i) => `HETATM ${i + 1} ${a[0]} 2 2 ${a.slice(1).map(v => v.toFixed(3)).join(' ')}`, part = (name, list) => [name + ':', 'HEADER', ...list.map(rec), '63.85 138.21 256.26 3189.03'];
  const r = parseCoordinates([...part('Ethane', ETHANE), ...part('Water', WATER), ...part('O3', [['O', 0, 0, 0], ['O', 1.27, 0, 0], ['O', -0.6, 1.1, 0]])].join('\n'));
  assert.deepEqual(r.structures.map(s => s.atoms.length), [8, 3, 3]); assert.deepEqual(r.structures.map(s => s.name), ['Ethane', 'Water', 'O3']);
});

test('frequencies beside the rows, with the name and the energies on the first row', () => {
  const f = v => v.toFixed(9), list = [ETHANE, ETHANE.map(([s, x, y, z]) => [s, x + 0.1, y, z])], text = list.flatMap((l, k) => l.map(([s, ...v], i) =>
    `${i ? '' : `TS${k + 1} `}${s} ${v.map(f).join(' ')}${i ? '' : ' -79.830417 0.074500'} ${i ? '924.61 947.63 950.80' : '-210.89 41.51 69.12'}`)).join('\n');
  const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['TS1', 8], ['TS2', 8]]); same(r.structures[0], ETHANE); same(r.structures[1], list[1]);
});

test('a page break with the running title between parts that are not bonded; a row whose symbol lost its capital', () => {
  const A = alkane(6), B = alkane(6, [0, 0, 9]), title = ['Supporting Information', 'S37'];
  // (the title on every page)
  const all = [...A, ...B], text = ['Cluster', ...all.slice(0, 10).map(line6), 'Supporting Information', 'S36', ...all.slice(10, 20).map(line6), ...title, ...all.slice(20).map(line6)].join('\n');
  const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['Cluster', 40]]); same(r.structures[0], all);
  const cut = parseCoordinates(['Butane', ...A.map(line6).map((l, i) => i === 8 ? l.replace(/^\S/, 'r') : l)].join('\n'));
  assert.deepEqual(sizes(cut), [['Butane', 19]]); assert.equal(cut.unread.length, 1);
});

test('a copy in one line: a page number joined to a symbol, and two rows set on each other', () => {
  const A = alkane(8), g = A.map(line6), pair = (a, b) => `${a[0]} ${b[0]} ${a.slice(1).map(v => v.toFixed(6)).join(' ')} ${b.slice(1).map(v => v.toFixed(6)).join(' ')}`;
  const c = A.findIndex((a, i) => i > 3 && i + 1 < A.length && a[0] === A[i + 1][0]);
  const text = ['2.log SCF (B3PW91) = -315.1', ...g.slice(0, c), pair(A[c], A[c + 1]), ...g.slice(c + 2, 16), 'S58' + g[16], ...g.slice(17, 21), g[21] + g[22], ...g.slice(23)].join(' ');
  const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['2.log', 26]]); same(r.structures[0], A);
});

test('the rest of a page copied column by column in one line, with the name of the next structure among the symbols', () => {
  const A = alkane(8), B = alkane(7, [0.3, -0.2, 0.1]), v = x => x.toFixed(5), glue = s => s.replace(/ -/g, '-'), k = 6;
  const rest = [...A.slice(k), ...B], syms = [...A.slice(k).map(a => a[0]), '3PN', ...B.map(a => a[0])], vals = [1, 2, 3].flatMap(c => rest.map(a => v(a[c])));
  const head = A.slice(0, k).map(a => `${a[0]} ${a.slice(1).map(v).join(' ')}`).join(' ');
  for (const page of ['15', '5', 'S7', '']) {
    const r = parseCoordinates(glue(`3P2 ${head} ${page}${syms.join(' ')} ${vals.join(' ')}`));
    assert.deepEqual(sizes(r), [['3P2', 26], ['3PN', 23]], page); same(r.structures[0], A, 1e-5); same(r.structures[1], B, 1e-5); assert.equal(r.unread.length, 0);
  }
  // the copy ends within the z values: the first structure is complete, and the rows without z are reported
  const cut = parseCoordinates(glue(`3P2 ${head} 5${syms.join(' ')} ${vals.slice(0, -B.length).join(' ')}`));
  assert.deepEqual(sizes(cut), [['3P2', 26]]); same(cut.structures[0], A, 1e-5); assert.equal(cut.unread.length, B.length);
  // the year of the publisher's line joined to the first symbol is no page number
  const year = parseCoordinates(`Octane ${head} Downloaded from example.org by A. B. on 21 December 2026${A.slice(k).map(a => a[0]).join(' ')} ${[1, 2, 3].flatMap(c => A.slice(k).map(a => v(a[c]))).join(' ')}`);
  assert.deepEqual(sizes(year), [['Octane', 26]]); same(year.structures[0], A, 1e-5);
});

test('a P or Si atom with four bonds, held near a metal by a neighbor, is not bonded to the metal', () => {
  // a four-membered ring M-N-P-C: M at the origin, N and C bound to it, P with two more C behind (made up)
  const ring = (dx, e = 'P', nc = 1.60) => { const h = Math.sqrt(nc ** 2 - 1.25 ** 2);
    return [['Rh', 0, 0, 0], ['N', dx - h, 1.25, 0], ['C', dx - h, -1.25, 0], [e, dx, 0, 0], ['C', dx + 0.9, 0, 1.5], ['C', dx + 0.9, 0, -1.5]].map(([s, x, y, z]) => ({ sym: s, z: SYMBOLS.indexOf(s), x, y, zc: z })); };
  const has = (a, i, j) => findBonds(a).bonds.some(([p, q]) => (p === i && q === j) || (p === j && q === i));
  assert.ok(!has(ring(2.76), 0, 3)); assert.ok(has(ring(2.76), 0, 1)); assert.ok(has(ring(2.76), 0, 2)); assert.ok(has(ring(2.76), 1, 3));
  assert.ok(!has(ring(2.80, 'Si', 1.75), 0, 3));
  // at a bond length: drawn
  assert.ok(has(ring(2.45), 0, 3));
  // three bonds only (a phosphine with a lone pair), or a fourth atom still far away: drawn
  assert.ok(has(ring(2.76).slice(0, 5), 0, 3)); const forming = ring(2.76); forming[5].x += 0.5; assert.ok(distance(forming[3], forming[5]) > 2); assert.ok(has(forming, 3, 5) && has(forming, 0, 3));
});

test('a few rows between the publisher\'s line and the page number, bonded only through the rows of the next page', () => {
  const A = alkane(10), stamp = 'Downloaded from example.org/article-supplement/1/ by guest on 24 December 2026', row = a => line6(a);
  // rows 11-26 from the next page; the two rows set apart are the end of the chain, not bonded to the rows above
  const top = A.slice(0, 11), far = A.slice(-2), rest = A.slice(11, -2), want = [...top, ...far, ...rest];
  for (const text of [`Decane ${top.map(row).join(' ')} ${stamp}${far.map(row).join(' ')} S180 ${rest.map(row).join(' ')}`, ['Decane', ...top.map(row), stamp, ...far.map(row), 'S180', ...rest.map(row)].join('\n')]) {
    const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['Decane', 32]]); same(r.structures[0], want); assert.equal(r.unread.length, 0);
  }
  // another molecule after the line stays apart
  const B = alkane(4, [0.2, 0.3, 0.1]), two = parseCoordinates([...A.map(row), stamp, ...B.slice(0, 3).map(row), 'S180', ...B.slice(3).map(row)].join('\n'));
  assert.equal(two.structures[0].atoms.length, 32); assert.ok(two.structures.length >= 2);
});

test('two tables side by side under one line with both names and multiplicities, repeated on each page', () => {
  const A = alkane(12), B = alkane(4, [0.3, 0.2, 0.4]), row = a => line6(a), head = '[(L)X]2 | multiplicity 3 (UKS) Bu-H | multiplicity 1 (RKS)';
  // the rows of both, then the rest of the longer table; a new page after row 6 and after row 25
  const table = (L, R) => Array.from({ length: Math.max(L.length, R.length) }, (_, k) => [L[k], R[k]].filter(Boolean).map(row).join(' '));
  const pages = (rows, h) => [h, ...rows.slice(0, 6), '99', h, ...rows.slice(6, 25), '100', h, ...rows.slice(25)];
  for (const [L, R] of [[A, B], [B, A]]) for (const lines of [pages(table(L, R), head), pages(table(L, R), head.replace('[(L)X]2', '(\nL)X')).join('\n').split('\n'), [pages(table(L, R), head).join(' ')]]) {
    const r = parseCoordinates(lines.join('\n')), name = lines[0] === '(' ? '(L)X (UKS)' : '[(L)X]2 (UKS)';
    assert.deepEqual(sizes(r), [[name, L.length], ['Bu-H (RKS)', R.length]]); same(r.structures[0], L); same(r.structures[1], R);
    assert.deepEqual(r.structures.map(s => s.mult), [3, 1]); assert.equal(r.unread.length, 0); assert.ok(r.fixes.some(x => x.kind === 'pairedTables'));
  }
  // text before and after, and two such pairs one after the other, with and without line breaks
  const all = ['Coordinates are given below.', ...pages(table(A, B), head), head.replace('(L)X', 'M'), ...table(B, A), '7 Crystal data', 'Ethane', ...alkane(2).map(row)];
  for (const text of [all.join('\n'), all.slice(1, -10).join(' ')]) {
    const r = parseCoordinates(text), n = sizes(r); assert.deepEqual(n.slice(0, 4), [['[(L)X]2 (UKS)', 38], ['Bu-H (RKS)', 14], ['[M]2 (UKS)', 14], ['Bu-H (RKS)', 38]]);
    if (text.includes('Ethane')) { assert.deepEqual(n.slice(4), [['Ethane', 8]]); same(r.structures[4], alkane(2)); }
    same(r.structures[2], B); same(r.structures[3], A); assert.equal(r.unread.length, 0);
  }
  // the same molecule in two spin states keeps both apart by name
  const two = parseCoordinates([head.replace('Bu-H', '[(L)X]2').replace('(RKS)', '(UKS)'), ...table(A, A)].join('\n'));
  assert.deepEqual(sizes(two), [['[(L)X]2 (UKS), multiplicity 3', 38], ['[(L)X]2 (UKS), multiplicity 1', 38]]);
  // one table under a line with one state is read as before
  const one = parseCoordinates(['TS1 | multiplicity 3 (UKS)', ...A.map(row)].join('\n')); assert.deepEqual(sizes(one), [['TS1 (UKS)', 38]]); assert.ok(!one.fixes.some(x => x.kind === 'pairedTables'));
});

test('long runs of digits, spaces, tabs, symbols and lines of one value are read at once', () => {
  // (each of these took from seconds to minutes: an expression or a scan that started again at every character, token or line)
  const methane = 'C 0.0000 0.0000 0.0000\nH 0.6300 0.6300 0.6300\nH -0.6300 -0.6300 0.6300\nH -0.6300 0.6300 -0.6300\nH 0.6300 -0.6300 -0.6300';
  const inputs = {
    'digits before a unit': `${'1'.repeat(3000)} a.u.`,
    'digits': `${'0'.repeat(20000)}S`,
    'spaces after a row': `C 0.1 0.2 0.3${' '.repeat(40000)}x`,
    'tabs after a row': `A 0.0 0.0 0.0${'\t'.repeat(300)}${' '.repeat(300)}\t!`,
    'tabs before the line of a publisher': `H 0.1 0.2 0.3${'\t'.repeat(100000)}Downloaded`,
    'column headings': 'Atom X Y Z '.repeat(9000),
    'decimals with no space': `${'.0\t.00'.repeat(30)}.`,
    'energies and units': `TS1 G=0.0 ${'Δ=0 AU\t'.repeat(40)}T`,
    'separators': `TS1 charge 0 ${' ,'.repeat(40)} x`,
    'symbols on one line': 'C1 '.repeat(10000),
    'symbols, one per line': 'C1\n'.repeat(20000),
    'lines of 1': '1\n'.repeat(30000),
  };
  for (const [what, text] of Object.entries(inputs)) {
    const t0 = Date.now(), r = parseCoordinates(`${methane}\n${text}\n${methane}`), ms = Date.now() - t0;
    assert.ok(ms < 3000, `${what}: ${ms} ms`);
    // (the two molecules around the line are read; the line may add an atom to them)
    assert.ok(r.structures.reduce((n, s) => n + s.atoms.length, 0) >= 10, what);
  }
  // corrections of 50,000 lines are grouped at once, each line once
  const fixes = Array.from({ length: 100000 }, (_, i) => ({ line: (i >> 1) + 1, kind: i % 4 < 2 ? 'minus' : 'joined', text: '' }));
  const t0 = Date.now(), groups = summarizeFixes(fixes);
  assert.ok(Date.now() - t0 < 2000); assert.deepEqual(groups.map(g => [g.kind, g.lines.length, g.items.length]), [['joined', 25000, 25000], ['minus', 25000, 25000]]);
  // what the changed expressions read is unchanged: an exponent with D, a name after a tab, values with no space
  const d = parseCoordinates('H 0.0 0.0 0.0\nH 7.4D-01 0.0 0.0').structures[0];
  assert.equal(d.atoms[1].x, 0.74);
  const tail = cleanLine('O 1.2000 0.0000 0.0000 \t\t  next one \t ');
  assert.equal(tail.text, 'O 1.2000 0.0000 0.0000'); assert.equal(tail.tail, 'next one'); assert.ok(tail.fixes.has('tailCut'));
  assert.equal(cleanLine('O 1.2000 0.0000 0.0000 \t next \t one').tail, '');
  assert.equal(cleanLine('H 1.5d+00 2.D-1 0.3D0 1d5x').text, 'H 1.5E+00 2.E-1 0.3E0 1d5x');
});

test('lines of results and methods over the rows are not names; the name or number above them is', () => {
  const A = alkane(6), row = a => line6(a), rows = A.map(row), names = text => parseCoordinates(text).structures.map(s => s.name);
  const SCF = ['SCF Done: E(RwB97XD) = -2040.60093966 A.U.', 'Sum of electronic and thermal Free Energies = -2039.896292 A.U.'];
  // two structures one after the other stay two, each under its own name
  assert.deepEqual(names(['INT1', ...SCF, 'no imaginary frequency', ...rows, 'TS1', ...SCF, 'νi = –123.18 cm-1', ...rows].join('\n')), ['INT1', 'TS1']);
  assert.deepEqual(names(['Int 1', 'ni = 0', ...rows, 'TS2', 'ni = 1', ...rows].join('\n')), ['Int 1', 'TS2']);
  assert.deepEqual(names(['Table S5. Coordinates of [15]+', '(LANL2DZ/CAM-B3LYP).', ...rows].join('\n')), ['Table S5. Coordinates of [15]+']);
  // the number before the first symbol, under a heading of columns and after the parts of an energy
  const num = n => [`${n} ${rows[0]}`, ...rows.slice(1), 'Coulomb energy = 1243.576182', 'Nuclear repulsion energy = 868.227414'];
  assert.deepEqual(names(['No. Cartesian coordinates, energies', ...num(1), ...num(2)].join('\n')), ['1', '2']);
  // a number alone over energies, in a text whose pages are S20, S21 ...
  const energy = ['M06-2x/BSI SCF energy: -3022.135263a.u.', 'M06-2x/BSII free energy in solution: -3022.549138a.u.'];
  assert.deepEqual(names(['S20', 'Bu3P', ...energy, ...rows, 'S21', '1', ...energy, ...rows, 'S22', '2', ...energy, ...rows].join('\n')), ['Bu3P', '1', '2']);
  assert.deepEqual(names(['12', 'Bu3P', ...energy, ...rows, '13', ...energy, ...rows].join('\n')), ['Bu3P', '']);
  // the number of the atoms over the energies stays their number, and the name stands before the method
  assert.deepEqual(names(['S20', 'S21', 'S22', '20', 'Structure C E(RB3LYP) = -1858.44645747 Is +20.5 kcal/mol above baseline', ...rows].join('\n')), ['Structure C']);
  assert.deepEqual(names(['TS1', 'E(scf) = -4088.17 a.u.', '\uF06Emin = -179.98 cm-1', ...rows].join('\n')), ['TS1']);
  // (one of the 20 rows cannot be read: the number is not taken for a name, and the missing row is reported)
  const lost = parseCoordinates(['S20', 'S21', 'S22', '20', 'SCF energy: -1858.446457 a.u.', ...rows.slice(0, 19), '?? 1.2'].join('\n'));
  assert.deepEqual(lost.structures.map(s => [s.name, s.atoms.length, s.declared]), [['', 19, 20]]);
  // the number of repeating units and a vibrational level are names, a method before the energy is not
  for (const n of ['n = 5', 'v = 1']) assert.deepEqual(names([n, ...rows].join('\n')), [n]);
  assert.deepEqual(names(['TS2', 'B3LYP/6-31G(d) E(RB3LYP) = -40.5', ...rows].join('\n')), ['TS2']);
  // XYZ blocks on pages S20, S21 ...: a number that does not agree with the rows is reported, and is no name (also a smaller one)
  const block = (n, i) => [`S${20 + i}`, String(n), `SCF energy: -${100 + i}.123456`, ...rows];
  for (const n of [17, 23]) assert.deepEqual(parseCoordinates([20, 20, n, 20].flatMap(block).join('\n')).structures.map(s => [s.name, s.declared]), [['', 20], ['', 20], ['', n], ['', 20]]);
  // (also when one number of two agrees)
  for (const [m, n] of [[20, 17], [17, 20]]) assert.deepEqual(parseCoordinates([...block(m, 0), ...block(n, 1), 'S22'].join('\n')).structures.map(s => [s.name, s.declared]), [['', m], ['', n]]);
  // "TS2/3" is the name of a transition state, "M06/def2-TZVP/SMD" a method
  assert.deepEqual(names(['TS2/3', ...rows, 'Table 1', 'M06/def2-TZVP/SMD', ...rows].join('\n')), ['TS2/3', 'Table 1']);
  // a long path over the rows is read at once
  const start = cpuMs(); parseCoordinates([`${'calculation/'.repeat(12)}ts1.log`, ...rows].join('\n')); assert.ok(cpuMs() - start < 2000);
  // energies with an index; a charge, a number or a note in parentheses under the name
  assert.deepEqual(names(['Water', 'E0 = -188.514763', 'H (298 K) = -188.511201', ...rows, '[2]2–', '(including dummy atoms)', 'ESCF = –748.1310879 Ha', 'νmin = 36.45 cm–1', ...rows].join('\n')), ['Water', '[2]2– (including dummy atoms)']);
  assert.deepEqual(names(["[3'-Cr2]", '2–', 'ESCF = –3516.3577171 Ha', ...rows, 'Indol-11-one', '(2)', 'E0 = -722.494471', ...rows].join('\n')), ["[3'-Cr2] 2–", 'Indol-11-one (2)']);
  // letters of the Symbol font, with the formula above
  assert.deepEqual(names(['Ac(L)+', ' \uF044(\uF064\uF06C\uF064)(\uF064\uF06C\uF064)', ...rows].join('\n')), ['Ac(L)+ Δ(δλδ)(δλδ)']);
  assert.deepEqual(names(['Compound I3', '-', 'in dichloromethane solution', 'Cartesian Coordinates', ...rows].join('\n')), ['Compound I3- in dichloromethane solution']);
});

test('a row of a table of charges and the rest of a reference are not atoms', () => {
  const A = alkane(6), rows = A.map(a => line6(a));
  for (const text of [['Atom 1a 1b 1c', 'OTHF -0.57 -0.58 -0.57', 'Cl -0.44 -0.43 -0.44'], ['Co(d) 0.25 0.32 0.33', 'Co(e) 0.40 0.56 0.56', 'As -0.13 -0.16 -0.15'], ['14. (a) A. D. Becke, J. Chem. Phys., 1993, 98, 5648; (b) C. Lee, Phys. Rev.', 'B, 1988, 37, 785.']]) {
    const r = parseCoordinates([...text, '7', 'Hexane', ...rows].join('\n')); assert.deepEqual(sizes(r), [['Hexane', 20]]); same(r.structures[0], A);
  }
  // an ion with two decimals beside a formula is kept
  assert.equal(parseCoordinates('Chloride\nCl 0.10 0.20 0.30').structures.length, 1);
});

test('a block of a file format in a pasted text does not hide the plain tables around it', () => {
  const A = alkane(3), B = alkane(2, [0.4, 0.2, 0.1]), before = ['Optimized geometries', '', 'Propane', ...A.map(a => line6(a)), ''], after = ['', 'Ethane', ...B.map(a => line6(a))];
  const mol = ['CO', '  made up', '', '  2  1  0  0  0  0  0  0  0  0999 V2000', '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0', '    1.1300    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0', '  1  2  3  0', 'M  END'];
  const blocks = {
    PDB: ['HETATM    1  C1  UNL A   1       0.000   0.000   0.000  1.00  0.00           C', 'HETATM    2  O1  UNL A   1       1.130   0.000   0.000  1.00  0.00           O', 'END'],
    'MOL/SDF': mol,
    MOL2: ['@<TRIPOS>MOLECULE', 'CO', ' 2 1 1', 'SMALL', 'NO_CHARGES', '', '@<TRIPOS>ATOM', ' 1 C1 0.0000 0.0000 0.0000 C.1 1 UNL 0.0', ' 2 O1 1.1300 0.0000 0.0000 O.2 1 UNL 0.0', '@<TRIPOS>BOND', ' 1 1 2 3'],
    Molden: ['[Molden Format]', '[Atoms] Angs', 'C 1 6 0.0000 0.0000 0.0000', 'O 2 8 1.1300 0.0000 0.0000'],
    CIF: ['data_CO', '_cell_length_a 10.0', '_cell_length_b 10.0', '_cell_length_c 10.0', '_cell_angle_alpha 90', '_cell_angle_beta 90', '_cell_angle_gamma 90', 'loop_', '_atom_site_label', '_atom_site_fract_x', '_atom_site_fract_y', '_atom_site_fract_z', 'C1 0.0 0.0 0.0', 'O1 0.113 0.0 0.0']
  };
  for (const [format, block] of Object.entries(blocks)) {
    const r = parseCoordinates([...before, ...block, ...after].join('\n')), at = r.structures.map(s => s.atoms.map(a => a.sym).join('')).indexOf('CO');
    assert.equal(r.structures.length, 3, format); assert.equal(at, 1, format); assert.equal(r.unread.length, 0, format);
    assert.deepEqual([r.structures[0].name, r.structures[2].name], ['Propane', 'Ethane'], format); same(r.structures[0], A); same(r.structures[2], B);
    assert.equal(r.structures[2].from, before.length + block.length + 3, format); assert.equal(r.structures[2].atoms[0].line, before.length + block.length + 3, format);
    assert.ok(r.notices.some(x => x.kind === 'format' && x.format === format));
    // (the same block alone, and in a file named after its format, is read as before)
    assert.deepEqual(parseCoordinates(block.join('\n')).structures.map(s => s.atoms.map(a => a.sym).join('')), ['CO'], format);
  }
  assert.equal(parseCoordinates(['=== a.pdb ===', ...before, ...blocks.PDB, ...after].join('\n')).structures.length, 1);
  // a PDB block is named by the heading over it
  assert.deepEqual(parseCoordinates([...before, 'Docking pose', ...blocks.PDB, ...after].join('\n')).structures.map(s => s.name), ['Propane', 'Docking pose', 'Ethane']);
  // the notices of the block point to its structure
  const flat = parseCoordinates([...before, ...mol.slice(0, 3), '  3  2' + mol[3].slice(6), ...mol.slice(4, 6), '    2.2600    0.0000    0.0000 O   0  0', '  1  2  2  0', '  1  3  2  0', 'M  END', ...after].join('\n'));
  assert.deepEqual(flat.notices.filter(x => x.kind === 'flat').map(x => x.structure), [1]);
});

test('MOL blocks copied from a PDF: names over the counts line, page lines inside, spaces lost', () => {
  const block = (name, more = []) => [name, '3 2 0 0 0 0 0 0 0 0999 V2000', '0.0000 0.0000 0.1173 O 0 0 0 0 0 0 0 0 0 0 0 0', '0.0000 0.7572 -0.4692 H 0 0 0 0 0 0 0 0 0 0 0 0', ...more, '0.0000 -0.7572 -0.4692 H 0 0 0 0 0 0 0 0 0 0 0 0', '1 2 1 0 0 0 0', '1 3 1 0 0 0 0', 'M END'];
  const text = ['S0. Geometries of the compounds', 'Curcuminoids', ...block('1A: water S0', ['Supplementary Information (SI) for a journal.', 'S2']), ...block('1B: water S1'), '', ...block('1C: water', ['']).map(l => ` ${' '.repeat(6)}${l}`)];
  const r = parseCoordinates(text.join('\n'));
  assert.deepEqual(r.structures.map(s => [s.name.trim(), s.atoms.length, s.declared]), [['1A: water S0', 3, 3], ['1B: water S1', 3, 3], ['1C: water', 3, 3]]); assert.equal(r.unread.length, 0);
  for (const s of r.structures) assert.deepEqual([s.input.unchecked, s.input.bonds.map(b => b.slice(0, 2).join('-'))], [false, ['0-1', '0-2']]);
});

test('two tables side by side end where the next structure starts', () => {
  const A = alkane(6, [5, 5, 5]), B = alkane(3), C = alkane(2, [-3, 2, 1]), row = a => line6(a), head = 'Hexane | multiplicity 3 (UKS) Propane | multiplicity 1 (RKS)';
  const rows = A.map((a, i) => [a, B[i]].filter(Boolean).map(row).join(' '));
  for (const [gap, last] of [[['', '8', ''], ['', 8]], [[''], ['', 8]], [['12'], ['', 8]], [['', 'Ethane'], ['Ethane', 8]]]) {
    const r = parseCoordinates([head, ...rows, ...gap, ...C.map(row)].join('\n'));
    assert.deepEqual(sizes(r), [['Hexane (UKS)', 20], ['Propane (RKS)', 11], last]); [A, B, C].forEach((x, i) => same(r.structures[i], x));
  }
  // rows of the longer table after an empty line, a page number or an empty line after every row are still its rows
  for (const lines of [[...rows.slice(0, 14), '', ...rows.slice(14)], [...rows.slice(0, 14), '99', ...rows.slice(14)], rows.flatMap(x => [x, ''])]) {
    const r = parseCoordinates([head, ...lines].join('\n')); assert.deepEqual(sizes(r), [['Hexane (UKS)', 20], ['Propane (RKS)', 11]]); same(r.structures[0], A);
  }
});

test('tables of distances, states, compounds and vectors are not atoms', () => {
  const none = { bonds: ['Selected distances', 'C-C 1.540 1.532 1.528', 'C-N 1.470 1.465 1.461', 'O-H 0.960 0.965 0.962'], bonds2: ['Fe-N 2.012 2.034 2.021', 'C-O 1.230 1.241 1.238'], states: ['S1 3.4512 359.25 0.1234', 'S2 3.8921 318.55 0.0021', 'S3 4.1203 300.91 0.4512'], states2: ['T1 2.1012 0.0000 0.0012', 'S1 3.4512 0.1234 0.0020', 'S2 3.8921 0.0021 0.0011'],
    spin: ['Table S6. Spin densities', 'Fe 3.812 3.901 3.855', 'O 0.412 0.398 0.405'], roman: ['I 0.00 0.00 0.00', 'II 12.34 11.98 13.02', 'IV 22.10 21.50 23.75', 'V 3.21 3.05 4.10'], lattice: ['a 10.1234 0.0000 0.0000', 'b 0.0000 11.2345 0.0000', 'c 0.0000 0.0000 12.3456'], matrix: ['X 0.9000 0.1000 0.0000', 'Y -0.1000 0.9000 0.0000', 'Z 0.0000 0.0000 1.0000'] };
  for (const [k, lines] of Object.entries(none)) assert.equal(parseCoordinates(lines.join('\n')).structures.length, 0, k);
  // S8, the last two S of a table after a page break, and carbons and nitrogens with an atom type of Amber
  const ring = Array.from({ length: 8 }, (_, k) => `S${k + 1} ${(2.35 * Math.cos(k * Math.PI / 4)).toFixed(4)} ${(2.35 * Math.sin(k * Math.PI / 4)).toFixed(4)} ${k % 2 ? '-0.5000' : '0.5000'}`);
  assert.deepEqual(sizes(parseCoordinates(ring.join('\n'))), [['', 8]]);
  assert.deepEqual(sizes(parseCoordinates(['C1 0.0000 0.0000 0.0000', 'C2 1.5000 0.0000 0.0000', '', 'S15', '', 'S1 -0.9000 1.5600 0.0000', 'S2 2.4000 -1.5600 0.0000'].join('\n'))), [['', 4]]);
  assert.deepEqual(parseCoordinates('C-C 0.0000 0.0000 0.0000\nO-O 1.2000 0.0000 0.0000\nN-N -0.7000 1.1500 0.0000').structures[0].atoms.map(a => a.sym), ['C', 'O', 'N']);
});

test('a column of masses, and the number of the atom after its atomic number', () => {
  const want = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]], xyz = want.map(a => a.slice(1).map(v => v.toFixed(6)).join(' ')), mass = ['15.9949', '1.0078', '1.0078'];
  const texts = [xyz.map((v, k) => `${want[k][0]} ${mass[k]} ${v}`), xyz.map((v, k) => `${k + 1} ${want[k][0]} ${mass[k]} ${v}`), [0, 1].map(k => `${want[k][0]} ${mass[k]} ${xyz[k]}`).concat('S12', `H 1.0078 ${xyz[2]}`), xyz.map((v, k) => `${[8, 1, 1][k]} ${k + 1} ${v}`)];
  for (const t of texts) { const r = parseCoordinates(t.join('\n')); assert.equal(r.structures.length, 1, t[0]); assert.deepEqual(r.structures[0].atoms.map(a => [a.sym, a.x, a.y, a.zc]), want, t[0]); }
  // values that are not all masses are coordinates with one more column, and "number, atomic number" stays as it is
  assert.deepEqual(parseCoordinates('C 12.0110 0.0000 0.0000 0.1000\nC 13.4110 0.0000 0.0000 0.1000\nH 14.0000 0.5000 0.9000 0.1000').structures[0].atoms.map(a => a.x), [12.011, 13.411, 14]);
  assert.deepEqual(parseCoordinates('1 6 0.0000 0.0000 0.0000\n2 7 1.1600 0.0000 0.0000\n3 8 2.3000 0.3000 0.0000').structures[0].atoms.map(a => a.sym), ['C', 'N', 'O']);
});

test('headings of program output, "Total charge" and names with a note side by side', () => {
  const rows = ['O 0.000000 0.000000 0.117300', 'H 0.000000 0.757200 -0.469200', 'H 0.000000 -0.757200 -0.469200'], first = text => { const s = parseCoordinates(text).structures[0]; return [s.name, s.charge ?? null, s.mult ?? null]; };
  for (const h of ['ATOMIC COORDINATES', 'Output coordinates in angstroms (scale by 1.889725989 to convert to a.u.)', 'Standard Nuclear Orientation (Angstroms)\n    I     Atom           X                Y                Z']) assert.deepEqual(first([h, ...rows].join('\n')), ['', null, null], h);
  assert.deepEqual(first(['Water', 'Geometry (in Angstrom), charge = 0, multiplicity = 1:', ...rows].join('\n')), ['Water', 0, 1]);
  assert.deepEqual(first(['Total charge: -2, spin multiplicity: 3', ...rows].join('\n')), ['', -2, 3]); assert.deepEqual(first(['TS1, total charge +1, multiplicity 2', ...rows].join('\n')), ['TS1', 1, 2]);
  const A = alkane(4), B = alkane(4, [0.3, 0.2, 0.4]), v = a => a.slice(1).map(x => x.toFixed(5)).join(' ');
  const r = parseCoordinates(['Table S1. Coordinates', 'atom', 'x y z x y z', 'M-1 (anti-trans-1) M-2 (syn-trans-1)', ...A.map((a, i) => `${a[0]}${i + 1} ${v(a)} ${v(B[i])}`)].join('\n'));
  assert.deepEqual(sizes(r), [['M-1 (anti-trans-1)', 14], ['M-2 (syn-trans-1)', 14]]);
});

test('a unit chosen on the page against the one given with the table is reported', () => {
  const rows = 'O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692', at = (text, unit) => parseCoordinates(text, { unit }).notices.filter(x => x.kind === 'unitChosen').map(x => [x.line, x.unit, x.stated]);
  assert.deepEqual(at(`Cartesian coordinates (Angstrom)\nwater\n${rows}`, 'bohr'), [[1, 'bohr', 'angstrom']]); assert.deepEqual(at(`Coordinates in Bohr\nwater\n${rows}`, 'angstrom'), []); // (0.5 A apart in bohr: that line is not taken as the unit)
  const far = rows.replace(/-?\d\.\d+/g, v => (v / 0.529177).toFixed(4)); assert.deepEqual(at(`Coordinates in Bohr\nwater\n${far}`, 'angstrom'), [[1, 'angstrom', 'bohr']]);
  for (const [text, unit] of [[`water\n${rows}`, 'bohr'], [`Cartesian coordinates (Angstrom)\nwater\n${rows}`, 'angstrom'], [`Cartesian coordinates (Angstrom)\nwater\n${rows}`, 'auto']]) assert.deepEqual(at(text, unit), []);
  // one line that holds for two structures is reported once
  assert.equal(at(`Cartesian coordinates (Angstrom)\nwater\n${rows}\n\nwater 2\n${rows}`, 'bohr').length, 1);
});

// what is read, in short: "O:0/0/0.117 H:..."
const read = (text, options) => parseCoordinates(text, options).structures.map(s => s.atoms.map(a => `${a.sym}:${[a.x, a.y, a.zc].map(v => +v.toFixed(3)).join('/')}`).join(' '));

test('file formats: elements, units and columns that were read wrongly (whole review of December 2026)', () => {
  const kinds = text => parseCoordinates(text).notices.filter(x => x.kind !== 'format').map(x => x.kind);
  // Molden: the charge left after the core electrons in place of the atomic number; a ghost atom; no unit stated
  assert.deepEqual(read('[Molden Format]\n[Atoms] AU\nAu 1 19 0.0 0.0 0.0\nCl 2 7 0.0 0.0 4.3\n[GTO]\n'), ['Au:0/0/0 Cl:0/0/2.275']);
  assert.deepEqual(read('[Molden Format]\n[Atoms] AU\nC1 1 6 0.0 0.0 0.0\nO 2 8 0.0 0.0 2.13\n[GTO]\n'), ['C:0/0/0 O:0/0/1.127']);
  const angs = '[Atoms]\nO 1 8 0.0 0.0 0.117790\nH 2 1 0.0 0.755453 -0.471161\nH 3 1 0.0 -0.755453 -0.471161\n', bohr = '[Atoms]\nO 1 8 0.0 0.0 0.2226\nH 2 1 0.0 1.4276 -0.8904\nH 3 1 0.0 -1.4276 -0.8904\nBq 4 0 0.0 0.0 3.0\nH 5 0 0.0 0.755453 3.6\n', W = 'O:0/0/0.118 H:0/0.755/-0.471 H:0/-0.755/-0.471';
  assert.deepEqual(read(angs), [W]); assert.deepEqual(read(bohr), [W]); assert.deepEqual([kinds(angs), kinds(bohr)], [['noUnit'], ['noUnit']]);
  assert.deepEqual(read(bohr, { unit: 'angstrom' }), ['O:0/0/0.223 H:0/1.428/-0.89 H:0/-1.428/-0.89']); assert.equal(parseCoordinates(bohr).fixes.filter(x => x.kind === 'dummy').length, 2);
  // one row "atomic number x y z" with a whole number among the coordinates, beside rows that are read: reported
  assert.deepEqual(kinds('6 0.0000 0.0000 0\n8 1.2000 0.0000 0.0000\n1 -0.5500 0.9400 0.0000\n1 -0.5500 -0.9400 0.0000'), ['zInteger']);
  // the shells of a basis set (GFInput) and the ModRedundant lines of a Gaussian input are no atoms
  const water = 'O 0.0 0.0 0.117\nH 0.0 0.757 -0.468\nH 0.0 -0.757 -0.468', one = ['O:0/0/0.117 H:0/0.757/-0.468 H:0/-0.757/-0.468'];
  assert.deepEqual(read(`${water}\n\n S   3 1.00       0.000000000000\n      0.1873113696D+02  0.3349460434D-01\n      0.2825394365D+01  0.2347269535D+00\n      0.6401216923D+00  0.8137573262D+00\n P   1 1.00       0.000000000000\n      0.1612777588D+00  0.1000000000D+01\n ****`), one);
  for (const last of ['B 1 3 F', 'B 1 3 1.20']) assert.deepEqual(read(`# opt=modredundant b3lyp/6-31g(d)\n\nwater\n\n0 1\n${water}\n\nB 1 2 1.10\n${last}\n\n`), one);
  assert.deepEqual(read('B 1.0 2.0 1.10\nF 1.0 2.0 2.41\nF 2.13 2.0 0.45\nF -0.13 2.0 0.45').length, 1);
  // PDB: ions whose name begins in column 14; alternate locations and a serial number of five digits in records that lost their columns
  const ion = (m, i) => `HETATM${String(i + 1).padStart(5)}  ${m.padEnd(3)}${m.padStart(4)} A${String(i + 1).padStart(4)}    ${[4 * i, 0, 0].map(v => v.toFixed(3).padStart(8)).join('')}  1.00  0.00`;
  const ions = ['NA', 'CA', 'FE', 'CU', 'HG', 'ZN', 'CL']; assert.deepEqual(parseCoordinates(ions.map(ion).join('\n')).structures[0].atoms.map(a => a.sym.toUpperCase()), ions);
  const alt = parseCoordinates(['ATOM 1 N SER A 1 0.000 0.000 0.000 1.00 0.00 N', 'ATOM 2 CA SER A 1 1.450 0.000 0.000 1.00 0.00 C', 'ATOM 3 CB ASER A 1 2.000 1.400 0.000 0.60 0.00 C', 'ATOM 4 CB BSER A 1 2.000 1.100 0.900 0.40 0.00 C', 'ATOM 5 OG ASER A 1 3.400 1.400 0.000 0.60 0.00 O', 'ATOM 6 OG BSER A 1 3.400 1.100 0.900 0.40 0.00 O'].join('\n'));
  assert.equal(alt.structures[0].atoms.map(a => a.sym).join(''), 'NCCO'); assert.equal(alt.fixes.filter(x => x.kind === 'altLoc').length, 2);
  assert.deepEqual(read('HETATM 9999 C1 UNL A 1 0.000 0.000 0.000 1.00 0.00\nHETATM10000 C2 UNL A 1 1.500 0.000 0.000 1.00 0.00\nHETATM10001 O HOH A 1 5.000 0.000 0.000 1.00 0.00'), ['C:0/0/0 C:1.5/0/0 O:5/0/0']);
  // DFTB+ gen: the second number is the place in the line of symbols; F: fractions of the lattice vectors
  assert.deepEqual(read('4  C\nC      S      O      H\n     1 1     -1.343174     -0.203871      0.029824\n     2 2     -0.030002      0.889066     -0.565146\n     3 3      0.028409      2.068836      0.359407\n     4 4     -2.303593      0.297826     -0.110012\n'), ['C:-1.343/-0.204/0.03 S:-0.03/0.889/-0.565 O:0.028/2.069/0.359 H:-2.304/0.298/-0.11']);
  const cell = '\n 0.0 0.0 0.0\n 4.0 0.0 0.0\n 0.0 4.0 0.0\n 0.0 0.0 4.0\n'; for (const [type, x] of [['F', '0.5'], ['S', '2.0']]) assert.deepEqual(read(`2  ${type}\nNa Cl\n 1 1 0.0 0.0 0.0\n 2 2 ${x} ${x} ${x}${cell}`), ['Na:0/0/0 Cl:2/2/2']);
  // MOL with 1000 atoms or more in a wider field of the counts line
  const mol = (head, n) => ['big', '', '', `${head}  0  0  0  0  0  0  0  0999 V2000`, ...Array.from({ length: n }, (_, k) => `${(k % 40 * 1.5).toFixed(4).padStart(10)}${(Math.floor(k / 40) * 1.5).toFixed(4).padStart(10)}${'0.5000'.padStart(10)} C   0  0`), '1 2 1', '2 3 1', 'M  END'].join('\n');
  for (const [head, n] of [['1200  2', 1200], ['1200   2', 1200], ['1200 002', 1200], ['120  2', 120]]) assert.deepEqual(parseCoordinates(mol(head, n)).structures.map(s => [s.atoms.length, s.declared]), [[n, n]], head);
  // extended XYZ: the columns in the order given in "Properties"; the comment line is no name
  for (const [head, row] of [['Properties=species:S:1:forces:R:3:pos:R:3 energy=-76.4', (e, p) => `${e} 0.01 0.02 0.03 ${p}`], ['Lattice="10 0 0 0 10 0 0 0 10" Properties=pos:R:3:species:S:1:forces:R:3', (e, p) => `${p} ${e} 0.01 0.02 0.03`], ['Properties=species:S:1:pos:R:3 pbc="F F F"', (e, p) => `${e} ${p}`]]) {
    const r = parseCoordinates(`3\n${head}\n${water.split('\n').map(l => row(l[0], l.slice(2))).join('\n')}\n`); assert.deepEqual(r.structures.map(s => [s.name, s.declared, s.atoms.map(a => a.zc).join()]), [['', 3, '0.117,-0.468,-0.468']], head);
  }
});

// atoms from [symbol, x, y, z] rows
const placed = rows => rows.map(([sym, x, y, zc], k) => ({ sym, z: Z_OF[sym], x, y, zc, line: k + 1 }));
// 'H1-H2' for each pair
const tags = (atoms, list) => list.map(([i, j]) => `${atoms[i].sym}${i + 1}-${atoms[j].sym}${j + 1}`);
const solid = rows => { const a = placed(rows); return tags(a, findBonds(a).bonds); };
const dashed = rows => { const a = placed(rows); return tags(a, findBonds(a).contacts); };

test('H2, F2 and the hydrogen difluoride ion are bonded although longer than 1.2 times the radii', () => {
  for (const d of [0.741, 0.75, 0.77, 0.85, 1.0]) assert.deepEqual(solid([['H', 0, 0, 0], ['H', d, 0, 0]]), ['H1-H2'], String(d));
  assert.deepEqual(solid([['H', 0, 0, 0], ['H', 1.1, 0, 0]]), []);
  // an H2 ligand (0.85 A) and two hydrides (1.6 A apart) on W
  assert.deepEqual(solid([['W', 0, 0, 0], ['H', 1.85, 0.425, 0], ['H', 1.85, -0.425, 0]]), ['W1-H2', 'W1-H3', 'H2-H3']);
  assert.deepEqual(solid([['W', 0, 0, 0], ['H', 1.5, 0.8, 0], ['H', 1.5, -0.8, 0]]), ['W1-H2', 'W1-H3']);
  assert.deepEqual(solid([['F', 0, 0, 0], ['F', 1.412, 0, 0]]), ['F1-F2']);
  assert.deepEqual(solid([['F', -1.14, 0, 0], ['H', 0, 0, 0], ['F', 1.14, 0, 0]]), ['F1-H2', 'H2-F3']);
  // H and F of two molecules on top of each other (a structure read wrongly) are not joined
  assert.deepEqual(solid([['C', 0, 0, 0], ['H', 1.09, 0, 0], ['H', 1.95, 0, 0], ['C', 3.04, 0, 0]]), ['C1-H2', 'H3-C4']);
  assert.deepEqual(solid([['C', 0, 0, 0], ['F', 1.35, 0, 0], ['F', 2.75, 0, 0], ['C', 4.1, 0, 0]]), ['C1-F2', 'F3-C4']);
  // the bond orders of a molecule with H2 beside it, and the contacts of a cation with both H of an H2 molecule
  const h2 = placed([['H', 0, 0, 0], ['H', 0.75, 0, 0]]); assert.equal(perceiveBondOrders(h2, findBonds(h2).bonds, 0, 1).ok, true);
  assert.deepEqual(dashed([['Li', 0, 0, 0], ['H', 1.75, 0.38, 0], ['H', 1.75, -0.38, 0]]), ['Li1-H2', 'Li1-H3']);
});

test('an atom behind the donor atoms of a ligand is not bonded to the metal', () => {
  // the C of a chelating acetate (Pd-O 2.07 A, Pd...C 2.41 A), the N of a nitrate on U, a large metal
  const chelate = (metal, d, el, r = 1.27, angle = 119) => { const h = angle / 2 * Math.PI / 180, y = r * Math.sin(h), x = Math.sqrt(d * d - y * y); return [[metal, 0, 0, 0], ['O', x, y, 0], ['O', x, -y, 0], [el, x + r * Math.cos(h), 0, 0]]; };
  for (const [m, d, el] of [['Pd', 2.07, 'C'], ['Pd', 2.2, 'C'], ['Co', 1.95, 'C'], ['Zr', 2.25, 'C'], ['U', 2.5, 'N'], ['Cu', 2.0, 'N']]) assert.deepEqual(solid(chelate(m, d, el)), [`${m}1-O2`, `${m}1-O3`, `O2-${el}4`, `O3-${el}4`], `${m} ${el}`);
  // the C of an alkoxide or of an ether on Ac, and the H of a hydroxide on Th
  assert.deepEqual(solid([['Ac', 0, 0, 0], ['O', 2.45, 0, 0], ['C', 3.2, 1.2, 0]]), ['Ac1-O2', 'O2-C3']);
  assert.deepEqual(solid([['Th', 0, 0, 0], ['O', 2.2, 0, 0], ['H', 2.5, 0.91, 0]]), ['Th1-O2', 'O2-H3']);
  // a ligand bound through C and O (a side-on C=O) and the atoms of a five-membered ring with N on a metal stay bonded
  assert.deepEqual(solid([['Ni', 0, 0, 0], ['C', 1.95, 0, 0], ['O', 1.6, 1.25, 0]]), ['Ni1-C2', 'Ni1-O3', 'C2-O3']);
  const ring = ['N', 'C', 'N', 'C', 'C'].map((el, k) => [el, 1.15 * Math.cos(k * 0.4 * Math.PI), 1.15 * Math.sin(k * 0.4 * Math.PI), 1.75]);
  assert.equal(solid([['Fe', 0, 0, 0], ...ring]).filter(x => x.startsWith('Fe')).length, 5);
});

test('an agostic C-H: the H is joined to the metal by a dashed line, the C not at all; the H of a hydride is bonded', () => {
  // Ir...H 1.90 A, C-H 1.12 A, Ir...C 2.45 A: the C has four other bonds
  const agostic = [['Ir', 0, 0, 0], ['C', 2.45, 0, 0], ['H', 1.768, 0.888, 0], ['C', 3.1, -1.37, 0], ['C', 3.2, 0.7, 1.13], ['H', 2.8, 0.5, -0.9]];
  assert.deepEqual(solid(agostic), ['C2-H3', 'C2-C4', 'C2-C5', 'C2-H6']); assert.deepEqual(dashed(agostic), ['Ir1-H3']);
  // without one of its bonds (a carbon of a C-H activation product or of a carbene) the C is bonded to Ir
  assert.ok(solid(agostic.slice(0, 5)).includes('Ir1-C2'));
  // an H on its way from C to Ir (C-H 1.45 A) and a hydride
  assert.ok(solid([['Ir', 0, 0, 0], ['H', 1.7, 0, 0], ['C', 1.5, 1.25, 0]]).includes('Ir1-H2'));
  // a borohydride bound through two H: no line to the B, solid lines to the H
  const bh4 = [['Ti', 0, 0, 0], ['B', 2.2, 0, 0], ['H', 1.55, 1.05, 0], ['H', 1.55, -1.05, 0], ['H', 2.85, 0, 1.0], ['H', 2.85, 0, -1.0]];
  assert.deepEqual(solid(bh4).filter(x => x.startsWith('Ti')), ['Ti1-H3', 'Ti1-H4']);
});

test('atoms across a four-membered ring with two bridges are not bonded: Si2O2, S2N2, B2H6, Al2Me6', () => {
  const ring = (el, x, d, r) => { const h = Math.sqrt(r * r - d * d / 4); return [[el, -d / 2, 0, 0], [el, d / 2, 0, 0], [x, 0, h, 0], [x, 0, -h, 0]]; };
  for (const [el, x, d, r] of [['Si', 'O', 2.31, 1.66], ['Si', 'N', 2.5, 1.75], ['S', 'N', 2.33, 1.65], ['B', 'H', 1.77, 1.32], ['Al', 'C', 2.6, 2.14], ['Al', 'Cl', 3.21, 2.25]])
    assert.deepEqual(solid(ring(el, x, d, r)), [`${el}1-${x}3`, `${el}1-${x}4`, `${el}2-${x}3`, `${el}2-${x}4`], el + x);
  // P4 and a B-B bond with one bridging H (B4H10) are kept
  const p4 = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(v => ['P', ...v.map(c => c * 2.21 / Math.sqrt(8))]); assert.equal(solid(p4).length, 6);
  assert.deepEqual(solid([['B', -0.9, 0, 0], ['B', 0.9, 0, 0], ['H', 0, 1.0, 0]]), ['B1-B2', 'B1-H3', 'B2-H3']);
});

test('dashed lines: Cp2Sn, side-on O2 and N2 on a cation, a boryllithium with other ligands, two Mg', () => {
  const cp = s => Array.from({ length: 5 }, (_, k) => ['C', 1.208 * Math.cos(k * 0.4 * Math.PI), 1.208 * Math.sin(k * 0.4 * Math.PI), s * 2.415]);
  const sn = [['Sn', 0, 0, 0], ...cp(1), ...cp(-1)]; assert.equal(dashed(sn).length, 10); assert.ok(!solid(sn).some(x => x.startsWith('Sn')));
  // KO2 with one K-O a little longer than the other: both are drawn
  assert.deepEqual(dashed([['O', 0, 0.665, 0], ['O', 0, -0.665, 0], ['K', 2.34, 0.01, 0]]), ['O1-K3', 'O2-K3']);
  // the C of a K-O-C is still behind the O
  assert.deepEqual(dashed([['K', 0, 0, 0], ['O', 2.65, 0, 0], ['C', 3.3, 1.22, 0]]), ['K1-O2']);
  const li = [['Li', 0, 0, 0], ['B', 2.29, 0, 0], ['H', 2.9, 1.04, 0], ['H', 2.9, -1.04, 0], ['O', -1.95, 0, 0], ['H', -2.5, 0.77, 0], ['H', -2.5, -0.77, 0]];
  assert.deepEqual(dashed(li), ['Li1-B2', 'Li1-O5']);
  const mg = [['Mg', -1.425, 0, 0], ['Mg', 1.425, 0, 0], ['N', -3.4, 0, 0], ['N', 3.4, 0, 0]]; assert.deepEqual(dashed(mg), ['Mg1-Mg2', 'Mg1-N3', 'Mg2-N4']);
  // two Li held by the C atoms between them (methyllithium) are not in contact with each other
  assert.ok(!dashed([['Li', -1.2, 0, 0], ['Li', 1.2, 0, 0], ['C', 0, 1.9, 0], ['C', 0, -1.9, 0]]).includes('Li1-Li2'));
});

test('an atom on its way between two others in a transition state is joined to them by dashed lines', () => {
  const read = rows => { const a = placed(rows), r = analyze({ atoms: a, unit: 'angstrom' }); return [tags(a, r.contacts), r.isolated.length]; };
  // the proton of H5O2+, midway between the O atoms
  assert.deepEqual(read([['O', -1.2, 0, 0], ['H', 0, 0, 0], ['O', 1.2, 0, 0], ['H', -1.7, 0.8, 0], ['H', -1.7, -0.8, 0], ['H', 1.7, 0.8, 0], ['H', 1.7, -0.8, 0]]), [['O1-H2', 'H2-O3'], 0]);
  // SN2: Cl...CH3...Cl
  const me = [['C', 0, 0, 0], ['H', 0, 1.07, 0], ['H', 0, -0.535, 0.927], ['H', 0, -0.535, -0.927]];
  assert.deepEqual(read([...me, ['Cl', 2.32, 0, 0], ['Cl', -2.32, 0, 0]]), [['C1-Cl5', 'C1-Cl6'], 0]);
  // Cl- in a hydrogen bond: to the H, not to the O behind it
  assert.deepEqual(read([['O', 0, 0, 0], ['H', 0.6, 0.76, 0], ['H', 0.6, -0.76, 0], ['H', -1.03, 0, 0], ['Cl', -2.68, 0, 0]]), [['H4-Cl5'], 0]);
  // an H near one atom only, a C without bonds and a Cl farther away are reported as before
  assert.deepEqual(read([...me, ['H', 1.45, 0, 0]]), [[], 1]);
  assert.deepEqual(read([...me, ['C', 2.1, 0, 0]]), [[], 1]);
  assert.deepEqual(read([...me, ['Cl', 3.3, 0, 0]]), [[], 1]);
});

test('a sulfoxonium ion has an S=O double bond', () => {
  // (CH3)3S+=O: S-C 1.75 A, S-O 1.44 A
  const rows = [['S', 0, 0, 0], ['O', 0, 0, 1.44]], put = (c, d, n) => { const l = Math.hypot(...d); rows.push([n, ...c.map((x, k) => x + d[k] / l * (n === 'C' ? 1.75 : 1.09))]); };
  for (let k = 0; k < 3; k++) {
    const a = k * 2 * Math.PI / 3, d = [Math.cos(a) * 0.94, Math.sin(a) * 0.94, -0.34]; put([0, 0, 0], d, 'C'); const c = rows.at(-1).slice(1);
    for (let m = 0; m < 3; m++) { const b = m * 2 * Math.PI / 3, u = [-Math.sin(a), Math.cos(a), 0], w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; put(c, d.map((x, q) => x * 0.33 + 0.94 * (Math.cos(b) * u[q] + Math.sin(b) * w[q])), 'H'); }
  }
  const a = placed(rows), b = findBonds(a).bonds, r = perceiveBondOrders(a, b, 1, 1); assert.equal(r.ok, true);
  assert.deepEqual([r.orders[b.findIndex(([i, j]) => i === 0 && j === 1)], r.charges[0], r.charges[1]], [2, 1, 0]);
});

test('two tables side by side with the number of the row and the atomic number, each numbered from 1', () => {
  // the hydrogens of both are in the same rows ("5 1 x y z 5 1 x y z"), which alone would be Gaussian rows of element 5
  const a = alkane(4, [0, 0, 0], true), b = alkane(5, [0.2, 0.1, 0.3], true).slice(0, 14), Z = { C: 6, H: 1 };
  const cell = (m, i) => (m[i] ? `${i + 1} ${Z[m[i][0]]} ${m[i].slice(1).map(x => x.toFixed(6)).join(' ')}` : '');
  const table = (p, q) => p.map((_, i) => `${cell(p, i)}   ${cell(q, i)}`.trim());
  const r = parseCoordinates(['TS1   INT2', ...table(a, b)].join('\n'));
  assert.deepEqual(sizes(r), [['TS1', 14], ['INT2', 14]]); same(r.structures[0], a); same(r.structures[1], b);
  assert.deepEqual(r.notices.map(n => n.kind), ['sideBySide']);
  // over a page break, and with a shorter right column
  const t = table(alkane(5, [0, 0, 0], true), a); t.splice(6, 0, 'S12');
  assert.deepEqual(sizes(parseCoordinates(['TS1   INT2', ...t].join('\n'))), [['TS1', 17], ['INT2', 14]]);
  // Gaussian rows of atomic number and atomic type 1, two on a line: in the order of the text
  assert.equal(formulaText(one('7 1 0.000000 0.000000 0.000000 7 1 0.000000 0.000000 1.100000\n1 1 3.000000 0.000000 0.000000 1 1 3.000000 0.000000 0.740000').atoms), 'H2N2');
});

test('three tables side by side of which the one in the middle is the shortest', () => {
  const a = alkane(5, [0, 0, 0], true), b = WATER, c = alkane(4, [0.3, 0.2, 0.1], true), cols = [a, b, c];
  const text = ['1a   1b   1c', ...a.map((_, i) => cols.map(m => m[i] && line6(m[i])).filter(Boolean).join('   '))].join('\n');
  const r = parseCoordinates(text); assert.deepEqual(sizes(r), [['1a', 17], ['1b', 3], ['1c', 14]]); [a, b, c].forEach((m, i) => same(r.structures[i], m));
});

test('two structures side by side whose rows were copied into one line, in turns', () => {
  const turns = (p, q, head) => [head, ...Array.from({ length: Math.max(p.length, q.length) }, (_, i) => [p[i], q[i]].filter(Boolean).map(line6).join(' '))].join(' ');
  const a = alkane(6, [0, 0, 0], true), b = alkane(4, [0.4, 0.3, 0.2], true);
  for (const [p, q, head, names] of [[a, b, 'TS7 TS8', ['TS7', 'TS8']], [b, a, 'TS7 TS8', ['TS7', 'TS8']], [a, alkane(6, [0.5, -0.2, 0.3], true), 'IM3 IM4', ['IM3', 'IM4']], [a, b, 'Reactant Product', ['Reactant Product (1)', 'Reactant Product (2)']]]) {
    const r = parseCoordinates(turns(p, q, head));
    assert.deepEqual(sizes(r), [[names[0], p.length], [names[1], q.length]]); same(r.structures[0], p); same(r.structures[1], q);
    // the division is a reading of the distances: it is said, to be checked against the table
    assert.deepEqual(r.notices.map(n => [n.kind, n.line]), [['inTurns', 1]]); assert.deepEqual(kinds(r).filter(k => k === 'columnCopy'), []);
  }
  assert.ok(strings.ja.warnInTurns(3).startsWith('3 行目') && strings.en.warnInTurns(3).includes('line 3'));
});

test('a name before the number of the page in a copy without line breaks', () => {
  const m = [alkane(4), alkane(5, [0.2, 0, 0]), alkane(3, [0, 0.3, 0])], flat = a => a.map(line6).join(' ');
  for (const page of ['Page 13', 'Page S13', 'Page 13/52', 'Page 13 of 52', 'p. 13'])
    assert.deepEqual(sizes(parseCoordinates(`1a ${flat(m[0])} 2a ${page} ${flat(m[1])} 3a ${page.replace('13', '14')} ${flat(m[2])}`)), [['1a', 14], ['2a', 17], ['3a', 11]], page);
});

test('a minus sign in place of the space after the number of the row, a numbered symbol or an atomic number', () => {
  const m = alkane(4, [-2, 0, 0]), Z = { C: 6, H: 1 };
  const forms = [(a, i) => a[0], (a, i) => `${i + 1} ${a[0]}`, (a, i) => `${a[0]}${i + 1}`, a => `${Z[a[0]]}`, (a, i) => `${i + 1} ${Z[a[0]]}`, (a, i) => `${i + 1} ${Z[a[0]]} 0`, a => `${Z[a[0]]} 0`];
  for (const f of forms) {
    const text = m.map((a, i) => `${f(a, i)} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`.replace(/ -/g, '-')).join('\n');
    assert.ok(/^\S*(?: \S+){0,3}-/.test(text)); const s = one(`TS1\n${text}`); same(s, m); assert.equal(s.name, 'TS1'); assert.ok(kinds(s.result).includes('symbolJoined'));
  }
  // a range or a label in a text is not a row
  assert.equal(cleanLine('Pages 3-0.5 of the text').text, 'Pages 3-0.5 of the text');
});

test('the first row joined to the name, with the number of the page in the first rows, or in a structure of three atoms', () => {
  const m = alkane(4), l = m.map(line6);
  for (const at of [1, 2, 3]) {
    const r = parseCoordinates([`TS1${l[0]}`, ...l.slice(1, at), 'S12', ...l.slice(at)].join('\n')); assert.deepEqual(sizes(r), [['TS1', 14]]); same(r.structures[0], m);
  }
  for (const after of ['', '\n\nTS2\n' + l.join('\n')]) { const r = parseCoordinates(`TS1${WATER.map(line6).join('\n')}${after}`); assert.deepEqual(sizes(r)[0], ['TS1', 3]); same(r.structures[0], WATER); }
  // orbital energies over the rows are not a first row
  assert.deepEqual(parseCoordinates(`HOMO -0.234000 -0.123000 0.456000\n${l.join('\n')}`).structures.map(s => s.atoms.length), [14]);
});

test('names before an energy on the same line, also when they begin with the letters of one', () => {
  const rows = 'O 0.000000 0.000000 0.117790\nH 0.000000 0.755453 -0.471161\nH 0.000000 -0.755453 -0.471161';
  const nameIn = line => ['Coordinates of all structures\n\n' + line + '\n' + rows, '3\n' + line + '\n' + rows].map(t => { const r = parseCoordinates(t); assert.deepEqual(r.structures.map(s => s.atoms.length), [3], line); return r.structures[0].name; });
  for (const [line, name] of [
    ['syn-8 E = -76.408953', 'syn-8'], ['EtOH, G = -76.408953', 'EtOH'], ['exo-TS E = -76.4 Hartree', 'exo-TS'], ['H2O E = -76.408953', 'H2O'], ['S1 E = -76.408953', 'S1'],
    ['Host E = -76.4', 'Host'], ['Sc-2, E = -76.408953', 'Sc-2'], ['E isomer E = -76.4', 'E isomer'], ['anti-8 SCF energy: -76.408953', 'anti-8'], ['TS1 Gibbs free energy: -76.408953', 'TS1'],
    ['TS1 Electronic energy = -76.408953 Hartree', 'TS1'], ['TS1 Eel = -76.4 G = -76.5', 'TS1'], ['Conformer 2 (relative total energy = 36.6 kJ mol-1)', 'Conformer 2'], ['VII Energy= −76.583854050 Hartrees', 'VII'],
    ['TS2 Sum of electronic and thermal Free Energies= -76.272666', 'TS2'], ['2a E(gas)= -76.02161101 E(H2O)= -76.25676293', '2a'],
  ]) assert.deepEqual(nameIn(line), [name, name], line);
  // the words and the symbols of an energy alone are no name
  for (const line of ['E = -76.408953', 'Etot = -76.4 H = -76.3 G = -76.35', 'E0 = -76.4 G = -76.5', 'EE + ZPE = -76.4 G = -76.5', 'ZPE-corrected E = -76.4', 'Final energy: -76.4', 'Interaction energy: -12.3 kcal/mol',
    'Avg. Energy: -76.052279 au.', 'Electron Energy = –76.625369560555', 'FINAL SINGLE POINT ENERGY -76.485835234593', 'Zero-point energy: 0.021', 'Single-point energy: -76.4', 'One imaginary frequency: -239.16 cm-1'])
    assert.ok(nameIn(line).every(n => n === '' || n === 'Coordinates of all structures'), line);
});

test('a number of atoms above the rows: a compound number, the rows after a heading, a second molecule and unreadable rows', () => {
  const water = 'O 0.000000 0.000000 0.117790\nH 0.000000 0.755453 -0.471161\nH 0.000000 -0.755453 -0.471161', water2 = 'O 0.000000 0.000000 3.117790\nH 0.000000 0.755453 2.528839\nH 0.000000 -0.755453 2.528839';
  const meoh = 'C -0.046520 0.662586 0.000000\nO -0.046520 -0.754586 0.000000\nH -1.086520 0.975586 0.000000\nH 0.437480 1.071586 0.889000\nH 0.437480 1.071586 -0.889000\nH 0.861480 -1.063586 0.000000', M = meoh.split('\n');
  const of = t => parseCoordinates(t).structures.map(s => [s.name, s.atoms.length]);
  // the number of a compound that is one less than the number of its atoms: the first row is an atom, not a comment line
  assert.deepEqual(parseCoordinates(`5\n${meoh}\n`).structures.map(s => s.atoms.map(a => a.sym).join('')), ['COHHHH']);
  assert.deepEqual(parseCoordinates('2\nC 9 9 9\nH 0 0 0\nH 0 0 0.74\n').structures.map(s => s.atoms.map(a => a.sym).join('')), ['HH']);
  // rows under a heading of their own, or with a charge and multiplicity of their own, do not complete the number above
  assert.deepEqual(of(`9\nWater\n${water}\n\nMethanol\n${meoh}\n`), [['Water', 3], ['Methanol', 6]]);
  assert.deepEqual(of(`9\nWater\nE = -76.408953 Hartree\n${water}\n\nMethanol\nE = -115.714532 Hartree\n${meoh}\n`), [['Water', 3], ['Methanol', 6]]);
  const ion = parseCoordinates(`4\nWater\n${water}\n\nChloride\nCharge = -1 Multiplicity = 1\nCl 0.000000 0.000000 0.000000\n`).structures;
  assert.deepEqual(ion.map(s => [s.name, s.atoms.length, s.charge]), [['Water', 3, null], ['Chloride', 1, -1]]);
  // (a caption or a running head in the middle of a structure does not part it)
  assert.deepEqual(of(`6\nMethanol\n${M.slice(0, 3).join('\n')}\nFigure S3. Optimized structure of methanol\n${M.slice(3).join('\n')}\n`), [['Methanol', 6]]);
  // the second molecule of a dimer after a page number
  assert.deepEqual(of(`6\nWater dimer\n${water}\n14\n${water2}\n`), [['Water dimer', 6]]);
  assert.deepEqual(of(`9\nwater\n${water}\n13\nmethanol\n${meoh}\n`), [['water', 3], ['methanol', 6]]);
  // an unreadable row in a block with a number of atoms is listed and does not part the block
  const bad = parseCoordinates(`6\nMethanol\n${M.map((l, i) => i === 2 ? l.replace(/\S+$/, '1.2x4') : l).join('\n')}\n`);
  assert.deepEqual(bad.structures.map(s => [s.name, s.atoms.length, s.declared]), [['Methanol', 5, 6]]); assert.deepEqual(bad.unread.map(u => u.line), [5]);
});

test('a single atom next to a whole molecule, damaged rows that begin with a number, and two atoms that cannot be in Bohr', () => {
  const ring = (el, r) => Array.from({ length: 6 }, (_, i) => `${el} ${(r * Math.cos(i * Math.PI / 3)).toFixed(6)} ${(r * Math.sin(i * Math.PI / 3)).toFixed(6)} 0.000000`), benzene = [...ring('C', 1.396), ...ring('H', 2.479)].join('\n');
  const sodium = 'Na 0.000000 0.000000 0.000000', of = t => parseCoordinates(t).structures.map(s => [s.name, s.atoms.length]);
  assert.deepEqual(of(`Na+\nE = -162.081234 Hartree\n${sodium}\n\nBenzene\nE = -232.248651 Hartree\n${benzene}\n`), [['Na+', 1], ['Benzene', 12]]);
  assert.deepEqual(of(`Benzene\nE = -232.248651 Hartree\n${benzene}\n\nNa+\nE = -162.081234 Hartree\n${sodium}\n`), [['Benzene', 12], ['Na+', 1]]);
  assert.deepEqual(of(`Na+\nCharge = 1 Multiplicity = 1\n${sodium}\nPage 38 of 120\nBenzene\n${benzene}\n`), [['Na+', 1], ['Benzene', 12]]);
  // (a figure and a page break between two parts of one ring)
  const B = benzene.split('\n'); assert.deepEqual(of(`Benzene\nE = -232.248651 Hartree\n${B.slice(0, 5).join('\n')}\n\nFigure S2. ORTEP drawing of the complex with ellipsoids.\nS14\n${B.slice(5).join('\n')}\n`), [['Benzene', 12]]);
  // a row of a numbered table whose symbol or value is lost is listed as unread and does not part the structure
  const M = [['C', 6, '-0.046520 0.662586 0.000000'], ['O', 8, '-0.046520 -0.754586 0.000000'], ['H', 1, '-1.086520 0.975586 0.000000'], ['H', 1, '0.437480 1.071586 0.889000'], ['H', 1, '0.437480 1.071586 -0.889000'], ['H', 1, '0.861480 -1.063586 0.000000']];
  for (const [text, line] of [
    [`Methanol\n${M.map(([s, , c], i) => `${i + 1} ${s} ${i === 2 ? c.split(' ').slice(0, 2).join(' ') : c}`).join('\n')}\n`, 4],
    [`Methanol\nStandard orientation:\n${M.map(([, z, c], i) => `${i + 1} ${z} 0 ${i === 2 ? c.replace(/0$/, 'O0').replace(/0\.00000O0/, '0.0000O0') : c}`).join('\n')}\n`, 5],
    [`Methanol\n${M.map(([, z, c], i) => `${z} ${i === 2 ? c.replace(/ 0\.000000$/, ' 0,000000') : c}`).join('\n')}\n`, 4],
  ]) { const r = parseCoordinates(text); assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Methanol', 5]], text); assert.deepEqual(r.unread.map(u => u.line), [line], text); }
  // the Bohr of the table before does not go on to N2 with a bond of 1.10
  const r = parseCoordinates('Table S1. Cartesian coordinates of 1 (Bohr)\nO 0.000000 0.000000 0.222591\nH 0.000000 1.427600 -0.890365\nH 0.000000 -1.427600 -0.890365\n\nTable S2. Cartesian coordinates of 2\nN 0.000000 0.000000 0.548800\nN 0.000000 0.000000 -0.548800\n');
  assert.deepEqual(r.structures.map(s => s.unit), ['bohr', 'angstrom']); assert.ok(r.notices.some(n => n.kind === 'unitNotBohr'));
  const diatomics = parseCoordinates('Cartesian coordinates (Bohr)\n\nH2\nH 0 0 0.7\nH 0 0 -0.7\n\nN2\nN 0 0 1.037\nN 0 0 -1.037\n\nCO\nC 0 0 0\nO 0 0 2.132\n\nLiH\nLi 0 0 0\nH 0 0 3.015\n');
  assert.deepEqual(diatomics.structures.map(s => s.unit), ['bohr', 'bohr', 'bohr', 'bohr']);
});

test('units: the Bohr radius a0 after a coordinate word or an axis', () => {
  const rows = 'O 0.000000 0.000000 0.222591\nH 0.000000 1.427600 -0.890365\nH 0.000000 -1.427600 -0.890365';
  for (const [head, unit] of [['Cartesian coordinates (a0)', 'bohr'], ['Coordinates (a₀)', 'bohr'], ['Atom x/a0 y/a0 z/a0', 'bohr'], ['Atom X (a0) Y (a0) Z (a0)', 'bohr'], ['Coordinates (A0)', 'angstrom'], ['Coordinates of a0', 'angstrom'], ['Structure a0', 'angstrom']]) {
    const r = parseCoordinates(`${head}\n${rows}`); assert.deepEqual(r.structures.map(s => [s.unit, s.unitStated]), [[unit, unit === 'bohr']], head);
  }
  assert.equal(plainTitle('Water, coordinates (a0)', 'angstrom'), 'Water, coordinates'); assert.equal(plainTitle('Water a0', 'angstrom'), 'Water a0');
});

test('names: over a sentence or a value without its label, and captions that go on over two or three lines', () => {
  const rows = 'C 0.761520 0.664165 -0.014864\nC 0.761322 -0.664467 0.015167\nH 1.700000 1.200000 0.000000\nH 1.700000 -1.200000 0.000000\nH -0.170000 1.200000 0.000000\nH -0.170000 -1.200000 0.000000\n';
  const nameOver = head => { const r = parseCoordinates(`${head}\n${rows}`); assert.equal(r.structures.length, 1, head); assert.equal(r.structures[0].atoms.length, 6, head); return r.structures[0]; };
  for (const [head, name] of [
    ['IM1\nSum of electronic and thermal Free Energies\n= -78.113251', 'IM1'],
    ['1o\nAll frequencies are real.', '1o'],
    ['1-TS\nThis structure has one imaginary frequency.', '1-TS'],
    ['TS-2\nThe number of imaginary frequencies was 1.', 'TS-2'],
    ['5a\nE = -78.603591 Hartree\nNegative eigenvalues = 0', '5a'],
    ['5a\nZPVE = 0.0782853\nE(CCSD(T)/CBS) =\n–78.976767', '5a'],
    ['Adduct\nEnergy\nStandard orientation', 'Adduct'],
    ['Table S8. Coordinates for conformer C1 of ethene (Energy:\n-78.526514 Hartree, Solvent: CH3OH).', 'Table S8. Coordinates for conformer C1 of ethene'],
    ['Table S7. Optimized geometries in Cartesian coordinates\nfor isomer 7 obtained at the B3LYP level of\ntheory.', 'Table S7. Optimized geometries in Cartesian coordinates for isomer 7 obtained at the B3LYP level of theory.'],
    ['Table S4. Cartesian coordinates of 7 in\nthe S1 state (TD-DFT).', 'Table S4. Cartesian coordinates of 7 in the S1 state (TD-DFT).'],
    ['Figure S9. Coordinates of 11 at the B3LYP/6-\n311++G** level of theory.', 'Figure S9. Coordinates of 11 at the B3LYP/6-311++G** level of theory.'],
    ['The ligands were built by hand.\nthe cis isomer', 'the cis isomer'], ['E isomer', 'E isomer'],
  ]) assert.equal(nameOver(head).name, name, head);
  // a minus sign copied as three characters, and the charge above the method
  const s = nameOver('C2H4_APFD\nMultiplicity: 1\nCharge: 0\nMethod: APFD/aug-cc-pVTZ\nE = -\u00AD\u201078.923372362');
  assert.deepEqual([s.name, s.charge, s.mult], ['C2H4_APFD', 0, 1]);
  assert.equal(nameOver('C2H4_PBE-\u00AD\u2010D3\nMultiplicity: 1\nMolecular term: 1\nAg\nCharge: 0\nMethod: PBE/def2-TZVP\nE = -78.92').name, 'C2H4_PBE-D3');
});

test('file formats: an empty line or a page number among the atoms of a Molden, CIF or MOL2 block in a text', () => {
  const water = [['O', 8, '0.000000 0.000000 0.117300'], ['H', 1, '0.000000 0.757200 -0.469200'], ['H', 1, '0.000000 -0.757200 -0.469200']];
  const row = ([s, z, x], i) => `${s} ${i + 1} ${z} ${x}`;
  for (const gap of ['', '\n', '\nS12\n\n']) for (const after of ['', '\n[GTO]\n1 0\ns 1 1.0\n1.0 1.0\n', '\nMethane\nC 5.0 5.0 5.0\nH 5.63 5.63 5.63\nH 4.37 4.37 5.63\nH 4.37 5.63 4.37\nH 5.63 4.37 4.37\n']) {
    const r = parseCoordinates(`[Molden Format]\n[Atoms] Angs\n${row(water[0], 0)}\n${gap}${row(water[1], 1)}\n${row(water[2], 2)}\n${after}`);
    assert.equal(r.structures[0].atoms.length, 3, JSON.stringify([gap, after])); assert.equal(r.structures.length, after.includes('Methane') ? 2 : 1, JSON.stringify([gap, after]));
  }
  const cif = 'data_w\n_cell_length_a 10\n_cell_length_b 10\n_cell_length_c 10\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nO1 O 0.1 0.1 0.11173\n\nH1 H 0.1 0.17572 0.05308\nH2 H 0.1 0.02428 0.05308\n';
  assert.equal(parseCoordinates(cif).structures[0].atoms.length, 3);
  // (empty lines under the tags of the loop, and two between the rows)
  for (const x of [cif.replace('fract_z\n', 'fract_z\n\n'), cif.replace('fract_z\n', 'fract_z\n\n\n').replace('\n\nH1', '\n\n\nH1')]) {
    for (const y of [x, `Crystal data of water\n${x}`]) assert.deepEqual(parseCoordinates(y).structures.map(s => s.atoms.map(a => +a.zc.toFixed(3))), [[1.117, 0.531, 0.531]], y);
  }
  // (comments between the rows and under the tags, with empty lines around them)
  for (const c of ['# oxygen\n', '# oxygen\n\n', '\n# oxygen\n', '\n# oxygen\n\n# hydrogen\n']) for (const x of [cif.replace('0.11173\n\n', `0.11173\n${c}`), cif.replace('fract_z\n', `fract_z\n${c}`)]) {
    assert.deepEqual(parseCoordinates(x).structures.map(s => s.atoms.map(a => +a.zc.toFixed(3))), [[1.117, 0.531, 0.531]], x);
  }
  // (four columns: the label and x, y, z; a plain table after them is read on its own)
  const four = cif.replace('_atom_site_type_symbol\n', '').replace(/^([OH])(\d) [OH] /gm, '$1$2 ');
  for (const x of [four, four.replace(/^([OH])\d (?=0)/gm, '$1 ')]) assert.equal(parseCoordinates(x).structures[0].atoms.length, 3, x);
  assert.equal(+parseCoordinates(four.replace('fract_z\n', 'fract_z\n\n')).structures[0].atoms[0].zc.toFixed(3), 1.117);
  assert.deepEqual(parseCoordinates(`${four}\nC 5.0 5.0 5.0\nH 5.63 5.63 5.63\nH 4.37 4.37 5.63\nH 4.37 5.63 4.37\nH 5.63 4.37 4.37\n`).structures.map(s => s.atoms.length), [3, 5]);
  const mol2 = '@<TRIPOS>MOLECULE\nwater\n3 2\nSMALL\nNO_CHARGES\n\n@<TRIPOS>ATOM\n1 O1 0.0000 0.0000 0.1173 O.3\n\n2 H1 0.0000 0.7572 -0.4692 H\n3 H2 0.0000 -0.7572 -0.4692 H\n@<TRIPOS>BOND\n1 1 2 1\n2 1 3 1\n';
  assert.equal(parseCoordinates(mol2).structures[0].atoms.length, 3);
});

test('extended XYZ with the columns given: x near the atomic weight is a position; the title of a MOL header with a comment', () => {
  const xyz = '2\nProperties=species:S:1:pos:R:3:charge:R:1\nC 12.0100 0.0000 0.0000 0.1000\nC 12.0100 1.3000 0.0000 -0.1000\n';
  assert.deepEqual(parseCoordinates(xyz).structures[0].atoms.map(a => [a.x, a.y, a.zc]), [[12.01, 0, 0], [12.01, 1.3, 0]]);
  // without the header the column is that of the mass
  assert.deepEqual(parseCoordinates('C 12.0110 0.0000 0.0000 0.1000\nC 12.0110 1.3000 0.0000 -0.1000\n').structures[0].atoms.map(a => [a.x, a.y, a.zc]), [[0, 0, 0.1], [1.3, 0, -0.1]]);
  const mol = head => `${head}\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.1173 O   0  0\n    0.0000    0.7572   -0.4692 H   0  0\n    0.0000   -0.7572   -0.4692 H   0  0\n  1  2  1  0\n  1  3  1  0\nM  END\n`;
  assert.equal(parseCoordinates(mol('Water\nGeneric program\nA nonempty comment')).structures[0].name, 'Water');
  assert.equal(parseCoordinates(`=== a.mol ===\n${mol('Water\nXYZ 1.2\nA comment')}`).structures[0].name, 'Water');
  assert.deepEqual(parseCoordinates(`${mol('Water\nGeneric program\nA comment')}$$$$\n${mol('Water 2\nGeneric program\nA comment')}$$$$\n`).structures.map(s => s.name), ['Water', 'Water 2']);
});

test('XYZ file: a comment line that looks like an atom next to the molecule is still the comment', () => {
  const xyz = '3\nC 0.0000 0.0000 1.5000\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n';
  const s = parseCoordinates(`=== sample.xyz ===\n${xyz}`).structures;
  assert.equal(s.length, 1); assert.deepEqual([s[0].atoms.map(a => a.sym).join(''), s[0].declared], ['OHH', 3]);
});

test('bonds: many Sn atoms among many C atoms are searched in a short time', () => {
  const atoms = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) for (let k = 0; k < 20; k++) atoms.push({ sym: 'Sn', z: 50, x: i * 4, y: j * 4, zc: k * 4 }, { sym: 'C', z: 6, x: i * 4 + 2, y: j * 4 + 2, zc: k * 4 + 2 });
  const t0 = cpuMs(); assert.equal(findBonds(atoms).bonds.length, 0); assert.ok(cpuMs() - t0 < 2500);
});

test('atoms labelled T1, T2 or S1, S2 are not taken for a table of excited states', () => {
  const syms = x => parseCoordinates(x).structures.map(s => s.atoms.map(a => a.sym).join(''));
  const t2 = 'T1 0.0000 0.0000 0.0000\nT2 0.7400 0.0000 0.0000\n', s3 = 'S1 100.0000 0.0000 0.0000\nS2 102.0500 0.0000 0.0000\nS3 103.1000 1.7600 0.0000\n';
  for (const x of [`2\ntritium\n${t2}`, `=== t2.xyz ===\n2\ntritium\n${t2}`, `Tritium\n${t2}`]) assert.deepEqual(syms(x), ['HH'], x);
  for (const x of [`3\nsulfur\n${s3}`, `Sulfur\n${s3}`]) assert.deepEqual(syms(x), ['SSS'], x);
  assert.deepEqual(syms('State E(eV) wavelength f\nS1 3.1000 399.9500 0.0120\nS2 3.4500 359.3700 0.2310\nS3 3.8800 319.5500 0.0040\n'), []);
  assert.deepEqual(syms('State E f x\nT1 2.5000 0.0000 0.1000\nT2 2.9000 0.0000 0.2000\n'), []);
});

test('extended XYZ: columns of text (a second label, T or F) beside the symbol and the positions', () => {
  const rows = [['O', 'O1', '0.0000 0.0000 0.1173'], ['H', 'H1', '0.0000 0.7572 -0.4692'], ['H', 'H2', '0.0000 -0.7572 -0.4692']];
  for (const [head, row] of [
    ['label:S:1:species:S:1:pos:R:3', (e, l, p) => `${l} ${e} ${p}`],
    ['species:S:1:pos:R:3:label:S:1', (e, l, p) => `${e} ${p} ${l}`],
    ['species:S:1:pos:R:3:move_mask:L:1:forces:R:3', (e, l, p) => `${e} ${p} T 0.1 0.2 0.3`],
    ['id:I:1:label:S:1:species:S:1:pos:R:3:charge:R:1', (e, l, p) => `7 ${l} ${e} ${p} -0.8`],
    ['species:S:1:pos:R:3:move_mask:L:3', (e, l, p) => `${e} ${p} F F T`],
  ]) {
    const r = parseCoordinates(`3\nProperties=${head}\n${rows.map(x => row(...x)).join('\n')}\n`);
    assert.deepEqual([r.structures.map(s => s.atoms.map(a => `${a.sym} ${a.x} ${a.y} ${a.zc}`)), r.unread.length], [[['O 0 0 0.1173', 'H 0 0.7572 -0.4692', 'H 0 -0.7572 -0.4692']], 0], head);
  }
});

test('columns: numbers of atoms in one table only; an atom written like a shell of a basis set', () => {
  const list = x => parseCoordinates(x).structures.map(s => s.atoms.map(a => a.sym).join(''));
  assert.deepEqual(list('Hydrogen\n1 1 0.0000 0.0000 0.0000\n\nHelium\n1 2 0.0000 0.0000 0.0000\n'), ['H', 'He']);
  const rows = ['8 1 0.0000 0.0000 0.1173', '1 2 0.0000 0.7572 -0.4692', '1 3 0.0000 -0.7572 -0.4692'];
  assert.deepEqual(list(rows.join('\n')), ['OHH']); assert.deepEqual(list(rows.join('\n\n')), ['OHH']);
  const h2s = '3\nhydrogen sulfide\nS 3 1.00 0.000000000000\nH 3 2.34 0.000000000000\nH 3 0.66 0.000000000000\n';
  assert.deepEqual(list(h2s), ['SHH']); assert.deepEqual(list(`=== h2s.xyz ===\n${h2s}`), ['SHH']);
  assert.deepEqual(list(' S   3 1.00       0.000000000000\n      0.1307093214D+03  0.1543289673D+00\n      0.2380886605D+02  0.5353281423D+00\n      0.6443608313D+01  0.4446345422D+00\n SP   3 1.00       0.000000000000\n      0.5033151319D+01 -0.9996722919D-01  0.1559162750D+00\n S   1 1.00       0.000000000000\n      0.1300000000D+01  0.1000000000D+01\n ****\n'), []);
});

test('three structures side by side over two pages, copied column by column under their three names', () => {
  // a chain of 16 atoms, whose ends are on the second page; each structure turned by some degrees and with its own metal
  const chain = Array.from({ length: 16 }, (_, i) => [i % 4 === 0 ? 'O' : i % 2 ? 'C' : 'N', 1.25 * i, 0.7 * (i % 2), 0]);
  const at = (m, w) => [[m, -1.9, 0.6, 0], ...chain, ['H', 19.4, 1.4, 0]].map(([e, x, y, z]) => `${e} ${(x * Math.cos(w) - y * Math.sin(w)).toFixed(4)} ${(x * Math.sin(w) + y * Math.cos(w)).toFixed(4)} ${z.toFixed(4)}`);
  const cols = [at('Lu', 0), at('Yb', 0.02), at('Yb', 0.04)], names = ['[Lu(L)2]3+ singlet', '[Yb(L)2]3+ doublet', '[Yb(L)2]3+ quartet'], page = 'Journal 2020, 25, x FOR PEER REVIEW 24 of 29';
  const text = head => `${head}\n${cols.flatMap(c => c.slice(0, 11)).join('\n')}\n${page}\n${cols.flatMap(c => c.slice(11)).join('\n')}\n`;
  const read = x => parseCoordinates(x).structures.map(s => [s.name, s.atoms.length, s.atoms[0].sym]);
  assert.deepEqual(read(text(names.map(n => `${n}\n6-31G**(C,N,O,H)`).join('\n'))), names.map((n, i) => [`${n}, 6-31G**(C,N,O,H)`, 18, i ? 'Yb' : 'Lu']));
  assert.deepEqual(read(text(names.join('\n'))), names.map((n, i) => [n, 18, i ? 'Yb' : 'Lu']));
  // the same copied without line breaks, also after the caption of the table
  const flat = x => x.trim().replace(/\n/g, '  ');
  for (const lead of ['', 'Table S1. Coordinates of the complexes calculated at different levels (B3LYP/SDD(Ln)). ']) assert.deepEqual(read(lead + flat(text(names.map(n => `${n}\n6-31G**(C,N,O,H)`).join('\n')))), names.map((n, i) => [`${n}, 6-31G**(C,N,O,H)`, 18, i ? 'Yb' : 'Lu']), lead);
  const uneven = ['Lu complex singlet ground state', 'Yb doublet', 'Yb quartet'];
  assert.deepEqual(read(flat(text(uneven.map(n => `${n}\n6-31G**(C,N,O,H)`).join('\n')))).map(x => x[0]), uneven.map(n => `${n}, 6-31G**(C,N,O,H)`));
  assert.deepEqual(read(flat(text(names.join('\n')))), names.map((n, i) => [n, 18, i ? 'Yb' : 'Lu']));
  // one molecule over a page break under two lines of text is not divided
  const long = [...at('Lu', 0).slice(0, 18), ...at('Lu', 0).slice(1, 17).map(l => l.replace(/\S+$/, '9.0000'))];
  assert.deepEqual(parseCoordinates(`Isomers of the complex\nComplex 1\n${long.slice(0, 18).join('\n')}\n${page}\n${long.slice(1, 17).map(l => l.replace(/\S+$/, '1.4000')).join('\n')}\n`).structures.map(s => s.atoms.length), [34]);
});

test('names over lines of energies, in parts, after a reference; a multiplicity above the title of rows over a page break', () => {
  const w = 'O 0.0000 0.0000 0.1173\nH 0.0000 0.7572 -0.4692\nH 0.0000 -0.7572 -0.4692\n', name = x => parseCoordinates(x).structures.map(s => s.name);
  assert.deepEqual(name(`TS-1\nSum of electronic and thermal Free Energies= -76.4\nE solvent= -76.7098\n${w}`), ['TS-1']);
  assert.deepEqual(name(`1-BF3\nE = -76.4\nNimag = 0\nSP = -76.3497\n${w}`), ['1-BF3']);
  assert.deepEqual(name(`S1\nText\nS2\nText\nS3\nAll values are given in atomic units.\n2\nE = -76.4\nH = -76.3\nSP = -76.3497\n${w}`), ['2']);
  assert.deepEqual(name(`Gaussian 03, revision D.01; Gaussian,\nInc.: Wallingford CT, 2004\nCartesian coordinates\n0 1\n${w}`), ['']);
  assert.deepEqual(name(`[PaO(H2O)9]\n3+(H3O)+\n${w}`), ['[PaO(H2O)9] 3+(H3O)+']);
  assert.deepEqual(name(`[Ti(OH)2]\n2+ (cis)\n${w}`), ['[Ti(OH)2] 2+ (cis)']);
  assert.deepEqual(name(`Fea3\nHS,3+-OH−\n-CuB\n2+\n:\n${w}`), ['Fea3 HS,3+-OH−-CuB 2+']);
  assert.deepEqual(name(`Fea3\nHS,3+-H2O-CuB\n2+(a):\n${w}`), ['Fea3 HS,3+-H2O-CuB 2+(a)']);
  const rows = Array.from({ length: 20 }, (_, i) => `C ${(1.4 * i).toFixed(4)} ${(0.6 * (i % 2)).toFixed(4)} 0.0000`);
  assert.deepEqual(parseCoordinates(`4\nINT5\n${rows.slice(0, 9).join('\n')}\nS98\n${rows.slice(9).join('\n')}\n`).structures.map(s => [s.name, s.atoms.length]), [['INT5', 20]]);
});

test('an H that moves between a metal and another atom: a bond to the metal, a dashed line to the other atom', () => {
  const read = rows => { const a = placed(rows), r = analyze({ atoms: a, unit: 'angstrom' }); return [tags(a, r.bonds).filter(x => /Bi|Zn/.test(x)), tags(a, r.contacts)]; };
  const me = x => [['C', x, 0, 0], ['H', x + 0.3, 1.04, 0], ['H', x + 0.3, -0.52, 0.9], ['H', x + 0.3, -0.52, -0.9]];
  assert.deepEqual(read([['Bi', 0, 0, 0], ['H', 1.99, 0, 0], ...me(3.63)]), [['Bi1-H2'], ['H2-C3']]);
  assert.deepEqual(analyze({ atoms: placed([['Bi', 0, 0, 0], ['H', 1.99, 0, 0], ['C', 3.63, 0, 0]]), unit: 'angstrom' }).isolated, []);
  // a hydride near its metal, and an H far from other atoms
  assert.deepEqual(read([['Bi', 0, 0, 0], ['H', 1.8, 0, 0], ...me(3.44)]), [['Bi1-H2'], []]);
  assert.deepEqual(read([['Bi', 0, 0, 0], ['H', 1.99, 0, 0], ...me(3.8)]), [['Bi1-H2'], []]);
});

test('symbols copied before the rows of their atoms, with and without line breaks; one of them joined to the year', () => {
  // a chain of 40 atoms on two pages; on the second page the symbols of some rows come first
  const el = i => (i % 7 === 3 ? 'O' : i % 5 === 1 ? 'N' : 'C'), at = i => `${(3.4 * Math.cos(0.4 * i)).toFixed(4)} ${(3.4 * Math.sin(0.4 * i)).toFixed(4)} ${(0.5 * i - 7).toFixed(4)}`;
  const row = i => `${el(i)} ${at(i)}`, span = (a, b) => Array.from({ length: b - a }, (_, k) => a + k), line = 'Downloaded from pubs.example.org/a/ by guest on 30 December 2026';
  const want = span(0, 40).map(i => `${el(i)} ${at(i)}`), read = x => parseCoordinates(x).structures.map(s => s.atoms.map(a => `${a.sym} ${a.x.toFixed(4)} ${a.y.toFixed(4)} ${a.zc.toFixed(4)}`));
  for (const one of [true, false]) for (const apart of [true, false]) {
    const block = (is, extra = '') => { const s = is.map(el).join(one ? '\n' : ' '); return `${s}${extra}${apart ? '\n' : ' '}${is.map(at).join('\n')}`; };
    // the symbol of row 30 is at the top of its page
    const text = `Complex 1\n${span(0, 14).map(row).join('\n')}\n${line}${el(30)}${one ? '\n' : ' '}${block(span(14, 22))}\n${span(22, 30).map(row).join('\n')}\n${at(30)}\n${row(31)}\n${row(32)}\n${block(span(33, 38), `${one ? '\n' : ' '}S16`)}\n${row(38)}\n${row(39)}\n`;
    assert.deepEqual(read(text), [want], `${one} ${apart}`);
    assert.deepEqual(read(text.replace(/\n/g, ' ')), [want], `flat ${one} ${apart}`);
  }
  // a name that is also a symbol, with a blank line below it, is not the symbol of the first row
  const named = parseCoordinates('B\n\nC\n0.0000 0.0000 0.0000\n1.4000 0.0000 0.0000\nH -0.5000 0.9000 0.0000\nH -0.5000 -0.9000 0.0000\nH 1.9000 0.9000 0.0000\nH 1.9000 -0.9000 0.0000\n').structures[0];
  assert.equal(named.name, 'B'); assert.ok(!named.atoms.some(a => a.sym === 'B'));
});

test('a name on the line of the thermochemistry of Gaussian', () => {
  const m = alkane(3), rows = m.map(a => `${a[0]} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`), sum = 'Sum of electronic and thermal Free Energies= -118.739302';
  for (const name of ['[Zr(H2O)8]4+', '[VO(H2O)5] 2+', 'TS1', 'Complex 3', '4a-anti']) for (const energy of [sum, `Zero-point correction= 0.103812 ${sum}`]) for (const text of [`${name} ${energy}\n${rows.join('\n')}`, `${name} ${energy} ${rows.join(' ')}`]) {
    const r = parseCoordinates(text); assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [[name, 11]], text.slice(0, 90));
  }
  // no name before it
  assert.equal(parseCoordinates(`${sum}\n${rows.join('\n')}`).structures[0].name || '', '');
});

test('a C-H bond lengthened to 1.17 A by a metal (agostic): a dashed line from the H, none from its C', () => {
  // Ni-CH2-CH3 with one H of the CH3 group near Ni; h: the C-H length
  const read = h => { const c = [1.9, 0, 0], b = [1.75, 1.5, 0], u = [-0.986, 0.168, 0], q = Math.hypot(...u);
    const a = placed([['Ni', 0, 0, 0], ['C', ...c], ['C', ...b], ['H', ...b.map((v, i) => v + u[i] * h / q)], ['H', 2.1, 2.05, 0.88], ['H', 2.1, 2.05, -0.88], ['H', 2.3, -0.45, 0.88], ['H', 2.3, -0.45, -0.88]]);
    const r = analyze({ atoms: a, unit: 'angstrom' }); return [tags(a, r.bonds).filter(x => /Ni/.test(x)), tags(a, r.contacts)]; };
  assert.deepEqual(read(1.17), [['Ni1-C2'], ['Ni1-H4']]);
  // the H that is leaving the C is bonded to both
  assert.deepEqual(read(1.27)[1], []); assert.ok(read(1.27)[0].includes('Ni1-H4'));
});

test('the name of a structure among the results printed with it, whatever the quantity', () => {
  const m = alkane(3), rows = m.map(a => `${a[0]} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`), names = t => parseCoordinates(t).structures.map(s => [s.name || '', s.atoms.length]);
  // lines of results and headings between the name and the rows: the name is above them
  for (const between of ['Symmetry C2v', 'Point group: C1', 'Imag. Freq. 0', 'Population (%)', 'Population (%) 12.5', 'νmin = 45.2 cm-1', 'E0 = -118.7393', 'Gcorr = 0.0741', 'E(gas) = -118.7393 Ha', 'ESFC = -118.7393 Ha',
    'Imaginary frequencies (cm-1) None', 'Electronic Energy, BS1 (a.u.) -118.7393', 'Property Value', 'Molecular Geometry in Cartesian Coordinates', 'Atomic Symbol x y z', 'Atom type X Coordinates Y Coordinates Z Coordinates',
    '-118.7393 -118.6352 -118.6689', ')', '--------------------']) assert.deepEqual(names(`Complex 7b\n${between}\n${rows.join('\n')}`), [['Complex 7b', 11]], between);
  // results on the line of the name
  for (const result of ['Relative energy (kcal/mol) 0.00 Population (%) 31.4', 'E = -118.7393 Hartree', '-118.73930 -118.63521 -118.66894', 'ΔG = 3.2 kcal/mol', '   H = -118.7393 a.u.']) assert.deepEqual(names(`TS4-b ${result}\n${rows.join('\n')}`), [['TS4-b', 11]], result);
  for (const text of ['4 ENERGY= -118.7393', '4 SCF Done: E(RB3LYP) = -118.7393']) assert.deepEqual(names(`${text}\n${rows.join('\n')}`), [['4', 11]], text);
  // no name at all
  for (const alone of ['Symmetry C5v', 'E0 = -118.7393', 'Atomic Symbol x y z', '-118.7393 -118.6352', '+']) assert.deepEqual(names(`${alone}\n${rows.join('\n')}`), [['', 11]], alone);
  for (const text of ['TS2 SCF Done: E(RB3LYP) = -118.7393 A.U.', 'TS2 SCF Done:  E(UwB97XD) =  -118.739302     A.U. after   12 cycles', 'TS2 Total energy: E = -118.7393', 'TS2 Gibbs free energy: G = -118.7393 Hartree', 'TS2 Energy: E(RB3LYP) = -118.7393',
    'TS2, 1 imaginary frequency', 'TS2 one imaginary frequency', 'TS2, 0.0 kcal/mol']) assert.deepEqual(names(`${text}\n${rows.join('\n')}`), [['TS2', 11]], text);
  // names that look like a quantity or a unit
  for (const name of ['H-shift TS', 'E-isomer', 'Au complex', 'G1', 'S0 minimum', 'Symmetric dimer', 'Lowest-energy conformer of 3', 'ZPE-corrected structure 3', 'Energy minimum 3']) assert.deepEqual(names(`${name}\n${rows.join('\n')}`), [[name, 11]], name);
});

test('the first row of atoms on the line of the name is no part of the name', () => {
  const m = alkane(3), rows = m.map(a => `${a[0]}   ${a.slice(1).map(x => x.toFixed(8)).join('   ')}`);
  for (const name of ['IM7', 'TS_5c-6c', '9-epi-4-2', 'TS9 (-61.20 i cm-1)']) assert.equal(parseCoordinates(`${name}          ${rows.join('\n')}`).structures.at(-1).name, name, name);
});

test('letters of a text printed sideways, and a symbol copied apart from its row, are no names', () => {
  const m = alkane(3), rows = m.map(a => `${a[0]} ${a.slice(1).map(x => x.toFixed(6)).join(' ')}`).join('\n');
  const names = t => parseCoordinates(t).structures.map(s => s.name || '');
  assert.deepEqual(names(`${[...'preprint server'].filter(x => x !== ' ').join('\n\n')}\n\n${rows}`), ['']);
  assert.deepEqual(names(`N\nO\nC\n${rows}`).filter(Boolean), []);
  // one letter alone is the name of a structure
  for (const name of ['A', 'B', 'D', 'P', 'I']) assert.deepEqual(names(`${name}\n${rows}`), [name], name);
});

test('the names of structures side by side without the results of each column', () => {
  const a = alkane(3), b = alkane(3, [0, 0, 0.3]), line = p => `${p[0]} ${p.slice(1).map(x => x.toFixed(5)).join(' ')}`;
  const r = parseCoordinates(`Conformer 1 Conformer 2\nRelative energy (kcal/mol) 0.00 Relative energy (kcal/mol) 1.20\nPopulation (%) 60.0 Population (%) 40.0\n${a.map((p, i) => `${line(p)} ${line(b[i])}`).join('\n')}`);
  assert.deepEqual(r.structures.map(s => [s.name, s.atoms.length]), [['Conformer 1', 11], ['Conformer 2', 11]]);
});

test('the symbols and words of a result with their index, temperature and unit, with and without "="', () => {
  const rows = 'O 0 0 0\nH 0.96 0 0\nH -0.24 0.93 0\n', name = t => parseCoordinates(`${t}\n${rows}`).structures[0].name || '';
  const labels = ['E', 'ΔG', 'EZPE', 'ZPVE', 'E(RB3LYP)', 'E+ZPE', 'G-E', 'Etot', 'E_0', 'Gcorr', 'νmin', 'ΔG‡', 'G298', 'E0K', 'E298 K', 'E0 K', 'H298 K', 'G298.15 K', 'E (0 K)', 'G(298.15 K)', 'E (gas)', 'ΔG(sol)', 'SCF energy', 'Electronic energy', 'Gibbs free energy (298 K)',
    'Enthalpy', 'Zero-point energy', 'Thermal correction to Gibbs Free Energy', 'Relative energy', 'Total Energy, E'];
  for (const label of labels) for (const value of [' = -76.4893', ': -76.4893', ' = -76.4893 a.u.', ' -76.4893']) {
    const result = label + value; if (value === ' = -76.4893 a.u.' && label === 'νmin') continue;
    if (label === 'Total Energy, E' && value === ' -76.4893') continue;
    assert.equal(name(`TS1\n${result}`), 'TS1', `under the name: ${result}`); assert.equal(name(`TS1 ${result}`), 'TS1', `after the name: ${result}`); assert.equal(name(result), '', `alone: ${result}`);
  }
  // (names that have a word of energies, a method or the symbol of a unit in them, before each form of a result)
  for (const own of ['Lowest-energy conformer of 3', 'Energy transfer complex', 'Free ligand', 'MP2 geometry', 'Imaginary mode TS', 'Zero-point structure', 'D3h', 'Au', 'Au cluster']) for (const result of ['SCF Done: E(RB3LYP) = -118.7393 A.U.', 'E = -118.7393 Hartree', 'Sum of electronic and thermal Free Energies= -118.7393', 'Total energy = -118.7393']) assert.equal(name(`${own} ${result}`), own, `${own} ${result}`);
  assert.equal(name('Dimer 2 Imaginary frequency = -512.3 cm-1'), 'Dimer 2');
  assert.equal(name('Dimer 2, 1 imaginary frequency'), 'Dimer 2');
  // (the points of a scan are named by their values)
  for (const own of ['Dihedral -180.0000 deg', 'Dihedral -120.0000', 'Dihedral angle: -62.5312°', 'φ -120.0000 deg', 'Displacement -12.3456', 'r(C–O) 125.0000 pm', 'C1-C2-C3-C4 -62.5312 deg', 'Scan -150.0000']) assert.equal(name(own), own);
  assert.equal(name('TS1 -118.7393'), 'TS1');
  for (const result of ['# imaginary frequencies: 0', '# of imaginary frequencies: 0', 'Number of imaginary frequencies = 1', 'Num. of imaginary freq: 0', 'RHF = -76.4', 'UHF = -76.4', 'ROHF: -76', 'SP = -76.4', 'E0 = -76.4', 'Etot = -76', 'v = 512i cm-1', 'ν = 45 cm', 'Two-electron energy:']) assert.equal(name(`TS1\n${result}`), 'TS1', result);
});

// ---- cases of the external review before 1.0.1 ----
// methanol and ethanol, idealized geometries made for these tests
const REV_A = [['C', -0.046, 0.663, 0], ['O', -0.046, -0.758, 0], ['H', -1.087, 0.976, 0], ['H', 0.438, 1.071, 0.89], ['H', 0.438, 1.071, -0.89], ['H', 0.862, -1.057, 0]];
const REV_B = [['C', 1.17, -0.4, 0], ['C', 0, 0.56, 0], ['O', -1.19, -0.21, 0], ['H', 2.12, 0.15, 0], ['H', 1.14, -1.04, 0.89], ['H', 1.14, -1.04, -0.89], ['H', 0.05, 1.21, 0.89], ['H', 0.05, 1.21, -0.89], ['H', -1.95, 0.38, 0]];
const REV_Z = { H: 1, C: 6, O: 8 }, revXyz = a => a.slice(1).map(v => v.toFixed(6)).join(' '), revRow = a => `${a[0]} ${revXyz(a)}`;
const revNames = t => parseCoordinates(t).structures.map(s => s.name), revCounts = t => parseCoordinates(t).structures.map(s => s.atoms.length);
const revSame = (s, list) => assert.deepEqual(s.atoms.map(a => [a.z, a.x, a.y, a.zc]), list.map(a => [REV_Z[a[0]], ...a.slice(1)]));

test('Gaussian tables side by side (number, atomic number, type) are two structures; rows of no known form are reported', () => {
  const side = (f, a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i] && f(a[i], i), b[i] && f(b[i], i)].filter(Boolean).join(' '));
  for (const f of [(a, i) => `${i + 1} ${REV_Z[a[0]]} 0 ${revXyz(a)}`, (a, i) => `${i + 1} ${a[0]} ${REV_Z[a[0]]} ${revXyz(a)}`]) {
    const r = parseCoordinates(['TS1\tTS2', ...side(f, REV_A, REV_B)].join('\n'));
    assert.deepEqual(r.structures.map(s => s.name), ['TS1', 'TS2']);
    revSame(r.structures[0], REV_A); revSame(r.structures[1], REV_B);
  }
  const lost = parseCoordinates(side((a, i) => `${i + 1} ${a[0]} 0 ${revXyz(a)}`, REV_A, REV_B).join('\n'));
  assert.ok(lost.unread.length >= REV_A.length);
});

test('names over "Atom X Y Z Atom X Y Z", also of one and two words', () => {
  const rows = REV_A.map((a, i) => `${revRow(a)} ${revRow(REV_A[i])}`).join('\n');
  assert.deepEqual(revNames(`TS1  Conformer 2\nAtom X Y Z Atom X Y Z\n${rows}`), ['TS1', 'Conformer 2']);
});

test('a page number equal to the number of rows after it does not split a structure; numbers of atoms still do', () => {
  const b = REV_B.map(revRow), a = REV_A.map(revRow);
  for (const k of [3, 4, 5]) assert.deepEqual(revCounts(['Ethanol', ...b.slice(0, k), String(b.length - k), ...b.slice(k)].join('\n')), [9]);
  assert.deepEqual(revCounts(['6', ...a, '9', ...b].join('\n')), [6, 9]);
  assert.deepEqual(revCounts(['Methanol', ...a, '9', 'Ethanol', ...b].join('\n')), [6, 9]);
});

test('the letters E, G and H of names are not the symbols of energies', () => {
  const L = [...'ABCDEFGH'], doc = f => L.map((x, i) => `${f(x)}\n${REV_A.map(revRow).join('\n')}\n`).join('\n');
  assert.deepEqual(revNames(doc(x => `Complex ${x}: E = -115.123456 Hartree`)), L.map(x => `Complex ${x}`));
  assert.deepEqual(revNames(doc(x => `Isomer ${x} ΔG = 2.3 kcal/mol`)), L.map(x => `Isomer ${x}`));
  assert.deepEqual(revNames(doc(x => `${x} E = -115.123456 Hartree`)), L);
  assert.deepEqual(revNames(`Conformer 2 E ΔE = 1.20\n${REV_A.map(revRow).join('\n')}`), ['Conformer 2']);
  assert.deepEqual(revNames(`Compound 7\nG correction = 0.0712\n${REV_A.map(revRow).join('\n')}`), ['Compound 7']);
});

test('points of a scan, numbers before a frequency, values in parentheses, and results over two lines', () => {
  const a = REV_A.map(revRow).join('\n'), name = t => revNames(`${t}\n${a}`)[0];
  assert.equal(name('C11–C13 = 2.80 Å Electronic energy = -115.123456'), 'C11–C13 = 2.80 Å');
  assert.equal(name('C11–C13 = 2.80 Å (E = -115.123456 Hartree)'), 'C11–C13 = 2.80 Å');
  assert.equal(name('Conformer 1 imaginary frequency: -512.3 cm-1'), 'Conformer 1');
  assert.equal(name('TS1, 1 imaginary frequency: -512.3 cm-1'), 'TS1');
  assert.equal(name('Conformer 1 (0.0 kcal/mol)'), 'Conformer 1 (0.0 kcal/mol)');
  assert.equal(name('TS3 at M06-2X/6-31G(d) E = -115.123456'), 'TS3');
  assert.equal(name('TS1 – E = -115.123456'), 'TS1');
  assert.equal(name('TS-3a\nSum of electronic and thermal Free\nEnergies= -115.123456'), 'TS-3a');
});

test('a running head between the name and the rows is not the name', () => {
  const a = REV_A.map(revRow).join('\n');
  assert.deepEqual(revNames(`TS1\n${a}\n\nTS2\nE = -115.123456 Hartree\n102\nJ. Doe et al.\n${a}\n\nTS3\nE = -115.123456 Hartree\n103\nJ. Doe et al.\n${a}`), ['TS1', 'TS2', 'TS3']);
});

test('a column of whole numbers after x y z is not joined to a z written with fewer decimals', () => {
  const z = t => parseCoordinates(t).structures[0].atoms.map(a => a.zc);
  assert.deepEqual(z('C 1.2345 2.3456 3.4567 12\nO 1.2345 3.7456 3.45 14\nH 0.2345 2.0456 3.4567 15'), [3.4567, 3.45, 3.4567]);
  assert.deepEqual(z('C 1.2345 2.3456 3.4567\nO 1.2345 3.7456 3.45 14\nH 0.2345 2.0456 3.4567'), [3.4567, 3.4514, 3.4567]);
});

test('lines of repeated words and long runs of spaces are read at once', () => {
  const a = REV_A.map(revRow).join('\n');
  for (const t of ['exchange-'.repeat(200), 'exchange-and-'.repeat(200), `Energy ${' '.repeat(1900)} E = -115.123456 Hartree`, `TS1 energy ${'\t'.repeat(1900)}x`]) {
    const t0 = performance.now(); parseCoordinates(`${t}\n${a}`); assert.ok(performance.now() - t0 < 1000, t.slice(0, 20));
  }
});


// (made-up samples: MMFF conformers of textbook molecules)
const reviewEthanol = ['C -0.85440 0.22352 0.24180', 'C 0.38715 -0.35854 -0.40146', 'O 1.53158 0.38431 -0.00731', 'H -1.74755 -0.32780 -0.06513', 'H -0.97494 1.27580 -0.03586', 'H -0.77706 0.18919 1.33350', 'H 0.52831 -1.40317 -0.10802', 'H 0.31028 -0.31380 -1.49170', 'H 1.59664 0.33050 0.96144'];
const reviewThiophene = ['C 0.53323 -0.84814 0.08496', 'C -0.85247 -0.51779 0.12677', 'C -1.06729 0.83173 -0.04870', 'S 0.39586 1.69375 -0.26254', 'C 1.32289 0.26192 -0.12082', 'H 0.93116 -1.84889 0.19991', 'H -1.65150 -1.23320 0.27784', 'H -2.01270 1.35639 -0.06212', 'H 2.40082 0.30423 -0.19529'];
const reviewBenzene = ['C -0.79739 1.14394 0.03321', 'C -1.38879 -0.11602 -0.05788', 'C -0.59139 -1.25996 -0.09108', 'C 0.79739 -1.14394 -0.03321', 'C 1.38879 0.11602 0.05787', 'C 0.59140 1.25996 0.09108', 'H -1.41865 2.03520 0.05910', 'H -2.47081 -0.20641 -0.10296', 'H -1.05216 -2.24161 -0.16204', 'H 1.41865 -2.03520 -0.05908', 'H 2.47081 0.20641 0.10295', 'H 1.05216 2.24161 0.16205'];
const reviewAcetic = ['C -0.95077 -0.10723 -0.11280', 'C 0.47673 0.31002 0.01655', 'O 0.91591 1.44089 -0.10015', 'O 1.29158 -0.72569 0.28926', 'H -1.29478 -0.54706 0.82652', 'H -1.56533 0.77013 -0.33346', 'H -1.05506 -0.82169 -0.93303', 'H 2.18172 -0.31938 0.34710'];
const reviewPhenol = ['O 2.4383 -0.3942 -0.3417', 'C 1.1019 -0.1920 -0.1606', 'C 0.2342 -1.2040 -0.5559', 'C -1.1405 -1.0389 -0.3889', 'C -1.6376 0.1378 0.1725', 'C -0.7599 1.1492 0.5668', 'C 0.6165 0.9859 0.4005', 'H 2.9140 0.3896 -0.0223', 'H 0.6276 -2.1175 -0.9923', 'H -1.8225 -1.8271 -0.6963', 'H -2.7091 0.2664 0.3027', 'H -1.1500 2.0647 1.0039', 'H 1.2871 1.7802 0.7115'];
test('two structures joined over a number and a running title are cut where the lines were passed over', () => {
  for (const [first, between, second, want] of [[reviewEthanol, ['', '3', 'Supporting Information S85'], reviewThiophene, ['C2H6O', 'C4H4S']], [reviewBenzene, ['', 'Supporting Information S85'], reviewAcetic, ['C6H6', 'C2H4O2']]]) {
    const r = parseCoordinates(['2', ...first, ...between, ...second].join('\n'));
    assert.deepEqual(r.structures.map(s => formulaText(s.atoms)), want);
    assert.deepEqual(r.structures.map(s => s.atoms.length), [first.length, second.length]);
  }
});
test('a value cut at its decimal point is joined by the decimals of the rows around it', () => {
  const rows = reviewPhenol, xyz = line => line.split(' ').slice(1).map(Number);
  const read = (k, cut) => { const r = parseCoordinates(['Compound 1', ...rows.map((x, i) => (i === k ? cut(x.split(' ')).join(' ') : x))].join('\n')); assert.equal(r.structures.length, 1); const a = r.structures[0].atoms[k]; return [a.x, a.y, a.zc]; };
  rows.forEach((x, k) => {
    const want = xyz(x);
    // "2. 4932", "1 .7787" and "-1 .7787" in each of the three columns
    for (const c of [1, 2, 3]) {
      assert.deepEqual(read(k, t => t.map((v, i) => (i === c ? v.replace('.', '. ') : v))), want, `after the point, column ${c}: ${x}`);
      assert.deepEqual(read(k, t => t.map((v, i) => (i === c ? v.replace('.', ' .') : v))), want, `before the point, column ${c}: ${x}`);
    }
  });
  // rows that are not cut values stay as they are: a number of the atom before a value without its zero, and MOPAC flags
  const serial = parseCoordinates(['C 12 .5000 1.5000 2.5000', 'C 13 1.5000 1.5000 3.5000', 'O 14 2.5000 1.1037 -1.0459', 'H 15 2.7787 -1.5530 2.4932'].join('\n')).structures[0].atoms[0];
  assert.deepEqual([serial.x, serial.y, serial.zc], [0.5, 1.5, 2.5]);
  const mopac = parseCoordinates(['C 1. 1 2. 1 3. 1', 'C 2.2 1 2. 1 3. 1', 'O 3.1 1 2.5 1 3. 1', 'H 3.4 1 2.9 1 3.7 1'].join('\n')).structures[0].atoms[0];
  assert.deepEqual([mopac.x, mopac.y, mopac.zc], [1, 2, 3]);
});
test('a long run of spaces after the words of an energy is read in a short time', () => {
  const text = ['methanol', `Energy${' '.repeat(2000)}x`, ...reviewEthanol].join('\n'), t0 = performance.now();
  const r = parseCoordinates(text);
  assert.equal(r.structures[0].atoms.length, reviewEthanol.length);
  assert.ok(performance.now() - t0 < 1500, `took ${Math.round(performance.now() - t0)} ms`);
});
test('names before a result: hafnium, square brackets, a relative energy in parentheses', () => {
  const name = line => parseCoordinates([line, ...reviewEthanol].join('\n')).structures[0].name;
  // (Hf is hafnium; HF is the Hartree-Fock energy)
  for (const [line, want] of [['Hf(NMe2)4 E = -1234.567891', 'Hf(NMe2)4'], ['Hf(NMe2)4, E = -1234.567891 Hartree', 'Hf(NMe2)4'], ['Hf TS1 G = -1234.567891', 'Hf TS1'], ['Hf complex 3 (ν = -512.3 cm-1)', 'Hf complex 3'], ['Hf complex 3 NImag=0', 'Hf complex 3'], ['HF = -100.4', ''], ['TS1 HF = -100.4', 'TS1']]) assert.equal(name(line), want, line);
  for (const [line, want] of [['TS1 [E = -100.5]', 'TS1'], ['E-isomer [E = -100.5]', 'E-isomer'], ['TS1 [E = -100.5 Hartree, G = -100.4 Hartree]', 'TS1'], ['Compound 3 [ΔG = 1.2 kcal/mol]', 'Compound 3'], ['[Cu(NH3)4]2+ E = -100.5', '[Cu(NH3)4]2+'], ['A[1] E = -100.5', 'A[1]']]) assert.equal(name(line), want, line);
  for (const line of ['Conformer 3 (0.0 kcal/mol)', 'Compound 12 (2.3 kcal/mol)', 'Complex A (+1.5 kJ/mol)', 'TS1 (12.3 kcal/mol)', 'anti conformer of 3 (0.0 kcal/mol)']) assert.equal(name(line), line);
  for (const line of ['Free energy (1.5 kcal/mol)', 'Zero-point energy (12.3 kcal/mol)', 'E (2.3 kcal/mol)']) assert.equal(name(line), '', line);
});

const revRead = t => parseCoordinates(t), revFormulas = t => revRead(t).structures.map(s => formulaText(s.atoms)), revXyzOf = s => s.atoms.map(a => [a.sym, a.x, a.y, a.zc]);
const revWater = 'O 0.0000 0.0000 0.0000\nH 0.9600 0.0000 0.0000\nH -0.2400 0.9300 0.0000';
test('the headings of a table say which column is which, for that table only', () => {
  const el = t => revRead(t).structures.map(s => s.atoms.map(a => a.sym).join());
  assert.deepEqual(el('No. Atomic number X Y Z\n3 1 0.0000 0.0000 0.0000\n7 2 1.0000 0.0000 0.0000'), ['H,He']);
  assert.deepEqual(el('Atomic number No. X Y Z\n8 1 0.0000 0.0000 0.0000\n1 2 0.9600 0.0000 0.0000\n\nMetal pair\n0 2\nNo. Atomic number X Y Z\n1 3 0.0000 0.0000 0.0000\n2 4 2.5000 0.0000 0.0000'), ['O,H', 'Li,Be']);
  // a last column of charges, with values of x near the mass of the element
  assert.deepEqual(revXyzOf(one('Element X Y Z Charge\nC 12.1000 0.0000 0.0000 0.1000\nC 12.1000 1.3000 0.0000 -0.1000')), [['C', 12.1, 0, 0], ['C', 12.1, 1.3, 0]]);
  // a column of numbers after z is not the end of a cut z because the table before has more decimals
  const two = revRead('1 N 0.00000 0.00000 0.00000\n2 H 1.01000 0.00000 0.00000\n3 H -0.40000 0.90000 0.00000\n\nOxygen\n0 3\nNo. Atom X Y Z ID\n1 O 0.10000 0.00000 0.102 45\n2 O 1.30000 0.00000 0.102 46').structures[1];
  assert.deepEqual(two.atoms.map(a => a.zc), [0.102, 0.102]);
});
test('extended XYZ is read by its column names; a block with a short row is reported', () => {
  assert.deepEqual(revXyzOf(one('2\nProperties=species:S:1:pos:R:3:forces:R:3\nH 1.000 0 2.000 0 0.700 0\nCl 2.280 0 2.000 0 -0.700 0')), [['H', 1, 0, 2], ['Cl', 2.28, 0, 2]]);
  const r = revRead('2\nProperties=species:S:1:forces:R:3:pos:R:3:charge:R:1\nH 0.010 0.000 0.000 0.000 0.000 0.000 0.300\nCl 1.100 0.000 0.000 1.280 0.000 0.000');
  assert.deepEqual([r.structures.length, r.unread.map(u => u.line)], [0, [4]]);
});
test('PDB headers with text, gen fractions without a lattice, POSCAR with three scale factors, Molden symbols in capitals', () => {
  const at = (n, x) => `HETATM    1 ${n}    ${n} A   1    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00          ${n}`;
  for (const mark of ['HEADER    NEON', 'END\nHEADER    NEON', 'END\nTITLE     NEON']) assert.deepEqual(revNames(`HEADER    HELIUM\n${at('HE', 0)}\n${mark}\n${at('NE', 3)}`), ['HELIUM', 'NEON'], mark);
  const gen = revRead('2 F\nNa Cl\n1 1 0.0 0.0 0.0\n2 2 0.5 0.0 0.0'); assert.equal(gen.structures.length, 0); assert.ok(gen.unread.length);
  const poscar = (cell, mode, row) => revXyzOf(one(`Test cell\n2.0 3.0 4.0\n${cell}\nNa Cl\n1 1\n${mode}\n0.00 0.00 0.00\n${row}`))[1].slice(1);
  assert.deepEqual(poscar('10 0 0\n0 10 0\n0 0 10', 'Direct', '0.25 0.00 0.00'), [5, 0, 0]);
  assert.deepEqual(poscar('10 2 1\n1 10 2\n0 0 10', 'Direct', '0.25 0.50 0.00'), [6, 16.5, 5]);
  assert.deepEqual(poscar('10 0 0\n0 10 0\n0 0 10', 'Cartesian', '0.25 0.50 0.75'), [0.5, 1.5, 3]);
  const molden = s => one(`[Molden Format]\n[Atoms] Angs\n${s} 1 6 0.0 0.0 0.0\n${s} 2 6 2.2 0.0 0.0`);
  assert.deepEqual([molden('SE'), molden('Se'), molden('C')].map(s => s.atoms[0].sym), ['Se', 'Se', 'C']); assert.equal(molden('SE').name, '');
});
test('a length that names a point of a scan is not the unit of the coordinates', () => {
  const f2 = 'F 0.0000 0.0000 0.0000\nF 1.4150 0.0000 0.0000';
  const s = one(`Cartesian coordinates (Å)\nF1–F2 = 2.674 Bohr\n${f2}`); assert.equal(s.unit, 'angstrom'); assert.equal(s.atoms[1].x, 1.415);
  assert.equal(one(`Cartesian coordinates (Bohr)\nF1–F2 = 1.415 Å\n${f2.replace('1.4150', '2.6740')}`).unit, 'bohr');
});
test('what ends one structure and starts the next: a file name, a letter with its energies, a note under the atoms', () => {
  const h = 'H 0.0000 0.0000 0.0000', oh = 'O 0.9600 0.0000 0.0000\nH 1.2000 0.9300 0.0000';
  assert.deepEqual(revFormulas(`Hydrogen.xyz\n${h}\nS12\nHydroxyl.xyz\n${oh}`), ['H', 'HO']); assert.deepEqual(revFormulas(`${h}\nS12\n${oh}`), ['H2O']);
  for (const x of 'EGHS') assert.deepEqual(revNames(`H atom\n${h}\n${x} (OH radical) Sum of electronic and thermal Free Energies= -75.6012\n${oh}`), ['H atom', `${x} (OH radical)`]);
  // the count of the first is not completed with the atoms of the next file
  const far = revWater.replace(/0\.0000$/gm, '2.8000');
  assert.deepEqual(revFormulas(`6\nDimer.xyz\n${revWater}\n\nWater-B.xyz\n${far}`), ['H2O', 'H2O']);
  // a line under the atoms of one block is not the title or the charge of the next; a title above its number is
  const next = revRead(`3\nAnion, charge -1, multiplicity 2\n${revWater}\nPrevious anion, charge -1, multiplicity 2\n\n3\nSymmetry C1\n${revWater}`).structures[1];
  assert.deepEqual([next.name, next.charge, next.mult], ['', null, null]);
  assert.deepEqual(revNames(`TS1\n3\nscf done: -76.4000\n${revWater}\nTS2\n3\nscf done: -76.4000\n${revWater}`), ['TS1', 'TS2']);
  assert.deepEqual(revNames(`3\nS1\n${revWater}`), ['S1']);
  // the two atoms of H2 or F2 with an empty line between them
  for (const [el, d] of [['H', 0.38], ['F', 0.7075]]) assert.equal(one(`${el}2\n${el} ${-d} 0.000000 0.000000\n\n${el} ${d} 0.000000 0.000000`).atoms.length, 2);
  // a number over the rows that is the number of the rows before a page break is the name of the structure
  const dmso = ['C -1.269645 0.146135 -0.461750', 'S -0.077207 -1.025732 0.229436', 'C 1.352765 0.075395 0.104458', 'O -0.396105 -1.187342 1.686232', 'H -2.259157 -0.316900 -0.450687', 'H -0.993026 0.382913 -1.491754', 'H -1.289320 1.057529 0.140566', 'H 1.169270 0.991206 0.671404', 'H 2.224402 -0.437843 0.517365', 'H 1.538024 0.314639 -0.945271'];
  const cut = one(['6', ...dmso.slice(0, 6), 'S49', ...dmso.slice(6)].join('\n')); assert.deepEqual([cut.name, cut.atoms.length], ['6', 10]);
});
test('tables side by side: the state of each column, the last rows of the right one, tables written in turns', () => {
  const o2 = 'O -0.6050 0.0000 0.0000             O -0.6100 0.0000 0.0000\nO  0.6050 0.0000 0.0000             O  0.6100 0.0000 0.0000';
  assert.deepEqual(revRead(`Triplet | charge 0 multiplicity 3    Singlet | charge 0 multiplicity 1\n${o2}`).structures.map(s => [s.charge, s.mult]), [[0, 3], [0, 1]]);
  const tail = pad => ['Methyl                         Methane', 'C  0.0000  0.0000  0.0000      C  0.0000  0.0000  0.0000', 'H  1.0800  0.0000  0.0000      H  1.0280  0.0000 -0.3630', 'H -0.5400  0.9353  0.0000      H -0.5140  0.8900 -0.3630', 'H -0.5400 -0.9353  0.0000      H -0.5140 -0.8900 -0.3630', `${pad}H  0.0000  0.0000  1.0900`].join('\n');
  assert.deepEqual(revFormulas(tail(' '.repeat(31))), ['CH3', 'CH4']);
  assert.ok(revRead(tail('')).notices.some(n => n.kind === 'columnTail'));
  const l = [['S', 0, 0, -0.03], ['C', -1.3687, 0, -1.199], ['H', -1.3113, 0.89, -1.8257], ['H', -2.3124, 0, -0.6535], ['H', -1.3113, -0.89, -1.8257], ['C', 1.3687, 0, -1.199], ['H', 2.3124, 0, -0.6535], ['H', 1.3113, 0.89, -1.8257], ['H', 1.3113, -0.89, -1.8257]];
  const row = a => `${a[0]} ${a.slice(1).map(v => v.toFixed(4)).join(' ')}`, turns = `IM3 IM4 ${l.map(a => `${row(a)} ${row([a[0], a[1] * 0.985, a[2], a[3] + 0.007])}`).join(' ')} O 0.0000 1.3250 0.7000`;
  assert.ok(revRead(turns).notices.some(n => n.kind === 'inTurns'));
});
test('lines at the limits do not depend on the place of the molecule or the order of its atoms', () => {
  const ni = x => [['Ni', 0, 0, 0], ['C', 1.62, 1.76, 0], ['H', 0.4109, 1.76, 0], ['H', 1.98, 0.726, 0], ['H', 1.98, 2.275, 0.892], ['H', 1.98, 2.275, -0.892]].map(a => `${a[0]} ${(a[1] + x).toFixed(6)} ${a[2].toFixed(6)} ${a[3].toFixed(6)}`).join('\n');
  const lines = t => { const a = analyze(one(t)); return [a.bonds, a.contacts]; };
  assert.deepEqual(lines(ni(0)), lines(ni(4)));
  // two rings on one metal, one bonded and one farther away
  const ring = z => [0, 1, 2, 3, 4].map(k => `C ${(1.2 * Math.cos(k * 0.4 * Math.PI)).toFixed(6)} ${(1.2 * Math.sin(k * 0.4 * Math.PI)).toFixed(6)} ${z}`).join('\n');
  const cp = analyze(one(`Sn 0.000000 0.000000 0.000000\n${ring('2.250000')}\n${ring('-2.400000')}`)), at = (list, far) => list.filter(p => p.includes(0) && p.some(k => k && (k > 5) === far)).length;
  assert.deepEqual([at(cp.bonds, false), at(cp.contacts, true)], [5, 5]);
  // an H on a metal at the same distance from two C atoms
  const h = (a, b) => analyze(one(`Zn 0.000000 0.000000 0.000000\nH 1.730000 0.000000 0.000000\nC 3.080000 ${a} 0.000000\nC 3.080000 ${b} 0.000000`)).contacts;
  assert.deepEqual(h('0.670000', '-0.670000'), h('-0.670000', '0.670000')); assert.equal(h('0.670000', '-0.670000').length, 2);
});
test('names that look like results: labels with three digits, a parameter v, words of symmetry and counts', () => {
  const name = t => revNames(`${t}\n${revWater}`)[0];
  for (const [t, want] of [['E100 = -118.7393 Hartree', 'E100'], ['TS1 G373 = -118.7393', 'TS1'], ['TS1, v = -0.25', 'TS1, v = -0.25'], ['TS1, v = -350.2 cm-1', 'TS1'], ['TS with one imaginary frequency', 'TS'], ['TS1, C2v symmetry', 'TS1'],
    ['Conformer distribution 2', 'Conformer distribution 2'], ['Conformer 3 population 31.4 %', 'Conformer 3'], ['Conformer 3 imaginary mode', 'Conformer 3'], ['TS1 1 imaginary mode', 'TS1'], ['H atom E = -0.5002', 'H atom'],
    ['Complex A (rel. 1.5 kcal/mol)', 'Complex A (rel. 1.5 kcal/mol)'], ['C1-C2-C3-C4 -62.5312', 'C1-C2-C3-C4 -62.5312'], ['TS 1 Imaginary frequency = -752.5', 'TS 1'], ['[E = -76.4]', '']]) assert.equal(name(t), want, t);
  for (const x of ['I', 'V']) assert.equal(name(`Table S1. Relative energies\n${x}\n0.0000`), x);
});

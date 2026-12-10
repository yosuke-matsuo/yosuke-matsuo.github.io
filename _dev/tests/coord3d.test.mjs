// Coord3D: reading pasted coordinates, checks and written files (Node, no browser).
//   node --test _dev/tests/coord3d.test.mjs
// All samples are made up for these tests (textbook molecules); no text from a real SI is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCoordinates, cleanLine, elementOf, readAtom } from '../../coord3d/parse.js';
import { analyze, formulaText, molecularWeight, findBonds, spinPossible, summarizeFixes, lineRanges } from '../../coord3d/analyze.js';
import { toXyz, toXyzAll, toGjf, toOrca, toCsv, fileName } from '../../coord3d/export.js';
import { BOHR, SYMBOLS, covalentRadius } from '../../coord3d/elements.js';
import { ATOMIC_WEIGHTS } from '../../coord3d/atomic-weights.js';
import { ATOMIC_WEIGHTS as HRMS_WEIGHTS } from '../../hrms-calc/atomic-weights.js';
import { strings } from '../../coord3d/text.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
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
const one = (text, options) => { const r = parseCoordinates(text, options); assert.equal(r.structures.length, 1, 'one structure'); return Object.assign(r.structures[0], { result: r }); };
const kinds = r => [...new Set(r.fixes.map(f => f.kind))].sort();

const ETHANE = [['C', -0.756, 0, 0], ['C', 0.756, 0, 0], ['H', -1.1404, 0.6586, 0.7845], ['H', -1.1404, 0.3501, -0.9626], ['H', -1.1404, -1.0087, 0.1781], ['H', 1.1404, -0.3501, 0.9626], ['H', 1.1404, 1.0087, -0.1781], ['H', 1.1404, -0.6586, -0.7845]];
const WATER = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]];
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
  // 1, 2, 3 in the first column: probably serial numbers
  const serial = parseCoordinates('1 0.1 0.2 0.3\n2 1.1 0.2 0.3\n3 2.1 0.2 0.3\n');
  assert.deepEqual(serial.notices.map(n => n.kind), ['serialAsZ']);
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
  same(j, WATER); assert.deepEqual(j.result.fixes.filter(x => x.kind === 'joined').map(x => x.line), [1, 3, 5]);
  // a page number, a running head and a footnote between atom lines of an XYZ block and of a Gaussian table
  const p = one(`8\nethane\n${rows(ETHANE.slice(0, 5))}\nS12\nSupporting Information\n${rows(ETHANE.slice(5))}\n`);
  same(p, ETHANE); assert.deepEqual(p.result.fixes.map(x => [x.line, x.kind]), [[8, 'skippedInside'], [9, 'skippedInside']]);
  const g = one('1 6 0 -0.756000 0.000000 0.000000\n2 6 0 0.756000 0.000000 0.000000\n\nJournal of Examples\nS5\n\n3 1 0 -1.140400 0.658600 0.784500\n');
  same(g, ETHANE.slice(0, 3)); assert.deepEqual(kinds(g.result), ['skippedInside']);
  // only a page number between atom lines, no count line
  const n = one(`${rows(ETHANE.slice(0, 4))}\n17\n${rows(ETHANE.slice(4))}\n`); same(n, ETHANE);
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
  const t0 = Date.now(), b = one(big); assert.equal(b.atoms.length, 5000); assert.equal(findBonds(b.atoms).bonds.length, 4999); assert.ok(Date.now() - t0 < 5000);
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
  assert.deepEqual(ATOMIC_WEIGHTS, HRMS_WEIGHTS); assert.equal(SYMBOLS[6], 'C'); assert.equal(SYMBOLS[118], 'Og'); assert.equal(SYMBOLS.length, 119);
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
  assert.match(execFileSync('node', [path.join(root, '_dev', 'build_coord3d_en.mjs'), '--check'], { encoding: 'utf8' }), /up to date/);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'LICENSE.txt'), 'utf8'), /^MIT License/);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'vendor', '3Dmol-LICENSE.txt'), 'utf8'), /BSD-3-Clause/);
  assert.match(fs.readFileSync(path.join(root, 'coord3d', 'vendor', '3Dmol-min.js.LICENSE.txt'), 'utf8'), /3dmol v2\.5\.5/);
});

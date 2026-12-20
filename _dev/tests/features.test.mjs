// Tests for the isotope pattern, statements for papers/SI, the SI checker and batch input
// (run: SITE_DIR=<site root> node --test features.test.mjs).
// Isotope masses and abundances below are typed in from NIST "Atomic Weights and Isotopic Compositions",
// independently of hrms-calc/isotopes.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
// site root: SITE_DIR, otherwise the nearest parent folder that contains hrms-calc/
const findSite = () => { let d = (import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url))); for (let i = 0; i < 5; i++) { if (fs.existsSync(path.join(d, 'hrms-calc', 'core.js'))) return d; d = path.dirname(d); } throw Error('set SITE_DIR'); };
const SITE = process.env.SITE_DIR || findSite();
const load = f => import(pathToFileURL(path.join(SITE, 'hrms-calc', f)).href);
const { parseFormula, ion, ionCounts, isotopePattern, ELECTRON_MASS } = await load('core.js');
const { siSentence, siFormula, ionLabel, checkText, parseBatch, ionKeyFrom, readFound } = await load('si.js');

const ME = 0.0005485799090441;
const ISO = {
  C: [[12, 12, 0.9893], [13, 13.00335483507, 0.0107]],
  H: [[1, 1.00782503223, 0.999885], [2, 2.01410177812, 0.000115]],
  N: [[14, 14.00307400443, 0.99636], [15, 15.00010889888, 0.00364]],
  O: [[16, 15.99491461957, 0.99757], [17, 16.99913175650, 0.00038], [18, 17.99915961286, 0.00205]],
  S: [[32, 31.9720711744, 0.9499], [33, 32.9714589098, 0.0075], [34, 33.967867004, 0.0425], [36, 35.96708071, 0.0001]],
  Cl: [[35, 34.968852682, 0.7576], [37, 36.965902602, 0.2424]],
  Na: [[23, 22.9897692820, 1]]
};
const mono = c => Object.entries(c).reduce((s, [e, n]) => s + n * ISO[e].reduce((a, b) => (b[2] > a[2] ? b : a))[1], 0);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b}`);

// brute force: every way of distributing each element's atoms over its isotopes (multinomial)
function bruteForce(counts, z) {
  const fact = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
  let peaks = new Map([[0, [1, 0]]]); // nominal mass -> [probability, probability × mass]
  for (const [e, n] of Object.entries(counts)) {
    const iso = ISO[e], next = new Map();
    const parts = (k, left) => (k === iso.length - 1 ? [[left]] : Array.from({ length: left + 1 }, (_, i) => parts(k + 1, left - i).map(r => [i, ...r])).flat());
    const options = parts(0, n).map(ks => {
      let p = fact(n), m = 0, a = 0;
      ks.forEach((k, i) => { p *= iso[i][2] ** k / fact(k); m += k * iso[i][1]; a += k * iso[i][0]; });
      return [a, p, m];
    });
    for (const [A, [P, PM]] of peaks) for (const [a, p, m] of options) {
      const cur = next.get(A + a) || [0, 0]; cur[0] += P * p; cur[1] += PM * p + P * p * m; next.set(A + a, cur);
    }
    peaks = next;
  }
  const max = Math.max(...[...peaks.values()].map(v => v[0]));
  return [...peaks.entries()].sort((x, y) => x[0] - y[0])
    .map(([A, [P, PM]]) => ({ A, relative: P / max * 100, mz: (PM / P - z * ME) / Math.abs(z) }))
    .filter(p => p.relative >= 0.1);
}

test('isotope pattern equals a brute-force enumeration (C6H12O6 [M+H]+, C9H11NO2S [M-H]-, CH2Cl2 [M+Na]+)', () => {
  for (const [f, key] of [['C6H12O6', '[M+H]+'], ['C9H11NO2S', '[M-H]-'], ['CH2Cl2', '[M+Na]+']]) {
    const counts = ionCounts(parseFormula(f), key), z = key.endsWith('-') ? -1 : 1;
    const got = isotopePattern(counts, z), want = bruteForce(counts, z);
    assert.equal(got.length, want.length, f);
    const monoA = Object.entries(counts).reduce((s, [e, n]) => s + n * ISO[e].reduce((a, b) => (b[2] > a[2] ? b : a))[0], 0);
    got.forEach((p, i) => {
      assert.equal(p.shift, want[i].A - monoA, `${f} shift`);
      close(p.relative, want[i].relative, 1e-9, `${f} M+${p.shift} intensity`);
      close(p.mz, want[i].mz, 1e-9, `${f} M+${p.shift} m/z`);
    });
    close(got.find(p => p.shift === 0).mz, ion(parseFormula(f), key).mz, 1e-9, `${f} monoisotopic peak`);
  }
});

test('isotope pattern: textbook checks (Cl2 binomial, C60 M+1, doubly charged spacing)', () => {
  const cl2 = isotopePattern({ Cl: 2 }, 1), r = 0.2424 / 0.7576;
  close(cl2[1].relative, 2 * r * 100, 1e-9, 'Cl2 M+2'); close(cl2[2].relative, r * r * 100, 1e-9, 'Cl2 M+4');
  const c60 = isotopePattern({ C: 60 }, 1);
  close(c60[1].relative, 60 * 0.0107 / 0.9893 * 100, 1e-9, 'C60 M+1');
  const z2 = isotopePattern(ionCounts(parseFormula('C20H30O10'), '[M+2H]2+'), 2);
  close(z2[1].mz - z2[0].mz, (13.00335483507 - 12) / 2, 2e-4, 'z=2 spacing about 0.5');
});

test('statements for papers and SI', () => {
  const c = parseFormula('C6H12O6');
  const mz = (6 * 12 + 12 * 1.00782503223 + 6 * 15.99491461957 + 22.9897692820 - ME); // independent [M+Na]+
  const s = (o) => siSentence({ key: '[M+Na]+', calcd: mz, ...o });
  assert.equal(s({ ionFormula: siFormula(c, '[M+Na]+'), found: '203.0524' }).text, 'HRMS m/z: [M + Na]+ Calcd for C6H12NaO6 203.0526; Found 203.0524.');
  assert.equal(s({ ionFormula: siFormula(c, '[M+Na]+', true), found: '203.0524' }).text, 'HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.');
  assert.equal(s({ ionFormula: 'C6H12O6Na' }).text, 'HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526.');
  assert.match(s({ ionFormula: 'C6H12O6Na', found: '203.0524' }).html, /^HRMS <i>m<\/i>\/<i>z<\/i>: \[M \+ Na\]<sup>\+<\/sup> Calcd for C<sub>6<\/sub>H<sub>12<\/sub>O<sub>6<\/sub>Na/);
  assert.throws(() => s({ ionFormula: 'C6H12O6Na', found: '203,05' }), /found/);
  assert.deepEqual(ionLabel('[M-2H]2-'), { text: '[M − 2H]2−', html: '[M − 2H]<sup>2−</sup>' });
  assert.equal(ionLabel('[M+NH4]+').html, '[M + NH<sub>4</sub>]<sup>+</sup>');
  assert.equal(siFormula(c, '[2M+Na]+', true), 'C12H24O12Na');
  assert.equal(siFormula(c, '[M+NH4]+', true), 'C6H16NO6', 'NH4 is merged into the formula');
  assert.equal(siFormula(c, '[M+HCOO]-', true), 'C7H13O8');
});

test('SI checker: verdicts', () => {
  const cases = [
    ['HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.', 'ok', ['ok'], '203.0524', 1],
    ['HRMS (ESI) m/z: [M + H]+ calcd for C6H13O6 181.0712; found 181.0709.', 'error', ['electron'], '181.0709', 1],
    ['HRESIMS m/z 179.0559 [M − H]− (calcd for C6H11O6, 179.0556).', 'error', ['electron'], '179.0559', -1],
    ['HRMS (ESI) m/z: [M - H]- Calcd for C6H11O6 179.0550; Found 179.0560.', 'error', ['electronSign'], '179.0560', -1],
    ['HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6 203.0526; Found 203.0524.', 'warn', ['neutralFormula'], '203.0524', 1],
    ['HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6 203.0532; Found 203.0524.', 'error', ['neutralFormulaElectron'], '203.0524', 1],
    ['HRMS m/z [M+H]+ calcd for C6H13O6 181.0750.', 'error', ['mismatch'], null, 1],
    ['HRMS m/z [M+H]+ calcd for C6H13O6: 181.0707, found: 181.0750.', 'warn', ['ok', 'foundOff'], '181.0750', 1],
    ['calcd for C6H13O6 181.0707', 'warn', ['ok', 'chargeAssumed'], null, 1],
    ['calcd for C6H13O6+ 181.0707', 'ok', ['ok'], null, 1],
    ['HRMS m/z [M+H]+ calcd for C6H13O6 181.071', 'warn', ['ok', 'fewDigits'], null, 1],
    ['HRMS m/z [M+H]+ calcd for C6H13O6 181.0706', 'warn', ['rounding'], null, 1],
    ['HRMS m/z [M + 2H]2+ calcd for C6H14O6 91.0390', 'ok', ['ok'], null, 2],
    ['実測値 m/z 225.0614 [M+HCOO]- 計算値 C7H13O8 225.0616', 'ok', ['ok'], '225.0614', -1],
    ['HRMS m/z [M−H]⁻ calcd for C₆H₁₁O₆ 179.0561', 'ok', ['ok'], null, -1],
    ['HRMS m/z [M+H]+ calcd for C6D12O6 193.1', 'unparsed', ['formula'], null, null],
    // the ion formula must contain the atoms added by the notation (180.0628 is the value of C6H12O6+, not [M+Na]+)
    ['HRMS m/z: [M + Na]+ Calcd for C6H12O6 180.0628; Found 180.0627.', 'error', ['ok', 'adductMissing'], '180.0627', 1],
    ['HRMS m/z: [M + NH4]+ Calcd for C6H16O6 184.0941; Found 184.0940.', 'error', ['ok', 'adductMissing'], '184.0940', 1],
    ['HRMS m/z: [M + NH4]+ Calcd for C6H16NO6 198.0972; Found 198.0970.', 'ok', ['ok'], '198.0970', 1],
    // a found value far from the calculated one on the same line is kept and judged by the tolerance
    ['HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 204.0524.', 'warn', ['ok', 'foundOff'], '204.0524', 1],
    ['HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526 (found 204.0524).', 'warn', ['ok', 'foundOff'], '204.0524', 1],
    ['HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526. Found 204.0524.', 'warn', ['ok', 'foundOff'], '204.0524', 1],
    ['HRMS m/z [M+Na]+ 計算値 C6H12O6Na 203.0526、実測値 204.0524', 'warn', ['ok', 'foundOff'], '204.0524', 1],
    ['HRESIMS m/z 204.0524 [M+Na]+ (calcd for C6H12O6Na, 203.0526).', 'warn', ['ok', 'foundOff'], '204.0524', 1],
    // a measured value that cannot be tied to the record is reported, not dropped silently
    ['HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526 (compound 3 found 181.0709).', 'warn', ['ok', 'foundUnread'], null, 1],
    // a superscript charge on the formula is not read as an atom count
    ['HRMS m/z: [M + 2H]²⁺ Calcd for C₆H₁₄O₆²⁺ 91.0390; Found 91.0391.', 'ok', ['ok'], '91.0391', 2],
    ['HRMS m/z: [M + H]⁺ Calcd for C₆H₁₃O₆⁺ 181.0707; Found 181.0709.', 'ok', ['ok'], '181.0709', 1],
    // three decimals that would also fit without the electron mass, but not when they would not (C48H27O30-)
    ['HRMS m/z [M+Na]+ Calcd for C6H12O6Na 203.053', 'warn', ['ok', 'fewDigits'], null, 1],
    // three decimals that differ with and without the electron mass: the value is distinguishable
    ['HRMS m/z [M+H]+ calcd for C8H11O2 139.075', 'ok', ['ok'], null, 1],
    ['HRMS m/z [M+H]+ calcd for C8H11O2 139.076', 'warn', ['rounding', 'fewDigits'], null, 1],
    ['HRMS m/z [M+Na]+ Calcd for C6H12O6Na 203.0527', 'warn', ['rounding'], null, 1],
    // [2M+H]+ of C6H13O5 would need M with 2.5 O; C12H25O12 is 2 C6H12O6 + H
    ['HRMS m/z [2M+H]+ calcd for C6H13O5 165.0757', 'error', ['ok', 'multimer'], null, 1],
    ['HRMS m/z [2M+H]+ calcd for C12H25O12 361.1341', 'ok', ['ok'], null, 1],
    ['HRMS m/z [2M-H]- calcd for C12H23O12 359.1195', 'ok', ['ok'], null, -1],
    ['HRMS m/z [M+H-H2O]+ calcd for C6H11O5 163.0601', 'ok', ['ok'], null, 1],
    // an ion notation between "Found" and the value
    ['HRMS m/z [M+H]+ calcd for C6H13O6 181.0707; Found: [M+H]+ 183.0707', 'warn', ['ok', 'foundOff'], '183.0707', 1],
    ['HRMS m/z [M+H]+ calcd for C6H13O6 181.0707; Found: [M+Na]+ 181.0709', 'warn', ['ok', 'foundIon'], '181.0709', 1],
    // isotope labels (superscript mass numbers) and hydrates are not read as one composition
    ['HRMS m/z [M+H]+ calcd for C₅¹³CH₁₃O₆ 182.0741', 'unparsed', ['isotope'], null, null],
    // a superscript charge of two digits is a charge, not a mass number
    ['HRMS m/z [M+10H]¹⁰⁺ calcd for C100H200N20O30 216.1468', 'ok', ['ok'], null, 10],
    ['HRMS m/z [M+H]+ calcd for C6H13O6·2H2O 217.0918', 'unparsed', ['hydrate'], null, null],
    // a radical cation written with a dot keeps working
    ['HRMS m/z [M]+• calcd for C18H20O6 332.1254', 'ok', ['ok'], null, 1],
  ];
  for (const [text, status, codes, found, z] of cases) {
    const r = checkText(text);
    assert.equal(r.length, 1, text);
    assert.equal(r[0].status, status, text); assert.deepEqual(r[0].codes, codes, text);
    assert.equal(r[0].found, found, text); assert.equal(r[0].z, z, text);
  }
  // the recalculated value is independent of the tool's constants
  const r = checkText('[M + H]+ calcd for C6H13O6 181.0707')[0];
  close(r.recalculated, 6 * 12 + 13 * 1.00782503223 + 6 * 15.99491461957 - ME, 1e-9, 'recalculated');
});

test('SI checker: EI molecular ions without brackets and solvent or acid adducts', () => {
  for (const [text, ion, z] of [
    ['HRMS (EI) m/z: M+• calcd for C15H14O6, 290.0785; found, 290.0786.', 'M+', 1],
    ['HRMS (ESI) m/z: [M + FA - H]- Calcd for C16H15O8 335.0772; Found 335.0770.', '[M+FA-H]-', -1],
    ['HRMS (ESI) m/z: [M + AcOH - H]- Calcd for C17H17O8 349.0929; Found 349.0928.', '[M+AcOH-H]-', -1],
    ['HRMS (ESI) m/z: [M + HOAc - H]- Calcd for C17H17O8 349.0929; Found 349.0928.', '[M+HOAc-H]-', -1],
    ['HRMS (ESI) m/z: [M + MeCN + H]+ Calcd for C8H16NO6 222.0972; Found 222.0970.', '[M+MeCN+H]+', 1],
  ]) {
    const r = checkText(text);
    assert.equal(r.length, 1, text); assert.equal(r[0].ion, ion, text); assert.equal(r[0].z, z, text);
    assert.equal(r[0].status, 'ok', text); assert.ok(!r[0].codes.includes('chargeAssumed'), text);
  }
  // an adduct that does not match the composition is still caught: [M+MeCN+H]+ with the composition of [M+H]+
  assert.ok(checkText('[M + MeCN + H]+ Calcd for C6H13O6 181.0707; Found 181.0705.')[0].codes.length > 0);
  // "M+H" without brackets is not a molecular ion, and Mn+ is not M+
  assert.equal(checkText('Mn+ calcd for C6H12O6 180.0628')[0].ion, '');
});

test('SI checker: reading many compounds', () => {
  assert.equal(checkText('Anal. Calcd for C6H12O6: C, 40.00; H, 6.71. Found: C, 39.95; H, 6.75.').length, 0, 'elemental analysis is ignored');
  assert.equal(checkText('The calculated ECD spectrum of 1 matched the experimental one.').length, 0);
  const text = `HRMS (ESI) m/z: [M + Na]+ Calcd for C15H14O6Na 313.0683;
Found 313.0679. Compound 5b: HRMS (ESI) m/z: [M + Na]+ Calcd for C15H14O6Na 313.0683; Found 313.0690.
HRESIMS m/z 291.0860 [M + H]+ (calcd for C15H15O6, 291.0863). HRESIMS m/z 291.0871 [M + H]+ (calcd for C15H15O6, 291.0863).
HRESIMS m/z 361.1338 [2M + H]+ (calcd for C12H25O12, 361.1341)
実測値 m/z 225.0614 [M+HCOO]- 計算値 C7H13O8 225.0616`;
  const r = checkText(text);
  assert.deepEqual(r.map(x => x.found), ['313.0679', '313.0690', '291.0860', '291.0871', '361.1338', '225.0614']);
  assert.ok(r.every(x => x.status === 'ok'), r.map(x => x.codes).join('|'));
  // two found-first records on one line keep their own values
  const two = checkText('HRMS found 203.0524 [M+Na]+ (calcd for C6H12O6Na 203.0526); HRMS found 181.0709 [M+H]+ (calcd for C6H13O6 181.0707).');
  assert.deepEqual(two.map(x => [x.found, x.status]), [['203.0524', 'ok'], ['181.0709', 'ok']]);
  // the next record's measured value does not mark a calculated-only record as unread
  const next = checkText('HRMS [M+Na]+ calcd for C6H12O6Na 203.0526; HRMS found 181.0709 [M+H]+ (calcd for C6H13O6 181.0707).');
  assert.deepEqual(next.map(x => [x.found, x.status]), [[null, 'ok'], ['181.0709', 'ok']]);
});

test('batch input', () => {
  const rows = parseBatch(`# comment
C6H12O6
Glucose\tC6H12O6\t[M + Na]+\t203.0524
化合物 1  C15H14O6 [M - H]- 289.0718
Compound 2, C6H12O6, (M+HCOO)-, 225.0614
C6H12O6 [M+OAc]-
not a formula
X C6H12O6 [M+Q]+
C6H12O6 [M+H]+ 181.0707 extra`, '[M+H]+');
  const v = rows.map(r => [r.line, r.label, r.formula, r.key, r.found, r.error]);
  assert.deepEqual(v, [
    [2, '', 'C6H12O6', '[M+H]+', '', null],
    [3, 'Glucose', 'C6H12O6', '[M+Na]+', '203.0524', null],
    [4, '化合物 1', 'C15H14O6', '[M-H]-', '289.0718', null],
    [5, 'Compound 2', 'C6H12O6', '[M+HCOO]-', '225.0614', null],
    [6, '', 'C6H12O6', '[M+CH3COO]-', '', null],
    [7, 'not a formula', '', '[M+H]+', '', 'formula'],
    [8, 'X', 'C6H12O6', '[M+H]+', '', 'ion'],
    [9, '', 'C6H12O6', '[M+H]+', '181.0707', 'token'],
  ]);
  assert.equal(ionKeyFrom('[M − H]⁻'), '[M-H]-');
  assert.equal(ionKeyFrom('M+Na'), '[M+Na]+');
  assert.equal(ionKeyFrom('[M]'), null);
  assert.equal(ionKeyFrom('M'), null, '[M]+ and [M]- are ambiguous without a charge');
  assert.throws(() => parseBatch('C6H12O6\n'.repeat(1001)), /lines/);
  // superscript mass numbers, a middle dot between formula parts, and a formula-like name before a bare symbol
  const odd = parseBatch('C₅¹³CH₁₂O₆\nC6H12¹⁸O6\nC6H12O6 · H2O\nC6H12O6 Na\nB C6H12O6 [M+H]+\nC₆H₁₂O₆\nS1\tC6H12O6\nA\tNa', '[M+H]+');
  assert.deepEqual(odd.map(r => r.error), ['isotope', 'isotope', 'hydrate', 'ambiguous', null, null, null, null]);
  assert.deepEqual([odd[4].label, odd[4].counts, odd[5].counts], ['B', { C: 6, H: 12, O: 6 }, { C: 6, H: 12, O: 6 }]);
});

test('SI checker: charge after the value, unknown or conflicting charge, Wiley format, unreadable statements (review 2026-11)', () => {
  const one = t => { const r = checkText(t); assert.equal(r.length, 1, t); return r[0]; };
  // [M-H]- written after the calculated value: the record is correct (C15H13O6- 289.0717617)
  let r = one('HRMS (ESI) m/z calcd for C15H13O6 289.0718 [M-H]-; found 289.0716.');
  assert.deepEqual([r.status, r.codes, r.z], ['ok', ['ok'], -1]);
  assert.ok(Math.abs(r.recalculated - 289.0717617163) < 1e-6);
  assert.ok(Math.abs(r.ppm - -0.56) < 0.01);
  // no charge: both signs tried, the matching one is used, marked to review (not "electron sign reversed")
  r = one('HRMS (ESI) m/z calcd for C15H13O6 289.0718; found 289.0716.');
  assert.deepEqual([r.status, r.codes, r.z], ['warn', ['ok', 'chargeAssumed'], -1]);
  // conflicting charges: to review
  r = one('HRMS (ESI) m/z calcd for C15H13O6+ 289.0718 [M-H]-; found 289.0716.');
  assert.equal(r.status, 'warn'); assert.ok(r.codes.includes('chargeConflict'));
  // a notation before "calcd" that contradicts the one after the value (Codex review)
  r = one('HRMS [M-H]- calcd for C6H13O6 181.0707 [M+H]+; found 181.0707.');
  assert.equal(r.status, 'warn'); assert.ok(r.codes.includes('chargeConflict'));
  r = one('HRMS (ESI) m/z [M+H]+ calcd for C6H13O6 181.0707 [M+H]+; found 181.0707.');
  assert.equal(r.status, 'ok');
  // the errors are still told apart
  assert.deepEqual(one('HRMS m/z calcd for C15H13O6 289.0712 [M-H]-; found 289.0716.').codes, ['electron']);
  assert.deepEqual(one('HRMS m/z calcd for C15H13O6 289.0707 [M-H]-; found 289.0716.').codes, ['electronSign']);
  assert.deepEqual(one('HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6 203.0526; Found 203.0524.').codes, ['neutralFormula']);
  // two compounds, each with its ion notation after the value
  const two = checkText('1: HRMS m/z calcd for C15H13O6 289.0718 [M-H]-; found 289.0716. 2: HRMS m/z calcd for C6H13O6 181.0707 [M+H]+; found 181.0705.');
  assert.deepEqual(two.map(x => [x.z, x.status, x.found]), [[-1, 'ok', '289.0716'], [1, 'ok', '181.0705']]);
  // neutral formula + added ion (Wiley style): C32H47NO5+Na+ is the ion C32H47NO5Na+
  r = one('HRMS (ESI) m/z calcd for C32H47NO5+Na+: 548.3346 [M+Na]+; found: 548.3331.');
  assert.deepEqual([r.status, r.formula, r.z], ['ok', 'C32H47NO5Na', 1]);
  assert.deepEqual(one('HRMS (ESI): m/z calcd for C32H47NO5+Na+: 548.3352 [M+Na]+; found: 548.3331').codes, ['electron']);
  // unreadable statements are counted, not taken as correct; prose and elemental analysis are ignored
  const mixed = checkText('HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.\nHRMS (ESI) m/z 289.0716 [M - H]- (calcd for, 289.0718).');
  assert.deepEqual(mixed.map(x => x.status), ['ok', 'unparsed']);
  assert.deepEqual(mixed[1].codes, ['noFormula']);
  assert.equal(checkText('The calculated ECD spectrum matched. Anal. Calcd for C6H12O6: C, 40.00; H, 6.71.').length, 0);
});

test('batch input: labels that look like formulas, measured values, ion conflicts (review 2026-11)', () => {
  const rows = parseBatch(['A\tC6H12O6\t[M+H]+\t181.0707', 'B\tC6H12O6\t[M+H]+\t181.0707', 'B1\tC6H12O6\t[M+H]+\t181.0707',
    'C C6H12O6 [M+H]+ 181.0707', 'N,C6H12O6,[M+Na]+,203.0524', 'B [M+H]+', 'A\tC6H12O6\t[M+H]+\t0', 'A\tC6H12O6\t[M+H]+\t-1',
    'A C6H12O6 [M+H]+ [M+Na]+ 181.0707', 'A C6H12O6 [M+H]+ [M+H]+ 181.0707', 'C6H12O6 181.0707'].join('\n'), '[M+H]+');
  assert.deepEqual(rows.map(r => [r.label, r.formula, r.key, r.found, r.error]), [
    ['A', 'C6H12O6', '[M+H]+', '181.0707', null],
    ['B', 'C6H12O6', '[M+H]+', '181.0707', null],
    ['B1', 'C6H12O6', '[M+H]+', '181.0707', null],
    ['C', 'C6H12O6', '[M+H]+', '181.0707', null],
    ['N', 'C6H12O6', '[M+Na]+', '203.0524', null],
    ['', 'B', '[M+H]+', '', null],
    ['A', 'C6H12O6', '[M+H]+', '', 'found'],
    ['A', 'C6H12O6', '[M+H]+', '', 'found'],
    ['A', 'C6H12O6', '[M+H]+', '', 'ionConflict'],
    ['A', 'C6H12O6', '[M+H]+', '181.0707', null],
    ['', 'C6H12O6', '[M+H]+', '181.0707', null],
  ]);
});

test('SI checker: wider range of statement formats (2026-11)', () => {
  // each statement: [text, formula read, calcd, found, charge]
  const cases = [
    ['HRMS (ESI) m/z 203.0524 [M+Na]+ (C6H12O6Na requires 203.0526)', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) C6H12O6Na [M+Na]+ requires 203.0526; found 203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (EI) (Found: M+, 180.0629. C6H12O6 requires M, 180.0628)', 'C6H12O6', '180.0628', '180.0629', 1],
    ['HRMS (ESI) calcd for C6H13O6 (M+H)+: 181.0707; found: 181.0710.', 'C6H13O6', '181.0707', '181.0710', 1],
    ['HRMS calcd for [C6H12O6+Na]+ 203.0526, found 203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6Na 203,0526; Found 203,0524.', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526. Found 203.0524.', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) m/z [M+Na]+ calcd 203.0526 for C6H12O6Na, found 203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRESIMS m/z 203.0524 [M+Na]+ (calcd. 203.0526 for C6H12O6Na)', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRESIMS m/z [M+Na]+ 計算値：203.0526（C6H12O6Na）、実測値：203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS-ESI (m/z): [M+H]+ calcd for C6H13O6, 181.0707; found, 181.0710', 'C6H13O6', '181.0707', '181.0710', 1],
    ['HRMS (ESI) [M+Na]+ theor. 203.0526 for C6H12O6Na; exp. 203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) [M+Na]+ calcd for C6H12O6Na 203.0526, measured 203.0524', 'C6H12O6Na', '203.0526', '203.0524', 1],
    ['HRMS (ESI) m/z: [M + HCOO]− Calcd for C7H13O8 225.0616; Found 225.0614.', 'C7H13O8', '225.0616', '225.0614', -1],
  ];
  for (const [t, f, calcd, found, z] of cases) {
    const r = checkText(t);
    assert.equal(r.length, 1, t);
    assert.deepEqual([r[0].formula, r[0].stated, r[0].found, r[0].z], [f, calcd, found, z], t);
    assert.notEqual(r[0].status, 'error', t);
  }
  // still told apart: an error in a "requires" statement, a formula-less statement, prose, elemental analysis
  assert.equal(checkText('HRMS (ESI) m/z 181.0710 [M+H]+ (C6H13O6 requires 181.0712)')[0].codes[0], 'electron');
  assert.equal(checkText('HRMS (ES+): m/z [M + H]+ calcd 333.1248, found 333.1229')[0].status, 'unparsed');
  assert.equal(checkText('The calculated ECD spectrum agreed with the experimental one. This requires care.').length, 0);
  assert.equal(checkText('Anal. Calcd for C6H12O6: C, 40.00; H, 6.71. Found: C, 39.95; H, 6.75.').length, 0);
  // formulas without atom counts are still formulas (Codex review); a lone word is not
  assert.deepEqual((r => [r.status, r.formula])(checkText('HRMS (EI) calcd for CO+ 27.9944; found 27.9943.')[0]), ['ok', 'CO']);
  assert.equal(checkText('HRMS (EI) m/z 27.0104 [M]+ (HCN requires 27.0104)')[0].formula, 'HCN');
  assert.equal(checkText('HRMS (ESI) calcd for HRMS 1.0')[0].status, 'unparsed');
  // thousands separators and comma-separated lists are left alone
  assert.equal(checkText('HRMS calcd for C48H28O30Na,1107.0558, found 1107.0560')[0].stated, '1107.0558');
});

test('SI checker: tolerance for the measured value in ppm or mDa', () => {
  // C6H13O6+ 181.070665; found 181.0710 differs by +1.85 ppm = +0.335 mDa
  const t = 'HRMS (ESI) m/z: [M + H]+ Calcd for C6H13O6 181.0707; Found 181.0710.';
  const codes = o => checkText(t, o)[0].codes;
  assert.deepEqual(codes(), ['ok']);
  assert.deepEqual(codes({ tolerance: 1, toleranceUnit: 'ppm' }), ['ok', 'foundOff']);
  assert.deepEqual(codes({ tolerance: 0.5, toleranceUnit: 'mDa' }), ['ok']);
  assert.deepEqual(codes({ tolerance: 0.3, toleranceUnit: 'mDa' }), ['ok', 'foundOff']);
  assert.deepEqual(codes({ tolerancePpm: 1 }), ['ok', 'foundOff']);
  const r = checkText(t)[0];
  assert.ok(Math.abs(r.foundMDa - 0.335) < 0.001 && Math.abs(r.ppm - 1.85) < 0.01, `${r.foundMDa} mDa, ${r.ppm} ppm`);
});

test('SI checker: the quoted record keeps the text as written (review 2026-11, F14)', () => {
  const q = t => checkText(t).map(r => r.snippet);
  // closing parenthesis after the calculated value
  assert.deepEqual(q('HRMS (ESI) m/z 203.0524 [M+Na]+ (calcd for C6H12O6Na, 203.0526).'), ['m/z 203.0524 [M+Na]+ (calcd for C6H12O6Na, 203.0526)']);
  assert.deepEqual(q('HRMS m/z calcd for C6H12O6Na [M+Na]+ 203.0526 (found 203.0524).'), ['calcd for C6H12O6Na [M+Na]+ 203.0526 (found 203.0524)']);
  // minus sign, superscript charge and subscript digits stay as typed
  assert.deepEqual(q('HRESIMS m/z 179.0561 [M − H]− (calcd for C6H11O6, 179.0561)'), ['m/z 179.0561 [M − H]− (calcd for C6H11O6, 179.0561)']);
  assert.deepEqual(q('HRMS m/z: [M − H]⁻ Calcd for C₆H₁₁O₆⁻ 179.0561; Found 179.0560.'), ['[M − H]⁻ Calcd for C₆H₁₁O₆⁻ 179.0561; Found 179.0560']);
  // a decimal comma is quoted as written; no bracket is added when none is open
  assert.deepEqual(q('HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203,0526; Found 203,0524.'), ['[M + Na]+ Calcd for C6H12O6Na 203,0526; Found 203,0524']);
  assert.deepEqual(q('HRMS (ESI) m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.)'), ['[M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524']);
  // the verdicts do not change
  assert.equal(checkText('HRMS m/z: [M − H]⁻ Calcd for C₆H₁₁O₆⁻ 179.0561; Found 179.0560.')[0].status, 'ok');
});

test('Br/Cl isotopologues of the exact-mass result (T-14)', async () => {
  const { halogenIsotopologues } = await load('core.js');
  const { ISOTOPES } = await load('isotopes.js');
  const fact = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
  const binom = (n, k) => fact(n) / (fact(k) * fact(n - k));
  // independent expectation: other atoms at their most abundant isotope (typed above), Br and Cl from isotopes.js
  const expect = (other, hal, z) => {
    const [e1, e2] = hal.map(([e]) => e), [n1, n2 = 0] = hal.map(([, n]) => n);
    const [l1, h1] = ISOTOPES[e1], [l2, h2] = e2 ? ISOTOPES[e2] : [[0, 0, 1], [0, 0, 0]];
    const base = Object.entries(other).reduce((s, [e, n]) => s + n * ISO[e].reduce((a, b) => (b[2] > a[2] ? b : a))[1], 0);
    const rows = [];
    for (let k1 = 0; k1 <= n1; k1++) for (let k2 = 0; k2 <= n2; k2++) {
      const p = binom(n1, k1) * l1[2] ** (n1 - k1) * h1[2] ** k1 * binom(n2, k2) * l2[2] ** (n2 - k2) * h2[2] ** k2;
      const m = base + (n1 - k1) * l1[1] + k1 * h1[1] + (n2 - k2) * l2[1] + k2 * h2[1];
      rows.push({ p, mz: (m - z * ME) / Math.abs(z) });
    }
    const max = Math.max(...rows.map(r => r.p));
    return rows.map(r => ({ mz: r.mz, relative: r.p / max * 100 })).filter(r => r.relative >= 1).sort((a, b) => a.mz - b.mz);
  };
  const same = (got, exp) => { assert.equal(got.length, exp.length); got.forEach((g, i) => { close(g.mz, exp[i].mz, 1e-9, 'm/z'); close(g.relative, exp[i].relative, 1e-9, 'relative'); }); };
  // C8H6Br2O [M+H]+: 79Br2 276.8858 (51), 79Br81Br 278.8838 (100), 81Br2 280.8817 (49)
  const br2 = halogenIsotopologues(ionCounts(parseFormula('C8H6Br2O'), '[M+H]+'), 1);
  same(br2, expect({ C: 8, H: 7, O: 1 }, [['Br', 2]], 1));
  assert.deepEqual(br2.map(r => r.mz.toFixed(4)), ['276.8858', '278.8838', '280.8817']);
  assert.deepEqual(br2.map(r => Math.round(r.relative)), [51, 100, 49]);
  assert.deepEqual(br2.map(r => r.atoms.map(a => `${a.a}${a.e}${a.n}`).join(' ')), ['79Br2', '79Br1 81Br1', '81Br2']);
  // Cl3 (CHCl3 [M]+): four rows, 35Cl3 the largest
  const cl3 = halogenIsotopologues(parseFormula('CHCl3'), 1);
  same(cl3, expect({ C: 1, H: 1 }, [['Cl', 3]], 1));
  assert.deepEqual(cl3.map(r => r.atoms.map(a => `${a.a}${a.e}${a.n}`).join(' ')), ['35Cl3', '35Cl2 37Cl1', '35Cl1 37Cl2', '37Cl3']);
  // Br and Cl together (C6H4BrCl [M]+): 79Br37Cl and 81Br35Cl are listed separately
  const mixed = halogenIsotopologues(parseFormula('C6H4BrCl'), 1);
  same(mixed, expect({ C: 6, H: 4 }, [['Br', 1], ['Cl', 1]], 1));
  assert.equal(mixed.length, 4);
  // negative ion: the electron mass is added
  close(halogenIsotopologues(ionCounts(parseFormula('C6H5Cl'), '[M-H]-'), -1)[0].mz, ion(parseFormula('C6H5Cl'), '[M-H]-').mz, 1e-9);
  // no Br or Cl: no list
  assert.deepEqual(halogenIsotopologues(parseFormula('C6H12O6'), 1), []);
  assert.deepEqual(halogenIsotopologues(parseFormula('C6H5F'), 1), []);
  // hundreds of Br and Cl atoms: the table stays small and does not throw (thresholded before the product)
  const many = halogenIsotopologues(parseFormula('C800H802Br400Cl400'), 1);
  assert.ok(many.length > 0 && many.length <= 6);
  assert.ok(many.every(r => r.relative >= 1 && Number.isFinite(r.mz)));
});

test('formulas with an element without data (Tc, Ra, Po) get their own error (GC-9)', () => {
  for (const [f, s] of [['TcCl4', 'Tc'], ['RaCl2', 'Ra'], ['C2H6Po', 'Po']]) {
    assert.throws(() => parseFormula(f), e => e.message === 'element' && e.symbol === s, f);
  }
  // other unreadable input stays a formula error
  for (const f of ['Xx2', 'C6H12O6+', 'c6h12o6', 'Tc(Cl)4']) assert.throws(() => parseFormula(f), e => e.message === 'formula', f);
  // batch and checker name the reason
  const b = parseBatch('Pertechnetate TcO4 [M]-', '[M+H]+');
  assert.equal(b[0].error, 'element'); assert.equal(b[0].bad, 'Tc'); assert.equal(b[0].formula, 'TcO4');
  assert.deepEqual(checkText('HRMS m/z: [M]+ Calcd for TcCl4 239.8; Found 239.8.')[0].codes, ['element']);
});

test('a hydrate dot is not dropped from a batch formula (CuSO4·5H2O is not read as CuSO45H2O)', () => {
  for (const f of ['CuSO4·5H2O', 'CuSO4•5H2O', 'CuSO4⋅5H2O']) {
    const [r] = parseBatch(f, '[M+H]+');
    assert.ok(r.error && !r.counts, f);
  }
});

test('SI checker: ion species, whole numeric tokens, added ion charge, adducted H (review 2026-12)', () => {
  const one = t => { const r = checkText(t); assert.equal(r.length, 1, t); return r[0]; };
  // ion notations of different species with the same charge
  let r = one('HRMS m/z: [M+Na]+ Calcd for C6H13O6 181.0707 [M+H]+; Found 181.0707.');
  assert.deepEqual([r.status, r.codes], ['warn', ['ok', 'ionConflict']]);
  r = one('HRMS m/z: [M+H]+ Calcd for C6H12O6+Na 203.0526; Found 203.0526.');
  assert.deepEqual([r.status, r.codes], ['warn', ['ok', 'ionConflict']]);
  assert.equal(one('HRMS m/z: [M+Na]+ Calcd for C6H12O6+Na 203.0526; Found 203.0526.').status, 'ok');
  // a value is read only as a whole token; a "found" whose value cannot be read is reported
  assert.equal(one('HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526e2; Found 203.0524.').status, 'unparsed');
  r = one('HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found -203.0524.');
  assert.deepEqual([r.status, r.found, r.codes], ['warn', null, ['ok', 'foundUnread']]);
  r = one('HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524e2.');
  assert.deepEqual([r.status, r.found, r.codes], ['warn', null, ['ok', 'foundUnread']]);
  // formula + added anion: the charge of the notation is used; without a notation both signs are tried
  // (C6H12O6Cl- = 6*12 + 12*1.00782503223 + 6*15.99491461957 + 34.968852682 + me = 215.0327858)
  r = one('HRMS m/z: [M+Cl]- Calcd for C6H12O6+Cl 215.0328; Found 215.0330.');
  assert.deepEqual([r.status, r.codes, r.z], ['ok', ['ok'], -1]);
  r = one('HRMS m/z: Calcd for C6H12O6+Cl 215.0328; Found 215.0330.');
  assert.deepEqual([r.status, r.codes, r.z], ['warn', ['ok', 'chargeAssumed'], -1]);
  // the H added by [M+H]+ must be in the written ion formula; a neutral formula is reported as such
  r = one('HRMS m/z: [M+H]+ Calcd for CO 27.9944; Found 27.9944.');
  assert.deepEqual([r.status, r.codes], ['error', ['ok', 'adductMissing']]);
  assert.deepEqual(one('HRMS m/z: [M+H]+ Calcd for C6H12O6 181.0707; Found 181.0707.').codes, ['neutralFormula']);
});

test('SI formula: an adduct element already in M is merged into the formula (review 2026-12)', () => {
  assert.equal(siFormula(parseFormula('C2H3NaO2'), '[M+Na]+', true), 'C2H3Na2O2');
  assert.equal(siFormula(parseFormula('C6H11ClO6'), '[M+Cl]-', true), 'C6H11Cl2O6');
  assert.equal(siFormula(parseFormula('C2H3KO2'), '[M+Na]+', true), 'C2H3KO2Na', 'another metal is still written last');
});

test('SI checker and batch: measured values after m/z, an ion or a method; split formulas (review 2026-12)', () => {
  const one = t => { const r = checkText(t); assert.equal(r.length, 1, t); return r[0]; };
  const pre = '[M+H]+ calcd for C6H13O6 181.0707';
  // the measured value is read whatever stands between "found" and the number (2 Da off: must be flagged)
  for (const t of [pre + '; found m/z [M+H]+ 183.0707', pre + '; found (ESI) 183.0707', 'HRMS (ESI) m/z 183.0707 [M+H]+, calcd for C6H13O6 181.0707']) {
    const r = one(t);
    assert.deepEqual([r.found, r.status, r.codes.includes('foundOff')], ['183.0707', 'warn', true], t);
    assert.ok(r.snippet.includes('183.0707'), r.snippet);
  }
  // a measured value that cannot be read is reported and kept in the quoted text (not "ok")
  const u = one(pre + '; found (positive mode, ESI) 183.0707');
  assert.deepEqual([u.found, u.status, u.codes], [null, 'warn', ['ok', 'foundUnread']]);
  assert.ok(u.snippet.includes('183.0707'), u.snippet);
  // the quotation of an unread value does not swallow the next record (Codex review)
  const nx = checkText(pre + '; found -181.0710\nHRMS m/z 183.0707 [M+H]+ (calcd for C6H13O6 181.0707)');
  assert.deepEqual(nx.map(x => [x.found, x.codes.includes('foundUnread'), x.codes.includes('foundOff')]), [[null, true, false], ['183.0707', false, true]]);
  assert.ok(nx[0].snippet.endsWith('-181.0710') && !nx[0].snippet.includes('HRMS'), nx[0].snippet);
  // a calculated value alone stays correct
  assert.deepEqual([one(pre + '.').status, one(pre + '.').found], ['ok', null]);
  // the next record's measured value (before its "calcd") is not taken by the previous record
  const two = checkText(pre + ', HRMS found 181.0710 (calcd for C6H13O6 181.0707)');
  assert.deepEqual(two.map(x => [x.found, x.status === 'ok']), [[null, true], ['181.0710', false]], 'the second record has no ion notation (charge assumed)');
  // batch: a formula split by a space is not read in part; tabs, short names and a lone formula still work
  const rows = parseBatch(['C6H12 O6', 'C₆H₁₂ O₆', 'C6H12O6 H2O', 'C6H12O6 + Na', 'B C6H12O6 [M+H]+', 'C1 C6H12O6', 'S1 C6H12O6 181.0707', 'C6H12\tO6', 'C6H12O6'].join('\n'), '[M+H]+');
  assert.deepEqual(rows.map(r => [r.label, r.formula, r.error]), [
    ['C6H12', 'O6', 'split'], ['C6H12', 'O6', 'split'], ['C6H12O6', 'H2O', 'split'], ['C6H12O6 +', 'Na', 'split'],
    ['B', 'C6H12O6', null], ['C1', 'C6H12O6', null], ['S1', 'C6H12O6', null], ['C6H12', 'O6', null], ['', 'C6H12O6', null]]);
});

test('SI checker and batch: ion after the measured value, other measured words, m/z alone; formulas split at an element (review 4e69767)', () => {
  const pre = 'HRMS m/z: [M+H]+ calcd for C6H13O6 181.0707; ';
  const one = t => { const r = checkText(t); assert.equal(r.length, 1, t); return r[0]; };
  // an ion notation after the measured value is compared with the record's ion
  let r = one(pre + 'found 181.0707 [M+Na]+');
  assert.deepEqual([r.status, r.codes.includes('foundIon')], ['warn', true]); assert.ok(r.snippet.endsWith('[M+Na]+'), r.snippet);
  assert.equal(one(pre + 'found 181.0707 [M+H]+.').status, 'ok');
  // ...but not when it starts the next record
  assert.deepEqual(checkText(pre + 'found 181.0707 [M+Na]+ calcd for C6H12O6Na 203.0526; found 203.0524').map(x => x.status), ['ok', 'ok']);
  // also with an ionization method between the next record's ion and its "calcd" (Codex review)
  const esi = checkText(pre + 'found 181.0707 [M+2H]2+ (ESI) calcd for C6H14O6 91.0390; found 91.0390');
  assert.deepEqual(esi.map(x => [x.status, x.z, x.codes.includes('foundIon')]), [['ok', 1, false], ['ok', 2, false]]);
  assert.equal(one(pre + 'found 181.0707 [M+Na]+; HRMS (ESI) was measured').codes.includes('foundIon'), true);
  // "meas." and "実測" are measured values; a value after "m/z" alone is reported, not ignored
  for (const w of ['meas.', '実測', '実測値']) { r = one(pre + w + ' 183.0707'); assert.deepEqual([r.found, r.codes.includes('foundOff')], ['183.0707', true], w); }
  r = one(pre + 'm/z 183.0707');
  assert.deepEqual([r.found, r.status, r.codes.includes('foundUnread')], [null, 'warn', true]); assert.ok(r.snippet.endsWith('183.0707'), r.snippet);
  // m/z of the next record ("m/z 203.0524 [M+Na]+ (calcd for …") is still that record's measured value
  assert.deepEqual(checkText(pre + 'found 181.0707. HRMS m/z 203.0524 [M+Na]+ (calcd for C6H12O6Na 203.0526)').map(x => [x.status, x.found]), [['ok', '181.0707'], ['ok', '203.0524']]);
  // batch: a formula split at an element boundary, or a formula and a value before a bare symbol
  const rows = parseBatch(['C6 H12O6', 'C₁₅ H₁₄O₆', 'C6 H12 O6', 'C6H12O6 181.0707 Na', 'B C6H12O6', 'C6\tH12O6', 'C1 C6H12O6', 'S1 C6H12O6 181.0707', 'N1 C6H12O6'].join('\n'), '[M+H]+');
  assert.deepEqual(rows.map(x => [x.formula, x.error]), [['H12O6', 'split'], ['H14O6', 'split'], ['O6', 'split'], ['Na', 'ambiguous'],
    ['C6H12O6', null], ['H12O6', null], ['C6H12O6', null], ['C6H12O6', null], ['C6H12O6', null]]);
  assert.deepEqual([rows[0].bad, rows[2].bad], ['C6 H12O6', 'C6 H12 O6']);
});

test('SI checker: shapes found in real SI files (nested ion bracket, charge inside, PDF line breaks, lost mass numbers, prose, [M - H] formula)', () => {
  const one = t => { const r = checkText(t); assert.equal(r.length, 1, t); return r[0]; };
  const read = t => { const r = one(t); return [r.status, r.formula, r.ion, r.stated, r.found]; };
  // an ion notation inside another bracket, and the charge written inside the bracket
  assert.deepEqual(read('HRMS (ESI, m/z) calcd. for C6H13O6+ [(M+H)+] 181.0707, found 181.0705.'), ['ok', 'C6H13O6', '(M+H)+', '181.0707', '181.0705']);
  assert.deepEqual(read('HRMS calcd for C6H13O6 (M+H+): 181.0707; found: 181.0705.'), ['ok', 'C6H13O6', '(M+H)+', '181.0707', '181.0705']);
  assert.deepEqual(read('HRMS [M + Na+] calcd for C6H12O6Na 203.0526, found 203.0524'), ['ok', 'C6H12O6Na', '[M+Na]+', '203.0526', '203.0524']);
  // digits before the sign stay in the bracket: [M+NH4+] is [M+NH4]+
  assert.equal(one('HRMS calcd for C6H16NO6 [M+NH4+] 198.0967, found 198.0965').ion, '[M+NH4]+');
  // a PDF copy (PDFium) with the charge, the ion notation and the value on separate lines
  assert.deepEqual(read('HRMS (ESI) calcd for C6H13O6\r\n+\r\n(M+H+\r\n): \r\n181.0707; Found: 181.0705.'), ['ok', 'C6H13O6', '(M+H)+', '181.0707', '181.0705']);
  // a comma between the formula and the ion notation
  assert.deepEqual(read('HRMS: m/z calculated for C6H12O6, [M+H]+, 181.0707, found 181.0705'), ['warn', 'C6H12O6', '[M+H]+', '181.0707', '181.0705']);
  // a bracketed formula with an atom taken away is the ion formula ([C6H12O6 - H]- is C6H11O6-)
  let r = one('HRMS (ESI) m/z: calcd for [C6H12O6 – H]−, 179.0561, found 179.0563');
  assert.deepEqual([r.status, r.formula, r.z], ['ok', 'C6H11O6', -1]);
  assert.equal(one('calcd for [C6H12O6 - Na]+ 203.0526').status, 'unparsed');
  // a mass number that lost its superscript is not read as an atom count
  for (const t of ['HRMS [M + Na]+ Calcd for C6H11\r\n35ClO5Na+\r\n221.0187, found 221.0185', 'm/z 243.9733 [M]+ (calcd for C6H1179BrO5, 243.9733)']) {
    r = one(t); assert.deepEqual([r.status, r.codes], ['unparsed', ['isotopeFlat']], t);
  }
  assert.equal(one('HRMS calcd for C120H150N4O2 1704.1700').codes.includes('isotopeFlat'), false);
  // prose with "calculated"/"required" and no formula or value is not reported
  for (const t of ['HRMS spectra were recorded. Frequencies were calculated for the optimized structures.',
    'The (ESI)-MS data are listed; no correction was required for the reaction.'])
    assert.deepEqual(checkText(t), [], t);
  // a formula-less statement whose value wraps to the next line is still reported
  assert.deepEqual([one('HRMS (ESI) calcd for [M+H]+\n181.0707, found 181.0705').status, one('HRMS (ESI) calcd for [M+H]+\n181.0707, found 181.0705').codes], ['unparsed', ['noFormula']]);
  // a formula split by spaces in a PDF copy (PDF.js): joined while it is still a formula; a decimal comma is not a count
  for (const t of ['HRMS (ESI, m/z) calculated for C6 H13 O6 [M+H]+: 181.0707, found: 181.0705',
    'HRMS (ESI, m/z) calculated for C 6 H13O 6 [M+H] + : 181.0707, found: 181.0705',
    'HRMS (ESI) m/z: [M + H]+ calcd for C6H13O 6, 181.0707; found, 181.0705.'])
    assert.deepEqual(read(t), ['ok', 'C6H13O6', '[M+H]+', '181.0707', '181.0705'], t);
  assert.equal(one('HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203,0526; Found 203,0524').formula, 'C6H12O6Na');
  // ...also with wide gaps from a layout copy
  assert.deepEqual(read('HRMS calcd for C6    H13    O6 [M+H]+: 181.0707, found 181.0705'), ['ok', 'C6H13O6', '[M+H]+', '181.0707', '181.0705']);
  // any run of spaces between the keyword and the formula (a layout copy of a PDF)
  for (const t of ['HRMS calcd for ' + ' '.repeat(40) + 'C6 H13 O6 [M+H]+: 181.0707, found 181.0705', 'HRMS calcd' + ' '.repeat(30) + 'for :' + ' '.repeat(30) + '[C6 H13 O6]+ [M+H]+: 181.0707, found 181.0705',
    'HRMS calcd for ' + ' '.repeat(40) + '3a C6H13O6 [M+H]+: 181.0707, found 181.0705'])
    assert.deepEqual(read(t).slice(0, 2), ['ok', 'C6H13O6'], t);
  // a mass number before its element is not joined as a count: still an isotope label
  r = one('HRMS [M+H]+ calcd for C17H18O 35ClNO5S 383.0594, found 383.0593'); assert.deepEqual([r.status, r.codes], ['unparsed', ['isotopeFlat']]);
  // a charge written after the formula ("Na 2+") is not joined as a count
  r = one('HRMS calcd for C6H12O6Na 2+ 101.5260, found 101.5260'); assert.deepEqual([r.status, r.formula, r.z], ['ok', 'C6H12O6Na', 2]);
  assert.notEqual(one('HRMS calcd for C6H12O6Na 2 + 101.5260, found 101.5260').formula, 'C6H12O6Na2');
  // "calculated for <formula> <ion>" followed by "requires m/z = <value>": one statement, read from "requires"
  let rs = checkText('HRMS (ESI) calculated for C6H13O6 [M+H]+\nrequires m/z = 181.0707, found m/z \n181.0705.');
  assert.deepEqual(rs.map(x => [x.status, x.formula, x.ion, x.stated, x.found]), [['ok', 'C6H13O6', '[M+H]+', '181.0707', '181.0705']]);
  // the formula before the keyword, joined to the ion notation by "=": "[C6H12O6Na]+ = [M+Na]+: calcd. 203.0526"
  for (const t of ['HRMS for [C6H12O6Na]+ = [M+Na]+: calcd. 203.0526, found 203.0524', 'HRMS for [C6H12O6Na] + = [M+Na]+: calcd. 203.0526, found 203.0524'])
    assert.deepEqual(read(t), ['ok', 'C6H12O6Na', '[M+Na]+', '203.0526', '203.0524'], t);
  // a bracketed formula split by a space ("[C6H12O6 Na]+"), and an ion notation with the compound number in place of M
  assert.deepEqual(read('HRMS (ESI): m/z calculated for [C6H12O6 Na]+ ([M+Na]+ ): 203.0526, measured: 203.0524'), ['ok', 'C6H12O6Na', '[M+Na]+', '203.0526', '203.0524']);
  assert.deepEqual(read('HRMS (ESI) m/z: calcd for C6H12O6Na+ [2a+Na]+\n 203.0526, found \n203.0524.'), ['ok', 'C6H12O6Na', '[M+Na]+', '203.0526', '203.0524']);
  assert.deepEqual(read("HRMS m/z: [3b' - H]- calcd for C6H11O6 179.0561, found 179.0563"), ['ok', 'C6H11O6', '[M-H]-', '179.0561', '179.0563']);
  // "For" with a capital, "Calc’d" with a curly apostrophe, and a compound number or "Chemical Formula:" before the formula
  assert.deepEqual(read('HRMS calcd. For C6H12O6Na: 203.0526, found 203.0524').slice(1), ['C6H12O6Na', '', '203.0526', '203.0524']);
  assert.deepEqual(read('HRMS Calc’d for [C6H12O6 + Na]\n+\n: 203.0526 m/z, found: 203.0524').slice(3), ['203.0526', '203.0524']);
  for (const t of ['HRMS calcd for 2a [C6H12O6Na]\n+\n203.0526, found 203.0524', 'HRMS (m/z) calcd for 2a-Cl [C6H12O6Na]+ 203.0526, found 203.0524',
    'HRMS calculated for Chemical Formula: C6H12O6Na, [M+Na]+ m/z 203.0526, found 203.0524'])
    assert.deepEqual(read(t).slice(0, 2).concat(read(t).slice(3)), ['ok', 'C6H12O6Na', '203.0526', '203.0524'], t);
  // the ion notation before the formula ("calc. for [M + Na]+, [C6H12O6Na]+, 203.0526"; "[M+Na] [C6H12O6Na]+" without
  // the ion's charge), an ion notation broken by a line break, and a formula in parentheses inside the bracket
  for (const t of ['HRMS m/z calc. for [M +\nNa]+\n, [C6H12O6Na]\n+\n, 203.0526; found 203.0524', 'HRMS m/z calcd for [M+Na] [C6H12O6Na]\n+\n 203.0526, found 203.0524',
    'HRMS m/z: Calcd for C6H12O6Na [M\n+ Na]+\n: 203.0526; found: 203.0524.'])
    assert.deepEqual(read(t), ['ok', 'C6H12O6Na', '[M+Na]+', '203.0526', '203.0524'], t);
  r = one('HRMS m/z calcd for [(C6H12O6\n) + Na]+: 203.0526; found: 203.0524.'); assert.deepEqual([r.status, r.stated, r.found], ['ok', '203.0526', '203.0524']);
  // long copies with runs of spaces (a layout copy of a PDF) are read in reasonable time (the formula-join rule was quadratic)
  for (const t of [('Word' + ' '.repeat(300) + '\n').repeat(300), ('Ab Cd Ef Gh Ij Kl '.repeat(40) + '\n').repeat(100), ('calcd for ' + ' '.repeat(200) + 'Ab\n').repeat(200), 'calcd for' + ' '.repeat(3000) + ': ' + ' '.repeat(3000) + '[ ' + ' '.repeat(3000) + 'x',
    ('calcd for C6' + '          H1'.repeat(30) + ' x\n').repeat(200)]) {
    const t0 = Date.now(); checkText(t); assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  }
  // the formula of M with a value near (not equal to) the ion from M: compared with that ion, not with the formula as the ion
  r = one('HRMS calcd for C6H12O6 [M+H]+ 181.0708, found 181.0705');
  assert.deepEqual([r.status, r.codes, r.recalculated.toFixed(4)], ['error', ['neutralFormulaMismatch'], '181.0707']);
  assert.deepEqual(one('HRMS calcd for C6H12O6 [M+H]+ 181.0707, found 181.0705').codes, ['neutralFormula']);
  // ...also when only the measured value is near that ion; far from it both, the formula is read as the ion
  assert.deepEqual(one('HRMS calcd for C6H12O6 [M+H]+ 181.0800, found 181.0705').codes, ['neutralFormulaMismatch']);
  assert.equal(one('HRMS calcd for C6H12O6 [M+H]+ 181.0800, found 181.0900').codes[0], 'mismatch');
  // a word after the ion notation is not read as the formula
  r = one('HRMS m/z calcd for [M+Na]+, Found 203.0524, 203.0526'); assert.notEqual(r.formula, 'Found');
  // a measured value directly followed by the next sentence's nucleus ("found 181.0705.1H NMR")
  assert.deepEqual(read('HRMS [M+H]+ calcd for C6H13O6 181.0707, found 181.0705.1H NMR (CDCl3)'), ['ok', 'C6H13O6', '[M+H]+', '181.0707', '181.0705']);
  assert.equal(one('HRMS [M+H]+ calcd for C6H13O6 181.0707, found 203.05261.2').found, null);
  // a measured value with one decimal is off only beyond its own rounding
  assert.equal(one('LRMS [M+H]+ calcd for C6H13O6 181.1, found 181.1').codes.includes('foundOff'), false);
  assert.equal(one('LRMS [M+H]+ calcd for C6H13O6 181.1, found 181.3').codes.includes('foundOff'), true);
  // ...but a value without a formula still is
  assert.deepEqual(checkText('ESI HRMS, m/z: [M] + calcd 181.0707, found 181.0705').map(x => [x.status, x.codes[0]]), [['unparsed', 'noFormula']]);
});

test('SI checker and batch: findings of the 1.0.0 reviews', () => {
  const one = (t, o) => { const r = checkText(t, o); assert.equal(r.length, 1, t); return r[0]; };
  // a neutral formula plus an added anion (Wiley style)
  for (const [t, v] of [['C6H12O6+Cl- 215.0328', 215.0328], ['C6H12O6+Cl− 215.0328', 215.0328], ['C6H12O6+HCOO- 225.0616', 225.0616]]) {
    const r = one(`HRMS (ESI) m/z: Calcd for ${t}; Found ${v}.`);
    assert.deepEqual([r.status, r.z], ['ok', -1], t);
  }
  // the ion of the measured value against the charge of the formula
  assert.ok(one('HRMS calcd for [C6H13O6]+ 181.0707; Found [M-H]- 181.0707.').codes.includes('foundIon'));
  // the ion notation on the next line belongs to the next record
  const two = checkText('[M+H]+ calcd for C6H13O6 181.0707\n[M-H]- calcd for C6H11O6 179.0550');
  assert.deepEqual(two.map(r => [r.status, r.z, r.codes[0]]), [['ok', 1, 'ok'], ['error', -1, 'electronSign']]);
  // an ion notation after the value on the same line stays with that record
  const trail = checkText('HRMS calcd for C6H13O6 181.0707 [M+H]+\nHRMS calcd for C6H11O6 179.0561 [M-H]-');
  assert.deepEqual(trail.map(r => [r.status, r.z]), [['ok', 1], ['ok', -1]]);
  // no charge, both signs off: the sign closer to the stated value
  let r = one('HRMS calcd for C6H11O6 179.0563; Found 179.0561.');
  assert.deepEqual([r.z, r.recalculated.toFixed(4)], [-1, '179.0561']);
  // a charge of 0 is not read
  r = one('HRMS calcd for [C6H13O6]0+ 181.0707; Found 181.0707.');
  assert.deepEqual([r.status, r.recalculated], ['unparsed', null]);
  // the formula of M: correct only within rounding; one last digit off is also reported as rounding
  assert.deepEqual(one('[M+Na]+ Calcd for C6H12O6 203.0526; Found 203.0526.').codes, ['neutralFormula']);
  assert.deepEqual(one('[M+Na]+ Calcd for C6H12O6 203.0527; Found 203.0526.').codes, ['neutralFormula', 'rounding']);
  // a measured value with too few decimals for the tolerance
  r = one('[M+H]+ Calcd for C6H13O6 181.0707; Found 181.1.');
  assert.deepEqual([r.status, r.codes], ['warn', ['ok', 'foundFewDigits']]);
  // many decimals: compared to 8 decimals (the precision of the masses), not with a margin as large as the last digit
  assert.equal(one('[M+H]+ Calcd for C6H13O6 181.070664558; Found 181.0707.').status, 'ok');
  assert.equal(one('[M+H]+ Calcd for C6H13O6 181.07066455; Found 181.0707.').codes[0], 'rounding');
  // a middle dot in a measured value is an error, not dropped (181·0707 is not 1810707)
  assert.throws(() => readFound('181·0707'));
  assert.equal(readFound('１８１．０７０７'), '181.0707');
  // batch: an empty formula cell (tabs) is not filled by the name; an empty ion cell is kept
  const rows = parseBatch('A\tC6H12O6\t[M+H]+\t181.0707\nB\t\t[M+H]+\t181.0707\nC6H12O6\t\t181.0707\t\t', '[M+H]+');
  assert.deepEqual(rows.map(b => [b.formula, b.error, b.found]), [['C6H12O6', null, '181.0707'], ['', 'formula', ''], ['C6H12O6', null, '181.0707']]);
  // a short whole number after a formula ending with an element symbol may be its last atom count
  assert.equal(parseBatch('C6H12O 6 [M+H]+', '[M+H]+')[0].error, 'split');
  assert.equal(parseBatch('C6H12O6 181 [M+H]+', '[M+H]+')[0].error, null);
  // full-width letters as in the calculator; acetate abbreviations as in the checker
  assert.equal(parseBatch('Ｃ６Ｈ１２Ｏ６ [M+H]+', '[M+H]+')[0].formula, 'C6H12O6');
  for (const k of ['[M+AcOH-H]-', '[M+HOAc-H]-', '[M+AcO]-']) assert.equal(ionKeyFrom(k), '[M+CH3COO]-', k);
});

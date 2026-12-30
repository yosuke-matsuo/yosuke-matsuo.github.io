// From the rows read to structures: what each line is, runs of atoms, names, units, charge, and the lines left over.
import { covalentRadius, BOHR } from './elements.js?v=20261230-4';
import { gaussianUnits } from './export.js?v=20261230-4';
import { elementOf, isNum, reEnergyWord, basisShell, hasDot, elementLike, isIndex, reDownloaded, hartrees, placesOf } from './tokens.js?v=20261230-4';
import { unitOf, unitOnly, reSeparator, reHeader, rePageJunk, rePageTail, reRunTitlePage, reRunTitle, reOtherTable, reCoordWord, reQuantityHead, reValueTable, reOtherWord, fromSymbolFont, nameOf, reGeneralHead, reXYZHeads, headWordsOnly, isResult, reReference, reEnergyHead, reColumnHead, chargeMultOf, reEnergyWordLead, isHeading, reContinued, isBreakText, reBasisSet, reGapFile, reCutSymbol } from './titles.js?v=20261230-4';
import { overlaps, pieceGraph, looksMolecule, surelyXyz, joinsOn, piecesJoin, columnsSeparate } from './pieces.js?v=20261230-4';

const reEsd = /^[+\-−]?\d*\.\d+\(\d{1,3}\)$/;

// Stage 3 of parseLines: what the lines of text are.
// The same as /^[^$*#%]*\S.*coordinates?\s*[([]/i.test(s): "coordinates (" or "coordinate [" after some text that begins
// before any of $ * # %, on the same line. Each place of the word is looked at once (the expression tries every division
// of a long line and takes seconds).
const reCoordinatesOpen = /coordinates?\s*[([]/gi;
function coordinatesAfterText(s) {
  const stop = s.search(/[$*#%]/), limit = stop < 0 ? s.length : stop + 1;
  let from = -1, text = -1;
  reCoordinatesOpen.lastIndex = 0;
  for (let m; (m = reCoordinatesOpen.exec(s)); reCoordinatesOpen.lastIndex = m.index + 1) {
    // (text: the first character that is not a space after the last line end before the word)
    const start = Math.max(...['\n', '\r', '\u2028', '\u2029'].map(c => s.lastIndexOf(c, m.index - 1))) + 1;
    if (start !== from) { from = start; const k = s.slice(start).search(/\S/); text = k < 0 ? Infinity : start + k; }
    if (text < m.index && text < limit) return true;
  }
  return false;
}
export function classifyText(ctx) {
  const { N, cleaned, tokens, rec } = ctx;
  // 3. lines of text: what they are
  // the number of parts of the row of an atom next to line i that starts with a whole number as line i does, or 0
  const numberedRow = (i, t, numeric, dotted) => {
    if (!(t.length >= 3 && t.length <= 8 && /^\d{1,4}$/.test(t[0]) && numeric >= 3 && dotted >= 2 && t.slice(1).every((x, k) => /\d/.test(x) || (k === 0 && elementOf(x))))) return 0;
    const k = [i - 1, i + 1].find(j => j >= 0 && j < N && rec[j].cls === 'atom' && /^\d{1,4}$/.test(tokens[j][0] || '') && Math.abs(tokens[j].length - t.length) <= 1 && !(t.every(isNum) && tokens[j].length === t.length));
    return k === undefined ? 0 : tokens[k].length;
  };
  for (let i = 0; i < N; i++) {
    const r = rec[i]; if (r.cls !== 'text') continue;
    const s = cleaned[i].text;
    // comments are not read for the unit: ORCA's after # on the * xyz line ("* xyz 0 1 # Bohrs previously") and
    // Gaussian's after ! on the charge and multiplicity line ("0 1 ! Bohrs previously")
    const forUnit = /^\*/.test(s) ? s.replace(/#.*/, '') : /^[+\-−]?\d{1,2}\s+\d{1,2}\s*!/.test(s) ? s.replace(/!.*/, '') : s;
    // the comment line of an XYZ block ("2 ⏎ # Cartesian coordinates (Bohr) ⏎ H 0 0 0") is a title, also when it starts
    // with # or !: its unit holds for that block only
    const prev = i > 0 && rec[i - 1].kind === 'count', next = i + 1 < N && (rec[i + 1].cls === 'atom' || rec[i + 1].cls === 'columnRow');
    if (prev && next) r.xyzTitle = true;
    r.unit = unitOf(r.xyzTitle && /^[#!]/.test(forUnit) ? forUnit.replace(/^[#!]+\s*/, '') : forUnit);
    // a unit alone on a line over values one to a line ("[AU] ⏎ -460.1324", "[AU] ⏎ -4.2E+2", the heading of a column of
    // energies) is not the unit of coordinates (a positive whole number below it is the count of an XYZ block)
    // (nor under a value of an energy, "E = -76.408953 ⏎ a.u.": the unit of the value carried to the next line)
    if (r.unit && unitOnly(s) && /^[(\[]?\s*(?:a\.?\s?u\.?|atomic\s+units?)\s*[)\]]?$/i.test(s)) { let k = i - 1; while (k >= 0 && !tokens[k].length) k--; if (k >= 0 && (/\d\.\d+\s*$/.test(cleaned[k].text) || reEnergyWord.test(cleaned[k].text))) r.unit = null; }
    if (r.unit && unitOnly(s)) { let k = i + 1; while (k < N && !tokens[k].length) k++; if (k < N && tokens[k].length === 1 && /^(?:[+\-−]?(?:\d*\.\d+|\d+\.?)[eEdD][+\-−]?\d+|[+\-−]?\d*\.\d+|[\-−]\d+)$/.test(tokens[k][0])) r.unit = null; }
    // a charge and multiplicity line may end with a comment ("0 3 ! triplet") and the charge may have a plus sign
    // ("+1 2", Gaussian input)
    let t = tokens[i];
    const bang = t.findIndex(x => x.startsWith('!') || x.startsWith('#'));
    if (bang === 2 && /^[+-]?\d{1,2}$/.test(t[0]) && /^\d{1,2}$/.test(t[1])) t = t.slice(0, 2);
    const isInt = x => /^[+-]?\d{1,4}$/.test(x);
    if (reSeparator.test(s)) r.kind = 'separator';
    else if (t.length === 1 && /^\d+$/.test(t[0])) { r.kind = 'count'; r.count = parseInt(t[0], 10); }
    // charge and multiplicity, also with empty cells of the other columns of a table ("0 1 - -")
    else if (t.length >= 2 && t.slice(2).every(x => /^[-–—]$/.test(x)) && isInt(t[0]) && /^\d+$/.test(t[1]) && Math.abs(parseInt(t[0], 10)) <= 9 && parseInt(t[1], 10) >= 1 && parseInt(t[1], 10) <= 12) { r.kind = 'chargeMult'; r.charge = parseInt(t[0], 10); r.mult = parseInt(t[1], 10); }
    // ONIOM: a charge and multiplicity for each layer and level ("0 1 -1 1 -1 1"); the first pair is the whole system
    else if ((t.length === 4 || t.length === 6) && t.every((x, k) => k % 2 ? /^\d+$/.test(x) && +x >= 1 && +x <= 12 : isInt(x) && Math.abs(+x) <= 9)) { r.kind = 'chargeMult'; r.charge = parseInt(t[0], 10); r.mult = parseInt(t[1], 10); r.oniom = true; }
    else if (reHeader.test(s)) r.kind = /center|number|atomic/i.test(s) || unitOnly(s) || !coordinatesAfterText(s) || reHeader.test(s.replace(/coordinates?\s*[([]/i, '')) ? 'header' : 'other';
    else if (rePageJunk.test(s) || rePageTail.test(s) || reRunTitlePage.test(s)) r.kind = 'page';
    else r.kind = 'other';
    let m = /^\*\s*xyz(?:file)?\s+([+-]?\d+)\s+(\d+)/i.exec(s) || /^[\s(]*charge\s*=\s*([+-]?\d+)\s+multiplicity\s*=\s*(\d+)/i.exec(s);
    if (m) { r.kind = 'chargeMult'; r.charge = parseInt(m[1], 10); r.mult = parseInt(m[2], 10); r.orca = /^\*/.test(s); }
    if (r.kind === 'count' && rePageJunk.test(s)) r.page = true;
    if (r.suspect || r.matrix || r.kind !== 'other' || basisShell(t)) continue;
    // lines that look like coordinates but are not readable; those that start with an element (r.bad) do not end
    // the structure around them
    const e0 = elementOf(t[0]), numeric = t.filter(isNum).length, dotted = t.filter(hasDot).length;
    // coordinates with standard uncertainties ("C4 0.61695(16) -0.03128(11) 0.89438(9)"): fractional coordinates of a
    // crystal structure, which need the cell
    if (e0 && !isNum(t[0]) && t.length >= 4 && t.slice(1, 4).every(x => reEsd.test(x))) r.suspect = 'esd';
    else if (e0 && !isNum(t[0]) && t.length >= 2 && t.length <= 8 && numeric === t.length - 1) { r.suspect = numeric < 3 ? 'tooFew' : 'unclear'; r.bad = true; }
    else if (e0 && !isNum(t[0]) && t.length >= 3 && t.length <= 6 && numeric >= 2 && t.slice(1).every(x => /\d/.test(x))) { r.suspect = 'badNumber'; r.bad = true; }
    // an element with something attached ("Na+", "13C") or a line with more after the coordinates ("C 0 0 0 text")
    else if (((e0 && !isNum(t[0])) || elementLike(t[0])) && t.length >= 4 && t.slice(1, 4).every(isNum)) { r.suspect = 'unclear'; r.bad = true; }
    // a symbol joined to the first coordinate that cleanLine could not split ("C2.519495 1.791979 -1.000084")
    else if (/^[A-Z][a-z]?[+-]?\d*\.\d+$/.test(t[0]) && elementOf(/^[A-Z][a-z]?/.exec(t[0])[0]) && t.length >= 3 && t.length <= 4 && t.slice(1).every(isNum)) { r.suspect = 'unclear'; r.bad = true; }
    // a damaged row of a table whose rows start with a number (a serial or an atomic number: "3 H -1.086520 0.975586", "3 1 0
    // -1.086520 0.975586 0.0000O0", "1 -1.086520 0.975586 0,000000"), right next to a row of that form
    else if (numberedRow(i, t, numeric, dotted)) { r.suspect = t.length < numberedRow(i, t, numeric, dotted) ? 'tooFew' : 'badNumber'; r.bad = true; }
    else if (t.length <= 6 && t.every(isNum) && dotted >= 3) r.near = 'noElement';
    else if (t.length >= 4 && t.length <= 6 && /^[A-Za-z]{1,3}\d*$/.test(t[0]) && !e0 && t.slice(1).every(isNum) && dotted >= 3) r.near = 'unknownElement';
    // other lines that start with a symbol (or a number and a symbol) and hold three decimals ("H = -0.94 0.00 -0.54",
    // "H (-0.94 0.00 -0.54)"): reported as not read
    else if (((e0 && !isNum(t[0])) || (t.length > 1 && isIndex(t[0]) && elementOf(t[1]) && !isNum(t[1]))) && t.length <= 8 && t.filter(x => /^[(\[]?[+-]?\d*\.\d+[)\]]?$/.test(x)).length >= 3) { r.suspect = 'unclear'; r.bad = true; }
  }
}

// After stage 3 of parseLines: rows of hydrogen atoms without uncertainties (riding atoms, "H4 0.5435 -0.0892 0.9312")
// between rows with uncertainties belong to the same table of fractional coordinates, and are not read either. Up to
// four rows in a row, next to a row with uncertainties above or below.
export function dropCrystalRows(ctx) {
  const { N, rec } = ctx;
  const esd = k => k >= 0 && k < N && rec[k].cls === 'text' && rec[k].suspect === 'esd';
  for (let i = 0; i < N; i++) {
    if (rec[i].cls !== 'atom') continue;
    let j = i; while (j + 1 < N && rec[j + 1].cls === 'atom') j++;
    if (j - i < 4 && (esd(i - 1) || esd(j + 1))) for (let k = i; k <= j; k++) rec[k] = { cls: 'text', kind: 'other', suspect: 'esd' };
    i = j;
  }
}

// After stage 3 of parseLines: running heads and feet of the pages.
export function markPageHeads(ctx) {
  const { rawLines, N, cleaned, rec } = ctx;
  // a running head or foot of the pages ("Supporting Information", a journal name): the same text line two or more times,
  // each next to a page number (within two lines). Between atoms it is skipped as a page number is.
  {
    const isPage = k => k >= 0 && k < N && rec[k].cls === 'text' && (rec[k].kind === 'page' || (rec[k].kind === 'count' && rec[k].page));
    const seen = new Map();
    for (let i = 0; i < N; i++) if (rec[i].cls === 'text' && rec[i].kind === 'other' && !rec[i].bad && !rec[i].suspect) {
      const key = cleaned[i].text.replace(/\s+/g, ' ').trim().toLowerCase();
      if (key.length < 3 || /\d\.\d/.test(key)) continue;
      if (!seen.has(key)) seen.set(key, []); seen.get(key).push(i);
    }
    // a line with "Supporting Information" among other words ("Supporting Information Organic & Biomolecular Chemistry"),
    // three times or more, each time between two rows of atoms at least once: the head of the pages, printed without a number
    const atomAt = k => k >= 0 && k < N && ['atom', 'columnRow', 'cont'].includes(rec[k].cls);
    for (const [key, list] of seen) if (list.length >= 3 && /\b(?:supporting|supplementary)\s+(?:information|materials?)\b/.test(key) && key.split(' ').length <= 12 && list.filter(i => atomAt(i - 1) && atomAt(i + 1)).length >= 2) for (const i of list) rec[i].pageHead = rec[i].stamp = true;
    // the first and the last line that is not empty (the top of the first page and the foot of the last)
    let firstText = 0, lastText = N - 1;
    while (firstText < N && rec[firstText].cls === 'blank') firstText++;
    while (lastText >= 0 && rec[lastText].cls === 'blank') lastText--;
    for (const lines of seen.values()) {
      if (lines.length < 2) continue;
      // next to a page number, at the top of a page (the first text line, or after a form feed), or at the foot of the
      // last page (the last text line, or before a form feed)
      const nearPage = lines.filter(i => [-2, -1, 1, 2].some(d => isPage(i + d)));
      if (!nearPage.length) continue;
      const top = i => /\f/.test(rawLines[i]) || i <= firstText;
      const foot = i => (i + 1 < N && /\f/.test(rawLines[i + 1])) || i >= lastText;
      // (a line repeated five times or more: at least four in five of them, as a page number torn in a copy, "S ⏎ 4", is
      // not read as one)
      const atEdge = lines.filter(i => nearPage.includes(i) || top(i) || foot(i)).length;
      if (nearPage.length >= 1 && (atEdge === lines.length || (lines.length >= 5 && atEdge >= 0.8 * lines.length))) for (const i of lines) rec[i].pageHead = true;
    }
    for (let i = 0; i < N; i++) if (rec[i].cls === 'text' && rec[i].kind === 'other' && reDownloaded.test(cleaned[i].text)) rec[i].pageHead = rec[i].stamp = true;
    for (let i = 0; i < N; i++) if (rec[i].cls === 'text' && rec[i].kind === 'other' && reRunTitle.test(cleaned[i].text)) rec[i].pageHead = true;
  }
}

// After stage 3 of parseLines: the unit of a Gaussian route section.
export function markRouteUnits(ctx) {
  const { N, cleaned, rec } = ctx;
  // a Gaussian route section runs from the # line to the first empty line: Units=AU on a continuation line
  // (" Units=AU") is the unit of the input that follows, so it is given to the # line
  // lines of an ORCA input: # starts a comment there ("! HF Angs ⏎ # Units=AU ⏎ * xyz 0 1"), not a Gaussian route
  const orcaComment = i => {
    for (let k = i + 1; k < N && k <= i + 12; k++) {
      const t = cleaned[k].text;
      if (/^\*\s*(?:xyz|int|gzmt|xyzfile|pdbfile)\b/i.test(t)) return true;
      if (rec[k].cls === 'atom' || rec[k].kind === 'count' || rec[k].kind === 'chargeMult' || /^-+\s*link1\s*-+$/i.test(t)) return false;
    }
    for (let k = i - 1; k >= 0 && k >= i - 40; k--) { const t = cleaned[k].text; if (/^end$/i.test(t) || rec[k].cls === 'atom') break; if (/^%coords\b/i.test(t)) return true; }
    return false;
  };
  for (let i = 0; i < N; i++) {
    if (rec[i].cls !== 'text' || !/^#/.test(cleaned[i].text) || rec[i].xyzTitle) continue;
    if (orcaComment(i)) { delete rec[i].unit; continue; }
    rec[i].route = true;
    // a comment (! to the end of the line) is not read; when the empty line after the route is missing (a copy from a
    // PDF), the lines are taken up to the title before the charge and multiplicity
    const parts = [cleaned[i].text.replace(/!.*/, '')];
    let k = i + 1;
    for (; k < N && rec[k].cls === 'text' && rec[k].kind !== 'chargeMult' && k - i <= 20; k++) parts.push(cleaned[k].text.replace(/!.*/, ''));
    if (k < N && rec[k].kind === 'chargeMult' && parts.length > 1) parts.pop();
    const u = gaussianUnits(parts.join(' ')); if (u) rec[i].unit = u;
    // (a continuation line "Units=AU" is part of the route, not a heading for the inputs after it)
    if (u) for (let c = i + 1; c < i + parts.length; c++) if (!/^!/.test(cleaned[c].text)) delete rec[c].unit;
    i = k - 1;
  }
}

// Before stage 4 of parseLines: whether every atom line is followed by an empty line.
export function isDoubleSpaced(ctx) {
  const { N, rec } = ctx;
  // double-spaced lists: every atom line (with the lines it was joined with) is followed by an empty line
  let spaced = 0, dense = 0;
  for (let i = 0; i + 1 < N; i++) if (rec[i].cls === 'atom') {
    let e = i + 1; while (e < N && (rec[e].cls === 'cont' || (rec[e].cls === 'blank' && e + 1 < N && rec[e + 1].cls === 'cont'))) e++;
    if (e >= N) continue;
    if (rec[e].cls === 'atom') dense++; else if (rec[e].cls === 'blank' && e + 1 < N && rec[e + 1].cls === 'atom') spaced++;
  }
  return spaced >= 3 && dense === 0;
}

// Before stage 4 of parseLines: structures right after each other with no name between them, whose atoms are numbered from 1 again
// ("H1 Ir2 P3 ... C77 H1 Ir2 ..."). Only when every part is numbered 1, 2, 3, ... without a gap over at least two elements
// (not C1 to C9 and then H1 to H9), and each part lies on top of the one before it, as two molecules cannot.
function splitRestarts(ctx) {
  const { N, rec } = ctx, isAtom = k => k < N && rec[k].cls === 'atom';
  const mark = parts => parts.forEach((p, q) => { if (q) rec[p[0]].headed = true; rec[p[0]].copy = q + 1; });
  for (let i = 0; i < N; i++) {
    if (!isAtom(i)) continue;
    // (over page numbers and running heads)
    const pass = k => rec[k].cls === 'blank' || (rec[k].cls === 'text' && (rec[k].kind === 'page' || (rec[k].kind === 'count' && rec[k].page) || rec[k].pageHead || rec[k].stamp));
    let j = i; for (;;) { while (isAtom(j)) j++; let k = j, n = 0; while (k < N && n < 5 && pass(k)) { k++; n++; } if (n && isAtom(k)) j = k; else break; }
    const parts = [];
    let ok = j - i >= 12;
    for (let k = i; ok && k < j; k++) {
      if (!isAtom(k)) continue;
      const m = /^[A-Za-z]{1,2}(\d+)$/.exec(rec[k].el?.label || ''), n = m ? +m[1] : 0;
      if (n === 1) parts.push([]);
      if (!n || !parts.length || n !== parts[parts.length - 1].length + 1) { ok = false; break; }
      parts[parts.length - 1].push(k);
    }
    if (ok && parts.length > 1 && parts.every(p => p.length >= 6 && new Set(p.map(k => rec[k].el.z)).size > 1)
      && parts.every((p, q) => !q || overlaps(parts[q - 1].map(k => rec[k]), p.map(k => rec[k])))) mark(parts);
    else { const all = []; for (let k = i; k < j; k++) if (isAtom(k)) all.push(k); mark(repeats(ctx, all)); }
    i = j;
  }
}

// The parts of rows that hold the same atoms two times or more, starting with the same element (a reactant, a transition
// state and a product with only page numbers between them), when some parts lie on top of each other and no part has atoms
// on top of each other; else none. Of several numbers of parts, the one with the fewest pieces in all is taken, then the fewest parts
// (so a dimer stays whole). Only over a page number (two columns of one page are cut in regroupColumnCopies). Not when each part has its own
// number above it (of atoms, or of the compound), nor under two names ("IM3 IM4"), which are the names of two columns.
function repeats(ctx, all) {
  const { rec, cleaned } = ctx, n = all.length, z = all.map(k => rec[k].el?.z);
  if (n < 20 || n > 3000 || z.some(x => !x) || all.every((k, q) => !q || k === all[q - 1] + 1)) return [];
  let above = all[0] - 1; while (above >= 0 && rec[above].cls === 'blank') above--;
  if (above >= 0 && rec[above].cls === 'text' && /^[A-Za-z]{0,5}-?\d+[a-z]?['′″]*\s+[A-Za-z]{0,5}-?\d+[a-z]?['′″]*$/.test(cleaned[above].text.trim())) return [];
  let best = null;
  for (let c = 2; c <= 12 && n / c >= 10; c++) {
    const m = n / c;
    const same = q => z.slice(q * m, q * m + m).sort((x, y) => x - y).join();
    if (!Number.isInteger(m) || new Set(z.slice(0, m)).size < 2 || Array.from({ length: c }).some((_, q) => z[q * m] !== z[0] || same(q) !== same(0))) continue;
    const parts = Array.from({ length: c }, (_, q) => all.slice(q * m, q * m + m)), atoms = parts.map(p => p.map(k => rec[k]));
    const numbers = parts.map(p => { let k = p[0] - 1; while (k >= 0 && rec[k].cls === 'blank') k--; return k >= 0 && rec[k].kind === 'count' ? rec[k].count : null; });
    if (numbers.includes(m) || !numbers.includes(null)) return [];
    if (atoms.some(p => p.some((a, k) => k && overlaps(p.slice(0, k), [a])))) continue;
    if (!atoms.some((p, q) => atoms.slice(0, q).some(o => overlaps(o, p)))) continue;
    // (rows of a table that was read wrongly are mostly single atoms: no molecules)
    const counts = atoms.map(p => { const g = pieceGraph(1); g.add(p); return g.count; }), pieces = counts.reduce((x, y) => x + y, 0);
    if (counts.some(x => x > Math.max(3, m / 10))) continue;
    if (!best || pieces < best.pieces) best = { pieces, parts };
  }
  return best ? best.parts : [];
}

// Stage 4 of parseLines: runs of atom lines.
export function atomRuns(ctx, doubleSpaced) {
  const { N, cleaned, tokens, rec } = ctx;
  // 4. runs of atom lines
  splitRestarts(ctx);
  const runs = [];
  for (let i = 0; i < N; i++) {
    const isAtom = k => rec[k].cls === 'atom' || rec[k].cls === 'columnRow';
    if (!isAtom(i)) continue;
    let j = i, last = i;
    // a row that starts with its heading ("Standard orientation: 8 0 x y z ...") starts a run
    while (j < N && !(j > i && rec[j].headed) && (isAtom(j) || rec[j].cls === 'cont' || (doubleSpaced && rec[j].cls === 'blank' && j + 1 < N && (isAtom(j + 1) || rec[j + 1].cls === 'cont')))) { if (isAtom(j)) last = j; j++; }
    const atoms = [];
    for (let k = i; k < j; k++) { if (rec[k].cls === 'atom') atoms.push({ ...rec[k], line: k + 1 }); else if (rec[k].cls === 'columnRow') for (const a of rec[k].atoms) atoms.push({ ...a, line: k + 1 }); }
    // a table under a short heading of forces or gradients (Gaussian: "Forces (Hartrees/Bohr)") is not a structure
    let other = false;
    // (the comment line of an XYZ block is a title, not a heading of a table)
    const xyzComment = i >= 2 && rec[i - 2].kind === 'count' && (rec[i - 1].cls === 'text' || rec[i - 1].cls === 'blank');
    const xyzCount = xyzComment && rec[i - 2].count === atoms.length;
    // the rows after a page break (page numbers, running heads) are taken with these rows when they are checked to be a
    // molecule: the first rows of a table in the order of the elements ("O ⏎ O ⏎ S12 ⏎ C ⏎ C ...") are bonded to none
    const afterPage = () => {
      let k = j, lines = 0;
      for (; k < N && lines <= 6; k++, lines++) { const q = rec[k]; if (!(q.cls === 'blank' || (q.cls === 'text' && (q.kind === 'page' || (q.kind === 'count' && q.page) || q.pageHead || q.stamp)))) break; }
      if (k === j || !rec.slice(j, k).some(q => q.cls === 'text')) return [];
      const more = [];
      for (; k < N && (isAtom(k) || rec[k].cls === 'cont'); k++) { if (rec[k].cls === 'atom') more.push(rec[k]); else if (rec[k].cls === 'columnRow') more.push(...rec[k].atoms); }
      return more;
    };
    // (also over one or two empty lines; not past the charge and multiplicity of an input)
    for (let k = i - 1, seen = 0, blanks = 0, valueSeen = false; k >= 0 && seen < 4 && (rec[k].cls === 'text' || (rec[k].cls === 'blank' && ++blanks <= 2)); k--) {
      if (rec[k].cls === 'blank' || rec[k].kind === 'separator') continue;
      // (a line of one value below the heading: "Energy (Hartree) ⏎ -79.823456")
      const value = valueSeen; if (tokens[k].length === 1 && /^[+\-−]?(?:\d+\.\d*|\.\d+)(?:[eEdD][+\-−]?\d+)?$/.test(tokens[k][0])) valueSeen = true;
      // nor past the number of atoms of an XYZ block (a count that matches the rows)
      if (rec[k].kind === 'chargeMult' || (rec[k].kind === 'count' && rec[k].count === atoms.length)) break;
      seen++;
      const h = cleaned[k].text;
      const short = tokens[k].length <= 8 && !/[.\u3002]$/.test(h);
      // (rows that make a molecule are read under it too: "Optimized geometry; max gradient 0.00003 Hartree/Bohr", the
      // comment line of an XYZ block; rows of forces or displacements are small and do not)
      if (short && reOtherTable.test(h)) { if (!xyzCount && !looksMolecule([...atoms, ...afterPage()])) other = true; break; }
      // a heading of coordinates ends the search: a title of NMR above it is not the heading of these rows
      if (reCoordWord.test(h)) break;
      if (/^[#!%]/.test(h)) continue;
      // (a heading that names a quantity of each atom, "NMR chemical shifts (ppm)", "Table S2. Relative energies
      // (kcal mol-1)", is the heading of a table of values; rows under it are reported as not read, also when they happen to
      // look like a molecule. A title with NMR, NBO, force, gradient or displacement in it, "Conformer 1 for NMR
      // calculation", is the name of a structure when the rows make a molecule. A sentence of a footnote that mentions
      // gradients is neither. An XYZ block whose count matches its rows is read as it is. A heading with a line of its value
      // between it and the rows, "Energy (Hartree)" over "-79.82", is not the heading of the rows.)
      const plain = h.replace(/^table\s+s?\d+[a-z]?[.:]?\s*/i, '').replace(/[.\u3002]\s*$/, '');
      const sentence = /^(?:[a-z]\)|\[[a-z]\]|[*†‡§])\s/.test(h) || (/[.\u3002]$/.test(h) && tokens[k].length >= 5);
      const quantity = !value && reQuantityHead.test(plain), titled = !quantity && (reValueTable.test(h) || reOtherWord.test(h)) && !sentence && plain.split(/\s+/).length <= 12;
      if (quantity || titled) { if (!xyzCount && !surelyXyz([...atoms, ...afterPage()]) && (quantity || !looksMolecule([...atoms, ...afterPage()]))) other = 'valueTable'; break; }
    }
    if (other) { for (let k = i; k < j; k++) rec[k] = { cls: 'text', kind: 'other', ...(other === 'valueTable' && rec[k].cls !== 'cont' ? { suspect: 'valueTable' } : {}) }; i = j - 1; continue; }
    runs.push({ from: i, to: j - 1, lastAtom: last, atoms });
    i = j - 1;
  }
  return runs;
}

// Rows that cannot be in Bohr: read in Bohr, nearly every atom is far closer to another one than any bond (C-H 0.58 Å), and
// read in Å the distances are those of bonds.
export function onlyAngstrom(rows) {
  const list = rows.filter(a => !a.el.dummy && a.coords.every(v => Number.isFinite(+v))).map(a => [...a.coords.map(Number), covalentRadius(a.el.z)]);
  if (list.length < 2) return false;
  const some = list.slice(0, 200); let bonds = 0;
  for (const p of some) {
    let near = Infinity;
    for (const q of list) if (q !== p) near = Math.min(near, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / (p[3] + q[3]));
    if (near * BOHR < 0.62 && near > 0.7) bonds++;
  }
  return bonds >= 0.8 * some.length;
}

// Stage 5 of parseLines: structures from the runs of atom lines.
export function buildStructures(ctx, runs) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, notices } = ctx;
  // 5. structures: one or more runs. A run continues the structure before it when the declared number of atoms
  //    is completed exactly, when the serial numbers continue, or when only page numbers lie between.
  const gapOf = (a, b) => { const g = []; for (let k = a + 1; k < b; k++) if (rec[k].cls !== 'blank') g.push(k); return g; };
  const structures = [];
  // the lines with a number only: whether the one before line k is one less and the one after it one more
  const lone = []; for (let k = 0; k < N; k++) if (rec[k].kind === 'count' && rec[k].page) lone.push(k);
  const pageOrder = k => { const i = lone.indexOf(k); return i > 0 && i + 1 < lone.length && rec[lone[i - 1]].count === rec[k].count - 1 && rec[lone[i + 1]].count === rec[k].count + 1; };
  // (pages numbered "S20": a number alone is then no page number)
  const sPage = k => rec[k].cls === 'text' && /^S-?\d{1,4}$/i.test(cleaned[k].text.trim());
  let sPages = 0; for (let k = 0; k < N; k++) if (sPage(k)) sPages++;
  // whether a number above run r is that of its rows, those over page breaks included ('count'), or below it ('label')
  const numberOf = (r, count) => { for (let e = r, n = runs[r].atoms.length; ; n += runs[++e].atoms.length) { if (count === n) return 'count'; if (e + 1 >= runs.length || !gapOf(runs[e].to, runs[e + 1].from).every(k => rec[k].kind === 'page' || rec[k].pageHead)) return count < n ? 'label' : 'more'; } };
  // (in XYZ blocks most numbers in the two lines above the rows are those of the rows: one that is not is an error to report)
  let counts = 0, labels = 0;
  if (sPages >= 3) runs.forEach((x, i) => { const k = [x.from - 1, x.from - 2].find(j => j > (i ? runs[i - 1].to : -1) && rec[j].kind === 'count'); if (k !== undefined) numberOf(i, rec[k].count) === 'label' ? labels++ : counts++; });
  const numbered = sPages >= 3 && (!counts || counts < labels);
  // A unit on a heading ("Cartesian coordinates (Bohr)", "All coordinates are in Bohr.") holds for the structures that
  // follow it. A unit in the title of one structure ("Water (Bohr)", the comment line of an XYZ block) holds for that
  // structure only.
  let unitNow = null, unitAt = -1, localUnit = null, localAt = -1, unitLine = -1, r = 0, prevEnd = -1, copyName = '';
  const scanUnits = upTo => {
    for (let k = unitLine + 1; k < upTo; k++) {
      // a new Gaussian job: a unit of the job before (its route or title) does not hold for it
      if (/^-+\s*link1\s*-+$/i.test(cleaned[k].text) || (rec[k].route && !rec[k].unit)) { localUnit = null; continue; }
      if (!(rec[k].cls === 'text' && rec[k].unit)) continue;
      const text = cleaned[k].text;
      // (the comment line of an XYZ block: for that block only)
      if (rec[k].xyzTitle) { localUnit = rec[k].unit; localAt = k; continue; }
      // ("AU" or "a.u." alone on a line is the unit only right above the atoms, as the comment line of an XYZ block: far
      // from them it is more likely a column heading of a table of energies, "G (gas) ⏎ [a.u.]")
      if (/^[(\[]?\s*(?:a\.?\s?u\.?|A\.?\s?U\.?)\s*[)\]]?$/.test(text) && gapOf(k, upTo).length > 2) continue;
      // (the unit of an input, on its route or keyword line or in its %coords block, holds for that input only: a second
      // job after --Link1-- is read in its own unit)
      if ((!reCoordWord.test(text) && !unitOnly(text)) || /^[#!]|^units\s/i.test(text)) { localUnit = rec[k].unit; localAt = k; }
      else { unitNow = rec[k].unit; unitAt = k; localUnit = null; }
    }
    unitLine = Math.max(unitLine, upTo - 1);
  };
  const unitCur = () => localUnit ?? unitNow, unitCurAt = () => localUnit ? localAt : unitAt;
  // two units for the coordinates: the coordinates are taken as they are, and the structure is marked so that it is not
  // saved until a unit is chosen
  // (atomic units stated for the energies or for another table, "(a.u.)" or "(au)" above the coordinates of a whole document:
  // not the unit of rows that cannot be in Bohr. The unit in an input or a fixed format is kept)
  let notBohr = false;
  const checkBohr = list => { notBohr = unitCur() === 'bohr' && !list.some(a => a.bohr) && !/^[#!$]|^units\s|^nr\s+atom\s+charge\s/i.test(cleaned[unitCurAt()].text) && onlyAngstrom(list); };
  const unitRead = () => unitCur() === 'conflict' || notBohr ? null : unitCur();
  const unitScale = u => u === 'bohr' ? BOHR : u === 'nm' ? 10 : u === 'pm' ? 0.01 : 1;
  // A name whose first part is on the lines above, as sub- and superscripts are copied on lines of their own: a bracket closed that
  // was opened above ("S0-Min [1 ⏎ --K2CO3(H+ ⏎ )] (DFT)"), or words that go on from the line above ("[1-CO2H] ⏎ 0 C-OH Bond
  // Breakage with TFE as ⏎ proton donor", "Figure S58: ... with selected bond ⏎ angles").
  const wholeName = (name, k, stop) => {
    const text = i => rawLines[i].trim();
    // the depth of the brackets still open at the end and the number closed without being opened
    const open = s => { let d = 0, low = 0; for (const c of s) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) low = Math.min(low, --d); } return low; };
    const usable = i => i > stop && rec[i].cls === 'text' && !rec[i].pageHead && !rec[i].stamp && rec[i].kind !== 'page' && text(i).length <= 200 && !/\d\.\d{4,}/.test(text(i));
    const take = (s, from, to) => { for (let i = to; i < from; i++) rec[i].usedAsName = true; return fromSymbolFont(s).slice(0, 120); };
    if (open(name) < 0) {
      let s = name, i = k;
      while (open(s) < 0 && usable(i - 1) && k - i < 5) { i--; s = `${text(i)}${/[.,;:]$/.test(text(i)) ? ' ' : ''}${s}`; }
      if (open(s) < 0) return name;
      s = s.replace(/\s+([)\]])/g, '$1');
      // (the letter of the compound of a heading above, "8.6 Structures of 1 ⏎ --2 ⏎ a S0-Min (1 ⏎ --2 ⏎ a)")
      if (usable(i - 1) && /\d$/.test(text(i - 1))) s = s.replace(/^[a-z]\s+(?=[A-Z])/, '');
      // (a heading run into the name with no space, "... for Frequency calculationsS0-Min [1 ⏎ ...")
      return take(s.replace(/^.*\s[A-Za-z]*[a-z]{5,}(?=(?:S\d|T\d|TS|IM|INT|MECP|CI)[-\d(])/, ''), k, i);
    }
    // the configuration of a complex under its formula ("Ac(L)+ ⏎ Δ(δδδ)(δδδ)"), and the solvent under a formula whose charge is on
    // a line of its own ("Compound I3 ⏎ - ⏎ in dichloromethane solution")
    if (/^[ΔΛδλ() ]*[ΔΛδλ][ΔΛδλ() ]*$/.test(name) && k - 1 > stop && rec[k - 1].cls === 'text' && rec[k - 1].kind === 'other' && !rec[k - 1].stamp && /^\S*[A-Z]\S*$/.test(text(k - 1)) && text(k - 1).length <= 40) return take(`${text(k - 1)} ${name}`, k, k - 1);
    if (/^in\s\S/.test(name) && k - 2 > stop && /^\d?[+\-−–]$/.test(text(k - 1)) && usable(k - 2) && rec[k - 2].kind === 'other' && /[A-Z]/.test(text(k - 2))) return take(`${text(k - 2)}${text(k - 1).replace(/[−–]/, '-')} ${name}`, k, k - 2);
    if (!usable(k - 1) || rec[k - 1].kind !== 'other') return name;
    // a note or a number in parentheses under the name ("[2]2– ⏎ (including NICS dummy atoms)", "... indol-11-one ⏎ (2)")
    if (/^\([^()]+\)$/.test(name) && text(k - 1).length <= 80 && !/[.,;:]$/.test(text(k - 1)) && nameOf(text(k - 1)) && !reGeneralHead.test(text(k - 1)) && !reXYZHeads.test(text(k - 1)) && !headWordsOnly(text(k - 1)) && !reRunTitle.test(text(k - 1))) return take(`${text(k - 1)} ${name}`, k, k - 1);
    // the end of a caption ("Table S7. Cartesian coordinates of 3 in ⏎ the S1 state (TD-DFT).", also over three lines)
    const goesOn = s => /^(?:the|of|in|at|with|for|and|from|by|on|using|level|theory|geometry|calculated|optimi[sz]ed|obtained)\b(?!\s*[-–=:(])/.test(s) || /^\d{1,3}\+{0,2}G\S*\s+(?:level|basis)\b/.test(s);
    if (goesOn(name)) {
      let s = name, i = k;
      while (goesOn(s) && k - i < 3 && usable(i - 1) && rec[i - 1].kind === 'other' && !/[.;:]$/.test(text(i - 1))) { i--; s = `${text(i)}${/^\d/.test(s) && /-$/.test(text(i)) ? '' : ' '}${s}`; }
      if (i < k && /^(?:S?\d+(?:\.\d+)*[.)]?\s+)?(?:table|figure|fig\.|scheme|chart|cartesian|coordinates|xyz|(?:fully\s+)?optimi[sz]ed|geometr|structure|calculated|computed)\b/i.test(s)) return take(s, k, i);
    }
    const above = text(k - 1), words = /^[a-z]+(?: [a-z]+){0,3}$/.test(name);
    if (!words || !(/\s(?:as|with|of|for|the|and|in|at|by|from|to|an?)$/.test(above) || (/^(?:figure|fig\.|table|scheme)\s/i.test(above) && !/[.:;]$/.test(above)))) return name;
    const joined = `${above} ${name}`, head = usable(k - 2) && rec[k - 2].kind === 'other' && /^\[[^\s[\]]+\]$/.test(text(k - 2)) && /^(?:0|\d?[+\-−])\s/.test(above);
    return head ? take(`${text(k - 2)}${joined.replace(/^0\s/, ' ')}`.replace(/\s+/g, ' '), k, k - 2) : take(joined, k, k - 1);
  };
  while (r < runs.length) {
    let first = runs[r], start = first.from;
    // lines before the run: number of atoms, charge and multiplicity, name
    let declared = null, charge = null, mult = null, name = '', countLine = -1, orca = false;
    for (let k = start - 1, seen = 0; k > prevEnd && seen < 3; k--, seen++) { if (rec[k].kind === 'count' && rec[k].count >= 1) { declared = rec[k].count; countLine = k; break; } }
    // the comment line of an XYZ block can look like an atom line: right after the count line, with one atom more
    // than the count, it is the comment line
    // (not when it is bonded to the rows below it and lies on top of none: the number is then of a compound or of a page;
    // in an opened .xyz file it always is the comment line)
    if (declared !== null && countLine === start - 1 && rec[start].cls === 'atom' && first.atoms.length === declared + 1
      && !(!options.xyzFile && joinsOn(first.atoms.slice(1), [first.atoms[0]]) && !overlaps(first.atoms.slice(1), [first.atoms[0]]))) {
      rec[start] = { cls: 'text', kind: 'xyzComment' };
      first = runs[r] = { ...first, from: start + 1, atoms: first.atoms.slice(1) };
      start = first.from;
    }
    let chargeLine = false;
    for (let k = start - 1, seen = 0; k > prevEnd && seen < 12; k--) { if (rec[k].cls === 'blank') continue; seen++; if (rec[k].kind === 'chargeMult') { charge = rec[k].charge; mult = rec[k].mult; orca = !!rec[k].orca; chargeLine = true; break; } }
    // the atoms of an ORCA %coords block ("%coords ⏎ CTyp xyz ⏎ ... ⏎ coords", also over empty lines): its ghost atoms (H:)
    // are left out too
    { let k = start - 1; while (k > prevEnd && rec[k].cls === 'blank') k--; if (k >= 0 && /^coords$/i.test(cleaned[k].text.trim())) orca = true; }
    let numbers = false; // over a column of the numbers of the atoms
    // a number alone between two rules of dashes ("----- ⏎ 2 ⏎ -----") is the name, also under a heading of all structures
    const ruled = k => k > prevEnd + 1 && k + 1 < start && rec[k].kind === 'count' && rec[k].count !== first.atoms.length && [k - 1, k + 1].every(j => /^[-=_]{8,}$/.test(cleaned[j].text.trim()));
    // the number of the structure before the symbol of its first row only ("2 C 2.798 -0.271 -1.311 ⏎ C 2.549 ...")
    // under the heading of such a table or the result lines of the structure before
    const underResult = () => { let k = start - 1; while (k > prevEnd && (rec[k].cls === 'blank' || rec[k].kind === 'page' || rec[k].pageHead)) k--; return k > prevEnd && isResult(rawLines[k]); };
    const rowNumber = first.atoms.length >= 2 && first.atoms[0].serial > 0 && !first.atoms[0].bohr && !first.atoms[0].extraColumns && /^\s*\d+\s+[A-Z]/.test(rawLines[start]) && underResult() && first.atoms.slice(1).every(a => a.serial === undefined && !a.extraColumns) ? String(first.atoms[0].serial) : '';
    // a number alone right under the rows of the structure before (or a page number and a running head), with only the energies or
    // the headings of the columns under it, is the name ("H x y z ⏎ 2 ⏎ SCF energy: -3141.27 ⏎ P x y z"), in a text whose pages
    // are numbered "S20" (a number not below that of the rows is their number, also when some of them are on the next page or
    // could not be read)
    if (numbered) {
      const result = j => rec[j].cls === 'blank' || (rec[j].cls === 'text' && (rec[j].kind === 'header' || reXYZHeads.test(cleaned[j].text.trim()) || (reEnergyWord.test(cleaned[j].text) && nameOf(rawLines[j]) === '')));
      let k = start - 1; while (k > prevEnd && k > start - 16 && result(k)) k--;
      if (k > prevEnd && k < start - 1 && rec[k].kind === 'count' && rec[k].count > 0 && numberOf(r, rec[k].count) === 'label' && gapOf(k, start).length) {
        const over = j => rec[j].cls === 'blank' || rec[j].kind === 'page' || rec[j].pageHead || isResult(rawLines[j]);
        let j = k - 1; while (j > prevEnd && over(j)) j--;
        const between = gapOf(j, k);
        if (between.some(sPage) || (j === prevEnd && !between.some(i => rec[i].pageHead))) { name = cleaned[k].text.trim(); if (countLine === k) declared = null; rec[k].usedAsName = true; }
      }
    }
    if (!name) for (let k = start - 1, seen = 0; k > prevEnd && seen < 8; k--) {
      const q = rec[k]; if (q.cls !== 'text') continue;
      if (reReference.test(rawLines[k].trim())) break;
      if (ruled(k)) { name = cleaned[k].text.trim(); if (countLine === k) declared = null; break; }
      // (the heading of a table of numbers and coordinates: the name is the number)
      if (rowNumber && /^no\.?\s+cartesian\s+coordinates/i.test(cleaned[k].text.trim())) break;
      // a name before the heading of a Gaussian table on its line ("conf-1   Standard Orientation (Ångstroms)")
      const lead = /^\s*(\S.{0,300}?)\s+(?:standard|input|z-matrix)\s+orientation\b/i.exec(rawLines[k]);
      // (after a title run on in the same line, its last word when it has a digit: "... in acetonitrile. 5-(6aS,12aS)-1";
      // not a heading broken by the copy, "--(6a S ,12a S 2")
      const ok = x => x && !/^[-−–]|orientation|coordinat|table|^(?:center|atom|number)\b/i.test(x) && nameOf(x);
      const named = lead && (ok(lead[1]) ? lead[1] : ((w) => w.length >= 2 && /\d/.test(w) && ok(w) ? w : '')(lead[1].split(/\s+/).pop()));
      if (named) { name = nameOf(named); q.usedAsName = true; break; }
      // (a column of the numbers of the atoms, copied before the symbols: the name is above it)
      if (q.kind === 'count' && [k - 1, k + 1].some(j => rec[j]?.kind === 'count' && Math.abs(rec[j].count - q.count) === 1)) { numbers = true; continue; }
      if (numbers && (q.pageHead || q.kind === 'page')) continue;
      // a number alone after the end of a text or of the rows above, with only two or more lines of results under it ("... in Hartree. ⏎ 1 ⏎
      // E = -325.54 ⏎ H = -325.53"), is the name in a text whose pages are numbered "S20"
      if (sPages >= 3 && q.kind === 'count' && start - k >= 3 && q.count > 0 && q.count < 1000 && gapOf(k, start).length === start - k - 1 && gapOf(k, start).every(j => nameOf(rawLines[j]) === '' && /[=:]\s*[-−]?\s?\d/.test(rawLines[j])) && numberOf(r, q.count) === 'label') {
        let a = k - 1; while (a >= 0 && rec[a].cls === 'blank') a--;
        if (a < 0 || rec[a].cls === 'atom' || /[a-z)]\.$/.test(cleaned[a].text.trim())) { name = cleaned[k].text.trim(); if (countLine === k) declared = null; q.usedAsName = true; break; }
      }
      if (q.kind !== 'other' || q.suspect || reOtherTable.test(cleaned[k].text)) { if (q.kind !== 'separator') seen++; continue; }
      // nor the symmetry of the electronic state under its label ("Molecular term: 1 ⏎ A1")
      if (k > prevEnd + 1 && /^molecular\s+term\s*[:=]/i.test(cleaned[k - 1].text.trim()) && /^\S{1,4}$/.test(cleaned[k].text.trim())) continue;
      // the heading of an energy whose value is on the next line ("Energy (Hartree) ⏎ -79.823456") is not the name
      if (reEnergyHead.test(cleaned[k].text.trim())) continue;
      // nor the line of the publisher printed on the page ("Downloaded from ... on 21 December 2026"), nor the running title
      if (q.stamp || reDownloaded.test(cleaned[k].text.trim()) || reRunTitle.test(cleaned[k].text.trim())) continue;
      // column headings copied one per line ("Symbol ⏎ X ⏎ Y ⏎ Z", Gaussian's "Center ⏎ Atomic ⏎ ... ⏎ Z") or in one
      // line ("Atom X Y Z") are not the name, and the title above them is still looked for
      if (reColumnHead.test(cleaned[k].text.trim()) || headWordsOnly(cleaned[k].text) || reXYZHeads.test(cleaned[k].text.trim())) continue;
      // a heading that names no structure: the name is above it, also when it is a number ("27", not the number of atoms)
      const general = reGeneralHead.exec(cleaned[k].text.trim());
      if (general && !general[1]) {
        let a = k - 1; while (a > prevEnd && rec[a].cls === 'blank') a--;
        if (a > prevEnd && rec[a].kind === 'count' && rec[a].count !== first.atoms.length) { name = cleaned[a].text.trim(); if (countLine === a) declared = null; break; }
        continue;
      }
      // the lines of an ORCA %coords block ("%coords", "CTyp xyz", "Units Angs", "coords") are not the name
      if (/^(?:%coords|ctyp\s+\w+|units\s+\w+|coords|end)$/i.test(cleaned[k].text.trim())) continue;
      // nor the keyword line of an ORCA input or the Link 0 lines of a Gaussian input ("! B3LYP def2-SVP", "%mem=8GB")
      // (the comment line of an XYZ block may be a name between exclamation marks: "66 ⏎ !2-Dy-cis, s=5/2!")
      const bangName = q.xyzTitle && /^!\s*[^!\s].*!$/.test(cleaned[k].text.trim());
      if (/^[!%]/.test(cleaned[k].text.trim()) && !bangName) continue;
      seen++;
      if (q.unit && unitOnly(cleaned[k].text)) continue;
      // charge and multiplicity in the title line are taken from the whole line, before an energy is cut off the name
      const cm = chargeMultOf(rawLines[k]);
      // (the comment line above an ORCA input, "# Water dimer", names it without the #)
      name = nameOf((cm ? cm.rest : rawLines[k]).replace(orca ? /^\s*#\s*/ : /^$/, '').replace(bangName ? /^\s*!\s*|\s*!\s*$/g : /^$/, ''));
      // used when no "0 1" line gives them; a charge and a multiplicity on lines of their own ("Charge = -2 ⏎
      // Multiplicity = 1") are both taken. What is not stated stays null.
      if (cm && !chargeLine) { charge ??= cm.charge; mult ??= cm.mult; }
      // a charge sign carried to the next line ("... with cinnamylNH3 ⏎ + (Table S1, entry 1)"): the line above goes first
      // (also the mark of a transition state set as a superscript, "[2'-3'] ⏎ ‡", and with the number of charges, below a formula: "[Zn(H2O)6] ⏎ 2+ CPCM water")
      const mark = /^[‡†]+$/.test(name), carried = mark || /^[+\-−–](?:\s|$)/.test(name) || (/^[1-9][+\-−–](?:\s|\(|$)/.test(name) && k > 0 && /^(?:\S*[A-Z]\S*|\[[^\s[\]]+\])$/.test(rawLines[k - 1].trim()));
      if (carried && k > prevEnd + 1 && rec[k - 1].cls === 'text' && rec[k - 1].kind === 'other' && (mark || !rec[k - 1].pageHead)) {
        const above = nameOf(rawLines[k - 1]); if (above) { name = mark ? `${above}${name}` : `${above}${/^\d/.test(name) ? ' ' : ''}${name.replace(/^(\d?[+\-−–])(?!\()\s*/, '$1 ')}`.trim().slice(0, 120); rec[k - 1].usedAsName = true;
          // (a name in more parts: one that starts with a bond, "-CuB" or "⋅⋅⋅H2O", or with a spin state, "HS,3+-OH−", goes on from the line above)
          for (let a = k - 2; a > prevEnd && a >= k - 4 && /^(?:[-−–⋅·…]+[A-Z]|(?:HS|LS|IS),)/.test(name) && rec[a].cls === 'text' && rec[a].kind === 'other' && !rec[a].pageHead && /^\S*[A-Z]\S*$/.test(rawLines[a].trim()) && rawLines[a].trim().length <= 40; a--) { name = `${rawLines[a].trim()}${/^(?:HS|LS|IS),/.test(name) ? ' ' : ''}${name}`.slice(0, 120); rec[a].usedAsName = true; } }
      }
      if (name && !carried) { const whole = wholeName(name, k, prevEnd); name = whole !== name && reEnergyWordLead.test(whole) ? '' : whole; }
      if (name) {
        q.usedAsName = true;
        // a charge or a multiplicity on a line of its own just above the name ("Charge = -1 ⏎ Multiplicity = 2 ⏎ Water anion")
        if (!chargeLine) for (let a = k - 1; a > prevEnd && a >= k - 2 && rec[a].cls === 'text' && rec[a].kind === 'other'; a--) {
          const c = chargeMultOf(rawLines[a]); if (!c || /[A-Za-z0-9]/.test(c.rest.replace(/\b(?:and|with)\b/gi, ''))) break;
          charge ??= c.charge; mult ??= c.mult; rec[a].usedAsName = true;
        }
        break;
      }
      // lines of energies do not use up the lines looked through (a title above six energies and their units)
      if (reEnergyWord.test(cleaned[k].text) || /^\(\s*(?:au|a\.u\.|hartrees?)\s*\)/i.test(cleaned[k].text)) seen--;
      // a line with only the charge and multiplicity ("Charge = +1 Multiplicity = 1"): the name is looked for above it
      if (cm) q.usedAsName = true;
    }
    if (!name) for (let k = start - 2; k > prevEnd + 1 && k > start - 40; k--) if (ruled(k)) { name = cleaned[k].text.trim(); if (countLine === k) declared = null; break; }
    if (!name && rowNumber) name = rowNumber;
    // the name run on after the last row of the structure before ("H x y z ⏎tab name")
    if (!name && prevEnd >= 0 && cleaned[prevEnd].tail) name = nameOf(cleaned[prevEnd].tail);
    // a page number two lines above is not a number of atoms unless the atoms agree with it
    const members = [first]; let count = first.atoms.length, end = r, graph = null, added = 0;
    if (declared !== null && count < declared) {
      let total = count, e = r;
      while (e + 1 < runs.length && total < declared) {
        const g = gapOf(runs[e].to, runs[e + 1].from);
        // the next run has its own count line (another XYZ block): the structure ends here, incomplete
        // (a lone number right above atom lines, with no comment line as an XYZ block has, is a page number when the atoms
        // after it are still short of the count above)
        if (g.length > 6 || g.some(k => rec[k].kind === 'count' && (!rec[k].page || (rec[k].count === runs[e + 1].atoms.length && !(k + 1 === runs[e + 1].from && total + runs[e + 1].atoms.length <= declared))))) break;
        // a charge and a multiplicity start another structure
        if (g.some(k => rec[k].kind === 'chargeMult')) break;
        const above = runs.slice(r, e + 1).flatMap(x => x.atoms), below = runs[e + 1].atoms, bonded = () => [1, BOHR].some(f => joinsOn(above, below, f));
        // past a number (a page number, or the number of another compound: "12 ⏎ water ⏎ 13 ⏎ ethanol" with 3 + 9
        // atoms), the rows go on only when they are bonded to the atoms above
        // (or, under the comment line of an XYZ block and past a page break only, when they complete the count exactly and none
        // of them lies on top of an atom above: the second molecule of a dimer)
        const completes = () => countLine < start - 1 && total + below.length === declared && g.every(k => rec[k].kind === 'page' || rec[k].pageHead || rec[k].cls === 'blank' || (rec[k].kind === 'count' && rec[k].page)) && !overlaps(above, below);
        if (g.some(k => rec[k].kind === 'count') && !completes() && !bonded()) break;
        // (a number with a name under it is the heading of the next compound, also when an atom of it is near one above; and past a
        // heading alone, "9 ⏎ Water ⏎ 3 rows ⏎⏎ Methanol ⏎ 6 rows", the rows go on only when they are bonded to the atoms above)
        const heading = g.some(k => rec[k].cls === 'text' && rec[k].kind === 'other' && !rec[k].pageHead && !rec[k].stamp && !rec[k].suspect && isHeading(rawLines[k]) && !reContinued.test(cleaned[k].text));
        if (heading && (g.some(k => rec[k].kind === 'count') || (g.some(k => rec[k].kind === 'other' && !rec[k].pageHead && !rec[k].stamp && /\p{L}/u.test(cleaned[k].text) && isHeading(rawLines[k])) && !bonded()))) break;
        e++; total += runs[e].atoms.length;
      }
      if (total === declared) { for (let k = r + 1; k <= e; k++) members.push(runs[k]); end = e; count = total; }
      // (a page number above the title, "44 ⏎ 1b-03 ⏎ 48 rows with a page break among them": the rows bonded over the break are more)
      else if (total > declared && rec[countLine].page && countLine < start - 1 && [1, BOHR].some(f => joinsOn(runs.slice(r, e).flatMap(x => x.atoms), runs[e].atoms, f))) declared = null;
      else if (rec[countLine].page && countLine < start - 1 && rec[start - 1].cls !== 'blank' && count !== declared) { /* keep as declared: mismatch is reported */ }
    }
    // up to three atom lines that cannot be read (listed as such), with no empty line around them, in a block with a number of
    // atoms: the rows after them belong to the block when the rows and these lines are exactly that number
    if (declared !== null && count < declared) {
      let e = end, total = count;
      while (e + 1 < runs.length && total < declared) {
        const g = gapOf(runs[e].to, runs[e + 1].from);
        if (!(g.length >= 1 && g.length <= 3 && g.every(k => rec[k].bad) && runs[e + 1].from - runs[e].to - 1 === g.length)) break;
        e++; total += g.length + runs[e].atoms.length;
      }
      if (total === declared) while (end < e) { members.push(runs[++end]); count += runs[end].atoms.length; }
    }
    // a lone number right above the atoms (no comment line, as an XYZ block has) that the atoms do not agree with
    // is a page number or a compound number, not a number of atoms
    if (declared !== null && count !== declared && countLine === start - 1 && rec[countLine].page) declared = null;
    // a number at most a third of the atoms right below it ("1 ⏎ IM1 ⏎ 13 atoms", the number of "1IM1" on its own line)
    // is not a number of atoms either
    if (declared !== null && count >= 3 * declared) declared = null;
    // (nor is a number in the order of the page numbers before and after it)
    // (nor the last of a list of numbers above a title, "1007 ⏎ 809 ⏎ 713 ⏎ Figure S17. IR spectrum")
    if (declared !== null && count !== declared && countLine >= 2 && rec[countLine - 1].kind === 'count' && rec[countLine - 2].kind === 'count') declared = null;
    // (nor is a number below that of the rows above a title, when the rows go on over a page number, bonded to those above: the
    // multiplicity of "4 ⏎ INT5B" over 9 rows at the foot of a page)
    if (declared !== null && count > declared && countLine < start - 1 && end + 1 < runs.length) {
      const g = gapOf(runs[end].to, runs[end + 1].from), above = members.flatMap(m => m.atoms), below = runs[end + 1].atoms;
      if (g.length && g.every(k => rec[k].kind === 'page' || rec[k].pageHead) && [1, BOHR].some(f => joinsOn(above, below, f)) && !overlaps(above, below)) declared = null;
    }
    const byOrder = declared !== null && count !== declared && pageOrder(countLine);
    if (byOrder) declared = null;
    if (declared === null || count >= declared) {
      // the text line just above the atoms (over a charge and multiplicity line or column headings): the name
      let titleText = null;
      for (let k = start - 1, n = 0; k >= 0 && n < 3; k--) {
        if (rec[k].cls === 'blank') continue; n++;
        if (rec[k].cls !== 'text') break;
        if (rec[k].kind === 'chargeMult' || rec[k].kind === 'header') continue;
        if (rec[k].kind === 'other') titleText = cleaned[k].text;
        break;
      }
      // the unit the atoms are read in (as decided below), for the bonds between parts
      scanUnits(start); checkBohr(first.atoms);
      const joins = (above, below) => {
        const unit = options.unit === 'angstrom' || options.unit === 'bohr' ? options.unit : above.some(a => a.bohr) ? 'bohr' : unitRead();
        return joinsOn(above, below, unitScale(unit));
      };
      while (end + 1 < runs.length) {
        const prev = runs[end], next = runs[end + 1], g = gapOf(prev.to, next.from);
        const a = prev.atoms[prev.atoms.length - 1], b = next.atoms[0];
        const serial = a.serial != null && b.serial != null && b.serial === a.serial + 1 && b.serial !== 1 && g.length <= 8 && !g.some(k => rec[k].kind === 'chargeMult');
        // whether the rows after the gap are a piece of the same molecule
        const piecesOfOne = () => { const unit = options.unit === 'angstrom' || options.unit === 'bohr' ? options.unit : members.some(m => m.atoms.some(a => a.bohr)) ? 'bohr' : unitRead(),
            f = unitScale(unit);
          if (!graph || graph.f !== f) { graph = pieceGraph(f); added = 0; }
          for (; added < members.length; added++) graph.add(members[added].atoms);
          return piecesJoin(graph, next.atoms); };
        // (a number right above the rows, without the comment line of an XYZ block, in the order of the page numbers before and
        // after it, is a page number also when it happens to be the number of rows after it, if those rows are bonded to
        // the atoms above and none lie on top of them)
        const inOrder = k => rec[k].page && k + 1 === next.from && g.length === 1 && pageOrder(k)
          && joins(members.flatMap(m => m.atoms), next.atoms) && !overlaps(members.flatMap(m => m.atoms), next.atoms);
        // a few rows between the line of the publisher and the page number, bonded to none above ("Downloaded from ... C x y z H x y z
        // S180 C ..."): the page goes on when they are bonded to the atoms above together with the rows after the page number
        const joinsLater = () => { const after = runs[end + 2], h = after && gapOf(next.to, after.from);
          return !!after && next.atoms.length <= 12 && g.every(k => rec[k].cls === 'blank' || rec[k].stamp) && h.some(pageLine) && h.every(k => rec[k].cls === 'blank' || (pageLine(k) && rec[k].kind === 'page'))
            && joins(members.flatMap(m => m.atoms), [...next.atoms, ...after.atoms]); };
        const nextDeclared = g.some(k => rec[k].kind === 'count' && rec[k].count === next.atoms.length && !inOrder(k));
        // a page break: page numbers and running heads, with the empty lines a copy puts around them (a form feed
        // marks the break in text from some readers); at least one page number or form feed
        const pageLine = k => rec[k].kind === 'page' || (rec[k].kind === 'count' && rec[k].page);
        // the numbers of compounds as their names ("3 ⏎ rows ⏎ 4 ⏎ rows ⏎ 5 ⏎ rows"): the number right above these rows is one less than
        // the only line between them and the next rows, and those lie on top of these
        if (g.length === 1 && next.from - prev.to === 2 && countLine >= 0 && countLine === start - 1 && rec[g[0]].kind === 'count' && rec[g[0]].count === rec[countLine].count + 1 && overlaps(members.flatMap(m => m.atoms), next.atoms)) { rec[countLine].numberName = rec[g[0]].numberName = true; break; }
        // (a page number right after a publisher's download line is not a number of atoms, even when it equals the
        // number of rows after it: the rows must still be bonded to the atoms above, as checked below)
        const stampPage = g.some(k => rec[k].stamp) && g.filter(k => rec[k].cls !== 'blank').every(k => rec[k].stamp || pageLine(k));
        const pageOnly = g.length >= 1 && g.filter(k => rec[k].cls !== 'blank').length <= 4 && g.length <= 10 && g.every(k => pageLine(k) || rec[k].pageHead || rec[k].cls === 'blank')
          && g.some(k => pageLine(k) || rec[k].stamp || /\f/.test(rawLines[k])) && (g.some(pageLine) || g.every(k => rec[k].cls === 'blank' || rec[k].pageHead)) && (!nextDeclared || stampPage) && declared === null
          // (when the number above the title was taken for a page number by its order only: only rows bonded to the atoms above, none on top of them)
          && (!byOrder || (joins(members.flatMap(m => m.atoms), next.atoms) && !overlaps(members.flatMap(m => m.atoms), next.atoms)))
          // over a running head (which may also be the name of a structure) only when the rows after it are bonded
          // to the atoms above it and none coincide
          // (the running title "Supporting Information" is never the name of a structure: the rows after it and a page number
          // go on also when they are other residues of a cluster, bonded to none above, unless an atom is on top of one)
          && (!g.some(k => rec[k].pageHead) || joins(members.flatMap(m => m.atoms), next.atoms) || joinsLater()
            || (g.some(pageLine) && g.every(k => pageLine(k) || reRunTitle.test(cleaned[k].text.trim())) && next.atoms.length >= 12 && members.flatMap(m => m.atoms).length >= 12 && !overlaps(members.flatMap(m => m.atoms), next.atoms)))
          // and over a number right above the rows after an empty line, when a number is right above the first rows too: the
          // numbers of two compounds ("11 ⏎ rows ⏎⏎ 12 ⏎ rows"), unless the rows are bonded
          && (!(countLine >= 0 && countLine === start - 1 && next.from - prev.to - 1 > g.length && g.some(k => rec[k].kind === 'count' && k + 1 === next.from)) || joins(members.flatMap(m => m.atoms), next.atoms));
        // a heading that says the table goes on ("Ethanol (continued)", "Table S2 (cont.)"), alone or at a page break
        const contLine = k => rec[k].cls === 'text' && reContinued.test(cleaned[k].text);
        // the column headings and the name of the structure may be repeated under it
        const repeated = k => rec[k].kind === 'header' || reXYZHeads.test(cleaned[k].text) || (titleText !== null && cleaned[k].text === titleText);
        const goesOn = g.some(contLine) && g.filter(k => rec[k].cls !== 'blank').length <= 5 && g.every(k => contLine(k) || pageLine(k) || rec[k].pageHead || repeated(k) || rec[k].cls === 'blank') && !nextDeclared && declared === null;
        // the name in the middle of the table (a cell that spans the rows of the structure), directly between two rows,
        // when the rows after it are bonded to the atoms above it (a second structure of the same name is not)
        const midName = titleText !== null && g.length === 1 && cleaned[g[0]].text === titleText && next.from - prev.to === 2 && !nextDeclared && declared === null
          && joins(members.flatMap(m => m.atoms), next.atoms);
        // up to three unreadable atom lines (listed as such), with no empty line around them
        const unreadable = g.length >= 1 && g.length <= 3 && g.every(k => rec[k].bad) && next.from - prev.to - 1 === g.length;
        // one to three unreadable atom lines at a page break (page numbers and running heads only), when the rows after them
        // are bonded to the atoms above
        const breakLine = k => pageLine(k) || rec[k].pageHead || rec[k].stamp || isBreakText(rawLines[k]);
        const badAtBreak = !unreadable && g.length >= 2 && g.length <= 8 && g.filter(k => rec[k].bad).length >= 1 && g.filter(k => rec[k].bad).length <= 3
          && g.every(k => rec[k].bad || breakLine(k)) && g.some(k => !rec[k].bad) && declared === null && !nextDeclared && joins(members.flatMap(m => m.atoms), next.atoms);
        // one or two empty lines inside a structure (the rows after them are a piece of the same molecule)
        const pieces = g.length === 0 && next.from - prev.to - 1 <= 2 && !nextDeclared && declared === null && !midName && piecesOfOne();
        // a page break with a running head that appears only once and a page number ("Author et al. / Journal ⏎ 13"),
        // when the rows after it are a piece of the same molecule
        const textG = g.filter(k => rec[k].cls !== 'blank');
        const onePageBreak = !pageOnly && textG.length === 2 && g.length <= 6 && declared === null && !nextDeclared && !midName
          && textG.filter(k => rec[k].kind === 'count' || pageLine(k)).length === 1 && textG.filter(k => rec[k].kind === 'other' && !rec[k].bad && !rec[k].suspect).length === 1
          && piecesOfOne();
        // a figure (its labels and caption) and a page break inside a structure: the rows after them have no heading of
        // their own (no charge and multiplicity, no number of atoms), and they are a piece of the same molecule, not a
        // whole molecule (bonded to the rows above, with atoms that are bonded to nothing or more than one piece)
        // the line right above the rows (past page numbers and running heads) is not a name: a caption that gives only
        // the method and basis set ("ωB97X-D/6-311++G** (SMD, DCM)") is not one
        // the method and basis set are taken out of a caption line, so a name on the same line ("TS2 B3LYP/6-31G(d)")
        // still counts; a line that gives a charge or multiplicity, or a file name, anywhere between the rows is the
        // heading of a new structure
        const methodRest = t => t.replace(/\S*\/\S*/g, ' ').replace(/\([^)]*\)/g, ' ').trim();
        const nameAbove = () => { for (let i = g.length - 1; i >= 0; i--) { const k = g[i];
          if (rec[k].cls === 'blank' || pageLine(k) || rec[k].pageHead) continue;
          // a row of a table of energies ("2a + NBnS -3495.091316 0.476093 -3496.027743"): three numbers or more, one
          // of them 100 or more with decimals
          const nums = tokens[k].filter(isNum);
          if (nums.length >= 3 && nums.some(x => /\./.test(x) && Math.abs(+x) >= 100)) return false;
          // a line of running text (a footnote under the table, "… was confirmed by animating the normal mode."): eight
          // words or more that end with a full stop after a small letter or start with a small letter
          if (cleaned[k].text.split(/\s+/).length >= 8 && (/[a-z]\.$/.test(cleaned[k].text) || /^[a-z]/.test(cleaned[k].text))) return false;
          if (!reBasisSet.test(cleaned[k].text)) return isHeading(rawLines[k]);
          const rest = methodRest(rawLines[k]); return rest !== '' && nameOf(rest) !== ''; } return false; };
        // a name over up to six lines of energies right above the rows ("Benzene ⏎ E = -232.248651 Hartree") starts a structure when
        // one side of it is a single atom (Na+, H) and the other one whole molecule: an atom written at the origin is within a
        // bond of an atom of most molecules. (Between the pieces of one molecule such lines are the cells of a table beside its
        // rows.) Used after piecesOfOne(), which fills the graph of the atoms above
        const nameOverEnergies = () => { let energies = 0; for (let i = g.length - 1; i >= 0; i--) { const k = g[i];
          if (rec[k].cls === 'blank' || pageLine(k) || rec[k].pageHead) continue;
          if (!reBasisSet.test(cleaned[k].text) && reEnergyWord.test(cleaned[k].text) && nameOf(rawLines[k]) === '' && energies < 6) { energies++; continue; }
          return energies > 0 && rec[k].kind === 'other' && isHeading(rawLines[k]); } return false; };
        const loneAndWhole = () => { const below = pieceGraph(graph.f); below.add(next.atoms);
          return (graph.atoms.length === 1 && below.count === 1 && below.atoms.length >= 2) || (below.atoms.length === 1 && graph.count === 1 && graph.atoms.length >= 2); };
        const headingBetween = () => g.some(k => rec[k].cls !== 'blank' && (chargeMultOf(rawLines[k]) !== null || reGapFile.test(rawLines[k])));
        const figureBreak = !(pageOnly || onePageBreak) && g.length >= 1 && g.length <= 150 && declared === null && !nextDeclared && !midName
          && g.every(k => rec[k].cls !== 'atom' && rec[k].kind !== 'chargeMult' && (rec[k].kind !== 'count' || rec[k].page) && !rec[k].bad)
          && !nameAbove() && !headingBetween() && piecesOfOne() && !(nameOverEnergies() && loneAndWhole());
        // rows of two different side-by-side tables are not joined
        const tableOf = x => x.atoms.find(t => t.table)?.table;
        if (tableOf(prev) && tableOf(next) && tableOf(prev) !== tableOf(next)) break;
        // rows after a heading on their own line ("Standard orientation 1 0 x y z") start a structure
        if (rec[next.from]?.headed) break;
        if (!(serial || pageOnly || goesOn || midName || unreadable || badAtBreak || pieces || onePageBreak || figureBreak)) break;
        if (figureBreak && !(serial || pageOnly || goesOn || midName || unreadable || badAtBreak || pieces || onePageBreak)) fixes.push({ line: next.from + 1, kind: 'figureJoined', text: `${prev.to + 1}–${next.from + 1}` });
        if (pieces && !(serial || pageOnly || goesOn || midName || unreadable)) fixes.push({ line: next.from + 1, kind: 'blankJoined', text: `${prev.to + 1}–${next.from + 1}` });
        members.push(next); end++;
      }
    }
    for (let k = 1; k < members.length; k++) for (const line of gapOf(members[k - 1].to, members[k].from)) { if (rec[line].bad || reCutSymbol.test(cleaned[line].text.trim())) continue; rec[line].skipped = true; fixes.push({ line: line + 1, kind: 'skippedInside', text: rawLines[line].trim() }); }
    scanUnits(start); checkBohr(members.flatMap(m => m.atoms));
    const last = members[members.length - 1];
    let unit = unitRead(), stated = unit !== null, unitProblem = unitCur() === 'conflict' ? 'conflict' : null;
    const problemAt = unitCurAt();
    const rows = members.flatMap(m => m.atoms);
    // (the unit of ORCA's table in atomic units, Turbomole's $coord and Molpro's table is fixed by the program: a unit chosen
    // on the page does not change it)
    // (the rows of a POSCAR were converted to angstrom: no unit in the text or chosen on the page applies to them)
    const converted = rows.length > 0 && !!options.angstromLines?.length && rows.every(a => options.angstromLines.some(([p, q]) => options.source[a.line - 1] >= p && options.source[a.line - 1] <= q));
    if (converted) { unit = 'angstrom'; stated = true; unitProblem = null; }
    const fixedUnit = converted || rows.some(a => a.bohr) || (problemAt >= 0 && unit && /^\$coord|^nr\s+atom\s+charge\s/i.test(cleaned[problemAt].text));
    if (rows.some(a => a.bohr)) { unit = 'bohr'; stated = true; unitProblem = null; }
    // a unit chosen on the page settles two units given for the coordinates
    // (chosen against the unit given with the table: reported, as the choice may have been made for another input)
    let against = null;
    if ((options.unit === 'angstrom' || options.unit === 'bohr') && !fixedUnit) { if (unit && unit !== options.unit && !unitProblem && problemAt >= 0) against = unit; unit = options.unit; stated = true; unitProblem = null; }
    if (!unit) unit = 'angstrom';
    const f = unitScale(unit), atoms = [], partOf = new Map();
    for (const a of rows) {
      const c = a.coords.map(Number);
      // ghost atoms of ORCA (H:) inside a "* xyz" block
      if (a.el.dummy || (orca && a.el.ghost)) { fixes.push({ line: a.line, kind: 'dummy', text: rawLines[a.line - 1].trim() }); continue; }
      if (!c.every(v => Number.isFinite(v) && Math.abs(v) < 1e5)) { unread.push({ line: a.line, text: rawLines[a.line - 1].trim(), reason: 'badNumber' }); continue; }
      if (a.el.isotope) fixes.push({ line: a.line, kind: 'isotope', text: rawLines[a.line - 1].trim() });
      if (a.el.mass) fixes.push({ line: a.line, kind: 'isotopeLabel', text: rawLines[a.line - 1].trim() });
      // Gaussian atom parameters for the mass number (C(Iso=13)): the mass is not kept
      if (/\(\s*iso\s*=/i.test(a.el.label || '')) fixes.push({ line: a.line, kind: 'isotopeLabel', text: rawLines[a.line - 1].trim() });
      if (a.extraColumns) fixes.push({ line: a.line, kind: 'extraColumns', text: rawLines[a.line - 1].trim() });
      if (a.frozen != null) fixes.push({ line: a.line, kind: 'frozen', text: rawLines[a.line - 1].trim() });
      atoms.push({ z: a.el.z, sym: a.el.sym, x: c[0] * f, y: c[1] * f, zc: c[2] * f, label: a.el.label || '', line: a.line });
      if (a.part != null) partOf.set(atoms[atoms.length - 1], a);
    }
    // a first column that runs 1, 2, 3, … without element symbols is a serial number (a table of NMR shifts, say), not
    // atomic numbers: such a molecule would hold He and Li. The rows are listed as unread, as their elements are unknown.
    // The run may start at 0 (a table of normal modes, "0 51.93 43.69 0.8414") or, with five rows or more, go on from
    // an earlier page ("27 1481.11 1437.85 0.9708": Co, Ni, Cu, Zn, … in a row is no molecule either).
    const zRow = a => (a.el.dummy ? 0 : a.el.z);
    // (five rows or more of numbers that only go up are serial numbers too, with rows left out between them: a table of
    // two columns whose rows past 118 are not read, "1 … 55 64 … 118"; a molecule of fewer than ten atoms can have a
    // different element in each row, in the order of the atomic numbers: CHBrClF)
    const serialZ = rows.length >= 3 && rows.every(a => a.zOnly) && (rows.every((a, k) => zRow(a) === zRow(rows[0]) + k) && (zRow(rows[0]) <= 1 || rows.length >= 5)
      || (rows.length >= 5 && rows.every((a, k) => !k || zRow(a) > zRow(rows[k - 1])) && !(rows.length < 10 && looksMolecule(rows))));
    if (serialZ) for (const a of rows) unread.push({ line: a.line, text: rawLines[a.line - 1].trim(), reason: 'serialNumber' });
    // one row with more values than x y z, alone between lines of text and without a number of atoms above it, is a row of
    // another table ("N1 68.68 26.10 73.20 0.69" of an NBO analysis, "b 3.05 2.28 90.00 180.00 -90.00 -42.80"), not a
    // structure (the nuclear charge of GAMESS and the flags of MOPAC are columns of known formats), and so are rows of
    // atomic numbers whose values look like energies in hartree
    // (a page number over the numbers of a figure or of a cell, "S18 ⏎ 0.000 ⏎ 0.025 ⏎ 0.050", is no sulfur atom)
    // (a unit may be stated for the whole document, so it does not show that the rows are atoms: a lower-case label with a number, "w0 0 39.7 37.6", and the rows of a table of angles or energies whose labels read as one element, "C2 133.3 6.3 19.9 ⏎ C3 123.2 -3.1 19.9")
    // (a density functional in a table of energies, "MN15 -5.4 -4.5 3.6" beside a row of M11 or MN12-SX, is no manganese)
    const functional = i => /^\s*MN1[25](?:-\S+)?\s/.test(rawLines[i]) && [i - 1, i + 1].some(k => /^\s*(?:MN1[25]|M0[568]|M1[12]|(?:CAM-)?B3LYP|B3PW91|BP86|BLYP|B97|[ωw]B97|PBE|TPSS|r2SCAN|SCAN|HSE)/.test(rawLines[k] || ''));
    const lone = declared === null && ((rows.length === 1 && ((rows[0].extraColumns && !rows[0].known) || (charge === null && !orca && (!stated || rows[0].coords.some(x => Math.abs(x) >= 10)) && /^\s*[a-z]{1,2}\d+\s/.test(rawLines[rows[0].line - 1])))) || (rows.length === 1 && (/^\s*S\d{1,4}\s*$/.test(rawLines[rows[0].line - 1]) || /goodness[- ]of[- ]fit/i.test(name) || functional(rows[0].line - 1))) || (unit !== 'pm' && angles(rows, rawLines)) || (unit !== 'nm' && tiny(rows, rawLines)) || (rows.length && rows.every(a => a.zOnly && hartrees(a.coords))));
    // (ModRedundant lines after the atoms of a Gaussian input, "B 1 2 1.10": a bond between two atoms and its length, after
    // a blank line under the rows of a structure, are no boron atoms)
    const modRedundant = declared === null && charge === null && !name && rows.length >= 1 && rows.every(a => /^\s*B\s+([1-9]\d{0,3})\s+(?!\1\s)[1-9]\d{0,3}\s+[+-]?(?:\d+\.?\d*|\.\d+)\s*$/.test(rawLines[a.line - 1]))
      && rows[0].line >= 3 && !rawLines[rows[0].line - 2].trim() && rec[rows[0].line - 3]?.cls === 'atom';
    if (lone || modRedundant) for (const a of rows) unread.push({ line: a.line, text: rawLines[a.line - 1].trim(), reason: 'unclear' });
    // (the parts of rows numbered from 1 again: the name of the first with a number)
    if (countLine >= 0 && rec[countLine].numberName) { name = String(rec[countLine].count); declared = null; }
    const copy = rec[start].copy;
    if (copy === 1) { copyName = name; if (name) name = `${name} (1)`; } else if (copy && !name && copyName) name = `${copyName} (${copy})`;
    if (atoms.length && !serialZ && !lone && !modRedundant) {
      const s = { name, atoms, unit, unitStated: stated, declared, charge, mult, from: start + 1, to: last.to + 1, ...(fixedUnit ? { unitFixed: true } : {}) };
      if (notBohr && options.unit !== 'angstrom' && options.unit !== 'bohr') {
        const same = notices.find(x => x.kind === 'unitNotBohr' && x.line === problemAt + 1);
        if (same) same.count++; else notices.push({ kind: 'unitNotBohr', structure: structures.length, count: 1, line: problemAt + 1, text: rawLines[problemAt].trim() });
      }
      if (against && !notices.some(x => x.kind === 'unitChosen' && x.line === problemAt + 1)) notices.push({ kind: 'unitChosen', line: problemAt + 1, text: rawLines[problemAt].trim(), unit, stated: against });
      if (unitProblem) { s.unitProblem = unitProblem; notices.push({ kind: 'unitProblem', structure: structures.length, unit: unitProblem, line: problemAt + 1, text: rawLines[problemAt].trim() }); }
      const pdbNames = [...new Set(rows.filter(a => a.el.ambiguous && !(orca && a.el.ghost)).map(a => a.el.ambiguous))];
      if (pdbNames.length) notices.push({ kind: 'pdbName', structure: structures.length, names: pdbNames });
      if (rows.some(a => a.el.ci)) notices.push({ kind: 'ciName', structure: structures.length });
      const parts = [...new Set(atoms.map(a => partOf.get(a)?.part).filter(p => p != null))];
      const table = partOf.get(atoms[0])?.table;
      // options.columns: 'split' (one structure per column), 'join' (one structure) or automatic
      if (parts.length > 1 && atoms.every(a => partOf.has(a) && partOf.get(a).table === table) && options.columns !== 'join' && (options.columns === 'split' || (!(declared === atoms.length && !table.named) && (table.sure || columnsSeparate(atoms, a => partOf.get(a).part, table.named))))) {
        // separate molecules set side by side: one structure per column
        table.notice.separate = true; table.notice.chosen = options.columns === 'split';
        if (table.tail) notices.push({ kind: 'columnTail', ...table.tail });
        for (const p of parts) {
          const own = atoms.filter(a => partOf.get(a).part === p), label = table.names[p];
          structures.push({ ...s, atoms: own, name: label || (name ? `${name} (${p + 1})` : ''), declared: null });
        }
      } else structures.push(copy ? { ...s, copy } : s);
    }
    prevEnd = last.to; r = end + 1; localUnit = null;
  }
  return structures;
}

// Three or more rows of one element with numbered labels and at most one decimal, none within 3 angstrom of another, and values of 100 to 360: a table of angles.
const angles = (rows, rawLines) => rows.length >= 3 && rows.every(a => a.el.z === rows[0].el.z && a.coords.every(x => placesOf(x) <= 1) && /^\s*[A-Za-z]{1,2}\d+\s/.test(rawLines[a.line - 1])) && rows[0].el.z > 1 && rows.some(a => a.coords.some(x => Math.abs(x) >= 100)) && rows.every(a => a.coords.every(x => Math.abs(x) <= 360))
  && rows.every((a, i) => rows.every((b, j) => j <= i || Math.hypot(...a.coords.map((x, c) => x - b.coords[c])) > 3));

// Rows with lower-case labels and more columns whose values are all below 0.1 (two atoms cannot be that close): a table of
// properties of bond critical points ("b2 0.01 -0.008 0.007 -0.016 -2.5").
const tiny = (rows, rawLines) => rows.length >= 2 && rows.every(a => a.extraColumns && a.coords.every(x => Math.abs(x) < 0.1) && /^\s*[a-z]\d+\s/.test(rawLines[a.line - 1]));

// Stage 6 of parseLines: unreadable lines and other text.
export function listLeftovers(ctx, doubleSpaced) {
  const { rawLines, N, rec, fixes, unread, ignored, notices } = ctx;
  // 6. what is left: unreadable lines and other text
  const nearAtom = i => { for (let k = Math.max(0, i - 2); k <= Math.min(N - 1, i + 2); k++) if (rec[k].cls === 'atom') return true; return false; };
  for (let i = 0; i < N; i++) {
    const q = rec[i]; if (q.cls !== 'text') continue;
    const text = rawLines[i].trim();
    let reason = q.suspect;
    if (!reason && q.near) {
      let run = 1; for (let k = i - 1; k >= 0 && rec[k].near === q.near; k--) run++; for (let k = i + 1; k < N && rec[k].near === q.near; k++) run++;
      if (nearAtom(i) || run >= 3) reason = q.near;
    }
    if (!reason && nearAtom(i) && reCutSymbol.test(text)) reason = 'unknownElement';
    if (reason && !q.skipped) unread.push({ line: i + 1, text, reason });
    else if (q.kind !== 'separator' && !q.skipped) ignored.push({ line: i + 1, text, name: !!q.usedAsName });
  }
  unread.sort((a, b) => a.line - b.line); fixes.sort((a, b) => a.line - b.line);
  if (doubleSpaced) notices.push({ kind: 'doubleSpaced' });
  // two or more left-out lines that look like "atomic number x y z" with whole numbers among the coordinates
  // ("6 0 0 0"): not read as atoms (four integers are also page numbers, counts and table rows), but reported
  const zLines = ignored.filter(g => { const m = /^\s*(\d{1,3})(?:\s+-?\d+(?:\.\d+)?){3}\s*$/.exec(g.text); return m && +m[1] >= 1 && +m[1] <= 118; });
  // (one such line is reported when it stands right above or below a row that was read: a row of the same table, "6 0.0000
  // 0.0000 0" over "8 1.2000 0.0000 0.0000")
  if (zLines.length >= 2 || (zLines.length === 1 && [zLines[0].line - 2, zLines[0].line].some(k => rec[k]?.cls === 'atom' && /^\s*\d/.test(rawLines[k])))) notices.push({ kind: 'zInteger', from: zLines[0].line, to: zLines[zLines.length - 1].line, count: zLines.length });
}

// Reading Cartesian coordinates from pasted text (supporting information of papers, program output, input files).
// parseCoordinates() has no dependence on the page, so it runs in Node for the tests.
//
// Result: { structures, fixes, unread, ignored, notices }
//   structures[i] = { name, atoms: [{ z, sym, x, y, z3... }], unit, unitStated, declared, charge, mult, from, to }
//   fixes   = corrections made while reading, each { line, kind, text }
//   unread  = lines that look like coordinates but could not be read, each { line, text, reason }
//   ignored = other lines that are not coordinates, each { line, text }
//   notices = things to tell the user, each { kind, ... }
// Line numbers are 1-based. Coordinates are returned in angstrom.
import { BOHR } from './elements.js?v=20261230-4';
import { formatLines, readFormat } from './formats.js?v=20261230-4';
import { MINUS_CLASS, elementOf, cleanLine, keepAtomicNumbers } from './tokens.js?v=20261230-4';
import { reFileLine } from './titles.js?v=20261230-4';
import { regroupColumnCopies } from './pieces.js?v=20261230-4';
import { rebuildGaussianRows, rebuildTwoColumnPages, splitCenterRows, splitPageText, splitRunOnLines, splitStructureColumns, NAME_MARK } from './runon.js?v=20261230-4';
import { undoubleLines, joinNamedColumns, joinNumberedColumns, joinSideRows, splitNameRows, splitLetterNames, rebuildColumnBlocks, splitPairedTables, convertPoscar, symbolsAboveRows, restoreMinusSigns, rebuildAtomicNumberRows } from './blocks.js?v=20261230-4';
import { readSpacedOrientationRows, joinCarriedZeros, joinCutDigits, orderColumns, readValueLines, readCellTables, readColumnTables, reflowWrappedRows, readSideBySide, markNumberRuns, readAtomLines, dropTableRows, captionSides } from './tables.js?v=20261230-4';
import { onlyAngstrom, classifyText, dropCrystalRows, markPageHeads, markRouteUnits, isDoubleSpaced, atomRuns, buildStructures, listLeftovers } from './structures.js?v=20261230-4';

// The whole text. Files opened on the page are read one by one ("=== name ===" starts each), so that no rule for damaged
// copies looks over the end of a file. A known file format and a well-formed XYZ file are read as they are; the other text,
// which may be a copy from a PDF, goes through the repairs of parseRepaired.
export function parseCoordinates(input, options = {}) {
  const lines = String(input).replace(/\r\n?/g, '\n').split('\n');
  const marks = []; lines.forEach((l, i) => { if (reFileLine.test(l)) marks.push(i); });
  const all = { structures: [], fixes: [], unread: [], ignored: [], notices: [], lines: lines.length };
  const segments = [{ from: 0, to: marks.length ? marks[0] : lines.length, file: '' }];
  marks.forEach((m, k) => segments.push({ from: m + 1, to: k + 1 < marks.length ? marks[k + 1] : lines.length, file: reFileLine.exec(lines[m])[1].trim() }));
  for (const g of segments) {
    const part = lines.slice(g.from, g.to);
    if (marks.length && !part.some(l => l.trim())) continue;
    const r = moveLines(parseSegment(part, options, g.file), g.from, all.structures.length);
    for (const key of ['structures', 'fixes', 'unread', 'ignored', 'notices']) for (const x of r[key]) all[key].push(x);
  }
  return all;
}
// The result for a part of the text, with the line numbers and the structure numbers of the whole
function moveLines(r, d, base) {
  for (const s of r.structures) { s.from += d; s.to += d; for (const a of s.atoms) a.line += d; }
  for (const key of ['fixes', 'unread', 'ignored']) for (const x of r[key]) x.line += d;
  for (const x of r.notices) { if (x.from != null) { x.from += d; x.to += d; } if (x.line != null) x.line += d; if (x.structure != null) x.structure += base; }
  return r;
}

// Whether the text is one or more XYZ blocks and nothing else: the number of atoms, a comment line, and that many rows of a
// symbol (or an atomic number) and x, y, z. Other columns after them (forces, charges) hold numbers only.
const reXyzRow = new RegExp(`^\\s*[A-Za-z\\d]\\S*(?:\\s+[+\\-${MINUS_CLASS}]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eEdD][+\\-]?\\d+)?){3,}\\s*$`);
function isXyzFile(lines) {
  let i = 0, blocks = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const m = /^\s*([1-9]\d{0,5})\s*$/.exec(lines[i]); if (!m || i + 2 + +m[1] > lines.length) return false;
    for (let k = i + 2; k < i + 2 + +m[1]; k++) if (!reXyzRow.test(lines[k]) || !(/^\s*\d+\s/.test(lines[k]) || elementOf(lines[k].trim().split(/\s+/)[0]))) return false;
    i += 2 + +m[1]; blocks++;
  }
  return blocks > 0;
}
function parseRepaired(raw, options) {
  const twice = undoubleLines(raw), sign = joinNamedColumns(joinNumberedColumns(joinSideRows(splitNameRows(splitLetterNames(rebuildColumnBlocks(splitPairedTables(convertPoscar(symbolsAboveRows(restoreMinusSigns(twice.out)))))))))), flow = rebuildAtomicNumberRows(sign.out);
  const r = parseFlow(raw, options, twice, sign, flow);
  // rows of a symbol, x, y, z whose line breaks were lost or moved in the same way: put back where fewer than
  // half of the atoms were read on their lines, and kept when this gives more atoms in all
  const more = flow.rows ? null : rebuildAtomicNumberRows(sign.out, true);
  if (!more?.rows) return r;
  const read = new Map(), count = x => x.structures.reduce((n, s) => n + s.atoms.length, 0);
  for (const s of r.structures) for (const a of s.atoms) read.set(a.line, (read.get(a.line) || 0) + 1);
  const at = n => twice.origin[sign.origin[n]] + 1;
  const lost = more.spans.map(x => { let n = 0; for (let l = at(x.from); l <= at(x.to); l++) n += read.get(l) || 0; return { from: x.from, rows: x.rows, n }; }).filter(x => x.n < x.rows);
  // (where only a few atoms are missing, as an atom cut by a page break: kept when the structures stay the same in number)
  const half = lost.filter(x => x.n < x.rows / 2), wanted = half.length ? half : lost;
  // (three atoms in a sentence are not a table)
  if (wanted.reduce((n, x) => n + x.rows, 0) < 6) return r;
  const again = parseFlow(raw, options, twice, sign, rebuildAtomicNumberRows(sign.out, true, new Set(wanted.map(x => x.from))));
  return count(again) > count(r) && (half.length || again.structures.length === r.structures.length) ? again : r;
}
function parseFlow(raw, options, twice, sign, flow) {
  const zero = rebuildGaussianRows(flow.out), two = rebuildTwoColumnPages(zero.out), center = splitCenterRows(two.out);
  const s0 = n => twice.origin[sign.origin[flow.origin[n]]], z0 = n => s0(zero.origin[n]), at0 = n => z0(two.origin[center.origin[n]]);
  const src = center.out, page = splitPageText(src), first = splitRunOnLines(page.out, options);
  const second = splitStructureColumns(first.out), out = second.out, runs = first.runs, tables = second.tables;
  const f0 = n => at0(page.origin[first.origin[n]]), origin = second.origin.map(f0);
  // (source: the line of the text that each line comes from)
  const r = parseLines(out, { ...options, source: origin, angstromLines: (sign.poscar || []).map(g => [twice.origin[g.line], twice.origin[g.to]]) });
  // (the same molecule in two spin states: told apart by the multiplicity, which was taken out of the name)
  if (sign.paired) { const same = r.structures.filter(s => s.mult && r.structures.some(o => o.name === s.name && o.mult && o.mult !== s.mult)); for (const s of same) s.name += `, multiplicity ${s.mult}`; }
  if (second.labels.length) {
    const back = x => x.replace(new RegExp(`${NAME_MARK}(\\d+)`, 'g'), (_, n) => second.labels[n - 1]);
    for (const s of r.structures) s.name = back(s.name);
    for (const key of ['fixes', 'unread', 'ignored']) for (const x of r[key]) if (x.text) x.text = back(x.text);
  }
  // (a side-by-side table whose rows were not read as a structure, as serial numbers without elements, is not reported as read)
  r.notices = r.notices.filter(x => x.kind !== 'sideBySide' || r.structures.some(s => s.from <= x.to && s.to >= x.from));
  if (runs.length || page.cuts.length || tables.length || src !== raw || sign.joined || sign.lost || twice.n) {
    const at = n => origin[n - 1] + 1;
    for (const s of r.structures) { s.from = at(s.from); s.to = at(s.to); for (const a of s.atoms) a.line = at(a.line); }
    for (const key of ['fixes', 'unread', 'ignored']) for (const x of r[key]) x.line = at(x.line);
    for (const x of r.notices) { if (x.from != null) { x.from = at(x.from); x.to = at(x.to); } if (x.line != null) x.line = at(x.line); }
    for (const x of page.cuts) r.fixes.push({ line: at0(x.line - 1) + 1, kind: 'pageGlued', text: x.text });
    for (const x of runs) r.fixes.push({ line: at0(page.origin[x.line - 1]) + 1, kind: 'runOn', text: `${x.atoms}` });
    for (const x of tables) r.fixes.push({ line: f0(x.line - 1) + 1, kind: 'structureColumns', text: `${x.structures}` });
    for (const n of second.skipped) r.fixes.push({ line: f0(n - 1) + 1, kind: 'skippedInside', text: first.out[n - 1].trim() });
    if (flow.rows) r.fixes.push({ line: twice.origin[sign.origin[flow.first]] + 1, kind: 'atomicRows', text: `${flow.rows}` });
    if (zero.out !== flow.out) r.fixes.push({ line: z0(zero.out.findIndex(l => /^\d+ \d+ -?\d \S+ \S+ \S+$/.test(l))) + 1, kind: 'gaussianRows', text: '' });
    if (two.out !== zero.out) r.fixes.push({ line: z0(two.line - 1) + 1, kind: 'twoColumns', text: `${two.pages}` });
    if (center.rows) r.fixes.push({ line: z0(two.origin[center.line - 1]) + 1, kind: 'centerRows', text: `${center.rows}` });
    for (const b of sign.blocks || []) r.fixes.push({ line: twice.origin[b.line] + 1, kind: 'symbolBlock', text: `${b.atoms}` });
    for (const g of sign.regrouped || []) r.fixes.push({ line: twice.origin[g.line] + 1, kind: 'columnCopy', text: `${twice.origin[g.line] + 1}–${twice.origin[g.to] + 1}` });
    for (const g of sign.poscar || []) r.fixes.push({ line: twice.origin[g.line] + 1, kind: 'poscar', text: `${twice.origin[g.line] + 1}–${twice.origin[g.to] + 1}` });
    for (const g of sign.paired || []) {
      r.fixes.push({ line: twice.origin[g.line] + 1, kind: 'pairedTables', text: `${twice.origin[g.line] + 1}–${twice.origin[g.to] + 1}` });
      if (g.turnsAt != null) r.notices.push({ kind: 'inTurns', line: twice.origin[g.turnsAt] + 1 });
    }
    if (sign.joined) r.fixes.push({ line: twice.origin[sign.first] + 1, kind: 'minusLine', text: `${sign.joined}` });
    if (twice.n) r.fixes.push({ line: twice.origin[twice.out.findIndex((x, k) => twice.origin[k + 1] === twice.origin[k] + 2)] + 1, kind: 'doubled', text: `${twice.n}` });
    // (signs that were put back without being in the text: to be checked)
    if (sign.lost) { const line = twice.origin[sign.lostAt] + 1; r.fixes.push({ line, kind: 'minusLost', text: `${sign.lost}` }); r.notices.push({ kind: 'minusLost', line, count: sign.lost }); }
  }
  if (sign.unsure?.length) r.notices.push({ kind: 'orderUnsure', line: twice.origin[sign.unsure[0].line] + 1, count: sign.unsure.reduce((n, b) => n + b.count, 0) });
  if (sign.missing?.length) r.notices.push({ kind: 'symbolsMissing', line: twice.origin[sign.missing[0].line] + 1, count: sign.missing.reduce((n, b) => n + b.count, 0) });
  for (const g of zero.gaps) r.notices.push({ kind: 'missingCenters', line: s0(g.line - 1) + 1, text: g.text });
  for (const g of center.gaps) r.notices.push({ kind: 'missingCenters', line: z0(two.origin[g.line - 1]) + 1, text: g.text });
  for (const x of zero.partial) {
    // (not when the rows on their own lines were read past that place)
    const line = s0(x.line - 1) + 1;
    if (!r.structures.some(s => s.from <= line && s.to >= line && s.atoms.length > x.rows)) r.notices.push({ kind: 'tablePartial', line });
  }
  for (const n of flow.partial) r.notices.push({ kind: 'tablePartial', line: twice.origin[sign.origin[n]] + 1 });
  for (const n of second.partial) r.notices.push({ kind: 'tablePartial', line: f0(n - 1) + 1 });
  for (const x of page.unsure) r.notices.push({ kind: 'pageSymbol', line: at0(x.line - 1) + 1, text: x.text, symbol: x.symbol });
  for (const x of first.orders) r.notices.push({ kind: 'valueOrder', line: at0(page.origin[x.line - 1]) + 1, atoms: x.atoms, by: x.by });
  return r;
}

// The parts of a text before, between and after the records of a file format (a PDB, MOL or MOL2 block, or a CIF, in a paste that also
// holds plain tables of coordinates), where three rows or more end in three decimals: read as text of their own, so that the block does not hide them. Not for a file
// whose name says that it is of such a format.
const reFormatFile = /\.(?:pdb|ent|pqr|mol|mdl|sdf?|mol2|ml2|cif|mm?cif|cml|xml|cube?|molden|mold|c?json)$/i;
const reThreeDecimals = new RegExp(`(?:^|\\s)[+\\-${MINUS_CLASS}]?\\d{1,3}\\.\\d{2,}\\s+[+\\-${MINUS_CLASS}]?\\d{1,3}\\.\\d{2,}\\s+[+\\-${MINUS_CLASS}]?\\d{1,3}\\.\\d{2,}\\s*$`);
function outsideFormat(lines, format, options) {
  const used = formatLines(lines, format), parts = [];
  for (let i = 0; i < lines.length; i++) {
    if (used[i]) continue;
    let j = i; while (j + 1 < lines.length && !used[j + 1]) j++;
    if (lines.slice(i, j + 1).filter(l => l.length < 400 && reThreeDecimals.test(l)).length >= 3) { const r = parseRepaired(lines.slice(i, j + 1), options); if (r.structures.length) parts.push({ at: i, r }); }
    i = j;
  }
  return parts;
}

// Extended XYZ: the comment line names the columns of the rows ("Properties=species:S:1:forces:R:3:pos:R:3"). The symbol and
// the positions are taken from there, and the other columns are left out, so that no forces, charges or masses are read as
// x y z. A block with a row of another width, or with rows missing, is reported and not read as a smaller molecule.
function byProperties(lines, unread) {
  let out = lines;
  for (let i = 0; i + 1 < lines.length;) {
    const m = /^\s*([1-9]\d{0,5})\s*$/.exec(lines[i]); if (!m) { i++; continue; }
    const p = /(?:^|\s)Properties\s*=\s*"?([^\s"]+)/i.exec(lines[i + 1]);
    if (!p) { i++; continue; }
    const n = +m[1], f = p[1].split(':');
    let at = 0, sym = -1, pos = -1;
    for (let k = 0; k + 2 < f.length && f.length % 3 === 0; k += 3) {
      const width = Number(f[k + 2]);
      if (!Number.isSafeInteger(width) || width < 1) { sym = pos = -1; break; }
      if (/^(?:species|element)$/i.test(f[k]) && f[k + 1] === 'S' && width === 1 && sym < 0) sym = at;
      if (/^pos(?:itions?)?$/i.test(f[k]) && f[k + 1] === 'R' && width === 3 && pos < 0) pos = at;
      at += width;
    }
    if (sym >= 0 && pos >= 0) {
      if (out === lines) out = lines.slice();
      const before = unread.length, end = i + 2 + n;
      if (end > lines.length) unread.push({ line: i + 1, text: lines[i].trim(), reason: 'unclear' });
      for (let k = i + 2; k < end && k < lines.length; k++) {
        const t = lines[k].trim().split(/\s+/);
        if (t.length !== at) {
          unread.push({ line: k + 1, text: lines[k].trim(), reason: 'unclear' });
        } else out[k] = [t[sym], t[pos], t[pos + 1], t[pos + 2]].join(' ');
      }
      if (unread.length > before) out.fill('', i, end);
    }
    i += 2 + n;
  }
  return out;
}

// A run of more than SPACES_MOST spaces or tabs (any white space) on a line is cut to that many before the line is read.
// No copy of a page has such a run (the widest seen in a table set by pdftotext -layout is about 1,100), the values on the
// line are read the same, and many rules would take a time that grows with the square of its length.
const SPACES_MOST = 2000;
function shortSpaces(line) {
  if (line.length <= SPACES_MOST) return line;
  let out = '', done = 0, run = 0;
  for (let i = 0; i <= line.length; i++) {
    if (i < line.length && isSpaceCode(line.charCodeAt(i))) { run++; continue; }
    if (run > SPACES_MOST) { out += line.slice(done, i - run + SPACES_MOST); done = i; }
    run = 0;
  }
  return done ? out + line.slice(done) : line;
}
// (the characters of \s)
const isSpaceCode = c => c === 32 || (c >= 9 && c <= 13) || c === 160 || (c > 5759 && (c === 5760 || (c >= 8192 && c <= 8202) || c === 8232 || c === 8233 || c === 8239 || c === 8287 || c === 12288 || c === 65279));
function parseSegment(lines, options, file) {
  const whole = !!file && reFormatFile.test(file), f = readFormat(lines, !whole);
  let r;
  if (f) {
    r = { structures: [], fixes: f.fixes, unread: f.unread, ignored: [], notices: [{ kind: 'format', format: f.format }, ...f.notices], lines: lines.length };
    for (const s of f.structures) {
      // (the unit of a file format is fixed: a unit chosen on the page does not change it, unless the file does not state it)
      const chosen = options.unit === 'bohr' || options.unit === 'angstrom' ? options.unit : null;
      const unit = !s.noUnit ? s.unit : chosen ?? (onlyAngstrom(s.rows.map(a => ({ el: { z: a.z }, coords: [a.x, a.y, a.zc] }))) ? 'angstrom' : s.unit), k = unit === 'bohr' ? BOHR : 1;
      if (s.noUnit && !chosen) r.notices.push({ kind: 'noUnit', structure: r.structures.length, unit });
      r.structures.push({ name: s.name, atoms: s.rows.map(a => ({ ...a, x: a.x * k, y: a.y * k, zc: a.zc * k })), unit, unitStated: true, unitFixed: !s.noUnit, declared: s.declared ?? null, input: s.input ?? null, charge: s.charge, mult: s.mult, from: s.from, to: s.to, format: f.format });
    }
    for (const x of whole ? [] : outsideFormat(lines, f.kind, options)) {
      moveLines(x.r, x.at, r.structures.length);
      for (const key of ['structures', 'fixes', 'unread', 'ignored', 'notices']) r[key].push(...x.r[key]);
    }
    // (in the order of the text; the notices point to the structures by their place)
    const order = r.structures.map((s, k) => k).sort((a, b) => r.structures[a].from - r.structures[b].from);
    r.structures = order.map(k => r.structures[k]);
    for (const x of r.notices) if (x.structure != null) x.structure = order.indexOf(x.structure);
  } else {
    const bad = [], rows = byProperties(lines, bad).map(shortSpaces);
    const o = file && /\.xyz$/i.test(file) ? { ...options, xyzFile: true } : options;
    r = isXyzFile(rows) ? parseLines(rows, o) : parseRepaired(rows, o);
    if (bad.length) r.unread = r.unread.concat(bad).sort((a, b) => a.line - b.line);
  }
  if (file) { const base = file.replace(/\.[A-Za-z0-9]{1,6}$/, ''); for (const s of r.structures) { if (!s.name) s.name = base; s.file = file; } }
  return r;
}

function parseLines(rawLines, options) {
  const N = rawLines.length;
  const fixes = [], unread = [], ignored = [], notices = [];
  const cleaned = rawLines.map(cleanLine);
  keepAtomicNumbers(cleaned);
  const tokens = cleaned.map(c => (c.text ? c.text.split(/\s+/) : []));
  // rec[i]: { cls: 'atom' | 'blank' | 'cont' | 'text', ... }
  const rec = new Array(N).fill(null);
  const noteFixes = (i, set) => { for (const kind of set) fixes.push({ line: i + 1, kind, text: rawLines[i].trim() }); };
  const single = i => tokens[i].length === 1;
  // (in the stages below, an integer is one of up to four digits)
  const isInt = t => /^-?\d{1,4}$/.test(t);
  const ctx = { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt };
  readSpacedOrientationRows(ctx);
  joinCarriedZeros(ctx);
  joinCutDigits(ctx);
  orderColumns(ctx);
  readValueLines(ctx);
  const cellNames = readCellTables(ctx);
  readColumnTables(ctx);
  // 1a. side-by-side rows wrapped over several lines. A PDF table whose cells are too narrow for "−1.801307" puts the
  //     sign on a line of its own and the digits on the next ("C -5.570087 0.144609 0.000019 C ⏎ - ⏎ 1.801307 …"). The
  //     lines are read as one stream of tokens, a lone sign goes to the number after it, and the stream is cut into
  //     rows of the same number of atoms as the complete rows. A row at the foot of a page can keep only the sign of
  //     a value whose digits come after the page number ("S 4.383369 1.125181 - S - 2.11055 -1.173859 ⏎ S - 10 ⏎
  //     0.000063 5.108536"): the lone signs of that row take the numbers after the page number, in order. Done only
  //     when the whole run of lines is used and every row is complete (the right columns may run out first).
  reflowWrappedRows(rawLines, cleaned, tokens, fixes);
  readSideBySide(ctx, cellNames);
  markNumberRuns(ctx);
  readAtomLines(ctx);
  dropTableRows(ctx);
  classifyText(ctx);
  dropCrystalRows(ctx);
  markPageHeads(ctx);
  markRouteUnits(ctx);
  const doubleSpaced = isDoubleSpaced(ctx);
  const runs = atomRuns(ctx, doubleSpaced);
  const structures = buildStructures(ctx, runs);
  if (options.columns !== 'join') regroupColumnCopies(structures, notices, fixes, k => captionSides(ctx, k), options.source);
  listLeftovers(ctx, doubleSpaced);
  return { structures, fixes, unread, ignored, notices, lines: N };
}

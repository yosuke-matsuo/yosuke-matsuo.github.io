// Text with its line breaks lost or moved: rows on one line, page breaks inside rows, columns copied one after another.
// Each function takes the lines and returns new lines with the origin of each.
import { BOHR } from './elements.js?v=20261230-4';
import { MINUS_CLASS, elementOf, isNum, reDownloaded, atom, byZ } from './tokens.js?v=20261230-4';
import { isBreakText, unitOf, reRunTitleStart, reThermo, reGeneralHead, reHeadWord, rePageJunk, reOtherWord, reMethodWord, chargeMultOf } from './titles.js?v=20261230-4';
import { bondedCount, looksMolecule, joinsOn, coordsOf } from './pieces.js?v=20261230-4';

const reGluedSymbol = new RegExp(`^([A-Z][a-z]?)([\\-${MINUS_CLASS}]\\d*\\.\\d+.*)$`);
const reGluedValues = new RegExp(`^[\\-${MINUS_CLASS}]?\\d+\\.\\d{2,}(?:[\\-${MINUS_CLASS}]\\d+\\.\\d{2,})+$`);
export const reBeforeMinus = new RegExp(`(?=[\\-${MINUS_CLASS}])`);
const reRunValue = new RegExp(`^[+\\-${MINUS_CLASS}]?(?:\\d*\\.\\d+|0\\.?)$`);
// one or more "label = number", the first the energy (E, G, H, SCF, E(...)), to the end of the text
// (RUN_UNIT: the unit after a value, or no unit; where a unit and the next label follow, they are read so and not as one
// label that begins with the unit, which gives the same matches without trying both at every value)
const RUN_UNIT = '(?:\\s+(?:hartrees?|a\\.?u\\.?)|(?!\\s+(?:hartrees?|a\\.?u\\.?)[,;]?\\s+[^=\\s]))';
const reRunEnergies = new RegExp(`^(?:(.*?\\S)\\s+)??((?:[Δ∆]?[EGH]|SCF|HF|[Δ∆]?[EGH]\\([^()=]{1,30}\\))\\s*=\\s*[${MINUS_CLASS}+-]?\\d+\\.\\d+${RUN_UNIT}(?:[,;]?\\s+[^=\\s](?:[^=]{0,38}[^=\\s])?\\s*=\\s*[${MINUS_CLASS}+-]?\\d+(?:\\.\\d+)?${RUN_UNIT})*)$`, 'i');
// A page number joined to the symbol of the first atom of a page ("... on 22 December 2026 S52N 0.43 -3.15 -0.59"), which
// would be read as another element (S): the tokens with their two parts. Only when the other atoms are symbols without
// numbers, at least five for each, and the page numbers go up (not the labels "S1A S1B" or "2A 2B" of atoms). One digit
// after the S ("S1C", the label of a sulfur atom) only right after the text of a page break. `unsure`: tokens read this way
// without such text before them, reported so that the element is checked. (An isotope, "13C", is read as such.)
function pageOnSymbol(lines) {
  const found = [], unsure = []; let bare = 0, labels = false, above = '';
  lines.forEach((line, i) => {
    const t = line.trim().split(/\s+/).filter(Boolean);
    for (let k = 0, from = 0; k + 3 < t.length; k++) {
      if (!/^[A-Z\d]/.test(t[k]) || !/[A-Z]/.test(t[k]) || ![1, 2, 3].every(c => reRunValue.test(t[k + c]))) continue;
      const m = /^(S?\d{1,4})([A-Z][a-z]?)$/.exec(t[k]), before = t.slice(from, k).join(' ') || (from ? '' : above);
      from = k + 4;
      if (m && elementOf(m[2]) && !elementOf(t[k])?.mass) {
        const text = before && isBreakText(before);
        if (!text && /^S\d$/.test(m[1])) labels = true;
        found.push(m); if (!text && m[1][0] === 'S') unsure.push({ line: i + 1, text: m[0], symbol: m[2] });
      // (the symbol joined to the last value of the row above, "12.171172H", is not a label)
      } else if (/\d\.\d+[A-Z][a-z]?$/.test(t[k])) bare++; else if (/\d/.test(t[k]) && !elementOf(t[k])?.mass) labels = true; else if (elementOf(t[k])) bare++;
    }
    if (t.length) above = t.join(' ');
  });
  const page = m => +m[1].replace('S', '');
  if (!found.length || bare < 5 * found.length || found.some((m, k) => k && page(m) <= page(found[k - 1])) || labels) return { map: new Map(), unsure: [] };
  return { map: new Map(found.map(m => [m[0], [m[1], m[2]]])), unsure };
}
// The text of a page break (the line of the publisher, the page number, the running title) joined to the row of an atom
// before or after it, with or without a space ("-1.458177S71", "0.512Supporting Information", "Supporting InformationN 0.43
// -3.15 -0.59", "... on 22 December 2026 S52N 0.43 -3.15 -0.59"): a space is put between them, and in a copy with one atom
// per line the text goes on a line of its own.
const ROW3 = `(?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{2,}){3}(?=\\s|$)`;
const reTitleSymbol = new RegExp(`((?:[Ss]upporting|SUPPORTING|[Ss]upplementary|SUPPLEMENTARY|[Ss]upplemental)\\s+(?:[Ii]nformation|INFORMATION|[Mm]aterials?|MATERIALS?))(?=[A-Z][a-z]?${ROW3})`, 'g');
const reValueBreak = new RegExp(`(\\d\\.\\d{2,})(?=(?:S\\d{1,4}(?:\\s|$)|(?:S\\d{1,4}\\s*)?(?:Electronic\\s+)?(?:Supporting|Supplementary|Supplemental)\\s+(?:Information|Materials?)))`, 'gi');
const reYearSymbol = new RegExp(`(\\son\\s.{0,24}\\b(?:19|20)\\d\\d)(?=[A-Z][a-z]?${ROW3})`, 'g');
const reRowStart = new RegExp(`[A-Z][a-z]?${ROW3}`, 'g');
const reOneRow = new RegExp(`^(.*?)((?:^|(?<=\\s))[A-Z][a-z]?${ROW3})(.*)$`);
export function splitPageText(lines) {
  const out = [], origin = [], cuts = [], { map: glued, unsure } = pageOnSymbol(lines);
  lines.forEach((line, i) => {
    // (a line of four atoms or more is a copy run on in one line: only spaces are put in)
    const long = (line.match(reRowStart) || []).length >= 4, text = /[a-z]{4}|\dS\d|^\s*S\d{2,4} {1,2}(?!S\s)[A-Z][a-z]?\s/i.test(line);
    let l = glued.size ? line.replace(/\S+/g, x => glued.has(x) ? glued.get(x).join(' ') : x) : line;
    if (text) l = l.replace(reTitleSymbol, '$1 ').replace(reYearSymbol, '$1 ');
    const spaced = text ? l.replace(reValueBreak, '$1 ') : l;
    const m = !long && (text || l !== line) ? reOneRow.exec(spaced) : null;
    if (m && (m[1].trim() || m[3].trim()) && isBreakText(m[1]) && isBreakText(m[3]) && (spaced !== line || /[A-Za-z]{4}|^\s*S\d{2,4} {1,2}$/.test(m[1]))) {
      cuts.push({ line: i + 1, text: line.trim() });
      for (const x of m.slice(1)) if (x.trim()) { out.push(x.trim()); origin.push(i); }
      return;
    }
    // the first atom at the end of the line of the title or the energy ("1b-01 Energy = -1114.27 a.u. C -2.41 -2.65 0.83"), with
    // the next atoms, bonded to it, on the lines below
    // (a short name without a word, "[2]2-" or "31,2", over four atoms or more; a serial number is not one)
    const h = !long ? reOneRow.exec(l) : null, word = h && /[A-Za-z]{3}|=/.test(h[1]);
    if (h && h[1].trim() && !/^[\d\s]+(?:[.):]\s*)?$/.test(h[1]) && !h[3].trim() && !isBreakText(h[1])) {
      const below = []; for (let j = i + 1; j < lines.length && below.length < 12; j++) { const q = reOneRow.exec(lines[j]); if (!q || q[1].trim()) break; below.push(q[2].trim().split(/\s+/)); if (q[3].trim()) break; }
      if (below.length >= (word ? 2 : 4) && [1, BOHR].some(f => bondedCount([h[2].trim().split(/\s+/)], below, f) === 1)) { cuts.push({ line: i + 1, text: line.trim() }); out.push(h[1].trim(), h[2].trim()); origin.push(i, i); return; }
    }
    // (two or three atoms on the line, columns of a page, with the page number at its end)
    const e = !long && spaced !== l && (line.match(reRowStart) || []).length ? /^(.*\d\.\d{2,}) (\S.*)$/.exec(spaced) : null;
    if (e && isBreakText(e[2])) { cuts.push({ line: i + 1, text: line.trim() }); out.push(e[1], e[2]); origin.push(i, i); return; }
    if (long) l = spaced;
    if (l !== line) cuts.push({ line: i + 1, text: long ? '' : line.trim() });
    out.push(l); origin.push(i);
  });
  return cuts.length ? { out, origin, cuts, unsure } : { out: lines, origin: lines.map((_, i) => i), cuts, unsure: [] };
}
const decimalsOf = x => { const m = /\.(\d+)$/.exec(x); return m ? m[1].length : 0; };
// The symbols from t[k] on with one or more names among them, and the values after them as all x, all y, all z (the end of the z may
// be missing where the copy ends: those rows keep two values and are not read). Each part must be bonded together, the first also
// to the atoms before it. Returns the rows of each part, or null.
function columnsWithNames(t, k, seen, unit) {
  const bare = x => /^[A-Z][a-z]?$/.test(x || ''), joined = bare(t[k + 1]) && bare(t[k + 2]) ? /^(S?\d{1,4})([A-Z][a-z]?)$/.exec(t[k]) : null, isSymbol = x => !/^[+\-\d.]/.test(x) && !!elementOf(x);
  const page = joined && elementOf(joined[2]) ? joined[1] : '', first = page ? joined[2] : isSymbol(t[k]) ? t[k] : null;
  if (!first || !isSymbol(t[k + 1] || '') || !isSymbol(t[k + 2] || '')) return null;
  const parts = [{ name: '', symbols: [first] }]; let j = k + 1, name = [], n = 1;
  for (; j < t.length && !reRunValue.test(t[j]); j++) {
    if (isSymbol(t[j])) { if (name.length) { parts.push({ name: name.join(' '), symbols: [] }); name = []; } parts[parts.length - 1].symbols.push(t[j]); n++; }
    else if (name.length < 4 && t[j].length <= 40) name.push(t[j]); else return null;
  }
  // (the year of the line of the publisher, "on 21 December 2026H H H", is no page number: read below)
  if (page && /^(?:January|February|March|April|May|June|July|August|September|October|November|December)$/.test(t[k - 1] || '')) return null;
  // (with no name and no page number the block is read below)
  if (name.length || n < 8 || (parts.length === 1 && !page)) return null;
  let v = 0; while (j + v < t.length && reRunValue.test(t[j + v])) v++;
  if (v !== 3 * n && !(v > 2 * n && v < 3 * n && j + v === t.length)) return null;
  let at = 0, atoms = 0;
  const groups = parts.map(p => ({ name: p.name, rows: p.symbols.map(s => { const c = at++, r = [s, t[j + c], t[j + n + c]]; if (2 * n + c < v) { r.push(t[j + 2 * n + c]); atoms++; } return r; }) }));
  for (const [s, g] of groups.entries()) {
    const full = g.rows.filter(r => r.length === 4);
    if (full.length && bondedCount(full, s ? [] : seen, unit) < 0.8 * full.length) return null;
  }
  return atoms >= 3 ? { number: page, groups, atoms, end: j + v } : null;
}
export function splitRunOnLines(lines, options) {
  const out = [], origin = [], runs = [], orders = [];
  // a line of atoms only after a split line goes on in the text order too (the next page of the same copy)
  let after = false;
  // the atoms read since the last title, also on the lines before in such a copy, and the unit in the text
  let seen = [], unit = options.unit === 'bohr' ? BOHR : 1;
  // the number of the last atom, in rows with one ("1 Zn x y z 2 C x y z ...")
  let last = 0;
  lines.forEach((line, i) => {
    // a minus sign that took the place of the space before a number ("C-1.27692 4.102757-0.33736")
    const t = line.trim().split(/\s+/).flatMap(x => {
      const p = /^(S\d{1,4})([\-\u2212]\d+\.\d.*)$/.exec(x);
      if (p && reGluedValues.test(p[2])) return [p[1], ...p[2].split(reBeforeMinus)];
      // the page number joined to the end of the last value of a page ("-2.00081300S65")
      const q = /^([\-\u2212]?\d+\.\d{2,})(S\d{1,4})$/.exec(x);
      if (q) return [q[1], q[2]];
      const m = reGluedSymbol.exec(x), y = m ? m[2] : x;
      const v = reGluedValues.test(y) ? y.split(reBeforeMinus) : [y];
      return m && elementOf(m[1]) ? [m[1], ...v] : m ? [x] : v;
    });
    // the year of the line of the publisher joined to the symbol of the next atom ("on 21 December 2026C 14.48 -7.97 -2.70")
    for (let k = t.length - 4; k >= 0; k--) {
      const m = /^(.*\d{4})([A-Z][a-z]?)$/.exec(t[k]);
      if (m && elementOf(m[2]) && [1, 2, 3].every(c => reRunValue.test(t[k + c]))) t.splice(k, 1, m[1], m[2]);
    }
    // the symbol of a row copied before all others of its page, joined to the year ("... 2026C O H H x1 y1 z1 x2 y2 z2 x3 y3 z3 ..."), and
    // the only row of the page without a symbol ("N x y z x y z N x y z"): put back there when the atom is bonded to those around it
    for (let k = 1; k + 4 < t.length; k++) {
      const m = /^((?:19|20)\d\d)([A-Z][a-z]?)$/.exec(t[k]); if (!m || !elementOf(m[2]) || !/^[A-Z][a-z]{2,8}\.?$/.test(t[k - 1])) continue;
      const symbol = j => j < t.length && !/^[+\-\d.]/.test(t[j]) && !!elementOf(t[j]), values = j => { let v = 0; while (reRunValue.test(t[j + v] || '')) v++; return v; };
      let n = 0; while (symbol(k + 1 + n)) n++;
      if (!n || values(k + 1 + n) !== 3 * n) continue;
      const rows = []; for (let j = k + 1 + 4 * n; j < t.length && !/^Downloaded$/.test(t[j]); j++) if (symbol(j) && !symbol(j - 1)) { const v = values(j + 1); if (v === 3 || v === 6) rows.push({ j, v }); }
      const wide = rows.filter(r => r.v === 6); if (wide.length !== 1) continue;
      const at = rows.indexOf(wide[0]), { j } = wide[0], near = rows.slice(Math.max(0, at - 12), at + 13).map(r => t.slice(r.j, r.j + 4));
      if (bondedCount([[m[2], ...t.slice(j + 4, j + 7)]], near, options.unit === 'bohr' ? BOHR : 1) === 1) { t[k] = m[1]; t.splice(j + 4, 0, m[2]); }
    }
    // the page number inside a row ("C -0.177 S6 3.262 8.229 C H C ..."): after the row, when exactly the values missing follow it
    for (let k = 0; k + 4 < t.length; k++) {
      if (/^[+\-\d.]/.test(t[k]) || !elementOf(t[k]) || !reRunValue.test(t[k + 1])) continue;
      const p = [2, 3].map(c => k + c).find(c => /^S\d{1,4}$/.test(t[c]));
      if (!p || (p === k + 3 && !reRunValue.test(t[k + 2]))) continue;
      let v = 0; while (v < 3 && reRunValue.test(t[p + 1 + v] || '')) v++;
      if (v === k + 4 - p && (p + 1 + v === t.length || !/^[+\-\d.]/.test(t[p + 1 + v]))) t.splice(k + 4, 0, ...t.splice(p, 1));
    }
    const isGroup = k => k + 3 < t.length && !/^[+\-\d.]/.test(t[k]) && !!elementOf(t[k]) && [1, 2, 3].every(c => reRunValue.test(t[k + c]));
    // (a row of a table of several structures side by side has 6, 9, ... values: "C x1 y1 z1 x2 y2 z2")
    const width = k => { let n = 0; while (k + 1 + n < t.length && reRunValue.test(t[k + 1 + n])) n++; return n >= 6 && n % 3 === 0 ? n : 3; };
    // a group with the number of the atom before the symbol: 1 (when 2 follows this group), or the one after the last
    const isNumbered = k => /^\d{1,4}$/.test(t[k]) && isGroup(k + 1) && width(k + 1) === 3 &&
      (last && +t[k] === last + 1 || (t[k] === '1' && [5, 6, 7].some(c => t[k + c] === '2' && isGroup(k + c + 1))));
    // the pieces: names (text before a group), groups, and page numbers between groups
    if (!after && line.trim()) { seen = []; last = 0; }
    const pieces = []; let head = [], groups = 0, numbered = 0, wide = 0, cells = 0, block = false, k = 0;
    // a long text before a group is a paragraph or a heading followed by the name: the last word goes on a line of its own
    const flush = () => {
      // the page number and the running title at a page break ("S70Supporting Information") go on a line of their own
      // (the atoms before a name belong to another structure: they do not decide how the values after it are read)
      if (head.length && !isBreakText(head.join(' '))) {
        seen.length = 0;
        const u = options.unit === 'bohr' || options.unit === 'angstrom' ? null : unitOf(head.join(' '));
        if (u) unit = u === 'bohr' ? BOHR : 1;
      }
      // a broken row before the text of a page break ("O 1.74 3.12 447278 -1.46 S71Supporting Information"): each on its line
      if (head.length >= 3 && elementOf(head[0])) {
        let c = 1; while (c < head.length && isNum(head[c])) c++;
        const text = head.slice(c).join(' ');
        if (c >= 3 && /[A-Za-z]/.test(text) && isBreakText(text)) { pieces.push(head.slice(0, c).join(' '), text); head = []; return; }
      }
      // the output file and its energies ("6) XYZ Coordinates 2.log SCF (B3PW91) = -3898.52 E(SCF)+ZPE(0 K)= ...")
      const file = /^(?:(.*\S)\s+)?(\S+\.(?:log|out))\s+((?:SCF|HF|E)\b[^=]{0,30}=.*)$/i.exec(head.join(' '));
      if (file) { if (file[1]) pieces.push(file[1]); pieces.push(file[2], file[3]); head = []; return; }
      const run = reRunTitleStart.exec(head.join(' '));
      if (run) { pieces.push(run[0]); head = head.join(' ').slice(run[0].length).split(' ').filter(Boolean); return flush(); }
      // a rule of dashes ("-----") ends a line of the text before it, and the text after it starts a new one
      const d = head.findIndex(w => /^[-=_]{5,}$/.test(w));
      if (d >= 0) { const rest = head.slice(d + 1); head = head.slice(0, d); if (head.length) flushOne(); pieces.push('-----'); head = rest; return flush(); }
      // the charge and multiplicity at the end ("... Symbolic Z-matrix: Charge = 0 Multiplicity = 1") go on a line of their own
      // (or before other text, such as an energy: "TS1 Charge = 0 Multiplicity = 3 E= -230.5")
      const cm = /^(.*?)\s*((?:charge|電荷)\s*[=:：]?\s*[+\-−]?\d{1,2}[+\-−]?[,;、]?\s*(?:(?:spin\s+)?mult(?:iplicity)?\.?|多重度)\s*[=:：]?\s*\d{1,2})(?:[,;、]?\s+(\S.*))?$/i.exec(head.join(' '));
      if (cm) { head = cm[1] ? cm[1].split(' ') : []; if (head.length) flush(); pieces.push(cm[2]); head = cm[3] ? cm[3].split(' ') : []; if (head.length) flush(); return; }
      const th = reThermo.exec(head.join(' '));
      if (th && /[A-Za-z]/.test(th[1]) && !/[=:：]|\d\.\d{3}/.test(th[1])) { head = th[1].split(' '); flush(); pieces.push(th[2]); head = []; return; }
      // energies at the end ("Compound 3 E= -3368.74 G correction = 0.38 D3(0) correction= -0.004") go on a line of their own
      const en = head.length ? reRunEnergies.exec(head.join(' ')) : null;
      if (en) { head = en[1] ? en[1].split(' ') : []; if (head.length) flush(); pieces.push(en[2]); head = []; return; }
      flushOne();
    };
    const flushOne = () => {
      // the column headings at the end ("... hartree). Atomic Coordinates (Angstroms) Name X Y Z") go on a line of their own
      // the general heading, whole ("27 Final structure in terms of initial Cartesian coordinates:": the name is before it)
      const g = reGeneralHead.exec(head.join(' '));
      if (g) { head = g[1] ? g[1].split(' ') : []; if (head.length) flushOne(); pieces.push(g[2]); head = []; return; }
      // a name of one word with a digit and the number of the page ("2a Page 13 C x y z": the name is the last line of its page):
      // on lines of their own, as together they would be a running head
      if (head.length >= 3 && head.length <= 5 && /[A-Za-z]/.test(head[0]) && reCellName.test(head[0]) && /^(?:page|p\.)\s+S?-?\d{1,4}(?:\s*(?:\/|of)\s*S?\d{1,4})?$/i.test(head.slice(1).join(' '))) {
        pieces.push(head[0], head.slice(1).join(' ')); head = []; return;
      }
      let c = head.length; while (c > 0 && reHeadWord.test(head[c - 1])) c--;
      // (column headings only: "No. Atom Cartesian coordinates 1 O x y z")
      if (!c && head.length >= 3) { pieces.push(head.join(' ')); head = []; return; }
      if (c > 0 && head.length - c >= 3 && ['x', 'y', 'z'].every(a => head.slice(c).some(w => w.toLowerCase() === a))) {
        pieces.push(head.slice(0, c).join(' '), head.slice(c).join(' ')); head = []; return;
      }
      // (not the column headings of a table: "Atom X (Å) Y (Å) Z (Å)")
      // (not the line of the publisher, whose last word may be the page number joined to the year: "... 2026S21")
      // the name keeps a note in parentheses after it ("TS7b (-178.93 i cm-1)"): the word before the "(" starts the name
      let cut = head.length - 1;
      if (/\)$/.test(head[cut] || '') && !head[cut].includes('(')) { const o = head.findLastIndex(w => w.includes('(')); if (o >= 0) cut = Math.max(0, o - 1); }
      if (head.length > 3 && !reAxisHead.test(head[head.length - 1]) && !/^[XYZ]$/i.test(head[head.length - 1]) && !reDownloaded.test(head.join(' '))) pieces.push(...(cut > 0 ? [head.slice(0, cut).join(' ')] : []), head.slice(cut).join(' '));
      else if (head.length) pieces.push(head.join(' '));
      head = [];
    };
    // In a long line, what each token is, for the two scans below that would start again at every token of a long run of
    // symbols: from each token on, the first that is no symbol (symEnd), the first value (valAt) and the first that is
    // neither (otherAt). Made when first asked for, and again after the tokens were changed.
    const long = t.length > 64; let kinds = null;
    const kindsOf = () => {
      if (kinds) return kinds;
      const n = t.length, symEnd = new Int32Array(n + 2).fill(n), valAt = new Int32Array(n + 2).fill(n), otherAt = new Int32Array(n + 2).fill(n);
      for (let x = n - 1; x >= 0; x--) {
        const val = reRunValue.test(t[x]), sym = !/^[+\-\d.]/.test(t[x]) && !!elementOf(t[x]);
        symEnd[x] = sym ? symEnd[x + 1] : x; valAt[x] = val ? x : valAt[x + 1]; otherAt[x] = !val && !sym ? x : otherAt[x + 1];
      }
      return (kinds = { symEnd, valAt, otherAt });
    };
    while (k < t.length) {
      if (isNumbered(k)) {
        flush(); last = +t[k];
        // (the last digits of the value set apart stay on the row: "8 H -2.35601 2.00297 -0.104 62 9 C ...")
        const cut = /^\d{1,7}$/.test(t[k + 5] || '') && decimalsOf(t[k + 2]) === decimalsOf(t[k + 3]) && decimalsOf(t[k + 4]) + t[k + 5].length === decimalsOf(t[k + 2])
          && (k + 6 >= t.length || (+t[k + 6] === last + 1 && isGroup(k + 7))) ? 1 : 0;
        pieces.push(t.slice(k, k + 5 + cut).join(' ')); seen.push(t.slice(k + 1, k + 5)); groups++; cells++; numbered++; k += 5 + cut; continue;
      }
      // the rest of a page copied column by column, with the name of the next structure among the symbols ("5N P C C ... 3PN Fe C
      // N ..., then all x, all y and all z"; the page number may be joined to the first symbol)
      // (in a long line only where a name and values follow the symbols, or a page number is joined to the first: nothing is read elsewhere)
      const K = long ? kindsOf() : null;
      const page = !K || /^S?\d/.test(t[k]) || (K.valAt[k + 1] < t.length && K.otherAt[k + 1] < K.valAt[k + 1]) ? columnsWithNames(t, k, seen, unit) : null;
      if (page) {
        flush(); if (page.number) pieces.push(page.number);
        for (const [s, g] of page.groups.entries()) {
          if (s) { pieces.push(g.name); seen.length = 0; }
          for (const r of g.rows) { pieces.push(r.join(' ')); if (r.length === 4) { seen.push(r); groups++; cells++; } }
        }
        orders.push({ line: i + 1, atoms: page.atoms, by: 'column' }); block = true; k = page.end; continue;
      }
      // a table copied column by column into the line ("H H H x1 x2 x3 y1 y2 y3 z1 z2 z3", the rows of a page after the
      // line of the publisher, whose year may take the first symbol: "2026H"): a line of the symbols and one of each axis
      let n = 0;
      if (K) n = K.symEnd[k] - k; else while (k + n < t.length && !/^[+\-\d.]/.test(t[k + n]) && elementOf(t[k + n])) n++;
      if (n >= 3) {
        // (the page number may come between two columns of values: "y1 ... yn S47 z1 ... zn")
        const runAt = j => { let r = 0; while (j + r < t.length && reRunValue.test(t[j + r])) r++; return r; };
        let v = runAt(k + n), page = -1;
        if (v && /^S\d{1,4}$/.test(t[k + n + v] || '')) {
          const w = runAt(k + n + v + 1), fits = m => v + w === 3 * m && v % m === 0;
          if (w && (fits(n) || fits(n + 1))) { page = k + n + v; v += w; }
        }
        // (the page number between the symbols and the values, "O C H S16 x1 y1 z1 ...", is no sulfur atom)
        if (n > 3 && v === 3 * (n - 1) && /^S\d{1,4}$/.test(t[k + n - 1]) && !t.slice(k, k + n - 1).some(x => /\d/.test(x))) { flush(); pieces.push(t[k + n - 1]); t.splice(k + n - 1, 1); n--; kinds = null; }
        const glued = head.length && v === 3 * (n + 1) ? /^(.*\d)([A-Z][a-z]?)$/.exec(head[head.length - 1]) : null;
        if (glued && elementOf(glued[2])) { head[head.length - 1] = glued[1]; k--; t[k] = glued[2]; n++; kinds = null; }
        if (v === 3 * n && page >= 0) { t.splice(page, 1); kinds = null; }
        if (v === 3 * n) {
          flush();
          // (or the symbols, then x y z of each row in turn, as Chrome copies some pages: the order whose atoms are bonded
          // to more atoms is taken)
          const syms = t.slice(k, k + n), vals = t.slice(k + n, k + 4 * n);
          const byRow = syms.map((e, i) => [e, ...vals.slice(3 * i, 3 * i + 3)]), byColumn = syms.map((e, i) => [e, vals[i], vals[n + i], vals[2 * n + i]]);
          // (three atoms by columns are put in rows here too: a block of 3 x 3 values is not read as columns later, and
          // only when the atoms are bonded, as other tables have three symbols and nine values too)
          const inRows = bondedCount(byRow, seen, unit), inColumns = bondedCount(byColumn, seen, unit), rowsFirst = inRows > inColumns;
          if (rowsFirst || (n === 3 && inColumns > 0)) {
            for (const r of rowsFirst ? byRow : byColumn) { pieces.push(r.join(' ')); seen.push(r); }
            orders.push({ line: i + 1, atoms: n, by: rowsFirst ? 'row' : 'column' });
            groups += n; cells += n; block = true; k += 4 * n; continue;
          }
          pieces.push(syms.join(' '));
          for (let c = 0; c < 3; c++) pieces.push(t.slice(k + n + c * n, k + 2 * n + c * n).join(' '));
          seen.push(...byColumn);
          groups += n; cells += 4; block = true; k += 4 * n; continue;
        }
      }
      // two rows set on each other in the copy, both symbols before both sets of x, y, z ("C C 0.3215 11.6222 15.5869 0.2950 14.4170
      // 15.7058" among rows of one atom each): each atom with its x, y, z, when both are bonded to atoms around
      if (n === 2 && groups >= 3 && !head.length && [0, 1, 2, 3, 4, 5].every(c => reRunValue.test(t[k + 2 + c] || '')) && !reRunValue.test(t[k + 8] || '')) {
        const v = t.slice(k + 2, k + 8), next = []; for (let j = k + 8; next.length < 12 && isGroup(j); j += 4) next.push(t.slice(j, j + 4));
        const near = [...seen, ...next], byRow = [[t[k], ...v.slice(0, 3)], [t[k + 1], ...v.slice(3)]];
        if (bondedCount(byRow, near, unit) === 2) {
          for (const r of byRow) { pieces.push(r.join(' ')); seen.push(r); }
          orders.push({ line: i + 1, atoms: 2, by: 'row' }); groups += 2; cells += 2; k += 8; continue;
        }
      }
      if (isGroup(k)) { const n = width(k); flush(); pieces.push(t.slice(k, k + 1 + n).join(' ')); if (n === 3) seen.push(t.slice(k, k + 4)); groups++; cells++; if (n > 3) wide++; k += 1 + n; continue; }
      // (a page number and the number of pages, "149 / 279", is one page number)
      if (groups && !head.length && /^\d{1,4}$/.test(t[k]) && /^(?:\/|of)$/i.test(t[k + 1] || '') && /^\d{1,4}$/.test(t[k + 2] || '')) { pieces.push(t.slice(k, k + 3).join(' ')); k += 3; continue; }
      if (groups && !head.length && rePageJunk.test(t[k])) { pieces.push(t[k]); k++; continue; }
      head.push(t[k]); k++;
    }
    flush();
    // only a line with a name or a page number among the atoms is split (a line of atoms only is a run-on line or a row
    // of a wide table, read as such later), and not when the columns are to be split
    const text = pieces.length > cells, only = groups > 0 && !text;
    if (!line.trim() || (!groups && t.length <= 3 && rePageJunk.test(line.trim()))) { out.push(line); origin.push(i); return; }
    // (three rows of a table of several structures side by side, or a table copied column by column, are enough)
    if (!(after && only) && (options.columns === 'split' || groups < (wide === groups || block || numbered === groups ? 3 : 10) || (!text && numbered < groups) || pieces.length > 2 * groups)) { after = false; out.push(line); origin.push(i); while (orders.length && orders[orders.length - 1].line === i + 1) orders.pop(); return; }
    after = true;
    for (const p of pieces) { out.push(p); origin.push(i); }
    runs.push({ line: i + 1, atoms: groups });
  });
  return { out, origin, runs, orders };
}

// A Gaussian table of center number, atomic number and X, Y, Z copied into one line ("Center Number Atomic Number X Y Z
// Center Number ... 1 6 x y z 25 8 x y z 2 6 x y z ...", two columns of a page side by side, as Chrome copies a table),
// the spaces before minus signs lost too ("25 8-3.054982 1.919637-1.072579"): eight or more such rows on a line are
// put on lines of their own, in the order of the center numbers when they are 1 to n (a new table starts at 1).
// The text before each table stays on a line of its own (the column headings on one before it only when they give a unit);
// text between its rows goes after.
export const reGluedMinus = new RegExp(`^(?:\\d{1,3}|[-${MINUS_CLASS}]?\\d+\\.\\d{3,})(?:[-${MINUS_CLASS}]\\d+\\.\\d{3,})+$`);
const reCenterHeads = /\s((?:Center|Centre)\s+Number\b.*)$/i;
export function splitCenterRows(lines) {
  const out = [], origin = [], gaps = []; let rows = 0, line = 0;
  lines.forEach((l, i) => {
    const raw = l.trim().split(/\s+/);
    if (raw.length < 40) { out.push(l); origin.push(i); return; }
    const t = raw.flatMap(w => { const g = /^([+\-\u2212]?\d+\.\d{2,})(S\d{1,4})$/.exec(w); return g ? [g[1], g[2]] : [w]; })
      .flatMap(w => reGluedMinus.test(w) ? w.split(new RegExp(`(?=[-${MINUS_CLASS}]\\d)`)) : [w]);
    const tables = [];
    // (a center number still missing in the rows so far, or the one after the highest: the columns of a page may take turns)
    const nextOf = (rows, c) => { const have = (rows || []).map(r => +r[0]); return have.length >= 4 && !have.includes(c) && c <= Math.max(...have) + 1; };
    const isRow = k => k + 4 < t.length && /^\d{1,5}$/.test(t[k]) && /^\d{1,3}$/.test(t[k + 1]) && +t[k + 1] >= 1 && +t[k + 1] <= 118 && [2, 3, 4].every(c => reCenterValue.test(t[k + c]) || t[k + c] === '0') && [2, 3, 4].filter(c => t[k + c] !== '0').length >= 2
      // (a value after them: a row with the atomic type, "8 1 0 x y z")
      // (but the last row of a table may have the values of other text after it)
      && (!reCenterValue.test(t[k + 5] || '') || (t[k + 2] !== '0' && nextOf(tables[tables.length - 1]?.rows, +t[k])));
    // each table keeps the text before it (its heading) and the text between its rows (a page line), put after its rows
    let pend = [], k = 0;
    while (k < t.length) {
      if (isRow(k)) {
        const r = t.slice(k, k + 5);
        if (!tables.length || +r[0] === 1) { tables.push({ head: pend, rows: [], inner: [] }); pend = []; }
        const x = tables[tables.length - 1];
        x.inner.push(...pend); pend = []; x.rows.push(r); k += 5; continue;
      }
      pend.push(t[k]); k++;
    }
    const n = tables.reduce((s, x) => s + x.rows.length, 0);
    if (n < 8 || tables.some(x => x.rows.length < 4 || new Set(x.rows.map(r => r[0])).size < x.rows.length)) { out.push(l); origin.push(i); return; }
    const put = text => { if (text) { out.push(text); origin.push(i); } };
    for (const x of tables) {
      if (x !== tables[0]) { out.push(''); origin.push(i); }
      // (the column headings stay, on a line before the title, when they give the unit: "X (Bohr) Y (Bohr) Z (Bohr)")
      const h = x.head.join(' '), m = reCenterHeads.exec(' ' + h);
      if (m && unitOf(m[1])) put(m[1]);
      put(m ? h.slice(0, Math.max(0, m.index - 1)) : h);
      const sorted = [...x.rows].sort((a, b) => a[0] - b[0]), have = new Set(sorted.map(r => +r[0])), missing = [];
      for (let c = 1; c < +sorted[sorted.length - 1][0] && missing.length < 50; c++) if (!have.has(c)) missing.push(c);
      if (missing.length) gaps.push({ line: i + 1, text: missing.join(', ') });
      for (const r of sorted) put([...r.slice(0, 2), ...r.slice(2).map(v => v === '0' ? '0.0' : v)].join(' '));
      put(x.inner.join(' '));
    }
    put(pend.join(' '));
    if (!rows) line = i + 1;
    rows += n;
  });
  return rows ? { out, origin, rows, line, gaps } : { out: lines, origin: lines.map((_, i) => i), rows, line, gaps };
}

// A table of several structures side by side with one column of elements ("Atom 1a_C1 1a_C2 ⏎ X (Å) Y (Å) Z (Å) X (Å) Y (Å)
// Z (Å) ⏎ C x1 y1 z1 x2 y2 z2", conformers of a compound): three rows or more of a symbol and 6, 9, ... values with a
// point, where the values of each set of X, Y, Z columns place the atoms as a molecule, are put on lines of their own,
// one structure after another, before reading. A structure is named by the names in the column headings when there is
// one for each set (else "(1)", "(2)", ...). Page lines between the rows (a page number, a line of the publisher) are
// left out; a heading of another table ends the rows.
const reAxisHead = /^\(?(?:[\u00C5\u212B]|A|angstroms?|bohrs?|a\.?u\.?)\)?$/i;
export const NAME_MARK = 'column-structure-';
// k names with a note in parentheses each, in one line ("CHPB-1 (anti-trans-1) CHPB-2 (syn-trans-1)"), or []
const withNotes = (words, k) => {
  const w = words.length / k, parts = Number.isInteger(w) && w >= 2 && w <= 4 ? Array.from({ length: k }, (_, c) => words.slice(c * w, c * w + w)) : [];
  return parts.every(p => !/^\(/.test(p[0]) && p.slice(1).every(x => /^\([^()]+\)$/.test(x))) ? parts.map(p => p.join(' ')) : [];
};
export function splitStructureColumns(lines) {
  const t = lines.map(l => { const r = l.trim().split(/\s+/).filter(Boolean); return r.length > 1 && elementOf(r[0]) ? r.flatMap(x => reGluedValues.test(x) ? x.split(reBeforeMinus).filter(Boolean) : [x]) : r; });
  const decimals = r => r.filter(x => /\d\.\d|^[+\-−]?\.\d/.test(x)).length;
  // (a value may be the integer 0, not most of them)
  const width = r => r.length >= 7 && (r.length - 1) % 3 === 0 && !/^[+\-\d.]/.test(r[0]) && !!elementOf(r[0]) && r.slice(1).every(x => reRunValue.test(x)) && decimals(r) >= (r.length - 1) / 2 ? (r.length - 1) / 3 : 0;
  const atomRow = r => r.length >= 4 && !/^[+\-\d.]/.test(r[0]) && !!elementOf(r[0]) && decimals(r) >= 2;
  // rows of one structure that make a molecule of their own, not bonded to the atoms of any set of the rows of a table
  const isOwn = (list, rows, k) => {
    const own = list.map(r => atom(elementOf(r[0]), r.slice(1, 4)));
    return list.every(r => r.length === 4 && r.slice(1).every(isNum)) && looksMolecule(own)
      && Array.from({ length: k }, (_, c) => rows.map(r => atom(elementOf(r[0]), r.slice(1 + 3 * c, 4 + 3 * c)))).every(set => !joinsOn(set, own));
  };
  const heading = r => /^table\b/i.test(r[0] || '') || r.filter(x => /^[XYZ]$/i.test(x)).length >= 2;
  // a number on a line of its own next to a page number of another form ("51", "S31"), between two rows of atoms, is the name of
  // the next structure, not a page number (nor the number of its atoms)
  const isNumberName = i => {
    if (t[i].length !== 1 || !/^[1-9]\d{0,2}[a-z]?$/.test(t[i][0])) return false;
    let a = i - 1, b = i + 1, page = 0;
    while (a >= 0 && i - a < 5 && (!t[a].length || isPage(t[a]))) page += isPage(t[a--]);
    while (b < lines.length && b - i < 5 && (!t[b].length || isPage(t[b]))) page += isPage(t[b++]);
    if (page !== 1 || !(a >= 0 && atomRow(t[a]) && t[a].length === 4) || !(b < lines.length && atomRow(t[b]) && t[b].length === 4)) return false;
    let n = b; while (n < lines.length && atomRow(t[n])) n++;
    return n - b >= 3 && n - b !== +t[i][0];
  };
  const isPage = r => r.length === 1 && /^S\d{1,3}$/.test(r[0]) ? 1 : 0;
  const out = [], origin = [], tables = [], partial = [], skipped = [], labels = [];
  for (let i = 0; i < lines.length;) {
    const k = width(t[i]);
    if (!k && isNumberName(i)) { labels.push(t[i][0]); out.push(`${NAME_MARK}${labels.length}`); origin.push(i); i++; continue; }
    if (!k) { out.push(lines[i]); origin.push(i); i++; continue; }
    // (a row of another width right above or among the rows: the values of one set are missing, and which one is not known)
    let up = i, down = i; while (up > 0 && atomRow(t[up - 1]) && !width(t[up - 1])) up--;
    while (down < lines.length && width(t[down]) === k) down++;
    const ownBefore = up < i && isOwn(t.slice(up, i), t.slice(i, down), k);
    const rows = [i], text = []; let ownNext = 0, end = i + 1, damaged = i > 0 && atomRow(t[i - 1]) && !ownBefore;
    for (let j = i + 1; j < lines.length;) {
      if (width(t[j]) === k) { rows.push(j); j++; end = j; continue; }
      // (up to four lines of text and some empty lines)
      // (a heading of the next table ends the rows: "Atom conf3 conf4", or a name for each set, "conf3 conf4")
      const next = r => /^(?:atoms?|elements?|symbols?|labels?)$/i.test(r[0] || '') || (r.length === k && !isBreakText(r.join(' ')) && r.every(x => !reRunValue.test(x)));
      let m = j, n = 0; while (m < lines.length && m - j < 12 && !width(t[m]) && !atomRow(t[m]) && !heading(t[m]) && !next(t[m]) && (t[m].length ? ++n : 0) <= 4) m++;
      if (m < lines.length && atomRow(t[m]) && !width(t[m]) && lines.slice(j, m).every(isBreakText)) {
        // (a molecule of its own, not bonded to the atoms of any of the sets, is the next structure)
        let e = m; while (e < lines.length && atomRow(t[e]) && !width(t[e])) e++;
        if (isOwn(t.slice(m, e), rows.map(n => t[n]), k)) { ownNext = m; for (let q = j; q < m; q++) if (t[q].length) text.push(q); break; }
        damaged = true; end = m; while (end < lines.length && atomRow(t[end])) end++; break; }
      if (m > j && m < lines.length && width(t[m]) === k) { for (let q = j; q < m; q++) if (t[q].length) text.push(q); j = m; continue; }
      break;
    }
    const setsOf = list => Array.from({ length: k }, (_, c) => list.map(n => atom(elementOf(t[n][0]), t[n].slice(1 + 3 * c, 4 + 3 * c))));
    // (two or more tables of the same width with only empty lines or page lines between them: each is read on its own when
    // every part is a set of molecules)
    if (!damaged && !setsOf(rows).every(looksMolecule)) {
      const gaps = rows.flatMap((n, q) => (q && n > rows[q - 1] + 1 ? [q] : [])), good = new Map();
      const part = (a, b) => b - a >= 3 && setsOf(rows.slice(a, b)).every(looksMolecule);
      const cutAt = a => {
        if (good.has(a)) return good.get(a);
        const next = [rows.length, ...gaps.filter(g => g > a).reverse()].find(g => part(a, g) && (g === rows.length || cutAt(g)));
        good.set(a, next); return next;
      };
      const first = gaps.length && gaps.length <= 20 ? cutAt(0) : 0;
      if (first && first < rows.length) {
        ownNext = rows[first]; rows.length = first;
        const kept = text.filter(n => n < ownNext); text.length = 0; text.push(...kept);
      }
    }
    const sets = setsOf(rows);
    // the lines above the rows, up to the atoms of another structure: a number of atoms of the rows (an XYZ block, whose other
    // columns are not coordinates), a heading of forces or velocities, a unit, a charge and multiplicity
    const above = []; for (let n = i - 1; n >= 0 && i - n <= 12 && above.length < 6 && !atomRow(t[n]); n--) if (t[n].length) above.push(n);
    const xyz = above.length > 0 && above.slice(0, 2).some(n => t[n].length === 1 && t[n][0] === String(rows.length));
    const other = above.slice(0, 3).some(n => reOtherWord.test(lines[n].replace(reMethodWord, ' ')) || /\bF[xyz]\b/.test(lines[n]));
    // (not rows of one element: "D0 10.313 10.434 0.121 10.238 10.373 0.135", a table of the energies of states)
    const molecules = !other && !xyz && new Set(rows.map(n => elementOf(t[n][0]).z)).size >= 2 && sets.every(looksMolecule);
    if (damaged || rows.length < 3 || !molecules) {
      // (all rows are passed on together: the rows after the first are not a table of their own)
      if (damaged && rows.length >= 3 && !other && !xyz && new Set(rows.map(n => elementOf(t[n][0]).z)).size >= 2) partial.push(i + 1);
      const upTo = damaged || xyz || other ? end : i + 1;
      for (; i < upTo; i++) { out.push(lines[i]); origin.push(i); }
      continue;
    }
    skipped.push(...text.map(n => n + 1));
    const repeat = [];
    for (const n of above) { const cm = chargeMultOf(lines[n]); if (cm && cm.charge != null) repeat.unshift([`Charge = ${cm.charge}${cm.mult != null ? ` Multiplicity = ${cm.mult}` : ''}`, n]); else if (/^[+-]?\d\s+[1-9]$/.test(lines[n].trim()) || unitOf(lines[n])) repeat.unshift([lines[n], n]); }
    // the names in the column headings above the rows
    const names = [];
    for (let n = i - 1, seen = 0; n >= 0 && seen < 3; n--) {
      if (!t[n].length) continue;
      seen++;
      // (a line of the names alone, one for each set, above "Atom" and the axes)
      // (the title of the table before "Atom" on the same line, in a copy without line breaks)
      const a = t[n].findIndex(x => /^atoms?$/i.test(x)), r = a > 0 ? t[n].slice(a) : t[n];
      const axes = r.filter(x => /^[XYZ]$/i.test(x)).length >= 2;
      if (!axes && !/^atoms?$/i.test(r[0])) { if (!names.length) names.push(...(r.length === k ? r : withNotes(r, k))); break; }
      names.unshift(...r.filter(x => !/^(?:atoms?|elements?|symbols?|no\.?|#|[XYZ]|[XYZ]\/.*)$/i.test(x) && !reAxisHead.test(x) && !/^\(.*\)$/.test(x)));
    }
    if (ownBefore) { out.push(''); origin.push(i); }
    for (let c = 0; c < k; c++) {
      // (the unit and the charge above the table hold for each structure)
      if (c) { out.push(''); origin.push(rows[0]); for (const [x, n] of repeat) { out.push(x); origin.push(n); } }
      // (a name such as "2" or "S1" would be read as a number of atoms or a page number: a word stands for it until the end)
      const name = names.length === k ? names[c] : `(${c + 1})`, plain = !/^\d+$/.test(name) && !rePageJunk.test(name);
      if (!plain) labels.push(name);
      out.push(plain ? name : `${NAME_MARK}${labels.length}`); origin.push(rows[0]);
      for (const n of rows) { out.push(t[n].slice(0, 1).concat(t[n].slice(1 + 3 * c, 4 + 3 * c)).join(' ')); origin.push(n); }
    }
    if (ownNext) { out.push(''); origin.push(rows[rows.length - 1]); }
    tables.push({ line: i + 1, structures: k });
    // (the page number before the next structure is left out: it would join the two)
    i = ownNext || rows[rows.length - 1] + 1;
  }
  return { out, origin, tables, partial, skipped, labels };
}

// Rows of atomic number, x, y, z ("6 0.102 3.663 -0.998") whose line breaks were lost or moved by the copy: a whole page or
// structure in one line, a break before each minus sign ("1" / "-2.344 1.526 2.639"), or one value per line; the line of
// the publisher and the page number may stand between any two values. The text is read as one stream of tokens and each
// atom is put on a line of its own. Done only for three or more atoms in a row that are a molecule, and not when each atom
// is on its own line already or when the lines hold the same number of atoms (structures side by side).
export const reDownloadedInside = new RegExp(reDownloaded.source.slice(1).replace(/\(\?:\\b\|\(\?=S\\d\)\)$/, ''), 'g');
export const reZValue = new RegExp(`^[+\\-${MINUS_CLASS}]?\\d*\\.\\d{3,}$`), reZ = /^(?:[1-9]\d?|10\d|11[0-8])$/;
export const reBreakStart = /^(?:S?\d{1,4}|SI?-?\d{0,4}|Downloaded|Published|Supporting|Supplementary|Supplemental|Electronic|Page|p\.|[-–—])$/i;
// The text before such rows ([text, line] each), whose lines may be cut in the same way ("E=" / "-4390.10 a.u. G=" /
// "-4389.04 a.u" / "Atom" / "X" / "Y" / "Z"): the column headings, the energies and the title each on one line.
// Only the last lines are looked at (20 with text, below the last row of numbers): the structures before them stay as they are.
// (a row of numbers: three numbers in a row, whole or not, "O 0 0 0", or one value per line)
const reThreeValues = new RegExp(`(?:^|[\\s,])(?:[+\\-${MINUS_CLASS}]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eEdD][+\\-]?\\d+)?(?:[\\s,]+|$)){3}`), reOneValue = new RegExp(`^\\s*[+\\-${MINUS_CLASS}]?\\d*\\.\\d+\\s*$`);
export function headLines(whole) {
  let from = whole.length; const isRow = k => reThreeValues.test(whole[k][0]) || (k > 0 && reOneValue.test(whole[k][0]) && reOneValue.test(whole[k - 1][0]));
  for (let n = 0; from > 0 && n < 20 && !isRow(from - 1); from--) if (whole[from - 1][0].trim()) n++;
  while (from < whole.length && !whole[from][0].trim()) from++;
  const list = whole.slice(from), all = list.filter(x => x[0].trim()), isPage = x => isBreakText(x[0]) && !/^\s*\d\s*$/.test(x[0]);
  if (!all.length) return whole;
  // (the text of a page break near the rows goes before the title)
  const kept = [...all.filter(isPage), ...all.filter(x => !isPage(x))];
  const take = n => { const p = kept.splice(kept.length - n, n); return [p.map(x => x[0].trim()).join(' '), p[0][1]]; };
  const words = x => x.trim().split(/\s+/), tail = [];
  // the column headings, at the end of the last line or on lines of their own
  let n = 0; while (n < kept.length && n < 8 && words(kept[kept.length - 1 - n][0]).every(w => reHeadWord.test(w))) n++;
  if (n) tail.unshift(take(n));
  else {
    const w = words(kept[kept.length - 1][0]); let c = w.length; while (c > 0 && reHeadWord.test(w[c - 1])) c--;
    // (the unit of the energy before them stays with it: "G= -4389.04 a.u Cartesian coordinates Atom X Y Z")
    if (c > 0 && /\d$/.test(w[c - 1]) && /^a\.?u\.?$/i.test(w[c] || '')) c++;
    if (c > 0 && c < w.length) { const i = kept.pop()[1]; kept.push([w.slice(0, c).join(' '), i]); tail.unshift([w.slice(c).join(' '), i]); }
  }
  // (the heading "Cartesian coordinates" and the names of the columns on lines of their own)
  const two = tail.length ? /^(.*?\bcoordinates?(?:\s*\([^)]*\))?)\s+(\S.*)$/i.exec(tail[0][0]) : null;
  if (two) tail.splice(0, 1, [two[1], tail[0][1]], [two[2], tail[0][1]]);
  for (let m = Math.min(5, kept.length); m > 0; m--) {
    const en = reRunEnergies.exec(kept.slice(-m).map(x => x[0].trim()).join(' '));
    if (!en || (en[1] && m > 1)) continue;
    const x = take(m); tail.unshift([en[2], x[1]]); if (en[1]) kept.push([en[1], x[1]]);
    break;
  }
  // a title cut into single characters ("(5) T" / "S" / "1")
  let c = kept.length; while (c > 1 && /^[A-Z\d]$/.test(kept[c - 1][0].trim())) c--;
  if (c && c < kept.length && /^.{0,12}[A-Z]$/.test(kept[c - 1][0].trim())) kept.splice(c - 1, kept.length, [kept.slice(c - 1).map(x => x[0].trim()).join(''), kept[c - 1][1]]);
  // a title cut inside its parentheses or before them ("(2) Rea2" / "(L6 + 1a" / "+ 2a" / ")")
  for (let m = 1; m <= Math.min(6, kept.length); m++) {
    const part = kept.slice(-m).map(x => x[0].trim()), x = part.join(' '), open = x.split('(').length, close = x.split(')').length;
    if (part.some(isBreakText)) break;
    if (open < close || (/^[(+]/.test(x) && !/^\([^()\s]{1,4}\)\s/.test(x))) continue;
    if (m > 1 && open === close) { const t = take(m); kept.push([t[0].replace(/ \)/g, ')'), t[1]]); }
    break;
  }
  return [...whole.slice(0, from), ...kept, ...tail];
}
// (a row of an atom on its line: a label or number, up to two whole numbers, and three values or more, such as charges after them)
const NUMBERS3 = `(?:[\\s,;]+[+\\-${MINUS_CLASS}]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)){3,}\\s*$`;
export const reOwnRow = new RegExp(`^\\s*(?:(?:\\d{1,5}[\\s,;]+)?[A-Za-z]{1,2}\\d*${NUMBERS3}|(?=.*\\.\\d)\\d{1,5}(?:[\\s,;]+\\d{1,3}){0,2}${NUMBERS3})`);

const reCenterValue = new RegExp(`^[+\\-${MINUS_CLASS}]?\\d*\\.\\d+$`);
export function rebuildGaussianRows(lines) {
  const tok = [];
  // (a center number run on after a line of dashes: "-------1"; the last value run on before one: "1.147554-------")
  // (and a value alone on its line with spaces between its digits: "2 . 0 7 0 5 11", "- 1 . 4 11 4 9 0")
  lines.forEach((l, i) => { const w = l.trim(); if (/\s\.|\.\s/.test(w) && /^[-+]?\s?\d[\d\s]*\.\s?\d[\d\s]*$/.test(w)) { tok.push({ x: w.replace(/\s+/g, ''), i }); return; } for (const x of w.split(/\s+/)) { const d = /^([-=_]{3,})(\d+)$/.exec(x), e = /^(-?\d+\.\d+)([-=_]{3,})$/.exec(x); if (d) tok.push({ x: d[1], i }, { x: d[2], i }); else if (e) tok.push({ x: e[1], i }, { x: e[2], i }); else if (x) {
    // (the page number joined to the last value of a page, "-1.458177S71"; two values joined by a minus sign, "1.5800-0.1500", also after
    // the atomic type: "0-0.691058")
    const g = /^([+\-−]?\d+\.\d{2,})(S\d{1,4})$/.exec(x);
    for (const y of g ? [g[1], g[2]] : reGluedValues.test(x) || reGluedMinus.test(x) ? x.split(reBeforeMinus).filter(Boolean) : [x]) tok.push({ x: y, i });
  } } });
  // (a center number joined to the text before it, the year of the line of the publisher: "202630" for 30, taken only
  // where that number is the next one)
  const glued = new Map();
  const groupAt = (p, want) => {
    if (p + 5 >= tok.length) return null;
    const v = tok.slice(p, p + 6).map(o => o.x);
    if (want != null && v[0].length > String(want).length && v[0].endsWith(String(want)) && /\D|^\d{4}/.test(v[0].slice(0, -String(want).length))) v[0] = String(want);
    if (!/^\d{1,5}$/.test(v[0]) || !/^\d{1,3}$/.test(v[1]) || +v[1] > 118 || !/^-?[0-2]$/.test(v[2]) || !v.slice(3).every(x => reCenterValue.test(x))) return null;
    return +v[0];
  };
  const streams = [], partial = [];
  for (let p = 0; p < tok.length; p++) {
    const s0 = groupAt(p); if (s0 === null) continue;
    const groups = [p], skipped = [], missing = []; let q = p + 6, s = s0;
    for (;;) {
      let r = q, found = -1;
      while (r < tok.length && r - q <= 40) {
        const g = groupAt(r);
        if (g !== null && g > s && g <= s + 4) { found = r; break; }
        if (groupAt(r, s + 1) === s + 1) { found = r; glued.set(r, s + 1); break; }
        if (reCenterValue.test(tok[r].x)) break;
        r++;
      }
      if (found < 0) break;
      const g = glued.has(found) ? glued.get(found) : groupAt(found);
      for (let k = s + 1; k < g; k++) missing.push(k);
      if (found > q) skipped.push([q, found]);
      groups.push(found); s = g; q = found + 6;
    }
    // only rows that left their lines (all on lines of their own are read as they are)
    const moved = groups.some(g => tok[g].i !== tok[g + 5].i || (tok[g - 1] && tok[g - 1].i === tok[g].i) || (tok[g + 6] && tok[g + 6].i === tok[g + 5].i));
    // (rows put back only from center number 1: a table whose first rows lost their order is left as it is)
    // (and only when the atoms place a molecule: the values of a page copied out of order give atoms bonded to nothing)
    // (with rows missing, the atoms bonded only to a missing atom may stand alone: up to three for each missing row)
    const molecule = () => {
      const list = groups.map(g => byZ(tok[g + 1].x, [3, 4, 5].map(c => tok[g + c].x))).filter(a => a && a.el.z);
      if (!missing.length) return looksMolecule(list);
      const p = list.map(coordsOf); let alone = 0;
      for (let i = 0; i < p.length; i++) {
        let near = Infinity;
        for (let j = 0; j < p.length; j++) if (j !== i) near = Math.min(near, Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1], p[i][2] - p[j][2]));
        if (near < 0.5) return false;
        if (near > 2) alone++;
      }
      return alone <= 3 * missing.length;
    };
    // (nor when the table goes on in another order after the rows: "20 1 0 x y z 16 21 22 23 ...", center numbers in a
    // column, the atoms would be cut off;
    // or a column of atomic numbers: "20 6 0 x y z 17 1 1 1 6 8 ...")
    const next = tok.slice(q, q + 12).map(o => o.x);
    const more = next.some((x, k) => x === String(s + 1) && next[k + 1] === String(s + 2)) || next.some((_, k) => k + 5 <= next.length && next.slice(k, k + 5).every(x => /^\d{1,3}$/.test(x)));
    // (nor when values are left right after the rows, or a higher center number follows before the next table: a row between
    // them could not be read, and the atoms after it would be cut off without a word)
    // (the table ends at a line of dashes, a label of a value ("E = -76.4"), an atom row with a symbol, or center number 1;
    // after other text, such as the line of the publisher, an empty line, or a row of atomic number, x, y, z, only a higher
    // center number shows that the table goes on; a value on a line after the rows counts only after a whole number)
    let cut = false, text = false, whole = false;
    for (let k = q; k < tok.length && k - q <= 200 && !cut; k++) {
      const g = groupAt(k), x = tok[k].x;
      if (g === 1 || /[=:]|^[-_]{3,}$/.test(x) || (/^[A-Z]/.test(x) && elementOf(x) && !/^S\d+$/.test(x))) break;
      const at = tok[k].i, from = tok[k - 1].i;
      if (at > from && (lines.slice(from + 1, at).some(l => !l.trim()) || /^\s*\d{1,3}(?:\s+[+\-−]?\d*\.\d+){3}\s*$/.test(lines[at]))) text = true;
      if (/[A-Za-z]/.test(x) && !/^S\d{1,4}$/.test(x) && !/^[+\-−]?[\dOoIl]*\.[\dOoIl]+$/.test(x)) text = true;
      if (/^\d{1,5}$/.test(x)) whole = true;
      if ((!text && reCenterValue.test(x) && (whole || at === tok[q - 1].i)) || (g > s && g <= s + 30)) cut = true;
    }
    if (cut && groups.length >= 3 && moved && s0 === 1) partial.push({ line: tok[p].i + 1, rows: groups.length });
    if (groups.length >= 3) { streams.push({ from: p, to: q, groups, skipped, missing, moved: moved && s0 === 1 && !more && !cut && molecule() }); p = q - 1; }
  }
  const gaps = streams.filter(st => st.missing.length).map(st => ({ line: tok[st.groups[0]].i + 1, text: st.missing.join(', ') }));
  streams.splice(0, streams.length, ...streams.filter(st => st.moved));
  if (!streams.length) return { out: lines, origin: lines.map((_, i) => i), gaps, partial };
  const out = [], origin = [];
  let p = 0, lastLine = -1;
  // the column headings after a name on the same line ("3-02 Center Atomic Atomic ... X Y Z") start a line of their own
  const heads = k => /^(?:Center|Centre)$/i.test(tok[k].x) && tok[k + 1] && /^(?:Atomic|Number)$/i.test(tok[k + 1].x) && !tok.slice(Math.max(0, k - 3), k).some(o => /orientation/i.test(o.x));
  const flushText = (a, b) => {
    // tokens outside a stream go back on their lines (a line of dashes on a line of its own, as Gaussian prints it:
    // the name before the column headings stays apart from them)
    // (the empty lines between them stay in their places)
    let line = -1, buf = [];
    for (let k = a; k < b; k++) {
      if (tok[k].i > lastLine) { if (buf.length) { out.push(buf.join(' ')); origin.push(line); buf = []; line = -1; } blanksUpTo(tok[k].i); lastLine = tok[k].i; }
      const dash = /^[-=_]{3,}$/.test(tok[k].x);
      if (tok[k].i !== line || dash || (k > a && /^[-=_]{3,}$/.test(tok[k - 1].x)) || heads(k)) { if (buf.length) { out.push(buf.join(' ')); origin.push(line); } buf = []; line = tok[k].i; }
      buf.push(tok[k].x);
    }
    if (buf.length) { out.push(buf.join(' ')); origin.push(line); }
  };
  // empty lines outside the streams are kept, and one is put between two tables that follow each other
  const blanksUpTo = upTo => { for (let i = lastLine + 1; i < upTo; i++) if (!lines[i].trim()) { out.push(''); origin.push(i); } };
  for (const [n, st] of streams.entries()) {
    flushText(p, st.from);
    if (tok[st.from].i > lastLine) blanksUpTo(tok[st.from].i);
    if (n && p === st.from && out[out.length - 1] !== '') { out.push(''); origin.push(tok[st.from].i); }
    // (the lines of a page between the rows are left out: a page number could be taken for a number of atoms)
    for (const g of st.groups) { out.push(tok.slice(g, g + 6).map((o, c) => c || !glued.has(g) ? o.x : String(glued.get(g))).join(' ')); origin.push(tok[g].i); }
    p = st.to; lastLine = tok[st.to - 1].i;
  }
  flushText(p, tok.length); blanksUpTo(lines.length);
  // (the order of the lines kept: by the line each came from)
  return { out, origin, gaps, partial };
}

// A page of a table set in two columns of atoms (the atoms run down the left column, then down the right column; a
// structure's name may stand in a cell), copied across the page: the left and the right atom of each row one after the
// other, in one line (Chrome) or one value per line (Acrobat). The atoms of a page are put back in the order of the
// columns when the atoms of the copy are near the atom after the next one, not the next one (the order of the copy
// mixes the atoms of two conformers). A selection across the page also takes atoms of the structure in the other
// column; they come out as a structure of their own. A page ends at a line of text (the line of the publisher, a page number). Only text
// not in lines of one or two atoms is looked at (a table that kept its rows is read by the side-by-side rules).
const reCellName = /^(?=.*\d)[A-Za-z0-9][\w\-'′,()∙·.]*$/;
// (not a number or a page number: "S12", "2026S12", "2026.")
const isCellName = x => reCellName.test(x) && !reCenterValue.test(x) && !/^(?:\d+|\d*S\d+)[.,;:)]*$/.test(x);
export function rebuildTwoColumnPages(lines) {
  const tok = [];
  lines.forEach((l, i) => { for (const x of l.trim().split(/\s+/)) if (x) tok.push({ x, i }); });
  const same = { out: lines, origin: lines.map((_, i) => i), pages: 0 };
  if (tok.length < 40) return same;
  const isAtom = k => k + 3 < tok.length && !/^[+\-\d.]/.test(tok[k].x) && !!elementOf(tok[k].x) && [1, 2, 3].every(c => reCenterValue.test(tok[k + c].x));
  // cells: atoms and names; runs of other tokens are breaks between pages
  const cells = []; let k = 0, text = [];
  const pushBreak = () => { if (text.length) { cells.push({ brk: true, from: text[0], to: text[text.length - 1] }); text = []; } };
  while (k < tok.length) {
    if (isAtom(k)) {
      // a single token right before an atom, after an atom or at the start: a name in a cell ("22b-3")
      if (text.length === 1 && isCellName(tok[text[0]].x) && (!cells.length || cells[cells.length - 1].atom)) { cells.push({ name: tok[text[0]].x, k: text[0] }); text = []; }
      // the last token of a longer run of text (after a title or a page break)
      const last = text.length > 1 ? tok[text[text.length - 1]].x : '';
      if (last && isCellName(last)) { const n = text.pop(); pushBreak(); cells.push({ name: last, k: n }); }
      pushBreak();
      cells.push({ atom: true, k }); k += 4; continue;
    }
    text.push(k); k++;
  }
  pushBreak();
  const lineOf = c => tok[c.k].i;
  const atoms = cells.filter(c => c.atom);
  const perLine = new Map();
  for (const c of atoms) perLine.set(lineOf(c), (perLine.get(lineOf(c)) || 0) + 1);
  // (the copy of a browser: many atoms on a line, Chrome; one value on each line, Acrobat)
  const copied = atoms.filter(c => perLine.get(lineOf(c)) > 2 || [1, 2, 3].every(d => tok[c.k + d].i === tok[c.k].i + d)).length;
  if (atoms.length < 20 || !cells.some(c => c.name) || copied < atoms.length * 0.8) return same;
  // (two names before the first atom and no other, "TS7 TS8 C x1 y1 z1 C x2 y2 z2 ...": the heading of two structures side
  // by side, which are told apart by their bonds, not a name in a cell)
  if (cells[0].brk && cells[0].from === cells[0].to && isCellName(tok[cells[0].from].x) && cells[1].name && cells.filter(c => c.name).length === 1) return same;
  // (every structure of the copy is a molecule as it stands: symmetric atoms may be listed one after the other)
  const blocks = [[]]; for (const c of cells) { if (c.name) blocks.push([]); else if (c.atom) blocks[blocks.length - 1].push(c); }
  if (blocks.filter(b => b.length).every(b => b.length > 1 && looksMolecule(b.map(c => atom(elementOf(tok[c.k].x), [1, 2, 3].map(d => tok[c.k + d].x)))))) return same;
  // (text between the pages is left out: not when it holds values, the rows of another structure)
  while (cells.length && cells[cells.length - 1].brk) cells.pop();
  if (cells.some(c => c.brk && tok.slice(c.from, c.to + 1).filter(o => /^[+\-−]?\d*\.\d+$/.test(o.x)).length >= 3)) return same;
  // pages: runs of cells between breaks
  const pages = []; let cur = [];
  for (const c of cells) { if (c.brk) { if (cur.length) pages.push(cur); cur = []; } else cur.push(c); }
  if (cur.length) pages.push(cur);
  // (the first page may start in the right column, when the copy starts there)
  const reorder = (page, odd) => [...page.filter((_, j) => j % 2 === odd), ...page.filter((_, j) => j % 2 !== odd)];
  const xyz = c => [1, 2, 3].map(d => parseFloat(tok[c.k + d].x));
  // atoms a step apart in a page that are within 1.8 Å: in a column one after another are often bonded; in rows of two
  // columns, the next atom is of the other column and the one after it is the next in the same column
  const near = (seq, step, cut = 1.8) => {
    let n = 0;
    for (let i = 0; i + step < seq.length; i++) if (seq[i].atom && seq[i + step].atom) { const p = xyz(seq[i]), q = xyz(seq[i + step]); if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < cut) n++; }
    return n;
  };
  const sum = (f, step) => pages.reduce((n, p, j) => n + near(f(p, j), step), 0);
  const one = sum(p => p, 1), two = sum(p => p, 2);
  if (two < atoms.length / 4 || two < 3 * one + 3) return same;
  const options = [0, 1].map(odd => pages.flatMap((p, j) => reorder(p, j === 0 ? odd : 0)));
  // (on a tie, the order with more atoms within 3 Å of the next)
  const scores = options.map(o => near(o, 1)), close = options.map(o => near(o, 1, 3));
  const best = scores[1] > scores[0] || (scores[1] === scores[0] && close[1] > close[0]) ? 1 : 0;
  if (scores[best] < 2 * one + 3) return same;
  // the lines: before and after the cells as they were, the names and atoms in the new order
  const first = cells[0].brk ? tok[cells[0].from].i : tok[cells[0].k].i, end = cells[cells.length - 1], endTok = end.k + (end.atom ? 3 : 0), last = tok[endTok].i, firstCell = cells.find(c => !c.brk).k;
  const out = [], origin = [];
  for (let i = 0; i < first; i++) { out.push(lines[i]); origin.push(i); }
  // (text before the first cell on its line, such as the title)
  const before = tok.filter((o, j) => o.i === first && j < firstCell && !cells.some(c => c.brk && j >= c.from && j <= c.to)).map(o => o.x);
  if (before.length) { out.push(before.join(' ')); origin.push(first); }
  for (const c of options[best]) {
    if (c.name) { out.push(''); origin.push(tok[c.k].i); out.push(c.name); origin.push(tok[c.k].i); }
    else { out.push(tok.slice(c.k, c.k + 4).map(o => o.x).join(' ')); origin.push(tok[c.k].i); }
  }
  // (text after the last cell on its line)
  const rest = []; for (let j = endTok + 1; j < tok.length && tok[j].i === last; j++) rest.push(tok[j].x);
  if (rest.length) { out.push(rest.join(' ')); origin.push(last); }
  for (let i = last + 1; i < lines.length; i++) { out.push(lines[i]); origin.push(i); }
  return { out, origin, pages: pages.length, line: first + 1 };
}

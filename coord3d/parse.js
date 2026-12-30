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
import { SYMBOLS, Z_OF, BOHR, covalentRadius } from './elements.js?v=20261230-3';
import { readFormat, formatLines } from './formats.js?v=20261230-3';
import { findBonds, IONIC } from './analyze.js?v=20261230-3';
import { gaussianUnits } from './export.js?v=20261230-3';
import { ATOMIC_WEIGHTS } from './atomic-weights.js?v=20261230-3';

const DUMMY = new Set(['X', 'Xx', 'Bq', 'Tv', 'Q', 'Du', 'Lp', 'Gh']);
const MINUS_CLASS = '−–—‐‑‒﹣˗➖';
const reMinus = new RegExp(`(^|[\\s,;(|])[${MINUS_CLASS}]\\s*(?=\\.?\\d)`, 'g');
// (written so that a number is taken in one way only: "\d+\.?\d*" tries every division of a long run of digits)
const reNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const isNum = t => reNumber.test(t);
const isInt = t => /^[+-]?\d+$/.test(t);
const hasDot = t => isNum(t) && /[.eE]/.test(t);
const isIndex = t => /^\(?\d+[.):]?$/.test(t);
const indexOf = t => parseInt(t.replace(/\D/g, ''), 10);

// An exponent written with D ("1.173D-01", "1.5d+03") as E: the text with every match of
// /(\d\.?\d*)[dD]([+-]?\d+)(?![\w.])/g replaced by "$1E$2". Done by hand from each d, since the expression starts again at
// every digit of a long run of digits (the time grows with the square of its length). Before a d: a digit, a point or
// not, and digits (the leftmost start is the first digit of the run, or the one digit before the point); after it: a
// sign or not, digits, and then no letter, digit, "_" or point.
const isDigitAt = (s, i) => { const c = s.charCodeAt(i); return c >= 48 && c <= 57; };
function dExponents(s) {
  let out = '', done = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch !== 100 && ch !== 68) continue;
    let a = i; while (a > done && isDigitAt(s, a - 1)) a--;
    const p = a - 2 >= done && s[a - 1] === '.' && isDigitAt(s, a - 2) ? a - 2 : a < i ? a : -1;
    if (p < 0) continue;
    let k = i + 1; if (s[k] === '+' || s[k] === '-') k++;
    const digits = k; while (k < s.length && isDigitAt(s, k)) k++;
    if (k === digits || (k < s.length && /[\w.]/.test(s[k]))) continue;
    out += s.slice(done, i) + 'E' + s.slice(i + 1, k); done = k; i = k - 1;
  }
  return done ? out + s.slice(done) : s;
}

// A row of a symbol and three decimals, then a tab and a text with a letter and no tab in it: [, row, text], as
// /^( *[A-Z][a-z]? +(?:[+\-−]?\d+\.\d+ +){2}[+\-−]?\d+\.\d+) *\t+\s*([^\t]*[A-Za-z][^\t]*?)\s*$/.exec(s) gives them
// (the text from its first character that is no space up to the next tab, with only spaces after it), or null. The
// expression tries every division of the spaces and tabs and takes seconds on a few hundred of them.
function rowAndTail(s) {
  const row = /^( *[A-Z][a-z]? +(?:[+\-−]?\d+\.\d+ +){2}[+\-−]?\d+\.\d+) *\t/.exec(s);
  if (!row) return null;
  const rest = s.slice(row[0].length), from = rest.search(/\S/);
  if (from < 0) return null;
  const tab = rest.indexOf('\t', from), end = tab < 0 ? rest.length : tab, text = rest.slice(from, end).trimEnd();
  return /[A-Za-z]/.test(text) && !/\S/.test(rest.slice(end)) ? [s, row[1], text] : null;
}

// One line: full-width characters, minus signs of PDFs, separators. Returns the text to split and what was changed.
const reSoftHyphenMinus = new RegExp(`[-${MINUS_CLASS}]\\u00AD[-${MINUS_CLASS}](?=\\.?\\d)`, 'g'), reMinusAlone = new RegExp(`^\\s*[${MINUS_CLASS}]\\s*$`);
const reAnyMinus = new RegExp(`[${MINUS_CLASS}]`, 'g'), reMinusJoins = new RegExp(`(\\d|^\\s*[A-Z][a-z]?)[${MINUS_CLASS}](?=\\d*\\.\\d)`, 'g'), reMinusExponent = new RegExp(`(\\d[eEdD])[${MINUS_CLASS}](?=\\d)`, 'g');
export function cleanLine(raw) {
  const fixes = new Set();
  // a soft hyphen before a number stands for a minus sign (it is the minus of some PDF fonts); elsewhere it is dropped
  // (also in an exponent: "1.173E\u00AD01")
  // (a hyphen, a soft hyphen and another hyphen are one minus sign of such a font)
  let s = raw.replace(reSoftHyphenMinus, '-').replace(/(^|[\s,;(|]|\d[eEdD])\u00AD(?=\.?\d)/g, (m, pre) => { fixes.add('minus'); return pre + '-'; }).replace(/[​-‍﻿­]/g, '');
  // a minus sign alone on a line (a row broken before it), as "-"
  if (reMinusAlone.test(s)) { fixes.add('minus'); s = '-'; }
  // a publisher's download line run on after the coordinates of a row ("H 0.94 -2.97 2.92 Downloaded from ... on 13
  // December 2026"): the row is read without it (the page number on the next line is a page break)
  {
    // (the spaces from the first of their run on: the same match, found without starting again at every space of a long run)
    const m = s.includes('Downloaded ') ? /(?<!\s)\s+(?=(?:Published on\b.{0,80}?\.\s*)?Downloaded (?:from|via|by)\s)/.exec(s) : null;
    if (m && m.index > 0 && reDownloaded.test(s.slice(m.index + m[0].length)) && ((s.slice(0, m.index).match(/\d\.\d/g) || []).length >= 3 || /^\s*[+\-−]?\d+\.\d+$/.test(s.slice(0, m.index)))) {
      fixes.add('downloadCut'); s = s.slice(0, m.index);
    }
  }
  // a running head of the page joined to the last coordinate of a row with no space ("C 3.828599 -1.572843
  // -1.840154Supplementary Information (SI) for …"): the row is read without it. Only a row of a symbol or a number and
  // three decimals of three or more places, followed by a capitalized word and two or more words.
  {
    const m = /^(\s*\S+(?:\s+[+\-−]?\d+\.\d{3,}){2}\s+[+\-−]?\d+\.\d{3,})([A-Z][a-z]+(?:\s+\S+){2,})\s*$/.exec(s);
    if (m) { fixes.add('headGlued'); s = m[1]; }
  }
  // a stray letter or footnote mark joined to the last coordinate of a row ("C 1.51590 -1.77310 5.01850a", "… 2.345*"): the
  // row is read without it. Only a row of a symbol or a number and three decimals of three or more places, and not e or
  // d (an exponent cut off) or a capital letter (the symbol of the next atom: "0.6700 1.7000 -0.5700H").
  {
    const m = /^(\s*\S+(?:\s+[+\-−]?\d+\.\d{3,}){2}\s+[+\-−]?\d+\.\d{3,})(?:[a-cf-z]|[*†‡§])\s*$/.exec(s);
    if (m) { fixes.add('markCut'); s = m[1]; }
  }
  // a heading with the atoms run on after it on the same line ("Optimized geometry coordinates: C -3.15 0.85 0.31 C ..."):
  // the atoms are read without the heading (at least two atoms, so that a title such as "Energy: H 1.0 2.0 3.0" is kept)
  {
    const m = /^([^:\d]{3,80}):\s+(?=[A-Z][a-z]?\s+[+\-−]?\d+\.\d+\s+[+\-−]?\d+\.\d+\s+[+\-−]?\d+\.\d+\s+[A-Z][a-z]?\s+[+\-−]?\d+\.\d+\s)/.exec(s);
    if (m) { fixes.add('headingCut'); s = s.slice(m[0].length); }
  }
  // the first row of a Gaussian orientation table run on after the column headings and the dashes ("Number Number Type X Y
  // Z ----- 1 6 0 2.45 -1.72 -1.19", "----- 1 6 0 1.79 -1.86 -0.95"): the row is read without them
  {
    const m = s.length <= 500 && /^.*?-{5,}\s+(?=\d{1,4}(?:\s+-?\d{1,3}){1,2}(?:\s+[+\-−]?\d+\.\d+){3}\s*$)/.exec(s);
    if (m) { fixes.add('headingCut'); s = s.slice(m[0].length); }
  }
  // the name of the next structure run on after the last row with a tab ("H 5.46 2.41 -4.38 ⏎tab alumin_INT3a_me"): the row
  // is read without it, and the text is a name for the structure after it (only after a row separated by spaces: cells
  // of a spreadsheet are all separated by tabs)
  let tail = '';
  {
    const m = rowAndTail(s);
    // (not when the text after the tab is itself a row: the right half of a table of two columns)
    // (a right half with a numbered label or another minus sign, "O1 5.0000 0.0000 –0.4692", is a row too)
    // (and one with an exponent written with D, "1.173D−01")
    // (and one whose numbers are joined by a minus sign, "H 5.0000 0.7572-0.4692", or that starts with a symbol and has
    // three numbers with decimals)
    const right = m && dExponents(m[2].replace(reAnyMinus, '-')).replace(/(\d\.\d+)-(?=\d*\.\d)/g, '$1 -').trim().split(/\s+/);
    const rowLike = m && /^[A-Z][a-z]?\d*\s/.test(m[2]) && elementOf(m[2].split(/\s/)[0].replace(/\d+$/, '')) && (m[2].match(/\d\.\d/g) || []).length >= 3 && !reEnergyWord.test(m[2]);
    if (m && !/^[+\-−]?\d/.test(m[2]) && !readAtom(right) && !rowLike) { fixes.add('tailCut'); tail = m[2]; s = m[1]; }
  }
  s = s.replace(/[！-～]/g, c => { if (/[０-９＋－．]/.test(c)) fixes.add('fullwidth'); return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  // cells copied from a spreadsheet (separated by tabs): a decimal comma in a cell ("0,1173") and a coordinate that the
  // cell format shows without decimals ("0" for 0.000000) are read as numbers; within cells no number can be split
  if (/\t/.test(s)) {
    let cells = s.split('\t').map(c => c.trim());
    if (cells.some(c => /^[+\-−]?\d+,\d+$/.test(c)) && !cells.some(c => /\d\.\d/.test(c))) { fixes.add('decimalComma'); cells = cells.map(c => /^[+\-−]?\d+,\d+$/.test(c) ? c.replace(',', '.') : c); }
    // only rows that can only be Cartesian: "El x y z", "Z x y z", "1 El x y z", "1 Z x y z" or "x y z El" (a Z-matrix row
    // "H 1 1.09 2 109.5" or a MOPAC row with optimization flags is left as it is)
    const full = cells.filter(c => c !== ''), num = c => /^[+\-−]?\d+(?:\.\d*)?$/.test(c), dec = c => c.includes('.');
    const int = c => /^\d+$/.test(c), sym = c => !num(c) && !!elementOf(c), lead = full.slice(0, -3);
    const xyz = (full.length === 4 || full.length === 5) && full.slice(-3).every(num) && full.slice(-3).some(dec) &&
      (lead.length === 1 ? sym(lead[0]) || int(lead[0]) : int(lead[0]) && (sym(lead[1]) || int(lead[1]))) ? full.length - 3
      : full.length === 4 && full.slice(0, 3).every(num) && full.slice(0, 3).some(dec) && sym(full[3]) ? 0 : -1;
    if (xyz >= 0) for (let k = xyz; k < xyz + 3; k++) if (!dec(full[k])) full[k] += '.0';
    s = (xyz >= 0 ? full : cells).join(' ');
  }
  s = s.replace(/[　  -   \t]/g, ' ');
  s = s.replace(reMinus, (m, pre) => { fixes.add('minus'); return pre + '-'; });
  // a minus sign of a PDF that joins two numbers or a symbol and a number ("0.046520−0.758279", "C−1.234567"): as "-",
  // split below (an exponent "1.0E−03" has no decimal after the sign and is not changed)
  s = s.replace(reMinusJoins, (m, a) => { fixes.add('minus'); return a + '-'; });
  // a minus sign of a PDF in an exponent ("1.173E−01", "1.5D−03")
  s = s.replace(reMinusExponent, (m, a) => { fixes.add('minus'); return a + '-'; });
  // a minus sign copied twice ("--1.572863", the sign drawn twice in some PDFs): one minus sign
  s = s.replace(/(^|[\s,;(|])--(?=\.?\d)/g, (m, pre) => { fixes.add('minusDoubled'); return pre + '-'; });
  // a decimal of a Gaussian table row split by a space ("3 6 0 0.092 765 2.439432 0.736018", "1.47241 0"): the two parts
  // are joined when their digits make up as many decimals as the other coordinates of the row have
  {
    const m = /^(\s*\d{1,4}\s+\d{1,3}\s+-?\d\s+)(\S+(?:\s+\S+){3})\s*$/.exec(s);
    if (m) {
      const t = m[2].split(/\s+/), dec = x => /^-?\d+\.\d+$/.test(x), places = x => x.split('.')[1].length;
      const k = t.findIndex((x, i) => i < 3 && dec(x) && /^\d+$/.test(t[i + 1]));
      const others = t.filter((x, i) => i !== k && i !== k + 1);
      if (k >= 0 && others.length === 2 && others.every(dec) && places(others[0]) === places(others[1]) && places(t[k]) + t[k + 1].length === places(others[0])) {
        fixes.add('numberJoined'); t.splice(k, 2, t[k] + t[k + 1]); s = m[1] + t.join(' ');
      }
    }
  }
  // the last coordinate of a row split by a space ("H -0.940000 0.000000 -0.5 40000"): joined when its digits make up as
  // many decimals as the other two coordinates have
  {
    const m = /^(\s*[A-Z][a-z]?\s+)([+-]?\d+\.(\d+))\s+([+-]?\d+\.(\d+))\s+([+-]?\d+\.(\d+))\s+(\d+)\s*$/.exec(s);
    if (m && m[3].length === m[5].length && m[7].length < m[3].length && m[7].length + m[8].length === m[3].length) { fixes.add('numberJoined'); s = `${m[1]}${m[2]} ${m[4]} ${m[6]}${m[8]}`; }
  }
  s = s.replace(/(^|[\s,;(|])([+-])\s+(?=\.?\d)/g, (m, pre, sign) => { fixes.add('signSpace'); return pre + sign; });
  // numbers joined by their minus sign ("-1.234567-2.345678"): split where a decimal number is followed by "-" and another
  s = s.replace(/(\d\.\d+)-(?=\d*\.\d)/g, (m, a) => { fixes.add('minusJoined'); return a + ' -'; });
  // two numbers joined with no sign between them ("-7.12627012353.4880819841"): split where the first has as many decimals
  // as the other numbers of the line (at least three; the most of them when trailing zeros are left out, as in
  // "2.3587181.49382"), when the rest is a number with at most as many decimals
  {
    const parts = s.trim().split(/\s+/), places = parts.filter(p => /^[+-]?\d+\.\d+$/.test(p)).map(p => p.split('.')[1].length);
    const d = places.length ? Math.max(...places) : 0;
    if (d >= 3) {
      const re = new RegExp(`^([+-]?\\d+\\.\\d{${d}})(\\d{1,3}\\.\\d{1,${d}})$`);
      const split = parts.map(p => { const m = re.exec(p); return m ? m[1] + ' ' + m[2] : p; });
      if (split.some((p, k) => p !== parts[k])) { fixes.add('numbersJoined'); s = split.join(' '); }
    }
  }
  // three numbers joined with no sign between them ("H 1.2213000.8867000.889500", the first may be negative): split where each of the first
  // two has the same number of decimals (three or more) and the rest is a number with at most as many, when exactly one
  // number of decimals does so
  {
    const m = /^(\s*[A-Z][a-z]?\s+)([+-]?\d+\.\d+\.\d+\.\d+)\s*$/.exec(s);
    if (m && elementOf(m[1].trim())) {
      const ways = [];
      for (let d = 3; d <= 10; d++) {
        const w = new RegExp(`^([+-]?\\d+\\.\\d{${d}})((?:0|[1-9]\\d{0,2})\\.\\d{${d}})((?:0|[1-9]\\d{0,2})\\.\\d{1,${d}})$`).exec(m[2]);
        if (w) ways.push(w.slice(1, 4).join(' '));
      }
      if (ways.length === 1) { fixes.add('numbersJoined'); s = m[1] + ways[0]; }
    }
  }
  // a symbol joined to a negative first coordinate ("C-2.519495 1.791979 -1.000084"), in a row of three numbers
  s = s.replace(/^(\s*)([A-Z][a-z]?)-(?=\d*\.\d+(?:\s+[+-]?\d*\.\d+){2}\s*$)/, (m, pre, e) => {
    if (!elementOf(e)) return m;
    fixes.add('symbolJoined'); return pre + e + ' -';
  });
  // the same after a numbered symbol, a number of the row before the symbol, or an atomic number, with the number of
  // the row and the atomic type of a Gaussian table ("1 C-2.519495 ...", "C1-2.519495 ...", "6-2.519495 ...", "1 6 0-2.519495 ...")
  s = s.replace(/^(\s*(?:\d{1,4}\s+)?)([A-Z][a-z]?\d{0,3}|\d{1,3}(?:\s+-?[01])?)-(?=\d*\.\d+(?:\s+[+-]?\d*\.\d+){2}\s*$)/, (m, pre, e) => {
    if (/^[A-Z]/.test(e) && !elementOf(e)) return m;
    fixes.add('symbolJoined'); return pre + e + ' -';
  });
  if (!/\d\.\d/.test(s) && (s.match(/\d,\d/g) || []).length >= 3) { fixes.add('decimalComma'); s = s.replace(/(\d),(?=\d)/g, '$1.'); }
  // (the commas inside the parentheses of a Gaussian atom, "H(Fragment=1,Iso=2)", are kept: as U+0001)
  s = s.replace(/^(\s*[A-Za-z]{1,3}\([A-Za-z]+=[^)]*\))/, m => m.replace(/,/g, '\u0001'));
  s = s.replace(/[,;|]/g, ' ');
  { const e = dExponents(s); if (e !== s) { fixes.add('dExponent'); s = e; } }
  const joined = joinSpacedNumbers(s.trim(), fixes.has('signSpace'));
  // (kept: the line as it was, when it also reads as "number, symbol, atomic number, x y z"; see keepAtomicNumbers)
  let unjoined;
  if (joined) { fixes.add('spacedDigits'); if (/^\d{1,4}\s+[A-Z][a-z]?\s+\d{1,3}\s+\S+\s+\S+\s+\S+$/.test(s.trim()) && readAtom(s.trim().split(/\s+/))) unjoined = s.trim(); s = joined; }
  return { text: s.trim(), fixes, tail, ...(unjoined ? { unjoined } : {}) };
}

// Text copied from some PDFs has spaces inside numbers: "C 2 . 6 70845 -0.406676 0.101199" or "N -1 .419704 0.264676 0.529651".
// After a label (a token with a letter), the remaining pieces of digits, signs and points are joined into exactly three
// numbers. Only done when a piece is a lone "." or starts or ends with ".", the three numbers have the same count of
// decimals, and there is a single way to join the pieces. A line that already reads as an atom ("C 12 .500 1.500 2.500"
// with a serial number, "C -1 .5 1.5 2.5" with a freeze code, "C 1. 1 2. 1 3. 1" with MOPAC flags) is kept, unless the
// line shows a split: a lone ".", a sign that stood apart from its digits, or a coordinate written with a leading zero
// ("N -1 .419704 0.264676").
// Returns the joined line or null.
function joinSpacedNumbers(s, signWasApart) {
  const t = s.split(/\s+/);
  let i0 = t.length; while (i0 > 0 && /^[+-]?[\d.]+$/.test(t[i0 - 1])) i0--;
  const head = t.slice(0, i0), parts = t.slice(i0), n = parts.length;
  if (!head.length || !/[A-Za-z]/.test(head[head.length - 1]) || n < 4 || n > 48) return null;
  if (!parts.some(p => p === '.' || /^\.|\.$/.test(p))) return null;
  // a Z-matrix row (reference atom and value in pairs: "H 1 1.09 2 109.50 3 .00") is left for the Z-matrix check
  if (n % 2 === 0 && n <= 6 && parts.every((p, k) => (k % 2 ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(p) : /^\d+$/.test(p)))) return null;
  // a line that already reads as an atom (serial number, freeze code, MOPAC flags) is kept unless it shows a split
  const split = signWasApart || parts.includes('.') || parts.some(p => /^[+-]?0\.\d/.test(p));
  if (readAtom(t) && !split) return null;
  const ok = g => /^[+-]?\d+\.\d+$/.test(g) && !/.[+-]/.test(g), places = g => g.split('.')[1].length;
  let found = null, count = 0;
  for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) {
    const g = [parts.slice(0, a).join(''), parts.slice(a, b).join(''), parts.slice(b).join('')];
    if (g.every(ok) && places(g[0]) === places(g[1]) && places(g[1]) === places(g[2])) { found = g; count++; }
  }
  return count === 1 ? [...head, ...found].join(' ') : null;
}

// A row of a table with a column of atomic numbers whose coordinate is written without its leading zero
// ("2 H 1 .7572 0.0000 -0.4692") is not a number split by a space ("1.7572"), when a row next to it has the same columns
// ("1 O 8 0.0000 0.0000 0.1173": number, symbol, the atomic number of the symbol, x y z).
function keepAtomicNumbers(cleaned) {
  const zRow = c => {
    const t = c && !c.unjoined ? c.text.split(/\s+/) : [];
    const e = t.length === 6 && /^\d{1,4}$/.test(t[0]) ? elementOf(t[1]) : null;
    return !!(e && e.z && /^\d{1,3}$/.test(t[2]) && +t[2] === e.z && t.slice(3).every(x => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)));
  };
  cleaned.forEach((c, i) => {
    if (!c.unjoined || !(zRow(cleaned[i - 1]) || zRow(cleaned[i + 1]))) return;
    c.text = c.unjoined; c.fixes.delete('spacedDigits');
  });
  for (const c of cleaned) delete c.unjoined;
}

// coordinates of an atom read from a line, as numbers (a minus sign may be U+2212)
const coordsOf = a => a.coords.map(v => parseFloat(String(v).replace(/[−–]/, '-')));
// whether atoms of one part are bonded to the other and none of them coincide (coordinates times f give angstrom);
// atoms are put in cells of 3 A, and only atoms in the cells around are compared (a bond is shorter than 6 A). A row
// printed twice does not part them when the last two rows or more before are repeated in the same order at the start or the end
// of the rows after (a table that prints rows again after a page break), and fewer than half of the rows after are repeated; the overlap
// is reported with the structure. Two structures with one atom at the same place (an O or a metal at the origin) stay apart.
function joinsOn(before, after, f = 1) {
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
function near(cells, p) {
  const cx = Math.floor(p[0] / 3), cy = Math.floor(p[1] / 3), cz = Math.floor(p[2] / 3), found = [];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    const list = cells.get(cellKey(cx + x, cy + y, cz + z));
    if (list) for (let k = 0; k < list.length; k++) found.push(list[k]);
  }
  return found;
}
function pieceGraph(f) {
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

// whether two parts that an empty line separates are pieces of one molecule: they are bonded to each other with no atoms
// coinciding (as in joinsOn), together they make fewer molecules than apart, at least one part is not a whole molecule
// by itself (a lone atom, or more than one piece), and no H or halogen gets a second bond. Two whole molecules after
// each other stay apart. `above` is the pieceGraph of the atoms before the empty line.
function piecesJoin(above, after) {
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
function columnsSeparate(atoms, partOf, named) {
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
function regroupColumnCopies(structures, notices, fixes, sidesOf = () => null, source = null) {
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
    const cutOf = rows => {
      const one = bestColumnCut(rows, 1, overlap);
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
    if (cut === turns) notices.push({ kind: 'inTurns', line: first.from });
    else fixes.push({ line: first.from, kind: 'columnCopy', text: `${first.from}–${made[0].to}` });
    structures.splice(i, segs.length, ...made);
    for (const x of notices) if (x.structure != null && x.structure > i) x.structure = x.structure <= i + segs.length - 1 ? i : x.structure - segs.length + 2;
    i++;
  }
}

// The names of two structures side by side given in the caption above them ("Coordinates of 4b (left) and 4a (right) in the
// gas phase", which may go over several lines), or null. i: the line of the first atom.
const reSides = /(?<!\S)(\S+)\s*\(left\)\s*(?:,|;|and|&|,\s*and)\s*(\S+)\s*\(right\)/i;
function captionSides(ctx, i) {
  const { tokens, cleaned, rec } = ctx, above = [];
  for (let k = i - 1; k >= 0 && above.length < 6; k--) {
    if (rec[k] && !['text', 'blank'].includes(rec[k].cls)) break;
    if (!tokens[k].length) continue;
    above.unshift(cleaned[k].text);
    const m = reSides.exec(above.join(' ')); if (m) return [m[1], m[2]];
  }
  return null;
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

// Upper-case atom names of proteins that are also two-letter element symbols (CA: alpha carbon or calcium).
// They are read as the element, and the page says that they may be atom names.
const PDB_NAMES = new Set(['CA', 'CD', 'CE', 'HE', 'HG', 'HO', 'HS', 'ND', 'NE', 'NH', 'OG', 'SG', 'PA', 'PB']);

// Element of a token such as C, c, CL, C1, H12, C(1), C_3, C_R, H_ (UFF), H1', C(Fragment=1), C-CT-0.12. null if it is not one.
// Gaussian ghost atoms (H-Bq) are dummies; a bare symbol with a colon (H:, ORCA ghost atom) is marked ghost.
const ISOTOPES = { H: [2, 3], Li: [6, 7], B: [10, 11], C: [11, 13, 14], N: [15], O: [17, 18], F: [18, 19], Si: [29], P: [31, 32], S: [33, 34, 35] };
// (the same tokens come many times, most of them numbers and words that are no element: each is worked out once, and an
// element is returned as a new object each time)
const elementsSeen = new Map();
export function elementOf(token) {
  let el = elementsSeen.get(token);
  if (el === undefined) { if (elementsSeen.size > 20000) elementsSeen.clear(); elementsSeen.set(token, (el = elementOfToken(token))); }
  return el && { ...el };
}
function elementOfToken(token) {
  // an isotope ("13C", "2H", "15N", "18O"): the element, with the mass left out
  const iso = /^(\d{1,2})([A-Z][a-z]?)$/.exec(token);
  if (iso && ISOTOPES[iso[2]]?.includes(+iso[1])) return { z: Z_OF[iso[2]], sym: iso[2], label: token, mass: +iso[1] };
  const m = /^([A-Za-z]{1,3})(\d+[A-Za-z']{0,2}|\(\d+\)|_[A-Za-z\d+]{0,3}|'+|\*|\([A-Za-z]+=[^)]*\)|-[A-Za-z][\w.+*-]*)?[:.]?$/.exec(token);
  if (!m) return null;
  // a bond ("C-Pd 2.20 2.12 2.18", "O-H 0.96 0.97 0.96" in a table of distances) is not an atom label ("C-C", "N-N": a carbon or
  // a nitrogen with an atom type of Amber)
  if (m[2] && /^-[A-Z][a-z]?$/.test(m[2]) && Z_OF[m[2].slice(1)] && (/[a-z]/.test(m[2]) || m[2][1] !== m[1])) return null;
  // (commas inside the parentheses of Gaussian, "H(Fragment=1,Iso=2)", were kept as U+0001 when the line was cleaned)
  const letters = m[1], label = m[2] ? token.replace(/[:.]$/, '').replace(/\u0001/g, ',') : '';
  // a small letter before a capital ("nN", "nO": numbers of N and O atoms in a table of descriptors) is no symbol
  if (/^[a-z][A-Z]/.test(letters)) return null;
  const cap = letters[0].toUpperCase() + letters.slice(1).toLowerCase();
  // "TS", "TS1", "ts2" name a transition state ("TS -6074.34 0.022 14.04" in a table of energies): tennessine only as "Ts";
  // "HF" is Hartree-Fock ("HF -6.85 +0.85 7.70"), hafnium is "Hf"
  if ((cap === 'Ts' && letters !== 'Ts') || letters === 'HF') return null;
  // a lower-case name with a label after a hyphen ("n-INT", "z-Int") is not an element with an atom type ("C-CT")
  if (m[2] && m[2][0] === '-' && /^[a-z]/.test(letters)) return null;
  // a word after the hyphen ("H-corr_B3LYP", "G-corr") is not an atom type (Amber and GAFF types have one to three characters)
  if (m[2] && m[2][0] === '-' && /^-[A-Za-z][\w*+]{3,}/.test(m[2]) && /_|[a-z]{3}/.test(m[2].split('-')[1])) return null;
  // F(000) of a crystal structure table
  if (m[2] && /^\(0+\)$/.test(m[2])) return null;
  if (DUMMY.has(cap) || (m[2] && /^-bq$/i.test(m[2]))) return { dummy: true, sym: cap };
  const ghost = !m[2] && token.endsWith(':') ? { ghost: true } : {};
  if (Z_OF[cap]) return { z: Z_OF[cap], sym: cap, label, ...ghost, ...(PDB_NAMES.has(letters) ? { ambiguous: letters } : {}) };
  // (small "d" and "t" are distances and times in tables: "d 2.4387 2.4148 0.024")
  if (letters === 'D' || letters === 'T') return { z: 1, sym: 'H', label, isotope: cap, ...ghost };
  // PDB-style labels: an element letter followed by a capital letter (CA, HB)
  // (atom names in PDB files start with C, H, N, O, S or P; "IM1" is an intermediate, not iodine)
  // (CI may also be Cl with its l copied or typed as a capital I: reported)
  if (letters.length === 2 && /[A-Z]/.test(letters[1]) && /^[CHNOSP]$/i.test(letters[0])) return { z: Z_OF[letters[0].toUpperCase()], sym: letters[0].toUpperCase(), label: token, ...(letters === 'CI' ? { ci: true } : {}) };
  return null;
}

// A token that is an element symbol with a mass number or a charge attached ("13C", "Na+", "O2-"): not read as an atom.
const elementLike = token => {
  const m = /^\d{0,3}([A-Za-z]{1,2})(?:\d*[+-]|[+-]\d*)?$/.exec(token);
  return !!m && /^\d|[+-]/.test(token) && !!Z_OF[m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()];
};

const atom = (el, coords, extra = {}) => ({ el, coords, ...extra });
const byZ = (t, coords, extra = {}) => {
  const z = parseInt(t, 10);
  if (z >= 1 && z <= 118) return atom({ z, sym: SYMBOLS[z] }, coords, extra);
  if (z <= 0 && z >= -2) return atom({ dummy: true, sym: 'X' }, coords, extra);
  return null;
};

// Tokens of one atom line. Returns { el, coords: [x, y, z] as strings, serial, frozen, extraColumns, bohr }
// or { zmatrix: true } or null.
// a row of a table of energies ("IM1 0.56325 0.48645 -1728.55868 -1727.99542 -1728.07223"): two or more values of
// 100 or more, one of them in the extra columns after x y z (v starts at x)
const big = x => Math.abs(Number(x)) >= 100;
const energies = v => v.slice(3).some(big) && v.filter(big).length >= 2;
// a row with a value of 1000 or more given to six or more decimals is a row of energies in hartree
// ("Int2 -6097.562953177457 0.008855646095 5.56"), not coordinates
const hartree = x => /^[+\-−]?\d{4,}\.\d{6,}$/.test(x);
// two of x y z of 100 or more given to six or more decimals after an atomic number: energies too
// ("15 -807.157374 0.241721 -806.870487"), when no number of atoms stands above the rows (buildStructures)
const hartrees = c => c.filter(x => /^[+\-−]?\d{3,}\.\d{6,}$/.test(x)).length >= 2;
// a row with more values than x y z whose first three values have at most two decimals in different counts, one of
// them 100 or more, and decimals after them, or that have one decimal with two or more values after them, is a row of a table of other values ("O(5) 858.1 0.02 863.3 0.04" of
// wavenumbers and intensities, "C4 112.2 116.5 4.3 115.7 0.9" of NMR shifts), not coordinates ("C 6.5 1.0 2.0 0.3" and
// coordinates times 10^4 of a crystal structure, "H 4520.27 5114.03 7794.27 20", are read)
const placesOf = x => (String(x).split('.')[1] || '').length;
const fewPlaces = v => { const p = v.slice(0, 3).map(placesOf), most = Math.max(...p); return (most <= 2 && new Set(p).size > 1 && v.slice(0, 3).some(big) && v.slice(3).some(x => x.includes('.'))) || (most <= 1 && v.length >= 5); };
// a row of coordinates with the vibrational frequencies of the molecule in the columns after it ("H -1.807844000 0.157245000
// 0.871666000 924.61 947.63 950.80"): x y z below 100 with the same number of decimals, five or more, and values with one or two
const besideFreq = v => v.length >= 4 && v.slice(0, 3).every(x => !big(x) && placesOf(x) >= 5 && placesOf(x) === placesOf(v[0])) && v.slice(3).every(x => /^[+\-−]?\d+\.\d{1,2}$/.test(x));
export function readAtom(t) {
  const a = readAtomRow(t);
  return a && a.coords && a.coords.some(hartree) ? null : a;
}
// A shell of a basis set in the log of Gaussian (GFInput, GFPrint), "S   3 1.00       0.000000000000": the type of the
// shell, the number of primitives, the scale factor and twelve zeros, not an atom of S, P, D (H), F, H or I.
const basisShell = t => t.length === 4 && /^(?:SP|[SPDFGHI])$/.test(t[0]) && /^[1-9]\d?$/.test(t[1]) && /^\d\.\d\d$/.test(t[2]) && /^0\.0{12}$/.test(t[3]);
function readAtomRow(t) {
  if (basisShell(t)) return null;
  const n = t.length, e0 = n ? elementOf(t[0]) : null, e1 = n > 1 ? elementOf(t[1]) : null;
  const nums = (a, b) => t.slice(a, b).every(isNum), dots = (a, b) => t.slice(a, b).every(hasDot);
  // (in a layout that names the element twice, a coordinate on an axis may be written "0": "O1 O 0 0 0.1173")
  const someDots = (a, b) => nums(a, b) && t.slice(a, b).some(hasDot);
  if (e0 && !isNum(t[0])) {
    // internal coordinates (Z-matrix): H 1 1.09 / H 1 1.09 2 109.5 / H 1 1.09 2 109.5 3 180.0
    const ref = x => /^\d+$/.test(x) && parseInt(x, 10) >= 1;
    if ((n === 3 || n === 5 || n === 7 || n === 8) && ref(t[1]) && hasDot(t[2]) && Number(t[2]) > 0 && (n === 3 || (ref(t[3]) && isNum(t[4]) && (n === 5 || (ref(t[5]) && isNum(t[6])))))) return { zmatrix: true };
    if (n === 4 && nums(1, 4)) return atom(e0, t.slice(1, 4));
    // a label and the symbol of the same element ("C1 C x y z")
    if (n === 5 && e1 && !isNum(t[1]) && e1.sym === e0.sym && /\d/.test(t[0]) && someDots(2, 5)) return atom(e1, t.slice(2, 5), { extraColumns: true, known: true });
    // Gaussian ONIOM: El[-type[-charge]] [freeze code] x y z layer [link atom: El[-type[-charge]] host atom [scale
    // factors]] ("O-OH--0.622300 -1 17.045 1.756 14.822 L", "C-CT 0 1.2 3.4 5.6 L H-HC 12"); the layer and the link atom
    // are not used
    {
      const fz = n >= 6 && (t[1] === '0' || t[1] === '-1') ? 1 : 0, at = 4 + fz;
      if (n > at && /^[HML]$/i.test(t[at]) && dots(1 + fz, at) && (n === at + 1 || (n >= at + 3 && !isNum(t[at + 1]) && elementOf(t[at + 1]) && /^\d+$/.test(t[at + 2]) && nums(at + 3, n))))
        return atom(e0, t.slice(1 + fz, at), { layer: t[at].toUpperCase(), ...(fz ? { frozen: parseInt(t[1], 10) } : {}) });
    }
    // GAMESS: C 6.0 x y z (nuclear charge after the symbol)
    if (n === 5 && e0.z && /^\d+\.0*$/.test(t[1]) && Number(t[1]) === e0.z && someDots(2, 5)) return atom(e0, t.slice(2, 5), { extraColumns: true, known: true });
    // MOPAC: C x 1 y 1 z 1 (optimization flags after each coordinate)
    if (n === 7 && [1, 3, 5].every(k => hasDot(t[k])) && [2, 4, 6].every(k => /^(?:0|1|-1)$/.test(t[k]))) return atom(e0, [t[1], t[3], t[5]], { extraColumns: true, known: true });
    // C 0 x y z and C -1 x y z (Gaussian freeze codes), C 12 x y z (serial number)
    // integer coordinates are accepted when all three are integers; a mix such as "H 0 -0.75 72 -0.4692" is more likely
    // a number split by a space, and is reported as unreadable
    if (n === 5 && (t[1] === '0' || t[1] === '-1') && (dots(2, 5) || t.slice(2, 5).every(isInt))) return atom(e0, t.slice(2, 5), { frozen: parseInt(t[1], 10) });
    if (n === 5 && isInt(t[1]) && dots(2, 5)) return atom(e0, t.slice(2, 5), { serial: parseInt(t[1], 10) });
    // (a row of a table of wavenumbers and intensities, "O(6) 1138.90 0.01 1050.5 0.00", has values of 1000 or more and
    // below 1 side by side; coordinates times 10^4 of a crystal structure, "H 4520.27 5114.03 7794.27 20", are read)
    const v3 = t.slice(1, 4).map(x => Math.abs(+x));
    if (n >= 5 && dots(1, 4) && nums(4, n) && (besideFreq(t.slice(1)) || !energies(t.slice(1))) && !fewPlaces(t.slice(1)) && !(v3.some(x => x >= 1000) && v3.some(x => x < 1))) return atom(e0, t.slice(1, 4), { extraColumns: true });
    return null;
  }
  if (e1 && !isNum(t[1]) && isIndex(t[0])) {
    if (n === 5 && nums(2, 5)) return atom(e1, t.slice(2, 5), { serial: indexOf(t[0]) });
    // number, symbol, nuclear charge or atomic number, x y z (NWChem "1 C 6.0000 x y z", Molpro, CP2K "1 C 6 x y z")
    // (the atom at the origin may be written "1 O 8 0 0 0")
    if (n === 6 && e1.z && /^\d+(?:\.0*)?$/.test(t[2]) && Number(t[2]) === e1.z && (someDots(3, 6) || t.slice(3, 6).every(x => /^[+-]?0$/.test(x)))) return atom(e1, t.slice(3, 6), { serial: indexOf(t[0]), extraColumns: true, known: true });
    // ORCA: NO LB ZA FRAG MASS X Y Z (atomic units)
    if (n === 8 && hasDot(t[2]) && isInt(t[3]) && hasDot(t[4]) && dots(5, 8)) return atom(e1, t.slice(5, 8), { serial: indexOf(t[0]) + 1, bohr: true });
    if (n >= 6 && dots(2, 5) && nums(5, n) && !energies(t.slice(2)) && !fewPlaces(t.slice(2))) return atom(e1, t.slice(2, 5), { serial: indexOf(t[0]), extraColumns: true });
    return null;
  }
  // x y z El ... (MOL block, Turbomole coord)
  if (n >= 4 && dots(0, 3) && !isNum(t[3]) && elementOf(t[3]) && !(n === 6 && t.slice(3).every(x => /^[TF]$/.test(x))) && t.slice(4).every(x => isInt(x) || /^f$/i.test(x))) return atom(elementOf(t[3]), t.slice(0, 3));
  if (!t.every(isNum)) return null;
  // Gaussian orientation table: center number, atomic number, atomic type, X, Y, Z
  if (n === 6 && isInt(t[0]) && isInt(t[1]) && isInt(t[2]) && dots(3, 6)) return byZ(t[1], t.slice(3, 6), { serial: parseInt(t[0], 10) });
  // (not with a value of 10000 or more: "1 320.46 31204.78 1.2752", a row of a table of excited states)
  if (n === 4 && isInt(t[0]) && dots(1, 4) && t.slice(1, 4).every(x => Math.abs(parseFloat(x.replace(/[−–]/, '-'))) < 10000)) return byZ(t[0], t.slice(1, 4), { zOnly: true });
  if (n === 5 && isInt(t[0]) && isInt(t[1]) && dots(2, 5)) {
    const v = parseInt(t[1], 10);
    return v === 0 || v === -1 ? byZ(t[0], t.slice(2, 5), { frozen: v }) : byZ(t[1], t.slice(2, 5), { serial: parseInt(t[0], 10) });
  }
  return null;
}

const reSeparator = /^[-=_*#~.\u2010-\u2015─-╿\s]{3,}$/;
const reHeader = /standard orientation|input orientation|z-matrix orientation|^symbolic\s+z-matrix:?(?:\s+S\d{1,4})?$|center\s+atomic|number\s+number|coordinates?\s*[([]|^cartesian\s+coordinates?:?$|^(?:atom|atoms|element|symbol|label|center|no\.?|#)?\s*x\s+y\s+z\b|^(?:atom|element|symbol|label|no\.?|number|num\.?|index|serial)\b.*\bx\b.*\by\b.*\bz\b|^xyz:?$|^\$|^\*\s*xyz|^\*$|^end$|^(?:#|%)\S|^-{2,}\s*link1|^no\s+lb\s+za|^nr\s+atom\s+charge\s+x\s+y\s+z$/i;
// the running title of supporting information, alone or with the page number, a space between them or not
// ("Supporting Information", "S70Supporting Information", "Supplementary Material S7"): never the name of a structure
const RUN_TITLE = '(?:electronic\\s+)?(?:supporting|supplementary|supplemental)\\s+(?:information|materials?)(?:\\s+\\(E?SI\\))?';
const reRunTitle = new RegExp(`^${RUN_TITLE}$`, 'i'), reRunTitlePage = new RegExp(`^(?:S?-?\\d{1,4}\\s*${RUN_TITLE}|${RUN_TITLE}\\s*S?-?\\d{1,4})$`, 'i');
const reRunTitleStart = new RegExp(`^(?:S?-?\\d{1,4}\\s*${RUN_TITLE}|${RUN_TITLE}\\s*S?-?\\d{1,4})(?=\\s|$)`, 'i');
const rePageJunk = /^(?:\d{1,4}|SI?\s?-?\s?\d{1,4}|(?:page|p\.)\s*S?-?\d+(?:\s*(?:\/|of)\s*\d+)?|S?\d+\s*(?:\/|of)\s*S?\d+|[-–—]\s*S?\d(?:\s?\d){0,3}\s*[-–—])$/i;
// a heading that says the table goes on ("Ethanol (continued)", "Table S2. Cont.")
// the line a publisher prints on every page of a downloaded PDF ("Downloaded from pubs.acs.org/... by <name> on
// 13 December 2026" or with its last digit cut off at the edge of the page, "Downloaded via <institution> on December 13, 2026 at 01:23:45 (UTC).", "Published on 1 May 2026.
// Downloaded by <name> on 5/13/2026 9:00:00 AM."): a page break, also where it appears only once in a copy
const reDownloaded = /^(?:Published on\b.{0,80}?\.\s*)?Downloaded (?:from|via|by)\s.{0,400}?\son\s+\[?(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{1,2}\s+[A-Z][a-z]{2,8}\.?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]{2,8}\.?\s+\d{3}$|[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s+\d{4})(?:\b|(?=S\d))/;
// the line of the publisher set at the side of a page, cut to the host ("Downloaded from pubs.acs.org/journal/"); passed
// over between rows with atom numbers, whose order the numbers give
const reDownloadedHost = /^Downloaded (?:from|via|by)\s+\S+$/;
const reContinued = /(?:^|[\s(])(?:cont(?:inued|'d|\.)|続き)\)?\s*$/i;
// column headings: X Y Z, after a word each ("IM x y z", "Atom X Y Z Atom X Y Z")
// column headings of two or more columns in one line ("Centre number Atom type")
const headWordsOnly = s => { const w = s.trim().split(/\s+/); return reColumnHeads.test(s.trim()) || (w.length >= 3 && w.every(x => reHeadWord.test(x)) && /coordinates/i.test(s)); };
const reColumnHeads = /^(?:(?:cent(?:er|re)|atom(?:ic)?|element)s?\s+(?:numbers?|no\.?|types?|symbols?|labels?)(?:\s+|$)){1,3}$/i;
// the heading of every structure in some output, in one line or two, which names none ("Final structure in terms of initial ⏎
// Cartesian coordinates:")
const reGeneralHead = /^(?:(.*\S)\s+)?(final structure in terms of initial(?:\s+cartesian(?:\s+coordinates)?)?\s*:?)$/i;
const reXYZHeads = /^(?:\S+\s+)?x\s+y\s+z(?:\s+\S+\s+x\s+y\s+z)*$/i;
const reColumnHead = /^(?:symbols?|atoms?|elements?|atom\s+(?:type|symbol)|center|centre|rows?|#|atomic|type|(?:atomic\s+)?(?:number|no\.?)|[XYZxyz](?:\s*[(/\[]\s*(?:Å|A|angstroms?|bohr)\s*[)\]]?)?)$/i;
// a running head or foot that ends with the page number ("Version December 7, 2019 submitted to Materials S7 of S31")
const rePageTail = /(?:^|\s)(?:S\d{1,4}\s*(?:\/|of)\s*S\d{1,4}|page\s+S?\d{1,4}(?:\s*(?:\/|of)\s*S?\d{1,4})?|for\s+peer\s+review\s+\d{1,4}\s+of\s+\d{1,4})$/i;
const reEnergyWord = /hartree|\ba\.u\.|kcal|kj\b|\bev\b|cm-1|cm−1|scf done|\bSCF\s*(?:\([^)]*\)\s*)?[=:]|energy|energies|enthalp(?:y|ies)|gibbs|imaginary|frequenc|nimag|zpe|zpve|\bE\s*[(=:]|\b(?:HF|MP2|CCSD\(T\))\s*=|\bG\s*[(=:]|\bH\s*[(=:]|エネルギー|振動数/i;
// (the same as whole words, for a name before the symbol of its energy: "SE-ES, E = -929.99" names SE-ES)
const reEnergyWordLead = /^[Δ∆]?(?:(?:E|G|H|U|S|HF|MP2|CCSD|ZPE|ZPVE|SCF)(?![\w-])|(?:energy|energies|electronic|gibbs|free|enthalpy|sum|total|thermal|zero|imaginary|lowest|freq\w*|nimag|number|charge|multiplicity)(?!\w)|エネルギー|電荷)/i;
// the symbol of an energy with its index ("EZP", "Etot", "G298", "E_el"), the first one that has its value after some text, and the
// words of an energy at the end of the text before the value ("TS1 SCF energy", "Conformer 1 (relative total energy")
const ENERGY_INDEX = String.raw`[EGHU](?:0|298(?:\.15)?|_\w+|E|ZP(?:V?E)?|SCF|DFT|HF|TOT|tot|el|elec|corr|rel|solv?|gas)`;
const reEnergyIndex = new RegExp(`^[Δ∆]?${ENERGY_INDEX}(?![\\w-])`);
const reEnergyValue = new RegExp(`^(.*?\\S)\\s+[Δ∆]?(?:E|G|H|HF|SCF|ZPV?E|${ENERGY_INDEX})\\s*(?:\\([^()]{1,24}\\)\\s*[‡≠]?\\s*(?:[=:：]\\s*[-−+]?\\s?\\d|[-−]\\s?\\d+\\.\\d)|[‡≠]?\\s*[=:：]\\s*[-−+]?\\s?\\d)`);
const reEnergyTail = new RegExp(String.raw`(?:^|[\s,;(–-]+|(?=Sum\s+of\s))(?:(?:avg\.?|average|mean|sum\s+of|and|total|rel(?:ative|\.)?|absolute|final|reference|internal|electron(?:ic)?|nuclear(?:\s+repulsion)?|exchange\S*|correlation|coulomb|dispersion|single[\s-]?point|sp|scf|r?hf|u?hf|dft|cas(?:scf|pt2)|(?:(?:c-?|ief-?)?pcm|smd|cosmo|gas[\s-]phase)|gibbs|free|thermal|corrections?\s+to|(?:un)?corrected|zero[\s-]?point|vibrational|potential|kinetic|interaction|binding|solvation|activation|reaction|formation|stabili[sz]ation|dissociation|excitation|ionization|deformation|distortion|strain|calculated|computed|optimi[sz]ed|lowest|minimum)[\s-]+)*(?:energy|energies|enthalpy|enthalpies|entropy|zpv?e)\s*(?:\([^()]*\)|(?:in|at)\s+[^\s=:]+(?:\s+K)?)?$`, 'i');
const reEnergyLead = /^[Δ∆]?(?:E|G|H|U|S|HF|MP2|CCSD|ZPE|ZPVE|SCF|energy|energies|electronic|gibbs|free|enthalpy|sum|total|thermal|zero|imaginary|lowest|freq|nimag|number|charge|multiplicity|エネルギー|電荷)/i;
// a.u. is "a.u.", "au" or "AU"; "Au" is gold ("Cartesian coordinates of the Au complex")
const reBohr = /\bbohrs?\b|ボーア/i, reAu = /(?<![\w])(?:a\.\s?u\.?|A\.\s?U\.?|au|AU)(?![\w])|[Aa][Tt][Oo][Mm][Ii][Cc]\s+[Uu][Nn][Ii][Tt][Ss]?|原子単位/, reCoordWord = /coordinat|cartesian|geometr|xyz|\bstructures?\b|\b(?:atomic\s+)?positions\b|\borientation\b|座標/i;
const reAngstrom = /angstr|angstroem|Ångstr|[ÅÅ]|オングストローム/i;
const reNotCoordUnit = /hartrees?\s*\/\s*bohr|force|gradient|勾配/i;
// headings of tables that have the layout of coordinates but hold other values
// headings of tables that are not coordinates: forces, gradients, displacements, and the normal modes of a Gaussian
// frequency calculation ("Frequencies --", "IR Inten --", "Atom  AN  X  Y  Z")
// tables of NMR shifts, atomic charges or energies per atom under their heading ("1H NMR chemical shifts (ppm)", "NBO
// charges", "Energy (Hartree)"); not on a line about coordinates or a Gaussian route line ("# B3LYP/6-31G(d) NMR")
const reValueTable = /spin\s+(?:densit(?:y|ies)|populations?)|fukui|wiberg|mayer\s+bond|bond\s+(?:lengths?|distances?|orders?|ind(?:ex|ices))|(?:selected|key|main|important|interatomic)\s+(?:lengths?|distances?)|chemical\s+shifts?|shielding|\bppm\b|\bnmr\b|\bnbo\b|mulliken|hirshfeld|natural\s+(?:population|charges?)|\b(?:atomic|partial|esp|cm5|apt)\s+charges?\b|^(?:\S+\s+)?charges\s*(?:\([^)]*\))?$|^(?:electronic\s+|total\s+|relative\s+|free\s+)?energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
const reOtherTable = /hartrees?\s*\/\s*bohr|frequencies\s*--|red\.\s*masses\s*--|frc\s+consts\s*--|ir\s+inten\s*--|^\s*atom\s+an\b/i;
const reEnergyHead = /^(?:electronic\s+|total\s+|relative\s+|free\s+)?energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
// headings of tables of a quantity of each atom (shifts, charges, energies with a unit)
const reQuantityHead = /chemical\s+shifts?|shielding|\bppm\b|mulliken|hirshfeld|natural\s+(?:population|charges?)|\b(?:atomic|partial|esp|cm5|apt)\s+charges?\b|^(?:\S+\s+)?charges\s*(?:\([^)]*\))?$|energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
// (words of a method, not of a table: "Force field optimized coordinates", "generalized gradient approximation")
const reMethodWord = /\b(?:molecular\s+)?force[\s-]*fields?\b|\bgradient[\s-]*(?:approximation|corrected|optimi[sz](?:ed|ation)|based|descent)\b/gi;
const reOtherWord = /\bforces?\b|gradient|displacement|velocit|勾配/i;
// Whether rows under the heading of a table of other values are the coordinates of a molecule all the same ("Conformer 1
// for NMR calculation", "MMFF force field"): no two atoms closer than half the sum of their radii, and each atom bonded to
// another (in angstrom or in Bohr). The three values of a table of shifts, charges or forces give points far apart or
// on top of each other.
function looksMolecule(atoms) {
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
function surelyXyz(atoms) {
  if (atoms.length < 10 || atoms.length > 2000) return false;
  const rows = atoms.map(a => a.coords.map(String));
  return rows.every(r => r.every(v => /\.\d{4,}$/.test(v))) && [0, 1, 2].filter(c => rows.some(r => +r[c] > 0) && rows.some(r => +r[c] < 0)).length >= 2 && looksMolecule(atoms);
}

// Units written after a quantity: "coordinates (Å)", "E (a.u.)", "energy in atomic units", "Units=nm". A unit after a
// coordinate word is the unit of the coordinates; one after an energy, dipole or length word is not, wherever it stands
// on the line ("Cartesian coordinates (Å), E (a.u.)" is in Å; "Cartesian coordinates (a.u.) and bond lengths (Å)" in Bohr).
const UNIT = String.raw`(?:a\.?\s?u\.?|a_?0|a\u2080|atomic\s+units?|bohrs?|hartrees?|eh|kcal\s*/\s*mol|kj\s*/\s*mol|ev|debye|cm-1|[\u00C5\u212B]|angstr\w*|\u00C5ngstr\w*|nm|pm|nanomet(?:er|re)s?|picomet(?:er|re)s?)`;
const reCoordUnit = new RegExp(String.raw`(?:coordinat\w*|cartesian|geometr\w*|xyz|座標)\s*(?:\(\s*(?:in\s+)?(${UNIT})\s*\)|\[\s*(?:in\s+)?(${UNIT})\s*\]|(?:in|/)\s+(${UNIT})(?![\w])|(?:are|is)\s+(?:(?:given|reported|listed|shown)\s+)?in\s+(${UNIT})(?![\w]))`, 'gi');
// the unit of each axis in a column heading ("Atom X (a.u.) Y (a.u.) Z (a.u.)")
const reAxisUnit = new RegExp(String.raw`(?<![\w])[XYZxyz]\s*(?:\(\s*(${UNIT})\s*\)|\[\s*(${UNIT})\s*\]|/\s*(${UNIT})(?![\w]))`, 'gi');
const reOtherUnit = new RegExp(String.raw`(?<![\w])(?:[ΔΔ∆]?[EGH]|energ(?:y|ies)|enthalp(?:y|ies)|dipole(?:\s+moments?)?|(?:bond\s+)?lengths?|distances?|frequenc(?:y|ies)|wavelengths?)\s*(?:\(\s*(?:in\s+)?${UNIT}\s*\)|\[\s*(?:in\s+)?${UNIT}\s*\]|(?:in|/)\s*${UNIT}(?![\w]))`, 'gi');
const reUnitsIs = /\bunits?\s*[=:]\s*(nm|pm)(?![\w])/i;
// (written without points, the atomic unit is "au" or "AU": "Au" is gold, and "a U" is not a unit: "Coordinates in a U-shaped
// pocket")
const notAu = u => { const k = u.replace(/[.\s]/g, ''); return /^[aA][uU]$/.test(k) && k !== 'au' && k !== 'AU'; };
// (the Bohr radius: "x/a0", "Coordinates (a₀)"; "A0" is a label)
const unitKind = u => notAu(u) ? null : /^(?:a\.?\s?u\.?|atomic|bohr)/i.test(u) || /^a(?:_?0|\u2080)$/.test(u) ? 'bohr' : /^(?:[\u00C5\u212B]|angstr|\u00C5ngstr)/i.test(u) ? 'angstrom' : /^(?:nm|nanomet)/i.test(u) ? 'nm' : /^(?:pm|picomet)/i.test(u) ? 'pm' : null;
// The unit of coordinates a line states: 'angstrom', 'bohr', 'nm', 'pm', null (none stated) or 'conflict' (two units
// given for the coordinates). nm and pm count only after a coordinate word ("Coordinates (nm)") or as "Units = nm", so
// a wavelength ("589.3 nm") is never taken for the unit.
// (every unit read below has one of these in the line; most lines have none, and are not looked at further)
const reUnitHint = /bohr|a\.?\s?u|a_?0|a\u2080|atomic|angstr|[\u00C5\u00E5\u212B]|nm|pm|nanomet|picomet|ボーア|原子単位|オングストローム|^[!#$]|^units|^nr\s/i;
function unitOf(text) {
  if (!reUnitHint.test(text)) return null;
  // ("AU" followed by a word in a line written in capitals is gold: "GEOMETRY IN AU CLUSTER")
  if (!/[a-z]/.test(text)) text = text.replace(/(?<![\w.])AU(?=\s+[A-Z]{2,})/g, 'Au');
  // ORCA keyword line with Bohrs or Angs (a comment runs from # to the next # or the end of the line); nothing else on
  // the line is read ("! HF def2-SVP # Bohrs was tried #" is in angstrom)
  if (/^!/.test(text)) {
    const k = text.replace(/#[^#]*(?:#|$)/g, ' '), b = /(?:^|[\s!])bohrs(?=\s|$)/i.test(k), a = /(?:^|[\s!])angs(?=\s|$)/i.test(k);
    return a && b ? 'conflict' : b ? 'bohr' : a ? 'angstrom' : null;
  }
  // a Gaussian route line with Units=AU or Units=Ang (not in a comment after !); a line starting with # says nothing
  // else about the unit (an ORCA comment "# Bohrs")
  if (/^#/.test(text)) return gaussianUnits(text.replace(/!.*/, ''));
  // the unit of an ORCA %coords block ("Units Angs", "Units Bohrs # comment"); other words ("Units au") are read below
  if (/^units\s+(?:angs|bohr)\w*(?:\s*#.*)?$/i.test(text)) return /^units\s+angs/i.test(text) ? 'angstrom' : 'bohr';
  // (a unit of forces or gradients is not that of coordinates; "Force field optimized coordinates (Bohr)" still states one)
  if (reNotCoordUnit.test(text) && ![...text.matchAll(reCoordUnit)].length) return null;
  if (/^\$coord/i.test(text)) return /angs/i.test(text) ? 'angstrom' : 'bohr';
  // Molpro's table of atomic coordinates ("NR  ATOM  CHARGE  X  Y  Z") is in Bohr
  if (/^nr\s+atom\s+charge\s+x\s+y\s+z$/i.test(text)) return 'bohr';
  const said = new Set([...text.matchAll(reCoordUnit)].map(m => unitKind(m[1] || m[2] || m[3] || m[4])).filter(Boolean));
  for (const m of text.matchAll(reAxisUnit)) { const u = unitKind(m[1] || m[2] || m[3]); if (u) said.add(u); }
  const m = reUnitsIs.exec(text); if (m) said.add(m[1].toLowerCase());
  if (said.size > 1) return 'conflict';
  if (said.size) return [...said][0];
  const rest = text.replace(reOtherUnit, ' ');
  // (a number is taken from its first digit and in one way only, so that a long run of digits is passed over once)
  // "a.u." right after a number is the unit of that value (an energy: "E = -76.40 a.u."), not of the coordinates
  // ("G = -1234.56 (a.u.)" too)
  const au = rest.replace(/[-+]?(?:(?<!\d)\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?\s*(?:\(\s*(?:a\.?u\.?|hartrees?|eh)\s*\)|(?:a\.?u\.?|hartrees?|eh)(?![\w]))/gi, ' ');
  // "a.u." with a word about coordinates, or alone on a line (an XYZ comment line "a.u."); not on a line about an
  // energy where it does not follow the coordinate word ("Geometry of water; free energy is given in a.u.")
  const energyToo = reEnergyWord.test(au.replace(/a\.u\./gi, ' ')) || /\benergetics?\b|\bthermo(?:chem|dynam)/i.test(au);
  // ("AU" without points in a line written in capitals is as likely gold: "CARTESIAN COORDINATES OF THE AU COMPLEX";
  // a line with only the unit, "AU" or "(AU)", is the unit)
  const auHere = reAu.test(au) && (/[a-z]/.test(au) || /a\.\s?u|A\.\s?U|ATOMIC\s+UNIT|原子単位/.test(au) || unitOnly(rest));
  if (reBohr.test(rest) || (auHere && ((reCoordWord.test(rest) && !energyToo) || unitOnly(rest)))) return 'bohr';
  if (reAngstrom.test(rest)) return 'angstrom';
  return null;
}

// The name of a structure for the title of a file whose coordinates are in the unit `unit`: a unit stated in the name
// that is another unit ("H2 (Bohr)" over coordinates written in angstrom) is taken out, so that the file is not read in
// that unit again. Returns the name unchanged when it states no unit or the same one.
const reUnitWord = new RegExp(String.raw`\s*(?:\bunits?\s*[=:]\s*${UNIT}(?![\w])|\(\s*(?:in\s+)?${UNIT}\s*\)|\[\s*(?:in\s+)?${UNIT}\s*\]|(?:(?:are|is)\s+)?(?:in|/)\s+${UNIT}(?![\w])|(?<![\w])(?:bohrs?|a\.\s?u\.?|au|atomic\s+units?|angstr\w*|\u00C5ngstr\w*)(?![\w])|[\u00C5\u212B]|ボーア|オングストローム|原子単位)`, 'gi');
export function plainTitle(name, unit) {
  const s = String(name || '');
  const u = unitOf(s.replace(/\s+/g, ' ').trim());
  if (u === null || u === unit) return s;
  // "(coordinates in Bohr)" leaves "(coordinates )": the brackets go too
  // (a.u. right after a number is the unit of an energy, "E = -460.12 a.u.", and stays)
  const out = s.replace(reUnitWord, (w, ...r) => { const at = r[r.length - 2], u = /([aA]\s*[uU])\s*[)\]]?\s*$/.exec(w); return (u && notAu(u[1])) || (/^\s*[aA]\.?\s?[uU]\.?\s*$/.test(w) && /\d\s*$/.test(s.slice(0, at))) ? w : ' '; }).replace(/[(\[]\s*(?:(?:cartesian|xyz)\s+)?(?:coordinates?|geometry)?\s*[)\]]/gi, ' ').replace(/[,;]\s*(?:(?:cartesian|xyz)\s+)?(?:coordinates?|geometry)\s*(?=[)\]])/gi, '').replace(/\s+/g, ' ').replace(/^[\s,;:]+|[\s,;:]+$/g, '');
  return unitOf(out) === null ? out : 'structure';
}

// "All coordinates are in Bohr.", "Cartesian coordinates (Å)": a statement of the unit, not a name.
const unitOnly = text => !/[A-Za-z0-9\u3040-\u30FF\u4E00-\u9FFF]/.test(text.replace(/(?<![\w])(?:[aA]\.\s?[uU]\.?|au|AU)(?![\w])/g, '').replace(/\b(?:all|are|is|in|of|the|given|reported|listed|units?|cartesian|coordinates?|optimized|geometr(?:y|ies)|xyz|bohrs?|angstroe?ms?|nm|pm|\u00C5ngstr\u00F6ms?|atomic)\b/gi, '').replace(/[\u00C5\u212B]|座標|単位|ボーア|オングストローム|原子単位|直交|は|の|で|す|を|示|。/g, ''));

// a method and basis set ("B3LYP/6-31G(d)", "ωB97X-D/def2-TZVP (SMD, DCM)")
const reGapFile = /\.(?:log|out|gjf|com|xyz|fchk|chk)\b/i;
const reBasisSet = /\/\s*(?:6-31|6-311|3-21|def2-|ma-def2|(?:aug-|jun-|may-)?cc-p|sto-3g|lanl2dz|sdd\b|tzvp|svp)/i;
// (a wavenumber may run on into its unit: "Lowest Frequency = 11.5986cm-1")
const reEnergyNumber = new RegExp(`(?:^|[\\s=:：(,])[${MINUS_CLASS}+-]?\\d+(?:\\.\\d+)?(?:(?=cm(?:[${MINUS_CLASS}-]1|⁻¹)(?![\\w.]))|(?![\\w.]))`);
// A name from a line of text: the text itself, or the part before the number of a line like "TS1: -1234.5 Hartree".
const reCutSymbol = /^[a-z](?:\s+[-−]?\d+\.\d{3,}){3}$/;
// characters of the Symbol font that a PDF gives as private ones (U+F044 for the capital delta, U+F02D for the minus sign)
const SYMBOL_FONT = 'abgdezhqiklmnxoprstufjcywABGDEZHQIKLMNXOPRSTUFCYW()+,-./:;<=>[]{|}0123456789\xA2\xB2\xB0\xB1\xB4\xB7', SYMBOL_TEXT = 'αβγδεζηθικλμνξοπρστυφφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ()+,−./:;<=>[]{|}0123456789′″°±×•';
const fromSymbolFont = s => /[\uF020-\uF0FF]/.test(s) ? s.replace(/[\uF020-\uF0FF]/g, c => SYMBOL_TEXT[SYMBOL_FONT.indexOf(String.fromCharCode(c.charCodeAt(0) - 0xF000))] ?? c) : s;
// a line as it is read for a name: the characters of the Symbol font, and a minus sign that was copied as several hyphens with a
// soft hyphen among them ("B3LYP-\u00AD\u2010D3", "E = -\u00AD\u2010563.92") as one
const reSoftMinus = new RegExp(`[-${MINUS_CLASS}]\\u00AD(?:[-${MINUS_CLASS}]|(?=\\.?\\d))`, 'g');
const plainLine = raw => { const s = fromSymbolFont(raw); return s.includes('\u00AD') ? s.replace(reSoftMinus, '-') : s; };
// lines that hold a result or a method and no name: the number of imaginary frequencies ("no imaginary frequency", "νi = -123 cm-1",
// "ni = 0"), an energy with its index or a part of it ("ESCF = -232.0171 Ha", "Nuclear repulsion energy = 868.2"), a row of a table of charges, a method in parentheses,
// a reference, the line of Olex2 and headings of columns
// (also the end of the reference of Gaussian, "Inc.: Wallingford CT, 2004")
const reReference = /^\d{1,3}\s+[A-Z]\.\s.*,\s(?:19|20)\d\d,\s\d+,\s\S+$|\bWallingford,?\s+(?:CT|Connecticut)\b/;
const reNoName = new RegExp([
  // (sentences and labels on the frequencies, a value whose label is on the line above, a label whose value was lost)
  String.raw`^the\s+number\s+of\s+imaginary\s+freq`, String.raw`^(?:this|the)\s+structure\s+has\s+(?:no|one|two|\d+)\s+imaginary\s+freq`, String.raw`^all\s+(?:the\s+)?(?:\w+\s+)?frequencies\s+(?:are|were)\s+(?:real|positive)\b`, String.raw`^(?:number\s+of\s+)?negative\s+eigenvalues?\b`,
  String.raw`^=\s*[-${MINUS_CLASS}]?\s?\d`, String.raw`^[-${MINUS_CLASS}]?\s?\d+\.\d+\s*(?:hartrees?|a\.\s?u\.|au|Eh|kcal|kJ|eV)(?![\w])`, String.raw`^[-${MINUS_CLASS}]\d+\.\d+$`, String.raw`^[^\s=]+\s*=\s*(?:hartrees?|a\.?\s?u\.?|Eh)$`,
  // (an energy in a solvent or of a single point, and a frequency, without other words: "E solvent= -2892.62", "SP = -325.0777", "freq=28.99")
  String.raw`^(?:[EGH]\s+(?:in\s+)?(?:solvent|solv|soln?|solution|gas)|SP)\s*[=:]\s*[-${MINUS_CLASS}]?\s?\d+\.\d+\s*(?:hartrees?|a\.?\s?u\.?|Eh)?$`, String.raw`^freq(?:uency)?\s*[=:]\s*[-${MINUS_CLASS}]?\d+(?:\.\d+)?\s*(?:i\s*)?(?:cm.*)?$`,
  String.raw`^for\s+completeness\s+-\s+the\s+gibbs\b`, String.raw`^final\s+gibbs\s+free\s+energy\s*\.{3}`, String.raw`^\d+\s+cycles\.?$`, String.raw`^(?:method|molecular\s+term)\s*[:=]`, String.raw`^[ΣΠ][gu]?[+-${MINUS_CLASS}]?$`,
  String.raw`^no\s+imaginary\s+frequenc(?:y|ies)\.?$`, String.raw`^(?:num(?:ber)?\.?\s+|#\s*)(?:of\s+)?imaginary\s+freq`, String.raw`^(?:one|two|three|\d+|the|lowest)\s+imaginary\s+frequenc(?:y|ies)\b`, String.raw`^(?:R|U|RO)HF\s*[=:]\s*[-${MINUS_CLASS}]?\d`, String.raw`^(?:(?:C-?|IEF-?)?PCM|SMD|COSMO)\s+(?:SCF|E|G|H)\b[^=:]{0,30}[=:]\s*[-${MINUS_CLASS}]?\s?\d`, String.raw`^[νvn]i\s*[=:]\s*[-${MINUS_CLASS}]?\d+(?:\.\d+)?\s*(?:i\s*)?(?:cm.*)?$`, String.raw`^(?:[νv]|ν(?:min|max|imag))\s*[=:]\s*[-${MINUS_CLASS}]?\d+(?:\.\d+)?\s*(?:i\s*)?cm`,
  String.raw`^[Δ∆]?[EGH](?:SCF|SFC|el|elec|tot|total|ZPE|ZPVE|HF|DFT|rel|corr|solv?|gas|0|298(?:\.15)?|(?:298|0)\s?K)\s*[=:]\s*[-${MINUS_CLASS}]?\s?\d+(?:\.\d+)?\s*(?:Ha|Eh|hartrees?|a\.?\s?u\.?|kcal\b.*|kJ\b.*|eV)?\.?$`,
  String.raw`^(?:nuclear\s+repulsion|(?:one|two)[- ]electron|coulomb|exchange\S*|kinetic|potential|total\s+dft|dispersion|solvation)\s+energy\s*[=:]`, String.raw`^\S+(?:\s+[+-]?\d\.\d{2}){3,}$`, String.raw`^\((?=.*(?:B3|PBE|BP86|TPSS|SCAN|M0[56]|MN1[25]|B97|LYP|LANL|SDD|def2|6-31|cc-p|TZ|SVP|MP2|CCSD|HF))(?:[\wω+*,()-]+\/)+[\wω+*,()-]+\)\.?$`,
  reReference.source, String.raw`^\d{1,3}\s+cartesians$`, String.raw`^exported\s+from\s+olex2?$`, String.raw`^energies\s+\(hartrees?\)\s+cartesian\s+coordinates\b[^:]*$`, String.raw`^no\.?\s+cartesian\s+coordinates,\s+energies$`,
  // (the comment line of extended XYZ: the cell and the columns of the rows)
  String.raw`(?:^|\s)properties\s*=\s*"?\w+:[SRIL]:\d`, String.raw`^lattice\s*=\s*"`,
  // (headings of the tables of Molpro, NWChem, Psi4 and Q-Chem)
  String.raw`^atomic\s+coordinates$`, String.raw`^output\s+coordinates\s+in\s+\S+(?:\s+\([^)]*\))?$`, String.raw`^geometry\s+\(in\s+\w+\)[\s,:]*$`, String.raw`^(?:i|n|no\.?|#)\s+atoms?(?:\s+[xyz](?:\s*\([^)]*\))?){3}$`, String.raw`^standard\s+nuclear\s+orientation\b.*$`].join('|'), 'i');
// a line of methods and basis sets only ("B3LYP/6-311++G(d,p) MP2/aug-cc-pVTZ"), or of a unit ("(Hartree/Particle)"); "TS2/3" and
// "2a/2b" are names
const reFunctionalOrBasis = /B3|LYP|PBE|BP86|B97|TPSS|SCAN|M0[5-8]|M11|MN1[25]|PW[69]|B2|BH|HSE|X3|HF|DFT|MP[2-4]|CC|CAS|NEVPT|DLPNO|MRCI|QCI|xTB|GFN|AM1|PM[367]|DFTB|G[34]|CBS|APF|OPBE|SOGGA|N12|SMD|PCM|COSMO|LAN|SDD|def-?2|[36]-[23]\d|STO|DZ|TZ|QZ|SV|aug|ma-|gen|(?<!M)ECP|BS|ANO|SARC|ZORA|DKH|x2c|pob|basis/i;
const isMethod = s => /^(?:[\w()+*,'ω-]+(?:\/{1,2}[\w()+*,'ω-]+)+(?:\s+|$))+$/.test(s) && (reFunctionalOrBasis.test(s) || !/^[A-Za-z]{0,5}-?\d{1,3}[a-z]?['′]?\/[A-Za-z]{0,5}-?\d{1,3}[a-z]?['′]?$/.test(s));
const isResult = raw => {
  const s = plainLine(raw).trim();
  // (also the words of an energy only, alone or before its value: "Avg. Energy: -920.05 au")
  return reNoName.test(s) || (s.length < 200 && /energ|enthalp|entrop|zpv?e/i.test(s) && s.split(/[:=：]|\s[-−]?\d+\.\d/)[0].trim().replace(reEnergyTail, '') === '');
};
// the name of a structure in a line over its rows; a line of a result is none, but it is a heading (the rows under it are
// those of a new structure)
const nameOf = raw => isResult(raw) ? '' : titleOf(raw);
const isHeading = raw => titleOf(raw) !== '';
// The text before and after the last of , ; ( in a text, without the spaces around it: what
// /^(.*?)\s*[,;、，(]\s*([^,;、，(]*)$/.exec(text) gives (the expression tries every division of a long text), or null.
function lastPart(text) {
  const k = Math.max(...[',', ';', '、', '，', '('].map(c => text.lastIndexOf(c)));
  if (k < 0) return null;
  const before = text.slice(0, k).trimEnd();
  return /[\n\r\u2028\u2029]/.test(before) ? null : [text, before, text.slice(k + 1).trimStart()];
}
// the name before the thermochemistry of a Gaussian output on the same line ("[M(H2O)9]3+ Sum of electronic and thermal Free Energies=
// -1128.7393", "TS1 Zero-point correction= 0.2"): [, the name, the energies]
const reThermo = /^(?=.{0,120}?\s(?:sum\s+of\s+electronic|zero-point\s+correction|thermal\s+correction))(\S(?:.*?\S)?)\s+((?:sum\s+of\s+electronic\s+and\s+(?:zero-point|thermal(?:\s+free)?)\s+(?:energies|energy|enthalpies|enthalpy)|zero-point\s+correction|thermal\s+correction\s+to\s+(?:gibbs\s+free\s+)?(?:energy|enthalpy))\s*(?:\([^()]*\)\s*)?[=:]\s*[-−]?\s?\d.*)$/i;
function titleOf(raw) {
  raw = plainLine(raw);
  // (a rule of dashes or points before or after the name, in text copied without line breaks, is left out)
  const s = raw.replace(/[　 \t]/g, ' ').trim().replace(/^[-=_.]{8,}\s+(?=\S)(?!.*\d\.\d{3})/, '').replace(/(\S)\s+[-=_.]{8,}(?:\s.*)?$/, '$1').replace(/^(?:[•●■*\-–]|\.(?=\s+[A-Za-z]))\s+/, '').replace(/\(\s+(?=[+\-−]?\d)/g, '(');
  if (!s || /^[.,;:]+$/.test(s) || /^cont(?:inued)?\.?$/i.test(s)) return '';
  // a row whose symbol lost its capital ("r 4.8516 -0.1859 -0.0044" of Br) is not a name
  if (reCutSymbol.test(s)) return '';
  // the caption of a spectrum above the rows is not the name of a structure
  if (/^(?:figure|fig\.?)\s*S?\d+\w?[.:]?\s.{0,60}\bspectr(?:um|a)\b/i.test(s)) return '';
  // the heading of the table before the name on one line, "Cartesian coordinates (Å) Methanol"
  const head = /^(?:optimi[sz]ed\s+)?(?:cartesian\s+)?coordinates\s*(?:\((?:in\s+)?(?:Å|Å|angstroms?)\)|in\s+(?:Å|Å|angstroms?))\s*[:.]?\s+(?=[A-Za-z0-9[(])(?!(?:of|for|and|at|from|with|atom)\b)/i.exec(s);
  if (head) return titleOf(s.slice(head[0].length));
  // the name before the energy of a Gaussian output ("E SCF Done: -11529.19 A.U.", also a name of one letter; the number of
  // atoms may stand before it in text without line breaks)
  const done = /^(?:\d{2,4}\s+(?=\S*[A-Za-z]))?(\S(?:.{0,80}?\S)?)\s+SCF\s+Done\s*[:=]/i.exec(s);
  if (done) return done[1].replace(/[,;:]$/, '');
  const thermo = reThermo.exec(s);
  if (thermo && /[A-Za-z]/.test(thermo[1]) && !/[=:：]|\d\.\d{3}/.test(thermo[1])) return titleOf(thermo[1]);
  // the output file before its energies ("3-dimer.log SCF (B3PW91) = -4125.29")
  const file = /(?:^|\s)(\S+\.(?:log|out))\s+(?:SCF|HF|E)\b[^=]{0,30}=/i.exec(s);
  if (file) return file[1];
  // the name before the method and the energy ("cP5 S0 B3LYP/6-31G* E(au): -14593.4950447")
  const au = /^(\S.{0,80}?)(?:\s+\S+\/\S+)?\s+E\s*\((?:au|a\.u\.|hartrees?|eh)\)\s*[:=]?\s*[-−]\s?\d/i.exec(s);
  if (au && !isMethod(au[1])) return au[1].replace(/[,;:]$/, '');
  // the name before the energy of Gaussian with its method ("Scheme 3 Structure C E(RB3LYP) = -1858.44645747 Is +20.5 kcal/mol")
  const method = /^(\S.{0,80}?)\s+E\((?:R|U|RO)[A-Za-zωw][\w+-]*\)\s*=\s*[-−]?\s?\d/.exec(s);
  if (method && /[A-Za-z]/.test(method[1]) && !reEnergyWordLead.test(method[1]) && !isMethod(method[1])) return method[1].replace(/[,;:]$/, '');
  // the heading of Gaussian's input section, with or without the charge that followed it, is not a name
  if (/^symbolic\s+z-?matrix\s*:?$/i.test(s)) return '';
  // the unit of an energy carried over to a line of its own ("Gibbs free energy (G) = -1682.78 ⏎ Hartree")
  if (/^[(\[]?\s*(?:hartrees?|a\.?\s?u\.?|eh|kcal\s*\/\s*mol|kj\s*\/\s*mol|ev)\s*[)\]]?$/i.test(s)) return '';
  // decimals only: what is left of a row cut off at the top of a copy ("2.578231 ⏎ H 2.21 2.81 1.75") is not a name
  // (each value takes all its digits, so that values written with no space between them are divided in one way only)
  if (/^(?:[+\-−]?\d*\.\d+(?:\s+|(?=[+\-−.])|$))+$/.test(s) || /^[+\-−]?(?:\d*\.\d+|\d+\.?)[eEdD][+\-−]?\d+$/.test(s)) return '';
  // a row of numbers from a table of energies ("1 -1036.829692 0 100.00%") is not a name
  if (/^(?:[+\-−]?\d+(?:\.\d+)?%?(?:\s+|$)){3,}$/.test(s) && /\d\.\d/.test(s)) return '';
  // a heading with the energies of the structure after its name ("Cartesian Coordinates and Raw Energies for 1DFT 1DFT SCF
  // (BP86) Energy = -2980.149 ...")
  const of = /^(?:cartesian\s+)?coordinates\s+and\s+(?:\w+\s+){0,3}energ(?:y|ies)\s+(?:for|of)\s+(\S+)(?=\s.*[=:]\s*[-−]?\d)/i.exec(s);
  if (of) return of[1];
  // the title of a table of coordinates that only mentions the energy ("Table S8. The coordinates for the lowest energy
  // conformers of 2. 2-01"): the label after it, or the whole title
  if (/^(?:table|figure|fig\.?)\s+S?\d+\w?\s*[.:]/i.test(s) && /coordinat|geometr/i.test(s) && reEnergyWord.test(s) && !/[=＝]|\d\.\d/.test(s)) {
    const label = /[a-z\d]\.\s+(\S*\d\S*)$/.exec(s);
    return label && /[-A-Za-z]/.test(label[1]) ? label[1] : s.replace(/[:：]\s*$/, '').replace(/\s*\(\s*(?:free\s+)?energy$/i, '').slice(0, 120);
  }
  // the label of a value on the next line ("G(H ⏎ 2O)= ⏎ -2328.75") is not a name
  if (/[=＝]$/.test(s)) return '';
  // a line of methods and basis sets only is not a name
  if (isMethod(s)) return '';
  // the label of an energy whose value is on the next line, led by the method ("ωB97X-D free energy in solution ⏎ (au) -6209.47")
  if (reEnergyWord.test(s) && /^(?:[ωw]B97\S*|B3LYP\S*|CAM-B3LYP\S*|M0[56]\S*|MN15\S*|PBE\S*|TPSS\S*|BP86\S*|r2SCAN\S*|MP2\S*|CCSD\S*|DLPNO\S*)\s/i.test(s)) return '';
  // a correction to an energy ("G correction = 0.384430", "D3(0) correction= -0.00406571") is not a name
  if (/^(?:(?:grimme(?:['’]s)?|D[234]\S*|dispersion|thermal|gibbs|free|energy|enthalpy|entropy|zero[- ]point|ZPE|[Δ∆]?[EGH]|BSSE|CP|counterpoise|solvation|solvent|to|the)\s+){1,6}corrections?\s*(?:\([^)]*\))?\s*[=:：]\s*[+\-−]?(?:\d+|\d*\.\d+)(?:[eEdD][+\-−]?\d+)?(?:\s*(?:hartrees?|a\.?u\.?|kcal\s*\/\s*mol|kj\s*\/\s*mol))?$/i.test(s)) return '';
  // the unit of an energy and its value carried over to a line of their own ("ωB97X-D free energy in solution ⏎ (au) -6209.47")
  if (/^\(\s*(?:au|a\.u\.|hartrees?|eh|kcal\s*\/\s*mol|kj\s*\/\s*mol|ev)\s*\)\s*[+\-−]?\d+(?:\.\d+)?$/i.test(s)) return '';
  // a line with an energy value; a title that only names the energy ("... and electronic energy (E, au)") is kept whole
  if (reEnergyWord.test(s) && (reEnergyNumber.test(s) || /[=:：]$/.test(s))) {
    // (the name goes up to the symbol of the energy: "TS1 (SMD, solvent = DCM) E = −1889.74 Hartree" is TS1 (SMD, …))
    let label = reEnergyValue.exec(s);
    // (not in the row of an atom with the energy of the next column, nor in an elemental analysis, "C, 59.55; H: 5.48")
    if (label && (/(?:\s[-−]?\d+\.\d{3,}){2}/.test(label[1]) || /\b(?:anal|calcd)\b/i.test(label[1]))) label = null;
    let lead = label ? label[1].replace(/[\s,;:：、，]+$/, '') : s.split(/[:=：]|\s[-−]?\d+\.\d/)[0].trim();
    const all = lead;
    // "Ion, energy = -75.0": the energy label after the name is dropped
    const tail = lastPart(lead);
    if (!label && tail && tail[1] && reEnergyLead.test(tail[2])) lead = tail[1].trim();
    // "M06/def2-TZVP/SMD(MeOH) single point energy: -3102.68": the label of the value with its method, not a name ("I Energy:
    // -1234.5" names structure I)
    // ("Conformer 1 (relative total energy: 0.0 kcal/mol)" is a name with its energy in parentheses)
    if (/(?:energy|energies|enthalpy|entropy|correction|frequenc(?:y|ies)|ZPE|ZPVE)\s*(?:\([^)]*\))?$/i.test(lead) && (lead.match(/\(/g) || []).length <= (lead.match(/\)/g) || []).length && /\S\/\S/.test(lead)) return '';
    // a name followed by its imaginary frequency in parentheses ("TS7b (-178.93 i cm-1)") is kept whole, as "TS7b (-178.93i cm-1)"
    if (lead === s && /^[^\s(]+\s*\([^()]*\)$/.test(s) && !reEnergyLead.test(s)) return s.slice(0, 120);
    // the words of the energy before its value ("TS1 SCF energy: -76.4", "Conformer 1 (relative total energy = 0)") are not of the name
    // (a number of one to three digits before them is the one of a compound, "3 Energy = -76.4")
    const bare = lead === all && lead !== s ? lead.replace(reEnergyTail, '') : lead, number = bare !== lead && /^\d{1,3}['′]?$/.test(bare), cut = bare !== lead && (number || /[A-Za-z]/.test(bare));
    if (number) return bare;
    if (cut) lead = bare;
    // (before the words or the symbol of an energy the text is a name also when it begins with the letters of one, "syn-8 E = -76.4",
    // "EtOH, G = ...", unless it is of another energy, "ZPE-corrected E = ...")
    const energy = reEnergyLead.test(lead) && !/^(?:[EGHSU]|HF)\s+(?:isomer|conformer|enantiomer|form|configuration|molecule|dimer|state|structure|complex)\b/i.test(lead) &&
      (!(label || cut) || reEnergyWordLead.test(lead) || reEnergyIndex.test(lead) || /\b(?:energy|energies|enthalp\w*|entropy|corrected|corrections?)\b/i.test(lead));
    return (lead.length >= 2 || cut) && lead.length < s.length && !energy && /[A-Za-z぀-ヿ一-鿿]/.test(lead) ? lead : '';
  }
  return s.replace(/[:：]\s*$/, '').slice(0, 120);
}

// Charge and multiplicity written in a title line: "I12, charge 0, mult 2", "TS1 (charge = +1, multiplicity = 2)",
// "電荷 0、多重度 2". Returns { charge, mult, rest } (rest: the line without them) or null.
// the sign may follow the number ("charge 1-", "charge: 2−")
// (a space may stand between the sign and the digits: "Charge = − 2")
const reTitleCharge = /(?:\b(?:(?:total|net|overall|molecular)\s+)?charge|電荷)\s*[=:：]?\s*([+\-]?)\s?(\d{1,2})([+\-]?)(?![\d.])/i;
const reTitleMult = /(?:\b(?:spin\s+)?mult(?:iplicity)?\.?|多重度)\s*[=:：]?\s*(\d{1,2})(?![\d.])/i;
// "Spin = 1" next to a charge: not read as the multiplicity (it can mean the spin S), only left out of the name
const reTitleSpin = /\bspin\s*[=:：]\s*\d{1,2}(?![\d.])/i;
const reTitleMinus = new RegExp(`[${MINUS_CLASS}]`, 'g');
// full-width characters and the minus signs of PDFs are read as in coordinate lines ("charge −1", "多重度 ２")
function chargeMultOf(raw) {
  const text = raw.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(reTitleMinus, '-');
  const c = reTitleCharge.exec(text), m = reTitleMult.exec(text);
  if (!c && !m) return null;
  let mult = m ? parseInt(m[1], 10) : null;
  if (mult === 0) return null;
  // the state named next to a charge ("charge +2, doublet")
  const w = !m && c && /\b(singlet|doublet|triplet|quartet|quintet)\b/i.exec(text);
  if (w) mult = ['singlet', 'doublet', 'triplet', 'quartet', 'quintet'].indexOf(w[1].toLowerCase()) + 1;
  const rest = text.replace(reTitleCharge, '').replace(reTitleMult, '').replace(reTitleSpin, '').replace(/\(\s*[,;、，]?\s*\)|\[\s*[,;、，]?\s*\]/g, '')
    .replace(/(?<![\s,;、，])[\s,;、，]*[,;、，]\s*$/, '').replace(/^\s*[,;、，]\s*/, '').replace(/\s*[,;、，]\s*(?=[,;、，])/g, '')
    // ("TS1 | multiplicity 3 (UKS)")
    .replace(/\s*\|\s*(?=\(|\||$)/g, ' ').trim();
  // a sign on both sides ("charge -1-") is not read
  if (c && c[1] && c[3]) return null;
  const charge = c ? parseInt(c[2], 10) * ((c[1] || c[3]) === '-' ? -1 : 1) : null;
  return { charge, mult, rest };
}

// A line that starts a file in the box: "=== name.ext ===" (written by the page when files are opened).
const reFileLine = /^=== (.+) ===\s*$/;

// Section 1a of parseLines (see there). Changes tokens and cleaned in place; returns nothing.
const isSign = t => t === '-' || t === '+';
const isBare = t => isNum(t) && !/^[+-]/.test(t);
function reflowWrappedRows(rawLines, cleaned, tokens, fixes) {
  const N = tokens.length;
  const raw = i => rawLines[i].replace(new RegExp(`[${MINUS_CLASS}]`, 'g'), '-').trim().split(/\s+/).filter(Boolean);
  const page = i => tokens[i].length && tokens[i].length <= 3 && rePageJunk.test(cleaned[i].text);
  const piece = i => tokens[i].length && !page(i) && raw(i).every(t => isSign(t) || isNum(t) || (!isNum(t) && elementOf(t)));
  const groups = t => {
    if (t.length < 8 || t.length % 4 || !t.some(hasDot)) return 0;
    for (let k = 0; k < t.length; k += 4) if (isNum(t[k]) || !elementOf(t[k]) || !t.slice(k + 1, k + 4).every(isNum)) return 0;
    return t.length / 4;
  };
  for (let i = 0; i < N; i++) {
    if (!piece(i)) continue;
    // the run ends at a blank line, unless the blank line is next to a page number (a page break)
    const nextFilled = k => { while (k < N && !tokens[k].length) k++; return k; };
    let j = i, last = i, prevPage = false; const lines = [];
    while (j < N) {
      if (piece(j)) { lines.push(j); last = j; prevPage = false; j++; continue; }
      if (page(j)) { prevPage = true; j++; continue; }
      if (!tokens[j].length && (prevPage || (nextFilled(j) < N && page(nextFilled(j))))) { j++; continue; }
      break;
    }
    i = last;
    let width = 0; for (const k of lines) width = Math.max(width, groups(tokens[k]));
    // only where a sign stands alone on its line (the mark of a wrapped cell)
    if (width < 2 || !lines.some(k => { const t = raw(k); return t.length === 1 && isSign(t[0]); })) continue;
    // stream of [token, line]; a page number is kept as a mark
    const items = [];
    for (let k = lines[0]; k <= last; k++) {
      if (page(k)) { items.push([null, k]); continue; }
      if (!tokens[k].length) continue;
      const t = raw(k);
      if (t.length === 1 && isSign(t[0])) { items.push(['\n' + t[0], k]); continue; } // a sign alone on its line
      t.forEach((x, n) => items.push([x, k, n === 0]));
    }
    // a sign alone on its line goes to the bare number that starts the next line
    for (let k = 0; k < items.length; k++) {
      const [x] = items[k]; if (x === null || x[0] !== '\n') continue;
      const n = items[k + 1];
      if (n && n[0] !== null && isBare(n[0]) && n[1] !== items[k][1]) { n[0] = x.slice(1) + n[0]; items.splice(k, 1); k--; }
      else items[k][0] = x.slice(1);
    }
    // cut into atoms; at a page mark, the lone signs of the row before it take the numbers after it
    const atoms = [], pend = []; let ok = true;
    for (let k = 0; k < items.length && ok;) {
      if (items[k][0] === null) { k++; continue; }
      const el = items[k][0];
      if (isNum(el) || !elementOf(el)) { ok = false; break; }
      const vals = []; let m = k + 1;
      while (m < items.length && vals.length < 3 && items[m][0] !== null && (isNum(items[m][0]) || isSign(items[m][0]))) { vals.push(m); m++; }
      if (vals.length === 3 && vals.every(v => isNum(items[v][0]))) { atoms.push({ line: items[k][1], start: items[k][2], t: [el, ...vals.map(v => items[v][0])] }); k = m; continue; }
      // the row with lone signs ends at the page mark; the numbers after the mark fill the signs in order
      let mark = k; while (mark < items.length && items[mark][0] !== null) mark++;
      const signs = []; for (let v = k; v < mark; v++) if (isSign(items[v][0])) signs.push(v);
      let after = mark + 1; const extra = [];
      while (after < items.length && items[after][0] !== null && isBare(items[after][0])) { extra.push(after); after++; }
      if (!signs.length || mark >= items.length || signs.length !== extra.length) { ok = false; break; }
      signs.forEach((v, n) => { items[v][0] = items[v][0] + items[extra[n]][0]; });
      // a number written right after a lone sign was not its digits ("- 2.11055"): the sign stood for a moved value
      const moved = extra.map(e => items[e][1]);
      items.splice(mark + 1, extra.length);
      pend.push({ line: items[k][1] + 1, kind: 'pageSplit', text: rawLines[items[k][1]].trim() + ' ⏎ ' + [...new Set(moved)].map(q => rawLines[q].trim()).join(' ⏎ ') });
    }
    if (!ok || !atoms.length) continue;
    // rows: an atom that starts a line starts a row (the left column); rows have width atoms, and the right columns
    // may run out first (rows get shorter, never longer)
    const rows = [];
    for (const a of atoms) { if (a.start || !rows.length) rows.push([a]); else rows[rows.length - 1].push(a); }
    if (rows.length < 2 || rows[0].length !== width || !rows.every((r, n) => r.length <= (n ? rows[n - 1].length : width))) continue;
    // accepted: the corrections are listed only now
    fixes.push(...pend);
    for (let q = lines[0]; q <= last; q++) if (!page(q) && tokens[q].length) { tokens[q] = []; cleaned[q] = { text: '', fixes: new Set() }; }
    for (const row of rows) {
      const at = row[0].line, from = Math.min(...row.map(a => a.line)), to = Math.max(...row.map(a => a.line));
      tokens[at] = row.flatMap(a => a.t); cleaned[at] = { text: tokens[at].join(' '), fixes: new Set() };
      if (from !== to) fixes.push({ line: at + 1, kind: 'joined', text: rawLines.slice(from, to + 1).map(x => x.trim()).filter(Boolean).join(' ⏎ ') });
    }
  }
}

// A whole structure copied into one line ("CPb-Li C x y z C x y z ... S11 H x y z ...", as some PDF viewers copy a page
// without line breaks): ten or more "symbol x y z" groups on a line, with only a name before them and page numbers between
// them, are put on lines of their own before reading. The lines read are numbered as in the input.
// (a coordinate may be written as "0", for an atom on an axis; other integers are taken as text, such as "3" in a
// table of NMR shifts after the coordinates)
const reHeadWord = /^(?:[XYZ]|\(?(?:[\u00C5\u212B]|A|angstroms?|bohrs?|a\.?u\.?)\)?|atomic|atoms?|names?|symbols?|elements?|coordinates?|cartesian|center|centre|number|no\.?|type|labels?)$/i;
const reGluedSymbol = new RegExp(`^([A-Z][a-z]?)([\\-${MINUS_CLASS}]\\d*\\.\\d+.*)$`);
const reGluedValues = new RegExp(`^[\\-${MINUS_CLASS}]?\\d+\\.\\d{2,}(?:[\\-${MINUS_CLASS}]\\d+\\.\\d{2,})+$`);
const reBeforeMinus = new RegExp(`(?=[\\-${MINUS_CLASS}])`);
const reRunValue = new RegExp(`^[+\\-${MINUS_CLASS}]?(?:\\d*\\.\\d+|0\\.?)$`);
// one or more "label = number", the first the energy (E, G, H, SCF, E(...)), to the end of the text
// (RUN_UNIT: the unit after a value, or no unit; where a unit and the next label follow, they are read so and not as one
// label that begins with the unit, which gives the same matches without trying both at every value)
const RUN_UNIT = '(?:\\s+(?:hartrees?|a\\.?u\\.?)|(?!\\s+(?:hartrees?|a\\.?u\\.?)[,;]?\\s+[^=\\s]))';
const reRunEnergies = new RegExp(`^(?:(.*?\\S)\\s+)??((?:[Δ∆]?[EGH]|SCF|HF|[Δ∆]?[EGH]\\([^()=]{1,30}\\))\\s*=\\s*[${MINUS_CLASS}+-]?\\d+\\.\\d+${RUN_UNIT}(?:[,;]?\\s+[^=\\s](?:[^=]{0,38}[^=\\s])?\\s*=\\s*[${MINUS_CLASS}+-]?\\d+(?:\\.\\d+)?${RUN_UNIT})*)$`, 'i');
// The atoms of rows ([symbol, x, y, z] as text) bonded to another of them or of the rows read before them, none too close.
function bondedCount(rows, before, f = 1) {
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
const reTitleI = new RegExp(RUN_TITLE, 'i');
const reValueBreak = new RegExp(`(\\d\\.\\d{2,})(?=(?:S\\d{1,4}(?:\\s|$)|(?:S\\d{1,4}\\s*)?(?:Electronic\\s+)?(?:Supporting|Supplementary|Supplemental)\\s+(?:Information|Materials?)))`, 'gi');
const reYearSymbol = new RegExp(`(\\son\\s.{0,24}\\b(?:19|20)\\d\\d)(?=[A-Z][a-z]?${ROW3})`, 'g');
const reRowStart = new RegExp(`[A-Z][a-z]?${ROW3}`, 'g');
const reOneRow = new RegExp(`^(.*?)((?:^|(?<=\\s))[A-Z][a-z]?${ROW3})(.*)$`);
const isBreakText = x => {
  const s = x.trim(); if (!s) return true;
  if (rePageJunk.test(s) || reRunTitle.test(s) || reRunTitlePage.test(s) || reDownloaded.test(s) || /\bfor\s+peer\s+review\s+\d{1,4}\s+of\s+\d{1,4}$/i.test(s)) return true;
  const k = s.search(reTitleI); return k > 0 && /^S?\d{1,4}$|\bon\s.*\d{4}(?:\s*S?\d{1,4})?$/.test(s.slice(0, k).trim()) && reRunTitleTail.test(s.slice(k));
};
const reRunTitleTail = new RegExp(`^${RUN_TITLE}(?:\\s*S?\\d{1,4})?$`, 'i');
function splitPageText(lines) {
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
function splitRunOnLines(lines, options) {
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
const reGluedMinus = new RegExp(`^(?:\\d{1,3}|[-${MINUS_CLASS}]?\\d+\\.\\d{3,})(?:[-${MINUS_CLASS}]\\d+\\.\\d{3,})+$`);
const reCenterHeads = /\s((?:Center|Centre)\s+Number\b.*)$/i;
function splitCenterRows(lines) {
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
const NAME_MARK = 'column-structure-';
// k names with a note in parentheses each, in one line ("CHPB-1 (anti-trans-1) CHPB-2 (syn-trans-1)"), or []
const withNotes = (words, k) => {
  const w = words.length / k, parts = Number.isInteger(w) && w >= 2 && w <= 4 ? Array.from({ length: k }, (_, c) => words.slice(c * w, c * w + w)) : [];
  return parts.every(p => !/^\(/.test(p[0]) && p.slice(1).every(x => /^\([^()]+\)$/.test(x))) ? parts.map(p => p.join(' ')) : [];
};
function splitStructureColumns(lines) {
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

// The rows of a Gaussian orientation table (center number, atomic number, atomic type, X, Y, Z) copied out of their lines:
// run on in one line, or one value per line with the line of the publisher after a value (as PDF viewers copy some
// pages). Three rows or more whose center numbers go up one by one from 1 are put back on lines of their own; between them,
// only text without numbers with a decimal point is left out (the line of the publisher, a page number). Center numbers
// that are missing (one to three rows lost in the copy or absent from the table) are reported, in any Gaussian table.
// A table whose minus signs stand in a narrow column of their own, so that a sign sits at the end of a line and its
// number at the start of the next ("C 2.094548 -", "0.784265", "-", "1.378860 O ..."; Acrobat, Firefox): the lines are
// joined at each sign. A copy from Chrome drops these signs and the space before the number, so that the numbers run
// together ("C 2.1174021.0780081.214499", "O0.558624 1.873285 1.247769"): where every number of the line has the same
// number of decimals, a run of numbers is cut at that number of decimals, and a number joined to the one before it
// or to the symbol takes the minus sign back.
// A page whose text is written twice on top of itself, copied one value per line (Acrobat): each value comes twice
// ("29", "29", "1", "1"), and a negative value as a lone sign and both copies run together ("-", "-3.882543.88254").
// A run of at least twelve such pairs, with whole numbers and coordinates among them (not a column of NMR shifts), is
// written once.
const reValueLine = /^\s*-?(?:\d+|\d*\.\d+)\s*$/;
function undoubleLines(lines) {
  const out = [], origin = [];
  let n = 0;
  const pairAt = i => {
    const a = lines[i]?.trim(), b = lines[i + 1]?.trim();
    if (a != null && b != null && reValueLine.test(a) && a === b) return { text: a, len: 2 };
    const d = b != null && /^-$/.test(a) && /^-(\d+\.\d+)\1$/.exec(b);
    if (d) return { text: `-${d[1]}`, len: 2 };
    return null;
  };
  for (let i = 0; i < lines.length;) {
    let j = i, run = [];
    // (a column of one value, "0.000000" over and over, is not a doubled page: the same pair more than three times in a row,
    // the x, y and z of an atom, ends it)
    for (let p; (p = pairAt(j)) && !(run.length >= 3 && run.slice(-3).every(x => x[0] === p.text)); j += p.len) run.push([p.text, j]);
    if (run.length >= 12 && new Set(run.map(x => x[0])).size >= run.length / 2 && run.filter(x => /^\d+$/.test(x[0])).length >= 3 && run.filter(x => /\.\d{4}/.test(x[0])).length >= 3) { for (const [t, k] of run) { out.push(t); origin.push(k); } n += run.length; i = j; continue; }
    out.push(lines[i]); origin.push(i); i++;
  }
  return { out, origin, n };
}

// Rows of atomic number, x, y, z ("6 0.102 3.663 -0.998") whose line breaks were lost or moved by the copy: a whole page or
// structure in one line, a break before each minus sign ("1" / "-2.344 1.526 2.639"), or one value per line; the line of
// the publisher and the page number may stand between any two values. The text is read as one stream of tokens and each
// atom is put on a line of its own. Done only for three or more atoms in a row that are a molecule, and not when each atom
// is on its own line already or when the lines hold the same number of atoms (structures side by side).
const reDownloadedInside = new RegExp(reDownloaded.source.slice(1).replace(/\(\?:\\b\|\(\?=S\\d\)\)$/, ''), 'g');
const reZValue = new RegExp(`^[+\\-${MINUS_CLASS}]?\\d*\\.\\d{3,}$`), reZ = /^(?:[1-9]\d?|10\d|11[0-8])$/;
const reBreakStart = /^(?:S?\d{1,4}|SI?-?\d{0,4}|Downloaded|Published|Supporting|Supplementary|Supplemental|Electronic|Page|p\.|[-–—])$/i;
// The text before such rows ([text, line] each), whose lines may be cut in the same way ("E=" / "-4390.10 a.u. G=" /
// "-4389.04 a.u" / "Atom" / "X" / "Y" / "Z"): the column headings, the energies and the title each on one line.
// Only the last lines are looked at (20 with text, below the last row of numbers): the structures before them stay as they are.
// (a row of numbers: three numbers in a row, whole or not, "O 0 0 0", or one value per line)
const reThreeValues = new RegExp(`(?:^|[\\s,])(?:[+\\-${MINUS_CLASS}]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eEdD][+\\-]?\\d+)?(?:[\\s,]+|$)){3}`), reOneValue = new RegExp(`^\\s*[+\\-${MINUS_CLASS}]?\\d*\\.\\d+\\s*$`);
function headLines(whole) {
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
const reOwnRow = new RegExp(`^\\s*(?:(?:\\d{1,5}[\\s,;]+)?[A-Za-z]{1,2}\\d*${NUMBERS3}|(?=.*\\.\\d)\\d{1,5}(?:[\\s,;]+\\d{1,3}){0,2}${NUMBERS3})`);
// (with symbols: rows of a symbol, x, y, z. Only for the places where the usual reading found fewer atoms, see parseRepaired:
// wanted tells them by the first line of the rows)
function rebuildAtomicNumberRows(lines, symbols = false, wanted = null) {
  const same = { out: lines, origin: lines.map((_, i) => i), first: 0, rows: 0, partial: [] };
  const tok = [];
  lines.forEach((line, i) => {
    // (the year of the line of the publisher joined to the page number or the next atom: "2026S92", "20266 4.88 -1.25 2.37")
    const l = /Downloaded/.test(line) ? line.replace(reDownloadedInside, '$& ') : line;
    for (const x of l.split(/\s+/)) {
      if (!x) continue;
      const g = /^([+\-\u2212]?\d+\.\d{3,})(S\d{1,4})$/.exec(x);
      for (const y of g ? [g[1], g[2]] : reGluedMinus.test(x) ? x.split(reBeforeMinus).filter(Boolean) : [x]) tok.push({ x: y, i });
    }
  });
  const N = tok.length, isV = k => k < N && reZValue.test(tok[k].x);
  const isZ = symbols ? x => /^[A-Z][a-z]?$/.test(x) && !!elementOf(x) : x => reZ.test(x);
  const elOf = x => symbols ? elementOf(x) : { z: +x, sym: SYMBOLS[+x] };
  const alone = k => (k === 0 || tok[k - 1].i !== tok[k].i) && (k + 1 >= N || tok[k + 1].i !== tok[k].i);
  // the text of a page break from token p on: the token after it, or p when there is none
  const pastBreak = (p, fits) => {
    let q = p;
    for (let n = 0; n < 4 && q < N && !fits(q); n++) {
      // (one digit alone is a center number or an atomic type, not a page number)
      if (!reBreakStart.test(tok[q].x) || /^\d$/.test(tok[q].x) || (/^\d+$/.test(tok[q].x) && !alone(q))) return p;
      let text = '', e = q, end = -1;
      for (; e < N && e - q < 40; e++) {
        text += (text ? ' ' : '') + tok[e].x;
        if (isBreakText(text) && (e + 1 >= N || tok[e + 1].i !== tok[e].i || fits(e + 1) || /^SI?-?\d{0,4}$/.test(tok[e + 1].x))) { end = e; break; }
      }
      if (end < 0) return p;
      q = end + 1;
    }
    return q < N && fits(q) ? q : p;
  };
  // the atom that starts at token k: its tokens, and the page breaks between them
  const rowAt = k => {
    if (k >= N || !isZ(tok[k].x)) return null;
    const at = [k], cuts = []; let q = k + 1;
    for (let c = 0; c < 3; c++) {
      if (!isV(q)) { const n = pastBreak(q, isV); if (n === q) return null; cuts.push([q, n]); q = n; }
      at.push(q); q++;
    }
    return isV(q) ? null : { at, cuts, end: q };
  };
  const runs = [];
  for (let k = 0; k < N;) {
    // (a number before the atomic number on its line is a center number)
    let r = !(!symbols && k && tok[k - 1].i === tok[k].i && /^\d+$/.test(tok[k - 1].x)) && rowAt(k); if (!r) { k++; continue; }
    const rows = [];
    while (r) {
      rows.push(r); let q = r.end; r = rowAt(q);
      if (!r) { const n = pastBreak(q, j => !!rowAt(j)); if (n > q) { rows[rows.length - 1].cuts.push([q, n]); r = rowAt(n); } }
    }
    k = rows[rows.length - 1].end;
    if (rows.length >= 3) runs.push(rows);
  }
  const xyzOf = r => [elOf(tok[r.at[0]].x).sym, ...r.at.slice(1).map(a => tok[a].x)];
  const good = runs.filter((rows, at) => {
    if (wanted && !wanted.has(tok[rows[0].at[0]].i)) return false;
    const count = new Map(), own = r => r.at.every(a => tok[a].i === tok[r.at[0]].i);
    for (const r of rows) if (own(r)) count.set(tok[r.at[0]].i, (count.get(tok[r.at[0]].i) || 0) + 1);
    if (count.size === rows.length && rows.every(r => { const a = r.at[0], b = r.at[3]; return (!a || tok[a - 1].i !== tok[a].i) && (b + 1 >= N || tok[b + 1].i !== tok[b].i || tok[b + 1].x === 'Downloaded'); })) return false;
    const widths = [...count.values()].filter(n => n > 1);
    if (widths.length > 1 && [2, 3, 4, 5, 6].some(w => { const n = widths.filter(x => x === w).length; return n > 1 && n * w >= rows.length / 2; })) return false;
    // empty lines between atoms are kept where they are few (between two structures)
    const gaps = rows.map((r, n) => { const p = rows[n - 1]; return !!p && !p.cuts.some(c => c[1] === r.at[0]) && lines.slice(tok[p.at[3]].i + 1, tok[r.at[0]].i).some(l => !l.trim()); });
    rows.gaps = gaps.filter(Boolean).length <= rows.length / 5 ? gaps : gaps.map(() => false);
    const parts = []; rows.forEach((r, n) => { if (!n || rows.gaps[n]) parts.push([]); parts[parts.length - 1].push(xyzOf(r)); });
    // (one page break in ten atoms at most, more are numbers of the rows)
    if (rows.reduce((n, r) => n + r.cuts.filter(c => c[1] - c[0] === 1).length, 0) > 1 + rows.length / 8) return false;
    // (an atom may be bonded to one of the rows before or after, past other text: the H atoms of a structure come last)
    const around = [runs[at - 1], runs[at + 1]].filter(x => x && x.length <= 2000).flatMap(x => x.map(xyzOf));
    return parts.every(p => p.length <= 2000 && [1, BOHR].some(f => bondedCount(p, [], f) >= 0.8 * p.length || (around.length && bondedCount(p, around, f) >= 0.8 * p.length)));
  });
  if (!good.length) return same;
  const out = [], origin = [], put = (x, i) => { out.push(x); origin.push(i); };
  const atomOf = r => atom(elOf(tok[r.at[0]].x), r.at.slice(1).map(a => tok[a].x));
  // tokens a to b that are no atoms, on the lines from to to: whole lines as they are, parts of lines as text
  const rest = (a, b, from, to, before) => {
    const list = [], whole = new Set();
    for (let k = a; k < b;) {
      const i = tok[k].i; let e = k; while (e < b && tok[e].i === i) e++;
      if ((!k || tok[k - 1].i !== i) && (e >= N || tok[e].i !== i)) whole.add(i); else list.push([tok.slice(k, e).map(o => o.x).join(' '), i]);
      k = e;
    }
    for (let i = from; i <= to; i++) if (whole.has(i) || !lines[i].trim()) list.push([lines[i], i]);
    list.sort((p, q) => p[1] - q[1]);
    for (const [x, i] of before ? headLines(list) : list) put(x, i);
  };
  // values next to the rows that are no part of them: the atomic number or a value of an atom is missing there
  // (up to the values of two atoms and one more)
  const values = k => { let n = 0; while (isV(k + n)) n++; return n; }, partial = [];
  for (const rows of good) {
    const s = rows[0].at[0], e = rows[rows.length - 1].end; let n = 0; while (s - n > 0 && isV(s - n - 1)) n++;
    if (n >= 2 && n <= 7) partial.push(tok[s - n].i);
    const q = pastBreak(e, j => isV(j) || (isZ(tok[j].x) && isV(j + 1))), z = q < N && isZ(tok[q].x) ? q + 1 : q, m = values(z);
    if (m >= 2 && m <= 7 && !(m === 3 && z > q)) partial.push(tok[q].i);
  }
  // (when the other atoms of the text are on every other line, so are these: such a list is known by its empty lines)
  // (told as in isDoubleSpaced: three rows or more with an empty line and another row after them, and no row right after a row)
  const own = new Set(lines.map((l, i) => i).filter(i => reOwnRow.test(lines[i])));
  const spaced = ![...own].some(i => own.has(i + 1)) && [...own].filter(i => own.has(i + 2) && !lines[i + 1].trim()).length >= 3;
  let at = 0, line = 0;
  for (const rows of good) {
    const s = rows[0].at[0]; rest(at, s, line, tok[s].i - 1, true);
    // (the text of a page break between atoms bonded to each other goes after the rows)
    const later = [], atoms = rows.map(atomOf);
    rows.forEach((r, n) => {
      if (rows.gaps[n]) { put('', tok[r.at[0]].i); }
      put(r.at.map(a => tok[a].x).join(' '), tok[r.at[0]].i);
      if (spaced) put('', tok[r.at[0]].i);
      for (const [a, b] of r.cuts) {
        const inside = n + 1 >= rows.length || b <= r.at[3] || joinsOn(atoms.slice(0, n + 1), atoms.slice(n + 1));
        for (let k = a; k < b;) { let e = k; while (e < b && tok[e].i === tok[k].i) e++; const x = [tok.slice(k, e).map(o => o.x).join(' '), tok[k].i]; if (inside) later.push(x); else put(...x); k = e; }
      }
    });
    for (const x of later) put(...x);
    const l = rows[rows.length - 1]; at = l.end; line = tok[at - 1].i + 1;
  }
  rest(at, N, line, lines.length - 1, false);
  const spans = good.map(rows => ({ from: tok[rows[0].at[0]].i, to: tok[rows[rows.length - 1].end - 1].i, rows: rows.length }));
  return { out, origin, partial, spans, first: tok[good[0][0].at[0]].i, rows: good.reduce((n, r) => n + r.length, 0) };
}

const reLoneMinus = new RegExp(`(?:^|\\s)[\\-${MINUS_CLASS}]$`), reNumberStart = /^\s*\d+\.\d+/;
function restoreMinusSigns(lines) {
  const out = [], origin = [];
  let joined = 0, lost = 0, first = 0, lostAt = 0;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    // (not a dash at the end of a title, "Conformer 1 –", nor a page number above rows of x, y, z and symbol)
    if (out.length && reLoneMinus.test(out[out.length - 1]) && reNumberStart.test(l) && (!/[A-Za-z]{3}/.test(out[out.length - 1]) || /[=:]\s*\S$/.test(out[out.length - 1])) && !(/^\s*S?\d+\s+\S$/.test(out[out.length - 1]) && /^\s*(?:[+-]?\d*\.\d+\s+){3}[A-Z][a-z]?\s*$/.test(l))) { out[out.length - 1] = out[out.length - 1].replace(/\s*$/, '') + l.trim(); if (!joined) first = origin[origin.length - 1]; joined++; continue; }
    if (out.length && /^\s*[\-\u2212\u2013]\s*$/.test(l) && i + 1 < lines.length && reNumberStart.test(lines[i + 1]) && /(?:\d|(?:^|\s)[A-Z][a-z]?)\s*$/.test(out[out.length - 1])) { out[out.length - 1] = out[out.length - 1].replace(/\s*$/, ' -'); continue; }
    const r = splitLostMinus(l);
    if (r) { if (!lost) lostAt = i; lost += r.count; for (const x of r.lines) { out.push(x); origin.push(i); } continue; }
    out.push(l); origin.push(i);
  }
  // the signs are joined only when no sign is left alone on a line (otherwise the rules for rows wrapped over lines read
  // the lines as they are; a dash in a title, "TS1 - gas phase", is no sign)
  if (joined && (out.some(x => (/\d\.\d/.test(x) || !/[A-Za-z]{3}/.test(x)) && new RegExp(`(?:^|\\s)[\\-${MINUS_CLASS}](?:\\s|$)`).test(x)))) {
    const back = { out: [], origin: [], joined: 0, lost: 0, first: 0, lostAt };
    lines.forEach((x, j) => { const k = splitLostMinus(x); for (const y of k ? k.lines : [x]) { back.out.push(y); back.origin.push(j); } if (k) back.lost += k.count; });
    return back;
  }
  return { out, origin, joined, lost, first, lostAt };
}
function splitLostMinus(line) {
  const tok = line.trim().split(/\s+/);
  const runs = tok.filter(x => /^(?:[A-Z][a-z]?)?\d+(?:\.\d+)+$/.test(x) && (x.split('.').length > 2 || /^[A-Z]/.test(x)));
  // (a sign left on the line: the signs were not lost, and the numbers ran together for another reason)
  // (looked at from the first atom on: the title before it may hold a negative energy)
  const lead = tok.findLastIndex((x, j) => /[A-Za-z]{3}/.test(x) && !/\d\.\d{3}/.test(x) && j < tok.length - 6);
  const body = tok.slice(lead + 1);
  if (runs.length < 3 || body.some(x => new RegExp(`^[-${MINUS_CLASS}]\\d*\\.\\d`).test(x))) return null;
  const counts = new Map();
  for (const x of tok) { const m = /^-?\d+\.(\d+)$/.exec(x); if (m) counts.set(m[1].length, (counts.get(m[1].length) || 0) + 1); }
  const k = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!k || k < 3) return null;
  // numbers of a token: the decimals are k digits; the digits after them are the next number's whole part
  const numbers = x => {
    const parts = x.split('.'), list = [];
    let whole = parts[0];
    for (let j = 1; j < parts.length; j++) {
      const p = parts[j], last = j === parts.length - 1;
      if (last ? p.length !== k : p.length < k + 1) return null;
      list.push(`${whole}.${p.slice(0, k)}`); whole = p.slice(k);
    }
    return list;
  };
  const cells = [], before = tok.slice(0, lead + 1);
  let cur = null, count = 0;
  for (const [j, x] of body.entries()) {
    const m = /^([A-Z][a-z]?)(\d+(?:\.\d+)+)?$/.exec(x);
    // (the cells start at the first symbol followed by a number)
    if (m && elementOf(m[1]) && (cur ? cur.v.length === 3 : m[2] || /^-?\d+\.\d/.test(body[j + 1] || ''))) {
      cur = { el: m[1], v: [] }; cells.push(cur);
      if (m[2]) { const n = numbers(m[2]); if (!n) return null; n.forEach(v => cur.v.push('-' + v)); count += n.length; }
      continue;
    }
    if (!cur) { before.push(x); continue; }
    if (/^-\d+\.\d+$/.test(x)) { if (x.split('.')[1].length !== k) return null; cur.v.push(x); continue; }
    const n = /^\d/.test(x) ? numbers(x) : null;
    if (!n) return null;
    n.forEach((v, j) => cur.v.push(j ? '-' + v : v)); count += n.length - 1;
    if (cur.v.length > 3) return null;
  }
  if (cells.length < 3 || cells.some(c => c.v.length !== 3)) return null;
  // (all atoms on the negative side of an axis: the spaces between two columns were lost, not signs)
  if ([0, 1, 2].some(c => cells.every(x => x.v[c].startsWith('-')))) return null;
  // (one atom on each line)
  return { lines: [...(before.length ? [before.join(' ')] : []), ...cells.map(c => `${c.el} ${c.v.join(' ')}`)], count };
}

const reCenterValue = new RegExp(`^[+\\-${MINUS_CLASS}]?\\d*\\.\\d+$`);
function rebuildGaussianRows(lines) {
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
function rebuildTwoColumnPages(lines) {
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

// The name of a structure that is one letter ("A", "B", "C"; also the symbol of an element) copied at the end of the last row
// above it, or after the page number ("H 0.701740 1.931935 4.121627 C ⏎ Rh ...", "S43 D ⏎ Rh ..."): put on a line of its own.
// Such a letter has no coordinates after it, as the next line starts with the symbol of an atom.
// The first row of a structure joined to the end of its name ("1 R1 + ClC -0.756227 1.505331 -0.705687" for "1 R1 + Cl" and a
// row of C), when the three rows after it are plain rows with as many decimals: the row on a line of its own.
const reNameRow = new RegExp(`^\\s*(\\S.*?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{3,}){3})\\s*$`), rePlainRow = new RegExp(`^\\s*([A-Z][a-z]?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{3,}){3})\\s*$`);
// The name, the first row, the energy, the zero-point energy and frequencies in one line ("TS1 C -1.304882000 0.389562000 0.411367000
// -409.626350 0.100581 -210.89 41.51 69.12"), over rows with frequencies beside them.
const reNameEnergyRow = new RegExp(`^\\s*(\\S+(?: \\S+)?)\\s+([A-Z][a-z]?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d{1,2}\\.\\d{5,}){3})\\s+[-${MINUS_CLASS}]\\d+\\.\\d{4,}\\s+\\d\\.\\d{4,}((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{1,2})*)\\s*$`);
function splitNameRows(sign) {
  const out = [], origin = []; let n = 0;
  const places = x => [...new Set(x.trim().split(/\s+/).map(v => v.split('.')[1].length))].join();
  sign.out.forEach((l, i) => {
    const e = l.length < 200 && reNameEnergyRow.exec(l);
    if (e && elementOf(e[2]) && !isNum(e[1])) { out.push('', e[1], `${e[2]}${e[3]}`); origin.push(sign.origin[i], sign.origin[i], sign.origin[i]); n++; return; }
    const m = l.length < 200 && reNameRow.exec(l), w = m ? /^(.*[^\s(])([A-Z][a-z]?)$/.exec(m[1]) : null;
    // (three plain rows below, a line with the number of the page between them or not, or two that end the structure, as of water)
    const below = () => {
      let c = 0, k = i + 1, page = false;
      for (; k < sign.out.length && c < 3; k++) {
        const p = rePlainRow.exec(sign.out[k]);
        if (p && elementOf(p[1]) && places(p[2]) === places(m[2])) c++;
        else if (!page && /^\s*(?:S-?\d{1,4}|page\s+S?-?\d{1,4}(?:\s*(?:\/|of)\s*S?\d{1,4})?)\s*$/i.test(sign.out[k])) page = true;
        else break;
      }
      return c === 3 || (c === 2 && !/\d\.\d/.test(sign.out[k] || ''));
    };
    if (w && elementOf(w[2]) && /[A-Za-z]/.test(w[1].split(/\s+/).pop()) && !elementOf(m[1].split(/\s+/).pop()) && !/[=:]|(?:HO|LU|SO)MO$/.test(m[1]) && below()) {
      out.push(w[1], w[2] + m[2]); origin.push(sign.origin[i], sign.origin[i]); n++;
    } else { out.push(l); origin.push(sign.origin[i]); }
  });
  return n ? { ...sign, out, origin } : sign;
}
const reNameAfterRow = new RegExp(`^(.*[+\\-${MINUS_CLASS}]?\\d*\\.\\d{3,}(?:\\s+[+\\-${MINUS_CLASS}]?\\d*\\.\\d{3,}){2})\\s+([A-Z][a-z]?)\\s*$`), reNameAfterPage = /^(\s*S\d{1,3})\s+([A-Z])\s*$/;
function splitLetterNames(sign) {
  const { out } = sign, hits = new Map();
  out.forEach((l, i) => {
    const m = l.length < 200 && (reNameAfterRow.exec(l) || reNameAfterPage.exec(l)); if (!m) return;
    // (the row above is one of a symbol and x, y, z, on this line or with its symbol on the line above; not "x y z C", a row
    // with its symbol at the end)
    if (m[1].trim().split(/\s+/).length === 3) { let q = i - 1; while (q >= 0 && !out[q].trim()) q--; if (q < 0 || isNum(out[q].trim()) || !elementOf(out[q].trim())) return; }
    let k = i + 1; while (k < out.length && !out[k].trim()) k++;
    const t = (out[k] || '').trim().split(/\s+/);
    if (elementOf(t[0]) && !isNum(t[0]) && (t.length === 1 ? isNum((out[k + 1] || '').trim().split(/\s+/)[0]) : t.slice(1).every(isNum) && t.length <= 4)) hits.set(i, m);
  });
  // (a letter after many rows is a column of the table)
  if (!hits.size || hits.size > out.length / 10) return sign;
  const lines = [], origin = [];
  out.forEach((l, i) => { const m = hits.get(i); for (const x of m ? [m[1], '', m[2]] : [l]) { lines.push(x); origin.push(sign.origin[i]); } });
  return { ...sign, out: lines, origin };
}

// A page copied column by column: the symbols of its atoms ("C   C   H   H ..."), then all values. The values keep the lines of
// the table: within a line they are two or more spaces apart, and a line ends at one space, a line break, or a minus sign with
// no space before it. A line is a row (x y z), or some rows were copied as columns themselves: all x and the first "y z" in one
// line, then a line "y z" for each further row; or all x, all y and the first z in one line, then a line for each further z
// (there the first y may come right after the first x: the order in which the atoms are bonded is taken, and none when both or
// neither fit). The symbol of the last atom may stand after the values, before the page number. Blocks whose symbols and values
// do not match in number are left as they are. unsure: rows whose order is not certain, not read. missing: rows of values with no symbols, in a text with such blocks.
const reBlockValue = new RegExp(`^[+\\-${MINUS_CLASS}]?\\d{1,3}\\.\\d{3,}$`), reBlockHint = /(?:\b[A-Z][a-z]?\s+){5}[+\-\u2212]?\d+\.\d{3}/;
// The rows of a block, or null when they are not certain. near: rows of atoms above and below it, which its atoms may be bonded
// to. A set of rows with several possible orders keeps those in which every atom is bonded to an atom of the block or of near
// (in any order still possible for the other sets) and none is too close to a certain one; at the end one must be left.
function rowsOfBlock(symbols, lines, near) {
  const spans = []; let count = 0;
  const add = ways => { spans.push(ways.map(w => w.map((v, k) => [symbols[count + k], ...v]))); count += ways[0].length; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], m = l.length, next = (n, size) => i + n < lines.length && lines.slice(i + 1, i + 1 + n).every(x => x.length === size) ? lines.slice(i + 1, i + 1 + n) : null;
    if (m === 3) { add([[l]]); continue; }
    if (m < 4) return null;
    const pairs = next(m - 3, 2), ones = m % 2 ? next((m - 3) / 2, 1) : null;
    if (pairs) { add([[l.slice(-2), ...pairs].map((v, k) => [l[k], ...v])]); i += pairs.length; continue; }
    if (!ones) return null;
    const n = (m - 1) / 2, z = [l[m - 1], ...ones.map(x => x[0])];
    add([z.map((v, k) => [l[k], l[n + k], v]), z.map((v, k) => k ? [l[k + 1], l[n + k], v] : [l[0], l[1], v])]); i += ones.length;
  }
  if (count !== symbols.length) return null;
  const place = r => ({ z: elementOf(r[0]).z, p: r.slice(1).map(v => +v.replace(/^[^\d.+-]/, '-')), r }), around = near.map(place);
  const found = [1, BOHR].map(f => {
    const far = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) * f / (covalentRadius(a.z) + covalentRadius(b.z));
    const sets = spans.map(ways => ways.map(w => w.map(place)));
    for (let changed = true; changed;) {
      changed = false;
      for (const [q, ways] of sets.entries()) {
        if (ways.length < 2) continue;
        const others = sets.filter((_, k) => k !== q), sure = others.filter(x => x.length === 1).flatMap(x => x[0]), any = [...around, ...others.flat(2)];
        const kept = ways.filter(w => w.every(a => !sure.some(b => far(a, b) <= 0.7) && !w.some(b => b !== a && far(a, b) <= 0.7) && (any.some(b => { const d = far(a, b); return d > 0.7 && d <= 1.2; }) || w.some(b => b !== a && far(a, b) <= 1.2))));
        if (!kept.length) return null;
        if (kept.length < ways.length) { sets[q] = kept; changed = true; }
      }
    }
    if (sets.some(x => x.length > 1)) return null;
    const rows = sets.flatMap(x => x[0]); let bonded = 0;
    for (const a of rows) {
      let has = false;
      for (const b of rows) if (b !== a) { const d = far(a, b); if (d <= 0.6) return null; if (d <= 1.2) has = true; }
      if (has || around.some(b => { const d = far(a, b); return d > 0.6 && d <= 1.2; })) bonded++;
    }
    return bonded >= (spans.some(x => x.length > 1) ? 1 : 0.7) * rows.length ? rows.map(x => x.r) : null;
  });
  // (another order in Bohr than in angstrom: not certain)
  return found[0] && found[1] && found[0].join() !== found[1].join() ? null : found[0] || found[1];
}
function rebuildColumnBlocks(sign) {
  const text = sign.out.join('\n');
  if (text.length > 3e6 || !reBlockHint.test(text)) return sign;
  // (a minus sign or a symbol right after a value starts the next word)
  const w = []; for (const m of text.matchAll(/\S+/g)) { let at = m.index; for (const x of m[0].split(/(?<=\d\.\d{3,12})(?=[-\u2212]\d|[A-Z][a-z]?$)/)) { w.push({ t: x, at, end: at + x.length }); at += x.length; } }
  const isValue = i => i < w.length && reBlockValue.test(w[i].t), isSymbol = i => i >= 0 && i < w.length && /^[A-Z][a-z]?$/.test(w[i].t) && !!elementOf(w[i].t);
  const edits = [], valuesFrom = i => { const lines = []; let j = i; for (; isValue(j); j++) { const gap = text.slice(w[j - 1].end, w[j].at); if (j === i || !/^(?:[^\S\n]{2,}|\t)$/.test(gap)) lines.push([]); lines[lines.length - 1].push(w[j].t); } return { lines, end: j }; };
  const alone = [], single = []; let cut = null, other = 0;
  for (let i = 0; i + 3 < w.length; i++) if (isSymbol(i) && !isSymbol(i - 1) && isValue(i + 1) && isValue(i + 2) && isValue(i + 3) && !isValue(i + 4)) single.push({ i, row: w.slice(i, i + 4).map(x => x.t) });
  const around = (i, end) => { let k = single.findIndex(x => x.i >= i); if (k < 0) k = single.length; let n = k; while (n < single.length && single[n].i < end) n++; return [...single.slice(Math.max(0, k - 150), k), ...single.slice(n, n + 60)].map(x => x.row).concat(edits.length ? edits.filter(e => e.rows).at(-1)?.rows || [] : []); };
  for (let i = 0; i < w.length;) {
    if (!isSymbol(i)) { i++; continue; }
    let j = i; while (isSymbol(j)) j++;
    if (!isValue(j)) { i = j; continue; }
    const { lines, end } = valuesFrom(j), symbols = w.slice(i, j).map(x => x.t), n = (end - j) / 3;
    if (symbols.length === 1 && n >= 3 && lines.every(l => l.length === 3)) alone.push({ i, j, end, n });
    if (symbols.length >= 5 && Number.isInteger(n) && (n === symbols.length || n === symbols.length + 1)) {
      let last = -1;
      if (n > symbols.length) { for (let k = end; k < end + 30 && k < w.length && !isValue(k + 1); k++) if (isSymbol(k) && /^S?\d{1,4}$/.test(w[k + 1]?.t || '')) { last = k; break; } }
      const rows = n === symbols.length ? rowsOfBlock(symbols, lines, around(i, end)) : last > 0 ? rowsOfBlock([...symbols, w[last].t], lines, around(i, end)) : null;
      if (rows) {
        edits.push({ from: w[i].at, to: w[end - 1].end, rows });
        if (last > 0) edits.push({ from: w[last].at, to: w[last].end, text: '' });
        // (the numbers of two pages, one after the other)
        const two = end < w.length && /^(S\d{1,3})(S\d{1,3})$/.exec(w[end].t); if (two) edits.push({ from: w[end].at, to: w[end].end, text: `\n${two[1]}\n${two[2]}\n` });
      }
    }
    // (rows and columns mixed, whose order is not certain: not read)
    if (symbols.length >= 5 && n === symbols.length && edits.every(e => e.from !== w[i].at) && lines.some(l => l.length === 3) && lines.some(l => l.length > 3)) edits.push({ from: w[i].at, to: w[end - 1].end, text: '\n', unsure: n });
    if (symbols.length > 1 && edits.every(e => e.from !== w[i].at)) other++;
    // (the text ends with the values: the symbol of the last atom, which stood after them, was not copied)
    if (n === symbols.length + 1 && symbols.length >= 5 && end === w.length && lines[lines.length - 1].length === 3) cut = { i, end, symbols, lines };
    i = end;
  }
  if (cut && edits.some(e => e.text === '')) {
    const rows = rowsOfBlock(cut.symbols, cut.lines.slice(0, -1), around(cut.i, cut.end));
    if (rows) { edits.push({ from: w[cut.i].at, to: w[cut.end - 1].end, rows, missing: 1 }); other--; }
  }
  // (with other symbols and values that do not match, the text is read in the usual way as a whole)
  if (!edits.length || other) return sign;
  // (one symbol before many rows of values: the symbol of another atom, so that it is not joined to the first row)
  for (const x of alone) edits.push({ from: w[x.i].at, to: w[x.end - 1].end, text: '\n', missing: x.n });
  // (the other rows in the same line as such a block: each on a line of its own. Not a row with its number before the symbol)
  const lineAt = []; { let n = 0, at = 0; for (const x of w) { for (; at < x.at; at++) if (text[at] === '\n') n++; lineAt.push(n); } }
  const touched = new Set(); for (let i = 0, k = 0, list = [...edits].sort((a, b) => a.from - b.from); i < w.length && k < list.length; i++) { while (k < list.length && w[i].at >= list[k].to) k++; if (k < list.length && w[i].at >= list[k].from) touched.add(lineAt[i]); }
  for (const x of single) if (touched.has(lineAt[x.i]) && !(x.i && lineAt[x.i - 1] === lineAt[x.i] && /^\d+$/.test(w[x.i - 1].t))) edits.push({ from: w[x.i].at, to: w[x.i + 3].end, rows: [x.row], single: true });
  edits.sort((a, b) => a.from - b.from);
  const out = [], origin = [], blocks = [], missing = [], unsure = []; let cur = '', line = 0, started = 0, pos = 0;
  const flush = next => { out.push(cur); origin.push(sign.origin[started]); cur = ''; started = next; };
  const copy = to => { const parts = text.slice(pos, to).split('\n'); parts.forEach((x, k) => { if (k) { line++; flush(line); } cur += x; }); pos = to; };
  for (const e of edits) {
    copy(e.from);
    if (e.unsure) unsure.push({ line: sign.origin[line], count: e.unsure });
    if (e.missing) missing.push({ line: sign.origin[line], count: e.missing });
    if (e.rows) { if (!e.single) blocks.push({ line: sign.origin[line], atoms: e.rows.length }); if (cur.trim()) flush(line); for (const r of e.rows) { cur = r.join(' '); flush(line); } }
    else { e.text.split('\n').forEach((x, k) => { if (k) flush(line); cur += x; }); }
    line += text.slice(e.from, e.to).split('\n').length - 1; started = line; pos = e.to;
  }
  copy(text.length); flush(line);
  return { ...sign, out, origin, blocks: [...(sign.blocks || []), ...blocks], missing, unsure };
}

// The symbols of two or more rows copied before their values ("C  O  H" and then as many lines of x, y, z, the first of them also on the
// line of the symbols; the symbols on one line or one on each) among rows that kept theirs: each symbol goes to its line. The number of
// the page may stand between them, and the first symbol may be joined to the year at the end of the line of the publisher. Such a symbol,
// left over when the others have their rows, is that of the one line of the page with x, y, z alone, if the atom is bonded there.
const reValues3 = new RegExp(`^\\s*(?:[-${MINUS_CLASS}]?\\d{1,3}\\.\\d{3,}(?:\\s+|$)){3}$`), reYearEnd = /^(Downloaded\s.*\s(?:19|20)\d\d)([A-Z][a-z]?)(?:\s+(\S.*))?$/;
function symbolsAboveRows(sign) {
  const lines = sign.out, values = lines.map(l => l.length < 80 && reValues3.test(l));
  if (values.filter(Boolean).length < 2) return sign;
  const isSymbol = x => /^[A-Z][a-z]?$/.test(x) && !!elementOf(x), rowOf = l => { const w = l.trim().split(/\s+/); return w.length === 4 && isSymbol(w[0]) && reValues3.test(w.slice(1).join(' ')) ? w : null; };
  if (!lines.some((l, i) => (i + 1 < lines.length && values[i + 1]) && /^(?:.*\s)?(?:.*\d{4})?[A-Z]/.test(l.trim()))) return sign;
  const out = [], origin = [], blocks = [], spare = [];
  const put = (l, k) => { out.push(l); origin.push(sign.origin[k]); };
  for (let i = 0; i < lines.length; i++) {
    // the symbols from this line on, up to the first values
    const syms = [], year = reYearEnd.exec(lines[i].trim()); let j = i, first = null, page = null, ok = !values[i] && !!lines[i].trim() && !rowOf(lines[i]);
    for (; ok && j < lines.length && !values[j]; j++) {
      const w = (j === i && year ? year[3] || '' : lines[j]).trim().split(/\s+/).filter(Boolean); let c = 0;
      while (c < w.length && isSymbol(w[c])) syms.push(w[c++]);
      if (!page && c < w.length && /^S\d{1,4}$/.test(w[c]) && syms.length) page = w[c++];
      const rest = w.slice(c).join(' ');
      if (rest) { if (syms.length > 0 && reValues3.test(rest)) { first = rest; j++; } else ok = false; break; }
      if (j > i && !w.length) ok = false; // (a blank line: what is above it may be a name, "B")
    }
    if (ok && syms.length && (syms.length > 1 || year)) {
      const rows = first ? [first] : []; let k = j; while (k < lines.length && values[k]) rows.push(lines[k++].trim());
      const n = rows.length, all = year && isSymbol(year[2]) && n === syms.length + 1 ? [year[2], ...syms] : syms;
      const byRow = n === all.length && n > 1 ? rows.map((v, q) => [all[q], ...v.split(/\s+/)]) : null, cell = byRow?.map(r => r.slice(1)), by = n === 3 && cell ? bondedCount(cell.map((_, q) => [all[q], ...cell.map(r => r[q])]), []) : 0;
      if (byRow && (out.slice(-4).some(rowOf) || lines.slice(k, k + 4).some(rowOf)) && bondedCount(byRow, []) >= by) {
        if (year) { put(year[1], i); if (all === syms) spare.push({ at: out.length, sym: year[2], k: i }); }
        if (page) put(page, i);
        byRow.forEach((r, q) => put(r.join(' '), Math.max(i, k - n + q)));
        blocks.push({ line: sign.origin[i], atoms: n }); i = k - 1; continue;
      }
    }
    put(lines[i], i);
  }
  if (!blocks.length) return sign;
  for (const { at, sym } of spare) {
    let end = at; while (end < out.length && !/^\s*Downloaded\s/.test(out[end])) end++;
    const bare = []; for (let k = at; k < end; k++) if (reValues3.test(out[k])) bare.push(k);
    if (bare.length !== 1) continue;
    const row = [sym, ...out[bare[0]].trim().split(/\s+/)], near = out.slice(Math.max(at, bare[0] - 12), Math.min(end, bare[0] + 13)).map(rowOf).filter(Boolean);
    if (bondedCount([row], near) === 1) out[bare[0]] = row.join(' ');
  }
  return { ...sign, out, origin, blocks: [...(sign.blocks || []), ...blocks] };
}
// Rows of structures side by side ("C x y z C x y z C x y z") (three rows or more, each of one element) whose last rows were copied with line breaks inside them
// ("H ⏎ x ⏎ y ⏎ z ⏎ H x ⏎ y ⏎ z ..."): each is put back on one line when the lines right after such rows hold exactly the
// atoms of one more row, all of the same element (rows broken inside an atom only: whole atoms on their own lines may be the
// last rows of one structure).
function joinSideRows(sign) {
  const { out } = sign, words = l => l.length > 1000 ? [] : l.trim().split(/\s+/).filter(Boolean);
  const isValue = x => isNum(x) && /\d\.\d/.test(x), isSymbol = x => !isNum(x) && !!elementOf(x);
  const sets = w => w.length >= 8 && w.length % 4 === 0 && w.every((x, i) => i % 4 ? isValue(x) : isSymbol(x)) && w.every((x, q) => q % 4 || x === w[0]) ? w.length / 4 : 0;
  const lines = [], origin = []; let k = 0, run = 0, joined = 0;
  for (let i = 0; i < out.length; i++) {
    const w = words(out[i]), n = sets(w);
    if (run >= 3 && !n && w.length && w.length < 4 && isSymbol(w[0])) {
      const all = [...w]; let j = i + 1;
      while (all.length < 4 * k && j < out.length) { const next = words(out[j]); if (!next.length || !next.every(x => isValue(x) || isSymbol(x))) break; all.push(...next); j++; }
      if (sets(all) === k) { lines.push(all.join(' ')); origin.push(sign.origin[i]); i = j - 1; joined++; continue; }
    }
    if (w.length) { run = n && n === k ? run + 1 : n ? 1 : 0; k = n; }
    lines.push(out[i]); origin.push(sign.origin[i]);
  }
  return joined ? { ...sign, out: lines, origin } : sign;
}

// Tables of two structures side by side over several pages, copied column by column (on each page the rows of the left structure,
// then those of the right one), whose atoms are numbered ("C1 x y z" or "1 C x y z"): the numbers tell which rows go on
// after which ("C1-H40, C1-H40 ⏎ S114 ⏎ C41-H80, C41-H80"). The rows of each structure are put together, under its name.
// Rows go on after the structure whose last number is the nearest below their first one, of two such structures the one that
// was read first (the left column), and only when they are bonded to its atoms and none coincide. Structures that no other
// one cuts in two are left as they are, and so are all that cut each other when one part has no place.
const reNumberedRow = new RegExp(`^\\s*(?:([A-Z][a-z]?)(\\d{1,3})|(\\d{1,3})\\s+([A-Z][a-z]?))((?:\\s+[-${MINUS_CLASS}]?\\d{1,3}[.,]\\d+){3})\\s*$`);
function joinNumberedColumns(sign) {
  const lines = sign.out, row = lines.map(l => { const m = reNumberedRow.exec(l), el = m && elementOf(m[1] || m[4]); return m && el ? { n: +(m[2] || m[3]), ...atom(el, m[5].trim().split(/\s+/).map(v => v.replace(',', '.'))) } : null; });
  if (row.filter(Boolean).length < 24) return sign;
  // the parts: rows whose numbers go up one by one, with the lines of text above them
  const parts = []; let text = [];
  const pageLine = k => isBreakText(lines[k]) || !lines[k].trim();
  for (let i = 0; i < lines.length; i++) {
    if (!row[i]) {
      // (a row without a number, as a dummy atom "X x y z", stays with the rows above it)
      const last = parts[parts.length - 1];
      if (last && !text.length && last.to === i - 1 && /^\s*[A-Z][a-z]?(?:\s+[-\u2212]?\d+[.,]\d{3,}){3}\s*$/.test(lines[i])) { last.at.push(i); last.to = i; } else if (lines[i].trim()) text.push(i);
      continue;
    }
    const last = parts[parts.length - 1];
    if (last && !text.length && last.to === i - 1 && row[i].n === last.last + 1) { last.at.push(i); last.to = i; last.last = row[i].n; continue; }
    parts.push({ at: [i], first: row[i].n, last: row[i].n, to: i, text, names: text.filter(k => !pageLine(k)) }); text = [];
  }
  if (parts.length < 4) return sign;
  // each part to a structure
  const chains = [], atomsOf = c => c.parts.flatMap(p => p.at.map(k => row[k]).filter(Boolean));
  const fits = (c, p) => { const more = p.at.map(k => row[k]).filter(Boolean), have = atomsOf(c); return [1, BOHR].some(f => joinsOn(have, more, f)); };
  let clock = 0; const ties = [];
  for (let q = 0; q < parts.length; q++) {
    const p = parts[q], before = parts[q - 1];
    // (one or two rows out of order at the end of the rows above: an atom moved to the end of the list)
    if (before && !p.text.length && p.at.length <= 2 && p.first > 1 && p.first <= before.last && before.chain && before.at.length > 2 && fits(before.chain, p)) { p.chain = before.chain; p.chain.parts.push(p); continue; }
    // (a name at the foot of a page, whose rows start in the right column of the next page after the rest of the left structure)
    const next = parts[q + 1];
    if (p.first > 1 && p.names.length && pageLine(p.text[p.text.length - 1]) && next?.first === 1 && !next.text.length && chains.slice(-4).some(c => c.last === p.first - 1 && fits(c, p))) { next.names = p.names; next.text = p.names; p.text = p.text.filter(k => !p.names.includes(k)); p.names = []; }
    if (p.first === 1 || p.names.length) { p.chain = { parts: [p], last: p.last, used: clock++, open: q }; chains.push(p.chain); continue; }
    // (of the last six parts: a structure read long before is complete)
    const at = c => parts.lastIndexOf(c.parts[c.parts.length - 1], q), recent = chains.slice(-12).filter(c => q - at(c) <= 6);
    const below = recent.filter(c => c.last < p.first && (c.last >= p.first - 15 || (c === before?.chain && !p.text.length))), best = Math.max(...below.map(c => c.last));
    // (rows right after others with a number left out, "C80 ⏎ C92", go on after them unless another structure ends with the number
    // just before; such an atom may be bonded to none)
    const own = before && !p.text.length && before.chain.last < p.first && best !== p.first - 1 ? before.chain : null;
    const same = own ? [own] : below.filter(c => c.last === best).sort((a, b) => a.used - b.used);
    const ok = own && !overlaps(atomsOf(own), p.at.map(k => row[k]).filter(Boolean)) ? [own] : same.filter(c => fits(c, p));
    // (the rows of the left structure end with the number before the first one of the right structure, "C97 ... C108" and
    // "C109 ... H117": cut there when the rows as a whole do not go on after one structure, but the two parts do after two)
    const cutFor = () => {
      const ways = [];
      for (const d of recent) {
        if (!p.text.length || q - at(d) > 2) continue;
        const k = p.at.findIndex(x => row[x]?.n === d.last + 1); if (k < 1) continue;
        const left = { at: p.at.slice(0, k) }, right = { at: p.at.slice(k) }, c = same.find(x => x !== d && fits(x, left));
        if (c && fits(d, right)) ways.push({ k, d });
      }
      return ways;
    };
    if (!p.cut) {
      const ways = cutFor();
      const later = d => parts.slice(q + 1, q + 4).some(x => x.first === d.last + 1 && !x.names.length);
      if (!ok.length && ways.length === 1) {
        const { k } = ways[0], at = p.at, n = x => row[x]?.n;
        const nums = at.map(n).filter(Boolean), first = n(at[k]);
        parts.splice(q, 1, { ...p, at: at.slice(0, k), last: nums[nums.indexOf(first) - 1], to: at[k - 1], cut: true }, { at: at.slice(k), first, last: p.last, to: p.to, text: [], names: [], cut: true });
        q--; continue;
      }
      // (both are possible, and no other rows go on after the other structure: not certain)
      if (ok.length) for (const w of ways) if (!later(w.d)) w.d.lost = true;
    }
    if (!ok.length) { p.chain = { parts: [p], last: p.last, used: clock++, open: q, lost: true }; chains.push(p.chain); continue; }
    if (ok.length > 1) ties.push({ others: ok.slice(1), from: best });
    const c = ok[0]; p.chain = c; c.parts.push(p); c.last = p.last; c.used = clock++;
  }
  // (two structures that could both go on, and only one did: which one is not known)
  for (const t of ties) for (const c of t.others) if (c.last === t.from) c.lost = true;
  // structures that cut each other
  chains.forEach(c => { const n = c.parts.map(p => parts.indexOf(p)); c.a = Math.min(...n); c.b = Math.max(...n); });
  const groups = []; for (const c of chains) { const g = groups[groups.length - 1]; if (g && c.a <= g.b) { g.list.push(c); g.b = Math.max(g.b, c.b); } else groups.push({ list: [c], a: c.a, b: c.b }); }
  const move = groups.filter(g => g.list.length > 1 && g.list.every(c => !c.lost && atomsOf(c).length >= 3));
  if (!move.length) return sign;
  const out = [], origin = [], regrouped = []; let pos = 0;
  const put = (l, k) => { out.push(l); origin.push(sign.origin[k]); };
  for (const g of move) {
    const from = Math.min(parts[g.a].at[0], ...parts[g.a].text), to = parts[g.b].to, rest = [], used = new Set();
    for (; pos < from; pos++) put(lines[pos], pos);
    for (const [n, c] of g.list.entries()) {
      const p = c.parts[0], names = p.names, next = g.list[n + 1];
      // (the names of both on one line, "INT1 INT2")
      const two = names.length && next && !next.parts[0].text.length && next.open === c.open + 1 ? lines[names[names.length - 1]].trim().split(/\s+/) : [];
      if (two.length === 2) next.name = two[1];
      if (n) put('', p.at[0]);
      for (const k of p.text) if (names.includes(k) && !(two.length === 2 && k === names[names.length - 1])) { put(lines[k], k); used.add(k); } else if (names.includes(k)) used.add(k);
      if (two.length === 2) put(two[0], names[names.length - 1]); else if (c.name) put(c.name, p.at[0]);
      for (const x of c.parts) for (const k of x.at) put(lines[k], k);
    }
    for (let q = g.a; q <= g.b; q++) rest.push(...parts[q].text.filter(k => !used.has(k)));
    put('', to); for (const k of rest) put(lines[k], k);
    regrouped.push({ line: sign.origin[from], to: sign.origin[to] }); pos = to + 1;
  }
  for (; pos < lines.length; pos++) put(lines[pos], pos);
  return { ...sign, out, origin, regrouped };
}
// Tables of two to four structures side by side over several pages, copied column by column without numbers, under the names of all
// (each with a line of its method below it or not): "name 1 ⏎ name 2 ⏎ name 3 ⏎ rows of 1, 2, 3 ⏎ page break ⏎ rows of 1, 2, 3".
// The rows of each page are divided into equal parts, one for each name, only when the structures made in this way have the same
// atoms (metals aside) and lie over each other, each part goes on bonded to the one before it and no atoms coincide. Tables on one page are left as they are.
// Also from text copied without line breaks, where the names and methods of all are in one run of words before the first row.
const reSymbolRow = new RegExp(`^\\s*([A-Z][a-z]?)((?:\\s+[-${MINUS_CLASS}]?\\d{1,3}\\.\\d{3,}){3})\\s*$`);
const reSymbolRows = new RegExp(`(?<!\\S)[A-Z][a-z]?(?:\\s+[-${MINUS_CLASS}]?\\d{1,3}\\.\\d{3,}){3}(?!\\S)`, 'g');
function joinNamedColumns(sign) {
  // (a line of 12 rows or more: each row, and the text between rows, on a line of its own)
  const lines = [], from = [], runHead = new Set();
  sign.out.forEach((l, k) => {
    const rows = l.length > 300 ? [...l.matchAll(reSymbolRows)] : [], add = x => { lines.push(x); from.push(k); };
    if (rows.length < 12) { add(l); return; }
    let at = 0;
    for (const m of [...rows, null]) {
      const t = l.slice(at, m ? m.index : l.length).trim();
      if (t) { if (m && !isBreakText(t)) runHead.add(lines.length); add(t); }
      if (m) { add(m[0]); at = m.index + m[0].length; }
    }
  });
  const row = lines.map(l => { const m = reSymbolRow.exec(l), el = m && elementOf(m[1]); return el ? atom(el, m[2].trim().split(/\s+/)) : null; });
  if (row.filter(Boolean).length < 24) return sign;
  const moves = [], method = l => reFunctionalOrBasis.test(l) && /\(|\/|\*/.test(l) && !/[a-z]{4}/.test(l);
  // the n names in one run of words, each up to its method, or of the same number of words; the first one may follow a caption that ends with a full stop or a colon
  const namesIn = (text, n) => {
    const w = text.trim().split(/\s+/), ends = w.map((x, k) => method(x) ? k : -1).filter(k => k >= 0).slice(-n);
    if (ends.length === n && ends[n - 1] === w.length - 1) {
      const first = w.slice(0, ends[0]).findLastIndex(x => /[a-z)\]][.:]$/.test(x)) + 1;
      return ends.map((k, c) => [w.slice(c ? ends[c - 1] + 1 : first, k).join(' '), w[k]]);
    }
    return ends.length || w.length % n ? [] : Array.from({ length: n }, (_, c) => [w.slice(c * w.length / n, (c + 1) * w.length / n).join(' ')]);
  };
  for (let i = 0; i < lines.length; i++) {
    if (!row[i] || row[i - 1]) continue;
    // the pages: rows, and only page breaks between them
    const pages = []; let k = i;
    for (;;) {
      const first = k; while (row[k]) k++;
      pages.push({ from: first, to: k });
      let n = k; while (n < lines.length && n < k + 6 && !row[n] && isBreakText(lines[n])) n++;
      if (n === k || !row[n] || !lines.slice(k, n).some(l => l.trim())) break;
      k = n;
    }
    const end = k; let top = i; while (top > 0 && i - top < 8 && !row[top - 1] && lines[top - 1].trim() && !isBreakText(lines[top - 1])) top--;
    if (pages.length > 1) for (const [n, m] of [[4, 2], [3, 2], [2, 2], [4, 1], [3, 1], [2, 1]]) {
      const run = runHead.has(i - 1); if (run && m === 1) continue;
      const head = run ? i - 1 : i - n * m; if (head < top || pages.some(p => (p.to - p.from) % n)) continue;
      const names = run ? namesIn(lines[head], n) : Array.from({ length: n }, (_, c) => lines.slice(head + c * m, head + (c + 1) * m).map(l => l.trim()));
      if (!names.length || names.some(x => method(x[0]) || (!run && m === 2 && !method(x[1])) || !nameOf(x[0]))) continue;
      const parts = names.map((_, c) => pages.map(p => { const w = (p.to - p.from) / n; return Array.from({ length: w }, (_, j) => p.from + c * w + j); }));
      const light = c => parts[c].flat().map(x => row[x].el.sym).filter(x => /^(?:H|B|C|N|O|F|Si|P|S|Cl|Br|I)$/.test(x)).sort().join();
      const at = x => x.map(y => row[y]);
      // (the parts of one molecule do not lie on top of each other)
      if (parts.some((p, c) => c && (light(c) !== light(0) || !overlaps(at(parts[0].flat()), at(p.flat()))))) continue;
      if (!parts.every(p => p.every((x, q) => !q || (joinsOn(at(p.slice(0, q).flat()), at(x)) && !overlaps(at(p.slice(0, q).flat()), at(x)))))) continue;
      moves.push({ head, end, run, names, parts, rest: pages.slice(1).flatMap((p, q) => Array.from({ length: p.from - pages[q].to }, (_, j) => pages[q].to + j)) }); break;
    }
    i = end - 1;
  }
  if (!moves.length) return sign;
  const out = [], origin = [], regrouped = [...(sign.regrouped || [])]; let pos = 0;
  const put = (l, k) => { out.push(l); origin.push(sign.origin[from[k]]); };
  for (const g of moves) {
    for (; pos < g.head; pos++) put(lines[pos], pos);
    g.parts.forEach((p, c) => { put('', p[0][0]); put(g.names[c].join(', '), g.run ? g.head : g.head + c * g.names[c].length); for (const x of p.flat()) put(lines[x], x); });
    put('', g.end - 1); for (const k of g.rest) put(lines[k], k);
    regrouped.push({ line: sign.origin[from[g.head]], to: sign.origin[from[g.end - 1]] }); pos = g.end;
  }
  for (; pos < lines.length; pos++) put(lines[pos], pos);
  return { ...sign, out, origin, regrouped };
}
// The POSCAR / CONTCAR files of VASP in a text: a title, a scale, three lattice vectors, the symbols, the numbers of atoms of each,
// "Selective dynamics" (or not), "Direct" or "Cartesian", then one line for each atom with T or F after x, y, z. The rows are
// written as symbols with Cartesian coordinates in angstrom, and the lines above them are left out except the title. Page numbers
// may stand between the lines. Files whose lines do not fit are left as they are.
const rePageAlone = /^S?-?\d{1,4}$/;
function convertPoscar(sign) {
  if (!sign.out.some(l => /^\s*(?:direct|cartesian)\s*$/i.test(l))) return sign;
  const out = [...sign.out], poscar = [];
  const nums = l => { const t = l.trim().split(/\s+/); return t.every(isNum) ? t.map(x => +x.replace(/[−–]/, '-')) : null; };
  for (let i = 0; i < out.length; i++) {
    const mode = /^\s*(direct|cartesian)\s*$/i.exec(out[i]); if (!mode) continue;
    // the lines above, from the last to the first, without empty lines
    const up = []; for (let k = i - 1; k >= 0 && up.length < 14; k--) if (out[k].trim()) up.push(k);
    const at = up.map(k => out[k].trim()); let p = 0;
    if (/^s(?:elective)?(?:\s+dynamics)?$/i.test(at[p] || '')) p++;
    // (counts of one element look like a page number: "S82" or a number that no symbol line stands above)
    const symbols = s => { const t = (s || '').split(/\s+/); return t.every(x => /^[A-Z][a-z]?$/.test(x) && elementOf(x)) ? t : null; };
    while (at[p] && /^S\d+$/.test(at[p])) p++;
    const counts = (at[p] || '').split(/\s+/); if (!counts.every(x => /^\d{1,4}$/.test(x))) continue;
    const els = symbols(at[++p]); if (!els || els.length !== counts.length) continue;
    const cell = []; p++;
    for (; p < at.length && cell.length < 3; p++) { const v = nums(at[p]); if (v?.length === 3) cell.unshift(v); else if (!rePageAlone.test(at[p])) break; }
    if (cell.length < 3) continue;
    while (at[p] && /^S\d+$/.test(at[p])) p++;
    const scale = nums(at[p] || ''); if (scale?.length !== 1 || !scale[0]) continue;
    const det = cell[0][0] * (cell[1][1] * cell[2][2] - cell[1][2] * cell[2][1]) - cell[0][1] * (cell[1][0] * cell[2][2] - cell[1][2] * cell[2][0]) + cell[0][2] * (cell[1][0] * cell[2][1] - cell[1][1] * cell[2][0]);
    if (!det) continue;
    const f = scale[0] > 0 ? scale[0] : Math.cbrt(-scale[0] / Math.abs(det));
    const list = els.flatMap((e, k) => Array(+counts[k]).fill(e)), rows = [];
    let k = i + 1;
    for (; k < out.length && rows.length < list.length; k++) {
      const t = out[k].trim().split(/\s+/);
      if (!out[k].trim() || rePageAlone.test(out[k].trim())) continue;
      if (t.length < 3 || !t.slice(0, 3).every(isNum) || !(t.length === 3 || (t.length === 6 && t.slice(3).every(x => /^[TF]$/i.test(x))))) break;
      const v = t.slice(0, 3).map(x => +x.replace(/[−–]/, '-'));
      rows.push([k, /^d/i.test(mode[1]) ? [0, 1, 2].map(c => f * (v[0] * cell[0][c] + v[1] * cell[1][c] + v[2] * cell[2][c])) : v.map(x => f * x)]);
    }
    if (!rows.length || rows.length !== list.length) continue;
    rows.forEach(([line, v], j) => { out[line] = `${list[j]} ${v.map(x => x.toFixed(6)).join(' ')}`; });
    // the title (the line above the scale); one that only repeats the symbols gives way to the line above it
    const title = up[p + 1];
    for (let q = 0; q <= p; q++) out[up[q]] = '';
    out[i] = '';
    if (title !== undefined && symbols(out[title].trim()) && up[p + 2] !== undefined && /[A-Za-z]/.test(at[p + 2]) && !elementOf(at[p + 2].split(/\s+/)[0])) out[title] = '';
    poscar.push({ line: sign.origin[i], to: sign.origin[k - 1] }); i = k - 1;
  }
  return poscar.length ? { ...sign, out, poscar } : sign;
}
// Two tables side by side under one line that names both, each with its multiplicity or charge ("A | multiplicity 3 (UKS) B |
// multiplicity 1 (RKS)"), a line repeated on every page: "El x y z El x y z" in each row, then the rest of the longer
// table alone. The rows may also have lost their line breaks. The rest goes to the table to which it is bonded; where that is not
// certain, the text is left as it is. Each table is written under its own name.
const reState = String.raw`(?:spin\s+)?(?:multiplicity|charge)\s*[:=]?\s*[+${MINUS_CLASS}-]?\d{1,2}(?!\d|\.\d)[+${MINUS_CLASS}-]?(?:\s*[,;|]?\s*(?:spin\s+)?(?:multiplicity|charge)\s*[:=]?\s*[+${MINUS_CLASS}-]?\d{1,2}(?!\d|\.\d)[+${MINUS_CLASS}-]?)?(?:\s*\([A-Z]{2,6}\))?`;
const rePairHead = new RegExp(String.raw`^(\S.{0,79}?[\s|,;:(])(${reState})\s+(\S.{0,79}?[\s|,;:(])(${reState})$`, 'i');
function splitPairedTables(sign) {
  if (!sign.out.some(l => /multiplicity|charge/i.test(l))) return sign;
  // the text as atoms and the words between them
  const words = [], items = [];
  sign.out.forEach((l, line) => { for (const w of l.split(/\s+/)) if (w) words.push({ w, line }); });
  const value = k => words[k] && /^[+-]?\d{1,3}\.\d{3,}$/.test(words[k].w.replace(/^[−–]/, '-'));
  for (let i = 0; i < words.length; i++) {
    const el = /^[A-Z][a-z]?$/.test(words[i].w) && value(i + 1) && value(i + 2) && value(i + 3) && !value(i + 4) ? elementOf(words[i].w) : null, last = items[items.length - 1];
    if (el) { const v = [1, 2, 3].map(k => words[i + k].w.replace(/^[−–]/, '-')), [x, y, zc] = v.map(Number); items.push({ el, z: el.z, x, y, zc, last: i + 3, line: words[i].line, text: `${words[i].w} ${v.join(' ')}` }); i += 3; }
    else if (last?.words) last.words.push(words[i]); else items.push({ words: [words[i]], at: i });
  }
  // the names of both at the end of the words above the atoms (a "(" may stand at the end of the line before its name)
  const headOf = list => {
    let from = list.length - 1; const line = k => list[k].line;
    while (from > 0 && (line(from - 1) === line(from) || /^\($/.test(list[from - 1].w))) from--;
    const text = list.slice(from).map(x => x.w).join(' ').replace(/\(\s+/g, '('), m = text.length <= 260 ? rePairHead.exec(text) : null;
    return m ? { from, text, names: [m[1] + m[2], m[3] + m[4]] } : null;
  };
  const heads = items.map(x => (x.words ? headOf(x.words) : null)), texts = new Set(heads.filter(Boolean).map(h => h.text));
  // (a page number before the names, in a text without line breaks)
  for (const h of heads) { const rest = h?.text.replace(/^S?\d{1,4}\s+/, ''); if (h && rest !== h.text && texts.has(rest)) { h.names[0] = h.names[0].replace(/^S?\d{1,4}\s+/, ''); h.text = rest; } }
  const pageOnly = (x, h) => x.words.slice(0, h ? h.from : undefined).every(w => rePageAlone.test(w.w));
  const out = [], origin = [], paired = []; let pos = 0, next = 0;
  const put = (l, k) => { out.push(l); origin.push(sign.origin[k]); };
  // the text from word `next` on up to a word: whole lines as they are, the part of a line on a line of its own
  const upTo = (word, end) => {
    if (next && words[next - 1].line === pos) { let k = next; while (k < word && words[k].line === pos) k++; if (k > next) put(words.slice(next, k).map(x => x.w).join(' '), pos); if (words[k]?.line !== pos) pos++; next = k; }
    for (; pos < end; pos++) put(sign.out[pos], pos);
    while (next < word && words[next].line < end) next++;
    if (next < word) { put(words.slice(next, word).map(x => x.w).join(' '), end); next = word; }
  };
  for (let i = 0; i < items.length; i++) {
    const h = heads[i]; if (!h || !items[i + 1]) continue;
    const atoms = [], breaks = []; let j = i + 1;
    for (; j < items.length; j++) {
      const x = items[j], last = atoms[atoms.length - 1], words = items[j - 1].words && last;
      if (x.words) { if (!(items[j + 1] && pageOnly(x, heads[j]) && (!heads[j] || heads[j].text === h.text))) break; continue; }
      // (a number alone or an empty line before the row, and not the two names again)
      if (last && !(words && heads[j - 1]) && (words || x.line - last.line > usualStep(atoms))) breaks.push({ at: atoms.length, item: words ? j - 1 : j });
      atoms.push(x);
    }
    // the rows after such a line that belong to neither table are those of the next structure
    const stop = breaks.find((b, k) => !goesOn(atoms, b.at, breaks[k + 1]?.at ?? atoms.length));
    if (stop) { atoms.length = stop.at; j = stop.item; }
    const first = items[i].words[h.from].line, end = atoms.length ? atoms[atoms.length - 1].line : first;
    const side = atoms.length >= 8 ? sidesOfPairs(atoms) : null;
    if (!side) { i = j - 1; continue; }
    upTo(items[i].at + h.from, first);
    for (const s of [0, 1]) { put('', first); put(h.names[s], first); atoms.forEach((a, k) => { if (side[k] === s) put(a.text, a.line); }); }
    // (a line that parts the next structure from the second table)
    put(stop ? '-----' : '', end); paired.push({ line: sign.origin[first], to: sign.origin[end] }); next = atoms[atoms.length - 1].last + 1; pos = end; i = j - 1;
  }
  if (!paired.length) return sign;
  upTo(words.length, sign.out.length);
  return { ...sign, out, origin, paired };
}
// the usual distance between the lines of two rows (2 in a text with an empty line after each row)
function usualStep(atoms) {
  const steps = []; for (let k = Math.max(1, atoms.length - 40); k < atoms.length; k++) if (atoms[k].line !== atoms[k - 1].line) steps.push(atoms[k].line - atoms[k - 1].line);
  return steps.length ? steps.sort((a, b) => a - b)[steps.length >> 1] : 1;
}
// Whether the atoms `from` to `to` of two tables side by side go on with them: two in one line, or bonded to one of the tables
// (without line breaks, also in turns to both)
function goesOn(atoms, from, to) {
  const before = atoms.slice(0, from), rows = atoms.slice(from, to).map(xyzRow), run = before.length > 2 && before[0].line === before[2].line;
  if (!run && atoms.slice(from, to).some((a, k, all) => k && a.line === all[k - 1].line)) return true;
  const side = sidesOfPairs(before); if (!side) return true;
  const [L, R] = [0, 1].map(c => before.filter((_, k) => side[k] === c).map(xyzRow)), [even, odd] = [0, 1].map(c => rows.filter((_, k) => k % 2 === c));
  return joinsOn(L, rows) || joinsOn(R, rows) || (run && odd.length > 0 && ((joinsOn(L, even) && joinsOn(R, odd)) || (joinsOn(R, even) && joinsOn(L, odd))));
}
const xyzRow = a => ({ el: a.el, coords: [a.x, a.y, a.zc] });
// The table (0 or 1) of each atom of two tables side by side, or null: on their lines the first and the second of each row, and all
// rows with one atom to the same table; without line breaks one by one, up to the end of the shorter table.
function sidesOfPairs(atoms) {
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
    for (const g of sign.paired || []) r.fixes.push({ line: twice.origin[g.line] + 1, kind: 'pairedTables', text: `${twice.origin[g.line] + 1}–${twice.origin[g.to] + 1}` });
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

// Extended XYZ: the comment line names the columns of the rows ("Properties=species:S:1:forces:R:3:pos:R:3"). Where the
// positions are not the three columns after the symbol, the columns of the rows are put in that order (symbol, positions,
// the other numbers), so that another property (forces, velocities) is not read as x y z. Text (a second label, T or F) is left out.
function byProperties(lines) {
  let out = lines;
  for (let i = 0; i + 1 < lines.length;) {
    const m = /^\s*([1-9]\d{0,5})\s*$/.exec(lines[i]); if (!m) { i++; continue; }
    const n = +m[1], p = /(?:^|\s)Properties\s*=\s*"?([^\s"]+)/i.exec(lines[i + 1]), f = p ? p[1].split(':') : [];
    let at = 0, sym = -1, pos = -1; const texts = new Set();
    for (let k = 0; k + 2 < f.length && f.length % 3 === 0; k += 3) {
      const width = parseInt(f[k + 2], 10); if (!(width >= 1)) { sym = pos = -1; break; }
      if (/^(?:species|element)$/i.test(f[k]) && f[k + 1] === 'S' && width === 1 && sym < 0) sym = at;
      if (/^pos(?:itions?)?$/i.test(f[k]) && f[k + 1] === 'R' && width === 3 && pos < 0) pos = at;
      if (/^[SL]$/i.test(f[k + 1])) for (let c = at; c < at + width; c++) texts.add(c);
      at += width;
    }
    if (sym >= 0 && pos >= 0 && (sym !== 0 || pos !== 1 || texts.size > 1)) {
      if (out === lines) out = lines.slice();
      for (let k = i + 2; k < i + 2 + n && k < lines.length; k++) {
        const t = lines[k].trim().split(/\s+/); if (t.length !== at) continue;
        const used = new Set([...texts, sym, pos, pos + 1, pos + 2]);
        out[k] = [t[sym], t[pos], t[pos + 1], t[pos + 2], ...t.filter((x, c) => !used.has(c))].join(' ');
      }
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
  } else { const rows = byProperties(lines).map(shortSpaces), o = file && /\.xyz$/i.test(file) ? { ...options, xyzFile: true } : options; r = isXyzFile(rows) ? parseLines(rows, o) : parseRepaired(rows, o); }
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

// Before stage 0 of parseLines: columns of a table that would be taken for others. The masses between the symbols and x y z
// ("O 15.9949 0.000 0.000 0.117", also after the number of the atom) are left out when every row of the table, two or more, has the mass of its element there
// (the standard atomic weight or an isotope, which differ by up to 3%). The number of the atom after the atomic number ("8 1 x y z ⏎ 1 2 x y z ⏎ 1 3 x y z")
// goes first, when it counts up by one and the first column does not: seen in rows with nothing but empty lines between them, two or
// more at different places (not the only atoms of two structures, "1 1 0 0 0" of H and "1 2 0 0 0" of He); the rows after a page break follow.
function orderColumns(ctx) {
  const { N, cleaned, tokens, fixes, rawLines } = ctx;
  const set = (i, row, kind) => { tokens[i] = row; cleaned[i].text = row.join(' '); if (kind) fixes.push({ line: i + 1, kind, text: rawLines[i].trim() }); };
  // the column of the mass in row i, or 0
  const massAt = i => {
    const t = tokens[i], c = t.length === 5 && !isNum(t[0]) ? 1 : t.length === 6 && /^\d{1,4}$/.test(t[0]) && !isNum(t[1]) ? 2 : 0;
    if (!c || !t.slice(c).every(hasDot) || !t.slice(c).every(isNum)) return 0;
    const e = elementOf(t[c - 1]), w = e && e.sym && +ATOMIC_WEIGHTS[e.sym];
    return w > 0 && Math.abs(+t[c] - w) <= 0.03 * w && /\.\d/.test(t[c]) ? c : 0;
  };
  // (an atom written like a shell of a basis set, see basisShell, with no exponents, "0.1307093214D+03  0.1543289673D+00", in the lines next to it)
  const exponents = i => i >= 0 && i < N && /^\s*(?:-?\d*\.\d+[DE][+-]\d+\s*)+$/i.test(rawLines[i]);
  for (let i = 0; i < N; i++) if (basisShell(tokens[i]) && ![-2, -1, 1, 2].some(k => exponents(i + k))) set(i, tokens[i].map((x, k) => (k === 2 ? x + '0' : x)));
  const masses = []; let last = -9, given = -1;
  for (let i = 0; i < N; i++) {
    // (not in extended XYZ whose comment line gives the columns of the positions, see byProperties)
    if (i > 0 && /(?:^|\s)properties\s*=\s*"?\S*\bpos(?:itions?)?:R:3/i.test(rawLines[i]) && /^\s*\d+\s*$/.test(rawLines[i - 1])) given = i + parseInt(rawLines[i - 1], 10);
    if (i <= given) continue;
    const c = massAt(i); if (!c) continue;
    let j = i; while (j + 1 < N && tokens[j + 1].length === tokens[i].length && massAt(j + 1) === c) j++;
    const same = k => k >= 0 && k < N && tokens[k].length === tokens[i].length && !isNum(tokens[k][c - 1]) && tokens[k].slice(c).every(isNum);
    // (one row alone after a page break too)
    if ((j > i || i - last <= 6) && !same(i - 1) && !same(j + 1)) { for (let k = i; k <= j; k++) masses.push([k, c]); last = j; }
    i = j;
  }
  for (const [k, c] of masses) set(k, tokens[k].filter((_, n) => n !== c), 'extraColumns');
  const rows = []; for (let i = 0; i < N; i++) { const t = tokens[i]; if (t.length === 5 && /^\d{1,3}$/.test(t[0]) && /^\d{1,4}$/.test(t[1]) && t.slice(2).every(x => isNum(x) && hasDot(x))) rows.push(i); }
  for (let a = 0; a < rows.length;) {
    let b = a; while (b + 1 < rows.length && +tokens[rows[b + 1]][1] === +tokens[rows[b]][1] + 1) b++;
    const list = rows.slice(a, b + 1), z = list.map(i => +tokens[i][0]);
    let m = 1; while (m < list.length && tokens.slice(list[m - 1] + 1, list[m]).every(t => !t.length || (t.length === 1 && !t[0]))) m++;
    const places = new Set(list.slice(0, m).map(i => tokens[i].slice(2).map(Number).join()));
    if (m >= 2 && places.size === m && +tokens[list[0]][1] === 1 && z.every(x => x >= 1 && x <= 118) && z.slice(0, m).some((x, k) => k && x !== z[k - 1] + 1)) for (const i of list) { const [e, n, ...xyz] = tokens[i]; set(i, [n, e, ...xyz]); }
    a = b + 1;
  }
}

// Before stage 0 of parseLines: a coordinate whose last digits a PDF copy set apart ("8 H -2.35601 2.00297 -0.104 62" among
// rows with five decimals). The digits are put back when the rows around it (three or more within ten lines, all with one
// token less) have the same number of decimals in every coordinate, only this value has fewer, and the digits after it make
// up the difference. Without this the row reads as an atom with the value cut short.
function joinCutDigits(ctx) {
  const { N, cleaned, tokens, fixes, rawLines } = ctx;
  const places = x => { const m = /^[+-]?\d*\.(\d+)$/.exec(x); return m ? m[1].length : 0; };
  for (let i = 0; i < N; i++) {
    const t = tokens[i], n = t.length;
    if (n < 5 || n > 7) continue;
    const at = t.findIndex((x, k) => k > 0 && k + 1 < n && places(x) && /^\d{1,7}$/.test(t[k + 1]));
    if (at < 0 || t.filter(places).length !== 3) continue;
    const d = places(t[at]) + t[at + 1].length;
    if (d < 4 || t.some((x, k) => k !== at && places(x) && places(x) !== d)) continue;
    const row = [...t.slice(0, at), t[at] + t[at + 1], ...t.slice(at + 2)];
    // (the same columns: a number of the atom in this row and in the others)
    const lead = r => r.findIndex(places), a = readAtom(row);
    if (!a || a.zmatrix || a.zOnly || a.extraColumns) continue;
    let same = 0, other = false;
    for (let k = Math.max(0, i - 10); k <= Math.min(N - 1, i + 10) && !other; k++) {
      const u = tokens[k]; if (k === i || u.length < 4) continue;
      const b = readAtom(u); if (!b || b.zmatrix || u.length !== row.length) continue;
      if (lead(u) !== lead(row) || u.some(x => places(x) && places(x) !== d)) other = true; else same++;
    }
    if (other || same < 3) continue;
    tokens[i] = row; cleaned[i].text = row.join(' ');
    fixes.push({ line: i + 1, kind: 'spacedDigits', text: rawLines[i].trim() });
  }
}

// Before stage 0 of parseLines: rows of a Gaussian orientation table whose digits a PDF copy (PDF.js with some fonts)
// set apart with spaces ("1 0 1 0 2 . 1 5 0 83 5 -3 . 3 6 1 4 1 0 - 0 . 8 8 1 0 6 1" for "10 1 0 2.154493 -3.365970
// -0.885538"). Without the spaces the coordinates are fixed by their six decimals; the center number, the atomic number,
// the atomic type 0 and the whole part of X run together, and are told apart by the center number, which goes on from
// the row above (or is 1 under the column headings). Read only inside such a table, and only when one split remains;
// other rows are left as they are and listed as unreadable.
function readSpacedOrientationRows(ctx) {
  const { N, cleaned, tokens, fixes, rawLines } = ctx;
  // (a row that already reads as center, atomic number, type and three coordinates is kept as it is, whatever its decimals)
  const reRow = /^(\d{1,4})\s+(\d{1,3})\s+(-?\d)\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?$/;
  const whole = x => /^(?:0|[1-9]\d{0,2})$/.test(x);
  const decode = (text, center) => {
    const s = text.replace(/\s+/g, ''), dot = s.indexOf('.');
    if (!/^[\d.-]+$/.test(s) || (s.match(/\./g) || []).length !== 3 || dot < 0) return null;
    const rest = /^\.(\d{6})(-?\d+)\.(\d{6})(-?\d+)\.(\d{6})$/.exec(s.slice(dot));
    if (!rest || !whole(rest[2].replace('-', '')) || !whole(rest[4].replace('-', ''))) return null;
    const head = s.slice(0, dot), minus = head.indexOf('-');
    if (minus >= 0 && (head.indexOf('-', minus + 1) >= 0 || !whole(head.slice(minus + 1)))) return null;
    const lead = minus >= 0 ? head.slice(0, minus) : head, c = String(center);
    if (!lead.startsWith(c)) return null;
    const r = lead.slice(c.length), found = [];
    for (let n = 1; n <= 3 && n < r.length; n++) {
      const zt = r.slice(0, n), z = +zt;
      if (!/^[1-9]/.test(zt) || z > 118 || r[n] !== '0') continue;
      const xi = r.slice(n + 1);
      if (minus >= 0 ? xi === '' : whole(xi)) found.push([zt, minus >= 0 ? `-${head.slice(minus + 1)}` : xi]);
    }
    if (found.length !== 1) return null;
    const [zt, xi] = found[0];
    return `${c} ${zt} 0 ${xi}.${rest[1]} ${rest[2]}.${rest[3]} ${rest[4]}.${rest[5]}`;
  };
  let center = null;
  for (let i = 0; i < N; i++) {
    const t = cleaned[i].text;
    // (the headings may have spaces inside words too: "Number Number T ype X Y Z")
    if (/number\s*number\s*t\s?y\s?p\s?e/i.test(t)) { center = 0; continue; }
    // (the line of the publisher at a page break is passed over with the page number)
    if (t === '' || reSeparator.test(t) || rePageJunk.test(t) || reDownloaded.test(t) || isBreakText(t)) continue;
    const m = reRow.exec(t);
    if (m) { center = +m[1]; continue; }
    if (center === null) continue;
    const d = decode(t, center + 1);
    if (d) { cleaned[i].text = d; tokens[i] = d.split(' '); fixes.push({ line: i + 1, kind: 'spacedDigits', text: rawLines[i].trim() }); center++; }
    else center = null;
  }
}

// Stage 0 of parseLines: a last digit carried to the next line by a PDF copy.
function joinCarriedZeros(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 0. a last digit 0 that a PDF copy (PDFium) moved to the start of the next line ("C 0.751598 2.30996 ⏎ 0 ⏎
  //    -1.093281", "-0.29329 ⏎ 0 0.352268"): a number with one decimal fewer than the two numbers before it, and a
  //    lone 0 that starts the next line, are one number (a lone 0 is no atomic number and no coordinate)
  {
    const decimals = t => (/^[+-]?\d*\.(\d+)$/.exec(t) || [])[1]?.length ?? -1;
    // the atom that line i belongs to (from its symbol, at most 3 lines up) has exactly three coordinates when the 0
    // is joined, and not when it is read as a value of its own (then a number is left over or one is missing):
    // a zero coordinate ("H 1.00000 ⏎ 0 3.000000") or a charge and multiplicity line ("0 1") is kept
    const startsAtom = k => k < N && tokens[k].length > 0 && ((!isNum(tokens[k][0]) && !!elementOf(tokens[k][0])) ||
      (tokens[k].length === 1 && /^\d{1,3}$/.test(tokens[k][0]) && k + 1 < N && tokens[k + 1].length > 0 && !isNum(tokens[k + 1][0]) && !!elementOf(tokens[k + 1][0])));
    // (a 0 on the next line may belong to the last value when that value is torn too: "H 3.93538 ⏎ 0 5.808169 1.41171 ⏎ 0")
    const complete = (s, lines, d) => {
      let n = 0, k = s, last = '';
      for (; k < N && n < 3; k++) {
        const u = lines(k);
        if (k > s && (startsAtom(k) || !u.every(isNum))) break;
        const v = (k === s ? u.slice(1) : u).filter(isNum); n += v.length; if (v.length) last = v[v.length - 1];
      }
      while (k < N && !lines(k).length) k++;
      return n === 3 && (k >= N || startsAtom(k) || !lines(k).every(isNum) || (lines(k)[0] === '0' && decimals(last) === d));
    };
    const carried = (i, j) => {
      let s = i; while (s > i - 3 && s >= 0 && tokens[s].length && isNum(tokens[s][0])) s--;
      if (s < 0 || !tokens[s].length || isNum(tokens[s][0]) || !elementOf(tokens[s][0])) return false;
      if (s === i && readAtom(tokens[i])) return false;
      const t = tokens[i], joined = k => k === i ? [...t.slice(0, -1), t[t.length - 1] + '0'] : k === j ? tokens[j].slice(1) : tokens[k];
      const d = decimals(t[t.length - 1]);
      return complete(s, joined, d) && !complete(s, k => tokens[k]);
    };
    let prev = [];
    for (let i = 0; i + 1 < N; i++) {
      const t = tokens[i]; if (!t.length) continue;
      for (const x of t.slice(0, -1)) if (decimals(x) > 0) prev = [...prev.slice(-1), decimals(x)];
      const last = t[t.length - 1], d = decimals(last);
      let j = i + 1; while (j < N && !tokens[j].length) j++;
      if (d >= 3 && j === i + 1 && tokens[j][0] === '0' && prev.length === 2 && prev.every(p => p === d + 1) && carried(i, j)) {
        t[t.length - 1] = last + '0'; tokens[j] = tokens[j].slice(1);
        cleaned[i] = { text: t.join(' '), fixes: new Set([...cleaned[i].fixes, 'joined']) };
        cleaned[j] = { text: tokens[j].join(' '), fixes: cleaned[j].fixes };
        if (!tokens[j].length) rec[j] = { cls: 'cont' };
        fixes.push({ line: i + 1, kind: 'joined', text: rawLines[i].trim() + ' ⏎ ' + rawLines[j].trim() });
      }
      if (d > 0) prev = [...prev.slice(-1), decimals(t[t.length - 1])];
    }
  }
}

// Stage 0 of parseLines: a Gaussian orientation table copied one value per line.
function readValueLines(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 0. a Gaussian orientation table copied one value per line, row by row ("1 ⏎ 6 ⏎ 0 ⏎ -1.392133 ⏎ 1.305187 ⏎
  //    0.166667 ⏎ 2 ⏎ 6 ⏎ ..."): center number, atomic number, [atomic type,] X, Y, Z. Taken only when the center
  //    numbers count up from 1 in every row of the run.
  // (run: the lines of one number each around line i, found once; the values from line i on are those from run[at] on,
  // up to 600,000, so that thousands of lines that hold "1" are not gone through again from each of them)
  let run = [], at = 0;
  for (let i = 0; i < N; i++) {
    if (rec[i] || !single(i) || tokens[i][0] !== '1') continue;
    if (!run.length || i > run[run.length - 1]) {
      run = []; at = 0;
      for (let j = i; j < N; j++) { if (!tokens[j].length) continue; if (single(j) && isNum(tokens[j][0])) run.push(j); else break; }
    }
    while (run[at] < i) at++;
    const first = at, count = Math.min(run.length - first, 6e5);
    const v = k => tokens[run[first + k]][0];
    let width = 0;
    for (const w of [6, 5]) {
      const n = Math.floor(count / w);
      if (n < 2) continue;
      let ok = true;
      for (let r = 0; r < n && ok; r++) {
        const b = r * w;
        ok = v(b) === String(r + 1) && isInt(v(b + 1)) && +v(b + 1) >= 1 && +v(b + 1) <= 118 && (w === 5 || isInt(v(b + 2)))
          && [1, 2, 3].every(c => hasDot(v(b + w - c)));
      }
      // the run ends with the last row: the next value is not the start of another row
      if (ok && (count === n * w || v(n * w) !== String(n + 1))) { width = w; break; }
    }
    if (!width) continue;
    const n = Math.floor(count / width);
    for (let r = 0; r < n; r++) {
      const b = r * width, z = +v(b + 1);
      rec[run[first + b]] = { cls: 'atom', ...atom({ z, sym: SYMBOLS[z] }, [3, 2, 1].map(c => v(b + width - c))) };
      for (let c = 1; c < width; c++) { rec[run[first + b + c]] = { cls: 'cont' }; noteFixes(run[first + b + c], cleaned[run[first + b + c]].fixes); }
    }
    fixes.push({ line: i + 1, kind: 'valueLines', text: `${i + 1}–${run[first + n * width - 1] + 1}` });
    i = run[first + n * width - 1];
  }
}

// Stage 0b of parseLines: a table copied one cell per line. Returns the names of side-by-side structures by first line.
function readCellTables(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 0b. a table copied one cell per line, row by row ("1 ⏎ C ⏎ x ⏎ y ⏎ z ⏎ 2 ⏎ C ⏎ ..."): row number, symbol, then X, Y
  //     and Z of one structure or of several structures side by side ("Row ⏎ Symbol ⏎ X ⏎ Y ⏎ Z ⏎ X ⏎ Y ⏎ Z", "1 ⏎ C ⏎ six
  //     numbers ⏎ 2 ⏎ ..."). The number of structures is the number of coordinates before row 2 divided by three; the row
  //     numbers count up from 1 in every row. A page number or a publisher's line between the cells is passed over.
  //     Several structures become one row of side-by-side atoms ("C x y z C x y z"), read with such tables (1b); their
  const cellNames = new Map();
  {
    const isEl = k => single(k) && !isNum(tokens[k][0]) && !!elementOf(tokens[k][0]);
    const isCoord = k => single(k) && hasDot(tokens[k][0]);
    const isBreakLine = k => !tokens[k].length || (tokens[k].length <= 3 && rePageJunk.test(cleaned[k].text)) || rePageTail.test(cleaned[k].text) || reDownloaded.test(cleaned[k].text);
    for (let i = 0; i < N; i++) {
      if (rec[i] || !single(i) || tokens[i][0] !== '1') continue;
      // the cell lines from i on, past page breaks; a line that is the next row number is not a page number
      const cells = []; let j = i;
      while (j < N && cells.length < 4e6) {
        if (rec[j]) break;
        if (single(j) && (isNum(tokens[j][0]) || isEl(j))) {
          // a lone page number: the next cell is the row number it stands in for, or a coordinate goes on after it
          const c = cells.length;
          //   (before the width is known, the next row number is "2")
          const per = cells.width ? 2 + 3 * cells.width : 0;
          const rowHere = per ? (c % per === 0 ? String(c / per + 1) : null) : (c >= 5 ? '2' : null);
          if (c && /^\d{1,4}$/.test(tokens[j][0]) && tokens[j][0] !== rowHere) {
            let k = j + 1; while (k < N && !tokens[k].length) k++;
            if (k < N && single(k) && (tokens[k][0] === (per ? String(Math.floor(c / per) + 1) : '2') || isCoord(k)) && rePageJunk.test(cleaned[j].text)) { j++; continue; }
            break;
          }
          cells.push(j); j++;
          // the width: the coordinates between the symbol of row 1 and the "2" of row 2
          if (!cells.width && cells.length >= 3 && tokens[j - 1][0] === '2' && cells.length > 3) {
            const nums = cells.length - 3;
            if (nums % 3 || !cells.slice(2, -1).every(isCoord)) break;
            cells.width = nums / 3;
          }
          continue;
        }
        if (cells.length && isBreakLine(j)) { j++; continue; }
        break;
      }
      const w = cells.width; if (!w || !isEl(cells[1])) continue;
      const per = 2 + 3 * w; let n = 0;
      for (; (n + 1) * per <= cells.length; n++) {
        const b = n * per;
        if (tokens[cells[b]][0] !== String(n + 1) || !isEl(cells[b + 1]) || !cells.slice(b + 2, b + per).every(isCoord)) break;
      }
      if (n < 2) continue;
      const end = cells[n * per - 1];
      if (w === 1) {
        for (let r = 0; r < n; r++) {
          const b = r * per;
          rec[cells[b]] = { cls: 'atom', ...atom(elementOf(tokens[cells[b + 1]][0]), [2, 3, 4].map(c => tokens[cells[b + c]][0])) };
          for (let c = 1; c < per; c++) { rec[cells[b + c]] = { cls: 'cont' }; noteFixes(cells[b + c], cleaned[cells[b + c]].fixes); }
        }
      } else {
        for (let r = 0; r < n; r++) {
          const b = r * per, sym = tokens[cells[b + 1]][0], row = [];
          for (let c = 0; c < w; c++) row.push(sym, ...[0, 1, 2].map(d => tokens[cells[b + 2 + 3 * c + d]][0]));
          tokens[cells[b]] = row;
          for (let c = 1; c < per; c++) { rec[cells[b + c]] = { cls: 'cont', cell: true }; noteFixes(cells[b + c], cleaned[cells[b + c]].fixes); }
        }
        // the names: past the column headings above row 1, the w lines right above them
        let k = i - 1; while (k >= 0 && (!tokens[k].length || reColumnHead.test(cleaned[k].text))) k--;
        const names = [];
        for (; k >= 0 && names.length < w && tokens[k].length && !tokens[k].every(isNum); k--) names.unshift(cleaned[k].text);
        if (names.length === w) cellNames.set(i, names);
      }
      // page lines inside the table
      const used = new Set(cells.slice(0, n * per));
      for (let k = i; k <= end; k++) if (!rec[k] && tokens[k].length && !used.has(k)) { rec[k] = { cls: 'cont', cell: w > 1 }; fixes.push({ line: k + 1, kind: 'skippedInside', text: rawLines[k].trim() }); }
      fixes.push({ line: i + 1, kind: 'valueLines', text: `${i + 1}–${end + 1}` });
      i = end;
    }
  }
  return cellNames;
}

// Stage 1 of parseLines: tables copied column by column.
function readColumnTables(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 1. tables copied column by column: all symbols, then all X, all Y, all Z, one value per line
  //    (or one line per column)
  // (passed: the end of a run of symbols, one per line, that was not read as a table. Starting at a later symbol of the run
  // gives the same values after fewer symbols and is not read either, so the run is not gone through again from each line.)
  let passed = 0;
  for (let i = 0; i < N; i++) {
    if (rec[i] || !tokens[i].length) continue;
    // one value per line
    if (i >= passed && single(i) && !isNum(tokens[i][0]) && elementOf(tokens[i][0])) {
      const idx = []; let j = i;
      const take = test => { const got = []; while (j < N && got.length < 1e6) { if (!tokens[j].length) { j++; continue; } if (single(j) && test(tokens[j][0])) { got.push(j); j++; } else break; } return got; };
      const els = take(t => !isNum(t) && !!elementOf(t));
      if (els.length >= 2) {
        const n = els.length, vals = take(isNum);
        if (vals.length === 3 * n && vals.some(k => hasDot(tokens[k][0]))) {
          els.forEach((line, k) => {
            rec[line] = { cls: 'atom', ...atom(elementOf(tokens[line][0]), [0, 1, 2].map(c => tokens[vals[c * n + k]][0])), column: true };
            for (const c of [0, 1, 2]) noteFixes(vals[c * n + k], cleaned[vals[c * n + k]].fixes);
          });
          for (const k of vals) rec[k] = { cls: 'cont' };
          fixes.push({ line: els[0] + 1, kind: 'column', text: `${els[0] + 1}–${vals[vals.length - 1] + 1}` });
          notices.push({ kind: 'column', from: els[0] + 1, to: vals[vals.length - 1] + 1, atoms: n });
          i = j - 1; continue;
        }
        // the symbols, then x, y and z of each atom on one line: as many lines as symbols (a label such as "C1" or "X1" above
        // plain symbols is the name); with other numbers of lines nothing is read, as each atom could get the values of another
        const xyz = []; let end = j;
        if (!vals.length && n >= 3) for (let k = j; k < N && xyz.length <= n; k++) {
          if (!tokens[k].length) continue;
          if (tokens[k].length !== 3 || !tokens[k].every(t => isNum(t) && hasDot(t))) break;
          xyz.push(k); end = k + 1;
        }
        const plain = k => /^[A-Za-z]+$/.test(tokens[k][0]);
        // a page number ("S120") among plain symbols: the symbols after it go with the values, those before it have none (reported)
        const page = els.findLastIndex(k => /^S\d{1,4}$/.test(tokens[k][0]));
        if (page >= 0 && xyz.length >= 3 && xyz.length === n - page - 1 && els.slice(page + 1).every(plain)) {
          const before = els.splice(0, page + 1), pageLine = before.pop();
          for (const k of before) rec[k] = { cls: 'text', suspect: 'column' };
          if (before.length) notices.push({ kind: 'columnSuspect', from: before[0] + 1, to: before[before.length - 1] + 1 });
          rec[pageLine] = { cls: 'text', kind: 'page' };
        }
        const named = page < 0 && !plain(els[0]) && els.slice(1).every(plain) ? 1 : 0;
        if (xyz.length >= 3) {
          const of = els.slice(named), lines = { from: of[0] + 1, to: xyz[xyz.length - 1] + 1 };
          if (xyz.length === of.length) {
            of.forEach((line, k) => { rec[line] = { cls: 'atom', ...atom(elementOf(tokens[line][0]), [...tokens[xyz[k]]]), column: true }; noteFixes(xyz[k], cleaned[xyz[k]].fixes); });
            for (const k of xyz) rec[k] = { cls: 'cont' };
            fixes.push({ line: lines.from, kind: 'column', text: `${lines.from}–${lines.to}` });
            notices.push({ kind: 'column', ...lines, atoms: of.length });
          } else { notices.push({ kind: 'columnSuspect', ...lines }); for (const k of [...els, ...xyz]) rec[k] = { cls: 'text', suspect: 'column' }; }
          i = end - 1; continue;
        }
        if (vals.length >= 6) { notices.push({ kind: 'columnSuspect', from: els[0] + 1, to: vals[vals.length - 1] + 1 }); for (const k of [...els, ...vals]) { rec[k] = { cls: 'text', suspect: 'column' }; } i = j - 1; continue; }
        if (els.length < 1e6 && vals.length < 1e6) passed = j;
      }
      void idx;
    }
    // one line per column: "C H H H H" then three lines of numbers
    if (tokens[i].length >= 2 && tokens[i].every(t => !isNum(t) && elementOf(t))) {
      const n = tokens[i].length, rows = []; let j = i + 1;
      while (j < N && rows.length < 3) { if (!tokens[j].length) { j++; continue; } if (tokens[j].length === n && tokens[j].every(isNum)) { rows.push(j); j++; } else break; }
      if (rows.length === 3 && rows.some(k => tokens[k].some(hasDot)) && n !== 3) {
        rec[i] = { cls: 'columnRow', atoms: tokens[i].map((t, k) => atom(elementOf(t), rows.map(r => tokens[r][k]))) };
        for (const k of rows) { rec[k] = { cls: 'cont' }; noteFixes(k, cleaned[k].fixes); }
        fixes.push({ line: i + 1, kind: 'column', text: `${i + 1}–${rows[2] + 1}` });
        notices.push({ kind: 'column', from: i + 1, to: rows[2] + 1, atoms: n });
      }
    }
  }
}

// Stage 1b of parseLines: tables with several atoms side by side.
function readSideBySide(ctx, cellNames) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 1b. tables with several atoms side by side (two or three columns of "C x y z" on a page). A PDF copies them
  //     row by row; the atoms are read column by column (the left column from top to bottom, then the next),
  //     the order of such tables, also across a page break (a line with only a page number between rows).
  // names of side-by-side molecules from the heading lines above the table ("Linear Macrocycle"): each line whose
  // words split evenly into the columns gives a part of every name; a line of X Y Z headings is passed over
  const columnNames = (i, cols) => {
    const parts = Array.from({ length: cols }, () => []);
    for (let k = i - 1, seen = 0; k >= 0 && seen < 3; k--) {
      const t = tokens[k]; if (!t.length) { if (seen) break; continue; }
      if (rec[k] && rec[k].cls !== 'text') break;
      seen++;
      if (t.every(w => /^[XYZxyz](?:\/|\(|$)/.test(w) || /^\(?(?:Å|A|Angstroms?|Bohr)\)?$/i.test(w))) continue;
      if (t.length % cols) break;
      const w = t.length / cols;
      for (let c = 0; c < cols; c++) parts[c].unshift(t.slice(c * w, c * w + w).join(' '));
    }
    return parts.map(p => p.join(' '));
  };
  // a column is "C x y z" or "6 x y z" (atomic number, then three decimals; all columns of a row alike); a row may
  // start with the atom number of the left column only ("1 C x y z C x y z")
  let allowZ = true, redo = -1;
  // the rows "n Z x y z n Z x y z" whose columns all have the same number, going on from 1: structures side by side, each
  // numbered from 1 ("7 1 x y z 7 1 x y z" alone is a Gaussian row of atomic number 7 and atomic type 1). A page break may lie between
  const sameNumber = t => t.length >= 10 && t.length % 5 === 0 && t.every((x, c) => c % 5 === 0 ? /^\d{1,5}$/.test(x) && x === t[0] : c % 5 === 1 ? /^\d{1,3}$/.test(x) && +x >= 1 && +x <= 118 : hasDot(x)) ? +t[0] : 0;
  const fromOne = new Set();
  for (let k = 0, n = 0, one = -1, text = 0; k < N; k++) {
    const m = sameNumber(tokens[k]);
    if (m === 1) { n = 1; one = k; text = 0; }
    else if (m && m === n + 1) { if (m === 2) fromOne.add(one); fromOne.add(k); n = m; text = 0; }
    else if (m || (tokens[k].length && ++text > 6)) n = 0;
  }
  const groupsOf = i => {
    let t = tokens[i];
    // every column with its atom number ("1 O x y z 46 C x y z"): the numbers give the order of the atoms. The element may
    // be an atomic number, as in a Gaussian table with the atomic type left out ("1 6 x y z 25 8 x y z"), when all three
    // coordinates have a point and the numbers of the table run 1 to n (else the rows are read again without this:
    // "6 1 x y z 8 1 x y z" is a Gaussian row of atomic number and atomic type)
    if (t.length % 5 === 0 && t.length >= 5) {
      const g = [];
      for (let k = 0; k < t.length; k += 5) {
        const xyz = t.slice(k + 2, k + 5), z = allowZ && /^\d{1,3}$/.test(t[k + 1]) && xyz.every(hasDot) ? +t[k + 1] : 0;
        const el = /^\d{1,5}$/.test(t[k]) && (z >= 1 && z <= 118 ? { z, sym: SYMBOLS[z] } : !isNum(t[k + 1]) && elementOf(t[k + 1]));
        if (!el || el.dummy || !xyz.every(isNum) || !xyz.some(hasDot)) { g.length = 0; break; }
        g.push(Object.assign(atom(el, xyz), { index: +t[k] }));
        if (z) g.zForm = true;
      }
      // (hydrogen only and a number twice, "6 1 x y z 9 1 x y z 6 1 x y z": atomic number and atomic type 1)
      if (g.zForm && g.every(a => a.el.z === 1) && new Set(g.map(a => a.index)).size < g.length && !fromOne.has(i)) g.length = 0;
      if (g.length) { g.bySymbol = true; g.indexed = true; return g; }
    }
    // Gaussian rows run on in one line ("6 0 x y z 16 0 x y z", atomic number and atomic type), after a heading
    // ("Standard orientation 1 0 x y z ..."): read in the order of the text
    {
      let s = 0; while (s < t.length && /^[A-Za-z][A-Za-z:]*$/.test(t[s])) s++;
      const u = t.slice(s);
      if ((u.length >= 10 || (u.length === 5 && /orientation:?$/i.test(t.slice(0, s).join(' ')))) && u.length % 5 === 0) {
        const g = [];
        for (let k = 0; k < u.length; k += 5) {
          const z = +u[k], xyz = u.slice(k + 2, k + 5);
          if (!/^\d{1,3}$/.test(u[k]) || z < 1 || z > 118 || !/^-?[01]$/.test(u[k + 1]) || !xyz.every(hasDot)) { g.length = 0; break; }
          g.push(atom({ z, sym: SYMBOLS[z] }, xyz));
        }
        if (g.length) { g.byNumber = true; g.gaussian = true; g.headed = s > 0; return g; }
      }
    }
    if (t.length % 4 === 1 && /^\d{1,4}$/.test(t[0]) && !isNum(t[1]) && elementOf(t[1])) t = t.slice(1);
    if (t.length < 4 || t.length % 4 || !t.some(hasDot)) return null;
    const g = [];
    for (let k = 0; k < t.length; k += 4) {
      const xyz = t.slice(k + 1, k + 4);
      if (/^\d{1,3}$/.test(t[k]) && +t[k] >= 1 && +t[k] <= 118 && xyz.every(hasDot)) { g.push(atom({ z: +t[k], sym: SYMBOLS[+t[k]] }, xyz, { zOnly: true })); g.byNumber = true; continue; }
      const el = !isNum(t[k]) && elementOf(t[k]);
      if (!el || !xyz.every(isNum)) return null; // an atom at 0 0 0 may have integer coordinates
      g.push(atom(el, xyz)); g.bySymbol = true;
    }
    // symbols and atomic numbers in one row: the numbers are other columns of the table (a symbol-led row with four
    // more numbers is read by readAtom, which reports them)
    return g.byNumber && g.bySymbol ? null : g;
  };
  for (let i = 0; i < N; i++) {
    if (i !== redo) allowZ = true;
    redo = -1;
    if (rec[i] || !tokens[i].length) continue;
    const first = groupsOf(i); if (!first || (first.length < 2 && !first.gaussian)) continue;
    // atoms run on in one line ("C x y z C x y z ..." for a whole page), or a line after such a line (page lines between
    // them), are read in the order of the text, not as columns of a table
    const runOnBefore = () => {
      for (let k = i - 1; k >= 0 && k >= i - 4; k--) {
        if (rec[k]?.runOn) return true;
        if (tokens[k].length && !(tokens[k].length <= 3 && rePageJunk.test(cleaned[k].text)) && !rePageTail.test(cleaned[k].text)) return false;
      }
      return false;
    };
    // ten or more atoms on a line do not fit a page as columns; a table of six to nine columns never has more atoms in
    // the next row (rows get shorter when the right columns end first), and is split when asked
    const nextWidth = () => {
      for (let k = i + 1; k < N && k <= i + 4; k++) {
        if (!tokens[k].length || (tokens[k].length <= 3 && rePageJunk.test(cleaned[k].text)) || rePageTail.test(cleaned[k].text)) continue;
        return groupsOf(k)?.length || 0;
      }
      return 0;
    };
    // (a run of hydrogen only whose numbers do not go up one by one: atomic number and atomic type 1 too)
    if (allowZ && first.zForm && first.length >= 6 && first.every(a => a.el.z === 1) && first.some((a, k) => k && a.index !== first[k - 1].index + 1)) { allowZ = false; redo = i; i--; continue; }
    if (first.gaussian || options.columns !== 'split' && (first.length >= 10 || (first.length >= 6 && nextWidth() > first.length) || runOnBefore())) {
      rec[i] = { cls: 'columnRow', atoms: first, runOn: true, ...(first.headed ? { headed: true } : {}) };
      noteFixes(i, cleaned[i].fixes);
      fixes.push({ line: i + 1, kind: 'runOn', text: `${first.length}` });
      continue;
    }
    const rows = [i], gaps = []; let j = i + 1, pend = [], width = first.length;
    while (j < N) {
      if (rec[j]?.cell) { j++; continue; }
      if (rec[j]) break;
      // page breaks, and a "(continued)" heading with the column headings again
      const tx = cleaned[j].text;
      if (!tokens[j].length || (tokens[j].length <= 3 && rePageJunk.test(tx)) || rePageTail.test(tx) || (first.indexed && (reDownloaded.test(tx) || reDownloadedHost.test(tx))) || reContinued.test(tx) || reXYZHeads.test(tx)) { pend.push(j); j++; continue; }
      // the right columns may run out first: rows get shorter, never longer
      const g = groupsOf(j); if (!g || g.length > width) break;
      // repeated column headings only with a page number or a "(continued)" heading (another table may start there)
      const isBreak = k => (tokens[k].length <= 3 && rePageJunk.test(cleaned[k].text)) || rePageTail.test(cleaned[k].text) || (first.indexed && (reDownloaded.test(cleaned[k].text) || reDownloadedHost.test(cleaned[k].text))) || reContinued.test(cleaned[k].text);
      if (pend.some(k => tokens[k].length && reXYZHeads.test(cleaned[k].text)) && !pend.some(isBreak)) break;
      rows.push(j); gaps.push(...pend.filter(k => tokens[k].length)); pend = []; j++; width = g.length;
    }
    // rows of numbers only ("6 x y z 1 x y z") are taken as atoms only in a table of three rows or more
    if (first.byNumber && rows.length < 3) continue;
    const cols = first.length, grid = rows.map(groupsOf), atoms = []; let tail = null;
    // rows with fewer atoms than the first continue the columns that have not ended: the left ones, or the right ones
    // when the left columns end first. Each run of such rows goes to the columns its atoms have more bonds to
    // (the left columns when the count is the same).
    const placed = Array.from({ length: cols }, () => []);
    // atom numbers 1 to n, each once, in every column: one list in the order of the numbers (the columns of a page are
    // its parts, "1–45 | 46–90", then the next page, "91–138 | 139–186"), unless a structure per column is asked for
    const numbered = grid.flat().sort((a, b) => a.index - b.index), inOrder = grid.every(g => g.indexed) && numbered.every((a, k) => a.index === k + 1);
    // (or every column numbered from 1: a structure per column)
    const eachFromOne = cols > 1 && grid.every((g, r) => g.indexed && g.every(a => a.index === r + 1));
    if (allowZ && grid.some(g => g.zForm) && !inOrder && !eachFromOne) { allowZ = false; redo = i; i--; continue; }
    if (options.columns !== 'split' && inOrder) placed[0].push(...numbered);
    else if (grid.every(g => g.length === cols)) grid.forEach(g => g.forEach((a, c) => placed[c].push(a)));
    else {
      const pos = new Map(grid.flat().map(a => [a, coordsOf(a)]));
      const dist = (a, b) => { const p = pos.get(a), q = pos.get(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
      const left = grid.map(g => g[0]), sample = left.slice(0, 200);
      // the unit: as given (option, or a line just above the table), else bohr when the nearest neighbors in the left
      // column are mostly farther apart than 1.4 times the sum of their covalent radii (about 1.0 in angstrom, 1.9 in bohr)
      let unit = options.unit === 'angstrom' || options.unit === 'bohr' ? options.unit : null;
      for (let k = i - 1; k >= 0 && k >= i - 5 && !unit; k--) if (tokens[k].length) { const u = unitOf(cleaned[k].text); if (u === 'angstrom' || u === 'bohr') unit = u; }
      const near = sample.map(a => Math.min(...left.filter(b => b !== a).map(b => dist(a, b) / (covalentRadius(a.el.z) + covalentRadius(b.el.z))))).sort((x, y) => x - y);
      const scale = unit ? (unit === 'bohr' ? BOHR : 1) : near.length > 1 && near[Math.floor(near.length / 2)] > 1.4 ? BOHR : 1;
      const bonded = (a, b) => { const r = covalentRadius(a.el.z) + covalentRadius(b.el.z), d = dist(a, b) * scale; return d > 0.5 * r && d < 1.2 * r; };
      // only atoms with a bond to spare count (the O of a whole water does not take another atom)
      const MAXV = { 1: 1, 6: 4, 7: 3, 8: 2, 9: 1, 17: 1, 35: 1, 53: 1 };
      for (let r = 0; r < grid.length;) {
        const w = grid[r].length; let e = r; while (e < grid.length && grid[e].length === w) e++;
        const run = grid.slice(r, e), have = new Map();
        const spare = (b, c) => {
          if (MAXV[b.el.z] === undefined) return true;
          if (!have.has(b)) have.set(b, placed[c].filter(x => x !== b && bonded(b, x)).length);
          return have.get(b) < MAXV[b.el.z];
        };
        // (not a column whose atoms they would lie on; in bohr only when the text says so, as a guess from the distances may be wrong)
        const onTop = (a, b) => dist(a, b) * (unit === 'bohr' ? BOHR : 1) < 0.7 * (covalentRadius(a.el.z) + covalentRadius(b.el.z));
        let shift = 0, most = -1, fewest = Infinity, even = false;
        for (let o = 0; o <= cols - w; o++) {
          let n = 0, over = 0;
          if (w < cols) for (const g of run) g.forEach((a, c) => { n += placed[o + c].filter(b => bonded(a, b) && spare(b, o + c)).length; over += placed[o + c].filter(b => onTop(a, b)).length; });
          even = over === fewest && !n && !most ? true : over < fewest || (over === fewest && n > most) ? false : even;
          if (over < fewest || (over === fewest && n > most)) { fewest = over; most = n; shift = o; }
        }
        // (a column in the middle may end first, "left | right" under "left | middle | right": in a table of three to six columns,
        // columns that are not next to each other are taken when fewer atoms lie on another there, or more have a bond)
        let pick = Array.from({ length: w }, (_, c) => shift + c);
        if (w < cols && w > 1 && cols <= 6) {
          const score = to => { let on = 0, n = 0; for (const g of run) g.forEach((a, c) => { on += placed[to[c]].filter(b => onTop(a, b)).length; if (placed[to[c]].some(b => bonded(a, b) && spare(b, to[c]))) n++; }); return [on, n]; };
          let [on, n] = score(pick);
          const choose = (from, to) => {
            if (to.length < w) { for (let c = from; c <= cols - w + to.length; c++) choose(c + 1, [...to, c]); return; }
            if (to[w - 1] - to[0] === w - 1) return;
            const [o, m] = score(to); if (o < on || (o === on && m > n)) { on = o; n = m; pick = to; even = false; }
          };
          choose(0, []);
        }
        // (rows bonded to no column that lie on none, as of a solvent molecule: put in the left one, and reported)
        if (even && w < cols) tail ??= { from: rows[r] + 1, to: rows[e - 1] + 1 };
        for (const g of run) g.forEach((a, c) => placed[pick[c]].push(a));
        r = e;
      }
    }
    for (let c = 0; c < cols; c++) for (const a of placed[c]) atoms.push(Object.assign(a, { part: c }));
    // whether the columns are separate molecules is decided with the structure (section 5), once the unit is known
    const sides = cols === 2 ? captionSides(ctx, i) : null, names = cellNames.get(i) || sides || columnNames(i, cols), notice = { kind: 'sideBySide', from: i + 1, to: rows[rows.length - 1] + 1, cols, atoms: atoms.length, separate: false };
    const table = { names, named: names.every(Boolean) && new Set(names).size === cols, sure: !!sides, tail, notice };
    for (const a of atoms) a.table = table;
    rec[i] = { cls: 'columnRow', atoms };
    for (const k of rows) noteFixes(k, cleaned[k].fixes);
    for (const k of rows.slice(1)) rec[k] = { cls: 'cont' };
    for (const k of gaps) { rec[k] = { cls: 'cont' }; fixes.push({ line: k + 1, kind: 'skippedInside', text: rawLines[k].trim() }); }
    const last = rows[rows.length - 1] + 1;
    fixes.push({ line: i + 1, kind: 'sideBySide', text: `${i + 1}–${last}` });
    notices.push(notice);
    i = rows[rows.length - 1];
  }
}

// After stage 1b of parseLines: long runs of single numbers that were not put together.
function markNumberRuns(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // a matrix of distances printed as a triangle ("1 U 0.000000 ⏎ 2 U 2.54 0.000000 ⏎ 3 C 2.35 2.26 0.000000 ..."), whose rows with
  // three values are not coordinates: from the row with one value, while the number of the rows goes up, also over the
  // number of the columns and the next part of the matrix
  const cellsOf = k => { const t = tokens[k]; return t.length >= 3 && /^\d{1,4}$/.test(t[0]) && !isNum(t[1]) && elementOf(t[1]) && t.slice(2).every(x => isNum(x) && hasDot(x)) ? t.length - 2 : 0; };
  const isZero = x => /^0?\.0{3,}$/.test(x);
  for (let i = 0; i + 1 < N; i++) {
    if (rec[i] || cellsOf(i) !== 1 || !isZero(tokens[i][2]) || cellsOf(i + 1) !== 2 || !isZero(tokens[i + 1][3]) || +tokens[i + 1][0] !== +tokens[i][0] + 1) continue;
    let j = i, last = +tokens[i][0] - 1;
    while (j < N && !rec[j] && cellsOf(j) && +tokens[j][0] === last + 1) { last++; rec[j] = { cls: 'text', kind: 'other', matrix: true }; j++; }
    i = j - 1;
  }
  // long runs of single numbers that were not put together
  for (let i = 0; i < N; i++) {
    if (rec[i] || !(single(i) && hasDot(tokens[i][0]))) continue;
    let j = i; while (j < N && !rec[j] && single(j) && hasDot(tokens[j][0])) j++;
    if (j - i >= 6) { notices.push({ kind: 'columnSuspect', from: i + 1, to: j }); for (let k = i; k < j; k++) rec[k] = { cls: 'text', suspect: 'column' }; }
    i = j;
  }
}

// Stage 2 of parseLines: atom lines, and lines split in two put back together.
function readAtomLines(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
  // 2. atom lines, with lines that were split in two put back together
  // the number of decimals of the coordinates around line i, when the atom lines there (three or more within ten lines,
  // other than i and i + 1) all have the same number in every coordinate; null otherwise
  const decimals = x => { const m = /\.(\d*)$/.exec(x); return m ? m[1].length : null; };
  const placesAround = i => {
    let d = null, n = 0;
    for (let k = Math.max(0, i - 10); k <= Math.min(N - 1, i + 11); k++) {
      // rows above are already read (a row whose number was put back from the next line is left out)
      if (k === i || k === i + 1 || !tokens[k].length || (rec[k] && !(rec[k].cls === 'atom' && rec[k + 1]?.cls !== 'cont'))) continue;
      const a = readAtom(tokens[k]); if (!a || a.zmatrix) continue;
      const nums = tokens[k].filter(hasDot).map(decimals);
      for (const x of nums) { if (x === null || (d !== null && x !== d)) return null; d = x; }
      n++;
    }
    return n >= 3 ? d : null;
  };
  // a number broken by a line break in a row that is short of coordinates ("C 0.0000 0.00 ⏎ 00 0.7650"): the digits
  // that start the next line are put back when the number has fewer decimals than all coordinates around it and the
  // digits make up the difference. A whole row is not changed ("C 0.0000 0.0000 0.765 ⏎ 2" may end with a page
  // number); a whole row ending in a decimal point ("0.") before a line of digits is listed as unreadable
  const brokenNumber = (i, t, complete) => {
    const j = i + 1, last = t[t.length - 1];
    if (j >= N || rec[j] || tokens[j].length < 1 || !/^\d{1,8}$/.test(tokens[j][0]) || !hasDot(last)) return null;
    const k = decimals(last); if (k === null) return null;
    const d = placesAround(i);
    // digits alone on their line must be followed by another atom row, and must not be the number of the atoms that
    // follow (the count line of the next XYZ block)
    const atomRow = k => k < N && !rec[k] && tokens[k].length && readAtom(tokens[k]) && !readAtom(tokens[k]).zmatrix;
    const rowsFrom = k => { let n = 0; while (atomRow(k + n)) n++; return n; };
    const lone = tokens[j].length === 1, count = parseInt(tokens[j][0], 10);
    const countLine = lone && (!atomRow(j + 1) || rowsFrom(j + 1) === count || rowsFrom(j + 2) === count);
    if (!complete && d !== null && k < d && tokens[j][0].length === d - k && !countLine) return t.slice(0, -1).concat(last + tokens[j][0], tokens[j].slice(1));
    // ("0." among numbers with decimals, the line after the digits another atom row)
    const others = t.filter(hasDot).slice(0, -1).map(decimals);
    return k === 0 && tokens[j].length === 1 && others.length && others.every(x => x > 0) && j + 1 < N && readAtom(tokens[j + 1]) ? 'unsure' : null;
  };
  for (let i = 0; i < N; i++) {
    if (rec[i]) continue;
    const t = tokens[i];
    if (!t.length) { rec[i] = { cls: 'blank' }; continue; }
    let a = readAtom(t);
    {
      const fixed = (a && !a.zmatrix) || (!a && t.length >= 2 && elementOf(t[0]) && !isNum(t[0]) && t.slice(1).every(isNum)) ? brokenNumber(i, t, !!a) : null;
      if (fixed === 'unsure') { rec[i] = { cls: 'text', suspect: 'splitNumber', bad: true }; continue; }
      const b = fixed && readAtom(fixed);
      if (b && !b.zmatrix && !b.extraColumns && !b.zOnly) {
        rec[i] = { cls: 'atom', ...b }; rec[i + 1] = { cls: 'cont' }; noteFixes(i, cleaned[i].fixes);
        fixes.push({ line: i + 1, kind: 'numberJoined', text: rawLines[i].trim() + ' ⏎ ' + rawLines[i + 1].trim() });
        continue;
      }
    }
    if (a && !a.zmatrix) { rec[i] = { cls: 'atom', ...a }; noteFixes(i, cleaned[i].fixes); continue; }
    if (a && a.zmatrix) { rec[i] = { cls: 'text', suspect: 'zmatrix' }; continue; }
    // a comment after the coordinates ("H 0.9 0.0 -0.5 ! comment", also # and //)
    const cut = t.findIndex((x, k) => k >= 4 && /^(?:!|#|\/\/)/.test(x));
    if (cut > 0) {
      a = readAtom(t.slice(0, cut));
      if (a && !a.zmatrix) { rec[i] = { cls: 'atom', ...a }; noteFixes(i, cleaned[i].fixes); fixes.push({ line: i + 1, kind: 'comment', text: rawLines[i].trim() }); continue; }
      a = null;
    }
    // a prefix of an atom line (element or numbers) followed by lines with the rest of the numbers
    const e0 = elementOf(t[0]), e1 = t.length > 1 && isIndex(t[0]) ? elementOf(t[1]) : null;
    // a lower-case letter alone on its line is a footnote mark of a table ("d ⏎ 2.4148 2.3179 0.097"), not an atom
    const lead = e0 && !isNum(t[0]) && !(t.length === 1 && /^[a-z]$/.test(t[0])) ? 1 : e1 && !isNum(t[1]) ? 2 : 0;
    // an atomic number alone on its line, right before the line with its element ("6 ⏎ C 2.513224 ⏎ -0.821145 1.259864",
    // a PDFium copy of a "6 C x y z" table): taken as the first column when such lines repeat; a whole atom row after it
    // must not be followed by another atom row (the count line, an atom-like title and the atoms of an XYZ block,
    // "1 ⏎ H 0.0 0.0 0.0 ⏎ H 0.0 0.0 1.0", stay apart)
    const zAt = k => k >= 0 && k < N && tokens[k].length === 1 && /^\d{1,3}$/.test(tokens[k][0]) && k + 1 < N && tokens[k + 1].length >= 1 &&
      !isNum(tokens[k + 1][0]) && elementOf(tokens[k + 1][0])?.z === parseInt(tokens[k][0], 10) &&
      !(readAtom(tokens[k + 1]) && k + 2 < N && readAtom(tokens[k + 2]));
    const loneZ = zAt(i) && [...Array(8).keys()].filter(d => zAt(i + 2 + d) || zAt(i - 2 - d)).length >= 2;
    const prefix = loneZ || (lead ? t.slice(lead).every(x => isNum(x) || x === '-' || x === '+') : t.length >= 2 && t.every(x => isNum(x) || x === '-' || x === '+') && isInt(t[0]));
    if (prefix) {
      let joined = t.slice(), used = [], signs = 0, page = -1;
      for (let j = i + 1; j < N && used.length - signs < (loneZ ? 4 : 3); j++) {
        if (rec[j]) { if (rec[j].cls === 'cont' && !tokens[j].length) continue; break; }
        const u = tokens[j];
        // (the page number inside the row, once, before the values that are missing: "C -0.177 ⏎ S6 ⏎ 3.262 8.229")
        if (lead && page < 0 && !loneZ && t.length > lead && !used.length && u.length === 1 && /^S\d{1,4}$/.test(u[0])) { page = j; continue; }
        if (page >= 0 && u.length && !used.length && joined.length - lead + u.length !== 3) break;
        if (!u.length) { if (loneZ && !used.length) break; continue; }
        if (loneZ && !used.length ? !(elementOf(u[0]) && !isNum(u[0]) && u.slice(1).every(x => isNum(x) || x === '-' || x === '+') && u.length <= 4)
          // a sign alone on its line goes to the number on the next line ("N -1.637563 ⏎ -3.391888 ⏎ - ⏎ 0.071540")
          : !(u.every(isNum) || (u.length === 1 && (u[0] === '-' || u[0] === '+') && joined[joined.length - 1] !== '-' && joined[joined.length - 1] !== '+')) || u.length > 3) break;
        const last = joined[joined.length - 1];
        joined = last === '-' || last === '+' ? joined.slice(0, -1).concat(last + u[0], u.slice(1)) : joined.concat(u);
        used.push(j); if (u.length === 1 && (u[0] === '-' || u[0] === '+')) signs++;
        a = readAtom(joined);
        // coordinates split over lines are given to three decimals or more (at least two of them; a zero may be "0"):
        // a label of a figure or a table with values such as "O ⏎ 10.7 ⏎ 28.2 ⏎ 36.5" is not an atom
        if (a && !a.zmatrix && !a.extraColumns && !a.zOnly && a.coords.filter(x => /\.\d{3,}/.test(x)).length >= 2) break;
        a = null;
      }
      if (a) {
        rec[i] = { cls: 'atom', ...a }; noteFixes(i, cleaned[i].fixes);
        for (const j of used) { rec[j] = { cls: 'cont' }; noteFixes(j, cleaned[j].fixes); }
        fixes.push({ line: i + 1, kind: 'joined', text: [i, ...used].map(k => rawLines[k].trim()).join(' ⏎ ') });
        continue;
      }
    }
    rec[i] = { cls: 'text' };
  }
}

// After stage 2 of parseLines: a lone atom line between rows of the same shape that are not atoms is a row of a
// table of values ("A -0.06 -0.06 -0.31 -0.24 ⏎ I 0.5 0.5 0.19 -0.72 ⏎ ∆E 0.89 0.89 0.75 -0.86")
function dropTableRows(ctx) {
  const { N, tokens, rec } = ctx;
  const isAtom = k => k >= 0 && k < N && rec[k] && ['atom', 'cont', 'columnRow'].includes(rec[k].cls);
  // the other rows are labelled with no element ("A", "χ"; not "Na+", "13C" or "H", which may be atoms that could not be read)
  const elementLike = x => { const m = /^\d*([A-Za-z]{1,2})/.exec(x); return !!m && (!!elementOf(m[1]) || !!elementOf(m[1][0])); };
  const shape = k => k >= 0 && k < N && tokens[k].length >= 4 && !isNum(tokens[k][0]) && !elementLike(tokens[k][0]) && tokens[k].slice(1).every(isNum) ? tokens[k].length : 0;
  // (a table of charges with two decimals whose other labels begin with a symbol: "Co(e) 0.40 0.56 0.56 ⏎ As -0.13 -0.16 -0.15",
  // "OTHF -0.57 -0.58 -0.57 ⏎ Cl -0.44 -0.43 -0.44")
  const twoPlaces = k => tokens[k].length >= 4 && tokens[k].slice(1).every(x => /^[+-]?\d\.\d{2}$/.test(x)), charges = k => k >= 0 && k < N && twoPlaces(k) && /^(?:[A-Z][a-z]?\([a-z]\)|[A-Za-z]{4,})$/.test(tokens[k][0]) ? tokens[k].length : 0;
  const drop = [];
  for (let i = 0; i < N; i++) {
    if (rec[i]?.cls !== 'atom' || isAtom(i - 1) || isAtom(i + 1)) continue;
    // (the rest of a reference, "Phys. Rev. ⏎ B, 1988, 37, 785.")
    if (/^\s*[A-Z],\s*(?:18|19|20)\d\d,\s*\d+,\s*\d+/.test(ctx.rawLines[i])) { drop.push(i); continue; }
    const n = tokens[i].length;
    if ([i - 1, i + 1].some(k => !isAtom(k) && (shape(k) === n || (twoPlaces(i) && charges(k) === n)))) drop.push(i);
  }
  for (const i of drop) rec[i] = { cls: 'text' };
  // rows of three values that are no coordinates, whose labels look like elements
  for (let i = 0; i < N; i++) {
    if (rec[i]?.cls !== 'atom') continue;
    let j = i; while (j + 1 < N && rec[j + 1]?.cls === 'atom') j++;
    for (const k of labelRows(ctx, i, j)) rec[k] = { cls: 'text', suspect: 'valueTable' };
    i = j;
  }
}

// The rows from i to j (all read as atoms) that are not: "C-C" and "N-N" among the bonds of a table of distances ("C-N", "C=O"),
// the excited states S1, S2, T1 ... (sulfur or tritium by their label; a wavelength in nm among the values, or two closer than any
// atoms), the compounds I and V beside II, III, IV, and the
// vectors a, b, c of a lattice or the rows X, Y, Z of a matrix
const reBondLabel = /^([A-Z][a-z]?)\d{0,3}[-−–—=≡·…]{1,3}([A-Z][a-z]?)\d{0,3}$/;
function labelRows({ N, tokens, rec }, i, j) {
  const first = k => (k >= 0 && k < N && tokens[k].length >= 3 && tokens[k].slice(1).every(isNum) ? tokens[k][0] : ''), all = Array.from({ length: j - i + 1 }, (_, n) => i + n);
  const around = [...all, i - 1, j + 1], bond = x => { const m = reBondLabel.exec(x); return !!m && !!Z_OF[m[1]] && !!Z_OF[m[2]] && m[1] !== m[2]; };
  const same = k => { const m = reBondLabel.exec(first(k)); return !!m && m[1] === m[2]; };
  if (all.some(same) && around.some(k => bond(first(k)))) return all.filter(same);
  const states = all.map(k => /^([ST])_?(\d{1,2})$/.exec(first(k)));
  if (all.length >= 2 && states.every((m, n) => m && (!n || +m[2] === +states[n - 1][2] + 1 || (m[1] !== states[n - 1][1] && +m[2] <= 1)))) {
    // (not under the number of these rows and a comment line, an XYZ block, nor when each is bonded to the next: S-S, or T-T of T2)
    const p = all.map(k => coordsOf(rec[k])), apart = p.slice(1).map((v, n) => Math.hypot(...v.map((x, c) => x - p[n][c]))), t2 = all.length === 2 && states.every(m => m[1] === 'T');
    const counted = i >= 2 && tokens[i - 2].length === 1 && tokens[i - 2][0] === String(all.length), bonded = apart.every(d => (t2 ? d >= 0.7 && d <= 0.8 : d >= 1.8 && d <= 2.4));
    if (!counted && !bonded && (p.some(v => v.some(x => Math.abs(x) >= 100)) || apart.some(d => d < 0.9))) return all;
  }
  const roman = k => /^(?:II|III|IV|VI|VII|VIII|IX)$/.test(first(k));
  if (all.length === 1 && /^[IV]$/.test(first(i)) && (roman(i - 1) || roman(i + 1))) return all;
  for (const w of ['abc', 'ABC', 'xyz', 'XYZ']) {
    const at = [i - 2, i - 1, i].find(k => [0, 1, 2].every(n => first(k + n) === w[n] && tokens[k + n].length === 4));
    if (at !== undefined && j <= at + 2) return all;
  }
  return [];
}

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
function classifyText(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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
function dropCrystalRows(ctx) {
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
function markPageHeads(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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
function markRouteUnits(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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
function isDoubleSpaced(ctx) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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

// Whether atoms of two sets of rows lie on top of each other (closer than 0.6 times a bond, in angstrom and in Bohr)
function overlaps(above, below) {
  const p = above.map(a => coordsOf(a)), q = below.map(a => coordsOf(a));
  return q.some((v, i) => p.some((u, j) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 0.6 * (covalentRadius(above[j].el.z) + covalentRadius(below[i].el.z))));
}

// Stage 4 of parseLines: runs of atom lines.
function atomRuns(ctx, doubleSpaced) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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
function onlyAngstrom(rows) {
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
function buildStructures(ctx, runs) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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
function listLeftovers(ctx, doubleSpaced) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, unread, ignored, notices, noteFixes, single, isInt } = ctx;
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

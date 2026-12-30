// Single lines, numbers and atom rows: cleaning of a line, elements and atomic numbers, one row read as an atom. Used by all
// other parts of the reading.
import { Z_OF, SYMBOLS } from './elements.js?v=20261230-4';

const DUMMY = new Set(['X', 'Xx', 'Bq', 'Tv', 'Q', 'Du', 'Lp', 'Gh']);
export const MINUS_CLASS = '−–—‐‑‒﹣˗➖';
const reMinus = new RegExp(`(^|[\\s,;(|])[${MINUS_CLASS}]\\s*(?=\\.?\\d)`, 'g');
// (written so that a number is taken in one way only: "\d+\.?\d*" tries every division of a long run of digits)
const reNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export const isNum = t => reNumber.test(t);
const isInt = t => /^[+-]?\d+$/.test(t);
export const hasDot = t => isNum(t) && /[.eE]/.test(t);
export const isIndex = t => /^\(?\d+[.):]?$/.test(t);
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
  let tail = '', cutRow; // (cutRow: the row before its last coordinate was joined with the number after it; see keepAtomicNumbers)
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
    if (m && m[3].length === m[5].length && m[7].length < m[3].length && m[7].length + m[8].length === m[3].length) { fixes.add('numberJoined'); cutRow = s.trim(); s = `${m[1]}${m[2]} ${m[4]} ${m[6]}${m[8]}`; }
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
  return { text: s.trim(), fixes, tail, ...(unjoined ? { unjoined } : {}), ...(cutRow ? { cutRow } : {}) };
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
export function keepAtomicNumbers(cleaned) {
  const zRow = c => {
    const t = c && !c.unjoined ? c.text.split(/\s+/) : [];
    const e = t.length === 6 && /^\d{1,4}$/.test(t[0]) ? elementOf(t[1]) : null;
    return !!(e && e.z && /^\d{1,3}$/.test(t[2]) && +t[2] === e.z && t.slice(3).every(x => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)));
  };
  cleaned.forEach((c, i) => {
    if (!c.unjoined || !(zRow(cleaned[i - 1]) || zRow(cleaned[i + 1]))) return;
    c.text = c.unjoined; c.fixes.delete('spacedDigits');
  });
  // the digits after the last coordinate are a column of the table ("C 1.2345 2.3456 3.45 14" with a trailing zero left out), not the rest of
  // it, when a row next to it has a whole number after three coordinates too
  const more = c => !!c && !c.cutRow && /^[A-Z][a-z]?(?:\s+[+-]?\d+\.\d+){3}\s+[+-]?\d+$/.test(c.text);
  let kept = true;
  while (kept) { kept = false; cleaned.forEach((c, i) => { if (c.cutRow && (more(cleaned[i - 1]) || more(cleaned[i + 1]))) { c.text = c.cutRow; c.fixes.delete('numberJoined'); delete c.cutRow; kept = true; } }); }
  for (const c of cleaned) { delete c.unjoined; delete c.cutRow; }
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
export const elementLike = token => {
  const m = /^\d{0,3}([A-Za-z]{1,2})(?:\d*[+-]|[+-]\d*)?$/.exec(token);
  return !!m && /^\d|[+-]/.test(token) && !!Z_OF[m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()];
};

export const atom = (el, coords, extra = {}) => ({ el, coords, ...extra });
export const byZ = (t, coords, extra = {}) => {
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
export const hartrees = c => c.filter(x => /^[+\-−]?\d{3,}\.\d{6,}$/.test(x)).length >= 2;
// a row with more values than x y z whose first three values have at most two decimals in different counts, one of
// them 100 or more, and decimals after them, or that have one decimal with two or more values after them, is a row of a table of other values ("O(5) 858.1 0.02 863.3 0.04" of
// wavenumbers and intensities, "C4 112.2 116.5 4.3 115.7 0.9" of NMR shifts), not coordinates ("C 6.5 1.0 2.0 0.3" and
// coordinates times 10^4 of a crystal structure, "H 4520.27 5114.03 7794.27 20", are read)
export const placesOf = x => (String(x).split('.')[1] || '').length;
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
export const basisShell = t => t.length === 4 && /^(?:SP|[SPDFGHI])$/.test(t[0]) && /^[1-9]\d?$/.test(t[1]) && /^\d\.\d\d$/.test(t[2]) && /^0\.0{12}$/.test(t[3]);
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
// a heading that says the table goes on ("Ethanol (continued)", "Table S2. Cont.")
// the line a publisher prints on every page of a downloaded PDF ("Downloaded from pubs.acs.org/... by <name> on
// 13 December 2026" or with its last digit cut off at the edge of the page, "Downloaded via <institution> on December 13, 2026 at 01:23:45 (UTC).", "Published on 1 May 2026.
// Downloaded by <name> on 5/13/2026 9:00:00 AM."): a page break, also where it appears only once in a copy
export const reDownloaded = /^(?:Published on\b.{0,80}?\.\s*)?Downloaded (?:from|via|by)\s.{0,400}?\son\s+\[?(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{1,2}\s+[A-Z][a-z]{2,8}\.?\s+\d{4}|\d{1,2}\s+[A-Z][a-z]{2,8}\.?\s+\d{3}$|[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s+\d{4})(?:\b|(?=S\d))/;
export const reEnergyWord = /hartree|\ba\.u\.|kcal|kj\b|\bev\b|cm-1|cm−1|scf done|\bSCF\s*(?:\([^)]*\)\s*)?[=:]|energy|energies|enthalp(?:y|ies)|gibbs|imaginary|frequenc|nimag|zpe|zpve|\bE\s*[(=:]|\b(?:HF|MP2|CCSD\(T\))\s*=|\bG\s*[(=:]|\bH\s*[(=:]|エネルギー|振動数/i;

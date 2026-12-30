// Repairs of the whole text, tried before the lines are read: columns copied as blocks, names between rows, lost minus signs.
import { SYMBOLS, BOHR, covalentRadius } from './elements.js?v=20261230-4';
import { elementOf, atom, MINUS_CLASS, isNum } from './tokens.js?v=20261230-4';
import { isBreakText, reFunctionalOrBasis, nameOf } from './titles.js?v=20261230-4';
import { bondedCount, joinsOn, overlaps, usualStep, goesOn, sidesOfPairs } from './pieces.js?v=20261230-4';
import { reDownloadedInside, reGluedMinus, reBeforeMinus, reZValue, reZ, reBreakStart, headLines, reOwnRow } from './runon.js?v=20261230-4';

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
export function undoubleLines(lines) {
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
// (with symbols: rows of a symbol, x, y, z. Only for the places where the usual reading found fewer atoms, see parseRepaired:
// wanted tells them by the first line of the rows)
export function rebuildAtomicNumberRows(lines, symbols = false, wanted = null) {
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
export function restoreMinusSigns(lines) {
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

// The name of a structure that is one letter ("A", "B", "C"; also the symbol of an element) copied at the end of the last row
// above it, or after the page number ("H 0.701740 1.931935 4.121627 C ⏎ Rh ...", "S43 D ⏎ Rh ..."): put on a line of its own.
// Such a letter has no coordinates after it, as the next line starts with the symbol of an atom.
// The first row of a structure joined to the end of its name ("1 R1 + ClC -0.756227 1.505331 -0.705687" for "1 R1 + Cl" and a
// row of C), when the three rows after it are plain rows with as many decimals: the row on a line of its own.
const reNameRow = new RegExp(`^\\s*(\\S.*?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{3,}){3})\\s*$`), rePlainRow = new RegExp(`^\\s*([A-Z][a-z]?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{3,}){3})\\s*$`);
// The name, the first row, the energy, the zero-point energy and frequencies in one line ("TS1 C -1.304882000 0.389562000 0.411367000
// -409.626350 0.100581 -210.89 41.51 69.12"), over rows with frequencies beside them.
const reNameEnergyRow = new RegExp(`^\\s*(\\S+(?: \\S+)?)\\s+([A-Z][a-z]?)((?:\\s+[+\\-${MINUS_CLASS}]?\\d{1,2}\\.\\d{5,}){3})\\s+[-${MINUS_CLASS}]\\d+\\.\\d{4,}\\s+\\d\\.\\d{4,}((?:\\s+[+\\-${MINUS_CLASS}]?\\d+\\.\\d{1,2})*)\\s*$`);
export function splitNameRows(sign) {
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
export function splitLetterNames(sign) {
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
export function rebuildColumnBlocks(sign) {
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
export function symbolsAboveRows(sign) {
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
export function joinSideRows(sign) {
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
export function joinNumberedColumns(sign) {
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
export function joinNamedColumns(sign) {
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
export function convertPoscar(sign) {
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
    const scale = nums(at[p] || ''); if (!scale || !(scale.length === 1 && scale[0] || scale.length === 3 && scale.every(v => v > 0))) continue;
    const det = cell[0][0] * (cell[1][1] * cell[2][2] - cell[1][2] * cell[2][1]) - cell[0][1] * (cell[1][0] * cell[2][2] - cell[1][2] * cell[2][0]) + cell[0][2] * (cell[1][0] * cell[2][1] - cell[1][1] * cell[2][0]);
    if (!det) continue;
    const factor = scale[0] > 0 ? scale[0] : Math.cbrt(-scale[0] / Math.abs(det));
    const f = scale.length === 3 ? scale : [factor, factor, factor];
    const list = els.flatMap((e, k) => Array(+counts[k]).fill(e)), rows = [];
    let k = i + 1;
    for (; k < out.length && rows.length < list.length; k++) {
      const t = out[k].trim().split(/\s+/);
      if (!out[k].trim() || rePageAlone.test(out[k].trim())) continue;
      if (t.length < 3 || !t.slice(0, 3).every(isNum) || !(t.length === 3 || (t.length === 6 && t.slice(3).every(x => /^[TF]$/i.test(x))))) break;
      const v = t.slice(0, 3).map(x => +x.replace(/[−–]/, '-'));
      rows.push([k, /^d/i.test(mode[1]) ? [0, 1, 2].map(c => f[c] * (v[0] * cell[0][c] + v[1] * cell[1][c] + v[2] * cell[2][c])) : v.map((x, c) => f[c] * x)]);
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
export function splitPairedTables(sign) {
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
    // (a third atom on one line: the rows of the two tables were written in turns, see sidesOfPairs)
    const inTurns = atoms.find((a, k) => k >= 2 && atoms[k - 2].line === a.line);
    put(stop ? '-----' : '', end);
    paired.push({ line: sign.origin[first], to: sign.origin[end], turnsAt: inTurns ? sign.origin[inTurns.line] : null });
    next = atoms[atoms.length - 1].last + 1; pos = end; i = j - 1;
  }
  if (!paired.length) return sign;
  upTo(words.length, sign.out.length);
  return { ...sign, out, origin, paired };
}

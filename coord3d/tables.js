// Rows and tables read into atoms, one function for each kind of table. Each takes the state (ctx) made in parse.js.
import { SYMBOLS, covalentRadius, BOHR, Z_OF } from './elements.js?v=20261230-4';
import { ATOMIC_WEIGHTS } from './atomic-weights.js?v=20261230-4';
import { isNum, MINUS_CLASS, elementOf, hasDot, basisShell, readAtom, reDownloaded, atom, isIndex } from './tokens.js?v=20261230-4';
import { reHeadWord, nameOf, resultAt, isValues, rePageJunk, reSeparator, isBreakText, rePageTail, reColumnHead, reDownloadedHost, reContinued, reXYZHeads, unitOf } from './titles.js?v=20261230-4';
import { coordsOf } from './pieces.js?v=20261230-4';

// The names of two structures side by side given in the caption above them ("Coordinates of 4b (left) and 4a (right) in the
// gas phase", which may go over several lines), or null. i: the line of the first atom.
const reSides = /(?<!\S)(\S+)\s*\(left\)\s*(?:,|;|and|&|,\s*and)\s*(\S+)\s*\(right\)/i;
export function captionSides(ctx, i) {
  const { tokens, cleaned, rec } = ctx, above = [];
  for (let k = i - 1; k >= 0 && above.length < 6; k--) {
    if (rec[k] && !['text', 'blank'].includes(rec[k].cls)) break;
    if (!tokens[k].length) continue;
    above.unshift(cleaned[k].text);
    const m = reSides.exec(above.join(' ')); if (m) return [m[1], m[2]];
  }
  return null;
}

// Section 1a of parseLines (see there). Changes tokens and cleaned in place; returns nothing.
const isSign = t => t === '-' || t === '+';
const isBare = t => isNum(t) && !/^[+-]/.test(t);
export function reflowWrappedRows(rawLines, cleaned, tokens, fixes) {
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

// Before stage 0 of parseLines: columns of a table that would be taken for others. The masses between the symbols and x y z
// ("O 15.9949 0.000 0.000 0.117", also after the number of the atom) are left out when every row of the table, two or more, has the mass of its element there
// (the standard atomic weight or an isotope, which differ by up to 3%). The number of the atom after the atomic number ("8 1 x y z ⏎ 1 2 x y z ⏎ 1 3 x y z")
// goes first, when it counts up by one and the first column does not: seen in rows with nothing but empty lines between them, two or
// more at different places (not the only atoms of two structures, "1 1 0 0 0" of H and "1 2 0 0 0" of He); the rows after a page break follow.
export function orderColumns(ctx) {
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
  // (a heading that puts one more column after x y z, "Element X Y Z Charge": left out before a column is taken for masses
  // or nuclear charges by its values)
  for (let i = 0; i < N; i++) {
    const head = /^(?:(no\.?|index|serial)\s+)?(?:element|atom|symbol)\s+x\s+y\s+z\s+(?:charge|q|id)$/i.exec(rawLines[i].trim());
    if (!head) continue;
    const c = head[1] ? 1 : 0;
    for (let k = i + 1; k < N; k++) {
      const t = tokens[k]; if (!t.length) continue;
      if (t.length !== c + 5 || (c && !/^\d+$/.test(t[0])) || isNum(t[c]) || !elementOf(t[c]) || !t.slice(c + 1).every(isNum)) break;
      set(k, t.slice(0, -1), 'extraColumns');
    }
  }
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
    // (rows of one table: over empty lines and page marks, not over a title, a charge or the heading of the columns)
    let b = a;
    while (b + 1 < rows.length && +tokens[rows[b + 1]][1] === +tokens[rows[b]][1] + 1) {
      let k = rows[b] + 1;
      for (; k < rows[b + 1] && (!tokens[k].length || isBreakText(rawLines[k])); k++);
      if (k < rows[b + 1]) break;
      b++;
    }
    // (the heading says which column is which: "No. Atomic number X Y Z")
    let h = rows[a] - 1; while (h >= 0 && !tokens[h].length) h--;
    if (h >= 0 && /^(?:no\.?|serial|index|center\s+number)\s+atomic\s+(?:number|no\.?)\s+x\s+y\s+z\b/i.test(rawLines[h].trim())) { a = b + 1; continue; }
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
export function joinCutDigits(ctx) {
  const { N, cleaned, tokens, fixes, rawLines } = ctx;
  const places = x => { const m = /^[+-]?\d*\.(\d+)$/.exec(x); return m ? m[1].length : 0; };
  for (let i = 0; i < N; i++) {
    const t = tokens[i], n = t.length;
    if (n < 5 || n > 7) continue;
    // (also a value cut at its point, "2. 4932" or "1 .7787": then the two pieces together are the third value with decimals)
    const cutAt = k => /^[+-]?\d+\.$/.test(t[k]) ? /^\d{3,10}$/.test(t[k + 1]) : /^[+-]?\d{1,3}$/.test(t[k]) && /^\.\d{3,10}$/.test(t[k + 1]);
    let at = t.findIndex((x, k) => k > 0 && k + 1 < n && places(x) && /^\d{1,7}$/.test(t[k + 1]));
    const whole = at >= 0 && t.filter(places).length === 3;
    if (!whole) { at = t.findIndex((x, k) => k > 0 && k + 1 < n && cutAt(k)); if (at < 0 || t.filter((x, k) => places(x) && k !== at + 1).length !== 2) continue; }
    const d = places(t[at] + t[at + 1]);
    if (d < 4 && !(d === 3 && !whole) || t.some((x, k) => k !== at && k !== at + 1 && places(x) && places(x) !== d)) continue;
    const row = [...t.slice(0, at), t[at] + t[at + 1], ...t.slice(at + 2)];
    // (the same columns: a number of the atom in this row and in the others)
    const lead = r => r.findIndex(places), a = readAtom(row);
    if (!a || a.zmatrix || a.zOnly || a.extraColumns) continue;
    let same = 0, other = false;
    // (only the rows of this table: up to a line of text. A row with a column more whose coordinates are all whole has a
    // column of its own there, and so has this row; one with another cut value says nothing)
    for (const step of [-1, 1]) for (let k = i + step; k >= 0 && k < N && Math.abs(k - i) <= 10 && !other; k += step) {
      const u = tokens[k]; if (!u.length || isBreakText(rawLines[k])) continue;
      if (u.length < 4) break;
      const b = readAtom(u); if (!b || b.zmatrix) break;
      const p = u.filter(places).map(places), whole = p.length === 3 && p.every(x => x === p[0]);
      if (u.length !== row.length) { other = whole && u.length === t.length; continue; }
      if (lead(u) !== lead(row) || !whole || p[0] !== d) other = true; else same++;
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
export function readSpacedOrientationRows(ctx) {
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
export function joinCarriedZeros(ctx) {
  const { rawLines, N, cleaned, tokens, rec, fixes } = ctx;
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
export function readValueLines(ctx) {
  const { N, cleaned, tokens, rec, fixes, noteFixes, single, isInt } = ctx;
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
export function readCellTables(ctx) {
  const { rawLines, N, cleaned, tokens, rec, fixes, noteFixes, single } = ctx;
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
export function readColumnTables(ctx) {
  const { N, cleaned, tokens, rec, fixes, notices, noteFixes, single } = ctx;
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
export function readSideBySide(ctx, cellNames) {
  const { rawLines, options, N, cleaned, tokens, rec, fixes, notices, noteFixes } = ctx;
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
      // (column headings: "Atom X Y Z Atom X Y Z")
      if (reXYZHeads.test(cleaned[k].text) || (t.every(w => reHeadWord.test(w)) && t.some(w => /^[XYZxyz]$/.test(w)))) continue;
      // (names set apart by a tab or by two spaces or more: "TS1   Conformer 2")
      const cells = rawLines[k].trim().split(/\t+| {2,}/).filter(x => x.trim());
      if (cells.length === cols) { cells.forEach((x, c) => parts[c].unshift(x.trim())); continue; }
      if (t.length % cols) break;
      const w = t.length / cols;
      for (let c = 0; c < cols; c++) parts[c].unshift(t.slice(c * w, c * w + w).join(' '));
    }
    // (without the energies and other results of each column, "Conformer 2 Relative energy (kcal/mol) 1.20", and not a row of atoms)
    return parts.map(p => { const s = p.join(' '); return isValues(s) && p.length ? '' : resultAt(s) >= 0 ? nameOf(s) : s; });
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
    // rows of a Gaussian orientation table side by side ("1 6 0 x y z 1 8 0 x y z": number, atomic number, atomic type), and rows of a
    // number, a symbol and its atomic number ("1 C 6 x y z 1 O 8 x y z"); with other numbers on the right the columns are those of a page, whose
    // right one goes on from the end of the left one, and the rows are reported as unread
    if (t.length % 6 === 0 && t.length >= 6) {
      const g = [];
      for (let k = 0; k < t.length; k += 6) {
        const xyz = t.slice(k + 3, k + 6), z = /^\d{1,3}$/.test(t[k + 1]) ? +t[k + 1] : 0, e = !z && !isNum(t[k + 1]) ? elementOf(t[k + 1]) : null;
        const el = z >= 1 && z <= 118 && /^\d{1,8}$/.test(t[k + 2]) ? { z, sym: SYMBOLS[z] } : e && e.z && /^\d+(?:\.0*)?$/.test(t[k + 2]) && +t[k + 2] === e.z ? e : null;
        if (t[k] !== t[0] || !/^\d{1,5}$/.test(t[k]) || !el || !xyz.every(hasDot)) { g.length = 0; break; }
        g.push(Object.assign(atom(el, xyz), { index: +t[k] }));
      }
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
          even = over === fewest && n === most && (cols === 2 || n === 0) ? true : over < fewest || (over === fewest && n > most) ? false : even;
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
        // (two columns that the bonds do not tell apart: the right one when the symbol of every last row stands where the
        // second symbol of three or more rows above stands)
        if (even && cols === 2 && w === 1 && r >= 3) {
          const offset = (k, width) => {
            const line = rawLines[rows[k]];
            if (/[^ -~]/.test(line)) return -1;
            const fields = [...line.matchAll(/\S+/g)];
            if (fields.length !== width * 4 || !/^[A-Z][a-z]?$/.test(fields[(width - 1) * 4][0])) return -1;
            return fields[(width - 1) * 4].index;
          };
          const x = offset(0, 2);
          if (x >= 12 && rows.every((_, k) => offset(k, k < r ? 2 : 1) === x)) { pick = [1]; even = false; }
        }
        // (rows that the bonds and the places leave open: put in the left one, and reported)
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
export function markNumberRuns(ctx) {
  const { N, tokens, rec, notices, single } = ctx;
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
export function readAtomLines(ctx) {
  const { rawLines, N, cleaned, tokens, rec, fixes, noteFixes, isInt } = ctx;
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
export function dropTableRows(ctx) {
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

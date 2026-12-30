// The name of a structure from the lines above its rows.
import { elementOf, reEnergyWord, reDownloaded } from './tokens.js?v=20261230-4';
import { reRunTitle, headWordsOnly, reGeneralHead, reXYZHeads, reColumnHead, energyWordLed, reOtherTable, reEnergyHead, unitOnly, fromSymbolFont, reReference, isResult, nameOf, chargeMultOf } from './titles.js?v=20261230-4';

// nameFinder(ctx, ...) gives the function used for each run of rows: it takes what is known of the rows (their number, charge and
// multiplicity) and returns it with the name; a number, a charge or a multiplicity that belongs to the name changes there.
export function nameFinder(ctx, { runs, structures, gapOf, numberOf, numbered, sPage, sPages }) {
  const { rawLines, N, cleaned, rec } = ctx;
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
  // a line of one symbol that is a piece of something else: of a text set sideways, copied one letter to a line (the stamp of the
  // publisher at the edge of a page), or of columns copied apart (a symbol among other symbols and values)
  const textAt = k => (rawLines[k] ?? '').replace(/\u200B/g, '').trim();
  const nextText = (k, d) => { do k += d; while (k >= 0 && k < N && !textAt(k)); return k; };
  const isPiece = k => {
    const t = cleaned[k].text.trim(), above = textAt(nextText(k, -1)), below = textAt(nextText(k, 1));
    // (five letters or more, one small letter at least, above and below this one)
    if (/^[A-Za-z\d]$/.test(t)) {
      let n = 1, small = /[a-z]/.test(t);
      for (const d of [-1, 1]) for (let j = nextText(k, d); n < 8 && j >= 0 && j < N && /^\S$/.test(textAt(j)); j = nextText(j, d)) { n++; small ||= /[a-z]/.test(textAt(j)); }
      if (n >= 5 && small) return true;
    }
    // (B, D, I and V, and C after B, are more likely the names of structures A, B, C, D or I, II, ... V)
    if (/^[BDIV]$/.test(t) || (t === 'C' && structures.some(x => x.name === 'B'))) return false;
    return !!elementOf(t) && /^[A-Z][a-z]?$/.test(t) && [above, below].some(x => (x.length <= 2 && elementOf(x)) || /^[-−+]?\s?\d{1,2}\.\d{3,}(?:\s+[-−+]?\s?\d{1,2}\.\d{3,}){0,2}$/.test(x));
  };
  return ({ first, r, start, prevEnd, countLine, chargeLine, orca, declared, charge, mult }) => {
    let name = '';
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
    const countedTitle = countLine === start - 2 && first.atoms.length === declared && rec[start - 1].xyzTitle;
    // ("S1" as the comment of a whole XYZ block is its name, not the number of a page)
    if (!name && countedTitle && (ctx.options.xyzFile || countLine === 0 || countLine === prevEnd + 1) && /^S\d{1,4}$/.test(textAt(start - 1))) {
      name = textAt(start - 1); rec[start - 1].usedAsName = true;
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
      if (isPiece(k)) continue;
      // (a running head of the pages between the name and the rows, "TS2 ⏎ E = -118.74 ⏎ 102 ⏎ J. Doe et al. ⏎ C x y z": the name above it goes
      // first, when only results and headings lie between them)
      if (q.pageHead) {
        let a = k - 1; while (a > prevEnd && (rec[a].cls === 'blank' || rec[a].pageHead || rec[a].kind === 'page' || (rec[a].kind === 'count' && rec[a].page) || rec[a].kind === 'header' || reXYZHeads.test(cleaned[a].text.trim()) || headWordsOnly(cleaned[a].text) || isResult(rawLines[a]))) a--;
        if (a > prevEnd && rec[a].kind === 'other' && !rec[a].suspect && !/[a-z)]\.$/.test(cleaned[a].text.trim()) && cleaned[a].text.length <= 80 && nameOf(rawLines[a])) continue;
      }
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
        const above = isPiece(k - 1) ? '' : nameOf(rawLines[k - 1]); if (above) { name = mark ? `${above}${name}` : `${above}${/^\d/.test(name) ? ' ' : ''}${name.replace(/^(\d?[+\-−–])(?!\()\s*/, '$1 ')}`.trim().slice(0, 120); rec[k - 1].usedAsName = true;
          // (a name in more parts: one that starts with a bond, "-CuB" or "⋅⋅⋅H2O", or with a spin state, "HS,3+-OH−", goes on from the line above)
          for (let a = k - 2; a > prevEnd && a >= k - 4 && /^(?:[-−–⋅·…]+[A-Z]|(?:HS|LS|IS),)/.test(name) && rec[a].cls === 'text' && rec[a].kind === 'other' && !rec[a].pageHead && /^\S*[A-Z]\S*$/.test(rawLines[a].trim()) && rawLines[a].trim().length <= 40; a--) { name = `${rawLines[a].trim()}${/^(?:HS|LS|IS),/.test(name) ? ' ' : ''}${name}`.slice(0, 120); rec[a].usedAsName = true; } }
      }
      let tail = false;
      if (name && !carried) {
        const whole = wholeName(name, k, prevEnd);
        // (the end of a sentence whose start is not joined to it, "shifts of the nitrogen of the ring.": the text above has no name)
        tail = whole === name && /^[a-z]{2,}\s(?:\S+\s+){2,}\S*[a-z)]\.$/.test(name);
        name = tail || (whole !== name && energyWordLed(whole)) ? '' : whole;
      }
      // (a sign, a bracket or a rule alone that nothing above belongs to)
      if (!/[\p{L}\d]/u.test(name)) name = '';
      if (tail) break;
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
      if (isResult(rawLines[k]) || reEnergyWord.test(cleaned[k].text) || /^\(\s*(?:au|a\.u\.|hartrees?)\s*\)/i.test(cleaned[k].text)) seen--;
      // a line with only the charge and multiplicity ("Charge = +1 Multiplicity = 1"): the name is looked for above it
      if (cm) q.usedAsName = true;
    }
    if (!name) for (let k = start - 2; k > prevEnd + 1 && k > start - 40; k--) if (ruled(k)) { name = cleaned[k].text.trim(); if (countLine === k) declared = null; break; }
    if (!name && rowNumber) name = rowNumber;
    // the name run on after the last row of the structure before ("H x y z ⏎tab name")
    if (!name && prevEnd >= 0 && cleaned[prevEnd].tail) name = nameOf(cleaned[prevEnd].tail);
    return { name, declared, charge, mult };
  };
}

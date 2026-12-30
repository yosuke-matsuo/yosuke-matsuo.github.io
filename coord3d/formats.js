// Readers for file formats with a fixed layout: MOL/SDF (V2000, V3000), MOL2, PDB/PQR, CIF/mmCIF, CML,
// Gaussian cube, Molden and Chemical JSON.
// readFormat() recognizes the format from the text itself, so it also works on pasted text.
// It returns null when the text is none of these; parse.js then reads it line by line.
//
// Result: { format, structures: [{ name, rows: [{ z, sym, x, y, zc, label, line }], unit, charge, mult, from, to }],
//           fixes, unread, notices }. Coordinates are in the unit of the file ('angstrom' or 'bohr').
import { SYMBOLS, Z_OF } from './elements.js?v=20261230-4';

const DUMMY = new Set(['X', 'Xx', 'Du', 'Lp', 'Q', 'A', 'L', 'R', 'Bq', 'Tv', 'Any', 'Het', 'Hev', 'Hal']);
const cap = s => s[0].toUpperCase() + s.slice(1).toLowerCase();
const num = s => (/^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?\s*$/.test(s) ? Number(String(s).replace(/[dD]/, 'E')) : NaN);
const byZ = z => (z >= 1 && z <= 118 ? { z, sym: SYMBOLS[z] } : z === 0 ? { dummy: true } : null);

// An element symbol as written in a file: C, CL, Cl, Fe3+, O2-, D. null if it is not one.
function el(token) {
  const s = String(token).trim();
  if (/^\d+$/.test(s)) return byZ(parseInt(s, 10));
  if (s === '*' || s === 'R#') return { dummy: true };
  const m = /^[A-Za-z]{1,3}/.exec(s); if (!m) return null;
  const c = cap(m[0]);
  if (Z_OF[c]) return { z: Z_OF[c], sym: c };
  if (c === 'D' || c === 'T') return { z: 1, sym: 'H', isotope: c };
  if (DUMMY.has(c)) return { dummy: true };
  return null;
}
// An atom label such as C12, Cl1, CL1, H3A, O1W: the element at its start.
function labelEl(label) {
  const m = /^[A-Za-z]+/.exec(String(label).trim().replace(/^\d+/, '')); if (!m) return null;
  const a = m[0], two = a.length >= 2 ? cap(a.slice(0, 2)) : '', one = a[0].toUpperCase();
  const lower = a.length >= 2 && /[a-z]/.test(a[1]);
  if (two && Z_OF[two] && (lower || two === 'Cl' || two === 'Br' || !Z_OF[one])) return { z: Z_OF[two], sym: two };
  if (Z_OF[one]) return { z: Z_OF[one], sym: one };
  if (one === 'D' || one === 'T') return { z: 1, sym: 'H', isotope: one };
  return null;
}

function builder(lines, format) {
  const out = { format, structures: [], fixes: [], unread: [], notices: [] };
  let cur = null;
  const text = line => (lines[line - 1] || '').trim().slice(0, 200);
  return {
    out,
    get current() { return cur; },
    open(name, line, unit = 'angstrom') {
      cur = { name: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120), rows: [], unit, charge: null, mult: null, from: line, to: line };
      out.structures.push(cur); return cur;
    },
    add(e, x, y, z, line, label = '') {
      if (!e) { out.unread.push({ line, text: text(line), reason: 'unknownElement' }); return; }
      if (e.dummy) { out.fixes.push({ line, kind: 'dummy', text: text(line) }); return; }
      if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) < 1e5)) { out.unread.push({ line, text: text(line), reason: 'badNumber' }); return; }
      if (e.isotope) out.fixes.push({ line, kind: 'isotope', text: text(line) });
      cur.rows.push({ z: e.z, sym: e.sym, x, y, zc: z, label, line });
      if (line > cur.to) cur.to = line;
    },
    fix(line, kind) { out.fixes.push({ line, kind, text: text(line) }); }
  };
}

// ---- MOL / SDF ----
// a line of the page in a record copied from a PDF: words without a coordinate ("Supplementary Information (SI) for ..."), or the page number "S12"
const rePageLine = /^(?!.*\d\.\d)(?!M {1,2}[A-Z]).*[A-Za-z]{4}|^\s*S\d{1,4}\s*$/;
const CHARGE_CODE = { 1: 3, 2: 2, 3: 1, 5: -1, 6: -2, 7: -3 };
function readMol(lines, part) {
  const B = builder(lines, 'MOL/SDF'), N = lines.length;
  let start = 0;
  for (let i = 0; i < N; i++) {
    const L = lines[i];
    if (/^\$\$\$\$/.test(L)) { start = i + 1; continue; }
    const v3 = /\bV3000\s*$/.test(L), v2 = /\bV2000\s*$/.test(L);
    if (!v2 && !v3) continue;
    const s = B.open(molName(lines, start, i, part), i + 1);
    let charge = 0, chg = null, j = i + 1;
    // the bond table and formal charges as written, kept only to check the bond orders found later
    // (row: index in the file -> index of the atom read, or null for an atom left out)
    const row = new Map(), atomCharge = [], inBonds = [];
    // unpaired electrons of radical atoms (M  RAD, RAD= of V3000, charge code 4 of the atom block): index -> count
    const unpaired = new Map(), RAD = { 1: 0, 2: 1, 3: 2 }; let radLines = false;
    let unchecked = false, nb = 0, nbDeclared = null, bondLines = 0, wide = false;
    const bond = (a, b, type) => {
      const ia = row.get(a), ib = row.get(b);
      if (ia == null || ib == null || ![1, 2, 3, 4].includes(type)) { unchecked = true; return; }
      inBonds.push([ia, ib, type]);
    };
    if (v2) {
      const t0 = L.trim().split(/\s+/), atomLine = A => /^\s*-?\d*\.\d+\s+-?\d*\.\d+\s+-?\d*\.\d+\s+[A-Za-z*]/.test(A || '');
      // (a count of 1000 atoms or more in a wider field, "1200 123  0 ...", is not cut into 120 and 0: the line after the first
      // 120 atoms is one more atom)
      wide = /^\d{4,}$/.test(t0[0]) && /^\d+$/.test(t0[1] || '') && atomLine(lines[j + parseInt(t0[0].slice(0, 3), 10)]);
      const fixed = !wide && /^[ \d]{2}\d[ \d]{2}\d/.test(L) && L.length >= 33;
      const n = fixed ? parseInt(L.slice(0, 3), 10) : parseInt(t0[0], 10);
      nb = (fixed ? parseInt(L.slice(3, 6), 10) : parseInt(t0[1], 10)) || 0;
      const fixesBefore = B.out.fixes.length;
      for (let k = 0; k < n && j < N; k++, j++) {
        const A = lines[j], t = A.trim().split(/\s+/);
        if (/^M  |^\$\$\$\$/.test(A)) break;
        if (!A.trim()) { k--; continue; }
        if (rePageLine.test(A)) { k--; B.fix(j + 1, 'skippedInside'); continue; }
        let x, y, z, sym, code, dm;
        if (t.length >= 4 && [0, 1, 2].every(c => Number.isFinite(num(t[c]))) && !Number.isFinite(num(t[3]))) { [x, y, z] = t.slice(0, 3).map(num); sym = t[3]; dm = t[4]; code = t[5]; }
        else { x = num(A.slice(0, 10)); y = num(A.slice(10, 20)); z = num(A.slice(20, 30)); sym = A.slice(31, 34).trim(); dm = A.slice(34, 36).trim(); code = A.slice(36, 39).trim(); }
        const before = s.rows.length;
        B.add(el(sym), x, y, z, j + 1);
        if (s.rows.length > before) { charge += CHARGE_CODE[code] || 0; row.set(k + 1, before); atomCharge[before] = CHARGE_CODE[code] || 0; if (code === '4') unpaired.set(before, 1); }
        // mass difference column of the fixed layout: the isotope is not kept
        if (s.rows.length > before && /^-?[1-9]$/.test(dm || '')) B.fix(j + 1, 'isotopeLabel');
      }
      // the atom count of the counts line (without the dummy atoms left out): fewer atom lines are reported
      if (n >= 1) s.declared = n - B.out.fixes.slice(fixesBefore).filter(f => f.kind === 'dummy').length;
    }
    let inAtoms = false, inBondBlock = false, readBonds = 0, mChg = null;
    for (; j < N && !/^M\s+END/.test(lines[j]) && !/^\$\$\$\$/.test(lines[j]) && !/\bV[23]000\s*$/.test(lines[j]); j++) {
      let A = lines[j];
      const at = j;
      // V3000: a line ending in "-" continues on the next "M  V30" line
      if (v3) while (/^M\s+V30\s.*-\s*$/.test(A) && j + 1 < N && /^M\s+V30\s/.test(lines[j + 1])) A = A.replace(/-\s*$/, '') + lines[++j].replace(/^M\s+V30\s/, '');
      if (v2) {
        // bond block: first atom, second atom, type (1-3, 4 aromatic; other types are not compared)
        if (readBonds < nb && !/^M  /.test(A)) {
          if (rePageLine.test(A)) continue;
          readBonds++;
          const fixedBond = !wide && /^(?:[ \d]{2}\d){3}/.test(A), t = A.trim().split(/\s+/);
          const [a, b, type] = fixedBond ? [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)].map(v => parseInt(v, 10)) : t.slice(0, 3).map(v => parseInt(v, 10));
          bond(a, b, type);
          continue;
        }
        // isotopes (M  ISO): the mass numbers are not kept
        if (/^M\s+ISO\s/.test(A)) B.fix(j + 1, 'isotopeLabel');
        const rad = /^M\s+RAD\s+\d+\s+(.*)$/.exec(A);
        // (the M  RAD lines take the place of the radicals of the atom block, charge code 4; RAD 0 is no radical)
        if (rad && !radLines) { radLines = true; unpaired.clear(); }
        if (rad) { const t = rad[1].trim().split(/\s+/); for (let k = 1; k < t.length; k += 2) { const r = row.get(parseInt(t[k - 1], 10)); if (r == null) continue; if (RAD[t[k]] != null) unpaired.set(r, RAD[t[k]]); else unpaired.delete(r); } }
        const m = /^M\s+CHG\s+\d+\s+(.*)$/.exec(A);
        if (m) {
          const t = m[1].trim().split(/\s+/); chg = chg || 0; mChg = mChg || new Map();
          for (let k = 1; k < t.length; k += 2) { const q = parseInt(t[k], 10) || 0; chg += q; mChg.set(parseInt(t[k - 1], 10), q); }
        }
        continue;
      }
      if (/^M\s+V30\s+BEGIN\s+ATOM/.test(A)) { inAtoms = true; continue; }
      if (/^M\s+V30\s+END\s+ATOM/.test(A)) { inAtoms = false; continue; }
      if (/^M\s+V30\s+BEGIN\s+BOND/.test(A)) { inBondBlock = true; continue; }
      if (/^M\s+V30\s+END\s+BOND/.test(A)) { inBondBlock = false; continue; }
      if (inBondBlock) {
        const t = A.replace(/^M\s+V30\s+/, '').trim().split(/\s+/);
        if (t.length >= 4) { bondLines++; bond(parseInt(t[2], 10), parseInt(t[3], 10), parseInt(t[1], 10)); }
        continue;
      }
      // V3000 counts: atoms and bonds, compared with the lines read
      const counts = /^M\s+V30\s+COUNTS\s+(\d+)\s+(\d+)/.exec(A);
      if (counts) { s.declared = parseInt(counts[1], 10); nbDeclared = parseInt(counts[2], 10); continue; }
      if (!inAtoms) continue;
      const t = A.replace(/^M\s+V30\s+/, '').trim().split(/\s+/);
      if (t.length < 5) continue;
      const before = s.rows.length;
      B.add(el(t[1]), num(t[2]), num(t[3]), num(t[4]), at + 1);
      const m = /\bCHG=(-?\d+)/.exec(A);
      if (s.rows.length > before) { row.set(parseInt(t[0], 10), before); atomCharge[before] = m ? parseInt(m[1], 10) : 0; const r = /\bRAD=(\d)/.exec(A); if (r && RAD[r[1]] != null) unpaired.set(before, RAD[r[1]]); }
      if (m && s.rows.length > before) charge += parseInt(m[1], 10);
      if (/\bMASS=/.test(A) && s.rows.length > before) B.fix(at + 1, 'isotopeLabel');
    }
    s.charge = chg ?? charge;
    // M  CHG replaces the charges of the atom block (CTfile specification)
    if (mChg) { atomCharge.fill(0); for (const [k, q] of mChg) { const r = row.get(k); if (r == null) unchecked = true; else atomCharge[r] = q; } }
    for (let r = 0; r < s.rows.length; r++) atomCharge[r] = atomCharge[r] || 0;
    // the table is compared only when it was read as a whole
    if (v2 && readBonds < nb) unchecked = true;
    if (v3 && nbDeclared != null && bondLines !== nbDeclared) unchecked = true;
    // nor when atoms are missing
    // a dummy atom left out of V3000 is not a missing atom
    if (v3 && s.declared != null) s.declared -= B.out.fixes.filter(f => f.kind === 'dummy' && f.line > i + 1 && f.line <= j).length;
    // radicals: the multiplicity of one radical centre (a doublet or a triplet); with several centres the coupling of
    // their spins is not known, and the multiplicity is left to be set
    if (s.declared != null && s.declared !== s.rows.length) unchecked = true;
    const centres = [...unpaired.values()].filter(u => u > 0);
    if (centres.length === 1) s.mult = centres[0] + 1;
    else if (centres.length > 1) B.out.notices.push({ kind: 'radicals', structure: B.out.structures.length - 1, centres: centres.length });
    s.input = { bonds: inBonds, charges: atomCharge.slice(0, s.rows.length), unchecked: unchecked || (s.declared != null && s.declared !== s.rows.length) };
    // radicals written in the file (also a singlet, RAD=1): the bond orders of a closed shell are not written for them
    if (unpaired.size) s.input.radicals = unpaired.size;
    i = j - (j < N && /\bV[23]000\s*$/.test(lines[j]) ? 1 : 0); start = i + 1;
  }
  return B.out;
}
// The name of a MOL record: the first of the three lines above its counts line (name, program, comment; i: the counts line, start: the line after the
// record before). A copy from a PDF loses the empty lines of the header: the name is then the line just above.
function molName(lines, start, i, part) {
  const head = lines.slice(Math.max(start, i - 3), i), k = head.findIndex(l => /[23]D\b/.test(l) && /\d{6}|rdkit|babel|mrv|chemdraw|maestro|schrodinger|coord3d/i.test(l));
  if (k >= 0) return head[k - 1] || '';
  // (all three lines in a file, in a record of an SDF file, or with a line of a program; in other text the lines above may be headings)
  if (i - start === 3 && head.every(l => l.trim()) && (!part || /^ {2}\S|\bprogram\b/i.test(head[1]) || (start > 0 && /^\$\$\$\$/.test(lines[start - 1])))) return head[0];
  // (the line of the program starts with two spaces for initials)
  if (head.length === 3 && /^\S.*[A-Za-z]/.test(head[1]) && !head[2].trim()) return head[1];
  return head.length === 3 && !head[2].trim() ? head[0] : head.filter(l => l.trim()).pop() || '';
}

// ---- MOL2 (Tripos) ----
// Formal charges are read from UNITY_ATOM_ATTR ("charge n" under each atom), as written by Coord3D and Open Babel.
// The BOND section is kept, like the bond table of a MOL file, only to check the bond orders found later: types 1-3,
// ar (aromatic) and am (amide C-N, a single bond in a Lewis structure) are compared; du, un, nc or a bond to an atom
// not read leaves the structure unchecked. The partial charges of the ATOM section are not formal charges and are not used.
const MOL2_BOND = { 1: 1, 2: 2, 3: 3, ar: 4, am: 1 };
// force-field types of metals that are their symbol in lower case (GAFF types such as ca, cd, na, os are not)
const METAL_TYPES = new Set(['fe', 'zn', 'mg', 'mn', 'ni', 'pt', 'pd', 'ru', 'rh', 'ir', 'au', 'ag', 'hg', 'li', 'al', 'ti', 'cr', 'sn', 'ga', 'ge', 'se']);
// two-letter elements whose labels in capitals (FE1, PD1, SI1) can be read as a one-letter element
const AMBIGUOUS_TWO = new Set(['Fe', 'Zn', 'Mg', 'Mn', 'Ni', 'Cu', 'Co', 'Pd', 'Pt', 'Ru', 'Rh', 'Ir', 'Au', 'Ag', 'Hg', 'Na', 'Ca', 'Li', 'Si', 'Se', 'Sn', 'Al', 'Ti', 'Cr', 'Cd', 'Ga', 'Ge', 'As', 'Sb', 'Bi', 'Te', 'Os', 'Re', 'Zr', 'Mo', 'Cs', 'Rb', 'Sr', 'Ba', 'La', 'Ce', 'Nb', 'Sc', 'Hf', 'Ta', 'Tl', 'Pb', 'Ne', 'Ar', 'Kr', 'Xe', 'Be', 'In', 'Nd', 'Pr', 'Pm', 'Sm', 'Ho', 'Yb', 'Po']);
function readMol2(lines) {
  const B = builder(lines, 'MOL2'), N = lines.length;
  let name = '', section = '', attrLeft = 0, attrAtom = null, m = null, counts = null;
  const done = [];
  for (let i = 0; i < N; i++) {
    const L = lines[i].trim();
    if (!L || L[0] === '#') continue;
    if (/^@<TRIPOS>/i.test(L)) {
      section = L.replace(/^@<TRIPOS>/i, '').toUpperCase(); attrLeft = 0;
      if (section === 'MOLECULE') {
        name = ''; counts = null;
        // the line after the heading is the name (empty in some files), the next one the counts; comment lines are passed over
        // (a line starting with # right above the counts is the name: "#1")
        const isCounts = k => k < N && /^\s*\d+(?:\s+\d+){0,4}\s*$/.test(lines[k]);
        for (let k = i + 1, seen = 0; k < N && seen < 2 && !/^\s*@<TRIPOS>/i.test(lines[k]); k++) {
          if (/^\s*#/.test(lines[k]) && !(!seen && isCounts(k + 1))) continue;
          if (!seen) name = lines[k].trim(); else { const t = lines[k].trim().split(/\s+/); if (/^\d+$/.test(t[0])) counts = [parseInt(t[0], 10), /^\d+$/.test(t[1] || '') ? parseInt(t[1], 10) : null]; }
          seen++;
        }
      }
      if (section === 'ATOM') {
        // row: atom ID -> index of the atom read; charges: formal charges from UNITY_ATOM_ATTR (null when none are written)
        m = { s: B.open(name, i + 1), row: new Map(), bonds: [], charges: null, unchecked: false, hasBonds: false, nBonds: counts ? counts[1] : null, lines: 0, dummies: 0 };
        if (counts) m.s.declared = counts[0];
        done.push(m);
      }
      // (a BOND section with no lines is a table of no bonds)
      if (section === 'BOND' && m) m.hasBonds = true;
      continue;
    }
    if (section === 'UNITY_ATOM_ATTR' && B.current) {
      const t = L.split(/\s+/);
      if (attrLeft > 0) {
        attrLeft--;
        if (/^charge$/i.test(t[0]) && /^[+-]?\d+$/.test(t[1] || '')) {
          const q = parseInt(t[1], 10);
          B.current.charge = (B.current.charge || 0) + q;
          if (m) { m.charges = m.charges || new Map(); m.charges.set(attrAtom, (m.charges.get(attrAtom) || 0) + q); }
        }
      } else if (/^\d+$/.test(t[0]) && /^\d+$/.test(t[1] || '')) { attrAtom = parseInt(t[0], 10); attrLeft = parseInt(t[1], 10); }
      continue;
    }
    if (section === 'BOND' && m) {
      const t = L.split(/\s+/);
      m.hasBonds = true; m.lines++;
      const ia = m.row.get(parseInt(t[1], 10)), ib = m.row.get(parseInt(t[2], 10)), type = MOL2_BOND[(t[3] || '').toLowerCase()];
      if (t.length < 4 || ia == null || ib == null || !type) m.unchecked = true;
      else m.bonds.push([ia, ib, type]);
      continue;
    }
    if (section !== 'ATOM') continue;
    const t = L.split(/\s+/);
    if (t.length < 5) { B.out.unread.push({ line: i + 1, text: L, reason: 'tooFew' }); continue; }
    const type = t[5] || '';
    // SYBYL types (C.3, N.am, Cl, Br, H) give the element; other force-field types (AMBER CA, OH, HO; GAFF ca, c3)
    // do not, and the element comes from the atom name
    // (an ion type with its charge, Na+ or Cl- of AMBER, gives the element too)
    const ion = /^([A-Z][a-z]?)[1-9]?[+-]$/.exec(type);
    const e = type && (type.includes('.') || Z_OF[type] || DUMMY.has(cap(type))) ? el(type.split('.')[0]) : ion && Z_OF[ion[1]] ? el(ion[1]) : null;
    // an atom name of two capitals that is also the residue name (NA NA, NA1 NA, NA NA1, FE FE) is a two-letter element, and so
    // is the name of a metal whose force-field type is its symbol (FE with type fe)
    const lead = t[1].replace(/\d+$/, '');
    const two = !e && /^[A-Z]{2}$/.test(lead) && Z_OF[cap(lead)] && ((t[7] || '').replace(/\d+$/, '').toUpperCase() === lead || (METAL_TYPES.has(type) && type === lead.toLowerCase())) ? el(lead) : null;
    const before = B.current.rows.length;
    const got = e || two || labelEl(t[1]);
    // a name whose first two capitals are a metal, read as a one-letter element (FE1 as F): reported
    if (!e && !two && got && /^[A-Z]{2}/.test(t[1]) && AMBIGUOUS_TWO.has(cap(t[1].slice(0, 2))) && got.sym.length === 1) (m.ambiguous ||= new Set()).add(t[1].slice(0, 2));
    const fixesBefore = B.out.fixes.length;
    B.add(got, num(t[2]), num(t[3]), num(t[4]), i + 1, t[1]);
    if (B.out.fixes.slice(fixesBefore).some(f => f.kind === 'dummy')) m.dummies++;
    if (B.current.rows.length > before) m.row.set(parseInt(t[0], 10), before);
  }
  for (const { s, row, bonds, charges, unchecked, hasBonds, nBonds, lines: nLines, dummies, ambiguous } of done) {
    if (ambiguous) B.out.notices.push({ kind: 'labelOne', structure: B.out.structures.indexOf(s), names: [...ambiguous] });
    // dummy atoms (LP, Du) left out are not missing atoms
    if (s.declared != null) s.declared -= dummies;
    // no BOND section: nothing to compare, unless the counts say there are bonds (the section is missing)
    if (!hasBonds && !nBonds) continue;
    // a BOND section shorter or longer than the count of the MOLECULE section is not compared
    let bad = unchecked || (nBonds != null && nLines !== nBonds) || (s.declared != null && s.declared !== s.rows.length), ch = null;
    if (charges) {
      ch = Array(s.rows.length).fill(0);
      for (const [k, q] of charges) { const r = row.get(k); if (r == null) bad = true; else ch[r] = q; }
    }
    s.input = { bonds, charges: ch, unchecked: bad };
  }
  return B.out;
}

// ---- PDB / PQR ----
const rePdbAtom = /^(?:ATOM  |HETATM)|^(?:ATOM|HETATM)\s+\d+\s+\S+\s/;
// residues of proteins, nucleic acids and water: their atom names start with the element (CA, CD1, OG, NE2, SG are
// C, C, O, N, S), whichever column the name starts in; only SE of selenomethionine has two letters
const BIO_RESIDUES = new Set(['ALA', 'ARG', 'ASN', 'ASP', 'ASH', 'CYS', 'CYX', 'CYM', 'GLN', 'GLU', 'GLH', 'GLY', 'HIS', 'HID', 'HIE', 'HIP', 'ILE', 'LEU', 'LYS', 'LYN', 'MET', 'MSE', 'PHE', 'PRO', 'SER', 'THR', 'TRP', 'TYR', 'VAL', 'ACE', 'NME', 'A', 'C', 'G', 'U', 'I', 'DA', 'DC', 'DG', 'DT', 'DU', 'HOH', 'WAT', 'TIP', 'TIP3', 'SOL']);
// two-letter elements that are also the start of common atom names (CA: calcium or an alpha carbon; NA: sodium or
// a nitrogen of a heme)
const PDB_AMBIGUOUS = new Set(['CA', 'CD', 'CE', 'HE', 'HG', 'HO', 'HS', 'ND', 'NE', 'NH', 'OG', 'SG', 'PA', 'PB', 'NA', 'NB']);
function pdbNameEl(name4, het) {
  const lead = name4.slice(0, 2).replace(/[^A-Za-z]/g, '');
  // names of four characters that start with H are hydrogens (HG11), not mercury
  if (lead.length === 2 && /^H/i.test(lead) && (!het || name4.trim().length === 4)) return { z: 1, sym: 'H' };
  if (lead.length === 2 && Z_OF[cap(lead)]) return { z: Z_OF[cap(lead)], sym: cap(lead) };
  return labelEl(lead.length === 2 ? lead[0] : name4.trim());
}
function readPdb(lines) {
  const B = builder(lines, 'PDB'), N = lines.length, dec = s => /^\s*-?\d*\.\d+\s*$/.test(s);
  // alternate locations: the first one seen in each residue is kept
  // (between: a line that is no record, as the heading over the records in an SI; it takes the place of a missing TITLE record)
  let between = '';
  let title = '', model = null, fresh = true, keepAlt = new Map(), ambiguous = new Set(), pdbCharge = null;
  // the total of the formal charges of the atoms read, when any is written
  const setCharge = () => { if (B.current && pdbCharge != null) B.current.charge = pdbCharge; pdbCharge = null; };
  const flushAmbiguous = () => { if (ambiguous.size) B.out.notices.push({ kind: 'pdbName', structure: B.out.structures.length - 1, names: [...ambiguous] }); ambiguous = new Set(); };
  for (let i = 0; i < N; i++) {
    const L = lines[i];
    // (records copied from a PDF one structure after another, without END: a HEADER after atoms, or the serial number 1 again after
    // a line that is no record, starts the next one)
    if (/^HEADER(?:\s|$)/.test(L) && B.current) { fresh = true; title = ''; model = null; }
    const text = L.trim();
    if (text && !/^(?:[A-Z]{3,6}\d?\b|TER\b)/.test(text) && (/[A-Za-z]{2}/.test(text) || /^[A-Z]\d*:$/.test(text)) && !/\d\.\d/.test(text)) between = text;
    if (/^HETATM|^ATOM/.test(L) && between && B.current && !fresh && /^(?:HETATM|ATOM)\s+1\s/.test(L)) { fresh = true; title = ''; }
    if (/^HETATM|^ATOM/.test(L)) { if (fresh && !title && /^.{2,80}$/.test(between)) title = between.replace(/\s*:$/, ''); between = ''; }
    if (/^(?:COMPND|TITLE |HEADER)/.test(L) && !title) { const s = (/^HEADER/.test(L) ? L.slice(10, 50) : L.slice(10)).trim(); if (s && !/^UNNAMED$/i.test(s)) title = s; continue; }
    if (/^MODEL\b/.test(L)) { model = L.slice(5).trim(); fresh = true; continue; }
    if (/^ENDMDL\b/.test(L)) { fresh = true; model = null; continue; }
    if (/^END\b/.test(L)) { fresh = true; title = ''; model = null; between = ''; continue; }
    if (!rePdbAtom.test(L)) continue;
    if (fresh || !B.current) { flushAmbiguous(); setCharge(); B.open([title, model ? `MODEL ${model}` : ''].filter(Boolean).join(' '), i + 1); fresh = false; keepAlt = new Map(); }
    const het = /^HETATM/.test(L);
    let x, y, z, e, label;
    if (/^(?:ATOM  |HETATM)/.test(L) && dec(L.slice(30, 38)) && dec(L.slice(38, 46)) && dec(L.slice(46, 54))) {
      const alt = L[16];
      if (alt !== ' ') { const res = L.slice(17, 27); if (!keepAlt.has(res)) keepAlt.set(res, alt); if (alt !== keepAlt.get(res)) { B.fix(i + 1, 'altLoc'); continue; } }
      x = num(L.slice(30, 38)); y = num(L.slice(38, 46)); z = num(L.slice(46, 54));
      // formal charge in columns 79-80 ("2+", "1-")
      const q = /^([1-9])([+-])$/.exec(L.slice(78, 80).trim());
      if (q) pdbCharge = (pdbCharge || 0) + parseInt(q[1], 10) * (q[2] === '-' ? -1 : 1);
      const res = L.slice(17, 20).trim().toUpperCase(); label = L.slice(12, 16).trim();
      // PQR (charge and radius in place of the occupancy and temperature factor, in other widths): the element, when
      // written, is the last item of the line (Open Babel puts it in columns 76-77, not 77-78)
      // (two numbers with decimals after the coordinates: a PDB record with a blank occupancy, "0.00 W" with a segment
      // identifier, is not PQR)
      const tail = L.slice(54).trim().split(/\s+/), lastItem = tail.length >= 3 ? tail[tail.length - 1] : '';
      const pqr = !/^\s*-?\d*\.\d{1,2}\s*-?\d*\.\d{1,2}\s*$/.test(L.slice(54, 66)) && tail.length >= 2 && tail.slice(0, 2).every(x => /^-?\d*\.\d+$/.test(x));
      // (an element in columns 77-78 after a blank column 76 is the element of a PDB record, also when the occupancy is
      // blank and the line has a charge, "1-")
      const fixed = L.slice(76, 78).trim(), fixedOk = L[75] === ' ' && /^[A-Za-z]{1,2}$/.test(fixed) && el(fixed) && !el(fixed).dummy;
      const sym = pqr && !fixedOk ? (/^[A-Za-z]{1,2}$/.test(lastItem) ? lastItem : '') : fixed;
      if (/^[A-Za-z]{1,2}$/.test(sym) && el(sym) && !el(sym).dummy) e = el(sym);
      else if (!het && BIO_RESIDUES.has(res)) e = res === 'MSE' && /^SE/i.test(label) ? el('Se') : labelEl(label.replace(/^\d+/, '')[0] || '');
      // an ion whose atom name is its residue name, also when the name starts in column 14 (" NA   NA", " FE   FE")
      else if (/^[A-Za-z]{2}$/.test(label) && label.toUpperCase() === res && Z_OF[cap(label)]) e = el(label);
      else {
        e = pdbNameEl(L.slice(12, 16), het);
        // a two-letter element read from the atom name without the element column: CA could be calcium or a carbon
        const lead = L.slice(12, 14).toUpperCase();
        if (e && e.sym.length === 2 && PDB_AMBIGUOUS.has(lead) && e.sym.toUpperCase() === lead && res !== lead) ambiguous.add(lead);
      }
    } else {
      // columns lost by copying: the first three numbers with a decimal point after the atom name
      // (a serial number of five digits stands right after HETATM: "HETATM10000 C2 UNL")
      const t = L.trim().replace(/^(HETATM)(\d)/, '$1 $2').split(/\s+/); let c = -1;
      for (let k = 3; k + 2 < t.length; k++) if (dec(t[k]) && dec(t[k + 1]) && dec(t[k + 2])) { c = k; break; }
      if (c < 0) { B.out.unread.push({ line: i + 1, text: L.trim(), reason: 'unclear' }); continue; }
      [x, y, z] = t.slice(c, c + 3).map(num); label = t[2];
      // an alternate location joined to the residue name ("CB ASER A 1 ... 0.60", "CB BSER A 1 ... 0.40"): the first one seen
      // in the residue is kept, as in the fixed columns (only records with an occupancy below 1 are left out)
      if (c > 4 && /^[A-Z][A-Z0-9]{3}$/.test(t[3]) && !BIO_RESIDUES.has(t[3])) {
        const key = t[3].slice(1) + ' ' + t.slice(4, c).join(' '), occ = dec(t[c + 3] || '') ? num(t[c + 3]) : NaN;
        if (!keepAlt.has(key)) keepAlt.set(key, t[3][0]);
        if (t[3][0] !== keepAlt.get(key) && occ > 0 && occ < 1) { B.fix(i + 1, 'altLoc'); continue; }
      }
      // the element is the last item, or the one before a formal charge ("S 1+"), or written with it ("S1+")
      let last = t[t.length - 1]; const res = (t[3] || '').toUpperCase();
      const q = /^([A-Za-z]{1,2})?([1-9])([+-])$/.exec(last);
      if (q && t.length > c + 3) { pdbCharge = (pdbCharge || 0) + parseInt(q[2], 10) * (q[3] === '-' ? -1 : 1); last = q[1] || (t.length > c + 4 ? t[t.length - 2] : ''); }
      if (t.length > c + 3 && /^[A-Za-z]{1,2}$/.test(last) && el(last) && !el(last).dummy) e = el(last);
      else if (!het && BIO_RESIDUES.has(res)) e = res === 'MSE' && /^SE/i.test(label) ? el('Se') : labelEl(label.replace(/^\d+/, '')[0] || '');
      // an ion whose atom name is its residue name (NA NA, MG MG, FE FE) and other HETATM names as in the fixed columns
      else if (/^[A-Za-z]{2}$/.test(label) && label.toUpperCase() === res && Z_OF[cap(label)]) e = el(label);
      else if (het) {
        // (a name of H and a capital with a number, HO1 or HE1, is a hydrogen; an element after uranium is not read from a name)
        const lead = label.slice(0, 2).toUpperCase(), two = Z_OF[cap(lead)];
        e = /^H[A-Z]\d/.test(label) ? { z: 1, sym: 'H' } : pdbNameEl(label.length < 4 && two && two <= 92 ? label.padEnd(4) : ' ' + label.padEnd(3), het);
        // where the columns are lost, any two-letter element read from the name is reported (CF1: californium or a carbon)
        if (e && e.sym.length === 2 && e.sym.toUpperCase() === lead && res !== lead) ambiguous.add(lead);
      } else e = labelEl(label.replace(/^\d+/, '')[0] || '');
    }
    B.add(e, x, y, z, i + 1, label);
  }
  flushAmbiguous(); setCharge();
  return B.out;
}

// ---- CIF / mmCIF ----
// The parts of a CIF that are not used for the structure and can make the file large: the reflection loops
// (_refln_, _diffrn_refln_, also mmCIF _refln.) and long text fields (an embedded hkl, fcf or res file). A text field
// longer than 20 lines is replaced by "?" (an unknown value, so that a loop keeps its columns). Returns the text and
// the number of lines left out.
export function trimCif(text) {
  const lines = text.split('\n'), out = []; let removed = 0;
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    if (L[0] === ';') {
      let j = i + 1; while (j < lines.length && lines[j][0] !== ';') j++;
      if (j - i - 1 > 20) { out.push('?'); removed += j - i; i = j; continue; }
      for (let k = i; k <= Math.min(j, lines.length - 1); k++) out.push(lines[k]);
      i = j; continue;
    }
    if (/^\s*loop_\s*$/i.test(L)) {
      let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && /^\s*_(?:diffrn_)?refln[_.]/i.test(lines[j])) {
        let k = j; while (k < lines.length && /^\s*_/.test(lines[k])) k++;
        while (k < lines.length && !/^\s*(?:_|loop_|data_|save_|global_|stop_|;)/i.test(lines[k])) k++;
        removed += k - i; i = k - 1; continue;
      }
    }
    out.push(L);
  }
  return { text: out.join('\n'), removed };
}
function cifBlocks(lines) {
  const tokens = [], N = lines.length;
  for (let i = 0; i < N; i++) {
    const L = lines[i];
    if (L[0] === ';') { const parts = [L.slice(1)]; let j = i + 1; while (j < N && lines[j][0] !== ';') parts.push(lines[j++]); tokens.push({ v: parts.join(' ').trim(), line: i + 1, q: true }); i = j; continue; }
    const re = /'(?:[^']|'(?=\S))*'|"(?:[^"]|"(?=\S))*"|#.*$|\S+/g; let m;
    while ((m = re.exec(L))) { const v = m[0]; if (v[0] === '#') break; const q = v[0] === "'" || v[0] === '"'; tokens.push({ v: q ? v.slice(1, -1) : v, line: i + 1, q }); }
  }
  const blocks = []; let b = null;
  const key = t => !t.q && (/^_/.test(t.v) || /^(?:loop_|data_|save_|global_|stop_)/i.test(t.v));
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (!t.q && /^data_/i.test(t.v)) { b = { name: t.v.slice(5), items: new Map(), loops: [] }; blocks.push(b); continue; }
    if (!b) { b = { name: '', items: new Map(), loops: [] }; blocks.push(b); }
    if (!t.q && /^loop_$/i.test(t.v)) {
      const tags = [], values = []; k++;
      while (k < tokens.length && !tokens[k].q && /^_/.test(tokens[k].v)) tags.push(tokens[k++].v.toLowerCase());
      while (k < tokens.length && !key(tokens[k])) values.push(tokens[k++]);
      k--; b.loops.push({ tags, values }); continue;
    }
    if (!t.q && /^_/.test(t.v) && k + 1 < tokens.length && !key(tokens[k + 1])) { b.items.set(t.v.toLowerCase(), tokens[++k].v); }
  }
  return blocks;
}
const cifNum = v => num(String(v).replace(/\(\d+\)$/, ''));
// "C12 H10 N2 O" (the CIF form of a formula, element and count separated by spaces) -> { C: 12, H: 10, N: 2, O: 1 }
function formulaCounts(text) {
  const out = {};
  for (const m of String(text).matchAll(/([A-Z][a-z]?)\s*(\d+(?:\.\d+)?)?/g)) { const e = el(m[1]); if (e && e.sym) out[e.sym] = (out[e.sym] || 0) + (m[2] ? parseFloat(m[2]) : 1); }
  return out;
}
function readCif(lines) {
  const B = builder(lines, 'CIF');
  let fract = false;
  for (const b of cifBlocks(lines)) {
    for (const loop of b.loops) {
      const col = (...names) => { for (const n of names) { const k = loop.tags.indexOf(n); if (k >= 0) return k; } return -1; };
      const cx = col('_atom_site_cartn_x', '_atom_site.cartn_x'), fx = col('_atom_site_fract_x', '_atom_site.fract_x');
      if (cx < 0 && fx < 0) continue;
      const useFract = cx < 0, p = useFract ? '_atom_site_fract_' : '', dot = loop.tags[useFract ? fx : cx].includes('.');
      const tag = s => (dot ? '_atom_site.' : '_atom_site_') + s;
      const xi = useFract ? fx : cx, yi = col(tag(useFract ? 'fract_y' : 'cartn_y')), zi = col(tag(useFract ? 'fract_z' : 'cartn_z'));
      const si = col(tag('type_symbol')), li = col(tag('label'), tag('label_atom_id')), mi = col('_atom_site.pdbx_pdb_model_num'), ai = col('_atom_site.label_alt_id'), di = col(tag('disorder_group')), dai = col(tag('disorder_assembly'));
      const ci = col('_atom_site.label_comp_id', '_atom_site.auth_comp_id');
      const ri = ['_atom_site.label_asym_id', '_atom_site.auth_asym_id', '_atom_site.label_comp_id', '_atom_site.label_seq_id', '_atom_site.auth_seq_id', '_atom_site.pdbx_pdb_ins_code'].map(n => col(n)).filter(k => k >= 0);
      void p;
      if (yi < 0 || zi < 0) continue;
      let M = null;
      if (useFract) {
        const g = k => cifNum(b.items.get(k) ?? b.items.get(k.replace('_cell_', '_cell.')) ?? '');
        const a = g('_cell_length_a'), bb = g('_cell_length_b'), c = g('_cell_length_c'), rad = Math.PI / 180;
        const al = g('_cell_angle_alpha') * rad, be = g('_cell_angle_beta') * rad, ga = g('_cell_angle_gamma') * rad;
        const ca = Math.cos(al), cb = Math.cos(be), cg = Math.cos(ga), sg = Math.sin(ga);
        const v = Math.sqrt(1 - ca * ca - cb * cb - cg * cg + 2 * ca * cb * cg);
        if (![a, bb, c, v].every(Number.isFinite) || !(v > 0)) { B.out.notices.push({ kind: 'cifNoCell' }); continue; }
        M = [[a, bb * cg, c * cb], [0, bb * sg, c * (ca - cb * cg) / sg], [0, 0, c * v / sg]];
        fract = true; b.fract = true;
      }
      const n = loop.tags.length, rows = Math.floor(loop.values.length / n);
      // (values that do not fill the last row: a value is missing or one too many)
      if (loop.values.length % n) { const v = loop.values.slice(rows * n); B.out.unread.push({ line: v[0].line, text: v.map(x => x.v).join(' '), reason: 'unclear' }); }
      // disorder groups, separately in each disorder assembly (and model): with two or more, group 1 (or the first one
      // listed) is read with the atoms outside any group
      const none = v => /^[.?]$/.test(v), keyOf = row => [mi >= 0 ? row[mi].v : '', dai >= 0 && !none(row[dai].v) ? row[dai].v : ''].join('\u0000');
      const groupsOf = new Map();
      if (di >= 0) for (let r = 0; r < rows; r++) {
        const row = loop.values.slice(r * n, r * n + n), g = row[di].v; if (none(g)) continue;
        const k = keyOf(row); if (!groupsOf.has(k)) groupsOf.set(k, []); if (!groupsOf.get(k).includes(g)) groupsOf.get(k).push(g);
      }
      const keepGroup = new Map([...groupsOf].filter(([, g]) => g.length >= 2).map(([k, g]) => [k, g.includes('1') ? '1' : g[0]]));
      let model = null, keepAlt = new Map();
      for (let r = 0; r < rows; r++) {
        const row = loop.values.slice(r * n, r * n + n), line = row[xi].line;
        const m = mi >= 0 ? row[mi].v : '';
        if (!B.current || B.current.block !== b || m !== model) { const s = B.open([b.name, mi >= 0 && m ? `MODEL ${m}` : ''].filter(Boolean).join(' '), line); s.block = b; model = m; keepAlt = new Map(); }
        if (di >= 0 && !none(row[di].v) && keepGroup.has(keyOf(row)) && row[di].v !== keepGroup.get(keyOf(row))) { B.fix(line, 'altLoc'); continue; }
        if (ai >= 0 && !/^[.?]$/.test(row[ai].v)) { const res = ri.map(k => row[k].v).join(' '); if (!keepAlt.has(res)) keepAlt.set(res, row[ai].v); if (row[ai].v !== keepAlt.get(res)) { B.fix(line, 'altLoc'); continue; } }
        let x = cifNum(row[xi].v), y = cifNum(row[yi].v), z = cifNum(row[zi].v);
        if (M) [x, y, z] = [M[0][0] * x + M[0][1] * y + M[0][2] * z, M[1][1] * y + M[1][2] * z, M[2][2] * z];
        const label = li >= 0 ? row[li].v : '';
        // without type symbols: a label of two capitals that is the residue (comp) name is a two-letter element (FE in FE)
        const comp = ci >= 0 ? row[ci].v.toUpperCase() : '', two = /^[A-Z]{2}\d*$/.test(label) && comp === label.replace(/\d+$/, '') && Z_OF[cap(comp)] ? el(comp) : null;
        const typed = si >= 0 && !/^[.?]$/.test(row[si].v) ? el(row[si].v) : null;
        let got = typed || two || (comp === 'MSE' && /^SE/i.test(label) ? el('Se') : null) || labelEl(label);
        // a label in capitals whose first two letters are also an element (FE1: F or Fe): the element of the formula
        // (_chemical_formula_sum) is taken; without a formula that has one of them, the label is reported (IN1 in InCl3)
        const lead2 = /^[A-Z]{2}/.test(label) ? cap(label.slice(0, 2)) : '';
        if (!typed && !two && got && got.sym.length === 1 && lead2 && Z_OF[lead2] && !BIO_RESIDUES.has(comp)) {
          const f = formulaCounts(b.items.get('_chemical_formula_sum') ?? b.items.get('_chemical_formula.sum') ?? '');
          if (f[lead2] && !f[got.sym]) got = el(lead2);
          else if (!(f[got.sym] && !f[lead2])) (B.current.ambiguous ||= new Set()).add(label.slice(0, 2));
        }
        B.add(got, x, y, z, line, label);
      }
    }
  }
  // fractional coordinates with fewer atoms than the formula of the block (_chemical_formula_sum; hydrogen is left out
  // because it is often not located): the molecule may lie on a symmetry element, the rest generated by symmetry
  let part = false;
  B.out.structures.forEach((s, i) => {
    if (!s.block.fract) return;
    const f = formulaCounts(s.block.items.get('_chemical_formula_sum') ?? s.block.items.get('_chemical_formula.sum') ?? '');
    const want = Object.entries(f).reduce((n, [e, k]) => n + (e === 'H' ? 0 : k), 0);
    const got = s.rows.filter(a => a.sym !== 'H').length;
    if (want && got && got < want * 0.95) { B.out.notices.push({ kind: 'cifPart', structure: i, got, want }); part = true; }
  });
  B.out.structures.forEach((s, i) => { if (s.ambiguous) B.out.notices.push({ kind: 'labelOne', structure: i, names: [...s.ambiguous] }); delete s.ambiguous; });
  for (const s of B.out.structures) delete s.block;
  if (fract && !part) B.out.notices.push({ kind: 'cifAsym' });
  return B.out;
}

// ---- CML ----
function readCml(lines) {
  // comments, CDATA sections and processing instructions are not read (kept as spaces and line breaks, so that the
  // line numbers stay)
  const B = builder(lines, 'CML'), text = lines.join('\n').replace(/<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)/g, m => m.replace(/[^\n]/g, ' '));
  const starts = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const lineAt = pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo + 1; };
  const attrs = tag => { const a = {}; const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let m; while ((m = re.exec(tag))) a[m[1]] = m[2] ?? m[3]; return a; };
  // the charge and multiplicity of a molecule (formalCharge, spinMultiplicity), or the sum of the formal charges of its atoms
  // (a ">" inside a quoted value, title="1a -> 1b", does not end the tag)
  const re = /<(?:\w+:)?(molecule|atom|atomArray)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g; let m, name = '', fresh = true, mol = {}, atomCharge = null;
  const close = () => { if (!B.current) return; const q = mol.formalCharge != null && /^[+-]?\d+$/.test(mol.formalCharge) ? parseInt(mol.formalCharge, 10) : atomCharge; if (q != null) B.current.charge = q; if (/^\d+$/.test(mol.spinMultiplicity || '') && +mol.spinMultiplicity >= 1) B.current.mult = parseInt(mol.spinMultiplicity, 10); };
  while ((m = re.exec(text))) {
    const a = attrs(m[0]), line = lineAt(m.index);
    if (m[1] === 'molecule') { if (!fresh) close(); name = a.title || a.id || ''; fresh = true; mol = a; atomCharge = null; continue; }
    if (!a.elementType) continue;
    if (fresh || !B.current) { B.open(name, line); fresh = false; }
    if (m[1] === 'atomArray') {
      // the compact form: the elements and coordinates of all atoms as lists in attributes of one atomArray
      const list = k => (a[k] == null ? null : a[k].trim().split(/\s+/).filter(Boolean)), els = list('elementType'), flat = a.x3 == null && a.x2 != null;
      const xs = list(flat ? 'x2' : 'x3'), ys = list(flat ? 'y2' : 'y3'), zs = flat ? els.map(() => '0') : list('z3'), ids = list('atomID') || [], qs = list('formalCharge');
      // (every list given must have one item for each atom, and the charges must be integers)
      if (!xs || !ys || !zs || [xs, ys, zs].some(v => v.length !== els.length) || (a.atomID != null && ids.length !== els.length) || (qs && (qs.length !== els.length || !qs.every(v => /^[+-]?\d+$/.test(v))))) { B.out.unread.push({ line, text: (lines[line - 1] || '').trim().slice(0, 200), reason: 'tooFew' }); continue; }
      if (qs && qs.length === els.length && qs.every(v => /^[+-]?\d+$/.test(v))) atomCharge = (atomCharge || 0) + qs.reduce((t, v) => t + parseInt(v, 10), 0);
      els.forEach((e, k) => B.add(el(e), num(xs[k]), num(ys[k]), num(zs[k]), line, ids[k] || ''));
      continue;
    }
    if (/^[+-]?\d+$/.test(a.formalCharge || '')) atomCharge = (atomCharge || 0) + parseInt(a.formalCharge, 10);
    const flat = a.x3 == null && a.x2 != null;
    B.add(el(a.elementType), num(flat ? a.x2 : a.x3 ?? ''), num(flat ? a.y2 : a.y3 ?? ''), flat ? 0 : num(a.z3 ?? ''), line, a.id || '');
  }
  if (!fresh) close();
  return B.out;
}

// ---- Gaussian cube ----
function cubeHeader(lines) {
  if (lines.length < 7) return null;
  // the origin and the grid vectors may be written without decimals ("2 0 0 0", "40 1 0 0"); then the atom rows must
  // have them, and each grid vector must not be zero
  const t = k => lines[k].trim().split(/\s+/), ok = a => a.length >= 4 && a.length <= 5 && /^-?\d+$/.test(a[0]) && a.slice(1, 4).every(v => Number.isFinite(num(v)));
  const h = [2, 3, 4, 5].map(t);
  // (the origin line may have a fifth item, the number of values at each point, a positive integer; the grid lines have
  // four: "1 6 0.000 0.000 0.000" and "2 1 0.630 0.630 0.630" are rows of a table, not a cube header)
  if (!h.every(ok) || h.slice(1).some(a => a.length !== 4) || (h[0].length === 5 && !/^[1-9]\d*$/.test(h[0][4]))) return null;
  const n = Math.abs(parseInt(h[0][0], 10));
  if (!n || lines.length < 6 + n) return null;
  const rows = [];
  for (let k = 0; k < Math.min(n, 3); k++) { const a = t(6 + k); if (a.length !== 5 || !/^\d+$/.test(a[0]) || !a.slice(1).every(v => Number.isFinite(num(v)))) return null; rows.push(a); }
  const dots = h.slice(1).every(a => a.slice(1, 4).every(v => /\./.test(v)));
  if (!dots && !(h.slice(1).every(a => a.slice(1, 4).some(v => num(v) !== 0)) && rows.every(a => a.slice(1).some(v => /\./.test(v))))) return null;
  // a positive number of grid points means Bohr, a negative one angstrom (the convention of Gaussian's cubegen and Open
  // Babel; cubegen itself writes Bohr)
  return { n, bohr: parseInt(h[1][0], 10) > 0 };
}
function readCube(lines) {
  const h = cubeHeader(lines), B = builder(lines, 'cube');
  B.open(lines[0], 7, h.bohr ? 'bohr' : 'angstrom');
  for (let k = 0; k < h.n; k++) { const a = lines[6 + k].trim().split(/\s+/); B.add(a.length === 5 ? byZ(parseInt(a[0], 10)) : null, num(a[2] ?? ''), num(a[3] ?? ''), num(a[4] ?? ''), 7 + k); }
  return B.out;
}

// ---- Molden ----
const ECP_CORES = new Set([2, 10, 18, 28, 36, 46, 54, 60, 68, 78]);
function readMolden(lines) {
  const B = builder(lines, 'Molden'), N = lines.length;
  for (let i = 0; i < N; i++) {
    const m = /^\s*\[atoms\]\s*(.*)/i.exec(lines[i]); if (!m) continue;
    // (the unit is "Angs" or "AU"; without it, bohr is assumed when the distances allow it, see parseSegment)
    const unit = /angs/i.test(m[1]) ? 'angstrom' : /\bau\b|a\.u|bohr/i.test(m[1]) ? 'bohr' : null, s = B.open('', i + 1, unit ?? 'bohr'); if (!unit) s.noUnit = true;
    for (let j = i + 1; j < N && !/^\s*\[/.test(lines[j]); j++) {
      const t = lines[j].trim().split(/\s+/); if (t.length < 6) continue;
      const z = parseInt(t[2], 10), symbol = /^[A-Z]{2}$/.test(t[0]) ? (Z_OF[cap(t[0])] ? { z: Z_OF[cap(t[0])], sym: cap(t[0]) } : null) : null;
      // (a symbol in capitals, "SE 1 6", is that element when the charge left agrees with it: not S)
      const named = symbol && ECP_CORES.has(symbol.z - z) ? symbol : labelEl(t[0]);
      // with an effective core potential some programs (PySCF) write the charge left after the core electrons in place of
      // the atomic number ("Au 1 19", "Cl 2 7"): the label is the element when it differs by the size of a core
      const core = z >= 1 && named && !named.isotope && ECP_CORES.has(named.z - z);
      // (atomic number 0: a ghost atom, whatever its label, "Bq 4 0" or "H 5 0"; left out as in a cube file)
      B.add(core ? named : (/^0+$/.test(t[2]) ? byZ(0) : z >= 1 ? byZ(z) : null) || named, num(t[3]), num(t[4]), num(t[5]), j + 1, t[0]);
    }
  }
  return B.out;
}

// ---- DFTB+ gen ----
// "<n> C|S|F" (cluster, supercell, supercell in fractional coordinates), a line of the symbols of the species, and n rows
// "serial, number of the species, x y z" in angstrom; after them, for S and F, the origin and three lattice vectors.
// The second number of a row is the place in the line of symbols, not an atomic number.
function genHeader(lines) {
  let i = 0; while (i < lines.length && !lines[i].trim()) i++;
  const m = /^\s*([1-9]\d{0,5})\s+([CSF])\s*$/i.exec(lines[i] || ''); if (!m) return null;
  const species = (lines[i + 1] || '').trim().split(/\s+/), n = parseInt(m[1], 10);
  if (!species[0] || !species.every(x => /^[A-Za-z]{1,2}$/.test(x) && Z_OF[cap(x)]) || i + 2 + n > lines.length) return null;
  const row = L => { const t = L.trim().split(/\s+/); return t.length === 5 && /^\d+$/.test(t[0]) && /^[1-9]\d*$/.test(t[1]) && +t[1] <= species.length && t.slice(2).every(v => Number.isFinite(num(v))) ? t : null; };
  for (let k = 0; k < n; k++) if (!row(lines[i + 2 + k])) return null;
  return { at: i, n, type: m[2].toUpperCase(), species, row };
}
function readGen(lines) {
  const h = genHeader(lines), B = builder(lines, 'DFTB+ gen'), first = h.at + 2;
  let cell = null;
  if (h.type === 'F') {
    // fractional coordinates: the three lattice vectors are the lines after the origin
    const v = [1, 2, 3].map(k => (lines[first + h.n + k] || '').trim().split(/\s+/).map(num));
    if (v.every(a => a.length === 3 && a.every(Number.isFinite))) cell = v;
    else { B.out.unread.push({ line: h.at + 1, text: lines[h.at].trim(), reason: 'unclear' }); return B.out; }
  }
  B.open('', h.at + 1);
  for (let k = 0; k < h.n; k++) {
    const t = h.row(lines[first + k]), f = t.slice(2).map(num);
    const [x, y, z] = cell ? [0, 1, 2].map(c => f[0] * cell[0][c] + f[1] * cell[1][c] + f[2] * cell[2][c]) : f;
    B.add(el(cap(h.species[+t[1] - 1])), x, y, z, first + k + 1);
  }
  B.current.declared = h.n;
  return B.out;
}

// ---- Chemical JSON (.cjson) ----
function readCjson(lines) {
  const B = builder(lines, 'Chemical JSON');
  let j; try { j = JSON.parse(lines.join('\n')); } catch { return B.out; }
  const zs = j?.atoms?.elements?.number, c = j?.atoms?.coords?.['3d'];
  if (!Array.isArray(zs) || !Array.isArray(c) || c.length !== 3 * zs.length) return B.out;
  // every atomic number must be an integer from 0 to 118 (6.5 or "6" is not read)
  if (!zs.every(z => Number.isInteger(z) && z >= 0 && z <= 118)) { B.out.unread.push({ line: 1, text: '"number": ' + JSON.stringify(zs).slice(0, 150), reason: 'badNumber' }); return B.out; }
  // every coordinate must be a number (null or "" is not 0): otherwise the structure is not read
  if (!c.every(v => typeof v === 'number' && Number.isFinite(v))) { B.out.unread.push({ line: 1, text: '"3d": ' + JSON.stringify(c).slice(0, 150), reason: 'badNumber' }); return B.out; }
  const s = B.open(j.name || '', 1);
  zs.forEach((z, k) => B.add(byZ(Number(z)), c[3 * k], c[3 * k + 1], c[3 * k + 2], 1));
  if (Number.isInteger(j?.properties?.totalCharge)) s.charge = j.properties.totalCharge;
  if (Number.isInteger(j?.properties?.totalSpinMultiplicity)) s.mult = j.properties.totalSpinMultiplicity;
  return B.out;
}

export function detectFormat(lines) {
  const head = lines.slice(0, 5).join('\n');
  if (/^\s*\{/.test(head) && lines.some(L => /"chemical ?json"/i.test(L))) return 'cjson';
  let pdb = 0;
  for (const L of lines) {
    if (/^@<TRIPOS>ATOM/i.test(L)) return 'mol2';
    if (/^[ \d]{6}.*\bV2000\s*$|^\s*\d+\s+\d+\s.*\bV2000\s*$|^\s*0\s+0\s.*\bV3000\s*$/.test(L)) return 'mol';
    if (/^\s*\[atoms\]/i.test(L)) return 'molden';
    // (also with the tags of a loop on one line: "_atom_site_label _atom_site_fract_x ...")
    if (/^\s*(?:loop_\s+)?(?:_\S+\s+)*_atom_site[_.](?:fract|cartn)_x\b/i.test(L)) return 'cif';
    if (rePdbAtom.test(L) && /\d\.\d/.test(L)) pdb++;
  }
  if (pdb) return 'pdb';
  // CML: attributes of an atom tag may be on lines of their own
  if (lines.some(L => /<(?:\w+:)?atom(?:Array)?\b/.test(L)) && /<(?:\w+:)?atom(?:Array)?\b(?:[^>"']|"[^"]*"|'[^']*')*?\belementType\s*=/.test(lines.join('\n'))) return 'cml';
  if (cubeHeader(lines)) return 'cube';
  if (genHeader(lines)) return 'gen';
  return null;
}

const reMoldenRow = /^\s*[A-Za-z]\S*\s+\d+\s+\d+(?:\s+\S*\d\S*){3}(?:\s|$)/;
// Which lines of a text belong to the records of a format (one boolean for each line). A text that is one file, as a cube or
// Chemical JSON, belongs to it as a whole.
export function formatLines(lines, kind) {
  // (a comment of a CIF, "# ...", counts as an empty line)
  const N = lines.length, used = new Array(N).fill(false), blank = i => !lines[i].trim() || (kind === 'cif' && /^\s*#/.test(lines[i])), mark = (a, b) => { for (let i = Math.max(0, a); i <= Math.min(b, N - 1); i++) used[i] = true; };
  // the lines from i on up to the next empty line (in a text with an empty line after each line: up to a line with another number of words)
  const double = lines.filter(l => !l.trim()).length > 0.4 * N, words = i => lines[i].trim().split(/\s+/).length;
  // (also after one to three empty lines when the row under it is of the same kind: as many words, as many decimals, the same kind of first word)
  const kindOf = i => `${words(i)} ${(lines[i].match(/(?:^|\s)[-−–]?\d*\.\d/g) || []).length} ${/^\s*[A-Za-z]/.test(lines[i])}`;
  // (four words, "O1 0.1 0.2 0.3", can also be a plain table under the block: then a label with a number, or one or two rows only, which
  // would not be read as a table of their own)
  const goesOn = i => { if (words(i) > 4 || /^\s*[A-Za-z]{1,2}\d/.test(lines[i])) return true; let k = i; while (k < N && !blank(k) && kindOf(k) === kindOf(i)) k++; return words(i) === 4 && k - i < 3; };
  const after = i => { let m = i + 1; while (m < N && m - i <= (kind === 'cif' ? 6 : 3) && blank(m)) m++; return m < N && !blank(m) ? m : 0; };
  const block = i => { for (; i + 1 < N; i++) { if (!blank(i + 1)) continue; const m = after(i); if (m && lines.slice(i + 1, m).every(l => l.trim())) { i = m - 1; continue; } if (m && !blank(i) && kindOf(i) === kindOf(m) && goesOn(m)) { i = m - 1; continue; } if (!double || i + 2 >= N || blank(i + 2) || (words(i + 2) !== words(i) && !/^\s*(?:[_@]|loop_)/i.test(lines[i]))) break; i++; } return i; };
  if (kind === 'pdb') {
    const re = /^(?:ATOM|HETATM|ANISOU|SIGATM|SIGUIJ|TER|CONECT|LINK|SSBOND|CISPEP|SITE|MODEL|ENDMDL|END|MASTER|HEADER|OBSLTE|TITLE|SPLIT|CAVEAT|COMPND|SOURCE|KEYWDS|EXPDTA|NUMMDL|MDLTYP|AUTHOR|REVDAT|SPRSDE|JRNL|REMARK|DBREF|SEQADV|SEQRES|MODRES|HET|HETNAM|HETSYN|FORMUL|HELIX|SHEET|CRYST1|ORIGX\d|SCALE\d|MTRIX\d)(?:\s|\d|$)/;
    for (let i = 0; i < N; i++) if (re.test(lines[i])) used[i] = true;
  } else if (kind === 'mol') {
    for (let i = 0; i < N; i++) {
      if (!/\bV[23]000\s*$/.test(lines[i])) continue;
      // (the three lines above, name, program and comment; the data of an SDF record go on to "$$$$")
      let j = i + 1; while (j < N && !/^M\s+END|^\$\$\$\$/.test(lines[j]) && !/\bV[23]000\s*$/.test(lines[j])) j++;
      let k = j; while (k < N && !/^\$\$\$\$/.test(lines[k]) && !/\bV[23]000\s*$/.test(lines[k])) k++;
      const end = k < N && /^\$\$\$\$/.test(lines[k]) ? k : j < N && /^M\s+END/.test(lines[j]) ? j : j - 1;
      let a = i; while (a > i - 3 && a > 0 && !used[a - 1] && !/\d\.\d+\s+[-−–]?\d+\.\d+/.test(lines[a - 1])) a--;
      mark(a, end); i = Math.max(i, end);
    }
  } else if (kind === 'mol2') {
    let a = -1, z = -1; for (let i = 0; i < N; i++) if (/^@<TRIPOS>/i.test(lines[i])) { if (a < 0) a = i; let k = i + 1; while (k < N && blank(k)) k++; z = k < N && !/^@/.test(lines[k]) ? block(k) : i; }
    mark(a, z);
  } else if (kind === 'molden') {
    // (sections other than the title and the atoms hold values to the end of the file)
    for (let i = 0; i < N; i++) {
      if (!/^\s*\[[A-Za-z]/.test(lines[i])) continue;
      if (/^\s*\[(?:molden format|title)\]/i.test(lines[i])) { used[i] = true; if (/title/i.test(lines[i])) mark(i, block(i)); continue; }
      if (!/^\s*\[atoms\]/i.test(lines[i])) { mark(i, N - 1); break; }
      // (its rows "symbol, number, atomic number, x y z", also after an empty line or a page break between them)
      let j = i; for (let k = i + 1; k < N && k - j <= 8 && !/^\s*\[/.test(lines[k]); k++) if (words(k) === 6 || reMoldenRow.test(lines[k])) { if (k - j > 1 && !reMoldenRow.test(lines[k])) break; j = k; }
      mark(i, j); i = j;
    }
  } else if (kind === 'cif') {
    // from the first tag to the end of the rows of the last one, with the text fields between semicolons
    const tag = i => /^\s*(?:data_|loop_|save_|global_|_[A-Za-z]\S*[._]\S)/i.test(lines[i]); let a = -1, z = -1;
    for (let i = 0; i < N; i++) {
      if (tag(i)) { if (a < 0) a = i; z = i; continue; }
      if (a >= 0 && lines[i][0] === ';') { let j = i + 1; while (j < N && lines[j][0] !== ';') j++; i = z = Math.min(j, N - 1); }
    }
    // (the rows of the last loop after an empty line under its tags: as many words as tags)
    if (a >= 0 && z + 1 < N && blank(z + 1) && /^\s*_\S+\s*$/.test(lines[z])) {
      let n = 0; for (let i = z; i >= a && (blank(i) || /^\s*_\S+\s*$/.test(lines[i])); i--) if (!blank(i)) n++;
      const m = after(z); if (m && words(m) === n) z = m;
    }
    if (a >= 0) mark(a, block(z));
  } else if (kind === 'cml') {
    const tags = lines.map((l, i) => (/<[/?!]?[A-Za-z]|>/.test(l) ? i : -1)).filter(i => i >= 0); if (tags.length) mark(tags[0], tags[tags.length - 1]);
  } else mark(0, N - 1);
  return used;
}

const READERS = { mol: readMol, mol2: readMol2, pdb: readPdb, cif: readCif, cml: readCml, cube: readCube, molden: readMolden, cjson: readCjson, gen: readGen };

// (part: the lines are those of a longer text; what stands around the records is not read as a part of them)
export function readFormat(lines, part = false) {
  const kind = detectFormat(lines);
  if (!kind) return null;
  const used = part && kind !== 'pdb' ? formatLines(lines, kind) : null;
  const out = READERS[kind](used ? lines.map((l, i) => (used[i] ? l : '')) : lines, part); out.kind = kind;
  // (an empty record is left out; the notices point to the structures that are kept)
  const at = new Map(); let n = 0;
  out.structures.forEach((s, i) => { if (s.rows.length) at.set(i, n++); });
  out.structures = out.structures.filter(s => s.rows.length);
  out.notices = out.notices.filter(x => x.structure == null || at.has(x.structure)).map(x => (x.structure == null ? x : { ...x, structure: at.get(x.structure) }));
  // structures drawn in two dimensions (all z = 0) are common in MOL and CML files
  if (kind === 'mol' || kind === 'cml') out.structures.forEach((s, i) => { if (s.rows.length >= 3 && s.rows.every(a => a.zc === 0)) out.notices.push({ kind: 'flat', structure: i }); });
  // fractional coordinates without a cell are not passed on to be read as Cartesian coordinates
  // nor are a fractional gen block without its lattice or Chemical JSON and CML with unreadable atoms
  return out.structures.length || out.notices.some(n => n.kind === 'cifNoCell') || ((kind === 'cjson' || kind === 'cml' || kind === 'gen') && out.unread.length) ? out : null;
}

// Words around the atoms: names of structures, energies, units, charge and multiplicity, running titles and page numbers.
import { gaussianUnits } from './export.js?v=20261230-4';
import { reEnergyWord, MINUS_CLASS, reDownloaded, isNum, elementOf } from './tokens.js?v=20261230-4';

export const reSeparator = /^[-=_*#~.\u2010-\u2015─-╿\s]{3,}$/;
export const reHeader = /standard orientation|input orientation|z-matrix orientation|^symbolic\s+z-matrix:?(?:\s+S\d{1,4})?$|center\s+atomic|number\s+number|coordinates?\s*[([]|^cartesian\s+coordinates?:?$|^(?:atom|atoms|element|symbol|label|center|no\.?|#)?\s*x\s+y\s+z\b|^(?:atom|element|symbol|label|no\.?|number|num\.?|index|serial)\b.*\bx\b.*\by\b.*\bz\b|^xyz:?$|^\$|^\*\s*xyz|^\*$|^end$|^(?:#|%)\S|^-{2,}\s*link1|^no\s+lb\s+za|^nr\s+atom\s+charge\s+x\s+y\s+z$/i;
// the running title of supporting information, alone or with the page number, a space between them or not
// ("Supporting Information", "S70Supporting Information", "Supplementary Material S7"): never the name of a structure
const RUN_TITLE = '(?:electronic\\s+)?(?:supporting|supplementary|supplemental)\\s+(?:information|materials?)(?:\\s+\\(E?SI\\))?';
export const reRunTitle = new RegExp(`^${RUN_TITLE}$`, 'i'), reRunTitlePage = new RegExp(`^(?:S?-?\\d{1,4}\\s*${RUN_TITLE}|${RUN_TITLE}\\s*S?-?\\d{1,4})$`, 'i');
export const reRunTitleStart = new RegExp(`^(?:S?-?\\d{1,4}\\s*${RUN_TITLE}|${RUN_TITLE}\\s*S?-?\\d{1,4})(?=\\s|$)`, 'i');
export const rePageJunk = /^(?:\d{1,4}|SI?\s?-?\s?\d{1,4}|(?:page|p\.)\s*S?-?\d+(?:\s*(?:\/|of)\s*\d+)?|S?\d+\s*(?:\/|of)\s*S?\d+|[-–—]\s*S?\d(?:\s?\d){0,3}\s*[-–—])$/i;
// the line of the publisher set at the side of a page, cut to the host ("Downloaded from pubs.acs.org/journal/"); passed
// over between rows with atom numbers, whose order the numbers give
export const reDownloadedHost = /^Downloaded (?:from|via|by)\s+\S+$/;
export const reContinued = /(?:^|[\s(])(?:cont(?:inued|'d|\.)|続き)\)?\s*$/i;
// column headings: X Y Z, after a word each ("IM x y z", "Atom X Y Z Atom X Y Z")
// column headings of two or more columns in one line ("Centre number Atom type")
export const headWordsOnly = s => { const w = s.trim().split(/\s+/); return reColumnHeads.test(s.trim()) || (w.length >= 3 && w.every(x => reHeadWord.test(x)) && /coordinates/i.test(s)); };
const reColumnHeads = /^(?:(?:cent(?:er|re)|atom(?:ic)?|element)s?\s+(?:numbers?|no\.?|types?|symbols?|labels?)(?:\s+|$)){1,3}$/i;
// the heading of every structure in some output, in one line or two, which names none ("Final structure in terms of initial ⏎
// Cartesian coordinates:")
export const reGeneralHead = /^(?:(.*\S)\s+)?(final structure in terms of initial(?:\s+cartesian(?:\s+coordinates)?)?\s*:?)$/i;
export const reXYZHeads = /^(?:\S+\s+)?x\s+y\s+z(?:\s+\S+\s+x\s+y\s+z)*$/i;
export const reColumnHead = /^(?:symbols?|atoms?|elements?|atom\s+(?:type|symbol)|center|centre|rows?|#|atomic|type|(?:atomic\s+)?(?:number|no\.?)|[XYZxyz](?:\s*[(/\[]\s*(?:Å|A|angstroms?|bohr)\s*[)\]]?)?)$/i;
// a running head or foot that ends with the page number ("Version December 7, 2019 submitted to Materials S7 of S31")
export const rePageTail = /(?:^|\s)(?:S\d{1,4}\s*(?:\/|of)\s*S\d{1,4}|page\s+S?\d{1,4}(?:\s*(?:\/|of)\s*S?\d{1,4})?|for\s+peer\s+review\s+\d{1,4}\s+of\s+\d{1,4})$/i;
// (the same as whole words, for a name before the symbol of its energy: "SE-ES, E = -929.99" names SE-ES)
const reEnergyWordLead = /^[Δ∆]?(?:(?:E|G|H|U|S|HF|MP2|CCSD|ZPE|ZPVE|SCF)(?![\w-])|(?:energy|energies|electronic|gibbs|free|enthalpy|sum|total|thermal|zero|imaginary|lowest|freq\w*|nimag|number|charge|multiplicity)(?!\w)|エネルギー|電荷)/i;
// the symbol of an energy with its index ("EZP", "Etot", "G298", "E_el"), the first one that has its value after some text, and the
// words of an energy at the end of the text before the value ("TS1 SCF energy", "Conformer 1 (relative total energy")
const ENERGY_INDEX = String.raw`[EGHU](?:0|298(?:\.15)?|_\w+|E|ZP(?:V?E)?|SCF|DFT|HF|TOT|tot|el|elec|corr|rel|solv?|gas)`;
const reEnergyIndex = new RegExp(`^[Δ∆]?${ENERGY_INDEX}(?![\\w-])`);
const reEnergyValue = new RegExp(`^(.*?\\S)\\s+[Δ∆]?(?:E|G|H|HF|SCF|ZPV?E|${ENERGY_INDEX})\\s*(?:\\([^()]{1,24}\\)\\s*[‡≠]?\\s*(?:[=:：]\\s*[-−+]?\\s?\\d|[-−]\\s?\\d+\\.\\d)|[‡≠]?\\s*[=:：]\\s*[-−+]?\\s?\\d)`);
const reEnergyTail = new RegExp(String.raw`(?:^|[\s,;(–-]+|(?=Sum\s+of\s))(?:(?:avg\.?|average|mean|sum\s+of|and|total|rel(?:ative|\.)?|absolute|final|reference|internal|electron(?:ic)?|nuclear(?:\s+repulsion)?|exchange(?:-corr\.)?[^\s-]*|correlation|coulomb|dispersion|single[\s-]?point|sp|scf|r?hf|u?hf|dft|cas(?:scf|pt2)|(?:(?:c-?|ief-?)?pcm|smd|cosmo|gas[\s-]phase)|gibbs|free|thermal|corrections?\s+to|(?:un)?corrected|zero[\s-]?point|vibrational|potential|kinetic|interaction|binding|solvation|activation|reaction|formation|stabili[sz]ation|dissociation|excitation|ionization|deformation|distortion|strain|calculated|computed|optimi[sz]ed|lowest|minimum)[\s-]+)*(?:energy|energies|enthalpy|enthalpies|entropy|zpv?e)\s*(?:\([^()]*\)|(?:in|at)\s+[^\s=:]+(?:\s+K)?)?$`, 'i');
const reEnergyLead = /^[Δ∆]?(?:E|G|H|U|S|HF|MP2|CCSD|ZPE|ZPVE|SCF|energy|energies|electronic|gibbs|free|enthalpy|sum|total|thermal|zero|imaginary|lowest|freq|nimag|number|charge|multiplicity|エネルギー|電荷)/i;
// a.u. is "a.u.", "au" or "AU"; "Au" is gold ("Cartesian coordinates of the Au complex")
export const reBohr = /\bbohrs?\b|ボーア/i, reAu = /(?<![\w])(?:a\.\s?u\.?|A\.\s?U\.?|au|AU)(?![\w])|[Aa][Tt][Oo][Mm][Ii][Cc]\s+[Uu][Nn][Ii][Tt][Ss]?|原子単位/, reCoordWord = /coordinat|cartesian|geometr|xyz|\bstructures?\b|\b(?:atomic\s+)?positions\b|\borientation\b|座標/i;
// (a name that begins with the letters of an energy: Hf is hafnium, not the Hartree-Fock energy HF, and "H atom", "E isomer" are no enthalpy or energy)
const reLetterName = /^(?:Hf(?![a-z])|(?:[EGHSU]|HF)\s+(?:[Aa]tom|isomer|conformer|enantiomer|form|configuration|molecule|dimer|state|structure|complex)\b)/, energyLed = s => reEnergyLead.test(s) && !reLetterName.test(s);
export const energyWordLed = s => reEnergyWordLead.test(s) && !reLetterName.test(s);
const reAngstrom = /angstr|angstroem|Ångstr|[ÅÅ]|オングストローム/i;
const reNotCoordUnit = /hartrees?\s*\/\s*bohr|force|gradient|勾配/i;
// headings of tables that have the layout of coordinates but hold other values
// headings of tables that are not coordinates: forces, gradients, displacements, and the normal modes of a Gaussian
// frequency calculation ("Frequencies --", "IR Inten --", "Atom  AN  X  Y  Z")
// tables of NMR shifts, atomic charges or energies per atom under their heading ("1H NMR chemical shifts (ppm)", "NBO
// charges", "Energy (Hartree)"); not on a line about coordinates or a Gaussian route line ("# B3LYP/6-31G(d) NMR")
export const reValueTable = /spin\s+(?:densit(?:y|ies)|populations?)|fukui|wiberg|mayer\s+bond|bond\s+(?:lengths?|distances?|orders?|ind(?:ex|ices))|(?:selected|key|main|important|interatomic)\s+(?:lengths?|distances?)|chemical\s+shifts?|shielding|\bppm\b|\bnmr\b|\bnbo\b|mulliken|hirshfeld|natural\s+(?:population|charges?)|\b(?:atomic|partial|esp|cm5|apt)\s+charges?\b|^(?:\S+\s+)?charges\s*(?:\([^)]*\))?$|^(?:electronic\s+|total\s+|relative\s+|free\s+)?energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
export const reOtherTable = /hartrees?\s*\/\s*bohr|frequencies\s*--|red\.\s*masses\s*--|frc\s+consts\s*--|ir\s+inten\s*--|^\s*atom\s+an\b/i;
export const reEnergyHead = /^(?:electronic\s+|total\s+|relative\s+|free\s+)?energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
// headings of tables of a quantity of each atom (shifts, charges, energies with a unit)
export const reQuantityHead = /chemical\s+shifts?|shielding|\bppm\b|mulliken|hirshfeld|natural\s+(?:population|charges?)|\b(?:atomic|partial|esp|cm5|apt)\s+charges?\b|^(?:\S+\s+)?charges\s*(?:\([^)]*\))?$|energ(?:y|ies)\s*[(\[]\s*(?:hartrees?|a\.?u\.?|(?:kcal|kj)\s*(?:\/\s*mol|mol\s*(?:-|−|\^-)?\s*1|mol⁻¹)|ev)\s*[)\]]$/i;
// (words of a method, not of a table: "Force field optimized coordinates", "generalized gradient approximation")
export const reMethodWord = /\b(?:molecular\s+)?force[\s-]*fields?\b|\bgradient[\s-]*(?:approximation|corrected|optimi[sz](?:ed|ation)|based|descent)\b/gi;
export const reOtherWord = /\bforces?\b|gradient|displacement|velocit|勾配/i;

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
export function unitOf(text) {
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
  // (a length after its value is the unit of that value, as of a distance that names a point of a scan, "F1–F2 = 2.674 bohr")
  const rest = text.replace(reOtherUnit, ' ').replace(/\d\.\d+\s*(?:[ÅÅ]|angstroms?|bohrs?)(?![A-Za-z])/gi, ' ');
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
export const unitOnly = text => !/[A-Za-z0-9\u3040-\u30FF\u4E00-\u9FFF]/.test(text.replace(/(?<![\w])(?:[aA]\.\s?[uU]\.?|au|AU)(?![\w])/g, '').replace(/\b(?:all|are|is|in|of|the|given|reported|listed|units?|cartesian|coordinates?|optimized|geometr(?:y|ies)|xyz|bohrs?|angstroe?ms?|nm|pm|\u00C5ngstr\u00F6ms?|atomic)\b/gi, '').replace(/[\u00C5\u212B]|座標|単位|ボーア|オングストローム|原子単位|直交|は|の|で|す|を|示|。/g, ''));

// a method and basis set ("B3LYP/6-31G(d)", "ωB97X-D/def2-TZVP (SMD, DCM)")
export const reGapFile = /\.(?:log|out|gjf|com|xyz|fchk|chk)\b/i;
export const reBasisSet = /\/\s*(?:6-31|6-311|3-21|def2-|ma-def2|(?:aug-|jun-|may-)?cc-p|sto-3g|lanl2dz|sdd\b|tzvp|svp)/i;
// (a wavenumber may run on into its unit: "Lowest Frequency = 11.5986cm-1")
const reEnergyNumber = new RegExp(`(?:^|[\\s=:：(,])[${MINUS_CLASS}+-]?\\d+(?:\\.\\d+)?(?:(?=cm(?:[${MINUS_CLASS}-]1|⁻¹)(?![\\w.]))|(?![\\w.]))`);
// A name from a line of text: the text itself, or the part before the number of a line like "TS1: -1234.5 Hartree".
export const reCutSymbol = /^[a-z](?:\s+[-−]?\d+\.\d{3,}){3}$/;
// characters of the Symbol font that a PDF gives as private ones (U+F044 for the capital delta, U+F02D for the minus sign)
const SYMBOL_FONT = 'abgdezhqiklmnxoprstufjcywABGDEZHQIKLMNXOPRSTUFCYW()+,-./:;<=>[]{|}0123456789\xA2\xB2\xB0\xB1\xB4\xB7', SYMBOL_TEXT = 'αβγδεζηθικλμνξοπρστυφφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ()+,−./:;<=>[]{|}0123456789′″°±×•';
export const fromSymbolFont = s => /[\uF020-\uF0FF]/.test(s) ? s.replace(/[\uF020-\uF0FF]/g, c => SYMBOL_TEXT[SYMBOL_FONT.indexOf(String.fromCharCode(c.charCodeAt(0) - 0xF000))] ?? c) : s;
// a line as it is read for a name: the characters of the Symbol font, and a minus sign that was copied as several hyphens with a
// soft hyphen among them ("B3LYP-\u00AD\u2010D3", "E = -\u00AD\u2010563.92") as one
const reSoftMinus = new RegExp(`[-${MINUS_CLASS}]\\u00AD(?:[-${MINUS_CLASS}]|(?=\\.?\\d))`, 'g');
// (and a run of more than eight spaces as eight: the expressions for results have several places where spaces may stand, and take a
// time that grows with the third power of the length of a run)
const plainLine = raw => { const s = fromSymbolFont(raw).replace(/\s{9,}/g, '        '); return s.includes('\u00AD') ? s.replace(reSoftMinus, '-') : s; };
// lines that hold a result or a method and no name: the number of imaginary frequencies ("no imaginary frequency", "νi = -123 cm-1",
// "ni = 0"), an energy with its index or a part of it ("ESCF = -232.0171 Ha", "Nuclear repulsion energy = 868.2"), a row of a table of charges, a method in parentheses,
// a reference, the line of Olex2 and headings of columns
// (also the end of the reference of Gaussian, "Inc.: Wallingford CT, 2004")
export const reReference = /^\d{1,3}\s+[A-Z]\.\s.*,\s(?:19|20)\d\d,\s\d+,\s\S+$|\bWallingford,?\s+(?:CT|Connecticut)\b/;
const reNoName = new RegExp([
  // (sentences and labels on the frequencies, a value whose label is on the line above, a label whose value was lost)
  String.raw`^(?:this|the)\s+structure\s+has\s+(?:no|one|two|\d+)\s+imaginary\s+freq`, String.raw`^all\s+(?:the\s+)?(?:\w+\s+)?frequencies\s+(?:are|were)\s+(?:real|positive)\b`, String.raw`^(?:number\s+of\s+)?negative\s+eigenvalues?\b`,
  String.raw`^[-${MINUS_CLASS}]?\s?\d+\.\d+\s*(?:hartrees?|a\.\s?u\.|au|Eh|kcal|kJ|eV)(?![\w])`, String.raw`^[^\s=]+\s*=\s*(?:hartrees?|a\.?\s?u\.?|Eh)$`,
  // (an energy in a solvent or of a single point, and a frequency, without other words: "E solvent= -2892.62", "SP = -325.0777", "freq=28.99")
  
  String.raw`^for\s+completeness\s+-\s+the\s+gibbs\b`, String.raw`^final\s+gibbs\s+free\s+energy\s*\.{3}`, String.raw`^\d+\s+cycles\.?$`, String.raw`^(?:method|molecular\s+term)\s*[:=]`, String.raw`^[ΣΠ][gu]?[+-${MINUS_CLASS}]?$`,
  // (the words of the thermochemistry of Gaussian whose value was carried to the next line)
  String.raw`^sum\s+of\s+electronic(?:\s+and(?:\s+(?:zero-?point|thermal)(?:\s+free)?)?)?$`, String.raw`^(?:zero-point|thermal)\s+correction(?:\s+to(?:\s+gibbs(?:\s+free)?)?)?$`,
  String.raw`^no\s+imaginary\s+frequenc(?:y|ies)\.?$`, String.raw`^(?:(?:C-?|IEF-?)?PCM|SMD|COSMO)\s+(?:SCF|E|G|H)\b[^=:]{0,30}[=:]\s*[-${MINUS_CLASS}]?\s?\d`, String.raw`^[νvn]i\s*[=:]\s*[-${MINUS_CLASS}]?\d+(?:\.\d+)?\s*(?:i\s*)?(?:cm.*)?$`, 
  
  String.raw`^\S+(?:\s+[+-]?\d\.\d{2}){3,}$`, String.raw`^\((?=.*(?:B3|PBE|BP86|TPSS|SCAN|M0[56]|MN1[25]|B97|LYP|LANL|SDD|def2|6-31|cc-p|TZ|SVP|MP2|CCSD|HF))(?:[\wω+*,()-]+\/)+[\wω+*,()-]+\)\.?$`,
  reReference.source, String.raw`^\d{1,3}\s+cartesians$`, String.raw`^exported\s+from\s+olex2?$`, String.raw`^energies\s+\(hartrees?\)\s+cartesian\s+coordinates\b[^:]*$`, String.raw`^no\.?\s+cartesian\s+coordinates,\s+energies$`,
  // (the comment line of extended XYZ: the cell and the columns of the rows)
  String.raw`(?:^|\s)properties\s*=\s*"?\w+:[SRIL]:\d`, String.raw`^lattice\s*=\s*"`, String.raw`^\[\s*molden\s+format\s*\]$`,
  // (headings of the tables of Molpro, NWChem, Psi4 and Q-Chem)
  String.raw`^output\s+coordinates\s+in\s+\S+(?:\s+\([^)]*\))?$`, String.raw`^geometry\s+\(in\s+\w+\)[\s,:]*$`, String.raw`^(?:i|n|no\.?|#)\s+atoms?(?:\s+[xyz](?:\s*\([^)]*\))?){3}$`, String.raw`^standard\s+nuclear\s+orientation\b.*$`].join('|'), 'i');
// a line of methods and basis sets only ("B3LYP/6-311++G(d,p) MP2/aug-cc-pVTZ"), or of a unit ("(Hartree/Particle)"); "TS2/3" and
// "2a/2b" are names
export const reFunctionalOrBasis = /B3|LYP|PBE|BP86|B97|TPSS|SCAN|M0[5-8]|M11|MN1[25]|PW[69]|B2|BH|HSE|X3|HF|DFT|MP[2-4]|CC|CAS|NEVPT|DLPNO|MRCI|QCI|xTB|GFN|AM1|PM[367]|DFTB|G[34]|CBS|APF|OPBE|SOGGA|N12|SMD|PCM|COSMO|LAN|SDD|def-?2|[36]-[23]\d|STO|DZ|TZ|QZ|SV|aug|ma-|gen|(?<!M)ECP|BS|ANO|SARC|ZORA|DKH|x2c|pob|basis/i;
const isMethod = s => /^(?:[\w()+*,'ω-]+(?:\/{1,2}[\w()+*,'ω-]+)+(?:\s+|$))+$/.test(s) && (reFunctionalOrBasis.test(s) || !/^[A-Za-z]{0,5}-?\d{1,3}[a-z]?['′]?\/[A-Za-z]{0,5}-?\d{1,3}[a-z]?['′]?$/.test(s));
// The lines over the rows of a structure hold its name, results, or both: results are "quantity = value unit", one after another,
// and the name is what stands before the first ("TS1 (SMD) E = -118.74 Hartree, 1 imaginary frequency"). The quantity is the symbol of
// an energy or a frequency with its index and what it was computed with ("E", "ΔG‡", "Gcorr", "E(RB3LYP)", "E solvent", "νmin"), or its words
// ("Sum of electronic and thermal Free Energies", "Lowest imaginary frequency"). A length or an angle is no result here, since it names
// the structures of a scan ("C11–C13 = 2.80 Å"), nor is a symbol with a small whole number and no unit ("n = 3", "S = 2").
const NUMBER = `[${MINUS_CLASS}+-]?\\s?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eEdD][${MINUS_CLASS}+-]?\\d+)?(?!\\d|\\.\\d)`;
const ENERGY_UNIT = String.raw`(?:hartrees?|a\.?\s?u\.?|eh|ha|kcal|kj|ev|cm(?:\s*[-−–]?\s*(?:\^\s*)?[-−–]?\s*1)?|cm⁻¹)(?![A-Za-z])`;
const QUANTITY_WORDS = String.raw`(?:#\s*(?:of\s+)?)?(?:(?:avg\.?|average|mean|sum|of|and|the|total|calculated|computed|energy|enthalpy|bsse|cp|counterpoise|solvent|grimme(?:['’]s)?|ee|d[234](?:\([^()\s]*\)|bj|zero)?(?!\w)|\+|rel(?:ative|\.)?|absolute|final|reference|internal|(?:one|two)[\s-]electron|electron(?:ic)?|nuclear|repulsion|exchange(?:-corr\.)?[^\s-]*|correlation|coulomb|dispersion|kinetic|interaction|binding|activation|reaction|formation|single[\s-]?point|sp|scf|dft|r?hf|mp2|gibbs|free|thermal|entropic|to|(?:un)?corrected|corrections?|zero(?:[\s-]|-\s)?point|vibrational|potential|solvation|num(?:ber)?\.?|no\.?|one|two|three|lowest|first|second|third|smallest|negative|imaginary|imag\.?|real)[\s-]+){0,10}(?:energy|enegy|energies|enthalpy|enthalpies|entropy|zpv?e|corrections?|frequency|frequencies|freqs?\.?|nimag|scf\s+done)`;
const QUANTITY_SYMBOL = String.raw`(?:(?:(?:ZPV?E|thermally|BSSE|CP|solvation)?[-\s]?corrected\s+)?[Δδ∆]{0,2}(?:[EGH]\s?[-−+]\s?(?:E|ZPV?E)|[EGH]|[RU]?O?HF|SCF|SP|EZP(?:\s?E)?|ZPV?E)[‡≠°]?(?:_?(?:\s?\d{1,3}(?:\.\d+)?\s?K(?![A-Za-z])|0|298(?:\.15)?|(?<=[GH]_?)[2-9]\d\d|ZPV?E|SCF|SFC|DFT|HF|MP2|tot(?:al)?|el(?:ec)?|corr|rel|solv?(?:ent)?|sol|gas|aq|sp|int|bind))?[‡≠°]?(?:\s+(?:(?:in\s+)?(?:solv(?:ent)?|soln?|solution|gas)|aq|tot(?:al)?|corr))?|ν_?(?:min|max|imag?|i|1)?|v(?:_?(?:min|max|imag?|i|1)|(?=\s*[=:：]\s*[-−–]?\s?\d+(?:\.\d+)?\s*i?\s*cm)))`;
// (the words may be followed by the symbol, "SCF Done: E(RB3LYP) = -118.74")
const reQuantity = new RegExp(`(?:(?<![^\\s,;(|\\[])|(?=sum\\s+of\\s+electronic\\s))(?:(${QUANTITY_WORDS}(?:\\s*,\\s*E(?=\\s*[=:：]))?)|(${QUANTITY_SYMBOL}))\\s*(?:(?:[(\\[][^()\\[\\]]{1,40}(?:\\([^()]*\\)[^()]*)?[)\\]]\\s*){0,2}(?:\\s+at\\s+\\S+\\s+K)?\\s*[=:：]|[(\\[](?:in\\s+)?${ENERGY_UNIT}[^()]{0,12}[)\\]])\\s*(?:${QUANTITY_SYMBOL}\\s*(?:\\([^()]{1,40}(?:\\([^()]*\\)[^()]*)?\\)\\s*)?[=:：]\\s*)?(${NUMBER})\\s*(?:i\\s*)?(${ENERGY_UNIT})?`, 'giu');
// (what a scan of a coordinate or a field names its points by, "Dihedral -180.0000 deg": its value is a part of the name)
const SCANNED = String.raw`(?:(?<![\w-])(?:[A-Z][a-z]?\d{0,4}[-–−]){3}[A-Z][a-z]?\d{0,4}|dihedrals?|torsions?|angles?|distances?|lengths?|scan|point|step|irc|coordinate|displacement|field|charge|[φψθχωτ]|(?<![A-Za-z])[rdq](?:\([^()\s]{1,20}\))?)`;
// a value of an energy without "=", with the words or the symbol before it ("Electronic energy -118.7393", "E (gas) -118.7393")
const reBareValue = new RegExp(`(?<![^\\s,;(|\\[])(?:(?:${QUANTITY_WORDS}|${QUANTITY_SYMBOL})\\s*(?:\\([^()]{1,40}\\)\\s*)?[=:：]?\\s*)?(?<=^|\\s)(?=[-−]\\s?\\d)(?<!${SCANNED}\\s{0,3}[=:：]?\\s{0,3})[-−]\\s?\\d{2,}\\.(?!\\d+0{3}(?!\\d)|0{3})\\d{4,}(?=\\s|$)(?!\\s*(?:deg|°|º|å|angstroms?|a(?![\\w.])|pm|nm|rad|bohr|amu|v\\/|d(?![\\w.])))`, 'iu');
// ("TS 2 Imaginary frequency = -512" is the frequency of TS 2, not a count)
// (results that have words or no "=": the symmetry, "Symmetry C5v", the share of a conformer, "Population (%) 31.4", "Imag. Freq. 0")
const reState = /(?<![^\s,;(|])(?:C(?:[1-9]\d?[vh]?|[si])|[DS]\d{1,2}[hd]?|[TOI][dh]?|[CD](?:∞|inf)[vh])\s+(?:point\s+group\s+)?symmetry\b|(?<![^\s,;(|])(?:(?:(?:molecular|electronic)\s+)?symmetry|point\s+group)\s*[:=]?\s*(?:$|(?:C[1-9]?[vhsi]?|[DS]\d{1,2}[hd]?|[TOI][dh]?|[CD](?:∞|inf)[vh])(?![\w-]))|(?<![^\s,;(|])(?:boltzmann\s+)?(?:populations?|distribution|weight)\s*(?:\(\s*%\s*\)\s*$|(?:\(\s*%\s*\)|%)?\s*[=:：]\s*\d+(?:\.\d+)?|\(\s*%\s*\)\s*\d|\d+(?:\.\d+)?\s*%|\d*\.\d)|(?<![^\s,;(|])(?:the\s+)?(?:num(?:ber|\.)?\s+of\s+(?:the\s+)?)?(?:(?:no|one|two|three|\d+)\s+)?(?:imag(?:inary|\.)|lowest)\s+freq(?:uenc(?:y|ies)|s?\.)?\s+(?:was\s+|is\s+|were\s+|are\s+)?[-−]?\d|(?<![^\s,;(|])(?![2-9]\s+imaginary\s+frequency\b)(?:no|one|two|three|\d)\s+imag(?:inary|\.)\s+(?:freq\w*|modes?)/iu;
// (a row of a table of results, its value on the line or on the next: "Electronic Energy, BS1 (a.u.) -118.739", "Imaginary frequencies (cm-1) None")
const reResultRow = new RegExp(`^(?:${QUANTITY_WORDS})(?:,\\s*\\S{1,12})?\\s*(?:\\([^()]*\\))?\\s*[:=]?\\s*(?:none|${NUMBER})?$`, 'i');
// (words that a single letter after them labels: "Complex E", "Isomer G", "vitamin D3")
const LABELED = String.raw`(?:complex|structure|geometry|isomer|conformer|conf\.?|intermediate|compound|cpd\.?|species|state|form|adduct|dimer|cluster|model|path(?:way)?|molecule|configuration|vitamin|protein|product|reactant)`;
const reLetterLabel = new RegExp(`(?:^|\\s)${LABELED}\\s+$`, 'i');
// (the symbol of an energy left at the end of a name, not the letter of the structure)
const reEnergyLetter = new RegExp(`(?<!(?:^|\\s)${LABELED})\\s+[EGH](?:\\([^()]*\\))?$`, 'i');
// (a word that a number after it numbers, "Conformer 3 imaginary mode"; in "TS1 1 imaginary mode" the number counts)
const reKindBefore = new RegExp(`(?:^|\\s)(?:${LABELED}|TS)\\s+$`, 'i');
// where the first result of a line starts, or -1
export function resultAt(s) {
  const at = firstResult(s); if (at < 0) return at;
  const before = s.slice(0, at), rest = s.slice(at);
  // the letter of a structure is not the symbol of its energy ("Complex E: E = -118.74", "Isomer G ΔG = 2.3 kcal/mol", "Complex E -118.7393"; but
  // "Complex E = -118.74" is the energy of a complex), nor is the number of vitamin D3 a dispersion correction
  const letter = (at === 0 && /^[EGH](?=\s+[Δ∆δ]?[EGH](?:\s*\([^()]*\))?\s*[=:])/.exec(rest)) || /^[EGH](?=\s*[:：]\s*[Δ∆δ]?[A-Z][^\s=:]*(?:\s*\([^()]*\))?\s*[=:])/.exec(rest) || (reLetterLabel.test(before) && (/^[EGH](?=\s+[-−Δ∆δ])/.exec(rest) || /^D[234](?=\s+(?!dispersion|correct|energ|zero|bj))/i.exec(rest)));
  if (letter) { const next = firstResult(rest.slice(letter[0].length)); if (next >= 0) return at + letter[0].length + next; }
  // nor is the number of a structure the count of its imaginary frequencies, when the frequency follows ("Conformer 1 imaginary frequency: -512 cm-1")
  const count = /^\d\s+(?=imag\S*\s+(?:freq\w*|modes?)\.?\s*(?:\([^()]*\)\s*)?[=:：]\s*[-−]?\d{2})/i.exec(rest) || (reKindBefore.test(before) && /^\d\s+(?=imag)/i.exec(rest));
  return count && /[A-Za-z]\.?\s+$/.test(before) ? at + count[0].length : at;
}
function firstResult(s) {
  const found = [s.search(reState), s.search(reBareValue)].filter(k => k >= 0);
  let at = found.length ? Math.min(...found) : -1;
  reQuantity.lastIndex = 0;
  for (let m; /[=:：()[\]]/.test(s) && (m = reQuantity.exec(s));) if (m[1] || m[4] || /[.]\d|^[-−]/.test(m[3]) || /^(?:[RU]?O?HF|.{3})/i.test(m[2].trim())) { if (at < 0 || m.index < at) at = m.index; break; }
  return at;
}
// what a line holds of the rows themselves is no part of a name: rows (a symbol and its values) after a name on one line, where
// columns were copied side by side ("IM2      C   1.2000   0.7000"), and a line of values, signs and symbols only
const reRowAfter = new RegExp(`(?:^|\\s)\\s*[A-Z][a-z]?(?:\\s+[${MINUS_CLASS}-]?\\s?\\d{1,3}\\.\\d{3,}){2,}|\\s{4,}[A-Z][a-z]?(?:\\s+[${MINUS_CLASS}-]?\\s?\\d{1,3}\\.\\d{3,}|\\s*$)|\\s\\s+\\d{1,4}\\s+\\d{1,3}\\s+(?:0\\s+)?[${MINUS_CLASS}-]?\\d{1,3}\\.\\d{4,}\\s`);
function beforeRows(s) {
  const m = reRowAfter.exec(s); if (!m) return s;
  const before = s.slice(0, m.index).trim(), symbol = /[A-Za-z]+/.exec(m[0]);
  // (the number of a row is no name before it, and a symbol alone in the middle of a line is one)
  return /^\d*$/.test(before) || (symbol && !elementOf(symbol[0])) ? s : before;
}
export const isValues = s => (/\d\.\d{3}|\d\.\d+E[-+]?\d/i.test(s) && s.replace(/[()[\]:;,%]/g, ' ').trim().split(/\s+/).every(t => isNum(t.replace(reTitleMinus, '-')) || /^[-−–+.]$/.test(t) || (t !== 'pm' && elementOf(t))));
// a heading made only of the words of headings and columns ("Optimized geometry coordinates", "Atomtype X Coordinates Y Coordinates")
const HEAD_WORDS = new Set('atom atoms atomtype atomic type types number numbers no no. center centre symbol element charge isotop isotope x y z xyz coordinate coordinates cartesian cartesians geometry geometries structure structures molecular optimized optimised final input standard orientation species in of the and for all å å angstrom angstroms ångström ångstroms'.split(' '));
const isHeadWords = s => { const w = s.toLowerCase().replace(/[()[\],:;.*]/g, ' ').trim().split(/\s+/); return w.length > 1 && (w.some(x => /^(?:coord|geom|struct|orient)/.test(x)) || 'xyz'.split('').every(x => w.includes(x))) && w.every(x => HEAD_WORDS.has(x)); };
// (what is left of a result begun on the line above: "= -118.74 Hartree", "kcal/mol population 60.0%", "A. U. after 12 cycles")
const reResultGoesOn = new RegExp(`^(?:=|downloaded\\s+(?:from|via|by)\\s+(?:https?:|\\S*\\.\\S)|a\\.?\\s?u\\.?\\s+after\\b|(?!a\\.?\\s?u\\.?\\s(?!population)[a-z]{4})${ENERGY_UNIT}\\s)`, 'i');
export const isResult = raw => {
  const s = plainLine(raw).trim();
  // (also the words of an energy only, alone or before its value: "Avg. Energy: -920.05 au")
  return reNoName.test(s) || isValues(s) || isHeadWords(s) || resultAt(s.replace(/^[(\[]\s*(?=[^()[\]]*[)\]]$)/, '')) === 0 || reResultRow.test(s) || /^property\s+value$/i.test(s) || (reResultGoesOn.test(s) && !/^Au\b/.test(s)) || (s.length < 200 && /energ|enthalp|entrop|zpv?e/i.test(s) && s.split(/[:=：]|\s[-−]?\d+\.\d/)[0].trim().replace(reEnergyTail, '') === '');
};
const reNamedThing = /^(?!.*(?:[=:：]|\d\.\d))(?=.*\b(?:conformer|isomer|minimum|structure|geometry|complex|dimer)\b)\s*(?:\S+\s+){0,5}\(?\d{1,3}[a-z]?['′]?\)?\s*$/i;
// the name of a structure in a line over its rows; a line of a result is none, but it is a heading (the rows under it are
// those of a new structure)
// (the text before a result is a name also when it begins with a word of energies or a method, "Free ligand E = ...", "MP2 geometry SCF Done: ...",
// unless it is only those words, "ZPE-corrected E = ...")
const isNameBefore = s => s.length <= 80 && !/[=:：]|\d\.\d{3}/.test(s) && titleOf(s) === s && /\b(?:ligand|complex|intermediate|structure|geometry|conformer|isomer|minimum|dimer|TS|mode|state|product|reactant|adduct|molecule|cation|anion|radical|configuration)\b/i.test(s) && (!/\b(?:energy|energies|enthalpy|entropy|correct\w*)\b/i.test(s) || /\b(?:ligand|complex|intermediate|structure|geometry|conformer|isomer|minimum|dimer|TS|product|reactant|adduct)(?:\s+\d{1,3}[a-z]?['′]?)?$/i.test(s));
export function nameOf(raw) {
  const line = beforeRows(plainLine(raw));
  if (isResult(line)) return '';
  const name = titleOf(line), at = name ? resultAt(name) : -1;
  // (a name that has a word of energies, "Lowest-energy conformer of 3", "ZPE-corrected structure 3")
  if (!name) { const end = resultAt(line), lead = (end > 0 ? line.slice(0, end) : line).replace(reNameEnd, ''); if (reNamedThing.test(lead) || (end > 0 && isNameBefore(lead))) return lead.trim(); }
  if (at === 0) return '';
  // (the name of a line of results, without the symbol of an energy left before them, "Conformer 2 E ΔE = 1.20")
  const cut = at > 0 ? name.slice(0, at).replace(reNameEnd, '').replace(/^[-−Δ∆δ]/.test(name.slice(at)) ? reEnergyLetter : /$^/, '') : name.replace(/[\s,;:]+SCF\s+Done$/i, '');
  return (at > 0 && /[=＝]/.test(cut) ? name : cut).replace(/[\s,;]+$/, '');
}
export const isHeading = raw => titleOf(raw) !== '';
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
export const reThermo = /^(?=.{0,120}?\s(?:sum\s+of\s+electronic|zero-point\s+correction|thermal\s+correction))(\S(?:.*?\S)?)\s+((?:sum\s+of\s+electronic\s+and\s+(?:zero-point|thermal(?:\s+free)?)\s+(?:energies|energy|enthalpies|enthalpy)|zero-point\s+correction|thermal\s+correction\s+to\s+(?:gibbs\s+free\s+)?(?:energy|enthalpy))\s*(?:\([^()]*\)\s*)?[=:]\s*[-−]?\s?\d.*)$/i;
// (a method at the start of the label of an energy)
const reFunctional = /^(?:[ωw]B97|B3LYP|CAM-B3LYP|M0[56]|MN15|PBE|TPSS|BP86|r2SCAN|MP2|CCSD|DLPNO)\S*(?:\s|$)/i;
// what stands between a name and its result ("TS with one imaginary frequency")
const reNameEnd = /(?:[\s,;:(|[]|\s[–—/]|\s(?:with|has|having|shows|showing)(?=[\s(]*$))+$/;
const reScanPoint = new RegExp(`^(?:(?=.*[=:]|${SCANNED}\\b|[φψθχωτ]).{1,60}?[\\s=:]\\s*[${MINUS_CLASS}+-]?\\d+(?:\\.\\d+)?\\s*(?:[ÅÅ]|A|pm|nm|°|º|deg(?:rees?|\\.)?)|(?![EGHU][\\s=]|[ΔΔ∆]|(?:R?O?HF|SCF|ZPV?E)\\b)[^\\s=]{1,20}\\s*=\\s*[${MINUS_CLASS}+-]?\\d{1,3}(?:\\.\\d{1,3})?)$`, 'i');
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
  // a heading with the energies of the structure after its name ("Cartesian Coordinates and Raw Energies for 1DFT 1DFT SCF
  // (BP86) Energy = -2980.149 ...")
  const of = /^(?:cartesian\s+)?coordinates\s+and\s+(?:\w+\s+){0,3}energ(?:y|ies)\s+(?:for|of)\s+(\S+)(?=\s.*[=:]\s*[-−]?\d)/i.exec(s);
  if (of) return of[1];
  // the output file before its energies ("3-dimer.log SCF (B3PW91) = -4125.29")
  const file = /(?:^|\s)(\S+\.(?:log|out))\s+(?:SCF|HF|E)\b[^=]{0,30}=/i.exec(s);
  if (file) return file[1];
  // the name before the first result of the line ("TS1 SCF Done: E(RB3LYP) = -118.74 A.U.", "[M(H2O)9]3+ Sum of electronic and thermal
  // Free Energies= -118.74", "Ring 5 S0 B3LYP/6-31G* E(au): -118.739"), without its method; the number of atoms may stand before
  // it in text without line breaks
  const at = resultAt(s);
  // (a point of a scan is named by its value: "C11–C13 = 2.80 Å E = -118.74", "Dihedral -60.0000 deg E = ...", "n = 3 E = ...")
  if (at > 0) { const point = s.slice(0, at).replace(reNameEnd, ''); if (reScanPoint.test(point)) return point.slice(0, 120); }
  // (a name with its relative energy in parentheses, "Conformer 1 (0.0 kcal/mol)", "TS1 (rel. 1.5 kcal/mol)")
  const relative = /^(.*\S)\s*\(\s*(?:rel(?:ative|\.)?\s+)?[-−+]?\d[^()]*\)$/.exec(s);
  if (relative && s.length <= 120 && /[A-Za-z]/.test(relative[1]) && !/^[Δ∆δ]?(?:[EGHSU]|HF|SCF|ZPV?E)$/.test(relative[1]) && !/[=:：]|\d\.\d{3}/.test(relative[1]) && !/energ|enthalp|entrop|zpv?e|\bfree\s+in\b|correct|frequen|\bscf\b/i.test(relative[1]) && nameOf(relative[1]) === relative[1]) return s;
  if (at > 0) {
    const before = s.slice(0, at).replace(/^\d{2,4}\s+(?=[A-Za-z]\S*\s*$)/, '').replace(reNameEnd, '').replace(/^[-−Δ∆δ]/.test(s.slice(at)) ? reEnergyLetter : /$^/, '').replace(/(\S)\s+(\S+\/\S+)$/, (m, c, x) => isMethod(x) ? c : m).replace(/^(.*\S)\s+(?:at|with|using|by|from|on|in)(?:\s+the)?$/i, (m, c) => (isMethod((/(\S+\/\S+)[\s,;:(|[]*$/.exec(s.slice(0, at)) || [])[1] || '') ? c : m));
    // (one letter before the words of the thermochemistry of Gaussian is a name, and so a heading, "E (OH radical) Sum of electronic and ...")
    if (/^[EGHSU](?:\s+\([^()]{1,40}\))?$/.test(before) && /^(?:sum\s+of\s+electronic|zero-point\s+correction|thermal\s+correction)\b/i.test(s.slice(at))) return before;
    // (a label and its energy, "E100 = -118.7393 Hartree", "12: -118.7393")
    const label = /^((?![DAR]\d|MP\d)[A-Za-z]{0,3}-?\d{1,3}[a-z]?['′]?)\s*[=:：]\s*$/.exec(s.slice(0, at)); if (label) return label[1];
    if (/^\d{1,3}['′]?$/.test(before) || (/^[EGH]$/.test(before) && /^[Δ∆δ]?[EGH](?![A-Za-z])/.test(s.slice(at)))) return before;
    if (/[A-Za-z]/.test(before) && !/[=:：]|\d\.\d{4}|\d\.\d{3}.*\d\.\d{3}/.test(before) && (!energyWordLed(before) || /^SCF\s+Done/i.test(s.slice(at))) && !isMethod(before.replace(/[‐–−]/g, '-')) && !reFunctional.test(before)) return titleOf(before);
  }
  // the heading of Gaussian's input section, with or without the charge that followed it, is not a name
  if (/^symbolic\s+z-?matrix\s*:?$/i.test(s)) return '';
  // the unit of an energy carried over to a line of its own ("Gibbs free energy (G) = -1682.78 ⏎ Hartree")
  if (!/^Au$/.test(s) && /^[(\[]?\s*(?:hartrees?|a\.?\s?u\.?|eh|kcal\s*\/\s*mol|kj\s*\/\s*mol|ev)\s*[)\]]?$/i.test(s)) return '';
  // decimals only: what is left of a row cut off at the top of a copy ("2.578231 ⏎ H 2.21 2.81 1.75") is not a name
  // (each value takes all its digits, so that values written with no space between them are divided in one way only)
  if (/^(?:[+\-−]?\d*\.\d+(?:\s+|(?=[+\-−.])|$))+$/.test(s) || /^[+\-−]?(?:\d*\.\d+|\d+\.?)[eEdD][+\-−]?\d+$/.test(s)) return '';
  // a row of numbers from a table of energies ("1 -1036.829692 0 100.00%") is not a name
  if (/^(?:[+\-−]?\d+(?:\.\d+)?%?(?:\s+|$)){3,}$/.test(s) && /\d\.\d/.test(s)) return '';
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
  if (reEnergyWord.test(s) && reFunctional.test(s)) return '';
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
    const energy = energyLed(lead) &&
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
export function chargeMultOf(raw) {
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
export const reFileLine = /^=== (.+) ===\s*$/;

// A whole structure copied into one line ("CPb-Li C x y z C x y z ... S11 H x y z ...", as some PDF viewers copy a page
// without line breaks): ten or more "symbol x y z" groups on a line, with only a name before them and page numbers between
// them, are put on lines of their own before reading. The lines read are numbered as in the input.
// (a coordinate may be written as "0", for an atom on an axis; other integers are taken as text, such as "3" in a
// table of NMR shifts after the coordinates)
export const reHeadWord = /^(?:[XYZ]|\(?(?:[\u00C5\u212B]|A|angstroms?|bohrs?|a\.?u\.?)\)?|atomic|atoms?|names?|symbols?|elements?|coordinates?|cartesian|center|centre|number|no\.?|type|labels?)$/i;
const reTitleI = new RegExp(RUN_TITLE, 'i');
export const isBreakText = x => {
  const s = x.trim(); if (!s) return true;
  if (rePageJunk.test(s) || reRunTitle.test(s) || reRunTitlePage.test(s) || reDownloaded.test(s) || /\bfor\s+peer\s+review\s+\d{1,4}\s+of\s+\d{1,4}$/i.test(s)) return true;
  const k = s.search(reTitleI); return k > 0 && /^S?\d{1,4}$|\bon\s.*\d{4}(?:\s*S?\d{1,4})?$/.test(s.slice(0, k).trim()) && reRunTitleTail.test(s.slice(k));
};
const reRunTitleTail = new RegExp(`^${RUN_TITLE}(?:\\s*S?\\d{1,4})?$`, 'i');

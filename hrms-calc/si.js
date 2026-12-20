// Sentences for papers / Supporting Information, a checker for reported HRMS values, and batch input.
import {IONS,ELECTRON_MASS,parseFormula,formula,mass,ionCounts} from './core.js?v=20261220-3';
const MINUS='−';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// '[M+Na]+' -> {text:'[M + Na]+', html:'[M + Na]<sup>+</sup>'}
export function ionLabel(key){
 const m=/^\[(.+)\](\d*)([+-])$/.exec(key);if(!m)throw Error('ion');
 const inner=m[1].split(/([+-])/).map(s=>s==='+'?' + ':s==='-'?` ${MINUS} `:s).join('');
 const charge=(m[2]||'')+(m[3]==='+'?'+':MINUS);
 return {text:`[${inner}]${charge}`,html:`[${esc(inner).replace(/([A-Za-z])(\d+)/g,'$1<sub>$2</sub>')}]<sup>${charge}</sup>`};
}
export const formulaHtml=f=>esc(f).replace(/(\d+)/g,'<sub>$1</sub>');

// formula of the ion as written in a paper; with appendMetal, Na/K/Li/Cl adducts are written last (C6H12O6Na)
// unless M already contains that element (C2H3NaO2 [M+Na]+ -> C2H3Na2O2, one count per element)
export function siFormula(counts,key,appendMetal=false){
 const ionF=formula(ionCounts(counts,key));
 if(!appendMetal)return ionF;
 const [mult,,delta]=IONS[key];const keys=Object.keys(delta);
 if(!keys.length||!keys.every(e=>['Na','K','Li','Cl'].includes(e)&&delta[e]>0&&!counts[e]))return ionF;
 const m={};for(const [e,n] of Object.entries(counts))m[e]=n*mult;
 return formula(m)+keys.map(e=>e+(delta[e]===1?'':delta[e])).join('');
}

// Format of the example in the J. Org. Chem. (ACS) author guidelines:
//   HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.
// (the ionization method, which the guidelines also ask for, is left out)
export function siSentence({key,ionFormula,calcd,found=''}){
 const lab=ionLabel(key),calc=calcd.toFixed(4),f=String(found).trim();
 if(f&&!/^\d+(\.\d+)?$/.test(f))throw Error('found');
 return {text:`HRMS m/z: ${lab.text} Calcd for ${ionFormula} ${calc}${f?`; Found ${f}`:''}.`,
  html:`HRMS <i>m</i>/<i>z</i>: ${lab.html} Calcd for ${formulaHtml(ionFormula)} ${calc}${f?`; Found ${f}`:''}.`};
}

// ---------- reading pasted text ----------
const SUP='⁰¹²³⁴⁵⁶⁷⁸⁹',SUB='₀₁₂₃₄₅₆₇₈₉',FULL='０１２３４５６７８９';
// a superscript charge (O₆²⁺, [M+H]⁺) is kept apart from the atom count before the digits are mapped
const NORMALIZE=[
 [/[⁰¹²³⁴-⁹]*[⁺⁻]/g,m=>' '+m],
 // other superscript digits are mass numbers (¹³C), marked with ^ so they are never read as atom counts
 [/[⁰¹²³⁴-⁹]+(?![⁰¹²³⁴-⁹⁺⁻])/g,m=>'^'+[...m].map(c=>SUP.indexOf(c)).join('')],
 [/[−‐‑‒–—﹣－⁻₋]/g,'-'],
 [/[＋⁺₊]/g,'+'],
 // a middle dot between two parts of a formula (C6H13O6·2H2O) is kept as | so the parts are not joined;
 // other dots (radical cations such as [M]+• or M+•) are dropped
 [/(?<=[A-Za-z0-9₀-₉)\]])\s*[·•∙⋅]\s*(?=\d*\s*[A-Z(])/g,'|'],
 [/[·•∙⋅]/g,''],
 [/[   　]/g,' '],
 [/／/g,'/'],
 [/：/g,':'],
 [/，/g,','],
 [/．/g,'.'],
 [/；/g,';'],
 [/[（]/g,'('],
 [/[）]/g,')'],
 [/[⁰-⁹₀-₉０-９¹²³]/g,c=>{for(const t of [SUP,SUB,FULL]){const i=t.indexOf(c);if(i>=0)return String(i);}return c;}],
 // an ion notation inside another bracket ("[(M+H)+]") is read without the outer bracket
 [/\[\s*(\(\s*\d*\s*M(?![a-z])[^\[\]()\n]{0,28}\)\s*\d*\s*[+-])\s*\]/g,m=>m.replace(/^\[\s*|\s*\]$/g,'')],
 // the charge written inside the bracket ("(M+H+)", "[M + Na+]", also with a line break from a PDF copy) is
 // moved after it; digits before the sign stay in the bracket ("[M+NH4+]" is [M+NH4]+)
 [/([\[(]\s*\d*\s*M(?![a-z])[^\[\]()\n]{0,28}?[A-Za-z\d])\s*([+-])\s*([\])])(?!\s*\d*\s*[+-](?![\d.]))/g,m=>{const x=/^([\s\S]*?)\s*([+-])\s*([\])])$/.exec(m);return x[1]+x[3]+x[2];}]];
// for the checker only: a bracketed formula with atoms taken away ("[C13H14N2 - H]-") is read as the ion formula
// (C13H13N2-); it is left as written when the atoms cannot be taken away
const KEYWORD_FOR=String.raw`\b(?:[Cc]alc(?:ulated|d\.?|['’]d|\.)?|CALC(?:ULATED|D\.?)?|[Rr]equires?)\s*(?:[Ff]or|FOR|[Aa]s)\s*(?::\s*)?`;
const ION_FIRST=new RegExp(String.raw`(${KEYWORD_FOR})([\[(]\s*\d*\s*M(?![a-z])[^\])\n]{0,24}[\])])(?:\s*(\d*[+-]))?\s*(,)?\s*(\[\s*(?:[A-Z][a-z]?\d*)+\s*\]\s*(\d*[+-])|(?:[A-Z][a-z]?\d*)+(\d*[+-])?)(?![A-Za-z\d])\s*,?`);
const SPLIT_FORMULA=/(\b(?:calc(?:ulated|d\.?|['’]d|\.)?|requires?)\s*(?:for|as)\s*(?::\s*)?(?:\[\s*)?)([A-Z][A-Za-z\d]*(?:[ \t]+(?:\d{1,3}(?:[A-Z][A-Za-z\d]*)?|[A-Z][A-Za-z\d]*)(?![\w.]|,\d|(?<=[ \t]\d{1,3})[ \t]*[+\-−–]))+)/i;
const LABEL=String.raw`(?:\d{1,3}[a-z]{0,2}'?(?:-[A-Z][A-Za-z\d]*)?|[Cc]hemical\s+[Ff]ormula\s*:)\s+`,LABEL_AFTER=new RegExp(String.raw`^(${KEYWORD_FOR})${LABEL}`);
const READ_ONLY=[
 // an ion notation broken by a line break in a PDF copy ("[M\n+ H]+") is joined
 [/[\[(]\s*\d*\s*M(?![a-z])[^\[\]()\n]{0,20}\n[^\[\]()\n]{0,20}[\])]\s*\d*\s*[+-]/g,m=>m.replace(/\s*\n\s*/,' ')],
 // a formula in parentheses inside the bracket ("[(C15H19NO3) + H]+") is read without them
 [/(?<=\[\s*)\(\s*((?:[A-Z][a-z]?\d*)+)\s*\)(?=\s*[+-]\s*\d*[A-Z])/g,m=>m.replace(/^\(\s*|\s*\)$/g,'')],
 // a compound number or "Chemical Formula:" between the keyword and the formula ("calcd for 3b [C66H54OOsP3]+",
 // "calculated for Chemical Formula: C27H17BrN2") is left out
 [new RegExp(String.raw`(${KEYWORD_FOR})${LABEL}(?=[\[(]?\s*[A-Z][a-z]?\d)`,'g'),m=>LABEL_AFTER.exec(m)[1]],
 // the ion notation first and the formula after it ("calc. for [M + Na]+, [C27H18F6NaO4S2]+, 607.0443",
 // "calcd for [M+H] [C22H36IN2O3]+ 551.1613"): the formula is read first, and an ion written without its charge
 // takes the charge of the formula
 [new RegExp(ION_FIRST.source,'g'),m=>{const x=ION_FIRST.exec(m),charge=x[3]||x[6]||x[7];
  return (x[4]&&charge)||(!x[3]&&x[6])?x[1]+x[5]+' '+x[2]+charge+' ':m;}],
 // an ion notation with the compound number in place of M ("[2a+Na]+", "[3b' - H]-") is read as [M+Na]+, [M-H]-
 [/(?<=[\[(]\s*)\d{1,3}[a-z]{1,2}'?(?=\s*[+-]\s*(?:\d*[A-Z][A-Za-z\d]*|e)\s*[\])]\s*\d*[+-](?![\d.]))/g,'M'],
 [/\[\s*((?:[A-Z][a-z]?\d*)+)\s*-\s*((?:[A-Z][a-z]?\d*)+)\s*\]\s*(\d*[+-])(?![\d.])/g,m=>{
 const x=/^\[\s*(\S+?)\s*-\s*(\S+?)\s*\]\s*(\S+)$/.exec(m);
 try{const a=parseFormula(x[1]),b=parseFormula(x[2]);for(const [e,n] of Object.entries(b)){a[e]=(a[e]||0)-n;if(a[e]<0)return m;}
  return formula(a)+x[3];}catch{return m;}}],
 // a formula split by spaces in a PDF copy, right after the keyword ("calcd for C16 H15O 2", "Calcd for C 26H23 BN2 S2"):
 // the pieces are joined while the result is still a formula (a count only after an element symbol)
 // (the keyword is matched first: a lookbehind at every position was slow on long copies)
 [new RegExp(SPLIT_FORMULA.source,'gi'),whole=>{
  const x=SPLIT_FORMULA.exec(whole),m=x[2];
  const parts=m.split(/([ \t]+)/);let acc=parts[0],i=2;
  const ok=f=>{try{parseFormula(f);return /^(?:[A-Z][a-z]?\d*)+$/.test(f);}catch{return false;}};
  if(!ok(acc))return whole;
  for(;i<parts.length;i+=2){const t=parts[i];if(/^\d/.test(t)&&!/[A-Za-z]$/.test(acc))break;
   // a mass number before its element ("C17H18O 35ClNO5S") is left apart, to be reported as an isotope label
   const iso=/^(\d+)([A-Z][a-z]?)/.exec(t);if(iso&&MASS_NUMBERS.some(([e,n])=>e===iso[2]&&String(n)===iso[1]))return whole;
   if(!ok(acc+t))break;acc+=t;}
  return i===2?whole:x[1]+acc+parts.slice(i-1).join('');}]];
export function normalize(s){return NORMALIZE.reduce((t,[re,r])=>t.replace(re,r),String(s));}
// the same, with the position in the original text of each character (for quoting the text as written)
function normalizeMapped(s){
 let text=String(s),map=Array.from({length:text.length+1},(_,i)=>i);
 for(const [re,r] of [...NORMALIZE,...READ_ONLY]){
  let out='',next=[],last=0;
  for(const m of text.matchAll(re)){
   const rep=typeof r==='function'?r(m[0]):r;
   out+=text.slice(last,m.index)+rep;
   for(let i=last;i<m.index;i++)next.push(map[i]);
   for(let k=0;k<rep.length;k++)next.push(map[m.index]);
   last=m.index+m[0].length;
  }
  for(let i=last;i<=text.length;i++)next.push(map[i]);
  text=out+text.slice(last);map=next;
 }
 return {text,map};
}
const BRACKET=/[\[(]\s*(\d*)\s*M\s*((?:[+-]\s*\d*\s*(?:[A-Z][a-z]?\d*)+\s*)*)[\])]\s*(\d*)\s*([+-])/g;
// '[M+HCOO]-' style notation -> {mult, z, delta, text}
export function parseIonNotation(s){
 const m=new RegExp(BRACKET).exec(normalize(s));if(!m)return null;return bracketInfo(m);
}
// abbreviations of solvents and acids in adduct notations ([M+FA-H]-, [M+MeCN+H]+); read before element symbols, so
// AcOH is not taken for actinium
const ADDUCT_ABBR={FA:'CH2O2',AcOH:'C2H4O2',HOAc:'C2H4O2',AcO:'C2H3O2',OAc:'C2H3O2',TFA:'C2HF3O2',MeOH:'CH4O',EtOH:'C2H6O',MeCN:'C2H3N',ACN:'C2H3N',DMSO:'C2H6OS'};
const ABBR_RE=Object.keys(ADDUCT_ABBR).sort((a,b)=>b.length-a.length).join('|');
function bracketInfo(m){
 const mult=m[1]?Number(m[1]):1,z=(m[3]?Number(m[3]):1)*(m[4]==='+'?1:-1),delta={};
 for(const t of m[2].matchAll(new RegExp('([+-])\\s*(\\d*)\\s*((?:'+ABBR_RE+')(?![A-Za-z\\d])|(?:[A-Z][a-z]?\\d*)+)','g'))){
  let c;try{c=parseFormula(ADDUCT_ABBR[t[3]]||t[3]);}catch{return null;}
  const k=(t[2]?Number(t[2]):1)*(t[1]==='+'?1:-1);for(const [e,n] of Object.entries(c))delta[e]=(delta[e]||0)+k*n;
 }
 if(!mult||!z)return null;
 return {mult,z,delta,text:m[0].replace(/\s+/g,'')};
}
const MOL_ION=/(?<![A-Za-z\d\[(])M(?:[+\u2212-][\u2022\u00B7.]?|[\u2022\u00B7][+\u2212-])(?![A-Za-z\d])/g;
const CALC=/(?:\bcalc(?:ulated|d\.?|['’]d|\.)?|\btheor(?:etical|\.)?|\brequire[sd]?|計算値)(?![a-z])/gi;
// ion notation such as [M+Na]+, [2M-H]-, (M+H)+ (starts with M, so "[C6H12O6+Na]+" is read as a formula)
const ION='[\\[(]\\s*\\d*\\s*M(?![a-z])[^\\]\\)\\n]{0,28}[\\])]\\s*\\d*\\s*[+-]';
const FORMULA='((?:[A-Z][a-z]?\\d*)+)(?:\\s*\\+\\s*((?:[A-Z][a-z]?\\d*)+)(?=\\s*(?:\\d*[+-](?![\\d.])|[\\])\\s:,;])))?\\s*[\\])]?\\s*(\\d*[+-](?![\\d.]))?';
// formula written just before the keyword ("C6H12O6Na requires 203.0526", "C6H12O6Na [M+Na]+ calcd 203.0526",
// "[C6H12O6Na]+ = [M+Na]+: calcd. 203.0526")
const FORMULA_BEFORE=new RegExp('(?:^|[\\s(\\[,;:])\\[?\\s*'+FORMULA+'\\s*(?:=?\\s*\\(?\\s*('+ION+')\\s*\\)?\\s*)?[,:]?\\s*$');
// formula written after the value ("calcd 203.0526 for C6H12O6Na", "calcd 203.0526 (C6H12O6Na)")
const FORMULA_AFTER=new RegExp('\\s*,?\\s*(?:for\\s+)?\\(?\\s*\\[?\\s*'+FORMULA+'\\s*\\)?(?=[\\s,;:.)\\]]|$)','y');
const ION_AT=new RegExp('\\s*,?\\s*\\(?\\s*('+ION+')\\s*\\)?','y');
// measured value: "found 203.0524", "found, 203.0524", "found: M+, 180.0629", "measured", "meas.", "exp.", "実測値", "実測"
// (an ion notation may stand between the word and the value: "Found: [M+H]+ 183.0707")
// (the word may be followed by m/z, an ion notation and a method in parentheses, in any order:
// "found m/z [M+H]+ 183.0707", "found (ESI) 183.0707")
const FOUND_KEY='(?:\\bfound|\\bobs(?:d|erved)?\\.?|\\bmeas(?:d|ured)?\\.?|\\bexp(?:t|tl|erimental)?\\.?|実測値?)';
const FOUND_WORD=FOUND_KEY+'\\s*[:=,]?\\s*(?:(?:m\\/z|'+ION+'|\\(\\s*[A-Za-z][A-Za-z+\\-\\/ ]{0,14}\\)|M\\s*[+-]?(?![A-Za-z\\[(]))\\s*[:=,]?\\s*){0,3}';
// a value is a whole number token: not part of 203.0526e2, 203.05261.2 or -203.0524
// (a value directly followed by the next sentence's nucleus, "found 203.0524.1H NMR", is still read)
const NUM='(\\d+\\.\\d+)(?![\\deE]|\\.\\d+(?![A-Z]))';
const FOUND_AFTER=new RegExp(FOUND_WORD+'(?:m\\/z\\s*[:=]?\\s*)?'+NUM,'i');
// "found" followed by a number that is not a readable value ("found -203.0524", "found 203.0524e2")
const FOUND_NUMBER=new RegExp(FOUND_WORD+'(?:m\\/z\\s*[:=]?\\s*)?[+-]?\\.?\\d','i');
const MZ_BEFORE=new RegExp('(?:'+FOUND_WORD+'|m\\/z\\s*[:=]?\\s*)'+NUM,'gi');

/* Check every "calcd for <formula> <value>" in the text.
   The written formula is taken as the formula of the ion (the usual convention);
   "C32H47NO5+Na+" (neutral formula plus an added ion) is read as the ion C32H47NO5Na with charge +1.
   The charge comes from the ion notation of the same record ([M+Na]+ before "calcd", next to the formula,
   or right after the value) or from a charge sign on the formula. When no charge is written, both signs
   are tried and the best match is kept (marked "to review"); conflicting charges are marked "to review".
   A "calcd" whose formula or value cannot be read is returned as status "unparsed" (not as correct). */
// a written formula: an atom count or two or more element symbols (CO, HCN; not a lone word such as
// the "M" of "requires M, 180.0628"); a formula found before the keyword or after the value must also be valid
const formulaShape=f=>!!f&&(/\d/.test(f)||(f.match(/[A-Z]/g)||[]).length>=2);
function writtenFormula(f){if(!formulaShape(f))return false;try{parseFormula(f);return true;}catch{return false;}}
// a mass number that lost its superscript in a PDF copy: "C17H18 35ClNO5S" (a mass number after a space or a line
// break inside the formula) or "C15H2479BrO2" (an atom count of 100 or more that ends with the mass number of the
// next element); the formula cannot be read reliably, so the statement is reported as unreadable
const MASS_NUMBERS=[['H',2],['C',13],['N',15],['O',17],['O',18],['S',33],['S',34],['Cl',35],['Cl',37],['Br',79],['Br',81],['B',10],['B',11],['Li',6],['Li',7],['Cu',63],['Cu',65],['Si',29],['Si',30]];
const FLAT_ISOTOPE=new RegExp('^[\\[(]?\\s*(?:[A-Z][a-z]?\\d*)+\\s+(?:'+MASS_NUMBERS.map(([e,n])=>n+e).join('|')+')(?![a-z])');
const flatIsotope=t=>FLAT_ISOTOPE.test(t)||[...t.matchAll(/[A-Z][a-z]?(\d{3,})([A-Z][a-z]?)(?![a-z])/g)]
 .some(m=>MASS_NUMBERS.some(([e,n])=>e===m[2]&&m[1].endsWith(String(n))&&m[1].length>String(n).length));
const RANK=['ok','rounding','neutralFormula','electron','electronSign','neutralFormulaElectron','neutralFormulaMismatch','mismatch'];
export function checkText(text,{tolerancePpm=5,tolerance=tolerancePpm,toleranceUnit='ppm'}={}){
 // a comma used as the decimal mark (203,0526): four or more digits and no other decimal point
 const n=normalizeMapped(text),src=String(text);
 const s=n.text.replace(/(\d),(\d{4,6})(?!\d|\.\d)/g,'$1.$2');const records=[];
 // the record as written in the pasted text (the reading above normalizes −, ⁺, subscripts and so on),
 // with a closing bracket right after it when the record leaves one open ("(calcd for … 203.0526)")
 const quote=(a,e)=>{const open=t=>(t.match(/[(\[]/g)||[]).length-(t.match(/[)\]]/g)||[]).length;
  const c=/^\s*[)\]]/.exec(s.slice(e));if(c&&open(s.slice(a,e))>0)e+=c[0].length;
  return src.slice(n.map[a],n.map[e]).replace(/\s+/g,' ').trim().slice(0,240);};const hits=[...s.matchAll(CALC)].filter((h,i,a)=>!(
  // "calculated for C16H17N2 [M+H]+ requires m/z = 237.1387": the record is read from "requires"
  i+1<a.length&&/^requi/i.test(a[i+1][0])&&!/\d\.\d/.test(s.slice(h.index,a[i+1].index))&&
  /^\s*(?:for|as)\s*:?\s*\S[^]{0,80}$/i.test(s.slice(h.index+h[0].length,a[i+1].index))));let prevEnd=0;
 hits.forEach((h,hi)=>{
  if(h.index<prevEnd)return;
  // elemental analysis ("Anal. Calcd for C19H21NO3: C, 73.29; ...") is not an accurate mass
  if(/(?:\banal(?:ysis|\.)?|elemental|元素分析)[^.;\n]{0,25}$/i.test(s.slice(Math.max(prevEnd,h.index-40),h.index)))return;
  const nextKw=hi+1<hits.length?hits[hi+1].index:s.length;
  let p=h.index+h[0].length;const take=re=>{re.lastIndex=p;const m=re.exec(s);if(m)p=re.lastIndex;return m;};
  // only statements that look like accurate-mass data are reported as unreadable (not prose such as "calculated ECD")
  const msLike=/m\/z|HR|\bMS\b|質量/.test(s.slice(Math.max(prevEnd,h.index-120),h.index));
  const unparsed=code=>{
   if(!msLike&&!forWord)return;
   let e=Math.min(nextKw,h.index+160);const stop=/[.;。](?=\s|$)|\n/.exec(s.slice(h.index+h[0].length,e));if(stop)e=h.index+h[0].length+stop.index;
   const from=Math.max(prevEnd,h.index-60);
   // prose ("calculated for the optimized structures", "required for the reaction"): without a formula, only a
   // statement with a value of three or more decimals, or one right after m/z, MS or an ion notation, is reported
   // (the statement may wrap: the value is looked for past line breaks, up to the end of the sentence)
   const lim=Math.min(nextKw,h.index+160),end=/[;。]|\.(?=\s|$)/.exec(s.slice(h.index+h[0].length,lim));
   if(code==='noFormula'&&!/\d\.\d{3}/.test(s.slice(h.index,end?h.index+h[0].length+end.index:lim))&&
    !new RegExp('(?:m\\/z|MS|'+ION+')[\\s:,;]*$').test(s.slice(Math.max(prevEnd,h.index-40),h.index)))return;
   records.push({snippet:quote(from,e),formula:'',ion:'',stated:'',found:null,z:null,
    recalculated:null,diffMDa:null,ppm:null,status:'unparsed',codes:[code]});
   prevEnd=e;
  };
  const fw=take(/\s*(?:\.\s*)?(for|as)?\s*:?\s*/iy);const forWord=!!(fw&&fw[1]);
  // a mass number in the formula (C5^13CH12O6 from C₅¹³CH₁₂O₆), right after the keyword or just before it
  const ahead=s.slice(p,Math.min(nextKw,p+60)).split(/\s\d+\.\d/)[0],behind=/(\S*)\s*$/.exec(s.slice(Math.max(prevEnd,h.index-40),h.index))[1];
  if(/\^\d/.test(ahead)||/\^\d+[A-Z]|[A-Z][a-z]?\d*\^\d/.test(behind)){unparsed('isotope');return;}
  if(flatIsotope(ahead)){unparsed('isotopeFlat');return;}
  const ionBefore=take(new RegExp('\\(?\\s*('+ION+')\\s*\\)?\\s*','y'));
  const VALUE=new RegExp('[\\s,:;=]*(?:\\[?M\\]?\\s*[+-]?\\s*[,:]\\s*)?(?:m\\/z\\s*[:=]?\\s*)?'+NUM,'y');
  // formula, optionally "+ added ion" (C32H47NO5+Na+), optionally a charge sign (C15H13O6-);
  // the formula may also stand just before the keyword or right after the value
  const p0=p;let fm=take(new RegExp('[\\[(]?\\s*'+FORMULA,'y')),ionAfter=null,vm,formulaStart=null;
  // right after the keyword the shape is enough (an unknown symbol such as D is then reported as an unreadable formula)
  if(fm&&!formulaShape(fm[1])){fm=null;p=p0;}
  // a formula with a second part after a middle dot (C6H13O6·2H2O) is not read as one composition
  if(fm&&/^\s*\|/.test(s.slice(p))){unparsed('hydrate');return;}
  if(fm){ionAfter=take(ION_AT);vm=take(VALUE);if(!vm){unparsed('noValue');return;}}
  else{
   const from=Math.max(prevEnd,h.index-80),b=FORMULA_BEFORE.exec(s.slice(from,h.index));
   if(b&&writtenFormula(b[1])){fm=b;formulaStart=from+b.index;if(b[4])ionAfter=[b[4],b[4]];vm=take(VALUE);if(!vm){unparsed('noValue');return;}}
   else{vm=take(VALUE);const fa=vm&&take(FORMULA_AFTER);if(!fa||!writtenFormula(fa[1])){unparsed('noFormula');return;}fm=fa;}
  }
  let ionAfterValue=take(ION_AT);
  // an ion notation on the next line followed by the next "calcd" in the same sentence starts that record
  // ("[M+H]+ calcd for … 181.0707\n[M-H]- calcd for …")
  if(ionAfterValue&&/\n/.test(ionAfterValue[0].slice(0,ionAfterValue[0].indexOf(ionAfterValue[1])))&&nextKw<s.length&&/^[^.;。\n]{0,40}$/.test(s.slice(p,nextKw))){p-=ionAfterValue[0].length;ionAfterValue=null;}
  const valueEnd=p;
  // measured value: after ("found 203.0524") or before ("m/z 203.0524 ... (calcd for")
  // (same sentence only, and close to the calculated value, so the next compound's value is not taken)
  let found=null,start=formulaStart??h.index,end=valueEnd;const near=v=>Math.abs(Number(v)-Number(vm[1]))<=0.5;
  let after=s.slice(valueEnd,Math.min(nextKw,valueEnd+250));const stop=/(?<!\b(?:exp|exptl|obs|obsd|meas|measd|calc|calcd|theor))[.。](?=\s|$)(?!\s*(?:found|obs|meas|exp|実測))|\n\s*\n/i.exec(after);if(stop)after=after.slice(0,stop.index);
  // a value labelled "found" right after the calculated value ("…203.0526; Found 204.0524", "… 203.0526 (found
  // 204.0524)", "…203.0526、実測値 204.0524") belongs to this record even when it is far off; otherwise it must be
  // close to the calculated value (it may be the next compound's)
  let fa=FOUND_AFTER.exec(after),foundSkipped=false;
  let foundIon=null;
  // a value labelled "found" that starts another HRMS record and stands just before the next "(calcd"
  // ("…181.0707, HRMS found 181.0710 (calcd for …") belongs to that record
  const nextStart=new RegExp('m\\/z|HR|\\bMS\\b|質量|'+ION);
  if(fa&&nextKw<s.length&&nextStart.test(after.slice(0,fa.index))&&
   new RegExp('^[ \\t]*(?:'+ION+')?[ \\t]*[,;]?[ \\t]*[(\\[]?[ \\t]*$').test(s.slice(valueEnd+fa.index+fa[0].length,nextKw)))fa=null;
  if(fa&&(near(fa[1])||/^[ \t,;:.、(\])]*$/.test(after.slice(0,fa.index)))){found=fa[1];end=valueEnd+fa.index+fa[0].length;
   const fi=new RegExp(ION).exec(fa[0]);if(fi)foundIon=parseIonNotation(fi[0]);
   // an ion notation right after the measured value ("found 181.0707 [M+Na]+") is that value's ion, unless it starts
   // the next record: the next "calcd" follows in the same sentence ("found 181.0707 [M+Na]+ calcd for …",
   // "… [M+2H]2+ (ESI) calcd for …")
   const ia=new RegExp('[ \\t]*\\(?[ \\t]*('+ION+')[ \\t]*\\)?','y');ia.lastIndex=end;const im=ia.exec(s);
   if(im&&(nextKw===s.length||/[.;。\n]/.test(s.slice(ia.lastIndex,nextKw))||nextKw-ia.lastIndex>40)){if(!foundIon)foundIon=parseIonNotation(im[1]);end=ia.lastIndex;}}
  // "found" after another HRMS record's start (m/z, HRMS, an ion notation) is that record's value, not an unread one
  else if(fa&&!new RegExp('m\\/z|HR|\\bMS\\b|質量|'+ION).test(after.slice(0,fa.index)))foundSkipped=true;
  // "found" with a number that cannot be read as a value ("Found -203.0524")
  else if(!fa){const fn=FOUND_NUMBER.exec(after);if(fn&&!nextStart.test(after.slice(0,fn.index)))foundSkipped=true;
   // a "found" whose value cannot be read at all ("found (positive mode) 183.0707") is also reported
   else if(!fn){const fw=new RegExp(FOUND_KEY,'i').exec(after);if(fw&&!nextStart.test(after.slice(0,fw.index)))foundSkipped=true;}}
  const from=Math.max(prevEnd,h.index-250),before=s.slice(from,h.index);
  // a value just before "(calcd" ("m/z 204.0524 [M+Na]+ (calcd for …") is this record's, even when it is far off
  if(!found){const all=[...before.matchAll(MZ_BEFORE)],last=all[all.length-1];
   const adjacent=last&&new RegExp('^[ \\t]*(?:'+ION+')?[ \\t]*,?[ \\t]*[(\\[]?[ \\t]*$').test(before.slice(last.index+last[0].length));
   const b=adjacent?last:all.filter(x=>near(x[1])).pop();
   if(b){found=b[1];start=Math.min(start,from+b.index);foundSkipped=false;}}
  // the text quoted for the record keeps the unread measured value, up to the end of its line or the start of the
  // next record (only the quotation: the next record is still read from its own start)
  let quoteEnd=end;
  // "…181.0707; m/z 183.0707": a value after "m/z" alone is not taken as the measured value, but it is not ignored
  // either (unless it starts the next record: "…181.0707. m/z 203.0524 [M+Na]+ (calcd for …")
  const mz=found===null&&!foundSkipped?new RegExp('^[\\s,;:]*m\\/z\\s*[:=]?\\s*'+NUM).exec(after):null;
  if(mz&&(nextKw===s.length||!new RegExp('^[ \\t]*(?:'+ION+')?[ \\t]*,?[ \\t]*[(\\[]?[ \\t]*$').test(s.slice(valueEnd+mz[0].length,nextKw)))){foundSkipped=true;quoteEnd=valueEnd+mz[0].length;}
  else if(found===null&&foundSkipped){const fw=new RegExp(FOUND_KEY,'i').exec(after),from=fw?fw.index+fw[0].length:0;
   const cut=new RegExp('\\n|m\\/z|HR|\\bMS\\b|質量|'+ION).exec(after.slice(from));quoteEnd=valueEnd+(cut?from+cut.index:after.length);
   while(quoteEnd>valueEnd&&/[\s,;(\[]/.test(s[quoteEnd-1]))quoteEnd--;}
  // ion notations of this record: next to the formula, right after the value, otherwise the last one before "calcd"
  const notes=[];
  for(const cand of [ionAfter&&ionAfter[1],ionBefore&&ionBefore[1],ionAfterValue&&ionAfterValue[1]]){if(cand){const info=parseIonNotation(cand);if(info)notes.push(info);}}
  // the last one before "calcd" is also read, so a notation that contradicts it is not missed
  {const all=[...before.matchAll(BRACKET)];for(let i=all.length-1;i>=0;i--){const info=bracketInfo(all[i]);if(info){notes.push(info);start=Math.min(start,from+all[i].index);break;}}}
  // a molecular ion without brackets (EI: "M+•", "M•+", "M+.", "M-•") just before "calcd"
  if(!notes.length){const mi=[...before.matchAll(MOL_ION)].pop();if(mi&&/^[\s,:;]*$/.test(before.slice(mi.index+mi[0].length))){notes.push({mult:1,z:/\+/.test(mi[0])?1:-1,delta:{},text:mi[0].replace(/\s+/g,'')});start=Math.min(start,from+mi.index);}}
  const br=notes[0]||null;
  prevEnd=end;
  const written=fm[1]+(fm[2]||'');
  const rec={snippet:quote(start,quoteEnd),formula:written,ion:br?br.text:'',stated:vm[1],found,z:null,
   recalculated:null,diffMDa:null,ppm:null,status:'unparsed',codes:[]};
  records.push(rec);
  let F;try{F=parseFormula(written);}catch(e){rec.codes.push(e.message==='element'?'element':'formula');return;}
  // every charge written for this record
  const charges=notes.map(n=>n.z);
  // (a formula with an added ion, C6H12O6+Na or C6H12O6+Cl, gives no sign by itself: with no notation both are tried)
  if(fm[3]){const q=/(\d*)([+-])/.exec(fm[3]),n=q[1]?Number(q[1]):1;
   // a charge of 0 ([C6H13O6]0+) is not a charge: the formula is not read
   if(!(n>=1&&Number.isSafeInteger(n))){rec.codes.push('formula');return;}
   charges.push(n*(q[2]==='+'?1:-1));}
  const conflict=new Set(charges).size>1;
  // ion notations of different species with the same charge ([M+Na]+ and [M+H]+), or an added ion in the formula
  // that the notation does not add ([M+H]+ ... C6H12O6+Na); a notation with a loss ([M+H-H2O]+) is not compared
  // with the added ion
  const deltaKey=d=>Object.entries(d).filter(([,n])=>n).sort(([a],[b])=>a<b?-1:1).map(([e,n])=>e+n).join(',');
  const species=new Set(notes.map(x=>`${x.mult}|${x.z}|${deltaKey(x.delta)}`));
  let ionConflict=species.size>1;
  if(fm[2]){let added;try{added=parseFormula(fm[2]);}catch{added=null;}
   if(added&&notes.some(x=>Object.values(x.delta).every(n=>n>=0)&&deltaKey(x.delta)!==deltaKey(added)))ionConflict=true;}
  // (beyond 8 decimals the digits are below the precision of the isotope masses: compared to 8 decimals)
  const S=Number(vm[1]),d=Math.min(8,(vm[1].split('.')[1]||'').length),unit=10**-d,eps=unit*1e-3,tol=unit/2+eps;
  const evaluate=z=>{
   const az=Math.abs(z),ok=(mass(F)-z*ELECTRON_MASS)/az;
   if(Math.abs(S-ok)<=tol)return {z,code:'ok',ref:ok,shown:ok};
   if(Math.abs(S-ok)<=unit+eps)return {z,code:'rounding',ref:ok,shown:ok};
   if(Math.abs(S-mass(F)/az)<=tol)return {z,code:'electron',ref:ok,shown:ok};
   if(Math.abs(S-(mass(F)+z*ELECTRON_MASS)/az)<=tol)return {z,code:'electronSign',ref:ok,shown:ok};
   const nb=notes.find(n=>n.z===z);
   if(nb&&!fm[2]){
    const Fi={};for(const [e,n] of Object.entries(F))Fi[e]=n*nb.mult;for(const [e,n] of Object.entries(nb.delta))Fi[e]=(Fi[e]||0)+n;
    if(Object.values(Fi).every(n=>n>=0)&&Object.values(Fi).some(n=>n>0)){
     const ionOk=(mass(Fi)-z*ELECTRON_MASS)/az;
     if(Math.abs(S-ionOk)<=tol)return {z,code:'neutralFormula',ref:ionOk,shown:ionOk};
     if(Math.abs(S-ionOk)<=unit+eps)return {z,code:'neutralFormula',rounding:true,ref:ionOk,shown:ionOk};
     if(Math.abs(S-mass(Fi)/az)<=tol)return {z,code:'neutralFormulaElectron',ref:ionOk,shown:ionOk};
     // the stated (or the measured) value is close to the ion from M within the tolerance, but the stated one is not
     // equal to it: the formula is that of M and the value is off too (compared with the ion from M, not with the formula
     // read as the ion, which would be about 1 Da off)
     const near=v=>{const off=Math.abs(v-ionOk);return (toleranceUnit==='mDa'?off*1000:off/ionOk*1e6)<=tolerance+1e-9;};
     // (not for [M]+ and the like, where the ion has the formula of M)
     const same=Object.keys({...F,...Fi}).every(e=>(F[e]||0)===(Fi[e]||0));
     if(!same&&(near(S)||(found!==null&&near(Number(found)))))return {z,code:'neutralFormulaMismatch',ref:ionOk,shown:ionOk};
    }
   }
   return {z,code:'mismatch',ref:ok,shown:ok};
  };
  // a written charge is used as given; with no charge (or conflicting charges) every candidate is tried
  const candidates=charges.length&&!conflict?[charges[0]]:charges.length?[...new Set(charges)]:[1,-1];
  const r=candidates.map(evaluate).sort((a,b)=>RANK.indexOf(a.code)-RANK.indexOf(b.code)||Math.abs(S-a.ref)-Math.abs(S-b.ref))[0];
  if(!charges.length)rec.codes.push('chargeAssumed');
  if(conflict)rec.codes.push('chargeConflict');
  else if(ionConflict)rec.codes.push('ionConflict');
  rec.z=r.z;rec.recalculated=r.shown;rec.diffMDa=(S-r.shown)*1000;rec.codes.unshift(r.code);if(r.rounding)rec.codes.splice(1,0,'rounding');
  // with fewer than four decimals the value rounded without the electron mass may be the same number:
  // then the stated digits cannot show whether the electron mass was taken into account
  if(d<4&&['ok','rounding'].includes(r.code)&&Math.abs(S-mass(F)/Math.abs(r.z))<=tol)rec.codes.push('fewDigits');
  // the written ion formula minus the atoms the notation adds (plus those it removes) must be k whole molecules M:
  // [M+Na]+ needs Na, and [2M+H]+ C6H13O5 would give M with 2.5 O
  if(br&&!conflict&&!ionConflict&&!['neutralFormula','neutralFormulaElectron','neutralFormulaMismatch'].includes(r.code)){
   const left=[...new Set([...Object.keys(F),...Object.keys(br.delta)])].map(e=>(F[e]||0)-(br.delta[e]||0));
   if(left.some(n=>n<0)||left.every(n=>n===0))rec.codes.push('adductMissing');
   else if(left.some(n=>n%br.mult))rec.codes.push('multimer');
  }
  if(foundIon&&(br?deltaKey(foundIon.delta)+foundIon.mult+'|'+foundIon.z!==deltaKey(br.delta)+br.mult+'|'+br.z:foundIon.z!==r.z))rec.codes.push('foundIon');
  // the tolerance for the measured value is in ppm or mDa
  // a measured value was written but could not be tied to this record
  if(found===null&&foundSkipped)rec.codes.push('foundUnread');
  if(found!==null){rec.ppm=(Number(found)-r.ref)/r.ref*1e6;rec.foundMDa=(Number(found)-r.ref)*1000;
   // a measured value with few decimals (low resolution, "found 135.1") is off only beyond its own rounding
   const fUnit=10**-((found.split('.')[1]||'').length);
   if(Math.abs(toleranceUnit==='mDa'?rec.foundMDa:rec.ppm)>tolerance+1e-9)rec.codes.push(Math.abs(Number(found)-r.ref)>fUnit/2+1e-9?'foundOff':'foundFewDigits');}
  const errors=['electron','electronSign','neutralFormulaElectron','neutralFormulaMismatch','mismatch','adductMissing','multimer'];
  rec.status=rec.codes.some(c=>errors.includes(c))?'error':rec.codes.some(c=>['rounding','fewDigits','neutralFormula','foundOff','foundFewDigits','foundUnread','foundIon','chargeAssumed','chargeConflict','ionConflict'].includes(c))?'warn':'ok';
 });
 return records;
}

// ---------- batch input ----------
const ION_ALIASES=new Map();
for(const k of Object.keys(IONS)){ION_ALIASES.set(k,k);const inner=/^\[(.+)\]/.exec(k)[1];
 const same=Object.keys(IONS).filter(j=>/^\[(.+)\]/.exec(j)[1]===inner);if(same.length===1)ION_ALIASES.set(inner,k);}
for(const [a,k] of [['[M+HCO2]-','[M+HCOO]-'],['[M+FA-H]-','[M+HCOO]-'],['[M+CH3CO2]-','[M+CH3COO]-'],['[M+OAc]-','[M+CH3COO]-'],['[M+AcO]-','[M+CH3COO]-'],['[M+AcOH-H]-','[M+CH3COO]-'],['[M+HOAc-H]-','[M+CH3COO]-'],['[M-H2O+H]+','[M+H-H2O]+']])ION_ALIASES.set(a,k);
export function ionKeyFrom(token){
 const s=normalize(token).replace(/\s+/g,'').replace(/^\((.*)\)([+-]?\d*[+-]?)$/,'[$1]$2');
 return ION_ALIASES.get(s)||null;
}
// a measured m/z: empty, or a positive finite number written with digits (shared by the calculator and the batch)
export function readFound(raw){
 if(/[·•∙⋅]/.test(raw))throw Error('found');
 const v=normalize(raw).normalize('NFKC').trim();if(v==='')return '';
 if(!/^\d+(\.\d+)?$/.test(v)||!(Number(v)>0)||!Number.isFinite(Number(v)))throw Error('found');
 return v;
}
const isFormula=c=>{if(!/^(?:[A-Z][a-z]?\d*)+$/.test(c))return false;try{parseFormula(c);return true;}catch{return false;}};
const elementOf=c=>{try{parseFormula(c);}catch(e){if(e.message==='element')return e.symbol;}return null;};
const isNumberLike=c=>/^[+-]?\d*\.?\d+(?:e[+-]?\d+)?$/i.test(c);
/* One compound per line: [label] formula [ion] [measured m/z], separated by tabs (Excel), spaces or commas.
   Lines starting with # are ignored. The formula is the cell after which only an ion and a measured m/z
   follow, so a label such as "B" or "C1" is not taken for a formula when a formula comes later
   ("B  C6H12O6  [M+H]+  181.0707"); "B  [M+H]+" alone still means boron. */
export function parseBatch(text,defaultKey){
 const rows=[];const lines=String(text).split(/\r?\n/);
 if(lines.length>1000)throw Error('lines');
 lines.forEach((raw,i)=>{
  // a middle dot (hydrate, CuSO4·5H2O) is not removed here, so the formula is not read as one composition
  const line=normalize(String(raw).replace(/[·•∙⋅]/g,'|')).normalize('NFKC').trim();if(!line||line.startsWith('#'))return;
  let cells;
  // (tabs: an empty cell keeps its column, so an empty formula cell is not filled by the name; empty cells at the end are dropped)
  const tab=line.includes('\t');
  if(tab){cells=line.split('\t').map(c=>c.trim());while(cells.length&&!cells[cells.length-1])cells.pop();}
  else cells=line.replace(/[\[(][^\])]*[\])]\s*\d*[+-]?/g,m=>m.replace(/\s+/g,'')).split(/[\s,;]+/).filter(Boolean);
  const row={line:i+1,label:'',formula:'',counts:null,key:defaultKey,found:'',error:null};
  // mass numbers (¹³C) and a middle dot between parts of a formula (C6H12O6·H2O) are not read as a composition
  if(cells.some(c=>/\^\d/.test(c)&&/[A-Z]/.test(c))){row.label=cells.join(' ');row.error='isotope';rows.push(row);return;}
  if(/(?:[A-Z][a-z]?\d*)\s*\|\s*\d*\s*[A-Z]/.test(line)){row.label=cells.join(' ');row.error='hydrate';rows.push(row);return;}
  // the cells after the formula: ion types and at most one measured value
  const tail=from=>{
   const keys=[],nums=[];let bad=null;
   const rest=cells.slice(from);
   for(const [j,c] of rest.entries()){
    // an empty cell (tabs) only as the empty ion column before a measured value ("C6H12O6<tab><tab>181.0707")
    if(c===''){if(j===0&&rest.length===2)continue;bad='';break;}
    const key=ionKeyFrom(c);if(key){keys.push(key);continue;}if(isNumberLike(c)){nums.push(c);continue;}bad=c;break;}
   return {keys,nums,bad};
  };
  const fits=[];for(let fi=0;fi<cells.length;fi++)if(isFormula(cells[fi])&&tail(fi+1).bad===null)fits.push(fi);
  const words=a=>a.filter(Boolean).join(' ');
  if(!fits.length){
   const any=cells.findIndex(isFormula);
   if(any<0){
    // a formula with an element the tool has no data for (Tc, Ra ...) is named in the message
    const ei=cells.findIndex(c=>elementOf(c));
    if(ei>=0){row.label=words(cells.slice(0,ei));row.formula=cells[ei];row.error='element';row.bad=elementOf(cells[ei]);rows.push(row);return;}
    row.label=words(cells);row.error='formula';rows.push(row);return;}
   const last=cells.map((c,j)=>j).filter(j=>isFormula(cells[j])).pop();
   const {keys,nums,bad}=tail(last+1);
   // an empty cell where the formula should be (tabs: "B<tab><tab>[M+H]+<tab>181.0707"): the line is not read
   if(bad===''){row.label=words(cells);row.error='formula';rows.push(row);return;}
   row.label=words(cells.slice(0,last));row.formula=cells[last];if(keys.length)row.key=keys[0];if(nums.length)row.found=nums[0];
   row.error=/M/.test(bad)?'ion':'token';row.bad=bad;rows.push(row);return;
  }
  // the formula is the last formula-like cell that only an ion and a value follow (labels come first)
  const fi=fits[fits.length-1];
  row.label=words(cells.slice(0,fi));row.formula=cells[fi];
  // "C6H12O 6 [M+H]+": a short whole number right after a formula that ends with an element symbol may be its
  // last atom count split off by a space, not the measured m/z
  if(!tab&&/[A-Za-z]$/.test(cells[fi])&&/^\d{1,3}$/.test(cells[fi+1]||'')){row.error='split';row.bad=cells.slice(fi,fi+2).join(' ');rows.push(row);return;}
  // "C6H12O6 Na": the name would be a formula with digits and the formula a bare symbol, so which is which is unclear
  // (cells separated by tabs are taken as written; "B C6H12O6" is still read as name B and formula C6H12O6)
  // ("C6H12O6 181.0707 Na" too: a formula and a value before a bare symbol)
  if(!line.includes('\t')&&fi>0&&!/\d/.test(cells[fi])&&!cells.slice(0,fi).some(c=>/^[+-]$/.test(c))&&cells.slice(0,fi).some(c=>/\d/.test(c)&&isFormula(c))){row.error='ambiguous';row.bad=cells[fi];rows.push(row);return;}
  // "C6H12 O6", "C6H12O6 H2O", "C6H12O6 + Na": the formula may have been split by a space, so the line is not
  // read until the name and the formula are separated with a tab (a short name such as B, C1 or S1 is kept)
  const multi=c=>isFormula(c)&&/\d/.test(c)&&(c.match(/[A-Z]/g)||[]).length>=2;
  if(!line.includes('\t')&&fi>0&&(multi(cells[fi-1])||cells.slice(0,fi).some(c=>/^[+-]$/.test(c)))){row.error='split';row.bad=cells.slice(0,fi+1).join(' ');rows.push(row);return;}
  // "C6 H12O6", "C6 H12 O6": one-element names just before the formula that together with it are one formula in
  // Hill order (C, H, then the others alphabetically), with no element twice ("C1 C6H12O6" and "S1 C6H12O6" are names)
  if(!line.includes('\t')&&fi>0&&/^[A-Z][a-z]?\d+$/.test(cells[fi-1])){
   let j=fi-1;while(j>0&&/^[A-Z][a-z]?\d+$/.test(cells[j-1]))j--;
   const els=cells.slice(j,fi+1).join('').match(/[A-Z][a-z]?/g),rest=els.filter(e=>e!=='C'&&e!=='H');
   const order=els.includes('C')?['C',...(els.includes('H')?['H']:[]),...rest.sort()]:[...els].sort(),hill=els.join()===order.join();
   if(new Set(els).size===els.length&&hill){row.error='split';row.bad=cells.slice(j,fi+1).join(' ');rows.push(row);return;}
  }
  row.counts=parseFormula(cells[fi]);
  const {keys,nums}=tail(fi+1);
  const distinct=[...new Set(keys)];
  if(distinct.length>1){row.error='ionConflict';row.bad=distinct.join(', ');rows.push(row);return;}
  if(distinct.length)row.key=distinct[0];
  if(nums.length>1){row.error='token';row.bad=nums[1];rows.push(row);return;}
  if(nums.length){try{row.found=readFound(nums[0]);}catch{row.error='found';row.bad=nums[0];}}
  rows.push(row);
 });
 return rows;
}

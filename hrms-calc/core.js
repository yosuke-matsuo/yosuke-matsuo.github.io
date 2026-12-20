import {ELEMENTS,ELECTRON_MASS} from './constants.js?v=20261220-3';
import {ISOTOPES} from './isotopes.js?v=20261220-3';
import {ATOMIC_WEIGHTS} from './atomic-weights.js?v=20261220-3';
export {ELEMENTS,ELECTRON_MASS};
// [number of M, signed charge, atoms added (+) or removed (−)]
export const IONS = {
 '[M+H]+': [1,1,{H:1}], '[M+Na]+': [1,1,{Na:1}], '[M+K]+': [1,1,{K:1}], '[M+NH4]+': [1,1,{N:1,H:4}],
 '[M+Li]+': [1,1,{Li:1}], '[M+H-H2O]+': [1,1,{H:-1,O:-1}], '[M]+': [1,1,{}], '[M+2H]2+': [1,2,{H:2}],
 '[2M+H]+': [2,1,{H:1}], '[2M+Na]+': [2,1,{Na:1}], '[2M]+': [2,1,{}],
 '[M-H]-': [1,-1,{H:-1}], '[M+HCOO]-': [1,-1,{C:1,H:1,O:2}], '[M+CH3COO]-': [1,-1,{C:2,H:3,O:2}],
 '[M+Cl]-': [1,-1,{Cl:1}], '[M]-': [1,-1,{}], '[M-2H]2-': [1,-2,{H:-2}],
 '[2M-H]-': [2,-1,{H:-1}], '[2M]-': [2,-1,{}]
};
// every element symbol: one the tool has no data for (Tc, Po, Ra ...) gets its own error
const SYMBOLS=new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' '));
export function parseFormula(input) {
 if(typeof input!=='string'||!input.length||input.length>500) throw Error('formula');
 const s=input.trim(); const out={}; const re=/([A-Z][a-z]?)([0-9]*)/gy;let pos=0,m;
 while((m=re.exec(s))){
  const n=m[2]===''?1:Number(m[2]);
  if(!Object.hasOwn(ELEMENTS,m[1])&&SYMBOLS.has(m[1])&&/^(?:[A-Z][a-z]?\d*)+$/.test(s)){const e=Error('element');e.symbol=m[1];throw e;}
  if(!Object.hasOwn(ELEMENTS,m[1])||!Number.isSafeInteger(n)||n<1||n>10000)throw Error('formula');
  out[m[1]]=(out[m[1]]||0)+n;if(out[m[1]]>10000)throw Error('formula');pos=re.lastIndex;
 }
 if(pos!==s.length||!pos)throw Error('formula');return out;
}
export function formula(c) {
 const keys=Object.keys(c).filter(k=>c[k]>0).sort();
 if(c.C){keys.splice(keys.indexOf('C'),1);if(c.H)keys.splice(keys.indexOf('H'),1);keys.unshift(...(c.H?['C','H']:['C']));}
 return keys.map(k=>k+(c[k]===1?'':c[k])).join('');
}
export function mass(c){
 let result=0;
 // summed in element order, so the same composition written in another order gives the same number
 for(const [e,n] of Object.entries(c).sort(([a],[b])=>a<b?-1:a>b?1:0)){
  if(!Object.hasOwn(ELEMENTS,e)||!Number.isSafeInteger(n)||n<0||n>100000)throw Error('formula');
  result+=Number(ELEMENTS[e].mass)*n;
 }
 return result;
}
// composition of the ion: mult × M + added − removed atoms
export function ionCounts(c,key){
 if(!Object.hasOwn(IONS,key))throw Error('ion');
 const [mult,,delta]=IONS[key];const counts={};
 for(const [e,n] of Object.entries(c))counts[e]=n*mult;
 for(const [e,n] of Object.entries(delta))counts[e]=(counts[e]||0)+n;
 if(Object.values(counts).some(n=>n<0))throw Error('composition');
 if(!Object.values(counts).some(n=>n>0))throw Error('composition');
 return counts;
}
export function ion(c,key){
 const counts=ionCounts(c,key);const z=IONS[key][1];
 const neutral=mass(c); if(!(neutral>0))throw Error('formula');
 const mz=(mass(counts)-z*ELECTRON_MASS)/Math.abs(z);
 if(!(mz>0))throw Error('composition');
 return {formula:formula(c),ionFormula:formula(counts),z,neutral,mz,molecularWeight:molecularWeight(c),molecularWeightText:formatMolecularWeight(c)};
}
/* Molecular weight of the neutral formula from the CIAAW abridged standard atomic weights. */
// summed in exact units of 0.0001 (the finest digit of the abridged values), so ties such as 186.035 round correctly
function molecularWeightUnits(c){
 let u=0;
 for(const [e,n] of Object.entries(c)){const a=ATOMIC_WEIGHTS[e];if(a===undefined)throw Error('formula');u+=n*Math.round(Number(a)*1e4);}
 return u;
}
export const molecularWeight=c=>molecularWeightUnits(c)/1e4;
// shown to two decimal places, or fewer when an element's abridged value has fewer (Pb 207.2), rounding half up
export function formatMolecularWeight(c){
 let d=2;for(const [e,n] of Object.entries(c))if(n>0&&ATOMIC_WEIGHTS[e]!==undefined)d=Math.min(d,(String(ATOMIC_WEIGHTS[e]).split('.')[1]||'').length);
 const step=10**(4-d);return (Math.floor(molecularWeightUnits(c)/step+0.5)/10**d).toFixed(d);
}
export const ppm=(found,calculated)=>(found-calculated)/calculated*1e6;
export function dbe(c){
 if(Object.keys(c).some(k=>c[k]&&!['C','H','N','O','S','F','Cl','Br','I'].includes(k)))return null;
 return 1+(c.C||0)+(c.N||0)/2-((c.H||0)+(c.F||0)+(c.Cl||0)+(c.Br||0)+(c.I||0))/2;
}
/* Isotope pattern of a composition with signed charge z.
   Isotopologues with the same total mass number are combined into one peak:
   abundance = sum, m/z = abundance-weighted mean. shift = mass number − that of the
   most-abundant-isotope (monoisotopic) composition. Intensities are relative to the largest peak. */
export function isotopePattern(counts,z,{minRelative=1e-3,maxPeaks=20}={}){
 if(!Number.isInteger(z)||z===0)throw Error('charge');
 const prune=d=>{let max=0;for(const p of d.P)if(p>max)max=p;const cut=max*1e-14;let a=0,b=d.P.length-1;
  while(a<b&&d.P[a]<cut)a++;while(b>a&&d.P[b]<cut)b--;return {a0:d.a0+a,P:d.P.slice(a,b+1),PM:d.PM.slice(a,b+1)};};
 const conv=(x,y)=>{const n=x.P.length+y.P.length-1,P=new Float64Array(n),PM=new Float64Array(n);
  for(let i=0;i<x.P.length;i++){const xp=x.P[i],xm=x.PM[i];if(!xp)continue;
   for(let j=0;j<y.P.length;j++){P[i+j]+=xp*y.P[j];PM[i+j]+=xm*y.P[j]+xp*y.PM[j];}}
  return prune({a0:x.a0+y.a0,P,PM});};
 let dist={a0:0,P:Float64Array.of(1),PM:Float64Array.of(0)},mono=0;
 for(const [e,n0] of Object.entries(counts)){
  const n=n0|0;if(!n)continue;if(!Object.hasOwn(ISOTOPES,e)||n<0||n>100000)throw Error('formula');
  const iso=ISOTOPES[e],a0=Math.min(...iso.map(i=>i[0])),len=Math.max(...iso.map(i=>i[0]))-a0+1;
  let base={a0,P:new Float64Array(len),PM:new Float64Array(len)};
  for(const [a,m,p] of iso){base.P[a-a0]+=p;base.PM[a-a0]+=p*m;}
  mono+=n*iso.reduce((x,y)=>y[2]>x[2]?y:x)[0];
  let k=n,acc=null;while(k){if(k&1)acc=acc?conv(acc,base):base;k>>=1;if(k)base=conv(base,base);}
  dist=conv(dist,acc);
 }
 let max=0;for(const p of dist.P)if(p>max)max=p;
 let peaks=[];for(let i=0;i<dist.P.length;i++){const p=dist.P[i];if(!(p>0))continue;
  peaks.push({shift:dist.a0+i-mono,mz:(dist.PM[i]/p-z*ELECTRON_MASS)/Math.abs(z),relative:p/max*100,abundance:p});}
 peaks=peaks.filter(p=>p.relative>=minRelative*100);
 if(peaks.length>maxPeaks)peaks=peaks.sort((a,b)=>b.relative-a.relative).slice(0,maxPeaks).sort((a,b)=>a.shift-b.shift);
 return peaks;
}
/* Br and Cl isotopologues of an ion composition with signed charge z: each combination of their isotopes,
   all other elements at their most abundant isotope. Relative intensity from the Br and Cl abundances only
   (multinomial), largest = 100; rows below minRelative % are left out, at most maxRows (most intense), by mass.
   Returns [] when the composition has no Br or Cl. */
export function halogenIsotopologues(counts,z,{minRelative=1,maxRows=6}={}){
 if(!Number.isInteger(z)||z===0)throw Error('charge');
 const hal=['Br','Cl'].filter(e=>(counts[e]|0)>0);if(!hal.length)return [];
 const base=mass(counts);
 // per element: the distribution of its n atoms over its isotopes
 const parts=hal.map(e=>{
  const n=counts[e]|0,iso=[...ISOTOPES[e]].sort((a,b)=>a[0]-b[0]),top=iso.reduce((x,y)=>y[2]>x[2]?y:x);
  const out=[];const lnf=k=>{let x=0;for(let i=2;i<=k;i++)x+=Math.log(i);return x;};
  const rec=(i,left,ks)=>{if(i===iso.length-1){const all=[...ks,left];let lp=lnf(n),dm=0;
    all.forEach((k,j)=>{lp+=k*Math.log(iso[j][2])-lnf(k);dm+=k*(iso[j][1]-top[1]);});
    out.push({atoms:all.map((k,j)=>({a:iso[j][0],e,n:k})).filter(x=>x.n>0),p:Math.exp(lp),dm});return;}
   for(let k=left;k>=0;k--)rec(i+1,left-k,[...ks,k]);};
  rec(0,n,[]);
  // a combination is at most as intense, relative to the largest, as each of its parts, so parts below the
  // threshold can be dropped before the product (keeps the table small for formulas with many Br/Cl atoms)
  let top2=0;for(const x of out)if(x.p>top2)top2=x.p;
  return out.filter(x=>x.p>=top2*minRelative/100);
 });
 let rows=[{atoms:[],p:1,dm:0}];
 for(const list of parts)rows=rows.flatMap(r=>list.map(x=>({atoms:[...r.atoms,...x.atoms],p:r.p*x.p,dm:r.dm+x.dm})));
 let max=0;for(const r of rows)if(r.p>max)max=r.p;
 rows=rows.map(r=>({atoms:r.atoms,mz:(base+r.dm-z*ELECTRON_MASS)/Math.abs(z),relative:r.p/max*100})).filter(r=>r.relative>=minRelative);
 if(rows.length>maxRows)rows=rows.sort((a,b)=>b.relative-a.relative).slice(0,maxRows);
 return rows.sort((a,b)=>a.mz-b.mz);
}
// Optional filters for candidate formulas of the neutral M.
// Element ratios: "common range" (covering 99.7% of formulas) of Kind & Fiehn, BMC Bioinformatics 2007, 8, 105 (Table 2).
export const RATIO_LIMITS={H:[0.2,3.1],N:[0,1.3],O:[0,1.2],P:[0,0.3],S:[0,0.8],Si:[0,0.5]};
// true / false, or null when the rule cannot be applied (DBE undefined for the elements; no carbon for ratios)
export function dbeRule(c){const d=dbe(c);return d===null?null:d>=0&&Number.isInteger(d);}
export function ratioRule(c){if(!(c.C>0))return null;
 for(const [e,[lo,hi]] of Object.entries(RATIO_LIMITS)){const r=(c[e]||0)/c.C;if(r<lo-1e-12||r>hi+1e-12)return false;}return true;}
export function search({found,tolerance,unit,adduct,ranges,filters={}},limits={}){
 if(typeof filters!=='object'||filters===null)throw Error('search');
 const useDbe=filters.dbe===true,useRatio=filters.ratio===true;
 if(!Number.isFinite(found)||found<=0||found>100000||!Number.isFinite(tolerance)||tolerance<0||
 !['ppm','mDa'].includes(unit)||(unit==='ppm'&&tolerance>=1e6)||!Object.hasOwn(IONS,adduct))throw Error('search');
 const [mult,z,delta]=IONS[adduct];
 if(!Array.isArray(ranges)||!ranges.length||ranges.length>Object.keys(ELEMENTS).length)throw Error('range');
 const seen=new Set();let rows=ranges.map(([e,min,max])=>{
  if(!Object.hasOwn(ELEMENTS,e)||seen.has(e)||!Number.isInteger(min)||!Number.isInteger(max)||min<0||max<min||max>1000)throw Error('range');
  seen.add(e);return {e,min,max,w:Number(ELEMENTS[e].mass)};
 }).filter(r=>r.max>0).sort((a,b)=>b.w-a.w);
 if(!rows.length)throw Error('range');
 let offset=0;for(const [e,n]of Object.entries(delta))offset+=Number(ELEMENTS[e].mass)*n;
 offset-=z*ELECTRON_MASS;
 const lowMz=unit==='ppm'?found/(1+tolerance/1e6):found-tolerance/1000;
 const highMz=unit==='ppm'?found/(1-tolerance/1e6):found+tolerance/1000;
 const low=(lowMz*Math.abs(z)-offset)/mult,high=(highMz*Math.abs(z)-offset)/mult;
 const mins=Array(rows.length+1).fill(0),maxs=[...mins];
 for(let i=rows.length-1;i>=0;i--){mins[i]=mins[i+1]+rows[i].min*rows[i].w;maxs[i]=maxs[i+1]+rows[i].max*rows[i].w;}
 // results sorted by the absolute error in the unit of the tolerance; beyond maxResults only the best are kept
 // (the whole range is still searched, so the best candidates are never lost to the order of the search)
 const err=r=>Math.abs(unit==='ppm'?r.ppm:r.mDa),order=(a,b)=>err(a)-err(b)||a.formula.localeCompare(b.formula);
 let results=[];const counts={};let nodes=0,aborted=false,truncated=false,excluded=0;
 const maxNodes=limits.maxNodes??2000000,maxResults=limits.maxResults??5000;
 const keep=()=>{results.sort(order);if(results.length>maxResults){results=results.slice(0,maxResults);truncated=true;}};
 function visit(i,sum){
  if(aborted)return;if(++nodes>maxNodes){aborted=true;return;}
  if(sum+mins[i]>high+1e-9||sum+maxs[i]<low-1e-9)return;
  if(i===rows.length){
   let r;try{r=ion(counts,adduct);}catch(e){if(['composition','formula'].includes(e.message))return;throw e;}
   const error=ppm(found,r.mz),md=(found-r.mz)*1000;
   if(Math.abs(unit==='ppm'?error:md)<=tolerance+1e-8){
    if((useDbe&&dbeRule(counts)===false)||(useRatio&&ratioRule(counts)===false)){excluded++;return;}
    results.push({...r,ppm:error,mDa:md,dbe:dbe(counts)});if(results.length>=2*maxResults)keep();
   }return;
  }
  const r=rows[i];
  const from=Math.max(r.min,Math.ceil((low-sum-maxs[i+1]-1e-9)/r.w));
  const to=Math.min(r.max,Math.floor((high-sum-mins[i+1]+1e-9)/r.w));
  for(let n=from;n<=to&&!aborted;n++){counts[r.e]=n;visit(i+1,sum+n*r.w);}
  delete counts[r.e];
 }
 visit(0,0);keep();
 return {results,complete:!aborted&&!truncated,nodes,excluded};
}

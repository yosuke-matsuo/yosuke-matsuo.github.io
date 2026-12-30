'use strict';
// A disconnected, neutral "Cl" in SMILES denotes hydrogen chloride.
// Do not silently discard a component, guess protonation or modify a C-Cl bond.
const SALT_IONS=/^\[(?:F|Cl|Br|I)-\]$|^\[(?:Li|Na|K|Cs)\+\]$/;
// polyatomic counterions: the central atom (charged) and its number of F atoms (PF6⁻, BF4⁻)
const POLY_IONS={'F[P-](F)(F)(F)(F)F':{el:'P',z:15,n:6},'F[B-](F)(F)F':{el:'B',z:5,n:4},'F[Sb-](F)(F)(F)(F)F':{el:'Sb',z:51,n:6},'F[As-](F)(F)(F)(F)F':{el:'As',z:33,n:6}};
// the perfluorinated alkoxyaluminate [Al{OC(CF3)3}4]⁻, known by its atoms however its SMILES is written
const ALKOXYALUMINATE={el:'Al',z:13,n:4,name:'[Al{OC(CF3)3}4]',width:92,ink:70};
{const cf3='C(F)(F)F',r='OC('+cf3+')('+cf3+')'+cf3;ALKOXYALUMINATE.smiles='['+'Al-]('+r+')('+r+')('+r+')'+r}
// polyatomic counterions written by a name: the name, the width of its label, the ion, its atoms (symbol, x, y in bond lengths about the charged
// one, which stands first) and its bonds. Each is known by the numbers of its atoms, however its SMILES is written
const NAMED_IONS=[
 ['NTf2',26,'[N-](S(=O)(=O)C(F)(F)F)S(=O)(=O)C(F)(F)F','N 0 0 S -0.87 0.5 O -0.37 1.37 O -1.37 -0.37 C -1.73 1 F -1.24 1.86 F -2.24 1.86 F -2.6 0.49 S 0.87 -0.5 O 0.37 -1.37 O 1.37 0.37 C 1.73 -1 F 1.24 -1.86 F 2.24 -1.86 F 2.6 -0.49','0-1 1-2= 1-3= 1-4 4-5 4-6 4-7 0-8 8-9= 8-10= 8-11 11-12 11-13 11-14'],
 ['OTf',22,'[O-]S(=O)(=O)C(F)(F)F','O 0 0 S 1 -0 O 1 1 O 1 -1 C 2 -0 F 2 -1 F 2.87 -0.5 F 2.5 0.86','0-1 1-2= 1-3= 1-4 4-5 4-6 4-7'],
 ['BPh4',26,'[B-](c1ccccc1)(c1ccccc1)(c1ccccc1)c1ccccc1','B 0 0 C -1.3 -0.77 C -1.3 -1.74 C -2.15 -2.23 C -2.99 -1.75 C -3 -0.77 C -2.15 -0.28 C -0.76 0.56 C -1.6 0.08 C -2.45 0.57 C -2.45 1.55 C -1.6 2.04 C -0.76 1.54 C 0.56 -0.81 C 1.54 -0.81 C 2.03 -1.66 C 1.54 -2.51 C 0.56 -2.51 C 0.07 -1.66 C 0.56 0.89 C 0.07 1.74 C 0.56 2.59 C 1.55 2.59 C 2.03 1.74 C 1.54 0.89','0-1 1-2= 2-3 3-4= 4-5 5-6= 0-7 7-8= 8-9 9-10= 10-11 11-12= 0-13 13-14= 14-15 15-16= 16-17 17-18= 0-19 19-20= 20-21 21-22= 22-23 23-24= 6-1 12-7 18-13 24-19'],
 ['BArF',30,'[B-](c1cc(C(F)(F)F)cc(C(F)(F)F)c1)(c1cc(C(F)(F)F)cc(C(F)(F)F)c1)(c1cc(C(F)(F)F)cc(C(F)(F)F)c1)c1cc(C(F)(F)F)cc(C(F)(F)F)c1','B 0 0 C 0.38 -1.06 C -0.04 -1.92 C 0.49 -2.7 C 0.19 -3.41 F 1.04 -3.83 F 0.21 -4.36 F -0.58 -3.4 C 1.44 -2.63 C 1.85 -1.78 C 2.47 -1.41 F 3.9 -2.07 F 3.96 -1.8 F 3.9 -2.07 C 1.32 -1 C 1.18 0.14 C 1.77 -0.6 C 2.71 -0.47 C 3.35 -0.99 F 2.75 -2.38 F 3.04 -2.51 F 2.75 -2.38 C 3.07 0.4 C 2.49 1.15 C 2.99 1.83 F 3.77 1.28 F 3.85 2.24 F 2.69 2.42 C 1.55 1.02 C -0.8 -0.41 C -0.8 -1.35 C -1.63 -1.83 C -1.69 -2.73 F -0.73 -2.66 F -1.27 -3.71 F -2.56 -3.13 C -2.44 -1.35 C -2.44 -0.4 C -3.27 0.08 F -2.79 0.9 F -3.74 0.9 F -4.09 -0.4 C -1.62 0.07 C 0.04 1.01 C 0.86 1.5 C 0.84 2.45 C 1.54 2.98 F 1.98 2.13 F 2.6 3.17 F 1.4 3.92 C 0.01 2.91 C -0.8 2.42 C -1.62 2.89 F -2.1 2.07 F -2.57 2.89 F -1.63 3.84 C -0.78 1.47','0-1 1-2= 2-3 3-4 4-5 4-6 4-7 3-8= 8-9 9-10 10-11 10-12 10-13 9-14= 0-15 15-16= 16-17 17-18 18-19 18-20 18-21 17-22= 22-23 23-24 24-25 24-26 24-27 23-28= 0-29 29-30= 30-31 31-32 32-33 32-34 32-35 31-36= 36-37 37-38 38-39 38-40 38-41 37-42= 0-43 43-44= 44-45 45-46 46-47 46-48 46-49 45-50= 50-51 51-52 52-53 52-54 52-55 51-56= 14-1 28-15 42-29 56-43'],
 ['B(C6F5)4',46,'[B-](c1c(F)c(F)c(F)c(F)c1F)(c1c(F)c(F)c(F)c(F)c1F)(c1c(F)c(F)c(F)c(F)c1F)c1c(F)c(F)c(F)c(F)c1F','B 0 0 C 2.96 -1.37 C 3.77 -0.9 F 3.8 -0 C 4.58 -1.37 F 5.42 -0.92 C 4.59 -2.29 F 5.44 -2.78 C 3.79 -2.77 F 3.84 -3.72 C 2.97 -2.31 F 2.22 -2.81 C -0.18 -0.83 C -0.99 -1.27 F -1.79 -0.8 C -1.02 -2.19 F -1.82 -2.66 C -0.23 -2.68 F -0.23 -3.6 C 0.58 -2.24 F 1.38 -2.7 C 0.61 -1.32 F 1.03 -1.29 C 0.31 0.98 C 1.23 1.04 F 1.73 0.26 C 1.64 1.87 F 2.56 1.91 C 1.13 2.64 F 1.56 3.46 C 0.21 2.59 F -0.29 3.37 C -0.21 1.76 F -1.13 1.71 C -2.51 0.08 C -2.96 -0.73 F -2.47 -1.52 C -3.89 -0.76 F -4.33 -1.58 C -4.38 0.03 F -5.3 -0 C -3.94 0.85 F -4.42 1.63 C -3 0.87 F -2.57 1.69','0-1 1-2= 2-3 2-4 4-5 4-6= 6-7 6-8 8-9 8-10= 10-11 0-12 12-13= 13-14 13-15 15-16 15-17= 17-18 17-19 19-20 19-21= 21-22 0-23 23-24= 24-25 24-26 26-27 26-28= 28-29 28-30 30-31 30-32= 32-33 0-34 34-35= 35-36 35-37 37-38 37-39= 39-40 39-41 41-42 41-43= 43-44 10-1 21-12 32-23 43-34'],
 ['TCPhth',30,'O=C1[N-]C(=O)c2c(Cl)c(Cl)c(Cl)c(Cl)c21','N 0 0 O -0.28 -1.76 C -0.59 -0.81 C -0.59 0.81 O -0.28 1.76 C -1.54 0.5 C -2.4 1 Cl -2.4 2 C -3.27 0.5 Cl -4.14 1 C -3.27 -0.5 Cl -4.14 -1 C -2.4 -1 Cl -2.4 -2 C -1.54 -0.5','1-2= 2-0 0-3 3-4= 3-5 5-6= 6-7 6-8 8-9 8-10= 10-11 10-12 12-13 12-14= 14-2 14-5'],
 ['ClO4',26,'[O-]Cl(=O)(=O)=O','O 0 0 Cl 0.5 -0.87 O 1 -0 O -0.37 -1.37 O 1.36 -1.37','0-1 1-2= 1-3= 1-4=']].map(([name,width,smiles,atoms,bonds])=>{const a=atoms.split(' '),A=[];for(let i=0;i<a.length;i+=3)A.push([a[i],+a[i+1],-a[i+2]]);
  return {name,width,smiles,el:A[0][0],n:0,atoms:A,bonds:bonds.split(' ').map(q=>[...q.replace('=','').split('-').map(Number),q.includes('=')?2:1]),key:ionKey(A.map(q=>q[0]))}});
function ionKey(els){return [...els].sort().join('')}
// (the name as it is written, the F of BArF raised: runs of text with their style, 96 a formula, 64 raised)
const ionRuns=P=>P.name==='BArF'?[['BAr',96],['F-',64]]:[[(P.name||P.el+'F'+P.n)+'-',96]];
const ionZ={C:6,N:7,O:8,F:9,S:16,B:5,Cl:17,P:15};
function namedIon(s){if(!/-\d*\]/.test(s)||/\+|\*/.test(s)||netCharge(s)!==-1)return null;const els=s.replace(/\[|\]/g,' ').match(/Cl|Br|Si|Al|Se|[A-Z]|[bcnops]/g)||[],key=ionKey(els.filter(e=>e!=='H').map(e=>e[0].toUpperCase()+e.slice(1)));return NAMED_IONS.find(P=>P.key===key)||null}
const polyIon=s=>POLY_IONS[s]||(/\[Al-\]/.test(s)&&!/[a-z+=#@:%.\\\/]/.test(s.replace(/\[Al-\]/,''))&&(s.match(/F/g)||[]).length===36&&(s.match(/C/g)||[]).length===16&&(s.match(/O/g)||[]).length===4&&!/[^FCO()\[\]\d]/.test(s.replace(/\[Al-\]/,''))?ALKOXYALUMINATE:null)||namedIon(s);
// the atoms of a polyatomic ion about its centre: [symbol, atomic number, the atom it is bonded to, x, y] in bond lengths
// (bonds: those of a named ion, with their order; otherwise each atom is bonded to the one named with it)
function ionAtoms(P){if(P.atoms){const out=P.atoms.map(([el,x,y])=>[el,ionZ[el],0,x,y]);return Object.assign(out,{bonds:P.bonds})}const out=[[P.el,P.z,-1,0,0]],add=(el,z,p,an,d=1)=>out.push([el,z,p,out[p][3]+d*Math.cos(an),out[p][4]+d*Math.sin(an)])-1;
 for(let k=0;k<P.n;k++){const an=(P.n===4?45:30)*Math.PI/180+k*2*Math.PI/P.n;if(!P.name){add('F',9,0,an);continue}
  const o=add('O',8,0,an),c=add('C',6,o,an);for(const t of [-1,0,1]){const q=add('C',6,c,an+t*Math.PI/2.4,t?1:1.1);for(const u of [-1,0,1])add('F',9,q,an+t*Math.PI/2.4+u*Math.PI/2.6,.8)}}
 return Object.assign(out,{bonds:out.map((q,k)=>[q[2],k,1]).slice(1)})}
// the sum of the charges written in a SMILES ([N+], [B-], [Fe+2])
function netCharge(smi){let c=0;for(const m of smi.matchAll(/\[[^\]]*?([+-])(\d*)\]/g))c+=(m[1]==='+'?1:-1)*(+m[2]||1);return c}
// (linked: molecules threaded through one another, a ring on its axle: together they are the structure)
function splitSalt(smi,linked){
 const parts=smi.split('.');
 if(parts.length===1)return {main:smi,hcl:0};
 const isHCl=s=>/^(?:Cl|\[ClH\]|\[H\]Cl|Cl\[H\])$/.test(s),isIon=s=>SALT_IONS.test(s)||!!polyIon(s),ions=parts.filter(isIon);
 const hcl=parts.filter(isHCl).length;
 const own=parts.filter(s=>!isHCl(s)&&!isIon(s)),main=linked?[own.join('.')]:own;
 if(linked&&!hcl&&!ions.length)return {main:smi,hcl:0};
 // counterions of a charged structure (the 2 Br⁻ of a dication): kept, written after it, when they balance its charge
 if(ions.length&&!hcl&&main.length===1&&main[0]&&netCharge(main[0])+netCharge(ions.join('.'))===0)return {main:main[0],hcl:ions.join('.')};
 if(hcl<1||hcl>2||ions.length||main.length!==1||!main[0])fail('複数成分のうち、中性の本体に HCl が 1～2 分子付いた表記と、電荷のつり合う対イオン（Br⁻ など）のみ対応しています。');
 return {main:main[0],hcl};
}
// The net charge of a complex written once, after a bracket at its upper right (]+): two or three lines and the sign, where
// they are drawn when the atoms are known in the drawing (overall.at), otherwise at the corner of the structure.
// Returns the document and the place of the counterion.
function overallXML(xml,o){
 const P=new Map(Array.from(xml.matchAll(/<n id="(\d+)" p="([^"]+)"/g),m=>[+m[1]-10,m[2].split(' ').map(Number)])),all=[...P.values()];
 // picture to page: one scale and a shift, from the atoms
 let map=null;if(o.at){const pr=o.at.map((q,i)=>q&&P.has(i)?[q,P.get(i)]:null).filter(Boolean);
  if(pr.length>2){const c=j=>k=>pr.reduce((s,q)=>s+q[j][k],0)/pr.length,a=[c(0)(0),c(0)(1)],b=[c(1)(0),c(1)(1)];let u=0,v=0,w=0;
   for(const [q,r] of pr){const x=q[0]-a[0],y=q[1]-a[1],X=r[0]-b[0],Y=r[1]-b[1];u+=x*X+y*Y;w+=x*Y-y*X;v+=x*x+y*y}
   // (a structure turned away from the drawing: the bracket stays upright, at the upper right corner of the turned structure)
   const s=u/v;if(s>0&&Math.abs(Math.atan2(w,u))<.09)map=([x,y])=>[b[0]+s*(x-a[0]),b[1]+s*(y-a[1])]}}
 const x1=Math.max(...all.map(q=>q[0]))+9,y0=Math.min(...all.map(q=>q[1]))-4;
 let lines=null,sign=null;
 if(o.net){if(map&&o.sign){sign=map(o.sign);lines=(o.lines||[]).map(([a,b,c,d])=>[...map([a,b]),...map([c,d])])}else{lines=[[x1-9,y0,x1,y0],[x1,y0,x1,y0+12]];sign=[x1+5,y0+1.5]}}
 let a='';(lines||[]).forEach((l,i)=>{a+='<graphic id="'+(7001+i)+'" BoundingBox="'+l.map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Line" LineType="Solid"/>\n'});
 if(sign){const n=Math.abs(o.net),text=(n>1?n:'')+(o.net>0?'+':'&#8722;');
  a+='<t id="7010" p="'+(sign[0]-2.9-(n>1?5.6:0)).toFixed(3)+' '+(sign[1]+3.4).toFixed(3)+'" Justification="Left"><s font="3" size="10">'+text+'</s></t>\n'}
 // (the counterion, its P or symbol before its sign; not over an atom)
 let ion=null;if(map&&(o.ion||o.first)){const [x,y]=map(o.ion||o.first);ion=Object.assign([o.ion?x-15.6:x,y],{letter:!o.ion});
  // (right behind the charged atom, N+Cl-: with room for the sign of that atom)
  if(o.first)for(const m of xml.matchAll(/<n id="\d+" p="([\d.-]+) ([\d.-]+)"[^>]* Charge="/g))if(Math.abs(m[2]-y)<9&&ion[0]>+m[1]&&ion[0]-m[1]<17)ion[0]=+m[1]+17;
  if(all.some(q=>q[0]>ion[0]-10&&q[0]<ion[0]+24&&Math.abs(q[1]-y)<9))ion=null}
 return {xml:xml.replace('</page>',a+'</page>'),ion,right:sign?sign[0]:-Infinity};
}
function saltXML(xml,count,overall=null){
 let at=null,right=-Infinity;if(overall)({xml,ion:at,right}=overallXML(xml,overall));
 if(!count)return xml;
 if(typeof count==='string')return ionXML(xml,count.split('.'),at,right);
 const pos=Array.from(xml.matchAll(/<n [^>]*?p="([^"]+)"/g),m=>m[1].split(' ').map(Number));
 const x=Math.max(...pos.map(a=>a[0]))+26;
 const y=(Math.min(...pos.map(a=>a[1]))+Math.max(...pos.map(a=>a[1])))/2;
 let a='';
 for(let i=0;i<count;i++){
  const j=4000+i*3,px=x+i*30;
  a+='<t id="'+j+'" p="'+px.toFixed(3)+' '+(y+3.6).toFixed(3)+'" Justification="Left"><s font="3" size="10">&#183;</s></t>\n';
  a+='<fragment id="'+(j+1)+'"><n id="'+(j+2)+'" p="'+(px+15.2).toFixed(3)+' '+y.toFixed(3)+'" Element="17" NumHydrogens="1"><t Justification="Right"><s font="3" size="10" face="96">HCl</s></t></n></fragment>\n';
 }
 return xml.replace('</page>',a+'</page>');
}
// counterions after the structure, each with its charge (Br⁻): CDXML labels such as ChemDraw writes for a charged atom
function ionXML(xml,ions,at=null,right=-Infinity){
 const pos=Array.from(xml.matchAll(/<n [^>]*?p="([^"]+)"/g),m=>m[1].split(' ').map(Number));
 const x=at?at[0]:Math.max(right-6,...pos.map(a=>a[0]))+26,y=at?at[1]:(Math.min(...pos.map(a=>a[1]))+Math.max(...pos.map(a=>a[1])))/2,Z={F:9,Cl:17,Br:35,I:53,Li:3,Na:11,K:19,Cs:55};
 let a='';
 let dx=0;
 // (the label of a polyatomic ion is about 21 wide)
 ions.forEach((ion,i)=>{const P=polyIon(ion),px=x+dx-(at&&!at.letter&&P?.ink?P.ink-15.6:0);dx+=P?P.width||36:30;
  // a polyatomic ion: one label (PF6-) holding its atoms, as ChemDraw writes it; expanding the label gives the drawn-out ion
  if(P){const j=5000+i*200,A=ionAtoms(P),at=q=>(px+14.4*q[3]).toFixed(3)+' '+(y+14.4*q[4]).toFixed(3);
   let f='<fragment id="'+(j+1)+'"><n id="'+(j+16)+'" p="'+px.toFixed(3)+' '+y.toFixed(3)+'" NodeType="Fragment" LabelDisplay="Left"><fragment id="'+(j+17)+'">';
   A.forEach((q,k)=>{f+='<n id="'+(j+20+k)+'" p="'+at(q)+'"'+(q[1]===6?'':' Element="'+q[1]+'" NumHydrogens="0"')+(k?'':' Charge="-1"')+'/>\n'});A.bonds.forEach(([p,q,o],k)=>{f+='<b id="'+(j+101+k)+'" B="'+(j+20+p)+'" E="'+(j+20+q)+'"'+(o>1?' Order="'+o+'"':'')+'/>\n'});
   a+=f+'</fragment><t Justification="Left" LabelJustification="Left">'+ionRuns(P).map(([x,f])=>'<s font="3" size="10" face="'+f+'">'+x+'</s>').join('')+'</t></n></fragment>\n';return}
  const [,el,sg]=/^\[([A-Za-z]+)([+-])\]$/.exec(ion),j=4000+i*3;
  a+='<fragment id="'+(j+1)+'"><n id="'+(j+2)+'" p="'+px.toFixed(3)+' '+y.toFixed(3)+'" Element="'+Z[el]+'" NumHydrogens="0" Charge="'+(sg==='+'?1:-1)+'" LabelDisplay="Left"><t Justification="Left" LabelJustification="Left"><s font="3" size="10" face="96">'+el+sg+'</s></t></n></fragment>\n'});
 return xml.replace('</page>',a+'</page>');
}
function saltMOL(block,count){
 if(!count)return block;
 if(typeof count==='string'){const {points,l}=parseBlock(block),k=points.length,bb=box(points),ions=count.split('.'),f=x=>x.toFixed(4).padStart(10);
  // (a polyatomic ion: its central atom, charged, with its F atoms around it and bonded to it)
  const nb=+l[3].slice(3,6),atomL=[],bondL=[],chg=[];let dx=0;
  ions.forEach((ion,i)=>{const P=polyIon(ion),cx=bb.x+bb.w/2+4.3+dx+(P?.name?4:0),cy=-bb.y,c=k+atomL.length+1;dx+=P?P.name?10:3:1.5;chg.push('M  CHG  1'+String(c).padStart(4)+(ion.includes('+')?'   1':'  -1'));
   const A=P?ionAtoms(P):[[/^\[([A-Za-z]+)[+-]\]$/.exec(ion)[1],0,-1,0,0]],r=P?.name?1.5:.8;
   A.forEach(([el,,,x,y])=>{atomL.push(f(cx+r*x)+f(cy-r*y)+'    0.0000 '+el.padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0');});(A.bonds||[]).forEach(([p,m,o])=>bondL.push(String(c+p).padStart(3)+String(c+m).padStart(3)+'  '+o+'  0  0  0  0'))});
  l.splice(4+k+nb,0,...bondL);l.splice(4+k,0,...atomL);l[3]=String(k+atomL.length).padStart(3)+String(nb+bondL.length).padStart(3)+l[3].slice(6);
  const end=l.lastIndexOf('M  END');l.splice(end,0,...chg);return l.join('\n')}
 const {points,l}=parseBlock(block),k=points.length,bb=box(points);
 l[3]=String(k+count).padStart(3)+l[3].slice(3);
 const f=x=>x.toFixed(4).padStart(10);
 for(let i=0;i<count;i++)l.splice(4+k+i,0,f(bb.x+bb.w/2+4.3+i*3.2)+f(-bb.y)+'    0.0000 Cl  0  0  0  0  0  0  0  0  0  0  0  0');
 return l.join('\n');
}
// Coordination bonds (N->Zn): bond type 9 belongs to V3000 molfiles, so a file with them is written in V3000 by RDKit
// (the same structure: checked by its SMILES)
function dativeMOL(rd,mb){
 const l=mb.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);
 if(!l.slice(4+na,4+na+nb).some(s=>+s.slice(6,9)===9))return mb;
 let m,c;try{m=rd.get_mol(mb,JSON.stringify({removeHs:false}));if(!m||!m.is_valid())fail('配位結合を含む MOL を書き出せませんでした。');
  const v3=m.get_v3Kmolblock();c=rd.get_mol(v3,JSON.stringify({removeHs:false}));// (the double bonds of a chelate ring, whose geometry the ring gives, are named in one of the two and not in the other)
  const plain=x=>{let q;try{q=rd.get_mol(x.get_smiles().replace(/[\/\\]/g,''));return q?.get_smiles()}finally{q?.delete()}},ringEZ=()=>typeof doublesInRings==='function'&&doublesInRings(JSON.parse(m.get_json()).molecules[0])&&!!plain(m)&&plain(m)===plain(c);
  if(!c||c.get_smiles()!==m.get_smiles()&&!ringEZ())fail('配位結合を含む MOL を書き出せませんでした。');return v3}
 finally{m?.delete();c?.delete()}
}
// A group at no fixed place of a ring (Md in the structure carried here): the coordinates of a block as points
const blockPoints=(block,n)=>block.split('\n').slice(4,4+n).map(s=>[+s.slice(0,10),+s.slice(10,20)]);
const hasOpen=info=>info.atoms.some(a=>a.z===101||a.z===102);
// written the way V3000 molfiles do: the bond runs from an any-atom to the group and lists the atoms it may stand on, and the
// bond that ties it to the ring here is left out
// (the open shell the toolkit counts at a calcium bonded to a ring is no radical)
function openMOL(info,block,v3){
 if(!hasOpen(info))return v3;
 const pts=blockPoints(block,info.atoms.length),md=i=>[101,102].includes(info.atoms[i-1]?.z),num=new Map(),out=[];let inBonds=false,n=0,ties=0;
 for(const s of v3.split('\n')){
  if(/^M  V30 END BOND/.test(s))inBonds=false;
  const m=inBonds&&/^M  V30 (\d+) (\d+) (\d+) (\d+)(.*)$/.exec(s);
  if(!m){out.push(/^M  V30 \d+ (Md|No) /.test(s)?s.replace(/ VAL=-?\d+/,'').replace(/ (Md|No) /,' * '):/^M  V30 \d+ Ca /.test(s)?s.replace(/ RAD=\d/,''):s);if(/^M  V30 BEGIN BOND/.test(s))inBonds=true;continue}
  const [k,o,a,b]=m.slice(1,5).map(Number);
  if(o===9&&(md(a)||md(b))){ties++;continue}
  num.set(k,++n);let t='M  V30 '+n+' '+o+' '+a+' '+b+m[5];
  if(md(a)||md(b)){const c=(md(a)?a:b)-1,at=openAtoms(info,pts,c);t+=' ENDPTS=('+at.length+' '+at.map(i=>i+1).join(' ')+') ATTACH='+(info.atoms[c].z===102?'ALL':'ANY')}
  out.push(t)}
 return out.join('\n').replace(/^(M  V30 COUNTS \d+ )(\d+)/m,(_,a,b)=>a+(b-ties)).replace(/\b([XC]BONDS)=\((\d+)((?: \d+)+)\)/g,(_,w,c,l)=>w+'=('+c+l.replace(/\d+/g,k=>num.get(+k))+')')}
// and in SMILES as a part of its own, "*R", with the atoms it may stand on in a note (m: the CXSMILES of a variable attachment)
// (the middle of a double bond or ring: a coordinate bond from each of its atoms, as such complexes are written in SMILES)
function openSMILES(rd,info,block,tail){
 if(info.atoms.some(a=>a.z===102)){if(info.atoms.some(a=>a.z===101))fail('結合位置を書き出せませんでした。');
  const n=info.atoms.length,l=block.split('\n'),pts=blockPoints(block,n),nb=+l[3].slice(3,6),mid=i=>info.atoms[i].z===102,to=new Map(),bonds=[],p=v=>String(v).padStart(3);let k=0;info.atoms.forEach((_,i)=>{if(!mid(i))to.set(i,++k)});
  for(const s of l.slice(4+n,4+n+nb)){const [a,b]=[+s.slice(0,3)-1,+s.slice(3,6)-1];if(!mid(a)&&!mid(b)){bonds.push(p(to.get(a))+p(to.get(b))+s.slice(6));continue}
   if(+s.slice(6,9)===9)continue;const c=mid(a)?a:b,m=mid(a)?b:a;for(const x of openAtoms(info,pts,c))bonds.push(p(to.get(x))+p(to.get(m))+p(9)+p(0))}
  // (charges and the like name atoms by number; the count of bonds noted at the metal no longer holds)
  const rest=l.slice(4+n+nb).map(s=>/^M  (CHG|RAD|ISO)/.test(s)?s.slice(0,9)+Array.from({length:+s.slice(6,9)},(_,q)=>' '+p(to.get(+s.slice(10+8*q,13+8*q)-1))+s.slice(13+8*q,17+8*q)).join(''):s);
  let m;try{m=rd.get_mol([...l.slice(0,3),p(k)+p(bonds.length)+l[3].slice(6),...l.slice(4,4+n).map((s,i)=>TRACE_METAL.test(s.slice(31,34).trim())?s.slice(0,48)+'  0'+s.slice(51):s).filter((_,i)=>!mid(i)),...bonds,...rest].join('\n'));if(!m||!m.is_valid())fail('結合位置を書き出せませんでした。');return m.get_smiles()+tail}finally{m?.delete()}}
 const n=info.atoms.length,l=block.split('\n'),pts=blockPoints(block,n),gen=new Map(),nb=+l[3].slice(3,6);
 for(let i=0;i<n;i++){const row=l[4+i].padEnd(69),k=+row.slice(60,63);if(k)gen.set(i,k);l[4+i]=row.slice(0,60)+String(i+1).padStart(3)+row.slice(63)}
 const keep=l.slice(4+n,4+n+nb).filter(s=>!(+s.slice(6,9)===9&&[s.slice(0,3),s.slice(3,6)].some(x=>info.atoms[x-1].z===101)));
 l.splice(4+n,nb,...keep);l[3]=l[3].slice(0,3)+String(keep.length).padStart(3)+l[3].slice(6);
 let m,c,d;try{m=rd.get_mol(l.join('\n').replace(/^(.{31})Md/gm,'$1Lr'));if(!m||!m.is_valid())fail('結合位置を書き出せませんでした。');
  const order=new Map(),mapped=m.get_smiles();let k=0;
  const full=mapped.replace(/\[([^\]:]+):(\d+)\]/g,(_,x,i)=>{i-=1;order.set(i,k++);return /^Lr/.test(x)?'*':gen.has(i)?'[*:'+gen.get(i)+']':'['+x+']'}),short=full.replace(/\[(Cl|Br|[BCNOPSFIcosp]|n(?!H))(?:H\d?)?\]/g,'$1');
  c=rd.get_mol(full);d=rd.get_mol(short);if(k!==n||!c)fail('結合位置を書き出せませんでした。');
  const smi=d&&c.get_smiles()===d.get_smiles()?short:full;
  return smi+tail+' |m:'+info.atoms.flatMap((a,i)=>a.z===101?[order.get(i)+':'+openAtoms(info,pts,i).map(j=>order.get(j)).sort((x,y)=>x-y).join('.')]:[]).join(',')+'|'}
 finally{m?.delete();c?.delete();d?.delete()}}
function outputs(rd,block,mol,core,count,style={}){
 // generic groups (R, PG) as read for this candidate: a later reading replaces the shared map
 const generic=style.generic||GENERIC;
 const info=JSON.parse(mol.get_json()).molecules[0];
 const methyl=info.atoms.some(a=>(a.z??6)===6&&a.impHs===3);
 const sites=junctions(info,block);
 const draw=style.bridge&&sites.length?showJunctions(rd,block,core,info,sites,style.hdir):{block,added:0};
 const shown=labelGroups(style);
 const cdxml=saltXML(toXML(draw.block,info,style.me,shown,style.plain||[],style.bold||[],style.persp||[],style.me==='drawn'&&!draw.added?style.labs||{}:null,!draw.added?style.dbl||{}:{},!draw.added?style.wavy||[]:[],!draw.added?style.behind||[]:[],generic,style.bracket,style.overall,style.raised,style.labs,style.arcs||[]),count,style.overall||(typeof count==='string'?style.ionAt:null)),closed=dativeMOL(rd,saltMOL(genericMOL(sruMOL(supMOL(draw.block,shown),style.bracket),generic),count));
 let smiles=core;
 if(count){
  let a,b;
  try{
    a=rd.get_mol(closed,JSON.stringify({removeHs:true}));b=rd.get_mol(core.replace(/\[\*:\d+\]/g,'*')+(typeof count==='string'?'.'+count:'.Cl'.repeat(count)));
    if(!a||!b||a.get_smiles()!==b.get_smiles())fail(typeof count==='string'?'対イオンを含む構造の一致を確認できません。':'塩酸を含む構造の一致を確認できません。');
    smiles=a.get_smiles();
  }finally{a?.delete();b?.delete()}
 }
 const open=hasOpen(info),molExport=open?openMOL(info,draw.block,closed):closed;
 if(open)smiles=openSMILES(rd,info,block,count?typeof count==='string'?'.'+count:'.Cl'.repeat(count):'');
 // a repeat bracket: the atom in brackets and its label, as a CXSMILES note
 // (its index in the atom order of the SMILES written, which RDKit may have reordered)
 // (brackets drawn without a label have no such note)
 if(style.bracket&&!open){const list=bracketList(style.bracket).filter(b=>b.label);let q,t,to;
  try{q=rd.get_mol(block);t=rd.get_mol(smiles);let m=q&&t?JSON.parse(t.get_substruct_match(q)||'{}'):{},at=k=>k;
   // (an H written out in the drawing is no atom of the SMILES: the rest keep their order without it)
   if(!m.atoms&&t){const l=block.split('\n'),H=Array.from({length:+l[3].slice(0,3)},(_,i)=>l[4+i].slice(31,34).trim()==='H');q?.delete();q=rd.get_mol(block,JSON.stringify({removeHs:true}));
     if(q&&q.get_num_atoms()===H.filter(h=>!h).length){m=JSON.parse(t.get_substruct_match(q)||'{}');at=k=>H[k]?-1:k-H.slice(0,k).filter(Boolean).length}}
   to=list.map(b=>bracketAtoms(b).filter(k=>at(k)>=0).map(k=>m.atoms?.[at(k)]).sort((x,y)=>x-y));if(to.some(l=>l.some(k=>k===undefined)))fail('括弧の位置を確認できません。')}
  finally{q?.delete();t?.delete()}
  if(list.length)smiles+=' |'+list.map((b,i)=>'Sg:n:'+to[i].join(',')+':'+b.label+':ht').join(',')+'|'}
 // (M, any metal, is carried through as Lr)
 smiles=smiles.replace(/\[(?:Lr|Rf|Db|Es)([+-]?\d*)\]/g,'[*$1]').replace(/\[Ts\]/g,'[H]');
 // (a carbon beside the stand-in atom is written [C], as beside a metal: written again with deuterium itself)
 if(smiles.includes('[Mc]')){smiles=lightD(smiles);if(!smiles.includes(' ')){let m;try{m=rd.get_mol(smiles);if(m?.is_valid())smiles=m.get_smiles()}catch{}finally{m?.delete()}}}
 const molOut=molExport.replace(/^(M  V30 \d+ )(?:Lr|Rf|Db|Es) /gm,'$1* ').replace(/^(.{31})(?:Lr|Rf|Db|Es)/gm,'$1* ').replace(/^(M  V30 \d+ )Ts /gm,'$1H ').replace(/^(.{31})Ts/gm,'$1H ').replace(/^(M  V30 \d+ )Mc (.*)$/gm,'$1H $2 MASS=2').replace(/^(.{31})Mc/gm,'$1D ');
 const svg=acsPreview(cdxml);
 return {cdxml,svg,smiles,molExport:molOut,core,hcl:count,style,hasMe:methyl,bridges:sites.length,added:draw.added,abbrs:(style.groups||[]).length};
}
// Suppress thin worksheet borders only during alignment. Retain the complete image for recognition.
function cleanAlignment(img,salt){
 const w=img.naturalWidth,h=img.naturalHeight,scale=Math.min(1,1800/Math.max(w,h));
 const c=document.createElement('canvas');c.width=Math.round(w*scale);c.height=Math.round(h*scale);
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
 const W=c.width,H=c.height,im=ctx.getImageData(0,0,W,H),d=im.data;
 const cols=new Int32Array(W),rows=new Int32Array(H);
 for(let j=0;j<W*H;j++){
  const p=j*4;if(d[p]+d[p+1]+d[p+2]<675){cols[j%W]++;rows[Math.floor(j/W)]++}
 }
 let border=false;
 for(let x=0;x<W;x++)if(cols[x]>.84*H&&(x<.18*W||x>.82*W))border=true;
 for(let y=0;y<H;y++)if(rows[y]>.84*W&&(y<.18*H||y>.82*H))border=true;
 if(!salt&&!border)return img;
 let byCol=Array.from({length:W},()=>[]);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const k=(y*W+x)*4;
  if(cols[x]>.84*H||rows[y]>.84*W||d[k]+d[k+1]+d[k+2]>608)d.fill(255,k,k+3);
  else byCol[x].push(y);
 }
 if(salt){
   // Find a compact, isolated middle dot followed by a short word on the right.
   const comps=[],seen=new Uint8Array(W*H);
   for(let x=Math.ceil(W*.5);x<W;x++)for(let y of byCol[x]){
     if(seen[y*W+x])continue;
     let l=x,r=x,t=y,b=y;
     const q=[y*W+x];seen[q[0]]=1;
     for(let i=0;i<q.length;i++){
       const u=q[i]%W,v=Math.floor(q[i]/W);
       l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
       for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
         const j=q[i]+dy*W+dx;if(u+dx<0||u+dx>=W||j<0||j>=seen.length||seen[j])continue;
         if(d[j*4]+d[j*4+1]+d[j*4+2]<=608){seen[j]=1;q.push(j)}
       }
     }
     comps.push({l,r,t,b,w:r-l+1,h:b-t+1,len:q.length});
   }
   for(const dot of comps){
    if(dot.h>H*.05||dot.w>W*.026||dot.l<W*.57||dot.len<2||dot.w>dot.h*2||dot.h>dot.w*2)continue;
    const cy=(dot.t+dot.b)/2;
    const word=comps.filter(a=>a.l>dot.r&&a.l-dot.r<W*.21&&a.t<=cy&&a.b>=cy&&a.h>dot.h*2&&a.h<.24*H&&a.w<.15*W);
    if(word.length<2||word.length>7||Math.min(...word.map(a=>a.l))-dot.r>W*.08)continue;
    const x0=dot.l,y0=Math.min(dot.t,...word.map(a=>a.t))-1,x1=Math.max(...word.map(a=>a.r)),y1=Math.max(dot.b,...word.map(a=>a.b))+1;
    for(let v=Math.max(y0,0);v<=Math.min(y1,H-1);v++)d.fill(255,4*(v*W+x0),4*(v*W+x1+1));
    break;
   }
 }
 ctx.putImageData(im,0,0);c.naturalWidth=W;c.naturalHeight=H;
 return c;
}

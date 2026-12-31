'use strict';
// A structure corrected by hand in the overlay. The model is {atoms:[{s,c,gen,k}],bonds:[{a,b,o,st,w,k}],groups} with
// one image point per atom; x marks a double bond drawn crossed (its geometry is open); k is the index in the candidate's block (-1 for an added atom or bond) and t marks what
// was changed, so that drawing details kept by index (labels as written, double-bond sides) follow the edit.
const EDIT_ELEMENTS=['C','H','N','O','S','P','F','Cl','Br','I','Si','B'];
const EDIT_SYMBOLS={1:'H',5:'B',6:'C',7:'N',8:'O',9:'F',14:'Si',15:'P',16:'S',17:'Cl',34:'Se',35:'Br',53:'I',115:'Mc'};
function editModel(r){
 const g=parseBlock(r.block),n=g.points.length,st=r.style||{},generic=st.generic||GENERIC,chg=new Map(),rad=new Set(),iso=new Map();
 for(const s of g.l)if(s.startsWith('M  CHG')){const f=s.slice(9).trim().split(/\s+/).map(Number);for(let k=0;k+1<f.length;k+=2)chg.set(f[k]-1,f[k+1])}
 for(const s of g.l)if(s.startsWith('M  RAD')){const f=s.slice(9).trim().split(/\s+/).map(Number);for(let k=0;k+1<f.length;k+=2)if(f[k+1]===2)rad.add(f[k]-1)}
 for(const s of g.l)if(s.startsWith('M  ISO')){const f=s.slice(9).trim().split(/\s+/).map(Number);for(let k=0;k+1<f.length;k+=2)iso.set(f[k]-1,f[k+1])}
 const atoms=g.types.map((s,k)=>({s,c:chg.get(k)||0,gen:s==='R'?generic.get(+g.l[4+k].slice(34).trim().split(/\s+/)[9])||'R':null,k,...(rad.has(k)?{r:1}:{}),...(iso.has(k)?{iso:iso.get(k)}:{})}));
 const wavy=(a,b)=>(st.wavy||[]).some(([p,q])=>p===a&&q===b||p===b&&q===a);
 const bonds=g.bonds.map(([a,b],k)=>{const d=+g.l[4+n+k].slice(9,12),o=g.order[k];return {a,b,o,st:d===1||d===6?d:0,w:o===1&&wavy(a,b),k,...(o===2&&(d===3||wavy(a,b))?{x:true}:{})}});
 const shown=labelGroups(st),groups=(st.groups||[]).map(x=>{const G={g:x,atoms:x.atoms.map(i=>atoms[i]),shown:shown.includes(x)};G.atoms.forEach(a=>a.grp=G);return G});
 // (an atom whose wedges only carry the configuration and are drawn as plain lines, as in the picture)
 for(const k of st.plain||[])if(atoms[k])atoms[k].pl=1;
 return {atoms,bonds,groups,folds:editLabels(r,atoms,bonds)};
}
// The labels as the result shows them: each atom gets its text (txt), and an abbreviation is one label (a fold: its first atom, and the atoms that
// are written inside it and have no place of their own in the drawing)
function editLabels(r,atoms,bonds){
 const folds=[],next=atoms.map(()=>[]),seen=new Set();for(const b of bonds){next[b.a].push(b.b);next[b.b].push(b.a)}
 let doc;try{doc=new DOMParser().parseFromString(r.cdxml,'text/xml')}catch{return folds}
 if(r.joint||!doc||doc.querySelector('parsererror'))return folds;
 for(const n of doc.querySelectorAll('page > fragment > n')){const i=+n.id-10,t=n.querySelector(':scope > t');if(!atoms[i])continue;seen.add(i);
  if(t?.textContent)atoms[i].txt={s:t.textContent,way:n.getAttribute('LabelDisplay')||'',right:t.getAttribute('Justification')==='Right'}}
 // (the side of the second line)
 const side=new Map([...doc.querySelectorAll('page > fragment > b')].map(b=>[(+b.getAttribute('B')-10)+' '+(+b.getAttribute('E')-10),b.getAttribute('DoublePosition')||'']));
 for(const b of bonds){const f=side.get(b.a+' '+b.b),g=side.get(b.b+' '+b.a);b.dp=/^Left/.test(f)||/^Right/.test(g)?-1:/^Right/.test(f)||/^Left/.test(g)?1:0}
 for(const i of seen){const q=[i];for(const k of q)for(const j of next[k])if(!seen.has(j)&&!q.includes(j))q.push(j);
  if(q.length>1&&atoms[i].txt&&!q.slice(1).some(k=>next[k].some(j=>!q.includes(j))))folds.push({head:atoms[i],atoms:q.map(k=>atoms[k])})}
 return folds;
}
const foldOf=(m,a)=>m.folds.find(f=>f.atoms.includes(a));
// The atoms that are not drawn: those inside a label that is not opened
const foldedAtoms=m=>new Set(m.folds.filter(f=>!f.open).flatMap(f=>f.atoms.filter(a=>a!==f.head)));
const drawnPlain=(m,b)=>!!b.st&&!!m.atoms[b.a].pl&&!m.atoms[b.a].sw&&!m.atoms[b.a].t;
// what decides the structure (not the layout)
const editKey=m=>JSON.stringify([m.atoms.map(a=>[a.s,a.c,a.gen,a.r?1:0,a.pl&&!a.sw&&!a.t?1:0]),m.bonds.map(b=>[b.a,b.b,b.o,b.st,b.w,b.x?1:0])]);
// A changed atom is no longer part of an abbreviation; a group joined to it is written out again as well.
function editTouch(m,i,element=false){
 const a=m.atoms[i],drop=G=>{if(!G)return;G.atoms.forEach(x=>delete x.grp);m.groups.splice(m.groups.indexOf(G),1)};
 a.t=true;drop(a.grp);delete a.txt;
 {const f=foldOf(m,a);if(f){m.folds.splice(m.folds.indexOf(f),1);delete f.head.txt}}
 // (another element or label: the dot of a radical and the mass number go with the old one)
 if(element){delete a.r;delete a.iso}
 if(element)for(const b of m.bonds)if(b.a===i||b.b===i){const G=m.atoms[b.a===i?b.b:b.a].grp;if(G)drop(G)}
}
// A label typed for an atom: an element, a generic group (R1, X) or an abbreviation the app can expand (OMe, Ph).
function editLabel(text){
 const t=text.trim();if(!t)return null;
 const sym=EDIT_ELEMENTS.concat('Se').find(s=>s.toLowerCase()===t.toLowerCase());if(sym&&(sym===t||!genericText(t)))return {el:sym};
 const gen=genericText(t);if(gen)return {gen};
 const keys=Object.keys(EXPANSIONS).filter(k=>k.toLowerCase()===t.toLowerCase()),key=EXPANSIONS[t]?t:keys.length===1?keys[0]:null;
 if(!key)return null;
 const name=REVERSED[key]||key;
 return {name,rev:Object.keys(REVERSED).find(k=>REVERSED[k]===name)||name,frag:EXPANSIONS[key]};
}
// The abbreviation's atoms are added at atom i (which becomes its first atom), turned onto the bond from its neighbour.
function editGroup(rd,m,p,i,{name,rev,frag}){
 const nb=m.bonds.filter(b=>b.a===i||b.b===i);
 if(nb.length!==1)fail('略号は結合が1本の原子に設定してください。');
 let t;
 try{
   t=rd.get_mol('*'+frag);if(!t||!t.is_valid())fail('この略号には対応していません。');
   const info=JSON.parse(t.get_json()).molecules[0],T=parseBlock(t.get_molblock()).points,at=nb[0].a===i?nb[0].b:nb[0].a;
   const set=(a,x)=>{a.s=EDIT_SYMBOLS[x.z??6];a.c=x.chg||0;a.gen=null;delete a.r;delete a.iso};
   if(!EDIT_SYMBOLS[info.atoms[1].z??6])fail('この略号には対応していません。');
   editTouch(m,i);set(m.atoms[i],info.atoms[1]);
   if(info.atoms.length===2)return;
   const A=p[at],P=p[i],u=typical({points:p,bonds:m.bonds.map(b=>[b.a,b.b])})/typical({points:T,bonds:info.bonds.map(b=>b.atoms)});
   const turn=Math.atan2(P[1]-A[1],P[0]-A[0])-Math.atan2(T[1][1]-T[0][1],T[1][0]-T[0][0]),cs=Math.cos(turn),sn=Math.sin(turn);
   const place=mirror=>T.slice(2).map(q=>{let x=q[0]-T[1][0],y=q[1]-T[1][1];
     if(mirror){const dx=T[1][0]-T[0][0],dy=T[1][1]-T[0][1],d=(x*dx+y*dy)/(dx*dx+dy*dy);x=2*d*dx-x;y=2*d*dy-y}
     return [P[0]+u*(x*cs-y*sn),P[1]+u*(x*sn+y*cs)]});
   const clear=q=>Math.min(...q.flatMap(v=>p.filter((_,k)=>k!==i).map(w=>length2d(v,w))));
   const a=place(false),b=place(true),pts=clear(b)>clear(a)+.01?b:a,n=m.atoms.length;
   const G={g:{label:name,rev},atoms:[m.atoms[i]],shown:true};m.atoms[i].grp=G;
   info.atoms.slice(2).forEach((x,k)=>{const o={k:-1,grp:G};set(o,x);m.atoms.push(o);G.atoms.push(o);p.push(pts[k])});
   for(const {atoms:[x,y],bo} of info.bonds)if(x&&y)m.bonds.push({a:x===1?i:n+x-2,b:y===1?i:n+y-2,o:bo??1,st:0,w:false,k:-1});
   m.groups.push(G);
   {const left=(p[i][0]-p[at][0])<-.2*length2d(p[i],p[at])&&rev!==name;m.atoms[i].txt={s:left?rev:name,way:'',right:left};m.folds.push({head:m.atoms[i],atoms:G.atoms})}
 }finally{t?.delete()}
}
// Atoms with the dot of a radical that still have a place for it
function editRadicals(m){
 const full={C:4,Si:4,Ge:4,Sn:4,N:3,O:2,P:3,B:3},sum=m.atoms.map(()=>0);for(const b of m.bonds){sum[b.a]+=b.o;sum[b.b]+=b.o}
 return m.atoms.map((a,i)=>a.r&&!a.gen&&sum[i]<(full[a.s]||0)?i:-1).filter(i=>i>=0);
}
// V2000 block in the units of the app (bond length 1.5), with wedges as set, charges and the numbers of the R atoms
function editBlock(m,p){
 const unit=typical({points:p,bonds:m.bonds.map(b=>[b.a,b.b])}),s=1.5/unit,f=x=>x.toFixed(4).padStart(10),f3=v=>String(v).padStart(3),generic=new Map();
 const atoms=m.atoms.map((a,i)=>{const map=a.gen?generic.size+1:0;if(map)generic.set(map,a.gen);
   return f((p[i][0]-96)*s)+f(-(p[i][1]-96)*s)+'    0.0000 '+(a.gen?'R':a.s).padEnd(3)+' 0'+'  0'.repeat(8)+f3(map)+'  0  0'});
 const bonds=m.bonds.map(b=>f3(b.a+1)+f3(b.b+1)+f3(b.o)+f3(b.o===1?b.st:b.o===2&&b.x?3:0)),charged=m.atoms.map((a,i)=>[i+1,a.c]).filter(x=>x[1]),chg=[];
 for(let k=0;k<charged.length;k+=8){const part=charged.slice(k,k+8);chg.push('M  CHG'+f3(part.length)+part.map(([i,c])=>' '+f3(i)+' '+f3(c)).join(''))}
 // (an atom that a new bond has filled is no radical any more)
 for(const i of editRadicals(m))chg.push('M  RAD  1 '+f3(i+1)+'   2');
 m.atoms.forEach((a,i)=>{if(a.iso&&!a.gen)chg.push('M  ISO  1 '+f3(i+1)+' '+f3(a.iso))});
 return {block:['','  Snap2CDXML','',f3(atoms.length)+f3(bonds.length)+'  0  0  0  0  0  0  0  0999 V2000',...atoms,...bonds,...chg,'M  END',''].join('\n'),generic};
}
// The first atom with more bonds than its element takes (to point at it; RDKit decides whether the structure is valid)
function editFault(m){
 const sum=m.atoms.map(()=>0);for(const b of m.bonds){sum[b.a]+=b.o;sum[b.b]+=b.o}
 const base={H:1,F:1,Cl:1,Br:1,I:1,O:2,S:6,N:3,P:5,B:3,C:4,Si:4},up={N:1,O:1,S:1,P:1,F:1,Cl:1,Br:1,I:1,B:-1};
 const max=a=>base[a.s]+(a.s in up?up[a.s]*a.c:-Math.abs(a.c));
 return m.atoms.findIndex((a,i)=>!a.gen&&a.s in base&&sum[i]>max(a));
}
// The candidate for the corrected structure: checked by RDKit, then written like any other candidate (same CDXML
// writer, preview and MOL export). Throws with a message for the dialog when the structure cannot be used.
function editedRow(old,m,p){
 const rd=old.rd,n=m.atoms.length,adj=m.atoms.map(()=>[]),st=old.style||{};
 if(n<2||!m.bonds.length)fail('結合でつながった2個以上の原子が必要です。');
 for(const b of m.bonds){adj[b.a].push(b.b);adj[b.b].push(b.a)}
 const seen=new Set([0]),q=[0];for(const i of q)for(const j of adj[i])if(!seen.has(j)){seen.add(j);q.push(j)}
 // (the smaller part is shown)
 if(seen.size<n){const e=Error('つながっていない部分があります。結合でつなぐか、不要な原子を削除してください。');e.atom=2*seen.size<n?0:m.atoms.findIndex((_,i)=>!seen.has(i));throw e}
 const {block,generic}=editBlock(m,p);
 let mol,alt,chk;
 try{
   try{mol=rd.get_mol(block)}catch{}
   if(!mol||!mol.is_valid()){const i=editFault(m),e=Error(i<0?'原子価か電荷が合わないため反映できません。':'原子価が合いません。選択した原子の結合か電荷を直してください。');e.atom=i;throw e}
   const core=heavySmiles(rd,mol);
   // Two wedges set at one atom must give the same configuration each by itself: programs read a contradiction differently.
   const from=new Map();m.bonds.forEach((b,i)=>{const a=m.atoms[b.a];if(b.o===1&&b.st&&(a.sw||a.t||a.k<0))from.set(b.a,(from.get(b.a)||[]).concat(i))});
   for(const [a,list] of from){if(list.length<2)continue;
     const alone=list.map(keep=>{let x;try{x=rd.get_mol(editBlock({...m,bonds:m.bonds.map((b,i)=>list.includes(i)&&i!==keep?{...b,st:0}:b)},p).block);return x?heavySmiles(rd,x):''}catch{return ''}finally{x?.delete()}});
     if(new Set(alone).size>1){const e=Error('くさびの向きが互いに合いません。選択した原子のくさびを直してください。');e.atom=a;throw e}}
   if(mol.get_num_atoms()!==n)fail('構造を確認できませんでした。');
   // details of the drawing kept by atom or bond index follow the atoms and bonds that were not changed
   const ix=new Map();m.atoms.forEach((a,i)=>{if(a.k>=0)ix.set(a.k,i)});
   const same=k=>ix.has(k)&&!m.atoms[ix.get(k)].t,bond=(a,b)=>m.bonds.some(x=>x.k>=0&&!x.t&&(x.a===a&&x.b===b||x.a===b&&x.b===a));
   const pairs=l=>(l||[]).filter(([a,b])=>ix.has(a)&&ix.has(b)&&bond(ix.get(a),ix.get(b))).map(([a,b,...x])=>[ix.get(a),ix.get(b),...x]);
   const byAtom=o=>o&&Object.fromEntries(Object.entries(o).filter(([k])=>same(+k)).map(([k,v])=>[ix.get(+k),v]));
   const dbl={};m.bonds.forEach((b,i)=>{if(b.k>=0&&!b.t&&(b.o===2||/^(Ring|Dash|Arrow|ArrowBack)$/.test(st.dbl?.[b.k]))&&st.dbl?.[b.k])dbl[i]=st.dbl[b.k];if(b.k>=0&&!b.t&&b.o===2&&st.dbl?.['D'+b.k])dbl['D'+i]='Both'});
   const index=new Map(m.atoms.map((a,i)=>[a,i])),kept=m.groups.map(G=>{const atoms=G.atoms.map(a=>index.get(a));
     return {...G.g,attach:adj[atoms[0]].find(j=>!atoms.includes(j)),first:atoms[0],atoms}});
   const used=new Set(kept.flatMap(k=>k.atoms)),groups=kept.concat(findGroups(rd,mol).filter(k=>!k.atoms.some(a=>used.has(a))));
   const added=m.groups.some(G=>G.shown&&(G.atoms[0].k<0||G.atoms[0].t));
   const pose={plain:(st.plain||[]).filter(k=>same(k)&&!m.atoms[ix.get(k)].sw).map(k=>ix.get(k)),bold:pairs(st.bold),persp:pairs(st.persp),
     wavy:m.bonds.filter(b=>b.w&&b.o===1&&!b.st||b.x&&b.o===2).map(b=>[b.a,b.b]),perspWarn:!!st.perspWarn};
   // a repeat bracket stays on its atom when that atom and its two bonds are unchanged; the expanded structure was made
   // before the edit, so the option to expand is not offered
   // (one around several atoms stays when none of them was changed and two bonds still leave it)
   const stay=b=>{const as=bracketAtoms(b);if(!as.every(same))return null;const atoms=as.map(k=>ix.get(k)),o={...b,atoms,atom:atoms[0],expanded:null,also:[],...(b.frame?{frame:b.frame.map(t=>({...t,inner:ix.get(t.inner),...(t.outer===undefined?{}:{outer:ix.get(t.outer)})}))}:{}),...(b.ties?{ties:b.ties.map(t=>({...t,inner:ix.get(t.inner),outer:ix.get(t.outer)}))}:{})};
     return bracketTies(o,m.bonds.map(x=>[x.a,x.b])).length===(b.frame?b.n:2)?o:null};
   const bks=bracketList(st.bracket).map(stay).filter(Boolean),bracket=bks.length?{...bks[0],also:bks.slice(1)}:null;
   // (the charge written once for the whole ion stays when the charges are as before)
   const charges=x=>(x.match(/[+-]\d*\]/g)||[]).sort().join(),overall=st.overall&&charges(core)===charges(old.core)?{...st.overall,at:null}:null;
   const style={...st,...pose,bracket,overall,ionAt:null,behind:pairs(st.behind),arcs:(st.arcs||[]).filter(([a,b])=>ix.has(a)&&ix.has(b)).map(([a,b,...x])=>[ix.get(a),ix.get(b),...x]),groups,generic,labs:byAtom(st.labs),hdir:byAtom(st.hdir),dbl,
     abbr:added&&st.abbr==='full'?'':st.abbr,auto:kept.map((_,i)=>i).filter(i=>m.groups[i].shown)};
   const out=outputs(rd,block,mol,core,old.hcl,style);
   // (the counterions written after the structure carry their own charges)
   if((out.cdxml.match(/ Charge="/g)||[]).length!==m.atoms.filter(a=>a.c).length+(typeof old.hcl==='string'?old.hcl.split('.').length:0))fail('この配置では電荷を CDXML に書き出せません。');
   // the regular layout for "標準の再描画"
   let original=block;
   try{alt=rd.get_mol(block);if(alt.set_new_coords(true)){const b=alt.get_molblock();chk=rd.get_mol(b);if(chk&&heavySmiles(rd,chk)===core&&chk.get_num_atoms()===n)original=b}}catch{}
   const poses=[];poses[2]={block,points:p.map(a=>a.slice()),angle:0,method:'manual',...pose};
   return {...out,block,rd,groups,methyls:findMethyls(rd,mol,groups),drawnH:[],target:old.target,original,base:block,degree:0,poses,mode:2,offset:0,
     note:old.note,edited:true,plainN:old.plainN&&/\[[Nn]\+/.test(core)?old.plainN:0,recognized:old.recognized||old};
 }finally{mol?.delete();alt?.delete();chk?.delete()}
}

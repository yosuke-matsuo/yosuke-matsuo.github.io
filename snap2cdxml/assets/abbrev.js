'use strict';
// Common abbreviations. The first SMARTS atom is the attachment atom outside the group;
// the second is the atom bonded to it. Degree constraints keep each group terminal.
const PH='[c;D3]1[cH1;D2][cH1;D2][cH1;D2][cH1;D2][cH1;D2]1';
const TOL='[c;D3]1[cH1;D2][cH1;D2][c;D3]([CH3;D1])[cH1;D2][cH1;D2]1';
const ME='[CH3;D1]',TBU='[CX4;D4]([CH3;D1])([CH3;D1])[CH3;D1]',IPR='[CH1;D3]([CH3;D1])[CH3;D1]';
const ABBREVIATIONS=[
 ['OTIPS','TIPSO','*-[OX2;D2]-[Si;D4]('+IPR+')('+IPR+')'+IPR],
 ['OTBS','TBSO','*-[OX2;D2]-[Si;D4]('+ME+')('+ME+')'+TBU],
 ['OCH2CO2CH3','H3CO2CH2CO','*-[OX2;D2]-[CH2;D2]-[CX3;D3](=[OX1;D1])-[OX2;D2]-'+ME],
 ['OTs','TsO','*-[OX2;D2]-[SX4;D4](=[OX1;D1])(=[OX1;D1])-'+TOL],
 ['OBz','BzO','*-[OX2;D2]-[CX3;D3](=[OX1;D1])-'+PH],
 ['OTf','TfO','*-[OX2;D2]-[SX4;D4](=[OX1;D1])(=[OX1;D1])-[CX4;D4]([F;D1])([F;D1])[F;D1]'],
 ['Boc','Boc','[#7]-[CX3;D3](=[OX1;D1])-[OX2;D2]-'+TBU],
 ['CO2t-Bu','t-BuO2C','[!#7]-[CX3;D3](=[OX1;D1])-[OX2;D2]-'+TBU],
 ['OBn','BnO','*-[OX2;D2]-[CH2;D2]-'+PH],
 ['OTMS','TMSO','*-[OX2;D2]-[Si;D4]('+ME+')('+ME+')'+ME],
 ['Mes*','Mes*','*-[c;D3]1[c;D3]('+TBU+')[cH1;D2][c;D3]('+TBU+')[cH1;D2][c;D3]1'+TBU],
 ['Mes','Mes','*-[c;D3]1[c;D3]([CH3;D1])[cH1;D2][c;D3]([CH3;D1])[cH1;D2][c;D3]1[CH3;D1]'],
 ['Dipp','Dipp','*-[c;D3]1[c;D3]('+IPR+')[cH1;D2][cH1;D2][cH1;D2][c;D3]1'+IPR],
 ['Ts','Ts','*-[SX4;D4](=[OX1;D1])(=[OX1;D1])-'+TOL],
 ['CO2Et','EtO2C','*-[CX3;D3](=[OX1;D1])-[OX2;D2]-[CH2;D2]-'+ME],
 ['SAc','AcS','*-[SX2;D2]-[CX3;D3](=[OX1;D1])-'+ME],
 ['OAng','AngO','*-[OX2;D2]-[CX3;D3](=[OX1;D1])/[CX3;D3](-[CH3;D1])=[CH1;D2]\\[CH3;D1]'],
 ['OTig','TigO','*-[OX2;D2]-[CX3;D3](=[OX1;D1])/[CX3;D3](-[CH3;D1])=[CH1;D2]/[CH3;D1]'],
 ['OAc','AcO','*-[OX2;D2]-[CX3;D3](=[OX1;D1])-'+ME],
 ['NHAc','AcHN','*-[NX3;H1;D2]-[CX3;D3](=[OX1;D1])-'+ME],
 ['CO2Me','MeO2C','*-[CX3;D3](=[OX1;D1])-[OX2;D2]-'+ME],
 ['OMs','MsO','*-[OX2;D2]-[SX4;D4](=[OX1;D1])(=[OX1;D1])-'+ME],
 ['Bn','Bn','*-[CH2;D2]-'+PH],
 ['Ph','Ph','*-'+PH],
 ['Ms','Ms','*-[SX4;D4](=[OX1;D1])(=[OX1;D1])-'+ME],
 ['TMS','TMS','*-[Si;D4]('+ME+')('+ME+')'+ME],
 ['t-Bu','t-Bu','*-'+TBU],
 // (deuterium is carried through as Mc, which no drawing uses, as M is as Lr)
 ['CD3','D3C','*-[CX4;D4]([#115])([#115])[#115]'],
 ['OCD3','D3CO','*-[OX2;D2]-[CX4;D4]([#115])([#115])[#115]'],
 ['CF3','F3C','*-[CX4;D4]([F;D1])([F;D1])[F;D1]'],
 ['SF5','F5S','*-[SX6;D6]([F;D1])([F;D1])([F;D1])([F;D1])[F;D1]'],
 ['iPr','iPr','*-'+IPR],
 ['OMe','MeO','*-[OX2;D2]-'+ME],
 ['SMe','MeS','*-[SX2;D2]-'+ME],
 ['Et','Et','*-[CH2;D2]-'+ME], // isocyanide, written NC as drawn (CN on the left)
 ['NC','CN','*-[N+;D2]#[C-;D1]'],
 ['CO','OC','*~[C-;D2]#[O+;D1]'], // carbon monoxide on a metal
 ['NO2','O2N','*-[N+;D3](=[OX1;D1])-[O-;D1]'],
 ['SnBu3','SnBu3','*-[Sn;D4]('+['','',''].map(()=>'[CH2;D2][CH2;D2][CH2;D2]'+ME).join(')(')+')'],
 ['SnMe3','SnMe3','*-[Sn;D4]('+ME+')('+ME+')'+ME],
 ['N3','N3','*-[N;D2]=[N+;D2]=[N-;D1]'],
 ['N2','N2','[#6]=[N+;D2]=[N-;D1]'],
];
// Groups from labels the recognizer read: the expansion fragment after the attachment atom, kept only
// where it is terminal (no bond from the group to other atoms). Single atoms (OH, NH2) need no label.
function seenPatterns(seen){
 const out=[],done=new Set(),fixed=new Map(ABBREVIATIONS.map(a=>[a[0],a]));
 for(const {name} of seen){
   const frag=EXPANSIONS[name];
   if(done.has(name)||!frag||name==='Me'||!/[A-Za-z].*[A-Za-z]/.test(frag.replace(/\[[^\]]*\]/g,'X').replace(/%\d\d|\d|[()=#+-]/g,'')))continue;
   done.add(name);
   const rev=Object.keys(REVERSED).find(k=>REVERSED[k]===name)||name;
   out.push(fixed.has(name)?fixed.get(name):[name,rev,'*-'+frag,true]);
 }
 return out;
}
const ezTags=mol=>{try{return JSON.parse(mol.get_stereo_tags()).CIP_bonds||[]}catch{return []}};
// Returns terminal groups as {label,rev,attach,first,atoms}; atoms[0] is the first atom.
// seen: labels read by the recognizer; their groups are marked seen when the count matches.
function findGroups(rd,mol,seen=[]){
 const n=mol.get_num_atoms(),claimed=new Set(),out=[];
 let nbr=null;const mass=new Set();
 try{const info=JSON.parse(mol.get_json()).molecules[0];nbr=info.atoms.map(()=>[]);info.atoms.forEach((a,i)=>{if(a.isotope)mass.add(i)});for(const b of info.bonds){nbr[b.atoms[0]].push(b.atoms[1]);nbr[b.atoms[1]].push(b.atoms[0])}}catch{}
 const terminal=(attach,atoms)=>{if(!nbr)return false;const set=new Set(atoms);
   return atoms.every((a,i)=>nbr[a].every(b=>set.has(b)||i===0&&b===attach))&&nbr[attach].filter(b=>set.has(b)).length===1};
 // labels read in the drawing are matched first, so a longer drawn label (BnHN) is not split (Bn + NH)
 for(const [label,rev,smarts,loose] of seenPatterns(seen).concat(ABBREVIATIONS)){
   let q;
   try{
     q=rd.get_qmol(smarts);
     const found=JSON.parse(mol.get_substruct_matches(q)||'[]');
     for(const m of Array.isArray(found)?found:[found]){
       const [attach,...atoms]=m.atoms||[];
       // (an atom with a mass number is written out: the label would hide it)
       if(attach===undefined||!atoms.length||claimed.has(attach)||atoms.some(a=>claimed.has(a)||mass.has(a)))continue;
       if(loose&&!terminal(attach,atoms))continue;
       // (the double bond of an angelate is Z, that of a tiglate E; one without a configuration is neither)
       if(/^O?(Ang|Tig)$/.test(label)&&!ezTags(mol).some(([a,b,c])=>atoms.includes(a)&&atoms.includes(b)&&c===(/Ang/.test(label)?'(Z)':'(E)')))continue;
       // At least two drawn atoms remain outside the label.
       if(n-atoms.length<2)continue;
       atoms.forEach(a=>claimed.add(a));
       out.push({label,rev,attach,first:atoms[0],atoms});
     }
   }catch{}finally{q?.delete()}
 }
 // A label read as often as its group occurs marks every such group as drawn with a label.
 const count=new Map();for(const {name} of seen)count.set(name,(count.get(name)||0)+1);
 for(const k of out){const c=count.get(k.label),m=out.filter(x=>x.label===k.label).length;if(c&&c>=m)k.seen=true}
 return out;
}
// Terminal methyl groups outside abbreviations; tried together as "Me" labels.
function findMethyls(rd,mol,groups){
 const used=new Set(groups.flatMap(k=>k.atoms)),out=[];let q;
 try{
   q=rd.get_qmol('*-[CH3;D1]');
   const found=JSON.parse(mol.get_substruct_matches(q)||'[]');
   for(const m of Array.isArray(found)?found:[found]){
     const [attach,first]=m.atoms||[];
     if(first!==undefined&&!used.has(first))out.push({label:'Me',rev:'Me',attach,first,atoms:[first],me:true});
   }
 }catch{}finally{q?.delete()}
 return out;
}
// A layout in which each chosen group is one labelled node at its first atom.
// Type "A" marks the node as a label for registration.
function collapseBlock(block,groups){
 const g=parseBlock(block),hidden=new Set(),first=new Map();
 for(const k of groups){k.atoms.slice(1).forEach(a=>hidden.add(a));first.set(k.first,('A'+Math.min(9,k.label.length)).padEnd(3))}
 const keep=g.points.map((_,i)=>i).filter(i=>!hidden.has(i)),index=new Map(keep.map((a,k)=>[a,k]));
 const n=g.points.length,lines=g.l.slice(0,3),f3=v=>String(v).padStart(3);
 const bonds=[];
 g.bonds.forEach(([a,b],i)=>{if(index.has(a)&&index.has(b))bonds.push(f3(index.get(a)+1)+f3(index.get(b)+1)+g.l[4+n+i].slice(6))});
 lines.push(f3(keep.length)+f3(bonds.length)+g.l[3].slice(6));
 for(const i of keep){const s=g.l[4+i];lines.push(first.has(i)?s.slice(0,31)+first.get(i)+s.slice(34):s)}
 return {block:lines.concat(bonds,['M  END']).join('\n'),keep};
}
// Place hidden group atoms by turning their clean geometry onto the posed attachment bond.
// Rest-of-molecule coordinates and wedges come from the posed collapsed block.
function expandBlock(seed,posed,keep,groups,inkAt=null){
 const g=parseBlock(seed),c=parseBlock(posed),n=g.points.length,pts=g.points.map(()=>null);
 keep.forEach((a,k)=>{pts[a]=c.points[k]});
 const unit=typical(c)/typical(g);
 for(const k of groups){
   const A=pts[k.attach],T=g.points,t0=T[k.attach],t1=T[k.first],p1=pts[k.first];
   const turn=Math.atan2(p1[1]-A[1],p1[0]-A[0])-Math.atan2(t1[1]-t0[1],t1[0]-t0[0]);
   const place=mirror=>k.atoms.map(a=>{
     let x=T[a][0]-t0[0],y=T[a][1]-t0[1];
     if(mirror){const u=t1[0]-t0[0],v=t1[1]-t0[1],l=u*u+v*v,d=(x*u+y*v)/l;x=2*d*u-x;y=2*d*v-y}
     const cs=Math.cos(turn),sn=Math.sin(turn);
     return [A[0]+unit*(x*cs-y*sn),A[1]+unit*(x*sn+y*cs)];
   });
   const clear=q=>Math.min(...q.flatMap(p=>pts.filter((r,i)=>r&&!k.atoms.includes(i)).map(r=>length2d(p,r))));
   const inner=g.bonds.filter(([u,v])=>k.atoms.includes(u)&&k.atoms.includes(v));
   const ink=q=>{if(!inkAt)return 0;let s=0;for(const [u,v] of inner){const A=q[k.atoms.indexOf(u)],B=q[k.atoms.indexOf(v)];for(let t=2;t<=5;t++){const f=t/7;s+=inkAt(A[0]+(B[0]-A[0])*f,A[1]+(B[1]-A[1])*f)}}return s};
   // Follow drawn strokes when the original shows the group; otherwise keep it clear of the rest.
   const a=place(false),b=place(true),ia=ink(a),ib=ink(b);
   const best=Math.abs(ia-ib)>.5?(ib>ia?b:a):clear(b)>clear(a)+.01?b:a;
   k.atoms.forEach((i,j)=>{pts[i]=best[j]});
 }
 const lines=g.l.slice(),f=x=>x.toFixed(4).padStart(10),index=new Map(keep.map((a,k)=>[a,k]));
 pts.forEach(([x,y],i)=>{lines[4+i]=f(x)+f(-y)+lines[4+i].slice(20)});
 // Wedge directions may have been swapped by a reflected layout of the collapsed graph.
 const posedBond=new Map(c.bonds.map(([a,b],i)=>[keep[a]+','+keep[b],c.l[4+c.points.length+i]]));
 g.bonds.forEach(([a,b],i)=>{const s=posedBond.get(a+','+b);if(s)lines[4+n+i]=g.l[4+n+i].slice(0,6)+s.slice(6)});
 return lines.join('\n');
}
// Candidate subsets of groups to test as drawn labels.
function groupSubsets(groups,methyls=[]){
 const k=groups.length,base=[[]],seen=groups.filter(x=>x.seen);
 // groups whose labels the recognizer read come first
 if(seen.length&&seen.length<k)base.push(seen);
 if(k&&k<=3)for(let m=1;m<1<<k;m++)base.push(groups.filter((_,i)=>m>>i&1));
 else if(k)base.push(groups,...groups.map(x=>[x]));
 const out=base.slice(1);
 if(methyls.length)for(const b of base)out.push(b.concat(methyls));
 return out;
}
// Superatom S-groups keep the full structure in MOL and show the label in viewers that support them.
function supMOL(block,groups){
 if(!groups.length)return block;
 const l=block.split('\n'),end=l.findIndex(s=>s.startsWith('M  END'));
 const g=parseBlock(block),p=(v,w)=>String(v).padStart(w),out=[];
 for(let s=0;s<groups.length;s+=8){
   const part=groups.slice(s,s+8);
   out.push('M  STY'+p(part.length,3)+part.map((_,j)=>' '+p(s+j+1,3)+' SUP').join(''));
 }
 groups.forEach((k,j)=>{
   const id=j+1,atoms=k.atoms.map(a=>a+1);
   for(let s=0;s<atoms.length;s+=15){const part=atoms.slice(s,s+15);out.push('M  SAL '+p(id,3)+p(part.length,3)+part.map(a=>' '+p(a,3)).join(''))}
   // (the P of PPh2 may be bonded to several atoms outside)
   const cross=g.bonds.flatMap(([a,b],i)=>k.atoms.includes(a)!==k.atoms.includes(b)?[i+1]:[]);
   out.push('M  SBL '+p(id,3)+p(cross.length,3)+cross.map(c=>' '+p(c,3)).join(''));
   out.push('M  SMT '+p(id,3)+' '+k.label);
 });
 l.splice(end<0?l.length:end,0,...out);
 return l.join('\n');
}
// A repeat bracket in a MOL file: an SRU Sgroup around the bracketed atom, with the label as its subscript
// (brackets without a label are written as generic ones, GEN)
function sruMOL(block,bracket){
 for(const bk of bracketList(bracket)){
  const l=block.split('\n'),end=l.findIndex(s=>s.startsWith('M  END')),g=parseBlock(block),p=(v,w)=>String(v).padStart(w),rows=(tag,id,v)=>{const o=[];for(let i=0;i<v.length;i+=15)o.push('M  '+tag+' '+p(id,3)+p(Math.min(15,v.length-i),3)+v.slice(i,i+15).map(x=>' '+p(x,3)).join(''));return o};
  const id=l.filter(s=>s.startsWith('M  STY')).reduce((n,s)=>n+ +s.slice(6,9),0)+1,cross=bracketTies(bk,g.bonds).map(t=>t[0]+1);
  if(cross.length!==2&&!bk.frame)continue;
  l.splice(end<0?l.length:end,0,'M  STY  1 '+p(id,3)+(bk.label&&!bk.frame?' SRU':' GEN'),...rows('SAL',id,bracketAtoms(bk).map(k=>k+1)),...rows('SBL',id,cross),...(bk.label&&!bk.frame?['M  SMT '+p(id,3)+' '+bk.label,'M  SCN  1 '+p(id,3)+' HT ']:[]));
  block=l.join('\n')}
 return block;
}
// Generic groups in a MOL file: an R atom with its text as an alias (A line); the map number is not written
function genericMOL(block,generic=GENERIC){
 const l=block.split('\n'),n=+l[3].slice(0,3),out=[];
 for(let i=0;i<n;i++){const row=l[4+i];if(row.slice(31,34).trim()!=='R')continue;const f=row.slice(34).trim().split(/\s+/),map=+f[9]||0;
   if(!generic.has(map))fail('可変基の表記を確認できませんでした。');
   f[9]='0';l[4+i]=row.slice(0,34)+f.map((v,k)=>v.padStart(k?3:2)).join('');out.push('A  '+String(i+1).padStart(3),plainDigits(generic.get(map).replace(/^\u25cf.*/,'Bead')).replace(/[\u24b6-\u24cf]/,c=>'('+String.fromCharCode(c.charCodeAt(0)-0x24b6+65)+')').replace('\u03b1','alpha').replace('\u03b2','beta'))}
 if(!out.length)return block;
 const end=l.findIndex(s=>s.startsWith('M  END'));l.splice(end<0?l.length:end,0,...out);return l.join('\n')}
// Groups to draw as labels for a style: '' follows the original, 'full' none, 'all' every group.
function labelGroups(style){
 // (a group holding the atom of a repeat bracket, or lying partly in one, stays drawn out: the bracket and its two crossing
 // bonds need those atoms; a group wholly inside is written as its label there)
 const at=style.bracket?.atom,ins=bracketList(style.bracket).map(b=>new Set(bracketAtoms(b))),cut=k=>ins.some(s=>{const n=(k.atoms||[]).filter(i=>s.has(i)).length;return n>0&&n<k.atoms.length}),
  all=(style.groups||[]).map(k=>at!==undefined&&(k.atoms?.includes(at)&&ins[0].size===1||cut(k))?null:k);
 const out=style.abbr==='full'?[]:style.abbr==='all'?all:all.filter((_,i)=>(style.auto||[]).includes(i));
 return out.filter(Boolean);
}

// Reversed spellings used on the left of a bond.
const REVERSED_LIST={F3B:'BF3',Cl3B:'BCl3',Br3B:'BBr3',AllylO:'OAllyl',MeO:'OMe',TolS:'STol',TolO:'OTol',BnS:'SBn',BzS:'SBz',iPrS:'SiPr',Me3N:'NMe3',H3CO2CH2CO:'OCH2CO2CH3',MeO2CH2CO:'OCH2CO2Me',MeO2CH2C:'CH2CO2Me',AngO:'OAng',TigO:'OTig',CH3CH2O:'OEt',H3CH2CO:'OEt',EtO:'OEt',PhO:'OPh',BnO:'OBn',AcO:'OAc',BzO:'OBz',PivO:'OPiv',TsO:'OTs',MsO:'OMs',TfO:'OTf',TMSO:'OTMS',
  NaO:'ONa',LiO:'OLi',KO:'OK',  TESO:'OTES',TBSO:'OTBS',TBDMSO:'OTBDMS',TIPSO:'OTIPS',TBDPSO:'OTBDPS',MOMO:'OMOM',PMBO:'OPMB',MPMO:'OMPM',PrO:'OPr',BrZn:'ZnBr',ClZn:'ZnCl',IZn:'ZnI',THPO:'OTHP',BocO:'OBoc',AcS:'SAc',
  MeS:'SMe',PhS:'SPh',HO:'OH',HS:'SH',H2N:'NH2',MeHN:'NHMe',Me2N:'NMe2',BocHN:'NHBoc',AcHN:'NHAc',TsHN:'NHTs',CbzHN:'NHCbz',
  NC:'CN',HOO:'OOH',D3C:'CD3',D3CO:'OCD3',CD3O:'OCD3',DO:'OD',F3C:'CF3',F5S:'SF5',HO2C:'CO2H',HOOC:'CO2H',MeO2C:'CO2Me',MeOOC:'CO2Me',EtO2C:'CO2Et',EtOOC:'CO2Et',tBuO2C:'CO2tBu','t-BuO2C':'CO2tBu','CO2t-Bu':'CO2tBu',BnO2C:'CO2Bn',BnOOC:'CO2Bn',tBuOOC:'CO2tBu',
  OHC:'CHO',OHCO:'OCHO',F3CO:'OCF3',MeO2S:'SO2Me',FmocHN:'NHFmoc',O2N:'NO2',ON:'NO',PhthN:'NPhth',TrS:'STr',DMTrO:'ODMTr',DMTO:'ODMTr',MMTrO:'OMMTr',TrO:'OTr',PhO2S:'SO2Ph',F5C2:'C2F5',TrtS:'STrt',EEO:'OEE',PhHN:'NHPh',
  BnHN:'NHBn',NAPO:'ONAP',pinB:'Bpin',PPO:'OPP',FmO:'OFm',LevO:'OLev',F2HC:'CHF2',MeOC:'COMe',F3CH2CO:'OCH2CF3',CF3CH2O:'OCH2CF3',F3CCH2O:'OCH2CF3',
  tBuO:'OtBu','t-BuO':'OtBu','Ot-Bu':'OtBu',iPrO:'OiPr','i-PrO':'OiPr','Oi-Pr':'OiPr',nBuO:'OnBu',tBuS:'StBu',EtS:'SEt',tBuHN:'NHtBu',iPrHN:'NHiPr',Et2N:'NEt2',EtHN:'NHEt',iPrO2C:'CO2iPr',BzHN:'NHBz',MsHN:'NHMs',Me3Si:'SiMe3',Me3Sn:'SnMe3',Bu3Sn:'SnBu3',Cl3C:'CCl3'};
for(const [a,b] of Object.entries({MPO:'OMP',TCAHN:'NHTCA',AllO:'OAll',AllO2C:'CO2All',NfO:'ONf','AllocO':'OAlloc','AllocHN':'NHAlloc','TrocO':'OTroc','TrocHN':'NHTroc','TeocHN':'NHTeoc','SEMO':'OSEM','MEMO':'OMEM','BOMO':'OBOM','DMBO':'ODMB','PNBO':'OPNB','TDSO':'OTDS','F3COC':'COCF3','F3COCO':'OCOCF3','F3COCHN':'NHCOCF3','CF3CONH':'NHCOCF3','F5C6':'C6F5','H2NOC':'CONH2','H2NCO':'CONH2','AllylO2C':'CO2Allyl','H3CO2C':'CO2CH3','H3COOC':'COOCH3','H3COC':'COCH3','H3COCO':'OCOCH3','PhOC':'COPh','PhOCO':'OCOPh','CbzO':'OCbz','MeOCHN':'NHCOMe','MeO2CHN':'NHCO2Me','EtO2CHN':'NHCO2Et','PivHN':'NHPiv','H2NHN':'NHNH2','HOHN':'NHOH','MeOHN':'NHOMe','TfHN':'NHTf','PMPHN':'NHPMP','PMBHN':'NHPMB','HO3S':'SO3H','NaO3S':'SO3Na','NaO3SO':'OSO3Na','NaO2C':'CO2Na','NaOOC':'COONa','H2NO2SHN':'NHSO2NH2','HO3SO':'OSO3H','H2NO2S':'SO2NH2','ClO2S':'SO2Cl','FO2S':'SO2F','EtO2S':'SO2Et','F3CO2S':'SO2CF3','TolO2S':'SO2Tol','MeOS':'SOMe','PhOS':'SOPh','F3CS':'SCF3','F2HCO':'OCHF2','HF2CO':'OCHF2','HF2C':'CF2H','FH2C':'CH2F','ClH2C':'CH2Cl','BrH2C':'CH2Br','IH2C':'CH2I','Br3C':'CBr3','H2O3P':'PO3H2','H2O3PO':'OPO3H2','PhSe':'SePh','MeSe':'SeMe','Et3Si':'SiEt3','Ph3Si':'SiPh3','Me3SiO':'OSiMe3','Et3SiO':'OSiEt3','PhMe2Si':'SiMe2Ph','catB':'Bcat','CyO':'OCy','PMPO':'OPMP','PhH2CO':'OCH2Ph','PhH2C':'CH2Ph','HOH2C':'CH2OH','MeOH2C':'CH2OMe','AcOH2C':'CH2OAc','BnOH2C':'CH2OBn','H2NH2C':'CH2NH2','NCH2C':'CH2CN','Me3SiH2C':'CH2SiMe3','TBSOH2C':'CH2OTBS','TIPSOH2C':'CH2OTIPS','HOH2CH2C':'CH2CH2OH'}))if(!REVERSED_LIST[a])REVERSED_LIST[a]=b;
// Labels the recognizer writes as "*" with an <a>index:label</a> note. Each fragment's first atom
// bonds to the rest of the molecule. Only unambiguous groups are expanded; nitro and azide are the charged groups.
const EXPANSIONS_LIST=(()=>{
 const t={Me:'C',Et:'CC',Pr:'CCC',nPr:'CCC','n-Pr':'CCC',iPr:'C(C)C','i-Pr':'C(C)C',Bu:'CCCC',nBu:'CCCC','n-Bu':'CCCC',
  tBu:'C(C)(C)C','t-Bu':'C(C)(C)C',iBu:'CC(C)C',Ph:'c%91ccccc%91',Bn:'Cc%91ccccc%91',Cy:'C%91CCCCC%91',Ac:'C(C)=O',Bz:'C(=O)c%91ccccc%91',
  Piv:'C(=O)C(C)(C)C',Boc:'C(=O)OC(C)(C)C',Cbz:'C(=O)OCc%91ccccc%91',Ts:'S(=O)(=O)c%91ccc(C)cc%91',Ms:'S(=O)(=O)C',Tf:'S(=O)(=O)C(F)(F)F',
  TMS:'[Si](C)(C)C',TES:'[Si](CC)(CC)CC',TBS:'[Si](C)(C)C(C)(C)C',TBDMS:'[Si](C)(C)C(C)(C)C',TIPS:'[Si](C(C)C)(C(C)C)C(C)C',
  TBDPS:'[Si](c%91ccccc%91)(c%91ccccc%91)C(C)(C)C',PMB:'Cc%91ccc(OC)cc%91',MPM:'Cc%91ccc(OC)cc%91',PMP:'c%91ccc(OC)cc%91',MP:'c%91ccc(OC)cc%91','I(OAc)2':'I(OC(C)=O)OC(C)=O',MOM:'COC',THP:'C%91CCCCO%91',
  D:'[Mc]',CD3:'C([Mc])([Mc])[Mc]',OCD3:'OC([Mc])([Mc])[Mc]',OD:'O[Mc]',CF3:'C(F)(F)F',SF5:'S(F)(F)(F)(F)F',CN:'C#N',OOH:'OO',CO2H:'C(=O)O',COOH:'C(=O)O',CO2Me:'C(=O)OC',COOMe:'C(=O)OC',CO2Et:'C(=O)OCC',COOEt:'C(=O)OCC',COOBn:'C(=O)OCc%91ccccc%91',COOtBu:'C(=O)OC(C)(C)C',
  CO2tBu:'C(=O)OC(C)(C)C',CO2Bn:'C(=O)OCc%91ccccc%91',CHO:'C=O',NH2:'N',NHMe:'NC',NMe2:'N(C)C',NHBoc:'NC(=O)OC(C)(C)C',
  NHAc:'NC(C)=O',NHTs:'NS(=O)(=O)c%91ccc(C)cc%91',NHCbz:'NC(=O)OCc%91ccccc%91',OH:'O',SH:'S',SMe:'SC',SPh:'Sc%91ccccc%91',
  OMe:'OC',OCH2CH3:'OCC',OEt:'OCC',OPh:'Oc%91ccccc%91',OBn:'OCc%91ccccc%91',OAc:'OC(C)=O',OBz:'OC(=O)c%91ccccc%91',OPiv:'OC(=O)C(C)(C)C',Ang:'C(=O)/C(C)=C\\C',OAng:'OC(=O)/C(C)=C\\C',Tig:'C(=O)/C(C)=C/C',OTig:'OC(=O)/C(C)=C/C',
  OTs:'OS(=O)(=O)c%91ccc(C)cc%91',OMs:'OS(=O)(=O)C',OTf:'OS(=O)(=O)C(F)(F)F',OTMS:'O[Si](C)(C)C',OTES:'O[Si](CC)(CC)CC',
  OTBS:'O[Si](C)(C)C(C)(C)C',OTBDMS:'O[Si](C)(C)C(C)(C)C',OTIPS:'O[Si](C(C)C)(C(C)C)C(C)C',OTBDPS:'O[Si](c%91ccccc%91)(c%91ccccc%91)C(C)(C)C',
  OMOM:'OCOC',OPMB:'OCc%91ccc(OC)cc%91',OMPM:'OCc%91ccc(OC)cc%91',OTHP:'OC%91CCCCO%91',OBoc:'OC(=O)OC(C)(C)C',SAc:'SC(C)=O',OCF3:'OC(F)(F)F',SO2Me:'S(=O)(=O)C',NO2:'[N+](=O)[O-]',NO:'N=O',
  'i-Bu':'CC(C)C',sBu:'C(C)CC','s-Bu':'C(C)CC',Tol:'c%91ccc(C)cc%91',Mes:'c%91c(C)cc(C)cc%91C','Mes*':'c%91c(C(C)(C)C)cc(C(C)(C)C)cc%91C(C)(C)C',tMes:'c%91c(C)cc(C(C)(C)C)cc%91C','t-Mes':'c%91c(C)cc(C(C)(C)C)cc%91C',Dipp:'c%91c(C(C)C)cccc%91C(C)C','p-Tol':'c%91ccc(C)cc%91',
  Fmoc:'C(=O)OCC%91c%92ccccc%92-c%92ccccc%92%91',NHFmoc:'NC(=O)OCC%91c%92ccccc%92-c%92ccccc%92%91',
  Fm:'CC%91c%92ccccc%92-c%92ccccc%92%91',OFm:'OCC%91c%92ccccc%92-c%92ccccc%92%91',Lev:'C(=O)CCC(C)=O',OLev:'OC(=O)CCC(C)=O',CHF2:'C(F)F',COMe:'C(C)=O',COCl:'C(=O)Cl',AZMB:'C(=O)c%91ccccc%91CN=[N+]=[N-]',OAZMB:'OC(=O)c%91ccccc%91CN=[N+]=[N-]',OAllyl:'OCC=C',N3:'N=[N+]=[N-]',OCH2CF3:'OCC(F)(F)F',CH2CF3:'CC(F)(F)F',
  OtBu:'OC(C)(C)C',OiPr:'OC(C)C',OnBu:'OCCCC',OnPr:'OCCC',OPr:'OCCC',ZnBr:'[Zn]Br',ZnCl:'[Zn]Cl',ZnI:'[Zn]I',StBu:'SC(C)(C)C',SEt:'SCC',NHtBu:'NC(C)(C)C',NHiPr:'NC(C)C',NEt2:'N(CC)CC',NHEt:'NCC',CO2iPr:'C(=O)OC(C)C',COPh:'C(=O)c%91ccccc%91',
  NHBz:'NC(=O)c%91ccccc%91',NHMs:'NS(=O)(=O)C',SiMe3:'[Si](C)(C)C',SnMe3:'[Sn](C)(C)C',SnBu3:'[Sn](CCCC)(CCCC)CCCC',CCl3:'C(Cl)(Cl)Cl',CONHMe:'C(=O)NC',CONMe2:'C(=O)N(C)C',OCHO:'OC=O',
  BPin:'B%91OC(C)(C)C(C)(C)O%91',Bpin:'B%91OC(C)(C)C(C)(C)O%91',NPhth:'N%91C(=O)c%92ccccc%92C%91=O',
  All:'CC=C',Allyl:'CC=C',Tr:'C(c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',Trt:'C(c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',
  STr:'SC(c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',STrt:'SC(c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',
  DMTr:'C(c%91ccccc%91)(c%91ccc(OC)cc%91)c%91ccc(OC)cc%91',ODMTr:'OC(c%91ccccc%91)(c%91ccc(OC)cc%91)c%91ccc(OC)cc%91',MMTr:'C(c%91ccccc%91)(c%91ccccc%91)c%91ccc(OC)cc%91',OMMTr:'OC(c%91ccccc%91)(c%91ccccc%91)c%91ccc(OC)cc%91',OTr:'OC(c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',
  SO2Ph:'S(=O)(=O)c%91ccccc%91',C2F5:'C(F)(F)C(F)(F)F',
  EE:'C(C)OCC',OEE:'OC(C)OCC',NHPh:'Nc%91ccccc%91',NHBn:'NCc%91ccccc%91',
  NAP:'Cc%91ccc%92ccccc%92c%91',ONAP:'OCc%91ccc%92ccccc%92c%91',
  ONa:'O[Na]',OLi:'O[Li]',OK:'O[K]',
  STol:'Sc%91ccc(C)cc%91',OTol:'Oc%91ccc(C)cc%91',SBn:'SCc%91ccccc%91',SBz:'SC(=O)c%91ccccc%91',SiPr:'SC(C)C',NMe3:'[N+](C)(C)C',NEt3:'[N+](CC)(CC)CC',OCH2CO2CH3:'OCC(=O)OC',OCH2CO2Me:'OCC(=O)OC',OCH2CO2Et:'OCC(=O)OCC',OCH2CO2H:'OCC(=O)O',CH2CO2CH3:'CC(=O)OC',CH2CO2Me:'CC(=O)OC',CH2CO2Et:'CC(=O)OCC',CH2CO2H:'CC(=O)O',
  OPP:'OP(=O)(O)OP(=O)(O)O', // diphosphate
  'p-BrC6H4':'c%91ccc(Br)cc%91','p-Br-C6H4':'c%91ccc(Br)cc%91',C6H5:'c%91ccccc%91'};
 // phosphines, as ligands of a metal: PPh3 or Ph3P
 for(const [x,y] of [['Me','C'],['Et','CC'],['Ph','c%91ccccc%91'],['Cy','C%91CCCCC%91'],['iPr','C(C)C'],['tBu','C(C)(C)C'],['Bu','CCCC'],['nBu','CCCC']]){t['P'+x+'3']='P('+y+')('+y+')'+y;REVERSED_LIST[x+'3P']='P'+x+'3'}
 // an ether as a ligand of a metal: OEt2 or Et2O
 for(const [x,y] of [['Me','C'],['Et','CC']]){t['O'+x+'2']='O('+y+')'+y;REVERSED_LIST[x+'2O']='O'+x+'2'}
 // chains written with a bracket: (CH2)6CH3, (CH2)4OH
 for(let n=2;n<=24;n++){t['(CH2)'+n+'CH3']='C'.repeat(n+1);t['(CH2)'+n+'OH']='C'.repeat(n)+'O';REVERSED_LIST['CH3(CH2)'+n]=REVERSED_LIST['H3C(H2C)'+n]='(CH2)'+n+'CH3'}
 // para-substituted aryl groups (p-Tol, p-Br-C6H4), without their hyphens as they are read from the letters
 t.pTol=t['p-Tol'];for(const [x,y] of [['Br','Br'],['Cl','Cl'],['F','F'],['I','I'],['Me','C'],['MeO','OC'],['OMe','OC'],['HO','O'],['O2N','[N+](=O)[O-]'],['NO2','[N+](=O)[O-]'],['CF3','C(F)(F)F'],['F3C','C(F)(F)F']])for(const h of ['','-'])t['p-'+x+h+'C6H4']=t['p'+x+h+'C6H4']='c%91ccc('+y+')cc%91';
 // groups written with a bracket and a count: B(OH)2 or (HO)2B, N(CH3)2, C(CH3)3, P(OEt)2, CH(OMe)2
 {const X={OH:['HO','O'],OMe:['MeO','OC'],OCH3:['CH3O','OC'],OEt:['EtO','OCC'],OiPr:['iPrO','OC(C)C'],OPh:['PhO','Oc%91ccccc%91'],OBn:['BnO','OCc%91ccccc%91'],Me:['Me','C'],CH3:['CH3','C'],Et:['Et','CC'],Ph:['Ph','c%91ccccc%91'],Bn:['Bn','Cc%91ccccc%91'],Bu:['Bu','CCCC'],iPr:['iPr','C(C)C'],Boc:['Boc','C(=O)OC(C)(C)C'],Ts:['Ts','S(=O)(=O)c%91ccc(C)cc%91'],
   CF3:['F3C','C(F)(F)F'],CO2H:['HO2C','C(=O)O'],CO2Me:['MeO2C','C(=O)OC'],CO2Et:['EtO2C','C(=O)OCC'],CO2tBu:['tBuO2C','C(=O)OC(C)(C)C'],CN:['NC','C#N']};
  const E=['CO2H','CO2Me','CO2Et','CO2tBu','CN'],O=['OH','OMe','OCH3','OEt','OiPr','OPh','OBn'],C=['Me','CH3','Et','Ph','Bn','Bu','iPr'];
  const Y=[['B',2,'B',O,'B'],['N',2,'N',[...C,'Boc','Ts'],'N'],['ON',2,'ON',C,'NO'],['CON',2,'C(=O)N',C,'NCO'],['CH',2,'C',[...O.slice(1),...C,'CF3',...E],'CH'],['CH',2,'C',[...O.slice(1),...C,'CF3',...E],'HC'],['OCH',2,'OC',[...C,'CF3'],'CHO'],['OCH',2,'OC',[...C,'CF3'],'HCO'],['C',3,'C',[...O.slice(1),...C,'CF3'],'C'],['OC',3,'OC',[...C,'CF3'],'CO'],['CH2CH',2,'CC',['CF3'],'CHCH2'],['CO2C',3,'C(=O)OC',['CH3','Me'],'CO2C'],
    ['Si',3,'[Si]',[...O.slice(1),...C],'Si'],['OSi',3,'O[Si]',C,'SiO'],['Sn',3,'[Sn]',C,'Sn'],['P',2,'P',[...O,...C],'P'],['PO',2,'P(=O)',[...O,...C],'OP'],['P(O)',2,'P(=O)',[...O,...C],'P(O)'],['OPO',2,'OP(=O)',O,'OPO'],['OP(O)',2,'OP(=O)',O,'P(O)O'],['SCH',2,'SC',C,'CHS'],['CH2N',2,'CN',C,'NCH2'],['CH2CH',2,'CC',C,'CHCH2']];
  for(const [head,n,core,groups,back] of Y)for(const g of groups){const [rev,smi]=X[g],name=head+'('+g+')'+n;if(t[name]===undefined)t[name]=core+('('+smi+')').repeat(n-1)+smi;
    for(const r of rev==='CH3'?['CH3','H3C']:rev==='F3C'?['CF3','F3C']:[rev])REVERSED_LIST['('+r+')'+n+back]=name}}
 // further common groups: protecting groups, alkyl and aryl groups, esters, amides, groups of S, P, Si, Se and B
 for(const [k,v] of Object.entries({Alloc:'C(=O)OCC=C', Troc:'C(=O)OCC(Cl)(Cl)Cl', Teoc:'C(=O)OCC[Si](C)(C)C', SEM:'COCC[Si](C)(C)C', MEM:'COCCOC', BOM:'COCc%91ccccc%91',
  MTM:'CSC', DMB:'Cc%91ccc(OC)cc%91OC', PNB:'Cc%91ccc([N+](=O)[O-])cc%91', TDS:'[Si](C)(C)C(C)(C)C(C)C',
  COCF3:'C(=O)C(F)(F)F', Pfp:'c%91c(F)c(F)c(F)c(F)c%91F', C6F5:'c%91c(F)c(F)c(F)c(F)c%91F', PNBz:'C(=O)c%91ccc([N+](=O)[O-])cc%91', DNP:'c%91ccc([N+](=O)[O-])cc%91[N+](=O)[O-]', Su:'N%91C(=O)CCC%91=O',
  Bt:'N%91N=Nc%92ccccc%92%91', Vinyl:'C=C', OAlloc:'OC(=O)OCC=C', OTroc:'OC(=O)OCC(Cl)(Cl)Cl', OTeoc:'OC(=O)OCC[Si](C)(C)C', OSEM:'OCOCC[Si](C)(C)C',
  OMEM:'OCOCCOC', OBOM:'OCOCc%91ccccc%91', OMTM:'OCSC', ODMB:'OCc%91ccc(OC)cc%91OC', OPNB:'OCc%91ccc([N+](=O)[O-])cc%91', OPNP:'Oc%91ccc([N+](=O)[O-])cc%91',
  OTDS:'O[Si](C)(C)C(C)(C)C(C)C', OTFA:'OC(=O)C(F)(F)F', OMP:'Oc%91ccc(OC)cc%91', OAll:'OCC=C', CO2All:'C(=O)OCC=C', Nf:'S(=O)(=O)C(F)(F)C(F)(F)C(F)(F)C(F)(F)F', ONf:'OS(=O)(=O)C(F)(F)C(F)(F)C(F)(F)C(F)(F)F', NHTCA:'NC(=O)C(Cl)(Cl)Cl', OPNBz:'OC(=O)c%91ccc([N+](=O)[O-])cc%91', OPfp:'Oc%91c(F)c(F)c(F)c(F)c%91F', OC6F5:'Oc%91c(F)c(F)c(F)c(F)c%91F', OSu:'ON%91C(=O)CCC%91=O',
  OBt:'On%91nnc%92ccccc%92%91', NHAlloc:'NC(=O)OCC=C', NHTroc:'NC(=O)OCC(Cl)(Cl)Cl', NHTeoc:'NC(=O)OCC[Si](C)(C)C', NHPNB:'NCc%91ccc([N+](=O)[O-])cc%91', NHTFA:'NC(=O)C(F)(F)F',
  NHDMB:'NCc%91ccc(OC)cc%91OC', NHCOCF3:'NC(=O)C(F)(F)F', OCOCF3:'OC(=O)C(F)(F)F', Pent:'CCCCC', nPent:'CCCCC', 'n-Pent':'CCCCC',
  Hex:'CCCCCC', nHex:'CCCCCC', 'n-Hex':'CCCCCC', Hept:'CCCCCCC', nHept:'CCCCCCC', 'n-Hept':'CCCCCCC',
  Oct:'CCCCCCCC', nOct:'CCCCCCCC', 'n-Oct':'CCCCCCCC', cPr:'C%91CC%91', 'c-Pr':'C%91CC%91', cBu:'C%91CCC%91',
  'c-Bu':'C%91CCC%91', cPent:'C%91CCCC%91', 'c-Pent':'C%91CCCC%91', cHex:'C%91CCCCC%91', 'c-Hex':'C%91CCCCC%91', Ad:'C%91%92CC%93CC(CC(C%93)C%91)C%92',
  '1-Ad':'C%91%92CC%93CC(CC(C%93)C%91)C%92', tAm:'C(C)(C)CC', 't-Am':'C(C)(C)CC', iAm:'CCC(C)C', iPent:'CCC(C)C', neoPent:'CC(C)(C)C',
  Trip:'c%91c(C(C)C)cc(C(C)C)cc%91C(C)C', Tip:'c%91c(C(C)C)cc(C(C)C)cc%91C(C)C', '2-Py':'c%91ccccn%91', '3-Py':'c%91cccnc%91', '4-Py':'c%91ccncc%91', '1-Naph':'c%91cccc%92ccccc%91%92',
  '2-Naph':'c%91ccc%92ccccc%92c%91', 'o-Tol':'c%91ccccc%91C', oTol:'c%91ccccc%91C', 'm-Tol':'c%91cccc(C)c%91', mTol:'c%91cccc(C)c%91', CONH2:'C(=O)N',
  CONHPh:'C(=O)Nc%91ccccc%91', CONHBn:'C(=O)NCc%91ccccc%91', CONEt2:'C(=O)N(CC)CC', CO2Ph:'C(=O)Oc%91ccccc%91', CO2Allyl:'C(=O)OCC=C', CO2CH3:'C(=O)OC',
  COOCH3:'C(=O)OC', COCH3:'C(C)=O', COEt:'C(=O)CC', OCOCH3:'OC(C)=O', OCOMe:'OC(C)=O', OCOPh:'OC(=O)c%91ccccc%91',
  OCO2Me:'OC(=O)OC', OCO2Et:'OC(=O)OCC', OCONH2:'OC(N)=O', OCbz:'OC(=O)OCc%91ccccc%91', OCOEt:'OC(=O)CC', NHCOMe:'NC(C)=O',
  NHCOCH3:'NC(C)=O', NHCOPh:'NC(=O)c%91ccccc%91', NHCO2Me:'NC(=O)OC', NHCO2Et:'NC(=O)OCC', NHPiv:'NC(=O)C(C)(C)C', NHNH2:'NN',
  NHOH:'NO', NHOMe:'NOC', NHTf:'NS(=O)(=O)C(F)(F)F', NHPMP:'Nc%91ccc(OC)cc%91', NHPMB:'NCc%91ccc(OC)cc%91', NHMes:'Nc%91c(C)cc(C)cc%91C',
  NHCy:'NC%91CCCCC%91', SO3H:'S(=O)(=O)O', SO3Na:'S(=O)(=O)O[Na]', OSO3Na:'OS(=O)(=O)O[Na]', CO2Na:'C(=O)O[Na]', COONa:'C(=O)O[Na]', NHSO2NH2:'NS(N)(=O)=O', OSO3H:'OS(=O)(=O)O', SO2NH2:'S(N)(=O)=O', SO2Cl:'S(=O)(=O)Cl', SO2F:'S(=O)(=O)F',
  OSO2F:'OS(=O)(=O)F', SO2Et:'S(=O)(=O)CC', SO2CF3:'S(=O)(=O)C(F)(F)F', SO2Tol:'S(=O)(=O)c%91ccc(C)cc%91', SOMe:'S(C)=O', SOPh:'S(=O)c%91ccccc%91',
  SCF3:'SC(F)(F)F', SCHF2:'SC(F)F', OCHF2:'OC(F)F', OCF2H:'OC(F)F', CF2H:'C(F)F', CH2F:'CF',
  CH2Cl:'CCl', CH2Br:'CBr', CH2I:'CI', CBr3:'C(Br)(Br)Br', nC3F7:'C(F)(F)C(F)(F)C(F)(F)F', nC4F9:'C(F)(F)C(F)(F)C(F)(F)C(F)(F)F',
  SCN:'SC#N', NCS:'N=C=S', NCO:'N=C=O', PO3H2:'P(=O)(O)O', OPO3H2:'OP(=O)(O)O',
  SNAC:'SCCNC(C)=O', SePh:'[Se]c%91ccccc%91', SeMe:'[Se]C', TePh:'[Te]c%91ccccc%91', GeMe3:'[Ge](C)(C)C', SiEt3:'[Si](CC)(CC)CC', SiPh3:'[Si](c%91ccccc%91)(c%91ccccc%91)c%91ccccc%91',
  OSiMe3:'O[Si](C)(C)C', OSiEt3:'O[Si](CC)(CC)CC', SiMe2Ph:'[Si](C)(C)c%91ccccc%91', SiMe2tBu:'[Si](C)(C)C(C)(C)C', OSiMe2tBu:'O[Si](C)(C)C(C)(C)C', BF3:'B(F)(F)F', BCl3:'B(Cl)(Cl)Cl', BBr3:'B(Br)(Br)Br', Bcat:'B%91Oc%92ccccc%92O%91',
  Bneo:'B%91OCC(C)(C)CO%91', Bnep:'B%91OCC(C)(C)CO%91', OCy:'OC%91CCCCC%91', OtAm:'OC(C)(C)CC', OMes:'Oc%91c(C)cc(C)cc%91C', OPMP:'Oc%91ccc(OC)cc%91',
  OAd:'OC%91%92CC%93CC(CC(C%93)C%91)C%92', OCH2Ph:'OCc%91ccccc%91', CH2Ph:'Cc%91ccccc%91', CH2OH:'CO', CH2OMe:'COC', CH2OAc:'COC(C)=O',
  CH2OBn:'COCc%91ccccc%91', CH2NH2:'CN', CH2CN:'CC#N', CH2SiMe3:'C[Si](C)(C)C', CH2TMS:'C[Si](C)(C)C', CH2OTBS:'CO[Si](C)(C)C(C)(C)C',
  CH2OTIPS:'CO[Si](C(C)C)(C(C)C)C(C)C', CH2CH2OH:'CCO', CH2CH2Ph:'CCc%91ccccc%91'}))if(t[k]===undefined)t[k]=v;
 t.C2H5='CC';t.SBu='SCCCC';t.SPr='SCCC';t.SiBu='SCC(C)C';t.OC2H5='OCC';REVERSED_LIST.H5C2='C2H5';REVERSED_LIST.H5C2O=REVERSED_LIST.C2H5O='OC2H5';REVERSED_LIST.H5C6='C6H5';
 // the propyl and butyl groups after O, S, NH and in esters: OiBu, CO2iBu, NHiBu, OnPr
 for(const [x,y] of [['iBu','CC(C)C'],['sBu','C(C)CC'],['nBu','CCCC'],['nPr','CCC'],['tBu','C(C)(C)C'],['iPr','C(C)C']])for(const k of [x,x[0]+'-'+x.slice(1)])
  for(const [h,c,r] of [['O','O','O'],['NH','N','HN'],['CO2','C(=O)O','O2C'],['COO','C(=O)O','OOC'],['OCO2','OC(=O)O','O2CO'],['CONH','C(=O)N','HNOC'],['SO2','S(=O)(=O)','O2S']]){if(t[h+k]===undefined)t[h+k]=c+y;if(REVERSED_LIST[k+r]===undefined)REVERSED_LIST[k+r]=h+k}
 // the salts of acids, alcohols and thiols: CO2K, KOOC, SO3Li, NaS
 for(const M of ['Na','K','Li'])for(const [h,c,r] of [['O','O','O'],['S','S','S'],['CO2','C(=O)O','O2C'],['COO','C(=O)O','OOC'],['SO2','S(=O)O','O2S'],['SO3','S(=O)(=O)O','O3S'],['OSO3','OS(=O)(=O)O','O3SO'],['CH2CO2','CC(=O)O','O2CH2C'],['CH2COO','CC(=O)O','OOCH2C']]){if(t[h+M]===undefined)t[h+M]=c+'['+M+']';if(REVERSED_LIST[M+r]===undefined)REVERSED_LIST[M+r]=h+M}
 // the alcohol parts of esters, carbonates, carbamates and ethers: CO2PMB, TSEO2C, OCO2Tce, NHCO2Allyl (ring numbers once in each)
 for(const [x,y] of [['TSE','CC[Si](C)(C)C'],['TMSE','CC[Si](C)(C)C'],['Tce','CC(Cl)(Cl)Cl'],['Bn','Cc%91ccccc%91'],['PMB','Cc%91ccc(OC)cc%91'],['PNB','Cc%91ccc([N+](=O)[O-])cc%91'],['DMB','Cc%91ccc(OC)cc%91OC'],['Allyl','CC=C'],['MOM','COC'],['MEM','COCCOC'],['SEM','COCC[Si](C)(C)C'],['Cy','C%91CCCCC%91'],['Ph','c%91ccccc%91'],['TMS','[Si](C)(C)C'],['TES','[Si](CC)(CC)CC'],['TBS','[Si](C)(C)C(C)(C)C'],['TIPS','[Si](C(C)C)(C(C)C)C(C)C'],['Me','C'],['Et','CC']])
  for(const [h,c,r] of [['O','O','O'],['CO2','C(=O)O','O2C'],['COO','C(=O)O','OOC'],['OCO2','OC(=O)O','O2CO'],['NHCO2','NC(=O)O','O2CHN'],['CH2CO2','CC(=O)O','O2CH2C']]){if(t[h+x]===undefined)t[h+x]=c+y;if(REVERSED_LIST[x+r]===undefined)REVERSED_LIST[x+r]=h+x}
 for(const [k,v] of Object.entries({NCy2:'N(C%91CCCCC%91)C%92CCCCC%92',NHDipp:'Nc%91c(C(C)C)cccc%91C(C)C',NHAd:'NC%91%92CC%93CC(CC(C%93)C%91)C%92',NHCH3:'NC',CONHtBu:'C(=O)NC(C)(C)C',SO2NMe2:'S(=O)(=O)N(C)C',SO2NHMe:'S(=O)(=O)NC'}))if(t[k]===undefined)t[k]=v;
 REVERSED_LIST.Cy2N='NCy2';REVERSED_LIST.DippHN='NHDipp';REVERSED_LIST.AdHN='NHAd';REVERSED_LIST.Me2NO2S='SO2NMe2';
 // phosphines and phosphine oxides at the end of a bond: PPh2, P(O)Ph2
 for(const [x,y] of [['Ph','c%91ccccc%91'],['Cy','C%91CCCCC%91'],['iPr','C(C)C'],['tBu','C(C)(C)C'],['Me','C'],['Et','CC'],['OEt','OCC'],['OMe','OC']])for(const [h,c,r] of [['P','P','P'],['P(O)','P(=O)','(O)P'],['PO','P(=O)','OP']]){if(t[h+x+'2']===undefined)t[h+x+'2']=c+'('+y+')'+y;if(!/^O/.test(x)&&REVERSED_LIST[x+'2'+r]===undefined)REVERSED_LIST[x+'2'+r]=h+x+'2'}
 for(const [a,b] of Object.entries(REVERSED_LIST))if(t[b]!==undefined&&t[a]===undefined)t[a]=t[b];
 // (a chain written out in one line, from its hetero atom, SCH2CH2OH, or towards it, HOCH2CH2S)
 {const tail={OH:['HO','O'],OMe:['MeO','OC'],OCH3:['CH3O','OC'],OEt:['EtO','OCC'],OAc:['AcO','OC(C)=O'],NH2:['H2N','N'],NMe2:['Me2N','N(C)C'],CO2H:['HO2C','C(=O)O'],CO2Me:['MeO2C','C(=O)OC'],CO2Et:['EtO2C','C(=O)OCC'],CO2tBu:['tBuO2C','C(=O)OC(C)(C)C'],CN:['NC','C#N'],Ph:['Ph','c%91ccccc%91'],SH:['HS','S'],Cl:['Cl','Cl'],Br:['Br','Br'],CH3:['CH3','C']};
  for(const [x,rx] of [['',''],['O','O'],['S','S'],['NH','HN']])for(const n of [1,2,3])for(const [k,[b,m]] of Object.entries(tail)){const c='CH2'.repeat(n),v=(x==='NH'?'N':x)+'C'.repeat(n)+m;
    if(n===1&&/^(O|N|S|Cl|Br)/.test(m)&&x)continue;for(const key of [x+c+k,b+c+rx])if(t[key]===undefined)t[key]=v}}
 return t;
})();
// A group written as a condensed formula (NHSO2Ph, C(O)NMe2, CH2OTs, OP(O)(OEt)2) that is not in the list: its atoms from left to
// right, each carrying what follows it up to its valence. The first atom bonds to the rest of the molecule. null when a letter or
// a valence is left over
const CONDENSED_ENDS=['Me','Et','nPr','n-Pr','iPr','i-Pr','nBu','n-Bu','tBu','t-Bu','iBu','i-Bu','sBu','s-Bu','Ph','Bn','Cy','Ac','Bz','Boc','Cbz','Ts','Ms','Tf','TMS','TES','TBS','TBDMS','TIPS','TBDPS','PMB','PMP','MOM','Piv','Fmoc','Allyl','Tol','Mes','Dipp','Trt','Vinyl','C2H5','C6H5','C6F5','CF3','CN','N3','NO2','NCO','NCS','OTHP','OPiv'];
function condensed(text){
  const E=EXPANSIONS_OWN,ends=CONDENSED_ENDS.filter(k=>E[k]).sort((a,b)=>b.length-a.length),single=/^(F|Cl|Br|I)/;let ring=0;
  // (each copy of a group with its own ring numbers)
  const copy=x=>{const m=new Map();return x.replace(/%(\d\d)/g,(_,d)=>{if(!m.has(d)){if(++ring>70)throw 0;m.set(d,'%'+(20+ring))}return m.get(d)})};
  const count=i=>{const m=/^\d{1,2}/.exec(text.slice(i));return m?[+m[0],m[0].length]:[1,0]};
  const close=i=>{let d=0;for(let k=i;k<text.length;k++){if(text[k]==='(')d++;else if(text[k]===')'&&--d===0)return k}return -1};
  // the group that starts at i and ends at end: [SMILES, next place]
  const group=(i,end)=>{
    const rest=text.slice(i,end),k=ends.find(k=>rest.startsWith(k)&&!/^(?![tins]-?(?:Bu|Pr))[a-z]/.test(rest.slice(k.length)));if(k&&!(k==='CN'&&/^[A-Z(]/.test(rest.slice(2))))return [copy(E[k]),i+k.length];
    const m=/^(Si|Sn|Ge|Se|Cl|Br|[CNOSPBFI])(?!(?![tins]-?(?:Bu|Pr))[a-z])/.exec(rest);if(!m)return null;const e=m[1];i+=e.length;
    if(single.test(e))return [e,i];
    let v={C:3,N:2,O:1,S:1,Se:1,P:2,B:2,Si:3,Sn:3,Ge:3}[e],s=e.length>1?'['+e+']':e,own=0;const kids=[],
      // (an element in brackets has no hydrogens but those written with it: SiH3 is [SiH3])
      all=()=>(own&&e.length>1?'['+e+'H'+(own>1?own:'')+']':s)+kids.map(k=>'('+k+')').join('');
    const oxo=(sym,n)=>{for(let q=0;q<n;q++)kids.push('=O')};
    // (oxides: SO2, SO3H, PO3H2, CO2, C(O), P(O); a thiocarbonyl before N)
    if(e==='S'&&text[i]==='O'&&i<end){const [n,l]=count(i+1);if(n<=3&&(n>1||/^[A-Z(]/.test(text.slice(i+1,end)))){oxo('O',Math.min(n,2));i+=1+l;if(n===2&&text[i]==='H'&&i+1===end)return ['S(=O)(O)',end];if(n===3){const g=text[i]==='H'?['',i+1]:group(i,end);if(!g)return null;kids.push('O'+g[0]);return [s+kids.map(k=>'('+k+')').join(''),g[1]]}}}
    else if(e==='S'&&/^\(O\)/.test(text.slice(i,end))){const [n,l]=count(i+3);if(n>2)return null;oxo('O',n);i+=3+l}
    else if(e==='P'&&/^\(O\)/.test(text.slice(i,end))){oxo('O',1);i+=3}
    else if(e==='P'&&text[i]==='O'&&/^(\(|[A-Z])/.test(text.slice(i+1,end))){oxo('O',1);i+=1}
    else if(e==='C'&&/^\((O|S)\)(?!\d)/.test(text.slice(i,end))){kids.push('='+text[i+1]);v-=2;i+=3}
    else if(e==='C'&&/^O2(?!\d)/.test(text.slice(i,end))||e==='C'&&/^OO/.test(text.slice(i,end))){const j=i+2,g=text[j]==='H'?['',j+1]:group(j,end);if(!g)return null;return ['C(=O)O'+g[0],g[1]]}
    else if(e==='C'&&/^O(?=[A-Z(])/.test(text.slice(i,end))){kids.push('=O');v-=2;i+=1}
    else if(e==='C'&&/^S(?=N)/.test(text.slice(i,end))){kids.push('=S');v-=2;i+=1}
    if(text[i]==='H'&&i<end){const [n,l]=count(i+1);if(n>v)return null;v-=n;own+=n;i+=1+l;if(e==='C'&&v===2&&i<end&&text[i]==='O'&&i+1===end){kids.push('=O');v=0;i++}}
    while(v>0){if(i>=end)return null;let g,n=1,l=0;
      if(text[i]==='('){const c=close(i);if(c<0||c>=end)return null;if(text.slice(i+1,c)==='H')g=['',c+1];else{g=group(i+1,c);if(!g||g[1]!==c)return null;g=[g[0],c+1]}[n,l]=count(c+1)}
      else if(e.length>1&&text[i]==='H'&&!/^H\d/.test(text.slice(i,end)))g=['',i+1];
      else{const from=i;g=group(i,end);if(!g)return null;[n,l]=count(g[1]);
        // (a count belongs to an end group: Me2, F3, Ph2)
        if(l&&!(ends.includes(text.slice(from,g[1]))||single.test(text.slice(from,g[1]))))return null}
      if(n>v)return null;for(let q=0;q<n;q++)if(g[0])kids.push(q?copy(g[0]):g[0]);else own++;v-=n;i=g[1]+l}
    return [all(),i]};
  try{const g=group(0,text.length);return g&&g[1]===text.length?g[0]:null}catch{return null}}
// The same formula written towards the bond on its right (PhO2SHN, (EtO)2(O)PO), turned round
function turnedFormula(text){
  const E=EXPANSIONS_OWN,ends=CONDENSED_ENDS.filter(k=>E[k]).sort((a,b)=>b.length-a.length);
  const turn=x=>{const out=[];let i=0;
    while(i<x.length){const r=x.slice(i);let m;
      if(r[0]==='('){let d=0,c=-1;for(let k=0;k<r.length;k++){if(r[k]==='(')d++;else if(r[k]===')'&&--d===0){c=k;break}}if(c<0)return null;const q=/^\d*/.exec(r.slice(c+1))[0],inner=r.slice(1,c),t=inner==='O'||inner==='S'||inner==='H'?inner:(ends.includes(inner)?inner:turn(inner));if(t===null)return null;out.push('('+t+')'+q);i+=c+1+q.length;continue}
      if((m=/^(NC|N3|O2N|F3C|H5C2|H5C6|F5C6)(?!(?![tins]-?(?:Bu|Pr))[a-z])/.exec(r))&&!i){out.push({NC:'CN',N3:'N3',O2N:'NO2',F3C:'CF3',H5C2:'C2H5',H5C6:'C6H5',F5C6:'C6F5'}[m[1]]);i+=m[1].length;continue}
      if((m=/^(HO2C|HOOC|HO3S|H2O3P)/.exec(r))){out.push({HO2C:'CO2H',HOOC:'COOH',HO3S:'SO3H',H2O3P:'PO3H2'}[m[1]]);i+=4+(m[1].length>4?1:0);continue}
      if(/^NH[23]C(?![a-z])/.test(r)){out.push('N');i++;continue}
      if((m=/^H(\d?)(C|N|O|S)(?!(?![tins]-?(?:Bu|Pr))[a-z])/.exec(r))){out.push(m[2]+'H'+m[1]);i+=m[0].length;continue}
      if((m=/^(CH|NH)(\d?)(?![NOS](?![a-z]))/.exec(r))){out.push(m[0]);i+=m[0].length;continue}
      if((m=/^(SO2|SO|CO)(?=$|NH?(?!(?![tins]-?(?:Bu|Pr))[a-z])|CH)/.exec(r))&&i){out.push(m[0]);i+=m[0].length;continue}
      if((m=/^O(2?)(C|S)(?![a-z]|H(?!\d?[CNOS]))/.exec(r))&&i){out.push(m[2]+'O'+m[1]);i+=m[0].length;continue}
      const k=ends.find(k=>r.startsWith(k)&&!/^(?![tins]-?(?:Bu|Pr))[a-z]/.test(r.slice(k.length)));if(k){const q=/^\d*/.exec(r.slice(k.length))[0];out.push(k+q);i+=k.length+q.length;continue}
      if((m=/^(Si|Sn|Ge|Se|Cl|Br|[CNOSPBFI])(\d*)(?!(?![tins]-?(?:Bu|Pr))[a-z])/.exec(r))){out.push(m[0]);i+=m[0].length;continue}
      return null}
    return out.reverse().join('')};
  return turn(text)}
// A metal written with the groups it carries, PdCl2, Pt(Me)2, Zn(OAc)2 or AuCl: the metal takes the bonds of the drawing
// (no Co, which is as well the CO of COCl, and only groups that take one bond; the O2 and O3 of a high-valent metal are its oxo groups, MoO2Cl2)
function metalFormula(text){
  const m=/^(Pd|Pt|Ni|Au|Ag|Cu|Zn|Fe|Ru|Rh|Ir|Ti|Zr|Hf|Hg|Al|Mg|Mn|Pb|Re|Tc|Cr|Mo|Os)(?=[A-Z(])/.exec(text);if(!m)return null;let rest=text.slice(m[0].length),out='['+m[1]+']',n=0;
  while(rest){const oxo=/^(Re|Tc|Cr|Mo|Os|Mn|Ru)$/.test(m[1])&&/^O([23])(?![a-z\d])/.exec(rest);if(oxo){out+='(=O)'.repeat(+oxo[1]);if((n+=2*oxo[1])>7)return null;rest=rest.slice(2);continue}
    const q=/^(?:\((Cl|Br|I|F|Me|CH3|Et|Ph|Bn|OAc|OTf|OMe|OEt|OtBu|OiPr|NMe2|C6F5|CN)\)|(Cl|Br|I|F|Me|Et|Ph|OAc|OTf|C6F5|CN)(?![a-z]))([2-6]?)/.exec(rest);if(!q)return null;
    const g=q[1]||q[2],k=+(q[3]||1),e={Cl:'Cl',Br:'Br',I:'I',F:'F',Me:'C',CH3:'C'}[g]||EXPANSIONS_OWN[g]||condensed(g);if(!e||(n+=k)>(out.includes('=O')?7:6))return null;
    // (ring numbers of a group written more than once: each copy closes its own)
    for(let i=0;i<k;i++)out+='('+e+')';rest=rest.slice(q[0].length)}
  return out}
// (such a metal bound by an O, OReO3)
const boundByO=text=>{const f=text[0]==='O'&&metalFormula(text.slice(1));return f?'O'+f:null};
// An ester bound at its O, O2CtBu (tBuCO2 on the other side of the bond)
function acylOxy(text){const g=/^O2C(.+)$/.exec(text)?.[1],e=g&&!/^[HOC]/.test(g)&&EXPANSIONS_OWN[g];return e&&/^[Cc]/.test(e)?'OC(=O)'+e:null}
// The lists answer for such formulas too, each worked out once. (Of four letters at least: shorter ones are names or slips)
const EXPANSIONS_OWN=EXPANSIONS_LIST,LEARNED=new Map();
const learn=text=>{if(typeof text!=='string'||text.length<4||text.length>24||!/^([A-Z(]|[tins]-?(Bu|Pr))[A-Za-z0-9()-]+$/.test(text))return null;if(LEARNED.has(text))return LEARNED.get(text);
  let r=null;LEARNED.set(text,null);const f=metalFormula(text)||boundByO(text)||condensed(text)||acylOxy(text);if(f)r=[text,f];else if(/CO2$/.test(text)&&acylOxy('O2C'+text.slice(0,-3)))r=['O2C'+text.slice(0,-3),acylOxy('O2C'+text.slice(0,-3))];else{const t=turnedFormula(text),g=t&&t!==text&&(EXPANSIONS_OWN[t]||condensed(t));if(g)r=[t,g]}
  if(r){if(r[0]!==text){REVERSED_LIST[text]=r[0];EXPANSIONS_OWN[text]=r[1]}if(EXPANSIONS_OWN[r[0]]===undefined)EXPANSIONS_OWN[r[0]]=r[1]}LEARNED.set(text,r);return r};
const EXPANSIONS=new Proxy(EXPANSIONS_LIST,{get:(o,k)=>{if(k in o||REVERSED_LIST[k])return o[k];const r=learn(k);return r?r[1]:undefined}});
const REVERSED=new Proxy(REVERSED_LIST,{get:(o,k)=>{if(k in o||k in EXPANSIONS_LIST)return o[k];learn(k);return o[k]}});
// Labels read by the last expandLabels call, as written ({name: canonical label, text: spelling}).
let SEEN_LABELS=[];
// Generic groups written as labels (R, R1, X, Ar, PG, C9H19): kept as R atoms with these texts, by atom map number
let GENERIC=new Map();
// A repeat bracket read by the recognizer around one chain atom (<g>[13:14]:[13:12]:|Sg:13|</g>): where that atom stands in the
// SMILES returned by expandLabels ({at, len, label}); the atom is written once, as drawn (the label is a number or a letter such as n)
let BRACKET=null;
// text of an attachment point (the end of a fragment, drawn as a wavy line across the bond) in GENERIC
const ATTACH='*';
const genericText=l=>{const t=l.replace(/\[(\d+)\]/g,'$1');
  return /^(R|X|Y|Z|Ar|Het|Hal|PG|P(?=\d)|FG|EWG|EDG|Nu|E|L|Xyl)((?:\d{1,2}[a-d]?)?|'{1,2})$/.test(t)||/^(?:n-)?(?:C(\d{1,2})H(\d{1,2})|H(\d{1,2})C(\d{1,2}))$/.test(t)&&+(RegExp.$2||RegExp.$3)===2*+(RegExp.$1||RegExp.$4)+1?t:null};
// a variable group (R1, X, PG), as opposed to a label kept as written because its structure is not known (C9H19, Anth, M)
// (\u25cf with a colour: a ball at the end of a bond)
const isVariable=t=>/^[\u25cf\u24b6-\u24cf]|^(SiR3|R3Si)$|^(R|X|Y|Z|Ar|Het|Hal|PG|P(?=\d)|FG|EWG|EDG|Nu|E|L|Xyl)((?:\d{1,2}[a-d]?)?|'{1,2})$/.test(t);
// Any other label is kept as written on an R atom: its structure is not guessed ([2] is a raised or lowered 2)
const keptText=l=>{const t=l.replace(/\[(\d+)\]/g,'$1');return /^[A-Za-z][A-Za-z0-9()'-]{0,11}$/.test(t)?t:null};
// Labels read from the drawing itself (OTBDPS, OPMB written in the original while the recognizer gave the full
// structure) join the recognizer's labels; a name counts as often as the more frequent of the two reads it.
function withDrawnLabels(seen,t){
 if(!t)return seen;let subs;try{subs=subscripts(t)}catch{subs=new Map()}
 const drawn=[];
 for(const l of t.labels){const text=subs.get(l)?.text||l.text,name=REVERSED[text]||text;
   if(name!=='Me'&&EXPANSIONS[name]&&/[A-Za-z].*[A-Za-z]/.test(name))drawn.push({name,text})}
 const count=list=>list.reduce((m,{name})=>m.set(name,(m.get(name)||0)+1),new Map()),a=count(seen),out=seen.slice();
 for(const [name,c] of count(drawn))for(let i=a.get(name)||0;i<c;i++)out.push(drawn.find(x=>x.name===name));
 return out;
}
// Deuterium as the stand-in atom that the whole pipeline keeps, and back in what is given out
const heavyD=s=>s.replace(/\[2H\]/g,'[Mc]'),lightD=s=>s.replace(/\[Mc\]/g,'[2H]');
// Returns plain SMILES, or null when a label or annotation cannot be expanded safely.
function expandLabels(raw){
 const [smi0,notes='']=raw.split('<sep>'),smi=heavyD(smi0);
 const labels=new Map();SEEN_LABELS=[];GENERIC=new Map();BRACKET=null;
 // <d>i:<dum></d>: atom i is an attachment point
 const dums=new Set();
 const rest=notes.replace(/<a>(\d+):([^<]+)<\/a>/g,(_,i,l)=>{labels.set(+i,l.replace(/[\s_]/g,''));return ''}).replace(/<d>(\d+):<dum><\/d>/g,(_,i)=>{dums.add(+i);return ''});
 // one bracket with a number or a letter (n)
 let rep=null,rest2=rest;
 {const g=[...rest.matchAll(/<g>\[(\d+):\d+\]:\[(\d+):\d+\]:\|Sg:([^|<]*)\|<\/g>/g)];
   if(g.length){if(g.length>1||g[0][1]!==g[0][2]||!/^([1-9]\d?|[a-z])$/.test(g[0][3])||+g[0][3]<2||+g[0][3]>50)return null;rep={atom:+g[0][1],label:g[0][3]};rest2=rest.replace(g[0][0],'')}}
 if(rest2.trim()||/[<>|{}\s]/.test(smi))return null;
 if(rep){const m=[...smi.matchAll(/\[[^\]]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|\*/g)][rep.atom];if(!m||!/^(C|\[CH2\])$/.test(m[0])||smi.includes('.'))return null;rep.index=m.index;rep.len=m[0].length}
 if(!smi.includes('*')){if(labels.size||dums.size)return null;if(rep)BRACKET={at:rep.index,len:rep.len,label:rep.label};return smi}
 const atom=/\[[^\]]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|\*/g;let k=-1,out='',last=0,bad=false;
 for(const m of smi.matchAll(atom)){
   k++;
   if(rep&&m.index===rep.index){out+=smi.slice(last,m.index);rep.at=out.length;out+=m[0];last=m.index+m[0].length;continue}
   if(m[0]!=='*'&&!/^\[\d*\*\]$/.test(m[0]))continue;
   // (N2 at the end of a double bond: a diazo group)
   const text=labels.get(k),end=m.index+m[0].length,twice=smi[m.index-1]==='='&&/^(\)|$)/.test(smi.slice(end))||m.index===0&&smi[end]==='=',frag=EXPANSIONS[text]||(twice&&text==='N2'?'[N+]=[N-]':undefined);
   if(!frag){const g=dums.has(k)&&!text?ATTACH:text&&(genericText(text)||keptText(text));if(!g){bad=true;break}
     dums.delete(k);
     // a sugar on an oxygen, read as one label in the drawing (O\u03b2-D-Glu, which the recognizer writes O and p-Glu): that label, O included
     const sugar=!dums.has(k)&&/^[pbBa]-?(?:[DL]-)?([A-Z][a-z]{2})$/.exec(text||''),drawn=sugar&&typeof lastTrace!=='undefined'&&lastTrace?lastTrace.labels.filter(l=>l.sugar&&l.text.endsWith(sugar[1])):[];
     if(drawn.length&&new Set(drawn.map(l=>l.text)).size===1&&!rep){
       const after=m.index+m[0].length,end=/^(\)|$)/.test(smi.slice(after))?(/(?:\[O\]|O)$/.exec(smi.slice(last,m.index))||[''])[0].length:0,start=m.index===0?(/^(?:\[O\]|O)(?=[[A-Z])/.exec(smi.slice(after))||[''])[0].length:0;
       if(end||start){const n=GENERIC.size+1;GENERIC.set(n,drawn[0].text);out+=smi.slice(last,m.index-end)+'[*:'+n+']';last=after+start;labels.delete(k);continue}}
     const n=GENERIC.size+1;GENERIC.set(n,g);const digits=smi.slice(m.index+m[0].length).match(/^(%\d\d|\d)*/)[0];
     out+=smi.slice(last,m.index)+'[*:'+n+']'+digits;last=m.index+m[0].length+digits.length;labels.delete(k);continue}
   SEEN_LABELS.push({name:REVERSED[text]||text,text});
   // Write the first atom in place and the remainder as a branch, so ring digits stay on the first atom.
   const head=frag.match(/^(\[[^\]]+\]|Br|Cl|[A-Za-z])/)[0];
   let tail=frag.slice(head.length);
   const own=tail.match(/^(%\d\d|\d)*/)[0];tail=tail.slice(own.length);
   // Every remaining substituent of the first atom becomes a branch.
   let branches='';
   while(tail[0]==='('){let depth=0,j=0;for(;j<tail.length;j++){if(tail[j]==='(')depth++;else if(tail[j]===')'&&!--depth)break}
     branches+=tail.slice(0,j+1);tail=tail.slice(j+1)}
   const digits=smi.slice(m.index+m[0].length).match(/^(%\d\d|\d)*/)[0];
   out+=smi.slice(last,m.index)+head+digits+own+branches+(tail?'('+tail+')':'');
   last=m.index+m[0].length+digits.length;labels.delete(k);
 }
 if(bad||labels.size||dums.size){SEEN_LABELS=[];GENERIC=new Map();return null}
 if(rep)BRACKET={at:rep.at,len:rep.len,label:rep.label};
 return out+smi.slice(last);
}

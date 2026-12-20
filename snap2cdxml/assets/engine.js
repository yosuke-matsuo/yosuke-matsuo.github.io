'use strict';
const fail = message => { throw new Error(message) };
let ready;
async function start(){
  const bytes = key => {
    const v = key==='read'||key==='write'?(typeof modelGraphs==='undefined'?undefined:modelGraphs[key]):assets[key];
    if(typeof v!=='string')fail('認識モデルを正しく読み込めませんでした。ページを再読み込みしてください。');
    const a = Uint8Array.fromBase64 ? Uint8Array.fromBase64(v) : Uint8Array.from(atob(v),s=>s.charCodeAt(0));
    return a;
  };
  const url=URL.createObjectURL(new Blob([bytes('ort')],{type:'text/javascript'}));
  const ort=await import(url);
  URL.revokeObjectURL(url);
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={mjs:URL.createObjectURL(new Blob([new TextDecoder().decode(bytes('wasmMjs')).replace('(new URL("ort-wasm-simd-threaded.wasm",import.meta.url)).href','"ort-wasm-simd-threaded.wasm"')],{type:'text/javascript'}))};
  ort.env.wasm.wasmBinary=bytes('wasm');
  // The two model graphs are compared with the released ONNX conversion (SHA-256), so a damaged or partly updated download is not used.
  const MODEL_SHA256={read:'d27dd6368f1b19dd0788f805207a07b4a05b1b8164a8d59cc949a9af162891a3',write:'5422d59d8d469bb75d99a46316bca108bf558bee562926b326da8093547400b9'};
  const session = async key=>{
    const b=bytes(key);
    if(crypto.subtle){const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(h!==MODEL_SHA256[key])fail('認識モデルを正しく読み込めませんでした。ページを再読み込みしてください。')}
    return ort.InferenceSession.create(b,{executionProviders:['wasm']});
  };
  const rd=await initRDKitModule({locateFile:()=>'data:application/wasm;base64,'+assets.rd});
  const a=await session('read'), b=await session('write');
  return {rd,a,b,ort};
}
function pixels(img){
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=384;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,384,384);
  const data=ctx.getImageData(0,0,384,384).data, n=384*384;
  const x=new Float32Array(n*3),means=[.485,.456,.406],std=[.229,.224,.225];
  let ink=0;
  for(let i=0;i<n;i++){
    if(data[4*i]+data[4*i+1]+data[4*i+2]<650) ink++;
    for(let k=0;k<3;k++) x[k*n+i]=(data[i*4+k]/255-means[k])/std[k];
  }
  if(ink<40 || ink>n*.8)fail('白地に描いた構造式を切り抜いてください。');
  return x;
}
async function recognize(img,progress=()=>{}){
  const x=pixels(img);
  const {ort,a,b,rd}=await (ready??=start());
  const t=(data,dims)=>new ort.Tensor('float32',data,dims);
  const int=i=>new ort.Tensor('int64',BigInt64Array.of(BigInt(i)),[1]);
  const {cross}=await a.run({image:t(x,[1,3,384,384])});
  let past=t(new Float32Array(0),[12,4,0,48]), id=0, raw='';
  for(let i=0;i<384;i++){
    const out=await b.run({cross,past,id:int(id),pos:int(i)});
    past=out.next; const l=out.logits.data;
    id=0;
    for(let j=1;j<l.length;j++) if(l[j]>l[id]) id=j;
    if(id===2){
      // Common abbreviations are expanded; R groups and other notes stay unsupported.
      const smi=expandLabels(raw);
      if(!smi||/[<>|{}\s]/.test(smi)||/\*/.test(smi.replace(/\[\*:\d+\]/g,'')))fail('略号・可変基などの未対応の表記があります。構造式だけを切り抜いてください。');
      return convert(rd,smi,withDrawnLabels(SEEN_LABELS,typeof lastTrace==='undefined'?null:lastTrace));
    }
    if(id<4)fail('認識できない記号が含まれます。');
    raw+=tokens[id];
    if(i%20===0){progress(i);await new Promise(r=>setTimeout(r,0))}
  }
  fail('構造を読み切れませんでした。分子を1つだけ切り抜いてください。');
}
// Number of NC or CN labels of the drawing joined to the structure at their N (isocyanides), set by the page before
// the candidates are read; the recognizer writes them as nitriles
let ISO_HINT=0;
const degrees=info=>{const d=new Array(info.atoms.length).fill(0);for(const b of info.bonds)for(const a of b.atoms)d[a]++;return d};
// nitriles R-C#N with a carbon R, as [C, N] atom indexes
function nitriles(info){
  const d=degrees(info),z=i=>info.atoms[i].z??6;
  return info.bonds.filter(b=>(b.bo??1)===3).map(({atoms:[p,q]})=>z(p)===6?[p,q]:[q,p])
    .filter(([c,n])=>z(c)===6&&z(n)===7&&d[n]===1&&d[c]===2&&!info.atoms[c].chg&&!info.atoms[n].chg);
}
// the only charges accepted: isocyanides R-[N+]#[C-] and nitro groups
function isocyanidesOnly(info){
  const d=degrees(info),z=i=>info.atoms[i].z??6,pair=new Set();
  for(const {atoms:[p,q],bo} of info.bonds)if(bo===3)for(const [n,c] of [[p,q],[q,p]])
    if(z(n)===7&&info.atoms[n].chg===1&&d[n]===2&&z(c)===6&&info.atoms[c].chg===-1&&d[c]===1){pair.add(n);pair.add(c)}
  // nitro groups R-[N+](=O)[O-]
  for(let n=0;n<info.atoms.length;n++){
    if(z(n)!==7||info.atoms[n].chg!==1||d[n]!==3)continue;
    const os=info.bonds.filter(b=>b.atoms.includes(n)).map(b=>({o:b.atoms[0]===n?b.atoms[1]:b.atoms[0],bo:b.bo??1}))
      .filter(({o})=>z(o)===8&&d[o]===1);
    const minus=os.find(x=>x.bo===1&&info.atoms[x.o].chg===-1),dbl=os.find(x=>x.bo===2&&!info.atoms[x.o].chg);
    if(minus&&dbl){pair.add(n);pair.add(minus.o)}
  }
  return info.atoms.every((a,i)=>!a.chg||pair.has(i));
}
// R-C#N written as R-[N+]#[C-]: the C and N of each nitrile change places
function toIsocyanides(rd,mol,info){
  const block=mol.get_molblock().split('\n'),swap=nitriles(info);
  for(const [c,n] of swap){block[4+c]=block[4+c].slice(0,31)+'N  '+block[4+c].slice(34);block[4+n]=block[4+n].slice(0,31)+'C  '+block[4+n].slice(34)}
  const chg='M  CHG'+String(2*swap.length).padStart(3)+swap.map(([c,n])=>String(c+1).padStart(4)+'   1'+String(n+1).padStart(4)+'  -1').join('');
  block.splice(block.indexOf('M  END'),0,chg);
  let m;try{m=rd.get_mol(block.join('\n'));return m&&m.is_valid()?m.get_smiles():null}finally{m?.delete()}
}
// Stereocentres written with an explicit H in the recognized SMILES (an H drawn in the original), as indexes of the
// heavy atoms (removing hydrogens keeps the order of the other atoms)
function drawnHydrogens(rd,smi){
  let m;
  try{
    m=rd.get_mol(smi,JSON.stringify({removeHs:false}));if(!m)return [];
    const {atoms,bonds}=JSON.parse(m.get_json()).molecules[0],z=i=>atoms[i].z??6,heavy=[];let k=0;
    atoms.forEach((a,i)=>{heavy[i]=z(i)===1?-1:k++});
    const out=new Set();
    for(const {atoms:[p,q]} of bonds)for(const [h,c] of [[p,q],[q,p]])if(z(h)===1&&z(c)!==1&&atoms[c].stereo)out.add(heavy[c]);
    return [...out];
  }catch{return []}finally{m?.delete()}
}
// Label text as CDXML runs: the t of t-Bu in italics (ACS style), the rest as a formula with subscript digits.
function labelRuns(text,size){
  return text.split(/(?<![A-Za-z])(t)(?=-[A-Z])/).filter(x=>x).map((x,i,a)=>'<s font="3" size="'+size+'" face="'+(x==='t'&&a[i+1]?.startsWith('-')?2:96)+'">'+x+'</s>').join('');
}
function convert(rd,smi,seen=[]){
  const {main,hcl}=splitSalt(smi);
  let mol;
  try{
    mol=rd.get_mol(main);
    if(!mol||!mol.is_valid())fail('有効な構造を認識できませんでした。切り抜き方を変えてください。');
    const info=JSON.parse(mol.get_json()).molecules[0];
    // as many nitriles as NC/CN labels joined at N: all are isocyanides (with other nitriles, which one is which is not guessed)
    if(ISO_HINT&&nitriles(info).length===ISO_HINT){const iso=toIsocyanides(rd,mol,info);if(iso){const h=ISO_HINT;ISO_HINT=0;try{return convert(rd,iso+(hcl?'.Cl'.repeat(hcl):''),seen)}finally{ISO_HINT=h}}}
    // R atoms only for the generic groups read from labels (R, X, PG), each once
    const dummies=info.atoms.filter(a=>a.z===0).length,maps=[...main.matchAll(/\[\*:(\d+)\]/g)].map(m=>+m[1]);
    if(dummies&&(dummies!==maps.length||dummies!==GENERIC.size||!maps.every(n=>GENERIC.has(n))))fail('略号・可変基などの未対応の表記があります。構造式だけを切り抜いてください。');
    if(info.atoms.some(a=>a.isotope||a.nRad)||!isocyanidesOnly(info))fail('荷電種・同位体・ラジカルには未対応です。');
    const block=mol.get_molblock(), smiles=mol.get_smiles();
    const check=rd.get_mol(block);
    try{if(!check||check.get_smiles()!==smiles)fail('2D化で構造の一致を確認できませんでした。');}finally{check?.delete()}
    const groups=findGroups(rd,mol,seen),methyls=findMethyls(rd,mol,groups);
    return {...outputs(rd,block,mol,smiles,hcl,{groups,generic:new Map(GENERIC)}),block,rd,groups,methyls,drawnH:drawnHydrogens(rd,main)};
  }finally{mol?.delete()}
}
const cdxSide=p=>p==='Right'?'Left':p==='Left'?'Right':p;
function toXML(block,info,methyl=false,groups=[],plain=[],bold=[],persp=[],labs=null,dbl={},wavy=[],behind=[],generic=GENERIC){
  const lines=block.split('\n'), field=(s,i)=>Number(s.slice(i*3,i*3+3));
  const na=field(lines[3],0), nb=field(lines[3],1);
  if(!lines[3].includes('V2000')||na!==info.atoms.length||na<2||nb<1)fail('構造を確認できませんでした。');
  const atoms=info.atoms.map((a,i)=>{
    const row=lines[4+i],sym=row.slice(31,34).trim();
    if(!/^(C|O|N|S|F|Br|Cl|I|P|B|Si|H|Se|R)$/.test(sym)) fail('未対応の元素または略号が含まれています。');
    const gen=sym==='R'?generic.get(+row.slice(34).trim().split(/\s+/)[9]):null;if(sym==='R'&&!gen)fail('可変基の表記を確認できませんでした。');
    return {x:Number(row.slice(0,10)),y:-Number(row.slice(10,20)),sym,z:a.z??6,h:a.impHs??0,chg:a.chg||0,nei:[],generic:gen};
  });
  const bonds=lines.slice(4+na,4+na+nb).map(s=>{
    const [a,b,o,d]=[0,1,2,3].map(i=>field(s,i));
    if(![1,2,3].includes(o)||![0,1,6].includes(d))fail('未指定の立体結合など、保存できない結合が含まれています。');
    atoms[a-1].nei.push(atoms[b-1]);atoms[b-1].nei.push(atoms[a-1]);
    return {a,b,o,d};
  });
  const distance=bonds.map(({a,b})=>Math.hypot(atoms[a-1].x-atoms[b-1].x,atoms[a-1].y-atoms[b-1].y)).sort((a,b)=>a-b);
  const scale=14.4/distance[Math.floor(nb/2)], minX=Math.min(...atoms.map(a=>a.x)),minY=Math.min(...atoms.map(a=>a.y));
  if(!Number.isFinite(scale))fail('座標が不正です。');
  const pos=a=>[(40+(a.x-minX)*scale).toFixed(3),(40+(a.y-minY)*scale).toFixed(3)].join(' ');
  let xml='<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd">\n'+
  '<CDXML BondLength="14.4" BondSpacing="18" LineWidth="0.6" BoldWidth="2" MarginWidth="1.6" HashSpacing="2.5" ChainAngle="120" LabelFont="3" LabelSize="10" LabelFace="96" CaptionFont="3" CaptionSize="10">\n'+
  '<fonttable><font id="3" charset="iso-8859-1" name="Arial"/></fonttable>\n<page id="1"><fragment id="2">\n';
  const P=a=>[40+(a.x-minX)*scale,40+(a.y-minY)*scale];
  // Abbreviated groups: the first atom becomes a ChemDraw fragment node that keeps the full structure.
  const hidden=new Set(groups.flatMap(k=>k.atoms.slice(1))),head=new Map(groups.map(k=>[k.first,k]));
  const shown=bonds.filter(b=>!hidden.has(b.a-1)&&!hidden.has(b.b-1));
  // labs: labels as written in the drawing, by atom index (a methyl drawn as a line end has none)
  const drawnOf=a=>labs?.[atoms.indexOf(a)];
  // H on a ring or chain N (NH, OH is terminal): away from the bonds, above or below the symbol when that direction is
  // mostly vertical (N at the top or bottom of a ring), before the symbol (HN) when it points left, as usually drawn
  const awayOf=a=>{if(!a.h||a.z===6||a.nei.length<2)return null;let x=0,y=0;
    for(const o of a.nei){const l=Math.hypot(o.x-a.x,o.y-a.y)||1;x-=(o.x-a.x)/l;y-=(o.y-a.y)/l}
    return Math.hypot(x,y)<.3?null:{x,y}};
  const hposOf=a=>{const d=drawnOf(a);if(d)return d.hpos;const w=awayOf(a);return w&&Math.abs(w.y)>1.2*Math.abs(w.x)?(w.y>0?'below':'above'):undefined};
  const labelled=a=>a.chg?true:labs&&a.z===6?!!drawnOf(a):!(a.z===6&&!(methyl&&methyl!=='drawn'&&a.h===3&&a.nei.length===1));
  const textOf=(a,left)=>{const hs=a.h?'H'+(a.h===1?'':a.h):'',d=drawnOf(a);
    // a charge after the symbol, as typed in ChemDraw (N+, C-)
    if(a.chg)return (left?hs+a.sym:a.sym+hs)+(a.chg>0?'+':'-').repeat(Math.abs(a.chg));
    if(a.z===6&&d)return d.t==='Me'?'Me':left?'H3C':'CH3';
    return a.z===6&&methyl==='Me'?'Me':left?hs+a.sym:a.sym+hs};
  // Approximate Arial advance widths (pt at size 10); subscript digits are narrower.
  const width=(t,size)=>[...t].reduce((w,c)=>w+(/\d/.test(c)?3.9:/[a-z]/.test(c)?5.6:7.2),0)*size/10;
  const boxOf=(a,t,left,size)=>{const [x,y]=P(a),w=width(t,size),c=width(left?t.slice(-1):t[0],size)/2,h=size*.36;
    return left?[x+c-w,y-h,x+c,y+h]:[x-c,y-h,x-c+w,y+h]};
  const segHits=(b,[x0,y0,x1,y1])=>{const [p,q]=[P(atoms[b.a-1]),P(atoms[b.b-1])];
    for(let k=0;k<=12;k++){const t=k/12,x=p[0]+(q[0]-p[0])*t,y=p[1]+(q[1]-p[1])*t;if(x>x0-1&&x<x1+1&&y>y0-1&&y<y1+1)return true}return false};
  // Neighbouring labels as first placed (full text, default side), with a small margin.
  const cores=atoms.map((a,i)=>{if(hidden.has(i)||!labelled(a))return null;const l=a.nei.length===1&&a.nei[0].x>a.x+.1,hp=hposOf(a);
    // an H stacked above or below the symbol takes the line under or over it
    let [x0,y0,x1,y1]=hp&&a.h&&a.z!==6?boxOf(a,a.sym,false,10):boxOf(a,textOf(a,l),l,10);if(hp&&a.h&&a.z!==6){if(hp==='above')y0-=10;else y1+=10}
    return [x0-.8,y0-.8,x1+.8,y1+.8]});
  const overlaps=(i,box)=>{const a=atoms[i];let n=0;
    for(const b of shown)if(b.a-1!==i&&b.b-1!==i&&segHits(b,box))n++;
    atoms.forEach((o,j)=>{const c=cores[j];if(j!==i&&c&&!(c[2]<box[0]||c[0]>box[2]||c[3]<box[1]||c[1]>box[3]))n+=2});
    return n};
  // Two end labels on one atom that run into each other (two Me, Me and OH): they turn apart about that atom, a few
  // degrees at a time, until they clear (the drawing's labels are smaller than ACS labels). Other crowded labels keep
  // their place and may be set smaller below, as in many originals.
  {const sideOf=a=>{const d=drawnOf(a);let l=a.nei.length===1&&a.nei[0].x>a.x+.1;if(d&&a.h&&!d.hpos&&d.t!=='Me')l=/^H[0-9]?[A-Z]/.test(d.t);return l};
    const boxAt=i=>{const a=atoms[i],l=sideOf(a),b=boxOf(a,textOf(a,l),l,10);return [b[0]-1.6,b[1]-.8,b[2]+1.6,b[3]+.8]};
    const hit=(b,c)=>!(b[2]<c[0]||b[0]>c[2]||b[3]<c[1]||b[1]>c[3]);
    const end=i=>!hidden.has(i)&&!head.has(i)&&labelled(atoms[i])&&atoms[i].nei.length===1&&!drawnOf(atoms[i])?.hpos;
    const turn=(i,t)=>{const a=atoms[i],o=a.nei[0],dx=a.x-o.x,dy=a.y-o.y,c=Math.cos(t),s=Math.sin(t);a.x=o.x+c*dx-s*dy;a.y=o.y+s*dx+c*dy};
    for(let i=0;i<na;i++)for(let j=0;j<na;j++){if(i===j||!cores[i]||!cores[j]||!end(i))continue;
      if(!end(j)||atoms[j].nei[0]!==atoms[i].nei[0]||!hit(boxAt(i),boxAt(j)))continue;
      const a=atoms[i],b=atoms[j],o=a.nei[0],away=Math.sign((a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x))||1,x0=a.x,y0=a.y;
      const turnJ=end(j)&&b.nei[0]===o,xb=b.x,yb=b.y;let done=false;
      for(let k=1;k<=12&&!done;k++){a.x=x0;a.y=y0;b.x=xb;b.y=yb;const t=k*2.5*Math.PI/180;
        turn(i,-away*t);if(turnJ)turn(j,away*t);
        done=!hit(boxAt(i),boxAt(j))}
      if(!done){a.x=x0;a.y=y0;b.x=xb;b.y=yb}else{cores[i]=boxAt(i);if(turnJ)cores[j]=boxAt(j)}}}
  atoms.forEach((a,i)=>{
    const id=10+i;
    if(hidden.has(i))return;
    const k=head.get(i);
    if(k){
      const A=atoms[k.attach],left=A.x>a.x+.1,inner=100000+i*1000;
      let f='<n id="'+id+'" p="'+pos(a)+'" NodeType="Fragment"><fragment id="'+(inner)+'">\n';
      k.atoms.forEach((j,m)=>{const b=atoms[j];f+='<n id="'+(inner+1+m)+'" p="'+pos(b)+'"'+(b.z===6?'':' Element="'+b.z+'" NumHydrogens="'+b.h+'"')+(b.chg?' Charge="'+b.chg+'"':'')+'/>\n'});
      const ecp=inner+1+k.atoms.length,local=j=>inner+1+k.atoms.indexOf(j);
      f+='<n id="'+ecp+'" p="'+pos(A)+'" NodeType="ExternalConnectionPoint"/>\n<b id="'+(ecp+1)+'" B="'+ecp+'" E="'+local(i)+'"/>\n';
      bonds.forEach((b,m)=>{if(k.atoms.includes(b.a-1)&&k.atoms.includes(b.b-1))f+='<b id="'+(ecp+2+m)+'" B="'+local(b.a-1)+'" E="'+local(b.b-1)+'" Order="'+b.o+'"/>\n'});
      // the label as written in the drawing (NC above a bond, CN below it): the attached atom's symbol starts or ends it
      const dt=drawnOf(a)?.t,same=!!dt&&[...dt].sort().join('')===[...k.label].sort().join('')&&(dt.startsWith(a.sym)||dt.endsWith(a.sym));
      const right=same?!dt.startsWith(a.sym):left;
      xml+=f+'</fragment><t Justification="'+(right?'Right':'Left')+'">'+labelRuns(same?dt:left?k.rev:k.label,10)+'</t></n>\n';
      return;
    }
    // a generic group (R1, X, PG): its text as drawn, on the side away from its bond
    if(a.generic){const left=a.nei.length===1&&a.nei[0].x>a.x+.1;xml+='<n id="'+id+'" p="'+pos(a)+'" NodeType="GenericNickname" GenericNickname="'+a.generic+'"><t Justification="'+(left?'Right':'Left')+'">'+labelRuns(a.generic,10)+'</t></n>\n';return}
    if(!labelled(a)){xml+='<n id="'+id+'" p="'+pos(a)+'"/>\n';return}
    let left=a.nei.length===1 && a.nei[0].x>a.x+.1;
    const d=drawnOf(a),hs=a.h?'H'+(a.h===1?'':a.h):'';
    // H written above or below the atom symbol (NH with the H underneath)
    const hp=hposOf(a);
    if(hp&&a.h&&a.z!==6){xml+='<n id="'+id+'" p="'+pos(a)+'" Element="'+a.z+'" NumHydrogens="'+a.h+'" LabelDisplay="'+(hp==='above'?'Above':'Below')+'"><t Justification="Left"><s font="3" size="10" face="96">'+a.sym+hs+'</s></t></n>\n';return}
    // the side written in the drawing: HO and H3C with the H first, OH and CH3 with it last
    if(d&&a.h&&!d.hpos&&d.t!=='Me'){left=/^H[0-9]?[A-Z]/.test(d.t)}else
    if(!d&&awayOf(a)){left=awayOf(a).x<0}else
    // Select the side once, in the document, so the SVG never flips labels independently.
    if(a.h && a.nei.length===1 && Math.abs(a.nei[0].x-a.x)*scale<2){
      const crowd=sign=>atoms.reduce((n,b)=>{
        const dx=sign*(b.x-a.x)*scale,dy=Math.abs(b.y-a.y)*scale;
        return n+(dx>0&&dx<(a.h>1?19:15.5)&&dy<8.7?1:0);
      },0);
      if(crowd(-1)!==crowd(1))left=crowd(-1)<crowd(1);
      // Prefer the side whose label clears neighbouring bonds and labels.
      const here=overlaps(i,boxOf(a,textOf(a,left),left,10)),there=overlaps(i,boxOf(a,textOf(a,!left),!left,10));
      if(there<here)left=!left;
    }else if(a.h && a.nei.length===1 && Math.abs(a.nei[0].y-a.y)>Math.abs(a.nei[0].x-a.x)){
      // a steep bond leaves room on both sides: HO instead of OH when only that clears the neighbours (chairs)
      const here=overlaps(i,boxOf(a,textOf(a,left),left,10)),there=overlaps(i,boxOf(a,textOf(a,!left),!left,10));
      if(there<here)left=!left;
    }
    const label=textOf(a,left);
    // A label that still collides is set slightly smaller, as drawn in many originals.
    const size=a.h&&overlaps(i,boxOf(a,label,left,10))>0&&!overlaps(i,boxOf(a,label,left,8))?8:10;
    xml+='<n id="'+id+'" p="'+pos(a)+'" Element="'+a.z+'" NumHydrogens="'+a.h+'"'+(a.chg?' Charge="'+a.chg+'"':'')+'><t Justification="'+(left?'Right':'Left')+'"><s font="3" size="'+size+'" face="96">'+label+'</s></t></n>\n';
  });
  // ChemDraw places the second line of DoublePosition="Right" to the left of the bond from B to E as seen on the page
  // (y down), and "Left" to the right: the side seen on the page is written the other way round
  // Where the second line of a double bond goes when the drawing does not say: inside a ring; in a chain, on the side of
  // the substituent at a CH= end, also in CH=CH2 and CH=O (as ChemDraw places it); centred in C(R)=O, C(R)=CH2 and
  // between two disubstituted ends.
  const autoDbl=({a,b})=>{const A=atoms[a-1],B=atoms[b-1],ux=B.x-A.x,uy=B.y-A.y,sideOf=p=>Math.sign((p.y-A.y)*ux-(p.x-A.x)*uy);
    const q=[[A]],seen=new Set([A]);
    for(let k=0;k<q.length;k++){const path=q[k],last=path[path.length-1];
      for(const z of last.nei){if(last===A&&z===B||seen.has(z))continue;
        if(z===B){const s=Math.sign(path.reduce((t,p)=>t+(p.y-A.y)*ux-(p.x-A.x)*uy,0));return s>0?'Right':s<0?'Left':''}
        if(path.length<14){q.push(path.concat(z));seen.add(z)}}}
    const da=A.nei.length,db=B.nei.length;if(da<2&&db<2||da>2&&db>2||da<2&&db>2||db<2&&da>2)return '';
    const s=sideOf((da===2?A.nei.find(t=>t!==B):B.nei.find(t=>t!==A)));return s>0?'Right':s<0?'Left':''};
  // bonds drawn behind another one come first: ChemDraw draws a later bond over an earlier one, with a white margin where they cross
  const isBehind=({a,b})=>behind.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?1:0;
  bonds.map((x,i)=>[x,i]).sort((p,q)=>isBehind(q[0])-isBehind(p[0])).forEach(([{a,b,o,d},i])=>{
    if(hidden.has(a-1)||hidden.has(b-1))return;
    xml+='<b id="'+(10+na+i)+'" B="'+(9+a)+'" E="'+(9+b)+'" Order="'+o+'"'+(d&&!plain.includes(a-1)?' Display="'+(d===1?'WedgeBegin':'WedgedHashBegin')+'"':o===1&&persp.some(([p,q])=>p===a-1&&q===b-1)?' Display="WedgeBegin"':o===1&&persp.some(([p,q])=>p===b-1&&q===a-1)?' Display="WedgeEnd"':bold.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?' Display="Bold"':o===1&&wavy.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?' Display="Wavy"':'')+(o===2&&(dbl[i]||autoDbl({a,b}))?' DoublePosition="'+cdxSide(dbl[i]||autoDbl({a,b}))+'"':'')+'/>\n';
  });
  return xml+'</fragment></page></CDXML>\n';
}
function square(img,padding=0){
  const c=document.createElement('canvas'); c.width=c.height=384;
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  const scale=(384-2*padding)/Math.max(img.naturalWidth,img.naturalHeight);
  const w=scale*img.naturalWidth,h=scale*img.naturalHeight;
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,(384-w)/2,(384-h)/2,w,h);
  return c;
}

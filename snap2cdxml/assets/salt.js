'use strict';
// A disconnected, neutral "Cl" in SMILES denotes hydrogen chloride.
// Do not silently discard a component, guess protonation or modify a C-Cl bond.
function splitSalt(smi){
 const parts=smi.split('.');
 if(parts.length===1)return {main:smi,hcl:0};
 const hcl=parts.filter(s=>/^(?:Cl|\[ClH\]|\[H\]Cl|Cl\[H\])$/.test(s)).length;
 const main=parts.filter(s=>!/^(?:Cl|\[ClH\]|\[H\]Cl|Cl\[H\])$/.test(s));
 if(hcl<1||hcl>2||main.length!==1||!main[0])fail('複数成分のうち中性の本体に HCl が 1～2 分子付いた表記のみ対応しています。');
 return {main:main[0],hcl};
}
function saltXML(xml,count){
 if(!count)return xml;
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
function saltMOL(block,count){
 if(!count)return block;
 const {points,l}=parseBlock(block),k=points.length,bb=box(points);
 l[3]=String(k+count).padStart(3)+l[3].slice(3);
 const f=x=>x.toFixed(4).padStart(10);
 for(let i=0;i<count;i++)l.splice(4+k+i,0,f(bb.x+bb.w/2+4.3+i*3.2)+f(-bb.y)+'    0.0000 Cl  0  0  0  0  0  0  0  0  0  0  0  0');
 return l.join('\n');
}
function outputs(rd,block,mol,core,count,style={}){
 // generic groups (R, PG) as read for this candidate: a later reading replaces the shared map
 const generic=style.generic||GENERIC;
 const info=JSON.parse(mol.get_json()).molecules[0];
 const methyl=info.atoms.some(a=>(a.z??6)===6&&a.impHs===3);
 const sites=junctions(info,block);
 const draw=style.bridge&&sites.length?showJunctions(rd,block,core,info,sites,style.hdir):{block,added:0};
 const shown=labelGroups(style);
 const cdxml=saltXML(toXML(draw.block,info,style.me,shown,style.plain||[],style.bold||[],style.persp||[],style.me==='drawn'&&!draw.added?style.labs||{}:null,!draw.added?style.dbl||{}:{},!draw.added?style.wavy||[]:[],!draw.added?style.behind||[]:[],generic,style.bracket),count),molExport=saltMOL(genericMOL(sruMOL(supMOL(draw.block,shown),style.bracket),generic),count);
 let smiles=core;
 if(count){
  let a,b;
  try{
    a=rd.get_mol(molExport,JSON.stringify({removeHs:true}));b=rd.get_mol(core.replace(/\[\*:\d+\]/g,'*')+'.Cl'.repeat(count));
    if(!a||!b||a.get_smiles()!==b.get_smiles())fail('塩酸を含む構造の一致を確認できません。');
    smiles=a.get_smiles();
  }finally{a?.delete();b?.delete()}
 }
 // a repeat bracket: the atom in brackets and its label, as a CXSMILES note
 // (its index in the atom order of the SMILES written, which RDKit may have reordered)
 if(style.bracket){let at=style.bracket.atom,q,t;
  try{q=rd.get_mol(block);t=rd.get_mol(smiles);const m=q&&t?JSON.parse(t.get_substruct_match(q)||'{}'):{};if(m.atoms?.[at]!==undefined)at=m.atoms[at];else fail('括弧の位置を確認できません。')}
  finally{q?.delete();t?.delete()}
  smiles+=' |Sg:n:'+at+':'+style.bracket.label+':ht|'}
 const svg=acsPreview(cdxml);
 return {cdxml,svg,smiles,molExport,core,hcl:count,style,hasMe:methyl,bridges:sites.length,added:draw.added,abbrs:(style.groups||[]).length};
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

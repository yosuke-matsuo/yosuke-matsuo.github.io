'use strict';
// Measure distances to the nearest ink on a small, aspect-preserving raster.
function inkMap(img){
  const n=192,c=document.createElement("canvas");c.width=c.height=n;
  const ctx=c.getContext('2d',{willReadFrequently:true}),s=(n-8)/Math.max(img.naturalWidth,img.naturalHeight);
  const w=s*img.naturalWidth,h=s*img.naturalHeight;
  ctx.fillStyle='white';ctx.fillRect(0,0,n,n);ctx.imageSmoothingQuality='high';ctx.drawImage(img,(n-w)/2,(n-h)/2,w,h);
  const rgb=ctx.getImageData(0,0,n,n).data;
  const dist=new Float32Array(n*n).fill(999),xs=[],ys=[];
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
    const k=y*n+x;
    if(rgb[4*k]+rgb[4*k+1]+rgb[4*k+2]<625){dist[k]=0;xs.push(x);ys.push(y)}
  }
  if(xs.length<24)return null;
  const ink=xs.map((x,i)=>ys[i]*n+x);
  const sum=new Int32Array(n*n);
  for(let y=1;y<n;y++)for(let x=1;x<n;x++){
    const i=y*n+x;
    sum[i]=sum[i-1]+sum[i-n]-sum[i-n-1]+(dist[i]===0?1:0);
  }
  const range=a=>{a.sort((x,y)=>x-y);const j=Math.floor(.005*a.length);return [a[j],a[a.length-1-j]]};
  const [x0,x1]=range(xs),[y0,y1]=range(ys);
  for(let sign of [1,-1])for(let r=1;r<n-1;r++)for(let a=1;a<n-1;a++){
    let i=sign===1?r*n+a:n*n-1-(r*n+a);
    dist[i]=Math.min(dist[i],1+dist[i-sign],1+dist[i-sign*n],1.414+Math.min(dist[i-sign*n+1],dist[i-sign*n-1]));
  }
  const near=dist.map(d=>Math.exp(-.5*(d/2.2)**2));
  // The finer raster resolves pairs of close parallel strokes at carbonyls.
  const hi=n*4;
  c.width=c.height=hi;ctx.fillStyle='white';ctx.fillRect(0,0,hi,hi);
  ctx.drawImage(img,(n-w)*2,(n-h)*2,w*4,h*4);
  const fine=ctx.getImageData(0,0,hi,hi).data;
  return {n,near,dist,ink,sum,fine,iw:w,ih:h,x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,h:y1-y0};
}
function crowding(g){
  const {points:p,bonds,types,adj}=g;
  if(!bonds.length)return 0;
  const unit=bonds.reduce((s,[a,b])=>s+Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]),0)/bonds.length;
  const shown=types.map((t,i)=>t!=='C'&&t!=='H'&&t!=='');
  let pen=0;
  for(let i=0;i<p.length;i++)if(shown[i])for(let j=i+1;j<p.length;j++)
    if(shown[j]&&!adj[i].includes(j)&&Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1])<1.1*unit)pen+=.08;
  return Math.min(.3,pen);
}
// Pushes colliding heteroatom labels apart while 1-2 and 1-3 distances keep bond lengths and angles.
function relaxLabels(block){
  const g=parseBlock(block),{points,bonds,types,adj}=g,p=points.map(q=>q.slice());
  const unit=bonds.reduce((s,[a,b])=>s+Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]),0)/bonds.length;
  const pairs=[],weight=[];
  for(let i=0;i<p.length;i++){
    for(const j of adj[i])if(j>i){pairs.push([i,j]);weight.push(1)}
    for(let x=0;x<adj[i].length;x++)for(let y=x+1;y<adj[i].length;y++){pairs.push([adj[i][x],adj[i][y]]);weight.push(.35)}
  }
  const rest=pairs.map(([a,b])=>Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]));
  const shown=types.map(t=>t!=='C'&&t!=='H'&&t!=='');
  for(let it=0;it<400;it++){
    const f=p.map(()=>[0,0]);
    pairs.forEach(([a,b],k)=>{const dx=p[b][0]-p[a][0],dy=p[b][1]-p[a][1],d=Math.hypot(dx,dy)||1e-6,e=(d-rest[k])/d*.5*weight[k];
      f[a][0]+=dx*e;f[a][1]+=dy*e;f[b][0]-=dx*e;f[b][1]-=dy*e});
    for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
      const want=shown[i]&&shown[j]?1.4*unit:.8*unit,dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],d=Math.hypot(dx,dy)||1e-6;
      if(d<want&&!adj[i].includes(j)){const e=(want-d)/d*.4;f[i][0]-=dx*e;f[i][1]-=dy*e;f[j][0]+=dx*e;f[j][1]+=dy*e}
    }
    for(let i=0;i<p.length;i++){p[i][0]+=f[i][0]*.5;p[i][1]+=f[i][1]*.5}
  }
  return coordsToBlock(g,p);
}
function parseBlock(block){
  const l=block.split('\n'),n=+l[3].slice(0,3),m=+l[3].slice(3,6);
  const points=l.slice(4,4+n).map(s=>[+s.slice(0,10),-s.slice(10,20)]);
  const bonds=l.slice(4+n,4+n+m).map(s=>[+s.slice(0,3)-1,+s.slice(3,6)-1]);
  const types=l.slice(4,4+n).map(s=>s.slice(31,34).trim());
  const order=l.slice(4+n,4+n+m).map(s=>+s.slice(6,9));
  const adj=points.map(()=>[]);
  bonds.forEach(([a,b])=>{adj[a].push(b);adj[b].push(a)});
  return {l,points,bonds,types,order,adj};
}
// SMILES without explicit hydrogens (a traced chair can keep the drawn H atoms)
function heavySmiles(rd,m){const s=m.get_smiles();if(!s.includes('[H'))return s;const h=rd.get_mol(s);try{const out=h?h.get_smiles():s;
 // (RDKit turns E into Z when it takes away the drawn H of a C=C in a large ring: there the coordinates tell)
 if(/[/\\]/.test(out)&&/\[H\]/.test(s)&&m.has_coords?.()){const flat=x=>x.replace(/[/\\]/g,'');let q;try{q=rd.get_mol(m.get_molblock(),JSON.stringify({removeHs:true}));const v=q?.is_valid()?q.get_smiles():'';if(v&&v!==out){const f=x=>{let z;try{z=rd.get_mol(flat(x));return z?.get_smiles()}finally{z?.delete()}};if(f(v)===f(out))return v}}catch{}finally{q?.delete()}}
 return out}finally{h?.delete()}}
// The block with an explicit H on each listed stereocentre, placed in the widest gap between its bonds; RDKit then
// draws the wedges again (it prefers the bonds to H). The block is returned unchanged if the configuration differs.
function withDrawnH(rd,block,list){
 const g=parseBlock(block),n=g.points.length,P=g.points;
 if(!list?.length||g.types.includes('H'))return block;
 const bl=typical(g),add=[];
 for(const item of list){
   const i=item.i??item;
   if(i>=n||g.adj[i].length!==3||add.some(a=>a.i===i))continue;
   const ang=g.adj[i].map(j=>Math.atan2(P[j][1]-P[i][1],P[j][0]-P[i][0])).sort((a,b)=>a-b);
   const gaps=ang.map((a,k)=>{const b=k+1<ang.length?ang[k+1]:ang[0]+2*Math.PI;return {mid:(a+b)/2,size:b-a}}).sort((a,b)=>b.size-a.size);
   // the direction of the H in the original comes first
   if(item.dir)gaps.unshift({mid:Math.atan2(item.dir[1],item.dir[0])});
   for(const {mid} of gaps){
     const q=[P[i][0]+.75*bl*Math.cos(mid),P[i][1]+.75*bl*Math.sin(mid)];
     if(P.concat(add.map(a=>a.q)).every((p,j)=>j===i||length2d(p,q)>.6*bl)){add.push({i,q});break}
   }
 }
 if(!add.length)return block;
 const l=g.l,m=g.bonds.length,f=x=>x.toFixed(4).padStart(10),f3=v=>String(v).padStart(3);
 const atoms=l.slice(4,4+n).concat(add.map(({q})=>f(q[0])+f(-q[1])+'    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0'));
 // a centre with an added H takes its wedge on the bond to H (wedge or hash, whichever keeps the configuration)
 const centres=new Set(add.map(a=>a.i+1));
 const heavyBonds=l.slice(4+n,4+n+m).map(s=>centres.has(Number(s.slice(0,3)))?s.slice(0,9)+'  0'+s.slice(12):s);
 let ref,rm;
 try{rm=rd.get_mol(block);if(!rm)return block;ref=heavySmiles(rd,rm)}catch{return block}finally{rm?.delete()}
 const tries=[null];for(let k=0;k<Math.min(1<<add.length,16);k++)tries.push(k);
 for(const k of tries){
   const bonds=(k===null?l.slice(4+n,4+n+m):heavyBonds).concat(add.map(({i},j)=>f3(i+1)+f3(n+j+1)+'  1'+f3(k===null?0:(k>>j)&1?6:1)));
   const text=[l[0],l[1],l[2],f3(n+add.length)+f3(m+add.length)+l[3].slice(6),...atoms,...bonds,'M  END'].join('\n');
   let h,a;
   try{
     h=rd.get_mol(text,JSON.stringify({removeHs:false}));const out=h?.get_molblock();
     a=out&&rd.get_mol(out);
     if(a&&heavySmiles(rd,a)===ref&&parseBlock(out).types.filter(t=>t==='H').length===add.length)return out;
   }catch{}finally{h?.delete();a?.delete()}
 }
 return block;
}
// H labels of the traced drawing beside a stereocentre of the posed candidate (one without a drawn H atom), with the
// direction from the atom to the label. Trace coordinates are mapped onto the 192-pixel ink raster of the registration.
function labelHydrogens(r,traced){
 const pose=r.poses[0];
 if(!traced?.labels||!traced.W||!pose?.points||pose.score<.55)return [];
 const n=192,s=(n-8)/Math.max(traced.W,traced.H),ox=(n-s*traced.W)/2,oy=(n-s*traced.H)/2;
 const P=pose.points,g=parseBlock(r.block);
 if(g.points.length!==P.length)return [];
 const bl=typical({points:P,bonds:g.bonds});
 let stereo=[],m;
 try{m=r.rd.get_mol(r.block);stereo=JSON.parse(m.get_json()).molecules[0].atoms.map((a,i)=>!!a.stereo&&a.impHs===1&&!a.chg&&g.adj[i].length===3&&g.types[i]==='C')}catch{return []}finally{m?.delete()}
 const out=[],read=r.drawnH||[];
 for(const lab of traced.labels){
   if(lab.text!=='H'||!lab.boxes?.length)continue;
   const b=lab.boxes[0],q=[ox+s*(b.x+b.w/2),oy+s*(b.y+b.h/2)];
   // an H touching other letters belongs to them (NH written over two lines, a split HO)
   const gap=(a0,a1,b0,b1)=>Math.max(a0,b0)-Math.min(a1,b1);
   if(traced.labels.some(o=>o!==lab&&o.boxes?.some(c=>{const gx=gap(b.x,b.x+b.w,c.x,c.x+c.w),gy=gap(b.y,b.y+b.h,c.y,c.y+c.h);
     return gy<0&&gx<.25*b.h||/^N$/.test(o.text)&&gx<0&&gy<.6*b.h})))continue;
   // the H may be written beside the centre or at the end of a short bond from it; a centre with a bond toward the
   // label (the label sits along that bond) is less likely its centre
   const along=i=>g.adj[i].some(j=>{const u=[P[j][0]-P[i][0],P[j][1]-P[i][1]],v=[q[0]-P[i][0],q[1]-P[i][1]];
     return (u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v)||1)>Math.cos(Math.PI/7)});
   // a centre the reading wrote with [H] is preferred when the label is about as near to it
   let best=-1,d0=Infinity;P.forEach((p,i)=>{const d=length2d(p,q),w=d*(read.includes(i)?.75:1)*(along(i)?1.5:1);if(stereo[i]&&!out.some(o=>o.i===i)&&d<=1.4*bl&&w<d0){d0=w;best=i}});
   if(best<0)continue;
   out.push({i:best,dir:[q[0]-P[best][0],q[1]-P[best][1]]});
 }
 return out;
}
// H atoms drawn on stereocentres in the original are shown again: the H written in the traced drawing, or without a
// trace the H the reading wrote as atoms.
function addDrawnH(r,traced){
 try{const list=traced?.labels?labelHydrogens(r,traced):r.drawnH||[];if(list.length){const b=withDrawnH(r.rd,r.block,list);if(b!==r.block)applyPose(r,b,0)}}catch{}
}
function applyPose(r,base,deg){
 const {l,points}=parseBlock(base),rad=deg*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 function number(x){return x.toFixed(4).padStart(10)}
 for(let i=0;i<points.length;i++){
   const [x,y]=points[i];
   l[i+4]=number(x*c-y*s)+number(-x*s-y*c)+l[i+4].slice(20);
 }
 const block=l.join('\n'),m=r.rd.get_mol(block);
 try{
   if(!m||heavySmiles(r.rd,m)!==r.core&&!(typeof sameMol==='function'&&sameMol(r.rd,block,r.core,r.style?.generic||undefined)))throw Error('配置変更後の立体化学を確認できません。');
   const out=outputs(r.rd,block,m,r.core,r.hcl,r.style);
   Object.assign(r,{...out,block,degree:deg,base});
 }finally{m?.delete()}
}
const wrapAngle=a=>((a+540)%360)-180;
const length2d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
function typical(g){return median(g.bonds.map(([a,b])=>length2d(g.points[a],g.points[b])))}
function coordsToBlock(g,pts,reverse=new Set()){
 const lines=g.l.slice(),f=x=>x.toFixed(4).padStart(10);
 pts.forEach(([x,y],i)=>{lines[4+i]=f(x)+f(-y)+lines[4+i].slice(20)});
 // Reflecting the local drawing reverses the projected stereocentre. Swap its outgoing wedges too.
 g.bonds.forEach(([a,b],i)=>{
   if(!reverse.has(a))return;
   const k=4+pts.length+i,s=lines[k],v=+s.slice(9,12);
   if(v===1||v===6)lines[k]=s.slice(0,9)+(v===1?'  6':'  1')+s.slice(12);
 });
 return lines.join('\n');
}
function safeGeometry(g,p,unit){
 const side=(a,b,x)=>(b[0]-a[0])*(x[1]-a[1])-(b[1]-a[1])*(x[0]-a[0]);
 for(let i=0;i<p.length;i++)for(let j=0;j<i;j++)if(length2d(p[i],p[j])<.52*unit)return false;
 for(let i=0;i<g.bonds.length;i++){
  const [a,b]=g.bonds[i],x=p[a],y=p[b],len=length2d(x,y);
  if(len<unit*.62||len>unit*1.4)return false;
  for(let k=0;k<p.length;k++)if(k!==a&&k!==b){
    const v=p[k];
    if(Math.abs(side(x,y,v))<.23*unit*len && (v[0]-x[0])*(v[0]-y[0])+(v[1]-x[1])*(v[1]-y[1])<0)return false;
  }
  for(let j=0;j<i;j++){
   const [c,d]=g.bonds[j];if([a,b].includes(c)||[a,b].includes(d))continue;
   if(side(x,y,p[c])*side(x,y,p[d])<0&&side(p[c],p[d],x)*side(p[c],p[d],y)<0)return false;
  }
 }
 return true;
}
function rotors(g){
 const edges=[];
 g.bonds.forEach(([a,b],i)=>{
  if(g.order[i]!==1||g.adj[a].length<2||g.adj[b].length<2)return;
  const part=new Set([b]);
  for(const v of part)for(const u of g.adj[v])if(!(v===b&&u===a))part.add(u);
  if(part.has(a))return;
  const other=new Set(g.points.map((_,j)=>j).filter(j=>!part.has(j)));
  edges.push({a,b,part:part.size<=other.size?part:other});
 });
 return edges.sort((a,b)=>b.part.size-a.part.size);
}
function layouts(block){
 const g=parseBlock(block),size=g.points.length,unit=typical(g),seen=new Set(),blocks=[];
 const edits=rotors(g).slice(0,size<34?10:size<68?6:2);
 function produce(seq,swap){
   let pts=g.points.slice(),flip=new Set();
   for(const {a,b,part} of seq){
     const [ax,ay]=pts[a],dx=pts[b][0]-ax,dy=pts[b][1]-ay;
     for(const i of part){
       const [x,y]=pts[i],t=((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy);
       pts[i]=[2*(ax+dx*t)-x,2*(ay+dy*t)-y];
       if(flip.has(i))flip.delete(i);else flip.add(i);
     }
   }
   if(swap)pts=pts.map(([x,y],i)=>{if(flip.has(i))flip.delete(i);else flip.add(i);return [-x,y]});
   if(seq.length&&!safeGeometry(g,pts,unit))return;
   const key=pts.map(([x,y])=>Math.round(100*x)+','+Math.round(100*y)).join('|');
   if(seen.has(key))return;seen.add(key);
   blocks.push({block:coordsToBlock(g,pts,flip),method:seq.length?'branch':swap?'reproject':'rigid'});
 }
 for(const swap of [false,true]){
   produce([],swap);
   for(const e of edits)produce([e],swap);
   if(size<36)for(let i=0;i<Math.min(edits.length,4);i++)for(let j=0;j<i;j++)produce([edits[i],edits[j]],swap);
 }
 return blocks;
}
function box(p){
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const [x,y] of p){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
 return {x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t};
}
function project(points,f){
 const angle=f.angle*Math.PI/180,c=Math.cos(angle)*f.scale,s=Math.sin(angle)*f.scale;
 const p=points.map(([x,y])=>[x*c-y*s,x*s+y*c]),bb=box(p);
 return p.map(([x,y])=>[x+f.x-bb.x,y+f.y-bb.y]);
}
// Bidirectional fit. The first term follows the centre lines; the second checks
// whether the reference strokes and atom labels are explained by this layout.
function coverage(g,points,target){
 const n=target.n,mask=new Uint8Array(n*n),unit=typical({points,bonds:g.bonds});
 function mark(x,y,rad){
   for(let v=Math.max(0,Math.ceil(y-rad));v<=Math.min(n-1,y+rad);v++){
     const half=Math.sqrt(Math.max(0,rad*rad-(y-v)**2));
     const x0=Math.max(0,Math.ceil(x-half)),x1=Math.min(n-1,Math.floor(x+half));
     if(x1>=x0)mask.fill(1,v*n+x0,v*n+x1+1);
   }
 }
 let contrast=0,labels=0;
 points.forEach(([x,y],i)=>{
  const het=g.types[i]!=='C',end=g.adj[i].length===1;
  // A collapsed abbreviation ("A" plus its length) is a text label running away from its bond.
  const text=/^A\d/.test(g.types[i])?+g.types[i].slice(1):0;
  if(text){const side=g.adj[i].length&&points[g.adj[i][0]][0]>x+.1*unit?-1:1;
    for(let k=0;k<text;k++)mark(x+side*k*.45*unit,y,Math.max(3.5,.3*unit))}
  else if(het)mark(x,y,Math.max(3.5,(end?.37:.24)*unit));
  if(!het&&!end)return;
  const q=Math.max(2,Math.round(unit*.18)),cl=v=>Math.max(0,Math.min(n-1,Math.round(v)));
  const l=cl(x-q),r=cl(x+q),t=cl(y-q),b=cl(y+q),h=target.sum;
  const amount=h[b*n+r]-h[t*n+r]-h[b*n+l]+h[t*n+l];
  const density=amount/(4*q*q);
  contrast+=het?Math.min(1,density*4.7):1-Math.min(1,density*3.6);labels++;
 });
 g.bonds.forEach(([a,b],j)=>{
   const [x,y]=points[a],[u,v]=points[b];
   const width=Math.max(2.35,unit*(g.order[j]===1?.075:.14));
   const count=Math.ceil(length2d(points[a],points[b])/2);
   for(let i=0;i<=count;i++)mark(x+(u-x)*i/count,y+(v-y)*i/count,width);
 });
 let hit=0;for(const k of target.ink)hit+=mask[k];
 return {ink:hit/target.ink.length,density:labels?contrast/labels:.5};
}
function doubleScore(g,p,target){
 const width=target.n*4,data=target.fine;
 let total=0,count=0;
 for(let i=0;i<g.bonds.length;i++){
   let [a,b]=g.bonds[i];
   if(g.order[i]!==2)continue;
   const inner=g.adj[a].length>1&&g.adj[b].length>1;
   // Aromatic Kekulé alternatives should not decide the orientation.
   if(inner){
    const conjugated=v=>g.adj[v].some(q=>q!==a&&q!==b&&g.bonds.some(([r,s],k)=>g.order[k]===2&&(q===r||q===s)));
    if(conjugated(a)&&conjugated(b))continue;
   }
   if(g.adj[a].length===1)[a,b]=[b,a];
   const [x,y]=p[a],dx=p[b][0]-x,dy=p[b][1]-y,len=Math.hypot(dx,dy);
   if(len<8)continue;
   let good=0;
   for(let t=0;t<7;t++){
     const z=.29+.065*t,cx=4*(x+z*dx),cy=4*(y+z*dy);
     let gap=0,ink=false,num=0;
     for(let m=-Math.ceil(1.02*len);m<=1.02*len;m++){
       const u=Math.floor(cx+dy*m/len),v=Math.floor(cy-dx*m/len),j=(v*width+u)*4;
       const black=u>=0&&v>=0&&u<width&&v<width&&data[j]+data[j+1]+data[j+2]<530;
       if(black&&!ink&&(num===0||gap>=Math.max(1,len*.09)))num++;
       gap=black?0:gap+1;ink=black;
     }
     if(num===2)good++;
   }
   total+=good/7;count++;
 }
 return count?total/count:null;
}
// the fit of a block to a drawing depends on nothing else: the same block met again (from another seed or label set) is not fitted twice
const registered=new WeakMap();
// (near: the direction in which the structure lies in the drawing, when it is known; only the angles about it are tried)
function register(block,target,quick=false,near=null){
 let done=registered.get(target);if(!done)registered.set(target,done=new Map());
 const key=(quick?'q':'f')+(near??'')+block;if(!done.has(key))done.set(key,registerOnce(block,target,quick,near));
 return {...done.get(key)};
}
// the closeness map with a margin of zeros around it (its outermost points count as outside, as in score below), so that whole-pixel
// moves of up to 8 need no test of the edges
const padded=new WeakMap(),PAD=20;
function padOf(target){
 let m=padded.get(target);if(m)return m;
 const {n,near}=target,N=n+2*PAD;m=new near.constructor(N*N);
 for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++)m[(y+PAD)*N+x+PAD]=near[y*n+x];
 padded.set(target,m);return m;
}
// (given up once the places left over cannot bring the sum up to need: no place counts more than 1)
const sumAt=(map,at,len,move,need)=>{let total=0,i=0;while(i<len){const end=Math.min(len,i+24);for(;i<end;i++)total+=map[at[i]+move];if(total+len-i<need)return -Infinity}return total};
// The angle that turns block onto the same atoms at other places (at: the atom of the pose for each atom of the block; in both, y down)
function angleTo(block,pose,at){
 const p=parseBlock(block).points,q=parseBlock(pose).points,k=p.map((_,i)=>at?at[i]:i),I=p.map((_,i)=>i).filter(i=>q[k[i]]);if(I.length<3)return null;
 const mid=(l,f)=>[0,1].map(c=>I.reduce((v,i)=>v+l[f(i)][c],0)/I.length),[a,b]=mid(p,i=>i),[u,v]=mid(q,i=>k[i]);let c=0,s=0;
 for(const i of I){const x=p[i][0]-a,y=p[i][1]-b,X=q[k[i]][0]-u,Y=q[k[i]][1]-v;c+=x*X+y*Y;s+=x*Y-y*X}
 return Math.hypot(c,s)?Math.round(Math.atan2(s,c)*180/Math.PI):null;
}
function registerOnce(block,target,quick,near0=null){
 const g=parseBlock(block),{points,bonds}=g,{n,near}=target;
 const pts=[];
 const steps=quick?3:6;
 for(const [a,b] of bonds){
   const [x,y]=points[a],[u,v]=points[b];
   for(let t=1;t<=steps;t++){
    const f=t/(steps+1);pts.push([x+(u-x)*f,y+(v-y)*f]);
   }
 }
 const stride=Math.max(1,Math.ceil(pts.length/(quick?72:220))),samples=pts.filter((_,i)=>i%stride===0);
 const len=samples.length,rx=new Float32Array(len),ry=new Float32Array(len),at=new Int32Array(len),map=padOf(target),N=n+2*PAD,edge=v=>v<-9?-9:v>n+8?n+8:v;
 function orient(angle){
    const cs=Math.cos(Math.PI*angle/180),sn=Math.sin(Math.PI*angle/180);
    const bb=box(points.map(([x,y])=>[x*cs-y*sn,x*sn+y*cs]));
    for(let i=0;i<len;i++){
      const [x,y]=samples[i];
      rx[i]=x*cs-y*sn-bb.x;ry[i]=x*sn+y*cs-bb.y;
    }
    return (bb.w*target.w+bb.h*target.h)/(bb.w*bb.w+bb.h*bb.h);
 }
 function score(scale,x0,y0,least){
   let total=0;const need=least*len-1e-6;
   // (v+.5)|0 rounds as Math.round for every place inside the grid (a negative value is outside either way)
   for(let i=0;i<len;){const end=Math.min(len,i+24);
     for(;i<end;i++){const x=(rx[i]*scale+x0+.5)|0,y=(ry[i]*scale+y0+.5)|0;
       if(x>0&&x<n-1&&y>0&&y<n-1)total+=near[y*n+x]}
     if(total+len-i<need)return -Infinity}
   return total/len;
 }
 const best=[],moves=quick?[-5,0,5]:[-8,-4,0,4,8],scales=quick?[.89,.985]:[.82,.91,.99,1.05];
 // (only the best few angles are followed up: one that falls short of those found so far is not worked out to the end)
 const keep=near0!==null?2:quick?3:9,top=[];
 for(let angle=-180;angle<180;angle+=quick?8:5){
   if(near0!==null&&Math.abs(((angle-near0)%360+540)%360-180)>13)continue;
   const base=orient(angle);let current={value:-1};const floor=top.length<keep?-1:top[keep-1];
   // the moves are whole pixels: each sample is rounded once per scale and moved by whole steps
   for(const f of scales){const scale=base*f;
     for(let i=0;i<len;i++)at[i]=(edge(Math.floor(ry[i]*scale+target.y+.5))+PAD)*N+edge(Math.floor(rx[i]*scale+target.x+.5))+PAD;
     for(const dx of moves)for(const dy of moves){
       const value=sumAt(map,at,len,dy*N+dx,Math.max(current.value,floor)*len-1e-6)/len;
       if(value>current.value)current={angle,scale,x:target.x+dx,y:target.y+dy,value};
     }
   }
   best.push(current);top.push(current.value);top.sort((a,b)=>b-a);
 }
 const choices=best.sort((a,b)=>b.value-a.value).slice(0,keep);
 const stages=quick?[[3,.045,2],[1,.02,1]]:[[2,.04,2],[1,.02,1],[1,.008,.5],[.5,.004,.3]];
 for(let k=0;k<choices.length;k++){
   for(const [da,ds,dd] of stages){
     const b=choices[k];
     for(let j=-1;j<=1;j++){
       const angle=b.angle+j*da;orient(angle);
       for(let m=-1;m<=1;m++)for(let a=-1;a<=1;a++)for(let d=-1;d<=1;d++){
         const scale=b.scale*(1+ds*m),x=b.x+a*dd,y=b.y+d*dd,value=score(scale,x,y,choices[k].value);
         if(value>choices[k].value)choices[k]={angle,scale,x,y,value};
       }
     }
   }
   const f=choices[k],cv=coverage(g,project(points,f),target);
   const db=doubleScore(g,project(points,f),target);
   f.db=db;f.score=f.value*.49+cv.ink*.39+cv.density*.12;
   if(db!==null)f.score=f.score*.925+db*.075;
 }
 return choices.sort((a,b)=>b.score-a.score)[0];
}
// Score projected points with the same terms as register, without searching the pose.
function scorePoints(g,pts,target){
 const {n,near}=target;let total=0,count=0;
 for(const [a,b] of g.bonds)for(let t=1;t<=6;t++){
   const f=t/7,x=Math.round(pts[a][0]+(pts[b][0]-pts[a][0])*f),y=Math.round(pts[a][1]+(pts[b][1]-pts[a][1])*f);
   total+=x>0&&x<n-1&&y>0&&y<n-1?near[y*n+x]:0;count++;
 }
 const cv=coverage(g,pts,target),db=doubleScore(g,pts,target),score=(count?total/count:0)*.49+cv.ink*.39+cv.density*.12;
 return db===null?score:score*.925+db*.075;
}
// Turn acyclic branches about their attachment atom when the original draws them at other angles.
function swing(g,start,target){
 const unit=typical({points:start,bonds:g.bonds}),{n,near}=target,p=start.map(a=>a.slice());
 const at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>0&&x<n-1&&y>0&&y<n-1?near[y*n+x]:0};
 const edges=rotors(g).filter(e=>e.part.size<=g.points.length/2);
 for(let round=0;round<2;round++)for(const e of edges){
   const pivot=e.part.has(e.b)?e.a:e.b,part=[...e.part],inside=new Set(part);
   const touched=g.bonds.filter(([a,b])=>inside.has(a)||inside.has(b));
   const cost=q=>{let c=0;
     for(const [a,b] of touched){const A=q(a),B=q(b);for(let t=1;t<=6;t++){const f=t/7;c+=1-at(A[0]+(B[0]-A[0])*f,A[1]+(B[1]-A[1])*f)}}
     for(const i of part)if(/^A\d/.test(g.types[i])){const A=q(i);c+=3*(1-at(A[0],A[1]))}
     return c};
   const turn=th=>{const cs=Math.cos(th),sn=Math.sin(th),[ox,oy]=p[pivot];
     const moved=new Map(part.map(i=>{const x=p[i][0]-ox,y=p[i][1]-oy;return [i,[ox+x*cs-y*sn,oy+x*sn+y*cs]]}));
     return i=>moved.get(i)||p[i]};
   const base=cost(i=>p[i]);let best=null,low=base*.95;
   for(let d=-90;d<=90;d+=10){
     if(!d)continue;
     const q=turn(d*Math.PI/180),c=cost(q);
     if(c>=low)continue;
     let clear=true;
     for(const i of part)for(let j=0;j<p.length&&clear;j++)if(!inside.has(j)&&j!==pivot&&length2d(q(i),p[j])<.55*unit)clear=false;
     if(clear){best=q;low=c}
   }
   if(best)for(const i of part)p[i]=best(i);
 }
 return p;
}
// Move nearby nodes only when there is strong line evidence. Keep 1-2 lengths
// and 1-3 distances (angles) close to the clean depiction.
function refine(g,start,target){
 const unit=typical({points:start,bonds:g.bonds}),{n,dist}=target;
 if(unit<8||unit>95)return start;
 const p=start.map(a=>a.slice());
 const adj=g.adj,rest=adj.map((v,i)=>[...new Set(v.flatMap(j=>adj[j]))].filter(j=>i!==j&&!v.includes(j)));
 function sample(x,y){
   const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j;
   if(i<1||j<1||i>=n-2||j>=n-2)return 10;
   const k=j*n+i;
   return (dist[k]*(1-s)+dist[k+1]*s)*(1-t)+(dist[k+n]*(1-s)+dist[k+n+1]*s)*t;
 }
 function energy(i,z){
   let e=1.6*(length2d(z,start[i])/unit)**2;
   for(const j of adj[i]){
     const other=p[j],d0=length2d(start[i],start[j]);
     const delta=(length2d(z,other)-d0)/unit;
     e+=5*delta*delta;
     for(let t=0;t<7;t++){
       const f=.185+.105*t;
       let d=sample(z[0]*(1-f)+other[0]*f,z[1]*(1-f)+other[1]*f);
       e+=Math.min(1,(d/Math.max(2.6,unit*.118))**2)/7;
     }
   }
   for(const j of rest[i])e+=1.7*((length2d(z,p[j])-length2d(start[i],start[j]))/unit)**2;
   return e;
 }
 for(const step of [.075,.05,.035,.018,.012,.006]){
   for(let i=0;i<p.length;i++){
     let best=p[i],cost=energy(i,p[i]);
     for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
       if(!x&&!y)continue;
       const z=[p[i][0]+x*unit*step,p[i][1]+y*unit*step];
       if(length2d(z,start[i])>.23*unit)continue;
       const e=energy(i,z);
       if(e+.0001<cost){best=z;cost=e}
     }
     p[i]=best;
   }
 }
 let before=0,after=0;
 for(let i=0;i<p.length;i++){after+=energy(i,p[i])}
 const out=p.map(a=>a.slice());
 for(let i=0;i<p.length;i++)p[i]=start[i];
 for(let i=0;i<p.length;i++)before+=energy(i,start[i]);
 if(before-after<.022*g.bonds.length)return start;
 // A small amount of spring relaxation prevents waviness on regular rings.
 for(let t=0;t<20;t++){
   for(const [a,b] of g.bonds){
    const d=length2d(out[a],out[b])||1;
    const k=.39*(d-length2d(start[a],start[b]))/d;
    for(let j=0;j<2;j++){
     const offset=k*(out[b][j]-out[a][j]);
     out[a][j]+=offset;out[b][j]-=offset;
    }
   }
 }
 return safeGeometry(g,out,unit)?out:start;
}
function unproject(g,points){
 const unit=typical({points,bonds:g.bonds}),factor=1.5/unit;
 return coordsToBlock(g,points.map(([x,y])=>[(x-96)*factor,(y-96)*factor]));
}
// A regular layout fitted to the drawing is turned by up to 8 degrees so that its bonds lie on the 30-degree grid of the
// page (rings with vertical or horizontal edges, a substituent straight up), as most structures are drawn; a layout whose
// bonds do not share one grid is left as fitted.
function level(g,points){
  let c=0,s=0,n=0;
  for(const [a,b] of g.bonds){const t=Math.atan2(points[b][1]-points[a][1],points[b][0]-points[a][0])*12;c+=Math.cos(t);s+=Math.sin(t);n++}
  if(!n||Math.hypot(c,s)<.8*n)return points;
  const d=-Math.atan2(s,c)/12;if(Math.abs(d)<1e-4||Math.abs(d)>8*Math.PI/180)return points;
  const m=points.reduce((v,p)=>[v[0]+p[0]/points.length,v[1]+p[1]/points.length],[0,0]),co=Math.cos(d),si=Math.sin(d);
  return points.map(([x,y])=>[m[0]+co*(x-m[0])-si*(y-m[1]),m[1]+si*(x-m[0])+co*(y-m[1])]);
}
function matchDrawing(r,target,pose=null){
 r.original=r.block;r.base=r.block;r.degree=0;r.poses=[];r.target=target;
 if(!target)return;
 const seeds=[r.block];
 let m;
 try{
  // a fresh layout keeps the atom order of the block, so that group atom indexes stay valid
  m=r.rd.get_mol(r.block);
  if(m.set_new_coords(true)){const b=m.get_molblock();if(heavySmiles(r.rd,m)===r.core)seeds.push(b)}
 }catch{}finally{m?.delete()}
 let relaxed=null;
 for(const seed of seeds.slice()){const g=parseBlock(seed);if(crowding(g)>0){try{const b=relaxLabels(seed);if(crowding(parseBlock(b))<crowding(g)){seeds.push(b);if(seed===r.block)relaxed=b}}catch{}}}
 const entries=seeds.map(block=>({block}));
 // Groups drawn as text labels (OAc, CO2Me, Ph ...) are tried as single labelled nodes.
 const groups=r.groups||[];
 for(const seed of seeds){
   const tries=groupSubsets(groups,r.methyls||[]).map(set=>{const c=collapseBlock(seed,set);
     return {block:c.block,abbr:{seed,keep:c.keep,set},quick:register(c.block,target,true,pose&&angleTo(c.block,pose,c.keep)).score}});
   for(const t of tries.sort((x,y)=>y.quick-x.quick).slice(0,4))entries.push({block:t.block,abbr:t.abbr});
 }
 // (a fit found roughly gives the direction for the full one)
 const fit=(e,quick)=>register(e.block,target,quick,pose?angleTo(e.block,pose,e.abbr?.keep):e.fit?Math.round(e.fit.angle):null);
 const initial=entries.map(e=>({block:e.block,abbr:e.abbr,method:'rigid',fit:fit(e)}));
 const pool=initial.slice();
 initial.sort((x,y)=>y.fit.score-x.fit.score);
 if(initial[0].fit.score<.96||initial[0].fit.value<.97||initial[0].fit.db!==null&&initial[0].fit.db<.85){
   for(const e of entries){
     const variants=layouts(e.block).slice(1);
     const short=variants.map(item=>({...item,abbr:e.abbr,fit:fit({block:item.block,abbr:e.abbr},true),quick:true})).sort((x,y)=>y.fit.score-x.fit.score);
     pool.push(...short.slice(0,e.abbr?12:3));
   }
 }
 // Rank poses after turning branches toward the original's strokes; the turned score
 // decides between plain and labelled drawings. Quick fits of the leaders are redone in full.
 const labelled=groups.length||r.methyls?.length;
 const turnRank=c=>{
   const g=parseBlock(c.block),start=project(g.points,c.fit),turned=swing(g,start,target);
   const before=scorePoints(g,start,target),after=scorePoints(g,turned,target);
   c.rank=labelled?Math.max(before,after):Math.max(c.fit.score,c.fit.score+after-before);
   // A group is a text label only if its own bonds are not drawn as lines in the original.
   if(c.abbr){
     const {n,near}=target,at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>0&&x<n-1&&y>0&&y<n-1?near[y*n+x]:0};
     const pts=after>before+.01?turned:start,full=parseBlock(expandBlock(c.abbr.seed,coordsToBlock(g,pts),c.abbr.keep,c.abbr.set,at)).points;
     const sg=parseBlock(c.abbr.seed);
     for(const k of c.abbr.set){
       const inner=sg.bonds.filter(([a,b])=>k.atoms.includes(a)&&k.atoms.includes(b));
       if(!inner.length)continue;
       let on=0,count=0;
       for(const [a,b] of inner)for(let t=2;t<=5;t++){const f=t/7;on+=at(full[a][0]+(full[b][0]-full[a][0])*f,full[a][1]+(full[b][1]-full[a][1])*f);count++}
       if(on/count>.5)c.rank-=.15;
     }
   }
   c.turned=after>before+.01?turned:null;c.gain=after-before;
 };
 const key=c=>(c.rank??c.fit.score)+(c.method==='rigid'?.005:0);
 const order=()=>pool.sort((a,b)=>key(b)-key(a));
 pool.sort((a,b)=>b.fit.score-a.fit.score);
 for(const c of labelled?pool:pool.slice(0,6)){if(labelled&&c.quick){c.fit=fit(c);c.quick=false}turnRank(c)}
 order();
 for(const c of pool.slice(0,6))if(c.quick){c.fit=fit(c);c.quick=false;turnRank(c)}
 order();
 function add(c,local,turned=true){
  const g=parseBlock(c.block),start=turned&&c.turned?c.turned:project(g.points,c.fit);
  const local2=local&&c.fit.score>=.7&&c.fit.value<.956;
  let points=local2?refine(g,start,target):start;
  points=level(g,points);
  let block=unproject(g,points);
  const abbr=c.abbr?c.abbr.set.filter(k=>!k.me).map(k=>groups.indexOf(k)):[],me=!!c.abbr?.set.some(k=>k.me);
  if(c.abbr){
    // Grid points of the expanded drawing keep atom indices for later ink checks.
    const {n,near}=target,at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>0&&x<n-1&&y>0&&y<n-1?near[y*n+x]:0};
    const full=parseBlock(expandBlock(c.abbr.seed,coordsToBlock(g,points),c.abbr.keep,c.abbr.set,at));
    points=full.points;block=unproject(full,points);
  }
  // bonds between ring systems and chains that are nearly vertical, horizontal or at their ideal angle are made exact,
  // as in a traced drawing (the local fit can tilt them by a few degrees)
  {const gg=parseBlock(block),pts=points.map(p=>p.slice());
    try{tidyLayout(gg,pts,new Map());if(pts.some((p,i)=>Math.hypot(p[0]-points[i][0],p[1]-points[i][1])>1e-6)){points=pts;block=unproject(gg,pts)}}catch{}}
  const temp={...r,style:{...r.style,auto:abbr,me:me?'Me':r.style.me}};
  try{applyPose(temp,block,0)}catch{return false}
  const pose={block,abbr,me,angle:0,sourceAngle:c.fit.angle,score:labelled?c.rank:c.fit.score+(turned&&c.turned?c.gain:0),points,method:c.method+(turned&&c.turned?'+turn':'')+(local2?'+local':'')+(abbr.length||me?'+label':'')};
  r.poses.push(pose);
  return true;
 }
 for(const c of pool)if(add(c,true)||add(c,false)||c.turned&&(add(c,true,false)||add(c,false,false)))break;
 // Provide the clean rigid-only candidate for comparison, even if the match is weak.
 for(const c of initial.sort((x,y)=>y.fit.score-x.fit.score)){
   if(r.poses[0]?.method==='rigid'&&c.fit.score===r.poses[0].score)continue;
   if(add(c,false,false))break;
 }
 // Labels follow the original: abbreviations and "Me" where the original uses text.
 // (also a group whose label is read in the drawing itself, as F5S, when the recognizer wrote the atoms out)
 const read=new Set(typeof lastTrace==='undefined'||!lastTrace?[]:lastTrace.labels.map(l=>{try{return labelFix(l.text)}catch{return l.text}}));
 const seen=groups.flatMap((k,i)=>k.seen||!k.me&&k.label!=='Me'&&(read.has(k.label)||read.has(k.rev))?[i]:[]);
 // "Me" only where the original writes it: not when the text read from the drawing has labels but no Me (methyls drawn as
 // bare line ends)
 const meText=typeof lastTrace==='undefined'||!lastTrace||lastTrace.labels.length<2||lastTrace.labels.some(l=>/Me|CH3|H3C/.test(l.text))||
   // only when the letters were read as words (OH, Br), not as single capitals of faint or bold text
   !lastTrace.labels.some(l=>l.text.length>1||/[a-z]/.test(l.text));
 r.style={...r.style,auto:[...new Set([...(r.poses[0]?.abbr||[]),...seen])],me:r.poses[0]?.me&&r.poses[0].score>=.75&&meText?'Me':r.style.me};
 if(r.poses[0]?.score>=.55)applyPose(r,r.poses[0].block,0);
 // A weak match keeps the default layout, with colliding labels pushed apart.
 else if(relaxed){try{applyPose(r,relaxed,0);r.original=r.base=r.block}catch{}}
 // otherwise the default layout is drawn again with the labels read in the drawing (BocHN)
 else if(r.style.auto.length){let m;try{m=r.rd.get_mol(r.block);Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}catch{}finally{m?.delete()}}
}


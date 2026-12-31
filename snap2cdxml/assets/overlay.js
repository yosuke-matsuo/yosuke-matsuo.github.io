'use strict';
// Editing works on a private copy. Only an explicit apply changes the export.
const panel=el('overlay'),canvas=el('drawing');
let draft=null,tool='move';
const copyPts=p=>p.map(a=>a.slice());
const pairs=()=>draft.mol.bonds.map(b=>[b.a,b.b]);
// the usual bond length on the image (kept from the last state with bonds)
const unitNow=()=>draft.mol.bonds.length?draft.unit=typical({points:draft.p,bonds:pairs()}):draft.unit;
function overlayView(){
 const t=draft.target;
 const w=Math.min(192,t.iw+7),h=Math.min(192,t.ih+7);
 const scale=Math.min(canvas.clientWidth/w,canvas.clientHeight/h);
 const ox=canvas.clientWidth/2-96*scale,oy=canvas.clientHeight/2-96*scale;
 return {ox,oy,scale};
}
function renderOverlay(){
 if(!draft||!panel.open||!canvas.clientWidth)return;
 const {ox,oy,scale}=overlayView(),dpr=Math.min(3,window.devicePixelRatio||1.5);
 canvas.width=Math.round(dpr*canvas.clientWidth);canvas.height=Math.round(dpr*canvas.clientHeight);
 const ctx=canvas.getContext('2d'),{target:t,p,mol,sel}=draft,d=draft.drag;
 ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.clientWidth,canvas.clientHeight);
 ctx.translate(ox,oy);ctx.scale(scale,scale);
 ctx.globalAlpha=.7;
 ctx.drawImage(sideways||el('original'),96-t.iw/2,96-t.ih/2,t.iw,t.ih);
 ctx.globalAlpha=+el('alpha').value/100;
 const unit=unitNow();
 const thick=Math.max(1.55/scale,Math.min(.8,unit*.033));
 ctx.lineCap='round';ctx.lineJoin='round';
 // (atoms written inside a label have no place of their own; what differs from the picture has a colour of its own)
 const inside=foldedAtoms(mol),chips=draft.chips=new Map();
 mol.atoms.forEach((a,i)=>{if(!inside.has(a))chips.set(i,chipOf(ctx,a,p[i],unit,scale,!foldOf(mol,a)?.open))});
 besideLabels(chips,unit,!!d?.moved);
 const diff=el('showDiff').checked&&!d?.moved?overlayDiff(unit,inside,chips):null;
 if(diff?.canvas){ctx.save();ctx.globalAlpha=.8;ctx.drawImage(diff.canvas,96-t.iw/2,96-t.ih/2,t.iw,t.ih);ctx.restore()}
 for(const bond of mol.bonds){
   const {a,b,o:order,st:stereo}=bond,[x,y]=p[a],[u,v]=p[b];if(inside.has(mol.atoms[a])||inside.has(mol.atoms[b]))continue;
   const missing=diff?.missing.has(bond);
   ctx.strokeStyle=ctx.fillStyle=sel?.b===bond?'#f07728':missing?DIFF_INK:'#007d77';ctx.setLineDash(missing?[4/scale,4/scale]:[]);
   const len=length2d(p[a],p[b])||1,dx=(v-y)/len,dy=(x-u)/len;
   const line=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()};
   ctx.lineWidth=thick;
   if((stereo===1||stereo===6)&&!drawnPlain(mol,bond)){
     const w=unit*.095;
     if(stereo===1){
       ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u+w*dx,v+w*dy);ctx.lineTo(u-w*dx,v-w*dy);ctx.fill();
     }else{
       for(let j=1;j<=7;j++){
        const q=j/7,X=x+q*(u-x),Y=y+q*(v-y);
        line(X+w*dx*q,Y+w*dy*q,X-w*dx*q,Y-w*dy*q);
       }
     }
   }else if(bond.w){
     // wavy bond (configuration not given)
     ctx.beginPath();ctx.moveTo(x,y);
     for(let j=1;j<=24;j++){const q=j/24,s=Math.sin(q*8*Math.PI)*unit*.07;ctx.lineTo(x+q*(u-x)+s*dx,y+q*(v-y)+s*dy)}
     ctx.stroke();
   }else if(order===2&&bond.x){
     const e=Math.min(.09*unit,2);line(x+e*dx,y+e*dy,u-e*dx,v-e*dy);line(x-e*dx,y-e*dy,u+e*dx,v+e*dy);
   }else if(order===2&&bond.dp&&!bond.t){
     const e=bond.dp*Math.min(.2*unit,4),f=.14;line(x,y,u,v);line(x+f*(u-x)+e*dx,y+f*(v-y)+e*dy,u-f*(u-x)+e*dx,v-f*(v-y)+e*dy);
   }else for(let k=0;k<order;k++){
     const d=(k-(order-1)/2)*Math.min(.14*unit,3);
     line(x+d*dx,y+d*dy,u+d*dx,v+d*dy);
   }
 }
 ctx.setLineDash([]);
 for(const [i,c] of chips){const a=mol.atoms[i],[x,y]=p[i],active=d?.i===i||sel?.a===a;ctx.lineWidth=1.35/scale;
   // (a dot for the atom; a longer label stands beside the letters of the picture, so that both can be read)
   if(!c||c.off){ctx.fillStyle=active?'#f07728':'#007d77';ctx.strokeStyle=active?'#c25018':'#fff';ctx.beginPath();ctx.arc(x,y,Math.min(unit*.26,(active?6:4.2)/scale),0,Math.PI*2);ctx.fill();ctx.stroke();if(!c)continue}
   ctx.fillStyle=active?'#ffd9bd':'#fff';ctx.strokeStyle=active?'#c25018':'#007d77';ctx.beginPath();ctx.roundRect(c.x,c.y,c.w,c.h,Math.min(c.h/2,.3*unit));ctx.fill();ctx.stroke();
   ctx.fillStyle='#07463f';ctx.textAlign='left';ctx.textBaseline='middle';for(const q of c.parts){ctx.font='bold '+q.size+'px Arial';ctx.fillText(q.s,q.x,q.y)}}
 // the bond being drawn
 if(d?.draw&&d.to){ctx.strokeStyle='#f07728';ctx.lineWidth=thick;ctx.setLineDash([3/scale,3/scale]);ctx.beginPath();ctx.moveTo(...p[d.i]);ctx.lineTo(...d.to.pt);ctx.stroke();ctx.setLineDash([])}
 el('undoPoint').disabled=!draft.undo.length;
}
// The label of an atom on the overlay as it is written in the result (TIPSO, NH over N): its box and its letters; null for a bare carbon
// (named: not for an abbreviation opened to its atoms, whose first atom shows its element)
function chipOf(ctx,a,[x,y],unit,scale,named=true){
 const mark=(a.c?a.c>0?'+':'\u2212':'')+(a.r?'\u2022':''),own=a.gen||(a.s==='C'&&!mark&&!a.iso?'':(a.iso||'')+(a.s==='Mc'?'D':a.s)+mark),t=named?a.txt:null;if(!t&&!own)return null;
 const size=Math.min(unit*.42,13/scale),lines=(t?t.s:own).split('\n'),at=t&&lines.length>1&&t.way==='Above'?lines.length-1:0,pad=.3*size,parts=[];let x0=x,x1=x;
 const wide=(s,z)=>{ctx.font='bold '+z+'px Arial';return ctx.measureText(s).width};
 lines.forEach((l,n)=>{
  // (numbers stand low, except the first of a mass number and those of R1)
  const q=(l.match(/\d+|[^\d]+/g)||[]).map((s,k)=>({s,low:/\d/.test(s)&&k>0&&!a.gen})).map(o=>({...o,size:o.low?.72*size:size})).map(o=>({...o,w:wide(o.s,o.size)})),w=q.reduce((v,o)=>v+o.w,0);
  // (the first letter is on the atom, or the last one of a label written to the left)
  const right=t?.right&&n===at,edge=right?wide(l.slice(-1),size)/2:wide(l[0]||'',size)/2;let u=l.length===1||!t&&l.length<4?x-w/2:right?x+edge-w:x-edge;
  for(const o of q){parts.push({s:o.s,size:o.size,x:u,y:y+(n-at)*1.05*size+(o.low?.2*size:.04*size)});x0=Math.min(x0,u);u+=o.w;x1=Math.max(x1,u)}});
 const h=(1.05*(lines.length-1)+1)*size+1.1*pad;
 return {x:x0-pad,y:y-at*1.05*size-size/2-.55*pad,w:Math.max(x1-x0+2*pad,h>1.9*size?0:h),h,parts,size,x0:x0-x,x1:x1-x,long:lines.length===1&&t?t.s.length:0};
}
// A label of three letters or more (two at the end of a bond) goes above or below the letters of the picture, where fewer lines run (not while something is dragged)
function besideLabels(chips,unit,still){
 const {W,H,on,tall}=overlayInk(),{target:t,p,mol}=draft,k=W/t.iw,sides=draft.sides||(draft.sides=new Map()),inside=foldedAtoms(mol);
 for(const [i,c] of chips){const a=mol.atoms[i];if(!c||c.long<2||c.long<3&&mol.bonds.filter(b=>(b.a===i||b.b===i)&&!inside.has(mol.atoms[b.a===i?b.b:b.a])).length>1)continue;const go=.5*tall/k+.62*c.h;
  if(!still||!sides.has(a)){const cost=s=>{const y0=c.y+s*go,end=.5*canvas.clientHeight/overlayView().scale;let n=y0<96-end||y0+c.h>96+end?9*unit*unit:0;for(let Y=y0;Y<=y0+c.h;Y+=1/k)for(let X=c.x;X<=c.x+c.w;X+=1/k){const u=Math.round((X-96+t.iw/2)*k),v=Math.round((Y-96+t.ih/2)*k);if(u>=0&&v>=0&&u<W&&v<H&&on[v*W+u])n+=1/(k*k)}
    for(const b of mol.bonds){if(inside.has(mol.atoms[b.a])||inside.has(mol.atoms[b.b]))continue;for(let q=0;q<=1;q+=.05){const X=p[b.a][0]+q*(p[b.b][0]-p[b.a][0]),Y=p[b.a][1]+q*(p[b.b][1]-p[b.a][1]);if(X>c.x&&X<c.x+c.w&&Y>y0&&Y<y0+c.h)n+=.1*unit}}
    for(const [j,o] of chips)if(j!==i&&o&&o.x<c.x+c.w&&o.x+o.w>c.x&&o.y<y0+c.h&&o.y+o.h>y0)n+=unit*unit;return n};
   sides.set(a,cost(1)<=cost(-1)?1:-1)}
  c.off=sides.get(a)*go;c.y+=c.off;for(const q of c.parts)q.y+=c.off}
}
// Where the structure and the picture differ: bonds without a line under them (missing), and lines and letters of the picture that nothing of the
// structure lies on (canvas, in the frame of the picture). Bond orders and letters are not compared.
const DIFF_INK='#c2187a';
function overlayInk(){
 if(draft.ink)return draft.ink;
 const img=sideways||el('original'),W0=img.naturalWidth||img.width,H0=img.naturalHeight||img.height,k=Math.min(1.5,720/Math.max(W0,H0)),W=Math.max(1,Math.round(W0*k)),H=Math.max(1,Math.round(H0*k)),c=document.createElement('canvas');c.width=W;c.height=H;
 const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.imageSmoothingQuality='high';x.drawImage(img,0,0,W,H);const D=x.getImageData(0,0,W,H).data;
 // (the ground: the commonest colour)
 const seen=new Map();for(let i=0;i<D.length;i+=16){const v=(D[i]>>4)<<8|(D[i+1]>>4)<<4|D[i+2]>>4;seen.set(v,(seen.get(v)||0)+1)}
 const top=[...seen].sort((a,b)=>b[1]-a[1])[0][0],g=[top>>8,top>>4&15,top&15].map(v=>v*17),on=new Uint8Array(W*H);
 for(let i=0;i<on.length;i++)on[i]=Math.max(Math.abs(D[4*i]-g[0]),Math.abs(D[4*i+1]-g[1]),Math.abs(D[4*i+2]-g[2]))>90?1:0;
 // (the height of the letters: marks of a letter's size on the atoms with a label)
 const {target:t,p,mol}=draft,u=unitNow()*W/t.iw,high=[],inside=foldedAtoms(mol);
 mol.atoms.forEach((a,i)=>{if(inside.has(a)||!a.txt&&a.s==='C'&&!a.gen)return;const X=Math.round((p[i][0]-96+t.iw/2)*W/t.iw),Y=Math.round((p[i][1]-96+t.ih/2)*W/t.iw),r=Math.round(.25*u),seen=new Set(),q=[];
  for(let b=Math.max(0,Y-r);b<=Math.min(H-1,Y+r);b++)for(let c=Math.max(0,X-r);c<=Math.min(W-1,X+r);c++)if(on[b*W+c]&&!q.length){q.push(b*W+c);seen.add(b*W+c)}
  if(!q.length)return;let x0=W,x1=0,y0=H,y1=0;for(const v of q){const c=v%W,b=(v-c)/W;x0=Math.min(x0,c);x1=Math.max(x1,c);y0=Math.min(y0,b);y1=Math.max(y1,b);if(x1-x0>1.4*u||y1-y0>1.1*u)return;for(const [e,f] of [[1,0],[-1,0],[0,1],[0,-1]]){const g=c+e,h=b+f,j=h*W+g;if(g>=0&&h>=0&&g<W&&h<H&&on[j]&&!seen.has(j)){seen.add(j);q.push(j)}}}
  if(y1-y0>.2*u)high.push(y1-y0+1)});
 high.sort((a,b)=>a-b);
 return draft.ink={W,H,on,tall:high[high.length>>1]||.5*u};
}
function overlayDiff(unit,inside,chips){
 const {W,H,on,tall}=overlayInk(),{target:t,p,mol}=draft,k=W/t.iw,u=unit*k,at=([x,y])=>[(x-96+t.iw/2)*k,(y-96+t.ih/2)*k],c=document.createElement('canvas'),missing=new Set();c.width=W;c.height=H;
 const x=c.getContext('2d',{willReadFrequently:true}),r=Math.max(1,Math.round(.14*u)),near=(X,Y)=>{X=Math.round(X);Y=Math.round(Y);for(let b=Math.max(0,Y-r);b<=Math.min(H-1,Y+r);b++)for(let a=Math.max(0,X-r);a<=Math.min(W-1,X+r);a++)if(on[b*W+a])return true;return false};
 x.strokeStyle=x.fillStyle='#000';x.lineCap='round';
 for(const b of mol.bonds){if(inside.has(mol.atoms[b.a])||inside.has(mol.atoms[b.b]))continue;const P=at(p[b.a]),Q=at(p[b.b]);x.lineWidth=(b.o>1?.75:b.st||b.w?.5:.34)*u;x.beginPath();x.moveTo(...P);x.lineTo(...Q);x.stroke();
  // (a line stops short of the letters at its ends)
  const s=chips.get(b.a)?.4:.12,e=chips.get(b.b)?.6:.88;let n=0,hit=0;for(let q=s;q<=e+1e-9;q+=(e-s)/8){n++;if(near(P[0]+q*(Q[0]-P[0]),P[1]+q*(Q[1]-P[1])))hit++}if(hit<.6*n&&!(foldOf(mol,mol.atoms[b.a])&&foldOf(mol,mol.atoms[b.a])===foldOf(mol,mol.atoms[b.b])))missing.add(b)}
 // (letters of the picture are larger than those of the overlay, and NH may have its H on any side)
 for(const [i,q] of chips){const [X,Y]=at(p[i]);x.beginPath();x.arc(X,Y,(q?.55:.24)*u,0,7);x.fill();if(!q)continue;const T=mol.atoms[i].txt?.s||'',z=tall/.72/q.size,m=.4*tall;x.fillRect(X+z*q.x0-m,Y-1.05*tall,z*(q.x1-q.x0)+2*m,2.1*tall);
  if(/H/.test(T)&&T.length<5)x.fillRect(X-1.1*tall,Y-2*tall,2.2*tall,4*tall)}
 const M=x.getImageData(0,0,W,H),D=M.data,left=new Uint8Array(W*H);for(let i=0;i<left.length;i++)left[i]=on[i]&&!D[4*i+3]?1:0;
 // (specks along the edge of what is covered are no difference; neither is what stands apart from the structure: a number, a name)
 const seen=new Uint8Array(W*H),keep=new Uint8Array(W*H),least=Math.max(6,.02*u*u),blobs=[];
 // (a hashed bond begins a little way off its atom)
 const ring=[.1,.2].flatMap(r=>[...Array(8)].map((_,i)=>[Math.round(r*u*Math.cos(i*Math.PI/4)),Math.round(r*u*Math.sin(i*Math.PI/4))]));for(let i=0;i<left.length;i++){if(!left[i]||seen[i])continue;const q=[i];seen[i]=1;let x0=W,x1=0,y0=H,y1=0,by=false;for(const v of q){const a=v%W,b=(v-a)/W;x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b);if(!by)by=ring.some(([g,h])=>a+g>=0&&a+g<W&&b+h>=0&&b+h<H&&D[4*((b+h)*W+a+g)+3]);for(let f=Math.max(0,b-1);f<=Math.min(H-1,b+1);f++)for(let g=Math.max(0,a-1);g<=Math.min(W-1,a+1);g++){const j=f*W+g;if(left[j]&&!seen[j]){seen[j]=1;q.push(j)}}}if(q.length>=least)blobs.push({q,x0,x1,y0,y1,by})}
 const gap=.3*u,go=blobs.filter(b=>b.by);for(const b of go)for(const o of blobs)if(!go.includes(o)&&o.x0<b.x1+gap&&o.x1>b.x0-gap&&o.y0<b.y1+gap&&o.y1>b.y0-gap)go.push(o);
 for(const b of go)for(const v of b.q)keep[v]=1;
 const col=[1,3,5].map(i=>parseInt(DIFF_INK.slice(i,i+2),16));for(let i=0;i<keep.length;i++){D[4*i]=col[0];D[4*i+1]=col[1];D[4*i+2]=col[2];D[4*i+3]=keep[i]?255:0}x.putImageData(M,0,0);
 return {missing,canvas:c,left:keep.reduce((s,v)=>s+v,0)};
}
// Atoms added after the pose was made (an H drawn as a label) have no image point: they are placed by the
// similarity transform that takes the block's other atoms onto their points.
function withAdded(pts,block){
 const n=pts.length;if(block.length<=n)return pts;
 return pts.concat(onto(block.slice(0,n),pts,block.slice(n)));
}
// The points of `all` moved by the similarity transform that takes the points `src` onto `pts`
function onto(src,pts,all){
 const mean=a=>[a.reduce((s,q)=>s+q[0],0)/a.length,a.reduce((s,q)=>s+q[1],0)/a.length],ms=mean(src),md=mean(pts);
 let a=0,b=0,ss=0;src.forEach((q,i)=>{const x=q[0]-ms[0],y=q[1]-ms[1],u=pts[i][0]-md[0],v=pts[i][1]-md[1];a+=x*u+y*v;b+=x*v-y*u;ss+=x*x+y*y});
 const c=ss?a/ss:1,s=ss?b/ss:0;
 return all.map(([x,y])=>[c*(x-ms[0])-s*(y-ms[1])+md[0],s*(x-ms[0])+c*(y-ms[1])+md[1]]);
}
// The atoms read in the image, [index, point], in the units of the overlay (the image in a square of 192 with a margin of 4)
function drawnPoints(pose,t){
 const k=184/Math.max(t.W,t.H);
 return (pose.drawnAt||[]).map((q,i)=>q&&[i,[q[0]*k+(192-t.W*k)/2,q[1]*k+(192-t.H*k)/2]]).filter(Boolean);
}
function openOverlay(){
 if(!chosen||busy||!chosen.target)return;
 const target=chosen.target,g=parseBlock(chosen.block);
 // (a structure set upright on its own lies on the drawing at the angle it is drawn)
 const upright=!!chosen.level&&chosen.offset===chosen.level;
 if(upright){const a=-chosen.offset*Math.PI/180,c=Math.cos(a),s=Math.sin(a);g.points=g.points.map(([x,y])=>[x*c-y*s,x*s+y*c])}
 let p;
 const pose=chosen.mode>=0?chosen.poses[chosen.mode]:null;
 // a traced pose knows where its atoms were read in the image; the block of a pose without image points (a chair) is
 // fitted into the drawing's box
 const read=pose?.method==='trace'&&(upright||!chosen.offset)&&lastTrace?drawnPoints(pose,lastTrace):[];
 if(pose?.points){
   const pts=withAdded(pose.points,g.points);
   const rad=(upright?0:chosen.offset)*Math.PI/180,cs=Math.cos(rad),sn=Math.sin(rad),bb=box(pts);
   p=pts.map(([x,y])=>[(x-bb.x)*cs-(y-bb.y)*sn+bb.x,(x-bb.x)*sn+(y-bb.y)*cs+bb.y]);
 }else if(read.length>=3){
   p=onto(read.map(([i])=>g.points[i]),read.map(([,q])=>q),g.points);
 }else{
   const bb=box(g.points),scale=Math.min(target.w/(bb.w||.1),target.h/(bb.h||.1));
   p=g.points.map(([x,y])=>[(x-bb.x)*scale+target.x,(y-bb.y)*scale+target.y]);
 }
 const mol=editModel(chosen);
 draft={g,mol,p,start:copyPts(p),key:editKey(mol),target,undo:[],drag:null,sel:null,unit:1};unitNow();
 draft.first=structuredClone({mol,p});
 // a layout read from the drawing may not pass the check of hand-made layouts; it is then not asked of a correction either
 draft.loose=!safeGeometry({bonds:pairs()},p,draft.unit);
 el('editMsg').textContent='';el('alpha').value=88;el('spring').checked=true;el('toRecognized').hidden=!chosen.recognized;
 setTool('move');showSel();
 panel.showModal();renderOverlay();
}
function pointAt(e){
 const rect=canvas.getBoundingClientRect(),{ox,oy,scale}=overlayView();
 return [(e.clientX-rect.left-ox)/scale,(e.clientY-rect.top-oy)/scale];
}
// Undo steps hold the structure and the points together.
function pushState(){
 draft.undo.push(structuredClone({mol:draft.mol,p:draft.p}));if(draft.undo.length>40)draft.undo.shift();
 el('editMsg').textContent='';
}
function restore(s){draft.mol=s.mol;draft.p=s.p;draft.sel=null;showSel();renderOverlay()}
function pickAtom(point){
 let k=-1,d=15/overlayView().scale;
 const inside=foldedAtoms(draft.mol);
 draft.p.forEach((a,i)=>{if(inside.has(draft.mol.atoms[i]))return;const dist=length2d(point,a);if(dist<d){d=dist;k=i}});
 // (anywhere on a label)
 if(k<0)for(const [i,c] of draft.chips||[])if(c&&point[0]>c.x&&point[0]<c.x+c.w&&point[1]>c.y&&point[1]<c.y+c.h)k=i;
 return k;
}
function pickBond(v){
 let k=-1,d=7/overlayView().scale;
 const inside=foldedAtoms(draft.mol);
 draft.mol.bonds.forEach((b,i)=>{if(inside.has(draft.mol.atoms[b.a])||inside.has(draft.mol.atoms[b.b]))return;
   const A=draft.p[b.a],B=draft.p[b.b],dx=B[0]-A[0],dy=B[1]-A[1],t=((v[0]-A[0])*dx+(v[1]-A[1])*dy)/(dx*dx+dy*dy||1);
   if(t<0||t>1)return;
   const dist=Math.hypot(v[0]-A[0]-t*dx,v[1]-A[1]-t*dy);if(dist<d){d=dist;k=i}
 });
 return k;
}
// Where a bond drawn from atom i ends: on another atom, or at the usual bond length in steps of 30 degrees from a bond
// the atom already has.
function bondEnd(i,v){
 const p=draft.p,u=unitNow(),j=pickAtom(v);
 if(j>=0)return j===i?null:{j,pt:p[j]};
 const nb=draft.mol.bonds.find(b=>b.a===i||b.b===i),o=nb?p[nb.a===i?nb.b:nb.a]:null,base=o?Math.atan2(o[1]-p[i][1],o[0]-p[i][0]):0,step=Math.PI/6;
 const t=base+Math.round((Math.atan2(v[1]-p[i][1],v[0]-p[i][0])-base)/step)*step,pt=[p[i][0]+u*Math.cos(t),p[i][1]+u*Math.sin(t)];
 const inside=foldedAtoms(draft.mol),k=p.findIndex((q,k)=>k!==i&&!inside.has(draft.mol.atoms[k])&&length2d(q,pt)<.3*u);
 return k>=0?{j:k,pt:p[k]}:{j:-1,pt};
}
// A press that does not move selects the atom or bond under it; a drag moves atoms or, with the bond tool, draws a bond.
canvas.onpointerdown=e=>{
 if(!draft||draft.drag||e.button!==0)return;
 canvas.setPointerCapture(e.pointerId);
 const point=pointAt(e),i=pickAtom(point);
 draft.drag={id:e.pointerId,i,bond:i<0?pickBond(point):-1,point,x:e.clientX,y:e.clientY,moved:false,draw:i>=0&&tool==='bond',previous:copyPts(draft.p)};
 renderOverlay();
};
canvas.onpointermove=e=>{
 if(!draft)return;
 const v=pointAt(e),d=draft.drag;
 if(!d){canvas.style.cursor=pickAtom(v)>=0?(tool==='bond'?'crosshair':'grab'):pickBond(v)>=0?'pointer':'move';return}
 if(d.id!==e.pointerId)return;
 if(!d.moved){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;d.moved=true;if(!d.draw)pushState()}
 if(d.draw){d.to=bondEnd(d.i,v);renderOverlay();return}
 const dx=v[0]-d.point[0],dy=v[1]-d.point[1],p=copyPts(d.previous);
 if(d.i<0){for(const pt of p){pt[0]+=dx;pt[1]+=dy}}
 else{
   p[d.i][0]+=dx;p[d.i][1]+=dy;
   // Position-based relaxation: restrain the other atoms while keeping
   // the dragged centre on the cursor and discouraging bond stretching.
   if(el('spring').checked){
     const inside=foldedAtoms(draft.mol),bonds=draft.mol.bonds.filter(b=>!inside.has(draft.mol.atoms[b.a])&&!inside.has(draft.mol.atoms[b.b])).map(b=>[b.a,b.b]),rest=bonds.length?typical({points:d.previous,bonds}):1;
     for(let t=0;t<16;t++){
       for(let j=0;j<p.length;j++)if(j!==d.i)for(let k=0;k<2;k++)p[j][k]+=.045*(d.previous[j][k]-p[j][k]);
       for(const [a,b] of bonds){
         const len=length2d(p[a],p[b])||1;
         const f=.41*(len-rest)/len;
         for(let k=0;k<2;k++){
           const delta=f*(p[b][k]-p[a][k]);
           if(a!==d.i)p[a][k]+=delta;if(b!==d.i)p[b][k]-=delta;
         }
       }
     }
   }
   carryFolds(d.previous,p);
 }
 draft.p=p;renderOverlay();
};
// The atoms inside a label go along with its first atom
function carryFolds(was,p){
 const m=draft.mol;for(const f of m.folds){if(f.open)continue;const h=m.atoms.indexOf(f.head);for(const a of f.atoms){const i=m.atoms.indexOf(a);if(i!==h)for(const k of [0,1])p[i][k]=was[i][k]+p[h][k]-was[h][k]}}
}
canvas.onpointerup=e=>{
 const d=draft?.drag;if(!d||d.id!==e.pointerId)return;
 draft.drag=null;
 if(!d.moved)select(d.i>=0?{a:draft.mol.atoms[d.i]}:d.bond>=0?{b:draft.mol.bonds[d.bond]}:null);
 else if(d.draw&&d.to)addBond(d.i,d.to);
 renderOverlay();
};
canvas.onlostpointercapture=()=>{if(draft){draft.drag=null;renderOverlay()}};
function scalePoints(mult){
 pushState();const mid=box(draft.p);
 draft.p=draft.p.map(([x,y])=>[mid.x+(x-mid.x)*mult,mid.y+(y-mid.y)*mult]);
 renderOverlay();
}
el('shrink').onclick=()=>scalePoints(1/1.04);el('grow').onclick=()=>scalePoints(1.04);
el('alpha').oninput=renderOverlay;
el('undoPoint').onclick=()=>{if(draft.undo.length){el('editMsg').textContent='';restore(draft.undo.pop())}};
el('resetPoints').onclick=()=>{pushState();restore(structuredClone(draft.first))};
el('applyPoints').onclick=()=>{
 const {g,p,mol}=draft;
 if(draft.drag)return;
 const bonds=pairs(),u=bonds.length?typical({points:p,bonds}):1,index=rows.indexOf(chosen);
 // (atoms inside a label are not on the drawing: nothing can lie on them)
 const inside=foldedAtoms(mol),out=mol.atoms.map((a,i)=>inside.has(a)?-1:i).filter(i=>i>=0),to=new Map(out.map((i,n)=>[i,n]));
 if(u<.1||!draft.loose&&!safeGeometry({bonds:bonds.filter(b=>b.every(i=>to.has(i))).map(b=>b.map(i=>to.get(i)))},out.map(i=>p[i]),u)){
   el('editMsg').textContent=tr('原子の重なり、結合の交差、極端な長さがないか確認してください。');return;
 }
 // A changed structure becomes the candidate on display once RDKit accepts it; otherwise only the layout changes.
 if(editKey(mol)!==draft.key){
   try{const row=editedRow(chosen,mol,p);if(chosen.level&&chosen.offset===chosen.level)levelRow(row);else row.level=0;rows[index]=row;panel.close();show(index)}
   catch(e){
     if(e.atom>=0)select({a:mol.atoms[e.atom]});
     el('editMsg').textContent=tr(/[ぁ-ん]/.test(e?.message)?e.message:'構造を確認できないため反映できません。');
   }
   return;
 }
 try{
   const block=unproject(g,p);
   const checked={...chosen};applyPose(checked,block,0);
   const confirmed=!el('save').disabled,s=chosen.style;
   // the drawing details of the pose stay with it when it is turned later
   const edit={block,points:copyPts(p),angle:0,method:'manual',plain:s.plain||[],bold:s.bold||[],wavy:s.wavy||[],persp:s.persp||[],perspWarn:!!s.perspWarn};
   checked.poses=chosen.poses.slice(0,2);checked.poses[2]=edit;
   checked.mode=2;checked.offset=0;if(chosen.level&&chosen.offset===chosen.level)levelRow(checked);else checked.level=0;rows[index]=checked;
   panel.close();show(index,confirmed);
   if(confirmed)status('修正した配置を反映しました。立体結合の向きを確認してください。');
 }catch{
   el('editMsg').textContent=tr('立体化学を含む元の構造と一致しないため反映できません。位置を戻してください。');
 }
};
// ---- structure edits: each is one undo step ----
function change(act){
 pushState();
 try{act()}catch(e){
   // nothing is changed; the choice stays
   const i=draft.mol.atoms.indexOf(draft.sel?.a),j=draft.mol.bonds.indexOf(draft.sel?.b);
   restore(draft.undo.pop());if(i>=0||j>=0)select(i>=0?{a:draft.mol.atoms[i]}:{b:draft.mol.bonds[j]});
   el('editMsg').textContent=tr(/[ぁ-ん]/.test(e?.message)?e.message:'この変更はできません。');return;
 }
 showSel();renderOverlay();
}
function select(sel){draft.sel=sel;showSel();renderOverlay()}
const bondType=b=>b.o>1?String(b.o):draft&&drawnPlain(draft.mol,b)?'1':b.st===1?'w':b.st===6?'h':b.w?'v':'1';
function showSel(){
 const a=draft?.sel?.a,b=draft?.sel?.b;
 el('selHint').hidden=!!(a||b);el('atomBox').hidden=!a;el('bondBox').hidden=!b;
 if(a){
   for(const x of el('els').children)x.setAttribute('aria-pressed',String(!a.gen&&x.dataset.el===a.s));
   for(const x of el('chg').children)x.setAttribute('aria-pressed',String(+x.dataset.chg===a.c));
   const f=foldOf(draft.mol,a);el('labelText').value=a.gen||(f?.head===a?f.head.txt.s.replace('\n',''):a.grp?.atoms[0]===a?a.grp.g.label:'');
   el('unfold').hidden=!f;el('unfold').textContent=tr(f?.open?'略号で表示':'構造を表示');
 }
 if(b){for(const x of el('bts').children)x.setAttribute('aria-pressed',String(x.dataset.bt===bondType(b)));el('flip').disabled=!b.st}
}
function removeAtoms(list){
 const m=draft.mol;
 for(const a of list){
   const i=m.atoms.indexOf(a);if(i<0)continue;
   for(const b of m.bonds)if(b.a===i||b.b===i)editTouch(m,b.a===i?b.b:b.a);
   editTouch(m,i);
   m.bonds=m.bonds.filter(b=>b.a!==i&&b.b!==i);for(const b of m.bonds){if(b.a>i)b.a--;if(b.b>i)b.b--}
   m.atoms.splice(i,1);draft.p.splice(i,1);
 }
}
// (a label that stands for several atoms is replaced as a whole)
const emptyFold=a=>{const f=foldOf(draft.mol,a);if(f&&f.head===a&&!f.open){removeAtoms(f.atoms.filter(x=>x!==a));return true}return false};
function setElement(s){const a=draft.sel?.a,f=a&&foldOf(draft.mol,a);if(a&&(a.gen||a.s!==s||f&&f.head===a&&!f.open))change(()=>{emptyFold(a);editTouch(draft.mol,draft.mol.atoms.indexOf(a),true);a.s=s;a.gen=null})}
function setCharge(c){const a=draft.sel?.a;if(a&&a.c!==c)change(()=>{editTouch(draft.mol,draft.mol.atoms.indexOf(a));a.c=c})}
function setLabel(){
 const a=draft.sel?.a,kind=editLabel(el('labelText').value);if(!a)return;
 if(!kind){el('editMsg').textContent=tr('この略号には対応していません。元素記号、R1 などの可変基、OMe・Ph などの略号を入力してください。');return}
 if(kind.el)return setElement(kind.el);
 change(()=>{
   const m=draft.mol;
   // a label on the first atom of an abbreviation replaces that abbreviation
   if(!emptyFold(a)&&a.grp?.atoms[0]===a)removeAtoms(a.grp.atoms.slice(1));
   if(kind.gen){editTouch(m,m.atoms.indexOf(a),true);a.s='R';a.gen=kind.gen;a.c=0;return}
   editGroup(chosen.rd,m,draft.p,m.atoms.indexOf(a),kind);
 });
}
function setBond(type){
 const b=draft.sel?.b;if(!b||bondType(b)===type)return;
 change(()=>{
   const m=draft.mol,o=+type||1,had=b.st,deg=i=>m.bonds.filter(x=>x.a===i||x.b===i).length;
   if(o!==b.o){editTouch(m,b.a);editTouch(m,b.b)}else m.atoms[b.a].sw=m.atoms[b.b].sw=true;
   b.t=true;b.o=o;b.st=type==='w'?1:type==='h'?6:0;b.w=type==='v';delete b.x;
   // a new wedge starts at the end with more bonds (the stereocentre)
   if(b.st&&!had&&deg(b.b)>deg(b.a))[b.a,b.b]=[b.b,b.a];
 });
}
function addBond(i,to){
 change(()=>{
   const m=draft.mol;let b=to.j>=0?m.bonds.find(x=>x.a===i&&x.b===to.j||x.a===to.j&&x.b===i):null;
   if(b&&b.o>2)return;
   editTouch(m,i);if(to.j>=0)editTouch(m,to.j);
   // a second bond between two bonded atoms raises the bond order
   if(b){b.o++;b.st=0;b.w=false;delete b.x;b.t=true;draft.sel={b};return}
   if(to.j<0){m.atoms.push({s:'C',c:0,gen:null,k:-1});draft.p.push(to.pt)}
   b={a:i,b:to.j<0?m.atoms.length-1:to.j,o:1,st:0,w:false,k:-1};m.bonds.push(b);
   draft.sel=to.j<0?{a:m.atoms[b.b]}:{b};
 });
}
function setTool(t){tool=t;el('toolMove').setAttribute('aria-pressed',String(t==='move'));el('toolBond').setAttribute('aria-pressed',String(t==='bond'))}
el('toolMove').onclick=()=>setTool('move');el('toolBond').onclick=()=>setTool('bond');
for(const s of EDIT_ELEMENTS){const b=document.createElement('button');b.textContent=b.dataset.el=s;b.onclick=()=>setElement(s);el('els').append(b)}
for(const x of el('chg').children)x.onclick=()=>setCharge(+x.dataset.chg);
for(const x of el('bts').children)x.onclick=()=>setBond(x.dataset.bt);
el('labelSet').onclick=setLabel;el('labelText').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();setLabel()}};
el('delAtom').onclick=()=>{const a=draft.sel?.a;if(a)change(()=>{emptyFold(a);removeAtoms([a]);draft.sel=null})};
// An abbreviation opened to its atoms, and closed again
el('unfold').onclick=()=>{const m=draft.mol,a=draft.sel?.a,f=a&&foldOf(m,a);if(!f)return;f.open=!f.open;select({a:f.head})};
el('showDiff').onchange=renderOverlay;
el('flip').onclick=()=>{const b=draft.sel?.b;if(b?.st)change(()=>{[b.a,b.b]=[b.b,b.a];b.t=true;draft.mol.atoms[b.a].sw=draft.mol.atoms[b.b].sw=true})};
el('delBond').onclick=()=>{const b=draft.sel?.b;if(b)change(()=>{const m=draft.mol;editTouch(m,b.a);editTouch(m,b.b);m.bonds.splice(m.bonds.indexOf(b),1);draft.sel=null})};
// Keyboard: arrows choose an atom (left, right) or a bond (up, down); letters, 1-3, + - 0 and Delete act on the choice.
canvas.onkeydown=e=>{
 if(!draft||draft.drag)return;
 const {mol,sel}=draft,k=e.key;
 if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();el('undoPoint').click();return}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(k.startsWith('Arrow')){
   e.preventDefault();
   const atom=k==='ArrowLeft'||k==='ArrowRight',inside=foldedAtoms(mol),list=atom?mol.atoms.filter(a=>!inside.has(a)):mol.bonds.filter(b=>!inside.has(mol.atoms[b.a])&&!inside.has(mol.atoms[b.b])),key=atom?'a':'b',n=list.length,i=list.indexOf(sel?.[key]);
   if(n)select({[key]:list[i<0?0:(i+(k==='ArrowLeft'||k==='ArrowUp'?n-1:1))%n]});
   return;
 }
 if(!sel)return;
 if(k==='Delete'||k==='Backspace'){e.preventDefault();el(sel.a?'delAtom':'delBond').click()}
 else if(sel.a){const s={c:'C',h:'H',n:'N',o:'O',s:'S',p:'P',f:'F',i:'I',b:'B'}[k];if(s)setElement(s);else if('+-0'.includes(k))setCharge(k==='0'?0:k==='+'?1:-1)}
 else if('123'.includes(k))setBond(k);
};
// The candidate as it was recognized takes the place of the corrected one again.
el('toRecognized').onclick=()=>{
 const i=rows.indexOf(chosen),r=chosen.recognized;if(!r||i<0)return;
 rows[i]=r;panel.close();show(i);status('認識した構造に戻しました。元の画像と照合してください。');
};
el('compare').onclick=openOverlay;el('closeEdit').onclick=()=>panel.close();
panel.onclose=()=>{draft=null};
new ResizeObserver(renderOverlay).observe(canvas);

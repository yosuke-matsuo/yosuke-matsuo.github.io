'use strict';
// Editing works on a private copy. Only an explicit apply changes the export.
const panel=el('overlay'),canvas=el('drawing');
let draft=null;
const copyPts=p=>p.map(a=>a.slice());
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
 const ctx=canvas.getContext('2d'),{target:t,p,g}=draft;
 ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.clientWidth,canvas.clientHeight);
 ctx.translate(ox,oy);ctx.scale(scale,scale);
 ctx.globalAlpha=.7;
 ctx.drawImage(el('original'),96-t.iw/2,96-t.ih/2,t.iw,t.ih);
 ctx.globalAlpha=+el('alpha').value/100;
 const unit=typical({points:p,bonds:g.bonds});
 const thick=Math.max(1.55/scale,Math.min(.8,unit*.033));
 ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#007d77';ctx.fillStyle='#007d77';
 for(let i=0;i<g.bonds.length;i++){
   const [a,b]=g.bonds[i],[x,y]=p[a],[u,v]=p[b],order=g.order[i],stereo=+g.l[4+p.length+i].slice(9,12);
   const len=length2d(p[a],p[b])||1,dx=(v-y)/len,dy=(x-u)/len;
   const line=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()};
   ctx.lineWidth=thick;
   if(stereo===1||stereo===6){
     const w=unit*.095;
     if(stereo===1){
       ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u+w*dx,v+w*dy);ctx.lineTo(u-w*dx,v-w*dy);ctx.fill();
     }else{
       for(let j=1;j<=7;j++){
        const q=j/7,X=x+q*(u-x),Y=y+q*(v-y);
        line(X+w*dx*q,Y+w*dy*q,X-w*dx*q,Y-w*dy*q);
       }
     }
   }else for(let k=0;k<order;k++){
     const d=(k-(order-1)/2)*Math.min(.14*unit,3);
     line(x+d*dx,y+d*dy,u+d*dx,v+d*dy);
   }
 }
 p.forEach(([x,y],i)=>{
   const active=draft.drag?.i===i,het=g.types[i]!=='C';
   ctx.fillStyle=active?'#f07728':het?'#fff':'#007d77';
   ctx.strokeStyle=active?'#c25018':het?'#007d77':'#fff';
   ctx.lineWidth=1.35/scale;
   const r=Math.min(unit*.26,(het?9:active?6:4.2)/scale);
   ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
   if(het){
    ctx.font='bold '+Math.min(unit*.36,12/scale)+'px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#07463f';ctx.fillText(g.types[i],x,y);
   }
 });
 el('undoPoint').disabled=!draft.undo.length;
}
// Atoms added after the pose was made (an H drawn as a label) have no image point: they are placed by the
// similarity transform that takes the block's other atoms onto their points.
function withAdded(pts,block){
 const n=pts.length;if(block.length<=n)return pts;
 const mean=a=>[a.reduce((s,q)=>s+q[0],0)/a.length,a.reduce((s,q)=>s+q[1],0)/a.length],src=block.slice(0,n),ms=mean(src),md=mean(pts);
 let a=0,b=0,ss=0;src.forEach((q,i)=>{const x=q[0]-ms[0],y=q[1]-ms[1],u=pts[i][0]-md[0],v=pts[i][1]-md[1];a+=x*u+y*v;b+=x*v-y*u;ss+=x*x+y*y});
 const c=ss?a/ss:1,s=ss?b/ss:0;
 return pts.concat(block.slice(n).map(([x,y])=>[c*(x-ms[0])-s*(y-ms[1])+md[0],s*(x-ms[0])+c*(y-ms[1])+md[1]]));
}
function openOverlay(){
 if(!chosen||busy||!chosen.target)return;
 const target=chosen.target,g=parseBlock(chosen.block);
 let p;
 const pose=chosen.mode>=0?chosen.poses[chosen.mode]:null;
 // chair and traced poses carry no image points: their block is fitted into the drawing's box
 if(pose?.points){
   const pts=withAdded(pose.points,g.points);
   const rad=chosen.offset*Math.PI/180,cs=Math.cos(rad),sn=Math.sin(rad),bb=box(pts);
   p=pts.map(([x,y])=>[(x-bb.x)*cs-(y-bb.y)*sn+bb.x,(x-bb.x)*sn+(y-bb.y)*cs+bb.y]);
 }else{
   const bb=box(g.points),scale=Math.min(target.w/(bb.w||.1),target.h/(bb.h||.1));
   p=g.points.map(([x,y])=>[(x-bb.x)*scale+target.x,(y-bb.y)*scale+target.y]);
 }
 draft={g,p,start:copyPts(p),target,undo:[],drag:null};
 el('editMsg').textContent='';el('alpha').value=88;el('spring').checked=true;
 panel.showModal();renderOverlay();
}
function pointAt(e){
 const rect=canvas.getBoundingClientRect(),{ox,oy,scale}=overlayView();
 return [(e.clientX-rect.left-ox)/scale,(e.clientY-rect.top-oy)/scale];
}
function pushState(){
 draft.undo.push(copyPts(draft.p));if(draft.undo.length>40)draft.undo.shift();
 el('editMsg').textContent='';
}
function pickAtom(point){
 let k=-1,d=15/overlayView().scale;
 draft.p.forEach((a,i)=>{const dist=length2d(point,a);if(dist<d){d=dist;k=i}});
 return k;
}
canvas.onpointerdown=e=>{
 if(!draft||draft.drag||e.button!==0)return;
 canvas.setPointerCapture(e.pointerId);
 const point=pointAt(e),i=pickAtom(point);
 pushState();draft.drag={id:e.pointerId,i,point,previous:copyPts(draft.p)};
 renderOverlay();
};
canvas.onpointermove=e=>{
 if(!draft)return;
 const v=pointAt(e),d=draft.drag;
 if(!d){canvas.style.cursor=pickAtom(v)===-1?'move':'grab';return}
 if(d.id!==e.pointerId)return;
 const dx=v[0]-d.point[0],dy=v[1]-d.point[1],p=copyPts(d.previous);
 if(d.i<0){for(const pt of p){pt[0]+=dx;pt[1]+=dy}}
 else{
   p[d.i][0]+=dx;p[d.i][1]+=dy;
   // Position-based relaxation: restrain the other atoms while keeping
   // the dragged centre on the cursor and discouraging bond stretching.
   if(el('spring').checked){
     const rest=typical({points:d.previous,bonds:draft.g.bonds});
     for(let t=0;t<16;t++){
       for(let j=0;j<p.length;j++)if(j!==d.i)for(let k=0;k<2;k++)p[j][k]+=.045*(d.previous[j][k]-p[j][k]);
       for(const [a,b] of draft.g.bonds){
         const len=length2d(p[a],p[b])||1;
         const f=.41*(len-rest)/len;
         for(let k=0;k<2;k++){
           const delta=f*(p[b][k]-p[a][k]);
           if(a!==d.i)p[a][k]+=delta;if(b!==d.i)p[b][k]-=delta;
         }
       }
     }
   }
 }
 draft.p=p;renderOverlay();
};
canvas.onlostpointercapture=()=>{if(draft){draft.drag=null;renderOverlay()}};
function scalePoints(mult){
 pushState();const mid=box(draft.p);
 draft.p=draft.p.map(([x,y])=>[mid.x+(x-mid.x)*mult,mid.y+(y-mid.y)*mult]);
 renderOverlay();
}
el('shrink').onclick=()=>scalePoints(1/1.04);el('grow').onclick=()=>scalePoints(1.04);
el('alpha').oninput=renderOverlay;
el('undoPoint').onclick=()=>{if(draft.undo.length){draft.p=draft.undo.pop();el('editMsg').textContent='';renderOverlay()}};
el('resetPoints').onclick=()=>{pushState();draft.p=copyPts(draft.start);renderOverlay()};
el('applyPoints').onclick=()=>{
 const {g,p}=draft;
 if(draft.drag)return;
 const u=typical({points:p,bonds:g.bonds});
 if(u<.1||!safeGeometry(g,p,u)){
   el('editMsg').textContent='原子の重なり、結合の交差、極端な長さがないか確認してください。';return;
 }
 try{
   const block=unproject(g,p);
   const checked={...chosen};applyPose(checked,block,0);
   const index=rows.indexOf(chosen),confirmed=!el('save').disabled;
   const edit={block,points:copyPts(p),angle:0,method:'manual'};
   checked.poses=chosen.poses.slice(0,2);checked.poses[2]=edit;
   checked.mode=2;checked.offset=0;rows[index]=checked;
   panel.close();show(index,confirmed);
   if(confirmed)status('修正した配置を反映しました。立体結合の向きを確認してください。');
 }catch{
   el('editMsg').textContent='立体化学を含む元の構造と一致しないため反映できません。位置を戻してください。';
 }
};
el('compare').onclick=openOverlay;el('closeEdit').onclick=()=>panel.close();
panel.onclose=()=>{draft=null};
new ResizeObserver(renderOverlay).observe(canvas);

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
 for(const bond of mol.bonds){
   const {a,b,o:order,st:stereo}=bond,[x,y]=p[a],[u,v]=p[b];
   ctx.strokeStyle=ctx.fillStyle=sel?.b===bond?'#f07728':'#007d77';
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
   }else if(bond.w){
     // wavy bond (configuration not given)
     ctx.beginPath();ctx.moveTo(x,y);
     for(let j=1;j<=24;j++){const q=j/24,s=Math.sin(q*8*Math.PI)*unit*.07;ctx.lineTo(x+q*(u-x)+s*dx,y+q*(v-y)+s*dy)}
     ctx.stroke();
   }else for(let k=0;k<order;k++){
     const d=(k-(order-1)/2)*Math.min(.14*unit,3);
     line(x+d*dx,y+d*dy,u+d*dx,v+d*dy);
   }
 }
 p.forEach(([x,y],i)=>{
   const a=mol.atoms[i],active=d?.i===i||sel?.a===a,text=a.gen||(a.s==='C'&&!a.c&&!a.r&&!a.iso?'':(a.iso||'')+(a.s==='Mc'?'D':a.s)+(a.c?a.c>0?'+':'\u2212':'')+(a.r?'\u2022':'')),het=!!text;
   ctx.fillStyle=active?'#f07728':het?'#fff':'#007d77';
   ctx.strokeStyle=active?'#c25018':het?'#007d77':'#fff';
   ctx.lineWidth=1.35/scale;
   const r=Math.min(unit*.26,(het?9:active?6:4.2)/scale);
   ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
   if(het){
    ctx.font='bold '+Math.min(unit*.36,12/scale)*(text.length>2?.75:1)+'px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#07463f';ctx.fillText(text,x,y);
   }
 });
 // the bond being drawn
 if(d?.draw&&d.to){ctx.strokeStyle='#f07728';ctx.lineWidth=thick;ctx.setLineDash([3/scale,3/scale]);ctx.beginPath();ctx.moveTo(...p[d.i]);ctx.lineTo(...d.to.pt);ctx.stroke();ctx.setLineDash([])}
 el('undoPoint').disabled=!draft.undo.length;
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
 draft.p.forEach((a,i)=>{const dist=length2d(point,a);if(dist<d){d=dist;k=i}});
 return k;
}
function pickBond(v){
 let k=-1,d=7/overlayView().scale;
 draft.mol.bonds.forEach((b,i)=>{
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
 const k=p.findIndex((q,k)=>k!==i&&length2d(q,pt)<.3*u);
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
     const bonds=pairs(),rest=bonds.length?typical({points:d.previous,bonds}):1;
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
 }
 draft.p=p;renderOverlay();
};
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
 if(u<.1||!draft.loose&&!safeGeometry({bonds},p,u)){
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
const bondType=b=>b.o>1?String(b.o):b.st===1?'w':b.st===6?'h':b.w?'v':'1';
function showSel(){
 const a=draft?.sel?.a,b=draft?.sel?.b;
 el('selHint').hidden=!!(a||b);el('atomBox').hidden=!a;el('bondBox').hidden=!b;
 if(a){
   for(const x of el('els').children)x.setAttribute('aria-pressed',String(!a.gen&&x.dataset.el===a.s));
   for(const x of el('chg').children)x.setAttribute('aria-pressed',String(+x.dataset.chg===a.c));
   el('labelText').value=a.gen||(a.grp?.atoms[0]===a?a.grp.g.label:'');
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
function setElement(s){const a=draft.sel?.a;if(a&&(a.gen||a.s!==s))change(()=>{editTouch(draft.mol,draft.mol.atoms.indexOf(a),true);a.s=s;a.gen=null})}
function setCharge(c){const a=draft.sel?.a;if(a&&a.c!==c)change(()=>{editTouch(draft.mol,draft.mol.atoms.indexOf(a));a.c=c})}
function setLabel(){
 const a=draft.sel?.a,kind=editLabel(el('labelText').value);if(!a)return;
 if(!kind){el('editMsg').textContent=tr('この略号には対応していません。元素記号、R1 などの可変基、OMe・Ph などの略号を入力してください。');return}
 if(kind.el)return setElement(kind.el);
 change(()=>{
   const m=draft.mol;
   // a label on the first atom of an abbreviation replaces that abbreviation
   if(a.grp?.atoms[0]===a)removeAtoms(a.grp.atoms.slice(1));
   if(kind.gen){editTouch(m,m.atoms.indexOf(a),true);a.s='R';a.gen=kind.gen;a.c=0;return}
   editGroup(chosen.rd,m,draft.p,m.atoms.indexOf(a),kind);
 });
}
function setBond(type){
 const b=draft.sel?.b;if(!b||bondType(b)===type)return;
 change(()=>{
   const m=draft.mol,o=+type||1,had=b.st,deg=i=>m.bonds.filter(x=>x.a===i||x.b===i).length;
   if(o!==b.o){editTouch(m,b.a);editTouch(m,b.b)}else m.atoms[b.a].sw=m.atoms[b.b].sw=true;
   b.t=true;b.o=o;b.st=type==='w'?1:type==='h'?6:0;b.w=type==='v';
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
   if(b){b.o++;b.st=0;b.w=false;b.t=true;draft.sel={b};return}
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
el('delAtom').onclick=()=>{const a=draft.sel?.a;if(a)change(()=>{removeAtoms([a]);draft.sel=null})};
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
   const atom=k==='ArrowLeft'||k==='ArrowRight',list=atom?mol.atoms:mol.bonds,key=atom?'a':'b',n=list.length,i=list.indexOf(sel?.[key]);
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

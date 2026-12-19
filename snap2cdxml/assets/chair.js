'use strict';
// Pyranose rings drawn as chairs, as in carbohydrate and ellagitannin papers.
// The MOL file keeps the stereochemistry through wedges. The CDXML shows the
// chair without wedges at the ring atoms, so ChemDraw reads those centres as undefined.
function pyranoseRings(info){
  const rep=(info.extensions||[]).find(e=>e.name==='rdkitRepresentation');
  const rings=rep?.atomRings||[],z=i=>info.atoms[i].z??6;
  const order2=new Set(info.bonds.filter(b=>(b.bo??1)!==1).flatMap(b=>b.atoms));
  return rings.filter(r=>r.length===6&&r.filter(i=>z(i)===8).length===1&&r.every(i=>z(i)===8||z(i)===6)&&!r.some(i=>order2.has(i)));
}
function bondLines(l){const n=+l[3].slice(0,3),m=+l[3].slice(3,6);return {n,m,at:k=>4+n+k}}
// Wedge the bond from atom `from` to `to`: 1 toward the viewer, 6 away, 0 plain.
function setWedge(l,from,to,value){
  const {m,at}=bondLines(l);
  for(let k=0;k<m;k++){
    const s=l[at(k)],a=+s.slice(0,3)-1,b=+s.slice(3,6)-1;
    if(a===from&&b===to||a===to&&b===from){
      const head=a===from?s.slice(0,6):s.slice(3,6)+s.slice(0,3);
      l[at(k)]=head+s.slice(6,9)+String(value).padStart(3)+s.slice(12);return true;
    }
  }
  return false;
}
function clearWedges(l,atom){
  const {m,at}=bondLines(l);
  for(let k=0;k<m;k++){const s=l[at(k)];if(+s.slice(0,3)-1===atom&&+s.slice(9,12))l[at(k)]=s.slice(0,9)+'  0'+s.slice(12)}
}
function cipOf(rd,block){let m;try{m=rd.get_mol(block);return new Map(JSON.parse(m.get_stereo_tags()).CIP_atoms)}catch{return new Map()}finally{m?.delete()}}
const sameStructure=(rd,block,core)=>{let m;try{m=rd.get_mol(block);return !!m&&m.is_valid()&&m.get_smiles()===core}catch{return false}finally{m?.delete()}};
// Find, for each stereocentre of the ring, whether its first exocyclic substituent points toward the viewer.
function ringFaces(rd,block,core,ring,adj,stereo){
  const faces=[];
  for(const i of ring){
    const exo=adj[i].filter(j=>!ring.includes(j));
    if(!exo.length||!stereo(i)){faces.push(exo.length?{exo,up:null}:{exo,up:null});continue}
    let up=null;
    for(const [v,u] of [[1,true],[6,false]]){
      const l=block.split('\n');clearWedges(l,i);setWedge(l,i,exo[0],v);
      if(sameStructure(rd,l.join('\n'),core)){up=u;break}
    }
    if(up===null)return null;
    faces.push({exo,up});
  }
  return faces;
}
function relaxFixed(g,p,fixed,unit,steps=500){
  const {bonds,types,adj}=g,pairs=[],weight=[];
  for(let i=0;i<p.length;i++){
    for(const j of adj[i])if(j>i){pairs.push([i,j]);weight.push(1)}
    for(let x=0;x<adj[i].length;x++)for(let y=x+1;y<adj[i].length;y++){pairs.push([adj[i][x],adj[i][y]]);weight.push(.35)}
  }
  const rest=pairs.map(([a,b],k)=>weight[k]===1?unit:null);
  // 1-3 distances follow the local bond angle of the current drawing.
  pairs.forEach(([a,b],k)=>{if(rest[k]===null)rest[k]=Math.min(1.75*unit,Math.max(1.2*unit,Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1])))});
  const shown=types.map(t=>t!=='C'&&t!=='H'&&t!=='');
  for(let it=0;it<steps;it++){
    const f=p.map(()=>[0,0]);
    pairs.forEach(([a,b],k)=>{const dx=p[b][0]-p[a][0],dy=p[b][1]-p[a][1],d=Math.hypot(dx,dy)||1e-6,e=(d-rest[k])/d*.5*weight[k];
      f[a][0]+=dx*e;f[a][1]+=dy*e;f[b][0]-=dx*e;f[b][1]-=dy*e});
    for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
      if(adj[i].includes(j))continue;
      const want=shown[i]&&shown[j]?1.9*unit:.9*unit,dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],d=Math.hypot(dx,dy)||1e-6;
      if(d<want){const e=(want-d)/d*.4;f[i][0]-=dx*e;f[i][1]-=dy*e;f[j][0]+=dx*e;f[j][1]+=dy*e}
    }
    for(let i=0;i<p.length;i++)if(!fixed.has(i)){p[i][0]+=f[i][0]*.5;p[i][1]+=f[i][1]*.5}
  }
  return p;
}
// Builds one chair drawing. `turn` picks which pair of opposite ring atoms are the tips and from which side
// the chair is seen; `flip` picks the ring conformer.
function chairDrawing(r,ringInfo,turn,flip){
  const {rd,core}=r,block=r.block,g=parseBlock(block),{adj}=g;
  const mol=g.points.map(([x,y])=>[x,-y]);
  const unit=typical({points:mol,bonds:g.bonds});
  const {ring,faces}=ringInfo;
  // Orientation of the ring in the flat drawing decides which face is toward the viewer.
  let area=0;for(let k=0;k<6;k++){const a=mol[ring[k]],b=mol[ring[(k+1)%6]];area+=a[0]*b[1]-b[0]*a[1]}
  const sense=area>0?1:-1,h=.36,tilt=24*Math.PI/180;
  const P3=ring.map((_,k)=>{const f=sense*k*Math.PI/3+turn*Math.PI/3;return [Math.cos(f),Math.sin(f),(k%2?-h:h)*flip]});
  const view=([x,y,z])=>[x,z*Math.cos(tilt)+y*Math.sin(tilt)];
  const len=Math.hypot(P3[0][0]-P3[1][0],P3[0][1]-P3[1][1],P3[0][2]-P3[1][2]);
  // Scale so that drawn ring bonds have the usual length on average.
  const shown=P3.map(view),drawn=shown.reduce((t,q,k)=>t+Math.hypot(q[0]-shown[(k+1)%6][0],q[1]-shown[(k+1)%6][1]),0)/6,s=unit/drawn;
  const p=mol.map(q=>q.slice()),fixed=new Set(ring),placed=new Set(ring);
  ring.forEach((a,k)=>{const v=view(P3[k]);p[a]=[v[0]*s,v[1]*s]});
  let equatorial=0;
  ring.forEach((a,k)=>{
    const {exo,up}=faces[k];if(!exo.length)return;
    const z=P3[k][2],axial=[0,0,Math.sign(z)],rad=[P3[k][0],P3[k][1],0];
    const eq=[rad[0]*.94,rad[1]*.94,-Math.sign(z)*.33];
    // Up means toward the viewer of the flat drawing, i.e. +z here.
    const firstAxial=up===null?false:(up===(z>0));
    exo.slice(0,2).forEach((j,m)=>{
      const v=(m===0)===firstAxial?axial:eq;
      if(v===eq&&up!==null&&m===0)equatorial+=1;
      const w=view([P3[k][0]+v[0]*len,P3[k][1]+v[1]*len,P3[k][2]+v[2]*len]);
      p[j]=[w[0]*s,w[1]*s];fixed.add(j);placed.add(j);
    });
  });
  // Move each remaining part rigidly onto its new attachment points, then relax bond lengths.
  const inRing=new Set(ring),seen=new Set(),reverse=new Set();
  const comps=[];
  for(let i=0;i<p.length;i++){
    if(inRing.has(i)||seen.has(i))continue;
    const c=[i];seen.add(i);
    for(let q=0;q<c.length;q++)for(const j of adj[c[q]])if(!inRing.has(j)&&!seen.has(j)){seen.add(j);c.push(j)}
    comps.push(c);
  }
  comps.sort((a,b)=>b.length-a.length);
  for(const c of comps){
    const att=c.filter(i=>fixed.has(i));
    if(!att.length)continue;
    let best=null;
    for(const mirror of [1,-1]){
      const src=c.map(i=>[mol[i][0],mol[i][1]*mirror]);
      const A=att.map(i=>src[c.indexOf(i)]),B=att.map(i=>p[i]);
      let ang;
      if(att.length===1){
        const i=att[0],ri=adj[i].find(j=>inRing.has(j));
        const v0=[A[0][0]-mol[ri][0],A[0][1]-mol[ri][1]*mirror],v1=[B[0][0]-p[ri][0],B[0][1]-p[ri][1]];
        ang=Math.atan2(v1[1],v1[0])-Math.atan2(v0[1],v0[0]);
      }else{
        const ca=A.reduce((s,q)=>[s[0]+q[0]/A.length,s[1]+q[1]/A.length],[0,0]),cb=B.reduce((s,q)=>[s[0]+q[0]/B.length,s[1]+q[1]/B.length],[0,0]);
        let sxx=0,sxy=0;
        A.forEach((q,k)=>{const ax=q[0]-ca[0],ay=q[1]-ca[1],bx=B[k][0]-cb[0],by=B[k][1]-cb[1];sxx+=ax*bx+ay*by;sxy+=ax*by-ay*bx});
        ang=Math.atan2(sxy,sxx);
      }
      const cs=Math.cos(ang),sn=Math.sin(ang),rot=q=>[q[0]*cs-q[1]*sn,q[0]*sn+q[1]*cs];
      const RA=A.map(rot),off=[0,0];
      RA.forEach((q,k)=>{off[0]+=(B[k][0]-q[0])/A.length;off[1]+=(B[k][1]-q[1])/A.length});
      const out=src.map(q=>{const w=rot(q);return [w[0]+off[0],w[1]+off[1]]});
      let cost=0;
      out.forEach((q,k)=>{for(const j of placed)if(!c.includes(j)){const d=Math.hypot(q[0]-p[j][0],q[1]-p[j][1]);if(d<unit)cost+=unit-d}});
      cost+=RA.reduce((t,q,k)=>t+Math.hypot(q[0]+off[0]-B[k][0],q[1]+off[1]-B[k][1]),0);
      if(!best||cost<best.cost)best={cost,out,mirror};
    }
    c.forEach((i,k)=>{if(!fixed.has(i))p[i]=best.out[k];placed.add(i)});
    if(best.mirror<0)c.forEach(i=>reverse.add(i));
  }
  relaxFixed(g,p,fixed,unit);
  // the projected chair is redrawn as the standard chair (trace.js), substituents on the ideal directions
  if(typeof snapRings==='function'&&fitChair(ring.map(a=>p[a])))snapRings(g,p,new Map([[ring,'chair']]));
  const screen=p.map(([x,y])=>[x,-y]);
  let l=coordsToBlock(g,screen,reverse).split('\n');
  // Ring stereocentres get the wedge that RDKit reads correctly on the chair geometry (MOL file only).
  // Each centre is checked on its own, because the others may still carry wedges from the flat drawing.
  const ref=cipOf(rd,block);
  for(const [k,a] of ring.entries()){
    const {exo,up}=faces[k];if(up===null)continue;
    let ok=false;
    for(const v of [1,6]){const t=l.slice();clearWedges(t,a);setWedge(t,a,exo[0],v);if(cipOf(rd,t.join('\n')).get(a)===ref.get(a)){l=t;ok=true;break}}
    if(!ok){return null}
  }
  const out=l.join('\n');
  if(!sameStructure(rd,out,core)){return null}
  return {block:out,plain:ring.slice(),equatorial};
}
function chairPose(r){
  if(!r.target)return null;
  let m;
  try{
    m=r.rd.get_mol(r.block);
    const info=JSON.parse(m.get_json()).molecules[0];
    const rings=pyranoseRings(info);
    if(rings.length!==1)return null;
    const g=parseBlock(r.block);
    const stereo=i=>!!info.atoms[i].stereo&&info.atoms[i].stereo!=='unspecified';
    // Ring order: O5, C1 (the carbon with an exocyclic oxygen), C2 ... C5.
    const raw=rings[0],o=raw.find(i=>(info.atoms[i].z??6)===8);
    const nb=g.adj[o].filter(j=>raw.includes(j));
    const exoO=i=>g.adj[i].some(j=>!raw.includes(j)&&g.types[j]==='O');
    const c1=exoO(nb[0])||!exoO(nb[1])?nb[0]:nb[1],ring=[o,c1];
    while(ring.length<6)ring.push(g.adj[ring.at(-1)].find(j=>raw.includes(j)&&!ring.includes(j)));
    const faces=ringFaces(r.rd,r.block,r.core,ring,g.adj,stereo);
    if(!faces)return null;
    const info2={ring,faces};
    const options=[];
    for(const flip of [1,-1]){
      const trial=[];
      for(let turn=0;turn<6;turn++){const d=chairDrawing(r,info2,turn,flip);if(d)trial.push(d)}
      if(trial.length)options.push(...trial);
    }
    if(!options.length)return null;
    // The conformer with more equatorial substituents is preferred; the image decides the view.
    const most=Math.max(...options.map(d=>d.equatorial));
    let best=null;
    for(const d of options.filter(d=>d.equatorial===most)){
      const fit=register(d.block,r.target);
      // Chairs are drawn level; a view that fits only after a large turn is a poorer match.
      const tilt=Math.abs(wrapAngle(fit.angle)),score=fit.score-(tilt>25?.1:0);
      if(!best||score>best.score)best={...d,fit,score};
    }
    return {block:best.block,plain:best.plain,angle:0,score:best.score,method:'chair'};
  }catch{return null}finally{m?.delete()}
}

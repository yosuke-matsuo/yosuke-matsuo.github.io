'use strict';
// A hydrogen on a shared ring junction can be drawn opposite the shared edge.
// Retain the original depiction unless an independent MOL read preserves stereochemistry.
function junctions(info,block){
 const rings=info.extensions?.find(e=>e.name==='rdkitRepresentation')?.atomRings||[];
 if(rings.length<2)return [];
 const g=parseBlock(block),out=[];
 for(let i=0;i<info.atoms.length;i++){
   const a=info.atoms[i];
   if(g.types[i]!=='C'||a.impHs!==1||!['cw','ccw'].includes(a.stereo)||g.adj[i].length!==3)continue;
   const pair=rings.filter(r=>r.includes(i));
   if(pair.length!==2)continue;
   const common=pair[0].filter(j=>j!==i&&pair[1].includes(j));
   if(common.length!==1||!g.adj[i].includes(common[0]))continue;
   const wedge=g.bonds.map(([j],k)=>j===i&&[1,6].includes(+g.l[4+g.points.length+k].slice(9,12))?k:-1).filter(k=>k>=0);
   if(wedge.length===1)out.push({i,opposite:common[0],wedge:wedge[0]});
 }
 return out;
}
function showJunctions(rd,block,core,info,sites,dirs){
 const unit=typical(parseBlock(block)),field=v=>String(v).padStart(3),coord=v=>v.toFixed(4).padStart(10);
 let added=0;
 for(const {i,opposite,wedge} of sites){
   const {points,bonds,l}=parseBlock(block),na=points.length,nb=bonds.length;
   const [x,y]=points[i],[u,v]=points[opposite],d=Math.hypot(x-u,y-v);
   if(d<.01||na>=999||nb>=999)continue;
   const dir=dirs?.[i],p=dir?[x+dir[0]*unit,y+dir[1]*unit]:[x+(x-u)*unit/d,y+(y-v)*unit/d];
   if(points.some(q=>length2d(p,q)<unit*.68))continue;
   const line=4+na+wedge,prev=l[line];
   l[line]=prev.slice(0,9)+'  0'+prev.slice(12);
   l[3]=field(na+1)+field(nb+1)+l[3].slice(6);
   l.splice(4+na,0,coord(p[0])+coord(-p[1])+'    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0');
   const next=5+na+nb;
   l.splice(next,0,'');
   for(const style of [1,6]){
     l[next]=field(i+1)+field(na+1)+'  1'+field(style)+'  0  0  0';
     const test=l.join('\n');
     let m;
     try{
       m=rd.get_mol(test,JSON.stringify({removeHs:true}));
       if(!m||m.get_smiles()!==core)continue;
       block=test;info.atoms[i].impHs=0;info.atoms.push({z:1});added++;
       break;
     }finally{m?.delete()}
   }
 }
 return {block,added};
}
// Start with explicit junction H only when the original has unexplained ink
// around each junction carbon (a label or a hashed/wedged C–H). Returns the
// direction of that ink per atom, so the H follows the original drawing.
function junctionInk(r,target){
 if(!target||r.mode!==0||!r.poses?.length)return null;
 let m,info;
 try{m=r.rd.get_mol(r.block);info=JSON.parse(m.get_json()).molecules[0]}catch{return null}finally{m?.delete()}
 const sites=junctions(info,r.block);
 if(!sites.length)return null;
 const {bonds}=parseBlock(r.block),p=r.poses[0].points,unit=typical({points:p,bonds}),n=target.n;
 const toSeg=(q,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(q[0]-a[0]-t*dx,q[1]-a[1]-t*dy)};
 const dirs={};
 for(const {i} of sites){
   const [x,y]=p[i];
   let hits=0,sx=0,sy=0;
   for(let a=-180;a<180;a+=5)for(let f=.5;f<=1.1;f+=.05){
     const ex=Math.cos(a*Math.PI/180),ey=Math.sin(a*Math.PI/180);
     const q=[x+ex*unit*f,y+ey*unit*f],qx=Math.round(q[0]),qy=Math.round(q[1]);
     if(qx<1||qy<1||qx>=n-1||qy>=n-1)continue;
     if(p.some(o=>Math.hypot(q[0]-o[0],q[1]-o[1])<.45*unit))continue;
     if(bonds.some(([j,k])=>toSeg(q,p[j],p[k])<.3*unit))continue;
     if(target.dist[qy*n+qx]<=1){hits++;sx+=ex;sy+=ey}
   }
   const len=Math.hypot(sx,sy);
   if(hits<4||len<.5*hits)return null;
   dirs[i]=[sx/len,sy/len];
 }
 return dirs;
}

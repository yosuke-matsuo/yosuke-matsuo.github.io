'use strict';
// Reads atom positions from the drawing itself: strokes, junctions and text labels are
// traced from the image and matched to the recognized molecule graph. When the match
// is complete and every bond lies on ink, the molecule is drawn at those positions.

const TRACE_LETTERS='OHNSCFPBIlrMeAtcnisaTDERLZbhmouy';
let traceTemplates=null;
// The likeness of two marks: the ink they share over the ink of both. Nothing is compared where even the amounts of ink tell that
// it stays below the best so far.
function alike(q,t,best=0){
  const sum=z=>{let s=0;for(let i=0;i<z.v.length;i++)s+=z.v[i];return s},a=q.sum??=sum(q),b=t.sum??=sum(t);if(Math.min(a,b)/Math.max(a,b,1e-6)<best-1e-4)return 0;
  const u=q.v,v=t.v;let inter=0;for(let i=0;i<u.length;i++)inter+=u[i]<v[i]?u[i]:v[i];return inter/(a+b-inter+1e-6)}
function letterVector(mask,w,h){
  let x0=w,y0=h,x1=-1,y1=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  if(x1<0)return null;
  const bw=x1-x0+1,bh=y1-y0+1,s=Math.max(bw,bh),ox=(s-bw)>>1,oy=(s-bh)>>1,N=24,out=new Float32Array(N*N);
  // (the ink of each cell from running sums over the box of the mark)
  const I=new Int32Array((bw+1)*(bh+1)),cx=v=>v<0?0:v>bw?bw:v,cy=v=>v<0?0:v>bh?bh:v;
  for(let y=0;y<bh;y++){let r=0;for(let x=0;x<bw;x++){if(mask[(y+y0)*w+x+x0])r++;I[(y+1)*(bw+1)+x+1]=I[y*(bw+1)+x+1]+r}}
  for(let v=0;v<N;v++){const a=Math.floor(v*s/N),b=Math.ceil((v+1)*s/N),ya=cy(a-oy)*(bw+1),yb=cy(b-oy)*(bw+1);
    for(let u=0;u<N;u++){const c=Math.floor(u*s/N),d=Math.ceil((u+1)*s/N),xa=cx(c-ox),xb=cx(d-ox),n=(b-a)*(d-c);
      out[v*N+u]=n?(I[yb+xb]-I[ya+xb]-I[yb+xa]+I[ya+xa])/n:0}}
  // light blur, as in the reference implementation
  const b=new Float32Array(N*N);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){let s2=0,k=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X>=0&&X<N&&Y>=0&&Y<N){const wgt=(dx?1:2)*(dy?1:2);s2+=out[Y*N+X]*wgt;k+=wgt}}b[y*N+x]=s2/k}
  return {v:b,asp:bw/bh};
}
function templates(){
  if(traceTemplates)return traceTemplates;
  traceTemplates=[];
  const c=document.createElement('canvas');c.width=c.height=160;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  for(const font of ['80px Arial, "Liberation Sans", Helvetica, sans-serif','bold 80px Arial, "Liberation Sans", Helvetica, sans-serif']){
    for(const ch of TRACE_LETTERS){
      ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=font;ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);
      for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
      const t=letterVector(m,160,160);if(t)traceTemplates.push({ch,...t});
    }
  }
  return traceTemplates;
}
function readLetter(mask,w,h){
  const q=letterVector(mask,w,h);if(!q)return [null,0];
  let best=[null,0];
  for(const t of templates()){
    if(Math.abs(Math.log((q.asp+1e-3)/(t.asp+1e-3)))>.45)continue;
    const s=alike(q,t,best[1]);if(s>best[1])best=[t.ch,s];
  }
  // (a ring that is closed all round is no C)
  if((best[0]==='C'||best[0]==='c')&&closedRing(mask,w,h))best=[best[0]==='C'?'O':'o',best[1]];
  return best;
}
// The letter a mark is in print with serifs (Times), with its score
let traceSerifLetters=null;
function readSerifLetter(mask,w,h){
  if(!traceSerifLetters){traceSerifLetters=[];const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const bold of ['','bold '])for(const ch of 'CNOHFSPIBRArleac'){ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=bold+'80px "Times New Roman", "Liberation Serif", Times, serif';ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;const t=letterVector(m,160,160);if(t)traceSerifLetters.push({ch,...t})}}
  const q=letterVector(mask,w,h);if(!q)return [null,0];let best=[null,0];
  for(const t of traceSerifLetters){if(Math.abs(Math.log((q.asp+1e-3)/(t.asp+1e-3)))>.45)continue;const s=alike(q,t,best[1]);if(s>best[1])best=[t.ch,s]}
  return best}
// Whether the mark encloses one wide white space
function closedRing(mask,w,h){
  const W=w+2,H=h+2,seen=new Uint8Array(W*H),st=[0];seen[0]=1;let out=1,ink=0;const at=(x,y)=>x>0&&y>0&&x<=w&&y<=h&&mask[(y-1)*w+x-1];
  for(let i=0;i<w*h;i++)if(mask[i])ink++;
  while(st.length){const i=st.pop(),x=i%W,y=(i-x)/W;for(const [X,Y] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){if(X<0||Y<0||X>=W||Y>=H||seen[Y*W+X]||at(X,Y))continue;seen[Y*W+X]=1;out++;st.push(Y*W+X)}}
  return W*H-out-ink>.12*w*h}
// Digits 0-9 in the fonts of the letter templates, for atom numbers set beside the structure.
let traceNumbers=null;
// The digit a mark is in print with serifs (Times), with its score
let traceSerif=null;
function readSerif(mask,w,h){
  if(!traceSerif){traceSerif=[];const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const bold of ['','bold '])for(const ch of '0123456789'){ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=bold+'80px "Times New Roman", "Liberation Serif", Times, serif';ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
      const t=letterVector(m,160,160);if(t)traceSerif.push({ch,...t})}}
  const q=letterVector(mask,w,h);if(!q)return [null,0];let best=[null,0];
  for(const t of traceSerif){if(Math.abs(Math.log((q.asp+1e-3)/(t.asp+1e-3)))>.45)continue;
    let a=0,b=0;for(let i=0;i<q.v.length;i++){a+=Math.min(q.v[i],t.v[i]);b+=Math.max(q.v[i],t.v[i])}const sc=a/(b+1e-6);if(sc>best[1])best=[t.ch,sc]}
  return best;
}
function readDigit(mask,w,h){
  if(!traceNumbers){traceNumbers=[];const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const font of ['80px Arial, "Liberation Sans", Helvetica, sans-serif','bold 80px Arial, "Liberation Sans", Helvetica, sans-serif'])for(const ch of '0123456789'){
      ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=font;ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
      const t=letterVector(m,160,160);if(t)traceNumbers.push({ch,...t})}}
  const q=letterVector(mask,w,h);if(!q)return [null,0];let best=[null,0];
  for(const t of traceNumbers){if(Math.abs(Math.log((q.asp+1e-3)/(t.asp+1e-3)))>.45)continue;
    const sc=alike(q,t,best[1]);if(sc>best[1])best=[t.ch,sc]}
  return best;
}
function components(bin,W,H){
  const lab=new Int32Array(W*H),stats=[null];let n=0;const q=new Int32Array(W*H);
  for(let i=0;i<W*H;i++){
    if(!bin[i]||lab[i])continue;
    n++;let h=0,t=0;q[t++]=i;lab[i]=n;let x0=W,y0=H,x1=0,y1=0,area=0;
    while(h<t){const p=q[h++],x=p%W,y=(p-x)/W;area++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const k=Y*W+X;if(bin[k]&&!lab[k]){lab[k]=n;q[t++]=k}}}
    stats.push({x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,area});
  }
  return {lab,stats,n};
}
// Zhang-Suen thinning on a binary image. A line at exactly 45 degrees, thinned to a staircase, is taken away step by step from its
// end, down to nothing: a stretch of ink left without its middle line gets it from a second thinning in which such ends stay.
function thinImage(src,W,H){
  const img=thinStep(src,W,H,2),D=14,dist=new Int32Array(W*H).fill(-1);let queue=[];
  for(let i=0;i<img.length;i++)if(img[i]){dist[i]=0;queue.push(i)}
  const near=(i,f)=>{const x=i%W,y=(i-x)/W;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if((dx||dy)&&X>=0&&Y>=0&&X<W&&Y<H&&src[Y*W+X])f(Y*W+X)}};
  for(let q=0;q<queue.length;q++)near(queue[q],j=>{if(dist[j]<0){dist[j]=dist[queue[q]]+1;queue.push(j)}});
  let alt=null;const seen=new Uint8Array(W*H);
  for(let i=0;i<src.length;i++){if(!src[i]||seen[i]||dist[i]>=0&&dist[i]<=D)continue;
    const part=[i];seen[i]=1;let x0=W,x1=0,y0=H,y1=0;
    for(let q=0;q<part.length;q++){const x=part[q]%W,y=(part[q]-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);near(part[q],j=>{if(!seen[j]&&(dist[j]<0||dist[j]>D)){seen[j]=1;part.push(j)}})}
    const far=part.reduce((m,p)=>Math.max(m,dist[p]<0?1e9:dist[p]),0);if(Math.max(x1-x0,y1-y0)<D||far<1.7*D)continue;
    const take=new Set(part);let edge=part;for(let k=0;k<D;k++){const next=[];for(const p of edge)near(p,j=>{if(!take.has(j)){take.add(j);next.push(j)}});edge=next}
    // (the broad end of a wedge lies off the middle line as well, but not far beside its own width)
    let half=0;{const depth=new Map(),q=[];for(const p of take){let k=0;near(p,()=>k++);if(k<8){depth.set(p,1);q.push(p)}}
      for(let n=0;n<q.length;n++){half=Math.max(half,depth.get(q[n]));near(q[n],j=>{if(take.has(j)&&!depth.has(j)){depth.set(j,depth.get(q[n])+1);q.push(j)}})}}
    if(far<4*Math.min(half,D))continue;
    alt=alt||thinStep(src,W,H,3);
    for(const p of take)img[p]=alt[p]}
  return img;
}
function thinStep(src,W,H,keep){
  const img=Uint8Array.from(src);let pts=[];
  for(let i=0;i<img.length;i++)if(img[i])pts.push(i);
  const at=(x,y)=>x>=0&&y>=0&&x<W&&y<H?img[y*W+x]:0;
  for(let changed=true,round=0;changed;round++){
    changed=false;const least=round<2?2:keep;
    for(const step of [0,1]){
      const del=[];
      for(const i of pts){
        if(!img[i])continue;const x=i%W,y=(i-x)/W;
        const P=[at(x,y-1),at(x+1,y-1),at(x+1,y),at(x+1,y+1),at(x,y+1),at(x-1,y+1),at(x-1,y),at(x-1,y-1)];
        const B=P.reduce((a,b)=>a+b,0);if(B<least||B>6)continue;
        let A=0;for(let k=0;k<8;k++)if(!P[k]&&P[(k+1)%8])A++;if(A!==1)continue;
        if(step===0?(P[0]*P[2]*P[4]||P[2]*P[4]*P[6]):(P[0]*P[2]*P[6]||P[0]*P[4]*P[6]))continue;
        del.push(i);
      }
      if(del.length){changed=true;for(const i of del)img[i]=0}
    }
    pts=pts.filter(i=>img[i]);
  }
  return img;
}
function straightness(mask,w,h){
  const sk=thinImage(mask,w,h);let n=0,mx=0,my=0;
  for(let i=0;i<sk.length;i++)if(sk[i]){n++;mx+=i%w;my+=Math.floor(i/w)}
  if(n<3)return {line:true,vx:0};
  mx/=n;my/=n;let sxx=0,syy=0,sxy=0;
  for(let i=0;i<sk.length;i++)if(sk[i]){const dx=i%w-mx,dy=Math.floor(i/w)-my;sxx+=dx*dx;syy+=dy*dy;sxy+=dx*dy}
  const tr=sxx+syy,det=sxx*syy-sxy*sxy,disc=Math.sqrt(Math.max(0,tr*tr/4-det)),l1=tr/2+disc,l2=Math.max(0,tr/2-disc);
  const vx=sxy!==0?(l1-syy):(sxx>=syy?1:0),vy=sxy!==0?sxy:(sxx>=syy?0:1),nv=Math.hypot(vx,vy)||1;
  return {line:Math.sqrt(l2/Math.max(l1,1e-6))<.12,vx:vx/nv};
}
function rdp(pts,eps){
  if(pts.length<3)return pts;
  const [ax,ay]=pts[0],[bx,by]=pts[pts.length-1],dx=bx-ax,dy=by-ay,n=Math.hypot(dx,dy);
  let imax=0,dmax=-1;
  for(let i=1;i<pts.length-1;i++){const [px,py]=pts[i];const d=n<1e-9?Math.hypot(px-ax,py-ay):Math.abs(dx*(py-ay)-dy*(px-ax))/n;if(d>dmax){dmax=d;imax=i}}
  if(dmax>eps){const l=rdp(pts.slice(0,imax+1),eps),r=rdp(pts.slice(imax),eps);return l.slice(0,-1).concat(r)}
  return [pts[0],pts[pts.length-1]];
}
// Image -> {ink, W, H, cap, labels, graph}
// Shaded drawings (faces of rings drawn in perspective, filled with a pale colour or a grey that fades to white): when many
// pale pixels lie well away from any line, everything lighter than a line is erased; the lines, the letters and their dark
// cores stay, and drawings without such shading are left as they are
function eraseFills(d,dark,W,H,size){
  const n=W*H,lum=new Float32Array(n);for(let i=0;i<n;i++)lum[i]=.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];
  // a wide patch of a bright strong colour (a disc of cyan or yellow behind an atom) is as dark as a line in one of its three
  // colours: it goes first, with its rim; the black letters and lines on it stay
  const asLetter=(C,k)=>{const s=C.stats[k];if(s.h>.22*size||s.w>.22*size||s.area>.75*s.w*s.h)return false;
    // (black ink inside its extent: a disc behind a black letter)
    {let k=0;for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(lum[y*W+x]<60)k++;if(k>.04*s.w*s.h)return false}
    const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===k?1:0;return readLetter(m,s.w,s.h)[1]>=.6};
  let disc=false;{const B=new Uint8Array(n);let c=0;for(let i=0;i<n;i++)if(lum[i]>120&&Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2])>110){B[i]=1;c++}
    if(c>100){const C=components(B,W,H),q=Math.max(4,Math.round(6*size/300)),full=new Set();
      // (a filled square of q pixels to each side lies inside it)
      const I=new Uint32Array((W+1)*(H+1));for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=B[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}
      for(let y=q;y<H-q;y+=2)for(let x=q;x<W-q;x+=2){const k=C.lab[y*W+x];if(!k||full.has(k))continue;const x0=x-(q>>1),x1=x+(q>>1),y0=y-(q>>1),y1=y+(q>>1);if(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0]===(x1-x0)*(y1-y0))full.add(k)}
      // (or a highlighter stroke along black bonds and letters: much of its outline lies against black ink)
      {const rim=new Uint32Array(C.stats.length),black=new Uint32Array(C.stats.length),near=(x,y,dx,dy)=>{for(let k=1;k<=4;k++){const X=x+dx*k,Y=y+dy*k;if(X<0||Y<0||X>=W||Y>=H)return false;const j=(Y*W+X)*4;if(lum[Y*W+X]<70)return Math.max(d[j],d[j+1],d[j+2])-Math.min(d[j],d[j+1],d[j+2])<60;if(lum[Y*W+X]>235)return false}return false};
        for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const k=C.lab[y*W+x];if(!k)continue;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])if(!B[(y+dy)*W+x+dx]){rim[k]++;if(near(x,y,dx,dy))black[k]++}}
        for(let k=1;k<C.stats.length;k++)if(rim[k]>30&&black[k]>.3*rim[k])full.add(k);
        // (a letter in bold print of a small picture is no patch: its strokes leave much of its extent open and no black ink runs over it)
        for(const k of [...full])if(black[k]<=.05*rim[k]&&asLetter(C,k))full.delete(k)}
      if(full.size){disc=true;const R=2,seed=[];for(let i=0;i<n;i++)if(full.has(C.lab[i]))seed.push(i);
        for(const i of seed){const x=i%W,y=(i-x)/W;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(lum[j]>90)dark[j]=0}}}}}
  // the same in a flat neutral grey (a disc that marks an atom) or a flat pale colour (a sugar ring filled with it) in a drawing
  // whose lines are black
  {const G=new Uint8Array(n),sat=i=>Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2]);let c=0,black=0;
    for(let i=0;i<n;i++){if(lum[i]<50)black++;if(lum[i]>120&&lum[i]<215&&sat(i)<16||lum[i]>140&&lum[i]<245&&sat(i)>28){G[i]=1;c++}}
    if(c>100&&black>200){const C=components(G,W,H),q=Math.max(4,Math.round(6*size/300)),m=q>>1,flat=(x,y)=>{const v=lum[y*W+x];for(let dy=-m;dy<=m;dy+=2)for(let dx=-m;dx<=m;dx+=2){const j=(y+dy)*W+x+dx;if(!G[j]||Math.abs(lum[j]-v)>10)return false}return true},full=new Map();
      for(let y=q;y<H-q;y+=2)for(let x=q;x<W-q;x+=2){const k=C.lab[y*W+x];if(k&&!full.has(k)&&C.stats[k].w<.2*size&&C.stats[k].h<.2*size&&flat(x,y))full.set(k,lum[y*W+x])}
      for(const k of [...full.keys()])if(asLetter(C,k))full.delete(k);
      if(full.size){const R=Math.max(2,Math.round(size/170)),seed=[];for(let i=0;i<n;i++)if(full.has(C.lab[i]))seed.push(i);
        for(const i of seed){const x=i%W,y=(i-x)/W,v=full.get(C.lab[i]);for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(lum[j]>.72*v)dark[j]=0}}}}}
  const runs=[];for(let y=0;y<H;y++){let r=0;for(let x=0;x<=W;x++){if(x<W&&dark[y*W+x]>128)r++;else{if(r)runs.push(r);r=0}}}
  if(runs.length<20)return;runs.sort((p,q)=>p-q);const s=Math.max(2,runs[runs.length>>1]);
  // chamfer (3-4) distances (3 per pixel): from each pixel to the nearest line pixel (as dark as the strokes measured above,
  // in any colour), and to the nearest white pixel
  const cham=seed=>{const D=new Uint32Array(n);for(let i=0;i<n;i++)D[i]=seed(i)?0:1e7;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(!D[i])continue;let v=D[i];
      if(x>0)v=Math.min(v,D[i-1]+3);if(y>0){v=Math.min(v,D[i-W]+3);if(x>0)v=Math.min(v,D[i-W-1]+4);if(x<W-1)v=Math.min(v,D[i-W+1]+4)}D[i]=v}
    for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){const i=y*W+x;if(!D[i])continue;let v=D[i];
      if(x<W-1)v=Math.min(v,D[i+1]+3);if(y<H-1){v=Math.min(v,D[i+W]+3);if(x<W-1)v=Math.min(v,D[i+W+1]+4);if(x>0)v=Math.min(v,D[i+W-1]+4)}D[i]=v}
    return D};
  const D=cham(i=>dark[i]>128),E=cham(i=>dark[i]<=40);
  // pale pixels more than three strokes from any line and more than a stroke inside the pale area (a thin grey line or the
  // soft edge of a blurred one is not), counted in patches: a face is a wide patch
  const fm=new Uint8Array(n);for(let i=0;i<n;i++)if(dark[i]>40&&D[i]>3*3*s&&E[i]>3*s)fm[i]=1;
  // (in a drawing with pale grey bonds the lines themselves are such pixels: a face is also clearly wider than a line)
  const FC=components(fm,W,H),deep=new Uint32Array(FC.stats.length),wide=15*size/300;for(let i=0;i<n;i++)if(fm[i])deep[FC.lab[i]]=Math.max(deep[FC.lab[i]],E[i]);
  const isFace=k=>!!FC.stats[k]&&FC.stats[k].area>20*s*s&&deep[k]>=wide;
  let far=0;for(let k=1;k<FC.stats.length;k++)if(isFace(k))far+=FC.stats[k].area;
  if(far<20*s*s)return disc;
  // the pale ink of the faces goes: each patch of pale pixels (any colour lighter than the strokes) that holds a face;
  // pale lines and letters elsewhere (a bond or a label drawn in green or red) stay
  // (lines in a pale grey across a coloured face, clearly darker than it, are no part of it: their middle stays; the
  // darker coloured rim of a shaded face goes with it)
  const sat=i=>Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2]);
  const fv=[],fs=[];for(let i=0;i<n;i+=3)if(fm[i]&&isFace(FC.lab[i])){fv.push(dark[i]);fs.push(sat(i))}fv.sort((p,q)=>p-q);fs.sort((p,q)=>p-q);
  const fl=fv.length?fv[fv.length>>1]:255,lineAt=Math.max(1.5*fl,fl+35),fsat=fs.length?fs[fs.length>>1]:0,tinted=fsat>40;
  const pm=new Uint8Array(n);for(let i=0;i<n;i++)if(dark[i]>40&&lum[i]>90&&!(tinted&&dark[i]>lineAt&&sat(i)<=fsat))pm[i]=1;
  const PC=components(pm,W,H),face=new Uint8Array(PC.stats.length);
  for(let i=0;i<n;i++)if(fm[i]&&PC.lab[i]&&isFace(FC.lab[i]))face[PC.lab[i]]=1;
  // (a pale line stands on white: a narrow pale strip between dark lines is a part of a face too)
  const white=new Uint32Array(PC.stats.length),edge=new Uint32Array(PC.stats.length);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x,k=PC.lab[i];if(!k||face[k])continue;
    for(const j of [i-1,i+1,i-W,i+W])if(!pm[j]){edge[k]++;if(dark[j]<=40)white[k]++}}
  for(let k=1;k<PC.stats.length;k++)if(!face[k]&&white[k]<.5*edge[k])face[k]=1;
  for(let i=0;i<n;i++)if(face[PC.lab[i]])dark[i]=0;return true}
// A Y of thin strokes: two arms from the upper corners that meet about halfway down, and an upright stem in the middle below.
function forkY(m,w,h){
  if(w<.7*h||w>1.1*h)return false;let ok=0,n=0;
  const runs=y=>{const r=[];let a=-1;for(let x=0;x<=w;x++){const v=x<w&&m[y*w+x];if(v&&a<0)a=x;if(!v&&a>=0){r.push([(a+x-1)/2/w,(x-a)/w]);a=-1}}return r};
  for(let y=0;y<h;y++){const q=y/(h-1),r=runs(y);
    if(q<.04||q>.96||q>.38&&q<.68)continue;n++;
    if(q>=.68){if(r.length===1&&Math.abs(r[0][0]-.5)<.08&&r[0][1]<.25)ok++}
    else{const e=(.5-.06)*(1-q/.55)+.02;if(r.length===2&&r.every(z=>z[1]<.3)&&Math.abs(.5-r[0][0]-e)<.12&&Math.abs(r[1][0]-.5-e)<.12)ok++}}
  return n>8&&ok>=.9*n}
function crossX(weak,W,H,s){
  const p=Math.round(.25*Math.max(s.w,s.h)),X0=Math.max(0,s.x-p),Y0=Math.max(0,s.y-p),X1=Math.min(W,s.x+s.w+p),Y1=Math.min(H,s.y+s.h+p);
  // the faint ink joined to the middle of the mark
  const cx=Math.round(s.x+s.w/2),cy=Math.round(s.y+s.h/2),seen=new Set(),st=[];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const j=(cy+dy)*W+cx+dx;if(weak[j]&&!seen.has(j)){seen.add(j);st.push(j)}}
  if(!st.length)return false;
  while(st.length){const j=st.pop(),x=j%W,y=(j-x)/W;for(const k of [j-1,j+1,j-W,j+W]){const kx=k%W,ky=(k-kx)/W;
    if(kx<X0||kx>=X1||ky<Y0||ky>=Y1||seen.has(k)||!weak[k])continue;seen.add(k);st.push(k)}}
  let x0=1e9,x1=-1,y0=1e9,y1=-1;for(const j of seen){const x=j%W,y=(j-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  const w=x1-x0+1,h=y1-y0+1;if(w<.6*h||h<.6*w||x0===X0||y0===Y0||x1===X1-1||y1===Y1-1)return false;
  const at=(fx,fy,r)=>{for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++)if(seen.has(Math.round(y0+fy*(h-1)+dy)*W+Math.round(x0+fx*(w-1)+dx)))return true;return false};
  const r=Math.max(1,Math.round(.08*Math.max(w,h)));
  // both diagonals inked along their length, the middle of each side empty
  for(let f=.08;f<=.93;f+=.07){if(!at(f,f,r)||!at(f,1-f,r))return false}
  if(at(.5,.04,r)||at(.5,.96,r)||at(.04,.5,r)||at(.96,.5,r))return false;
  // and nothing else: most of the ink lies near one of the diagonals
  let near=0;for(const j of seen){const x=(j%W-x0)/(w-1),y=((j-j%W)/W-y0)/(h-1);if(Math.min(Math.abs(x-y),Math.abs(x+y-1))<.2)near++}
  return near>=.9*seen.size}
// An N with serifs (thin upright strokes with feet, which the letter shapes compared above do not have): in the rows of its middle
// three separate strokes, the outer two upright near the sides and the one between them running evenly from the left to the right
function serifN(weak,W,H,s){
  if(!(s.w>.7*s.h&&s.w<1.35*s.h))return false;const mids=[];let rows=0,L=[],R=[];
  for(let y=Math.round(s.y+.3*s.h);y<s.y+.7*s.h&&y<H;y++){rows++;const runs=[];
    for(let x=s.x;x<s.x+s.w;x++)if(weak[y*W+x]){const r=runs[runs.length-1];if(r&&r[1]===x-1)r[1]=x;else runs.push([x,x])}
    if(runs.length!==3)continue;const c=runs.map(r=>((r[0]+r[1])/2-s.x)/s.w);L.push(c[0]);R.push(c[2]);mids.push([(y-s.y)/s.h,c[1]])}
  if(rows<4||mids.length<.7*rows)return false;const span=v=>Math.max(...v)-Math.min(...v);
  if(Math.max(...L)>.35||Math.min(...R)<.65||span(L)>.1||span(R)>.1)return false;
  const [y0,x0]=mids[0],[y1,x1]=mids[mids.length-1],k=(x1-x0)/(y1-y0);
  return k>.45&&k<1.3&&mids.every(([y,x])=>Math.abs(x-x0-k*(y-y0))<.06)}
// zoom: how many times larger than usual the drawing is looked at (small letters in a wide picture)
// A bond drawn as a row of dashes (a bond of the plane behind, a bond being formed): one loose dash or more in line between two line
// ends, all of one width with even gaps. The gaps are closed, so that the bond is traced as a line; the places are returned.
function dashedBonds(dark,W,H,u,big){
  const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(dark[i]>110)m[i]=1;const on=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<W&&y<H&&m[y*W+x]===1},out=[];
  const C=components(m,W,H),P=new Map();
  for(let j=1;j<C.stats.length;j++){const s=C.stats[j];if(!s||s.area<2*u*u||Math.hypot(s.w,s.h)>.06*big)continue;let c=0,x0=0,y0=0,xx=0,xy=0,yy=0;
    for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===j){c++;x0+=x;y0+=y;xx+=x*x;xy+=x*y;yy+=y*y}
    x0/=c;y0/=c;xx=xx/c-x0*x0;xy=xy/c-x0*y0;yy=yy/c-y0*y0;const t=.5*Math.atan2(2*xy,xx-yy),r=Math.hypot((xx-yy)/2,xy),e=(xx+yy)/2,len=Math.sqrt(12*(e+r)),w=Math.sqrt(12*Math.max(0,e-r));
    if(len>1.8*w&&len<9*w&&w<.012*big&&c>.9*len*w&&c<1.1*len*w)P.set(j,{j,x:x0,y:y0,ux:Math.cos(t),uy:Math.sin(t),len,w})}
  const used=new Set();
  for(const p of P.values()){if(used.has(p.j))continue;const row=[p.j],gaps=[];let ends=[];
    for(const g of [1,-1]){let a=p,ux=p.ux*g,uy=p.uy*g;for(let n=0;n<12;n++){
        // the next ink ahead, and how far it runs on in this direction, one line wide
        let e=a.len/2+1,k=0;const at=(q,v=0)=>on(a.x+ux*q-uy*v,a.y+uy*q+ux*v);while(k<1.6*a.len&&!at(e)&&!at(e,.6*a.w)&&!at(e,-.6*a.w)){e+=.5;k+=.5}
        if(k<.25*a.len||k>=1.6*a.len)break;let v=[0,.6*a.w,-.6*a.w].find(v=>at(e+1,v));if(v===undefined)break;let r=0;while(r<1.5*a.len&&at(e+r,v))r+=.5;if(r<.4*a.len)break;
        let wide=0;for(let h=1;h<3*a.w&&at(e+.3*a.len,v+h);h++)wide++;for(let h=1;h<3*a.w&&at(e+.3*a.len,v-h);h++)wide++;if(wide+1>1.8*a.w)break;
        // (a line end stands free on both sides; the leg of a letter, NH below NH2, has the rest of its letter beside it)
        let letter=false;for(const f of [1,.15*a.len,.3*a.len])for(const g of [1,-1])for(let h=1.5*a.w;h<7*a.w&&!letter;h++)if(at(e+f,v+g*h))letter=true;if(letter)break;
        gaps.push(k);const X=Math.round(a.x+ux*(e+1)-uy*v),Y=Math.round(a.y+uy*(e+1)+ux*v),q=P.get(C.lab[Y*W+X]);
        if(!q){ends.push([a.x+ux*(e+.2*a.len)-uy*v,a.y+uy*(e+.2*a.len)+ux*v]);break}
        if(row.includes(q.j)||Math.abs(q.ux*ux+q.uy*uy)<.97)break;row.push(q.j);const s=q.ux*ux+q.uy*uy>0?1:-1;a=q;ux=q.ux*s;uy=q.uy*s}}
    if(ends.length!==2||Math.max(...gaps)>1.7*Math.min(...gaps))continue;const [A,B]=ends,l=Math.hypot(B[0]-A[0],B[1]-A[1]);if(l>.3*big)continue;
    const vx=(B[0]-A[0])/l,vy=(B[1]-A[1])/l;if(row.some(j=>{const q=P.get(j);return Math.abs((q.x-A[0])*vy-(q.y-A[1])*vx)>.8*p.w||Math.abs(q.ux*vx+q.uy*vy)<.97}))continue;
    // (the dashed second line of a double bond has the full line beside it)
    let side=0,all=0;for(let k=0;k<=l;k+=2){all++;for(const g of [1,-1]){let hit=false;for(let h=1.5*p.w;h<.03*big;h++)if(on(A[0]+vx*k-g*vy*h,A[1]+vy*k+g*vx*h)){hit=true;break}if(hit){side++;break}}}if(side>.5*all)continue;
    row.forEach(j=>used.add(j));for(let k=0;k<=l;k+=.5)for(let h=-p.w/2;h<=p.w/2;h+=.5){const i=Math.round(A[1]+vy*k+vx*h)*W+Math.round(A[0]+vx*k-vy*h);dark[i]=Math.max(dark[i],230)}
    out.push({A:{x:A[0],y:A[1]},B:{x:B[0],y:B[1]}})}
  return out}
// Dotted arrows (NOE correlations between two H, running in a bow over the drawing): a long row of short dashes one behind the other,
// each lying along the row, with a filled head at one end or both. Their dashes and heads are taken out of the ink.
function dottedArrows(dark,W,H,u,big){
  const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(dark[i]>110)m[i]=1;
  const C=components(m,W,H),P=[];
  for(let j=1;j<C.stats.length;j++){const s=C.stats[j];if(!s||s.area<2*u*u||Math.hypot(s.w,s.h)>.09*big)continue;let c=0,x0=0,y0=0,xx=0,xy=0,yy=0;
    for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===j){c++;x0+=x;y0+=y;xx+=x*x;xy+=x*y;yy+=y*y}
    x0/=c;y0/=c;xx=xx/c-x0*x0;xy=xy/c-x0*y0;yy=yy/c-y0*y0;const t=.5*Math.atan2(2*xy,xx-yy),r=Math.hypot((xx-yy)/2,xy),e=(xx+yy)/2;
    P.push({j,x:x0,y:y0,ux:Math.cos(t),uy:Math.sin(t),len:Math.sqrt(12*(e+r)),w:Math.sqrt(12*Math.max(0,e-r)),fill:c})}
  let D=P.filter(p=>p.len<.04*big&&p.w<.014*big&&p.len>1.3*p.w&&p.fill>.7*p.len*p.w);if(D.length<6)return;{const w=D.map(p=>p.w).sort((a,b)=>a-b)[D.length>>1];D=D.filter(p=>p.w<1.7*w)}const all=[],tops=[],ends=[];
  const next=(p,g)=>{let b=null;for(const q of D){const l=Math.hypot(q.x-p.x,q.y-p.y),e=l-(p.len+q.len)/2;if(q===p||e>.055*big||q.len>2.2*p.len||p.len>2.2*q.len)continue;const vx=(q.x-p.x)/l*g,vy=(q.y-p.y)/l*g;
    if(p.ux*vx+p.uy*vy>.85&&Math.abs(q.ux*vx+q.uy*vy)>.85&&(!b||l<b.l))b={q,l}}return b?.q};
  const back=(p,q)=>next(q,1)===p||next(q,-1)===p,seen=new Set();
  for(const p of D){if(seen.has(p))continue;const row=[p];seen.add(p);
    for(const g of [1,-1]){let a=p,h=g;for(;;){const q=next(a,h);if(!q||seen.has(q)||!back(a,q))break;seen.add(q);g>0?row.push(q):row.unshift(q);h=(q.x-a.x)*q.ux+(q.y-a.y)*q.uy>0?1:-1;a=q}}
    if(row.length<3)continue;const w=row.map(q=>q.w).sort((a,b)=>a-b)[row.length>>1],heads=[];
    for(const [e,o] of [[row[0],row[1]],[row[row.length-1],row[row.length-2]]]){const l=Math.hypot(e.x-o.x,e.y-o.y),vx=(e.x-o.x)/l,vy=(e.y-o.y)/l;
      const h=P.filter(q=>!row.includes(q)&&q.w>1.7*w&&q.w<6*w&&q.len<.06*big&&q.fill<.98*q.len*q.w&&q.fill>.7*q.len*q.w&&q.len>1.3*q.w).map(q=>({q,l:Math.hypot(q.x-e.x,q.y-e.y)})).filter(({q,l})=>l<e.len/2+q.len/2+.035*big&&((q.x-e.x)*vx+(q.y-e.y)*vy)/l>.8).sort((a,b)=>a.l-b.l)[0];if(h)heads.push(h.q)}
    if(!heads.length||heads.length<2&&row.length<5)continue;all.push(...row,...heads);tops.push(...heads);for(const [e,o] of [[row[0],row[1]],[row[row.length-1],row[row.length-2]]])ends.push([e,o,w])}
  // (two heads back to back, no room for a dash between them)
  if(tops.length>1){const like=P.filter(p=>!all.includes(p)&&tops.some(h=>Math.abs(p.len/h.len-1)<.25&&Math.abs(p.w/h.w-1)<.2&&p.fill<.98*p.len*p.w&&p.fill>.8*p.len*p.w));all.push(...like.filter(p=>like.some(q=>q!==p&&Math.hypot(q.x-p.x,q.y-p.y)<2.2*p.len)))}
  // (a head beyond a line that the arrow runs across: the piece of dash caught between the lines goes, the lines stay)
  if(tops.length>2)for(const p of P){if(all.includes(p)||!tops.some(h=>Math.abs(p.len/h.len-1)<.25&&Math.abs(p.w/h.w-1)<.2&&p.fill<.98*p.len*p.w&&p.fill>.8*p.len*p.w))continue;
    const on=ends.find(([e,o])=>{const l=Math.hypot(p.x-e.x,p.y-e.y),k=Math.hypot(e.x-o.x,e.y-o.y);return l<.13*big&&((p.x-e.x)*(e.x-o.x)+(p.y-e.y)*(e.y-o.y))/l/k>.8});if(!on)continue;all.push(p);
    const [e,,w]=on,l=Math.hypot(p.x-e.x,p.y-e.y),vx=(p.x-e.x)/l,vy=(p.y-e.y)/l,bent=.02*big,cut=[];
    for(let k=e.len/2;k<l-p.len/2;k+=.5)for(let h=-bent;h<=bent;h+=.5){const X=Math.round(e.x+vx*k-vy*h),Y=Math.round(e.y+vy*k+vx*h);if(X<0||Y<0||X>=W||Y>=H||dark[Y*W+X]<=40)continue;let n=0;for(const g of [1,-1])for(let v=1;v<3*w;v++){const x=Math.round(X-g*vy*v),y=Math.round(Y+g*vx*v);if(x<0||y<0||x>=W||y>=H||dark[y*W+x]<=60)break;n++}if(n<2.4*w)cut.push(Y*W+X)}
    for(const i of cut)dark[i]=0}
  const q=Math.max(2,Math.round(1.5*u));for(const {j} of all){const s=C.stats[j];for(let y=Math.max(0,s.y-q);y<Math.min(H,s.y+s.h+q);y++)for(let x=Math.max(0,s.x-q);x<Math.min(W,s.x+s.w+q);x++){const o=y*W+x;if(C.lab[o]===j)dark[o]=0;else if(!C.lab[o]){let near=false;for(let v=-q;v<=q&&!near;v++)for(let h=-q;h<=q&&!near;h++){const X=x+h,Y=y+v;if(X>=0&&Y>=0&&X<W&&Y<H&&C.lab[Y*W+X]===j)near=true}if(near)dark[o]=0}}}}
// A stroke of one width that bends through its length and ends in an arrowhead (an arrow of a mechanism that follows no circle).
// list: its pixels. A bold wedge widens all along, a chain bends at corners and has no head, a straight arrow may be a bond.
// wave: also one that swings to both sides
function bentArrow(list,W,fork=true,wave=false){
  let x0=1e9,y0=1e9,x1=0,y1=0;for(const i of list){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  const w=x1-x0+3,h=y1-y0+3,m=new Uint8Array(w*h),dt=new Float32Array(w*h);for(const i of list){const x=i%W,y=(i-x)/W;m[(y-y0+1)*w+x-x0+1]=1}
  // distance to the paper
  const far=1e6;for(let i=0;i<w*h;i++)dt[i]=m[i]?far:0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(m[i])dt[i]=Math.min(dt[i],dt[i-1]+1,dt[i-w]+1,dt[i-w-1]+1.41,dt[i-w+1]+1.41)}
  for(let y=h-2;y>0;y--)for(let x=w-2;x>0;x--){const i=y*w+x;if(m[i])dt[i]=Math.min(dt[i],dt[i+1]+1,dt[i+w]+1,dt[i+w+1]+1.41,dt[i+w-1]+1.41)}
  let top=0,at=0;for(let i=0;i<w*h;i++)if(dt[i]>top){top=dt[i];at=i}
  // the way along the stroke, by steps from the end farthest from the head
  const walk=from=>{const D=new Float32Array(w*h).fill(-1);let q=[from];D[from]=0;while(q.length){const n=[];for(const i of q)for(const [dx,dy,c] of [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.41],[1,-1,1.41],[-1,1,1.41],[-1,-1,1.41]]){const j=i+dy*w+dx,v=D[i]+c;if(m[j]&&(D[j]<0||v<D[j]-1e-3)){D[j]=v;n.push(j)}}q=n}return D};
  const last=D=>{let b=0;for(let i=0;i<w*h;i++)if(D[i]>D[b])b=i;return b},A=walk(at),tail=last(A),B=walk(tail),len=B[last(B)],n=16,wide=new Array(n).fill(0),sx=new Array(n).fill(0),sy=new Array(n).fill(0),c=new Array(n).fill(0);
  if(!(len>0))return false;
  for(let i=0;i<w*h;i++)if(m[i]){const k=Math.min(n-1,Math.floor(B[i]/len*n));wide[k]=Math.max(wide[k],dt[i]);sx[k]+=i%w;sy[k]+=(i-i%w)/w;c[k]++}
  // (the last part of the head, however long the arrow is)
  let tip=0;for(let i=0;i<w*h;i++)if(m[i]&&B[i]>len-.35*(len-B[at]))tip=Math.max(tip,dt[i]);
  // (an arrow with a second head on a branch: without the branch it is such an arrow)
  if(fork){const thin=wide.slice().sort((p,q)=>p-q)[4],deep=i=>{const x=i%W,y=(i-x)/W;return dt[(y-y0+1)*w+x-x0+1]};
    const back=(i,D,goal)=>{const way=[];for(let q=0;q<w*h&&i!==goal;q++){way.push(i);let b=i;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const j=i+dy*w+dx;if(m[j]&&D[j]>=0&&D[j]<D[b])b=j}if(b===i)break;i=b}return way};
    let ways=[[back(tail,A,at),at,top]];
    // (the far end is the other head: the tail is the end farthest from the way between the two)
    if(wide[0]>=.6*top){let b=-1,far=0;const pts=ways[0][0].filter((_,i)=>i%6===0).map(i=>[i%w,(i-i%w)/w]);for(let i=0;i<w*h;i++)if(m[i]){const x=i%w,y=(i-x)/w;let d=1e9;for(const [X,Y] of pts)d=Math.min(d,Math.abs(X-x)+Math.abs(Y-y));if(d>far){far=d;b=i}}
      if(far>6*top)ways=[[back(b,A,at),at,top],[back(b,B,tail),tail,wide[0]]]}
    for(const [way,end,size] of ways){const r=2*thin+1,near=new Uint8Array(w*h),mark=(i,r)=>{const x=i%w,y=(i-x)/w,R=Math.ceil(r);for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h&&Math.hypot(dx,dy)<=r)near[Y*w+X]=1}};
      way.forEach(i=>mark(i,r));mark(end,4.5*size);const own=[],rest=[];let second=0;for(const i of list){const x=i%W,y=(i-x)/W,j=(y-y0+1)*w+x-x0+1;if(near[j])own.push(i);else{rest.push(i);if(Math.hypot(j%w-end%w,Math.floor(j/w)-Math.floor(end/w))>8*size)second=Math.max(second,dt[j])}}
      if(second>=.6*top&&rest.length<4*own.length&&rest.map(deep).sort((p,q)=>p-q)[Math.floor(rest.length*.85)]<=1.3*thin){const hit=bentArrow(own,W,false);if(hit)return {...hit,n:list.length}}}}
  if(c.some(v=>!v))return false;const head=B[at]/len,k=Math.floor(head*n),shaft=wide.slice(1,Math.max(2,k-2)),mid=shaft.slice().sort((p,q)=>p-q)[shaft.length>>1];
  // one width along two thirds or more, then a head at least twice as wide, narrowing to its point
  if(head<.62||head>.97||shaft.length<7||top<(wave?1.75:1.9)*mid||shaft.some(v=>v>1.35*mid)||tip>.7*top||len<12*mid)return false;
  // bent to one side, evenly: off the straight line between its ends
  const p=Array.from({length:n},(_,i)=>[sx[i]/c[i],sy[i]/c[i]]),e=k-1,dx=p[e][0]-p[0][0],dy=p[e][1]-p[0][1],l=Math.hypot(dx,dy)||1,off=p.slice(1,e).map(([x,y])=>((x-p[0][0])*dy-(y-p[0][1])*dx)/l);
  const most=Math.max(...off.map(Math.abs)),one=off.every(v=>v>-.02*l)||off.every(v=>v<.02*l);// (to both sides: turning all the way, not at two or three corners only, below)
  const both=!wave&&!one;if(both&&(!fork||top<2.2*mid||most<.06*l)||!both&&most<(fork?.12:.06)*l)return false;
  // no corner: the direction turns by little from step to step
  const turn=[];for(let i=1;i<e;i++){const a=Math.atan2(p[i][1]-p[i-1][1],p[i][0]-p[i-1][0]),b=Math.atan2(p[i+1][1]-p[i][1],p[i+1][0]-p[i][0]);turn.push(Math.abs(((b-a+3*Math.PI)%(2*Math.PI))-Math.PI))}
  // (nor all of the turn in one place between two straight parts: the corner of a chain that ends in a wedge)
  {const k=turn.indexOf(Math.max(...turn)),rest=turn.reduce((p,v,i)=>p+(Math.abs(i-k)>1?v:0),0);if(rest<.1&&turn.length>=6)return false}
  if(both){const s=turn.slice().sort((p,q)=>q-p);if(s[0]>.6||turn.filter(v=>v>.09).length<.55*turn.length||s[0]>4*s[s.length>>1])return false}
  if(!(Math.max(...turn)<(wave?top>2.2*mid?1.5:1.1:.65)))return false;
  // (nor a chain with a ring on it: no closed white space)
  {const out=new Uint8Array(w*h),st=[0];out[0]=1;while(st.length){const i=st.pop(),x=i%w;for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,i-w,i+w])if(j>=0&&j<w*h&&!out[j]&&!m[j]){out[j]=1;st.push(j)}}
    let hole=0;for(let i=0;i<w*h;i++)if(!out[i]&&!m[i])hole++;if(hole>9*mid*mid)return false}
  return {top,mid,n:list.length}}
// Whether a thin mark is a short wave: along its length its middle swings from side to side, how often it turns back
function shortSwing(list,W){
  const n=list.length,P=list.map(i=>[i%W,(i-i%W)/W]);let x0=0,y0=0;for(const [x,y] of P){x0+=x/n;y0+=y/n}let xx=0,xy=0,yy=0;for(const [x,y] of P){xx+=(x-x0)**2;xy+=(x-x0)*(y-y0);yy+=(y-y0)**2}
  const a=.5*Math.atan2(2*xy,xx-yy),c=Math.cos(a),s=Math.sin(a),Q=P.map(([x,y])=>[(x-x0)*c+(y-y0)*s,(y-y0)*c-(x-x0)*s]),lo=Math.min(...Q.map(q=>q[0])),len=Math.max(...Q.map(q=>q[0]))-lo,wide=Math.max(...Q.map(q=>q[1]))-Math.min(...Q.map(q=>q[1])),k=16;
  if(len<8||wide>.6*len||wide<.12*len||n>.6*len*wide)return 0;const m=Array(k).fill(0),t=Array(k).fill(0);for(const [u,v] of Q){const j=Math.min(k-1,Math.floor((u-lo)/len*k));m[j]+=v;t[j]++}
  if(t.some(x=>!x))return 0;let turns=0,dir=0,top=m[0]/t[0],low=top;for(let j=0;j<k;j++){const v=m[j]/t[j];if(dir>=0&&v>top)top=v;if(dir<=0&&v<low)low=v;if(dir>=0&&top-v>.25*wide){if(dir)turns++;dir=-1;low=v}else if(dir<=0&&v-low>.25*wide){if(dir)turns++;dir=1;top=v}}
  return turns}
// The circle drawn in an aromatic ring (an ellipse in a ring seen from the side), with the dashed line that runs from a metal to its
// middle. The paper inside is an ellipse; around it come the line of the circle, a gap and then the ring, close by on every side.
// Both are taken out of the ink and returned: the middle, the two half axes with their direction, and the far end of the dashes.
function ringOvals(weak,strong,dark,W,H,u,big){
  const paper=new Uint8Array(W*H);for(let i=0;i<W*H;i++)paper[i]=weak[i]?0:1;
  const C=components(paper,W,H),out=[],at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<W&&y<H?weak[y*W+x]:0};
  for(let k=1;k<=C.n;k++){const s=C.stats[k];if(Math.max(s.w,s.h)<.06*big||Math.min(s.w,s.h)<.03*big||Math.max(s.w,s.h)>.6*big||s.x<=0||s.y<=0||s.x+s.w>=W||s.y+s.h>=H)continue;
    // the outline of the hole, with the marks inside it (dashes) filled in: the first and last paper of each row
    let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;const rows=[];
    for(let y=s.y;y<s.y+s.h;y++){let a=-1,b=-1;for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k){if(a<0)a=x;b=x}rows.push([a,b]);if(a<0)continue;for(let x=a;x<=b;x++){n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y}}
    const x0=sx/n,y0=sy/n,vx=sxx/n-x0*x0,vy=syy/n-y0*y0,vxy=sxy/n-x0*y0,tr=vx+vy,dd=Math.sqrt(Math.max(0,tr*tr/4-(vx*vy-vxy*vxy))),a=2*Math.sqrt(tr/2+dd),b=2*Math.sqrt(Math.max(0,tr/2-dd)),ang=.5*Math.atan2(2*vxy,vx-vy),ca=Math.cos(ang),sa=Math.sin(ang);
    if(b<.015*big||n<.93*Math.PI*a*b||n>1.04*Math.PI*a*b)continue;
    const pt=(t,m)=>{const p=a*m*Math.cos(t),q=b*m*Math.sin(t);return [x0+p*ca-q*sa,y0+p*sa+q*ca]};
    // outward from the edge in 48 directions: the line of the circle, a gap, the ring
    const N=48,first=[];let two=0,thick=0,none=0;
    for(let j=0;j<N;j++){const t=j*2*Math.PI/N,[ex,ey]=pt(t,1),l=Math.hypot(ex-x0,ey-y0),dx=(ex-x0)/l,dy=(ey-y0)/l,on=q=>at(x0+dx*q,y0+dy*q);
      let q=.85*l;while(q<1.2*l+2*u&&!on(q))q+=.5;if(!on(q)){none++;first.push(null);continue}
      const p0=q;while(q<2.2*l&&on(q))q+=.5;const p1=q;while(q<1.9*l+4*u&&!on(q))q+=.5;{const [p,q2]=[Math.cos(t)/a,Math.sin(t)/b],h=Math.hypot(p,q2),nx=(p*ca-q2*sa)/h,ny=(p*sa+q2*ca)/h;first.push([dx,dy,p0,p1,l,Math.max(.3,Math.abs(nx*dx+ny*dy))])}
      if(on(q))two++;else if(p1-p0>0)thick++}
    if(none>3||two<.7*N)continue;
    // (a ring of seven or eight atoms is nearly as round, but its edge comes and goes as often as it has corners)
    {let top=0;for(let c=4;c<=9;c++){let x=0,y=0;first.forEach((f,j)=>{if(!f)return;const v=f[2]/f[4]-1;x+=v*Math.cos(2*Math.PI*c*j/N);y+=v*Math.sin(2*Math.PI*c*j/N)});top=Math.max(top,2*Math.hypot(x,y)/N)}
      if(top>Math.max(.015,.6/b))continue}
    const w=first.filter(Boolean).map(f=>f[3]-f[2]).sort((p,q)=>p-q),th=w[w.length>>2];if(th>.35*b)continue;
    const R=(X,Y)=>{const p=(X-x0)*ca+(Y-y0)*sa,q=-(X-x0)*sa+(Y-y0)*ca;return Math.hypot(p/a,q/b)};
    // the dashes: ink inside, along one straight line through the middle
    let m=0,mx=0,my=0;const ins=[];for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(weak[y*W+x]&&R(x,y)<.8)ins.push([x-x0,y-y0]);
    let line=null;if(ins.length>=6*u){let xx=0,yy=0,xy=0,qx=0,qy=0;for(const [x,y] of ins){qx+=x/ins.length;qy+=y/ins.length}
      for(const [x,y] of ins){xx+=(x-qx)**2;yy+=(y-qy)**2;xy+=(x-qx)*(y-qy)}
      const g=.5*Math.atan2(2*xy,xx-yy),gx=Math.cos(g),gy=Math.sin(g),rest=(xx+yy)/2-Math.hypot((xx-yy)/2,xy),long=(xx+yy)/2+Math.hypot((xx-yy)/2,xy);
      // (its middle lies on the line, a little beside the middle of the circle at most)
      if(long>4*rest&&Math.abs(qx*gy-qy*gx)<.35*b)line=[gx,gy,x0+qx-(qx*gx+qy*gy)*gx,y0+qy-(qx*gx+qy*gy)*gy];else continue}
    out.push({x:x0,y:y0,a:a+th/2,b:b+th/2,ang,th,first,line,R})}
  for(const o of out){const {x,y,first,th,line,R}=o;
    // the line of the circle, no thicker than it is elsewhere where it touches the ring
    const lim=1.25*th+1,rad=o.a+3*th;for(let Y=Math.max(0,Math.floor(y-rad));Y<=Math.min(H-1,y+rad);Y++)for(let X=Math.max(0,Math.floor(x-rad));X<=Math.min(W-1,x+rad);X++){const i=Y*W+X;if(!weak[i]&&!strong[i])continue;
      if(R(X,Y)<.97){weak[i]=strong[i]=dark[i]=0;continue}
      const l=Math.hypot(X-x,Y-y),t=Math.atan2(Y-y,X-x);let f=null,d=9;for(const g of first)if(g){const e=Math.acos(Math.max(-1,Math.min(1,((X-x)*g[0]+(Y-y)*g[1])/l)));if(e<d){d=e;f=g}}
      if(f&&l<=f[2]+Math.min(f[3]-f[2],lim/f[5])+.8)weak[i]=strong[i]=dark[i]=0}
    // the dashes go on outside, through the ring, to the metal: short marks along the line, one after another
    // (away from the middle to the side where they go on beyond the ring)
    if(line){const [ux,uy,X0,Y0]=line,M=components(weak,W,H),mark=new Map();
      // a mark by itself, no wider across the line than a stroke is a dash
      const dash=k=>{if(mark.has(k))return mark.get(k);const s=M.stats[k];let ok=Math.max(s.w,s.h)<2.2*o.a;
          if(ok){let lo=1e9,hi=-1e9;for(let Y=s.y;Y<s.y+s.h;Y++)for(let X=s.x;X<s.x+s.w;X++)if(M.lab[Y*W+X]===k){const e=-(X-X0)*uy+(Y-Y0)*ux;lo=Math.min(lo,e);hi=Math.max(hi,e)}ok=hi-lo<1.9*th+2&&Math.abs(hi+lo)/2<1.5*th}
          mark.set(k,ok);return ok},
        walk=sg=>{const hit=new Set();let last=.5*o.b,end=0,ring=false,out=0;
          for(let q=.5*o.b;q<big;q+=.5){let k=0;for(const e of [0,-.4,.4]){const X=Math.round(X0+sg*ux*q-uy*e*th),Y=Math.round(Y0+sg*uy*q+ux*e*th);if(X>=0&&Y>=0&&X<W&&Y<H&&M.lab[Y*W+X])k=M.lab[Y*W+X]}
            if(!k){if(q-last>Math.max(.9*o.b,.05*big))break;continue}
            if(dash(k)){hit.add(k);last=end=q;if(R(X0+sg*ux*q,Y0+sg*uy*q)>1.25)out+=.5}else if(end>1.6*o.b||q>2.6*o.a||ring&&q-last>3*th)break;else{ring=true;last=q}}
          return {sg,hit,end,out}};
      const g=[walk(1),walk(-1)].sort((p,q)=>q.out-p.out)[0];
      if(g.out>=1.5*th){o.end={x:X0+g.sg*ux*g.end,y:Y0+g.sg*uy*g.end};o.line=[g.sg*ux,g.sg*uy];for(let i=0;i<W*H;i++)if(g.hit.has(M.lab[i]))weak[i]=strong[i]=dark[i]=0}else o.line=null}}
  return out.map(({x,y,a,b,ang,th,line,end})=>({x,y,a,b,ang,th,...(line?{line,end}:{})}))}
function traceImage(img,zoom=1,even=false,sharp=false){
  const W0=img.naturalWidth||img.width,H0=img.naturalHeight||img.height;
  const scale=Math.max(.5,Math.min(zoom>1?5:4,1200*zoom/Math.max(W0,H0)));
  const W=Math.round(W0*scale),H=Math.round(H0*scale),u=Math.max(W,H)/zoom/300;
  if(W*H>2.6e6){const z=Math.sqrt(2.6e6/(W0*H0))*Math.max(W0,H0)/1200*.995;return zoom===1.6&&z>=1.2?traceImage(img,z,even,sharp):null}
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,W,H);
  const d=ctx.getImageData(0,0,W,H).data,dark=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++)dark[i]=255-Math.min(d[i*4],d[i*4+1],d[i*4+2]);
  const hue=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2])>70)hue[i]=1;
  // shaded faces (a perspective drawing with coloured or grey planes behind its bonds): wide areas filled with a colour or a
  // grey lighter than the lines are erased; black lines and wedges, and thin coloured bonds and letters, stay
  const fills=eraseFills(d,dark,W,H,Math.max(W,H)/zoom)===true;
  // a grey disc set on an atom (a mark of the text, under the black lines): a flat grey spot as wide as it is high
  {const m=new Uint8Array(W*H);for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x,v=dark[i];if(v<30||v>190||v>150&&Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2])>30)continue;
      if([1,-1,W,-W].every(o=>Math.abs(dark[i+o]-v)<14))m[i]=1}
    const C=components(m,W,H);
    for(let k=1;k<C.stats.length;k++){const s=C.stats[k];if(s.w<6*u||s.h<6*u||s.w>50*u||s.w>1.2*s.h||s.h>1.2*s.w||s.area<.45*s.w*s.h)continue;
      const cx=s.x+s.w/2,cy=s.y+s.h/2,r=Math.max(s.w,s.h)/2,v=[];let out=0;for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k){v.push(dark[y*W+x]);if(Math.hypot(x-cx,y-cy)>1.08*r)out++}
      if(out>.02*v.length)continue;v.sort((a,b)=>a-b);const g=v[v.length>>1],R=r+2.5*u;
      // (darker lines run over it: a round letter or a bend of a drawing all in grey is no such mark)
      let over=0;for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(H-1,cy+r);y++)for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(W-1,cx+r);x++)if(Math.hypot(x-cx,y-cy)<=r&&dark[y*W+x]>g+45)over++;if(over<.03*Math.PI*r*r)continue;
      for(let y=Math.max(0,Math.floor(cy-R));y<=Math.min(H-1,cy+R);y++)for(let x=Math.max(0,Math.floor(cx-R));x<=Math.min(W-1,cx+R);x++){const i=y*W+x;if(Math.hypot(x-cx,y-cy)<=R)dark[i]=dark[i]<=g+12?0:Math.min(255,Math.round((dark[i]-g)*255/(255-g)))}}}
  // a dotted grid behind the drawing (a ruled background): rows or columns of small dots, evenly spaced along a straight line
  // across much of the image, are erased; the dashes of a hashed wedge are few, short and run along one bond
  {const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(dark[i]>60)m[i]=1;
    const C=components(m,W,H),dots=[];
    for(let k=1;k<C.stats.length;k++){const s=C.stats[k];if(!s||s.w>2.2*u||s.h>2.2*u||s.area>3*u*u)continue;dots.push({k,x:s.x+s.w/2,y:s.y+s.h/2})}
    for(const [ax,len] of [['x',H],['y',W]]){const by=new Map();
      for(const d of dots){const key=Math.round(d[ax]);for(const q of [key-1,key,key+1]){if(!by.has(q))by.set(q,[]);by.get(q).push(d)}}
      const done=new Set();
      for(const [key,list] of [...by].sort((p,q)=>q[1].length-p[1].length)){const row=list.filter(d=>!done.has(d.k));if(row.length<8)continue;
        const o=ax==='x'?'y':'x',pos=row.map(d=>d[o]).sort((p,q)=>p-q),gaps=pos.slice(1).map((v,j)=>v-pos[j]).filter(g=>g>.5).sort((p,q)=>p-q);
        if(!gaps.length||pos[pos.length-1]-pos[0]<.4*len)continue;const g=gaps[gaps.length>>1];
        // most steps equal to the usual step (a missing dot under a bond or a letter leaves a multiple of it)
        const even=gaps.filter(v=>Math.abs(v/g-Math.round(v/g))<.25).length;if(even<.8*gaps.length||g>12*u)continue;
        for(const d of row){done.add(d.k);const s=C.stats[d.k];for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===d.k)dark[y*W+x]=0}}}}
  // a curved arrow (a rotation, an electron shift; black or in colour) is not part of the structure: a separate stroke that
  // runs along an open arc with an arrowhead at one end is erased; bonds, rings and letters stay
  {const sat=i=>Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2]),col=new Uint8Array(W*H);let any=0;
    for(let i=0;i<W*H;i++)if(dark[i]>40){col[i]=1;any=1}
    if(any){const C=components(col,W,H),big=Math.max(W,H)/zoom,px=new Map();
      for(let i=0;i<W*H;i++){const k=C.lab[i];if(!k)continue;if(!px.has(k))px.set(k,[]);px.get(k).push(i)}
      // the stroke and its faint coloured edge
      const wipe=(k,list)=>{const r2=Math.ceil(1.5*u);for(const i of list){const x=i%W,y=(i-x)/W;
          for(let dy=-r2;dy<=r2;dy++)for(let dx=-r2;dx<=r2;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(C.lab[j]===k||!C.lab[j])dark[j]=0}}};
      const arrows=[];
      for(const [k,list] of px){const wide=C.stats[k].w>.5*big||C.stats[k].h>.5*big;if(list.length<8*u*u||wide&&(C.stats[k].w>.95*big||C.stats[k].h>.95*big))continue;
        if(Math.max(C.stats[k].w,C.stats[k].h)>.032*big&&(hit=>hit&&(arrows.push(hit),wipe(k,list),1))(bentArrow(list,W)))continue;
        if(C.stats[k].w>.3*big||C.stats[k].h>.3*big)continue;
        // circle through the stroke (least squares on x²+y²+Dx+Ey+F=0)
        let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0,sz=0,sxz=0,syz=0;
        const ox=C.stats[k].x+C.stats[k].w/2,oy=C.stats[k].y+C.stats[k].h/2;for(const i of list){const x=i%W-ox,y=(i-i%W)/W-oy,z=x*x+y*y;n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;sz+=z;sxz+=x*z;syz+=y*z}
        const A=[[sxx,sxy,sx],[sxy,syy,sy],[sx,sy,n]],bv=[-sxz,-syz,-sz],det=m=>m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1])-m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0])+m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]);
        const D0=det(A);if(!D0)continue;const sol=[0,1,2].map(c=>det(A.map((row,r)=>row.map((v,j)=>j===c?bv[r]:v)))/D0);
        const cx=ox-sol[0]/2,cy=oy-sol[1]/2,R=Math.sqrt(sol[0]*sol[0]/4+sol[1]*sol[1]/4-sol[2]);if(!(R>.03*big&&R<.4*big))continue;
        let on=0;const ang=[];for(const i of list){const x=i%W,y=(i-x)/W,r=Math.hypot(x-cx,y-cy);if(Math.abs(r-R)<Math.max(.15*R,2*u))on++;ang.push(Math.atan2(y-cy,x-cx))}
        if(on<.8*list.length)continue;ang.sort((a,b)=>a-b);let gap=ang[0]+2*Math.PI-ang[ang.length-1];for(let j=1;j<ang.length;j++)gap=Math.max(gap,ang[j]-ang[j-1]);
        if(gap<Math.PI/2||gap>2*Math.PI-Math.PI*50/180)continue;
        // with an arrowhead at one end: the stroke is much wider there than along the arc (a ring cut by its N letters, also
        // an open arc, keeps one width)
        {let cut=ang[0];for(let j=1;j<ang.length;j++)if(ang[j]-ang[j-1]===gap)cut=ang[j];if(ang[0]+2*Math.PI-ang[ang.length-1]===gap)cut=ang[0];
          const span=2*Math.PI-gap,nb=20,bins=new Array(nb).fill(0);for(const a of ang){const t=((a-cut)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);bins[Math.min(nb-1,Math.floor(t/span*nb))]++}
          const med=bins.slice().sort((x,y)=>x-y)[nb>>1],head=Math.max(...bins.slice(0,6),...bins.slice(nb-6));if(!(med>0&&head>=1.8*med))continue;
          // and smooth between its ends: a zigzag chain cut off by a hashed bond (with its OH) strays from the circle at each corner
          const sum=new Array(nb).fill(0),cnt=new Array(nb).fill(0);for(const i of list){const x=i%W,y=(i-x)/W,t=((Math.atan2(y-cy,x-cx)-cut)%(2*Math.PI)+2*Math.PI)%(2*Math.PI),q=Math.min(nb-1,Math.floor(t/span*nb));sum[q]+=Math.hypot(x-cx,y-cy)-R;cnt[q]++}
          if(sum.some((v,q)=>q>=3&&q<nb-3&&cnt[q]&&Math.abs(v/cnt[q])>u))continue}
        wipe(k,list)}
      // One whose point touches a bond, where others of its kind stand free in the same picture: its head is found by its width,
      // the touching place is cut, and it goes when what comes loose is such an arrow
      if(arrows.length){const top=arrows[0].top,mid=arrows[0].mid,most=2.5*Math.max(...arrows.map(a=>a.n)),m=new Uint8Array(W*H),dt=new Float32Array(W*H),seen=new Uint8Array(W*H);
        for(let i=0;i<W*H;i++)if(col[i]&&dark[i]>110){m[i]=1;dt[i]=1e6}// (darker than the blur between its tail and a bond)
        for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(m[i])dt[i]=Math.min(dt[i],dt[i-1]+1,dt[i-W]+1,dt[i-W-1]+1.41,dt[i-W+1]+1.41)}
        for(let y=H-2;y>0;y--)for(let x=W-2;x>0;x--){const i=y*W+x;if(m[i])dt[i]=Math.min(dt[i],dt[i+1]+1,dt[i+W]+1,dt[i+W+1]+1.41,dt[i+W-1]+1.41)}
        const disc=(x,y,r,f)=>{for(let Y=Math.max(0,Math.floor(y-r));Y<=Math.min(H-1,y+r);Y++)for(let X=Math.max(0,Math.floor(x-r));X<=Math.min(W-1,x+r);X++)if(Math.hypot(X-x,Y-y)<=r)f(Y*W+X)};
        for(let turn=0;turn<8;turn++){let at=-1;for(let i=0;i<W*H;i++)if(!seen[i]&&dt[i]>=.65*top&&dt[i]<=1.25*top&&(at<0||dt[i]>dt[at]))at=i;if(at<0)break;
          const ax=at%W,ay=(at-ax)/W;disc(ax,ay,2*top,i=>{seen[i]=1});let found=null;
          for(let l=1.5;l<4.6&&!found;l+=.5)for(let q=0;q<24&&!found;q++){const x=Math.round(ax+Math.cos(q*Math.PI/12)*l*top),y=Math.round(ay+Math.sin(q*Math.PI/12)*l*top);if(x<1||y<1||x>W-2||y>H-2||!m[y*W+x]||dt[y*W+x]>1.6*mid)continue;
            const off=[];disc(x,y,1.5*mid,i=>{if(m[i]){off.push(i);m[i]=0}});
            const got=[at],was=new Set(got);for(let p=0;p<got.length&&got.length<=most;p++){const i=got[p];for(const j of [i-1,i+1,i-W,i+W])if(m[j]&&!was.has(j)){was.add(j);got.push(j)}}
            for(const i of off)m[i]=1;if(got.length<=most&&bentArrow(got,W))found=was}
          // (its tail set against a line: the stroke is followed from the head to where it meets the line)
          if(!found){const D=new Map([[at,0]]);let q=[at],far=null,wide=0;for(let step=1;q.length&&step<.4*big;step++){const n=[];for(const i of q)for(const j of [i-1,i+1,i-W,i+W])if(m[j]&&!D.has(j)){D.set(j,step);n.push(j)}q=n;if(D.size>most)break;
              // (past the head: the front is one narrow piece until it reaches the line)
              if(step<4*top)continue;const X=q.map(i=>i%W),Y=q.map(i=>(i-i%W)/W);if(q.length&&Math.hypot(Math.max(...X)-Math.min(...X),Math.max(...Y)-Math.min(...Y))>4.5*mid){if(++wide>1){far=step;break}}else wide=0}
            if(far)for(const back of [1.5,4,7]){const got=[...D].filter(([,v])=>v<far-back*mid).map(([i])=>i);if(got.length<=most&&bentArrow(got,W)){found=new Set(got);break}}}
          if(!found)continue;const r2=Math.ceil(1.5*u);for(const i of found){const x=i%W,y=(i-x)/W;for(let dy=-r2;dy<=r2;dy++)for(let dx=-r2;dx<=r2;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(found.has(j)||!m[j])dark[j]=0}m[i]=0;dt[i]=0}}}}}
  let oneArrow=false;
  // electron arrows in one colour over a structure in black: two or more, each curved with a head, some across its bonds. They go,
  // and with them the letters of this colour that stand clear of the black ones (H+ and H2O at their ends)
  // (a single arrow, also a greyish one, when nothing else has its colour)
  for(const chroma of [.45,.16]){const at=i=>{const r=d[i*4],g=d[i*4+1],b=d[i*4+2],hi=Math.max(r,g,b),c=hi-Math.min(r,g,b);if(dark[i]<=40||c<chroma*dark[i])return -1;const h=hi===r?((g-b)/c+6)%6:hi===g?(b-r)/c+2:(r-g)/c+4;return Math.floor(h+.5)%6};
    const hue=new Int8Array(W*H),n=new Array(6).fill(0);let black=0;for(let i=0;i<W*H;i++){hue[i]=at(i);if(hue[i]>=0)n[hue[i]]++;else if(dark[i]>110)black++}
    // (or in black over a structure in colours)
    const all=n.reduce((a,b)=>a+b,0);for(const h of [n.indexOf(Math.max(...n)),-1]){if(h<0?!(all>.1*black&&all>40*u*u&&black>40*u*u):!(n[h]>40*u*u&&n[h]<1.3*black))continue;const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(hue[i]===h&&dark[i]>(h<0?110:0))m[i]=1;const C=components(m,W,H),px=new Map();
      for(let i=0;i<W*H;i++){const k=C.lab[i];if(k){if(!px.has(k))px.set(k,[]);px.get(k).push(i)}}
      // (the structure is what is in colour: lines of a skeleton, not only the letters of a group at the end of a black chain;
      // or a larger black skeleton beside the arrow, with only some letters in colour)
      const coloured=()=>{const q=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(hue[i]>=0&&dark[i]>60)q[i]=1;return components(q,W,H).stats.some((o,i)=>i&&Math.max(o.w,o.h)>.13*Math.max(W,H))};
      const arrows=[],rest=[];for(const [k,l] of px){if(l.length<3*u*u)continue;(Math.max(C.stats[k].w,C.stats[k].h)>.032*Math.max(W,H)&&bentArrow(l,W)?arrows:rest).push(k)}
      // (short waves in one colour of their own, two or more, across bonds: marks for a cut, no part of the structure)
      if(!arrows.length&&h>=0&&rest.length>1&&rest.length<9&&rest.every(k=>Math.max(C.stats[k].w,C.stats[k].h)<.08*Math.max(W,H)&&shortSwing(px.get(k),W)>0)&&rest.filter(k=>shortSwing(px.get(k),W)>1).length>=rest.length/2){
        const e=Math.ceil(1.5*u);for(const k of rest)for(const i of px.get(k)){const x=i%W,y=(i-x)/W;for(let dy=-e;dy<=e;dy++)for(let dx=-e;dx<=e;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(C.lab[j]===k||hue[j]===h||dark[j]<70)dark[j]=0}}
        continue}
      // (one or a few marks of a colour of their own, each of them an arrow that may also swing to both sides or turn back)
      if(!arrows.length&&rest.length&&(rest.length===1||rest.length<5&&chroma>.4)&&h>=0&&rest.every(k=>bentArrow(px.get(k),W,true,true)))arrows.push(...rest.splice(0));
      if(chroma<.4?arrows.length===1&&!rest.length&&h>=0&&!oneArrow:arrows.length>1||arrows.length===1&&(!rest.length&&h>=0||h<0&&(q=>q&&q.top>2.2*q.mid)(bentArrow(px.get(arrows[0]),W))&&(coloured()||rest.some(k=>Math.max(C.stats[k].w,C.stats[k].h)>1.5*Math.max(C.stats[arrows[0]].w,C.stats[arrows[0]].h))))){oneArrow=true;const gone=new Set(arrows),dist=k=>{const s=C.stats[k],q=Math.round(.5*s.h);for(let y=Math.max(0,s.y-q);y<Math.min(H,s.y+s.h+q);y++)for(let x=Math.max(0,s.x-q);x<Math.min(W,s.x+s.w+q);x++){const j=y*W+x;if(dark[j]>110&&hue[j]!==h)return false}return true};
        // (one more, broken where it crosses a bond; other lines in this colour: not only arrows)
        // (a short piece of a further one that the crop left)
        if(h<0){for(const k of rest){const q=C.stats[k],l=Math.max(q.w,q.h),b=1.5*l;if(l<.05*Math.max(W,H)&&q.w>1.7*q.h&&q.x<.15*W&&![...C.stats].some((o,i)=>i&&i!==k&&o.area>3*u*u&&o.x<q.x+q.w+b&&o.x+o.w>q.x-b&&o.y<q.y+q.h+b&&o.y+o.h>q.y-b&&!arrows.includes(i)))gone.add(k)}rest.length=0}
        const long=k=>Math.max(C.stats[k].w,C.stats[k].h),top=Math.max(...arrows.map(long)),more=rest.filter(k=>long(k)>.13*Math.max(W,H));
        if(more.length<=arrows.length/2&&more.every(k=>long(k)<1.6*top&&Math.min(C.stats[k].w,C.stats[k].h)>.25*long(k)&&C.stats[k].area<1.6*Math.max(...arrows.map(q=>C.stats[q].area))))for(const k of more){gone.add(k);rest.splice(rest.indexOf(k),1)}
        if(!rest.some(k=>Math.max(C.stats[k].w,C.stats[k].h)>.13*Math.max(W,H))){for(const k of rest)if(dist(k))gone.add(k);
          const e=Math.ceil(1.5*u);for(const k of gone)for(const i of px.get(k)){const x=i%W,y=(i-x)/W;for(let dy=-e;dy<=e;dy++)for(let dx=-e;dx<=e;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;
            if(gone.has(C.lab[j])||hue[j]===h&&(h>=0||!C.lab[j])||dark[j]<70)dark[j]=0}}}}}}
  // a straight rule from edge to edge of the picture (the border of a column or a window beside the drawing, also with the small
  // round handle of a page), apart from everything else
  {const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(dark[i]>60)m[i]=1;const C=components(m,W,H);
    for(let k=1;k<C.stats.length;k++){const s=C.stats[k],up=s.h>=H-2*u-1&&s.w<.1*W,flat=s.w>=W-2*u-1&&s.h<.1*H;if(up===flat)continue;
      const n=up?s.h:s.w,w=up?s.w:s.h,at=(i,j)=>C.lab[up?(s.y+i)*W+s.x+j:(s.y+j)*W+s.x+i]===k;let best=0;
      for(let j=0;j<w;j++){let c=0;for(let i=0;i<n;i++)if(at(i,j))c++;best=Math.max(best,c)}if(best<.88*n)continue;
      const q=Math.ceil(1.5*u);for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){if(C.lab[y*W+x]!==k)continue;
        for(let dy=-q;dy<=q;dy++)for(let dx=-q;dx<=q;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(C.lab[j]===k||!C.lab[j])dark[j]=0}}}}
  // (such a rule that a letter at the edge runs into: the columns or rows that are dark from end to end go, the letter stays)
  for(const up of [true,false]){const n=up?W:H,len=up?H:W,q=Math.max(2,Math.round(.03*n)),share=k=>{let c=0;for(let j=0;j<len;j++)if(dark[up?j*W+k:k*W+j]>60)c++;return c/len};
    for(const dir of [1,-1]){const at=i=>dir>0?i:n-1-i;let first=-1,last=-1;for(let i=0;i<q;i++)if(share(at(i))>.9){if(first<0)first=i;last=i}if(last<0||last-first>.02*n)continue;
      while(last+1<n&&share(at(last+1))>.5)last++;for(let i=0;i<=last+1;i++)for(let j=0;j<len;j++)dark[up?j*W+at(i):at(i)*W+j]=0}}
  // the frame of a box or the dark margin of a window along the edges of the picture, bent at a corner or not: ink that stays
  // within a narrow strip at the edges and runs along half a side or more
  {const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(dark[i]>60)m[i]=1;const C=components(m,W,H),b=.045*Math.max(W,H),n=new Int32Array(C.n+1);let any=false;
    const near=(x,y)=>x<b||y<b||x>=W-b||y>=H-b;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const k=C.lab[y*W+x];if(k&&near(x,y))n[k]++}
    const gone=new Set();for(let k=1;k<=C.n;k++){const s=C.stats[k];if(s.w<.5*W&&s.h<.5*H||n[k]<.985*s.area)continue;if(Math.min(s.x,s.y,W-s.x-s.w,H-s.y-s.h)>.03*Math.max(W,H))continue;gone.add(k);any=true}
    if(any){const q=Math.ceil(1.5*u);for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(gone.has(C.lab[y*W+x]))for(let dy=-q;dy<=q;dy++)for(let dx=-q;dx<=q;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(gone.has(C.lab[j])||!C.lab[j])dark[j]=0}}}
  // a coloured frame drawn around a part of the structure (a box, often with rounded corners): one closed line of colour that keeps
  // to the four sides of its extent; the black lines it crosses stay
  {const sat=i=>Math.max(d[i*4],d[i*4+1],d[i*4+2])-Math.min(d[i*4],d[i*4+1],d[i*4+2]),big=Math.max(W,H)/zoom,m=new Uint8Array(W*H);let any=0;
    for(let i=0;i<W*H;i++)if(dark[i]>40&&sat(i)>.5*dark[i]){m[i]=1;any++}
    if(any>.4*big){const C=components(m,W,H);
      for(let k=1;k<C.stats.length;k++){const s=C.stats[k];if(s.w<.15*big||s.h<.15*big||s.area>.25*s.w*s.h)continue;
        const e=Math.max(3,Math.round(3*u),Math.round(.035*Math.min(s.w,s.h))),r=.2*Math.min(s.w,s.h),top=new Uint8Array(s.w),bot=new Uint8Array(s.w),le=new Uint8Array(s.h),ri=new Uint8Array(s.h);let on=0,n=0;
        for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){if(C.lab[(s.y+y)*W+s.x+x]!==k)continue;n++;const X=Math.min(x,s.w-1-x),Y=Math.min(y,s.h-1-y);
          if(X<=e||Y<=e||X<r&&Y<r)on++;if(y<=e)top[x]=1;if(s.h-1-y<=e)bot[x]=1;if(x<=e)le[y]=1;if(s.w-1-x<=e)ri[y]=1}
        // (each side drawn along its middle, a crossing bond apart)
        const side=v=>{let c=0,t=0;for(let i=Math.round(.22*v.length);i<.78*v.length;i++){t++;c+=v[i]}return c/t};
        if(on<.97*n||[top,bot,le,ri].some(v=>side(v)<.85))continue;
        const q=Math.ceil(1.5*u);for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){if(C.lab[y*W+x]!==k)continue;
          for(let dy=-q;dy<=q;dy++)for(let dx=-q;dx<=q;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(C.lab[j]===k||sat(j)>.3*dark[j])dark[j]=0}}}}}
  // a pointer in a colour of its own (a blue line to a caption, going on as a row of dots across the bond it points at), with the
  // caption, often cut off by the edge: a straight line that touches nothing else and at whose end two dots or more go on in a row
  {const big=Math.max(W,H),at=i=>{const r=d[i*4],g=d[i*4+1],b=d[i*4+2],hi=Math.max(r,g,b),c=hi-Math.min(r,g,b);if(dark[i]<=40||c<.5*dark[i])return -1;const h=hi===r?((g-b)/c+6)%6:hi===g?(b-r)/c+2:(r-g)/c+4;return Math.round(h*2)%12};
    const of=new Int8Array(W*H).fill(-1),n=new Array(12).fill(0);for(let i=0;i<W*H;i++){const h=at(i);if(h>=0){of[i]=h;n[h]++}}
    const near=(h,k)=>h>=0&&[0,1,11].includes((h-k+12)%12),done=new Set();
    for(const k of [...n.keys()].sort((p,q)=>n[q]-n[p])){if(n[k]<.3*big||done.has(k))continue;done.add(k);done.add((k+1)%12);done.add((k+11)%12);
      const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(near(of[i],k))m[i]=1;const C=components(m,W,H),q=Math.max(2,Math.round(1.5*u)),P=[];
      for(let j=1;j<C.stats.length;j++){const s=C.stats[j];if(s.area<4*u*u)continue;let c=0,x0=0,y0=0,xx=0,xy=0,yy=0,free=true;
        for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){if(C.lab[y*W+x]!==j)continue;c++;x0+=x;y0+=y;xx+=x*x;xy+=x*y;yy+=y*y;
          if(free)for(const [X,Y] of [[x-q,y],[x+q,y],[x,y-q],[x,y+q]]){if(X<0||Y<0||X>=W||Y>=H)continue;const o=Y*W+X;if(dark[o]>110&&!m[o]){free=false;break}}}
        x0/=c;y0/=c;xx=xx/c-x0*x0;xy=xy/c-x0*y0;yy=yy/c-y0*y0;const t=.5*Math.atan2(2*xy,xx-yy),r=Math.hypot((xx-yy)/2,xy),e=(xx+yy)/2;
        P.push({j,x:x0,y:y0,ux:Math.cos(t),uy:Math.sin(t),len:Math.sqrt(12*(e+r)),w:Math.sqrt(12*Math.max(0,e-r)),free})}
      // (thin bent arrows in this colour, the NOE arrows between the H of a chair: a line of one width with a filled head at one end
      // or both; what a black line crossing it cuts off goes with it)
      {const J=[...Array(C.stats.length).keys()].filter(j=>j&&C.stats[j].area>=4*u*u),info=j=>{const s=C.stats[j],px=[];for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===j)px.push([x,y]);
          const on=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&C.lab[y*W+x]===j,run=(x,y,a,b)=>{let c=1;for(const g of [1,-1])for(let e=1;e<.05*big&&on(x+g*a*e,y+g*b*e);e++)c++;return c*Math.hypot(a,b)};
          const wide=px.map(([x,y])=>Math.min(run(x,y,1,0),run(x,y,0,1),run(x,y,1,1),run(x,y,1,-1))),med=wide.slice().sort((a,b)=>a-b)[wide.length>>1];return {px,wide,med}};
        const far=(p,L)=>L.reduce((b,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])>Math.hypot(b[0]-p[0],b[1]-p[1])?q:b,L[0]),gone=new Set();
        if(J.length<=40)for(const j of J){const s=C.stats[j];if(Math.hypot(s.w,s.h)<.08*big||s.area>.03*big*Math.hypot(s.w,s.h))continue;const {px,wide,med}=info(j);if(med>.012*big)continue;
          const A=far(px[0],px),B=far(A,px),l=Math.hypot(B[0]-A[0],B[1]-A[1]),bow=Math.max(...px.map(([x,y])=>Math.abs((x-A[0])*(B[1]-A[1])-(y-A[1])*(B[0]-A[0]))/l)),head=px.filter((_,i)=>wide[i]>=1.7*med&&wide[i]>med+.5*u);
          if(head.length<1.2*u*u||head.length>.45*px.length)continue;const ends=[A,B].map(E=>head.filter(q=>Math.hypot(q[0]-E[0],q[1]-E[1])<Math.min(.25*l,.05*big)).length);
          // (every wide place at an end, each a good deal wider than the line right up to it)
          if(ends[0]+ends[1]<.95*head.length||!ends.some(v=>v>=1.2*u*u)||bow<.06*l&&!ends.every(v=>v>=1.2*u*u))continue;gone.add(j)}
        for(let more=gone.size>0;more;){more=false;for(const j of J){if(gone.has(j)||C.stats[j].area>.012*big*Math.hypot(C.stats[j].w,C.stats[j].h)+4*u*u)continue;const a=C.stats[j];
          if([...gone].some(k=>{const b=C.stats[k];if(b.x>a.x+a.w+.02*big||a.x>b.x+b.w+.02*big||b.y>a.y+a.h+.02*big||a.y>b.y+b.h+.02*big)return false;const P=info(j).px,Q=info(k).px;return P.some(p=>Q.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<.02*big))})){gone.add(j);more=true}}}
        const tips=[];
        // (a dotted pointer in this colour, straight or with a bend, with the ball at its end: short dashes one behind the other, each
        // lying along the row; the dashes of a hashed bond lie across theirs)
        // (paper between them: a line whose colour varies falls into pieces too)
        {const paper=(p,q)=>{for(let f=0;f<=1;f+=.02){const o=Math.round(p.y+(q.y-p.y)*f)*W+Math.round(p.x+(q.x-p.x)*f);if(dark[o]<=90)return true}return false};
          const D=P.filter(p=>p.len<.07*big&&p.w<.022*big&&p.len>1.15*p.w),next=p=>[1,-1].flatMap(g=>{let b=null,d=.05*big;for(const q of D){const l=Math.hypot(q.x-p.x,q.y-p.y),e=l-(p.len+q.len)/2;if(q===p||e>.03*big||l>=d+q.len/2)continue;const vx=(q.x-p.x)/l*g,vy=(q.y-p.y)/l*g;if(p.ux*vx+p.uy*vy>.8&&Math.abs(q.ux*vx+q.uy*vy)>.8&&(!b||e<b.e))b={q,e}}return b&&paper(p,b.q)?[b.q]:[]});
          const seen=new Set();for(const p of D){if(seen.has(p))continue;const row=[p];seen.add(p);for(const q of row)for(const r of next(q))if(!seen.has(r)){seen.add(r);row.push(r)}
            if(row.length<5||Math.hypot(Math.max(...row.map(q=>q.x))-Math.min(...row.map(q=>q.x)),Math.max(...row.map(q=>q.y))-Math.min(...row.map(q=>q.y)))<.15*big)continue;
            const ends=row.filter(q=>next(q).length<2);row.forEach(q=>gone.add(q.j));tips.push(...ends.flatMap(e=>{const o=next(e)[0],g=o&&(o.x-e.x)*e.ux+(o.y-e.y)*e.uy>0?-1:1;return [0,.25,.5].map(f=>[e.x+g*f*e.len*e.ux,e.y+g*f*e.len*e.uy])}));
            for(const b of P)if(!gone.has(b.j)&&b.free&&b.len<.09*big&&b.len<1.3*b.w&&ends.some(e=>Math.hypot(e.x-b.x,e.y-b.y)<.5*b.len+.06*big))gone.add(b.j)}}
        const cut=[];
        for(const j of gone){const s=C.stats[j];for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){if(C.lab[y*W+x]!==j)continue;for(let Y=Math.max(0,y-q);Y<=Math.min(H-1,y+q);Y++)for(let X=Math.max(0,x-q);X<=Math.min(W-1,x+q);X++){const o=Y*W+X,c=Math.max(d[o*4],d[o*4+1],d[o*4+2])-Math.min(d[o*4],d[o*4+1],d[o*4+2]);if(C.lab[o]===j||near(of[o],k)||dark[o]<40||c>.3*dark[o]){if(dark[o])cut.push(o);dark[o]=0}}}}
        // (the letters and lines they ran across are closed again)
        if(cut.length){const all=new Set(cut),R=Math.ceil(1.2*q+.004*big),fill=[];for(const o of all){const x=o%W,y=(o-x)/W;
          // (straight across the arrow, whose own direction here is that of its ink)
          let xx=0,xy=0,yy=0;for(let v=-2*q;v<=2*q;v++)for(let h=-2*q;h<=2*q;h++){const X=x+h,Y=y+v;if(X<0||Y<0||X>=W||Y>=H||!gone.has(C.lab[Y*W+X]))continue;xx+=h*h;xy+=h*v;yy+=v*v}
          const t=.5*Math.atan2(2*xy,xx-yy)+Math.PI/2,a=Math.cos(t),b=Math.sin(t),hit=g=>{for(let e=1;e<=R;e++){const X=Math.round(x+g*a*e),Y=Math.round(y+g*b*e);if(X<0||Y<0||X>=W||Y>=H)return 0;if(!all.has(Y*W+X)&&dark[Y*W+X]>150)return e}return 0},p=hit(1),r=hit(-1);if(p&&r&&p+r<=R+1)fill.push(o)}
          for(const o of fill)dark[o]=230}
        // (the bond that a pointer ends at, broken there: its two pieces, in one line, are joined again)
        for(const [x,y] of tips){let best=null;const ink=(X,Y)=>{X=Math.round(X);Y=Math.round(Y);return X>=0&&Y>=0&&X<W&&Y<H&&dark[Y*W+X]>150};
          for(let k=0;k<36;k++){const a=Math.cos(k*Math.PI/36),b=Math.sin(k*Math.PI/36),hit=g=>{for(let e=0;e<.035*big;e++)if(ink(x+g*a*e,y+g*b*e))return [.004,.008,.012].every(v=>ink(x+g*a*(e+v*big),y+g*b*(e+v*big)))?e:0;return 0},p=hit(1),r=hit(-1);if(p&&r&&(!best||p+r<best.l))best={l:p+r,p,r,a,b}}
          if(!best)continue;const th=.004*big;for(let e=-best.r-2;e<=best.p+2;e+=.5)for(let v=-th;v<=th;v+=.5)dark[Math.round(y+best.b*e+best.a*v)*W+Math.round(x+best.a*e-best.b*v)]=230;break}}
      const lines=P.filter(p=>p.free&&p.len>.12*big&&p.w<.035*big&&p.len>5*p.w),dots=P.filter(p=>p.len<.05*big&&p.len<2.6*p.w+2*u);
      if(!lines.some(p=>[1,-1].some(g=>{const E={x:p.x+g*p.ux*p.len/2,y:p.y+g*p.uy*p.len/2};
        return dots.some(a=>{const e=Math.hypot(a.x-E.x,a.y-E.y);return e<.13*big&&dots.some(b=>{if(b===a)return false;const l=Math.hypot(b.x-a.x,b.y-a.y),vx=(b.x-a.x)/l,vy=(b.y-a.y)/l;
          return l<.13*big&&Math.abs((E.x-a.x)*vy-(E.y-a.y)*vx)<.03*big&&(E.x-a.x)*vx+(E.y-a.y)*vy<0&&(a.free||b.free)})})})))continue;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(dark[i]&&near(of[i],k)){let by=false;for(const [X,Y] of [[x-q,y],[x+q,y],[x,y-q],[x,y+q]])if(X>=0&&Y>=0&&X<W&&Y<H&&dark[Y*W+X]>110&&!near(of[Y*W+X],k))by=true;if(!by)m[i]=2}}
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(m[y*W+x]===2)for(let Y=Math.max(0,y-q);Y<=Math.min(H-1,y+q);Y++)for(let X=Math.max(0,x-q);X<=Math.min(W-1,x+q);X++){const j=Y*W+X;if(m[j]!==1&&(m[j]===2||of[j]<0&&dark[j]<70||near(of[j],k)))dark[j]=0}}}
  dottedArrows(dark,W,H,u,Math.max(W,H));const dashLines=dashedBonds(dark,W,H,u,Math.max(W,H));
  // a very small picture, enlarged: its blurred strokes swell and run into each other; they are drawn together again
  if(sharp){const r=Math.max(2,Math.round(.8*scale)),n=2*r+1,tmp=new Float32Array(W*H),src=Float32Array.from(dark);
    for(let y=0;y<H;y++){let s=0;const at=x=>src[y*W+Math.max(0,Math.min(W-1,x))];for(let x=-r;x<=r;x++)s+=at(x);for(let x=0;x<W;x++){tmp[y*W+x]=s/n;s+=at(x+r+1)-at(x-r)}}
    for(let x=0;x<W;x++){let s=0;const at=y=>tmp[Math.max(0,Math.min(H-1,y))*W+x];for(let y=-r;y<=r;y++)s+=at(y);for(let y=0;y<H;y++){const v=src[y*W+x];dark[y*W+x]=Math.max(0,Math.min(255,Math.round(v+1.6*(v-s/n))));s+=at(y+r+1)-at(y-r)}}}
  const vals=[];for(let i=0;i<dark.length;i+=3)if(dark[i]>40)vals.push(dark[i]);
  vals.sort((a,b)=>a-b);const top=vals.length?vals[Math.floor(vals.length*.9)]:255;
  // a part drawn in a pale colour (light blue beside black) is ink as well: each colour is judged by its own darkest strokes,
  // brought up to the darkness of the rest (a very pale colour is a background and stays as it is)
  {const hue=i=>{const r=d[i*4],g=d[i*4+1],b=d[i*4+2],hi=Math.max(r,g,b),c=hi-Math.min(r,g,b);if(dark[i]<=30||c<.6*dark[i])return -1;
      const h=hi===r?((g-b)/c+6)%6:hi===g?(b-r)/c+2:(r-g)/c+4;return Math.round(h*2)%12};
    const by=Array.from({length:12},()=>[]),of=new Int8Array(W*H).fill(-1);
    for(let i=0;i<W*H;i++){const h=hue(i);if(h>=0){of[i]=h;by[h].push(dark[i])}}
    const gain=by.map((_,h)=>{const v=[11,0,1].flatMap(k=>by[(h+k)%12]);if(v.length<20*u*u)return 1;v.sort((a,b)=>a-b);const m=v[Math.floor(v.length*.9)];return m>=85&&m<.75*top?Math.min(2.6,top/m):1});
    // (a coloured stroke along black bonds is a highlight, not ink: much of it lies right beside the black)
    if(gain.some(g=>g>1)){const r=Math.max(2,Math.round(2*u)),all=new Array(12).fill(0),by2=new Array(12).fill(0),blk=j=>of[j]<0&&dark[j]>.8*top;
      for(let y=r;y<H-r;y++)for(let x=r;x<W-r;x++){const i=y*W+x,h=of[i];if(h<0||gain[h]<=1)continue;all[h]++;if(blk(i-r)||blk(i+r)||blk(i-r*W)||blk(i+r*W))by2[h]++}
      const share=gain.map((_,h)=>{let n=0,k=0;for(const q of [11,0,1]){n+=all[(h+q)%12];k+=by2[(h+q)%12]}return n?k/n:0});share.forEach((v,h)=>{if(v>.3)gain[h]=1})}
    if(gain.some(g=>g>1))for(let i=0;i<W*H;i++)if(of[i]>=0&&gain[of[i]]>1)dark[i]=Math.min(255,Math.round(dark[i]*gain[of[i]]))}
  // a drawing whose lines fade with their depth (a helicene seen from the side: grey and pink behind, black and red in front):
  // every line is brought to the darkness of the darkest ones, measured against the darkest ink close by
  if(even){const r=Math.round(1.6*u),mx=Uint8Array.from(dark),tmp=new Uint8Array(W*H);
    // (the greatest value within r on a row, then on a column, by a queue of falling values)
    const run=(from,to,n,at)=>{const q=new Int32Array(n);let a=0,b=0;for(let k=0;k<n+r;k++){if(k<n){const v=from[at(k)];while(b>a&&from[at(q[b-1])]<=v)b--;q[b++]=k}if(k>=r){while(q[a]<k-2*r)a++;to[at(k-r)]=from[at(q[a])]}}};
    for(let y=0;y<H;y++)run(dark,tmp,W,k=>y*W+k);for(let x=0;x<W;x++)run(tmp,mx,H,k=>k*W+x);
    for(let i=0;i<W*H;i++)if(mx[i]>=50&&mx[i]<top)dark[i]=Math.min(255,Math.round(dark[i]*top/mx[i]));else if(mx[i]<50)dark[i]=0}
  const weak=new Uint8Array(W*H),strong=new Uint8Array(W*H),tw=even?.5*top:Math.max(55,.38*top),ts=Math.min(Math.max(110,.6*top),.75*top);
  // (grey ink, as in a drawing set in grey: the letters are read at three quarters of its own darkness, not cut thin)
  for(let i=0;i<W*H;i++){weak[i]=dark[i]>tw?1:0;strong[i]=dark[i]>ts?1:0}
  // (hairlines a little off the level, enlarged, fall apart into the steps of their pixels: where the places just under the limit,
  // each the darkest across its line and between two parts of it a few pixels away, are many, the limit for lines is lower)
  if(!sharp&&!even&&zoom===1){let n=0,all=0;const r=Math.round(3*zoom),e=Math.round(6*zoom);for(let y=e;y<H-e;y++)for(let x=e;x<W-e;x++){const i=y*W+x,v=dark[i];if(weak[i]){all++;continue}if(v<.7*tw)continue;
    for(const [a,b] of [[1,0],[0,1]]){if(dark[i+(b+a*W)*r]>.5*v||dark[i-(b+a*W)*r]>.5*v||v<dark[i+b+a*W]||v<dark[i-b-a*W])continue;const hit=g=>{for(let k=1;k<=e;k++)for(const c of [0,1,-1])if(weak[i+g*k*(a+b*W)+c*(b+a*W)])return true;return false};if(hit(1)&&hit(-1)){n++;break}}}
    if(n>.02*(W+H))for(let i=0;i<W*H;i++)if(dark[i]>.68*tw)weak[i]=1}
  const ovals=ringOvals(weak,strong,dark,W,H,u,Math.max(W,H)/zoom);
  const inked=weak.slice();
  // letters on the darker image
  let S=components(strong,W,H);const big=Math.max(W,H)/zoom;
  // a line of text beside the structure (a caption such as a compound name) is erased: eight or more letter-sized marks
  // side by side on one line, a quarter of the width or more, with no other ink on that line nearby
  {const sm=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h<.1*big&&s.w<.1*big&&s.h>3*u&&s.area>4*u)sm.push(i)}
    const par=new Map(sm.map(i=>[i,i])),fd=i=>{while(par.get(i)!==i)i=par.get(i);return i};
    for(const a of sm)for(const b of sm){if(a>=b)continue;const A=S.stats[a],B=S.stats[b],hm=Math.max(A.h,B.h);
      const ov=Math.min(A.y+A.h,B.y+B.h)-Math.max(A.y,B.y),gap=Math.max(B.x-(A.x+A.w),A.x-(B.x+B.w));
      if(ov>.5*Math.min(A.h,B.h)&&A.h<1.8*B.h&&B.h<1.8*A.h&&gap<.8*hm)par.set(fd(a),fd(b))}
    const grp=new Map();for(const i of sm){const r=fd(i);if(!grp.has(r))grp.set(r,[]);grp.get(r).push(i)}
    let erased=false;
    for(const g of grp.values()){if(g.length<8)continue;
      const x0=Math.min(...g.map(i=>S.stats[i].x)),x1=Math.max(...g.map(i=>S.stats[i].x+S.stats[i].w)),y0=Math.min(...g.map(i=>S.stats[i].y)),y1=Math.max(...g.map(i=>S.stats[i].y+S.stats[i].h));
      if(x1-x0<.25*W)continue;
      // the line may go on after a wider space (a superscript reference, a compound number in parentheses)
      const pad=Math.round(.3*(y1-y0)),Y0=Math.max(0,y0-pad),Y1=Math.min(H,y1+pad);let X0=x0,X1=x1;
      // (not onto marks of another colour: black letters of the structure beside a caption in red)
      const tint=k=>{const st=S.stats[k];let c=0,n=0;for(let y=st.y;y<st.y+st.h;y++)for(let x=st.x;x<st.x+st.w;x++){const j=y*W+x;if(S.lab[j]!==k)continue;n++;
        if(Math.max(d[j*4],d[j*4+1],d[j*4+2])-Math.min(d[j*4],d[j*4+1],d[j*4+2])>60)c++}return n&&c>.5*n};
      const lineTint=g.filter(tint).length>.5*g.length;
      for(let grow=true;grow;){grow=false;for(let i=1;i<=S.n;i++){const t=S.stats[i];if(t.w>.1*big||t.y<Y0||t.y+t.h>Y1||t.x>=X0&&t.x+t.w<=X1||tint(i)!==lineTint)continue;
        if(t.x+t.w<X0&&X0-(t.x+t.w)<2*(y1-y0)){X0=t.x;grow=true}else if(t.x>X1&&t.x-X1<2*(y1-y0)){X1=t.x+t.w;grow=true}}}
      X0=Math.max(0,X0-pad);X1=Math.min(W,X1+pad);
      const satAt=j=>Math.max(d[j*4],d[j*4+1],d[j*4+2])-Math.min(d[j*4],d[j*4+1],d[j*4+2])>60;
      let inside=0,outside=0;for(let y=Y0;y<Y1;y++)for(let x=0;x<W;x++)if(weak[y*W+x]){if(x>=X0&&x<X1)inside++;else if(!lineTint||satAt(y*W+x))outside++}
      if(outside>.05*inside)continue;
      // (a ring or a chain of the structure reaches through the row: its labels stand level, TIPSO and NAc of a pyrrolidine)
      {const h=y1-y0;let through=false;for(const t of components(weak,W,H).stats){if(t&&t.h>1.6*h&&t.w>h&&t.y<y0&&t.y+t.h>y1&&t.x>X0&&t.x+t.w<X1)through=true}if(through)continue}
      // (labels set side by side at the tops of bonds, OMe and CO2Me: at two places a bond or the dash of a hashed one ends
      // close above or below the row)
      {const h=y1-y0,near=[];for(let i=1;i<=S.n;i++){const t=S.stats[i];if(t.x+t.w<x0||t.x>x1||t.area<3*u)continue;
          const under=t.y-y1,over=y0-t.y-t.h,bond=t.h>1.6*h||t.w>2.5*h||t.h<.3*h&&t.w>1.5*t.h&&t.w<1.2*h;if(!bond)continue;
          if(under>=-.35*h&&under<.6*h||over>=-.1*h&&over<.6*h){const y=t.y+t.h/2>y0?t.y:t.y+t.h-1;let a=0,n=0;for(let x=t.x;x<t.x+t.w;x++)if(S.lab[y*W+x]===i){a+=x;n++}if(n)near.push(a/n)}}
        // (or where one large part of the structure comes up to the row at several places)
        for(const y of [y1+.4*h,y1+.6*h,y0-.4*h,y0-.6*h].map(Math.round)){if(y<0||y>=H)continue;
          for(let x=x0;x<=x1;x++){const i=S.lab[y*W+x],t=i&&S.stats[i];if(!t||t.h<=1.6*h&&t.w<=2.5*h)continue;let e=x;while(e<=x1&&S.lab[y*W+e]===i)e++;if(e-x<.6*h)near.push((x+e-1)/2);x=e}}
        near.sort((a,b)=>a-b);if(near.length>1&&near[near.length-1]-near[0]>1.5*h)continue
        // (a long group at the end of a bond, OCH2CO2CH3: the bond comes up to its first or last letter)
        if(near.length&&x1-x0<9*h&&[x0,x1].some(e=>near.every(x=>Math.abs(x-e)<.9*h)))continue}
      for(let y=Y0;y<Y1;y++)for(let x=X0;x<X1;x++){weak[y*W+x]=0;strong[y*W+x]=0}
      erased=true}
    if(erased)S=components(strong,W,H)}
  // What the crop cut off at an edge of the picture (an arrow head, a mark, the tops of a line of text) and what stands apart from
  // the drawing is no part of it. A cut mark close to the drawing stays, unless it is one of a row of five or more.
  {const F=components(weak,W,H),e=Math.max(1,Math.round(.7*scale)),gone=new Set(),cut=[];
    for(let i=1;i<=F.n;i++){const s=F.stats[i],on=[s.x<=e,s.y<=e,s.x+s.w>=W-e,s.y+s.h>=H-e];if(!on.some(Boolean)||Math.max(s.w,s.h)>.25*big||s.area<3*u)continue;cut.push({i,s,on})}
    if(cut.length){const own=new Set(cut.map(c=>c.i)),r=Math.round(.032*big);
      for(const c of cut){const {s}=c;let hit=false;for(let y=Math.max(0,s.y-r);y<Math.min(H,s.y+s.h+r)&&!hit;y++)for(let x=Math.max(0,s.x-r);x<Math.min(W,s.x+s.w+r);x++){const k=F.lab[y*W+x];if(k&&!own.has(k)&&F.stats[k].area>6*u){hit=true;break}}if(!hit)gone.add(c.i)}
      // (the H of an HO whose O stands at the end of a bond, both cut a little: it stays with it)
      for(let more=true;more;){more=false;for(const c of cut){if(!gone.has(c.i))continue;if(cut.some(o=>!gone.has(o.i)&&o.i!==c.i&&Math.abs(o.s.h-c.s.h)<.25*o.s.h&&Math.min(o.s.y+o.s.h,c.s.y+c.s.h)-Math.max(o.s.y,c.s.y)>.7*o.s.h&&Math.max(o.s.x-c.s.x-c.s.w,c.s.x-o.s.x-o.s.w)<.35*o.s.h)){gone.delete(c.i);more=true}}}
      // (a line of text cut along its length)
      for(const side of [1,3]){const row=cut.filter(c=>c.on[side]&&c.s.h<.06*big&&Math.max(c.s.w,c.s.h)>5*u).sort((a,b)=>a.s.x-b.s.x);for(let a=0;a<row.length;){let b=a;while(b+1<row.length&&row[b+1].s.x-row[b].s.x-row[b].s.w<.035*big)b++;
          if(b-a>=4){const x0=row[a].s.x,x1=row[b].s.x+row[b].s.w,h=Math.max(...row.slice(a,b+1).map(c=>c.s.h));for(let k=a;k<=b;k++)gone.add(row[k].i);
            for(let i=1;i<=F.n;i++){const s=F.stats[i];if(s.x>=x0-2&&s.x+s.w<=x1+2&&(side===3?s.y>=H-1.3*h:s.y+s.h<=1.3*h))gone.add(i)}}a=b+1}}}
    if(gone.size){for(let k=0;k<W*H;k++)if(gone.has(F.lab[k]))weak[k]=strong[k]=0;S=components(strong,W,H)}}
  // The symbol of a ring conformation set beside a sugar (4C1, 1C4, 3S1, BO,3): a bold letter with a raised number before it and
  // a lowered one behind it, or lowered marks with a comma, clearly bolder than the letters of the drawing
  {const F=components(weak,W,H),L=[];for(let i=1;i<=F.n;i++){const s=F.stats[i];if(s.h>.13*big||s.w>.13*big||s.h<4*u)continue;let rim=0;for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){if(F.lab[y*W+x]!==i)continue;if(!x||!y||x>W-2||y>H-2||F.lab[y*W+x-1]!==i||F.lab[y*W+x+1]!==i||F.lab[(y-1)*W+x]!==i||F.lab[(y+1)*W+x]!==i)rim++}
      L.push({i,s,t:2*s.area/rim})}
    const all=L.filter(m=>m.s.w>.45*m.s.h&&m.s.h>8*u).map(m=>m.t).sort((a,b)=>a-b),t0=all[Math.floor(.4*all.length)],gone=new Set();
    if(all.length>=6)for(const m of L){const s=m.s;if(m.t<1.45*t0||s.w<.5*s.h||s.w>1.3*s.h||gone.has(m.i))continue;
      // (C, B, S, T, H or E, not the F of a bold PF6)
      {const k=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)k[y*s.w+x]=F.lab[(s.y+y)*W+s.x+x]===m.i?1:0;const [ch,v]=readLetter(k,s.w,s.h);if(v>.6&&/^[FNPRMK]$/.test(ch))continue}
      // (its marks are digits, or the O and B of BO,3: an F, an H or a wedge beside a bold letter is part of the drawing)
      const glyph=o=>{if(o.ok!==undefined)return o.ok;const q=o.s;if(q.w<.5*q.h)return o.ok=true;const k=new Uint8Array(q.w*q.h);for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++)k[y*q.w+x]=F.lab[(q.y+y)*W+q.x+x]===o.i?1:0;const [,d]=readDigit(k,q.w,q.h),[l,v]=readLetter(k,q.w,q.h);return o.ok=d>=.4&&d>v-.1||/^[OBNS]$/.test(l)&&v>=.4};
      const mark=(o,low)=>o!==m&&o.t>1.25*t0&&glyph(o)&&o.s.h>.45*s.h&&o.s.h<.95*s.h&&o.s.w<1.1*o.s.h&&(low?o.s.y+o.s.h>s.y+1.05*s.h&&o.s.y>s.y+.2*s.h:o.s.y<s.y+.1*s.h&&o.s.y+o.s.h<s.y+.85*s.h&&o.s.y+o.s.h>s.y-.1*s.h);
      const up=L.find(o=>mark(o,false)&&s.x-o.s.x-o.s.w>-.25*s.h&&s.x-o.s.x-o.s.w<.35*s.h),low=[];let x=s.x+s.w;
      for(;;){const o=L.concat(F.stats.map((q,i)=>({i,s:q,t:9*t0})).filter(q=>q.s&&q.s.h<.4*s.h&&q.s.h>.08*s.h&&q.s.w<.3*s.h&&q.s.y>s.y+.7*s.h)).filter(o=>!low.includes(o)&&!low.some(l=>l.i===o.i)&&(mark(o,true)||o.s.h<.4*s.h&&o.s.y>s.y+.7*s.h&&o.t===9*t0)&&o.s.x-x>-.3*s.h&&o.s.x-x<.35*s.h&&o.s.y<s.y+1.5*s.h).sort((p,q)=>p.s.x-q.s.x)[0];if(!o||low.length>4)break;low.push(o);x=o.s.x+o.s.w}
      const comma=low.some(o=>o.t===9*t0),nums=low.filter(o=>o.t!==9*t0);if(!(up&&nums.length||comma&&nums.length>=2))continue;
      for(const o of [m,...up?[up]:[],...low])gone.add(o.i)}
    if(gone.size){for(let k=0;k<W*H;k++)if(gone.has(F.lab[k]))weak[k]=strong[k]=0;S=components(strong,W,H)}}
  // the name of a part of the molecule set beside it (Gly-4, Ser-2, 3,5-AcO-Pip-3): letters close together on one line, a hyphen
  // and a number at the end, touching no line
  // (the letters may run into each other: the row is looked at column by column)
  {const F=components(weak,W,H),sm=[],top=.07*big;for(let i=1;i<=F.n;i++){const s=F.stats[i];if(s.h<top&&s.w<.2*big&&s.area>3*u&&s.h>1.5*u)sm.push(i)}
    const at=i=>F.stats[i],par=new Map(sm.map(i=>[i,i])),fd=i=>{while(par.get(i)!==i)i=par.get(i);return i};
    for(const a of sm)for(const b of sm){if(a>=b)continue;const A=at(a),B=at(b),h=Math.max(A.h,B.h),gap=Math.max(B.x-A.x-A.w,A.x-B.x-B.w);if(gap<.32*h&&gap>-.3*h&&Math.min(A.y+A.h,B.y+B.h)-Math.max(A.y,B.y)>.6*Math.min(A.h,B.h))par.set(fd(a),fd(b))}
    const rows=new Map();for(const i of sm){const r=fd(i);if(!rows.has(r))rows.set(r,new Set());rows.get(r).add(i)}
    const gone=new Set();
    for(const g of rows.values()){const b=[...g].map(at),x0=Math.min(...b.map(q=>q.x)),x1=Math.max(...b.map(q=>q.x+q.w)),y0=Math.min(...b.map(q=>q.y)),y1=Math.max(...b.map(q=>q.y+q.h)),w=x1-x0,h=y1-y0;if(h<6*u||h>1.2*top||w<2.4*h||w>14*h)continue;
      // (nor a chain drawn up to an O: a long mark with little ink in its extent)
      if(b.some(q=>q.w>1.3*q.h&&q.area<.27*q.w*q.h))continue;
      // (nor a label that the dashes of a hashed bond come down to, the last of them grown onto its letters)
      if(F.stats.filter(q=>q&&q.h<.35*h&&q.w>.2*h&&q.w<1.5*h&&q.w>1.2*q.h&&q.x+q.w/2>x0&&q.x+q.w/2<x1&&(q.y+q.h<=y0+2&&q.y>y0-1.6*h||q.y>=y1-2&&q.y+q.h<y1+1.6*h)).length>1)continue;
      const col=[];for(let x=x0;x<x1;x++){let a=-1,e=-1;for(let y=y0;y<y1;y++)if(g.has(F.lab[y*W+x])){if(a<0)a=y;e=y}col.push([a,e])}
      // from the right: the number (its height is that of a capital), then the hyphen
      for(let e=w-1,k=0;k<1;k++){let a=e;const flat=c=>c[0]<0||c[1]-c[0]<.34*h&&c[0]>y0+.25*h&&c[1]<y0+.85*h;// (the round side of a digit is flat for a column or two)
        for(let n=0;n<.35*h&&flat(col[a]);n++)a--;while(a>=0&&!flat(col[a]))a--;let q=a;while(q>=0&&flat(col[q]))q--;
        const nw=e-a,ink=col.slice(q+1,a+1).filter(c=>c[0]>=0).length;if(q<1.2*h||nw<.25*h||nw>1.6*h||ink<.12*h||a-q>.9*h)break;
        // (a hyphen: one level bar, thinner than long, at half height; no blurred meeting of two letters, no arm of an F)
        {const bar=[];let p0=-1,p1=-1;for(let x=q+1;x<=a;x++)if(col[x][0]>=0){if(p0<0)p0=x;p1=x;bar.push(col[x])}const th=bar.map(c=>c[1]-c[0]+1).sort((x,y)=>x-y)[bar.length>>1],mid=bar.map(c=>(c[0]+c[1])/2);
          const in0=mid.slice(Math.floor(.2*mid.length),Math.ceil(.8*mid.length)),m0=(Math.min(...in0)+Math.max(...in0))/2-y0;
          if(bar.length<p1-p0||th>.28*h||bar.length<1.2*th||bar.length>.6*h||Math.max(...in0)-Math.min(...in0)>.12*h||m0<.36*h||m0>.66*h)break}
        // (one or two digits)
        let ny0=1e9,ny1=-1;for(let x=a+1;x<=e;x++)if(col[x][0]>=0){ny0=Math.min(ny0,col[x][0]);ny1=Math.max(ny1,col[x][1])}const nh=ny1-ny0+1,m=new Uint8Array(nw*nh);for(let y=0;y<nh;y++)for(let x=0;x<nw;x++)m[y*nw+x]=g.has(F.lab[(ny0+y)*W+x0+a+1+x])?1:0;
        if(nw<.95*nh){const d=readDigit(m,nw,nh)[1],l=readLetter(m,nw,nh)[1];if(nw>.5*nh&&(d<.5||d<l-.05))break}
        for(const i of g)gone.add(i)}}
    if(gone.size){for(let k=0;k<W*H;k++)if(gone.has(F.lab[k]))weak[k]=strong[k]=0;S=components(strong,W,H)}}
  // (a letter of a small crop can be a tenth of its height or more)
  // two letters of a blurred label that run into each other (OH, NH in a small picture enlarged) are cut apart where the ink
  // between them is thinnest, when each half reads as a letter and both together as such a label
  {const F=components(weak,W,H);let any=false;
    for(let k=1;k<=F.n;k++){const s=F.stats[k];if(s.h>=.13*big||s.h<5*u||s.w<1.45*s.h||s.w>2.7*s.h)continue;
      const own=new Uint8Array(s.w*s.h);let dk=0;for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const j=(s.y+y)*W+s.x+x;if(F.lab[j]===k){own[y*s.w+x]=1;dk=Math.max(dk,dark[j])}}
      if(straightness(own,s.w,s.h).line)continue;
      // (at a few darknesses of its own ink: the blur between the letters is lighter than their strokes)
      const half=(x0,x1,lim)=>{let y0=s.h,y1=-1,a=x1,b=x0;const on=(x,y)=>own[y*s.w+x]&&dark[(s.y+y)*W+s.x+x]>lim;for(let y=0;y<s.h;y++)for(let x=x0;x<x1;x++)if(on(x,y)){y0=Math.min(y0,y);y1=Math.max(y1,y);a=Math.min(a,x);b=Math.max(b,x)}
        const w=b-a+1,h=y1-y0+1;if(w<2||h<.7*s.h)return null;const m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)m[y*w+x]=on(a+x,y0+y)?1:0;return readLetter(m,w,h)};
      let best=null;for(const q of [.45,.55,.65,.75])for(let at=Math.round(.4*s.w);at<=.6*s.w;at++){const A=half(0,at,q*dk),B=A&&half(at+1,s.w,q*dk);if(!A||!B||!/^(OH|HO|NH|HN)$/i.test(A[0]+B[0]))continue;
        const v=Math.min(A[1],B[1]);if(v>=.55&&v>(best?.v??0))best={v,at,lim:q*dk}}
      if(!best)continue;
      for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(own[y*s.w+x]){const j=(s.y+y)*W+s.x+x;strong[j]=x!==best.at&&dark[j]>best.lim?1:0;if(x===best.at)weak[j]=0}
      any=true}
    // (and N above H, or H above N, that touch: cut across)
    for(let k=1;k<=F.n;k++){const s=F.stats[k];if(s.w>=.13*big||s.w<4*u||s.h<1.8*s.w||s.h>3.2*s.w||s.h>.25*big)continue;
      const own=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(F.lab[(s.y+y)*W+s.x+x]===k)own[y*s.w+x]=1;
      if(straightness(own,s.w,s.h).line)continue;
      const part=(y0,y1)=>{const h=y1-y0,m=own.slice(y0*s.w,y1*s.w);let a=s.w,b=-1;for(let y=0;y<h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x]){a=Math.min(a,x);b=Math.max(b,x)}const w=b-a+1;if(w<2)return null;
        const q=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)q[y*w+x]=m[y*s.w+a+x];return readLetter(q,w,h)};
      let best=null;for(let at=Math.round(.42*s.h);at<=.58*s.h;at++){const A=part(0,at),B=part(at+1,s.h);if(!A||!B||!/^(NH|HN)$/.test(A[0]+B[0]))continue;const v=Math.min(A[1],B[1]);if(v>=.65&&v>(best?.v??0))best={v,at}}
      if(!best)continue;const c=Math.max(1,Math.round(.03*s.h));
      for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(own[y*s.w+x]){const j=(s.y+y)*W+s.x+x,cut=Math.abs(y-best.at)<=(c>>1);strong[j]=cut?0:1;if(cut)weak[j]=0}
      any=true}
    if(any)S=components(strong,W,H)}
  // (the H of a blurred serif label: two posts of one height whose crossbar is only pale)
  {const P=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h>5*u&&s.h<.13*big&&s.w<.6*s.h&&s.w>.15*s.h)P.push(s)}let any=false;
    for(const a of P)for(const b of P){const h=a.h,gap=b.x-a.x-a.w;if(gap<.1*h||gap>.75*h||Math.abs(a.h-b.h)>.12*h||Math.abs(a.y-b.y)>.12*h||Math.abs(a.w-b.w)>.2*h)continue;
      const has=(x,p,q)=>{for(let y=Math.round(a.y+p*h);y<=a.y+q*h;y++)if(weak[y*W+x])return true;return false};let bar=0,open=0;
      for(let x=a.x+a.w;x<b.x;x++){if(has(x,.38,.62))bar++;if(!has(x,.16,.3)&&!has(x,.7,.84))open++}
      if(bar<gap||open<.6*gap)continue;const y0=Math.round(a.y+.38*h),y1=Math.round(a.y+.62*h);
      for(let x=a.x+a.w-1;x<=b.x;x++){let m=-1,v=-1;for(let y=y0;y<=y1;y++)if(dark[y*W+x]>v){v=dark[y*W+x];m=y}for(const y of [m-1,m,m+1])if(weak[y*W+x])strong[y*W+x]=1}any=true}
    if(any)S=components(strong,W,H)}
  // (the O and C of a blurred OCH3 that run into each other beside its H: cut where both halves read best)
  {let any=false;const hs=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h>5*u&&s.h<.13*big&&s.w>.6*s.h&&s.w<1.2*s.h)hs.push(s)}
    for(let k=1;k<=S.n;k++){const s=S.stats[k];if(s.h>=.13*big||s.h<5*u||s.w<1.55*s.h||s.w>2.5*s.h||s.area<.2*s.w*s.h)continue;
      const next=hs.find(o=>Math.abs(o.h-s.h)<.2*s.h&&Math.abs(o.y-s.y)<.2*s.h&&o.x-s.x-s.w<.75*s.h&&o.x-s.x-s.w>-.1*s.h);if(!next)continue;
      const on=(x,y)=>S.lab[(s.y+y)*W+s.x+x]===k,part=(x0,x1)=>{let y0=s.h,y1=-1,a=x1,b=x0;for(let y=0;y<s.h;y++)for(let x=x0;x<x1;x++)if(on(x,y)){y0=Math.min(y0,y);y1=Math.max(y1,y);a=Math.min(a,x);b=Math.max(b,x)}
        const w=b-a+1,h=y1-y0+1;if(w<2||h<.75*s.h)return null;const m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)m[y*w+x]=on(a+x,y0+y)?1:0;const p=readLetter(m,w,h),q=readSerifLetter(m,w,h);return q[1]>p[1]?q:p};
      let best=null;for(let at=Math.round(.4*s.w);at<=.62*s.w;at++){const A=part(0,at),B=A&&part(at+1,s.w);if(!A||!B)continue;
        // (the arms of the C pale: what is left of it reads as an r or t, and its shape is taken from the pale ink)
        const pale=/^[Oo][rtLE]$/.test(A[0]+B[0])&&A[1]>=.7&&next.x-s.x-s.w>.2*s.h;if(!/^[Oo][Cc]$/.test(A[0]+B[0])&&!pale)continue;const v=pale?.55+.1*A[1]:Math.min(A[1],B[1]);if(v>=.55&&v>(best?.v??0))best={v,at,pale}}
      if(!best)continue;for(let y=s.y;y<s.y+s.h;y++)strong[y*W+s.x+best.at]=0;
      if(best.pale)for(let y=s.y-1;y<=s.y+s.h;y++)for(let x=s.x+best.at+1;x<next.x-2;x++)if(y>=0&&y<H&&weak[y*W+x]&&dark[y*W+x]>.7*tw)strong[y*W+x]=1;any=true}
    if(any)S=components(strong,W,H)}
  // (the P of a phosphonic acid or phosphate whose P=O lines run into it from above or below: one or two upright lines on a box of the
  // height of the other letters, which reads as a P by itself)
  {const near=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h<=5*u||s.h>=.17*big||s.w>1.4*s.h||s.w<.45*s.h||s.area<6*u)continue;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;const r=readLetter(m,s.w,s.h);if(r[1]>=.68&&/^[OH]$/i.test(r[0]))near.push(s)}
    let any=false;if(near.length>1)for(let k=1;k<=S.n;k++){const s=S.stats[k];const hs=near.filter(o=>o!==s&&Math.abs(o.x-s.x)<4*o.h&&Math.abs(o.y-s.y)<4*o.h).map(o=>o.h).sort((x,y)=>x-y);if(hs.length<2)continue;const h=hs[hs.length>>1];
      if(s.w<.5*h||s.w>1.1*h||s.h<1.2*h||s.h>2.6*h)continue;const on=(x,y)=>S.lab[(s.y+y)*W+s.x+x]===k;
      let best=null;for(const low of [true,false])for(const q of [.92,.96,1,1.04]){const hh=Math.min(s.h-2,Math.round(q*h)),y0=low?s.h-hh:0;let a=s.w,b=-1;for(let y=y0;y<y0+hh;y++)for(let x=0;x<s.w;x++)if(on(x,y)){a=Math.min(a,x);b=Math.max(b,x)}
        const w=b-a+1;if(w<.45*hh)continue;const m=new Uint8Array(w*hh);for(let y=0;y<hh;y++)for(let x=0;x<w;x++)m[y*w+x]=on(a+x,y0+y)?1:0;const r=readLetter(m,w,hh);if(r[0]!=='P'||r[1]<.72)continue;
        // (what is left: thin upright strokes only, one or two on each level)
        let ok=0,n=0;for(let y=low?0:y0+hh;y<(low?y0:s.h);y++){let runs=0,wide=0;for(let x=0;x<s.w;x++)if(on(x,y)){if(!x||!on(x-1,y))runs++;wide++}n++;if((runs===1||runs===2)&&wide<.45*h)ok++}
        if(n<.15*h||ok<.8*n)continue;if(!best||r[1]>best.v)best={v:r[1],y:low?y0:y0+hh}}
      if(!best)continue;const e=Math.max(1,Math.round(.02*h));for(let y=best.y-e;y<=best.y+(best.y<s.h/2?-1:e-1);y++)for(let x=0;x<s.w;x++)if(y>=0&&y<s.h&&on(x,y))strong[(s.y+y)*W+s.x+x]=weak[(s.y+y)*W+s.x+x]=0;any=true}
    if(any)S=components(strong,W,H)}
  // (larger still in a crop of one ring: when nothing of that size reads as a letter, marks up to a sixth are looked at)
  let lim=.13;{const reads=i=>{const s=S.stats[i];if(s.w>1.4*s.h||s.h<5*u)return false;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;return !straightness(m,s.w,s.h).line&&readLetter(m,s.w,s.h)[1]>=.7};
    const small=[],large=[];for(let i=1;i<=S.n;i++){const s=S.stats[i],z=Math.max(s.w,s.h);if(z<.17*big&&s.area>6*u&&(z<.13*big?small:s.h>.09*big?1:0)&&reads(i))(z<.13*big?small:large).push(s.h)}
    // (or letters of one height, some a little wider than the limit: C and O beside N)
    if(large.length&&(!small.length||small.every(h=>large.some(g=>Math.abs(g-h)<.15*g))))lim=.17}
  let cand=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h<lim*big&&s.w<lim*big&&s.area>6*u)cand.push(i)}
  const hs=cand.map(i=>S.stats[i].h).filter(h=>h>5*u).sort((a,b)=>a-b);
  let cap=hs.length?hs[hs.length>>1]:10*u;
  // many small marks (the dashes of hashed wedges) make the median too small: the height of the marks read as letters
  // well above it is used instead
  {const reads=i=>{const s=S.stats[i];if(s.w>1.4*s.h)return false;
      const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
      return !straightness(m,s.w,s.h).line&&(([c,v])=>v>=.6&&(c||' '))(readLetter(m,s.w,s.h))};
    const high=(a,b)=>cand.filter(i=>S.stats[i].h>a*cap&&S.stats[i].h<=b*cap&&reads(i));let tall=high(1.35,4);
    // (thin lines in many short pieces: the letters are still higher above them)
    if(!tall.length){const more=high(4,8).filter(i=>/[A-Z]/.test(reads(i))&&reads(i)!=='I'),h=more.map(i=>S.stats[i].h);if(more.length>=2&&Math.max(...h)<1.2*Math.min(...h))tall=more}
    const read=tall.map(i=>S.stats[i].h).sort((a,b)=>a-b);
    // (short pieces of thin slanted lines look like I, l and t: they do not count against two real letters)
    const bars=tall.filter(i=>/[A-Z]/.test(reads(i))&&reads(i)!=='I').length>=2;
    const fit=cand.filter(i=>S.stats[i].h>=.6*cap&&S.stats[i].h<=1.35*cap&&(c=>bars?c&&!/[Ilti]/.test(c):c)(reads(i))).length;
    if(read.length>=2&&read.length>fit)cap=read[read.length>>1]
    // (one letter alone, the O of a ketone, beside hashed bonds: the small marks are their dashes, each in a sloping row of three
    // or more at even steps, and no letters)
    else if(read.length===1&&read[0]>2*cap&&read[0]>.04*big){const m=cand.filter(i=>S.stats[i].h<=1.35*cap).map(i=>{const q=S.stats[i];return {x:q.x+q.w/2,y:q.y+q.h/2}});
      const row=p=>m.some(q=>{const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);if(q===p||d>1.8*cap||Math.abs(dy)<.35*Math.abs(dx))return false;const on=k=>m.some(r=>Math.hypot(r.x-p.x-k*dx,r.y-p.y-k*dy)<.3*d);return on(2)&&(on(3)||on(-1))||on(-1)&&on(-2)||on(-1)&&on(2)});
      if(m.length>=4&&m.filter(row).length>=.9*m.length)cap=read[0]}
    // (the same with letters only a little above it: at least three clearly read letters, half of them a fifth taller)
    else{const sure=i=>{const s=S.stats[i];if(s.w>1.4*s.h||s.w<.4*s.h)return false;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
        if(straightness(m,s.w,s.h).line)return false;const [ch,v]=readLetter(m,s.w,s.h);return v>=.8&&/^[A-Z]$/.test(ch)&&(/^[ONHC]$/.test(ch)||readDigit(m,s.w,s.h)[1]<v)};
      const tall=cand.filter(i=>S.stats[i].h>=.9*cap&&S.stats[i].h<=1.6*cap&&sure(i)).map(i=>S.stats[i].h).sort((a,b)=>a-b);
      if(tall.length>=3&&tall[tall.length>>1]>1.2*cap)cap=tall[tall.length>>1];
      // (or among many atom numbers: six or more O, N and H of one height, a fifth taller than the numbers)
      else{const atoms=cand.filter(i=>{const s=S.stats[i];if(s.h<=1.18*cap||s.h>1.7*cap||s.w>1.4*s.h||s.w<.5*s.h)return false;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
          const [ch,v]=readLetter(m,s.w,s.h);return v>=.6&&/^[ONH]$/i.test(ch)}).map(i=>S.stats[i].h).sort((a,b)=>a-b),mid=atoms[atoms.length>>1];
        if(atoms.length>=8&&atoms.filter(h=>Math.abs(h-mid)<.08*mid).length>=.8*atoms.length)cap=mid;
        // (the lower marks are the words of a caption, four marks or more close together in a line; the O, N and H of the drawing stand
        // alone or in twos, all of one height)
        else if((()=>{const box=cand.map(i=>S.stats[i]).filter(s=>s.h>.6*cap&&s.h<1.8*cap&&s.w<1.6*cap),word=s=>{const row=[s];for(const p of row)for(const q of box)if(!row.includes(q)&&Math.max(q.x-p.x-p.w,p.x-q.x-q.w)<.5*cap&&Math.min(p.y+p.h,q.y+q.h)-Math.max(p.y,q.y)>.6*Math.min(p.h,q.h))row.push(q);return row.length>=4};
            const low=box.filter(s=>Math.abs(s.h-cap)<.12*cap&&s.w>.3*s.h),own=cand.filter(i=>{const s=S.stats[i];if(s.h<=1.25*cap||s.h>1.7*cap||s.w>1.4*s.h||s.w<.5*s.h||word(s))return false;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;const [ch,v]=readLetter(m,s.w,s.h);return v>=.6&&/^[ONH]$/i.test(ch)}).map(i=>S.stats[i].h).sort((a,b)=>a-b),mid=own[own.length>>1];
            if(own.length<3||!own.every(h=>Math.abs(h-mid)<.08*mid)||low.length<5||low.filter(word).length<.9*low.length)return false;cap=mid;return true})());
        // (four to seven of them, where nearly all marks of the lower height read as digits)
        else if(atoms.length>=4&&atoms.every(h=>Math.abs(h-mid)<.08*mid)){let n=0,k=0;for(const i of cand){const s=S.stats[i];if(Math.abs(s.h-cap)>.12*cap||s.w>.9*s.h||s.w<.2*s.h)continue;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
            n++;const d=readDigit(m,s.w,s.h),l=readLetter(m,s.w,s.h);if(d[1]>=.6&&d[1]>=l[1]-.03||s.w<.45*s.h)k++}
          if(n>=5&&k>=.85*n)cap=mid}}}}
  // (thin lines in many short pieces and thin letters with serifs: the letters are looked for in the fainter image)
  {const row=cand.filter(i=>S.stats[i].h>=.6*cap&&S.stats[i].h<=1.35*cap),bit=i=>{const s=S.stats[i],m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;return straightness(m,s.w,s.h).line||/[Ilti]/.test(readLetter(m,s.w,s.h)[0]||'I')};
    if(row.length>=8&&row.filter(bit).length>=.8*row.length){const F=components(weak,W,H),hits=[];let plain=0;
      for(let k=1;k<=F.n;k++){const s=F.stats[k];if(s.h<1.35*cap||s.h>8*cap||s.h>.2*big||s.w>1.4*s.h||s.w<.4*s.h||s.h<10*u)continue;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=F.lab[(s.y+y)*W+s.x+x]===k?1:0;
        if(straightness(m,s.w,s.h).line)continue;const p=readLetter(m,s.w,s.h),q=readSerifLetter(m,s.w,s.h);if(p[1]>=.76)plain++;if(/[NHFRACS]/.test(q[0]||'')&&q[1]>=.62&&q[1]>=p[1]-.02)hits.push(s.h)}
      hits.sort((a,b)=>a-b);if(!plain&&hits.length>=2&&hits[hits.length-1]<1.25*hits[0])cap=hits[hits.length>>1]}}
  // a letter of thin strokes whose fainter parts are missing from the darker image (the top and bottom of an O, the bar of an H)
  // falls into pieces there: when the fainter ink joins the pieces into one mark of letter size that reads as a letter, that mark is used
  {const F=components(weak,W,H),in_=new Map();for(const i of cand){const s=S.stats[i];let k=0;for(let y=s.y;y<s.y+s.h&&!k;y++)for(let x=s.x;x<s.x+s.w;x++)if(S.lab[y*W+x]===i){k=F.lab[y*W+x];break}
      if(k){if(!in_.has(k))in_.set(k,[]);in_.get(k).push(i)}}
    let any=false;for(const [k,ps] of in_){const s=F.stats[k];if(ps.length<2||s.h<.75*cap||s.h>1.35*cap||s.w>1.2*cap||s.w<.4*cap)continue;
      const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=F.lab[(s.y+y)*W+s.x+x]===k?1:0;
      const [ch,score]=readLetter(m,s.w,s.h);if(score<.65||!/^[OHNCS]$/i.test(ch))continue;
      for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x])strong[(s.y+y)*W+s.x+x]=1;any=true}
    if(any){S=components(strong,W,H);cand=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h<lim*big&&s.w<lim*big&&s.area>6*u)cand.push(i)}}}
  // small letters in thin print with serifs (Times) beside thick lines: their thin strokes are missing from the darker image and
  // their shapes differ from the letters compared above. When two or more marks of the fainter image are clearly serif letters and
  // none is clearly a letter without serifs, the marks are compared with serif letters, by their fainter ink
  let serif=false;
  {const faint=new Uint8Array(W*H);for(let i=0;i<faint.length;i++)faint[i]=dark[i]>.6*tw?1:0;const hits=[];let plain=0;
    const size=s=>s.h>=.6*cap&&s.h<=1.5*cap&&s.w<=1.5*cap&&s.w>.35*s.h&&s.h>8*u,cut=(F,k)=>{const s=F.stats[k],m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=F.lab[(s.y+y)*W+s.x+x]===k?1:0;return m};
    const scan=F=>{for(let k=1;k<=F.n;k++){const s=F.stats[k];if(!size(s))continue;const m=cut(F,k);if(straightness(m,s.w,s.h).line)continue;
      const p=readLetter(m,s.w,s.h),q=readSerifLetter(m,s.w,s.h);if(p[1]>=.76&&/[A-Z]/.test(p[0]))plain++;if(q[1]>=.6&&q[1]>=p[1]-.02)hits.push({s,m,q,p})}};
    const F=components(weak,W,H);scan(F);
    if(!plain&&hits.some(h=>/[NHFRACS]/.test(h.q[0]))){const G=components(faint,W,H);scan(G);
      const own=[];for(const h of hits)if(/[NHFRACS]/.test(h.q[0])&&h.q[1]>=.62&&h.q[1]>=h.p[1]+.04&&!own.some(o=>Math.abs(o.s.x-h.s.x)<.5*cap&&Math.abs(o.s.y-h.s.y)<.5*cap))own.push(h);
      if(own.length>=2&&!plain){serif=true;const hh=own.map(h=>h.s.h).sort((a,b)=>a-b)[own.length>>1];
        for(const {s,m} of hits)if(s.h>.55*hh&&s.h<1.25*hh)for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x])strong[(s.y+y)*W+s.x+x]=weak[(s.y+y)*W+s.x+x]=1;
        // (an H whose thin bar is lost: its two stems, upright, of one height, half a letter apart)
        const st=[];for(let k=1;k<=F.n;k++){const s=F.stats[k];if(s.h>.8*hh&&s.h<1.2*hh&&s.w<.45*s.h)st.push(s)}
        for(const a of st)for(const b of st){const gap=b.x-a.x-a.w;if(b.x<=a.x||Math.abs(a.y-b.y)>.1*hh||Math.abs(a.h-b.h)>.12*hh||gap<.1*hh||gap>.6*hh||b.x+b.w-a.x<.6*hh||b.x+b.w-a.x>1.15*hh)continue;
          const y0=Math.round(a.y+.47*a.h),n=Math.max(1,Math.round(.07*hh));for(let y=y0;y<y0+n;y++)for(let x=Math.round(a.x+a.w*.5);x<=b.x+b.w*.5;x++)strong[y*W+x]=weak[y*W+x]=1;
          for(const s of [a,b])for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(weak[y*W+x])strong[y*W+x]=1}
        // (the number raised beside an R, its thin parts lost in the same way)
        for(const {s:r} of hits.filter(h=>h.q[0]==='R'))for(let k=1;k<=G.n;k++){const s=G.stats[k];if(s.h<.45*hh||s.h>.85*hh||s.w>.7*hh||s.x<r.x+.8*r.w||s.x>r.x+r.w+.35*hh||s.y+s.h/2>r.y+.5*r.h||s.y+s.h<r.y)continue;
          const m=cut(G,k);if(readSerif(m,s.w,s.h)[1]>=.55)for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x])strong[(s.y+y)*W+s.x+x]=weak[(s.y+y)*W+s.x+x]=1}
        // (two letters touching in the fainter ink, the H and the O of HO: cut at the column with the least ink, both parts letters)
        for(let k=1;k<=F.n;k++){const s=F.stats[k];if(s.h<.8*hh||s.h>1.25*hh||s.w<1.5*hh||s.w>2.7*hh)continue;const m=cut(F,k),col=x=>{let n=0;for(let y=0;y<s.h;y++)n+=m[y*s.w+x];return n};
          let at=-1,low=1e9;for(let x=Math.round(.38*s.w);x<.62*s.w;x++){const n=col(x);if(n<low){low=n;at=x}}if(at<0||low>.35*s.h)continue;
          const part=(a,b)=>{const p=new Uint8Array((b-a)*s.h);for(let y=0;y<s.h;y++)for(let x=a;x<b;x++)p[y*(b-a)+x-a]=m[y*s.w+x];return readSerifLetter(p,b-a,s.h)},p=part(0,at),q=part(at+1,s.w);
          if(![p,q].every(r=>/^[ONHB]$/.test(r[0]||'')&&r[1]>=.55))continue;
          for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x])strong[(s.y+y)*W+s.x+x]=weak[(s.y+y)*W+s.x+x]=x===at?0:1}
        S=components(strong,W,H);cand=[];for(let i=1;i<=S.n;i++){const s=S.stats[i];if(s.h<lim*big&&s.w<lim*big&&s.area>6*u)cand.push(i)}}}}
  const chars=[],letter={},stroke=new Set();
  for(const i of cand){
    const s=S.stats[i];if(!(s.h>=.6*cap&&s.h<=1.35*cap&&s.w<=1.4*cap))continue;
    const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
    const st=straightness(m,s.w,s.h);
    if(st.line&&Math.abs(st.vx)>.3)continue;
    let [ch,score]=readLetter(m,s.w,s.h);
    if(serif){const [c,v]=readSerifLetter(m,s.w,s.h);if(v>=.55&&v>=score-.02){ch=c;score=v}}
    // (an X in heavy print lies on much of a Z: no bar along its top and its bottom)
    if(ch==='Z'){const bar=(a,b)=>{let n=0;for(let y=Math.floor(a*s.h);y<b*s.h;y++)for(let x=Math.round(.44*s.w);x<.56*s.w;x++)n+=m[y*s.w+x];return n};if(!bar(0,.1)&&!bar(.9,1))ch='X'}
    // a blurred X (a group drawn as X, in a small drawing enlarged): its thin ends are left out of the darker image, so the
    // fainter ink about it is seen: two strokes crossing in the middle, corner to corner, and empty in the middle of each side
    if(score<.5&&!st.line&&crossX(weak,W,H,s)){ch='X';score=.5}
    if(score<.5&&!st.line&&serifN(weak,W,H,s)){ch='N';score=.5}
    if(score<.5&&!st.line&&s.h>.85*cap&&s.h<1.2*cap&&forkY(m,s.w,s.h)){ch='Y';score=.5}
    // (an S in heavy print with serifs: open to the right above its middle and to the left below it, its bows full on the other side)
    if(score<.5&&score>=.36&&/^s$/i.test(ch)&&!st.line&&s.h>.85*cap&&s.h<1.25*cap&&s.w>.5*s.h&&s.w<.85*s.h){const row=(a,b)=>{let l=s.w,r=-1;for(let y=Math.round(a*s.h);y<b*s.h;y++)for(let x=0;x<s.w;x++)if(m[y*s.w+x]){l=Math.min(l,x);r=Math.max(r,x)}return [l/s.w,(r+1)/s.w]},[a,b]=row(.32,.38),[c,e]=row(.62,.68);
      if(a<.25&&b<.85&&b>.4&&c>.15&&c<.6&&e>.75){ch='S';score=.5}}
    if(score<.5&&!st.line)continue;
    letter[i]=score>=.5?ch:'l';chars.push(i);if(st.line)stroke.add(i);
  }
  // a letter clearly smaller than the same letter elsewhere (a small H set beside HO) is a separate label
  const typical={};for(const i of chars)(typical[letter[i]]??=[]).push(S.stats[i].h);
  for(const k in typical){const v=typical[k].sort((a,b)=>a-b);typical[k]=v[v.length>>1]}
  // c, o, s, v, w, x and z look alike in both cases, so their height says nothing about the label they belong to
  const small=i=>!/[cosvwxz]/i.test(letter[i])&&S.stats[i].h<.83*typical[letter[i]];
  const parent=new Map(chars.map(i=>[i,i])),find=i=>{while(parent.get(i)!==i)i=parent.get(i);return i};
  for(let a=0;a<chars.length;a++)for(let b=a+1;b<chars.length;b++){
    const A=S.stats[chars[a]],B=S.stats[chars[b]],gap=Math.max(B.x-(A.x+A.w),A.x-(B.x+B.w));
    const [l,r]=A.x<B.x?[A,B]:[B,A],low=l.h<.85*cap&&r.h>.9*cap&&l.y+l.h/2>r.y+r.h/2;
    // (the index of a group and the capital after it, Me3Sn: a little further apart in height)
    if(gap<.3*cap&&Math.abs(A.y+A.h/2-B.y-B.h/2)<(low?.52:.45)*cap&&small(chars[a])===small(chars[b]))parent.set(find(chars[a]),find(chars[b]));
  }
  const groups=new Map();for(const i of chars){const r=find(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i)}
  // a short upright stroke read as I or l, alone, that ends at a label beyond it in line (the end of a bond to Me cut by
  // the white gap of a crossing bond) is a piece of that bond, not a letter. So is a straight stroke of letter height
  // with a label beyond each end (the bond of O above P; two side by side for P=O), or beside a parallel line along all its length (the second line of a double bond).
  const isChar=new Set(chars);
  const stub=comp=>comp.length===1?stub1(comp[0],true):comp.length<4&&comp.every(k=>stub1(k,false)),stub1=(k,alone)=>{if(!(/^[Iilt]$/.test(letter[k])||stroke.has(k)))return false;const s=S.stats[k];if(s.w>(/^[ti]$/.test(letter[k])?.8:.35)*cap)return false;const thin=/^[ti]$/.test(letter[k])||s.w<=.25*cap;
    const cx=s.x+s.w/2,ends=[0,0];
    for(const j of chars){if(find(j)===find(k))continue;const o=S.stats[j];if(!(cx>o.x-.1*cap&&cx<o.x+o.w+.1*cap))continue;
      const up=s.y-(o.y+o.h),down=o.y-(s.y+s.h);if(up>=0&&up<.4*cap)ends[0]=1;if(down>=0&&down<.4*cap)ends[1]=1}
    if(alone&&thin&&ends[0]+ends[1]&&s.h<=.8*cap&&/^[Il]$/.test(letter[k]))return true;
    // (or clearly longer than the letters: the methyl line right above an O)
    if(alone&&thin&&ends[0]+ends[1]&&s.h>1.15*cap&&s.h<=1.6*cap&&s.w<=.22*cap&&/^[Il]$/.test(letter[k]))return true;
    // (a longer one between a label above and a label below it: the bond joining them, F above Si)
    if(alone&&ends[0]&&ends[1]&&s.h<=1.6*cap&&/^[Il]$/.test(letter[k]))return true;
    // (a short filled wedge to a label above or below it, read as t or i: narrow at one end, wide at the other; an i
    // only when it widens row by row, as the stem of a letter does not)
    if(alone&&ends[0]+ends[1]&&/^[ti]$/.test(letter[k])&&s.h<=(letter[k]==='i'?1.45:1.3)*cap){const rw=[];for(let y=s.y;y<s.y+s.h;y++){let c=0;for(let x=s.x;x<s.x+s.w;x++)if(S.lab[y*W+x]===k)c++;rw.push(c)}
      const q=Math.max(1,Math.floor(rw.length/4)),avg=a=>a.reduce((x,y)=>x+y,0)/a.length,top=avg(rw.slice(0,q)),bot=avg(rw.slice(-q));
      // (no cross bar: no row much wider than the rows below it, as the bar of a t is)
      const wide=Math.max(top,bot),narrow=Math.min(top,bot),rising=top<bot?rw:rw.slice().reverse();let bar=false;
      for(let i=0;i<.6*rising.length;i++)if(rising[i]>1.3*Math.max(...rising.slice(i+1,i+1+q)))bar=true;
      const steady=rising.slice(1).filter((x,i)=>x>=rising[i]-1).length>=.85*(rising.length-1);
      if(!bar&&wide>=2*Math.max(1,narrow)&&(letter[k]==='t'||steady&&wide>=2.5*Math.max(1,narrow)))return true}
    if(!stroke.has(k)||!thin)return false;
    if(ends[0]&&ends[1])return true;
    // (the line lies past a white gap, at the same distance all the way)
    const mid=y=>{let a=0,n=0;for(let x=s.x;x<s.x+s.w;x++)if(S.lab[y*W+x]===k){a+=x;n++}return n?a/n:cx},lim=Math.round(.6*cap+s.w/2);
    const at=(x,y)=>x>=0&&x<W&&weak[y*W+x]===1;
    for(const side of [-1,1]){const ds=[];
      for(let y=s.y;y<s.y+s.h;y++){const xc=Math.round(mid(y));let d=0;while(d<=lim&&at(xc+side*d,y))d++;while(d<=lim&&!at(xc+side*d,y))d++;
        if(d<=lim&&!isChar.has(S.lab[y*W+xc+side*d]))ds.push(d)}
      ds.sort((a,b)=>a-b);if(ds.length>=.9*s.h&&ds[Math.floor(.9*(ds.length-1))]-ds[Math.floor(.1*(ds.length-1))]<.15*cap)return true}
    return false};
  const labels=[];
  for(const comp of groups.values()){
    if(stub(comp))continue;
    comp.sort((a,b)=>S.stats[a].x-S.stats[b].x);
    const text=labelCase(comp.map(i=>letter[i]).join(''));
    if(!/[^l]/.test(text))continue;
    labels.push({chars:comp,boxes:comp.map(i=>S.stats[i]),text});
  }
  // An alkyl group written as its formula (C6H13, C8H17): C, its count set low, H and its count, read as one label. The
  // counts must fit CnH2n+1; a digit read two ways (6 or 5) takes the one that fits. (the 1 of 13 is a plain upright mark)
  {const inL=new Map();labels.forEach(L=>L.chars.forEach(c=>inL.set(c,L)));
    const maskOf=i=>{const s=S.stats[i],m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;return m};
    // the digits a mark can be, best first (score at least .45)
    const digits=i=>{const s=S.stats[i];if(s.w<.35*s.h)return ['1'];const q=letterVector(maskOf(i),s.w,s.h);if(!q)return [];readDigit(new Uint8Array(1),1,1);
      // (a narrow mark can be a 1 with its flag, as in bold type)
      return (s.w<.5*s.h?['1']:[]).concat(traceNumbers.map(t=>{let a=0,b=0;for(let k=0;k<q.v.length;k++){a+=Math.min(q.v[k],t.v[k]);b+=Math.max(q.v[k],t.v[k])}return [t.ch,a/(b+1e-6)]})
        .filter(([,v])=>v>=.45).sort((x,y)=>y[1]-x[1]).map(([c])=>c)).filter((c,k,a)=>a.indexOf(c)===k)};
    // marks set low after box b, left to right, until a letter of full height
    const lowAfter=(b,used)=>{const out=[];let x=b.x+b.w;
      for(;;){let best=null;for(const i of cand){if(used.has(i))continue;const s=S.stats[i];
          if(s.x<x-.15*cap||s.x>x+.4*cap||s.h>.85*cap||s.h<.3*cap||s.y+s.h<b.y+.6*b.h||s.y+s.h>b.y+b.h+.6*cap)continue;if(!best||s.x<S.stats[best].x)best=i}
        if(!best)return out;out.push(best);used.add(best);x=S.stats[best].x+S.stats[best].w}};
    for(const L of [...labels]){const head=/^(O|S|N|NH)?C/i.exec(L.text);if(!head||L.chars.length!==L.text.length||!labels.includes(L))continue;const at=head[0].length-1,c=L.boxes[at],used=new Set(L.chars.slice(0,at+1));
      if(L.chars.length>at+1&&L.boxes[at+1].h>.85*c.h)continue;
      const nC=lowAfter(c,used);if(!nC.length||nC.length>2)continue;const last=S.stats[nC[nC.length-1]];
      let h=null;for(const i of cand){if(used.has(i)||!inL.has(i))continue;const s=S.stats[i],gx=s.x-(last.x+last.w);if(gx<-.1*cap||gx>.4*cap||Math.abs(s.y+s.h-(c.y+c.h))>.2*cap)continue;
        if(inL.get(i).text[inL.get(i).chars.indexOf(i)]==='H'||letter[i]==='H'){h=i;break}}
      if(h===null)continue;used.add(h);const nH=lowAfter(S.stats[h],used);if(!nH.length||nH.length>2)continue;
      const opts=ks=>ks.reduce((acc,k)=>acc.flatMap(p=>digits(k).map(d=>p+d)),['']);
      let fit=null;for(const a of opts(nC))for(const b of opts(nH))if(!fit&&+a>0&&+b===2*+a+1)fit=[a,b];if(!fit)continue;
      const chars=[...L.chars.slice(0,at+1),...nC,h,...nH],own=new Set(chars);
      for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.some(x=>own.has(x)))labels.splice(k,1);
      labels.push({chars,boxes:chars.map(i=>S.stats[i]),text:head[0].slice(0,-1).toUpperCase()+'C'+fit[0]+'H'+fit[1]})}
    // a chain written with a bracket, (CH2)6CH3 or CH3(CH2)6: the brackets are tall and narrow and bend to the right side,
    // the counts stand low
    const best=(i,want)=>digits(i)[0]===want||digits(i).slice(0,2).includes(want),bend=(i,sg)=>{const s=S.stats[i];if(s.h<1.02*cap||s.h>1.7*cap||s.w>.45*cap||s.h<2.5*s.w)return false;
      const x=(a,b)=>{let n=0,q=0;for(let y=Math.round(s.y+a*s.h);y<s.y+b*s.h;y++)for(let z=s.x;z<s.x+s.w;z++)if(S.lab[y*W+z]===i){n++;q+=z}return n?q/n:0};return sg*(x(.4,.6)-(x(0,.15)+x(.85,1))/2)>.04*cap};
    const next=(b,used,ok)=>{let r=null;for(const i of cand){if(used.has(i)||!ok(i))continue;const s=S.stats[i];if(s.x<b.x+b.w-.12*cap||s.x>b.x+b.w+.4*cap||s.y+s.h/2<b.y-.1*cap||s.y+s.h/2>b.y+b.h+.1*cap)continue;if(r===null||s.x<S.stats[r].x)r=i}return r};
    const is=x=>i=>letter[i]===x||x==='C'&&letter[i]==='c'||x==='O'&&letter[i]==='o',carbon=(b,used,n)=>{const c=next(b,used,is('C'));if(c===null)return null;const h=next(S.stats[c],used,is('H'));if(h===null)return null;const d=lowAfter(S.stats[h],used);return d.length===1&&best(d[0],n)?[c,h,d[0]]:null};
    // (the same turned round, H3C(H2C)6)
    const turned=(b,used,n)=>{const h=next(b,used,is('H'));if(h===null)return null;const d=lowAfter(S.stats[h],new Set([...used,h]));if(!d.length||!best(d[0],n))return null;const c=next({...S.stats[d[0]],y:S.stats[h].y,h:S.stats[h].h},new Set([...used,h,d[0]]),is('C'));return c===null?null:[h,d[0],c]};
    for(const o of cand){if(!bend(o,-1))continue;const used=new Set([o]),m=turned(S.stats[o],used,'2');if(!m)continue;m.forEach(i=>used.add(i));
      const e=next(S.stats[m[2]],used,i=>bend(i,1));if(e===null)continue;used.add(e);const n=lowAfter({...S.stats[e],y:S.stats[m[0]].y,h:S.stats[m[0]].h},used);if(!n.length||n.length>2)continue;const num=n.map(i=>digits(i)[0]).join('');if(!/^[1-9]\d?$/.test(num)||+num<2||+num>24)continue;
      let hit=null;for(const h of cand){if(used.has(h)||!is('H')(h))continue;const q=turned({...S.stats[h],w:-.05*cap},used,'3');if(q&&q[0]===h){const g=S.stats[o].x-S.stats[q[2]].x-S.stats[q[2]].w;if(g>-.15*cap&&g<.4*cap)hit=q}}
      const text='H3C(H2C)'+num;if(!hit||!EXPANSIONS[REVERSED[text]||text])continue;const chars=[...hit,o,...m,e,...n],own=new Set(chars);
      for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.some(x=>own.has(x)))labels.splice(k,1);
      labels.push({chars,boxes:chars.map(i=>S.stats[i]),text,chain:true})}
    for(const o of cand){if(!bend(o,-1))continue;const used=new Set([o]),m=carbon(S.stats[o],used,'2');if(!m)continue;m.forEach(i=>used.add(i));
      const e=next(S.stats[m[1]],used,i=>bend(i,1)&&S.stats[i].x>=S.stats[m[2]].x+S.stats[m[2]].w-.1*cap)??next({...S.stats[m[2]],y:S.stats[m[1]].y,h:S.stats[m[1]].h},used,i=>bend(i,1));if(e===null)continue;used.add(e);
      const n=lowAfter({...S.stats[e],y:S.stats[m[1]].y,h:S.stats[m[1]].h},used);if(!n.length||n.length>2)continue;const num=n.map(i=>digits(i)[0]).join('');if(!/^[1-9]\d?$/.test(num)||+num<2||+num>24)continue;
      const last=S.stats[n[n.length-1]],line={...last,y:S.stats[m[1]].y,h:S.stats[m[1]].h},tail=carbon(line,used,'3'),oh=tail?null:next(line,used,is('O'));let chars,text;
      if(tail){chars=[o,...m,e,...n,...tail];text='(CH2)'+num+'CH3'}
      else if(oh!==null&&next(S.stats[oh],used,is('H'))!==null){chars=[o,...m,e,...n,oh,next(S.stats[oh],used,is('H'))];text='(CH2)'+num+'OH'}
      else{let hit=null;for(const c of cand){if(used.has(c)||!is('C')(c))continue;const u=new Set(used),q=carbon({...S.stats[c],w:-.05*cap},u,'3');if(q&&q[0]===c){const g=S.stats[o].x-S.stats[q[2]].x-S.stats[q[2]].w;if(g>-.15*cap&&g<.4*cap)hit=q}}
        if(!hit)continue;chars=[...hit,o,...m,e,...n];text='CH3(CH2)'+num}
      const own=new Set(chars);if(!EXPANSIONS[REVERSED[text]||text])continue;
      for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.some(x=>own.has(x)))labels.splice(k,1);
      if(chars.length===text.length)labels.push({chars,boxes:chars.map(i=>S.stats[i]),text,chain:true})}
    // a group with a bracket and a count, B(OH)2 or (HO)2B, N(CH3)2, C(CH3)3: known as a whole
    for(const o of cand){if(!bend(o,-1)||labels.some(L=>L.chain&&L.chars.includes(o)))continue;const so=S.stats[o],used=new Set([o]);
      // the text line of the bracket: a letter of full height beside it
      const near=(b,left)=>{let r=null;for(const i of cand){if(used.has(i)||!letter[i])continue;const s=S.stats[i],g=left?b.x-s.x-s.w:s.x-b.x-b.w;if(g<-.12*cap||g>.4*cap||s.h<.55*cap||s.h>1.2*cap||s.y+s.h>so.y+so.h+.05*cap||s.y<so.y-.1*cap||s.y+s.h<so.y+.6*so.h)continue;if(r===null||(left?s.x>S.stats[r].x:s.x<S.stats[r].x))r=i}return r};
      const inner=[];let b=so,foot=null,e=null;
      for(let k=0;k<6;k++){const close=cand.find(i=>!used.has(i)&&S.stats[i].x-b.x-b.w>-.15*cap&&S.stats[i].x-b.x-b.w<.4*cap&&Math.abs(S.stats[i].y-so.y)<.25*cap&&bend(i,1));if(close!==undefined&&inner.length){e=close;break}
        const low=foot===null?[]:lowAfter({...b,y:foot-cap,h:cap},new Set(used)).slice(0,1).filter(i=>digits(i)[0]==='3'||digits(i).slice(0,2).includes('3'));
        if(low.length){inner.push([low[0],'3']);used.add(low[0]);b={...S.stats[low[0]]};continue}
        const i=near(b,false);if(i===null)break;inner.push([i,letter[i]]);used.add(i);b=S.stats[i];if(foot===null)foot=b.y+b.h}
      if(e===null||foot===null)continue;used.add(e);const n=lowAfter({...S.stats[e],y:foot-cap,h:cap},used).slice(0,1);if(!n.length)continue;const num=digits(n[0]).find(c=>c==='2'||c==='3');if(!num||digits(n[0]).indexOf(num)>1)continue;
      const word=l=>labelCase(l.map(q=>q[1]).join('')).replace(/^0/,'O').replace(/S[lI](?![A-Za-z])/,'Si').replace(/^(O?)[lI]Pr$/,'$1iPr'),mid=word(inner);let hit=null;
      // (an oxygen in brackets of its own before it: P(O)(OH)2)
      let own1=null;{const c=cand.find(i=>!used.has(i)&&Math.abs(so.x-S.stats[i].x-S.stats[i].w)<.4*cap&&S.stats[i].x<so.x&&Math.abs(S.stats[i].y-so.y)<.25*cap&&bend(i,1));
        if(c!==undefined){const u=[c],x=(q,ok)=>cand.find(i=>!used.has(i)&&!u.includes(i)&&q.x-S.stats[i].x-S.stats[i].w>-.12*cap&&q.x-S.stats[i].x-S.stats[i].w<.4*cap&&ok(i)),a=x(S.stats[c],i=>/^[oO0]$/.test(letter[i]||'')&&Math.abs(S.stats[i].y+S.stats[i].h-foot)<.15*cap);
          if(a!==undefined){u.push(a);const q=x(S.stats[a],i=>bend(i,-1));if(q!==undefined)own1=[q,a,c]}}}
      // the head behind the count, or before the bracket (with its own low digit: CO2C, CH2N)
      const lowBefore=(q,u)=>cand.find(j=>{if(u.has(j))return false;const s=S.stats[j],g=q.x-s.x-s.w;return g>-.12*cap&&g<.35*cap&&s.h>.35*cap&&s.h<.85*cap&&s.y+s.h>foot+.08*cap&&s.y+s.h<foot+.6*cap&&digits(j).slice(0,2).includes('2')});
      for(const left of [false,true]){const row=[],u=new Set(used),mids=left&&own1?own1:[];mids.forEach(i=>u.add(i));let q=left?mids.length?S.stats[mids[0]]:so:S.stats[n[0]];
        for(let k=0;k<5&&!hit;k++){let i=null,ch=null;const w=(()=>{let r=null;for(const j of cand){if(u.has(j)||!letter[j])continue;const s=S.stats[j],g=left?q.x-s.x-s.w:s.x-q.x-q.w;if(g<-.12*cap||g>.4*cap||Math.abs(s.y+s.h-foot)>.12*cap||s.h<.55*cap||s.h>1.2*cap)continue;if(r===null||(left?s.x>S.stats[r].x:s.x<S.stats[r].x))r=j}return r})();
          // (a low digit inside the head: CO2C)
          if(w===null){const d=left&&row.length?lowBefore(q,u):undefined;if(d===undefined)break;u.add(d);row.unshift([d,'2']);q=S.stats[d];continue}
          i=w;ch=letter[w];u.add(i);left?row.unshift([i,ch]):row.push([i,ch]);q=S.stats[i];
          const h=word(row),text=left?h+(mids.length?'(O)':'')+'('+mid+')'+num:'('+mid+')'+num+h,more=(()=>{for(const j of cand){if(u.has(j)||!letter[j])continue;const s=S.stats[j],g=left?q.x-s.x-s.w:s.x-q.x-q.w;if(g>-.12*cap&&g<.3*cap&&Math.abs(s.y+s.h-foot)<.12*cap&&s.h>.55*cap)return true}return left&&lowBefore(q,u)!==undefined})();
          // (a letter that is a G is no C)
          if(!more&&EXPANSIONS[REVERSED[text]||text]&&!row.some(([i,c])=>/^[cC]$/.test(c)&&(([g,x])=>g>=.7&&g-x>=.05)(scoreCG({weak,W},S.stats[i]))))hit={text,chars:left?[...row.map(r=>r[0]),...mids,o,...inner.map(r=>r[0]),e,n[0]]:[o,...inner.map(r=>r[0]),e,n[0],...row.map(r=>r[0])]}}
        if(hit)break}
      if(!hit||hit.chars.length!==hit.text.length)continue;const own=new Set(hit.chars);
      for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.some(x=>own.has(x)))labels.splice(k,1);
      labels.push({chars:hit.chars,boxes:hit.chars.map(i=>S.stats[i]),text:hit.text,chain:true})}}
  // (a slanted stroke right behind an O or N is a piece of a bond passing it, no l or I)
  for(const l of labels){if(l.chain||!/^H?[ON]H?[lI]$/.test(l.text||'')||l.chars.length!==l.text.length)continue;const i=l.chars[l.chars.length-1],q=S.stats[i],mean=(y0,y1)=>{let n=0,m=0;for(let y=y0;y<y1;y++)for(let x=q.x;x<q.x+q.w;x++)if(S.lab[y*W+x]===i){n++;m+=x}return n?m/n:0},h=Math.max(1,Math.round(q.h/3));
    if(Math.abs(mean(q.y,q.y+h)-mean(q.y+q.h-h,q.y+q.h))<.12*(q.h-h))continue;l.chars=l.chars.slice(0,-1);l.boxes=l.boxes.slice(0,-1);l.text=l.text.slice(0,-1)}
  // An atom number (2, 3, 6 beside a ring atom) is no line of the structure: a mark of digit height that reads as a digit
  // clearly better than as any letter, touching no other ink and not set just after a letter of a label (subscripts and
  // R1 stay as they are), is left out of the strokes like a letter
  const numbers=[];let numbersAlone=null;
  {const inLabel=new Set(labels.flatMap(L=>L.chars)),gap=(s,b)=>Math.max(b.x-(s.x+s.w),s.x-(b.x+b.w),b.y-(s.y+s.h),s.y-(b.y+b.h));
    const digitLike=[],maybe=[],likely=[];
    // (touching no other ink: at most two pixels beside the mark, outside the given boxes and the labels)
    const alone=(s,own)=>{const g=Math.max(3,Math.round(.08*cap)),skip=[...own,...labels.flatMap(L=>L.boxes)].map(b=>({x:b.x-2,y:b.y-2,w:b.w+4,h:b.h+4}));let other=0;
      for(let y=Math.max(0,s.y-g);y<Math.min(H,s.y+s.h+g);y++)for(let x=Math.max(0,s.x-g);x<Math.min(W,s.x+s.w+g);x++)
        if(weak[y*W+x]&&!skip.some(b=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h))other++;
      return other<=2};
    numbersAlone=alone;
    // (a digit read as a letter alone, 5 as S or 6 as b, is a label of one letter)
    const single=new Set(labels.filter(L=>L.chars.length===1).map(L=>L.chars[0]));
    for(const i of cand){if(inLabel.has(i)&&!single.has(i))continue;const s=S.stats[i];
      if(s.h<.5*cap||s.h>1.15*cap||s.w>.9*cap||s.w<.35*s.h)continue;
      const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=S.lab[(s.y+y)*W+s.x+x]===i?1:0;
      if(straightness(m,s.w,s.h).line)continue;
      const [,dsc]=readDigit(m,s.w,s.h),[,lsc]=readLetter(m,s.w,s.h);
      if(dsc>=.65&&dsc>=lsc+.12||dsc>=.6&&dsc>=lsc+.2)digitLike.push(i);else{if(dsc>=.55&&dsc>=lsc+.12)maybe.push(i);if(dsc>=.52&&dsc>=lsc-.02)likely.push(i)}}
    const withLetter=(i,s)=>{const js=[];for(let j=1;j<=S.n;j++){const q=S.stats[j];if(j===i||q.area<2*u||q.x<s.x+s.w-1||q.x+q.w>s.x+s.w+1.15*s.h||q.y<s.y-.15*s.h||q.y+q.h>s.y+1.12*s.h)continue;
        if(inLabel.has(j)&&!single.has(j))return;js.push(j)}
      if(!js.length||js.length>3)return;const b=js.map(j=>S.stats[j]).reduce((a,q)=>{const x=Math.min(a.x,q.x),y=Math.min(a.y,q.y);return {x,y,w:Math.max(a.x+a.w,q.x+q.w)-x,h:Math.max(a.y+a.h,q.y+q.h)-y}});
      if(b.x-s.x-s.w<.35*s.h&&Math.abs(b.y+b.h-s.y-s.h)<=.1*s.h&&(b.h>.55*s.h&&b.h<.88*s.h||b.h>.95*s.h)&&b.w>.45*b.h&&b.w<1.1*b.h&&alone(s,[s,b])&&alone(b,[s,b]))numbers.push(i,...js)};
    // (the letter set a little apart from its digit)
    const followed=(i,s)=>{const n=numbers.length;withLetter(i,s);const more=numbers.splice(n);for(const j of more)if(j!==i&&!digitLike.includes(j))numbers.push(j)};
    const index=(i,s)=>labels.some(L=>!L.chars.includes(i)&&!/^[a-z]$/.test(L.text)&&L.boxes.some(b=>s.x-(b.x+b.w)>-.15*cap&&s.x-(b.x+b.w)<.5*cap&&s.y<b.y+b.h+.3*cap&&s.y+s.h>b.y-.3*cap));
    for(const i of digitLike){const s=S.stats[i];
      // (a digit just after a letter of a label is its subscript, superscript or index: NH2, CO2Me, R1)
      if(index(i,s))continue;
      if(alone(s,[s,...digitLike.filter(j=>j!==i).map(j=>S.stats[j])])){numbers.push(i);followed(i,s)}
      // (an atom number with a letter, 3a or 7b: a smaller mark on the same foot line just after the digit)
      else withLetter(i,s)}
    for(const i of maybe)if(!index(i,S.stats[i]))withLetter(i,S.stats[i]);
    // (12, 13 and 14 in print so small that the 1 is only a short stroke: a narrow upright mark and a second one of its height right
    // after it, two such pairs at least with a second mark that is clearly a digit; a second mark in pieces goes with them)
    {const pairs=[];for(const i of cand){const s=S.stats[i];if(inLabel.has(i)&&!single.has(i)||s.h<.8*cap||s.h>1.2*cap||s.w<.25*s.h||s.w>.55*s.h)continue;
        const js=cand.filter(j=>{const q=S.stats[j],mid=q.y+q.h/2;return j!==i&&(!inLabel.has(j)||single.has(j))&&q.x>=s.x+.6*s.w&&q.x+q.w<s.x+s.w+1.4*s.h&&mid>s.y&&mid<s.y+s.h&&q.y>s.y-.2*s.h&&q.y+q.h<s.y+1.2*s.h});if(!js.length)continue;
        const b=js.map(j=>S.stats[j]).reduce((a,q)=>{const x=Math.min(a.x,q.x),y=Math.min(a.y,q.y);return {x,y,w:Math.max(a.x+a.w,q.x+q.w)-x,h:Math.max(a.y+a.h,q.y+q.h)-y}});
        if(b.x-s.x-s.w>.6*s.h||b.h<.85*s.h||b.h>1.3*s.h||b.w<.4*b.h||b.w>.85*b.h)continue;
        const own=new Set(js),m=new Uint8Array(b.w*b.h);for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)m[y*b.w+x]=own.has(S.lab[(b.y+y)*W+b.x+x])?1:0;const [,d]=readDigit(m,b.w,b.h),[,l]=readLetter(m,b.w,b.h);
        const wide=[s,b].map(q=>{const p=Math.max(1,Math.round(.07*cap));return {x:q.x-p,y:q.y-p,w:q.w+2*p,h:q.h+2*p}});if(!alone(s,wide)||!alone(b,wide))continue;pairs.push({all:[i,...js],sure:d>=.55&&d>l+.12})}
      if(pairs.filter(p=>p.sure).length>=2)for(const p of pairs)for(const i of p.all)if(!numbers.includes(i))numbers.push(i)}
    // (one clear number, smaller than the letters: a mark of the same height set as clear of the drawing, more or less like a digit,
    // is the number of another atom, 5 beside 4)
    {const sure=numbers.map(i=>S.stats[i]).filter(s=>s.h<.92*cap);if(sure.length)for(const i of [...digitLike,...likely]){const s=S.stats[i];if(numbers.includes(i)||index(i,s)||!sure.some(o=>Math.abs(o.h-s.h)<=Math.max(1,.06*o.h)))continue;if(alone(s,[s])||digitLike.includes(i))numbers.push(i)}
      // (or in pieces in the dark ink and whole in the faint)
      if(sure.length){const C=components(weak,W,H);for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.w<.35*s.h||s.w>.9*s.h||!sure.some(o=>Math.abs(o.h-s.h)<=Math.max(1,.06*o.h))||numbers.some(k=>S.stats[k].x>=s.x-2&&S.stats[k].x<s.x+s.w&&S.stats[k].y>=s.y-2&&S.stats[k].y<s.y+s.h))continue;
        const own=cand.filter(k=>!inLabel.has(k)&&S.stats[k].x>=s.x-2&&S.stats[k].y>=s.y-2&&S.stats[k].x+S.stats[k].w<=s.x+s.w+2&&S.stats[k].y+S.stats[k].h<=s.y+s.h+2);if(own.length<2||own.length>3||index(-1,s))continue;
        const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;const [,dsc]=readDigit(m,s.w,s.h),[,lsc]=readLetter(m,s.w,s.h);
        if(dsc>=.65&&dsc>=lsc+.12)numbers.push(...own)}}}
    // a 1 beside an atom number (15, 11) is a plain upright mark of the same height, alone like the digit
    for(let k=0;k<numbers.length;k++){const d=S.stats[numbers[k]];
      for(const j of cand){if(numbers.includes(j)||inLabel.has(j)&&!single.has(j))continue;const s=S.stats[j];
        if(Math.abs(s.h-d.h)>.2*d.h||Math.abs(s.y-d.y)>.2*cap||s.w>.4*s.h)continue;
        const gx=Math.max(d.x-(s.x+s.w),s.x-(d.x+d.w));if(gx<0||gx>.35*cap)continue;
        if(alone(s,[s,...numbers.map(n=>S.stats[n])]))numbers.push(j)}}}
  // Atom numbers in print with serifs: four or more different digits of one height, lower than the letters, each an ink of its own
  if(numbers.length<3){const C=components(weak,W,H),all=[],thin=[];
    for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.h<.5*cap||s.h>.95*cap||s.w<.2*s.h||s.w>.9*s.h)continue;
      const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;
      const [ch,sc]=readSerif(m,s.w,s.h),[,plain]=readDigit(m,s.w,s.h),[,letter]=readLetter(m,s.w,s.h);
      // (a 1: upright and narrow, though wider than a line)
      if(s.w<.42*s.h){if(s.w>.24*s.h)all.push({ch:'1',i,s});else thin.push({ch:'1',i,s})}else if(sc>=.55&&sc>letter||sc>=.46&&sc>letter+.08)all.push({i,ch,sc,s,plain})}
    const sure=all.filter(d=>d.ch!=='1'&&d.ch!=='0'),hs=sure.map(d=>d.s.h).sort((a,b)=>a-b),h0=hs[hs.length>>1],level=d=>Math.abs(d.s.h-h0)<=Math.max(2,.07*h0),same=sure.filter(level),mean=k=>same.reduce((a,d)=>a+d[k],0)/same.length;
    if(new Set(same.map(d=>d.ch)).size>=4&&same.length>=5&&mean('sc')>.56&&mean('sc')>mean('plain')){
      // (and a 1 whose serifs are lost)
      all.push(...thin.filter(d=>!labels.some(L=>L.chars.length>1&&L.boxes.some(b=>d.s.x>=b.x-2&&d.s.y>=b.y-2&&d.s.x+d.s.w<=b.x+b.w+2&&d.s.y+d.s.h<=b.y+b.h+2))));
      const digits=all.filter(level),inside=(b,q)=>b.x>=q.x-2&&b.y>=q.y-2&&b.x+b.w<=q.x+q.w+2&&b.y+b.h<=q.y+q.h+2;
      const own=L=>L.boxes.every(b=>digits.some(d=>inside(b,d.s))),free=digits.filter(d=>!labels.some(L=>!own(L)&&L.boxes.some(b=>inside(b,d.s))));
      const set=new Set(free.map(d=>d.i));for(let k=labels.length-1;k>=0;k--)if(own(labels[k]))labels.splice(k,1);
      for(let k=0;k<W*H;k++)if(set.has(C.lab[k]))weak[k]=strong[k]=0}}
  let crowd=null;
  // Atom numbers all over a drawing, lower than the letters and mostly close to its lines: five or more clear digits of one height
  // in the faint ink, three different ones or more, none of them the index of a label
  {const C=components(weak,W,H),sure=[],marks=[],beside=s=>labels.some(L=>!/^[a-z]$/.test(L.text)&&L.boxes.some(b=>b.h>1.15*s.h&&s.x-(b.x+b.w)>-.15*cap&&s.x-(b.x+b.w)<.4*cap&&s.y<b.y+b.h+.3*cap&&s.y+s.h>b.y-.3*cap));
    for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.h<.45*cap||s.h>.85*cap||s.w>.9*s.h||s.w<.12*s.h)continue;
      const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;
      const [ch,dsc]=readDigit(m,s.w,s.h),[,lsc]=readLetter(m,s.w,s.h),d={i,s,ch,dsc,lsc};if(s.w>=.35*s.h&&beside(s))continue;marks.push(d);if(s.w>.4*s.h&&dsc>=.65&&dsc>=lsc+.12)sure.push(d)}
    const hs=sure.map(d=>d.s.h).sort((a,b)=>a-b),h0=hs[hs.length>>1],level=d=>Math.abs(d.s.h-h0)<=Math.max(1.5,.08*h0),same=sure.filter(level);
    if(same.length>=5&&new Set(same.map(d=>d.ch)).size>=3){
      const got=marks.filter(d=>level(d)&&d.s.w>.4*d.s.h&&(d.dsc>=.58&&d.dsc>=d.lsc+.04)),near=(d,o)=>Math.abs(d.s.y-o.s.y)<.15*h0&&Math.max(o.s.x-d.s.x-d.s.w,d.s.x-o.s.x-o.s.w)<.35*h0;
      // (a 1 beside another digit; a 1 alone stays as it was)
      got.push(...marks.filter(d=>!got.includes(d)&&Math.abs(d.s.h-h0)<.16*h0&&d.s.w<.55*d.s.h&&got.some(o=>near(d,o))));
      // (nor one read as the letter I, lower than the letters)
      got.push(...marks.filter(d=>!got.includes(d)&&h0<.8*cap&&Math.abs(d.s.h-h0)<.12*h0&&d.s.w<.4*d.s.h&&labels.some(L=>/^[Il1]$/.test(L.text)&&L.boxes.length===1&&(b=>b.x>=d.s.x-2&&b.y>=d.s.y-2&&b.x+b.w<=d.s.x+d.s.w+2&&b.y+b.h<=d.s.y+d.s.h+2)(L.boxes[0]))));
      // (two digits that run into each other, 33 or 20: each half reads as one)
      for(let i=1;i<=C.n;i++){const s=C.stats[i];if(Math.abs(s.h-h0)>Math.max(1.5,.12*h0)||s.w<.95*s.h||s.w>1.6*s.h||beside(s))continue;let best=0;
        const half=(a,b)=>{let y0=s.h,y1=-1,x0=b,x1=a-1;for(let y=0;y<s.h;y++)for(let x=a;x<b;x++)if(C.lab[(s.y+y)*W+s.x+x]===i){y0=Math.min(y0,y);y1=Math.max(y1,y);x0=Math.min(x0,x);x1=Math.max(x1,x)}
          const w=x1-x0+1,h=y1-y0+1;if(w<.3*h0||h<.8*h0)return 0;const m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)m[y*w+x]=C.lab[(s.y+y0+y)*W+s.x+x0+x]===i?1:0;const d=readDigit(m,w,h)[1],l=readLetter(m,w,h);return d>=l[1]-.06||l[0]==='O'&&d>=.4?Math.max(d,l[0]==='O'?l[1]:0):0};
        for(let c=Math.round(.4*s.w);c<=.6*s.w;c++)best=Math.max(best,Math.min(half(0,c),half(c,s.w)));if(best>=.5)got.push({i,s,ch:'',dsc:best,lsc:0})}
      // (with ten or more, clearly lower than the letters: every other mark of their height, alone and no index of a label)
      if(got.length>=10&&h0<.82*cap)for(let i=1;i<=C.n;i++){const s=C.stats[i];if(got.some(d=>d.i===i)||Math.abs(s.h-h0)>Math.max(1.5,.1*h0)||s.w<.4*s.h||s.w>1.6*s.h||beside(s)||s.area<.25*s.w*s.h)continue;
        const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;if(!straightness(m,s.w,s.h).line)got.push({i,s,ch:'',dsc:.5,lsc:0})}
      if(got.length>=10&&h0<.82*cap)crowd=got.map(d=>d.s);
      const set=new Set(got.map(d=>d.i)),inside=(b,q)=>b.x>=q.x-2&&b.y>=q.y-2&&b.x+b.w<=q.x+q.w+2&&b.y+b.h<=q.y+q.h+2;
      for(const d of got)for(let j=1;j<=C.n;j++){const q=C.stats[j],gx=q.x-d.s.x-d.s.w;if(q.h<.15*h0||q.h>.45*h0||q.w>.4*h0||gx<-.08*h0||gx>.5*h0||q.y<d.s.y-.25*h0||q.y+q.h>d.s.y+.55*h0)continue;set.add(j)}
      for(let k=labels.length-1;k>=0;k--)if(labels[k].boxes.every(b=>got.some(d=>inside(b,d.s))))labels.splice(k,1);
      for(let k=0;k<W*H;k++)if(set.has(C.lab[k]))weak[k]=strong[k]=0}}
  // A lone 1 beside an atom, lower than the letters and clear of every line: an upright stem with its flag to the left of the top only
  {const C=components(weak,W,H);for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.h<.62*cap||s.h>.93*cap||s.w<.24*s.h||s.w>.55*s.h||s.h<8)continue;
      if(labels.some(L=>L.boxes.some(b=>s.x-(b.x+b.w)>-.15*cap&&s.x-(b.x+b.w)<.45*cap&&s.y<b.y+b.h+.3*cap&&s.y+s.h>b.y-.4*cap||b.x-s.x-s.w>-.15*cap&&b.x-s.x-s.w<.3*cap&&s.y<b.y+b.h&&s.y+s.h>b.y)))continue;
      const at=(x,y)=>C.lab[(s.y+y)*W+s.x+x]===i;let x0=s.w,rows=0;for(let y=Math.round(.55*s.h);y<s.h;y++){let a=-1;for(let x=0;x<s.w;x++)if(at(x,y)){a=x;break}if(a>=0){x0=Math.min(x0,a);rows++}}
      if(rows<.42*s.h||x0<.35*s.w||s.w-x0>.3*s.h)continue;let flag=0,low=0;for(let y=0;y<s.h;y++)for(let x=0;x<x0-1;x++)if(at(x,y)){if(y<.42*s.h)flag++;else low++}
      if(flag<.012*s.h*s.h||low>.15*flag||at(0,0))continue;
      let stem=0;for(let y=0;y<s.h;y++)for(let x=x0;x<s.w;x++)if(at(x,y)){stem++;break}if(stem<.93*s.h)continue;if(repeatFoot(weak,W,H,s,cap))continue;
      for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===i)weak[y*W+x]=strong[y*W+x]=0;
      // (the 0 of a 10 whose top or foot runs into a line: a ring of its height right behind the 1, open in the middle)
      let best=null;for(const w of [.52,.58,.64,.7].map(k=>Math.round(k*s.h)))for(let x=s.x+s.w+Math.round(.05*s.h);x<s.x+s.w+.4*s.h;x++){if(x+w+2>=W)break;const on=(u,v)=>weak[(s.y+Math.round(v*(s.h-1)))*W+x+Math.round(u*(w-1))];
        let side=0,mid=0,out=0,n=0;for(let v=.22;v<.8;v+=.04){n++;if([0,.06,.12].some(u=>on(u,v)))side++;if([1,.94,.88].some(u=>on(u,v)))side++;if([.4,.5,.6].some(u=>on(u,v)))mid++;if(on(-.08,v)||on(1.1,v))out++}
        const ends=[.4,.5,.6].every(u=>[0,.05,.1].some(v=>on(u,v))&&[1,.95,.9].some(v=>on(u,v)));if(!ends||side<1.8*n||mid||out>.15*n)continue;if(!best||side>best.side)best={side,x,w}}
      if(best)for(let y=s.y-1;y<=s.y+s.h;y++)for(let x=best.x-1;x<=best.x+best.w;x++)weak[y*W+x]=strong[y*W+x]=0}}
  // The slanted letters m and p written beside an atom of a benzene ring for its position, smaller than the capitals and clear of
  // every line: m as three stems, p as a slanted stem with its bowl
  {const C=components(weak,W,H);for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.h<.5*cap||s.h>.92*cap||s.w<.5*cap||s.w>1.3*cap||s.h<9)continue;
      if(labels.some(L=>(L.boxes.length>1||Math.abs(L.boxes[0].x-s.x)>2)&&L.boxes.some(b=>s.x-(b.x+b.w)<.35*cap&&b.x-s.x-s.w<.35*cap&&s.y<b.y+b.h&&s.y+s.h>b.y)))continue;
      const at=(x,y)=>C.lab[(s.y+y)*W+s.x+x]===i,runs=y=>{let n=0,was=false,a=-1;for(let x=0;x<s.w;x++){const h=at(x,y);if(h&&!was){n++;if(a<0)a=x}was=h}return [n,a]};
      const low=[],top=[];for(let y=0;y<s.h;y++)(y>.5*s.h?low:top).push(runs(y));const foot=low.slice(-Math.max(3,Math.round(.2*s.h))),head=top.slice(0,Math.max(3,Math.round(.25*s.h)));
      const lean=Math.min(...head.map(r=>r[1]))-Math.min(...foot.map(r=>r[1]));
      const m=s.h<.72*cap&&s.w>1.15*s.h&&low.filter(r=>r[0]===3).length>.75*low.length&&foot.every(r=>r[0]===3),p=s.w<s.h&&lean>.1*s.h&&foot.every(r=>r[0]===1)&&top.filter(r=>r[0]===2).length>.25*s.h&&labels.some(L=>L.boxes.length===1&&/^[Pp]$/.test(L.text)&&Math.abs(L.boxes[0].x-s.x)<3&&Math.abs(L.boxes[0].y-s.y)<3);
      if(!m&&!p)continue;for(let k=labels.length-1;k>=0;k--)if(labels[k].boxes.length===1&&Math.abs(labels[k].boxes[0].x-s.x)<3&&Math.abs(labels[k].boxes[0].y-s.y)<3)labels.splice(k,1);
      for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===i)weak[y*W+x]=strong[y*W+x]=0}}
  const primed=[];
  // Primed atom numbers (1′, 2′, 7′): four or more marks of one height, smaller than the letters, each with a small tick at its
  // upper right
  {const inLabel=new Set(labels.filter(L=>L.chars.length>1).flatMap(L=>L.chars)),pairs=[];
    for(let i=1;i<=S.n;i++){const s=S.stats[i];if(inLabel.has(i)||s.h<.45*cap||s.h>.98*cap||s.w<.25*s.h||s.w>(s.h>.85*cap?.75:.85)*s.h)continue;
      for(let j=1;j<=S.n;j++){const q=S.stats[j],gx=q.x-s.x-s.w;if(j===i||q.h<.18*s.h||q.h>.52*s.h||q.w>.35*s.h||q.h<q.w||gx<-.08*s.h||gx>.42*s.h||q.y<s.y-.2*s.h||q.y+q.h>s.y+.6*s.h)continue;pairs.push([i,j,s.h]);break}}
    const hs=pairs.map(p=>p[2]).sort((a,b)=>a-b),h0=hs[hs.length>>1],fit=pairs.filter(p=>Math.abs(p[2]-h0)<=.12*h0);
    if(fit.length>=4&&fit.length>=.8*pairs.length){const add=k=>{if(!numbers.includes(k))numbers.push(k);primed.push(k)};
      for(const [i,j] of fit){add(i);add(j);
        // (the second and third tick beside the first, each as tall and on the same line)
        for(let at=S.stats[j],more=true;more;){more=false;for(let k=1;k<=S.n;k++){const q=S.stats[k],g=q.x-at.x-at.w;if(q===at||primed.includes(k)||Math.abs(q.h-at.h)>.2*at.h||Math.abs(q.y-at.y)>.12*h0||q.w>1.5*at.w||q.w<.6*at.w||g<0||g>.4*h0)continue;add(k);at=q;more=true;break}}}
      // (a digit whose dark ink breaks up, the thin foot of a 2: seen whole in the faint ink, with its ticks)
      {const C=components(weak,W,H),q=C.stats,own=new Set();for(let y=0;y<W*H;y++)if(C.lab[y]&&S.lab[y]&&inLabel.has(S.lab[y]))own.add(C.lab[y]);
        const tick=(s,k)=>{const p=q[k],g=p.x-s.x-s.w;return !own.has(k)&&p.h>.18*h0&&p.h<.62*h0&&p.w<.42*h0&&p.h>p.w&&g>-.12*h0&&g<.42*h0&&p.y>s.y-.25*h0&&p.y+p.h<s.y+.65*h0};
        for(let i=1;i<=C.n;i++){const s=q[i];if(own.has(i)||Math.abs(s.h-h0)>.2*h0||s.w<.2*h0||s.w>.85*h0)continue;let at=s;const row=[];
          for(let more=true;more;){more=false;for(let k=1;k<=C.n;k++)if(k!==i&&!row.includes(k)&&tick(row.length?{x:at.x,w:at.w,y:s.y}:s,k)){row.push(k);at=q[k];more=true;break}}
          if(!row.length||row.length>3)continue;const all=new Set([i,...row]);for(let k=0;k<W*H;k++)if(all.has(C.lab[k])){if(S.lab[k]&&!numbers.includes(S.lab[k]))add(S.lab[k]);weak[k]=strong[k]=0}}}
      // (a digit read as a letter: with its tick, or the 6 read as a small b)
      for(let k=labels.length-1;k>=0;k--){const L=labels[k];if(L.chars.length!==1)continue;if(numbers.includes(L.chars[0]))labels.splice(k,1);else if(/^[bgq]$/.test(L.text)&&Math.abs(L.boxes[0].h-h0)<.12*h0){add(L.chars[0]);labels.splice(k,1)}}}}
  // Notes written beside the atoms are no part of the structure: a stereo descriptor in parentheses, (R) or (S), and, in a
  // drawing with atom numbers, the other digits of the same height, also close to a line
  const notes=new Set(primed),halves=[],spots=[];let whole=0;
  {const open=[],none=[];let sample=null;for(let k=labels.length-1;k>=0;k--){const L0=labels[k];let L=L0;
      // (thin parentheses read as letters: ISl, Si)
      if(L0.chars.length>1&&L0.chars.length<4&&L0.chars.length===L0.text.length&&/^[Iilt1CcJ]?[RS][Iilt1Jj]?$/.test(L0.text)){const j=L0.text.search(/[RS]/);L={...L0,text:L0.text[j],chars:[L0.chars[j]],boxes:[L0.boxes[j]]}}
      if(L.chars.length!==1||!/^[RSrsEZz]$/.test(L.text))continue;const b=L.boxes[0];
      const paren=side=>{for(let i=1;i<=S.n;i++){const q=S.stats[i];if(i===L.chars[0]||q.h<1.02*b.h||q.h>1.7*b.h||q.w>.5*q.h||q.w<.1*q.h||Math.abs(q.y+q.h/2-b.y-b.h/2)>.25*b.h)continue;
          const g=side<0?b.x-(q.x+q.w):q.x-(b.x+b.w);if(g<-.25*cap||g>.4*cap)continue;
          // (bent outward at its middle)
          const col=y=>{let v=0,n=0;for(let x=q.x;x<q.x+q.w;x++)if(S.lab[y*W+x]===i){v+=x;n++}return n?v/n:null},e=Math.max(1,Math.round(.08*q.h)),a=col(q.y+e),m=col(q.y+(q.h>>1)),c=col(q.y+q.h-1-e);
          if(a!==null&&m!==null&&c!==null&&side*(m-(a+c)/2)>.06*q.h)return i}return 0};
      const l=paren(-1),r=paren(1);if(L!==L0){if(!l||!r)continue}else if(!l&&!r){none.push(L);continue}if(!l||!r){open.push([L,l||r,l?1:-1]);continue}whole++;{const p=S.stats[l],q=S.stats[r];spots.push([p.x-1,Math.min(p.y,q.y,b.y)-1,q.x+q.w+1,Math.max(p.y+p.h,q.y+q.h,b.y+b.h)+1])}sample={h:b.h,w:S.stats[l].w,g:b.x-S.stats[l].x-S.stats[l].w};notes.add(l);notes.add(r);notes.add(L.chars[0]);labels.splice(k,1)}
    // (one parenthesis touches a line of the structure: in a drawing with other descriptors, its place is cleared as well)
    if(whole>=2)for(const [L,p,side] of open){const b=L.boxes[0],q=S.stats[p],k=labels.indexOf(L);if(k<0)continue;notes.add(p);notes.add(L.chars[0]);labels.splice(k,1);
      const g=side>0?b.x-(q.x+q.w):q.x-(b.x+b.w);halves.push({x:Math.round(side>0?b.x+b.w+g:b.x-g-q.w),y:b.y,w:q.w,h:b.h})}
    // (or both do)
    if(whole>=2)for(const L of none){const b=L.boxes[0],k=labels.indexOf(L);if(k<0||Math.abs(b.h-sample.h)>.1*sample.h)continue;
      const two=[b.x-sample.g-sample.w,b.x+b.w+sample.g].map(x=>({x:Math.round(x),y:b.y,w:sample.w,h:b.h}));
      const rows=q=>{let n=0;for(let y=Math.max(0,q.y);y<Math.min(H,q.y+q.h);y++)for(let x=Math.max(0,q.x);x<Math.min(W,q.x+q.w);x++)if(weak[y*W+x]){n++;break}return n/q.h};
      if(two.some(q=>rows(q)<.85))continue;notes.add(L.chars[0]);labels.splice(k,1);halves.push(...two)}
    // (a descriptor without parentheses, a small S or R clear of every line, and the same letter once more set over the lines
    // of a stereocentre: that one is found by its shape and taken out, the straight lines through it stay)
    for(const L of none){const b=L.boxes[0],k0=L.chars[0];if(!/^[RS]$/.test(L.text)||b.h>.9*cap||!labels.includes(L))continue;
      // (the low 3 of CH3 read as an S is none)
      if(labels.some(o=>o!==L&&o.boxes.some(q=>b.x-q.x-q.w>-.15*cap&&b.x-q.x-q.w<.35*cap&&b.y>q.y+.2*cap&&b.y+b.h>q.y+q.h+.08*cap&&b.y<q.y+q.h)))continue;
      const free=[];for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)if(S.lab[(b.y+y)*W+b.x+x]===k0)free.push([x,y]);
      const has=new Set(free.map(([x,y])=>y*W+x)),core=free.filter(([x,y])=>[1,-1,W,-W].every(d=>has.has(y*W+x+d))),pick=core.filter((_,i)=>i%Math.max(1,core.length>>5)===0),own=new Set(labels.flatMap(l=>l.chars));let best=null;
      for(let Y=1;Y<H-b.h-1;Y++)for(let X=1;X<W-b.w-1;X++){let miss=0;for(const [x,y] of pick)if(!weak[(Y+y)*W+X+x]&&++miss>2)break;if(miss>2)continue;
        let hit=0;for(const [x,y] of core)if(weak[(Y+y)*W+X+x])hit++;if(hit<.93*core.length)continue;
        let ink=0;for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++){const i=(Y+y)*W+X+x;if(own.has(S.lab[i])){ink=1e9;break}ink+=weak[i]}
        const over=(ink-hit)/(b.w*b.h);if(over<.5&&(!best||over<best.over))best={X,Y,over}}
      if(!best)continue;
      const took=new Set();for(const [x,y] of free)for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){const i=(best.Y+y+v)*W+best.X+x+u;if(weak[i])took.add(i)}
      const line=i=>{const x=i%W,y=(i-x)/W;for(let j=0;j<36;j++){const c=Math.cos(j*Math.PI/18),e=Math.sin(j*Math.PI/18);let n=0;for(let d=1;d<=1.3*cap;d++){const X=Math.round(x+c*d),Y=Math.round(y+e*d);if(X<0||Y<0||X>=W||Y>=H||!weak[Y*W+X])break;n=d}if(n>=1.3*cap-1)return true}return false};
      const gone=[...took].filter(i=>!line(i));if(gone.length<.5*free.length)continue;for(const i of gone)weak[i]=strong[i]=0}
    if(numbers.length>=2||notes.size>=6){const few=numbers.length<3&&notes.size<6;const inLabel=new Set(labels.filter(L=>L.chars.length>1).flatMap(L=>L.chars)),hs=numbers.map(i=>S.stats[i].h).sort((a,b)=>a-b),h0=hs.length?hs[hs.length>>1]:cap;
      const sub=s=>labels.some(L=>!(L.chars.length===1&&S.stats[L.chars[0]]===s)&&!/^[a-z]$/.test(L.text)&&L.boxes.some(b=>s.x-(b.x+b.w)>-.15*cap&&s.x-(b.x+b.w)<.5*cap&&s.y<b.y+b.h+.3*cap&&s.y+s.h>b.y-.3*cap));
      for(let i=1;i<=S.n;i++){const s=S.stats[i];if(numbers.includes(i)||notes.has(i)||inLabel.has(i)||Math.abs(s.h-h0)>.15*h0||s.w>.9*s.h||s.w<.25*s.h||sub(s))continue;
        const m=new Uint8Array(s.w*s.h);let area=0;for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(S.lab[(s.y+y)*W+s.x+x]===i){m[y*s.w+x]=1;area++}
        const [ch,dsc]=readDigit(m,s.w,s.h),[,lsc]=readLetter(m,s.w,s.h);
        // (a 1: an upright stem at the right with its flag to the left of its top)
        const one=s.w<.65*s.h&&(()=>{const row=y=>{let a=1e9,b=-1;for(let x=0;x<s.w;x++)if(m[y*s.w+x]){a=Math.min(a,x);b=x}return [a,b]},w=[];for(let y=Math.round(.5*s.h);y<s.h-1;y++){const [a,b]=row(y);w.push([a,b])}
          const l=Math.min(...w.map(v=>v[0])),r=Math.max(...w.map(v=>v[1]));if(r-l>.4*s.h||r<s.w-1-.15*s.h)return false;let left=1e9;for(let y=Math.round(.08*s.h);y<.45*s.h;y++)left=Math.min(left,row(y)[0]);return l-left>=.12*s.h&&left===0||l-left>=.12*s.h})();
        // (with two numbers only the 1 beside them, and only clear of every line)
        if(few?one&&Math.abs(s.h-h0)<.1*h0&&numbersAlone(s,[s]):one||dsc>=.6&&dsc>=lsc+.08)notes.add(i)}
      for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.length===1&&notes.has(labels[k].chars[0]))labels.splice(k,1)}}
  // (three or more atom numbers of one height, and one more that touches a line: found by its shape in a window of that height
  // which the line enters on one side only, and cleared there)
  if(numbers.length>=3||crowd){const st=(crowd||numbers.map(i=>S.stats[i])).filter((s,i,all)=>s.w>.4*s.h&&s.w<.9*s.h&&(!primed.length||s.h>.8*Math.max(...all.map(q=>q.h)))),hs=st.map(s=>s.h).sort((a,b)=>a-b),h0=hs[hs.length>>1];
    if(st.length>=3&&st.every(s=>Math.abs(s.h-h0)<=.12*h0)&&h0>14){
      const I=new Int32Array((W+1)*(H+1)),boxed=[...labels.flatMap(L=>L.boxes),...crowd?[]:st];
      for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=weak[y*W+x]?1:0;I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}
      const sum=(x0,y0,x1,y1)=>{x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(W,x1);y1=Math.min(H,y1);return x1<=x0||y1<=y0?0:I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0]};
      const areas=st.map(s=>(crowd?s.area:sum(s.x,s.y,s.x+s.w,s.y+s.h))/s.h/s.h),lo=.7*Math.min(...areas)*h0*h0,hi=1.3*Math.max(...areas)*h0*h0,g=Math.max(2,Math.round(.08*h0)),hits=[];
      for(const h of [h0,Math.round(.92*h0)])for(const w of [.56,.64,.72,.8].map(k=>Math.round(k*h)))for(let y=g;y<H-h-g;y+=1)for(let x=g;x<W-w-g;x+=1){const n=sum(x,y,x+w,y+h);if(n<lo||n>hi)continue;
        const side=[sum(x-g,y-g,x+w+g,y),sum(x-g,y+h,x+w+g,y+h+g),sum(x-g,y,x,y+h),sum(x+w,y,x+w+g,y+h)],most=Math.max(...side);if(!most||side.reduce((a,b)=>a+b)-most>.15*h)continue;
        // (ink at all four edges of the window, and none of the letters in it)
        if(!sum(x,y,x+w,y+1)||!sum(x,y+h-1,x+w,y+h)||!sum(x,y,x+1,y+h)||!sum(x+w-1,y,x+w,y+h)||boxed.some(b=>b.x<x+w&&b.x+b.w>x&&b.y<y+h&&b.y+b.h>y))continue;
        const m=new Uint8Array(w*h);for(let v=0;v<h;v++)for(let u=0;u<w;u++)m[v*w+u]=weak[(y+v)*W+x+u]?1:0;
        const d=Math.max(readDigit(m,w,h)[1],primed.length?readSerif(m,w,h)[1]:0);if(d>=.62&&d>=readLetter(m,w,h)[1]+(primed.length?.03:.1))hits.push({x,y,w,h,d})}
      hits.sort((a,b)=>b.d-a.d);const took=[];
      for(const q of hits){if(took.length>5||took.some(o=>Math.abs(o.x-q.x)<h0&&Math.abs(o.y-q.y)<h0))continue;took.push(q);
        for(let y=q.y;y<q.y+q.h;y++)for(let x=q.x;x<q.x+q.w;x++)weak[y*W+x]=strong[y*W+x]=0;}
      // (and two digits together, 20 or 31, standing on a corner of the lines: the same with a window of two)
      if(crowd){const two=[],again=()=>{for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=weak[y*W+x]?1:0;I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}};again();
        const digit=(X,Y,w,h)=>{let a=w,b=-1,c=h,d=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(weak[(Y+y)*W+X+x]){a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);d=Math.max(d,y)}const u=b-a+1,v=d-c+1;if(u<2||v<.85*h)return 0;
          const m=new Uint8Array(u*v);for(let y=0;y<v;y++)for(let x=0;x<u;x++)m[y*u+x]=weak[(Y+c+y)*W+X+a+x]?1:0;
          if(u<.6*v){let full=0;for(let x=0;x<u;x++){let n=0;for(let y=0;y<v;y++)n+=m[y*u+x];if(n>=.85*v)full++}if(full&&full<.4*v)return .6}
          const g=readDigit(m,u,v)[1],l=readLetter(m,u,v);return l[0]==='O'?Math.max(g,l[1]):g>=l[1]-.06?g:0};
        for(const h of [h0,Math.round(.94*h0)])for(const w of [1.05,1.15,1.25].map(k=>Math.round(k*h)))for(let y=g;y<H-h-g;y++)for(let x=g;x<W-w-g;x++){const n=sum(x,y,x+w,y+h);if(n<1.2*lo||n>2.2*hi)continue;
          const side=[sum(x-g,y-g,x+w+g,y),sum(x-g,y+h,x+w+g,y+h+g),sum(x-g,y,x,y+h),sum(x+w,y,x+w+g,y+h)],most=Math.max(...side);if(!most||side.reduce((a,b)=>a+b)-most>.1*h)continue;
          if(!sum(x,y,x+w,y+1)||!sum(x,y,x+1,y+h)||!sum(x+w-1,y,x+w,y+h)||boxed.some(b=>b.x<x+w&&b.x+b.w>x&&b.y<y+h&&b.y+b.h>y))continue;
          let d=0;for(let c=Math.round(.42*w);c<=.62*w;c+=2){if(sum(x+c,y,x+c+1,y+h)>.35*h)continue;const p=digit(x,y,c,h);if(p>d)d=Math.max(d,Math.min(p,digit(x+c+1,y,w-c-1,h)))}
          if(d>=.5)two.push({x,y,w,h,d})}
        two.sort((a,b)=>b.d-a.d);const done=[];for(const q of two){if(done.length>7||done.some(o=>Math.abs(o.x-q.x)<1.3*h0&&Math.abs(o.y-q.y)<h0))continue;done.push(q);for(let y=q.y;y<q.y+q.h;y++)for(let x=q.x;x<q.x+q.w;x++)weak[y*W+x]=strong[y*W+x]=0}}}}
  for(let k=labels.length-1;k>=0;k--)if(labels[k].chars.length===1&&numbers.includes(labels[k].chars[0]))labels.splice(k,1);
  // strokes: weak ink without letters (slightly dilated)
  const mask=Uint8Array.from(weak),pad=Math.max(1,Math.round(.08*cap));
  for(const L of labels)for(const i of L.chars){const s=S.stats[i];
    for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(S.lab[y*W+x]===i)
      for(let dy=-pad;dy<=pad;dy++)for(let dx=-pad;dx<=pad;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<W&&Y<H)mask[Y*W+X]=0}}
  for(const q of halves)for(let y=Math.max(0,q.y);y<Math.min(H,q.y+q.h);y++)for(let x=Math.max(0,q.x);x<Math.min(W,q.x+q.w);x++)mask[y*W+x]=weak[y*W+x]=strong[y*W+x]=0;
  // (what is left of a slanted parenthesis around that place, in no straight line as long as a bond)
  for(const q of halves){const e=Math.round(.15*cap),took=[];for(let y=Math.max(0,q.y-e);y<Math.min(H,q.y+1.3*q.h);y++)for(let x=Math.max(0,q.x-e);x<Math.min(W,q.x+q.w+e);x++){if(!weak[y*W+x])continue;let on=false;
      for(let j=0;j<36&&!on;j++){const c=Math.cos(j*Math.PI/18),f=Math.sin(j*Math.PI/18);let n=0;for(let d=1;d<=1.1*cap;d++){const X=Math.round(x+c*d),Y=Math.round(y+f*d);if(X<0||Y<0||X>=W||Y>=H||!weak[Y*W+X])break;n=d}on=n>=1.1*cap-1}
      if(!on)took.push(y*W+x)}
    if(took.length<.8*q.w*q.h)for(const i of took)mask[i]=weak[i]=strong[i]=0}
  // (with the faint ink around them, up to the ink of a line beside them)
  if(notes.size){const near=new Int32Array(W*H).fill(-1),q=[];for(let i=0;i<W*H;i++)if(S.lab[i]){near[i]=notes.has(S.lab[i])?1:0;q.push(i)}
    for(let k=0;k<q.length;k++){const i=q[k],x=i%W;for(const j of [x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<W*H&&near[j]<0&&weak[j]){near[j]=near[i];q.push(j)}}
    for(let i=0;i<W*H;i++)if(near[i]===1)mask[i]=weak[i]=strong[i]=0}
  // (crumbs of a descriptor inside its parentheses)
  if(spots.length){const C=components(weak,W,H);for(let k=1;k<=C.n;k++){const s=C.stats[k];if(!s||!spots.some(([x0,y0,x1,y1])=>s.x>=x0-.1*cap&&s.y>=y0-.15*cap&&s.x+s.w<=x1+.1*cap&&s.y+s.h<=y1+.15*cap))continue;
      for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k)mask[y*W+x]=weak[y*W+x]=strong[y*W+x]=0}}
  const M=components(mask,W,H);
  // small separate marks (the dashes of hashed bonds): centre, long axis, length and thickness
  const mom=M.stats.map(()=>[0,0,0,0,0]);
  // (in a small picture of few atoms the low digit of a group is larger than a tenth of the picture: as wide and high as a digit)
  const large=q=>(q.w>.1*big||q.h>.1*big)&&!(q.h<=.85*cap&&q.h>=.5*cap&&q.w>=.3*cap&&q.w<=.7*cap&&labels.some(l=>{const b=l.boxes[l.boxes.length-1];return q.x-b.x-b.w>-.1*cap&&q.x-b.x-b.w<.4*cap&&q.y>b.y+.25*b.h&&q.y+q.h>b.y+b.h&&q.y+q.h<b.y+1.5*b.h}));
  for(let i=0;i<W*H;i++){const k=M.lab[i];if(!k||large(M.stats[k]))continue;const x=i%W,y=(i-x)/W,m=mom[k];m[0]+=x;m[1]+=y;m[2]+=x*x;m[3]+=y*y;m[4]+=x*y}
  const blobs=[],markOf=(m,n,s)=>{
    const x=m[0]/n,y=m[1]/n,sxx=m[2]/n-x*x,syy=m[3]/n-y*y,sxy=m[4]/n-x*y,tr=sxx+syy,disc=Math.sqrt(Math.max(0,tr*tr/4-(sxx*syy-sxy*sxy))),l1=tr/2+disc,l2=Math.max(0,tr/2-disc);
    const ang=.5*Math.atan2(2*sxy,sxx-syy);
    return {x,y,ux:Math.cos(ang),uy:Math.sin(ang),len:Math.sqrt(12*l1)+1,thick:Math.sqrt(12*l2)+1,area:n,box:s}};
  for(let k=1;k<=M.n;k++){const s=M.stats[k];if(large(s))continue;
    // a blurred hashed wedge: the dashes at its wide end run together in the faint ink while the dark ink still shows them apart.
    // A mark whose dark ink is two or more dashes lying side by side is taken as those dashes.
    const sub=new Uint8Array(s.w*s.h);let dark=0;for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(M.lab[(s.y+y)*W+s.x+x]===k&&strong[(s.y+y)*W+s.x+x]){sub[y*s.w+x]=1;dark++}
    if(dark>=8){const C=components(sub,s.w,s.h);
      if(C.n>=2){const pm=C.stats.map(()=>[0,0,0,0,0]);
        for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const c=C.lab[y*s.w+x];if(!c)continue;const X=s.x+x,Y=s.y+y,m=pm[c];m[0]+=X;m[1]+=Y;m[2]+=X*X;m[3]+=Y*Y;m[4]+=X*Y}
        const most=Math.max(...C.stats.slice(1).map(c=>c.area)),parts=[];
        for(let c=1;c<=C.n;c++){const q=C.stats[c];if(q.area>=Math.max(4,.2*most))parts.push(markOf(pm[c],q.area,{x:s.x+q.x,y:s.y+q.y,w:q.w,h:q.h,area:q.area}))}
        const main=parts.reduce((p,q)=>q.area>p.area?q:p,parts[0]);
        if(parts.length>=2&&main.len>=1.5*main.thick&&parts.every(q=>q===main||(Math.abs((q.x-main.x)*main.ux+(q.y-main.y)*main.uy)<.5*Math.hypot(q.x-main.x,q.y-main.y)&&(q.len<1.5*q.thick||Math.abs(q.ux*main.ux+q.uy*main.uy)>.9)))){
          blobs.push(...parts);continue}}}
    blobs.push(markOf(mom[k],s.area,s))}
  // dashes of a hashed bond whose blurred edges run into the line they lead to: in the dark ink they still stand apart, each across
  // the row and evenly spaced. They are taken out of that line and become marks of their own.
  for(let k=1;k<=M.n;k++){const s=M.stats[k];if(!large(s))continue;
    const sub=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)if(M.lab[(s.y+y)*W+s.x+x]===k&&strong[(s.y+y)*W+s.x+x])sub[y*s.w+x]=1;
    const C=components(sub,s.w,s.h);if(C.n<3)continue;const pm=C.stats.map(()=>[0,0,0,0,0]),small=c=>C.stats[c].area>=6&&C.stats[c].w<.9*cap&&C.stats[c].h<.9*cap&&C.stats[c].area<.4*cap*cap;
    for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const c=C.lab[y*s.w+x];if(!c||!small(c))continue;const X=s.x+x,Y=s.y+y,m=pm[c];m[0]+=X;m[1]+=Y;m[2]+=X*X;m[3]+=Y*Y;m[4]+=X*Y}
    const own=[];for(let c=1;c<=C.n;c++)if(small(c)){const q=C.stats[c];own.push({...markOf(pm[c],q.area,{x:s.x+q.x,y:s.y+q.y,w:q.w,h:q.h,area:q.area}),c})}
    if(own.length<2)continue;const all=[...own,...blobs],take=new Set(),pair=new Map();
    for(const p of own)for(const q of own){if(p===q)continue;const d=Math.hypot(q.x-p.x,q.y-p.y);if(d>.45*cap||d<.08*cap)continue;const ux=(q.x-p.x)/d,uy=(q.y-p.y)/d,row=[p,q],across=m=>m.len<1.35*m.thick||Math.abs(m.ux*ux+m.uy*uy)<.5;
      if(!across(p)||!across(q)||![p,q].some(m=>m.len>1.35*m.thick))continue;
      for(const [e,h] of [[q,1],[p,-1]]){let z=e;for(;;){const n=all.find(m=>!row.includes(m)&&Math.hypot(m.x-z.x-h*ux*d,m.y-z.y-h*uy*d)<.3*d&&across(m)&&m.len<cap);if(!n){
          // (the two broadest ones at its end grown together also in the dark ink: one mark a step and a half on, two steps deep)
          const w=own.find(m=>!row.includes(m)&&Math.hypot(m.x-z.x-h*ux*1.5*d,m.y-z.y-h*uy*1.5*d)<.45*d&&(e=>e>1.5*d&&e<2.6*d)(Math.abs(ux)*m.box.w+Math.abs(uy)*m.box.h-Math.abs(ux*uy)*Math.min(m.box.w,m.box.h)*.5));
          if(w&&row.length>2)pair.set(w,[-1,1].map(g=>({...z,x:w.x+g*h*ux*d/2,y:w.y+g*h*uy*d/2,len:z.len*(1.15+.1*g),area:w.area/2,box:{x:w.box.x+(g*h*ux>.5?w.box.w/2:0),y:w.box.y+(g*h*uy>.5?w.box.h/2:0),w:Math.abs(ux)>.7?w.box.w/2:w.box.w,h:Math.abs(uy)>.7?w.box.h/2:w.box.h}})));
          break}row.push(n);z=n}}
      if(row.length>=3)row.forEach(m=>{if(m.c)take.add(m)})}
    if(take.size<2)continue;for(const m of pair.keys())take.add(m);const ids=new Set([...take].map(m=>m.c)),at=new Int32Array(s.w*s.h),st=[];for(let i=0;i<at.length;i++)if(C.lab[i]){at[i]=C.lab[i];st.push(i)}
    for(const i of st){const x=i%s.w,y=(i-x)/s.w;for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+u,Y=y+v,j=Y*s.w+X;if(X>=0&&Y>=0&&X<s.w&&Y<s.h&&!at[j]&&M.lab[(s.y+Y)*W+s.x+X]===k){at[j]=at[i];st.push(j)}}}
    for(let i=0;i<at.length;i++)if(ids.has(at[i])){const x=i%s.w;mask[(s.y+(i-x)/s.w)*W+s.x+x]=0}
    for(const {c,...m} of [...take].flatMap(m=>pair.get(m)||[m]))blobs.push(m)}
  const mask0=Uint8Array.from(mask);
  // (atom numbers stay among the marks, where a repeat count after a bracket is read, but are no strokes)
  for(const i of numbers){const s=S.stats[i];
    for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(S.lab[y*W+x]===i)
      for(let dy=-pad;dy<=pad;dy++)for(let dx=-pad;dx<=pad;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<W&&Y<H)mask[Y*W+X]=0}}
  for(let i=0;i<W*H;i++)if(M.lab[i]&&M.stats[M.lab[i]].area<4*u*u)mask[i]=0;
  const sk=thinImage(mask,W,H);
  const graph=strokeGraph(sk,W,H,cap);
  return {ovals,dashLines,W,H,scale,sharp,hue,dark,weak,strong,inked,cap,labels,graph,mask,mask0,blobs,fills,serif,numbers:numbers.map(i=>S.stats[i])};
}
function strokeGraph(sk,W,H,cap){
  const on=i=>sk[i]===1,nb=new Map();
  for(let i=0;i<sk.length;i++){
    if(!on(i))continue;const x=i%W,y=(i-x)/W,list=[];
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dy)continue;const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H||!on(Y*W+X))continue;
      // a diagonal step is redundant when an orthogonal path joins the two pixels
      if(dx&&dy&&(on(y*W+X)||on(Y*W+x)))continue;
      list.push(Y*W+X);
    }
    nb.set(i,list);
  }
  const key=new Set([...nb].filter(([,l])=>l.length!==2).map(([i])=>i));
  // (a ring that no line meets, a phenyl group on a hashed bond, has neither an end nor a branch: it is followed from a corner)
  {const seen=new Set();for(const i of nb.keys()){if(seen.has(i))continue;const part=[i];let any=key.has(i);seen.add(i);
      for(let k=0;k<part.length;k++)for(const q of nb.get(part[k])){if(seen.has(q))continue;seen.add(q);part.push(q);if(key.has(q))any=true}
      if(any||part.length<5*cap)continue;let cx=0,cy=0;for(const p of part){cx+=p%W;cy+=Math.floor(p/W)}cx/=part.length;cy/=part.length;
      let best=part[0],far=0;for(const p of part){const e=Math.hypot(p%W-cx,Math.floor(p/W)-cy);if(e>far){far=e;best=p}}key.add(best)}}
  const cl=new Map();let nc=0;
  for(const k of key){if(cl.has(k))continue;const st=[k];cl.set(k,nc);while(st.length){const p=st.pop();for(const q of nb.get(p))if(key.has(q)&&!cl.has(q)){cl.set(q,nc);st.push(q)}}nc++}
  const cen=Array.from({length:nc},()=>[0,0,0]);
  for(const [p,c] of cl){cen[c][0]+=p%W;cen[c][1]+=Math.floor(p/W);cen[c][2]++}
  const nodes=cen.map(([x,y,n])=>({x:x/n,y:y/n,kind:'pt'}));
  const done=new Set(),ek=(a,b)=>a<b?a*1e7+b:b*1e7+a,edges=[];
  const addNode=(x,y)=>{nodes.push({x,y,kind:'pt'});return nodes.length-1};
  for(const a of key)for(const b of nb.get(a)){
    if(key.has(b)||done.has(ek(a,b)))continue;
    const path=[a,b];done.add(ek(a,b));let prev=a,cur=b;
    while(!key.has(cur)){const nx=nb.get(cur).filter(w=>w!==prev&&!done.has(ek(cur,w)));if(!nx.length)break;done.add(ek(cur,nx[0]));prev=cur;cur=nx[0];path.push(cur)}
    if(!key.has(cur))continue;
    const ca=cl.get(a),cb=cl.get(cur);
    const q=rdp(path.map(p=>[p%W,Math.floor(p/W)]),.12*cap);
    if(ca===cb&&q.length<=2)continue;
    const ids=[ca,...q.slice(1,-1).map(([x,y])=>addNode(x,y)),cb];
    for(let k=0;k+1<ids.length;k++)if(ids[k]!==ids[k+1])edges.push([ids[k],ids[k+1]]);
  }
  const adj=nodes.map(()=>new Set());
  for(const [a,b] of edges){adj[a].add(b);adj[b].add(a)}
  return {nodes,adj};
}
const tdist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function tangle(a,b,c){const ux=a.x-b.x,uy=a.y-b.y,vx=c.x-b.x,vy=c.y-b.y;return Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/((Math.hypot(ux,uy)*Math.hypot(vx,vy))+1e-9))))*180/Math.PI}
// Graph cleanup: merge close points, drop straight bends, remove the inner line of double bonds,
// attach stroke ends to labels and bridge gaps where a front bond crosses a bond behind.
// The height of the atom numbers of a drawing that has eight or more of them, 0 otherwise
const numberHeight=t=>(hs=>hs.length>=8&&hs[hs.length>>1]<.9*t.cap?hs[hs.length>>1]:0)((t.numbers||[]).filter(b=>b.w>.4*b.h&&b.w<.9*b.h).map(b=>b.h).sort((x,y)=>x-y));
function cleanGraph(t){
  // (a counterion written out on its own line takes no bond)
  if(t.labels.some(l=>l.text===ALUMINATE))t={...t,labels:t.labels.filter(l=>l.text!==ALUMINATE)};
  const {nodes,adj}=t.graph,cap=t.cap,alive=nodes.map(()=>true);
  const del=v=>{for(const w of adj[v])adj[w].delete(v);adj[v].clear();alive[v]=false};
  const link=(a,b)=>{if(a!==b){adj[a].add(b);adj[b].add(a)}};
  const live=()=>nodes.map((_,i)=>i).filter(i=>alive[i]);
  const lens=[];for(const v of live())for(const w of adj[v])if(w>v){const l=tdist(nodes[v],nodes[w]);if(l>.6*cap)lens.push(l)}
  lens.sort((a,b)=>a-b);
  const L=Math.max(lens.length?lens[lens.length>>1]:2*cap,1.8*cap);
  // A bond drawn behind another one, with a white gap where they cross: two loose ends that face each other across a line of the
  // drawing, in one direction. They are joined before anything short is taken in, so that a corner close behind the gap stays
  // where it is drawn and no letter beside the gap takes the end.
  const under=[];
  // (not a dash of a hashed bond: a short mark by itself with another one level beside it)
  const isDash=e=>{if(e.l>.4*L||adj[e.w].size!==1)return false;const mx=(nodes[e.v].x+nodes[e.w].x)/2,my=(nodes[e.v].y+nodes[e.w].y)/2;
    return (t.blobs||[]).some(b=>{const dx=b.x-mx,dy=b.y-my,on=Math.abs(dx*e.x+dy*e.y),off=Math.abs(dx*e.y-dy*e.x);return b.len<.4*L&&b.len>.5*e.l&&b.len>=1.2*b.thick&&Math.abs(b.ux*e.x+b.uy*e.y)>.92&&off>.08*L&&off<.28*L&&on<.45*off})};
  for(;;){const ends=live().filter(v=>nodes[v].kind!=='label'&&adj[v].size===1).map(v=>{const [w]=[...adj[v]],l=tdist(nodes[v],nodes[w])||1;return {v,w,l,x:(nodes[v].x-nodes[w].x)/l,y:(nodes[v].y-nodes[w].y)/l}}).filter(e=>e.l>.1*L&&!isDash(e));let best=null;
    for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){const p=ends[i],q=ends[j],P=nodes[p.v],Q=nodes[q.v],gap=tdist(P,Q);if(p.w===q.v||p.w===q.w||gap>1.05*L||gap<.12*L)continue;
      // (a wider gap when a bit of the line is left in it: two lines in front, one after the other)
      if(gap>.75*L&&!(t.blobs||[]).some(b=>{const s=((b.x-P.x)*(Q.x-P.x)+(b.y-P.y)*(Q.y-P.y))/gap;return s>.2*gap&&s<.8*gap&&Math.abs((b.x-P.x)*(Q.y-P.y)-(b.y-P.y)*(Q.x-P.x))/gap<.06*L}))continue;
      const ux=(Q.x-P.x)/gap,uy=(Q.y-P.y)/gap,lim=e=>e.l<.35*L?.86:.93,cp=p.x*ux+p.y*uy,cq=-(q.x*ux+q.y*uy);
      // (a corner right behind the line in front, as in adamantane: one line aims at the end of the other, both stop close to that line)
      const turn=gap<.62*L&&Math.min(p.l,q.l)>.5*L?cp>.97&&cq>.3&&cq<.87?'q':cq>.97&&cp>.3&&cp<.87?'p':'':'';
      if(!turn&&(cp<lim(p)||cq<lim(q))||Math.max(p.l,q.l)<.2*L||best&&gap>best.gap)continue;
      let hit=false;for(const a of live()){for(const b of adj[a]){if(b<a||a===p.w&&b===p.v||[p.v,q.v,p.w,q.w].some(z=>z===a||z===b))continue;const A=nodes[a],B=nodes[b],dx=B.x-A.x,dy=B.y-A.y,l=Math.hypot(dx,dy);if(l<.3*L)continue;
          const c=Math.abs(ux*dy-uy*dx)/l;if(c<.4)continue;const f=(X,Y)=>(X.x-A.x)*dy-(X.y-A.y)*dx,g=X=>(X.x-P.x)*uy-(X.y-P.y)*ux,
            // (a line that ends at a letter just there, its tip in the gap: a little longer)
            tip=(i,X,h)=>adj[i].size===1&&nodes[i].kind!=='label'&&t.labels.some(o=>o.boxes.some(z=>Math.hypot(Math.max(z.x-X.x,0,X.x-z.x-z.w),Math.max(z.y-X.y,0,X.y-z.y-z.h))<.5*cap))?{x:X.x+h*dx/l*.15*L,y:X.y+h*dy/l*.15*L}:X;if(f(P)*f(Q)<0&&g(tip(a,A,-1))*g(tip(b,B,1))<0){hit=true;break}}if(hit)break}
      if(hit)best={gap,p,q,P,Q,turn}}
    if(!best)break;const {p,q,P,Q,turn}=best;if(turn!=='p')del(p.v);if(turn!=='q')del(q.v);link(turn==='p'?p.v:p.w,turn==='q'?q.v:q.w);under.push({x:(P.x+Q.x)/2,y:(P.y+Q.y)/2,ux:p.x,uy:p.y})}
  // (one of the two ends no more than a dash right at its letter, the O of an ester beyond a C=O: the dash in line with the end,
  // the letter right behind it, and a line of the drawing between them)
  for(const v of live()){if(nodes[v].kind==='label'||adj[v].size!==1)continue;const V=nodes[v];
    for(const lab of t.labels){if(!/^([OS]|NH?|HN)$/.test(lab.text||''))continue;const bx=lab.boxes[lab.text==='HN'?1:0],C={x:bx.x+bx.w/2,y:bx.y+bx.h/2},d=tdist(V,C);if(d>1.4*L||d<.6*L)continue;
      const ux=(C.x-V.x)/d,uy=(C.y-V.y)/d,on=p=>({s:(p.x-V.x)*ux+(p.y-V.y)*uy,e:Math.abs((p.x-V.x)*uy-(p.y-V.y)*ux)});
      const stub=(t.blobs||[]).find(b=>b.len>.06*L&&b.len<.35*L&&b.thick<.12*L&&Math.abs(b.ux*ux+b.uy*uy)>.93&&on(b).e<.06*L&&on(b).s>.35*d&&on(b).s<d&&d-on(b).s-b.len/2<.95*cap&&!(b.x>bx.x&&b.x<bx.x+bx.w&&b.y>bx.y&&b.y<bx.y+bx.h));if(!stub)continue;
      const S={x:stub.x-ux*stub.len/2,y:stub.y-uy*stub.len/2};let hit=null;
      for(const a of live())for(const b of adj[a]){if(b<a||a===v||b===v||hit)continue;const A=nodes[a],B=nodes[b],f=(X,Y,Z)=>(Y.x-X.x)*(Z.y-X.y)-(Y.y-X.y)*(Z.x-X.x);if(tdist(A,B)>.4*L&&f(V,S,A)*f(V,S,B)<0&&f(A,B,V)*f(A,B,S)<0)hit=[a,b]}
      if(!hit)continue;nodes[v]={...V,x:stub.x+ux*stub.len/2,y:stub.y+uy*stub.len/2};
      under.push({x:S.x-ux*.12*L,y:S.y-uy*.12*L,ux,uy});break}}
  // (the same behind a double bond set in heavy lines, where the far piece has run into the front line: the near piece stops short of
  // the inner line, and beyond both a line goes on from the front one in its direction)
  for(const v of live()){if(nodes[v].kind==='label'||adj[v].size!==1)continue;const [o]=[...adj[v]],V=nodes[v],O=nodes[o],l=tdist(O,V);if(l<.1*L||l>.5*L||adj[o].size<3)continue;
    const cut=(P,Q,A,B)=>{const f=(X,Y,Z)=>(Y.x-X.x)*(Z.y-X.y)-(Y.y-X.y)*(Z.x-X.x);return f(P,Q,A)*f(P,Q,B)<0&&f(A,B,P)*f(A,B,Q)<0};let hit=null;
    for(const j of live()){const J=nodes[j];if(j===o||J.kind==='label'||adj[j].size!==3||adj[j].has(o)||tdist(V,J)>.65*L||tdist(V,J)<.2*L)continue;
      for(const w of adj[j]){const F=nodes[w],[a,b]=[...adj[j]].filter(z=>z!==w);if(w===v||tdist(J,F)<.3*L||tangle(nodes[a],J,nodes[b])<155||tangle(O,V,F)<160||tangle(O,J,F)<155)continue;
        if(live().some(p=>[...adj[p]].some(q=>q>p&&![p,q].some(z=>[v,o,j,w].includes(z))&&adj[p].size===1&&adj[q].size===1&&tangle(nodes[p],nodes[q],{x:nodes[q].x+nodes[a].x-nodes[b].x,y:nodes[q].y+nodes[a].y-nodes[b].y})%165<15&&cut(V,J,nodes[p],nodes[q]))))hit={j,w}}}
    if(!hit)continue;adj[hit.j].delete(hit.w);adj[hit.w].delete(hit.j);const J=nodes[hit.j],F=nodes[hit.w],d=tdist(O,F);del(v);link(o,hit.w);under.push({x:J.x,y:O.y+(F.y-O.y)*(Math.abs(F.x-O.x)>1?(J.x-O.x)/(F.x-O.x):.5),ux:(F.x-O.x)/d,uy:(F.y-O.y)/d})}
  // the two lines of a double bond that run into each other at one place in a blurred drawing: the short link between them,
  // from the side of one straight line to the side of the other beside it, is no bond
  for(const v of live())for(const w of [...adj[v]]){if(w<v||adj[v].size!==3||adj[w].size!==3||nodes[v].kind==='label'||nodes[w].kind==='label')continue;
    const l=tdist(nodes[v],nodes[w]);if(l>.28*L)continue;const [a,b]=[...adj[v]].filter(z=>z!==w),[c,d]=[...adj[w]].filter(z=>z!==v);
    if(a===c||a===d||b===c||b===d||tangle(nodes[a],nodes[v],nodes[b])<160||tangle(nodes[c],nodes[w],nodes[d])<160)continue;
    const dir=(p,q)=>{const m=tdist(nodes[p],nodes[q])||1;return [(nodes[q].x-nodes[p].x)/m,(nodes[q].y-nodes[p].y)/m,m]},P=dir(a,b),Q=dir(c,d),R=dir(v,w);
    if(Math.abs(P[0]*Q[0]+P[1]*Q[1])<.97||Math.abs(P[0]*R[0]+P[1]*R[1])>.7||Math.min(P[2],Q[2])<.4*L||![a,b,c,d].some(z=>adj[z].size===1))continue;
    del(v);del(w);link(a,b);link(c,d)}
  const first=nodes.filter(p=>p.kind!=='label').map(p=>({x:p.x,y:p.y}));
  const parts=nodes.map((p,i)=>[{x:p.x,y:p.y,far:[...adj[i]].filter(w=>tdist(p,nodes[w])>.6*L).length}]);
  for(let changed=true;changed;){
    changed=false;
    // (a short stub of a bond drawn behind another one stays: across the white gap, another loose end lines up with it)
    const partner=(v,w)=>{if(adj[w].size!==1)return false;const l=tdist(nodes[v],nodes[w])||1,dx=(nodes[w].x-nodes[v].x)/l,dy=(nodes[w].y-nodes[v].y)/l;
      return live().some(z=>{if(z===w||z===v||adj[z].size!==1)return false;const [nz]=[...adj[z]],lz=tdist(nodes[z],nodes[nz])||1,
        ex=(nodes[z].x-nodes[nz].x)/lz,ey=(nodes[z].y-nodes[nz].y)/lz,rx=nodes[z].x-nodes[w].x,ry=nodes[z].y-nodes[w].y,along=rx*dx+ry*dy;
        return ex*dx+ey*dy<-.94&&along>.15*L&&along<.9*L&&Math.abs(rx*dy-ry*dx)<.1*L&&lz>.3*L})};
    // (the corner of thick bonds: two points of it, a little farther apart, inside the same broad ink)
    const broad=(v,w)=>{if(!t.mask||tdist(nodes[v],nodes[w])>.34*L||adj[v].size+adj[w].size<5||adj[v].size<2||adj[w].size<2||nodes[v].kind!=='pt'||nodes[w].kind!=='pt')return false;const x=(nodes[v].x+nodes[w].x)/2,y=(nodes[v].y+nodes[w].y)/2,r=.075*L;
      return [[0,0],[1,0],[-1,0],[0,1],[0,-1]].some(([p,q])=>[0,1,2,3,4,5,6,7].every(k=>{const a=Math.round(x+p*r+r*Math.cos(k*Math.PI/4)),b=Math.round(y+q*r+r*Math.sin(k*Math.PI/4));return a>=0&&b>=0&&a<t.W&&b<t.H&&t.mask[b*t.W+a]}))};
    outer:for(const v of live())for(const w of adj[v])if((tdist(nodes[v],nodes[w])<.28*L||broad(v,w))&&!partner(v,w)&&!partner(w,v)){
      // (where the junction was before a short free line of it was taken in: used when that line is a bond to a letter, below)
      const at=i=>nodes[i].core||{x:nodes[i].x,y:nodes[i].y},p=at(v),q=at(w),fv=adj[v].size===1,fw=adj[w].size===1;
      const core=fw&&!fv?p:fv&&!fw?q:{x:(p.x+q.x)/2,y:(p.y+q.y)/2};
      nodes[v].x=(nodes[v].x+nodes[w].x)/2;nodes[v].y=(nodes[v].y+nodes[w].y)/2;nodes[v].core=core;
      for(const z of [...adj[w]])if(z!==v)link(v,z);parts[v].push(...parts[w]);del(w);changed=true;break outer;
    }
  }
  // (a corner cut off by a short edge, as blurred lines leave it: a third of a bond, turned by about the same angle at both its ends)
  for(const v of live())for(const w of [...adj[v]]){if(w<v||!alive[v]||!alive[w]||adj[v].size!==2||adj[w].size!==2||nodes[v].kind!=='pt'||nodes[w].kind!=='pt')continue;const d=tdist(nodes[v],nodes[w]);if(d>.36*L)continue;
    const p=[...adj[v]].find(x=>x!==w),q=[...adj[w]].find(x=>x!==v);if(p===q||adj[p].has(q)||tdist(nodes[p],nodes[v])<.6*L||tdist(nodes[q],nodes[w])<.6*L)continue;
    const an=(a,b)=>Math.atan2(nodes[b].y-nodes[a].y,nodes[b].x-nodes[a].x),turn=(a,b)=>{let t=b-a;while(t>Math.PI)t-=2*Math.PI;while(t<-Math.PI)t+=2*Math.PI;return t*180/Math.PI},t1=turn(an(p,v),an(v,w)),t2=turn(an(v,w),an(w,q));
    if(t1*t2<=0||Math.min(Math.abs(t1),Math.abs(t2))<15||Math.abs(t1+t2)<45||Math.abs(t1+t2)>80)continue;
    // (the place where the two lines meet)
    const A=nodes[p],B=nodes[v],C=nodes[w],D=nodes[q],rx=B.x-A.x,ry=B.y-A.y,sx=C.x-D.x,sy=C.y-D.y,den=rx*sy-ry*sx;if(Math.abs(den)<1e-6)continue;const u=((D.x-A.x)*sy-(D.y-A.y)*sx)/den;
    if(u<1||(u-1)*Math.hypot(rx,ry)>.4*L)continue;nodes[v].x=A.x+rx*(1+.5*(u-1));nodes[v].y=A.y+ry*(1+.5*(u-1));link(v,q);del(w);break}
  // (the lines of an atom at the front edge of a chair stop at a white rim around the thick bonds: their end or corner lies right at
  // the thick one and is the same atom)
  if(t.mask){const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]},room=p=>{let r=0;while(r<.3*L&&[0,1,2,3,4,5,6,7].every(k=>ink(p.x+r*Math.cos(k*Math.PI/4),p.y+r*Math.sin(k*Math.PI/4))))r++;return r};
    // (in a drawing of hairlines only: elsewhere the corner of a heavy or blurred line, or two atoms seen close together, look alike)
    const mid=[];for(const v of live())for(const w of adj[v])if(v<w&&tdist(nodes[v],nodes[w])>.5*L)mid.push(room({x:(nodes[v].x+nodes[w].x)/2,y:(nodes[v].y+nodes[w].y)/2}));mid.sort((a,b)=>a-b);const thin=Math.max(1,mid[Math.floor(.35*mid.length)]||1);
    const wide=live().filter(v=>nodes[v].kind!=='label'&&adj[v].size>1&&room(nodes[v])>=Math.max(.08*L,8*thin));
    if(wide.length>1)for(const v of wide)for(const w of wide){if(v===w||!alive[v]||!alive[w]||!adj[v].has(w)||tdist(nodes[v],nodes[w])>.9*(room(nodes[v])+room(nodes[w])))continue;
      nodes[v].x=(nodes[v].x+nodes[w].x)/2;nodes[v].y=(nodes[v].y+nodes[w].y)/2;for(const z of [...adj[w]])if(z!==v)link(v,z);del(w)}
    if(wide.length>1)for(const v of live()){if(nodes[v].kind==='label'||wide.includes(v)||adj[v].size>2||!adj[v].size)continue;const V=nodes[v];
      const w=wide.filter(w=>alive[w]&&!adj[w].has(v)&&tdist(nodes[w],V)<.5*L).sort((a,b)=>tdist(nodes[a],V)-tdist(nodes[b],V))[0];if(w===undefined||[...adj[v]].some(z=>adj[w].has(z)))continue;
      const W=nodes[w],d=tdist(V,W);let gap=0,seen=0;for(let e=0;e<=d;e++){if(ink(V.x+(W.x-V.x)*e/d,V.y+(W.y-V.y)*e/d))seen++;else gap++}
      if(gap>.16*L||seen<.4*d)continue;for(const z of [...adj[v]])link(w,z);nodes[w].x=.3*V.x+.7*W.x;nodes[w].y=.3*V.y+.7*W.y;del(v)}}
  // (the dashes of a hashed bond grown into the wedge beside it: taken in one after the other, they draw the atom along the
  // wedge; it stays where its two long lines meet)
  for(const v of live())if(parts[v].length>2)nodes[v].many=true;
  // (only at an atom of four bonds, where dashes of that bond are left beside it, or where the swings of a wavy bond drew it far off)
  const dashNear=v=>(t.blobs||[]).filter(b=>b.len<.3*L&&b.thick<.14*L&&Math.hypot(b.x-nodes[v].x,b.y-nodes[v].y)<.75*L).length>1;
  for(const v of live()){const two=parts[v].filter(p=>p.far>=2);if(parts[v].length>2&&two.length===1&&tdist(two[0],nodes[v])>.1*L&&(adj[v].size>3||adj[v].size>2&&(dashNear(v)||tdist(two[0],nodes[v])>.3*L))){nodes[v].x=two[0].x;nodes[v].y=two[0].y;nodes[v].core={x:two[0].x,y:two[0].y}}}
  // a bend between two bond-length segments is a real atom down to 165 degrees (the long sides of drawn chairs bend by about 147)
  // a junction a little short of a bend, in line with one of its other bonds (where the outlines of a wedge filled in a
  // colour meet a line at its narrow end, in a drawing whose shaded faces were erased): the junction is at the bend
  if(t.fills)for(const v of live()){if(adj[v].size!==2||nodes[v].kind==='label')continue;const [p,q]=[...adj[v]];
    for(const [a,b] of [[p,q],[q,p]]){if(adj[b].size<3||nodes[b].kind==='label'||tdist(nodes[b],nodes[v])>.35*L||tdist(nodes[a],nodes[v])<.6*L)continue;
      if(![...adj[b]].some(c=>c!==v&&tangle(nodes[c],nodes[b],nodes[v])>160))continue;
      nodes[b]={...nodes[b],x:nodes[v].x,y:nodes[v].y};del(v);link(a,b);break}}
  // (a line that stops short of a letter is a bond as long as to the middle of that letter: the CH2 beside an N in a cage)
  const reach=(a,v)=>{const l=tdist(nodes[a],nodes[v]);if(l>.6*L||l<.3*L||adj[a].size!==1||nodes[a].kind==='label')return l;const ux=(nodes[a].x-nodes[v].x)/l,uy=(nodes[a].y-nodes[v].y)/l;
    for(const lab of t.labels)if(/^[NOS]H?$/.test(lab.text||''))for(const b of lab.boxes){if(b.h<.7*cap)continue;const dx=b.x+b.w/2-nodes[a].x,dy=b.y+b.h/2-nodes[a].y,on=dx*ux+dy*uy;if(on>0&&on<1.1*cap&&Math.abs(dx*uy-dy*ux)<.4*cap)return Math.max(l,Math.hypot(b.x+b.w/2-nodes[v].x,b.y+b.h/2-nodes[v].y))}
    return l};
  const straighten=()=>{for(const v of live())if(adj[v].size===2){const [a,b]=[...adj[v]],long=reach(a,v)>.6*L&&reach(b,v)>.6*L;
    // (down to 162 where the shorter one is that of a ring seen from the side)
    const sixth=q=>{const z=q[q.length-1];if(q.length===6)return adj[z].has(v);return [...adj[z]].some(x=>!q.includes(x)&&nodes[x].kind!=='label'&&sixth([...q,x]))};
    const mid=!t.ovals?.length&&Math.min(tdist(nodes[a],nodes[v]),tdist(nodes[b],nodes[v]))>.42*L&&adj[a].size>1&&adj[b].size>1&&[a,b].every(z=>nodes[z].kind!=='label')&&sixth([v,a]);
    if(tangle(nodes[a],nodes[v],nodes[b])>(long?165:mid?162:150)){del(v);link(a,b)}}};
  straighten();
  const edges=[];for(const v of live())for(const w of adj[v])if(w>v)edges.push([v,w]);
  edges.sort((e,f)=>tdist(nodes[e[0]],nodes[e[1]])-tdist(nodes[f[0]],nodes[f[1]]));
  const removed=new Set(),key=(a,b)=>a<b?a+','+b:b+','+a;
  // two rings drawn close to each other, a side of the one along a side of the other: each of the two lines closes a six-membered ring
  // of its own, and one of them has its second line on its far side. They are two bonds, not the two lines of one.
  const apart=(u,v,x,y)=>{if([u,v,x,y].some(z=>adj[z].size<2))return false;
    const six=(q,no)=>{const z=q[q.length-1];if(q.length===6)return adj[z].has(q[0]);return [...adj[z]].some(w=>!q.includes(w)&&!no.includes(w)&&six([...q,w],no))};if(!six([u,v],[x,y])||!six([x,y],[u,v]))return false;
    return [[u,v,x,y],[x,y,u,v]].some(([a,b,c,d])=>{const A=nodes[a],B=nodes[b],l=tdist(A,B),nx=-(B.y-A.y)/l,ny=(B.x-A.x)/l,off=P=>(P.x-A.x)*nx+(P.y-A.y)*ny,o=off({x:(nodes[c].x+nodes[d].x)/2,y:(nodes[c].y+nodes[d].y)/2});
      return edges.some(([p,q])=>{const P=nodes[p],Q=nodes[q],m={x:(P.x+Q.x)/2,y:(P.y+Q.y)/2},s=((m.x-A.x)*(B.x-A.x)+(m.y-A.y)*(B.y-A.y))/l/l,h=off(m);return adj[p].size===1&&adj[q].size===1&&tdist(P,Q)>.4*L&&s>.3&&s<.7&&h*o<0&&Math.abs(h)<.35*L&&Math.abs(off(P)-off(Q))<.08*L})})};
  // (the two lines of a C=O that are traced from one point, a little apart, both to the same letter)
  const toLetter=(u,v,x,y)=>{const c=[u,v].find(z=>z===x||z===y);if(c===undefined)return false;const p=nodes[u===c?v:u],q=nodes[x===c?y:x],i=u===c?v:u,j=x===c?y:x,at=(b,n)=>Math.hypot(Math.max(b.x-n.x,0,n.x-b.x-b.w),Math.max(b.y-n.y,0,n.y-b.y-b.h));
    return adj[i].size===1&&adj[j].size===1&&tdist(p,q)<.32*L&&Math.min(tdist(p,nodes[c]),tdist(q,nodes[c]))>.5*L&&t.labels.some(l=>/^[ONS]$/i.test(l.text)&&l.boxes.length===1&&at(l.boxes[0],p)<.7*cap&&at(l.boxes[0],q)<.7*cap)};
  const forks=new Set();
  for(const [u,v] of edges){
    if(removed.has(key(u,v)))continue;
    const a=nodes[u],b=nodes[v],la=tdist(a,b),d1=[(b.x-a.x)/(la+1e-9),(b.y-a.y)/(la+1e-9)];
    for(const [x,y] of edges){
      if(key(x,y)===key(u,v)||removed.has(key(x,y)))continue;
      const c=nodes[x],e=nodes[y],lc=tdist(c,e);if(lc<la-1e-6)continue;
      const d2=[(e.x-c.x)/(lc+1e-9),(e.y-c.y)/(lc+1e-9)];const fork=Math.abs(d1[0]*d2[0]+d1[1]*d2[1])>.92&&toLetter(u,v,x,y);if(Math.abs(d1[0]*d2[0]+d1[1]*d2[1])<.97&&!fork)continue;
      const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,dx=e.x-c.x,dy=e.y-c.y,tt=Math.max(0,Math.min(1,((mx-c.x)*dx+(my-c.y)*dy)/(dx*dx+dy*dy+1e-9)));
      const dist=Math.hypot(mx-(c.x+tt*dx),my-(c.y+tt*dy));
      // (a loose line much shorter than the bond may lie closer beside it: the double bonds of a ring seen from the side)
      if((dist>.1*L||fork&&dist>.06*L||dist>.06*L&&lc>1.5*la&&la>.2*L&&adj[u].size===1&&adj[v].size===1)&&dist<(!t.ovals?.length&&adj[u].size>2&&adj[v].size>2&&la>.35*L?.3:.5)*L&&tt>0&&tt<1){
        if(dist>.17*L&&apart(u,v,x,y))continue;
        // (of two lines about equally long to a letter, the one that touches nothing at either end is the second line)
        if(lc<1.35*la&&adj[x].size===1&&adj[y].size===1&&adj[u].size+adj[v].size>2&&[u,v].some(z=>adj[z].size===1&&t.labels.some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-nodes[z].x,0,nodes[z].x-b.x-b.w),Math.max(b.y-nodes[z].y,0,nodes[z].y-b.y-b.h))<.5*cap)))){removed.add(key(x,y));if(fork)forks.add(key(x,y));continue}
        removed.add(key(u,v));if(fork)forks.add(key(u,v));break}
    }
  }
  // the shorter line of a double bond: kept as a segment so that the bond order can be read later
  const seconds=[],corners=[];
  for(const k of removed){const [a,b]=k.split(',').map(Number);seconds.push([{x:nodes[a].x,y:nodes[a].y},{x:nodes[b].x,y:nodes[b].y}]);if(forks.has(k))seconds[seconds.length-1].fork=true;adj[a].delete(b);adj[b].delete(a)}
  for(const v of live())if(!adj[v].size)alive[v]=false;
  straighten();
  // a corner taken in with the marks beside it, so that the bond runs beside its line: the corner is set again where the two
  // lines from the ends meet on the ink
  if(t.mask&&!t.ovals?.length){const share=(a,b)=>{let n=0,k=0;for(let u=.06;u<=.941;u+=.04){k++;const x=Math.round(a.x+(b.x-a.x)*u),y=Math.round(a.y+(b.y-a.y)*u);if(t.mask[y*t.W+x])n++}return n/k};
    for(const v of live())for(const w of [...adj[v]]){const A=nodes[v],B=nodes[w],l=tdist(A,B);if(w<v||A.kind==='label'||B.kind==='label'||l<.9*L||l>2.2*L||share(A,B)>.7)continue;
      // (only in a ring that has six atoms with it: the strokes of a letter not read are no such ring)
      const five=(q)=>{const z=q[q.length-1];if(q.length===5)return adj[z].has(v)&&q[1]===w;return [...adj[z]].some(x=>!q.includes(x)&&nodes[x].kind!=='label'&&five([...q,x]))};if(!five([v,w]))continue;
      let best=null;for(const p of first){const da=tdist(p,A),db=tdist(p,B),off=Math.abs((p.x-A.x)*(B.y-A.y)-(p.y-A.y)*(B.x-A.x))/l;if(da<.35*L||db<.35*L||off<.06*L||off>.45*L||da>l||db>l)continue;
        const e=Math.min(share(A,p),share(p,B));if(e>=.95&&(!best||off>best.off))best={p,off}}
      if(best){nodes.push({x:best.p.x,y:best.p.y,kind:'pt'});adj.push(new Set());alive.push(true);parts.push([{...best.p,far:0}]);const c=nodes.length-1;adj[v].delete(w);adj[w].delete(v);link(v,c);link(c,w)}}}
  // strokes of a letter joined to a bond (a wedge touching the O of OH) are read as lines: points on the letters go,
  // and a line that ran into them ends there, to be joined to the label below
  for(const lab of t.labels){if(!/[A-Z]/.test(lab.text||''))continue;
    const on=p=>lab.boxes.some(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))<.3*cap);
    // (the corner of a ring close beside the O of a C=O, both of whose lines end at the letter, is an atom)
    const own=lab.text==='O'?live().filter(v=>{if(adj[v].size!==1)return false;const w=[...adj[v]][0],b=lab.boxes[0],l=tdist(nodes[v],nodes[w]),p=nodes[v],q=nodes[w];return l>.4*L&&Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))<.55*cap&&Math.abs((b.x+b.w/2-p.x)*(p.y-q.y)-(b.y+b.h/2-p.y)*(p.x-q.x))/l<.5*cap}):[];
    const corner=v=>own.length>1&&adj[v].size===2&&!own.includes(v)&&(([p,q])=>!own.includes(p)&&!own.includes(q)&&Math.min(tdist(nodes[p],nodes[v]),tdist(nodes[q],nodes[v]))>.7*L&&tangle(nodes[p],nodes[v],nodes[q])<150)([...adj[v]])&&!lab.boxes.some(b=>nodes[v].x>b.x&&nodes[v].x<b.x+b.w&&nodes[v].y>b.y&&nodes[v].y<b.y+b.h);
    const gone=live().filter(v=>nodes[v].kind==='pt'&&on(nodes[v])&&!corner(v));if(!gone.length)continue;const set=new Set(gone),tip=new Map();
    for(const v of gone)for(const w of adj[v])if(!set.has(w)&&!tip.has(w))tip.set(w,v);
    for(const v of gone)del(v);
    for(const [w,v] of tip){nodes.push({x:nodes[v].x,y:nodes[v].y,kind:'pt'});adj.push(new Set());alive.push(true);link(nodes.length-1,w)}}
  // A bond between an atom and a letter close to it (the O of a small epoxide, the NH of a crowded ring) shows only a stub of
  // line, taken above for a stray end of the atom. For an O with fewer than two bonds, or an N or NH with fewer than it needs:
  // ink leaves the atom straight toward the letter, well apart from the other bonds, and stops before it.
  // (also an OH without any bond, close above the corner of two thick front bonds)
  function shortBonds(){
    // (a C=O drawn very short, in perspective: two stubs side by side from an atom with two bonds, straight toward an O that has none)
    if(t.weak)for(const lab of t.labels){if(lab.text!=='O'||lab.boxes.length!==1||nodes.some((n,i)=>alive[i]&&n.kind==='label'&&n.lab===lab&&adj[i].size))continue;const b=lab.boxes[0],C={x:b.x+b.w/2,y:b.y+b.h/2};if(b.h<.7*cap)continue;let best=null;
      const at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]};
      for(const v of live()){const V=nodes[v],d=tdist(V,C);if(V.kind!=='pt'||adj[v].size!==2||d>1.1*L||d<.5*cap||[...adj[v]].some(w=>tangle(nodes[w],V,C)<65))continue;const [p,q]=[...adj[v]];if(tangle(nodes[p],V,C)+tangle(nodes[q],V,C)<190)continue;
        const ux=(C.x-V.x)/d,uy=(C.y-V.y)/d;let edge=0;while(edge<d&&Math.hypot((V.x+ux*edge-C.x)/(b.w/2),(V.y+uy*edge-C.y)/(b.h/2))>1)edge++;if(edge<.12*L||edge>.6*L)continue;
        let two=0,all=0,o1=0,o2=0,far=0;for(let e=.25*edge;e<edge-1;e++){all++;const on=[];let was=false;for(let o=-.22*L;o<=.22*L;o++){const k=at(V.x+ux*e-uy*o,V.y+uy*e+ux*o);if(k&&!was)on.push([o,o]);else if(k)on[on.length-1][1]=o;was=k}
          if(on.length===2){two++;o1+=(on[0][0]+on[0][1])/2;o2+=(on[1][0]+on[1][1])/2;far=e}}
        if(two<3||two<.45*all||o2/two-o1/two<.07*L||o1/two>.03*L||o2/two<-.03*L)continue;if(!best||d<best.d)best={v,d,ux,uy,edge,far,o:o2/two}}
      if(!best)continue;const V=nodes[best.v],m=e=>({x:V.x+best.ux*e,y:V.y+best.uy*e}),g=e=>({x:m(e).x-best.uy*best.o,y:m(e).y+best.ux*best.o});
      let id=nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===lab);if(id<0){nodes.push({...C,kind:'label',el:'O',text:'O',touch:'O',lab,from:[],tips:new Map()});adj.push(new Set());alive.push(true);id=nodes.length-1}
      (nodes[id].from??=[]).push(best.v);(nodes[id].tips??=new Map()).set(best.v,m(best.far));(nodes[id].short??=new Set()).add(best.v);link(id,best.v);seconds.push([g(.1*best.d),g(best.far)])}
    if(!t.mask)return;const ink=(x,y)=>{for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=Math.round(x)+dx,Y=Math.round(y)+dy;if(X>=0&&Y>=0&&X<t.W&&Y<t.H&&(t.weak||t.mask)[Y*t.W+X])return true}return false};
    for(const lab of t.labels){const hydroxy=/^(OH|HO)$/.test(lab.text),need=hydroxy?1:{O:2,N:3,NH:2,HN:2}[lab.text];if(!need)continue;
      const k=lab.text.indexOf(lab.text==='O'||hydroxy?'O':'N'),b=lab.boxes[k];if(!b||b.h<.7*cap)continue;const C={x:b.x+b.w/2,y:b.y+b.h/2};
      let id=nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===lab);
      const found=[];
      for(const v of live()){const nd=nodes[v];if(nd.kind!=='pt'||!nd.core||adj[v].size<2||id>=0&&adj[v].has(id))continue;
        const P=nd.core,d=tdist(P,C);if(d>1.15*L||d<.4*cap)continue;const ux=(C.x-P.x)/d,uy=(C.y-P.y)/d;
        if([...adj[v]].some(w=>tangle(nodes[w],P,C)<30))continue;
        // up to the edge of the label
        let edge=d;for(let e=0;e<d;e++){const x=P.x+ux*e,y=P.y+uy*e;if(lab.boxes.some(q=>x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h)){edge=e;break}}
        if(edge<.15*L||edge>.85*L)continue;
        let run=0;while(run<edge&&ink(P.x+ux*run,P.y+uy*run))run++;
        if(run<.45*edge||run<.12*L||edge-run>.45*cap)continue;
        found.push({v,P,tip:{x:P.x+ux*run,y:P.y+uy*run}})}
      const have=id>=0?adj[id].size:0;if(!found.length||have+found.length>need)continue;
      // (a carbonyl O has its one double line; a ring O or N has its two bonds apart from each other)
      const others=id>=0?[...adj[id]].map(w=>nodes[w]):[];if(others.some(o=>found.some(f=>tangle(o,C,f.P)<35)))continue;
      if(id<0){if(found.length<2&&!hydroxy)continue;nodes.push({...C,kind:'label',el:lab.text[k],text:lab.text,touch:lab.text[k],lab,from:[],tips:new Map()});adj.push(new Set());alive.push(true);id=nodes.length-1}
      for(const f of found){nodes[f.v].x=f.P.x;nodes[f.v].y=f.P.y;nodes[id].from.push(f.v);nodes[id].tips.set(f.v,f.tip);(nodes[id].short??=new Set()).add(f.v);link(id,f.v)}}}
  // A bond faded in a small picture, too pale for the lines above, to a letter that lacks it: an O without any bond, an N or NH
  // short of one. The pale line runs without a break from an atom straight to the letter, darker than the paper on both sides.
  function paleBonds(){
    if(!t.dark||!t.weak)return;const D=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?t.dark[y*t.W+x]:0};
    for(const lab of t.labels){const need={O:1,NH:2,HN:2,N:3}[lab.text];if(!need)continue;const k=lab.text.indexOf(lab.text==='O'?'O':'N'),b=lab.boxes[k];if(!b||b.h<.7*cap)continue;
      let id=nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===lab);const have=id>=0?adj[id].size:0;
      // (an N alone may carry its H above or below it: two bonds are enough)
      if(have>=(lab.text==='N'?2:need))continue;const C={x:b.x+b.w/2,y:b.y+b.h/2},found=[];
      for(const v of live()){const P=nodes[v];if(P.kind!=='pt'||adj[v].size<1||adj[v].size>3||id>=0&&adj[v].has(id))continue;const d=tdist(P,C);if(d<.6*L||d>1.5*L)continue;
        const ux=(C.x-P.x)/d,uy=(C.y-P.y)/d;if([...adj[v]].some(w=>tangle(nodes[w],P,C)<45)||id>=0&&[...adj[id]].some(w=>tangle(nodes[w],C,P)<45))continue;
        let edge=d;for(let e=0;e<d;e++){const x=P.x+ux*e,y=P.y+uy*e;if(lab.boxes.some(q=>x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h)){edge=e;break}}
        if(edge<.4*L)continue;const lo=.12*L,hi=edge-.35*cap;if(hi-lo<.2*L)continue;let on=0,all=0;
        // (a row of separate marks is a hashed bond, not a pale line)
        if((t.blobs||[]).filter(b=>{const e=(b.x-P.x)*ux+(b.y-P.y)*uy;return e>0&&e<edge&&Math.abs((b.x-P.x)*uy-(b.y-P.y)*ux)<.12*L}).length>=3)continue;
        // (the line may lie a little beside the one drawn from the atom to the middle of the letter, but it is straight)
        const pts=[];for(let e=lo;e<=hi;e+=2){all++;const x=P.x+ux*e,y=P.y+uy*e,o=.12*L;let best=0,at=0;for(let q=0;q<=.16*L;q++)for(const g of q?[q,-q]:[0]){const h=D(x-uy*g,y+ux*g);if(h>best){best=h;at=g}}
          if(best-Math.max(D(x-uy*(at+o),y+ux*(at+o)),D(x-uy*(at-o),y+ux*(at-o)))>=14){on++;pts.push([e,at])}}
        if(on<.9*all||pts.length<4)continue;
        const n=pts.length,mx=pts.reduce((v,p)=>v+p[0],0)/n,my=pts.reduce((v,p)=>v+p[1],0)/n,sl=pts.reduce((v,p)=>v+(p[0]-mx)*(p[1]-my),0)/pts.reduce((v,p)=>v+(p[0]-mx)**2,0);
        if(pts.every(p=>Math.abs(p[1]-my-sl*(p[0]-mx))<.06*L))found.push({v,d})}
      if(found.length!==1)continue;
      if(id<0){nodes.push({...C,kind:'label',el:lab.text[k],text:lab.text,touch:lab.text[k],lab,from:[]});adj.push(new Set());alive.push(true);id=nodes.length-1}
      nodes[id].from=[...(nodes[id].from||[]),found[0].v];link(id,found[0].v);(nodes[id].pale??=new Set()).add(found[0].v)}}
  // the ball on the middle carbon of an allene, on two lines that run on through it: an atom of its own. The bonds at the end of the
  // allene may start from either of its two lines
  if(t.mask)for(const v of live())for(const w of [...adj[v]]){if(w<v||!alive[v]||!alive[w]||!adj[v].has(w)||nodes[v].kind!=='pt'||nodes[w].kind!=='pt')continue;const P=nodes[v],Q=nodes[w],d=tdist(P,Q);if(d<1.5*L||d>2.6*L)continue;
    const on=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&!!t.mask[y*t.W+x]},ux=(Q.x-P.x)/d,uy=(Q.y-P.y)/d,
      full=(x,y,r)=>{for(let q=-r;q<=r;q++)for(let p=-r;p<=r;p++)if(p*p+q*q<=r*r&&!on(x+p,y+q))return false;return true},best=(e0,e1,r)=>{for(let e=e0;e<=e1;e+=1)for(let o=-.16*L;o<=.16*L;o+=1){const x=P.x+ux*e-uy*o,y=P.y+uy*e+ux*o;if(full(x,y,r))return {x,y}}return null};
    const r=Math.max(2,.12*L),c=best(.42*d,.58*d,r);if(!c||best(.15*d,.32*d,r)||best(.68*d,.85*d,r))continue;
    // (the ball as wide along the line as across it)
    let len=0;for(let e=.3*d;e<.7*d;e++)if(full(P.x+ux*e+(c.x-P.x-ux*((c.x-P.x)*ux+(c.y-P.y)*uy)),P.y+uy*e+(c.y-P.y-uy*((c.x-P.x)*ux+(c.y-P.y)*uy)),Math.max(1,.06*L)))len++;if(len>.5*L)continue;
    // (two lines beside each other in both halves)
    const two=(e0,e1)=>{let n=0,k=0;for(let e=e0;e<=e1;e+=2){n++;let runs=0,was=false;for(let o=-.3*L;o<=.3*L;o+=.5){const h=on(P.x+ux*e-uy*o,P.y+uy*e+ux*o);if(h&&!was)runs++;was=h}if(runs===2)k++}return n&&k>.6*n};
    if(!two(.12*d,.36*d)||!two(.64*d,.88*d))continue;
    const m=(c.x-P.x)*ux+(c.y-P.y)*uy;adj[v].delete(w);adj[w].delete(v);nodes.push({x:P.x+ux*m,y:P.y+uy*m,kind:'pt'});adj.push(new Set());alive.push(true);const id=nodes.length-1;link(v,id);link(id,w);
    for(const e of [v,w]){const E=nodes[e],o=live().filter(z=>z!==v&&z!==w&&z!==id&&nodes[z].kind==='pt'&&!adj[e].has(z)&&adj[z].size===1&&tdist(nodes[z],E)<.34*L);if(o.length!==1)continue;const z=o[0],y=[...adj[z]][0];E.x=(E.x+nodes[z].x)/2;E.y=(E.y+nodes[z].y)/2;link(e,y);del(z)}}
  const behind=[];
  const crosses=(P,Q)=>{const side=(A,B,C)=>(B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x);
    for(const v of live())for(const w of adj[v])if(w>v){const A=nodes[v],B=nodes[w];
      if(side(P,Q,A)*side(P,Q,B)<0&&side(A,B,P)*side(A,B,Q)<0)return true}return false};
  // labels
  // (a line end where the dashes of a hashed bond run out, three or more in a row that lead to it, is an atom of its own: the CH2 of
  // a bridge, a letter well beyond it)
  const hashedAt=v=>{const P=nodes[v],D=(t.blobs||[]).filter(b=>b.len<.42*L&&b.thick<.14*L&&Math.hypot(b.x-P.x,b.y-P.y)<1.1*L);
    return D.some(a=>{const d=Math.hypot(a.x-P.x,a.y-P.y);if(d>.36*L||a.len<1.5*a.thick)return false;return D.some(b=>{const dx=b.x-a.x,dy=b.y-a.y,s=Math.hypot(dx,dy);if(b===a||s<.08*L||s>.34*L||Math.abs(a.ux*dx+a.uy*dy)>.35*s||Math.abs((P.x-a.x)*dy-(P.y-a.y)*dx)/s>.14*L||(P.x-a.x)*dx+(P.y-a.y)*dy>.05*L*s)return false;
      return D.some(c=>c!==a&&c!==b&&Math.hypot(c.x-b.x-dx,c.y-b.y-dy)<.3*s)})})};
  for(const lab of t.labels){
    // (the H written right above or below an N belongs to it: a line ending there goes to the N)
    if(lab.text==='H'&&lab.boxes.length===1&&t.labels.some(o=>{if(o.text!=='N'||o.boxes.length!==1)return false;const h=lab.boxes[0],n=o.boxes[0];
      return Math.abs(h.x+h.w/2-n.x-n.w/2)<.3*cap&&Math.max(h.y-(n.y+n.h),n.y-(h.y+h.h))<.4*cap}))continue;
    const near=p=>{let best=null;lab.boxes.forEach((b,k)=>{const dx=Math.max(b.x-p.x,0,p.x-(b.x+b.w)),dy=Math.max(b.y-p.y,0,p.y-(b.y+b.h)),d=Math.hypot(dx,dy);if(!best||d<best[0])best=[d,k]});return best};
    const toward=v=>{const [w]=[...adj[v]],b=lab.boxes[near(nodes[v])[1]],dx=nodes[v].x-nodes[w].x,dy=nodes[v].y-nodes[w].y,cx=b.x+b.w/2-nodes[v].x,cy=b.y+b.h/2-nodes[v].y;
      return (dx*cx+dy*cy)/(Math.hypot(dx,dy)*Math.hypot(cx,cy)+1e-9)>.5};
    // a line that stops short of its label where it crosses a bond behind still points into a letter of it
    const hits=v=>{const [w]=[...adj[v]],P=nodes[v],l=tdist(P,nodes[w])||1,ux=(P.x-nodes[w].x)/l,uy=(P.y-nodes[w].y)/l;
      for(let d=0;d<=1.6*cap;d+=2){const x=P.x+ux*d,y=P.y+uy*d;if(lab.boxes.some(b=>x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h))return true}return false};
    // (another label stands closer and in the way: the ring O before the HO beside it)
    const before=v=>{const own=near(nodes[v])[0],[w]=[...adj[v]],P=nodes[v],l=tdist(P,nodes[w])||1,ux=(P.x-nodes[w].x)/l,uy=(P.y-nodes[w].y)/l;if(own<.3*cap)return false;
      // (beside a metal: the corner of a pyridine ring that ends right at its N is the ring closing there, not a bond to the metal)
      if(TRACE_METAL.test(lab.text)&&t.labels.some(o=>o.text==='N'&&o.boxes.some(b=>Math.hypot(Math.max(b.x-P.x,0,P.x-b.x-b.w),Math.max(b.y-P.y,0,P.y-b.y-b.h))<Math.min(.7*cap,own))))return true;
      return t.labels.some(o=>o!==lab&&/^[A-Z]/.test(o.text)&&o.boxes.some(b=>{const g=Math.hypot(Math.max(b.x-P.x,0,P.x-b.x-b.w),Math.max(b.y-P.y,0,P.y-b.y-b.h));if(g>own-.3*cap)return false;
        for(let d=0;d<=own;d+=2){const x=P.x+ux*d,y=P.y+uy*d;if(x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h)return true}return false}))};
    const ends=live().filter(v=>nodes[v].kind==='pt'&&adj[v].size===1&&(near(nodes[v])[0]<.8*cap&&toward(v)||near(nodes[v])[0]<1.6*cap&&hits(v)&&!(near(nodes[v])[0]>.9*cap&&hashedAt(v)))&&!before(v)&&!(lab.crossed!==undefined&&near(nodes[v])[1]===lab.crossed));
    // (what is left of the raised number of an R whose foot runs into its line)
    if(ends.length>1&&/^[RXY]$/.test(lab.text))for(let i=ends.length-1;i>=0&&ends.length>1;i--){const v=ends[i],[w]=[...adj[v]],b=lab.boxes[0];if(adj[w].size===1&&tdist(nodes[v],nodes[w])<.65*cap&&nodes[w].x>b.x+b.w&&nodes[w].x<b.x+2.2*b.w&&nodes[w].y<b.y+.35*b.h)ends.splice(i,1)}
    // (the side of a ring, broken where the line of an R crosses it, goes on beyond the gap and not to the R beside it)
    if(/^[RXY]/.test(lab.text))for(let i=ends.length-1;i>=0;i--){const v=ends[i],[w]=[...adj[v]],P=nodes[v],l=tdist(P,nodes[w])||1,ux=(P.x-nodes[w].x)/l,uy=(P.y-nodes[w].y)/l;
      if(live().some(q=>{if(q===v||nodes[q].kind!=='pt')return false;const dx=nodes[q].x-P.x,dy=nodes[q].y-P.y,s=dx*ux+dy*uy;return s>.08*L&&s<.5*L&&Math.abs(dx*uy-dy*ux)<.08*L&&[...adj[q]].some(z=>{const k=tdist(nodes[z],nodes[q])||1;return k>.45*L&&((nodes[z].x-nodes[q].x)*ux+(nodes[z].y-nodes[q].y)*uy)/k>.98})}))ends.splice(i,1)}
    // (a group of one bond whose line ends right at it takes no second one from further off: the CH2= beside a methyl)
    if(ends.length>1&&/^(Me|Et|Ph|Bn|OMe|MeO|CO2Me|CO2Et|OH|HO|H|Cl|Br|F|CN|CH3|H3C)$/.test(lab.text)&&ends.some(v=>near(nodes[v])[0]<.5*cap)){const first=Math.min(...ends.map(v=>near(nodes[v])[0]));for(let i=ends.length-1;i>=0;i--){const d=near(nodes[ends[i]])[0];if(d>=.8*cap||d>=.5*cap&&first<.35*cap&&d>2*first)ends.splice(i,1)}}
    // (nor does one whose bond is the short dash between it and the letter beside it: the methyl that ends near the Me of an NMe)
    if(ends.length&&/^(Me|Et|Ph|Bn|CH3|H3C)$/.test(lab.text)){const gap=(b,m)=>Math.hypot(Math.max(b.x-m.x,0,m.x-b.x-b.w),Math.max(b.y-m.y,0,m.y-b.y-b.h)),mid=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
      if((t.blobs||[]).some(m=>m.box&&m.len<.9*cap&&m.len>.15*cap&&m.thick<.3*cap&&lab.boxes.some(b=>gap(b,m)<.6*cap&&t.labels.some(o=>/^(N|O|S|HN|NH)$/.test(o.text)&&o.boxes.some((c,k)=>{if(o.text[k]==='H'||gap(c,m)>.6*cap)return false;const P=mid(b),Q=mid(c),d=tdist(P,Q);return (m.len>1.8*m.thick?Math.abs(m.ux*(Q.x-P.x)+m.uy*(Q.y-P.y))/d>.85:d<2.3*cap)&&Math.abs((m.x-P.x)*(Q.y-P.y)-(m.y-P.y)*(Q.x-P.x))/d<.3*cap})))))
        for(let i=ends.length-1;i>=0;i--)if(near(nodes[ends[i]])[0]>=.4*cap)ends.splice(i,1)}
    // (an OH bound at its O takes no second line at its H: the methyl of another group that ends beside it)
    if(ends.length===2&&/^(OH|HO)$/.test(lab.text)&&lab.boxes.length===2){const k=ends.map(v=>lab.text[near(nodes[v])[1]]);if(k[0]!==k[1]&&near(nodes[ends[k.indexOf('O')]])[0]<.6*cap)ends.splice(k.indexOf('H'),1)}
    // (of two lines from one atom only the nearer one ends at the label: the methyl beside an OCH3)
    if(ends.length>1)for(let i=ends.length-1;i>=0;i--){const [w]=[...adj[ends[i]]];const W=nodes[w],e=nodes[ends[i]],
      // (not the two lines of a double bond)
      apart=n=>{const c=((n.x-W.x)*(e.x-W.x)+(n.y-W.y)*(e.y-W.y))/(Math.hypot(n.x-W.x,n.y-W.y)*Math.hypot(e.x-W.x,e.y-W.y)||1);return c<.9};
      if(ends.some((v,j)=>j!==i&&adj[v].has(w)&&apart(nodes[v])&&near(nodes[v])[0]<near(nodes[ends[i]])[0]))ends.splice(i,1)}
    const broadens=v=>{const [w]=[...adj[v]],P=nodes[v],Q=nodes[w],l=tdist(P,Q);if(!t.mask||l<.4*L)return false;const ux=(Q.x-P.x)/l,uy=(Q.y-P.y)/l,wide=d=>{let n=0;for(const s of [1,-1])for(let e=s>0?0:1;e<.25*L;e++){const x=Math.round(P.x+ux*d-uy*e*s),y=Math.round(P.y+uy*d+ux*e*s);if(x<0||y<0||x>=t.W||y>=t.H||!t.mask[y*t.W+x])break;n++}return n};
      const a=Math.max(wide(.12*L),wide(.18*L)),b=Math.min(wide(.65*l),wide(.75*l));return b>0&&a>=1.6*b};
    // (nor does an O with a line right at it take the end of one that stops well short of it in the open: the methyl on a wedge
    // beside a C=O; one that is broken by a bond in front of it goes on to the letter)
    if(ends.length>1&&lab.text==='O'&&ends.some(v=>near(nodes[v])[0]<.5*cap))for(let i=ends.length-1;i>=0;i--){const P=nodes[ends[i]],b=lab.boxes[0];if(near(P)[0]>=.9*cap&&broadens(ends[i])&&!crosses(P,{x:b.x+b.w/2,y:b.y+b.h/2}))ends.splice(i,1)}
    // (not an oxonium, a + or a circled + beside it)
    const plus=lab.text==='O'&&lab.boxes.length===1&&(t.blobs||[]).some(m=>{const q=m.box,b=lab.boxes[0];return q&&q.w>.3*cap&&q.w<.8*cap&&Math.abs(q.w-q.h)<.2*cap&&m.area<.62*q.w*q.h&&Math.hypot(m.x-b.x-b.w/2,m.y-b.y-b.h/2)<1.7*cap&&(m.x<b.x||m.x>b.x+b.w||m.y<b.y||m.y>b.y+b.h)});
    // (an O with both lines of its C=O right at it is full: the methyl of another group that ends beside it is no bond of it)
    if(ends.length>1&&!plus&&lab.text==='O'){const twin=v=>{const [w]=[...adj[v]],P=nodes[v],W=nodes[w],l=tdist(P,W)||1,ux=(W.x-P.x)/l,uy=(W.y-P.y)/l;return near(P)[0]<.5*cap&&[...seconds,...ends.filter(x=>x!==v).map(x=>[nodes[x],nodes[[...adj[x]][0]]])].some(([p,q])=>{const m=tdist(p,q)||1,off=e=>Math.abs((e.x-P.x)*uy-(e.y-P.y)*ux),al=e=>(e.x-P.x)*ux+(e.y-P.y)*uy;
        return m>.35*l&&Math.abs((q.x-p.x)*ux+(q.y-p.y)*uy)/m>.9&&Math.max(off(p),off(q))<.35*L&&Math.max(off(p),off(q))>.05*L&&Math.min(al(p),al(q))<.35*L&&Math.max(al(p),al(q))<1.15*l})};
      const full=ends.map(twin);if(full.some(x=>x))for(let i=ends.length-1;i>=0;i--)if(!full[i]&&near(nodes[ends[i]])[0]>.5*cap)ends.splice(i,1)}
    // (an O takes two bonds, the hashed ones that reach it among them: of more line ends the one that stops farthest from it, well
    // short of the letter, belongs to another atom)
    if(ends.length>1&&!plus&&/^[oO]$/.test(lab.text)&&lab.boxes.length===1){const b=lab.boxes[0],cx=b.x+b.w/2,cy=b.y+b.h/2;let rows=0;const seen=[];
      // (a dash across the way to the letter, two more behind it on the same line)
      for(const m of t.blobs||[]){if(!m.box||m.len>.8*cap||near(m)[0]>.45*cap)continue;const d=Math.hypot(m.x-cx,m.y-cy)||1,ux=(m.x-cx)/d,uy=(m.y-cy)/d;if(seen.some(([x,y])=>x*ux+y*uy>.85))continue;
        const row=(t.blobs||[]).filter(q=>q!==m&&q.box&&q.len<.8*cap&&(e=>e>d&&e<d+1.3*L)((q.x-cx)*ux+(q.y-cy)*uy)&&Math.abs((q.x-cx)*uy-(q.y-cy)*ux)<.15*cap);if(row.length>=2){rows++;seen.push([ux,uy])}}
      // (a short loose piece at the letter and the end beyond a crossing line that goes on from it in one direction are one bond)
      for(let i=ends.length-1;i>=0&&ends.length>2;i--){const v=ends[i],w=[...adj[v]][0];if(w===undefined||adj[w].size!==1||tdist(nodes[v],nodes[w])>.5*L)continue;const l=tdist(nodes[v],nodes[w])||1,ux=(nodes[w].x-nodes[v].x)/l,uy=(nodes[w].y-nodes[v].y)/l;
        if(ends.some(z=>{if(z===v||!adj[z].size)return false;const q=[...adj[z]][0],k=tdist(nodes[z],nodes[q])||1,X=nodes[z].x-nodes[w].x,Y=nodes[z].y-nodes[w].y,s=X*ux+Y*uy;
          return s>.08*L&&s<.6*L&&Math.abs(X*uy-Y*ux)<.12*L&&((nodes[q].x-nodes[z].x)*ux+(nodes[q].y-nodes[z].y)*uy)/k>.9}))ends.splice(i,1)}
      // (both lines of a double bond end at the O: it takes no other line)
      if(ends.length>2){const dir=v=>{const w=[...adj[v]][0],l=tdist(nodes[v],nodes[w])||1;return [(nodes[v].x-nodes[w].x)/l,(nodes[v].y-nodes[w].y)/l,l]};let two=null;
        for(const v of ends)for(const w of ends){if(v>=w||two||!adj[v].size||!adj[w].size)continue;const [a,b,l]=dir(v),[c,d,k]=dir(w),dx=nodes[w].x-nodes[v].x,dy=nodes[w].y-nodes[v].y;if(l>.4*L&&k>.4*L&&a*c+b*d>.985&&Math.abs(dx*b-dy*a)>.08*L&&Math.abs(dx*b-dy*a)<.32*L&&Math.abs(dx*a+dy*b)<.3*L)two=[v,w]}
        if(two)for(let i=ends.length-1;i>=0;i--)if(!two.includes(ends[i]))ends.splice(i,1)}
      // (its second line set aside already)
      if(ends.length>1){const v=ends.find(v=>{if(!adj[v].size)return false;const w=[...adj[v]][0],l=tdist(nodes[v],nodes[w])||1,ux=(nodes[v].x-nodes[w].x)/l,uy=(nodes[v].y-nodes[w].y)/l;return l>.4*L&&near(nodes[v])[0]<.6*cap&&seconds.some(q=>{const k=tdist(q[0],q[1])||1;if(k<.4*L||Math.abs((q[1].x-q[0].x)*ux+(q[1].y-q[0].y)*uy)/k<(q.fork?.92:.985))return false;
          return q.some(P=>{const dx=P.x-nodes[v].x,dy=P.y-nodes[v].y,off=Math.abs(dx*uy-dy*ux);return off>.08*L&&off<.32*L&&Math.abs(dx*ux+dy*uy)<.3*L})})});
        if(v!==undefined)for(let i=ends.length-1;i>=0;i--)if(ends[i]!==v)ends.splice(i,1)}
      const room=Math.max(0,2-rows);
      while(ends.length>room&&ends.length>1){const o=ends.map(v=>near(nodes[v])[0]),i=o.indexOf(Math.max(...o)),rest=o.filter((_,j)=>j!==i);if(o[i]<.35*cap||o[i]<Math.max(...rest)+.12*cap)break;ends.splice(i,1)}}
    if(!ends.length)continue;
    // o and O differ only in size: a label made of O and H alone is read as O (OH, HO)
    const text=lab.lead?lab.text:/^[oOH]+$/.test(lab.text)?lab.text.toUpperCase():labelFix(lab.text),heavy=[...text].map((ch,k)=>'ONSPFBIC'.includes(ch)?k:-1).filter(k=>k>=0);
    const ks=ends.map(v=>near(nodes[v])[1]),touch=text[ks[0]];
    // in a short label the atom sits on the letter the line touches when that letter is an atom (the C of NC), else on the
    // first atom letter of the label
    // (H3CO and H3CO2C are bound at their last letter)
    const k=/^H[3Ss]CO(2C)?$/.test(text)&&lab.boxes.length===text.length&&ks.every(q=>q>1)?text.length-1:heavy.length?(ends.length===1&&text.length<=3&&heavy.includes(ks[0])&&!/[a-z]/.test(text[ks[0]+1]||'')?ks[0]:heavy[0]):ks.sort((a,b)=>ks.filter(x=>x===b).length-ks.filter(x=>x===a).length)[0];
    // (an element of two letters: Cl, Br, Si, Se, Sn and the metals of complexes; not Ni or Co, which a NiPr2 or a CO
    // read in small type would give)
    let el=heavy.length?text[k]:null;if(el&&/^(Cl|Br|Si|Se|Sn|Ge|Lr|Rf|Db|Ca|Zn|Cu|Fe|Pd|Pt|Ru|Rh|Ir|Mg|Al|Sb|As|Te|Hg|Ag|Au|Mn|Cr|Ti|Zr|Ga|Bi|Pb|Os|Cd)$/.test(text.slice(k,k+2))&&!/[a-z]/.test(text[k+2]||''))el=text.slice(k,k+2);
    // (the other metals only where the symbol is the whole label, with or without its charge: NiPr is an N with a propyl group)
    {const m=/^([A-Z][a-z])(?:[0-9]*[+-]?)$/.exec(text);if(m&&TRACE_METAL.test(m[1]))el=m[1]}
    const b=lab.boxes[k]||lab.boxes[0];nodes.push({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',el,text,touch,lab,from:ends.map(v=>[...adj[v]][0])});adj.push(new Set());alive.push(true);
    const id=nodes.length-1;
    // where each line actually ends at the label: the bond style is read along the line, not toward the letter centre
    nodes[id].tips=new Map();
    // (a line that crosses another bond on its way to the letter passes behind it: a methyl drawn behind a ring bond)
    for(const v of ends){const [w]=[...adj[v]];nodes[id].tips.set(w,{x:nodes[v].x,y:nodes[v].y});
      const back=crosses(nodes[v],{x:b.x+b.w/2,y:b.y+b.h/2});del(v);link(id,w);if(back)behind.push([w,id])}
  }
  // A bond that passes behind a group (the ester C-O behind the OMOM of a sugar): two lines reach the letters of a group from
  // opposite sides, in line with each other and clear of the atom letter of the group, which has a bond of its own.
  for(const id of live()){const n=nodes[id];if(n.kind!=='label'||!/^O[A-Z]|[A-Z]O$/.test(n.text||'')||n.lab.boxes.length!==n.lab.text.length||n.lab.boxes.length<3||adj[id].size<3)continue;
    const ns=[...adj[id]],c={x:n.x,y:n.y};let hit=null;
    for(const a of ns)for(const b of ns){if(a>=b||hit||adj[a].has(b))continue;const P=n.tips.get(a)||nodes[a],Q=n.tips.get(b)||nodes[b],A=nodes[a],B=nodes[b],d=tdist(A,B),ux=(B.x-A.x)/d,uy=(B.y-A.y)/d;if(d<L||d>3*L)continue;
      const off=e=>Math.abs((e.x-A.x)*uy-(e.y-A.y)*ux),s=e=>(e.x-A.x)*ux+(e.y-A.y)*uy;
      // (the piece between the group and the letter it leads to, too short to have stayed a line)
      const piece=()=>[a,b].some(z=>nodes[z].kind==='label'&&!n.tips.has(z))&&(t.blobs||[]).some(m=>m.len>.3*cap&&m.len>2*m.thick&&Math.abs(m.ux*ux+m.uy*uy)>.97&&off(m)<.1*L&&s(m)>.2*d&&s(m)<.95*d);
      if(off(P)>.1*L||off(Q)>.1*L||s(P)>=s(Q)||s(Q)-s(P)>1.9*cap&&!piece()||off(c)<.75*cap||s(P)<.3*L&&nodes[a].kind==='pt'||d-s(Q)<.3*L&&nodes[b].kind==='pt')continue;hit=[a,b]}
    if(hit){const [a,b]=hit;adj[id].delete(a);adj[a].delete(id);adj[id].delete(b);adj[b].delete(id);link(a,b);behind.push([a,b])}}
  // A bond between two labels set close together (R and N, Me and N) is a short dash in the gap between the two letters. One of the
  // labels has its place in the structure, the other has no bond yet.
  function labelDashes(){
    for(const m of t.blobs||[]){if(!m.box||m.len>.9*cap||m.len<.1*cap||m.thick>.3*cap)continue;const round=m.len<.25*cap;
      const gap=b=>Math.hypot(Math.max(b.x-m.x,0,m.x-b.x-b.w),Math.max(b.y-m.y,0,m.y-b.y-b.h)),near=[];
      for(const l of t.labels){if(l.circle||l.text==='O'&&l.boxes.length===1&&(b=>{const x=Math.round(b.x+b.w/2),y=Math.round(b.y+b.h/2);return t.weak&&t.weak[y*t.W+x]&&t.weak[y*t.W+x+Math.round(.15*b.w)]&&t.weak[y*t.W+x-Math.round(.15*b.w)]})(l.boxes[0]))continue;let best=null;const co=/^(CO|OC)$/.test(l.text)&&l.boxes.length===2;const aim=co?l.boxes.map((b,k)=>[gap(b)<(l.text[k]==='C'?1:.75)*cap?Math.abs((b.x+b.w/2-m.x)*m.uy-(b.y+b.h/2-m.y)*m.ux):1e9,k]).sort((p,q)=>p[0]-q[0])[0][1]:-1;l.boxes.forEach((b,k)=>{const d=gap(b);if(co&&k!==aim)return;if(d<(co?1:.75)*cap&&(/[A-Z]/.test(l.text[k]||'')||!k&&/^s[lI1i]R/.test(l.text)||k===l.boxes.length-1&&k===l.text.length-1&&/^(Dipp|Mes|Ph|Bn|Ts|[ins]-?Pr|[tsn]-?Bu)$/.test(l.text))&&(!best||d<best.d))best={l,b,k,d}});if(best)near.push(best)}
      if(near.length!==2)continue;const [p,q]=near,
        // (Ge, Si: the bond points at the middle of the two letters)
        mid=e=>/^(Ge|Si|Sn)$/i.test(e.l.text)&&e.l.boxes.length===2?{x:(e.l.boxes[0].x+e.l.boxes[1].x+e.l.boxes[1].w)/2,y:e.b.y+e.b.h/2}:{x:e.b.x+e.b.w/2,y:e.b.y+e.b.h/2},mids=e=>/^(i-?Pr|t-?Bu|s-?Bu|n-?Bu)$/.test(e.l.text)&&e.l.boxes.length===e.l.text.length?[mid(e),...e.l.boxes.map(b=>({x:b.x+b.w/2,y:b.y+b.h/2}))]:/^(Ge|Si|Sn)$/i.test(e.l.text)&&e.l.boxes.length===2?[mid(e),...e.l.boxes.map(b=>({x:b.x+b.w/2,y:b.y+b.h/2}))]:[mid(e)];
      // (beside a group of several letters, iPr, the dash may point at the letter next to it)
      let P=mid(p),Q=mid(q);{const out=(A,B)=>Math.abs((m.x-A.x)*(B.y-A.y)-(m.y-A.y)*(B.x-A.x))/(tdist(A,B)||1);let o=out(P,Q);if(o>.2*cap&&!round)for(const A of mids(p))for(const B of mids(q)){const dx=B.x-A.x,dy=B.y-A.y;if(out(A,B)<Math.min(o,.12*cap)&&Math.abs(m.ux*dx+m.uy*dy)>.93*Math.hypot(dx,dy)){o=out(A,B);P=A;Q=B}}}
      const d=tdist(P,Q);if(d>([p,q].some(e=>e.l.boxes.length===2)?1.5:1.3)*L)continue;
      const ux=(Q.x-P.x)/d,uy=(Q.y-P.y)/d,e=(m.x-P.x)*ux+(m.y-P.y)*uy;if(e<.25*d||e>.75*d||Math.abs((m.x-P.x)*uy-(m.y-P.y)*ux)>.2*cap||!round&&Math.abs(m.ux*ux+m.uy*uy)<.85)continue;
      const id=x=>nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===x.l),a=id(p),b=id(q);
      // (both have bonds already: the O or N of a ring and the CH2 written beside it, O-CH2, each short of a bond)
      if(a>=0&&b>=0&&!round&&!adj[a].has(b)&&adj[a].size===1&&adj[b].size===1){const T=[a,b].map(i=>nodes[i].text);
        if(T.some(x=>/^(O|NH?|HN)$/.test(x))&&T.some(x=>/^(CH2?|H2?C|CO|OC)$/.test(x))){link(a,b);continue}}
      // (two N of a ring, each with the group written after it, NR over NR)
      if(a>=0&&b>=0&&!round&&!adj[a].has(b)&&adj[a].size===1&&adj[b].size===1&&[p,q].every(e=>e.l.text[e.k]==='N')&&[a,b].every(i=>/^(N(R|Me|Et|Bn|Ph|Ts|Ac|Boc|Cbz)|(R|Me|Et|Bn|Ph|Ts|Ac|Boc|Cbz)N)$/.test(labelFix(nodes[i].text)))){link(a,b);continue}
      // (a ring of Si and N, or Si and O, drawn small: both have their other bonds)
      if(a>=0&&b>=0&&!round&&!adj[a].has(b)){const most={Si:4,Ge:4,Sn:4,N:3,O:2,C:4},T=[a,b].map(i=>labelFix(nodes[i].text));
        if(T.some(x=>/^(Si|Ge|Sn)$/.test(x))&&T.every(x=>most[x])&&[a,b].every((i,k)=>adj[i].size<most[T[k]])){link(a,b);continue}}
      if((a<0)===(b<0)||!/^(N|O|S|P|C|B|Si|Ge|Sn)$/.test(nodes[a<0?b:a].text)||!labelFormula(labelFix((a<0?p:q).l.text))&&!/^([Ss][lI1i]R3?|R3?[Ss][lI1i])$/.test((a<0?p:q).l.text))continue;
      const f=a<0?p:q,F=a<0?P:Q,o=a<0?b:a,text=labelFix(f.l.text);if(text==='H'&&!/^(N|O)$/.test(nodes[o].text))continue;
      nodes.push({...F,kind:'label',el:'ONSPFBIC'.includes(text[f.k])&&!genericLabel(text)?text[f.k]:null,text,touch:text[f.k],lab:f.l,from:[o],tips:new Map([[o,{x:m.x,y:m.y}]])});adj.push(new Set());alive.push(true);link(nodes.length-1,o)}}
  // The bond between an O and its group (O-Ac) that passes behind a line of the drawing: the letters stand on both sides of that
  // line, and of the bond a short piece shows beside one of them, in line with both. The O has its other bond.
  function labelsBehind(){
    for(const l of t.labels){if(l.boxes.length<2||nodes.some((n,i)=>alive[i]&&n.lab===l))continue;const text=labelFix(l.text);if(!/^(Me|Et|Ac|Bz|Bn|Ph|Ts|Ms|Tf|Piv|TBS|TES|TMS|TIPS|TBDPS|MOM|PMB|SEM|THP|Boc)$/.test(text)||!labelFormula(text))continue;let best=null;
      for(const b of [l.boxes[0],l.boxes[l.boxes.length-1]])for(const o of live()){const n=nodes[o];if(n.kind!=='label'||n.text!=='O'||adj[o].size!==1||n.lab?.boxes.length!==1)continue;const c=n.lab.boxes[0],P={x:c.x+c.w/2,y:c.y+c.h/2},Q={x:b.x+b.w/2,y:b.y+b.h/2},d=tdist(P,Q);
        if(d>1.4*L||d<.8*cap||best&&best.d<=d||!crosses(P,Q))continue;const ux=(Q.x-P.x)/d,uy=(Q.y-P.y)/d;
        const m=(t.blobs||[]).find(m=>{if(m.len>.7*cap||m.len<.1*cap||m.thick>.35*cap)return false;const e=(m.x-P.x)*ux+(m.y-P.y)*uy;return e>.3*d&&e<.9*d&&Math.abs((m.x-P.x)*uy-(m.y-P.y)*ux)<.22*cap&&(m.len<.25*cap||Math.abs(m.ux*ux+m.uy*uy)>.8)});if(m)best={d,o,Q,m,k:l.boxes.indexOf(b)}}
      if(!best)continue;nodes.push({...best.Q,kind:'label',el:null,text,touch:text[best.k],lab:l,from:[best.o],tips:new Map([[best.o,{x:best.m.x,y:best.m.y}]])});adj.push(new Set());alive.push(true);link(nodes.length-1,best.o);behind.push([best.o,nodes.length-1])}
    // (the bond of an H at a ring atom behind a line: one short piece beside the H, along the way to a corner beyond that line)
    for(const l of t.labels){if(l.text!=='H'||l.boxes.length!==1||nodes.some((n,i)=>alive[i]&&n.lab===l))continue;const b=l.boxes[0],Q={x:b.x+b.w/2,y:b.y+b.h/2};let best=null;
      if((t.blobs||[]).filter(m=>m.len<.7*cap&&Math.hypot(m.x-Q.x,m.y-Q.y)<L&&Math.abs(m.x-Q.x)>.3*b.w).length!==1)continue;
      for(const o of live()){const n=nodes[o],d=tdist(n,Q);if(n.kind!=='pt'||adj[o].size<2||adj[o].size>3||d>1.7*L||d<.9*L||best&&best.d<=d||!crosses(n,Q))continue;const ux=(Q.x-n.x)/d,uy=(Q.y-n.y)/d;
        const m=(t.blobs||[]).find(m=>{if(m.len>.7*cap||m.len<.2*cap||m.len<1.4*m.thick||m.thick>.3*cap)return false;const e=(m.x-n.x)*ux+(m.y-n.y)*uy;return e>.35*d&&e<.9*d&&Math.abs((m.x-n.x)*uy-(m.y-n.y)*ux)<.2*cap&&Math.abs(m.ux*ux+m.uy*uy)>.9});if(m)best={d,o,m}}
      if(!best)continue;nodes.push({...Q,kind:'label',el:'H',text:'H',touch:'H',lab:l,from:[best.o],tips:new Map([[best.o,{x:best.m.x,y:best.m.y}]])});adj.push(new Set());alive.push(true);link(nodes.length-1,best.o);behind.push([best.o,nodes.length-1])}}
  // The bond to an R whose raised number stands almost at the ring corner (R3 written to the left of its bond) is only a speck or
  // nothing: an R without a bond, and a corner with two bonds that points away from its ring right at the number and the R.
  function indexTouch(){
    for(const l of t.labels){if(l.text!=='R'||l.boxes.length!==1||nodes.some((n,i)=>alive[i]&&n.lab===l))continue;const b=l.boxes[0],Q={x:b.x+b.w/2,y:b.y+b.h/2},hit=[];
      const num=(t.blobs||[]).map(m=>m.box).find(q=>q&&q.h>.4*cap&&q.h<.95*b.h&&q.w<.8*cap&&q.x-b.x-b.w>-.1*cap&&q.x-b.x-b.w<.35*cap&&q.y<b.y+.1*b.h&&q.y+q.h>b.y);if(!num)continue;
      for(const o of live()){const n=nodes[o];if(n.kind!=='pt'||adj[o].size!==2)continue;const g=Math.hypot(Math.max(num.x-n.x,0,n.x-num.x-num.w),Math.max(num.y-n.y,0,n.y-num.y-num.h));if(g>.5*cap)continue;
        let ox=0,oy=0;for(const w of adj[o]){const d=tdist(n,nodes[w])||1;ox-=(nodes[w].x-n.x)/d;oy-=(nodes[w].y-n.y)/d}const ol=Math.hypot(ox,oy),d=tdist(n,Q);if(ol<.5||d>1.2*L||((Q.x-n.x)*ox+(Q.y-n.y)*oy)/d/ol<.92)continue;hit.push(o)}
      if(hit.length!==1)continue;const o=hit[0];nodes.push({...Q,kind:'label',el:null,text:labelFix(l.text),touch:'R',lab:l,from:[o],tips:new Map([[o,{x:nodes[o].x,y:nodes[o].y}]])});adj.push(new Set());alive.push(true);link(nodes.length-1,o)}}
  // A ring drawn at a slant (the pyridine of a complex seen from the side): the short bond from its last atom to the N hardly
  // shows between the corner and the letter. An N with one bond, and a line end five bonds on right beside the letter, close a
  // six-membered ring. (The inner line of the double bond at that corner may hang on it: it goes to the second lines.)
  function closeRings(){
    for(const lab of t.labels){if(lab.text!=='N'||lab.boxes.length!==1)continue;const b=lab.boxes[0],id=nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===lab);
      if(id<0||adj[id].size!==1)continue;const gap=p=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h));
      const far=new Map([[id,0]]),st=[id];for(const v of st)for(const w of adj[v])if(!far.has(w)){far.set(w,far.get(v)+1);st.push(w)}
      const leaf=(v,w)=>adj[w].size===1&&nodes[w].kind==='pt'&&tdist(nodes[v],nodes[w])<.8*L;
      const at=[...far].filter(([v,d])=>d===5&&nodes[v].kind==='pt'&&gap(nodes[v])<.7*cap&&(adj[v].size===1||adj[v].size===2&&[...adj[v]].some(w=>far.get(w)===6&&leaf(v,w)))).map(([v])=>v);
      if(at.length!==1)continue;const v=at[0];
      for(const w of [...adj[v]])if(far.get(w)===6){seconds.push([{x:nodes[v].x,y:nodes[v].y},{x:nodes[w].x,y:nodes[w].y}]);del(w)}
      nodes[id].from=[...(nodes[id].from||[]),v];link(id,v);(nodes[id].closed??=new Set()).add(v)}}
  // The bonds of a metal to the letters around it are short: a dash, two or three marks of a hashed bond or a small wedge in the
  // gap between the two labels. Each mark belongs to the letter whose line from the metal runs through it. Returns
  // {m, x: the nodes of the metal and the other label, kind: line, hash or wedge, narrow, seg: the gap, marks}.
  function metalBonds(){
    const out=[];if(!t.weak)return out;
    const gapTo=(bs,p)=>Math.min(...bs.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))));
    const nodeFor=(lab,k)=>{let i=nodes.findIndex((n,v)=>alive[v]&&n.kind==='label'&&n.lab===lab);if(i<0){const b=lab.boxes[k];nodes.push({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',el:lab.text[k],text:lab.text,touch:lab.text[k],lab,from:[]});adj.push(new Set());alive.push(true);i=nodes.length-1}return i};
    for(const lab of t.labels){if(!TRACE_METAL.test(lab.text))continue;
      const bs=lab.boxes,x0=Math.min(...bs.map(b=>b.x)),x1=Math.max(...bs.map(b=>b.x+b.w)),y0=Math.min(...bs.map(b=>b.y)),y1=Math.max(...bs.map(b=>b.y+b.h)),M={x:(x0+x1)/2,y:(y0+y1)/2},to=[];
      for(const o of t.labels){if(o===lab||TRACE_METAL.test(o.text))continue;const k=pSub(o.text)&&/P$/.test(o.text)&&o.boxes.length===o.text.length?o.text.length-1:[...o.text].findIndex(ch=>'ONSPFBIC'.includes(ch)),b=o.boxes[Math.max(0,k)];if(k<0||b.h<.7*cap)continue;
        const P={x:b.x+b.w/2,y:b.y+b.h/2},d=tdist(M,P);if(d>2*L)continue;
        const ux=(P.x-M.x)/d,uy=(P.y-M.y)/d,out=(l,e,s)=>{let q=e;while(q<d&&q>0&&gapTo(l,{x:M.x+ux*q,y:M.y+uy*q})<1)q+=s;return q},lo=out(bs,1,1),hi=out(o.boxes,d-1,-1);
        if(hi-lo>=.1*L)to.push({o,k,ux,uy,lo,hi,marks:[]})}
      for(const m of t.blobs||[]){if(m.len>.6*L)continue;let best=null;for(const e of to){const al=(m.x-M.x)*e.ux+(m.y-M.y)*e.uy,off=Math.abs((m.x-M.x)*e.uy-(m.y-M.y)*e.ux);
          if(al>e.lo-.1*L&&al<e.hi+.1*L&&off<.14*L&&(!best||off<best.off))best={e,off,al}}
        if(best)best.e.marks.push({m,al:best.al})}
      for(const e of to){if(!e.marks.length)continue;
        const m=nodeFor(lab,0),x=nodeFor(e.o,e.k),n=e.hi-e.lo,at=u=>({x:M.x+e.ux*u,y:M.y+e.uy*u}),seg=[at(e.lo),at(e.hi)];nodes[m].x=M.x;nodes[m].y=M.y;link(m,x);
        // one mark: a plain line, or a wedge when it is much wider than a line, wider toward one end
        // (its own ink, not that of the letters beside it: the 0 of Pd(0))
        const own=(X,Y)=>e.marks.some(({m:{box:b}})=>!b||X>=b.x-1&&X<=b.x+b.w+1&&Y>=b.y-1&&Y<=b.y+b.h+1);
        const w=u=>{const p=at(u);let c=0;for(let q=-Math.round(.2*L);q<=.2*L;q++){const X=Math.round(p.x-e.uy*q),Y=Math.round(p.y+e.ux*q);if(own(X,Y)&&t.weak[Y*t.W+X])c++}return c};
        const us=[];for(let u=e.lo+1;u<e.hi;u++)if(w(u))us.push(u);const wa=us.length?w(us[us.length*.2|0]):0,wb=us.length?w(us[us.length*.8|0]):0;
        // (dashes that lie along the bond: a bond drawn dashed)
        const along=e.marks.length>=2&&e.marks.every(({m})=>m.len>1.25*m.thick&&m.ux!==undefined&&Math.abs(m.ux*e.ux+m.uy*e.uy)>.9);
        // (a slim wedge, half again as wide at one end, also when its tip stands apart from the rest)
        const slim=Math.max(wa,wb)>.11*L&&Math.abs(wa-wb)>.045*L&&Math.max(wa,wb)>1.5*Math.min(wa,wb)&&(e.marks.length<2||along&&e.marks.length===2);
        const kind=slim?'wedge':along?'dash':e.marks.length>=2?'hash':Math.max(wa,wb)>.14*L&&Math.abs(wa-wb)>.05*L?'wedge':'line';
        out.push({m,x,kind,narrow:kind==='wedge'&&wa>wb?x:m,seg,marks:e.marks.map(q=>q.m)})}}
    return out}
  shortBonds();paleBonds();
  // bridges (a straight bridge over a line drawn across the gap is a bond behind another one, drawn with a white gap)
  for(;;){
    let best=null;
    const ends=live().filter(v=>nodes[v].kind==='pt'&&adj[v].size===1);
    const dir=v=>{const [w]=[...adj[v]],dx=nodes[v].x-nodes[w].x,dy=nodes[v].y-nodes[w].y,n=Math.hypot(dx,dy)+1e-9;return [dx/n,dy/n,w]};
    // (the free end of a C=CH2: both of its lines end there side by side, equally long; it goes on to nothing)
    const done2=(p,w)=>seconds.some(([A,B])=>{const P=nodes[p],W=nodes[w],l=tdist(P,W);if(l<.6*L)return false;const ux=(P.x-W.x)/l,uy=(P.y-W.y)/l,al=Z=>(Z.x-W.x)*ux+(Z.y-W.y)*uy,off=Z=>Math.abs((Z.x-W.x)*uy-(Z.y-W.y)*ux),hi=Math.max(al(A),al(B)),lo=Math.min(al(A),al(B));
      return Math.abs(hi-l)<.07*L&&Math.abs(lo)<.15*L&&[A,B].every(Z=>off(Z)>.05*L&&off(Z)<.32*L)});
    for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){
      const p=ends[i],q=ends[j],P=nodes[p],Q=nodes[q],gap=tdist(P,Q);if(gap>.9*L||gap<1e-6)continue;
      const [px,py,np]=dir(p),[qx,qy,nq]=dir(q),ux=(Q.x-P.x)/gap,uy=(Q.y-P.y)/gap;
      let cost,X=null;
      if(px*ux+py*uy>.94&&-(qx*ux+qy*uy)>.94)cost=gap;
      else{
        const det=px*(-qy)-(-qx)*py;if(Math.abs(det)<1e-3)continue;
        if(done2(p,np)||done2(q,nq))continue;
        const rx=Q.x-P.x,ry=Q.y-P.y,t0=(rx*(-qy)-(-qx)*ry)/det,t1=(px*ry-py*rx)/det;
        if(t0<=0||t1<=0||t0>.7*L||t1>.7*L)continue;
        X={x:P.x+t0*px,y:P.y+t0*py};if(tangle(nodes[np],X,nodes[nq])<95)continue;
        // (nor a corner that makes the line to a letter much longer than a bond: the methyl above an N, another methyl ending beside it)
        if(nodes[np].kind==='label'&&tdist(nodes[np],X)>1.5*L||nodes[nq].kind==='label'&&tdist(nodes[nq],X)>1.5*L)continue;cost=t0+t1+.2*L;
      }
      if(!best||cost<best.cost)best={cost,p,q,X,np,nq};
    }
    for(const p of ends){
      const [px,py,np]=dir(p),P=nodes[p];
      // (a line about as long as a bond that ends in front of another atom with clear paper between them is a methyl: two chains set close
      // together, one above the other)
      // (only a line of the structure itself: a side chain that would be left standing alone belongs to the atom it points at)
      const own=new Set([p]);{const st=[p];while(st.length)for(const j of adj[st.pop()])if(!own.has(j)){own.add(j);st.push(j)}}
      const whole=nodes[np].kind==='pt'&&tdist(P,nodes[np])>.72*L&&own.size>.5*live().length,apart=Q=>{if(!whole)return false;const d=tdist(P,Q);let n=0;for(let e=0;e<=d;e++){const x=Math.round(P.x+(Q.x-P.x)*e/d),y=Math.round(P.y+(Q.y-P.y)*e/d);if(!t.weak?.[y*t.W+x])n++}return !!t.weak&&n>.13*L};
      for(const q of live()){
        if(q===p||q===np||nodes[q].kind!=='pt'||adj[np].has(q))continue;
        const vx=nodes[q].x-P.x,vy=nodes[q].y-P.y,tt=vx*px+vy*py,perp=Math.abs(px*vy-py*vx);
        // the joined line must stay a bond length: a short end pointing across a ring at an atom is a methyl, not a break
        // (from a label the line is measured from the middle of the letter, a little longer)
        if(tt>0&&tt<.7*L&&perp<.2*L&&tdist(nodes[np],nodes[q])<(nodes[np].kind==='label'?1.45:1.3)*L){if(apart(nodes[q]))continue;const cost=tt+perp+.1*L;if(!best||cost<best.cost)best={cost,p,q,node:true,np}}
      }
    }
    if(!best)break;
    if(best.node){del(best.p);link(best.np,best.q);continue}
    del(best.p);del(best.q);
    if(!best.X){if(crosses(nodes[best.p],nodes[best.q]))behind.push([best.np,best.nq]);link(best.np,best.nq)}
    else{nodes.push({x:best.X.x,y:best.X.y,kind:'pt'});adj.push(new Set());alive.push(true);const id=nodes.length-1;link(best.np,id);link(id,best.nq)}
  }
  for(const c of under)for(const v of live())for(const w of adj[v]){if(w<v)continue;const A=nodes[v],B=nodes[w],l=tdist(A,B)||1,dx=(B.x-A.x)/l,dy=(B.y-A.y)/l,on=(c.x-A.x)*dx+(c.y-A.y)*dy;
    if(on>0&&on<l&&Math.abs((c.x-A.x)*dy-(c.y-A.y)*dx)<.12*L&&Math.abs(dx*c.ux+dy*c.uy)>.85&&!behind.some(b=>b.includes(v)&&b.includes(w)))behind.push([v,w])}
  // a loose end lying on another line from the same atom to a point (the near piece of a line drawn behind another bond,
  // after the line was joined whole) is not a bond of its own (a line to a label runs to the label's middle, not along its ink)
  for(const p of live()){if(nodes[p].kind!=='pt'||adj[p].size!==1)continue;const [v]=[...adj[p]],P=nodes[p],V=nodes[v];
    if([...adj[v]].some(w=>{if(w===p||nodes[w].kind!=='pt')return false;const W=nodes[w],vx=W.x-V.x,vy=W.y-V.y,l=Math.hypot(vx,vy)||1,
      u=((P.x-V.x)*vx+(P.y-V.y)*vy)/l;return u>0&&u<l-.1*L&&Math.abs((P.x-V.x)*vy-(P.y-V.y)*vx)/l<.1*L}))del(p)}
  // two line ends at the same place (a bond and the far piece of a bond drawn behind another, joined at the atom) are one atom
  for(const v of live()){if(nodes[v].kind!=='pt'||adj[v].size!==1)continue;
    const w=live().find(u=>u!==v&&nodes[u].kind==='pt'&&adj[u].size===1&&tdist(nodes[u],nodes[v])<.08*L&&![...adj[u]].some(x=>adj[v].has(x)));
    if(w!==undefined){const [x]=[...adj[w]];del(w);link(v,x)}}
  // two junctions joined by a piece far shorter than any bond (a line that meets a bond just short of its atom: the tip of a
  // wedge to that atom, traced to the line beside it) are one atom, at the junction with more bonds
  for(let more=true;more;){more=false;
    for(const v of live()){if(nodes[v].kind!=='pt'||adj[v].size<3)continue;
      const b=[...adj[v]].find(w=>nodes[w].kind==='pt'&&adj[w].size>=3&&tdist(nodes[v],nodes[w])<.3*L);if(b===undefined)continue;
      const others=[...adj[v]].filter(w=>w!==b);if(others.some(w=>adj[b].has(w))||others.length+adj[b].size-1>4)continue;
      const [keep,go]=adj[b].size>=adj[v].size?[b,v]:[v,b];const rest=[...adj[go]].filter(w=>w!==keep);del(go);rest.forEach(w=>link(keep,w));more=true;break}}
  // a short stroke on its own beside a label (the 2 of NH2 read as a line) is not part of the structure
  {const seen=new Set();
    for(let i=0;i<nodes.length;i++){if(!alive[i]||seen.has(i))continue;const comp=[i];seen.add(i);
      for(let k=0;k<comp.length;k++)for(const j of adj[comp[k]])if(alive[j]&&!seen.has(j)){seen.add(j);comp.push(j)}
      if(comp.length>3||comp.some(j=>nodes[j].kind==='label'))continue;
      const xs=comp.map(j=>nodes[j].x),ys=comp.map(j=>nodes[j].y);if(Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))>.9*cap)continue;
      const cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
      const near=(t.labels||[]).some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-cx,0,cx-b.x-b.w),Math.max(b.y-cy,0,cy-b.y-b.h))<.8*cap));
      if(near)comp.forEach(j=>{alive[j]=false;for(const o of adj[j])adj[o].delete(j);adj[j].clear()})}}
  // the bond to an H drawn straight through a thick bond at the front of a ring, without a gap: the crossing is no atom. Both lines
  // run on straight there, one of them thick on both sides, no longer over the crossing than a bond, the other one thin to the letter
  // (also a thin bond of the ring behind that passes under a thick front bond: one of the four arms is far shorter than a bond)
  for(const c of live()){if(nodes[c].kind!=='pt'||adj[c].size!==4||!t.weak)continue;const C=nodes[c],nb=[...adj[c]];let h=nb.find(w=>nodes[w].kind==='label'&&/^[HD]$/.test(nodes[w].text||''));const thin=h===undefined;
    if(thin){if(nb.some(w=>nodes[w].kind!=='pt'||adj[w].size<2))continue;h=nb.reduce((b,w)=>tdist(nodes[w],C)<tdist(nodes[b],C)?w:b,nb[0]);if(tdist(nodes[h],C)>.5*L)continue}
    const turn=(a,b)=>{const p=nodes[a],q=nodes[b],d=((p.x-C.x)*(q.x-C.x)+(p.y-C.y)*(q.y-C.y))/((tdist(p,C)||1)*(tdist(q,C)||1));return Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI};
    const up=nb.find(w=>w!==h&&turn(w,h)>165);if(up===undefined||nodes[up].kind!=='pt')continue;const [p,q]=nb.filter(w=>w!==h&&w!==up);if(nodes[p].kind!=='pt'||nodes[q].kind!=='pt'||turn(p,q)<(thin?168:160)||tdist(nodes[p],nodes[q])>(thin?2.2:1.65)*L||thin&&tdist(nodes[up],nodes[h])>1.8*L)continue;
    const wide=w=>{const P=nodes[w],l=tdist(P,C)||1,ux=(P.x-C.x)/l,uy=(P.y-C.y)/l,ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]},v=[];
      for(const k of [.35,.5,.65]){const x=C.x+ux*k*l,y=C.y+uy*k*l;let n=ink(x,y)?1:0;for(const sg of [1,-1])for(let d=1;d<.3*L&&ink(x-sg*uy*d,y+sg*ux*d);d++)n++;v.push(n)}return v.sort((x,y)=>x-y)[1]};
    if(Math.min(wide(p),wide(q))<(thin?1.8:1.6)*Math.max(wide(up),wide(h)))continue;
    const from=nodes[h].from?.map(v=>v===c?up:v);del(c);link(p,q);link(up,h);if(from)nodes[h].from=from;if(nodes[h].tips?.has(c)){nodes[h].tips.set(up,nodes[h].tips.get(c));nodes[h].tips.delete(c)}behind.push([up,h,true])}
  // where a thin bond meets the end of a thick bar at a slant, the two run together a little below the corner: that place is the corner
  if(t.weak)for(const c of live()){if(nodes[c].kind!=='pt'||adj[c].size!==3)continue;const C=nodes[c],nb=[...adj[c]],b=nb.find(w=>nodes[w].kind==='pt'&&adj[w].size===2&&tdist(nodes[w],C)<.42*L);if(b===undefined)continue;
    const bar=nb.find(w=>w!==b&&tangle(nodes[b],C,nodes[w])>165),thin=nb.find(w=>w!==b&&w!==bar);if(bar===undefined||nodes[bar].kind!=='pt'||nodes[thin].kind!=='pt'||tdist(nodes[bar],C)<.6*L||[...adj[b]].some(x=>adj[thin].has(x)&&x!==c))continue;
    const wide=w=>{const P=nodes[w],l=tdist(P,C)||1,ux=(P.x-C.x)/l,uy=(P.y-C.y)/l,ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]},v=[];
      for(const k of [.4,.5,.6]){const x=C.x+ux*k*l,y=C.y+uy*k*l;let n=ink(x,y)?1:0;for(const g of [1,-1])for(let d=1;d<.3*L&&ink(x-g*uy*d,y+g*ux*d);d++)n++;v.push(n)}return v.sort((x,y)=>x-y)[1]};
    if(wide(bar)<1.8*wide(thin)||tangle(nodes[thin],C,nodes[bar])>90)continue;del(c);link(b,bar);link(b,thin)}
  // two bonds that leave an atom at a small angle, one of them a wedge, run together near it: the place where they part is no atom
  for(const v of live()){if(nodes[v].kind==='label'||adj[v].size!==3)continue;for(const c of adj[v]){if(nodes[c].kind==='label'||adj[c].size<3||tdist(nodes[v],nodes[c])>.55*L)continue;
      const [a,b]=[...adj[v]].filter(x=>x!==c);if(tdist(nodes[a],nodes[v])<.35*L||tdist(nodes[b],nodes[v])<.35*L||tangle(nodes[a],nodes[v],nodes[b])>38||tangle(nodes[a],nodes[v],nodes[c])<152||tangle(nodes[b],nodes[v],nodes[c])<152||adj[c].has(a)||adj[c].has(b)||tdist(nodes[a],nodes[c])>2.3*L||tdist(nodes[b],nodes[c])>2.3*L)continue;
      del(v);link(a,c);link(b,c);break}}
  closeRings();labelDashes();labelsBehind();indexTouch();
  // (a carbonyl group written as a C with its O right above or below it, no line between the letters: C=O)
  {const at=l=>nodes.findIndex((n,i)=>alive[i]&&n.kind==='label'&&n.lab===l);for(const c of t.labels){if(c.text!=='C'||c.dot||c.boxes.length!==1)continue;const i=at(c);if(i<0||adj[i].size<1||adj[i].size>2)continue;const b=c.boxes[0],x=b.x+b.w/2;
    const o=t.labels.filter(l=>l.text==='O'&&l.boxes.length===1&&at(l)<0&&Math.abs(l.boxes[0].x+l.boxes[0].w/2-x)<.25*cap&&(g=>g>-.1*cap&&g<.45*cap)(Math.max(l.boxes[0].y-b.y-b.h,b.y-l.boxes[0].y-l.boxes[0].h)));if(o.length!==1)continue;const q=o[0].boxes[0],y0=b.y+b.h/2,y1=q.y+q.h/2;
    nodes.push({x,y:y1,kind:'label',el:'O',text:'O',touch:'O',lab:o[0],from:[i],stackOn:i});adj.push(new Set());alive.push(true);link(nodes.length-1,i);
    seconds.push([{x:x+.18*L,y:y0+(y1-y0)*.1},{x:x+.18*L,y:y1-(y1-y0)*.1}])}}
  // (a carbonyl group written as CO between two bonds of a chain or ring: the C with its O beside it)
  for(const i of live()){const n=nodes[i];if(n.kind!=='label'||!/^(CO|OC)$/.test(n.text||'')||n.lab?.boxes.length!==2||adj[i].size!==2)continue;const [c,o]=n.text==='CO'?n.lab.boxes:[n.lab.boxes[1],n.lab.boxes[0]],m=b=>({x:b.x+b.w/2,y:b.y+b.h/2}),C=m(c),O=m(o);
    nodes[i]={...n,...C,text:'C',el:'C',touch:'C',split:true};nodes.push({...O,y:C.y,kind:'label',el:'O',text:'O',touch:'O',side:true,lab:n.lab,split:true,from:[i],stackOn:i});adj.push(new Set());alive.push(true);link(nodes.length-1,i);
    const dx=O.x-C.x;seconds.push([{x:C.x+dx*.1,y:C.y+.18*L},{x:C.x+dx*.9,y:C.y+.18*L}])}
  const metals=metalBonds(),open=[...openPlaces(t,nodes,adj,alive,L,seconds),...middleBonds(nodes,adj,alive,L)],ovals=ovalRings(t,nodes,adj,alive,L,open);
  const waves=t.mask?wavyBonds(t,nodes,adj,alive,L):[];
  // a label bound at its first letter (OPP, OTBS) has one bond: another line that ends above or below its later letters, farther off,
  // ends there in a methyl
  nodes.forEach((n,id)=>{if(!alive[id]||n.kind!=='label'||!n.tips||adj[id].size!==2||!n.lab||n.lab.boxes.length<3||!(/^(OPP|OFF)$/.test(n.text)||oGroup(n.text||'')))return;
    const bs=n.lab.boxes,gap=(b,p)=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h)),e=[...adj[id]].map(v=>({v,p:n.tips.get(v)}));if(e.some(q=>!q.p))return;
    e.sort((p,q)=>gap(bs[0],p.p)-gap(bs[0],q.p));const [a,b]=e,rest=Math.min(...bs.slice(1).map(q=>gap(q,b.p)));
    if(gap(bs[0],a.p)>.6*cap||rest>gap(bs[0],b.p)-.15*cap||rest<gap(bs[0],a.p)+.15*cap)return;
    n.tips.delete(b.v);adj[id].delete(b.v);adj[b.v].delete(id);const k=nodes.length;nodes.push({x:b.p.x,y:b.p.y,kind:'pt'});adj.push(new Set());alive.push(true);link(k,b.v)});
  // (the bonds of Ph2P and PPh2 meet at the P)
  nodes.forEach(n=>{if(n.kind!=='label'||!n.lab||!pSub(n.text||'')||n.lab.boxes.length!==n.text.length)return;const b=n.lab.boxes[/P$/.test(n.text)?n.text.length-1:0];n.x=b.x+b.w/2;n.y=b.y+b.h/2});
  // the corner where two thick bonds meet is traced to one side of it: it is set where the middles of the two meet
  if(t.mask)for(const v of live()){const A=nodes[v];if(A.kind!=='pt'||adj[v].size<2)continue;const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]},rows=[];
    for(const w of adj[v]){const B=nodes[w],l=tdist(A,B);if(l<.6*L)continue;const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,mid=u=>{const x=A.x+ux*l*u,y=A.y+uy*l*u,at=o=>ink(x-uy*o,y+ux*o);let c=null;for(let o=0;o<.16*L&&c===null;o++)for(const z of [o,-o])if(at(z)){c=z;break}if(c===null)return null;
        let p=c,q=c;while(at(p-1)&&c-p<.4*L)p--;while(at(q+1)&&q-c<.4*L)q++;return q-p>.12*L&&q-p<.35*L?{x:x-uy*(p+q)/2,y:y+ux*(p+q)/2,w:q-p}:null};
      // (without the places where another line crosses it)
      const all=[.35,.45,.55,.65,.75].map(mid).filter(Boolean),least=Math.min(...all.map(q=>q.w)),m=all.filter(q=>q.w<1.3*least+1);if(m.length<3)continue;const z=m[m.length-1],d=tdist(m[0],z);if(d<.15*L)continue;const off=Math.max(...m.slice(1,-1).map(q=>Math.abs((q.x-m[0].x)*(z.y-m[0].y)-(q.y-m[0].y)*(z.x-m[0].x))/d));if(off>.03*L)continue;rows.push({p:m[0],ux:(m[0].x-z.x)/d,uy:(m[0].y-z.y)/d})}
    let best=null;for(const a of rows)for(const b of rows){if(a===b)continue;const s=Math.abs(a.ux*b.uy-a.uy*b.ux);if(s<.42||best&&best.s>=s)continue;const k=((b.p.x-a.p.x)*b.uy-(b.p.y-a.p.y)*b.ux)/(a.ux*b.uy-a.uy*b.ux);best={s,x:a.p.x+a.ux*k,y:a.p.y+a.uy*k}}
    if(!best)continue;const d=tdist(best,A);if(d<.12*L||d>.4*L||!ink(best.x,best.y))continue;A.x=best.x;A.y=best.y}
  // (the corner of a broad wedge end that reaches past the atom along its other, thin bond is no line of its own: a spur straight on
  // from that thin bond, the wedge close beside it)
  if(t.weak)for(const v of nodes.keys()){if(!alive[v]||nodes[v].kind!=='pt'||adj[v].size!==3)continue;const V=nodes[v],c=[...adj[v]].find(w=>nodes[w].kind==='pt'&&adj[w].size===1&&tdist(nodes[w],V)<.5*L);if(c===undefined)continue;
    const [a,b]=[...adj[v]].filter(w=>w!==c).sort((p,q)=>tangle(nodes[q],V,nodes[c])-tangle(nodes[p],V,nodes[c]));if(tangle(nodes[a],V,nodes[c])<165||tangle(nodes[a],V,nodes[b])>50||tdist(nodes[a],V)<.6*L||tdist(nodes[b],V)<.6*L)continue;
    const wide=(w,k)=>{const P=nodes[w],l=tdist(P,V)||1,ux=(P.x-V.x)/l,uy=(P.y-V.y)/l,x=V.x+ux*k*l,y=V.y+uy*k*l,ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]};let n=ink(x,y)?1:0;for(const g of [1,-1])for(let d=1;d<.3*L&&ink(x-g*uy*d,y+g*ux*d);d++)n++;return n};
    if(wide(b,.45)<1.35*wide(a,.75)||wide(b,.45)<1.15*wide(b,.85))continue;corners.push([{...nodes[c]},{...V}]);adj[v].delete(c);adj[c].clear();alive[c]=false}
  // (a line end lying on another bond of its own atom: a piece of that bond cut off by what crosses it, a coloured circle; a bond to a
  // long label runs to one of its letters, not to its middle)
  nodes.forEach((p,i)=>{if(!alive[i]||p.kind!=='pt'||adj[i].size!==1)return;const [v]=adj[i],q=nodes[v];if(q.kind!=='pt')return;
    for(const u of adj[v]){if(u===i||nodes[u].kind!=='pt'&&(nodes[u].text||'').length>1)continue;const o=nodes[u],l=Math.hypot(o.x-q.x,o.y-q.y)||1,ux=(o.x-q.x)/l,uy=(o.y-q.y)/l,s=(p.x-q.x)*ux+(p.y-q.y)*uy;if(s<.15*l||s>l||Math.abs((p.x-q.x)*uy-(p.y-q.y)*ux)>.07*L)continue;
      adj[v].delete(i);adj[i].clear();alive[i]=false;return}});
  // (in a drawing with atom numbers all over: a line that a digit runs into has a false corner there, right before its atom)
  if(numberHeight(t))for(let i=0;i<nodes.length;i++){if(!alive[i]||nodes[i].kind!=='pt'||adj[i].size!==2)continue;const [p,q]=[...adj[i]],d=(x,y)=>Math.hypot(nodes[x].x-nodes[y].x,nodes[x].y-nodes[y].y);
    for(const [j,o] of [[p,q],[q,p]]){if(nodes[j].kind!=='pt'||adj[j].size<3||d(i,j)>.65*L||d(i,o)<.5*L||adj[j].has(o))continue;
      const c=((nodes[i].x-nodes[o].x)*(nodes[j].x-nodes[o].x)+(nodes[i].y-nodes[o].y)*(nodes[j].y-nodes[o].y))/d(i,o)/d(j,o);
      // (or the straight line past the corner is all ink: the corner is on the stroke of a digit)
      const inkOn=()=>{const n=Math.ceil(d(j,o));let k=0;for(let q=0;q<=n;q++){const x=Math.round(nodes[j].x+(nodes[o].x-nodes[j].x)*q/n),y=Math.round(nodes[j].y+(nodes[o].y-nodes[j].y)*q/n);let on=false;for(let v=-1;v<2&&!on;v++)for(let h=-1;h<2;h++)if(t.weak?.[(y+v)*t.W+x+h]){on=true;break}if(on)k++}return k>.93*n};
      if(!(d(i,j)<=.4*L&&c>=.95||c>.8&&inkOn()))continue;
      adj[i].clear();adj[j].delete(i);adj[o].delete(i);link(j,o);alive[i]=false;break}}
  return {nodes,adj,alive,L,seconds,behind,waves,metals,open,ovals,corners};
}
// A group at no fixed place of a ring (R1 on a line that runs across a bond into the ring): its line ends at a point inside the
// ring, carried through as an atom of its own (Md, which no drawing here uses) and tied to one atom of that ring without a line.
// Adds both to the graph and returns the pairs [point, atom] of these ties.
function openPlaces(t,nodes,adj,alive,L,seconds){
  const out=[];if(!t.labels||!t.weak)return out;const cap=t.cap,W=t.W,H=t.H;
  const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(x+dx>=0&&y+dy>=0&&x+dx<W&&y+dy<H&&t.weak[(y+dy)*W+x+dx])return true;return false};
  const gapTo=(l,x,y)=>Math.min(...l.boxes.map(b=>Math.hypot(Math.max(b.x-x,0,x-b.x-b.w),Math.max(b.y-y,0,y-b.y-b.h))));
  // the ring of five to seven atoms on a bond, if any
  const ringOn=(p,q)=>{const from=new Map([[p,-1]]),st=[p];for(let k=0;k<st.length;k++){const v=st[k];for(const w of adj[v]){if(!alive[w]||from.has(w)||v===p&&w===q)continue;from.set(w,v);
        if(w===q){const ring=[];for(let x=q;x>=0;x=from.get(x))ring.push(x);return ring.length>=5&&ring.length<=7?ring:null}st.push(w)}}return null};
  // tied to the atom of the crossed bond with the fewer bonds
  const tieTo=(v,b)=>{let ends=[b.p,b.q];
    // (the foot of the 1 of R1 on the bond is no atom: a slight bend where two pieces make up one bond)
    for(const x of ends){if(adj[x].size!==2||nodes[x].kind!=='pt')continue;const [a,c]=[...adj[x]];if(tdist(nodes[a],nodes[c])>1.3*L||tangle(nodes[a],nodes[x],nodes[c])<140||adj[a].has(c))continue;
      alive[x]=false;adj[a].delete(x);adj[c].delete(x);adj[x].clear();adj[a].add(c);adj[c].add(a);ends=[a,c];break}
    const tie=adj[ends[0]].size<=adj[ends[1]].size?ends[0]:ends[1];adj[v].add(tie);adj[tie].add(v);out.push([v,tie,...ends])};
  // (the letter of a ring in its middle, A or B, is bonded to none of its atoms)
  nodes.forEach((n,v)=>{if(!alive[v]||n.kind!=='label'||!/^[A-EG]$/.test(n.text||'')||adj[v].size!==1)return;const [w]=[...adj[v]];
    for(const x of adj[w]){const ring=x!==v&&ringOn(w,x);if(!ring)continue;if(Math.hypot(ring.reduce((a,i)=>a+nodes[i].x,0)/ring.length-n.x,ring.reduce((a,i)=>a+nodes[i].y,0)/ring.length-n.y)<.3*L){adj[v].delete(w);adj[w].delete(v);return}}});
  for(const lab of t.labels){
    const bondsOf=[];nodes.forEach((n,v)=>{if(alive[v])for(const w of adj[v])if(w>v&&alive[w])bondsOf.push([v,w])});
    // (a bond that crosses the H of the label goes to another atom)
    if(lab.crossed!==undefined||!/^(R|X|Ar|Me|CH3|H3C|OMe|MeO|OH|HO|NO2|O2N|Cl|Br|F|I)/.test(lab.text))continue;
    // (the line may be traced already, on its own: from the label to a point)
    const at=nodes.findIndex((n,v)=>alive[v]&&n.lab===lab);let tips=at>=0?[...adj[at]]:[];
    // (a line that points at the letter of the ring in its middle does not reach it: found by its ink below)
    for(const a of tips)if(nodes[a].kind==='label'&&/^[A-EG]$/.test(nodes[a].text)&&adj[a].size===1){adj[a].delete(at);adj[at].delete(a)}
    if(at>=0)tips=[...adj[at]];
    // (drawn without a gap where it crosses the bond, the crossing was taken for an atom: its two neighbours in the ring are one
    // bond apart, and the line ends free inside the ring)
    if(tips.length===1&&nodes[tips[0]].kind==='pt'&&adj[tips[0]].size===4){const v=tips[0],far=[...adj[v]].find(x=>x!==at&&nodes[x].kind==='pt'&&adj[x].size===1),[p,q]=[...adj[v]].filter(x=>x!==at&&x!==far),ring=far===undefined?null:ringOn(p,q)||ringOn(p,v);
      if(ring){const r=ring.includes(v)?ring:[...ring],i=r.indexOf(v),o=i<0?r:[...r.slice(i+1),...r.slice(0,i)],side=o.slice(1).map((x,k)=>tdist(nodes[x],nodes[o[k]])).sort((x,y)=>x-y),d=side[side.length>>1],n=o.length,cx=o.reduce((s,x)=>s+nodes[x].x,0)/n,cy=o.reduce((s,x)=>s+nodes[x].y,0)/n;
        if(o.includes(p)&&o.includes(q)&&n>=5&&n<=7&&tdist(nodes[p],nodes[q])<1.25*d&&Math.hypot(nodes[far].x-cx,nodes[far].y-cy)<.85*d&&tangle(nodes[at],nodes[v],nodes[far])>150){
          for(const x of adj[v])adj[x].delete(v);adj[v].clear();alive[v]=false;adj[p].add(q);adj[q].add(p);adj[at].add(far);adj[far].add(at);
          nodes[far]={...nodes[far],kind:'label',el:'Md',text:'Md',open:true};tieTo(far,{p,q});continue}}}
    // (the same with the inner line of a double bond crossed as well, both crossings taken for one atom: two ends of the inner line
    // lead away from it in opposite directions, beside the bond)
    if(tips.length===1&&nodes[tips[0]].kind==='pt'&&adj[tips[0]].size===5){const v=tips[0],fr=[...adj[v]].filter(x=>x!==at&&nodes[x].kind==='pt'&&adj[x].size===1),[p,q]=[...adj[v]].filter(x=>x!==at&&!fr.includes(x)),ring=fr.length===2&&q!==undefined?ringOn(p,v):null;
      if(ring&&ring.includes(q)&&tangle(nodes[fr[0]],nodes[v],nodes[fr[1]])>140&&tangle(nodes[p],nodes[v],nodes[q])>140&&tdist(nodes[p],nodes[q])<1.4*L&&tdist(nodes[fr[0]],nodes[fr[1]])<1.05*tdist(nodes[p],nodes[q])){
        const o=ring.filter(x=>x!==v),cx=o.reduce((s,x)=>s+nodes[x].x,0)/o.length,cy=o.reduce((s,x)=>s+nodes[x].y,0)/o.length,P=nodes[p],Q=nodes[q],d=tdist(P,Q),off=x=>((x.x-P.x)*(Q.y-P.y)-(x.y-P.y)*(Q.x-P.x))/d,sg=Math.sign(off({x:cx,y:cy}));
        if(fr.every(x=>off(nodes[x])*sg>.05*L&&off(nodes[x])*sg<.35*L)){seconds.push([{x:nodes[fr[0]].x,y:nodes[fr[0]].y},{x:nodes[fr[1]].x,y:nodes[fr[1]].y}]);
          for(const x of [v,...fr]){for(const y of adj[x])adj[y].delete(x);adj[x].clear();alive[x]=false}adj[p].add(q);adj[q].add(p);
          nodes.push({x:nodes[v].x+(cx-nodes[v].x)*.4,y:nodes[v].y+(cy-nodes[v].y)*.4,kind:'label',el:'Md',text:'Md',open:true});adj.push(new Set());alive.push(true);const far=nodes.length-1;adj[at].add(far);adj[far].add(at);tieTo(far,{p,q});continue}}}
    // (the raised digit of R2 traced as a stroke of its own)
    if(tips.length>1)for(const v of tips.slice()){const c=[v];for(const x of c)for(const y of adj[x])if(y!==at&&!c.includes(y)&&c.length<5)c.push(y);
      if(c.length<2||c.length>3||c.some(x=>nodes[x].kind!=='pt'||gapTo(lab,nodes[x].x,nodes[x].y)>1.3*cap))continue;for(const x of c){for(const y of adj[x])adj[y].delete(x);adj[x].clear();alive[x]=false}tips=[...adj[at]]}
    if(tips.length>2||tips.some(v=>nodes[v].kind!=='pt'||adj[v].size!==1))continue;
    let best=null;const b0=lab.boxes[0];
    if(tips.length){const A=nodes[at],side=(U,V,Z)=>(V.x-U.x)*(Z.y-U.y)-(V.y-U.y)*(Z.x-U.x);
      for(const far of tips)for(const [p,q] of bondsOf){if([p,q].some(v=>v===at||v===far))continue;const F=nodes[far],P=nodes[p],Q=nodes[q];if(side(P,Q,A)*side(P,Q,F)>=0||side(A,F,P)*side(A,F,Q)>=0)continue;
        const ring=ringOn(p,q);if(!ring)continue;const cx=ring.reduce((a,v)=>a+nodes[v].x,0)/ring.length,cy=ring.reduce((a,v)=>a+nodes[v].y,0)/ring.length;
        if(Math.hypot(F.x-cx,F.y-cy)<.75*L)best={p,q,ring,far}}
      if(!best)continue;const far=best.far;
      // (the other end is the raised digit of R1 or R2)
      for(const v of tips)if(v!==far){alive[v]=false;adj[at].delete(v);adj[v].clear()}
      nodes[far]={...nodes[far],kind:'label',el:'Md',text:'Md',open:true};tieTo(far,best);continue}
    for(const [p,q] of bondsOf){const P=nodes[p],Q=nodes[q],mx=(P.x+Q.x)/2,my=(P.y+Q.y)/2;if(gapTo(lab,mx,my)>1.5*L)continue;const ring=ringOn(p,q);if(!ring)continue;
      const cx=ring.reduce((a,v)=>a+nodes[v].x,0)/ring.length,cy=ring.reduce((a,v)=>a+nodes[v].y,0)/ring.length,len=tdist(P,Q);let nx=-(Q.y-P.y)/len,ny=(Q.x-P.x)/len;if((cx-mx)*nx+(cy-my)*ny<0){nx=-nx;ny=-ny}
      if((b0.x+b0.w/2-mx)*nx+(b0.y+b0.h/2-my)*ny>0)continue;
      for(let u=.2;u<.81;u+=.05)for(let a=-45;a<=45;a+=3){const c=Math.cos(a*Math.PI/180),d=Math.sin(a*Math.PI/180),dx=nx*c-ny*d,dy=ny*c+nx*d,x=P.x+(Q.x-P.x)*u,y=P.y+(Q.y-P.y)*u;
        let o=0,e=0;while(o<1.6*L&&ink(x-dx*(o+1),y-dy*(o+1)))o++;while(e<.9*L&&ink(x+dx*(e+1),y+dy*(e+1)))e++;
        if(o<.2*L||e<.1*L||gapTo(lab,x-dx*o,y-dy*o)>1.2*cap)continue;
        // (past the raised digit of R2 the line still points at the R)
        {const g=gapTo(lab,x-dx*o,y-dy*o);if(g>.5*cap&&gapTo(lab,x-dx*(o+g+.2*cap),y-dy*(o+g+.2*cap))>.05*cap)continue}
        // (a line, not the edge of something wider)
        const side=k=>{let w=0;for(const g of [1,-1])for(let i=1;i<.15*L&&ink(x-dx*k-dy*g*i,y-dy*k+dx*g*i);i++)w++;return w};if(side(.55*o)>.13*L||side(.8*o)>.13*L)continue;
        if(!best||o+e>best.s+.5||o+e>best.s-.5&&Math.abs(a)<best.a)best={s:o+e,a:Math.abs(a),p,q,ring,x:x+dx*e,y:y+dy*e}}}
    if(!best)continue;
    let i=at;const add=n=>{nodes.push(n);adj.push(new Set());alive.push(true);return nodes.length-1},link=(a,b)=>{adj[a].add(b);adj[b].add(a)};
    if(i<0)i=add({x:b0.x+b0.w/2,y:b0.y+b0.h/2,kind:'label',el:lab.text[0],text:lab.text,touch:lab.text[0],lab,from:[]});
    const v=add({x:best.x,y:best.y,kind:'label',el:'Md',text:'Md',open:true});link(i,v);
    tieTo(v,best)}
  return out}
// The rings with a circle drawn inside, each as its atoms in order. A metal joined to the middle by a dashed line gets its bond to the
// whole ring, carried through as an atom at the middle (No) like the bond to the middle of a double bond below.
function ovalRings(t,nodes,adj,alive,L,open){
  const out=[];if(!t.ovals?.length)return out;
  // (a label that no line reaches is no atom yet: the metal, or an H close to its atom)
  for(const l of t.labels)if((l.text==='H'||TRACE_METAL.test(l.text||''))&&!nodes.some((n,i)=>alive[i]&&n.lab===l)){const b=l.boxes[0];nodes.push({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',el:l.text,text:l.text,touch:l.text[0],lab:l,from:[]});adj.push(new Set());alive.push(true)}
  for(const o of t.ovals){const inside=q=>{let c=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const A=nodes[q[i]],B=nodes[q[j]];if(A.y>o.y!==B.y>o.y&&o.x<(B.x-A.x)*(o.y-A.y)/(B.y-A.y)+A.x)c=!c}return c};
    const flat=q=>q.map((v,i)=>[v,tangle(nodes[q.at(i-1)],nodes[v],nodes[q[(i+1)%q.length]])]).filter(([v,g])=>adj[v].size===2&&nodes[v].kind==='pt'&&g>160).sort((x,y)=>y[1]-x[1]).map(([v])=>v),corners=q=>q.length-(q.length>6?flat(q).length:0);
    let best=null;const near=nodes.map((n,i)=>i).filter(i=>alive[i]&&!nodes[i].open&&tdist(nodes[i],o)<3*o.a),ok=new Set(near);
    const walk=q=>{const v=q[q.length-1];for(const w of adj[v]){if(w===q[0]&&q.length>=5){if(inside(q)&&corners(q)<=6){const m=q.reduce((s,i)=>s+tdist(nodes[i],o),0)/q.length;if(!best||m<best.m)best={q:q.slice(),m}}}
      else if(q.length<8&&w>q[0]&&ok.has(w)&&!q.includes(w))walk([...q,w])}};
    for(const v of near)walk([v]);if(!best)continue;const q=best.q;let hub=null;
    // (a point traced along the broad front bond is no atom)
    while(q.length>6){const k=q.findIndex((v,i)=>v===flat(q)[0]),v=q[k],a=q.at(k-1),b=q[(k+1)%q.length];alive[v]=false;adj[a].delete(v);adj[b].delete(v);adj[v].clear();adj[a].add(b);adj[b].add(a);q.splice(k,1)}
    // (a six-membered ring seen at an angle is a regular one pressed flat: a corner that a broad bond or a short line at it has drawn
    // aside is set where the other corners and the middle of the circle put it)
    if(q.length===6){const w=q.map(()=>1),cs=q.map((_,k)=>[Math.cos(k*Math.PI/3),Math.sin(k*Math.PI/3)]);let P=null;
      for(let it=0;it<30;it++){let cc=0,ss=0,c1=0,xc=0,xs=0,yc=0,ys=0;q.forEach((v,k)=>{const [c,s]=cs[k],W=w[k],x=nodes[v].x-o.x,y=nodes[v].y-o.y;cc+=W*c*c;ss+=W*s*s;c1+=W*c*s;xc+=W*x*c;xs+=W*x*s;yc+=W*y*c;ys+=W*y*s});
        const D=cc*ss-c1*c1;if(D<1e-6)break;const ax=(xc*ss-xs*c1)/D,bx=(xs*cc-xc*c1)/D,ay=(yc*ss-ys*c1)/D,by=(ys*cc-yc*c1)/D;P=cs.map(([c,s])=>({x:o.x+ax*c+bx*s,y:o.y+ay*c+by*s}));q.forEach((v,k)=>{w[k]=1/Math.max(.01*L,tdist(nodes[v],P[k]))})}
      if(P){const d=q.map((v,k)=>tdist(nodes[v],P[k]));if(Math.max(...d)<.35*L&&d.filter(x=>x<.08*L).length>=3)q.forEach((v,k)=>{if(d[k]>.05*L)nodes[v]={...nodes[v],...P[k]}})}}
    // (an H close to its atom: the bond is a short line that points at the letter)
    nodes.forEach((n,i)=>{if(!alive[i]||n.kind!=='label'||n.text!=='H'||adj[i].size)return;const v=q.filter(v=>adj[v].size===2).sort((x,y)=>tdist(nodes[x],n)-tdist(nodes[y],n))[0];if(v===undefined)return;const V=nodes[v],d=tdist(V,n);if(d>1.1*L)return;
      const ux=(n.x-V.x)/d,uy=(n.y-V.y)/d,ink=(s,e)=>t.weak[Math.round(V.y+uy*s+ux*e)*t.W+Math.round(V.x+ux*s-uy*e)];let c=0;for(let j=0;j<8;j++)if([-1,0,1].some(e=>ink((.05+.01*j)*L,.02*L*e)))c++;
      if(c>=8){adj[i].add(v);adj[v].add(i);n.from=[v]}});
    if(o.end){let m=null;nodes.forEach((n,i)=>{if(!alive[i]||n.kind!=='label'||!TRACE_METAL.test(labelFix(n.text||'')))return;const d=Math.min(...(n.lab?.boxes||[]).map(b=>Math.hypot(Math.max(b.x-o.end.x,0,o.end.x-b.x-b.w),Math.max(b.y-o.end.y,0,o.end.y-b.y-b.h))));if(d<1.2*t.cap&&(!m||d<m.d))m={i,d}});
      if(m){hub=nodes.length;const p=q[0];nodes.push({x:o.x,y:o.y,kind:'label',el:'No',text:'No',open:true,middle:q,dash:m.i});adj.push(new Set([m.i,p]));alive.push(true);adj[m.i].add(hub);adj[p].add(hub);open.push([hub,p,q[0],q[1]])}}
    out.push({ring:q,hub,o})}
  nodes.forEach((n,i)=>{if(alive[i]&&n.kind==='label'&&!adj[i].size&&n.from&&!n.from.length)alive[i]=false});
  return out}
// How a bond of a complex with such rings is drawn, by the width of its ink against the line of the circle: broad all along ('bold'), growing
// from one atom to the other ('wedge', narrow at A or B), or a plain line (null)
function depthOf(t,A,B,th,L){
  const len=tdist(A,B)||1,ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,R=Math.round(.2*L),m=t.mask0||t.mask,on=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&m[y*t.W+x]===1},ws=[],boxes=t.labels.flatMap(l=>l.boxes);let all=0;
  for(let u=.16;u<=.841;u+=.03){const x=A.x+ux*len*u,y=A.y+uy*len*u;if(boxes.some(b=>x>b.x-.05*L&&x<b.x+b.w+.05*L&&y>b.y-.05*L&&y<b.y+b.h+.05*L))continue;all++;let c=null;
    for(let d=0;d<=R&&c===null;d++)for(const s of d?[1,-1]:[1])if(c===null&&on(x-uy*d*s,y+ux*d*s))c=d*s;if(c===null)continue;
    let p=c,q=c;while(p>c-2*R&&on(x-uy*(p-1),y+ux*(p-1)))p--;while(q<c+2*R&&on(x-uy*(q+1),y+ux*(q+1)))q++;ws.push(q-p+1)}
  if(ws.length<5||ws.length<.6*all)return null;const med=v=>v.slice().sort((x,y)=>x-y)[v.length>>1],k=Math.max(2,Math.floor(ws.length/4)),a0=med(ws.slice(0,k)),b0=med(ws.slice(-k)),
    // (the widths at the two atoms themselves, carried on from those measured)
    a=a0-(b0-a0)*.48,b=b0+(b0-a0)*.48,hi=Math.max(a,b),lo=Math.min(a,b);
  return Math.max(a0,b0)<1.6*th?null:lo>.65*hi?{kind:'bold'}:{kind:'wedge',narrow:a<b?A:B}}
// The bonds of such a complex whose wedges and bold lines show its depth only: those of the rings with their groups, and those of the N, O
// or P at the metal. As Map(bond number -> {kind, narrow}), narrow being the number of an atom
function depthBonds(t,G,g,f){
  const out=new Map(),hubs=(G.ovals||[]).filter(o=>o.hub!==null);if(!hubs.length)return out;const th=hubs[0].o.th,rim=new Set(G.ovals.flatMap(o=>o.ring)),met=new Set(hubs.map(o=>G.nodes[o.hub].dash)),N=G.nodes,near=new Set();
  g.bonds.forEach(([a,b])=>{const p=f.get(a),q=f.get(b);if(met.has(p))near.add(q);if(met.has(q))near.add(p)});
  g.bonds.forEach(([a,b],k)=>{const p=f.get(a),q=f.get(b),A=N[p],B=N[q];if(p===undefined||q===undefined||p===q||A.open||B.open||met.has(p)||met.has(q))return;const ring=rim.has(p)||rim.has(q);if(!ring&&!near.has(p)&&!near.has(q))return;
    if([A,B].some(n=>n.text==='H'))return out.set(k,null);const d=depthOf(t,A,B,th,G.L);out.set(k,d&&{kind:d.kind,narrow:d.narrow?d.narrow===A?a:b:undefined})});
  return out}
// The bond of a metal to the middle of a double bond: its line ends beside the middle of a bond of the drawing, across it. The end
// is carried through as an atom of its own (No, which no drawing here uses), tied to one atom of that bond without a line.
function middleBonds(nodes,adj,alive,L){
  const out=[];
  nodes.forEach((n,v)=>{if(!alive[v]||n.kind!=='pt'||adj[v].size!==1)return;const [m]=[...adj[v]],M=nodes[m];if(M.kind!=='label'||!TRACE_METAL.test(labelFix(M.text||''))||tdist(n,M)<.5*L)return;
    let best=null;nodes.forEach((P,p)=>{if(!alive[p]||p===v||p===m)return;for(const q of adj[p]){if(q<p||q===v||q===m)continue;const Q=nodes[q],len=tdist(P,Q);if(len<.6*L||len>1.6*L)continue;
      const u=((n.x-P.x)*(Q.x-P.x)+(n.y-P.y)*(Q.y-P.y))/len/len,off=Math.abs((n.x-P.x)*(Q.y-P.y)-(n.y-P.y)*(Q.x-P.x))/len,l=tdist(n,M),across=Math.abs((n.x-M.x)*(Q.x-P.x)+(n.y-M.y)*(Q.y-P.y))/l/len;
      if(u<.33||u>.67||off>.3*L||across>.4||best&&best.off<=off)continue;best={p,q,off}}});
    if(!best)return;const {p,q}=best;nodes[v]={...n,x:(nodes[p].x+nodes[q].x)/2,y:(nodes[p].y+nodes[q].y)/2,kind:'label',el:'No',text:'No',open:true,middle:[p,q],line:[{x:n.x,y:n.y},M.tips?.get(v)||{x:n.x,y:M.y}]};adj[v].add(p);adj[p].add(v);out.push([v,p,p,q])});
  return out}
// Si and Ni read as SI and NI (an iodine on S or N is never written as one label), H read as Il (OIl, the serif H of OH)
// (the H of OH in letters with serifs is read as n)
function oneElement(text){return text.replace(/^O[nu]$/,'OH').replace(/^[nu]O$/,'HO').replace(/^([SN])I$/,'$1i').replace(/^O(?:I[lI]|l[lI])$/,'OH')}
// A wavy bond is traced along its swings, and the atoms at its ends come out inside the wave: the bond looks far too short.
// Each end is set where the lines of its other two bonds meet, when the ink between the two places then swings from side to
// side as a wavy line does. Returns the wavy bonds as node pairs; the nodes are moved in place.
function wavyBonds(t,nodes,adj,alive,L){
  const out=[],ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]===1};
  // the straight line of the bond from m to v, by the ink along its far part
  const lineOf=(m,v)=>{const B=nodes[v],T=nodes[m].tips?.get(v),
      // (from the end of the line at a long label, C6H13, whose middle lies far off)
      far=T&&nodes[m].kind==='label'&&nodes[m].lab?.boxes.length>2&&tdist(T,B)>.45*L,A=far?T:nodes[m],l=tdist(A,B);if(l<(far?.45:.5)*L)return null;const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,P=[],lo=A.kind==='label'?.4:far?.05:.15;let all=0;
    for(let d=lo*l;d<.65*l;d++){all++;for(let o=0;o<=.3*L;o++){const g=[o,-o].find(e=>ink(A.x+ux*d-uy*e,A.y+uy*d+ux*e));if(g===undefined)continue;
        // the middle of the line there
        let a=g,b=g;while(ink(A.x+ux*d-uy*(a-1),A.y+uy*d+ux*(a-1))&&g-a<.15*L)a--;while(ink(A.x+ux*d-uy*(b+1),A.y+uy*d+ux*(b+1))&&b-g<.15*L)b++;P.push([d,(a+b)/2]);break}}
    if(P.length<.7*all||P.length<5)return null;
    const n=P.length,mx=P.reduce((s,p)=>s+p[0],0)/n,my=P.reduce((s,p)=>s+p[1],0)/n;let xy=0,xx=0;for(const [x,y] of P){xy+=(x-mx)*(y-my);xx+=(x-mx)**2}const k=xx?xy/xx:0;
    if(P.filter(([x,y])=>Math.abs(y-my-k*(x-mx))>.05*L).length>.15*n)return null;
    const at=d=>{const o=my+k*(d-mx);return [A.x+ux*d-uy*o,A.y+uy*d+ux*o]},p=at(0),q=at(l);return [p,q]};
  const meet=(v,w)=>{const o=[...adj[v]].filter(x=>x!==w);if(o.length<2||o.length>3)return null;
    // (three other bonds: the point nearest to all three of their lines, which must run close by it)
    if(o.length===3){const ls=o.map(x=>lineOf(x,v));if(ls.some(l=>!l))return null;let xx=0,xy=0,yy=0,px=0,py=0;const ns=ls.map(([p,q])=>{const l=Math.hypot(q[0]-p[0],q[1]-p[1])||1,nx=-(q[1]-p[1])/l,ny=(q[0]-p[0])/l,c=nx*p[0]+ny*p[1];xx+=nx*nx;xy+=nx*ny;yy+=ny*ny;px+=nx*c;py+=ny*c;return [nx,ny,c]});
      const det=xx*yy-xy*xy;if(det<.3)return null;const x=(px*yy-py*xy)/det,y=(py*xx-px*xy)/det;return ns.every(([a,b,c])=>Math.abs(a*x+b*y-c)<.08*L)&&Math.hypot(x-nodes[v].x,y-nodes[v].y)<=.5*L?{x,y}:null}
    const a=lineOf(o[0],v),b=lineOf(o[1],v);if(!a||!b)return null;
    const ax=a[1][0]-a[0][0],ay=a[1][1]-a[0][1],bx=b[1][0]-b[0][0],by=b[1][1]-b[0][1],den=ax*by-ay*bx;if(Math.abs(den)<.5*Math.hypot(ax,ay)*Math.hypot(bx,by))return null;
    const s=((b[0][0]-a[0][0])*by-(b[0][1]-a[0][1])*bx)/den,x=a[0][0]+ax*s,y=a[0][1]+ay*s;return Math.hypot(x-nodes[v].x,y-nodes[v].y)<=(w===-1?.75:.6)*L?{x,y}:null};
  const swings=(A,B,tilt=false)=>{const l=tdist(A,B),ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,R=Math.round(.2*L),v=[];let all=0;
    for(let d=.1*l;d<=.9*l;d++){all++;let sum=0,c=0;for(let e=-R;e<=R;e++)if(ink(A.x+ux*d-uy*e,A.y+uy*d+ux*e)){sum+=e;c++}if(c)v.push(sum/c)}
    if(v.length<(tilt?.75:.85)*all||v.length<12)return 0;
    // (a wave that ends beside the letter, not on the straight way to it: its slant is taken off, and it must stay one stroke)
    if(tilt){const n=v.length,mx=(n-1)/2,my=v.reduce((t,y)=>t+y,0)/n;let xy=0,xx=0;v.forEach((y,x)=>{xy+=(x-mx)*(y-my);xx+=(x-mx)**2});if(Math.abs(xy/xx)>.35||v.some((y,i)=>i&&Math.abs(y-v[i-1])>.06*L))return 0;v.forEach((y,x)=>{v[x]=y-xy/xx*(x-mx)})}
    const lo=Math.min(...v),hi=Math.max(...v),mid=(lo+hi)/2,band=.25*(hi-lo);if(hi-lo<.07*L)return 0;
    // (one unbroken stroke that turns back three times or more, each time by a clear step: a wave, however it leans; dashes jump aside)
    let least=0;if(v.length>.93*all&&!v.some((y,i)=>i&&Math.abs(y-v[i-1])>.08*L)){let turns=0,dir=0,top=v[0],low=v[0];for(const y of v){if(dir>=0&&y>top)top=y;if(dir<=0&&y<low)low=y;
        if(dir>=0&&top-y>.1*L){if(dir)turns++;dir=-1;low=y}else if(dir<=0&&y-low>.1*L){if(dir)turns++;dir=1;top=y}}
      if(turns>=3)least=turns}
    // (a wave stays off its middle line over about half of its length; a straight line, or dashes in a row, that a number or an
    // asterisk beside it widens here and there does not)
    const cen=[...v].sort((x,y)=>x-y)[v.length>>1];const off=v.filter(x=>Math.abs(x-cen)>.25*(hi-lo)).length/v.length;if(off<(tilt?.35:.45))return least;
    let side=0,n=0;const halves=[0,0];v.forEach((x,i)=>{const s=x>mid+band?1:x<mid-band?-1:0;if(s&&s!==side){if(side){n++;halves[2*i<v.length?0:1]++}side=s}});
    // (it swings in both halves of the bond; an asterisk at one atom bends the line there only)
    // (a wedge widens to one side of the way to a letter and sways as well, but its own axis is inked nearly all along)
    if(n>=3&&least<3){const P=[];for(let d=.1*l;d<=.9*l;d++){let c=0,k=0;for(let e=-R;e<=R;e++)if(ink(A.x+ux*d-uy*e,A.y+uy*d+ux*e)){c+=e;k++}if(k)P.push([d,c/k,k])}
      const m=P.length,mx=P.reduce((t,p)=>t+p[0],0)/m,my=P.reduce((t,p)=>t+p[1],0)/m;let xy=0,xx=0,on=0,all=0;for(const [x,y] of P){xy+=(x-mx)*(y-my);xx+=(x-mx)**2}
      for(let d=.1*l;d<=.75*l;d++){all++;const e=my+xy/xx*(d-mx);if(ink(A.x+ux*d-uy*e,A.y+uy*d+ux*e))on++}
      // (the wave of heavy lines covers its axis too, but turns back at least twice by a clear step each way; a wedge leans once)
      let turns=0,dir=0,top=v[0],low=v[0];for(const y of v){if(dir>=0&&y>top)top=y;if(dir<=0&&y<low)low=y;
        if(dir>=0&&top-y>.075*L){if(dir)turns++;dir=-1;low=y}else if(dir<=0&&y-low>.075*L){if(dir)turns++;dir=1;top=y}}
      if(on>.7*all&&(turns<2||v.some((y,i)=>i&&Math.abs(y-v[i-1])>.06*L)))return 0}
    // (straight over two fifths of its length: a line whose first part is bent by the lines of a C=O beside it)
    if(least<3){let far=0;for(let i=0;i<v.length;i++){let lo=v[i],hi=v[i],j=i;while(j<v.length&&Math.max(hi,v[j])-Math.min(lo,v[j])<=Math.max(1,.02*L)){hi=Math.max(hi,v[j]);lo=Math.min(lo,v[j]);j++}far=Math.max(far,j-i)}if(far>.4*v.length)return 0}
    return Math.max(least,halves[0]&&halves[1]&&!(off<(tilt?.38:.41)&&n<4)?n:0)};
  // (a corner of heavy and thin lines traced as three or more points: their mean lies beside it; it is where its three lines meet)
  nodes.forEach((n,v)=>{if(!alive[v]||!n.many||n.kind!=='pt'||adj[v].size!==3)return;const p=meet(v,-1),d=p&&tdist(p,n);if(d>.06*L&&d<.2*L)nodes[v]={...n,x:p.x,y:p.y}});
  // the point where the line from a corner to a letter meets the box of the letter
  const edgeOf=(A,l)=>{let best=null;for(const b of l.boxes){const p={x:Math.max(b.x,Math.min(A.x,b.x+b.w)),y:Math.max(b.y,Math.min(A.y,b.y+b.h))},d=tdist(A,p);if(!best||d<best.d)best={...p,d}}return best};
  // a wavy bond to a letter: linked in the graph (the corner is put back where its other bonds meet), or a wave that ends just
  // before a letter that has no bond
  const letters=nodes.map((n,w)=>alive[w]&&n.kind==='label'&&n.lab?.boxes?{lab:n.lab,w}:null).filter(Boolean),has=new Set(letters.map(l=>l.lab));
  for(const lab of t.labels||[])if(!has.has(lab)&&/^(H?O|O[A-Z]|HO|N|H2?N|S|HS|C|Me|Et|F|Cl|Br|R)/.test(lab.text||''))letters.push({lab,w:-1});
  // (a short wedge to an H beside other marks sways as well: an H is left to the style of its line)
  // (an O with two bonds, in a ring closed over it, as well)
  // (an O twice: both of its bonds can be waves)
  for(const {lab,w} of letters.concat(letters.filter(l=>l.w>=0&&l.lab.text==='O'))){if(w>=0&&adj[w].size>(lab.text==='O'?2:1)||lab.text==='H')continue;
    // (half: an O with one bond, whose other one is the wave)
    const half=w>=0&&lab.text==='O'&&adj[w].size===1,lone=w<0||!adj[w].size;let best=null;
    for(let v=0;v<nodes.length;v++){if(!alive[v]||nodes[v].kind!=='pt'||!lone&&!half&&!adj[w].has(v)||adj[v].size<(lone?1:2))continue;const far=half&&!adj[w].has(v);if(far&&adj[v].size>3||w>=0&&out.some(p=>p.includes(v)&&p.includes(w)))continue;
      const met=!lone&&meet(v,far?-1:w);let A=met||nodes[v],e=edgeOf(A,lab);
      // (a wave drawn slanting to the letter: its first swing has pulled the corner well aside)
      const pulled=met&&tdist(met,nodes[v])>.12*L;
      if(e.d<.3*L||e.d>1.35*L||swings(A,e)<3&&!(!lone&&(adj[w].size===2||pulled)&&swings(A,e,true)>=3)){const m=lone&&adj[v].size===2&&meet(v,-1),q=m&&edgeOf(m,lab);if(!q||q.d<.3*L||q.d>1.1*L||swings(m,q,true)<3)continue;A=m;e=q}if(!best||e.d<best.d)best={v,A,e,d:e.d}}
    if(!best)continue;let id=w;
    if(id<0){let k=0,d=1/0;lab.boxes.forEach((b,i)=>{const q=tdist(best.A,{x:b.x+b.w/2,y:b.y+b.h/2});if(q<d&&/[A-Z]/.test(lab.text[i]||'')){d=q;k=i}});const b=lab.boxes[k];
      nodes.push({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',el:lab.text[k],text:lab.text,touch:lab.text[k],lab,from:[best.v]});adj.push(new Set());alive.push(true);id=nodes.length-1}
    nodes[best.v]={...nodes[best.v],x:best.A.x,y:best.A.y};if(lone||!adj[id].has(best.v)){adj[best.v].add(id);adj[id].add(best.v)}out.push([Math.min(best.v,id),Math.max(best.v,id)])}
  for(let v=0;v<nodes.length;v++){if(!alive[v]||nodes[v].kind!=='pt')continue;
    for(const w of [...adj[v]]){if(w<v||nodes[w].kind!=='pt')continue;
      // (traced at its full length: the swing alone, over at least two and a half waves)
      if(tdist(nodes[v],nodes[w])>.75*L){if(tdist(nodes[v],nodes[w])<1.35*L&&(swings(nodes[v],nodes[w])>=5||swings(nodes[v],nodes[w])>=4&&swings(nodes[v],nodes[w],true)>=5)){
          // (its first swing pulls the corner aside: put back where the two other bonds meet)
          for(const [i,j] of [[v,w],[w,v]]){const p=meet(i,j);if(p&&Math.hypot(p.x-nodes[i].x,p.y-nodes[i].y)<.3*L)nodes[i]={...nodes[i],x:p.x,y:p.y}}
          out.push([v,w])}continue}
      // (a wave drawn shorter than the other bonds, to an end without a letter)
      if(tdist(nodes[v],nodes[w])>.45*L&&[v,w].some(e=>adj[e].size===1)&&swings(nodes[v],nodes[w])>=3&&swings(nodes[v],nodes[w],true)>=3){out.push([v,w]);continue}
      const a=meet(v,w),b=meet(w,v);if(!a&&!b)continue;const A=a||nodes[v],B=b||nodes[w],d=tdist(A,B);if(d<.75*L||d>1.35*L||d<tdist(nodes[v],nodes[w])+.15*L||swings(A,B)<3)continue;
      nodes[v]={...nodes[v],x:A.x,y:A.y};nodes[w]={...nodes[w],x:B.x,y:B.y};out.push([v,w])}}
  // (a bond of a ring of up to eight atoms is not drawn as a wave: it leaves the ring at a centre left open)
  const ringed=(v,w)=>{let q=[v];const seen=new Set(q);for(let d=0;d<7&&q.length;d++){const n=[];for(const a of q)for(const b of adj[a]){if(a===v&&b===w||seen.has(b))continue;if(b===w)return true;seen.add(b);n.push(b)}q=n}return false};
  // (but for a ring O with waves on both sides: an oxirane whose side is left open)
  const both=v=>nodes[v].kind==='label'&&adj[v].size===2&&[...adj[v]].every(w=>out.some(p=>p.includes(v)&&p.includes(w)));
  return out.filter(([v,w])=>both(v)||both(w)||!ringed(v,w))}
const TRACE_GROUPS={SF5:'SFFFFF',Me:'C',Et:'CC',Pr:'CCC',iPr:'CCC',Bu:'CCCC',tBu:'CCCC',Ph:'CCCCCC',Bn:'CCCCCCC',Ac:'CCO',Bz:'CCCCCCCO',
  Boc:'CCCCCOO',Ts:'CCCCCCCSOO',Ms:'CSOO',Tf:'CFFFSOO',TBS:'Si'+'C'.repeat(6),TBDMS:'Si'+'C'.repeat(6),TMS:'SiCCC',TES:'Si'+'C'.repeat(6),
  TIPS:'Si'+'C'.repeat(9),TBDPS:'Si'+'C'.repeat(16),Cbz:'C'.repeat(8)+'OO',PMB:'C'.repeat(8)+'O',MOM:'CCO',Piv:'CCCCCO',Ang:'CCCCCO',Tig:'CCCCCO',Cy:'CCCCCC',
  nPr:'CCC',nBu:'CCCC',sBu:'CCCC',iBu:'CCCC',Phth:'C'.repeat(8)+'OO',Bpin:'BOO'+'C'.repeat(6),
  Tr:'C'.repeat(19),Trt:'C'.repeat(19),Fmoc:'C'.repeat(15)+'OO',Fm:'C'.repeat(14),Lev:'CCCCCOO',SEM:'SiCCCCCCO',Tol:'C'.repeat(7),Mes:'C'.repeat(9),Dipp:'C'.repeat(12),PMP:'C'.repeat(7)+'O',THP:'CCCCCO',DMTr:'C'.repeat(21)+'OO',MMTr:'C'.repeat(20)+'O'};
// A capital C, O or S read as lower case at the start of a label (oMe, cOOH) or the C of NC, and Cl read with a lower-case c or a capital I.
function labelCase(text){return text.replace(/^[cos](?=[A-Z]|$)/,x=>x.toUpperCase()).replace(/^Nc$/,'NC').replace(/^cr$/,'Cr').replace(/^[cC][lI]$/,'Cl').replace(/^[cC][oO]{2}H$/,'COOH').replace(/A[Il]{2}y[Il]/,'Allyl').replace(/([SO])T[oO][Il]$/,'$1Tol').replace(/CO[cC][Il]$/,'COCl')}
// A sugar written on an oxygen, O\u03b2-D-Glu: the O, the Greek letter (which the letter reader does not know), the hyphens, D or L and
// the name are read as separate pieces; they are joined into one label. Greek: a tall mark is a beta, one of x-height an alpha.
const SUGARS=[[/^[GCOQco0e6][lI1i|]u$/,'Glu'],[/^[GCOQco0e6][lI1i|]c$/,'Glc'],[/^[GCOQco0e6]a[lI1i|]$/,'Gal'],[/^Xy[lI1i|]$/,'Xyl'],[/^Rha$/,'Rha'],[/^Ara$/,'Ara'],[/^Man$/,'Man'],[/^Fuc$/,'Fuc']];
function sugarLabels(t){
  if(!t?.labels||!t.blobs)return t;const cap=t.cap,gone=new Set(),used=new Set(),made=[];
  const one=l=>({x:l.boxes[0].x,y:l.boxes[0].y,h:l.boxes[0].h,r:Math.max(...l.boxes.map(b=>b.x+b.w))}),mid=b=>b.y+b.h/2;
  for(const o of t.labels){const m=/^[Oo0]([Bp8aS]?)$/.exec(o.text);if(!m||gone.has(o))continue;
    let right=one(o).r;const y0=mid(o.boxes[0]),h0=o.boxes[0].h,marks=[],labs=[];let greek='';
    const next=(list,box,ok)=>list.filter(b=>{const q=box(b);return q&&q.x-right>-.12*cap&&q.x-right<.5*cap&&Math.abs(mid(q)-y0)<.4*cap&&ok(q)}).sort((a,b)=>box(a).x-box(b).x)[0];
    const blob=ok=>{const b=next(t.blobs.filter(b=>!used.has(b)&&!marks.includes(b)),b=>b.box,ok);if(b){marks.push(b);right=b.box.x+b.box.w}return b};
    const dash=()=>blob(q=>q.w<.65*cap&&q.h<.3*cap&&q.w>1.3*q.h);
    if(m[1])greek=o.boxes[o.boxes.length-1].h>1.1*h0?'\u03b2':m[1]==='a'?'\u03b1':'';
    else{const b=blob(q=>q.h>.55*h0&&q.h<1.5*h0&&q.w<1.1*cap&&q.w>.35*cap);if(b)greek=b.box.h>1.08*h0?'\u03b2':b.box.h<.88*h0?'\u03b1':''}
    if(!greek)continue;dash();
    const lab=re=>{const l=next(t.labels.filter(l=>l!==o&&!labs.includes(l)),l=>({...l.boxes[0]}),()=>true);if(!l||!re(l.text))return null;labs.push(l);right=one(l).r;return l.text};
    const dl=lab(x=>/^[DL]$/.test(x));if(dl)dash();
    const nm=lab(x=>SUGARS.some(([re])=>re.test(x)));if(!nm)continue;
    const text='O'+greek+'-'+(dl?dl+'-':'')+SUGARS.find(([re])=>re.test(nm))[1];
    labs.forEach(l=>gone.add(l));gone.add(o);marks.forEach(b=>used.add(b));
    made.push([o,{...o,text,boxes:[...o.boxes,...marks.map(b=>b.box),...labs.flatMap(l=>l.boxes)].sort((a,b)=>a.x-b.x),sugar:true}])}
  if(!made.length)return t;
  return {...t,labels:t.labels.filter(l=>!gone.has(l)).concat(made.map(x=>x[1])),blobs:t.blobs.filter(b=>!used.has(b))}}
// t-Bu, i-Pr, n-Pr: the small letter, its hyphen and the group are read apart (and the hyphen as a short line). They are joined
// into one label; the box of the hyphen keeps its line out of the bonds.
function hyphenLabels(t){
  if(!t?.labels)return t;const cap=t.cap,gone=new Set(),made=new Map();
  // (Br read as BI in letters with serifs, where the r is lower than the B; Bi has a tall i. A lone r as tall as a capital is an F)
  t={...t,labels:t.labels.map(l=>/^B[Il]$/.test(l.text)?{...l,text:l.boxes[1].h<.82*l.boxes[0].h?'Br':'Bi'}:l.text==='r'&&l.boxes[0].h>.9*cap&&l.boxes[0].w>.55*l.boxes[0].h?{...l,text:'F'}:l)};
  // (Pd or Pb: the tall stem of the small letter stands on its right or on its left)
  t={...t,labels:t.labels.map(l=>{if(!/^P[bd]$/.test(l.text)||l.boxes.length!==2||!t.weak)return l;const b=l.boxes[1];let a=0,z=0;
    for(let y=b.y;y<b.y+.28*b.h;y++)for(let x=b.x;x<b.x+b.w;x++)if(t.weak[Math.round(y)*t.W+x]){if(x<b.x+.4*b.w)a++;else if(x>b.x+.6*b.w)z++}
    return z>2*a&&z>0?{...l,text:'Pd'}:a>2*z&&a>0?{...l,text:'Pb'}:l})};
  // (the i of i-Bu or i-Pr, its stem not read or read as an I: a thin stem before a hyphen and the group, its dot above it)
  t={...t,labels:t.labels.map(l=>{if(!/^I(Bu|Pr)/.test(l.text)||l.boxes.length!==l.text.length)return l;const b=l.boxes[0];
    return (t.blobs||[]).some(d=>d.box.w<.35*cap&&d.box.h<.35*cap&&d.box.y+d.box.h<=b.y+.1*cap&&b.y-d.box.y-d.box.h<.3*cap&&Math.abs(d.box.x+d.box.w/2-b.x-b.w/2)<.3*cap)?{...l,text:'i'+l.text.slice(1)}:l})};
  for(const l of t.labels.filter(l=>/^(Bu|Pr)/.test(l.text))){const q=l.boxes[0],foot=q.y+q.h,stem=b=>b.w<.45*cap&&b.h>.5*cap&&b.h<1.05*cap&&Math.abs(b.y+b.h-foot)<.2*cap&&q.x-b.x-b.w>.15*cap&&q.x-b.x-b.w<.95*cap;
    const o=t.labels.find(o=>o.text==='I'&&o.boxes.length===1&&stem(o.boxes[0])),m=o?null:(t.blobs||[]).find(m=>stem(m.box)),b=o?o.boxes[0]:m?.box;if(!b)continue;
    const dot=(t.blobs||[]).find(d=>d!==m&&d.box.w<.35*cap&&d.box.h<.35*cap&&d.box.y+d.box.h<=b.y+.1*cap&&b.y-d.box.y-d.box.h<.3*cap&&Math.abs(d.box.x+d.box.w/2-b.x-b.w/2)<.3*cap);if(!dot)continue;
    const y0=dot.box.y,box={x:Math.min(b.x,dot.box.x),y:y0,w:Math.max(b.x+b.w,dot.box.x+dot.box.w)-Math.min(b.x,dot.box.x),h:b.y+b.h-y0};
    t={...t,labels:[...t.labels.filter(x=>x!==o),{...(o||{score:1}),text:'i',boxes:[box]}],blobs:t.blobs.filter(x=>x!==dot&&x!==m)}}
  // (the small 3 of CH3O read as an S: smaller than the letter after it, lower, and close behind CH: one label)
  for(const o of t.labels){if(!/^S[ON]$/.test(o.text)||o.boxes.length!==2)continue;const [q,b]=o.boxes;if(q.h>.85*b.h||q.y<b.y+.25*b.h)continue;
    const l=t.labels.find(l=>/^CH$/.test(l.text)&&l.boxes.length===2&&q.x-l.boxes[1].x-l.boxes[1].w>-.1*cap&&q.x-l.boxes[1].x-l.boxes[1].w<.35*cap&&Math.abs(l.boxes[1].y+l.boxes[1].h-b.y-b.h)<.2*cap);
    if(l)t={...t,labels:t.labels.filter(x=>x!==o).map(x=>x===l?{...l,text:'CH3'+o.text[1],chars:[...(l.chars||[]),...(o.chars||[])],boxes:[...l.boxes,...o.boxes]}:x)}}
  for(const o of t.labels){if(!/^(O|S|N|NH|HN|CO|COO|SO)?[tnis]$/.test(o.text)||o.boxes.length!==o.text.length||gone.has(o))continue;const b=o.boxes[o.boxes.length-1];
    const l=t.labels.find(l=>l!==o&&!gone.has(l)&&/^(B(u|tt|tI|It|II|ti)|Pr)(O|S|N|HN|O2C|OOC)?$/.test(l.text)&&Math.abs(l.boxes[0].y+l.boxes[0].h-b.y-b.h)<.25*cap&&l.boxes[0].x-b.x-b.w>.15*cap&&l.boxes[0].x-b.x-b.w<.95*cap);
    if(!l)continue;const q=l.boxes[0],x=b.x+b.w,y=b.y+b.h*.35;gone.add(o);gone.add(l);
    made.set(l,{...l,text:o.text+(/^Pr/.test(l.text)?l.text:l.text.replace(/^B(tt|tI|It|II|ti)/,'Bu')),boxes:[...o.boxes,{x,y,w:q.x-x,h:.35*b.h,hy:1},...l.boxes]})}
  if(!made.size)return t;
  const inside=p=>[...made.values()].some(l=>{const b=l.boxes.find(b=>b.hy);return p.x>b.x-.2*cap&&p.x<b.x+b.w+.2*cap&&p.y>b.y-.2*cap&&p.y<b.y+b.h+.2*cap});
  return {...t,labels:t.labels.flatMap(l=>made.has(l)?[made.get(l)]:gone.has(l)?[]:[l]),blobs:(t.blobs||[]).filter(b=>!inside(b))}}
// p-Tol and p-Br-C6H4: the small p (with its tail below the line), the hyphens, the group and the low digits are read apart
function paraLabels(t){
  if(!t?.labels||!t.blobs)return t;const cap=t.cap,gone=new Set(),used=new Set(),made=[];
  for(const l of t.labels){const m=/^To[lI1]$|^(Br|Cl|F|I|Me|MeO|OMe|HO)$/.exec(l.text);if(!m||gone.has(l)||l.boxes.length!==l.text.length)continue;const a=l.boxes[0],foot=a.y+a.h;
    const hy=(x,side)=>t.blobs.find(b=>b.box&&!used.has(b)&&b.box.h<.32*cap&&b.box.w>.25*cap&&b.box.w<.75*cap&&(side<0?x-b.box.x-b.box.w:b.box.x-x)>-.05*cap&&(side<0?x-b.box.x-b.box.w:b.box.x-x)<.35*cap&&b.box.y>foot-.62*cap&&b.box.y+b.box.h<foot-.08*cap);
    const h1=hy(a.x,-1);if(!h1)continue;
    const isP=b=>b&&b.h>.8*cap&&b.h<1.25*cap&&b.w>.4*cap&&b.w<cap&&b.y+b.h>foot+.12*cap&&b.y>foot-cap&&h1.box.x-b.x-b.w>-.1*cap&&h1.box.x-b.x-b.w<.35*cap;
    const p=t.blobs.find(b=>isP(b.box))||t.labels.find(o=>o!==l&&o.boxes.length===1&&isP(o.boxes[0]));if(!p)continue;const pb=p.box||p.boxes[0];
    const hyBox=b=>({x:b.x,y:b.y,w:b.w,h:b.h,hy:1});let text='p'+(m[1]||'Tol'),boxes=[pb,hyBox(h1.box),...l.boxes];const own=[p,h1,l];
    if(m[1]){const e=l.boxes[l.boxes.length-1],h2=hy(e.x+e.w,1),all=[...t.blobs.map(b=>({b:b.box,o:b})),...t.labels.filter(o=>o!==l).flatMap(o=>o.boxes.map(b=>({b,o})))].filter(q=>q.b&&!used.has(q.o));let x=(h2?h2.box.x+h2.box.w:e.x+e.w),ok=true;if(h2){boxes.push(hyBox(h2.box));own.push(h2)}
      for(const [ch,low] of [['C',0],['6',1],['H',0],['4',1]]){const q=all.filter(({b})=>b.x-x>-.12*cap&&b.x-x<.35*cap&&(low?b.h>.4*cap&&b.h<.9*cap&&b.y+b.h>foot+.06*cap&&b.y+b.h<foot+.6*cap:b.h>.85*cap&&b.h<1.15*cap&&Math.abs(b.y+b.h-foot)<.12*cap)).sort((u,v)=>u.b.x-v.b.x)[0];
        if(!q||!low&&q.o.text&&!q.o.text.includes(ch)){ok=false;break}boxes.push(q.b);own.push(q.o);x=q.b.x+q.b.w}
      if(!ok)continue;text+='C6H4'}
    own.forEach(o=>(o.boxes?gone:used).add(o));made.push({...l,text,boxes,chars:boxes.filter(b=>!b.hy).map((b,k)=>text[k]),chain:true})}
  return made.length?{...t,labels:t.labels.filter(l=>!gone.has(l)).concat(made),blobs:t.blobs.filter(b=>!used.has(b))}:t}
// The K of a potassium salt right beside its O (OK, KO), a letter no other reading takes: read by its shape
function saltK(t){
  if(!t?.weak||!t.graph||!t.labels?.some(l=>l.text==='O'))return t;const {W,H,cap}=t;let st=null;const boxes=[],made=new Map();
  for(const l of t.labels){if(l.text!=='O'||l.boxes.length!==1)continue;const o=l.boxes[0];st??=components(t.weak,W,H).stats;
    const c=st.find(s=>{if(!s||s.h<.88*o.h||s.h>1.12*o.h||s.w<.5*o.h||s.w>1.1*o.h||Math.abs(s.y+s.h/2-o.y-o.h/2)>.1*o.h)return false;const g=Math.max(s.x-o.x-o.w,o.x-s.x-s.w);return g>-.05*cap&&g<.35*cap&&!t.labels.some(q=>q.boxes.some(b=>b.x<s.x+s.w&&b.x+b.w>s.x&&b.y<s.y+s.h&&b.y+b.h>s.y))});
    if(!c)continue;const sc=scoreOf(t,c,'KXHNRMAVY');if(sc.K<.64||Object.entries(sc).some(([ch,v])=>ch!=='K'&&v>sc.K-.1))continue;
    const b={x:c.x,y:c.y,w:c.w,h:c.h,area:c.area};boxes.push(b);made.set(l,b.x>o.x?{...l,text:'OK',boxes:[o,b],chars:['O','K']}:{...l,text:'KO',boxes:[b,o],chars:['K','O']})}
  if(!boxes.length)return t;const u=withoutBoxes(t,boxes);return {...u,labels:u.labels.map(l=>made.get(l)||l)}}
// The i of Si left out of its label: a thin stem right after the S on its line, with a dot above it
function siliconI(t){
  if(!t?.blobs||!t.labels?.some(l=>/S$/.test(l.text)))return t;const cap=t.cap,used=new Set();
  const labels=t.labels.map(l=>{if(!/^O?S$/.test(l.text)||l.boxes.length!==l.text.length)return l;const s=l.boxes[l.boxes.length-1],foot=s.y+s.h;
    const stem=t.blobs.find(b=>b.box&&b.box.w<.32*cap&&b.box.h>.6*cap&&b.box.h<.92*cap&&Math.abs(b.box.y+b.box.h-foot)<.12*cap&&b.box.x-s.x-s.w>-.05*cap&&b.box.x-s.x-s.w<.35*cap);if(!stem)return l;
    const dot=t.blobs.find(b=>b!==stem&&b.box&&b.box.w<.32*cap&&b.box.h<.32*cap&&b.box.y+b.box.h<=stem.box.y+.02*cap&&stem.box.y-b.box.y-b.box.h<.3*cap&&Math.abs(b.box.x+b.box.w/2-stem.box.x-stem.box.w/2)<.2*cap);if(!dot)return l;
    used.add(stem);used.add(dot);const x=Math.min(stem.box.x,dot.box.x),y=dot.box.y;return {...l,text:l.text+'i',boxes:[...l.boxes,{x,y,w:Math.max(stem.box.x+stem.box.w,dot.box.x+dot.box.w)-x,h:stem.box.y+stem.box.h-y}],chars:[...(l.chars||[...l.text]),'i']}});
  return used.size?{...t,labels,blobs:t.blobs.filter(b=>!used.has(b))}:t}
// A Me written with its e below the M: one label
function stackedMe(t){
  if(!t?.labels?.some(l=>l.text==='M'))return t;let labels=t.labels;
  for(const m of labels.filter(l=>l.text==='M'&&l.boxes.length===1)){const b=m.boxes[0],e=labels.find(l=>/^[ec]$/.test(l.text)&&l.boxes.length===1&&(q=>q.y>b.y+b.h-.1*t.cap&&q.y<b.y+b.h+.45*t.cap&&q.x+q.w/2>b.x-.1*t.cap&&q.x+q.w/2<b.x+b.w+.1*t.cap)(l.boxes[0]));
    if(e)labels=labels.filter(l=>l!==e&&l!==m).concat({...m,text:'Me',boxes:[b,e.boxes[0]],chars:['M','e'],chain:true})}
  return labels===t.labels?t:{...t,labels}}
// The last piece of a thin line that fades on its way, read as an i or l: a stroke no wider than the line, on its way beyond a loose end
// (shorter than a letter: an I of full height is an iodine)
function lineEnd(t){
  if(!t?.labels||!t.graph)return t;const cap=t.cap,P=t.graph.nodes,A=t.graph.adj,gone=new Set(),to=new Map();
  for(const l of t.labels){if(!/^[iIl1|]$/.test(l.text)||l.boxes.length!==1)continue;const b=l.boxes[0];if(b.w>.22*cap||b.h<.4*cap||b.h>.85*cap||t.labels.some(o=>o!==l&&o.boxes.some(q=>Math.hypot(Math.max(q.x-b.x-b.w,b.x-q.x-q.w,0),Math.max(q.y-b.y-b.h,b.y-q.y-q.h,0))<.6*cap)))continue;
    const ends=[{x:b.x+b.w/2,y:b.y},{x:b.x+b.w/2,y:b.y+b.h-1}];
    P.forEach((n,i)=>{if(A[i].size!==1||gone.has(l)||to.has(i))return;const m=P[[...A[i]][0]],[p,q]=Math.hypot(n.x-ends[0].x,n.y-ends[0].y)<Math.hypot(n.x-ends[1].x,n.y-ends[1].y)?ends:[ends[1],ends[0]],d=Math.hypot(q.x-m.x,q.y-m.y),z=Math.hypot(n.x-m.x,n.y-m.y);
      if(Math.hypot(p.x-n.x,p.y-n.y)>.35*cap||z<1.2*cap||((n.x-m.x)*(q.x-m.x)+(n.y-m.y)*(q.y-m.y))/(d*z)<.996||d<z+.3*cap)return;gone.add(l);to.set(i,q)})}
  return gone.size?{...t,labels:t.labels.filter(l=>!gone.has(l)),graph:{...t.graph,nodes:P.map((p,i)=>to.has(i)?{...p,...to.get(i)}:p)}}:t}
// An upright stroke read as the letter I (iodine) that is a line of the drawing: the short bond from an N to its methyl group,
// which ends clear of the letter, or the inner line of a double bond. A bond runs to an iodine; to such a stroke none does.
function strokeLabels(t){
  if(!t?.labels||!t.graph||!t.weak)return t;const cap=t.cap,P=t.graph.nodes,A=t.graph.adj,add=[],gone=new Set(),back=[];
  const lens=[];P.forEach((p,i)=>{for(const j of A[i])if(j>i)lens.push(Math.hypot(P[j].x-p.x,P[j].y-p.y))});lens.sort((x,y)=>x-y);const L=lens[lens.length*.6|0]||2*cap;
  for(const l of t.labels){if(l.text!=='I'||l.boxes.length!==1)continue;const b=l.boxes[0];if(b.w>.4*b.h)continue;
    const row=y=>{let n=0,v=0;for(let x=b.x;x<b.x+b.w;x++)if(t.weak[y*t.W+x]){n++;v+=x}return n?v/n:null},e=Math.max(1,Math.round(.1*b.h)),x0=row(b.y+e),x1=row(b.y+b.h-1-e);if(x0===null||x1===null)continue;
    const k=(x1-x0)/(b.h-1-2*e),p={x:x0-k*e,y:b.y},q={x:x1+k*e,y:b.y+b.h-1},len=Math.hypot(q.x-p.x,q.y-p.y),ux=(q.x-p.x)/len,uy=(q.y-p.y)/len,cx=(p.x+q.x)/2,cy=(p.y+q.y)/2;
    // a wedge from a stereocentre straight to a drawn H: two or more lines meet at one end of the stroke, the H lies past the other
    {const at=e=>P.filter((n,i)=>A[i].size&&Math.hypot(n.x-e.x,n.y-e.y)<.45*cap).reduce((v,n)=>v+A[P.indexOf(n)].size,0),
      isH=(e,sx,sy)=>t.labels.some(o=>{if(o===l||o.text!=='H')return false;const h=o.boxes[0],vx=h.x+h.w/2-e.x,vy=h.y+h.h/2-e.y,al=vx*sx+vy*sy;return al>0&&al<1.5*cap&&Math.abs(vx*sy-vy*sx)<.3*cap});
      const up=isH(p,-ux,-uy)&&at(q)>=2,dn=isH(q,ux,uy)&&at(p)>=2;
      if(up!==dn){const c=up?q:p;add.push([p,q],...P.filter((n,i)=>A[i].size&&Math.hypot(n.x-c.x,n.y-c.y)<.45*cap).map(n=>[n,c]));gone.add(l);back.push(b);continue}}
    // a line of the drawing that ends at the stroke and points at its middle: the bond of an iodine
    if(P.some((n,i)=>{if(A[i].size!==1)return false;const m=P[[...A[i]][0]],d=Math.hypot(Math.max(b.x-n.x,0,n.x-b.x-b.w),Math.max(b.y-n.y,0,n.y-b.y-b.h)),w=Math.hypot(cx-m.x,cy-m.y)||1,z=Math.hypot(n.x-m.x,n.y-m.y)||1;
      return d<.8*cap&&((cx-m.x)*(n.x-m.x)+(cy-m.y)*(n.y-m.y))/(w*z)>.94}))continue;
    // beside a bond, along it
    const beside=P.some((n,i)=>[...A[i]].some(j=>{if(j<i)return false;const m=P[j],z=Math.hypot(m.x-n.x,m.y-n.y);if(z<len)return false;const vx=(m.x-n.x)/z,vy=(m.y-n.y)/z,al=(cx-n.x)*vx+(cy-n.y)*vy,off=Math.abs((cx-n.x)*vy-(cy-n.y)*vx);
      return Math.abs(vx*ux+vy*uy)>.97&&al>.3*z&&al<.7*z&&off>.08*L&&off<.35*L}));
    // in line with an N above or below it, clear of the letter
    const atN=t.labels.some(o=>{if(o===l||!/^N$/.test(o.text))return false;const n=o.boxes[0],nx=n.x+n.w/2,ny=n.y+n.h/2,gap=Math.max(n.y-b.y-b.h,b.y-n.y-n.h);
      return gap>.1*cap&&gap<.9*cap&&Math.abs((nx-cx)*uy-(ny-cy)*ux)<.35*cap});
    if(beside||atN){add.push([p,q]);gone.add(l)}}
  if(!add.length)return t;
  const nodes=P.map(n=>({...n})),adj=A.map(x=>new Set(x));
  const made=new Map(),put=e=>{const k=P.indexOf(e);if(k>=0)return k;if(!made.has(e)){made.set(e,nodes.length);nodes.push({...e,kind:'pt'});adj.push(new Set())}return made.get(e)};
  for(const [p,q] of add){const i=put(p),j=put(q);adj[i].add(j);adj[j].add(i)}
  let mask=t.mask;if(back.length&&mask){mask=mask.slice();for(const b of back)for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++)if(t.weak[y*t.W+x])mask[y*t.W+x]=1}
  return {...t,mask,graph:{...t.graph,nodes,adj},labels:t.labels.filter(l=>!gone.has(l))}}
// Words in round brackets beside the structure, (ref 49) or (21%), are no part of it: a "(" and a ")" of one height, taller than the
// letters, with at least three marks between them, all of letter size, and clear of everything on both sides. They are taken out.
function captionLabels(t){
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,C=components(t.weak,W,H),st=C.stats;
  // which way a tall thin mark bows: -1 like "(", 1 like ")", 0 straight
  const bow=k=>{const s=st[k];if(s.h<1.05*cap||s.h>2.2*cap||s.w>.45*s.h)return 0;const at=(a,b)=>{let n=0,v=0;for(let y=s.y+Math.floor(a*s.h);y<s.y+Math.ceil(b*s.h);y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k){n++;v+=x}return n?v/n:null};
    const top=at(0,.15),mid=at(.4,.6),low=at(.85,1);if(top===null||mid===null||low===null)return 0;const a=mid-top,b=mid-low,e=.04*s.h;return a>e&&b>e?1:a<-e&&b<-e?-1:0};
  const open=[],close=[];for(let k=1;k<=C.n;k++){const b=bow(k);if(b)(b<0?open:close).push(k)}
  const boxes=[];
  for(const i of open)for(const j of close){const a=st[i],b=st[j];if(b.x<=a.x+a.w||b.x-a.x>14*cap||Math.abs(a.y-b.y)>.15*a.h||Math.abs(a.h-b.h)>.15*a.h)continue;
    const box={x:a.x-2,y:Math.min(a.y,b.y)-2,w:b.x+b.w-a.x+4,h:Math.max(a.h,b.h)+4},pad=.6*cap;let n=0,clear=true;
    for(let k=1;k<=C.n&&clear;k++){if(k===i||k===j)continue;const q=st[k];if(q.x+q.w<box.x-pad||q.x>box.x+box.w+pad||q.y+q.h<box.y||q.y>box.y+box.h)continue;
      if(q.x>=a.x+.5*a.w&&q.x+q.w<=b.x+.5*b.w&&q.y>=box.y&&q.y+q.h<=box.y+box.h){if(q.h>.4*cap)n++}
      else for(let y=Math.max(0,box.y);y<Math.min(H,box.y+box.h)&&clear;y++)for(let x=Math.max(0,Math.floor(box.x-pad));x<Math.min(W,box.x+box.w+pad);x++)if(C.lab[y*W+x]===k){clear=false;break}}
    if(clear&&n>=3)boxes.push(box)}
  // a name with a number below the drawing (C-7-epi-6b): six or more marks close one behind the other on one line, two or more of
  // them short dashes at half height with a letter on both sides, and no line of the drawing anywhere near
  {const mk=[];for(let k=1;k<=C.n;k++){const s=st[k];if(s.h<1.6*cap&&s.w<1.6*cap&&s.w*s.h>.03*cap*cap)mk.push({k,s})}
    const dash=s=>s.w>.2*cap&&s.w<.65*cap&&s.h<.28*cap&&s.w>1.5*s.h,tall=s=>s.h>.6*cap,done=new Set();
    // (one dash is enough where the name is in bold print, its strokes a quarter thicker than those of the letters of the drawing, and
    // the lowest thing in the picture)
    const thick=m=>{let n=0,e=0;const {s,k}=m;for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k){n++;for(const [p,q] of [[1,0],[-1,0],[0,1],[0,-1]])if(C.lab[(y+q)*W+x+p]!==k){e++;break}}return 2*n/Math.max(1,e)},
      mean=z=>z.reduce((p,q)=>p+q,0)/z.length,titled=row=>{const own=new Set(row.map(m=>m.k)),top=Math.min(...row.map(m=>m.s.y)),rest=mk.filter(m=>!own.has(m.k)&&tall(m.s)&&m.s.w<1.2*cap&&m.s.w>.4*cap);
        return rest.length>1&&rest.every(m=>m.s.y+m.s.h<top)&&mean(row.filter(m=>tall(m.s)).map(thick))>1.25*mean(rest.map(thick))};
    for(const a of mk){if(!tall(a.s)||done.has(a.k))continue;const foot=a.s.y+a.s.h,line=mk.filter(({s})=>dash(s)?s.y+s.h/2>foot-.6*cap&&s.y+s.h/2<foot-.12*cap:s.y+s.h>foot-.15*cap&&s.y+s.h<foot+.45*cap&&s.y>foot-1.3*cap&&s.h>.5*cap).sort((p,q)=>p.s.x-q.s.x);
      const row=[a];for(const m of line){const e=row[row.length-1].s;if(m.s.x<=e.x)continue;if(m.s.x-e.x-e.w>.45*cap)break;row.push(m)}
      const ds=row.filter((m,i)=>i&&i<row.length-1&&dash(m.s)&&tall(row[i-1].s)&&tall(row[i+1].s));if(row.length<7||!ds.length||ds.length<2&&!titled(row))continue;
      if(line.some(m=>m.s.x<a.s.x&&a.s.x-m.s.x-m.s.w<.45*cap&&m.s.x+m.s.w>a.s.x-2*cap))continue;
      const x0=a.s.x,x1=Math.max(...row.map(m=>m.s.x+m.s.w)),y0=foot-1.35*cap,y1=foot+.5*cap,own=new Set(row.map(m=>m.k)),pad=.5*cap;let clear=true;
      for(let k=1;k<=C.n&&clear;k++){const q=st[k];if(own.has(k)||q.x>x1+pad||q.x+q.w<x0-pad||q.y>y1||q.y+q.h<y0)continue;if(Math.max(q.w,q.h)<.5*cap&&q.x>=x0&&q.x+q.w<=x1)continue;
        for(let y=Math.max(0,Math.ceil(y0));y<Math.min(H,y1)&&clear;y++)for(let x=Math.max(0,Math.floor(x0-pad));x<Math.min(W,x1+pad);x++)if(C.lab[y*W+x]===k){clear=false;break}}
      if(!clear)continue;row.forEach(m=>done.add(m.k));boxes.push({x:Math.floor(x0)-2,y:Math.floor(y0),w:Math.ceil(x1-x0)+4,h:Math.ceil(y1-y0)})}}
  return withoutBoxes(t,boxes)}
// The reading without everything that lies in the given boxes.
// A letter that its bond runs into (F with the bond on the end of its arm) is one mark with the drawing and is not read. At a
// free line end, the ink beyond the bond is taken by itself: as tall as the other letters, upright, and clearly like one of
// the letters that end a bond. The letter is taken out of the lines, and the bond ends before it.
function joinedLetters(t){
  if(!t?.weak||!t.graph||t.labels.length<1)return t;const {W,H,cap}=t,found=[];let {nodes,adj}=t.graph;
  const at=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&t.weak[y*W+x]===1,th=Math.max(3,.15*cap),in1=(b,p)=>p.x>=b.x-1&&p.x<=b.x+b.w+1&&p.y>=b.y-1&&p.y<=b.y+b.h+1;
  if(t.labels.some(l=>l.boxes.some(b=>b.h<.6*cap&&b.h>.2*cap&&/^[A-Z]$/.test(l.text))))return t;
  // (lines that come from elsewhere and are long enough to be bonds, by the graph as traced)
  nodes.forEach((p,i)=>{for(const j of adj[i]){const q=nodes[j],l=tdist(p,q);if(l<1.1*cap||found.some(f=>in1(f.box,p)))continue;
      const ux=(p.x-q.x)/l,uy=(p.y-q.y)/l,near=t.labels.some(o=>o.text!=='H'&&o.boxes.some(b=>in1({x:b.x-.3*cap,y:b.y-.3*cap,w:b.w+.6*cap,h:b.h+.6*cap},p)));if(near)continue;
      // the ink around the end, without the bond itself
      const on=(x,y)=>{const a=(x-p.x)*ux+(y-p.y)*uy,o=Math.abs((x-p.x)*uy-(y-p.y)*ux);return a<.02*cap&&o<=th+.5};
      const R=Math.round(1.5*cap),seen=new Set(),st=[];let x0=1e9,y0=1e9,x1=-1,y1=-1,out=false;
      for(let y=Math.round(p.y-.2*cap);y<=p.y+.2*cap;y++)for(let x=Math.round(p.x-.2*cap);x<=p.x+.2*cap;x++)if(at(x,y)&&!on(x,y))st.push([x,y]);
      while(st.length&&!out){const [x,y]=st.pop(),k=y*W+x;if(seen.has(k)||!at(x,y)||on(x,y))continue;if(Math.abs(x-p.x)>R||Math.abs(y-p.y)>R){out=true;break}
        seen.add(k);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)st.push([x+dx,y+dy])}
      const w=x1-x0+1,h=y1-y0+1;if(out||h<.85*cap||h>1.12*cap||w<.4*cap||w>1.15*cap)continue;
      const m=new Uint8Array(w*h);for(const k of seen)m[(Math.floor(k/W)-y0)*w+k%W-x0]=1;
      const sc=scoreOf({weak:m,W:w},{x:0,y:0,w,h},'FONSHPCIBKXYTLEZVMUARDG'),[a,b]=Object.entries(sc).sort((x,y)=>y[1]-x[1]);
      if(!/^[FONS]$/.test(a[0])||a[1]<.6||a[1]-b[1]<.1)continue;
      found.push({ch:a[0],box:{x:x0,y:y0,w,h},i,j,ux,uy});break}});
  if(!found.length)return t;
  nodes=nodes.slice();adj=adj.map(a=>new Set(a));
  for(const f of found){const q=nodes[f.j],b=f.box;let e={...nodes[f.i]};for(let k=0;k<cap&&in1(b,e);k++)e={...e,x:e.x-f.ux,y:e.y-f.uy};
    nodes.push(e);adj.push(new Set([f.j]));adj[f.j].add(nodes.length-1);adj[f.j].delete(f.i);adj[f.i].delete(f.j)}
  const u=withoutBoxes({...t,graph:{...t.graph,nodes,adj}},found.map(f=>f.box));
  return {...u,labels:[...u.labels,...found.map(f=>({chars:[],boxes:[{...f.box,area:0}],text:f.ch}))]}}
// An O that its bonds run into (the O of a ring, of C=O or OH in a small, blurred drawing): a round white space all enclosed by
// ink, of the size of those in the O's that were read. It is taken out of the lines, and each bond ends at its edge.
function joinedRings(t){
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)m[i]=t.weak[i]?0:1;
  const os=t.labels.filter(l=>l.boxes.length===l.text.length).flatMap(l=>l.boxes.filter((b,i)=>l.text[i]==='O'&&b.h>.8*cap));if(!os.length)return t;
  // (four-connected, so that a ring closed only by corners stays closed)
  const lab=new Int32Array(W*H),holes=[];let n=0;
  for(let i=0;i<W*H;i++){if(!m[i]||lab[i])continue;n++;const st=[i];lab[i]=n;let x0=W,x1=0,y0=H,y1=0,area=0,edge=false;
    while(st.length){const k=st.pop(),x=k%W,y=(k-x)/W;area++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(!x||!y||x===W-1||y===H-1)edge=true;
      if(x&&m[k-1]&&!lab[k-1]){lab[k-1]=n;st.push(k-1)}if(x<W-1&&m[k+1]&&!lab[k+1]){lab[k+1]=n;st.push(k+1)}if(y&&m[k-W]&&!lab[k-W]){lab[k-W]=n;st.push(k-W)}if(y<H-1&&m[k+W]&&!lab[k+W]){lab[k+W]=n;st.push(k+W)}}
    const w=x1-x0+1,h=y1-y0+1;if(!edge&&w<1.1*cap&&h<1.1*cap&&h>.3*cap)holes.push({x:x0,y:y0,w,h,area,cx:(x0+x1+1)/2,cy:(y0+y1+1)/2})}
  const inb=(b,h)=>h.cx>b.x&&h.cx<b.x+b.w&&h.cy>b.y&&h.cy<b.y+b.h,ref=[];for(const b of os){const h=holes.find(h=>inb(b,h));if(h)ref.push({b,h})}
  // (measured on one O alone: only the O of an OH whose H was read)
  const besideH=b=>t.labels.findIndex(l=>l.text==='H'&&l.boxes.length===1&&Math.abs(l.boxes[0].y+l.boxes[0].h/2-b.y-b.h/2)<.25*cap&&Math.min(Math.abs(l.boxes[0].x-b.x-b.w),Math.abs(b.x-l.boxes[0].x-l.boxes[0].w))<.35*cap);
  if(!ref.length)return t;const med=v=>v.sort((a,b)=>a-b)[v.length>>1],hw=med(ref.map(r=>r.h.w)),hh=med(ref.map(r=>r.h.h)),bw=med(ref.map(r=>r.b.w)),bh=med(ref.map(r=>r.b.h));
  const found=holes.filter(h=>Math.abs(h.w/hw-1)<.25&&Math.abs(h.h/hh-1)<.25&&h.area>.66*h.w*h.h&&h.area<.9*h.w*h.h&&!t.labels.some(l=>l.boxes.some(b=>inb(b,h))))
    .map(h=>({x:Math.round(h.cx-bw/2),y:Math.round(h.cy-bh/2),w:Math.round(bw),h:Math.round(bh)})).filter(b=>ref.length>1||besideH(b)>=0);
  if(!found.length||found.length>Math.max(6,2*ref.length))return t;
  let nodes=t.graph.nodes.slice(),adj=t.graph.adj.map(a=>new Set(a));const boxes=[];
  for(const b of found){const e=.12*cap,cx=b.x+b.w/2,cy=b.y+b.h/2,within=p=>Math.hypot((p.x-cx)/(b.w/2+e),(p.y-cy)/(b.h/2+e))<=1;
    // (only where a bond comes in: a small ring of the drawing by itself is left)
    const cuts=[],n0=nodes.length;nodes.forEach((p,i)=>{if(within(p))return;for(const j of adj[i])if(within(nodes[j]))cuts.push([i,j])});if(!cuts.length)continue;
    for(const [i,j] of cuts){const p=nodes[i],q=nodes[j];let lo=0,hi=1;for(let k=0;k<12;k++){const u=(lo+hi)/2;within({x:p.x+(q.x-p.x)*u,y:p.y+(q.y-p.y)*u})?hi=u:lo=u}
      adj[i].delete(j);adj[j].delete(i);nodes.push({x:p.x+(q.x-p.x)*lo,y:p.y+(q.y-p.y)*lo,kind:'pt'});adj.push(new Set([i]));adj[i].add(nodes.length-1)}
    nodes.forEach((p,i)=>{if(within(p)){for(const j of adj[i])adj[j].delete(i);adj[i]=new Set()}});boxes.push(b);
    // (a bond that only passes along the side of the O, between it and its H: its two pieces are one line)
    for(let i=n0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const [a]=adj[i],[c]=adj[j];if(adj[i].size!==1||adj[j].size!==1||a===j)continue;const p=nodes[i],q=nodes[j],A=nodes[a],C=nodes[c],l=Math.hypot(C.x-A.x,C.y-A.y),off=v=>Math.abs((C.x-A.x)*(v.y-A.y)-(C.y-A.y)*(v.x-A.x))/l;
      if(l>1.2*cap&&off(p)<.1*cap&&off(q)<.1*cap&&off({x:cx,y:cy})>.3*b.w&&(p.x-A.x)*(q.x-p.x)+(p.y-A.y)*(q.y-p.y)>0){adj[i].add(j);adj[j].add(i)}}}
  if(!boxes.length)return t;const u=withoutBoxes({...t,graph:{...t.graph,nodes,adj}},boxes);
  // (the new line ends stand on the ring, some of them within the corners of its box: they stay)
  u.graph={...u.graph,adj};
  // (an H right beside it is the H of an OH)
  let labels=u.labels.slice();for(const b of boxes){const k=labels.findIndex(l=>l.text==='H'&&l.boxes.length===1&&Math.abs(l.boxes[0].y+l.boxes[0].h/2-b.y-b.h/2)<.25*cap&&Math.min(Math.abs(l.boxes[0].x-b.x-b.w),Math.abs(b.x-l.boxes[0].x-l.boxes[0].w))<.35*cap),o={...b,area:0};
    if(k<0)labels.push({chars:[],boxes:[o],text:'O'});else{const h=labels[k],after=h.boxes[0].x>b.x;labels[k]={...h,text:after?'OH':'HO',boxes:after?[o,h.boxes[0]]:[h.boxes[0],o]}}}
  return {...u,labels}}
// The H of an NH that a thick bond of the front passes over at one corner: beside an N that stands alone, a window of the size of the N is
// clearly an H, with paper all around it but where the bond comes in.
function barredNH(t){
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,ink=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&t.weak[y*W+x],add=new Map();let C=null;
  for(const l of t.labels){if(l.text!=='N'||l.boxes.length!==1)continue;const b=l.boxes[0],h=b.h,x0=b.x+b.w;let best=null;
    if(t.labels.some(o=>o!==l&&o.boxes.some(q=>q.x>x0-2&&q.x<x0+.35*cap&&Math.abs(q.y+q.h/2-b.y-h/2)<.4*h)))continue;
    let dark=0;for(let y=b.y+2;y<b.y+h-2;y++)for(let x=x0;x<x0+.3*cap;x++)if(ink(x,y)){dark++;break}if(dark<.85*(h-4))continue;
    for(let w=Math.round(.85*b.w);w<=1.15*b.w;w++)for(let y=b.y-2;y<=b.y+2;y++)for(let x=x0+1;x<=x0+.3*cap;x++){const sc=scoreOf({weak:t.weak,W},{x,y,w,h},'HNKMAXR');if(!best||sc.H>best.sc.H)best={x,y,w,h,sc}}
    if(!best||best.sc.H<.62||Object.entries(best.sc).some(([c,v])=>c!=='H'&&v>best.sc.H-.06))continue;
    // (joined to the drawing: an H of its own ink has been looked at as a letter before)
    C??=components(t.weak,W,H);const k=C.lab[Math.round(b.y+h/2)*W+Math.round(best.x+.12*best.w)];if(!k||Math.max(C.stats[k].w,C.stats[k].h)<1.6*cap)continue;
    const e=2,round=[];for(let x=0;x<best.w;x++)round.push([x,-e-1]);for(let y=0;y<h;y++)round.push([best.w+e,y]);for(let x=best.w-1;x>=0;x--)round.push([x,h+e]);for(let y=h-1;y>=0;y--)round.push([-e-1,y]);
    const on=round.map(([x,y])=>!!ink(best.x+x,best.y+y)),n=on.filter(Boolean).length,runs=on.filter((v,i)=>v&&!on[(i||on.length)-1]).length;if(!n||runs>2||n>.9*h)continue;
    add.set(l,{x:best.x,y:best.y,w:best.w,h,area:0})}
  if(!add.size)return t;const u=withoutBoxes(t,[...add.values()]),nodes=u.graph.nodes.slice(),adj=u.graph.adj.map(a=>new Set(a));
  // (the bond itself goes on over the H to the letter behind it)
  for(const h of add.values()){const in1=p=>p.x>=h.x-1&&p.x<=h.x+h.w+1&&p.y>=h.y-1&&p.y<=h.y+h.h+1;t.graph.nodes.forEach((q,j)=>{if(!in1(q))return;for(const i of t.graph.adj[j]){const p=t.graph.nodes[i],l=tdist(p,q);if(in1(p)||l<.6*cap)continue;
        const ux=(q.x-p.x)/l,uy=(q.y-p.y)/l,to=t.labels.find(o=>!add.has(o)&&o.boxes.some(b=>{const x=b.x+b.w/2-p.x,y=b.y+b.h/2-p.y,a=x*ux+y*uy;return a>l-.6*cap&&a<l+1.4*cap&&Math.abs(x*uy-y*ux)<.45*cap}));if(!to)continue;
        const b=to.boxes[0],a=Math.max(l-.6*cap,(b.x+b.w/2-p.x)*ux+(b.y+b.h/2-p.y)*uy-.65*cap);nodes.push({...q,x:p.x+ux*a,y:p.y+uy*a});adj.push(new Set([i]));adj[i].add(nodes.length-1);return}})}
  u.graph={...u.graph,nodes,adj};return {...u,labels:u.labels.map(l=>add.has(l)?{...l,text:'NH',boxes:[l.boxes[0],add.get(l)],chars:['N','H']}:l)}}
// An H that the last dash of its hashed bond runs into (a small, blurred picture): one mark somewhat larger than a letter, of which
// a window as large as the other H's is clearly an H.
function joinedH(t){t=barredNH(t);
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,hs=t.labels.flatMap(l=>l.boxes.length===l.text.length?l.boxes.filter((b,i)=>l.text[i]==='H'):[]);if(!hs.length)return t;
  const med=v=>v.sort((a,b)=>a-b)[v.length>>1],w=Math.round(med(hs.map(b=>b.w))),h=Math.round(med(hs.map(b=>b.h))),C=components(t.weak,W,H),boxes=[];
  if(hs.length>1)for(let k=1;k<=C.n;k++){const s=C.stats[k];if(s.w<.9*w||s.h<.9*h||s.w>2.15*w||s.h>2.15*h||s.w<=1.1*w&&s.h<=1.1*h||t.labels.some(l=>l.boxes.some(b=>b.x<s.x+s.w&&b.x+b.w>s.x&&b.y<s.y+s.h&&b.y+b.h>s.y)))continue;
    let best=null;const all=[];for(let y=s.y;y<=Math.max(s.y,s.y+s.h-h);y++)for(let x=s.x;x<=Math.max(s.x,s.x+s.w-w);x++){const m=new Uint8Array(w*h);let n=0;for(let v=0;v<h;v++)for(let u=0;u<w;u++)if(x+u<W&&y+v<H&&C.lab[(y+v)*W+x+u]===k){m[v*w+u]=1;n++}
        if(n<.35*s.area)continue;const sc=scoreOf({weak:m,W:w},{x:0,y:0,w,h},'HNKMAXR');if(sc.H>=.68&&!Object.entries(sc).some(([c,v])=>c!=='H'&&v>sc.H-.08))all.push({x,y,n,h:sc.H});if(n>=.65*s.area&&(!best||sc.H>best.sc.H))best={x,y,sc}}
    // (two H that touch, the one of NH and the one of HO beside it: together they are nearly all of the mark)
    if(!best||best.sc.H<.68){let two=null;for(const p of all)for(const q of all){if(q.y<p.y||q.y===p.y&&q.x<=p.x)continue;const ox=w-Math.abs(p.x-q.x),oy=h-Math.abs(p.y-q.y);if(ox>.15*w&&oy>.15*h||p.n+q.n<.86*s.area)continue;if(!two||p.h+q.h>two.v)two={v:p.h+q.h,p,q}}
      if(two){boxes.push({x:two.p.x,y:two.p.y,w,h,area:0},{x:two.q.x,y:two.q.y,w,h,area:0});continue}}
    if(!best||best.sc.H<.68||Object.entries(best.sc).some(([c,v])=>c!=='H'&&v>best.sc.H-.08))continue;boxes.push({x:best.x,y:best.y,w,h,area:0})}
  // (an H at the broad end of its solid wedge, joined to the whole structure by it: two upright strokes with a bar between them, found
  // by the lines traced through them; all around it is paper but for the one place where the wedge comes in)
  {const N=t.graph.nodes,A=t.graph.adj,ink=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&t.weak[y*W+x];
    for(let p=0;p<N.length;p++)for(const q of A[p]){if(q<p||Math.abs(N[p].y-N[q].y)>.2*h||Math.abs(N[p].x-N[q].x)<.4*w||Math.abs(N[p].x-N[q].x)>1.05*w||A[p].size<3||A[q].size<3)continue;
      const cx=(N[p].x+N[q].x)/2,cy=(N[p].y+N[q].y)/2;if(boxes.some(b=>Math.abs(b.x+w/2-cx)<w&&Math.abs(b.y+h/2-cy)<h)||t.labels.some(l=>l.boxes.some(b=>b.x<cx&&b.x+b.w>cx&&b.y<cy&&b.y+b.h>cy)))continue;let best=null;
      const R=Math.max(3,Math.round(.2*h));for(let y=Math.round(cy-h/2)-R;y<=cy-h/2+R;y++)for(let x=Math.round(cx-w/2)-R;x<=cx-w/2+R;x++){const sc=scoreOf({weak:t.weak,W},{x,y,w,h},'HNKMAXR');if(!best||sc.H>best.sc.H)best={x,y,sc}}
      if(!best||best.sc.H<.66||Object.entries(best.sc).some(([c,v])=>c!=='H'&&v>best.sc.H-.08))continue;
      const e=Math.max(2,Math.round(.1*h)),round=[];for(let x=-e;x<w+e;x++)round.push([x,-e-1]);for(let y=-e;y<h+e;y++)round.push([w+e,y]);for(let x=w+e;x>=-e;x--)round.push([x,h+e]);for(let y=h+e;y>=-e;y--)round.push([-e-1,y]);
      const on0=round.map(([x,y])=>!!ink(best.x+x,best.y+y)),z=Math.max(1,Math.round(.12*h)),near=(i,g)=>{for(let k=1;k<=z;k++)if(on0[(i+g*k+on0.length)%on0.length])return true;return false},on=on0.map((v,i)=>v||near(i,1)&&near(i,-1)),n=on.filter(Boolean).length,runs=on.filter((v,i)=>v&&!on[(i||on.length)-1]).length;
      if(runs!==1||n>.7*h||n<2)continue;boxes.push({x:best.x,y:best.y,w,h,area:0})}}
  if(!boxes.length)return t;const u=withoutBoxes(t,boxes);const mid=b=>b.y+b.h/2,used=new Set(),
    // (the H of HO or OH, right beside an O on its line)
    labels=u.labels.map(l=>{if(l.text!=='O'||l.boxes.length!==1)return l;const o=l.boxes[0],b=boxes.find(b=>!used.has(b)&&Math.abs(mid(b)-mid(o))<.15*cap&&(o.x-b.x-b.w>-.1*cap&&o.x-b.x-b.w<.3*cap||b.x-o.x-o.w>-.1*cap&&b.x-o.x-o.w<.3*cap));if(!b)return l;
      used.add(b);return b.x<o.x?{...l,text:'HO',boxes:[b,o],chars:['H','O']}:{...l,text:'OH',boxes:[o,b],chars:['O','H']}});
  return {...u,labels:[...labels,...boxes.filter(b=>!used.has(b)).map(b=>({chars:[],boxes:[b],text:'H'}))]}}
// A group written on a slant (CO2Me going up to the right): its letters follow one another along a sloping line. They are turned
// level, read one by one, and kept only when they make a group that is known as a whole.
function slantedText(t){
  if(!t?.labels||!t.weak||!t.blobs)return t;const {W,H,cap}=t,c=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
  const marks=[...t.labels.flatMap(l=>l.boxes.map((b,k)=>({b,l}))),...t.blobs.filter(q=>q.box&&q.box.h>.4*cap&&q.box.h<1.6*cap&&q.box.w<1.6*cap).map(q=>({b:q.box,q}))];
  for(const l of t.labels){if(!/^(CO|MeO|OC|Me|OMe|OAc|AcO)$/.test(l.text)||l.boxes.length<2)continue;
    const p=c(l.boxes[0]),q=c(l.boxes[1]),m=(q.y-p.y)/(q.x-p.x);if(!(Math.abs(m)>.15&&Math.abs(m)<.7))continue;const an=Math.atan(m),ux=Math.cos(an),uy=Math.sin(an);
    const at=b=>{const z=c(b),dx=z.x-p.x,dy=z.y-p.y;return [dx*ux+dy*uy,dy*ux-dx*uy]},row=marks.filter(({b})=>Math.abs(at(b)[1])<.5*cap).sort((x,y)=>at(x.b)[0]-at(y.b)[0]);
    let lo=row.findIndex(x=>x.l===l),hi=lo;while(hi+1<row.length&&at(row[hi+1].b)[0]-at(row[hi].b)[0]<1.5*cap)hi++;while(lo>0&&at(row[lo].b)[0]-at(row[lo-1].b)[0]<1.5*cap)lo--;
    const own=row.slice(lo,hi+1);if(own.length<4||own.length>9)continue;
    // the strip along the line, turned level
    const s0=at(own[0].b)[0]-cap,s1=at(own[own.length-1].b)[0]+cap,w=Math.round(s1-s0),h=Math.round(2.4*cap),m0=new Uint8Array(w*h),K=components(t.weak,W,H).lab,ids=new Set();
    for(const {b} of own)for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){const k=K[y*W+x];if(k)ids.add(k)}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=s0+x,v=y-h/2,X=Math.round(p.x+u*ux-v*uy),Y=Math.round(p.y+u*uy+v*ux);if(X>=0&&Y>=0&&X<W&&Y<H&&ids.has(K[Y*W+X]))m0[y*w+x]=1}
    const C=components(m0,w,h),L=[];for(let k=1;k<=C.n;k++){const s=C.stats[k];if(s.h<.35*cap)continue;const g=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)g[y*s.w+x]=C.lab[(s.y+y)*w+s.x+x]===k?1:0;L.push({s,g})}
    if(L.length!==own.length)continue;L.sort((a,b)=>a.s.x-b.s.x);const base=Math.max(...L.filter(a=>a.s.h>.85*cap).map(a=>a.s.y+a.s.h).sort((a,b)=>a-b).slice(0,1));
    let text='',ok=true;for(const {s,g} of L){const low=s.h<.85*cap&&s.y+s.h>base+.12*cap,[ch,v]=low?readDigit(g,s.w,s.h):readLetter(g,s.w,s.h);if(!(v>=.5)){ok=false;break}text+=low?ch:s.h>.85*cap?ch.toUpperCase():ch}
    if(!ok||!TRACE_FRAGS[text])continue;
    const gone=new Set(own.map(o=>o.l).filter(Boolean)),bl=new Set(own.map(o=>o.q).filter(Boolean));if([...gone].some(o=>o.boxes.some(b=>!own.some(z=>z.b===b))))continue;
    const boxes=own.map(o=>o.b),inside=n=>boxes.some(b=>n.x>=b.x-1&&n.x<=b.x+b.w+1&&n.y>=b.y-1&&n.y<=b.y+b.h+1),adj=t.graph.adj.map((a,i)=>inside(t.graph.nodes[i])?new Set():new Set([...a].filter(j=>!inside(t.graph.nodes[j]))));
    return slantedText({...t,graph:{...t.graph,adj},blobs:t.blobs.filter(q=>!bl.has(q)&&!inside(q)),labels:[...t.labels.filter(o=>!gone.has(o)),{chars:[...text],boxes,text,slant:true}]})}
  return t}
// H1 and H2: an H at the end of a line with a number of its own, small and low on its right (or raised), nothing else beside it. The
// atom is an H; the number stays part of its label.
function numberedH(t){
  if(!t?.labels||!t.weak||!t.graph)return t;const {W,cap}=t,mid=b=>b.y+b.h/2,boxes=[],mark=new Map();
  for(const l of t.labels){if(l.text!=='H'||l.boxes.length!==1)continue;const b=l.boxes[0];
    const all=[...(t.blobs||[]).filter(q=>q.box).map(q=>q.box),...t.labels.filter(o=>o!==l&&o.boxes.length===1).map(o=>o.boxes[0])],
      side=all.filter(q=>q.h>.4*b.h&&q.h<.85*b.h&&q.w<.75*b.h&&q.x-b.x-b.w>-.1*cap&&q.x-b.x-b.w<.35*cap&&(q.y+q.h>b.y+b.h+.08*cap&&mid(q)>b.y+.6*b.h&&q.y<b.y+b.h||q.y<b.y-.08*cap&&mid(q)<b.y+.4*b.h&&q.y+q.h>b.y));
    if(side.length!==1)continue;const q=side[0];
    // (no other letter on the line, before the H or after the number)
    if(t.labels.some(o=>o!==l&&o.boxes.some(z=>z!==q&&z.h>.7*cap&&Math.abs(mid(z)-mid(b))<.6*cap&&(z.x>b.x&&z.x-q.x-q.w<.8*cap||z.x<b.x&&b.x-z.x-z.w<.6*cap))))continue;
    if(!t.graph.nodes.some((n,i)=>t.graph.adj[i].size===1&&Math.hypot(Math.max(b.x-n.x,0,n.x-b.x-b.w),Math.max(b.y-n.y,0,n.y-b.y-b.h))<.8*cap))continue;
    const m=new Uint8Array(q.w*q.h);let n=0;for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++){const v=t.weak[(q.y+y)*W+q.x+x];m[y*q.w+x]=v;n+=v?1:0}
    const [ch,sc]=readDigit(m,q.w,q.h),c=/[1-9]/.test(ch||'')&&sc>=.6?ch:q.w<.55*q.h&&n>.35*q.w*q.h?'1':null;if(!c)continue;
    boxes.push(q);mark.set(b,{ch:c,up:mid(q)<mid(b)})}
  if(!boxes.length)return t;const u=withoutBoxes(t,boxes);
  return {...u,labels:u.labels.map(l=>{const k=l.boxes.length===1&&mark.get(l.boxes[0]);return k?{...l,hidx:k}:l})}}
function withoutBoxes(t,boxes){
  const {W,H}=t;
  if(!boxes.length)return t;const inside=(x,y)=>boxes.some(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h),wipe=m=>{const o=m.slice();for(const b of boxes)for(let y=Math.max(0,b.y);y<Math.min(H,b.y+b.h);y++)for(let x=Math.max(0,b.x);x<Math.min(W,b.x+b.w);x++)o[y*W+x]=0;return o};
  const adj=t.graph.adj.map((a,i)=>inside(t.graph.nodes[i].x,t.graph.nodes[i].y)?new Set():new Set([...a].filter(j=>!inside(t.graph.nodes[j].x,t.graph.nodes[j].y))));
  return {...t,weak:wipe(t.weak),strong:t.strong&&wipe(t.strong),dark:wipe(t.dark),mask:wipe(t.mask),mask0:t.mask0&&wipe(t.mask0),graph:{...t.graph,adj},
    labels:t.labels.filter(l=>!l.boxes.every(b=>inside(b.x+b.w/2,b.y+b.h/2))),blobs:t.blobs.filter(b=>!inside(b.x,b.y)),numbers:(t.numbers||[]).filter(b=>!inside(b.x+b.w/2,b.y+b.h/2))}}
// A legend beside the structure (7 R1 = H, R2 = ...): rows of text with an R (or X, Ar) followed by an equals sign, two level dashes
// one above the other. The row is taken out from its first mark to the last, and the rows of the same column below it.
function legendRows(t){
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,st=components(t.weak,W,H).stats,rows=[],mid=b=>b.y+b.h/2;
  const flat=st.filter(s=>s&&s.w>=.35*cap&&s.w<=1.1*cap&&s.h<=.3*cap&&s.w>=2.2*s.h);
  for(const a of flat)for(const b of flat){const gap=b.y-a.y-a.h;if(gap<.02*cap||gap>.45*cap||Math.abs(a.x-b.x)>.12*cap||Math.abs(a.w-b.w)>.15*cap)continue;
    const y=(a.y+b.y+b.h)/2,l=t.labels.find(l=>/^(R|X|Y|Ar)/.test(l.text)&&Math.abs(mid(l.boxes[0])-y)<.3*cap&&l.boxes[0].x<a.x&&a.x-l.boxes[0].x<3.2*cap);if(!l)continue;
    // the marks of the row, joined from the equals sign to both sides across gaps of at most a letter and a half
    const q=l.boxes[0],top=q.y-.35*q.h,low=q.y+1.55*q.h,own=st.filter(s=>s&&s.y>=top&&s.y+s.h<=low&&s.h<1.6*q.h&&s.w<1.6*q.h);let x0=a.x,x1=a.x+a.w;
    for(let more=true;more;){more=false;for(const s of own){if(s.x<x0&&s.x+s.w>x0-1.5*cap){x0=s.x;more=true}if(s.x+s.w>x1&&s.x<x1+1.5*cap){x1=s.x+s.w;more=true}}}
    // (no line of the structure runs through it)
    if(st.some(s=>s&&(s.h>=1.6*q.h||s.w>=1.6*q.h)&&s.x<x1&&s.x+s.w>x0&&s.y<low&&s.y+s.h>top&&t.graph.nodes.some((n,i)=>t.graph.adj[i].size&&n.x>x0&&n.x<x1&&n.y>q.y&&n.y<q.y+q.h&&[...t.graph.adj[i]].some(j=>tdist(n,t.graph.nodes[j])>1.2*cap))))continue;
    rows.push({x:x0-2,y:Math.floor(top),w:x1-x0+4,h:Math.ceil(low-top)})}
  if(!rows.length)return t;
  // the rest of the column down to the edge of the picture (a last row that is cut off), when only marks of letter size stand there
  const x0=Math.min(...rows.map(r=>r.x)),x1=Math.max(...rows.map(r=>r.x+r.w)),y1=Math.max(...rows.map(r=>r.y+r.h)),rest=st.filter(s=>s&&s.y+s.h>y1-.6*cap&&s.x+s.w>x0-1.5*cap&&s.x<x1);
  if(rest.length&&rest.every(s=>s.h<1.6*cap&&s.w<1.6*cap))rows.push({x:Math.floor(x0-1.5*cap),y:Math.floor(y1-.6*cap),w:Math.ceil(x1-x0+3*cap),h:H});
  return withoutBoxes(t,rows)}
// A charge sign in a circle whose sign touches the circle, or that is set in thin lines, is not read as a letter: a round mark of
// letter size with a cross or a bar at its middle and nothing between. It is given as an O, as the circled signs read before.
function circledSigns(t){
  if(!t?.weak||!t.graph)return t;const {W,H,cap}=t,C=components(t.weak,W,H),add=[];
  const on=(x,y,r=1)=>{for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const X=Math.round(x)+dx,Y=Math.round(y)+dy;if(X>=0&&Y>=0&&X<W&&Y<H&&t.weak[Y*W+X])return true}return false};
  for(let k=1;k<=C.n;k++){const s=C.stats[k];if(s.h<.5*cap||s.h>1.9*cap||Math.abs(s.w-s.h)>.12*s.h||t.labels.some(l=>l.boxes.some(b=>Math.min(b.x+b.w,s.x+s.w)-Math.max(b.x,s.x)>.25*cap&&Math.min(b.y+b.h,s.y+s.h)-Math.max(b.y,s.y)>.25*cap)))continue;
    const cx=s.x+(s.w-1)/2,cy=s.y+(s.h-1)/2,R=s.h/2;let rim=0,free=0;
    for(let a=0;a<36;a++){const u=Math.cos(a*Math.PI/18),v=Math.sin(a*Math.PI/18);if([.8,.86,.92,.98].some(f=>on(cx+u*R*f,cy+v*R*f,0)))rim++}
    for(const [u,v] of [[1,1],[1,-1],[-1,1],[-1,-1]])if(!on(cx+u*.36*R,cy+v*.36*R,Math.max(0,Math.round(.08*R))))free++;
    if(rim<34||free<4||!on(cx,cy)||!on(cx-.3*R,cy)||!on(cx+.3*R,cy))continue;
    add.push({text:'O',boxes:[{x:s.x,y:s.y,w:s.w,h:s.h,area:s.area}],chars:[],circle:true})}
  // (a circled plus that touches the N beside it, read together as ON: two labels)
  const pairs=new Map();for(const l of t.labels){if(!/^O[NPS]$/.test(l.text)||l.boxes.length!==2)continue;const b=l.boxes[0],cx=b.x+(b.w-1)/2,cy=b.y+(b.h-1)/2,R=b.h/2;if(Math.abs(b.w-b.h)>.15*b.h||!on(cx,cy)||!on(cx-.35*R,cy)||!on(cx+.35*R,cy)||!on(cx,cy-.35*R)||!on(cx,cy+.35*R)||[[1,1],[1,-1],[-1,1],[-1,-1]].some(([u,v])=>on(cx+u*.36*R,cy+v*.36*R,0)))continue;
    pairs.set(l,{...l,text:l.text[1],boxes:[l.boxes[1]],chars:[l.text[1]]});add.push({text:'O',boxes:[b],chars:[],circle:true})}
  if(pairs.size)t={...t,labels:t.labels.map(l=>pairs.get(l)||l)};
  if(!add.length)return t;const inside=(x,y)=>add.some(l=>{const b=l.boxes[0];return x>=b.x-2&&x<=b.x+b.w+2&&y>=b.y-2&&y<=b.y+b.h+2});
  const mask=t.mask.slice();for(const l of add){const b=l.boxes[0];for(let y=Math.max(0,b.y-1);y<Math.min(H,b.y+b.h+1);y++)for(let x=Math.max(0,b.x-1);x<Math.min(W,b.x+b.w+1);x++)mask[y*W+x]=0}
  const N=t.graph.nodes,adj=t.graph.adj.map((a,i)=>inside(N[i].x,N[i].y)?new Set():new Set([...a].filter(j=>!inside(N[j].x,N[j].y))));
  return {...t,mask,graph:{...t.graph,adj},labels:t.labels.concat(add),blobs:t.blobs.filter(b=>!inside(b.x,b.y))}}
// A dotted or dashed rule across the picture (the border of a scheme): six or more short marks of one size, evenly set along one
// straight line and each lying along it. It is taken out.
function dashedRules(t){
  if(!t?.blobs)return t;const {cap}=t,B=t.blobs,gone=new Set();
  for(let i=0;i<B.length;i++)for(let j=0;j<B.length;j++){if(i===j||gone.has(i)||gone.has(j))continue;const a=B[i],b=B[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<.1*cap||d>1.2*cap)continue;
    const like=c=>Math.abs(c.len-a.len)<.3*a.len&&Math.abs(c.thick-a.thick)<.35*a.thick+1&&(c.len<1.3*c.thick||Math.abs(c.ux*dx+c.uy*dy)>.95*d);if(!like(a)||!like(b))continue;const row=[i,j];
    for(let more=true;more;){more=false;const p=B[row[row.length-1]],k=B.findIndex((c,k)=>!row.includes(k)&&like(c)&&Math.hypot(c.x-p.x-dx,c.y-p.y-dy)<.15*d);if(k>=0){row.push(k);more=true}}
    if(row.length>=6&&(row.length-1)*d>3*cap)for(const k of row)gone.add(k)}
  if(!gone.size)return t;const boxes=[...gone].map(k=>B[k].box).filter(Boolean),mask=t.mask.slice(),inside=p=>boxes.some(b=>p.x>=b.x-1&&p.x<=b.x+b.w+1&&p.y>=b.y-1&&p.y<=b.y+b.h+1);
  for(const b of boxes)for(let y=Math.max(0,b.y-1);y<Math.min(t.H,b.y+b.h+1);y++)for(let x=Math.max(0,b.x-1);x<Math.min(t.W,b.x+b.w+1);x++)mask[y*t.W+x]=0;
  const N=t.graph.nodes,adj=t.graph.adj.map((a,i)=>inside(N[i])?new Set():new Set([...a].filter(j=>!inside(N[j]))));
  return {...t,mask,graph:{...t.graph,adj},blobs:B.filter((_,k)=>!gone.has(k))}}
// The oxidation state of a metal, raised beside its symbol in Roman figures (Ni II): one to three thin upright strokes, their feet
// well above the line. They are taken out of the lines and written beside the metal again. The i of Ni, whose dot is lost in small
// print, is read with them.
function romanMetal(t){
  if(!t?.weak||!t.graph||!t.labels.some(l=>/^(N|Ni|Fe|Cu|Pd|Co|Ru|Rh|Ir|Mn|Cr|Pt|Au|Ag|Zn)$/.test(l.text)))return t;const {cap}=t,st=components(t.weak,t.W,t.H).stats.filter(s=>s&&s.w<.35*s.h&&s.h>.35*cap&&s.h<1.05*cap),add=new Map(),boxes=[];
  for(const l of t.labels){if(!/^(N|Ni|Fe|Cu|Pd|Co|Ru|Rh|Ir|Mn|Cr|Pt|Au|Ag|Zn)$/.test(l.text))continue;const a=l.boxes[0],foot=a.y+a.h;let e=l.boxes[l.boxes.length-1],stem=null;
    if(l.text==='N'){stem=st.find(s=>s.x>=a.x+a.w-1&&s.x-a.x-a.w<.3*cap&&Math.abs(s.y+s.h-foot)<.15*cap&&s.h>.6*a.h&&s.h<=1.05*a.h);if(!stem)continue;e=stem}
    const row=[];for(;;){const x=(row[row.length-1]||e),n=st.find(s=>s!==stem&&!row.includes(s)&&s.x>=x.x+x.w-1&&s.x-x.x-x.w<.35*cap&&s.y+s.h<foot-.3*cap&&s.y+s.h>a.y+.2*cap&&s.y<a.y+.2*cap&&s.y>a.y-.6*cap&&(!row.length||Math.abs(s.y-row[0].y)<.1*cap&&Math.abs(s.h-row[0].h)<.12*cap));if(!n||row.length>3)break;row.push(n)}
    if(!row.length||row.length>3)continue;const x0=row[0].x,x1=row[row.length-1].x+row[row.length-1].w,y0=row[0].y;
    boxes.push(...row.map(b=>({x:b.x-1,y:b.y-1,w:b.w+2,h:b.h+2})));if(stem)boxes.push({x:stem.x-1,y:stem.y-1,w:stem.w+2,h:stem.h+2});
    add.set(l,{...l,text:stem?'Ni':l.text,chars:stem?['N','i']:l.chars,boxes:stem?[a,{x:stem.x,y:stem.y,w:stem.w,h:stem.h}]:l.boxes,roman:{t:'I'.repeat(row.length),x:(x0+x1)/2,y:y0+row[0].h/2}})}
  if(!add.size)return t;const u=withoutBoxes(t,boxes);return {...u,labels:u.labels.map(l=>add.get(l)||l)}}
// M in the middle of a complex, any metal: with two or more N, O, S or P around it, it is handled like a metal of its own (Lr, which
// no drawing here uses, stands for it) and written as M again.
function anyMetal(t){
  // (EWG, an electron-withdrawing group: a wide mark of capital height between E and G)
  if(t?.labels?.some(l=>l.text==='E')&&t.labels.some(l=>/^[GC]$/.test(l.text))){const near=(a,b)=>b.x-a.x-a.w>-.15*t.cap&&b.x-a.x-a.w<.35*t.cap&&Math.abs(b.y+b.h-a.y-a.h)<.15*t.cap&&Math.abs(b.h-a.h)<.2*t.cap;
    const inkOf=()=>components(t.weak,t.W,t.H).stats.filter(s=>s&&s.w>1.05*s.h&&s.w<1.9*s.h&&s.h>.8*t.cap);
    for(const e of t.labels.filter(l=>l.text==='E')){const w=[...(t.blobs||[]).map(b=>b.box).filter(Boolean),...inkOf()].find(b=>near(e.boxes[0],b)),g=w&&t.labels.find(l=>/^[GC]$/.test(l.text)&&near(w,l.boxes[0]));if(!g)continue;
      const graph=t.graph&&{nodes:t.graph.nodes,adj:t.graph.adj.map(s=>new Set(s))};if(graph)graph.nodes.forEach((n,i)=>{if(n.x>w.x-3&&n.x<w.x+w.w+3&&n.y>w.y-3&&n.y<w.y+w.h+3){for(const j of graph.adj[i])graph.adj[j].delete(i);graph.adj[i].clear()}});
      t={...t,...(graph?{graph}:{}),labels:t.labels.filter(l=>l!==e&&l!==g).concat({...e,text:'EWG',boxes:[e.boxes[0],{x:w.x,y:w.y,w:w.w,h:w.h},g.boxes[0]],chars:['E','W','G']}),blobs:(t.blobs||[]).filter(b=>b.box!==w)}}}
  // (isopropyl, its bold slanted i read as a t: there is no t-Pr)
  if(t?.labels?.some(l=>/^t-?Pr/.test(l.text)))t={...t,labels:t.labels.map(l=>/^t-?Pr/.test(l.text)?{...l,text:'i'+l.text.slice(1)}:l)};
  // (germanium: Ce and Oe are never written in a drawing of this kind)
  if(t?.labels?.some(l=>/^[OC]e$/.test(l.text)))t={...t,labels:t.labels.map(l=>/^[OC]e$/.test(l.text)?{...l,text:'Ge'}:l)};
  if(!t?.labels?.some(l=>l.text==='M'))return t;const at=l=>({x:l.boxes[0].x+l.boxes[0].w/2,y:l.boxes[0].y+l.boxes[0].h/2});
  return {...t,labels:t.labels.map(l=>l.text==='M'&&t.labels.filter(o=>/^H?[NOSP]/.test(o.text||'')&&tdist(at(o),at(l))<4.5*t.cap).length>1?{...l,text:'Lr',boxes:[l.boxes[0],l.boxes[0]]}:l)}}
// The number of a compound that names its metal (11Zn): two or more letters of a label after bold or plain digits, away from every
// line. It is taken out with its digits.
function metalNumbers(t){
  if(!t?.weak||!t.graph)return t;const boxes=[],{cap}=t,{nodes,adj}=t.graph;
  for(const l of t.labels){if(!(l.text==='M'||TRACE_METAL.test(l.text)&&l.text!=='Lr'))continue;
    if(!t.labels.some(o=>o!==l&&(o.text==='M'||TRACE_METAL.test(o.text)&&o.text!=='Lr')))continue;
    const b=l.boxes[0],r=Math.max(...l.boxes.map(q=>q.x+q.w));
    if(nodes.some((n,i)=>adj[i].size&&n.x>b.x-.5*cap&&n.x<r+.5*cap&&n.y>b.y-.5*cap&&n.y<b.y+b.h+.5*cap&&[...adj[i]].some(j=>tdist(n,nodes[j])>1.2*cap)))continue;
    // (the digits before it: marks of its height, close together on its line)
    const st=components(t.weak,t.W,t.H).stats,row=st.filter(s=>s&&s.x+s.w<=b.x+2&&Math.abs(s.y+s.h-b.y-b.h)<.2*cap&&s.h>.75*b.h&&s.h<1.3*b.h&&s.w<.95*b.h).sort((p,q)=>q.x-p.x);let x=b.x,n=0;
    for(const s of row){if(x-s.x-s.w>.45*cap)break;x=s.x;n++}
    if(n&&n<4)boxes.push({x:x-2,y:Math.floor(b.y-.2*cap),w:Math.ceil(r-x+4),h:Math.ceil(b.h+.4*cap)})}
  return withoutBoxes(t,boxes)}
// A small O read as D (deuterium): the left side of a D is straight up to its corners, that of an O curves in at the top and foot.
function straightD(t){
  for(const l of t.labels){if(!l.text.includes('D')||/^D[Ii]/.test(l.text)||l.boxes.length!==l.text.length)continue;
    let y=l.text;[...l.text].forEach((ch,k)=>{if(ch!=='D')return;const b=l.boxes[k],val=(x,y)=>t.dark?t.dark[y*t.W+x]:t.weak[y*t.W+x]?255:0,
        // (where the first and the last row of the letter begin: at half their darkest)
        left=y=>{let m=0;for(let x=b.x;x<b.x+b.w;x++)m=Math.max(m,val(x,y));if(!m)return 1;for(let x=b.x;x<b.x+b.w;x++)if(val(x,y)>=.55*m)return (x-b.x)/b.w;return 1};
      if(left(b.y)>.13&&left(b.y+b.h-1)>.13)y=y.slice(0,k)+'O'+y.slice(k+1)});
    l.text=y}
  return t}
// OAng and OTig (angelate, tiglate): the g reaches below the line and is not read as a letter; a mark of that size right behind the n or i
function angelLabels(t){
  const ls=t.labels.filter(l=>/^O?(An|T[iIl1])$/.test(l.text)&&l.boxes.length===l.text.length);if(!ls.length)return t;const {cap,W,H}=t,st=components(t.weak,W,H).stats,add=new Map();
  for(const l of ls){const d=l.boxes[l.boxes.length-2],n=l.boxes[l.boxes.length-1],foot=d.y+d.h,g=st.find(s=>s&&s.x>=n.x+n.w-2&&s.x<n.x+n.w+.35*cap&&s.w>.4*d.h&&s.w<.9*d.h&&s.h>.75*d.h&&s.h<1.25*d.h&&s.y>d.y+.12*d.h&&s.y+s.h>foot+.12*d.h&&s.y+s.h<foot+.5*d.h);if(g)add.set(l,g)}
  if(!add.size)return t;const inside=n=>[...add.values()].some(b=>n.x>=b.x-2&&n.x<=b.x+b.w+2&&n.y>=b.y-2&&n.y<=b.y+b.h+2),N=t.graph.nodes;
  return {...t,labels:t.labels.filter(l=>add.has(l)||!l.boxes.every(b=>inside({x:b.x+b.w/2,y:b.y+b.h/2}))).map(l=>add.has(l)?{...l,text:l.text.replace(/T[iIl1]$/,'Ti')+'g',boxes:[...l.boxes,add.get(l)]}:l),
    blobs:(t.blobs||[]).filter(b=>!inside(b)),graph:{...t.graph,adj:t.graph.adj.map((a,k)=>inside(N[k])?new Set():new Set([...a].filter(j=>!inside(N[j]))))}}}
// Dipp (2,6-diisopropylphenyl): the two p reach below the line and are not read as letters. After D and i, two marks of one size stand
// close together, a little below the letters. The four are one label, and what was traced of the p is taken out.
function dippLabels(t){
  if(!t?.weak||!t.graph)return t;t=angelLabels(t);const {cap,W,H}=t,found=new Map();let st=null;
  for(const l of t.labels){if(!/^D[IiLl1][FPp]?$/.test(l.text)||l.boxes.length<2)continue;const d=l.boxes[0],i=l.boxes[1],foot=d.y+d.h;st??=components(t.weak,W,H).stats;
    const p=st.filter(s=>s&&s.x>=i.x+i.w-2&&s.x<i.x+i.w+2*cap&&s.w>.4*d.h&&s.w<.9*d.h&&s.h>.75*d.h&&s.h<1.25*d.h&&s.y>d.y+.12*d.h&&s.y+s.h>foot+.12*d.h&&s.y+s.h<foot+.5*d.h).sort((a,b)=>a.x-b.x);
    if(p.length!==2||p[0].x-i.x-i.w>.4*cap||p[1].x-p[0].x-p[0].w>.4*cap||Math.abs(p[0].h-p[1].h)>.15*d.h)continue;found.set(l,[d,i,p[0],p[1]])}
  if(!found.size)return t;const ps=[...found.values()].flatMap(b=>b.slice(2)),inside=n=>ps.some(b=>n.x>=b.x-2&&n.x<=b.x+b.w+2&&n.y>=b.y-2&&n.y<=b.y+b.h+2),N=t.graph.nodes;
  return {...t,labels:t.labels.filter(l=>found.has(l)||!l.boxes.every(b=>inside({x:b.x+b.w/2,y:b.y+b.h/2}))).map(l=>found.has(l)?{...l,text:'Dipp',boxes:found.get(l)}:l),
    blobs:(t.blobs||[]).filter(b=>!inside(b)&&![...found.values()].some(([,i])=>Math.abs(b.x-i.x-i.w/2)<.2*cap&&b.y<i.y+.1*cap&&b.y>i.y-.5*cap)),graph:{...t.graph,adj:t.graph.adj.map((a,k)=>inside(N[k])?new Set():new Set([...a].filter(j=>!inside(N[j]))))}}}
// A letter taken for a meeting point of lines in the larger look: every recognized candidate has more N, O, S or P than the structure built.
function lettersMissed(smiles,rows){
  const count=s=>{const n={N:0,O:0,S:0,P:0};for(const m of String(s||'').split(" |")[0].replace(/Si|Se|Sn|Sb|Os|Pd|Pt|Pb|Ni|Na|Np|se/g,'*').matchAll(/[NOSPnosp]/g))n[m[0].toUpperCase()]++;return n};
  const all=(rows||[]).filter(r=>r.smiles),b=count(smiles);if(!all.length)return false;
  // (a candidate far larger than the structure built, of a repeating chain, has made up more than letters)
  const size=s=>(String(s||'').split(' |')[0].match(/\[[^\]]+\]|Br|Cl|[BCNOPSFIbcnops]/g)||[]).length,own=size(smiles);
  return all.every(r=>{const n=count(r.smiles);return size(r.smiles)<=1.3*own+3&&Object.keys(b).some(k=>n[k]>b[k])&&Object.keys(b).every(k=>n[k]>=b[k])})}
// The same at the usual look, where the recognized candidates differ from the structure built only in those letters: the same skeleton.
// a group label bound at its O (OTBS, OMOM)
const oGroup=x=>/^O[A-Z]/.test(x)&&typeof EXPANSIONS!=='undefined'&&!!EXPANSIONS[x];
function lettersSwapped(rd,smiles,rows,generic){
  // (an X, Y or Z, any atom, which the recognizer took for an N or O)
  if([...(generic?.values()||[])].some(x=>/^[XYZ]$/.test(x)))return false;
  if(!lettersMissed(smiles,rows))return false;
  const canon=z=>{let m;try{m=rd.get_mol(z);return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}},
    skel=z=>{z=canon(z);return z&&canon(z.replace(/\[[^\]]*\]/g,'C').replace(/Cl|Br/g,'C').replace(/[A-Z]/g,'C').replace(/[a-z]/g,'C').replace(/[=#@\/\\]/g,''))},k=skel(smiles);
  return !!k&&rows.filter(r=>r.smiles).every(r=>skel(r.core||r.smiles)===k)}
// Thin strokes and letters too pale to be read, with no darker ink beside them.
function paleInk(t){
  // (all the ink there was, before captions and numbers were taken out)
  const {W,H,cap,dark,inked:weak}=t;if(!dark||!weak)return false;const r=Math.max(2,Math.round(.12*cap)),w1=W+1,I=new Int32Array(w1*(H+1)),m=new Uint8Array(W*H);
  for(let y=0;y<H;y++){let row=0;for(let x=0;x<W;x++){row+=weak[y*W+x];I[(y+1)*w1+x+1]=I[y*w1+x+1]+row}}
  for(let y=r;y<H-r;y++)for(let x=r;x<W-r;x++)if(dark[y*W+x]>30&&I[(y+r+1)*w1+x+r+1]-I[(y-r)*w1+x+r+1]-I[(y+r+1)*w1+x-r]+I[(y-r)*w1+x-r]===0)m[y*W+x]=1;
  // (the rest of a highlighter mark around a bond, seen between the strokes, is a patch wider than any line; a panel's edge runs
  // through the picture from top to bottom)
  let full=null;const k=Math.round(.17*cap),C=components(m,W,H),patch=(j,s)=>{
    if(!full){full=new Int32Array(w1*(H+1));for(let y=0;y<H;y++){let row=0;for(let x=0;x<W;x++){row+=dark[y*W+x]>20?1:0;full[(y+1)*w1+x+1]=full[y*w1+x+1]+row}}}
    let n=0;for(let y=Math.max(k,s.y);y<Math.min(H-k,s.y+s.h);y++)for(let x=Math.max(k,s.x);x<Math.min(W-k,s.x+s.w);x++)if(C.lab[y*W+x]===j&&full[(y+k+1)*w1+x+k+1]-full[(y-k)*w1+x+k+1]-full[(y+k+1)*w1+x-k]+full[(y-k)*w1+x-k]===(2*k+1)**2)n++;
    return n>.08*s.area};
  let sum=0;for(let j=1;j<C.stats.length;j++){const s=C.stats[j];if(!s)continue;const l=Math.max(s.w,s.h);if(l>.6*cap&&s.area<.4*cap*l&&s.area>.05*cap*l&&!(s.h>.9*H&&s.w<.04*W||s.w>.9*W&&s.h<.04*H)&&!patch(j,s))sum+=s.area}
  return sum>.5*cap*cap}
// Ink read at the usual size that a larger look no longer has: a part of the drawing in a pale colour that fell away.
// A drawing whose lines fade with their depth: along the middle of its strokes a good part is clearly paler than the darkest ones
// (such a picture is read once more with all lines brought to one darkness, traceImage(img,zoom,true)).
function fadedLines(t){
  if(!t?.dark)return false;const v=[],{W,H,dark}=t;
  for(let y=2;y<H-2;y+=2)for(let x=2;x<W-2;x+=2){const i=y*W+x,m=dark[i];if(m<60)continue;let top=true;for(const j of [i-2,i+2,i-2*W,i+2*W])if(dark[j]>m){top=false;break}if(top)v.push(m)}
  if(v.length<200)return false;v.sort((a,b)=>a-b);const dk=v[Math.floor(v.length*.9)],n=v.filter(m=>m<.72*dk).length/v.length;return n>.15}
// (the edges of a blurred line come out thinner: only ink with nothing of the larger look anywhere near it counts)
function lostInk(t,big){
  const {W,H,cap}=t,z=big.W/W,C=components(t.weak,W,H),r=Math.max(3,Math.round(.15*cap*z)),w1=big.W+1,I=new Int32Array(w1*(big.H+1));
  for(let y=0;y<big.H;y++){let row=0;for(let x=0;x<big.W;x++){row+=big.weak[y*big.W+x];I[(y+1)*w1+x+1]=I[y*w1+x+1]+row}}
  // (nor ink within a letter read there and lifted out of the lines)
  let lost=0;const bs=(big.labels||[]).flatMap(l=>l.boxes),read=(X,Y)=>bs.some(b=>X>=b.x-2&&X<=b.x+b.w+2&&Y>=b.y-2&&Y<=b.y+b.h+2);
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const k=C.lab[y*W+x];if(!k||Math.max(C.stats[k].w,C.stats[k].h)<=.6*cap)continue;const X=Math.round(x*z),Y=Math.round(y*z),
    x0=Math.max(0,X-r),x1=Math.min(big.W,X+r+1),y0=Math.max(0,Y-r),y1=Math.min(big.H,Y+r+1);if(x1<=x0||y1<=y0)continue;
    if(I[y1*w1+x1]-I[y0*w1+x1]-I[y1*w1+x0]+I[y0*w1+x0]===0&&!read(X,Y))lost++}
  // (one connected drawing can lose a branch: the lost pixels are counted, not the pieces)
  return lost*4>.3*cap*cap}
// The 1 of R1 set raised or lowered in thin strokes, read as an l of the same label: a mark of its own beside the R, which is then
// read as its index
function indexOne(t){
  if(!t?.labels||!t.blobs)return t;const more=[],labels=t.labels.map(l=>{if(!/^[RX][lI1|]$/.test(l.text)||l.boxes.length!==2)return l;const [r,q]=l.boxes,off=q.y+q.h/2-r.y-r.h/2;if(q.h>.85*r.h||Math.abs(off)<.1*r.h)return l;
    more.push({x:q.x+q.w/2,y:q.y+q.h/2,ux:0,uy:1,len:q.h,thick:q.w,area:Math.round(.8*q.w*q.h),box:{...q},inked:true});return {...l,text:l.text[0],boxes:[r]}});
  return more.length?{...t,labels,blobs:[...t.blobs,...more]}:t}
// HO in letters with serifs whose thin bar is lost: the two stems of the H read as I and l, in one label or two; and the letters of
// an acid or OCH3 read in lower case, which look the same but for their height
function wordCase(t){
  if(!t?.labels)return t;let split=false;const cap=t.cap,gone=new Set(),out=[];
  const right=l=>Math.max(...l.boxes.map(b=>b.x+b.w)),mid=b=>b.y+b.h/2;
  for(const l of t.labels){if(gone.has(l))continue;let q=l;
    // (the g of Mg goes down below its M, an s does not; the l of Xyl read as an I)
    if(l.text==='Ms'&&l.boxes.length===2&&l.boxes[1].y+l.boxes[1].h>l.boxes[0].y+1.12*l.boxes[0].h&&l.boxes[1].y>l.boxes[0].y+.1*l.boxes[0].h)q={...l,text:'Mg'};
    if(l.text==='XyI')q={...l,text:'Xyl'};
    // (a y or x alone is the variable group Y or X)
    if(/^[xy]$/.test(l.text)&&l.boxes.length===1&&l.boxes[0].h>.75*cap)q={...l,text:l.text.toUpperCase()};
    // (an OCH3 whose 3 stands among the marks: a small one low beside the H, wider than a stroke, and nothing after it)
    if(/^[oO][cC]H$/.test(l.text)&&l.boxes.length===3){const h=l.boxes[2],m=(t.blobs||[]).find(k=>k.box&&k.box.h>.4*h.h&&k.box.h<1.05*h.h&&k.box.w>.22*h.h&&k.box.w<.7*h.h&&k.box.x>h.x+h.w-.1*h.h&&k.box.x<h.x+h.w+.4*h.h&&k.box.y>h.y+.25*h.h&&k.box.y+k.box.h>h.y+h.h);
      if(m&&!t.labels.some(o=>o!==l&&o.text!=='O'&&o.boxes.some(k=>k.x>=m.box.x-1&&k.x<m.box.x+m.box.w+.5*h.h&&Math.abs(mid(k)-mid(h))<.7*h.h))){q={...l,text:'OCH3',boxes:[...l.boxes,m.box]};split=true}}
    // (up to three pieces, the thin bar of the H read as a mark of its own)
    for(let again=/^[Il][lIt]{0,2}$/.test(l.text);again;){again=false;for(const o of t.labels){if(o===l||gone.has(o)||!/^[lIt]{0,2}[oO]?$/.test(o.text))continue;const x=q.text+o.text,g=o.boxes[0].x-right(q);
        if(g>-.1*cap&&g<.4*cap&&Math.abs(mid(o.boxes[0])-mid(q.boxes[0]))<.3*cap&&/^[Il][lIt]{0,2}[oO]?$/.test(x)){q={...q,text:x,boxes:[...q.boxes,...o.boxes],took:[...(q.took||[]),o]};again=!/[oO]$/.test(x);break}}}
    if(/^[Il][lIt]{1,2}[oO]$/.test(q.text)&&q.boxes.length===q.text.length){const h=q.boxes.slice(0,-1),x0=Math.min(...h.map(k=>k.x)),y0=Math.min(...h.map(k=>k.y)),{took,...rest}=q;(took||[]).forEach(o=>gone.add(o));
      q={...rest,text:'HO',boxes:[{...h[0],x:x0,y:y0,w:Math.max(...h.map(k=>k.x+k.w))-x0,h:Math.max(...h.map(k=>k.y+k.h))-y0},q.boxes[q.boxes.length-1]]}}
    else if(q.took)q=l;
    // two group labels set so close that they were read as one word (OTBSOMOM): each has its own bond at its O
    if(q.text.length>5&&q.boxes.length===q.text.length&&typeof EXPANSIONS!=='undefined'){const known=x=>!!(EXPANSIONS[x]||EXPANSIONS[labelFix(x)]),k=known(q.text)?0:[...q.text].findIndex((c,i)=>i>2&&/[oO]/.test(c)&&q.text.length-i>2&&/^[oO]/.test(q.text)&&known('O'+q.text.slice(1,i))&&known('O'+q.text.slice(i+1)));
      if(k>0){out.push({...q,text:labelFix('O'+q.text.slice(1,k)),boxes:q.boxes.slice(0,k)},{...q,text:labelFix('O'+q.text.slice(k+1)),boxes:q.boxes.slice(k)});split=true;continue}}
    const w=q.text;const text=/^H[oO]{2}[cC]$/.test(w)?'HOOC':/^[cC][oO]{2}H$/.test(w)?'COOH':/^[oO][cC]H$/.test(w)?'OCH':/^[oO][cC]H[3s]$/.test(w)?'OCH3':/^[oO]n$/.test(w)?'OH':/^(?:Meo|meO|meo)$/.test(w)?'MeO':/^[oO]me$/.test(w)?'OMe':/^[oO]H[cC]$/.test(w)?'OHC':w==='OFF'?'OPP':w==='Fh'?'Ph':/^PP[hb][2Z]?$/.test(w)?'PPh'+(w.length>3?'2':''):/^C[aAB][tI1l]$/.test(w)&&q.boxes.length===3&&q.boxes[0].h<.8*cap&&q.boxes[1].h<.8*cap?'cat':w==='co'?'CO':w;
    out.push(text===w?q:{...q,text})}
  return split||gone.size||out.some((l,i)=>l!==t.labels[i])?{...t,labels:out.filter(l=>!gone.has(l))}:t}
function readLabels(t){return t&&openArcs(cornerH(aluminateLabel(ovalMetal(zeroMetal(elementSymbols(groupNames(freedH(indexOne(phosphines(wordCase(silylLabels(isotopeMarks(snMarks(brokenN(spanNames(readLabelsOf(t)))))))))))))))))}
// The counterion [Al{OC(CF3)3}4]⁻ written on a line of its own: Al, OC and CF with the numbers 3, 3 and 4 set low between and after
// them, and the minus sign. One label, over the whole of its line
function aluminateLabel(t){
  if(!t?.labels||!t.blobs||!t.weak)return t;const cap=t.cap,ls=t.labels,oc=ls.find(l=>l.text==='OC');if(!oc)return t;const b=oc.boxes[0],row=l=>Math.abs(l.boxes[0].y+l.boxes[0].h/2-b.y-b.h/2)<.35*cap,x0=l=>l.boxes[0].x;
  const al=ls.find(l=>row(l)&&/^[\[Il]?A[lI]?$|^[Il]A[lI]?$/.test(l.text)&&x0(l)<b.x&&b.x-x0(l)<4*cap),cf=ls.find(l=>row(l)&&l.text==='CF'&&x0(l)>b.x&&x0(l)-b.x<4*cap);if(!al||!cf)return t;
  const f=cf.boxes[1],end=f.x+f.w,low=t.blobs.map(m=>m.box).filter(m=>m&&m.x>end-.1*cap&&m.x<end+3.5*cap&&m.h>.4*cap&&m.h<.9*cap&&m.w>.25*cap&&m.w<.75*cap&&m.y>b.y+.3*b.h&&m.y+m.h>b.y+1.05*b.h).sort((p,q)=>p.x-q.x);
  const digit=m=>{const k=new Uint8Array(m.w*m.h);for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++)k[y*m.w+x]=t.weak[(m.y+y)*t.W+m.x+x];return readDigit(k,m.w,m.h)[0]};
  if(low.map(digit).join('')!=='334'||ls.some(l=>row(l)&&l!==oc&&l!==al&&l!==cf&&x0(l)>x0(al)&&x0(l)<low[2].x))return t;
  const X0=Math.min(...al.boxes.map(q=>q.x)),box={x:X0,y:b.y-.15*cap,w:low[2].x+low[2].w+.5*cap-X0,h:b.h+.5*cap};
  const inside=n=>n.x>=box.x-.2*cap&&n.x<=box.x+box.w&&n.y>=box.y-.2*cap&&n.y<=box.y+box.h+.2*cap,N=t.graph.nodes;
  return {...t,blobs:t.blobs.filter(m=>!inside(m)),graph:{...t.graph,adj:t.graph.adj.map((a,k)=>inside(N[k])?new Set():new Set([...a].filter(j=>!inside(N[j]))))},labels:ls.filter(l=>l!==al&&l!==cf).map(l=>l===oc?{...l,text:ALUMINATE,boxes:[...ALUMINATE].map(()=>box)}:l)}}
// The metal at the end of a dashed line to the middle of a ring: Ca, whose a is read as o or B, and Ae, any alkaline earth metal
// (carried through as Db, which no drawing here uses, as M is as Lr)
function ovalMetal(t){
  const ends=(t.ovals||[]).map(o=>o.end).filter(Boolean);if(!ends.length)return t;
  return {...t,labels:t.labels.map(l=>{if(l.boxes.length!==2||l.text.length!==2||!ends.some(e=>l.boxes.some(b=>Math.hypot(Math.max(b.x-e.x,0,e.x-b.x-b.w),Math.max(b.y-e.y,0,e.y-b.y-b.h))<1.2*t.cap)))return l;
    const [p,q]=l.boxes;if(q.h>.88*p.h)return l;
    // (a and e have three strokes one above another where o has two; the right side of a goes on down below the middle)
    const on=(x,y)=>t.weak[(q.y+Math.min(q.h-1,Math.round(y*q.h)))*t.W+q.x+Math.min(q.w-1,Math.round(x*q.w))],three=[.4,.45,.5,.55,.6].filter(x=>{let n=0,was=0;for(let y=0;y<q.h;y++){const v=on(x,y/q.h);if(v&&!was)n++;was=v}return n===3}).length>=3;
    if(!three)return l;const low=[.56,.6,.64,.68,.72].filter(y=>[.68,.74,.8,.86].some(x=>on(x,y))).length;
    return l.text[0]==='C'&&low>=4?{...l,text:'Ca'}:l.text[0]==='A'&&low<=2?{...l,text:'Db'}:l})}}
// Si read as Sl beside Me; Me and Si on both sides of the 3 of Me3Si are one label
function silylLabels(t){
  const cap=t.cap,sl=x=>x.replace(/^S[lI](?=Me|$)/,'Si'),list=t.labels.map(l=>/^S[lI](Me)?$/.test(l.text||'')&&l.boxes.length===l.text.length&&l.boxes[1].w<.35*l.boxes[1].h?{...l,text:sl(l.text)}:l),gone=new Set();
  const out=list.map(l=>{if(l.text!=='Me'||l.boxes.length!==2)return l;const e=l.boxes[1],m=l.boxes[0],o=list.find(k=>k.text==='Si'&&k.boxes.length===2&&k.boxes[0].x>e.x&&k.boxes[0].x-e.x-e.w<1.1*cap&&k.boxes[0].x-e.x-e.w>.35*cap&&Math.abs(k.boxes[0].y+k.boxes[0].h-m.y-m.h)<.15*cap);
    if(!o)return l;const x0=e.x+e.w,x1=o.boxes[0].x,mark=(t.blobs||[]).concat(t.numbers||[]).some(b=>{const q=b.box||b;return q.x>x0-.1*cap&&q.x+q.w<x1+.1*cap&&q.h>.45*cap&&q.y>m.y+.3*cap&&q.y+q.h>m.y+m.h+.05*cap});
    if(!mark)return l;gone.add(o);return {...l,text:'MeSi',boxes:[...l.boxes,...o.boxes],chars:[...(l.chars||[]),...(o.chars||[])]}});
  return {...t,labels:out.filter(l=>!gone.has(l))}}
// The symbol of an element at a centre of three bonds or more, whatever its letters were read as (the reader knows only the letters
// of organic groups): the ink of the whole label is laid on every symbol of the periodic table, set in the same type
const SYMBOLS='Li Be Na Mg Al Si Ca Sc Ti Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Rb Sr Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te Cs Ba La Ce Pr Nd Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta Re Os Ir Pt Au Hg Tl Pb Bi Th'.split(' ');
let symbolLooks=null;
function symbolGrid(at,w,h,W=40){let x0=w,y0=h,x1=-1,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(at(x,y)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  if(x1<0)return null;const bw=x1-x0+1,bh=y1-y0+1,H=28,v=new Float32Array(W*H);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){let s=0;for(let b=0;b<3;b++)for(let a=0;a<3;a++)s+=at(Math.min(w-1,x0+Math.floor((i+(a+.5)/3)*bw/W)),Math.min(h-1,y0+Math.floor((j+(b+.5)/3)*bh/H)))?1:0;v[j*W+i]=s/9}
  return {v,asp:bw/bh}}
function symbolLook(t,boxes){
  if(!symbolLooks){symbolLooks=[];const c=document.createElement('canvas');c.width=200;c.height=130;const x=c.getContext('2d',{willReadFrequently:true});
    for(const bold of ['','bold '])for(const el of [...SYMBOLS,...'VWUK']){x.fillStyle='#000';x.fillRect(0,0,200,130);x.fillStyle='#fff';x.font=bold+'80px Arial, "Liberation Sans", Helvetica, sans-serif';x.textBaseline='top';x.fillText(el,20,20);
      const d=x.getImageData(0,0,200,130).data;symbolLooks.push({el,...symbolGrid((a,b)=>d[(b*200+a)*4]>128,200,130)})}}
  const x0=Math.min(...boxes.map(b=>b.x)),y0=Math.min(...boxes.map(b=>b.y)),w=Math.max(...boxes.map(b=>b.x+b.w))-x0,h=Math.max(...boxes.map(b=>b.y+b.h))-y0;
  const q=symbolGrid((x,y)=>t.weak[(y+y0)*t.W+x+x0],w,h);if(!q)return [];
  const best=new Map();for(const l of symbolLooks){const da=Math.abs(Math.log(q.asp/l.asp));if(da>.25)continue;let i=0,u=0;for(let k=0;k<q.v.length;k++){i+=Math.min(q.v[k],l.v[k]);u+=Math.max(q.v[k],l.v[k])}
    const s=i/(u+1e-6)-.5*da;if(s>(best.get(l.el)??-1))best.set(l.el,s)}
  return [...best].sort((a,b)=>b[1]-a[1])}
// Names of groups whose letters or hyphen the reader does not know (c-Pr, Hex, 2-Py, Vinyl): the ink of a whole label at the end of one
// bond, with the marks right before and after it on its line, is laid on each name set in the same type. A name takes the place of
// what was read only when it lies on the ink clearly better than every other name and than the letters read
const NAMES=('cPr c-Pr cBu c-Bu cPent c-Pent cHex c-Hex Pr Bu Pent Hex Hept Oct nPr n-Pr nBu n-Bu nPent n-Pent nHex n-Hex nHept n-Hept nOct n-Oct iPr i-Pr iBu i-Bu iPent iAm sBu s-Bu tBu t-Bu tAm t-Am Ad 1-Ad OAd '+
  'Vinyl Allyl Trip Tip Tig Pfp OPfp Bt OBt Mes OMes SMes OMe SMe Tol o-Tol oTol m-Tol mTol p-Tol pTol OTol 2-Py 3-Py 4-Py 1-Naph 2-Naph Piv OPiv NHPiv Bneo Bnep Bpin Bcat Dipp Cy OCy Boc Bn Ph Ac Bz Ts Ms Tf TfO AcO BzO').split(' '),GROUP_NAMES=new Set('cPr c-Pr cBu c-Bu cPent c-Pent cHex c-Hex Pent Hex Hept Oct nPent n-Pent nHex n-Hex nHept n-Hept nOct n-Oct iPent iAm tAm t-Am Ad 1-Ad OAd Vinyl Trip Tip Pfp OPfp Bt OBt OMes o-Tol oTol m-Tol mTol 2-Py 3-Py 4-Py 1-Naph 2-Naph NHPiv Bneo Bnep'.split(' '));
const nameLooks=new Map();
function nameLook(name){if(nameLooks.has(name))return nameLooks.get(name);const c=document.createElement('canvas');c.width=560;c.height=130;const x=c.getContext('2d',{willReadFrequently:true}),out=[];
  for(const bold of ['','bold ']){x.fillStyle='#000';x.fillRect(0,0,560,130);x.fillStyle='#fff';x.font=bold+'80px Arial, "Liberation Sans", Helvetica, sans-serif';x.textBaseline='top';x.fillText(name,20,20);
    const d=x.getImageData(0,0,560,130).data,at=(a,b)=>d[(b*560+a)*4]>128,g=symbolGrid(at,560,130,4);if(g){const W=Math.max(8,Math.round(28*g.asp));out.push({W,...symbolGrid(at,560,130,W)})}}
  nameLooks.set(name,out);return out}
// A round line from one atom of a ring to another, which stands for any ring (benzo or hetero): four or more corners in a row that turn
// the same way by the same small angle, with the ink of each piece bulging outward from its chord. No ring of real atoms
const ARCS=new WeakMap();
const CHAINS=new WeakMap();
function ringArc(t){
  if(!t?.graph||!t.weak)return false;if(ARCS.has(t.graph))return ARCS.get(t.graph);const N=t.graph.nodes,A=t.graph.adj,ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&!!t.weak[y*t.W+x]};
  const turn=(a,b,c)=>{let d=Math.atan2(c.y-b.y,c.x-b.x)-Math.atan2(b.y-a.y,b.x-a.x);while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d*180/Math.PI};
  const bulge=(a,b,s)=>{const l=tdist(a,b);if(l<.5*t.cap)return false;const ux=(b.x-a.x)/l,uy=(b.y-a.y)/l,th=Math.abs(s)*Math.PI/180,g=l/2*Math.tan(th/4),k=s>0?1:-1,at=(f,h)=>ink(a.x+ux*l*f+uy*k*h,a.y+uy*l*f-ux*k*h);
    let mid=null;for(let h=-.3*l;h<=.3*l;h+=.5)if(at(.5,h)){let e=h;while(e<.3*l&&at(.5,e))e+=.5;const c=(h+e)/2;if(mid===null||Math.abs(c-g)<Math.abs(mid-g))mid=c;h=e}
    return mid!==null&&mid>.55*g&&mid<1.6*g&&g>1.5};
  let found=false;const deg2=i=>A[i].size===2&&N[i].kind!=='label';
  for(let i=0;i<N.length&&!found;i++){if(!deg2(i))continue;for(const p of A[i]){if(A[p].size<3)continue;let a=p,b=i,s0=0,n=0,out=0;const seen=new Set([i]),chain=[p,i];
      while(deg2(b)){const c=[...A[b]].find(x=>x!==a);if(c===undefined)break;const s=turn(N[a],N[b],N[c]);if(Math.abs(s)<14||Math.abs(s)>62||s0&&(s*s0<0||Math.abs(s-s0)>22))break;s0||=s;n++;if(bulge(N[b],N[c],s))out++;a=b;b=c;chain.push(b);if(seen.has(b))break;seen.add(b)}
      if(n>=4&&out>=n-1&&out>=4&&A[b].size>2){found=true;CHAINS.set(t.graph,chain);break}}}
  ARCS.set(t.graph,found);return found}
// An arc between two atoms (a circle that stands for the rest of a ring, a linker left open): no bonds of the structure. Its line is
// taken out of the picture and kept as [end, end, angle]; the drawing gets it back as a curve between the two atoms (pose.arcs)
function openArcs(t){
  if(!t?.graph||!t.weak||!ringArc(t))return t;const {W,H,cap}=t,arcs=[];
  for(let turn=0;turn<4&&ringArc(t);turn++){const c=CHAINS.get(t.graph),N=t.graph.nodes,ps=c.map(i=>N[i]);
    // (the circle through its corners)
    let sx=0,sy=0;for(const p of ps){sx+=p.x/ps.length;sy+=p.y/ps.length}let uu=0,vv=0,uv=0,a=0,b=0;for(const p of ps){const u=p.x-sx,v=p.y-sy,q=u*u+v*v;uu+=u*u;vv+=v*v;uv+=u*v;a+=u*q/2;b+=v*q/2}
    const D=uu*vv-uv*uv;if(Math.abs(D)<1e-6)return t;const x=sx+(a*vv-b*uv)/D,y=sy+(b*uu-a*uv)/D,r=ps.reduce((s,p)=>s+Math.hypot(p.x-x,p.y-y),0)/ps.length;
    if(r>12*cap||ps.some(p=>Math.abs(Math.hypot(p.x-x,p.y-y)-r)>Math.max(3,.12*r)))return t;
    const at=p=>Math.atan2(p.y-y,p.x-x);let sweep=0;for(let i=1;i<ps.length;i++){let d=at(ps[i])-at(ps[i-1]);while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;sweep+=d}
    if(Math.abs(sweep)<.6||Math.abs(sweep)>6.1)return t;
    // its ink: what lies along the circle between the two ends, but not the bonds that leave them
    const p=ps[0],q=ps[ps.length-1],w=Math.max(3,.12*cap),a0=at(p),on=(X,Y)=>{const d=Math.hypot(X-x,Y-y);if(Math.abs(d-r)>w)return false;let g=(Math.atan2(Y-y,X-x)-a0)*Math.sign(sweep);while(g<0)g+=2*Math.PI;while(g>=2*Math.PI)g-=2*Math.PI;return g<Math.abs(sweep)&&Math.min(Math.hypot(X-p.x,Y-p.y),Math.hypot(X-q.x,Y-q.y))>.12*cap};
    const wipe=m=>{if(!m)return m;const o=m.slice();for(let Y=Math.max(0,Math.floor(y-r-w));Y<Math.min(H,y+r+w+1);Y++)for(let X=Math.max(0,Math.floor(x-r-w));X<Math.min(W,x+r+w+1);X++)if(o[Y*W+X]&&on(X,Y))o[Y*W+X]=0;return o};
    const inner=new Set(c.slice(1,-1)),adj=t.graph.adj.map((s,i)=>inner.has(i)?new Set():new Set([...s].filter(j=>!inner.has(j))));
    arcs.push({p:{x:p.x,y:p.y},q:{x:q.x,y:q.y},sweep});
    t={...t,weak:wipe(t.weak),strong:wipe(t.strong),dark:wipe(t.dark),mask:wipe(t.mask),mask0:wipe(t.mask0),graph:{...t.graph,adj},blobs:(t.blobs||[]).filter(b=>!on(b.x,b.y)),arcs}}
  return t}
// A long level line with a short foot at each end, both to the same side, and the words written on its other side: a name for a part of
// the drawing (isoprenoid chain). The line stands alone; it and the words are taken out
function spanNames(t){
  if(!t?.weak||!t.graph||!t.labels)return t;const {W,H,cap}=t,C=components(t.weak,W,H),S=C.stats,out=[];
  for(let k=1;k<=C.n;k++){const s=S[k];if(!s||s.w<5*cap||s.h<.25*cap||s.h>1.2*cap)continue;
    const row=y=>{let n=0;for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k)n++;return n/s.w},e=Math.max(2,Math.round(.12*s.h)),any=(y0,f)=>{let m=f===Math.max?0:1;for(let y=y0;y<y0+e;y++)m=f(m,row(Math.min(H-1,y)));return m};
    const top=any(s.y+(e>>1),Math.max)>.96,low=any(s.y+s.h-e-(e>>1),Math.max)>.96;if(top===low)continue;
    // (away from the line only the two feet)
    const y=Math.round(top?s.y+.75*s.h:s.y+.25*s.h),xs=[];for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*W+x]===k)xs.push(x-s.x);if(!xs.length||!xs.some(x=>x<.3*cap)||!xs.some(x=>x>s.w-.3*cap)||xs.some(x=>x>=.3*cap&&x<=s.w-.3*cap))continue;
    const near=S.map((q,i)=>i&&i!==k&&q?q:null).filter(Boolean),side=near.filter(q=>q.h<1.5*cap&&q.w<2*cap&&q.x+q.w>s.x-1.5*cap&&q.x<s.x+s.w+1.5*cap&&(top?q.y+q.h<=s.y&&s.y-q.y-q.h<1.3*cap:q.y>=s.y+s.h&&q.y-s.y-s.h<1.3*cap));
    if(side.length<3||near.some(q=>(q.h>=1.5*cap||q.w>=2*cap)&&q.x<s.x+s.w&&q.x+q.w>s.x&&(top?q.y<s.y&&q.y+q.h>s.y-1.5*cap:q.y+q.h>s.y+s.h&&q.y<s.y+s.h+1.5*cap)&&!(top?q.y+q.h>s.y+s.h:q.y<s.y)))continue;
    out.push({x:s.x-1,y:top?s.y-1:s.y-1,w:s.w+2,h:s.h+2,k});for(const q of side)out.push({x:q.x-1,y:q.y-1,w:q.w+2,h:q.h+2})}
  if(!out.length)return t;
  // (the space between the feet belongs to the drawing: only the line and its feet go)
  const boxes=out.flatMap(b=>{if(!b.k)return [b];const s=S[b.k],f=Math.round(.3*cap),l=Math.round(.35*s.h),top=(()=>{let n=0;for(let x=s.x;x<s.x+s.w;x++)if(C.lab[(s.y+2)*W+x]===b.k)n++;return n>.5*s.w})();return [{x:b.x,y:top?b.y:s.y+s.h-l,w:b.w,h:l+1},{x:b.x,y:b.y,w:f,h:b.h},{x:b.x+b.w-f,y:b.y,w:f,h:b.h}]});
  return withoutBoxes(t,boxes)}
// A mass number raised before its element: H¹⁸O, ¹³C, ¹⁵N. The small digits at the upper left of the letter, together one of the masses
// used as labels; the letters before them (the H of HO) belong to the same label. The label keeps iso = [place of the letter, mass]
const ISOTOPES={C:[11,13,14],N:[13,15],O:[15,17,18],F:[18],S:[33,34,35],P:[32,33],I:[123,124,125,131]};
function isotopeMarks(t){
  if(!t?.labels||!t.graph||!t.weak||!t.blobs)return t;const {cap,W}=t,N=t.graph.nodes;let out=t;
  const digitOf=b=>{const m=new Uint8Array(b.w*b.h);for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)m[y*b.w+x]=t.weak[(b.y+y)*W+b.x+x];const [ch,v]=readDigit(m,b.w,b.h);if(b.w<.5*b.h){let n=0;for(let y=0;y<b.h;y++)for(let x=Math.round(b.w*.5);x<b.w;x++)if(m[y*b.w+x]){n++;break}if(n>.9*b.h&&!(v>=.7&&ch!=='1'))return '1'}return v>=.5?ch:null};
  for(const l of t.labels){if(!out.labels.includes(l)||l.boxes.length!==l.text.length)continue;
    for(let j=0;j<l.text.length;j++){const masses=ISOTOPES[l.text[j]],b=l.boxes[j];if(!masses||/[a-z]/.test(l.text[j+1]||'')||b.h<.8*cap)continue;
      const up=q=>q.h>.45*b.h&&q.h<.86*b.h&&q.w<.75*b.h&&q.y<b.y+.12*b.h&&q.y+q.h<b.y+.74*b.h&&q.y+q.h>b.y+.2*b.h,
        all=[...out.blobs.map(m=>m.box&&{b:m.box,m}).filter(Boolean),...l.boxes.slice(0,j).map((q,k)=>({b:q,k})),...out.labels.filter(o=>o!==l&&o.boxes.length===1).map(o=>({b:o.boxes[0],o}))].filter(q=>up(q.b));
      const row=[];for(let x=b.x;row.length<3;){const q=all.find(q=>!row.includes(q)&&x-q.b.x-q.b.w>-.08*cap&&x-q.b.x-q.b.w<.24*cap&&(!row.length||Math.abs(q.b.h-row[0].b.h)<.12*cap&&Math.abs(q.b.y-row[0].b.y)<.12*cap));if(!q)break;row.unshift(q);x=q.b.x}
      if(row.length<2)continue;const d=row.map(q=>digitOf(q.b));if(!d.every(Boolean)||!masses.includes(+d.join('')))continue;
      // (the letters before the number: of this label, or a label of its own that ends there)
      const own=l.boxes.slice(0,j).map((q,k)=>k).filter(k=>!row.some(q=>q.k===k)),x0=row[0].b.x;let pre=own.map(k=>[l.text[k],l.boxes[k]]);
      const head=pre.length?null:out.labels.find(o=>o!==l&&/^H[23]?$/.test(o.text)&&o.boxes.length===o.text.length&&(q=>x0-q.x-q.w>-.1*cap&&x0-q.x-q.w<.35*cap)(o.boxes[o.boxes.length-1])&&Math.abs(o.boxes[0].y+o.boxes[0].h-b.y-b.h)<.12*cap);
      if(head)pre=[...head.text].map((c,k)=>[c,head.boxes[k]]);
      const text=pre.map(p=>p[0]).join('')+l.text.slice(j),boxes=[...pre.map(p=>p[1]),...l.boxes.slice(j)],gone=new Set([...row.map(q=>q.o).filter(Boolean),head]),inside=p=>row.some(({b:q})=>p.x>q.x-2&&p.x<q.x+q.w+2&&p.y>q.y-2&&p.y<q.y+q.h+2);
      const {chars,...rest}=l,wipe=m=>{if(!m)return m;const o=m.slice();for(const {b:q} of row)for(let y=Math.max(0,q.y-1);y<=Math.min(t.H-1,q.y+q.h);y++)for(let x=Math.max(0,q.x-1);x<=Math.min(W-1,q.x+q.w);x++)o[y*W+x]=0;return o};
      out={...out,labels:out.labels.filter(o=>!gone.has(o)).map(o=>o===l?{...rest,text,boxes,iso:[pre.length,+d.join('')]}:o),blobs:out.blobs.filter(m=>!row.some(q=>q.m===m)),weak:wipe(out.weak),strong:wipe(out.strong),mask:wipe(out.mask),mask0:wipe(out.mask0),
        graph:{...out.graph,adj:out.graph.adj.map((a,i)=>inside(N[i])?new Set():new Set([...a].filter(k=>!inside(N[k]))))}};break}}
  return out}
// sn1, sn2 and sn3: the names of the places of a glycerol, no part of the structure
function snMarks(t){
  if(!t?.labels||!t.graph||!t.blobs)return t;const cap=t.cap,ls=t.labels.filter(l=>/^sn$/i.test(l.text)&&l.boxes.length===2&&l.boxes.every(b=>b.h<.86*cap));if(ls.length<2)return t;const out=[];
  for(const l of ls){const b=l.boxes[1],q=(t.blobs||[]).map(m=>m.box).find(q=>q&&q.x>=b.x+b.w-.05*cap&&q.x-b.x-b.w<.35*cap&&Math.abs(q.y+q.h-b.y-b.h)<.12*cap&&q.h>1.2*b.h&&q.h<1.6*b.h&&q.w<q.h);if(!q)return t;const y=Math.min(q.y,b.y),a=l.boxes[0];
    out.push({x:a.x-1,y:a.y-1,w:b.x+b.w-a.x+2,h:Math.max(a.h,b.h)+2},{x:q.x-1,y:q.y-1,w:q.w+2,h:q.h+2})}
  return withoutBoxes(t,out)}
// The n of Bn whose arch stands apart from its stem in thin print (the stem alone reads as I or l, lower than the capitals): the mark
// right behind the stem, on the same line and as high, belongs to it when both together read as an n
function brokenN(t){
  if(!t?.labels||!t.graph||!t.weak)return t;const cap=t.cap,N=t.graph.nodes;let C=null,out=t;
  for(const l of t.labels){if(!/B[Il1]$/.test(l.text)||l.boxes.length!==l.text.length)continue;const b=l.boxes[l.boxes.length-1],B=l.boxes[l.boxes.length-2];
    if(b.h>.85*B.h||b.h<.55*B.h||Math.abs(b.y+b.h-B.y-B.h)>.12*cap||b.w>.5*b.h)continue;C??=components(t.weak,t.W,t.H);
    const k=C.stats.findIndex(s=>s&&s.x>b.x+b.w-1&&s.x-b.x-b.w<.22*cap&&Math.abs(s.y-b.y)<.12*cap&&Math.abs(s.y+s.h-b.y-b.h)<.12*cap&&s.w>.22*cap&&s.w<.6*cap);if(k<0)continue;const s=C.stats[k];
    const x0=b.x,y0=Math.min(b.y,s.y),w=s.x+s.w-x0,h=Math.max(b.y+b.h,s.y+s.h)-y0,m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(t.weak[(y0+y)*t.W+x0+x])m[y*w+x]=1;
    // (the gap between the stem and the arch is closed near the head)
    for(let y=0;y<.4*h;y++){let q=-1;for(let x=0;x<w;x++)if(m[y*w+x]){if(q>=0&&x-q>1&&x-q<.25*cap)for(let z=q;z<x;z++)m[y*w+z]=1;q=x}}
    const [ch,v]=readLetter(m,w,h);if(ch!=='n'||v<.5)continue;
    const on=N.map(p=>p.x>x0-2&&p.x<x0+w+2&&p.y>y0-2&&p.y<y0+h+2);
    out={...out,labels:out.labels.map(q=>q===l?{...l,text:l.text.slice(0,-1)+'n',boxes:[...l.boxes.slice(0,-1),{x:x0,y:y0,w,h}]}:q),blobs:(out.blobs||[]).filter(p=>!p.box||!(p.box.x>=x0-2&&p.box.x+p.box.w<=x0+w+2&&p.box.y>=y0-2&&p.box.y+p.box.h<=y0+h+2)),graph:{...out.graph,adj:out.graph.adj.map((a,i)=>on[i]?new Set():new Set([...a].filter(j=>!on[j])))}}}
  return out}
// The H of an OH that touched another letter, read since (the H of the ring above it): now it stands free beside its O, and the lines
// traced along its stems are no bonds
function freedH(t){
  if(!t?.labels||!t.graph||!t.weak)return t;const cap=t.cap,N=t.graph.nodes,A=t.graph.adj;let C=null,out=t;
  for(const l of t.labels){if(l.text!=='O'||l.boxes.length!==1)continue;const o=l.boxes[0];if(!N.some((p,i)=>A[i].size&&p.x>o.x+o.w&&p.x<o.x+o.w+1.2*cap&&p.y>o.y-.1*cap&&p.y<o.y+o.h+.1*cap))continue;C??=components(t.weak,t.W,t.H);
    const k=C.stats.findIndex(s=>s&&s.x-o.x-o.w>-.05*cap&&s.x-o.x-o.w<.35*cap&&Math.abs(s.y-o.y)<.15*cap&&Math.abs(s.y+s.h-o.y-o.h)<.15*cap&&s.w>.6*cap&&s.w<1.1*cap);if(k<0)continue;const s=C.stats[k];
    if(t.labels.some(q=>q!==l&&q.boxes.some(b=>b.x<s.x+s.w&&b.x+b.w>s.x&&b.y<s.y+s.h-2&&b.y+b.h>s.y+2)))continue;
    const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=C.lab[(s.y+y)*t.W+s.x+x]===k?1:0;const [ch,v]=readLetter(m,s.w,s.h);if(ch!=='H'||v<.6)continue;
    const on=N.map(p=>p.x>s.x-3&&p.x<s.x+s.w+3&&p.y>s.y-3&&p.y<s.y+s.h+3);
    out={...out,labels:out.labels.map(q=>q===l?{...l,text:'OH',boxes:[o,{x:s.x,y:s.y,w:s.w,h:s.h}]}:q),graph:{...out.graph,adj:out.graph.adj.map((a,i)=>on[i]?new Set():new Set([...a].filter(j=>!on[j])))}}}
  // (an H crossed by a bond beside its O: two stems as tall as the O and the bar between them, with little else inside; the bond that
  // crosses it goes on to its end, the lines traced along the letter go)
  const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);for(let d=-1;d<=1;d++)if(x+d>=0&&x+d<t.W&&y>=0&&y<t.H&&t.weak[y*t.W+x+d])return true;return false};
  for(const l of out.labels){if(l.text!=='O'||l.boxes.length!==1||l.boxes[0].h<.85*cap||l.boxes[0].h>1.3*cap)continue;const o=l.boxes[0],y0=o.y+.08*o.h,y1=o.y+.92*o.h;
    const stem=x=>{let n=0,k=0;for(let y=y0;y<=y1;y++){k++;if(ink(x,y))n++}return n/k},row=(y,a,b)=>{let n=0,k=0;for(let x=a;x<=b;x++){k++;if(ink(x,y))n++}return n/k};let best=null;
    for(const side of [-1,1])for(let gap=.08;gap<.4;gap+=.03)for(let w=.6;w<.9;w+=.03){const x1=side<0?o.x-gap*cap:o.x+o.w+(gap+w)*cap,x0=x1-w*cap;if(x0<2||x1>t.W-3)continue;const a=stem(x0),b=stem(x1);if(a<.93||b<.93)continue;
      const mid=Math.max(...[.4,.44,.48,.52,.56].map(f=>row(o.y+f*o.h,x0,x1))),free=[.14,.24,.7,.8,.9].map(f=>row(o.y+f*o.h,x0+.14*cap,x1-.14*cap)),q=a+b+mid-free.reduce((p,v)=>p+v,0)/5;
      if(mid<.95||free.filter(v=>v<.5).length<5||(best&&best.q>=q))continue;best={q,side,x0,x1}}
    if(!best)continue;const pad=.1*cap,X0=best.x0-.18*cap,X1=best.x1+(best.side<0?.05:.18)*cap,Y0=o.y-pad,Y1=o.y+o.h+pad,in_=p=>p.x>X0&&p.x<X1&&p.y>Y0&&p.y<Y1,adj=out.graph.adj.map(q=>new Set(q));
    if(out.labels.some(q=>q!==l&&q.boxes.some(b=>b.x+b.w/2>X0&&b.x+b.w/2<X1&&b.y+b.h/2>Y0&&b.y+b.h/2<Y1))||!N.some((p,i)=>adj[i].size&&in_(p)))continue;
    const keep=[];N.forEach((u,i)=>{if(in_(u))return;for(const j of adj[i]){if(!in_(N[j]))continue;const d=tdist(u,N[j])||1,ux=(N[j].x-u.x)/d,uy=(N[j].y-u.y)/d;let far=j,fd=d;
        N.forEach((p,k)=>{if(!in_(p)||!adj[k].size)return;const s=(p.x-u.x)*ux+(p.y-u.y)*uy;if(s<=fd||Math.abs((p.x-u.x)*uy-(p.y-u.y)*ux)>.14*cap)return;for(let q=d;q<s;q+=2)if(!ink(u.x+(p.x-u.x)*q/s,u.y+(p.y-u.y)*q/s))return;far=k;fd=s});keep.push([i,far])}});
    N.forEach((p,i)=>{if(in_(p)){for(const j of adj[i])adj[j].delete(i);adj[i].clear()}});for(const [i,j] of keep){adj[i].add(j);adj[j].add(i)}
    // (its end belongs to the other label it points at, close behind the H)
    const nodes=out.graph.nodes.slice();for(const [i,j] of keep){const u=nodes[i],p=nodes[j],d=tdist(u,p)||1,ux=(p.x-u.x)/d,uy=(p.y-u.y)/d;for(let q=0;q<.6*cap;q++){const x=p.x+ux*q,y=p.y+uy*q;
        if(out.labels.some(k=>k!==l&&k.boxes.some(b=>x>b.x-2&&x<b.x+b.w+2&&y>b.y-2&&y<b.y+b.h+2))){nodes[j]={...p,x,y};break}}}
    const box={x:Math.round(best.x0-.06*cap),y:o.y,w:Math.round(best.x1-best.x0+.12*cap),h:o.h};
    out={...out,labels:out.labels.map(q=>q===l?{...l,text:best.side<0?'HO':'OH',crossed:best.side<0?0:1,boxes:best.side<0?[box,o]:[o,box]}:q),graph:{...out.graph,nodes,adj}}}
  return out}
function groupNames(t){
  if(!t?.labels||!t.graph||!t.weak||t.serif||typeof EXPANSIONS==='undefined')return t;const cap=t.cap,N=t.graph.nodes,A=t.graph.adj,gone=new Set(),dead=new Set();let C=null,blobs=t.blobs,changed=false;
  const hit=(p,q)=>p.x<q.x+q.w&&p.x+p.w>q.x&&p.y<q.y+q.h&&p.y+p.h>q.y,out=(bs,p)=>Math.min(...bs.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))));
  const labels=t.labels.map(l=>{if(dead.has(l)||l.sugar||!/^[A-Za-z]{1,6}$/.test(l.text)||/^([NOSPFIHDRXCB]|O[HR]|[HR]O|NH|HN|SH|HS|Cl|Br|OMe|MeO|OAc|OBn|OBz|OTs|OTf|Me|Et|Ph)$/.test(l.text))return l;
    const base=l.boxes[0].y+l.boxes[0].h;if(l.boxes.some(b=>Math.abs(b.y+b.h-base)>.35*cap))return l;C??=components(t.weak,t.W,t.H).stats;
    let run=l.boxes.map(b=>({...b}));
    // (letters and hyphens on its line, close by)
    for(let more=true;more;){more=false;const x0=Math.min(...run.map(b=>b.x)),x1=Math.max(...run.map(b=>b.x+b.w));
      for(const s of C){if(!s||s.h>1.3*cap||s.w>1.3*cap||run.some(b=>hit(b,s)))continue;const gap=s.x>=x1-1?s.x-x1:x0-s.x-s.w;if(gap<-2||gap>.32*cap)continue;
        const bottom=s.y+s.h,letter=bottom>base-.12*cap&&bottom<base+.4*cap&&s.h>.55*cap,dash=s.w>.2*cap&&s.w<.5*cap&&s.h<.2*cap&&bottom<base-.2*cap&&bottom>base-.5*cap;
        // (an i without its dot, a dot over it)
        if(!letter&&!dash)continue;run.push({x:s.x,y:s.y,w:s.w,h:s.h});more=true;break}}
    run.sort((p,q)=>p.x-q.x);if(run.length<2)return l;
    const ends=N.filter((p,i)=>A[i].size===1&&(d=>d>2&&d<.55*cap)(out(run,p))).length;if(ends>1)return l;
    const x0=run[0].x,x1=Math.max(...run.map(b=>b.x+b.w)),y0=Math.floor(Math.min(...run.map(b=>b.y),...C.filter(s=>s&&s.h<.3*cap&&s.w<.35*cap&&run.some(b=>b.w<.3*cap&&Math.abs(s.x+s.w/2-b.x-b.w/2)<.12*cap&&s.y+s.h<=b.y+1&&s.y+s.h>b.y-.35*cap)).map(s=>s.y))),y1=Math.max(...run.map(b=>b.y+b.h)),w=x1-x0,h=y1-y0;if(y0<0||h>1.6*cap)return l;
    const at=(x,y)=>t.weak[(y+y0)*t.W+x+x0],grids=new Map(),q0=symbolGrid(at,w,h,4);if(!q0)return l;
    const score=name=>Math.max(-1,...nameLook(name).map(g=>{const da=Math.abs(Math.log(q0.asp/g.asp));if(da>.14)return -1;if(!grids.has(g.W))grids.set(g.W,symbolGrid(at,w,h,g.W).v);const v=grids.get(g.W);let i=0,u=0;for(let k=0;k<v.length;k++){i+=Math.min(v[k],g.v[k]);u+=Math.max(v[k],g.v[k])}return i/(u+1e-6)-.5*da}));
    const r=[...new Set([...NAMES,l.text])].map(n=>[n,score(n)]).sort((a,b)=>b[1]-a[1]);
    if(!GROUP_NAMES.has(r[0][0])||r[0][0]===l.text||!(r[0][1]>=.62&&r[0][1]-r[1][1]>=.03||r[0][1]>=.5&&r[0][1]-r[1][1]>=.2))return l;
    // (against every other known name of about its length and with its first letter, OAc beside OAd)
    if(Object.keys({...EXPANSIONS,...TRACE_GROUPS}).some(n=>n!==r[0][0]&&n[0]===r[0][0][0]&&Math.abs(n.length-r[0][0].length)<2&&/^[A-Za-z-]+$/.test(n)&&score(n)>r[0][1]-.06))return l;
    changed=true;for(const o of t.labels)if(o!==l&&o.boxes.some(b=>run.some(q=>hit(b,q))))dead.add(o);
    N.forEach((p,k)=>{if(A[k].size&&out(run,p)===0&&[...A[k]].every(j=>out(run,N[j])<2))gone.add(k)});blobs=blobs?.filter(m=>out(run,m)>0);return {...l,text:r[0][0],boxes:run,named:true}});
  return changed?{...t,labels:labels.filter(l=>!dead.has(l)),blobs,graph:gone.size?{...t.graph,adj:A.map((q,k)=>gone.has(k)?new Set():new Set([...q].filter(j=>!gone.has(j))))}:t.graph}:t}
function elementSymbols(t){
  if(!t?.labels||!t.graph||!t.weak||t.serif)return t;const cap=t.cap,N=t.graph.nodes,A=t.graph.adj,gone=new Set();
  const out=(bs,p)=>Math.min(...bs.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h)))),// (a line that stops farther away counts when it points straight at the letters)
    aims=(bs,p,i)=>{const q=N[[...A[i]][0]],l=Math.hypot(p.x-q.x,p.y-q.y)||1,ux=(p.x-q.x)/l,uy=(p.y-q.y)/l;if(l<.6*cap)return false;for(let s=0;s<1.6*cap;s+=.1*cap)if(out(bs,{x:p.x+ux*s,y:p.y+uy*s})===0)return true;return false},
    ends=bs=>N.filter((p,i)=>A[i].size===1&&!gone.has(i)&&(d=>d>0&&(d<.55*cap||d<1.4*cap&&aims(bs,p,i)))(out(bs,p))).length;
  const pick=(l,one)=>{const r=symbolLook(t,l.boxes).filter(([el])=>one===(el.length===1));return r.length&&r[0][1]>=(one?.7:.55)&&r[0][1]-(r[1]?.[1]??0)>=(one?.08:.02)?r[0][0]:null};
  // (praseodymium and holmium look like a propyl and an OH group: those are left as they were read)
  let labels=t.labels.map(l=>{if(l.text==='Lr'||l.text.length!==l.boxes.length||l.boxes.length>2||l.boxes[0].h<.7*cap||ends(l.boxes)<3)return /^(Co|Os)$/.test(l.text)&&l.boxes.length===2?{...l,text:l.text.toUpperCase()}:l;const one=l.boxes.length===1;if(one&&!/^[uUvVwWkK]$/.test(l.text))return l;
    const el=pick(l,one);
    // (a group read as such, Me beside the crowded lines of a ring, is no Mo)
    if(typeof EXPANSIONS!=='undefined'&&(EXPANSIONS[l.text]||TRACE_GROUPS[l.text])&&!SYMBOLS.includes(l.text))return l;return el&&el!==l.text&&!/^(Pr|Ho)$/.test(el)?{...l,text:el,lead:el==='Pb'}:el==='Pb'?{...l,lead:true}:l});
  const C=components(t.weak,t.W,t.H);let blobs=t.blobs;
  // (Mg, Ag, Hg whose g was not read: a mark right after the letter that goes down below its line)
  labels=labels.map(l=>{if(!/^(M|A|H|Lr)$/.test(l.text)||ends(l.boxes)<2)return l;const b=l.boxes[0],s=C.stats.find((s,i)=>i&&s&&s.x>=b.x+b.w-2&&s.x-b.x-b.w<.25*b.h&&s.y>b.y+.1*b.h&&s.y+s.h>b.y+1.12*b.h&&s.y+s.h<b.y+1.45*b.h&&s.w>.4*b.h&&s.w<b.h);if(!s)return l;
    const g={x:s.x,y:s.y,w:s.w,h:s.h},q={...l,boxes:[b,g],chars:[l.chars?.[0],'g']};if(labels.some(o=>o!==l&&o.boxes.some(e=>e.x<g.x+g.w&&e.x+e.w>g.x&&e.y<g.y+g.h&&e.y+e.h>g.y)))return l;
    const own=N.map((p,k)=>k).filter(k=>A[k].size&&out([g],N[k])===0);own.forEach(k=>gone.add(k));const el=ends(q.boxes)>=3?pick(q,false):null;
    if(!/^(Mg|Ag|Hg)$/.test(el||'')){own.forEach(k=>gone.delete(k));return l}blobs=blobs?.filter(m=>out([g],m)>0);return {...q,text:el}});
  // V, W, K, letters the reader does not know: a mark of letter height by itself where three line ends or more point
  for(let i=1;i<=C.n;i++){const s=C.stats[i];if(s.h<.8*cap||s.h>1.25*cap||s.w<.6*cap||s.w>1.7*cap)continue;const b={x:s.x,y:s.y,w:s.w,h:s.h};
    if(labels.some(l=>l.boxes.some(q=>q.x<b.x+b.w&&q.x+q.w>b.x&&q.y<b.y+b.h&&q.y+q.h>b.y)))continue;const own=N.map((p,k)=>k).filter(k=>A[k].size&&out([b],N[k])===0);if(own.some(k=>[...A[k]].some(j=>!own.includes(j))))continue;
    own.forEach(k=>gone.add(k));const l={text:'',boxes:[b],chars:[]},el=ends([b])>=3?pick(l,true):null;if(!el){own.forEach(k=>gone.delete(k));continue}
    labels=[...labels,{...l,text:el,chars:[el]}];blobs=blobs?.filter(m=>out([b],m)>0)}
  if(!gone.size)return labels.every((l,i)=>l===t.labels[i])?t:{...t,labels,blobs};
  return {...t,labels,blobs,graph:{...t.graph,nodes:N,adj:A.map((q,k)=>gone.has(k)?new Set():q)}}}
// The raised 0 of Pd(0), a small ring at the top right of the letters of a metal: kept with the label (ox, oxBox), no bond.
function zeroMetal(t){
  if(!t?.labels||!t.blobs||!t.weak)return t;const cap=t.cap,at=(x,y)=>t.weak[Math.round(y)*t.W+Math.round(x)];let blobs=t.blobs;
  const labels=t.labels.map(l=>{if(!TRACE_METAL.test(l.text)||l.text==='Lr')return l;const e=l.boxes[l.boxes.length-1],y1=Math.max(...l.boxes.map(b=>b.y+b.h)),y0=Math.min(...l.boxes.map(b=>b.y));
    const m=blobs.find(({box:b})=>b&&b.h>.5*cap&&b.h<.95*cap&&b.w>.3*cap&&b.w<.75*cap&&b.w<b.h&&b.x>e.x+e.w-.1*cap&&b.x<e.x+e.w+.4*cap&&b.y<y0+.1*cap&&b.y>y0-.6*cap&&b.y+b.h<y1-.25*cap&&(()=>{
      // paper in the middle, and ink all round it
      const cx=b.x+b.w/2,cy=b.y+b.h/2;if(at(cx,cy))return false;let n=0;for(let k=0;k<16;k++){const c=Math.cos(k*Math.PI/8),s=Math.sin(k*Math.PI/8);for(let u=.2;u<=1.1;u+=.05)if(at(cx+c*u*b.w/2,cy+s*u*b.h/2)){n++;break}}return n>=15})());
    if(!m)return l;blobs=blobs.filter(b=>b!==m);return {...l,ox:'0',oxBox:m.box}});
  return blobs===t.blobs?t:{...t,labels,blobs}}
// Ph2P written to the left of its phosphorus: Ph and P read as two labels with the lowered 2 between them. One label; the strokes
// of the 2 are no lines of the structure
function phosphines(t){
  if(!t?.labels||!t.weak||!t.graph)return t;const {cap,W,H}=t,two=[],made=new Map(),gone=new Set();
  for(const l of t.labels){if(!/^(Ph|Me|Et|Cy|iPr|tBu)$/.test(l.text))continue;const a=l.boxes[l.boxes.length-1],b0=l.boxes[0],x0=a.x+a.w;
    const p=t.labels.find(o=>o.text==='P'&&o.boxes[0].x-x0>.3*cap&&o.boxes[0].x-x0<1.15*cap&&Math.abs(o.boxes[0].y+o.boxes[0].h-b0.y-b0.h)<.12*cap);if(!p)continue;
    // (a mark set low between the two, no higher than the middle of the letters)
    const x1=p.boxes[0].x,foot=b0.y+b0.h;let top=1e9,low=0,c=0;for(let y=Math.max(0,b0.y);y<Math.min(H,foot+.5*cap);y++)for(let x=x0+1;x<x1-1;x++)if(t.weak[y*W+x]){c++;top=Math.min(top,y);low=Math.max(low,y)}
    if(c<.08*cap*cap||top<b0.y+.35*b0.h||low<foot+.1*cap||low-top<.5*cap)continue;
    // (a 3 is open to the left below its middle, where the stroke of a 2 runs down to the left)
    {let m=0,k=0,a=1e9,z=0;for(let y=top;y<=low;y++)for(let x=x0+1;x<x1-1;x++)if(t.weak[y*W+x]){a=Math.min(a,x);z=Math.max(z,x);const v=(y-top)/(low-top);if(v>.58&&v<.76){m+=x;k++}}if(k&&(m/k-a)/((z-a)||1)>.6)continue}
    const box={x:x0+1,y:top,w:x1-x0-2,h:low-top+1};two.push({x:x0-1,y:top-1,w:x1-x0+2,h:low-top+3});gone.add(p);made.set(l,{...l,text:l.text+'2P',boxes:[...l.boxes,box,p.boxes[0]]})}
  if(!two.length)return t;const labels=t.labels.filter(l=>!gone.has(l)).map(l=>made.get(l)||l);return {...withoutBoxes(t,two),labels}}
// The dashes of a short hashed bond to an H, run together in heavy print, read as a t: a lone t right at the H, its other end at a
// corner of the drawing. It is given back to the marks.
function hashedT(t){
  if(!t?.labels||!t.blobs||!t.graph)return t;let labels=t.labels,blobs=t.blobs;const cap=t.cap;
  for(const l of t.labels){if(!/^[tIl]$/.test(l.text)||l.boxes.length!==1)continue;const b=l.boxes[0],c={x:b.x+b.w/2,y:b.y+b.h/2};if(Math.max(b.w,b.h)<1.4*Math.min(b.w,b.h))continue;
    const v=b.h>b.w,H=t.labels.find(o=>{if(o.text!=='H'||o.boxes.length!==1)return false;const q=o.boxes[0],dx=Math.max(b.x-q.x-q.w,0,q.x-b.x-b.w),dy=Math.max(b.y-q.y-q.h,0,q.y-b.y-b.h),ax=q.x+q.w/2-c.x,ay=q.y+q.h/2-c.y;return Math.hypot(dx,dy)<.45*cap&&(v?Math.abs(ax)<.3*Math.abs(ay):Math.abs(ay)<.3*Math.abs(ax))});if(!H)continue;
    const q=H.boxes[0],ux=c.x-q.x-q.w/2,uy=c.y-q.y-q.h/2,ul=Math.hypot(ux,uy),half=(v?b.h:b.w)/2;
    if(!t.graph.nodes.some((n,i)=>{if(t.graph.adj[i].size<2)return false;const s=((n.x-c.x)*ux+(n.y-c.y)*uy)/ul-half,o=Math.abs((n.x-c.x)*uy-(n.y-c.y)*ux)/ul;return s>-.1*cap&&s<.6*cap&&o<.3*cap}))continue;
    labels=labels.filter(o=>o!==l);blobs=[...blobs,{...c,ux:v?0:1,uy:v?1:0,len:Math.max(b.w,b.h),thick:Math.min(b.w,b.h),area:b.area||.7*b.w*b.h,box:b}]}
  return labels===t.labels?t:{...t,labels,blobs}}
// The dot written for the middle carbon of an allene: a round spot with two lines ending beside it on one side and two on the
// opposite side. It is read as the C that is written there in other drawings.
function alleneDots(t){
  if(!t?.labels||!t.blobs||!t.graph)return t;const cap=t.cap,N=t.graph.nodes,ends=N.filter((v,i)=>t.graph.adj[i].size===1),add=[];
  for(const b of t.blobs){const s=b.box;if(!s||b.len>1.3*b.thick||b.len<.18*cap||b.len>.6*cap||s.area<.68*s.w*s.h||t.labels.some(l=>l.boxes.some(q=>Math.hypot(Math.max(q.x-b.x,0,b.x-q.x-q.w),Math.max(q.y-b.y,0,b.y-q.y-q.h))<.3*cap)))continue;
    const near=ends.filter(v=>Math.hypot(v.x-b.x,v.y-b.y)<.75*cap).map(v=>({v,a:Math.atan2(v.y-b.y,v.x-b.x)}));if(near.length!==4)continue;
    const gap=(p,q)=>{const d=Math.abs(p-q)%(2*Math.PI);return Math.min(d,2*Math.PI-d)},one=near.filter(q=>gap(q.a,near[0].a)<1.4),two=near.filter(q=>!one.includes(q));if(one.length!==2||two.length!==2)continue;
    const mid=ps=>({x:(ps[0].v.x+ps[1].v.x)/2-b.x,y:(ps[0].v.y+ps[1].v.y)/2-b.y}),p=mid(one),q=mid(two);if(p.x*q.x+p.y*q.y>-.95*Math.hypot(p.x,p.y)*Math.hypot(q.x,q.y))continue;
    add.push([b,{text:'C',dot:true,boxes:[{...s}]}])}
  return add.length?{...t,labels:[...t.labels,...add.map(x=>x[1])],blobs:t.blobs.filter(b=>!add.some(x=>x[0]===b))}:t}
// OH and HO of two rings side by side, close enough to be read as one label: two hydroxy groups
function hydroxyPairs(t){
  if(!t?.labels?.some(l=>/^OHH[Oo0]$/.test(l.text||'')&&l.boxes.length===4))return t;
  return {...t,labels:t.labels.flatMap(l=>/^OHH[Oo0]$/.test(l.text||'')&&l.boxes.length===4?[{...l,text:'OH',boxes:l.boxes.slice(0,2)},{...l,text:'HO',boxes:l.boxes.slice(2)}]:[l])}}
// Letters of a small picture: an r as tall as the capitals at the end of a bond is an F, and an H and an N side by side on one line,
// a little wider apart than the letters of a word, are one label (HN, NH)
function smallPairs(t){
  if(!t?.labels||!t.graph)return t;const cap=t.cap,one=l=>l.boxes?.length===1,fs=t.labels.filter(l=>one(l)&&l.text==='F').map(l=>l.boxes[0]);
  let labels=t.labels.map(l=>one(l)&&l.text==='r'&&fs.some(b=>Math.abs(b.h-l.boxes[0].h)<.12*b.h&&Math.hypot(b.x-l.boxes[0].x,b.y-l.boxes[0].y)<6*cap)?{...l,text:'F'}:l);
  // (Na read as NB: the second letter is lower than the first)
  labels=labels.map(l=>l.text==='NB'&&l.boxes?.length===2&&l.boxes[1].h<.88*l.boxes[0].h?{...l,text:'Na'}:l);
  const end=b=>t.graph.nodes.some((v,i)=>t.graph.adj[i].size===1&&Math.hypot(Math.max(b.x-v.x,0,v.x-b.x-b.w),Math.max(b.y-v.y,0,v.y-b.y-b.h))<.4*cap);
  for(const h of labels.filter(l=>one(l)&&l.text==='H')){const b=h.boxes[0];if(end(b))continue;
    const n=labels.find(l=>one(l)&&l.text==='N'&&Math.abs(l.boxes[0].y-b.y)<.1*cap&&Math.abs(l.boxes[0].h-b.h)<.12*cap&&(g=>g>-.05*cap&&g<.38*cap)(Math.max(l.boxes[0].x-b.x-b.w,b.x-l.boxes[0].x-l.boxes[0].w)));if(!n)continue;
    const q=n.boxes[0],x0=Math.min(b.x+b.w,q.x+q.w),x1=Math.max(b.x,q.x);if((t.blobs||[]).some(m=>m.x>=x0-1&&m.x<=x1+1&&m.y>b.y&&m.y<b.y+b.h))continue;
    const first=b.x<q.x;labels=labels.filter(l=>l!==h&&l!==n).concat({...n,text:first?'HN':'NH',boxes:first?[b,q]:[q,b],chars:first?[...(h.chars||[]),...(n.chars||[])]:[...(n.chars||[]),...(h.chars||[])]})}
  return {...t,labels}}
// H3C, H3CO and H3CO2C in small print: the low 3 is read as an S, and the H before it stands alone
function leftMethyl(t){
  if(!t?.labels)return t;const cap=t.cap,gone=new Set(),made=new Map();
  // (the whole group H3CO2C in pieces: H, a low mark, C, O, a low mark, C, one close behind the other on one line)
  {const all=t.labels.filter(l=>l.boxes.length===l.text.length).flatMap(l=>l.boxes.map((b,i)=>({b,ch:l.text[i],l})));for(const m of t.blobs||[])if(m.box&&m.box.h>.45*cap&&!all.some(q=>q.b.x<m.box.x+m.box.w&&q.b.x+q.b.w>m.box.x&&q.b.y<m.box.y+m.box.h&&q.b.y+q.b.h>m.box.y))all.push({b:m.box,ch:'',m});
    for(const h of all){if(h.ch!=='H'||h.l.text!=='H'&&!/^H.C/.test(h.l.text)||h.l.boxes[0]!==h.b||h.b.h<.8*cap)continue;const foot=h.b.y+h.b.h,row=[h];
      while(row.length<7){const e=row[row.length-1].b,n=all.filter(q=>!row.includes(q)&&q.b.x>e.x&&q.b.x-e.x-e.w>-.15*cap&&q.b.x-e.x-e.w<.35*cap&&q.b.y<foot&&q.b.y+q.b.h>foot-.2*cap&&q.b.y+q.b.h<foot+.5*cap&&q.b.w<1.2*cap).sort((p,q)=>p.b.x-q.b.x)[0];if(!n)break;row.push(n)}
      const low=q=>q.b.h<.88*h.b.h&&q.b.y+q.b.h>foot+.08*cap&&q.b.y>h.b.y+.2*cap,flat=q=>Math.abs(q.b.y+q.b.h-foot)<.15*cap;
      if(row.length!==6||!low(row[1])||!low(row[4])||![2,3,5].every(i=>flat(row[i]))||!/^[Cc]$/.test(row[2].ch)||!/^[Oo0]$/.test(row[3].ch)||!/^[Cc]$/.test(row[5].ch))continue;
      const own=new Set(row.map(q=>q.l).filter(Boolean));if([...own].some(l=>gone.has(l)||l.boxes.some(b=>!row.some(q=>q.b===b))))continue;
      for(const l of own)if(l!==h.l)gone.add(l);const marks=new Set(row.map(q=>q.m).filter(Boolean));t={...t,blobs:(t.blobs||[]).filter(b=>!marks.has(b))};
      made.set(h.l,{...h.l,text:'H3CO2C',boxes:row.map(q=>q.b),chars:[...own].flatMap(l=>l.chars||[])})}}
  for(const l of t.labels){if(gone.has(l)||made.has(l)||!/^[Ss3]C/.test(l.text||'')||l.boxes.length!==l.text.length)continue;const [d,c]=l.boxes,foot=c.y+c.h;
    if(d.h>.88*c.h||d.y+d.h<foot+.08*cap||d.y<c.y+.2*cap)continue;
    const h=t.labels.find(o=>o!==l&&!gone.has(o)&&o.text==='H'&&o.boxes.length===1&&Math.abs(o.boxes[0].y+o.boxes[0].h-foot)<.15*cap&&d.x-o.boxes[0].x-o.boxes[0].w>-.15*cap&&d.x-o.boxes[0].x-o.boxes[0].w<.35*cap);
    if(h){gone.add(h);made.set(l,{...l,text:'H3'+l.text.slice(1),boxes:[h.boxes[0],...l.boxes],chars:[...(h.chars||[]),...(l.chars||[])]})}}
  return made.size?{...t,labels:t.labels.filter(l=>!gone.has(l)).map(l=>made.get(l)||l)}:t}
// R1 and OR2 in small print: the R is read as a P. A P with a small raised digit right behind it is an R
function raisedR(t){
  if(!t?.labels||!t.blobs||!t.weak)return t;const cap=t.cap;let hit=false;
  const labels=t.labels.map(l=>{if(!/^[ONS]?P$/.test(l.text||'')||l.boxes.length!==l.text.length)return l;const p=l.boxes[l.boxes.length-1];
    const up=q=>q&&q.h>.4*cap&&q.h<.85*cap&&q.w<.7*cap&&q.x-p.x-p.w>-.15*cap&&q.x-p.x-p.w<.35*cap&&q.y<p.y+.1*cap&&q.y+q.h<p.y+.75*p.h&&q.y+q.h>p.y+.2*p.h;
    const d=[...t.blobs.map(b=>b.box),...t.labels.filter(o=>o!==l&&o.boxes.length===1&&/^[a-zSZI1-9]$/.test(o.text)).map(o=>o.boxes[0])].find(up);if(!d)return l;
    const k=new Uint8Array(d.w*d.h);for(let y=0;y<d.h;y++)for(let x=0;x<d.w;x++)k[y*d.w+x]=t.weak[(d.y+y)*t.W+d.x+x];
    if(!/^[1-6]$/.test(readDigit(k,d.w,d.h)[0]||''))return l;hit=true;return {...l,text:l.text.slice(0,-1)+'R'}});
  return hit?{...t,labels}:t}
// (a subscript that stands close above the letters of the next line is no line to them: what was traced inside it is left out)
function noDigitLines(t){
  if(!t?.graph||!t.labels||!t.mask0||!t.weak)return t;const low=[...subscripts(t).values()].flatMap(s=>s.boxes);if(!low.length)return t;
  const N=t.graph.nodes,A=t.graph.adj,within=n=>low.some(b=>n.x>b.x-2&&n.x<b.x+b.w+2&&n.y>b.y-2&&n.y<b.y+b.h+2),gone=new Set();
  N.forEach((n,i)=>{if(A[i].size&&within(n)&&[...A[i]].every(j=>within(N[j])))gone.add(i)});
  return gone.size?{...t,graph:{...t.graph,adj:A.map((a,i)=>gone.has(i)?new Set():new Set([...a].filter(j=>!gone.has(j))))}}:t}
// A plain charge raised right behind a letter: the minus of O- (a short level stroke at the top right of an O or S with one
// bond), the plus of N+ (a small cross at its top right; also in N+Me3, whose letters after it join the label). Kept with the
// label (sign: {s, box}), and no bond or stray mark
function plainCharges(t){
  if(!t?.labels||!t.blobs||!t.weak)return t;const cap=t.cap,gone=new Set(),drop=new Set(),mid=b=>b.y+b.h/2,right=b=>b.x+b.w;
  const ink=(b,fx,fy)=>{const x=Math.round(b.x+fx*(b.w-1)),y=Math.round(b.y+fy*(b.h-1));return t.weak[y*t.W+x]===1};
  const cross=b=>b.w>.3*cap&&b.w<.75*cap&&b.h>.75*b.w&&b.h<1.33*b.w&&[.08,.3,.5,.7,.92].every(f=>ink(b,f,.5)&&ink(b,.5,f))&&[[.12,.12],[.88,.12],[.12,.88],[.88,.88]].every(([x,y])=>!ink(b,x,y));
  const labels=t.labels.map(l=>{if(!/^([OS]|N)$/.test(l.text)||l.boxes.length!==1||l.dots)return l;const q=l.boxes[0];if(q.h<.8*cap)return l;
    const at=b=>b.x-right(q)>-.12*cap&&b.x-right(q)<.4*cap&&!t.labels.some(o=>o!==l&&o.boxes.some(p=>p.x<right(b)&&right(p)>b.x&&p.y<b.y+b.h&&p.y+p.h>b.y));
    if(l.text!=='N'){const m=t.blobs.find(({box:b,ux})=>b&&at(b)&&Math.abs(ux)>.97&&b.w>.2*cap&&b.w<.7*cap&&b.w>1.5*b.h&&mid(b)>q.y-.35*cap&&mid(b)<q.y+.35*q.h&&!t.blobs.some(o=>o.box!==b&&Math.abs(o.x-b.x-b.w/2)<.6*cap&&Math.abs(o.y-mid(b))<.5*cap));
      if(!m)return l;gone.add(m);return {...l,sign:{s:-1,box:m.box}}}
    const m=t.blobs.find(({box:b})=>b&&at(b)&&cross(b)&&mid(b)<q.y+.4*q.h);if(!m)return l;gone.add(m);
    const n=t.labels.find(o=>o!==l&&/^(Me|Et)$/.test(o.text)&&Math.abs(o.boxes[0].y+o.boxes[0].h-q.y-q.h)<.15*cap&&o.boxes[0].x-right(m.box)>-.2*cap&&o.boxes[0].x-right(m.box)<.35*cap),e=n&&n.boxes[1],
      three=e&&t.blobs.find(({box:b})=>b&&b.x-right(e)>-.15*cap&&b.x-right(e)<.35*cap&&b.h>.4*cap&&b.h<.85*Math.max(cap,q.h)&&b.y+b.h>e.y+e.h+.05*cap&&b.y<e.y+e.h);
    if(n&&three){drop.add(n);gone.add(three);return {...l,text:'NMe3'.replace('Me',n.text),boxes:[q,...n.boxes,three.box],chars:['N',...n.text,'3'],plus:m.box}}
    return {...l,sign:{s:1,box:m.box}}});
  if(!gone.size)return t;const boxes=[...gone].map(b=>b.box),own=p=>boxes.some(q=>p.x>=q.x-2&&p.x<=right(q)+2&&p.y>=q.y-2&&p.y<=q.y+q.h+2),g=t.graph;let graph=g;
  if(g?.nodes?.some(own)){graph={...g,adj:g.adj.map(a=>new Set(a))};g.nodes.forEach((p,i)=>{if(own(p)&&[...g.adj[i]].every(j=>own(g.nodes[j]))){for(const j of g.adj[i])graph.adj[j].delete(i);graph.adj[i].clear()}})}
  return {...t,labels:labels.filter(l=>!drop.has(l)),blobs:t.blobs.filter(b=>!gone.has(b)),graph}}
// The star written beside a stereocentre: a small mark of five or six arms (a ring drawn about its middle crosses that many of them)
function starMarks(t){
  const cap=t?.cap,out=[];for(const m of t?.blobs||[]){const b=m.box;if(!b||Math.min(b.w,b.h)<5*(t.scale||1)||b.w<.3*cap||b.w>.75*cap||b.h<.3*cap||b.h>.75*cap||b.w>1.35*b.h||b.h>1.35*b.w||m.area>.74*b.w*b.h||m.area<.3*b.w*b.h)continue;
    // (not a dash of a hashed bond: longer than wide, with others beside it)
    if(m.len>1.35*m.thick||t.blobs.some(o=>o!==m&&o.area>.2*m.area&&o.area<4*m.area&&tdist(o,m)<.75*cap))continue;
    const cx=b.x+b.w/2,on=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]?1:0};let ok=0,four=0;
    for(const dy of [0,.04,-.04])for(const q of [.36,.4,.44,.48]){const v=[];for(let k=0;k<72;k++){const a=k*Math.PI/36;v.push(on(cx+q*b.w*Math.cos(a),b.y+(.52+dy)*b.h+q*b.h*Math.sin(a)))}const n=v.filter((x,k)=>x&&!v[(k+71)%72]).length;if(n===5||n===6)ok++;else if(n===4)four++}
    // (a + in small print has four arms at nearly every distance)
    let arms=0;for(const sx of [1,-1])for(const sy of [1,-1]){let n=0;for(let x=.5;x<=1;x+=.1)for(let y=.36;y<=.8;y+=.08)n+=on(cx+sx*x*.48*b.w,b.y+b.h/2+sy*y*.48*b.h);if(n>4)arms++}
    if(ok>four&&arms>2)out.push(m)}
  return out}
// The circle around a charge sign, read as an O: the sign stands at its middle
const signRing=(l,p)=>l.text==='O'&&l.boxes.length===1&&Math.hypot(l.boxes[0].x+l.boxes[0].w/2-p.x,l.boxes[0].y+l.boxes[0].h/2-p.y)<.18*l.boxes[0].h;
const ringedSigns=t=>{const signs=t.labels.some(l=>l.text==='O')&&typeof drawnSigns==='function'?drawnSigns(t)?.found||[]:[];return new Set(t.labels.filter(l=>signs.some(p=>signRing(l,p))))};
// A bare + beside a line of the drawing with no letter near it: the sign of a carbocation, which a structure without charges leaves out
function carbonSign(t){
  const f=(drawnSigns(t)?.found||[]);if(f.length!==1||f[0].s<0||!t.graph)return false;const p=f[0],cap=t.cap,g=t.graph;
  // (nor the + before words on its line, + other)
  if(t.labels.some(l=>{const b=l.boxes[0];return b.x>p.x&&b.x-p.x<2*cap&&b.y<p.y+.3*cap&&b.y+b.h>p.y-.3*cap&&(l.text.length>2||l.text!==l.text.toUpperCase())}))return false;
  // (nor the sign of a number, +0.118)
  if([...(t.blobs||[]).map(b=>b.box).filter(Boolean),...(t.numbers||[])].some(b=>b.x>p.x&&b.x-p.x<1.1*cap&&b.y<p.y&&b.y+b.h>p.y&&b.h>.35*cap&&b.h<1.1*cap&&b.w<.8*cap))return false;
  // (the lines of the + itself, traced as one small piece, are not a line of the drawing)
  const reaches=i=>{const seen=new Set([i]),q=[i];while(q.length){const k=q.pop();if(tdist(g.nodes[k],p)>1.5*cap)return true;for(const j of g.adj[k])if(!seen.has(j)){seen.add(j);q.push(j)}}return false};
  return !t.labels.some(l=>!signRing(l,p)&&l.boxes.some(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))<.6*cap))&&g.nodes.some((n,i)=>g.adj[i].size>1&&tdist(n,p)<1.2*cap&&reaches(i))}
// The atom number 1 in print with serifs is read as I: among three or more atom numbers of its height, lower than the letters, it is one too
function lonelyOne(t){
  if(!t?.labels)return t;
  // (nor is a bent stroke, half of a letter cut by the edge, an I)
  {const bent=l=>l.text==='I'&&l.boxes.length===1&&l.boxes[0].w<.35*l.boxes[0].h&&l.boxes[0].area<.64*l.boxes[0].w*l.boxes[0].h&&(b=>b.x<b.h||b.y<b.h||b.x+b.w>t.W-b.h||b.y+b.h>t.H-b.h)(l.boxes[0])
      // (nor the bracket of a name with its number at the foot of the picture, Archaeol (1))
      &&!(()=>{const all=[...t.labels.flatMap(o=>o.boxes),...(t.blobs||[]).map(o=>o.box).filter(Boolean)].filter(q=>q.h<1.3*t.cap),row=[l.boxes[0]];for(const p of row)for(const q of all)if(!row.includes(q)&&Math.max(q.x-p.x-p.w,p.x-q.x-q.w)<.75*t.cap&&Math.min(p.y+p.h,q.y+q.h)-Math.max(p.y,q.y)>.7*Math.min(p.h,q.h))row.push(q);return row.length>=6})();
    if(t.labels.some(bent))t={...t,cutLetter:t.labels.find(bent).boxes[0],labels:t.labels.filter(l=>!bent(l)),blobs:[...t.blobs,...t.labels.filter(bent).map(l=>({x:l.boxes[0].x+l.boxes[0].w/2,y:l.boxes[0].y+l.boxes[0].h/2,ch:'?',sc:0,box:l.boxes[0]}))]}}
  const cap=t.cap,nums=numberMarks(t);if(nums.length<3)return t;
  const one=l=>/^[Il1]$/.test(l.text)&&l.boxes.length===1&&l.boxes[0].h<.8*cap&&nums.filter(q=>Math.abs(q.h-l.boxes[0].h)<.15*q.h).length>=3;
  return t.labels.some(one)?{...t,labels:t.labels.filter(l=>!one(l))}:t}
// A methyl written right beside a ring O (Me and O of two different atoms) is read as MeO or OMe: with two lines ending at the O,
// which has no room for a third, they are two labels
function methylsApart(t){
  const g=t?.graph;if(!g)return t;const cap=t.cap,out=[];let any=false;
  for(const l of t.labels){const m=/^(?:(Me)(O)|(O)(Me))$/.exec(l.text);if(!m||l.boxes.length!==3){out.push(l);continue}
    const k=m[2]?2:0,b=l.boxes[k],C={x:b.x+b.w/2,y:b.y+b.h/2},gap=(q,p)=>Math.hypot(Math.max(q.x-p.x,0,p.x-q.x-q.w),Math.max(q.y-p.y,0,p.y-q.y-q.h));
    const ends=g.nodes.map((p,i)=>[p,i]).filter(([p,i])=>g.adj[i].size===1&&gap(b,p)<.55*cap&&l.boxes.every((q,j)=>j===k||gap(q,p)>gap(b,p))).map(([p,i])=>{const q=g.nodes[[...g.adj[i]][0]];return {p,q,l:tdist(p,q)}})
      .filter(({p,q,l})=>l>.6*cap&&((p.x-q.x)*(C.x-p.x)+(p.y-q.y)*(C.y-p.y))/l/(tdist(p,C)||1)>.8);
    if(!ends.some((e,i)=>ends.some((o,j)=>j>i&&tangle(e.q,C,o.q)>70))){out.push(l);continue}
    any=true;const cut=(from,to)=>({...l,text:l.text.slice(from,to),boxes:l.boxes.slice(from,to),chars:(l.chars||[]).slice(from,to)});
    if(k)out.push(cut(0,2),cut(2,3));else out.push(cut(0,1),cut(1,3))}
  return any?{...t,labels:out}:t}
// An O whose thin top and foot broke in two (print with serifs): a narrow piece read as t, l or I with the rest of the ring right
// beside it as a stray mark. The two make the O; the I or l upright before it are then the stems of the H of HO.
function halfRings(t){
  if(!t?.labels||!t.blobs)return t;const cap=t.cap,gone=new Set(),drop=new Set(),slim=b=>b.w<.42*cap&&b.h>.8*cap&&b.h<1.2*cap,mid=b=>b.y+b.h/2;let any=false;
  let labels=t.labels.map(l=>{const k=l.text.length-1,b=l.boxes[k];if(l.boxes.length!==k+1||!/^[lI1]{0,2}[tlI(]$/.test(l.text)||!slim(b))return l;
    const m=t.blobs.find(m=>{const q=m.box;return q&&!gone.has(m)&&q.h>.8*cap&&q.h<1.25*cap&&q.w>.4*cap&&q.w<.9*cap&&Math.abs(q.x-b.x-b.w)<.12*cap&&Math.abs(mid(q)-mid(b))<.15*cap&&q.x+q.w-b.x>.8*cap&&q.x+q.w-b.x<1.35*cap});if(!m)return l;
    // (the middle of the ring is white)
    const q=m.box,x0=b.x,x1=q.x+q.w,y0=Math.min(b.y,q.y),y1=Math.max(b.y+b.h,q.y+q.h),box={x:x0,y:y0,w:x1-x0,h:y1-y0,area:(b.area||0)+(q.area||0)};let ink=0,all=0;
    for(let y=Math.round(y0+.35*box.h);y<y0+.65*box.h;y++)for(let x=Math.round(x0+.38*box.w);x<x0+.62*box.w;x++){all++;if(t.weak?.[y*t.W+x])ink++}if(ink>.05*all)return l;
    gone.add(m);any=true;return {...l,text:l.text.slice(0,-1)+'O',boxes:[...l.boxes.slice(0,-1),box]}});
  if(!any)return t;
  labels=labels.map(l=>{if(/^[Il1]{2}O$/.test(l.text)&&slim(l.boxes[0])&&slim(l.boxes[1])){const [p,q,o]=l.boxes,w=q.x+q.w-p.x;if(w>.6*cap&&w<1.15*cap)return {...l,text:'HO',boxes:[{x:p.x,y:Math.min(p.y,q.y),w,h:Math.max(p.h,q.h),area:(p.area||0)+(q.area||0)},o],chars:['H','O']}}
    if(!/^[Il1]O$/.test(l.text)||!slim(l.boxes[0]))return l;const b=l.boxes[0],o=labels.find(o=>o!==l&&/^[Il1]$/.test(o.text)&&slim(o.boxes[0])&&Math.abs(mid(o.boxes[0])-mid(b))<.12*cap&&b.x-o.boxes[0].x>.4*cap&&b.x+b.w-o.boxes[0].x<1.15*cap);if(!o)return l;
    drop.add(o);const q=o.boxes[0];return {...l,text:'HO',boxes:[{x:q.x,y:Math.min(q.y,b.y),w:b.x+b.w-q.x,h:Math.max(q.h,b.h),area:(q.area||0)+(b.area||0)},l.boxes[1]],chars:['H','O']}}).filter(l=>!drop.has(l));
  return {...t,labels,blobs:t.blobs.filter(b=>!gone.has(b))}}
// The sign for "the same as", three or four level lines of one length one above the other, beside a structure and joined to nothing
function sameSigns(t){
  const g=t?.graph;if(!g)return t;const lone=[];g.nodes.forEach((p,i)=>{if(g.adj[i].size!==1)return;const [j]=g.adj[i];if(j<i||g.adj[j].size!==1)return;const q=g.nodes[j],[a,b]=p.x<q.x?[p,q]:[q,p],w=b.x-a.x;if(w>.8*t.cap&&w<4*t.cap&&Math.abs(b.y-a.y)<.04*w+1)lone.push({i,j,a,b,w,y:(a.y+b.y)/2})});
  if(lone.length<3)return t;const gone=new Set();
  for(const l of lone){if(gone.has(l))continue;const row=lone.filter(o=>Math.abs(o.a.x-l.a.x)<.06*l.w+1&&Math.abs(o.b.x-l.b.x)<.06*l.w+1).sort((p,q)=>p.y-q.y);if(row.length<3)continue;
    const d=row.slice(1).map((o,k)=>o.y-row[k].y);if(Math.max(...d)>1.35*Math.min(...d)+1||Math.max(...d)>.6*l.w)continue;
    // (three lines may be a C≡C: then something stands at both of its ends)
    if(row.length===3){const mid=row[1],by=e=>t.labels.some(o=>o.boxes.some(b=>Math.hypot(Math.max(b.x-e.x,0,e.x-b.x-b.w),Math.max(b.y-e.y,0,e.y-b.y-b.h))<1.2*t.cap))||g.nodes.some((n,k)=>g.adj[k].size&&!row.some(o=>o.i===k||o.j===k)&&tdist(n,e)<.8*t.cap);if(by(mid.a)&&by(mid.b))continue}
    row.forEach(o=>gone.add(o))}
  if(!gone.size)return t;const boxes=[...gone].map(o=>({x:Math.floor(o.a.x)-3,y:Math.floor(o.y)-Math.ceil(.1*t.cap)-2,w:Math.ceil(o.w)+6,h:2*Math.ceil(.1*t.cap)+4}));return withoutBoxes(t,boxes)}
// A group written in three pieces or more with low digits between them (OCH, 2, CO, 2, CH, 3) that is known as a whole: one label
function longGroups(t){
  if(!t?.labels||!t.mask0||!t.weak)return t;const cap=t.cap,subs=subscripts(t),used=new Set(),made=[];
  const low=l=>l.boxes.length!==l.text.length?null:l.boxes.map((b,k)=>[{ch:l.text[k],b},...(subs.get(l)?.add||[]).filter(a=>a.k===k).map(a=>({ch:a.ch,b:a.box}))]).flat();
  const starts=t.labels.filter(l=>subs.get(l)?.add.some(a=>a.k===l.text.length-1));if(starts.length<2)return t;
  const next=(e,foot)=>t.labels.find(o=>!used.has(o)&&!subs.gone.has(o)&&o.boxes[0].x-e.x-e.w>-.1*cap&&o.boxes[0].x-e.x-e.w<.4*cap&&Math.abs(o.boxes[0].y+o.boxes[0].h-foot)<.15*cap&&o.boxes[0].h>.8*cap);
  for(const s of starts){if(used.has(s))continue;const row=[s],b0=s.boxes[0],foot=b0.y+b0.h;let mk=low(s);if(!mk)continue;
    for(;;){const last=row[row.length-1];if(!subs.get(last)?.add.some(a=>a.k===last.text.length-1))break;const o=next(mk[mk.length-1].b,foot);if(!o||row.includes(o))break;const m=low(o);if(!m)break;row.push(o);mk=mk.concat(m)}
    if(row.length<3)continue;const raw=mk.map(q=>q.ch).join(''),text=[raw,labelFix(raw),raw.replace(/[cos]/g,x=>x.toUpperCase())].find(x=>EXPANSIONS[REVERSED[x]||x]);if(!text||text.length!==mk.length)continue;
    row.forEach(l=>used.add(l));made.push({...s,text,boxes:mk.map(q=>q.b),chars:mk.map(q=>q.ch)})}
  if(!made.length)return t;const own=new Set(made.flatMap(l=>l.boxes));
  return {...t,labels:t.labels.filter(l=>!used.has(l)&&!(l.boxes.length===1&&own.has(l.boxes[0]))).concat(made),blobs:(t.blobs||[]).filter(b=>!own.has(b.box))}}
// One, two or three atom numbers of a single digit (7 beside its carbon), as tall as the letters or a little lower: a mark alone that
// reads clearly as a digit and as no letter, with a corner of the drawing beside it. Taken out with its ink.
function loneDigits(t){
  if(!t?.blobs||!t.graph||!t.weak)return t;const {cap,W,H}=t,{nodes,adj}=t.graph,gap=(a,b)=>Math.hypot(Math.max(a.x-b.x-b.w,0,b.x-a.x-a.w),Math.max(a.y-b.y-b.h,0,b.y-a.y-a.h)),hit=[];let C=null;
  for(const m of t.blobs){const b=m.box;if(!b||b.h<.6*cap||b.h>1.02*cap||b.w<.4*b.h||b.w>.85*b.h)continue;
    if(t.blobs.some(o=>o!==m&&o.box&&gap(o.box,b)<.4*cap)||t.labels.some(l=>l.boxes.some(q=>gap(q,b)<.45*cap)))continue;
    C??=components(t.weak,W,H);const i=C.stats.findIndex((s,i)=>i&&s&&Math.abs(s.x-b.x)<3&&Math.abs(s.y-b.y)<3&&Math.abs(s.w-b.w)<5&&Math.abs(s.h-b.h)<5);if(i<1)continue;const s=C.stats[i],v=new Uint8Array(s.w*s.h);
    for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)v[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;const [ch,d]=readDigit(v,s.w,s.h),[,l]=readLetter(v,s.w,s.h);if(!/[2-9]/.test(ch)||d<.6||d<l+.12)continue;
    if(!nodes.some((n,k)=>adj[k].size>1&&n.x>b.x-1.1*cap&&n.x<b.x+b.w+1.1*cap&&n.y>b.y-1.1*cap&&n.y<b.y+b.h+1.1*cap))continue;hit.push(b)}
  // (11: two marks alike side by side, each an upright stroke at the right with a flag at its head)
  {const one=b=>{if(!b||b.h<.6*cap||b.h>1.02*cap||b.w<.28*b.h||b.w>.55*b.h)return false;let stem=0,head=0,foot=0;const x1=b.x+b.w,m=Math.round(b.x+.5*b.w);
      for(let y=b.y;y<b.y+b.h;y++){let r=0,l=0;for(let x=m;x<x1;x++)r||=t.weak[y*W+x];for(let x=b.x;x<m-1;x++)l||=t.weak[y*W+x];stem+=r?1:0;if(l)y<b.y+.5*b.h?head++:foot++}return stem>.9*b.h&&head>=.12*b.h&&foot<=.04*b.h};
    const ones=t.blobs.map(m=>m.box).filter(one);
    for(const a of ones)for(const b of ones){const g=b.x-a.x-a.w;if(b===a||g<.05*cap||g>.4*cap||Math.abs(a.y-b.y)>.06*cap||Math.abs(a.h-b.h)>.06*cap)continue;
      const u={x:a.x,y:Math.min(a.y,b.y),w:b.x+b.w-a.x,h:Math.max(a.h,b.h)};if(t.blobs.some(o=>o.box&&o.box!==a&&o.box!==b&&gap(o.box,u)<.3*cap)||t.labels.some(l=>l.boxes.some(q=>gap(q,u)<.2*cap)))continue;
      if(nodes.some((n,k)=>adj[k].size>1&&n.x>u.x-1.3*cap&&n.x<u.x+u.w+1.3*cap&&n.y>u.y-1.3*cap&&n.y<u.y+u.h+1.3*cap&&!(n.x>=u.x-1&&n.x<=u.x+u.w+1&&n.y>=u.y-1&&n.y<=u.y+u.h+1)))hit.push(u)}}
  // (a bold slanted 1 is read as a t: alone, as tall as a capital, beside a corner and with no line that ends at it)
  for(const l of t.labels){if(l.text!=='t'||l.boxes.length!==1)continue;const b=l.boxes[0];if(b.h<.85*cap||b.h>1.15*cap||t.labels.some(o=>o!==l&&o.boxes.some(q=>gap(q,b)<.6*cap)))continue;
    const at=n=>Math.hypot(Math.max(b.x-n.x,0,n.x-b.x-b.w),Math.max(b.y-n.y,0,n.y-b.y-b.h));if(nodes.some((n,k)=>adj[k].size===1&&at(n)<.6*cap)||!nodes.some((n,k)=>adj[k].size>1&&at(n)<1.1*cap))continue;t={...t,labels:t.labels.filter(o=>o!==l)};hit.push(b)}
  // (a 5 or a 6 read as an S: on its own beside a corner, no line that ends at it; with its tick, 6')
  for(const l of t.labels){if(l.text!=='S'||l.boxes.length!==1)continue;const b=l.boxes[0];if(b.h<.6*cap||b.h>1.02*cap||b.w<.4*b.h||b.w>.85*b.h||t.labels.some(o=>o!==l&&o.boxes.some(q=>gap(q,b)<.6*cap)))continue;
    const v=new Uint8Array(b.w*b.h);for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)v[y*b.w+x]=t.weak[(b.y+y)*W+b.x+x];const [ch,d]=readDigit(v,b.w,b.h),[,k]=readLetter(v,b.w,b.h);if(!/[56]/.test(ch)||d<.74||d<k)continue;
    const at=n=>Math.hypot(Math.max(b.x-n.x,0,n.x-b.x-b.w),Math.max(b.y-n.y,0,n.y-b.y-b.h));if(nodes.some((n,q)=>adj[q].size===1&&at(n)<.6*cap)||!nodes.some((n,q)=>adj[q].size>1&&at(n)<1.1*cap))continue;t={...t,labels:t.labels.filter(o=>o!==l)};hit.push(b);
    const tick=t.blobs.map(m=>m.box).find(q=>q&&q.h<.55*b.h&&q.w<.35*b.h&&q.x>b.x+.8*b.w&&q.x<b.x+b.w+.4*b.h&&Math.abs(q.y-b.y)<.2*b.h);if(tick)hit.push(tick)}
  // (a 4 whose thin slanted line is only in the fainter ink: its stem was read as a t; with the tick of 4′ beside its head)
  for(const l of t.labels){if(!/^[tl1I]$/.test(l.text)||l.boxes.length!==1)continue;const b=l.boxes[0];if(b.h<.6*cap||b.h>1.1*cap||b.w>.5*b.h||t.labels.some(o=>o!==l&&o.boxes.some(q=>gap(q,b)<.45*cap)))continue;
    C??=components(t.weak,W,H);const i=C.lab[Math.round(b.y+.5*b.h)*W+Math.round(b.x+.5*b.w)],s=i&&C.stats[i];if(!s||s.w<1.3*b.w||s.h>1.15*b.h||s.w>.85*s.h)continue;const v=new Uint8Array(s.w*s.h);
    for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)v[y*s.w+x]=C.lab[(s.y+y)*W+s.x+x]===i?1:0;const [ch,d]=readDigit(v,s.w,s.h),[,k]=readLetter(v,s.w,s.h);if(ch!=='4'||d<.6||d<k+.12||!nodes.some((n,q)=>adj[q].size>1&&n.x>s.x-1.1*cap&&n.x<s.x+s.w+1.1*cap&&n.y>s.y-1.1*cap&&n.y<s.y+s.h+1.1*cap))continue;
    t={...t,labels:t.labels.filter(o=>o!==l)};hit.push({x:s.x,y:s.y,w:s.w,h:s.h});
    const tick=C.stats.find((q,j)=>j&&q&&q.h<.4*s.h&&q.w<.3*s.h&&q.h>.12*s.h&&q.x>s.x+.8*s.w&&q.x<s.x+s.w+.35*s.h&&Math.abs(q.y-s.y)<.15*s.h);if(tick)hit.push({x:tick.x,y:tick.y,w:tick.w,h:tick.h})}
  // (a count at the foot of a repeat bracket stays)
  if(hit.length&&typeof bracketMarks==='function'){const ends=bracketMarks(t,undefined,6).filter(p=>p.close);for(let i=hit.length;i--;)if(ends.some(p=>bracketCount([hit[i]],p,cap)))hit.splice(i,1)}
  return hit.length&&hit.length<=3?withoutBoxes(t,hit.map(b=>({x:b.x-1,y:b.y-1,w:b.w+2,h:b.h+2}))):t}
// The M of Me in thin small print falls apart into two pieces (a stem with the slanted middle, and a stem): two marks of capital
// height close together, as wide as an M between them, right before an e
function brokenM(t){
  if(!t?.labels||!t.blobs)return t;const cap=t.cap,gone=new Set(),used=new Set(),made=[],low=b=>b.h>.62*cap&&b.h<.9*cap&&b.w>.55*b.h&&b.w<1.3*b.h,tall=b=>b.h>.88*cap&&b.h<1.18*cap&&b.w<.9*cap;
  for(const l of t.labels){if(l.boxes.length!==l.text.length||l.text.length>3||/^M/.test(l.text))continue;const e=l.boxes[l.boxes.length-1];if(!low(e)||!l.boxes.slice(0,-1).every(tall)||l.text.length===1&&!/^[eOCc]$/.test(l.text)||!/[ePcoaOC]$/.test(l.text)||l.text.length>1&&!/^[hbIl1]+.$/.test(l.text))continue;
    const row=l.boxes.slice(0,-1),own=[];let x=row.length?row[0].x:e.x,foot=e.y+e.h;
    for(let k=0;k<2;k++){const ok=b=>b&&!row.includes(b)&&tall(b)&&Math.abs(b.y+b.h-foot)<.12*cap&&x-b.x-b.w>-.08*cap&&x-b.x-b.w<(row.length?.12:.25)*cap&&e.x-b.x<1.35*cap;
      const q=t.blobs.find(b=>!used.has(b)&&ok(b.box))||t.labels.find(o=>o!==l&&!gone.has(o)&&o.boxes.length===1&&/^[bhIlnKNVv]$/.test(o.text)&&ok(o.boxes[0]));if(!q)break;const b=q.box||q.boxes[0];own.push(q);row.unshift(b);x=b.x}
    if(row.length<2||row.length>3)continue;const x0=row[0].x,x1=Math.max(...row.map(b=>b.x+b.w));if(x1-x0<.85*cap||x1-x0>1.25*cap)continue;const y0=Math.min(...row.map(b=>b.y));
    for(const q of own)(q.box?used:gone).add(q);gone.add(l);made.push({...l,text:'Me',boxes:[{x:x0,y:y0,w:x1-x0,h:foot-y0,area:row.reduce((a,b)=>a+(b.area||0),0)},e],chars:['M','e']})}
  return made.length?{...t,labels:t.labels.filter(l=>!gone.has(l)).concat(made),blobs:t.blobs.filter(b=>!used.has(b))}:t}
// Trt, its r and t grown together at the bar of the t: beside a T one mark with two stems, the second one taller
function trtLabels(t){
  if(!t?.weak||!t.graph||!t.labels.some(l=>l.text==='T'&&l.boxes.length===1))return t;const {W,cap}=t,C=components(t.weak,W,t.H),add=new Map();
  for(const l of t.labels){if(l.text!=='T'||l.boxes.length!==1)continue;const b=l.boxes[0],foot=b.y+b.h;
    for(let k=1;k<=C.n;k++){const s=C.stats[k];if(s.x<b.x+.6*b.w||s.x>b.x+b.w+.25*cap||Math.abs(s.y+s.h-foot)>.12*cap||s.h<.7*b.h||s.h>b.h||s.w<.55*cap||s.w>1.05*cap)continue;
      const row=y=>{const q=[];let on=false;for(let x=s.x;x<s.x+s.w;x++){const v=C.lab[y*W+x]===k;if(v&&!on)q.push([x,x]);else if(v)q[q.length-1][1]=x;on=v}return q},low=[],top=row(s.y+1);
      for(let y=Math.round(s.y+.5*s.h);y<s.y+.88*s.h;y++)low.push(row(y));
      if(low.filter(q=>q.length===2&&q.every(([p,e])=>e-p<.3*cap)&&q[0][0]<s.x+.2*s.w&&q[1][0]>s.x+.45*s.w).length<.85*low.length||top.length!==1||top[0][0]<s.x+.4*s.w)continue;
      const x=Math.round((low[0][0][1]+low[0][1][0])/2);add.set(l,[{x:s.x,y:s.y,w:x-s.x,h:s.h},{x,y:s.y,w:s.x+s.w-x,h:s.h}]);break}}
  if(!add.size)return t;const u=withoutBoxes(t,[...add.values()].map(([p,q])=>({x:p.x-1,y:p.y-1,w:p.w+q.w+2,h:p.h+2})));return {...u,labels:u.labels.map(l=>add.has(l)?{...l,text:'Trt',chars:['T','r','t'],boxes:[l.boxes[0],...add.get(l)]}:l)}}
// The H of OH and NH in blurred print with serifs, its serifs grown together above and below the bar, looks like a B; there is no OB
function serifH(t){
  if(!t?.serif||!t.labels)return t;return {...t,labels:t.labels.map(l=>/^([ON]B|B[ON])$/.test(l.text||'')&&l.boxes.length===2?{...l,text:l.text.replace('B','H'),chars:[...l.text.replace('B','H')]}:l)}}
function readLabelsOf(t){return slantedText(numberedH(plainCharges(longGroups(smallPairs(noDigitLines(hashedT(electronDots(alleneDots(anyMetal(romanMetal(buLabels(partLabels(sugarLabels(hyphenLabels(strokeLabels(lineEnd(circledSigns(metalNumbers(dashedRules(legendRows(captionLabels(dippLabels(joinedLetters(joinedH(joinedRings(straightD(leftMethyl(raisedR(hydroxyPairs(sameSigns(halfRings(methylsApart(lonelyOne(loneDigits(paraLabels(brokenM(siliconI(stackedMe(saltK(serifH(trtLabels(t))))))))))))))))))))))))))))))))))))))))))}
// The first two letters of tBu run together in small print and are read as nothing: a mark as tall as a capital right before a
// lone u, more like an italic or upright t with a B than i, n or s with one
let buLooks=null;
function buLabels(t){
  if(!t?.labels||!t.blobs)return t;const cap=t.cap,gone=new Set();
  // (the small raised t before BuO, read as l or not at all)
  t={...t,labels:t.labels.map(l=>{const m=/^([lI1]?)Bu(?![a-z])/.exec(l.text||'');if(!m||l.boxes.length!==l.text.length)return l;const b=l.boxes[m[1].length],foot=b.y+b.h,up=q=>q&&q.h>.5*b.h&&q.h<1.05*b.h&&q.w>.12*b.h&&q.w<.55*q.h&&q.y<b.y+.1*b.h&&q.y+q.h<foot-.12*b.h&&b.x-q.x-q.w>-.2*b.h&&b.x-q.x-q.w<.3*b.h;
    if(m[1])return up(l.boxes[0])?{...l,text:'t'+l.text.slice(1)}:l;const q=t.blobs.find(o=>up(o.box)&&!gone.has(o));if(!q)return l;gone.add(q);return {...l,text:'t'+l.text,boxes:[q.box,...l.boxes],chars:l.chars?['t',...l.chars]:l.chars}})};
  if(gone.size){t={...t,blobs:t.blobs.filter(b=>!gone.has(b))};gone.clear()}
  // (O and the CH2 it is bound to, written without a line between them, OH2C: two labels and the bond that joins them)
  if(t.graph)for(const l of t.labels){if(l.text!=='OH'||l.boxes.length!==2)continue;const [o,h]=l.boxes,foot=h.y+h.h;
    const two=t.blobs.find(b=>b.box&&b.box.x-h.x-h.w>-.1*cap&&b.box.x-h.x-h.w<.3*cap&&b.box.h>.5*cap&&b.box.h<.85*cap&&b.box.y+b.box.h>foot+.08*cap&&b.box.y+b.box.h<foot+.5*cap);
    const c=two&&t.labels.find(q=>q.text==='C'&&q.boxes.length===1&&q.boxes[0].x-two.box.x-two.box.w>-.1*cap&&q.boxes[0].x-two.box.x-two.box.w<.3*cap&&Math.abs(q.boxes[0].y+q.boxes[0].h-foot)<.15*cap);
    if(!c||h.x-o.x-o.w<2)continue;const y=o.y+o.h/2,n=t.graph.nodes.length;
    t={...t,labels:t.labels.filter(q=>q!==c&&q!==l).concat([{...l,text:'O',boxes:[o],chars:(l.chars||[]).slice(0,1)},{...c,text:'H2C',boxes:[h,two.box,c.boxes[0]],chars:[...(l.chars||[]).slice(1),...(c.chars||[])]}]),blobs:t.blobs.filter(b=>b!==two),
      graph:{...t.graph,nodes:[...t.graph.nodes,{x:o.x+o.w,y},{x:h.x,y}],adj:[...t.graph.adj,new Set([n+1]),new Set([n])]}}}
  // (Bpin whose p, which goes below the line, is read as nothing or traced as lines: B, a mark of that size, and "in")
  if(t.weak&&t.graph&&t.labels.some(l=>l.text==='B')&&t.labels.some(l=>/^[Ili1|]n$/.test(l.text))){const C=components(t.weak,t.W,t.H).stats;
    for(const l of t.labels){if(l.text!=='B'||l.boxes.length!==1)continue;const q=l.boxes[0],foot=q.y+q.h,p=C.find(o=>o&&o.x-q.x-q.w>-.1*cap&&o.x-q.x-q.w<.3*cap&&o.h>.85*cap&&o.h<1.2*cap&&o.w>.4*cap&&o.w<.9*cap&&o.y>q.y+.1*cap&&o.y+o.h>foot+.15*cap&&o.y+o.h<foot+.45*cap);
      const n=p&&t.labels.find(o=>/^[Ili1|]n$/.test(o.text)&&o.boxes.length===2&&o.boxes[0].x-p.x-p.w>-.1*cap&&o.boxes[0].x-p.x-p.w<.3*cap&&Math.abs(o.boxes[1].y+o.boxes[1].h-foot)<.2*cap);if(!n)continue;
      const i=n.boxes[0],top=Math.min(i.y,q.y),inside=b=>b.x>q.x+q.w&&b.x<n.boxes[1].x&&b.y>q.y-.2*cap&&b.y<p.y+p.h+.1*cap,N=t.graph.nodes;
      t={...t,labels:t.labels.filter(o=>o!==n).map(o=>o===l?{...l,text:'Bpin',boxes:[q,{x:p.x,y:p.y,w:p.w,h:p.h,area:p.area},{...i,y:top,h:i.y+i.h-top},n.boxes[1]]}:o),blobs:t.blobs.filter(b=>!inside(b)),
        graph:{...t.graph,adj:t.graph.adj.map((a,k)=>inside(N[k])?new Set():new Set([...a].filter(o=>!inside(N[o]))))}}}}
  const labels=t.labels.map(l=>{if(l.text!=='u'||l.boxes.length!==1)return l;const u=l.boxes[0],m=t.blobs.find(b=>{const q=b.box;return q&&q.h>.9*cap&&q.h<1.3*cap&&q.w>.9*cap&&q.w<1.6*cap&&u.x-q.x-q.w>-.1*cap&&u.x-q.x-q.w<.25*cap&&Math.abs(q.y+q.h-u.y-u.h)<.2*cap});
    if(!m)return l;
    if(!buLooks){buLooks=[];const c=document.createElement('canvas');c.width=c.height=200;const x=c.getContext('2d',{willReadFrequently:true});
      for(const f of ['italic ',''])for(const ch of 'tins'){x.fillStyle='#000';x.fillRect(0,0,200,200);x.fillStyle='#fff';x.textBaseline='top';x.font=f+'80px Arial, "Liberation Sans", Helvetica, sans-serif';x.fillText(ch,30,20);
        const w=x.measureText(ch).width;x.font='80px Arial, "Liberation Sans", Helvetica, sans-serif';x.fillText('B',30+w-3,20);
        const d=x.getImageData(0,0,200,200).data,k=new Uint8Array(40000);for(let i=0;i<k.length;i++)k[i]=d[i*4]>128?1:0;const v=letterVector(k,200,200);if(v)buLooks.push({ch,...v})}}
    const q=m.box,k=new Uint8Array(q.w*q.h);for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++)k[y*q.w+x]=t.weak[(q.y+y)*t.W+q.x+x];
    const v=letterVector(k,q.w,q.h),sc={};if(!v)return l;
    for(const d of buLooks){let a=0,b=0;for(let i=0;i<v.v.length;i++){a+=Math.min(v.v[i],d.v[i]);b+=Math.max(v.v[i],d.v[i])}sc[d.ch]=Math.max(sc[d.ch]||0,a/(b+1e-6))}
    const [one,two]=Object.entries(sc).sort((a,b)=>b[1]-a[1]);if(one[0]!=='t'||one[1]<.6||one[1]-two[1]<.03)return l;
    gone.add(m);const w=Math.round(.35*q.w);return {...l,text:'tBu',boxes:[{...q,w},{...q,x:q.x+w,w:q.w-w},u]}});
  return gone.size?{...t,labels,blobs:t.blobs.filter(b=>!gone.has(b))}:t}
// Lone pairs and unpaired electrons drawn as dots around the letters of an atom (two or more round marks of one size right
// beside them), with the minus beside the last dot: they are kept with the label (dots: boxes; dotSign) and are no bonds,
// dashes or stray marks. A single dot is read with the structure (the dot of a radical).
function electronDots(t){
  if(!t?.labels||!t.blobs)return t;const boxGap=(l,p)=>Math.min(...l.boxes.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))));
  const cap=t.cap,gone=new Set(),labels=t.labels.map(l=>{
    if(!/^([CNOSPBEFI]|Si|Ge|Sn|Pb|As|Sb|Bi|Se|Te|Cl|Br|NH|HN|OH|HO|PH|HP|SH|HS)$/.test(l.text||''))return l;
    const round=t.blobs.filter(b=>{const q=b.box;if(!q||gone.has(b)||b.len>1.4*b.thick||b.area<.65*b.len*b.thick||q.w>.42*cap||q.h>.42*cap||Math.max(q.w,q.h)<.09*cap)return false;
      const c={x:q.x+q.w/2,y:q.y+q.h/2};return !l.boxes.some(o=>c.x>o.x&&c.x<o.x+o.w&&c.y>o.y&&c.y<o.y+o.h)&&boxGap(l,c)<.9*cap&&!t.labels.some(o=>o!==l&&boxGap(o,c)<boxGap(l,c))});
    if(round.length<2||round.length>8)return l;const a=round.map(b=>b.area).sort((x,y)=>x-y);if(a[0]<.5*a[a.length-1])return l;
    // (the dashes of a hashed bond: three or more marks in one row)
    const at=round.map(b=>[b.box.x+b.box.w/2,b.box.y+b.box.h/2]);
    if(at.some((p,i)=>at.some((q,j)=>j!==i&&at.some((r,k)=>k!==i&&k!==j&&Math.hypot(p[0]-q[0],p[1]-q[1])+Math.hypot(q[0]-r[0],q[1]-r[1])<1.02*Math.hypot(p[0]-r[0],p[1]-r[1])&&Math.hypot(p[0]-r[0],p[1]-r[1])<1.1*cap))))return l;
    // each dot stands alone or has one partner; at least one pair
    const near=at.map((p,i)=>at.filter((q,j)=>j!==i&&Math.hypot(p[0]-q[0],p[1]-q[1])<.75*cap).length);if(near.some(n=>n>1)||!near.includes(1))return l;
    // (two marks one behind the other on the way from the letter: dashes of a hashed bond. A lone pair stands across that way)
    {const mid={x:(Math.min(...l.boxes.map(b=>b.x))+Math.max(...l.boxes.map(b=>b.x+b.w)))/2,y:(Math.min(...l.boxes.map(b=>b.y))+Math.max(...l.boxes.map(b=>b.y+b.h)))/2};
      if(l.boxes.length===1&&at.some((p,i)=>at.some((q,j)=>{if(j<=i)return false;const d=Math.hypot(p[0]-q[0],p[1]-q[1])||1,r=[mid.x-(p[0]+q[0])/2,mid.y-(p[1]+q[1])/2],n=Math.hypot(...r)||1;return d<.75*cap&&Math.abs((p[0]-q[0])*r[0]+(p[1]-q[1])*r[1])/d/n>.85})))return l}
    const sign=t.blobs.find(b=>{const q=b.box;if(!q||round.includes(b)||Math.abs(b.ux)<.97||q.w<.2*cap||q.w>1.1*cap||q.w<1.8*q.h)return false;
      return at.some(([x,y])=>Math.abs(q.y+q.h/2-y)<.15*cap&&q.x-x>0&&q.x-x<.6*cap)});
    round.forEach(b=>gone.add(b));if(sign)gone.add(sign);
    // (E, any element of a group: carried through as Rf, which no drawing here uses, as M is as Lr)
    return {...l,...(l.text==='E'?{text:'Rf',boxes:[l.boxes[0],l.boxes[0]]}:{}),dots:round.map(b=>b.box),...(sign?{dotSign:sign.box}:{})}});
  if(!gone.size)return t;
  // (short lines of the graph that are only these marks go too)
  const boxes=[...gone].map(b=>b.box),own=p=>boxes.some(q=>p.x>=q.x-2&&p.x<=q.x+q.w+2&&p.y>=q.y-2&&p.y<=q.y+q.h+2),g=t.graph;let graph=g;
  if(g?.nodes?.some(own)){graph={...g,adj:g.adj.map(a=>new Set(a))};g.nodes.forEach((p,i)=>{if(own(p)&&[...g.adj[i]].every(j=>own(g.nodes[j]))){for(const j of g.adj[i])graph.adj[j].delete(i);graph.adj[i].clear()}})}
  return {...t,labels,blobs:t.blobs.filter(b=>!gone.has(b)),graph}}
// One label read in two parts because the low 2 between them was missed or read as a letter (CO|2|Me, NSOZ|Ph, PhO|2|SN): the
// parts are joined when together they make a group of the abbreviation list, on nitrogen or not.
function partLabels(t){
  if(!t?.labels||!t.blobs||typeof EXPANSIONS==='undefined')return t;const cap=t.cap;let labels=t.labels.slice(),blobs=t.blobs.slice(),hit=false;
  const mid=b=>b.y+b.h/2,right=b=>b.x+b.w,known=x=>/2/.test(x)&&x.length>4&&(REVERSED[x]||EXPANSIONS[x]||/^NSO2(Ph|Me)$|^(Ph|Me)O2SN$/.test(x));
  // (a v that no letter was read for, at the end of OLev or OPiv: a small mark on the line, two arms that meet at its foot)
  labels=labels.map(l=>{if(l.boxes.length!==l.text.length||l.text.length<2||!(REVERSED[l.text+'v']||EXPANSIONS[l.text+'v']))return l;const p=l.boxes[l.boxes.length-1],full=l.boxes[0],foot=full.y+full.h;
    const m=blobs.find(({box:q})=>q&&q.x-right(p)>-.15*cap&&q.x-right(p)<.3*cap&&Math.abs(q.y+q.h-foot)<.12*cap&&q.h>.55*full.h&&q.h<.9*full.h&&q.w>.6*q.h&&q.w<1.2*q.h);if(!m||!t.weak)return l;
    const q=m.box,row=f=>{const y=Math.round(q.y+f*(q.h-1));let a=0,x0=-1,x1=0,runs=0,on=false;for(let x=q.x;x<right(q);x++){const k=t.weak[y*t.W+x]===1;if(k){if(x0<0)x0=x;x1=x;a++;if(!on)runs++}on=k}return {runs,c:(x0+x1)/2-q.x-q.w/2,w:x1-x0+1}},up=row(.12),low=row(.95);
    if(up.runs!==2||up.w<.75*q.w||low.runs!==1||low.w>.5*q.w||Math.abs(low.c)>.15*q.w)return l;hit=true;blobs=blobs.filter(b=>b!==m);return {...l,text:l.text+'v',boxes:[...l.boxes,q],chars:l.chars?[...l.chars,'v']:l.chars}});
  for(let again=true;again;){again=false;
    for(const a of labels){for(const b of labels){if(a===b||a.sugar||b.sugar)continue;
      let A=a.boxes.slice(),B=b.boxes.slice(),x=a.text,y=b.text,low=null;if(x.length!==A.length||y.length!==B.length)continue;
      const isLow=(q,r)=>q.h<.85*r.h&&q.y+q.h>r.y+r.h+.08*cap&&q.y>r.y+.25*r.h;
      if(/[Zz2]$/.test(x)&&A.length>1&&isLow(A[A.length-1],A[A.length-2])){low=A.pop();x=x.slice(0,-1)}
      else if(/^[Zz2]/.test(y)&&B.length>1&&isLow(B[0],B[1])){low=B.shift();y=y.slice(1)}
      const p=A[A.length-1],q=B[0];if(q.x<=p.x||Math.abs(mid(p)-mid(q))>.25*cap)continue;let mark=null;
      if(!low){mark=blobs.find(m=>m.box.x>right(p)-.15*cap&&right(m.box)<q.x+.15*cap&&m.box.h>.4*cap&&isLow(m.box,p));low=mark?.box}
      if(!low||low.x-right(p)>.35*cap||q.x-right(low)>.35*cap||q.x-right(low)<-.2*cap)continue;
      const text=[x+'2'+y,labelCase(x)+'2'+y].find(known);if(!text)continue;
      labels=labels.filter(l=>l!==b).map(l=>l===a?{...a,text,boxes:[...A,low,...B]}:l);if(mark)blobs=blobs.filter(m=>m!==mark);again=hit=true;break}
      if(again)break}}
  // two O side by side that belong to two bonds (a C=O beside a ring O) are two labels: they do not stand on one line
  labels=labels.flatMap(l=>{if(l.text!=='OO'||l.boxes.length!==2)return [l];const [p,q]=l.boxes;if(Math.abs(mid(p)-mid(q))<.12*cap&&q.x-right(p)<.3*cap)return [l];hit=true;return [{...l,text:'O',boxes:[p]},{...l,text:'O',boxes:[q]}]});
  // CO2R: the R after CO and a low 2 read as a P (nothing follows a P written there)
  for(const a of labels){if(!/^C[Oo]$/.test(a.text)||a.boxes.length!==2)continue;const p=a.boxes[1],low=q=>q.h<.85*p.h&&q.h>.4*p.h&&q.y+q.h>p.y+p.h+.05*cap&&q.y>p.y+.2*p.h&&q.y<p.y+.95*p.h&&q.x>right(p)-.15*cap&&q.x-right(p)<.4*cap;
    const b=labels.find(l=>/^[2Z][PR]$/.test(l.text)&&l.boxes.length===2&&low(l.boxes[0])),z=b?null:labels.find(l=>/^[2Z]$/.test(l.text)&&low(l.boxes[0])),m=b||z?null:blobs.find(m=>low(m.box)&&m.box.w>.3*m.box.h),two=b?b.boxes[0]:z?z.boxes[0]:m?.box;if(!two)continue;
    const r=b||labels.find(l=>/^[PR]$/.test(l.text)&&l.boxes.length===1&&l.boxes[0].x>right(two)-.2*cap&&l.boxes[0].x-right(two)<.4*cap&&Math.abs(mid(l.boxes[0])-mid(p))<.2*cap);if(!r)continue;
    labels=labels.filter(l=>l!==r&&l!==z).map(l=>l===a?{...a,text:'CO2R',boxes:[...a.boxes,two,r.boxes[r.boxes.length-1]]}:l);if(m)blobs=blobs.filter(x=>x!==m);hit=true}
  // CH2CH3 whose low digits were not read: CH, a low mark, CH, a low mark (or its pieces), on one line
  for(const a of labels){if(a.text!=='CH'||a.boxes.length!==2)continue;const p=a.boxes[1],b=labels.find(b=>b!==a&&b.text==='CH'&&b.boxes.length===2&&Math.abs(mid(b.boxes[0])-mid(p))<.2*cap&&b.boxes[0].x>right(p)&&b.boxes[0].x-right(p)<1.1*cap);if(!b)continue;
    const q=b.boxes[0],r=b.boxes[1],low=(m,l,x1)=>m.y+m.h>l.y+l.h&&m.y>l.y+.25*l.h&&m.h<.95*l.h&&m.x>right(l)-.15*cap&&right(m)<x1,two=blobs.find(m=>low(m.box,p,q.x+.15*cap)&&m.box.h>.4*cap);if(!two)continue;
    const end=blobs.filter(m=>m!==two&&m.box.x>right(r)-.15*cap&&right(m.box)<right(r)+.9*cap&&m.box.y>r.y+.25*r.h&&m.box.y+m.box.h<r.y+r.h+.6*cap),lab=labels.filter(l=>/^[I3sS]$/.test(l.text)&&l.boxes.length===1&&low(l.boxes[0],r,right(r)+.9*cap));
    if(!end.length&&!lab.length)continue;const bs=[...end.map(m=>m.box),...lab.map(l=>l.boxes[0])],x0=Math.min(...bs.map(b=>b.x)),y0=Math.min(...bs.map(b=>b.y)),three={x:x0,y:y0,w:Math.max(...bs.map(right))-x0,h:Math.max(...bs.map(b=>b.y+b.h))-y0};
    if(three.y+three.h<r.y+r.h+.05*cap)continue;
    // (an O right behind it on the same line: CH3CH2O)
    const ox=labels.find(l=>/^[O0o]$/.test(l.text)&&l.boxes.length===1&&l.boxes[0].h>.8*r.h&&Math.abs(mid(l.boxes[0])-mid(r))<.2*cap&&l.boxes[0].x>right(three)-.15*cap&&l.boxes[0].x-right(three)<.35*cap);
    if(ox){labels=labels.filter(l=>l!==b&&l!==a&&!lab.includes(l)).map(l=>l===ox?{...ox,text:'CH3CH2O',boxes:[...a.boxes,two.box,...b.boxes,three,...ox.boxes]}:l);blobs=blobs.filter(m=>m!==two&&!end.includes(m));hit=true;break}
    labels=labels.filter(l=>l!==b&&!lab.includes(l)).map(l=>l===a?{...a,text:'CH2CH3',boxes:[...a.boxes,two.box,...b.boxes,three]}:l);blobs=blobs.filter(m=>m!==two&&!end.includes(m));hit=true;break}
  // R1 and R2 with the number raised read as a P (Pl, PZ, or P with a mark beside its top): a phosphorus has more than one bond
  // and carries no raised digit
  labels=labels.map(l=>{const m=/^P([lI1Z2s3]?)$/.exec(l.text),p=l.boxes[0];if(!m||l.boxes.length!==1+m[1].length)return l;
    const up=q=>q.h<.85*p.h&&q.h>.45*p.h&&q.y<p.y-.08*p.h&&q.y+q.h<p.y+.8*p.h&&q.x>right(p)-.1*cap&&q.x-right(p)<.35*cap;
    const num=m[1]?up(l.boxes[1])&&l.boxes[1]:blobs.find(b=>up(b.box)&&b.box.w<.85*b.box.h&&b.len<2.5*b.thick)?.box;if(!num)return l;
    const ends=(t.graph?.nodes||[]).filter((n,i)=>t.graph.adj[i].size&&!(n.x>num.x-3&&n.x<right(num)+3&&n.y>num.y-3&&n.y<num.y+num.h+3)&&Math.hypot(Math.max(p.x-n.x,0,n.x-right(l.boxes[l.boxes.length-1])),Math.max(p.y-n.y,0,n.y-p.y-p.h))<.6*cap).length;
    if(ends>1)return l;hit=true;return {...l,text:'R'+(m[1]?{l:'1',I:'1',Z:'2',s:'3'}[m[1]]||m[1]:'')}});
  // G (a glycosyl or galloyl group, a letter the reader does not know) read as C, alone or after an O; R read as P; and R read as H
  // before a raised digit (OR2 read as OH with a 2 beside its top)
  const sureG=labels.some(l=>{if(l.text!=='C'&&l.text!=='OC'||l.boxes.length!==l.text.length)return false;const [g,c]=scoreCG(t,l.boxes[l.boxes.length-1]);return g>=.7&&g-c>=.08});
  labels=labels.map(l=>{const n=l.boxes.length-1,b=l.boxes[n],set=text=>{hit=true;return {...l,text}};if(l.text.length!==n+1)return l;
    // (the C of CH or HC whose ring the faint ink closes)
    if(/^(C|CH|HC)$/.test(l.text)){const q=l.boxes[l.text.indexOf('C')],e=Math.round(.08*cap),x0=Math.max(0,Math.round(q.x)-e),y0=Math.max(0,Math.round(q.y)-e),w=Math.min(t.W-x0,Math.round(q.w)+2*e),h=Math.min(t.H-y0,Math.round(q.h)+2*e),m=new Uint8Array(w*h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)m[y*w+x]=t.weak[(y0+y)*t.W+x0+x];if(closedRing(m,w,h)&&scoreOf(t,q,'CO').O>=.55)return set(l.text.replace('C','O'))}
    // (an O whose ring broke at one place in the dark ink, read as C)
    if(l.text==='C'){const s=scoreOf(t,b,'CO'),W=b.w+2,H=b.h+2,at=(x,y)=>x>0&&y>0&&x<=b.w&&y<=b.h&&t.weak[(b.y+y-1)*t.W+b.x+x-1],seen=new Uint8Array(W*H),st=[0];seen[0]=1;let out=1,ink=0;
      while(st.length){const k=st.pop(),x=k%W,y=(k-x)/W;for(const [X,Y] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]])if(X>=0&&Y>=0&&X<W&&Y<H&&!seen[Y*W+X]&&!at(X,Y)){seen[Y*W+X]=1;out++;st.push(Y*W+X)}}
      for(let y=1;y<=b.h;y++)for(let x=1;x<=b.w;x++)if(at(x,y))ink++;
      // (the faint ink still closes the ring)
      if(s.O>=.65&&s.O>s.C&&W*H-out-ink>.2*b.w*b.h)return set('O')}
    if(/^(O?C|OO)$/.test(l.text)){const [g,c]=scoreCG(t,b);return g>=.7&&g-c>=(sureG?.02:.08)?set(l.text.slice(0,-1)+'G'):l}
    if(/^(O|N)?PC$/.test(l.text)){const [g,c]=scoreCG(t,b);return g>=.6&&g-c>=.02?set(l.text.slice(0,-1)+'G'):l}
    if(l.text==='P'){const s=scoreOf(t,b,'RP');return s.R>=.6&&s.R-s.P>=.08?set('R'):l}
    if(/^(O|N|NH|S)?H$/.test(l.text)){const near=blobs.some(m=>{const q=m.box;return q.h<.85*b.h&&q.h>.4*b.h&&q.y<b.y-.08*b.h&&q.y+q.h<b.y+.7*b.h&&q.x>right(b)-.1*cap&&q.x-right(b)<.35*cap});
      if(near){const s=scoreOf(t,b,'RH');if(s.R>s.H-.03)return set(l.text.slice(0,-1)+'R')}}
    return l});
  return hit?{...t,labels,blobs}:t}
// Letters the reader confuses in labels (o for O, Z for 2 or z, a hyphen in t-Bu): the first reading that makes a known
// formula (NO2 read as No2, BnO as Bno, H2N as HZN, OBz as OBZ). A label that already reads as a formula is kept.
function labelFix(text){
  if(!text||SUGAR.test(text))return text;
  // (Pb in small print is Ph; a lead with its bonds about it is told by the look of its symbol, elementSymbols)
  if(text==='Pb')return 'Ph';
  if(/^[Ss][lI1i]R3?$/.test(text))return 'SiR3';
  // (lowered figures in small print read as letters: SiMe3, GeMe3, CBr3, C6F5)
  text=text.replace(/S[Il1i]Me[Ss]$/,'SiMe3').replace(/^[CG]eMe[Ss]$/,'GeMe3').replace(/^CBr[Ss]$/,'CBr3').replace(/^(O?)C[eo56]F[Ss5]$/,'$1C6F5');
  // an ester written COOEt with its second O read as C
  text=text.replace(/^COC(?=(Et|Me|Bn|tBu|iPr|Ph)$)/,'COO');
  // tBu read as IBu (an iodine is never written before a butyl group in a label)
  text=text.replace(/(^|[^A-Za-z])I(Bu|Pr)(?![a-z])/g,(m,p,g)=>p+(g==='Bu'?'t':'i')+g);
  text=oneElement(text);
  // OCH3 with a lower-case c, TIPS with a lower-case l
  text=text.replace(/^[oO][cC]H[3s]$/,'OCH3').replace(/^co2(?=Me|Et|H|Bn|$)/,'CO2').replace(/^F3CH2C[oO]$/,'F3CH2CO').replace(/T[lI1]PS/,'TIPS').replace(/^Me[sS3]?(S[niIl]|sn)$/,(m,x)=>'Me3'+(/n/.test(x)?'Sn':'Si'));
  // (CH3CH2O with the pieces of the two groups read in the wrong order)
  text=text.replace(/^CH2CH3O$/,'CH3CH2O');
  // (ONa in small print read as ONe: neon is never drawn)
  text=text.replace(/^(O|S|CO2)Ne$/,'$1Na').replace(/^Ne(O|S|O2C)$/,'Na$1');
  // (CH3O and OCH3 with the 3 read as S)
  text=text.replace(/^CH[Ss](?=[ON]$)/,'CH3').replace(/^([ON])CH[Ss]$/,'$1CH3');
  // (OPP, a diphosphate, read with F for P)
  text=text.replace(/^O(FF|PF|FP)$/,'OPP');
  // (an i in italics read as a lower-case l)
  text=text.replace(/^lPr(?=$|[OSN2])/,'iPr');
  // t-Bu whose hyphen or u was read as another letter
  text=text.replace(/^t?B[tuI1l]t$|^BtI$|^t.?BtI$/,'tBu');
  // group names in any case (OTBs, CbZ, BOC, TS, IBu), longest first
  const keys=Object.keys(TRACE_GROUPS).filter(k=>k.length>1).sort((x,y)=>y.length-x.length);
  const cased=t=>{let out='';for(let i=0;i<t.length;){const k=keys.find(k=>t.slice(i,i+k.length).toLowerCase()===k.toLowerCase());if(k){out+=k;i+=k.length}else out+=t[i++]}return out};
  // a label that reads as elements is kept, unless it needs boron or another rare element and reads as a group name in another case (BOC is Boc)
  const plain=labelFormula(text);
  if(plain){const c=cased(text);return plain.some(e=>!'C H N O S P F Cl Br I Si'.split(' ').includes(e))&&c!==text&&labelFormula(c)?c:text}
  // (F5S read as Fss: the 5 and the S read small)
  // (OHC read as OHc: a lone c after an H is a capital)
  const tries=[t=>t.replace(/^([tnis])-/,'$1'),t=>t.replace(/o/g,'O'),t=>t.replace(/BZ/g,'Bz'),t=>t.replace(/Z/g,'2'),t=>t.replace(/^F[5s]s$/,'F5S'),cased,t=>t.replace(/^([oO]H)c$/,'$1C')];
  for(let m=1;m<1<<tries.length;m++){let t=text;tries.forEach((f,k)=>{if(m>>k&1)t=f(t)});if(t!==text&&labelFormula(t))return t}
  // letters that look alike in small print (TtO for TfO, Pb for Ph, IBu for tBu, BFIn for Bpin): one or two of them
  // replaced, when the result reads with a group name
  const alike={t:'f',f:'t',b:'h',h:'b',I:'ti',l:'t',F:'p'};
  const groupy=t=>{const c=cased(t);return labelFormula(c)&&keys.some(k=>k.length>1&&c.includes(k))?c:null};
  const at=(t,i)=>[...(alike[t[i]]||'')].map(ch=>t.slice(0,i)+ch+t.slice(i+1));
  for(let i=0;i<text.length;i++)for(const t of at(text,i)){const c=groupy(t);if(c)return c}
  for(let i=0;i<text.length;i++)for(const t of at(text,i))for(let j=i+1;j<text.length;j++)for(const u of at(t,j)){const c=groupy(u);if(c)return c}
  return text}
// A label read with letters that look alike (PC for PG, BOc for Boc, Ho for HO) becomes the label the recognizer wrote,
// alone or with an O before or after it. Only those labels are tried, and only letter by letter within each class.
function vocabFix(text){
  if(!text)return text;
  const words=new Set([...(typeof SEEN_LABELS==='undefined'?[]:SEEN_LABELS.map(l=>l.text)),...(typeof GENERIC==='undefined'?[]:GENERIC.values())]);
  if(!words.size||words.has(text))return text;
  const cls=ch=>'CGc'.includes(ch)?'C':'Oo0Q'.includes(ch)?'O':'Z2z'.includes(ch)?'Z':'lI1'.includes(ch)?'l':'Ss5'.includes(ch)?'S':ch;
  const like=(a,b)=>a.length===b.length&&[...a].every((ch,k)=>cls(ch)===cls(b[k]));
  for(const w of words)for(const v of [w,'O'+w,w+'O',w+'O'.replace('O','')])if(v!==text&&like(text,v))return v;
  return text}
const SUGAR=/^O[\u03b1\u03b2]-/;
// (a group of the abbreviation list that is not made of the pieces below: its atoms are those of its structure)
function labelFormula(text){const r=labelPieces(text);if(r||!text)return r;const x=EXPANSIONS[REVERSED[text]||text];if(!x)return r;
  return [...x.replace(/%\d\d/g,'').matchAll(/\[([A-Z][a-z]?|[a-z])[^\]]*\]|Cl|Br|[BCNOPSFI]|[bcnops]/g)].map(m=>{const e=m[1]||m[0];return e.length>1?e:e.toUpperCase()}).filter(e=>e!=='H').sort()}
const smilesAtoms=x=>[...x.replace(/%\d\d/g,'').matchAll(/\[([A-Z][a-z]?|[a-z])[^\]]*\]|Cl|Br|[BCNOPSFI]|[bcnops]/g)].map(m=>{const e=m[1]||m[0];return e.length>1?e:e.toUpperCase()}).filter(e=>e!=='H').sort();
function labelPieces(text){
  if(GROUP_NAMES.has(text)&&typeof EXPANSIONS!=='undefined'&&EXPANSIONS[text])return smilesAtoms(EXPANSIONS[text]);
  if(SUGAR.test(text)||ligandName(text))return ['R'];
  text=labelCase(text);
  if(text==='M')return ['R'];
  // (the salt of an acid or alcohol: ONa, NaO, SNa, CO2Na)
  {const q=/^(.+)(Na|Li|K)$/.exec(text)||/^(Na|Li|K)([OS].*)$/.exec(text);if(q){const ion=/^(Na|Li|K)$/.test(q[1])?q[1]:q[2],rest=labelFormula(ion===q[1]?q[2]:q[1]);if(rest&&rest.every(x=>x==='C'||x==='O'||x==='S'))return [...rest,ion].sort()}}
  if(/^(SnMe3|Me3Sn)$/.test(text))return ['C','C','C','Sn'];if(/^(SiMe3|Me3Si)$/.test(text))return ['C','C','C','Si'];if(/^(SnBu3|Bu3Sn)$/.test(text))return [...Array(12).fill('C'),'Sn'];
  // OPP (PPO) on its own is a diphosphate, not O with two P atoms (OPPh2 is read letter by letter)
  {const q=pSub(text);if(q?.name==='Ph')return [...Array(6*q.count).fill('C'),'P'].sort()}
  if(/^(OPP|PPO)$/.test(text))return [...'OPOOOPOOO'].sort();
  // the centre of a complex, a label on its own (Co and Os away from a centre are CO and OS in small print, see elementSymbols)
  if(text==='Z')return ['R'];
  if(/^(Rf|Md|No|Ge|Sn|Se|Te|As|Sb)$/.test(text)||TRACE_METAL.test(text))return [text];
  // (a group of the abbreviation list whose name reads otherwise letter by letter: the s of sBu, the Si of SiPr)
  if(/^(s-?Bu|SiPr)$/.test(text)&&typeof EXPANSIONS!=='undefined'&&EXPANSIONS[text])return EXPANSIONS[text].match(/Cl|Br|Si|[BCNOPSFI]/g).sort();
  const out=[],keys=Object.keys(TRACE_GROUPS).sort((a,b)=>b.length-a.length);let i=0;
  while(i<text.length){
    const k=keys.find(k=>text.startsWith(k,i));
    // a generic group (R, R1, R', X, Ar, PG) is one R atom
    const gm=/^(R|X|Y|G|Ar|PG|EWG|Het|Xyl)('{1,2}|\d{0,2})(?![a-z])/.exec(text.slice(i));
    if(gm){out.push('R');i+=gm[0].length;continue}
    // an alkyl group written as its formula (C6H13), kept as written on an R atom
    const am=/^C(\d{1,2})H(\d{1,2})(?![0-9a-z])/.exec(text.slice(i));if(am&&+am[2]===2*+am[1]+1){out.push('R');i+=am[0].length;continue}
    // a label the recognizer kept as written on an R atom (Anth of SO2Anth, C9H19)
    const kept=typeof GENERIC==='undefined'?null:[...GENERIC.values()].filter(v=>v.length>1&&v!==ATTACH&&!/^(R|X|Y|G|Ar|PG|EWG|Het|Xyl)/.test(v)).sort((a,b)=>b.length-a.length).find(v=>text.startsWith(v,i)&&!/[a-z]/.test(text[i+v.length]||''));
    if(kept){out.push('R');i+=kept.length;continue}
    // (a count after a group on an amine N or a phosphine P: NBn2, Et2N, Ph3P)
    if(k){const c=/^N[A-Za-z]+[23]$|^[A-Za-z]+[23]N$|^P[A-Za-z]+3$|^[A-Za-z]+3P$/.test(text)?/^[23]/.exec(text.slice(i+k.length)):null;for(let n=0;n<(c?+c[0]:1);n++)out.push(...TRACE_GROUPS[k].match(/Si|[A-Z]/g));i+=k.length+(c?1:0);continue}
    const m=/^(Cl|Br|Si|[CNOSPFIB])([0-9]*)/.exec(text.slice(i));
    if(m){for(let n=0;n<(+m[2]||1);n++)out.push(m[1]);i+=m[0].length;continue}
    if(text[i]==='H'){i++;const d=/^[0-9]+/.exec(text.slice(i));if(d)i+=d[0].length;continue}
    // (deuterium is an atom of its own, carried through as Mc)
    if(/^D(?![a-z])/.test(text.slice(i))){const d=/^D([23]?)/.exec(text.slice(i));for(let n=0;n<(+d[1]||1);n++)out.push('Mc');i+=d[0].length;continue}
    return null;
  }
  return out.sort();
}
const VALENCE={O:2,N:3};
// H count written in a one-element label such as OH, HO, NH2 or H2N; null when the label is something else.
function hydrogens(text,el){
  const m=new RegExp('^(?:H([0-9]?)'+el+'|'+el+'(?:H([0-9]?))?)$').exec(text);
  if(!m)return null;
  if(m[1]!==undefined)return +(m[1]||1);
  return m[2]===undefined?0:+(m[2]||1);
}
// Maps molecule atoms (from a V2000 block) onto drawing nodes. Up to `budget` bonds may be missing.
let mapStopped=false;
function mapAtoms(g,G,budget=3,limit=2500,relax=false,ghosts=0){
  const big=G.nodes.some((nd,i)=>G.alive[i]&&nd.kind==='label'&&(labelFormula(nd.text||'')||[]).length>4);
  const inRing=a=>g.adj[a].some(b=>{const seen=new Set([a]),st=[b];while(st.length){const x=st.pop();if(seen.has(x))continue;seen.add(x);for(const y of g.adj[x]){if(y===a){if(x!==b)return true}else if(!seen.has(y))st.push(y)}}return false});
  // The search starts from a well-connected atom. That atom may lie inside a label group (the C of COOH, the CMe3 of NHBoc),
  // which no drawn point holds, so the next starts are tried too. Atoms with more bonds than any drawn point come last.
  const het=g.types.map(t=>t!=='C'),deg=g.adj.map(a=>a.length),t0=performance.now();
  let dmax=0;G.nodes.forEach((nd,i)=>{if(G.alive[i]&&nd.kind!=='label')dmax=Math.max(dmax,G.adj[i].size)});
  // (when the first four fail quickly, as when all of them lie in one label such as Fmoc, up to eight more are tried)
  const starts=[...Array(g.types.length).keys()].sort((a,b)=>(deg[a]>dmax)-(deg[b]>dmax)||deg[b]-deg[a]||het[a]-het[b]).slice(0,12);
  for(const [k,start] of starts.entries()){
    if(k>=4&&performance.now()-t0>limit/2)return null;
    const left=limit-(performance.now()-t0);if(left<=0)return null;
    const r=mapAtomsFrom(g,G,budget,left,start,relax,ghosts);if(r)return r;
    // (every way was tried from an atom of a ring with a branch, which is neither part of a label nor left out: no other start finds one)
    if(!mapStopped&&!big&&deg[start]>2&&inRing(start))return null;
  }
  return null;
}
// The mapping when the search gives up (large molecules) and the structure built from the drawing (t.built) is the same
// molecule: each atom has the place it was built from. Only drawings without group labels, where every atom is a point or a
// letter; the carbon of a triple bond, which has no point of its own on a straight line, gets one.
// a block without its H atoms (V2000; drawn H with a wedge stay in a block that RDKit writes)
function withoutH(block){
  const l=block.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6),to=new Map(),deg=Array(na+1).fill(0);let k=0;const atoms=[],bonds=[];for(const s of l.slice(4+na,4+na+nb)){deg[+s.slice(0,3)]++;deg[+s.slice(3,6)]++}
  // (an H between two metals stays)
  for(let i=0;i<na;i++)if(l[4+i].slice(31,34).trim()!=='H'||deg[i+1]>1){to.set(i+1,++k);atoms.push(l[4+i])}
  if(k===na)return block;const n=v=>String(v).padStart(3);
  for(const s of l.slice(4+na,4+na+nb)){const a=to.get(+s.slice(0,3)),b=to.get(+s.slice(3,6));if(a&&b)bonds.push(n(a)+n(b)+s.slice(6))}
  const rest=l.slice(4+na+nb).map(s=>/^M  (CHG|RAD|ISO)/.test(s)?s.slice(0,9)+(s.slice(9).match(/.{8}/g)||[]).map(q=>' '+n(to.get(+q.slice(0,4))||1)+q.slice(4)).join(''):s);
  return [...l.slice(0,3),n(k)+n(bonds.length)+l[3].slice(6),...atoms,...bonds,...rest].join('\n')}
function builtMapping(r,t,g,G){
  if(!t.built?.block||g.types.some((e,i)=>e==='H'&&g.adj[i].length<2))return null;let A,B,hit=null;
  try{A=r.rd.get_mol(r.block);B=r.rd.get_mol(withoutH(t.built.block));if(A?.is_valid()&&B?.is_valid())hit=JSON.parse(A.get_substruct_match(B)).atoms}catch{}finally{A?.delete();B?.delete()}
  const n=g.types.length;if(!hit||hit.length!==n||new Set(hit).size!==n)return null;
  const l=withoutH(t.built.block).split('\n'),na=+l[3].slice(0,3),xy=l.slice(4,4+na).map(x=>[+x.slice(0,10)*G.L/1.5,-x.slice(10,20)*G.L/1.5]);if(xy.length!==n)return null;
  const f=new Map(),used=new Set(),more=[],covered=new Map(),left=[],groups=[];
  // (the methyl at the end of a hashed bond has no line of its own)
  const hashedEnd=new Set();for(const x of l.slice(4+na,4+na+ +l[3].slice(3,6)))if(+x.slice(9,12)===6&&+x.slice(6,9)===1)hashedEnd.add(+x.slice(3,6)-1);
  // (atoms right on their place first: an atom of a group, set beside its label without a drawing, may come near another label)
  const placed=new Set();
  for(const reach of [.06,.3])for(let q=0;q<n;q++){if(placed.has(q))continue;const a=hit[q],[x,y]=xy[q];let best=-1,d=reach*G.L;
    G.nodes.forEach((nd,i)=>{if(!G.alive[i]||used.has(i)||(nd.kind==='label')!==(g.types[a]!=='C'&&!nd.cut||/^(Me|CH3|H3C|C|CH2?|H2?C)$/.test(nd.text||'')||nd.kind==='label'&&(labelFormula(nd.text||'')||[]).length>1))return;const e=Math.hypot(nd.x-x,nd.y-y);if(e<d){d=e;best=i}});
    if(best<0&&reach<.3)continue;placed.add(q);
    if(best>=0){const nd=G.nodes[best];if(nd.kind==='label'){const fm=nd.text==='H'&&g.types[a]==='H'?['H']:labelFormula(nd.text||'');if(!fm)return null;if(fm.length>1)groups.push([a,best,fm])}f.set(a,best);used.add(best)}
    else if(g.types[a]==='C'&&g.bonds.some(([u,v],k)=>(u===a||v===a)&&(g.order?.[k]||1)===3))more.push([a,x,y]);
    else if(g.types[a]==='C'&&g.adj[a].length===1&&hashedEnd.has(q))more.push([a,x,y]);else left.push(a)}
  // (an atom on an almost straight way, told only by the second line that begins there: the line of the graph is parted at it)
  const parted=[];for(const a of left.slice()){if(g.types[a]!=='C'||g.adj[a].length!==2)continue;const [i,j]=g.adj[a].map(b=>f.get(b));if(i===undefined||j===undefined||!G.adj[i].has(j))continue;
    const [x,y]=xy[hit.indexOf(a)],A=G.nodes[i],B=G.nodes[j],l=Math.hypot(B.x-A.x,B.y-A.y),u=((x-A.x)*(B.x-A.x)+(y-A.y)*(B.y-A.y))/l;
    if(u<.3*G.L||u>l-.3*G.L||Math.abs((x-A.x)*(B.y-A.y)-(y-A.y)*(B.x-A.x))/l>.15*G.L)continue;left.splice(left.indexOf(a),1);parted.push([a,i,j,x,y])}
  // (a group written as one label: its other atoms are those behind its first one; the P of PPh2 stands between two others)
  for(const [a,i,fm] of groups){const front=g.adj[a].filter(b=>f.has(b));if(front.length!==1&&!(front.length>1&&pSub(G.nodes[i].text||'')))return null;const sub=[a],seen=new Set([a,...front]);
    for(const x of sub)for(const y of g.adj[x])if(!seen.has(y)){seen.add(y);sub.push(y)}
    if(sub.slice(1).some(x=>f.has(x))||JSON.stringify(sub.map(x=>g.types[x]).sort())!==JSON.stringify(fm))return null;for(const x of sub.slice(1))covered.set(x,i)}
  if(left.some(a=>!covered.has(a)))return null;
  for(const [a,i,j,x,y] of parted){const k=G.nodes.push({x,y,kind:'pt'})-1;f.set(a,k);G.adj.push(new Set([i,j]));G.alive.push(true);G.adj[i].delete(j);G.adj[j].delete(i);G.adj[i].add(k);G.adj[j].add(k)}
  for(const [a,x,y] of more){f.set(a,G.nodes.push({x,y,kind:'pt'})-1);G.adj.push(new Set());G.alive.push(true)}
  for(const [u,v] of g.bonds){const i=f.get(u),j=f.get(v);if(i===undefined||j===undefined)continue;if(more.some(m=>m[0]===u||m[0]===v)){G.adj[i].add(j);G.adj[j].add(i)}}
  return {f,covered,ghost:new Set(),miss:0}}
// The atoms sub of the structure g, held at a, are joined as the group of the label is (OMe is not CH2OH, OAc not CO2Me): each atom
// by its element and the sum of its bond orders, then by those around it, from the atom that holds the group. True when the label is not in the list.
let MAP_RD=null;
function sameGroup(text,g,a,sub){
  // (a Pr or Bu may have lost its small raised i, t or s)
  if(!MAP_RD||sub.length<2||/^[ON]?(Pr|Bu)[ON]?$/.test(text))return true;let fr;try{fr=groupFrag(MAP_RD,text)}catch{return true}
  if(!fr||fr[0].length!==sub.length)return true;
  const key=(els,bonds,root)=>{const n=els.length,adj=els.map(()=>[]),sum=els.map(()=>0);for(const [x,y,o] of bonds){adj[x].push(y);adj[y].push(x);sum[x]+=o;sum[y]+=o}
    let c=els.map((e,i)=>e+sum[i]+(i===root?'*':''));for(let k=0;k<Math.min(n,8);k++)c=c.map((v,i)=>v+'('+adj[i].map(j=>c[j]).sort().join()+')').map((v,i,all)=>{let h=5381;for(let q=0;q<v.length;q++)h=(h*33^v.charCodeAt(q))>>>0;return els[i]+h});return c.sort().join()};
  const at=new Map(sub.map((x,i)=>[x,i])),B=[];g.bonds.forEach(([x,y],k)=>{if(at.has(x)&&at.has(y))B.push([at.get(x),at.get(y),g.order?.[k]||1])});
  return key(sub.map(x=>g.types[x]),B,0)===key(fr[0],fr[1],0)}
function mapAtomsFrom(g,G,budget,limit,start,relax=false,ghosts=0){
  const {types,adj}=g,n=types.length,het=types.map(t=>t!=='C'),deg=adj.map(a=>a.length),{nodes}=G;
  const order=[start],seen=new Set([start]);
  for(let k=0;k<order.length;k++)for(const b of [...adj[order[k]]].sort((x,y)=>deg[y]-deg[x]))if(!seen.has(b)){seen.add(b);order.push(b)}
  for(const a of g.linear||[])if(!seen.has(a)){seen.add(a);order.push(a)}
  if(order.length!==n)return null;
  const parent={};order.forEach((a,k)=>{const p=order.slice(0,k).find(b=>adj[a].includes(b));if(p!==undefined)parent[a]=p});
  const live=nodes.map((_,i)=>i).filter(i=>G.alive[i]),f=new Map(),used=new Set(),covered=new Map(),L=G.L,t0=performance.now();
  const subtree=(a,p)=>{const out=[a],seen=new Set([a,p]),st=[a];while(st.length){const x=st.pop();for(const y of adj[x])if(!seen.has(y)){seen.add(y);out.push(y);st.push(y)}}return out};
  const charged=new Set();for(const line of g.l)if(line.startsWith('M  CHG')){const v=line.slice(9).trim().split(/\s+/).map(Number);for(let k=0;k+1<v.length;k+=2)if(v[k+1])charged.add(v[k]-1)}
  const bondSum=types.map(()=>0);g.bonds.forEach(([x,y],k)=>{const o=g.order?.[k]||1;bondSum[x]+=o;bondSum[y]+=o});
  const formulaOf=i=>nodes[i].kind==='label'?labelFormula(nodes[i].text||''):null;
  const okType=(a,i)=>{
    const nd=nodes[i];if(nd.kind!=='label')return !het[a];
    // a drawn H label is an explicit H atom of the structure (a wedged or hashed H), never a carbon
    if(nd.text==='H')return types[a]==='H'||types[a]==='Ts';
    if(nd.text==='D')return types[a]==='Mc';
    const fm=formulaOf(i);
    if(fm&&fm.length>1){const p=parent[a];if(p===undefined)return false;const sub=subtree(a,p);
      if(sub.slice(1).some(x=>f.has(x)))return false;
      // (i-Bu is not t-Bu: the branching that the letter before Bu or Pr names)
      const pre=/([tisn])-?(Bu|Pr)(?![a-z])/.exec(nodes[i].text||'');
      if(pre){const me=Math.max(0,...sub.filter(x=>types[x]==='C').map(x=>adj[x].filter(y=>types[y]==='C'&&deg[y]===1).length));if(me!==({t:3,i:2}[pre[1]]||1))return false}
      return JSON.stringify(sub.map(x=>types[x]).sort())===JSON.stringify(fm)&&sameGroup(nd.text||'',g,a,sub)}
    // (a name kept as written on an R atom, whatever letter its line ends at: OMP, O\u03b2-D-Glu)
    if(fm&&fm.length===1&&fm[0]==='R'&&!/^(R|X|Y|Z|G|Ar|PG|M)/.test(nd.text||''))return /^(R|\*)/.test(types[a]||'');
    if(nd.el&&nd.el!=='C'){
      if(types[a]!==nd.el)return false;
      // the number of H written in the label must match O and N (OH against =O, NH2 against NH)
      const want=hydrogens(nd.text||'',nd.el);
      return want===null||!(nd.el in VALENCE)||charged.has(a)||want===VALENCE[nd.el]-bondSum[a]||relax;
    }
    // (a group kept as written, C6H13 or R, goes to the R atom of the structure only, and Me to a carbon)
    if(fm&&fm.length===1&&(fm[0]==='R')!==/^(R|\*)/.test(types[a]||''))return false;
    // (a carbon written out within a chain or ring, CH2 between two bonds)
    if(types[a]==='C'&&deg[a]>1&&/^(C|CH2?|H2?C)$/.test(nd.text||''))return true;
    return het[a]||deg[a]===1;
  };
  // ghosts: terminal groups of at most three atoms that the drawing lacks (a label not read, a substituent cut off);
  // they keep the structure's atoms and are placed from the template next to their drawn neighbour
  const ghost=new Set();let roots=0;
  let result=null,timeout=false;
  const rec=(k,miss)=>{
    if(performance.now()-t0>limit){timeout=true;return true}
    if(k===order.length){
      const F=new Map(f),gh=new Set(ghost);
      // a single ghost atom takes an unused drawn label beside its neighbour when one fits (Me off a wavy bond, the O of COOH),
      // the label with the H count of the structure first
      if(gh.size){const free=live.filter(i=>!used.has(i)&&nodes[i].kind==='label'),taken=new Set();
        for(const a of [...gh]){if(adj[a].length!==1||!F.has(adj[a][0]))continue;const pi=F.get(adj[a][0]);
          const fit=i=>{const nd=nodes[i];if(nd.el&&nd.el!=='C'){if(types[a]!==nd.el)return 0;const w=hydrogens(nd.text||'',nd.el);return w===null||!(nd.el in VALENCE)||w===VALENCE[nd.el]-bondSum[a]?2:1}
            const fm=labelFormula(nd.text||'');return fm&&fm.length===1&&fm[0]===types[a]?2:0};
          const c=free.filter(i=>!taken.has(i)&&tdist(nodes[i],nodes[pi])<1.8*L&&fit(i)).sort((x,y)=>fit(y)-fit(x)||tdist(nodes[x],nodes[pi])-tdist(nodes[y],nodes[pi]))[0];
          if(c!==undefined){F.set(a,c);taken.add(c);gh.delete(a)}}}
      result={f:F,covered:new Map(covered),ghost:gh,miss};return true}
    const a=order[k];if(covered.has(a)||ghost.has(a)||g.linear?.has(a))return rec(k+1,miss);
    let cands;
    if(a in parent){const pi=f.get(parent[a]);cands=[...G.adj[pi]].filter(i=>!used.has(i));
      if(miss<budget)cands=cands.concat(live.filter(i=>!used.has(i)&&!G.adj[pi].has(i)&&tdist(nodes[i],nodes[pi])<1.6*L))}
    else cands=live.filter(i=>!used.has(i));
    for(const i of cands){
      if(!okType(a,i))continue;
      let m=miss+(a in parent&&!G.adj[f.get(parent[a])].has(i)?1:0),bad=false;
      for(const b of adj[a])if(f.has(b)&&b!==parent[a]&&!G.adj[f.get(b)].has(i)){if(tdist(nodes[f.get(b)],nodes[i])>1.6*L){bad=true;break}m++}
      if(bad||m>budget)continue;
      f.set(a,i);used.add(i);
      const fm=formulaOf(i),grp=fm&&fm.length>1?subtree(a,parent[a]).slice(1):[];
      for(const x of grp)covered.set(x,i);
      if(rec(k+1,m))return true;
      for(const x of grp)covered.delete(x);f.delete(a);used.delete(i);
    }
    // (not beside a label: a label that does not hold the group was read wrongly)
    if(roots<ghosts&&a in parent&&miss<budget&&nodes[f.get(parent[a])]?.kind!=='label'){
      // a ring atom whose two neighbours are placed and bonded to each other (the CH2 of a fused cyclopropane drawn in faint dashes) is missing alone
      // (not over a drawn double bond: there the drawing has an alkene, not a three-membered ring)
      const dblDrawn=(i,j)=>{const A=nodes[i],B=nodes[j],l=Math.hypot(B.x-A.x,B.y-A.y);return (G.seconds||[]).some(([P,Q])=>{const lq=Math.hypot(Q.x-P.x,Q.y-P.y);
        return lq&&Math.abs((Q.x-P.x)*(B.x-A.x)+(Q.y-P.y)*(B.y-A.y))>=.97*lq*l&&Math.hypot((P.x+Q.x-A.x-B.x)/2,(P.y+Q.y-A.y-B.y)/2)<.35*l})};
      const apex=adj[a].length===2&&adj[a].every(x=>f.has(x))&&adj[adj[a][0]].includes(adj[a][1])&&!het[a]&&!dblDrawn(f.get(adj[a][0]),f.get(adj[a][1]));
      const sub=apex?[a]:subtree(a,parent[a]);
      if(sub.length<=3&&!sub.some(x=>f.has(x)||covered.has(x))){sub.forEach(x=>ghost.add(x));roots++;
        if(rec(k+1,miss+1))return true;roots--;sub.forEach(x=>ghost.delete(x))}}
    return false;
  };
  rec(0,0);
  mapStopped=timeout;return timeout?null:result;
}
// An alkyne drawn in line with its neighbours (C-C#C-C, or a diyne C-C#C-C#C-C) is one straight line without points
// at its sp carbons: for the mapping the end neighbours are joined directly ([p, ...run, q]), and the sp carbons are
// placed evenly on that line
function linearAlkynes(g){
  const sp=new Set();g.bonds.forEach(([a,b],k)=>{if((g.order?.[k]||1)===3&&g.types[a]==='C'&&g.types[b]==='C'&&g.adj[a].length===2&&g.adj[b].length===2){sp.add(a);sp.add(b)}});
  const linear=[],done=new Set();
  for(const s0 of sp){if(done.has(s0))continue;
    // the whole run of sp carbons through s0, then its two outer neighbours
    const run=[s0];done.add(s0);
    for(const dir of [0,1]){let prev=s0,cur=g.adj[s0][dir];while(sp.has(cur)&&!done.has(cur)){dir?run.push(cur):run.unshift(cur);done.add(cur);const nx=g.adj[cur].find(x=>x!==prev);prev=cur;cur=nx}}
    const p=g.adj[run[0]].find(x=>!run.includes(x)),q=g.adj[run[run.length-1]].find(x=>!run.includes(x));
    if(p===undefined||q===undefined||p===q||g.adj[p].includes(q))continue;
    linear.push([p,...run,q])}
  const gm=linear.length?{...g,adj:g.adj.map(x=>x.slice()),linear:new Set(linear.flatMap(q=>q.slice(1,-1)))}:g;
  for(const q of linear){const p=q[0],e=q[q.length-1],a=q[1],b=q[q.length-2];
    gm.adj[p]=gm.adj[p].map(x=>x===a?e:x);gm.adj[e]=gm.adj[e].map(x=>x===b?p:x);for(const x of q.slice(1,-1))gm.adj[x]=[]}
  return {linear,gm}}
// (an open end, *, ranks beside a drawn H in another way than beside one left out: it is compared as a heavy atom)
const heavyR=block=>block.replace(/^((?: *-?\d+\.\d+){3} )R[#1-9]? {0,2}(?= )/gm,(m,x)=>x+'At '.padEnd(m.length-x.length));
function cipMap(rd,block){let m;try{m=rd.get_mol(heavyR(block));return new Map(JSON.parse(m.get_stereo_tags()).CIP_atoms)}catch{return new Map()}finally{m?.delete()}}
// Which way round each centre of a block has its bonds, in the order the block lists them: two blocks with the same list of bonds are
// compared by it centre by centre (R and S also change with what is set elsewhere in the structure)
function turnMap(rd,block){let m;try{m=rd.get_mol(block,'{"removeHs":false}');const out=new Map();JSON.parse(m.get_json()).molecules[0].atoms.forEach((a,i)=>{if(a.stereo==='cw'||a.stereo==='ccw')out.set(i,a.stereo)});return out}catch{return new Map()}finally{m?.delete()}}
function sameMol(rd,block,core){let m,p,q;try{m=rd.get_mol(block);if(!m||!m.is_valid())return false;const s=heavySmiles(rd,m);if(s===core)return true;
    // (double bonds of a chelate ring, whose geometry the ring gives: RDKit names it or not, by the bonds to the metal)
    if(!METAL.test(core)||!/[\/\\]/.test(s+core)||!doublesInRings(JSON.parse(m.get_json()).molecules[0]))return false;
    p=rd.get_mol(s.replace(/[\/\\]/g,''));q=rd.get_mol(core.replace(/[\/\\]/g,''));return !!p&&!!q&&p.get_smiles()===q.get_smiles()}catch{return false}finally{m?.delete();p?.delete();q?.delete()}}
// Builds the pose: atoms at traced positions, label groups laid out from the 2D template, wedges re-chosen.
// The end of a hashed bond whose stereocentre was cut off with the edge of the picture: its narrow end, where nothing more is drawn
const cutHash=(t,h,L)=>{if(!h.known||h.blobs.length<3)return null;const l=tdist(h.narrow,h.wide)||1,at=k=>({x:h.narrow.x+(h.narrow.x-h.wide.x)/l*k*L,y:h.narrow.y+(h.narrow.y-h.wide.y)/l*k*L,kind:'pt'}),p=at(.75);return p.x<0||p.y<0||p.x>t.W||p.y>t.H?at(.15):null};
// Whether the mark s stands at the foot of a repeat bracket, (…)11: the lower ends of two arcs open to each other end on one level,
// the closing one right before the mark
function repeatFoot(ink,W,H,s,cap){
  const feet=(xa,xb,sg)=>{const out=[];xa=Math.max(1,Math.round(xa));xb=Math.min(W-2,Math.round(xb));
    for(let y=Math.max(1,Math.round(s.y-.5*cap));y<Math.min(H-4,s.y+.6*cap);y++)for(let x=xa;x<=xb;x++){if(!ink[y*W+x]||ink[y*W+x-1])continue;let e=x;while(e<W-1&&ink[y*W+e+1])e++;if(e-x>.22*cap)continue;
      let free=true;for(let k=1;k<=3&&free;k++)for(let u=x-2;u<=e+2;u++)if(ink[(y+k)*W+u]){free=false;break}if(!free)continue;
      let a=x,b=e,ok=true;for(let v=y-1;v>y-.5*cap&&v>0;v--){let p=a-2;while(p<=b+2&&!ink[v*W+p])p++;if(p>b+2){ok=false;break}let q=p;while(q<W-1&&ink[v*W+q+1])q++;while(ink[v*W+p-1])p--;if(q-p>.3*cap){ok=false;break}a=p;b=q}
      const go=sg*((a+b)-(x+e))/2;if(ok&&go>.05*cap&&go<.4*cap)out.push({x:(x+e)/2,y})}
    return out};
  const close=feet(s.x-1.1*cap,s.x+.1*cap,1);return close.some(c=>feet(c.x-5*cap,c.x-.4*cap,-1).some(o=>Math.abs(o.y-c.y)<.15*cap))}
// Where a line that ends at p reaches a node: the nearest letter of a label of several letters, or the node itself
const letterAt=(n,p)=>n.kind==='label'&&n.lab?.boxes?.length>1?n.lab.boxes.map(q=>({x:q.x+q.w/2,y:q.y+q.h/2})).sort((u,v)=>tdist(u,p)-tdist(v,p))[0]:n;
// Whether the letter l follows, over a hyphen's width, a word that is no group (Red-H)
const endOfWord=(l,o,cap)=>{if(o===l||!(o.boxes?.length>2)||!l.boxes?.length||labelFormula(o.text))return false;const q=l.boxes[0],z=o.boxes[o.boxes.length-1];return Math.abs(q.y+q.h-z.y-z.h)<.15*cap&&q.x>z.x+z.w&&q.x-z.x-z.w<.9*cap};
let poseWhy='',poseGhosts=0,poseExtra=0,trustDrawn=false;
// A symmetric structure maps onto the drawing in several equivalent ways; the drawn wedges decide between them.
// The first mapping found is tried first, then the other symmetric equivalents of it (at most 12).
// A pose whose double bonds do not all fall on drawn double lines (benzene and diene halves of a dimer swapped)
// is compared with the equivalents, and the one with the most double bonds on drawn lines is kept.
// Wedges in heavy lines (hardly wider than a line, as in an enlarged image) are read first; when the pose cannot use them
// (one read wrongly disagrees with the structure), the pose is made again from the clear wedges alone, as before.
let poseFine=false,poseFew=false;
function tracedPose(r,t){
  poseFine=true;let p=null;try{p=tracedPoseGen(r,t)}catch{}finally{poseFine=false}
  // (no way to lay it over the lines: the second reading of the bonds changes nothing)
  return p||poseWhy==='p4'?p:tracedPoseGen(r,t);
}
function tracedPoseGen(r,t){
  // the generic labels of this candidate (R, PG, Anth) are those the drawn labels are read against
  if(typeof GENERIC==='undefined'||!r.style?.generic)return tracedPoseOf(r,t);
  const old=GENERIC;GENERIC=new Map(r.style.generic);try{return tracedPoseOf(r,t)}finally{GENERIC=old}
}
function tracedPoseOf(r,t){
  if(ringArc(t))return (poseWhy='arc',null);
  let pose=tracedPoseAs(r,t,null);
  if(pose?pose.dblMiss===0:!['p9','p10','p12','p16'].includes(poseWhy))return pose;
  // (more double bonds than the drawing has lines for: no equivalent places them)
  if(!pose&&poseWhy==='p16'&&poseFew)return null;
  const why=poseWhy,g=parseBlock(r.block);let autos=!pose&&why==='p16'?symmetries(g,48,true):symmetries(g,12);
  // with a pose found, only equivalents that move a double bond can place the double bonds differently
  if(pose||why==='p16'){const dbAtoms=new Set(g.bonds.flatMap(([a,b],k)=>(g.order?.[k]||1)===2?[a,b]:[]));autos=autos.filter(a=>a.some((v,i)=>v!==i&&dbAtoms.has(i)))}
  for(const sigma of autos){const p=tracedPoseAs(r,t,sigma);if(p&&(!pose||p.dblMiss<pose.dblMiss))pose=p;if(pose?.dblMiss===0)break}
  if(!pose)poseWhy=why;
  // wedges drawn plainly against the candidate at one or two centres: the configuration as drawn (a new candidate)
  // (of the symmetric equivalents, the one with the fewest such centres, then the most double bonds on drawn lines)
  if(!pose&&why==='p9'){trustDrawn=true;
    try{for(const sigma of [null,...symmetries(g,12)]){const p=tracedPoseAs(r,t,sigma);
      if(p&&(!pose||p.drawnStereo.length<pose.drawnStereo.length||p.drawnStereo.length===pose.drawnStereo.length&&p.dblMiss<pose.dblMiss))pose=p}}
    finally{trustDrawn=false}if(!pose)poseWhy=why}
  return pose;
}
// Symmetries of the skeleton (atom types and connections; bond orders ignored, so that the benzene and the diene halves
// of a dimer can trade places): up to max atom permutations other than the identity, as arrays (new index -> old index).
// plain: the end atoms of one group (the methyls of a tert-butyl) are not traded among themselves.
function symmetries(g,max,plain=false){
  const n=g.types.length,adj=g.adj;if(n>150)return [];
  let col=g.types.map((t,i)=>t+adj[i].length);
  for(let it=0;it<6;it++){const next=col.map((c,i)=>c+'|'+adj[i].map(j=>col[j]).sort().join(','));const ids=new Map();col=next.map(x=>{if(!ids.has(x))ids.set(x,ids.size);return ids.get(x)})}
  const order=[],seen=new Set();for(let s0=0;s0<n;s0++){if(seen.has(s0))continue;seen.add(s0);order.push(s0);for(let k=order.length-1;k<order.length;k++)for(const b of adj[order[k]])if(!seen.has(b)){seen.add(b);order.push(b)}}
  // (the bond of an end atom: the CH3 and the CH2= of an isopropenyl group do trade places)
  const ord=v=>g.order?.[g.bonds.findIndex(b=>b.includes(v))]||1;
  const map=new Array(n).fill(-1),used=new Array(n).fill(false),out=[];let steps=0;
  const rec=k=>{if(out.length>=max||++steps>20000)return;
    if(k===n){if(map.some((v,i)=>v!==i))out.push(map.slice());return}
    const a=order[k];
    for(let b=0;b<n;b++){if(used[b]||col[b]!==col[a])continue;
      if(adj[a].some(x=>map[x]>=0&&!adj[b].includes(map[x])))continue;
      if(plain&&adj[a].length===1&&adj[adj[a][0]].some(x=>x!==a&&adj[x].length===1&&map[x]>=0&&col[x]===col[a]&&ord(x)===ord(a)&&(x<a)!==(map[x]<b)))continue;
      map[a]=b;used[b]=true;rec(k+1);map[a]=-1;used[b]=false;if(out.length>=max)return}};
  rec(0);
  // map[a]=b sends atom a to b; the pose uses sigma with f'(a)=f(sigma[a])
  return out;
}
function tracedPoseAs(r,t,sigma){
  MAP_RD=r.rd;
  if(!t)return (poseWhy='p1',null);
  if(t.cutLetter)return (poseWhy='p5',null);
  const G=cleanGraph({graph:{nodes:t.graph.nodes.map(n=>({...n})),adj:t.graph.adj.map(s=>new Set(s))},cap:t.cap,labels:t.labels,fills:t.fills,mask:t.mask,weak:t.weak,dark:t.dark,blobs:t.blobs,ovals:t.ovals,numbers:t.numbers,W:t.W,H:t.H});
  const g=parseBlock(r.block),n=g.types.length;
  if(n<3||n>150)return (poseWhy='p2',null);
  // (the wavy lines at attachment points are no part of the graph that is matched; the bond ends where it meets the wave)
  const isCut=a=>g.types[a]==='R'&&typeof GENERIC!=='undefined'&&GENERIC.get(+(g.l[4+a]||'').slice(34).trim().split(/\s+/)[9])===ATTACH;
  if(t.mask&&g.types.some((_,a)=>isCut(a)))for(const v of waveCuts(t,G.nodes,G.adj,G.alive,G.L).keys())G.nodes[v].cut=true;
  // (the index of a generic group, R1, belongs to its label as in buildFromTrace)
  const SUBS=subscripts(t);genericIndex(t,G,SUBS,new Set(hashBonds(t,G.L).flatMap(h=>h.blobs.map(i=>t.blobs[i]))));
  // a label read in two pieces around a subscript (HOH and C of HOH2C) is joined into the piece that has the bond
  // (a piece joined into a node without bonds yet is remembered: hashed dashes to that piece end at the joined node)
  const mergedTo=new Map();
  {const subs=SUBS,txt=l=>subs.get(l)?.text||l.text,boxes=l=>[...l.boxes,...(subs.get(l)?.boxes||[])],cap=t.cap,nodeOf=new Map();
    G.nodes.forEach((nd,i)=>{if(G.alive[i]&&nd.kind==='label'&&nd.lab)nodeOf.set(nd.lab,i)});
    // the subscript digits of a label belong to its text (NH2 against an NH2 group, not NH)
    for(const [lab,i] of nodeOf){const s=subs.get(lab);if(s&&G.nodes[i].text===labelFix(lab.text))G.nodes[i]={...G.nodes[i],text:labelFix(s.text)}}
    for(const [,i] of nodeOf)if(G.nodes[i].text)G.nodes[i]={...G.nodes[i],text:vocabFix(G.nodes[i].text)};
    const row=(x,y)=>Math.abs(x.y+x.h/2-y.y-y.h/2)<.45*cap;
    // (a label at the end of a hashed bond and the letter of another bond beside it are two labels, as in buildFromTrace)
    const rows=hashBonds(t,G.L).filter(h=>h.blobs.length>=3),apart=o=>!nodeOf.has(o)&&!subs.get(o)&&rows.some(h=>[h.wide,h.narrow].some(p=>Math.min(...o.boxes.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))))<.5*cap));
    const ringed=ringedSigns(t);
    // a piece without bonds yet (its bond is hashed and added below) takes the piece after its own subscript
    for(const [lab,i] of nodeOf){const free=!G.adj[i].size;if(free&&!subs.get(lab)||!G.alive[i])continue;
      for(const o of t.labels){if(o===lab||ringed.has(o)||oGroup(o.text)&&oGroup(lab.text)||o.text==='H'&&lab.text==='H')continue;const j=nodeOf.get(o);if(j!==undefined&&G.adj[j].size||!free&&!subs.get(lab)&&/^(OH|HO|O|H)$/.test(o.text)&&/^(OH|HO|O|N|NH|HN)$/.test(lab.text)&&apart(o))continue;
        // gaps from the ends of both pieces, subscripts included (CO, 2 and Me of CO2Me; MeO, 2 and C of MeO2C)
        const L0=lab.boxes[0],L1=lab.boxes[lab.boxes.length-1],lb=boxes(lab),lr=Math.max(...lb.map(b=>b.x+b.w)),ll=Math.min(...lb.map(b=>b.x)),ob=boxes(o),right=Math.max(...ob.map(b=>b.x+b.w)),left=Math.min(...ob.map(b=>b.x));
        const before=row(o.boxes[o.boxes.length-1],L0)&&ll-right>-.1*cap&&ll-right<.6*cap,after=row(o.boxes[0],L1)&&left-lr>-.1*cap&&left-lr<.6*cap;
        if(free?!after:!before&&!after)continue;
        // (R2 at the end of a row of dashes, the O of another bond beside it)
        if(!free&&!subs.get(lab)&&/^R/.test(o.text)&&/^(O|S|N|NH|HN|OH|HO)$/.test(lab.text)&&rows.some(h=>[h.wide,h.narrow].some(p=>o.boxes.concat(subs.get(o)?.boxes||[]).some(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w),Math.max(b.y-p.y,0,p.y-b.y-b.h))<.6*cap))))continue;
        G.nodes[i]={...G.nodes[i],text:labelFix(before?txt(o)+(G.nodes[i].text||''):(G.nodes[i].text||'')+txt(o))};if(j!==undefined)G.alive[j]=false;if(free)mergedTo.set(o,i);break}}}
  // Hashed bonds drawn as separate dashes (to an H, an OH or a methyl) are not lines in the graph: they are added here,
  // joining the atom at the narrow end to the atom or label at the wide end, and remembered as hashed.
  const hashEdge=new Map(),ekey=(a,b)=>a<b?a+','+b:b+','+a;
  {const NN=G.nodes,L=G.L,cap=t.cap,labNode=new Map();NN.forEach((nd,i)=>{if(G.alive[i]&&nd.kind==='label'&&nd.lab)labNode.set(nd.lab,i)});
    const add=nd=>{NN.push(nd);G.adj.push(new Set());G.alive.push(true);return NN.length-1};
    const gapTo=(lab,p)=>Math.min(...lab.boxes.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-(b.x+b.w)),Math.max(b.y-p.y,0,p.y-(b.y+b.h)))));
    // a label at the end of the dashes, with its subscript and the piece read apart after or before it (CO, 2 and Me of CO2Me)
    const subs=SUBS,txt=l=>subs.get(l)?.text||l.text,boxes=l=>[...l.boxes,...(subs.get(l)?.boxes||[])],taken=new Set();
    NN.forEach((nd,i)=>{if(G.alive[i]&&nd.lab)taken.add(nd.lab)});
    const joined=lab=>{let text=txt(lab);const row=(x,y)=>Math.abs(x.y+x.h/2-y.y-y.h/2)<.45*cap,lb=boxes(lab),lr=Math.max(...lb.map(b=>b.x+b.w)),ll=Math.min(...lb.map(b=>b.x));
      for(const o of t.labels){if(o===lab||taken.has(o))continue;const ob=boxes(o),right=Math.max(...ob.map(b=>b.x+b.w)),left=Math.min(...ob.map(b=>b.x));
        if(subs.get(lab)&&row(o.boxes[0],lab.boxes[lab.boxes.length-1])&&left-lr>-.1*cap&&left-lr<.6*cap){text+=txt(o);taken.add(o)}
        else if(subs.get(o)&&row(o.boxes[o.boxes.length-1],lab.boxes[0])&&ll-right>-.1*cap&&ll-right<.6*cap){text=txt(o)+text;taken.add(o)}}
      return labelFix(text)};
    for(const h of hashBonds(t,L)){
      const end=(p,q,labels)=>{let best=null;const ux=p.x-q.x,uy=p.y-q.y,ul=Math.hypot(ux,uy)||1;
        NN.forEach((nd,i)=>{if(!G.alive[i]||nd.kind==='label')return;const d=Math.hypot(nd.x-p.x,nd.y-p.y);if(d<.35*L&&(!best||d<best.d))best={d,i}});
        // the smallest dots near the stereocentre may be lost: a node further along the row of dashes
        if(!best&&!labels)NN.forEach((nd,i)=>{if(!G.alive[i]||nd.kind==='label')return;const vx=nd.x-p.x,vy=nd.y-p.y,along=(vx*ux+vy*uy)/ul,off=Math.abs(vx*uy-vy*ux)/ul;
          if(along>0&&along<.75*L&&off<.12*L&&(!best||along<best.d))best={d:along,i}});
        if(labels)for(const lab of t.labels){if(lab.text==='H'&&labNode.has(lab)&&G.adj[labNode.get(lab)].size)continue;const d=gapTo(lab,{x:p.x+ux/ul*.1*L,y:p.y+uy/ul*.1*L});if(d<.9*cap&&(!best||d<best.d))best={d,lab}}
        // (dashes that end beside an O which has both lines of its C=O already end in a methyl group there)
        if(best?.lab?.text==='O'&&labNode.has(best.lab)){const o=labNode.get(best.lab),[c]=[...G.adj[o]];
          if(G.adj[o].size===1&&tangle(NN[o],p,q)<172&&(G.seconds||[]).some(([a,b])=>[[a,b],[b,a]].some(([x,y])=>tdist(x,NN[o])<.6*L&&tdist(y,NN[c])<.45*L)))best=null}
        if(!best)return null;if(best.i!==undefined)return best.i;
        // the piece the dashes reach was joined into a label without bonds (MeO, 2 and C of MeO2C): that label, placed at the piece
        {const i=mergedTo.get(best.lab);if(!labNode.has(best.lab)&&i!==undefined&&G.alive[i]&&!G.adj[i].size){const bx=best.lab.boxes,b=bx[bx.length-1];
          NN[i]={...NN[i],x:b.x+b.w/2,y:b.y+b.h/2};labNode.set(best.lab,i);return i}}
        if(!labNode.has(best.lab)){const lab=best.lab,text=/^[oOH]+$/.test(lab.text)?lab.text.toUpperCase():joined(lab);
          // the letter the dashes point at (the O of BnO), among the heavy atoms of the label
          const heavy=[...(/^[oOH]+$/.test(lab.text)?text:lab.text)].map((ch,k)=>'ONSPFBIC'.includes(ch)&&lab.boxes[k]?k:-1).filter(k=>k>=0),gap=k=>{const b=lab.boxes[k];return Math.hypot(b.x+b.w/2-p.x,b.y+b.h/2-p.y)};
          const b=lab.boxes[heavy.length?heavy.reduce((x,y)=>gap(y)<gap(x)?y:x):0];
          labNode.set(lab,add({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',text:vocabFix(text),lab}))}
        return labNode.get(best.lab)};
      // dashes that do not grow toward one end: the end that touches the structure is the stereocentre
      if(!h.known&&end(h.narrow,h.wide,false)===null&&end(h.wide,h.narrow,false)!==null)[h.narrow,h.wide]=[h.wide,h.narrow];
      // the dashes next to a label run into its letters (N of NMePG), so the row seems to narrow toward the label: when
      // only the other end lies on the structure and this one reaches a label, the stereocentre is the other end
      else if(h.known&&end(h.narrow,h.wide,false)===null&&end(h.wide,h.narrow,false)!==null&&end(h.narrow,h.wide,true)!==null)[h.narrow,h.wide]=[h.wide,h.narrow];
      let a=end(h.narrow,h.wide,false),b0=null;
      // a hashed bond between two labels, one a halogen (Si–F): the halogen is the end atom, the other label the centre
      if(a===null&&!h.known){const x=end(h.narrow,h.wide,true),y=end(h.wide,h.narrow,true),X=i=>i!==null&&/^(F|Cl|Br|I)$/.test(NN[i].text||'');
        if(x!==null&&y!==null&&x!==y&&X(x)!==X(y)){[a,b0]=X(x)?[y,x]:[x,y]}}
      // (or a hashed wedge from an N, O or S to another label, N–SiMe3)
      if(a===null&&h.known){const x=end(h.narrow,h.wide,true),y=end(h.wide,h.narrow,true);if(x!==null&&y!==null&&x!==y&&/^[NOS]$/.test(NN[x].text||''))[a,b0]=[x,y]}
      if(a===null&&end(h.wide,h.narrow,false)!==null){const p=cutHash(t,h,L);if(p)a=add(p)}
      if(a===null)continue;
      let b=b0??end(h.wide,h.narrow,true);if(b===a)continue;
      if(b===null)b=add({x:h.wide.x,y:h.wide.y,kind:'pt'});
      const at=letterAt(NN[b],h.wide),ax=at.x-NN[a].x,ay=at.y-NN[a].y,hx=h.wide.x-h.narrow.x,hy=h.wide.y-h.narrow.y;
      if(Math.abs(ax*hx+ay*hy)<.94*Math.hypot(ax,ay)*Math.hypot(hx,hy))continue;
      G.adj[a].add(b);G.adj[b].add(a);hashEdge.set(ekey(a,b),{from:a,flat:!h.known})}
    // a short line between two labels (B-R, N-PG) is too small to be traced: a separate straight mark whose two ends
    // each touch a different label joins them
    const inHash=new Set(hashBonds(t,L).flatMap(h=>h.blobs));
    // (a very short mark, as between two labels set close together (N-Me), only where it points from one to the other)
    (t.blobs||[]).forEach((bl,k)=>{const short=bl.len<2.2*bl.thick||bl.len<.15*L;if(inHash.has(k)||bl.len>.9*L||short&&(bl.len<1.6*bl.thick||bl.len<.1*L))return;
      const p={x:bl.x+bl.ux*bl.len/2,y:bl.y+bl.uy*bl.len/2},q={x:bl.x-bl.ux*bl.len/2,y:bl.y-bl.uy*bl.len/2};
      // (a mark that stops a little further from a label, but points straight at it, also reaches it)
      const near=(e,o)=>{let best=null;const ul=Math.hypot(e.x-o.x,e.y-o.y)||1,ux=(e.x-o.x)/ul,uy=(e.y-o.y)/ul;
        for(const lab of t.labels){const d=gapTo(lab,e);if(!(d<.45*cap||d<.7*cap&&gapTo(lab,{x:e.x+ux*(d+.15*cap),y:e.y+uy*(d+.15*cap)})<.05*cap))continue;
          if(!best||d<best.d)best={d,lab}}return best?.lab};
      const la=near(p,q),lb=near(q,p);if(!la||!lb||la===lb)return;
      if(short){const c=l=>{const xs=l.boxes.map(b=>b.x+b.w/2),ys=l.boxes.map(b=>b.y+b.h/2);return {x:xs.reduce((s,v)=>s+v)/xs.length,y:ys.reduce((s,v)=>s+v)/ys.length}},A=c(la),B=c(lb),d=Math.hypot(B.x-A.x,B.y-A.y)||1;
        if(Math.abs((B.x-A.x)*bl.ux+(B.y-A.y)*bl.uy)<.8*d)return}
      // (a piece of a line already traced, as of a bond that passes behind another one near two labels, is not such a mark)
      const segD=(A,B)=>{const vx=B.x-A.x,vy=B.y-A.y,l2=vx*vx+vy*vy||1,u=Math.max(0,Math.min(1,((bl.x-A.x)*vx+(bl.y-A.y)*vy)/l2));
        return {d:Math.hypot(A.x+u*vx-bl.x,A.y+u*vy-bl.y),c:Math.abs(vx*bl.ux+vy*bl.uy)/Math.sqrt(l2)}};
      if(NN.some((nd,i)=>G.alive[i]&&[...G.adj[i]].some(j=>{if(j<i||!G.alive[j])return false;const r=segD(nd,NN[j]);return r.d<.12*L&&r.c>.94})))return;
      const node=lab=>{if(!labNode.has(lab)){const text=/^[oOH]+$/.test(lab.text)?lab.text.toUpperCase():joined(lab),
          heavy=[...text].map((ch,j)=>'ONSPFBIC'.includes(ch)&&lab.boxes[j]?j:-1).filter(j=>j>=0),b=lab.boxes[heavy.length?heavy[0]:0];
          labNode.set(lab,add({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',text:vocabFix(text),lab}))}return labNode.get(lab)};
      const a=node(la),b=node(lb);if(a!==b){G.adj[a].add(b);G.adj[b].add(a)}});
    // (or traced as a line of its own, apart from everything else, when each end points at the middle of a letter: P and OH of a phosphonic acid)
    {const P=t.graph.nodes,A=t.graph.adj;P.forEach((p,v)=>{if(A[v].size!==1)return;const [w]=[...A[v]];if(w<v||A[w].size!==1)return;const q=P[w],len=Math.hypot(p.x-q.x,p.y-q.y);if(len<.25*cap||len>=.35*L)return;const ux=(q.x-p.x)/len,uy=(q.y-p.y)/len;
      const at=(e,sx,sy)=>{let best=null;for(const lab of t.labels)for(const b of lab.boxes){const cx=b.x+b.w/2-e.x,cy=b.y+b.h/2-e.y,gap=Math.hypot(Math.max(b.x-e.x,0,e.x-b.x-b.w),Math.max(b.y-e.y,0,e.y-b.y-b.h));
        if(b.h>.6*cap&&gap<.6*cap&&cx*sx+cy*sy>0&&Math.abs(cx*sy-cy*sx)<.25*cap&&(!best||gap<best.gap))best={gap,lab,b}}return best};
      const x=at(p,-ux,-uy),y=at(q,ux,uy);if(!x||!y||x.lab===y.lab||![x,y].some(o=>/^[SP]$/.test(joined(o.lab))))return;
      const node=o=>{if(!labNode.has(o.lab))labNode.set(o.lab,add({x:o.b.x+o.b.w/2,y:o.b.y+o.b.h/2,kind:'label',text:vocabFix(/^[oOH]+$/.test(o.lab.text)?o.lab.text.toUpperCase():joined(o.lab)),lab:o.lab}));return labNode.get(o.lab)};
      const a=node(x),b=node(y);if(a!==b){G.adj[a].add(b);G.adj[b].add(a)}})}
    // an O beside an S or P label (a sulfonyl drawn small, its = too short to trace) is bonded when ink runs between them
    const mid=l=>{const b=l.boxes[0];return {x:b.x+b.w/2,y:b.y+b.h/2}},m0=t.mask0,W=t.W;
    const ink=(p,q)=>{let hit=0,n=0;for(let s=.3;s<=.71;s+=.1){const x=Math.round(p.x+(q.x-p.x)*s),y=Math.round(p.y+(q.y-p.y)*s);n++;
      let f=0;for(let dy=-3;dy<=3&&!f;dy++)for(let dx=-3;dx<=3;dx++)if(m0?.[(y+dy)*W+x+dx]){f=1;break}hit+=f}return n&&hit===n};
    if(m0)for(const ls of t.labels){if(!/^[SP]$/.test(ls.text))continue;const ps=mid(ls);
      for(const lo of t.labels){if(lo.text!=='O'&&lo.text!=='o')continue;const po=mid(lo),d=Math.hypot(po.x-ps.x,po.y-ps.y);
        if(d>1.4*L||d<.8*cap||gapTo(lo,ps)>1.6*cap)continue;
        const j=labNode.get(lo);if(j!==undefined&&G.adj[j].size)continue;
        // nothing else drawn between them
        if(NN.some((nd,i)=>G.alive[i]&&nd.lab!==ls&&nd.lab!==lo&&Math.hypot(nd.x-(ps.x+po.x)/2,nd.y-(ps.y+po.y)/2)<.3*d))continue;
        if(!ink(ps,po))continue;const a=node(ls),b=node(lo);if(a!==b){G.adj[a].add(b);G.adj[b].add(a)}}}}
  // the mapping with the fewest missing bonds wins: allow one more missing bond only when none is found
  // H written above or below N, O or S (NH with the H underneath) belongs to that label
  {const nodeLabs=new Set();G.nodes.forEach((nd,i)=>{if(G.alive[i]&&nd.lab)nodeLabs.add(nd.lab)});
    G.nodes.forEach((nd,i)=>{if(!G.alive[i]||nd.kind!=='label'||!nd.lab||!/^[NOS]$/.test(nd.text||''))return;const bb=nd.lab.boxes[0];
      const h=t.labels.find(l=>!nodeLabs.has(l)&&/^H[23]?$/.test(l.text)&&Math.abs(l.boxes[0].x+l.boxes[0].w/2-bb.x-bb.w/2)<.4*t.cap&&Math.max(l.boxes[0].y-(bb.y+bb.h),bb.y-(l.boxes[0].y+l.boxes[0].h))<.5*t.cap);
      if(h){nd.text+=h.text;nd.hpos=h.boxes[0].y<bb.y?'above':'below';nodeLabs.add(h)}})}
  // a group written above or below an N without a line to it (Ac over the N of an indoline) is its substituent
  // (the connection has no line, so it is not checked against ink)
  const stackEdge=new Set();
  G.nodes.forEach((nd,i)=>{if(G.alive[i]&&nd.stackOn!==undefined)stackEdge.add(ekey(i,nd.stackOn))});
  {const taken=new Set();G.nodes.forEach((nd,i)=>{if(G.alive[i]&&nd.lab)taken.add(nd.lab)});const cap=t.cap;
    const box=l=>{const x0=Math.min(...l.boxes.map(b=>b.x)),x1=Math.max(...l.boxes.map(b=>b.x+b.w)),y0=Math.min(...l.boxes.map(b=>b.y)),y1=Math.max(...l.boxes.map(b=>b.y+b.h));return {x0,x1,y0,y1}};
    G.nodes.forEach((nd,i)=>{if(!G.alive[i]||nd.kind!=='label'||nd.text!=='N'||!nd.lab||G.adj[i].size<2)return;const n=box(nd.lab),cx=(n.x0+n.x1)/2;
      const o=t.labels.find(l=>{if(taken.has(l)||!TRACE_GROUPS[labelFix(l.text)])return false;const b=box(l);
        // (centred on the N, or set with its first or last letter under it: N over SEM)
        return (Math.abs((b.x0+b.x1)/2-cx)<.6*cap||cx>b.x0-.1*cap&&cx<b.x1+.1*cap&&Math.min(Math.abs(cx-b.x0),Math.abs(b.x1-cx))<.7*cap)&&Math.max(b.y0-n.y1,n.y0-b.y1)<.5*cap&&Math.max(b.y0-n.y1,n.y0-b.y1)>-.2*cap});
      // (a methyl set at a corner of the N)
      if(!o){const m=t.labels.filter(l=>{const b=box(l);return !taken.has(l)&&/^(Me|CH3)$/.test(labelFix(l.text))&&atCorner({x:n.x0,y:n.y0,w:n.x1-n.x0,h:n.y1-n.y0},{x:b.x0,y:b.y0,w:b.x1-b.x0,h:b.y1-b.y0},cap)});if(m.length!==1)return;
        const c=m[0].boxes[0],k=G.nodes.push({x:c.x+c.w/2,y:c.y+c.h/2,kind:'label',text:labelFix(m[0].text),lab:m[0],corner:true})-1;G.adj.push(new Set([i]));G.alive.push(true);G.adj[i].add(k);taken.add(m[0]);stackEdge.add(ekey(i,k));return}
      const b=box(o),k=G.nodes.push({x:(b.x0+b.x1)/2,y:(b.y0+b.y1)/2,kind:'label',text:labelFix(o.text),lab:o})-1;
      G.adj.push(new Set([i]));G.alive.push(true);G.adj[i].add(k);taken.add(o);stackEdge.add(ekey(i,k))})
    // a nitrogen of a ring or chain written in one label with its group (NBoc, NSO2Ph, PhO2SN) is that N and the group beside it
    G.nodes.forEach((nd,i)=>{if(!G.alive[i]||nd.kind!=='label'||!nd.lab||G.adj[i].size<2)return;const text=labelFix(nd.text||''),q=nSub(text);if(!q||q.count!==1||q.el)return;
      const left=/N$/.test(text)&&!/^N/.test(text),bs=nd.lab.boxes.slice().sort((x,y)=>x.x-y.x);if(bs.length<2)return;
      const b=left?bs[bs.length-1]:bs[0],c=left?bs[bs.length-2]:bs[1],name=left?text.slice(0,-1):text.slice(1);if(!q.gen&&!TRACE_GROUPS[q.name]&&!labelFormula(name))return;
      const k=G.nodes.push({x:c.x+c.w/2,y:b.y+b.h/2,kind:'label',text:name,side:true})-1;
      G.nodes[i]={...nd,x:b.x+b.w/2,y:b.y+b.h/2,text:'N',el:'N'};G.adj.push(new Set([i]));G.alive.push(true);G.adj[i].add(k);stackEdge.add(ekey(i,k))})}
  const {linear,gm}=linearAlkynes(g);
  // (tried as drawn first: an alkyne drawn with its own bends keeps its points)
  const exact=gg=>{let res=null;for(let b=0;b<=3&&!res;b++)res=mapAtoms(gg,G,b,1500);return res};
  const looser=gg=>{let res=null;
  // a few terminal atoms missing from the drawing (a label not read): the rest keeps its drawn place;
  // tried before the relaxed H count, so that OH and =O of an acid are not exchanged to cover a missing label
  for(let b=1;b<=3&&!res;b++)res=mapAtoms(gg,G,b,1000,false,2);
  // the H written in a label may be lost in reading (OH read as O): the element alone
  for(let b=0;b<=2&&!res;b++)res=mapAtoms(gg,G,b,1000,true);
  for(let b=1;b<=3&&!res;b++)res=mapAtoms(gg,G,b,1000,true,2);return res};
  // an in-line alkyne matched exactly comes before a reading with missing atoms (its sp carbons are not missing)
  poseGhosts=0;let res=exact(g),lin=[];
  if(!res&&linear.length){res=exact(gm);if(res)lin=linear}
  if(!res)res=builtMapping(r,t,g,G);
  if(!res)res=looser(g);
  if(!res&&linear.length){res=looser(gm);if(res)lin=linear}
  if(!res)return (poseWhy="p4",null);
  let {f,covered,ghost}=res;const N=G.nodes;poseGhosts=ghost.size;
  if(sigma){f=new Map([...f].map(([a,i])=>[sigma.indexOf(a),i]).filter(([a])=>a>=0));covered=new Map([...covered].map(([a,v])=>[sigma.indexOf(a),v]).filter(([a])=>a>=0));ghost=new Set([...ghost].map(a=>sigma.indexOf(a)).filter(a=>a>=0));lin=lin.map(q=>q.map(a=>sigma.indexOf(a))).filter(q=>q.every(a=>a>=0))}
  // a methyl missing from the reading whose "Me" stands alone next to its neighbour (the line to it, often a faint hash,
  // was not read): the label is its drawn place, so that the label and the bond style follow the drawing
  // (the line to such a methyl was not read, so it is left out of the ink check below)
  const unread=new Set();
  if(ghost.size){const used=new Set(f.values()),labNodeOf=new Map();N.forEach((nd,i)=>{if(nd.lab&&G.alive[i])labNodeOf.set(nd.lab,i)});
    // a label is free when no node holds it, or when its node (with at most a stub of the line) is not part of the match
    const free=l=>!labNodeOf.has(l)||!used.has(labNodeOf.get(l))&&N[labNodeOf.get(l)].kind==='label';
    for(const a of [...ghost]){if(g.types[a]!=='C'||g.adj[a].length!==1)continue;const nb=g.adj[a][0];if(ghost.has(nb)||covered.has(nb)||!f.has(nb))continue;
      const P=N[f.get(nb)];let best=null,bd=Infinity;
      for(const l of t.labels){if(!free(l)||l.text!=='Me')continue;const b=l.boxes,x0=Math.min(...b.map(q=>q.x)),x1=Math.max(...b.map(q=>q.x+q.w)),
        y0=Math.min(...b.map(q=>q.y)),y1=Math.max(...b.map(q=>q.y+q.h)),x=(x0+x1)/2,y=(y0+y1)/2,d=Math.hypot(x-P.x,y-P.y);
        if(d>.5*G.L&&d<1.8*G.L&&d<bd){bd=d;best={l,x,y}}}
      if(best){let k=labNodeOf.get(best.l);if(k===undefined){k=N.push({x:best.x,y:best.y,kind:'label',text:'Me',lab:best.l})-1;G.adj.push(new Set());G.alive.push(true);labNodeOf.set(best.l,k)}
        f.set(a,k);used.add(k);ghost.delete(a);unread.add(a)}}
    // (an O of a group cut off beyond it, whose hashed bond was read as a row of dashes only: its letter stands at the end of the row)
    for(const a of [...ghost]){if(g.types[a]!=='O'||g.adj[a].length!==2)continue;const on=g.adj[a].filter(b=>f.has(b)&&!covered.has(b)&&!ghost.has(b)),off=g.adj[a].filter(b=>ghost.has(b));if(on.length!==1||off.length!==1||g.types[off[0]]!=='R')continue;
      const P=N[f.get(on[0])],near=(p,q,r)=>Math.hypot(p.x-q.x,p.y-q.y)<r,hit=t.labels.filter(l=>l.text==='O'&&free(l)&&labNodeOf.has(l)).filter(l=>{const Q=N[labNodeOf.get(l)];return hashBonds(t,G.L).some(h=>h.blobs.length>2&&[[h.narrow,h.wide],[h.wide,h.narrow]].some(([p,q])=>near(p,P,.45*G.L)&&near(q,Q,.8*G.L)))});
      if(hit.length===1){const k=labNodeOf.get(hit[0]);f.set(a,k);used.add(k);ghost.delete(a);unread.add(a)}}
    // (an attachment point whose bond is traced: the end of that line is its place)
    if(typeof GENERIC!=='undefined')for(const a of [...ghost]){if(g.types[a]!=='R'||g.adj[a].length!==1||!f.has(g.adj[a][0])||covered.has(g.adj[a][0]))continue;
      const k=+(g.l[4+a]||'').slice(34).trim().split(/\s+/)[9];if(GENERIC.get(k)!==ATTACH)continue;
      const i=f.get(g.adj[a][0]),to=[...G.adj[i]].filter(j=>G.alive[j]&&!used.has(j)&&N[j].kind==='pt');if(to.length!==1)continue;const d=Math.hypot(N[to[0]].x-N[i].x,N[to[0]].y-N[i].y);
      // (not the end of a wave that crosses the bond: its line leaves the ink)
      let on=0;for(let q=1;q<20;q++){const x=Math.round(N[i].x+(N[to[0]].x-N[i].x)*q/20),y=Math.round(N[i].y+(N[to[0]].y-N[i].y)*q/20);if(t.weak[y*t.W+x])on++}
      if(N[i].kind==='pt'&&on<17)continue;
      if(d>.6*G.L&&d<1.4*G.L){f.set(a,to[0]);used.add(to[0]);ghost.delete(a);unread.add(a)}}
    poseGhosts=ghost.size}
  // an in-line alkyne whose outer atom is missing from the drawing has no line to place its sp carbons on
  if(lin.some(r=>ghost.has(r[0])||ghost.has(r[r.length-1])))return (poseWhy='p4',null);
  // the drawn place of a run's outer atom (a label group in place of the atom: the label)
  const endAt=a=>N[covered.has(a)?covered.get(a):f.get(a)];
  // ghost atoms are left out of the drawn checks, like the atoms of a label group
  const skipped=new Map(covered);for(const a of ghost)skipped.set(a,-1);for(const q of lin)for(const x of q.slice(1,-1))skipped.set(x,-1)
  // the structure must account for every connected part of the drawing, not only a piece of it
  const usedNodes=new Set(f.values());
  // parts of the drawing that touch the structure (captions and arrows elsewhere are ignored)
  const reach=new Set(usedNodes),stack=[...usedNodes];
  while(stack.length){const i=stack.pop();for(const j of G.adj[i])if(G.alive[j]&&!reach.has(j)){reach.add(j);stack.push(j)}}
  // hydrogens drawn as "H" labels on a structure atom (chairs show the axial H) are kept as explicit H atoms
  const atomOf=new Map();for(const [a,i] of f)if(!covered.has(a))atomOf.set(i,a);
  const hs=[...reach].filter(i=>!usedNodes.has(i)&&N[i].kind==='label'&&N[i].text==='H'&&G.adj[i].size===1&&atomOf.has([...G.adj[i]][0]))
    .map(i=>({node:i,atom:atomOf.get([...G.adj[i]][0])})).filter(h=>g.types[h.atom]!=='H');
  // a hash drawn from a carbon of three heavy neighbours to an end with no letter (the H of a ring fusion, its letter
  // left out) is that H, as drawn: the configuration is shown where the drawing shows it, not on a ring bond
  for(const i of reach){if(usedNodes.has(i)||N[i].kind==='label'||G.adj[i].size!==1)continue;const nb=[...G.adj[i]][0],a=atomOf.get(nb);
    if(a===undefined||g.types[a]!=='C'||g.adj[a].length!==3||hs.some(h=>h.atom===a))continue;const e=hashEdge.get(ekey(i,nb));
    // (not the hashed bond to a neighbour of the structure, which lies further on in the same direction)
    if(g.adj[a].some(b=>f.has(b)&&f.get(b)!==i&&tangle(N[i],N[nb],N[f.get(b)])<20))continue;
    if(e&&e.from===nb&&!e.flat)hs.push({node:i,atom:a})}
  // the wavy line drawn across the bond at an attachment point (an R atom written as *) is no part of the structure
  const attachAt=[];if(typeof GENERIC!=='undefined')g.types.forEach((ty,a)=>{if(ty!=='R'||!f.has(a)||covered.has(a))return;
    const k=+(g.l[4+a]||'').slice(34).trim().split(/\s+/)[9];if(GENERIC.get(k)===ATTACH)attachAt.push(N[f.get(a)])});
  // (an attachment point missing from the match: the rest of its bond and the wavy line, reached from its neighbour
  // through points of no other atom)
  const loose=new Set();let cutEnds=0;if(typeof GENERIC!=='undefined')for(const a of ghost){if(g.types[a]!=='R'||g.adj[a].length!==1||!f.has(g.adj[a][0]))continue;
    const k=+(g.l[4+a]||'').slice(34).trim().split(/\s+/)[9];if(GENERIC.get(k)!==ATTACH)continue;
    const P=N[f.get(g.adj[a][0])],st=[f.get(g.adj[a][0])],seen=new Set(st);
    while(st.length){const i=st.pop();for(const j of G.adj[i])if(G.alive[j]&&!seen.has(j)&&!usedNodes.has(j)&&N[j].kind!=='label'&&Math.hypot(N[j].x-P.x,N[j].y-P.y)<1.6*G.L){seen.add(j);loose.add(j);st.push(j)}}
    if(seen.size>1)cutEnds++}
  const hsNodes=new Set(hs.map(h=>h.node)),acrossAttach=i=>loose.has(i)||attachAt.some(P=>Math.hypot(N[i].x-P.x,N[i].y-P.y)<.8*G.L);
  const extra=[...reach].filter(i=>!usedNodes.has(i)&&!hsNodes.has(i)&&!acrossAttach(i)).length;
  // a line drawn between two atoms that the structure does not join (a ring left open by the reading): not the whole drawing
  {const at=new Map();for(const [x,i] of f)if(!covered.has(x))at.set(i,x);
    // (through the atoms in line of an alkyne or an allene one line runs from end to end)
    const sp=a=>g.adj[a].length===2&&(o=>o.includes(3)||o[0]===2&&o[1]===2)(g.bonds.flatMap(([u,v],k)=>u===a||v===a?[g.order?.[k]||1]:[])),
      inLine=(x,y)=>{const q=[x],seen=new Set(q);for(const u of q)for(const v of g.adj[u]){if(seen.has(v))continue;if(v===y&&u!==x)return true;if(sp(v)){seen.add(v);q.push(v)}}return false};
    for(const [i,x] of at)for(const j of G.adj[i]){const y=at.get(j);if(y===undefined||y<=x||g.adj[x].includes(y)||N[i].kind!=='pt'||N[j].kind!=='pt'||tdist(N[i],N[j])<.5*G.L||inLine(x,y))continue;poseGhosts++}}
  // (a clear corner left over on the way between two bonded atoms is a CH2 the structure does not have)
  {const at=new Map([...f].map(([a,i])=>[i,a])),far=(u,v)=>Math.hypot(N[u].x-N[v].x,N[u].y-N[v].y);
    for(const i of reach){if(usedNodes.has(i)||hsNodes.has(i)||acrossAttach(i)||N[i].kind!=='pt'||G.adj[i].size!==2)continue;const [u,v]=[...G.adj[i]],a=at.get(u),b=at.get(v);
      if(a===undefined||b===undefined||!g.adj[a].includes(b)||far(u,i)<.6*G.L||far(v,i)<.6*G.L)continue;
      const c=((N[u].x-N[i].x)*(N[v].x-N[i].x)+(N[u].y-N[i].y)*(N[v].y-N[i].y))/far(u,i)/far(v,i);if(c>Math.cos(162*Math.PI/180))return (poseWhy='p5',null)}}
  poseExtra=extra;if(extra>Math.max(2,.1*n))return (poseWhy='p5',null);
  // (an oxygen placed at a sign in a circle: ink at the middle, and paper round it before the circle)
  for(const [a,i] of f){const l=N[i]?.lab;if(g.types[a]!=='O'||!l||l.text!=='O'||l.boxes.length!==1)continue;const b=l.boxes[0],cx=Math.round(b.x+b.w/2),cy=Math.round(b.y+b.h/2),ink=(x,y)=>t.weak[y*t.W+x];if(!ink(cx,cy))continue;
    const gap=(dx,dy)=>{let q=0,seen=0;const e=.5*Math.max(b.w,b.h)+1;while(q<e&&ink(cx+dx*q,cy+dy*q))q++;while(q<e&&!ink(cx+dx*q,cy+dy*q)){q++;seen++}return seen>=2&&q<e};
    if([[0,1],[0,-1],[1,0],[-1,0]].every(([x,y])=>gap(x,y)))return (poseWhy='p15',null)}
  // the drawn H atoms join the structure before the bond styles are read, so that a wedge or a hash to H is kept as drawn
  hs.forEach((h,i)=>{const k=g.types.length;g.types.push('H');g.adj.push([h.atom]);g.adj[h.atom].push(k);g.bonds.push([h.atom,k]);f.set(k,h.node)});
  // (a metal drawn at the middle of a ring that the structure does not have)
  if((G.ovals||[]).filter(o=>o.hub!==null).length!==g.types.filter(x=>x==='No').length&&G.ovals?.some(o=>o.hub!==null))return (poseWhy='hub',null);
  // (an H of the drawing beside an atom, whose bond was not read: the drawn structure lacks it)
  {const used=new Set(f.values()),held=[...used].map(i=>N[i]?.lab).filter(Boolean);for(const l of t.labels){if(l.text!=='H'||l.boxes.length!==1)continue;const b=l.boxes[0],c={x:b.x+b.w/2,y:b.y+b.h/2};
    // (the H of a word below the structure: other letters follow in its row)
    if(t.labels.some(o=>!held.includes(o)&&endOfWord(l,o,t.cap)))continue;
    if(t.labels.some(o=>o!==l&&o.boxes.some(q=>Math.abs(q.y+q.h/2-c.y)<.3*t.cap&&Math.max(q.x-b.x-b.w,b.x-q.x-q.w)<.5*t.cap&&(o.boxes.length>1||q.h>.8*b.h))))continue;
    if(held.some(o=>o.boxes.some(q=>Math.hypot(Math.max(q.x-c.x,0,c.x-q.x-q.w),Math.max(q.y-c.y,0,c.y-q.y-q.h))<.9*t.cap))||[...used].some(i=>N[i]?.kind==='label'&&Math.hypot(N[i].x-c.x,N[i].y-c.y)<1.2*t.cap)||![...used].some(i=>N[i]?.kind==='pt'&&tdist(N[i],c)<1.3*G.L))continue;poseGhosts++}}
  const drawn=bondStyles(t,g,f,skipped,N,G.L,poseFine),sure=drawn.sure||new Set(),metalBold=[];
  // (where a repeat bracket crosses the bond of a flat atom, C(=O) in ...CO]n-OMe, the line was drawn through anew: no wedge)
  if(t.brk)g.bonds.forEach(([p,q],k)=>{const e=drawn.get(k),A=N[f.get(p)],B=N[f.get(q)];if(!e||!A||!B||!g.bonds.some(([u,v],j)=>j!==k&&(g.order?.[j]||1)===2&&[u,v].some(x=>x===p||x===q)))return;
    const l=tdist(A,B)||1;if(t.brk.some(b=>[b.open,b.close].some(({C})=>{const u=((C.x-A.x)*(B.x-A.x)+(C.y-A.y)*(B.y-A.y))/l/l;return u>0&&u<1&&Math.abs((C.x-A.x)*(B.y-A.y)-(C.y-A.y)*(B.x-A.x))/l<.15*G.L})))drawn.delete(k)});
  // the wedges and hashed bonds of a metal show the depth of the complex: kept for the drawing (added to persp below)
  const metalStyle=[],metalBond=new Set();
  const depth=depthBonds(t,G,g,f);for(const [k,d] of depth){const e=drawn.get(k),[a,b]=g.bonds[k];drawn.delete(k);if(!d){if(e?.kind==='hash'&&e.narrow!==undefined&&[a,b].some(v=>N[f.get(v)].kind==='label'))metalStyle.push([e.narrow,e.narrow===a?b:a,'hash'])}
    else if(d.kind==='bold')metalBold.push([a,b]);else metalStyle.push([d.narrow,d.narrow===a?b:a,'wedge'])}
  g.bonds.forEach(([a,b],k)=>{const p=f.get(a),q=f.get(b),e=(G.metals||[]).find(e=>e.m===p&&e.x===q||e.m===q&&e.x===p);if(!e)return;drawn.delete(k);metalBond.add(k);
    if(e.kind==='dash')(t.dashLines??=[]).push({A:e.seg[0],B:e.seg[1]});
    else if(e.kind!=='line'){const from=e.narrow===p?a:b;metalStyle.push([from,from===a?b:a,e.kind])}});
  // (a longer one, traced as a line like any other bond)
  g.bonds.forEach(([a,b],k)=>{const e=drawn.get(k);if(!e||metalBond.has(k)||!/^(wedge|hash)$/.test(e.kind)||e.narrow===undefined||!TRACE_METAL.test(g.types[a])&&!TRACE_METAL.test(g.types[b]))return;
    drawn.delete(k);metalStyle.push([e.narrow,e.narrow===a?b:a,e.kind])});
  // (the methyl of an N, P, S or O bound to a metal: such an atom has no configuration of its own in the structure, its wedge is kept as drawn)
  g.bonds.forEach(([a,b],k)=>{const e=drawn.get(k);if(!e||!/^(wedge|hash)$/.test(e.kind)||e.narrow===undefined||(g.order?.[k]||1)!==1)return;const n=e.narrow,o=n===a?b:a;
    if(!/^(N|P|S|Se|O|As)$/.test(g.types[n])||g.types[o]!=='C'||g.adj[o].length!==1||!g.adj[n].some(m=>TRACE_METAL.test(g.types[m])))return;drawn.delete(k);metalStyle.push([n,o,e.kind])});
  g.bonds.forEach(([a,b],k)=>{if(covered.has(a)||covered.has(b))return;const na=f.get(a),nb=f.get(b);if(na===undefined||nb===undefined)return;
    const e=hashEdge.get(ekey(na,nb));if(e)drawn.set(k,{kind:'hash',narrow:e.from===na?a:b,...(e.flat?{flat:true}:{})})});
  // (such a hashed bond of a complex shows its depth only; the lines to and from the middle of a ring were taken out of the ink)
  for(const k of depth.keys())if(drawn.get(k)?.kind==='hash'){const [a,b]=g.bonds[k],n=drawn.get(k).narrow;drawn.delete(k);metalBond.add(k);if(!metalStyle.some(([x,y])=>x===a&&y===b||x===b&&y===a))metalStyle.push([n,n===a?b:a,'hash'])}
  g.bonds.forEach(([a,b],k)=>{if([a,b].some(v=>N[f.get(v)]?.middle&&G.ovals?.some(o=>o.hub===f.get(v))))metalBond.add(k)});
  // a bond whose ink swings along its full length is wavy, also where a blurred picture lets its swings look like dashes
  g.bonds.forEach(([a,b],k)=>{const na=f.get(a),nb=f.get(b);if((G.waves||[]).some(([v,w])=>v===na&&w===nb||v===nb&&w===na))drawn.set(k,{kind:'wavy'})});
  // every drawn bond must lie on ink (hashed wedges are dashes)
  const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<t.W&&Y<t.H&&t.weak[Y*t.W+X])return true}return false};
  let total=0,onInk=0,noMethyl=false;
  const onLine=(a,b)=>{
    let A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||A===B)return;
    // (a short bond to a letter close by ends well before the letter)
    if(A.short?.has(f.get(b)))A={...A.tips.get(f.get(b)),kind:'tip'};else if(B.short?.has(f.get(a)))B={...B.tips.get(f.get(a)),kind:'tip'};
    // a bond to a long label (FmocHN) leaves it at the letter nearest the other end
    const letter=(P,Q)=>{if(P.kind!=='label'||!P.lab||P.lab.boxes.length<3)return P;
      const c=P.lab.boxes.map(q=>({x:q.x+q.w/2,y:q.y+q.h/2})).reduce((u,v)=>Math.hypot(v.x-Q.x,v.y-Q.y)<Math.hypot(u.x-Q.x,u.y-Q.y)?v:u);return {...P,x:c.x,y:c.y}};
    [A,B]=[letter(A,B),letter(B,A)];
    const s0=A.kind==='label'?.4:.15,s1=B.kind==='label'?.6:.85;if(s1<=s0)return;
    // a double bond drawn centred has no ink on its axis, and a bond to a label points at the letter's edge, not its
    // centre: those are also found a little to either side
    const bi=g.bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a),side=(g.order?.[bi]||1)===2||A.kind==='label'||B.kind==='label';
    const l=Math.hypot(B.x-A.x,B.y-A.y),px=-(B.y-A.y)/l,py=(B.x-A.x)/l,offs=side?[0,.05,-.05,.1,-.1].map(v=>v*G.L):[0];
    let on=0,k=0;for(let i=0;i<=6;i++){const u=s0+(s1-s0)*i/6,x=A.x+(B.x-A.x)*u,y=A.y+(B.y-A.y)*u;k++;if(offs.some(o=>ink(x+px*o,y+py*o)))on++}
    // (a line of the drawing with a piece missing in the middle)
    total++;if(on/k>=.6||on/k>=.28&&A.kind==='pt'&&B.kind==='pt'&&G.adj[f.get(a)].has(f.get(b))&&G.adj[f.get(a)].size!==1&&G.adj[f.get(b)].size!==1)onInk++;
    // (a methyl group of the structure with hardly any ink on its bond: it is not in the drawing)
    else if(on/k<.45&&[[a,A],[b,B]].some(([v,P])=>g.adj[v].length===1&&g.types[v]==='C'&&P.kind==='pt'))noMethyl=true};
  g.bonds.forEach(([a,b],bi)=>{if(!skipped.has(a)&&!skipped.has(b)&&!unread.has(a)&&!unread.has(b)&&!['hash','wavy'].includes(drawn.get(bi)?.kind)&&!stackEdge.has(ekey(f.get(a),f.get(b)))&&!metalBond.has(bi))onLine(a,b)});
  // an alkyne run drawn in line: the line between its two outer neighbours
  for(const run of lin){const p=run[0],q=run[run.length-1];if(!skipped.has(p)&&!skipped.has(q))onLine(p,q)}
  if(!total||onInk/total<.85||noMethyl)return (poseWhy='p6',null);
  // a double bond of the structure whose second line is not in the drawing: a single line with nothing at all beside it over the
  // middle of the bond, where the second lines of other double bonds show
  {const val=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?Math.max(t.dark?t.dark[y*t.W+x]:0,t.weak[y*t.W+x]?255:0):0};
    // the double bonds and the bonds between them (a benzene ring is drawn in one of two ways), piece by piece
    const sp2=new Set();g.bonds.forEach(([a,b],k)=>{if(g.order?.[k]===2){sp2.add(a);sp2.add(b)}});const own=new Map([...sp2].map(v=>[v,v])),root=v=>own.get(v)===v?v:root(own.get(v)),state=new Map();
    let other=0;g.bonds.forEach(([a,b],k)=>{const both=sp2.has(a)&&sp2.has(b),A=N[f.get(a)],B=N[f.get(b)];if(both){own.set(root(a),root(b));state.set(k,'?')}
      if(skipped.has(a)||skipped.has(b)||unread.has(a)||unread.has(b)||metalBond.has(k)||drawn.has(k)||A?.kind!=='pt'||B?.kind!=='pt'||A===B)return;
      const l=tdist(A,B);if(l<.6*G.L||l>1.6*G.L||l<26||!G.adj[f.get(a)].has(f.get(b)))return;const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l;
      // of each side: over how much of the middle of the bond a mark stands apart from the line
      const seen=[1,-1].map(h=>{let n=0,all=0;for(let u=.35;u<=.651;u+=.05){all++;const X=A.x+(B.x-A.x)*u,Y=A.y+(B.y-A.y)*u;let q=0,top=-1;for(let e=-.08*G.L;e<=.08*G.L;e++){const v=val(X-uy*h*e,Y+ux*h*e);if(v>top){top=v;q=e}}while(q<.14*G.L&&val(X-uy*h*q,Y+ux*h*q)>40)q++;for(let gap=false,low=255;q<.36*G.L;q++){const v=val(X-uy*h*q,Y+ux*h*q);if(v<low){low=v}else if(v>low+30){gap=true}if(gap){n++;break}}}return n/all});
      // (a thick or blurred line: the two may have run together)
      let wide=0;for(const u of [.4,.5,.6]){const X=A.x+(B.x-A.x)*u,Y=A.y+(B.y-A.y)*u;let w=0;for(let q=-Math.round(.3*G.L);q<=.3*G.L;q++)if(val(X-uy*q,Y+ux*q)>40)w++;wide=Math.max(wide,w)}
      if(!both){if(Math.max(...seen)>=.5)other++}else if(Math.max(...seen)>=.5)state.set(k,'2');else if(Math.max(...seen)===0&&wide<.16*G.L)state.set(k,'1')});
    const sum=new Map();let shown=0;for(const [k,x] of state){const r=root(g.bonds[k][0]),e=sum.get(r)||{need:0,may:0};if(g.order[k]===2)e.need++;if(x!=='1')e.may++;if(x==='2')shown++;sum.set(r,e)}
    if(shown>=2&&[...sum.values()].some(e=>e.may<e.need)){poseFew=[...sum.values()].reduce((n,e)=>n+e.may-e.need,other)<0;return (poseWhy='p16',null)}}
  // the drawn bond length; a drawing made only of in-line alkyne runs has no other bond, so each run gives its line over its bond count
  const runLen=lin.map(r=>{const P=endAt(r[0]),Q=endAt(r[r.length-1]);return Math.hypot(P.x-Q.x,P.y-Q.y)/(r.length-1)}),
    inRun=new Set(lin.flatMap(r=>r.slice(1,-1)));
  const plainBond=g.bonds.some(([a,b])=>!skipped.has(a)&&!skipped.has(b)&&!inRun.has(a)&&!inRun.has(b)&&!covered.has(a)&&!covered.has(b));
  const unit=!plainBond&&runLen.length?runLen.sort((x,y)=>x-y)[runLen.length>>1]:G.L,toMol=p=>[p.x*1.5/unit,-p.y*1.5/unit];
  const old=g.points.map(([x,y])=>[x,-y]),pts=old.map(p=>p.slice());
  for(let a=0;a<n;a++)if(!skipped.has(a)){const p=toMol(N[f.get(a)]);pts[a]=p}
  for(const run of lin){const P=toMol(endAt(run[0])),Q=toMol(endAt(run[run.length-1])),k=run.length-1;run.slice(1,-1).forEach((x,i)=>{const u=(i+1)/k;pts[x]=[P[0]+(Q[0]-P[0])*u,P[1]+(Q[1]-P[1])*u]})}
  // groups drawn as labels: lay out their atoms from the template, along the bond to the label
  // (the usual bond length of this drawing: the bonds between atoms drawn as lines)
  const bondLen=(()=>{const v=g.bonds.filter(([a,b])=>a<n&&b<n&&!skipped.has(a)&&!skipped.has(b)&&N[f.get(a)]?.kind!=='label'&&N[f.get(b)]?.kind!=='label')
    .map(([a,b])=>Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])).sort((x,y)=>x-y);return v.length?v[v.length>>1]:1.5})();
  const heads=new Map(),drawnGroups=[];
  for(const [x] of covered){const head=[...f.keys()].find(a=>!covered.has(a)&&f.get(a)===covered.get(x));if(!heads.has(head))heads.set(head,[]);heads.get(head).push(x)}
  for(const [head,atoms] of heads){
    const p=g.adj[head].find(b=>!atoms.includes(b)&&!covered.has(b));if(p===undefined)return (poseWhy='p7',null);
    // the label one bond length from its neighbour (the letter it was placed on, B of Boc or F of FmocO, is not where the
    // bond ends), along the drawn bond, and straight out of a ring when drawn within 45 degrees of that (a bond drawn upright stays upright)
    // (not a label set on its N without a line, Ac above N: it stays where it was drawn)
    if(g.adj[head].filter(b=>!atoms.includes(b)).length<2&&(N[f.get(p)]?.kind!=='label'||/^[A-Z][a-z]?H?$/.test(N[f.get(p)].text||''))&&!skipped.has(p)&&!stackEdge.has(ekey(f.get(p),f.get(head)))){
      // (the bond runs to the nearest full-size letter: the T of TBS below its O, not the B in the middle)
      {const P=N[f.get(p)],H=N[f.get(head)],bx=(H.lab?.boxes||[]).filter(b=>b.h>.75*t.cap);
        if(bx.length>1&&Math.max(...bx.map(b=>b.y))-Math.min(...bx.map(b=>b.y))<.4*t.cap){const c=bx.map(b=>({x:b.x+b.w/2,y:b.y+b.h/2})).reduce((u,v)=>Math.hypot(v.x-P.x,v.y-P.y)<Math.hypot(u.x-P.x,u.y-P.y)?v:u);
          if(Math.hypot(c.x-P.x,c.y-P.y)>.3*G.L)pts[head]=toMol(c)}}
      let dx=pts[head][0]-pts[p][0],dy=pts[head][1]-pts[p][1];const d=Math.hypot(dx,dy);
      if(d){dx/=d;dy/=d;
        const inRing=q=>{const seen=new Set([p]),todo=[q];while(todo.length){const x=todo.pop();if(seen.has(x))continue;seen.add(x);
          for(const y of g.adj[x])if(y===p&&x!==q)return true;else if(!seen.has(y)&&y<n)todo.push(y)}return false};
        // (a bond that leaves a chair is set to one of its two directions later, whichever it was drawn along)
        const onChair=([u,v])=>{for(const x of g.adj[u])if(x!==p&&x<n)for(const y of g.adj[x])if(y!==u&&y!==p&&y<n)for(const z of g.adj[y])if(z!==x&&z!==p&&z!==u&&z<n&&g.adj[z].includes(v)){const q=[p,u,x,y,z,v];
          if(new Set(q).size===6&&q.every(a=>f.has(a))&&!g.bonds.some(([a,b],k)=>(g.order?.[k]||1)>1&&q.includes(a)&&q.includes(b))&&fitChair(q.map(a=>pts[a])))return true}return false};
        let aslant=false;
        const rn=g.adj[p].filter(q=>q!==head&&q<n&&inRing(q));
        if(rn.length===2&&g.adj[p].filter(q=>q<n).length===3){let bx=0,by=0;
          for(const q of rn){const ex=pts[q][0]-pts[p][0],ey=pts[q][1]-pts[p][1],el=Math.hypot(ex,ey)||1;bx-=ex/el;by-=ey/el}
          // (a ring seen at an angle has no straight way out: the bond stays as drawn)
          const [u,v]=rn.map(q=>Math.atan2(pts[q][1]-pts[p][1],pts[q][0]-pts[p][0])),open=Math.abs(Math.atan2(Math.sin(u-v),Math.cos(u-v)))*180/Math.PI;
          aslant=open>=138;
          const bl=Math.hypot(bx,by);if(open<138&&bl>.1&&(bx*dx+by*dy)/bl>Math.cos(45*Math.PI/180)&&Math.abs(dx)>.05&&!onChair(rn)){dx=bx/bl;dy=by/bl}}
        // (at a ring atom, no longer than its ring bonds: those of a chair are drawn short)
        const ringLen=rn.length?rn.reduce((t,q)=>t+Math.hypot(pts[q][0]-pts[p][0],pts[q][1]-pts[p][1]),0)/rn.length:Infinity,len=depth.size&&N[f.get(p)].kind==='label'||aslant&&d>1.2*bondLen&&d<1.8*bondLen?d:Math.min(bondLen,ringLen);
        // (a label drawn beside another bond is not brought nearer to that bond)
        const at=q=>[pts[p][0]+q*dx,pts[p][1]+q*dy],close=(P,U,V)=>{const x=V[0]-U[0],y=V[1]-U[1],t=Math.max(0,Math.min(1,((P[0]-U[0])*x+(P[1]-U[1])*y)/(x*x+y*y||1)));return Math.hypot(P[0]-U[0]-t*x,P[1]-U[1]-t*y)},own=new Set(atoms);
        const far=d>1.1*len&&d<1.8*bondLen&&g.bonds.some(([u,v])=>![u,v].some(x=>x===p||x===head||own.has(x)||covered.has(x)||!pts[x])&&close(at(len),pts[u],pts[v])<.35*bondLen&&close(at(d),pts[u],pts[v])>close(at(len),pts[u],pts[v]));
        pts[head]=at(far?d:len)}}
    // a group set on its N without a line (Ac above N): close enough that the bond is hidden between the two labels, as drawn
    // (ChemDraw stops the line at each label, so the bond shows nothing when the letters nearly touch)
    // (straight above or below it: the group's first letter, where its bond ends, stands on the N)
    else if(stackEdge.has(ekey(f.get(p),f.get(head)))&&!N[f.get(head)].corner){const dy=pts[head][1]-pts[p][1];if(N[f.get(head)].side)pts[head]=[pts[p][0]+Math.sign(pts[head][0]-pts[p][0])*.48*bondLen,pts[p][1]];else if(dy)pts[head]=[pts[p][0],pts[p][1]+Math.sign(dy)*.58*bondLen]}
    // a group written as a label in the drawing (HOH2C, CO2Me) keeps that text
    // (an abbreviation of the structure that covers only part of the label, OMe in OMOM, does not replace it;
    // a lowercase o read before capitals is the letter O: oPMB is OPMB)
    // (an abbreviation of the same atoms keeps its place and takes the drawn text: CH3O in place of MeO)
    // (a Pr or Bu whose i- or t- was not read is written as the structure has it: i-PrO2C for an isopropyl ester, never PrO2C)
    {const grp=[head,...atoms],methyls=a=>g.adj[a].filter(b=>g.types[b]==='C'&&g.adj[b].length===1).length,
      branched=k=>grp.some(a=>g.types[a]==='C'&&g.adj[a].length===k+1&&methyls(a)===k);
      let text=labelCase(N[f.get(head)].text||'');
      if(/(^|[^A-Za-z-])Pr(?![a-z])/.test(text)&&branched(2))text=text.replace(/(^|[^A-Za-z-])Pr(?![a-z])/,'$1i-Pr');
      if(/(^|[^A-Za-z-])Bu(?![a-z])/.test(text)&&branched(3))text=text.replace(/(^|[^A-Za-z-])Bu(?![a-z])/,'$1t-Bu');
      // (n-Pr and t-Bu drawn with a hyphen keep it)
      const hl=N[f.get(head)].lab;if(hl?.boxes.some(b=>b.hy)||hl&&t.labels.some(l=>l!==hl&&l.boxes.some(b=>b.hy)&&text?.startsWith(l.text)&&Math.abs(l.boxes[l.boxes.length-1].y-hl.boxes[0].y)<.4*t.cap&&hl.boxes[0].x-l.boxes[l.boxes.length-1].x<3*t.cap&&hl.boxes[0].x>l.boxes[0].x))text=text.replace(/([tnis])(Bu|Pr)(?![a-z])/,'$1-$2');
      // (p-Tol and p-Br-C6H4 as well)
      if(/^p(Tol|.*C6H4)$/.test(text)&&hl?.boxes.some(b=>b.hy))text=text.replace(/^p/,'p-').replace(/C6H4$/,hl.boxes.filter(b=>b.hy).length>1?'-C6H4':'C6H4');
      // (an OCH3 whose small 3, or H3, was not read beside other letters: written out in full)
      if(g.types[head]==='O'&&atoms.length===1&&g.types[atoms[0]]==='C'&&/^(OCH?|H?CO|HCO)$/.test(text||''))text=text[0]==='O'?'OCH3':'H3CO';
      const same=(r.groups||[]).find(k=>k.first===head&&k.atoms.length===atoms.length+1);
      if(text&&(!same||same.label!==text&&same.rev!==text&&labelFormula(text)?.length===atoms.length+1))drawnGroups.push({label:text,rev:text,attach:p,first:head,atoms:[head,...atoms]})}
    const v0=[old[head][0]-old[p][0],old[head][1]-old[p][1]],v1=[pts[head][0]-pts[p][0],pts[head][1]-pts[p][1]];
    const ang=Math.atan2(v1[1],v1[0])-Math.atan2(v0[1],v0[0]),c=Math.cos(ang),s=Math.sin(ang);
    for(const x of atoms){const dx=old[x][0]-old[head][0],dy=old[x][1]-old[head][1];pts[x]=[pts[head][0]+dx*c-dy*s,pts[head][1]+dx*s+dy*c]}
  }
  // (NMe written as one label: the methyl has no other atoms, and stands as close to its N)
  for(const [a,i] of f)if(N[i].side&&!heads.has(a)&&g.adj[a].length===1){const p=g.adj[a][0];if(f.has(p)&&stackEdge.has(ekey(f.get(p),i)))pts[a]=[pts[p][0]+Math.sign(pts[a][0]-pts[p][0])*.48*bondLen,pts[p][1]]}
  // ghost groups: the first atom in the widest open direction at its drawn neighbour, the rest as in the template
  for(const a of ghost){const p=g.adj[a].find(b=>!ghost.has(b));if(p===undefined)continue;
    const dirs=g.adj[p].filter(b=>b!==a&&!ghost.has(b)).map(b=>Math.atan2(pts[b][1]-pts[p][1],pts[b][0]-pts[p][0])).sort((x,y)=>x-y);
    let ang;if(!dirs.length)ang=Math.atan2(old[a][1]-old[p][1],old[a][0]-old[p][0]);
    else if(dirs.length===1)ang=dirs[0]+2*Math.PI/3;
    else{let best=-1;dirs.forEach((d,i)=>{const e=i+1<dirs.length?dirs[i+1]:dirs[0]+2*Math.PI;if(e-d>best){best=e-d;ang=d+(e-d)/2}})}
    pts[a]=[pts[p][0]+1.5*Math.cos(ang),pts[p][1]+1.5*Math.sin(ang)];
    const v0=Math.atan2(old[a][1]-old[p][1],old[a][0]-old[p][0]),rot=ang-v0,c=Math.cos(rot),s=Math.sin(rot);
    for(const x of ghost)if(x!==a&&g.adj[a].includes(x)||x!==a&&g.adj[x].some(y=>y!==a&&ghost.has(y)&&g.adj[a].includes(y))){const dx=old[x][0]-old[a][0],dy=old[x][1]-old[a][1];pts[x]=[pts[a][0]+dx*c-dy*s,pts[a][1]+dx*s+dy*c]}}
  // the missing end of a terminal alkyne drawn in line (CH2-C#CH is one straight line from the CH2 to the end): the line ends at
  // the last carbon, and the other one lies on it, half way
  const inLine=new Set();for(const a of ghost){const c=g.adj[a].length===1?g.adj[a][0]:-1,k=g.bonds.findIndex(([x,y])=>x===a&&y===c||y===a&&x===c);
    if(c<0||(g.order?.[k]||1)!==3||g.types[a]!=='C'||g.types[c]!=='C'||ghost.has(c)||g.adj[c].length!==2||N[f.get(c)]?.kind!=='pt')continue;
    const p=g.adj[c].find(x=>x!==a);if(ghost.has(p)||covered.has(p))continue;if(Math.hypot(pts[c][0]-pts[p][0],pts[c][1]-pts[p][1])<1.35*bondLen)continue;
    pts[a]=pts[c].slice();pts[c]=[(pts[p][0]+pts[a][0])/2,(pts[p][1]+pts[a][1])/2];inLine.add(a)}
  // a ghost placed on another atom means the drawing was not understood there
  for(const a of ghost)for(let b=0;b<n;b++)if(b!==a&&!g.adj[a].includes(b)&&Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])<.6)return (poseWhy='p14',null);
  for(const h of hs)pts.push(toMol(N[h.node]));
  // Rings of three to six atoms drawn nearly regular (benzene hexagons, cyclopentanes, cyclobutanes, cyclopropanes) or as chairs (pyranoses) are replaced by the ideal shape fitted to the drawing.
  // Chairs: six-membered rings with only single ring bonds (cyclohexanes, pyranoses, piperidines and so on).
  let rings6=[],saturated=new Set();{let mol;try{mol=r.rd.get_mol(r.block);const info=JSON.parse(mol.get_json()).molecules[0];
    rings6=(info.extensions?.find(e=>e.name==='rdkitRepresentation')?.atomRings||[]).filter(q=>q.length>=3&&q.length<=8);
    const multiple=new Set(info.bonds.filter(b=>(b.bo??1)!==1).map(b=>b.atoms.slice().sort((x,y)=>x-y).join()));
    for(const q of rings6)if(q.every((a,i)=>!multiple.has([a,q[(i+1)%q.length]].sort((x,y)=>x-y).join())))saturated.add(q)}catch{}finally{mol?.delete()}}
  const isPyr=q=>saturated.has(q);
  rings6=rings6.filter(q=>!q.some(a=>skipped.has(a)));
  const kind=new Map();
  for(const q of rings6){const P=q.map(a=>pts[a]);if(q.length===6&&isPyr(q)&&fitChair(P))kind.set(q,'chair');else if(regularGap(P)<(q.length>6?rings6.some(o=>o!==q&&o.filter(a=>q.includes(a)).length>2)?0:TRACE_SEVEN:q.length===5&&!rings6.some(o=>o!==q&&o.filter(a=>q.includes(a)).length>2)?TRACE_FIVE:TRACE_REGULAR))kind.set(q,'regular')}
  // (a five- or six-membered ring on a chair, not quite regular, is seen in perspective as the chair is: as drawn)
  for(const [q,k] of [...kind])if(k==='regular'&&(q.length===5||q.length===6)&&regularGap(q.map(a=>pts[a]))>.06&&[...kind].some(([o,c])=>c==='chair'&&o.filter(a=>q.includes(a)).length===2))kind.delete(q);
  if(kind.size){
    // (groups written to the left on an upright bond, AcO)
    const left=new Set([...heads.keys()].filter(a=>{const x=N[f.get(a)]?.text||'',e=g.types[a];return x&&!(x.startsWith(e)&&!/[a-z]/.test(x[e.length]||''))}));
    for(const [a,i] of f)if(/^H\d?[A-Z]/.test(N[i].text||''))left.add(a);
    snapRings(g,pts,kind,new Set(covered.keys()),left)}
  tidyLayout(g,pts,kind);
  evenChairs(g,pts,rings6.filter(q=>q.length===6&&isPyr(q)&&!kind.has(q)),new Set([...kind.keys()].flat()),new Set(covered.keys()));
  // a bond to an end atom (H, Me, OH, a label) drawn shorter or longer than the others takes the usual length (ACS 1996)
  // along its drawn direction, unless the end would then come near another atom or cross a bond; chairs keep their own
  {const ends=[];for(let a=0;a<n;a++)if(g.adj[a].length===1&&!covered.has(a)&&!inRun.has(a)&&!(N[f.get(a)]?.side&&!heads.has(a)))ends.push([a,g.adj[a][0]]);
    hs.forEach((h,i)=>ends.push([n+i,h.atom]));
    const all=pts.length,bl=[...g.bonds.map(([a,b])=>[a,b]),...hs.map((h,i)=>[h.atom,n+i])],len=median(g.bonds.map(([a,b])=>Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])));
    const inChair=new Set([...kind].filter(([,k])=>k==='chair').flatMap(([q])=>q));
    const cross=(P,Q,A,B)=>{const sd=(U,V,W)=>(V[0]-U[0])*(W[1]-U[1])-(V[1]-U[1])*(W[0]-U[0]);return sd(P,Q,A)*sd(P,Q,B)<0&&sd(A,B,P)*sd(A,B,Q)<0};
    for(const [a,p] of ends){if(inChair.has(p))continue;const d=Math.hypot(pts[a][0]-pts[p][0],pts[a][1]-pts[p][1]);if(!d||Math.abs(d-len)<.1*len)continue;
      // (between the symbol of a metal and another label little is left of a bond of the usual length: as long as drawn)
      if(d>len&&d<1.9*len&&TRACE_METAL.test(g.types[p])&&N[f.get(p)]?.kind==='label'&&a<n&&N[f.get(a)]?.kind==='label')continue;
      const T=[pts[p][0]+(pts[a][0]-pts[p][0])*len/d,pts[p][1]+(pts[a][1]-pts[p][1])*len/d];
      let ok=true;for(let b=0;b<all&&ok;b++)if(b!==a&&b!==p&&Math.hypot(T[0]-pts[b][0],T[1]-pts[b][1])<.7*len)ok=false;
      for(const [u,v] of bl){if(!ok)break;if(u===a||v===a||u===p||v===p)continue;if(cross(pts[p],T,pts[u],pts[v]))ok=false}
      // (nor is a label drawn clear of a bond brought onto it)
      if(ok&&g.types[a]!=='C'){const gap=(P,U,V)=>{const x=V[0]-U[0],y=V[1]-U[1],t=Math.max(0,Math.min(1,((P[0]-U[0])*x+(P[1]-U[1])*y)/(x*x+y*y||1)));return Math.hypot(P[0]-U[0]-t*x,P[1]-U[1]-t*y)};
        ok=!bl.some(([u,v])=>u!==a&&v!==a&&u!==p&&v!==p&&gap(T,pts[u],pts[v])<.35*len&&gap(T,pts[u],pts[v])<gap(pts[a],pts[u],pts[v])-.02*len)}
      if(ok)pts[a]=T}}
  // two atoms on one spot (O over O in a cage read wrongly): the drawing was not followed
  // (the corners of two regular rings drawn close to each other are two atoms, each with its own lines)
  const nearRings=(a,b)=>{const P=N[f.get(a)],Q=N[f.get(b)],reg=x=>[...kind].filter(([q,k])=>k==='regular'&&q.length===6&&q.includes(x)).map(([q])=>q),A=reg(a),B=reg(b);
    return P?.kind==='pt'&&Q?.kind==='pt'&&P!==Q&&tdist(P,Q)>.14*G.L&&Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])>.2&&A.length&&B.length&&!A.some(q=>q.includes(b)||B.some(o=>o.some(x=>q.includes(x))))};
  // (atoms written in a label are not drawn and are not compared)
  // atoms of one in-line run sit evenly on its line, however short it is drawn
  for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)if(!covered.has(a)&&!covered.has(b)&&!((inRun.has(a)||inRun.has(b))&&lin.some(r=>r.includes(a)&&r.includes(b)))&&Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])<.45&&!nearRings(a,b))return (poseWhy='p15',null);
  let l=coordsToBlock(g,pts.slice(0,n).map(([x,y])=>[x,-y])).split('\n');
  if(hs.length){const na=+l[3].slice(0,3),mb=+l[3].slice(3,6),num=x=>x.toFixed(4).padStart(10);
    const atoms=hs.map((h,i)=>num(pts[n+i][0])+num(pts[n+i][1])+num(0)+' H   0  0  0  0  0  0  0  0  0  0  0  0');
    const bonds=hs.map((h,i)=>String(h.atom+1).padStart(3)+String(n+i+1).padStart(3)+'  1  0  0  0  0');
    l[3]=String(na+hs.length).padStart(3)+String(mb+hs.length).padStart(3)+l[3].slice(6);
    l.splice(4+na+mb,0,...bonds);l.splice(4+na,0,...atoms)}
  // Bond styles as drawn: plain, bold, wedge or hashed wedge. Plain lines stay plain in the CDXML.
  const ref=cipMap(r.rd,r.block),{at,m}=(()=>{const na=+l[3].slice(0,3),mb=+l[3].slice(3,6);return {at:k=>4+na+k,m:mb}})();
  const setBond=(k,a,b,v)=>{const s=l[at(k)];l[at(k)]=String(a+1).padStart(3)+String(b+1).padStart(3)+s.slice(6,9)+String(v).padStart(3)+s.slice(12)};
  for(let k=0;k<m;k++)l[at(k)]=l[at(k)].slice(0,9)+'  0'+l[at(k)].slice(12);
  // A chair fixes the configuration of its atoms even without wedges: a candidate that disagrees is not used here.
  let chairChecked=false;
  {const c3=chairStereo(r.rd,l,g,pts,kind);
    if(c3){for(const [atom,label] of c3)if(ref.has(atom)&&label!=='(?)'&&ref.get(atom)!=='(?)'){if(ref.get(atom)!==label){r.chairConflict=true;return (poseWhy='p8',null)}chairChecked=true}}}
  // (lines and rows of dashes of one width all along: shown so in the end, also where the MOL file has a wedge for them)
  // (in a drawing of wedges, two or more solid ones and none of even width, a hashed bond to a group, read as even beside as many wedged ones, is wedged too)
  {const has=f=>[...drawn.values()].filter(f).length,even=has(d=>d.kind==='hash'&&d.flat);if(even&&even<=has(d=>d.kind==='hash'&&!d.flat)&&has(d=>d.kind==='wedge')>=2&&!has(d=>d.kind==='bold'))for(const [k,d] of drawn)if(d.kind==='hash'&&d.narrow!==undefined&&(([a,b])=>{const o=d.narrow===a?b:a;return g.adj[o].length===1||N[f.get(o)]?.kind==='label'})(g.bonds[k]))delete d.flat}
  const evenLines=[...drawn].filter(([,d])=>d.kind==='bold'||d.kind==='hash'&&d.flat).map(([k,d])=>[k,d.kind]);
  // (where nearly every row of dashes in the drawing is of one width, so is the odd one that seems to grow a little)
  {const rows=[...drawn].filter(([,d])=>d.kind==='hash'),odd=rows.filter(([,d])=>!d.flat);if(odd.length&&rows.length>=4*odd.length)for(const [k] of odd)evenLines.push([k,'hash'])}
  const bold=[],persp=[],wavy=[],fixed=new Set(),flat=new Set();let wedged=0,drawnStereo=null,core=r.core;
  let rings=[];{let mol;try{mol=r.rd.get_mol(r.block);rings=JSON.parse(mol.get_json()).molecules[0].extensions?.find(e=>e.name==='rdkitRepresentation')?.atomRings||[]}catch{}finally{mol?.delete()}}
  const inRing=(a,b)=>rings.some(ring=>ring.includes(a)&&ring.includes(b));
  // two wedges from one centre, one of them to a drawn H: in a blurred drawing a hashed wedge to the H reads as a wedge,
  // and the two disagree; the H's is left out and the other one gives the configuration
  // (grey lines under a coloured highlight look bold where it lies: without any stereocentre they are plain lines)
  if(drawn.grey&&!ref.size)for(const [k,d] of [...drawn])if(d.kind==='bold'||d.kind==='wedge')drawn.delete(k);
  // (a small ring set in a macrocycle, a tetrahydropyran across a macrolide, is drawn flat: its wedges are read as usual)
  const bridged=a=>rings.some((p,i)=>p.length<=9&&p.includes(a)&&rings.some((q,j)=>j!==i&&q.length<=9&&q.includes(a)&&p.filter(x=>q.includes(x)).length>=3));
  // a bold line that runs straight through a carbon of four bonds, over a thin one that does so too: two bonds that cross, no atom
  {const at=a=>N[f.get(a)],bold=(a,b)=>[...drawn].some(([k,d])=>d.kind==='bold'&&g.bonds[k].includes(a)&&g.bonds[k].includes(b));
    for(let c=0;c<n;c++){const nb=g.adj[c];if(g.types[c]!=='C'||nb.length!==4||![c,...nb].every(x=>f.has(x)))continue;
      const o=nb.slice(1).find(x=>tangle(at(nb[0]),at(c),at(x))>165);if(o===undefined)continue;const [p,q]=nb.slice(1).filter(x=>x!==o);
      // (one arm clearly shorter than a bond: the atoms of a chair stand at bond length on all four sides)
      if(Math.min(...nb.map(x=>tdist(at(c),at(x))))>.6*G.L)continue;
      if(tangle(at(p),at(c),at(q))>165&&[bold(c,nb[0])&&bold(c,o),bold(c,p)&&bold(c,q)].filter(Boolean).length===1)return (poseWhy='crossing',null)}}
  const bars=new Map();for(const [k,d] of drawn)if(d.kind==='bold'){const n=barCentre(t,g,a=>N[f.get(a)],drawn,k,inRing,a=>ref.has(a));if(n!==null)bars.set(k,n)}
  const flatBars=![...drawn].some(([k,d])=>(d.kind==='bold'||d.kind==='wedge')&&!bars.has(k)&&inRing(...g.bonds[k]));
  const wedgeAt=new Map();for(const [k,d] of drawn)if(d.kind==='wedge'&&d.narrow!==undefined)wedgeAt.set(d.narrow,(wedgeAt.get(d.narrow)||0)+1);
  for(const [k,d] of drawn){
    const [a,b]=g.bonds[k];
    // a wavy line leaves the configuration open, as drawn
    if(d.kind==='wavy'){wavy.push([a,b]);continue}
    if(d.kind==='wedge'&&d.narrow!==undefined&&wedgeAt.get(d.narrow)===2&&g.types[d.narrow===a?b:a]==='H'&&g.adj[d.narrow===a?b:a].length===1){
      // (straight opposite the other wedge, as on the upright carbon chain of an open sugar: both are drawn toward the reader)
      const c=d.narrow,h=c===a?b:a,q=[...drawn].find(([j,e])=>j!==k&&e.kind==='wedge'&&e.narrow===c)?.[0],o=q===undefined?-1:g.bonds[q].find(x=>x!==c);
      if(o>=0&&f.has(o)&&f.has(h)&&f.has(c)&&tangle(N[f.get(h)],N[f.get(c)],N[f.get(o)])>140)persp.push([c,h,'wedge']);continue}
    // a wedge or hash at an N or O that is no stereocentre: kept when the other atom is one (as before), else it is
    // a plain line read wrongly (the N of an imide beside its letters)
    // (at a centre of five or six bonds, Si of an octahedral complex, it shows the depth as drawn: kept for the drawing)
    if((d.kind==='wedge'||d.kind==='hash')&&d.narrow!==undefined&&g.types[d.narrow]!=='C'&&!ref.has(d.narrow)
      // (nor the wedge and the hash of SiMe2, one of each from an atom of four bonds: drawn like those of CMe2)
      &&!(g.adj[d.narrow].length===4&&[...drawn].some(([j,e])=>j!==k&&(e.kind==='wedge'||e.kind==='hash')&&e.kind!==d.kind&&g.bonds[j].includes(d.narrow)))){const o=d.narrow===a?b:a;
      if(!ref.has(o)&&g.adj[d.narrow].length>=5){bold.push(d.kind==='hash'?[a,b,'hash']:[a,b]);continue}if(!ref.has(o))continue}
    // a bold line from a stereocentre to an end atom (H, OH, Me) or to a chain atom that is not one is a wedge
    // a line of even width (bold, or dashes that do not grow) between two stereocentres off the rings (the bond between the
    // two halves of a dimer) shows neither configuration by itself: it is kept as drawn, and both centres take theirs from the
    // structure (MOL file)
    // (a short wedge beside the dashes of a hashed one on the same carbon looks bold all along: the two methyls of CMe2)
    if(d.kind==='bold'&&!inRing(a,b)){const e=g.adj[a].length===1?a:g.adj[b].length===1?b:-1,c=e===a?b:a;
      if(e>=0&&!ref.has(c)&&g.adj[c].length===4&&[...drawn].some(([j,h])=>j!==k&&h.kind==='hash'&&h.narrow===c&&g.bonds[j].includes(c))){persp.push([c,e]);continue}}
    if((d.kind==='bold'||d.kind==='hash'&&d.flat)&&!inRing(a,b)&&ref.has(a)&&ref.has(b)){bold.push(d.kind==='bold'?[a,b]:[a,b,'hash']);flat.add(a);flat.add(b);continue}
    if(d.kind==='bold'){const end=x=>g.adj[x].length===1;
      if((!inRing(a,b)||bars.has(k))&&(ref.has(a)&&(end(b)||!ref.has(b))||ref.has(b)&&(end(a)||!ref.has(a)))){const n=ref.has(a)&&(end(b)||!ref.has(b))?a:b,keep=l[at(k)];setBond(k,n,n===a?b:a,1);
        // kept only when it gives the configuration of the structure (a bold H in a perspective drawing is not a wedge)
        if(cipMap(r.rd,firstStereo(l).join('\n')).get(n)===ref.get(n)){fixed.add(n);wedged++;continue}
        // (bars in place of wedges, as in many natural product papers: in a flat drawing, with no bold ring bond, a bar from a
        // ring atom to an end group says "up" as a wedge does, also when the structure has it the other way)
        if(flatBars&&end(n===a?b:a)&&g.types[n]==='C'&&rings.some(q=>q.includes(n))&&!bridged(n)){d.kind='wedge';d.narrow=n;fixed.add(n);continue}
        l[at(k)]=keep}
      bold.push([a,b]);continue}
    // a ring wedge widening into a bold bond shows perspective, not a stereocentre
    // (so does one in a chain drawn as a chair, when the bold bond runs into a wedge at its other end as well)
    if(d.kind==='wedge'){const wide=d.narrow===a?b:a,on=inRing(a,b),front=(j,e)=>{if(j===k||e.kind!=='bold'||!g.bonds[j].includes(wide))return false;if(on)return true;
        const [u,v]=g.bonds[j],o=u===wide?v:u;if(rings.some(q=>q.length<8&&q.includes(u)&&q.includes(v)))return false;return [...drawn].some(([i,q])=>i!==j&&q.kind==='wedge'&&q.narrow!==o&&g.bonds[i].includes(o))};
      if([...drawn].some(([j,e])=>front(j,e))){persp.push([d.narrow,wide]);continue}}
    // the narrow end is the stereocentre; a reversed reading is corrected when only the other end is one
    let n=d.narrow,o=n===a?b:a;
    // (not when the structure leaves that one open: a hash drawn from the C of CMe2OH toward the ring is shown as it is)
    if(!ref.has(n)&&ref.has(o)&&!(ref.get(o)==='(?)'&&g.types[n]==='C'&&g.adj[n].length===4))[n,o]=[o,n];
    setBond(k,n,o,d.kind==='wedge'?1:6);fixed.add(n);
  }
  let now=cipMap(r.rd,firstStereo(l).join('\n'));
  // a wedge and a hash from one centre, set about opposite each other (a wedged H between two ring bonds and a hashed CH2 above),
  // say the same thing twice, but RDKit reads no configuration from them: one alone gives it, the other is shown as drawn
  // (where they contradict each other the centre was left open when the structure was built: both are shown only)
  if(t.built?.unclear)for(const a of [...fixed]){if(ref.has(a)&&ref.get(a)!=='(?)')continue;const ks=[...Array(m).keys()].filter(k=>+l[at(k)].slice(0,3)-1===a&&/[16]/.test(l[at(k)].slice(9,12)));if(ks.length!==2||l[at(ks[0])].slice(9,12)===l[at(ks[1])].slice(9,12))continue;
    for(const k of ks){const s=l[at(k)];persp.push([a,+s.slice(3,6)-1,+s.slice(9,12)===6?'hash':'wedge']);l[at(k)]=s.slice(0,9)+'  0'+s.slice(12)}fixed.delete(a);now=cipMap(r.rd,firstStereo(l).join('\n'))}
  for(const a of fixed){if(!ref.has(a)||ref.get(a)==='(?)'||!['(?)',undefined].includes(now.get(a)))continue;
    const ks=[...Array(m).keys()].filter(k=>+l[at(k)].slice(0,3)-1===a&&/[16]/.test(l[at(k)].slice(9,12)));if(ks.length!==2||l[at(ks[0])].slice(9,12)===l[at(ks[1])].slice(9,12))continue;
    // (only with the three plain bonds spread all round the centre: with all three on one side a wedge is read the wrong way)
    const xy=i=>[+l[4+i].slice(0,10),+l[4+i].slice(10,20)],round=k=>{const o=+l[at(k)].slice(3,6)-1,c=xy(a),t=[...Array(m).keys()].map(j=>[+l[at(j)].slice(0,3)-1,+l[at(j)].slice(3,6)-1]).filter(p=>p.includes(a)&&!p.includes(o)).map(p=>{const q=xy(p[0]===a?p[1]:p[0]);return Math.atan2(q[1]-c[1],q[0]-c[0])}).sort((x,y)=>x-y);
      return Math.max(...t.map((v,i)=>i?v-t[i-1]:v+2*Math.PI-t[t.length-1]))<Math.PI-.1};
    const alone=ks.map((k,i)=>{if(!round(k))return {};const q=l.slice(),j=ks[1-i];q[at(j)]=q[at(j)].slice(0,9)+'  0'+q[at(j)].slice(12);return {q,j,x:cipMap(r.rd,q.join('\n')).get(a)}}).filter(o=>o.x&&o.x!=='(?)');
    if(!alone.length||alone.some(o=>o.x!==alone[0].x))continue;
    const {q,j}=alone[0],s=l[at(j)];if(!evenLines.some(([e])=>g.bonds[e].includes(a)&&g.bonds[e].includes(+s.slice(3,6)-1)))persp.push([a,+s.slice(3,6)-1,+s.slice(9,12)===6?'hash':'wedge']);l=q;now=cipMap(r.rd,firstStereo(l).join('\n'))}
  // at the bridgehead of a bridged ring system a drawn wedge is not read reliably in the plane: one that disagrees with
  // the structure is set again from the structure below, as for a centre drawn without a wedge
  {const bad=[...now].filter(([atom,label])=>label!=='(?)'&&ref.has(atom)&&ref.get(atom)!==label&&bridged(atom)).map(([atom])=>atom);
    // (unless the drawn configuration puts both bridgeheads of a small bridged ring outward and the structure's does not:
    // then the drawing is right, and it is followed below)
    if(bad.length&&bridgeheadsOut(r.rd,r.block)===false&&bridgeheadsOut(r.rd,r.block,bad)===true)bad.length=0;
    if(bad.length){for(let k=0;k<m;k++){const s=l[at(k)],a=+s.slice(0,3)-1;if(bad.includes(a)&&+s.slice(9,12))l[at(k)]=s.slice(0,9)+'  0'+s.slice(12)}
      for(const a of bad)fixed.delete(a);now=cipMap(r.rd,firstStereo(l).join('\n'))}}
  // drawn wedges that disagree with the structure: the traced pose is not used
  // One wedge or hash at a centre whose three plain bonds lie within a half-plane, the drawn H between the other two:
  // a single wedge (as read by RDKit) cannot show this, and the H points the other way (a hashed CH2 beside a wedged H)
  {const na=+l[3].slice(0,3),xy=i=>{const s=l[4+i];return [+s.slice(0,10),+s.slice(10,20)]},ends=k=>{const s=l[at(k)];return [+s.slice(0,3)-1,+s.slice(3,6)-1,+s.slice(9,12)]};
    let moved=false;
    for(let atom=0;atom<na;atom++){
      const ks=[...Array(m).keys()].filter(k=>{const [a,b]=ends(k);return a===atom||b===atom});if(ks.length!==4)continue;
      const st=ks.filter(k=>{const [a,,v]=ends(k);return v&&a===atom});if(st.length!==1||ks.some(k=>{const [a,b,v]=ends(k);return v&&a!==atom}))continue;
      const other=k=>{const [a,b]=ends(k);return a===atom?b:a},isH=i=>l[4+i].slice(31,34).trim()==='H';
      const flat=ks.filter(k=>k!==st[0]),c=xy(atom),ang=k=>{const p=xy(other(k));return Math.atan2(p[1]-c[1],p[0]-c[0])};
      const hk=flat.filter(k=>isH(other(k)));if(hk.length!==1)continue;
      const a3=flat.map(k=>({k,t:ang(k)})).sort((x,y)=>x.t-y.t),gaps=a3.map((x,i)=>((a3[(i+1)%3].t-x.t)+2*Math.PI)%(2*Math.PI));
      const g=gaps.indexOf(Math.max(...gaps));if(gaps[g]<=Math.PI+.17)continue;
      // the middle of the three, opposite the widest gap
      if(a3[(g+2)%3].k!==hk[0])continue;
      const s0=l[at(st[0])],hs0=l[at(hk[0])],h=other(hk[0]),v=+s0.slice(9,12)===1?6:1;
      l[at(st[0])]=s0.slice(0,9)+'  0'+s0.slice(12);l[at(hk[0])]=String(atom+1).padStart(3)+String(h+1).padStart(3)+hs0.slice(6,9)+String(v).padStart(3)+hs0.slice(12);moved=true}
    if(moved)now=cipMap(r.rd,firstStereo(l).join('\n'))}
  // a centre whose configuration the drawing leaves open, with a wavy bond on it and no wedge: open in the structure as well
  const r0=new Map(ref),opened=[...new Set(wavy.flat())].filter(a=>ref.has(a)&&ref.get(a)!=='(?)'&&!fixed.has(a)&&g.types[a]==='C')
    // (between a saturated carbon with a letter on it and a C=C the wave belongs to that carbon: the double bond stays as it is)
    .filter(a=>!/[EZez]/.test(ref.get(a))||wavy.every(q=>{if(!q.includes(a))return true;const o=q[0]===a?q[1]:q[0];return !(g.types[o]==='C'&&g.adj[o].length>2&&g.bonds.every((b,k)=>!b.includes(o)||(g.order?.[k]||1)===1)&&g.adj[o].some(x=>g.types[x]!=='C'))}));
  for(const a of opened)ref.delete(a);
  // (a skeleton seen from the side whose centres were left open: its bars and wedges are shown as drawn and set nothing)
  if(r.openStereo&&[...drawn].filter(([k,d])=>d.kind==='bold'&&inRing(...g.bonds[k])&&g.bonds[k].every(a=>g.types[a]==='C')).length>4){let hit=false;
    for(let k=0;k<m;k++){const q=l[at(k)],a=+q.slice(0,3)-1,b=+q.slice(3,6)-1,v=+q.slice(9,12);if(!v||now.get(a)===undefined||now.get(a)==='(?)'||ref.get(a)&&ref.get(a)!=='(?)')continue;
      if(drawn.get(k)?.kind==='bold'){if(!bold.some(([x,y])=>x===a&&y===b||x===b&&y===a))bold.push([a,b])}else persp.push([a,b,v===6?'hash':'wedge']);
      l[at(k)]=q.slice(0,9)+'  0'+q.slice(12);fixed.delete(a);hit=true}
    if(hit)now=cipMap(r.rd,firstStereo(l).join('\n'))}
  {const off=[...now].filter(([atom,label])=>label!=='(?)'&&!opened.includes(atom)&&ref.get(atom)!==label).map(([atom])=>atom);
    // three or more centres with drawn wedges, and every one of them disagrees: the candidate is the mirror image
    const seen=[...now].filter(([a,x])=>x!=='(?)'&&ref.has(a)&&fixed.has(a)).length,mirror=off.length>2&&off.length===seen&&off.every(a=>fixed.has(a)&&!bridged(a)&&/^[RS]$/.test(now.get(a).replace(/[()]/g,'')));
    // (only those centres: one without a wedge of its own, whose configuration comes from a chair, keeps the candidate's)
    if(mirror&&trustDrawn){poseConflict={atoms:off,block:firstStereo(l).join('\n')};for(const a of off)ref.set(a,now.get(a));drawnStereo=off}else
    // kept for the page: the centres drawn otherwise and the structure with the configuration as drawn
    if(off.length){poseConflict={atoms:off,block:firstStereo(l).join('\n')};
      // the drawing is followed only at one or two centres, each with a wedge or hashed wedge drawn on it
      if(!trustDrawn||off.length>2||!off.every(a=>fixed.has(a)&&[...drawn].some(([k,d])=>(d.kind==='wedge'||d.kind==='hash')&&g.bonds[k].includes(a))))return (poseWhy='p9',null);
      for(const a of off)ref.set(a,now.get(a));drawnStereo=off}}
  // centres drawn without a wedge (chairs, perspective drawings) get one in the MOL file only
  const plain=[],pending=[];
  // (a centre with its wedge drawn can have no label until the other bridgehead has one: looked at again at the end)
  let late=false;
  for(const [atom,label] of ref){
    if(now.get(atom)===label)continue;
    if(fixed.has(atom)){const x=now.get(atom);if(bridged(atom)&&(!x||x==='(?)')){late=true;continue}return (poseWhy='p10',null)}
    const bonds=[];for(let k=0;k<m;k++){const s=l[at(k)],a=+s.slice(0,3)-1,b=+s.slice(3,6)-1,v=+s.slice(9,12);if((a===atom||b===atom)&&!v)bonds.push({k,other:a===atom?b:a})}
    bonds.sort((x,y)=>(inRing(atom,x.other)-inRing(atom,y.other))||(ref.has(x.other)-ref.has(y.other))||(g.adj[x.other].length-g.adj[y.other].length));
    let ok=false;
    for(const {k,other} of bonds){
      const keep=l.slice();
      for(const v of [1,6]){setBond(k,atom,other,v);if(cipMap(r.rd,firstStereo(l).join('\n')).get(atom)===label){ok=true;break}}
      if(ok)break;
      l=keep;
    }
    if(!ok)pending.push({atom,k:bonds[0]?.k,other:bonds[0]?.other});
    plain.push(atom);
  }
  if(pending.length){
    if(pending.length>4||pending.some(p=>p.k===undefined))return (poseWhy='p11',null);
    const keep=l.slice();let ok=false;
    for(let mask=0;mask<1<<pending.length&&!ok;mask++){
      l=keep.slice();pending.forEach((p,i)=>setBond(p.k,p.atom,p.other,mask>>i&1?6:1));
      const c=cipMap(r.rd,firstStereo(l).join('\n'));ok=[...ref].every(([a,x])=>c.get(a)===x);
    }
    if(!ok)return (poseWhy='p12',null);
  }else if(late){const c=cipMap(r.rd,firstStereo(l).join('\n'));if(![...ref].every(([a,x])=>c.get(a)===x))return (poseWhy='p10',null)}
  // Perspective wedges are kept as drawn. ChemDraw reads every displayed wedge as stereochemistry, so a reading that
  // disagrees with the structure is reported (perspWarn); the MOL file keeps the stereo from the structure.
  let perspWarn=false;
  if(persp.length){
    const v=l.slice();
    for(let k=0;k<m;k++){const t=v[at(k)];if(plain.includes(+t.slice(0,3)-1))v[at(k)]=t.slice(0,9)+'  0'+t.slice(12)}
    for(const [a,b,kd] of persp){if(kd)continue;const k=g.bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);const t=v[at(k)];v[at(k)]=String(a+1).padStart(3)+String(b+1).padStart(3)+t.slice(6,9)+'  1'+t.slice(12)}
    const seen=cipMap(r.rd,firstStereo(v).join('\n'));
    if([...seen].some(([atom,label])=>label!=='(?)'&&ref.get(atom)!==label))perspWarn=true;
  }
  // (a short row of dashes between a metal and a letter, too short to be measured along the bond)
  if(g.types.some(e=>TRACE_METAL.test(e))){const rows=hashBonds(t,G.L).filter(h=>h.known&&h.blobs.length>2);
    if(rows.length)g.bonds.forEach(([a,b],k)=>{if(!TRACE_METAL.test(g.types[a])&&!TRACE_METAL.test(g.types[b])||![1,9].includes(g.order?.[k]||1)||[...metalStyle,...metalBold,...persp,...bold].some(([x,y])=>x===a&&y===b||x===b&&y===a))return;const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B)return;const l=tdist(A,B)||1,ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,at=p=>[(p.x-A.x)*ux+(p.y-A.y)*uy,Math.abs((p.x-A.x)*uy-(p.y-A.y)*ux)];
      const h=rows.find(h=>{const [u,o]=at(h.narrow),[v,w]=at(h.wide);return Math.max(o,w)<.2*G.L&&Math.min(u,v)>0&&Math.max(u,v)<l});if(h){const [u]=at(h.narrow),[v]=at(h.wide);metalStyle.push(u<v?[a,b,'hash']:[b,a,'hash'])}})}
  persp.push(...metalStyle);bold.push(...metalBold);
  let block=firstStereo(l).join('\n');
  // with the configuration as drawn, the structure is the candidate with only those centres inverted
  if(opened.length&&!drawnStereo)drawnStereo=[];
  if(drawnStereo){let m;try{m=r.rd.get_mol(block);core=m&&m.is_valid()?heavySmiles(r.rd,m):null}catch{core=null}finally{m?.delete()}
    // the drawn configuration replaces the candidate's only at those centres: every other stereocentre is kept
    const marks=x=>(x.match(/@@?/g)||[]).length;
    if(!core||core===r.core||marks(core)!==marks(r.core)-opened.filter(a=>!/[EZez]/.test(r0.get(a))).length)return (poseWhy='p9',null)}
  // a metal complex (coordination bonds): the double bonds of the rings through the metal have no E/Z (the candidate
  // leaves them open); the coordinates of the drawing would otherwise fix one for each
  if(!sameMol(r.rd,block,core)&&/^.{6}  9/m.test(block.split('\n').slice(4).join('\n'))){
    const b=block.split('\n'),na=+b[3].slice(0,3),nb=+b[3].slice(3,6);
    for(let k=4+na;k<4+na+nb;k++)if(+b[k].slice(6,9)===2&&+b[k].slice(9,12)===0)b[k]=b[k].slice(0,9)+'  3'+b[k].slice(12);
    if(sameMol(r.rd,b.join('\n'),core))block=b.join('\n')}
  // a double bond drawn with both groups of one end on the same side (or in line with it) shows no E or Z: it is left open there
  if(!sameMol(r.rd,block,core)){const b=block.split('\n'),na=+b[3].slice(0,3),nb=+b[3].slice(3,6);let open=false;
    const P=i=>[+b[4+i].slice(0,10),+b[4+i].slice(10,20)],B=[];for(let k=4+na;k<4+na+nb;k++)B.push([+b[k].slice(0,3)-1,+b[k].slice(3,6)-1,+b[k].slice(6,9),k]);
    for(const [x,y,o,k] of B){if(o!==2||+b[k].slice(9,12))continue;
      for(const [p,q] of [[x,y],[y,x]]){const c=P(p),d=P(q),l=Math.hypot(d[0]-c[0],d[1]-c[1])||1,side=B.filter(e=>e[3]!==k&&(e[0]===p||e[1]===p)).map(e=>{const w=P(e[0]===p?e[1]:e[0]);return ((d[0]-c[0])*(w[1]-c[1])-(d[1]-c[1])*(w[0]-c[0]))/l/(Math.hypot(w[0]-c[0],w[1]-c[1])||1)});
        if(side.length===2&&side[0]*side[1]>0&&Math.min(Math.abs(side[0]),Math.abs(side[1]))>.1){b[k]=b[k].slice(0,9)+'  3'+b[k].slice(12);open=true}}}
    if(open){const flat=x=>x&&x.replace(/[\/\\]/g,''),t=b.join('\n');let m,got=null;try{m=r.rd.get_mol(t);got=m&&m.is_valid()?heavySmiles(r.rd,m):null}catch{}finally{m?.delete()}
      if(got&&flat(got)===flat(core)){block=t;core=got;drawnStereo=drawnStereo||[]}}}
  if(!sameMol(r.rd,block,core))return (poseWhy='p13',null);
  // labels found in the drawing decide abbreviations and Me
  const abbr=[];
  (r.groups||[]).forEach((k,idx)=>{const head=f.get(k.first);if(head!==undefined&&!covered.has(k.first)&&N[head].kind==='label'&&(heads.get(k.first)||[]).length===k.atoms.length-1&&k.atoms.filter(x=>x!==k.first).every(x=>covered.has(x)))abbr.push(idx)});
  const me=[...f].some(([a,i])=>N[i].kind==='label'&&/^(Me|H3C|CH3)$/.test(N[i].text||'')&&g.types[a]==='C');
  // atom labels as written in the drawing (Me or a bare line end, OH or HO, NH with the H above or below)
  // Me on a bond from straight above or below: the letter the bond meets in the drawing (M, or e of a label set to its left)
  const meSide=(a,i)=>{const bx=N[i].lab?.boxes||[];if(g.adj[a].length!==1||!f.has(g.adj[a][0])||bx.length<2)return {};
    const q=N[f.get(g.adj[a][0])],x0=Math.min(...bx.map(b=>b.x)),x1=Math.max(...bx.map(b=>b.x+b.w)),y0=Math.min(...bx.map(b=>b.y)),y1=Math.max(...bx.map(b=>b.y+b.h));
    if(q.y>y0&&q.y<y1||q.x<x0||q.x>x1)return {};return {side:q.x<(x0+x1)/2?'first':'last'}};
  const capital=t.cap,labs={};for(const [a,i] of f){if(covered.has(a)||a>=n||N[i].kind!=='label'||N[i].lab?.dot)continue;const t=N[i].text||'';
    if(/^(Me|CH3|H3C)$/.test(t)&&g.types[a]==='C'||/^(C|CH2?|H2?C)$/.test(t)&&g.types[a]==='C'&&(g.adj[a].length>1||t!=='C')||/^(H[0-9]?)?(O|N|S)(H[0-9]?)?$/.test(t)&&t.replace(/H[0-9]?/g,'')===g.types[a])labs[a]={t,...(N[i].lab?.bare?{bare:true}:{}),...(N[i].hpos?{hpos:N[i].hpos}:{}),...(t==='Me'?meSide(a,i):{})};
    // (a group too is written the way it is in the drawing: BnO or OBn on an upright bond)
    if(!labs[a]&&t.length>2&&(heads.get(a)||[]).length)labs[a]={t,group:true};
    const d=dotPlaces(N[i].lab,capital);if(d)labs[a]={...(labs[a]||{t}),dots:d};if(N[i].lab?.ox)labs[a]={...(labs[a]||{t}),ox:N[i].lab.ox}}
  // (the + of a carbocation stands where it is drawn, with no letter at the atom)
  {const p=carbonSign(t)?drawnSigns(t).found[0]:null;if(p){const [a,i]=[...f].filter(([a])=>a<n&&!covered.has(a)).sort((x,y)=>tdist(N[x[1]],p)-tdist(N[y[1]],p))[0];if(g.types[a]==='C'&&N[i].kind==='pt')labs[a]={t:'',signAt:[(p.x-N[i].x)/G.L,(p.y-N[i].y)/G.L]}}}
  // (where the sign of a charged letter stands: above it, or to one side)
  if(typeof drawnSigns==='function')for(const p of drawnSigns(t)?.found||[]){const q=[...f].filter(([a,i])=>labs[a]&&/^(O|N|S)$/.test(g.types[a])&&N[i].kind==='label').map(([a,i])=>[a,tdist(N[i],p),N[i]]).sort((x,y)=>x[1]-y[1])[0];if(q&&q[1]<1.6*t.cap)labs[q[0]].signDir=[(p.x-q[2].x)/q[1],(p.y-q[2].y)/q[1]]}
  // (and the star of a stereocentre beside its corner)
  // (H1 and H2, as numbered in the drawing)
  hs.forEach((h,i)=>{const k=N[h.node]?.lab?.hidx;if(k)labs[n+i]={t:'H',idx:k.ch,...(k.up?{up:true}:{})}});
  for(const [a,i] of f){const q=a<n&&!covered.has(a)&&N[i]?.lab?.roman;if(q)labs[a]={...(labs[a]||{t:N[i].text||g.types[a]}),aside:q.t,asideAt:[(q.x-N[i].x)/G.L,(q.y-N[i].y)/G.L]}}
  for(const m of starMarks(t)){const near=[...f].filter(([a,i])=>a<n&&!covered.has(a)&&g.types[a]==='C'&&N[i].kind==='pt'&&!labs[a]).map(([a,i])=>({a,i,d:tdist(N[i],m)})).sort((x,y)=>x.d-y.d)[0];if(near&&near.d<.5*G.L)labs[near.a]={t:'',starAt:[(m.x-N[near.i].x)/G.L,(m.y-N[near.i].y)/G.L]}}
  // double bonds as drawn: both lines of equal length on either side of the bond (center), or the second, shorter line
  // on one side (right or left of the bond from its first atom to its second, y down)
  // a benzene ring drawn with its double bonds in the other places (the other Kekulé structure): the ring takes the
  // double bonds as drawn (only a ring of six carbons, or with N or a variable group X in it, with alternating bonds and no double bond outside it)
  // (with the marks too short to have stayed as lines: the inner line of a short bond seen at an angle)
  const inner=[...(G.seconds||[]),...(t.blobs||[]).filter(b=>b.len<.4*G.L&&b.len>1.6*b.thick&&b.ux!==undefined).map(b=>[{x:b.x-b.ux*b.len/2,y:b.y-b.uy*b.len/2},{x:b.x+b.ux*b.len/2,y:b.y+b.uy*b.len/2}])];
  {const drawnSecond=(a,b)=>{const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B)return false;const ux=B.x-A.x,uy=B.y-A.y,l=Math.hypot(ux,uy);if(!l)return false;
      return inner.some(([P,Q])=>{const lq=Math.hypot(Q.x-P.x,Q.y-P.y);if(!lq||Math.abs((Q.x-P.x)*ux+(Q.y-P.y)*uy)<.97*lq*l)return false;
        const mx=(P.x+Q.x)/2,my=(P.y+Q.y)/2,along=((mx-A.x)*ux+(my-A.y)*uy)/l/l,off=((mx-A.x)*-uy+(my-A.y)*ux)/l;return along>=.1&&along<=.9&&Math.abs(off)<=Math.max(.4*l,.25*G.L)})};
    const bi=(a,b)=>g.bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);
    const bl=block.split('\n'),na=+bl[3].slice(0,3);let changed=false;
    for(const q of rings6){if(q.length!==6||q.some(a=>!/^[CNR]$/.test(g.types[a])||covered.has(a)))continue;
      const ks=q.map((a,i)=>bi(a,q[(i+1)%6]));if(ks.some(k=>k<0))continue;const o=ks.map(k=>g.order?.[k]||1);
      if(!(o.every((x,i)=>x===(i%2?o[1]:o[0]))&&o[0]+o[1]===3))continue;
      if(q.some(a=>g.adj[a].some(x=>!q.includes(x)&&![1,9].includes(g.order?.[bi(a,x)]||1))))continue;
      const has=ks.map((k,i)=>drawnSecond(q[i],q[(i+1)%6]));
      const now=ks.filter((k,i)=>o[i]===2&&has[i]).length,other=ks.filter((k,i)=>o[i]===1&&has[i]).length;
      if(other>=2&&now===0){ks.forEach((k,i)=>{const v=o[i]===2?1:2;g.order[k]=v;const j=4+na+k;bl[j]=bl[j].slice(0,6)+String(v).padStart(3)+bl[j].slice(9)});changed=true}}
    // (rings joined to one another, a nanographene: the double bonds of the aromatic carbons all go where a second line is drawn, if
    // that gives each of these atoms its one double bond)
    {const own=q=>g.adj[q].map(x=>bi(q,x)).filter(k=>(g.order?.[k]||1)===2),seen=new Set(),inRing=k=>rings6.some(q=>g.bonds[k].every(a=>q.includes(a)));
      for(let i=0;i<g.types.length;i++){if(seen.has(i)||!/^[CN]$/.test(g.types[i])||covered.has(i)||own(i).length!==1||!inRing(own(i)[0]))continue;
        // the atoms with one double bond each, joined through the rings
        const set=[i];seen.add(i);for(const v of set)for(const x of g.adj[v])if(!seen.has(x)&&/^[CN]$/.test(g.types[x])&&!covered.has(x)&&own(x).length===1){seen.add(x);set.push(x)}
        if(set.length<8||set.some(v=>!set.includes(g.bonds[own(v)[0]].find(x=>x!==v))))continue;
        const ks=g.bonds.map((_,k)=>k).filter(k=>g.bonds[k].every(a=>set.includes(a))),has=ks.filter(k=>drawnSecond(...g.bonds[k])),cnt=new Map();
        for(const k of has)for(const a of g.bonds[k])cnt.set(a,(cnt.get(a)||0)+1);
        if(set.some(a=>cnt.get(a)>1))continue;
        // (a few whose second line runs into the bond: the atoms left over are neighbours two by two, in one way only)
        const rest=set.filter(a=>!cnt.get(a)),ways=[];if(rest.length>8||rest.length>.2*set.length)continue;
        const pair=(left,took)=>{if(ways.length>1)return;if(!left.length){ways.push(took);return}const [v,...o]=left;for(const x of g.adj[v])if(o.includes(x))pair(o.filter(y=>y!==x),[...took,bi(v,x)])};
        pair(rest,[]);if(ways.length!==1)continue;has.push(...ways[0]);if(has.every(k=>(g.order?.[k]||1)===2))continue;
        for(const k of ks){const v=has.includes(k)?2:1;g.order[k]=v;const j=4+na+k;bl[j]=bl[j].slice(0,6)+String(v).padStart(3)+bl[j].slice(9)}changed=true}}
    if(changed)block=bl.join('\n')}
  const dbl={};let dblMiss=0;
  // (bonds with dashes along one side, two or more in a row: delocalised ones)
  const softBonds=new Map();{const hit=new Map();g.bonds.forEach(([a,b],k)=>{const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||![1,2].includes(g.order?.[k]||1))return;const d=innerDashes(t,A,B,G.L);if(d.n)hit.set(k,d)});
    // (two such bonds at one carbon found when the structure was built from the drawing)
    if(t.built?.soft?.length)g.bonds.forEach(([a,b],k)=>{const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B)return;const c=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)<.2*G.L;if(t.built.soft.some(([p,q])=>c(p,A)&&c(q,B)||c(p,B)&&c(q,A)))hit.set(k,{n:2,side:hit.get(k)?.side||1})});
    const near=k=>[...hit.keys()].filter(j=>j!==k&&g.bonds[j].some(x=>g.bonds[k].includes(x)));
    for(const [k,d] of hit)if(near(k).length&&(d.n>1||near(k).some(j=>hit.get(j).n>1)))softBonds.set(k,d.side);
    // (in a ring of up to seven atoms, the smallest one, the dashes run inside it)
    for(const k of softBonds.keys()){const [a,b]=g.bonds[k],from=new Map([[a,-1]]),st=[a];while(st.length&&!from.has(b)){const v=st.shift();for(const w of g.adj[v])if(!from.has(w)&&!(v===a&&w===b)){from.set(w,v);st.push(w)}}
      if(!from.has(b))continue;const ring=[];for(let v=b;v!==-1;v=from.get(v))ring.push(N[f.get(v)]);if(ring.length>7||ring.some(p=>!p))continue;
      const A=N[f.get(a)],B=N[f.get(b)],x=ring.reduce((n,p)=>n+p.x,0)/ring.length-A.x,y=ring.reduce((n,p)=>n+p.y,0)/ring.length-A.y;softBonds.set(k,y*(B.x-A.x)-x*(B.y-A.y)>0?1:-1)}
    // (one of them must be a double bond of the structure)
    if(![...softBonds.keys()].some(k=>g.order?.[k]===2))softBonds.clear()}
  g.bonds.forEach(([a,b],k)=>{if(covered.has(a)||covered.has(b))return;const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B)return;
    // (in a ring with a circle inside every bond is an aromatic one; the line of a metal to the middle of a ring is dashed)
    if((G.ovals||[]).some(({ring:q})=>{const i=q.indexOf(f.get(a)),j=q.indexOf(f.get(b));return i>=0&&j>=0&&[1,q.length-1].includes(Math.abs(i-j))})){dbl[k]='Ring';return}
    if(A.dash===f.get(b)||B.dash===f.get(a)){dbl[k]='Dash';return}
    // (a single bond drawn as a row of dashes)
    if(t.dashLines?.length&&[1,9].includes(g.order?.[k]||1)){const l=tdist(A,B)||1,ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,at=p=>[((p.x-A.x)*ux+(p.y-A.y)*uy)/l,Math.abs((p.x-A.x)*uy-(p.y-A.y)*ux)/G.L];
      if(t.dashLines.some(d=>{const [p,v]=at(d.A),[q,w]=at(d.B);return v<.12&&w<.12&&Math.min(p,q)>-.05&&Math.max(p,q)<1.05&&Math.abs(p-q)>.3})){dbl[k]='Dash';return}}
    if(softBonds.has(k)){dbl[k]=softBonds.get(k)>0?'DashRight':'DashLeft';return}
    if((g.order?.[k]||1)!==2)return;
    // between two letters (S=O, N=N): centred, as ChemDraw draws it (the lines stop at the letters, so they look short)
    if(A.kind==='label'&&B.kind==='label'){dbl[k]='Center';return}
    const ux=B.x-A.x,uy=B.y-A.y,l=Math.hypot(ux,uy);if(!l)return;let best=null;
    for(const [P,Q] of inner){const lq=Math.hypot(Q.x-P.x,Q.y-P.y);if(!lq||Math.abs((Q.x-P.x)*ux+(Q.y-P.y)*uy)<.97*lq*l)continue;
      const mx=(P.x+Q.x)/2,my=(P.y+Q.y)/2,along=((mx-A.x)*ux+(my-A.y)*uy)/l/l,off=((mx-A.x)*-uy+(my-A.y)*ux)/l;
      if(along<.1||along>.9||Math.abs(off)>Math.max(.4*l,.25*G.L))continue;if(!best||Math.abs(off)<Math.abs(best.off))best={off,lq,a0:((P.x-A.x)*ux+(P.y-A.y)*uy)/l/l,a1:((Q.x-A.x)*ux+(Q.y-A.y)*uy)/l/l}}
    // a second line nearly as long as the bond is centred only if it reaches both atoms: the inner line of a short ring
    // bond (a squeezed seven-membered ring) is as long, but stops short of one end
    // (to a letter, C=O: the lines stop at the letter, so both look short; centred when the second line also reaches the
    // atom without a letter, as the second line of an offset double bond stops short of it)
    const reach=best&&(A.kind==='label'&&B.kind!=='label'?Math.max(best.a0,best.a1)>.92:B.kind==='label'&&A.kind!=='label'?Math.min(best.a0,best.a1)<.08:false);
    // (C=O, C=CH2 and C=N from an atom of three bonds to an end atom, or C=C=C: two lines of about one length)
    const deg=x=>g.adj[x].filter(y=>g.types[y]!=='H').length,ends=[[a,b],[b,a]].some(([x,y])=>deg(y)===1&&deg(x)===3||g.types[x]==='C'&&deg(x)===2&&g.adj[x].every(z=>(g.order?.[g.bonds.findIndex(q=>q.includes(x)&&q.includes(z))]||1)===2)),
      from=A.tips?.get(f.get(b))||A,to=B.tips?.get(f.get(a))||B,seen=Math.hypot(to.x-from.x,to.y-from.y);
    // (C=N within a ring or chain: a line along the straight way from atom to atom is the bond itself, the other one its second line)
    const onAxis=()=>{if(best.lq>=.85*l||!t.strong||!t.W||[a,b].some(x=>deg(x)<2))return false;let hit=0,n=0;for(let s=.3;s<=.62;s+=.02){const q=A.kind==='label'?1-s:s,x=Math.round(A.x+ux*q),y=Math.round(A.y+uy*q);n++;if(x>=0&&y>=0&&x<t.W&&y<t.H&&t.strong[y*t.W+x])hit++}return hit>=.85*n};
    if(best)dbl[k]=ends&&best.lq>=.7*seen?'Center':best.lq>=.85*l&&(A.kind==='label'||B.kind==='label'||Math.min(best.a0,best.a1)<.06&&Math.max(best.a0,best.a1)>.94)||reach&&best.lq>=.5*l&&!onAxis()?'Center':best.off>0?'Right':'Left';
    // (C=N of a hydrazone or oxime whose two lines meet at the carbon: nothing on the straight way between the atoms, a line on
    // each side of it)
    else if((A.kind==='label')!==(B.kind==='label')&&t.strong&&t.W){const ink=(s,e)=>{const x=Math.round(A.x+ux*s-uy/l*e),y=Math.round(A.y+uy*s+ux/l*e);return x>=0&&y>=0&&x<t.W&&y<t.H&&!!t.strong[y*t.W+x]},r=.2*G.L;let hit=0,n=0;
      for(let s=.3;s<=.62;s+=.02){const q=A.kind==='label'?1-s:s;n++;let up=false,down=false;for(let e=1;e<=r;e++){up=up||ink(q,e);down=down||ink(q,-e)}if(!ink(q,0)&&up&&down)hit++}
      if(hit>=.75*n)dbl[k]='Center';else dblMiss++}
    else dblMiss++});
  // a centre left plain in the CDXML is read without configuration there, so only chairs and perspective drawings keep
  // their plain lines; elsewhere (a wedge the trace did not read, as in a drawing with thick lines) the wedge of the MOL
  // file is drawn too
  const chairAtoms=new Set([...kind].filter(([,v])=>v==='chair').flatMap(([q])=>q));
  // (in a perspective drawing, the atoms of the bonds drawn in perspective; other centres show the wedge of the MOL file,
  // since a perspective reading can be wrong and a centre left plain loses its configuration)
  const perspAtoms=new Set(persp.flat());
  // (a bridgehead drawn with plain lines only stays so: the bridge fixes its configuration with that of the other bridgehead)
  // (a centre whose bonds are all surely plain lines, or lines of one width that are bold or dashed all along, and with no dash
  // left beside it, stays as drawn; a dash that points at the centre is none of its hashed bonds)
  const isEven=new Set(evenLines.map(([k])=>k)),asDrawn=a=>{const q=N[f.get(a)],ks=g.bonds.map((_,k)=>k).filter(k=>g.bonds[k].includes(a));
    return !!q&&ks.every(k=>isEven.has(k)||sure.has(k)&&!drawn.has(k))&&!(t.blobs||[]).some(b=>b.len<.3*G.L&&b.len>1.3*b.thick&&tdist(q,b)<.75*G.L&&!(b.len>2.2*b.thick&&Math.abs((b.x-q.x)*b.ux+(b.y-q.y)*b.uy)>.5*tdist(q,b))&&!t.labels.some(l=>l.boxes.some(x=>b.x>x.x-2&&b.x<x.x+x.w+2&&b.y>x.y-2&&b.y<x.y+x.h+2)))};
  // (a bridged ring with bold bonds at the front and no wedge or dash to any group: seen from the side, every centre of it as drawn)
  const cage=perspAtoms.size>1&&!fixed.size&&![...drawn.values()].some(d=>d.kind==='hash')&&rings.some(q=>q.some(bridged)&&q.filter(x=>perspAtoms.has(x)).length>1);
  const shownPlain=plain.filter(a=>chairAtoms.has(a)||cage&&rings.some(q=>q.includes(a)&&q.some(bridged)&&q.some(x=>perspAtoms.has(x)))||perspAtoms.has(a)||flat.has(a)||(late||!wedged&&![...drawn.values()].some(d=>d.kind==='wedge'||d.kind==='hash'))&&bridged(a)||asDrawn(a));
  // bonds drawn behind another one (with a white gap where they cross), as atom pairs
  const behind=crossOrder(t,g,N,f,covered,(G.behind||[]).map(([x,y,front])=>[atomOf.get(x),atomOf.get(y),front]).filter(([a,b])=>a!==undefined&&b!==undefined&&g.adj[a].includes(b)));
  const drawnAt=g.types.map((_,i)=>{const q=N[f.get(i)];return q&&!covered.has(i)?[q.x,q.y]:null});
  // the arcs of the drawing, each between the two atoms at its ends
  const arcs=[];for(const c of t.arcs||[]){const end=o=>{let best=-1,d=.3*G.L;drawnAt.forEach((q,i)=>{if(!q)return;const e=Math.hypot(q[0]-o.x,q[1]-o.y);if(e<d){d=e;best=i}});return best},a=end(c.p),b=end(c.q);if(a<0||b<0||a===b)return (poseWhy='arc',null);arcs.push([a,b,c.sweep])}
  // the variable groups as numbered in the drawing (map number of the R atom -> R1, R2)
  const named=new Map();g.types.forEach((ty,x)=>{if(ty!=='R'||covered.has(x)||!f.has(x))return;const lab=N[f.get(x)]?.lab,tx=lab&&(SUBS.get(lab)?.text||lab.text),
    q=+(g.l[4+x]||'').slice(34).trim().split(/\s+/)[9];if(q&&/^R[1-9]$/.test(tx||''))named.set(q,tx)});
  {const bl=block.split('\n'),na=+bl[3].slice(0,3);
    for(const [k,kd] of evenLines){const [a,b]=g.bonds[k],s=bl[4+na+k];if(+s.slice(6,9)!==1||persp.some(p=>p.includes(a)&&p.includes(b)))continue;
      const i=bold.findIndex(p=>p.includes(a)&&p.includes(b));if(i>=0)bold.splice(i,1);bold.push([a,b,kd,true])}}
  // (an OH whose H another bond crosses has one bond: a structure that takes it for the O of a ring is not the drawing)
  if(t.labels.some(l=>{if(l.crossed===undefined)return false;const b=l.boxes[1-l.crossed],x=b.x+b.w/2,y=b.y+b.h/2;
      const i=drawnAt.findIndex((q,k)=>q&&g.types[k]==='O'&&Math.hypot(q[0]-x,q[1]-y)<.45*t.cap);return i>=0&&g.adj[i].filter(j=>g.types[j]!=='H').length>1}))return (poseWhy='p9',null);
  return {block,drawnAt,arcs,ghosts:Math.max(0,poseGhosts-cutEnds),angle:0,score:1,method:'trace',named,whole:!extra&&ghost.size<=cutEnds,offInk:total-onInk,behind,...(drawnStereo?{core,drawnStereo}:{}),dblMiss,wedged,drawnGroups,abbr,me,labs,dbl,plain:shownPlain,undrawn:plain.filter(asDrawn),guess:plain.filter(a=>!shownPlain.includes(a)),bold,wavy,persp,perspWarn,chairChecked};
}

// RMS distance between two layouts of the same atoms after the best rotation, shift and scale, in bond lengths.
// blockA turned about its centre to the orientation of blockB, atom by atom (a symmetric structure laid out the other way
// round, the halves exchanged, would put the drawn side of a double bond between them on the wrong side)
function alignBlock(blockA,blockB){
  const ga=parseBlock(blockA),A=ga.points,B=parseBlock(blockB).points,n=A.length;
  if(n!==B.length||n<3)return blockA;
  const mean=P=>P.reduce((m,p)=>[m[0]+p[0]/n,m[1]+p[1]/n],[0,0]);
  const ma=mean(A),mb=mean(B);let sxx=0,sxy=0;
  for(let i=0;i<n;i++){const a=[A[i][0]-ma[0],A[i][1]-ma[1]],b=[B[i][0]-mb[0],B[i][1]-mb[1]];sxx+=a[0]*b[0]+a[1]*b[1];sxy+=a[0]*b[1]-a[1]*b[0]}
  const r=Math.hypot(sxx,sxy);if(!r)return blockA;const c=sxx/r,s=sxy/r;if(c>.9995)return blockA;
  const l=ga.l.slice(),f=x=>x.toFixed(4).padStart(10);
  for(let i=0;i<n;i++){const ax=A[i][0]-ma[0],ay=A[i][1]-ma[1],x=c*ax-s*ay+ma[0],y=s*ax+c*ay+ma[1];l[4+i]=f(x)+f(-y)+l[4+i].slice(20)}
  return l.join('\n')}
function shapeGap(blockA,blockB){
  const ga=parseBlock(blockA),A=ga.points,B=parseBlock(blockB).points,n=A.length;
  if(n!==B.length||n<3)return Infinity;
  const mean=P=>P.reduce((m,p)=>[m[0]+p[0]/n,m[1]+p[1]/n],[0,0]);
  const ma=mean(A),mb=mean(B),a=A.map(p=>[p[0]-ma[0],p[1]-ma[1]]),b=B.map(p=>[p[0]-mb[0],p[1]-mb[1]]);
  let sxx=0,sxy=0,nb=0;
  for(let i=0;i<n;i++){sxx+=a[i][0]*b[i][0]+a[i][1]*b[i][1];sxy+=a[i][0]*b[i][1]-a[i][1]*b[i][0];nb+=b[i][0]**2+b[i][1]**2}
  const r=Math.hypot(sxx,sxy);if(!nb||!r)return Infinity;
  const k=r/nb,c=sxx/r,s=sxy/r;
  let e=0;for(let i=0;i<n;i++){const x=k*(c*b[i][0]+s*b[i][1]),y=k*(-s*b[i][0]+c*b[i][1]);e+=(x-a[i][0])**2+(y-a[i][1])**2}
  const len=ga.bonds.map(([i,j])=>Math.hypot(A[i][0]-A[j][0],A[i][1]-A[j][1])).sort((x,y)=>x-y);
  return Math.sqrt(e/n)/(len[len.length>>1]||1.5);
}

// Which of two crossing bonds is drawn behind: the one whose line is broken by a white gap beside the other line. Returns the
// bonds behind as atom pairs with their depth (1: behind one bond, 2: behind a bond that is itself behind another).
function crossOrder(t,g,N,f,covered,known){
  // (the gap is narrow: the dark ink shows it, where the faint ink of a blurred line runs across)
  const inkOf=img=>(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&img[y*t.W+x]},inks=[t.strong,t.weak].filter(Boolean).map(inkOf);
  const lines=[];
  g.bonds.forEach(([a,b],k)=>{if(covered.has(a)||covered.has(b))return;let A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||A===B)return;
    const len=Math.hypot(B.x-A.x,B.y-A.y);if(len<12)return;const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;
    // the two lines of a centred double bond lie beside the line between its atoms
    const offs=[0];if((g.order?.[k]||1)===2)for(let o=2;o<=.14*len;o+=2)offs.push(o,-o);
    lines.push({k,a,b,A,B,len,ux,uy,offs})});
  const over=new Map();// bond -> the bonds in front of it
  const thick=m=>m.wide??=(()=>{const v=[],ink=inks[inks.length-1];for(let k=.2;k<=.81;k+=.05){const x=m.A.x+m.ux*m.len*k,y=m.A.y+m.uy*m.len*k;if(!ink(x,y))continue;let n=1;for(const e of [1,-1])for(let d=1;d<.3*m.len&&ink(x-e*m.uy*d,y+e*m.ux*d);d++)n++;v.push(n)}return v.sort((x,y)=>x-y)[v.length>>1]||1})();
  const told=new Set(known.filter(q=>q[2]).map(([a,b])=>g.bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a)));
  for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){const p=lines[i],q=lines[j];if([q.a,q.b].includes(p.a)||[q.a,q.b].includes(p.b))continue;
    const den=p.ux*q.uy-p.uy*q.ux;if(Math.abs(den)<.3)continue;
    const rx=q.A.x-p.A.x,ry=q.A.y-p.A.y,s=(rx*q.uy-ry*q.ux)/den,u=(rx*p.uy-ry*p.ux)/den;
    if(s<.08*p.len||s>.92*p.len||u<.08*q.len||u>.92*q.len)continue;
    const L=Math.min(p.len,q.len);
    // (an H behind the thick front of a ring, drawn without a gap)
    if(told.has(p.k)!==told.has(q.k)){const [b,o]=told.has(p.k)?[p,q]:[q,p];over.set(b.k,[...(over.get(b.k)||[]),o.k]);continue}
    // the length without ink on either side of the crossing, on the line of the bond that is inked best
    const gap=(m,at,ink)=>{let best=null;const w=Math.min(.35*L,at-.02*m.len,.98*m.len-at);if(w<5)return null;
      for(const o of m.offs){const v=(d)=>{for(const e of [-1,0,1])if(ink(m.A.x+m.ux*d-m.uy*(o+e),m.A.y+m.uy*d+m.ux*(o+e)))return 1;return 0};
        // (up to the letter at an end)
        const [from,to]=m.span??=(()=>{let a=.1*m.len,b=.9*m.len;const hit=(nd,d)=>nd.lab?.boxes?.some(q=>{const x=m.A.x+m.ux*d,y=m.A.y+m.uy*d,e=.15*(t.cap||0);return x>q.x-e&&x<q.x+q.w+e&&y>q.y-e&&y<q.y+q.h+e});while(a<.4*m.len&&hit(m.A,a))a++;while(b>.6*m.len&&hit(m.B,b))b--;return [a,b]})();
        let on=0,n=0;for(let d=from;d<=to;d++)if(Math.abs(d-at)>.3*L){on+=v(d);n++}
        const cover=n?on/n:0;let g1=0,g2=0,r1=0,r2=0;for(let d=1;d<=w;d++){r1=v(at-d)?0:r1+1;r2=v(at+d)?0:r2+1;g1=Math.max(g1,r1);g2=Math.max(g2,r2)}
        if(cover>=.7&&(!best||g1+g2<best.sum))best={sum:g1+g2,min:Math.min(g1,g2)}}
      return best};
    // (where R on a line crosses a ring bond the line to R stays whole)
    {const md=m=>g.types[m.a]==='Md'||g.types[m.b]==='Md';if(md(p)!==md(q)){const [b,o]=md(p)?[q,p]:[p,q];over.set(b.k,[...(over.get(b.k)||[]),o.k]);continue}}
    const edge=Math.max(2,.03*L);
    for(const ink of inks){const x=gap(p,s,ink),y=gap(q,u,ink);if(!x||!y)continue;
      if(x.min>=edge&&y.min<=.3*x.min){over.set(p.k,[...(over.get(p.k)||[]),q.k]);break}
      if(y.min>=edge&&x.min<=.3*y.min){over.set(q.k,[...(over.get(q.k)||[]),p.k]);break}}
    // (no gap on either line: a line clearly thicker than the other one is the front of a ring, and the thin one passes behind it)
    if((over.get(p.k)||[]).includes(q.k)||(over.get(q.k)||[]).includes(p.k))continue;
    const a=thick(p),b=thick(q);
    if(a>=1.7*b)over.set(q.k,[...(over.get(q.k)||[]),p.k]);else if(b>=1.7*a)over.set(p.k,[...(over.get(p.k)||[]),q.k])}
  const at=(a,b)=>g.bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);
  const measured=new Set([...over].flatMap(([k,v])=>[k,...v]));
  const depth=(k,seen=new Set())=>{if(!over.has(k)||seen.has(k))return 0;seen.add(k);return 1+Math.max(...over.get(k).map(x=>depth(x,seen)))};
  const out=new Map();for(const [a,b] of known){const k=at(a,b);if(k>=0&&!measured.has(k))out.set(k,1)}
  for(const k of over.keys())out.set(k,depth(k));
  return [...out].map(([k,d])=>[...g.bonds[k],d])}
// Reads how each bond is drawn from the ink across it. Returns Map(bond index -> {kind, narrow}).
function bondStyles(t,g,f,covered,N,L,fine){
  const inkOf=img=>(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&img[y*t.W+x]};
  const reach=Math.max(3,.22*L);
  const acrossOf=ink=>(x,y,nx,ny)=>{if(!ink(x,y))return 0;let w=1;for(const sg of [1,-1])for(let d=1;d<=reach&&ink(x+sg*nx*d,y+sg*ny*d);d++)w++;return w};
  const weakInk=inkOf(t.weak),across=acrossOf(weakInk),acrossS=t.strong?acrossOf(inkOf(t.strong)):null;
  const prof=[];
  g.bonds.forEach(([a,b],k)=>{
    if(covered.has(a)||covered.has(b))return;
    let A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||A===B)return;
    const A0=A,B0=B;
    {const ta=A.tips?.get(f.get(b)),tb=B.tips?.get(f.get(a));if(ta)A={...A,...ta,kind:'tip'};if(tb)B={...B,...tb,kind:'tip'}}
    // (the line to a symbol of two letters points at its middle or at either letter: the way with the most ink)
    {const aims=n=>n.kind==='label'&&n.lab?.boxes.length===2&&TRACE_METAL.test(n.lab.text||'')?[n,...n.lab.boxes.map(b=>({...n,x:b.x+b.w/2,y:n.lab.boxes[0].y+n.lab.boxes[0].h/2}))]:[n],on=(p,q)=>{let c=0;for(let i=20;i<=80;i++)if(weakInk(p.x+(q.x-p.x)*i/100,p.y+(q.y-p.y)*i/100))c++;return c};
      const P=aims(A),Q=aims(B);if(P.length+Q.length>2){let best=on(A,B)+4;for(const p of P)for(const q of Q){const c=on(p,q);if(c>best){best=c;A=p;B=q}}}}
    const len=Math.hypot(B.x-A.x,B.y-A.y);if(len<6)return;
    const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;
    const s0=A.kind==='label'?.35:.15,s1=B.kind==='label'?.65:.85,w=[],ws=[];
    const off=[];
    for(let d=s0*len;d<=s1*len;d+=1){w.push(across(A.x+ux*d,A.y+uy*d,-uy,ux));if(acrossS)ws.push(acrossS(A.x+ux*d,A.y+uy*d,-uy,ux));
      // where the ink lies across the bond (a wavy line swings from side to side)
      // beside a label the letters would read as a swing: those places are left out
      const px=A.x+ux*d,py=A.y+uy*d,m=reach+.15*(t.cap||L);
      if((t.labels||[]).some(lab=>lab.boxes.some(q=>px>q.x-m&&px<q.x+q.w+m&&py>q.y-m&&py<q.y+q.h+m))){off.push(undefined);continue}
      let sx=0,c=0;for(let e=-Math.round(reach);e<=reach;e++)if(weakInk(px-uy*e,py+ux*e)){sx+=e;c++}off.push(c?sx/c:null)}
    // (where the bond passes along the letters of another label their ink is not its own: the widths on both sides are carried across)
    {const alien=(t.labels||[]).filter(lab=>![A0,B0].some(n=>n.lab===lab||n.kind==='label'&&lab.boxes.some(q=>n.x>q.x-1&&n.x<q.x+q.w+1&&n.y>q.y-1&&n.y<q.y+q.h+1))).flatMap(lab=>lab.boxes);
      if(alien.length){const bad=w.map((_,i)=>{const d=s0*len+i,px=A.x+ux*d,py=A.y+uy*d;return alien.some(q=>px>q.x-2-.1*q.h&&px<q.x+q.w+2+.1*q.h&&py>q.y-2&&py<q.y+q.h+2)});
        if(bad.some(Boolean)&&bad.filter(x=>!x).length>=Math.max(4,.08*w.length))for(const v of [w,ws])if(v.length===bad.length)for(let i=0;i<v.length;i++){if(!bad[i])continue;let p=i-1,q=i;while(q<v.length&&bad[q])q++;const x=p>=0?v[p]:v[q],y=q<v.length?v[q]:v[p];for(let j=i;j<q;j++)v[j]=Math.min(v[j],Math.round(x+(y-x)*(j-p)/(q-p)));i=q}}}
    // (white between a symbol of two letters and the line that ends at its corner)
    {const two=n=>n.kind==='label'&&n.lab?.boxes.length===2&&TRACE_METAL.test(n.lab.text||'');let i=0,j=w.length;if(two(A))while(i<j&&!w[i])i++;if(two(B))while(j>i&&!w[j-1])j--;
      if((i>.25*w.length||w.length-j>.25*w.length)&&j-i>=Math.max(6,.25*L))for(const v of [w,ws,off])if(v.length){v.length=j;v.splice(0,i)}}
    if(w.length>=6)prof.push({k,a,b,w,ws,off});
  });
  const solid=prof.flatMap(p=>p.w.filter(x=>x>0)).sort((x,y)=>x-y);
  if(!solid.length)return new Map();
  const w0=Math.max(1,solid[Math.floor(solid.length*.3)]);
  const med=v=>{v=v.slice().sort((x,y)=>x-y);return v[v.length>>1]||0};
  const out=new Map();
  // the bonds that are surely lines of one width: unbroken, as wide as the others, the same at both ends
  // (the letters of a label at one end hide part of it; a line drawn twice, or thick with blur, is as wide all along)
  const solidS=prof.flatMap(p=>p.ws.filter(x=>x>0)).sort((x,y)=>x-y),w0S=Math.max(1,solidS[Math.floor(solidS.length*.3)]||1);
  out.sure=new Set(prof.filter(({w,ws})=>{let p=0,q=w.length;while(p<q&&!w[p])p++;while(q>p&&!w[q-1])q--;const v=w.slice(p,q),h=Math.max(2,Math.floor(v.length/3));if(q-p<.5*w.length||w0<3||v.length<8)return false;
    // (a slight wedge in heavy lines: its dark core narrows from one end to the other)
    if(ws.length===w.length){const c=ws.slice(p,q).filter(x=>x>0),k=Math.floor(c.length/3),mean=z=>z.reduce((a,b)=>a+b,0)/z.length;if(k>2&&Math.abs(mean(c.slice(0,k))-mean(c.slice(-k)))>.22*w0S+.3)return false}
    // (steps of a slanted line in a small picture thicken it here and there: the lower part of the widths counts)
    const m=[v.slice(0,h),v.slice(h,-h),v.slice(-h)].map(x=>x.slice().sort((a,b)=>a-b)[Math.floor(.35*x.length)]),hi=Math.max(...m),d=hi-Math.min(...m);
    return v.filter(x=>x>0).length>=.88*v.length&&(hi<=1.35*w0+.5&&d<=Math.max(1,.27*w0)||hi<=1.6*w0&&d<=.1*w0)}).map(p=>p.k));
  // a ring bond: the two atoms stay joined without it
  const ringBond=(a,b)=>{const seen=new Set([a]),st=[a];while(st.length){const x=st.pop();for(const y of g.adj[x]){if(x===a&&y===b||seen.has(y))continue;if(y===b)return true;seen.add(y);st.push(y)}}return false};
  const runsOf=w=>{let r=0;for(let i=0;i<w.length;i++)if(w[i]>0&&(i===0||!w[i-1]))r++;return r};
  // hashed wedge: at least three dashes clearly longer than a line is wide, growing toward the wide end
  // (one unbroken piece of dark ink along the bond over more than half of its length: a line measured a little beside its ink, no dashes)
  const oneStroke=(a,b,dark)=>{const src=dark||t.mask0||t.mask,A=N[f.get(a)],B=N[f.get(b)],l=Math.hypot(B.x-A.x,B.y-A.y);if(!(l>8))return false;const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,R=Math.max(3,Math.round(.14*L)),wd=2*R+1,n=Math.floor(l)+1,on=new Uint8Array(n*wd);
    for(let i=0;i<n;i++)for(let e=-R;e<=R;e++){const x=Math.round(A.x+ux*i-uy*e),y=Math.round(A.y+uy*i+ux*e);if(x>=0&&y>=0&&x<t.W&&y<t.H&&src[y*t.W+x])on[i*wd+e+R]=1}
    for(let q=0;q<on.length;q++){if(on[q]!==1)continue;let lo=n,hi=0;const st=[q];on[q]=2;while(st.length){const c=st.pop(),i=c/wd|0,e=c%wd;lo=Math.min(lo,i);hi=Math.max(hi,i);for(const [di,de] of [[1,0],[-1,0],[0,1],[0,-1]]){const y=i+di,x=e+de;if(y>=0&&y<n&&x>=0&&x<wd&&on[y*wd+x]===1){on[y*wd+x]=2;st.push(y*wd+x)}}}
      if(hi-lo>.55*l)return true}
    return false};
  const hashOf=(w,base,a,b)=>{
    const dashes=[];let cur=null;
    w.forEach((x,i)=>{if(x>0){if(!cur){cur={i,w:0};dashes.push(cur)}cur.w=Math.max(cur.w,x)}else cur=null});
    const long=dashes.filter(d=>d.w>=1.3*base);
    if(long.length<3)return null;
    // (dashes follow one another: an empty stretch of nearly half the bond means that the line was measured beside its ink)
    {let gap=0,run=0,on=false;for(const x of w){if(x>0){if(on)gap=Math.max(gap,run);on=true;run=0}else run++}if(gap>.42*w.length)return null}
    let up=0,down=0;for(let i=1;i<dashes.length;i++){if(dashes[i].w>dashes[i-1].w)up++;else if(dashes[i].w<dashes[i-1].w)down++}
    const wa=dashes[0].w,wb=dashes[dashes.length-1].w;
    return Math.max(wa,wb)>=1.8*base&&Math.max(up,down)>=2*Math.min(up,down)?{kind:'hash',narrow:up>=down?a:b}:null};
  // wavy line: the ink swings from one side of the bond to the other at least three times, well beyond a line width
  // (in thick or blurred lines the swing is only about a line width, but then the band the ink covers is much wider than a
  // line, and it swings at least four times)
  const wavyOf=(off,w)=>{const near=off.filter(x=>x===undefined).length,v=off.filter(x=>x!==null&&x!==undefined);if(near>.2*off.length||v.length<.8*(off.length-near)||v.length<12)return false;
    const lo=Math.min(...v),hi=Math.max(...v),mid=(lo+hi)/2,band=.3*(hi-lo);const thick=hi-lo<1.5*w0;if(hi-lo<w0||thick&&med(w.filter(x=>x>0))<1.8*w0)return false;
    // the ink stays off the middle for much of the length (lines that cross or join the bond bend it only in a few places)
    const cen=med(v),apart=v.filter(x=>Math.abs(x-cen)>.25*(hi-lo)).length/v.length;
    // (a tight zigzag in thick lines, twice as wide as a line all along: five swings or more)
    if(thick&&apart>=.28&&med(w.filter(x=>x>0))>=2*w0){let side=0,n=0;for(const x of v){const s=x>mid+.2*(hi-lo)?1:x<mid-.2*(hi-lo)?-1:0;if(s&&s!==side){if(side)n++;side=s}}if(n>=5)return true}
    if(apart<(thick?.35:.45))return false;
    let side=0,swings=0;for(const x of v){const s=x>mid+band?1:x<mid-band?-1:0;if(s&&s!==side){if(side)swings++;side=s}}return swings>=(thick?4:3)};
  // (a short wavy bond to a letter shows little more than one wave: one unbroken stroke that swings to one side, the other and
  // back, far beyond a line width, about the straight line through it)
  // (not where the bond runs in the ink of heavy bonds for half of its length, and is a line of its own only after them)
  const shortWave=(off,w,a,b)=>{if(w.filter(x=>!(x>0)).length>.4*w.length||ringBond(a,b)||(N[f.get(a)].kind==='label')===(N[f.get(b)].kind==='label'))return false;
    const at=off.map((x,i)=>[i,x]).filter(([,x])=>x!==null&&x!==undefined),n=at.length;if(n<14||at[n-1][0]-at[0][0]>n+1)return false;
    for(let i=1;i<n;i++)if(Math.abs(at[i][1]-at[i-1][1])>1.2*w0)return false;
    const mx=at.reduce((t,p)=>t+p[0],0)/n,my=at.reduce((t,p)=>t+p[1],0)/n;let xy=0,xx=0;for(const [x,y] of at){xy+=(x-mx)*(y-my);xx+=(x-mx)**2}
    const v=at.map(([x,y])=>y-my-xy/xx*(x-mx)),lo=Math.min(...v),hi=Math.max(...v);if(hi-lo<1.5*w0)return false;
    let side=0,swings=0;for(const x of v){const s=x>(hi+lo)/2+.2*(hi-lo)?1:x<(hi+lo)/2-.2*(hi-lo)?-1:0;if(s&&s!==side){if(side)swings++;side=s}}
    // (a line that steps over into the letter shows two swings too, over a longer way)
    return swings>=3||swings>=2&&n<=.26*L};
  // (a short wavy bond to a letter in a small, blurred picture: a band clearly wider than a line whose middle turns back at least
  // three times, each time by half a line width or more; a wedge keeps its middle)
  const blurredWave=(off,w,a,b)=>{if((N[f.get(a)].kind==='label')===(N[f.get(b)].kind==='label')||ringBond(a,b))return false;
    const v=off.filter(x=>x!==null&&x!==undefined);if(v.length<16||v.length<.75*off.length||med(w.filter(x=>x>0))<1.6*w0||Math.max(...v)-Math.min(...v)<w0)return false;
    for(let i=1;i<v.length;i++)if(Math.abs(v[i]-v[i-1])>1.2*w0)return false;
    // (a stroke that widens evenly from end to end is a wedge, whatever the lines it crosses do to its middle)
    {const p=w.map((y,i)=>[i,y]).filter(q=>q[1]>0),n=p.length,mx=p.reduce((t,q)=>t+q[0],0)/n,my=p.reduce((t,q)=>t+q[1],0)/n;let xy=0,xx=0,yy=0;for(const [x,y] of p){xy+=(x-mx)*(y-my);xx+=(x-mx)**2;yy+=(y-my)**2}
      const k=xx?xy/xx:0,e0=my-k*mx,e1=my+k*(w.length-1-mx);if(yy&&xy*xy/(xx*yy)>.9&&Math.max(e0,e1)>1.7*Math.min(e0,e1))return false}
    let turns=0,dir=0,lo=v[0],hi=v[0];for(const x of v){if(dir>=0&&x>hi)hi=x;if(dir<=0&&x<lo)lo=x;
      if(dir>=0&&hi-x>=.5*w0){if(dir)turns++;dir=-1;lo=x}else if(dir<=0&&x-lo>=.5*w0){if(dir)turns++;dir=1;hi=x}}
    return turns>=2&&Math.max(...v)-Math.min(...v)>=1.1*w0};
  // a line of even width that is suddenly much wider at one end runs into the ink of a neighbouring wedge there: a plain line
  // (in a ring: of one width over seven tenths, and only the end in the corner with a broad one, two and a half times as wide at once)
  const bent=w=>[w,w.slice().reverse()].some(v=>{let i=0;while(i<v.length&&v[i]>0&&v[i]<=1.45*w0)i++;return i>=.7*v.length&&i<v.length&&v.slice(i+1).every(x=>x>=2.3*w0)});
  const steps=w=>{for(const v of [w,w.slice().reverse()]){let i=0;while(i<v.length&&v[i]>0&&v[i]<=1.3*w0)i++;if(i>=.55*v.length&&i<v.length&&v[i]-v[i-1]>=w0)return true}return false};
  // 1 or 2: an even wedge narrow at the first or the second atom; -1: widening, but not clearly a wedge; 0: a plain line.
  // Where the bond leaves a junction of heavy lines the ink of the other bonds is left out.
  const fineWedge=(w,w0)=>{const m0=med(w.filter(x=>x>0));let lo=0,hi=w.length;while(lo<.3*w.length&&w[lo]>1.35*m0)lo++;while(hi>.7*w.length&&w[hi-1]>1.35*m0)hi--;
    const v=w.slice(lo,hi),n=v.length,third=Math.max(2,Math.floor(n/3));if(n<6)return 0;
    const wa=med(v.slice(0,third)),wb=med(v.slice(n-third)),mid=med(v.slice(third,n-third)),cut=Math.floor(n*.1),pts=v.map((y,i)=>[i,y]).filter(([i,y])=>y>0&&i>=cut&&i<n-cut),q=pts.length;if(q<4)return 0;
    const mx=pts.reduce((t,p)=>t+p[0],0)/q,my=pts.reduce((t,p)=>t+p[1],0)/q;let sxy=0,sxx=0,syy=0;for(const [x,y] of pts){sxy+=(x-mx)*(y-my);sxx+=(x-mx)**2;syy+=(y-my)**2}
    const slope=sxx?sxy/sxx:0,r2=sxx&&syy?sxy*sxy/(sxx*syy):0,ea=my+slope*(0-mx),eb=my+slope*(n-1-mx),d=Math.abs(eb-ea),top=Math.max(ea,eb);
    if(d>=Math.max(3.5,.35*w0)&&top>=1.5*w0&&r2>=.6&&Math.min(wa,wb,ea,eb)<=1.4*w0&&(wa-mid)*(mid-wb)>=0&&(wa-wb)*(ea-eb)>0)return ea<eb?1:2;
    // (a nearly level line that steps over one row of a small picture: of one width before the step and of another after it, neither far
    // from that of a line. A wedge widens all along)
    {const l=[...v],most=Math.min(.1*w0,Math.max(.3*(Math.max(...l)-Math.min(...l)),1)),flat=z=>Math.max(...z)-Math.min(...z)<=most;let i=1,j=n-1;while(i<n&&flat(l.slice(0,i+1)))i++;while(j>i&&flat(l.slice(j-1)))j--;if(Math.max(...v)<=1.35*w0&&Math.min(i,n-j)>=.2*n&&i+n-j>=.7*n)return 0}
    return d>=Math.max(3.5,.3*w0)&&r2>=.5&&top>=1.4*w0&&Math.min(wa,wb,mid)<1.9*w0?-1:0};
  // A wedge in very heavy lines is no wider than a line at its wide end, but clearly narrower at the other, and widens evenly from
  // end to end, in the faint and in the dark ink: 1 or 2 as above
  const taper=(w,base)=>{let lo=0,hi=w.length;const m0=med(w);for(let i=1;i<.2*w.length;i++){if(w[i-1]-w[i]>=.35*base)lo=i;if(w[w.length-i]-w[w.length-1-i]>=.35*base)hi=w.length-i}
    const v=w.slice(lo,hi),n=v.length;if(n<12||n<.75*w.length||v.some(x=>!x)||!m0)return 0;
    const mx=(n-1)/2,my=v.reduce((t,y)=>t+y,0)/n;let sxy=0,sxx=0,syy=0;v.forEach((y,x)=>{sxy+=(x-mx)*(y-my);sxx+=(x-mx)**2;syy+=(y-my)**2});if(!syy)return 0;
    const ea=my-sxy/sxx*mx,eb=my+sxy/sxx*mx,a=Math.min(ea,eb),b=Math.max(ea,eb);
    return sxy*sxy/(sxx*syy)>=.85&&a<=.75*base&&b>=base&&b>=1.6*a?ea<eb?1:2:0};
  // A slight wedge in heavy lines, or a widening too unclear to tell (refused later). The dark ink decides where the faint ink is
  // unclear. A ring bond counts only where the dark ink widens as well (a coloured highlight or the base of a neighbouring wedge
  // widens it in the faint ink alone), and not where it runs into a heavy bond (perspective drawings: no stereo wedge).
  const heavyAt=(v,k)=>prof.some(p=>p.k!==k&&(p.a===v||p.b===v)&&p.w.filter(x=>x>0).length>=.85*p.w.length&&Math.min(med(p.w.slice(0,p.w.length>>1)),med(p.w.slice(p.w.length>>1)))>=1.4*w0);
  const slight=(k,a,b,w,ws)=>{const fw=fineWedge(w,w0),fs=ws.length===w.length?fineWedge(ws,w0S):0,ring=ringBond(a,b),
      // (in a ring only a bond half again as long as the others, over a bridge)
      long=ring&&!(fw&&fs)&&w.length>1.5*L&&!heavyAt(a,k)&&!heavyAt(b,k);if(!long&&(!fw||ring&&!fs))return null;
    let v=fw>0&&(!ring||fs===fw)?fw:fw<0&&fs>0?fs:-1;
    // a short wedge to a drawn H in a small picture: its dark ink widens evenly toward the H, to half again its narrow width
    if(v<0&&!ring&&ws.length===w.length)for(const [h,x] of [[a,ws.slice().reverse()],[b,ws]]){if(N[f.get(h)]?.text!=='H')continue;
      const q=x.map((y,i)=>[i,y]).filter(([i,y])=>y>0&&i<.9*x.length),n=q.length;if(n<8||n<.8*x.length)continue;
      const mx=q.reduce((t,p)=>t+p[0],0)/n,my=q.reduce((t,p)=>t+p[1],0)/n;let sxy=0,sxx=0,syy=0;for(const [i,y] of q){sxy+=(i-mx)*(y-my);sxx+=(i-mx)**2;syy+=(y-my)**2}
      const e0=my-sxy/sxx*mx,e1=my+sxy/sxx*(x.length-1-mx);if(syy&&sxy>0&&sxy*sxy/(sxx*syy)>=.85&&e1>=1.5*e0)v=h===b?1:2}if(ring&&(v>0?heavyAt(v===1?b:a,k):heavyAt(a,k)||heavyAt(b,k)))return null;
    // (the short hashed wedge to a drawn H in a small picture: its dashes run together in the faint ink, the dark ink breaks up)
    if(v<0&&!ring&&!grey&&ws.length===w.length)for(const [h,o] of [[a,b],[b,a]])if(N[f.get(h)]?.text==='H'&&runsOf(ws)>=3&&ws.filter(x=>!x).length>=.3*ws.length)return {kind:'hash',narrow:o};
    // (a long wedge in a small, blurred picture is wider than a line from its start: it widens evenly over its whole length, in the
    // faint and in the dark ink, to twice the width of a line)
    if((v<0&&!ring||long)&&ws.length===w.length&&w.length>.8*L){const fit=(x,w0)=>{const q=x.map((y,i)=>[i,y]).filter(([,y])=>y>0),n=q.length;if(n<.95*x.length)return 0;const mx=q.reduce((t,p)=>t+p[0],0)/n,my=q.reduce((t,p)=>t+p[1],0)/n;let sxy=0,sxx=0,syy=0;for(const [i,y] of q){sxy+=(i-mx)*(y-my);sxx+=(i-mx)**2;syy+=(y-my)**2}
        const e0=my-sxy/sxx*mx,e1=my+sxy/sxx*(x.length-1-mx);return syy&&sxy*sxy/(sxx*syy)>=.6&&Math.abs(e1-e0)>=.6*w0&&Math.max(e0,e1)>=1.9*w0?e1>e0?1:2:0},x=fit(w,w0);if(x&&x===fit(ws,.5*(w0+w0S)))v=x}
    if(long&&v<0)return null;
    // (in a ring the dark ink grows by two fifths at least: upright lines of a blurred picture waver by less)
    if(ring&&v>0&&ws.length===w.length){const q=ws.map((y,i)=>[i,y]).filter(([,y])=>y>0),n=q.length,mx=q.reduce((t,p)=>t+p[0],0)/n,my=q.reduce((t,p)=>t+p[1],0)/n;let sxy=0,sxx=0;for(const [i,y] of q){sxy+=(i-mx)*(y-my);sxx+=(i-mx)**2}
      const e0=my-sxy/sxx*mx,e1=my+sxy/sxx*(ws.length-1-mx);if(Math.max(e0,e1)<1.4*Math.min(e0,e1))return null}
    // (at the edge of a face shaded in a colour, erased before, the rest of the shade widens a plain ring bond)
    if(v<0&&ring&&t.fills)return null;
    return v>0?{kind:'wedge',narrow:v===1?a:b}:{kind:'unsure'}};
  // (only where the dark ink is whole on most bonds: in a drawing of grey lines the dark ink breaks up along every bond)
  const coverOf=x=>x.filter(v=>v>0).length/x.length,grey=prof.filter(p=>coverOf(p.w)>=.85&&p.ws.length===p.w.length&&coverOf(p.ws)<.8).length>.3*prof.length;
  let fw,rows=null;
  // two groups of line widths, with nothing between them
  // (an upright or level line of a small picture enlarged lies across two pixels, and is wider than the others by half)
  const upright=p=>{const A=N[f.get(p.a)],B=N[f.get(p.b)];return Math.min(Math.abs(A.x-B.x),Math.abs(A.y-B.y))<.06*tdist(A,B)};
  const wide=prof.filter(p=>coverOf(p.w)>=.95).map(p=>med(p.w)/w0),heavy=w0>=7&&wide.length>=6&&wide.filter(x=>x>=1.4).length>=3&&wide.filter(x=>x>=1.4).length<=.5*wide.length&&!wide.some(x=>x>1.2&&x<1.4);
  for(const {k,a,b,w,ws,off} of prof){
    const n=w.length,cover=w.filter(x=>x>0).length/n;
    // (not the line of an R at no fixed place, which crosses the sides of the ring)
    if(!N[f.get(a)]?.open&&!N[f.get(b)]?.open&&(wavyOf(off,w)||shortWave(off,w,a,b)||blurredWave(off,w,a,b))){out.set(k,{kind:'wavy'});continue}
    let runs=runsOf(w);
    // dashes printed on a coloured highlight, or blurred in an enlarged image, join into one solid shape in the faint ink;
    // the dark ink still shows the gaps
    if(!grey&&(cover>=.85||cover>.8&&!ringBond(a,b))&&ws.length===n){const cs=ws.filter(x=>x>0).length/n;
      // (dashes that have run together make a shape wider than a line at one end; a thin grey line only breaks up in the dark ink)
      const ends=[w.slice(0,Math.ceil(n/3)),w.slice(-Math.ceil(n/3))].map(v=>med(v.filter(x=>x>0)));
      if(cs>=.12&&cs<=.8&&Math.max(...ends)>=1.4*w0&&runsOf(ws)>=3){const h=!(ringBond(a,b)&&bent(w))&&hashOf(ws,w0S,a,b);
        // (dark ink in one piece from end to end: a wedge that was measured along its edge)
        if(h&&!(t.strong&&oneStroke(a,b,t.strong))){out.set(k,h);continue}}}
    // (dashes to an end atom run together in the faint ink: along the row the dark ink breaks off, or thins to half, twice or more
    // between places as broad as a line, and grows toward one end; a solid wedge has no such gaps)
    if(!grey&&cover>=.85&&ws.length===n&&!ringBond(a,b)&&(g.adj[a].length===1||g.adj[b].length===1)){
      let gaps=0,top=0,low=Infinity,down=false;for(const x of ws){if(!down){if(x>=.8*w0S)top=Math.max(top,x);if(top&&x<=.5*top){down=true;low=x}}else{low=Math.min(low,x);if(x>=.8*w0S&&low<=.5*x){gaps++;down=false;top=x}}}
      const h=Math.ceil(n/3),wa=med(w.slice(0,h)),wb=med(w.slice(-h)),e=g.adj[a].length===1?a:b,out0=e===b?wb:wa,in0=e===b?wa:wb;
      if(gaps>=2&&out0>=1.4*in0&&out0>=1.4*w0){out.set(k,{kind:'hash',narrow:e===b?a:b});continue}}
    // a short wedge to a letter close by: its narrow end lies in the ink where the other bonds meet; past that place the width
    // drops at once and then grows evenly up to the letter
    {const tipOf=(i,j)=>N[f.get(i)].tips?.get(f.get(j)),ta=tipOf(a,b),tb=tipOf(b,a);
      if(cover>=.95&&!ta!==!tb&&n<.5*L){const v=tb?w:w.slice().reverse();let c=-1;for(let i=1;i<.35*n;i++)if(v[i-1]-v[i]>=.8*w0)c=i;
        if(c>0){const z=v.slice(c),q=Math.max(2,Math.floor(z.length/4)),z0=med(z.slice(0,q)),z1=med(z.slice(-q)),m=med(z.slice(q,-q));
          if(z.length>=10&&z1>=2.2*w0&&z1>=1.25*z0&&m>=z0&&m<=z1){out.set(k,{kind:'wedge',narrow:tb?a:b});continue}}}}
    const third=Math.max(2,Math.floor(n/3)),head=w.slice(0,third),tail=w.slice(n-third);
    if(w0>=.09*L&&ws.length===n){const c=taper(w,w0);if(c&&taper(ws,w0S)===c){out.set(k,{kind:'wedge',narrow:c===1?a:b});continue}}
    if(cover>=.85&&(steps(w)||ringBond(a,b)&&bent(w)))continue;
    if(cover>=.85){
      const wa=med(head),wb=med(tail),mid=med(w.slice(third,n-third));
      // straight-line fit of the width: a wedge widens steadily from one end to the other
      const cut=Math.floor(n*.1),pts=w.map((y,i)=>[i,y]).filter(([i,y])=>y>0&&i>=cut&&i<n-cut),q=pts.length,mx=pts.reduce((t,p)=>t+p[0],0)/q,my=pts.reduce((t,p)=>t+p[1],0)/q;
      let sxy=0,sxx=0,syy=0;for(const [x,y] of pts){sxy+=(x-mx)*(y-my);sxx+=(x-mx)**2;syy+=(y-my)**2}
      const slope=sxx?sxy/sxx:0,r2=sxx&&syy?sxy*sxy/(sxx*syy):0,ea=my+slope*(0-mx),eb=my+slope*(n-1-mx);
      if(Math.max(wa,wb)>=2.2*w0&&Math.max(wa,wb)>=1.7*Math.max(1,Math.min(wa,wb)))out.set(k,{kind:'wedge',narrow:wa<wb?a:b});
      else if(Math.max(ea,eb)>=2.2*w0&&Math.max(ea,eb)>=1.3*Math.max(1,Math.min(ea,eb))&&r2>=.6)out.set(k,{kind:'wedge',narrow:ea<eb?a:b});
      // a short wedge in thick lines (enlarged images) is only about twice the line width at its wide end, but widens evenly
      else if(Math.max(ea,eb)>=1.8*w0&&Math.max(ea,eb)>=1.5*Math.max(1,Math.min(ea,eb))&&r2>=.8&&Math.min(wa,wb)<=1.5*w0)out.set(k,{kind:'wedge',narrow:ea<eb?a:b});
      // (lines of three to five pixels: the widths jump by a pixel; the faint and the dark ink together widen evenly toward the letter,
      // both to nearly twice a line)
      else if(w0>=3&&w0<6&&ws.length===n&&(N[f.get(a)]?.kind==='label')!==(N[f.get(b)]?.kind==='label')&&(()=>{
          const fit=v=>{const q=v.length,mx=(q-1)/2,my=v.reduce((s,x)=>s+x,0)/q;let xy=0,xx=0,yy=0;v.forEach((y,x)=>{xy+=(x-mx)*(y-my);xx+=(x-mx)**2;yy+=(y-my)**2});const e0=my-xy/xx*mx,e1=my+xy/xx*mx;return [e0,e1,yy?xy*xy/xx/yy:0]};
          if(n<9||w.some(x=>!x)||ws.some(x=>!x))return false;const F=fit(w),S=fit(ws),B=fit(w.map((x,i)=>x+ws[i])),to=N[f.get(b)].kind==='label'?1:0;
          return B[2]>=.7&&F[2]>=.5&&S[2]>=.5&&F[to]>=1.75*w0&&S[to]>=1.75*w0S&&F[to]>=1.3*F[1-to]&&S[to]>=1.3*S[1-to]&&Math.max(...w)<=2.6*w0})())out.set(k,{kind:'wedge',narrow:N[f.get(b)].kind==='label'?a:b});
      // (a short stubby wedge to a drawn H starts broad already, and still widens evenly toward the H)
      else if([[a,wb<wa&&ea>eb,ea,eb],[b,wb>wa&&eb>ea,eb,ea]].some(([h,up,hi,lo])=>up&&N[f.get(h)]?.text==='H'&&hi>=2.1*w0&&hi>=1.22*lo&&r2>=.8))out.set(k,{kind:'wedge',narrow:ea<eb?a:b});
      // drawings in heavy lines: a wedge to a substituent is hardly half again as wide as a line, but widens evenly over its whole length
      // (bonds drawn half again as wide as the others over their whole length, where every other bond keeps to one width)
      else if(heavy&&Math.min(wa,wb,mid)>=(w0<9&&upright({a,b})?1.6:1.4)*w0&&Math.max(wa,wb,mid)<=1.25*Math.min(wa,wb,mid))out.set(k,{kind:'bold'});
      else if(fine&&(fw=slight(k,a,b,w,ws)))out.set(k,fw);
      else if(Math.min(wa,wb,mid)>=1.9*w0)out.set(k,{kind:'bold'});
      // (a line width of few pixels is measured roughly: twice the width in the dark ink, and even)
      else if(ws.length===n&&Math.min(wa,wb,mid)>=1.75*w0&&Math.max(wa,wb,mid)<=1.15*Math.min(wa,wb,mid)){const m=[ws.slice(0,third),ws.slice(third,n-third),ws.slice(n-third)].map(med);if(Math.min(...m)>=2*w0S&&Math.max(...m)<=1.2*Math.min(...m))out.set(k,{kind:'bold'})}
    }else if(cover>=.12&&cover<=.8&&runs>=3){
      // neighbouring dashes that touch in the faint ink are still apart in the dark ink (off rings: ring bonds cross labels and other bonds)
      const h=hashOf(w,w0,a,b)||(ws.length===n&&runsOf(ws)>=3&&!ringBond(a,b)?hashOf(ws,w0S,a,b):null);if(h&&!oneStroke(a,b))out.set(k,h);
      // (a hashed bond whose dashes run beside other ink, two of them meeting at the CH2 of a bridge: the row of dashes found on
      // its own lies along this bond)
      else{const A=N[f.get(a)],B=N[f.get(b)],len=Math.hypot(B.x-A.x,B.y-A.y),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,on=p=>Math.abs((p.x-A.x)*uy-(p.y-A.y)*ux)<.08*L,al=p=>(p.x-A.x)*ux+(p.y-A.y)*uy;
        rows=rows||hashBonds(t,L).filter(q=>q.known&&q.blobs?.length>2);
        const q=rows.find(q=>on(q.narrow)&&on(q.wide)&&Math.min(al(q.narrow),al(q.wide))>-.1*L&&Math.max(al(q.narrow),al(q.wide))<len+.1*L&&Math.abs(al(q.wide)-al(q.narrow))>.45*len);
        if(q)out.set(k,{kind:'hash',narrow:al(q.narrow)<al(q.wide)?a:b})}
    }
  }
  // (thick bonds that are whole in the dark ink, clearly apart from the thin ones, are no highlight)
  // (a row of dashes run together in a small picture looks like a bar or a wedge, but its grey values still rise and fall evenly
  // along it: three dips or more, evenly spaced, where a solid bar is of one darkness; not in a picture whose strokes were drawn
  // together, which shows the pixels of the original in the same way)
  if(t.dark&&!t.sharp)for(const [k,d] of [...out]){if(d.kind!=='bold'&&d.kind!=='wedge')continue;const [a,b]=g.bonds[k],A=N[f.get(a)],B=N[f.get(b)],l=Math.hypot(B.x-A.x,B.y-A.y);if(!(l>12))continue;const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,
      at=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?t.dark[y*t.W+x]:0},v=[];
    for(let i=0;i<=l;i++){let m=0;for(let e=-w0;e<=w0;e++)m=Math.max(m,at(A.x+ux*i-uy*e,A.y+uy*i+ux*e));v.push(m)}
    // (the darkest place across the line: the steps of a slanted bar in a small picture leave its middle dark, a gap between dashes is pale all across)
    // (one inked part after the other: the letter at the end of the bond is none of its dashes)
    const top=Math.max(...v),step=Math.max(12,.055*top);if(top<120)continue;
    const row=pale=>{let dips=[],hi=0,lo=1e9,p=-1;const all=[dips];
      for(let i=0;i<v.length;i++){if(v[i]<pale){hi=0;lo=1e9;p=-1;if(dips.length&&pale<.5*top){dips=[];all.push(dips)}continue}
        if(p<0){if(v[i]>hi)hi=v[i];else if(v[i]<hi-step){p=i;lo=v[i]}}
        else if(v[i]<lo){lo=v[i];p=i}else if(v[i]>lo+step){dips.push(p);p=-1;hi=v[i];lo=1e9}}
      return all.some(dips=>{if(dips.length<3)return false;const st=dips.slice(1).map((x,i)=>x-dips[i]),m=st.reduce((x,y)=>x+y,0)/st.length;if(st.some(x=>Math.abs(x-m)>.3*m)||m>.22*L)return false;
        // (only the thin end of a solid wedge wavers so; the dashes go on over all of the inked part)
        let i0=dips[0],i1=dips[dips.length-1];while(i0>0&&v[i0-1]>=pale)i0--;while(i1<v.length-1&&v[i1+1]>=pale)i1++;return !(dips[0]-i0>1.7*m||i1-dips[dips.length-1]>1.7*m)})};
    if(!row(.55*top)&&!row(.35*top))continue;
    const n=d.kind==='wedge'?d.narrow:N[f.get(b)].kind==='label'?a:N[f.get(a)].kind==='label'?b:g.adj[b].length===1?a:b;
    out.set(k,{kind:'hash',narrow:n,...(d.kind==='bold'?{flat:true}:{})})}
  // A drawing set in heavy lines (a small picture): the edges are blurred, so the widths say little, but the amount of ink across a
  // line does not change by blurring. Taken along each single bond it is even for a plain line, even and larger for a bold one and
  // grows evenly along a wedge; what other lines and letters add at single places is passed over.
  if(t.dark&&w0>.115*L){const amount=[];
    g.bonds.forEach(([a,b],k)=>{if((g.order?.[k]||1)!==1||covered.has(a)||covered.has(b))return;const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||A.kind==='label'&&B.kind==='label')return;const l=Math.hypot(B.x-A.x,B.y-A.y);if(l<.5*L)return;
      const ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,R=Math.round(.15*L),p=[],box=[A,B].flatMap(n=>n.lab?.boxes||[]),m=.05*L;
      for(let q=.08;q<=.921;q+=.035){const X=A.x+ux*l*q,Y=A.y+uy*l*q;if(box.some(z=>X>z.x-m-R*Math.abs(uy)&&X<z.x+z.w+m+R*Math.abs(uy)&&Y>z.y-m-R*Math.abs(ux)&&Y<z.y+z.h+m+R*Math.abs(ux)))continue;
        let c=0;for(let e=-R;e<=R;e++){const x=Math.round(X-uy*e),y=Math.round(Y+ux*e);if(x>=0&&y>=0&&x<t.W&&y<t.H)c+=t.dark[y*t.W+x]}p.push([q,c/255])}
      if(p.length<8)return;const sl=[];for(let i=0;i<p.length;i++)for(let j=i+3;j<p.length;j++)sl.push((p[j][1]-p[i][1])/(p[j][0]-p[i][0]));sl.sort((x,y)=>x-y);const sm=sl[sl.length>>1],on=p.map(([q,c])=>c-sm*q).sort((x,y)=>x-y),c0=on[on.length>>1],
        off=p.map(([q,c])=>Math.abs(c-sm*q-c0)).sort((x,y)=>x-y);amount.push({k,a,b,e0:c0,e1:c0+sm,off:off[Math.floor(.6*off.length)],n:p.length})});
    const mids=amount.filter(q=>q.e0>0&&q.e1>0&&Math.abs(q.e1-q.e0)<.1*(q.e0+q.e1)&&q.off<.05*(q.e0+q.e1)).map(q=>(q.e0+q.e1)/2).sort((x,y)=>x-y),base=mids[Math.floor(.35*mids.length)],
      // (where wedges show how thick a thick line is here, a line of hardly more ink than the others is no bold one: a pale coloured rim round it)
      bars=amount.filter(q=>Math.min(q.e0,q.e1)>=1.5*base&&Math.max(q.e0,q.e1)<1.28*Math.min(q.e0,q.e1)).length,
      least=amount.filter(q=>Math.max(q.e0,q.e1)>=3*base&&q.off<.2*base).length>1?1.5:1.2;
    if(mids.length>=8&&base>0)for(const {k,a,b,e0,e1,off} of amount){const d=out.get(k);if(d&&d.kind!=='bold'&&d.kind!=='wedge')continue;const lo=Math.min(e0,e1)/base,hi=Math.max(e0,e1)/base;
      // (a short wedge to an H, with the dashes of another bond beside its narrow end)
      {const h=[a,b].find(x=>N[f.get(x)].text==='H'),wide=h===a?e0:e1;if(h!==undefined&&!d&&off<=.2*base&&wide/base>=1.7&&wide>=1.25*(e0+e1-wide)){out.set(k,bars>3&&wide<1.7*(e0+e1-wide)?{kind:'bold'}:{kind:'wedge',narrow:h===a?b:a});continue}}
      // (a plain line crossed by another one)
      if(off>.09*base){if(d&&off<.3*base&&hi<1.17&&lo>.85)out.delete(k);continue}
      // (ink that ends well before one end is a line beside a letter, no wedge)
      if(lo<-.35&&!d)continue;
      if(hi>=1.45&&hi>=1.28*lo&&lo<=1.42)out.set(k,{kind:'wedge',narrow:e0<e1?a:b});
      else if(lo>=least&&hi<1.28*lo)out.set(k,{kind:'bold'});
      else if(hi<1.17)out.delete(k)}
    // (a double bond at the front, between the wide ends of two wedges or bold lines: measured close to the line only, away from the second one)
    if(mids.length>=8&&base>0)g.bonds.forEach(([a,b],k)=>{if(g.order?.[k]!==2||out.has(k)||covered.has(a)||covered.has(b))return;const A=N[f.get(a)],B=N[f.get(b)];if(!A||!B||A.kind==='label'||B.kind==='label')return;
      if(![a,b].every(x=>[...out].some(([j,d])=>j!==k&&g.bonds[j].includes(x)&&(d.kind==='bold'||d.kind==='wedge'&&d.narrow!==undefined&&d.narrow!==x))))return;
      const l=Math.hypot(B.x-A.x,B.y-A.y),ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,R=Math.round(.13*L),h=[1,-1].map(g=>{const v=[];for(let q=.25;q<=.751;q+=.05){let c=0;for(let e=0;e<=R;e++){const x=Math.round(A.x+ux*l*q-uy*e*g),y=Math.round(A.y+uy*l*q+ux*e*g);if(x>=0&&y>=0&&x<t.W&&y<t.H)c+=t.dark[y*t.W+x]*(e?1:.5)}v.push(c/255)}v.sort((x,y)=>x-y);return v[v.length>>1]});
      if(h[0]+h[1]>=1.15*base)out.set(k,{kind:'bold'})})}
  // (a plain bond to an O that starts in the broad corner of two heavy lines looks like a wedge narrowing to the O: no centre there)
  for(const [k,d] of [...out]){if(d.kind!=='wedge')continue;const [a,b]=g.bonds[k],x=d.narrow,y=x===a?b:a;
    // (or the CH2 of a CH2O group there)
    if(!(N[f.get(x)]?.kind==='label'&&/^(O|OH|HO)$/.test(N[f.get(x)].text||'')||N[f.get(x)]?.kind==='pt'&&g.adj[x].length===2&&g.adj[x].some(z=>z!==y&&g.adj[z].length===1)))continue;
    // (one that widens evenly all the way from the letter is a wedge)
    {const p=prof.find(q=>q.k===k),v=p&&(x===a?p.w:p.w.slice().reverse()),h=v?.length;if(h>=20&&v.every(z=>z>0)){const c=[0,1,2,3,4].map(i=>med(v.slice(Math.floor(i*h/5),Math.floor((i+1)*h/5))));if(c.every((z,i)=>!i||z>=c[i-1]+.15*w0)&&c[2]>=1.5*w0&&c[4]>=1.6*c[0])continue}}
    if([...out].filter(([j,e])=>j!==k&&g.bonds[j].includes(y)&&(e.kind==='bold'||e.kind==='wedge'&&e.narrow!==y)).length>1)out.delete(k)}
  // (a line that runs beside a thick bond at their common corner, or crosses it: away from the ink of that bond it is as thin as the others)
  for(const [k,d] of [...out]){if(d.kind!=='wedge'&&d.kind!=='unsure')continue;const p=prof.find(q=>q.k===k),[a,b]=g.bonds[k],A=N[f.get(a)],B=N[f.get(b)];if(!p||A.kind==='label'||B.kind==='label')continue;
    const l=tdist(A,B),bars=[...out].filter(([j,e])=>j!==k&&e.kind==='bold').map(([j])=>[...g.bonds[j].map(x=>N[f.get(x)]),med((prof.find(z=>z.k===j)?.w||[]).filter(x=>x>0))]).filter(q=>q[0]&&q[1]);if(!bars.length)continue;
    const free=p.w.filter((x,i)=>{const u=.15*l+i,x0=A.x+(B.x-A.x)*u/l,y0=A.y+(B.y-A.y)*u/l;return !bars.some(([P,Q,bw])=>{const m=tdist(P,Q)||1,s=((x0-P.x)*(Q.x-P.x)+(y0-P.y)*(Q.y-P.y))/m;return s>-.15*L&&s<m+.15*L&&Math.abs((x0-P.x)*(Q.y-P.y)-(y0-P.y)*(Q.x-P.x))/m<.5*bw+.7*w0+1})});
    if(free.length>=.25*p.w.length&&free.length>7&&free.length<.95*p.w.length&&free.every(x=>x>0&&x<=1.4*w0+1))out.delete(k)}
  out.w0=w0;out.grey=grey&&!(heavy&&prof.every(p=>coverOf(p.w)<.95||med(p.w)<1.4*w0||coverOf(p.ws)>.9));return out;
}

// A bar (a bold bond of one width) that says "up" as a wedge does, as in many natural product papers: from an atom of four bonds to
// an H, a hetero atom or a carbon that is no stereocentre (two bars may meet at the O of a bridge). Not the front of a ring drawn in perspective (bars and wedges run on from
// it), nor a line in colour made bold to mark it. Returns the centre, or null.
function barCentre(t,g,at,drawn,k,inRing,centre){
  const [a,b]=g.bonds[k],ca=centre(a),cb=centre(b);if(ca===cb||g.order&&g.order[k]!==1)return null;const n=ca?a:b,o=ca?b:a,on=inRing(a,b);
  for(const [j,d] of drawn){if(j===k||d.kind!=='bold'&&d.kind!=='wedge')continue;const q=g.bonds[j];if(q.includes(o)&&!(on&&d.kind==='bold'&&/^[ONS]$/.test(g.types[o])&&centre(q[0]===o?q[1]:q[0]))||on&&q.includes(n)&&inRing(...q))return null}
  if(on&&g.types[o]==='C')return null;
  // (the ring at that atom is seen from the side: a thick bond of it passes in front of another bond, so the bars tell what is near)
  if(!on){const side=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    for(const [j,d] of drawn){const q=g.bonds[j];if(j===k||d.kind!=='bold'||!q.includes(n)||!inRing(...q))continue;const P=at(q[0]),Q=at(q[1]);
      if(P&&Q&&g.bonds.some(([x,y])=>!q.includes(x)&&!q.includes(y)&&at(x)&&at(y)&&side(P,Q,at(x))*side(P,Q,at(y))<0&&side(at(x),at(y),P)*side(at(x),at(y),Q)<0))return null}}
  const A=at(a),B=at(b);let c=0,h=0;for(let s=.3;s<=.7;s+=.05){const x=Math.round(A.x+(B.x-A.x)*s),y=Math.round(A.y+(B.y-A.y)*s);c++;if(t.hue?.[y*t.W+x])h++}
  return h>.5*c?null:n}

// The chair as ChemDraw and textbooks draw it: equal ring bonds in three directions (16.5 degrees down,
// 16.5 degrees up and 58.5 degrees down, then the same in reverse), measured on a standard D-glucose (4C1) drawing.
// Coordinates have y up. Axial bonds are vertical; an equatorial bond is parallel to the ring bonds once removed.
const TRACE_CHAIR=(()=>{const d=[-16.5,16.5,-58.5].map(x=>x*Math.PI/180),steps=[...d,...d.map(x=>x+Math.PI)];
  const P=[[0,0]];for(let k=0;k<5;k++)P.push([P[k][0]+Math.cos(steps[k]),P[k][1]+Math.sin(steps[k])]);
  const m=P.reduce((t,p)=>[t[0]+p[0]/6,t[1]+p[1]/6],[0,0]);return P.map(p=>[p[0]-m[0],p[1]-m[1]])})();
const TRACE_CHAIR_DIRS=(()=>{const P=TRACE_CHAIR,c=P.reduce((m,p)=>[m[0]+p[0]/6,m[1]+p[1]/6],[0,0]);
  return P.map((p,i)=>{const prev=P[(i+5)%6],next=P[(i+1)%6],up=p[1]>prev[1]&&p[1]>next[1];
    const a=P[(i+1)%6],b=P[(i+2)%6],l=Math.hypot(b[0]-a[0],b[1]-a[1]);let e=[(b[0]-a[0])/l,(b[1]-a[1])/l];
    if(e[0]*(p[0]-c[0])+e[1]*(p[1]-c[1])<0)e=[-e[0],-e[1]];
    return [[0,up?1:-1],e]})})();
// A drawn ring is a chair when its opposite bonds are parallel and it is not a flat hexagon (boats and skew boats are left as drawn).
function chairLike(P){
  if(regularGap(P)<TRACE_REGULAR)return false;
  for(let k=0;k<3;k++){
    const u=[P[k+1][0]-P[k][0],P[k+1][1]-P[k][1]],v=[P[(k+4)%6][0]-P[k+3][0],P[(k+4)%6][1]-P[k+3][1]];
    if(Math.abs(u[0]*v[1]-u[1]*v[0])/Math.hypot(...u)/Math.hypot(...v)>Math.sin(12*Math.PI/180))return false;
  }
  return true;
}
// Replaces a drawn chair by the textbook chair in the same orientation. Returns the fitted points, or null for a ring that is not a chair.
function fitChair(P){
  if(!chairLike(P))return null;
  const n=6,mp=P.reduce((m,p)=>[m[0]+p[0]/n,m[1]+p[1]/n],[0,0]),a=P.map(p=>[p[0]-mp[0],p[1]-mp[1]]);
  let best=null;
  for(let shift=0;shift<6;shift++)for(const dir of [1,-1])for(const flip of [1,-1]){
    const b=[...Array(n).keys()].map(i=>{const q=TRACE_CHAIR[((shift+dir*i)%6+6)%6];return [flip*q[0],q[1]]});
    let sxx=0,sxy=0,nb=0;for(let i=0;i<n;i++){sxx+=a[i][0]*b[i][0]+a[i][1]*b[i][1];sxy+=a[i][0]*b[i][1]-a[i][1]*b[i][0];nb+=b[i][0]**2+b[i][1]**2}
    // chairs stay upright (axial bonds vertical): only the drawn side up or upside down
    if(!sxx)continue;
    const c=Math.sign(sxx),s=0,rot=p=>[c*p[0]+s*p[1],-s*p[0]+c*p[1]];
    // the size is the drawn one: mean ring bond lengths are equal
    const side=Q=>Q.reduce((t,p,i)=>t+Math.hypot(p[0]-Q[(i+1)%n][0],p[1]-Q[(i+1)%n][1]),0)/n,k=side(P)/side(b);
    const F=b.map(p=>{const q=rot(p);return [mp[0]+k*q[0],mp[1]+k*q[1]]});
    const e=F.reduce((t,p,i)=>t+(p[0]-P[i][0])**2+(p[1]-P[i][1])**2,0);
    if(!best||e<best.e)best={e,F,dirs:[...Array(n).keys()].map(i=>{const j=((shift+dir*i)%6+6)%6;return TRACE_CHAIR_DIRS[j].map(v=>rot([flip*v[0],v[1]]))})};
  }
  if(!best)return null;
  // the drawing must look like the standard chair, not only have parallel bonds
  const side=P.reduce((t,p,i)=>t+Math.hypot(p[0]-P[(i+1)%n][0],p[1]-P[(i+1)%n][1]),0)/n;
  if(Math.sqrt(best.e/n)>.25*side)return null;
  best.F.dirs=best.dirs;
  return best.F;
}

// Regular polygon of the same size fitted to drawn ring points (either direction). Returns the fitted points.
const TRACE_REGULAR=.08;
// (five-membered rings drawn with their real bond lengths, thiophenes with long C-S bonds, are 0.07 to 0.10 off and are made
// regular too; sugar rings in perspective are 0.3 off and keep their shape, as do the rings of a bridged cage)
const TRACE_FIVE=.14;
// (seven- and eight-membered rings, often drawn by hand, a little out of shape; not those of a bridged cage)
const TRACE_SEVEN=.13;
function fitRegular(P){
  const n=P.length,mp=P.reduce((m,p)=>[m[0]+p[0]/n,m[1]+p[1]/n],[0,0]),a=P.map(p=>[p[0]-mp[0],p[1]-mp[1]]);
  let best=null;
  for(const dir of [1,-1]){
    const b=[...Array(n).keys()].map(k=>[Math.cos(dir*2*Math.PI*k/n),Math.sin(dir*2*Math.PI*k/n)]);
    let sxx=0,sxy=0,nb=0;for(let i=0;i<n;i++){sxx+=a[i][0]*b[i][0]+a[i][1]*b[i][1];sxy+=a[i][0]*b[i][1]-a[i][1]*b[i][0];nb+=b[i][0]**2+b[i][1]**2}
    // (an exact square fitted the wrong way round has no best angle)
    const rr=Math.hypot(sxx,sxy);if(!(rr>1e-6*nb))continue;const k=rr/nb,c=sxx/rr,s=sxy/rr;
    const F=b.map(p=>[mp[0]+k*(c*p[0]+s*p[1]),mp[1]+k*(-s*p[0]+c*p[1])]);
    const e=F.reduce((t,p,i)=>t+(p[0]-P[i][0])**2+(p[1]-P[i][1])**2,0);
    if(!best||e<best.e)best={e,F};
  }
  return best?best.F:P;
}
// RMS distance from the nearest regular polygon, in mean bond lengths.
function regularGap(P){
  const n=P.length,F=fitRegular(P),len=P.reduce((t,p,k)=>t+Math.hypot(p[0]-P[(k+1)%n][0],p[1]-P[(k+1)%n][1]),0)/n;
  return Math.sqrt(F.reduce((t,p,i)=>t+(p[0]-P[i][0])**2+(p[1]-P[i][1])**2,0)/n)/len;
}

// Replaces rings by their ideal shapes (kind: ring -> 'chair' or 'regular'), moving everything attached with them.
// Chair substituents are turned onto the ideal axial or equatorial direction nearest to the drawn one, and their
// bond lengths are adjusted so that heteroatom labels do not overlap. pts (y up) is changed in place.
function snapRings(g,pts,kind,hidden=new Set(),leftward=new Set()){
  const n=pts.length,start=pts.map(p=>p.slice());
  let cur=pts.map(p=>p.slice());
  // fused rings share atoms: fit each ring, average the shared atoms, and repeat
  // (a benzene ring counts for more than the rings fused to it, a five-membered one or a chair: those take up what does not fit)
  const firm=new Map([...kind].map(([q,k])=>[q,k==='regular'&&q.length===6&&q.filter((a,i)=>(g.order?.[g.bonds.findIndex(b=>b.includes(a)&&b.includes(q[(i+1)%6]))]||1)>1).length>1?6:1]));
  // (a five-membered ring set between two six-membered ones hardly counts: it takes up what those leave)
  for(const [q,k] of kind)if(k==='regular'&&q.length===5&&[...kind.keys()].filter(o=>o.length===6&&o.filter(a=>q.includes(a)).length===2).length>1)firm.set(q,.05);
  const mixed=new Set(firm.values()).size>1;
  for(let it=0;it<(mixed?12:4);it++){
    const sum=new Map();
    for(const [q,k] of kind){let F=(k==='chair'?fitChair:fitRegular)(q.map(a=>(mixed&&firm.get(q)>1?start:cur)[a]));if(!F)continue;
      // (turned as it was drawn, not by the rings beside it)
      if(mixed&&firm.get(q)>1){const d=[0,1].map(c=>q.reduce((t,a)=>t+cur[a][c]-start[a][c],0)/6);F=F.map(p=>[p[0]+d[0],p[1]+d[1]])}
      const w=firm.get(q);q.forEach((a,i)=>{const t=sum.get(a)||[0,0,0];sum.set(a,[t[0]+w*F[i][0],t[1]+w*F[i][1],t[2]+w])})}
    for(const [a,t] of sum)cur[a]=[t[0]/t[2],t[1]/t[2]];
  }
  const moved=[...new Set([...kind.keys()].flat())];
  // every other atom moves with the nearest ring atom it hangs from, so drawn substituent directions are kept
  const root=new Map(moved.map(a=>[a,a])),queue=[...moved];
  while(queue.length){const x=queue.shift();for(const y of g.adj[x])if(!root.has(y)){root.set(y,root.get(x));queue.push(y)}}
  for(let a=0;a<n;a++){const o=root.get(a);if(o===undefined)continue;pts[a]=[start[a][0]+cur[o][0]-start[o][0],start[a][1]+cur[o][1]-start[o][1]]}
  const subs=[];
  for(const [q,k] of kind){
    if(k!=='chair')continue;
    const F=fitChair(q.map(a=>cur[a]));if(!F)continue;
    const len=q.reduce((t,a,i)=>t+Math.hypot(pts[a][0]-pts[q[(i+1)%6]][0],pts[a][1]-pts[q[(i+1)%6]][1]),0)/6;
    q.forEach((a,i)=>{
      const out=g.adj[a].filter(j=>!q.includes(j));if(!out.length||out.length>2)return;
      const dirs=F.dirs[i].slice(),vec=j=>[pts[j][0]-pts[a][0],pts[j][1]-pts[a][1]];
      // (a C=O on the chair drawn midway between its two ring bonds, not along the usual direction)
      if(out.length===1&&(g.order?.[g.bonds.findIndex(b=>b.includes(a)&&b.includes(out[0]))]||1)===2){const u=j=>{const v=vec(j),l=Math.hypot(...v)||1;return [v[0]/l,v[1]/l]},p=u(q[(i+5)%6]),r=u(q[(i+1)%6]),x=-p[0]-r[0],y=-p[1]-r[1],l=Math.hypot(x,y),v=vec(out[0]),c=e=>(v[0]*e[0]+v[1]*e[1])/(Math.hypot(...v)||1);
        if(l>.3&&c([x/l,y/l])>Math.max(c(dirs[0]),c(dirs[1])))dirs[0]=dirs[1]=[x/l,y/l]}
      const cosTo=(v,d)=>(v[0]*d[0]+v[1]*d[1])/Math.hypot(...v);
      const pick=out.length===1?[cosTo(vec(out[0]),dirs[0])>cosTo(vec(out[0]),dirs[1])?0:1]:
        cosTo(vec(out[0]),dirs[0])+cosTo(vec(out[1]),dirs[1])>=cosTo(vec(out[0]),dirs[1])+cosTo(vec(out[1]),dirs[0])?[0,1]:[1,0];
      out.forEach((j,m)=>{
        // the branch beyond j, unless it comes back to a snapped ring
        const branch=[j],seen=new Set([a,j]);let closed=false;
        for(let x=0;x<branch.length&&!closed;x++)for(const y of g.adj[branch[x]])if(!seen.has(y)){if(moved.includes(y)){closed=true;break}seen.add(y);branch.push(y)}
        if(closed)return;
        // turn the branch onto the ideal direction with the ring bond length
        const d=dirs[pick[m]],v=vec(j),t0=Math.atan2(d[1],d[0])-Math.atan2(v[1],v[0]),t=t0-2*Math.PI*Math.round(t0/2/Math.PI);
        const c=Math.cos(t),s=Math.sin(t),grow=len-Math.hypot(...v);
        for(const x of branch){const dx=pts[x][0]-pts[a][0],dy=pts[x][1]-pts[a][1];
          pts[x]=[pts[a][0]+c*dx-s*dy+grow*d[0],pts[a][1]+s*dx+c*dy+grow*d[1]]}
        subs.push({a,j,branch,d,len,back:-t});
      });
    });
  }
  // Substituent bonds keep the ring bond length unless labels would overlap other labels or bonds;
  // then they are shortened or lengthened, as in hand-made chair drawings.
  if(subs.length){
    const L=subs[0].len;
    // label size: about 0.45 bond lengths per character, 0.75 high (ACS 1996: 10 pt type, 14.4 pt bonds)
    // (a group written out as one label, BzO or OAc, is three letters wide)
    const chars=x=>{if(g.adj[x].some(y=>hidden.has(y)))return 3;if(g.types[x]==='C')return 0;if(g.types[x]==='H')return 1;const h=Math.max(0,(VALENCE[g.types[x]]||0)-g.adj[x].length);return 1+(h>0)+(h>1)};
    // the H of OH or NH2 is written on the side away from the bond (OH to the right of a bond from the left)
    const box=x=>{const k=chars(x),w=.23*L*k+.08*L;if(k<2)return [pts[x][0],w,.46*L];
      const o=g.adj[x].filter(y=>!hidden.has(y)),dx=o.reduce((t,y)=>t+pts[x][0]-pts[y][0],0),steep=o.length===1&&Math.abs(dx)<.6*Math.abs(pts[x][1]-pts[o[0]][1]),side=(steep?!leftward.has(x):dx>=0)?1:-1;return [pts[x][0]+side*.23*L*(k-1),w,.46*L]};
    // (atoms written inside a label group, the Cl of TCA or the O of Fmoc, are no labels of their own)
    const labels=[...Array(n).keys()].filter(x=>chars(x)&&!hidden.has(x));
    const clash=()=>{let c=0;
      for(let i=0;i<labels.length;i++){const x=labels[i],[cx,wx,hx]=box(x);
        for(let k=i+1;k<labels.length;k++){const y=labels[k];if(g.adj[x].includes(y))continue;const [cy,wy,hy]=box(y);
          c+=Math.max(0,wx+wy-Math.abs(cx-cy))*Math.max(0,hx+hy-Math.abs(pts[x][1]-pts[y][1]))}
        for(const [u,v] of g.bonds){if(u===x||v===x||hidden.has(u)||hidden.has(v))continue;
          for(let t=1;t<10;t++){const px=pts[u][0]+(pts[v][0]-pts[u][0])*t/10,py=pts[u][1]+(pts[v][1]-pts[u][1])*t/10;
            if(Math.abs(px-cx)<wx&&Math.abs(py-pts[x][1])<hx)c+=.02*L*L}}}
      return c};
    const shift=(S,f)=>{const sh=[S.d[0]*f*S.len,S.d[1]*f*S.len];for(const x of S.branch)pts[x]=[pts[x][0]+sh[0],pts[x][1]+sh[1]]};
    // (a bond is not stretched so far that it runs through a label)
    const through=S=>labels.some(x=>{if(x===S.a||x===S.j)return false;const [cx,wx,hx]=box(x);for(let t=1;t<20;t++){const px=pts[S.a][0]+(pts[S.j][0]-pts[S.a][0])*t/20,py=pts[S.a][1]+(pts[S.j][1]-pts[S.a][1])*t/20;if(Math.abs(px-cx)<.8*wx&&Math.abs(py-pts[x][1])<.8*hx)return true}return false});
    for(const S of subs)S.f=0;
    // (a little longer or shorter first; then the direction; then longer still)
    for(const reach of [.21,1]){
    for(let pass=0;pass<4;pass++)for(const S of subs){
      const f0=S.f;shift(S,-f0);
      let best=null;
      for(const f of [0,-.3,-.2,-.1,.1,.2,.35,.5,.7]){if(f>reach)continue;shift(S,f);const c=clash()+(f>.21?.06:.004)*L*L*Math.abs(f)+(f>.21&&through(S)?.5*L*L:0);if(!best||c<best.c-1e-9)best={c,f};shift(S,-f)}
      shift(S,best.f);S.f=best.f;
    }
    // Labels that still meet: the bond goes back towards the direction drawn (two BzO on neighbouring atoms, drawn level)
    if(reach<1)for(const S of subs){const p0=pts[S.a],spin=t=>{const c=Math.cos(t),s=Math.sin(t);for(const x of S.branch){const dx=pts[x][0]-p0[0],dy=pts[x][1]-p0[1];pts[x]=[p0[0]+c*dx-s*dy,p0[1]+s*dx+c*dy]}},c0=clash();
      if(c0<.05*L*L||Math.abs(S.back)<.03||Math.abs(S.back)>.6)continue;
      let best={c:c0,t:0};for(const k of [.5,1]){spin(k*S.back);const c=clash()+.03*L*L*k;if(c<best.c)best={c,t:k*S.back};spin(-k*S.back)}
      if(best.t){spin(best.t);S.back=0;const c=Math.cos(best.t),s=Math.sin(best.t);S.d=[c*S.d[0]-s*S.d[1],s*S.d[0]+c*S.d[1]]}}
    // (what hangs on a CH2, its OBn beside the OBn of the next atom: turned about the CH2 before any bond is stretched over a label)
    if(reach<1)for(const S of subs){if(g.types[S.j]!=='C'||S.branch.length<2||hidden.has(S.j))continue;const p0=pts[S.j],rest=S.branch.filter(x=>x!==S.j),keep=rest.map(x=>pts[x]),c0=clash();if(c0<.05*L*L)continue;
      const turn=t=>{const c=Math.cos(t),s=Math.sin(t);rest.forEach((x,i)=>{const dx=keep[i][0]-p0[0],dy=keep[i][1]-p0[1];pts[x]=[p0[0]+c*dx-s*dy,p0[1]+s*dx+c*dy]})};
      let best={c:c0,t:0};for(const t of [.17,.35,.52,.7])for(const q of [t,-t]){turn(q);const c=clash()+.05*L*L*t;if(c<best.c-1e-9)best={c,t:q}}turn(best.t)}}
  }
}

// Small corrections that make a traced drawing look drawn with a template: chains joined by a single acyclic bond
// are turned so that nearly horizontal or vertical bonds become exact, and regular rings that nearly line up
// across such a bond are moved into line. Chairs keep their ideal axial and equatorial directions.
// Pairs of bonds that cross (no shared atom) in a drawing: tidying must not add any
function crossings(bonds,pts){
  const sd=(P,Q,R)=>(Q[0]-P[0])*(R[1]-P[1])-(Q[1]-P[1])*(R[0]-P[0]);let c=0;
  for(let i=0;i<bonds.length;i++){const [a,b]=bonds[i],A=pts[a],B=pts[b];if(!A||!B)continue;
    for(let j=0;j<i;j++){const [u,v]=bonds[j];if(u===a||u===b||v===a||v===b)continue;const U=pts[u],V=pts[v];if(!U||!V)continue;
      if(sd(A,B,U)*sd(A,B,V)<0&&sd(U,V,A)*sd(U,V,B)<0)c++}}
  return c}
// A chair seen from another side than the usual one (the front ring of a cage, a ring standing upright) keeps what every chair has:
// its opposite bonds are parallel and equally long. A six-membered ring drawn so but for a little is set exactly so; rings that share
// atoms are settled together, atoms of rings set to a regular shape stay, and what hangs on the ring moves along with its atom.
function evenChairs(g,pts,rings,still,hidden){
  if(!rings.length)return;const n=g.types.length,L=(()=>{const v=g.bonds.filter(([a,b])=>a<n&&b<n&&!hidden.has(a)&&!hidden.has(b)).map(([a,b])=>Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])).sort((x,y)=>x-y);return v[v.length>>1]||1.5})();
  const even=q=>{const c=[0,1].map(k=>q.reduce((t,a)=>t+pts[a][k],0)/6);return q.map((a,i)=>{const o=q[(i+3)%6];return [0,1].map(k=>c[k]+(pts[a][k]-pts[o][k])/2)})};
  // (drawn nearly so, and as a chair: no corner straight or doubled back, opposite sides apart)
  const list=rings.filter(q=>{const p=even(q);return q.every((a,i)=>Math.hypot(p[i][0]-pts[a][0],p[i][1]-pts[a][1])<.14*L)&&p.every((u,i)=>{const v=p[(i+1)%6],w=p[(i+2)%6],d=Math.hypot(v[0]-u[0],v[1]-u[1]);return d>.55*L&&d<1.6*L&&Math.abs((v[0]-u[0])*(w[1]-v[1])-(v[1]-u[1])*(w[0]-v[0]))>.12*L*L})});
  if(!list.length)return;const from=pts.map(p=>p.slice()),on=new Set(list.flat());
  for(let t=0;t<60;t++)for(const q of list){const p=even(q);q.forEach((a,i)=>{if(!still.has(a))pts[a]=p[i]})}
  // (rings that cannot all be so at once: as drawn)
  if([...on].some(a=>Math.hypot(pts[a][0]-from[a][0],pts[a][1]-from[a][1])>.2*L)){from.forEach((p,i)=>{pts[i]=p});return}
  const seen=new Set([...on,...still]);
  for(let a=0;a<n;a++){if(seen.has(a))continue;const part=[a],by=[];seen.add(a);for(const x of part)for(const y of g.adj[x]){if(y>=n)continue;if(on.has(y)||still.has(y)){by.push(y)}else if(!seen.has(y)){seen.add(y);part.push(y)}}
    if(!by.length)continue;const d=[0,1].map(k=>by.reduce((t,y)=>t+pts[y][k]-from[y][k],0)/by.length);for(const x of part)pts[x]=[from[x][0]+d[0],from[x][1]+d[1]]}
  // (nor when that brings two atoms nearly onto each other, an OH under a bond of the ring in front)
  for(let a=0;a<n;a++)for(let b=0;b<a;b++){if(hidden.has(a)||hidden.has(b)||g.adj[a].includes(b))continue;const d=Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1]),was=Math.hypot(from[a][0]-from[b][0],from[a][1]-from[b][1]);if(d<.45*L&&was>d+.03*L){from.forEach((p,i)=>{pts[i]=p});return}}
}
function tidyLayout(g,pts,kind){
  const n=pts.length,bonds=g.bonds;if(n<3)return;
  const len=bonds.map(([a,b])=>Math.hypot(pts[a][0]-pts[b][0],pts[a][1]-pts[b][1])).sort((x,y)=>x-y),L=len[len.length>>1];if(!L)return;
  const chair=new Set();for(const [q,k] of kind)if(k==='chair')q.forEach(a=>chair.add(a));
  const drawn=pts.map(v=>v.slice());
  const regular=[...kind].filter(([,k])=>k==='regular').map(([q])=>q);
  // the side of bond (a,b) that holds b, or null when the bond is in a ring
  const side=(a,b)=>{const seen=new Set([a,b]),st=[b];while(st.length){const x=st.pop();for(const y of g.adj[x]){if(x===b&&y===a)continue;if(y===a)return null;if(!seen.has(y)){seen.add(y);st.push(y)}}}seen.delete(a);return seen};
  // (no atoms brought together, and no more crossing bonds than drawn)
  const crossed=crossings(bonds,pts);
  const safe=()=>{for(let i=0;i<n;i++)for(let j=0;j<i;j++)if(!g.adj[i].includes(j)&&Math.hypot(pts[i][0]-pts[j][0],pts[i][1]-pts[j][1])<.45*L)return false;return crossings(bonds,pts)<=crossed};
  const centre=q=>q.reduce((m,a)=>[m[0]+pts[a][0]/q.length,m[1]+pts[a][1]/q.length],[0,0]);
  // (an upright drawing: at least 40% of the bonds within 2 degrees of a multiple of 30)
  const grid=bonds.filter(([a,b])=>{const x=Math.atan2(pts[b][1]-pts[a][1],pts[b][0]-pts[a][0])*180/Math.PI,r=((x%30)+30)%30;return Math.min(r,30-r)<2}).length>=.4*bonds.length;
  // A drawing turned as a whole (most bonds at the same few degrees from the multiples of 30): its uprights are turned as
  // much, so a bond close to the vertical is set to that direction, not to the vertical, and stands straight on its ring
  // (only with a regular six-membered ring to show it: the few bonds of a chain can be read a little off together)
  const tilt=grid||!regular.some(r=>r.length===6)?0:(()=>{const a=bonds.map(([a,b])=>Math.atan2(drawn[b][1]-drawn[a][1],drawn[b][0]-drawn[a][0])*180/Math.PI),d=(x,m)=>{const r=x-m;return r-Math.round(r/30)*30};
    let best=[];for(const m of a){const near=a.filter(x=>Math.abs(d(x,m))<2.5);if(near.length>best.length)best=near.map(x=>m+d(x,m))}
    if(bonds.length<8||best.length<.6*bonds.length)return 0;
    const t=best.reduce((v,x)=>v+x,0)/best.length;return (t-Math.round(t/30)*30)*Math.PI/180})();
  // bridges, nearest to the largest part first; the smaller side moves
  const bridges=[];
  for(const [a,b] of bonds){const sb=side(a,b);if(!sb)continue;const sa=side(b,a);
    const [p,far]=sb.size<=sa.size?[a,sb]:[b,sa];bridges.push({p,q:p===a?b:a,far})}
  bridges.sort((x,y)=>y.far.size-x.far.size);
  for(const {p,q,far} of bridges){
    if([...far].some(x=>chair.has(x))||chair.has(p))continue;
    const keep=pts.map(v=>v.slice());
    const turn=d=>{const c=Math.cos(d),s=Math.sin(d);for(const x of far){const dx=pts[x][0]-pts[p][0],dy=pts[x][1]-pts[p][1];pts[x]=[pts[p][0]+c*dx-s*dy,pts[p][1]+s*dx+c*dy]}};
    // a six-membered ring drawn upright stays so: the bond that joins it follows the ring, its other end keeps its place
    const hexOf=a=>regular.find(r=>r.length===6&&r.includes(a)),up=hexOf(q);
    if(up&&up.every(a=>far.has(a))&&!hexOf(p)&&g.adj[q].length===3&&up.every((a,i)=>{const b=up[(i+1)%6],x=Math.atan2(drawn[b][1]-drawn[a][1],drawn[b][0]-drawn[a][0])*180/Math.PI;return Math.abs(x-Math.round(x/30)*30)<2.5})){
      const c=centre(up),o=Math.atan2(pts[q][1]-c[1],pts[q][0]-c[0]),now=Math.atan2(pts[p][1]-pts[q][1],pts[p][0]-pts[q][0]),d=Math.atan2(Math.sin(o-now),Math.cos(o-now)),l0=Math.hypot(pts[p][0]-pts[q][0],pts[p][1]-pts[q][1]),l=Math.abs(l0-L)<.1*L?L:l0;
      if(Math.abs(d)<20*Math.PI/180){const v=[pts[p][0]-l*Math.cos(o)-pts[q][0],pts[p][1]-l*Math.sin(o)-pts[q][1]];for(const x of far)pts[x]=[pts[x][0]+v[0],pts[x][1]+v[1]];
        if(safe())continue;pts.splice(0,n,...keep)}}
    const ang=Math.atan2(pts[q][1]-pts[p][1],pts[q][0]-pts[p][0]),wrap=d=>Math.atan2(Math.sin(d),Math.cos(d));
    // the ideal direction of the bond from p: outward from a ring (A), 120 degrees along a chain (B),
    // straight through a triple bond or an allene (C), 120 degrees around a three-bonded atom (D)
    const others=g.adj[p].filter(x=>x!==q),dir=x=>Math.atan2(pts[x][1]-pts[p][1],pts[x][0]-pts[p][0]);
    const ord=(x,y)=>g.order?.[bonds.findIndex(([u,v])=>u===x&&v===y||u===y&&v===x)]||1;
    let target=null,tol=8*Math.PI/180;
    const linear=others.length===1&&(ord(p,q)===3||ord(p,others[0])===3||ord(p,q)===2&&ord(p,others[0])===2);
    if(chair.has(p)||g.types[q]==='H'&&chair.size);
    else if(linear){target=dir(others[0])+Math.PI;tol=15*Math.PI/180}
    else if(others.length===1){const o=dir(others[0]),sg=Math.sign(wrap(ang-o))||1;target=o+sg*2*Math.PI/3}
    else if(others.length===2){const v=others.map(x=>[Math.cos(dir(x)),Math.sin(dir(x))]),mx=v[0][0]+v[1][0],my=v[0][1]+v[1][1];
      if(Math.hypot(mx,my)>.2)target=Math.atan2(-my,-mx)}
    let snapped=false;
    // a bond drawn nearly upright or level (within 6 degrees: the =CH2 of a vinyl group, an upright CH3 or OH, an upright
    // link in a side chain) is made exact before the ideal angle to its neighbour, which may itself be a little off
    {const ax=Math.round((ang-tilt)/(Math.PI/2))*Math.PI/2+tilt,d=ax-ang;
      // (the bond of a regular six-membered ring follows the ring, 120 degrees to both sides, also when the ring is turned)
      const onRing=target!==null&&others.length===2&&regular.some(r=>r.length===6&&r.includes(p)&&others.every(x=>r.includes(x)));
      if(Math.abs(d)<6*Math.PI/180&&!(onRing&&Math.abs(wrap(target-ax))>1.5*Math.PI/180)){if(Math.abs(d)>1e-9)turn(d);snapped=true;target=null}}
    if(target!==null){const d=wrap(target-ang);if(Math.abs(d)>1e-9&&Math.abs(d)<tol){turn(d);snapped=true}}
    // a bond length within a tenth of the usual length: the usual length (the far side moves along the bond)
    {const dx=pts[q][0]-pts[p][0],dy=pts[q][1]-pts[p][1],l=Math.hypot(dx,dy);
      if(l>0&&Math.abs(l-L)>1e-6&&Math.abs(l-L)<.1*L){const k=(L-l)/l;for(const x of far)pts[x]=[pts[x][0]+dx*k,pts[x][1]+dy*k]}}
    // nearly horizontal or vertical (within 6 degrees): exact, unless the bond was just set to its ideal angle
    // (in an upright drawing, most bonds at multiples of 30 degrees, a side holding a regular ring: any multiple of 30, also
    // after the ideal angle, which follows neighbours that may be a little off themselves)
    const ringSide=grid&&regular.some(r=>r.every(a=>far.has(a))),step=ringSide?Math.PI/6:Math.PI/2,ang2=Math.atan2(pts[q][1]-pts[p][1],pts[q][0]-pts[p][0]),snap=Math.round((ang2-tilt)/step)*step+tilt,d=snap-ang2;
    const ringBond=target!==null&&others.length===2&&regular.some(r=>r.length===6&&r.includes(p)&&others.every(x=>r.includes(x)));
    if((ringSide&&!ringBond||!snapped)&&Math.abs(d)>1e-9&&Math.abs(d)<(ringSide?10:6)*Math.PI/180)turn(d);
    // a regular ring on the far side, joined at q: turned about q so that the bond points straight out of the ring (the
    // ring sits symmetric about the bond, as drawn; a few degrees off when read)
    for(const r of regular){if(!r.includes(q)||!r.every(a=>far.has(a)))continue;const c=centre(r),
      d=wrap(Math.atan2(pts[p][1]-pts[q][1],pts[p][0]-pts[q][0])-Math.atan2(pts[q][1]-c[1],pts[q][0]-c[0]));
      if(Math.abs(d)>1e-9&&Math.abs(d)<10*Math.PI/180){const cs=Math.cos(d),sn=Math.sin(d);
        for(const x of far){if(x===q)continue;const dx=pts[x][0]-pts[q][0],dy=pts[x][1]-pts[q][1];pts[x]=[pts[q][0]+cs*dx-sn*dy,pts[q][1]+sn*dx+cs*dy]}}
      break}
    // regular rings on both sides that nearly line up (within a quarter bond) are put in line
    const farRings=regular.filter(r=>r.every(a=>far.has(a))),nearRings=regular.filter(r=>r.every(a=>!far.has(a)));
    let shift=null;
    for(const r1 of farRings)for(const r2 of nearRings){const c1=centre(r1),c2=centre(r2);
      for(const k of [0,1]){const off=c2[k]-c1[k];if(Math.abs(off)>1e-6&&Math.abs(off)<.25*L&&(!shift||Math.abs(off)<Math.abs(shift[k])))shift=k?[0,off]:[off,0]}}
    if(shift)for(const x of far)pts[x]=[pts[x][0]+shift[0],pts[x][1]+shift[1]];
    if(!safe())pts.splice(0,n,...keep);
  }
  {const keep=pts.map(v=>v.slice());symmetrize(g,pts,L,chair);if(!safe())pts.splice(0,n,...keep)}
  // in an upright drawing (at least 40% of the bonds within 2 degrees of a multiple of 30; about 13% by chance), a bond drawn vertical or horizontal comes out
  // a few degrees off when its atom is read beside the line (the centre of a label, a junction with a hashed bond): it is
  // made exact by moving one end, an end atom first, else an atom of two bonds, as long as no other bond changes much
  {const ang=(a,b)=>Math.atan2(pts[b][1]-pts[a][1],pts[b][0]-pts[a][0])*180/Math.PI,off=(x,m)=>{const r=((x%m)+m)%m;return Math.min(r,m-r)};
    const upright=bonds.filter(([a,b])=>off(ang(a,b),30)<2).length;
    if(upright>=.4*bonds.length)for(const [a,b] of bonds){const d=off(ang(a,b),90);if(d<2||d>10)continue;
      for(const [m,o] of [[b,a],[a,b]].sort((x,y)=>g.adj[x[0]].length-g.adj[y[0]].length)){if(g.adj[m].length>2||chair.has?.(m)||regular.some(r=>r.includes(m)))continue;
        const t=Math.round(ang(o,m)/90)*90*Math.PI/180,l=Math.hypot(pts[m][0]-pts[o][0],pts[m][1]-pts[o][1]),keep=pts[m].slice();
        pts[m]=[pts[o][0]+l*Math.cos(t),pts[o][1]+l*Math.sin(t)];
        const ok=g.adj[m].every(q=>{if(q===o)return true;const l0=Math.hypot(keep[0]-pts[q][0],keep[1]-pts[q][1]),l1=Math.hypot(pts[m][0]-pts[q][0],pts[m][1]-pts[q][1]);return Math.abs(l1-l0)<.15*l0});
        if(ok&&safe())break;pts[m]=keep}}}
  {const keep=pts.map(v=>v.slice());if(gridFit(g,pts,drawn,L,chair,regular)&&!safe())pts.splice(0,n,...keep)}
}

// An upright drawing (most bonds at multiples of 30 degrees): every bond takes the multiple of 30 degrees and the usual
// length it was drawn nearest to, and all atoms are placed at once by least squares. Turning one bond after another adds up
// small errors, so that a ring or a side chain far from the start comes out a few degrees off. Bonds drawn otherwise (five-
// membered rings, chairs, long or odd bonds) keep their vector and give way. False when the fit is not used.
function gridFit(g,pts,drawn,L,chair,regular){
  const n=pts.length,bonds=g.bonds,rad=Math.PI/180,vec=(P,a,b)=>[P[b][0]-P[a][0],P[b][1]-P[a][1]],deg=v=>Math.atan2(v[1],v[0])/rad;
  const off=x=>x-Math.round(x/30)*30,plain=bonds.map(([a,b])=>!chair.has(a)&&!chair.has(b));
  if(bonds.filter(([a,b],k)=>plain[k]&&Math.abs(off(deg(vec(drawn,a,b))))<2).length<.4*bonds.length)return false;
  const ringOf=new Map();for(const r of regular)r.forEach((a,i)=>{const b=r[(i+1)%r.length],k=bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);if(k>=0){if(!ringOf.has(k))ringOf.set(k,[]);ringOf.get(k).push(r)}});
  const T=bonds.map(([a,b],k)=>{const v=vec(drawn,a,b),l=Math.hypot(...v),x=deg(v),now=vec(pts,a,b);
    const len=Math.abs(l-L)<.15*L||Math.abs(Math.hypot(...now)-L)<.02*L?L:l;
    if(plain[k]&&Math.abs(off(x))<=6&&!(ringOf.get(k)||[]).some(r=>r.length!==6&&(ringOf.get(k)||[]).length===1)){const t=(x-off(x))*rad;return {t:[len*Math.cos(t),len*Math.sin(t)],w:1,grid:true}}
    return {t:now,w:.1,grid:false}});
  const freed=new Set();
  // the last bond of an end atom (a label read a little beside its line) at the free 120-degree place between two others
  bonds.forEach(([a,b],k)=>{if(T[k].grid||!plain[k])return;for(const [e,o] of [[a,b],[b,a]]){if(g.adj[e].length!==1)continue;
      const other=g.adj[o].filter(x=>x!==e).map(x=>{const j=bonds.findIndex(([u,v])=>u===o&&v===x||u===x&&v===o);return T[j].grid?deg(bonds[j][0]===o?T[j].t:T[j].t.map(z=>-z)):null});
      if(!other.length||other.length>2||other.includes(null))continue;
      // (between two others only one place is free: a label with a subscript, C6H13, is read further beside its line)
      const x=deg(vec(drawn,o,e)),free=other.length===2?deg([-Math.cos(other[0]*rad)-Math.cos(other[1]*rad),-Math.sin(other[0]*rad)-Math.sin(other[1]*rad)]):x,t=Math.round(free/30)*30,gap=y=>Math.abs(((t-y)%360+540)%360-180);
      if(Math.abs(((x-t)%360+540)%360-180)>(other.length===2?24:15)||!other.every(y=>Math.abs(gap(y)-120)<1))continue;
      // (a long label is placed by its first letter, far beyond the end of the line: it takes the usual length and is not held to its place)
      const l0=Math.hypot(...vec(pts,o,e)),l=l0>1.3*L?L:l0,v=[l*Math.cos(t*rad),l*Math.sin(t*rad)];
      // (not onto another atom: closer than four fifths of a bond and closer than now)
      const near=p=>Math.min(...pts.map((q,i)=>i===e||i===o||g.adj[o].includes(i)?Infinity:Math.hypot(q[0]-p[0],q[1]-p[1]))),to=near([pts[o][0]+v[0],pts[o][1]+v[1]]);
      if(to<.8*L&&to<near(pts[e]))continue;
      if(l<l0)freed.add(e);T[k]={t:o===a?v:v.map(z=>-z),w:1,grid:true}}});
  // a regular ring other than a hexagon turns as a whole, by the bonds it shares with a hexagon or the multiple of 30 degrees
  // one of its bonds is drawn nearest to
  for(const r of regular){if(r.length===6||r.some(a=>chair.has(a)))continue;
    const ks=r.map((a,i)=>{const b=r[(i+1)%r.length];return bonds.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a)});if(ks.includes(-1))continue;
    let turn=null;for(const k of ks)if(T[k].grid){const [a,b]=bonds[k],d=((deg(T[k].t)-deg(vec(pts,a,b)))%360+540)%360-180;if(turn===null||Math.abs(d)<Math.abs(turn))turn=d}
    if(turn===null){for(const k of ks){const [a,b]=bonds[k],x=deg(vec(drawn,a,b)),now=deg(vec(pts,a,b)),d=((x-off(x)-now)%360+540)%360-180;if(Math.abs(off(x))<3&&(turn===null||Math.abs(d)<Math.abs(turn)))turn=d}}
    if(turn===null||Math.abs(turn)>12)turn=0;const c=Math.cos(turn*rad),q=Math.sin(turn*rad);
    for(const k of ks){if(T[k].grid)continue;const [a,b]=bonds[k],v=vec(pts,a,b);T[k]={t:[c*v[0]-q*v[1],q*v[0]+c*v[1]],w:.8,grid:false,rigid:true}}}
  // chairs keep their shape
  bonds.forEach(([a,b],k)=>{if(chair.has(a)||chair.has(b))T[k]={t:vec(pts,a,b),w:1,grid:false,rigid:true}});
  const solve=()=>{const P=pts.map(v=>v.slice()),eps=1e-4;
    for(const c of [0,1]){const x=P.map(v=>v[c]),b=x.map(v=>eps*v),A=v=>{const o=v.map(z=>eps*z);bonds.forEach(([i,j],k)=>{const d=T[k].w*(v[j]-v[i]);o[j]+=d;o[i]-=d});return o};
      bonds.forEach(([i,j],k)=>{const d=T[k].w*T[k].t[c];b[j]+=d;b[i]-=d});
      let ax=A(x),res=b.map((z,i)=>z-ax[i]),p=res.slice(),rr=res.reduce((s,z)=>s+z*z,0);
      for(let it=0;it<4*n+50&&rr>1e-12;it++){const Ap=A(p),al=rr/p.reduce((s,z,i)=>s+z*Ap[i],0);for(let i=0;i<n;i++){x[i]+=al*p[i];res[i]-=al*Ap[i]}
        const r2=res.reduce((s,z)=>s+z*z,0);p=res.map((z,i)=>z+r2/rr*p[i]);rr=r2}
      x.forEach((z,i)=>P[i][c]=z)}
    return P};
  let P=null;
  // a bond that cannot take its place (a ring drawn out of shape, a bridge) gives way
  for(let round=0;round<40;round++){P=solve();let worst=-1,e=.02*L;
    bonds.forEach(([a,b],k)=>{if(T[k].w<.5)return;const v=vec(P,a,b),d=Math.hypot(v[0]-T[k].t[0],v[1]-T[k].t[1]);if(d>e){e=d;worst=k}});
    if(worst<0)break;if(T[worst].rigid&&T[worst].w<=.8||!T[worst].rigid){T[worst]={t:vec(pts,...bonds[worst]),w:.1,grid:false}}else return false;
    if(round===39)return false}
  // the drawing is still the same one: no atom far from its place
  const m=[0,1].map(c=>drawn.reduce((s,v,i)=>s+(freed.has(i)?0:v[c]-P[i][c]),0)/(n-freed.size||1));
  if(P.some((v,i)=>!freed.has(i)&&Math.hypot(v[0]+m[0]-drawn[i][0],v[1]+m[1]-drawn[i][1])>.45*L))return false;
  const bad=Q=>bonds.reduce((s,[a,b],k)=>s+(plain[k]?Math.min(6,Math.abs(off(deg(vec(Q,a,b))))):0),0);
  if(bad(P)>bad(pts)+1e-6)return false;
  P.forEach((v,i)=>{pts[i]=v});return true}

// E: a drawing that is nearly mirror-symmetric or symmetric by a half turn (dimers) is made exactly symmetric.
// Atoms are matched within their symmetry class (element, bonds and bond orders), and every bond must map to a bond.
function symmetrize(g,pts,L,chair){
  const n=pts.length;if(n<4||n>150||chair.size)return;
  let cls=g.types.map((t,i)=>t+g.adj[i].length);
  for(let r=0;r<4;r++)cls=cls.map((c,i)=>c+'|'+g.adj[i].map(j=>cls[j]).sort().join(','));
  const bondSet=new Set(g.bonds.map(([a,b])=>a<b?a+','+b:b+','+a)),has=(a,b)=>bondSet.has(a<b?a+','+b:b+','+a);
  let best=null;
  const test=map=>{const pair=[];let err=0;const used=new Set();
    for(let i=0;i<n;i++){const [x,y]=map(pts[i]);let j=-1,d=Infinity;for(let k=0;k<n;k++){if(cls[k]!==cls[i])continue;const e=Math.hypot(pts[k][0]-x,pts[k][1]-y);if(e<d){d=e;j=k}}
      if(d>.15*L)return null;err=Math.max(err,d);pair.push(j);used.add(j)}
    if(used.size!==n||g.bonds.some(([a,b])=>!has(pair[a],pair[b])))return null;
    if(pair.every((j,i)=>j===i))return null;return {pair,err}};
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){if(cls[i]!==cls[j])continue;
    const mx=(pts[i][0]+pts[j][0])/2,my=(pts[i][1]+pts[j][1])/2,ux=pts[j][0]-pts[i][0],uy=pts[j][1]-pts[i][1],ul=Math.hypot(ux,uy);if(ul<1e-6)continue;
    const nx=ux/ul,ny=uy/ul;
    const mirror=([x,y])=>{const t=(x-mx)*nx+(y-my)*ny;return [x-2*t*nx,y-2*t*ny]},half=([x,y])=>[2*mx-x,2*my-y];
    for(const map of [mirror,half]){const r=test(map);if(r&&(!best||r.err<best.err))best={...r,map}}}
  if(!best||best.err<1e-6)return;
  const out=pts.map((p,i)=>{const [x,y]=best.map(pts[best.pair[i]]);return [(p[0]+x)/2,(p[1]+y)/2]});
  pts.splice(0,n,...out);
}

// Configuration of chair ring atoms read from an idealised chair drawing (viewed from above: the lower path between
// the two tips is in front; axial bonds are vertical, equatorial bonds point outward). Returns Map(atom -> CIP label)
// for the ring atoms, or null when there is no idealised chair.
function chairStereo(rd,lines,g,pts,kind,read=cipMap){
  const chairs=[...kind].filter(([,k])=>k==='chair'),out=new Map();if(!chairs.length)return null;
  // (each chair in a frame of its own: two chairs that share atoms have no common one. A centre on which they differ stays out)
  const one=k=>{const c=chair3D(lines,g,pts,k);if(!c)return false;const tags=read(rd,c.block);
    for(const a of c.ringAtoms)if(tags.has(a))out.set(a,out.has(a)&&out.get(a)!==tags.get(a)?null:tags.get(a));return true};
  const shared=chairs.some(([q],i)=>chairs.some(([o],j)=>j>i&&o.some(a=>q.includes(a))));
  if(!(shared?chairs.every(e=>one(new Map([e]))):one(kind)))return null;
  for(const [a,x] of out)if(!x)out.delete(a);
  return out;
}
function chair3D(lines,g,pts,kind){
  const chairs=[...kind].filter(([,k])=>k==='chair').map(([q])=>q);if(!chairs.length)return null;
  const xyz=pts.map(([x,y])=>[x,y,0]),ringAtoms=new Set();
  for(const q of chairs){
    const P=q.map(a=>pts[a]),n=6,L=P.reduce((t,p,i)=>t+Math.hypot(p[0]-P[(i+1)%n][0],p[1]-P[(i+1)%n][1]),0)/n;
    const cy=P.reduce((t,p)=>t+p[1]/n,0),cx=P.reduce((t,p)=>t+p[0]/n,0);
    const up=P.map((p,i)=>p[1]>P[(i+5)%n][1]&&p[1]>P[(i+1)%n][1]?1:-1);
    if(up.some((u,i)=>u===up[(i+1)%n]))return null;
    const left=P.reduce((b,p,i)=>p[0]<P[b][0]?i:b,0),right=P.reduce((b,p,i)=>p[0]>P[b][0]?i:b,0);
    const path=d=>{const o=[];for(let i=(left+d+n)%n;i!==right;i=(i+d+n)%n)o.push(i);return o};
    const A=path(1),B=path(-1),mean=v=>v.reduce((t,i)=>t+P[i][1],0)/v.length;
    const [front,back]=mean(A)<mean(B)?[A,B]:[B,A];
    const depth=P.map((_,i)=>front.includes(i)?.8*L:back.includes(i)?-.8*L:0);
    q.forEach((a,i)=>{xyz[a]=[P[i][0],cy+up[i]*.25*L,depth[i]];ringAtoms.add(a)});
    q.forEach((a,i)=>{const outer=g.adj[a].filter(j=>!q.includes(j));for(const j of outer){
      // (two groups drawn aslant, or both upright: the one that goes further to the axial side is the axial one)
      const dx=pts[j][0]-pts[a][0],dy=pts[j][1]-pts[a][1],o=outer.length===2?outer.find(k=>k!==j):undefined,up2=k=>(pts[k][1]-pts[a][1])*up[i],
        tilt=k=>Math.abs(pts[k][0]-pts[a][0])<.15*Math.hypot(pts[k][0]-pts[a][0],pts[k][1]-pts[a][1]),axial=o!==undefined&&tilt(j)===tilt(o)&&Math.abs(up2(j)-up2(o))>.5*L?up2(j)>up2(o):tilt(j);
      if(axial)xyz[j]=[xyz[a][0],xyz[a][1]+up[i]*L,xyz[a][2]];
      else{const ox=xyz[a][0]-cx,oz=xyz[a][2],k=Math.hypot(ox,oz)||1;xyz[j]=[xyz[a][0]+.9*L*ox/k,xyz[a][1]-up[i]*.3*L,xyz[a][2]+.9*L*oz/k]}}});
  }
  const l=lines.slice(),na=+l[3].slice(0,3),f=v=>v.toFixed(4).padStart(10);
  l[1]=l[1].slice(0,20).padEnd(20)+'3D'+l[1].slice(22);
  for(let i=0;i<na;i++)l[4+i]=f(xyz[i][0])+f(xyz[i][1])+f(xyz[i][2])+l[4+i].slice(30);
  return {block:l.join('\n'),ringAtoms};
}

// A centre drawn with two stereo bonds (a hashed bridge behind and a wedge to OH in front) is read by RDKit from the
// first one listed. The one whose other three bonds spread widest describes the drawing best, so it is listed first.
function firstStereo(lines){
  const l=lines.slice(),na=+l[3].slice(0,3),mb=+l[3].slice(3,6),xy=i=>[+l[4+i].slice(0,10),+l[4+i].slice(10,20)];
  const rows=[];for(let k=0;k<mb;k++){const t=l[4+na+k];rows.push({k,a:+t.slice(0,3)-1,b:+t.slice(3,6)-1,v:+t.slice(9,12)})}
  for(let c=0;c<na;c++){const st=rows.filter(r=>r.a===c&&(r.v===1||r.v===6));if(st.length<2)continue;
    const nb=rows.filter(r=>r.a===c||r.b===c).map(r=>r.a===c?r.b:r.a),[cx,cy]=xy(c);
    const spread=o=>{const t=nb.filter(x=>x!==o).map(x=>{const [x1,y1]=xy(x);return Math.atan2(y1-cy,x1-cx)}).sort((p,q)=>p-q);
      return Math.max(...t.map((v,i)=>i?v-t[i-1]:v+2*Math.PI-t[t.length-1]))};
    const best=st.reduce((p,q)=>spread(q.b)<spread(p.b)?q:p),first=st.reduce((p,q)=>q.k<p.k?q:p);
    if(best!==first){const i=4+na+first.k,j=4+na+best.k;[l[i],l[j]]=[l[j],l[i]];[first.k,best.k]=[best.k,first.k]}}
  return l;
}
// Hashed wedges: rows of short separate dashes lying across the bond. Returns [{narrow,wide,known}] with the two
// end points of each row; known is false when the dashes do not grow toward one end.
function hashBonds(t,L){
  const B=t.blobs||[],n=B.length,out=[];
  // (the primes of an atom number, 1''', are no dashes)
  const num=new Set(numberMarks(t));
  // (nor where the digit itself was not read: upright ticks of one height, their tops level with a loose mark twice as high to the left)
  for(const b of B){const q=b.box;if(!q||num.has(q)||q.w>.75*q.h)continue;const near=(l,r)=>r.x-l.x-l.w>-.2*q.h&&r.x-l.x-l.w<.7*q.h;let c=q,run=[q];
    for(let k=0;k<3;k++){const o=B.find(({box:o})=>o&&o!==c&&near(o,c)&&o.x<c.x&&Math.abs(o.y-q.y)<.2*q.h&&(o.h>1.7*q.h&&o.h<3*q.h&&o.w<.8*o.h||Math.abs(o.h-q.h)<.2*q.h&&Math.abs(o.w-q.w)<.3*q.h))?.box;if(!o)break;if(o.h>1.7*q.h){for(const r of run)num.add(r);break}run.push(o);c=o}}
  const small=B.map(b=>!num.has(b.box)&&b.len<=.6*L&&b.thick<=Math.max(4,.12*L));
  // (also the short stubby dashes of a small drawing enlarged, whose blurred edges make them thick for their length)
  const dash=B.map((b,i)=>small[i]&&b.len>=1.5*b.thick&&b.len>=.05*L||!num.has(b.box)&&b.len<=.3*L&&b.len>=.11*L&&b.thick<=.14*L&&b.len>=1.25*b.thick
    // (the widest dash of a short hashed bond in a drawing set in heavy lines)
    ||!num.has(b.box)&&b.len<=.36*L&&b.thick<=.155*L&&b.len>=2.1*b.thick);
  const par=[...Array(n).keys()],find=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i};
  const idx=par.filter(i=>dash[i]);
  // (or when two more marks lead on in the same steps on the side of the shorter dash, none of them longer than the one before)
  const leads=(a,b,d)=>{let [p,q]=a.len>=b.len?[a,b]:[b,a];for(let k=0;k<2;k++){const ex=2*q.x-p.x,ey=2*q.y-p.y,c=B.find(c=>c!==p&&c!==q&&c.len<=q.len+.02*L&&c.thick<=.14*L&&Math.hypot(c.x-ex,c.y-ey)<.2*d);if(!c)return false;p=q;q=c}return true};
  // (or two dashes alone, one twice as long, set wide apart from a line end or atom of the drawing to a label)
  // (or a third dash of the same length in the same step on the line of the two)
  const evenThree=(a,b,d)=>[[a,b],[b,a]].some(([p,q])=>B.some(c=>c!==p&&c!==q&&Math.hypot(c.x-2*q.x+p.x,c.y-2*q.y+p.y)<.15*d&&[p,q].every(o=>Math.abs(c.len-o.len)<.2*o.len&&Math.abs(c.ux*o.ux+c.uy*o.uy)>.95)));
  const pairTo=(a,b)=>{const [p,q]=a.len<b.len?[a,b]:[b,a];if(q.len<1.8*p.len)return false;const ux=q.x-p.x,uy=q.y-p.y,at=(x,y,l)=>l.boxes.some(b=>Math.hypot(Math.max(b.x-x,0,x-(b.x+b.w)),Math.max(b.y-y,0,y-(b.y+b.h)))<.3*(t.cap||L/3));
    return (t.labels||[]).some(l=>at(q.x+.5*ux,q.y+.5*uy,l))&&(t.graph?.nodes||[]).some((v,i)=>t.graph.adj[i].size&&Math.hypot(v.x-p.x+.7*ux,v.y-p.y+.7*uy)<.2*L)};
  for(let p=0;p<idx.length;p++)for(let q=p+1;q<idx.length;q++){const a=B[idx[p]],b=B[idx[q]],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    // (dashes set wider apart, as in a small drawing enlarged, when one is clearly longer: a hashed wedge, not a dashed line;
    // or when the gap is short beside the dashes themselves: short thick dashes of a small drawing)
    if(d>0&&(d<.25*L||d<.32*L&&(Math.max(a.len,b.len)>=1.25*Math.min(a.len,b.len)||d<1.7*Math.min(a.len,b.len)&&a.len<2*a.thick&&b.len<2*b.thick||leads(a,b,d))||d<.36*L&&evenThree(a,b,d)||d<.4*L&&pairTo(a,b))&&Math.abs(a.ux*b.ux+a.uy*b.uy)>.9&&Math.abs(dx*a.ux+dy*a.uy)<.5*d)par[find(idx[p])]=find(idx[q])}
  const groups=new Map();for(const i of idx){const r=find(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i)}
  const taken=new Set();
  for(const g of groups.values()){
    if(g.length<2)continue;
    const cx=g.reduce((s,i)=>s+B[i].x,0)/g.length,cy=g.reduce((s,i)=>s+B[i].y,0)/g.length;
    let sxx=0,syy=0,sxy=0;for(const i of g){const x=B[i].x-cx,y=B[i].y-cy;sxx+=x*x;syy+=y*y;sxy+=x*y}
    const ang=.5*Math.atan2(2*sxy,sxx-syy),dx=Math.cos(ang),dy=Math.sin(ang);
    // the dashes cross the row
    if(g.reduce((s,i)=>s+Math.abs(B[i].ux*dx+B[i].uy*dy),0)/g.length>.5)continue;
    const mem=new Set(g),pos=i=>(B[i].x-cx)*dx+(B[i].y-cy)*dy;
    // the dots at the narrow end
    for(let grown=true;grown;){grown=false;const s=[...mem].map(pos),lo=Math.min(...s),hi=Math.max(...s);
      for(let i=0;i<n;i++){if(mem.has(i)||taken.has(i)||!small[i]&&!(B[i].len<=.2*L&&B[i].thick<=.16*L)||B[i].len>.3*L)continue;const p=pos(i),off=Math.abs((B[i].x-cx)*dy-(B[i].y-cy)*dx);
        if(off<.07*L&&p>lo-.3*L&&p<hi+.3*L){mem.add(i);grown=true}}}
    // (the wide dashes of a small, blurred picture, too thick for a dash of their own, that go on in the same steps, each at least as long)
    for(let grown=mem.size>=3;grown;){grown=false;const s=[...mem].sort((a,b)=>pos(a)-pos(b)),st=(pos(s[s.length-1])-pos(s[0]))/(s.length-1);
      for(const [e,dir] of [[s[0],-1],[s[s.length-1],1]]){if(B[e].len<Math.max(...s.map(i=>B[i].len))-1)continue;
        const i=B.findIndex((b,i)=>!mem.has(i)&&!taken.has(i)&&!num.has(b.box)&&b.len<=.3*L&&b.thick<=.16*L&&b.len>=.95*B[e].len&&Math.abs(pos(i)-pos(e)-dir*st)<.25*st&&Math.abs((b.x-cx)*dy-(b.y-cy)*dx)<.05*L);if(i>=0){mem.add(i);grown=true;break}}}
    const m=[...mem].sort((a,b)=>pos(a)-pos(b)),s0=pos(m[0]),s1=pos(m[m.length-1]);
    if(s1-s0<.15*L)continue;
    // three dashes, or two with the dots that lead up to them (one dot when the three grow clearly toward one end)
    const steady=dir=>m.every((i,k)=>!k||dir*(B[i].len-B[m[k-1]].len)>1);
    // (two dashes alone, the second clearly longer, whose wide end is at a label: a short hashed bond to O, its narrow
    // dash lost)
    const toLabel=m.length===2&&(()=>{const [p,q]=B[m[0]].len<B[m[1]].len?[B[m[0]],B[m[1]]]:[B[m[1]],B[m[0]]];
      // (or a little longer, when the first dash of the three has run into the corner they start from)
      const ux=q.x-p.x,uy=q.y-p.y,d=Math.hypot(ux,uy)||1,corner=()=>(t.graph?.nodes||[]).some((v,i)=>{if(t.graph.adj[i].size<2)return false;const s=((p.x-v.x)*ux+(p.y-v.y)*uy)/d,o=Math.abs((v.x-p.x)*uy-(v.y-p.y)*ux)/d;return s>1.2*d&&s<2.4*d&&o<.12*L});
      if(q.len<1.3*p.len&&!(q.len>1.1*p.len&&corner()))return false;
      const ex=q.x+(q.x-p.x)*.5,ey=q.y+(q.y-p.y)*.5;
      return (t.labels||[]).some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-ex,0,ex-(b.x+b.w)),Math.max(b.y-ey,0,ey-(b.y+b.h)))<.3*(t.cap||L/3)))})();
    // (three marks in a break of a chain, a line end or an atom of the drawing in line with them on both sides)
    const inBreak=m.length===3&&(()=>{const on=(s,dir)=>(t.graph?.nodes||[]).some((v,i)=>{if(!t.graph.adj[i].size)return false;const p=(v.x-cx)*dx+(v.y-cy)*dy-s,o=Math.abs((v.x-cx)*dy-(v.y-cy)*dx);return p*dir>.08*L&&p*dir<.6*L&&o<.12*L});return on(s0,-1)&&on(s1,1)})();
    // (four or more short dashes across the row, set in even steps on one line, though one of them is blurred)
    const evenRow=m.length>3&&(()=>{const ls=m.map(i=>B[i].len),grows=[1,-1].some(d=>ls.every((x,k)=>!k||d*(x-ls[k-1])>=-1)&&d*(ls[ls.length-1]-ls[0])>.3*Math.min(...ls));const st=m.slice(1).map((i,k)=>pos(i)-pos(m[k]));return Math.max(...st)<1.2*Math.min(...st)&&m.every((i,k)=>(B[i].len>=1.3*B[i].thick||grows&&B[i].len>=1*B[i].thick)&&Math.abs(B[i].ux*dx+B[i].uy*dy)<.6&&Math.abs((B[i].x-cx)*dy-(B[i].y-cy)*dx)<.03*L)})();
    if(g.length<3&&!toLabel&&!inBreak&&!evenRow&&(m.length<3||m.length===3&&!((steady(1)||steady(-1))&&Math.max(B[m[0]].len,B[m[2]].len)>=1.8*Math.min(B[m[0]].len,B[m[2]].len))||
      m.length>3&&m.some((i,k)=>k&&B[i].len<B[m[k-1]].len-1)&&m.some((i,k)=>k&&B[i].len>B[m[k-1]].len+1)))continue;
    for(const i of m)taken.add(i);
    const third=Math.max(1,Math.floor(m.length/3)),avg=v=>v.reduce((s,i)=>s+B[i].len,0)/v.length,a=avg(m.slice(0,third)),b=avg(m.slice(-third));
    const P=s=>({x:cx+s*dx,y:cy+s*dy}),[narrow,wide]=a<=b?[P(s0),P(s1)]:[P(s1),P(s0)];
    out.push({narrow,wide,known:Math.max(a,b)>=1.35*Math.min(a,b),blobs:m});
  }
  // a short hashed bond to a methyl of which a dot and one dash twice as long are left, set out in line from a corner of the
  // drawing, with nothing beside or beyond them
  for(let i=0;i<n;i++){const q=B[i];if(!dash[i]||taken.has(i)||q.len>.3*L||q.len<1.8*q.thick)continue;
    const near=B.map((b,k)=>k).filter(k=>k!==i&&!num.has(B[k].box)&&Math.hypot(B[k].x-q.x,B[k].y-q.y)<.5*L);if(near.length!==1||taken.has(near[0]))continue;
    const p=B[near[0]],ux=q.x-p.x,uy=q.y-p.y,d=Math.hypot(ux,uy);if(q.len<1.8*p.len||d>.35*L||d<.08*L||Math.abs(q.ux*ux+q.uy*uy)>.25*d)continue;
    const on=(v,o,dir,far)=>{const s=((v.x-o.x)*ux+(v.y-o.y)*uy)/d*dir,w=Math.abs((v.x-o.x)*uy-(v.y-o.y)*ux)/d;return s>.05*L&&s<far*L&&w<.12*L},N=t.graph?.nodes||[],adj=t.graph?.adj;
    if(!N.some((v,k)=>adj[k].size>=2&&on(v,p,-1,.4))||N.some((v,k)=>adj[k].size&&on(v,q,1,.8))||(t.labels||[]).some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-q.x,0,q.x-b.x-b.w),Math.max(b.y-q.y,0,q.y-b.y-b.h))<.5*L)))continue;
    taken.add(i);taken.add(near[0]);out.push({narrow:{x:p.x,y:p.y},wide:{x:q.x,y:q.y},known:true,blobs:[near[0],i]})}
  // the dashes of a small hashed wedge as square marks without a direction of their own: four or more in even steps on one line,
  // each a little larger than the one before
  {const sq=B.map((b,i)=>i).filter(i=>!taken.has(i)&&B[i].len<=.2*L&&B[i].len>=.05*L&&B[i].thick<=.14*L&&B[i].len<1.5*B[i].thick);
    for(const p of sq)for(const q of sq){if(p===q||taken.has(p)||taken.has(q))continue;const sx=B[q].x-B[p].x,sy=B[q].y-B[p].y,d=Math.hypot(sx,sy);if(d<.08*L||d>.25*L||B[q].len<B[p].len-.5)continue;
      const row=[p,q];for(let c=q;;){const x=B[c].x+sx,y=B[c].y+sy,z=sq.find(o=>!row.includes(o)&&!taken.has(o)&&Math.hypot(B[o].x-x,B[o].y-y)<.2*d&&B[o].len>=B[c].len-.5);if(z===undefined)break;row.push(z);c=z}
      // (the longer dashes that go on from there in the same steps)
      if(row.length>=4)for(let c=row[row.length-1];;){const x=B[c].x+sx,y=B[c].y+sy,z=B.findIndex((o,i)=>!row.includes(i)&&!taken.has(i)&&!num.has(o.box)&&Math.hypot(o.x-x,o.y-y)<.3*d&&o.len>=B[c].len-.5&&o.len<1.6*B[c].len&&o.len<=.35*L&&o.thick<=.16*L);if(z<0)break;row.push(z);c=z}
      const first=B[p],last=B[row[row.length-1]];if(row.length<4||last.len<1.25*first.len||sq.some(o=>!row.includes(o)&&Math.hypot(B[o].x-first.x+sx,B[o].y-first.y+sy)<.25*d))continue;
      row.forEach(i=>taken.add(i));out.push({narrow:{x:first.x,y:first.y},wide:{x:last.x,y:last.y},known:true,blobs:row})}}
  // a bold drawing: dashes hardly longer than the line is wide. Three or more marks evenly spaced on a straight row,
  // each longer than the one before and long across the row, are read as a hashed wedge growing toward its wide end.
  {const rest=B.map((b,i)=>i).filter(i=>!taken.has(i)&&B[i].len>=.035*L&&B[i].len<=.3*L&&B[i].thick<=.2*L);
    for(const i0 of rest){if(taken.has(i0))continue;
      for(const i1 of rest){if(i1===i0||taken.has(i1))continue;const dx=B[i1].x-B[i0].x,dy=B[i1].y-B[i0].y,d=Math.hypot(dx,dy);
        if(d<.08*L||d>.32*L||B[i1].len<=B[i0].len+1)continue;const ux=dx/d,uy=dy/d,row=[i0,i1];
        for(let more=true;more;){more=false;const p=B[row[row.length-1]],q=B[row[row.length-2]];
          for(const k of rest){if(row.includes(k)||taken.has(k))continue;const vx=B[k].x-p.x,vy=B[k].y-p.y,along=vx*ux+vy*uy,off=Math.abs(vx*uy-vy*ux);
            if(off<.05*L&&along>.7*d&&along<1.4*d&&B[k].len>p.len+(row.length>3?-1:1)){row.push(k);more=true;break}}
          if(row.length>8)break}
        if(row.length<3)continue;
        const across=row.every(k=>B[k].len<1.2*B[k].thick||B[k].len<.06*L||Math.abs(B[k].ux*ux+B[k].uy*uy)<.5);
        if(!across||B[row[row.length-1]].len<1.4*B[row[0]].len)continue;
        // (set wider apart: only from a corner of three lines to a label, both in line with the row)
        if(d>.25*L){const a=B[row[0]],z=B[row[row.length-1]],ex=z.x+.8*dx,ey=z.y+.8*dy;
          if(!(t.graph?.nodes||[]).some((v,i)=>{if(t.graph.adj[i].size<3)return false;const p=(a.x-v.x)*ux+(a.y-v.y)*uy;return p>.3*d&&p<1.5*d&&Math.abs((v.x-a.x)*uy-(v.y-a.y)*ux)<.12*L})||
            !(t.labels||[]).some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-ex,0,ex-b.x-b.w),Math.max(b.y-ey,0,ey-b.y-b.h))<.3*(t.cap||L/3))))continue}
        for(const k of row)taken.add(k);
        const P=k=>({x:B[k].x,y:B[k].y}),first=P(row[0]),last=P(row[row.length-1]),half=.5*d;
        out.push({narrow:{x:first.x-ux*half,y:first.y-uy*half},wide:{x:last.x+ux*half,y:last.y+uy*half},known:true,blobs:row});break}}}
  // a short hashed bond to an H in a drawing set in heavy lines: two or more stubby marks in a row leading to the letter,
  // across the row and longer toward the H (the dash at the stereocentre may have joined the line there)
  for(const lab of t.labels||[]){if(lab.text!=='H'||lab.boxes.length!==1)continue;const hb=lab.boxes[0],hc={x:hb.x+hb.w/2,y:hb.y+hb.h/2};
    const gap=bl=>Math.hypot(Math.max(hb.x-bl.x,0,bl.x-(hb.x+hb.w)),Math.max(hb.y-bl.y,0,bl.y-(hb.y+hb.h)));
    const near=B.map((b,i)=>i).filter(i=>!taken.has(i)&&(small[i]||B[i].len<=.2*L&&B[i].thick<=.14*L&&!num.has(B[i].box))&&B[i].len>=1.1*B[i].thick&&B[i].len<=.3*L&&gap(B[i])<.65*L);
    if(near.length<2)continue;
    const cx=near.reduce((s,i)=>s+B[i].x,0)/near.length,cy=near.reduce((s,i)=>s+B[i].y,0)/near.length,dl=Math.hypot(cx-hc.x,cy-hc.y)||1,ux=(cx-hc.x)/dl,uy=(cy-hc.y)/dl;
    const row=near.filter(i=>Math.abs((B[i].x-hc.x)*uy-(B[i].y-hc.y)*ux)<.08*L&&(Math.abs(B[i].ux*ux+B[i].uy*uy)<.5||B[i].len<.13*L&&B[i].len<1.7*B[i].thick))
      .sort((a,b)=>((B[a].x-hc.x)*ux+(B[a].y-hc.y)*uy)-((B[b].x-hc.x)*ux+(B[b].y-hc.y)*uy));
    if(row.length<2||row.length!==near.length||!row.every((i,k)=>!k||B[i].len<B[row[k-1]].len))continue;
    const pos=i=>(B[i].x-hc.x)*ux+(B[i].y-hc.y)*uy,step=(pos(row[row.length-1])-pos(row[0]))/(row.length-1);
    // (two dashes set wide apart, when a corner where three lines meet lies next in the row)
    const last=pos(row[row.length-1]),corner=()=>row.length===2&&(t.graph?.nodes||[]).some((v,i)=>{if(t.graph.adj[i].size<3)return false;const p=(v.x-hc.x)*ux+(v.y-hc.y)*uy-last,o=Math.abs((v.x-hc.x)*uy-(v.y-hc.y)*ux);return p>.05*L&&p<.4*L&&o<.15*L});
    if(step<.05*L||step>.25*L&&!(step<.42*L&&corner()))continue;
    for(const i of row)taken.add(i);
    const P=v=>({x:hc.x+ux*v,y:hc.y+uy*v});
    out.push({narrow:P(pos(row[row.length-1])+step),wide:P(pos(row[0])-.5*step),known:true,blobs:row})}
  // two dashes alone, equally long, between an H and a corner of the drawing: parallel, crossing the straight way from the letter
  // to a corner where three lines meet
  for(const lab of t.labels||[]){if(lab.text!=='H'||lab.boxes.length!==1||!t.graph)continue;const hb=lab.boxes[0],hc={x:hb.x+hb.w/2,y:hb.y+hb.h/2};
    const near=B.map((b,i)=>i).filter(i=>!taken.has(i)&&small[i]&&B[i].len>=1.8*B[i].thick&&B[i].len>=.1*L&&B[i].len<=.3*L&&Math.hypot(B[i].x-hc.x,B[i].y-hc.y)<L)
      .sort((p,q)=>Math.hypot(B[p].x-hc.x,B[p].y-hc.y)-Math.hypot(B[q].x-hc.x,B[q].y-hc.y));
    if(near.length!==2)continue;const [p,q]=near.map(i=>B[i]),dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d;
    if(d<.1*L||d>.45*L||Math.abs(p.ux*q.ux+p.uy*q.uy)<.95||Math.abs(p.ux*ux+p.uy*uy)>.4||Math.max(p.len,q.len)>1.5*Math.min(p.len,q.len))continue;
    const toH=Math.hypot(p.x-hc.x,p.y-hc.y);if(Math.abs((hc.x-p.x)*uy-(hc.y-p.y)*ux)>.15*L||(hc.x-p.x)*ux+(hc.y-p.y)*uy>0||toH>.65*L)continue;
    const end=t.graph.nodes.filter((nd,i)=>t.graph.adj[i].size>=3).map(nd=>({nd,s:(nd.x-q.x)*ux+(nd.y-q.y)*uy,o:Math.abs((nd.x-q.x)*uy-(nd.y-q.y)*ux)})).filter(x=>x.s>.05*L&&x.s<.45*L&&x.o<.15*L).sort((x,y)=>x.s-y.s)[0];
    if(!end)continue;for(const i of near)taken.add(i);
    out.push({narrow:{x:end.nd.x-ux*.1*L,y:end.nd.y-uy*.1*L},wide:{x:p.x-ux*.5*p.thick,y:p.y-uy*.5*p.thick},known:true,blobs:near})}
  // two dashes alone between a corner of three lines or more and the corner of a C=O, whose lines the widest dash has run into: parallel,
  // the second as long as the first or longer, in even steps from one corner to the other
  if(t.graph)B.forEach((p,i)=>B.forEach((q,j)=>{if(i===j||taken.has(i)||taken.has(j)||!small[i]||!small[j]||p.len<1.2*p.thick||q.len<1.2*q.thick||q.len<.9*p.len||q.len>.35*L)return;
    const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);if(d<.12*L||d>.36*L)return;const ux=dx/d,uy=dy/d;if(Math.abs(p.ux*q.ux+p.uy*q.uy)<.93||Math.abs(q.ux*ux+q.uy*uy)>.35)return;
    if(B.some((b,k)=>k!==i&&k!==j&&!taken.has(k)&&Math.hypot(b.x-(p.x+q.x)/2,b.y-(p.y+q.y)/2)<1.2*d&&b.len<.4*L))return;
    const on=(v,o)=>[((v.x-o.x)*ux+(v.y-o.y)*uy),Math.abs((v.x-o.x)*uy-(v.y-o.y)*ux)],N=t.graph.nodes,A=t.graph.adj;
    const from=N.filter((v,n)=>A[n].size>=3&&(([s,o])=>s<-.08*L&&s>-2.3*d&&o<.1*L)(on(v,p))),to=N.filter((v,n)=>A[n].size===1&&(([s,o])=>s>.5*d&&s<1.6*d&&o<.1*L)(on(v,q))&&(([w])=>tdist(N[w],v)>.35*L&&((N[w].x-v.x)*ux+(N[w].y-v.y)*uy)/tdist(N[w],v)>.6)([...A[n]]));
    if(!from.length||!to.length)return;to.sort((v,w)=>on(v,q)[0]-on(w,q)[0]);taken.add(i);taken.add(j);out.push({narrow:{x:p.x-ux*.4*d,y:p.y-uy*.4*d},wide:{x:to[0].x,y:to[0].y},known:true,blobs:[i,j]})}));
  // the last dots of a short hashed bond to an H in a small picture: two or three small marks on the straight way from a corner of
  // three lines to the letter, all in the part next to the letter, and nothing else beside them
  if(t.graph)for(const lab of t.labels||[]){if(lab.text!=='H'||lab.boxes.length!==1)continue;const hb=lab.boxes[0],hc={x:hb.x+hb.w/2,y:hb.y+hb.h/2},gap=b=>Math.hypot(Math.max(hb.x-b.x,0,b.x-hb.x-hb.w),Math.max(hb.y-b.y,0,b.y-hb.y-hb.h));
    if(t.graph.nodes.some((v,i)=>t.graph.adj[i].size===1&&gap(v)<.3*(t.cap||L/3)))continue;
    const near=B.map((b,i)=>i).filter(i=>!num.has(B[i].box)&&B[i].len<=.25*L&&B[i].thick<=.16*L&&gap(B[i])<.55*L);if(near.length<2||near.length>5||near.some(i=>taken.has(i)))continue;
    const ends=t.graph.nodes.filter((v,i)=>t.graph.adj[i].size>=3&&gap(v)>.35*L&&gap(v)<1.05*L).filter(v=>{const l=tdist(v,hc),ux=(hc.x-v.x)/l,uy=(hc.y-v.y)/l,at=near.map(i=>[(B[i].x-v.x)*ux+(B[i].y-v.y)*uy,Math.abs((B[i].x-v.x)*uy-(B[i].y-v.y)*ux)]).sort((p,q)=>p[0]-q[0]);
      return at.every(([p,o])=>o<.09*L&&p>.2*L&&p<l-.3*(t.cap||L/3))&&at[at.length-1][0]-at[0][0]>.12*L&&at.every(([p],k)=>!k||p-at[k-1][0]<.3*L)});
    if(ends.length!==1)continue;const v=ends[0],l=tdist(v,hc),ux=(hc.x-v.x)/l,uy=(hc.y-v.y)/l;near.forEach(i=>taken.add(i));
    out.push({narrow:{x:v.x+ux*.12*L,y:v.y+uy*.12*L},wide:{x:v.x+ux*(l-.6*(t.cap||L/3)),y:v.y+uy*(l-.6*(t.cap||L/3))},known:true,blobs:near})}
  // a hashed bond to an H whose dashes have run together in a blurred picture: one mark leading away from the letter, whose width
  // goes in and out along it at least twice (a solid wedge grows evenly)
  if(t.strong&&t.W)for(const lab of t.labels||[]){if(lab.text!=='H'||lab.boxes.length!==1)continue;const hb=lab.boxes[0],hc={x:hb.x+hb.w/2,y:hb.y+hb.h/2},cap=t.cap||L/3;
    const near=B.map((b,i)=>i).filter(i=>{const q=B[i].box;return q&&!taken.has(i)&&Math.hypot(Math.max(hb.x-q.x-q.w,0,q.x-hb.x-hb.w),Math.max(hb.y-q.y-q.h,0,q.y-hb.y-hb.h))<.35*cap});
    if(near.length!==1)continue;const q=B[near[0]].box,c={x:q.x+q.w/2,y:q.y+q.h/2},dl=Math.hypot(c.x-hc.x,c.y-hc.y)||1,ux=(c.x-hc.x)/dl,uy=(c.y-hc.y)/dl,ext=(Math.abs(ux)*q.w+Math.abs(uy)*q.h);
    if(ext<.3*L||ext>.9*L||Math.max(q.w,q.h)>.9*L)continue;
    // (the 3 of H3C: low between the H and the next letter on its line)
    if(q.x>=hb.x+hb.w-.1*cap&&q.y>hb.y+.2*hb.h&&t.labels.some(l=>l!==lab&&l.boxes.some(b=>/^[CN]/.test(l.text)&&Math.abs(b.y-hb.y)<.2*cap&&b.x-q.x-q.w>-.15*cap&&b.x-q.x-q.w<.35*cap)))continue;
    const w=[];for(let v=-ext/2;v<=ext/2;v++){let k=0;for(let u=-.35*L;u<=.35*L;u++){const x=Math.round(c.x+ux*v-uy*u),y=Math.round(c.y+uy*v+ux*u);if(x>=q.x&&y>=q.y&&x<q.x+q.w&&y<q.y+q.h&&t.strong[y*t.W+x])k++}w.push(k)}
    const mid=[...w].sort((x,y)=>x-y)[w.length>>1],th=Math.max(3,.13*mid);
    // (a plain line has the width of the lines, dashes are wider)
    if(mid<.1*L&&B[near[0]].len>3*B[near[0]].thick)continue;let dips=0,hi=0,lo=Infinity,down=false;
    for(const k of w){if(!down){hi=Math.max(hi,k);if(k<=hi-th){down=true;lo=k}}else{lo=Math.min(lo,k);if(k>=lo+th){dips++;down=false;hi=k}}}
    if(dips<2)continue;taken.add(near[0]);const P=v=>({x:c.x+ux*v,y:c.y+uy*v});
    out.push({narrow:P(ext/2+.06*L),wide:P(-ext/2),known:true,blobs:[near[0]]})}
  // a short hashed bond to an O in a small picture of which a dot and one larger mark are left: the two alone, on the straight way
  // from a corner of the drawing to the letter
  for(const lab of t.labels||[]){if(!/^(HO|OH|O|MeO|OMe|N|NH|HN|H2N|NH2)$/.test(lab.text)||!t.graph)continue;const cap=t.cap||L/3,k=lab.boxes.length===lab.text.length?[...lab.text].findIndex(c=>c==='O'||c==='N'):-1;if(k<0)continue;
    const b=lab.boxes[k],c={x:b.x+b.w/2,y:b.y+b.h/2},gap=q=>Math.hypot(Math.max(b.x-q.x,0,q.x-b.x-b.w),Math.max(b.y-q.y,0,q.y-b.y-b.h)),size=q=>q.box?q.box.w*q.box.h:q.len*q.thick;
    const e=.08*cap,crumb=q=>(q.area??1e9)<.004*L*L||(t.labels||[]).some(l=>l.boxes.some(b=>q.x>b.x-e&&q.x<b.x+b.w+e&&q.y>b.y-e&&q.y<b.y+b.h+e));
    // (pieces of the letters themselves aside)
    const near=B.map((q,i)=>i).filter(i=>!taken.has(i)&&!num.has(B[i].box)&&B[i].len<=.35*L&&B[i].thick<=.2*L&&gap(B[i])<.8*L&&!crumb({...B[i],area:B[i].box?.area??B[i].area}));if(near.length<2)continue;
    let best=null;t.graph.nodes.forEach((v,i)=>{if(t.graph.adj[i].size<2)return;const d=Math.hypot(v.x-c.x,v.y-c.y);if(d<.6*L||d>1.5*L)return;const ux=(c.x-v.x)/d,uy=(c.y-v.y)/d,s=q=>(q.x-v.x)*ux+(q.y-v.y)*uy,o=q=>Math.abs((q.x-v.x)*uy-(q.y-v.y)*ux);
      const row=near.filter(k=>s(B[k])>.05*L&&s(B[k])<d&&o(B[k])<.17*L).sort((p,q)=>s(B[p])-s(B[q]));if(row.length!==2)return;const [p,q]=row.map(k=>B[k]);
      if(size(q)<1.7*size(p)||s(p)>.45*L||s(q)-s(p)>.5*L||s(q)-s(p)<.12*L||gap(q)>.6*cap||q.len>1.3*q.thick&&Math.abs(q.ux*ux+q.uy*uy)>.75)return;
      const off=o(p)+o(q);if(!best||off<best.off)best={off,row,v,ux,uy,p,q}});
    if(!best)continue;for(const i of best.row)taken.add(i);const {v,ux,uy,p,q}=best;out.push({narrow:{x:p.x-ux*.05*L,y:p.y-uy*.05*L},wide:{x:q.x+ux*.05*L,y:q.y+uy*.05*L},known:true,blobs:best.row})}
  // a faint small hashed bond to a label (HO, over a dotted grid) of which the widest dash alone is left: one lone dash just
  // beside the letters, crossing the way from them; the atom lies further on, across the dash (the builder looks along it)
  for(const lab of t.labels||[]){if(!/^(HO|OH|O|MeO|OMe|N|NH|HN|Me)$/.test(lab.text))continue;const bs=lab.boxes,cap=t.cap||L/3;
    const gap=b=>Math.min(...bs.map(q=>Math.hypot(Math.max(q.x-b.x,0,b.x-(q.x+q.w)),Math.max(q.y-b.y,0,b.y-(q.y+q.h)))));
    // (or the two widest, the second shorter and further on in the row)
    // (not a mark between this label and another: the digit of R1 in R1O)
    const other=b=>(t.labels||[]).some(l=>l!==lab&&l.boxes.some(q=>Math.hypot(Math.max(q.x-b.x,0,b.x-(q.x+q.w)),Math.max(q.y-b.y,0,b.y-(q.y+q.h)))<.6*cap&&!(lab.text==='Me'&&l.text==='H'&&gap(b)<.35*cap&&Math.hypot(Math.max(q.x-b.x,0,b.x-(q.x+q.w)),Math.max(q.y-b.y,0,b.y-(q.y+q.h)))>1.2*gap(b))));
    const near=B.map((b,i)=>i).filter(i=>!taken.has(i)&&B[i].len>=.1*L&&gap(B[i])<.6*cap).sort((p,q)=>gap(B[p])-gap(B[q]));if(near.length<1||near.length>2||near.some(i=>other(B[i]))||out.some(h=>h.known&&[h.wide].some(p=>gap(p)<.5*cap)))continue;const i=near[0],b=B[i];
    if(b.len<.12*L||b.len>.35*L||b.thick>.1*L||b.len<2.5*b.thick)continue;
    const cx=bs.reduce((s,q)=>s+q.x+q.w/2,0)/bs.length,cy=bs.reduce((s,q)=>s+q.y+q.h/2,0)/bs.length,vx=b.x-cx,vy=b.y-cy,vl=Math.hypot(vx,vy)||1;
    let px=-b.uy,py=b.ux;if(px*vx+py*vy<0){px=-px;py=-py}if((px*vx+py*vy)/vl<.8)continue;
    let e=b;if(near.length===2){const c=B[near[1]],wx=c.x-b.x,wy=c.y-b.y,along=wx*px+wy*py;
      if(Math.abs(c.ux*b.ux+c.uy*b.uy)<.9||c.len>=b.len||along<.08*L||along>.3*L||Math.abs(wx*py-wy*px)>.06*L)continue;e=c}
    for(const k of near)taken.add(k);const h=.5*b.thick+.1*L;
    out.push({narrow:{x:e.x+px*h,y:e.y+py*h},wide:{x:b.x-px*h,y:b.y-py*h},known:true,blobs:near})}
  // a drawing set in heavy lines (a line an eighth of a bond wide or more): the dashes of a short hashed bond between a corner and
  // a letter. One to four thick dashes on the straight way from the corner to the letter, across it, in even steps, none shorter
  // than the one before it; the dash at the corner has mostly run into the lines there
  // (or two dashes or more to the free end of a line, where the chain goes on)
  const lineEnds=[];(t.graph?.nodes||[]).forEach((v,n)=>{if(v.kind==='label'||t.graph.adj[n].size!==1)return;const o=t.graph.nodes[[...t.graph.adj[n]][0]];if(Math.hypot(v.x-o.x,v.y-o.y)>.5*L)lineEnds.push({n,boxes:[{x:v.x,y:v.y,w:0,h:0}]})});
  // (the usual width of a line, across the middles of the long ones)
  const lineW=(()=>{const N=t.graph?.nodes||[],v=[];if(!t.mask)return L;N.forEach((A,i)=>{for(const j of t.graph.adj[i]){const B=N[j],l=Math.hypot(B.x-A.x,B.y-A.y);if(j<i||l<.6*L)continue;const nx=-(B.y-A.y)/l,ny=(B.x-A.x)/l,x=(A.x+B.x)/2,y=(A.y+B.y)/2,on=e=>{const X=Math.round(x+nx*e),Y=Math.round(y+ny*e);return X>=0&&Y>=0&&X<t.W&&Y<t.H&&t.mask[Y*t.W+X]};
      let c=[0,1,-1,2,-2].find(on);if(c===undefined)continue;let a=c,b=c;while(on(a-.5)&&c-a<.3*L)a-=.5;while(on(b+.5)&&b-c<.3*L)b+=.5;v.push(b-a+.5)}});v.sort((x,y)=>x-y);return v.length?v[Math.floor(.35*v.length)]:L})();
  if(lineW>=.1*L)for(const lab of [...t.labels||[],...lineEnds]){if(!t.graph||!lab.boxes.length)continue;const cap=t.cap||L/3,end=lab.n!==undefined;
    const free=B.map((b,i)=>i).filter(i=>!taken.has(i)&&!num.has(B[i].box)&&B[i].thick>.12*L&&B[i].thick<=.19*L&&B[i].len<=.42*L&&B[i].len>=1.35*B[i].thick);if(!free.length)break;
    let best=null;for(const [k,b] of lab.boxes.entries()){if(k&&k<lab.boxes.length-1)continue;const c={x:b.x+b.w/2,y:b.y+b.h/2},gap=q=>Math.hypot(Math.max(b.x-q.x,0,q.x-b.x-b.w),Math.max(b.y-q.y,0,q.y-b.y-b.h));
      t.graph.nodes.forEach((v,n)=>{if(t.graph.adj[n].size<2||end&&t.graph.adj[n].has(lab.n))return;const d=Math.hypot(v.x-c.x,v.y-c.y);if(d<.5*L||d>(end?1.35:1.7)*L)return;const ux=(c.x-v.x)/d,uy=(c.y-v.y)/d,s=q=>(q.x-v.x)*ux+(q.y-v.y)*uy,o=q=>Math.abs((q.x-v.x)*uy-(q.y-v.y)*ux);
        const row=free.filter(i=>s(B[i])>.05*L&&s(B[i])<d&&o(B[i])<.14*L&&Math.abs(B[i].ux*ux+B[i].uy*uy)<.45).sort((p,q)=>s(B[p])-s(B[q]));if(!row.length||row.length>4||end&&row.length<2)return;
        const p=B[row[0]],q=B[row[row.length-1]];if(gap(q)>.6*cap||s(p)>.62*L||row.some((i,j)=>j&&B[i].len<B[row[j-1]].len-.02*L))return;
        const st=row.slice(1).map((i,j)=>s(B[i])-s(B[row[j]]));if(st.length&&(Math.max(...st)>.42*L||Math.min(...st)<.12*L||Math.max(...st)>1.4*Math.min(...st)))return;
        if(row.length===1&&(p.len<1.7*p.thick||o(p)>.08*L||gap(p)>.45*cap))return;
        const off=row.reduce((m,i)=>m+o(B[i]),0)/row.length+.1*Math.abs(s(p)-(st[0]||.3*L));if(!best||row.length>best.row.length||row.length===best.row.length&&off<best.off)best={off,row,ux,uy,p,q}})}
    if(!best)continue;for(const i of best.row)taken.add(i);const {ux,uy,p,q}=best;
    out.push({narrow:{x:p.x-ux*.05*L,y:p.y-uy*.05*L},wide:{x:q.x+ux*.05*L,y:q.y+uy*.05*L},known:true,blobs:best.row})}
  // a hashed bond that passes behind a line or wedge in front of it: the dashes on either side of that line, on one straight way,
  // with the ink of the line across the gap between them, are one row
  for(let i=0;i<out.length;i++)for(let j=0;j<out.length;j++){const p=out[i],q=out[j];if(i===j||!p||!q||!p.known||!q.known||p.blobs.length<4||q.blobs.length>3)continue;
    for(const [near,far] of [['wide','narrow'],['narrow','wide']]){const P=p[near],l=Math.hypot(P.x-p[far].x,P.y-p[far].y)||1,ux=(P.x-p[far].x)/l,uy=(P.y-p[far].y)/l,at=q.blobs.map(k=>B[k]).map(b=>({s:(b.x-P.x)*ux+(b.y-P.y)*uy,o:Math.abs((b.x-P.x)*uy-(b.y-P.y)*ux)}));
      if(at.some(a=>a.s<.2*L||a.o>.12*L)||Math.min(...at.map(a=>a.s))>.9*L)continue;const s0=Math.min(...at.map(a=>a.s)),s1=Math.max(...at.map(a=>a.s));
      // (one line across the gap, dark all the way through and white on both sides of it)
      let runs=0,on=false;for(let s=.05*L;s<s0;s+=1){const k=Math.round(P.y+uy*s)*t.W+Math.round(P.x+ux*s),d=!!t.mask?.[k]&&!p.blobs.concat(q.blobs).some(b=>Math.hypot(B[b].x-P.x-ux*s,B[b].y-P.y-uy*s)<.6*B[b].thick);if(d&&!on)runs++;on=d}
      if(runs!==1)continue;
      p[near]={x:P.x+ux*(s1+.05*L),y:P.y+uy*(s1+.05*L)};p.blobs=[...p.blobs,...q.blobs];out.splice(j,1);if(j<i)i--;j=-1;break}}
  // two hashed bonds whose wide ends face each other (the CH2 of a bridge behind the ring): their atom is where the two rows meet
  for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){const p=out[i],q=out[j];if(!p.known||!q.known||p.blobs.length<3||q.blobs.length<3||Math.hypot(p.wide.x-q.wide.x,p.wide.y-q.wide.y)>.6*L)continue;
    const ux=p.wide.x-p.narrow.x,uy=p.wide.y-p.narrow.y,vx=q.wide.x-q.narrow.x,vy=q.wide.y-q.narrow.y,det=ux*vy-uy*vx,ul=Math.hypot(ux,uy),vl=Math.hypot(vx,vy);if(Math.abs(det)<.3*ul*vl)continue;
    const wx=q.wide.x-p.wide.x,wy=q.wide.y-p.wide.y,s=(wx*vy-wy*vx)/det*ul,r=(wx*uy-wy*ux)/det*vl;if(s<0||r<0||s>.5*L||r>.5*L)continue;
    const P={x:p.wide.x+ux/ul*s,y:p.wide.y+uy/ul*s};
    // (the dashes themselves are short loose lines, no atoms)
    const loose=k=>{const seen=new Set([k]),st=[k];for(const i of st)for(const j of t.graph.adj[i])if(!seen.has(j)){seen.add(j);st.push(j);if(seen.size>4)return false}return st.every(i=>Math.hypot(t.graph.nodes[i].x-t.graph.nodes[k].x,t.graph.nodes[i].y-t.graph.nodes[k].y)<.3*L)};
    if((t.graph?.nodes||[]).some((v,k)=>t.graph.adj[k].size&&Math.hypot(v.x-P.x,v.y-P.y)<.35*L&&!loose(k))||(t.labels||[]).some(lab=>lab.boxes.some(b=>P.x>b.x-.2*L&&P.x<b.x+b.w+.2*L&&P.y>b.y-.2*L&&P.y<b.y+b.h+.2*L)))continue;p.wide={...P};q.wide={...P}}
  return out;
}
// Digits written as subscripts after a label letter (NH2, CH3): Map(label -> text with the digits put in).
let traceDigits=null;
function subscripts(t,skip){
  if(!traceDigits){traceDigits=[];const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const font of ['80px Arial, "Liberation Sans", Helvetica, sans-serif','bold 80px Arial, "Liberation Sans", Helvetica, sans-serif'])for(const ch of '2345'){
      ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=font;ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
      const v=letterVector(m,160,160);if(v)traceDigits.push({ch,...v})}}
  // candidates: small separate marks, and single letters read from a digit (3 as s, 2 as Z); a straight stroke (a dash of a
  // hashed wedge ending beside the letter) is no digit
  const cap=t.cap,out=new Map(),marks=[...(t.blobs||[]),...t.labels.filter(l=>l.boxes.length===1&&l.text!=='H'&&l.text!=='O'&&l.text!=='N').map(l=>({box:l.boxes[0],lab:l}))];out.gone=new Set();
  const digit=(s,src)=>{const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=src[(s.y+y)*t.W+s.x+x];
    const q=letterVector(m,s.w,s.h);if(!q)return null;
    let best=[null,0];for(const d of traceDigits){let inter=0,uni=0;for(let i=0;i<q.v.length;i++){inter+=Math.min(q.v[i],d.v[i]);uni+=Math.max(q.v[i],d.v[i])}const sc=inter/(uni+1e-6);if(sc>best[1])best=[d.ch,sc]}
    return best[1]>=.45?best[0]:null};
  for(const lab of t.labels){
    // (an alkyl formula read with its counts, C6H13, is complete)
    if(lab.chain||/^(O|S|N|NH)?C\d{1,2}H\d{1,2}$/.test(lab.text)||lab.text==='OCH3'&&lab.boxes.length===4)continue;
    const add=[];
    // (the letters of a label can stand taller than the median mark of the drawing: the subscript is measured against them)
    const top=Math.max(cap,...lab.boxes.map(q=>q.h));
    // (the hyphen of i-PrO has a box, but no letter in the text)
    const at=k=>lab.boxes.slice(0,k+1).filter(b=>!b.hy).length-1;
    lab.boxes.forEach((b,k)=>{if(b.hy)return;
      for(const bl of marks){const s=bl.box;if(bl.lab===lab||out.gone.has(bl.lab)||skip?.has(bl)||!s||s.h<.35*cap||s.h>.85*top||s.w>.7*top||bl.len>=2.5*bl.thick)continue;
        const gap=s.x-(b.x+b.w);if(gap<-.1*cap||gap>.35*cap)continue;
        if(s.y+s.h/2<b.y+.55*b.h||s.y+s.h>b.y+b.h+.7*cap||s.y>b.y+b.h)continue;
        const d=digit(s,bl.lab?t.weak:t.mask0);if(d&&/^[OS]$/.test(lab.text)&&d>'3')continue;if(d>'3'&&lab.text[at(k)]==='N')continue;if(d){add.push({k:at(k),ch:d,box:s});if(bl.lab)out.gone.add(bl.lab)}}
    });
    // a small letter set low after another letter (the 3 of CH3 read as s) is a digit
    const chars=[...lab.text];
    lab.boxes.forEach((b,k)=>{const p=lab.boxes[k-1];if(!p||b.hy||p.hy||b.h>.85*p.h||b.y+b.h<p.y+p.h+.12*cap)return;const d=digit(b,t.weak);if(d){chars[at(k)]=d;add.push({k:-1,box:b})}});
    if(add.length){let text='';chars.forEach((ch,k)=>{text+=ch;for(const a of add)if(a.k===k)text+=a.ch});out.set(lab,{text,boxes:add.map(a=>a.box),add,chars})}
  }
  return out;
}
// Generic groups written in the drawing (R, R1, R', Ar, PG), alone or with the atoms that carry them (OR, RO, SR, NHR, CO2R,
// RO2C, ROH2C): {text as written, els, bonds [a, b, order], gen {atom: its text}}, atom 0 taking the bond to the structure;
// null for any other text. Letters that differ only in size (o, c, s) and a 2 read as Z are taken as written in these labels.
const GEN_LINKS=[['O','O',['O'],[]],['S','S',['S'],[]],['NH','HN',['N'],[]],['CO2','O2C',['C','O','O'],[[0,1,2],[0,2,1]]],
  ['COO','OOC',['C','O','O'],[[0,1,2],[0,2,1]]],['CH2O','OH2C',['C','O'],[[0,1,1]]]];
// (a ligand known by its name: kept as written)
const LIGAND_NAMES=['XPhos','SPhos','RuPhos','BrettPhos','tBuXPhos','DavePhos','JohnPhos','CyJohnPhos','XantPhos','BINAP','dppf','dppe','dppp','dppb','dba','bpy','phen','cod','nbd','acac','DMSO','THF','MeCN'];
const ligandName=x=>LIGAND_NAMES.find(n=>n.length===(x||'').length&&n.toLowerCase()===x.toLowerCase());
function genericLabel(raw){
  {const n=ligandName(raw);if(n)return {text:n,els:['R'],bonds:[],gen:{0:n}}}
  // (an alkyl group written as its formula, C6H13: kept as written)
  {const m=/^C(\d{1,2})H(\d{1,2})$/.exec(raw||'');if(m&&+m[2]===2*+m[1]+1)return {text:raw,els:['R'],bonds:[],gen:{0:raw}}}
  {const m=/^(O|S|N|NH)(C(\d{1,2})H(\d{1,2}))$/.exec(raw||'');if(m&&+m[4]===2*+m[3]+1)return {text:raw,els:[m[1][0],'R'],bonds:[[0,1,1]],gen:{1:m[2]}}}
  // (a phosphate with an R, OPO3R: the O and the rest as written, its H and charges are not drawn)
  {const m=/^OP[Oo]3(R[1-9]?'?)$/.exec(raw||'');if(m)return {text:'OPO3'+m[1],els:['O','R'],bonds:[[0,1,1]],gen:{1:'PO3'+m[1]}}}
  // (R3N at the end of one bond: an amine or ammonium group, kept as written)
  // (M alone: any metal; Z alone: the third of X, Y and Z)
  if(/^(R3N|NR3|SiR3|R3Si|M|Z)$/.test(raw||''))return {text:raw,els:['R'],bonds:[],gen:{0:raw}};
  const t=(raw||'').replace(/[ocs]/g,x=>x.toUpperCase()).replace(/(?<=[OH])Z/g,'2').replace(/ACy[lI1]/,'Acyl').replace(/Ary[lI1]/,'Aryl').replace(/A[lI1]ky[lI1]/,'Alkyl'),G="(R|X|Y|G|Ar|PG|EWG|Xyl|Acyl|Aryl|Alkyl)([1-9]|'{1,2})?";
  let m=new RegExp('^'+G+'$').exec(t);if(m)return {text:t,els:['R'],bonds:[],gen:{0:t}};
  for(const [fwd,back,els,bonds] of GEN_LINKS){
    m=new RegExp('^'+fwd+G+'$').exec(t)||new RegExp('^'+G+back+'$').exec(t);if(!m)continue;
    const n=els.length;return {text:t,els:[...els,'R'],bonds:[...bonds,[n-1,n,1]],gen:{[n]:m[1]+(m[2]||'')}}}
  return null}
// The index of a generic group: a digit 1-9 set small above or below the line after R (R1, R2), or one or two primes. The
// digit joins the text of its label (subs, as for subscripts); any other mark in that place leaves "?" in the text, so
// the label is refused. Returns the marks read: {box, lab: the label a digit was first read as, owner: the label of the R}.
let traceIndex=null;
function glyphs(chars){const out=[],c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
  for(const font of ['80px Arial, "Liberation Sans", Helvetica, sans-serif','bold 80px Arial, "Liberation Sans", Helvetica, sans-serif'])for(const ch of chars){
    ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=font;ctx.textBaseline='top';ctx.fillText(ch,30,20);
    const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
    const v=letterVector(m,160,160);if(v)out.push({ch,...v})}
  return out}
// The letter reader knows no G and reads it as C or O: the letter after P in a label read as PC or PO is compared with
// all three (PG, a protecting group). Returns the scores [G, the better of C and O].
const LOOKS=new Map();
function scoreOf(t,s,chars){if(!LOOKS.has(chars))LOOKS.set(chars,glyphs(chars));
  const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=t.weak[(s.y+y)*t.W+s.x+x];
  const q=letterVector(m,s.w,s.h),sc=Object.fromEntries([...chars].map(ch=>[ch,0]));if(!q)return sc;
  for(const d of LOOKS.get(chars)){let inter=0,uni=0;for(let i=0;i<q.v.length;i++){inter+=Math.min(q.v[i],d.v[i]);uni+=Math.max(q.v[i],d.v[i])}sc[d.ch]=Math.max(sc[d.ch],inter/(uni+1e-6))}
  return sc}
function scoreCG(t,s){const sc=scoreOf(t,s,'GCO');return [sc.G,Math.max(sc.C,sc.O)]}
function genericMarks(t,subs,skip){
  traceIndex??=glyphs('123456789');
  const cap=t.cap,used=[];
  // the best digit must stand clear of every other digit. A 1 is drawn with or without a foot: without, it is the one
  // narrow digit, an upright stem over its whole height
  const digit=(s,src)=>{const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=src[(s.y+y)*t.W+s.x+x];
    const q=letterVector(m,s.w,s.h);if(!q)return null;const sc={};
    if(t.serif){const [c,v]=readSerif(m,s.w,s.h);if(v>=.55&&c!=='0')return c}
    if(q.asp<.5){for(let x=0;x<s.w;x++){let n=0;for(let y=0;y<s.h;y++)n+=m[y*s.w+x];if(n>=.9*s.h)return '1'}return null}
    for(const d of traceIndex){if(Math.abs(Math.log((q.asp+1e-3)/(d.asp+1e-3)))>.45)continue;let inter=0,uni=0;for(let i=0;i<q.v.length;i++){inter+=Math.min(q.v[i],d.v[i]);uni+=Math.max(q.v[i],d.v[i])}
      sc[d.ch]=Math.max(sc[d.ch]||0,inter/(uni+1e-6))}
    const r=Object.entries(sc).sort((x,y)=>y[1]-x[1]);return r.length&&r[0][1]>=.5&&(r.length<2||r[0][1]-r[1][1]>=.05)?r[0][0]:null};
  const singles=t.labels.filter(l=>l.boxes.length===1).map(l=>({box:l.boxes[0],lab:l}));
  for(const lab of t.labels){
    const old=subs.get(lab),chars=old?.chars?.slice()||[...lab.text],add=[],drop=new Set();
    lab.boxes.forEach((b,k)=>{if(lab.text[k]!=='R')return;
      // (ruthenium, where its u is no digit)
      if(lab.text==='Ru'&&lab.boxes[1]&&!digit(lab.boxes[1],t.weak))return;
      if(/^R[ebh]$/.test(lab.text)&&lab.boxes[1]&&(r=>r[0]?.[0]===lab.text&&r[0][1]>=.7)(symbolLook(t,lab.boxes)))return;
      const nx=lab.boxes[k+1],marks=[...(t.blobs||[]),...singles.filter(x=>x.lab!==lab),...(nx&&nx.h<.9*b.h?[{box:nx,own:k+1}]:[])],found=[];
      // every mark after the letter, and after the marks found so far (the second digit of an atom number)
      for(let edge=b.x+b.w,more=true;more;){more=false;
        for(const bl of marks){const s=bl.box;if(!s||skip?.has(bl)||found.some(f=>f.bl===bl)||s.h>.9*b.h||s.w>.75*b.h||Math.max(s.w,s.h)<.12*b.h)continue;
          // beside the upper or the lower half of the letter, not level with it (a letter or a bond of the same line)
          const gap=s.x-edge,mid=s.y+s.h/2;if(s.x<b.x+b.w-.15*cap||gap>.4*cap||mid<b.y-.45*cap||mid>b.y+b.h+.35*cap)continue;
          const up=mid<b.y+.42*b.h,down=mid>b.y+.58*b.h;if(!up&&!down&&bl.own===undefined)continue;
          // a prime is a short stroke at the top; a longer slanted or flat stroke is a dash or a piece of a bond
          const src=bl.lab||bl.own!==undefined||bl.inked?t.weak:t.mask0,ch=up&&s.h<.45*b.h&&s.w<.8*s.h?"'":up||down?digit(s,src):null;
          if(!ch&&bl.len>=2.5*bl.thick&&s.w>=.6*s.h)continue;
          // (nor a dash with another label on its far side: the short bond from R to that label)
          if(!ch&&t.labels.some(o=>o!==lab&&o.boxes.some(q=>q.h>.7*cap&&q.x-(s.x+s.w)>0&&q.x-(s.x+s.w)<.6*cap&&s.y+s.h>q.y-.3*cap&&s.y<q.y+q.h+.3*cap)))continue;
          found.push({k,ch:ch||'?',box:s,bl,up});edge=Math.max(edge,s.x+s.w);more=true}}
      if(!found.length)return;found.sort((p,q)=>p.box.x-q.box.x);
      // one digit, or one or two primes
      if(!/^([1-9]|'{1,2})$/.test(found.map(f=>f.ch).join('')))found.forEach((f,i)=>{f.ch=i?'':'?'});
      if(/^[1-9]$/.test(found[0].ch))(subs.heights??=[]).push({lab,k,up:found[0].up});
      // (a number too small to read, all of it below the middle of the R)
      else if(found.every(f=>!f.up&&f.ch!=="'"))subs.low=(subs.low||0)+1;
      for(const f of found){if(f.bl.own!==undefined){chars[f.bl.own]=f.ch;continue}
        add.push(f);drop.add(f.box);if(f.bl.lab)subs.gone.add(f.bl.lab);used.push({box:f.box,lab:f.bl.lab,owner:lab})}});
    if(!add.length&&chars.join('')===(old?.chars||[...lab.text]).join(''))continue;
    // digits read here replace a subscript read at the same mark
    const all=[...(old?.add||[]).filter(a=>!drop.has(a.box)),...add];let text='';
    chars.forEach((ch,k)=>{text+=ch;for(const a of all)if(a.k===k)text+=a.ch});
    subs.set(lab,{text,boxes:all.map(a=>a.box),add:all,chars})}
  return used}
// The numbers of R1, OR2 as they stand in the drawing: Map of a label and of its R with the number -> true (raised) or
// false (lowered). A number that was not read stands as the others do; raised when none was read, because a lowered
// number also reads as a count (two R).
function indexHeights(t){
  if(t.raised)return t.raised;
  const out=new Map(),votes=new Map(),vote=(x,up)=>votes.set(x,(votes.get(x)||0)+(up?1:-1));let all=0,low=0;
  try{const subs=subscripts(t);genericMarks(t,subs);low=subs.low||0;
    for(const h of subs.heights||[]){const x=subs.get(h.lab)?.text||h.lab.text,m=/R[1-9]/.exec(x);if(!m)continue;vote(x,h.up);
      // (NR2, PR2: a count of R, not the number of one)
      if(!/^([NPB]R[23]|R[23][NPB])$/.test(x)){vote(m[0],h.up);all+=h.up?1:-1}}}catch{}
  for(const [x,v] of votes)out.set(x,v>0);out.set('',low&&!votes.size?false:all>=0);
  // (the small italic t, i, n or s of tBu and iPr set above the line)
  for(const l of t.labels||[]){const m=/([tisn])(Bu|Pr)/.exec(l.text||'');if(!m||l.boxes.length!==l.text.length)continue;const q=l.boxes[m.index],b=l.boxes[m.index+1];if(q.y+q.h<b.y+.88*b.h&&q.w<.6*b.h)out.set(m[0],true)}
  return t.raised=out}
// The index of a generic group (R1, R') joins its label in the cleaned graph G: the strokes of the digit are no lines of
// the structure, and a line that was joined to the digit, read as a letter, is the bond of its R.
function genericIndex(t,G,subs,skip){const N=G.nodes;
  for(const {box:b,lab,owner} of genericMarks(t,subs,skip)){
    N.forEach((nd,i)=>{if(!G.alive[i]||nd.kind!=='pt'||nd.x<b.x-2||nd.x>b.x+b.w+2||nd.y<b.y-2||nd.y>b.y+b.h+2)return;
      for(const w of G.adj[i])G.adj[w].delete(i);G.adj[i].clear();G.alive[i]=false});
    const j=lab?N.findIndex((nd,i)=>G.alive[i]&&nd.kind==='label'&&nd.lab===lab):-1;if(j<0)continue;
    const i=N.findIndex((nd,k)=>G.alive[k]&&nd.kind==='label'&&nd.lab===owner),ob=owner.boxes[owner.text.indexOf('R')];
    if(i<0){N[j]={...N[j],x:ob.x+ob.w/2,y:ob.y+ob.h/2,lab:owner,text:labelFix(owner.text)};continue}
    for(const w of G.adj[j]){G.adj[w].delete(j);if(w!==i){G.adj[w].add(i);G.adj[i].add(w);const tip=N[j].tips?.get(w);if(tip)(N[i].tips??=new Map()).set(w,tip)}}
    G.adj[j].clear();G.alive[j]=false}}
// Groups written as one label: [atoms, bonds [a, b, order], charges]; atom 0 is bonded to the rest of the structure.
const TRACE_FRAGS=(()=>{
  const acid=[['C','O','O'],[[0,1,2],[0,2,1]]],ester=[['C','O','O','C'],[[0,1,2],[0,2,1],[2,3,1]]],ome=[['O','C'],[[0,1,1]]],oet=[['O','C','C'],[[0,1,1],[1,2,1]]],
    cn=[['C','N'],[[0,1,3]]],cho=[['C','O'],[[0,1,2]]],cf3=[['C','F','F','F'],[[0,1,1],[0,2,1],[0,3,1]]],nme2=[['N','C','C'],[[0,1,1],[0,2,1]]],
    oac=[['O','C','C','O'],[[0,1,1],[1,2,1],[1,3,2]]],no2=[['N','O','O'],[[0,1,2],[0,2,1]],{0:1,2:-1}],ch2oh=[['C','O'],[[0,1,1]]],amide=[['C','O','N'],[[0,1,2],[0,2,1]]],et=[['C','C'],[[0,1,1]]],sn=[['Sn','C','C','C'],[[0,1,1],[0,2,1],[0,3,1]]],snbu=[['Sn',...Array(12).fill('C')],[0,1,2].flatMap(k=>[[0,4*k+1,1],[4*k+1,4*k+2,1],[4*k+2,4*k+3,1],[4*k+3,4*k+4,1]])],diazo=[['N','N'],[[0,1,2]],{0:1,1:-1}];
  return {'COO-':[['C','O','O'],[[0,1,2],[0,2,1]],{2:-1}],CO2H:acid,COOH:acid,HO2C:acid,HOOC:acid,CO2Me:ester,MeO2C:ester,CO2CH3:ester,H3CO2C:ester,COOMe:ester,MeOOC:ester,COOCH3:ester,H3COOC:ester,
    OMe:ome,MeO:ome,OCH3:ome,H3CO:ome,CH3O:ome,OEt:oet,EtO:oet,CH3CH2O:oet,H3CH2CO:oet,OCH2CH3:oet,CN:cn,NC:cn,CHO:cho,OHC:cho,CF3:cf3,F3C:cf3,NMe2:nme2,Me2N:nme2,OAc:oac,AcO:oac,
    NO2:no2,O2N:no2,CH2OH:ch2oh,HOCH2:ch2oh,HOH2C:ch2oh,CONH2:amide,H2NOC:amide,Et:et,C2H5:et,CH2CH3:et,H3CH2C:et,N2:diazo,SnMe3:sn,Me3Sn:sn,SnBu3:snbu,Bu3Sn:snbu};
})();
// NC or CN joined to the structure at its N is an isocyanide, R-N+#C- (amphilectane diisocyanides); at its C a nitrile
const TRACE_ISO=[['N','C'],[[0,1,3]],{0:1,1:-1}];
const isoAt=(text,node)=>/^(NC|CN)$/.test(text)&&node?.touch==='N';
// Labels NC and CN of the drawing: joined at N (isocyanides) and at C (nitriles)
function cyanoLabels(t){
  if(!t)return {iso:0,nitrile:0};
  const G=cleanGraph({graph:{nodes:t.graph.nodes.map(n=>({...n})),adj:t.graph.adj.map(s=>new Set(s))},cap:t.cap,labels:t.labels,fills:t.fills,mask:t.mask,weak:t.weak,dark:t.dark,blobs:t.blobs,ovals:t.ovals,numbers:t.numbers,W:t.W,H:t.H});
  let iso=0,nitrile=0;
  G.nodes.forEach((nd,i)=>{if(!G.alive[i]||nd.kind!=='label'||!/^(NC|CN)$/.test(nd.text||''))return;if(nd.touch==='N')iso++;else nitrile++});
  return {iso,nitrile};
}
// Dashes along the inner side of a bond, as drawn for a delocalised one (the N-C-C-C-N of a diketiminate): their number and
// the side they stand on, + on the right of the way from A to B on the page
function innerDashes(t,A,B,L){
  const len=Math.hypot(B.x-A.x,B.y-A.y);if(!len)return {n:0,side:0};const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;let r=0,l=0;
  for(const m of t.blobs||[]){if(!m.len||m.len>.35*L||m.thick>.6*m.len)continue;const mx=m.x-A.x,my=m.y-A.y,al=(mx*ux+my*uy)/len,off=(my*ux-mx*uy)/L;
    if(al<.08||al>.92||Math.abs(off)<.08||Math.abs(off)>.35||Math.abs(m.ux*ux+m.uy*uy)<.85)continue;if(off>0)r++;else l++}
  return r>l?{n:r,side:1}:{n:l,side:l?-1:0}}
// polyatomic counterions written beside a charged structure, as their atoms (the central atom first), from labels read
// with the look-alike letters and digits of small type (PF6 read as FF5 or PFG, BF4 as 8F4); salt.js writes them out
const ALUMINATE='[Al{OC(CF3)3}4]';
function ANION(text){if(text===ALUMINATE){const tree=ionAtoms(ALKOXYALUMINATE);return Object.assign(tree.map(q=>q[0]),{tree})}const t=String(text||'').replace(/[Ee]/g,'F');
  if(/^[PF]F[56G]$/.test(t))return ['P','F','F','F','F','F','F'];if(/^[B8]F4$/.test(t))return ['B','F','F','F','F'];
  return null}
const TRACE_SALTS=/^(HCl|HCI|HBr|H2O|HI|Na|K|Li|Cl|Br|H2SO4|HNO3|TFA|AcOH|MsOH|TsOH)$/;

// Builds the structure from the drawing alone: line ends and bends are carbon atoms, labels are heteroatoms,
// a second parallel line makes a double bond, and the configuration comes from drawn wedges, hashed wedges and
// idealised chairs. Returns {smiles, block} for the largest drawn structure, or null (reason in buildWhy) when any
// part cannot be read with confidence: an atom label that is not understood, a label whose hydrogens do not fit its
// bonds, a hashed bond without direction, or ink beside the structure that no bond or label accounts for.
let buildWhy='',poseConflict=null;
// Diagnosis of the stops (development only; the page never sets these): every stop is logged with where it is, and the
// kinds in BUILD_SKIP are passed over so that the next stop of the same drawing can be found (see diagnoseBuild)
let BUILD_SKIP=null,BUILD_LOG=null;
function buildStop(kind,detail='',at=null){
  if(BUILD_LOG)BUILD_LOG.push({kind,detail:String(detail),at:at&&isFinite(at.x)?[Math.round(at.x+(at.w||0)/2),Math.round(at.y+(at.h||0)/2)]:null});
  if(BUILD_SKIP?.has(kind))return false;
  buildWhy=detail===''?kind:kind+' '+detail;return true}
// The stops of one drawing in the order they are met: after each stop its kind is passed over and the structure is built
// again, until it is built, an error ends it, or it stops without a reason (the pixels in drawing coordinates of the traced image)
function diagnoseBuild(t,rd,max=12){
  const chain=[],skip=new Set();if(typeof readBrackets==="function")t=readBrackets(t);
  try{for(let k=0;k<max;k++){BUILD_SKIP=skip;BUILD_LOG=[];let res=null;
      try{res=buildFromTrace(t,rd)}catch(e){chain.push({kind:'error',detail:String(e.message||e).slice(0,80)});break}
      const stop=BUILD_LOG.find(x=>!skip.has(x.kind));
      if(res){chain.push({kind:'built',smiles:res.smiles});break}
      if(!stop){chain.push({kind:'no reason'});break}
      chain.push(stop);skip.add(stop.kind)}}
  finally{BUILD_SKIP=null;BUILD_LOG=null}
  return chain}
// A group label of the abbreviation list (OBn, OTBS, CO2tBu, NHBoc) as atoms for buildFromTrace: [elements, bonds, charges],
// the first atom taking the bond to the structure; null for a label that is one atom or not in the list
const GROUP_FRAGS=new Map();
function groupFrag(rd,raw){
  const name=[raw,labelFix(raw)].map(x=>REVERSED[x]||x).find(x=>EXPANSIONS[x]);if(!name)return null;
  if(GROUP_FRAGS.has(name))return GROUP_FRAGS.get(name);
  let fr=null,m;
  const ez=/[\\/]/.test(EXPANSIONS[name]);
  try{m=rd.get_mol(EXPANSIONS[name]);if(m&&m.is_valid()){if(ez)m.set_new_coords();const l=m.get_molblock(JSON.stringify({kekulize:true})).split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);
    const els=l.slice(4,4+na).map(x=>x.slice(31,34).trim()),bonds=l.slice(4+na,4+na+nb).map(x=>[+x.slice(0,3)-1,+x.slice(3,6)-1,+x.slice(6,9)]),ch={};
    for(const x of l)if(x.startsWith('M  CHG'))for(let k=0;k<+x.slice(6,9);k++)ch[+x.slice(10+8*k,13+8*k)-1]=+x.slice(14+8*k,17+8*k);
    if(els.length>1&&bonds.every(b=>b[2]>=1&&b[2]<=3)){fr=[els,bonds,ch];
      // (a double bond with a configuration, Ang and Tig: the places of the atoms, one bond long and leading away from the first, keep it)
      if(ez){const p=l.slice(4,4+na).map(x=>[+x.slice(0,10),-x.slice(10,20)]),q=p.map(([x,y])=>[x-p[0][0],y-p[0][1]]),cx=q.reduce((v,k)=>v+k[0],0),cy=q.reduce((v,k)=>v+k[1],0),u=Math.hypot(cx,cy),b=Math.hypot(...q[bonds.find(k=>k[0]===0||k[1]===0)?.[0]===0?bonds.find(k=>k[0]===0)[1]:1]);
        if(!(u>0&&b>0))fr=null;else fr[4]=q.map(([x,y])=>[(x*cx+y*cy)/u/b,(y*cx-x*cy)/u/b])}}}}catch{fr=null}finally{m?.delete()}
  GROUP_FRAGS.set(name,fr);return fr}
// A group written with a ring or chain nitrogen (NBoc, BnN, NBn2; Ac above N): {name, count}. Pr and Bu are left out: their
// prefix (i-, t-) is often lost in reading.
// The H of an NH set at a corner of its N with no room for a line between them (the inner side of a porphyrin): the bond that joins them
function cornerH(t){
  if(!t?.graph||!t.labels||!t.weak)return t;const cap=t.cap,N=t.graph.nodes,A=t.graph.adj,one=x=>t.labels.filter(l=>l.text===x&&l.boxes.length===1),add=[];
  const ends=b=>N.filter((p,i)=>A[i].size===1&&p.x>b.x-.45*cap&&p.x<b.x+b.w+.45*cap&&p.y>b.y-.45*cap&&p.y<b.y+b.h+.45*cap).length;
  for(const h of one('H')){const b=h.boxes[0],n=t.labels.filter(l=>l!==h&&!/^H/.test(l.text)&&!l.circle&&l.boxes.some(q=>atCorner(b,q,cap)));if(n.length!==1||n[0].text!=='N'||n[0].boxes.length!==1||ends(b)||(t.blobs||[]).some(m=>m.box&&m.x>Math.min(b.x,n[0].boxes[0].x)&&m.x<Math.max(b.x+b.w,n[0].boxes[0].x+n[0].boxes[0].w)&&m.y>Math.min(b.y,n[0].boxes[0].y)&&m.y<Math.max(b.y+b.h,n[0].boxes[0].y+n[0].boxes[0].h)&&boxGap(h,m)<.4*cap))continue;
    if(ends(n[0].boxes[0])===2)add.push([n[0].boxes[0],b])}
  if(!add.length)return t;const nodes=N.slice(),adj=A.map(s=>new Set(s)),mid=b=>({x:b.x+b.w/2,y:b.y+b.h/2,kind:'pt'});
  for(const [p,q] of add){const i=nodes.push(mid(p))-1,j=nodes.push(mid(q))-1;adj.push(new Set([j]),new Set([i]))}
  return {...t,graph:{...t.graph,nodes,adj}}}
// Two boxes that stand corner to corner, nearly touching
const atCorner=(p,q,cap)=>{const dx=Math.max(q.x-p.x-p.w,p.x-q.x-q.w),dy=Math.max(q.y-p.y-p.h,p.y-q.y-q.h);return Math.min(dx,dy)>-.35*cap&&Math.max(dx,dy)>-.2*cap&&Math.max(dx,dy)<.35*cap};
const N_SUBS=['SO2Ph','SO2Me','CO2Me','CO2Et','CO2Bn','CO2tBu','Me','Et','iPr','tBu','Bn','Ph','Ac','Bz','Boc','Cbz','Ts','Ms','Tf','PMB','PMP','Fmoc','Piv','Allyl','Tr','Trt','MOM'];
// A generic group written with the atoms that carry it (OR, CO2R1) as a group label: [elements, bonds, charges, texts of its R atoms]
function genericFrag(raw){const g=genericLabel(raw);return g&&g.els.length>1?[g.els,g.bonds,{},g.gen]:null}
// (written from the left: PhO2SN, MeO2CN)
const nSub2=x=>{const m=/^(Ph|Me|Et|Bn|tBu)O2([SC])N$/.exec(x);return m?[x,m[2]+'O2'+m[1],'']:null};
// (and a phosphorus between two bonds, PPh2 or Ph2P of a phosphine ligand)
const pSub=raw=>{const x=raw.replace(/Z(?=P?$)/,'2'),m=/^P(Ph|Me|Et|iPr|tBu|Cy)(2?)$/.exec(x)||/^(Ph|Me|Et|iPr|tBu|Cy)(2?)P$/.exec(x);return m&&EXPANSIONS[m[1]]?{name:m[1],count:m[2]?2:1,el:'P'}:null};
function nSub(raw){
  const ph=pSub(raw);if(ph)return ph;
  // (NR of a ring: the N and any group)
  {const m=/^N(R[1-9]?'?)$/.exec(raw)||/^(R[1-9]?'?)N$/.exec(raw);if(m)return {name:m[1],count:1,gen:1}}
  for(const x of [raw,labelFix(raw),raw.replace(/Z$/,"2")]){const m=/^N([SC]O2(?:Ph|Me|Et|Bn|tBu))()$/.exec(x)||nSub2(x)||/^N([A-Za-z]+)(2?)$/.exec(x)||/^([A-Za-z]+)(2?)N$/.exec(x);
    if(m&&N_SUBS.includes(m[1])&&EXPANSIONS[m[1]])return {name:m[1],count:m[2]?2:1}}
  return null}
const VALENCE_OF={O:2,S:2,N:3};
const TRACE_METAL=/^(Lr|Db|Li|Be|Na|K|Rb|Sr|Cs|Ba|Ca|Mg|Al|Sc|Ti|V|Cr|Mn|Fe|Co|Ni|Cu|Zn|Ga|Zr|Nb|Mo|Tc|Ru|Rh|Pd|Ag|Cd|In|La|Ce|Nd|Sm|Eu|Gd|Tb|Dy|Er|Tm|Yb|Lu|Hf|Ta|W|Re|Os|Ir|Pt|Au|Hg|Tl|Pb|Bi|Th|U)$/;
// A bond cut off by a wavy line drawn across it (the rest of the molecule is left out). At the end of a bond the ink swings from
// side to side along a line across the bond, on both sides of it. Returns the end points as Map(node -> {at, from, to}: the
// atom inside, and the two ends of the wavy line); the traced pieces of the wavy line are taken out of the graph.
// The wavy lines that stand by themselves (the bond stops short of them): inks of about bond length whose middle swings from side
// to side of their long axis four times or more. Each as its middle, direction, length and the test for a point in it
function looseWaves(t,L){
  const C=components(t.mask,t.W,t.H),out=[];
  for(let i=1;i<=C.n;i++){const s=C.stats[i],d=Math.hypot(s.w,s.h);if(d<.4*L||d>2.2*L)continue;
    if(t.labels.some(l=>l.boxes.some(b=>b.x<s.x+s.w&&b.x+b.w>s.x&&b.y<s.y+s.h&&b.y+b.h>s.y&&C.lab[Math.round(b.y+b.h/2)*t.W+Math.round(b.x+b.w/2)]===i)))continue;
    let n=0,mx=0,my=0,xx=0,xy=0,yy=0;const P=[];for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++)if(C.lab[y*t.W+x]===i){P.push([x,y]);n++;mx+=x;my+=y;xx+=x*x;xy+=x*y;yy+=y*y}
    mx/=n;my/=n;xx=xx/n-mx*mx;xy=xy/n-mx*my;yy=yy/n-my*my;const a=.5*Math.atan2(2*xy,xx-yy),r=Math.hypot((xx-yy)/2,xy),m=(xx+yy)/2,slim=Math.sqrt(Math.max(0,m-r)/(m+r));
    // (an upright or level wave with the stub of a bond on it: followed from end to end, a row at a time, past the stub)
    if(slim>.35){const up=s.h>1.5*s.w;if(slim>.55||!up&&s.w<=1.5*s.h)continue;const n=up?s.h:s.w,wd=up?s.w:s.h,at=(i,j)=>C.lab[(up?s.y+i:s.y+j)*t.W+(up?s.x+j:s.x+i)]===i0,i0=i,c=[],ws=[];let p=null;
      for(let k=0;k<n;k++){const runs=[];let r=null;for(let j=0;j<=wd;j++){if(j<wd&&at(k,j)){if(!r){r=[j,j];runs.push(r)}r[1]=j}else r=null}if(!runs.length)break;
        const q=runs.sort((x,y)=>p===null?x[0]-y[0]:Math.abs((x[0]+x[1])/2-p)-Math.abs((y[0]+y[1])/2-p))[0],mw=ws.length>4?[...ws].sort((x,y)=>x-y)[ws.length>>1]:0,w=q[1]-q[0]+1;let v=(q[0]+q[1])/2;
        if(mw&&w>2.5*mw){v=Math.max(q[0]+mw/2,Math.min(q[1]-mw/2,p))}else ws.push(w);c.push(v);p=v}
      if(c.length<.97*n||c.length<.4*L)continue;const lo=Math.min(...c),hi=Math.max(...c);if(hi-lo<.08*L||hi-lo>.4*L||hi-lo>.35*n)continue;let side=0,turns=0;for(const x of c){const z=x>(hi+lo)/2+.2*(hi-lo)?1:x<(hi+lo)/2-.2*(hi-lo)?-1:0;if(z&&z!==side){if(side)turns++;side=z}}
      if(turns<4)continue;const mid=(lo+hi)/2,X=up?s.x+mid:s.x,Y=up?s.y:s.y+mid;
      out.push({x:up?X:s.x+n/2,y:up?s.y+n/2:Y,u:up?0:1,v:up?1:0,len:n,from:{x:X,y:Y},to:{x:up?X:s.x+n,y:up?s.y+n:Y},has:(x,y)=>{const p=up?y-s.y:x-s.x,o=up?x-X:y-Y;return p>-.08*L&&p<n+.08*L&&Math.abs(o)<.6*(hi-lo)+.04*L},stub:true});continue}
    const u=Math.cos(a),v=Math.sin(a),at=new Map();for(const [x,y] of P){const p=Math.round((x-mx)*u+(y-my)*v),e=at.get(p)||[0,0];e[0]+=(y-my)*u-(x-mx)*v;e[1]++;at.set(p,e)}
    const ks=[...at.keys()].sort((p,q)=>p-q),q=ks.map(k=>at.get(k)[0]/at.get(k)[1]),lo=Math.min(...q),hi=Math.max(...q),len=ks[ks.length-1]-ks[0];if(len<.4*L||len>2*L||hi-lo<(len<.6*L?.07:.1)*L&&!(len<.6*L&&hi-lo>=Math.max(4,.03*L))||hi-lo>.4*L)continue;
    let side=0,turns=0;for(const x of q){const z=x>(hi+lo)/2+.2*(hi-lo)?1:x<(hi+lo)/2-.2*(hi-lo)?-1:0;if(z&&z!==side){if(side)turns++;side=z}}
    if(turns<(len<.6*L?hi-lo<.07*L?8:6:4)||turns*L<3.2*len)continue;
    const s0=ks[0],s1=ks[ks.length-1];out.push({x:mx+u*(s0+s1)/2,y:my+v*(s0+s1)/2,u,v,len,from:{x:mx+u*s0,y:my+v*s0},to:{x:mx+u*s1,y:my+v*s1},has:(x,y)=>{const p=(x-mx)*u+(y-my)*v,o=(y-my)*u-(x-mx)*v;return p>s0-.08*L&&p<s1+.08*L&&Math.abs(o)<.6*(hi-lo)+.04*L}})}
  return out}
function waveCuts(t,N,adj,alive,L){
  const out=new Map(),ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]===1};
  const inLabel=(x,y)=>t.labels.some(l=>l.boxes.some(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)),R=Math.round(.17*L);
  // the wave through C along (px,py): how often it swings, and how far it runs to both sides
  const along=(C,px,py)=>{const qx=-py,qy=px,v=[],ext=[0,0];let many=0;
    for(const sg of [-1,1]){let gap=0;const got=[];
      for(let s=Math.round(.08*L);s<=1.15*L;s++){let runs=0,on=false,sum=0,c=0;for(let e=-R;e<=R;e++){const x=C.x+sg*s*px+e*qx,y=C.y+sg*s*py+e*qy,i=ink(x,y)&&!inLabel(x,y);if(i){sum+=e;c++;if(!on)runs++}on=i}
        if(!c){if(++gap>.12*L)break;continue}gap=0;if(runs>1)many++;got.push([sg*s,sum/c]);ext[sg<0?0:1]=s}
      if(sg<0)v.push(...got.reverse());else v.push(...got)}
    if(ext[0]<.2*L||ext[1]<.2*L||ext[0]>1.1*L||ext[1]>1.1*L||v.length<16||many>.3*v.length)return null;
    const n=v.length,mx=v.reduce((a,p)=>a+p[0],0)/n,my=v.reduce((a,p)=>a+p[1],0)/n;let xx=0,xy=0;for(const [x,y] of v){xx+=(x-mx)**2;xy+=(x-mx)*(y-my)}
    const k=xy/xx,r=v.map(([x,y])=>[x,y-my-k*(x-mx)]),lo=Math.min(...r.map(p=>p[1])),hi=Math.max(...r.map(p=>p[1]));if(Math.abs(k)>.35||hi-lo<Math.max(3,.05*L))return null;
    const band=.2*(hi-lo),mid=(hi+lo)/2;let side=0,turns=0;const part=[0,0];
    for(const [x,y] of r){const z=y>mid+band?1:y<mid-band?-1:0;if(z&&z!==side){if(side){turns++;part[x<0?0:1]++}side=z}}
    if(turns<4||!part[0]||!part[1]||r.filter(p=>Math.abs(p[1]-mid)>band).length<.4*n)return null;
    const at=s=>({x:C.x+s*px+(my+k*(s-mx))*qx,y:C.y+s*py+(my+k*(s-mx))*qy});return {turns,from:at(-ext[0]),to:at(ext[1])}};
  for(const W of looseWaves(t,L)){
    // the bond that points at its middle, across it: a line that ends before it, or runs a little way into it
    const inside=new Set();N.forEach((q,i)=>{if(alive[i]&&q.kind==='pt'&&W.has(q.x,q.y))inside.add(i)});let best=null;
    N.forEach((q,i)=>{if(!alive[i]||q.kind!=='pt')return;for(const w of adj[i]){if(inside.has(w)||inside.has(i)?inside.has(w):adj[i].size!==1)continue;const P=N[w],l=tdist(P,q);if(l<.2*L)continue;
        const dx=(q.x-P.x)/l,dy=(q.y-P.y)/l,den=dx*W.v-dy*W.u;if(Math.abs(den)<.64)continue;
        // (along the bond to the axis of the wave, and along the wave from its middle)
        const g=((W.x-P.x)*W.v-(W.y-P.y)*W.u)/den,k=(P.x+dx*g-W.x)*W.u+(P.y+dy*g-W.y)*W.v;
        if(g<(W.stub?.3:.4)*L||g-l<-(adj[i].size===1&&W.stub?.9:adj[i].size===1&&W.len<.6*L?.5:.35)*L||g-l>.45*L||Math.abs(k)>.3*W.len)continue;const c=Math.abs(g-l)+Math.abs(k);if(!best||c<best.c)best={c,i,w,x:P.x+dx*g,y:P.y+dy*g}}});
    // (a wave set so close to a letter that only a stub of the bond is left between the two: the stub is its bond)
    if(!best){let hit=null;for(let i=0;i<N.length;i++){const l=N[i].lab;if(!alive[i]||N[i].kind!=='label'||!l||adj[i].size>1)continue;const b=[l.boxes[0],l.boxes[l.boxes.length-1]].sort((p,q)=>Math.hypot(p.x+p.w/2-W.x,p.y+p.h/2-W.y)-Math.hypot(q.x+q.w/2-W.x,q.y+q.h/2-W.y))[0],C={x:b.x+b.w/2,y:b.y+b.h/2};
        const o=(C.y-W.y)*W.u-(C.x-W.x)*W.v,k=(C.x-W.x)*W.u+(C.y-W.y)*W.v,q={x:W.x+k*W.u,y:W.y+k*W.v},d=Math.abs(o),r=Math.abs(W.v)>.7?b.w/2:b.h/2;if(Math.abs(k)>.35*W.len||d-r>.45*L||d-r<.06*L)continue;
        let n=0,all=0;for(let s=r+1;s<d-.04*L;s++){all++;const x=C.x+(q.x-C.x)*s/d,y=C.y+(q.y-C.y)*s/d;for(let e=-2;e<=2;e++)if(ink(x+e*W.u,y+e*W.v)){n++;break}}
        if(all<3||n<.4*all)continue;if(!hit||d<hit.d)hit={d,i,q}}
      if(!hit)continue;for(const j of inside){for(const o of adj[j])adj[o].delete(j);adj[j].clear();alive[j]=false}
      N.push({x:hit.q.x,y:hit.q.y,kind:'pt'});adj.push(new Set([hit.i]));alive.push(true);adj[hit.i].add(N.length-1);out.set(N.length-1,{at:hit.i,from:W.from,to:W.to});continue}
    const {i,w}=best;
    for(const j of inside)if(j!==i){for(const o of adj[j])adj[o].delete(j);adj[j].clear();alive[j]=false}
    for(const j of [...adj[i]])if(j!==w){adj[j].delete(i);adj[i].delete(j)}
    // (the line found may lean toward a crest of the wave: the ink of the bond itself, about its middle, gives its direction)
    {const P=N[w],l=Math.hypot(best.x-P.x,best.y-P.y)||1,dx=(best.x-P.x)/l,dy=(best.y-P.y)/l,h=[];for(let s=.45*l;s<=.8*l;s++){const c=[];for(let o=-Math.round(.2*L);o<=.2*L;o++){const x=P.x+dx*s-dy*o,y=P.y+dy*s+dx*o;if(ink(x,y)&&!W.has(x,y)&&!inLabel(x,y))c.push(o)}
        if(c.length&&c[c.length-1]-c[0]<.15*L)h.push([s,(c[0]+c[c.length-1])/2])}
      if(h.length>.2*l){const m=h.reduce((t,p)=>t+p[1]/p[0],0)/h.length,ex=dx-dy*m,ey=dy+dx*m,el=Math.hypot(ex,ey),den=(ex*W.v-ey*W.u)/el;
        if(Math.abs(den)>.64){const g=((W.x-P.x)*W.v-(W.y-P.y)*W.u)/den;best.x=P.x+ex/el*g;best.y=P.y+ey/el*g}}}
    const past=W.stub&&Math.hypot(N[i].x-N[w].x,N[i].y-N[w].y)>Math.hypot(best.x-N[w].x,best.y-N[w].y)+.1*L?{x:N[i].x,y:N[i].y}:undefined;
    N[i]={...N[i],x:best.x,y:best.y};out.set(i,{at:w,from:W.from,to:W.to,past})}
  N.forEach((C,v)=>{if(out.has(v)||!alive[v]||C.kind!=='pt'||!adj[v].size||adj[v].size>4)return;let best=null;
    // (a bond that runs on a little way past the wave: its inner part is the one that leads to the structure)
    for(const w of adj[v]){const W=N[w],l=tdist(C,W);if(l<.3*L||l>1.7*L||adj[v].size===4&&adj[w].size===1)continue;const a0=Math.atan2(W.y-C.y,W.x-C.x)+Math.PI/2;
      for(let d=-30;d<=30;d+=5){const a=a0+d*Math.PI/180,r=along(C,Math.cos(a),Math.sin(a));if(r&&(!best||r.turns>best.turns||r.turns===best.turns&&Math.abs(d)<Math.abs(best.d)))best={...r,w,d}}}
    if(!best)return;const {w,from,to}=best,dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy)||1;
    const inWave=i=>{const s=((N[i].x-from.x)*dx+(N[i].y-from.y)*dy)/len,o=Math.abs((N[i].x-from.x)*dy-(N[i].y-from.y)*dx)/len;return s>-.15*L&&s<len+.15*L&&o<.25*L};
    // everything beyond the end belongs to the wavy line (or is the short rest of the bond past it)
    const seen=new Set([v,w]),st=[...adj[v]].filter(i=>i!==w);for(const i of st)seen.add(i);
    while(st.length){const i=st.pop();if(N[i].kind!=='pt'||!inWave(i)&&!(adj[i].size===1&&tdist(N[i],C)<.8*L&&tangle(N[i],C,N[w])>150))return;
      for(const j of adj[i])if(!seen.has(j)){seen.add(j);st.push(j)}}
    if(adj[w].size<1)return;const kill=[...seen].filter(i=>i!==v&&i!==w);
    // (a wavy line traced apart from the bond)
    N.forEach((q,i)=>{if(alive[i]&&!seen.has(i)&&q.kind==='pt'&&inWave(i)&&[...adj[i]].every(j=>N[j].kind==='pt'&&inWave(j)))kill.push(i)});
    const past=[...adj[v]].filter(i=>i!==w&&adj[v].size===4&&adj[i].size===1&&!inWave(i)).map(i=>({x:N[i].x,y:N[i].y}))[0];
    for(const i of kill){for(const j of adj[i])adj[j].delete(i);adj[i].clear();alive[i]=false}
    out.set(v,{at:w,from,to,past})});
  return out}
function buildFromTrace(t,rd){
  buildWhy='';
  if(!t)return null;
  const G=cleanGraph({graph:{nodes:t.graph.nodes.map(n=>({...n})),adj:t.graph.adj.map(s=>new Set(s))},cap:t.cap,labels:t.labels,fills:t.fills,mask:t.mask,weak:t.weak,dark:t.dark,blobs:t.blobs,ovals:t.ovals,numbers:t.numbers,W:t.W,H:t.H});
  const N=G.nodes,L=G.L,cap=t.cap;
  const link=(a,b)=>{G.adj[a].add(b);G.adj[b].add(a)},addNode=nd=>{N.push(nd);G.adj.push(new Set());G.alive.push(true);return N.length-1};
  const cuts=t.mask?waveCuts(t,N,G.adj,G.alive,L):new Map();
  // (a line that ends right beside the open corner of two others, where the dashes of a hashed bond arrive, ends at that corner: the
  // dashes across it are no cut)
  for(const v of [...cuts.keys()]){if(!cuts.has(v)||G.adj[v].size!==1)continue;const [u]=G.adj[v],near=N.map((n,k)=>k).filter(k=>k!==v&&k!==u&&G.alive[k]&&N[k].kind==='pt'&&!G.adj[u].has(k)&&tdist(N[k],N[v])<.28*L);if(near.length!==1)continue;const [w]=near;
    if(![...G.adj[w]].some(x=>tdist(N[x],N[w])>.6*L))continue;const h=hashBonds(t,L).some(h=>[h.wide,h.narrow].some(p=>Math.min(tdist(p,N[v]),tdist(p,N[w]))<.4*L));if(!h)continue;
    G.adj[u].delete(v);G.adj[v].clear();G.alive[v]=false;G.adj[u].add(w);G.adj[w].add(u);cuts.delete(v);cuts.delete(w)}
  const boxGap=(lab,p)=>Math.min(...lab.boxes.map(b=>Math.hypot(Math.max(b.x-p.x,0,p.x-(b.x+b.w)),Math.max(b.y-p.y,0,p.y-(b.y+b.h)))));
  // subscripts; H2 written before N or O (H2N) joins the label after it
  const hashes=hashBonds(t,L),dashes=new Set(hashes.flatMap(h=>h.blobs.map(i=>t.blobs[i]))),subs=subscripts(t,dashes);
  genericIndex(t,G,subs,dashes);
  const textOf=new Map(t.labels.map(l=>[l,subs.get(l)?.text||l.text])),nodeOf=new Map(),gone=new Set(subs.gone);
  // PG read as PC or PO: the second letter is clearly a G
  for(const l of t.labels){const k=l.text.search(/P[CO]/);if(k<0||textOf.get(l)!==l.text)continue;const [sg,sc]=scoreCG(t,l.boxes[k+1]);if(sg>=.7&&sg-sc>=.08)textOf.set(l,l.text.slice(0,k)+'PG'+l.text.slice(k+2))}
  N.forEach((nd,i)=>{if(G.alive[i]&&nd.kind==='label'&&nd.lab)nodeOf.set(nd.lab,i)});
  const more=new Map(),boxesOf=l=>[...l.boxes,...(subs.get(l)?.boxes||[]),...(more.get(l)||[])];
  // (a label at the end of a hashed bond and the letter of another bond beside it are two labels: R2 next to the O of a C=O)
  const hashTo=new Set(t.labels.filter(l=>!nodeOf.has(l)&&hashes.some(h=>h.blobs.length>=3&&[h.wide,h.narrow].some(p=>boxGap(l,p)<.5*cap))));
  // (the circle of a charge sign beside a letter, read as an O, is no part of its label)
  const ringed=ringedSigns(t);
  for(let again=true;again;){again=false;
    for(const a of t.labels){if(gone.has(a)||ringed.has(a))continue;
      // (a subscript at the end of one part, NSO2|Ph or CO|2Me, stands low: the heights of full letters are compared)
      const big=(l,k)=>{const top=Math.max(...l.boxes.map(q=>q.h)),q=l.boxes[k],r=l.boxes[k?k-1:1];return r&&q.h<.85*top&&r.h>=.85*top&&q.y+q.h>r.y+r.h+.1*cap?r:q};
      const ab=a.boxes[a.boxes.length-1],al=big(a,a.boxes.length-1),right=Math.max(...boxesOf(a).map(b=>b.x+b.w));
      for(const b of t.labels){if(b===a||gone.has(b)||ringed.has(b)||(nodeOf.has(a)&&nodeOf.has(b))||textOf.get(a)==='H'&&textOf.get(b)==='H'||hashTo.has(a)&&nodeOf.has(b)&&G.adj[nodeOf.get(b)].size||hashTo.has(b)&&nodeOf.has(a)&&G.adj[nodeOf.get(a)].size)continue;const bb=b.boxes[0],gap=bb.x-right;
        if(bb.x>ab.x&&gap>-.1*cap&&gap<.45*cap&&Math.abs(al.y+al.h/2-big(b,0).y-big(b,0).h/2)<.45*cap){
          const [keep,drop]=nodeOf.has(a)?[a,b]:[b,a],text=textOf.get(a)+textOf.get(b);
          more.set(keep,boxesOf(drop).concat(more.get(keep)||[]));textOf.set(keep,text);gone.add(drop);again=true;break}}
      if(again)break}}
  // H written above or below its atom (N with H underneath)
  for(const a of t.labels){if(gone.has(a)||nodeOf.has(a)||!/^H[234]?$/.test(textOf.get(a)))continue;const ab=a.boxes[0];
    for(const b of t.labels){if(b===a||gone.has(b)||!/^[NOSnos]$/.test(textOf.get(b)))continue;const bb=b.boxes[0];
      if(Math.abs(ab.x+ab.w/2-bb.x-bb.w/2)<.4*cap&&Math.max(ab.y-(bb.y+bb.h),bb.y-(ab.y+ab.h))<.5*cap){textOf.set(b,textOf.get(b)+textOf.get(a));more.set(b,boxesOf(a).concat(more.get(b)||[]));gone.add(a);break}}}
  // a group written above or below a ring N without a line (N-Ac, N-Boc)
  for(const a of t.labels){if(gone.has(a)||nodeOf.has(a))continue;const name=[textOf.get(a),labelFix(textOf.get(a))].find(x=>N_SUBS.includes(x));if(!name)continue;
    const ax0=Math.min(...a.boxes.map(q=>q.x)),ax1=Math.max(...a.boxes.map(q=>q.x+q.w)),ay0=Math.min(...a.boxes.map(q=>q.y)),ay1=Math.max(...a.boxes.map(q=>q.y+q.h));
    const at=t.labels.filter(b=>{if(b===a||gone.has(b)||!nodeOf.has(b)||textOf.get(b)!=='N')return false;const bb=b.boxes[0],cx=bb.x+bb.w/2,gap=Math.max(ay0-(bb.y+bb.h),bb.y-ay1);
      return cx>ax0-.1*cap&&cx<ax1+.1*cap&&gap>-.1*cap&&gap<.6*cap});
    // (a methyl set at a corner of the N, the two labels nearly touching)
    if(!at.length&&/^(Me|CH3)$/.test(name))at.push(...t.labels.filter(b=>b!==a&&!gone.has(b)&&nodeOf.has(b)&&textOf.get(b)==='N'&&atCorner(b.boxes[0],{x:ax0,y:ay0,w:ax1-ax0,h:ay1-ay0},cap)));
    if(at.length===1){const b=at[0];textOf.set(b,'N'+name);more.set(b,boxesOf(a).concat(more.get(b)||[]));gone.add(a)}}
  // letters that differ from their capitals only in size (o, s, c), and l read as I
  for(const [l,x] of textOf){let y=x.replace(/CI|cl|cI/g,'Cl');if(/^(H[0-9]?)?[osc](H[0-9]?)?$/.test(y))y=y.toUpperCase();y=y.replace(/^CH[Ss](?=[ON]$)/,'CH3').replace(/^([ON])CH[Ss]$/,'$1CH3').replace(/^[Ss][lI1i]R3$/,'SiR3').replace(/^R3[Ss][lI1i]$/,'R3Si');if(y!==x)textOf.set(l,y)}
  // a sign in a circle beside its atom, read as an O of its own: the charge of the nearest letter
  const circled=new Map(),circledAll=[];
  for(const a of t.labels){if(gone.has(a)||nodeOf.has(a)||!/^[oO]$/.test(textOf.get(a)))continue;const b=a.boxes[0],cx=Math.round(b.x+b.w/2),cy=Math.round(b.y+b.h/2),R=Math.round(.17*b.w);
    const at=(dx,dy)=>{for(let e=-2;e<=2;e++){const x=cx+dx+(dy?e:0),y=cy+dy+(dx?e:0);if(x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x])return true}return false};
    const across=at(-R,0)&&at(R,0)&&at(1,0),down=at(0,-R)&&at(0,R);if(!across)continue;
    const near=t.labels.filter(o=>o!==a&&!gone.has(o)&&nodeOf.has(o)).map(o=>[boxGap({boxes:boxesOf(o)},{x:b.x+b.w/2,y:b.y+b.h/2})-b.h/2,o]).sort((x,y)=>x[0]-y[0])[0];
    if(!near||near[0]>.5*cap)continue;gone.add(a);
    // (CO2 or COO beside a minus: a carboxylate)
    if(!down&&/^(COO|OOC|CO2|O2C)$/.test(textOf.get(near[1]))){textOf.set(near[1],'COO-');continue}
    // (between two groups, as beside an amidinium: the one whose bonds call for it, settled below)
    circledAll.push([down?1:-1,near[1],...t.labels.filter(o=>o!==a&&o!==near[1]&&!gone.has(o)&&nodeOf.has(o)&&boxGap({boxes:boxesOf(o)},{x:b.x+b.w/2,y:b.y+b.h/2})-b.h/2<.8*cap)])}
  // (a carboxylate with a bare minus at its outer O: -OOC or COO-)
  if(typeof drawnSigns==='function'&&[...textOf].some(([l,x])=>!gone.has(l)&&/^(COO|OOC|CO2|O2C)$/.test(x))){const minus=(drawnSigns(t)?.found||[]).filter(f=>f.s<0);
    for(const [l,x] of textOf){if(gone.has(l)||!/^(COO|OOC|CO2|O2C)$/.test(x))continue;const b=boxesOf(l),out=x[0]==='C'?Math.max(...b.map(q=>q.x+q.w)):Math.min(...b.map(q=>q.x)),top=Math.min(...b.map(q=>q.y));
      if(minus.some(f=>(x[0]==='C'?f.x-out:out-f.x)>0&&Math.abs(f.x-out)<cap&&Math.abs(f.y-top)<.6*cap))textOf.set(l,'COO-')}}
  const usedLabels=new Set(gone);
  const labelNode=lab=>{
    if(nodeOf.has(lab))return nodeOf.get(lab);
    const text=lab.text;let k=Math.max(0,[...(/^H?[osc]H?$/.test(text)?text.toUpperCase():text)].findIndex(ch=>'ONSPFBIC'.includes(ch)));
    // (BzO, BocN: a group written before its O or N is held by that letter)
    if(/^(B[zZ]|Boc|B[nN]|Piv|Cbz|Fmoc|TBS|TBDPS|PMB|Ph|PMP)[ONS]$/.test(text)&&lab.boxes.length===text.length)k=text.length-1;const b=lab.boxes[k];
    const id=addNode({x:b.x+b.w/2,y:b.y+b.h/2,kind:'label',text,lab});nodeOf.set(lab,id);return id};
  // a short line between two labels is their bond (HO-O of a hydroperoxide, N-Ph, B-R): too short to stay a line of the graph.
  // It points at the middle of a letter at both ends (a charge sign sits higher than the letter it follows);
  // two or three such lines side by side are a double or triple bond.
  const between=new Map(),labSeg=[];
  {const P=t.graph.nodes,A=t.graph.adj;
    P.forEach((p,v)=>{if(A[v].size!==1)return;const [w]=[...A[v]];if(w<v||A[w].size!==1)return;const q=P[w],len=tdist(p,q);if(len<(Math.abs(q.y-p.y)<.2*len?.12:.25)*cap||len>=.28*L)return;
      const ux=(q.x-p.x)/len,uy=(q.y-p.y)/len;
      const at=(e,sx,sy)=>{let best=null;for(const lab of t.labels){if(gone.has(lab))continue;for(const b of boxesOf(lab)){const cx=b.x+b.w/2-e.x,cy=b.y+b.h/2-e.y,gap=boxGap({boxes:[b]},e);
        if(b.h>.6*cap&&gap<.6*cap&&cx*sx+cy*sy>0&&Math.abs(cx*sy-cy*sx)<.25*cap&&(!best||gap<best.gap))best={gap,lab}}}return best?.lab};
      const a=at(p,-ux,-uy),b=at(q,ux,uy);if(!a||!b||a===b)return;
      const i=labelNode(a),j=labelNode(b),k=Math.min(i,j)+','+Math.max(i,j);link(i,j);between.set(k,Math.min(3,(between.get(k)||0)+1));labSeg.push([p,q])})}
  // (two N at bond length whose letters leave only a speck of the bond between them: N-N of a triazole)
  {const ns=t.labels.filter(l=>!gone.has(l)&&textOf.get(l)==='N'&&boxesOf(l).length===1),mid=l=>{const b=boxesOf(l)[0];return {x:b.x+b.w/2,y:b.y+b.h/2}};
    for(const l of ns)for(const o of ns){if(t.labels.indexOf(l)>=t.labels.indexOf(o))continue;const p=mid(l),q=mid(o),d=tdist(p,q),m={x:(p.x+q.x)/2,y:(p.y+q.y)/2};if(d<.6*L||d>1.25*L)continue;
      const i=labelNode(l),j=labelNode(o);if(G.adj[i].has(j)||G.adj[i].size+G.adj[j].size>4||!G.adj[i].size||!G.adj[j].size)continue;
      const specks=(t.blobs||[]).filter(b=>tdist(b,m)<.12*L&&b.len<.25*L&&b.len>=.03*L);if(specks.length!==1)continue;
      const k=Math.min(i,j)+','+Math.max(i,j),b=specks[0];link(i,j);between.set(k,1);labSeg.push([{x:b.x-b.ux*b.len/2,y:b.y-b.uy*b.len/2},{x:b.x+b.ux*b.len/2,y:b.y+b.uy*b.len/2}])}}
  // (an N or O of two bonds beside a metal, a speck of the bond in the narrow gap between their letters, on the straight way)
  {const mid=l=>{const bs=l.boxes,x0=Math.min(...bs.map(b=>b.x)),x1=Math.max(...bs.map(b=>b.x+b.w)),b=bs[0];return {x:(x0+x1)/2,y:b.y+b.h/2,x0,x1,y0:b.y,y1:b.y+b.h}};
    for(const l of t.labels){if(gone.has(l)||!/^[NO]$/.test(textOf.get(l)||'')||!nodeOf.has(l)||G.adj[nodeOf.get(l)].size!==2)continue;const p=mid(l),i=nodeOf.get(l);
      for(const m of t.labels){if(gone.has(m)||!TRACE_METAL.test(textOf.get(m)||'')||!nodeOf.has(m))continue;const q0=mid(m),b0=m.boxes[0],j=nodeOf.get(m);if(G.adj[i].has(j))continue;
      // (the line goes to the middle of the symbol or of its first letter)
      for(const q of [q0,{...q0,x:b0.x+b0.w/2}]){const d=tdist(p,q);if(d>1.5*L)continue;
        const ux=(q.x-p.x)/d,uy=(q.y-p.y)/d,out=(b,o)=>Math.hypot(Math.max(o.x0-b.x,0,b.x-o.x1),Math.max(o.y0-b.y,0,b.y-o.y1));
        const on=(t.blobs||[]).filter(b=>b.len>=.03*L&&b.len<.3*L&&out(b,p)<.4*cap&&out(b,q)<.4*cap&&Math.abs((b.x-p.x)*uy-(b.y-p.y)*ux)<.1*L&&(Math.abs(b.ux*ux+b.uy*uy)>.8||b.len<1.6*b.thick));if(on.length!==1)continue;
        const b=on[0],k=Math.min(i,j)+','+Math.max(i,j);link(i,j);between.set(k,1);labSeg.push([{x:b.x-b.ux*b.len/2,y:b.y-b.uy*b.len/2},{x:b.x+b.ux*b.len/2,y:b.y+b.uy*b.len/2}]);break}
      // (or only a shade of it: the letters nearly touch, and the bond closes a chelate ring of five or six atoms)
      if(!G.adj[i].has(j)&&t.dark){const gx=Math.max(q0.x0-p.x1,p.x0-q0.x1,0),gy=Math.max(q0.y0-p.y1,p.y0-q0.y1,0);
        if(Math.hypot(gx,gy)<.75*cap){let far=new Map([[i,0]]),st=[i];while(st.length){const k=st.shift();if(far.get(k)<5)for(const w of G.adj[k])if(!far.has(w)){far.set(w,far.get(k)+1);st.push(w)}}
          // (from box to box, at the places where they are nearest)
          const X=gx?(q0.x0>p.x1?(p.x1+q0.x0)/2:(p.x0+q0.x1)/2):(Math.max(p.x0,q0.x0)+Math.min(p.x1,q0.x1))/2,Y=gy?(q0.y0>p.y1?(p.y1+q0.y0)/2:(p.y0+q0.y1)/2):(Math.max(p.y0,q0.y0)+Math.min(p.y1,q0.y1))/2,R=.3*cap;let top=0,n=0,sum=0;
          for(let y=Math.ceil(Y-R);y<=Y+R;y++)for(let x=Math.ceil(X-R);x<=X+R;x++)if(Math.hypot(x-X,y-Y)<=R&&x>=0&&y>=0&&x<t.W&&y<t.H&&!(x>=p.x0-2&&x<=p.x1+2&&y>=p.y0-2&&y<=p.y1+2)&&!(x>=q0.x0-2&&x<=q0.x1+2&&y>=q0.y0-2&&y<=q0.y1+2)){const v=t.dark[y*t.W+x];n++;sum+=v;top=Math.max(top,v)}
          if([4,5].includes(far.get(j))&&n&&top>=30&&top>2.5*(sum/n)){link(i,j);labSeg.push([{x:X-1,y:Y-1},{x:X+1,y:Y+1}])}}}
      if(G.adj[i].has(j))break}}}
  // (S or P of a sulfonamide or phosphate, and the N or O beside it: a dash between their letters that points at both)
  {const atomBox=(l,re)=>{const x=textOf.get(l);if(!re.test(x)||l.boxes.length!==l.text.length)return null;const k=[...l.text].findIndex(c=>'NOSP'.includes(c));return k<0?null:l.boxes[k]},mid=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
    for(const l of t.labels){if(gone.has(l)||!nodeOf.has(l))continue;const bl=atomBox(l,/^[SP]$/);if(!bl)continue;for(const o of t.labels){if(o===l||gone.has(o)||!nodeOf.has(o))continue;const bo=atomBox(o,/^(N|NH|HN|O)$/);if(!bo)continue;
      const p=mid(bl),q=mid(bo),d=tdist(p,q),i=nodeOf.get(l),j=nodeOf.get(o);if(d<.6*L||d>1.25*L||G.adj[i].has(j)||!G.adj[i].size||G.adj[j].size!==1||G.adj[i].size>3)continue;
      const ux=(q.x-p.x)/d,uy=(q.y-p.y)/d,on=(t.blobs||[]).filter(b=>{const u=(b.x-p.x)*ux+(b.y-p.y)*uy,v=Math.abs((b.y-p.y)*ux-(b.x-p.x)*uy);return u>.25*d&&u<.75*d&&v<.12*L});
      if(on.length!==1||on[0].len<1.7*on[0].thick||on[0].len>.35*L||Math.abs(on[0].ux*ux+on[0].uy*uy)<.94)continue;
      const b=on[0],k=Math.min(i,j)+','+Math.max(i,j);link(i,j);between.set(k,1);labSeg.push([{x:b.x-b.ux*b.len/2,y:b.y-b.uy*b.len/2},{x:b.x+b.ux*b.len/2,y:b.y+b.uy*b.len/2}])}}}
  // hashed wedges join the atom at the narrow end to the atom or label at the wide end
  const hashed=new Map(),hashSeg=[],openHash=[],fixed0=new Set();
  // (the bonds of a metal to the letters around it, read with the lines)
  const metalWedge=new Map(),metalMarks=new Set();
  for(const e of G.metals){const key=Math.min(e.m,e.x)+','+Math.max(e.m,e.x);if(gone.has(N[e.m].lab)||gone.has(N[e.x].lab))continue;
    hashSeg.push({narrow:e.seg[0],wide:e.seg[1],blobs:[],broad:!/^(line|dash)$/.test(e.kind)});e.marks.forEach(m=>metalMarks.add(m));
    if(e.kind==='hash')hashed.set(key,e.m);else{fixed0.add(key);if(e.kind==='wedge')metalWedge.set(key,e.narrow)}}
  for(const h of hashes){if(h.blobs.length&&h.blobs.every(i=>metalMarks.has(t.blobs[i])))continue;
    // (three specks close together at a letter: its own ragged edge)
    if(!h.known&&h.blobs.length<=3&&tdist(h.narrow,h.wide)<.2*L&&t.labels.some(l=>[h.narrow,h.wide].some(p=>boxGap({boxes:boxesOf(l)},p)<.15*cap)))continue;
    const end=(p,q)=>{let best=null;const ux=(p.x-q.x),uy=(p.y-q.y),ul=Math.hypot(ux,uy)||1;
      // (not the ends of a short loose line: a dash of the same row read as a line)
      const dash=i=>{if(G.adj[i].size!==1)return false;const [j]=[...G.adj[i]];return G.adj[j].size===1&&tdist(N[i],N[j])<.3*L};
      N.forEach((nd,i)=>{if(!G.alive[i]||nd.kind==='label'||dash(i))return;const vx=nd.x-p.x,vy=nd.y-p.y,along=(vx*ux+vy*uy)/ul,off=Math.abs(vx*uy-vy*ux)/ul,d=Math.hypot(vx,vy);
        // faint dashes at the narrow end may be missing: the atom lies further along the row
        if((d<.4*L||(along>0&&along<.75*L&&off<.2*L))&&(!best||d<best.d))best={d,i}});
      // (a label behind the end, back along the row, is the other end's)
      for(const lab of t.labels){if(gone.has(lab)||textOf.get(lab)==='H'&&nodeOf.has(lab)&&G.adj[nodeOf.get(lab)].size)continue;const d=boxGap({boxes:boxesOf(lab)},{x:p.x+ux/ul*.1*L,y:p.y+uy/ul*.1*L});
        const lb=boxesOf(lab),lx=lb.reduce((s,b)=>s+b.x+b.w/2,0)/lb.length-p.x,ly=lb.reduce((s,b)=>s+b.y+b.h/2,0)/lb.length-p.y;
        // (the dashes run past letters that stand beside them, and an atom lies ahead of them on their line)
        if(best&&best.i!==undefined&&lb.every(b=>{let m=1e9;for(let e=0;e<=1.2*cap;e+=.1*cap)m=Math.min(m,Math.hypot(Math.max(b.x-p.x-ux/ul*e,0,p.x+ux/ul*e-b.x-b.w),Math.max(b.y-p.y-uy/ul*e,0,p.y+uy/ul*e-b.y-b.h)));return m>.28*cap})&&(q=>{const vx=q.x-p.x,vy=q.y-p.y;return (vx*ux+vy*uy)/ul>.05*L&&Math.abs(vx*uy-vy*ux)/ul<.12*L})(N[best.i]))continue;
        if(d<.9*cap&&lx*ux+ly*uy>-.2*L*ul&&(!best||d<best.d))best={d,lab}}
      // faint dashes at the narrow end (a long hashed bond in a crowded drawing): a letter further along the row, in line with it
      if(!best)for(const lab of t.labels){if(gone.has(lab))continue;const bs=boxesOf(lab),b=bs[0],vx=b.x+b.w/2-p.x,vy=b.y+b.h/2-p.y,along=(vx*ux+vy*uy)/ul,off=Math.abs(vx*uy-vy*ux)/ul;
        if(along>0&&along<2*L&&along+ul<1.7*L&&off<.3*L&&(!best||along<best.d))best={d:along,lab}}
      return best?(best.lab?labelNode(best.lab):best.i):null};
    const had=new Set(nodeOf.keys());
    let a=end(h.narrow,h.wide),b=end(h.wide,h.narrow);
    // pieces of letters outside the structure (a caption, the number of an atom): both ends come out at one label, or at
    // one atom beside the row; no bond
    if(a!==null&&a===b){const lab=N[a].kind==='label'?N[a].lab:null,hx=h.wide.x-h.narrow.x,hy=h.wide.y-h.narrow.y,hl=Math.hypot(hx,hy)||1;
      if(hl<.45*L&&(lab?h.blobs.length<=2:h.blobs.length<=3&&Math.abs((N[a].x-h.narrow.x)*hy-(N[a].y-h.narrow.y)*hx)/hl>.2*L)){if(lab&&!had.has(lab)){nodeOf.delete(lab);G.alive[a]=false}continue}}
    else if(a===null&&h.blobs.length<=3){const hx=h.wide.x-h.narrow.x,hy=h.wide.y-h.narrow.y,hl=Math.hypot(hx,hy)||1;
      if(hl<.45*L&&(b===null||N[b].kind==='pt'&&Math.abs((N[b].x-h.narrow.x)*hy-(N[b].y-h.narrow.y)*hx)/hl>.2*L))continue}
    // (dashes of one length: the end that points away from the structure is a methyl group)
    // (on a silicon, germanium or tin: both ends may come out at its letters, the one farther from them is the methyl group)
    const centre=i=>i!==null&&N[i].kind==='label'&&N[i].lab&&/^(Si|Ge|Sn)$/i.test(textOf.get(N[i].lab)||'');
    if(a===b&&centre(a)&&h.blobs.length>=3){const g=e=>boxGap({boxes:boxesOf(N[a].lab)},e),far=g(h.narrow)>g(h.wide)?h.narrow:h.wide;
      if(g(far)>.35*L)b=addNode({x:far.x,y:far.y,kind:'pt'})}
    if(!h.known&&a===null&&b!==null&&(N[b].kind==='pt'||centre(b))&&h.blobs.length>=3){a=b;b=addNode({x:h.narrow.x,y:h.narrow.y,kind:'pt'})}
    // (the narrow end at the edge of the picture: the stereocentre itself was cut off, its atom is an end here)
    if(a===null&&b!==null&&N[b].kind==='pt'){const p=cutHash(t,h,L);if(p)a=addNode(p)}
    // (dashes that end beside an O which has its bonds already, the O of a C=O or of a ring, end in a methyl group there)
    // (or that point past a letter with bonds of its own, well to one side of it)
    const beyond=()=>{const hx=h.wide.x-h.narrow.x,hy=h.wide.y-h.narrow.y,hl=Math.hypot(hx,hy)||1;return G.adj[b].size>0&&boxesOf(N[b].lab).every((q,k,bs)=>{if(bs.length===(textOf.get(N[b].lab)||'').length&&textOf.get(N[b].lab)[k]==='H'&&bs.length>1)return true;const x=q.x+q.w/2-h.wide.x,y=q.y+q.h/2-h.wide.y;return (x*hx+y*hy)/hl<.7*Math.hypot(x,y)&&Math.abs(x*hy-y*hx)/hl>.3*L})};
    if(a!==null&&b!==null&&a!==b&&h.blobs.length>=4&&tdist(h.narrow,h.wide)>.45*L&&N[b].kind==='label'&&(beyond()||textOf.get(N[b].lab)==='O'&&(G.adj[b].size>=2||G.adj[b].size===1&&(([c])=>{const l=tdist(N[b],N[c])||1,ux=(N[b].x-N[c].x)/l,uy=(N[b].y-N[c].y)/l,X=(N[b].x+N[c].x)/2,Y=(N[b].y+N[c].y)/2;
      return G.seconds.some(([P,Q])=>{const q=tdist(P,Q)||1;return Math.abs((Q.x-P.x)*ux+(Q.y-P.y)*uy)/q>.95&&Math.hypot((P.x+Q.x)/2-X,(P.y+Q.y)/2-Y)<.4*L})})([...G.adj[b]]))))b=addNode({x:h.wide.x,y:h.wide.y,kind:'pt'});
    // (in the diagnosis, a hashed bond without its atoms is left out)
    if(a===null||a===b){if(buildStop('hash end'))return null;continue}
    if(b===null)b=addNode({x:h.wide.x,y:h.wide.y,kind:'pt'});
    // a hashed bond to a drawn H starts at the other atom
    const isH=i=>N[i].kind==='label'&&textOf.get(N[i].lab)==='H';
    // (and one to a halogen, an end atom, starts at the other label: Si–F)
    const isX=i=>N[i].kind==='label'&&/^(F|Cl|Br|I)$/.test(textOf.get(N[i].lab)||'');
    if(isH(a)!==isH(b)){if(isH(a))[a,b]=[b,a]}
    else if(!h.known&&isX(a)!==isX(b)&&N[isX(a)?b:a].kind==='label'){if(isX(a))[a,b]=[b,a]}
    // (dashes of one length: the narrow end is the stereocentre, the end with more bonds drawn; the other a label or a chain end)
    else if(!h.known&&(()=>{const da=G.adj[a].size,db=G.adj[b].size,lo=da<db?a:b;return da!==db&&Math.max(da,db)>=2&&(N[lo].kind==='label'||G.adj[lo].size<=1)})()){if(G.adj[b].size>G.adj[a].size)[a,b]=[b,a]}
    // (even dashes from a ring carbon to the N or O of another ring: the carbon is the stereocentre)
    else if(!h.known&&h.blobs.length>=3&&(()=>{const pt=i=>N[i].kind==='pt'&&G.adj[i].size>=2,het=i=>N[i].kind==='label'&&/^(N|O|S|NH|HN)$/.test(textOf.get(N[i].lab)||'');if(pt(b)&&het(a))[a,b]=[b,a];return pt(a)&&het(b)})());
    // (even dashes from a ring to an atom with a double bond, an aromatic ring: that one is no stereocentre)
    else if(!h.known&&h.blobs.length>=4&&[a,b].every(i=>N[i].kind==='pt'&&G.adj[i].size>=2)&&(()=>{const dbl=i=>[...G.adj[i]].some(j=>{const l=tdist(N[i],N[j])||1,ux=(N[j].x-N[i].x)/l,uy=(N[j].y-N[i].y)/l,X=(N[i].x+N[j].x)/2,Y=(N[i].y+N[j].y)/2;
      return G.seconds.some(([P,Q])=>{const q=tdist(P,Q)||1;return q>.4*l&&Math.abs((Q.x-P.x)*ux+(Q.y-P.y)*uy)/q>.95&&Math.hypot((P.x+Q.x)/2-X,(P.y+Q.y)/2-Y)<.35*L})});const da=dbl(a),db=dbl(b);if(da===db)return false;if(da)[a,b]=[b,a];return true})());
    // (even dashes between two atoms of three bonds and more, the two halves of a dimer: drawn as they are, their configuration left open)
    else if(!h.known&&h.blobs.length>=5&&[a,b].every(i=>N[i].kind==='pt'&&G.adj[i].size>=3))openHash.push([a,b]);
    else if(!h.known){if(buildStop('hash direction'))return null}
    // the atoms found must lie along the row of dashes, not off to one side of it
    // (in a label of several letters, the letter the dashes end at)
    {const at=letterAt(N[b],h.wide);
     const ax=at.x-N[a].x,ay=at.y-N[a].y,hx=h.wide.x-h.narrow.x,hy=h.wide.y-h.narrow.y;
      if(Math.abs(ax*hx+ay*hy)<.94*Math.hypot(ax,ay)*Math.hypot(hx,hy)){if(buildStop('hash end'))return null}}
    link(a,b);hashed.set(a<b?a+','+b:b+','+a,a);hashSeg.push(h);
  }
  // groups written as one label (CO2H, OMe): the first atom takes the bond, the others are added beside it
  const fixed=new Map([...between,...[...fixed0].map(k=>[k,1])]),charge=new Map(),fragOf=new Map();
  for(const [lab,i] of nodeOf){if(gone.has(lab)||!G.alive[i])continue;const raw=textOf.get(lab),fr=lab.lead?null:isoAt(raw,N[i])?TRACE_ISO:TRACE_FRAGS[raw]||TRACE_FRAGS[raw.replace(/o/g,'O')]||groupFrag(rd,raw)||genericFrag(raw);
    if(!fr){
      // N with one or two groups and its other bonds drawn: the label becomes N, each group joins it
      const ns=nSub(raw),gf=ns?.gen?[['R'],[]]:ns&&groupFrag(rd,ns.name)||ns&&[[ns.name==='Me'?'C':''],[]];if(!ns||!gf[0][0]||!G.adj[i].size||ns.gen&&G.adj[i].size<2)continue;
      {const nb=(ns.el?!/P$/.test(raw):raw.startsWith('N'))?lab.boxes[0]:lab.boxes[lab.boxes.length-1];N[i].x=nb.x+nb.w/2;N[i].y=nb.y+nb.h/2}
      const c=N[i];let dx=0,dy=0;for(const w of G.adj[i]){dx+=c.x-N[w].x;dy+=c.y-N[w].y}const dl=Math.hypot(dx,dy)||1;if(dl===1)dx=1;
      for(let q=0;q<ns.count;q++){const side=ns.count>1?(q?1:-1)*.9:0,cs=Math.cos(side),sn=Math.sin(side),ux=(dx*cs-dy*sn)/dl,uy=(dx*sn+dy*cs)/dl;
        const ids=gf[0].map((el,j)=>addNode({x:c.x+ux*L*(.6+.35*j)-uy*L*.3*(j%2),y:c.y+uy*L*(.6+.35*j)+ux*L*.3*(j%2),kind:'frag',el,...(ns.gen?{gen:ns.name}:{})}));
        link(i,ids[0]);fixed.set(Math.min(i,ids[0])+','+Math.max(i,ids[0]),1);
        for(const [p,r,o] of gf[1]){link(ids[p],ids[r]);fixed.set(Math.min(ids[p],ids[r])+','+Math.max(ids[p],ids[r]),o)}
        for(const k in gf[2]||{})charge.set(ids[k],gf[2][k])}
      textOf.set(lab,ns.el||'N');continue}
    if(G.adj[i].size!==1){if(buildStop('group',raw))return null}
    const [w]=[...G.adj[i]],c=N[i],dx=c.x-N[w].x,dy=c.y-N[w].y,dl=Math.hypot(dx,dy)||1,ids=[i];fragOf.set(i,fr);
    fr[0].slice(1).forEach((el,j)=>{const ang=(j%2?1:-1)*(.6+.5*(j>>1)),r=.5*L*(1+(j>>1)),cs=Math.cos(ang),sn=Math.sin(ang);
      const at=fr[4]?.[j+1];
      ids.push(addNode({x:at?c.x+.6*L*(dx*at[0]-dy*at[1])/dl:c.x+r*(dx*cs-dy*sn)/dl,y:at?c.y+.6*L*(dy*at[0]+dx*at[1])/dl:c.y+r*(dx*sn+dy*cs)/dl,kind:'frag',el,gen:fr[3]?.[j+1]}))});
    for(const [p,q,o] of fr[1]){link(ids[p],ids[q]);fixed.set(Math.min(ids[p],ids[q])+','+Math.max(ids[p],ids[q]),o)}
    for(const k in fr[2]||{})charge.set(ids[k],fr[2][k]);
  }
  // atoms on a straight line (C-C#N, C-C#C-C) show no bend: a long line is cut where the number of parallel lines changes
  // (not the bonds of a group label's atoms: they are placed without a drawing and may lie across other lines)
  {const inkAt=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]===1};
    const pairs=[];N.forEach((_,v)=>{if(G.alive[v])for(const w of G.adj[v])if(w>v&&tdist(N[v],N[w])>1.6*L&&N[v].kind!=='frag'&&N[w].kind!=='frag')pairs.push([v,w])});
    // ink on another bond of the graph (one leaving the same atom at a small angle, or one crossing behind) is not a parallel line
    const edges=[];N.forEach((_,v)=>{if(G.alive[v])for(const w of G.adj[v])if(w>v)edges.push([v,w])});
    const onEdge=(x,y,v,w)=>edges.some(([a,b])=>{if(a===v&&b===w||a===w&&b===v)return false;const P=N[a],Q=N[b],dx=Q.x-P.x,dy=Q.y-P.y,l2=dx*dx+dy*dy||1,
      u=Math.max(0,Math.min(1,((x-P.x)*dx+(y-P.y)*dy)/l2));return Math.hypot(x-P.x-u*dx,y-P.y-u*dy)<.12*L});
    for(const [v,w] of pairs){const A=N[v],B=N[w],len=tdist(A,B),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,step=.04*L,cnt=[];
      for(let d=.1*L;d<=len-.1*L;d+=step){const cx=A.x+ux*d,cy=A.y+uy*d;let runs=0,on=false;
        for(let o=-.3*L;o<=.3*L;o++){const x=cx-uy*o,y=cy+ux*o,i=inkAt(x,y)&&!onEdge(x,y,v,w);if(i&&!on)runs++;on=i}
        cnt.push(Math.min(3,runs))}
      // runs of equal count at least a third of a bond long
      const runs=[];for(let i=0;i<cnt.length;){let j=i;while(j<cnt.length&&cnt[j]===cnt[i])j++;if(cnt[i]>0&&(j-i)*step>=.35*L)runs.push({c:cnt[i],i,j});i=j}
      const cuts=[];for(let k=1;k<runs.length;k++)if(runs[k].c!==runs[k-1].c)cuts.push(.1*L+step*(runs[k-1].j+runs[k].i-1)/2);
      if(!cuts.length||cuts.length>2)continue;
      G.adj[v].delete(w);G.adj[w].delete(v);let prev=v;
      for(const d of cuts){const id=addNode({x:A.x+ux*d,y:A.y+uy*d,kind:'pt'});link(prev,id);prev=id}
      link(prev,w)}}
  // two lines of equal length from one atom to a free end (C=CH2 drawn with both lines whole) are one double bond
  const twin=new Set();
  N.forEach((c,ci)=>{if(!G.alive[ci])return;const ends=[...G.adj[ci]].filter(v=>N[v].kind==='pt'&&G.adj[v].size===1&&tdist(N[v],c)>.6*L);
    for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){const a=ends[i],b=ends[j];if(!G.alive[a]||!G.alive[b])continue;
      if(tdist(N[a],N[b])<.3*L&&tangle(N[a],c,N[b])<25){N[a].x=(N[a].x+N[b].x)/2;N[a].y=(N[a].y+N[b].y)/2;G.adj[b].clear();G.adj[ci].delete(b);G.alive[b]=false;twin.add(Math.min(a,ci)+','+Math.max(a,ci))}}});
  const live=N.map((_,i)=>i).filter(i=>G.alive[i]);
  // the largest connected part is the structure; captions and stray marks fall apart from it
  // (the bond of a second metal to a bridging H that stops just short of the letter, as the wide end of a wedge does)
  G.nodes.forEach((p,v)=>{if(p.kind!=='pt'||G.adj[v].size!==1)return;const [w]=[...G.adj[v]],M=G.nodes[w];if(M.kind!=='label'||!TRACE_METAL.test(textOf.get(M.lab)||''))return;const l=tdist(p,M)||1;
    for(const h of t.labels){if(gone.has(h)||textOf.get(h)!=='H'||!nodeOf.has(h))continue;const j=nodeOf.get(h),H=G.nodes[j];if(G.adj[j].size!==1||j===w||G.adj[j].has(w)||!G.adj[j].size||![...G.adj[j]].every(k=>TRACE_METAL.test(textOf.get(G.nodes[k].lab)||'')))continue;
      const b=h.boxes[0],c={x:b.x+b.w/2,y:b.y+b.h/2},d=tdist(p,c)||1;if(boxGap(h,p)>.7*cap||((c.x-p.x)*(p.x-M.x)+(c.y-p.y)*(p.y-M.y))/l/d<.8)continue;
      G.adj[w].delete(v);G.adj[v].delete(w);link(w,j);const q=M.tips?.get(v);if(q){M.tips.delete(v);M.tips.set(j,q)}(H.tips??=new Map()).set(w,{x:p.x,y:p.y});break}});
  const seen=new Set(),comps=[];let part=[];
  for(const s0 of live){if(seen.has(s0))continue;const comp=[s0];seen.add(s0);
    for(let k=0;k<comp.length;k++)for(const j of G.adj[comp[k]])if(G.alive[j]&&!seen.has(j)){seen.add(j);comp.push(j)}
    comps.push(comp);if(comp.length>part.length)part=comp}
  // (a chain of three bonds or more that ends right at the structure without a bond to it is a side chain whose first bond was not read)
  for(const c of comps){if(c===part||c.length<4||c.some(v=>N[v].kind!=='pt'))continue;const long=c.flatMap(v=>[...G.adj[v]].filter(w=>w>v&&tdist(N[v],N[w])>.7*L&&tdist(N[v],N[w])<1.4*L)).length;
    if(long<3)continue;const v=c.find(v=>G.adj[v].size===1&&part.some(w=>N[w].kind==='pt'&&tdist(N[v],N[w])<.6*L));if(v!==undefined&&buildStop('loose piece','',N[v]))return null}
  // a short loose line end (a stray mark) is not an atom
  part=part.filter(v=>!(N[v].kind==='pt'&&!cuts.has(v)&&G.adj[v].size===1&&[...G.adj[v]].every(w=>tdist(N[v],N[w])<.5*L&&!hashed.has(Math.min(v,w)+','+Math.max(v,w)))));
  if(part.length<3)return null;
  // generic groups: the text of each R atom, by its atom
  const id=new Map(part.map((v,i)=>[v,i])),types=[],hcount=[],genOf=new Map();
  for(const v of part){const nd=N[v];
    if(nd.kind==='frag'){if(nd.gen)genOf.set(types.length,nd.gen);types.push(nd.el);hcount.push(null);continue}
    if(cuts.has(v)&&G.adj[v].size===1){genOf.set(types.length,ATTACH);types.push('R');hcount.push(0);continue}
    if(nd.kind!=='label'){types.push('C');hcount.push(null);continue}
    if(nd.lab)usedLabels.add(nd.lab);
    if(nd.open){types.push(nd.el);hcount.push(0);continue}
    if(fragOf.has(v)){types.push(fragOf.get(v)[0][0]);hcount.push(null);continue}
    const raw0=nd.lab&&!nd.split?textOf.get(nd.lab):nd.text||'',raw=oneElement(raw0),text=/^[oOH0-9]+$/.test(raw)?raw.toUpperCase():raw;
    if(text==='C'){types.push('C');hcount.push(null);continue}
    if(text==='Me'||text==='CH3'||text==='H3C'){types.push('C');hcount.push(3);continue}
    // (an H outside a repeat bracket that crosses its bond, H-[NH...]n: an end group of its own, carried through as Ts)
    if(text==='H'){const w=G.adj[v].size===1?N[[...G.adj[v]][0]]:null,cut=w&&(t.brk||[]).some(k=>[k.open,k.close].some(({C})=>{const l=tdist(nd,w)||1,f=((C.x-nd.x)*(w.x-nd.x)+(C.y-nd.y)*(w.y-nd.y))/l/l;return f>.1&&f<.9&&Math.abs((C.x-nd.x)*(w.y-nd.y)-(C.y-nd.y)*(w.x-nd.x))/l<.15*L}));
      types.push(cut?'Ts':'H');hcount.push(0);continue}
    if(/^(R3N|NR3|SiR3|R3Si)$/.test(text)&&G.adj[v].size===1){genOf.set(types.length,text);types.push('R');hcount.push(0);continue}
    // a circled charge sign (+ or - inside a ring) is read as O: an O has no ink at its middle
    if(text==='O'&&nd.lab){const bs=boxesOf(nd.lab);if(bs.length===1){const b=bs[0],cx=Math.round(b.x+b.w/2),cy=Math.round(b.y+b.h/2),r=Math.max(1,Math.round(.06*cap));let n=0;
      for(let d=-r;d<=r;d++)if(t.weak[cy*t.W+cx+d]||t.weak[(cy+d)*t.W+cx])n++;if(n>r){if(buildStop('charge sign','',{x:cx,y:cy}))return null}}}
    // (when the diagnosis passes over an unread label, it stands for a carbon so that the later stops can be found)
    // (a letter cut by the edge of the picture reads as I or C)
    if(/^[IC]$/.test(text)&&nd.lab?.boxes?.length===1&&(b=>b.x<=2||b.y<=2||b.x+b.w>=t.W-2||b.y+b.h>=t.H-2)(nd.lab.boxes[0])&&buildStop('label',text,nd))return null;
    const fm=labelFormula(text);if(!fm||fm.length!==1){if(buildStop('label',text,nd))return null;types.push('C');hcount.push(null);continue}
    // a generic group is one that is clearly written as such (R, R1, R', Ar, PG)
    // (in letters as tall as the other labels: a small R beside a stereocentre is its descriptor)
    // (a Z at the end of one bond may be benzyloxycarbonyl)
    if(fm[0]==='R'){const gl=text==='Z'&&G.adj[v].size<2?null:genericLabel(text);if(!gl||gl.els.length!==1||nd.lab&&nd.lab.boxes[0].h<.85*cap){if(buildStop('label',text,nd))return null}genOf.set(types.length,gl.text)}
    types.push(fm[0]);hcount.push(fm[0]==='Mc'?0:hydrogens(text,fm[0]));
  }
  const bonds=[];for(const v of part)for(const w of G.adj[v])if(G.alive[w]&&id.has(w)&&id.get(w)>id.get(v))bonds.push([id.get(v),id.get(w)]);
  // the dot of a radical: one round mark alone beside a carbon, darker than a dash of a hashed bond is long; at most two in a drawing
  const radical=new Set(),dots=[];
  // (not the point of a number, nor a dot of a row of text: nothing small stands beside it)
  let small=null;const alone=b=>{small??=components(t.weak,t.W,t.H).stats.filter(s=>s&&s.w<1.2*cap&&s.h<1.2*cap);
    return !small.some(s=>{const d=Math.hypot(Math.max(s.x-b.x,0,b.x-s.x-s.w),Math.max(s.y-b.y,0,b.y-s.y-s.h));return d>0&&d<.45*cap&&!t.labels.some(l=>boxesOf(l).some(q=>s.x+s.w/2>q.x-2&&s.x+s.w/2<q.x+q.w+2&&s.y+s.h/2>q.y-2&&s.y+s.h/2<q.y+q.h+2))})};
  // (nor the dot of an i, right above a narrow letter)
  const iDot=b=>t.labels.some(l=>boxesOf(l).some(q=>q.w<.3*cap&&q.h>.5*cap&&Math.abs(b.x-q.x-q.w/2)<.12*cap&&b.y<q.y+.05*cap&&b.y>q.y-.45*cap));
  // (a plus sign fills less of its square than a disc does)
  {const B=t.blobs||[],inHash=new Set(hashes.flatMap(h=>h.blobs)),box=b=>t.labels.some(l=>boxesOf(l).some(q=>b.x>q.x-.05*cap&&b.x<q.x+q.w+.05*cap&&b.y>q.y&&b.y<q.y+q.h)),found=[];
    const stars=new Set(starMarks(t));B.forEach((b,k)=>{if(stars.has(b)||inHash.has(k)||b.len>1.35*b.thick||b.thick<.06*L||b.thick>.22*L||b.area<.7*b.len*b.thick*.785||b.box&&b.box.area<.6*b.box.w*b.box.h||box(b)||iDot(b)||!alone(b))return;
      if(B.some((o,j)=>j!==k&&Math.hypot(o.x-b.x,o.y-b.y)<.45*L&&!(o.len>.5*L)&&!box(o)))return;
      let best=null;part.forEach((v,i)=>{if(!/^(C|Si|Ge|Sn|N|O|P|B)$/.test(types[i])||N[v].kind==='frag'||types[i]!=='C'&&N[v].kind!=='label')return;const lab=N[v].kind==='label'?N[v].lab:null,d=lab?boxGap({boxes:boxesOf(lab)},b):tdist(N[v],b);if(d<(lab?.6*cap:.42*L)&&d>(lab?0:.12*L)&&(!best||d<best.d))best={d,i}});
      if(best)found.push([k,best.i])});
    // (not on an atom that has all its bonds, nor among the points of a grid)
    const full={O:2,N:3,C:4,Si:4,Ge:4,Sn:4,P:3,B:3},free=([k,i])=>bonds.filter(p=>p.includes(i)).length+(N[part[i]].kind==='label'?hydrogens(labelFix(N[part[i]].text||''),types[i])||0:0)<full[types[i]]&&
      // (nor what is left of a bond that passes behind another one right before its letter)
      !bonds.some(p=>{if(!p.includes(i))return false;const A=N[part[i]],Z=N[part[p[0]===i?p[1]:p[0]]],l=tdist(A,Z)||1,ux=(Z.x-A.x)/l,uy=(Z.y-A.y)/l,on=(B[k].x-A.x)*ux+(B[k].y-A.y)*uy;return on>0&&on<l&&Math.abs((B[k].x-A.x)*uy-(B[k].y-A.y)*ux)<.1*L}),grid=b=>B.filter(o=>o.len<1.35*o.thick&&Math.abs(o.len-b.len)<.3*b.len&&!box(o)&&!iDot(o)).length>8;
    if(found.length&&found.length<=2)for(const [k,i] of found)if(free([k,i])&&!grid(B[k])){radical.add(i);dots.push(B[k])}}
  // (the dots kept with a label: lone pairs, and an unpaired electron when their number is odd)
  part.forEach((v,i)=>{const l=N[v].kind==='label'&&!fragOf.has(v)?N[v].lab:null;if(l?.sign)charge.set(v,l.sign.s)});
  const electrons=new Map();part.forEach((v,i)=>{const l=N[v].kind==='label'&&!fragOf.has(v)?N[v].lab:null;if(!l?.dots)return;electrons.set(i,l.dots.length);if(l.dots.length%2&&types[i]!=='Rf')radical.add(i);if(l.dotSign)charge.set(v,-1)});
  const order=bonds.map(()=>1),pk=(a,b)=>Math.min(part[a],part[b])+','+Math.max(part[a],part[b]);
  // a removed parallel line beside a bond makes it double
  // (the tie of a group at no fixed place to its ring is no line)
  const ties=new Set(G.open.map(([v,w])=>Math.min(v,w)+','+Math.max(v,w)));for(const q of ties)fixed.set(q,1);
  // (a ring with a circle inside: single and double bonds in turn, each atom of such rings in one double bond)
  {const own=new Set(),rb=new Map();for(const {ring:q} of G.ovals||[]){if(q.length!==6)continue;const ids=q.map(v=>id.get(v));if(ids.some(i=>i===undefined||types[i]!=='C'&&types[i]!=='N'))continue;ids.forEach((a,i)=>{const b=ids[(i+1)%6];own.add(a);rb.set(pk(a,b),[a,b])})}
    const list=[...own],bs=[...rb.values()],mate=new Map(),go=()=>{const v=list.find(x=>!mate.has(x));if(v===undefined)return true;for(const [a,b] of bs){const w=a===v?b:b===v?a:-1;if(w<0||mate.has(w))continue;mate.set(v,w);mate.set(w,v);if(go())return true;mate.delete(v);mate.delete(w)}return false};
    if(list.length&&go())for(const [k,[a,b]] of rb)fixed.set(k,mate.get(a)===b?2:1);
    // (a circle in a ring of another size, or one that the double bonds cannot be shared out in, would leave a ring of single bonds)
    if((G.ovals||[]).some(({ring:q})=>!q.every((v,i)=>rb.has(pk(id.get(v),id.get(q[(i+1)%q.length]))))||!q.every(v=>mate.has(id.get(v)))))if(buildStop('ring circle'))return null}
  const crossed=k=>G.open.some(o=>!N[o[0]].middle&&pk(...bonds[k])===Math.min(o[2],o[3])+','+Math.max(o[2],o[3]));
  const secondOf=[],beside=(P,Q,A,B,len)=>{const lq=Math.hypot(Q.x-P.x,Q.y-P.y),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;if(!lq||Math.abs(((Q.x-P.x)*ux+(Q.y-P.y)*uy)/lq)<.95)return null;
    const mx=(P.x+Q.x)/2-A.x,my=(P.y+Q.y)/2-A.y,along=mx*ux+my*uy,off=Math.abs(mx*uy-my*ux);return along>.1*len&&along<.9*len&&off>(lq<.67*len?.05:.08)*L&&off<.5*L?off:null};
  bonds.forEach(([a,b],k)=>{const A=N[part[a]],B=N[part[b]],len=Math.hypot(B.x-A.x,B.y-A.y);if(!len)return;
    if(twin.has(pk(a,b))){order[k]=2;return}
    if(fixed.has(pk(a,b))){order[k]=fixed.get(pk(a,b));return}
    for(const [P,Q] of G.seconds){const off=beside(P,Q,A,B,len);
      // (between two bonds, in a narrow ring seen from the side, it belongs to the one it lies closer to)
      if(off!==null&&!bonds.some(([p,q],j)=>{if(j===k||off<.25*L||fixed.has(pk(p,q)))return false;const C=N[part[p]],D=N[part[q]],l=Math.hypot(D.x-C.x,D.y-C.y),o=l?beside(P,Q,C,D,l):null;return o!==null&&o<.7*off})){order[k]=2;secondOf.push([P,Q]);break}}});
  // (a second line of which only a short piece is left, inside the ring beside the middle of a ring bond between two atoms that
  // have room for it; nothing else small near it)
  {const ringed=(a,b)=>{let q=[a];const seen=new Set([a]);for(let d=0;d<7&&q.length;d++){const n=[];for(const x of q)for(const e of bonds){const y=e[0]===x?e[1]:e[1]===x?e[0]:-1;if(y<0||seen.has(y)||x===a&&y===b)continue;if(y===b)return true;seen.add(y);n.push(y)}q=n}return false};
  const inHash=new Set(hashes.flatMap(h=>h.blobs)),sum=i=>bonds.reduce((n,p,j)=>n+(p.includes(i)?order[j]:0),0);
    (t.blobs||[]).forEach((m,q)=>{if(inHash.has(q)||!(m.len>.25*L)||m.len>.6*L||!(m.thick<.5*m.len)||t.blobs.some((o,j)=>j!==q&&tdist(o,m)<.6*L))return;
      const hit=[];bonds.forEach(([a,b],k)=>{const A=N[part[a]],B=N[part[b]],len=tdist(A,B);if(order[k]!==1||hashed.has(pk(a,b))||fixed.has(pk(a,b))||A.kind!=='pt'||B.kind!=='pt'||len<.7*L||len>1.3*L)return;const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,al=(m.x-A.x)*ux+(m.y-A.y)*uy,off=Math.abs((m.x-A.x)*uy-(m.y-A.y)*ux);
        if(Math.abs(m.ux*ux+m.uy*uy)>.96&&al>.3*len&&al<.7*len&&off>.09*L&&off<.3*L&&sum(a)<4&&sum(b)<4&&[[a,b],[b,a]].every(([p,q])=>bonds.some(e=>{const o=e[0]===p?e[1]:e[1]===p?e[0]:-1;if(o<0||o===q)return false;const O=N[part[o]],side=(x,y)=>(x-A.x)*uy-(y-A.y)*ux;return side(O.x,O.y)*side(m.x,m.y)>0&&Math.abs(side(O.x,O.y))>.3*L}))&&ringed(a,b))hit.push(k)});if(hit.length===1)order[hit[0]]=2})}
  // C=O written with both letters: its two short lines stand side by side in the gap between them
  bonds.forEach(([a,b],k)=>{const A=N[part[a]],B=N[part[b]],len=Math.hypot(B.x-A.x,B.y-A.y);if(order[k]!==1||A.kind!=='label'||B.kind!=='label'||!len||fixed.has(pk(a,b))&&between.get(pk(a,b))!==1||hashed.has(pk(a,b)))return;
    const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,so=[types[a],types[b]].sort().join('')==='OS',ms=(t.blobs||[]).filter(m=>m.len>(so?.07:.15)*len&&m.len<.6*len&&m.thick<(so?.65:.5)*m.len&&Math.abs(m.ux*ux+m.uy*uy)>(so?.85:.95)).map(m=>({m,al:(m.x-A.x)*ux+(m.y-A.y)*uy,off:(m.x-A.x)*uy-(m.y-A.y)*ux})).filter(m=>m.al>.25*len&&m.al<.75*len&&Math.abs(m.off)<.3*L);
    if(ms.length===2&&Math.abs(ms[0].al-ms[1].al)<.15*len&&Math.abs(ms[0].off-ms[1].off)>.08*L&&Math.abs(ms[0].m.len-ms[1].m.len)<.4*ms[0].m.len&&(!so||ms[0].off*ms[1].off<0))order[k]=2});
  // the number of separate lines across a bond that no other bond accounts for: two make a double, three a triple bond
  const segDist=(px,py,A,B)=>{const dx=B.x-A.x,dy=B.y-A.y,tt=Math.max(0,Math.min(1,((px-A.x)*dx+(py-A.y)*dy)/(dx*dx+dy*dy+1e-9)));return Math.hypot(px-A.x-tt*dx,py-A.y-tt*dy)};
  const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H&&t.mask[y*t.W+x]===1};
  const wave=new Set(bonds.filter(([a,b])=>(G.waves||[]).some(([v,w])=>v===part[a]&&w===part[b]||v===part[b]&&w===part[a])).map(([a,b])=>pk(a,b)));
  // A bond is a straight line: a curved stroke (a bracket, a wavy bond, an arc) leaves its chord without ink.
  {const near=(x,y,r)=>{for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++)if(ink(x+dx,y+dy))return true;return false},r=Math.max(2,Math.round(.06*L));
    for(const [a,b] of bonds){if(hashed.has(pk(a,b))||fixed.has(pk(a,b))||wave.has(pk(a,b))||G.open.some(o=>pk(a,b)===Math.min(o[2],o[3])+','+Math.max(o[2],o[3])))continue;const A=N[part[a]],B=N[part[b]];if(A.kind!=='pt'||B.kind!=='pt')continue;
      let on=0,all=0;for(let u=.2;u<=.801;u+=.05){all++;if(near(A.x+(B.x-A.x)*u,A.y+(B.y-A.y)*u,r))on++}
      // (a straight line that has faded over part of its length: still darker there than the paper on both sides)
      if(on<.8*all&&on>=.4*all&&t.dark){const l=Math.hypot(B.x-A.x,B.y-A.y)||1,nx=-(B.y-A.y)/l,ny=(B.x-A.x)/l,D=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?t.dark[y*t.W+x]:0};let k=0;
        for(let u=.2;u<=.801;u+=.05){const x=A.x+(B.x-A.x)*u,y=A.y+(B.y-A.y)*u,o=.13*L;let best=0;for(let e=-r;e<=r;e++)best=Math.max(best,D(x+nx*e,y+ny*e));if(best-Math.max(D(x+nx*o,y+ny*o),D(x-nx*o,y-ny*o))>=14)k++}
        if(k>=.9*all)on=all}
      // (a straight line with one piece missing: white all around where it leaves off, not ink beside the chord)
      if(on<.8*all&&on>=.4*all){const l=tdist(A,B)||1,nx=-(B.y-A.y)/l,ny=(B.x-A.x)/l,miss=[];let j=0;for(let u=.2;u<=.801;u+=.05,j++){const x=A.x+(B.x-A.x)*u,y=A.y+(B.y-A.y)*u;if(near(x,y,r))continue;let white=true;for(let o=-.35*L;o<=.35*L&&white;o++)if(ink(x+nx*o,y+ny*o))white=false;if(white)miss.push(j)}
        if(miss.length===all-on&&miss[miss.length-1]-miss[0]===miss.length-1)on=all}
      // (a straight line beside its chord, as when an atom's place is drawn off by a wedge beside it, is no curve:
      // the ink found across the chord lies on a straight line)
      if(on<.8*all){const len=Math.hypot(B.x-A.x,B.y-A.y)||1,px=-(B.y-A.y)/len,py=(B.x-A.x)/len,R=Math.round(.15*L),us=[],os=[];
        for(let u=.2;u<=.801;u+=.05){let best=null;for(let o=0;o<=R&&best===null;o++)for(const sg of o?[1,-1]:[1])if(best===null&&ink(A.x+(B.x-A.x)*u+px*o*sg,A.y+(B.y-A.y)*u+py*o*sg))best=o*sg;
          if(best!==null){us.push(u);os.push(best)}}
        let straight=false;if(us.length>=.9*all){const m=us.length,mu=us.reduce((a,b)=>a+b)/m,mo=os.reduce((a,b)=>a+b)/m;let sxy=0,sxx=0;us.forEach((u,j)=>{sxy+=(u-mu)*(os[j]-mo);sxx+=(u-mu)**2});
          const k=sxy/sxx;straight=us.every((u,j)=>Math.abs(os[j]-(mo+k*(u-mu)))<=r)}
        if(!straight&&buildStop('curved line','',{x:(A.x+B.x)/2,y:(A.y+B.y)/2}))return null}}
    // a bracket or a curved line crossing a chain: two free line ends leave one atom in opposite directions, bent at that atom
    for(let i=0;i<part.length;i++){const ends=bonds.flatMap(([p,q])=>p===i?[q]:q===i?[p]:[]).filter(j=>N[part[j]].kind==='pt'&&bonds.filter(([p,q])=>p===j||q===j).length===1);
      for(let x=0;x<ends.length;x++)for(let y=x+1;y<ends.length;y++){const P=N[part[ends[x]]],Q=N[part[ends[y]]],C=N[part[i]];
        if(tangle(P,C,Q)<140)continue;const dx=Q.x-P.x,dy=Q.y-P.y,off=Math.abs((C.x-P.x)*dy-(C.y-P.y)*dx)/(Math.hypot(dx,dy)||1);
        // (two straight arms are bonds: a bracket stands upright and bows, or is square; see bracketShape)
        const [T,D]=P.y<=Q.y?[P,Q]:[Q,P],ex=T.x+(D.x-T.x)*(C.y-T.y)/((D.y-T.y)||1),arms=typeof bracketShape==='function'&&(Math.abs(dy)<2.5*Math.abs(dx)||!bracketShape(t,{P:T,C,Q:D,d:Math.hypot(dx,dy),close:C.x>ex}));
        if(off>.08*L&&!arms){if(buildStop('bracket'))return null}}}}
  // (the atoms of a group label are placed beside it without a drawing: their bonds account for no ink)
  const twoSeen=bonds.map(()=>0),inkWidth=bonds.map(()=>0),real=bonds.map(([p,q])=>N[part[p]].kind!=='frag'&&N[part[q]].kind!=='frag'&&!ties.has(pk(p,q)));
  // (a bent mark as tall as a digit, the 7 beside a corner, is no line along the bond)
  const bent=(t.blobs||[]).filter(m=>m.box&&m.box.h>.5*cap&&m.box.h<1.05*cap&&m.box.w>.4*m.box.h&&m.thick>.35*m.len&&m.area<.62*m.len*m.thick).map(m=>m.box),inBent=(x,y)=>bent.some(b=>x>=b.x-1&&x<=b.x+b.w+1&&y>=b.y-1&&y<=b.y+b.h+1);
  const lines=bonds.map(([a,b],k)=>{
    if(hashed.has(pk(a,b))||fixed.has(pk(a,b)))return 1;
    const A=N[part[a]],B=N[part[b]],len=Math.hypot(B.x-A.x,B.y-A.y);if(len<.4*L)return 1;
    const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,R=.3*L,counts=[],gaps=[];
    for(let i=0;i<13;i++){const u=.25+.5*i/12,cx=A.x+ux*len*u,cy=A.y+uy*len*u;let runs=0,start=null,first=0,last=0;
      for(let d=-R;d<=R+1;d++){const on=d<=R&&ink(cx-uy*d,cy+ux*d);
        if(on&&start===null)start=d;
        if(!on&&start!==null){const mid=(start+d-1)/2,px=cx-uy*mid,py=cy+ux*mid,start0=start;start=null;
          if(!inBent(px,py)&&!bonds.some(([p,q],j)=>j!==k&&real[j]&&segDist(px,py,N[part[p]],N[part[q]])<Math.max(3,.08*L))){if(!runs)first=d-1;last=start0;runs++}}}
      if(runs)counts.push(runs);if(runs>=2)twoSeen[k]++;if(runs===2)gaps.push([u*len,last-first]);
      // the width of the ink on the bond itself, at the middle of the bond
      if(i===6){let w=0;for(let d=0;d<=R&&ink(cx-uy*d,cy+ux*d);d++)w++;for(let d=-1;d>=-R&&ink(cx-uy*d,cy+ux*d);d--)w++;inkWidth[k]=w}}
    // the two lines of a double bond stay the same distance apart (measured between their facing edges): a wedge or a line
    // leaving the same atom at an angle moves away evenly
    if(gaps.length>=3){const n=gaps.length,mx=gaps.reduce((x,g)=>x+g[0],0)/n,my=gaps.reduce((x,g)=>x+g[1],0)/n,sxx=gaps.reduce((x,g)=>x+(g[0]-mx)**2,0),sxy=gaps.reduce((x,g)=>x+(g[0]-mx)*(g[1]-my),0);
      if(sxx>0&&Math.abs(sxy/sxx)>.2&&gaps.every(g=>Math.abs(g[1]-my-sxy/sxx*(g[0]-mx))<.04*L)){twoSeen[k]=0;return 1}}
    if(counts.length<6)return 1;
    counts.sort((x,y)=>x-y);return counts[Math.floor(counts.length*.35)]});
  // two lines so close that their blurred edges run together (a double bond of a ring seen from the side): across most of the
  // bond the ink is darkest at two places, with a clearly paler valley between them
  if(t.dark){const D=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?t.dark[y*t.W+x]:0};
    bonds.forEach(([a,b],k)=>{if(order[k]!==1||lines[k]!==1||hashed.has(pk(a,b))||fixed.has(pk(a,b))||!real[k]||N[part[a]].kind!=='pt'||N[part[b]].kind!=='pt')return;
      const A=N[part[a]],B=N[part[b]],len=Math.hypot(B.x-A.x,B.y-A.y);if(len<.4*L)return;
      // (between two ring atoms or chain atoms that have no double bond yet; the round of an O beside a C=O looks like two lines too)
      if([a,b].some(v=>bonds.filter(p=>p.includes(v)).length<2||bonds.some((p,j)=>p.includes(v)&&(order[j]>1||lines[j]>1))))return;
      const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,R=Math.round(.25*L);let two=0;const seps=[];
      for(let i=0;i<13;i++){const u=.25+.5*i/12,cx=A.x+ux*len*u,cy=A.y+uy*len*u,v=[];for(let d=-R;d<=R;d++)v.push((D(cx-uy*d-ux,cy+ux*d-uy)+D(cx-uy*d,cy+ux*d)+D(cx-uy*d+ux,cy+ux*d+uy))/3);
        // (not the ink of another bond)
        const top=Math.max(...v),other=v.map((_,j)=>{const x=cx-uy*(j-R),y=cy+ux*(j-R);return t.labels.some(l=>l.boxes.some(b=>x>b.x-1&&x<b.x+b.w+1&&y>b.y-1&&y<b.y+b.h+1))||bonds.some(([p,q],j2)=>j2!==k&&real[j2]&&segDist(x,y,N[part[p]],N[part[q]])<Math.max(3,.08*L))});let best=null;
        for(let p=0;p<v.length;p++){if(v[p]<.6*top||other[p])continue;for(let q=p+Math.max(4,Math.round(.08*L));q<v.length;q++){if(v[q]<.6*top||other[q])continue;const lo=Math.min(...v.slice(p,q+1)),m=Math.min(v[p],v[q]);if(lo<.8*m&&lo>.15*m&&(!best||m-lo>best.g))best={g:m-lo,s:q-p}}}
        if(best){two++;seps.push(best.s)}}
      seps.sort((x,y)=>x-y);if(two>=8&&seps[seps.length-2]<2.2*seps[1])order[k]=2})}
  // C=C=C is drawn straight: at a clear bend one of the two is a line of something else (a coloured mark, the round of a letter)
  const bentAllene=()=>types.some((x,c)=>{if(x!=='C'||N[part[c]].kind!=='pt')return false;const o=bonds.flatMap(([p,q],k)=>order[k]===2&&(p===c||q===c)?[p===c?q:p]:[]);
    return o.length===2&&o.every(v=>types[v]==='C'&&N[part[v]].kind==='pt')&&tangle(N[part[o[0]]],N[part[c]],N[part[o[1]]])<150});
  bonds.forEach(([a,b],k)=>{if(lines[k]>=3)order[k]=crossed(k)?2:3;else if(lines[k]===2&&order[k]===1)order[k]=2});
  // (the inner line of a bond crossed on its way into the ring is broken there)
  const broken=(a,b,k)=>{const A=N[part[a]],B=N[part[b]],len=tdist(A,B),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,R=Math.round(.3*L);let best=0;
    for(const g of [1,-1]){const seen=[0,0];for(let u=.14;u<.861;u+=.02){let on=false,gap=false,far=false;
        for(let d=-Math.round(.06*L);d<=R;d++){const x=A.x+ux*len*u-uy*d*g,y=A.y+uy*len*u+ux*d*g,q=ink(x,y);if(!far){if(q)on=true;else if(on||d>.06*L)far=true}
          else if(q&&d>.08*L&&!bonds.some(([p,r],j)=>j!==k&&real[j]&&segDist(x,y,N[part[p]],N[part[r]])<Math.max(3,.08*L))){gap=true;break}}
        if(gap)seen[u<.5?0:1]++}
      if(Math.min(...seen)>=4)best=Math.max(best,seen[0]+seen[1])}
    return best>=10};
  bonds.forEach(([a,b],k)=>{if(order[k]===1&&crossed(k)&&broken(a,b,k)&&![a,b].some(v=>bonds.some((p,j)=>order[j]>1&&p.includes(v))))order[k]=2});
  // a chelate ring around a metal with a dashed line along the inside of its chain (a diketiminate, N-C-C-C-N): written with
  // alternating double bonds, one resonance form, and drawn with the dashes
  const chelate=()=>{const nb=types.map(()=>[]);bonds.forEach(([p,q],k)=>{nb[p].push([q,k]);nb[q].push([p,k])});const isM=i=>TRACE_METAL.test(types[i]);
    if(types.some((x,i)=>isM(i)))types.forEach((x,i)=>{if(x!=='N'&&x!=='O'||!nb[i].some(([w])=>isM(w)))return;
      const go=(q,ks)=>{const v=q[q.length-1];for(const [w,k] of nb[v]){if(q.includes(w)||order[k]>2)continue;const d=innerDashes(t,N[part[v]],N[part[w]],L);if(!d.n&&(order[k]!==2&&ks.some(([,n])=>!n)||!nb[w].length))continue;const p=[...q,w],kk=[...ks,[k,d.n]];
          if(p.length>=3&&w>i&&(types[w]==='N'||types[w]==='O')&&nb[w].some(([m])=>isM(m)&&nb[i].some(([n])=>n===m))){
            // (one of the bonds may be read as a plain double bond already, or its dashes be lost: the others go with it)
            const own=new Set(kk.map(([j])=>j)),two=kk.map(([j,m],n)=>order[j]===2&&!m?n%2:-1).filter(n=>n>=0),odd=two[0]||0;
            if(kk.length%2===0&&kk.length>=4&&kk.reduce((s,[,n])=>s+n,0)>=1.5*kk.length&&two.every(n=>n===odd)&&kk.some(([j],n)=>order[j]!==(n%2===odd?2:1))&&p.every(u=>nb[u].every(([,j])=>own.has(j)||order[j]===1)))kk.forEach(([j],n)=>{order[j]=n%2===odd?2:1})}
          else if(types[w]==='C'&&p.length<6)go(p,kk)}};
      go([i],[])})};
  chelate();
  if(ringArc(t)&&buildStop('arc'))return null;
  if(bentAllene()&&buildStop('bent allene'))return null;
  // a terminal O or S label written without H on a single bond is a double bond (C=O with both lines ending at the letter)
  // Only when the drawing shows two lines somewhere along it, or lines merged into one stroke twice as wide as the others:
  // O-CH2 cut from a larger drawing keeps its single bond.
  // (or a carbon with an N on it and one more bond, all single: the C=O of an amide whose second line has faded)
  const acyl=(c,o)=>{if(N[part[c]].kind!=='pt')return false;const nb=bonds.flatMap(([p,q],k)=>p===c?[[q,k]]:q===c?[[p,k]]:[]);
    return nb.length===3&&nb.every(([,k])=>order[k]===1&&!hashed.has(pk(...bonds[k])))&&nb.some(([v])=>types[v]==='N')&&nb.some(([v])=>v!==o&&types[v]==='C')};
  const widths=inkWidth.filter(x=>x>0).sort((x,y)=>x-y),w1=widths.length?widths[widths.length>>1]:0;
  bonds.forEach(([a,b],k)=>{for(const [x,y] of [[a,b],[b,a]])if('OS'.includes(types[x])&&hcount[x]===0&&bonds.filter(([p,q])=>p===x||q===x).length===1&&order[k]===1&&types[y]==='C'&&(twoSeen[k]>=2||(w1&&inkWidth[k]>=1.8*w1)||acyl(y,x)))order[k]=2});
  // the third double bond of a benzene ring seen from the side: its two lines run into one broad one. Only between the last two
  // atoms of a ring with its two other double bonds in place, in a drawing with whole benzene rings beside it
  {const nb=types.map(()=>[]);bonds.forEach(([p,q],k)=>{nb[p].push([q,k]);nb[q].push([p,k])});const plain=i=>types[i]==='C'&&N[part[i]].kind==='pt',rings=[];
    const go=q=>{const v=q[q.length-1];for(const [w] of nb[v])if(q.length===6){if(w===q[0]&&q[1]<v)rings.push(q)}else if(w>q[0]&&plain(w)&&!q.includes(w))go([...q,w])};
    if(w1)types.forEach((_,i)=>{if(plain(i)&&nb[i].length>1)go([i])});
    const ks=q=>q.map((v,i)=>nb[v].find(([w])=>w===q[(i+1)%6])[1]),two=k=>order[k]===2,whole=rings.filter(q=>{const o=ks(q).map(two);return o.every((x,i)=>x===(i%2?o[1]:o[0]))&&o[0]!==o[1]}).length;
    if(whole>=2)for(const q of rings){const k6=ks(q),i=k6.findIndex((k,i)=>!two(k)&&!two(k6[(i+1)%6])&&two(k6[(i+2)%6])&&!two(k6[(i+3)%6])&&two(k6[(i+4)%6])&&!two(k6[(i+5)%6]));if(i<0)continue;
      const k=k6[i],[a,b]=bonds[k];if(hashed.has(pk(a,b))||inkWidth[k]<1.7*w1||[a,b].some(v=>nb[v].length!==3||nb[v].some(([,j])=>two(j))))continue;
      // (broad on the side of the ring)
      const A=N[part[a]],B=N[part[b]],len=tdist(A,B),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,cx=q.reduce((s,v)=>s+N[part[v]].x,0)/6,cy=q.reduce((s,v)=>s+N[part[v]].y,0)/6,g=(cx-A.x)*-uy+(cy-A.y)*ux>0?1:-1,side=(d0,u)=>{let w=0;while(w<.3*L&&ink(A.x+ux*len*u-uy*w*d0,A.y+uy*len*u+ux*w*d0))w++;return w};
      let ins=0,out=0;for(const u of [.35,.45,.55,.65]){ins+=side(g,u);out+=side(-g,u)}if(ins>1.5*out)order[k]=2}}
  // a delocalised N–C–N (an amidinium drawn with a dashed line around the inner side of the C): when the C has no double
  // bond yet, one of the two dashed bonds is written as C=N (one resonance form; the N then carries the charge below)
  const softBonds=new Set();
  {const pos=i=>N[part[i]],marks=(a,b)=>{const A=pos(a),B=pos(b),len=Math.hypot(B.x-A.x,B.y-A.y);if(!len)return 0;const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;
      return (t.blobs||[]).filter(m=>{if(m.len>.35*L)return false;const mx=m.x-A.x,my=m.y-A.y,al=mx*ux+my*uy,off=Math.abs(mx*uy-my*ux);
        return al>.1*len&&al<.9*len&&off>.08*L&&off<.35*L&&Math.abs(m.ux*ux+m.uy*uy)>.85}).length};
    for(let c=0;c<types.length;c++){if(types[c]!=='C'||N[part[c]].kind!=='pt')continue;const ks=bonds.map((bd,k)=>bd.includes(c)?k:-1).filter(k=>k>=0);
      // (both dashed lines, close to the full ones, read as second lines: a carbon has room for one)
      {const two=ks.filter(k=>order[k]===2&&types[bonds[k][0]===c?bonds[k][1]:bonds[k][0]]==='N');if(ks.length===3&&two.length===2&&two.some(k=>{const o=bonds[k][0]===c?bonds[k][1]:bonds[k][0];return marks(c,o)>0||innerDashes(t,pos(c),pos(o),L).n>0})){
        // (the N without another double bond takes this one)
        const full=k=>{const o=bonds[k][0]===c?bonds[k][1]:bonds[k][0];return bonds.some((q,j)=>j!==k&&q.includes(o)&&order[j]>1)};order[two.find(full)??two[1]]=1;two.forEach(k=>softBonds.add(k));continue}}
      if(ks.some(k=>order[k]>1))continue;const dn=ks.filter(k=>{const o=bonds[k][0]===c?bonds[k][1]:bonds[k][0];return types[o]==='N'&&marks(c,o)>0});
      if(ks.length===3&&dn.length>=2)order[dn[0]]=2}}
  chelate();
  // a coordination centre (Si, Ge, Sn or a metal) bonded to an N that has its three bonds without it (the imine N of a
  // porphyrin complex): the N gives its lone pair, a dative bond N→centre, left out of the bond counts below
  // (Si, Ge and Sn with five or six bonds keep them all, the centre charged −1 or −2 and each N of four bonds +1, as RDKit
  // checks their valence)
  const metalAt=i=>TRACE_METAL.test(types[i]),dative=new Set();
  {const own=types.map(()=>0);bonds.forEach(([a,b],k)=>{if(!metalAt(a)&&!metalAt(b)){own[a]+=order[k];own[b]+=order[k]}});
    bonds.forEach(([a,b],k)=>{const [m,x]=metalAt(a)?[a,b]:[b,a];if(!metalAt(m)||types[x]!=='N'&&types[x]!=='P'||order[k]!==1||hcount[x])return;
      if(own[x]>=3)dative.add(k)})
    bonds.forEach(([a,b],k)=>{if(ties.has(pk(a,b)))dative.add(k)})
    // (an O, a halide or an H drawn between two or more metals: as many bonds as it has are kept, a wedge or hash first, then those to
    // the metal with the fewest; the others are its lone pairs, dative like the N above)
    {const has=types.map(()=>0);bonds.forEach(([a,b],k)=>{if(!dative.has(k)){has[a]+=order[k];has[b]+=order[k]}});const most={O:2,S:2,Se:2,Te:2,H:1,F:1,Cl:1,Br:1,I:1};
      types.forEach((x,i)=>{if(!most[x]||hcount[i])return;const ks=bonds.map((q,k)=>k).filter(k=>bonds[k].includes(i)&&!dative.has(k)&&order[k]===1&&metalAt(bonds[k][0]===i?bonds[k][1]:bonds[k][0]));if(ks.length<2||has[i]<=most[x])return;
        const to=k=>bonds[k][0]===i?bonds[k][1]:bonds[k][0];ks.sort((p,q)=>hashed.has(pk(...bonds[q]))-hashed.has(pk(...bonds[p]))||has[to(p)]-has[to(q)]);
        while(has[i]>most[x]&&ks.length){const k=ks.pop();dative.add(k);has[i]--;has[to(k)]--}})}}
  // one sign in a circle outside the brackets of a structure with no other charge: the charge of the atom whose electrons are drawn
  if(electrons.size===1&&!charge.size){const [i]=[...electrons.keys()],q=drawnSigns(t);if(q&&q.plus+q.minus===1)charge.set(part[i],q.plus?1:-1)}
  // the charge of the only metal bonded to the middle of a ring, written once (Ca²⁺, or outside the brackets): the sign with the
  // number before it. An N⁺ or B⁻ of four bonds carries the charge itself
  const signInk=[];
  {const hubs=new Set((G.ovals||[]).filter(o=>o.hub!==null).map(o=>id.get(N[o.hub].dash)).filter(i=>i!==undefined));
    if(hubs.size===1&&!charge.size&&!types.some((x,i)=>x==='N'&&bonds.reduce((s,p,k)=>s+(p.includes(i)&&!dative.has(k)?order[k]:0),0)>3)){const q=drawnSigns(t),[m]=hubs,M=N[part[m]],ion=t.labels.filter(l=>ANION(l.text)||/^(Cl|Br|I)$/.test(l.text)),s=(q?.found||[]).filter(f=>!ion.some(l=>l.boxes.some(b=>Math.hypot(Math.max(b.x-f.x,0,f.x-b.x-b.w),Math.max(b.y-f.y,0,f.y-b.y-b.h))<1.2*cap))).sort((a,b)=>tdist(a,M)-tdist(b,M))[0];
      if(s){const c=components(t.mask0||t.mask,t.W,t.H).stats.find(b=>b&&b.x+b.w<s.x&&s.x-b.x-b.w<cap&&b.h>.4*cap&&b.h<1.1*cap&&b.w<b.h&&b.w>.3*b.h&&Math.abs(b.y+b.h/2-s.y)<.6*cap);let v=1;
        if(c){const k=new Uint8Array(c.w*c.h);for(let y=0;y<c.h;y++)for(let x=0;x<c.w;x++)k[y*c.w+x]=t.weak[(c.y+y)*t.W+c.x+x];v=+readDigit(k,c.w,c.h)[0]||1}
        if(v<5){charge.set(part[m],s.s*v);if(c&&v>1)signInk.push(c);signInk.push({x:s.x-.3*cap,y:s.y-.3*cap,w:.6*cap,h:.6*cap})}}}}
  const signRings=new Set();
  // a bare + beside a carbon with three bonds: a carbocation, the sign where it is drawn and no letter at the atom
  if(!charge.size&&!electrons.size&&!types.some(x=>TRACE_METAL.test(x))){const q=drawnSigns(t),P=(q?.found||[]).filter(f=>f.s>0);if(P.length===1&&!(q.minus)){const f=P[0],by=part.map((v,i)=>({i,d:tdist(N[v],f)})).sort((a,b)=>a.d-b.d),[m,o]=by;
      if(m&&N[part[m.i]].kind==='pt'&&types[m.i]==='C'&&m.d<.6*L&&(!o||o.d>1.5*m.d)&&bonds.reduce((n,p,k)=>n+(p.includes(m.i)?order[k]:0),0)===3&&!t.labels.some(l=>!signRing(l,f)&&l.boxes.some(b=>Math.hypot(Math.max(b.x-f.x,0,f.x-b.x-b.w),Math.max(b.y-f.y,0,f.y-b.y-b.h))<.5*cap))){charge.set(part[m.i],1);for(const l of t.labels)if(signRing(l,f)){signRings.add(l);signInk.push({x:l.boxes[0].x-2,y:l.boxes[0].y-2,w:l.boxes[0].w+4,h:l.boxes[0].h+4})}N[part[m.i]].signAt=[(f.x-N[part[m.i]].x)/L,(f.y-N[part[m.i]].y)/L];signInk.push({x:f.x-.35*cap,y:f.y-.35*cap,w:.7*cap,h:.7*cap})}}}
  // the hydrogens written in a label must fit its bonds
  const sum=types.map(()=>0);bonds.forEach(([a,b],k)=>{if(dative.has(k))return;sum[a]+=order[k];sum[b]+=order[k]});
  for(const [q,...ls] of circledAll){const fits=l=>{const i=part.findIndex(v=>N[v].lab===l);return i>=0&&hcount[i]!==null&&VALENCE_OF[types[i]]!==undefined&&sum[i]+hcount[i]===VALENCE_OF[types[i]]+q};circled.set(ls.find(l=>!circled.has(l)&&fits(l))||ls[0],q)}
  // an O or N written without a hydrogen and with a bond too few: a piece cut from a larger structure. It is taken as drawn (its label
  // stays O or N) when nothing else stands near the letter, no mark, no line end and not the edge of the picture
  const bare=i=>{const l=N[part[i]].lab;if(!l||!(l.boxes.length===1&&/^[ON]$/.test(l.text)||l.boxes.length===2&&/^(NH|HN)$/.test(l.text))||l.sign||l.dots||l.plus||charge.has(part[i]))return false;const [p0,p1=p0]=l.boxes,x0=Math.min(p0.x,p1.x),y0=Math.min(p0.y,p1.y),b={x:x0,y:y0,w:Math.max(p0.x+p0.w,p1.x+p1.w)-x0,h:Math.max(p0.y+p0.h,p1.y+p1.h)-y0},gap=(x,y)=>Math.hypot(Math.max(b.x-x,0,x-b.x-b.w),Math.max(b.y-y,0,y-b.y-b.h));
    if(b.h<.8*cap||b.x<.15*cap||b.y<.15*cap||b.x+b.w>t.W-.15*cap||b.y+b.h>t.H-.15*cap||circled.has(l))return false;
    const own=new Set(bonds.filter(p=>p.includes(i)).flat().map(k=>part[k]));
    return !t.labels.some(o=>o!==l&&(o.text==='H'||!(nodeOf.has(o)&&id.has(nodeOf.get(o))))&&o.boxes.some(q=>Math.hypot(Math.max(b.x-q.x-q.w,0,q.x-b.x-b.w),Math.max(b.y-q.y-q.h,0,q.y-b.y-b.h))<.45*cap))&&!(t.blobs||[]).some(m=>gap(m.x,m.y)<.7*cap&&!bonds.some(([p,q])=>(p===i||q===i)&&(()=>{const A=N[part[p]],B=N[part[q]],d=tdist(A,B)||1;return Math.abs((m.x-A.x)*(B.y-A.y)-(m.y-A.y)*(B.x-A.x))/d<.3*L})()))
      &&!N.some((n,k)=>G.alive[k]&&n.kind==='pt'&&!own.has(k)&&G.adj[k].size===1&&gap(n.x,n.y)<.8*cap)};
  // (the second line of an S=O or P=O may be all but washed out: a ridge in the faint ink beside the line and along all of it)
  const faintSecond=k=>{const [a,b]=bonds[k],A=N[part[a]],B=N[part[b]],len=tdist(A,B),ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,D=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<t.W&&y<t.H?t.dark[y*t.W+x]:0};
    const box=n=>(n.lab?.boxes||[]).map(q=>[q.x-1,q.y-1,q.x+q.w+1,q.y+q.h+1]),B0=[...box(A),...box(B)],R=Math.round(.32*L);let n=0,hit=[0,0];
    for(let s=0;s<len;s++){const X=A.x+ux*s,Y=A.y+uy*s;if(B0.some(q=>X>=q[0]&&X<=q[2]&&Y>=q[1]&&Y<=q[3]))continue;
      const v=[];for(let e=-R;e<=R;e++)v.push(D(X-uy*e,Y+ux*e));let m=0;for(let i=1;i<v.length;i++)if(v[i]>v[m])m=i;if(v[m]<60)continue;n++;
      for(const sg of [-1,1]){let low=v[m],best=0;for(let q=1;m+sg*q>=0&&m+sg*q<v.length;q++){const z=v[m+sg*q];if(q>=.06*L&&z>1.5*low+4&&z>best)best=z;low=Math.min(low,z)}if(best>=Math.max(12,.08*v[m]))hit[sg<0?0:1]++}}
    return n>=4&&Math.max(...hit)>=.7*n&&Math.min(...hit)<.3*n};
  bonds.forEach(([a,b],k)=>{if(order[k]!==1||dative.has(k)||!t.dark)return;for(const [i,o] of [[a,b],[b,a]])if('SP'.includes(types[i])&&types[o]==='O'&&hcount[o]===0&&sum[o]===1&&sum[i]===(types[i]==='P'?4:sum[i]%2?3:5)&&[i,o].every(x=>N[part[x]].kind==='label'&&!fragOf.has(part[x])&&!charge.has(part[x])&&!N[part[x]].lab?.sign)&&N[part[o]].lab?.text==='O'&&faintSecond(k)){order[k]=2;sum[o]++;sum[i]++;return}});
  // (a sulfone whose one S=O was read as one line: an O without H or sign on an S that is one short; a P with four bonds is not guessed)
  for(let i=0;i<types.length;i++){if(types[i]!=='S'||N[part[i]].kind!=='label'||fragOf.has(part[i])||charge.has(part[i])||hcount[i]!==0||sum[i]!==5)continue;
    const ks=bonds.map(([a,b],k)=>[a===i?b:b===i?a:-1,k]).filter(([o,k])=>o>=0&&!dative.has(k)&&types[o]==='O'&&order[k]===1&&sum[o]===1&&hcount[o]===0&&N[part[o]].kind==='label'&&!fragOf.has(part[o])&&N[part[o]].lab?.text==='O'&&!N[part[o]].lab.sign&&!charge.has(part[o])&&!circled.has(N[part[o]].lab));
    if(ks.length===1){const [o,k]=ks[0];order[k]=2;sum[o]++;sum[i]++}}
  // a sulfoxide or sulfinamide with its S-O drawn as one bond and no charges: S⁺ and O⁻ in the structure, the letters as drawn
  for(let i=0;i<types.length;i++){const S=N[part[i]];if(types[i]!=='S'||hcount[i]!==0||sum[i]!==3||S.kind!=='label'||fragOf.has(part[i])||charge.has(part[i])||S.lab?.text!=='S'||S.lab.sign||circled.has(S.lab))continue;
    const at=bonds.flatMap(([a,b],k)=>dative.has(k)?[]:a===i?[b]:b===i?[a]:[]),os=at.filter(o=>types[o]==='O'&&hcount[o]===0&&sum[o]===1&&N[part[o]].kind==='label'&&!fragOf.has(part[o])&&N[part[o]].lab?.text==='O'&&!N[part[o]].lab.sign&&!charge.has(part[o])&&!circled.has(N[part[o]].lab));
    if(at.length===3&&os.length===1){charge.set(part[i],1);charge.set(part[os[0]],-1);S.lab.bare=true;N[part[os[0]]].lab.bare=true}}
  for(let i=0;i<types.length;i++)if(hcount[i]===0&&N[part[i]].kind==='label'&&!fragOf.has(part[i])&&(types[i]==='O'&&sum[i]===1||types[i]==='N'&&sum[i]===2)&&bare(i)){hcount[i]=1;N[part[i]].lab.bare=true}
  // (an NH of one bond, the 2 of its NH2 cut off or left out: as drawn)
  // (OH2 on a bond, a leaving water drawn without its sign: kept as drawn, the charge stands in the structure only)
  for(let i=0;i<types.length;i++)if(hcount[i]===2&&types[i]==='O'&&sum[i]===1&&N[part[i]].kind==='label'&&N[part[i]].lab&&!fragOf.has(part[i])&&!charge.get(part[i])&&/^(OH2|H2O)$/.test(textOf.get(N[part[i]].lab)||'')){charge.set(part[i],1);N[part[i]].lab.bare=true}
  for(let i=0;i<types.length;i++)if(hcount[i]===1&&N[part[i]].kind==='label'&&!fragOf.has(part[i])&&types[i]==='N'&&sum[i]===1&&bare(i)){hcount[i]=2;N[part[i]].lab.bare=true}
  // (an S with four single bonds is the Si of a silyl group whose i was lost)
  const fourSingle=i=>bonds.filter(([a,b],k)=>(a===i||b===i)&&!dative.has(k)&&order[k]===1).length===4;
  for(let i=0;i<types.length;i++){const el=types[i],h=hcount[i],nd=N[part[i]];if(nd.kind!=='label'||fragOf.has(part[i])||el==='Ts'||el==='Mc')continue;
    // (a methyl has one bond)
    if(/^(Me|CH3|H3C)$/.test(nd.text||'')&&sum[i]>1&&buildStop('hydrogens',nd.text+' '+sum[i],nd))return null;
    // an N with four bonds and no H is an N⁺ (ammonium, pyridinium), a B with four a borate B⁻: in a complex the charge is
    // written outside its brackets, not at these atoms
    const q=nd.lab&&circled.get(nd.lab);if(q&&!charge.has(part[i])&&'NOS'.includes(el))charge.set(part[i],q);
    if(q<0&&h!==null&&sum[i]+h===VALENCE_OF[el]-1)continue;
    if(!charge.has(part[i])){if(el==='N'&&h===0&&sum[i]===4)charge.set(part[i],1);if(el==='B'&&!h&&sum[i]===4)charge.set(part[i],-1);if(/^(Si|Ge|Sn)$/.test(el)&&!h&&sum[i]>4&&sum[i]<=6)charge.set(part[i],4-sum[i])}
    const ok=(el==='O'||el==='S')&&(q===1||(el==='S'||h===2)&&charge.get(part[i])===1)?h!==null&&sum[i]+h===3:el==='O'?h!==null&&sum[i]+h===(charge.get(part[i])===-1?1:2):el==='N'?h!==null&&(sum[i]+h===3||charge.get(part[i])===1&&sum[i]+h===4):el==='B'?!h&&(sum[i]===3||sum[i]===4):el==='S'?h!==null&&(charge.get(part[i])===-1?sum[i]+h===1:h?sum[i]+h===2:[2,4,6].includes(sum[i])&&!(sum[i]===4&&fourSingle(i))):el==='P'?h===0&&(sum[i]===3||sum[i]===5):['F','Cl','Br','I'].includes(el)?sum[i]===1:el==='Se'||el==='Te'?[2,4,6].includes(sum[i]):el==='As'||el==='Sb'?[3,5].includes(sum[i]):el==='R'&&(nd.lab?textOf.get(nd.lab):nd.text)==='M'?sum[i]<=6:el==='R'&&/^[XYZ]$/.test(nd.lab?textOf.get(nd.lab):nd.text)?sum[i]<=4:el==='H'||el==='R'?sum[i]===1:el==='C'||el==='Md'||el==='No'?true:el==='Rf'?!h&&sum[i]<=4:/^(Si|Ge|Sn)$/.test(el)?!h&&sum[i]+(radical.has(i)?1:0)>=4&&sum[i]<=6:TRACE_METAL.test(el)?!h&&!(/^(Co|Os|V|W|K|U)$/.test(el)&&sum[i]+[...dative].filter(k=>bonds[k].includes(i)).length<3):false;
    // with its electrons drawn: bonds, dots and charge add up to the electrons of the atom (one more at Si, Ge or Sn, whose
    // bond from a carbene is drawn as a plain line)
    const e=electrons.get(i),own={O:6,S:6,N:5,P:5,C:4,Si:4,Ge:4,Sn:4}[el],spare=e&&own?sum[i]+(h||0)+e-own+(charge.get(part[i])||0):-1;
    if(!(e?own?spare===0||spare===1&&/^(Si|Ge|Sn)$/.test(el)&&!h:ok:ok)){if(buildStop('hydrogens',(nd.lab?textOf.get(nd.lab):nd.text)+' '+sum[i],nd))return null}}
  // a line drawn from one label to another ends at the letters it joins, not at the labels' first atoms: the line itself
  // (labSeg, with the short lines found above) is kept for the audit of unexplained ink
  {const P=t.graph.nodes,A=t.graph.adj;
    for(const [a,b] of bonds){const na=N[part[a]],nb=N[part[b]];if(na.kind!=='label'||nb.kind!=='label'||!na.lab||!nb.lab||hashed.has(pk(a,b))||fixed.has(pk(a,b)))continue;
      const by=(l,p)=>boxGap({boxes:boxesOf(l)},p)<.6*cap;
      P.forEach((p,v)=>{for(const w of A[v]){const q=P[w];if(by(na.lab,p)&&by(nb.lab,q)&&tdist(p,q)>.25*cap)labSeg.push([p,q])}})}}
  const g0=i=>bonds.flatMap(([p,q],k)=>dative.has(k)?[]:p===i?[q]:q===i?[p]:[])[0];
  // (the 1 of an R1 at no fixed place that runs into the ring: an R without its number is not taken for the whole label)
  for(const [v] of G.open){const i=id.get(v),w=i===undefined?undefined:g0(i),nd=w===undefined?null:N[part[w]];if(!nd?.lab||!/^[RX]$/.test(genOf.get(w)||''))continue;
    const b=nd.lab.boxes[0],[px,py]=[b.x+b.w,b.y];let odd=0,sx=0,x0=1e9,x1=-1,y0=1e9,y1=-1;
    for(let y=Math.round(py-.3*cap);y<py+b.h+.5*cap;y++)for(let x=Math.round(px+.05*cap);x<px+.6*cap;x++)if(x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x]&&!bonds.some(([p,q],k)=>real[k]&&segDist(x,y,N[part[p]],N[part[q]])<.11*L)){odd++;sx+=x;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
    if(odd<=.04*cap*cap)continue;
    // (upright, narrow, its ink along its right side, and lower than the letter: a 1)
    if(x1-x0<.65*(y1-y0)&&sx/odd>x0+.6*(x1-x0)&&y1-y0>.35*cap&&y1-y0<cap&&(y0+y1)/2>b.y+.6*b.h){genOf.set(w,genOf.get(w)+'1');continue}
    if(buildStop('index',genOf.get(w),nd))return null}
  // the charge written once beside the bracket of a complex, ]+ or ]2+: what the N+ and B- of the ligands leave of it belongs to the
  // metal, shared evenly among several, or to the one next to the bracket
  {const ms=types.map((x,i)=>i).filter(i=>metalAt(i)&&!/^(Lr|Db)$/.test(types[i]));if(ms.length&&typeof bracketCharge==='function'&&![...charge.keys()].some(v=>metalAt(id.get(v)))){const q=bracketCharge({atoms:[{z:26}]},t),rest=q-[...charge.values()].reduce((x,y)=>x+y,0);
    if(q&&rest*q>0){if(rest%ms.length===0)ms.forEach(i=>charge.set(part[i],rest/ms.length));else{const s=drawnSigns(t).found[0];charge.set(part[ms.sort((i,j)=>tdist(N[part[i]],s)-tdist(N[part[j]],s))[0]],rest)}}}}
  // the configuration: drawn wedges and hashed wedges on single bonds
  // (each R atom is numbered in the atom map column, as in the blocks of the recognized candidates)
  const pts=part.map(v=>[N[v].x*1.5/L,-N[v].y*1.5/L]),n=part.length,num=x=>x.toFixed(4).padStart(10),genNum=new Map([...genOf.keys()].map((i,k)=>[i,k+1]));
  // (the mass written before a letter: of the atom that the label stands for)
  const isoOf=new Map();part.forEach((v,i)=>{const m=N[v].lab?.iso;if(m&&N[v].kind==='label'&&types[i]===N[v].lab.text[m[0]]&&!isoOf.has(i))isoOf.set(i,m[1])});
  if([...usedLabels].filter(l=>l.iso).length!==isoOf.size&&buildStop('label','isotope'))return null;
  const noEZ=new Set(),write=(P,flags)=>['','  Snap2CDXML        2D','',String(n).padStart(3)+String(bonds.length).padStart(3)+'  0  0  0  0  0  0  0  0999 V2000',
    ...P.map(([x,y],i)=>num(x)+num(y)+num(0)+' '+types[i].padEnd(3)+' 0  0  0  0  0  0  0  0  0'+String(genNum.get(i)||0).padStart(3)+'  0  0').map((r,i)=>(electrons.has(i)||/^(Bi|Pb|Tl)$/.test(types[i]))&&types[i]!=='R'&&!hcount[i]?r.slice(0,48)+String(sum[i]).padStart(3)+r.slice(51):r),
    ...bonds.map(([a,b],k)=>{const fl=flags.get(k);const [p,q]=dative.has(k)?(metalAt(a)||/^(Md|No)$/.test(types[a])?[b,a]:[a,b]):fl&&fl.from===b?[b,a]:[a,b];return String(p+1).padStart(3)+String(q+1).padStart(3)+String(dative.has(k)?9:order[k]).padStart(3)+String(noEZ.has(k)?3:fl&&!dative.has(k)?fl.v:0).padStart(3)}),
    ...part.map((v,i)=>charge.has(v)?'M  CHG  1'+String(i+1).padStart(4)+String(charge.get(v)).padStart(4):null).filter(Boolean),
    ...[...isoOf].map(([i,n])=>'M  ISO  1'+String(i+1).padStart(4)+String(n).padStart(4)),
    ...[...radical].map(i=>'M  RAD  1'+String(i+1).padStart(4)+'   2'),
    'M  END'].join('\n');
  let mol;try{mol=rd.get_mol(write(pts,new Map()));if(!mol||!mol.is_valid()){if(buildStop('valence'))return null}}catch{if(buildStop('valence'))return null}finally{mol?.delete()}
  const g={l:write(pts,new Map()).split('\n'),types,bonds,order,points:pts.map(([x,y])=>[x,-y]),adj:types.map(()=>[])};
  bonds.forEach(([a,b])=>{g.adj[a].push(b);g.adj[b].push(a)});
  const f=new Map(part.map((v,i)=>[i,v]));
  let drawn=new Map();try{drawn=bondStyles(t,g,f,new Map(),N,L,true)}catch{}
  const depth=depthBonds(t,G,g,f);for(const [k,d] of depth)if(d)drawn.set(k,{...d});else if(drawn.get(k)?.kind!=='hash'||N[part[bonds[k][0]]].kind==='pt'&&N[part[bonds[k][1]]].kind==='pt')drawn.delete(k);
  bonds.forEach(([a,b],k)=>{if(ties.has(pk(a,b)))drawn.delete(k)});
  const flags=new Map();
  bonds.forEach(([a,b],k)=>{const from=hashed.get(pk(a,b));if(from!==undefined){drawn.set(k,{kind:'hash',narrow:id.get(from)})}});
  for(const [k,d] of [...drawn]){const [a,b]=bonds[k];if(N[part[a]].kind==='frag'||N[part[b]].kind==='frag'||between.has(pk(a,b)))drawn.delete(k)}
  bonds.forEach(([a,b],k)=>{const from=metalWedge.get(pk(a,b));if(from!==undefined)drawn.set(k,{kind:'wedge',narrow:id.get(from)})});
  // (a wavy bond found in the drawing is no wedge or hash, whatever its swings look like)
  bonds.forEach(([a,b],k)=>{if(wave.has(pk(a,b)))drawn.set(k,{kind:'wavy'})});
  // a bond that widens toward one end, but not clearly enough for a wedge
  if([...drawn].some(([k,d])=>d.kind==='unsure'&&order[k]===1)){if(buildStop('unclear wedge'))return null}
  for(const [k,d] of drawn){if(order[k]!==1||depth.has(k)||(d.kind!=='wedge'&&d.kind!=='hash'))continue;
    const [a,b]=bonds[k],wide=d.narrow===a?b:a;
    // perspective: a ring wedge widening into a bold bond is not a stereocentre
    if(d.kind==='wedge'&&[...drawn].some(([j,e])=>e.kind==='bold'&&bonds[j].includes(wide)))continue;
    flags.set(k,{from:d.narrow,v:d.kind==='wedge'?1:6})}
  // a bar in place of a wedge, where only one of its ends can be a stereocentre
  {const joined=(a,b)=>{const seen=new Set([a]),st=[a];for(const x of st)for(const y of g.adj[x]){if(x===a&&y===b||x===b&&y===a||seen.has(y))continue;if(y===b)return true;seen.add(y);st.push(y)}return false};
    const flat=i=>!bonds.some((q,k)=>q.includes(i)&&(order[k]!==1||dative.has(k))),same=i=>{const e=g.adj[i].filter(x=>types[x]==='C'&&g.adj[x].length===1&&!hcount[x]);return e.length>1};
    const centre=i=>types[i]==='C'&&g.adj[i].length>=3&&flat(i)&&!same(i)&&N[part[i]].kind!=='frag';
    for(const [k,d] of [...drawn]){if(d.kind!=='bold'||depth.has(k)||order[k]!==1)continue;const n=barCentre(t,g,i=>N[part[i]],drawn,k,joined,centre);if(n!==null&&![...flags].some(([j,q])=>bonds[j].includes(n)&&q.v===1&&q.from===n&&bonds[j].every(x=>bonds[k].includes(x))))flags.set(k,{from:n,v:1})}}
  // An atom drawn with its H and one wedge to another atom: with all four bonds written, the H lying in the plane between two
  // bonds turns the reading of that wedge around. The configuration is written on the bond to H instead (a hashed bond to the
  // other atom is a wedge to H), as the drawing without the H would be read; an H drawn on the same side as the other wedge is refused.
  for(const [k,fl] of [...flags]){const c=fl.from,o=bonds[k][0]===c?bonds[k][1]:bonds[k][0];if(types[o]==='H')continue;
    const nb=bonds.map(([a,b],j)=>a===c?[b,j]:b===c?[a,j]:null).filter(Boolean),hs=nb.filter(([v])=>types[v]==='H'),heavy=nb.filter(([v])=>types[v]!=='H');
    if(hs.length!==1||heavy.length!==3||heavy.some(([,j])=>j!==k&&flags.has(j)))continue;
    // three bonds within a half turn: the middle one is read the other way round, left as drawn
    const an=heavy.map(([v])=>Math.atan2(pts[v][1]-pts[c][1],pts[v][0]-pts[c][0])).sort((x,y)=>x-y);
    if(Math.max(an[1]-an[0],an[2]-an[1],an[0]+2*Math.PI-an[2])>Math.PI*.97)continue;
    const kh=hs[0][1],old=flags.get(kh),v=fl.v===6?1:6;
    // (both of them even bars, in a drawing whose front lines are all bold: they show the depth, the centre is left open)
    if(old&&old.from===c&&old.v===fl.v&&drawn.get(k)?.kind==='bold'&&drawn.get(kh)?.kind==='bold'){flags.delete(k);flags.delete(kh);continue}
    if(old&&(old.from!==c||old.v!==v)){if(buildStop('wedge conflict'))return null}
    flags.set(kh,{from:c,v});flags.delete(k)}
  // a wedge at the end of an allene shows its axial configuration, which the structure built here cannot carry: shown in the drawing only
  for(const [k,fl] of [...flags]){const c=fl.from,dbl=v=>bonds.flatMap(([p,q],j)=>order[j]===2&&(p===v||q===v)?[p===v?q:p]:[]);
    if(dbl(c).some(x=>dbl(x).length>1)&&bonds.every(([p,q],j)=>order[j]===2||p!==c&&q!==c||types[p===c?q:p]!=='C'||j===k||!flags.has(j)))flags.delete(k)}
  // a wedge to a long label points at one of its letters: the atom of the label must lie on the same side of the other bonds
  const tipAt=(v,w)=>N[part[v]].kind==='label'&&N[part[w]].kind==='pt'&&N[part[v]].tips?.get(part[w])||null;
  for(const [k,fl] of flags){const c=fl.from,o=bonds[k][0]===c?bonds[k][1]:bonds[k][0],T=tipAt(o,c);if(!T)continue;
    const C=N[part[c]],turn=(x,y)=>{let d=y-x;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d},a1=Math.atan2(N[part[o]].y-C.y,N[part[o]].x-C.x),sp=turn(a1,Math.atan2(T.y-C.y,T.x-C.x));
    if(bonds.some(([p,q],j)=>{if(j===k||(p!==c&&q!==c))return false;const v=N[part[p===c?q:p]],d=turn(a1,Math.atan2(v.y-C.y,v.x-C.x));return sp>0?d>0&&d<sp:d<0&&d>sp})){if(buildStop('label side','',C))return null}}
  // several wedges at one atom must each show the same configuration as all of them together (a ring bond drawn as a wedge beside
  // the wedge of a substituent: bridged rings)
  const unclear=[];
  {const by=new Map();for(const [k,fl] of flags){if(!by.has(fl.from))by.set(fl.from,[]);by.get(fl.from).push(k)}
    const smi=fl=>{let m;try{m=rd.get_mol(write(pts,fl));return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}};let all;
    for(const ks of by.values()){if(ks.length<2)continue;all??=smi(flags);
      if(ks.some(k=>{const one=new Map(flags);for(const j of ks)if(j!==k)one.delete(j);return smi(one)!==all})){
        // (a wedge and a hash drawn straight away from each other between two plain bonds: each shows the other configuration.
        // Drawn as they are, the centre left open)
        const c=flags.get(ks[0]).from,far=k=>{const p=pts[bonds[k][0]===c?bonds[k][1]:bonds[k][0]];return Math.atan2(p[1]-pts[c][1],p[0]-pts[c][0])};
        if(ks.length===2&&flags.get(ks[0]).v!==flags.get(ks[1]).v&&bonds.filter(e=>e.includes(c)).length===4&&Math.cos(far(ks[0])-far(ks[1]))<-.77&&ks.every(k=>drawn.get(k)?.kind==='wedge'||drawn.get(k)?.kind==='hash')){unclear.push(ks);continue}
        if(buildStop('wedge conflict'))return null}}
    for(const ks of unclear)for(const k of ks)flags.delete(k)}
  let block=write(pts,flags),openStereo=false;
  // (a C=C with both groups of one end drawn on the same side of its line shows neither E nor Z)
  bonds.forEach(([a,b],k)=>{if(order[k]!==2||types[a]!=='C'||types[b]!=='C'||N[part[a]].kind==='frag'||N[part[b]].kind==='frag')return;const [P,Q]=[pts[a],pts[b]],l=Math.hypot(Q[0]-P[0],Q[1]-P[1])||1;
    const at=(v,o)=>bonds.flatMap(([p,q])=>p===v&&q!==o?[q]:q===v&&p!==o?[p]:[]),side=(v,o)=>at(v,o).map(w=>{const X=pts[w],V=pts[v],d=Math.hypot(X[0]-V[0],X[1]-V[1])||1;return ((Q[0]-P[0])*(X[1]-V[1])-(Q[1]-P[1])*(X[0]-V[0]))/l/d}),s=[side(a,b),side(b,a)];
    if(s.every(q=>q.length)&&s.some(q=>q.length===2&&q[0]*q[1]>0&&Math.min(...q.map(Math.abs))>.12)){noEZ.add(k)}});
  if(noEZ.size)block=write(pts,flags);
  // (a cage drawn in perspective, whose centres no wedge outside its rings can show: drawn as it is, its configuration left open,
  // and said so. The thick bonds of its rings show depth)
  const leaveOpen=ringAtoms=>{for(const [k] of [...flags])if(bonds[k].every(a=>ringAtoms.has(a)))flags.delete(k);block=write(pts,flags);openStereo=true};
  for(const q of openHash){const p=q.map(v=>id.get(v));if(p.every(v=>v!==undefined))leaveOpen(new Set(p))}
  // chairs: configuration from the idealised chair, written as a wedge on a bond out of the ring
  let rings=[];{let m;try{m=rd.get_mol(block);rings=JSON.parse(m.get_json()).molecules[0].extensions?.find(e=>e.name==='rdkitRepresentation')?.atomRings||[]}catch{}finally{m?.delete()}}
  const multiple=new Set(bonds.filter((_,k)=>order[k]!==1).map(([a,b])=>[a,b].sort((x,y)=>x-y).join()));
  // a sugar ring drawn in perspective (two ring wedges widening into one front bond, substituents straight up or down): seen from
  // above, the ring is as drawn with its front below, a group drawn up is a wedge and one drawn down a hash; the ring wedges
  // themselves show depth only
  for(const q of rings){const m=q.length;if(m!==5&&m!==6||q.some((a,i)=>multiple.has([a,q[(i+1)%m]].sort((x,y)=>x-y).join())))continue;
    // (a ring of its own only: in a cage or a macrocycle the thick bonds show other things)
    if(rings.some(o=>o!==q&&o.some(x=>q.includes(x))))continue;
    const on=new Set(q),rw=[...drawn].filter(([k,d])=>d.kind==='wedge'&&on.has(bonds[k][0])&&on.has(bonds[k][1])).map(([k,d])=>[k,bonds[k][0]===d.narrow?bonds[k][1]:bonds[k][0],d.narrow]);
    if(rw.length!==2)continue;const [[,a,na],[,b,nb]]=rw;if(a===b||na===nb||!g.adj[a].includes(b))continue;
    if([...drawn].some(([k,d])=>(d.kind==='wedge'||d.kind==='hash')&&on.has(bonds[k][0])!==on.has(bonds[k][1])&&on.has(d.narrow)))continue;
    const cx=q.reduce((v,i)=>v+pts[i][0],0)/m,cy=q.reduce((v,i)=>v+pts[i][1],0)/m,front=(pts[a][1]+pts[b][1])/2-cy;
    if(Math.abs(pts[a][1]-pts[b][1])>.35*Math.abs(pts[a][0]-pts[b][0])||Math.abs(front)<.3)continue;
    const P=pts.map(p=>p.slice()),top=new Map(),sites=[];let ok=true;
    for(const i of q){const out=g.adj[i].filter(j=>!on.has(j)),heavy=out.filter(j=>types[j]!=='H');if(!out.length)continue;
      const j=heavy.length===1?heavy[0]:out.length===1?out[0]:null;if(j===null){if((i===a||i===b))ok=false;continue}
      const dx=pts[j][0]-pts[i][0],dy=pts[j][1]-pts[i][1];if(Math.abs(dx)>.6*Math.abs(dy)){if(i===a||i===b)ok=false;continue}
      const r=Math.hypot(pts[i][0]-cx,pts[i][1]-cy)||1,ux=(pts[i][0]-cx)/r,uy=(pts[i][1]-cy)/r;P[j]=[pts[i][0]+1.5*ux,pts[i][1]+1.5*uy];
      for(const h of out)if(h!==j)P[h]=[pts[i][0]+1.5*(ux*.8-uy*.6),pts[i][1]+1.5*(uy*.8+ux*.6)];
      const k=bonds.findIndex(([x,y])=>x===i&&y===j||x===j&&y===i);top.set(k,{from:i,v:dy>0===front<0?1:6});sites.push({atom:i,k})}
    if(!ok||!sites.length)continue;
    const smi=(X,fl)=>{let m;try{m=rd.get_mol(write(X,fl));return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}},target=smi(P,top);if(!target)continue;
    let found=null;for(let code=0;code<2**sites.length&&!found;code++){const only=new Map(sites.map((s,i)=>[s.k,{from:s.atom,v:code>>i&1?6:1}]));if(smi(pts,only)===target)found=only}
    if(!found)continue;
    for(const [k] of rw)flags.delete(k);for(const [k,v] of found)flags.set(k,v);block=write(pts,flags)}
  const y_up=pts.map(p=>p.slice()),kind=new Map();
  for(const q of rings)if(q.length===6&&q.every((a,i)=>!multiple.has([a,q[(i+1)%6]].sort((x,y)=>x-y).join()))&&fitChair(q.map(a=>y_up[a])))kind.set(q,'chair');
  if(kind.size){
    snapRings(g,y_up,kind);
    // (several sugars, each a chair of its own: one after another when they have too many centres together)
    const alone=[...kind].map(e=>[e]);for(let i=0;i<alone.length;i++)for(let j=alone.length-1;j>i;j--)if(alone[i].some(([p])=>alone[j].some(([q])=>q.some(a=>p.includes(a))))){alone[i].push(...alone.splice(j,1)[0]);j=alone.length}
    const chairs=(kind,last)=>{
    const c=chair3D(block.split('\n'),g,y_up,kind);
    let target=null;if(c){let m3;try{m3=rd.get_mol(c.block);target=m3&&m3.is_valid()?m3.get_smiles():null}catch{}finally{m3?.delete()}}
    // (from the flat coordinates of a chair, S or P of four bonds gets a shape of its own, [S@SP3]: no configuration)
    if(target&&/@(SP|TB|OH|AL|TH)\d/.test(target)){let m3;try{m3=rd.get_mol(target.replace(/\[([A-Z][a-z]?)@(?:SP|TB|OH|AL|TH)\d+\]/g,(x,e)=>/^(S|P)$/.test(e)?e:'['+e+']'));target=m3&&m3.is_valid()?m3.get_smiles():target}catch{}finally{m3?.delete()}}
    if(target){
      const smi=fl=>{let m;try{m=rd.get_mol(write(pts,fl));return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}};
      // chair atoms without a drawn wedge get none, a wedge or a hash on one bond out of the ring, whichever set
      // reproduces the chair (cis/trans rings need several together); drawn wedges on chair atoms take part as drawn
      const drawnHere=new Map([...flags].filter(([,x])=>c.ringAtoms.has(x.from)));
      const sites=[];
      for(const atom of c.ringAtoms){if([...flags.values()].some(x=>x.from===atom))continue;
        const k=bonds.findIndex(([a,b],j)=>(a===atom||b===atom)&&order[j]===1&&!flags.has(j)&&!(c.ringAtoms.has(a)&&c.ringAtoms.has(b)));
        if(k>=0)sites.push({atom,k})}
      let found=null;
      // (chairs that share atoms: every centre has the configuration it has in its own chair. Atoms the rings share have no bond
      // that leaves them: a bond of the ring stands for them)
      const byCentre=()=>{
        const want=chairStereo(rd,block.split('\n'),g,y_up,kind,turnMap),more=sites.slice(),taken=new Set(sites.map(s=>s.k)),only=new Map(drawnHere);
        if(want)for(const atom of c.ringAtoms){if(more.some(s=>s.atom===atom)||g.adj[atom].length<3||[...flags.values()].some(x=>x.from===atom))continue;
          const k=bonds.findIndex(([a,b],j)=>(a===atom||b===atom)&&order[j]===1&&!flags.has(j)&&!taken.has(j)&&types[a===atom?b:a]!=='H');if(k>=0){more.push({atom,k});taken.add(k)}}
        const tag=()=>turnMap(rd,write(pts,only)),bad=T=>[...want].filter(([a,x])=>T.get(a)!==x).map(([a])=>a);
        if(want?.size){let T=tag();for(let round=0;round<4;round++){const wrong=bad(T);if(!wrong.length)break;
          for(const a of wrong){const st=more.find(s=>s.atom===a);if(!st)continue;const was=only.get(st.k);let ok=false;
            for(const v of [1,6]){only.set(st.k,{from:a,v});const U=tag();if(U.get(a)===want.get(a)){T=U;ok=true;break}}
            if(!ok){if(was)only.set(st.k,was);else only.delete(st.k)}}
          T=tag()}
          if(!bad(T).length){found=new Map(flags);for(const [k,v] of only)found.set(k,v)}}};
      if([...kind.keys()].some((q,i,all)=>all.some((o,j)=>j>i&&o.some(a=>q.includes(a)))))byCentre();
      const cage=[...c.ringAtoms].some(a=>g.adj[a].length>2&&g.adj[a].every(j=>rings.some(q=>q.includes(a)&&q.includes(j)))&&rings.filter(q=>q.includes(a)).length>2);
      if(sites.length>7&&!cage&&!found){if(!last)return 1;if(buildStop('chair sites'))return 2}
      for(let code=0;sites.length<8&&code<3**sites.length&&!found;code++){const only=new Map(drawnHere);let x=code;
        for(const st of sites){const d=x%3;x=(x-d)/3;if(d)only.set(st.k,{from:st.atom,v:d===1?1:6})}
        if(smi(only)===target){found=new Map(flags);for(const [k,v] of only)found.set(k,v)}}
      // (one sugar of several: the centre of the next one, bound to it, looks set in the solid shape of this one; its own centres count)
      if(!found&&last)byCentre();
      if(!found&&rings.some((q,i)=>rings.some((o,j)=>j>i&&o.filter(a=>q.includes(a)).length>2&&o.some(a=>c.ringAtoms.has(a)))))leaveOpen(new Set(rings.flat()));else{
      // (a fused carbon skeleton seen from the side, its whole front in even bars: left open like a cage)
      const front=!found&&!cage&&last&&[...drawn].filter(([k,d])=>d.kind==='bold'&&bonds[k].every(i=>types[i]==='C')).length>4;
      if(front)for(const [k,v] of [...flags])if(c.ringAtoms.has(v.from))flags.delete(k);
      if(!found&&(cage||front))leaveOpen(new Set(rings.flat()));else if(!found){if(!last)return 1;if(buildStop('chair stereo'))return 2}}
      // (the position of a wavy bond stays open, as drawn, whichever way it was set to match the chair)
      if(found){for(const [k,v] of found)if(!bonds.some(([a,b],j)=>(wave.has(pk(a,b))||drawn.get(j)?.kind==='wavy')&&(a===v.from||b===v.from)))flags.set(k,v);block=write(pts,flags)}
    }
    return 0};
    const n=chairs(kind,alone.length<2);if(n===2)return null;
    if(n===1)for(const p of alone)if(chairs(new Map(p),true)===2)return null;
  }
  // Audit: every mark beside the structure must belong to a bond or a label that was used.
  const atoms=part.map(v=>N[v]),boxes=[];
  for(const lab of usedLabels)for(const b of boxesOf(lab))boxes.push(b);
  // A plain bond lies where its ink is: an atom where a wedge or several lines meet is traced a little off the lines, so the
  // stroke itself also counts as the bond, as a band no wider than the stroke along the line through its middle (an eighth
  // of a bond from the traced atoms at most). Only one clean straight stroke counts: seen at five or more of seven places
  // along the bond (a place where another line runs beside it is left out), as thin as a line and equally wide throughout,
  // with its middle on one straight line. A line to a label is also followed to its traced end at the label, where the atom
  // at its other end may lie a quarter of a bond off (an atom with a hashed bond to H is traced toward the dashes).
  const inkLine=(A,B,slack=.125)=>{const len=tdist(A,B);if(len<.5*L)return null;const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,R=Math.round(.2*L),c=[],ws=[];
    for(let u=.2;u<.81;u+=.1){const cx=A.x+ux*len*u,cy=A.y+uy*len*u;let runs=0,mid=0,wide=0;
      for(let d=-R-1,start=null;d<=R+1;d++){const on=ink(cx-uy*d,cy+ux*d);if(on&&start===null)start=d;
        if(!on&&start!==null){runs++;mid=(start+d-1)/2;wide=start===-R-1?R:d-start;start=null}else if(on&&d===R+1)runs=9}
      if(runs>1)continue;if(wide>2*thin)return null;if(runs){c.push([u,mid]);ws.push(wide)}}
    if(c.length<5)return null;ws.sort((p,q)=>p-q);const width=ws[ws.length>>1];if(ws[ws.length-1]>1.5*width+2)return null;
    const [u0,c0]=c[0],[u1,c1]=c[c.length-1],sl=(c1-c0)/(u1-u0),o0=c0-sl*u0,o1=c1+sl*(1-u1),tol=Math.max(1.5,.02*L);
    if(Math.abs(o0)>slack*L||Math.abs(o1)>.125*L||c.some(([u,m])=>Math.abs(m-o0-sl*u)>tol))return null;
    return [{x:A.x-uy*o0,y:A.y+ux*o0},{x:B.x-uy*o1,y:B.y+ux*o1},width/2+tol]};
  const toLabel=(A,B)=>{const len=tdist(A,B);if(len<.5*L)return null;const a0=Math.atan2(B.y-A.y,B.x-A.x);let best=null;
    for(let k=-15;k<=15;k++){const an=a0+k*Math.PI/180,ux=Math.cos(an),uy=Math.sin(an);let hit=0,n=0;
      for(let u=.08;u<=.5;u+=.042){n++;if(ink(A.x+ux*len*u,A.y+uy*len*u))hit++}
      if(hit>=.9*n&&(!best||hit>best.hit||(hit===best.hit&&Math.abs(k)<Math.abs(best.k))))best={hit,k,ux,uy}}
    return best&&best.k?[A,{x:A.x+best.ux*len,y:A.y+best.uy*len},thin]:null};
  // where the line from atom w was traced to end at the label of atom v
  const toTip=(c,l)=>{const T=tipAt(l,c);return T&&tdist(atoms[c],T)>=.3*L?[atoms[c],T,thin]:null};
  // [from, to, half-width at from, half-width at to]: a wedge is narrow at one end
  // a point where three lines meet may be traced a little off the ink (a coloured line, a line joined across a gap):
  // (when they do not all run on ink, the place within .15 bond length where they run on the most ink, each on most of its length)
  const onInk=(P,Q)=>{let h=0;for(let s=.1;s<=.9;s+=.1){const x=Math.round(P.x+(Q.x-P.x)*s),y=Math.round(P.y+(Q.y-P.y)*s);
    let f=0;for(let dy=-1;dy<=1&&!f;dy++)for(let dx=-1;dx<=1;dx++)if(t.mask[(y+dy)*t.W+x+dx]){f=1;break}h+=f}return h};
  const moved=atoms.map((A,i)=>{if(N[part[i]].kind!=='pt'||g.adj[i].length<3)return null;const R=Math.round(.15*L);
    const score=P=>g.adj[i].reduce((s,j)=>s+onInk(P,atoms[j]),0);let best=null,b0=score(A);
    const full=9*g.adj[i].length;if(b0===full)return null;
    for(let dy=-R;dy<=R;dy+=2)for(let dx=-R;dx<=R;dx+=2){const P={x:A.x+dx,y:A.y+dy},v=score(P),d=Math.hypot(dx,dy);
      if(v>b0&&g.adj[i].every(j=>onInk(P,atoms[j])>=7)&&(!best||v>best.v||v===best.v&&d<best.d))best={P,v,d}}
    return best?best.P:null});
  // (in a drawing set in heavy lines the lines themselves are wider, and its front bonds half as wide again)
  const thin=Math.max(3,.09*L,drawn.w0>.12*L?.5*drawn.w0+.045*L:0),segs=bonds.map(([a,b],k)=>{const d=drawn.get(k);
    if(ties.has(pk(a,b)))return [atoms[a],atoms[a],0,0];
    if(order[k]>1)return [atoms[a],atoms[b],.32*L,.32*L];
    // a wedge to a long label (TBSO, BocHN) ends at the letter it joins: the place where its stroke was traced to end
    if(d&&d.narrow!==undefined){const [p,q]=d.narrow===a?[a,b]:[b,a];return [d.kind==='wedge'&&tipAt(p,q)||atoms[p],d.kind==='wedge'&&tipAt(q,p)||atoms[q],thin,(d.kind==='wedge'&&N[part[p]].kind==='label'&&N[part[q]].kind==='label'?.3:.22)*L]}
    // a line to a label is aimed at the letter it joins, not at the label's middle: its own direction is found from the ink
    // near the carbon end (within 15 degrees, ink at nine of ten places along the first half), or it runs to its traced end (toTip)
    const lb=v=>N[part[v]].kind!=='pt'&&!N[part[v]].open,[c,l]=lb(a)&&!lb(b)?[b,a]:lb(b)&&!lb(a)?[a,b]:[],T=c===undefined?null:tipAt(l,c);
    const fit=d?[]:c===undefined?[inkLine(atoms[a],atoms[b])]:[toLabel(atoms[c],atoms[l]),toTip(c,l),T&&inkLine(atoms[c],T,.25),inkLine(atoms[a],atoms[b])];
    if(!d&&(moved[a]||moved[b]))fit.push([moved[a]||atoms[a],moved[b]||atoms[b],thin]);
    // (the other bond of a =C whose two lines are set to one side starts at the end of the second line)
    if(!d)for(const [v,o] of [[a,b],[b,a]])if(N[part[v]].kind==='pt'&&bonds.some((q,j)=>order[j]===2&&q.includes(v)))for(const q of secondOf)for(const E of q)if(tdist(E,atoms[v])<.3*L)fit.push([E,v===c&&T||tipAt(o,v)||atoms[o],thin]);
    return [atoms[a],atoms[b],d?.28*L:thin,d?.28*L:thin,fit.filter(Boolean)]});
  for(const h of hashSeg)segs.push([h.narrow,h.wide,h.broad?.22*L:thin,.22*L]);
  // (a wedge whose wide end runs into other thick bonds, the corner there traced a little to one side: the middle of its ink near that end)
  for(const [k,d] of drawn){if(d.kind!=='wedge'||d.narrow===undefined||order[k]!==1||!bonds[k])continue;const [p,q]=d.narrow===bonds[k][0]?bonds[k]:[bonds[k][1],bonds[k][0]];if(N[part[q]].kind!=='pt'||g.adj[q].length<2)continue;
    const A=atoms[p],B=atoms[q],l=tdist(A,B),ux=(B.x-A.x)/l,uy=(B.y-A.y)/l,mid=u=>{const at=o=>ink(A.x+ux*l*u-uy*o,A.y+uy*l*u+ux*o);let c=null;for(let o=0;o<=.15*L&&c===null;o++)for(const z of [o,-o])if(at(z)){c=z;break}if(c===null)return null;let a=c,b=c;while(at(a-1)&&c-a<.4*L)a--;while(at(b+1)&&b-c<.4*L)b++;return b-a<.4*L?(a+b)/2:null};
    const m=[.6,.7,.8].map(mid);if(m.some(x=>x===null))continue;const o=m[2]+(m[2]-m[0]);if(Math.abs(o)<.04*L||Math.abs(o)>.25*L||m[0]*m[2]<0)continue;segs.push([A,{x:B.x-uy*o,y:B.y+ux*o},thin,.22*L])}
  for(const [v,c] of cuts)if(id.has(v)){segs.push([c.from,c.to,.22*L,.22*L]);if(c.past)segs.push([N[v],c.past,.1*L,.1*L])}
  for(const [p,q] of labSeg)segs.push([p,q,thin,thin]);
  // (the line of a metal to the middle of a double bond, from the letter where it starts)
  for(const [v] of G.open){const e=N[v].middle&&N[v].line;if(e)segs.push([e[0],e[1],thin,thin])}
  for(const [p,q] of secondOf)segs.push([p,q,thin,thin]);
  for(const p of dots)segs.push([p,p,.2*L,.2*L]);
  // a dashed second line beside a single bond (a delocalised bond, the N–C–N of an amidinium): two or more short marks
  // along it, parallel to it, are part of that bond
  const dashed=[],cand=[];bonds.forEach(([a,b],k)=>{if(order[k]>1)return;const A=atoms[a],B=atoms[b],len=Math.hypot(B.x-A.x,B.y-A.y);if(!len)return;const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len;
    const marks=(t.blobs||[]).filter(m=>{if(m.len>.35*L)return false;const mx=m.x-A.x,my=m.y-A.y,al=mx*ux+my*uy,off=Math.abs(mx*uy-my*ux);
      return al>.1*len&&al<.9*len&&off>.08*L&&off<.35*L&&Math.abs(m.ux*ux+m.uy*uy)>.85});
    if(marks.length)cand.push([k,a,b,marks.length])});
  // (one mark is enough on each of two such bonds at one atom: the dashes then run on around the inner side of that atom)
  for(const [k,a,b,n] of cand)if(n>=2||cand.some(([k2,a2,b2])=>k2!==k&&[a2,b2].some(v=>v===a||v===b))){segs[k]=[atoms[a],atoms[b],.32*L,.32*L];dashed.push(a,b)}
  for(const k of softBonds){const [a,b]=bonds[k];segs[k]=[atoms[a],atoms[b],.32*L,.32*L];dashed.push(a,b)}
  // (where two such bonds meet, the dashes bend around the inner side of the atom)
  dashed.forEach((v,j)=>{if(dashed.indexOf(v)===j&&dashed.filter(x=>x===v).length>=2)segs.push([atoms[v],atoms[v],.35*L,.35*L])});
  // (in heavy lines, blurred, the outside of a corner bulges)
  if(drawn.w0>.11*L)atoms.forEach((A,i)=>{if(N[part[i]]?.kind==='pt'&&g.adj[i].length>=2)segs.push([A,A,.17*L,.17*L])});
  // (the bonds of a ring seen at an angle are drawn broad in front; inside them there was the circle only)
  for(const {ring:q} of G.ovals||[])q.forEach((v,i)=>{const a=id.get(v),b=id.get(q[(i+1)%q.length]);if(a!==undefined&&b!==undefined)segs.push([atoms[a],atoms[b],.31*L,.31*L])});
  const near=([A,B,w0,w1,fit],x,y,slim)=>{const dx=B.x-A.x,dy=B.y-A.y,tt=Math.max(0,Math.min(1,((x-A.x)*dx+(y-A.y)*dy)/(dx*dx+dy*dy+1e-9)));
    if(Math.hypot(x-A.x-tt*dx,y-A.y-tt*dy)<=(slim?thin:w0+(w1-w0)*tt))return true;
    return !!fit&&fit.some(([P,Q,hw])=>{const ex=Q.x-P.x,ey=Q.y-P.y,el=Math.hypot(ex,ey)||1,al=((x-P.x)*ex+(y-P.y)*ey)/el;return al>=0&&al<=el&&Math.abs((x-P.x)*ey-(y-P.y)*ex)/el<=hw})};
  for(const [P,Q] of G.corners||[])segs.push([P,Q,.14*L,.14*L]);
  // a free line end (a methyl group) has nothing else beside it: a letter crossed by a bond is not read, and a wedge to it would end in a carbon
  boxes.push(...numberMarks(t));for(const lab of usedLabels)if(lab.oxBox)boxes.push(lab.oxBox);
  for(const m of starMarks(t))if(part.some(v=>N[v].kind==='pt'&&tdist(N[v],m)<.5*L))boxes.push(m.box);
  for(const lab of usedLabels){if(lab.sign)boxes.push(lab.sign.box);if(lab.plus)boxes.push(lab.plus)}
  for(const lab of usedLabels)if(lab.dots)boxes.push(...lab.dots,...(lab.dotSign?[lab.dotSign]:[]));
  // (the plus sign of an N or O that carries the charge, set a little further off)
  for(const v of part)if(charge.get(v)===1&&N[v].kind==='label'&&N[v].lab)for(const b of t.blobs||[]){const q=b.box;if(!q||q.w<.3*cap||q.w>.85*cap||Math.abs(q.w-q.h)>.2*q.w||q.area>.55*q.w*q.h)continue;
    const cx=Math.round(q.x+q.w/2),cy=Math.round(q.y+q.h/2),on=(x,y)=>[-1,0,1].some(i=>[-1,0,1].some(j=>t.weak[(Math.round(y)+j)*t.W+Math.round(x)+i]));
    if([-.4,-.2,0,.2,.4].every(u=>on(cx+u*q.w,cy)&&on(cx,cy+u*q.h))&&boxGap({boxes:boxesOf(N[v].lab)},{...b,x:cx,y:cy})<.9*cap)boxes.push(q)}
  const inBox=(x,y)=>boxes.some(b=>x>=b.x-pad&&x<=b.x+b.w+pad&&y>=b.y-pad&&y<=b.y+b.h+pad);
  let stray=0,total=0;const pad=.2*cap,loose=new Map();
  for(let i=0;i<n;i++){if(N[part[i]].kind!=='pt'||g.adj[i].length!==1||cuts.has(part[i]))continue;const A=atoms[i],own=bonds.findIndex(([a,b])=>a===i||b===i),R=Math.round(.3*L);let c=0;
    for(let y=Math.round(A.y)-R;y<=A.y+R;y+=2)for(let x=Math.round(A.x)-R;x<=A.x+R;x+=2){if(x<0||y<0||x>=t.W||y>=t.H||!t.mask[y*t.W+x]||Math.hypot(x-A.x,y-A.y)>R)continue;
      // ink past the end of its own bond counts as well
      const o=g.adj[i][0],B=atoms[o],bl=Math.hypot(A.x-B.x,A.y-B.y)||1,past=((x-A.x)*(A.x-B.x)+(y-A.y)*(A.y-B.y))/bl>.12*L;
      if((near(segs[own],x,y,false)&&!past)||inBox(x,y)||segs.some((sg,k)=>k!==own&&near(sg,x,y,true)))continue;c++}
    if(c*4>.02*L*L){if(buildStop('crowded end','',A))return null}}
  // ink no bond or label explains, in connected pieces (over the whole picture, so that a long mark is seen whole)
  const unexp=new Map();
  for(let y=0;y<t.H;y+=2)for(let x=0;x<t.W;x+=2){if(!t.mask[y*t.W+x])continue;
    if(inBox(x,y)||segs.some(sg=>near(sg,x,y,false))){total++;continue}
    const by=atoms.some(A=>Math.hypot(A.x-x,A.y-y)<.7*L);if(by)total++;unexp.set(y*t.W+x,by)}
  const pieces=[],seenU=new Set();
  for(const k0 of unexp.keys()){if(seenU.has(k0))continue;const st=[k0],px=[];seenU.add(k0);let x0=1e9,x1=0,y0=1e9,y1=0;
    while(st.length){const k=st.pop(),x=k%t.W,y=(k-x)/t.W;px.push(k);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let dy=-2;dy<=2;dy+=2)for(let dx=-2;dx<=2;dx+=2){const q=(y+dy)*t.W+x+dx;if(unexp.has(q)&&!seenU.has(q)){seenU.add(q);st.push(q)}}}
    pieces.push({px,x0,x1,y0,y1})}
  // the bracket of a charged complex (]+, ⌉2+): an upright line with short level ticks at its ends, the sign beside it;
  // it is no part of the structure (only where the structure carries a charge)
  if(part.some(v=>charge.get(v))){const tk=Math.max(3,.12*L),xy=k=>[k%t.W,(k-k%t.W)/t.W];
    for(const P of pieces){if(P.y1-P.y0<.7*L||P.x1-P.x0>1.3*L)continue;const pts=P.px.map(xy),col=new Map();for(const [x] of pts)col.set(x,(col.get(x)||0)+1);
      const xm=[...col].reduce((a,b)=>b[1]>a[1]?b:a)[0],on=pts.filter(([x])=>Math.abs(x-xm)<=tk),off=pts.filter(([x])=>Math.abs(x-xm)>tk);
      if(on.length<.3*pts.length||Math.max(...on.map(([,y])=>y))-Math.min(...on.map(([,y])=>y))<Math.max(.7*L,.8*(P.y1-P.y0)))continue;
      if(!off.length||!off.every(([x,y])=>Math.min(y-P.y0,P.y1-y)<=tk))continue;
      const side=Math.sign(off.reduce((a,[x])=>a+x-xm,0));if(!side)continue;P.bracket=true;
      // the sign: a small piece just outside the bracket at one of its ends
      for(const Q of pieces)if(!Q.bracket&&Q.x1-Q.x0<.6*L&&Q.y1-Q.y0<.6*L&&(side<0?Q.x0>xm-tk&&Q.x0<xm+.8*L:Q.x1<xm+tk&&Q.x1>xm-.8*L)&&(Math.abs(Q.y0-P.y0)<.6*L||Math.abs(Q.y1-P.y1)<.6*L))Q.bracket=true}}
  // (the sign and the number of the metal's charge)
  for(const P of pieces)if(signInk.some(b=>P.x0>b.x-3&&P.y0>b.y-3&&P.x1<b.x+b.w+3&&P.y1<b.y+b.h+3))P.bracket=true;
  // (letters or lines of the text around the drawing that the edge of the picture cuts off, away from every atom)
  for(const P of pieces)if(!P.bracket&&(P.x0<=2||P.y0<=2||P.x1>=t.W-3||P.y1>=t.H-Math.max(3,.2*cap))&&Math.max(P.x1-P.x0,P.y1-P.y0)<1.3*cap&&part.every(v=>N[v].kind==='frag'||Math.hypot(Math.max(P.x0-N[v].x,0,N[v].x-P.x1),Math.max(P.y0-N[v].y,0,N[v].y-P.y1))>(N[v].kind==='label'?.45:.6)*L))P.bracket=true;
  // the descriptor of an axis: S or R, or Sa or Ra, beside the single bond that joins two aromatic rings, no line end near it
  const axisMark=(lab,text)=>{if(!/^[SR].?$/.test(text||'')||lab.boxes?.length>2||!lab.boxes?.length)return false;const b=lab.boxes[0],c={x:b.x+b.w/2,y:b.y+b.h/2},P=i=>N[part[i]],dbl=i=>bonds.some((q,k)=>q.includes(i)&&order[k]===2);
    return !g.adj.some((v,i)=>v.length<2&&P(i).kind==='pt'&&tdist(P(i),c)<1.2*L)&&bonds.some(([i,j],k)=>{if(order[k]!==1||types[i]!=='C'||types[j]!=='C'||g.adj[i].length!==3||g.adj[j].length!==3||!dbl(i)||!dbl(j))return false;
      const p=P(i),q=P(j),l=tdist(p,q)||1,u=((c.x-p.x)*(q.x-p.x)+(c.y-p.y)*(q.y-p.y))/l/l,o=Math.abs((c.x-p.x)*(q.y-p.y)-(c.y-p.y)*(q.x-p.x))/l;return u>.1&&u<.9&&o<.7*L})};
  // (its small a, low behind the letter or before it)
  for(const lab of t.labels)if(!usedLabels.has(lab)&&axisMark(lab,textOf.get(lab))){const b=lab.boxes[0];
    for(const P of pieces)if((P.x0>b.x+.6*b.w&&P.x1<b.x+b.w+.9*cap||P.x1<b.x+.3*b.w&&P.x0>b.x-.95*cap)&&P.y0>b.y+.15*b.h&&P.y1<b.y+1.5*b.h&&P.y1-P.y0<.92*b.h)P.bracket=true}
  // (in a drawing with eight atom numbers or more: a bent mark of their size, a further number that touches a line)
  const digitH=numberHeight(t);
  if(digitH)for(const P of pieces){const w=P.x1-P.x0,h=P.y1-P.y0;if(P.bracket||w>1.6*digitH||h>1.35*digitH||h<.5*digitH)continue;
    const xy=P.px.map(k=>[k%t.W,(k-k%t.W)/t.W]),n=xy.length,mx=xy.reduce((v,p)=>v+p[0],0)/n,my=xy.reduce((v,p)=>v+p[1],0)/n;let a=0,b=0,c=0;for(const [x,y] of xy){a+=(x-mx)**2;b+=(x-mx)*(y-my);c+=(y-my)**2}
    if(Math.sqrt(Math.max(0,(a+c)/2-Math.hypot((a-c)/2,b))/n)>.09*digitH)P.bracket=P.digit=true}
  // (and a small rest right beside it)
  if(digitH)for(const P of pieces)if(!P.bracket&&Math.max(P.x1-P.x0,P.y1-P.y0)<1.25*digitH&&P.px.length<.12*digitH*digitH&&[...pieces.filter(Q=>Q.digit),...t.numbers.map(b=>({x0:b.x,y0:b.y,x1:b.x+b.w,y1:b.y+b.h}))].some(Q=>Math.hypot(Math.max(P.x0-Q.x1,Q.x0-P.x1,0),Math.max(P.y0-Q.y1,Q.y0-P.y1,0))<.2*digitH))P.bracket=true;
  for(const P of pieces)for(const k of P.px)if(unexp.get(k)){if(P.bracket)total--;else{stray++;loose.set(k,0)}}
  // (an unread mark of letter height right where the open ends of two bonds or more point: the letter that joins them)
  for(const P of pieces){const w=P.x1-P.x0,h=P.y1-P.y0;if(P.bracket||h<.75*cap||h>1.4*cap||w>1.6*cap)continue;
    const gap=(x,y)=>Math.hypot(Math.max(P.x0-x,0,x-P.x1),Math.max(P.y0-y,0,y-P.y1)),n=part.filter((v,i)=>{const p=N[v];if(p.kind!=='pt'||g.adj[i].length!==1||gap(p.x,p.y)>1.5*cap)return false;
      const q=N[part[g.adj[i][0]]],l=tdist(p,q)||1;for(let s=0;s<1.7*cap;s+=.1*cap)if(gap(p.x+(p.x-q.x)/l*s,p.y+(p.y-q.y)/l*s)<=1)return true;return false}).length;
    if(n>1&&buildStop('stray ink','letter',{x:(P.x0+P.x1)/2,y:(P.y0+P.y1)/2}))return null}
  // the largest connected piece of unexplained ink beside the structure, as its extent in bond lengths
  let blob=0,blobAt=null;
  for(const [k0,v0] of loose){if(v0)continue;const st=[k0];loose.set(k0,1);let x0=1e9,x1=0,y0=1e9,y1=0;
    while(st.length){const k=st.pop(),x=k%t.W,y=(k-x)/t.W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let dy=-2;dy<=2;dy+=2)for(let dx=-2;dx<=2;dx+=2){const q=(y+dy)*t.W+x+dx;if(loose.get(q)===0){loose.set(q,1);st.push(q)}}}
    const e=Math.hypot(x1-x0,y1-y0)/L;if(e>blob){blob=e;blobAt={x:(x0+x1)/2,y:(y0+y1)/2}}}
  const audit={stray:stray/Math.max(1,total),blob};
  // labels left over: beside the structure, or a salt or solvent written anywhere
  const ions=[];
  for(const lab of t.labels){if(usedLabels.has(lab)||signRings.has(lab))continue;const text=textOf.get(lab);
    // a halide written beside a charged structure is its counterion (2 Br⁻ beside ]2+): kept below as separate ions
    // (an upright stroke at the edge of the picture is the rest of a letter that was cut off, the H of H+)
    if(/^[Il]$/.test(text)&&lab.boxes?.length===1&&Math.min(lab.boxes[0].x,t.W-lab.boxes[0].x-lab.boxes[0].w)<.7*cap)continue;
    if((/^(Cl|Br|I)$/.test(text)||ANION(text))&&!ions.includes(lab)){ions.push(lab);continue}
    // (the letter of a ring, A or B in its middle, is its name)
    if(/^[A-EG]$/.test(text)&&lab.boxes?.length===1){const b=lab.boxes[0],c={x:b.x+b.w/2,y:b.y+b.h/2},on=atoms.filter(A=>{const d=tdist(A,c);return !A.open&&d>.6*L&&d<1.25*L});
      if(on.length>=5&&!atoms.some(A=>!A.open&&tdist(A,c)<=.6*L)&&Math.hypot(on.reduce((s,A)=>s+A.x-c.x,0),on.reduce((s,A)=>s+A.y-c.y,0))<.3*L*on.length)continue}
    // (the word of a condition or a caption: cat.)
    if(text==='cat')continue;
    // (a 6 or 9 among the atom numbers, read as a letter)
    if(digitH&&/^[bgq]$/.test(text)&&lab.boxes?.length===1&&Math.abs(lab.boxes[0].h-digitH)<.12*digitH)continue;
    // (the H at the end of a reagent written as a word with a hyphen, [Red]-H, Red-H: no part of the structure)
    if(text==='H'&&t.labels.some(o=>!usedLabels.has(o)&&endOfWord(lab,o,cap)))continue;
    // (a descriptor, a small S or R beside the start of a hashed bond)
    if(/^[SR]$/.test(text)&&lab.boxes?.length===1&&lab.boxes[0].h<.88*cap&&hashes.some(h=>boxGap(lab,h.narrow)<.5*L))continue;
    if(axisMark(lab,text))continue;
    if(TRACE_SALTS.test(text)){if(buildStop('loose label',text,lab.boxes?.[0]))return null}
    // (letters that go on on the line of a label of the structure, behind a bracket or a number: (CH2)6CH3)
    if(/C/.test(text)&&[...usedLabels].some(o=>o!==lab&&!gone.has(o)&&(p=>{const q=lab.boxes[0],z=o.boxes[o.boxes.length-1];return Math.abs(q.y+q.h-z.y-z.h)<.3*cap&&q.x>z.x+z.w&&q.x-z.x-z.w<2.2*cap&&z.h>.7*cap})())){if(buildStop('loose label',text,lab.boxes?.[0]))return null}
    // captions are further away; text that is no atom label counts only right beside the structure
    const reach=labelFormula(/^[oOH0-9]+$/.test(text)?text.toUpperCase():text)?1.0*L:.5*L;
    if(atoms.some(A=>boxGap(lab,A)<reach)){if(buildStop('loose label',text,lab.boxes?.[0]))return null}}
  // a side chain in a much paler grey than the rest is not read: the structure without it would pass for the whole
  // (in a drawing with coloured areas their shades would count)
  if(!t.fills&&paleInk(t)&&buildStop('pale ink'))return null;
  // (a short level mark right beside an N, at half its height: the bond to a methyl drawn end on, NMe of a bridge)
  for(const lab of usedLabels){if(lab.text!=='N'||lab.boxes?.length!==1)continue;const b=lab.boxes[0],m=(t.blobs||[]).find(m=>m.box&&m.box.w>.28*cap&&m.box.w<.9*cap&&m.box.h<.32*cap&&m.box.w>1.25*m.box.h&&Math.abs(m.y-b.y-b.h/2)<.15*b.h&&(g=>g>-.1*cap&&g<.22*cap)(Math.max(m.box.x-b.x-b.w,b.x-m.box.x-m.box.w)));
    if(m&&!bonds.some(([p,q])=>N[part[p]].lab!==lab&&N[part[q]].lab!==lab&&segDist(m.x,m.y,N[part[p]],N[part[q]])<.12*L)&&atoms.filter(A=>boxGap(lab,A)<.1*cap).length&&!t.labels.some(l=>l!==lab&&boxGap(l,m)<1.3*cap)&&buildStop('stray ink','N-',b))return null}
  // (a word in large print: the strokes of its first letter are no higher than its line, the other letters stand beside them)
  if(part.every(v=>N[v].kind==='pt')){const y0=Math.min(...atoms.map(A=>A.y)),y1=Math.max(...atoms.map(A=>A.y)),x1=Math.max(...atoms.map(A=>A.x)),row=t.labels.filter(l=>l.boxes?.every(b=>b.y>y0-.25*(y1-y0)&&b.y+b.h<y1+.4*(y1-y0)&&b.x>x1&&b.h>.4*(y1-y0)));
    if(row.reduce((n,l)=>n+l.boxes.length,0)>2&&buildStop('loose label',row[0].text,row[0].boxes[0]))return null}
  // (small print, no letter near: a compact mark right beside a bare carbon is the + of a letter that ran into its lines)
  if(cap/(t.scale||1)<11){const m=(t.blobs||[]).find(m=>m.box&&m.box.w>.25*cap&&m.box.h>.25*cap&&m.box.w<.6*cap&&m.box.h<.6*cap&&m.box.w<1.4*m.box.h&&m.box.h<1.4*m.box.w&&!t.labels.some(l=>boxGap(l,m)<.7*cap)&&!hashes.some(h=>tdist(h.narrow,m)<1.2*L)&&(A=>A.filter(a=>!a.lab&&tdist(a,m)<.9*cap).length)(atoms)&&!t.blobs.some(o=>o!==m&&tdist(o,m)<.8*cap));
    if(m&&buildStop('stray ink','+',m.box))return null}
  if(audit.stray>.03||blob>.2){if(buildStop('stray ink',audit.stray.toFixed(3)+' '+blob.toFixed(2),blobAt))return null}
  // a row of small marks that no bond explains is an unread hashed bond (too small to count as stray ink above)
  // (not the tops of letters cut off by the edge of the picture)
  const cutOff=b=>b.box&&(b.box.x<=2||b.box.y<=2||b.box.x+b.box.w>=t.W-2||b.box.y+b.box.h>=t.H-2);
  const lost=(t.blobs||[]).filter(b=>!cutOff(b)&&b.area>=Math.max(4,(.04*L)**2)&&b.len<=.35*L&&!inBox(b.x,b.y)&&!segs.some(sg=>near(sg,b.x,b.y,false))&&atoms.some(A=>Math.hypot(A.x-b.x,A.y-b.y)<.9*L));
  if(lost.some(p=>lost.filter(q=>Math.hypot(p.x-q.x,p.y-q.y)<.6*L).length>=3)){if(buildStop('unread dashes'))return null}
  // two such marks in line with an atom are the start of a hashed bond cut off by the edge of the picture
  if(lost.some(p=>lost.some(q=>{const d=Math.hypot(p.x-q.x,p.y-q.y);if(q===p||d>.6*L||d<.08*L)return false;
    return atoms.some(A=>{const e=Math.hypot(A.x-p.x,A.y-p.y);return e>d&&e>Math.hypot(A.x-q.x,A.y-q.y)&&Math.abs((A.x-p.x)*(q.y-p.y)-(A.y-p.y)*(q.x-p.x))/d<.12*L})}))){if(buildStop('unread dashes'))return null}
  // two such marks lying along the line through both are a dashed line (- - -), which is not read as a bond
  if(lost.some(p=>p.len>=1.8*p.thick&&lost.some(q=>{if(q===p||q.len<1.8*q.thick)return false;const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
    return d<.6*L&&d>.08*L&&Math.abs(dx*p.ux+dy*p.uy)>.9*d&&Math.abs(dx*q.ux+dy*q.uy)>.9*d}))){if(buildStop('unread dashes'))return null}
  // the counterions, as many as the number written before them (2 Br⁻) when they balance the charges of the structure
  if(ions.length){const net=part.reduce((x,v)=>x+(charge.get(v)||0),0),add=[];
    for(const lab of ions){const b0=boxesOf(lab)[0],num=t.labels.find(o=>o!==lab&&/^[2-9]$/.test(o.text)&&o.boxes[0].x+o.boxes[0].w<=b0.x+.1*cap&&o.boxes[0].x+o.boxes[0].w>b0.x-1.2*cap&&Math.abs(o.boxes[0].y+o.boxes[0].h/2-(b0.y+b0.h/2))<.6*cap);
      // (a number not read as a letter, a mark just before the ion on its row: the count that balances the charge)
      const mark=!num&&ions.length===1&&net>1&&(t.blobs||[]).some(m=>m.x<b0.x&&m.x>b0.x-1.6*cap&&Math.abs(m.y-(b0.y+b0.h/2))<.5*cap&&m.area>.05*cap*cap);
      for(let j=0;j<(num?+num.text:mark?net:1);j++)add.push([ANION(textOf.get(lab))||[textOf.get(lab)],(b0.x+b0.w/2)*1.5/L+j*1.5,-(b0.y+b0.h/2)*1.5/L])}
    if(net!==add.length){if(buildStop('loose label',add.map(a=>a[0].join('')).join(' ')))return null}
    // each ion: its central atom (charged −1) and the atoms around it, bonded to it
    const l=block.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6),atomL=[],bondL=[],chg=[];
    for(const [els,x,y] of add){const c=na+atomL.length+1;chg.push(c);
      els.forEach((el,i)=>{const q=els.tree?.[i],r=q?Math.hypot(q[3],q[4])*1.5:i?.5:0,an=q?-Math.atan2(q[4],q[3]):i*2*Math.PI/Math.max(1,els.length-1);atomL.push(num(x+r*Math.cos(an))+num(y+r*Math.sin(an))+num(0)+' '+el.padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0');
        if(i)bondL.push(String(c+(q?q[2]:0)).padStart(3)+String(c+i).padStart(3)+'  1  0')})}
    l.splice(4+na+nb,0,...bondL);l.splice(4+na,0,...atomL);
    l[3]=String(na+atomL.length).padStart(3)+String(nb+bondL.length).padStart(3)+l[3].slice(6);
    const end=l.lastIndexOf('M  END');l.splice(end,0,...chg.map(c=>'M  CHG  1'+String(c).padStart(4)+'  -1'));block=l.join('\n')}
  // (wedges at flat atoms and metals show only the depth of a complex, and RDKit can fail on them: left to the drawing)
  if(types.some(e=>TRACE_METAL.test(e))){let q=null,bad=false;try{q=rd.get_mol(block);bad=!q||!q.is_valid()}catch{bad=true}finally{q?.delete()}
    if(bad){const l=block.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6),flat=i=>types[i]!=='C'||bonds.some((b,k)=>order[k]===2&&b.includes(i));
      for(let k=4+na;k<4+na+nb;k++)if(+l[k].slice(9,12)&&flat(+l[k].slice(0,3)-1))l[k]=l[k].slice(0,9)+'  0'+l[k].slice(12);block=l.join('\n')}}
  let m;try{m=rd.get_mol(block);if(!m||!m.is_valid())return null;return {smiles:heavySmiles(rd,m),block,audit,openStereo,noEZ:noEZ.size,unclear:unclear.length,cation:part.some((v,i)=>N[v].signAt||(types[i]==='S'||types[i]==='O'&&hcount[i]===2)&&charge.has(v)&&N[v].lab?.bare),plainOH2:part.filter((v,i)=>types[i]==='O'&&hcount[i]===2&&charge.has(v)&&N[v].lab?.bare).length,plainSO:part.some((v,i)=>types[i]==='S'&&charge.has(v)&&N[v].lab?.bare),wavy:wave.size,isotopes:isoOf.size,soft:[...softBonds].map(k=>bonds[k].map(i=>({x:N[part[i]].x,y:N[part[i]].y}))),radicals:electrons.size?openShell(m):radical.size,dotted:electrons.size>0,generic:new Map([...genOf].map(([i,x])=>[genNum.get(i),x]))}}catch{return null}finally{m?.delete()}
}

// The marks that belong to the atom numbers of a numbered drawing (1', 10'): the digit 1, an upright stroke as tall as the other
// digits, with a prime or another digit right beside it, and the primes. Boxes; none unless three numbers were read.
// The dots of a label (electronDots) by their place about its letters: from its left or right edge, top or bottom, or as a
// share of its width or height where they stand above, below or level with it; in heights of a capital
function dotPlaces(lab,cap){
  if(!lab?.dots)return null;const b=lab.boxes,x0=Math.min(...b.map(q=>q.x)),x1=Math.max(...b.map(q=>q.x+q.w)),y0=Math.min(...b.map(q=>q.y)),y1=Math.max(...b.map(q=>q.y+q.h));
  const side=(v,a,z)=>v<a?[-1,(a-v)/cap]:v>z?[1,(v-z)/cap]:[0,(v-a)/(z-a||1)];
  return lab.dots.map(q=>[side(q.x+q.w/2,x0,x1),side(q.y+q.h/2,y0,y1)])}
// The atoms that RDKit counts as open (an atom written with fewer bonds than its valence, as its lone pairs are drawn)
function openShell(m){try{return JSON.parse(m.get_json()).molecules[0].atoms.filter(a=>a.nRad).length}catch{return 0}}
function numberMarks(t){
  const num=t.numbers||[];if(num.length<3)return [];
  const h=num.map(b=>b.h).sort((a,b)=>a-b)[num.length>>1],B=(t.blobs||[]).map(b=>b.box).filter(Boolean),beside=(a,b)=>b.x-(a.x+a.w)>-.15*h&&b.x-(a.x+a.w)<.5*h;
  // (or a 1 read as the letter I)
  const one=B.concat((t.labels||[]).filter(l=>l.boxes.length===1&&/^[Il1]$/.test(l.text)).map(l=>l.boxes[0])).filter(b=>Math.abs(b.h-h)<.25*h&&b.w<.6*h),prime=B.filter(b=>b.h<.6*h&&b.w<.5*h),got=new Set(num);
  // (a digit whose dark ink breaks up, in a drawing with primed numbers)
  const ticked=b=>prime.some(p=>p!==b&&p.h<.45*h&&beside(b,p)&&p.y+p.h<b.y+.65*h&&p.y>b.y-.3*h);
  if(num.filter(ticked).length>=3)for(const b of B)if(Math.abs(b.h-h)<.2*h&&b.w<.9*b.h&&ticked(b))got.add(b);
  // (a digit already taken out of the ink: dark, with no stroke left there)
  if(t.dark)for(const p of prime){let c=0;for(let y=Math.max(0,Math.round(p.y-.2*h));y<Math.min(t.H,p.y+1.1*h);y++)for(let x=Math.max(0,Math.round(p.x-.7*h));x<p.x-1;x++)if(t.dark[y*t.W+x]>128&&!t.weak[y*t.W+x])c++;
    if(c>.08*h*h&&p.h>1.2*p.w)got.add(p)}
  for(let more=true;more;){more=false;
    const add=b=>{if(!got.has(b)){got.add(b);more=true}};
    for(const b of one)if(prime.some(p=>beside(b,p)&&p.y+p.h<b.y+.65*h&&p.y>b.y-.3*h)||[...got].some(o=>(beside(b,o)||beside(o,b))&&Math.abs(o.y-b.y)<.25*h&&Math.abs(o.h-h)<.3*h))add(b);
    for(const p of prime)if([...got].some(o=>(Math.abs(o.h-h)<.3*h||prime.includes(o)&&Math.abs(o.y-p.y)<.15*h)&&beside(o,p)&&p.y+p.h<o.y+.65*h&&p.y>o.y-.3*h))add(p)}
  // (a sign written before a number of two digits or more, +0.022: a plus as wide as a digit, or a dash, at mid height; the first
  // digit may have been taken out of the ink)
  {const B2=B.filter(b=>!got.has(b)&&b.w>.4*h&&b.w<h&&b.h<b.w*1.2),row=[...got];
    for(const b of B2)if(row.some(o=>{const d=o.x-b.x-b.w;return d>-.1*h&&d<1.9*h&&Math.abs(o.y+o.h/2-b.y-b.h/2)<.25*h&&row.some(q=>q!==o&&beside(o,q)&&Math.abs(q.y-o.y)<.15*h)})&&(b.h<.3*h||(b.area||0)<.65*b.w*b.h))got.add(b)}
  return [...got]}
// Bridgeheads of a small bridged ring system (three bridges of at most two atoms between them) point outward together:
// an in,out pair cannot be built. Returns true when every such pair is out,out, false when one is not, null with none.
// (From the stereo tags of RDKit: clockwise or anticlockwise about the neighbours in bond order, an implicit H last.)
// With flip, the configuration with those atoms inverted.
function bridgeheadsOut(rd,text,flip=[]){
  let mol;try{mol=rd.get_mol(text);if(!mol||!mol.is_valid())return null;const M=JSON.parse(mol.get_json()).molecules[0];
    for(const a of flip){const t=M.atoms[a]?.stereo;if(t)M.atoms[a].stereo=t==='cw'?'ccw':'cw'}
    const n=M.atoms.length,nb=[...Array(n)].map(()=>[]);for(const b of M.bonds){const [u,v]=b.atoms;nb[u].push(v);nb[v].push(u)}
    const parity=(x,y)=>{const p=y.map(v=>x.indexOf(v));let s=1;for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)if(p[i]>p[j])s=-s;return s};
    const path=(from,to,avoid)=>{const prev=new Map([[from,-1]]),q=[from];while(q.length){const x=q.shift();if(x===to){const p=[];for(let y=x;y!==-1;y=prev.get(y))p.unshift(y);return p}
      for(const y of nb[x])if(!prev.has(y)&&!avoid.has(y)){prev.set(y,x);q.push(y)}}return null};
    const chi=(c,firsts,tag)=>{const list=nb[c].slice();if(list.length===3)list.push(-1);return (tag==='cw'?1:-1)*parity(list,[...firsts,...list.filter(v=>!firsts.includes(v))])};
    let seen=null;
    for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){const ta=M.atoms[a].stereo,tb=M.atoms[b].stereo;if(!ta||!tb)continue;
      const ps=[];for(const x of nb[a]){const p=path(x,b,new Set([a]));if(p&&p.length<=4)ps.push(p)}
      let trip=null;
      for(let i=0;i<ps.length&&!trip;i++)for(let j=i+1;j<ps.length&&!trip;j++)for(let k=j+1;k<ps.length&&!trip;k++){const P=[ps[i],ps[j],ps[k]],inner=P.flatMap(p=>p.slice(0,-1));
        if(new Set(inner).size===inner.length&&new Set(P.map(p=>p.length>=2?p[p.length-2]:a)).size===3)trip=P}
      if(!trip)continue;
      const out=chi(a,trip.map(p=>p[0]),ta)*chi(b,trip.map(p=>p.length>=2?p[p.length-2]:a),tb)<0;
      if(!out)return false;seen=true}
    return seen}catch{return null}finally{mol?.delete()}
}

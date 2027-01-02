'use strict';
const fail = message => { throw new Error(message) };
// The one switch between reading with the recognition network (MolParser) and without it. qa/package.py own builds the page without: it
// sets this to false and leaves out the weights and the ONNX runtime. The structure built from the drawing is then the only reading.
const NETWORK=true;
let ready;
async function start(){
  const bytes = key => {
    const v = key==='read'||key==='write'?(typeof modelGraphs==='undefined'?undefined:modelGraphs[key]):assets[key];
    if(typeof v!=='string')fail('認識モデルを正しく読み込めませんでした。ページを再読み込みしてください。');
    const a = Uint8Array.fromBase64 ? Uint8Array.fromBase64(v) : Uint8Array.from(atob(v),s=>s.charCodeAt(0));
    return a;
  };
  let ort=null;
  if(NETWORK){const url=URL.createObjectURL(new Blob([bytes('ort')],{type:'text/javascript'}));
  ort=await import(url);
  URL.revokeObjectURL(url);
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={mjs:URL.createObjectURL(new Blob([new TextDecoder().decode(bytes('wasmMjs')).replace('(new URL("ort-wasm-simd-threaded.wasm",import.meta.url)).href','"ort-wasm-simd-threaded.wasm"')],{type:'text/javascript'}))};
  ort.env.wasm.wasmBinary=bytes('wasm')}
  // The two model graphs are compared with the released ONNX conversion (SHA-256), so a damaged or partly updated download is not used.
  const MODEL_SHA256={read:'d27dd6368f1b19dd0788f805207a07b4a05b1b8164a8d59cc949a9af162891a3',write:'5422d59d8d469bb75d99a46316bca108bf558bee562926b326da8093547400b9'};
  const session = async key=>{
    const b=bytes(key);
    if(crypto.subtle){const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(h!==MODEL_SHA256[key])fail('認識モデルを正しく読み込めませんでした。ページを再読み込みしてください。')}
    return ort.InferenceSession.create(b,{executionProviders:['wasm']});
  };
  const rd=await initRDKitModule({locateFile:()=>'data:application/wasm;base64,'+assets.rd});
  // Coordination bonds (N->Zn of a metalloporphyrin) are written by RDKit only in V3000 molfiles. The pages read V2000
  // blocks, so those are written as V2000 with bond type 9 (RDKit reads them back the same way).
  {const m=rd.get_mol('C'),P=Object.getPrototypeOf(m);m.delete();const own=P.get_molblock;
    // (RDKit.js chooses among the overloads of the method by the number of arguments, through its table)
   
    P.get_molblock=function(...a){const b=(own.overloadTable?.[a.length]||own).apply(this,a);return / V3000/.test(b.split('\n')[3]||'')&&typeof this.get_v2Kmolblock==='function'?this.get_v2Kmolblock(...a):b}
    const plain=P.get_molblock;P.get_molblock=function(...a){return singleWedge(plain.apply(this,a))}}
  if(!NETWORK)return {rd};
  const a=await session('read'), b=await session('write');
  return {rd,a,b,ort};
}
// RDKit may set the wedge of a sulfoxide or sulfinamide on its S=O, where no drawing shows it and the pages leave it out: the same sign
// on a single bond of that atom says the same (three bonds spread around it). Of the four bonds of a phosphate or sulfoximine the one
// across says the same, and the two beside it the opposite.
function singleWedge(block){
  if(!/^( *\d+ +\d+|[ \d]{6})  2  [16]/m.test(block)||!/V2000/.test(block))return block;const l=block.split('\n'),n=+l[3].slice(0,3),k=+l[3].slice(3,6),B=[];
  for(let i=0;i<k;i++){const x=l[4+n+i];B.push({i:4+n+i,a:+x.slice(0,3),b:+x.slice(3,6),o:+x.slice(6,9),s:+x.slice(9,12)})}
  const deg=a=>B.filter(q=>q.a===a||q.b===a).length,xy=a=>[+l[3+a].slice(0,10),+l[3+a].slice(10,20)];
  for(const w of B){if(w.o!==2||w.s!==1&&w.s!==6)continue;const own=B.filter(q=>q!==w&&(q.a===w.a||q.b===w.a));if(own.length!==2&&own.length!==3)continue;
    const c=xy(w.a),way=q=>{const p=xy(q.a===w.a?q.b:q.a);return Math.atan2(p[1]-c[1],p[0]-c[0])},dir=[w,...own].map(way).sort((x,y)=>x-y);if(dir.some((d,i)=>(i<own.length?dir[i+1]-d:dir[0]+2*Math.PI-d)>.98*Math.PI))continue;
    // (the bond to a group rather than the chain; none that carries a sign of its own)
    const free=own.filter(q=>q.o===1&&!q.s).map(q=>({q,far:q.a===w.a?q.b:q.a}));if(!free.length)continue;
    const sym=a=>l[3+a].slice(31,34).trim(),t=free.sort((x,y)=>(sym(x.far)==='C'?0:1)-(sym(y.far)==='C'?0:1)||deg(x.far)-deg(y.far))[0],f=v=>String(v).padStart(3),turned=own.length===3&&(dir.indexOf(way(t.q))-dir.indexOf(way(w)))%2!==0;
    l[t.q.i]=f(w.a)+f(t.far)+f(1)+f(turned?7-w.s:w.s)+l[t.q.i].slice(12);l[w.i]=l[w.i].slice(0,9)+f(0)+l[w.i].slice(12)}
  return l.join('\n')}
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
      const seen=withDrawnLabels(SEEN_LABELS,typeof lastTrace==='undefined'?null:lastTrace);
      return convert(rd,smi,seen,BRACKET?{...BRACKET,smi,seen}:null);
    }
    if(id<4)fail('認識できない記号が含まれます。');
    raw+=tokens[id];
    if(i%20===0){progress(i);await new Promise(r=>setTimeout(r,0))}
  }
  fail('構造を読み切れませんでした。分子を1つだけ切り抜いてください。');
}
// Repeat brackets in the traced drawing.
let bracketDigits=null,bracketWhy='';
// the digit (or the n, m or x of a repeat count) of a small mark, or null
function bracketDigit(t,s){
  const W=t.W;
  if(!bracketDigits){bracketDigits=[];const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d',{willReadFrequently:true});
    for(const font of ['80px Arial, "Liberation Sans", Helvetica, sans-serif','bold 80px Arial, "Liberation Sans", Helvetica, sans-serif'])for(const ch of '0123456789nmx'){
      ctx.fillStyle='#000';ctx.fillRect(0,0,160,160);ctx.fillStyle='#fff';ctx.font=font;ctx.textBaseline='top';ctx.fillText(ch,30,20);
      const d=ctx.getImageData(0,0,160,160).data,m=new Uint8Array(160*160);for(let i=0;i<m.length;i++)m[i]=d[i*4]>128?1:0;
      const v=letterVector(m,160,160);if(v)bracketDigits.push({ch,...v})}}
  const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const i=(s.y+y)*W+s.x+x;m[y*s.w+x]=s.number?+(t.dark[i]>110):(s.lab?t.weak:t.mask0)[i]}
  const q=letterVector(m,s.w,s.h);let best=[null,0];
  // 1 is the one narrow digit (its foot differs between fonts)
  if(q&&q.asp<.54)return '1';
  if(q)for(const d of bracketDigits){if(Math.abs(Math.log((q.asp+1e-3)/(d.asp+1e-3)))>.45)continue;let inter=0,uni=0;for(let i=0;i<q.v.length;i++){inter+=Math.min(q.v[i],d.v[i]);uni+=Math.max(q.v[i],d.v[i])}
    const sc=inter/(uni+1e-6);if(sc>best[1])best=[d.ch,sc]}
  // (a 1 with a foot is wider: a clear one only)
  if(best[1]>=(best[0]==='1'?.62:.5))return best[0];
  // (a small one whose bends have run together, or that is out of this ink: as its grey tones stand against each figure, one of them clearly the best)
  if(typeof scoreOf!=='function'||s.lab)return null;const [a,b]=Object.entries(scoreOf(t,s,'023456789')).sort((x,y)=>y[1]-x[1]);return a&&a[1]>=.7&&a[1]-(b?.[1]||0)>=.12?a[0]:null}
// rows of digit-sized marks, read from left to right: {row, text}
// (a digit may have been read as a letter: 3 as S, or been taken for an atom number and out of the ink)
function bracketRows(t){
  const overlap=(o,b)=>Math.min(Math.min(o.x+o.w,b.x+b.w)-Math.max(o.x,b.x),Math.min(o.y+o.h,b.y+b.h)-Math.max(o.y,b.y)),boxes=[...t.blobs.filter(b=>b.box&&b.len<4*b.thick).map(b=>b.box),...(t.numbers||[]).map(b=>({...b,number:true}))];
  const cap=t.cap,marks=[...boxes.filter((b,k)=>!boxes.slice(0,k).some(o=>overlap(o,b)>0)),...t.labels.filter(l=>l.boxes.length===1||l.boxes.length===2&&/^[tlI1]{2}$/.test(l.text)).flatMap(l=>l.boxes.map(b=>({...b,lab:l})))].filter(b=>b.h>=.3*cap&&b.h<=1.15*cap&&b.w<=.8*cap).sort((p,q)=>p.x-q.x);
  const next=p=>marks.find(q=>q!==p&&q.x>p.x&&q.x-(p.x+p.w)<.3*cap&&Math.min(p.y+p.h,q.y+q.h)-Math.max(p.y,q.y)>.6*Math.min(p.h,q.h)),rows=[];
  for(const m of marks){if(marks.some(p=>next(p)===m))continue;const row=[m];for(let q=next(m);q&&row.length<3;q=next(q))row.push(q);
    const d=row.map(b=>bracketDigit(t,b));
    // (the letter of the next atom right behind the count is none of its digits, )3N)
    while(d.length>1&&row[row.length-1].lab&&(!d[d.length-1]||/^[NHOC]$/.test(row[row.length-1].lab.text)&&row[row.length-1].h>1.15*row[0].h)){d.pop();row.pop()}
    if(d.every(Boolean))rows.push({row,text:d.join('')})}
  return rows}
// parentheses (or square brackets): a crossing of the traced lines with two free ends, one above and one below it, the three on a curve
// (tall: the greatest height, in letter heights)
function bracketMarks(t,inRow=()=>false,tall=3.5){
  const cap=t.cap,arm=tall>3.5?.8*tall:2,N=t.graph.nodes,adj=t.graph.adj,parens=[],done=new Set();
  // a free end reached from a crossing through bends only, within two letter heights
  const armEnd=(from,first)=>{let prev=from,cur=first,len=Math.hypot(N[cur].x-N[prev].x,N[cur].y-N[prev].y);
    while(adj[cur].size===2&&len<arm*cap){const nx=[...adj[cur]].find(v=>v!==prev);len+=Math.hypot(N[nx].x-N[cur].x,N[nx].y-N[cur].y);prev=cur;cur=nx}
    return adj[cur].size===1&&len<arm*cap?cur:-1};
  N.forEach((_,c)=>{if(adj[c].size<3||done.has(c)||inRow(N[c]))return;
    // the crossing: junction points close together
    const J=[c];for(let k=0;k<J.length;k++)for(const v of adj[J[k]])if(adj[v].size>=3&&!J.includes(v)&&Math.hypot(N[v].x-N[c].x,N[v].y-N[c].y)<.3*cap)J.push(v);
    J.forEach(v=>done.add(v));
    const C={x:J.reduce((q,v)=>q+N[v].x,0)/J.length,y:J.reduce((q,v)=>q+N[v].y,0)/J.length};
    const ends=[...new Set(J.flatMap(v=>[...adj[v]].filter(w=>!J.includes(w)).map(w=>armEnd(v,w))).filter(e=>e>=0))];
    for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){let P=N[ends[i]],Q=N[ends[j]];if(P.y>Q.y)[P,Q]=[Q,P];
      {const f=bracketFeet(t,P,Q);if(f)[P,Q]=f}
      const dx=Q.x-P.x,dy=Q.y-P.y,d=Math.hypot(dx,dy);if(d<.6*cap||d>tall*cap||Math.abs(dy)<2.5*Math.abs(dx)||C.y<=P.y||C.y>=Q.y||d>6*cap&&Math.min(C.y-P.y,Q.y-C.y)<.5*cap)continue;
      const off=C.x-(P.x+dx*(C.y-P.y)/dy);if(Math.abs(off)<.02*d||Math.abs(off)>.5*d||d>3.5*cap&&Math.abs(off)>.25*d)continue;
      parens.push({P,C,Q,d,close:off>0})}});
  return parens}
// The feet of an upright line P-Q that are too short for the thinned image: seen in the ink at both its ends, on one side only and the
// same at both. The places of their tips, or null
function bracketFeet(t,P,Q){
  const W=t.W,cap=t.cap,m=t.mask0,d=Q.y-P.y;if(d<1.6*cap||Math.abs(Q.x-P.x)>.06*d)return null;
  const run=(x,y)=>{x=Math.round(x);y=Math.round(y);for(const o of [0,1,-1,2,-2])if(m[y*W+x+o]){let a=x+o,b=a;while(m[y*W+a-1])a--;while(m[y*W+b+1])b++;return [a,b]}return null};
  const foot=(e,dir)=>{const s=run(e.x+(e===P?1:-1)*(Q.x-P.x)*.35*cap/d,e.y+dir*.35*cap);if(!s||s[1]-s[0]>.4*cap)return null;let a=s[0],b=s[1];
    for(let y=Math.round(e.y-.2*cap);y<=e.y+.2*cap;y++)for(let x=s[0];x<=s[1];x++)if(m[y*W+x]){const r=run(x,y);a=Math.min(a,r[0]);b=Math.max(b,r[1])}
    const l=s[0]-a,r=b-s[1],w=s[1]-s[0]+1;return Math.max(l,r)>=Math.max(.6*w,.08*cap)&&Math.min(l,r)<.3*w&&Math.max(l,r)<.8*cap?(r>l?b:a)-(s[0]+s[1])/2:null};
  const u=foot(P,1),v=foot(Q,-1);return u&&v&&u*v>0&&Math.abs(u-v)<.15*cap?[{...P,x:P.x+u},{...Q,x:Q.x+v}]:null}
// The line that a parenthesis crosses belongs to a chain, and is not the hyphen after it, (2R,6E)-5
function onChain(t,p){
  const N=t.graph.nodes,A=t.graph.adj;
  return N.some((a,i)=>[...A[i]].some(j=>{if(j<i)return false;const b=N[j],l=Math.hypot(b.x-a.x,b.y-a.y)||1,f=((p.C.x-a.x)*(b.x-a.x)+(p.C.y-a.y)*(b.y-a.y))/l/l,x=a.x+(b.x-a.x)*Math.max(0,Math.min(1,f)),y=a.y+(b.y-a.y)*Math.max(0,Math.min(1,f));
    if(Math.abs(x-p.C.x)>.35*p.d||y<p.P.y||y>p.Q.y||Math.abs(b.x-a.x)<.3*p.d)return false;const seen=new Set([i]),st=[i];while(st.length&&seen.size<9)for(const w of A[st.pop()])if(!seen.has(w)){seen.add(w);st.push(w)}return [...seen].filter(w=>Math.abs(N[w].x-p.C.x)>.25*p.d).length>2}))}
// Parentheses that cross no bond: one of a pair stands beside the chain where that turns up or down inside the bracket. A curve of its
// own with two free ends, one above the other
function loneParens(t){
  const N=t.graph.nodes,A=t.graph.adj,W=t.W,cap=t.cap,out=[],ink=(x,y)=>x>=0&&x<W&&t.mask0[y*W+x];
  N.forEach((p,i)=>{if(A[i].size!==1)return;let prev=i,cur=[...A[i]][0],n=1;while(A[cur].size===2&&n++<12){const nx=[...A[cur]].find(v=>v!==prev);prev=cur;cur=nx}if(A[cur].size!==1||cur<i)return;
    let P=p,Q=N[cur];if(P.y>Q.y)[P,Q]=[Q,P];const dx=Q.x-P.x,d=Math.hypot(dx,Q.y-P.y);if(d<.6*cap||d>6*cap||Q.y-P.y<2.5*Math.abs(dx))return;
    // (its middle, from the ink at half its height)
    const y=Math.round((P.y+Q.y)/2),e=P.x+dx/2;let c=null;for(let x=Math.round(e-.4*d);x<=e+.4*d;x++)if(ink(x,y)){let z=x;while(ink(z+1,y))z++;const m=(x+z)/2;if(z-x<.25*d&&(c===null||Math.abs(m-e)<Math.abs(c-e)))c=m;x=z}
    if(c===null||Math.abs(c-e)<.04*d||Math.abs(c-e)>.35*d)return;out.push({P,C:{x:c,y},Q,d,close:c>e,lone:true})});
  // (or one in small print that was read as the letter I or l: its middle stands off the line between its ends, a quarter of the way less so)
  for(const l of t.labels||[]){if(l.boxes.length!==1||!/^[Il1]$/.test(l.text)||!t.weak)continue;const b=l.boxes[0],d=b.h;if(b.w>.45*d||b.w<.12*d||d<.6*cap)continue;
    const at=u=>{const y=Math.round(b.y+u*(b.h-1));let n=0,m=0;for(let x=b.x-1;x<=b.x+b.w;x++)if(t.weak[y*W+x]){n++;m+=x}return n?m/n:null},v=[.04,.27,.5,.73,.96].map(at);if(v.includes(null))continue;
    const e=(v[0]+v[4])/2,off=v[2]-e,q=((v[1]+v[3])/2-e)/off;if(Math.abs(off)<.05*d||Math.abs(v[4]-v[0])>.12*d||q<.5||q>1.1)continue;
    out.push({P:{x:v[0],y:b.y},C:{x:v[2],y:b.y+b.h/2},Q:{x:v[4],y:b.y+b.h},d,close:off>0,lone:true,lab:l})}
  return out}
// Tall square brackets, however many bonds they cross, none or several: an upright line with a short level foot at either end, both to one side
function squareBrackets(t){
  const N=t.graph.nodes,A=t.graph.adj,cap=t.cap,out=[];
  const foot=(k,from)=>{for(const f of A[k])if(f!==from&&A[f].size===1&&Math.abs(N[f].y-N[k].y)<.35*Math.abs(N[f].x-N[k].x)&&Math.abs(N[f].x-N[k].x)<2.5*cap&&Math.abs(N[f].x-N[k].x)>.15*cap)return f;return -1};
  N.forEach((K,k)=>{if(A[k].size!==2)return;const p=foot(k,-1);if(p<0)return;let prev=p,cur=k;const cross=[];
    for(;;){const w=[...A[cur]].filter(v=>v!==prev&&N[v].y>N[cur].y&&Math.abs(N[v].x-N[cur].x)<Math.max(.05*cap,.2*(N[v].y-N[cur].y))&&Math.abs(N[v].x-K.x)<.15*cap+.02*(N[v].y-K.y)).sort((v,w)=>Math.abs(N[v].x-K.x)-Math.abs(N[w].x-K.x))[0];if(w===undefined)break;prev=cur;cur=w;if(A[w].size>2&&!(N[w].y-cross.at(-1)<.4*cap))cross.push(N[w].y)}
    const d=N[cur].y-K.y,q=foot(cur,prev);if(d<4*cap||A[cur].size!==2||q<0||(N[p].x-K.x)*(N[q].x-N[cur].x)<0)return;
    out.push({P:N[p],C:{x:(K.x+N[cur].x)/2,y:(K.y+N[cur].y)/2},Q:N[q],d,close:N[p].x<K.x,shape:'square',cross})});
  return out}
// The square brackets of the pairs that stand level round a ligand or a unit, where the two do not cross one bond each (known: those found with one)
function bracketFrames(t,known=[]){
  const near=.5*t.cap,all=[...known.filter(p=>p.shape==='square'),...squareBrackets(t).filter(p=>!known.some(q=>Math.abs(q.C.x-p.C.x)<near&&q.d>.8*p.d))],n=p=>p.cross?.length??1,out=new Set();
  for(const a of all)for(const b of all)if(!a.close&&b.close&&a.C.x<b.C.x&&Math.abs(a.P.y-b.P.y)<near&&Math.abs(a.Q.y-b.Q.y)<near&&n(a)+n(b)>0&&(n(a)!==1||n(b)!==1))out.add(a).add(b);
  return [...out]}
// (two tall ones round a whole unit are crossed at different heights: their middles are level)
const bracketPair=(a,b,cap)=>!(a.C.x>=b.C.x||Math.min(Math.abs(a.C.y-b.C.y),a.d>6*cap?Math.abs(a.P.y+a.Q.y-b.P.y-b.Q.y)/2:Infinity)>.8*cap||a.d>1.6*b.d||b.d>1.6*a.d);
const bracketCount=(row,b,cap)=>{const rx=row[0].x,ry=row.reduce((s,q)=>s+q.y+q.h/2,0)/row.length;const far=b.d>6*cap,x=far?Math.max(b.Q.x,b.shape==='square'?b.C.x:0):b.C.x;return !(rx-x<-.3*cap||rx-x>(far?1.6:.9)*cap||ry<b.C.y||ry>b.Q.y+.9*cap)};
// The drawing without the given brackets and marks (counts): they are erased from the line image (the chain is drawn through),
// and the lines are traced again. Null when a bracket is not crossed by one line.
function bracketErase(t,parens,row){
  const W=t.W,H=t.H,cap=t.cap;
  // erase each parenthesis; the chain goes on between the two places where it enters and leaves the erased box
  const m=Uint8Array.from(t.mask),ink=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&m[y*W+x]===1,boxes=[];
  const gone=new Set(row.map(s=>s.lab).filter(Boolean));
  for(const s of row){boxes.push([s.x-1,s.y-1,s.x+s.w,s.y+s.h]);for(let y=Math.max(0,s.y-1);y<=Math.min(H-1,s.y+s.h);y++)for(let x=Math.max(0,s.x-1);x<=Math.min(W-1,s.x+s.w);x++)m[y*W+x]=0}
  for(const {P,C,Q,d,close,shape,lone,cross=[C.y]} of parens){const out=shape==='square'?.04*d:.2*d;
    const px=Math.max(2,Math.round(.1*cap)),py=Math.max(3,Math.round(.2*cap));
    // (the curve bulges beyond the crossing)
    let x0=Math.max(0,Math.floor(Math.min(P.x,C.x,Q.x)-(close?0:out))-px),x1=Math.min(W-1,Math.ceil(Math.max(P.x,C.x,Q.x)+(close?out:0))+px);const y0=Math.max(0,Math.floor(P.y)-py),y1=Math.min(H-1,Math.ceil(Q.y)+py);
    // (the feet of a square one in a thick line reach a little farther than their middle line)
    for(const e of [P,Q])for(let n=0;n<.15*cap;n++){const y=Math.round(e.y),x=close?x0-1:x1+1;if(![-2,-1,0,1,2].some(o=>ink(x,y+o)))break;if(close)x0--;else x1++}
    // (a tall one round a whole unit: only its own line is taken out, row by row, where it runs by itself. The bond it crosses stays)
    // (a square one: its line stands behind its two feet, which are taken out as well)
    const back=shape==='square'?C.x:null;
    const alone=()=>{const wide=.3*cap,rows=[];for(let y=y0;y<=y1;y++){const v=(y-P.y)/(Q.y-P.y),w=(C.y-P.y)/(Q.y-P.y),e=back!==null?back:P.x+(Q.x-P.x)*v+(C.x-P.x-(Q.x-P.x)*w)*v*(1-v)/(w*(1-w));let best=null;
        for(let x=Math.max(0,Math.round(e-.09*d));x<=Math.min(W-1,e+.09*d);x++)if(ink(x,y)){let z=x;while(ink(z+1,y))z++;const c=(x+z)/2;if(z-x<wide&&(!best||Math.abs(c-e)<Math.abs(best.c-e)))best={c,x,z,y};x=z}
        if(best&&best.x>e-.09*d)rows.push(best)}
      // (where the bond runs through it the ink is wider than the bracket by itself: that stays, and the bond with it)
      const own=rows.map(r=>r.z-r.x).sort((p,q)=>p-q)[rows.length>>1];
      for(const {x:a,z,y} of rows){if(cross.some(c=>Math.abs(y-c)<.3*cap)&&z-a>1.4*own+1)continue;for(let x=a-2;x<=z+2;x++)if(x>=0&&x<W)m[y*W+x]=0;boxes.push([a-2,y,z+2,y])}
      if(back!==null)for(const e of [P,Q]){const u=Math.max(0,Math.floor(Math.min(e.x,back)-px)),v=Math.min(W-1,Math.ceil(Math.max(e.x,back)+px)),t=Math.max(0,Math.floor(e.y-px)),b=Math.min(H-1,Math.ceil(e.y+px));
        for(let y=t;y<=b;y++)for(let x=u;x<=v;x++)m[y*W+x]=0;boxes.push([u,t,v,b])}};
    if(d>6*cap&&(shape==='round'||shape==='square')){alone();continue}
    // (one that crosses nothing is a mark of its own: it alone is taken out)
    if(lone){const y=Math.round(C.y),st=[];for(let x=Math.round(C.x-.12*d);x<=C.x+.12*d;x++)if(ink(x,y))st.push([x,y]);
      while(st.length){const [x,y]=st.pop();if(!ink(x,y))continue;if(x<x0-2||x>x1+2||y<y0-2||y>y1+2)return null;m[y*W+x]=0;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++)st.push([x+a,y+b])}
      boxes.push([x0,y0,x1,y1]);continue}
    const ring=[];for(let x=x0-1;x<=x1+1;x++)ring.push([x,y0-1]);for(let y=y0;y<=y1+1;y++)ring.push([x1+1,y]);for(let x=x1;x>=x0-1;x--)ring.push([x,y1+1]);for(let y=y1;y>=y0;y--)ring.push([x0-1,y]);
    const on=ring.map(([x,y])=>ink(x,y)),runs=[];
    const start=on.indexOf(false);if(start<0)return null;
    for(let k=1,cur=null;k<=ring.length;k++){const i=(start+k)%ring.length;if(on[i]){if(!cur){cur=[];runs.push(cur)}cur.push(ring[i])}else cur=null}
    // (a letter right at the bracket, H[NH...: its short bond is hidden there and goes to the edge of the letter)
    if(runs.length===1){const right=runs[0].reduce((s,q)=>s+q[0],0)/runs[0].length>C.x,l=t.labels.filter(l=>!gone.has(l)).flatMap(l=>l.boxes).filter(q=>q.y<C.y&&q.y+q.h>C.y&&(right?q.x+q.w<C.x&&C.x-q.x-q.w<.8*cap:q.x>C.x&&q.x-C.x<.8*cap));
      // (or one a little below or above the crossing, towards which the bond slants)
      const L=l.length?l:(()=>{const r=runs[0],y=r.reduce((s,q)=>s+q[1],0)/r.length,d=Math.sign(C.y-y);return t.labels.filter(l=>!gone.has(l)).flatMap(l=>l.boxes).filter(q=>(right?q.x+q.w<C.x&&C.x-q.x-q.w<.6*cap:q.x>C.x&&q.x-C.x<.6*cap)&&(d>0?q.y>=C.y&&q.y-C.y<.25*cap:d<0&&q.y+q.h<=C.y&&C.y-q.y-q.h<.25*cap))})();
      if(L.length===1)runs.push([[Math.round(right?Math.min(x0-1,L[0].x+L[0].w+1):Math.max(x1+1,L[0].x-1)),Math.round(Math.max(L[0].y+.15*L[0].h,Math.min(L[0].y+.85*L[0].h,C.y)))]])}
    // (a letter above or below the crossing: the bond ends free inside the erased box, on the other side of the bracket)
    if(runs.length===1&&t.graph){const right=runs[0].reduce((s,q)=>s+q[0],0)/runs[0].length>C.x,N=t.graph.nodes,e=N.filter((n,i)=>t.graph.adj[i].size===1&&n!==P&&n!==Q&&(right?C.x-n.x:n.x-C.x)>.1*cap&&n.x>=x0&&n.x<=x1&&n.y>=y0&&n.y<=y1&&Math.hypot(n.x-C.x,n.y-C.y)<.8*cap&&!row.some(s=>n.x>=s.x-2&&n.x<=s.x+s.w+2&&n.y>=s.y-2&&n.y<=s.y+s.h+2));
      if(e.length===1)runs.push([[Math.round(e[0].x),Math.round(e[0].y)]])}
    // (other lines of the drawing run through that place, a C=O right beside the bracket: only its own line is taken out, too)
    if(runs.length>2&&shape==='round'){alone();continue}
    if(runs.length!==2)return (bracketWhy='crossing '+runs.length+' '+[x0,y0,x1,y1]+' '+JSON.stringify(runs.map(r=>[r[0],r.length])),null);
    const [u,v]=runs.map(r=>[r.reduce((s,p)=>s+p[0],0)/r.length,r.reduce((s,p)=>s+p[1],0)/r.length]),len=Math.hypot(v[0]-u[0],v[1]-u[1])||1;
    // the line width, from the length of each cut across the line (a cut along a vertical side is longer by 1/cos)
    const wide=r=>r.length*(r[0][0]===r[r.length-1][0]?Math.abs(v[0]-u[0]):Math.abs(v[1]-u[1]))/len,lw=Math.max(0,Math.min(Math.round(.1*cap),Math.round((Math.min(...runs.filter(r=>r.length>1).map(wide),cap)-1)/2)));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)m[y*W+x]=0;
    const n=Math.ceil(Math.hypot(v[0]-u[0],v[1]-u[1]))*2;
    for(let k=0;k<=n;k++){const x=Math.round(u[0]+(v[0]-u[0])*k/n),y=Math.round(u[1]+(v[1]-u[1])*k/n);
      for(let dy=-lw;dy<=lw;dy++)for(let dx=-lw;dx<=lw;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<W&&Y<H)m[Y*W+X]=1}}
    boxes.push([x0,y0,x1,y1]);
  }
  // specks left at the tips
  {const M=components(m,W,H),u=Math.max(W,H)/300;for(let i=0;i<W*H;i++)if(M.lab[i]&&M.stats[M.lab[i]].area<4*u*u)m[i]=0}
  const inBox=(x,y)=>boxes.some(([x0,y0,x1,y1])=>x>=x0&&x<=x1&&y>=y0&&y<=y1);
  // (the fainter and the darker ink without the brackets as well: a bond they cross is no wave and no row of dashes)
  const clear=(v,to)=>{if(!v)return v;const o=v.slice();for(const [x0,y0,x1,y1] of boxes)for(let y=Math.max(0,Math.floor(y0));y<=Math.min(H-1,y1);y++)for(let x=Math.max(0,Math.floor(x0));x<=Math.min(W-1,x1);x++){const i=y*W+x;o[i]=to(m[i],v[i])}return o};
  const inks=t.weak?{weak:clear(t.weak,q=>q),strong:clear(t.strong,q=>q),dark:clear(t.dark,(q,v)=>q?v:0)}:{};
  return {...t,...inks,parens:parens.reduce((s,p)=>s+p.d,0)/(parens.length||1),mask:m,mask0:m,graph:strokeGraph(thinImage(m,W,H),W,H,cap),blobs:t.blobs.filter(bl=>!inBox(bl.x,bl.y)),labels:t.labels.filter(l=>!gone.has(l))};
}
// The drawing without a pair of repeat brackets and their count, for a count known beforehand.
// null unless one row of digits reads the count and stands at the foot of the closing parenthesis.
function bracketTrace(t,count){
  if(t?.raw)t=t.raw;
  if(!t||!t.graph||!t.blobs||!t.mask0)return null;
  const cap=t.cap,rows=bracketRows(t).filter(r=>r.text===String(count));
  if(rows.length!==1)return (bracketWhy='digits '+bracketRows(t).map(r=>r.text).join(','),null);
  const row=rows[0].row,parens=bracketMarks(t,q=>row.some(s=>q.x>=s.x-2&&q.x<=s.x+s.w+2&&q.y>=s.y-2&&q.y<=s.y+s.h+2));
  const open=parens.filter(p=>!p.close),close=parens.filter(p=>p.close);
  if(open.length!==1||close.length!==1)return (bracketWhy='parens '+open.length+' '+close.length+' '+JSON.stringify(parens.map(p=>[p.P,p.C,p.Q].map(q=>[Math.round(q.x),Math.round(q.y)]))),null);
  const a=open[0],b=close[0];
  if(!bracketPair(a,b,cap))return (bracketWhy='pair',null);
  if(!bracketCount(row,b,cap))return (bracketWhy='count place',null);
  return bracketErase(t,[a,b],row);
}
// The bow of a bracket in the line image: 1 for a curve or a straight upright line with short feet, 0 for two straight arms
// that meet at the crossing (two methyl groups of a chain atom are no bracket).
function bracketShape(t,p){
  const W=t.W,{P,C,Q,d}=p,at=y=>{y=Math.round(y);const x0=Math.round(Math.min(P.x,C.x,Q.x)-.12*d),x1=Math.round(Math.max(P.x,C.x,Q.x)+.12*d);let runs=[],cur=null;
    for(let x=Math.max(0,x0);x<=Math.min(W-1,x1);x++){if(t.mask0[y*W+x]){if(!cur){cur=[x,x];runs.push(cur)}cur[1]=x}else cur=null}
    // (the mark nearest to the curve through the three points: a count may stand close by)
    const v=(y-P.y)/(Q.y-P.y),w=(C.y-P.y)/(Q.y-P.y),e=P.x+(Q.x-P.x)*v+(C.x-P.x-(Q.x-P.x)*w)*v*(1-v)/(w*(1-w)),mid=r=>(r[0]+r[1])/2,r=runs.sort((p,q)=>Math.abs(mid(p)-e)-Math.abs(mid(q)-e))[0];
    return r&&r[1]-r[0]<.25*d?mid(r):null};
  const pts=[];for(let u=.06;u<=.941;u+=.04){const y=P.y+(Q.y-P.y)*u,x=at(y);if(x!==null&&Math.abs(y-C.y)>.1*d)pts.push([u,x,y])}
  if(pts.length<8)return null;
  // straight and upright: a square bracket (its feet are the free ends)
  const mean=pts.reduce((s,q)=>s+q[1],0)/pts.length,foot=p.close?mean-(P.x+Q.x)/2:(P.x+Q.x)/2-mean;
  if(pts.every(q=>Math.abs(q[1]-mean)<.03*d)&&foot>.04*d)return 'square';
  // an arc (its middle and the points at a quarter lie on one parabola), against two straight arms
  const line=(f)=>{let A=0,B=0,D=0,E=0,F=0;for(const [,x,y] of pts){const g=f(y),n=1;A+=g*g;B+=g;D+=n;E+=g*x;F+=x}const det=A*D-B*B;if(Math.abs(det)<1e-9)return 1e9;const a=(E*D-B*F)/det,b=(A*F-B*E)/det;return Math.sqrt(pts.reduce((s,[,x,y])=>s+(x-a*f(y)-b)**2,0)/pts.length)};
  const my=(P.y+Q.y)/2,arc=line(y=>((y-my)/d)**2),arms=line(y=>Math.abs(y-C.y)/d);
  // (two methyl groups open to 120 degrees or less; a flatter pair of arms is told from an arc by its bend)
  const off=Math.abs(C.x-(P.x+(Q.x-P.x)*(C.y-P.y)/(Q.y-P.y)));return arc<.03*d&&off<.24*d&&arc<1.6*arms?'round':null}
// All repeat brackets of the drawing, taken out of it: the trace without them, with .brk = [{open, close, square, label}] and
// .raw = the trace before. The trace itself when there are none, or when one of them cannot be taken out.
function readBrackets(t){
  if(!t||!t.graph||!t.blobs||!t.mask0||t.brk)return t;
  try{const cap=t.cap,parens=[];
    // (one crossing, one bracket: the tallest of those that end at the arms of the bond as well)
    for(const p of bracketMarks(t,undefined,20)){p.shape=bracketShape(t,p);if(!p.shape)continue;
      const i=parens.findIndex(q=>q.C.x===p.C.x&&q.C.y===p.C.y);if(i<0)parens.push(p);else if(p.d>parens[i].d)parens[i]=p}
    // (its partner crosses no bond where the chain turns up or down between the two: as high as the one that does, level with it)
    if(parens.some(p=>p.shape==='round'))for(const a of loneParens(t)){a.shape=a.lab?'round':bracketShape(t,a);if(a.shape!=='round')continue;const fits=p=>p.close!==a.close&&!p.lone&&p.shape==='round'&&(a.close?bracketPair(p,a,cap):bracketPair(a,p,cap))&&Math.abs(p.d-a.d)<(a.lab?.2:.15)*p.d&&Math.abs(p.P.y-a.P.y)<.15*p.d,x=p=>Math.abs(p.C.x-a.C.x);
      const o=parens.filter(fits).sort((p,q)=>x(p)-x(q))[0];if(o&&onChain(t,o)&&!parens.some(p=>p!==o&&p.close===a.close&&!p.lone&&x(o)>Math.abs(p.C.x-o.C.x)&&(a.close?bracketPair(o,p,cap):bracketPair(p,o,cap))))parens.push(a)}
    // (a pair round a ligand or a unit, with its number: the one crosses several bonds, or the other none)
    for(const p of bracketFrames(t,parens))if(!parens.includes(p))parens.push(p);
    // (one square bracket alone, without a count, both its feet clear: its partner was cut away. The chain that it crosses stays)
    if(parens.length===1&&parens[0].shape==='square'&&(({P,C,Q,d,close})=>[P,Q].every(e=>(close?C.x-e.x:e.x-C.x)>.08*d))(parens[0])&&!parens[0].cross&&onChain(t,parens[0])&&!t.labels.some(l=>/^([1-9]\d*|[a-z])$/.test(l.text)&&bracketCount(l.boxes,parens[0],cap))&&!bracketRows(t).some(r=>bracketCount(r.row,parens[0],cap))){const x=bracketErase(t,parens,[]);return x?{...x,arrows:true}:t}
    if(parens.length<2)return t;
    const used=new Set(),brk=[],marks=parens.filter(p=>p.lab).map(p=>({...p.lab.boxes[0],lab:p.lab})),rows=bracketRows(marks.length?{...t,labels:t.labels.filter(l=>!marks.some(m=>m.lab===l))}:t);
    for(const a of parens.filter(p=>!p.close).sort((p,q)=>q.C.x-p.C.x)){
      // (no drawing opens with [ and closes with ): one of the two square, both are)
      const all=parens.filter(p=>p.close&&!used.has(p)&&bracketPair(a,p,cap)).sort((p,q)=>p.C.x-q.C.x),b=all.find(p=>p.shape===a.shape)||all[0];if(!b)continue;
      let label='',hit=rows.filter(r=>bracketCount(r.row,b,cap)&&/^([1-9]\d*|[nmx])$/.test(r.text));if(hit.length>1){const own=hit.filter(r=>!r.row.some(q=>/^[A-Z]/.test(q.lab?.text||'')));if(own.length)hit=own}
      const word=t.labels.filter(l=>/^[nmxyzkpq]$/.test(l.text)&&bracketCount(l.boxes,b,cap));
      if(word.length===1){label=word[0].text;marks.push(...word[0].boxes.map(q=>({...q,lab:word[0]})))}else if(hit.length===1&&hit[0].text!=='11'){label=hit[0].text;marks.push(...hit[0].row)}
      // (an n in thin print: only its two stems are in the dark ink; the fainter ink joins them into one mark that reads as an n)
      else{const F=components(t.weak,t.W,t.H),n=[];F.stats.forEach((s,k)=>{if(!k||!s||s.h<.35*cap||s.h>1.05*cap||s.w<.3*cap||s.w>.9*cap||!bracketCount([s],b,cap))return;const m=new Uint8Array(s.w*s.h);for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)m[y*s.w+x]=F.lab[(s.y+y)*t.W+s.x+x]===k?1:0;
          const [ch,v]=readLetter(m,s.w,s.h);if(ch==='n'&&v>=.55)n.push(s)});
        if(n.length===1){label='n';marks.push({x:n[0].x,y:n[0].y,w:n[0].w,h:n[0].h})}else if(hit.length===1){label=hit[0].text;marks.push(...hit[0].row)}}
      if(!label&&(a.cross||b.cross))return t;
      used.add(a);used.add(b);brk.push({open:a,close:b,square:a.shape==='square'||b.shape==='square',label})}
    // (what is left over and far shorter than the pairs is a primed number or a serif, no bracket)
    const low=.7*Math.min(...[...used].map(p=>p.d));
    if(!brk.length||parens.some(p=>!used.has(p)&&p.d>=low))return t;
    const x=bracketErase(t,[...used],marks);return x?{...x,brk,raw:t}:t}catch{return t}}
// The brackets as part of a structure laid on the drawing: at = the place of each atom in the drawing. For each pair the atoms
// inside, and where the two bonds are crossed. Null when a bracket does not cross exactly one bond.
function bracketsOn(info,at,t){
  const out=[],n=info.atoms.length;if(!t?.brk||!at)return null;
  // (the two atoms of a triple bond have no corner of their own in the drawing: they stand at the thirds of the line)
  at=[...at];{const by=(v,w)=>info.bonds.filter(b=>b.atoms.includes(v)).map(b=>b.atoms[0]===v?b.atoms[1]:b.atoms[0]).filter(x=>x!==w);
    for(const {atoms:[p,q],bo} of info.bonds)if(bo===3&&!at[p]&&!at[q]){const a=by(p,q),b=by(q,p);if(a.length!==1||b.length!==1||!at[a[0]]||!at[b[0]])continue;
      const A=at[a[0]],B=at[b[0]],on=f=>[A[0]+(B[0]-A[0])*f,A[1]+(B[1]-A[1])*f];at[p]=on(1/3);at[q]=on(2/3)}}
  const ls=info.bonds.filter(b=>at[b.atoms[0]]&&at[b.atoms[1]]).map(b=>Math.hypot(at[b.atoms[0]][0]-at[b.atoms[1]][0],at[b.atoms[0]][1]-at[b.atoms[1]][1])).sort((p,q)=>p-q),L=ls[ls.length>>1];if(!L)return null;
  const cut=p=>{const hit=[];for(const b of info.bonds){const [i,j]=b.atoms,A=at[i],B=at[j];if(!A||!B)continue;
      const u=(p.C.x-A[0])*(B[0]-A[0])+(p.C.y-A[1])*(B[1]-A[1]),l2=(B[0]-A[0])**2+(B[1]-A[1])**2,f=u/(l2||1),x=A[0]+(B[0]-A[0])*f,y=A[1]+(B[1]-A[1])*f;
      if(f>.02&&f<.98&&Math.hypot(x-p.C.x,y-p.C.y)<.15*L)hit.push({b,f,x,y})}
    return hit.length===1&&(hit[0].b.bo??1)===1?hit[0]:null};
  // (one beside the chain: the one bond, but for the one its partner crosses, that leaves the space between the two at its top or foot)
  const beside=(p,o,c)=>{if(!c)return null;const x0=Math.min(p.C.x,o.C.x),x1=Math.max(p.C.x,o.C.x),y0=Math.min(p.P.y,o.P.y),y1=Math.max(p.Q.y,o.Q.y),within=q=>q[0]>x0&&q[0]<x1&&q[1]>y0&&q[1]<y1,hit=[];
    for(const b of info.bonds){if(b===c.b)continue;const [i,j]=b.atoms,A=at[i],B=at[j];if(!A||!B||within(A)===within(B))continue;const O=within(A)?B:A,y=O[1]<=y0?y0:O[1]>=y1?y1:null;if(y===null)return null;
      const f=(y-A[1])/(B[1]-A[1]),x=A[0]+(B[0]-A[0])*f;hit.push({b,f,x,y,side:(p.C.x-x)/L})}
    return hit.length===1&&(hit[0].b.bo??1)===1?hit[0]:null};
  // (one that several bonds cross, or none: the atoms between the two, and no bond that leaves them in any other place)
  const frame=k=>{const y0=Math.min(k.open.P.y,k.close.P.y),y1=Math.max(k.open.Q.y,k.close.Q.y),is=at.map(p=>p?p[0]>k.open.C.x&&p[0]<k.close.C.x&&p[1]>y0&&p[1]<y1:null);
    for(let go=true;go;){go=false;for(const {atoms:[i,j]} of info.bonds)for(const [v,w] of [[i,j],[j,i]])if(is[v]===null&&is[w]!==null){is[v]=is[w];go=true}}
    const all=[],sides=[k.open,k.close].map(p=>{const hit=[];for(const b of info.bonds){const [i,j]=b.atoms;if(!is[i]===!is[j])continue;const v=is[i]?i:j,o=is[i]?j:i,A=at[v],B=at[o];if(!A||!B||(A[0]-p.C.x)*(B[0]-p.C.x)>0)continue;const f=(p.C.x-A[0])/((B[0]-A[0])||1);hit.push({inner:v,outer:o,f,y:A[1]+(B[1]-A[1])*f})}
      all.push(...hit);let h=hit[0];if(!h){const v=at.map((q,i)=>i).filter(i=>is[i]&&at[i]).sort((a,b)=>Math.abs(at[a][0]-p.C.x)-Math.abs(at[b][0]-p.C.x))[0];if(v===undefined)return null;h={inner:v,side:(p.C.x-at[v][0])/L,y:at[v][1]}}
      return {inner:h.inner,...(h.outer===undefined?{side:h.side}:{outer:h.outer,f:h.f}),up:(h.y-p.P.y)/L,down:(p.Q.y-h.y)/L}});
    if(sides.includes(null)||all.length!==[k.open,k.close].reduce((s,p)=>s+(p.cross?.length??1),0)||info.bonds.filter(b=>!is[b.atoms[0]]!==!is[b.atoms[1]]).length!==all.length)return null;
    return {atoms:is.flatMap((v,i)=>v?[i]:[]),label:k.label,numeric:/^\d+$/.test(k.label),square:k.square,frame:sides,n:all.length,drawn:true}};
  for(const k of t.brk){if(k.open.cross||k.close.cross){const f=frame(k);if(!f)return null;out.push(f);continue}
    const c=[k.open.lone?null:cut(k.open),k.close.lone?null:cut(k.close)];if(k.open.lone)c[0]=beside(k.open,k.close,c[1]);if(k.close.lone)c[1]=beside(k.close,k.open,c[0]);if(!c[0]||!c[1]||c[0].b===c[1].b)return null;
    const nb=Array.from({length:n},()=>[]);for(const b of info.bonds)if(b!==c[0].b&&b!==c[1].b){nb[b.atoms[0]].push(b.atoms[1]);nb[b.atoms[1]].push(b.atoms[0])}
    const from=v=>{const s=new Set([v]),q=[v];while(q.length)for(const w of nb[q.pop()])if(!s.has(w)){s.add(w);q.push(w)}return s};
    // the end inside: right of the opening bracket, left of the closing one
    // (a bond nearly level with the bracket: the part that holds one end of each)
    let found=null;for(const p of c[0].b.atoms){const s=from(p),q=c[1].b.atoms.filter(v=>s.has(v)),o=c[0].b.atoms.find(v=>v!==p);if(q.length!==1||s.has(o))continue;
      const xs=[...s].map(v=>at[v]).filter(Boolean),mid=xs.filter(q=>q[0]>k.open.C.x-.2*L&&q[0]<k.close.C.x+.2*L).length;if(!found||mid/xs.length>found.r)found={s,p,q:q[0],r:mid/xs.length}}
    if(!found||found.r<.5)return null;
    const tie=(c,p,k)=>({inner:p,outer:c.b.atoms.find(v=>v!==p),f:c.b.atoms[0]===p?c.f:1-c.f,up:(c.y-k.P.y)/L,down:(k.Q.y-c.y)/L,...(c.side?{side:c.side}:{})});
    out.push({atoms:[...found.s].sort((p,q)=>p-q),label:k.label,numeric:/^\d+$/.test(k.label),square:k.square,ties:[tie(c[0],found.p,k.open),tie(c[1],found.q,k.close)],drawn:true})}
  return out.length?{...out[0],atom:out[0].atoms[0],also:out.slice(1)}:null}
// every bracket of a style; the atoms in one, and the bonds [index, inner atom, outer atom] that it crosses
const bracketList=b=>b?[b,...(b.also||[])]:[],bracketAtoms=b=>b.atoms||[b.atom];
function bracketTies(b,bonds){const s=new Set(bracketAtoms(b));return bonds.flatMap(([p,q],i)=>s.has(p)&&!s.has(q)?[[i,p,q]]:s.has(q)&&!s.has(p)?[[i,q,p]]:[])}
// A chain atom in repeat brackets, (CH2)13 or (CH2)n, is kept as drawn: the atom once, with the bracket and its label in the
// outputs. b: {smi, at, len, label} from expandLabels. Returns the bracket for the outputs: the atom index, the label, and for
// a number the SMILES with the atom written out that many times (the option to expand).
function bracketOf(info,b){
  const no=()=>fail('括弧の繰り返し単位を確認できませんでした。構造式だけを切り抜いてください。');
  const k=[...b.smi.slice(0,b.at).matchAll(/\[[^\]]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|\*/g)].length,A=info.atoms[k],nb=info.bonds.filter(x=>x.atoms.includes(k));
  // a CH2 between two single bonds, outside rings
  if(!A||(A.z??6)!==6||A.chg||(A.impHs??0)!==2||nb.length!==2||nb.some(x=>(x.bo??1)!==1))no();
  const [p,q]=nb.map(x=>x.atoms[0]===k?x.atoms[1]:x.atoms[0]),seen=new Set([p,k]),st=[p];
  while(st.length){const v=st.pop();for(const x of info.bonds)if(x.atoms.includes(v)){const w=x.atoms[0]===v?x.atoms[1]:x.atoms[0];if(!seen.has(w)){seen.add(w);st.push(w)}}}
  if(seen.has(q))no();
  const numeric=/^\d+$/.test(b.label);
  return {atom:k,label:b.label,numeric,expanded:numeric?b.smi.slice(0,b.at)+'C'.repeat(+b.label)+b.smi.slice(b.at+b.len):null,seen:b.seen||[]};
}
// Whether the drawing confirms a bracket with a number: the number is read beside the closing bracket, and the structure
// with the bracketed atom written once lies on every line of the drawing after the brackets are erased.
// The drawing, with its parentheses and count erased, must hold the structure exactly: no atom missing or left over
function bracketDrawn(r,t){
  bracketWhy='';const t2=bracketTrace(t,+r.style.bracket.label);if(!t2)return false;
  if([bracketMarks(t,undefined,6)].flat().some(p=>bracketShape(t,p)==='square'))r.style.bracket.square=true;
  let pose=null;try{pose=tracedPose(r,t2)}catch{}
  if(!pose||poseGhosts||poseExtra||pose.core&&pose.core!==r.core){bracketWhy='pose '+(pose?'':poseWhy);return false}
  // the height of the brackets, in bond lengths of the drawing
  try{const L=bondLength(t2);if(L>0)r.style.bracket.size=Math.max(.45,Math.min(1.4,t2.parens/L))}catch{}
  return true;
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
// charges that need no sign in the drawing: isocyanides R-[N+]#[C-] and nitro groups (written NC and NO2), as a set of atom indexes
function impliedCharges(info){
  const d=degrees(info),z=i=>info.atoms[i].z??6,pair=new Set();
  for(const {atoms:[p,q],bo} of info.bonds)if(bo===3)for(const [n,c] of [[p,q],[q,p]])
    if(z(n)===7&&info.atoms[n].chg===1&&d[n]===2&&z(c)===6&&info.atoms[c].chg===-1&&d[c]===1){pair.add(n);pair.add(c)}
  // carbon monoxide on a metal, written CO
  for(const {atoms:[p,q],bo} of info.bonds)if(bo===3)for(const [c,o] of [[p,q],[q,p]])
    if(z(c)===6&&info.atoms[c].chg===-1&&d[c]===2&&z(o)===8&&info.atoms[o].chg===1&&d[o]===1){pair.add(c);pair.add(o)}
  // azides R-N=[N+]=[N-] and diazo groups C=[N+]=[N-], written N3 and N2
  for(const {atoms:[p,q],bo} of info.bonds)if(bo===2)for(const [n,e] of [[p,q],[q,p]])
    if(z(n)===7&&info.atoms[n].chg===1&&d[n]===2&&!info.atoms[n].impHs&&z(e)===7&&info.atoms[e].chg===-1&&d[e]===1){pair.add(n);pair.add(e)}
  // nitro groups R-[N+](=O)[O-]
  for(let n=0;n<info.atoms.length;n++){
    if(z(n)!==7||info.atoms[n].chg!==1||d[n]!==3)continue;
    const os=info.bonds.filter(b=>b.atoms.includes(n)).map(b=>({o:b.atoms[0]===n?b.atoms[1]:b.atoms[0],bo:b.bo??1}))
      .filter(({o})=>z(o)===8&&d[o]===1);
    const minus=os.find(x=>x.bo===1&&info.atoms[x.o].chg===-1),dbl=os.find(x=>x.bo===2&&!info.atoms[x.o].chg);
    if(minus&&dbl){pair.add(n);pair.add(minus.o)}
  }
  // a sulfoxide drawn with one bond to its O and no signs (found when the structure was built from the drawing)
  // (an N with four bonds to carbon and no H, no + anywhere in the drawing)
  if(typeof lastTrace!=='undefined'&&lastTrace?.built?.plainN)info.atoms.forEach((x,i)=>{if(x.z===7&&x.chg===1&&!x.impHs&&info.bonds.filter(b=>b.atoms.includes(i)).reduce((s,b)=>s+(b.bo===4?1.5:b.bo??1),0)>=4)pair.add(i)});
  if(typeof lastTrace!=='undefined'&&lastTrace?.built?.plainSO)for(const {atoms:[p,q],bo} of info.bonds)if((bo??1)===1)for(const [n,o] of [[p,q],[q,p]])
    if(z(n)===16&&info.atoms[n].chg===1&&d[n]===3&&z(o)===8&&info.atoms[o].chg===-1&&d[o]===1){pair.add(n);pair.add(o)}
  // N bound to B (a B–N donor bond): an N⁺ with four bonds and no H, and a B⁻ with four; the charge follows from the bonds
  // drawn. A quaternary ammonium without a B neighbour still needs its sign in the drawing.
  const order=n=>info.bonds.filter(b=>b.atoms.includes(n)).reduce((x,b)=>x+(b.bo===4?1.5:b.bo??1),0),
    nb=n=>info.bonds.filter(b=>b.atoms.includes(n)).map(b=>b.atoms[0]===n?b.atoms[1]:b.atoms[0]);
  for(let n=0;n<info.atoms.length;n++){const a=info.atoms[n];if(a.impHs||a.isotope||order(n)!==4)continue;
    if(z(n)===7&&a.chg===1&&nb(n).some(m=>z(m)===5)||z(n)===5&&a.chg===-1&&nb(n).some(m=>z(m)===7))pair.add(n)}
  // a cyclopentadienyl ring bonded to a metal as a whole, and the metal
  const cp=haptoCarbons(info);if(cp.length){for(const i of cp)pair.add(i);if(info.atoms.reduce((s,a)=>s+(a.chg||0),0)===0)info.atoms.forEach((a,i)=>{if(a.chg>0&&COMPLEX_Z.includes(a.z))pair.add(i)})}
  return pair;
}
// The carbons with a minus in rings of five whose middle is bonded to a metal (No tied to the ring)
function haptoCarbons(info){if(!info.atoms.some(a=>a.z===102))return [];
  const nb=i=>info.bonds.filter(b=>b.bo!==17&&b.atoms.includes(i)).map(b=>b.atoms[0]===i?b.atoms[1]:b.atoms[0]),tied=info.bonds.filter(b=>b.bo===17&&b.atoms.some(i=>info.atoms[i].z===102)).map(b=>b.atoms.find(i=>info.atoms[i].z!==102));
  return info.atoms.map((a,i)=>i).filter(i=>{const a=info.atoms[i];if((a.z??6)!==6||a.chg!==-1)return false;
    const go=(q)=>{for(const w of nb(q[q.length-1])){if(q.length===5&&w===i)return q.some(v=>tied.includes(v));if(q.length<5&&!q.includes(w)&&(info.atoms[w].z??6)===6&&go([...q,w]))return true}return false};return go([i])})}
// Charge signs drawn in the image: + or - in a circle, a small + after a letter, a small - beside the top of a letter.
// Returns {plus,minus} (counts), or null without a reading of the drawing.
function drawnSigns(t){
  if(!t||!t.weak||!t.blobs)return null;
  const W=t.W,H=t.H,cap=t.cap,px=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&t.weak[y*W+x]===1;
  const ink=(x,y)=>{x=Math.round(x);y=Math.round(y);return px(x,y)||px(x+1,y)||px(x-1,y)||px(x,y+1)||px(x,y-1)};
  // share of ink along the row (dx=1) or the column (dx=0) through (cx,cy), r to each side
  const arm=(cx,cy,dx,r)=>{let n=0,k=0;for(let d=-r;d<=r;d++){k++;if(ink(cx+dx*d,cy+(1-dx)*d))n++}return n/k};
  // (a minus beside the electrons drawn about an atom, read with them)
  // (nor a sign read with its letter, O- and N+)
  const found=t.labels.flatMap(l=>[l.dotSign&&[l.dotSign,-1],l.sign&&[l.sign.box,l.sign.s,l.sign.n],l.plus&&[l.plus,1]].filter(Boolean)).map(([b,s,n=1])=>({x:b.x+b.w/2,y:b.y+b.h/2,s,n})).filter((p,i,all)=>!all.slice(0,i).some(q=>q.s===p.s&&Math.hypot(q.x-p.x,q.y-p.y)<.3*cap)),far=(x,y)=>found.every(s=>Math.hypot(s.x-x,s.y-y)>.6*cap);
  const boxes=[...t.labels.filter(l=>l.boxes.length===1&&/^[OoQ0D]$/.test(l.text)).map(l=>l.boxes[0]),...t.blobs.map(b=>b.box).filter(Boolean)];
  // a ring with a sign inside: ink at the middle of each side, none in the corners, and + or - through the centre
  for(const b of boxes){
    if(b.w<.55*cap||b.w>1.8*cap||b.w<.8*b.h||b.h<.8*b.w)continue;
    const cx=b.x+b.w/2,cy=b.y+b.h/2,e=Math.max(2,Math.round(.12*b.w));
    const side=(x,y,dx,dy)=>{for(let k=0;k<=e;k++)if(ink(x+dx*k,y+dy*k))return true;return false};
    if(!side(b.x,cy,1,0)||!side(b.x+b.w-1,cy,-1,0)||!side(cx,b.y,0,1)||!side(cx,b.y+b.h-1,0,-1))continue;
    const h=arm(cx,cy,1,Math.round(.18*b.w)),v=arm(cx,cy,0,Math.round(.25*b.h));
    // white between the sign and the ring, on the diagonals (within a tenth of the ring: the sign may be blurred)
    const white=(x,y)=>{const q=Math.max(1,Math.round(.07*b.w));for(let i=-q;i<=q;i++)for(let j=-q;j<=q;j++)if(!px(Math.round(x)+i,Math.round(y)+j))return true;return false};
    const quarters=[[.3,.3],[.7,.3],[.3,.7],[.7,.7]].every(([u,w])=>white(b.x+u*b.w,b.y+w*b.h));
    const ringAt=k=>{const c=Math.cos(k*Math.PI/18)/2,q=Math.sin(k*Math.PI/18)/2;return [.86,.92,.98].some(f=>px(Math.round(cx+c*f*b.w),Math.round(cy+q*f*b.h)))};
    const plusIn=h>.85&&v>.75&&quarters&&[...Array(36).keys()].every(ringAt);
    // (lines that meet beside the ring may run through its corners: then it must be round all the way, with four white quarters)
    if(!plusIn&&[[.06,.06],[.94,.06],[.06,.94],[.94,.94]].some(([u,v])=>ink(b.x+u*b.w,b.y+v*b.h))&&[...Array(36).keys()].filter(k=>{const c=Math.cos(k*Math.PI/18)/2,q=Math.sin(k*Math.PI/18)/2;return [.86,.92,.98].some(f=>px(Math.round(cx+c*f*b.w),Math.round(cy+q*f*b.h)))&&!px(Math.round(cx+c*.62*b.w),Math.round(cy+q*.62*b.h))}).length<35)continue;
    if(!plusIn&&[[.3,.3],[.7,.3],[.3,.7],[.7,.7]].some(([u,w])=>ink(b.x+u*b.w,b.y+w*b.h)))continue;
    // (a bare + of this size has ink at the middle of each side too, but no ring between them)
    if([4,5,13,14,22,23,31,32].filter(ringAt).length<4)continue;
    if(h>.85&&far(cx,cy))found.push({x:cx,y:cy,s:v>.75?1:v<.5?-1:0,ring:true});
  }
  // (a + anywhere, whether its turn has come or not)
  const plusSeen=()=>found.some(f=>f.s>0)||t.blobs.some(({box:b})=>b&&b.w>=.25*cap&&b.w<=.87*cap&&b.w>=.75*b.h&&b.h>=.75*b.w&&arm(b.x+b.w/2,b.y+b.h/2,1,Math.round(.4*b.w))>.9&&arm(b.x+b.w/2,b.y+b.h/2,0,Math.round(.4*b.h))>.9&&![[.2,.2],[.8,.2],[.2,.8],[.8,.8]].some(([u,v])=>px(Math.round(b.x+u*b.w),Math.round(b.y+v*b.h))));
  let C=null;
  for(const bl of t.blobs){const b=bl.box;if(!b)continue;const cx=b.x+b.w/2,cy=b.y+b.h/2;if(!far(cx,cy))continue;
    // a bare +: both arms from edge to edge, the four quarters empty
    // (in a skeleton without a single letter their size is not known: up to a tenth of the picture)
    // (the first dash of a hashed bond, widened by the blur: four or more dashes go on from it in a straight row, close behind each other)
    if(b.w<.5*cap&&(()=>{const near=t.blobs.filter(o=>o!==bl&&o.box&&o.len<cap).map(o=>({o,d:Math.hypot(o.x-bl.x,o.y-bl.y)})).filter(q=>q.d<2*cap).sort((p,q)=>p.d-q.d);
      return near.length&&near.slice(0,2).some(({o:n,d})=>{if(d>.5*cap)return false;const ux=(n.x-bl.x)/d,uy=(n.y-bl.y)/d;let last=0,k=0;for(const {o} of near){const s=(o.x-bl.x)*ux+(o.y-bl.y)*uy;if(Math.abs((o.x-bl.x)*uy-(o.y-bl.y)*ux)<.12*cap&&s>last&&s-last<.5*cap&&(o.len<1.3*o.thick||Math.abs(o.ux*ux+o.uy*uy)<.5)){k++;last=s}}return k>=4})})())continue;
    // (the charge of a whole complex, beside its bracket, may be as large as a letter)
    const beside=()=>{C??=components(t.weak,W,H);return C.stats.some((q,i)=>i&&(isBracket(C,q,i,b.x,cy,t)||isBracket(C,q,i,b.x-.9*cap,cy,t)))};
    if(b.w>=.25*cap&&(b.w<=.87*cap||!t.labels.length&&b.w<.1*Math.max(W,H)||b.w<1.2*cap&&beside())&&b.w>=.75*b.h&&b.h>=.75*b.w){
      if(arm(cx,cy,1,Math.round(.4*b.w))>.9&&arm(cx,cy,0,Math.round(.4*b.h))>.9&&![[.2,.2],[.8,.2],[.2,.8],[.8,.8]].some(([u,v])=>px(Math.round(b.x+u*b.w),Math.round(b.y+v*b.h))))found.push({x:cx,y:cy,s:1,w:b.w});
      continue}
    // a bare -: a short level dash right of the top of a letter, with no letter after it (a hyphen) and no dash near it (a hashed bond)
    if(Math.abs(bl.ux)<.97||b.h>.25*cap||b.w<.18*cap||b.w>.7*cap&&!(b.w<1.2*cap&&beside())||b.w<1.5*b.h)continue;
    const letters=t.labels.flatMap(l=>l.boxes);
    // (behind the lowered number of a group, BF3-: beside the top of its letter)
    const tops=letters.concat(t.labels.flatMap(({boxes:q,text})=>{const e=q[q.length-1],a=q[q.length-2];return q.length>2&&q.length===text?.length&&/[A-Za-z][2-6]$/.test(text)&&e.h<.8*a.h&&e.x+e.w>b.x-.5*cap?[{...a,w:Math.max(a.w,e.x+e.w-a.x)}]:[]}));
    if(!tops.some(q=>q.h>=.7*cap&&b.x>=q.x+q.w-.1*cap&&b.x-(q.x+q.w)<.45*cap&&cy<q.y+.3*q.h&&cy>q.y-.4*cap)
      // (or left of the top of a carboxylate written backwards, -OOC, or of a lone O)
      // (or over or under the middle of the letter of a lone element, in a drawing with a +: B in a ring, whose sides the bonds take)
      &&!(t.labels.some(l=>l.boxes.length===1&&/^[BNPCOS]$/.test(l.text)&&(q=>Math.abs(cx-q.x-q.w/2)<.25*q.w&&Math.min(Math.abs(cy-q.y),Math.abs(cy-q.y-q.h))<cap&&(cy<q.y||cy>q.y+q.h))(l.boxes[0]))&&plusSeen())
      // (or right behind the bracket of a complex, ]-)
      &&!beside()
      &&!t.labels.some(l=>/^(OOC|O2C|OC|O|S)$/.test(l.text)&&(q=>q.x>=b.x+b.w-.1*cap&&q.x-(b.x+b.w)<.45*cap&&cy<q.y+.3*q.h&&cy>q.y-.4*cap)(l.boxes[0])))continue;
    if(letters.some(q=>q.x>=b.x+b.w-.1*cap&&q.x-(b.x+b.w)<.35*cap&&q.y<cy&&q.y+q.h>cy))continue;
    if(t.blobs.some(o=>o!==bl&&o.box&&Math.abs(o.ux)>.9&&o.len>1.5*o.thick&&Math.hypot(o.x-bl.x,o.y-bl.y)<1.2*cap))continue;
    found.push({x:cx,y:cy,s:-1});
  }
  // (the sign of a letter that the edge of the picture cuts off, H+ over a reaction arrow, belongs to no atom of the structure)
  const cut=(found.length?components(t.weak,W,H).stats:[]).filter(b=>b&&(b.x<=1||b.x+b.w>=W-1)&&b.w<.6*cap&&b.h>.6*cap&&b.h<1.5*cap),kept=found.filter(s=>!cut.some(b=>s.x>b.x&&s.x-b.x-b.w<.9*cap&&s.y<b.y+.45*b.h&&s.y>b.y-.5*cap));found.splice(0,found.length,...kept);
  // (nor the + of a proton written by itself, H+, with no line and no letter of the structure close to it: the sign stands nearest to that H)
  const alone=found.some(s=>s.s>0)?t.labels.filter(l=>l.text==='H'&&l.boxes?.length===1&&!t.labels.some(o=>o!==l&&o.boxes?.some(b=>boxToBox(b,l.boxes[0])<.6*cap))&&!(t.graph?.nodes||[]).some((p,v)=>t.graph.adj[v].size&&(p.lab===l||p.kind==='pt'&&toBox(l.boxes[0],p)<.2*cap))):[];
  if(alone.length)found.splice(0,found.length,...found.filter(s=>!(s.s>0&&alone.some(l=>(b=>s.x>b.x+b.w&&s.x-b.x-b.w<.9*cap&&s.y<b.y+.45*b.h&&s.y>b.y-.5*cap&&!t.labels.some(o=>o!==l&&o.boxes?.some(q=>toBox(q,s)<toBox(b,s))))(l.boxes[0])))));
  if(found.some(s=>!s.s))return null;
  // (n: how many charges a sign stands for, the two of 2-)
  const count=k=>found.filter(q=>q.s*k>0).reduce((a,q)=>a+(q.n||1),0);return {plus:count(1),minus:count(-1),found};
}
// centres of complexes whose charge is written once for the whole ion
// (calcium, or any alkaline earth metal: open shells counted there by the toolkit are no radicals)
const isMetalZ=z=>z>2&&z<5||z>10&&z<14||z>18&&z<32||z>36&&z<51||z>54&&z<84||z>86;
const isEarth=z=>[3,4,11,12,13,19,20,37,38,49,55,56,81,82,83,105].includes(z);
const COMPLEX_Z=[14,32,50,3,4,11,12,13,19,21,22,23,24,25,26,27,28,29,30,31,37,38,40,41,42,43,44,45,46,47,48,49,55,56,57,58,60,62,63,64,65,66,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,90,92,104];
// The charge written once beside the bracket of a complex, ]2+: the only sign of the drawing with the number before it; 0 for none
// Whether the mark b (the i-th of C) is the bracket at the upper right of a complex, its right side just before x at the height y: an upright line, or one with a
// long arm along the top
function isBracket(C,b,i,x,y,t){const cap=t.cap;if(!b||b.x+b.w>x+.05*cap||x-b.x-b.w>=1.2*cap||b.h<=1.2*cap||y>=b.y+.6*b.h||y<b.y-cap)return false;if(b.h>1.2*b.w)return b.area<.5*b.w*b.h;
  if(b.area>.25*b.w*b.h)return false;const e=Math.max(2,Math.round(.2*cap));let side=0;for(let v=0;v<b.h;v++)for(let u=1;u<=e;u++)if(C.lab[(b.y+v)*t.W+b.x+b.w-u]===i){side++;break}return side>.95*b.h}
// The signs of a drawing that do not stand right behind the name of a counterion (PF6, BArF)
const signsApart=t=>(drawnSigns(t)?.found||[]).filter(s=>!t.labels.some(l=>ANION(l.text)&&(b=>s.x>b.x&&s.x<b.x+b.w+t.cap&&s.y<b.y+b.h&&s.y>b.y-.8*t.cap)(l.boxes[l.boxes.length-1])));
function bracketCharge(info,t){
  if(!info.atoms.some(a=>a.z===103||COMPLEX_Z.includes(a.z)))return 0;const f=signsApart(t);if(f.length!==1)return 0;const s=f[0],cap=t.cap,round=t.labels.find(l=>s.ring&&l.boxes.length===1&&(b=>s.x>b.x&&s.x<b.x+b.w&&s.y>b.y&&s.y<b.y+b.h)(l.boxes[0])),x0=round?round.boxes[0].x:s.x-(s.ring?.55:.2)*cap;
  // (a ringed sign right beside the letters of a metal is its charge)
  if(s.ring&&t.labels.some(l=>l!==round&&TRACE_METAL.test(l.text)&&l.boxes.some(b=>toBox(b,s)<1.8*cap))&&!t.labels.some(l=>l!==round&&!TRACE_METAL.test(l.text)&&l.boxes.some(b=>toBox(b,s)<.8*cap)))return s.s;
  if(t.labels.some(l=>l!==round&&l.boxes.some(b=>Math.hypot(Math.max(b.x-s.x,0,s.x-b.x-b.w),Math.max(b.y-s.y,0,s.y-b.y-b.h))<.5*cap&&!/^[2-4lI]$/.test(l.text))))return 0;
  const C=components(t.weak,t.W,t.H),before=(p,w0,w1,h0,h1)=>C.stats.findIndex((b,i)=>i&&b&&b.x+b.w<=p+.05*cap&&p-b.x-b.w<cap&&b.w>w0*cap&&b.w<w1*cap&&b.h>h0*cap&&b.h<h1*cap&&s.y>b.y-.5*cap&&s.y<b.y+b.h+.1*cap);
  // (a number of one or two digits, 2 or 12: read from the sign to the left)
  let n='',p=x0;while(n.length<2){const k=before(p,.12,.95,.45,1.25);if(k<1)break;const b=C.stats[k],m=new Uint8Array(b.w*b.h);for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)m[y*b.w+x]=C.lab[(b.y+y)*t.W+b.x+x]===k?1:0;
    const net=letterNet(m,b.w,b.h),[ch,v]=/^\d$/.test(net[0])&&net[1]>.95?net:readDigit(m,b.w,b.h);if(!/\d/.test(ch)||v<=.6||b.w<=.25*cap&&ch!=='1')break;n=ch+n;p=b.x}
  // (the bracket: an upright line at least as tall as a letter before them)
  return C.stats.some((b,i)=>i&&isBracket(C,b,i,p,s.y,t))?(+n||1)*s.s:0}
// A complex drawn without signs on its atoms: the net charge is written once outside a bracket (]+). The formal charges stay in
// the data (Charge of each atom), the labels carry no sign, and the bracket, the net sign and a counterion are set where they are
// drawn. Returns null, or {net, lines, sign, ion}: the last three in the coordinates of the traced picture, when found.
// (an ion pair about a metal, ⁺Li and N⁻, Cu²⁺ and two O⁻: every charged atom has its own sign in the drawing, with its number)
function pairDrawn(ch,t){const s=t&&drawnSigns(t),q=ch.filter(Boolean),own=v=>v.sort((x,y)=>x-y).join();return !!s&&q.some(c=>c>0)&&q.some(c=>c<0)&&(q.every(c=>Math.abs(c)===1)?s.plus===q.filter(c=>c>0).length&&s.minus===q.filter(c=>c<0).length:own(s.found.map(f=>f.s))===own(q.slice()))}
function overallCharge(info,t,ions=''){
  const ch=info.atoms.map(a=>a.chg||0),net=ch.reduce((x,y)=>x+y,0);
  // (a metal bonded to the middle of a ring: the brackets of its drawing are kept, the charge stays at the metal when it has none)
  const hub=info.atoms.some(a=>a.z===102);if(!hub&&!ions&&pairDrawn(ch,t))return null;
  const whole=!hub&&net&&bracketCharge(info,t)===net;
  if(!hub&&!whole&&(!info.atoms.some(a=>COMPLEX_Z.includes(a.z)&&a.chg)||ch.filter(Boolean).length<=Math.abs(net)&&!info.atoms.some(a=>a.z===104)))return null;
  const out={net},s=net?drawnSigns(t):null,sign=s?.found?.filter(q=>q.s===Math.sign(net));if(!sign||sign.length!==1)return out;
  const cap=t.cap,p=sign[0];out.sign=[p.x,p.y];
  // the bracket: a separate stroke of level and upright lines (a corner, or a bracket with both feet) just before the sign
  const C=components(t.mask,t.W,t.H);let best=null;
  // (as thick as its own line, a little more than usual in a bold drawing)
  const edge0=q=>Math.max(2,Math.round(.16*cap),Math.min(Math.round(.22*cap),Math.ceil(q.area/(q.h+2*q.w))+2));
  for(let k=1;k<C.stats.length;k++){const q=C.stats[k];if(!q||q.h<.6*cap||q.w<.15*cap||q.x+q.w>p.x||p.x-q.x-q.w>(Math.abs(net)>9?3.5:Math.abs(net)>1?2.6:1.5)*cap||p.y<q.y-.8*cap||p.y>q.y+.5*q.h)continue;
    const e=edge0(q),on=(x,y)=>x>=0&&y>=0&&x<t.W&&y<t.H&&C.lab[y*t.W+x]===k;let ink=0,side=0;
    const top=[],bot=[],right=[];for(let x=q.x;x<q.x+q.w;x++){let a=false,b=false;for(let d=0;d<e;d++){a=a||on(x,q.y+d);b=b||on(x,q.y+q.h-1-d)}top.push(a);bot.push(b)}
    for(let y=q.y;y<q.y+q.h;y++){let a=false;for(let d=0;d<e;d++)a=a||on(q.x+q.w-1-d,y);right.push(a)}
    for(let y=q.y;y<q.y+q.h;y++)for(let x=q.x;x<q.x+q.w;x++)if(on(x,y)){ink++;if(y<q.y+e||y>=q.y+q.h-e||x>=q.x+q.w-e)side++}
    const full=v=>v.filter(Boolean).length>.9*v.length;if(!full(right)||!full(top)||side<.97*ink)continue;
    const w=ink/(q.w+q.h+(full(bot)?q.w:0))/2,x1=q.x+q.w-w,y0=q.y+w,y1=q.y+q.h,lines=[[q.x,y0,x1,y0],[x1,y0,x1,full(bot)?y1-w:y1]];if(full(bot))lines.push([x1,y1-w,q.x,y1-w]);
    if(!best||q.x+q.w>best.r)best={r:q.x+q.w,lines}}
  if(best)out.lines=best.lines;else if(hub)return null;
  // the left bracket of the pair: as tall as the right one, open to the right
  if(best?.lines.length===3){const [r]=best.lines,y1=best.lines[2][1];
    for(let k=1;k<C.stats.length;k++){const q=C.stats[k];if(!q||q.x+q.w>=r[0]||q.w>.35*q.h||Math.abs(q.y-r[1])>.25*cap||Math.abs(q.y+q.h-y1)>.25*cap)continue;
      const e=edge0(q);let edge=0,ink=0;for(let y=q.y;y<q.y+q.h;y++)for(let x=q.x;x<q.x+q.w;x++)if(C.lab[y*t.W+x]===k){ink++;if(x<q.x+e||y<q.y+e||y>=q.y+q.h-e)edge++}
      if(edge<.97*ink||ink<.8*q.h)continue;out.lines=best.lines.concat([[q.x+q.w,r[1],q.x,r[1]],[q.x,r[1],q.x,y1],[q.x,y1,q.x+q.w,y1]]);break}}
  // one counterion with its own sign: where that sign stands, on the line of the letters before it
  if(ions&&!ions.includes('.')){const m=s.found.filter(q=>q.s===-Math.sign(net));if(m.length===1){const b=t.labels.flatMap(l=>l.boxes).filter(b=>b.h>.7*cap&&b.x<m[0].x&&(m[0].x-b.x-b.w>-.2*cap)&&(m[0].x-b.x<3*cap||b.w>3*cap)&&m[0].y>b.y-.5*cap&&m[0].y<b.y+b.h).sort((x,y)=>y.x-x.x)[0];
    if(b)out.ion=[m[0].x,b.y+b.h/2]}
    // (its sign read with its letters: where its first letter stands)
    if(!out.ion){const l=t.labels.filter(l=>ANION(l.text));if(l.length===1){const b=l[0].boxes[0];out.first=[b.x+b.w/2,b.y+b.h/2]}}}
  return out;
}
// Formal charges are kept only when the drawing shows them: as many + and - signs as charged atoms (single charges),
// with or without the charges of nitro and isocyanide groups, which are also written without signs
// (ions: the counterions written after the structure, "[Br-].[Br-]"; their signs may be drawn too, or be read as
// part of their labels)
function chargesDrawn(info,t,ions=''){
  const ch=info.atoms.map((a,i)=>[a.chg||0,i]).filter(x=>x[0]);
  {const net=ch.reduce((x,[c])=>x+c,0);if(!ions&&net&&t&&bracketCharge(info,t)===net)return true}
  // (arrows to a boron: only the charge of the whole is drawn, the signs of the borate and of the atoms that give it their pairs are not)
  if(t?.boronArrows&&!ions&&info.atoms.some(a=>a.z===5&&a.chg===-1)){const s=drawnSigns(t),net=ch.reduce((x,[c])=>x+c,0);if(s&&s.plus===Math.max(net,0)&&s.minus===Math.max(-net,0))return true}
  // (N, P or S with an arrow to its O: neither sign of the pair is drawn)
  if(t?.oxideArrows&&!ions){const s=drawnSigns(t),k=t.oxideArrows,p=ch.filter(x=>x[0]>0).length,m=ch.filter(x=>x[0]<0).length;if(s&&s.plus===p-k&&s.minus===m-k&&info.atoms.filter(a=>a.z===8&&a.chg===-1).length>=k)return true}
  const io=ions?ions.split('.'):[],ip=io.filter(x=>x.includes('+')).length,im=io.length-ip;
  // (trifluoroborates written with their metal, BF3K: no sign is drawn)
  if(ip&&!im&&t?.labels?.filter(l=>l.loose).length===ip&&ch.length===ip&&ch.every(([c,i])=>c===-1&&info.atoms[i].z===5)){const s=drawnSigns(t);if(!s||!s.plus&&!s.minus)return true}
  // (the charge of a complex with its number, ]2+, and its counterions, their signs with them or read with their labels)
  {const net=ch.reduce((x,[c])=>x+c,0);if(ions&&Math.abs(net)>1&&net+ip-im===0&&t&&bracketCharge(info,t)===net)return true}
  // a complex about Si, Ge, Sn or a metal (formal charges at the centre and its N, the sign written once outside the
  // bracket, ]+): its net charge and the counterions written beside it are the signs drawn
  if(info.atoms.some(a=>a.z===102||COMPLEX_Z.includes(a.z)&&a.chg)){
    const s=drawnSigns(t),net=ch.reduce((x,[c])=>x+c,0);
    // (the signs of the counterions may be read with their labels, BArF-)
    const fits=(n,own,more)=>n>=own&&n<=own+more;
    // (the number before the sign, 2+: written once for the metal or the whole)
    if(s&&info.atoms.some(a=>a.z===102))return fits(s.plus,net>0?1:0,ip)&&fits(s.minus,net<0?1:0,im);
    // (or an ion pair, each of its atoms with its own sign)
    if(!io.length&&pairDrawn(ch.map(x=>x[0]),t))return true;
    return !!s&&(net+ip-im===0||!io.length&&info.atoms.some(a=>a.z===104))&&fits(s.plus,Math.max(net,0),ip)&&fits(s.minus,Math.max(-net,0),im)}
  if(ch.some(([c])=>Math.abs(c)!==1))return false;
  // (a cation N=C-M beside its counterion, both written without a sign)
  if(t?.unsigned&&io.length&&ch.every(([c,i])=>c===1&&info.atoms[i].z===7)&&ch.length===im-ip)return true;
  const s=drawnSigns(t);if(!s)return false;
  const implied=impliedCharges(info),count=list=>[list.filter(x=>x[0]>0).length,list.filter(x=>x[0]<0).length];
  // (two like N+, only one of them with its + drawn: the other was found bare when the structure was built)
  {const k=t?.built?.plainN||0,[p,m]=count(ch);if(k&&s.plus&&!io.length&&!m&&!s.minus&&p-k===s.plus&&ch.every(([,i])=>info.atoms[i].z===7))return true}
  // (atoms drawn without their sign, found when the structure was built: an N-oxide, OH2 or NH3 on a bond, CO2 at its end)
  {const o=t?.built?.oxides,[p,m]=count(ch);if(o&&o[0]+o[1]&&!io.length&&p-o[0]===s.plus&&m-o[1]===s.minus)return true}
  return [ch,ch.filter(x=>!implied.has(x[1]))].some(l=>{const [p,m]=count(l);return l.length>0&&(p===s.plus&&m===s.minus||io.length&&p+ip===s.plus&&m+im===s.minus)});
}
// R-C#N written as R-[N+]#[C-]: the C and N of each nitrile change places
// (mark: the atom of a repeat bracket, written as C and returned with its position in the new SMILES)
function toIsocyanides(rd,mol,info,mark=-1){
  const block=mol.get_molblock().split('\n'),swap=nitriles(info);
  for(const [c,n] of swap){block[4+c]=block[4+c].slice(0,31)+'N  '+block[4+c].slice(34);block[4+n]=block[4+n].slice(0,31)+'C  '+block[4+n].slice(34)}
  if(mark>=0)block[4+mark]=block[4+mark].slice(0,60)+'999'+block[4+mark].slice(63);
  const chg='M  CHG'+String(2*swap.length).padStart(3)+swap.map(([c,n])=>String(c+1).padStart(4)+'   1'+String(n+1).padStart(4)+'  -1').join('');
  block.splice(block.indexOf('M  END'),0,chg);
  let m;try{m=rd.get_mol(block.join('\n'));if(!m||!m.is_valid())return null;const smi=m.get_smiles();if(mark<0)return smi;
    const at=smi.indexOf('[CH2:999]');return at<0?null:{smi:smi.slice(0,at)+'C'+smi.slice(at+9),at}}finally{m?.delete()}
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
// Label text as CDXML runs: the t of t-Bu (and i-, s-, n-) in italics (ACS style), the rest as a formula with subscript digits.
// raised: the numbers of R1, OR2 set above the line in the drawing (see indexHeights) are written as superscripts.
function raisedAt(text,raised){
  const m=raised&&/(R|^FG|(?<![A-Za-z])P(?=[1-9]$)|OP(?=[1-9]$)|^P(?=[1-9](?:O|S|N|HN|NH)$)|(?<=^[OS]?)(?:P[gG]|Ar)(?=[1-9]$))([1-9]\d?(?:[a-d](?![a-z]))?)(?!\d)/.exec(text);if(!m)return -1;
  const up=raised.get(text)??(/^([NPB]R[23]|R[23][NPB])$/.test(text)?false:raised.get(m[1].slice(-2)==='OP'?'P'+m[2]:m[1]+m[2])??raised.get(''));
  return up?m.index+m[1].length:-1;
}
// (raised digits and primes as plain ones: C²′ is written C2' with its number set high, and so in a molfile)
// (and a raised capital, R\u1d3a and R\u1d40: the letters that have a raised form)
const UP_LETTERS='A\u1d2cB\u1d2eC\ua7f2D\u1d30E\u1d31F\ua7f3G\u1d33H\u1d34L\u1d38M\u1d39N\u1d3aP\u1d3eT\u1d40W\u1d42c\u1d9c',UP_SET=UP_LETTERS.replace(/[A-Za-z]/g,''),upLetter=c=>UP_LETTERS[UP_LETTERS.indexOf(c)+1],plainLetter=c=>UP_LETTERS[UP_LETTERS.indexOf(c)-1];
const plainDigits=x=>x.replace(new RegExp('['+UP_SET+']','g'),plainLetter).replace(/[\u00b9\u00b2\u00b3\u2074-\u2079]/g,c=>'\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079'.indexOf(c)+1).replace(/\u2032/g,"'");
function labelRuns(text,size,raised){
  // (t-Bu and i-Pr with the hyphen of the drawing)
  text=text.replace(/([tisn])(Bu|Pr)(?![a-z])/g,(x,a,b)=>raised?.get('-'+x)?a+'-'+b:x);
  {const m=/^(.+?)([\u00b9\u00b2\u00b3\u2074-\u2079]\u2032*)$/.exec(text);if(m)return labelRuns(m[1],size)+'<s font="3" size="'+size+'" face="64">'+plainDigits(m[2])+'</s>'}
  {const m=new RegExp('^(.*?)(['+UP_SET+'])(.*)$').exec(text);if(m)return (m[1]?labelRuns(m[1],size,raised):'')+'<s font="3" size="'+size+'" face="64">'+plainLetter(m[2])+'</s>'+(m[3]?labelRuns(m[3],size,raised):'')}
  // (the count of (CH2)n: small, low and slanted)
  if(text.endsWith(')n'))return labelRuns(text.slice(0,-1),size)+'<s font="3" size="'+size+'" face="34">n</s>';
  const at=raisedAt(text,raised);
  if(at>=0){const n=/^\d+(?:[a-d](?![a-z]))?/.exec(text.slice(at))[0],k=/[a-d]$/.test(n)&&raised.get('/R')?n.slice(-1):'';return (at?labelRuns(text.slice(0,at),size):'')+'<s font="3" size="'+size+'" face="64">'+(k?n.slice(0,-1):n)+'</s>'+(k?'<s font="3" size="'+size+'" face="66">'+k+'</s>':'')+(text[at+n.length]?labelRuns(text.slice(at+n.length),size,raised):'')}
  // (the n of a chain written as its formula)
  const c=raised&&/C\d{1,2}H\d{1,2}/.exec(text),n0=c&&raised.get('n:'+c[0]);
  if(n0)return (c.index?labelRuns(text.slice(0,c.index),size):'')+'<s font="3" size="'+size+'" face="'+n0+'">n</s>'+labelRuns(text.slice(c.index),size);
  // (the small italic letter of tBu and iPr, raised where the drawing raises it)
  const g=raised&&/([tisn])(Bu|Pr|Pent|Hex|Hept|Oct)(?![a-z])/.exec(text);
  if(g&&(raised.get(g[0])||raised.get('/'+g[1])))return (g.index?labelRuns(text.slice(0,g.index),size):'')+'<s font="3" size="'+size+'" face="'+(raised.get(g[0])?66:2)+'">'+g[1]+'</s>'+labelRuns(text.slice(g.index+1),size);
  // (the number of 2-Py, 1-Ad stands on the line)
  const n=/^\d(?=-[A-Z])/.exec(text);if(n)return '<s font="3" size="'+size+'" face="0">'+n[0]+'</s>'+labelRuns(text.slice(1),size,raised);
  return text.split(/(?<![A-Za-z])([tisn])(?=-[A-Z])/).filter(x=>x).map((x,i,a)=>'<s font="3" size="'+size+'" face="'+(/^[tisn]$/.test(x)&&a[i+1]?.startsWith('-')&&raised?.get('/'+x)!==false?2:96)+'">'+x+'</s>').join('');
}
// metals bound in a complex (the bonds to them become coordination bonds where the donor has no free valence)
const METAL=/\[(?:Li|Na|K|Be|Mg|Ca|Sr|Ba|Al|Ga|In|Tl|Sn|Pb|Bi|Sc|Ti|V|Cr|Mn|Fe|Co|Ni|Cu|Zn|Y|Zr|Nb|Mo|Ru|Rh|Pd|Ag|Cd|Hf|Ta|W|Re|Os|Ir|Pt|Au|Hg|Rb|Cs|Tc|La|Ce|Nd|Sm|Eu|Gd|Tb|Dy|Er|Tm|Yb|Lu|Th|U|Lr|Rf|Db|Es)[+\-\d@H]*\]/;
// every double bond between atoms with further neighbours lies in a ring of up to seven atoms, bonds to metals counted
function doublesInRings(info){const adj=info.atoms.map(()=>[]);for(const b of info.bonds){adj[b.atoms[0]].push(b.atoms[1]);adj[b.atoms[1]].push(b.atoms[0])}
  return info.bonds.every(({atoms:[p,q],bo})=>{if(bo!==2||adj[p].length<2||adj[q].length<2)return true;const d=new Map([[p,0]]),st=[p];while(st.length){const k=st.shift();if(d.get(k)>5)break;for(const w of adj[k]){if(k===p&&w===q||d.has(w))continue;if(w===q)return true;d.set(w,d.get(k)+1);st.push(w)}}return false})}
// An S, Se, P or As that has all its bonds without the metal beside it gives it a pair: written as a plain bond, the toolkit would count one
// bond too many and fill up to the next valence with a hydrogen that nobody drew (Me2S-Au as Me2SH-Au). Only where the rest of the structure
// comes back from its block as it was
function pairsToMetals(rd,smi){
  let m,q,z;try{
    m=rd.get_mol(smi);if(!m||!m.is_valid())return smi;const info=JSON.parse(m.get_json()).molecules[0],zOf=i=>info.atoms[i].z??6,order=b=>b.bo??1,l=m.get_molblock().split('\n'),na=info.atoms.length,turn=new Map();
    info.atoms.forEach((a,i)=>{const own={15:3,33:3,16:2,34:2}[zOf(i)],by=info.bonds.filter(b=>b.atoms.includes(i)),to=b=>b.atoms[0]===i?b.atoms[1]:b.atoms[0],sum=by.reduce((n,b)=>n+order(b),0),metals=by.filter(b=>order(b)===1&&isMetalZ(zOf(to(b))));
      // (an open shell there, Se, or the hydrogen)
      if(!own||a.chg||!metals.length||sum<=own||(sum-own)%2===0||a.impHs>1||!a.impHs&&!a.nRad)return;
      metals.sort((x,y)=>info.bonds.filter(b=>b.atoms.includes(to(y))).length-info.bonds.filter(b=>b.atoms.includes(to(x))).length);turn.set(info.bonds.indexOf(metals[0]),[i,to(metals[0])])});
    if(!turn.size)return smi;q=rd.get_mol(l.join('\n'));if(!q||q.get_smiles()!==m.get_smiles())return smi;
    const n3=v=>String(v).padStart(3),rows=l.map((x,k)=>{const b=k-4-na,t=turn.get(b);if(t)return n3(t[0]+1)+n3(t[1]+1)+'  9'+x.slice(9);return k>3&&b<0&&[...turn.values()].some(t=>t[0]===k-4)?x.slice(0,48)+'  0'+x.slice(51):x}).filter(x=>!/^M  RAD/.test(x));
    z=rd.get_mol(rows.join('\n'));return z&&z.is_valid()?z.get_smiles():smi}catch{return smi}finally{m?.delete();q?.delete();z?.delete()}}
function convert(rd,smi,seen=[],rep=null,linked=false){
  let {main,hcl}=splitSalt(smi,linked);
  // a bond of unknown kind to a metal (read as ~): a single bond
  if(main.includes('~')&&METAL.test(main))main=main.replace(/~/g,'');
  if(!rep&&METAL.test(main)&&/[SP]|\[(Se|As)/.test(main))main=pairsToMetals(rd,main);
  let mol;
  try{
    mol=rd.get_mol(main);
    if(!mol||!mol.is_valid())fail('有効な構造を認識できませんでした。切り抜き方を変えてください。');
    const info=JSON.parse(mol.get_json()).molecules[0];
    // as many nitriles as NC/CN labels joined at N: all are isocyanides (with other nitriles, which one is which is not guessed)
    if(ISO_HINT&&nitriles(info).length===ISO_HINT){
      // a repeat bracket is carried to its atom in the converted SMILES, and its expansion rebuilt from that SMILES
      const k=rep?[...rep.smi.slice(0,rep.at).matchAll(/\[[^\]]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|\*/g)].length:-1,iso=toIsocyanides(rd,mol,info,k);
      if(rep&&!iso)fail('括弧の繰り返し単位を確認できませんでした。構造式だけを切り抜いてください。');
      if(iso){const h=ISO_HINT,salt=typeof hcl==='string'?'.'+hcl:hcl?'.Cl'.repeat(hcl):'',next=rep?iso.smi+salt:iso+salt;ISO_HINT=0;try{return convert(rd,next,seen,rep?{...rep,smi:next,at:iso.at,len:1}:null)}finally{ISO_HINT=h}}}
    // R atoms only for the generic groups read from labels (R, X, PG), each once
    const dummies=info.atoms.filter(a=>a.z===0).length,maps=[...main.matchAll(/\[\*:(\d+)\]/g)].map(m=>+m[1]);
    if(dummies&&(dummies!==maps.length||dummies!==GENERIC.size||!maps.every(n=>GENERIC.has(n))))fail('略号・可変基などの未対応の表記があります。構造式だけを切り抜いてください。');
    {// (a radical only where its dot was read in the drawing)
      // (nor the carbon of a carbene, whose pair goes to a metal)
      const carbene=i=>(info.atoms[i].z??6)===6&&info.atoms[i].nRad===2&&info.bonds.some(b=>b.atoms.includes(i)&&isMetalZ(info.atoms[b.atoms[0]===i?b.atoms[1]:b.atoms[0]].z));
      const rad=info.atoms.filter((a,i)=>a.nRad&&!isEarth(a.z)&&!carbene(i)),dots=typeof lastTrace==='undefined'?0:lastTrace?.built?.radicals||0;const masses=info.atoms.filter(a=>a.isotope).length;if(masses&&masses!==(typeof lastTrace==='undefined'?0:lastTrace?.built?.isotopes||0)||rad.some(a=>a.nRad!==1&&!(lastTrace?.built?.dotted&&[14,32,50].includes(a.z)))||rad.length&&rad.length!==dots)fail('同位体・ラジカルには未対応です。')}
    // charged atoms: nitro and isocyanide groups, otherwise only with the signs drawn in the image
    {const im=impliedCharges(info);if(!info.atoms.every((a,i)=>!a.chg||im.has(i))){
      if(!chargesDrawn(info,typeof lastTrace==='undefined'?null:lastTrace,typeof hcl==='string'?hcl:''))fail('元の画像で電荷の記号を確認できない荷電種には未対応です。');
      // a charged atom that can be a stereocentre and has no configuration (a sulfoxide drawn S+-O- with a hashed bond): not guessed
      let tags=[];try{tags=JSON.parse(mol.get_stereo_tags()).CIP_atoms||[]}catch{}
      // (when the whole drawing was read and shows no wedge there, it is left open as drawn: S⁺ or O⁺ in a small ring)
      const asRead=typeof lastTrace!=='undefined'&&lastTrace?.built?.smiles&&lastTrace.built.smiles.split('.').includes(mol.get_smiles());
      if(!asRead&&tags.some(([i,l])=>l==='(?)'&&info.atoms[i].chg))fail('電荷をもつ原子の立体配置を確認できませんでした。')}}
    let block=placeOpen(info,mol.get_molblock()),smiles=mol.get_smiles();
    // (a group letter in an aromatic ring, X of a rosamine: RDKit writes a valence of 3 for it and reads that back as a hydrogen on it)
    if(dummies)block=block.split('\n').map((x,i)=>i>3&&i<4+info.atoms.length&&/^R\s/.test(x.slice(31,34))&&+x.slice(48,51)?x.slice(0,48)+'  0'+x.slice(51):x).join('\n');
    // (=NR2 with the same R twice, found when the structure was built: neither E nor Z, whatever the layout looks like)
    if(typeof lastTrace!=='undefined'&&lastTrace?.built?.alike){const l=block.split('\n'),na=info.atoms.length,twice=(v,o)=>{const q=info.bonds.filter(b=>b.atoms.includes(v)&&!b.atoms.includes(o)).map(b=>b.atoms.find(i=>i!==v));return q.length===2&&q.every(i=>info.atoms[i].z===0)&&new Set(q.map(i=>GENERIC.get(+l[4+i].slice(34).trim().split(/\s+/)[9]))).size===1};
      for(let k=4+na;k<4+na+info.bonds.length;k++){const a=+l[k].slice(0,3)-1,b=+l[k].slice(3,6)-1;if(+l[k].slice(6,9)===2&&(twice(a,b)||twice(b,a)))l[k]=l[k].slice(0,9)+'  3'+l[k].slice(12)}block=l.join('\n')}
    // an attachment point ends one single bond
    if(dummies){const d=degrees(info),rows=block.split('\n');if(info.atoms.some((a,i)=>a.z===0&&GENERIC.get(+rows[4+i].slice(34).trim().split(/\s+/)[9])===ATTACH&&(d[i]!==1||info.bonds.some(b=>b.atoms.includes(i)&&(b.bo??1)!==1))))fail('略号・可変基などの未対応の表記があります。構造式だけを切り抜いてください。')}
    // (a letter X in the ring of an aromatic system: RDKit may write its double bonds at the X, and in a way it does not read back. The
    // structure built from the drawing has them where they are drawn)
    if(dummies&&typeof lastTrace!=='undefined'&&[smiles,main].includes(lastTrace?.built?.smiles)&&lastTrace.built.block){const d=degrees(info),l=block.split('\n'),na=info.atoms.length,nb=info.bonds.length,at=k=>[+l[k].slice(0,3)-1,+l[k].slice(3,6)-1];
      if(l.slice(4+na,4+na+nb).some((x,i)=>+x.slice(6,9)===2&&at(4+na+i).some(v=>info.atoms[v].z===0&&d[v]===2))){let m,q,z;try{
        // (matched by the skeleton alone: all bonds single)
        const flat=x=>{const r=x.split('\n'),n=+r[3].slice(0,3),k=+r[3].slice(3,6);return r.map((y,i)=>i>=4+n&&i<4+n+k?y.slice(0,6)+'  1  0':/^M  (CHG|RAD)/.test(y)?null:y).filter(y=>y!==null).join('\n')};
        m=rd.get_mol(lastTrace.built.block);let hit=JSON.parse(m.get_substruct_match(mol)).atoms;if(!hit){m.delete();m=rd.get_mol(flat(lastTrace.built.block));z=rd.get_mol(flat(block));hit=JSON.parse(m.get_substruct_match(z)).atoms||[]}const b=lastTrace.built.block.split('\n'),n=+b[3].slice(0,3),o=new Map();
        for(let k=4+n;k<4+n+ +b[3].slice(3,6);k++){const x=+b[k].slice(0,3)-1,y=+b[k].slice(3,6)-1;o.set(x+','+y,b[k].slice(6,9));o.set(y+','+x,b[k].slice(6,9))}
        const next=l.map((x,k)=>{if(k<4+na||k>=4+na+nb)return x;const [u,v]=at(k);return x.slice(0,6)+o.get(hit[u]+','+hit[v])+x.slice(9)}).join('\n');q=rd.get_mol(next);if(q?.is_valid()&&q.get_smiles()===lastTrace.built.smiles){block=next;smiles=lastTrace.built.smiles}}catch{}finally{m?.delete();q?.delete();z?.delete()}}}
    const check=rd.get_mol(block);
    // (the double bonds of a chelate ring: RDKit does not count a ring closed through a metal, and names from the 2D layout the geometry
    // that the ring gives them; they are kept named)
    {const x=check?.is_valid()?check.get_smiles():'';if(x&&x!==smiles&&METAL.test(smiles)&&/[\/\\]/.test(x)){const plain=z=>{let m;try{m=rd.get_mol(z.replace(/[\/\\]/g,''));return m&&m.is_valid()?m.get_smiles():z}catch{return z}finally{m?.delete()}};
      if(plain(x)===plain(smiles)&&doublesInRings(info))smiles=x}}
    // (a cage whose stereocentres the 2D layout of RDKit cannot show: the layout of the drawing it was built from, in the order of the atoms here)
    let fits=!!check&&check.get_smiles()===smiles;check?.delete();
    if(!fits&&typeof lastTrace!=='undefined'&&lastTrace?.built?.block&&[smiles,main].includes(lastTrace.built.smiles)){let m,q,z;try{
        m=rd.get_mol(lastTrace.built.block);const bare=m.remove_hs();q=rd.get_mol(bare);const hit=q&&JSON.parse(q.get_substruct_match(mol)).atoms,l=bare.split('\n'),na=info.atoms.length,nb=info.bonds.length;
        if(q&&q.get_smiles()===smiles&&hit?.length===na&& +l[3].slice(0,3)===na&& +l[3].slice(3,6)===nb){const at=new Map(hit.map((x,i)=>[x,i])),pad=v=>String(v).padStart(3),row=new Map(l.slice(4+na,4+na+nb).map(x=>{const [u,v]=[+x.slice(0,3)-1,+x.slice(3,6)-1].map(y=>at.get(y));return [u<v?u+','+v:v+','+u,pad(u+1)+pad(v+1)+x.slice(6)]}));
          const next=[...l.slice(0,4),...hit.map(x=>l[4+x]),...info.bonds.map(b=>row.get(Math.min(...b.atoms)+','+Math.max(...b.atoms))),...l.slice(4+na+nb).map(x=>/^M  (CHG|RAD|ISO)/.test(x)?x.slice(0,9)+x.slice(9).replace(/(....)(....)/g,(_,u,v)=>String(at.get(+u-1)+1).padStart(4)+v):x)].join('\n');
          z=rd.get_mol(next);if(z?.is_valid()&&z.get_smiles()===smiles){block=next;fits=true}}}catch{}finally{m?.delete();q?.delete();z?.delete()}}
    if(!fits)fail('2D化で構造の一致を確認できませんでした。');
    const groups=findGroups(rd,mol,seen),methyls=findMethyls(rd,mol,groups);
    const bracket=rep?bracketOf(info,rep):null;
    // labels kept as written (not variable groups): named in the notes so that they are checked
    const kept=dummies?[...GENERIC.values()].filter(v=>v!==ATTACH&&!isVariable(v)):[];
    const overall=overallCharge(info,typeof lastTrace==='undefined'?null:lastTrace,typeof hcl==='string'?hcl:'');
    const r={...outputs(rd,block,mol,smiles,hcl,{groups,generic:new Map(GENERIC),...(bracket?{bracket}:{}),...(overall?{overall}:{})}),block,rd,groups,methyls,drawnH:drawnHydrogens(rd,main),kept};
    if(bracket?.numeric)try{bracket.checked=bracketDrawn(r,typeof lastTrace==='undefined'?null:lastTrace)}catch{bracket.checked=false}
    return r;
  }finally{mol?.delete()}
}
const LETTER_WIDTHS=Object.fromEntries([[2.2,'ijl'],[2.8,'Ift,./ '],[3.3,'r-()'],[5,'ckszJxyv'],[5.6,'abdeghnopquL'],[5.8,'+'],[6.1,'FTZ'],[6.7,'ABEKPSVXY'],[7.2,'CDHNRUw'],[7.8,'GOQ'],[8.3,'mM'],[9.4,'W']].flatMap(([w,cs])=>[...cs].map(c=>[c,w])));
const cdxSide=p=>p==='Right'?'Left':p==='Left'?'Right':p;
// A group drawn at no fixed place of a ring (R on a line across a ring bond) is carried through as Md, tied to one atom of
// the ring by a bond of type 9. The atoms it may stand on: those of the ring its point lies in (else the smallest one) that
// have a hydrogen to give (whole: every atom of that ring)
function openAtoms(info,pts,md,whole=false){
  const near=info.atoms.map(()=>[]);let tied=-1;
  info.bonds.forEach(b=>{const [p,q]=b.atoms;if(p===md||q===md){const o=p===md?q:p;if(info.atoms[o].z!==0&&isTie(info,b))tied=o;return}near[p].push(q);near[q].push(p)});
  if(tied<0)fail('結合位置を確認できませんでした。');
  const rings=[];
  for(const s of near[tied]){const from=new Map([[s,-1]]),q=[s];for(let k=0;k<q.length&&!from.has(tied);k++)for(const w of near[q[k]])if(!from.has(w)&&!(q[k]===s&&w===tied)){from.set(w,q[k]);q.push(w)}
    if(from.has(tied)){const r=[tied];while(from.get(r[r.length-1])>=0)r.push(from.get(r[r.length-1]));rings.push(r)}}
  // a bond to the middle of a double bond or of a ring (No, tied in the same way): both atoms of the double bond, or the whole ring
  if(info.atoms[md].z===102){const [x,y]=pts[md],mid=(a,b)=>Math.hypot((pts[a][0]+pts[b][0])/2-x,(pts[a][1]+pts[b][1])/2-y),mean=r=>Math.hypot(r.reduce((s,i)=>s+pts[i][0],0)/r.length-x,r.reduce((s,i)=>s+pts[i][1],0)/r.length-y);
    const twos=info.bonds.filter(b=>b.bo===2&&b.atoms.includes(tied)).map(b=>b.atoms),pair=twos.sort((a,b)=>mid(...a)-mid(...b))[0],ring=rings.sort((a,b)=>mean(a)-mean(b))[0];
    // (an aromatic ring is always bonded as a whole)
    const whole=ring&&ring.length<7&&ring.every(i=>info.bonds.some(b=>b.bo===2&&b.atoms.includes(i)&&b.atoms.every(j=>ring.includes(j))));
    const at=pair&&!whole&&(!ring||mid(...pair)<mean(ring))?pair:ring;if(!at)fail('結合位置を確認できませんでした。');return at.slice().sort((a,b)=>a-b)}
  if(!rings.length)fail('結合位置を確認できませんでした。');
  const inside=r=>{let c=false;const [x,y]=pts[md];for(let i=0,j=r.length-1;i<r.length;j=i++){const [a,b]=pts[r[i]],[p,q]=pts[r[j]];if(b>y!==q>y&&x<(p-a)*(y-b)/(q-b)+a)c=!c}return c};
  const ring=(rings.find(inside)||rings.sort((a,b)=>a.length-b.length)[0]).slice().sort((a,b)=>a-b),free=whole?ring:ring.filter(i=>info.atoms[i].impHs>0);
  return free.length?free:[tied]}
const isTie=(info,b)=>b.bo===17;
// Laid out anew, such a group stands outside its ring on a line across the middle of the bond beside the atom it is tied to
// (and the middle of a double bond or ring is set there again)
function placeOpen(info,block){
  if(info.atoms.some(a=>a.z===102)){const l=block.split('\n'),pts=info.atoms.map((_,i)=>[+l[4+i].slice(0,10),+l[4+i].slice(10,20)]);
    info.atoms.forEach((a,i)=>{if(a.z!==102)return;const at=openAtoms(info,pts,i),[x,y]=[0,1].map(k=>at.reduce((s,j)=>s+pts[j][k],0)/at.length);l[4+i]=x.toFixed(4).padStart(10)+y.toFixed(4).padStart(10)+l[4+i].slice(20)});block=l.join('\n')}
  if(!info.atoms.some(a=>a.z===101))return block;
  const l=block.split('\n'),near=info.atoms.map(()=>[]);info.bonds.forEach(b=>{if(isTie(info,b)&&b.atoms.some(i=>info.atoms[i].z===101))return;const [p,q]=b.atoms;near[p].push(q);near[q].push(p)});
  const at=i=>[+l[4+i].slice(0,10),+l[4+i].slice(10,20)],put=(i,[x,y])=>{l[4+i]=x.toFixed(4).padStart(10)+y.toFixed(4).padStart(10)+l[4+i].slice(20)};
  info.atoms.forEach((a,md)=>{if(a.z!==101)return;const ring=openAtoms(info,info.atoms.map((_,i)=>i===md?[1e6,1e6]:at(i)),md,true),tied=info.bonds.find(b=>isTie(info,b)&&b.atoms.includes(md)).atoms.find(i=>i!==md);
    const u=near[tied].filter(i=>ring.includes(i)).sort((p,q)=>near[p].length-near[q].length)[0],[ax,ay]=at(tied),[bx,by]=at(u),mx=(ax+bx)/2,my=(ay+by)/2,cx=ring.reduce((s,i)=>s+at(i)[0],0)/ring.length,cy=ring.reduce((s,i)=>s+at(i)[1],0)/ring.length;
    const d=Math.hypot(mx-cx,my-cy)||1,ox=(mx-cx)/d,oy=(my-cy)/d,L=Math.hypot(ax-bx,ay-by),root=near[md][0];put(md,[mx-.25*L*ox,my-.25*L*oy]);if(root===undefined)return;
    const [rx,ry]=at(root),dx=mx+.8*L*ox-rx,dy=my+.8*L*oy-ry,seen=new Set([md,root]),q=[root];for(const v of q){const [x,y]=at(v);put(v,[x+dx,y+dy]);for(const w of near[v])if(!seen.has(w)){seen.add(w);q.push(w)}}});
  return l.join('\n')}
// Bonds that cross (each with its ends, the boxes of their letters, the places of its lines beside the way between its atoms, hash: a row of
// dashes; the ones behind first): which of them need a narrower white margin or closer dashes than the document has, as attributes of the bond.
function closeCrossings(list){
  const out=new Map(),margin=1.6,least=1.5;
  const free=({p,box},[u,v])=>{if(!box)return 0;const [x0,y0,x1,y1]=box,dx=Math.abs(u)<1e-6?1e9:((u>0?x1:x0)-p[0])/u,dy=Math.abs(v)<1e-6?1e9:((v>0?y1:y0)-p[1])/v;return Math.max(0,Math.min(dx,dy))+margin};
  list.forEach((e,n)=>{const [A,B]=e.back?[e.ends[1],e.ends[0]]:e.ends,len=Math.hypot(B.p[0]-A.p[0],B.p[1]-A.p[1]);if(!len)return;
    const w=[(B.p[0]-A.p[0])/len,(B.p[1]-A.p[1])/len],most=(A.box&&B.box?.44:.6)*len,from=Math.min(most,free(A,w)),to=len-Math.min(most,free(B,[-w[0],-w[1]])),over=[];
    for(const f of list.slice(n+1)){if([f.a,f.b].some(x=>x===e.a||x===e.b))continue;const [C,D]=f.ends.map(x=>x.p),l=Math.hypot(D[0]-C[0],D[1]-C[1])||1,z=[(D[0]-C[0])/l,(D[1]-C[1])/l],den=w[0]*z[1]-w[1]*z[0];if(Math.abs(den)<.2)continue;
      const at=([x,y])=>((x-A.p[0])*z[1]-(y-A.p[1])*z[0])/den,m=at(C),u=((C[0]-A.p[0])*w[1]-(C[1]-A.p[1])*w[0])/den;if(m<=from||m>=to||u<=0||u>=l)continue;
      const q=f.lines.map(j=>at([C[0]-z[1]*j,C[1]+z[0]*j]));over.push({f,m,lo:Math.min(...q),hi:Math.max(...q),den:Math.abs(den)})}
    if(!over.length)return;
    // what is seen with a margin and a distance of the dashes, up to what is enough
    const seen=(g,h)=>{const bare=(x,r)=>over.every(o=>x+r<o.lo-(.3+g)/o.den||x-r>o.hi+(.3+g)/o.den);
      if(e.hash){const k=Math.max(3,Math.round((to-from)/h)),v=[];for(let i=1;i<=k;i++){const x=from+(to-from)*i/k;if(bare(x,.3))v.push(x)}return Math.min(3,v.length)+(v.some(x=>x<over[0].m)&&v.some(x=>x>over[0].m)?1:0)}
      let a=0,b=0;for(let x=from;x<=to;x+=.1)if(bare(x,0))x<over[0].m?a+=.1:b+=.1;return Math.min(least,a,b)};
    let best=null;for(const h of e.hash?[2.5,2,1.6]:[2.5])for(const g of [margin,1.2,.8,.6]){const s=seen(g,h);if(!best||s>best.s+.3)best={s,g,h}}
    const put=(i,k,v)=>{const was=out.get(i)||{};out.set(i,{...was,[k]:Math.min(v,was[k]??9)})};
    if(best.g<margin)for(const i of [e.i,...over.map(o=>o.f.i)])put(i,'MarginWidth',best.g);if(best.h<2.5)put(e.i,'HashSpacing',best.h)});
  return new Map([...out].map(([i,o])=>[i,Object.entries(o).map(([k,v])=>' '+k+'="'+v+'"').join('')]))}
function toXML(block,info,methyl=false,groups=[],plain=[],bold=[],persp=[],labs=null,dbl={},wavy=[],behind=[],generic=GENERIC,bracket=null,overall=null,raised=null,dots=labs,arcs=[]){
  const lines=block.split('\n'), field=(s,i)=>Number(s.slice(i*3,i*3+3));
  const na=field(lines[3],0), nb=field(lines[3],1);
  if(!lines[3].includes('V2000')||na!==info.atoms.length||na<2||nb<1)fail('構造を確認できませんでした。');
  const atoms=info.atoms.map((a,i)=>{
    const row=lines[4+i],sym=row.slice(31,34).trim().replace(/^Ts$/,'H').replace(/^Mc$/,'D');
    if(!/^([A-Z][a-z]?|R)$/.test(sym)) fail('未対応の元素または略号が含まれています。');
    const gen=sym==='R'?generic.get(+row.slice(34).trim().split(/\s+/)[9]):null;if(sym==='R'&&!gen)fail('可変基の表記を確認できませんでした。');
    return {x:Number(row.slice(0,10)),y:-Number(row.slice(10,20)),sym,isoN:a.isotope||0,iso:sym==='D'?' Isotope="2"':a.isotope?' Isotope="'+a.isotope+'"':'',z:sym==='H'||sym==='D'?1:a.z??6,h:sym==='H'||sym==='D'?0:a.impHs??0,chg:a.chg||0,rad:a.nRad===1&&!isEarth(a.z)?1:0,nei:[],generic:gen||(sym==='Lr'?'M':sym==='Rf'?'E':sym==='Db'?'Ae':sym==='Es'?'Ln':null)};
  });
  // (in a metal complex, RDKit leaves the double bonds of the macrocycle around the metal (a porphyrin) open, 3; their
  // geometry is fixed by the rings through the metal, so they are drawn as plain double bonds)
  // (a C=C whose drawing shows neither E nor Z, found when the structure was built from it: drawn as it is, left open)
  const chelate=lines.slice(4+na,4+na+nb).some(s=>field(s,2)===9)||typeof lastTrace!=='undefined'&&!!(lastTrace?.built?.noEZ||lastTrace?.built?.alike)||wavy.length>0;
  const bonds=lines.slice(4+na,4+na+nb).map(s=>{
    let [a,b,o,d]=[0,1,2,3].map(i=>field(s,i));if(chelate&&o===2&&d===3)d=0;
    if(![1,2,3,9].includes(o)||![0,1,6].includes(d))fail('未指定の立体結合など、保存できない結合が含まれています。');
    const tie=o===9&&[a,b].some(i=>/^(Md|No)$/.test(atoms[i-1].sym));
    if(!tie){atoms[a-1].nei.push(atoms[b-1]);atoms[b-1].nei.push(atoms[a-1])}
    return {a,b,o,d,tie};
  });
  const distance=bonds.filter(b=>!b.tie).map(({a,b})=>Math.hypot(atoms[a-1].x-atoms[b-1].x,atoms[a-1].y-atoms[b-1].y)).sort((a,b)=>a-b);
  // two atoms written with two letters each (Ge=Ge, Si-Si) leave no room for the bond between them at the usual length: the
  // whole structure is drawn larger, until the bond shows
  let scale=14.4/distance[Math.floor(distance.length/2)];
  {const two=a=>/^(Ge|Si|Sn|Se|Te|As|Sb|Bi|Pb)$/.test(a.generic||a.sym)&&!groups.some(k=>k.atoms.includes(atoms.indexOf(a)));let s=1;
    for(const {a,b} of bonds){const A=atoms[a-1],B=atoms[b-1];if(!two(A)||!two(B))continue;const dx=Math.abs(A.x-B.x)*scale,dy=Math.abs(A.y-B.y)*scale;if(dy<.9*dx)s=Math.max(s,Math.min(1.7,23/Math.max(dx,1)))}
    scale*=s}
  const minX=Math.min(...atoms.map(a=>a.x)),minY=Math.min(...atoms.map(a=>a.y));
  if(!Number.isFinite(scale))fail('座標が不正です。');
  const pos=a=>[(40+(a.x-minX)*scale).toFixed(3),(40+(a.y-minY)*scale).toFixed(3)].join(' ');
  // the colours used besides black: written as a colour table, whose first two entries are the paper and the ink (numbers 2 and 3)
  const colours=[],colourNo=c=>{if(!colours.includes(c))colours.push(c);return 4+colours.indexOf(c)};
  const outNo=i=>atoms.slice(0,i).filter(o=>o.generic===ATTACH||o.generic?.[0]==='\u25cf').length+1;
  // (white boxes over the bonds that pass behind the letters of a group, each with the number of its label; the paper is colour 2)
  const covers=[],fronts=[];
  const coloured=x=>{if(!colours.length&&!covers.length)return x;const row=c=>'<color'+['r','g','b'].map((k,j)=>' '+k+'="'+(parseInt(c.slice(2*j,2*j+2),16)/255).toFixed(3).replace(/\.?0+$/,'')+'"').join('')+'/>';
    return x.replace('<fonttable>',()=>'<colortable>'+['ffffff','000000',...colours].map(row).join('')+'</colortable>\n<fonttable>')};
  let xml='<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd">\n'+
  '<CDXML BondLength="14.4" BondSpacing="18" LineWidth="0.6" BoldWidth="2" MarginWidth="1.6" HashSpacing="2.5" ChainAngle="120" LabelFont="3" LabelSize="10" LabelFace="96" CaptionFont="3" CaptionSize="10">\n'+
  '<fonttable><font id="3" charset="iso-8859-1" name="Arial"/></fonttable>\n<page id="1"><fragment id="2">\n';
  const P=a=>[40+(a.x-minX)*scale,40+(a.y-minY)*scale];
  // Abbreviated groups: the first atom becomes a ChemDraw fragment node that keeps the full structure.
  const hidden=new Set(groups.flatMap(k=>k.atoms.slice(1))),head=new Map(groups.map(k=>[k.first,k]));
  const shown=bonds.filter(b=>!b.tie&&!hidden.has(b.a-1)&&!hidden.has(b.b-1));
  // labs: labels as written in the drawing, by atom index (a methyl drawn as a line end has none)
  const drawnOf=a=>{const d=labs?.[atoms.indexOf(a)];return d?.group&&!head.has(atoms.indexOf(a))?undefined:d};
  // (the oxidation state beside a metal, Ni II, where a bond to the upper right runs through it: raised within the label, which the bond then clears)
  // (atoms whose number of bonds ChemDraw would warn about although they stand as in the original)
  const giving=new Set(),arrow=b=>b.o===9&&/^Arrow/.test(dbl[bonds.indexOf(b)]||'');
  const asideIn=(a,i)=>{const d=drawnOf(a);if(!d?.aside||!d.asideAt||a.h||a.chg)return false;const [u,v]=P(a),x=u+d.asideAt[0]*14.4,y=v+d.asideAt[1]*14.4,w=1.2*d.aside.length;
    return a.nei.some(o=>{const [X,Y]=P(o),l=Math.hypot(X-u,Y-v)||1;return [-w,0,w].some(e=>{const s=((x+e-u)*(X-u)+(y-v)*(Y-v))/l;return s>0&&s<l&&Math.abs((x+e-u)*(Y-v)-(y-v)*(X-u))/l<3.4})})};
  // H on a ring or chain N (NH, OH is terminal): away from the bonds, above or below the symbol when that direction is
  // mostly vertical (N at the top or bottom of a ring), before the symbol (HN) when it points left, as usually drawn
  const awayOf=a=>{if(!a.h||a.z===6||a.nei.length<2)return null;let x=0,y=0;
    for(const o of a.nei){const l=Math.hypot(o.x-a.x,o.y-a.y)||1;x-=(o.x-a.x)/l;y-=(o.y-a.y)/l}
    return Math.hypot(x,y)<.3?null:{x,y}};
  // (an H drawn above or below its N in small letters, with the O of a C=O right behind it: at the usual letter size the two would run
  // into each other, and the NH is set smaller)
  const crowded=(a,hp)=>atoms.some((o,i)=>o!==a&&!hidden.has(i)&&o.z!==1&&(o.z!==6||o.chg)&&Math.abs(o.x-a.x)*scale<6&&(y=>y>0&&y<16)((o.y-a.y)*scale*(hp==='above'?-1:1)));
  const hposOf=a=>{const d=drawnOf(a);if(d)return d.hpos;const w=awayOf(a);return w&&Math.abs(w.y)>1.2*Math.abs(w.x)?(w.y>0?'below':'above'):undefined};
  // (the minus of a cyclopentadienyl ring bonded to a metal as a whole, kept in the structure only)
  const hapto=new Set(bonds.filter(b=>b.o===2||b.o===1).length?haptoCarbons(info).map(i=>atoms[i]):[]);
  const labelled=a=>/^(Md|No)$/.test(a.sym)||hapto.has(a)||drawnOf(a)?.signAt||drawnOf(a)?.starAt||drawnOf(a)?.spot?false:a.chg||a.isoN?true:labs&&a.z===6?!!drawnOf(a):!(a.z===6&&!(methyl&&methyl!=='drawn'&&a.h===3&&a.nei.length===1));
  // (a carbon of a chain with its mass number, ¹³C, is written without hydrogens unless the drawing has them)
  const plainIso=a=>a.isoN&&a.z===6&&a.nei.length>1&&!/H/.test(drawnOf(a)?.t||'');
  const textOf=(a,left)=>{const d=drawnOf(a);if(d?.idx&&a.z===1)return 'H'+d.idx;const hs=a.h&&!plainIso(a)?d?.bare?((d.t||'').match(/H[2-4]?/)?.[0]||''):'H'+(a.h===1?'':a.h):'';
    // (a mass number before its symbol, raised when written)
    if(a.isoN){const s=a.isoN+a.sym,q=a.chg&&!overall&&!d?.bare?(a.chg>0?'+':'-').repeat(Math.abs(a.chg)):'';return (left?hs+s:s+hs)+q}
    // a charge after the symbol, as typed in ChemDraw (N+, C-); none when the charge is written for the whole ion
    if(a.chg&&d?.bare&&!d.signDir)return left?hs+a.sym:a.sym+hs;
    if(a.chg&&!overall)return (left?hs+a.sym:a.sym+hs)+(a.chg>0?'+':'-').repeat(Math.abs(a.chg));
    // (a carbon written out within a chain or ring takes the hydrogens it has: CH2)
    if(a.z===6&&d&&/^(C|CH2?|H2?C)$/.test(d.t))return left?hs+'C':'C'+hs;
    if(a.z===6&&d)return d.t==='Me'?'Me':left?'H3C':'CH3';
    return a.z===6&&methyl==='Me'?'Me':left?hs+a.sym:a.sym+hs};
  // Approximate Arial advance widths (pt at size 10); subscript digits are narrower.
  // (how wide each letter of Arial is in print, as in the preview and in ChemDraw, in tenths of the size; a figure stands low and small)
  const width=(t,size)=>[...t].reduce((w,c)=>w+(/\d/.test(c)?3.9:LETTER_WIDTHS[c]??(/[a-z]/.test(c)?5.6:7.2)),0)*size/10;
  const boxOf=(a,t,left,size)=>{const [x,y]=P(a),w=width(t,size),c=width(left?t.slice(-1):t[0],size)/2,h=size*.36;
    return Object.assign(left?[x+c-w,y-h,x+c,y+h]:[x-c,y-h,x-c+w,y+h],{t})};
  const segHits=(b,[x0,y0,x1,y1])=>{const [p,q]=[P(atoms[b.a-1]),P(atoms[b.b-1])];
    for(let k=0;k<=12;k++){const t=k/12,x=p[0]+(q[0]-p[0])*t,y=p[1]+(q[1]-p[1])*t;if(x>x0-1&&x<x1+1&&y>y0-1&&y<y1+1)return true}return false};
  // (a chair drawn large with small letters, every H written out: at the usual bond length its labels run into each other, and the
  // whole structure is drawn larger, until they are clear)
  if(persp.length&&atoms.some(a=>a.sym==='H')){const base=scale,ends=atoms.map((a,i)=>[a,i]).filter(([a,i])=>!hidden.has(i)&&a.nei.length&&(a.nei.length===1||head.has(i))&&(head.has(i)||labelled(a))),
      meet=()=>{const B=ends.map(([a,i])=>{const o=a.nei.find(n=>!hidden.has(atoms.indexOf(n)))||a.nei[0],left=o.x>a.x+.1,k=head.get(i);return boxOf(a,k?left?k.rev||k.label:k.label:textOf(a,left),left,10)});
        return B.some((b,i)=>B.some((c,j)=>j>i&&!(b[2]+1.5<c[0]||b[0]>c[2]+1.5||b[3]+2<c[1]||b[1]>c[3]+2)))||ends.some(([,i],n)=>shown.some(z=>z.a-1!==i&&z.b-1!==i&&segHits(z,B[n])))};
    // (only a drawing whose hydrogens are written out all round, on half of its corners at least: a sugar or a cage with an H here and there
    // keeps the usual bond length, and its letters their usual size beside it)
    if(ends.filter(([a])=>a.sym==='H').length>=.5*Math.max(ends.length,atoms.filter((a,i)=>!hidden.has(i)&&a.nei.length>1&&!head.has(i)).length)&&meet()){let ok=false;for(const s of [1.2,1.4,1.6,1.8,2]){scale=base*s;if(!meet()){ok=true;break}}if(!ok)scale=base}}
  // (atoms of a chain written side by side in one line, CONH or OCH2CH2O: the rest of the molecule beyond their bond moves along the
  // line, until the letters of one end where those of the other begin)
  {const wide=(a,i)=>{const k=head.get(i),d=drawnOf(a);return k?boxOf(a,k.label,!!k.last,10):labelled(a)?boxOf(a,textOf(a,!!d&&/^H\d?[A-Z]/.test(d.t||'')&&a.h>0),!!d&&/^H\d?[A-Z]/.test(d.t||'')&&a.h>0,10):null};
    // (a group at the end of a bond, the Bn of BnN, is set beside its letter elsewhere)
    const ends=i=>shown.filter(b=>b.a-1===i||b.b-1===i).length;
    for(const b of shown){let i=b.a-1,j=b.b-1;if(atoms[i].x>atoms[j].x)[i,j]=[j,i];const p=atoms[i],q=atoms[j];if(ends(i)<2||ends(j)<2||hposOf(p)||hposOf(q)||Math.abs(p.y-q.y)>.12*(q.x-p.x))continue;
      const x=wide(p,i),y=wide(q,j);if(!x||!y||y[0]>x[2]+.2)continue;
      const far=new Set([q]);let ring=false;for(const o of far)for(const n of o.nei){if(o===q&&n===p)continue;if(n===p){ring=true;break}far.add(n)}if(ring)continue;
      const d=(x[2]-y[0]+.4)/scale;for(const o of far)o.x+=d}
    // (a group written right beside its N, BocN: no wider a space between them than between two letters of a word)
    for(const b of shown)for(const [i,j] of [[b.a-1,b.b-1],[b.b-1,b.a-1]]){const p=atoms[i],q=atoms[j],l=(q.x-p.x)*scale;if(ends(i)!==1||ends(j)<3||hposOf(p)||hposOf(q)||Math.abs(p.y-q.y)*scale>.5||Math.abs(l)>.65*1.5*scale)continue;
      const k=head.get(i),t=k?l>0?k.rev||k.label:k.label:textOf(p,l>0),y=wide(q,j);if(!t||!y||y[2]-y[0]>8)continue;const x=boxOf(p,t,l>0,10),d=l>0?y[0]-x[2]-.2:y[2]-x[0]+.2;
      if(l>0?d>.1:d<-.1){const own=new Set([p]);for(const o of own)for(const n of o.nei)if(n!==q)own.add(n);for(const o of own)o.x+=d/scale}}}
  // The space between two labels, letter by letter where some are small: the e of Me is lower than its M (e: how much a box has been grown)
  const grown=z=>Object.assign([z[0]-.8,z[1]-.8,z[2]+.8,z[3]+.8],{t:z.t,e:.8}),low=/[acegm-su-xz]/,
    boxGap=(b,c)=>{const x=Math.max(b[0]-c[2],c[0]-b[2]),y=Math.max(b[1]-c[3],c[1]-b[3]);return x>0&&y>0?Math.hypot(x,y):Math.max(x,y)},
    parts=b=>{const e=b.e||0;if(!b.t||!low.test(b.t))return [[b[0]+e-.5,b[1]+e,b[2]-e+.5,b[3]-e]];const f=(b[2]-b[0]-2*e)/(width(b.t,10)||1);let x=b[0]+e;
      return [...b.t].map((c,k,v)=>{const w=width(c,10)*f,r=[x-(k?0:.5),b[1]+e+(low.test(c)?.27*(b[3]-b[1]-2*e):0),x+w+(k===v.length-1?.5:0),b[3]-e];x+=w;return r})},
    apart=(b,c)=>{let g=9;for(const p of parts(b))for(const q of parts(c))g=Math.min(g,boxGap(p,q));return g};
  // Neighbouring labels as first placed (full text, default side), with a small margin.
  const cores=atoms.map((a,i)=>{if(hidden.has(i)||!labelled(a))return null;const l=a.nei.length===1&&a.nei[0].x>a.x+.1,hp=hposOf(a);
    // an H stacked above or below the symbol takes the line under or over it
    let [x0,y0,x1,y1]=hp&&a.h&&a.z!==6?boxOf(a,a.sym,false,10):boxOf(a,/^R\d+$/.test(a.generic||'')?a.generic:textOf(a,l),l,10);if(hp&&a.h&&a.z!==6){if(hp==='above')y0-=10;else y1+=10}
    return Object.assign([x0-.8,y0-.8,x1+.8,y1+.8],hp?{}:{t:/^R\d+$/.test(a.generic||'')?a.generic:textOf(a,l),e:.8})});
  // The second line of a ring double bond on the side of a label that stands inside the ring (HO of a bridge)
  const innerHits=(i,[x0,y0,x1,y1])=>shown.some(b=>{if(b.o!==2||b.a-1===i||b.b-1===i)return false;const A=atoms[b.a-1],B=atoms[b.b-1],p=P(A),q=P(B),l=Math.hypot(q[0]-p[0],q[1]-p[1])||1,ux=(q[0]-p[0])/l,uy=(q[1]-p[1])/l,
    at=o=>{const [x,y]=P(o);return Math.sign(Math.round(((y-p[1])*ux-(x-p[0])*uy)*2))},s=A.nei.some(o=>o!==B&&B.nei.some(z=>z!==A&&at(o)===1&&at(z)===1))-A.nei.some(o=>o!==B&&B.nei.some(z=>z!==A&&at(o)===-1&&at(z)===-1));
    if(!s||at(atoms[i])!==s)return false;
    for(let k=2;k<=10;k++){const t=k/12,x=p[0]+(q[0]-p[0])*t-uy*s*2.6,y=p[1]+(q[1]-p[1])*t+ux*s*2.6;if(x>x0-.3&&x<x1+.3&&y>y0-.3&&y<y1+.3)return true}return false});
  // (the letters themselves, without the white round them)
  const inked=([x0,y0,x1,y1])=>[x0+.4,y0+1,x1-.4,y1-1];
  const overlaps=(i,box,near=0)=>{const a=atoms[i];let n=0;
    for(const b of shown)if(b.a-1!==i&&b.b-1!==i&&segHits(b,box))n++;
    atoms.forEach((o,j)=>{const c=cores[j];if(j!==i&&c&&!(c[2]-near<box[0]||c[0]+near>box[2]||c[3]-near<box[1]||c[1]+near>box[3]))n+=2});
    return n};
  // (two of R13 and R14 side by side, on a biphenyl, whose letters would meet: the bond points at the R of the right one)
  const turnedR=new Set();
  atoms.forEach((a,i)=>{if(!cores[i]||!/^R\d+$/.test(a.generic||'')||a.nei.length!==1)return;const [ax,ay]=P(a),[bx,by]=P(a.nei[0]);if(bx<=ax+.1||Math.abs(by-ay)<.6*(bx-ax))return;
    const b=boxOf(a,a.generic,false,10);if(overlaps(i,boxOf(a,a.generic,true,10),2)&&!overlaps(i,b,2)){turnedR.add(i);cores[i]=[b[0]-.8,b[1]-.8,b[2]+.8,b[3]+.8]}});
  // (Me above an H of the next atom: clear of each other once both are set in the smaller size, and of everything else)
  const tight=(i,box)=>{let n=0;for(const b of shown)if(b.a-1!==i&&b.b-1!==i&&segHits(b,box))return false;
    return atoms.every((o,j)=>{const c=cores[j];if(j===i||!c||c[2]<box[0]||c[0]>box[2]||c[3]<box[1]||c[1]>box[3])return true;n++;
      if(head.has(j)||!o.h&&o.sym!=='H'||o.nei.length!==1)return false;const my=(c[1]+c[3])/2,h=.4*(c[3]-c[1]-1.6);return my+h<box[1]||my-h>box[3]})&&n>0};
  // Two end labels on one atom that run into each other (two Me, Me and OH): they turn apart about that atom, a few
  // degrees at a time, until they clear (the drawing's labels are smaller than ACS labels). Other crowded labels keep
  // their place and may be set smaller below, as in many originals.
  {const sideOf=a=>{const d=drawnOf(a);let l=a.nei.length===1&&a.nei[0].x>a.x+.1;if(d&&a.h&&!d.hpos&&d.t!=='Me')l=/^H[0-9]?[A-Z]/.test(d.t);return l};
    const boxAt=i=>{const a=atoms[i],l=sideOf(a),b=boxOf(a,textOf(a,l),l,10);return [b[0]-1.6,b[1]-.8,b[2]+1.6,b[3]+.8]};
    const hit=(b,c)=>!(b[2]<c[0]||b[0]>c[2]||b[3]<c[1]||b[1]>c[3]);
    const end=i=>!hidden.has(i)&&!head.has(i)&&labelled(atoms[i])&&atoms[i].nei.length===1&&!drawnOf(atoms[i])?.hpos;
    const turn=(i,t)=>{const a=atoms[i],o=a.nei[0],dx=a.x-o.x,dy=a.y-o.y,c=Math.cos(t),s=Math.sin(t);a.x=o.x+c*dx-s*dy;a.y=o.y+s*dx+c*dy};
    const upright=(a,o)=>Math.abs(a.x-o.x)<.02*Math.abs(a.y-o.y);
    for(let i=0;i<na;i++)for(let j=0;j<na;j++){if(i===j||!cores[i]||!cores[j]||!end(i))continue;
      if(!end(j)||atoms[j].nei[0]!==atoms[i].nei[0]||!hit(boxAt(i),boxAt(j)))continue;
      const a=atoms[i],b=atoms[j],o=a.nei[0],away=Math.sign((a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x))||1,x0=a.x,y0=a.y;
      const turnJ=end(j)&&b.nei[0]===o,xb=b.x,yb=b.y;let done=false;
      for(let k=1;k<=12&&!done;k++){a.x=x0;a.y=y0;b.x=xb;b.y=yb;const t=k*2.5*Math.PI/180;
        // (a bond straight up or down stays so and gets a little longer, the other one turns)
        const ui=upright(a,o),uj=turnJ&&upright(b,o);
        if(ui)a.y=o.y+(y0-o.y)*(1+k/100);else turn(i,-away*t*(uj?1.5:1));
        if(uj)b.y=o.y+(yb-o.y)*(1+k/100);else if(turnJ)turn(j,away*t*(ui?1.5:1));
        done=!hit(boxAt(i),boxAt(j))}
      if(!done){a.x=x0;a.y=y0;b.x=xb;b.y=yb}else{cores[i]=boxAt(i);if(turnJ)cores[j]=boxAt(j)}}}
  // (a group kept as text, R2 or X, on a bond straight up or down, whose letters meet another label: a little longer, before it is set smaller)
  for(let i=0;i<na;i++){const a=atoms[i],o=a.nei[0];if(!a.generic||a.generic===ATTACH||a.generic[0]==='\u25cf'||a.nei.length!==1||hidden.has(i)||Math.abs(a.x-o.x)>.02*Math.abs(a.y-o.y)||!overlaps(i,boxOf(a,a.generic,false,10),0))continue;
    const y=a.y;for(let k=1;k<=10;k++){a.y=o.y+(y-o.y)*(1+.03*k);if(!overlaps(i,boxOf(a,a.generic,false,10),0))break;if(k===10)a.y=y}
    if(a.y!==y&&cores[i]){const d=(P(a)[1]-P({...a,y})[1])||0;cores[i]=[cores[i][0],cores[i][1]+d,cores[i][2],cores[i][3]+d]}}
  const signs=[],sides=new Map();// (sides: an end label written to the other side than drawn, and whether its atom is then the last letter)
  // the place of a sign in a circle: as far from its atom as drawn, and moved on in the same direction until its circle is clear of the letters
  // (a sign level with its letter would lie on a bond that leaves there: above or below it, where it was drawn, on the side without the H)
  const beside=(a,q,hp)=>{if(!q||Math.abs(q[1])<.35||(q[1]>0)!==(hp==='above'))return null;const s=q[0]<-.5?-1:1;
    return a.nei.some(o=>(o.x-a.x)*s>2*Math.abs(o.y-a.y))?[P(a)[0]+8.4*q[0],P(a)[1]+8.4*q[1]]:null};
  const ringAt=(a,[dx,dy],[x0,y0,x1,y1])=>{const [u,v]=P(a),l=Math.hypot(dx,dy)||1;let d=l*14.4;while(d<30){const x=u+dx/l*d,y=v+dy/l*d;if(Math.hypot(Math.max(x0-x,0,x-x1),Math.max(y0-y,0,y-y1))>=3.9)break;d+=.5}return [u+dx/l*d,v+dy/l*d]};
  const flips=new Map(),steepEnd=(a,m=.57)=>a.nei.length===1&&Math.abs(a.nei[0].x-a.x)<=m*Math.hypot(a.nei[0].x-a.x,a.nei[0].y-a.y);
  const written=(k,a)=>{const A=atoms[k.attach],left=A.x>a.x+.1;
      // the label as written in the drawing (NC above a bond, CN below it): the attached atom's symbol starts or ends it
      const dl=drawnOf(a),steep=Math.abs(A.x-a.x)<.8*Math.hypot(A.x-a.x,A.y-a.y),dt=(dl?.group&&!steep?null:dl?.t)||(k.label===k.rev?k.label:null),same=!!dt&&[...dt].sort().join('')===[...k.label].sort().join('')&&(dt.startsWith(a.sym)||dt.endsWith(a.sym)),
        // (the C of Cl3C is the last letter, not that of Cl)
        first=!!dt&&dt.startsWith(a.sym)&&(!/[a-z]/.test(dt[a.sym.length]||'')||/^(Cbz|Cy|Cp|Bpin|Bcat|Bneo|Bdan)/.test(dt)||/^[ntisc](Bu|Pr|Pent|Hex|Hx)/.test(dt.slice(a.sym.length)));
      // (Ph2P begins and ends with a P: its atom is the last; so is the O of OHCO, the other way round of OCHO)
      const right=same?!first||!!REVERSED[dt]&&dt.endsWith(a.sym)||/^[A-Z][A-Za-z]+2?P$/.test(dt)&&a.sym==='P':left;
      // (on an upright bond the side drawn, unless its letters run into a bond or another label and the other side is free)
      // (OCH3 as drawn, right beside the O of a ketone: H3CO, when that side is free)
      const turned=k.label===k.rev&&{OCH3:'H3CO',H3CO:'OCH3',OMe:'MeO',MeO:'OMe',OAc:'AcO',AcO:'OAc'}[k.label];
      // (OCH3 written level at the left of a ring, so that the bond runs to its 3: H3CO, whose O is beside the bond)
      if(!steep&&turned&&same&&a.z===8&&Math.abs(A.y-a.y)<.75*Math.abs(A.x-a.x)&&first===left)return {right:left,gt:turned};
      if(steep&&turned&&a.z===8){const i=k.first,to=/^O/.test(k.label);if(!flips.has(k))flips.set(k,!!overlaps(i,inked(boxOf(a,k.label,!to,10)))&&!overlaps(i,boxOf(a,turned,to,10)));if(flips.get(k))return {right:to,gt:turned}}
      if(steep&&k.label!==k.rev&&!/^[+-]/.test(k.rev)){const i=k.first,at=(z,q)=>{const b=boxOf(a,q?k.rev:k.label,q,z);return overlaps(i,q===right?inked(b):b,0)};
        // (told once, before labels that nearly touch are turned apart)
        if(!flips.has(k))flips.set(k,(dl?.group||!same)&&at(10,right)&&!at(10,!right)&&!!(right?k.label:k.rev));if(flips.get(k))return {right:!right,gt:right?k.label:k.rev}}
      return {right,gt:same?dt:left?k.rev:k.label}};
  // (the two groups of a phosphine drawn over or under its P, Ph2: the label has two lines)
  const twoLines=(a,gt)=>{const g=drawnOf(a)?.gpos,q=a.sym;if(!g||a.chg||gt.length<=q.length)return null;const rest=gt.startsWith(q)?gt.slice(q.length):gt.endsWith(q)?gt.slice(0,-q.length):null;return rest&&{up:g==='above',rest}},
    headBox=(i,z=10)=>{const a=atoms[i],{right,gt}=written(head.get(i),a),two=twoLines(a,gt);if(!two)return boxOf(a,gt,right,z);const b=boxOf(a,a.sym,false,z),c=boxOf(a,two.rest,false,z);return Object.assign([Math.min(b[0],c[0]),two.up?b[1]-z:b[1],Math.max(b[2],c[2]),two.up?b[3]:b[3]+z],{t:gt})};
  // An end label almost touching another label (letters of ACS size on bonds shorter than drawn): its bond is made a little longer or
  // turned a little, the least that leaves the space of a thin gap between the letters; nothing else comes closer for it.
  {const free=a=>a.nei.filter(o=>!hidden.has(atoms.indexOf(o))),idx=atoms.map((a,i)=>i).filter(i=>!hidden.has(i)&&(head.has(i)||labelled(atoms[i]))),want=1.7;
    const boxAt=i=>{const a=atoms[i];if(head.has(i))return headBox(i);const d=drawnOf(a);
      if(hposOf(a)&&a.h&&(a.z!==6||d?.hpos))return boxOf(a,a.sym,false,10);let l=a.nei.length===1&&a.nei[0].x>a.x+.1;if(d&&a.h&&!d.hpos&&d.t!=='Me')l=/^H[0-9]?[A-Z]/.test(d.t);if(d?.side&&a.nei.length===1&&Math.abs(a.nei[0].x-a.x)<Math.abs(a.nei[0].y-a.y))l=d.side==='last';l=sides.get(i)??l;return boxOf(a,a.generic||textOf(a,l),l,10)},
      // (the label on the other side of its bond, where the bond leaves room for that, AcO for OAc; and back)
      turned=i=>{const k=head.get(i),a=atoms[i];if(k){if(!flips.has(k))return false;flips.set(k,!flips.get(k));return true}if(!a.h||a.isoN||a.generic||!steepEnd(a))return false;if(sides.has(i))sides.delete(i);else{const b=boxAt(i);sides.set(i,b[2]-P(a)[0]>P(a)[0]-b[0])}return true};
    const state=i=>{const b=boxAt(i);let g=9;for(const j of idx)if(j!==i&&!atoms[i].nei.includes(atoms[j]))g=Math.min(g,apart(b,boxAt(j)));return [g,shown.reduce((n,z)=>n+(z.a-1!==i&&z.b-1!==i&&segHits(z,b)?1:0),0)]};
    // The place of an end label: its bond longer by f and turned by t degrees, whichever costs least (cost: null where it cannot stand). Only
    // where it can stand nowhere as drawn, the label is written to the other side of the bond, if it is quite free of lines there. Else nothing moves
    const lineEnd=i=>{const a=atoms[i],o=free(a)[0];return o&&free(a).length===1&&(head.has(i)||a.nei.length===1)&&!/^(Md|No)$/.test(a.sym)&&!hposOf(a)?o:null},multiple=i=>shown.some(b=>b.o>1&&(b.a-1===i||b.b-1===i)),
      bestAt=(i,o,up,F,T,cost)=>{const a=atoms[i],x=a.x,y=a.y,dx=x-o.x,dy=y-o.y;let best=null;
        for(const q of [0,1]){if(q&&(best||!turned(i)))break;for(const f of F)for(const t of up?[0]:T){const c=Math.cos(t*Math.PI/180)*(1+f),s=Math.sin(t*Math.PI/180)*(1+f);a.x=o.x+c*dx-s*dy;a.y=o.y+s*dx+c*dy;const [g,n]=state(i),v=q&&n?null:cost(f,t,g,n);if(v!==null&&(!best||v<best.v-1e-6))best={v,i,q,x:a.x,y:a.y}}
          a.x=x;a.y=y;if(q)turned(i)}
        return best},
      take=(i,b)=>{if(b){const a=atoms[i],o=free(a)[0],own=[a],dx=a.x-o.x,dy=a.y-o.y,l=dx*dx+dy*dy||1,u=b.x-o.x,v=b.y-o.y,c=(u*dx+v*dy)/l,s=(v*dx-u*dy)/l;if(head.has(i))for(const x of own)for(const y of x.nei)if(y!==o&&!own.includes(y)&&hidden.has(atoms.indexOf(y)))own.push(y);
          for(const z of own){const p=z.x-o.x,q=z.y-o.y;z.x=o.x+c*p-s*q;z.y=o.y+s*p+c*q}if(b.q)turned(i)}if(cores[i]){const z=boxAt(i);cores[i]=grown(z)}},
      seek=(...q)=>take(q[0],bestAt(...q)),
      upright=(a,o)=>o.nei.length>2&&Math.abs(a.x-o.x)<.1*Math.abs(a.y-o.y);
    // A label whose letters, or the line to it, run into another label or a bond that is no neighbour: of all such labels the one that gets
    // clear by the least goes first. Its place among the bonds of its atom stays the same, and so does the side on which the widest gap
    // between them lies (the sense of a wedge)
    // (two lines that run across each other: the bond of a label is never moved over another bond)
    const cuts=(p,q,z)=>{const A=atoms[z.a-1],B=atoms[z.b-1],w=(u,v,r)=>(v.x-u.x)*(r.y-u.y)-(v.y-u.y)*(r.x-u.x);return w(p,q,A)*w(p,q,B)<0&&w(A,B,p)*w(A,B,q)<0};
    {const inkBox=i=>inked(boxAt(i)),less=b=>[b[0]+.5,b[1]+.5,b[2]-.5,b[3]-.5],on=(b,c)=>!(b[2]<c[0]||b[0]>c[2]||b[3]<c[1]||b[1]>c[3]),
        // (room: so much paper between two labels of one line)
        meets=(i,room=0)=>{const b=inkBox(i),own=shown.filter(z=>z.a-1===i||z.b-1===i);return shown.some(z=>!own.includes(z)&&segHits(z,less(b)))||idx.some(j=>{if(j===i||hposOf(atoms[j]))return false;const c=inkBox(j);return on([b[0]-room,b[1],b[2]+room,b[3]],c)||!own.some(z=>z.a-1===j||z.b-1===j)&&own.some(z=>segHits(z,less(c)))})},
        crossed=i=>{let n=0;for(const z of shown)if(z.a-1===i||z.b-1===i)for(const w of shown)if(![w.a,w.b].some(v=>v===z.a||v===z.b)&&cuts(atoms[z.a-1],atoms[z.b-1],w))n++;return n},
        dir=(o,x)=>Math.atan2(x.y-o.y,x.x-o.x),gaps=o=>{const v=o.nei.map(x=>[dir(o,x),atoms.indexOf(x)]).sort((p,q)=>p[0]-q[0]),k=v.findIndex(x=>x[1]===Math.min(...v.map(x=>x[1])));
          return [...v.slice(k),...v.slice(0,k)].map(([w,i],n,u)=>[i,(u[(n+1)%u.length][0]-w+4*Math.PI)%(2*Math.PI)])},order=o=>gaps(o).map(([i,g])=>i+(g>Math.PI?'>':'')).join(),near=o=>Math.min(...gaps(o).map(q=>q[1]));
      for(let round=0;round<6;round++){let first=null;
        for(const i of idx){const o=lineEnd(i);if(!o||o.nei.length<2||!meets(i))continue;const key=order(o),least=Math.min(near(o)-.01,.8),over=crossed(i);
          const b=bestAt(i,o,false,[0,.08,.16,.3,.45,.6],[0,...[5,10,15,20,25,30,35].flatMap(t=>[t,-t])],(f,t)=>order(o)===key&&near(o)>=least&&crossed(i)<=over&&!meets(i,2.5)?Math.abs(t)+80*f:null);if(b&&(!first||b.q<first.q||b.q===first.q&&b.v<first.v))first=b}
        if(!first)break;take(first.i,first)}}
    // (a group that stands straight up or down on its atom stays so: its bond only gets longer or shorter)
    for(const i of idx){const a=atoms[i],o=lineEnd(i);if(!o)continue;const [g0,n0]=state(i);if(g0>=1.2||g0<-2)continue;const up=upright(a,o);
      seek(i,o,up||multiple(i),up?[0,.08,.16,.24,-.08,-.16,-.24,...(head.has(i)||a.generic||/^C[0-9]+H/.test(drawnOf(a)?.t||"")?[.34,.44,.54]:[])]:[0,.08,.16,.24],[0,4,-4,8,-8,12,-12],(f,t,g,n)=>n>n0||g<1.2?null:2*Math.max(0,want-g)+2*Math.abs(f)+Math.abs(t)/12)}
    // An H written out, a little off the vertical and close to a bond beside it: straight up or down where that leaves it more room
    for(const i of idx){const a=atoms[i],o=free(a)[0];if(a.sym!=='H'||!o||a.nei.length!==1||hidden.has(atoms.indexOf(o))||o.nei.length<3)continue;
      const x=a.x,y=a.y,l=Math.hypot(x-o.x,y-o.y)||1,off=Math.abs(x-o.x)/l;if(off<.03||off>.45)continue;
      const room=()=>{const [u,v]=P(a);let m=99;for(const z of shown){if(z.a-1===i||z.b-1===i)continue;const [p,q]=P(atoms[z.a-1]),[r,s]=P(atoms[z.b-1]),dx=r-p,dy=s-q,t=Math.max(0,Math.min(1,((u-p)*dx+(v-q)*dy)/(dx*dx+dy*dy||1)));m=Math.min(m,Math.hypot(u-p-dx*t,v-q-dy*t))}return m},r0=room(),[g0,n0]=state(i);
      if(r0>8.5)continue;let ok=false;
      for(const k of [1,.92,.84,.76]){a.x=o.x;a.y=o.y+Math.sign(y-o.y)*l*k;const [g,n]=state(i);if(room()>r0+.8&&n<=n0&&g>=Math.min(g0,.8)){ok=true;break}}
      if(!ok){a.x=x;a.y=y}else if(cores[i]){const z=boxAt(i);cores[i]=grown(z)}}
    // The O of a ketone behind the bridge of a ring (drawn with dashes, or a bond in front of it runs across): a little farther out, so
    // that its two lines show
    for(const b of shown){if(b.o!==2||dbl[bonds.indexOf(b)]!=='Dash'&&!shown.some(z=>z!==b&&![z.a,z.b].some(v=>v===b.a||v===b.b)&&cuts(atoms[b.a-1],atoms[b.b-1],z)))continue;for(const [i,j] of [[b.a-1,b.b-1],[b.b-1,b.a-1]]){const a=atoms[i],o=atoms[j];if(a.nei.length!==1||!labelled(a)||hidden.has(i)||head.has(i))continue;
      const l=Math.hypot(a.x-o.x,a.y-o.y)*scale;if(l<1||l>=17.5)continue;const x=a.x,y=a.y,[g0,n0]=state(i);let ok=false;
      for(const w of [17.5,16.5,15.5]){if(w<=l)break;a.x=o.x+(x-o.x)*w/l;a.y=o.y+(y-o.y)*w/l;const [g,n]=state(i);if(n<=n0&&g>=Math.min(g0,1.2)){ok=true;break}}
      if(!ok){a.x=x;a.y=y}else if(cores[i]){const z=boxAt(i);cores[i]=grown(z)}}}
    // An end label that runs over a bond of another part (AcO below a ring whose lowest bond it covers): its own bond gets longer or
    // turns a little, the least that clears it, or it is written to the other side, when it crosses no bond itself and comes closer to no other label
    for(const i of idx){const a=atoms[i],o=lineEnd(i);if(!o||multiple(i))continue;const [g0,n0]=state(i),oi=atoms.indexOf(o);if(!n0||shown.some(z=>z.a-1!==i&&z.b-1!==i&&z.a-1!==oi&&z.b-1!==oi&&cuts(o,a,z)))continue;
      seek(i,o,upright(a,o),[0,.08,.16,.24,.32,-.08,-.16,-.24,-.3],[0,4,-4,8,-8,12,-12],(f,t,g,n)=>n||g<Math.min(g0,1.2)?null:(f<0?3:2)*Math.abs(f)+Math.abs(t)/16)}}
  const inDepthOf=(a,b)=>persp.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1);
  const shownHeads=[...head.keys()].map(j=>[j,z=>headBox(j,z)]);
  atoms.forEach((a,i)=>{
    const id=10+i;
    if(hidden.has(i))return;
    const k=head.get(i);
    if(k){
      const A=atoms[k.attach],left=A.x>a.x+.1,inner=100000+i*1000;
      let f='<n id="'+id+'" p="'+pos(a)+'" NodeType="Fragment"><fragment id="'+(inner)+'">\n';
      k.atoms.forEach((j,m)=>{const b=atoms[j];f+='<n id="'+(inner+1+m)+'" p="'+pos(b)+'"'+(b.z===6?b.iso:' Element="'+b.z+'"'+b.iso+' NumHydrogens="'+b.h+'"')+(b.chg?' Charge="'+b.chg+'"':'')+'/>\n'});
      // (one connection point for each bond that leaves the group: the P of PPh2 may have two)
      const outs=bonds.filter(b=>k.atoms.includes(b.a-1)!==k.atoms.includes(b.b-1)),ecp=inner+1+k.atoms.length,local=j=>inner+1+k.atoms.indexOf(j);
      outs.forEach((b,q)=>{const o=k.atoms.includes(b.a-1)?b.b-1:b.a-1;f+='<n id="'+(ecp+2*q)+'" p="'+pos(atoms[o])+'" NodeType="ExternalConnectionPoint"'+(outs.length>1?' ExternalConnectionNum="'+(q+1)+'"':'')+'/>\n';
        // (a dative bond keeps its direction, from the donor: B is the atom inside when that one gives the pair)
        const P=local(k.atoms.includes(b.a-1)?b.a-1:b.b-1),give=b.o===9&&k.atoms.includes(b.a-1);if(b.o===9&&!arrow(b))giving.add(P);f+='<b id="'+(ecp+2*q+1)+'" B="'+(give?P:ecp+2*q)+'" E="'+(give?ecp+2*q:P)+'"'+(arrow(b)?' Order="dative"':'')+'/>\n'});
      bonds.forEach((b,m)=>{if(k.atoms.includes(b.a-1)&&k.atoms.includes(b.b-1)&&(b.o!==9||arrow(b)||giving.add(local(b.a-1)).add(local(b.b-1))))f+='<b id="'+(ecp+2*outs.length+m)+'" B="'+local(b.a-1)+'" E="'+local(b.b-1)+'" Order="'+(b.o===9?arrow(b)?'dative':1:b.o)+'"/>\n'});
      const {right,gt}=written(k,a);
      // the charge of the group is written at the end of its label (NMe3+), unless it is there or is written for the whole ion
      const net=k.atoms.reduce((c,j)=>c+(atoms[j].chg||0),0),sign=net&&!overall&&!/[+-]$/.test(k.label)&&!k.atoms.some(j=>labs?.[j]?.bare)?(net>0?'+':'-').repeat(Math.abs(net)):'';
      // (the sign of an N that begins the label stands beside the N: N+Me3, not NMe3+)
      const near=sign==='+'&&/^N(?=[A-Z])/.test(gt)&&k.atoms.every(j=>!atoms[j].chg||atoms[j].z===7&&(j===i||k.atoms.length===1));
      // (a carboxylate written backwards has its sign before the first O: -OOC)
      const lead=sign==='-'&&/^O(O|2)C$/.test(gt);
      // (two groups one above the other, BzO and BzO on a chair, in the smaller size where their letters would meet)
      const box=z=>headBox(i,z),meets=z=>shownHeads.some(([j,b])=>j!==i&&!(b(z)[2]<box(z)[0]||b(z)[0]>box(z)[2]||b(z)[3]<box(z)[1]||b(z)[1]>box(z)[3])),gs=meets(10)&&!meets(8)?8:10;
      fronts.push([id,box(gs),k.atoms]);
      const two=!sign&&twoLines(a,gt);if(two){const [u,v]=P(a),way=two.up?'Above':'Below',run=x=>'<s font="3" size="'+gs+'" face="96">'+x+'</s>';
        xml+=f.replace('NodeType="Fragment"','NodeType="Fragment" LabelDisplay="'+way+'"')+'</fragment><t p="'+(u-.36*gs).toFixed(3)+' '+(v+(two.up?-.49:.36)*gs).toFixed(3)+'" LabelJustification="'+way+'" LabelAlignment="'+way+'" LineHeight="variable" LineStarts="'+((two.up?two.rest:a.sym).length+1)+' '+(gt.length+1)+'">'+run(two.up?two.rest+'\n'+a.sym:a.sym+'\n'+two.rest)+'</t></n>\n';return}
      xml+=f.replace('NodeType="Fragment"','NodeType="Fragment" LabelDisplay="'+(right?'Right':'Left')+'"')+'</fragment><t Justification="'+(right?'Right':'Left')+'" LabelJustification="'+(right?'Right':'Left')+'">'+(near?labelRuns('N',gs)+'<s font="3" size="'+gs+'" face="64">+</s>'+labelRuns(gt.slice(1),gs,raised):lead?'<s font="3" size="'+gs+'" face="64">-</s>'+labelRuns(gt,gs,raised):sign.length>1?labelRuns(gt,gs,raised)+'<s font="3" size="'+gs+'" face="64">'+sign.length+sign[0]+'</s>':labelRuns(gt+sign,gs,raised))+'</t></n>\n';
      return;
    }
    // a generic group (R1, X, PG): its text as drawn, on the side away from its bond
    // (at the end of a wavy bond the wave itself says that the rest is left out: ChemDraw would draw a numbered diamond or a second wave at a connection point there)
    if(a.generic===ATTACH){xml+='<n id="'+id+'" p="'+pos(a)+'" '+(wavy.some(q=>q.includes(i))?'NodeType="Unspecified" IgnoreWarnings="yes"':'NodeType="ExternalConnectionPoint" ExternalConnectionType="Wavy" ExternalConnectionNum="'+outNo(i)+'"')+'/>\n';return}
    // (a ball: the bead of a solid support, in its colour)
    // (one on two bonds or more, a place in a ring that is left open: the mark as text)
    if(a.generic?.[0]==='\u25cf'&&a.nei.length>1){xml+='<n id="'+id+'" p="'+pos(a)+'" color="'+colourNo(a.generic.slice(1))+'" NodeType="GenericNickname" GenericNickname="\u25cf"><t p="'+pos(a)+'" LabelJustification="Center" LabelAlignment="Center" Justification="Center"><s font="3" size="14" face="1" color="'+colourNo(a.generic.slice(1))+'">\u25cf</s></t></n>\n';return}
    if(a.generic?.[0]==='\u25cf'){xml+='<n id="'+id+'" p="'+pos(a)+'" color="'+colourNo(a.generic.slice(1))+'" NodeType="ExternalConnectionPoint" ExternalConnectionType="PolymerBead" ExternalConnectionNum="'+outNo(i)+'"/>\n';return}
    if(a.generic){
      // (R1 on a slanted bond from the side away from its digit: the bond points at the R)
      const [ax,ay]=P(a),[bx,by]=a.nei.length===1?P(a.nei[0]):[ax,ay],toR=/^R\d+$/.test(a.generic)&&bx>ax&&(raisedAt(a.generic,raised)>=0?by-ay:ay-by)>.6*(bx-ax);
      let left=a.nei.length===1&&a.nei[0].x>a.x+.1&&!toR&&!/^O[\u03b1\u03b2]-/.test(a.generic);
      if(left&&turnedR.has(i))left=false;
      const gs=/^R\d+$/.test(a.generic)&&a.nei.length===1&&overlaps(i,boxOf(a,a.generic,left,10),0)&&!overlaps(i,boxOf(a,a.generic,left,8),2)?8:10;
      // (HY and YH: the hetero atom is next to the bond)
      const xh=/^(?:H([XY])|([XY])H)$/.exec(a.generic);if(xh&&a.nei.length===1)a.generic=left?'H'+(xh[1]||xh[2]):(xh[1]||xh[2])+'H';
      xml+='<n id="'+id+'" p="'+pos(a)+'" NodeType="GenericNickname"'+(/^R\d*$/.test(a.generic)?'':' IgnoreWarnings="yes"')+' GenericNickname="'+plainDigits(a.generic)+'"'+(a.chg?' Charge="'+a.chg+'"':'')+' LabelDisplay="'+(left?'Right':'Left')+'"><t Justification="'+(left?'Right':'Left')+'" LabelJustification="'+(left?'Right':'Left')+'">'+labelRuns(a.generic,gs,raised)+(a.chg&&!overall?'<s font="3" size="'+gs+'" face="64">'+(Math.abs(a.chg)>1?Math.abs(a.chg):'')+(a.chg>0?'+':'-')+'</s>':'')+'</t></n>\n';return}
    // a group at no fixed place of a ring: its line ends at a point that stands for any of the atoms listed
    // (or for the middle of a double bond or a ring, bonded as a whole)
    if(a.sym==='Md'||a.sym==='No'){xml+='<n id="'+id+'" p="'+pos(a)+'" NodeType="'+(a.sym==='Md'?'Variable':'Multi')+'Attachment" Attachments="'+openAtoms(info,lines.slice(4,4+na).map(s=>[+s.slice(0,10),+s.slice(10,20)]),i).map(j=>10+j).join(' ')+'"/>\n';return}
    if(!labelled(a)){const at=a.chg&&drawnOf(a)?.signAt;if(at){const [u,v]=P(a);signs.push([i,[u+at[0]*14.4,v+at[1]*14.4],a.chg,!!at[2]])}
      xml+='<n id="'+id+'" p="'+pos(a)+'"'+(at?' Charge="'+a.chg+'"':'')+(a.rad?' Radical="Doublet"':'')+'/>\n';return}
    let left=a.nei.length===1 && a.nei[0].x>a.x+.1;
    const d=drawnOf(a),hs=!a.h?'':d?.bare?((d.t||'').match(/H[2-4]?/)?.[0]||''):'H'+(a.h===1?'':a.h);
    // (two lines of text with their alignment: from LabelDisplay alone ChemDraw writes NH in one line)
    const stacked=(up,a,sym,hs,size)=>{const [u,v]=P(a),way=up?'Above':'Below',on=up?hs:sym;return ' LabelDisplay="'+way+'"><t p="'+(u-.36*size).toFixed(3)+' '+(v+(up?-.49:.36)*size).toFixed(3)+'" LabelJustification="'+way+'" LabelAlignment="'+way+'" LineHeight="variable" LineStarts="'+(on.length+1)+' '+(sym.length+hs.length+1)+'"><s font="3" size="'+size+'" face="96">'+(up?hs+'\n'+sym:sym+'\n'+hs)+'</s></t>'};
    // H written above or below the atom symbol (NH with the H underneath); a charged atom keeps the ordinary label, which carries Charge
    const hp=hposOf(a);
    // (a carbon only where the drawing has it so, H2 above the C of a bridge; the + of a carbocation beside the C is a symbol of its own)
    if(hp&&a.h&&(a.z!==6?!a.chg||a.z===7&&a.chg===1&&!overall&&d?.signDir:d?.hpos&&!overall&&Math.abs(a.chg)<2)&&!a.isoN){if(a.chg){const [u,v]=P(a);signs.push([i,d?.signRing?ringAt(a,d.signRing,[u-4,v-(hp==='above'?13:4),u+4,v+(hp==='above'?4:13)]):d?.signDir&&Math.abs(d.signDir[1])>.9&&(d.signDir[1]>0)===(hp==='above')?[u,v+7.2*Math.sign(d.signDir[1])]:beside(a,d?.signDir,hp)||[u+(d?.signDir?.[0]<-.5?-7.2:7.2),v],a.chg,!!d?.signRing])}
      xml+='<n id="'+id+'" p="'+pos(a)+'" Element="'+a.z+'" NumHydrogens="'+a.h+'"'+(a.chg?' Charge="'+a.chg+'"':'')+stacked(hp==='above',a,a.sym,hs,d?.hpos&&a.z===7&&crowded(a,hp)?8:10)+'</n>\n';return}
    // the side written in the drawing: HO and H3C with the H first, OH and CH3 with it last
    // (unless the structure has been turned so that the bonds now come from the side of the H: then away from them)
    const facing=()=>{if(a.nei.length===1){const dx=a.nei[0].x-a.x,dy=a.nei[0].y-a.y;return Math.abs(dx)>.57*Math.hypot(dx,dy)?dx>0:null}
      const w=awayOf(a);return w&&Math.abs(w.x)>.5*Math.hypot(w.x,w.y)?w.x<0:null};
    // Me on a vertical bond: the bond meets the letter it meets in the drawing, where the label then clears its
    // neighbours (at the usual size or the smaller one); otherwise the side that clears them, as before
    const drawnSide=d?.side&&a.nei.length===1&&Math.abs(a.nei[0].x-a.x)<Math.abs(a.nei[0].y-a.y)?d.side==='last':null;
    if(drawnSide!==null&&(!overlaps(i,boxOf(a,textOf(a,drawnSide),drawnSide,10))||(b=>!shown.some(z=>z.a-1!==i&&z.b-1!==i&&segHits(z,b))&&cores.every((c,j)=>j===i||!c||apart(b,c)>=1.2))(boxOf(a,textOf(a,drawnSide),drawnSide,10))||!overlaps(i,boxOf(a,textOf(a,drawnSide),drawnSide,8)))){left=drawnSide}else
    if(d&&a.h&&!d.hpos&&d.t!=='Me'){left=/^H[0-9]?[A-Z]/.test(d.t);const f=facing();
      // (on a slanted bond the side drawn stays where only that side is free)
      // (NH-Het written in one row with a hyphen: the H stays between the N and the group, where there is room for the hyphen)
      const typed=f!==null&&f!==left&&a.nei.length===2&&a.nei.some(o=>(o.x>a.x)===!left&&Math.abs(o.y-a.y)<.12*Math.abs(o.x-a.x)&&head.has(atoms.indexOf(o)))&&!overlaps(i,boxOf(a,textOf(a,left),left,10),3);
      if(f!==null&&!typed){if(f===left||a.nei.length>1||overlaps(i,boxOf(a,textOf(a,left),left,10))||!overlaps(i,boxOf(a,textOf(a,f),f,10)))left=f}
      }else
    if(!d&&awayOf(a)){left=awayOf(a).x<0}else
    // Select the side once, in the document, so the SVG never flips labels independently.
    if(a.h && a.nei.length===1 && Math.abs(a.nei[0].x-a.x)*scale<2){
      const crowd=sign=>atoms.reduce((n,b)=>{
        const dx=sign*(b.x-a.x)*scale,dy=Math.abs(b.y-a.y)*scale;
        return n+(dx>0&&dx<(a.h>1?19:15.5)&&dy<8.7?1:0);
      },0);
      if(crowd(-1)!==crowd(1))left=crowd(-1)<crowd(1);
    }
    // An end label is written to the side where it is clear of its neighbours, in the usual size: HO for an OH that would meet one (the side
    // drawn stays unless the other one is quite free)
    // (right beside the dashes of a hashed bond or a wedge too, which are wider than a line, and the second line of a double bond)
    const broad=(q,[x0,y0,x1,y1])=>shown.some(z=>{if(z.a-1===q||z.b-1===q||!z.d&&!inDepthOf(z.a,z.b))return false;const [p,w]=[P(atoms[z.a-1]),P(atoms[z.b-1])];for(let k=2;k<=12;k++){const t=k/12,x=p[0]+(w[0]-p[0])*t,y=p[1]+(w[1]-p[1])*t,m=.8+1.2*t;if(x>x0-m&&x<x1+m&&y>y0-m&&y<y1+m)return true}return false});
    if(sides.has(i))left=sides.get(i);else if(a.h&&steepEnd(a,.7)){const meets=l=>(b=>overlaps(i,b,1)+innerHits(i,b)+broad(i,b))(boxOf(a,textOf(a,l),l,10)),there=meets(!left);if(there<meets(left)&&(!d||!there))left=!left}
    // (a mass number stands before its symbol: the bonds go to the symbol, the last letter, not to the number)
    if(a.isoN&&!a.h&&!a.chg)left=true;
    let label=textOf(a,left);
    // (a sign drawn in a circle: a symbol of its own where it is drawn, clear of the letters)
    {const q=drawnOf(a)?.signRing;if(q&&Math.abs(a.chg)===1&&!overall&&!a.rad&&/[+-]$/.test(label)){label=label.slice(0,-1);signs.push([i,ringAt(a,q,boxOf(a,label,left,10)),a.chg,true])}}
    // (a sign drawn beyond the dots of a letter stays there)
    {const ds=drawnOf(a)?.dots&&drawnOf(a).dotSign;if(ds&&Math.abs(a.chg)===1&&!overall&&/[+-]$/.test(label)){label=label.slice(0,-1);const q=boxOf(a,label,left,10),at=([s,d],lo,hi)=>s<0?lo-Math.max(4,d*7.2):s>0?hi+Math.max(4,d*7.2):lo+d*(hi-lo);signs.push([i,[at(ds[0],q[0],q[2]),at(ds[1],q[1],q[3])],a.chg])}}
    // (a raised sign that would stand on a bond of the atom is set beside the letters as a symbol of its own, where it is free)
    if(Math.abs(a.chg)===1&&!overall&&!a.rad&&/[+-]$/.test(label)){const bx=boxOf(a,label.slice(0,-1),left,10),right=bx[2],[u,v]=P(a),multiple=(p,q)=>{const i=atoms.indexOf(p)+1,j=atoms.indexOf(q)+1;return bonds.some(b=>b.o>1&&b.o<4&&(b.a===i&&b.b===j||b.a===j&&b.b===i))},clear=(x,y,m)=>a.nei.every(o=>{const [X,Y]=P(o),dx=X-u,dy=Y-v,s=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-u-dx*s,y-v-dy*s)>m+(multiple(a,o)?1.6:0)});
      // (or one drawn to the left of a letter that has bonds on its right side only)
      const e0=drawnOf(a)?.signDir,aside=e0&&(label.length===2||left&&a.h)&&(e0[0]<-.7&&clear(bx[0]-3.6,v,3.6)&&!a.nei.some(o=>P(o)[0]<u-3)||e0[0]<-.55&&e0[1]<-.35&&clear(bx[0]-3,v-3.6,2.9));
      // (the sign drawn right below or above the N of an NH, or a letter without H: kept there)
      const dn=e0&&(a.sym==='N'&&a.h===1||/^(N|O|S|P)$/.test(a.sym)&&!a.h&&label===a.sym+(a.chg>0?'+':'-'))&&Math.abs(e0[1])>.9&&clear(u,v+7.2*Math.sign(e0[1]),2.6)&&!atoms.some(o=>o!==a&&Math.hypot(P(o)[0]-u,P(o)[1]-v-7.2*Math.sign(e0[1]))<6);
      if(dn){label=label.slice(0,-1);signs.push([i,[u,v+7.2*Math.sign(e0[1])],a.chg])}
      else if(aside||!clear(right+2.6,v-3.2,2.9)){const at=[[right+3,v+3.6],[bx[0]-3,v-3.6],[u,v-7.2],[u,v+7.2],[bx[0]-3,v+3.6],[right+3.6,v],[bx[0]-3.6,v]].sort((p,q)=>{const e=drawnOf(a)?.signDir;if(!e)return 0;const c=([x,y])=>Math.round(12*((x-u)*e[0]+(y-v)*e[1])/(Math.hypot(x-u,y-v)||1));return c(q)-c(p)}).find(([x,y])=>clear(x,y,3.6)&&!atoms.some(o=>o!==a&&Math.hypot(P(o)[0]-x,P(o)[1]-y)<7));
        if(at){label=label.slice(0,-1);signs.push([i,at,a.chg])}}}
    // A label that still collides is set slightly smaller, as drawn in many originals.
    // (only when the letters themselves meet: two OH set diagonally, just clear of each other, keep their size)
    const full=boxOf(a,label,left,10),small=boxOf(a,label,left,8),size=a.h&&(overlaps(i,full,1)>0||innerHits(i,full)&&!innerHits(i,small)||a.nei.length===1&&broad(i,full)&&!broad(i,small))&&!overlaps(i,small)||(a.h||a.sym==='H')&&overlaps(i,full,1)>0&&tight(i,small)?8:10;
    fronts.push([id,boxOf(a,label,left,size),[i]]);
    if(a.isoN)label=label.replace(a.isoN+a.sym,'</s><s font="3" size="'+size+'" face="64">'+a.isoN+'</s><s font="3" size="'+size+'" face="96">'+a.sym);
    xml+='<n id="'+id+'" p="'+pos(a)+'" Element="'+a.z+'"'+a.iso+' NumHydrogens="'+a.h+'"'+(a.chg?' Charge="'+a.chg+'"':'')+(a.rad?' Radical="Doublet"':'')+' LabelDisplay="'+(left?'Right':'Left')+'"><t Justification="'+(left?'Right':'Left')+'" LabelJustification="'+(left?'Right':'Left')+'"><s font="3" size="'+size+'" face="96">'+(a.z===1&&drawnOf(a)?.up&&drawnOf(a).idx?'H</s><s font="3" size="'+size+'" face="64">'+drawnOf(a).idx:Math.abs(a.chg)>1&&!overall?label.replace(/[+-]+$/,'')+'</s><s font="3" size="'+size+'" face="64">'+Math.abs(a.chg)+(a.chg>0?'+':'-'):label)+'</s>'+(dots?.[i]?.ox&&!a.chg||asideIn(a,i)?'<s font="3" size="'+size+'" face="64">'+(dots?.[i]?.ox||drawnOf(a).aside)+'</s>':'')+'</t></n>\n';
  });
  // (atom labels carry LabelDisplay and LabelJustification: without them ChemDraw turns NH2 into H2N, OH into HO, by its own rule)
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
  const isBehind=({a,b})=>{const x=behind.find(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1);return x?x[2]||1:0};
  // wedges that show depth, not a configuration: [narrow, wide], a third entry 'hash' for a hashed one (at a metal)
  const inDepth=(a,b)=>{const x=persp.find(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1);return x?(x[2]==='hash'?'WedgedHash':'Wedge')+(x[0]===a-1?'Begin':'End'):''};
  // (the line to the middle of a ring, dashed or not, runs over the ring's plain lines and behind its bold front ones)
  const toHub=({a,b,tie})=>!tie&&[a,b].some(v=>info.atoms[v-1].z===102),dashed=Object.values(dbl).includes('Dash')||bonds.some(toHub),layer=({a,b,tie},i)=>!dashed?0:dbl[i]==='Dash'||toHub({a,b,tie})?.5:dbl[i]==='Ring'&&!inDepth(a,b)&&!bold.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?.9:0;
  // (a line of one width all along, bold or of dashes, is shown so also where the MOL file has a wedge)
  const even=(a,b)=>bold.some(([p,q,,e])=>e&&(p===a-1&&q===b-1||p===b-1&&q===a-1));
  // (a dashed line along the inside of a delocalised bond)
  const soft=i=>/^Dash(Left|Right)$/.test(dbl[i]||'');
  atoms.forEach((a,i)=>{if(a.chg&&drawnOf(a)?.bare||a.h&&plainIso(a))giving.add(10+i)});
  const inOrder=bonds.map((x,i)=>[x,i,(dashed&&(toHub(x)||dbl[i]==='Ring')?0:isBehind(x))+layer(x,i)]).sort((p,q)=>q[2]-p[2]);
  // (a short bond behind another one of which the usual white margin would leave next to nothing: the margin of the line in front gets narrower,
  // then the dashes of a hashed one closer, until three dashes, or a piece of the line on both sides, are seen)
  const nearer=closeCrossings(inOrder.filter(([{a,b,tie}])=>!tie&&!hidden.has(a-1)&&!hidden.has(b-1)).map(([{a,b,o,d},i])=>{
    const ends=[a,b].map(v=>({p:P(atoms[v-1]),box:head.has(v-1)?boxOf(atoms[v-1],head.get(v-1).label,!!head.get(v-1).last,10):labelled(atoms[v-1])?boxOf(atoms[v-1],textOf(atoms[v-1],false),false,10):null})),side=dbl[i]||(o===2?autoDbl({a,b}):'');
    return {i,a,b,ends,hash:o===1&&(d>1&&!plain.includes(a-1)||/^WedgedHash/.test(inDepth(a,b))),back:/End$/.test(inDepth(a,b)),lines:o===2?/Left$/.test(side)?[-2.592,0]:/Right$/.test(side)?[0,2.592]:[-1.296,1.296]:o===3?[-2.592,2.592]:[0,0]}}));
  inOrder.forEach(([{a,b,o,d,tie},i])=>{
    if(tie||hidden.has(a-1)||hidden.has(b-1))return;
    // (at a label with several bonds, which of its connection points)
    const ext=v=>{const k=head.get(v-1);if(!k)return 0;const outs=bonds.filter(b=>k.atoms.includes(b.a-1)!==k.atoms.includes(b.b-1));return outs.length>1?outs.findIndex(x=>x.a===a&&x.b===b)+1:0},ea=ext(a),eb=ext(b);
    if(o===9&&!/^Arrow/.test(dbl[i]||''))giving.add(9+a).add(9+b);
    // (the pair that an N, O or P gives to a metal: ChemDraw shows its dative bond as an arrow, so one drawn as a line is written as a
    // single bond, without the warning about the valence of the atom that gives the pair)
    const into=/^Arrow/.test(dbl[i]||''),turn=dbl[i]==='ArrowBack',e1=turn?eb:ea,e2=turn?ea:eb;
    xml+='<b id="'+(10+na+i)+'" B="'+(9+(turn?b:a))+'" E="'+(9+(turn?a:b))+(e1?'" BeginExternalNum="'+e1:'')+(e2?'" EndExternalNum="'+e2:'')+'" Order="'+(into?'dative':o===9?1:dbl[i]==='Ring'||soft(i)?'1.5':o)+'"'+(soft(i)?' Display2="Dash" DoublePosition="'+cdxSide(dbl[i].slice(4))+'"':'')+(d&&o===1&&!plain.includes(a-1)&&!even(a,b)?' Display="'+(d===1?'WedgeBegin':'WedgedHashBegin')+'"':(o===1||o===9||dbl[i]==='Ring')&&inDepth(a,b)?' Display="'+inDepth(a,b)+'"':o===2&&/^Wedge(Begin|End)/.test(inDepth(a,b))?' Display="Bold"':bold.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?' Display="'+(bold.find(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)[2]==='hash'?'Hash':'Bold')+'"':(o===1||o===2)&&wavy.some(([p,q])=>p===a-1&&q===b-1||p===b-1&&q===a-1)?' Display="Wavy"':o!==2&&dbl[i]==='Dash'?' Display="Dash"':'')+(o===2&&dbl['D'+i]?' Display="Dash" Display2="Dash"':'')+(o===2&&dbl[i]!=='Ring'&&!soft(i)&&(dbl[i]||autoDbl({a,b}))?' DoublePosition="'+cdxSide(dbl[i]||autoDbl({a,b}))+'"':'')+(nearer.get(i)||'')+'/>\n';
  });
  // the dot of a radical: on the side away from the bonds, clear of the label (a symbol tied to the atom, as ChemDraw writes it)
  // (dots read around the letters of the drawing keep their places there: lone pairs and the unpaired electron, each dot by itself;
  // they belong to the structure and stay when its labels are written another way)
  const dotted=new Set();atoms.forEach((a,i)=>{const ds=!hidden.has(i)&&dots?.[i]?.dots;if(!ds)return;dotted.add(i);
    const name=a.generic||textOf(a,false).replace(/[+-]+$/,''),[x0,y0,x1,y1]=boxOf(a,name,false,10),edge=([s,d],lo,hi,k=0)=>s<0?lo-Math.max(1.8,d*7.2):s>0?hi+k+Math.max(1.8,d*7.2):lo+d*(hi-lo);
    const pts=ds.map(([h,v])=>[edge(h,x0,x1,a.chg&&!overall&&!dots[i].dotSign?1.8:0),edge(v,y0,y1)]),alone=pts.findIndex((p,j)=>pts.every((q,k)=>k===j||Math.hypot(p[0]-q[0],p[1]-q[1])>4.2));
    pts.forEach(([cx,cy],j)=>{xml+='<graphic id="'+(200000+i*10+j)+'" BoundingBox="'+[cx,cy,cx,cy+1.6].map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Symbol" SymbolType="Electron"'+(a.rad&&j===alone?'><represent attribute="Radical" object="'+(10+i)+'"/></graphic>\n':'/>\n')})});
  atoms.forEach((a,i)=>{if(!a.rad||hidden.has(i)||dotted.has(i))return;const [x,y]=P(a),lab=labelled(a);let dx=0,dy=0;for(const o of a.nei){const l=Math.hypot(o.x-a.x,o.y-a.y)||1;dx-=(o.x-a.x)/l;dy-=(o.y-a.y)/l}
    const l=Math.hypot(dx,dy);if(l<.2){dx=0;dy=1}else{dx/=l;dy/=l}
    // (beside letters: at the corner, or above or below them, that is farthest from every bond, the upper right one first)
    if(lab){const w=a.h?3.2:width(textOf(a,false),10)/2-1,gap=([p,q])=>{const l=Math.hypot(p,q);return Math.min(...a.nei.map(o=>{const m=Math.hypot(o.x-a.x,o.y-a.y)||1;return Math.acos(Math.max(-1,Math.min(1,(p*(o.x-a.x)+q*(o.y-a.y))/l/m)))}))};
      let best=null;for(const p of [[w,-5.6],[-w,-5.6],[0,-6.6],[w,6],[-w,6],[0,7]]){const g=gap(p);if(!best||g>best.g+.12)best={p,g}}[dx,dy]=best.p}
    const d=lab?1:4.6,cx=x+dx*d,cy=y+dy*d,id=10+na+nb+40+i;
    xml+='<graphic id="'+id+'" BoundingBox="'+[cx,cy,cx,cy+1.6].map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Symbol" SymbolType="Electron"><represent attribute="Radical" object="'+(10+i)+'"/></graphic>\n'});
  // A repeat bracket around one chain atom: two round brackets across its bonds and the group they enclose
  // (a number is a repeat count, a letter an SRU label; ChemDraw writes the label at the closing bracket)
  // (ChemDraw gives a charge sign to the atom nearest to its middle, whatever object it names: where another atom is nearer, the sign goes to the
  // place next to it from which its own atom is the nearest, clear of the letters, of the bonds and of the other signs)
  const settled=(i,[x,y],ring)=>{const O=atoms.map((a,k)=>hidden.has(k)?null:P(a)),[u,v]=O[i]||P(atoms[i]),r=ring?3.6:2.4,gap=(p,q,X,Y)=>{const dx=q[0]-p[0],dy=q[1]-p[1],s=Math.max(0,Math.min(1,((X-p[0])*dx+(Y-p[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(X-p[0]-dx*s,Y-p[1]-dy*s)},
      own=(X,Y,m)=>{const d=Math.hypot(X-u,Y-v);return O.every((p,k)=>!p||k===i||Math.hypot(X-p[0],Y-p[1])>d+m)},
      // (the letters of the atom itself without the sign, which is no longer written there)
      boxes=cores.map((b,k)=>b&&k===i&&b[2]-b[0]>8.5?[b[0],b[1],b[2]-width('+',10),b[3]]:b),
      others=signs.filter(s=>s[0]!==i),apart=(X,Y)=>others.every(s=>Math.hypot(X-s[1][0],Y-s[1][1])>r+(s[3]?3.6:2.4)),
      free=(X,Y)=>apart(X,Y)&&boxes.every(b=>!b||Math.hypot(Math.max(b[0]-X,0,X-b[2]),Math.max(b[1]-Y,0,Y-b[3]))>r)&&shown.every(b=>gap(P(atoms[b.a-1]),P(atoms[b.b-1]),X,Y)>r+(b.o>1?1.6:.4));
    if(own(x,y,.3))return [x,y];
    const d0=Math.hypot(x-u,y-v),w0=Math.atan2(y-v,x-u);let best=null;
    for(const strict of [true,false]){for(let k=-36;k<=36;k++)for(let d=5;d<=Math.max(d0,11);d+=.4){const w=w0+k*Math.PI/36,X=u+d*Math.cos(w),Y=v+d*Math.sin(w),cost=Math.hypot(X-x,Y-y);if((!best||cost<best.cost)&&own(X,Y,.8)&&(strict?free(X,Y):apart(X,Y)&&!boxes.some(b=>b&&X>b[0]-r&&X<b[2]+r&&Y>b[1]-r&&Y<b[3]+r)))best={cost,at:[X,Y]}}if(best)break}
    return best?.at||[x,y]};
  for(const s of signs)s[1]=settled(s[0],s[1],s[3]);
  // (ChemDraw draws a sign as large as this box is long: the ring by its diameter, a sign without one about half as wide)
  for(const [i,[x,y],c,ring] of signs)xml+='<graphic id="'+(300000+i)+'" BoundingBox="'+[x,y,x,y+(ring?7.2:8)].map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Symbol" SymbolType="'+(ring?'Circle':'')+(c>0?'Plus':'Minus')+'"><represent attribute="Charge" object="'+(10+i)+'"/></graphic>\n';
  let extra='';
  // the circle of a ring whose bonds are all aromatic ones: an ellipse that lies in the ring as the ring is drawn
  {const near=new Map();bonds.forEach(({a,b},i)=>{if(dbl[i]!=='Ring'||hidden.has(a-1)||hidden.has(b-1))return;for(const [p,q] of [[a-1,b-1],[b-1,a-1]]){if(!near.has(p))near.set(p,[]);near.get(p).push(q)}});
    const seen=new Set();const walk=q=>{for(const w of near.get(q[q.length-1])){if(w===q[0]&&q.length>=5){const k=q.slice().sort((x,y)=>x-y).join();if(!seen.has(k)){seen.add(k);circle(q)}}else if(q.length<6&&w>q[0]&&!q.includes(w))walk([...q,w])}};
    const circle=q=>{const ps=q.map(i=>P(atoms[i])),n=ps.length,cx=ps.reduce((s,p)=>s+p[0],0)/n,cy=ps.reduce((s,p)=>s+p[1],0)/n;let xx=0,yy=0,xy=0;for(const [x,y] of ps){xx+=(x-cx)**2/n;yy+=(y-cy)**2/n;xy+=(x-cx)*(y-cy)/n}
      const m=(xx+yy)/2,h=Math.hypot((xx-yy)/2,xy),g=.5*Math.atan2(2*xy,xx-yy),A=.62*Math.sqrt(2*(m+h)),B=.62*Math.sqrt(2*Math.max(0,m-h)),f=v=>v.toFixed(3),ux=Math.cos(g),uy=Math.sin(g),round=B>.985*A;
      extra+='<graphic id="'+(400000+seen.size)+'" BoundingBox="'+[cx+A*ux,cy+A*uy,cx,cy].map(f).join(' ')+'" GraphicType="Oval"'+(round?' OvalType="Circle"':'')+' Center3D="'+f(cx)+' '+f(cy)+' 0" MajorAxisEnd3D="'+f(cx+A*ux)+' '+f(cy+A*uy)+' 0" MinorAxisEnd3D="'+f(cx-B*uy)+' '+f(cy+B*ux)+' 0"/>\n'};
    for(const v of near.keys())walk([v])}
  // (a bracket opens to the side that its line, from the first point to the second, has on its right hand: the two points are set so that this is the atom inside)
  const opened=(b,[x,y])=>(b[1]-b[3])*(x-(b[0]+b[2])/2)+(b[2]-b[0])*(y-(b[1]+b[3])/2)<0?[b[2],b[3],b[0],b[1]]:b;
  // (the two brackets of a pair are level, unless they are drawn at clearly different heights)
  const level=([p,q])=>{if([p,q].some(b=>Math.abs(b[0]-b[2])>.01))return;const at=b=>[Math.min(b[1],b[3]),Math.max(b[1],b[3])],[u,v]=[at(p),at(q)];if(u.some((y,k)=>Math.abs(y-v[k])>4))return;
    for(const b of [p,q]){const up=b[1]>b[3];[b[up?3:1],b[up?1:3]]=u.map((y,k)=>(y+v[k])/2)}};
  // (the number of a bracket is a text of its own: ChemDraw shows none for a bracket that comes with a count only.
  // It stands behind the foot of the last bracket, below a bond that runs past there)
  const footed=(id,text,boxes)=>{if(!text)return;const [x1,y1,x2,y2]=boxes.reduce((p,q)=>q[0]+q[2]>p[0]+p[2]?q:p),x=(y1>y2?x1:x2)+2.5,w=5*String(text).length;let y=Math.max(y1,y2)+3.5;
    const hit=()=>bonds.some(({a,b})=>{const [ax,ay]=P(atoms[a-1]),[bx,by]=P(atoms[b-1]);for(let k=0;k<=24;k++){const u=ax+(bx-ax)*k/24,v=ay+(by-ay)*k/24;if(u>x-1&&u<x+w+1&&v>y-6.6&&v<y+1)return true}return false});
    for(let k=0;k<18&&hit();k++)y+=.5;
    extra+='<t id="'+id+'" p="'+x.toFixed(3)+' '+y.toFixed(3)+'" Justification="Left"><s font="3" size="7.5">'+text+'</s></t>\n'};
  bracketList(bracket).forEach((bk,no)=>{const ins=bracketAtoms(bk).filter(i=>!hidden.has(i)),ties=bracketTies(bk,bonds.map(({a,b})=>[a-1,b-1]));
    // (a pair round a ligand: each where it stands in the drawing, with all the bonds it crosses)
    if(bk.frame){const id=6001+20*no,at=bk.frame.map(s=>{const [ax,ay]=P(atoms[s.inner]),[bx,by]=s.outer===undefined?[ax+s.side*14.4,ay]:P(atoms[s.outer]),f=s.f??1,x=ax+(bx-ax)*f,y=ay+(by-ay)*f;return [x,y-s.up*14.4,x,y+s.down*14.4]}),mid=(at[0][0]+at[1][0])/2;
      level(at);
      at.forEach((b,j)=>{extra+='<graphic id="'+(id+j)+'" BoundingBox="'+opened(b,[mid,(b[1]+b[3])/2]).map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Bracket" BracketType="Square"/>\n'});let c=id+5;
      extra+='<bracketedgroup id="'+(id+2)+'" BracketedObjectIDs="'+ins.map(i=>10+i).join(' ')+'" '+(bk.numeric?'BracketUsage="MultipleGroup" RepeatCount="'+bk.label+'"':'BracketUsage="SRU" RepeatPattern="HeadToTail" SRULabel="'+bk.label+'"')+'>'+at.map((b,j)=>'<bracketattachment id="'+(id+3+j)+'" GraphicID="'+(id+j)+'">'+
        ties.filter(([,p,q])=>(P(atoms[p])[0]+P(atoms[q])[0])/2<mid===!j).map(([i,p])=>'<crossingbond id="'+(c++)+'" BondID="'+(10+na+i)+'" InnerAtomID="'+(10+p)+'"/>').join('')+'</bracketattachment>').join('')+'</bracketedgroup>\n';footed(id+19,bk.label,at);return}
    if(ties.length!==2||ties.some(([,p,q])=>hidden.has(p)||hidden.has(q)))return;const att=[],id=6001+20*no;
    for(const [i,k,o] of ties){const [ax,ay]=P(atoms[k]),[bx,by]=P(atoms[o]),l=Math.hypot(bx-ax,by-ay)||1,D=bk.ties?.find(t=>t.inner===k&&t.outer===o);let mx=(ax+bx)/2,box;
      if(D){let x=ax+(bx-ax)*D.f+(D.side||0)*14.4;const y=ay+(by-ay)*D.f;
        // (clear of the letters of the atom inside it, where the bond leaves room for that)
        if(labelled(atoms[k])&&Math.abs(by-ay)<.5*Math.abs(bx-ax)){const q=boxOf(atoms[k],atoms[k].generic||textOf(atoms[k],false),false,10),s=Math.sign(bx-ax),e=s>0?q[2]+1.5:q[0]-1.5;if(s*(e-x)>0&&s*(bx-e)>3)x=e}
        mx=x;box=[x,y-D.up*14.4,x,y+D.down*14.4]}
      else{const up=Math.abs(by-ay)<=Math.abs(bx-ax)*Math.tan(Math.PI/3),
        // (an upright bracket stands level with the atom inside it, as drawn, and reaches past the bond it crosses)
        my=up&&ins.length===1?ay:(ay+by)/2,h=Math.max(bk.size?bk.size*14.4/2:8.6,up?1.2*Math.abs(by-ay)/2:0);
      // (upright across a bond within 60 degrees of horizontal, as brackets are usually drawn; across the bond otherwise)
      box=up?[mx,my-h,mx,my+h]:[mx+(by-ay)/l*h,my-(bx-ax)/l*h,mx-(by-ay)/l*h,my+(bx-ax)/l*h]}
      att.push({i,k,mx,box:opened(box,[ax,ay])})}
    att.sort((p,q)=>p.mx-q.mx);level(att.map(t=>t.box));
    att.forEach((t,j)=>{extra+='<graphic id="'+(id+j)+'" BoundingBox="'+t.box.map(v=>v.toFixed(3)).join(' ')+'" GraphicType="Bracket" BracketType="'+(bk.square?'Square':'Round')+'"/>\n'});
    extra+='<bracketedgroup id="'+(id+2)+'" BracketedObjectIDs="'+ins.map(i=>10+i).join(' ')+'" '+(bk.numeric?'BracketUsage="MultipleGroup" RepeatCount="'+bk.label+'"':bk.label?'BracketUsage="SRU" RepeatPattern="HeadToTail" SRULabel="'+bk.label+'"':'BracketUsage="Unspecified"')+'>'+
      att.map((t,j)=>'<bracketattachment id="'+(id+3+2*j)+'" GraphicID="'+(id+j)+'"><crossingbond id="'+(id+4+2*j)+'" BondID="'+(10+na+t.i)+'" InnerAtomID="'+(10+t.k)+'"/></bracketattachment>').join('')+'</bracketedgroup>\n';footed(id+19,bk.label,att.map(t=>t.box))});
  // the arcs between two atoms: curves on the page, in pieces of at most 60 degrees (handle, point, handle for every point)
  arcs.forEach(([i,j,sweep,tail,near],no)=>{const [ax,ay]=P(atoms[i]),[bx,by]=P(atoms[j]);
    // (a hydrogen bond: a dashed line that ends beside the letters)
    if(sweep==='hbond'){
      // (from the side where the label now has its H, which turns with the structure)
      const side=(tail[0]||tail[1])&&atoms[i].h&&(xml.split('<n id="'+(10+i)+'" ')[1]||'').match(/^[^>]*LabelDisplay="(\w+)"/)?.[1],[hx,hy]=side==='Right'?[-1,0]:side==='Left'?[1,0]:side==='Above'?[0,-1]:side==='Below'?[0,1]:tail,x=ax+7.2*hx,y=ay+9*hy,l=Math.hypot(bx-x,by-y);if(l<13)return;const u=(bx-x)/l,v=(by-y)/l;extra+='<graphic id="'+(420000+no)+'" BoundingBox="'+[x+u*(near||5),y+v*(near||5),bx-u*(near||5.2),by-v*(near||5.2)].map(q=>q.toFixed(3)).join(' ')+'" LineType="Dashed" GraphicType="Line"/>\n';return}
    // (the rest of a bond beyond the wavy line drawn on it: it goes on from that line)
    if(sweep==='tail'){const l=Math.hypot(ax-bx,ay-by)||1,u=(ax-bx)/l,v=(ay-by)/l,e=Math.max(9.5,14.4*tail+2.5);extra+='<graphic id="'+(420000+no)+'" BoundingBox="'+[ax+u*1.2,ay+v*1.2,ax+u*e,ay+v*e].map(q=>q.toFixed(3)).join(' ')+'" GraphicType="Line"/>\n';return}
    const round=(id,ax,ay,bx,by,sweep,dash)=>{const k=1/Math.tan(sweep/2)/2,cx=(ax+bx)/2-(by-ay)*k,cy=(ay+by)/2+(bx-ax)*k,n=Math.max(1,Math.ceil(Math.abs(sweep)/(Math.PI/3))),h=4/3*Math.tan(sweep/n/4),out=[];
    for(let q=0;q<=n;q++){const g=sweep*q/n,c=Math.cos(g),s=Math.sin(g),vx=(ax-cx)*c-(ay-cy)*s,vy=(ax-cx)*s+(ay-cy)*c,x=cx+vx,y=cy+vy,l=q?h:0,r=q<n?h:0;out.push(x+vy*l,y-vx*l,x,y,x-vy*r,y+vx*r)}
    const xs=out.filter((_,q)=>q%2===0),ys=out.filter((_,q)=>q%2);
    extra+='<curve id="'+id+'" BoundingBox="'+[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].map(v=>v.toFixed(3)).join(' ')+'" FillType="None" CurveType="0"'+(dash?' LineType="Dashed"':'')+' CurvePoints="'+out.map(v=>v.toFixed(3)).join(' ')+'"/>\n'};
    round(420000+no,ax,ay,bx,by,sweep,tail==='dash');
    // (the letter of the ring, and the group on a line across the arc with its brackets and its number, where the drawing has them)
    if(!tail||tail==='dash')return;const at=([,u,v])=>[ax+(bx-ax)*u-(by-ay)*v,ay+(by-ay)*u+(bx-ax)*v],id=430000+10*no,f=v=>v.toFixed(3),text=(id,x,y,runs)=>{extra+='<t id="'+id+'" p="'+f(x)+' '+f(y)+'">'+runs.map(([s,size,face])=>'<s font="3" size="'+size+'"'+(face?' face="'+face+'"':'')+'>'+s+'</s>').join('')+'</t>\n'};
    {const [x,y]=at(tail.letter);text(id,x-3.4,y+3.6,[[tail.letter[0],10]])}
    if(tail.group){const [x,y]=at(tail.group),[t,...d]=tail.group[0],[p,q]=tail.line.map(e=>at([0,...e])),l=Math.hypot(x-p[0],y-p[1])||1,u=(x-p[0])/l,v=(y-p[1])/l,e=l-Math.min(5/Math.max(Math.abs(u),.01),5/Math.max(Math.abs(v),.01)),[lx,ly]=at(tail.letter);let g=0;while(g<3&&Math.abs(p[0]+u*g-lx)<5&&Math.abs(p[1]+v*g-ly)<5.2)g+=.25;
      extra+='<graphic id="'+(id+1)+'" BoundingBox="'+[p[0]+u*g,p[1]+v*g,p[0]+u*e,p[1]+v*e].map(f).join(' ')+'" GraphicType="Line"/>\n';
      text(id+2,x-3.6,y+3.6,[[t,10],...(d.length?[[d.join(''),10,64]]:[])]);
      if(tail.pair)tail.pair.forEach((b,q)=>{const [s,e]=b.map(z=>at([0,...z])),x=q?Math.max((s[0]+e[0])/2,at(tail.group)[0]+(d.length?9:5)):(s[0]+e[0])/2,h=Math.max(8,(e[1]-s[1])/2),y=(s[1]+e[1])/2;round(id+3+q,x,y-h,x,y+h,q?1.1:-1.1);
        if(q)text(id+5,x+1.5,y+h+1,[[tail.count[0],7.5,2]])})}});
  // the star written beside a stereocentre
  // the oxidation state of a metal in Roman figures, raised beside its symbol
  atoms.forEach((a,i)=>{const d=drawnOf(a);if(!d?.aside||hidden.has(i)||asideIn(a,i))return;const [u,v]=P(a),x=u+d.asideAt[0]*14.4-1.05*d.aside.length;
    // (close behind the symbol, whose middle stands at the atom, where the letters of the picture are wider)
    extra+='<t id="'+(510000+i)+'" p="'+(d.asideAt[0]>0?Math.min(x,u+width(textOf(a,false),10)/2+.5):x).toFixed(3)+' '+(v+d.asideAt[1]*14.4+1.5).toFixed(3)+'"><s font="3" size="7.5">'+d.aside+'</s></t>\n'});
  atoms.forEach((a,i)=>{const ball=a.generic?.[0]==='\u25cf'&&a.nei.length>1;if(!ball&&!drawnOf(a)?.spot||hidden.has(i))return;const [u,v]=P(a),c=ball?a.generic.slice(1):true,r=ball?4.4:1.9,f=v=>v.toFixed(3);extra+='<graphic id="'+(510000+i)+'"'+(c===true?'':' color="'+colourNo(c)+'"')+' BoundingBox="'+[u+r,v,u,v].map(f).join(' ')+'" GraphicType="Oval" OvalType="Circle Filled" Center3D="'+f(u)+' '+f(v)+' 0" MajorAxisEnd3D="'+f(u+r)+' '+f(v)+' 0" MinorAxisEnd3D="'+f(u)+' '+f(v+r)+' 0"/>\n'});
  atoms.forEach((a,i)=>{const at=drawnOf(a)?.starAt;if(!at||hidden.has(i))return;const [u,v]=P(a);extra+='<t id="'+(500000+i)+'" p="'+(u+at[0]*14.4-1.95).toFixed(3)+' '+(v+at[1]*14.4+5.1).toFixed(3)+'"><s font="3" size="10">*</s></t>\n'});
  if(giving.size)xml=xml.replace(/<n id="(\d+)" (?=[^>]*(?:Element="(?:5|6|7|8|15|16|17|34|35|52|53)"|NodeType="Fragment"))/g,(q,id)=>giving.has(+id)?q+'IgnoreWarnings="yes" ':q);
  // the thick front edge of a ring (bold bonds, and wedges that meet one with their wide end) is perspective, not a stereo centre: no red marks on it in ChemDraw
  {const at={},of=q=>[/ B="(\d+)"/,/ E="(\d+)"/,/ Display="(\w+)"/].map(r=>q.match(r)?.[1]),wide=q=>{const [B,E,d]=of(q);return d==='Bold'?[B,E]:d==='WedgeBegin'?[E]:d==='WedgeEnd'?[B]:[]},all=xml.match(/<b [^>]*>/g)||[];
    for(const q of all)for(const n of wide(q))at[n]=(at[n]||0)+1;
    xml=xml.replace(/<b [^>]*>/g,q=>wide(q).some(n=>at[n]>1)||of(q)[2]==='Bold'?q.replace(/^<b id="\d+"/,'$& IgnoreWarnings="yes"'):q)}
  // a plain bond of another part that runs right through the letters of a group (the C5-C6 bond behind the TBSO of a sugar): broken there,
  // as in the drawings; not where any other bond comes near
  for(const [id,[x0,y0,x1,y1],own] of fronts)bonds.forEach((b,i)=>{if(b.o!==1||!shown.includes(b)||own.includes(b.a-1)||own.includes(b.b-1))return;const [px,py]=P(atoms[b.a-1]),[qx,qy]=P(atoms[b.b-1]),inside=(e,h)=>{let t0=0,t1=1;for(const [u,d,lo,hi] of [[px,qx-px,x0-e,x1+e],[py,qy-py,y0-h,y1+h]]){if(Math.abs(d)<1e-6){if(u<lo||u>hi)t1=-1;continue}const m=(lo-u)/d,n=(hi-u)/d;t0=Math.max(t0,Math.min(m,n));t1=Math.min(t1,Math.max(m,n))}return [t0,t1]},[t0,t1]=inside(.6,1.25),[i0,i1]=inside(-.5,-.6);
    // (a line that only passes beside the letters stays whole)
    if(i1<=i0||t1-t0<.1||t0<.05||t1>.95||t1-t0>.75||!new RegExp('<b id="'+(10+na+i)+'" [^>]*Order="1"/>').test(xml))return;const X=[t0,t1].map(t=>px+(qx-px)*t),Y=[t0,t1].map(t=>py+(qy-py)*t),up=Math.abs(qy-py)>Math.abs(qx-px),
      r=[Math.min(...X)-(up?1.2:0),Math.min(...Y)-(up?0:1.2),Math.max(...X)+(up?1.2:0),Math.max(...Y)+(up?0:1.2)];
    if(!shown.some(z=>z!==b&&segHits(z,r)))covers.push([id,r])});
  // (from the back to the front: the bonds, the white box, the label)
  // every object at a height of its own (at most 32767, the number has 16 bits): with one height for several of them ChemDraw may take them in another order
  if(covers.length){let z=10;xml=xml.replace(/<b id="\d+"/g,q=>q+' Z="'+(z++)+'"');z=9000;for(const id of new Set(covers.map(c=>c[0])))xml=xml.replace('<n id="'+id+'"','<n id="'+id+'" Z="'+(z++)+'"');
    covers.forEach(([,r],j)=>{extra+='<graphic id="'+(520000+j)+'" BoundingBox="'+r.map(v=>v.toFixed(3)).join(' ')+'" Z="'+(5000+j)+'" color="2" GraphicType="Rectangle" RectangleType="Filled"/>\n'})}
  return coloured(xml+'</fragment>'+extra+'</page></CDXML>\n');
}
function square(img,padding=0){
  const c=document.createElement('canvas'); c.width=c.height=384;
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,384,384);
  const scale=(384-2*padding)/Math.max(img.naturalWidth,img.naturalHeight);
  const w=scale*img.naturalWidth,h=scale*img.naturalHeight;
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,(384-w)/2,(384-h)/2,w,h);
  return c;
}

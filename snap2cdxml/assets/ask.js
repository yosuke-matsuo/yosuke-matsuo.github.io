'use strict';
// One question about one doubtful spot, for a drawing from which nothing could be built. The place where the building stopped is looked
// at: what may stand there is a short list of small changes to the traced drawing (another letter, a label kept as text or left out, a
// mark left out, a bond drawn plain, bold or hashed, two places joined). Each is built; those that give a structure are the answers
// offered. The one who drew or knows the structure decides: nothing is ranked as likely, nothing is chosen beforehand, and what the
// ink itself contradicts is not offered.
const ASK_BUILDS=30,ASK_WAYS=5;
const askMid=b=>({x:b.x+b.w/2,y:b.y+b.h/2}),askGap=(l,p)=>Math.min(...l.boxes.map(b=>toBox(b,p)));
// The drawing without some of its ink (px: every second pixel of it, as the building looks at it) and without some of its labels
function withoutInk(t,px,labels=[]){
  const {W,H}=t,at=new Set(),boxes=labels.flatMap(l=>l.boxes);for(const k of px)for(let v=-1;v<2;v++)for(let u=-1;u<2;u++){const x=k%W+u,y=(k-k%W)/W+v;if(x>=0&&y>=0&&x<W&&y<H)at.add(y*W+x)}
  const wipe=m=>{const o=clearBoxes(m,W,H,boxes);for(const k of at)o[k]=0;return o},hit=b=>boxes.some(q=>toBox(q,b)<=0)||at.has(Math.round(b.y)*W+Math.round(b.x));
  return {...t,...eachMask(t,wipe),labels:t.labels.filter(l=>!labels.includes(l)),blobs:(t.blobs||[]).filter(b=>!hit(b)),numbers:(t.numbers||[]).filter(b=>!hit(askMid(b)))}}
// The signs of one line of print around a label: [{b: its box, ch: the letter read, l: its label}], from left to right, up to the first
// wide space on both sides; marks that were not read as letters are signs too, a line of the drawing is none
function printRow(t,l0,dash){
  const {W,H,cap}=t,own=t.labels.flatMap(l=>l.boxes.map((b,i)=>({b,l,ch:l.boxes.length===l.text.length?l.text[i]:''}))),st=components(t.weak,W,H).stats.filter(Boolean),
    marks=st.filter(s=>s.h<=1.5*cap&&s.w<=1.5*cap&&(s.h>=.3*cap||dash&&s.w>=.2*cap&&s.w<.6*cap&&s.h>=.05*cap)&&!own.some(o=>boxToBox(o.b,s)<=0)).map(s=>({b:{x:s.x,y:s.y,w:s.w,h:s.h},ch:'',l:null})),
    base=Math.max(...l0.boxes.map(b=>b.y+b.h)),top=Math.min(...l0.boxes.map(b=>b.y)),all=[...own,...marks].filter(m=>{const c=m.b.y+m.b.h/2;return c>top-.25*cap&&c<base+.4*cap}).sort((p,q)=>p.b.x-q.b.x);
  let row=all.filter(m=>m.l?m.l===l0:l0.boxes.some(b=>boxToBox(b,m.b)<=0));if(!row.length)return [];
  for(let more=true;more;){more=false;const x0=Math.min(...row.map(m=>m.b.x)),x1=Math.max(...row.map(m=>m.b.x+m.b.w));
    for(const m of all)if(!row.includes(m)){const g=m.b.x>x1-.2*cap?m.b.x-x1:x0-m.b.x-m.b.w;if(g>-.25*cap&&g<.34*cap&&(m.b.x>=x1-.2*cap||m.b.x+m.b.w<=x0+.2*cap)){row.push(m);more=true;break}}}
  return row.sort((p,q)=>p.b.x-q.b.x)}
// Signs that look about as much like letter c as like any other: [letter, share of the best]
const ASK_SIGNS='ABCDEFGHIKLMNOPQRSTUVXYZabcdefghilmnoprstuxy',ASK_DIGITS='123456789';
function signLooks(t,b,digits){
  const s=scoreOf(t,b,ASK_SIGNS+(digits?ASK_DIGITS:'')),[k,p]=letterNet(windowOf(t.weak,b,t.W),b.w,b.h),out=Object.entries(s).sort((x,y)=>y[1]-x[1]),best=out[0]?.[1]||0;
  // (small letters that differ from their capitals only in size count by the height of the sign)
  const low=b.h<.82*t.cap,fold=c=>/[cosuvxz]/i.test(c)?(low?c.toLowerCase():c.toUpperCase()):c,m=new Map();
  for(const [c,v] of out)if(v>=.42&&v>=best-.1)m.set(fold(c),Math.max(m.get(fold(c))||0,v));if(k&&p>=.3&&(digits||!/\d/.test(k)))m.set(fold(k),Math.max(m.get(fold(k))||0,best-.02+.1*p));
  return best<.42?[]:[...m].filter(([c])=>/[A-Za-z0-9]/.test(c)).sort((x,y)=>y[1]-x[1]).slice(0,5)}
// A letter whose strokes have come apart (H as H and l) is one sign: two marks nearly touching, no wider than a letter, that look like one
function wholeSigns(t,row){
  const {cap}=t,out=[];
  for(const m of row){const p=out.at(-1),x=p&&Math.min(p.b.x,m.b.x),y=p&&Math.min(p.b.y,m.b.y),b=p&&{x,y,w:Math.max(p.b.x+p.b.w,m.b.x+m.b.w)-x,h:Math.max(p.b.y+p.b.h,m.b.y+m.b.h)-y};
    if(p&&p.b.h>.8*cap&&m.b.h>.8*cap&&m.b.x-p.b.x-p.b.w<.07*cap&&b.w<.9*cap&&b.h<1.1*Math.min(p.b.h,m.b.h)){const [k]=signLooks(t,b,false);if(k&&/[HNMUKR]/.test(k[0])&&k[1]>.6){out[out.length-1]={b,ch:k[0],l:p.l||m.l,also:[p.l,m.l]};continue}}
    out.push(m)}
  return out}
// (a letter has its height in the line: small letters are lower than capitals, a small number is not)
const signHigh=(b,c,top)=>{const h=b.h/top;return /[acemnorsuvwxz]/.test(c)?h>.45&&h<.9:/\d/.test(c)?h>.4:/[tgpqyi]/.test(c)?h>.7:/[A-Zbdfhkl]/.test(c)?h>.86:true};
// Whether a line of the drawing comes right up to these signs
function lineBeside(t,b){
  const {W,H,cap}=t,C=components(t.weak,W,H),r=.4*cap;
  for(let y=Math.max(0,Math.round(b.y-r));y<=b.y+b.h+r&&y<H;y++)for(let x=Math.max(0,Math.round(b.x-r));x<=b.x+b.w+r&&x<W;x++){const s=C.stats[C.lab[y*W+x]];if(s&&Math.max(s.w,s.h)>1.6*cap&&xyToBox(b,x,y)<=r)return true}
  return false}
// Whether the line of print goes on beside these signs in ink that is no letter of its own (letters crossed by a bond): what was read is
// then only a part of the label. The bonds that end at the label are no such ink
function goesOnBeside(t,row,P,A,L){
  const {W,cap}=t,x0=Math.min(...row.map(m=>m.b.x)),x1=Math.max(...row.map(m=>m.b.x+m.b.w)),y0=Math.min(...row.map(m=>m.b.y)),y1=Math.max(...row.map(m=>m.b.y+m.b.h)),
    own=P.flatMap((n,i)=>A[i].size&&row.some(m=>n.lab?n.lab===m.l:toBox(m.b,n)<.4*cap)?[...A[i]].map(j=>[n,P[j]]):[]);
  const e=Math.max(2,.1*cap);for(const [a,b] of [[x1+e,x1+.34*cap],[x0-.34*cap,x0-e]]){let on=0;for(let y=Math.round(y0);y<=y1;y++)for(let x=Math.max(0,Math.round(a));x<=b&&x<W;x++)if(t.weak[y*W+x]&&!own.some(([p,q])=>segDist(x,y,p,q)<.14*L)){on++;break}
    if(on>.7*(y1-y0))return true}
  return false}
const askKnown=x=>PLAIN_LABELS.includes(x)||ROW_WORDS().includes(x)||typeof EXPANSIONS!=='undefined'&&!!(EXPANSIONS[x]||REVERSED[x]);
// What may stand at the place of a stop: [{as, text, t}] (as: letter, text, out, mark, plain, wedge, hash, from, join, drawn)
function spotWays(t,stop){
  const {at,kind,of}=stop||{},out=[],seen=new Set(),cap=t?.cap;if(!at||!t.labels)return out;
  const put=(as,text,u,more={})=>{const key=as+' '+text+(more.key||'');if(!seen.has(key)){seen.add(key);out.push({as,text,t:u,...more})}},ask=x=>({...t,asked:{pass:[],bonds:[],joins:[],...t.asked,...x}}),old=k=>t.asked?.[k]||[];
  const L=skeletonOf(t).L,near=t.labels.map(l=>[askGap(l,at),l]).sort((p,q)=>p[0]-q[0])[0],l0=near&&near[0]<.6*cap?near[1]:null,P=t.graph.nodes,A=t.graph.adj;
  const around=row=>{const [x,y,u,v]=[Math.min(...row.map(m=>m.b.x)),Math.min(...row.map(m=>m.b.y)),Math.max(...row.map(m=>m.b.x+m.b.w)),Math.max(...row.map(m=>m.b.y+m.b.h))];return {x,y,w:u-x,h:v-y}};
  // (a line of the drawing ends at these signs, which is no stroke of the same line of print)
  const held=(row,far=.4)=>row.some(m=>m.l&&P.some((n,i)=>n.kind==='label'&&n.lab===m.l&&A[i].size))||P.some((n,i)=>n.kind!=='label'&&A[i].size===1&&row.some(m=>toBox(m.b,n)<far*cap)&&!(j=>A[j].size===1&&P[j].kind!=='label'&&tdist(n,P[j])<1.4*cap&&[n,P[j]].every(p=>p.y>around(row).y-.5*cap&&p.y<around(row).y+around(row).h+.5*cap&&p.x>around(row).x-.1*cap&&p.x<around(row).x+around(row).w+.1*cap))([...A[i]][0])),
    // (the labels and marks of a row as one label)
    as=(row,text,x={})=>{const ls=new Set(row.flatMap(m=>[m.l,...m.also||[]]).filter(Boolean)),keep=row.find(m=>m.l&&P.some(n=>n.lab===m.l))?.l||row.find(m=>m.l).l,boxes=row.map(m=>m.b);
      return {...t,labels:t.labels.filter(l=>!ls.has(l)||l===keep).map(l=>l===keep?{...l,text,boxes,chars:[...text],...x}:l),blobs:(t.blobs||[]).filter(b=>!boxes.some(q=>toBox(q,b)<=0))}};
  if(l0&&/^(label|hydrogens|loose label|index|group|charge)$/.test(kind)){
    const full=wholeSigns(t,printRow(t,l0,true)),row=full.filter(m=>!(m.b.h<.3*cap&&!m.l)),top=Math.max(...row.map(m=>m.b.h)),ys=Math.min(...row.map(m=>m.b.y)),prime=m=>!m.l&&m.b.h<.5*top&&m.b.w<.7*m.b.h&&m.b.y<ys+.15*top,
      looks=row.map((m,i)=>prime(m)?[["'",1]]:signLooks(t,m.b,i>0).filter(([c])=>signHigh(m.b,c,top))),free=kind==='loose label'||!held(row),off=!held(row,.7),low=i=>i>0&&!prime(row[i])&&row[i].b.h<.82*cap&&row[i].b.y+row[i].b.h>row[0].b.y+row[0].b.h+.1*cap;
    // (the building may have put more signs into the label than this line of print gives: then only a part of it is seen here)
    const part=/^(label|group)$/.test(kind)&&String(stop.detail).replace(/[^A-Za-z0-9]/g,'').length>row.reduce((s,m)=>s+(m.also?2:1),0);
    if(row.length&&row.length<=12&&!part&&!(free&&kind==='label')){
      // the same signs as a word of the labels: every sign looks about as much like its letter as like any other
      const words=[...new Set([...PLAIN_LABELS,...ROW_WORDS()])].filter(w=>w.length===row.length),like=(m,k,c)=>{if(!signHigh(m.b,c,top))return null;const v=k.find(q=>q[0]===c||q[0].toUpperCase()===c.toUpperCase()&&/[cosuvxz]/i.test(c));return v?v[1]:m.ch===c?.5:null};
      const found=words.map(w=>{let s=0;for(let i=0;i<w.length;i++){const v=like(row[i],looks[i],w[i]);if(v===null)return null;s+=(looks[i][0]?.[1]||.5)-v}if(s>.08*w.length)return null;return [s/w.length,w]}).filter(Boolean).sort((p,q)=>p[0]-q[0]),now=row.length===l0.text.length?l0.text:'';
      if(!free)for(const [,w] of found.slice(0,3))if(w!==now||row.some(m=>m.l!==l0))put('letter',w,as(row,w),{box:around(row)});
      if(!free&&row.length===1&&/[A-Za-z]/.test(l0.text))for(const [c,v] of looks[0])if(c!==now&&/[A-CE-Z]/.test(c)&&v>=looks[0][0][1]-.06)put('letter',c,as(row,c),{box:around(row)});
      // the signs as they look, kept as text: a group at the end of one bond
      if(!free&&/^(label|group)$/.test(kind)&&!(PLAIN_LABELS.includes(now)&&!/^(R|X|Y|Z|Ar)\d?$/.test(now))&&!goesOnBeside(t,row,P,A,L)){const read=row.map(m=>m.ch||(prime(m)?"'":'?')).join(''),look=row.map((m,i)=>low(i)&&signLooks(t,m.b,true).find(q=>/\d/.test(q[0]))?.[0]||looks[i][0]?.[0]||'?').join('');
        const other=looks[0].slice(1).find(([c,v])=>/[A-Z]/.test(c)&&v>=looks[0][0][1]-.07);
        // (a low sign is a number, whatever it looks like)
        for(const x of new Set([read,look,...(other?[other[0]+look.slice(1)]:[])]))if(/^[A-Z][A-Za-z0-9]{0,11}'?$/.test(x)&&!row.some((m,i)=>low(i)&&x.length===row.length&&!/\d/.test(x[i]))&&(!askKnown(x)||x===now&&!(found[0]&&found[0][1]!==now)||/^(R|X|Y|Z|Ar)\d?'?$/.test(x))){
          // (with the hyphens between its signs)
          let i=0;const y=full.map(m=>row.includes(m)?x[i++]:'-').join(''),h=x.length===row.length&&/^[A-Z][A-Za-z0-9]*(-[A-Za-z0-9]+)+'?$/.test(y);put('text',h?y:x,h?as(full,y,{kept:true}):as(row,x,{kept:true}),{box:around(full)})}}}
    // a label that no line reaches: joined to an atom beside it, where ink leads from one to the other
    // (never to letters on the same line of print, O2N in pieces;
    // never to a corner with others close about it: the lines of a letter that was not read)
    if((kind==='loose label'||kind==='hydrogens')&&labelFormula(l0.text||'')&&l0.text.length<5){const b=l0.boxes[Math.max(0,l0.text.search(/[NOSPC]/))]||l0.boxes[0],c=askMid(b),sameLine=l=>l.boxes.some(q=>l0.boxes.some(b=>Math.abs(q.y+q.h/2-b.y-b.h/2)<.4*cap&&Math.max(q.x-b.x-b.w,b.x-q.x-q.w)<cap)),others=[...t.labels.filter(l=>l!==l0&&labelFormula(l.text||'')&&!sameLine(l)).map(l=>({...askMid(l.boxes[0]),lab:l.boxes[0],text:l.text,l})),...P.filter((n,i)=>n.kind!=='label'&&A[i].size&&!P.some((q,j)=>j!==i&&q.kind!=='label'&&A[j].size&&tdist(q,n)<.45*L)).map(n=>({x:n.x,y:n.y,text:'',end:A[P.indexOf(n)].size===1}))];
      const there=(p,q)=>P.some((n,i)=>n.lab===l0&&[...A[i]].some(j=>p.l?P[j].lab===p.l:tdist(P[j],p)<.2*L));
      // (never an H to an atom without a letter: such an end is mostly an N whose letter was not read)
      for(const p of others.filter(p=>tdist(p,c)<1.35*L&&!there(p)&&(p.text||l0.text!=='H')&&!(p.end&&askGap(l0,p)>.6*L)).sort((p,q)=>tdist(p,c)-tdist(q,c)).slice(0,4)){
        const l=tdist(p,c)||1,X=(p.x-c.x)/l,Y=(p.y-c.y)/l,inside=(x,y)=>l0.boxes.some(q=>xyToBox(q,x,y)<2)||p.l?.boxes.some(q=>xyToBox(q,x,y)<2);let on=0,n=0,two=0;
        for(let d=0;d<l;d++){const x=c.x+X*d,y=c.y+Y*d;if(inside(x,y))continue;n++;let k=0,was=false;for(let e=-.3*L;e<=.3*L;e++){const u=Math.round(x-Y*e),v=Math.round(y+X*e),i=u>=0&&v>=0&&u<t.W&&v<t.H&&!!t.weak[v*t.W+u];if(i&&!was)k++;was=i}
          const q=Math.round(y)*t.W+Math.round(x);if([0,1,-1,t.W,-t.W].some(o=>t.weak[q+o])||k>1)on++;if(k>1)two++}
        if(n&&on>=.45*n)put('join',l0.text+(two>.35*n?'=':'–')+(p.text||'C'),ask({joins:[...old('joins'),{a:{...c,lab:l0.boxes[0]},b:{x:p.x,y:p.y,lab:p.lab},order:two>.35*n?2:1}]}),{key:Math.round(p.x)+','+Math.round(p.y),ends:[c,p]})}}
    // a name, a number or a mark beside the structure (not where ink leads from it to an atom)
    // (nor an atom letter to which an open line points from near by)
    const aimed=labelFormula(l0.text||'')&&P.some((n,i)=>{if(n.kind==='label'||A[i].size!==1)return false;const q=P[[...A[i]][0]],l=tdist(n,q)||1,b=around(row);for(let d=0;d<L;d+=2)if(xyToBox(b,n.x+(n.x-q.x)/l*d,n.y+(n.y-q.y)/l*d)<.1*cap)return true;return false})||labelFormula(l0.text||'')&&lineBeside(t,around(row));
    // (nor an ion or an acid written beside the structure: it belongs to the compound)
    const salt=/^\d?(Br|Cl|I|F|Na|K|Li|Cs|Ag|BF|PF|BPh|ClO|HCl|HBr|TFA|TfO|OTf|TsO|OTs|NTf|SbF)(?![a-z]{2})/.test(row.map(m=>m.ch).join('')||l0.text||'');
    if(free&&off&&!aimed&&!salt&&!out.some(w=>w.as==='join')||row.every(m=>/\d/.test(m.ch)))put('out',row.map(m=>m.ch||'').join(''),{...withoutInk(t,[],[...new Set(full.map(m=>m.l).filter(Boolean)),{boxes:full.map(m=>m.b)}])},{box:around(full)});}
  // ink that no bond and no letter explains: a number, an arrow or another mark
  // (not a long stroke that begins at an open end or at a letter: the structure goes on there)
  const inkBox=k=>{let x0=1e9,x1=0,y0=1e9,y1=0;for(const i of k){const x=i%t.W,y=(i-x)/t.W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}return {x:x0,y:y0,w:x1-x0,h:y1-y0}},
    goesOn=k=>{const b=inkBox(k);const d=Math.hypot(b.w,b.h);return k.some(i=>{const p={x:i%t.W,y:(i-i%t.W)/t.W};if(kind==='crowded end')return tdist(at,p)<.1*L;if(d>.42*L&&(of.open||[]).some(n=>tdist(n,p)<.5*L))return true;return d>1.7*cap&&(P.some((n,j)=>n.kind!=='label'&&A[j].size===1&&tdist(n,p)<.25*L)||(of.open||[]).some(n=>tdist(n,p)<.5*L)||t.labels.some(l=>labelFormula(l.text||'')&&askGap(l,p)<.3*cap))})};
  // (nor a stroke that runs along a bond, its second line or the broad side of a wedge, nor a straight line that begins at the structure)
  const edges=P.flatMap((p,i)=>[...A[i]].filter(j=>j>i).map(j=>[p,P[j]])),ofBond=k=>{
    const pts=k.map(i=>({x:i%t.W,y:(i-i%t.W)/t.W})),n=pts.length,mx=pts.reduce((s,p)=>s+p.x,0)/n,my=pts.reduce((s,p)=>s+p.y,0)/n;
    if(edges.some(([p,q])=>{const l=tdist(p,q)||1,on=new Set();if(l<.4*L)return false;for(const z of pts){const u=((z.x-p.x)*(q.x-p.x)+(z.y-p.y)*(q.y-p.y))/l,v=Math.abs((z.x-p.x)*(q.y-p.y)-(z.y-p.y)*(q.x-p.x))/l;if(u>0&&u<l&&v<.28*L)on.add(Math.floor(u/3))}return on.size*3>.38*L}))return true;
    let xx=0,yy=0,xy=0;for(const z of pts){xx+=(z.x-mx)**2;yy+=(z.y-my)**2;xy+=(z.x-mx)*(z.y-my)}const a=.5*Math.atan2(2*xy,xx-yy),U=pts.map(z=>(z.x-mx)*Math.cos(a)+(z.y-my)*Math.sin(a)),V=pts.map(z=>(z.y-my)*Math.cos(a)-(z.x-mx)*Math.sin(a)),len=Math.max(...U)-Math.min(...U),thick=Math.max(...V)-Math.min(...V);
    // (narrow, and all of it within the breadth of a line: ink of the bond itself, left at a corner or where its colours meet)
    if(thick<.13*L&&pts.every(z=>edges.some(([p,q])=>segDist(z.x,z.y,p,q)<.2*L)))return true;
    return len>.42*L&&thick<.16*L&&edges.some(([p,q])=>pts.some(z=>segDist(z.x,z.y,p,q)<.14*L))};
  // (nor the edge of broader ink, which touches it along a good part of its outline, nor a plus or a minus: a charge is no mark to leave out)
  const edgeOf=k=>{const S=new Set();for(const i of k)for(const o of [0,1,t.W,t.W+1])if(t.weak[i+o])S.add(i+o);let out=0,ink=0;for(const i of S)for(const o of [1,-1,t.W,-t.W])if(!S.has(i+o)){out++;if(t.weak[i+o])ink++}return ink>(kind==='crowded end'?.35:.52)*out},
    sign=k=>{const b=inkBox(k),n=k.length;if(b.w>2.5*b.h)return b.w<.8*cap;if(Math.max(b.w,b.h)>.9*cap||Math.max(b.w,b.h)>1.5*Math.min(b.w,b.h))return false;let on=0,arms=[0,0,0,0];for(const i of k){const x=(i%t.W-b.x)/b.w-.5,y=((i-i%t.W)/t.W-b.y)/b.h-.5;if(Math.min(Math.abs(x),Math.abs(y))<=.17){on++;if(Math.max(Math.abs(x),Math.abs(y))>.3)arms[Math.abs(x)>Math.abs(y)?x>0?0:1:y>0?2:3]++}}return on>.9*n&&arms.every(v=>v)};
  // (nor a sign written close behind a label of the structure: Xc is not X)
  const ofLabel=k=>{const b=inkBox(k);return b.h>.3*cap&&t.labels.some(l=>held(l.boxes.map(b=>({b,l})))&&l.boxes.some(q=>{const g=Math.max(b.x-q.x-q.w,q.x-b.x-b.w);return g>-.4*cap&&g<.34*cap&&b.y<q.y+q.h&&b.y+b.h>q.y}))};
  // (nor a stroke between two atom letters: the bond of the two)
  const between=k=>{const b=inkBox(k);return t.labels.filter(l=>labelFormula(l.text||'')&&l.boxes.some(q=>boxToBox(q,b)<.6*cap)).length>1};
  if(of?.ink?.length&&!between(of.ink)&&!ofLabel(of.ink)&&!goesOn(of.ink)&&!ofBond(of.ink)&&!edgeOf(of.ink)&&!sign(of.ink)){const row=l0&&near[0]<.25*cap&&!held([{b:l0.boxes[0],l:l0}],0)?[l0]:[];put('mark','',withoutInk(t,of.ink,row),{box:inkBox(of.ink)})}
  else if(kind==='stray ink'&&of?.w&&stop.detail==='+'){const row=printRow(t,{boxes:[of],text:''});if(row.length)put('mark','',withoutInk(t,[],[...new Set(row.map(m=>m.l).filter(Boolean)),{boxes:row.map(m=>m.b)}]),{box:around(row)})}
  // how a bond is drawn, and from which end
  if(of?.ends){const [a,b]=of.ends,m={x:(a.x+b.x)/2,y:(a.y+b.y)/2},r=.35*tdist(a,b),set=q=>ask({bonds:[...old('bonds'),{...m,r,...q}]});
    // (never a wedge that would be broad where the ink is narrow)
    // (measured across the line, which may run a little beside the middle of its letters)
    const wide=k=>{const l=tdist(a,b)||1,X=(b.x-a.x)/l,Y=(b.y-a.y)/l,all=[];for(let f=k-.12;f<=k+.121;f+=.04){let n=0,most=0;for(let d=-.2*L;d<=.2*L;d++){const x=Math.round(a.x+X*l*f-Y*d),y=Math.round(a.y+Y*l*f+X*d);if(t.mask[y*t.W+x])most=Math.max(most,++n);else n=0}if(most)all.push(most)}return all.sort((p,q)=>p-q)[all.length>>1]||0};
    if(kind==='unclear wedge'){const p=wide(.24),q=wide(.7);put('plain','',set({as:'plain'}));for(const [e,no] of [[a,p>1.12*q],[b,q>1.12*p]])if(!no)put('wedge','',set({as:'wedge',from:{x:e.x,y:e.y}}),{key:Math.round(e.x)+','+Math.round(e.y)})}
    else for(const e of [a,b])put('from','',set({as:'hash',from:{x:e.x,y:e.y}}),{key:Math.round(e.x)+','+Math.round(e.y)})}
  // a line that is unusual for a bond, taken as it is (a sharp corner or a crowded end is mostly a wrong turn of the tracing: no answer mends it)
  // (nor where marks that no bond explains begin right there: the dashes of a bond that was not understood)
  if(/^(curved line|broken chain)$/.test(kind)&&!of?.ink&&!(t.blobs||[]).some(b=>Math.hypot(b.x-at.x,b.y-at.y)<.6*L))put('drawn','',ask({pass:[...old('pass'),{kind,x:at.x,y:at.y,r:.3*L}]}));
  return out}
// The question for a drawing: {kind, at, L, ways: [{as, text, t, b}]} or null. A way without b leads to one more question (deep). A
// generator: it stops after each building, so that a page can go on between them
// Whether a piece of the traced drawing as large as a ring has no atoms of the structure beside it: another molecule, or lines that were
// not understood
function askLeft(t,b,L){
  const l=b.block.split('\n'),k=b.scale/1.5,P=l.slice(4,4+ +l[3].slice(0,3)).map(r=>({x:+r.slice(0,10)*k,y:-r.slice(10,20)*k})),N=t.graph.nodes,A=t.graph.adj,seen=new Set();
  for(let i=0;i<N.length;i++)if(!seen.has(i)&&A[i].size){const c=[i];seen.add(i);for(const v of c)for(const u of A[v])if(!seen.has(u)){seen.add(u);c.push(u)}
    const q=c.map(v=>N[v]).filter(n=>n.kind!=='label'),X=q.map(n=>n.x),Y=q.map(n=>n.y);if(q.length>4&&Math.hypot(Math.max(...X)-Math.min(...X),Math.max(...Y)-Math.min(...Y))>1.6*L&&q.filter(n=>!P.some(p=>tdist(p,n)<.6*L)).length>.5*q.length)return true}
  return false}
function* spotAsk(t,rd,deep=1,count={left:ASK_BUILDS}){
  if(!t?.labels||!t.graph)return null;const fresh=t=>({...t,labels:t.labels.map(l=>({...l}))}),
    build=t=>{count.left--;try{const b=buildFromTrace(fresh(t),rd);return {b,stop:b?null:buildAt}}catch{return {b:null,stop:null}}};
  // (the stop names the boxes of the labels, which the copies share)
  const {b,stop}=build(t);if(b||!stop?.at)return null;yield;
  const L=skeletonOf(t).L,ways=[],open=[];
  for(const w of spotWays(t,stop)){if(count.left<=0||ways.length>=ASK_WAYS)break;let u=w.t,r=build(u);yield;
    // (what is left of the same mark goes with it)
    for(let k=0;k<3&&!r.b&&w.as==='mark'&&r.stop?.of?.ink&&spotWays(u,r.stop).some(x=>x.as==='mark')&&tdist(r.stop.at,stop.at)<1.4*t.cap&&count.left>0;k++){u=withoutInk(u,r.stop.of.ink);r=build(u);yield}
    // (an answer that leaves a good part of the drawing out is none)
    if(r.b){if(!askLeft(u,r.b,L)&&!ways.some(x=>x.b&&!(x.as!==w.as&&/plain|wedge/.test(x.as)&&/plain|wedge/.test(w.as))&&x.b.smiles===r.b.smiles&&[...x.b.generic||[]].join()===[...r.b.generic||[]].join()))ways.push({...w,t:u,b:r.b})}
    else if(r.stop?.at&&tdist(r.stop.at,stop.at)>.5*L)open.push({...w,t:u})}
  // one more question where the first answer only leads on to the next stop
  if(deep>0)for(const w of open){if(count.left<=4||ways.length>=ASK_WAYS)break;const q=yield* spotAsk(w.t,rd,deep-1,count);if(q&&!q.ways.every(x=>x.as===w.as&&x.as==='drawn'))ways.push({...w,next:q})}
  // (the ring lies around the label or the mark, or on the middle of the bond)
  const box=ways.find(w=>w.box)?.box,e=box?null:ways.every(w=>w.as!=='drawn')&&(stop.of?.ends||ways.length===1&&ways[0].ends);
  return ways.length?{kind:stop.kind,at:box?askMid(box):e?{x:(e[0].x+e[1].x)/2,y:(e[0].y+e[1].y)/2}:stop.at,box,L,ways}:null}
// The question where the drawing reads differently at another size (apart: [{b, t}]), and all that differs lies at one place: which of the
// readings it is, the one on display first; null where they differ at several places. (s: the structure in the frame of drawing t)
function askTold(t,b,L){
  const {P,B}=askBonds(b);let told=0;const cross=(p,q,r,s)=>{const f=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);return f(p,q,r)*f(p,q,s)<0&&f(r,s,p)*f(r,s,q)<0};
  // (the line behind stops on both sides of the one in front)
  const parted=(p,q,r,s)=>{const d=(q.x-p.x)*(s.y-r.y)-(q.y-p.y)*(s.x-r.x),z=((r.x-p.x)*(s.y-r.y)-(r.y-p.y)*(s.x-r.x))/d,X={x:p.x+(q.x-p.x)*z,y:p.y+(q.y-p.y)*z};
    return [[p,q],[r,s]].some(([a,b])=>{const l=tdist(a,b)||1;return [1,-1].every(g=>{let n=0;for(let e=1;e<.3*L;e++){const x=Math.round(X.x+g*(b.x-a.x)/l*e),y=Math.round(X.y+g*(b.y-a.y)/l*e);if(!t.weak[y*t.W+x])n++}return n>1})})};
  B.forEach(([i,j],k)=>{const p=P[i],q=P[j],l=tdist(p,q),n=Math.max(2,Math.round(l));let on=0;
    for(let z=0;z<=n;z++){const x=Math.round(p.x+(q.x-p.x)*z/n),y=Math.round(p.y+(q.y-p.y)*z/n);let ink=false;for(let v=-2;v<3&&!ink;v++)for(let u=-2;u<3;u++)if(t.weak[(y+v)*t.W+x+u]){ink=true;break}if(ink)on++}
    if(l>.45*L)told+=l/L*on/(n+1);for(const [g,h] of B.slice(k+1))if(![i,j].includes(g)&&![i,j].includes(h)&&cross(p,q,P[g],P[h])&&!parted(p,q,P[g],P[h]))told-=.5});
  return told+.8*P.filter(p=>p.el!=='C').length}
// The atoms of a structure at their places in the drawing, and its bonds
function askBonds(b){const l=b.block.split('\n'),n=+l[3].slice(0,3),k=b.scale/1.5;
  return {P:l.slice(4,4+n).map(r=>({x:+r.slice(0,10)*k,y:-r.slice(10,20)*k,el:r.slice(31,34).trim()})),B:l.slice(4+n,4+n+ +l[3].slice(3,6)).map(r=>[+r.slice(0,3)-1,+r.slice(3,6)-1])}}
function askApart(t,b,apart){
  if(!t?.graph||!b?.block||!apart?.length)return null;const L=skeletonOf(t).L,see=b=>{const l=b.block.split('\n'),n=+l[3].slice(0,3),k=b.scale/1.5,
      P=l.slice(4,4+n).map(r=>({x:+r.slice(0,10)*k,y:-r.slice(10,20)*k,el:r.slice(31,34).trim(),as:b.generic?.get(+r.slice(60,63))||'',sum:0,up:''}));
      for(const r of l.slice(4+n,4+n+ +l[3].slice(3,6))){const [p,q]=[P[+r.slice(0,3)-1],P[+r.slice(3,6)-1]];p.sum+=+r.slice(6,9);q.sum+=+r.slice(6,9);p.up+=+r.slice(9,12)||''}return P};
  // (the orders of the bonds at an atom are taken together: a ring may be written with its double bonds the other way round)
  const A=see(b),ways=[{as:'drawn',text:'',t,b,s:b}],D=[];let letters=true;
  for(const {b:c,t:u} of apart){if(!c?.block||ways.some(w=>w.b.smiles===c.smiles&&[...w.b.generic||[]].join()===[...c.generic||[]].join()))continue;
    const s={...c,scale:c.scale*t.W/u.W},B=see(s),near=(p,Q)=>{let m=null,d=.35*L;for(const q of Q){const e=tdist(p,q);if(e<d){d=e;m=q}}return m},off=[];let word='',style=null;
    for(const p of A){const q=near(p,B);if(!q||near(q,A)!==p)off.push(p);else if(p.el!==q.el||p.as!==q.as){off.push(p);const say=z=>z.as||(z.el==='R'?'R':z.el);word=[say(p),say(q)]}else if(p.sum!==q.sum||p.up!==q.up){off.push(p);letters=false;if(p.sum===q.sum)style=[p.up,q.up]}}
    for(const q of B)if(!near(q,A))off.push(q);
    if(!off.length)return null;if(off.length>1||!word)letters=false;D.push(...off);ways.push({as:'drawn',text:'',t:u,b:c,s,word,style:off.length===1&&style})}
  if(ways.length<2||ways.length>ASK_WAYS)return null;const at={x:D.reduce((s,p)=>s+p.x,0)/D.length,y:D.reduce((s,p)=>s+p.y,0)/D.length};
  if(D.some(p=>tdist(p,at)>1.2*L))return null;
  // (first the reading that accounts for more of the drawing: the length of its bonds that lie on ink, stubs aside, a letter where another one has only the
  // end of a line, and no bonds that cross without an atom; of the same atoms the one with more of them linked; the one on display unless another one is clearly ahead)
  const own=[askTold(t,b,L),ways[0]],links=w=>{const {P,B}=askBonds(w.s);return [P.length,B.length]},[n,m]=links(ways[0]),rest=ways.slice(1).map(w=>{const [p,q]=links(w);return [askTold(t,w.s,L)+(p===n?.8*(q-m):0),w]}),best=rest.sort((p,q)=>q[0]-p[0])[0];if(best[0]>own[0]+.35)ways.splice(ways.indexOf(best[1]),1),ways.unshift(best[1]);
  if(letters&&!ways.some(w=>w.word&&w.word.includes('C'))){const said=ways.find(w=>w.word).word[0];for(const w of ways){w.as='letter';w.text=w.word?w.word[1]:said}}
  // (one centre whose bond is a wedge, a hashed or a plain one)
  const how={'':'plain',1:'wedge',6:'hash'};const other=ways.filter(w=>w.b!==b);if(other.every(w=>w.style&&w.style.every(x=>x in how))){const as=ways.map(w=>how[w.b===b?other[0].style[0]:w.style[1]]);if(new Set(as).size===as.length)ways.forEach((w,i)=>{w.as=as[i]})}
  return {kind:'sizes',at,box:null,L,ways}}
// The question on the page. asking: {first: the question, q: the one shown (the first or the one after it), t: the drawing, said: the
// answers so far, back: what the page showed before}
let asking=null;
const ASK_TEXT={letters:'印を付けた文字は何と書いてありますか。',part:'印を付けた所は構造の一部ですか。',bond:'印を付けた結合はどう描かれていますか。',from:'印を付けた破線くさびは、どちらの原子から出ていますか。',join:'印を付けた所は、結合でつながっていますか。',any:'印を付けた所は何ですか。'},
  ASK_SAY={out:'構造の一部ではない（番号、名前、印など）',mark:'構造の一部ではない（番号、矢印、印など）',plain:'普通の線の結合',wedge:'くさび',hash:'破線くさび',from:'この向きの破線くさび',join:'つながっている',drawn:'この図のとおりの結合'};
const askQuestion=ways=>{const k=new Set(ways.map(w=>/letter|text/.test(w.as)?'letters':/out|mark/.test(w.as)?'part':/plain|wedge|hash|drawn/.test(w.as)?'bond':w.as));return ASK_TEXT[k.size>1?'any':[...k][0]]};
const askSay=w=>/letter|text/.test(w.as)?w.text:w.as==='join'&&/^\S+[=–]\S+$/.test(w.text)?w.text+' '+tr(ASK_SAY.join):tr(ASK_SAY[w.as]);
// The structure of an answer around the spot, as a small drawing in the frame of the enlarged picture
function askSketch(b,at,R,rd){
  // (the hydrogens of its letters)
  let H=[],mol=null;try{mol=rd.get_mol(b.block);const j=JSON.parse(mol.get_json()),d=j.defaults?.atom?.impHs||0;H=j.molecules[0].atoms.map(a=>a.impHs??d)}catch{}finally{mol?.delete()}
  const l=b.block.split('\n'),n=+l[3].slice(0,3),m=+l[3].slice(3,6),k=b.scale/1.5,f=x=>x.toFixed(1),line=(p,q,w)=>`<path d="M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}" stroke-width="${w}"/>`,
    P=l.slice(4,4+n).map((r,i)=>{const el=r.slice(31,34).trim(),g=+r.slice(60,63);return {x:+r.slice(0,10)*k,y:-r.slice(10,20)*k,el:el==='R'?b.generic?.get(g)||'R':el==='C'?'':el+(H[i]?'H'+(H[i]>1?'₀₁₂₃₄'[H[i]]:''):'')}}),pt=p=>({x:(p.x-at.x+R)*50/R,y:(p.y-at.y+R)*50/R});let s='';
  for(const r of l.slice(4+n,4+n+m)){const a=P[+r.slice(0,3)-1],c=P[+r.slice(3,6)-1],o=+r.slice(6,9),st=+r.slice(9,12);let [p,q]=[pt(a),pt(c)];const d=Math.hypot(q.x-p.x,q.y-p.y)||1,ux=(q.x-p.x)/d,uy=(q.y-p.y)/d,cut=(e,z)=>z?Math.min(7,.3*d):0,i=cut(p,a.el),j=cut(q,c.el);
    p={x:p.x+ux*i,y:p.y+uy*i};q={x:q.x-ux*j,y:q.y-uy*j};const at=(u,v)=>({x:p.x+(q.x-p.x)*u-uy*v,y:p.y+(q.y-p.y)*u+ux*v});
    // (a bond that passes another one without an atom: a gap in the one below)
    if(d>20)s+=`<path d="M${f(at(.25,0).x)} ${f(at(.25,0).y)}L${f(at(.75,0).x)} ${f(at(.75,0).y)}" stroke="#fff" stroke-width="${o>1?9:6}" stroke-linecap="butt"/>`;
    if(st===1){const [u,v]=[at(1,3.4),at(1,-3.4)];s+=`<path d="M${f(p.x)} ${f(p.y)}L${f(u.x)} ${f(u.y)}L${f(v.x)} ${f(v.y)}Z" fill="currentColor" stroke="none"/>`}
    else if(st===6)for(let h=1;h<=7;h++)s+=line(at(h/7,.6+.42*h),at(h/7,-.6-.42*h),1.4);
    else if(o===2)s+=line(at(0,1.9),at(1,1.9),1.7)+line(at(0,-1.9),at(1,-1.9),1.7);else if(o===3)s+=line(at(0,3.2),at(1,3.2),1.5)+line(p,q,1.5)+line(at(0,-3.2),at(1,-3.2),1.5);else s+=line(p,q,1.7)}
  for(const a of P)if(a.el){const p=pt(a);s+=`<text x="${f(p.x)}" y="${f(p.y+4.2)}" text-anchor="middle" font-size="12" font-family="Arial,Helvetica,sans-serif" fill="currentColor" stroke="none">${a.el.replace(/[<>&"]/g,'')}</text>`}
  return `<svg viewBox="0 0 100 100" width="100" height="100" aria-hidden="true" focusable="false"><g stroke="currentColor" fill="none" stroke-linecap="round">${s}</g></svg>`}
function askClose(){asking=null;el('ask').hidden=el('askDone').hidden=true;el('askWays').replaceChildren()}
// (the enlarged part of the picture, with a ring around the spot)
function askView(){
  const {q,t}=asking,img=el('original'),k=img.naturalWidth/t.W,c=el('askSpot'),n=c.width,R=askReach(q)*k,x=c.getContext('2d'),X=q.at.x*k,Y=q.at.y*k;
  x.fillStyle='#fff';x.fillRect(0,0,n,n);x.imageSmoothingQuality='high';x.drawImage(img,X-R,Y-R,2*R,2*R,0,0,n,n);
  x.strokeStyle='#d2691e';x.lineWidth=n/90;x.beginPath();const r=.9*Math.max(1.1*t.cap,.34*q.L),u=n/2/askReach(q);x.ellipse(n/2,n/2,u*Math.max(r,q.box?.6*q.box.w+.35*t.cap:0),u*Math.max(r,q.box?.6*q.box.h+.35*t.cap:0),0,0,7);x.stroke()}
const askReach=q=>Math.max(1.6*q.L,3*(asking?.t.cap||0),.75*(q.box?.w||0));
// The places of the questions along a path of answers
const askSpots=(first,path)=>[first,...path.map(w=>w.next).filter(Boolean)].map(q=>q.at);
function askShow(){
  const {q,shown}=asking,spots=shown?askSpots(asking.first,shown):[],nth=asking.said.length,list=el('askWays'),now=shown?.[nth];el('ask').hidden=false;
  el('askText').textContent=(spots.length>1?(nth+1)+' / '+spots.length+tr('か所目：'):'')+tr(!now?askQuestion(q.ways):/letter|text/.test(now.as)?'印を付けた文字は「'+now.text+'」と読みました。合っていますか。':/out|mark/.test(now.as)?'印を付けた所は構造の一部ではないと読みました。合っていますか。':'印を付けた所は、この構造のとおりですか。');askView();list.replaceChildren();
  const put=(say,go,as='',b=document.createElement('button'))=>{const s=document.createElement('span');b.type='button';b.className=as;s.textContent=say;b.appendChild(s);b.onclick=go;list.appendChild(b);return b};
  // (the reading that is shown first; then the others: letters as letters; what cannot be told by a word also as a small drawing of the result there)
  const ways=q.ways.slice().sort((a,b)=>(b===now)-(a===now)||(a.as===b.as?(a.text<b.text?-1:a.text>b.text?1:0):0));
  for(const w of ways){const letter=/letter|text/.test(w.as),b=document.createElement('button');if(/plain|wedge|hash|from|join|drawn/.test(w.as)&&w.b)b.innerHTML=askSketch(w.s||w.b,q.at,askReach(q),asking.rd);put(askSay(w),()=>askAnswer(w),(letter?'askLetter':'')+(w===now?' askNow':''),b);
    const small=w===now?'この読みで合っている':w.as==='text'?'（文字のまま出力）':'';if(small){const n=document.createElement('small');n.textContent=tr(small);b.appendChild(n)}}
  const rest=document.createElement('div');rest.append(put(tr(!now?'ほかのもの・分からない':q.ways.length>1?'どれでもない':'違う'),askNone,'link'));if(now)rest.append(' ',put(tr('分からない'),askLeave,'link'));list.appendChild(rest);
  const part=p=>({x:p.x/asking.t.W,y:p.y/asking.t.H});markStop(part(q.at),spots.slice(nth+1).map(part))}
// How well the letters of an answer look like the ink they stand for (null: it has none)
function askFit(w){
  if(!/letter|text/.test(w.as)||!w.box)return null;const l=w.t.labels.find(l=>l.text===w.text&&l.boxes.length===w.text.length&&l.boxes.every(b=>toBox(w.box,askMid(b))<=0));if(!l)return 0;let n=0,sum=0;
  l.boxes.forEach((b,i)=>{const c=w.text[i];if(!/[A-Za-z0-9]/.test(c))return;const all=signLooks(w.t,b,true),v=all.find(([x])=>x===c||x.toUpperCase()===c.toUpperCase()&&/[cosuvxz]/i.test(c));n++;sum+=(v?v[1]:.3)-(all[0]?.[1]||.5)});return n?1+sum/n:0}
// The answers in the order of what the drawing shows: letters by their looks; else a bond that ink leads along, a line as it is drawn, a
// plain bond (which settles no configuration), then a mark left out. From which end a hashed bond starts is told by nothing: none comes first
function askLikely(q){
  if(q.kind==='sizes')return q.ways.map(w=>[w]);
  const rank=['join','drawn','plain','mark','out','wedge'],list=q.ways.filter(w=>w.as!=='from'||q.ways.length===1).map(w=>[askFit(w)??0,rank.indexOf(w.as),w]);
  return list.sort((a,b)=>b[0]-a[0]||a[1]-b[1]).flatMap(([,,w])=>w.next?askLikely(w.next).map(p=>[w,...p]):[[w]])}
// The structure of an answer (path: the answers that lead to it) as the one on display; false when it does not lie on the drawing
function askPut(path){
  const w=path[path.length-1];
  // (the reading that was on display already)
  if(w.row){lastTrace=w.t;rows=[w.row];w.row.doubt=false;delete w.row.unasked;return w.row}
  const t={...w.t,built:w.b},r=convertBuilt(asking.rd,w.b);raiseIndexes(r,t);r.asBuilt=true;lastTrace=t;rows=[r];place(lastWork,t);if(!r.poses[4]&&r.traced!=='regular'||r.traced==='partial')r.unsure=true;levelRow(r);return r}
// The atom of the shown structure at a place of the picture: atoms as acsPreview has them, laid over those of the reading by their extent
function askAtom(b,at,atoms){
  const l=b.block.split('\n'),k=b.scale/1.5,P=l.slice(4,4+ +l[3].slice(0,3)).map(r=>({x:+r.slice(0,10)*k,y:-r.slice(10,20)*k})),ext=Q=>['x','y'].map(c=>[Math.min(...Q.map(p=>p[c])),Math.max(...Q.map(p=>p[c]))]),p=ext(P),q=ext(atoms),f=(v,i)=>{const s=Math.max(q[0][1]-q[0][0],q[1][1]-q[1][0])/(Math.max(p[0][1]-p[0][0],p[1][1]-p[1][0])||1);return (q[i][0]+q[i][1])/2+(v-(p[i][0]+p[i][1])/2)*s},x=f(at.x,0),y=f(at.y,1);
  return atoms.map((a,i)=>[Math.hypot(a.x-x,a.y-y),i]).sort((a,b)=>a[0]-b[0]).slice(0,1).map(a=>a[1])}
// Looks for the question after a picture without a structure, or with one built past a stop (the page can be used meanwhile)
let askFor=null;
async function askAbout(){
  const t=lastTrace;let hid=null;const none=()=>lastTrace===t&&!busy&&(!rows.length||rows.length===1&&(rows[0].past||rows[0].doubt&&t.apart?.length)&&!rows[0].edited);
  if(!t?.graph||sideways||askFor===t||!none())return;askFor=t;
  const back={rows,mark:el('stopMark'),status:el('status').textContent,message:el('message').textContent};
  // (a structure that leaves the doubtful place out is not on display while the place is looked at, nor when a likely one is found)
  const two=rows[0]?.doubt?askApart(t,t.built,t.apart):null;if(rows[0]?.doubt&&!two){askFor=null;return}
  if(rows.length&&!two){hid=back;clearShown();el('message').textContent=tr('読み取れない所の候補を調べています…')}
  try{const {rd}=await ready,run=spotAsk(t,rd);let s;
    if(two){two.ways.find(w=>w.b===t.built).row=rows[0];s={value:two}}else while(!(s=run.next()).done){await new Promise(r=>setTimeout(r,0));if(!none())return}
    if(!s.value||!none())return;
    asking={rd,first:s.value,q:s.value,t,said:[],shown:null,back};hid=null;
    // (the likeliest answer whose structure lies on the drawing is shown at once, marked as not confirmed; without one only the question)
    for(const path of askLikely(s.value).slice(0,3)){let r=null;try{r=askPut(path)}catch{}if(!r||r.unsure&&s.value.kind!=='sizes')continue;asking.shown=asking.likely=path;break}
    if(asking.shown)askOpen();else{lastTrace=t;rows=back.rows;clearShown();el('message').textContent=tr('下の質問に答えると構造を表示します')}askShow()}
  catch(e){console.error('question',e)}
  finally{if(askFor===t)askFor=null;if(hid&&lastTrace===t&&!busy){show(0);el('message').textContent=hid.message;if(hid.mark)el('drop').appendChild(hid.mark);el('status').textContent=hid.status;el('status').classList.add('warn')}}}
// The likely structure on display, with the place that is not confirmed
function askOpen(){
  const {shown,first,said}=asking,r=rows[0];r.unasked={at:askSpots(first,shown).filter((p,i)=>i>=said.length&&!/mark|out/.test(shown[i].as)),b:shown[shown.length-1].s||shown[shown.length-1].b};status('');show(0)}
// What the page showed before the question
function askBack(){
  const {back,t,first}=asking;lastTrace=t;rows=back.rows;if(first.kind==='sizes'){rows[0].doubt=true;delete rows[0].unasked}clearShown();if(rows.length)show(0);el('stopMark')?.remove();if(back.mark)el('drop').appendChild(back.mark);
  el('message').textContent=back.message;el('status').textContent=back.status;el('status').classList.add('warn')}
// "Other", "No": back to what was shown before the question
// (where nothing was shown before the question, the structure stays on display: the rest of it is still of use, with the place that is wrong marked,
// in the drawing as well unless it is what is missing there)
function askNone(){
  if(busy||!asking)return;const {shown,back,first,said,q}=asking,r=rows[0];
  if(shown&&r?.unasked&&!back.rows.length&&first.kind!=='sizes'){askClose();r.unasked={at:/mark|out/.test(shown[said.length].as)?[]:[q.at],b:shown[shown.length-1].s||shown[shown.length-1].b,closed:true,wrong:true};show(0);return}
  askBack();askClose();if(chosen)renderPreview()}
// "I do not know": the likely structure stays, with its note
function askLeave(){if(busy||!asking)return;const r=rows[0];askClose();r.unasked.closed=true;show(0)}
async function askAnswer(w){
  if(busy||!asking)return;const a=asking;if(a.shown?.[a.said.length]!==w)a.shown=null;a.said.push(w);
  if(w.next){a.q=w.next;
    // (the structure on display goes with the answer: the likeliest one that begins with it)
    if(!a.shown)for(const p of askLikely(w.next).slice(0,3)){let r=null;try{r=askPut([...a.said,...p])}catch{}if(!r||r.unsure)continue;a.shown=[...a.said,...p];break}
    if(a.shown)askOpen();else{lastTrace=a.t;rows=[];clearShown();el('message').textContent=tr('下の質問に答えると構造を表示します')}askShow();el('askText').focus();return}
  try{const r=askPut(a.said);
    el('ask').hidden=true;show(0);markStop(null);status(r.unsure?'読み取りが不確かです。元の画像と見比べてください。':'',true);
    // (no other size of the picture has borne this structure out, as is asked of one that needed no answer)
    const said=a.said.filter(w=>/letter|text/.test(w.as)).map(w=>w.text);
    el('askSaid').textContent=tr(said.length===a.said.length?'元の画像の文字「'+said.join('」「')+'」は、あなたの答えで決めました。':'元の画像の'+a.said.length+'か所は、あなたの答えで決めました。')+(PAGE_EN?' ':'')+tr('ほかの所も元の画像と見比べてください。');
    el('askDone').hidden=false;el('askUndo').focus()}
  catch{askBack();a.said=[];a.shown=null;a.q=a.first;askShow();status('この答えでは構造を確認できませんでした。',true)}}
// The answer taken back: the first question again
function askUndo(){
  if(busy||!asking)return;const a=asking;askBack();a.said=[];a.q=a.first;a.shown=a.likely||null;el('askDone').hidden=true;
  if(a.shown){askPut(a.shown);askOpen()}else{clearShown();el('message').textContent=tr('下の質問に答えると構造を表示します')}askShow();el('askText').focus()}
el('askUndo').onclick=askUndo;

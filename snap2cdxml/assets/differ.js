'use strict';
// Where two candidates differ: the atoms of one are matched to those of the other, and what differs is counted and given its places. The
// page says it in one line under the buttons of the candidates and draws a ring at the places (at most DIFF_RINGS), in the preview and over
// the original. On the screen only: the CDXML, the MOL file, the SMILES and the saved picture have none of it.
const DIFF_RINGS=5,DIFF_KINDS=['atom','bond','text','charge','dot','order','ez','stereo'];
// (the elements that stand in the MOL block for a drawn H, for D and for the letters of a group of metals)
const DIFF_NAMES={Ts:'H',Mc:'D',Lr:'M',Rf:'E',Db:'Ae',Es:'Ln'},diffModels=new WeakMap(),diffPairs=new WeakMap();
// The heavy atoms of a candidate: at: [{i: number in its block, say: element or label, c: charge, dot, nb: neighbours in the order of the
// bonds (-1: H), tag: the turn of its configuration, may: a centre left open, xy: in its layout, px: in the drawing}], bonds: {key: {p, q, o, ar, ez, refs}}
function diffModel(r){
  const old=diffModels.get(r);if(old?.block===r.block)return old;
  const E=editModel(r),g=parseBlock(r.block),drawn=r.poses?.[4]?.drawnAt,unit=typical(g);let m,J,tags={};
  try{m=r.rd.get_mol(r.block);J=JSON.parse(m.get_json()).molecules[0];try{tags=JSON.parse(m.get_stereo_tags())}catch{}}finally{m?.delete()}
  const all=E.atoms.map((a,i)=>({i,say:a.gen||DIFF_NAMES[a.s]||a.s,c:a.c,dot:(a.r||0)+'/'+(a.iso||0),nb:[],tag:/^c?cw$/.test(J.atoms[i].stereo)?J.atoms[i].stereo:'',may:false,xy:g.points[i].map(v=>v/unit),px:drawn?.[i]||null})),H=i=>all[i].say==='H',bonds=new Map(),
    ring=new Set(J.extensions?.find(x=>x.aromaticBonds)?.aromaticBonds||[]);
  J.bonds.forEach((b,k)=>{const [p,q]=b.atoms;all[p].nb.push(H(q)?-1:q);all[q].nb.push(H(p)?-1:p);if(H(p)||H(q))return;const o=b.bo??1;
    bonds.set(diffKey(p,q),{p,q,o:o>3?1:o,ar:ring.has(k),ez:/^(cis|trans)$/.test(b.stereo)?b.stereo:'',refs:(b.stereoAtoms||[]).map(i=>H(i)?-1:i)})});
  for(const [i,l] of tags.CIP_atoms||[])if(l==='(?)')all[i].may=true;
  for(const b of tags.CIP_bonds||[])if(b[2]==='(?)'){const x=bonds.get(diffKey(b[0],b[1]));if(x)x.may=true}
  // (an H that is not drawn counts as the last neighbour)
  for(const a of all)if(a.nb.length===3)a.nb.push(-1);
  const made={block:r.block,all,at:all.filter(a=>a.say!=='H'),bonds};diffModels.set(r,made);return made}
const diffKey=(p,q)=>p<q?p+','+q:q+','+p;
// How alike the surroundings of the atoms are, step by step outward: for both the number of steps that agree, with the letters and without them
function diffAlike(A,B){
  const names=new Map(),id=x=>{if(!names.has(x))names.set(x,names.size);return names.get(x)},
    steps=(M,first)=>{let h=new Map(M.at.map(a=>[a.i,id(first(a))]));const out=[h];for(let k=0;k<5;k++){const p=h;h=new Map(M.at.map(a=>[a.i,id(p.get(a.i)+':'+a.nb.filter(n=>n>=0).map(n=>p.get(n)).sort((x,y)=>x-y).join())]));out.push(h)}return out},
    a1=steps(A,a=>a.say),b1=steps(B,a=>a.say),a2=steps(A,()=>'.'),b2=steps(B,()=>'.');
  return (i,j)=>{let n=0;for(let k=0;k<6;k++){if(a1[k].get(i)===b1[k].get(j))n++;if(a2[k].get(i)===b2[k].get(j))n+=.5}return n}}
// The atoms of A matched to those of B (Map): grown from several starts along the bonds, and the matching with the fewest differences taken.
// Atoms that lie on the drawing at the same place belong together, those far apart do not
function diffMatch(A,B){
  const like=diffAlike(A,B),L=(M=>{const d=[...M.bonds.values()].flatMap(b=>{const p=M.all[b.p].px,q=M.all[b.q].px;return p&&q?[length2d(p,q)]:[]});return d.length?median(d):0})(A.at.some(a=>a.px)?A:B),
    mid=M=>[0,1].map(c=>{const v=M.at.map(a=>a.xy[c]);return (Math.min(...v)+Math.max(...v))/2}),ma=mid(A),mb=mid(B),
    apart=(a,b)=>L&&a.px&&b.px?length2d(a.px,b.px)/L:null,loose=(a,b)=>Math.hypot(a.xy[0]-ma[0]-b.xy[0]+mb[0],a.xy[1]-ma[1]-b.xy[1]+mb[1]),
    w=new Map(),pair=(i,j)=>{const k=i+','+j;let v=w.get(k);if(v===undefined){const a=A.all[i],b=B.all[j],d=apart(a,b);v=like(i,j)+(d===null?.6/(1+loose(a,b)):d<.45?4:d>.9?-12:0);w.set(k,v)}return v};
  const grow=(i0,j0,anew)=>{const to=new Map(),back=new Map(),put=(i,j)=>{to.set(i,j);back.set(j,i)};put(i0,j0);
    for(let least=6;;){let best=null,top=least;
      for(const [i,j] of to)for(const p of A.all[i].nb)if(p>=0&&!to.has(p))for(const q of B.all[j].nb)if(q>=0&&!back.has(q)){
        let v=pair(p,q)+(A.bonds.get(diffKey(i,p)).o===B.bonds.get(diffKey(j,q)).o?.3:0);for(const n of A.all[p].nb)if(to.has(n))v+=B.bonds.has(diffKey(to.get(n),q))?2:-2;if(v>=top){top=v+1e-9;best=[p,q]}}
      // (then a new start for a part behind an atom that only one of them has; and last what is merely left at the same place)
      if(!best&&anew&&least===6){let t=4;for(const a of A.at)if(!to.has(a.i))for(const b of B.at)if(!back.has(b.i)){const v=pair(a.i,b.i);if(v>t){t=v;best=[a.i,b.i]}}}
      if(best)put(...best);else if(least>0)least=0;else return to}};
  const starts=[],near=[];
  for(const a of A.at){const v=B.at.map(b=>[pair(a.i,b.i),b.i]).sort((x,y)=>y[0]-x[0]);if(v.length)near.push({i:a.i,top:v[0][0],n:v.filter(x=>x[0]>v[0][0]-1).length,v})}
  near.sort((x,y)=>y.top-x.top||x.n-y.n);for(const x of near.slice(0,4))for(const [,j] of x.v.slice(0,6))starts.push([x.i,j]);
  let best=null,least=Infinity;
  // (where atoms of only one are found, also without new starts: a changed end may look more like another one)
  for(const [i,j] of starts)for(const anew of [true,false]){const to=grow(i,j,anew),d=diffPlaces(A,B,to);let c=0;for(const x of d)c+=x.k==='atom'?x.n:/text|bond/.test(x.k)?1:.5;
    for(const [p,q] of to){const a=A.all[p],b=B.all[q],e=apart(a,b);c+=e===null?.002*Math.min(5,loose(a,b)):e>.9?2:.05*e}
    if(c<least-1e-9){least=c;best={to,list:d}}if(!d.some(x=>x.k==='atom'))break}
  return best}
// Whether two centres that are matched turn the same way: true, false, or null where their neighbours are not the same ones
function diffTurn(a,b,to,back){
  const x=a.nb.map(n=>n<0?-1:to.get(n)??-2),y=b.nb.map(n=>n<0?-1:back.has(n)?n:-3);if(x.length!==y.length)return null;
  const p=x.filter(n=>!y.includes(n)),q=y.filter(n=>!x.includes(n));if(p.length>1||p.length!==q.length)return null;if(p.length)x[x.indexOf(p[0])]=q[0];
  let odd=false;for(let i=0;i<x.length;i++)if(x[i]!==y[i]){const j=x.indexOf(y[i],i);if(j<0)return null;[x[i],x[j]]=[x[j],x[i]];odd=!odd}
  return (a.tag===b.tag)!==odd}
// What differs under a matching: [{k: kind, a, b: the atoms of the place in each, side: the one that has it (0, 1) or leaves it open, say: both, n: atoms}]
function diffPlaces(A,B,to){
  const back=new Map([...to].map(([i,j])=>[j,i])),out=[],get=(M,p,q)=>M.bonds.get(diffKey(p,q));
  // atoms that only one has, joined ones together; for the other one the atoms they are bonded to
  for(const [side,M,has,over] of [[0,A,to,i=>to.get(i)],[1,B,back,j=>back.get(j)]]){const seen=new Set();
    for(const s of M.at)if(!has.has(s.i)&&!seen.has(s.i)){const c=[s.i],ends=new Set();seen.add(s.i);for(const v of c)for(const n of M.all[v].nb)if(n>=0){if(has.has(n))ends.add(over(n));else if(!seen.has(n)){seen.add(n);c.push(n)}}
      out.push({k:'atom',side,n:c.length,[side?'b':'a']:c,[side?'a':'b']:[...ends]})}}
  for(const [i,j] of to){const a=A.all[i],b=B.all[j],at={a:[i],b:[j]};
    if(a.say!==b.say)out.push({k:'text',...at,say:[a.say,b.say]});else if(a.c!==b.c)out.push({k:'charge',...at,say:[a.c,b.c]});else if(a.dot!==b.dot)out.push({k:'dot',...at})}
  // bonds between matched atoms: missing in one, or of another order. (An aromatic ring may be written with its double bonds the other way
  // round: where the sum at an atom differs, the double bond is gained or lost there, wherever it was written)
  const sum=new Map(),off=[];
  for(const x of A.bonds.values()){if(!to.has(x.p)||!to.has(x.q))continue;const j=[to.get(x.p),to.get(x.q)],y=get(B,...j);
    if(!y){out.push({k:'bond',side:0,a:[x.p,x.q],b:j});continue}
    for(const i of [x.p,x.q])sum.set(i,(sum.get(i)||0)+x.o-y.o);if(x.o!==y.o&&!(x.ar&&y.ar))off.push([x,y])}
  for(const y of B.bonds.values())if(back.has(y.p)&&back.has(y.q)&&!get(A,back.get(y.p),back.get(y.q)))out.push({k:'bond',side:1,a:[back.get(y.p),back.get(y.q)],b:[y.p,y.q]});
  // (an atom put into a bond: the bond itself is not told as well)
  for(const x of out.filter(x=>x.k==='bond'))if(out.some(y=>y.k==='atom'&&y.side!==x.side&&(x.side?x.b:x.a).every(i=>(x.side?y.b:y.a).includes(i))))out.splice(out.indexOf(x),1);
  const left=new Map([...sum].filter(([,v])=>v)),orders=(i,n,say)=>out.push({k:'order',a:[i,n],b:[to.get(i),to.get(n)],say});
  if(off.length&&!left.size)for(const [x,y] of off)orders(x.p,x.q,[x.o,y.o]);
  else if(left.size){for(const [x,y] of off)if(left.has(x.p)&&left.has(x.q)&&left.get(x.p)===x.o-y.o&&left.get(x.q)===x.o-y.o){orders(x.p,x.q,[x.o,y.o]);left.delete(x.p);left.delete(x.q)}
    for(const [i,v] of [...left])if(left.has(i)){const n=A.all[i].nb.find(n=>n!==i&&left.get(n)===v&&get(B,to.get(i),to.get(n)));if(n===undefined)continue;orders(i,n,v===1?[2,1]:v===-1?[1,2]:null);left.delete(i);left.delete(n)}
    for(const i of left.keys())if(off.some(([x])=>x.p===i||x.q===i))out.push({k:'order',a:[i],b:[to.get(i)]})}
  // configuration; one that is only missing counts where the other one could have it
  const same=!out.length;
  for(const [i,j] of to){const a=A.all[i],b=B.all[j];if(!a.tag&&!b.tag)continue;
    if(a.tag&&b.tag){if(diffTurn(a,b,to,back)===false)out.push({k:'stereo',a:[i],b:[j]})}
    else if(same||(a.tag?b:a).may)out.push({k:'stereo',side:a.tag?1:0,a:[i],b:[j]})}
  for(const x of A.bonds.values()){const y=to.has(x.p)&&to.has(x.q)&&get(B,to.get(x.p),to.get(x.q));if(!y||x.o!==2||y.o!==2||!x.ez&&!y.ez)continue;const at={a:[x.p,x.q],b:[to.get(x.p),to.get(x.q)]};
    if(x.ez&&y.ez){let turned=x.ez!==y.ez;for(const r of x.refs){const end=A.all[x.p].nb.includes(r)&&r!==x.q&&(r>=0||x.refs[0]===r)?0:1,s=to.get(end?x.q:x.p),q=y.refs.find((n,k)=>(k?y.q:y.p)===s),v=r<0?-1:to.get(r)??-2;if(q!==undefined&&v!==q&&!(v===-2&&!back.has(q)))turned=!turned}
      if(turned)out.push({k:'ez',...at})}
    else if(same||(x.ez?y:x).may)out.push({k:'ez',side:x.ez?1:0,...at})}
  return out}
const diffBrackets=r=>bracketList(r.style?.bracket).map(b=>b.label+'/'+bracketAtoms(b).length).sort().join();
const diffSame=(r,q)=>genericKey(r)===genericKey(q)&&diffBrackets(r)===diffBrackets(q);
// The differences of two candidates: {list, far: too much differs for places, same: the same structure drawn in another way, salt, bracket} or null
function diffOf(r,q){
  if(!r||!q||r.joint||q.joint||!r.block||!q.block)return null;const of=diffPairs.get(r)||new WeakMap();diffPairs.set(r,of);const old=of.get(q);if(old&&old.at[0]===r.block&&old.at[1]===q.block)return old;
  let d={list:[]};if(diffSame(r,q))d.same=true;else try{const A=diffModel(r),B=diffModel(q),m=diffMatch(A,B);d.salt=saltKey(r)!==saltKey(q);d.bracket=diffBrackets(r)!==diffBrackets(q);
    if(coreKey(r)!==coreKey(q)){d.list=m.list.sort((x,y)=>DIFF_KINDS.indexOf(x.k)-DIFF_KINDS.indexOf(y.k));const n=Math.min(A.at.length,B.at.length);
      d.far=m.to.size<.6*n||m.list.filter(x=>!/stereo|ez/.test(x.k)).reduce((s,x)=>s+(x.n||1),0)>Math.max(8,.4*n)}}catch(e){console.error('candidates',e)}
  d.at=[r.block,q.block];of.set(q,d);return d}
// The line for candidates k and l (their letters), as: "候補 A と B の違い：立体 3か所（A は未指定）"
function diffText(d,k,l){
  const who=[k,l],head='候補 '+k+' と '+l,out=[],n=new Map(),plain=x=>/^[A-Za-z0-9'’,()+-]{1,12}$/.test(x),sign=c=>!c?'なし':(Math.abs(c)>1?Math.abs(c):'')+(c>0?'＋':'−'),bond={1:'単結合',2:'二重結合',3:'三重結合'};
  if(d.same)return head+' は同じ構造で、描き方だけが違います。';if(d.far)return head+' は骨格が大きく違います。';
  const both=f=>x=>x.say&&x.say.every(v=>f(v))?'（'+k+' は'+f(x.say[0])+'、'+l+' は'+f(x.say[1])+'）':'',only=x=>'（'+who[x.side]+' だけ）',open=x=>x.side===undefined?'（逆向き）':'（'+who[x.side]+' は未指定）',
    as={atom:['原子','個',only],bond:['結合','本',only],text:['文字','か所',both(v=>plain(v)?' '+v:'')],charge:['電荷','か所',both(v=>v?' '+sign(v):sign(v))],dot:['点や質量数','か所',()=>''],order:['結合の本数','か所',both(v=>bond[v]||'')],ez:['二重結合の向き','か所',open],stereo:['立体','か所',open]};
  for(const x of d.list){const [w,u,f]=as[x.k],key=[w,u,f(x)].join('|');n.set(key,(n.get(key)||0)+(x.n||1))}
  for(const [key,v] of n){const [w,u,t]=key.split('|');out.push(w+' '+v+u+t)}
  if(d.salt)out.push('塩や対イオン');if(d.bracket)out.push('括弧');
  return out.length?head+' の違い：'+out.join('、'):head+' は構造が違います（違う場所は示せません）。'}
// The candidate on display and the one it is compared with: the first of the others that are offered. {d, side: which of the two is on display, r, q, text}
function diffNow(){
  const seen=shownRows(),r=chosen,q=seen.find(x=>x!==r);if(seen.length<2||!seen.includes(r)||!q)return null;const i=rows.indexOf(r),j=rows.indexOf(q),side=i<j?0:1,d=side?diffOf(q,r):diffOf(r,q);
  return d&&{d,side,r,q,text:diffText(d,LETTERS[Math.min(i,j)],LETTERS[Math.max(i,j)]),list:d.same||d.far?[]:d.list.slice(0,DIFF_RINGS)}}
// Atom i of the MOL block of r among the drawn ones; one inside a label stands at the label
function drawnOf(r,atoms){
  const by=new Map(atoms.map(a=>[+a.id-10,a])),groups=r.style?.groups||[];
  return i=>by.get(i)||groups.filter(k=>k.atoms?.includes(i)).map(k=>by.get(k.first)||k.atoms.map(j=>by.get(j)).find(Boolean)).find(Boolean)}
// The places in the preview, for acsPreview (atoms as it has them; one inside a label stands at the label)
function diffSpots(now,atoms){
  const node=drawnOf(now.r,atoms),out=[];
  for(const x of now.list){const p=[...new Set((now.side?x.b:x.a).map(node).filter(Boolean))];if(p.length)out.push(diffMean(p.map(a=>[a.x,a.y])))}
  return out.filter((p,i)=>!out.slice(0,i).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1))}
const diffMean=P=>({x:P.reduce((s,p)=>s+p[0],0)/P.length,y:P.reduce((s,p)=>s+p[1],0)/P.length});
// The places in the original, as parts of its width and height, and the size of a ring; from the candidate that lies on the drawing there
function diffOriginal(now){
  const t=lastTrace,out=[];if(!t?.W)return out;const M=[now.r,now.q].map(diffModel),turn=p=>{const x=p.x/t.W,y=p.y/t.H;return sideways?(sideways.way>0?{x:y,y:1-x}:{x:1-y,y:x}):{x,y}},
    own=x=>[now.side?x.b:x.a,now.side?x.a:x.b],at=(m,l)=>{const p=l.map(i=>m.all[i].px);return p.length&&p.every(Boolean)?diffMean(p):null};
  // (an atom that only one of the two has is shown where that one has it)
  for(const x of now.list){const [a,b]=own(x),mine=x.k!=='atom'||x.side===now.side,p=mine?at(M[0],a)||at(M[1],b):at(M[1],b)||at(M[0],a);if(p&&!out.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<2))out.push(p)}
  return out.map(turn)}
// The line, the check box and the rings over the original for what is on display; gives the function for the rings of the preview, or null.
// A question about a doubtful place goes first: then only the line is there
function diffShow(){
  const now=chosen&&!chosen.joint?diffNow():null,first=!!asking||!!chosen?.unasked?.at?.length||!!el('stopMark')&&!el('stopMark').dataset.diff,rings=!!now?.list.length&&!first;
  el('diffLine').hidden=!now;el('diffLine').textContent=now?tr(now.text)+(rings&&el('mark').checked&&now.d.list.length>DIFF_RINGS?tr('（丸印は'+DIFF_RINGS+'か所まで）'):''):'';el('diff').hidden=!rings;
  if(el('stopMark')?.dataset.diff)markStop(null);if(!rings||!el('mark').checked)return null;
  const [p,...more]=diffOriginal(now),t=lastTrace;
  if(p){const d=[...diffModel(now.r).bonds.values()].map(b=>[b.p,b.q].map(i=>diffModel(now.r).all[i].px)).filter(q=>q[0]&&q[1]).map(q=>length2d(...q)),L=d.length?median(d):0;markStop(p,more,L?Math.max(.4*L/Math.max(t.W,t.H),.014):.03);el('stopMark').dataset.diff='1'}
  return atoms=>diffSpots(now,atoms)}
function diffClear(){el('diffLine').hidden=el('diff').hidden=true;el('diffLine').textContent='';if(el('stopMark')?.dataset.diff)markStop(null)}
// Whether two candidates look the same: the same labels and bonds at the same places (to a quarter of a bond), wherever on the page they stand
function diffLookSame(r,q){
  const see=x=>{const d=new DOMParser().parseFromString(x.cdxml,'application/xml'),N=[...d.querySelectorAll('page > fragment > n')].map(e=>({p:e.getAttribute('p').trim().split(/\s+/).map(Number),t:(e.querySelector(':scope > t')?.textContent||'')+'|'+(e.getAttribute('Element')||6)+'|'+(e.getAttribute('Charge')||0),id:e.id})),m=diffMean(N.map(n=>n.p)),at=new Map(N.map(n=>[n.id,{x:n.p[0]-m.x,y:n.p[1]-m.y}]));
    const B=[...d.querySelectorAll('page > fragment > b')].map(e=>{const p=at.get(e.getAttribute('B')),q=at.get(e.getAttribute('E')),w=e.getAttribute('Display')||'';return p&&q?{x:(p.x+q.x)/2,y:(p.y+q.y)/2,t:(e.getAttribute('Order')||1)+'|'+w+(/Begin|End/.test(w)?Math.round(Math.atan2(q.y-p.y,q.x-p.x)*4/Math.PI):'')}:null}).filter(Boolean);
    return [...N.map(n=>({...at.get(n.id),t:n.t})),...B,...[...d.querySelectorAll('page > graphic, page > curve, page > bracketedgroup')].map(e=>({x:0,y:0,t:e.nodeName}))]},P=see(r),Q=see(q);
  if(P.length!==Q.length)return false;const used=new Set();
  return P.every(p=>{const k=Q.findIndex((q,i)=>!used.has(i)&&q.t===p.t&&Math.hypot(p.x-q.x,p.y-q.y)<3.6);return k>=0&&used.add(k)})}
// A candidate that is the same structure as one before it and looks the same is not offered
function dropSame(){
  const kept=[];for(const r of rows){let twin=false;try{twin=kept.some(q=>!r.joint&&!q.joint&&diffSame(r,q)&&diffLookSame(r,q))}catch{}if(!twin)kept.push(r)}
  if(kept.length===rows.length)return;rows=kept;
  // (a note that names a candidate by its letter may name another one now)
  for(const r of rows)r.note=(r.note||'').split('。').filter(s=>s&&!/候補 [A-C]/.test(s)).map(s=>s+'。').join('')}

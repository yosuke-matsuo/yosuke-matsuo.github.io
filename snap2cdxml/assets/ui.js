'use strict';
const el=id=>document.getElementById(id);
// the help in the image box shows the paste keys of this computer only; on a phone or tablet, choosing an image
{const pf=navigator.userAgentData?.platform||navigator.platform||'',touch=matchMedia('(pointer:coarse)').matches&&!matchMedia('(hover:hover)').matches;
  document.documentElement.dataset.os=touch?'touch':/Mac/i.test(pf)?'mac':'win'}
let busy=false,rows=[],chosen=null,lastInput=null,lastWork=null,lastTrace=null,filename='structure',source='',sideways=null;
const LETTERS='ABC';
// Use the structure built from the drawing itself (trace.js, buildFromTrace) to order, add to or replace the recognized candidates.
const BUILT_AUTO=true;
let builtInfo=null;
// Candidates that do not lie on the drawing are left out when A does; "ほかの候補も表示" brings them back.
let showAll=false;
// (every atom has its place on the drawing; whole: and no line of the drawing is left over)
// (or the structure is the one built from the lines and letters alone)
const fits=r=>!!r.asBuilt||!!r.poses?.[4]&&r.traced!=='partial',shownRows=()=>rows.filter(r=>showAll||!r.hide);
// Copy and save always export the candidate on display.
const canExport=()=>!!chosen&&!busy;
function status(text,bad=false){el('status').textContent=tr(text);el('status').title='';el('status').classList.toggle('warn',bad)}
function lock(value){
  busy=value; document.body.classList.toggle('busy',value);
  document.querySelectorAll('[data-id], #open, #reset').forEach(x=>x.disabled=value);
  el('spin').hidden=!value;
}
// Nothing on display as the result
function clearShown(){
  chosen=null;resetCopy();diffClear();el('info').hidden=true;el('copy').disabled=el('adjust').hidden=el('fixBox').hidden=true;
  for(const id of ['result','tabs','more'])el(id).hidden=true;
  el('result').removeAttribute('src');el('smiles').textContent='';
  el('save').disabled=el('svg').disabled=el('png').disabled=el('mol').disabled=true;el('notice').hidden=false;
}
function clearAll(){
  askClose();rows=[];builtInfo=null;showAll=false;el('others').hidden=true;lastInput=lastWork=lastTrace=null;el('given').hidden=true;el('given').open=false;el('givenSmiles').value='';
  if(source.startsWith('blob:')) URL.revokeObjectURL(source);
  source='';markStop(null);clearShown();
  el('original').hidden=true;el('original').removeAttribute('src');
  el('reset').disabled=true;el('prompt').hidden=false;
  el('drop').classList.remove('filled');
  el('message').textContent=tr('ここに構造式が表示されます');
  status('');
}
// Nothing could be built from the drawing, and there is no other reading (a page without the recognition network): the message, with the
// place where the building stopped (at: as parts of the width and height of the picture) for the ring over the original
function cannotBuild(work,at){
  try{pixels(work)}catch(e){return e}
  return Object.assign(new Error((at?'元の画像の丸印の所を読み取れず、構造を組み立てられませんでした。':'元の画像の線と文字から構造を組み立てられませんでした。')+'構造式を1つだけ、大きく表示して切り抜き直してください。'),{at})}
function markStop(at,more=[],size=0){
  // (more: places that are asked for after this one, with a thinner ring; size: of places of equal rank, the radius as a part of the longer side)
  el('stopMark')?.remove();if(!at)return;const img=el('original'),W=img.naturalWidth,H=img.naturalHeight,r=(size||.045)*Math.max(W,H),n='http://www.w3.org/2000/svg',s=document.createElementNS(n,'svg');
  // (drawn over the picture in its own measure, fitted into the frame as the picture is)
  for(const [k,v] of Object.entries({id:'stopMark',viewBox:'0 0 '+W+' '+H,style:'position:absolute;inset:0;width:100%;height:100%;pointer-events:none','aria-hidden':'true'}))s.setAttribute(k,v);
  for(const p of [at,...more]){const c=document.createElementNS(n,'circle');for(const [k,v] of Object.entries({cx:p.x*W,cy:p.y*H,r,fill:'none',stroke:'#d2691e','stroke-width':size?Math.max(W,H)/260:p===at?r/6:r/12}))c.setAttribute(k,v);s.appendChild(c)}
  el('drop').appendChild(s)}
// The atoms at the places where the structure built from the drawing does not fit its ink (inkDoubts)
function doubtfulAtoms(r){const at=r.poses?.[4]?.drawnAt||[],L=lastTrace?.built?.scale||0;
 return [...new Set((r.doubts||[]).flatMap(d=>d.atoms.map(q=>at.reduce((b,p,i)=>{const e=p?Math.hypot(p[0]-q.x,p[1]-q.y):1e9;return e<b[0]?[e,i]:b},[.35*L,-1])[1])))].filter(i=>i>=0)}
function zoomPreview(){
 const zoom=Number(el('zoom').value),img=el('result');
 el('previewFrame').classList.toggle('scaled',!!zoom);
 const w=chosen?.svg.match(/width="([.0-9]+)pt"/);
 img.style.width=zoom&&w?(Number(w[1])*zoom)+'pt':'';
}
el('zoom').onchange=zoomPreview;
el('others').onclick=()=>{showAll=true;show(rows.indexOf(chosen))};
el('mark').onchange=renderPreview;
function changeLabels(){
 const r=chosen;
 if(!r||busy)return;
 let m;
 try{
   m=r.rd.get_mol(r.block);
   const style={...r.style,me:el('me').value,abbr:el('abbr').value,bridge:el('bridge').checked};
   Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,style));resetCopy();
 }catch{status('構造を確認できないため、直前の表記を保持しました。',true)}
 finally{m?.delete()}
 renderPreview();
}
el('me').onchange=el('abbr').onchange=el('bridge').onchange=changeLabels;
// A bracket with a number can be written out as that many CH2 groups (and put back as drawn)
el('expand').onchange=()=>{
 const r=chosen,i=rows.indexOf(r);
 if(!r||busy||i<0)return;
 try{
   if(r.unexpanded)rows[i]=r.unexpanded;
   else{const b=r.style.bracket;if(!b?.numeric)return;
     GENERIC=new Map(r.style.generic);const x=convert(r.rd,b.expanded,b.seen);x.note=r.note;x.unexpanded=r;
     rows[i]=x;try{place(lastWork,lastTrace,[x],true)}catch(e){rows[i]=r;throw e}}
   show(i);
 }catch{el('expand').checked=!!r.unexpanded;status('構造を確認できないため、直前の表記を保持しました。',true)}
};
// groups written as labels in the drawing join the abbreviations, shown as drawn (the abbreviation list keeps the others)
// (an abbreviation of the same atoms takes the drawn text in place, and the text it had comes back for another layout)
function drawnGroups(style,pose){
 const same=(a,b)=>a.first===b.first&&a.atoms.length===b.atoms.length,all=(pose.drawnGroups||[]).map(k=>({...k,drawn:true}));
 const base=(style.groups||[]).filter(k=>!k.drawn).map(k=>{const {orig,...o}=k;return orig?{...o,...orig}:o});
 const relabel=[],groups=base.map((k,i)=>{const x=all.find(x=>same(x,k));if(!x)return k;relabel.push(i);return {...k,orig:{label:k.label,rev:k.rev},label:x.label,rev:x.rev}});
 const extra=all.filter(x=>!base.some(k=>same(x,k)));
 // (the bracket and the net charge of a complex are set from the atoms where they are in the drawing)
 return {arcs:pose.arcs||[],...(style.overall?{overall:{...style.overall,at:pose.drawnAt||null}}:{}),ionAt:pose.ionAt?{net:0,first:pose.ionAt,at:pose.drawnAt}:null,groups:groups.concat(extra),auto:[...new Set([...(pose.abbr||[]),...relabel])].concat(extra.map((_,i)=>base.length+i))};
}
// Metal and other two-letter element symbols read in a drawn label (ONa, Me3Sn, Cr) that the candidate does not contain:
// counterions as written in the note: "[Br-].[Br-]" → Br⁻ × 2, "F[P-](F)(F)(F)(F)F" → PF₆⁻
const ionText=ions=>{const n=new Map();for(const x of ions.split('.')){const p=polyIon(x),t=(p?.name?p.name.replace(/\d/g,d=>'₀₁₂₃₄₅₆'[d]):p?p.el+'F'+'₀₁₂₃₄₅₆'[p.n]:x.slice(1,-2))+(x.includes('+')?'⁺':'⁻');n.set(t,(n.get(t)||0)+1)}
  return [...n].map(([t,k])=>k>1?t+' × '+k:t).join('、')};
// the recognizer can leave out a counterion or a ligand, so the drawn label is named for checking
const DRAWN_ELEMENTS=/(Li|Na|K|Mg|Ca|Cs|Rb|Sr|Ba|Zn|Cu|Ag|Au|Pd|Pt|Rh|Ru|Ir|Os|Sn|Cr|Fe|Ni|Mn|Al|Se|Te|Ge|Hg|Zr|Hf|Mo|Bi|Sb|Ga)(?![a-zH])/g;// (not before H: CsH is C6H read in small print)
function missingDrawn(r){
 const labels=[...lastTrace?.labels||[],...lastTrace?.leftOut||[]],have=new Set((r.smiles||'').match(/[A-Z][a-z]?/g)||[]);for(const t of r.kept||[])for(const e of t.match(/[A-Z][a-z]?/g)||[])have.add(e);
 const out=[];for(const L of labels){const t=(L.text||'').replace(/Ne(?![a-z])/g,'Na');// (a noble gas is never drawn: Ne is Na read in small print)
 if(!/^[A-Za-z0-9]{1,8}$/.test(t))continue;
  // (a halogen; not the F among the letters A to F that name the rings)
  if(/^(F|Cl|Br|CF3|F3C|CCl3)$/.test(t)&&!(t==='F'&&labels.some(q=>/^[ADE]$/.test(q.text||'')))){const e=/Cl|Br|F/.exec(t)[0];if(!have.has(e)&&!out.includes(t))out.push(t)}
  // (nor two atoms in small print within a longer label: the Os of OsO3, a sulfate)
  for(const m of t.matchAll(DRAWN_ELEMENTS))if(!have.has(m[1])&&!out.includes(t)&&!(t!==m[1]&&[...m[1].toUpperCase()].every(c=>have.has(c))))out.push(t)}
 // (a salt written in a line of text beside the drawing)
 for(const {salt} of lastTrace?.setAside||[])if(salt&&!(r.smiles||'').includes('.')&&!(r.kept||[]).join().includes(salt)&&!out.includes(salt))out.push(salt);
 return out}
function renderPreview(){
 const r=chosen,rings=diffShow(),odd=r.edited||r.joint?[]:doubtfulAtoms(r);
 // (of several molecules in one picture: what is to be said of any of them)
 const all=r.joint||[r],chair=all.some(q=>q.style.plain?.some(a=>!(q.style.persp||[]).some(p=>p[0]===a)));// (a centre that a wedge of the front bridge shows is read by ChemDraw)
 const br=r.style.bracket;
 const miss=r.edited||r.joint?[]:missingDrawn(r);
 // what to check comes first (in the warning colour), then what the CDXML cannot show
 const check=[],about=[],quote=a=>a.map(t=>'「'+t+'」').join('');
 if(miss.length)check.push('元の画像の'+quote(miss)+'が出力に含まれていません。');
 if(r.kept?.length)check.push(quote(r.kept)+'は文字のまま出力します。');
 if(all.some(q=>!q.edited&&(q.doubt||!NETWORK&&q!==r&&q.letters?.length)))check.push('大きさを変えて読むと結果が変わる図です。元の画像と見比べてください。');
 if(r.past&&!r.edited)check.push('元の画像に読み取れない所'+(r.past==='ring'?'（丸印）':'')+'があり、それを除いて組み立てた構造です。元の画像と見比べてください。');
 if(all.some(q=>q.unproved&&!q.edited))check.push('元の画像の一部を読み取れず、結果に含まれていない印や文字があるかもしれません。元の画像と見比べてください。');
 if(r.unasked&&!r.edited)check.push(r.unasked.wrong?'元の画像の丸印の所は、この構造に正しく入っていません。コピーまたは保存した後に、ChemDraw などで直してください。':r.unasked.closed?'元の画像の丸印の所は、読みが確認されていません。':'元の画像の丸印の所は、読みがまだ確認されていません。下の質問で確かめてください。');
 for(const br of all.map(q=>q.style.bracket).filter(b=>b&&!b.checked).slice(0,1))check.push('括弧の位置と'+(br.numeric?'数':'添字')+'を元の画像と確認してください。');
 if(all.some(q=>bracketList(q.style.bracket).some(b=>!b.label)))check.push('括弧の数や添字を読み取れませんでした。元の画像と確認してください。');
 for(const b of all.flatMap(q=>bracketList(q.style.bracket)).filter(b=>b.frame).slice(0,1))check.push('括弧の中の'+b.label+'個分は、CDXMLには括弧と数で、SMILESとMOLには1個分だけを書き出します。');
 if(all.some(q=>q.unexpanded))check.push('展開した鎖の長さを元の画像と確認してください。');
 if(all.some(q=>q.open?.guess&&!q.edited))check.push('元の画像のくさびを読み取れなかった立体中心があります。元の画像と確認してください。');
 else if(all.some(q=>q.open?.undrawn&&!q.asBuilt&&!q.edited))check.push('元の画像にくさびのない立体中心に、立体配置が付いています。元の画像と確認してください。');
 if(all.some(q=>q.open?.dbl&&!q.asBuilt&&!q.edited))check.push('二重結合の位置を元の画像と確認してください。');
 for(const q of all)if(typeof q.hcl==='string')about.push('対イオン '+ionText(q.hcl)+' を含みます。');else if(q.hcl)about.push('HCl × '+q.hcl+' を含みます。');
 // (a ring drawn as a circle with its letter, and the group on it: over the drawing, or missing where the structure is not laid on it)
 const arcs=all.flatMap(q=>q.style.arcs||[]),ringArcs=arcs.some(a=>a[2]!=='tail'&&a[2]!=='hbond'&&a[3]);
 if(!r.edited&&!r.joint&&!ringArcs&&lastTrace?.arcs?.some(a=>a.with))check.push('元の画像の円で描かれた環が出力に含まれていません。');
 if(arcs.some(a=>a[2]!=='tail'&&a[2]!=='hbond'))about.push('構造を省略した円弧は図形として重ねています。SMILES と MOL には含まれません。');
 if(arcs.some(a=>a[2]==='hbond'&&a[4]))about.push('形成途中の結合の点線は図形として重ねています。SMILES と MOL には含まれません。');
 if(arcs.some(a=>a[2]==='hbond'&&!a[4]))about.push('水素結合の点線は図形として重ねています。SMILES と MOL には含まれません。');
 if(ringArcs)about.push('円で描かれた環の文字と、その環の置換基も図形です。');
 if(chair||all.some(q=>q.mode===4&&q.style.perspWarn))about.push('この図の立体配置の一部は、ChemDraw では立体配置として読まれません。MOL には候補の立体配置が入ります。');
 if(r.unclear)about.push('元の画像のくさび、太線、破線からは立体配置を決められない中心があり、SMILES と MOL ではその中心を指定していません。');
 if(r.noEZ)about.push('元の画像から E/Z を読めない二重結合があり、その部分は指定していません。');
 if(!r.edited&&r.layers)check.push('灰色で描かれた奥の線が手前の線に隠れる所は、環を補って読み取りました。元の画像と確認してください。');
 if(r.letters?.length)check.push('元の画像の文字'+quote(r.letters)+'は、読み取りが不確かです。元の画像と確認してください。');
 if(!r.edited&&r.doubts?.length)check.push('元の画像の線や文字と合わない可能性がある所があります'+(odd.length?'（橙色で表示、画面のみ）':'')+'。元の画像と確認してください。');
 if(r.oxides)check.push('元の画像で電荷の記号が書かれていない原子があります。表示は元の画像のままで、SMILES と MOL では電荷（N⁺、O⁻ など）をつけています。');
 if(r.givenH?.length)check.push('元の画像の文字'+quote(r.givenH)+'は、結合が1本足りません。表示は元の画像のままで、SMILES と MOL では H を補っています。');
 if(!r.edited&&all.some(q=>q.mode===4&&q.poses[4]?.against))check.push('元の画像のくさびのまま描くと別の立体配置に読まれるため、実線と破線を入れ替えた結合があります。立体配置を確認してください。');
 if(r.turnedHash&&!r.edited)check.push('細い側が N、O や末端の基にある破線くさびは、炭素から奥へ向かう結合として読みました。立体配置を確認してください。');
 if(r.plainN)check.push('元の画像で結合が4本ある N に＋が書かれていません。表示は元の画像のままで、SMILES と MOL では N⁺ です。');
 if(r.clash)about.push('橋かけ環のくさびと破線の向きが互いに合わず、このままの立体配置では組み立てられません。元の図の向きを確認してください。');
 if(r.openStereo)about.push('立体的に描かれた骨格の立体配置は、SMILES と MOL では指定していません。');
 el('saltNote').textContent=tr(check.concat(about).join(''));el('info').hidden=!check.length&&!about.length;el('info').classList.toggle('warn',!!check.length);
 el('expandLabel').hidden=!(br?.numeric&&br.expanded||r.unexpanded);el('expand').checked=!!r.unexpanded;
 el('meLabel').hidden=!r.hasMe;el('abLabel').hidden=!r.abbrs;el('abbr').value=r.style.abbr||'';el('bridgeLabel').hidden=!r.bridges;
 el('me').value=r.style.me||'';el('bridge').checked=!!r.style.bridge;
 el('bridgeCount').textContent=tr(r.style.bridge&&r.bridges?(r.added+' / '+r.bridges+' か所を反映'):'');

 // (the places in doubt, and of what is asked or what differs between the candidates)
 const un=!r.edited&&r.unasked,spots=un&&un.at.length?atoms=>un.at.flatMap(p=>askAtom(un.b,p,atoms)):rings,svg=odd.length||spots?acsPreview(r.cdxml,atoms=>[...new Set(odd.map(drawnOf(r,atoms)).filter(Boolean)),...(spots?spots(atoms):[])]):r.svg;
 el('result').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 zoomPreview();
}
function show(i){
  chosen=rows[i];
  resetCopy();el('copy').disabled=false;el('adjust').hidden=el('fixBox').hidden=!!chosen.joint;if(chosen.joint)el('given').hidden=true;
  el('mode').options[0].disabled=!chosen.poses[0];
  el('mode').options[1].disabled=!chosen.poses[1];
  el('mode').options[3].hidden=!chosen.poses[2];
  el('mode').options[4].hidden=!chosen.poses[3];
  el('mode').options[5].hidden=!chosen.poses[4];
  el('compare').disabled=!chosen.target;
  el('mode').options[0].textContent=tr(chosen.poses[0]&&chosen.poses[0].score<.65?'元の画像に合わせる（推定困難）':'元の画像に合わせる');
  el('mode').value=String(chosen.mode);
  // The layout choice is shown only when matching the original is weak.
  el('modeBox').hidden=!!chosen.poses[0]&&chosen.poses[0].score>=.65&&chosen.mode!==-1&&!chosen.poses[3]&&!chosen.poses[4];
  el('degrees').value=chosen.offset;el('degree').textContent=chosen.offset+'°';
  renderPreview();
  el('result').hidden=false;
  el('notice').hidden=true;
  el('smiles').textContent=chosen.smiles;
  el('more').hidden=false;
  el('save').disabled=el('svg').disabled=el('png').disabled=false;el('mol').disabled=!chosen.molExport;
  const seen=shownRows();el('tabs').hidden=seen.length<2;el('others').hidden=seen.length===rows.length;
  ['first','second','third'].forEach((id,k)=>{
    el(id).hidden=k>=rows.length||!seen.includes(rows[k]);
    el(id).setAttribute('aria-pressed',String(k===i));
    el(id).textContent=tr('候補 '+LETTERS[k]+(rows[k]?.edited?'（修正）':''));
  });
  // one short line, only when there is something to decide; why A is A stays in the tooltip
  if(rows.length>1){
    const names='候補 '+seen.map(r=>LETTERS[rows.indexOf(r)]).join('・');
    status(!fits(rows[0])?'元の画像の線と照合できませんでした。候補を見比べ、どれも違うときは元の画像に重ねて修正するか、切り抜き直してください。':
      seen.length>1?names+' を元の画像と比べて選んでください。':rows[0].asBuilt||rows[0].poses[4].whole?'':'元の画像に、結果に含まれない線や文字があります。見比べてください。',true);el('status').title=chosen.note||'';
  }
  // a structure corrected in the overlay (edit.js) says so whenever it is on display
  if(chosen.edited){askClose();status('画面で修正した構造を表示しています。')}
}
// The next way of looking at a picture in which nothing lies on the drawing, for handle: upright, then without its arrows, then without
// its coloured lines (n: the atoms read so far; had: the picture as it is gave a structure, to which the reading goes back). Null when no way is left.
async function lookAgain(img,t,again,n){
  if(late())return null;
  if(again){const plain=again.pic&&!again.color?await withoutColor(img,t):null;return plain&&{pic:plain,color:true,atoms:again.atoms,had:again.had}}
  const had=n>0;
  const turned=await upright(img,t);if(turned)return {turned,atoms:0,had};
  const pic=await withoutArrows(img);if(pic)return {pic,atoms:n,had};
  const plain=await withoutColor(img,t);return plain&&{pic:plain,color:true,atoms:n,had}}
// Colored annotations (NOE arrows, highlights) can be whitened before reading. Black structures are kept.
async function withoutColor(img,t){
  const W=img.naturalWidth,H=img.naturalHeight;if(!W||!H||W*H>4e6)return null;const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(img,0,0);
  const d=x.getImageData(0,0,W,H),a=d.data,bright=new Uint8Array(W*H);let all=0,ink=0;
  for(let i=0;i<W*H;i++){const mx=Math.max(a[i*4],a[i*4+1],a[i*4+2]),mn=Math.min(a[i*4],a[i*4+1],a[i*4+2]);if(mn<200)ink++;if(mx-mn>50){bright[i]=1;if(mn<200)all++}}
  // (letters of the structure in colour, at the end of a line: the colour marks a part of it; not a letter that names a ring, nor a coloured ball read as an O)
  // (white letters in a coloured patch, as a Cl on a green disc: atoms of the structure)
  if(whiteLetters(a.slice(),W,H))return null;
  const k=t?.W?W/t.W:0;const held=l=>!t.graph||t.graph.nodes.some((n,i)=>n.kind!=='label'&&t.graph.adj[i].size===1&&l.boxes.some(b=>toBox(b,n)<.6*t.cap));
  if(all<Math.max(20,.003*ink)||all>.6*ink||k&&(t.labels||[]).some(l=>labelFormula(l.text||'')&&held(l)&&l.boxes.some(b=>{let n=0,m=0,z=0;for(let y=Math.floor(b.y*k);y<(b.y+b.h)*k&&y<H;y++)for(let q=Math.floor(b.x*k);q<(b.x+b.w)*k&&q<W;q++){const i=y*W+q;z++;if(Math.min(a[i*4],a[i*4+1],a[i*4+2])<200){n++;m+=bright[i]}}return m>.6*n&&(n<.65*z||b.w<.35*b.h)})))return null;
  // (nor where a bond in colour goes on from the end of a black line, or from a corner of black lines: it is a part of the structure)
  if(k&&t.graph){const P=t.graph.nodes,A=t.graph.adj,near=(X,Y)=>{for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){const q=Math.round(X*k)+u,y=Math.round(Y*k)+v;if(q>=0&&y>=0&&q<W&&y<H&&bright[y*W+q])return 1}return 0},
      len=(i,j)=>Math.hypot(P[i].x-P[j].x,P[i].y-P[j].y),tint=(i,j)=>{let n=0;for(let u=.2;u<.81;u+=.1)n+=near(P[i].x+u*(P[j].x-P[i].x),P[i].y+u*(P[j].y-P[i].y));return n>=6},all=[];A.forEach((e,i)=>{for(const j of e)if(j>i)all.push(len(i,j))});all.sort((p,q)=>p-q);const L=all[Math.floor(.7*all.length)]||0;
    if(L&&A.some((e,i)=>{const far=[...e].filter(j=>len(i,j)>.35*L),own=far.filter(j=>tint(i,j)),rest=far.filter(j=>!own.includes(j));if(!own.length||!rest.length||!own.some(j=>len(i,j)>.7*L))return false;
      return rest.length===1&&own.length===1||!rest.some(j=>rest.some(q=>q!==j&&((P[j].x-P[i].x)*(P[q].x-P[i].x)+(P[j].y-P[i].y)*(P[q].y-P[i].y))/(len(i,j)*len(i,q))<-.9))}))return null}
  for(let i=0;i<W*H;i++)if(bright[i])a[i*4]=a[i*4+1]=a[i*4+2]=255;
  x.putImageData(d,0,0);const out=new Image();out.src=c.toDataURL('image/png');await out.decode();return out}
// A smaller pale patch over a label or a bond (a highlighter mark on an OH): a patch wider than any line, and the pieces of the
// same colour that the letters cut from it. Its colour is taken out as a filter would be, so that the ink on it stays as it is.
function washPale(a,W,H,patches){
  const q=Math.max(Math.max(W,H)<250?4:6,Math.round(.022*Math.max(W,H))),tint=px=>{const c=[0,0,0];for(const i of px)for(let k=0;k<3;k++)c[k]+=a[i*4+k];return c.map(v=>v/px.length)},of=new Int32Array(W*H);patches.forEach((px,k)=>{for(const i of px)of[i]=k+1});
  const wide=(px,k)=>{const I=new Set(px);return px.some(i=>{const x=i%W,y=(i-x)/W;if((x+y)%2||x+q>W||y+q>H||!I.has(i+q-1)||!I.has(i+(q-1)*W)||!I.has(i+(q-1)*(W+1)))return false;for(let v=0;v<q;v++)for(let u=0;u<q;u++)if(of[i+v*W+u]!==k+1)return false;return true})};
  // (one even colour, no shading; and laid over black ink, not a coloured letter by itself)
  const flat=px=>{const m=px.map(i=>Math.min(a[i*4],a[i*4+1],a[i*4+2])).sort((x,y)=>x-y),at=f=>m[Math.floor(f*(m.length-1))];return at(.6)-at(.35)<25};
  const inked=(px,k)=>{let rim=0,ink=0;for(const i of px){const x=i%W,y=(i-x)/W;if(x<3||y<3||x>=W-3||y>=H-3)continue;if([1,-1,W,-W].every(o=>of[i+o]===k+1))continue;rim++;if([1,-1,W,-W].some(o=>[1,2,3].some(n=>{const j=i+o*n;return Math.max(a[j*4],a[j*4+1],a[j*4+2])<110})))ink++}return ink>.08*rim?ink/rim:0};
  // (nor a round disc without any ink on it: it stands for an atom or a group)
  const disc=px=>{let x0=W,x1=0,y0=H,y1=0;for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}const w=x1-x0+1,h=y1-y0+1;
    return Math.abs(w-h)<=Math.max(1,.08*w)&&px.length>.74*w*h&&px.length<.84*w*h&&px.every(i=>{const x=i%W;return Math.hypot(x-(x0+x1)/2,(i-x)/W-(y0+y1)/2)<.54*Math.max(w,h)+.5})};
  const hits=[];patches.forEach((px,k)=>{if(px.length<2*q*q||!flat(px)||disc(px))return;const r=inked(px,k);
    // (or a bright line of the marker along black bonds, narrow on both sides of them: most of its edge lies on black)
    if(r&&(wide(px,k)||r>.4&&tint(px).some(v=>v>215)&&px.length>=4*q*q))hits.push(tint(px))});if(!hits.length)return false;
  const done=new Uint8Array(W*H),R=2;
  for(const px of patches){
    // (the middle colour of the patch, without its soft edges: in a small piece, the hole of an O, the mean lies far from it)
    const f=[0,1,2].map(k=>{const v=px.map(i=>a[i*4+k]).sort((x,y)=>x-y);return v[v.length>>1]});
    if(![tint(px),f].some(m=>hits.some(h=>h.reduce((t,v,k)=>t+Math.abs(v-m[k]),0)<70)))continue;
    for(const i of px){const x=i%W,y=(i-x)/W;for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++){const X=x+u,Y=y+v,j=Y*W+X;if(X>=0&&Y>=0&&X<W&&Y<H&&!done[j])done[j]=1}}
    for(let j=0;j<W*H;j++)if(done[j]===1){done[j]=2;for(let k=0;k<3;k++)a[j*4+k]=Math.min(255,Math.round(a[j*4+k]/f[k]*255));
      // (what is left of the colour at the edges)
      const hi=Math.max(a[j*4],a[j*4+1],a[j*4+2]);if(hi>200)a[j*4]=a[j*4+1]=a[j*4+2]=hi}}
  return done}
// White letters on a filled patch of strong or dark colour (Cl on a green disc): the patch becomes paper and the letters dark.
function whiteLetters(a,W,H){
  const big=Math.max(W,H),lab=new Int32Array(W*H),dist=(i,c)=>Math.max(...c.map((v,k)=>Math.abs(a[i*4+k]-v)));let n=0;const marks=[],found=[];
  const sat=i=>Math.max(a[i*4],a[i*4+1],a[i*4+2])-Math.min(a[i*4],a[i*4+1],a[i*4+2]);
  for(let s=0;s<W*H;s++){if(lab[s]||sat(s)<90)continue;const c=[a[s*4],a[s*4+1],a[s*4+2]];if(Math.min(...c)>110)continue;n++;const px=[s];lab[s]=n;let x0=W,x1=0,y0=H,y1=0;
    for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+u,Y=y+v,j=Y*W+X;if(X>=0&&Y>=0&&X<W&&Y<H&&!lab[j]&&dist(j,c)<40){lab[j]=n;px.push(j)}}}
    const w=x1-x0+1,h=y1-y0+1;marks.push({c,h,w});if(h<9||w<9||w>.35*big||h>.25*big||px.length<.45*w*h)continue;
    // (what the patch encloses, reached from its box edge or not)
    const out=new Uint8Array(w*h),st=[];const put=(x,y)=>{if(x<0||y<0||x>=w||y>=h||out[y*w+x]||lab[(y+y0)*W+x+x0]===n)return;out[y*w+x]=1;st.push([x,y])};for(let x=0;x<w;x++){put(x,0);put(x,h-1)}for(let y=0;y<h;y++){put(0,y);put(w-1,y)}
    while(st.length){const [x,y]=st.pop();put(x+1,y);put(x-1,y);put(x,y+1);put(x,y-1)}
    let holes=0,white=0,solid=px.length;const k=c.indexOf(Math.min(...c));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=(y+y0)*W+x+x0;if(out[y*w+x]||lab[j]===n)continue;holes++;solid++;if(Math.min(a[j*4],a[j*4+1],a[j*4+2])>200)white++}
    if(solid<.72*w*h||holes<.05*solid||holes>.45*solid||white<.25*holes)continue;
    // (a bold letter in this colour encloses paper too: B, D, R, O, 8)
    {const m=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)m[y*w+x]=lab[(y+y0)*W+x+x0]===n?1:0;if(Math.max(readLetter(m,w,h)[1],readDigit(m,w,h)[1])>.62)continue}
    marks[marks.length-1].patch=true;found.push({n,c,k,x0,y0,x1,y1,w,h,out})}
  // (the marks of a line of text in this colour, of about its height, are no patches: a caption)
  const own=found.filter(({c,h})=>marks.filter(m=>!m.patch&&m.h>.6*h&&m.h<1.6*h&&Math.max(...m.c.map((v,q)=>Math.abs(v-c[q])))<60).length<3);
  for(const {n,c,k,x0,y0,x1,y1,w,h,out} of own){    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=(y+y0)*W+x+x0;if(out[y*w+x])continue;const v=Math.round(255*(1-Math.max(0,Math.min(1,(a[j*4+k]-c[k])/(255-c[k])))));a[j*4]=a[j*4+1]=a[j*4+2]=v}
    // (its soft edge; black ink that touches it stays)
    for(let y=Math.max(0,y0-2);y<Math.min(H,y1+3);y++)for(let x=Math.max(0,x0-2);x<Math.min(W,x1+3);x++){const j=y*W+x;if(sat(j)>25&&c.every((v,q)=>a[j*4+q]>=v-25))a[j*4]=a[j*4+1]=a[j*4+2]=255}}
  return own.length>0}
// The dotted grid of a drawing program behind the structure (single dark pixels in even steps along rows and columns): its
// dots are set to the colour around them. A dot on a line of the drawing stays when the line goes on to both sides of it.
function washGrid(a,W,H){
  const lum=(x,y)=>{const i=(y*W+x)*4;return Math.min(a[i],a[i+1],a[i+2])*.5+Math.max(a[i],a[i+1],a[i+2])*.5},around=[[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];
  const rows=new Map(),cols=new Map(),put=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++)if(lum(x,y)<130&&around.every(([u,v])=>lum(x+u,y+v)>205)){put(rows,y,x);put(cols,x,y)}
  // [the line, its first place, its step]: twelve dots or more, nearly all of them on one even step
  const even=(m,flat)=>{const out=[];for(const [k,v] of m){if(v.length<12)continue;v.sort((x,y)=>x-y);const d=v.slice(1).map((x,i)=>x-v[i]).sort((x,y)=>x-y),s0=d[Math.floor(d.length*.3)];if(s0<3||s0>16)continue;
      // the best run: numbered by the step, fitted to a line
      let q=[[0,v[0]]],s=s0;for(let i=1;i<v.length;i++){const n=Math.round((v[i]-q[q.length-1][1])/s);if(n&&Math.abs(v[i]-q[q.length-1][1]-n*s)<=1+.08*n)q.push([q[q.length-1][0]+n,v[i]]);if(q.length>5)s=(q[q.length-1][1]-q[0][1])/(q[q.length-1][0]-q[0][0])}
      if(q.length<12||q.length<.7*v.length)continue;const N=q.length,mx=q.reduce((t,[i])=>t+i,0)/N,my=q.reduce((t,[,y])=>t+y,0)/N,b=q.reduce((t,[i,y])=>t+(i-mx)*(y-my),0)/q.reduce((t,[i])=>t+(i-mx)**2,0);
      if(q.filter(([i,y])=>Math.abs(my+b*(i-mx)-y)<1).length<.95*N)continue;out.push([k,my-b*mx,b,flat])}return out};
  const lines=[...even(rows,true),...even(cols,false)];if(lines.length<3)return false;
  // (their dots on the very edge of the picture)
  for(const [k,p,b,flat] of lines)for(const e of flat?[0,W-1]:[0,H-1]){const [x,y]=flat?[e,k]:[k,e],n=(e-p)/b;if(Math.abs(n-Math.round(n))*b<=1&&lum(x,y)<130){const i=(y*W+x)*4,o=flat?i+(e?-4:4):i+(e?-4:4)*W;for(let q=0;q<3;q++)a[i+q]=a[o+q]}}
  const dots=new Set();
  for(const [k,p,b,flat] of lines){const end=flat?W:H;for(let n=Math.ceil(-p/b);p+n*b<end;n++){const c=Math.round(p+n*b);let best=null;
      for(const e of [0,-1,1]){const x=flat?c+e:k,y=flat?k:c+e;if(x<1||y<1||x>=W-1||y>=H-1)continue;const v=lum(x,y);if(v<130&&(!best||v<best[2]-12))best=[x,y,v]}
      if(best)dots.add(best[1]*W+best[0])}}
  const next=[];
  for(const i of dots){const x=i%W,y=(i-x)/W,v=around.map(([u,w])=>lum(x+u,y+w)),on=v.map(q=>q<150);
    if([0,1,2,3].some(k=>(on[k]||on[(k+7)%8]&&on[(k+1)%8])&&(on[k+4]||on[(k+3)%8]&&on[(k+5)%8]))&&on.filter(Boolean).length>1)continue;
    const o=around.map(([u,w])=>((y+w)*W+x+u)*4).sort((p,q)=>a[p]+a[p+1]+a[p+2]-a[q]-a[q+1]-a[q+2])[5];next.push([i*4,a[o],a[o+1],a[o+2]])}
  for(const [i,...c] of next)for(let k=0;k<3;k++)a[i+k]=c[k];
  return true}
// Curved arrows in a colour of their own drawn over the structure (HMBC and NOE correlations). One colour is turned white when every
// stroke of it is such an arrow: long, of one width, and with a short head that narrows to a point at one end or both. A coloured
// part of the structure has strokes without a head, letters, or wedges that widen over the whole of a bond.
function dropArrows(a,W,H){
  // (a small picture is looked at three times as large)
  if(Math.max(W,H)<260){const c=document.createElement('canvas'),e=document.createElement('canvas');c.width=W;c.height=H;e.width=3*W;e.height=3*H;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a),W,H),0,0);
    const x=e.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(c,0,0,3*W,3*H);const b=x.getImageData(0,0,3*W,3*H).data,o=b.slice(),n=dropArrows(b,3*W,3*H);if(!n)return 0;
    for(let i=0;i<W*H;i++){const X=i%W,Y=(i-X)/W;let q=0;for(let v=0;v<3;v++)for(let u=0;u<3;u++){const j=4*((3*Y+v)*3*W+3*X+u);if(b[j]!==o[j]||b[j+1]!==o[j+1]||b[j+2]!==o[j+2])q++}if(q>=5)a[i*4]=a[i*4+1]=a[i*4+2]=255}return n}
  const hue=i=>{const r=a[i*4],g=a[i*4+1],b=a[i*4+2],hi=Math.max(r,g,b),c=hi-Math.min(r,g,b);if(c<=40)return -1;return ((hi===r?(g-b)/c+6:hi===g?(b-r)/c+2:(r-g)/c+4)*60)%360},of=new Int16Array(W*H),bins=new Array(24).fill(0),big=Math.max(W,H);
  for(let i=0;i<W*H;i++){of[i]=hue(i);if(of[i]>=0)bins[Math.floor(of[i]/15)%24]++}
  const done=new Set();let hits=0;
  for(;;){let k=-1;for(let j=0;j<24;j++)if(!done.has(j)&&bins[j]>=2*big/5&&(k<0||bins[j]>bins[k]))k=j;if(k<0)break;
    for(const o of [-2,-1,0,1,2])done.add((k+o+24)%24);const mine=i=>of[i]>=0&&Math.abs((of[i]-k*15-7.5+540)%360-180)<=30,m=new Uint8Array(W*H);let all=0;
    for(let i=0;i<W*H;i++)if(mine(i)){m[i]=1;all++}
    // distance to the paper
    const dt=new Float32Array(W*H);for(let i=0;i<W*H;i++)dt[i]=m[i]?1e6:0;
    const at=(x,y)=>x<0||y<0||x>=W||y>=H?0:dt[y*W+x];
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(m[i])dt[i]=Math.min(dt[i],at(x-1,y)+1,at(x,y-1)+1,at(x-1,y-1)+1.41,at(x+1,y-1)+1.41)}
    for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){const i=y*W+x;if(m[i])dt[i]=Math.min(dt[i],at(x+1,y)+1,at(x,y+1)+1,at(x+1,y+1)+1.41,at(x-1,y+1)+1.41)}
    // the strokes, joined where a black line cuts them
    const r=Math.max(2,Math.round(big/170)),lab=new Int32Array(W*H),parts=[];
    for(let s=0;s<W*H;s++){if(!m[s]||lab[s])continue;const st=[s],px=[];lab[s]=parts.length+1;
      while(st.length){const i=st.pop();px.push(i);const x=i%W,y=(i-x)/W;for(let v=-r;v<=r;v++)for(let u=-r;u<=r;u++){const X=x+u,Y=y+v;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(m[j]&&!lab[j]){lab[j]=parts.length+1;st.push(j)}}}
      parts.push(px)}
    // the width of the strokes, along their middles
    const mid=[];for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(m[i]&&dt[i]>=dt[i-1]&&dt[i]>=dt[i+1]&&dt[i]>=dt[i-W]&&dt[i]>=dt[i+W])mid.push(dt[i])}
    mid.sort((p,q)=>p-q);const th=mid[Math.floor(mid.length*.7)]||0;if(!th||th>.012*big+1)continue;let ok=true,heads=0,other=false;const found=[];
    // (each stroke by itself: bonds and letters in the colour of the arrows stay, beside them only a bent stroke with a head is an arrow)
    for(const px of parts){ok=true;const stay=()=>{for(const i of px)m[i]=0};if(px.length<.02*all+6){stay();continue}
      // (no single letter)
      {let x0=W,x1=0,y0=H,y1=0;for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}if(Math.max(x1-x0,y1-y0)<.08*big){stay();other=true;continue}}let own=0,wide=0;const left=new Set(px.filter(i=>dt[i]>1.35*th+.5));wide=left.size;
      while(left.size){let top=-1;for(const i of left)if(top<0||dt[i]>dt[top])top=i;const X=top%W,Y=(top-X)/W,R=4.5*dt[top]+2;if(dt[top]<1.75*th||dt[top]<2.2)break;
        const st=[top];left.delete(top);let n=0,far=0;while(st.length){const i=st.pop(),x=i%W,y=(i-x)/W;n++;far=Math.max(far,Math.hypot(x-X,y-Y));for(const j of [i-1,i+1,i-W,i+W,i-W-1,i-W+1,i+W-1,i+W+1])if(left.delete(j))st.push(j)}
        if(far>R||dt[top]>7*th){ok=false;break}own++;}
      if(!ok||!own||wide>.4*px.length||px.length<20*th*th*own||px.length>1.2*th*big*own){stay();other=true;continue}heads+=own;found.push([px,own])}
    if(other)for(const [px,own] of found){let A=px[0],B=A;const gap=(i,j)=>Math.hypot(i%W-j%W,(i-i%W-j+j%W)/W);for(let k=0;k<3;k++){[A,B]=[B,px.reduce((q,i)=>gap(i,B)>gap(q,B)?i:q,B)]}
      const l=gap(A,B)||1,ux=(B%W-A%W)/l,uy=((B-B%W-A+A%W)/W)/l;let lo=0,hi=0;for(const i of px){const d=(i%W-A%W)*uy-((i-i%W-A+A%W)/W)*ux;lo=Math.min(lo,d);hi=Math.max(hi,d)}
      if(Math.max(-lo,hi)<.14*l||Math.min(-lo,hi)>.6*Math.max(-lo,hi)||own>2){for(const i of px)m[i]=0;heads-=own}}
    if(!heads)continue;if(other)all=m.reduce((n,v)=>n+v,0);
    // (drawn over black lines, which are most of the picture)
    let black=0;for(let i=0;i<W*H;i++)if(of[i]<0&&Math.max(a[i*4],a[i*4+1],a[i*4+2])<120)black++;if(heads<2&&black<4*all)continue;
    // (the drawing stays in as many pieces without them: a part of the structure would leave its neighbours apart)
    {const q=Math.max(2,Math.round(.014*big)),pieces=without=>{const seen=new Uint8Array(W*H);let n=0;const ink=j=>!seen[j]&&!(without&&m[j])&&Math.min(a[j*4],a[j*4+1],a[j*4+2])<140;
        for(let s=0;s<W*H;s++){if(!ink(s))continue;const st=[s];seen[s]=1;let x0=W,x1=0,y0=H,y1=0;while(st.length){const i=st.pop(),x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
            for(let v=-q;v<=q;v++)for(let u=-q;u<=q;u++){const X=x+u,Y=y+v;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(ink(j)){seen[j]=1;st.push(j)}}}
          if(Math.max(x1-x0,y1-y0)>.12*big)n++}return n};
      if(pieces(true)>pieces(false))continue}
    hits+=heads;const R=2;for(let i=0;i<W*H;i++){if(!m[i])continue;const x=i%W,y=(i-x)/W;for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++){const X=x+u,Y=y+v;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X,c=Math.max(a[j*4],a[j*4+1],a[j*4+2])-Math.min(a[j*4],a[j*4+1],a[j*4+2]);
      if(m[j]||c>12&&Math.min(a[j*4],a[j*4+1],a[j*4+2])>100&&(of[j]<0||mine(j)))a[j*4]=a[j*4+1]=a[j*4+2]=255}}
    // (the black line under it is closed again)
    const dark=new Uint8Array(W*H),own=[];for(let i=0;i<W*H;i++){dark[i]=255-Math.max(a[i*4],a[i*4+1],a[i*4+2]);if(m[i])own.push(i)}
    for(const i of closeUnder(own,dark,W,H,Math.ceil(3*th+4)))a[i*4]=a[i*4+1]=a[i*4+2]=35}
  return hits}
// The picture without such arrows, or null when it has none
async function withoutArrows(img){
  const W=img.naturalWidth,H=img.naturalHeight;if(!W||!H||W*H>4e6)return null;const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(img,0,0);
  const d=x.getImageData(0,0,W,H);if(!dropArrows(d.data,W,H))return null;x.putImageData(d,0,0);const out=new Image();out.src=c.toDataURL('image/png');await out.decode();return out}
// A picture that lies on its side (a page printed across), turned upright, or null. Told by its letters: N, H, C and their like are read in the
// turned picture and hardly in the picture as it is; O says nothing, and I and Z may be H and N lying down; NH and OH stand on
// their heads as well as upright, so a C or a small number counts double for the way to turn it; where an H that looks
// alike both ways is read already, four more are asked for
async function upright(img,t){
  const read=q=>(q?.labels||[]).filter(l=>/[NHCFPBRM]/.test(l.text||'')&&(labelFormula(l.text)||genericLabel(l.text))),sound=q=>read(q).length,all=(t?.labels||[]).length,n=sound(t);
  const W=img.naturalWidth,H=img.naturalHeight;if(!W||!H||W*H>4e6||n>.6*all)return null;let best=null;const least=n>.4*all?n+4:0;
  for(const way of [1,-1]){const c=document.createElement('canvas');c.width=H;c.height=W;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,H,W);x.translate(H/2,W/2);x.rotate(way*Math.PI/2);x.drawImage(img,-W/2,-H/2);
    let k=0,sure=0;try{const q=read(lettersTraced(c,1));k=q.length;sure=k+q.filter(l=>/[^NHOISXZ]/.test(l.text)).length}catch{}if(k>2*n&&k>least&&sure>(best?.sure||0))best={sure,c,way}}
  if(!best)return null;const out=new Image();out.src=best.c.toDataURL('image/png');await out.decode();out.way=best.way;return out}
// A coloured outline drawn around part of a structure (an ellipse or a box marking a group) is no part of it: such a
// stroke, large, thin and running along an ellipse or a rectangle, is removed before reading; coloured atoms, bonds and
// arrows stay (they are looked at when nothing fits the reading)
async function dropOutlines(img){
  const W=img.naturalWidth,H=img.naturalHeight;if(!W||!H||W*H>4e6)return img;
  const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.drawImage(img,0,0);
  const d=ctx.getImageData(0,0,W,H),a=d.data,sat=i=>Math.max(a[i*4],a[i*4+1],a[i*4+2])-Math.min(a[i*4],a[i*4+1],a[i*4+2]);
  // the edge of a window or table cell left along a side of the picture: up to a few rows or columns of one dark tone from end to
  // end. They are turned white first, so that a letter touching them stays whole
  let edged=false;for(const up of [true,false]){const n=up?W:H,len=up?H:W,q=Math.max(2,Math.min(8,Math.round(.02*n))),dark=k=>{let lo=255,hi=0,m=0;for(let j=0;j<len;j++){const i=4*(up?j*W+k:k*W+j),v=(a[i]+a[i+1]+a[i+2])/3;if(v<lo)lo=v;if(v>hi)hi=v;m+=v}return m/len<120&&hi-lo<70};
    for(const dir of [1,-1]){const at=i=>dir>0?i:n-1-i;let k=0;while(k<=q&&dark(at(k)))k++;if(!k||k>q)continue;edged=true;for(let i=0;i<k;i++)for(let j=0;j<len;j++){const p=4*(up?j*W+at(i):at(i)*W+j);a[p]=a[p+1]=a[p+2]=255}}}
  // a pale filled patch behind the structure (a highlight): pale colour over a large area is turned white; strong colours
  // (atoms, bonds) are not pale
  const lettered=whiteLetters(a,W,H),letters=lettered?a.slice():null;let paleHit=washGrid(a,W,H)||lettered?[]:null;const wash=[];let washed=null;{const pale=i=>sat(i)>30&&Math.min(a[i*4],a[i*4+1],a[i*4+2])>110,lab=new Int32Array(W*H);let n=0;
    for(let s=0;s<W*H;s++){if(lab[s]||!pale(s))continue;n++;const st=[s],px=[];lab[s]=n;
      while(st.length){const i=st.pop();px.push(i);const x=i%W,y=(i-x)/W;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(!lab[j]&&pale(j)){lab[j]=n;st.push(j)}}}
      if(px.length>.05*W*H){let r=0,g=0,b=0;for(const i of px){r+=a[i*4];g+=a[i*4+1];b+=a[i*4+2]}paleHit=paleHit||[];paleHit.push([r/px.length,g/px.length,b/px.length]);for(const i of px)a[i*4]=a[i*4+1]=a[i*4+2]=255}else if(px.length>=(Math.max(W,H)<250?12:36))wash.push(px)}
    // the same pale colour cut apart by the bonds (inside the rings)
    if(paleHit?.length)for(let i=0;i<W*H;i++)if(pale(i)&&paleHit.some(([r,g,b])=>Math.abs(a[i*4]-r)+Math.abs(a[i*4+1]-g)+Math.abs(a[i*4+2]-b)<60))a[i*4]=a[i*4+1]=a[i*4+2]=255;
    washed=washPale(a,W,H,wash);if(washed)paleHit=paleHit||[]}
  const col=new Uint8Array(W*H);let any=0;for(let i=0;i<W*H;i++)if(sat(i)>50){col[i]=1;any=1}
  if(edged)paleHit=paleHit||[];if(!any&&!paleHit)return img;
  // pieces cut apart where black bonds cross the outline are joined (a few pixels)
  const r=Math.max(2,Math.round(Math.max(W,H)/150)),lab=new Int32Array(W*H),big=Math.max(W,H);let n=0,hit=0;
  for(let s=0;s<W*H;s++){if(!col[s]||lab[s])continue;n++;const st=[s],px=[];lab[s]=n;
    while(st.length){const i=st.pop();px.push(i);const x=i%W,y=(i-x)/W;
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(col[j]&&!lab[j]){lab[j]=n;st.push(j)}}}
    let x0=W,y0=H,x1=0,y1=0;for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
    // (small: a mark around one atom or group; only a long ellipse, a round one may be an O or the ring of a charge)
    const w=x1-x0+1,h=y1-y0+1,small=Math.max(w,h)<.2*big||Math.min(w,h)<.08*big;if(small&&(Math.max(w,h)<.05*big||Math.min(w,h)<Math.max(8,.025*big)))continue;if(px.length>(small?.3:.15)*w*h)continue;
    // an ellipse at any tilt: its axes from the spread of the stroke (a point on an ellipse of semi-axis a spreads a²/2)
    let mx=0,my=0;for(const i of px){mx+=i%W;my+=(i-i%W)/W}mx/=px.length;my/=px.length;
    let sxx=0,syy=0,sxy=0;for(const i of px){const x=i%W-mx,y=(i-i%W)/W-my;sxx+=x*x;syy+=y*y;sxy+=x*y}sxx/=px.length;syy/=px.length;sxy/=px.length;
    const th=.5*Math.atan2(2*sxy,sxx-syy),tr=(sxx+syy)/2,df=Math.sqrt(((sxx-syy)/2)**2+sxy*sxy),A=Math.sqrt(2*(tr+df)),B=Math.sqrt(2*Math.max(tr-df,1e-6));
    const ct=Math.cos(th),sn=Math.sin(th),band=Math.max(.08,2*r/Math.min(A,B));let ell=0;const arc=new Uint8Array(36),far=new Float64Array(36),many=new Uint32Array(36);
    for(const i of px){const x=i%W,y=(i-x)/W,u=(x-mx)*ct+(y-my)*sn,v=-(x-mx)*sn+(y-my)*ct,e=Math.hypot(u/A,v/B);if(Math.abs(e-1)<band){const k=Math.min(35,Math.floor((Math.atan2(v/B,u/A)+Math.PI)/(2*Math.PI)*36));ell++;arc[k]=1;far[k]+=e;many[k]++}}
    if(small&&A<1.25*B)continue;
    // (a small one is closed by itself: a letter and the dashes beside it leave a way out from its middle)
    if(small){const own=new Set(px),st=[Math.round(my)*W+Math.round(mx)],seen=new Set(st);let open=false;while(st.length&&!open){const i=st.pop(),x=i%W,y=(i-x)/W;if(x<=x0||x>=x1||y<=y0||y>=y1){open=true;break}for(const j of [i-1,i+1,i-W,i+W])if(!own.has(j)&&!seen.has(j)){seen.add(j);st.push(j)}}if(open)continue}
    // closed (or nearly: 300 degrees), and drawn around black ink: a coloured ring of the structure holds nothing, or has sides
    if(ell<.8*px.length||arc.reduce((p,q)=>p+q,0)<26||sided(Array.from(far,(q,k)=>many[k]?q/many[k]:0)))continue;
    let inside=0;for(let y=Math.max(0,Math.floor(my-A));y<=Math.min(H-1,my+A);y++)for(let x=Math.max(0,Math.floor(mx-A));x<=Math.min(W-1,mx+A);x++){
      const u=(x-mx)*ct+(y-my)*sn,v=-(x-mx)*sn+(y-my)*ct;if(Math.hypot(u/A,v/B)>.85)continue;const j=y*W+x;if(sat(j)<40&&Math.min(a[j*4],a[j*4+1],a[j*4+2])<110)inside++}
    if(inside<.01*Math.PI*A*B)continue;
    // the outline and its pale coloured edge
    hit++;for(const i of px){const x=i%W,y=(i-x)/W;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;
      if(sat(j)>15&&(col[j]||Math.hypot(dx,dy)<=r))a[j*4]=a[j*4+1]=a[j*4+2]=255}}}
  // a thin ellipse of another colour than the coloured structure it runs across, or one cut off by the edge of the picture:
  // looked for in each colour alone, as the ellipse through four of its points that most of the others lie on
  if(any){const hue=i=>{const [r,g,b]=[a[i*4],a[i*4+1],a[i*4+2]],hi=Math.max(r,g,b),c=hi-Math.min(r,g,b);if(c<=50)return -1;return ((hi===r?(g-b)/c+6:hi===g?(b-r)/c+2:(r-g)/c+4)*60)%360},bins=new Array(24).fill(0),of=new Int16Array(W*H);
    for(let i=0;i<W*H;i++){of[i]=hue(i);if(of[i]>=0)bins[Math.floor(of[i]/15)]++}
    // x²+p·y²+q·x+r·y+s=0 through the points (least squares), in units of the picture
    const fit=A=>{const M=Array.from({length:4},()=>new Array(5).fill(0));for(const i of A){const x=(i%W)/big,y=((i-i%W)/W)/big,v=[y*y,x,y,1,-x*x];for(let j=0;j<4;j++)for(let k=0;k<5;k++)M[j][k]+=v[j]*v[k]}
      for(let j=0;j<4;j++){let m=j;for(let k=j+1;k<4;k++)if(Math.abs(M[k][j])>Math.abs(M[m][j]))m=k;if(Math.abs(M[m][j])<1e-12)return null;[M[j],M[m]]=[M[m],M[j]];for(let k=0;k<4;k++)if(k!==j){const f=M[k][j]/M[j][j];for(let l=j;l<5;l++)M[k][l]-=f*M[j][l]}}
      const [p,q,r,z]=M.map((v,j)=>v[4]/v[j]);if(!(p>.2&&p<5))return null;const cx=-q/2,cy=-r/(2*p),k=cx*cx+p*cy*cy-z;if(!(k>0))return null;const e={cx:cx*big,cy:cy*big,A:Math.sqrt(k)*big,B:Math.sqrt(k/p)*big};return Math.min(e.A,e.B)>.12*big&&Math.max(e.A,e.B)<big?e:null};
    const off=(e,x,y)=>{const u=(x-e.cx)/e.A,v=(y-e.cy)/e.B,h=Math.hypot(u,v);return Math.abs(h-1)*h/Math.max(1e-6,Math.hypot(u/e.A,v/e.B))},on=(e,A,tol)=>A.filter(i=>off(e,i%W,(i-i%W)/W)<tol);
    for(let k=0;k<24;k++){if(bins[k]<big||bins[k]<bins[(k+1)%24]||bins[k]<bins[(k+23)%24])continue;const at=k*15+7.5,near=i=>of[i]>=0&&Math.abs((of[i]-at+540)%360-180)<=15,P=[];for(let i=0;i<W*H;i++)if(near(i))P.push(i);
      const step=Math.max(1,Math.floor(P.length/400)),some=P.filter((_,q)=>q%step===0),n=P.length;let best=null,seed=1;const next=()=>(seed=seed*48271%2147483647)%n;
      for(let q=0;q<400;q++){const e=fit([next(),next(),next(),next()].map(v=>P[v]));if(!e)continue;const m=on(e,some,1.5).length;if(!best||m>best[1])best=[e,m]}
      if(!best||best[1]<.5*some.length)continue;let e=best[0];for(let q=0;q<2&&e;q++)e=fit(on(e,P,2));if(!e)continue;
      // (nearly all of this colour, all the way round as far as the picture goes, and thin)
      const own=on(e,P,2.5);if(own.length<.75*n||own.length>5*Math.PI*(e.A+e.B))continue;
      const arc=new Set(own.map(i=>Math.floor((Math.atan2(((i-i%W)/W-e.cy)/e.B,(i%W-e.cx)/e.A)+Math.PI)/(2*Math.PI)*72)%72));let seen=0,all=0;
      for(let j=0;j<72;j++){const t=(j+.5)/72*2*Math.PI-Math.PI,x=e.cx+e.A*Math.cos(t),y=e.cy+e.B*Math.sin(t);if(x<1||y<1||x>=W-1||y>=H-1)continue;all++;if(arc.has(j))seen++}
      if(all<40||seen<.85*all)continue;
      // (drawn around something: a ring in a colour of its own holds nothing)
      {let c=0;for(let y=Math.max(0,Math.floor(e.cy-e.B));y<=Math.min(H-1,e.cy+e.B);y++)for(let x=Math.max(0,Math.floor(e.cx-e.A));x<=Math.min(W-1,e.cx+e.A);x++){if(Math.hypot((x-e.cx)/e.A,(y-e.cy)/e.B)>.85)continue;const j=y*W+x;if(!near(j)&&Math.min(a[j*4],a[j*4+1],a[j*4+2])<110)c++}if(c<.01*Math.PI*e.A*e.B)continue}
      hit++;
      for(let y=Math.max(0,Math.floor(e.cy-e.B-4));y<=Math.min(H-1,e.cy+e.B+4);y++)for(let x=Math.max(0,Math.floor(e.cx-e.A-4));x<=Math.min(W-1,e.cx+e.A+4);x++){if(off(e,x,y)>3.5)continue;const j=y*W+x,c=sat(j);
        // (its own colour and its pale edge; the lines it crosses keep theirs)
        if(near(j)||c>8&&c<=50&&Math.min(a[j*4],a[j*4+1],a[j*4+2])>120)a[j*4]=a[j*4+1]=a[j*4+2]=255}}}
  if(!hit&&!paleHit)return img;
  // (a black line under what was taken out is closed again; the patch around white letters lay under no line, and a pale patch hid none)
  {const dark=new Uint8Array(W*H),own=[],was=letters||ctx.getImageData(0,0,W,H).data;for(let i=0;i<W*H;i++){dark[i]=255-Math.max(a[i*4],a[i*4+1],a[i*4+2]);const hi=Math.max(was[i*4],was[i*4+1],was[i*4+2]),lo=Math.min(was[i*4],was[i*4+1],was[i*4+2]);if(a[i*4+1]>250&&hi-lo>80&&lo<130&&!washed?.[i])own.push(i)}
    for(const i of closeUnder(own,dark,W,H,Math.ceil(2.5*r)+1))a[i*4]=a[i*4+1]=a[i*4+2]=35}
  // (a ball with a name in it, at the end of a bond, is part of the structure: put back as it was)
  if(any||paleHit){const own=ctx.getImageData(0,0,W,H).data;for(const [cx,cy,r] of nameBalls(own.slice(),W,H,99).flatMap(b=>b.next?[b.ball,b.next]:[b.ball]))
    for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(H-1,cy+r);y++)for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(W-1,cx+r);x++)if(Math.hypot(x-cx,y-cy)<=r){const i=4*(y*W+x);a[i]=own[i];a[i+1]=own[i+1];a[i+2]=own[i+2]}}
  ctx.putImageData(d,0,0);const out=new Image();out.src=c.toDataURL('image/png');await out.decode();return out;
}
// The lines and letters of a picture at one zoom (readLabels of traceImage), kept while that picture is being read: the same
// picture is looked at again at the same zoom for a second opinion and for its separate molecules. Each asker gets a copy with
// letters of its own (the building writes notes on them); a kept reading that is no longer as it was made is made afresh.
const traceMemo=new Map();
function lettersTraced(pic,zoom){
  let m=traceMemo.get(pic);if(!m)traceMemo.set(pic,m=new Map());
  let e=m.get(zoom);if(e&&e.t&&traceMark(e.t)!==e.mark)e=null;
  if(!e){const t=readLabels(traceImage(pic,zoom));if(t&&!Array.isArray(t.labels))return t;m.set(zoom,e={t,mark:t?traceMark(t):0})}
  const t=e.t;return t&&{...t,labels:t.labels.map(l=>({...l}))}}
// A number that changes when anything in a traced picture changes: its numbers, texts, lists and pixels, all the way down
function traceMark(o){
  let h=-2128831035;const seen=new Set(),num=v=>{h=Math.imul(h^v,16777619)},str=s=>{for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)};
  const go=v=>{if(v===null||v===undefined)return num(1);const t=typeof v;
    if(t==='number'){if(Number.isInteger(v)&&Math.abs(v)<2**31){num(3);num(v)}else str('n'+v);return}
    if(t==='string'){num(4);return str(v)}if(t==='boolean')return num(v?5:6);if(t!=='object')return num(7);
    if(seen.has(v))return num(8);seen.add(v);
    if(ArrayBuffer.isView(v)){num(9);num(v.length);const q=v.byteOffset%4===0&&v.byteLength%4===0?new Uint32Array(v.buffer,v.byteOffset,v.byteLength>>2):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);h=pixelMark(q,h);return}
    if(Array.isArray(v)){num(10);num(v.length);for(const x of v)go(x);return}
    if(v instanceof Set){num(11);num(v.size);for(const x of v)go(x);return}
    if(v instanceof Map){num(12);num(v.size);for(const [k,x] of v){go(k);go(x)}return}
    if(Object.getPrototypeOf(v)!==Object.prototype)return num(13);
    num(14);for(const k of Object.keys(v)){str(k);go(v[k])}};
  go(o);return h}
function pixelMark(q,h){for(let i=0;i<q.length;i++)h=Math.imul(h^q[i],16777619);return h}
// Whether a line as long as `least`, in black or in a colour, is in none of the pieces of the picture that were read (used) but runs right up to
// one of them: a bond that the reading of the lines has left out (an arrow, with its head, is none); or a letter right before the open end of a bond
function lineLeft(a,used,W,H,L,ends){
  const ink=i=>!used[i]&&Math.min(a[i*4],a[i*4+1],a[i*4+2])<150,seen=new Uint8Array(W*H),R=2;
  for(let s=0;s<W*H;s++){if(seen[s]||!ink(s))continue;const st=[s],px=[];seen[s]=1;let x0=W,x1=0,y0=H,y1=0,by=0;
    while(st.length){const i=st.pop(),x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);px.push(i);
      for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++){const X=x+u,Y=y+v;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(used[j]&&Math.min(a[j*4],a[j*4+1],a[j*4+2])<150)by++;else if(!seen[j]&&ink(j)){seen[j]=1;st.push(j)}}}
    const l=Math.hypot(x1-x0,y1-y0);
    if(!by&&y1-y0>.25*L&&l<.9*L&&ends.some(e=>px.some(i=>{const X=i%W-e.x,Y=(i-i%W)/W-e.y,d=Math.hypot(X,Y);return d<.45*L&&X*e.ux+Y*e.uy>.8*d})))return true;
    if(!by||l<.8*L)continue;
    const q=Math.ceil(1.5*px.length/l)+1;if(px.some(i=>{const X=i%W,Y=(i-X)/W;if(X+q>W||Y+q>H)return false;for(let v=0;v<q;v++)for(let u=0;u<q;u++)if(Math.min(a[4*(i+v*W+u)],a[4*(i+v*W+u)+1],a[4*(i+v*W+u)+2])>=150)return false;return true}))continue;
    return true}
  return false}
// A ring in a colour of its own around a chain in another one (a rotaxane): the picture as two, the ink of that colour by itself and the rest. The
// pale lines at the back are made as dark as those in front, and a line that the other one crosses goes on under it. Null where no colour stands out
function colourLayers(a,W,H){
  const sat=new Uint8Array(W*H),hue=new Int16Array(W*H).fill(-1),count=new Array(36).fill(0);let ink=0;
  for(let i=0;i<W*H;i++){const r=a[i*4],g=a[i*4+1],b=a[i*4+2],mx=Math.max(r,g,b),d=mx-Math.min(r,g,b);if(mx-d<200)ink++;sat[i]=d;if(d<14)continue;const h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4;hue[i]=Math.round(h*60)%360;if(d>90)count[Math.floor(hue[i]/10)]++}
  const near=(h,c)=>Math.abs((h-c+540)%360-180)<35,share=k=>count[k]+count[(k+1)%36]+count[(k+35)%36],k=count.map((_,k)=>k).sort((p,q)=>share(q)-share(p))[0];if(share(k)<.12*ink||share(k)>.8*ink)return null;
  const mid=k*10+5,own=i=>hue[i]>=0&&near(hue[i],mid),cell=4,cw=Math.ceil(W/cell),ch=Math.ceil(H/cell),top=new Uint8Array(cw*ch);
  for(let i=0;i<W*H;i++)if(own(i)){const c=Math.floor(Math.floor(i/W)/cell)*cw+Math.floor(i%W/cell);top[c]=Math.max(top[c],sat[i])}
  const one=new Uint8ClampedArray(W*H*4).fill(255),rest=new Uint8ClampedArray(a);
  for(let i=0;i<W*H;i++){if(!own(i))continue;const x=Math.floor(i%W/cell),y=Math.floor(Math.floor(i/W)/cell);let m=32;for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++)if(x+u>=0&&x+u<cw&&y+v>=0&&y+v<ch)m=Math.max(m,top[(y+v)*cw+x+u]);
    const v=255*(1-Math.min(1,1.15*sat[i]/m));for(let e=0;e<3;e++){one[i*4+e]=v;rest[i*4+e]=255}}
  const dark=q=>{const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)m[i]=Math.min(q[i*4],q[i*4+1],q[i*4+2])<190?1:0;return m},A=dark(one),B=dark(rest);
  // (a band of colour along the lines of the other ink, which sets a part of the molecule off, is no ring around it)
  {let all=0,beside=0;const r=Math.max(2,Math.round(.012*Math.max(W,H)));for(let y=r;y<H-r;y++)for(let x=r;x<W-r;x++){if(!A[y*W+x])continue;all++;let on=false;for(let v=-r;v<=r&&!on;v++)for(let u=-r;u<=r&&!on;u++)on=!!B[(y+v)*W+x+u];if(on)beside++}if(beside>.5*all)return null}
  for(const [q,m,o] of [[one,A,B],[rest,B,A]])closeRound(q,m,o,W,H);
  const ring=ringLines(one,W,H);return goesThrough(ring,B,W,H)?[{q:ring,z:3,ink:one},{q:rest,z:1,under:{m:A,W,H}}]:null}
// The lines of the ring (q, three times as large) close around a place, and ink of the other colour (m) crosses them at two places or more: it goes in
// there and comes out again (what is bound to a corner of the ring stays on one side)
function goesThrough(q,m,W,H){
  const wall=new Uint8Array(W*H),R=3,w=3*W;for(let i=0;i<w*3*H;i++)if(q[i*4]<128){const x=Math.floor(i%w/3),y=Math.floor(Math.floor(i/w)/3);if(wall[y*W+x]===2)continue;wall[y*W+x]=2;for(let v=-R;v<=R;v++)for(let u=-R;u<=R;u++)if(x+u>=0&&y+v>=0&&x+u<W&&y+v<H)wall[(y+v)*W+x+u]||=1}
  const out=new Uint8Array(W*H),st=[];for(let x=0;x<W;x++)st.push(x,(H-1)*W+x);for(let y=0;y<H;y++)st.push(y*W,y*W+W-1);
  while(st.length){const i=st.pop();if(out[i]||wall[i])continue;out[i]=1;const x=i%W;if(x)st.push(i-1);if(x<W-1)st.push(i+1);if(i>=W)st.push(i-W);if(i<W*(H-1))st.push(i+W)}
  const by=(i,z,r)=>{const x=i%W,y=(i-x)/W;for(let v=-r;v<=r;v++)for(let u=-r;u<=r;u++)if(x+u>=0&&y+v>=0&&x+u<W&&y+v<H&&z((y+v)*W+x+u))return true;return false},at=[];
  for(let i=0;i<W*H;i++)if(m[i]&&!wall[i]&&!out[i]&&by(i,j=>wall[j],1)&&by(i,j=>m[j]&&out[j]&&!wall[j],2*R+4)){const x=i%W,y=(i-x)/W;if(!at.some(([u,v])=>Math.hypot(u-x,v-y)<4*R))at.push([x,y])}
  return at.length>1}
// The ring drawn anew three times as large, its front lines and those at the back in one width: letters that are round, and lines, whose open ends
// go on to the next open end or to the letter that lies right behind them (in a ring none is left open). The letters come out a little smaller, so that enough shows of the short bonds beside them
function ringLines(q,W,H){
  const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').putImageData(new ImageData(q,W,H),0,0);const big=document.createElement('canvas'),w=big.width=3*W,h=big.height=3*H,x=big.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(c,0,0,w,h);
  const a=x.getImageData(0,0,w,h).data,m=new Uint8Array(w*h);for(let i=0;i<w*h;i++)m[i]=a[i*4]<150?1:0;const thin=thinImage(m,w,h),C=components(m,w,h),sizes=C.stats.map((s,k)=>k&&Math.max(s.w,s.h)<1.4*Math.min(s.w,s.h)&&s.h>20?s.h:0);
  const round=k=>{const s=C.stats[k];if(!sizes[k]||C.lab[(s.y+(s.h>>1))*w+s.x+(s.w>>1)])return false;let on=0;for(let d=0;d<24;d++)for(let z=.72;z<1.04;z+=.04)if(C.lab[Math.round(s.y+s.h/2+Math.sin(d*Math.PI/12)*z*s.h/2)*w+Math.round(s.x+s.w/2+Math.cos(d*Math.PI/12)*z*s.w/2)]===k){on++;break}return on>20},letters=C.stats.map((_,k)=>k).filter(k=>k&&round(k)),cap=letters.length?letters.map(k=>C.stats[k].h).sort((p,q)=>p-q)[letters.length>>1]:0;
  x.fillStyle='#fff';x.fillRect(0,0,w,h);x.strokeStyle=x.fillStyle='#000';x.lineCap='round';x.lineWidth=Math.max(4,.09*cap);const ends=[],line=(p,q)=>{x.beginPath();x.moveTo(p.x,p.y);x.lineTo(q.x,q.y);x.stroke()};
  for(let i=0;i<w*h;i++){if(!thin[i]||letters.includes(C.lab[i]))continue;const X=i%w,Y=(i-X)/w,by=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]].filter(([u,v])=>thin[i+v*w+u]);for(const [u,v] of by)line({x:X,y:Y},{x:X+u,y:Y+v});if(by.length<2&&C.stats[C.lab[i]]?.area>20)ends.push({x:X,y:Y,k:C.lab[i]})}
  for(const k of letters){const s=C.stats[k];x.beginPath();x.ellipse(s.x+s.w/2,s.y+s.h/2,Math.max(1,.4*s.w-x.lineWidth/2),Math.max(1,.4*s.h-x.lineWidth/2),0,0,7);x.stroke()}
  if(cap){const D=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y),done=new Set(),out=e=>letters.map(k=>{const s=C.stats[k],o={x:s.x+s.w/2,y:s.y+s.h/2};return {o,d:D(e,o)-s.h/2,r:s.h/2}}).sort((p,q)=>p.d-q.d)[0];
    const near=[];ends.forEach((a,i)=>ends.slice(0,i).forEach(b=>{if(a.k!==b.k&&D(a,b)<.8*cap&&D(a,b)<Math.max(out(a).d,out(b).d))near.push([D(a,b),a,b])}));
    for(const [,a,b] of near.sort((p,q)=>p[0]-q[0]))if(!done.has(a)&&!done.has(b)){done.add(a);done.add(b);line(a,b)}
    for(const e of ends){if(done.has(e))continue;const n=out(e),gap=.8*n.r+.14*cap,l=D(e,n.o);if(l>gap&&n.d<1.3*cap)line(e,{x:n.o.x+(e.x-n.o.x)*gap/l,y:n.o.y+(e.y-n.o.y)*gap/l})}}
  return x.getImageData(0,0,w,h).data}
// A round letter of one layer of which the ink o of the other one covers a part (an O that looks like a C): the rest of the circle is drawn. How many
function closeRound(q,m,o,W,H){
  const seen=new Uint8Array(W*H);let n=0;
  for(let s=0;s<W*H;s++){if(!m[s]||seen[s])continue;const px=[s];seen[s]=1;let x0=W,x1=0,y0=H,y1=0;for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(let v=-1;v<2;v++)for(let u=-1;u<2;u++){const j=i+v*W+u;if(x+u>=0&&x+u<W&&y+v>=0&&y+v<H&&m[j]&&!seen[j]){seen[j]=1;px.push(j)}}}
    const w=x1-x0+1,h=y1-y0+1;if(Math.max(w,h)<8||Math.max(w,h)>.12*Math.max(W,H)||Math.min(w,h)<.5*Math.max(w,h))continue;
    // (the circle through its middle line, by least squares)
    let a=0,b=0,c=0,d=0,e=0,f=0,g=0,l=0,N=px.length;const X=px.reduce((t,i)=>t+i%W,0)/N,Y=px.reduce((t,i)=>t+Math.floor(i/W),0)/N;
    for(const i of px){const u=i%W-X,v=Math.floor(i/W)-Y,z=u*u+v*v;a+=u*u;b+=u*v;c+=v*v;d+=u*z;e+=v*z;f+=z}const t=2*(a*c-b*b);if(!t)continue;g=(d*c-e*b)/t;l=(e*a-d*b)/t;const R=Math.sqrt(g*g+l*l+f/N),cx=X+g,cy=Y+l,off=Math.sqrt(px.reduce((t,i)=>t+(Math.hypot(i%W-cx,Math.floor(i/W)-cy)-R)**2,0)/N);
    if(R<4||R>.06*Math.max(W,H)||off>.2*R)continue;const has=new Set(px),gap=[];let bad=0;
    for(let k=0;k<48;k++){const u=Math.cos(k*Math.PI/24),v=Math.sin(k*Math.PI/24);let on=false,under=false;for(let z=-.35*R;z<=.35*R;z+=.7){const j=Math.round(cy+v*(R+z))*W+Math.round(cx+u*(R+z));if(has.has(j))on=true;else if(o[j])under=true}if(on)continue;if(under)gap.push([cx+u*R,cy+v*R]);else bad++}
    if(gap.length<4||gap.length>24||bad>3)continue;n++;for(const [u,v] of gap)for(let y=Math.floor(v-1);y<=v+1.5;y++)for(let x=Math.floor(u-1);x<=u+1.5;x++)if(x>=0&&y>=0&&x<W&&y<H&&Math.hypot(x-u,y-v)<1.2)for(let c=0;c<3;c++)q[(y*W+x)*4+c]=0}
  return n}
// A ring in its own colour around a chain (colourLayers): each colour is read by itself, and the two are put together where they stand. Only when
// both lie on their lines, and the ring is one of twelve atoms or more. True when that was done, undefined when the two colours could not be read so,
// false when there is no such ring in the picture
async function ringAndChain(img,file,label){
  const W=img.naturalWidth,H=img.naturalHeight;if(W*H>4e6)return false;const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(img,0,0);
  const layers=colourLayers(x.getImageData(0,0,W,H).data,W,H);if(!layers)return false;const back=keepReading(file),got=[];
  try{
    for(const l of layers){c.width=W*l.z;c.height=H*l.z;x.putImageData(new ImageData(l.q,W*l.z,H*l.z),0,0);const blob=await new Promise(r=>c.toBlob(r,'image/png'));source='';busy=false;UNDER=l.under||null;
      try{await handle(new File([blob],'part.png',{type:'image/png'}),null,null,true)}finally{UNDER=null;busy=true}
      const r=chosen;if(!r||r!==rows[0]||!fits(r)||!r.asBuilt||!['pose','regular'].includes(r.traced)||!r.poses?.[4]?.drawnAt)break;
      if(!got.length){const m=r.rd.get_mol(r.core||r.smiles);try{const q=JSON.parse(m.get_json()).molecules[0].extensions?.find(e=>e.name==='rdkitRepresentation')?.atomRings||[];if(!q.some(q=>q.length>11))break}finally{m.delete()}}
      const p=r.poses[4].drawnAt.filter(Boolean),k=(lastTrace?.W||W*l.z)/W,X=p.map(q=>q[0]/k),Y=p.map(q=>Math.abs(q[1])/k),x0=Math.min(...X),x1=Math.max(...X),y0=Math.min(...Y),y1=Math.max(...Y);got.push({r,at:[(x0+x1)/2,(y0+y1)/2],size:[x1-x0,y1-y0]})}
    const joined=got.length===2&&got[0].size.every((v,i)=>v+got[1].size[i]>2*Math.abs(got[0].at[i]-got[1].at[i]))?joinRows(ringInPlace(got,layers[0].ink,W),1):null;
    if(source.startsWith('blob:'))URL.revokeObjectURL(source);back();lock(true);if(!joined){await img.decode().catch(()=>{});status('構造式を読み取っています。');return}
    rows=[joined];tracedParts=null;show(0);status('色の違う環と鎖が重なる図として、色ごとに読み取って重ねました。元の画像と見比べてください。');return true;
  }catch(e){back();lock(true);await img.decode().catch(()=>{})}}
// The ring of a drawing with a chain through it (got: the ring, the chain): in the size it has beside the chain, and its front lines, thick in the
// picture (ink q, W wide), as bold bonds
function ringInPlace(got,q,W){
  const span=g=>{const d=new DOMParser().parseFromString(g.r.cdxml,'application/xml'),n=[...d.querySelectorAll('page > fragment > n')],P=n.map(e=>e.getAttribute('p').split(' ').map(Number)),X=P.map(p=>p[0]),Y=P.map(p=>p[1]),x0=Math.min(...X),x1=Math.max(...X),y0=Math.min(...Y),y1=Math.max(...Y);return {d,n,P,c:[(x0+x1)/2,(y0+y1)/2],k:Math.hypot(x1-x0,y1-y0)/Math.hypot(...g.size)}};
  const [g]=got,a=span(g),k=Math.max(.5*a.k,Math.min(a.k,span(got[1]).k)),z=k/a.k,by=new Map(a.n.map((e,i)=>[e.getAttribute('id'),a.P[i]])),on=(x,y)=>{const i=(Math.round(y)*W+Math.round(x))*4;return q[i]<150};
  const bonds=[...a.d.querySelectorAll('page > fragment > b')].filter(b=>by.has(b.getAttribute('B'))&&by.has(b.getAttribute('E'))).map(b=>{const [p,o]=['B','E'].map(e=>by.get(b.getAttribute(e)).map((v,i)=>g.at[i]+(v-a.c[i])/a.k)),l=Math.hypot(o[0]-p[0],o[1]-p[1]),u=[(p[1]-o[1])/l,(o[0]-p[0])/l];
    // (across the bond, at some places of it: the widest ink there)
    const wide=[.3,.4,.5,.6,.7].map(t=>{let best=0,run=0;for(let e=-.3*l;e<=.3*l;e+=.25){run=on(p[0]+(o[0]-p[0])*t+u[0]*e,p[1]+(o[1]-p[1])*t+u[1]*e)?run+.25:0;best=Math.max(best,run)}return best}).sort((v,w)=>v-w)[2];return {b,wide}});
  const thin=bonds.map(b=>b.wide).filter(v=>v>0).sort((v,w)=>v-w);const usual=thin[thin.length>>2]||0,bold=bonds.filter(b=>b.wide>1.7*usual&&(b.b.getAttribute('Order')||'1')==='1'&&!b.b.hasAttribute('Display'));
  if(usual&&bold.length>2&&bold.length<.8*bonds.length)for(const {b} of bold)b.setAttribute('Display','Bold');
  a.n.forEach((e,i)=>{const [dx,dy]=a.P[i].map((v,j)=>(v-a.c[j])*(z-1));for(const o of [e,...e.querySelectorAll('*')])for(const m of ['p','BoundingBox'])if(o.hasAttribute(m))o.setAttribute(m,o.getAttribute(m).trim().split(/\s+/).map((v,j)=>(+v+(j%2?dy:dx)).toFixed(3)).join(' '))});
  const head=g.r.cdxml.slice(0,g.r.cdxml.indexOf('<CDXML')),cdxml=head+new XMLSerializer().serializeToString(a.d.documentElement)+'\n';return [{...g,r:{...g.r,cdxml,svg:acsPreview(cdxml)}},got[1]]}
// What is on display now, to go back to when the parts of the picture have been read one by one
function keepReading(file){
  const was={rows,chosen,lastTrace,lastWork,lastInput,builtInfo,showAll,source,filename,message:el('message').textContent};
  return ()=>{({rows,chosen,lastTrace,lastWork,lastInput,builtInfo,showAll,source,filename}=was);sideways=null;el('original').src=source;el('original').hidden=false;el('prompt').hidden=true;el('drop').classList.add('filled');el('drop').classList.toggle('demo',!file);el('message').textContent=was.message;el('given').hidden=false}}
// More than one molecule in the picture (separateMolecules): each is read by itself, and when every one of them lies on its
// drawing they are put together again where they stand, as one drawing with several structures. Else the reading of the whole stays.
async function severalMolecules(img,file,label){
  if(late())return false;
  let q=typeof tracedParts==='undefined'?null:tracedParts,parts=separateMolecules(q);
  // (nothing was built from the whole, not even its parts: looked at once more)
  if(!parts){try{const {rd}=await ready;for(const z of [1,1.6]){const t=lettersTraced(lastWork||img,z);if(!t)continue;try{buildFromTrace(t,rd)}catch{}q=tracedParts;if(parts=separateMolecules(q))break}}catch{}}
  if(!parts)return false;
  const back=keepReading(file),W=img.naturalWidth,H=img.naturalHeight,k=q.W/W;
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.drawImage(img,0,0);const all=x.getImageData(0,0,W,H).data,got=[],used=new Uint8Array(W*H);
  try{
    for(const p of parts){
      const m=Math.round(.5*p.L/k),x0=Math.max(0,Math.floor(p.x0/k)-m),y0=Math.max(0,Math.floor(p.y0/k)-m),w=Math.min(W,Math.ceil(p.x1/k)+m)-x0,h=Math.min(H,Math.ceil(p.y1/k)+m)-y0,d=x.createImageData(w,h),near=new Uint8Array(w*h),R=2;
      for(let v=0;v<h;v++)for(let u=0;u<w;u++){const a0=Math.floor((x0+u)*k),b0=Math.floor((y0+v)*k),a1=Math.max(a0+1,Math.floor((x0+u+1)*k)),b1=Math.max(b0+1,Math.floor((y0+v+1)*k));let on=false;for(let b=b0;b<b1&&!on;b++)for(let a=a0;a<a1&&!on;a++)on=a<q.W&&b<q.H&&p.has(a,b);
        if(on)for(let b=-R;b<=R;b++)for(let a=-R;a<=R;a++){const X=u+a,Y=v+b;if(X>=0&&Y>=0&&X<w&&Y<h)near[Y*w+X]=1}}
      for(let i=0;i<w*h;i++){const j=((y0+Math.floor(i/w))*W+x0+i%w)*4;for(let e=0;e<3;e++)d.data[i*4+e]=near[i]?all[j+e]:255;d.data[i*4+3]=255;if(near[i])used[j/4]=1}
      const one=document.createElement('canvas');one.width=w;one.height=h;one.getContext('2d').putImageData(d,0,0);const blob=await new Promise(r=>one.toBlob(r,'image/png'));
      source='';busy=false;await handle(new File([blob],'part.png',{type:'image/png'}),null,null,true);busy=true;
      const r=chosen;if(!r||r!==rows[0]||!fits(r)||r.traced==='partial'||!['pose','regular'].includes(r.traced))break;
      got.push({r,at:[(p.x0+p.x1)/2/k,(p.y0+p.y1)/2/k],size:[(p.x1-p.x0)/k,(p.y1-p.y0)/k]})}
    const joined=got.length===parts.length&&!lineLeft(all,used,W,H,Math.min(...parts.map(p=>p.L))/k,parts.flatMap(p=>p.ends.map(e=>({...e,x:e.x/k,y:e.y/k}))))?joinRows(got):null;
    if(source.startsWith('blob:'))URL.revokeObjectURL(source);back();lock(true);
    if(!joined)return false;
    rows=[joined];tracedParts=null;show(0);status('分子が'+got.length+'つある図として、1つずつ読み取って並べました。');return true;
  }catch(e){back();lock(true);return false}
}
// The rows of several molecules as one drawing: the same bond length for all, each moved to its place in the picture (at the scale of the one numbered of, if given)
function joinRows(got,of){
  const size=r=>/width="([\d.]+)pt" height="([\d.]+)pt"/.exec(r.svg).slice(1).map(Number),doc=got.map(({r})=>new DOMParser().parseFromString(r.cdxml,'application/xml'));
  const box=doc.map(d=>{const p=[...d.querySelectorAll('page > fragment > n')].map(e=>e.getAttribute('p').split(' ').map(Number)),X=p.map(q=>q[0]),Y=p.map(q=>q[1]);return {x0:Math.min(...X),x1:Math.max(...X),y0:Math.min(...Y),y1:Math.max(...Y)}});
  // points of the page per pixel of the picture
  const sum=f=>got.reduce((v,g)=>v+f(g),0),k=of===undefined?sum(g=>Math.hypot(...size(g.r)))/sum(g=>Math.hypot(...g.size)):Math.hypot(box[of].x1-box[of].x0,box[of].y1-box[of].y0)/Math.hypot(...got[of].size);
  const place=got.map((g,i)=>{const b=box[i],s=size(g.r);return {dx:g.at[0]*k-(b.x0+b.x1)/2,dy:g.at[1]*k-(b.y0+b.y1)/2,w:s[0],h:s[1],x:g.at[0]*k,y:g.at[1]*k}});
  // (side by side as in the picture, and never closer than the letters of two molecules may stand)
  for(let i=0;i<got.length;i++)for(let j=0;j<i;j++){const a=got[j],b=got[i],p=place[j],q=place[i],gx=Math.abs(b.at[0]-a.at[0])-(a.size[0]+b.size[0])/2,gy=Math.abs(b.at[1]-a.at[1])-(a.size[1]+b.size[1])/2;
    const sx=Math.sign(b.at[0]-a.at[0])||1,sy=Math.sign(b.at[1]-a.at[1])||1,fx=8+(p.w+q.w)/2-Math.abs(q.x-p.x),fy=8+(p.h+q.h)/2-Math.abs(q.y-p.y);
    if(gx>=0&&gx>=gy&&fx>0){q.dx+=sx*fx;q.x+=sx*fx}else if(gy>=0&&gy>gx&&fy>0){q.dy+=sy*fy;q.y+=sy*fy}}
  const left=Math.min(...place.map(p=>p.x-p.w/2)),top=Math.min(...place.map(p=>p.y-p.h/2));for(const p of place){p.dx+=40-left;p.dy+=40-top}
  // (one table of colours for all: each colour of a later molecule is looked up in it or added to it. 0 and 1 are not in the table)
  const root=doc[0].documentElement,table=()=>root.querySelector('colortable'),rgb=c=>['r','g','b'].map(k=>c.getAttribute(k)).join();
  doc.forEach((d,i)=>{const own=i?d.querySelector('colortable'):null;if(!own)return;if(!table())root.insertBefore(doc[0].importNode(own,true),root.querySelector('fonttable'));
    const at=[...own.children].map(c=>{let k=[...table().children].findIndex(q=>rgb(q)===rgb(c));if(k<0){k=table().children.length;table().appendChild(doc[0].importNode(c,true))}return k+2});
    for(const e of d.querySelectorAll('page [color]')){const v=+e.getAttribute('color');if(v>1&&at[v-2])e.setAttribute('color',at[v-2])}});
  const points=['p','BoundingBox','Center3D','MajorAxisEnd3D','MinorAxisEnd3D','CurvePoints'],ids=['id','B','E','object','Attachments','BracketedObjectIDs','GraphicID','BondID','InnerAtomID'],page=doc[0].querySelector('page');
  doc.forEach((d,i)=>{const p=place[i],more=i*1000000;for(const e of d.querySelectorAll('page *')){
      for(const n of points)if(e.hasAttribute(n)){const v=e.getAttribute(n).trim().split(/\s+/).map(Number),z=/3D$/.test(n)?3:2;e.setAttribute(n,v.map((t,j)=>(j%z===0?t+p.dx:j%z===1?t+p.dy:t).toFixed(3)).join(' '))}
      if(more)for(const n of ids)if(e.hasAttribute(n))e.setAttribute(n,e.getAttribute(n).trim().split(/\s+/).map(t=>+t+more).join(' '))}
    if(i)for(const e of [...d.querySelector('page').childNodes])page.appendChild(doc[0].importNode(e,true))});
  const body=new XMLSerializer().serializeToString(doc[0].documentElement),head=got[0].r.cdxml.slice(0,got[0].r.cdxml.indexOf('<CDXML')),cdxml=head+body+'\n',svg=acsPreview(cdxml),R=got.map(g=>g.r);
  return {cdxml,svg,smiles:joinSmiles(R.map(r=>r.smiles)),molExport:joinMol(R.map(r=>r.molExport),place),core:R.map(r=>r.core).join('.'),hcl:0,style:{},poses:[],mode:4,offset:0,traced:R.every(r=>r.traced==='regular')?'regular':'pose',asBuilt:true,joint:R,kept:R.flatMap(r=>r.kept||[]),doubts:R.flatMap(r=>r.doubts||[]),plainN:R.some(r=>r.plainN),turnedHash:R.some(r=>r.turnedHash),oxides:R.some(r=>r.oxides),unclear:R.some(r=>r.unclear),noEZ:R.some(r=>r.noEZ),openStereo:R.some(r=>r.openStereo),...Object.fromEntries(['givenH','letters'].map(k=>[k,[...new Set(R.flatMap(r=>r[k]||[]))]])),
    open:{guess:R.reduce((n,r)=>n+(r.open?.guess||0),0),undrawn:0,dbl:0},rd:R[0].rd,block:'',note:''}}
// The SMILES of several molecules as one, with what follows each (repeat brackets, bonds to any place) counted on from the atoms before
function joinSmiles(list){
  let n=0;const ext=[],bare=list.map(x=>{const at=x.indexOf(' |'),s=at<0?x.split(' ')[0]:x.slice(0,at);
    if(at>=0)ext.push(x.slice(at+2,x.lastIndexOf('|')).replace(/(Sg:n:)([\d,]+)|(^|,)m:(\d+):([\d.]+)|,(\d+):([\d.]+)(?=,|$)/g,(all,sg,atoms,lead,a,to,a2,to2)=>{const up=t=>t.replace(/\d+/g,v=>+v+n);return sg?sg+up(atoms):a!==undefined?lead+'m:'+up(a)+':'+up(to):','+up(a2)+':'+up(to2)}));
    n+=(s.match(/\[[^\]]*\]|Br|Cl|[BCNOPSFIbcnops*]/g)||[]).length;return s});
  return bare.join('.')+(ext.length?' |'+ext.join(',')+'|':'')}
// The MOL files of several molecules as one (V2000 with plain atom lists and charges only; null for others)
function joinMol(list,place){
  const A=[],B=[],M=[];let n=0;
  for(const [k,text] of list.entries()){const l=text.split(/\r?\n/),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);if(!/V2000/.test(l[3]))return null;
    const scale=Math.hypot(...[0,10].map(c=>{const x=l.slice(4+na,4+na+nb)[0];return x?+l[3+ +x.slice(0,3)].slice(c,c+10)-+l[3+ +x.slice(3,6)].slice(c,c+10):0}))||1.5,f=scale/14.4;
    const X=l.slice(4,4+na).map(t=>+t.slice(0,10)),Y=l.slice(4,4+na).map(t=>+t.slice(10,20)),mx=(Math.min(...X)+Math.max(...X))/2,my=(Math.min(...Y)+Math.max(...Y))/2,num=v=>v.toFixed(4).padStart(10);
    for(const t of l.slice(4,4+na))A.push(num(+t.slice(0,10)-mx+place[k].x*f)+num(+t.slice(10,20)-my-place[k].y*f)+t.slice(20));
    for(const t of l.slice(4+na,4+na+nb))B.push(String(+t.slice(0,3)+n).padStart(3)+String(+t.slice(3,6)+n).padStart(3)+t.slice(6));
    for(const t of l.slice(4+na+nb)){if(/^M  END/.test(t))break;if(!t.trim())continue;const g=/^M  (CHG|ISO|RAD|RGP)/.exec(t);if(!g)return null;const c=+t.slice(6,9);let o=t.slice(0,9);for(let i=0;i<c;i++)o+=String(+t.slice(9+8*i,13+8*i)+n).padStart(4)+t.slice(13+8*i,17+8*i);M.push(o)}
    n+=na}
  if(n>999||B.length>999)return null;
  return ['','  Snap2CDXML','',String(n).padStart(3)+String(B.length).padStart(3)+'  0  0  1  0  0  0  0  0999 V2000',...A,...B,...M,'M  END',''].join('\n')}
// again: the second look at a picture without its coloured arrows ({pic, atoms}) or turned upright ({turned, atoms}), or back at the picture as it is ({})
async function handle(file,label,again,part){
  if(busy||panel.open)return;
  clearAll();if(!part)tracedParts=null;
  if(file && (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>24*1024*1024)){
    status('24 MB 以下の PNG、JPEG、WebP、GIF 画像を選択してください。',true);el('reset').disabled=false;return;
  }
  if(!part&&!again)readFrom=performance.now();
  lock(true);status('構造式を読み取っています。');
  el('message').textContent=tr(ready||!NETWORK?'画像を解析中…':'認識モデルを準備中…');
  try{
    source=file?URL.createObjectURL(file):samples[label];
    filename=(file?.name||'sample-'+label).replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_ぁ-んァ-ヶ一-龠-]/g,'_').slice(0,70)||'structure';
    const img=el('original');img.src=again?.turned?.src||source;sideways=again?.turned||null;
    try{await img.decode()}catch{fail('この画像を開けませんでした。別の画像を選んでください。')}
    if(img.naturalWidth*img.naturalHeight>32e6)fail('画像が大きすぎます。構造式を1つだけ切り抜いてください。');
    img.hidden=false;el('prompt').hidden=true; el('drop').classList.add('filled');el('drop').classList.toggle('demo',!file);
    lastInput=[file,label];
    traceMemo.clear();
    const work=lastWork=again?.color?again.pic:await dropOutlines(again?.pic||img);
    el('given').hidden=false;el('givenSmiles').value='';
    // (a ring in one colour around a chain in another: each by itself, before anything is read of the whole)
    const threaded=!part&&!again?await ringAndChain(img,file,label):null;if(threaded)return;
    let misses=0,err;
    // the drawing is read first: NC and CN labels joined at N make the nitriles of the candidates isocyanides
    // (flat: the picture copied to a canvas first; the browser then enlarges it in another way, and thin strokes come out a little different)
    let flatWork=null;const copied=()=>{if(flatWork)return flatWork;const c=document.createElement('canvas');c.width=work.naturalWidth||work.width;c.height=work.naturalHeight||work.height;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(work,0,0);return flatWork=c};
    // (layers: the drawing as it was read, with its front layer read by itself, see layersJoined)
    const readTrace=(zoom,even,sharp,copy,face)=>{if(even==='layers'){const f=readTrace(zoom,'front'),a=readTrace(zoom);return f&&a?{...a,front:f}:null}
      try{const t=readBrackets(copy||even||sharp||face?readLabels(traceImage(copy?copied():work,zoom,even,sharp,face)):lettersTraced(work,zoom));if(t)t.zoom=zoom||1;return t}catch{return null}};
    lastTrace=readTrace(1);
    try{ISO_HINT=lastTrace?isoCount(lastTrace):0}catch{ISO_HINT=0}
    const add=r=>{if(!rows.some(m=>m.smiles===r.smiles))rows.push(r)};
    for(const [i,pic] of NETWORK?[work,square(work)].entries():[]){
      try{
        add(await recognize(pic,()=>{el('message').textContent=tr(i?'別の縮尺で照合中…':'構造を解析中…')}));
      }catch(e){misses++;err=err??e}
    }
    // A third pass with a margin runs after a failure or a disagreement.
    // Failed passes are never votes. A new valid result becomes candidate C.
    const retried=misses>0||rows.length===2;
    if(retried && ready){
      const before=rows.length;
      el('message').textContent=tr(misses?'余白を加えて読み取りを再試行中…':'候補が異なるため、余白を変えて再確認中…');
      let note='追加の読み取りでは照合できませんでした。',extra=null,hitRow=null;
      try{extra=await recognize(square(work,24))}catch(e){misses++;err=err??e}
      if(extra){
        const hit=rows.findIndex(r=>r.smiles===extra.smiles);if(hit>=0)hitRow=rows[hit];
        add(extra);
        if(rows.length===3){note='3通りの読み取りがすべて異なりました。切り抜き直すことをお勧めします。';
          // the first reading alone has another number of rings than the two others, which agree: it becomes C
          try{const {rd}=await ready,rc=rows.map(r=>{let m;try{m=rd.get_mol(r.smiles);return m?JSON.parse(m.get_descriptors()).NumRings:null}catch{return null}finally{m?.delete()}});
            if(rc.every(n=>n!=null)&&rc[1]===rc[2]&&rc[0]!==rc[1]){rows.push(rows.shift());note+='環の数がほかの2つの読み取りと異なる候補を C にしました。'}}catch{}}
        else if(before===1&&rows.length===2)note='再試行で異なる候補が得られました。';
        else if(hit>=0&&before===2)note='追加の読み取りは候補 '+LETTERS[hit]+' と一致しました。';
        else note='';
      }
      if(rows.length>1)for(const r of rows){r.note=note;r.hitRow=before===2?hitRow:null}
    }
    // a reading that names every atom comes before one with a label kept as text
    if(rows.some(r=>r.kept?.length)&&rows.some(r=>!r.kept?.length)){rows.sort((a,b)=>!!a.kept?.length-!!b.kept?.length);
      for(const r of rows)if(r.hitRow){const k=rows.indexOf(r.hitRow);r.note=k<0?'':r.note.replace(/候補 [A-C] と一致/,'候補 '+LETTERS[k]+' と一致')}}
    el('message').textContent=tr('元の画像の原子の位置を読み取り中…');
    await new Promise(resolve=>setTimeout(resolve,16));
    // A second, independent reading: the structure built from the lines and letters of the drawing alone.
    // It exists only when every mark beside the structure is accounted for (buildFromTrace).
    // (stopAt: where that building stopped, for a page without the recognition network, which has nothing else to show)
    let built=null,stopAt=null,lost=again?.letters||0;
    const tiny=Math.max(work.naturalWidth||work.width,work.naturalHeight||work.height)<=480;
    if(BUILT_AUTO)try{const {rd}=await (ready??=start());let b=buildFromTrace(lastTrace,rd);if(!b&&buildAt?.at)stopAt={x:buildAt.at.x/lastTrace.W,y:buildAt.at.y/lastTrace.H};
      // (nothing else gave a structure: on past the stops, for a structure that is shown with a mark and the place of the stop)
      if(!b&&again?.past){const c=diagnoseBuild(lastTrace,rd),p=c.find(x=>x.at)?.at;b=c.at(-1)?.b||null;if(b)b.past=true;if(p)stopAt??={x:p[0]/lastTrace.W,y:p[1]/lastTrace.H}}

      const side=Math.max(work.naturalWidth||work.width,work.naturalHeight||work.height),keys=rows.map(genericKey),bare=k=>{let m;try{m=rd.get_mol(k.replace(/@+/g,'').replace(/[\/\\]/g,''));return m.get_smiles()}catch{return k}finally{m?.delete()}},
        known=c=>{try{const k=genericKey(convertBuilt(rd,c));return b?keys.map(bare).includes(bare(k)):keys.includes(k)}catch{return false}};
      // (a letter of a very small picture that no candidate has: only when the drawing gives it again at another size, and never a P of a ring;
      // never one with a charged N or without the silicon where every candidate reads otherwise, nor any from a picture of the size of a thumbnail)
      const letters=z=>(z.split(' ')[0].replace(/\[Si[^\]]*\]/g,'C').match(/Cl|Br|[NOSFPnos]/g)||[]).length,noSi=c=>rows.length>0&&!/Si/.test(c.smiles)&&!c.generic?.size&&rows.every(r=>/\[Si/.test(r.smiles||'')),ringP=c=>/p/.test(c.smiles.split(' ')[0].replace(/\[(?!pH?\d?\])[^\]]*\]/g,''))&&!keys.some(k=>/p/i.test(k.replace(/\[(Pd|Pt|Pb|Pr)[^\]]*\]/g,''))),
        never=c=>ringP(c)||side<=130&&!keys.some(k=>letters(c.smiles)>letters(k)||!letters(c.smiles)&&!letters(k))||/\[N\+\]/.test(c.smiles)&&!keys.some(k=>/\+/.test(k))||noSi(c),seen=[],
        // (0: not to be taken, 1: as good as read, .5: only when it is read twice, as with a name that no candidate can have)
        trust=c=>!NETWORK?1:tiny&&smallDoubt(rd,c.smiles,rows)?ownName(c.generic)?.5:0:!tiny||!(noSi(c)||ringP(c)||smallDoubt(rd,c.smiles,rows,side<=130&&!lastTrace.hMarks?'thumb':'small'))?1:never(c)?0:.5,
        sure=(c,sharp)=>{const v=trust(c);if(v===.5&&!seen.includes(c.smiles)){if(!sharp)seen.push(c.smiles);return false}return v>0},
        // (fewer letters than every candidate has, yet the same in three looks and with every bond and letter as inked: no letter was missed)
        times=new Map(b?[[b.smiles,1]]:[]),thrice=(c,t)=>{const n=(times.get(c.smiles)||0)+1;times.set(c.smiles,n);return n>2&&!inkDoubts(t,c).length};
      // (half of the time is left for the look without the coloured lines, where there are any beside the structure)
      const spare=!b&&!again&&!part&&await withoutColor(el('original'),lastTrace)?READ_LIMIT/2:0,choose=o=>{const c=otherReadings(lastTrace,rd,{known,count,spare,...o});if(c){lastTrace=c.t;b=c.b;b.rival=c.rival;b.letters=[...new Set([...c.b.letters||[],...c.letters])]}},stop=buildAt,count={left:OTHER_BUILDS};
      // (a structure that no candidate has, where a letter may be another one of nearly the same shape: only one that a candidate has)
      if(b&&lettersSwapped(rd,b.smiles,rows,b.generic))b=null;
      if(b&&rows.length&&!known(b))choose({b});
      if(b&&(rows.length&&partBuilt(lastTrace,rd,b,keys)||!sure(b)))b=null;
      // (nothing built: the letters where it stopped read in another way, or the whole drawing looked at once more, enlarged in another way or
      // larger, against the letters of a print with serifs, with lines that fade all equally dark, or, last because the thinned strokes make letters of small
      // signs, with the run-together strokes of a very small picture drawn together: [cost, size, even, sharp, copy, print])
      // (black lines in front and a few grey ones behind: the two layers read apart and put together, when the drawing as a whole gives
      // nothing. It is the first of the other looks: the front layer is read at the size already seen, and the time for a picture is limited)
      let layered=false;if(!b)try{layered=!!greyLines(lastTrace)}catch{}
      const print=(!b||lettersMissed(b.smiles,rows))&&[lastTrace,readTrace(1.6)].some(serifPrint),serif=print?[[.2,1,false,false,false,'serif'],[.22,1.6,false,false,false,'serif'],[.24,2.2,false,false,false,'serif'],...(tiny?[[.26,1.6,false,true,false,'serif']]:[])]:[],
        ways=b?serif:[...serif,...(layered?[[.28,1,'layers']]:[]),[.3,1,false,false,true],[.35,1.6,false,false,false],[.4,2.2,false,false,false],...(fadedLines(lastTrace)?[[.42,1.6,true],[.44,2.2,true]]:[]),...(tiny?[[.5,1,false,true],[.55,1.6,false,true],[.6,.8,false,true]]:[])];
      if(ways.length&&!again?.past)choose({stop:b?null:stop,looks:ways.map(([cost,...w])=>[cost,()=>{const t=readTrace(...w);if(t)t.sharp=w[2];return t}]),known:(c,t)=>!b&&known(c)&&!(t&&lostInk(lastTrace,t)),
        // (what is doubted in a very small picture is taken, too, when three looks give it and it fits the ink everywhere)
        fair:(c,t,look)=>look?(three=>(sure(c,t.sharp)||three&&tiny&&!never(c))&&!lostInk(lastTrace,t)&&(ownName(c.generic)||!lettersMissed(c.smiles,rows)||three))(thrice(c,t)):!(tiny&&NETWORK)&&!lettersMissed(c.smiles,rows)});
      // (what no candidate confirms is drawn again and compared with the ink: where a bond or a letter does not fit, another look at the
      // picture may give the same atoms with every centre as it was, without such a place; what is left of them is pointed out)
      if(b&&!known(b)&&!again?.past)try{const odd=(c,t)=>inkDoubts(t||lastTrace,c),first=b,W=lastTrace.W;first.doubts=odd(first);
        if(!rows.length&&first.doubts.length)choose({b,looks:[1.6,2.2].map(z=>[.35,()=>readTrace(z)]),known:(c,t)=>!odd(c,t).length&&keepsAtoms(rd,first,c)});
        // (the notes of the first reading stay)
        if(b!==first)Object.assign(b,{rival:b.rival||first.rival,letters:[...new Set([...first.letters||[],...b.letters])],doubts:first.doubts.map(d=>({...d,atoms:d.atoms.map(q=>({x:q.x*lastTrace.W/W,y:q.y*lastTrace.W/W}))}))})}catch{}
      // (a picture without its coloured lines gives no structure with fewer letters than the whole picture gave: they went with the colour)
      if(b&&again?.color&&again.letters>letters(b.smiles))b=null;
      if(b){lost=letters(b.smiles);lastTrace.built=b;built=convertBuilt(rd,b);if(lastTrace.front)try{built.layers=graphOf(lastTrace).G?.hidden?.size>0}catch{}raiseIndexes(built,lastTrace)}}catch{}
    // (the structure built once more from the drawing at another size: the same down to its configuration, or with one centre left open)
    const agrees=(x,y)=>{const n=z=>(z.match(/@+/g)||[]).length,bare=z=>z.replace(/@+/g,'').replace(/\[CH?\]/g,'C').replace(/[\/\\]/g,'');if(n(x)!==n(y)-1||n(y)<4||/[\/\\]/.test(x)!==/[\/\\]/.test(y))return false;let a,b,c,d;
      try{a=built.rd.get_mol(y);b=built.rd.get_qmol(x);c=built.rd.get_mol(bare(x));d=built.rd.get_mol(bare(y));return c.get_smiles()===d.get_smiles()&&JSON.parse(a.get_substruct_match(b,JSON.stringify({useChirality:true}))).atoms?.length>0}catch{return false}finally{a?.delete();b?.delete();c?.delete();d?.delete()}};
    // (the drawing read once more in another way: true, the same structure; false, another one; 'more', another one with more letters or atoms;
    // undefined, none)
    const apart=[],alike=(...way)=>{const b=lastTrace?.built;if(!b||late()||!way[2]&&!way[3]&&Math.abs((lastTrace.zoom||1)-way[0])<.05)return;const t=readTrace(...way);if(!t)return;try{const q=buildFromTrace(t,built.rd),n=z=>(z.split(' ')[0].replace(/:\d+/g,'').match(/Cl|Br|[A-Zcnosp*]/g)||[]).reduce((s,a)=>s+(/^[Cc]$/.test(a)?1:a==='H'?0:2),0);if(!q)return;const same=q.smiles===b.smiles||agrees(q.smiles,b.smiles)||n(q.smiles)>n(b.smiles)&&'more';if(same!==true)apart.push({b:q,t});return same}catch{}};
    const twice=()=>[1,1.6,2.2].some(z=>alike(z)===true);
    // (without the network a structure stands when more of the other sizes give it than give another one; the first that builds decides, a tie is
    // looked into; and when no other kind of look, the picture copied first or with the strokes of small letters kept apart, finds more in it)
    const borneOut=()=>{let n=0;for(const z of [1.6,1,.8,1.25,2.2]){const x=alike(z);if(x!==undefined)n+=x===true?1:-1;if(n>0)break}return n>0&&![[1,false,false,true],...(tiny?[[1,false,true]]:[])].some(w=>alike(...w)==='more')};
    ISO_HINT=0;
    // (nothing read at all: the other ways of looking at the picture, before giving up)
    if(!rows.length&&!built){const next=await lookAgain(img,lastTrace,again,0);if(next)next.letters=lost;if(!NETWORK){await ready;stopAt=again?.stopAt||(sideways?null:stopAt);if(next)next.stopAt=stopAt;else if(!again?.had)err=cannotBuild(work,stopAt)}
      if(next||again?.had){busy=false;return await handle(file,label,next||{},part)}throw err}
    // (without the network the readings of the drawing at several sizes have to bear each other out: what only one of them gives is marked)
    if(!NETWORK){built.past=lastTrace.built.past&&(stopAt?'ring':'no place');built.doubt=!built.past&&!borneOut();if(built.doubt)lastTrace.apart=apart}
    const same=built?rows.findIndex(r=>genericKey(r)===genericKey(built)):-1,alone=built&&!rows.length;
    const flat=x=>{const rd=built.rd;let m;try{m=rd.get_mol(x.replace(/@+/g,'').replace(/[\/\\]/g,''));return m&&m.is_valid()?m.get_smiles():x}catch{return x}finally{m?.delete()}};
    let builtNote='';
    if(alone){rows=[built];if(NETWORK)builtNote='認識モデルでは読み取れなかったため、元の画像の線と文字から組み立てた構造を表示しています。'}
    el('message').textContent=tr('元の画像と結合の位置を照合中…');
    await new Promise(resolve=>setTimeout(resolve,16));
    place(work,lastTrace);
    if(built?.past&&!built.poses[4]&&built.traced!=='regular'){rows=[];throw cannotBuild(work,stopAt)}
    // The order of the candidates, with the structure built from the drawing among them: the one that leaves the least of the drawing
    // unexplained comes first (misfit), and of equal ones the one read first
    if(!alone){const own=built&&rows.find(r=>genericKey(r)===genericKey(built)),was=rows[0];if(built&&!own){rows.push(built);place(work,lastTrace,[built])}
      // (the built structure may be two rows: place puts one that follows the wedges drawn before it)
      const mine=r=>r===(own||built)||!!built&&!own&&r.alt===built,cost=new Map(rows.map(r=>[r,misfit(r,was,built,tiny,twice)])),like=r=>!mine(r)&&flat(genericKey(r))===flat(genericKey(built));
      let order=[...cost.keys()].sort((x,y)=>cost.get(x)-cost.get(y));
      // (behind a candidate of the same atoms and bonds the built structure would only leave open what that one shows)
      if(built&&!own&&order.slice(0,order.findIndex(mine)).some(like))order=order.filter(r=>!mine(r));
      // (it is always shown otherwise, last where it cannot be laid on a very small picture)
      rows=order.slice(0,3);if(!own&&order.includes(built)&&!rows.some(mine))rows[2]=built;
      if(built&&mine(rows[0])){if(own&&own!==was)builtNote='元の画像の線と文字から組み立てた構造と一致した候補を A にしました。';
        else if(!own)builtNote=otherwise(order.find(r=>!mine(r)),built,like)+'、元の画像の線と文字から組み立てた構造を候補 A にしました。'}
      else if(rows.some(mine)&&!own)builtNote='元の画像の線と文字から組み立てた構造を候補 '+LETTERS[rows.findIndex(mine)]+' に加えました。';
      else if(rows[0]!==was)for(const r of rows)r.note=(r.note||'')+'元の画像の線に重なる候補を A にしました。'}
    // a ring drawn with one double bond fewer than candidate A has there (a cyclohexadiene, recognized as a benzene ring):
    // the structure as drawn comes first, with the configuration of A
    // (as a row of its own on the placing of A: placed anew, a nearly symmetric molecule can land the other way round)
    if(built?.from&&rows[0]!==built&&rows[0].poses[4]?.whole)try{const A=rows[0],f=fewerDoubles(A,built.from,lastTrace);
      if(f){
        // (an abbreviation that holds an atom of the changed ring, Bn or Ph, no longer stands for the structure)
        const base=(A.style.groups||[]).filter(k=>!k.drawn),at=new Map(),groups=base.filter((k,i)=>!k.atoms.some(a=>f.lost.includes(a))&&(at.set(i,at.size),true)),p={...A.poses[4],abbr:(A.poses[4].abbr||[]).filter(i=>at.has(i)).map(i=>at.get(i)),drawnGroups:(A.poses[4].drawnGroups||[]).filter(k=>!k.atoms.some(a=>f.lost.includes(a)))},as={...A.style,groups},dbl={...p.dbl};for(const k of f.single)delete dbl[k];
        const r={...A,core:f.core,poses:[],hitRow:null,alt:null,groups:(A.groups||[]).filter(k=>!k.atoms.some(a=>f.lost.includes(a))),style:{...as,plain:p.plain,bold:p.bold,wavy:p.wavy||[],persp:p.persp,behind:p.behind||[],perspWarn:p.perspWarn,guess:!!p.guess?.length,auto:p.abbr,me:'drawn',labs:p.labs,dbl,...drawnGroups(as,p)}};r.poses[4]={...p,block:f.block,dbl};delete r.poses[4].core;delete r.poses[4].drawnStereo;
        // (the regular layout of A with these bond orders, for the choice of layout; the drawn one when they do not fit)
        const bondsAt=l=>[4+ +l[3].slice(0,3),+l[3].slice(3,6)],pair=x=>[+x.slice(0,3),+x.slice(3,6)].sort((u,v)=>u-v).join(),F=f.block.split('\n'),O=A.original.split('\n'),[f0,fm]=bondsAt(F),[o0,om]=bondsAt(O),ord=new Map(F.slice(f0,f0+fm).map(x=>[pair(x),x.slice(6,9)]));
        for(let i=o0;i<o0+om;i++)O[i]=O[i].slice(0,6)+(ord.get(pair(O[i]))||O[i].slice(6,9))+O[i].slice(9);
        let m=null;try{m=A.rd.get_mol(O.join('\n'));r.original=m&&heavySmiles(A.rd,m)===f.core?O.join('\n'):f.block}catch{r.original=f.block}finally{m?.delete()}
        applyPose(r,f.block,0);r.mode=4;r.offset=0;
        const old=rows.findIndex(x=>genericKey(x)===genericKey(r));if(old>0)rows.splice(old,1);
        rows.unshift(r);rows.length=Math.min(rows.length,3);builtNote='元の画像の環の二重結合が認識モデルの候補と異なるため、元の画像どおりの構造を候補 A にしました。'}}catch{}
    if(!builtNote&&rows[0]?.drawnStereo&&rows.includes(rows[0].alt)&&built&&flat(genericKey(rows[0]))===flat(genericKey(built)))builtNote=NETWORK?'元の画像のくさびから読み取った立体配置が認識モデルの候補と異なるため、元の画像のとおりの立体配置を候補 A にしました。':'';
    builtInfo={built:built?built.smiles:null,same,note:builtNote};
    // a note that names a candidate by letter is dropped when the letters have moved
    if(builtNote&&rows.length>1)for(const r of rows)r.note=(rows[rows.length-1]===built?r.note||'':'')+builtNote;
    if(built)for(const r of rows)r.asBuilt=genericKey(r)===genericKey(built);
    // (another rule has put a different one first since)
    if(/一致した候補を A/.test(builtNote)&&built&&!rows[0].asBuilt){builtNote='';builtInfo.note='';for(const r of rows)r.note=''}
    // (what the drawing leaves open goes with every row that has the built structure, also one kept from the recognition)
    if(built)for(const r of rows)if(r.asBuilt&&r!==built)for(const k of ['openStereo','clash','noEZ','unclear','plainN','givenH','oxides','letters','doubts'])if(built[k])r[k]=built[k];
    // (letters that can be read in two ways about equally well: the structure of the other way is a candidate too)
    if(built&&lastTrace.built.rival&&rows.length<3)try{const r=convertBuilt(built.rd,lastTrace.built.rival);if(!rows.some(q=>genericKey(q)===genericKey(r))){r.asBuilt=true;r.letters=built.letters;rows.splice(rows.findIndex(q=>q.asBuilt)+1,0,r);place(work,lastTrace,[r]);rows.splice(3)}}catch{}
    if(fits(rows[0])){for(const r of rows)r.hide=!fits(r);rows.sort((a,b)=>!!a.hide-!!b.hide)}
    // (nothing lies on the drawing, and coloured arrows run over it: read once more without them. That reading counts when it lies on
    // the drawing and has no fewer atoms, but for one or two that an arrow was taken for)
    if(again?again.pic||again.turned:true){const atoms=r=>{let m;try{m=r.rd.get_mol(r.core||r.smiles);return JSON.parse(m.get_descriptors()).NumHeavyAtoms}catch{return 0}finally{m?.delete()}},n=atoms(rows[0]);
      if(again?!fits(rows[0])||n<again.atoms-2:!fits(rows[0])){const next=await lookAgain(img,lastTrace,again,n);if(next||again){busy=false;return await handle(file,label,next||{},part)}}}
    // (also when the largest of them alone lies on its lines: the other one must not be left out in silence)
    if(!part&&!again){const more=!!separateMolecules(tracedParts)||threaded===undefined;if((more||!fits(rows[0]))&&await severalMolecules(img,file,label))return;
      if(more)for(const r of rows)if(r.traced==='pose'||r.traced==='regular'){r.traced='partial';r.asBuilt=false}}
    for(const r of rows)levelRow(r);
    dropSame();
    if(sideways){el('original').src=source;await el('original').decode().catch(()=>{})}
    // (the drawing alone gives no whole structure: what stops it may be missing from this one, though it lies on the lines)
    if(!built)for(const r of rows)r.unproved=fits(r);
    show(0);if(built?.past)markStop(stopAt);
    // a single candidate: a line only when the reading is in doubt and the drawing does not confirm it
    // (sign, bracket: the drawing has a charge or a bracket that the structure cannot carry)
    if(rows.length===1){status(/^(sign|bracket)$/.test(rows[0].traced)||rows[0].traced==='partial'&&!rows[0].asBuilt?'元の画像に、結果に含まれない線や文字があります。見比べてください。':(alone?!rows[0].poses[4]||!NETWORK&&rows[0].traced==='partial':!fits(rows[0]))?alone||misses?'読み取りが不確かです。元の画像と見比べてください。':'元の画像の線と照合できませんでした。元の画像と見比べてください。':'',true);el('status').title=tr(builtNote);
    }
    if(again?.pic||again?.turned||lastTrace?.arrows){const t=tr(again?.turned?'横向きの図なので、90° 回して読み取りました。':!again?.pic?'矢印などの印を除いて読み取りました。':again.color?'色付きの線を除いて読み取りました。元の画像と見比べてください。':'色付きの矢印を除いて読み取りました。');el('status').textContent=el('status').textContent?el('status').textContent+' '+t:t}
    if(lastTrace?.margin||tracedParts?.margin){const t=tr('画像の端で切れている隣の構造は、結果に含めていません。');el('status').textContent=[el('status').textContent,t].filter(Boolean).join(' ')}
  }catch(e){
    if(!part&&(!again||!NETWORK&&!sideways)&&!rows.length)try{const turned=again||late()?null:await upright(el('original'),lastTrace);if(turned){busy=false;return await handle(file,label,{turned,atoms:0})}if(await severalMolecules(el('original'),file,label))return}catch{}
    if(!NETWORK&&!part){if(sideways){el('original').src=source;sideways=null}
      if(!again?.past&&!rows.length&&lastTrace){busy=false;return await handle(file,label,{past:true,stopAt:again?.stopAt||e?.at})}if(e?.at)markStop(e.at)}
    el('message').textContent=tr('構造を表示できませんでした');
    status(/[ぁ-ん]/.test(e?.message)?e.message:'読み込みに失敗しました。ZIP をすべて展開し、最新版の Chrome または Edge で開き直してください。',true);
    if(!rows.length&&ready)ready.catch(()=>ready=undefined);
  }finally{ISO_HINT=0;traceMemo.clear();if(!part){readFrom=null;lock(false);askAbout()}}
}
// How much of the drawing a candidate leaves unexplained, for the order of the candidates (first: the one read first; built: the
// structure built from the drawing, or null). Laid on every line of it 0; not laid 3, or a little less with atoms and bonds on it and no
// atom of the first one missing; and, where it is laid so, a tenth for each two bonds where no line is drawn, against as much for a bold line that becomes a wedge.
// - a candidate with fewer atoms than the built structure leaves drawn ones out, or keeps their letters as text: not laid on every line
// - a label that is only kept as text, not understood: .6, behind the built structure, which gives every label its atoms
// - the built structure explains every mark by itself: .5, so that a candidate that does so too stays before it, but for a dot, a mass
//   number or a charge that only the drawing shows; not surely from a very small picture on whose lines it cannot be laid
// - a candidate that the built structure confirms: 1 less; so has one with more stereocentres that it can be laid with (a wedge may have
//   been missed), when its wedges are drawn and not taken from the recognition alone
// - a candidate of other atoms or bonds that needs two lines or more that are not drawn (one, with the same atoms joined in another way), where the built structure lies on all of its own: 1 more
// - a candidate on the same lines, but with other bond orders, letters, ends or wedges than were read there: 1 more (in a very small picture
//   a wedge is read surely enough only when a look at another size gives the same)
function misfit(r,first,built,tiny,twice){
  const rd=r.rd,p=r.poses[4],mol=(x,f)=>{let m;try{m=rd.get_mol(x);return m&&m.is_valid()?f(m):null}catch{return null}finally{m?.delete()}},key=genericKey(r),own=built&&genericKey(built),
    flat=x=>mol(x.replace(/@+/g,'').replace(/[\/\\]/g,''),m=>m.get_smiles())||x,centres=r=>(r.core.match(/@+/g)||[]).length,
    atoms=x=>mol(x,m=>{const l=m.get_molblock().split('\n');return l.slice(4,4+ +l[3].slice(0,3)).map(r=>r.slice(31,34)).sort().join()});
  let c=p?.whole&&r.traced!=='partial'&&!(built&&atoms(key)?.split(',').length<atoms(own)?.split(',').length)?0:p&&atoms(key)===atoms(genericKey(first))?2.5:3;
  c+=(c<3?Math.floor((p.offInk||0)/2)-Math.min(3,p.wedged||0):0)/10+(r.kept?.length?.6:0);
  if(!built)return c;
  if(r===built||r.alt===built)return tiny&&!p&&!rows.some(q=>q.alt===built)?3.5:built.radicals||built.isotopes||built.cation?-.5:.5;
  if(key===own)return -1;
  if(flat(key)===flat(own)){const more=centres(r)-centres(built),seen=p&&more>0&&(p.loose?.length||0)+unmarked(p)<more;
    return seen?c-1:p&&(more>0||p.guess?.length||!tiny||twice())?c+1:c}
  return c+(p&&(flatKey(r)===flatKey(built)||built.poses?.[4]?.whole&&(p.offInk||0)>=(built.poses[4].offInk||0)+(atoms(key)===atoms(own)?1:2))?1:0)}
// Why the built structure comes before the best of the candidates read (like: whether one has the same atoms and bonds)
function otherwise(r,built,like){
  const elements=r=>{let m;try{m=r.rd.get_mol(genericKey(r));const l=m.get_molblock().split('\n');return l.slice(4,4+ +l[3].slice(0,3)).map(x=>x.slice(31,34)).sort().join()}catch{return ''}finally{m?.delete()}},ends=r=>[...(r.style?.generic?.values()||[])].filter(x=>x===ATTACH).length;
  if(!like(r)&&(!r.poses[4]||flatKey(r)!==flatKey(built)))return '認識モデルの候補は元の画像の線に重ならないため';
  return '元の画像の'+(like(r)?'くさびから読み取った立体配置':ends(r)>ends(built)?'線の端':elements(r)!==elements(built)?'元素記号':'二重結合と原子の位置')+'が認識モデルの候補と異なるため'}
// How many of the centres whose wedge was not told from a hash have no mark of the drawing near them on the way of a bond (a star or a
// number beside them is none): they are drawn open
// (the dashes of a hashed bond that comes from the next atom and only ends there say nothing of this one)
function unmarked(p){const t=lastTrace,l=p.block.split('\n'),n=+l[3].slice(0,3),bonds=l.slice(4+n,4+n+ +l[3].slice(3,6)).map(q=>[+q.slice(0,3)-1,+q.slice(3,6)-1]),no=b=>(t.numbers||[]).some(q=>b.x>q.x&&b.x<q.x+q.w&&b.y>q.y&&b.y<q.y+q.h),hashes=hashRows(t).filter(h=>h.known);
  return (p.guess||[]).filter(a=>{const [x,y]=p.drawnAt[a],d=q=>Math.hypot(q.x-x,q.y-y),ways=[...bonds.filter(q=>q.includes(a)).map(q=>p.drawnAt[q[0]===a?q[1]:q[0]]).filter(Boolean),...t.labels.flatMap(l=>l.boxes).map(q=>[q.x+q.w/2,q.y+q.h/2]).filter(q=>Math.hypot(q[0]-x,q[1]-y)<3*t.cap)],not=new Set(hashes.filter(h=>d(h.wide)<d(h.narrow)).flatMap(h=>h.blobs));return (t.blobs||[]).every((b,i)=>not.has(i)||d(b)>2.2*t.cap||no(b)||!ways.some(q=>{const u=q[0]-x,v=q[1]-y;return (u*(b.x-x)+v*(b.y-y))>.87*Math.hypot(u,v)*d(b)}))}).length}
// Whether another reading c of a drawing has all that the reading b has but the orders of its bonds: the atoms with their charges, electrons and
// group names, each centre the same way round, and the sides of double bonds, where any are given, with all orders the same
function keepsAtoms(rd,b,c){const key=x=>coreKey({rd,core:x.smiles,style:x}),plain=x=>{let m;try{m=rd.get_mol(key(x));const l=m.get_molblock().split('\n'),n=+l[3].slice(0,3),k=+l[3].slice(3,6);
    for(let i=4+n;i<4+n+k;i++)l[i]=l[i].slice(0,6)+'  1'+l[i].slice(9);return canonOf(rd,l.join('\n'))}catch{return null}finally{m?.delete()}},p=plain(b),q=plain(c),bare=x=>x&&canonOf(rd,x.replace(/@+/g,'')),
   holds=(x,y)=>{let m,o;try{m=rd.get_mol(y);o=rd.get_qmol(x);return JSON.parse(m.get_substruct_match(o,JSON.stringify({useChirality:true}))).atoms?.length>0}catch{return false}finally{m?.delete();o?.delete()}};
  return !!p&&!!q&&bare(p)===bare(q)&&holds(p,q)&&(!/[\/\\]/.test(b.smiles)||holds(key(b),key(c)))}
// The bare skeleton: every atom a carbon, every bond single
function flatKey(r){const canon=z=>canonOf(r.rd,z);
  return canon((canon(r.core||r.smiles)||'').replace(/\[[^\]]*\]/g,'C').replace(/Cl|Br/g,'C').replace(/[A-Za-z]/g,'C').replace(/[=#@\/\\]/g,''))||r.smiles}
// The number of R1 and the small t of tBu, raised or lowered as in the drawing
function raiseIndexes(r,t){
  if(!t||!r?.style||r.style.raised||!/(R|FG|P|P[gG]|Ar)[1-9]|[tisn]-?(Bu|Pr|Pent|Hex|Hept|Oct)/.test(r.cdxml.replace(/<[^>]*>/g,''))&&!(t.labels||[]).some(l=>/[tisn]-?(Bu|Pr|Pent|Hex|Hept|Oct)|nC\d/.test(l.text||'')))return;const style=r.style;let m=null;
  try{r.style={...style,raised:indexHeights(t)};m=r.rd.get_mol(r.block);Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}catch{r.style=style}finally{m?.delete()}}
// The structure built from a very small picture is not to be trusted where the double lines have run together: a recognized candidate
// has the same atoms and bonds with three double bonds more (a ring without its own), or none has its cumulated ones; nor where the noise of the picture was read as
// lines, many more atoms than any candidate has
// (letters: the same skeleton as every candidate has, with another element in it, or one atom more in the place of a letter)
function smallDoubt(rd,x,rows,letters){
  const of=x=>{let m,q;try{m=rd.get_mol(x.replace(/@+/g,'').replace(/[\/\\]/g,''));if(!m||!m.is_valid())return null;const l=m.get_molblock().split('\n'),n=+l[3].slice(0,3),k=+l[3].slice(3,6),deg=Array(n).fill(0);let pi=0;
      for(let i=4+n;i<4+n+k;i++){const v=+l[i].slice(6,9)-1;if(v>0){pi+=v;for(const c of [0,3])deg[+l[i].slice(c,c+3)-1]+=v===1?1:0}l[i]=l[i].slice(0,6)+'  1'+l[i].slice(9)}
      q=rd.get_mol(l.slice(0,4+n+k).concat('M  END').join('\n'));const el=l.slice(4,4+n).map(r=>r.slice(31,34).trim());let w,anon=null;try{w=rd.get_mol(l.slice(0,4+n+k).map((r,i)=>i>3&&i<4+n?r.slice(0,31)+'C   0  0  0  0  0  0  0  0  0  0  0  0':r).concat('M  END').join('\n'));anon=w&&w.is_valid()?w.get_smiles():null}catch{}finally{w?.delete()}
      return {n,pi,anon,els:[...el].sort().join(),het:el.filter(e=>/^(N|O|S|F|Cl|Br|I|P)$/.test(e)).length,cum:deg.filter((d,i)=>d>1&&l[4+i].slice(31,34).trim()==='C').length,bare:q&&q.is_valid()?q.get_smiles():null}}catch{return null}finally{m?.delete();q?.delete()}};
  const b=of(x),R=rows.map(r=>of(genericKey(r))).filter(Boolean);if(!b||!R.length)return false;
  if(letters){const other=o=>o.els.split(',').filter(e=>e!=='C').length,open=o=>o.els.split(',').filter(e=>!/^[A-Z][a-z]?$/.test(e)||e==='R').length,plus=/\[N\+\]/.test(x)&&!rows.some(r=>/\+/.test(genericKey(r)));
    // (a letter changed or lost, never one more: letters are not made of lines, and a candidate with an open place says nothing; an NH read as N with a line; atoms lost, or the lines of double bonds run together)
    return R.every(r=>r.anon&&(r.anon===b.anon&&r.els!==b.els&&other(b)<=other(r)&&open(b)>=open(r)||r.n===b.n-1&&(r.het>b.het||plus)||letters==='thumb'&&r.n>b.n&&r.n<b.n+4||r.pi>b.pi+3&&Math.abs(r.n-b.n)<2))}
  // (nor where a letter ran into its lines: the same skeleton, with a carbon or an open end where a candidate has N, O, S or F)
  if(R.some(r=>r.n===b.n&&r.anon&&r.anon===b.anon&&r.het>b.het)||/\[N\+\]/.test(genericKey(rows[0]))&&!/\[N\+\]/.test(x)&&R[0].het>b.het&&b.n>R[0].n&&b.n<R[0].n+3)return true;
  return R.some(r=>r.bare&&r.bare===b.bare&&r.pi>b.pi+2)||R.every(r=>r.cum<b.cum)||R.every(r=>b.n>3*r.n)}
// How far, in degrees, the bonds outside the group labels are turned against each other between the regular layout and the drawn one.
function bondTurn(a,b,groups){
  try{const A=alignBlock(a,b).split('\n'),B=b.split('\n'),na=+B[3].slice(0,3),nb=+B[3].slice(3,6),xy=(l,i)=>[+l[3+i].slice(0,10),+l[3+i].slice(10,20)],inner=new Set((groups||[]).flatMap(k=>k.atoms.slice(1).map(i=>i+1)));let lo=1e9,hi=-1e9;
    if(+A[3].slice(0,3)<1)return 0;const n=+A[3].slice(0,3);
    for(const t of B.slice(4+na,4+na+nb)){const p=+t.slice(0,3),q=+t.slice(3,6);if(p>n||q>n||inner.has(p)||inner.has(q))continue;
      const [x0,y0]=xy(A,p),[x1,y1]=xy(A,q),[u0,v0]=xy(B,p),[u1,v1]=xy(B,q);let d=Math.atan2(y1-y0,x1-x0)-Math.atan2(v1-v0,u1-u0);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;d*=180/Math.PI;lo=Math.min(lo,d);hi=Math.max(hi,d)}
    return hi>lo?hi-lo:0}catch{return 0}}
// The regular layout of a row with its wedges and hashes on the same bonds as in the drawing. Null when the structure would
// change (the layout is then not used).
function wedgesAs(r,drawn){
  drawn=singleWedge(drawn);
  const part=b=>{const l=b.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);return {l,na,nb,at:4+na}},key=t=>{const a=+t.slice(0,3),b=+t.slice(3,6);return Math.min(a,b)+'-'+Math.max(a,b)};
  const R=part(r.block),D=part(drawn),want=new Map();for(let k=0;k<D.nb;k++){const t=D.l[D.at+k];if(+t.slice(9,12))want.set(key(t),t)}
  const have=new Map();for(let k=0;k<R.nb;k++){const t=R.l[R.at+k];if(+t.slice(9,12))have.set(key(t),t)}
  const one=(x,y)=>[...x].every(([k,t])=>y.has(k)&&y.get(k).slice(0,12)===t.slice(0,12));
  if(one(want,have)&&one(have,want)||D.na!==R.na)return r.block;
  for(let k=0;k<R.nb;k++){const t=R.l[R.at+k],w=want.get(key(t));R.l[R.at+k]=w?w.slice(0,6)+t.slice(6,9)+w.slice(9,12)+t.slice(12):t.slice(0,9)+'  0'+t.slice(12)}
  const b=R.l.join('\n');return sameMol(r.rd,b,r.core)?b:null}
// The brackets of the drawing for a row laid on it (see bracketsOn). One CH2 of a chain with a number keeps the choice to write it out
// (with the salt of the row).
function drawnBrackets(r,pose,traced){
  let m,x;try{m=r.rd.get_mol(r.block);const info=JSON.parse(m.get_json()).molecules[0],b=bracketsOn(info,pose.drawnAt,traced);if(!b)return null;
    const k=b.atoms[0],A=info.atoms[k];b.checked=true;b.seen=r.style.bracket?.seen||[];
    if(!b.also.length&&b.numeric&&b.atoms.length===1&&(A.z??6)===6&&!A.chg&&A.impHs===2){
      const l=r.block.split('\n'),row=l[4+k].padEnd(69);l[4+k]=row.slice(0,60)+' 99'+row.slice(63);x=r.rd.get_mol(l.join('\n'));const s=x?.get_smiles()||'';
      if(s.split('[CH2:99]').length===2)b.expanded=s.replace('[CH2:99]','C'.repeat(+b.label))+saltKey(r)}
    return b}catch{return null}finally{m?.delete();x?.delete()}}
// Places of a layout where atoms nearly meet, bonds are far too short or long, or bonds cross
function looseFaults(g){
  const p=g.points,unit=g.bonds.reduce((s,[a,b])=>s+length2d(p[a],p[b]),0)/Math.max(1,g.bonds.length),side=(a,b,x)=>(b[0]-a[0])*(x[1]-a[1])-(b[1]-a[1])*(x[0]-a[0]);let n=0;
  for(let i=0;i<p.length;i++)for(let j=0;j<i;j++)if(length2d(p[i],p[j])<.5*unit)n++;
  g.bonds.forEach(([a,b],i)=>{const l=length2d(p[a],p[b]);if(l<unit*.55||l>unit*1.6)n++;for(let j=0;j<i;j++){const [c,d]=g.bonds[j];if(a===c||a===d||b===c||b===d)continue;if(side(p[a],p[b],p[c])*side(p[a],p[b],p[d])<0&&side(p[c],p[d],p[a])*side(p[c],p[d],p[b])<0)n++}});
  return n}
// A candidate that cannot be laid over the drawing still follows it where it can: the largest part of it that has the same
// atoms and bonds as the traced lines and letters is put on their places, and the rest is laid out beside it in the regular way.
// The structure is unchanged; the row stays marked as not matched. Null when too little agrees or the result is not clean.
function looseBlock(r,t,limit=350){
  if(!t?.graph||typeof cleanGraph!=='function')return null;
  const t0=performance.now(),g=parseBlock(r.block),n=g.types.length;if(n<5||n>120)return null;
  const G=skeletonOf(t);
  const L=G.L,nodes=G.nodes,live=nodes.map((_,i)=>i).filter(i=>G.alive[i]&&G.adj[i].size);if(!(L>0)||live.length<5)return null;
  const heavy=g.types.map(e=>e!=='H'),nh=heavy.filter(Boolean).length;
  // what a node may be: a corner is a carbon, a letter the element it writes (of a group, any of its elements)
  const els=nodes.map(nd=>{if(nd.kind!=='label')return null;let f=null;try{f=labelFormula(nd.text||'')}catch{}return f?f.filter(e=>e!=='H'):[]});
  const fits=(a,i)=>heavy[a]&&(els[i]?els[i].includes(g.types[a])&&(els[i].length===1||g.types[a]!=='C'||!els[i].some(e=>e!=='C')):g.types[a]==='C');
  const nadj=i=>[...G.adj[i]].filter(j=>G.alive[j]);
  let best=new Map(),steps=0;
  const search=(a0,i0)=>{
    const order=[a0],seen=new Set([a0]);for(let k=0;k<order.length;k++)for(const b of g.adj[order[k]])if(!seen.has(b)&&heavy[b]){seen.add(b);order.push(b)}
    const f=new Map([[a0,i0]]),inv=new Map([[i0,a0]]);let stop=steps+4000;
    const go=k=>{
      if(f.size>best.size)best=new Map(f);
      if(k>=order.length||steps++>stop||f.size+order.length-k<=best.size)return;
      const a=order[k],ps=g.adj[a].filter(b=>f.has(b));
      if(ps.length)for(const j of nadj(f.get(ps[0]))){
        if(inv.has(j)||!fits(a,j))continue;
        // the same bonds among the atoms placed so far, in the structure and in the drawing
        if(!ps.every(b=>G.adj[j].has(f.get(b)))||nadj(j).some(u=>inv.has(u)&&!g.adj[a].includes(inv.get(u))))continue;
        f.set(a,j);inv.set(j,a);go(k+1);f.delete(a);inv.delete(j);if(steps>stop)return}
      go(k+1)};
    go(1)};
  // from the atoms with the most bonds and from the letters, on every place they may have
  const deg=a=>g.adj[a].filter(b=>heavy[b]).length,starts=[...Array(n).keys()].filter(a=>heavy[a]).sort((a,b)=>deg(b)-deg(a)||(g.types[b]!=='C')-(g.types[a]!=='C')).slice(0,3);
  for(const a of starts){for(const i of live){if(!fits(a,i)||G.adj[i].size<Math.min(deg(a),2))continue;search(a,i);if(performance.now()-t0>limit)break}
    if(best.size===nh||performance.now()-t0>limit)break}
  // a ring is placed whole or not at all (a part of it on the drawn places would bend the rest)
  const rings=[];g.bonds.forEach(([a,b])=>{const prev=new Map([[a,-1]]),q=[a];for(let k=0;k<q.length&&!prev.has(b);k++)for(const y of g.adj[q[k]])if(!prev.has(y)&&!(q[k]===a&&y===b)){prev.set(y,q[k]);q.push(y)}
    if(prev.has(b)){const ring=[];for(let x=b;x>=0;x=prev.get(x))ring.push(x);rings.push(ring)}});
  const whole=rings.filter(x=>x.every(a=>best.has(a))),inWhole=new Set(whole.flat()),inPart=new Set(rings.filter(x=>!x.every(a=>best.has(a))).flat());
  for(const a of [...best.keys()])if(inPart.has(a)&&!inWhole.has(a))best.delete(a);
  // (what is left in one piece: the largest)
  {const seen=new Set();let top=[];for(const a of best.keys()){if(seen.has(a))continue;const q=[a];seen.add(a);for(const x of q)for(const y of g.adj[x])if(best.has(y)&&!seen.has(y)){seen.add(y);q.push(y)}if(q.length>top.length)top=q}
    for(const a of [...best.keys()])if(!top.includes(a))best.delete(a)}
  if(best.size<Math.max(5,.3*nh))return {why:'few '+best.size+'/'+nh};
  // all that agrees; when that gives no clean result, its rings alone, then its largest ring system (the rest is laid out from there)
  const part=set=>{const seen=new Set();let top=[];for(const a of set){if(seen.has(a))continue;const q=[a];seen.add(a);for(const x of q)for(const y of g.adj[x])if(set.has(y)&&!seen.has(y)){seen.add(y);q.push(y)}if(q.length>top.length)top=q}return new Set(top)};
  const ringBond=new Set(whole.flatMap(x=>x.map((a,i)=>[a,x[(i+1)%x.length]].sort((p,q)=>p-q).join()))),inRing=new Set([...best.keys()].filter(a=>inWhole.has(a)));
  const system=(()=>{const seen=new Set();let top=[];for(const a of inRing){if(seen.has(a))continue;const q=[a];seen.add(a);for(const x of q)for(const y of g.adj[x])if(inRing.has(y)&&!seen.has(y)&&ringBond.has([x,y].sort((p,r)=>p-r).join())){seen.add(y);q.push(y)}if(q.length>top.length)top=q}return new Set(top)})();
  const tries=[...(best.size>=.5*nh?[new Set(best.keys())]:[]),part(inRing),system].filter((x,i,l)=>x.size>4&&l.findIndex(y=>y.size===x.size)===i),pad=v=>String(v).padStart(3),co=v=>v.toFixed(4).padStart(10);let why='none';
  for(const set of tries){
    // the places of the drawing in bond lengths; a letter at the end of a line stands one bond length from its neighbour
    const at=new Map();for(const a of set)at.set(a,[nodes[best.get(a)].x*1.5/L,-nodes[best.get(a)].y*1.5/L]);
    for(const a of set){const nb=g.adj[a].filter(b=>set.has(b));if(nodes[best.get(a)].kind!=='label'||nb.length!==1)continue;const p=at.get(nb[0]),q=at.get(a),d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d>1e-6)at.set(a,[p[0]+(q[0]-p[0])*1.5/d,p[1]+(q[1]-p[1])*1.5/d])}
    const ids=[...set],num=new Map(ids.map((a,k)=>[a,k+1])),tb=g.bonds.filter(([a,b])=>set.has(a)&&set.has(b));
    const tpl=['','  loose','',pad(ids.length)+pad(tb.length)+'  0  0  0  0  0  0  0  0999 V2000',...ids.map(a=>co(at.get(a)[0])+co(at.get(a)[1])+co(0)+' '+g.types[a].padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0'),
      ...tb.map(([a,b])=>pad(num.get(a))+pad(num.get(b))+'  8  0'),'M  END'].join('\n');
    let m,q,block=null;
    try{m=r.rd.get_mol(r.block);q=r.rd.get_qmol(tpl);
      if(m&&q&&m.get_num_atoms()===n&&m.generate_aligned_coords(q,JSON.stringify({useCoordGen:false,allowRGroups:false,acceptFailure:false,alignOnly:false})))block=m.get_molblock()}
    catch{}finally{m?.delete();q?.delete()}
    if(!block){why='align';continue}
    const h=parseBlock(block);if(h.types.length!==n)return null;
    {const f=looseFaults(h),f0=looseFaults(g);if(f>f0+1){why='geom '+f+' '+f0;continue}}if(crowding(h)>crowding(g)){why='crowd';continue}if(!sameMol(r.rd,block,r.core)){why='same';continue}
    return {block,mapped:set.size,of:nh}}
  return {why:why+' '+tries.map(x=>x.size)+'/'+nh};
}
// The loose placement is shown in place of the turned regular layout when it agrees with the ink of the drawing as it stands
// (without being turned again) better than the regular one.
function placeLoosely(r,traced,target){
  // end methyls are written as in the drawing, when it writes every one of them the same way
  {const n=r.methyls?.length||0,has=x=>(traced?.labels||[]).filter(l=>x.test(l.text||'')).length,a=has(/CH3|H3C/),b=has(/Me(?![a-z])/);if(n&&!r.style.me&&(a>=n&&!b||b>=n&&!a)){const was=r.style;try{r.style={...was,me:a?'CH3':'Me'};applyPose(r,r.base,r.degree)}catch{r.style=was;try{applyPose(r,r.base,r.degree)}catch{}}}}
  if(!target||r.mode!==0&&r.mode!==-1||r.poses[3]||r.poses[4])return;
  let L=null;try{L=looseBlock(r,traced)}catch(e){r.loose='err '+e}if(!L)return;if(L.why){r.loose=L.why;return}
  const fit=register(L.block,target),turn=Math.abs(wrapAngle(fit.angle||0)),old=r.poses[0]?.score??0;
  // (nearly all of the atoms on their drawn places: also when the letters, wider than those of the drawing, cost a little)
  if(turn>12||fit.score<.5||fit.score<old+.02&&!(L.mapped>=.8*L.of&&fit.score>old-.1)){r.loose='fit '+L.mapped+'/'+L.of+' turn '+Math.round(turn)+' score '+fit.score.toFixed(2)+' old '+old.toFixed(2);return}
  const keep={block:r.block,base:r.base,degree:r.degree};
  try{applyPose(r,L.block,0);r.poses[0]={...(r.poses[0]||{abbr:[],me:false}),block:L.block,angle:0,sourceAngle:0,score:Math.max(fit.score,.65),points:project(parseBlock(L.block).points,fit),method:'loose'};r.mode=0;r.loose=L.mapped+'/'+L.of}
  catch{try{applyPose(r,keep.base,keep.degree)}catch{}}
}
function place(work,traced,only,given){
  const target=inkMap(cleanAlignment(work,rows.some(r=>r.hcl)));
  const drawnRows=[];
  for(const r of only||rows){
    r.chairConflict=false;
    // (a structure that can be laid over the lines: its direction in the drawing is known before the regular layouts are compared with it)
    let known=null,why=null;if(traced&&!r.style.bracket)try{known=tracedPose(r,traced)?.block||null;if(!known)why=poseWhy||' '}catch{}
    matchDrawing(r,target,known);
    // Every candidate takes its best pose so that A, B and C face the same way as the original.
    r.mode=r.poses.length?0:-1;r.offset=0;
    // A pyranose drawn as a chair in the original is offered, and shown when it fits better.
    const chair=chairPose(r);
    if(chair){
      r.poses[3]=chair;
      if(chair.score>(r.poses[0]?.score??0)+.02){
        try{r.style={...r.style,plain:chair.plain};applyPose(r,chair.block,0);r.mode=3}catch{r.style={...r.style,plain:[]}}
      }
    }
    // Atom positions read from the drawing itself are used when every atom and bond is found.
    let pose=null,moved;
    // (a repeat bracket confirmed in the drawing: the positions come from the drawing with its brackets and count erased,
    // so that the atom inside sits at the bend of the chain, not where a bracket crosses it)
    let tr=traced;if(r.style.bracket?.checked&&traced)try{tr=bracketTrace(traced,+r.style.bracket.label)||traced}catch{}
    // (not looked for again when it could not be laid; after another E or Z than drawn, the regular layout may settle it)
    if(why&&why!=='p13')poseWhy=why.trim();else try{pose=tracedPose(r,tr);if(pose?.block)pose.block=singleWedge(pose.block)}catch{}
    // the brackets of the drawing, on the atoms where they stand (they replace the one named by the recognizer);
    // a structure that cannot carry them is not the drawing
    if(traced?.brk&&pose){const b=drawnBrackets(r,pose,traced);if(b)r.style={...r.style,bracket:b};else{pose=null;poseWhy='bracket'}}
    // (the + of a carbocation is drawn, and the structure has no charge)
    if(pose&&traced&&!(drawnSigns(traced)?.minus?/-\d*[:\]]/:/[+]/).test((r.smi||'')+genericKey(r))&&(carbonSign(traced)||traced.labels.some(l=>l.sign&&/C/.test(l.text)))){pose=null;poseWhy='sign'}
    // R1, R2 and R3 in each other's places (two of them on one carbon, or read in another order): numbered as in the drawing
    // (and any other names of groups, EWG and R; these all, or else the numbered ones alone)
    if(pose?.named?.size>1&&r.style.generic)for(const only of [/./,/^R[1-9]$/]){const G=r.style.generic,ks=[...pose.named.keys()].filter(k=>G.has(k)&&only.test(pose.named.get(k))),bag=f=>ks.map(f).sort().join();
      if(ks.length>1&&bag(k=>G.get(k))===bag(k=>pose.named.get(k))){if(ks.some(k=>G.get(k)!==pose.named.get(k)))r.style={...r.style,generic:new Map([...G].map(([k,v])=>[k,ks.includes(k)?pose.named.get(k):v]))};break}}
    // the number of R1 raised or lowered as in the drawing
    if(!given)raiseIndexes(r,traced);
    // how the drawing was followed (for checking): the pose, or why none was found
    // (an ion stands beside the drawing and the structure has none: something is left out)
    r.traced=pose?(pose.ghosts||pose.ions&&!genericKey(r).includes('.')?'partial':'pose'):(typeof poseWhy==='string'?poseWhy:'');
    // (what it left unsettled, for the notes, whichever layout is shown: wedges not read, stereocentres on plain lines, double bonds without their second line)
    r.open=pose?{guess:pose.guess?.length||0,undrawn:pose.loose?.length||0,dbl:pose.dblMiss||0}:null;
    // Wedges drawn against the candidate at one or two centres: the structure as drawn is put before the candidate
    // (one such row, from the first candidate that gives it; not for a structure given as SMILES, which keeps its configuration).
    if(pose?.core&&pose.core!==r.core){
      const r2={...r,core:pose.core,poses:[],note:r.note,drawnStereo:pose.drawnStereo.length,alt:r,chairConflict:false};r2.poses[4]=pose;
      if(!given&&!drawnRows.length&&!rows.some(x=>x.core===pose.core&&saltKey(x)===saltKey(r)))try{r2.style={...r.style,plain:pose.plain,bold:pose.bold,wavy:pose.wavy||[],persp:pose.persp,behind:pose.behind||[],perspWarn:pose.perspWarn,guess:!!pose.guess?.length,auto:pose.abbr,me:'drawn',labs:pose.labs,dbl:pose.dbl,...drawnGroups(r.style,pose)};applyPose(r2,pose.block,0);r2.mode=4;r2.offset=0;drawnRows.push([r,r2])}catch{r.traced=''}
      pose=null;r.poses.length=Math.min(r.poses.length,4);
    }
    if(pose){
      r.poses[4]=pose;
      // A drawing that the regular layout already reproduces keeps the regular bond lengths and angles.
      // Its labels and double-bond lines as drawn are still used (the same atoms, nearly the same places).
      // (not when the drawing has wedges or hashes that the regular layout does not show, as at a spiro carbon drawn in perspective)
      const flags=b=>{const l=b.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);let c=0;for(let k=0;k<nb;k++)if(+l[4+na+k].slice(9,12))c++;return c};
      // (nor with a repeat bracket, whose chain is drawn as in the original with the brackets upright across it)
      // (nor when the ring's double bonds are drawn in the other Kekulé places, which the pose keeps and the regular layout does not)
      // (only the bonds both have are compared: a drawn H added to the pose is no difference)
      const orders=b=>{const l=b.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6),m=new Map();for(const t of l.slice(4+na,4+na+nb)){const a=+t.slice(0,3),c=+t.slice(3,6);m.set(Math.min(a,c)+'-'+Math.max(a,c),+t.slice(6,9))}return m};
      const sameOrders=(p,q)=>{const P=orders(p),Q=orders(q);for(const [k,v] of P)if(Q.has(k)&&Q.get(k)!==v)return false;return true};
      // (nor when bonds are drawn bold, which the regular layout does not show)
      if(r.mode>=0&&tr===traced&&!traced?.brk&&!pose.bold?.length&&shapeGap(r.block,pose.block)<.12&&bondTurn(r.block,pose.block,pose.drawnGroups)<5&&flags(pose.block)<=flags(r.block)&&sameOrders(pose.block,r.block)&&(moved=wedgesAs(r,pose.block))){const style=r.style,was=r.traced;let m,kept=true;if(r.traced!=='partial')r.traced='regular';
        const block=r.block;try{r.block=alignBlock(moved,pose.block);r.style={...r.style,me:'drawn',auto:pose.abbr,labs:pose.labs,dbl:pose.dbl,wavy:pose.wavy||[],...drawnGroups(r.style,pose)};m=r.rd.get_mol(r.block);Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}catch{r.style=style;r.block=block;r.traced=was;kept=false}finally{m?.delete()}
        // (what was read from the drawing, its raised letters, arcs and hydrogen bonds, stays with this layout when it is turned)
        if(kept){const atoms=b=>b.split('\n')[3].slice(0,3);if(r.poses[r.mode]&&atoms(r.block)===atoms(pose.block)){const {plain,persp,perspWarn,...read}=pose;r.poses[r.mode]={...r.poses[r.mode],...read,block:r.block,angle:0,method:'trace'}}pose=null}}
    }
    if(pose){
      const style=r.style;
      try{r.style={...r.style,plain:pose.plain,bold:pose.bold,wavy:pose.wavy||[],persp:pose.persp,behind:pose.behind||[],perspWarn:pose.perspWarn,guess:!!pose.guess?.length,auto:pose.abbr,me:'drawn',labs:pose.labs,dbl:pose.dbl,...drawnGroups(r.style,pose)};applyPose(r,pose.block,0);r.mode=4}catch{r.style=style;r.traced='';r.poses.length=4}
    }
    // (not laid over the drawing: as near to it as the common part allows)
    if(!pose&&!r.poses[4]&&r.traced!=='pose'&&r.traced!=='regular'&&r.traced!=='partial'&&traced)placeLoosely(r,tr,target);
    const dirs=junctionInk(r,target);
    if(dirs){
      let m;
      try{m=r.rd.get_mol(r.block);r.style={...r.style,bridge:true,hdir:dirs};Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}
      catch{r.style={...r.style,bridge:false}}finally{m?.delete()}
    }
    // otherwise (or when the original writes more H than the junction H drawn) H written beside stereocentres of the
    // original are added as atoms
    if(r.mode===0&&!(r.style.bridge&&r.added>=labelHydrogens(r,traced).length)){const style=r.style,block=r.block;r.style={...r.style,bridge:false};addDrawnH(r,traced);
      if(r.block===block)r.style=style}
  }
  for(const [r,r2] of drawnRows){const k=rows.indexOf(r);if(k<0)continue;rows.splice(k,0,r2);
    if(!only&&rows.length>3)rows.splice(rows.findLastIndex(x=>x!==r&&x!==r2),1)}
  // the letter of the candidate that the extra reading matched, after the rows that follow the drawing were inserted
  if(drawnRows.length)for(const r of rows)if(r.hitRow){const k=rows.indexOf(r.hitRow);
    r.note=k<0?'':r.note.replace(/候補 [A-C] と一致/,'候補 '+LETTERS[k]+' と一致')}
  // A chair in the original decides between candidates that differ in configuration: the one that agrees comes first.
  const agree=only?-1:rows.findIndex(r=>r.poses[4]?.chairChecked);
  if(agree>0&&rows[0].chairConflict)rows.unshift(...rows.splice(agree,1));
}
// The structure built from the drawing as a candidate: its generic groups (R1, OR) are numbered in its SMILES and keep
// their texts, as for a recognized candidate (the shared map is put back afterwards).
// Candidate r laid on the drawing, with the bond orders of the structure built from its lines (block), when these differ only by
// C=C bonds of r drawn as single lines: the SMILES, the pose with these orders and its single bonds, or null. The white on both sides of each such line is checked, so that a
// second line lost in a blurred picture is not taken for a missing one.
function fewerDoubles(r,block,t){
  if(r.hcl||r.kept?.length||r.style?.bracket)return null;
  const part=b=>{const l=b.split('\n'),na=+l[3].slice(0,3),nb=+l[3].slice(3,6);return {l,na,xy:l.slice(4,4+na).map(s=>[+s.slice(0,10),+s.slice(10,20),s.slice(31,34).trim()]),
    bonds:l.slice(4+na,4+na+nb).map(s=>[+s.slice(0,3)-1,+s.slice(3,6)-1,+s.slice(6,9)])}};
  const A=part(r.poses[4].block),B=part(block);const gen=e=>/^(R|\*)/.test(e);
  const heavy=X=>X.xy.map((p,i)=>i).filter(i=>X.xy[i][2]!=='H'),ha=heavy(A),hb=heavy(B);if(ha.length!==hb.length)return null;
  // the same atoms by their bonds and elements, the nearest first: the atoms of a group written as a label (Ph, OMe) stand
  // elsewhere in the two, and a layout evened out into regular rings no longer has the origin of the drawing
  const mid=(X,h)=>[0,1].map(c=>h.reduce((v,i)=>v+X.xy[i][c],0)/h.length),nbr=X=>{const n=X.xy.map(()=>[]);for(const [a,b] of X.bonds){n[a].push(b);n[b].push(a)}return n},na=nbr(A),nb=nbr(B);
  let to=new Map(),used=new Set(),near=new Set();
  for(const [sx,sy] of [[0,0],mid(A,ha).map((v,c)=>v-mid(B,hb)[c])]){
    const dist=(i,j)=>Math.hypot(A.xy[i][0]-B.xy[j][0]-sx,A.xy[i][1]-B.xy[j][1]-sy),same=(i,j)=>A.xy[i][2]===B.xy[j][2]||gen(A.xy[i][2])&&gen(B.xy[j][2]);
    const inA=new Set(ha),root=ha.map(i=>[Math.min(...hb.map(j=>same(i,j)?dist(i,j):9)),i]).sort((x,y)=>x[0]-y[0])[0][1],q=[root],at=new Set(q);
    for(let k=0;k<q.length;k++)for(const j of na[q[k]])if(inA.has(j)&&!at.has(j)){at.add(j);q.push(j)}
    if(q.length!==ha.length)return null;
    const m=new Map(),u=new Set();let steps=0;
    const go=k=>{if(k===q.length)return true;if(++steps>4000)return false;const i=q[k],p=na[i].filter(x=>m.has(x));
      const c=(k?nb[m.get(p[0])]:hb).filter(j=>!u.has(j)&&B.xy[j][2]!=='H'&&same(i,j)&&p.every(x=>nb[j].includes(m.get(x)))).sort((x,y)=>dist(i,x)-dist(i,y));
      for(const j of k?c:c.slice(0,1)){m.set(i,j);u.add(j);if(go(k+1))return true;m.delete(i);u.delete(j)}return false};
    if(!go(0))continue;const close=ha.filter(i=>dist(i,m.get(i))<.6);
    if(close.length>near.size){to=m;used=u;near=new Set(close)}}
  if(near.size<.6*ha.length)return null;
  const key=(a,b)=>a<b?a+','+b:b+','+a,want=new Map(B.bonds.filter(([a,b])=>used.has(a)&&used.has(b)).map(([a,b,o])=>[key(a,b),o])),inner=A.bonds.filter(([a,b])=>to.has(a)&&to.has(b));
  if(inner.length!==want.size||inner.some(([a,b])=>!want.has(key(to.get(a),to.get(b)))))return null;
  const order=([a,b])=>want.get(key(to.get(a),to.get(b))),sum=(i,f)=>inner.reduce((n,x)=>n+(x[0]===i||x[1]===i?f(x):0),0);
  // double bonds beside the place where they are drawn (as many as drawn): one carbon loses its double bond, another gains one;
  // every bond that changes is looked at in the drawing below
  const swing=[1,-1].map(k=>ha.filter(i=>sum(i,x=>x[2])-sum(i,order)===k)),moved=swing[0].length===1&&swing[1].length===1&&[...swing[0],...swing[1]].every(i=>near.has(i)&&A.xy[i][2]==='C')&&
    ha.every(i=>swing[0].includes(i)||swing[1].includes(i)||sum(i,x=>x[2])===sum(i,order))&&inner.every(x=>x[2]===order(x)||x[2]+order(x)===3);
  // the atoms that lose their double bond, in pairs joined by a single line of the drawing; no atom gains one
  const lost=ha.filter(i=>{const d=sum(i,x=>x[2])-sum(i,order);return d===1});
  const pairs=moved?inner.filter(x=>x[2]!==order(x)):inner.filter(x=>lost.includes(x[0])&&lost.includes(x[1]));
  if(!moved){if(!lost.length||lost.length>4||lost.some(i=>!near.has(i))||ha.some(i=>sum(i,x=>x[2])!==sum(i,order)&&!lost.includes(i))||lost.some(i=>A.xy[i][2]!=='C'))return null;
  if(pairs.length*2!==lost.length||new Set(pairs.flatMap(x=>[x[0],x[1]])).size!==lost.length)return null;
  // (each in a ring of six whose two other double bonds are drawn as double lines, so that such lines are seen at this size)
  const next=i=>inner.filter(x=>x[0]===i||x[1]===i).map(x=>x[0]===i?x[1]:x[0]),ringOf=(a,b)=>{let hit=null;const go=path=>{const x=path[path.length-1];if(path.length===6){if(next(x).includes(a)&&path.every((v,i)=>i<2||v!==a)){const n=path.filter((v,i)=>{const w=path[(i+1)%6],o=want.get(key(to.get(v),to.get(w)));return o===2}).length;if(n===2)hit=path}return}
    for(const y of next(x))if(!path.includes(y))go([...path,y])};go([a,b]);return hit};
  if(pairs.some(([a,b])=>!ringOf(a,b)))return null}
  const L=bondLength(t);
  for(const x of pairs){const [a,b]=x,two=order(x)===2;let seen=false;const P=i=>{const q=B.xy[to.get(i)];return [q[0]*L/1.5,-q[1]*L/1.5]},[x1,y1]=P(a),[x2,y2]=P(b),l=Math.hypot(x2-x1,y2-y1);if(l<8)return null;const ux=(x2-x1)/l,uy=(y2-y1)/l;
    for(const side of [1,-1]){let hit=0,all=0;
      for(let u=.3;u<=.701;u+=.05){all++;let off=false,ink=false;
        // out from the line: first past its own ink, then any other ink within a quarter of a bond
        for(let d=1;d<=.27*L;d++){const x=Math.round(x1+ux*l*u-side*uy*d),y=Math.round(y1+uy*l*u+side*ux*d),on=x>=0&&y>=0&&x<t.W&&y<t.H&&t.weak[y*t.W+x];if(!on)off=true;else if(off)ink=true}
        if(ink||!off)hit++}
      if(two?hit>=.8*all:hit>.2*all){if(!two)return null;seen=true}}
    if(two&&!seen)return null}
  const single=[],l=A.l.slice();A.bonds.forEach((x,k)=>{if(to.has(x[0])&&to.has(x[1])&&order(x)!==2)single.push(k);if(to.has(x[0])&&to.has(x[1]))l[4+A.na+k]=l[4+A.na+k].slice(0,6)+String(order(x)).padStart(3)+l[4+A.na+k].slice(9)});
  let m;try{m=r.rd.get_mol(l.join('\n'));if(!m||!m.is_valid())return null;const s=heavySmiles(r.rd,m);return (s.match(/@+/g)||[]).length===(r.core.match(/@+/g)||[]).length?{core:s,block:l.join('\n'),single,lost}:null}catch{return null}finally{m?.delete()}}
function convertBuilt(rd,b){const old=GENERIC;GENERIC=b.generic||new Map();try{return Object.assign(convert(rd,b.smiles,[],null,b.linked),{from:b.block},...['wavy','openStereo','clash','noEZ','unclear','radicals','isotopes','cation','plainN','givenH','oxides','letters','turnedHash','doubts'].map(k=>({[k]:b[k]})))}finally{GENERIC=old}}
// (with what the drawing leaves open, for every way a built structure becomes a candidate)
// Candidates with generic groups are compared by the texts of the groups, not by the order they were numbered in:
// the SMILES with each R atom marked by its text (as an isotope number, the same for the same text)
const GENERIC_IDS=new Map(),GENERIC_KEYS=new Map();
// (with every other component: the HCl molecules or the counterions written after the structure, so that candidates
// that differ only in them are not taken for the same structure)
function saltKey(r){const h=r.hcl;return !h?'':'.'+(typeof h==='string'?h.split('.').sort().join('.'):Array(h).fill('Cl').join('.'))}
function genericKey(r){return coreKey(r)+saltKey(r)}
function coreKey(r){
  const g=r.style?.generic;if(!/\[\*:\d+\]/.test(r.core)||!g)return r.core;
  const src=r.core.replace(/\[\*:(\d+)\]/g,(_,n)=>{const x=g.get(+n)??'?'+n;if(!GENERIC_IDS.has(x))GENERIC_IDS.set(x,GENERIC_IDS.size+1);return '['+GENERIC_IDS.get(x)+'*]'});
  if(!GENERIC_KEYS.has(src)){let m,key=src;try{m=r.rd.get_mol(src);if(m&&m.is_valid())key=m.get_smiles()}catch{}finally{m?.delete()}GENERIC_KEYS.set(src,key)}
  return GENERIC_KEYS.get(src)}
// A structure given as SMILES replaces the recognized candidates and is posed on the same image.
// (built: the structure built from the drawing, which may carry generic groups)
async function fromSmiles(built=null){
  const smi=built?built.smiles:heavyD(el('givenSmiles').value.trim());
  if(busy||panel.open||!lastWork)return;
  if(!smi||/[\s<>|{}]/.test(smi)||!built&&smi.includes('*')||smi.length>2000){status('SMILES を1つだけ入力してください。',true);return}
  lock(true);status('入力した SMILES を元の画像に揃えています。');
  try{
    const {rd}=await (ready??=start());
    const r=built?convertBuilt(rd,built):convert(rd,smi);askClose();
    rows=[r];chosen=null;resetCopy();
    el('tabs').hidden=true;
    el('message').textContent=tr('元の画像と結合の位置を照合中…');
    await new Promise(resolve=>setTimeout(resolve,16));
    place(lastWork,lastTrace,null,true);levelRow(rows[0]);show(0);
    status('入力した SMILES の構造を表示しています。');
    return true;
  }catch(e){
    status(/[ぁ-ん]/.test(e?.message)?e.message:'この SMILES は読み込めませんでした。',true);
  }finally{lock(false)}
}
el('givenGo').onclick=()=>fromSmiles();
// Experimental: the structure built from the lines and labels of the drawing alone, without the recognition model.
el('traceBuild').onclick=async()=>{
  if(busy||panel.open||!lastWork)return;
  const {rd}=await (ready??=start());
  let b=null;try{b=buildFromTrace(lastTrace,rd)}catch{}
  if(!b){status('元の画像の線と文字から構造を組み立てられませんでした。',true);return}
  el('givenSmiles').value=lightD(b.smiles);
  if(await fromSmiles(b))status('元の画像の線と文字から組み立てた構造を表示しています（試作）。');
};
// The field starts from the candidate on display so that a misread part can be corrected.
el('given').ontoggle=()=>{if(el('given').open&&!el('givenSmiles').value&&chosen)el('givenSmiles').value=chosen.smiles.split(' ')[0]};
el('givenSmiles').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();fromSmiles()}};
function download(format){
  if(!canExport())return;
  const a=document.createElement('a');
  a.download=filename+(rows.length>1?'_'+LETTERS[rows.indexOf(chosen)]:'')+'.'+format;
  a.href=URL.createObjectURL(new Blob([{mol:chosen.molExport,svg:chosen.svg,cdxml:chosen.cdxml}[format]],{type:'application/octet-stream'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
}
// The preview as drawn, at the chosen resolution (300, 600 or 1200 dpi) on white (1 pt of the drawing = dpi/72 px), with
// the resolution recorded in the file.
async function savePNG(){
  if(!canExport())return;
  const svg=chosen.svg,m=/width="([\d.]+)pt" height="([\d.]+)pt"/.exec(svg);if(!m)return;
  // (a large drawing at a high resolution is set lower, to stay within the canvas size every browser accepts: 16 million pixels)
  const want=[300,600,1200].includes(+el('dpi').value)?+el('dpi').value:600,dpi=Math.min(want,Math.floor(72*Math.sqrt(16e6/(+m[1]*+m[2])))),k=dpi/72;
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await img.decode();
  const c=document.createElement('canvas');c.width=Math.ceil(+m[1]*k);c.height=Math.ceil(+m[2]*k);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
  const png=new Uint8Array(await (await new Promise(r=>c.toBlob(r,'image/png'))).arrayBuffer());
  const a=document.createElement('a');
  a.download=filename+(rows.length>1?'_'+LETTERS[rows.indexOf(chosen)]:'')+'.png';
  a.href=URL.createObjectURL(new Blob([withDpi(png,dpi)],{type:'image/png'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
}
// A pHYs chunk after IHDR: pixels per metre on both axes.
function withDpi(png,dpi){
  const crc=b=>{let c=~0;for(const v of b){c^=v;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1}return ~c>>>0};
  const ppm=Math.round(dpi/.0254),body=new Uint8Array(13),dv=new DataView(body.buffer);
  body.set([0x70,0x48,0x59,0x73]);dv.setUint32(4,ppm);dv.setUint32(8,ppm);body[12]=1;
  const chunk=new Uint8Array(21),cv=new DataView(chunk.buffer);cv.setUint32(0,9);chunk.set(body,4);cv.setUint32(17,crc(body));
  const out=new Uint8Array(png.length+21);out.set(png.subarray(0,33));out.set(chunk,33);out.set(png.subarray(33),54);return out;
}
el('first').onclick=()=>show(0);el('second').onclick=()=>show(1);el('third').onclick=()=>show(2);
el('drop').onclick=()=>{if(!busy)el('file').click()};
el('file').onchange=e=>{const f=e.target.files[0];if(f)handle(f);e.target.value=''};
el('reset').onclick=clearAll; el('save').onclick=()=>download('cdxml'); el('png').onclick=()=>savePNG(); el('mol').onclick=()=>download('mol'); el('svg').onclick=()=>download('svg');
document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>handle(null,b.dataset.id));
// a phone has no paste key: an image copied in another app is read from the clipboard (the browser asks to allow it)
if(navigator.clipboard?.read)el('pasteBtn').hidden=false;
el('pasteBtn').onclick=async e=>{e.stopPropagation();if(busy)return;
  try{for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>t.startsWith('image/'));
      if(type){const b=await item.getType(type);handle(new File([b],'pasted.'+type.split('/')[1],{type}));return}}
    status('クリップボードに画像がありません。',true)}
  catch{status('クリップボードを読めませんでした。「画像を選択」から選んでください。',true)}};
window.addEventListener('paste',e=>{if(document.body.classList.contains('loading'))return;
  const f=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
  if(f){e.preventDefault();handle(f)}
});
window.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('over')});
window.addEventListener('dragleave',()=>document.body.classList.remove('over'));
window.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('over');if(e.dataTransfer.files[0]&&!document.body.classList.contains('loading'))handle(e.dataTransfer.files[0])});
function resetCopy(){
  el('manual').hidden=true;el('manual').value='';el('copied').textContent='';
}
// A structure drawn turned as a whole by a few degrees (at least 60% of its bonds at the same angle, up to 8 degrees, from the
// multiples of 30, with a regular six-membered ring; or an exactly mirror-symmetric one, a crown ether, whose axis is a little askew): the angle that sets it upright, else 0
function blockTilt(block,at){
  const g=parseBlock(block),P=g.points,len=(a,b)=>Math.hypot(P[a][0]-P[b][0],P[a][1]-P[b][1]);
  // (`at`: the points of the atoms in the drawing; a ring inside a label such as Ph has none and is not looked at)
  const seen=a=>!at||!!at[a];
  const even=q=>{const l=q.map((a,i)=>len(a,q[(i+1)%6])),d=[0,1,2].map(i=>len(q[i],q[i+3])),m=l.reduce((u,v)=>u+v,0)/6;return l.every(x=>Math.abs(x-m)<.03*m)&&d.every(x=>Math.abs(x-2*m)<.05*m)};
  const rings=[],walk=q=>{if(q.length===6){if(g.adj[q[5]].includes(q[0])&&even(q))rings.push(q);return}for(const x of g.adj[q[q.length-1]])if(x>q[0]&&seen(x)&&!q.includes(x))walk([...q,x])};
  P.forEach((_,a)=>{if(seen(a))walk([a])});
  const shown=g.bonds.filter(([a,b])=>seen(a)&&seen(b));if(shown.length<8)return 0;
  if(!rings.length){const V=P.map((_,a)=>a).filter(seen),mid=[0,1].map(e=>V.reduce((v,a)=>v+P[a][e],0)/V.length),L=len(...shown[0]);let turn=99;
    for(const a of V)for(const b of V){if(b<=a||g.types[a]!==g.types[b])continue;const x=P[b][0]-P[a][0],y=P[b][1]-P[a][1],l=Math.hypot(x,y),w=Math.atan2(y,x)*180/Math.PI,o=w-Math.round(w/90)*90;if(!l||Math.abs(o)>=Math.abs(turn))continue;
      if(V.every(i=>{const k=2*((P[i][0]-mid[0])*x+(P[i][1]-mid[1])*y)/l/l,u=P[i][0]-k*x,v=P[i][1]-k*y;return V.some(j=>g.types[i]===g.types[j]&&Math.hypot(P[j][0]-u,P[j][1]-v)<.02*L)}))turn=o}
    const r=Math.round(-turn*10)/10;return Math.abs(r)>=.3&&Math.abs(r)<=8?r:0}
  const off=(x,m)=>{const r=x-m;return r-Math.round(r/30)*30},angle=(a,b)=>Math.atan2(P[b][1]-P[a][1],P[b][0]-P[a][0])*180/Math.PI,A=shown.map(([a,b])=>angle(a,b));
  // the angle of the ring that most bonds follow
  let t=0,most=0;
  for(const q of rings){const e=q.map((a,i)=>angle(a,q[(i+1)%6])),m=e[0]+e.reduce((u,x)=>u+off(x,e[0]),0)/6,n=A.filter(x=>Math.abs(off(x,m))<1.5).length;if(n>most){most=n;t=-off(m,0)}}
  if(most<.6*A.length)return 0;
  const r=Math.round(t*10)/10;return Math.abs(r)>=.3&&Math.abs(r)<=8?r:0}
// (a turn of the whole like the one of the slider, which goes back to the angle of the drawing with its reset button;
// not for chairs and rings in perspective, whose directions carry meaning)
// (a picture that lies on its side was read upright: the structure is laid down again as in the picture, its letters upright)
function levelRow(r){
  r.level=0;const back=sideways?-90*sideways.way:0;
  const t=back+(r.mode===3||r.style.persp?.some(p=>!p[2])?0:blockTilt(r.block,r.mode===4?r.poses[4]?.drawnAt:null));if(!t)return;
  const base=r.base,degree=r.degree,style=r.style;try{if(back)r.style=lyingStyle(r.style,-sideways.way);applyPose(r,r.block,t);r.base=base;r.degree=wrapAngle((degree||0)+t);r.offset=r.level=t}catch{r.style=style}}
// What the drawing tells of the places around its letters, after a quarter turn (way 1: clockwise): dots, signs and marks go round with
// the structure; the H of a group finds its side anew
function lyingStyle(style,way){
  const neg=([s,d])=>s?[-s,d]:[0,1-d],spot=([h,v])=>way>0?[neg(v),h]:[v,neg(h)],go=([x,y,...z])=>way>0?[-y,x,...z]:[y,-x,...z],labs={};
  for(const [k,l] of Object.entries(style.labs||{})){const q={...l};delete q.hpos;if(l.dots)q.dots=l.dots.map(spot);if(l.dotSign)q.dotSign=spot(l.dotSign);for(const p of ['signAt','asideAt','starAt'])if(l[p])q[p]=go(l[p]);if(!/H/.test(l.t||'')||Object.keys(q).length>1)labs[k]=q}
  return {...style,...(style.labs?{labs}:{}),...(style.overall?{overall:{...style.overall,at:null}}:{})}}
function orientView(mode,offset){
  const r=chosen;if(!r||busy)return;
  const p=mode<0?{block:r.original,angle:0}:r.poses[mode];if(!p)return;
  const style=r.style;
  try{
    r.style={...r.style,plain:p.plain||[],bold:p.bold||[],wavy:p.wavy||[],persp:p.persp||[],perspWarn:!!p.perspWarn,guess:!!p.guess?.length,...(p.abbr?{auto:p.abbr}:{}),...(p.method==='trace'?{me:'drawn',labs:p.labs,dbl:p.dbl,...drawnGroups(r.style,p)}:{arcs:[],...(r.style.overall?{overall:{...r.style.overall,at:null}}:{})})};
    applyPose(r,p.block,wrapAngle(p.angle+offset));
    r.offset=offset;r.mode=mode;
    resetCopy();el('degree').textContent=offset+'°';
    renderPreview();
    el('degrees').value=offset;
  }catch(e){
    r.style=style;el('degrees').value=r.offset;el('mode').value=r.mode;
    status('構造の一致を確認できないため、直前の配置を保持しました。',true)
  }
}
el('mode').onchange=e=>orientView(+e.target.value,0);
el('degrees').oninput=e=>orientView(chosen.mode,+e.target.value);
el('cw').onclick=()=>orientView(chosen.mode,wrapAngle(chosen.offset+15));
el('ccw').onclick=()=>orientView(chosen.mode,wrapAngle(chosen.offset-15));
el('zero').onclick=()=>orientView(chosen.mode,0);
// Copies the CDXML or the SMILES on display; where the browser does not allow it, the text is shown, selected, to be copied by hand
const copyOut=async(what,done)=>{
  if(!canExport())return;
  const text=chosen[what];
  resetCopy();
  try{
    await navigator.clipboard.writeText(text);
    if(chosen?.[what]===text)el('copied').textContent=tr(done);
  }catch{
    if(chosen?.[what]!==text)return;
    const box=el('manual');box.hidden=false;box.value=text;box.focus();box.select();
    el('copied').textContent=tr('自動コピーが許可されませんでした。選択済みの文字列を Ctrl + C でコピーしてください。');
  }
};
el('copy').onclick=()=>copyOut('cdxml','CDXML をコピーしました。ChemDraw で貼り付けてください（構造にならない場合は Edit → Paste Special → MOL/CDXML Text）。');
el('copySmiles').onclick=()=>copyOut('smiles','SMILES をコピーしました。');

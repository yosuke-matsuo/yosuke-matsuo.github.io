'use strict';
const el=id=>document.getElementById(id);
// the help in the image box shows the paste keys of this computer only; on a phone or tablet, choosing an image
{const pf=navigator.userAgentData?.platform||navigator.platform||'',touch=matchMedia('(pointer:coarse)').matches&&!matchMedia('(hover:hover)').matches;
  document.documentElement.dataset.os=touch?'touch':/Mac/i.test(pf)?'mac':'win'}
let busy=false,rows=[],chosen=null,lastInput=null,lastWork=null,lastTrace=null,filename='structure',source='';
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
function clearAll(){
  rows=[];chosen=null;builtInfo=null;showAll=false;el('others').hidden=true;lastInput=lastWork=lastTrace=null;el('given').hidden=true;el('given').open=false;el('givenSmiles').value='';resetCopy();el('info').hidden=true;el('mark').checked=false;el('copy').disabled=el('adjust').hidden=el('fixBox').hidden=true;
  if(source.startsWith('blob:')) URL.revokeObjectURL(source);
  source='';
  for(const id of ['original','result','tabs','more'])el(id).hidden=true;
  for(const id of ['original','result'])el(id).removeAttribute('src');
  el('smiles').textContent='';
  el('save').disabled=el('png').disabled=el('mol').disabled=el('reset').disabled=true;
  el('notice').hidden=el('prompt').hidden=false;
  el('drop').classList.remove('filled');
  el('message').textContent=tr('ここに構造式が表示されます');
  status('');
}
// Only compare stereocentres when atom indices, bond graph and underlying SMILES agree.
function differences(){
 if(rows.length!==2||rows[0].hcl!==rows[1].hcl||rows[0].core.replaceAll('@','')!==rows[1].core.replaceAll('@',''))return [];
 try{
   const [a,b]=rows.map(r=>{
     const g=parseBlock(r.block),m=r.rd.get_mol(r.block);
     try{
       const graph=JSON.stringify([g.types,g.bonds.map(([i,j],k)=>[Math.min(i,j),Math.max(i,j),g.order[k]]).sort()]);
       return {graph,cip:new Map(JSON.parse(m.get_stereo_tags()).CIP_atoms)};
     }finally{m?.delete()}
   });
   if(a.graph!==b.graph)return [];
   return [...new Set([...a.cip.keys(),...b.cip.keys()])].filter(i=>a.cip.get(i)!==b.cip.get(i));
 }catch{return []}
}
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
 return {...(style.overall?{overall:{...style.overall,at:pose.drawnAt||null}}:{}),groups:groups.concat(extra),auto:[...new Set([...(pose.abbr||[]),...relabel])].concat(extra.map((_,i)=>base.length+i))};
}
// Metal and other two-letter element symbols read in a drawn label (ONa, Me3Sn, Cr) that the candidate does not contain:
// counterions as written in the note: "[Br-].[Br-]" → Br⁻ × 2, "F[P-](F)(F)(F)(F)F" → PF₆⁻
const ionText=ions=>{const n=new Map();for(const x of ions.split('.')){const p=polyIon(x),t=(p?.name?p.name.replace(/\d/g,d=>'₀₁₂₃₄₅₆'[d]):p?p.el+'F'+'₀₁₂₃₄₅₆'[p.n]:x.slice(1,-2))+(x.includes('+')?'⁺':'⁻');n.set(t,(n.get(t)||0)+1)}
  return [...n].map(([t,k])=>k>1?t+' × '+k:t).join('、')};
// the recognizer can leave out a counterion or a ligand, so the drawn label is named for checking
const DRAWN_ELEMENTS=/(Li|Na|K|Mg|Ca|Cs|Rb|Sr|Ba|Zn|Cu|Ag|Au|Pd|Pt|Rh|Ru|Ir|Os|Sn|Cr|Fe|Ni|Mn|Al|Se|Te|Ge|Hg|Zr|Hf|Mo|Bi|Sb|Ga)(?![a-zH])/g;// (not before H: CsH is C6H read in small print)
function missingDrawn(r){
 const labels=lastTrace?.labels||[],have=new Set((r.smiles||'').match(/[A-Z][a-z]?/g)||[]);for(const t of r.kept||[])for(const e of t.match(/[A-Z][a-z]?/g)||[])have.add(e);
 const out=[];for(const L of labels){const t=(L.text||'').replace(/Ne(?![a-z])/g,'Na');// (a noble gas is never drawn: Ne is Na read in small print)
 if(!/^[A-Za-z0-9]{1,8}$/.test(t))continue;
  for(const m of t.matchAll(DRAWN_ELEMENTS))if(!have.has(m[1])&&!out.includes(t))out.push(t)}
 return out}
function renderPreview(){
 const r=chosen,ids=differences();
 el('diff').hidden=!ids.length;
 const chair=!!r.style.plain?.length;
 const br=r.style.bracket;
 const miss=r.edited?[]:missingDrawn(r);
 // what to check comes first (in the warning colour), then what the CDXML cannot show
 const check=[],about=[],quote=a=>a.map(t=>'「'+t+'」').join('');
 if(miss.length)check.push('原図の'+quote(miss)+'が出力に含まれていません。');
 if(r.kept?.length)check.push(quote(r.kept)+'は文字のまま出力します。');
 if(br&&!br.checked)check.push('括弧の位置と'+(br.numeric?'数':'添字')+'を原図と確認してください。');
 if(r.unexpanded)check.push('展開した鎖の長さを原図と確認してください。');
 if(typeof r.hcl==='string')about.push('対イオン '+ionText(r.hcl)+' を含みます。');else if(r.hcl)about.push('HCl × '+r.hcl+' を含みます。');
 if(chair||r.mode===4&&r.style.perspWarn)about.push('この図の立体配置の一部は、ChemDraw では立体配置として読まれません。MOL には正しく含まれます。');
 el('saltNote').textContent=tr(check.concat(about).join(''));el('info').hidden=!check.length&&!about.length;el('info').classList.toggle('warn',!!check.length);
 el('expandLabel').hidden=!(br?.numeric&&br.expanded||r.unexpanded);el('expand').checked=!!r.unexpanded;
 el('meLabel').hidden=!r.hasMe;el('abLabel').hidden=!r.abbrs;el('abbr').value=r.style.abbr||'';el('bridgeLabel').hidden=!r.bridges;
 el('me').value=r.style.me||'';el('bridge').checked=!!r.style.bridge;
 el('bridgeCount').textContent=tr(r.style.bridge&&r.bridges?(r.added+' / '+r.bridges+' か所を反映'):'');

 const svg=ids.length&&el('mark').checked?acsPreview(r.cdxml,ids):r.svg;
 el('result').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 zoomPreview();
}
function show(i){
  chosen=rows[i];
  resetCopy();el('copy').disabled=false;el('adjust').hidden=el('fixBox').hidden=false;
  el('mode').options[0].disabled=!chosen.poses[0];
  el('mode').options[1].disabled=!chosen.poses[1];
  el('mode').options[3].hidden=!chosen.poses[2];
  el('mode').options[4].hidden=!chosen.poses[3];
  el('mode').options[5].hidden=!chosen.poses[4];
  el('compare').disabled=!chosen.target;
  el('mode').options[0].textContent=tr(chosen.poses[0]&&chosen.poses[0].score<.65?'元画像に合わせる（推定困難）':'元画像に合わせる');
  el('mode').value=String(chosen.mode);
  // The layout choice is shown only when matching the original is weak.
  el('modeBox').hidden=!!chosen.poses[0]&&chosen.poses[0].score>=.65&&chosen.mode!==-1&&!chosen.poses[3]&&!chosen.poses[4];
  el('degrees').value=chosen.offset;el('degree').textContent=chosen.offset+'°';
  renderPreview();
  el('result').hidden=false;
  el('notice').hidden=true;
  el('smiles').textContent=chosen.smiles;
  el('more').hidden=false;
  el('save').disabled=el('png').disabled=el('mol').disabled=false;
  const seen=shownRows();el('tabs').hidden=seen.length<2;el('others').hidden=seen.length===rows.length;
  ['first','second','third'].forEach((id,k)=>{
    el(id).hidden=k>=rows.length||!seen.includes(rows[k]);
    el(id).setAttribute('aria-pressed',String(k===i));
    el(id).textContent=tr('候補 '+LETTERS[k]+(rows[k]?.edited?'（修正）':''));
  });
  // one short line, only when there is something to decide; why A is A stays in the tooltip
  if(rows.length>1){
    const names='候補 '+seen.map(r=>LETTERS[rows.indexOf(r)]).join('・');
    status(!fits(rows[0])?'原図の線と照合できませんでした。候補を見比べ、どれも違うときは原図に重ねて修正するか、切り抜き直してください。':
      seen.length>1?names+' を原図と比べて選んでください。':rows[0].asBuilt||rows[0].poses[4].whole?'':'原図に、結果に含まれない線や文字があります。見比べてください。',true);el('status').title=chosen.note||'';
  }
  // a structure corrected in the overlay (edit.js) says so whenever it is on display
  if(chosen.edited)status('画面で修正した構造を表示しています。');
}
// Colored annotations (NOE arrows, highlights) can be whitened before reading. Black structures are kept.
async function decolor(img){
  const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
  const d=ctx.getImageData(0,0,c.width,c.height),a=d.data;
  for(let i=0;i<a.length;i+=4){const mx=Math.max(a[i],a[i+1],a[i+2]),mn=Math.min(a[i],a[i+1],a[i+2]);if(mx-mn>50)a[i]=a[i+1]=a[i+2]=255}
  ctx.putImageData(d,0,0);
  const out=new Image();out.src=c.toDataURL('image/png');await out.decode();return out;
}
// A coloured outline drawn around part of a structure (an ellipse or a box marking a group) is no part of it: such a
// stroke, large, thin and running along an ellipse or a rectangle, is removed before reading; coloured atoms, bonds and
// arrows stay (all colour is removed only when the option is chosen)
async function dropOutlines(img){
  const W=img.naturalWidth,H=img.naturalHeight;if(!W||!H||W*H>4e6)return img;
  const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.drawImage(img,0,0);
  const d=ctx.getImageData(0,0,W,H),a=d.data,sat=i=>Math.max(a[i*4],a[i*4+1],a[i*4+2])-Math.min(a[i*4],a[i*4+1],a[i*4+2]);
  // a pale filled patch behind the structure (a highlight): pale colour over a large area is turned white; strong colours
  // (atoms, bonds) are not pale
  let paleHit=null;{const pale=i=>sat(i)>30&&Math.min(a[i*4],a[i*4+1],a[i*4+2])>110,lab=new Int32Array(W*H);let n=0;
    for(let s=0;s<W*H;s++){if(lab[s]||!pale(s))continue;n++;const st=[s],px=[];lab[s]=n;
      while(st.length){const i=st.pop();px.push(i);const x=i%W,y=(i-x)/W;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(!lab[j]&&pale(j)){lab[j]=n;st.push(j)}}}
      if(px.length>.05*W*H){let r=0,g=0,b=0;for(const i of px){r+=a[i*4];g+=a[i*4+1];b+=a[i*4+2]}paleHit=paleHit||[];paleHit.push([r/px.length,g/px.length,b/px.length]);for(const i of px)a[i*4]=a[i*4+1]=a[i*4+2]=255}}
    // the same pale colour cut apart by the bonds (inside the rings)
    if(paleHit)for(let i=0;i<W*H;i++)if(pale(i)&&paleHit.some(([r,g,b])=>Math.abs(a[i*4]-r)+Math.abs(a[i*4+1]-g)+Math.abs(a[i*4+2]-b)<60))a[i*4]=a[i*4+1]=a[i*4+2]=255}
  const col=new Uint8Array(W*H);let any=0;for(let i=0;i<W*H;i++)if(sat(i)>50){col[i]=1;any=1}
  if(!any&&!paleHit)return img;
  // pieces cut apart where black bonds cross the outline are joined (a few pixels)
  const r=Math.max(2,Math.round(Math.max(W,H)/150)),lab=new Int32Array(W*H),big=Math.max(W,H);let n=0,hit=0;
  for(let s=0;s<W*H;s++){if(!col[s]||lab[s])continue;n++;const st=[s],px=[];lab[s]=n;
    while(st.length){const i=st.pop();px.push(i);const x=i%W,y=(i-x)/W;
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(col[j]&&!lab[j]){lab[j]=n;st.push(j)}}}
    let x0=W,y0=H,x1=0,y1=0;for(const i of px){const x=i%W,y=(i-x)/W;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
    const w=x1-x0+1,h=y1-y0+1;if(Math.max(w,h)<.2*big||Math.min(w,h)<.08*big||px.length>.15*w*h)continue;
    // an ellipse at any tilt: its axes from the spread of the stroke (a point on an ellipse of semi-axis a spreads a²/2)
    let mx=0,my=0;for(const i of px){mx+=i%W;my+=(i-i%W)/W}mx/=px.length;my/=px.length;
    let sxx=0,syy=0,sxy=0;for(const i of px){const x=i%W-mx,y=(i-i%W)/W-my;sxx+=x*x;syy+=y*y;sxy+=x*y}sxx/=px.length;syy/=px.length;sxy/=px.length;
    const th=.5*Math.atan2(2*sxy,sxx-syy),tr=(sxx+syy)/2,df=Math.sqrt(((sxx-syy)/2)**2+sxy*sxy),A=Math.sqrt(2*(tr+df)),B=Math.sqrt(2*Math.max(tr-df,1e-6));
    const ct=Math.cos(th),sn=Math.sin(th),band=Math.max(.08,2*r/Math.min(A,B));let ell=0;const arc=new Uint8Array(36);
    for(const i of px){const x=i%W,y=(i-x)/W,u=(x-mx)*ct+(y-my)*sn,v=-(x-mx)*sn+(y-my)*ct,e=Math.hypot(u/A,v/B);if(Math.abs(e-1)<band){ell++;arc[Math.min(35,Math.floor((Math.atan2(v/B,u/A)+Math.PI)/(2*Math.PI)*36))]=1}}
    // closed (or nearly: 300 degrees), and drawn around black ink: a coloured ring of the structure holds nothing
    if(ell<.8*px.length||arc.reduce((p,q)=>p+q,0)<26)continue;
    let inside=0;for(let y=Math.max(0,Math.floor(my-A));y<=Math.min(H-1,my+A);y++)for(let x=Math.max(0,Math.floor(mx-A));x<=Math.min(W-1,mx+A);x++){
      const u=(x-mx)*ct+(y-my)*sn,v=-(x-mx)*sn+(y-my)*ct;if(Math.hypot(u/A,v/B)>.85)continue;const j=y*W+x;if(sat(j)<40&&Math.min(a[j*4],a[j*4+1],a[j*4+2])<110)inside++}
    if(inside<.01*Math.PI*A*B)continue;
    // the outline and its pale coloured edge
    hit++;for(const i of px){const x=i%W,y=(i-x)/W;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;
      if(sat(j)>15&&(col[j]||Math.hypot(dx,dy)<=r))a[j*4]=a[j*4+1]=a[j*4+2]=255}}}
  if(!hit&&!paleHit)return img;
  ctx.putImageData(d,0,0);const out=new Image();out.src=c.toDataURL('image/png');await out.decode();return out;
}
el('nocolor').onchange=()=>{if(lastInput&&!busy&&!panel.open)handle(...lastInput)};
async function handle(file,label){
  if(busy||panel.open)return;
  clearAll();
  if(file && (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>24*1024*1024)){
    status('24 MB 以下の PNG、JPEG、WebP、GIF 画像を選択してください。',true);el('reset').disabled=false;return;
  }
  lock(true);status('構造式を読み取っています。');
  el('message').textContent=tr(ready?'画像を解析中…':'認識モデルを準備中…');
  try{
    source=file?URL.createObjectURL(file):samples[label];
    filename=(file?.name||'sample-'+label).replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_ぁ-んァ-ヶ一-龠-]/g,'_').slice(0,70)||'structure';
    const img=el('original');img.src=source;
    try{await img.decode()}catch{fail('この画像を開けませんでした。別の画像を選んでください。')}
    if(img.naturalWidth*img.naturalHeight>32e6)fail('画像が大きすぎます。構造式を1つだけ切り抜いてください。');
    img.hidden=false;el('prompt').hidden=true; el('drop').classList.add('filled');el('drop').classList.toggle('demo',!file);
    lastInput=[file,label];
    const work=lastWork=el('nocolor').checked?await decolor(img):await dropOutlines(img);
    el('given').hidden=false;el('givenSmiles').value='';
    let misses=0,err;
    // the drawing is read first: NC and CN labels joined at N make the nitriles of the candidates isocyanides
    const readTrace=(zoom,even)=>{try{return readBrackets(readLabels(traceImage(work,zoom,even)))}catch{return null}};
    lastTrace=readTrace(1);
    try{const c=cyanoLabels(lastTrace);ISO_HINT=c.nitrile?0:c.iso}catch{ISO_HINT=0}
    const add=r=>{if(!rows.some(m=>m.smiles===r.smiles))rows.push(r)};
    for(const [i,pic] of [work,square(work)].entries()){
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
        if(rows.length===3){note='3通りの読み取りがすべて異なりました。切り抜き直すことをお勧めします。3候補では立体配置の違いを表示しません。';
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
    el('message').textContent=tr('原図の原子の位置を読み取り中…');
    await new Promise(resolve=>setTimeout(resolve,16));
    // A second, independent reading: the structure built from the lines and letters of the drawing alone.
    // It exists only when every mark beside the structure is accounted for (buildFromTrace).
    let built=null;
    if(BUILT_AUTO)try{const {rd}=await ready;let b=buildFromTrace(lastTrace,rd);
      if(b&&lettersSwapped(rd,b.smiles,rows))b=null;
      // (nothing built: the drawing is looked at once more, larger, for letters too small to be read)
      for(const zoom of b?[]:[1.6,2.2]){const t=readTrace(zoom);if(!t)continue;const c=buildFromTrace(t,rd);if(c&&!lostInk(lastTrace,t)&&!lettersMissed(c.smiles,rows)){lastTrace=t;b=c;break}}
      // (lines that fade with their depth: read once more with all of them equally dark)
      if(!b&&fadedLines(lastTrace))for(const zoom of [1.6,2.2]){const t=readTrace(zoom,true);if(!t)continue;const c=buildFromTrace(t,rd);if(c&&!lostInk(lastTrace,t)&&!lettersMissed(c.smiles,rows)){lastTrace=t;b=c;break}}
      if(b){lastTrace.built=b;built=convertBuilt(rd,b);built.from=b.block;built.wavy=b.wavy;built.radicals=b.radicals}}catch{}
    ISO_HINT=0;
    if(!rows.length&&!built)throw err;
    const same=built?rows.findIndex(r=>genericKey(r)===genericKey(built)):-1,alone=built&&!rows.length;
    // the skeleton without stereo marks, written again by RDKit ([C@H] stripped to [CH] is not C)
    // the same atoms joined the same way, whatever the elements and bond orders, and the same formula
    // (more: y has further double bonds, two hydrogens fewer for each)
    const sameSkeleton=(x,y,more=false)=>{const rd=built.rd,canon=z=>{let m;try{m=rd.get_mol(z);return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}},
      mw=z=>{let m;try{m=rd.get_mol(z);return m&&m.is_valid()?JSON.parse(m.get_descriptors()).exactmw:NaN}catch{return NaN}finally{m?.delete()}},
      skel=z=>{z=canon(z);return z&&canon(z.replace(/\[[^\]]*\]/g,'C').replace(/Cl|Br/g,'C').replace(/[A-Z]/g,'C').replace(/[a-z]/g,'C').replace(/[=#@\/\\]/g,''))};
      const a=skel(x),b=skel(y);return !!a&&a===b&&canon(x)!==canon(y)&&(more?(k=>k>.5&&Math.abs(k-Math.round(k))<1e-3)((mw(x)-mw(y))/2.01565):Math.abs(mw(x)-mw(y))<1e-3)};
    const flat=x=>{const rd=built.rd;let m;try{m=rd.get_mol(x.replace(/@+/g,'').replace(/[\/\\]/g,''));return m&&m.is_valid()?m.get_smiles():x}catch{return x}finally{m?.delete()}},
      centres=x=>(x.match(/@+/g)||[]).length,moreCentres=(r,b)=>flat(genericKey(r))===flat(genericKey(b))&&centres(r.core)>centres(b.core);
    let builtNote='';
    if(alone){rows=[built];builtNote='認識モデルでは読み取れなかったため、原図の線と文字から組み立てた構造を表示しています。'}
    // the candidate that both readings give comes first
    // unless a candidate before it has the same skeleton with more stereocentres (a wedge the drawing reading missed)
    else if(same>0&&!rows.slice(0,same).some(r=>moreCentres(r,built))){rows.unshift(...rows.splice(same,1));builtNote='原図の線と文字から組み立てた構造と一致した候補を A にしました。'}
    el('message').textContent=tr('原図と結合の位置を照合中…');
    await new Promise(resolve=>setTimeout(resolve,16));
    place(work,lastTrace);
    // the candidate kept ahead for its stereocentres must also agree with the wedges drawn; otherwise the matching one comes first
    if(same>0&&!rows[0].poses[4]){const k=rows.findIndex(r=>genericKey(r)===genericKey(built));if(k>0&&rows[k].poses[4]){rows.unshift(...rows.splice(k,1));builtNote='原図の線と文字から組み立てた構造と一致した候補を A にしました。'}}
    // a candidate on the same skeleton whose configuration turns more bold lines of the drawing into wedges comes first
    if(rows.length>1&&rows[0].poses[4]){const rd=rows[0].rd,flat=x=>{let m;try{m=rd.get_mol(x.replace(/@+/g,''));return m&&m.is_valid()?m.get_smiles():x}catch{return x}finally{m?.delete()}};
      const w=r=>r.poses[4]?.wedged||0,c=x=>(x.match(/@+/g)||[]).length,f0=flat(genericKey(rows[0]));
      const k=rows.findIndex((r,i)=>i&&r.poses[4]&&w(r)>w(rows[0])&&c(r.core)>=c(rows[0].core)&&flat(genericKey(r))===f0);
      if(k>0)rows.unshift(...rows.splice(k,1))}
    // a candidate that became the built structure once laid on the drawing (its configuration set from the drawn wedges) comes first
    if(built&&same<0){const k=rows.findIndex(r=>genericKey(r)===genericKey(built));if(k>0&&rows[k].poses[4]){rows.unshift(...rows.splice(k,1));builtNote='原図の線と文字から組み立てた構造と一致した候補を A にしました。'}}
    // when A cannot be laid on the lines of the drawing, a candidate that can, made of the same atoms (a part of the structure
    // also fits, and an atom placed on a line of another one can make a wrong structure fit), comes first
    if(rows.length>1&&!rows[0].poses[4]){const rd=rows[0].rd,heavy=x=>{let m;try{m=rd.get_mol(x);if(!m||!m.is_valid())return '';const l=m.get_molblock().split('\n'),n=parseInt(l[3].slice(0,3));
        return l.slice(4,4+n).map(r=>r.slice(31,34).trim()).sort().join()}catch{return ''}finally{m?.delete()}};
      const n0=heavy(genericKey(rows[0])),k=rows.findIndex((r,i)=>i&&r.poses[4]&&n0&&heavy(genericKey(r))===n0);
      if(k>0){rows.unshift(...rows.splice(k,1));for(const r of rows)r.note=(r.note||'')+'原図の線に重なる候補を A にしました。'}}
    // still not laid on the drawing: a candidate that covers every line of it, with no atom missing, comes first
    // (other atoms than A's: A has a group the drawing does not show; not one with a label kept as text)
    if(rows.length>1&&!rows[0].poses[4]){const k=rows.findIndex((r,i)=>i&&r.poses[4]?.whole&&!r.kept?.length);
      if(k>0){rows.unshift(...rows.splice(k,1));for(const r of rows)r.note=(r.note||'')+'原図の線に重なる候補を A にしました。'}}
    // two candidates laid on the whole drawing: one with two or more fewer bonds off the drawn lines comes first (an atom
    // put on the wrong corner of a small ring leaves its bonds across the white)
    if(rows.length>1&&rows[0].poses[4]?.whole){const off=r=>r.poses[4].offInk,k=rows.findIndex((r,i)=>i&&r.poses[4]?.whole&&!r.kept?.length&&off(r)<=off(rows[0])-2);
      if(k>0)rows.unshift(...rows.splice(k,1))}
    // a later candidate lies wholly on the drawing and has the atoms and bonds built from it, while A leaves something out
    if(built&&!/@/.test(genericKey(built))&&rows.length>1&&rows[0].traced!=='pose'&&flat(genericKey(rows[0]))!==flat(genericKey(built))){
      const k=rows.findIndex((r,i)=>i>0&&r.poses[4]?.whole&&flat(genericKey(r))===flat(genericKey(built)));
      if(k>0){rows.unshift(...rows.splice(k,1));builtNote='原図の線と文字から組み立てた構造と一致した候補を A にしました。'}}
    // the dot of a radical is read from the drawing only: the structure that has it comes first
    if(built?.radicals&&same<0){rows=[built,...rows.filter(r=>r!==built)].slice(0,3);place(work,lastTrace)}
    // the built structure may be the row that follows the drawn wedges (added in place)
    if(built&&same<0&&!alone&&!rows.some(r=>genericKey(r)===genericKey(built))){
      // The readings disagree. When no recognized candidate can be laid on the drawing, the built structure comes first;
      // otherwise it is offered as one more candidate.
      // A candidate with the same atoms and bonds but more stereocentres than the built structure keeps its place: a wedge may have been missed.
      // (not when the drawing leaves the centre open with a wavy bond)
      const fewer=!built.wavy&&rows.some(r=>moreCentres(r,built));
      // (a candidate laid on the drawing with fewer atoms than the built structure leaves drawn atoms unexplained, while the
      // built structure accounts for every mark: it does not count as lying on the drawing)
      // (or one that differs from the built structure only by O, N or a halogen where that one has a bare end carbon: a letter that
      // was not read, in a small picture, leaves the line ending in nothing)
      const cut=x=>{const rd=built.rd;let m;try{m=rd.get_mol(x.replace(/@+/g,'').replace(/[\/\\]/g,''));if(!m||!m.is_valid())return null;const l=m.get_molblock().split('\n'),n=+l[3].slice(0,3),k=+l[3].slice(3,6);
        const deg=Array(n).fill(0),el=l.slice(4,4+n).map(r=>r.slice(31,34).trim());for(const r of l.slice(4+n,4+n+k)){deg[+r.slice(0,3)-1]++;deg[+r.slice(3,6)-1]++}
        const ends=el.map((e,i)=>deg[i]===1&&/^(C|O|N|F|Cl|Br|I|S)$/.test(e)),bare=el.filter((e,i)=>ends[i]&&e==='C').length;
        return {n,bare,key:l.slice(0,4+n+k).map((r,i)=>i>3&&i<4+n&&ends[i-4]?r.slice(0,31)+'F  '+r.slice(34):i>=4+n&&(ends[+r.slice(0,3)-1]||ends[+r.slice(3,6)-1])?r.slice(0,6)+'  1'+r.slice(9):r).concat('M  END').join('\n')}}catch{return null}finally{m?.delete()}},
        smi=x=>{let m;try{m=built.rd.get_mol(x);return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{m?.delete()}};
      const unread=r=>{const p=cut(genericKey(r)),q=cut(genericKey(built));if(!p||!q||p.n!==q.n||q.bare<=p.bare)return false;const a=smi(p.key);return !!a&&a===smi(q.key)};
      const atomsOf=x=>{const rd=built.rd;let m;try{m=rd.get_mol(x);return m&&m.is_valid()?parseInt(m.get_molblock().split('\n')[3].slice(0,3)):0}catch{return 0}finally{m?.delete()}};
      const nb=atomsOf(genericKey(built)),onDrawing=r=>r.poses[4]&&(r.poses[4].whole||unread(r))&&!(nb&&atomsOf(genericKey(r))<nb);
      // A lies on the drawing with the same atoms and bonds but another configuration: the wedges read from the drawing decide
      if(rows[0].poses[4]&&!fewer&&flat(genericKey(rows[0]))===flat(genericKey(built))){rows.unshift(built);rows.length=Math.min(rows.length,3);builtNote='原図のくさびから読み取った立体配置が認識モデルの候補と異なるため、原図の線と文字から組み立てた構造を候補 A にしました。'}
      else if(!fewer&&!rows.some(onDrawing)){rows.unshift(built);rows.length=Math.min(rows.length,3);builtNote='認識モデルの候補は原図の線に重ならないため、原図の線と文字から組み立てた構造を候補 A にしました。'}
      // A lies on the drawing on the same skeleton and formula, but with its double bonds or heteroatoms elsewhere (a ketone and a
      // C=C changing places): the double lines and letters read from the drawing decide
      else if(!fewer&&rows[0].poses[4]&&sameSkeleton(genericKey(rows[0]),genericKey(built))){rows.unshift(built);rows.length=Math.min(rows.length,3);builtNote='原図の二重結合と原子の位置が認識モデルの候補と異なるため、原図の線と文字から組み立てた構造を候補 A にしました。'}
      // A leaves out double bonds whose second lines are in the drawing
      else if(!fewer&&rows[0].poses[4]&&sameSkeleton(genericKey(rows[0]),genericKey(built),true)){rows.unshift(built);rows.length=Math.min(rows.length,3);builtNote='原図の二重結合と原子の位置が認識モデルの候補と異なるため、原図の線と文字から組み立てた構造を候補 A にしました。'}
      // (not when candidate A already lies on every line of the drawing: the other reading adds only a doubtful choice)
      else if(rows.length<3&&!rows[0].poses[4]){rows.push(built);builtNote='原図の線と文字から組み立てた構造を候補 '+LETTERS[rows.length-1]+' に加えました。'}
      if(rows.includes(built))place(work,lastTrace,[built]);
    }
    // a ring drawn with one double bond fewer than candidate A has there (a cyclohexadiene, recognized as a benzene ring):
    // the structure as drawn comes first, with the configuration of A
    // (as a row of its own on the placing of A: placed anew, a nearly symmetric molecule can land the other way round)
    if(built?.from&&rows[0]!==built&&rows[0].poses[4]?.whole)try{const A=rows[0],f=fewerDoubles(A,built.from,lastTrace);
      if(f){
        // (an abbreviation that holds an atom of the changed ring, Bn or Ph, no longer stands for the structure)
        const base=(A.style.groups||[]).filter(k=>!k.drawn),at=new Map(),groups=base.filter((k,i)=>!k.atoms.some(a=>f.lost.includes(a))&&(at.set(i,at.size),true)),p={...A.poses[4],abbr:(A.poses[4].abbr||[]).filter(i=>at.has(i)).map(i=>at.get(i)),drawnGroups:(A.poses[4].drawnGroups||[]).filter(k=>!k.atoms.some(a=>f.lost.includes(a)))},as={...A.style,groups},dbl={...p.dbl};for(const k of f.single)delete dbl[k];
        const r={...A,core:f.core,poses:[],hitRow:null,alt:null,groups:(A.groups||[]).filter(k=>!k.atoms.some(a=>f.lost.includes(a))),style:{...as,plain:p.plain,bold:p.bold,wavy:p.wavy||[],persp:p.persp,behind:p.behind||[],perspWarn:p.perspWarn,auto:p.abbr,me:'drawn',labs:p.labs,dbl,...drawnGroups(as,p)}};r.poses[4]={...p,block:f.block,dbl};delete r.poses[4].core;delete r.poses[4].drawnStereo;
        // (the regular layout of A with these bond orders, for the choice of layout; the drawn one when they do not fit)
        const bondsAt=l=>[4+ +l[3].slice(0,3),+l[3].slice(3,6)],pair=x=>[+x.slice(0,3),+x.slice(3,6)].sort((u,v)=>u-v).join(),F=f.block.split('\n'),O=A.original.split('\n'),[f0,fm]=bondsAt(F),[o0,om]=bondsAt(O),ord=new Map(F.slice(f0,f0+fm).map(x=>[pair(x),x.slice(6,9)]));
        for(let i=o0;i<o0+om;i++)O[i]=O[i].slice(0,6)+(ord.get(pair(O[i]))||O[i].slice(6,9))+O[i].slice(9);
        let m=null;try{m=A.rd.get_mol(O.join('\n'));r.original=m&&heavySmiles(A.rd,m)===f.core?O.join('\n'):f.block}catch{r.original=f.block}finally{m?.delete()}
        applyPose(r,f.block,0);r.mode=4;r.offset=0;
        const old=rows.findIndex(x=>genericKey(x)===genericKey(r));if(old>0)rows.splice(old,1);
        rows.unshift(r);rows.length=Math.min(rows.length,3);builtNote='原図の環の二重結合が認識モデルの候補と異なるため、原図どおりの構造を候補 A にしました。'}}catch{}
    builtInfo={built:built?built.smiles:null,same,note:builtNote};
    // a note that names a candidate by letter is dropped when the letters have moved
    if(builtNote&&rows.length>1)for(const r of rows)r.note=(rows[rows.length-1]===built?r.note||'':'')+builtNote;
    // (kept in the order that the letters follow: the ones on the drawing first)
    if(built)for(const r of rows)r.asBuilt=genericKey(r)===genericKey(built);
    if(fits(rows[0])){for(const r of rows)r.hide=!fits(r);rows.sort((a,b)=>!!a.hide-!!b.hide)}
    for(const r of rows)levelRow(r);
    show(0);
    // a single candidate: a line only when the reading is in doubt and the drawing does not confirm it
    if(rows.length===1){status((alone||misses)&&!fits(rows[0])?'読み取りが不確かです。原図と見比べてください。':'',true);el('status').title=tr(builtNote);
    }
  }catch(e){
    el('message').textContent=tr('構造を表示できませんでした');
    status(/[ぁ-ん]/.test(e?.message)?e.message:'読み込みに失敗しました。ZIP をすべて展開し、最新版の Chrome または Edge で開き直してください。',true);
    if(!rows.length&&ready)ready.catch(()=>ready=undefined);
  }finally{ISO_HINT=0;lock(false)}
}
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
function place(work,traced,only,given){
  const target=inkMap(cleanAlignment(work,rows.some(r=>r.hcl)));
  const drawnRows=[];
  for(const r of only||rows){
    r.chairConflict=false;
    matchDrawing(r,target);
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
    try{pose=tracedPose(r,tr)}catch{}
    // the brackets of the drawing, on the atoms where they stand (they replace the one named by the recognizer);
    // a structure that cannot carry them is not the drawing
    if(traced?.brk&&pose){const b=drawnBrackets(r,pose,traced);if(b)r.style={...r.style,bracket:b};else{pose=null;poseWhy='bracket'}}
    // R1, R2 and R3 in each other's places (two of them on one carbon, or read in another order): numbered as in the drawing
    if(pose?.named?.size>1&&r.style.generic){const G=r.style.generic,ks=[...pose.named.keys()].filter(k=>G.has(k)),bag=f=>ks.map(f).sort().join();
      if(ks.some(k=>G.get(k)!==pose.named.get(k))&&bag(k=>G.get(k))===bag(k=>pose.named.get(k)))r.style={...r.style,generic:new Map([...G].map(([k,v])=>[k,ks.includes(k)?pose.named.get(k):v]))}}
    // the number of R1 raised or lowered as in the drawing
    if(!given&&traced&&!r.style.raised&&/R[1-9]/.test(r.cdxml.replace(/<[^>]*>/g,''))){const style=r.style;let m=null;
      try{r.style={...style,raised:indexHeights(traced)};m=r.rd.get_mol(r.block);Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}catch{r.style=style}finally{m?.delete()}}
    // how the drawing was followed (for checking): the pose, or why none was found
    r.traced=pose?(poseGhosts?'partial':'pose'):(typeof poseWhy==='string'?poseWhy:'');
    // Wedges drawn against the candidate at one or two centres: the structure as drawn is put before the candidate
    // (one such row, from the first candidate that gives it; not for a structure given as SMILES, which keeps its configuration).
    if(pose?.core&&pose.core!==r.core){
      const r2={...r,core:pose.core,poses:[],note:r.note,drawnStereo:pose.drawnStereo.length,alt:r,chairConflict:false};r2.poses[4]=pose;
      if(!given&&!drawnRows.length&&!rows.some(x=>x.core===pose.core&&saltKey(x)===saltKey(r)))try{r2.style={...r.style,plain:pose.plain,bold:pose.bold,wavy:pose.wavy||[],persp:pose.persp,behind:pose.behind||[],perspWarn:pose.perspWarn,auto:pose.abbr,me:'drawn',labs:pose.labs,dbl:pose.dbl,...drawnGroups(r.style,pose)};applyPose(r2,pose.block,0);r2.mode=4;r2.offset=0;drawnRows.push([r,r2])}catch{}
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
      if(r.mode>=0&&tr===traced&&!traced?.brk&&!pose.bold?.length&&shapeGap(r.block,pose.block)<.12&&bondTurn(r.block,pose.block,pose.drawnGroups)<8&&flags(pose.block)<=flags(r.block)&&sameOrders(pose.block,r.block)&&(moved=wedgesAs(r,pose.block))){const style=r.style;let m;r.traced='regular';
        const block=r.block;try{r.block=alignBlock(moved,pose.block);r.style={...r.style,me:'drawn',auto:pose.abbr,labs:pose.labs,dbl:pose.dbl,wavy:pose.wavy||[],...drawnGroups(r.style,pose)};m=r.rd.get_mol(r.block);Object.assign(r,outputs(r.rd,r.block,m,r.core,r.hcl,r.style))}catch{r.style=style;r.block=block}finally{m?.delete()}
        pose=null}
    }
    if(pose){
      const style=r.style;
      try{r.style={...r.style,plain:pose.plain,bold:pose.bold,wavy:pose.wavy||[],persp:pose.persp,behind:pose.behind||[],perspWarn:pose.perspWarn,auto:pose.abbr,me:'drawn',labs:pose.labs,dbl:pose.dbl,...drawnGroups(r.style,pose)};applyPose(r,pose.block,0);r.mode=4}catch{r.style=style}
    }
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
    if(rows.length>3)rows.splice(rows.findLastIndex(x=>x!==r&&x!==r2),1)}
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
  // (cleaned on a copy: the trace is used again to build from the drawing)
  const L=cleanGraph({...t,graph:{nodes:t.graph.nodes.map(n=>({...n})),adj:t.graph.adj.map(s=>new Set(s))}}).L;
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
function convertBuilt(rd,b){const old=GENERIC;GENERIC=b.generic||new Map();try{return convert(rd,b.smiles)}finally{GENERIC=old}}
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
  const smi=built?built.smiles:el('givenSmiles').value.trim();
  if(busy||panel.open||!lastWork)return;
  if(!smi||/[\s<>|{}]/.test(smi)||!built&&smi.includes('*')||smi.length>2000){status('SMILES を1つだけ入力してください。',true);return}
  lock(true);status('入力した SMILES を原図に揃えています。');
  try{
    const {rd}=await (ready??=start());
    const r=built?convertBuilt(rd,built):convert(rd,smi);
    rows=[r];chosen=null;resetCopy();
    el('tabs').hidden=true;
    el('message').textContent=tr('原図と結合の位置を照合中…');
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
  if(!b){status('原図の線と文字から構造を組み立てられませんでした。',true);return}
  el('givenSmiles').value=b.smiles;
  if(await fromSmiles(b))status('原図の線と文字から組み立てた構造を表示しています（試作）。');
};
// The field starts from the candidate on display so that a misread part can be corrected.
el('given').ontoggle=()=>{if(el('given').open&&!el('givenSmiles').value&&chosen)el('givenSmiles').value=chosen.smiles.split(' ')[0]};
el('givenSmiles').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();fromSmiles()}};
function download(format){
  if(!canExport())return;
  const a=document.createElement('a');
  a.download=filename+(rows.length>1?'_'+LETTERS[rows.indexOf(chosen)]:'')+'.'+format;
  a.href=URL.createObjectURL(new Blob([format==='mol'?chosen.molExport:chosen.cdxml],{type:'application/octet-stream'}));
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
el('reset').onclick=clearAll; el('save').onclick=()=>download('cdxml'); el('png').onclick=()=>savePNG(); el('mol').onclick=()=>download('mol');
document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>handle(null,b.dataset.id));
// a phone has no paste key: an image copied in another app is read from the clipboard (the browser asks to allow it)
if(navigator.clipboard?.read)el('pasteBtn').hidden=false;
el('pasteBtn').onclick=async e=>{e.stopPropagation();if(busy)return;
  try{for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>t.startsWith('image/'));
      if(type){const b=await item.getType(type);handle(new File([b],'pasted.'+type.split('/')[1],{type}));return}}
    status('クリップボードに画像がありません。',true)}
  catch{status('クリップボードを読めませんでした。「画像を選択」から選んでください。',true)}};
window.addEventListener('paste',e=>{
  const f=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
  if(f){e.preventDefault();handle(f)}
});
window.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('over')});
window.addEventListener('dragleave',()=>document.body.classList.remove('over'));
window.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('over');if(e.dataTransfer.files[0])handle(e.dataTransfer.files[0])});
function resetCopy(){
  el('manual').hidden=true;el('manual').value='';el('copied').textContent='';
}
// A structure drawn turned as a whole by a few degrees (at least 60% of its bonds at the same angle, up to 8 degrees, from the
// multiples of 30, with a regular six-membered ring): the angle that sets it upright, else 0
function blockTilt(block,at){
  const g=parseBlock(block),P=g.points,len=(a,b)=>Math.hypot(P[a][0]-P[b][0],P[a][1]-P[b][1]);
  // (`at`: the points of the atoms in the drawing; a ring inside a label such as Ph has none and is not looked at)
  const seen=a=>!at||!!at[a];
  const even=q=>{const l=q.map((a,i)=>len(a,q[(i+1)%6])),d=[0,1,2].map(i=>len(q[i],q[i+3])),m=l.reduce((u,v)=>u+v,0)/6;return l.every(x=>Math.abs(x-m)<.03*m)&&d.every(x=>Math.abs(x-2*m)<.05*m)};
  const rings=[],walk=q=>{if(q.length===6){if(g.adj[q[5]].includes(q[0])&&even(q))rings.push(q);return}for(const x of g.adj[q[q.length-1]])if(x>q[0]&&seen(x)&&!q.includes(x))walk([...q,x])};
  P.forEach((_,a)=>{if(seen(a))walk([a])});
  const shown=g.bonds.filter(([a,b])=>seen(a)&&seen(b));if(shown.length<8||!rings.length)return 0;
  const off=(x,m)=>{const r=x-m;return r-Math.round(r/30)*30},angle=(a,b)=>Math.atan2(P[b][1]-P[a][1],P[b][0]-P[a][0])*180/Math.PI,A=shown.map(([a,b])=>angle(a,b));
  // the angle of the ring that most bonds follow
  let t=0,most=0;
  for(const q of rings){const e=q.map((a,i)=>angle(a,q[(i+1)%6])),m=e[0]+e.reduce((u,x)=>u+off(x,e[0]),0)/6,n=A.filter(x=>Math.abs(off(x,m))<1.5).length;if(n>most){most=n;t=-off(m,0)}}
  if(most<.6*A.length)return 0;
  const r=Math.round(t*10)/10;return Math.abs(r)>=.3&&Math.abs(r)<=8?r:0}
// (a turn of the whole like the one of the slider, which goes back to the angle of the drawing with its reset button;
// not for chairs and rings in perspective, whose directions carry meaning)
function levelRow(r){
  r.level=0;if(r.mode===3||r.style.persp?.some(p=>!p[2]))return;
  const t=blockTilt(r.block,r.mode===4?r.poses[4]?.drawnAt:null);if(!t)return;
  const base=r.base,degree=r.degree;try{applyPose(r,r.block,t);r.base=base;r.degree=wrapAngle((degree||0)+t);r.offset=r.level=t}catch{}}
function orientView(mode,offset){
  const r=chosen;if(!r||busy)return;
  const p=mode<0?{block:r.original,angle:0}:r.poses[mode];if(!p)return;
  const style=r.style;
  try{
    r.style={...r.style,plain:p.plain||[],bold:p.bold||[],wavy:p.wavy||[],persp:p.persp||[],perspWarn:!!p.perspWarn,...(p.abbr?{auto:p.abbr}:{}),...(p.method==='trace'?{me:'drawn',labs:p.labs,dbl:p.dbl,...drawnGroups(r.style,p)}:r.style.overall?{overall:{...r.style.overall,at:null}}:{})};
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
el('copy').onclick=async()=>{
  if(!canExport())return;
  const xml=chosen.cdxml;
  resetCopy();
  try{
    await navigator.clipboard.writeText(xml);
    if(chosen?.cdxml===xml)el('copied').textContent=tr('CDXML をコピーしました。ChemDraw で貼り付けてください（構造にならない場合は Edit → Paste Special → MOL/CDXML Text）。');
  }catch{
    if(chosen?.cdxml!==xml)return;
    const box=el('manual');box.hidden=false;box.value=xml;box.focus();box.select();
    el('copied').textContent=tr('自動コピーが許可されませんでした。選択済みの文字列を Ctrl + C でコピーしてください。');
  }
};

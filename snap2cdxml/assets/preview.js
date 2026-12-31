'use strict';
// Render the subset of CDXML emitted by this application in document points.
// ChemDraw has its own automatic typography and bond placement.
function acsPreview(xml,highlight=[]){
 const root=new DOMParser().parseFromString(xml,'application/xml').documentElement;
 if(root.nodeName!=='CDXML')fail('描画データを確認できませんでした。');
 const read=(e,k,f)=>e.hasAttribute(k)?Number(e.getAttribute(k)):f;
 // the colour of a node or a graphic: black, or an entry of the colour table (its first two are the paper and the ink)
 const ink=e=>{const c=root.querySelectorAll('colortable > color')[read(e,'color',3)-2];return c?'#'+['r','g','b'].map(k=>Math.round(255*read(c,k,0)).toString(16).padStart(2,'0')).join(''):'#000'};
 const width=read(root,'LineWidth',.6),bold=read(root,'BoldWidth',2),hash=read(root,'HashSpacing',2.5);
 const length=read(root,'BondLength',14.4),margin=read(root,'MarginWidth',1.6),font=read(root,'LabelSize',10);
 const gap=read(root,'BondSpacing',18)*length/100,atoms=[],nodes=new Map(),edges=[];
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const f=x=>Number(x.toFixed(3));
 const textStyle='font-family="Arial, Helvetica, Liberation Sans, sans-serif" font-weight="400"';
 const metric=document.createElement('canvas').getContext('2d');
 const tw=(s,n)=>{metric.font=n+'px Arial, Helvetica, "Liberation Sans", sans-serif';return metric.measureText(s).width};
 const at=e=>e.getAttribute('p').trim().split(/\s+/).map(Number);
 // places of the characters set as superscripts in a label (the 1 of R1)
 const raisedIn=t=>{const out=new Map();let i=0;for(const s of t?.querySelectorAll('s')||[]){for(const _ of s.textContent){const F=Number(s.getAttribute('face'));if((F&96)===64)out.set(i,(F&2)>0);i++}}return out};
 // places of the characters set in italics on the line (the t of t-Bu)
 const leanIn=t=>{const out=new Set();let i=0;for(const s of t?.querySelectorAll('s')||[]){const F=Number(s.getAttribute('face'));for(const _ of s.textContent){if(F&2&&(F&96)!==64)out.add(i);i++}}return out};
 // places of the letters set low (the n of (CH2)n)
 const lowIn=t=>{const out=new Set();let i=0;for(const s of t?.querySelectorAll('s')||[]){const F=Number(s.getAttribute('face'));for(const _ of s.textContent){if((F&96)===32)out.add(i);i++}}return out};
 // a label of two lines (NH with its H above or below) as one word that starts with the atom
 const oneLine=(s,way)=>s.includes('\n')&&/^(Above|Below)$/.test(way)?(way==='Above'?s.split('\n').reverse():s.split('\n')).join(''):s;
 // Nodes inside an abbreviation fragment are hidden behind its label.
 for(const e of root.querySelectorAll('page > fragment > n')){
  const [x,y]=at(e),t=e.querySelector(':scope > t'),label=t?.querySelector('s');
  const a={x,y,id:e.id,z:read(e,'Element',6),s:oneLine(t?.textContent||'',e.getAttribute('LabelDisplay')),ups:raisedIn(t),lean:leanIn(t),lows:lowIn(t),font:read(label||root,'size',font),right:t?.getAttribute('Justification')==='Right',frag:e.getAttribute('NodeType')==='Fragment',ecp:e.getAttribute('NodeType')==='ExternalConnectionPoint',cut:e.getAttribute('ExternalConnectionType')==='Wavy',bead:e.getAttribute('ExternalConnectionType')==='PolymerBead'||e.getAttribute('GenericNickname')==='\u25cf'?ink(e):null,stack:e.getAttribute('LabelDisplay'),line:e.getAttribute('NodeType')==='Fragment'&&/^(Above|Below)$/.test(e.getAttribute('LabelDisplay'))?(q=>e.getAttribute('LabelDisplay')==='Above'?q[q.length-1]:q[0])((t?.textContent||'').split('\n')):null,chg:read(e,'Charge',0),adj:[],i:atoms.length};
  if(a.bead)a.s='';atoms.push(a);nodes.set(a.id,a);
 }
 for(const e of root.querySelectorAll('page > fragment > b')){
  // WedgeEnd is a WedgeBegin drawn from the other atom (and WedgedHashEnd a WedgedHashBegin)
  const end=/^Wedge(dHash)?End$/.test(e.getAttribute('Display')||'');
  const a=nodes.get(e.getAttribute(end?'E':'B')),b=nodes.get(e.getAttribute(end?'B':'E'));
  if(!a||!b)fail('結合の端点を確認できませんでした。');
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<.001)fail('原子が重なっています。');
  const edge={a,b,len,margin:read(e,'MarginWidth',margin),hash:read(e,'HashSpacing',hash),u:dx/len,v:dy/len,order:/^(dative|1\.5)$/.test(e.getAttribute('Order'))?1:read(e,'Order',1),display:end?e.getAttribute('Display').replace('End','Begin'):e.getAttribute('Display'),pos:e.getAttribute('DoublePosition'),arrow:e.getAttribute('Order')==='dative',soft:e.getAttribute('Display2')==='Dash'&&read(e,'Order',1)!==2};
  edges.push(edge);a.adj.push(b);b.adj.push(a);
 }
 const elements={1:'H',5:'B',6:'C',7:'N',8:'O',9:'F',14:'Si',15:'P',16:'S',17:'Cl',34:'Se',35:'Br',53:'I'};
 const shapes=[],labels=[],marks=[];
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 function bound(x,y,w,h){left=Math.min(left,x);right=Math.max(right,x+w);top=Math.min(top,y);bottom=Math.max(bottom,y+h)}
 function labelParts(a){
  // the character set on the atom: the first one, or the last one of a label written to the left (Me, H3C, fragments)
  const key=a.frag||a.z===6&&a.s?(a.right?a.s.slice(-1):a.s[0]):elements[a.z]||a.s.replace(/\d+$/,'');
  const s=a.s,left=a.right;
  // a charge typed after the symbol (N+, C-) is set as a superscript
  const tail=a.chg||a.frag&&/^(?:[A-Z][A-Za-z0-9()]*|\[[^+-]*\])[+-]$/.test(s)?(/[+-]+$/.exec(s)?.[0]||''):'',body=tail?s.slice(0,-tail.length):s;
  // the numbers, the raised characters and the letters in italics (the t of t-Bu) are pieces of their own
  const kind=i=>a.ups?.has(i)?'u'+i:a.lows?.has(i)?'d':a.lean?.has(i)?'i':'';
  const pieces=[...body.matchAll(/[0-9]+|[^0-9]+/g)].flatMap(({0:t,index})=>{const out=[];
   for(let i=0;i<t.length;i++){const k=kind(index+i),q=out[out.length-1];if(q&&q.k===k)q[0]+=t[i];else out.push({0:t[i],index:index+i,k})}return out});
  const chunks=pieces.map(({0:t,index})=>{
   if(a.ups?.has(index)){const size=a.font*.72;if(t==='-')t='\u2212';return {t,sup:true,it:a.ups.get(index),size,w:tw(t,size)}}
   const sub=a.lows?.has(index)||/^\d+$/.test(t)&&!(index===0&&/^\d-[A-Z]/.test(body)),size=a.font*(sub?.72:1),it=!!a.lean?.has(index);
   return {t,sub,it,size,w:tw(t,size)};
  });
  if(tail){const t=tail.replace(/-/g,'\u2212'),size=a.font*.72;chunks.push({t,sup:true,size,w:tw(t,size)})}
  const w=chunks.reduce((acc,c)=>acc+c.w,0),anchor=tw(key,a.font);
  const x=a.x-(left?w-anchor/2:anchor/2);
  return {x,w,y:a.y-a.font*.37,h:a.font*(chunks.some(c=>c.sub)?.96:.74),chunks};
 }
 
 for(const a of atoms){
  bound(a.x,a.y,0,0);
  if(!a.s)continue;
  // H stacked above or below the symbol (LabelDisplay), as drawn in the original
  if(a.stack==='Above'||a.stack==='Below'){
   const sym=a.line||elements[a.z],hs=a.s.slice(sym.length),sw=tw(sym,a.font),x=a.x-sw/2,y=a.y-a.font*.37,h=a.font*.74;a.rect={x,y,w:sw,h};bound(x,y,sw,h);
   let row='<text x="'+f(x)+'" y="'+f(a.y+a.font*.35)+'" font-size="'+a.font+'">'+esc(sym)+'</text>';
   const hy=a.y+(a.stack==='Above'?-1:1)*a.font*.85,hw=tw('H',a.font),n=hs.slice(1),nw=n?tw(n,a.font*.72):0;
   // (a group, Ph2: its letters and its count)
   if(a.line){let q=x,c=0;for(const p of hs.match(/\d+|\D+/g)||[]){const d=/\d/.test(p),z=d?a.font*.72:a.font;row+='<text x="'+f(q)+'" y="'+f(hy+a.font*(d?.56:.35))+'" font-size="'+f(z)+'">'+esc(p)+'</text>';q+=tw(p,z);c+=tw(p,z)}bound(x,hy-a.font*.37,c,a.font*.96);labels.push(row);continue}
   row+='<text x="'+f(a.x-hw/2)+'" y="'+f(hy+a.font*.35)+'" font-size="'+a.font+'">H</text>';
   if(n)row+='<text x="'+f(a.x+hw/2)+'" y="'+f(hy+a.font*.56)+'" font-size="'+f(a.font*.72)+'">'+esc(n)+'</text>';
   bound(a.x-hw/2,hy-a.font*.37,hw+nw,a.font*.96);labels.push(row);continue}
  const pos=labelParts(a);
  const {x,y,w,h,chunks}=pos;a.rect={x,y,w,h};
  // (its letters, and its raised and lowered pieces, each with a room of its own: a bond is cut where it leaves those that lie on its way)
  a.rooms=[];
  bound(x,y,w,h);
  let row='',off=x;
  for(const chunk of chunks){
    row+='<text x="'+f(off)+'" y="'+f(a.y+a.font*(chunk.sub?.56:chunk.sup?-.05:.35))+'" font-size="'+chunk.size+'"'+(chunk.it?' font-style="italic"':'')+'>'+esc(chunk.t)+'</text>';
    {const q=chunk.sub?[.04,.59]:chunk.sup?[-.57,-.05]:[-.37,.37],last=a.rooms[a.rooms.length-1];if(last&&last.t===q[0])last.w+=chunk.w;else a.rooms.push({t:q[0],x:off,y:a.y+a.font*q[0],w:chunk.w,h:a.font*(q[1]-q[0])})}
    off+=chunk.w;
  }
  labels.push(row);
 }
 // the circle in an aromatic ring
 // (the circle of a ring goes over the white margins of crossing bonds, so that it stays whole)
 const ovals=[];
 for(const e of root.querySelectorAll('page > graphic[GraphicType="Oval"]')){const g=n=>e.getAttribute(n).trim().split(/\s+/).map(Number),[x,y]=g('Center3D'),[a,b]=g('MajorAxisEnd3D'),[c,d]=g('MinorAxisEnd3D');
   ovals.push('<ellipse cx="'+f(x)+'" cy="'+f(y)+'" rx="'+f(Math.hypot(a-x,b-y))+'" ry="'+f(Math.hypot(c-x,d-y))+'" transform="rotate('+f(Math.atan2(b-y,a-x)*180/Math.PI)+' '+f(x)+' '+f(y)+')" '+(/Filled/.test(e.getAttribute('OvalType')||'')?'fill="'+ink(e)+'" stroke="none"':'fill="none" stroke-width="'+width+'"')+'/>')}
 // the arcs between two atoms
 for(const e of root.querySelectorAll('page > curve')){const v=e.getAttribute('CurvePoints').trim().split(/\s+/).map(Number);if(v.length<12||v.length%6)continue;let d='M'+f(v[2])+','+f(v[3]);
   for(let i=6;i<v.length;i+=6)d+=' C'+[v[i-2],v[i-1],v[i],v[i+1],v[i+2],v[i+3]].map(f).join(',');shapes.push('<path d="'+d+'" fill="none" stroke-width="'+width+'"'+(e.getAttribute('LineType')==='Dashed'?' stroke-dasharray="'+f(2.7)+' '+f(2.7)+'"':'')+'/>');
   for(let i=2;i<v.length;i+=6)bound(v[i],v[i+1],0,0)}
 // plain lines on the page (the bracket of a charged complex)
 // a white box between a bond and the letters in front of it
 for(const e of root.querySelectorAll('page > graphic[RectangleType="Filled"]')){const [x1,y1,x2,y2]=e.getAttribute('BoundingBox').trim().split(/\s+/).map(Number);
   ovals.push('<path d="M'+f(x1)+','+f(y1)+' H'+f(x2)+' V'+f(y2)+' H'+f(x1)+' Z" fill="#fff" stroke="none"/>')}
 for(const e of root.querySelectorAll('page > graphic[GraphicType="Line"]')){const [x1,y1,x2,y2]=e.getAttribute('BoundingBox').trim().split(/\s+/).map(Number);
   shapes.push('<path d="M'+f(x1)+','+f(y1)+' L'+f(x2)+','+f(y2)+'" stroke-width="'+width+'"'+(e.getAttribute('LineType')==='Dashed'?' stroke-dasharray="'+f(1.6)+' '+f(1.6)+'" stroke-linecap="butt"':'')+'/>');bound(Math.min(x1,x2),Math.min(y1,y2),Math.abs(x1-x2),Math.abs(y1-y2))}
 for(const e of root.querySelectorAll('page > t')){
   const [x,y]=at(e);let u=x;
   // (a raised number behind the letter, R2, and a letter in italics)
   for(const s of e.querySelectorAll('s')){const F=Number(s.getAttribute('face'))||0,up=(F&96)===64,n=read(s,'size',font)*(up?.72:1);labels.push('<text x="'+f(u)+'" y="'+f(up?y-.4*font:y)+'" font-size="'+n+'"'+(F&2?' font-style="italic"':'')+'>'+esc(s.textContent)+'</text>');bound(u,y-font,tw(s.textContent,font),font);u+=tw(s.textContent,n)}
 }
 function trim(a,u,v){
  if(!a.rect)return 0;
  let far=0;
  for(const {x,y,w,h,t} of a.rooms||[a.rect]){
   const e=t===undefined||t===-.37?0:.5*margin,way=(d,lo,hi)=>Math.abs(d)<1e-6?(lo<=0&&hi>=0?[-Infinity,Infinity]:[Infinity,-Infinity]):d>0?[lo/d,hi/d]:[hi/d,lo/d];
   const [p,q]=way(u,x-e-a.x,x+w+e-a.x),[r,k]=way(v,y-e-a.y,y+h+e-a.y),out=Math.min(q,k);
   if(out>=Math.max(0,p,r))far=Math.max(far,out-e);
  }
  return far+margin;
 }
 // a slanted bond between two labels close together (S and CH3): the corners of the letters are empty, so the line may
 // reach the round outline of the letter instead of its box
 function snug(a,u,v){
  if(!a.rect||Math.abs(u)<.34||Math.abs(v)<.34)return trim(a,u,v);
  const {x,y,w,h}=a.rect,cx=Math.max(x+.36*a.font,Math.min(x+w-.36*a.font,a.x)),cy=Math.max(y+.36*a.font,Math.min(y+h-.36*a.font,a.y)),rx=Math.min(.4*a.font,u>0?x+w-cx+.04*a.font:cx-x+.04*a.font),ry=.4*a.font;
  if(rx<.3*a.font||Math.abs(a.x-cx)>.1*a.font||Math.abs(a.y-cy)>.1*a.font)return trim(a,u,v);
  return Math.min(trim(a,u,v),1/Math.hypot(u/rx,v/ry)+.7*margin);
 }
 // a bond in a ring: its ends are joined by another path
 function ringBond(a,b){const seen=new Set([a]),st=[a];while(st.length){const x=st.pop();for(const y of x.adj){if(x===a&&y===b)continue;if(y===b)return true;if(!seen.has(y)){seen.add(y);st.push(y)}}}return false}
 function innerSide({a,b,u,v}){
   const q=[[a]],seen=new Set([a]);
   for(let k=0;k<q.length;k++){
    const path=q[k],last=path[path.length-1];
    for(const z of last.adj){
     if(last===a&&z===b||seen.has(z))continue;
     if(z===b)return Math.sign(path.reduce((s,p)=>s+(p.y-a.y)*u-(p.x-a.x)*v,0));
     if(path.length<14){q.push(path.concat(z));seen.add(z)}
    }
   }
   if(a.adj.length===2&&b.adj.length===2){
    const p=a.adj.find(t=>t!==b);
    return Math.sign((p.y-a.y)*u-(p.x-a.x)*v);
   }
   return 0;
 }
 // the dots of radicals
 for(const e of root.querySelectorAll('page > fragment > graphic[SymbolType="Electron"]')){const [x,y]=e.getAttribute('BoundingBox').trim().split(/\s+/).map(Number);shapes.push('<circle cx="'+f(x)+'" cy="'+f(y)+'" r="1.1" fill="#000" stroke="none"/>');bound(x-1.2,y-1.2,2.4,2.4)}
 // a charge set beside the label as a symbol of its own
 for(const e of root.querySelectorAll('page > fragment > graphic[SymbolType="Plus"],page > fragment > graphic[SymbolType="Minus"],page > fragment > graphic[SymbolType="CirclePlus"],page > fragment > graphic[SymbolType="CircleMinus"]')){const [x,y,,y1]=e.getAttribute('BoundingBox').trim().split(/\s+/).map(Number),size=Math.abs(y1-y)||7.2,r=.27*size;
   shapes.push('<path d="M'+f(x-r)+','+f(y)+' L'+f(x+r)+','+f(y)+(/Plus$/.test(e.getAttribute('SymbolType'))?' M'+f(x)+','+f(y-r)+' L'+f(x)+','+f(y+r):'')+'" stroke-width="'+f(width*.9)+'"/>');
   if(/^Circle/.test(e.getAttribute('SymbolType')))shapes.push('<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(size/2)+'" fill="none" stroke-width="'+f(width*.9)+'"/>');bound(x-4,y-4,8,8)}
 // the lines of a bond, by how far each lies to the side of the line between its atoms
 const lines=o=>{const side=o.order!==2||o.pos==='Center'?0:o.pos==='Right'?-1:o.pos==='Left'?1:innerSide(o);return (o.order===2?side?[0,side*gap]:[-gap/2,gap/2]:o.order>2?[-gap,0,gap]:[0]).sort((p,q)=>p-q)};
 const drawn=[];
 for(const e of edges){
  const {a,b,len,u,v,display,order,hash}=e;
  // where this bond crosses one drawn before it, a white margin hides the bond behind (as ChemDraw draws crossing bonds)
  for(const o of drawn){if(o.a===a||o.a===b||o.b===a||o.b===b)continue;
   const den=u*o.v-v*o.u;if(Math.abs(den)<1e-6)continue;
   const rx=o.a.x-a.x,ry=o.a.y-a.y,s=(rx*o.v-ry*o.u)/den,t=(rx*v-ry*u)/den;
   if(s<=0||s>=len||t<=0||t>=o.len)continue;
   // (the margin runs along both lines of a double bond, and is no wider on the side where that has none; it takes in the whole width of a
   // bold bond, a wedge or a row of dashes)
   const at=lines(o).map(g=>s-g/den),half=Math.max(width/2+e.margin,/Bold|Wedge|Hash/.test(o.display||'')?.6*bold+e.margin/2:0)/Math.abs(den),x0=Math.max(0,Math.min(...at)-half),x1=Math.min(len,Math.max(...at)+half);
   const j=lines(e),mid=(j[0]+j[j.length-1])/2,wide=width+2*e.margin+j[j.length-1]-j[0],on=x=>f(a.x+u*x-v*mid)+','+f(a.y+v*x+u*mid);
   shapes.push('<path d="M'+on(x0)+' L'+on(x1)+'" stroke="#fff" stroke-linecap="butt" stroke-width="'+f(wide)+'"/>')}
  drawn.push(e);
  // two labels stacked so that they nearly touch (Ac set above its N): ChemDraw stops the line at both, so nothing of it shows
  // (side by side, as N⁺–Mes, the short line between them stays)
  // (no longer than such a short line usually is: between the two ways of cutting it)
  const left0=len-trim(a,u,v)-trim(b,-u,-v),near=a.rect&&b.rect&&left0<=3,left1=near?len-snug(a,u,v)-snug(b,-u,-v):0,part=near&&left1>left0?Math.min(1,(4.4-left0)/(left1-left0)):1;
  const cut=near?(c,x,y)=>trim(c,x,y)+(snug(c,x,y)-trim(c,x,y))*part:trim;
  if(a.rect&&b.rect&&!(near&&left1>1.5)&&(Math.abs(v)>Math.abs(u)?trim(a,u,v)+trim(b,-u,-v)>=len:len<8.4&&trim(a,u,v)+trim(b,-u,-v)>=len-1.5||Math.abs(v)<.35&&len-trim(a,u,v)-trim(b,-u,-v)+2*margin<1.6))continue; // (nor inside the letters of a group written along the chain, CO–NH)
  // (a short bond keeps some of its line: more of it is hidden where only one of its ends has letters)
  const most=len*(a.rect&&b.rect?.44:.6),start=Math.min(most,cut(a,u,v)),end=len-Math.min(most,cut(b,-u,-v));
  function pt(d,j=0){return f(a.x+u*d-v*j)+','+f(a.y+v*d+u*j)}
  function line(i,j,k,l,weight=width){
    // (a double bond of two dashed lines)
    if(order===2&&display==='Dash'&&k-i>3*hash){const num=Math.max(2,Math.round((k-i+hash)/(2*hash))),d=(k-i)/(2*num-1);for(let n=0;n<num;n++)solid(i+2*n*d,j,i+(2*n+1)*d,l,weight)}else solid(i,j,k,l,weight)}
  function solid(i,j,k,l,weight=width){
   shapes.push('<path d="M'+pt(i,j)+' L'+pt(k,l)+'" stroke-width="'+weight+'"/>');
  }
  // A bold line: at an atom it is cut along the next bond on either side, so that nothing stands out beside that bond (as ChemDraw draws it).
  // A free end and one at a letter are square; where it goes on in another bold line or meets the wide end of a wedge, the join is round
  function broad(){
    const r=bold/2,ends=[[a,start,1],[b,end,-1]].map(([n,at,way])=>{
      const next=n.s?[]:edges.filter(q=>q!==e&&(q.a===n||q.b===n)),round=next.some(q=>q.display==='Bold'||q.display==='WedgeBegin'&&q.b===n);
      if(round)shapes.push('<circle cx="'+pt(at).split(',')[0]+'" cy="'+pt(at).split(',')[1]+'" r="'+f(r)+'" fill="#000" stroke="none"/>');
      const ways=round?[]:next.map(q=>{const o=q.a===n?q.b:q.a,x=(o.x-n.x)/q.len,y=(o.y-n.y)/q.len;return {d:x*u+y*v,j:y*u-x*v}}).filter(q=>Math.abs(q.j)>.3);
      return [-1,1].map(sg=>{const own=ways.filter(q=>q.j*sg>0).sort((p,q)=>way*(q.d/Math.abs(q.j)-p.d/Math.abs(p.j)))[0]||ways[0];return at+(own?Math.max(-1.5*r,Math.min(1.5*r,own.d/own.j*sg*r)):0)})});
    shapes.push('<path fill="#000" stroke="none" d="M'+pt(ends[0][0],-r)+' L'+pt(ends[1][0],-r)+' '+pt(end)+' '+pt(ends[1][1],r)+' '+pt(ends[0][1],r)+' '+pt(start)+'Z"/>')}
  if(display==='WedgeBegin'){
    const r=bold*.59,w0=width*.34,ends=[end,end],half=[r,r];
    // the wide end is cut along the single bonds that go on from it, so that the wedge and the line meet without a gap (as ChemDraw
    // draws it): one bond gives the whole cut, two bonds on opposite sides give one half each
    const next=b.s?[]:edges.filter(q=>q!==e&&(q.a===b||q.b===b)).map(q=>{const o=q.a===b?q.b:q.a,x=(o.x-b.x)/q.len,y=(o.y-b.y)/q.len;
      return {len:q.len,d:x*u+y*v,j:y*u-x*v,ok:q.order===1&&!/^Bold/.test(q.display||'')&&!(q.display==='WedgeBegin'&&q.b===b)}});
    if(next.length&&next.length<3&&next.every(q=>q.ok&&Math.abs(q.j)>.3)&&(next.length===1||next[0].j*next[1].j<0))for(const k of [0,1]){
      const sg=k?1:-1,q=next.length===1?next[0]:next.find(q=>q.j*sg>0),g=(r-w0)/(end-start),m=q.d/q.j*sg;
      // the edge of the wedge, w0+g*(d-start) from its middle, meets the bond where d=end+m*that
      const h=(w0+g*(end-start))/(1-g*m),d=end+m*h;
      // (at a small angle it runs far along that bond, as drawn in a cage)
      if(h>0&&Math.abs(d-end)<Math.min(6*r,.8*len,d>end?.8*(q.len??len):len)){ends[k]=d;half[k]=h}}
    // (two wedges that meet with their wide ends, at the front of a small ring: each is cut where its edges meet those of the other)
    const mate=b.s?null:edges.filter(q=>q!==e&&(q.a===b||q.b===b)).filter(q=>q.order===1&&q.display==='WedgeBegin'&&q.b===b);
    if(mate?.length===1&&mate[0].b===b){const q=mate[0],L0=q.a.s?Math.min(q.len*.44,trim(q.a,q.u,q.v)):0,c=q.u*u+q.v*v,z=q.v*u-q.u*v;
      if(Math.abs(z)>.3)for(const k of [0,1]){const sg=k?1:-1,at=(w,L,st,j,d)=>{const h=w0+(r-w0)*(d-st)/(L-st);return [w.a.x+w.u*d-w.v*j*h,w.a.y+w.v*d+w.u*j*h]};
        const p0=at(e,end,start,sg,start),p1=at(e,end,start,sg,end),q0=at(q,q.len,L0,-sg,L0),q1=at(q,q.len,L0,-sg,q.len),dx=p1[0]-p0[0],dy=p1[1]-p0[1],ex=q1[0]-q0[0],ey=q1[1]-q0[1],den=dx*ey-dy*ex;if(!den)continue;
        const t=((q0[0]-p0[0])*ey-(q0[1]-p0[1])*ex)/den,x=p0[0]+dx*t-a.x,y=p0[1]+dy*t-a.y,d=x*u+y*v;if(Math.abs(d-end)<Math.min(3*r,.45*len)){ends[k]=d;half[k]=sg*(-x*v+y*u)}}}
    // (its end always takes in the atom itself, also where only one side was cut)
    shapes.push('<path fill="#000" stroke="none" d="M'+pt(start,-w0)+' L'+pt(ends[0],-half[0])+(next.length===2||(ends[0]===end)!==(ends[1]===end)?' '+pt(end,0):'')+' '+pt(ends[1],half[1])+' '+pt(start,w0)+'Z"/>');
    // (and the line it was cut along keeps its width up to the far corner, without a step at the atom)
    if(next.length===1&&ends[0]!==end&&ends[1]!==end)shapes.push('<path d="M'+pt(ends[0],-half[0])+' L'+pt(ends[1],half[1])+'" stroke-linecap="butt" stroke-width="'+width+'"/>');
  }else if(e.arrow){
    // as ChemDraw draws a dative bond: a line with a small filled head at the atom that takes the pair
    const h=Math.min(5.6,.6*(end-start));solid(start,0,end-.8*h,0);
    shapes.push('<path fill="#000" stroke="none" d="M'+pt(end,0)+' L'+pt(end-h,-.27*h)+' '+pt(end-.84*h,0)+' '+pt(end-h,.27*h)+'Z"/>');
  }else if(display==='Wavy'&&order===1){
    // as ChemDraw draws it: small half circles, about 2 pt across, on alternate sides of the bond
    const arcs=Math.max(3,Math.round((end-start)/2)),r=(end-start)/arcs/2;let d='M'+pt(start,0);
    for(let i=0;i<arcs;i++)d+=' A'+f(r)+','+f(r)+' 0 0 '+(i%2)+' '+pt(start+2*r*(i+1),0);
    shapes.push('<path d="'+d+'" stroke-width="'+width+'"/>');
  }else if(display==='Bold'&&order===1){
    broad();
  }else if(display==='Dash'&&order===1){
    // dashes of even length, one at each end
    const num=Math.max(2,Math.round((end-start+hash)/(2*hash))),l=(end-start)/(2*num-1);
    for(let i=0;i<num;i++)line(start+2*i*l,0,start+(2*i+1)*l,0,width)
  }else if(display==='Hash'&&order===1){
    // dashes of even length across the bond
    const num=Math.max(3,Math.round((end-start)/hash)),r=bold*.5,met=n=>!n.s&&edges.some(q=>q!==e&&(q.a===n||q.b===n));
    // (none right on an atom that has other bonds)
    for(let i=met(a)?1:0;i<=(met(b)?num-1:num);i++){const s=start+(end-start)*i/num;line(s,-r,s,r,width)}
  }else if(display==='WedgedHashBegin'){
    const num=Math.max(3,Math.round((end-start)/hash));
    // (where the wide ends of two hashed bonds meet, at the CH2 of a bridge, the last dash of each would cross the other's)
    const facing=!b.s&&edges.some(q=>q!==e&&q.display===display&&q.b===b);
    for(let i=1;i<=(facing?num-1:num);i++){
      const t=i/num,s=start+(end-start)*t,r=(.15+bold*.52*t);
      line(s,-r,s,r,width);
    }
  }else if(order===2&&display==='Wavy'){
    // a double bond without E or Z: its two lines cross
    line(start,-gap/2,end,gap/2,width);line(start,gap/2,end,-gap/2,width);
  }else if(order===2){
    // DoublePosition as ChemDraw draws it: Center, or the second line on the page to the left of the bond from B to E
    // (y down) for Right and to the right for Left
    const side=e.pos==='Center'?0:e.pos==='Right'?-1:e.pos==='Left'?1:innerSide(e);
    if(side){
      if(display==='Bold')broad();else line(start,0,end,0);
      // (at an end without other bonds both lines end together)
      // the second line stops where it meets the next bonds on its side, so it is shorter at a narrow angle (chairs)
      const padAt=(n,o,du,dv)=>{if(!n.adj.some(q=>q!==o))return 0;let p=gap*.68;
        for(const q of n.adj){if(q===o)continue;const dx=q.x-n.x,dy=q.y-n.y,l=Math.hypot(dx,dy);
          if(!l||side*((dy*u-dx*v))<=0)continue;const t=Math.acos(Math.max(-1,Math.min(1,(dx*du+dy*dv)/l)));
          if(t>.05)p=Math.max(p,gap/Math.tan(t/2))}
        // a wedge on that side whose wide end is at this atom: the line runs on to the wedge, as drawn (bridging C=O);
        // a double bond of a ring drawn in perspective (bold, between wedges) keeps its gap, as drawn
        if(!ringBond(n,o))for(const w of edges){if(w.display!=='WedgeBegin'||w.b!==n||w.a===o||w.order!==1)continue;
          const lx=-v*side*gap,ly=u*side*gap;if(lx*(w.a.x-n.x)+ly*(w.a.y-n.y)<=0)continue;
          const r=bold*.59,px=-w.v,py=w.u,sg=Math.sign(px*lx+py*ly)||1,cx=n.x+px*r*sg,cy=n.y+py*r*sg,ex=w.a.x-cx,ey=w.a.y-cy;
          const den=du*ey-dv*ex;if(Math.abs(den)<1e-9)continue;
          const ox=cx-n.x-lx,oy=cy-n.y-ly,m=(ox*ey-oy*ex)/den,t=(ox*dv-oy*du)/den;
          // (C=C: the line stops short of the wedge, leaving the gap)
          if(o.z===6){if(t>=0&&t<=1&&m+.6*gap>p)p=m+.6*gap}else if(t>=0&&t<=1&&m>-gap&&m<p)p=Math.max(m,-gap)}
        return Math.min(p,(end-start)*.4)};
      line(start+(a.s?0:padAt(a,b,u,v)),side*gap,end-(b.s?0:padAt(b,a,-u,-v)),side*gap);
    }else{
      // Meet the adjacent single bonds at an unlabelled carbonyl vertex.
      function join(node,other,j){
        if(node.s)return 0;
        for(const q of node.adj){
          if(q===other)continue;
          const dx=q.x-node.x,dy=q.y-node.y,t=dy*u-dx*v;
          if(j*t<=0)continue;
          const d=j*(dx*u+dy*v)/t;
          // (at a chair the next bond leaves at a narrow angle: the line runs on until it meets it, or starts where it leaves it)
          if(d>-Math.hypot(dx,dy)*.6&&Math.abs(d)<Math.max(gap,.45*len))return d;
        }
        return 0;
      }
      for(const j of [-gap/2,gap/2])line(start+join(a,b,j),j,end+join(b,a,j),j);
    }
  }else if(order===3){
    for(let o=-1;o<=1;o++)line(start,o*gap,end,o*gap);
  }else{line(start,0,end,0);
    // the dashed line along the inside of a delocalised bond: short dashes beside the bond, clear of the next bonds
    if(e.soft){const sd=e.pos==='Right'?-1:1;
      // (at a corner sharper than usual the next bond on that side comes in sooner: the dashes stop where the lines beside the two bonds meet)
      const cut=(n,o)=>n.s?0:Math.max(.75,...edges.filter(q=>q!==e&&(q.a===n||q.b===n)).map(q=>{const m=q.a===n?q.b:q.a,x=(m.x-n.x)/q.len,y=(m.y-n.y)/q.len,c=(x*(o.x-n.x)+y*(o.y-n.y))/len,j=y*u-x*v;return j*sd>.05?Math.min(3,Math.sqrt((1+c)/Math.max(.02,1-c))+.12):0}))*gap;
      const s0=start+cut(a,b),l0=end-cut(b,a)-s0,num=Math.max(2,Math.round((l0/1.7+1)/2)),l=l0/(2*num-1);
      for(let i=0;i<num;i++)line(s0+2*i*l,sd*gap,s0+(2*i+1)*l,sd*gap)}}
 }
 // an attachment point: a wavy line across the end of its bond
 for(const a of atoms){if(!a.bead&&(!a.cut||a.adj.length!==1))continue;
   // (a ball: over the end of its bond)
   if(a.bead){const r=(a.ecp?.36:.31)*length;shapes.push('<circle cx="'+f(a.x)+'" cy="'+f(a.y)+'" r="'+f(r)+'" fill="'+a.bead+'" stroke="none"/>');bound(a.x-r,a.y-r,2*r,2*r);continue}
   const o=a.adj[0],l=Math.hypot(o.x-a.x,o.y-a.y),u=-(o.y-a.y)/l,v=(o.x-a.x)/l,n=8,r=length*.9/n/2,gx=(a.x-o.x)/l*(r+width+1.3),gy=(a.y-o.y)/l*(r+width+1.3);
   const pt=d=>f(a.x+gx+u*d)+','+f(a.y+gy+v*d);let d='M'+pt(-n*r);for(let i=0;i<n;i++)d+=' A'+f(r)+','+f(r)+' 0 0 '+(i%2)+' '+pt(-n*r+2*r*(i+1));
   shapes.push('<path d="'+d+'" stroke-width="'+width+'"/>');bound(a.x-n*r,a.y-n*r,2*n*r,2*n*r)}
 // repeat brackets: each opens to the right hand of its line, from its first point to its second, as in ChemDraw (its number is a text on the page)
 for(const g of root.querySelectorAll('page > bracketedgroup')){
   for(const t of g.querySelectorAll('bracketattachment')){const gr=root.querySelector('graphic[id="'+t.getAttribute('GraphicID')+'"]');
     if(!gr)continue;const [x1,y1,x2,y2]=gr.getAttribute('BoundingBox').trim().split(/\s+/).map(Number),mx=(x1+x2)/2,my=(y1+y2)/2,gl=Math.hypot(x2-x1,y2-y1)||1,nx=(y2-y1)/gl,ny=(x1-x2)/gl,bulge=Math.min(5,.29*gl),cx=mx+nx*bulge,cy=my+ny*bulge;
     if(gr.getAttribute('BracketType')==='Square'){const e=Math.min(3,.16*gl),t=(x,y)=>f(x-nx*e)+','+f(y-ny*e);shapes.push('<path d="M'+t(x1,y1)+' L'+f(x1)+','+f(y1)+' L'+f(x2)+','+f(y2)+' L'+t(x2,y2)+'" stroke-width="'+width+'"/>');bound(Math.min(x1,x2)-3,Math.min(y1,y2),Math.abs(x1-x2)+6,Math.abs(y1-y2))}
     else shapes.push('<path d="M'+f(x1)+','+f(y1)+' Q'+f(cx)+','+f(cy)+' '+f(x2)+','+f(y2)+'" stroke-width="'+width+'"/>');bound(Math.min(x1,x2,cx),Math.min(y1,y2,cy),Math.abs(x1-x2)+5,Math.abs(y1-y2)+5);}}
 for(const i of typeof highlight==='function'?highlight(atoms):highlight){
   const a=typeof i==='object'?i:atoms[i];if(!a)continue;
   marks.push('<circle cx="'+a.x+'" cy="'+a.y+'" r="5.3" stroke="#cc6305" stroke-width=".55" fill="#ffb84c" fill-opacity=".36"/>');
   bound(a.x-6,a.y-6,12,12);
 }
 const pad=8,x=left-pad,y=top-pad,w=right-left+pad*2,h=bottom-top+pad*2;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+f(w)+'pt" height="'+f(h)+'pt" viewBox="'+[x,y,w,h].map(f).join(' ')+'">'+marks.join('')+'<g fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">'+shapes.join('')+ovals.join('')+'</g><g fill="#000" '+textStyle+'>'+labels.join('')+'</g></svg>';
}

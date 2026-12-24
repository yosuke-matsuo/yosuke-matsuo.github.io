// While the large scripts of the page load: how far they are, and an image that is pasted or dropped before they are ready.
// It is kept and read as soon as the page is ready. (This script is small and runs before them; ui.js takes the image over.)
let pendingImage=null;
{const el=id=>document.getElementById(id),bar=el('loadBar'),text=el('loadText'),big=[['data.js',30],['molparser-mobile-v2.js',45],['molparser-mobile-v2-write.js',22]];let at=3;bar.value=at;
 const loading=()=>document.body.classList.contains('loading'),name=s=>(s.src||'').split('?')[0].split('/').pop();
 // (without the second model file, the first one counts for both)
 const parts=new Map([...document.scripts].map(name).filter(x=>big.some(([n])=>n===x)).map(x=>[x,big.find(([n])=>n===x)[1]])),all=[...parts.values()].reduce((s,v)=>s+v,0)||1;
 document.addEventListener('load',e=>{const w=e.target.tagName==='SCRIPT'&&parts.get(name(e.target));if(w){at+=w*95/all;bar.value=Math.min(98,at)}},true);
 document.addEventListener('error',e=>{if(e.target.tagName!=='SCRIPT'||!loading())return;text.textContent=tr('読み込みに失敗しました。ページを再読み込みしてください。');text.classList.add('failed');bar.hidden=true;document.querySelector('#loading .spin').hidden=true},true);
 const keep=(e,f)=>{if(!loading()||!f)return;e.preventDefault();pendingImage=f;text.textContent=tr('画像を受け取りました。準備ができしだい変換します。')};
 addEventListener('paste',e=>keep(e,[...e.clipboardData.files].find(f=>f.type.startsWith('image/'))));
 addEventListener('dragover',e=>{if(loading())e.preventDefault()});addEventListener('drop',e=>{if(loading()){e.preventDefault();keep(e,e.dataTransfer.files[0])}});
 addEventListener('DOMContentLoaded',()=>{if(typeof handle!=='function'||text.classList.contains('failed'))return;bar.value=100;document.body.classList.remove('loading');if(pendingImage){const f=pendingImage;pendingImage=null;handle(f)}})}

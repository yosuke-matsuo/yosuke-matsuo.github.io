// Makes the sharing images (1200 x 630) of Snap2CDXML, HRMS Calc, Coord3D and the Gaussian guide, in Japanese and English, into images/og/.
// The page is served at http://localhost:8765/ (python3 -m http.server 8765) and the fonts are unpacked from npm:
//   npm pack @fontsource/inter@5.2.5 @fontsource/noto-sans-jp@5.2.5, then extract them into <fonts>/inter and <fonts>/noto-sans-jp
// Usage: node _dev/make_og_images.cjs <fonts> [snap2cdxml]   (with a name: only the images of that tool)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..'), F = path.resolve(process.argv[2] || '');
if (!fs.existsSync(path.join(F, 'inter')) || !fs.existsSync(path.join(F, 'noto-sans-jp'))) throw new Error('give the folder of the fonts');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
for (const [from, to] of [['coord3d/icon.svg', 'c3d.svg'], ['hrms-calc/icon.svg', 'hrms.svg'], ['images/home/gaussian.svg', 'gauss.svg']]) fs.copyFileSync(path.join(root, from), path.join(work, to));
const css = `
@import url('file://${F}/inter/400.css');
@import url('file://${F}/inter/600.css');
@import url('file://${F}/noto-sans-jp/400.css');
@import url('file://${F}/noto-sans-jp/500.css');
@import url('file://${F}/noto-sans-jp/700.css');
*{margin:0;box-sizing:border-box}
html,body{width:1200px;height:630px}
body{background:#fbfaf5;color:#24302a;font-family:Inter,"Noto Sans JP",sans-serif;position:relative;overflow:hidden}
.bar{position:absolute;left:0;top:0;width:1200px;height:12px;background:#2d5545}
.left{position:absolute;left:80px;top:84px;width:560px}
.name{display:flex;align-items:center;gap:22px}
.name img{width:76px;height:76px}
h1{white-space:nowrap;font-size:68px;font-weight:600;letter-spacing:-.5px;line-height:1}
:lang(ja) h1{font-weight:700;letter-spacing:0}
.long h1{font-size:60px}
.sub{margin-top:22px;font-size:31px;color:#2c6a54;font-weight:500;line-height:1.3}
ul{list-style:none;margin-top:38px;padding:0;border-top:1px solid #d9dfd3}
li{font-size:25px;line-height:1.35;padding:13px 0;border-bottom:1px solid #d9dfd3;color:#24302a}
.foot{position:absolute;left:80px;bottom:44px;font-size:22px;color:#5d6a62}
.panel{position:absolute;right:70px;top:84px;width:450px;height:462px;background:#fff;border:1px solid #d9dfd3;border-radius:10px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.panel img.mol{width:420px}
pre{font-family:"DejaVu Sans Mono",monospace;font-size:20px;line-height:1.55;color:#24302a;padding:0 26px;width:100%}
pre b{color:#2c6a54;font-weight:700}
.ms{text-align:center}
.ms .ion{font-size:40px;font-family:"Noto Serif","DejaVu Serif",serif}
.ms .f{margin-top:18px;font-size:34px}
.ms .mz{margin-top:30px;font-size:52px;font-weight:600;color:#2c6a54}
.ms .mz i{font-family:"DejaVu Serif",serif;font-weight:400}
.ms .note{margin-top:26px;font-size:22px;color:#5d6a62}
`;
const gin = `%chk=catechin_opt_freq.chk
<b>#p B3LYP/6-31G(d) Opt Freq</b>

catechin  Opt Freq

0 1
C  -4.273953  -0.303693  -0.688531
C  -4.360353  -1.556559  -0.095452
C  -3.212798  -2.131002   0.447241
…`;
const ms = note => `<div class="ms"><div class="ion">[M + Na]<sup>+</sup></div><div class="f">C<sub>6</sub>H<sub>12</sub>O<sub>6</sub>Na</div><div class="mz"><i>m</i>/<i>z</i> 203.0526</div><div class="note">${note}</div></div>`;
const cards = {
  'coord3d-ja': { lang: 'ja', icon: 'c3d.svg', title: 'Coord3D', sub: '分子座標の3D表示・変換ツール', items: ['論文のSIからコピーした座標を貼って3D表示', 'PDFのコピーで崩れた座標も読み取り', 'XYZ・MOL・SDF・Gaussian入力などで保存'], url: 'yosuke-matsuo.github.io/coord3d/', panel: '<img class="mol" src="catechin_crop.png">' },
  'coord3d-en': { lang: 'en', icon: 'c3d.svg', title: 'Coord3D', sub: '3D viewer and converter for molecular coordinates', items: ['Paste coordinates copied from a paper’s SI', 'Reads text broken by PDF copying', 'Saves XYZ, MOL, SDF, Gaussian or ORCA input'], url: 'yosuke-matsuo.github.io/coord3d/en/', panel: '<img class="mol" src="catechin_crop.png">' },
  'hrms-calc-ja': { lang: 'ja', icon: 'hrms.svg', title: 'HRMS Calc', sub: '精密質量計算ツール', items: ['電子の質量を考慮した m/z', '分子式の候補・一括計算・同位体パターン', '論文・SI用の記載文の作成と確認'], url: 'yosuke-matsuo.github.io/hrms-calc/', panel: ms('電子の質量を考慮') },
  'hrms-calc-en': { lang: 'en', icon: 'hrms.svg', title: 'HRMS Calc', sub: 'Exact mass calculator', items: ['m/z with the electron mass', 'Candidate formulas, batch runs, isotope patterns', 'HRMS statements for papers and SI'], url: 'yosuke-matsuo.github.io/hrms-calc/en/', panel: ms('electron mass included') },
  'gaussian-ja': { lang: 'ja', icon: 'gauss.svg', title: 'Gaussian入門', sub: '量子化学計算ソフト Gaussian の使い方', items: ['計算の基礎と計算条件', 'エラーへの対処', '計算化学ソフトの一覧'], url: 'yosuke-matsuo.github.io/gaussian/', panel: `<pre>${gin}</pre>` },
  'gaussian-en': { lang: 'en', icon: 'gauss.svg', title: 'Gaussian guide', sub: 'Using the quantum chemistry program Gaussian', items: ['Basics and calculation settings', 'Handling errors', 'Computational chemistry software'], url: 'yosuke-matsuo.github.io/en/gaussian/', panel: `<pre>${gin}</pre>` },
};
// Snap2CDXML: the picture of an example (drawn for the page) beside the structure that the page makes of it
const snapCss = `
.head{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:22px;white-space:nowrap}
.head img{width:72px;height:72px}
.head .sub{margin:6px 0 0 8px;font-size:29px}
.box{position:absolute;top:160px;width:492px;height:368px;background:#fff;display:flex;align-items:center;justify-content:center}
.box img,.box svg{max-width:460px;max-height:340px;width:460px;height:340px;object-fit:contain}
.from{left:64px;outline:3px dashed #2c6a54;outline-offset:-3px}
.from{overflow:hidden}.from img{max-width:none;max-height:none;width:520px;height:390px}
.to{right:64px;border:1px solid #d9dfd3;border-radius:10px}
.arrow{position:absolute;left:566px;top:316px;width:68px;height:56px}
.cap{position:absolute;top:545px;width:492px;text-align:center;font-size:27px;font-weight:500;white-space:nowrap}
.foot{left:0;width:1200px;text-align:center;bottom:16px;font-size:20px}
`;
const snapCards = {
  'snap2cdxml-ja': { lang: 'ja', sub: '構造式の画像を、編集できる構造式に', from: '画像を貼り付ける', to: 'ChemDraw の CDXML（ACS style）', url: 'yosuke-matsuo.github.io/snap2cdxml/' },
  'snap2cdxml-en': { lang: 'en', sub: 'Editable structures from images', from: 'Paste an image', to: 'ChemDraw CDXML in ACS style', url: 'yosuke-matsuo.github.io/snap2cdxml/en/' },
};
async function snapImages(b) {
  const m = await b.newPage({ viewport: { width: 1200, height: 1000 } });
  await m.goto('http://localhost:8765/snap2cdxml/');
  await m.locator('body:not(.loading)').waitFor({ timeout: 120000 });
  await m.click('.sample button[data-id="14"]'); await m.waitForTimeout(500);
  await m.locator('body:not(.busy)').waitFor({ timeout: 120000 });
  const { src, svg } = await m.evaluate(() => ({ src: samples['14'], svg: rows[0].svg })); await m.close();
  fs.copyFileSync(path.join(root, 'snap2cdxml/icon.svg'), path.join(work, 'snap.svg'));
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const [k, c] of Object.entries(snapCards)) {
    fs.writeFileSync(path.join(work, `${k}.html`), `<!doctype html><html lang="${c.lang}"><head><meta charset="utf-8"><style>${css}${snapCss}</style></head><body><div class="bar"></div>
<div class="head"><img src="snap.svg"><h1>Snap2CDXML</h1><p class="sub">${c.sub}</p></div>
<div class="box from"><img src="${src}"></div><svg class="arrow" viewBox="0 0 68 56" fill="none" stroke="#2c6a54" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 28H60M42 10L60 28L42 46"/></svg><div class="box to">${svg}</div>
<p class="cap" style="left:64px">${c.from}</p><p class="cap" style="right:64px">${c.to}</p><p class="foot">${c.url}</p></body></html>`);
    await p.goto('file://' + path.join(work, `${k}.html`)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(root, 'images/og', `${k}.png`) });
  }
  await p.close();
}
(async () => {
  const b = await chromium.launch();
  await snapImages(b);
  if (process.argv[3] === 'snap2cdxml') { await b.close(); return; }
  // (+)-catechin, the example of Coord3D, drawn by Coord3D on white and cut to the molecule
  const m = await b.newPage({ viewport: { width: 1400, height: 1100 }, deviceScaleFactor: 2 });
  await m.goto('http://localhost:8765/coord3d/');
  await m.click('#example'); await m.click('button[data-example="catechin"]');
  await m.evaluate(() => { document.querySelectorAll('details').forEach(d => d.open = true); });
  await m.selectOption('#background', 'white'); await m.waitForTimeout(800);
  await m.addStyleTag({ content: '#viewer,.viewer-box{width:760px!important;height:760px!important;max-width:none!important;border:0!important}#fullScreen,#structNav,#clearPick{display:none!important}' });
  await m.evaluate(() => window.dispatchEvent(new Event('resize')));
  await m.click('#resetView'); await m.waitForTimeout(1200);
  await m.focus('#viewer'); for (let i = 0; i < 3; i++) { await m.keyboard.press('ArrowDown'); await m.waitForTimeout(60); }
  await m.waitForTimeout(500);
  const shot = await (await m.$('#viewer')).screenshot();
  const bb = await m.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let l = c.width, t = c.height, r = 0, btm = 0;
    for (let y = 6; y < c.height - 6; y++) for (let i = 6; i < c.width - 6; i++) { const k = (y * c.width + i) * 4; if (255 * 3 - d[k] - d[k + 1] - d[k + 2] > 30) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, y); btm = Math.max(btm, y); } }
    const o = document.createElement('canvas'); o.width = r - l + 1; o.height = btm - t + 1; o.getContext('2d').drawImage(c, -l, -t);
    return o.toDataURL('image/png');
  }, 'data:image/png;base64,' + shot.toString('base64'));
  fs.writeFileSync(path.join(work, 'catechin_crop.png'), Buffer.from(bb.split(',')[1], 'base64'));
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const [k, c] of Object.entries(cards)) {
    const items = c.items.map(t => t.replace('m/z', '<i>m</i>/<i>z</i>'));
    const html = `<!doctype html><html lang="${c.lang}"${c.title.length > 12 ? ' class="long"' : ''}><head><meta charset="utf-8"><style>${css}</style></head><body><div class="bar"></div>
<div class="left"><div class="name"><img src="${c.icon}"><h1>${c.title}</h1></div><p class="sub">${c.sub}</p><ul>${items.map(t => `<li>${t}</li>`).join('')}</ul></div>
<div class="panel">${c.panel}</div><p class="foot">${c.url}</p></body></html>`;
    fs.writeFileSync(path.join(work, `${k}.html`), html);
    await p.goto('file://' + path.join(work, `${k}.html`)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(root, 'images/og', `${k}.png`) });
  }
  await b.close();
})();

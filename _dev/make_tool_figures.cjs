// Makes the figures of the tools page (images/tools/*.png): what goes in on the left, what the tool gives on the right.
// Each is made from the tool itself, in Japanese and English.
// The site is served at http://localhost:8765/ (python3 -m http.server 8765); the fonts are unpacked from npm:
//   npm pack @fontsource/inter@5.2.5 @fontsource/noto-sans-jp@5.2.5, then extract them into <fonts>/inter and <fonts>/noto-sans-jp
// Usage: node _dev/make_tool_figures.cjs <fonts> [output folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..'), F = path.resolve(process.argv[2] || ''), out = path.resolve(process.argv[3] || path.join(root, 'images/tools'));
if (!fs.existsSync(path.join(F, 'inter'))) throw new Error('give the folder of the fonts');
const BASE = 'http://localhost:8765', W = 840, H = 400;
const css = `
@import url('file://${F}/inter/400.css');
@import url('file://${F}/inter/600.css');
@import url('file://${F}/noto-sans-jp/500.css');
*{margin:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;background:transparent}
body{color:#24302a;font-family:Inter,"Noto Sans JP",sans-serif;position:relative}
.box{position:absolute;top:0;width:376px;height:344px;background:#fff;overflow:hidden;border:2px solid #cfd6ca}
.in{left:0}.out{right:0;border-radius:10px}
.cap{position:absolute;top:354px;width:396px;text-align:center;font-size:26px;font-weight:500;line-height:40px;white-space:nowrap}
.arrow{position:absolute;left:392px;top:148px;width:56px;height:46px}
.line{position:absolute;left:26px;height:7px;border-radius:4px;background:#d5d9d2}
.sel{position:absolute;border:3px dashed #2c6a54;display:flex;align-items:center;justify-content:center;overflow:hidden}
.head{position:absolute;left:26px;top:18px;font-size:22px;font-weight:600;white-space:nowrap}
pre{font:22px/1.42 "DejaVu Sans Mono",monospace}
.copied{position:absolute;left:30px;top:66px}
.hl{background:#f3dfa0;border-radius:3px}
.tags{position:absolute;right:14px;bottom:14px;display:flex;gap:8px}
.tags b{font-size:22px;font-weight:600;color:#fff;background:#2c6a54;border-radius:5px;padding:4px 11px}
.res{position:absolute;left:12px;top:12px;width:348px;height:266px;object-fit:contain}
.field{position:absolute;left:34px;width:304px}
.field span{display:block;font-size:24px;font-weight:500;color:#4c5a52;margin-bottom:8px}
.field div{border:2px solid #a9b6aa;border-radius:6px;padding:12px 18px;font-size:34px;line-height:1.2;white-space:nowrap}
sub,sup{font-size:.66em;line-height:0}
.mz{position:absolute;top:18px;width:100%;font-size:42px;font-weight:600;color:#2c6a54;text-align:center;white-space:nowrap}
i{font-style:italic}
.out svg.ms{position:absolute;left:0;top:82px}
`;
const arrow = '<svg class="arrow" viewBox="0 0 68 56" fill="none" stroke="#2c6a54" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 28H60M42 10L60 28L42 46"/></svg>';

// Snap2CDXML: the picture of an example and the structure that the page makes of it
async function snap(b) {
  const m = await b.newPage({ viewport: { width: 1200, height: 1000 } });
  await m.goto(`${BASE}/snap2cdxml/`);
  await m.locator('body:not(.loading)').waitFor({ timeout: 120000 });
  await m.click('.sample button[data-id="14"]'); await m.waitForTimeout(500);
  await m.locator('body:not(.busy)').waitFor({ timeout: 120000 });
  const r = await m.evaluate(() => ({ src: samples['14'], svg: rows[0].svg })); await m.close();
  const lines = [[24, 324], [42, 300], [60, 312], [290, 318], [308, 324], [326, 210]].map(([y, w]) => `<div class="line" style="top:${y}px;width:${w}px"></div>`).join('');
  return () => [`${lines}<div class="sel" style="left:14px;top:80px;width:344px;height:196px"><img style="width:350px" src="${r.src}"></div>`, r.svg.replace('<svg', '<svg class="res"') + tags('CDXML', 'MOL')];
}
// Coord3D: the coordinates of its example, (+)-catechin (rounded to three decimals), with a broken row and a page number as in text
// copied from a PDF, and the model that the page draws from exactly this text
async function coord(b) {
  const m = await b.newPage({ viewport: { width: 1400, height: 1100 }, deviceScaleFactor: 2 });
  await m.goto(`${BASE}/coord3d/`);
  await m.click('#example'); await m.click('button[data-example="catechin"]');
  const rows = (await m.inputValue('#paste')).split('\n').map(l => l.match(/^\s*([A-Z][a-z]?)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s+(-?\d+\.\d+)\s*$/)).filter(Boolean)
    .map(([, e, ...v]) => e + v.map(x => Number(x).toFixed(3).padStart(7)).join(''));
  const cut = rows[1].lastIndexOf(' '), lines = [rows[0], rows[1].slice(0, cut).trimEnd(), rows[1].slice(cut + 1), rows[2], 'S12', ...rows.slice(3)];
  await m.fill('#paste', lines.join('\n')); await m.waitForTimeout(900);
  const { atoms } = await m.evaluate(async t => (await import('./parse.js')).parseCoordinates(t).structures[0], lines.join('\n'));
  if (atoms.length !== rows.length) throw new Error(`the page read ${atoms.length} of ${rows.length} atoms`);
  await m.evaluate(() => { document.querySelectorAll('details').forEach(d => { if (d.id !== 'exampleMenu') d.open = true; }); });
  await m.selectOption('#background', 'white'); await m.waitForTimeout(500);
  await m.addStyleTag({ content: '#viewer,.viewer-box{width:760px!important;height:760px!important;max-width:none!important;border:0!important}#viewer{outline:0!important}#fullScreen,#structNav,#clearPick,.compare-bar,.example-list{display:none!important}' });
  await m.evaluate(() => window.dispatchEvent(new Event('resize')));
  await m.click('#resetView'); await m.waitForTimeout(1200);
  await m.focus('#viewer'); for (let i = 0; i < 3; i++) { await m.keyboard.press('ArrowDown'); await m.waitForTimeout(60); }
  await m.evaluate(() => document.activeElement.blur()); await m.waitForTimeout(500);
  const shot = await (await m.$('#viewer')).screenshot();
  const crop = await m.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let l = c.width, t = c.height, r = 0, btm = 0;
    for (let y = 6; y < c.height - 6; y++) for (let i = 6; i < c.width - 6; i++) { const k = (y * c.width + i) * 4; if (255 * 3 - d[k] - d[k + 1] - d[k + 2] > 30) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, y); btm = Math.max(btm, y); } }
    const o = document.createElement('canvas'); o.width = r - l + 1; o.height = btm - t + 1; o.getContext('2d').drawImage(c, -l, -t);
    return o.toDataURL('image/png');
  }, 'data:image/png;base64,' + shot.toString('base64'));
  await m.close();
  const text = lines.slice(0, 7).map((l, i) => i === 2 || i === 4 ? `<span class="hl">${l}</span>` : l).join('\n');
  return lang => [`<p class="head">${lang === 'ja' ? 'PDFからコピーした座標' : 'Copied from a PDF'}</p><pre class="copied">${text}\n…</pre>`, `<img class="res" src="${crop}">` + tags('XYZ', 'MOL', 'PDB')];
}
// HRMS Calc: chloramphenicol, [M - H]-, and its isotope pattern, calculated by core.js
async function hrms() {
  const c = await import(path.join(root, 'hrms-calc/core.js'));
  const counts = c.parseFormula('C11H12Cl2N2O5'), key = Object.keys(c.IONS).find(k => /^\[M[-−]H\][-−]$/.test(k.replace(/\s/g, '')));
  const { mz } = c.ion(counts, key), peaks = c.isotopePattern(c.ionCounts(counts, key), -1), P = peaks.peaks || peaks;
  const x0 = 62, step = 58, h = 150, top = 38;
  const bars = P.filter(p => p.relative > 2).map(p => {
    const x = x0 + (p.mz - P[0].mz) * step, y = p.relative / P[0].relative * h;
    return `<rect x="${x - 5}" y="${top + h - y}" width="10" height="${y}" fill="#2d5545"/>` + (p.relative > 50 ? `<text x="${x}" y="${top + h - y - 10}" text-anchor="middle">${p.mz.toFixed(4)}</text>` : '');
  }).join('');
  return lang => [`<div class="field" style="top:44px"><span>${lang === 'ja' ? '分子式' : 'Formula'}</span><div>C<sub>11</sub>H<sub>12</sub>Cl<sub>2</sub>N<sub>2</sub>O<sub>5</sub></div></div><div class="field" style="top:186px"><span>${lang === 'ja' ? 'イオン' : 'Ion'}</span><div>[M − H]<sup>−</sup></div></div>`,
    `<p class="mz"><i>m</i>/<i>z</i> ${mz.toFixed(4)}</p><svg class="ms" width="372" height="250" font-family="Inter" font-size="22" fill="#24302a">${bars}<path d="M20 ${top + h + 1}H352" stroke="#5d6a62" stroke-width="2"/><text x="186" y="${top + h + 36}" text-anchor="middle"><tspan font-style="italic">m</tspan>/<tspan font-style="italic">z</tspan></text></svg>`];
}
const tags = (...t) => `<div class="tags">${t.map(x => `<b>${x}</b>`).join('')}</div>`;
const captions = {
  ja: [['論文などの画像を貼り付け', '編集できる構造式'], ['崩れた行やページ番号も補正', '3Dモデル'], ['分子式とイオンを指定', '<i>m</i>/<i>z</i>と同位体パターン']],
  en: [['Paste an image', 'Editable structure'], ['Broken rows are repaired', '3D model'], ['Enter formula and ion', '<i>m</i>/<i>z</i> and isotope pattern']],
};
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fig-')), b = await chromium.launch();
  const made = await Promise.all([snap(b), coord(b), hrms()]);
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
  for (const lang of ['ja', 'en']) for (const [i, name] of ['snap2cdxml', 'coord3d', 'hrms-calc'].entries()) {
    const [from, to] = made[i](lang), [c1, c2] = captions[lang][i];
    fs.writeFileSync(path.join(work, 'f.html'), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${css}</style></head><body><div class="box in">${from}</div>${arrow}<div class="box out">${to}</div><p class="cap" style="left:-10px">${c1}</p><p class="cap" style="right:-10px">${c2}</p></body></html>`);
    await p.goto('file://' + path.join(work, 'f.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(out, `${name}-${lang}.png`), omitBackground: true });
  }
  await b.close();
})();

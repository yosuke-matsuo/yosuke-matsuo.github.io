// Browser checks for Coord3D (run with an HTTP server; see README.txt):
// paste -> report -> 3D view -> saved files, with no request to another host.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://localhost:8765';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const WATER = 'water\nO 0.0000 0.0000 0.1173\nH 0.0000 0.7572 −0.4692\nH 0.0000 −0.7572 −0.4692\n';
(async () => {
  // WebGL in headless Chromium needs the software renderer
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const open = async (path, opts = {}) => {
    const ctx = await browser.newContext({ acceptDownloads: true, ...opts }); const p = await ctx.newPage(); p.ctx = ctx; p.other = []; p.errors = [];
    p.on('request', r => { const u = r.url(); if (!u.startsWith(BASE) && !/^(data|blob):/.test(u)) p.other.push(u); });
    p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errors.push(m.text()); });
    await p.goto(`${BASE}/coord3d/${path}`); await p.waitForLoadState('load');
    // the display settings are folded; open them as a user would before changing them
    if (!opts.keepSettingsClosed) await p.click('#viewSettings summary');
    return p;
  };
  const saved = async (p, click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8'), bytes: fs.readFileSync(await d.path()) }; };
  const view = p => p.evaluate(() => { const c = document.querySelector('#viewer canvas'); if (!c) return null; const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, g.width, g.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (Math.abs(d[i] - d[0]) > 15 || Math.abs(d[i + 1] - d[1]) > 15 || Math.abs(d[i + 2] - d[2]) > 15)) n++; return n; }); // pixels that differ from the background (top-left corner)
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  // choosing an example keeps the page where it was: the input does not grow with what is read on the right,
  // and focus returns to the example button without scrolling (review 4e69767, 1280 x 900)
  {
    const p = await open('', { keepSettingsClosed: true }); await p.setViewportSize({ width: 1280, height: 900 });
    const at = () => p.evaluate(() => [Math.round(document.querySelector('#paste').getBoundingClientRect().height), Math.round(document.querySelector('#example').getBoundingClientRect().top + scrollY), Math.round(scrollY), Math.round(document.querySelector('.viewer-box').getBoundingClientRect().top + scrollY)]);
    const before = await at();
    await p.click('#example'); await p.click('[data-example="catechin"]'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.waitForTimeout(300);
    const after = await at(), viewTop = await p.evaluate(() => document.querySelector('#viewer').getBoundingClientRect().top);
    ok(JSON.stringify(before) === JSON.stringify(after) && viewTop >= 0 && viewTop < 400 && await p.evaluate(() => document.activeElement.id) === 'example',
      `after choosing an example the input height, the button position, the scroll and the view position stay the same, and the view stays on screen (${JSON.stringify([before, after, Math.round(viewTop)])})`);
    await p.close();
  }

  // 1. empty page, example, report, 3D view
  {
    const p = await open('');
    // the example menu sits in line with the buttons beside it and looks like them
    const row = await p.evaluate(() => ['#openFile', '#example', '#clear'].map(q => { const e = document.querySelector(q), b = e.getBoundingClientRect(), c = getComputedStyle(e); return [Math.round(b.top), Math.round(b.height), c.fontSize, c.color]; }));
    ok(row.every(r => JSON.stringify(r) === JSON.stringify(row[0])), `the example menu lines up with the buttons beside it (${JSON.stringify(row)})`);
    ok(await p.isVisible('#viewerEmpty') && (await p.textContent('#viewerEmpty')) === '読み取った構造をここに表示します' && await p.isHidden('#results'), 'empty page says where the structure appears and shows no results');
    ok((await p.getAttribute('#paste', 'placeholder')).includes('C   -0.7560   0.0000   0.0000'), 'the paste box shows an example line');
    ok((await p.textContent('.privacy-note')).includes('どこにも送信しません'), 'the page says that nothing is sent');
    await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    const rows = await p.$$eval('#structureTable tbody tr', r => r.map(x => [...x.cells].map(c => c.textContent)));
    ok(rows.length === 2 && rows[0][0] === 'Ethanol' && rows[0][1] === '9' && rows[0][2] === 'C2H6O' && rows[0][3] === '46.07' && rows[1][0] === 'Water' && rows[1][2] === 'H2O' && rows[1][3] === '18.02', `example: two structures with names, formulas and molecular weights (${JSON.stringify(rows)})`);
    ok((await p.innerHTML('#structureTable tbody tr td:nth-child(3)')) === 'C<sub>2</sub>H<sub>6</sub>O', 'atom counts of the formula are subscripts');
    ok((await p.textContent('#summary')) === '2 個の構造、12 個の原子を読み取りました。', 'summary of the reading');
    const fixes = await p.$$eval('#fixes summary', s => s.map(x => x.textContent));
    ok(fixes.length === 3 && fixes[0].includes('つなぎました') && fixes[0].includes('7 行目') && fixes[1].includes('飛ばしました') && fixes[1].includes('10 行目') && fixes[2].includes('マイナス記号') && fixes[2].includes('9 行'), `corrections are listed with line numbers (${fixes.join(' | ')})`);
    await p.waitForFunction(() => !!document.querySelector('#viewer canvas'));
    await p.waitForTimeout(500);
    const drawn = await view(p);
    ok(drawn > 500, `the 3D view draws the molecule (${drawn} pixels)`);
    ok(await p.isHidden('#viewerEmpty'), 'the empty message is hidden once a structure is shown');
    const head = await p.evaluate(() => [[...document.querySelector('#structureSelect').options].map(o => o.textContent).join(','), document.querySelector('#readSummary').textContent, document.querySelector('#warnLink').hidden, document.querySelector('#viewInfo').textContent]);
    ok(head[0] === 'Ethanol,Water' && head[1] === '読み取り結果2構造9原子C2H6O分子量 46.07単位 Å' && head[2] && head[3] === '', `above the view: the structures to choose from, no notes; under it: number of structures, atoms, formula, weight and unit (${JSON.stringify(head)})`);
    ok((await p.$$eval('#legend label', l => l.map(x => x.textContent))).join(' ') === 'C H O', 'the legend lists the elements of the structure');
    const save = await p.evaluate(() => document.querySelector('#save').getBoundingClientRect().top < document.querySelector('#structures').getBoundingClientRect().top);
    ok(save, 'saving comes before the list of structures and the report');
    const quick = await p.evaluate(() => { const q = document.querySelector('#quickSave'), png = document.querySelector('#readSummary'); return [!q.hidden && document.querySelector('#viewPane').contains(q), q.getBoundingClientRect().top - png.getBoundingClientRect().bottom, document.querySelector('#saveFile').textContent, document.querySelector('#previewBox').open]; });
    ok(quick[0] && quick[1] >= 0 && quick[1] < 30 && quick[2] === 'ファイルを保存' && !quick[3], `format, save and copy sit under the reading result; the file contents are folded (${JSON.stringify(quick)})`);
    const layout = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(), rows = [...document.querySelectorAll('#viewSettings .controls')];
      return [Math.abs(r('paste').top - r('viewer').top), r('paste').height, rows[1].querySelectorAll('label.check').length, rows[1].querySelector('select').id, document.querySelector('.viewer-box').contains(document.querySelector('#fullScreen')) && getComputedStyle(document.querySelector('#fullScreen')).opacity === '0',
        document.querySelector('.task-head a').getAttribute('href'), !document.querySelector('#formatsNote'), document.querySelector('#savePngLarge').previousElementSibling.id,
        document.querySelector('#quickSave').nextElementSibling.id, document.querySelector('#saveFile').getAttribute('aria-describedby')]; });
    ok(layout[0] < 2 && Math.abs(layout[1] - Math.min(Math.max(416, 0.65 * await p.evaluate(() => innerHeight)), 704)) < 2 && layout[2] === 6 && layout[3] === 'shading' && layout[4] && layout[5] === '#method' && layout[6] && layout[7] === 'savePng' && layout[8] === 'saveAllNote' && layout[9] === 'saveError spinWarn',
      `the text box and the view start at the same height and the text box keeps its own height; shading and the check boxes share one row; the full-screen button sits in the corner of the view, hidden until hover or focus; the high-resolution button sits next to the image button; the formats link goes to the method; save errors follow the save buttons (${JSON.stringify(layout)})`);
    await p.click('#fullScreen'); await p.waitForFunction(() => document.fullscreenElement !== null);
    const full = await p.evaluate(() => { const b = document.querySelector('.viewer-box').getBoundingClientRect(); return [document.fullscreenElement === document.querySelector('.viewer-box'), Math.round(b.width) === innerWidth && Math.round(b.height) === innerHeight, document.querySelector('#fullScreen').textContent === '全画面を終了' && getComputedStyle(document.querySelector('#fullScreen')).opacity === '1', document.querySelector('#fullScreen').getAttribute('aria-pressed'), document.querySelector('#viewer canvas').getBoundingClientRect().width === innerWidth]; });
    ok(full[0] && full[1] && full[2] && full[3] === 'true' && full[4], `Full screen shows the view box alone, the 3D view resized (${JSON.stringify(full)})`);
    await p.click('#fullScreen'); await p.waitForFunction(() => document.fullscreenElement === null);
    ok((await p.textContent('#fullScreen')) === '全画面' && await p.evaluate(() => document.activeElement.id === 'fullScreen'), 'the exit button leaves full screen and gives the focus back');
    await p.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }));
    await p.click('#fullScreen'); await p.waitForTimeout(200);
    const win = await p.evaluate(() => { const b = document.querySelector('.viewer-box').getBoundingClientRect(); return [document.fullscreenElement, document.querySelector('.viewer-box').classList.contains('full'), b.top === 0 && Math.round(b.width) === innerWidth && Math.round(b.height) === innerHeight, document.documentElement.classList.contains('view-full')]; });
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const back = await p.evaluate(() => [document.querySelector('.viewer-box').classList.contains('full'), document.documentElement.classList.contains('view-full'), document.querySelector('.viewer-box').getBoundingClientRect().height]);
    ok(win[0] === null && win[1] && win[2] && win[3] && !back[0] && !back[1] && back[2] > 300, `without the Fullscreen API the view fills the window, and Esc returns it (${JSON.stringify([win, back])})`);
    await p.evaluate(() => { delete document.fullscreenEnabled; window.__request = Element.prototype.requestFullscreen; Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('refused')); });
    await p.click('#fullScreen'); await p.waitForFunction(() => document.querySelector('.viewer-box').classList.contains('full'));
    await p.click('#fullScreen'); await p.waitForTimeout(100);
    const refused = await p.evaluate(() => [document.querySelector('.viewer-box').classList.contains('full'), document.documentElement.classList.contains('view-full'), document.querySelector('#fullScreen').getAttribute('aria-pressed') === 'false', document.querySelector('#fullScreen').textContent]);
    await p.evaluate(() => { Element.prototype.requestFullscreen = window.__request; });
    ok(!refused[0] && !refused[1] && refused[2] && refused[3] === '全画面', `when the browser refuses full screen, the view fills the window and the exit button returns it (${JSON.stringify(refused)})`);
    const fallback = await p.evaluate(async () => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
      let copied = null; const orig = document.execCommand.bind(document);
      document.execCommand = cmd => { if (cmd !== 'copy') return orig(cmd); copied = String(getSelection()) || (document.activeElement && document.activeElement.value) || ''; return copied.length > 0; };
      document.querySelector('#copyText').click(); await new Promise(r => setTimeout(r, 100));
      document.execCommand = orig;
      return [copied, document.querySelector('#saveStatus').textContent, document.querySelector('#preview').textContent, document.querySelector('#previewBox').open];
    });
    ok(fallback[0] && fallback[0] === fallback[2] && fallback[1] === 'コピーしました' && !fallback[3], `without the Clipboard API the copy still takes the whole file while it is folded (${JSON.stringify([fallback[0] && fallback[0].length, fallback[1], fallback[3]])})`);
    ok((await p.$$eval('#structureTable td.notes', c => c.map(x => x.textContent).join('|'))) === '|' && await p.isVisible('#structureTable') && await p.isHidden('#structureTable th:last-child'), 'with two structures the list is shown; the column of checks is left out when there is no problem');
    ok(await p.isHidden('#fixes') && (await p.textContent('#fixesHead')) === '直して読んだ箇所', 'corrections are folded under one line');
    // switch structure, style, hydrogens
    await p.click('#structureTable tbody tr:nth-child(2) .select'); await p.waitForTimeout(300);
    ok((await p.inputValue('#name')) === 'Water' && (await p.getAttribute('#structureTable tbody tr:nth-child(2)', 'aria-current')) === 'true' && (await p.textContent('#preview')).startsWith('3\nWater\nO'), 'choosing a structure in the list shows it and its file');
    const ball = await view(p); await p.selectOption('#style', 'spacefill'); await p.waitForTimeout(300); const fill = await view(p);
    ok(fill > ball * 1.5, `space-filling style draws larger atoms (${ball} -> ${fill})`);
    ok((await p.inputValue('#structureSelect')) === '1' && (await p.$$eval('#legend label', l => l.map(x => x.textContent))).join(' ') === 'H O', 'choosing in the list also changes the structure above the view and the legend');
    await p.selectOption('#style', 'ball'); await p.uncheck('#showH'); await p.waitForTimeout(300); const noH = await view(p);
    ok(noH < ball, `hiding hydrogens draws less (${ball} -> ${noH})`);
    ok((await p.$$eval('#legend label', l => l.map(x => x.textContent))).join(' ') === 'O', 'hidden hydrogens are left out of the legend'); await p.check('#showH');
    const swatch = () => p.$eval('#legend li:nth-last-child(3) .sw', e => e.value);
    const red = await swatch(); await p.selectOption('#palette', 'mono'); await p.waitForTimeout(200); const grey = await swatch(); await p.selectOption('#palette', 'standard');
    ok(red !== grey, `the legend follows the palette (${red} -> ${grey})`);
    // the color of an element can be chosen in the legend, is kept in this browser, and can be reset
    const pickO = await p.$('#legend input[data-sym="O"]');
    const green = () => p.evaluate(() => { const c = document.querySelector('#viewer canvas'), g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, g.width, g.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 120 && d[i] < 60 && d[i + 2] < 60) n++; return n; });
    const greenBefore = await green();
    await pickO.evaluate(e => { e.value = '#00aa00'; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('coord3d-settings')).colors);
    ok(stored.O === '#00aa00' && (await green()) > greenBefore + 50 && await p.isVisible('#resetColors') && !(await p.isVisible('#colorHint')), `a color chosen in the legend recolors the view and is kept (${JSON.stringify(stored)})`);
    await p.selectOption('#palette', 'mono'); await p.waitForTimeout(200);
    ok((await swatch()) === '#00aa00', 'a chosen color stays when the palette changes'); await p.selectOption('#palette', 'standard');
    await p.click('#resetColors'); await p.waitForTimeout(300);
    ok((await swatch()) === red && JSON.stringify(await p.evaluate(() => JSON.parse(localStorage.getItem('coord3d-settings')).colors)) === '{}' && await p.isVisible('#colorHint'), 'the colors can be reset');
    await p.selectOption('#structureSelect', '0'); await p.waitForTimeout(300);
    ok((await p.inputValue('#name')) === 'Ethanol' && (await p.getAttribute('#structureTable tbody tr:nth-child(1)', 'aria-current')) === 'true', 'a structure can be chosen above the view'); await p.selectOption('#structureSelect', '1'); await p.waitForTimeout(300);
    ok(!(await p.isChecked('#outline')) && (await p.isChecked('#showH')) && !(await p.isChecked('#showNumbers')) && (await p.inputValue('#background')) === 'dark' && (await p.evaluate(() => document.querySelector('.viewer-box').classList.contains('dark'))), 'defaults: black background, hydrogens shown, no numbers, no outline');
    // keyboard: the view rotates with the arrow keys
    await p.focus('#viewer'); const before = await p.evaluate(() => document.querySelector('#viewer canvas').toDataURL());
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(200);
    ok(before !== await p.evaluate(() => document.querySelector('#viewer canvas').toDataURL()), 'arrow keys rotate the view');
    // atom list: choosing an atom shows its number and element
    await p.click('#atomDetails summary'); await p.click('#atomTable tbody tr:nth-child(1) .pick');
    ok((await p.textContent('#picked')) === '原子 1：O（0.007300, 0.397700, 0.000000）' && await p.$eval('#atomTable tbody tr:nth-child(1)', r => r.classList.contains('picked')), 'choosing an atom shows its number, element and coordinates');
    // image
    const png = await saved(p, () => p.click('#savePng'));
    ok(png.name === 'Water.png' && png.bytes.length > 2000 && png.bytes.slice(1, 4).toString() === 'PNG', `the image is saved as PNG (${png.name}, ${png.bytes.length} bytes)`);
    // view options: colors, shading (ambient occlusion), projection, fog change the view; orthographic keeps the size
    for (const [sel, v] of [['#palette', 'mono'], ['#shading', 'strong']]) { const a = await p.evaluate(() => document.querySelector('#viewer canvas').toDataURL()); await p.selectOption(sel, v); await p.waitForTimeout(250); ok(a !== await p.evaluate(() => document.querySelector('#viewer canvas').toDataURL()), `${sel} = ${v} changes the view`); }
    await p.selectOption('#palette', 'standard'); await p.selectOption('#shading', 'off');
    ok((await p.isChecked('#perspective')) && (await p.isChecked('#fog')), 'defaults: perspective and fog on');
    const persp = await view(p); await p.uncheck('#perspective'); await p.waitForTimeout(300); const ortho = await view(p);
    ok(ortho > persp * 0.7 && ortho < persp * 1.4, `the orthographic view is refitted (${persp} -> ${ortho})`); await p.check('#perspective');
    // high resolution: the same 3D view with the longer side 3000 px, recorded as 300 dpi; the view keeps its size
    const size = await p.evaluate(() => { const c = document.querySelector('#viewer canvas'); return [c.width, c.height]; });
    const big = await saved(p, () => p.click('#savePngLarge'));
    const u32 = o => big.bytes.readUInt32BE(o), phys = big.bytes.indexOf('pHYs'), after = await p.evaluate(() => { const c = document.querySelector('#viewer canvas'); return [c.width, c.height]; });
    ok(big.name === 'Water.png' && Math.max(u32(16), u32(20)) === 3000 && Math.abs(u32(16) / u32(20) - size[0] / size[1]) < 0.01 && phys > 0 && phys < big.bytes.indexOf('IDAT') && u32(phys + 4) === 11811 && big.bytes[phys + 12] === 1 && after.join() === size.join() && await p.evaluate(() => devicePixelRatio) === 1,
      `the high-resolution PNG has the shape of the view, 3000 px on the longer side and 300 dpi, and the view is restored (${u32(16)}x${u32(20)}, view ${size} -> ${after})`);
    ok(!(await p.$('#figure')) && !(await p.$('#saveSvg')), 'there is no separate figure section');
    ok(p.other.length === 0 && p.errors.length === 0, `no request to another host and no script error (${p.other.concat(p.errors).join(' ')})`);
    await p.ctx.close();
  }
  // 2. paste -> files
  {
    const p = await open('');
    await p.fill('#paste', WATER); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    ok(await p.isHidden('#structureTable') && await p.isHidden('#structures h2') && await p.isVisible('#atomDetails') && (await p.textContent('#viewInfo')) === 'water' && (await p.textContent('#readSummary')).includes('H2O'), 'one structure: no list of structures, the line above the view names it, the result under it gives the formula, the list of atoms stays');
    const xyz = await saved(p, () => p.click('#saveFile'));
    ok(xyz.name === 'water.xyz' && xyz.text === '3\nwater\nO       0.00000000      0.00000000      0.11730000\nH       0.00000000      0.75720000     -0.46920000\nH       0.00000000     -0.75720000     -0.46920000\n', `XYZ file (${xyz.name})`);
    await p.selectOption('#format', 'gjf');
    ok(await p.isVisible('#route') && await p.isVisible('#charge') && await p.isHidden('#keywords') && (await p.inputValue('#route')).startsWith('#') && (await p.inputValue('#charge')) === '0' && (await p.inputValue('#mult')) === '1', 'Gaussian input: route line, charge 0 and multiplicity 1 by default');
    await p.fill('#route', '# opt freq b3lyp/6-31g(d)'); await p.fill('#name', 'TS 1: H2O / test');
    const gjf = await saved(p, () => p.click('#saveFile'));
    ok(gjf.name === 'TS_1_H2O_test.gjf' && gjf.text.startsWith('# opt freq b3lyp/6-31g(d)\n\nTS 1: H2O / test\n\n0 1\n O       0.00000000      0.00000000      0.11730000\n') && gjf.text.endsWith('-0.46920000\n\n'), `Gaussian input file with a safe file name (${gjf.name})`);
    await p.fill('#mult', '2'); ok(await p.isVisible('#spinWarn') && (await p.textContent('#spinWarn')).includes('電子 10 個'), 'an impossible multiplicity is reported');
    await p.fill('#charge', '1'); ok(await p.isHidden('#spinWarn') && (await p.textContent('#preview')).includes('\n1 2\n'), 'charge 1 and multiplicity 2 fit 9 electrons');
    // an empty or fractional charge, or a multiplicity below 1, is not written into an input file (review 2026-12-11)
    const refused = [];
    for (const [q, m] of [['', '2'], ['0.5', '2'], ['1', '0']]) {
      await p.fill('#charge', q); await p.fill('#mult', m);
      refused.push([q, m, await p.isDisabled('#saveFile'), await p.isDisabled('#copyText'), await p.isVisible('#saveError'), (await p.textContent('#saveError')).includes('整数'), await p.isHidden('#spinWarn')]);
    }
    await p.fill('#charge', '1'); await p.fill('#mult', '2');
    ok(refused.every(r => r.slice(2).every(Boolean)) && !(await p.isDisabled('#saveFile')) && await p.isHidden('#saveError'), `Gaussian input: a charge or multiplicity that is not a whole number is refused with the reason (${JSON.stringify(refused)})`);
    await p.selectOption('#format', 'mol');
    ok(await p.isVisible('#saveError') && (await p.textContent('#saveError')).length > 5 && await p.isDisabled('#saveFile'), `a file that cannot be written says why next to the buttons (${await p.textContent('#saveError')})`);
    await p.selectOption('#format', 'orca'); const inp = await saved(p, () => p.click('#saveFile'));
    ok(inp.name.endsWith('.inp') && inp.text.includes('* xyz 1 2\n  O ') && inp.text.endsWith('*\n') && /^! /m.test(inp.text), 'ORCA input file');
    await p.selectOption('#format', 'csv'); const csv = await saved(p, () => p.click('#saveFile'));
    ok(csv.name.endsWith('.csv') && csv.text.split('\r\n')[1] === 'TS 1: H2O / test,1,O,8,0.00000000,0.00000000,0.11730000', 'CSV file');
    // unit chosen on the page
    await p.selectOption('#format', 'xyz'); await p.selectOption('#unit', 'bohr');
    ok((await p.textContent('#preview')).includes('0.06207249') && (await p.textContent('#structureTable tbody td:nth-child(5)')).includes('Bohr'), 'choosing Bohr converts the coordinates (0.1173 bohr = 0.06207249 A)');
    // settings are kept, the pasted text is not
    await p.reload(); await p.waitForLoadState('load');
    ok((await p.inputValue('#paste')) === '' && (await p.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).join(' '))).includes('b3lyp/6-31g(d)') && !(await p.evaluate(() => JSON.stringify(localStorage))).includes('0.1173'), 'the route line is stored in the browser, the coordinates are not');
    // several structures in one file; unreadable lines and a count that does not fit
    await p.fill('#paste', `4\nA\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.75 72 -0.4692\n\nB\nH 0 0 0\nH 0 0 0.3\nHe 9 9 9\n`); await p.waitForSelector('#unread li');
    const warn = await p.$$eval('#warnings li.strong', l => l.map(x => x.textContent)), unread = await p.$$eval('#unread li', l => l.map(x => x.textContent));
    ok(warn.some(w => w.includes('A') && w.includes('4') && w.includes('2 個')) && warn.some(w => w.includes('H1–H2') && w.includes('0.30 Å')) && warn.some(w => w.includes('He3')), `count mismatch, close atoms and an isolated atom are reported (${warn.join(' | ')})`);
    ok(unread.length === 1 && unread[0].includes('5 行目') && unread[0].includes('H 0 -0.75 72 -0.4692') && unread[0].includes('どの数値が座標か決められません'), `the unreadable line is listed with its line number (${unread.join(' | ')})`);
    const all = await saved(p, () => p.click('#saveAll'));
    ok(all.name === 'structures.xyz' && all.text.startsWith('2\nA\nO') && all.text.includes('\n3\nB\nH'), 'all structures in one XYZ file');
    await p.click('#clear'); ok(await p.isHidden('#results') && await p.isVisible('#viewerEmpty'), 'Clear empties the page');
    const water = '3\nW\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n', shown = [];
    for (const format of ['mol', 'gjf']) {
      await p.fill('#paste', water); await p.waitForSelector('#quickSave', { state: 'visible' });
      await p.selectOption('#format', format); await p.fill('#mult', '2'); const id = format === 'mol' ? '#saveError' : '#spinWarn';
      const before = await p.isVisible(id); await p.click('#clear'); shown.push([id, before, await p.isHidden(id)]);
    }
    ok(shown.every(([, before, after]) => before && after), `Clear also hides the messages about saving (${JSON.stringify(shown)})`);
    ok(p.other.length === 0 && p.errors.length === 0, `no request to another host and no script error (${p.other.concat(p.errors).join(' ')})`);
    await p.ctx.close();
  }
  // 2b. files: opened with the button or dropped; the file name names a structure without a name
  {
    const p = await open('');
    const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await p.setInputFiles('#file', [file('h2o-opt.xyz', '3\n\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n'), file('ts1.gjf', '# opt\n\ntransition state\n\n0 1\nH 0.0 0.0 0.0\nH 0.0 0.0 0.9\n\n')]);
    await p.waitForSelector('#structureTable tbody tr:nth-child(2)');
    const rows = await p.$$eval('#structureTable tbody tr', r => r.map(x => [x.cells[0].textContent, x.cells[1].textContent]));
    ok(JSON.stringify(rows) === '[["h2o-opt","3"],["transition state","2"]]' && (await p.textContent('#fileStatus')) === '2 個のファイルを読み込みました。' && (await p.inputValue('#paste')).startsWith('=== h2o-opt.xyz ===\n3\n'), `two files are opened; names come from the file name or the title (${JSON.stringify(rows)})`);
    await p.setInputFiles('#file', [{ name: 'a.chk', mimeType: 'application/octet-stream', buffer: Buffer.from([71, 0, 0, 1, 2, 0, 3]) }]);
    await p.waitForFunction(() => document.querySelector('#fileStatus').textContent.includes('a.chk'));
    ok((await p.textContent('#fileStatus')) === 'a.chk はテキストのファイルではありません。' && rows.length === (await p.$$('#structureTable tbody tr')).length, 'a binary file is refused and the page stays as it was');
    // a PDF is refused with what to do instead: without a null character, without .pdf in its name, and over the size limit
    const before = await p.inputValue('#paste'), pdf = '%PDF-1.7\n1 0 obj\n<< >>\nendobj\n';
    for (const [name, body] of [['si.pdf', pdf], ['si-copy', pdf], ['big.pdf', pdf + ' '.repeat(11 * 1024 * 1024)]]) {
      await p.setInputFiles('#file', [file(name, body)]);
      await p.waitForFunction(n => document.querySelector('#fileStatus').textContent.startsWith(n + ' '), name);
      ok((await p.textContent('#fileStatus')) === `${name} は PDF なので開けません。PDF の座標をコピーして貼り付けてください。` && (await p.inputValue('#paste')) === before, `a PDF is refused and the input stays as it was (${name})`);
    }
    const dt = await p.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['C 0 0 0\nO 0 0 1.13\n'], 'co.xyz', { type: 'text/plain' })); return d; });
    await p.dispatchEvent('#inputPane', 'drop', { dataTransfer: dt }); await p.waitForFunction(() => document.querySelector('#structureTable tbody tr td')?.textContent === 'co');
    ok((await p.textContent('#structureTable tbody tr td:nth-child(3)')) === 'CO', 'a dropped file is read');
    // a CIF over 10 MB: its reflection data is left out, and the structure is read; other files stay limited to 10 MB
    {
      const cell = '_cell_length_a 5\n_cell_length_b 5\n_cell_length_c 5\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\n';
      const atoms = 'loop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nO1 O 0 0 0.0235\nH1 H 0 0.1514 -0.0938\nH2 H 0 -0.1514 -0.0938\n';
      const hkl = '   1   2   3   1234.56   12.34\n'.repeat(400000);
      await p.setInputFiles('#file', [file('big.cif', `data_big\n${cell}${atoms}_shelx_hkl_file\n;\n${hkl};\n`)]);
      await p.waitForFunction(() => document.querySelector('#structureTable tbody tr td')?.textContent === 'big');
      const st = await p.textContent('#fileStatus'), box = (await p.inputValue('#paste')).length;
      ok(st.includes('big.cif の回折データ・埋め込まれたファイルなど 400001 行は') && box < 2000 && (await p.textContent('#structureTable tbody tr td:nth-child(3)')) === 'H2O', `a 12 MB CIF is read without its reflection data (${st}; ${box} characters in the box)`);
      await p.setInputFiles('#file', [file('big.xyz', '3\n\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n' + '\n'.repeat(11 * 1024 * 1024))]);
      await p.waitForFunction(() => document.querySelector('#fileStatus').textContent.includes('big.xyz'));
      ok((await p.textContent('#fileStatus')) === 'big.xyz は大きすぎます（合計 10 MB まで。CIF は 1 ファイル 50 MB まで）。', 'other files over 10 MB are refused');
    }
    // other formats: a PDB file and a two-dimensional MOL file, each read in its own format
    await p.setInputFiles('#file', [file('hoh.pdb', 'HETATM    1  O   HOH A   1       0.000   0.000   0.117  1.00  0.00           O\nHETATM    2  H1  HOH A   1       0.000   0.757  -0.469  1.00  0.00           H\nHETATM    3  H2  HOH A   1       0.000  -0.757  -0.469  1.00  0.00           H\nEND\n'),
      file('drawn.mol', 'ethene\n  made-up\n\n  2  1  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\n    1.3300    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\n    2.0000    1.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  2  0\nM  END\n'.replace('  2  1  0', '  3  1  0'))]);
    await p.waitForFunction(() => document.querySelector('#structureTable tbody tr td')?.textContent === 'hoh');
    const rows2 = await p.$$eval('#structureTable tbody tr', r => r.map(x => [x.cells[0].textContent, x.cells[2].textContent]));
    const warn = await p.textContent('#warnings');
    ok(JSON.stringify(rows2) === '[["hoh","H2O"],["ethene","C2O"]]' && warn.includes('ファイルの形式を判別して読みました：PDB、MOL/SDF') && warn.includes('ethene：すべての原子の z が 0 です'), `PDB and MOL files are read in their formats; a flat structure is pointed out (${JSON.stringify(rows2)})`);
    ok(p.other.length === 0 && p.errors.length === 0, `files: no request to another host and no script error (${p.other.concat(p.errors).join(' ')})`);
    await p.ctx.close();
  }
  // 3. languages
  {
    const p = await open('?x=1'); const before = p.url();
    await Promise.all([p.waitForURL(u => u.toString() !== before), p.click('#langEn')]); await p.waitForLoadState('load');
    const u = new URL(p.url());
    ok(u.pathname === '/coord3d/en/' && u.searchParams.get('x') === '1' && (await p.evaluate(() => document.documentElement.lang)) === 'en' && (await p.title()) === 'Coord3D (3D Viewer and Converter for Molecular Coordinates)', `English button opens the English page (${p.url()})`);
    const gap = await p.$eval('h1.brand', h => { const r = document.createRange(); r.selectNodeContents(h.childNodes[1]); return h.querySelector('.brand-sub').getBoundingClientRect().left - r.getBoundingClientRect().right; });
    ok(gap >= 3, `a space is shown between Coord3D and the English subtitle (${gap.toFixed(1)} px)`);
    ok((await p.getAttribute('header a.home-link', 'href')) === '../../en/tools.html' && (await p.getAttribute('footer a[data-home="index"]', 'href')) === '../../en/index.html', 'links of the English page go to the English personal pages');
    await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    ok((await p.textContent('#summary')) === 'Read 2 structures with 12 atoms.' && (await p.textContent('.privacy-note')).includes('nothing you paste or open is sent anywhere'), 'English report and privacy note');
    ok(!(await p.evaluate(() => document.querySelector('main').innerText)).match(/[぀-ヿ一-鿿]/), 'no Japanese text on the English page');
    await p.goto(`${BASE}/coord3d/en/?lang=ja`); await p.waitForURL(x => new URL(x).pathname === '/coord3d/'); ok(!p.url().includes('lang='), '?lang=ja on the English page opens the Japanese page');
    await p.ctx.close();
  }
  // 4. phone width, and text at 150 %
  let wideSeen = 0;
  for (const [name, opts, big] of [['390 px', { viewport: { width: 390, height: 800 } }, false], ['390 px, text 150 %', { viewport: { width: 390, height: 800 } }, true], ['1280 px, text 150 %', { viewport: { width: 1280, height: 800 } }, true], ['1280 px', { viewport: { width: 1280, height: 800 } }, false]]) {
    for (const path of ['', 'en/']) {
      const p = await open(path, opts);
      if (big) await p.addStyleTag({ content: 'html{font-size:150%}' });
      await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.selectOption('#format', 'gjf');
      const over = await overflow(p);
      const cut = await p.$$eval('button:not([hidden]), select, input, textarea, #viewer', (els, w) => els.filter(e => e.offsetParent && !e.closest('.tableWrap')).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > w + 1; }).map(e => e.id || e.textContent), opts.viewport.width);
      ok(over <= 0 && cut.length === 0, `${name} (${path || 'ja'}): no horizontal overflow, no control cut off (${over}; ${cut.join(', ')})`);
      // a table that scrolls sideways takes the keyboard focus and has a name
      await p.click('#atomDetails summary'); await p.waitForTimeout(100);
      const wraps = await p.$$eval('.tableWrap', els => els.filter(e => e.offsetParent).map(e => [e.scrollWidth > e.clientWidth + 1, e.tabIndex, e.getAttribute('role'), e.getAttribute('aria-label')]));
      if (wraps.some(w => w[0])) wideSeen++;
      ok(wraps.length === 2 && wraps.every(([wide, tab, role, label]) => (wide ? tab === 0 && role === 'region' && /\S/.test(label || '') : tab === -1 && role === null)), `${name} (${path || 'ja'}): tables that scroll sideways can be focused and are named (${JSON.stringify(wraps)})`);
      await p.ctx.close();
    }
  }
  ok(wideSeen > 0 && wideSeen < 8, `a table scrolls sideways at some widths, not at all (${wideSeen} of 8)`);
  // 4b. notes of the report are counted above the view and link to it
  {
    const p = await open('');
    await p.fill('#paste', 'C 0 0 0\nC 0.3 0 0\n'); await p.waitForTimeout(500);
    const link = await p.evaluate(() => { const l = document.querySelector('#warnLink'); return [document.querySelector('#viewInfo').textContent + ' · ' + document.querySelector('#readSummary').textContent, l.hidden, l.textContent, l.classList.contains('flag'), document.querySelector('#pickBox').hidden]; });
    ok(link[0] === '構造 1 · 読み取り結果1構造2原子C2分子量 24.02単位 Å' && !link[1] && /^読み取りの報告：\d+ 件$/.test(link[2]) && link[3] && link[4], `one structure: name, formula and a flagged link to the report (${JSON.stringify(link)})`);
    await p.click('#warnLink'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => Math.abs(document.querySelector('#report').getBoundingClientRect().top) < 40), 'the link goes to the report');
    await p.ctx.close();
  }
  // 4c. dragging turns the view about screen axes, the same amount in both directions; a click still picks an atom
  {
    const p = await open('');
    // the viewer object of 3Dmol.js, for reading the view (test only)
    await p.evaluate(() => { const P = window.$3Dmol.GLViewer.prototype, show = P.show; P.show = function (...a) { window.__viewer = this; return show.apply(this, a); }; });
    await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForFunction(() => !!window.__viewer);
    await p.locator('#viewer').scrollIntoViewIfNeeded();
    const box = await p.locator('#viewer').boundingBox(), short = Math.min(box.width, box.height); let cx, cy;
    // turn between two views: [axis x, y, z, angle in degrees], with q1 = turn * q0
    const turn = async moves => {
      const q0 = await p.evaluate(() => window.__viewer.getView().slice(4));
      { const b = await p.locator('#viewer').boundingBox(); cx = b.x + b.width / 2; cy = b.y + b.height / 2; } // after any scrolling
      await p.mouse.move(cx, cy); await p.mouse.down(); for (const [x, y] of moves) await p.mouse.move(cx + x, cy + y, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(50);
      const [a, b, c, d] = await p.evaluate(() => window.__viewer.getView().slice(4)), [e, f, g, h] = [-q0[0], -q0[1], -q0[2], q0[3]];
      const m = [a * h + d * e + b * g - c * f, b * h + d * f + c * e - a * g, c * h + d * g + a * f - b * e, d * h - a * e - b * f - c * g], sg = Math.sign(m[3]) || 1, n = Math.hypot(m[0], m[1], m[2]) || 1;
      return [...m.slice(0, 3).map(v => sg * v / n), 2 * Math.acos(Math.min(1, Math.abs(m[3]))) * 180 / Math.PI];
    };
    // a click on an atom picks it (modelToScreen gives page coordinates, the mouse takes window coordinates; an atom
    // behind another one picks the front one)
    await p.locator('#viewer').scrollIntoViewIfNeeded();
    const spots = await p.evaluate(() => { const v = window.__viewer; return v.getModel().selectedAtoms({}).map(a => { const q = v.modelToScreen({ x: a.x, y: a.y, z: a.z }); return { x: q.x - scrollX, y: q.y - scrollY, serial: a.serial }; }); });
    let hit = '';
    for (const at of spots) { await p.mouse.click(at.x, at.y); await p.waitForTimeout(150); hit = await p.textContent('#picked'); if (/^原子 \d+：/.test(hit)) break; }
    ok(/^原子 \d+：/.test(hit), `a click on an atom still picks it (${hit})`);
    const right = await turn([[40, 0]]), down = await turn([[0, 40]]), want = 40 * 180 / short;
    ok(Math.abs(right[3] - want) < 0.5 && right[1] > 0.99 && Math.abs(down[3] - want) < 0.5 && down[0] > 0.99, `a drag across the shorter side turns 180°, the same for both directions (${right[3].toFixed(2)}°, ${down[3].toFixed(2)}°, expected ${want.toFixed(2)}°)`);
    const square = await turn([[60, 0], [60, 60], [0, 60], [1, 0]]);
    ok(square[3] > 5, `turns add up along the path: a square drag ending next to its start leaves a turn (${square[3].toFixed(2)}°)`);
    const zoom = await p.evaluate(() => window.__viewer.getView()[3]); await p.keyboard.down('Shift'); await turn([[0, 40]]); await p.keyboard.up('Shift');
    ok(await p.evaluate(z => window.__viewer.getView()[3] !== z, zoom), 'Shift and drag still zooms (3Dmol.js)');
    // Shift pressed during a turn: 3Dmol.js zooms from that point, as much as a Shift-drag of the same length
    const saved = await p.evaluate(() => window.__viewer.getView());
    const zoomBy = async before => {
      await p.evaluate(v => window.__viewer.setView(v), saved); await p.mouse.move(cx, cy); await p.mouse.down();
      if (before) await p.mouse.move(cx + before, cy, { steps: 5 });
      await p.keyboard.down('Shift'); const q = await p.evaluate(() => window.__viewer.getView());
      await p.mouse.move(cx + before, cy + 40, { steps: 5 }); await p.keyboard.up('Shift'); await p.mouse.up(); await p.waitForTimeout(50);
      const v = await p.evaluate(() => window.__viewer.getView()); return [v[3] - q[3], v.slice(4).every((x, i) => Math.abs(x - q[4 + i]) < 1e-9)];
    };
    const [plain] = await zoomBy(0), [mid, kept] = await zoomBy(80);
    ok(Math.abs(mid - plain) < 1e-6 * Math.max(1, Math.abs(plain)) && plain !== 0 && kept, `Shift pressed during a turn zooms as a Shift-drag does and keeps the turn (${plain.toFixed(3)}, ${mid.toFixed(3)})`);
    ok(!p.errors.length, `no page errors (${p.errors.join('; ')})`);
    await p.ctx.close();
  }
  // 4b. (+)-catechin example: the input is empty at first; Bohr chosen before is reset to Å; own text can be restored
  for (const lang of ['', 'en/']) {
    const p = await open(lang + 'index.html', { keepSettingsClosed: true });
    ok((await p.inputValue('#paste')) === '' && !(await p.evaluate(() => document.querySelector('#viewSettings').open)), `${lang || 'ja/'}: the input is empty at start and the display settings are folded`);
    await p.click('#example');
    const items = await p.$$eval('[data-example]', b => b.map(x => x.dataset.example + ':' + x.textContent));
    ok(items[0] === (lang ? 'catechin:(+)-Catechin' : 'catechin:(+)-カテキン') && items[1].startsWith('ethanol:') && items[2].startsWith('sideBySide:'), `examples: catechin first, then the two PDF copies (${items.join(' | ')})`);
    await p.click('[data-example="sideBySide"]'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    const side = await p.$$eval('#structureTable tbody tr', r => r.map(x => [...x.cells].slice(0, 3).map(c => c.textContent.trim()).join(' ')));
    ok(side.join(' | ') === 'Ethane 8 C2H6 | Water 3 H2O', `the side-by-side example reads two structures (${side.join(' | ')})`);
    // the other ways text comes out of a PDF: no line breaks, column by column, one value per line
    for (const [key, want] of [['oneLine', 'Methanol 6 CH4O | Dimethyl ether 9 C2H6O'], ['columns', 'Acetic acid 8 C2H4O2'], ['cells', 'Acetonitrile 6 C2H3N | Methylamine 7 CH5N']]) {
      await p.click('#example'); await p.click(`[data-example="${key}"]`); await p.waitForTimeout(400);
      const got = await p.$$eval('#structureTable tbody tr', r => r.map(x => [...x.cells].slice(0, 3).map(c => c.textContent.trim()).join(' ')));
      ok(got.join(' | ') === want, `the example "${key}" is read (${got.join(' | ')})`);
    }
    await p.click('#clear');
    await p.fill('#paste', WATER); await p.waitForTimeout(400);
    await p.selectOption('#unit', 'bohr'); await p.waitForTimeout(200);
    await p.click('#example'); await p.click('[data-example="catechin"]'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const L = document.querySelector('#paste').value.split('\n'), x = i => L[i].trim().split(/\s+/).slice(1).map(Number), a = x(2), b = x(3);
      return [document.querySelector('#unit').value, document.querySelector('#structureTable tbody tr').cells[1].textContent, document.querySelector('#structureTable tbody tr').cells[2].textContent, document.querySelector('#structureTable tbody tr').cells[4].textContent, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]).toFixed(4), document.querySelector('#readSummary').textContent, document.querySelector('#exampleMenu').open]; });
    ok(r[0] === 'auto' && r[1] === '35' && r[2] === 'C15H14O6' && r[3] === 'Å' && r[4] === '1.3888' && r[5].includes('290.27') && !r[6], `catechin after Bohr: read in Å, 35 atoms, C15H14O6, first C–C 1.3888 Å (${JSON.stringify(r)})`);
    ok(await p.isVisible('#exampleUndo'), 'replacing typed coordinates offers to restore them');
    await p.click('#undoExample'); await p.waitForTimeout(300);
    const back = await p.evaluate(() => [document.querySelector('#unit').value, document.querySelector('#structureTable tbody tr').cells[4].textContent]);
    ok((await p.inputValue('#paste')) === WATER && await p.isHidden('#exampleUndo') && back[0] === 'bohr' && back[1] !== 'Å', `the typed coordinates come back with the unit chosen before (Bohr) (${JSON.stringify(back)})`);
    await p.click('#example'); await p.click('[data-example="catechin"]'); await p.click('#example'); await p.click('[data-example="catechin"]'); await p.waitForTimeout(300);
    ok((await p.$eval('#structureTable tbody tr', tr => tr.cells[1].textContent)) === '35', 'the same example can be chosen again');
    ok(!p.errors.length && !p.other.length, `no page errors or outside requests (${p.errors.concat(p.other).join('; ')})`);
    await p.ctx.close();
  }
  // 4c. examples one after another keep the user's input; a file read that finishes late does not overwrite a newer input;
  //     a MOL file whose bond table contradicts the result is not saved as MOL/SDF (review 2026-12)
  {
    const p = await open('', { keepSettingsClosed: true });
    const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    const pick = async key => { await p.click('#example'); await p.click(`[data-example="${key}"]`); await p.waitForTimeout(250); };
    await p.fill('#paste', WATER); await p.selectOption('#unit', 'bohr'); await p.waitForTimeout(300);
    await pick('catechin'); await pick('ethanol');
    ok(await p.isVisible('#exampleUndo') && (await p.textContent('#undoExample')) === '前の入力に戻す', 'after two examples the own input can still be restored');
    await p.click('#undoExample'); await p.waitForTimeout(300);
    ok((await p.inputValue('#paste')) === WATER && (await p.inputValue('#unit')) === 'bohr', 'two examples later, the own text and unit come back');
    await pick('catechin');
    await p.setInputFiles('#file', [file('co.xyz', 'C 0 0 0\nO 0 0 1.13\n')]); await p.waitForFunction(() => document.querySelector('#structureTable tbody tr td')?.textContent === 'co');
    ok(await p.isHidden('#exampleUndo'), 'an opened file drops the restore point of the example');
    // slow reads: an example, typing or Clear while a file is read wins over the file
    await p.evaluate(() => { const orig = File.prototype.text; File.prototype.text = function () { return new Promise(r => setTimeout(() => r(orig.call(this)), 700)); }; });
    const order = [];
    for (const [what, act] of [['example', () => pick('catechin')], ['typing', () => p.fill('#paste', WATER)], ['clear', () => p.click('#clear')]]) {
      await p.setInputFiles('#file', [file('late.xyz', 'C 0 0 0\nO 0 0 1.13\n')]); await p.waitForTimeout(100);
      await act(); const now = await p.inputValue('#paste'); await p.waitForTimeout(1100);
      order.push([what, (await p.inputValue('#paste')) === now, !(await p.textContent('#fileStatus')).includes('1 ')]);
    }
    ok(order.every(([, kept, quiet]) => kept && quiet), `a late file read does not replace a newer input (${JSON.stringify(order)})`);
    // a failed read leaves the input as it was
    await p.fill('#paste', WATER); await p.waitForTimeout(300);
    await p.setInputFiles('#file', [{ name: 'b.chk', mimeType: 'application/octet-stream', buffer: Buffer.from([71, 0, 0, 1]) }]); await p.waitForTimeout(1100);
    ok((await p.inputValue('#paste')) === WATER && (await p.textContent('#fileStatus')).includes('b.chk'), 'a file that cannot be read leaves the input as it was');
    await p.evaluate(() => { delete File.prototype.text; });
    // C=O without H in a MOL file: MOL, SDF and MOL2 are refused with the reason, XYZ is still saved; the SDF of all
    // structures leaves it out; all-H CH2O and CO with its charges are written
    const mol = (name, atoms, bonds, extra = '') => [name, '  test              3D', '', `${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
      ...atoms.map(([e, x, y, z]) => `${x.toFixed(4).padStart(10)}${y.toFixed(4).padStart(10)}${z.toFixed(4).padStart(10)} ${e.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`),
      ...bonds.map(([a, b, t]) => `${String(a).padStart(3)}${String(b).padStart(3)}${String(t).padStart(3)}  0  0  0  0`), ...(extra ? [extra] : []), 'M  END', '$$$$'].join('\n');
    const sdf = [mol('carbonyl', [['C', 0, 0, -0.6], ['O', 0, 0, 0.6]], [[1, 2, 2]]),
      mol('CH2O', [['C', 0, 0, 0], ['O', 0, 0, 1.205], ['H', 0.943, 0, -0.588], ['H', -0.943, 0, -0.588]], [[1, 2, 2], [1, 3, 1], [1, 4, 1]]),
      mol('CO', [['C', 0, 0, 0], ['O', 0, 0, 1.128]], [[1, 2, 3]], 'M  CHG  2   1  -1   2   1')].join('\n') + '\n';
    await p.click('#viewSettings summary').catch(() => {});
    await p.fill('#paste', sdf); await p.waitForTimeout(500);
    const refused = [];
    for (const f of ['mol', 'sdf', 'mol2']) { await p.selectOption('#format', f); refused.push([f, await p.isDisabled('#saveFile'), await p.isDisabled('#copyText'), await p.textContent('#saveError')]); }
    ok(refused.every(r => r[1] && r[2] && r[3].includes('入力の C1=O2 と推定結果の C1≡O2 が一致しません') && r[3].includes('XYZ')), `MOL/SDF/MOL2 of C=O without H: refused with the reason (${JSON.stringify(refused)})`);
    await p.selectOption('#format', 'sdf');
    const all = await saved(p, () => p.click('#saveAll'));
    ok((await p.textContent('#saveAllNote')).includes('carbonyl') && (all.text.match(/\$\$\$\$/g) || []).length === 2 && !all.text.startsWith('carbonyl') && /^  1  2  2  0/m.test(all.text) && /M  CHG  2   1  -1   2   1/.test(all.text), `the SDF of all structures leaves the contradicting one out and keeps C=O of CH2O and the charges of CO (${(await p.textContent('#saveAllNote'))})`);
    await p.selectOption('#format', 'xyz'); const xyz = await saved(p, () => p.click('#saveFile'));
    ok(xyz.text.startsWith('2\ncarbonyl'), 'XYZ of the same structure is saved');
    await p.selectOption('#structureSelect', '1'); await p.selectOption('#format', 'mol'); await p.waitForTimeout(200);
    const ch2o = await saved(p, () => p.click('#saveFile'));
    ok(/^  1  2  2  0/m.test(ch2o.text) && !ch2o.text.includes('M  CHG'), 'MOL of CH2O with all H keeps C=O and no charges');
    ok(!p.errors.length && !p.other.length, `no page errors or outside requests (${p.errors.concat(p.other).join('; ')})`);
    await p.ctx.close();
  }
  // 5. keyboard only: example, structure, format, save
  {
    const p = await open('');
    await p.focus('#example'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    await p.focus('#structureTable tbody tr:nth-child(2) .select'); await p.keyboard.press('Enter');
    ok((await p.inputValue('#name')) === 'Water', 'keyboard: a structure is chosen with Enter');
    const outline = await p.$eval('#saveFile', e => { e.focus(); return e.matches(':focus-visible') || document.activeElement === e; });
    const file = await saved(p, () => p.keyboard.press('Enter'));
    ok(outline && file.name === 'Water.xyz', 'keyboard: the file is saved with Enter');
    await p.ctx.close();
  }
  // 7. measuring: two to four atoms in a row give a distance, an angle and a dihedral; the mirror image
  {
    const p = await open('');
    await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForSelector('#atomTable tbody tr', { state: 'attached' }); await p.click('#atomDetails summary');
    const pickRow = async n => { await p.click(`#atomTable tbody tr:nth-child(${n}) .pick`); await p.waitForTimeout(100); return p.textContent('#picked'); };
    await pickRow(1); const d = await pickRow(2), a = await pickRow(3), w = await pickRow(4);
    ok(/^距離 C1–C2：1\.\d{3} Å$/.test(d) && /^角度 C1–C2–O3：1\d\d\.\d°$/.test(a) && /^二面角 C1–C2–O3–H4：-?\d{1,3}\.\d°$/.test(w), `picked atoms give a distance, an angle and a dihedral (${d} / ${a} / ${w})`);
    ok((await p.$$eval('#atomTable tbody tr.picked', r => r.length)) === 4, 'the four atoms are marked in the list');
    const back = await pickRow(4);
    ok(back.startsWith('角度 C1–C2–O3'), `clicking the last atom again takes it off (${back})`);
    await pickRow(4); const fifth = await pickRow(5);
    ok(/^原子 5：H/.test(fifth), `a fifth atom starts again (${fifth})`);
    await pickRow(5);
    ok((await p.textContent('#picked')).startsWith('原子をクリックすると'), 'clicking the only picked atom again clears the pick');
    const marked = () => p.$$eval('#atomTable tbody tr.picked', r => r.length);
    ok(await p.isHidden('#clearPick'), 'no clear button without a pick');
    await pickRow(1); await pickRow(2); await pickRow(3);
    ok(await p.isVisible('#clearPick'), 'the clear button shows with a pick');
    await p.click('#clearPick'); await p.waitForTimeout(100);
    ok((await p.textContent('#picked')).startsWith('原子をクリックすると') && (await marked()) === 0 && await p.isHidden('#clearPick') && await p.evaluate(() => document.activeElement.id === 'viewer'), 'the clear button takes off all the picked atoms and leaves the focus in the view');
    await pickRow(1); await pickRow(2); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ok((await p.textContent('#picked')).startsWith('原子をクリックすると') && (await marked()) === 0, 'Esc takes off all the picked atoms');
    await pickRow(1); await p.focus('#name'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ok((await marked()) === 1, 'Esc in a text field keeps the pick');
    await p.focus('#viewer'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    // the window-filling view: the first Esc takes off the pick, the second leaves the view
    await pickRow(1); await p.evaluate(() => document.querySelector('.viewer-box').classList.add('full'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const first = await p.evaluate(() => document.querySelector('.viewer-box').classList.contains('full'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ok(first && (await marked()) === 0 && !(await p.evaluate(() => document.querySelector('.viewer-box').classList.contains('full'))), 'in the window-filling view Esc first takes off the pick, then leaves the view');
    const xs = () => p.$$eval('#atomTable tbody tr', r => r.map(x => x.cells[2].textContent));
    const x0 = await xs(); await p.click('#mirror'); await p.waitForTimeout(300);
    const opts = await p.$$eval('#structureSelect option', o => o.map(x => x.textContent)), x1 = await xs();
    ok(opts.join(',') === 'Ethanol,Water,Ethanol（鏡像）' && (await p.inputValue('#structureSelect')) === '2' && x1.every((v, k) => Number(v) === -Number(x0[k])), `the mirror image is added as another structure (${opts.join(',')})`);
    // the previous and next structure: the buttons in the view, left and right, Shift + left and right in the view
    const pos = async () => [await p.textContent('#structPos'), await p.inputValue('#structureSelect')].join(' ');
    ok(await p.isVisible('#structNav') && (await pos()) === '3 / 3 2', `the structure buttons show with several structures (${await pos()})`);
    await p.click('#nextStruct'); await p.waitForTimeout(150); const wrapped = await pos();
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(150); const back3 = await pos();
    await p.focus('#viewer'); await p.keyboard.press('Shift+ArrowRight'); await p.waitForTimeout(150); const shifted = await pos();
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); const turned = await pos();
    ok(wrapped === '1 / 3 0' && back3 === '3 / 3 2' && shifted === '1 / 3 0' && turned === '1 / 3 0', `next and previous go round, Shift + arrows switch in the view, arrows alone turn it (${wrapped} / ${back3} / ${shifted} / ${turned})`);
    await p.focus('#name'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
    ok((await pos()) === '1 / 3 0', 'arrows in a text field do not switch structures');
    // the measured value in the view, on and off
    await pickRow(1); await pickRow(2);
    // the buttons in the view show on hover: keep the mouse off the view so only the drawing is compared
    // compare the pixels of the drawing with a small tolerance (antialiasing at the edges may differ between draws)
    const shot = async () => { await p.mouse.move(0, 0); await p.waitForTimeout(150); return p.evaluate(() => { const c = document.querySelector('#viewer canvas'), g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); return Array.from(x.getImageData(0, 0, g.width, g.height).data); }); };
    const differ = (a, b) => { let n = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) > 24 || Math.abs(a[k + 1] - b[k + 1]) > 24 || Math.abs(a[k + 2] - b[k + 2]) > 24) n++; return n; };
    const on = await shot(); await p.uncheck('#showMeasure'); await p.waitForTimeout(200); const off = await shot();
    await p.check('#showMeasure'); await p.waitForTimeout(200); const on2 = await shot();
    const dOff = differ(on, off), dOn = differ(on, on2);
    ok(dOff > 200 && dOn < 20 && (await p.evaluate(() => JSON.parse(localStorage.getItem('coord3d-settings')).showMeasure)) === true, `the measured value is drawn in the view and can be turned off and on (${dOff} / ${dOn} pixels differ)`);
    ok(!p.errors.length, `no page errors (${p.errors.join('; ')})`);
    await p.ctx.close();
  }
  // 8. comparing two structures: side by side with linked views, or overlaid; RMSD after superposition (made-up ethanol;
  //    the second is the first turned 90 degrees about z and moved, so the RMSD is 0), methanol cannot be superposed
  {
    const A = [['C', -0.8544, 0.2235, 0.2418], ['C', 0.3871, -0.3585, -0.4015], ['O', 1.5316, 0.3843, -0.0073], ['H', -1.7476, -0.3278, -0.0651], ['H', -0.9749, 1.2758, -0.0359], ['H', -0.7771, 0.1892, 1.3335], ['H', 0.5283, -1.4032, -0.1080], ['H', 0.3103, -0.3138, -1.4917], ['H', 1.5966, 0.3305, 0.9614]];
    const B = A.map(([e, x, y, z]) => [e, (-y + 5).toFixed(4), (x - 2).toFixed(4), (z + 1).toFixed(4)]);
    const M = [['C', -0.7, 0.0, 0.0], ['O', 0.7, 0.0, 0.0], ['H', -1.06, 1.03, 0.0], ['H', -1.06, -0.51, 0.89], ['H', -1.06, -0.51, -0.89], ['H', 1.03, -0.9, 0.0]];
    const xyz = (name, rows) => `${rows.length}\n${name}\n${rows.map(r => r.join(' ')).join('\n')}\n`;
    for (const [w, h] of [[1280, 900], [390, 844]]) {
      const p = await open(''); await p.setViewportSize({ width: w, height: h });
      ok(await p.isHidden('#compareControls'), `${w}: no comparison for one structure`);
      await p.fill('#paste', xyz('conf A', A) + xyz('conf B', B) + xyz('methanol', M)); await p.waitForTimeout(500);
      ok(await p.isVisible('#compareControls') && await p.isDisabled('#compareMode') && await p.isHidden('#viewer2'), `${w}: one view until a structure is chosen to compare`);
      ok((await p.$$eval('#compareWith option', o => o.map(x => x.textContent))).join('|') === 'なし（1画面）|2: conf B|3: methanol', `${w}: the structures other than the one shown can be compared`);
      await p.selectOption('#compareWith', '1'); await p.waitForTimeout(400);
      const box = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(); return { pair: document.querySelector('.viewer-box').classList.contains('pair'), a: r('viewer'), b: r('viewer2') }; });
      const beside = w > 820 ? Math.abs(box.a.top - box.b.top) < 2 && box.b.left >= box.a.right - 1 : Math.abs(box.a.left - box.b.left) < 2 && box.b.top >= box.a.bottom - 1;
      ok(box.pair && beside && box.b.width > 100 && box.b.height > 100, `${w}: two views ${w > 820 ? 'side by side' : 'one above the other'} (${JSON.stringify(box)})`);
      ok((await p.textContent('#compareInfo')) === '水素以外の原子 3 個で重ねた RMSD：0.000 Å' && (await p.textContent('#tag1')) === '1: conf A' && (await p.textContent('#tag2')) === '2: conf B', `${w}: names on the views and the RMSD (${await p.textContent('#compareInfo')})`);
      const pix = id => p.evaluate(id => { const c = document.querySelector(`#${id} canvas`), g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); return Array.from(x.getImageData(0, 0, g.width, g.height).data.filter((v, i) => i % 97 === 0)).join(); }, id);
      ok(await pix('viewer') === await pix('viewer2'), `${w}: the second structure, superposed, looks the same as the first`);
      ok(await overflow(p) <= 0, `${w}: no sideways scroll with two views`);
      if (w > 820) {
        // dragging the second view turns the first too
        const before = await pix('viewer'), r = box.b;
        await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width / 2 + 90, r.y + r.height / 2 + 20, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
        ok(before !== await pix('viewer') && await pix('viewer') === await pix('viewer2'), 'dragging one view turns both the same way');
        const png = await saved(p, () => p.click('#savePng')), pw = png.bytes.readUInt32BE(16), ph = png.bytes.readUInt32BE(20);
        const one = await p.evaluate(() => [document.querySelector('#viewer canvas').width, document.querySelector('#viewer canvas').height]);
        ok(png.name === 'conf_A_conf_B.png' && pw === 2 * one[0] && ph === one[1], `the image has both views side by side (${png.name} ${pw} x ${ph}, one view ${one})`);
        // picking an atom marks it in both views
        await p.click('#atomDetails summary'); await p.click('#atomTable tbody tr:nth-child(1) .pick'); await p.click('#atomTable tbody tr:nth-child(2) .pick'); await p.waitForTimeout(200);
        ok(await pix('viewer') === await pix('viewer2'), 'picked atoms and their distance are shown in both views');
        await p.keyboard.press('Escape');
        // unlinked, each view turns on its own; linking again or resetting the view gives the second view the first one's
        const drag2 = async () => { await p.$eval('#viewer2', e => e.scrollIntoView({ block: 'center' })); const q = await p.evaluate(() => document.getElementById('viewer2').getBoundingClientRect().toJSON()); await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await p.mouse.down(); await p.mouse.move(q.x + q.width / 2 - 70, q.y + q.height / 2 + 40, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200); };
        ok(await p.isEnabled('#linkViews') && await p.isChecked('#linkViews'), 'the views are linked by default');
        await p.uncheck('#linkViews'); const first = await pix('viewer'), second = await pix('viewer2'); await drag2();
        ok(await pix('viewer') === first && await pix('viewer2') !== second, 'unlinked: dragging the second view turns it alone');
        const turned = await pix('viewer2'); await p.click('#atomTable tbody tr:nth-child(1) .pick'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
        ok(await pix('viewer2') === turned && await pix('viewer') === first, 'unlinked: picking an atom keeps the second view as turned');
        await p.check('#linkViews'); await p.waitForTimeout(200);
        ok(await pix('viewer') === first && await pix('viewer2') === first, 'linked again: the second view takes the first view');
        await p.uncheck('#linkViews'); await drag2(); await p.click('#resetView'); await p.waitForTimeout(200);
        ok(await pix('viewer') === await pix('viewer2'), 'unlinked: resetting the view resets both views'); await p.check('#linkViews');
        await p.selectOption('#compareMode', 'overlay'); await p.waitForTimeout(300);
        ok(await p.isHidden('#viewer2') && await p.isVisible('#tag2') && (await p.getAttribute('#tag2', 'class')).includes('overlay') && await p.isDisabled('#linkViews'), 'overlay: one view, the name of the second structure with its color');
        await p.selectOption('#structureSelect', '1'); await p.waitForTimeout(300);
        ok((await p.textContent('#tag1')) === '2: conf B' && (await p.textContent('#tag2')) === '1: conf A', 'choosing the structure compared as the one shown swaps the two');
        await p.selectOption('#compareWith', '2'); await p.waitForTimeout(300);
        ok((await p.textContent('#compareInfo')) === '元素の並びが同じでないため、重ね合わせはせず、中心だけをそろえています。', 'structures with other elements are only centered');
        await p.selectOption('#compareWith', '-1'); await p.waitForTimeout(300);
        ok(await p.isHidden('#tag1') && await p.isHidden('#compareInfo') && !(await p.evaluate(() => document.querySelector('.viewer-box').classList.contains('pair'))), 'no comparison: one view as before');
        // the comparison goes on with the same two structures while the text is edited, and ends when one of them is not in the new text
        const E = [['C', 0.76, 0, 0], ['C', -0.76, 0, 0], ['H', 1.16, 1.02, 0], ['H', 1.16, -0.51, 0.88], ['H', 1.16, -0.51, -0.88], ['H', -1.16, -1.02, 0], ['H', -1.16, 0.51, 0.88], ['H', -1.16, 0.51, -0.88]];
        await p.fill('#paste', xyz('conf A', A) + xyz('conf B', B) + xyz('methanol', M)); await p.waitForTimeout(400); await p.selectOption('#structureSelect', '0'); await p.selectOption('#compareWith', '2'); await p.waitForTimeout(300);
        await p.fill('#paste', xyz('ethane', E) + xyz('conf A', A) + xyz('methanol', M)); await p.waitForTimeout(500);
        ok((await p.textContent('#tag1')) === '2: conf A' && (await p.textContent('#tag2')) === '3: methanol', `the same two structures are compared at their new places (${await p.textContent('#tag1')} | ${await p.textContent('#tag2')})`);
        await p.fill('#paste', xyz('conf A', A) + xyz('ethane', E) + xyz('conf B', B)); await p.waitForTimeout(500);
        ok(await p.isHidden('#tag1') && await p.isHidden('#viewer2') && (await p.inputValue('#compareWith')) === '-1' && (await p.inputValue('#structureSelect')) === '0', 'the comparison ends when the structure compared is not in the new text');
      }
      ok(!p.errors.length && !p.other.length, `${w}: no errors and no outside requests (${p.errors} ${p.other})`);
      await p.close();
    }
  }
  // adding structures: pasted in the dialog, chosen as a file, or dropped on the input with the Shift key held
  {
    const A = [['O', 0, 0, 0.1173], ['H', 0, 0.7572, -0.4692], ['H', 0, -0.7572, -0.4692]], B = [['O', 0, 0, 0.12], ['H', 0, 0.78, -0.47], ['H', 0, -0.78, -0.47]];
    const xyz = (name, rows) => `${rows.length}\n${name}\n${rows.map(r => r.join(' ')).join('\n')}\n`;
    const p = await open(''); await p.setViewportSize({ width: 1280, height: 900 });
    await p.fill('#paste', xyz('water A', A)); await p.waitForTimeout(400);
    await p.click('#addStructure'); ok(await p.isVisible('#addDialog') && await p.evaluate(() => document.activeElement.id) === 'addPaste', 'Add structure opens a box for the coordinates');
    await p.click('#addDo'); ok((await p.textContent('#addStatus')) === '座標を貼り付けてください。', 'an empty box adds nothing');
    await p.fill('#addPaste', 'no coordinates here'); await p.click('#addDo');
    ok((await p.textContent('#addStatus')).startsWith('構造を読み取れなかった') && (await p.inputValue('#paste')) === xyz('water A', A), 'text without a structure is not added');
    await p.fill('#addPaste', xyz('water B', B)); await p.click('#addDo'); await p.waitForTimeout(400);
    const bar = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(), b = r('compareControls'), v = document.querySelector('.viewer-box').getBoundingClientRect(); return { inBox: b.top >= v.top && b.bottom <= v.bottom + 1 && b.left >= v.left - 1, above: r('viewer').bottom <= b.top + 1 && r('viewer2').bottom <= b.top + 1 }; });
    ok(await p.isHidden('#addDialog') && await p.isVisible('#viewer2') && (await p.textContent('#tag1')) === '1: water A' && (await p.textContent('#tag2')) === '2: water B' && (await p.inputValue('#compareWith')) === '1', 'pasted coordinates are added and shown beside the first structure');
    ok(bar.inBox && bar.above && await p.isVisible('#linkViews') && (await p.inputValue('#paste')).includes('=== 追加した構造 ==='), `the comparison bar is at the bottom of the view, below both views (${JSON.stringify(bar)})`);
    await p.click('#addStructure'); await p.setInputFiles('#addFile', { name: 'water C.xyz', mimeType: 'text/plain', buffer: Buffer.from(xyz('', A)) }); await p.waitForTimeout(400);
    ok(await p.isHidden('#addDialog') && (await p.textContent('#tag2')) === '3: water C' && (await p.textContent('#fileStatus')) === '1 個のファイルを追加しました。', 'a chosen file is added and compared');
    const drop = async shiftKey => p.evaluate(([text, shift]) => { const d = new DataTransfer(); d.items.add(new File([text], 'water D.xyz', { type: 'text/plain' })); document.getElementById('inputPane').dispatchEvent(new DragEvent('drop', { dataTransfer: d, shiftKey: shift, bubbles: true, cancelable: true })); }, [xyz('', B), shiftKey]);
    await drop(true); await p.waitForTimeout(400);
    ok((await p.$$eval('#structureTable tbody tr', r => r.length)) === 4 && (await p.textContent('#tag2')) === '4: water D', 'a file dropped with the Shift key held is added');
    await drop(false); await p.waitForTimeout(400);
    ok((await p.$$eval('#structureTable tbody tr', r => r.length)) === 1 && await p.isHidden('#compareControls') && await p.isHidden('#viewer2'), 'a file dropped without the Shift key replaces the input');
    await p.click('#mirror'); await p.waitForTimeout(300); await p.click('#addStructure'); await p.fill('#addPaste', xyz('water E', A)); await p.click('#addDo'); await p.waitForTimeout(400);
    // the mirror image is not in the text, but it is kept when a structure is added (external review before 1.0.0)
    const kept = await p.$$eval('#structureTable tbody tr', r => r.map(x => x.textContent));
    ok(await p.isHidden('#addDialog') && kept.length === 3 && kept.some(x => x.includes('（鏡像）')) && (await p.textContent('#tag2')) === '2: water E' && (await p.textContent('#fileStatus')).includes('追加しました'), `a structure added after a mirror image is compared, and the mirror image is kept (${kept.length} rows)`);
    ok(!(await p.textContent('#saveStatus')).startsWith('入力を読み直したため'), 'no note that edits were undone when nothing was lost');
    ok(!p.errors.length && !p.other.length, `no errors and no outside requests (${p.errors} ${p.other})`); await p.close();
  }

  // saving or copying right after typing uses the text as it is, not the result read before the change (external review before 1.0.0)
  {
    const p = await open('');
    await p.fill('#paste', '3\nold\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n'); await p.waitForSelector('#quickSave', { state: 'visible' });
    await p.fill('#paste', '3\nnew\nO 0 0 0.2173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n');
    const f = await saved(p, () => p.click('#saveFile'));
    ok(f.name === 'new.xyz' && f.text.includes('0.21730000'), `a file saved at once after an edit holds the edited structure (${f.name})`);
    // the mirror image made right after typing is of the edited structure; clearing the box leaves nothing to save (second external review)
    await p.fill('#paste', '3\nedited\nO 0 0 0.3173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n'); await p.click('#mirror'); await p.waitForTimeout(300);
    ok((await p.$$eval('#structureSelect option', o => o.map(x => x.textContent))).join(',') === 'edited,edited（鏡像）', 'the mirror image is made from the text as it is');
    await p.fill('#paste', ''); let got = false; p.once('download', () => { got = true; }); await p.click('#saveFile', { force: true }).catch(() => {}); await p.waitForTimeout(300);
    ok(!got, 'nothing is saved right after the box is cleared');
    ok(!p.errors.length && !p.other.length, `no errors and no outside requests (${p.errors} ${p.other})`); await p.close();
  }
  // a unit chosen for one input; the names of mirror images in files; the labels in the table; the focus of the view; the input
  // when the language is changed; numbers on many atoms; a browser without WebGL (whole review of December 2026)
  {
    const water = name => `3\n${name}\nO 0 0 0.1173\nH 0 0.7572 -0.4692\nH 0 -0.7572 -0.4692\n`, stated = `Cartesian coordinates (Angstrom)\nwater\n${water('').split('\n').slice(2).join('\n')}`;
    const p = await open(''), file = { name: 'w.xyz', mimeType: 'text/plain', buffer: Buffer.from(water('from a file')) };
    await p.fill('#paste', 'H 0 0 0\nH 0 0 1.4'); await p.waitForTimeout(400); await p.selectOption('#unit', 'bohr'); await p.fill('#paste', stated); await p.waitForTimeout(400);
    ok((await p.textContent('#warnings')).includes('1行目「Cartesian coordinates (Angstrom)」には座標の単位が Å とありますが、「単位」の指定に従って Bohr として読みました。'), 'a unit chosen against the one in the text is reported');
    await p.click('#clear'); ok((await p.inputValue('#unit')) === 'auto', 'Clear: the unit chosen for the last input is not kept');
    await p.fill('#paste', stated); await p.selectOption('#unit', 'bohr'); await p.setInputFiles('#file', file); await p.waitForTimeout(400); ok((await p.inputValue('#unit')) === 'auto', 'nor when a file replaces the input');
    await p.click('#clear'); await p.selectOption('#unit', 'bohr'); await p.setInputFiles('#file', file); await p.waitForTimeout(400); ok((await p.inputValue('#unit')) === 'bohr', 'a unit chosen before a file is opened is used for the file');
    await p.click('#clear'); await p.fill('#paste', water('water 1')); await p.waitForTimeout(400); await p.click('#mirror'); await p.waitForTimeout(300); await p.selectOption('#format', 'mol');
    const m = await saved(p, () => p.click('#saveFile')); ok(m.text.startsWith('water 1 (mirror image)\n') && !m.name.includes('?'), `a mirror image is named as one in the file (${m.name}: ${m.text.split('\n')[0]})`); await p.selectOption('#format', 'xyz');
    ok((await p.$$eval('#structureTable .select', b => b.map(x => x.getAttribute('aria-label')))).join('|') === 'water 1 を表示|water 1（鏡像） を表示', 'the buttons in the table are labeled with the names');
    await p.fill('#name', 'renamed'); ok((await p.$eval('#structureTable tbody tr:nth-child(2) .select', b => b.getAttribute('aria-label'))) === 'renamed を表示', 'also after a new name');
    // a click gives the view the focus (Esc then takes off the picked atoms), and its ring shows with the keyboard only
    const ring = id => p.evaluate(id => getComputedStyle(document.getElementById(id), '::after').boxShadow !== 'none', id);
    await p.focus('#paste'); await p.locator('#viewer').click({ position: { x: 8, y: 200 } }); await p.waitForTimeout(150); ok((await p.evaluate(() => document.activeElement.id)) === 'viewer' && !await ring('viewer'), 'a click gives the view the focus, without a ring');
    await p.keyboard.press('ArrowLeft'); ok(await ring('viewer'), 'a key shows the ring of the focus'); await p.focus('#paste'); ok(!await ring('viewer'), 'no ring without the focus');
    // the other language: the input goes along, and nothing of it stays in the storage of the browser
    const kept = () => p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    await p.click('#langEn'); await p.waitForURL(/\/en\//); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    ok((await p.inputValue('#paste')) === water('water 1') && (await p.textContent('#saveStatus')).startsWith('The input was read again') && !(await kept()).includes('0.7572'), 'the input is still there in the other language');
    await p.click('#langJa'); await p.waitForURL(u => !u.pathname.includes('/en/')); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); ok((await p.inputValue('#paste')) === water('water 1') && (await p.textContent('#saveStatus')) === '', 'and back');
    // the numbers of 99 atoms in one drawing, not one drawing for each number
    await p.click('#viewSettings summary'); const grid = Array.from({ length: 99 }, (_, k) => `He ${(k % 5) * 3}.0 ${Math.floor(k / 5) % 5 * 3}.0 ${Math.floor(k / 25) * 3}.0`).join('\n'); await p.fill('#paste', grid); await p.waitForTimeout(600);
    const draws = await p.evaluate(() => { let n = 0; const G = WebGL2RenderingContext.prototype, clear = G.clear; G.clear = function (...a) { n++; return clear.apply(this, a); }; document.getElementById('showNumbers').click(); G.clear = clear; return n; });
    ok(draws > 0 && draws < 20, `the numbers of 99 atoms are drawn at once (${draws} times cleared)`); await p.uncheck('#showNumbers');
    ok(!p.errors.length && !p.other.length, `no errors and no outside requests (${p.errors} ${p.other})`); await p.close();
    const ctx = await browser.newContext(), q = await ctx.newPage();
    await q.addInitScript(() => { for (const C of [HTMLCanvasElement, OffscreenCanvas]) { const g = C.prototype.getContext; C.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; } });
    await q.goto(`${BASE}/coord3d/`); await q.fill('#paste', water('w')); await q.waitForSelector('#structures', { state: 'visible' });
    ok(await q.isDisabled('#savePng') && await q.isDisabled('#savePngLarge') && await q.isDisabled('#resetView') && await q.isEnabled('#saveFile') && (await q.textContent('#viewerEmpty')).includes('WebGL'), 'without WebGL the buttons of the view are off, and files can be saved'); await ctx.close();
  }
  // 9. a structure of a published paper opened by a link (?s=), also in English; an unknown name opens the empty page
  {
    const p = await open('?s=epicatechin-trimer', { keepSettingsClosed: true }); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    ok((await p.$eval('#paste', e => e.value)).startsWith('99\nCyclic epicatechin trimer (') && (await p.textContent('#sharedNote')).includes('Eur. J. Org. Chem. 2021') && (await p.textContent('#sharedNote')).includes('B3LYP') && (await p.textContent('#structureTable tbody tr td.num')) === '99', 'the trimer of the paper is read from the link');
    ok(!p.errors.length && !p.other.length, `no errors and no outside requests (${p.errors} ${p.other})`); await p.close();
    const e = await open('en/?s=epicatechin-trimer', { keepSettingsClosed: true }); await e.waitForSelector('#structureTable tbody tr', { state: 'attached' });
    ok((await e.textContent('#sharedNote')).startsWith('Eur. J. Org. Chem. 2021'), 'the English page reads it too'); await e.close();
    const m = await open('?s=mallotusinin&compare=2', { keepSettingsClosed: true }); await m.waitForSelector('#viewer2:not([hidden])'); await m.waitForTimeout(300);
    ok((await m.textContent('#tag1')).includes('Mallotusinin 1C4') && (await m.textContent('#tag2')).includes('Mallotusinin 3S1') && await m.isHidden('#compareInfo'), 'the two conformers of the paper open side by side, without the RMSD');
    ok(await m.$eval('#sharedNote a', a => a.href === 'https://doi.org/10.1021/acs.jnatprod.5c01064' && a.target === '_blank' && a.rel === 'noopener noreferrer' && a.textContent === 'J. Nat. Prod. 2026, 89, 64–72') && !(await m.textContent('#sharedNote')).includes('isomallotusinin'), 'the paper in the note is a link to its DOI');
    ok((await m.innerHTML('#tag2')).includes('<sup>3</sup><i>S</i><sub>1</sub>') && (await m.$eval('#structureTable tbody tr:nth-child(1) .select', e => e.innerHTML)).includes('<sup>1</sup><i>C</i><sub>4</sub>') && (await m.inputValue('#name')).includes('¹C₄'), 'conformation symbols of the paper structures are shown with sub- and superscripts in the labels and the table, and stay plain in the name field');
    await m.fill('#paste', '3\nX ¹C₄ y\nO 0 0 0\nH 0.96 0 0\nH -0.24 0.93 0\n'); await m.waitForTimeout(400);
    ok(!(await m.$eval('#structureTable tbody tr:nth-child(1) .select', e => e.innerHTML)).includes('<sup>'), 'pasted names are shown as plain text'); await m.close();
    const g = await open('?s=goupiolone-b', { keepSettingsClosed: true }); await g.waitForSelector('#sharedNote:not([hidden])');
    ok((await g.textContent('#sharedNote')).includes('訂正後の構造') && (await g.textContent('#sharedNote')).includes('PCM'), 'a revised structure is marked as revised, with the conditions');
    await g.click('#example'); await g.click('[data-example="catechin"]'); await g.waitForTimeout(200);
    ok(await g.$eval('#sharedNote', e => e.hidden), 'the note goes away when another input is chosen'); await g.close();
    for (const [w, phone] of [[390, true], [1280, false]]) {
      const ph = await open('?s=goupiolone-b', { keepSettingsClosed: true, viewport: { width: w, height: 800 } }); await ph.waitForSelector('#sharedNote:not([hidden])');
      const top = await ph.$eval('.viewer-box', e => e.getBoundingClientRect().top), y = await ph.evaluate(() => scrollY);
      ok(phone ? top >= 0 && top < 30 && y > 0 : y === 0, phone ? 'on a phone, a link to a paper structure scrolls to the 3D view' : 'on a wide screen, a link to a paper structure does not scroll'); await ph.close();
    }
    const vc = await open('?s=castalagin&compare=2', { keepSettingsClosed: true }); await vc.waitForSelector('#viewer2:not([hidden])'); await vc.waitForTimeout(300);
    ok((await vc.textContent('#tag1')) === '1: Castalagin, originally proposed (B3LYP/6-31G(d,p), PCM acetone)' && (await vc.textContent('#tag2')) === '2: Castalagin, revised (B3LYP/6-31G(d,p), PCM acetone)' && (await vc.textContent('#sharedNote')).includes('訂正前と訂正後') && !vc.errors.length, 'the originally proposed and revised structures of a paper open side by side');
    await vc.focus('#viewer'); await vc.keyboard.press('Shift+ArrowRight'); await vc.waitForTimeout(200);
    ok(await vc.isHidden('#structNav') && (await vc.textContent('#tag1')).includes('originally proposed') && await vc.isVisible('#viewer2'), 'two structures compared with each other: no stepping to the next one'); await vc.close();
    const u = await open('?s=constructor', { keepSettingsClosed: true }); await u.waitForTimeout(300);
    ok((await u.$eval('#paste', e => e.value)) === '' && !u.errors.length, 'a name not listed is not loaded'); await u.close();
  }

  // review 3: the structure selected stays selected when a save follows an edit at once; measurements of two structures
  // compared; an angle that is not defined; the summary after a mirror image; restoring the input while a file is read
  {
    const p = await open('', { keepSettingsClosed: true });
    const AB = '2\nAlpha\nH 0 0 0\nH 0.73 0 0\n2\nBeta\nF 0 0 0\nF 1.42 0 0\n';
    await p.fill('#paste', AB); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.selectOption('#format', 'xyz');
    await p.selectOption('#structureSelect', '1');
    const edit = (to, click) => p.evaluate(([v, c]) => { const t = document.querySelector('#paste'); t.value = v; t.dispatchEvent(new Event('input')); if (c) document.querySelector('#saveFile').click(); }, [to, click]);
    const [d] = await Promise.all([p.waitForEvent('download'), edit(AB.replace('1.42', '1.43'), true)]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    ok(text.includes('Beta') && text.includes('F ') && text.includes('1.43') && (await p.inputValue('#structureSelect')) === '1', 'a save right after an edit saves the structure selected (Beta), not the first');
    await p.selectOption('#structureSelect', '1'); let got = false; p.once('download', () => { got = true; });
    await edit(AB.replace('F 0 0 0\nF 1.42', 'Cl 0 0 0\nCl 2.0').replace('Beta', 'Gamma'), true); await p.waitForTimeout(300);
    ok(!got && (await p.textContent('#saveStatus')).includes('選び直して'), 'when the structure selected is not found again, nothing is saved and the page says so');
    // two structures compared side by side: the distance of each
    await p.fill('#paste', '2\nLeft\nF 0 0 0\nF 1.30 0 0\n2\nRight\nF 0 0 0\nF 1.50 0 0\n'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.waitForTimeout(300);
    await p.selectOption('#compareWith', '1'); await p.waitForTimeout(300); await p.click('#atomDetails summary');
    await p.click('#atomTable tbody tr:nth-child(1) .pick'); await p.click('#atomTable tbody tr:nth-child(2) .pick'); await p.waitForTimeout(100);
    const two = await p.textContent('#picked');
    ok(two.includes('Left 1.300') && two.includes('Right 1.500'), `a distance in two structures compared shows both values (${two})`);
    // an angle at two atoms in one place
    await p.fill('#paste', 'O 0.0 0.0 0.0\nH 0.0 0.0 0.0\nH 0.96 0.0 0.0\n'); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.waitForTimeout(300);
    for (const n of [1, 2, 3]) await p.click(`#atomTable tbody tr:nth-child(${n}) .pick`);
    const ang = await p.textContent('#picked');
    ok(!ang.includes('NaN') && ang.includes('—'), `an angle that is not defined is shown as — (${ang})`);
    // a mirror image is not counted as a structure read
    await p.fill('#paste', WATER); await p.waitForSelector('#structureTable tbody tr', { state: 'attached' }); await p.waitForTimeout(300);
    await p.click('#mirror'); await p.fill('#name', 'water 2'); await p.waitForTimeout(100);
    ok((await p.textContent('#summary')).startsWith('1 個の構造、3 個の原子'), `the summary counts the structures read, not the mirror image (${await p.textContent('#summary')})`);
    // restoring the input before an example while a file is read: the file does not replace it afterwards
    const file = (name, t) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(t) });
    await p.fill('#paste', AB); await p.waitForTimeout(300); await p.click('#example'); await p.click('[data-example="ethanol"]'); await p.waitForTimeout(200);
    await p.evaluate(() => { const orig = File.prototype.text; File.prototype.text = function () { return new Promise(r => setTimeout(() => r(orig.call(this)), 700)); }; });
    await p.setInputFiles('#file', [file('late.xyz', 'C 0 0 0\nO 0 0 1.13\n')]); await p.waitForTimeout(100);
    await p.click('#undoExample'); await p.waitForTimeout(1100);
    ok((await p.inputValue('#paste')) === AB, 'restoring the input is not undone by a file read that ends later');
    await p.evaluate(() => { delete File.prototype.text; });
    ok(!p.errors.length && !p.other.length, `no errors and no outside requests (${p.errors} ${p.other})`); await p.close();
  }

  await browser.close(); console.log(fails ? `${fails} check(s) failed` : 'all Coord3D browser checks passed'); process.exit(fails ? 1 : 0);
})();

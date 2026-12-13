// Coord3D: the page. Reading is in parse.js, checks in analyze.js, files in export.js; this file shows them.
// Nothing is sent anywhere: the page makes no network requests and loads no external resource (checked by the tests).
import { strings } from './text.js?v=20261213-13';
import { parseCoordinates } from './parse.js?v=20261213-13';
import { trimCif } from './formats.js?v=20261213-13';
import { analyze, spinPossible, summarizeFixes, lineRanges, distance, angle, dihedral, mirrorImage } from './analyze.js?v=20261213-13';
import { toXyz, toXyzAll, toGjf, toOrca, toCsv, toPdb, toMol, toSdf, toMol2, fileName, defaultName } from './export.js?v=20261213-13';
import { perceiveBondOrders, checkInputBonds } from './bondorder.js?v=20261213-13';
import { Z_OF, vdwRadius } from './elements.js?v=20261213-13';
import { paletteColor, setPngDpi } from './figure.js?v=20261213-13';

const $ = id => document.getElementById(id);
const lang = document.documentElement.lang === 'en' ? 'en' : 'ja';
const t = strings[lang];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The language buttons open the page in the other language. ?lang= of old links does the same.
function otherPage(l) { const u = new URL(l === 'en' ? 'en/' : '../', location.href); const q = new URLSearchParams(location.search); q.delete('lang'); u.search = q.toString(); u.hash = location.hash; return u.href; }
{ const q = new URLSearchParams(location.search).get('lang'); if ((q === 'ja' || q === 'en') && q !== lang) location.replace(otherPage(q)); }
try { localStorage.setItem('ym-language', lang); } catch (e) { /* storage blocked */ }
function setLanguage(value) { if (value === lang) return; try { localStorage.setItem('ym-language', value); } catch (e) { /* storage blocked */ } location.href = otherPage(value); }
$('langJa').onclick = () => setLanguage('ja'); $('langEn').onclick = () => setLanguage('en');
// links to the personal pages: the English page links to en/
if (lang === 'en') for (const a of document.querySelectorAll('a[data-home]')) a.setAttribute('href', `../../en/${a.dataset.home}.html`);

// Settings kept in this browser (never the pasted text)
const STORE = 'coord3d-settings';
const DEFAULTS = { style: 'ball', background: 'dark', showH: true, showNumbers: false, showMeasure: true, outline: false, palette: 'standard', shading: 'off', perspective: true, fog: true, route: '# B3LYP/6-31G(d) Opt Freq', keywords: '! B3LYP def2-SVP Opt Freq', format: 'xyz', colors: {} };
const settings = { ...DEFAULTS, colors: {} };
try { const v = JSON.parse(localStorage.getItem(STORE) || '{}'); for (const k of Object.keys(DEFAULTS)) if (typeof v[k] === typeof DEFAULTS[k]) settings[k] = v[k]; } catch (e) { /* storage blocked or damaged */ }
// element colors chosen in the legend: { symbol: '#rrggbb' }
{ const c = {}; for (const [k, v] of Object.entries(settings.colors && !Array.isArray(settings.colors) ? settings.colors : {})) if (Object.hasOwn(Z_OF, k) && /^#[0-9a-f]{6}$/i.test(v)) c[k] = v.toLowerCase(); settings.colors = c; }
const saveSettings = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };

// State
let result = { structures: [], fixes: [], unread: [], ignored: [], notices: [] };
let analyses = [], names = [], charges = [], mults = [], current = 0, picked = [];
// true after a mirror image or a change of name, charge or multiplicity: reading the text again drops these
let edited = false;
// bond orders and formal charges of each structure, for the charge and multiplicity they were found with
let perceptions = [];
const MAX_PERCEIVE = 1000;
function perceived(i) {
  const q = charges[i], m = mults[i], key = `${q} ${m}`, s = result.structures[i];
  if (perceptions[i]?.key !== key) {
    const r = !Number.isInteger(q) || !Number.isInteger(m) || m < 1 ? { ok: false, reason: 'input' }
      : s.atoms.length > MAX_PERCEIVE ? { ok: false, reason: 'tooComplex' } : perceiveBondOrders(s.atoms, analyses[i].bonds, q, m);
    // a MOL/SDF file with a bond table: a result that contradicts it is not used
    const c = r.ok ? checkInputBonds(analyses[i].bonds, s.input, r, q) : null;
    perceptions[i] = { key, r: c ? { ok: false, conflict: c } : r };
  }
  return perceptions[i].r;
}
const structure = () => result.structures[current];
const label = i => names[i] || t.unnamed(i + 1);
const atomTag = (s, i) => `${s.atoms[i].sym}${i + 1}`;
const fmt = v => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);

// ---- 3D view ----
let viewer = null, viewerFailed = false;
const elementColor = sym => settings.colors[sym] || paletteColor(Z_OF[sym], settings.palette, settings.background === 'dark');
const AO = { weak: 0.6, strong: 1.4 };
function makeViewer() {
  if (viewer || viewerFailed) return viewer;
  try {
    if (!window.$3Dmol) throw new Error('3Dmol.js is not loaded');
    viewer = window.$3Dmol.createViewer($('viewer'), { backgroundColor: '#101418', antialias: true });
    if (!viewer) throw new Error('no WebGL');
    new ResizeObserver(() => { viewer.resize(); viewer.render(); }).observe($('viewer'));
  } catch (e) { viewer = null; viewerFailed = true; $('viewerEmpty').textContent = t.viewerFailed; $('viewerEmpty').hidden = false; }
  return viewer;
}
function applyBackground() {
  const box = $('viewer').parentElement; box.classList.toggle('dark', settings.background === 'dark'); box.classList.toggle('transparent', settings.background === 'transparent');
  if (!viewer) return;
  if (settings.background === 'dark') viewer.setBackgroundColor(0x101418, 1);
  else viewer.setBackgroundColor(0xffffff, settings.background === 'transparent' ? 0 : 1);
}
function draw(fit) {
  const s = structure();
  $('viewerEmpty').hidden = !!s && !viewerFailed;
  $('clearPick').hidden = !s || !picked.length;
  const n = result.structures.length; $('structNav').hidden = !s || n < 2; $('structPos').textContent = `${current + 1} / ${n}`;
  if (!s) { $('legend').hidden = true; if (viewer) { viewer.removeAllModels(); viewer.removeAllLabels(); viewer.removeAllShapes(); viewer.render(); } return; }
  if (!makeViewer()) { return; }
  viewer.removeAllModels(); viewer.removeAllLabels(); viewer.removeAllShapes();
  applyBackground();
  const shown = s.atoms.map((a, i) => i).filter(i => settings.showH || s.atoms[i].z !== 1 || s.atoms.every(a => a.z === 1));
  const place = new Map(shown.map((i, k) => [i, k])), bonds = shown.map(() => []), orders = shown.map(() => []);
  const bo = perceived(current), orderOf = k => (bo.ok ? bo.orders[k] : 1);
  analyses[current].bonds.forEach(([i, j], k) => {
    if (!place.has(i) || !place.has(j)) return;
    bonds[place.get(i)].push(place.get(j)); bonds[place.get(j)].push(place.get(i));
    orders[place.get(i)].push(orderOf(k)); orders[place.get(j)].push(orderOf(k));
  });
  renderLegend(shown);
  const model = viewer.addModel();
  model.addAtoms(shown.map((i, k) => ({ elem: s.atoms[i].sym, x: s.atoms[i].x, y: s.atoms[i].y, z: s.atoms[i].zc, serial: i + 1, bonds: bonds[k], bondOrder: orders[k] })));
  const colorfunc = a => elementColor(a.elem), lone = shown.filter((i, k) => !bonds[k].length).map(i => i + 1);
  if (settings.style === 'spacefill') {
    for (const sym of new Set(s.atoms.map(a => a.sym))) viewer.setStyle({ elem: sym }, { sphere: { radius: vdwRadius(Z_OF[sym]), colorfunc } });
  } else if (settings.style === 'stick') {
    viewer.setStyle({}, { stick: { radius: 0.17, colorfunc } });
    if (lone.length) viewer.setStyle({ serial: lone }, { sphere: { radius: 0.3, colorfunc } });
  } else if (settings.style === 'line') {
    viewer.setStyle({}, { line: { linewidth: 2, colorfunc } });
    if (lone.length) viewer.setStyle({ serial: lone }, { sphere: { radius: 0.2, colorfunc } });
  } else {
    viewer.setStyle({}, { stick: { radius: 0.12, colorfunc }, sphere: { radius: 0.36, colorfunc } });
    viewer.setStyle({ elem: 'H' }, { stick: { radius: 0.12, colorfunc }, sphere: { radius: 0.25, colorfunc } });
  }
  // contacts of a metal of groups 1 and 2 (K+ with O, a cation-pi contact) as thin dashed lines, not bonds
  if (settings.style !== 'spacefill') for (const [i, j] of analyses[current].contacts) {
    if (place.has(i) && place.has(j)) viewer.addCylinder({ start: { x: s.atoms[i].x, y: s.atoms[i].y, z: s.atoms[i].zc }, end: { x: s.atoms[j].x, y: s.atoms[j].y, z: s.atoms[j].zc }, radius: 0.04, color: '#8a8f98', dashed: true, dashLength: 0.18, gapLength: 0.14, fromCap: 1, toCap: 1 });
  }
  const outline = settings.outline && settings.style !== 'line', ao = AO[settings.shading];
  viewer.setViewStyle({ style: [outline ? 'outline' : '', ao ? 'ambientOcclusion' : ''].join(' '), color: settings.background === 'dark' ? 'white' : 'black', width: 0.04, strength: ao });
  viewer.setProjection(settings.perspective ? 'perspective' : 'orthographic');
  viewer.enableFog(settings.fog);
  if (settings.showNumbers && shown.length <= 600) for (const i of shown) viewer.addLabel(String(i + 1), { position: { x: s.atoms[i].x, y: s.atoms[i].y, z: s.atoms[i].zc }, fontSize: 12, fontColor: settings.background === 'dark' ? 'white' : 'black', showBackground: true, backgroundColor: settings.background === 'dark' ? 'black' : 'white', backgroundOpacity: 0.55, alignment: 'center', inFront: true });
  viewer.setClickable({}, true, a => pick(a.serial - 1));
  // atoms picked for a measurement, joined in the order they were picked
  const at = i => ({ x: s.atoms[i].x, y: s.atoms[i].y, z: s.atoms[i].zc });
  for (const i of picked) if (place.has(i)) viewer.addSphere({ center: at(i), radius: settings.style === 'spacefill' ? vdwRadius(s.atoms[i].z) + 0.15 : 0.55, color: '#06b6d4', opacity: 0.55 });
  for (let k = 1; k < picked.length; k++) viewer.addCylinder({ start: at(picked[k - 1]), end: at(picked[k]), radius: 0.04, color: '#06b6d4', dashed: true, fromCap: 1, toCap: 1 });
  const m = settings.showMeasure && picked.every(i => place.has(i)) && measureLabel(s);
  if (m) viewer.addLabel(m.text, { position: m.position, fontSize: 14, fontColor: 'black', showBackground: true, backgroundColor: '#06b6d4', backgroundOpacity: 0.85, alignment: 'center', inFront: true });
  if (fit) fitView();
  viewer.render();
}
// colors of the elements shown, in the order of the formula; each color can be changed
let recolor = 0;
function renderLegend(shown) {
  const present = new Set(shown.map(i => structure().atoms[i].sym)), ul = $('legend');
  const syms = analyses[current].composition.map(([sym]) => sym).filter(sym => present.has(sym)), key = syms.join(' ');
  // the same elements: only the colors change (rebuilding would close an open color picker)
  if (ul.dataset.key !== key) {
    ul.textContent = ''; ul.dataset.key = key;
    for (const sym of syms) {
      const li = document.createElement('li'), lab = document.createElement('label'), input = document.createElement('input');
      input.type = 'color'; input.className = 'sw'; input.dataset.sym = sym; input.setAttribute('aria-label', t.colorOf(sym)); input.title = t.colorOf(sym);
      input.oninput = () => { settings.colors[sym] = input.value; saveSettings(); cancelAnimationFrame(recolor); recolor = requestAnimationFrame(() => draw(false)); };
      lab.append(input, sym); li.append(lab); ul.append(li);
    }
    const li = document.createElement('li'), reset = document.createElement('button');
    reset.type = 'button'; reset.id = 'resetColors'; reset.className = 'link-button'; reset.textContent = t.resetColors;
    reset.onclick = () => { settings.colors = {}; saveSettings(); draw(false); };
    const hint = document.createElement('li'); hint.id = 'colorHint'; hint.className = 'legend-hint'; hint.textContent = t.colorHint;
    li.append(reset); ul.append(li, hint);
  }
  for (const input of ul.querySelectorAll('input[type=color]')) { const c = elementColor(input.dataset.sym); if (input.value !== c) input.value = c; }
  const changed = syms.some(sym => settings.colors[sym]);
  $('resetColors').parentElement.hidden = !changed; $('colorHint').hidden = changed;
  ul.hidden = !syms.length;
}
// zoomTo() fits a perspective view; the orthographic camera of 3Dmol.js shows the same fit about 0.6 times as large
function fitView() { viewer.zoomTo(); if (!settings.perspective) viewer.zoom(1.4); }
// Up to four atoms in a row: their distance, angle or dihedral. Clicking the last atom again takes it off;
// a fifth atom starts again.
function pick(i) {
  const s = structure(); if (!s || !s.atoms[i]) return;
  if (picked[picked.length - 1] === i) picked = picked.slice(0, -1);
  else if (picked.includes(i) || picked.length >= 4) picked = [i];
  else picked = [...picked, i];
  showPicked();
  draw(false);
}
// the button in the view and Esc take off all the picked atoms
function clearPick() {
  if (!picked.length) return false;
  const inBox = box().contains(document.activeElement);
  picked = []; showPicked(); draw(false);
  if (inBox) $('viewer').focus({ preventScroll: true }); // the button is hidden: the focus stays in the view
  return true;
}
// the value measured, for a label in the view: a distance at the middle of the two atoms, an angle inside the angle
// at its middle atom, a dihedral at the middle of the central bond
function measureLabel(s) {
  const p = picked.map(i => s.atoms[i]), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.zc + b.zc) / 2 });
  if (p.length === 2) return { text: `${distance(...p).toFixed(3)} Å`, position: mid(...p) };
  if (p.length === 3) {
    const [a, b, c] = p, w = angle(a, b, c); if (!Number.isFinite(w)) return null;
    const unit = q => { const v = [q.x - b.x, q.y - b.y, q.zc - b.zc], l = Math.hypot(...v); return v.map(e => e / l); };
    const u = unit(a), v = unit(c), d = [u[0] + v[0], u[1] + v[1], u[2] + v[2]], l = Math.hypot(...d) || 1;
    return { text: `${w.toFixed(1)}°`, position: { x: b.x + 0.8 * d[0] / l, y: b.y + 0.8 * d[1] / l, z: b.zc + 0.8 * d[2] / l } };
  }
  if (p.length === 4) { const w = dihedral(...p); return Number.isFinite(w) ? { text: `${w.toFixed(1)}°`, position: mid(p[1], p[2]) } : null; }
  return null;
}
// the previous or next structure (from the last to the first and back)
function step(d) { const n = result.structures.length; if (n > 1) select((current + d + n) % n); }
function showPicked() {
  const s = structure(), p = picked.map(i => s.atoms[i]), tag = picked.map(i => atomTag(s, i)).join('–');
  let text = t.pickHint;
  if (p.length === 1) text = t.pickedFmt(picked[0] + 1, p[0].sym, fmt(p[0].x), fmt(p[0].y), fmt(p[0].zc));
  else if (p.length === 2) text = t.distanceFmt(tag, distance(...p).toFixed(3));
  else if (p.length === 3) text = t.angleFmt(tag, angle(...p).toFixed(1));
  else if (p.length === 4) { const w = dihedral(...p); text = t.dihedralFmt(tag, Number.isFinite(w) ? w.toFixed(1) : '—'); }
  $('picked').textContent = text;
  for (const row of $('atomTable').tBodies[0].rows) row.classList.toggle('picked', picked.includes(Number(row.dataset.i)));
}
// Dragging turns the view about the screen axis at right angles to the movement, by an angle
// proportional to the distance moved (a drag across the shorter side of the view turns it 180°), added up move by move.
// One-finger touch does the same. 3Dmol.js keeps zooming and moving (right or middle button, Shift, Ctrl, two or three
// fingers) and picking atoms by a click.
function dragTurn(q, dx, dy, width, height) {
  const d = Math.hypot(dx, dy); if (!d) return q;
  const half = d * Math.PI / Math.min(width, height) / 2, s = Math.sin(half);
  // the turn (axis dy, dx, 0 in 3Dmol.js view axes; x, y, z, w) applied after the present one
  const [a, b, c, w] = [dy / d * s, dx / d * s, 0, Math.cos(half)], [x, y, z, v] = q;
  const r = [w * x + a * v + b * z - c * y, w * y + b * v + c * x - a * z, w * z + c * v + a * y - b * x, w * v - a * x - b * y - c * z];
  const n = Math.hypot(...r); return r.map(e => e / n);
}
let dragAt = null, leftDown = false;
function turnTo(x, y) {
  const el = $('viewer'), view = viewer.getView();
  view.splice(4, 4, ...dragTurn(view.slice(4, 8), x - dragAt.x, y - dragAt.y, el.clientWidth, el.clientHeight));
  dragAt = { x, y }; viewer.setView(view);
}
const modified = e => e.shiftKey || e.ctrlKey || e.metaKey;
// listeners on the box run before those of 3Dmol.js on its canvas (capture)
$('viewer').addEventListener('mousedown', e => {
  leftDown = e.button === 0; dragAt = leftDown && !modified(e) ? { x: e.clientX, y: e.clientY } : null;
}, true);
$('viewer').addEventListener('mousemove', e => {
  if (!leftDown) return;
  if (!(e.buttons & 1) || !viewer) { leftDown = false; dragAt = null; return; }
  if (modified(e)) {
    // Shift or Ctrl pressed during a turn: 3Dmol.js takes over (zoom or move), starting from here and from the present view
    if (dragAt) { dragAt = null; e.target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: 0, buttons: 1, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey })); }
    return;
  }
  if (!dragAt) dragAt = { x: e.clientX, y: e.clientY }; // the key released: turning again from here
  e.stopPropagation(); e.preventDefault(); turnTo(e.clientX, e.clientY);
}, true);
$('viewer').addEventListener('touchstart', e => { dragAt = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { capture: true, passive: true });
$('viewer').addEventListener('touchmove', e => {
  if (!dragAt) return;
  if (e.touches.length !== 1 || !viewer) { dragAt = null; return; }
  e.stopPropagation(); e.preventDefault(); turnTo(e.touches[0].clientX, e.touches[0].clientY);
}, { capture: true, passive: false });
$('viewer').addEventListener('keydown', e => {
  if (!viewer || !structure()) return;
  const k = e.key;
  // Shift + left or right: the previous or next structure (the arrow keys alone turn the view)
  if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); step(k === 'ArrowLeft' ? -1 : 1); return; }
  if (k === 'ArrowLeft') viewer.rotate(-15, 'y'); else if (k === 'ArrowRight') viewer.rotate(15, 'y');
  else if (k === 'ArrowUp') viewer.rotate(-15, 'x'); else if (k === 'ArrowDown') viewer.rotate(15, 'x');
  else if (k === '+' || k === '=' || k === ';') viewer.zoom(1.2); else if (k === '-') viewer.zoom(1 / 1.2);
  else if (k === '0') fitView(); else return;
  e.preventDefault(); viewer.render();
});
// Full screen: the button in the corner of the view (shown on hover or focus) toggles it.
// The view box fills the screen (Fullscreen API); where the browser has none (iPhone Safari), it fills the window.
const box = () => $('viewer').parentElement;
const isFull = () => document.fullscreenElement === box() || box().classList.contains('full');
function showFull() {
  const on = isFull(); $('fullScreen').textContent = on ? t.exitFullScreen : t.fullScreen; $('fullScreen').setAttribute('aria-pressed', String(on));
  document.documentElement.classList.toggle('view-full', box().classList.contains('full'));
  // leaving full screen (button, Esc): the focus goes back to the button unless it is already elsewhere on the page
  if (!on && (document.activeElement === document.body || box().contains(document.activeElement))) $('fullScreen').focus();
  if (viewer) { viewer.resize(); viewer.render(); }
}
function toggleFull(on = !isFull()) {
  // the window-filling mode is also used when the browser refuses full screen, so it is left on its own
  if (!on && box().classList.contains('full')) { box().classList.remove('full'); showFull(); return; }
  if (document.fullscreenEnabled && box().requestFullscreen) {
    if (on && !document.fullscreenElement) box().requestFullscreen().catch(() => { box().classList.add('full'); showFull(); });
    else if (!on && document.fullscreenElement) document.exitFullscreen();
  } else { box().classList.toggle('full', on); showFull(); }
  if (on) $('viewer').focus({ preventScroll: true });
}
document.addEventListener('fullscreenchange', showFull);
// Esc takes off the picked atoms first and then leaves the window-filling view (the browser's full screen leaves at once);
// not in text fields, lists and dialogs
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  if (!e.target.closest('input, textarea, select, dialog') && clearPick()) { e.preventDefault(); return; }
  if (box().classList.contains('full')) { box().classList.remove('full'); showFull(); }
});
$('clearPick').onclick = clearPick;
$('prevStruct').onclick = () => step(-1); $('nextStruct').onclick = () => step(1);
// left or right outside the 3D view and form fields (on the page itself or the buttons of the view): the previous or next structure
document.addEventListener('keydown', e => {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const el = document.activeElement;
  if (el !== document.body && el !== $('prevStruct') && el !== $('nextStruct')) return;
  if (result.structures.length < 2) return;
  e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1);
});
$('fullScreen').onclick = () => toggleFull();
// the mirror image of the structure shown, added as another structure
$('mirror').onclick = () => {
  edited = true;
  const s = structure(); if (!s) return;
  const m = mirrorImage(s), i = result.structures.length;
  result.structures.push(m); analyses.push(analyze(m)); names.push(t.mirrorName(label(current))); charges.push(charges[current]); mults.push(mults[current]);
  renderStructures(); select(i); status(t.mirrorDone);
};
$('resetView').onclick = () => { if (viewer && structure()) { fitView(); viewer.render(); } };

// ---- files ----
const status = (text, error = false) => { const el = $('saveStatus'); el.textContent = text; el.classList.toggle('error', error); };
function download(name, data, type, el = 'saveStatus') {
  const url = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 2000);
  if (el === 'saveStatus') status(t.savedFmt(name)); else $(el).textContent = t.savedFmt(name);
}
$('savePng').onclick = () => { if (!viewer || !structure()) return; viewer.render(); download(fileName(label(current), defaultName(current)) + '.png', viewer.pngURI()); };
// The same 3D view drawn larger: 3Dmol.js sizes its canvas by window.devicePixelRatio, which is raised for one frame
// so that the longer side has LARGE_PNG pixels (or the largest size WebGL allows). Saved at 300 dpi.
const LARGE_PNG = 3000;
function largePng() {
  const el = $('viewer'), w = el.clientWidth, h = el.clientHeight, canvas = viewer.getCanvas();
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const limit = gl ? Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) : LARGE_PNG;
  const k = Math.min(LARGE_PNG, limit) / Math.max(w, h), own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  let uri = null;
  try {
    Object.defineProperty(window, 'devicePixelRatio', { value: k, configurable: true });
    viewer.resize(); viewer.render();
    // a drawing buffer smaller than asked (memory) would stretch the image: the normal size is saved then
    if (!gl || (gl.drawingBufferWidth === canvas.width && gl.drawingBufferHeight === canvas.height)) uri = viewer.pngURI();
  } finally {
    if (own) Object.defineProperty(window, 'devicePixelRatio', own); else delete window.devicePixelRatio;
    viewer.resize(); viewer.render();
  }
  return uri || viewer.pngURI();
}
$('savePngLarge').onclick = () => {
  if (!viewer || !structure()) return;
  const bin = atob(largePng().split(',')[1]), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  download(fileName(label(current), defaultName(current)) + '.png', setPngDpi(bytes, 300), 'image/png');
};
const EXT = { xyz: 'xyz', gjf: 'gjf', orca: 'inp', csv: 'csv', pdb: 'pdb', mol: 'mol', sdf: 'sdf', mol2: 'mol2' };
const WITH_ORDERS = ['mol', 'sdf', 'mol2'];
// { text } or { error } for the selected structure and format
function output() {
  const s = structure(); if (!s) return { text: '' };
  const f = settings.format, name = label(current), bonds = analyses[current].bonds;
  const opt = { charge: charges[current], mult: mults[current], route: settings.route, keywords: settings.keywords };
  if ((f === 'gjf' || f === 'orca') && !(Number.isInteger(opt.charge) && Number.isInteger(opt.mult) && opt.mult >= 1)) return { error: t.spinInput };
  if (WITH_ORDERS.includes(f)) {
    const bo = perceived(current);
    if (!bo.ok) return { error: bo.conflict ? t.boConflict(bo.conflict, s.atoms) : t.boFailed(bo.reason, bo.sym) };
    const text = f === 'mol2' ? toMol2(s, name, bonds, bo) : f === 'sdf' ? toSdf([{ structure: s, name, bonds, perceived: bo }]) : toMol(s, name, bonds, bo);
    return text == null ? { error: t.molRange } : { text };
  }
  if (f === 'pdb') { const text = toPdb(s, name, bonds); return text == null ? { error: t.pdbRange } : { text }; }
  if (f === 'orca') { const text = toOrca(s, name, opt); return text == null ? { error: t.orcaUnits } : { text }; }
  return { text: f === 'gjf' ? toGjf(s, name, opt) : f === 'csv' ? toCsv([s], [name]) : toXyz(s, name) };
}
function renderSave() {
  const s = structure(); if (!s) return;
  const f = settings.format, n = result.structures.length;
  for (const el of document.querySelectorAll('#save [data-for]')) el.hidden = !el.dataset.for.split(' ').includes(f);
  const out = output(); $('preview').textContent = out.text ?? out.error;
  // the reason a file cannot be written is shown next to the buttons, since the contents are folded away
  $('saveError').hidden = out.text != null; $('saveError').textContent = out.text == null ? out.error : '';
  $('saveFile').disabled = $('copyText').disabled = out.text == null;
  const needSpin = f === 'gjf' || f === 'orca', q = charges[current], m = mults[current];
  const bad = needSpin && out.text != null && !spinPossible(analyses[current].electrons, q, m);
  $('spinWarn').hidden = !bad; if (bad) $('spinWarn').textContent = t.spinWarn(Number.isFinite(q) ? q : '?', Number.isFinite(m) ? m : '?', analyses[current].electrons);
  // where the charge and multiplicity come from: the pasted input, or the defaults 0 and 1 (nothing stated)
  const fromInput = s.charge != null && q === s.charge && m === s.mult, assumed = s.charge == null && s.mult == null && q === 0 && m === 1;
  $('chargeNote').hidden = !((needSpin || WITH_ORDERS.includes(f)) && (fromInput || assumed));
  $('chargeNote').textContent = assumed ? t.chargeAssumed : t.chargeFromInput;
  const all = $('saveAll'); all.hidden = !(n > 1 && (f === 'xyz' || f === 'csv' || f === 'sdf')); if (!all.hidden) all.textContent = f === 'xyz' ? t.saveAllXyz(n) : f === 'sdf' ? t.saveAllSdf(n) : t.saveAllCsv(n);
  // SDF of all structures: the ones that cannot be written are named before saving
  const note = $('saveAllNote'); note.hidden = true; all.disabled = false;
  if (!all.hidden && f === 'sdf') {
    const left = sdfItems().filter(x => !x.ok).map(x => x.index);
    if (left.length) {
      const k = n - left.length; all.disabled = !k;
      if (k) all.textContent = t.saveAllSdfSome(k, n);
      note.hidden = false; note.textContent = t.sdfLeftOut(left.map(i => label(i)).join(lang === 'ja' ? '、' : ', '));
    }
  }
}
// every structure with whether it can be written to SDF (bond orders found, within V2000)
function sdfItems() {
  return result.structures.map((s, i) => { const x = { structure: s, name: label(i), bonds: analyses[i].bonds, perceived: perceived(i), index: i }; x.ok = x.perceived.ok && toSdf([x]) != null; return x; });
}
$('saveFile').onclick = () => { const out = output(); if (structure() && out.text != null) download(`${fileName(label(current), defaultName(current))}.${EXT[settings.format]}`, out.text, settings.format === 'csv' ? 'text/csv' : 'text/plain'); };
$('saveAll').onclick = () => {
  const all = result.structures.map((s, i) => label(i));
  if (settings.format === 'csv') { download('structures.csv', toCsv(result.structures, all), 'text/csv'); return; }
  if (settings.format !== 'sdf') { download('structures.xyz', toXyzAll(result.structures, all), 'text/plain'); return; }
  // SDF: the structures whose bond orders were found and that fit V2000
  const items = sdfItems().filter(x => x.ok);
  if (!items.length) { status(t.sdfNone, true); return; }
  download('structures.sdf', toSdf(items), 'text/plain');
  if (items.length < all.length) status(t.sdfSome(items.length, all.length), true);
};
$('copyText').onclick = async () => {
  const text = output().text; if (text == null) return;
  try { await navigator.clipboard.writeText(text); status(t.copied); }
  catch (e) {
    // without the Clipboard API: copy from a temporary text box (the file contents may be folded away and not selectable)
    const box = document.createElement('textarea'); box.value = text; box.setAttribute('readonly', ''); box.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.append(box); box.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } box.remove(); $('copyText').focus();
    status(ok ? t.copied : t.copyFailed, !ok);
  }
};
$('name').oninput = () => { edited = true; names[current] = $('name').value; const b = $('structureTable').tBodies[0].rows[current]; if (b) b.querySelector('.select').textContent = label(current); const o = $('structureSelect').options[current]; if (o) o.textContent = label(current); renderHead(); status(''); renderSave(); };
$('format').onchange = () => { settings.format = $('format').value; saveSettings(); status(''); renderSave(); };
$('charge').oninput = () => { edited = true; charges[current] = $('charge').value.trim() === '' ? NaN : Number($('charge').value); renderSave(); draw(false); };
$('mult').oninput = () => { edited = true; mults[current] = $('mult').value.trim() === '' ? NaN : Number($('mult').value); renderSave(); draw(false); };
$('route').oninput = () => { settings.route = $('route').value; saveSettings(); renderSave(); };
$('keywords').oninput = () => { settings.keywords = $('keywords').value; saveSettings(); renderSave(); };

// ---- tables and report ----
const formulaHtml = comp => comp.map(([s, n]) => s + (n > 1 ? `<sub>${n}</sub>` : '')).join('');
const some = (list, limit = 8) => list.slice(0, limit).join(lang === 'ja' ? '、' : ', ') + (list.length > limit ? ' …' : '');
function unitText(s) {
  if ($('unit').value !== 'auto') return t.unitForced(s.unit === 'bohr' ? 'Bohr' : 'Å');
  return s.unit === 'bohr' ? t.unitStatedBohr : s.unitStated ? t.unitStatedA : t.unitAssumed;
}
function notesOf(i) {
  const s = result.structures[i], a = analyses[i], out = [];
  if (a.countMismatch) out.push(`${s.declared} → ${s.atoms.length}`);
  if (a.close.length) out.push(some(a.close.map(([p, q, d]) => `${atomTag(s, p)}–${atomTag(s, q)} ${d.toFixed(2)} Å`), 3));
  if (a.isolated.length) out.push(some(a.isolated.map(k => atomTag(s, k)), 5));
  return out;
}
function renderStructures() {
  const body = $('structureTable').tBodies[0]; body.textContent = '';
  result.structures.forEach((s, i) => {
    const a = analyses[i], row = body.insertRow(), notes = notesOf(i);
    row.setAttribute('aria-current', String(i === current));
    row.innerHTML = `<td><button type="button" class="select" aria-label="${esc(t.selectStructure(i + 1))}">${esc(label(i))}</button></td><td class="num">${s.atoms.length}</td><td>${formulaHtml(a.composition)}</td><td class="num">${a.weight ?? '—'}</td><td>${esc(unitText(s))}</td><td class="notes">${notes.length ? `<span class="flag">${notes.map(esc).join('<br>')}</span>` : ''}</td>`;
    row.querySelector('.select').onclick = () => select(i);
  });
  const sel = $('structureSelect'); sel.textContent = '';
  result.structures.forEach((s, i) => sel.add(new Option(label(i), String(i))));
  // with one structure the line above the view says the same; the list of atoms stays
  const one = result.structures.length < 2;
  // the column of checks only when some structure has a problem
  $('structureTable').classList.toggle('no-notes', result.structures.every((s, i) => !notesOf(i).length));
  $('pickBox').hidden = one; $('structureTable').parentElement.hidden = one; $('structures').querySelector('h2').hidden = one;
}
// A table wider than its box scrolls sideways; it then takes the keyboard focus (arrow keys scroll it) and gets a name.
function markScrollable() {
  for (const el of document.querySelectorAll('.tableWrap')) {
    if (!el.offsetParent || el.scrollWidth <= el.clientWidth + 1) { if ('scroll' in el.dataset) for (const a of ['tabindex', 'role', 'aria-label', 'data-scroll']) el.removeAttribute(a); continue; }
    el.tabIndex = 0; el.setAttribute('role', 'region'); el.dataset.scroll = '';
    el.setAttribute('aria-label', t.scrollTable(el.querySelector('#atomTable') ? t.atomTable : t.structures));
  }
}
addEventListener('resize', markScrollable);
$('atomDetails').addEventListener('toggle', markScrollable);
function renderAtoms() {
  const body = $('atomTable').tBodies[0], s = structure(); body.textContent = ''; if (!s) return;
  const html = s.atoms.map((a, i) => `<tr data-i="${i}"><td class="num"><button type="button" class="pick">${i + 1}</button></td><td>${a.sym}</td><td class="num">${fmt(a.x)}</td><td class="num">${fmt(a.y)}</td><td class="num">${fmt(a.zc)}</td></tr>`).join('');
  body.innerHTML = html;
}
$('atomTable').addEventListener('click', e => { const b = e.target.closest('.pick'); if (b) pick(Number(b.closest('tr').dataset.i)); });
const lineItem = (no, text, extra = '') => `<li><span class="no">${esc(t.lineNo(no))}</span><code>${esc(text)}</code>${extra}</li>`;
let reportNotes = 0, reportStrong = false;
// the line above the view: structure (when there are several), formula, atom count and a link to the report
function renderHead() {
  const s = structure(), a = analyses[current];
  $('viewHead').hidden = !s; if (!s) { $('readSummary').hidden = true; return; }
  const one = result.structures.length < 2;
  $('viewInfo').textContent = one ? label(current) : '';
  // under the view: number of structures, then atoms, formula, molecular weight and unit of the structure shown
  const sum = $('readSummary'); sum.hidden = false;
  sum.innerHTML = `<span class="read-head">${esc(t.readResult)}</span>` + [t.readStructures(result.structures.length), t.readAtoms(s.atoms.length)].map(esc).concat(formulaHtml(a.composition), a.weight != null ? esc(t.viewWeight(a.weight)) : null, esc(t.readUnit(s.unit))).filter(Boolean).map(x => `<span>${x}</span>`).join('');
  const link = $('warnLink');
  link.hidden = !reportNotes; link.textContent = t.reportLink(reportNotes); link.classList.toggle('flag', reportStrong);
}
function renderReport() {
  const n = result.structures.length, atoms = result.structures.reduce((s, x) => s + x.atoms.length, 0);
  $('summary').textContent = n ? t.summaryFmt(n, atoms) : t.nothingFound;
  const strong = [], plain = [];
  result.structures.forEach((s, i) => {
    const a = analyses[i], name = label(i);
    if (a.countMismatch) strong.push(t.warnCount(name, s.declared, s.atoms.length));
    if (a.close.length) strong.push(t.warnClose(name, some(a.close.map(([p, q, d]) => `${atomTag(s, p)}–${atomTag(s, q)} ${d.toFixed(2)} Å`))));
    if (a.isolated.length) strong.push(t.warnIsolated(name, some(a.isolated.map(k => atomTag(s, k)))));
  });
  for (const x of result.notices) {
    if (x.kind === 'column') strong.push(t.warnColumn(x.from, x.to, x.atoms));
    else if (x.kind === 'sideBySide') strong.push((x.chosen ? t.warnSideBySideSplit(x.from, x.to, x.cols) : x.separate ? t.warnSideBySideSeparate(x.from, x.to, x.cols) : t.warnSideBySide(x.from, x.to, x.cols, x.atoms)) + t.columnsHint);
    else if (x.kind === 'columnSuspect') strong.push(t.warnColumnSuspect(x.from, x.to));
    else if (x.kind === 'serialAsZ') strong.push(t.warnSerialAsZ(label(x.structure)));
    else if (x.kind === 'zInteger') strong.push(t.warnZInteger(x.from, x.to, x.count));
    else if (x.kind === 'pdbName') strong.push(t.warnPdbName(label(x.structure), x.names.join(', ')));
    else if (x.kind === 'doubleSpaced') plain.push(t.warnDoubleSpaced);
    else if (x.kind === 'flat') strong.push(t.warnFlat(label(x.structure)));
    else if (x.kind === 'cifAsym' && !plain.includes(t.warnCifAsym)) plain.push(t.warnCifAsym);
    else if (x.kind === 'cifPart') strong.push(t.warnCifPart(label(x.structure), x.got, x.want));
    else if (x.kind === 'cifNoCell' && !strong.includes(t.warnCifNoCell)) strong.push(t.warnCifNoCell);
  }
  const formats = [...new Set(result.notices.filter(x => x.kind === 'format').map(x => x.format))];
  if (formats.length) plain.unshift(t.warnFormat(formats.join(lang === 'ja' ? '、' : ', ')));
  if ($('unit').value === 'auto') {
    if (result.structures.some(s => s.unit === 'bohr')) plain.push(t.warnBohr);
    if (result.structures.some(s => !s.unitStated)) plain.push(t.warnUnitAssumed);
  } else if ($('unit').value === 'bohr' && n) plain.push(t.warnBohr);
  reportNotes = strong.length + plain.length + (result.unread.length ? 1 : 0); reportStrong = strong.length > 0 || result.unread.length > 0;
  $('warnings').innerHTML = strong.map(x => `<li class="strong">${esc(x)}</li>`).join('') + plain.map(x => `<li>${esc(x)}</li>`).join('');
  $('unreadBox').hidden = !result.unread.length;
  $('unread').innerHTML = result.unread.map(u => lineItem(u.line, u.text, `<span class="why">${esc(t.reason[u.reason] || u.reason)}</span>`)).join('');
  const groups = summarizeFixes(result.fixes);
  $('fixesBox').hidden = !groups.length; $('fixesHead').textContent = t.fixesHead;
  $('fixes').innerHTML = groups.map(g => `<details><summary>${esc(t.fix[g.kind] || g.kind)} <span>${esc(t.linesFmt(lineRanges(g.lines), g.lines.length))}</span></summary><ul class="line-list">${g.items.slice(0, 200).map(f => lineItem(f.line, f.text)).join('')}</ul></details>`).join('');
  $('ignoredBox').hidden = !result.ignored.length;
  $('ignoredHead').textContent = t.ignoredHead(result.ignored.length);
  $('ignored').innerHTML = result.ignored.slice(0, 500).map(x => lineItem(x.line, x.text, x.name ? `<span class="tag">${esc(t.usedAsName)}</span>` : '')).join('');
}
function select(i) {
  current = i; picked = []; $('picked').textContent = t.pickHint; status('');
  [...$('structureTable').tBodies[0].rows].forEach((row, k) => row.setAttribute('aria-current', String(k === i)));
  const s = structure();
  $('name').value = names[i]; $('charge').value = Number.isFinite(charges[i]) ? charges[i] : ''; $('mult').value = Number.isFinite(mults[i]) ? mults[i] : '';
  $('structureSelect').value = String(i);
  renderAtoms(); renderSave(); renderHead(); draw(true); markScrollable();
  return s;
}

// ---- reading ----
function read() {
  const text = $('paste').value, lost = edited; edited = false;
  result = parseCoordinates(text, { unit: $('unit').value, columns: $('columns').value });
  // the choice for side-by-side tables is shown while such a table is read or a choice is set
  $('columnsField').hidden = !result.notices.some(x => x.kind === 'sideBySide') && $('columns').value === 'auto';
  analyses = result.structures.map(analyze); perceptions = [];
  names = result.structures.map((s, i) => s.name || t.unnamed(i + 1));
  charges = result.structures.map(s => s.charge ?? 0); mults = result.structures.map(s => s.mult ?? 1);
  current = 0; picked = [];
  const any = result.structures.length > 0, typed = text.trim() !== '';
  $('results').hidden = !typed;
  for (const id of ['structures', 'save', 'quickSave']) $(id).hidden = !any;
  if (!any) $('saveError').hidden = $('spinWarn').hidden = true;
  $('savePng').disabled = $('savePngLarge').disabled = $('resetView').disabled = $('mirror').disabled = $('fullScreen').disabled = !any;
  if (!any && isFull()) toggleFull(false);
  renderStructures(); renderReport(); markScrollable();
  if (any) select(0); else { $('picked').textContent = t.pickHint; renderHead(); draw(false); }
  if (lost && any) status(t.editsLost, true);
}
$('structureSelect').onchange = () => select(Number($('structureSelect').value));
let timer = 0;
// files are read asynchronously: typing, clearing, an example or another file makes a pending read stale
let loading = 0;
$('paste').addEventListener('input', () => { loading++; $('fileStatus').textContent = ''; clearTimeout(timer); timer = setTimeout(read, 200); });
$('paste').addEventListener('paste', () => { clearTimeout(timer); timer = setTimeout(read, 0); });
$('unit').onchange = read;
$('columns').onchange = read;
$('clear').onclick = () => { loading++; $('paste').value = ''; $('fileStatus').textContent = ''; beforeExample = null; $('exampleUndo').hidden = true; read(); $('paste').focus(); };

// Files are read in the browser and put into the paste box, so the report shows their line numbers.
// A CIF may be larger (up to MAX_CIF_BYTES each): its reflection data and embedded files are left out before it is
// put into the box (trimCif), and what is left counts toward MAX_BYTES.
const MAX_BYTES = 10 * 1024 * 1024, MAX_CIF_BYTES = 50 * 1024 * 1024;
const isCif = f => /\.(?:mm)?cif$/i.test(f.name);
async function openFiles(files) {
  const list = [...files]; if (!list.length) return;
  const me = ++loading;
  const out = $('fileStatus'); out.classList.remove('error');
  // a failed read leaves the input as it was; a stale one (something newer was chosen) is ignored
  const fail = text => { if (me !== loading) return; out.textContent = text; out.classList.add('error'); };
  const big = [...list].sort((a, b) => b.size - a.size);
  if (list.reduce((n, f) => n + (isCif(f) ? 0 : f.size), 0) > MAX_BYTES) return fail(t.fileTooBig(big.find(f => !isCif(f)).name));
  const hugeCif = list.find(f => isCif(f) && f.size > MAX_CIF_BYTES); if (hugeCif) return fail(t.fileTooBig(hugeCif.name));
  const parts = [], trimmed = []; let total = 0;
  for (const f of list) {
    let text;
    try { text = await f.text(); } catch (e) { return fail(t.fileNotText(f.name)); }
    if (me !== loading) return;
    if (text.slice(0, 4000).includes('\u0000')) return fail(t.fileNotText(f.name));
    if (isCif(f)) { const c = trimCif(text.replace(/\r\n?/g, '\n')); text = c.text; if (c.removed) trimmed.push([f.name, c.removed]); }
    total += text.length; if (total > MAX_BYTES) return fail(t.fileTooBig(f.name));
    // a line with the file name starts each file: the reader takes the files one by one, and the name
    // (without its extension) names a structure that has no name of its own
    parts.push(`=== ${f.name.replace(/[\r\n]/g, ' ')} ===\n${text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')}\n`);
  }
  if (me !== loading) return;
  // the file replaces the input: an example's restore point no longer applies
  beforeExample = null; $('exampleUndo').hidden = true;
  $('paste').value = parts.join('\n'); read(); out.textContent = [t.filesLoaded(list.length), ...trimmed.map(([name, n]) => t.cifTrimmed(name, n))].join(' ');
}
$('openFile').onclick = () => $('file').click();
$('file').onchange = () => { openFiles($('file').files); $('file').value = ''; };
{
  const pane = $('inputPane'), hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  pane.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); pane.classList.add('drop'); } });
  pane.addEventListener('dragleave', () => pane.classList.remove('drop'));
  pane.addEventListener('drop', e => { if (hasFiles(e)) { e.preventDefault(); pane.classList.remove('drop'); openFiles(e.dataTransfer.files); } });
  // a file dropped beside the box must not replace the page
  for (const type of ['dragover', 'drop']) window.addEventListener(type, e => { if (hasFiles(e)) e.preventDefault(); });
}

// A made-up sample in the style of an SI: minus signs of a PDF, a page number, a Gaussian table.
const EXAMPLE = `Cartesian coordinates (Å)

Ethanol
C   −0.8544    0.2235    0.2418
C    0.3871   −0.3585   −0.4015
O    1.5316    0.3843   −0.0073
H   −1.7476   −0.3278
−0.0651
H   −0.9749    1.2758   −0.0359
S12
H   −0.7771    0.1892    1.3335
H    0.5283   −1.4032   −0.1080
H    0.3103   −0.3138   −1.4917
H    1.5966    0.3305    0.9614

Water
 ---------------------------------------------------------------------
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
 ---------------------------------------------------------------------
      1          8           0        0.007300    0.397700    0.000000
      2          1           0       -0.767000   -0.184900    0.000000
      3          1           0        0.759700   -0.212900    0.000000
 ---------------------------------------------------------------------
`;
// (+)-catechin: the input coordinates of the first calculation in the Gaussian guide (gaussian/start.html), in Å
const CATECHIN = `35
(+)-catechin (Angstrom)
C     -4.273953    -0.303693    -0.688531
C     -4.360353    -1.556559    -0.095452
C     -3.212798    -2.131002     0.447241
C     -1.978114    -1.471723     0.400333
C     -1.922713    -0.200459    -0.180401
C     -3.064357     0.379581    -0.738310
C     -0.748360    -2.098376     0.989688
C      0.525221    -1.407979     0.507751
C      0.306825     0.117488     0.562554
O     -0.778212     0.542255    -0.278594
C      1.550077     0.867353     0.100565
O      1.605531    -1.838617     1.343802
C      2.406427     1.452857     1.046538
C      3.552537     2.111458     0.622618
C      3.867579     2.202085    -0.730020
C      3.036580     1.628812    -1.683120
C      1.881111     0.960352    -1.265823
O      5.011923     2.866944    -1.073397
O      4.378763     2.672402     1.553820
O     -3.276686    -3.361912     1.038462
O     -5.414027     0.229811    -1.214218
H     -5.318474    -2.064636    -0.066428
H     -2.989951     1.360817    -1.196191
H     -0.688212    -3.162234     0.728534
H     -0.813021    -2.046815     2.084457
H      0.738666    -1.729514    -0.520082
H      0.079252     0.432717     1.590721
H      2.421197    -1.430259     1.000734
H      2.189187     1.397446     2.110446
H      3.262748     1.689122    -2.742720
H      1.227879     0.514875    -2.014964
H      5.083884     2.863486    -2.043427
H      5.098299     3.078194     1.030209
H     -4.195289    -3.677126     1.006539
H     -5.207333     1.107551    -1.576955
`;
const SIDE_EXAMPLE = `Cartesian coordinates (Å)
Ethane Water
X Y Z X Y Z
C   −0.7560   0.0000   0.0000   O    0.0000    0.0000    0.1173
C    0.7560   0.0000   0.0000   H    0.0000    0.7572
−
0.4692
H   −1.1404   0.6586   0.7845   H    0.0000   −0.7572   −0.4692
H   −1.1404   0.3501   −0.9626
S7
H   −1.1404   −1.0087   0.1781
H    1.1404   −0.3501   0.9626
H    1.1404   1.0087   −0.1781
H    1.1404   −0.6586   −0.7845
`;
const EXAMPLES = { catechin: CATECHIN, ethanol: EXAMPLE, sideBySide: SIDE_EXAMPLE };
let beforeExample = null;
function loadExample(key) {
  const prev = $('paste').value, prevUnit = $('unit').value;
  // a pending read of typed text or a file would overwrite the example: cancel it
  loading++; clearTimeout(timer); $('fileStatus').textContent = ''; $('fileStatus').classList.remove('error'); status('');
  // the example coordinates are in Å; a unit chosen earlier (e.g. Bohr) would change the distances
  $('unit').value = 'auto';
  $('paste').value = EXAMPLES[key]; read();
  // the user's own input is kept while one example follows another; an empty input has nothing to restore
  const example = Object.values(EXAMPLES).includes(prev);
  if (!example) beforeExample = prev.trim() !== '' ? { text: prev, unit: prevUnit } : null;
  $('exampleUndo').hidden = !beforeExample;
}
for (const b of document.querySelectorAll('[data-example]')) b.addEventListener('click', () => {
  loadExample(b.dataset.example); $('exampleMenu').open = false; $('example').focus({ preventScroll: true });
});
// the list opens above the button when there is no room under it (the button near the bottom of the window)
$('exampleMenu').addEventListener('toggle', () => {
  const m = $('exampleMenu'), list = m.querySelector('.example-list');
  m.classList.remove('up');
  if (!m.open) return;
  const r = list.getBoundingClientRect();
  if (r.bottom > innerHeight && m.getBoundingClientRect().top - r.height - 8 > 0) m.classList.add('up');
});
$('exampleMenu').addEventListener('keydown', e => { if (e.key === 'Escape' && $('exampleMenu').open) { $('exampleMenu').open = false; $('example').focus({ preventScroll: true }); } });
$('undoExample').onclick = () => { if (beforeExample == null) return; $('paste').value = beforeExample.text; $('unit').value = beforeExample.unit; beforeExample = null; $('exampleUndo').hidden = true; read(); $('paste').focus(); };
$('paste').addEventListener('input', () => { beforeExample = null; $('exampleUndo').hidden = true; });

// ---- start ----
for (const [id, key] of [['style', 'style'], ['background', 'background'], ['format', 'format'], ['palette', 'palette'], ['shading', 'shading']]) { $(id).value = settings[key]; if ($(id).value !== settings[key]) { settings[key] = DEFAULTS[key]; $(id).value = settings[key]; } }
// a change of projection refits the view
for (const id of ['showH', 'showNumbers', 'showMeasure', 'outline', 'perspective', 'fog']) { $(id).checked = settings[id]; $(id).onchange = () => { settings[id] = $(id).checked; saveSettings(); draw(id === 'perspective'); }; }
for (const id of ['style', 'background', 'palette', 'shading']) $(id).onchange = () => { settings[id] = $(id).value; saveSettings(); draw(false); };
$('route').value = settings.route; $('keywords').value = settings.keywords;
applyBackground();
read();

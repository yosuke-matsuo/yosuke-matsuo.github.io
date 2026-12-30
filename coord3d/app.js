// Coord3D: the page. Reading is in parse.js, checks in analyze.js, files in export.js; this file shows them.
// Pasted text and opened files are processed in the browser and sent nowhere: the page loads only its own files from
// the same site and nothing from other hosts (checked by the tests).
import { strings } from './text.js?v=20261230-4';
import { parseCoordinates } from './parse.js?v=20261230-4';
import { plainTitle } from './titles.js?v=20261230-4';
import { trimCif } from './formats.js?v=20261230-4';
import { analyze, spinPossible, summarizeFixes, lineRanges, distance, angle, dihedral, mirrorImage, superpose } from './analyze.js?v=20261230-4';
import { toXyz, toXyzAll, toGjf, toOrca, toCsv, toPdb, toMol, toSdf, toMol2, fileName, defaultName, gaussianUnits, orcaUnits, gjfRoute } from './export.js?v=20261230-4';
import { perceiveBondOrders, checkInputBonds } from './bondorder.js?v=20261230-4';
import { Z_OF, vdwRadius } from './elements.js?v=20261230-4';
import { paletteColor, setPngDpi } from './figure.js?v=20261230-4';

const $ = id => document.getElementById(id);
const lang = document.documentElement.lang === 'en' ? 'en' : 'ja';
const t = strings[lang];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The language buttons open the page in the other language. ?lang= of old links does the same.
function otherPage(l) { const u = new URL(l === 'en' ? 'en/' : '../', location.href); const q = new URLSearchParams(location.search); q.delete('lang'); u.search = q.toString(); u.hash = location.hash; return u.href; }
{ const q = new URLSearchParams(location.search).get('lang'); if ((q === 'ja' || q === 'en') && q !== lang) location.replace(otherPage(q)); }
try { localStorage.setItem('ym-language', lang); } catch (e) { /* storage blocked */ }
// The input goes with the user to the other page: it is put into sessionStorage (this tab only) and taken out again as soon as
// that page opens. When it cannot be put there (too large, storage blocked), the user is asked before it is lost.
const HANDOVER = 'coord3d-input';
function setLanguage(value) {
  if (value === lang) return;
  const text = $('paste').value;
  if (text.trim() && text !== sharedText) {
    try { sessionStorage.setItem(HANDOVER, JSON.stringify({ text, unit: $('unit').value, columns: $('columns').value, edited })); }
    catch (e) { if (!confirm(t.languageLosesInput)) return; }
  }
  try { localStorage.setItem('ym-language', value); } catch (e) { /* storage blocked */ }
  location.href = otherPage(value);
}
$('langJa').onclick = () => setLanguage('ja'); $('langEn').onclick = () => setLanguage('en');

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
// an error in the search is shown as a structure whose bond orders were not found, not as a page that stops
// (`fail`: the value returned instead)
function tryPerceive(f, fail = { ok: false, reason: 'failed' }) { try { return f(); } catch (e) { console.error(e); return fail; } }
function perceived(i) {
  const q = charges[i], m = mults[i], key = `${q} ${m}`, s = result.structures[i];
  if (perceptions[i]?.key !== key) {
    const r = !Number.isInteger(q) || !Number.isInteger(m) || m < 1 ? { ok: false, reason: 'input' }
      : s.atoms.length > MAX_PERCEIVE ? { ok: false, reason: 'tooComplex' } : tryPerceive(() => perceiveBondOrders(s.atoms, analyses[i].bonds, q, m));
    // a MOL/SDF file with a bond table: a result that contradicts it is not used
    const c = r.ok ? tryPerceive(() => checkInputBonds(analyses[i].bonds, s.input, r, q, s.atoms), 'failed') : null;
    perceptions[i] = { key, r: c === 'failed' ? { ok: false, reason: 'failed' } : c ? { ok: false, conflict: c } : r };
  }
  return perceptions[i].r;
}
const structure = () => result.structures[current];
const label = i => names[i] || t.unnamed(i + 1);
// the title in a saved file: a structure without a name of its own is structure-1, ... in both languages
// (a mirror image that keeps the name given by the page is "name (mirror image)" in both languages: some formats take only ASCII)
const fileLabel = i => { const s = result.structures[i]; return s?.made && names[i] === s.pageName ? s.fileLabel : names[i] && names[i] !== t.unnamed(i + 1) ? names[i] : defaultName(i); };
let sharedText = null;
// structures from the papers: conformation symbols in the names with sub- and superscripts and italics (the name field and file names stay plain text)
const CONF_SYMBOLS = [[' ¹C₄ ', ' <sup>1</sup><i>C</i><sub>4</sub> '], [' ³S₁ ', ' <sup>3</sup><i>S</i><sub>1</sub> '], [' BO,3 ', ' <i>B</i><sub>O,3</sub> ']];
const isShared = () => sharedText !== null && $('paste').value === sharedText;
const labelHtml = i => { const h = esc(label(i)); return isShared() ? CONF_SYMBOLS.reduce((x, [a, b]) => x.replace(a, b), h) : h; };
const atomTag = (s, i) => `${s.atoms[i].sym}${i + 1}`;
const fmt = v => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);

// ---- 3D view ----
let viewer = null, viewer2 = null, viewerFailed = false;
const elementColor = sym => settings.colors[sym] || paletteColor(Z_OF[sym], settings.palette, settings.background === 'dark');
const AO = { weak: 0.6, strong: 1.4 };
function createViewer(el) {
  const v = window.$3Dmol.createViewer(el, { backgroundColor: '#101418', antialias: true });
  if (!v) throw new Error('no WebGL');
  new ResizeObserver(() => { if (el.clientWidth) { v.resize(); v.render(); } }).observe(el);
  return v;
}
function makeViewer() {
  if (viewer || viewerFailed) return viewer;
  try {
    if (!window.$3Dmol) throw new Error('3Dmol.js is not loaded');
    viewer = createViewer($('viewer'));
  } catch (e) { viewer = null; viewerFailed = true; $('viewerEmpty').textContent = t.viewerFailed; $('viewerEmpty').hidden = false; }
  return viewer;
}
// the second view of two structures side by side; each turn, zoom or move of one view is copied to the other
// unless the views are unlinked
let syncing = false;
function linkViews(from, to) { from.setViewChangeCallback(view => { if (syncing || !compared() || compareMode !== 'side' || !$('linkViews').checked) return; syncing = true; try { to.setView(view); } finally { syncing = false; } }); }
function makeViewer2() {
  if (viewer2 || !makeViewer()) return viewer2;
  try { viewer2 = createViewer($('viewer2')); linkViews(viewer, viewer2); linkViews(viewer2, viewer); } catch (e) { viewer2 = null; }
  return viewer2;
}
// Comparing two structures: the other structure is turned and moved onto the shown one (superpose: same elements in the
// same order), or only centered on it. Shown beside it (side) or in one view in one color (overlay).
let compareWith = -1, compareMode = 'side';
const compared = () => (compareWith >= 0 && compareWith !== current && result.structures[compareWith] ? compareWith : -1) >= 0;
const OVERLAY_COLOR = { dark: '#f2a541', light: '#c26a0a' };
function comparedAtoms() {
  const a = structure(), b = result.structures[compareWith], fit = superpose(a, b);
  if (fit) return { atoms: fit.atoms, fit };
  const c = s => ['x', 'y', 'zc'].map(k => s.atoms.reduce((sum, p) => sum + p[k], 0) / s.atoms.length), ca = c(a), cb = c(b);
  return { atoms: b.atoms.map(p => ({ ...p, x: p.x - cb[0] + ca[0], y: p.y - cb[1] + ca[1], zc: p.zc - cb[2] + ca[2] })), fit: null };
}
function applyBackground() {
  const box = $('viewer').parentElement; box.classList.toggle('dark', settings.background === 'dark'); box.classList.toggle('transparent', settings.background === 'transparent');
  for (const v of [viewer, viewer2]) {
    if (!v) continue;
    if (settings.background === 'dark') v.setBackgroundColor(0x101418, 1);
    else v.setBackgroundColor(0xffffff, settings.background === 'transparent' ? 0 : 1);
  }
}
// One structure as a model of view v: atoms (coordinates to draw), the bonds and contacts of analysis an, bond orders bo.
// color: one color for all the atoms (the other structure of an overlay, drawn thinner).
function addStructure(v, atoms, an, bo, color) {
  const shown = atoms.map((a, i) => i).filter(i => settings.showH || atoms[i].z !== 1 || atoms.every(a => a.z === 1));
  const place = new Map(shown.map((i, k) => [i, k])), bonds = shown.map(() => []), orders = shown.map(() => []);
  const orderOf = k => (bo.ok ? bo.orders[k] : 1);
  an.bonds.forEach(([i, j], k) => {
    if (!place.has(i) || !place.has(j)) return;
    bonds[place.get(i)].push(place.get(j)); bonds[place.get(j)].push(place.get(i));
    orders[place.get(i)].push(orderOf(k)); orders[place.get(j)].push(orderOf(k));
  });
  const model = v.addModel();
  model.addAtoms(shown.map((i, k) => ({ elem: atoms[i].sym, x: atoms[i].x, y: atoms[i].y, z: atoms[i].zc, serial: i + 1, bonds: bonds[k], bondOrder: orders[k] })));
  const colorfunc = color ? () => color : a => elementColor(a.elem), lone = shown.filter((i, k) => !bonds[k].length).map(i => i + 1);
  if (color) {
    model.setStyle({}, settings.style === 'line' ? { line: { linewidth: 2, colorfunc } } : { stick: { radius: 0.1, colorfunc } });
    if (lone.length) model.setStyle({ serial: lone }, { sphere: { radius: 0.2, colorfunc } });
  } else if (settings.style === 'spacefill') {
    for (const sym of new Set(atoms.map(a => a.sym))) model.setStyle({ elem: sym }, { sphere: { radius: vdwRadius(Z_OF[sym]), colorfunc } });
  } else if (settings.style === 'stick') {
    model.setStyle({}, { stick: { radius: 0.17, colorfunc } });
    if (lone.length) model.setStyle({ serial: lone }, { sphere: { radius: 0.3, colorfunc } });
  } else if (settings.style === 'line') {
    model.setStyle({}, { line: { linewidth: 2, colorfunc } });
    if (lone.length) model.setStyle({ serial: lone }, { sphere: { radius: 0.2, colorfunc } });
  } else {
    model.setStyle({}, { stick: { radius: 0.12, colorfunc }, sphere: { radius: 0.36, colorfunc } });
    model.setStyle({ elem: 'H' }, { stick: { radius: 0.12, colorfunc }, sphere: { radius: 0.25, colorfunc } });
  }
  // contacts as thin dashed lines, not bonds: of a metal of groups 1 and 2, Sc, Y or a lanthanide (K+ with O, a cation-pi
  // contact), two metals far apart, an agostic H, an atom between two others in a transition state (analyze.js)
  if (settings.style !== 'spacefill' || color) for (const [i, j] of an.contacts) {
    if (place.has(i) && place.has(j)) v.addCylinder({ start: { x: atoms[i].x, y: atoms[i].y, z: atoms[i].zc }, end: { x: atoms[j].x, y: atoms[j].y, z: atoms[j].zc }, radius: 0.04, color: color || '#8a8f98', dashed: true, dashLength: 0.18, gapLength: 0.14, fromCap: 1, toCap: 1 });
  }
  return { shown, place, model };
}
// the view settings, atom numbers, picked atoms and their measurement for view v showing atoms; atoms of the models
// in clickable are picked (those of the shown structure, or of a compared structure with the same atoms in the same order)
function finishView(v, atoms, shown, place, clickable) {
  const outline = settings.outline && settings.style !== 'line', ao = AO[settings.shading];
  v.setViewStyle({ style: [outline ? 'outline' : '', ao ? 'ambientOcclusion' : ''].join(' '), color: settings.background === 'dark' ? 'white' : 'black', width: 0.04, strength: ao });
  v.setProjection(settings.perspective ? 'perspective' : 'orthographic');
  v.enableFog(settings.fog);
  // (labels are added without drawing, the last argument: addLabel would draw the whole view again for each of them)
  if (settings.showNumbers && shown.length <= 600) for (const i of shown) v.addLabel(String(i + 1), { position: { x: atoms[i].x, y: atoms[i].y, z: atoms[i].zc }, fontSize: 12, fontColor: settings.background === 'dark' ? 'white' : 'black', showBackground: true, backgroundColor: settings.background === 'dark' ? 'black' : 'white', backgroundOpacity: 0.55, alignment: 'center', inFront: true }, undefined, true);
  for (const model of clickable) v.setClickable({ model }, true, a => pick(a.serial - 1));
  // atoms picked for a measurement, joined in the order they were picked
  const at = i => ({ x: atoms[i].x, y: atoms[i].y, z: atoms[i].zc });
  for (const i of picked) if (place.has(i)) v.addSphere({ center: at(i), radius: settings.style === 'spacefill' ? vdwRadius(atoms[i].z) + 0.15 : 0.55, color: '#06b6d4', opacity: 0.55 });
  for (let k = 1; k < picked.length; k++) if (place.has(picked[k - 1]) && place.has(picked[k])) v.addCylinder({ start: at(picked[k - 1]), end: at(picked[k]), radius: 0.04, color: '#06b6d4', dashed: true, fromCap: 1, toCap: 1 });
  const m = settings.showMeasure && picked.every(i => place.has(i)) && measureLabel({ atoms });
  if (m) v.addLabel(m.text, { position: m.position, fontSize: 14, fontColor: 'black', showBackground: true, backgroundColor: '#06b6d4', backgroundOpacity: 0.85, alignment: 'center', inFront: true }, undefined, true);
}
const clearView = v => { if (v) { v.removeAllModels(); v.removeAllLabels(); v.removeAllShapes(); } };
function draw(fit) {
  const s = structure();
  $('viewerEmpty').hidden = !!s && !viewerFailed;
  $('clearPick').hidden = !s || !picked.length;
  const n = result.structures.length; $('structNav').hidden = !s || !canStep(); $('structPos').textContent = `${current + 1} / ${n}`;
  const other = s && compared() ? comparedAtoms() : null, side = !!other && compareMode === 'side' && !!makeViewer2();
  showCompare(other, side);
  if (!s) { $('legend').hidden = true; if (viewer) { clearView(viewer); viewer.render(); } return; }
  if (!makeViewer()) { return; }
  clearView(viewer); clearView(viewer2);
  applyBackground();
  const { shown, place, model } = addStructure(viewer, s.atoms, analyses[current], perceived(current));
  renderLegend(shown);
  // the same atoms are picked and measured in both structures (only for the same elements in the same order)
  const overlay = other && !side ? addStructure(viewer, other.atoms, analyses[compareWith], perceived(compareWith), OVERLAY_COLOR[settings.background === 'dark' ? 'dark' : 'light']) : null;
  finishView(viewer, s.atoms, shown, place, overlay && other.fit ? [model, overlay.model] : [model]);
  if (side) {
    const second = addStructure(viewer2, other.atoms, analyses[compareWith], perceived(compareWith));
    finishView(viewer2, other.atoms, second.shown, other.fit ? second.place : new Map(), other.fit ? [second.model] : []);
  }
  sideAtoms = side ? other.atoms : null;
  if (fit) fitView();
  // unlinked, a redraw (picking, display settings) keeps the second view's own camera
  if (side) { if (fit || $('linkViews').checked) viewer2.setView(viewer.getView()); viewer2.render(); }
  viewer.render();
}
// the height of the comparison bar (it wraps on narrow screens)
function barHeight() { const h = $('compareControls').offsetHeight; if (h) box().style.setProperty('--bar-h', `${h}px`); }
new ResizeObserver(barHeight).observe($('compareControls'));
// the names of the two structures on the views, the controls and the RMSD below the view
function showCompare(other, side) {
  const n = result.structures.length, vb = box(), was = vb.classList.contains('pair'), hadBar = vb.classList.contains('has-bar');
  vb.classList.toggle('pair', side); $('viewer2').hidden = !side;
  // the bar at the bottom of the view (two or more structures): the views end above it
  $('compareControls').hidden = n < 2; vb.classList.toggle('has-bar', n >= 2); if (n >= 2) barHeight();
  $('compareModeBox').hidden = !other; $('linkViewsBox').hidden = !side;
  $('compareMode').disabled = !other; $('linkViews').disabled = !side;
  // the views get their new size now, before the view is fitted (the observers would resize them later)
  if (was !== side || hadBar !== n >= 2) for (const v of [viewer, viewer2]) if (v) v.resize();
  $('tag1').hidden = $('tag2').hidden = !other;
  const sel = $('compareWith'), want = ['-1', ...result.structures.map((x, i) => String(i)).filter(i => Number(i) !== current)];
  if ([...sel.options].map(o => o.value).join() !== want.join() || [...sel.options].some((o, k) => k && o.textContent !== `${Number(o.value) + 1}: ${label(Number(o.value))}`)) {
    sel.textContent = ''; sel.add(new Option(t.compareNone, '-1'));
    for (const i of want.slice(1)) sel.add(new Option(`${Number(i) + 1}: ${label(Number(i))}`, i));
  }
  sel.value = other ? String(compareWith) : '-1';
  if (!other) { $('compareInfo').hidden = true; return; }
  $('tag1').innerHTML = `${current + 1}: ${labelHtml(current)}`; $('tag2').innerHTML = `${compareWith + 1}: ${labelHtml(compareWith)}`;
  $('tag2').classList.toggle('overlay', !side); $('tag2').style.setProperty('--swatch', OVERLAY_COLOR[settings.background === 'dark' ? 'dark' : 'light']);
  const f = other.fit;
  $('compareInfo').textContent = f ? t.compareRmsd(f.count, f.rmsd.toFixed(3), f.hydrogens) : t.compareNoMatch;
  // the structures of a paper are conformers or isomers shown side by side: the RMSD is not shown
  $('compareInfo').hidden = isShared();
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
// zoomTo() fits the height only: a view narrower than it is high (two views side by side) is zoomed out to fit the width
// the atoms of the second view: the view is fitted to both structures, as the second view takes the same camera
let sideAtoms = null;
function fitView() {
  if (sideAtoms) {
    // atoms without a style are not drawn but are counted by zoomTo
    const both = viewer.addModel();
    both.addAtoms(sideAtoms.map((a, i) => ({ elem: a.sym, x: a.x, y: a.y, z: a.zc, serial: i + 1, bonds: [] })));
    viewer.zoomTo(); viewer.removeModel(both);
  } else viewer.zoomTo();
  if (!settings.perspective) viewer.zoom(1.4);
  const el = $('viewer'), r = el.clientWidth / el.clientHeight; if (r > 0 && r < 1) viewer.zoom(r);
}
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
// no stepping when the only two structures are compared with each other
const canStep = () => { const n = result.structures.length; return n > 2 || (n === 2 && !compared()); };
function step(d) { const n = result.structures.length; if (canStep()) select((current + d + n) % n); }
// the value measured on the picked atoms of a list of atoms ('—' when it is not defined: an angle at two atoms in one place)
function measured(atoms) {
  const p = picked.map(i => atoms[i]), shown = (w, k) => (Number.isFinite(w) ? w.toFixed(k) : '—');
  return p.length === 2 ? shown(distance(...p), 3) : p.length === 3 ? shown(angle(...p), 1) : p.length === 4 ? shown(dihedral(...p), 1) : '';
}
function showPicked() {
  const s = structure(), p = picked.map(i => s.atoms[i]), tag = picked.map(i => atomTag(s, i)).join('–');
  // with a structure compared atom by atom, the value of each structure after its name
  const fit = p.length >= 2 && compared() ? comparedAtoms().fit : null;
  const value = fit ? `${names[current]} ${measured(s.atoms)}, ${names[compareWith]} ${measured(fit.atoms)}` : measured(s.atoms);
  let text = t.pickHint;
  if (p.length === 1) text = t.pickedFmt(picked[0] + 1, p[0].sym, fmt(p[0].x), fmt(p[0].y), fmt(p[0].zc));
  else if (p.length === 2) text = t.distanceFmt(tag, value);
  else if (p.length === 3) text = t.angleFmt(tag, value);
  else if (p.length === 4) text = t.dihedralFmt(tag, value);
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
// the view under the pointer: the first or (two structures side by side) the second
const viewOf = el => (el === $('viewer2') ? viewer2 : viewer);
function turnTo(el, x, y) {
  const v = viewOf(el), view = v.getView();
  view.splice(4, 4, ...dragTurn(view.slice(4, 8), x - dragAt.x, y - dragAt.y, el.clientWidth, el.clientHeight));
  dragAt = { x, y }; v.setView(view);
}
const modified = e => e.shiftKey || e.ctrlKey || e.metaKey;
// listeners on the box run before those of 3Dmol.js on its canvas (capture)
for (const el of [$('viewer'), $('viewer2')]) {
  el.addEventListener('mousedown', e => {
    // (3Dmol.js keeps the browser from doing this: the keys of the view and Esc then work after a click; the ring that shows
    // the focus is for the keyboard)
    el.classList.add('by-mouse'); el.focus({ preventScroll: true });
    leftDown = e.button === 0; dragAt = leftDown && !modified(e) ? { x: e.clientX, y: e.clientY } : null;
  }, true);
  el.addEventListener('mousemove', e => {
    if (!leftDown) return;
    if (!(e.buttons & 1) || !viewOf(el)) { leftDown = false; dragAt = null; return; }
    if (modified(e)) {
      // Shift or Ctrl pressed during a turn: 3Dmol.js takes over (zoom or move), starting from here and from the present view
      if (dragAt) { dragAt = null; e.target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: 0, buttons: 1, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey })); }
      return;
    }
    if (!dragAt) dragAt = { x: e.clientX, y: e.clientY }; // the key released: turning again from here
    e.stopPropagation(); e.preventDefault(); turnTo(el, e.clientX, e.clientY);
  }, true);
  el.addEventListener('touchstart', e => { dragAt = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { capture: true, passive: true });
  el.addEventListener('touchmove', e => {
    if (!dragAt) return;
    if (e.touches.length !== 1 || !viewOf(el)) { dragAt = null; return; }
    e.stopPropagation(); e.preventDefault(); turnTo(el, e.touches[0].clientX, e.touches[0].clientY);
  }, { capture: true, passive: false });
  el.addEventListener('blur', () => el.classList.remove('by-mouse'));
  el.addEventListener('keydown', e => {
    el.classList.remove('by-mouse');
    const v = viewOf(el); if (!v || !structure()) return;
    const k = e.key;
    // Shift + left or right: the previous or next structure (the arrow keys alone turn the view)
    if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); step(k === 'ArrowLeft' ? -1 : 1); return; }
    if (k === 'ArrowLeft') v.rotate(-15, 'y'); else if (k === 'ArrowRight') v.rotate(15, 'y');
    else if (k === 'ArrowUp') v.rotate(-15, 'x'); else if (k === 'ArrowDown') v.rotate(15, 'x');
    else if (k === '+' || k === '=' || k === ';') v.zoom(1.2); else if (k === '-') v.zoom(1 / 1.2);
    else if (k === '0') fitView(); else return;
    e.preventDefault(); v.render(); if (k === '0') { viewer.render(); matchSecond(); }
  });
}
// Full screen: the button in the corner of the view (shown on hover or focus) toggles it.
// The view box fills the screen (Fullscreen API); where the browser has none (iPhone Safari), it fills the window.
const box = () => $('viewer').parentElement;
const isFull = () => document.fullscreenElement === box() || box().classList.contains('full');
function showFull() {
  const on = isFull(); $('fullScreen').textContent = on ? t.exitFullScreen : t.fullScreen; $('fullScreen').setAttribute('aria-pressed', String(on));
  document.documentElement.classList.toggle('view-full', box().classList.contains('full'));
  // leaving full screen (button, Esc): the focus goes back to the button unless it is already elsewhere on the page
  if (!on && (document.activeElement === document.body || box().contains(document.activeElement))) $('fullScreen').focus();
  for (const v of [viewer, viewer2]) if (v) { v.resize(); v.render(); }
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
  if (!fresh()) return;
  const s = structure(); if (!s) return;
  edited = true;
  const m = { ...mirrorImage(s), made: true, pageName: t.mirrorName(label(current)), fileLabel: `${fileLabel(current)} (mirror image)` }, i = result.structures.length;
  result.structures.push(m); analyses.push(analyze(m)); names.push(m.pageName); charges.push(charges[current]); mults.push(mults[current]);
  renderStructures(); select(i); status(t.mirrorDone);
};
// the second view takes the view of the first (after a reset, or when the views are linked again)
function matchSecond() { if (sideShown()) { viewer2.setView(viewer.getView()); viewer2.render(); } }
$('resetView').onclick = () => { if (viewer && structure()) { fitView(); viewer.render(); matchSecond(); } };

// ---- files ----
const status = (text, error = false) => { const el = $('saveStatus'); el.textContent = text; el.classList.toggle('error', error); };
function download(name, data, type, el = 'saveStatus') {
  const url = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 2000);
  if (el === 'saveStatus') status(t.savedFmt(name)); else $(el).textContent = t.savedFmt(name);
}
// two structures side by side: one image of both views, placed as on the screen (side by side, or one above the other)
const sideShown = () => !!viewer2 && !$('viewer2').hidden;
async function joinPng(uris) {
  const images = await Promise.all(uris.map(uri => { const bin = atob(uri.split(',')[1]); return createImageBitmap(new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: 'image/png' })); }));
  const below = $('viewer2').offsetTop > 0, canvas = document.createElement('canvas'), [a, b] = images;
  canvas.width = below ? Math.max(a.width, b.width) : a.width + b.width; canvas.height = below ? a.height + b.height : Math.max(a.height, b.height);
  const g = canvas.getContext('2d'); g.drawImage(a, 0, 0); g.drawImage(b, below ? 0 : a.width, below ? a.height : 0);
  return canvas.toDataURL('image/png');
}
const pngName = () => fileName(fileLabel(current), defaultName(current)) + (sideShown() ? `_${fileName(fileLabel(compareWith), defaultName(compareWith))}` : '') + '.png';
$('savePng').onclick = async () => {
  if (!fresh()) return;
  if (!viewer || !structure()) return;
  viewer.render(); const name = pngName();
  if (!sideShown()) { download(name, viewer.pngURI()); return; }
  viewer2.render(); download(name, await joinPng([viewer.pngURI(), viewer2.pngURI()]));
};
// The same 3D view drawn larger: 3Dmol.js sizes its canvas by window.devicePixelRatio, which is raised for one frame
// so that the longer side has LARGE_PNG pixels (or the largest size WebGL allows). Saved at 300 dpi.
const LARGE_PNG = 3000;
function largePng(v = viewer, el = $('viewer')) {
  const w = el.clientWidth, h = el.clientHeight, canvas = v.getCanvas();
  if (!w || !h) return v.pngURI();
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const limit = gl ? Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) : LARGE_PNG;
  const k = Math.min(LARGE_PNG, limit) / Math.max(w, h), own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  let uri = null;
  try {
    Object.defineProperty(window, 'devicePixelRatio', { value: k, configurable: true });
    v.resize(); v.render();
    // a drawing buffer smaller than asked (memory) would stretch the image: the normal size is saved then
    if (!gl || (gl.drawingBufferWidth === canvas.width && gl.drawingBufferHeight === canvas.height)) uri = v.pngURI();
  } finally {
    if (own) Object.defineProperty(window, 'devicePixelRatio', own); else delete window.devicePixelRatio;
    v.resize(); v.render();
  }
  return uri || v.pngURI();
}
$('savePngLarge').onclick = async () => {
  if (!fresh()) return;
  if (!viewer || !structure()) return;
  const name = pngName(), uri = sideShown() ? await joinPng([largePng(), largePng(viewer2, $('viewer2'))]) : largePng();
  const bin = atob(uri.split(',')[1]), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  download(name, setPngDpi(bytes, 300), 'image/png');
};
const EXT = { xyz: 'xyz', gjf: 'gjf', orca: 'inp', csv: 'csv', pdb: 'pdb', mol: 'mol', sdf: 'sdf', mol2: 'mol2' };
const WITH_ORDERS = ['mol', 'sdf', 'mol2'];
// { text } or { error } for the selected structure and format
function output() {
  const s = structure(); if (!s) return { error: '' };
  // the unit of the coordinates is not clear (nm, pm, or two units given): nothing is written
  if (s.unitProblem) return { error: t.unitProblemSave };
  // (MOL, SDF, MOL2, PDB and XYZ are in angstrom: a unit in the name that is not angstrom is left out of the title)
  const f = settings.format, name = fileLabel(current), title = plainTitle(name, 'angstrom'), bonds = analyses[current].bonds;
  const opt = { charge: charges[current], mult: mults[current], route: settings.route, keywords: settings.keywords };
  if ((f === 'gjf' || f === 'orca') && !(Number.isInteger(opt.charge) && Number.isInteger(opt.mult) && opt.mult >= 1)) return { error: t.spinInput };
  if (WITH_ORDERS.includes(f)) {
    const bo = perceived(current);
    if (!bo.ok) return { error: bo.conflict ? t.boConflict(bo.conflict, s.atoms) : t.boFailed(bo.reason, bo.sym) };
    const text = f === 'mol2' ? toMol2(s, title, bonds, bo) : f === 'sdf' ? toSdf([{ structure: s, name: title, bonds, perceived: bo }]) : toMol(s, title, bonds, bo);
    return text == null ? { error: t.molRange } : { text };
  }
  if (f === 'pdb') { const text = toPdb(s, title, bonds); return text == null ? { error: t.pdbRange } : { text }; }
  // a unit in the name that is not the unit written ("H2 (Bohr)" over coordinates in angstrom) is left out of the title,
  // so that the file is not read in that unit again
  if (f === 'orca') { const text = toOrca(s, plainTitle(name, orcaUnits(opt.keywords)), opt); return text == null ? { error: t.orcaUnits } : { text }; }
  if (f === 'gjf') { const text = toGjf(s, plainTitle(name, gaussianUnits(gjfRoute(opt.route)?.route || '') || 'angstrom'), opt); return text == null ? { error: t.gjfRoute } : { text }; }
  return { text: f === 'csv' ? toCsv([s], [name]) : toXyz(s, title) };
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
  $('spinWarn').hidden = !bad; if (bad) $('spinWarn').textContent = t.spinWarn(Number.isFinite(q) ? q : '?', Number.isFinite(m) ? m : '?', Number.isInteger(q) ? analyses[current].electrons - q : null);
  // where the charge and multiplicity come from: the pasted input, or the defaults 0 and 1 (nothing stated)
  // (one of them stated: the other is the default)
  const fromInput = s.charge != null && s.mult != null && q === s.charge && m === s.mult, assumed = s.charge == null && s.mult == null && q === 0 && m === 1;
  const partly = !fromInput && !assumed && (s.charge != null ? q === s.charge && s.mult == null && m === 1 : s.mult != null && m === s.mult && q === 0);
  $('chargeNote').hidden = !((needSpin || WITH_ORDERS.includes(f)) && (fromInput || assumed || partly));
  $('chargeNote').textContent = assumed ? t.chargeAssumed : partly ? (s.charge != null ? t.multAssumed : t.chargeOnlyAssumed) : t.chargeFromInput;
  const all = $('saveAll'); all.hidden = !(n > 1 && (f === 'xyz' || f === 'csv' || f === 'sdf')); if (!all.hidden) all.textContent = f === 'xyz' ? t.saveAllXyz(n) : f === 'sdf' ? t.saveAllSdf(n) : t.saveAllCsv(n);
  // SDF of all structures: the ones that cannot be written are named before saving
  const note = $('saveAllNote'); note.hidden = true; all.disabled = false;
  const unclear = result.structures.map((x, i) => x.unitProblem ? i : -1).filter(i => i >= 0);
  if (!all.hidden && f !== 'sdf' && unclear.length) {
    all.disabled = true; note.hidden = false; note.textContent = t.unitLeftOut(unclear.map(i => label(i)).join(lang === 'ja' ? '、' : ', '));
  } else if (!all.hidden && f === 'sdf') {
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
  return result.structures.map((s, i) => { const x = { structure: s, name: plainTitle(fileLabel(i), 'angstrom'), bonds: analyses[i].bonds, perceived: perceived(i), index: i }; x.ok = !s.unitProblem && x.perceived.ok && toSdf([x]) != null; return x; });
}
$('saveFile').onclick = () => { if (!fresh()) return; const out = output(); if (structure() && out.text != null) download(`${fileName(fileLabel(current), defaultName(current))}.${EXT[settings.format]}`, out.text, settings.format === 'csv' ? 'text/csv' : 'text/plain'); };
$('saveAll').onclick = () => {
  if (!fresh() || !result.structures.length) return;
  const all = result.structures.map((s, i) => fileLabel(i));
  if (result.structures.some(s => s.unitProblem) && settings.format !== 'sdf') return;
  if (settings.format === 'csv') { download('structures.csv', toCsv(result.structures, all), 'text/csv'); return; }
  if (settings.format !== 'sdf') { download('structures.xyz', toXyzAll(result.structures, all.map(x => plainTitle(x, 'angstrom'))), 'text/plain'); return; }
  // SDF: the structures whose bond orders were found and that fit V2000
  const items = sdfItems().filter(x => x.ok);
  if (!items.length) { status(t.sdfNone, true); return; }
  download('structures.sdf', toSdf(items), 'text/plain');
  if (items.length < all.length) status(t.sdfSome(items.length, all.length), true);
};
$('copyText').onclick = async () => {
  if (!fresh()) return;
  const text = output().text; if (text == null || !structure()) return;
  try { await navigator.clipboard.writeText(text); status(t.copied); }
  catch (e) {
    // without the Clipboard API: copy from a temporary text box (the file contents may be folded away and not selectable)
    const box = document.createElement('textarea'); box.value = text; box.setAttribute('readonly', ''); box.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.append(box); box.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } box.remove(); $('copyText').focus();
    status(ok ? t.copied : t.copyFailed, !ok);
  }
};
$('name').oninput = () => { if (pending) { const v = $('name').value; read(); $('name').value = v; } if (!structure()) return; edited = true; names[current] = $('name').value; renderReport(); if (compared()) showCompare(comparedAtoms(), sideShown()); const b = $('structureTable').tBodies[0].rows[current]; if (b) { const x = b.querySelector('.select'); x.textContent = label(current); x.setAttribute('aria-label', t.selectStructure(label(current))); } const o = $('structureSelect').options[current]; if (o) o.textContent = label(current); renderHead(); status(''); renderSave(); };
$('format').onchange = () => { settings.format = $('format').value; saveSettings(); status(''); renderSave(); };
$('charge').oninput = () => { if (pending) { const v = $('charge').value; read(); $('charge').value = v; } if (!structure()) return; edited = true; charges[current] = $('charge').value.trim() === '' ? NaN : Number($('charge').value); renderSave(); draw(false); };
$('mult').oninput = () => { if (pending) { const v = $('mult').value; read(); $('mult').value = v; } if (!structure()) return; edited = true; mults[current] = $('mult').value.trim() === '' ? NaN : Number($('mult').value); renderSave(); draw(false); };
$('route').oninput = () => { settings.route = $('route').value; saveSettings(); renderSave(); };
$('keywords').oninput = () => { settings.keywords = $('keywords').value; saveSettings(); renderSave(); };

// ---- tables and report ----
const formulaHtml = comp => comp.map(([s, n]) => s + (n > 1 ? `<sub>${n}</sub>` : '')).join('');
const some = (list, limit = 8) => list.slice(0, limit).join(lang === 'ja' ? '、' : ', ') + (list.length > limit ? ' …' : '');
function unitText(s) {
  if ($('unit').value !== 'auto' && !s.unitFixed) return t.unitForced(s.unit === 'bohr' ? 'Bohr' : 'Å');
  return s.unitProblem ? t.unitUnclear : s.unit === 'bohr' ? t.unitStatedBohr : s.unit === 'nm' || s.unit === 'pm' ? t.unitStatedNm(s.unit) : s.unitStated ? t.unitStatedA : t.unitAssumed;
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
    row.innerHTML = `<td><button type="button" class="select" aria-label="${esc(t.selectStructure(label(i)))}">${labelHtml(i)}</button></td><td class="num">${s.atoms.length}</td><td>${formulaHtml(a.composition)}</td><td class="num">${a.weight ?? '—'}</td><td>${esc(unitText(s))}</td><td class="notes">${notes.length ? `<span class="flag">${notes.map(esc).join('<br>')}</span>` : ''}</td>`;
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
  sum.innerHTML = `<span class="read-head">${esc(t.readResult)}</span>` + [t.readStructures(result.structures.length), t.readAtoms(s.atoms.length)].map(esc).concat(formulaHtml(a.composition), a.weight != null ? esc(t.viewWeight(a.weight)) : null, esc(s.unitProblem && $('unit').value === 'auto' ? t.readUnitUnclear : t.readUnit(s.unit))).filter(Boolean).map(x => `<span>${x}</span>`).join('');
  const link = $('warnLink');
  link.hidden = !reportNotes; link.textContent = t.reportLink(reportNotes); link.classList.toggle('flag', reportStrong);
}
function renderReport() {
  // (the structures read from the text: mirror images made in the page are not counted)
  const read = result.structures.filter(x => !x.made), n = read.length, atoms = read.reduce((s, x) => s + x.atoms.length, 0);
  $('summary').textContent = n ? t.summaryFmt(n, atoms) : t.nothingFound;
  const strong = [], plain = [];
  result.structures.forEach((s, i) => {
    const a = analyses[i], name = label(i);
    if (a.countMismatch) strong.push(t.warnCount(name, s.declared, s.atoms.length));
    if (a.close.length) strong.push(t.warnClose(name, some(a.close.map(([p, q, d]) => `${atomTag(s, p)}–${atomTag(s, q)} ${d.toFixed(2)} Å`))));
    if (a.signsLost) strong.push(t.warnSignsLost(name));
    if (a.isolated.length) strong.push(t.warnIsolated(name, some(a.isolated.map(k => atomTag(s, k)))));
    if (a.looksBohr) strong.push(t.warnLooksBohr(name));
  });
  for (const x of result.notices) {
    if (x.kind === 'column') strong.push(t.warnColumn(x.from, x.to, x.atoms));
    else if (x.kind === 'sideBySide') strong.push((x.chosen ? t.warnSideBySideSplit(x.from, x.to, x.cols) : x.separate ? t.warnSideBySideSeparate(x.from, x.to, x.cols) : t.warnSideBySide(x.from, x.to, x.cols, x.atoms)) + t.columnsHint);
    else if (x.kind === 'columnSuspect') strong.push(t.warnColumnSuspect(x.from, x.to));
    else if (x.kind === 'columnTail') strong.push(t.warnColumnTail(x.from, x.to));
    else if (x.kind === 'columnRest') strong.push(t.warnColumnRest(x.from, x.to, x.first, x.last));
    else if (x.kind === 'inTurns') strong.push(t.warnInTurns(x.line));
    else if (x.kind === 'zInteger') strong.push(t.warnZInteger(x.from, x.to, x.count));
    else if (x.kind === 'readError') strong.push(t.readError);
    else if (x.kind === 'pdbName') strong.push(t.warnPdbName(label(x.structure), x.names.join(', ')));
    else if (x.kind === 'labelOne') strong.push(t.warnLabelOne(label(x.structure), x.names.join(', ')));
    else if (x.kind === 'ciName') strong.push(t.warnCiName(label(x.structure)));
    else if (x.kind === 'missingCenters') strong.push(t.warnMissingCenters(x.line, x.text));
    else if (x.kind === 'minusLost') strong.push(t.warnMinusLost(x.line, x.count));
    else if (x.kind === 'orderUnsure') strong.push(t.warnOrderUnsure(x.count, x.line));
    else if (x.kind === 'symbolsMissing') strong.push(t.warnSymbolsMissing(x.count, x.line));
    else if (x.kind === 'tablePartial') strong.push(t.warnTablePartial(x.line));
    else if (x.kind === 'pageSymbol') strong.push(t.warnPageSymbol(x.line, x.text, x.symbol));
    else if (x.kind === 'valueOrder') strong.push(t.warnValueOrder(x.line, x.atoms, x.by));
    else if (x.kind === 'unitNotBohr') strong.push(t.warnUnitNotBohr(x.count, x.line, x.text));
    else if (x.kind === 'unitChosen') strong.push(t.warnUnitChosen(x.line, x.text, x.unit === 'bohr' ? 'Bohr' : 'Å', x.stated === 'bohr' ? 'Bohr' : x.stated === 'angstrom' ? 'Å' : x.stated));
    else if (x.kind === 'noUnit') strong.push(t.warnNoUnit(label(x.structure), x.unit === 'bohr' ? 'Bohr' : 'Å'));
    else if (x.kind === 'unitProblem') strong.push(t.warnUnitProblem(label(x.structure), x.unit, x.line, x.text));
    else if (x.kind === 'doubleSpaced') plain.push(t.warnDoubleSpaced);
    else if (x.kind === 'flat') strong.push(t.warnFlat(label(x.structure)));
    else if (x.kind === 'cifAsym' && !plain.includes(t.warnCifAsym)) plain.push(t.warnCifAsym);
    else if (x.kind === 'cifPart') strong.push(t.warnCifPart(label(x.structure), x.got, x.want));
    else if (x.kind === 'radicals') strong.push(t.warnRadicals(label(x.structure), x.centres));
    else if (x.kind === 'cifNoCell' && !strong.includes(t.warnCifNoCell)) strong.push(t.warnCifNoCell);
  }
  const formats = [...new Set(result.notices.filter(x => x.kind === 'format').map(x => x.format))];
  if (formats.length) plain.unshift(t.warnFormat(formats.join(lang === 'ja' ? '、' : ', ')));
  if ($('unit').value === 'auto') {
    if (result.structures.some(s => s.unit === 'bohr')) plain.push(t.warnBohr);
    if (result.structures.some(s => s.unit === 'nm' || s.unit === 'pm')) plain.push(t.warnNm);
    if (result.structures.some(s => !s.unitStated && !s.unitProblem)) plain.push(t.warnUnitAssumed);
  } else if (result.structures.some(s => s.unit === 'bohr')) plain.push(t.warnBohr);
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
  if (i === compareWith) compareWith = current; // the structure compared becomes the one shown: the two change places
  current = i; picked = []; $('picked').textContent = t.pickHint; status('');
  [...$('structureTable').tBodies[0].rows].forEach((row, k) => row.setAttribute('aria-current', String(k === i)));
  const s = structure();
  $('name').value = names[i]; $('charge').value = Number.isFinite(charges[i]) ? charges[i] : ''; $('mult').value = Number.isFinite(mults[i]) ? mults[i] : '';
  $('structureSelect').value = String(i);
  renderAtoms(); renderSave(); renderHead(); draw(true); markScrollable();
  return s;
}

// ---- reading ----
// The structure shown, and the one compared with it, stay selected when the input is read again: the one with the same name and
// elements, or the one at the same place with the same elements. Returns false when a structure other than the first was shown and is not
// found again (the first is then shown).
const elementsOf = s => s.atoms.map(a => a.sym).join(' ');
const placeOf = (s, at) => {
  if (!s) return -1;
  const same = result.structures.map((x, k) => k).filter(k => result.structures[k].name === s.name && elementsOf(result.structures[k]) === elementsOf(s));
  return same.length === 1 ? same[0] : result.structures[at] && elementsOf(result.structures[at]) === elementsOf(s) ? at : -1;
};
function read() {
  clearTimeout(timer); pending = false;
  const text = $('paste').value, lost = edited; edited = false;
  const before = result.structures[current], was = current, other = result.structures[compareWith];
  // the note on a structure of a paper applies only while its text is in the box
  if (text !== sharedText) $('sharedNote').hidden = true;
  // an error in reading leaves no structure (not the structures read before, which could then be saved as this input's)
  try { result = parseCoordinates(text, { unit: $('unit').value, columns: $('columns').value }); }
  catch (e) { result = { structures: [], fixes: [], unread: [], ignored: [], notices: [{ kind: 'readError' }], lines: text.split('\n').length }; }
  // the choice for side-by-side tables is shown while such a table is read or a choice is set
  $('columnsField').hidden = !result.notices.some(x => x.kind === 'sideBySide') && $('columns').value === 'auto';
  analyses = result.structures.map(analyze); perceptions = [];
  names = result.structures.map((s, i) => s.name || t.unnamed(i + 1));
  charges = result.structures.map(s => s.charge ?? 0); mults = result.structures.map(s => s.mult ?? 1);
  const keep = Math.max(0, placeOf(before, was));
  // (one asked for before the first structures were read, by a link with "compare=2", stays)
  if (other || before || !result.structures[compareWith]) compareWith = placeOf(other, compareWith);
  if (compareWith === keep) compareWith = -1;
  current = keep; picked = [];
  const any = result.structures.length > 0, typed = text.trim() !== '';
  $('results').hidden = !typed;
  for (const id of ['structures', 'save', 'quickSave']) $(id).hidden = !any;
  if (!any) $('saveError').hidden = $('spinWarn').hidden = true;
  $('mirror').disabled = !any; enableView();
  if (!any && isFull()) toggleFull(false);
  renderStructures(); renderReport(); markScrollable();
  if (any) select(keep); else { $('picked').textContent = t.pickHint; renderHead(); draw(false); }
  enableView();
  if (lost && any) status(t.editsLost, true);
  return was === 0 || keep !== 0;
}
// the buttons of the 3D view need a structure and a view (WebGL)
function enableView() { for (const id of ['savePng', 'savePngLarge', 'resetView', 'fullScreen']) $(id).disabled = !result.structures.length || viewerFailed; }
$('structureSelect').onchange = () => select(Number($('structureSelect').value));
$('compareWith').onchange = () => { compareWith = Number($('compareWith').value); showPicked(); draw(true); };
$('compareMode').onchange = () => { compareMode = $('compareMode').value; draw(true); };
$('linkViews').onchange = () => { if ($('linkViews').checked) matchSecond(); };
let timer = 0, pending = false;
// a save or copy right after the input was changed reads it first, so that what is saved is what was typed
// While a file is being read, nothing is saved or copied (it would be the structure shown before the file): false.
function fresh() {
  if (fileBusy && fileBusy === loading) { status(t.fileReading, true); return false; }
  // (when the structure shown is not found again, nothing is saved or copied: the first structure would be)
  if (pending && !read()) { status(t.reselect, true); return false; }
  return true;
}
let fileBusy = 0;
// files are read asynchronously: typing, clearing, an example or another file makes a pending read stale
let loading = 0;
$('paste').addEventListener('input', () => { loading++; pending = true; $('fileStatus').textContent = ''; clearTimeout(timer); timer = setTimeout(read, 200); });
$('paste').addEventListener('paste', () => { pending = true; clearTimeout(timer); timer = setTimeout(read, 0); });
$('unit').onchange = read;
$('columns').onchange = read;
// (a unit or a way of reading columns chosen for one input is not used for the next one)
const resetChoices = () => { $('unit').value = $('columns').value = 'auto'; };
$('clear').onclick = () => { loading++; $('paste').value = ''; resetChoices(); $('fileStatus').textContent = ''; beforeExample = null; $('exampleUndo').hidden = true; read(); $('paste').focus(); };

// Files are read in the browser and put into the paste box, so the report shows their line numbers.
// A CIF may be larger (up to MAX_CIF_BYTES each): its reflection data and embedded files are left out before it is
// put into the box (trimCif), and what is left counts toward MAX_BYTES.
const MAX_BYTES = 10 * 1024 * 1024, MAX_CIF_BYTES = 50 * 1024 * 1024;
const isCif = f => /\.(?:mm)?cif$/i.test(f.name);
async function openFiles(files, append = false) {
  const list = [...files]; if (!list.length) return;
  const me = ++loading; fileBusy = me;
  try { await readFiles(list, append, me); } finally { if (fileBusy === me) fileBusy = 0; }
}
async function readFiles(list, append, me) {
  const out = append && $('addDialog').open ? $('addStatus') : $('fileStatus'); out.classList.remove('error'); out.textContent = '';
  // a failed read leaves the input as it was; a stale one (something newer was chosen) is ignored
  const fail = text => { if (me !== loading) return; out.textContent = text; out.classList.add('error'); };
  // a PDF is refused by its name or its first bytes: not every PDF has a null character near its start
  for (const f of list) {
    let pdf = /\.pdf$/i.test(f.name);
    try { pdf = pdf || /^\s*%PDF-/.test(await f.slice(0, 1024).text()); } catch (e) { return fail(t.fileNotText(f.name)); }
    if (me !== loading) return;
    if (pdf) return fail(t.fileIsPdf(f.name));
  }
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
  const notes = trimmed.map(([name, n]) => t.cifTrimmed(name, n));
  if (append) {
    if (!appendInput(parts.join('\n'))) return fail(t.addNone);
    $('fileStatus').classList.remove('error'); $('fileStatus').textContent = [t.filesAdded(list.length), ...notes].join(' ');
    if ($('addDialog').open) $('addDialog').close();
    return;
  }
  // the file replaces the input: an example's restore point no longer applies
  beforeExample = null; $('exampleUndo').hidden = true;
  if ($('paste').value.trim()) resetChoices(); // (a unit chosen while the box is empty is meant for the file)
  $('paste').value = parts.join('\n'); read(); out.textContent = [t.filesLoaded(list.length), ...notes].join(' ');
}
// Adding structures: the text goes at the end of the input (after a line that starts a new part, as for files), and
// the first structure added is shown beside the one shown before. Nothing is added when no structure is read from it.
function appendInput(block) {
  // counted from the block itself: structures made in the page (mirror images) are not in the text, and reading it
  // again drops them, so the count before and after cannot be compared
  let added = 0;
  try { added = parseCoordinates(block, { unit: $('unit').value, columns: $('columns').value }).structures.length; } catch (e) { added = 0; }
  if (!added) return 0;
  if (pending) read();
  const cur = current, lost = edited, old = $('paste').value.replace(/\s+$/, '');
  // the structures read from the text keep their names, charges and multiplicities, and the structures made in the page
  // (mirror images) are put back after the ones added
  const before = result ? result.structures.map((s, i) => ({ s, an: analyses[i], name: names[i], q: charges[i], m: mults[i] })) : [];
  const fromText = before.filter(x => !x.s.made), made = before.filter(x => x.s.made);
  beforeExample = null; $('exampleUndo').hidden = true;
  edited = false;
  $('paste').value = old ? `${old}\n\n${block}` : block; read();
  const n0 = result.structures.length - added, kept = n0 === fromText.length;
  if (kept) {
    fromText.forEach((x, i) => { names[i] = x.name; charges[i] = x.q; mults[i] = x.m; });
    for (const x of made) { result.structures.push(x.s); analyses.push(x.an); names.push(x.name); charges.push(x.q); mults.push(x.m); }
    renderStructures(); renderReport();
  }
  edited = lost && kept;
  if (n0 > 0) {
    compareWith = n0; compareMode = 'side'; $('compareMode').value = 'side';
    const at = !kept ? (cur < n0 ? cur : 0) : before[cur]?.s.made ? n0 + added + made.indexOf(before[cur]) : cur;
    select(at >= 0 && at < result.structures.length ? at : 0);
  }
  // selecting clears the status line: the note that the edits were undone by reading the text again is shown again
  if (lost && !kept) status(t.editsLost, true);
  return added;
}
$('addStructure').onclick = () => { $('addPaste').value = ''; $('addStatus').textContent = ''; $('addStatus').classList.remove('error'); $('addDialog').showModal(); $('addPaste').focus(); };
$('addClose').onclick = () => $('addDialog').close();
$('addDialog').addEventListener('close', () => $('addStructure').focus({ preventScroll: true }));
$('addDo').onclick = () => {
  const text = $('addPaste').value, out = $('addStatus');
  out.classList.add('error');
  if (!text.trim()) { out.textContent = t.addEmpty; return; }
  loading++; $('fileStatus').textContent = '';
  const n = appendInput(`=== ${t.addedName} ===\n${text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')}\n`);
  if (!n) { out.textContent = t.addNone; return; }
  $('fileStatus').classList.remove('error'); $('fileStatus').textContent = t.structuresAdded(n); $('addDialog').close();
};
$('addOpenFile').onclick = () => $('addFile').click();
$('addFile').onchange = () => { openFiles($('addFile').files, true); $('addFile').value = ''; };
$('openFile').onclick = () => $('file').click();
$('file').onchange = () => { openFiles($('file').files); $('file').value = ''; };
{
  const pane = $('inputPane'), hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  pane.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); pane.classList.add('drop'); } });
  pane.addEventListener('dragleave', () => pane.classList.remove('drop'));
  // with the Shift key held, the files are added to the input instead of replacing it
  pane.addEventListener('drop', e => { if (hasFiles(e)) { e.preventDefault(); pane.classList.remove('drop'); openFiles(e.dataTransfer.files, e.shiftKey); } });
  const dlg = $('addDialog');
  dlg.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); dlg.classList.add('drop'); } });
  dlg.addEventListener('dragleave', () => dlg.classList.remove('drop'));
  dlg.addEventListener('drop', e => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); dlg.classList.remove('drop'); openFiles(e.dataTransfer.files, true); } });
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
// text whose line breaks are lost, as some copies of a PDF in a browser give it
const ONE_LINE_EXAMPLE = `Cartesian coordinates (Å) Methanol atom x y z C −0.3711 −0.0022 0.0094 O 0.9129 −0.4394 −0.3964 H −0.4676 −0.1082 1.0927 H −1.1280 −0.6170 −0.4834 H −0.5092 1.0427 −0.2790 H 1.5630 0.1242 0.0567 Dimethyl ether atom x y z C 1.1718 0.0547 −0.0793 O −0.0364 0.2597 −0.7990 C −1.1754 −0.0290 0.0003 H 1.2577 −0.9899 0.2355 S15 H 1.2157 0.7157 0.7917 H 2.0107 0.2906 −0.7396 H −1.1653 −1.0763 0.3177 H −2.0717 0.1451 −0.6011 H −1.2072 0.6293 0.8739
`;
// a table copied column by column: the symbols, then all x, all y and all z
const COLUMNS_EXAMPLE = `Cartesian coordinates (Å)
Acetic acid
C
C
O
O
H
H
H
H
−0.9539
0.4857
0.9577
1.2706
−1.3075
−1.5431
−1.0821
2.1725
−0.0742
0.2949
1.4164
−0.7753
−0.5447
0.8297
−0.7484
−0.3983
−0.1129
0.0279
−0.0410
0.2509
0.8079
−0.2918
−0.9632
0.3223
`;
// a table with each cell on a line of its own
const CELLS_EXAMPLE = `Cartesian coordinates (Å)
Acetonitrile
Atom
X
Y
Z
C
−0.4862
0.0037
−0.0080
C
0.9754
−0.0075
0.0161
N
2.1355
−0.0164
0.0353
H
−0.8696
−0.7591
−0.6922
H
−0.8930
−0.1973
0.9875
H
−0.8621
0.9765
−0.3387
S21
Methylamine
Atom
X
Y
Z
C
−0.5645
0.0999
−0.0386
N
0.8503
−0.0908
−0.3034
H
−1.1564
−0.6180
−0.6132
H
−0.8704
1.1088
−0.3287
H
−0.7793
−0.0398
1.0247
H
1.1288
−1.0234
−0.0010
H
1.3916
0.5633
0.2604
`;
const EXAMPLES = { catechin: CATECHIN, ethanol: EXAMPLE, sideBySide: SIDE_EXAMPLE, oneLine: ONE_LINE_EXAMPLE, columns: COLUMNS_EXAMPLE, cells: CELLS_EXAMPLE };
let beforeExample = null;
function loadExample(key) {
  const prev = $('paste').value, prevUnit = $('unit').value, prevColumns = $('columns').value;
  // a pending read of typed text or a file would overwrite the example: cancel it
  loading++; clearTimeout(timer); $('fileStatus').textContent = ''; $('fileStatus').classList.remove('error'); status('');
  // the example coordinates are in Å; a unit chosen earlier (e.g. Bohr) would change the distances
  resetChoices();
  $('paste').value = EXAMPLES[key]; read();
  // the user's own input is kept while one example follows another; an empty input has nothing to restore
  const example = Object.values(EXAMPLES).includes(prev);
  if (!example) beforeExample = prev.trim() !== '' ? { text: prev, unit: prevUnit, columns: prevColumns } : null;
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
// (a file still being read is not put into the box afterwards)
$('undoExample').onclick = () => { if (beforeExample == null) return; loading++; $('fileStatus').textContent = ''; $('paste').value = beforeExample.text; $('unit').value = beforeExample.unit; $('columns').value = beforeExample.columns; beforeExample = null; $('exampleUndo').hidden = true; read(); $('paste').focus(); };
$('paste').addEventListener('input', () => { beforeExample = null; $('exampleUndo').hidden = true; });

// Structures from the owner's published papers, opened by a link from the publications page (?s=name). Only the names
// listed here are loaded, from files of this site. &compare=2 (&layout=overlay) compares the first structure with another.
const SHARED = {
  'epicatechin-trimer': { doi: '10.1002/ejoc.202001579', source: 'Eur. J. Org. Chem. 2021, 777–781', load: () => import('./structures/epicatechin-trimer.js?v=20261230-4') },
  'vescalagin': { doi: '10.1021/ol503212v', source: 'Org. Lett. 2015, 17, 46–49', load: () => import('./structures/vescalagin.js?v=20261230-4') },
  'castalagin': { doi: '10.1021/ol503212v', source: 'Org. Lett. 2015, 17, 46–49', load: () => import('./structures/castalagin.js?v=20261230-4') },
  'theacitrins': { doi: '10.1021/acs.jnatprod.5b00832', source: 'J. Nat. Prod. 2016, 79, 189–195', load: () => import('./structures/theacitrins.js?v=20261230-4') },
  'goupiolone-b': { doi: '10.1002/anie.201706532', source: 'Angew. Chem. Int. Ed. 2017, 56, 11855–11859', load: () => import('./structures/goupiolone-b.js?v=20261230-4') },
  'davidiin': { doi: '10.1039/d5nj01278c', source: 'New J. Chem. 2025, 49, 11068–11079', load: () => import('./structures/davidiin.js?v=20261230-4') },
  'punicafolin': { doi: '10.1039/d5nj01278c', source: 'New J. Chem. 2025, 49, 11068–11079', load: () => import('./structures/punicafolin.js?v=20261230-4') },
  'mallotusinin': { doi: '10.1021/acs.jnatprod.5c01064', source: 'J. Nat. Prod. 2026, 89, 64–72', load: () => import('./structures/mallotusinin.js?v=20261230-4') },
};
async function openShared() {
  const q = new URLSearchParams(location.search), key = q.get('s');
  if (!key || !Object.hasOwn(SHARED, key) || $('paste').value.trim()) return;
  const me = ++loading;
  try {
    const { default: text } = await SHARED[key].load(); if (me !== loading) return;
    // the comparison is set before reading, so that the structures are drawn once (read() drops a number out of range)
    const c = Number(q.get('compare')) - 1;
    if (Number.isInteger(c) && c > 0) { compareWith = c; compareMode = q.get('layout') === 'overlay' ? 'overlay' : 'side'; $('compareMode').value = compareMode; }
    $('paste').value = sharedText = text; read(); const paper = `<a href="https://doi.org/${SHARED[key].doi}" target="_blank" rel="noopener noreferrer">${esc(SHARED[key].source)}</a>`;
    $('sharedNote').innerHTML = [t.sharedLoaded(paper), t.sharedNotes[key]].filter(Boolean).join(lang === 'en' ? ' ' : ''); $('sharedNote').hidden = false;
    // in the one-column layout (phones), the 3D view is below the pasted text: show the view, unless the page was already scrolled
    if (matchMedia('(max-width: 820px)').matches && window.scrollY < 40) $('viewer').closest('.viewer-box').scrollIntoView({ block: 'start' });
  } catch (e) { if (me === loading) $('fileStatus').textContent = t.sharedFailed; }
}

// ---- start ----
for (const [id, key] of [['style', 'style'], ['background', 'background'], ['format', 'format'], ['palette', 'palette'], ['shading', 'shading']]) { $(id).value = settings[key]; if ($(id).value !== settings[key]) { settings[key] = DEFAULTS[key]; $(id).value = settings[key]; } }
// a change of projection refits the view
for (const id of ['showH', 'showNumbers', 'showMeasure', 'outline', 'perspective', 'fog']) { $(id).checked = settings[id]; $(id).onchange = () => { settings[id] = $(id).checked; saveSettings(); draw(id === 'perspective'); }; }
for (const id of ['style', 'background', 'palette', 'shading']) $(id).onchange = () => { settings[id] = $(id).value; saveSettings(); draw(false); };
$('route').value = settings.route; $('keywords').value = settings.keywords;
applyBackground();
// the input handed over by the page in the other language (see setLanguage)
{
  let x = null;
  try { x = JSON.parse(sessionStorage.getItem(HANDOVER)); sessionStorage.removeItem(HANDOVER); } catch (e) { /* storage blocked */ }
  if (typeof x?.text === 'string' && !$('paste').value) { $('paste').value = x.text; for (const id of ['unit', 'columns']) { $(id).value = x[id]; if (!$(id).value) $(id).value = 'auto'; } edited = x.edited === true; }
}
read();
openShared();

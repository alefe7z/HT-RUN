{
const $ = id => document.getElementById(id);
const KEY = 'htrun.v1', RUNNING = 'htrun.running';
const hot = window.claude?.hot;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
const uid = () => Math.random().toString(36).slice(2, 10);
const DEVICES = [
  ['Livre', 0, 0], ['Celular pequeno', 360, 640], ['Celular', 390, 844], ['Celular deitado', 844, 390],
  ['Tablet', 768, 1024], ['Tablet deitado', 1024, 768], ['Notebook', 1366, 768], ['Desktop', 1920, 1080]
];

/* ---------- Estado ---------- */
const fresh = i => ({ id: uid(), name: TEMPLATES[i].name, code: TEMPLATES[i].html, images: [] });
let state = { docs: [fresh(1)], active: 0, view: 'split', split: 46, auto: true, w: 0, h: 0, console: false };
const extra = new Map(); // por arquivo: histórico do editor, rolagem do resultado, arquivo em disco
const meta = d => { if (!extra.has(d.id)) extra.set(d.id, {}); return extra.get(d.id); };
const doc = () => state.docs[state.active];
const usable = s => s && Array.isArray(s.docs) && s.docs.length && s.docs.every(d => typeof d.code === 'string');

let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  $('saved').textContent = store.set(KEY, state) ? 'Guardado neste navegador' : 'Sem espaço para guardar: salve o arquivo';
}
const later = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 250); };
addEventListener('pagehide', () => { persist(); store.del(RUNNING); });

/* ---------- Avisos ---------- */
let toastTimer;
function toast(text, label, action) {
  const [span, btn] = $('toast').children;
  span.textContent = text; btn.textContent = label || '';
  btn.onclick = () => { $('toast').hidden = true; action?.(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, label ? 8000 : Math.max(2600, text.length * 60));
}

/* ---------- Editor ---------- */
const cm = CodeMirror($('editor'), {
  mode: 'htmlmixed', lineNumbers: true, lineWrapping: true, tabSize: 2, indentUnit: 2,
  autoCloseBrackets: true, autoCloseTags: true, matchBrackets: true, matchTags: { bothTags: true },
  styleActiveLine: true, foldGutter: true, gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
  hintOptions: { completeSingle: false },
  phrases: {
    'Search:': 'Localizar:', '(Use /re/ syntax for regexp search)': '(use /expressão/ para regex)',
    'Replace?': 'Substituir?', 'Replace:': 'Substituir:', 'Replace all:': 'Substituir tudo:', 'With:': 'Por:',
    'Yes': 'Sim', 'No': 'Não', 'All': 'Todos', 'Stop': 'Parar', 'Jump to line:': 'Ir para a linha:',
    '(Use line:column or scroll% syntax)': '(linha ou linha:coluna)'
  },
  extraKeys: {
    Tab: c => c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('  ', 'end'),
    'Shift-Tab': c => c.indentSelection('subtract'),
    // Tab indenta; Esc devolve o Tab à navegação por teclado.
    Esc: c => { if (c.getOption('fullScreen')) return; c.getInputField().blur(); $('name').focus(); },
    'Ctrl-Space': 'autocomplete', 'Ctrl-/': 'toggleComment', 'Cmd-/': 'toggleComment',
    'Ctrl-F': 'findPersistent', 'Cmd-F': 'findPersistent', 'Ctrl-H': 'replace', 'Ctrl-G': 'jumpToLine'
  }
});
cm.on('inputRead', (c, ch) => { if (ch.origin === '+input' && /^[<]$/.test(ch.text[0]) && !c.state.completionActive) c.showHint(); });

const showPos = () => { const p = cm.getCursor(); $('pos').textContent = `Lin ${p.line + 1}, Col ${p.ch + 1}`; };
function openDoc(i) {
  state.active = i;
  const d = doc(), m = meta(d);
  m.cm ||= CodeMirror.Doc(d.code, 'htmlmixed');
  cm.swapDoc(m.cm);
  $('name').value = d.name;
  showPos(); drawImages(); drawTabs(); refresh(); later(); clearLog(); run();
}
function drawTabs() {
  $('tabs').replaceChildren(...state.docs.map((d, i) => {
    const el = document.createElement('div'), a = document.createElement('button'), x = document.createElement('button');
    el.className = i === state.active ? 'tab on' : 'tab';
    a.textContent = a.title = d.name; a.onclick = () => i !== state.active && openDoc(i);
    if (i === state.active) a.setAttribute('aria-current', 'true');
    x.textContent = '×'; x.setAttribute('aria-label', 'Fechar ' + d.name); x.onclick = () => closeDoc(i);
    el.append(a, x); return el;
  }));
  $('tabs').children[state.active].scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function addDoc(d) { state.docs.push(d); openDoc(state.docs.length - 1); }
function closeDoc(i) {
  const [d] = state.docs.splice(i, 1);
  const blank = !state.docs.length;
  if (blank) state.docs.push(fresh(0));
  openDoc(blank ? 0 : i < state.active || state.active >= state.docs.length ? Math.max(0, state.active - 1) : state.active);
  toast(`${d.name} foi fechado`, 'Desfazer', () => { state.docs.splice(i, 0, d); openDoc(i); });
}

const size = n => n < 1024 ? n + ' B' : n < 1e6 ? (n / 1024).toFixed(1).replace('.', ',') + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
let lintTimer;
function refresh() {
  const h = cm.historySize(), n = new Blob([doc().code]).size;
  $('undo').disabled = !h.undo; $('redo').disabled = !h.redo;
  $('bytes').textContent = size(n + doc().images.reduce((s, i) => s + i.size * 4 / 3, 0));
  if (!$('images').hidden) drawMissing();
  clearTimeout(lintTimer); lintTimer = setTimeout(lint, 500);
}
function lint() {
  const list = HTMLSource.problems(doc().code), b = $('problems');
  b.hidden = !list.length;
  if (!list.length) return;
  const at = cm.posFromIndex(list[0].at);
  b.textContent = `Linha ${at.line + 1}: ${list[0].text}` + (list.length > 1 ? ` (mais ${list.length - 1})` : '');
  b.onclick = () => goTo(at);
}
function goTo(from, to, focus = true) {
  if (state.view === 'preview') setView('split');
  cm.setSelection(from, to || from); cm.scrollIntoView(from, 120); if (focus) cm.focus();
  const line = cm.addLineClass(from.line, 'wrap', 'flash');
  setTimeout(() => cm.removeLineClass(line, 'wrap', 'flash'), 900);
}

let runTimer;
cm.on('changes', () => {
  doc().code = cm.getValue(); refresh(); later();
  if (fromPreview) return; // o resultado já mostra essa mudança
  clearTimeout(runTimer);
  if (state.auto) runTimer = setTimeout(run, 350);
});
cm.on('cursorActivity', () => {
  showPos(); drawTarget();
  if (inspecting) mark();
});

/* ---------- Resultado ---------- */
let live = null, next = null, inspecting = false, ranSource = '';
function run() {
  clearTimeout(runTimer);
  endText(); closeColor();
  next?.el.remove();
  const d = doc(), m = meta(d), el = document.createElement('iframe');
  const id = uid(), me = next = { el, id, doc: d, logs: [] };
  ranSource = d.code;
  // Sem allow-same-origin: o código editado não alcança este editor nem o que ele guarda.
  el.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-pointer-lock');
  el.allow = 'fullscreen';
  el.title = 'Resultado de ' + d.name; el.className = 'wait';
  el.srcdoc = Images.embed(d, HTMLSource.build(d.code, bridgeScript({ id, x: m.x || 0, y: m.y || 0, inspect: inspecting, move: moving })));
  // Se um laço infinito travar a aba, a próxima abertura começa pausada.
  store.set(RUNNING, 1);
  el.onload = () => show(me);
  me.timer = setTimeout(() => show(me), 1500);
  $('stage').append(el);
  layout();
}
function show(f) {
  clearTimeout(f.timer);
  if (f !== next) return;
  next = null;
  live?.el.remove(); live = f;
  f.el.className = '';
  clearLog(); f.logs.forEach(addLog); f.logs = null;
  store.del(RUNNING);
  if (inspecting) mark();
}
addEventListener('message', e => {
  const f = [live, next].find(f => f && e.source === f.el.contentWindow), d = e.data;
  if (!f || !d || d.htrun !== f.id) return;
  if (d.type === 'ready') show(f);
  else if (d.type === 'log') f.logs ? f.logs.length < 500 && f.logs.push(d) : addLog(d);
  else if (d.type === 'clear') f.logs ? f.logs = [] : clearLog();
  else if (d.type === 'scroll' && f === live) { Object.assign(meta(f.doc), { x: +d.x || 0, y: +d.y || 0 }); $('dot').hidden = true; }
  else if (f === live && d.type === 'color') openColor(d);
  else if (f === live && d.type === 'press') closeColor();
  else if (f === live && d.type === 'move-start') startMove(d);
  else if (f === live && d.type === 'move' && Array.isArray(d.styles)) for (const [name, value] of d.styles) tweak(+d.at, { mode: 'style', name: String(name) }, String(value), `*mover-${d.id}`);
  else if (f === live && d.type === 'reorder') reorder(d);
  else if (f === live && d.type === 'edit') startText(d);
  else if (f === live && d.type === 'edit-text') editText(String(d.text));
  else if (f === live && d.type === 'edit-end') endText();
  else if (f === live && d.type === 'no-edit') toast(d.svg ? 'Texto dentro de um desenho SVG: edite no código' : 'Este texto é criado pelo JavaScript: edite no código');
  else if (d.type === 'pick' && f === live) {
    if (d.soft && (state.view === 'preview' || ranSource !== doc().code)) return;
    if (ranSource !== doc().code) { run(); return toast('O código mudou: clique de novo no elemento'); }
    const t = HTMLSource.scan(ranSource).find(t => t.start === d.at);
    if (t) goTo(cm.posFromIndex(t.start), cm.posFromIndex(t.end), !d.soft);
    if (d.soft && t?.name !== 'img' && state.tip !== 2) { state.tip = 2; later(); toast('Dois cliques editam um texto. Botão direito muda a cor.'); }
    if (t?.name === 'img') toast('Imagem selecionada', 'Trocar', () => $('picfile').click());
  }
});
/* Texto editado no resultado: "typing" guarda o trecho do código que corresponde a ele. */
let typing = null, fromPreview = false;
const edges = /^[ \t\n\f\r]+|[ \t\n\f\r]+$/g;
function startText({ at, index, text, pre }) {
  endText(); closeColor();
  if (ranSource !== doc().code) { run(); return toast('O código mudou: dê dois cliques de novo'); }
  const want = HTMLSource.plain(String(text).replace(/&/g, '&amp;'), pre).replace(edges, '');
  const same = ([a, b]) => HTMLSource.plain(ranSource.slice(a, b), pre).replace(edges, '') === want;
  const gaps = HTMLSource.textGaps(ranSource, at), gap = gaps[index] && same(gaps[index]) ? gaps[index] : gaps.find(same);
  if (!gap) return toast('Este texto foi mudado pelo JavaScript: edite no código');
  const raw = ranSource.slice(...gap), a = gap[0] + /^[ \t\n\f\r]*/.exec(raw)[0].length, b = gap[1] - /[ \t\n\f\r]*$/.exec(raw)[0].length;
  const from = cm.posFromIndex(a);
  typing = { pre, mark: cm.markText(from, cm.posFromIndex(b), { inclusiveLeft: true, inclusiveRight: true, clearWhenEmpty: false, className: 'typing' }) };
  cm.setCursor(from); cm.scrollIntoView(from, 120);
  live.el.focus();
  live.el.contentWindow.postMessage({ type: 'edit-ok' }, '*');
}
function editText(text) {
  const r = typing?.mark.find();
  if (!r) return;
  const start = cm.indexFromPos(r.from), p = HTMLSource.patch(cm.getRange(r.from, r.to), text, typing.pre);
  if (p.from === p.to && !p.text) return;
  fromPreview = true;
  cm.replaceRange(p.text, cm.posFromIndex(start + p.from), cm.posFromIndex(start + p.to), '+preview');
  fromPreview = false;
  ranSource = doc().code;
  live.el.contentWindow.postMessage({ type: 'shift', after: start - 1, by: p.text.length - (p.to - p.from) }, '*');
}
/* ---------- Cores ---------- */
// "tint" é a escolha em curso: itens que podem ser pintados e a cor atual em matiz, saturação, valor e opacidade.
let tint = null, dotTimer;
const hex2 = n => Math.round(n).toString(16).padStart(2, '0');
function toHsv([r, g, b, a]) {
  if (!a) return { h: 0, s: 0, v: 1, a: 1 };
  r /= 255; g /= 255; b /= 255;
  const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = !d ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return { h: (h * 60 + 360) % 360, s: v ? d / v : 0, v, a: a / 255 };
}
function toHex({ h, s, v, a }) {
  const f = n => { const k = (n + h / 60) % 6; return hex2(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return '#' + f(5) + f(3) + f(1) + (a < 1 ? hex2(a * 255) : '');
}
function parseHex(t) {
  t = t.trim().replace(/^#/, '');
  if (/^[\da-f]{3,4}$/i.test(t)) t = t.replace(/./g, '$&$&');
  return /^([\da-f]{6}|[\da-f]{8})$/i.test(t) ? toHsv([0, 2, 4].map(i => parseInt(t.slice(i, i + 2), 16)).concat(t.length > 6 ? parseInt(t.slice(6), 16) || 1 : 255)) : null;
}
function closeColor() {
  clearTimeout(dotTimer);
  tint?.items.forEach(i => i.mark.clear()); tint = null;
  $('dot').hidden = $('color').hidden = true;
}
function openColor({ open, x, y, items }) {
  closeColor();
  if (typing || !Array.isArray(items) || !items.length) return;
  if (ranSource !== doc().code) { if (open) { run(); toast('O código mudou: clique de novo no item'); } return; }
  const r = $('stage').getBoundingClientRect();
  tint = {
    id: uid(), x: r.left + x * scale, y: r.top + y * scale, on: 0,
    items: items.map(i => ({ ...i, hsv: toHsv(i.color), mark: cm.setBookmark(cm.posFromIndex(i.at)) }))
  };
  if (open) return showColor();
  const dot = $('dot'), c = items[0].color;
  dot.style.background = `rgb(${c.slice(0, 3).map(Number)})`; dot.hidden = false;
  dot.style.left = Math.min(innerWidth - 40, tint.x + 18) + 'px'; dot.style.top = Math.max(8, tint.y - 46) + 'px';
  dotTimer = setTimeout(() => { $('dot').hidden = true; }, 4000);
}
function showColor() {
  if (!tint) return;
  clearTimeout(dotTimer); $('dot').hidden = $('toast').hidden = true;
  $('targets').replaceChildren(...tint.items.map((it, i) => {
    const b = document.createElement('button');
    b.textContent = it.label === 'Fundo atrás' ? `Fundo atrás (${it.tag})` : it.label;
    b.onclick = () => { tint.on = i; drawColor(); reveal(); }; return b;
  }));
  const used = new Map();
  for (const [c] of doc().code.matchAll(/#(?:[\da-f]{6}|[\da-f]{3})(?![\w-])/gi)) { const p = parseHex(c), k = p && toHex(p); if (k) used.set(k, (used.get(k) || 0) + 1); }
  $('swatches').replaceChildren(...[...used].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([c]) => {
    const b = document.createElement('button');
    b.style.background = b.title = c; b.setAttribute('aria-label', 'Usar ' + c); b.onclick = () => setColor(parseHex(c)); return b;
  }));
  const box = $('color'); box.hidden = false; drawColor(); reveal();
  const put = (v, size, max) => Math.max(8, v + 16 + size + 8 <= max ? v + 16 : v - 16 - size >= 8 ? v - 16 - size : max - size - 8) + 'px';
  box.style.left = put(tint.x, box.offsetWidth, innerWidth);
  box.style.top = Math.max(8, Math.min(tint.y - 40, innerHeight - box.offsetHeight - 8)) + 'px';
  $('wheel').focus({ preventScroll: true });
}
function reveal() {
  const p = tint.items[tint.on].mark.find();
  if (p && state.view !== 'preview') goTo(p, p, false);
}
function drawColor() {
  const { h, s, v, a } = tint.items[tint.on].hsv, w = $('wheel'), dot = w.firstElementChild, t = h * Math.PI / 180;
  [...$('targets').children].forEach((b, i) => b.setAttribute('aria-pressed', i === tint.on));
  w.style.setProperty('--dark', 1 - v);
  dot.style.left = 50 + 50 * s * Math.sin(t) + '%'; dot.style.top = 50 - 50 * s * Math.cos(t) + '%';
  dot.style.background = toHex({ h, s, v, a: 1 });
  $('bright').value = v * 100; $('alpha').value = a * 100;
  if (document.activeElement !== $('hex')) $('hex').value = toHex({ h, s, v, a });
}
function setColor(change) {
  if (!tint) return;
  const it = tint.items[tint.on], p = it.mark.find();
  Object.assign(it.hsv, change); drawColor();
  if (!p) return;
  const color = toHex(it.hsv);
  // Origem com "*": arrastar no círculo vira um único passo de desfazer.
  if (tweak(cm.indexFromPos(p), it, color, `*cor-${tint.id}-${tint.on}`)) live.el.contentWindow.postMessage({ type: 'paint', index: tint.on, mode: it.mode, name: it.name, important: it.important, color }, '*');
}
// Escreve um estilo ou atributo na tag em "at" sem recarregar o resultado, que já mostra a mudança.
function tweak(at, spec, value, origin) {
  if (ranSource !== doc().code) return false;
  const c = HTMLSource.paint(ranSource, at, spec, value);
  if (!c || ranSource.slice(c.from, c.to) === c.text) return false;
  fromPreview = true;
  cm.replaceRange(c.text, cm.posFromIndex(c.from), cm.posFromIndex(c.to), origin);
  fromPreview = false;
  ranSource = doc().code;
  live.el.contentWindow.postMessage({ type: 'shift', after: at, by: c.text.length - (c.to - c.from) }, '*');
  return true;
}

/* ---------- Mover ---------- */
let moving = '';
function startMove({ at }) {
  closeColor();
  if (ranSource !== doc().code) { run(); return toast('O código mudou: arraste de novo'); }
  const p = cm.posFromIndex(+at);
  if (state.view !== 'preview') goTo(p, p, false);
}
function reorder({ at, ref, where }) {
  if (ranSource !== doc().code) { run(); return toast('O código mudou: arraste de novo'); }
  const m = HTMLSource.move(ranSource, at, ref, where);
  if (!m) return toast('Não dá para mover: há uma tag sem fechamento ali');
  fromPreview = true;
  cm.operation(() => { for (const e of m.edits) cm.replaceRange(e.text, cm.posFromIndex(e.from), cm.posFromIndex(e.to), '*ordem-' + m.at + uid()); });
  fromPreview = false;
  const p = cm.posFromIndex(m.at);
  if (state.view !== 'preview') goTo(p, p, false);
  run();
}
function setMove(mode) {
  moving = mode;
  $('move').setAttribute('aria-pressed', !!mode); $('movemode').hidden = !mode;
  if (inspecting && mode) { inspecting = false; $('inspect').setAttribute('aria-pressed', false); run(); }
  else live?.el.contentWindow.postMessage({ type: 'moving', mode }, '*');
}
$('move').onclick = () => { setMove(moving ? '' : $('movemode').value); if (moving) toast(moving === 'free' ? 'Arraste um item. As setas do teclado ajustam a posição.' : 'Arraste um item até a linha laranja aparecer no lugar certo.'); };
$('movemode').onchange = e => setMove(e.target.value);
$('dot').onclick = showColor;
drag($('wheel'), e => {
  const r = $('wheel').getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
  const c = { h: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(x, y) / (r.width / 2)) };
  // Preto não mostra matiz: escolher no círculo clareia.
  if (tint && tint.items[tint.on].hsv.v < .05) c.v = 1;
  setColor(c);
});
$('wheel').onkeydown = e => {
  if (!tint) return;
  const { h, s } = tint.items[tint.on].hsv, k = e.shiftKey ? 5 : 1;
  const c = { ArrowLeft: { h: (h + 360 - 2 * k) % 360 }, ArrowRight: { h: (h + 2 * k) % 360 }, ArrowUp: { s: Math.min(1, s + .02 * k) }, ArrowDown: { s: Math.max(0, s - .02 * k) } }[e.key];
  if (c) { e.preventDefault(); setColor(c); }
};
$('bright').oninput = e => setColor({ v: e.target.value / 100 });
$('alpha').oninput = e => setColor({ a: e.target.value / 100 });
$('hex').oninput = e => { const c = parseHex(e.target.value); if (c) setColor(c); };
$('hex').onblur = () => tint && drawColor();
addEventListener('pointerdown', e => { if (!e.target.closest('#color,#dot')) closeColor(); }, true);
addEventListener('resize', closeColor);

function endText() { typing?.mark.clear(); typing = null; }
function mark() {
  if (ranSource !== doc().code) return;
  const at = cm.indexFromPos(cm.getCursor('from'));
  const el = HTMLSource.elements(ranSource).findLast(e => e.start <= at && at < e.closeEnd);
  live?.el.contentWindow.postMessage({ type: 'mark', at: el?.start ?? -1 }, '*');
}

/* ---------- Tamanho da tela e régua ---------- */
let scale = 1;
function layout() {
  const W = $('stage').clientWidth, H = $('stage').clientHeight;
  if (!W) return;
  const w = state.w || W;
  scale = Math.min(1, W / w);
  const h = Math.round(state.h ? Math.min(state.h, H / scale) : H / scale);
  for (const f of [live, next]) if (f) Object.assign(f.el.style, { width: w + 'px', height: h + 'px', transform: scale < 1 ? `scale(${scale})` : '' });
  if (document.activeElement !== $('w')) $('w').value = Math.round(w);
  $('zoom').textContent = scale < 1 ? Math.round(scale * 100) + '%' : '';
  const k = DEVICES.findIndex(d => d[1] === state.w && d[2] === state.h);
  $('device').value = k < 0 ? 'x' : k;
  $('device').lastElementChild.hidden = k >= 0;
  $('ruler').lastElementChild.style.left = w * scale + 'px';
  $('ruler').setAttribute('aria-valuenow', Math.round(w)); $('ruler').setAttribute('aria-valuemax', 3840);
  const R = $('ruler').clientHeight, big = scale < .5 ? 200 : 100;
  let out = '';
  for (let x = 0; x * scale <= W; x += big / 10) {
    const px = Math.round(x * scale) + .5, major = x % big === 0;
    out += `<path d="M${px} ${R}v-${major ? 12 : x % (big / 2) ? 4 : 8}"/>`;
    if (major && x && px < W - 30) out += `<text x="${px}" y="${R - 17}" text-anchor="middle">${x}</text>`;
  }
  $('ruler').firstElementChild.innerHTML = out;
}
function setSize(w, h = 0) { state.w = w && Math.round(Math.min(3840, Math.max(240, w))); state.h = h; layout(); later(); }
$('device').innerHTML = DEVICES.map((d, i) => `<option value="${i}">${d[0]}${d[1] ? ` ${d[1]}×${d[2]}` : ''}</option>`).join('') + '<option value="x">Personalizado</option>';
$('device').onchange = e => { const d = DEVICES[e.target.value]; if (d) setSize(d[1], d[2]); };
$('w').onchange = e => setSize(+e.target.value || 0);
$('w').onblur = layout;
const stageRO = new ResizeObserver(layout); stageRO.observe($('stage'));

function drag(el, move) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); el.focus(); el.setPointerCapture(e.pointerId); document.body.classList.add('dragging'); move(e);
    el.onpointermove = move;
    el.onlostpointercapture = () => { el.onpointermove = null; document.body.classList.remove('dragging'); };
  });
}
drag($('ruler'), e => {
  const r = $('ruler').getBoundingClientRect(), x = e.clientX - r.left;
  // Encostar na borda direita volta à largura livre.
  setSize(x >= r.width - 4 && scale === 1 ? 0 : x / scale);
});
$('ruler').onkeydown = e => {
  const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (s) { e.preventDefault(); setSize((state.w || $('stage').clientWidth) + s * (e.shiftKey ? 50 : 10)); }
};

/* ---------- Painéis ---------- */
const stacked = matchMedia('(max-width:820px)');
function setSplit(p) {
  state.split = Math.min(85, Math.max(15, p));
  document.body.style.setProperty('--split', state.split + '%');
  $('split').setAttribute('aria-valuenow', Math.round(state.split));
  cm.refresh(); later();
}
drag($('split'), e => {
  const r = $('main').getBoundingClientRect();
  setSplit(stacked.matches ? (r.bottom - e.clientY) / r.height * 100 : (e.clientX - r.left) / r.width * 100);
});
$('split').onkeydown = e => {
  const s = { ArrowLeft: -2, ArrowRight: 2, ArrowUp: 2, ArrowDown: -2 }[e.key];
  if (s) { e.preventDefault(); setSplit(state.split + s); }
};
$('split').ondblclick = () => setSplit(50);
function setView(v) {
  state.view = document.body.dataset.view = v;
  document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  cm.refresh(); layout(); later();
}
document.querySelectorAll('.seg button').forEach(b => { b.onclick = () => setView(b.dataset.view); });

/* ---------- Console ---------- */
let errors = 0, count = 0, last = null;
function badge() {
  $('toggle').textContent = errors ? `Console: ${errors} ${errors === 1 ? 'erro' : 'erros'}` : count ? `Console (${count})` : 'Console';
  $('toggle').className = errors ? 'bad' : '';
}
function clearLog() { $('log').replaceChildren(); errors = count = 0; last = null; badge(); }
function addLog({ level, text, line }) {
  const box = $('log'), end = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
  level = ['error', 'warn', 'in'].includes(level) ? level : 'log'; text = String(text); line = +line || 0;
  if (level !== 'in') count++;
  if (level === 'error') errors++;
  if (last && last.level === level && last.text === text && last.line === line) last.badge.textContent = '×' + ++last.n;
  else {
    const row = document.createElement('div'), pre = document.createElement('pre'), n = document.createElement('span');
    row.className = level; pre.textContent = text; row.append(pre, n);
    if (line && line <= cm.lineCount()) {
      const b = document.createElement('button');
      b.textContent = 'linha ' + line; b.onclick = () => goTo({ line: Math.min(line, cm.lineCount()) - 1, ch: 0 });
      row.append(b);
    }
    box.append(row); last = { level, text, line, n: 1, badge: n };
    if (box.childElementCount > 500) box.firstChild.remove();
  }
  if (end) box.scrollTop = box.scrollHeight;
  badge();
}
function setConsole(on) { state.console = on; $('console').hidden = !on; $('toggle').setAttribute('aria-expanded', on); later(); }
$('toggle').onclick = () => { if (state.view === 'code') { setView('split'); setConsole(true); } else setConsole(!state.console); };
$('clear').onclick = clearLog;
const past = []; let pastAt = 0;
$('eval').onsubmit = e => {
  e.preventDefault();
  const code = $('expr').value.trim();
  if (!code || !live) return;
  past.push(code); pastAt = past.length; $('expr').value = '';
  addLog({ level: 'in', text: '> ' + code });
  live.el.contentWindow.postMessage({ type: 'eval', code }, '*');
};
$('expr').onkeydown = e => {
  const s = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (s) { e.preventDefault(); pastAt = Math.max(0, Math.min(past.length, pastAt + s)); e.target.value = past[pastAt] || ''; }
};

/* ---------- Imagens ---------- */
function drawMissing() {
  const list = Images.missing(doc());
  $('missing').hidden = !list.length;
  $('missing').textContent = `Falta anexar: ${list.slice(0, 5).join(', ')}${list.length > 5 ? ` e mais ${list.length - 5}` : ''}`;
}
function drawImages() {
  const d = doc();
  $('pics').textContent = d.images.length ? `Imagens (${d.images.length})` : 'Imagens';
  $('piclist').replaceChildren(...d.images.map(im => {
    const el = document.createElement('div'), img = new Image(), name = document.createElement('span'), acts = document.createElement('div');
    el.className = 'pic'; img.src = Images.url(d, im.name); img.alt = '';
    name.textContent = `${im.name}, ${size(im.size)}`; name.title = im.name;
    const put = document.createElement('button'), del = document.createElement('button');
    put.textContent = 'Inserir'; put.onclick = () => insertImages([im]);
    del.textContent = 'Remover'; del.onclick = () => {
      const i = d.images.indexOf(im); d.images.splice(i, 1); changed();
      toast(`${im.name} foi removida`, 'Desfazer', () => { d.images.splice(i, 0, im); changed(); });
    };
    acts.append(put, del); el.append(img, name, acts); return el;
  }));
  drawMissing();
}
function changed() { drawImages(); refresh(); later(); run(); }

const imageTag = im => `<img src="${Images.FOLDER}${im.name}" alt="${(im.alt || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="max-width: 100%; height: auto">`;
// Com uma <img> selecionada, troca a imagem dela; senão insere no lugar válido mais próximo do cursor.
function insertImages(list) {
  const src = cm.getValue(), from = cm.indexFromPos(cm.getCursor('from'));
  let at = cm.indexFromPos(cm.getCursor('to'));
  const old = HTMLSource.scan(src).find(t => t.name === 'img' && !t.close && t.start <= from && from < t.end);
  cm.operation(() => {
    if (old) {
      const ref = ` src="${Images.FOLDER}${list[0].name}"`;
      let tag = src.slice(old.start, old.end).replace(/\ssrcset\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, '');
      const had = /\ssrc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i;
      tag = had.test(tag) ? tag.replace(had, ref) : tag.replace(/^<img/i, '$&' + ref);
      cm.replaceRange(tag, cm.posFromIndex(old.start), cm.posFromIndex(old.end));
      cm.setCursor(cm.posFromIndex(old.start + tag.length));
      list = list.slice(1); at = old.start + tag.length;
    }
    if (list.length) {
      at = HTMLSource.imagePoint(cm.getValue(), at);
      const p = cm.posFromIndex(at), line = cm.getLine(p.line), pad = /^\s*/.exec(line)[0];
      const opens = /<[a-z][^<>\/]*>$/i.test(line.slice(0, p.ch).trim()), alone = !line.slice(0, p.ch).trim(), rest = line.slice(p.ch).trim();
      const lead = pad + (opens && !alone ? '  ' : '');
      const text = (alone ? '' : '\n' + lead) + list.map(imageTag).join('\n' + lead);
      cm.replaceRange(text + (rest ? '\n' + pad : ''), p);
      cm.setCursor(cm.posFromIndex(at + text.length));
    }
  });
  goTo(cm.getCursor());
  return !!old;
}
async function attach(files) {
  const d = doc(), added = [], failed = [];
  let linked = 0, stored = true;
  $('attach').disabled = true; $('attach').textContent = 'Anexando…';
  for (const f of files) {
    try {
      const r = await Images.add(d, f);
      stored &&= r.stored;
      const code = Images.link(d, f.name, r.image);
      if (code === d.code) added.push(r.image);
      else if (d === doc()) { linked++; const p = cm.getCursor(); cm.setValue(code); cm.setCursor(p); }
    } catch { failed.push(f.name || 'imagem'); }
  }
  $('attach').disabled = false; $('attach').textContent = 'Anexar imagem';
  const swapped = added.length && d === doc() && insertImages(added);
  if (d === doc()) changed(); else later();
  if (failed.length) toast(`Este navegador não abre ${failed.join(', ')}. Use JPG, PNG ou WebP.`);
  else if (!stored) toast('Imagem anexada, mas sem espaço para guardá-la: exporte antes de fechar');
  else toast(swapped ? 'Imagem trocada' : linked ? 'Imagem ligada ao código' : added.length > 1 ? `${added.length} imagens inseridas` : 'Imagem inserida');
}
function setImages(on) { $('images').hidden = !on; $('pics').setAttribute('aria-expanded', on); if (on) drawMissing(); cm.refresh(); }
$('pics').onclick = () => setImages($('images').hidden);
$('attach').onclick = () => $('picfile').click();
$('picfile').onchange = e => { const list = [...e.target.files]; e.target.value = ''; if (list.length) attach(list); };
const isImage = f => f.type.startsWith('image/') || /\.(svg|heic|heif)$/i.test(f.name);
cm.on('paste', (c, e) => {
  const list = [...e.clipboardData?.files || []].filter(isImage);
  if (list.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); attach(list); }
});

/* ---------- Pedidos em texto ---------- */
let whole = false;
// O item em que o cursor está, se for parte visível da página.
function targetItem() {
  const src = cm.getValue(), at = cm.indexFromPos(cm.getCursor('from'));
  if (whole) return null;
  const inside = HTMLSource.elements(src).filter(e => e.start <= at && at < e.closeEnd);
  const e = inside.at(-1);
  if (!e || !inside.some(x => x.name === 'body') || inside.some(x => /^(script|style|head)$/.test(x.name)) || e.name === 'body') return null;
  return { at: e.start, name: e.name };
}
let targetTimer;
function drawTarget() {
  whole = false;
  clearTimeout(targetTimer);
  targetTimer = setTimeout(() => { const t = targetItem(); $('target').hidden = !t; $('target').textContent = t ? `em <${t.name}> ×` : ''; }, 80);
}
$('target').onclick = () => { whole = true; $('target').hidden = true; $('request').focus(); };
$('request').oninput = e => { state.request = e.target.value; later(); };

// Troca só a parte que mudou, num único passo de desfazer.
function applyCode(code) {
  const old = cm.getValue();
  if (old === code) return false;
  let a = 0, b = 0;
  const max = Math.min(old.length, code.length);
  while (a < max && old[a] === code[a]) a++;
  while (b < max - a && old[old.length - 1 - b] === code[code.length - 1 - b]) b++;
  const from = cm.posFromIndex(a);
  cm.replaceRange(code.slice(a, code.length - b), from, cm.posFromIndex(old.length - b), 'pedido');
  cm.scrollIntoView(from, 120);
  run();
  return true;
}
$('ask').onsubmit = e => {
  e.preventDefault();
  const text = $('request').value.trim(), d = doc();
  if (!text) return $('request').focus();
  try {
    const done = Motor.run(d.code, text, targetItem()?.at ?? null);
    if (!applyCode(done.code)) throw new Error('Nada precisou mudar.');
    $('request').value = state.request = ''; later();
    toast(done.summary, 'Desfazer', () => { if (d === doc()) cm.undo(); });
  } catch (x) { toast(x.message); }
};

/* ---------- Arquivos ---------- */
const embedded = window !== window.top;
let downloads = null;
if (embedded && window.claude?.use) { $('save').hidden = true; window.claude.use('downloads').then(d => { downloads = d; $('save').hidden = !d; }, () => {}); }
async function readFile(file, handle) {
  if (file.size > 6e7) return toast(`${file.name} passa de 60 MB`);
  const d = { id: uid(), name: file.name, code: (await file.text()).replace(/\r\n?/g, '\n'), images: [] };
  await Images.extract(d);
  if (d.code.length > 3e6) return toast(`${file.name} tem código demais para editar aqui`);
  meta(d).handle = handle;
  addDoc(d);
  if (Images.missing(d).length) setImages(true);
}
$('open').onclick = async () => {
  if (window.showOpenFilePicker && !embedded) {
    try {
      for (const h of await showOpenFilePicker({ multiple: true, types: [{ description: 'HTML', accept: { 'text/html': ['.html', '.htm'] } }] })) await readFile(await h.getFile(), h);
    } catch (e) { if (e.name !== 'AbortError') $('file').click(); }
  } else $('file').click();
};
$('file').onchange = async e => { const list = [...e.target.files]; e.target.value = ''; for (const f of list) await readFile(f); };
async function save() {
  const d = doc(), m = meta(d), html = Images.embed(d), missing = Images.missing(d);
  const done = text => toast(missing.length ? `${text}, mas falta anexar ${missing[0]}${missing.length > 1 ? ` e mais ${missing.length - 1}` : ''}` : text);
  persist();
  try {
    if (embedded && window.claude?.use) {
      if (!downloads) return toast('Aqui não dá para baixar: use Copiar');
      await downloads.save({ filename: d.name, data: new Blob([html], { type: 'text/html' }) });
      return done('Site exportado');
    }
    if (window.showSaveFilePicker && !embedded) {
      m.handle ||= await showSaveFilePicker({ suggestedName: d.name, types: [{ description: 'HTML', accept: { 'text/html': ['.html', '.htm'] } }] });
      const w = await m.handle.createWritable(); await w.write(html); await w.close();
      d.name = $('name').value = m.handle.name; drawTabs(); later();
      return done(`${d.name} exportado`);
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = d.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    done('Site exportado');
  } catch (e) { if (e.name !== 'AbortError') toast('O site não foi exportado'); }
}
$('save').onclick = save;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(Images.embed(doc())); toast(doc().images.length ? 'Código copiado com as imagens dentro' : 'Código copiado'); }
  catch { cm.focus(); cm.execCommand('selectAll'); toast('Código selecionado: pressione Ctrl+C'); }
};
let depth = 0;
const hasFile = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (hasFile(e)) { depth++; $('drop').hidden = false; document.body.classList.add('dragging'); } });
const dropEnd = () => { depth = 0; $('drop').hidden = true; document.body.classList.remove('dragging'); };
addEventListener('dragleave', e => { if (hasFile(e) && --depth <= 0) dropEnd(); });
addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); }, true);
addEventListener('drop', async e => {
  if (!hasFile(e)) return;
  e.preventDefault(); e.stopPropagation(); dropEnd();
  const list = [...e.dataTransfer.files], pics = list.filter(isImage);
  for (const f of list) if (!pics.includes(f)) await readFile(f);
  if (pics.length) attach(pics);
}, true);

/* ---------- Comandos ---------- */
$('name').onchange = e => {
  const v = e.target.value.trim().replace(/[\\/:*?"<>|]/g, '-') || 'pagina.html';
  doc().name = e.target.value = /\.\w+$/.test(v) ? v : v + '.html';
  meta(doc()).handle = null; // nome novo, arquivo novo
  drawTabs(); later();
};
$('undo').onclick = () => cm.undo();
$('redo').onclick = () => cm.redo();
$('find').onclick = () => { cm.focus(); cm.execCommand('findPersistent'); };
function format() {
  const out = html_beautify(cm.getValue(), { indent_size: 2, wrap_line_length: 0, max_preserve_newlines: 2, end_with_newline: true, extra_liners: [] });
  if (out === cm.getValue()) return toast('Já está formatado');
  const p = cm.getCursor(), s = cm.getScrollInfo();
  cm.operation(() => { cm.replaceRange(out, { line: 0, ch: 0 }, { line: cm.lastLine() }, 'format'); cm.setCursor(p); });
  cm.scrollTo(s.left, s.top); toast('Código formatado');
}
$('format').onclick = format;
$('run').onclick = run;
function setAuto(on) { state.auto = on; $('auto').setAttribute('aria-pressed', on); later(); }
$('auto').onclick = () => { setAuto(!state.auto); if (state.auto) run(); };
$('inspect').onclick = () => { if (!inspecting) setMove(''); inspecting = !inspecting; $('inspect').setAttribute('aria-pressed', inspecting); run(); };

$('newmenu').innerHTML = TEMPLATES.map((t, i) => `<button data-i="${i}">${t.label}</button>`).join('');
const menu = on => { $('newmenu').hidden = !on; $('new').setAttribute('aria-expanded', on); };
$('new').onclick = () => menu($('newmenu').hidden);
$('newmenu').onclick = e => { if (e.target.dataset.i) { menu(false); addDoc(fresh(+e.target.dataset.i)); } };
addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) menu(false); });
addEventListener('blur', () => menu(false));
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape' && !$('newmenu').hidden) { menu(false); $('new').focus(); }
  else if (e.key === 'Escape' && !$('color').hidden) { e.preventDefault(); e.stopPropagation(); closeColor(); }
  else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  else if (mod && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); }
  else if (e.shiftKey && e.altKey && e.code === 'KeyF') { e.preventDefault(); format(); }
}, true);

/* ---------- Início ---------- */
async function start(data) {
  const saved = usable(data) ? data : store.get(KEY);
  if (usable(saved)) state = { ...state, ...saved };
  if (!state.docs[state.active]) state.active = 0;
  $('request').value = state.request || '';
  const lost = await Images.load(state.docs);
  const crashed = store.get(RUNNING);
  setView(['code', 'split', 'preview'].includes(state.view) ? state.view : 'split');
  setSplit(+state.split || 46); setConsole(!!state.console); setAuto(crashed ? false : state.auto);
  if (crashed) {
    const real = run; run = () => {};
    openDoc(state.active); run = real; store.del(RUNNING);
    toast('A última execução travou. O modo ao vivo está pausado: corrija o código e execute.', 'Executar', () => run());
  } else openDoc(state.active);
  if (lost && !crashed) toast('Algumas imagens não estão mais neste navegador: anexe de novo');
  document.fonts?.ready.then(() => cm.refresh());
  hot?.snapshot?.(() => state);
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}

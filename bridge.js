// Código que roda DENTRO do resultado: console, erros, rolagem, inspeção.
// É embutido numa única linha: use ponto e vírgula sempre e só comentários de bloco aqui dentro.
function previewBridge(cfg) {
  const send = (type, data) => parent.postMessage(Object.assign({ htrun: cfg.id, type }, data), '*');
  document.currentScript.remove();

  /* Sem origem própria, localStorage lança erro; uma versão em memória mantém as páginas funcionando. */
  for (const key of ['localStorage', 'sessionStorage']) {
    try { window[key].length; } catch (e) {
      const m = new Map();
      const api = {
        getItem: k => m.has(String(k)) ? m.get(String(k)) : null,
        setItem: (k, v) => { m.set(String(k), String(v)); },
        removeItem: k => { m.delete(String(k)); },
        clear: () => m.clear(),
        key: i => [...m.keys()][i] ?? null
      };
      const store = new Proxy(api, {
        get: (t, k) => k === 'length' ? m.size : k in t ? t[k] : m.get(k),
        set: (t, k, v) => { m.set(k, String(v)); return true; },
        deleteProperty: (t, k) => { m.delete(k); return true; },
        ownKeys: () => [...m.keys()],
        has: (t, k) => k in t || m.has(k),
        getOwnPropertyDescriptor: (t, k) => m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined
      });
      Object.defineProperty(window, key, { value: store, configurable: true });
    }
  }

  const show = v => {
    try {
      if (typeof v === 'string') return v;
      if (v instanceof Error) return v.stack && v.stack.includes(v.message) ? v.stack : v.name + ': ' + v.message;
      if (v instanceof Element) return v.outerHTML.replace(/ data-ht-src="\d+"/g, '').slice(0, 600);
      if (v instanceof Map) return 'Map ' + show([...v]);
      if (v instanceof Set) return 'Set ' + show([...v]);
      if (typeof v !== 'object' || v === null) return typeof v === 'bigint' ? v + 'n' : String(v);
      const path = [];
      const text = JSON.stringify(v, function (k, x) {
        while (path.length && path[path.length - 1] !== this) path.pop();
        if (typeof x === 'function') return 'ƒ ' + x.name;
        if (typeof x === 'bigint') return x + 'n';
        if (x === undefined) return 'undefined';
        if (x instanceof Node) return '<' + x.nodeName.toLowerCase() + '>';
        if (x && typeof x === 'object') { if (path.includes(x)) return '[circular]'; path.push(x); }
        return x;
      }, 2);
      return (text.length < 90 ? text.replace(/\n\s*/g, ' ') : text).slice(0, 5000);
    } catch (e) { return Object.prototype.toString.call(v); }
  };
  const log = (level, args, line) => send('log', { level, text: args.map(show).join(' '), line });

  for (const k of ['log', 'info', 'debug', 'warn', 'error', 'table', 'dir']) {
    const old = console[k];
    console[k] = (...a) => { log(k === 'warn' || k === 'error' ? k : 'log', a); old.apply(console, a); };
  }
  const oldAssert = console.assert;
  console.assert = (ok, ...a) => { if (!ok) log('error', ['Asserção falhou:', ...a]); oldAssert.call(console, ok, ...a); };
  const oldClear = console.clear;
  console.clear = () => { send('clear'); oldClear.call(console); };

  addEventListener('error', e => {
    const t = e.target;
    if (t && t !== window && t.nodeName) log('error', ['Não foi possível carregar <' + t.nodeName.toLowerCase() + '>: ' + (t.src || t.href || '')]);
    else log('error', [e.message], !e.filename || e.filename.startsWith('about:') ? e.lineno : 0);
  }, true);
  addEventListener('unhandledrejection', e => log('error', ['Promise rejeitada:', e.reason]));
  addEventListener('securitypolicyviolation', e => log('warn', ['Bloqueado pela política de segurança (' + e.effectiveDirective + '): ' + e.blockedURI]));

  /* Edição de texto: dois cliques. O editor confirma que o trecho existe no código antes de abrir. */
  let edit = null, asked = null, opening = 0;
  const inEdit = e => edit && e.target.closest && e.target.closest('ht-edit') === edit.el;
  const fit = () => { const none = !edit.el.textContent; edit.el.style.display = none ? 'inline-block' : 'inline'; edit.el.style.minWidth = none ? '1ch' : ''; };
  const endEdit = () => {
    if (!edit) return;
    const { el, node, lead, trail } = edit;
    edit = null;
    node.nodeValue = lead + el.textContent + trail;
    if (el.isConnected) { el.previousSibling.remove(); el.nextSibling.remove(); el.replaceWith(node); }
    send('edit-end');
  };
  const startEdit = () => {
    const { node, pre, x, y } = asked;
    asked = null;
    if (!node.isConnected) return;
    const [, lead, core, trail] = /^([ \t\n\f\r]*)([^]*?)([ \t\n\f\r]*)$/.exec(node.nodeValue);
    const el = document.createElement('ht-edit');
    el.textContent = pre ? core : core.replace(/[ \t\n\f\r]+/g, ' ');
    el.setAttribute('contenteditable', 'plaintext-only');
    el.spellcheck = false;
    const nowrap = getComputedStyle(node.parentNode).whiteSpace === 'nowrap';
    el.style.cssText = 'outline:2px solid #ff4f00;outline-offset:3px;cursor:text;user-select:text;-webkit-user-select:text;white-space:' + (nowrap ? 'pre' : 'pre-wrap');
    node.replaceWith(document.createTextNode(lead), el, document.createTextNode(trail));
    if (!el.isContentEditable) el.setAttribute('contenteditable', 'true');
    edit = { el, node, lead, trail, pre, first: el.textContent };
    outline(null);
    fit();
    el.focus({ preventScroll: true });
    const at = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y), s = getSelection();
    if (at && el.contains(at.startContainer)) { s.removeAllRanges(); s.addRange(at); }
    else { s.selectAllChildren(el); s.collapseToEnd(); }
    el.addEventListener('blur', endEdit);
  };
  const typed = t => document.execCommand('insertText', false, edit.pre ? t : t.replace(/[ \t\n\f\r]+/g, ' '));
  addEventListener('input', e => {
    if (!inEdit(e)) return;
    e.stopImmediatePropagation();
    fit();
    send('edit-text', { text: edit.el.textContent });
  }, true);
  addEventListener('beforeinput', e => {
    if (!inEdit(e)) return;
    e.stopImmediatePropagation();
    if (/^(insertParagraph|insertLineBreak|insertFromDrop|format)/.test(e.inputType)) e.preventDefault();
  }, true);
  addEventListener('paste', e => {
    if (!inEdit(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    typed(e.clipboardData.getData('text/plain'));
  }, true);
  /* Durante a edição, teclas e cliques não chegam à página (um botão não dispara com espaço, um link não abre). */
  for (const t of ['keydown', 'keypress', 'keyup']) addEventListener(t, e => {
    if (!inEdit(e)) return;
    e.stopImmediatePropagation();
    if (e.isComposing) return;
    if (e.key === ' ') { e.preventDefault(); if (t === 'keydown') typed(' '); }
    if (t !== 'keydown') return;
    if (e.key === 'Enter') { e.preventDefault(); endEdit(); }
    if (e.key === 'Escape') { e.preventDefault(); edit.el.textContent = edit.first; send('edit-text', { text: edit.first }); endEdit(); }
  }, true);
  for (const t of ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup']) addEventListener(t, e => {
    if (!inEdit(e)) return;
    e.stopImmediatePropagation();
    if (t === 'click') e.preventDefault();
  }, true);
  addEventListener('dblclick', e => {
    clearTimeout(opening);
    const el = e.target;
    if (!e.isTrusted || !el.closest || el.closest('input,textarea,select,video,audio,canvas,[contenteditable]')) return;
    const all = [...el.childNodes].filter(n => n.nodeType === 3 && n.length), texts = all.filter(n => /[^ \t\n\f\r]/.test(n.nodeValue));
    const over = n => {
      const r = document.createRange();
      r.selectNodeContents(n);
      return [...r.getClientRects()].some(b => e.clientX >= b.left - 2 && e.clientX <= b.right + 2 && e.clientY >= b.top - 2 && e.clientY <= b.bottom + 2);
    };
    const node = texts.find(over) || (texts.length === 1 && el.children.length === 0 ? texts[0] : null);
    if (!node) return;
    if (!el.dataset.htSrc || el.closest('svg')) { send('no-edit', { svg: !!el.closest('svg') }); return; }
    const pre = /^(pre|break-spaces)/.test(getComputedStyle(el).whiteSpace);
    asked = { node, pre, x: e.clientX, y: e.clientY };
    send('edit', { at: +el.dataset.htSrc, index: all.indexOf(node), text: node.nodeValue, pre });
  }, true);

  /* Cores: lista o que pode ser pintado no item clicado; o editor abre o círculo e devolve a escolha. */
  let targets = [];
  const rgba = v => {
    if (!v || v === 'none' || v.startsWith('url')) return [0, 0, 0, 0];
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.fillStyle = v;
    c.fillRect(0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data];
  };
  /* Uma cor de teste mostra se a mudança vai valer ou se alguma regra do CSS ganha dela. */
  const wins = (el, name, set) => {
    const read = () => getComputedStyle(el).getPropertyValue(name === 'background' ? 'background-color' : name === 'border-color' ? 'border-top-color' : name);
    const style = el.getAttribute('style'), attr = el.getAttribute(name);
    el.style.setProperty('transition', 'none', 'important');
    set();
    const ok = read() === 'rgb(1, 2, 3)';
    if (attr === null) el.removeAttribute(name); else el.setAttribute(name, attr);
    if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
    el.style.setProperty('transition', 'none', 'important');
    read();
    if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
    return ok;
  };
  const colors = (el, e, open) => {
    if (!el) return;
    const list = [], css = getComputedStyle(el), tag = n => n.localName;
    const add = (node, name, label, value) => {
      let mode = 'style', important = false;
      if ((name === 'fill' || name === 'stroke') && wins(node, name, () => node.setAttribute(name, 'rgb(1, 2, 3)'))) mode = 'attr';
      else important = !wins(node, name, () => node.style.setProperty(name, 'rgb(1, 2, 3)'));
      list.push({ node, at: +node.dataset.htSrc, name, label, mode, important, color: rgba(value), tag: tag(node) });
    };
    if (el.ownerSVGElement) {
      const order = [['fill', 'Preenchimento'], ['stroke', 'Contorno']];
      if (css.fill === 'none' && css.stroke !== 'none') order.reverse();
      for (const [name, label] of order) add(el, name, label, css[name]);
    } else {
      const bg = (node, label) => {
        const s = getComputedStyle(node), i = s.backgroundImage;
        add(node, i.includes('gradient(') && !i.includes('url(') ? 'background' : 'background-color', label, s.backgroundColor);
      };
      const painted = n => { const s = getComputedStyle(n); return s.backgroundImage !== 'none' || rgba(s.backgroundColor)[3] > 0; };
      const own = painted(el), text = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) || /^(input|textarea|select)$/.test(tag(el));
      if (own) bg(el, 'Fundo');
      if (text) add(el, 'color', 'Texto', css.color);
      if (!own) {
        let up = el === document.documentElement ? document.body : el.parentElement;
        while (up && !(painted(up) && up.dataset.htSrc)) up = up.parentElement;
        if (up) bg(up, 'Fundo atrás');
        bg(el, 'Fundo do item');
      }
      if (parseFloat(css.borderTopWidth) > 0 && css.borderTopStyle !== 'none') add(el, 'border-color', 'Borda', css.borderTopColor);
    }
    targets = list.map(t => t.node);
    send('color', { open, x: e.clientX, y: e.clientY, items: list.map(({ node, ...t }) => t) });
  };
  const source = e => e.target.closest && e.target.closest('[data-ht-src]');
  addEventListener('pointerdown', () => send('press'), true);
  addEventListener('contextmenu', e => {
    if (!e.isTrusted || e.shiftKey || inEdit(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    colors(source(e), e, true);
  }, true);

  /* Mover: "free" desloca o item com translate; "order" muda o lugar dele no HTML. */
  let moving = '', held = null, chosen = null, line, look, frame = 0, dragged = false;
  const BOX = /^(body|div|section|main|header|footer|article|aside|nav|figure|form|td|th|li)$/;
  const kids = n => [...n.children].filter(c => c.dataset.htSrc && !/^(script|style|template|link|meta)$/.test(c.localName) && c.getClientRects().length);
  const grab = e => {
    let el = source(e);
    if (el && el.ownerSVGElement) while (el.ownerSVGElement) el = el.ownerSVGElement;
    /* Negrito, link etc. no meio de uma frase: quem se move é a frase. */
    while (el && getComputedStyle(el).display === 'inline' && el.parentElement && [...el.parentElement.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) el = el.parentElement.closest('[data-ht-src]');
    return el && el.dataset.htSrc && document.body.contains(el) && el !== document.body ? el : null;
  };
  const offset = el => {
    const css = getComputedStyle(el);
    if (css.display === 'inline' && !/^(img|svg|video|canvas|iframe|input|object|audio)$/.test(el.localName)) return { rel: true, x: parseFloat(css.left) || 0, y: parseFloat(css.top) || 0 };
    const v = css.translate === 'none' ? [] : css.translate.split(' ');
    const px = (s, size) => s ? s.endsWith('%') ? parseFloat(s) * size / 100 : parseFloat(s) : 0;
    return { rel: false, x: px(v[0], el.offsetWidth || 0), y: px(v[1], el.offsetHeight || 0) };
  };
  const place = (el, rel, x, y, id) => {
    x = Math.round(x);
    y = Math.round(y);
    const styles = rel ? [['position', 'relative'], ['left', x + 'px'], ['top', y + 'px']] : [['translate', x + 'px ' + y + 'px']];
    el.style.setProperty('transition', 'none');
    for (const [k, v] of styles) el.style.setProperty(k, v);
    el.style.removeProperty('transition');
    outline(el);
    send('move', { at: +el.dataset.htSrc, styles, id });
  };
  const gap = (r, x, y) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  const nearest = (list, x, y) => list.map(n => [gap(n.getBoundingClientRect(), x, y), n]).sort((a, b) => a[0] - b[0]).map(p => p[1])[0];
  const findDrop = (el, x, y) => {
    let t = document.elementFromPoint(x, y);
    t = t && (t.closest('[data-ht-src]') || document.body);
    if (!t || el.contains(t)) return null;
    let ref;
    if (/^(li|tr|td|th|dt|dd|option|thead|tbody|tfoot|figcaption|summary)$/.test(el.localName)) ref = nearest(kids(el.parentElement).filter(n => n !== el), x, y);
    else {
      if (t === document.documentElement) t = document.body;
      while (t.ownerSVGElement) t = t.ownerSVGElement;
      while (t !== document.body && !BOX.test(t.localName) && !BOX.test(t.parentElement.localName)) t = t.parentElement;
      if (BOX.test(t.localName)) {
        const inside = kids(t).filter(n => n !== el);
        if (!inside.length) return t.dataset.htSrc && !t.contains(el) ? { ref: t, where: 'in' } : null;
        ref = nearest(inside, x, y);
      } else ref = t;
    }
    if (!ref || !ref.dataset.htSrc) return null;
    const r = ref.getBoundingClientRect();
    const row = kids(ref.parentElement).some(n => { const b = n.getBoundingClientRect(); return n !== ref && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > Math.min(b.height, r.height) / 2; });
    const across = row && y >= r.top && y <= r.bottom;
    return { ref, across, where: (across ? x < r.left + r.width / 2 : y < r.top + r.height / 2) ? 'before' : 'after' };
  };
  const drawDrop = d => {
    if (!line) {
      line = document.createElement('div');
      line.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;background:#ff4f00;outline:1px solid #fff';
    }
    if (!d) { line.remove(); return; }
    const r = d.ref.getBoundingClientRect(), end = d.where === 'after', s = line.style;
    s.background = d.where === 'in' ? '#ff4f0044' : '#ff4f00';
    s.left = (d.across && end ? r.right : r.left) - (d.across ? 2 : 0) + 'px';
    s.top = (!d.across && end ? r.bottom : r.top) - (d.across || d.where === 'in' ? 0 : 2) + 'px';
    s.width = d.across ? '4px' : r.width + 'px';
    s.height = d.across || d.where === 'in' ? r.height + 'px' : '4px';
    document.documentElement.append(line);
  };
  const step = () => {
    if (!held) return;
    frame = requestAnimationFrame(step);
    const h = held, edge = 36;
    if (!dragged && Math.hypot(h.cx - h.sx, h.cy - h.sy) < 5) return;
    if (!dragged) { dragged = true; send('move-start', { at: +h.el.dataset.htSrc }); }
    const dy = h.cy < edge ? -10 : h.cy > innerHeight - edge ? 10 : 0;
    if (dy && moving === 'order') scrollBy({ top: dy, behavior: 'instant' });
    if (moving === 'order') { outline(h.el); h.drop = findDrop(h.el, h.cx, h.cy); drawDrop(h.drop); return; }
    let x = h.cx - h.sx + scrollX - h.scrollX, y = h.cy - h.sy + scrollY - h.scrollY;
    if (h.shift) { if (Math.abs(x) > Math.abs(y)) y = 0; else x = 0; }
    if (x !== h.lx || y !== h.ly) { h.lx = x; h.ly = y; place(h.el, h.o.rel, h.o.x + x, h.o.y + y, h.id); }
  };
  const release = ok => {
    if (!held) return;
    const h = held;
    held = null;
    cancelAnimationFrame(frame);
    drawDrop(null);
    if (!dragged) return;
    if (moving === 'order') { if (ok && h.drop) send('reorder', { at: +h.el.dataset.htSrc, ref: +h.drop.ref.dataset.htSrc, where: h.drop.where }); else outline(null); }
    else if (!ok) place(h.el, h.o.rel, h.o.x, h.o.y, h.id);
  };
  const setMoving = m => {
    release(false);
    moving = m;
    chosen = null;
    outline(null);
    if (!look) { look = document.createElement('style'); look.textContent = '*{cursor:grab!important;touch-action:none!important;-webkit-user-select:none!important;user-select:none!important}ht-edit,ht-edit *{cursor:text!important;-webkit-user-select:text!important;user-select:text!important}'; }
    if (m) document.documentElement.append(look); else look.remove();
  };
  let grabs = 0;
  addEventListener('pointerdown', e => {
    if (!moving) return;
    e.stopImmediatePropagation();
    endEdit();
    dragged = false;
    if (e.button !== 0 || !e.isPrimary) return;
    const el = grab(e);
    chosen = el;
    outline(el);
    if (el) {
      held = { el, o: offset(el), id: cfg.id + '-' + (++grabs), sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, scrollX, scrollY };
      frame = requestAnimationFrame(step);
    }
  }, true);
  addEventListener('pointermove', e => { if (held) { held.cx = e.clientX; held.cy = e.clientY; held.shift = e.shiftKey; } if (moving) e.stopImmediatePropagation(); }, true);
  addEventListener('pointerup', e => {
    if (!moving) return;
    e.stopImmediatePropagation();
    if (held) { held.cx = e.clientX; held.cy = e.clientY; cancelAnimationFrame(frame); step(); }
    release(true);
  }, true);
  addEventListener('pointercancel', () => release(false), true);
  for (const t of ['mousedown', 'mouseup', 'dragstart']) addEventListener(t, e => {
    if (!moving) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (t === 'mousedown') window.focus();
  }, true);
  addEventListener('mouseover', e => { if (moving) { e.stopImmediatePropagation(); if (!held && !edit) outline(grab(e)); } }, true);
  addEventListener('click', e => {
    if (!moving) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const el = source(e);
    if (dragged || !el || !e.isTrusted) return;
    send('pick', { at: +el.dataset.htSrc, soft: true });
    if (el.localName !== 'img' && e.detail < 2) colors(el, e, false);
  }, true);
  addEventListener('keydown', e => {
    if (!moving || edit) return;
    if (e.key === 'Escape') { release(false); return; }
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k || !chosen || moving !== 'free' || held) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const o = offset(chosen), n = e.shiftKey ? 10 : 1;
    place(chosen, o.rel, o.x + k[0] * n, o.y + k[1] * n, cfg.id + '-k' + grabs);
  }, true);

  /* A navegação trocaria a página editada por outra: âncoras rolam, links externos abrem em nova aba. */
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    const href = a.getAttribute('href').trim();
    /* Espera um instante: pode ser o começo de dois cliques para editar o texto do link. */
    const soon = go => { e.preventDefault(); clearTimeout(opening); if (e.detail < 2) opening = setTimeout(go, e.detail ? 280 : 0); };
    if (href[0] === '#') {
      soon(() => {
        let id = href.slice(1);
        try { id = decodeURIComponent(id); } catch (x) { /* usa como está */ }
        const to = document.getElementById(id);
        if (to) to.scrollIntoView({ behavior: 'smooth' });
        else if (!id || id === 'top') scrollTo({ top: 0, behavior: 'smooth' });
      });
    } else if (/^(https?:)?\/\//i.test(href)) {
      soon(() => {
        const out = document.createElement('a');
        out.href = a.href;
        out.target = '_blank';
        out.rel = 'noopener';
        out.click();
      });
    }
    else if (!/^(javascript|mailto|tel|blob|data):/i.test(href)) { e.preventDefault(); log('warn', ['Link para outro arquivo não abre no resultado: ' + href]); }
  });
  addEventListener('submit', e => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    log('log', ['Formulário enviado:', Object.fromEntries(new FormData(e.target))]);
  });

  addEventListener('scroll', () => send('scroll', { x: scrollX, y: scrollY }), { passive: true });
  addEventListener('DOMContentLoaded', () => {
    send('ready');
    if (cfg.y || cfg.x) {
      const go = () => scrollTo({ left: cfg.x, top: cfg.y, behavior: 'instant' });
      go();
      addEventListener('load', go, { once: true });
    }
  });

  /* Inspeção */
  let box;
  const outline = el => {
    if (!box) {
      box = document.createElement('div');
      box.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:2px solid #ff4f00;background:#ff4f0022';
    }
    if (!el) { box.remove(); return; }
    const r = el.getBoundingClientRect();
    document.documentElement.append(box);
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  };
  const hit = e => e.target.closest && e.target.closest('[data-ht-src]');
  if (cfg.inspect) {
    addEventListener('mouseover', e => outline(edit ? null : hit(e)), true);
    addEventListener('scroll', () => outline(null), true);
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) addEventListener(t, e => e.stopImmediatePropagation(), true);
    addEventListener('click', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = hit(e);
      if (el) { outline(el); send('pick', { at: +el.dataset.htSrc }); if (el.localName !== 'img') colors(el, e, false); }
    }, true);
    document.documentElement.style.cursor = 'crosshair';
  } else {
    /* Clique normal: mostra o código e deixa a página reagir. */
    let hide;
    addEventListener('click', e => {
      const el = e.isTrusted && hit(e);
      if (!el) return;
      send('pick', { at: +el.dataset.htSrc, soft: true });
      if (el.localName !== 'img' && e.detail < 2) colors(el, e, false);
      outline(el);
      clearTimeout(hide);
      hide = setTimeout(() => outline(null), 900);
    }, true);
  }
  addEventListener('message', e => {
    if (e.source !== parent || !e.data) return;
    if (e.data.type === 'edit-ok' && asked) { endEdit(); startEdit(); }
    if (e.data.type === 'moving') setMoving(e.data.mode);
    if (e.data.type === 'paint' && targets[e.data.index]) {
      const { index, mode, name, color, important } = e.data, el = targets[index];
      if (mode === 'attr') el.setAttribute(name, color);
      else el.style.setProperty(name, color, important ? 'important' : '');
    }
    if (e.data.type === 'shift') for (const el of document.querySelectorAll('[data-ht-src]')) if (+el.dataset.htSrc > e.data.after) el.dataset.htSrc = +el.dataset.htSrc + e.data.by;
    if (e.data.type === 'mark' && !edit && !moving) {
      const el = document.querySelector('[data-ht-src="' + e.data.at + '"]');
      if (el && document.body && document.body.contains(el)) { el.scrollIntoView({ block: 'nearest' }); requestAnimationFrame(() => requestAnimationFrame(() => outline(el))); }
      else outline(null);
    }
    if (e.data.type === 'eval') {
      try { log('log', ['←', (0, eval)(e.data.code)]); } catch (x) { log('error', [x.name + ': ' + x.message]); }
    }
  });
  if (cfg.move) setMoving(cfg.move);
}
const bridgeScript = cfg => '<script>(' + previewBridge.toString().replace(/\s*\n\s*/g, ' ') + ')(' + JSON.stringify(cfg) + ')</' + 'script>';

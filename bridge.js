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

  /* A navegação trocaria a página editada por outra: âncoras rolam, links externos abrem em nova aba. */
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    const href = a.getAttribute('href').trim();
    if (href[0] === '#') {
      e.preventDefault();
      let id = href.slice(1);
      try { id = decodeURIComponent(id); } catch (x) { /* usa como está */ }
      const to = document.getElementById(id);
      if (to) to.scrollIntoView({ behavior: 'smooth' });
      else if (!id || id === 'top') scrollTo({ top: 0, behavior: 'smooth' });
    } else if (/^(https?:)?\/\//i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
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
    addEventListener('mouseover', e => outline(hit(e)), true);
    addEventListener('scroll', () => outline(null), true);
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) addEventListener(t, e => e.stopImmediatePropagation(), true);
    addEventListener('click', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = hit(e);
      if (el) { outline(el); send('pick', { at: +el.dataset.htSrc }); }
    }, true);
    document.documentElement.style.cursor = 'crosshair';
  } else {
    /* Clique normal: mostra o código e deixa a página reagir. */
    let hide;
    addEventListener('click', e => {
      const el = e.isTrusted && hit(e);
      if (!el) return;
      send('pick', { at: +el.dataset.htSrc, soft: true });
      outline(el);
      clearTimeout(hide);
      hide = setTimeout(() => outline(null), 900);
    }, true);
  }
  addEventListener('message', e => {
    if (e.source !== parent || !e.data) return;
    if (e.data.type === 'mark') {
      const el = document.querySelector('[data-ht-src="' + e.data.at + '"]');
      if (el && document.body && document.body.contains(el)) { el.scrollIntoView({ block: 'nearest' }); requestAnimationFrame(() => requestAnimationFrame(() => outline(el))); }
      else outline(null);
    }
    if (e.data.type === 'eval') {
      try { log('log', ['←', (0, eval)(e.data.code)]); } catch (x) { log('error', [x.name + ': ' + x.message]); }
    }
  });
}
const bridgeScript = cfg => '<script>(' + previewBridge.toString().replace(/\s*\n\s*/g, ' ') + ')(' + JSON.stringify(cfg) + ')</' + 'script>';

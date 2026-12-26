// Leitura leve do HTML: posições das tags (inspeção, injeção) e tags mal fechadas (avisos).
const HTMLSource = (() => {
  const RAW = /^(script|style|textarea|title|iframe|noembed|xmp)$/;
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
  const OPTIONAL = /^(html|head|body|p|li|dt|dd|tr|td|th|thead|tbody|tfoot|colgroup|caption|option|optgroup|rt|rp)$/;

  function scan(src) {
    const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][^\s\/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
    const tags = [];
    let m;
    while ((m = re.exec(src))) {
      if (!m[2]) continue;
      const name = m[2].toLowerCase(), start = m.index;
      tags.push({ name, close: !!m[1], start, nameEnd: start + 1 + m[1].length + m[2].length, end: re.lastIndex, self: /\/$/.test(m[3]) });
      if (!m[1] && RAW.test(name)) {
        const end = new RegExp('</' + name + '(?=[\\s/>])', 'ig');
        end.lastIndex = re.lastIndex;
        const e = end.exec(src);
        re.lastIndex = e ? e.index : src.length;
        if (!e) break;
      }
    }
    return tags;
  }

  function problems(src) {
    const out = [], stack = [];
    for (const t of scan(src)) {
      if (VOID.test(t.name) || (t.self && !t.close)) continue;
      if (!t.close) { stack.push(t); continue; }
      let i = stack.length - 1;
      while (i >= 0 && stack[i].name !== t.name) i--;
      if (i < 0) { if (!OPTIONAL.test(t.name)) out.push({ at: t.start, text: `</${t.name}> sem abertura` }); continue; }
      for (const u of stack.splice(i).slice(1)) if (!OPTIONAL.test(u.name)) out.push({ at: u.start, text: `<${u.name}> não foi fechada` });
    }
    for (const u of stack) if (!OPTIONAL.test(u.name)) out.push({ at: u.start, text: `<${u.name}> não foi fechada` });
    return out.sort((a, b) => a.at - b.at);
  }

  // Monta o documento executado. Nada aqui acrescenta quebras de linha: os números de linha dos erros continuam certos.
  function build(src, script) {
    const tags = scan(src), find = n => tags.find(t => t.name === n && !t.close);
    const doctype = /^(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(src);
    const host = find('head') || find('html');
    const at = host ? host.end : doctype ? doctype[0].length : 0;
    const cuts = [[at, script]];
    for (const t of tags) if (!t.close) cuts.push([t.nameEnd, ` data-ht-src="${t.start}"`]);
    cuts.sort((a, b) => a[0] - b[0]);
    let out = '', last = 0;
    for (const [i, text] of cuts) { out += src.slice(last, i) + text; last = i; }
    return out + src.slice(last);
  }

  // Elementos com início e fim, na ordem do código.
  function elements(src) {
    const out = [], stack = [];
    const shut = (u, a, b) => { u.closeStart = a; u.closeEnd = b; };
    for (const t of scan(src)) {
      if (t.close) {
        const i = stack.findLastIndex(u => u.name === t.name);
        if (i >= 0) stack.splice(i).forEach((u, k) => shut(u, t.start, k ? t.start : t.end));
      } else {
        out.push(t);
        if (t.self || VOID.test(t.name)) shut(t, t.end, t.end); else stack.push(t);
      }
    }
    for (const u of stack) shut(u, src.length, src.length);
    return out;
  }

  // Lugar mais próximo de "at" onde cabe uma <img>: dentro do body, fora de tags, textos, scripts e SVG.
  const BOX = /^(html|body|div|section|main|header|footer|article|aside|nav|figure|form|td|th|li)$/;
  function imagePoint(src, at) {
    const els = elements(src), get = n => els.find(e => e.name === n), body = get('body'), head = get('head'), html = get('html');
    const doctype = /^(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i.exec(src);
    const lo = body ? body.end : head ? head.closeEnd : html ? html.end : doctype ? doctype[0].length : 0;
    at = Math.min(Math.max(at, lo), (body || html)?.closeStart ?? src.length);
    for (const e of els) {
      if (e.start >= at || e.closeEnd <= at) continue;
      if (!BOX.test(e.name)) { at = e.closeEnd; break; }
      at = Math.min(Math.max(at, e.end), e.closeStart);
    }
    for (const m of src.matchAll(/<!--[\s\S]*?-->/g)) if (m.index < at && at < m.index + m[0].length) at = m.index + m[0].length;
    return at;
  }

  // Trechos de texto que são filhos diretos do elemento que começa em "at": [[início, fim], ...]
  function textGaps(src, at) {
    const els = elements(src), e = els.find(e => e.start === at), out = [];
    if (!e) return out;
    let pos = e.end;
    const add = (a, b) => {
      for (const m of src.slice(a, b).matchAll(/<!--[\s\S]*?(?:-->|$)/g)) { out.push([pos, a + m.index]); pos = a + m.index + m[0].length; }
      out.push([pos, b]);
    };
    for (const c of els) if (c.start >= pos && c.start < e.closeStart) { add(pos, c.start); pos = c.closeEnd; }
    if (pos < e.closeStart) add(pos, e.closeStart);
    return out.filter(([a, b]) => a < b);
  }

  // Divide o texto do código em unidades: um caractere, uma entidade (&copy;) ou um grupo de espaços.
  const decoder = document.createElement('textarea');
  const units = (raw, pre) => (raw.match(pre ? /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);?|[\s\S]/gi : /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);?|[ \t\n\f\r]+|[\s\S]/gi) || []).map(r => {
    if (!pre && /^[ \t\n\f\r]/.test(r)) return { raw: r, text: ' ' };
    if (r[0] !== '&' || r.length < 2) return { raw: r, text: r };
    decoder.innerHTML = r;
    return { raw: r, text: decoder.value };
  });
  const plain = (raw, pre) => units(raw, pre).map(u => u.text).join('');
  const escape = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');

  // Menor troca que faz "raw" valer "text": preserva entidades e quebras de linha fora do que mudou.
  function patch(raw, text, pre) {
    const u = units(raw, pre);
    let a = 0, i = 0, b = u.length, j = text.length, from = 0, to = raw.length;
    while (a < b && text.startsWith(u[a].text, i)) { i += u[a].text.length; from += u[a++].raw.length; }
    while (b > a && j - u[b - 1].text.length >= i && text.endsWith(u[b - 1].text, j)) { j -= u[--b].text.length; to -= u[b].raw.length; }
    return { from, to, text: escape(text.slice(i, j)) };
  }

  // Troca que põe uma cor na tag que começa em "at": no atributo (SVG) ou no style="" dela.
  function paint(src, at, { mode, name, important }, color) {
    const tag = scan(src).find(t => t.start === at);
    if (!tag) return null;
    const re = /([^\s=\/>"']+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g, want = mode === 'attr' ? name : 'style';
    re.lastIndex = tag.nameEnd;
    let m, found = null;
    while (!found && (m = re.exec(src)) && m.index < tag.end - 1) if (m[1].toLowerCase() === want) found = m;
    const value = color + (important ? ' !important' : '');
    if (!found) {
      const end = tag.nameEnd + src.slice(tag.nameEnd, tag.end).replace(/\s*\/?>$/, '').length;
      return { from: end, to: end, text: mode === 'attr' ? ` ${name}="${color}"` : ` style="${name}: ${value}"` };
    }
    const from = found.index, to = from + found[0].length;
    if (mode === 'attr') return { from, to, text: `${found[1]}="${color}"` };
    const quoted = /^["']/.test(found[2] || ''), q = quoted ? found[2][0] : '"';
    let css = quoted ? found[2].slice(1, -1) : found[2] || '';
    const names = name === 'background-color' ? 'background(?:-color)?' : name;
    const all = [...css.matchAll(new RegExp(`((?:^|;)\\s*(${names})\\s*:\\s*)((?:\\([^)]*\\)|[^;(])*)`, 'gi'))].filter(d => d[2].toLowerCase() === name || !/url\(/i.test(d[3]));
    const d = all.at(-1);
    if (d) { const a = d.index + d[1].length; css = css.slice(0, a) + value + css.slice(a + d[3].trimEnd().length); }
    else css = (css.trim() ? css.trim().replace(/;?$/, '; ') : '') + `${name}: ${value}`;
    return { from, to, text: `${found[1]}=${q}${css}${q}` };
  }

  // Leva o elemento em "at" para antes, depois ou dentro ("in") do elemento em "ref", com a linha e o recuo certos.
  // Devolve as duas trocas a fazer no código e a posição nova, ou null se alguma tag não estiver bem fechada.
  function move(src, at, ref, where) {
    const els = elements(src), e = els.find(x => x.start === at), r = els.find(x => x.start === ref);
    const closed = x => VOID.test(x.name) || x.self || src.slice(x.closeStart, x.closeEnd).toLowerCase().startsWith('</' + x.name);
    if (!e || !r || !closed(e) || !closed(r) || (r.start >= e.start && r.start < e.closeEnd)) return null;
    const blank = s => /^[ \t]*$/.test(s), lineStart = i => src.lastIndexOf('\n', i - 1) + 1, lineEnd = i => { const n = src.indexOf('\n', i); return n < 0 ? src.length : n; };
    const from = lineStart(e.start), pad = src.slice(from, e.start), to = lineEnd(e.closeEnd);
    const alone = blank(pad) && blank(src.slice(e.closeEnd, to));
    const cut = alone ? [from, Math.min(to + 1, src.length)] : [e.start, e.closeEnd];
    const refPad = /^[ \t]*/.exec(src.slice(lineStart(r.start)))[0], newPad = where === 'in' ? refPad + '  ' : refPad;
    let body = src.slice(e.start, e.closeEnd), p, before = '', after = '';
    if (alone && !/<(pre|textarea|script|style)\b/i.test(body)) body = body.split('\n').map((l, i) => i && l.startsWith(pad) ? newPad + l.slice(pad.length) : l).join('\n');
    if (where === 'before') { p = r.start; if (alone && blank(src.slice(lineStart(p), p))) after = '\n' + refPad; }
    else if (where === 'after') { p = r.closeEnd; if (alone && blank(src.slice(p, lineEnd(p)))) before = '\n' + refPad; }
    else {
      p = r.closeStart;
      if (alone && blank(src.slice(lineStart(p), p)) && lineStart(p) > r.start) { p = lineStart(p); before = newPad; after = '\n'; }
    }
    if (p > cut[0] && p < cut[1]) return null;
    const put = { from: p, to: p, text: before + body + after }, drop = { from: cut[0], to: cut[1], text: '' };
    return { edits: p >= cut[1] ? [put, drop] : [drop, put], at: p + before.length - (p >= cut[1] ? cut[1] - cut[0] : 0) };
  }

  return { scan, problems, build, elements, imagePoint, textGaps, plain, patch, paint, move };
})();

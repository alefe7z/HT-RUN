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

  return { scan, problems, build, elements, imagePoint };
})();

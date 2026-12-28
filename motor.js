// Motor de pedidos: lê uma frase em português e muda o código. Roda todo no navegador, sem internet nem IA,
// então entende só o que está nas listas abaixo.
const Motor = (() => {
  const H = HTMLSource;
  const bare = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* ---------- Vocabulário ---------- */
  const enter = (x, y) => `from { opacity: 0; transform: translate(${x}, ${y}); }`;
  const COME = '(desliz|entr|vir|vem|venh|surg|aparec|cheg)';
  // [palavras, nome, quadros, segundos, repete, curva]
  const MOVES = [
    [RegExp(COME + '.*esquerda'), 'da-esquerda', enter('-80px', '0'), 0.8, false, 'ease-out'],
    [RegExp(COME + '.*direita'), 'da-direita', enter('80px', '0'), 0.8, false, 'ease-out'],
    [RegExp(COME + '.*(de cima|do alto|do topo)|\\bcai'), 'de-cima', enter('0', '-60px'), 0.8, false, 'ease-out'],
    [RegExp('desliz|' + COME + '.*baixo|\\bsub(ir|a|am|indo)\\b|\\bsobem?\\b'), 'de-baixo', enter('0', '60px'), 0.8, false, 'ease-out'],
    [/\bpul(a|e|o|ar|ando|em|am)\b|\bquic/, 'pular', '0%, 100% { transform: translateY(0); } 50% { transform: translateY(-22px); }', 0.9, true, 'ease-in-out'],
    [/flutu|\bvo(a|e|ar|ando)\b|levit/, 'flutuar', '0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); }', 3, true, 'ease-in-out'],
    [/\bgir|\brod(a|e|ar|ando|em)\b/, 'girar', 'to { transform: rotate(360deg); }', 3, true, 'linear'],
    [/\bpuls|\bbat(er|endo)\b/, 'pulsar', '0%, 100% { transform: scale(1); } 50% { transform: scale(1.07); }', 1.4, true, 'ease-in-out'],
    [/\btrem(a|e|er|endo|am)\b|sacud|vibr/, 'tremer', '0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); }', 0.4, true, 'linear'],
    [/balanc/, 'balancar', '0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); }', 2, true, 'ease-in-out'],
    [/\bpisc/, 'piscar', '50% { opacity: 0.25; }', 1.6, true, 'ease-in-out'],
    [/\bcresc|\bcresca|zoom/, 'crescer', 'from { opacity: 0; transform: scale(0.6); }', 0.7, false, 'ease-out'],
    [/aparec|\bsurg|fade|\bentr(a|e|ar|ando|em)\b|\banim/, 'aparecer', 'from { opacity: 0; }', 1.2, false, 'ease-out']
  ];
  const GROW = [null, 'aumentar', 'to { transform: scale(1.12); }', 0.25, false, 'ease-out'];
  const TARGETS = [
    [/\btitulos?\b/, 'h1', 'h2', 'h3'], [/\bsubtitulos?\b/, 'h2', 'h3'], [/\bbot(ao|oes)\b/, 'button'], [/\b(imagem|imagens|fotos?|desenhos?|logo|figuras?)\b/, 'img,svg'],
    [/\b(paragrafos?|textos?)\b/, 'p'], [/\bmenu\b/, 'nav'], [/\blinks?\b/, 'a'], [/\blistas?\b/, 'ul,ol'], [/\brodape\b/, 'footer'], [/\bcabecalho\b/, 'header'], [/\b(pagina|tudo|site|tela)\b/, 'body']
  ];
  const COLORS = [
    [/vermelh/, '#d62828', '#ff8a80', '#8b1a1a'], [/\bazu(l|is)/, '#1d5fd1', '#9cc9ff', '#0b2a5b'], [/\bverde/, '#2a8f4a', '#a5e0b4', '#14502a'],
    [/amarel/, '#ffd21f', '#fff2a8', '#b38f00'], [/laranja/, '#f77f00', '#ffc78a', '#b35400'], [/rox[oa]|violeta/, '#7b2cbf', '#d3b0f5', '#3f1168'],
    [/\brosa/, '#ff5c9a', '#ffd0e2', '#b81f5f'], [/pret[oa]/, '#000000', '#333333', '#000000'], [/branc[oa]/, '#ffffff', '#ffffff', '#f0f0f0'],
    [/cinza/, '#808080', '#d9d9d9', '#404040'], [/marro[mn]/, '#6f4518', '#b08968', '#432818'], [/bege/, '#f0e2c8', '#faf3e3', '#d4bf98'],
    [/dourad/, '#d4a017', '#f3d878', '#94700f'], [/turquesa|ciano/, '#17b8be', '#a4ecee', '#0b6e72']
  ];
  const OFF = /\b(tir|remov|apag|exclu|delet|pare\b|parar\b|sem\b)/;
  const SPEAK = 'Entendo animações, cores, tamanho, texto, alinhamento, sombra, cantos, negrito, adicionar e remover.';

  function color(t) {
    const hex = /#(?:[\da-f]{6}|[\da-f]{3})\b/.exec(t);
    if (hex) return hex[0];
    const c = COLORS.find(c => c[0].test(t));
    return c && c[/\bclar/.test(t) ? 2 : /escur/.test(t) ? 3 : 1];
  }
  const trigger = t => /mouse|\bcursor/.test(t) ? 'passar' : /\bcli(c|que)/.test(t) ? 'clicar' : /\brol(ar|a|ag|ando)|scroll/.test(t) ? 'rolar' : '';
  const bigger = t => /\bmaior|\baument|\bgrande/.test(t) ? 1.25 : /\bmenor|\bdiminu|\breduz|\bpequen/.test(t) ? 0.8 : 0;
  const ADD = /\b(adicion|acrescent|coloqu|coloc|cri[ea]|insir|inser|ponh|pon)\w*\s+(?:mais\s+)?uma?\s+(?:novo\s+|nova\s+)?(titulo|subtitulo|botao|paragrafo|texto|link|lista|linha)\b/;

  // O que a frase pede, sem ainda olhar para a página. null: não entendi.
  function action(t) {
    // "sem parar" é repetir, não retirar.
    t = t.replace(/\bsem parar\b/g, 'sempre');
    const off = OFF.test(t), when = trigger(t), not = /\bnao\b/.test(t);
    if (ADD.test(t)) return { kind: 'add', what: ADD.exec(t)[2] };
    if (/\banim/.test(t) && (off || not) || (not && MOVES.some(m => m[0].test(t)))) return { kind: 'still' };
    if (not) return null;
    if (!off) {
      const move = when && bigger(t) > 1 ? GROW : MOVES.find(m => m[0].test(t));
      if (move && !(bigger(t) && !when && move[1] === 'aparecer')) return { kind: 'move', move, when };
    }
    if (when) return null;
    const c = color(t);
    if (/sombra/.test(t)) return { kind: 'shadow', off };
    if (/redond|\bcantos?\b/.test(t)) return { kind: 'style', name: 'border-radius', value: off ? '0' : '16px', say: 'Cantos' };
    if (/negrito/.test(t)) return { kind: 'style', name: 'font-weight', value: off ? '400' : '700', say: 'Negrito' };
    if (/italico/.test(t)) return { kind: 'style', name: 'font-style', value: off ? 'normal' : 'italic', say: 'Itálico' };
    if (/sublinh/.test(t)) return { kind: 'style', name: 'text-decoration', value: off ? 'none' : 'underline', say: 'Sublinhado' };
    if (/maiuscul/.test(t)) return { kind: 'style', name: 'text-transform', value: off ? 'none' : 'uppercase', say: 'Maiúsculas' };
    if (c && !off) return { kind: 'color', value: c, back: /\bfundo/.test(t), text: /\b(texto|letras?|fonte)\b/.test(t) };
    if (/\bfundo/.test(t) && off) return { kind: 'color', value: 'transparent', back: true };
    if (/centr|\bmeio\b/.test(t)) return { kind: 'center' };
    if (bigger(t)) return { kind: 'size', by: bigger(t) };
    if (/\b(escond|ocult)/.test(t)) return { kind: 'style', name: 'display', value: 'none', say: 'Escondido:' };
    if (/\b(tir|remov|apag|exclu|delet)/.test(t)) return { kind: 'remove' };
    return null;
  }

  /* ---------- Mudança no código ---------- */
  function run(code, request, at) {
    const extras = new Map(), chain = new Map(), says = [];
    let script = '';
    const swap = (from, to, text) => { code = code.slice(0, from) + text + code.slice(to); if (at !== null && from < at) at += text.length - (to - from); };
    const fresh = start => H.elements(code).find(e => e.start === start);
    const css = (start, name, value) => { const c = H.paint(code, start, { mode: 'style', name }, value); if (c) swap(c.from, c.to, c.text); };
    // A tag de abertura lida de verdade pelo navegador, para consultar atributos.
    const read = start => { const e = fresh(start), d = new DOMParser().parseFromString('<template>' + code.slice(e.start, e.end) + '</template>', 'text/html'); return d.querySelector('template').content.firstElementChild; };
    const classes = (start, change) => {
      const el = read(start), had = el ? [...el.classList] : [], now = change(had);
      if (now.join(' ') === had.join(' ')) return;
      const c = H.paint(code, start, { mode: 'attr', name: 'class' }, now.join(' '));
      if (c) swap(c.from, c.to, c.text);
    };
    const still = start => {
      classes(start, list => list.filter(c => !/^ao-(passar|clicar|rolar)-/.test(c)));
      if (read(start)?.style.animation) css(start, 'animation', 'none');
    };

    function find(t, act) {
      const els = H.elements(code), chosen = at === null ? [] : els.filter(e => e.start === at);
      let words = TARGETS.filter(w => w[0].test(t));
      if (words.length > 1) words = words.filter(w => w.at(-1) !== 'body');
      if (words.length > 1) words = words.filter(w => w[1] !== 'p' || /paragrafo/.test(t));
      if (/\b(este|esse|esta|essa|isso|isto|aqui|selecionad[oa])\b/.test(t) && chosen.length) return chosen;
      // "texto" sozinho com cor ou negrito quer dizer as letras do item clicado.
      if (chosen.length && words.length === 1 && words[0][1] === 'p' && !/paragrafo/.test(t)) words = [];
      if (!words.length) {
        if (chosen.length) return chosen;
        return (/^(move|still)$/.test(act.kind) && /\banim/.test(t)) || (act.kind === 'color' && act.back) ? els.filter(e => e.name === 'body') : [];
      }
      if (act.when && words.length > 1) throw new Error('A animação toca no próprio item, não em outro. Peça, por exemplo: a imagem gira ao clicar.');
      const list = words.flatMap(([, ...names]) => {
        for (const n of names) { const hit = els.filter(e => n.split(',').includes(e.name)); if (hit.length) return hit; }
        return [];
      });
      const nth = /\bprimeir[oa]\b/.test(t) ? 0 : /(?<!\d\s*)\bsegund[oa]\b/.test(t) ? 1 : /\bterceir[oa]\b/.test(t) ? 2 : /\bultim[oa]\b/.test(t) ? -1 : null;
      return nth === null ? list : [list.at(nth)].filter(Boolean);
    }

    function move(list, { move: [, name, frames, base, repeat, ease], when }, t) {
      const s = /(\d+(?:[.,]\d+)?)\s*(?:s\b|seg)/.exec(t);
      const loop = when === 'clicar' ? /sempre|infinit|sem parar/.test(t) : /sempre|infinit|sem parar|loop|repet/.test(t) || (repeat && !/uma vez/.test(t));
      const time = +(s ? Math.min(60, Math.max(0.1, parseFloat(s[1].replace(',', '.')))) : base * (/lent|devagar|calm/.test(t) ? 2 : /rapid|veloz|depressa/.test(t) ? 0.5 : 1)).toFixed(2);
      let value = `${name} ${time}s ${ease}${loop ? ' infinite' : ' both'}`;
      // Duas animações na mesma frase e no mesmo item: a segunda começa quando a primeira termina.
      const who = list.map(e => e.name + H.elements(code).filter(x => x.start < e.start).length).join(), prev = chain.get(who);
      if (!when) {
        if (prev) value = `${prev.value}, ${name} ${time}s ${ease} ${prev.end}s${loop ? ' infinite' : ' forwards'}`;
        chain.set(who, { value, end: +((prev?.end || 0) + (loop ? 0 : time)).toFixed(2) });
      }
      extras.set(`@keyframes ${name} {`, `@keyframes ${name} { ${frames} }`);
      const cls = when && `ao-${when}-${name}-${String(time).replace('.', '-')}s${loop ? '-sempre' : ''}`;
      if (when) {
        const on = when === 'passar' ? ':hover' : when === 'clicar' ? '.tocando' : '';
        extras.set(`.${cls}${on} {`, `.${cls}${on} { animation: ${value}${when === 'rolar' ? '; animation-play-state: paused' : ''}; }`);
        if (when === 'rolar') extras.set(`.${cls}.visivel {`, `.${cls}.visivel { animation-play-state: running; }`);
        script = when === 'passar' ? script : script + when;
      }
      for (const e of [...list].reverse()) {
        still(e.start);
        if (when) { if (read(e.start)?.style.animation) dropAnimation(e.start); classes(e.start, l => [...l, cls]); }
        else css(e.start, 'animation', value);
        if (/^(a|span|b|strong|i|em|small|label)$/.test(e.name)) css(e.start, 'display', 'inline-block');
      }
      return `Animação "${name.replace(/-/g, ' ')}"${when ? { passar: ' ao passar o mouse', clicar: ' ao clicar', rolar: ' ao rolar' }[when] : ''} em`;
    }
    // Estilo na tag ganharia da regra do CSS: sai a animação de lá.
    function dropAnimation(start) {
      const e = fresh(start), tag = code.slice(e.start, e.end), now = tag.replace(/((?:style\s*=\s*["']|;)\s*)animation\s*:[^;"']*;?\s*/i, '$1').replace(/\sstyle\s*=\s*(["'])\s*\1/i, '');
      swap(e.start, e.end, now);
    }

    function add(what, t, original) {
      const said = /["“”']([^"“”']+)["“”']/.exec(original) || /(?:escrito|chamad[oa]|dizendo|com o texto)\s+(.+)$/i.exec(original);
      const text = H.patch('', (said ? said[1].trim() : { botao: 'Novo botão', link: 'Novo link', titulo: 'Novo título', subtitulo: 'Novo subtítulo' }[what] || 'Novo texto'), false).text;
      const html = { titulo: `<h1>${text}</h1>`, subtitulo: `<h2>${text}</h2>`, botao: `<button>${text}</button>`, link: `<a href="#">${text}</a>`, lista: `<ul><li>${said ? text : 'Primeiro item'}</li><li>Segundo item</li></ul>`, linha: '<hr>' }[what] || `<p>${text}</p>`;
      const e = at === null ? null : fresh(at), body = H.elements(code).find(x => x.name === 'body');
      let i = H.imagePoint(code, e ? e.end : body ? body.closeStart : code.length);
      const start = code.lastIndexOf('\n', i - 1) + 1, blank = /^[ \t]*$/.test(code.slice(start, i)), pad = /^[ \t]*/.exec(code.slice(start))[0];
      if (blank && i === body?.closeStart) swap(start, start, `${pad}  ${html}\n`);
      else if (blank) swap(i, i, `${html}\n${pad}`);
      else swap(i, i, `\n${pad}${html}`);
      return `Adicionado: <${/^<(\w+)/.exec(html)[1]}>`;
    }

    function setText(t, original) {
      const m = /^(.*?)\b(?:para|por|:)\s*(["“]?)(.+?)["”]?\s*$/i.exec(original);
      if (!m || !/\b(mud|troqu|troc|alter|substitu|escrev|coloqu)/.test(bare(m[1]))) return false;
      if (!m[2] && action(bare(m[3]))) return false;
      const list = find(bare(m[1]), { kind: 'text' });
      if (!list.length) throw new Error('Não achei esse item na página. Clique nele no resultado e peça de novo.');
      if (list.length > 1) throw new Error(`Há ${list.length} itens assim. Clique no que você quer mudar e escreva: mude este texto para "${m[3]}".`);
      const e = list[0];
      if (H.elements(code).some(x => x.start > e.start && x.start < e.closeStart) || e.closeStart === e.closeEnd) throw new Error('Esse item tem outros dentro dele. Clique direto no texto que quer mudar.');
      const raw = code.slice(e.end, e.closeStart), p = H.patch(raw, m[3], false);
      swap(e.end + p.from, e.end + p.to, p.text);
      says.push(`Texto de <${e.name}> mudado`);
      return true;
    }

    function perform(act, t, original) {
      if (act.kind === 'add') return says.push(add(act.what, t, original));
      const list = find(t, act), names = [...new Set(list.map(e => `<${e.name}>`))].join(', ');
      if (!list.length) throw new Error('Não achei esse item na página. Clique nele no resultado e peça de novo.');
      let say;
      if (act.kind === 'move') say = move(list, act, t);
      else for (const e of [...list].reverse()) {
        const picture = /^(img|svg)$/.test(e.name), words = /^(h\d|p|a|span|b|strong|em|li)$/.test(e.name);
        if (act.kind === 'still') { still(e.start); css(e.start, 'animation', 'none'); say = 'Animação retirada de'; }
        if (act.kind === 'style') { css(e.start, act.name, act.value); say = `${act.say} em`.replace(': em', ' em'); }
        if (act.kind === 'shadow') { css(e.start, words ? 'text-shadow' : picture ? 'filter' : 'box-shadow', act.off ? 'none' : words ? '0 3px 8px #0006' : picture ? 'drop-shadow(0 8px 14px #0006)' : '0 8px 20px #0005'); say = act.off ? 'Sombra retirada de' : 'Sombra em'; }
        if (act.kind === 'color') { css(e.start, act.back || (!act.text && !words) ? 'background' : 'color', act.value); say = 'Cor mudada em'; }
        if (act.kind === 'size') { const now = parseFloat(read(e.start)?.style.zoom) || 1; css(e.start, 'zoom', String(+(now * act.by).toFixed(2))); say = 'Tamanho mudado em'; }
        if (act.kind === 'center') { if (picture || /^(button|a)$/.test(e.name)) { css(e.start, 'display', 'block'); css(e.start, 'width', 'fit-content'); css(e.start, 'margin-inline', 'auto'); } else css(e.start, 'text-align', 'center'); say = 'Centralizado em'; }
        if (act.kind === 'remove') {
          if (e.name === 'body') throw new Error('Para começar do zero, use Novo.');
          const x = fresh(e.start), a = code.lastIndexOf('\n', x.start - 1) + 1, n = code.indexOf('\n', x.closeEnd), b = n < 0 ? code.length : n + 1;
          const alone = !code.slice(a, x.start).trim() && !code.slice(x.closeEnd, b).trim();
          swap(alone ? a : x.start, alone ? b : x.closeEnd, ''); say = 'Removido:';
        }
      }
      says.push(`${say} ${names}`);
    }

    /* A frase pode ter vários pedidos: "título vermelho e botão pulsando". Um pedaço sem ação junta-se ao seguinte. */
    if (!setText(bare(request), request)) {
      const quoted = /["“”]/.test(request) || ADD.test(bare(request));
      const parts = quoted ? [request] : request.split(/\s*[,;.]\s+|\s+e\s+|\s+com\s+(?=(?:[ao]s?\s+)?(?:letra|texto|fundo|sombra|canto))/i).filter(Boolean);
      let pending = '', subject = '';
      for (const part of parts) {
        const original = pending ? pending + ' ' + part : part, t = bare(original), act = action(t);
        // "o título aparece e depois treme": sem dizer outro item, continua no mesmo.
        const named = TARGETS.map(w => w[0].exec(t)?.[0]).filter(n => n && !/^(textos?)$/.test(n)).join(' ');
        if (named) subject = named;
        if (act) { perform(act, named || !subject ? t : subject + ' ' + t, original); pending = ''; } else pending = original;
      }
      if (!says.length) throw new Error('Não entendi esse pedido. ' + SPEAK);
      if (pending) says.push(`Não entendi: "${pending}"`);
    }

    finish();
    return { code, summary: says.join('. ') };

    // Regras e scripts que as animações usam, num bloco só, no fim do head e do body.
    function finish() {
      const rules = [...extras].filter(([k]) => !code.includes(k)).map(([, v]) => `    ${v}\n`).join('');
      if (rules) {
        const open = /<style id="animacoes">\n/.exec(code), head = H.elements(code).find(e => e.name === 'head');
        if (open) swap(open.index + open[0].length, open.index + open[0].length, rules);
        else {
          let i = head ? head.closeStart : /^(?:\s*<!doctype[^>]*>)?(?:\s*<html[^>]*>)?\s*/i.exec(code)[0].length;
          const line = code.lastIndexOf('\n', i - 1) + 1;
          if (head && !code.slice(line, i).trim()) i = line;
          swap(i, i, `  <style id="animacoes">\n${rules}    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }\n  </style>\n`);
        }
      }
      const scripts = {
        rolar: `  <script id="ao-rolar">\n    const aoRolar = new IntersectionObserver(itens => itens.forEach(i => i.isIntersecting && i.target.classList.add('visivel')), { threshold: 0.2 });\n    document.querySelectorAll('[class*="ao-rolar-"]').forEach(e => aoRolar.observe(e));\n  </script>\n`,
        clicar: `  <script id="ao-clicar">\n    document.querySelectorAll('[class*="ao-clicar-"]').forEach(e => e.addEventListener('click', () => {\n      e.classList.remove('tocando');\n      void e.offsetWidth;\n      e.classList.add('tocando');\n    }));\n  </script>\n`
      };
      for (const k of ['rolar', 'clicar']) if (script.includes(k) && !code.includes(`id="ao-${k}"`)) {
        const els = H.elements(code), end = els.find(e => e.name === 'body') || els.find(e => e.name === 'html');
        let i = end ? end.closeStart : code.length;
        const line = code.lastIndexOf('\n', i - 1) + 1;
        if (!code.slice(line, i).trim()) i = line;
        swap(i, i, (i && code[i - 1] !== '\n' ? '\n' : '') + scripts[k]);
      }
    }
  }

  return { run };
})();

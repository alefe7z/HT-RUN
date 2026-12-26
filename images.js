// Imagens anexadas. No código aparecem como "imagens/nome.png"; no resultado e na exportação viram dados embutidos.
const Images = (() => {
  const data = new Map(); // "arquivo/nome" -> data URL
  const FOLDER = 'imagens/';
  const EXT = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };
  const WEB = /^image\/(png|jpeg|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/;
  const MAX_SIDE = 2000, BIG = 500e3;
  const ext = type => EXT[type] || type.replace('image/', '');
  const key = (doc, name) => doc.id + '/' + name;

  /* localStorage é pequeno demais para fotos: ficam no IndexedDB. */
  let db = null;
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const table = mode => db.transaction('images', mode).objectStore('images');

  async function load(docs) {
    try {
      const r = indexedDB.open('htrun', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('images');
      db = await wait(r);
      const keep = new Set(docs.flatMap(d => (d.images || []).map(i => key(d, i.name))));
      for (const k of await wait(table('readonly').getAllKeys())) {
        if (keep.has(k)) data.set(k, await wait(table('readonly').get(k)));
        else table('readwrite').delete(k);
      }
    } catch { /* sem armazenamento: as imagens valem só nesta visita */ }
    let lost = 0;
    for (const d of docs) {
      const all = d.images || [];
      d.images = all.filter(i => data.has(key(d, i.name)));
      lost += all.length - d.images.length;
    }
    return lost;
  }

  function freeName(doc, base, e) {
    base = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'imagem';
    let name = `${base}.${e}`;
    for (let n = 2; doc.images.some(i => i.name === name); n++) name = `${base}-${n}.${e}`;
    return name;
  }
  /* Devolve false se a imagem não pôde ser guardada no navegador. */
  async function put(doc, img, url) {
    data.set(key(doc, img.name), url);
    doc.images.push(img);
    try { await wait(table('readwrite').put(url, key(doc, img.name))); return true; } catch { return false; }
  }

  const toURL = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const decode = async url => { const i = new Image(); i.src = url; await i.decode(); return i; };

  /* Fotos grandes são reduzidas; formatos que nem todo navegador abre (HEIC, BMP) são convertidos, se este abrir. */
  async function add(doc, file) {
    let type = file.type || (/\.svg$/i.test(file.name) ? 'image/svg+xml' : ''), blob = file.type ? file : new Blob([file], { type });
    let url = await toURL(blob);
    const img = await decode(url);
    const raster = /^image\/(png|jpeg|webp)$/.test(type);
    if (!WEB.test(type) || (raster && file.size > BIG)) {
      const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const make = t => new Promise(ok => c.toBlob(ok, t, .85));
      let small = await make('image/webp');
      if (small?.type !== 'image/webp' && type !== 'image/png') small = await make('image/jpeg');
      if (small && (!WEB.test(type) || small.size < blob.size)) { blob = small; type = small.type; url = await toURL(small); }
    }
    const image = { name: freeName(doc, file.name.replace(/\.[^.]*$/, ''), ext(type)), size: blob.size, alt: file.name.replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ') };
    return { image, stored: await put(doc, image, url) };
  }

  /* Ao abrir um HTML com imagens embutidas, tira os dados do código para ele continuar legível. */
  async function extract(doc) {
    const seen = new Map(), jobs = [];
    doc.code = doc.code.replace(/data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=]{1000,})/g, (url, type, b64) => {
      if (!seen.has(url)) {
        const image = { name: freeName({ images: [...doc.images, ...seen.values()] }, `imagem-${seen.size + 1}`, ext(type.toLowerCase())), size: Math.round(b64.length * .75) };
        seen.set(url, image);
      }
      return FOLDER + seen.get(url).name;
    });
    for (const [url, image] of seen) jobs.push(put(doc, image, url));
    await Promise.all(jobs);
  }

  const REF = /(?<![\w\/.-])(?:\.\/)?imagens\/([a-z0-9-]+\.[a-z0-9.+-]*[a-z0-9])/g;
  const embed = (doc, html = doc.code) => html.replace(REF, (all, name) => data.get(key(doc, name)) && doc.images.some(i => i.name === name) ? data.get(key(doc, name)) : all);

  const LOCAL = /((?:\ssrc\s*=\s*|\sposter\s*=\s*|url\(\s*)["']?)((?![a-z][a-z0-9+.-]*:|\/\/|#)[^"'()<>\s]+\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|heic))(?=["')\s>])/gi;
  const attached = (doc, path) => doc.images.some(i => path.replace(/^\.\//, '') === FOLDER + i.name);
  /* Imagens que o código cita e ninguém anexou. */
  const missing = doc => [...new Set([...doc.code.matchAll(LOCAL)].map(m => m[2]).filter(p => !attached(doc, p)))];
  /* Troca citações como "img/foto.jpg" pela imagem anexada de mesmo nome. */
  function link(doc, original, image) {
    const base = p => { p = p.split('/').pop(); try { return decodeURIComponent(p); } catch { return p; } };
    return doc.code.replace(LOCAL, (all, pre, path) => !attached({ images: doc.images.filter(i => i !== image) }, path) && base(path).toLowerCase() === original.toLowerCase() ? pre + FOLDER + image.name : all);
  }

  return { FOLDER, load, add, extract, embed, missing, link, url: (doc, name) => data.get(key(doc, name)) };
})();

'use strict';
// Чтение пакетов SIGame (.siq = zip): форматы v4 и v5, поиск медиа в архиве.
(function () {
  async function openZip(buf) {
    const dv = new DataView(buf), n = buf.byteLength;
    let eocd = -1;
    for (let i = n - 22; i >= Math.max(0, n - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Это не .siq (zip) файл');
    let cnt = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    if ((off === 0xffffffff || cnt === 0xffff) && eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064b50) {
      const z = Number(dv.getBigUint64(eocd - 12, true));
      cnt = Number(dv.getBigUint64(z + 32, true)); off = Number(dv.getBigUint64(z + 48, true));
    }
    const td = new TextDecoder('utf-8'), ents = {};
    let p = off;
    for (let i = 0; i < cnt; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      let csize = dv.getUint32(p + 20, true), lho = dv.getUint32(p + 42, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const name = td.decode(new Uint8Array(buf, p + 46, nl));
      if (csize === 0xffffffff || lho === 0xffffffff) {
        let e = p + 46 + nl; const end = e + el;
        while (e < end) {
          const id = dv.getUint16(e, true), sz = dv.getUint16(e + 2, true);
          if (id === 1) { let q = e + 4; if (dv.getUint32(p + 24, true) === 0xffffffff) q += 8;
            if (csize === 0xffffffff) { csize = Number(dv.getBigUint64(q, true)); q += 8; }
            if (lho === 0xffffffff) lho = Number(dv.getBigUint64(q, true)); }
          e += 4 + sz;
        }
      }
      ents[name] = { name, method, csize, lho };
      p += 46 + nl + el + cl;
    }
    return {
      ents,
      async read(name) {
        const e = ents[name]; if (!e) return null;
        const s = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
        const data = new Uint8Array(buf, s, e.csize);
        if (e.method === 0) return data.slice().buffer;
        return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      },
    };
  }

  const kids = (el, n) => el ? [...el.children].filter(c => c.localName === n) : [];
  const kid = (el, n) => kids(el, n)[0];
  const dur = s => { if (!s) return 0; const p = s.split(':').map(Number); return p.some(isNaN) ? 0 : Math.round(p.reduce((a, x) => a * 60 + x, 0) * 1000); };
  function itemsOf(param) {
    return kids(param, 'item').map(it => { let t = it.getAttribute('type') || 'text'; if (t === 'voice') t = 'audio';
      return { type: t, ref: it.getAttribute('isRef') === 'True', v: it.textContent, wf: it.getAttribute('waitForFinish') !== 'False', dur: dur(it.getAttribute('duration')) }; });
  }
  function baseQ(q) {
    const Q = { price: +q.getAttribute('price') || 0, type: 'simple', items: [], aitems: [], right: [], wrong: [], opts: null, atype: null, theme: '', priceSet: null, comment: '', dev: 0.05, sel: 'exceptCurrent' };
    Q.right = kids(kid(q, 'right'), 'answer').map(a => a.textContent.trim()).filter(Boolean);
    Q.wrong = kids(kid(q, 'wrong'), 'answer').map(a => a.textContent.trim()).filter(Boolean);
    const info = kid(q, 'info'); if (info) Q.comment = kids(info, 'comments').map(c => c.textContent).join(' ').trim();
    return Q;
  }
  function parseQ5(q) {
    const Q = baseQ(q); Q.type = q.getAttribute('type') || 'simple';
    for (const pa of kids(kid(q, 'params'), 'param')) {
      const n = pa.getAttribute('name');
      if (n === 'question') Q.items = itemsOf(pa);
      else if (n === 'answer') Q.aitems = itemsOf(pa);
      else if (n === 'answerOptions') Q.opts = kids(pa, 'param').map(o => ({ l: o.getAttribute('name'), items: itemsOf(o) }));
      else if (n === 'answerType') Q.atype = pa.textContent.trim();
      else if (n === 'answerDeviation') Q.dev = +pa.textContent || 0.05;
      else if (n === 'theme') Q.theme = pa.textContent.trim();
      else if (n === 'selectionMode') Q.sel = pa.textContent.trim();
      else if (n === 'price') { const ns = kid(pa, 'numberSet'); if (ns) Q.priceSet = { min: +ns.getAttribute('minimum') || 0, max: +ns.getAttribute('maximum') || 0, step: +ns.getAttribute('step') || 0 }; }
    }
    if (Q.type.startsWith('secret')) Q.type = 'secret';
    return Q;
  }
  function parseQ4(q) {
    const Q = baseQ(q), ty = kid(q, 'type');
    if (ty) {
      const nm = ty.getAttribute('name'), pm = {};
      kids(ty, 'param').forEach(p => pm[p.getAttribute('name')] = p.textContent.trim());
      if (nm === 'cat' || nm === 'bagcat') { Q.type = 'secret'; Q.theme = pm.theme || ''; const c = +pm.cost; if (c) Q.priceSet = { min: c, max: c, step: 0 }; if (nm === 'bagcat' && pm.self === 'true') Q.sel = 'any'; }
      else if (nm === 'auction') Q.type = 'stake'; else if (nm === 'sponsored') Q.type = 'noRisk';
    }
    let ans = false;
    for (const a of kids(kid(q, 'scenario'), 'atom')) {
      let t = a.getAttribute('type') || 'text'; if (t === 'marker') { ans = true; continue; }
      if (t === 'voice') t = 'audio';
      const v = a.textContent, ref = v.startsWith('@');
      (ans ? Q.aitems : Q.items).push({ type: t, ref, v: ref ? v.slice(1) : v, wf: true, dur: (+a.getAttribute('time') || 0) * 1000 });
    }
    return Q;
  }
  function parsePkg(text) {
    const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
    const p = doc.documentElement; if (!p || p.localName !== 'package') throw new Error('Не удалось прочитать content.xml');
    const ver = +p.getAttribute('version') || 4;
    const logo = p.getAttribute('logo');
    const authors = kids(kid(kid(p, 'info'), 'authors'), 'author').map(a => a.textContent).join(', ');
    const pkg = { name: p.getAttribute('name') || 'Пакет', id: p.getAttribute('id') || p.getAttribute('name') || 'pkg', authors,
      logo: logo ? { type: 'image', ref: true, v: logo.replace(/^@/, '') } : null, rounds: [] };
    for (const r of kids(kid(p, 'rounds'), 'round')) {
      const R = { name: r.getAttribute('name') || 'Раунд', final: r.getAttribute('type') === 'final', themes: [] };
      for (const t of kids(kid(r, 'themes'), 'theme')) {
        const T = { name: t.getAttribute('name') || '', qs: [] };
        for (const q of kids(kid(t, 'questions'), 'question')) T.qs.push(ver >= 5 ? parseQ5(q) : parseQ4(q));
        if (T.qs.length) R.themes.push(T);
      }
      if (R.themes.length) pkg.rounds.push(R);
    }
    return pkg;
  }
  const FOLD = { image: 'images', audio: 'audio', video: 'video', html: 'html' };
  function normName(s) { try { s = decodeURIComponent(s); } catch (e) {} return s.normalize('NFC').toLowerCase(); }
  function indexMedia(pkg, zip) {
    const I1 = {}, I2 = {};
    for (const name of Object.keys(zip.ents)) {
      const sl = name.indexOf('/'); const folder = sl > 0 ? name.slice(0, sl).toLowerCase() : '';
      const base = normName(sl > 0 ? name.slice(sl + 1) : name);
      I1[folder + '/' + base] = name; if (!(base in I2)) I2[base] = name;
    }
    let total = 0, missing = 0;
    const res = it => { if (!it || !it.ref) return; total++; const b = normName(it.v); it.key = I1[(FOLD[it.type] || '') + '/' + b] || I2[b] || null; if (!it.key) missing++; };
    res(pkg.logo);
    for (const R of pkg.rounds) for (const T of R.themes) for (const Q of T.qs) {
      Q.items.forEach(res); Q.aitems.forEach(res); (Q.opts || []).forEach(o => o.items.forEach(res));
    }
    return { total, missing };
  }
  function mimeOf(n) {
    const e = n.split('.').pop().toLowerCase();
    return { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif',
      mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
      mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/mp4', mkv: 'video/webm', html: 'text/html', htm: 'text/html' }[e] || 'application/octet-stream';
  }
  // Крупные картинки ужимаем до 1600 px — игрокам приходит быстрее.
  async function shrinkImage(buf, mime) {
    if (!/^image\/(jpeg|png|webp|bmp)$/.test(mime) || buf.byteLength < 450000 || typeof OffscreenCanvas === 'undefined') return { buf, mime };
    try {
      const bmp = await createImageBitmap(new Blob([buf], { type: mime }));
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const c = new OffscreenCanvas(w, h); const g = c.getContext('2d');
      if (mime === 'image/png') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
      g.drawImage(bmp, 0, 0, w, h);
      const out = await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer();
      return out.byteLength < buf.byteLength * 0.9 ? { buf: out, mime: 'image/jpeg' } : { buf, mime };
    } catch (e) { return { buf, mime }; }
  }
  async function loadPackage(arrayBuf) {
    const zip = await openZip(arrayBuf);
    const cx = Object.keys(zip.ents).find(n => n.toLowerCase() === 'content.xml'); if (!cx) throw new Error('В архиве нет content.xml');
    const pkg = parsePkg(new TextDecoder().decode(await zip.read(cx)));
    if (!pkg.rounds.length) throw new Error('В пакете нет раундов с вопросами');
    pkg.mediaStat = indexMedia(pkg, zip);
    return { pkg, zip };
  }
  Object.assign(G, { openZip, parsePkg, indexMedia, mimeOf, shrinkImage, loadPackage });
})();

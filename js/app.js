'use strict';
// Стартовая страница: войти по коду / создать комнату с пакетом .siq.
(function () {
  const { $, $$, esc, LS } = G;
  const cid = LS.get('si-cid', null) || (() => { const c = G.uid(12); LS.set('si-cid', c); return c; })();
  const genCode = () => { let s = ''; const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(5)); for (const x of r) s += a[x % a.length]; return s; };

  function profile() { const p = LS.get('si-profile', {}); return { name: p.name || '', avatar: p.avatar || G.AVATARS[Math.floor(Math.random() * 12)], color: p.color || G.COLORS[Math.floor(Math.random() * G.COLORS.length)] }; }

  async function landing() {
    const p = profile(); const code = (location.hash || '').replace('#', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const recent = await G.IDB.list();
    document.body.innerHTML = `<div class="landing">
      <div class="hero"><div class="brand big">Своя<b>игра</b></div><p>Играйте в пакеты SIGame (.siq) с друзьями прямо в браузере — с телефона или компьютера, без установки и регистрации.</p></div>
      <div class="cards">
        <section class="card" id="joincard"><h2>Войти в игру</h2>
          <label>Ваше имя<input id="jn" maxlength="24" value="${esc(p.name)}" placeholder="Как вас зовут?" autocomplete="nickname"></label>
          <div class="avs small">${G.AVATARS.map(a => `<button class="avb ${a === p.avatar ? 'on' : ''}" data-av="${a}">${a}</button>`).join('')}</div>
          <div class="cols">${G.COLORS.map(c => `<button class="colb ${c === p.color ? 'on' : ''}" data-col="${c}" style="background:${c}"></button>`).join('')}</div>
          <label>Код комнаты<input id="jc" maxlength="8" value="${esc(code)}" placeholder="Например, K7QXM" class="codein" autocomplete="off"></label>
          <div class="btns"><button class="ok big" id="jgo">Играть</button><button class="sec" id="jspec">Смотреть</button></div>
          <p class="dim small">Связь: <select id="via"><option value="auto">авто</option><option value="relay">только через ретранслятор</option></select></p>
        </section>
        <section class="card" id="hostcard"><h2>Создать комнату</h2>
          <p class="dim">Выберите пакет — он открывается у вас в браузере и никуда не загружается. Игроки получают вопросы и медиа от вас по ходу игры.</p>
          <div class="seg"><button class="on" data-mode="host">🎤 Я веду игру</button><button data-mode="auto">🤖 Автоведущий, я играю</button></div>
          <label class="file"><input type="file" id="file" accept=".siq,.zip"><span>📦 Выбрать файл .siq</span></label>
          ${recent.length ? `<div class="recent"><h3>Недавние пакеты</h3>${recent.map(r => `<div class="rp"><button class="link" data-open="${esc(r.id)}">${esc(r.name)}</button><span class="dim">${G.fmtSize(r.size)}</span><button class="x" data-del="${esc(r.id)}" title="Убрать">✕</button></div>`).join('')}</div>` : ''}
          <div id="hmsg" class="dim"></div>
        </section>
      </div>
      <footer class="dim small">Работает в Chrome, Edge, Firefox, Safari. Ведущий держит вкладку открытой всю игру. <a href="https://github.com/Yaymko/svoya-igra" target="_blank" rel="noopener">Исходный код</a></footer></div>`;
    $('#via').value = LS.get('si-via', 'auto');
    $('#via').onchange = e => LS.set('si-via', e.target.value);
    let mode = 'host';
    document.body.addEventListener('click', async e => {
      const a = e.target.closest('[data-av]'); if (a) { $$('#joincard .avb').forEach(x => x.classList.toggle('on', x === a)); }
      const c = e.target.closest('[data-col]'); if (c) { $$('#joincard .colb').forEach(x => x.classList.toggle('on', x === c)); }
      const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; $$('.seg button').forEach(x => x.classList.toggle('on', x === m)); }
      const o = e.target.closest('[data-open]'); if (o) { const rec = await G.IDB.get(o.dataset.open); if (rec) startHost(await rec.blob.arrayBuffer(), rec.name, mode, null); }
      const d = e.target.closest('[data-del]'); if (d) { await G.IDB.del(d.dataset.del); d.closest('.rp').remove(); }
    });
    const prof = () => { const pr = { name: $('#jn').value.trim(), avatar: ($('#joincard .avb.on') || {}).dataset?.av || p.avatar, color: ($('#joincard .colb.on') || {}).dataset?.col || p.color }; LS.set('si-profile', pr); return pr; };
    const join = role => {
      const pr = prof(); const c = $('#jc').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!pr.name) { $('#jn').focus(); G.toast('Введите имя'); return; }
      if (c.length < 4) { $('#jc').focus(); G.toast('Введите код комнаты'); return; }
      startPlayer(c, pr, role);
    };
    $('#jgo').onclick = () => join('player'); $('#jspec').onclick = () => join('spectator');
    $('#jc').onkeydown = e => { if (e.key === 'Enter') join('player'); };
    $('#file').onchange = async e => { const f = e.target.files[0]; if (!f) return; $('#hmsg').textContent = 'Открываю ' + f.name + '…'; const buf = await f.arrayBuffer(); startHost(buf, f.name, mode, f); };
    if (code) $('#jn').value ? $('#jgo').focus() : $('#jn').focus();
  }

  async function startHost(buf, fname, mode, file) {
    const msg = $('#hmsg');
    let L; try { L = await G.loadPackage(buf); } catch (err) { if (msg) msg.textContent = '❌ ' + err.message; console.error(err); return; }
    const pr = profile(); if (!pr.name) pr.name = prompt('Ваше имя:', 'Ведущий') || 'Ведущий'; LS.set('si-profile', pr);
    G.IDB.put({ id: L.pkg.id + '|' + buf.byteLength, name: L.pkg.name, size: buf.byteLength, date: Date.now(), blob: file || new Blob([buf]) });
    const code = LS.get('si-host-code-' + L.pkg.id, null) || genCode(); LS.set('si-host-code-' + L.pkg.id, code);
    const eng = new G.Engine(L.pkg, L.zip, code, cid, { auto: mode === 'auto' });
    if (eng.resumable) { if (confirm('Есть незаконченная игра по этому пакету. Продолжить её?\n(Отмена — начать заново)')) eng.resume(); else G.LS.set('si-save-' + L.pkg.id, null); }
    eng.S.rules.auto = mode === 'auto' ? true : (eng.S.v === 'lobby' ? false : eng.S.rules.auto);
    if (eng.S.v === 'lobby') { eng.S.members.forEach(m => { if (m.id === cid) m.role = mode === 'auto' ? 'player' : 'showman'; }); }
    location.hash = eng.code; window.ENG = eng;
    const client = new G.Client({ cid, code: eng.code, send: m => queueMicrotask(() => local.onmsg && local.onmsg(m)) });
    const local = { cid, kind: 'local', send: m => client.deliver(m), sendMedia: async (key, mime, data) => { client.deliver({ k: 'media', key, mime, data }); return true; }, close() {} };
    eng.attach(local);
    client.setNet('host');
    client.send(Object.assign({ k: 'hello', role: 'player' }, pr));
    const net = new G.HostNet(eng.code, link => eng.attach(link), s => { client.setNet('host', (s.p2p ? '🟢' : '🔴') + ' прямая · ' + (s.relay ? '🟢' : '🔴') + ' ретранслятор'); });
    net.start(); window.NET = net;
    window.addEventListener('beforeunload', e => { if (eng.S.v !== 'lobby' && eng.S.v !== 'results') { e.preventDefault(); e.returnValue = ''; } });
    if (L.pkg.mediaStat.missing) G.toast(`В пакете не найдено ${L.pkg.mediaStat.missing} медиафайлов из ${L.pkg.mediaStat.total}`, 7000);
    setTimeout(() => client.invite(), 600);
  }

  function startPlayer(code, pr, role) {
    location.hash = code;
    let client;
    const net = new G.ClientNet(code, cid, {
      status: t => client.status(t),
      open: mode => { client.setNet(mode); net.send(Object.assign({ k: 'hello', role }, pr)); },
      msg: d => client.deliver(d),
      closed: () => client.setNet('', '🟠 переподключение…'),
    });
    client = new G.Client({ cid, code, send: m => net.send && net.send(m), onKick: () => net.stop() });
    net.start(); window.NET = net; window.CL = client;
  }

  if (typeof Peer === 'undefined' || typeof mqtt === 'undefined') document.body.innerHTML = '<div class="landing"><div class="card"><h1>Не загрузились библиотеки</h1><p>Обновите страницу.</p></div></div>';
  else landing();
  Object.assign(G, { startHost, startPlayer, cid });
})();

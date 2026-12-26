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
      <div class="btns landbtns"><button class="sec" id="b-stats">📊 Моя статистика и ачивки</button><button class="sec" id="b-diag">🔧 Проверка связи</button><a class="sec btnlink" href="blank.html">📝 Бланк ответов для квиза</a></div>
      ${gamesHTML()}
      <footer class="dim small">Версия ${G.VER}. Работает в Chrome, Edge, Firefox, Safari. Ведущий держит вкладку открытой всю игру. <a href="https://github.com/Yaymko/svoya-igra" target="_blank" rel="noopener">Исходный код</a></footer></div>`;
    $('#b-stats').onclick = () => G.stats.open();
    $('#b-diag').onclick = () => G.diag.open();
    $('#via').value = LS.get('si-via', 'auto');
    $('#via').onchange = e => LS.set('si-via', e.target.value);
    let mode = 'host';
    document.body.addEventListener('click', async e => {
      const a = e.target.closest('[data-av]'); if (a) { $$('#joincard .avb').forEach(x => x.classList.toggle('on', x === a)); }
      const c = e.target.closest('[data-col]'); if (c) { $$('#joincard .colb').forEach(x => x.classList.toggle('on', x === c)); }
      const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; $$('.seg button').forEach(x => x.classList.toggle('on', x === m)); }
      const o = e.target.closest('[data-open]'); if (o) { const rec = await G.IDB.get(o.dataset.open); if (rec) startHost(await rec.blob.arrayBuffer(), rec.name, mode, null); }
      const gc = e.target.closest('[data-gcont]'); if (gc) { const g = (LS.get('si-games', []) || []).find(x => x.gid === gc.dataset.gcont); if (!g) return; const rec = g.rec && await G.IDB.get(g.rec); if (!rec) { G.toast('Пакет этой игры не найден в недавних — выберите его файл .siq заново, игра продолжится'); return; } startHost(await rec.blob.arrayBuffer(), rec.name, g.auto ? 'auto' : 'host', null, g.gid); return; }
      const gd = e.target.closest('[data-gdel]'); if (gd) { if (!confirm('Убрать игру из списка?')) return; LS.set('si-games', (LS.get('si-games', []) || []).filter(x => x.gid !== gd.dataset.gdel)); gd.closest('.grow').remove(); return; }
      const gs = e.target.closest('[data-gshow]'); if (gs) { gs.closest('.grow').classList.toggle('open'); return; }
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

  function gamesHTML() {
    const list = LS.get('si-games', []) || []; if (!list.length) return '';
    const fmt = t => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const live = {}; for (const g of list) { if (!(g.pkgId in live)) { const sv = LS.get('si-save-' + g.pkgId, null); live[g.pkgId] = sv && sv.S && sv.S.gid; } }
    const row = g => {
      const can = !g.done && live[g.pkgId] === g.gid;
      const top = g.players.slice(0, 4).map(p => `${p.avatar || ''} ${esc(p.name)} <b>${p.score}</b>`).join(' · ');
      return `<div class="grow ${g.done ? 'done' : ''}"><div class="gmain" data-gshow="1"><div class="gname">${esc(g.name)}</div>
        <div class="dim small">${fmt(g.t0)} · ${g.done ? '🏆 сыграна' : `⏸ не доиграна · раунд ${g.ri + 1}/${g.rn}${g.round ? ' «' + esc(g.round) + '»' : ''}`}${g.auto ? ' · 🤖' : ''}</div>
        <div class="small gtop">${top || '<span class="dim">без игроков</span>'}</div></div>
        <div class="gbtns">${can ? `<button class="ok" data-gcont="${esc(g.gid)}">▶ Продолжить</button>` : !g.done ? '<span class="dim small" title="По этому пакету потом начали другую игру">сохранение заменено</span>' : ''}<button class="x" data-gdel="${esc(g.gid)}" title="Убрать из списка">✕</button></div>
        <div class="gfull">${g.players.map((p, i) => `<div>${i + 1}. ${p.avatar || ''} ${esc(p.name)} — <b>${p.score}</b></div>`).join('')}</div></div>`;
    };
    const un = list.filter(g => !g.done), dn = list.filter(g => g.done);
    return `<section class="card games"><h2>Мои игры</h2>${un.length ? `<h3>Не доиграны</h3>${un.map(row).join('')}` : ''}${dn.length ? `<h3>Сыграны</h3>${dn.map(row).join('')}` : ''}<p class="dim small">Хранится в этом браузере. Нажмите на игру, чтобы увидеть всех игроков.</p></section>`;
  }

  async function startHost(buf, fname, mode, file, contGid) {
    const msg = $('#hmsg');
    let L; try { L = await G.loadPackage(buf); } catch (err) { if (msg) msg.textContent = '❌ ' + err.message; console.error(err); return; }
    const pr = profile(); if (!pr.name) pr.name = prompt('Ваше имя:', 'Ведущий') || 'Ведущий'; LS.set('si-profile', pr);
    const recId = L.pkg.id + '|' + buf.byteLength;
    G.IDB.put({ id: recId, name: L.pkg.name, size: buf.byteLength, date: Date.now(), blob: file || new Blob([buf]) });
    const code = LS.get('si-host-code-' + L.pkg.id, null) || genCode(); LS.set('si-host-code-' + L.pkg.id, code);
    const eng = new G.Engine(L.pkg, L.zip, code, cid, { auto: mode === 'auto' });
    eng.recId = recId;
    if (eng.resumable && contGid && eng.resumable.S.gid === contGid) eng.resume();
    else if (eng.resumable && eng.resumable.S.v === 'results') G.LS.set('si-save-' + L.pkg.id, null);
    else if (eng.resumable) { if (confirm('Есть незаконченная игра по этому пакету. Продолжить её?\n(Отмена — начать заново)')) eng.resume(); else G.LS.set('si-save-' + L.pkg.id, null); }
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
    window.addEventListener('pagehide', () => eng.saveGame(true));
    window.addEventListener('beforeunload', e => { if (!window.__leaving && eng.S.v !== 'lobby' && eng.S.v !== 'results') { e.preventDefault(); e.returnValue = ''; } });
    if (L.pkg.mediaStat.missing) G.toast(`В пакете не найдено ${L.pkg.mediaStat.missing} медиафайлов из ${L.pkg.mediaStat.total}`, 7000);
    setTimeout(() => client.invite(), 600);
  }

  function startPlayer(code, pr, role, ownCid) {
    location.hash = code;
    let client; const cid = ownCid || G.cid;
    const net = new G.ClientNet(code, cid, {
      status: t => client.status(t),
      open: mode => { client.setNet(mode); client.resendHello(); },
      msg: d => client.deliver(d),
      closed: () => client.setNet('', '🟠 переподключение…'),
      upgraded: mode => client.setNet(mode),
    });
    client = new G.Client({ cid, code, send: m => net.send && net.send(m), onKick: () => net.stop() });
    client.resendHello = () => net.send(Object.assign({ k: 'hello', role, pwd: LS.get('si-pwd-' + code, '') }, pr));
    net.start(); window.NET = net; window.CL = client;
  }

  if (typeof Peer === 'undefined' || typeof mqtt === 'undefined') document.body.innerHTML = '<div class="landing"><div class="card"><h1>Не загрузились библиотеки</h1><p>Обновите страницу.</p></div></div>';
  else if (URLP.get('tv') && (location.hash || '').length > 3) {
    // режим «телевизор»: большой экран без кнопок, отдельный id, чтобы не мешать ведущему в соседней вкладке
    const code = location.hash.replace('#', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let tcid = sessionStorage.getItem('si-tv-cid'); if (!tcid) { tcid = 'tv' + G.uid(10); sessionStorage.setItem('si-tv-cid', tcid); }
    document.documentElement.classList.add('tv'); G.TV = true;
    startPlayer(code, { name: '📺 Экран', avatar: '📺', color: '#3a3f66' }, 'spectator', tcid);
  }
  else landing();
  Object.assign(G, { startHost, startPlayer, cid });
})();

'use strict';
// Бланк ответов для квиза в формате «Квиз, плиз»: команды пишут ответы по раундам, ведущий проверяет и ведёт таблицу.
// Связь та же, что у «Своей игры» (net.js): браузер ведущего — «сервер», P2P + запасной ретранслятор.
(function () {
  const { $, $$, esc, LS, FUZ, toast, modal, SND } = G;
  const cid = LS.get('kb-cid', null) || (() => { const c = G.uid(12); LS.set('kb-cid', c); return c; })();
  const genCode = () => { let s = ''; const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for (const x of crypto.getRandomValues(new Uint8Array(5))) s += a[x % a.length]; return s; };
  const K = (r, q) => r + '.' + q;
  const nameKey = s => FUZ.norm(s).replace(/\s/g, '');
  const fmt = n => (Math.round(n * 100) / 100).toString().replace('.', ',');
  const plural = (n, a, b, c) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? c : m === 1 ? a : m >= 2 && m <= 4 ? b : c; };
  const MARKS = [[1, '✓', 'ok', 'Верно'], [0.5, '½', 'warn', 'Половина'], [0, '✗', 'bad', 'Неверно']];
  const inviteURL = code => /^https?:/.test(location.protocol) ? location.origin + location.pathname + '#' + code : '';

  // =========================== СТАРТ ===========================
  function landing() {
    const code = (location.hash || '').replace('#', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const saved = LS.get('kb-host', null);
    const me = LS.get('kb-team', {});
    const R = LS.get('kb-rounds', null);
    document.body.innerHTML = `<div class="landing kb">
      <div class="hero"><div class="brand big">Бланк<b>ответов</b></div><p>Квиз в формате «Квиз, плиз» по сети: ведущий читает вопросы в Discord или Telegram, команды пишут ответы здесь, ведущий проверяет и показывает таблицу.</p></div>
      <div class="cards">
        <section class="card"><h2>Я в команде</h2>
          <label>Название команды<input id="tn" maxlength="40" value="${esc(me.name || '')}" placeholder="Например, Умные совы" autocomplete="off"></label>
          <label>Код игры<input id="tc" maxlength="8" value="${esc(code || me.code || '')}" placeholder="Например, K7QXM" class="codein" autocomplete="off"></label>
          <div class="btns"><button class="ok big" id="tgo">Открыть бланк</button></div>
          <p class="dim small">Если в команде несколько человек, все вводят одно и то же название: бланк у вас будет общий, ответы видны всем сразу.</p>
          <p class="dim small">Связь: <select id="via"><option value="auto">авто</option><option value="relay">только через ретранслятор</option></select></p>
        </section>
        <section class="card"><h2>Я ведущий</h2>
          ${saved ? `<div class="kb-saved"><b>${esc(saved.title)}</b> · код ${esc(saved.code)} · ${Object.keys(saved.teams).length} ${plural(Object.keys(saved.teams).length, 'команда', 'команды', 'команд')}<div class="btns"><button class="ok" id="hcont">Продолжить эту игру</button></div></div><h3>Или новая игра</h3>` : ''}
          <label>Название игры<input id="ht" maxlength="60" value="Квиз, плиз! Онлайн" autocomplete="off"></label>
          <div class="kb-presets btns"><span class="dim small">Шаблон:</span><button class="sm sec" data-pre="qp">Квиз, плиз (7×7)</button><button class="sm sec" data-pre="6x6">6 раундов × 6</button><button class="sm sec" data-pre="4x10">4 раунда × 10</button></div>
          <div id="rlist"></div>
          <div class="btns"><button class="sm sec" id="radd">+ раунд</button></div>
          <div class="btns"><button class="ok big" id="hgo">Создать игру</button></div>
        </section>
      </div>
      <div class="btns landbtns"><button class="sec" id="b-diag">🔧 Проверка связи</button><a class="kb-back" href="index.html">← к «Своей игре»</a></div>
      <footer class="dim small">Версия ${G.VER}. Ведущий держит вкладку открытой всю игру. Ответы хранятся только у ведущего в браузере.</footer></div>`;
    let rounds = R || preset('qp');
    const drawR = () => {
      $('#rlist').innerHTML = `<table class="kb-rt"><tr><th>Раунд</th><th>Вопросов</th><th>Баллов за ответ</th><th></th></tr>${rounds.map((r, i) => `<tr><td><input data-rn="${i}" value="${esc(r.name)}" maxlength="40"></td><td><input type="number" min="1" max="40" data-rq="${i}" value="${r.n}"></td><td><input type="number" min="0.5" max="100" step="0.5" data-rp="${i}" value="${r.pts}"></td><td><button class="x sm" data-rdel="${i}" title="Убрать раунд">✕</button></td></tr>`).join('')}</table>`;
    };
    drawR();
    $('#rlist').oninput = e => {
      const t = e.target, i = +(t.dataset.rn ?? t.dataset.rq ?? t.dataset.rp);
      if (t.dataset.rn != null) rounds[i].name = t.value;
      if (t.dataset.rq != null) rounds[i].n = Math.max(1, Math.min(40, Math.round(+t.value || 1)));
      if (t.dataset.rp != null) rounds[i].pts = Math.max(0.5, +String(t.value).replace(',', '.') || 1);
    };
    $('#rlist').onclick = e => { const b = e.target.closest('[data-rdel]'); if (b && rounds.length > 1) { rounds.splice(+b.dataset.rdel, 1); drawR(); } };
    $('#radd').onclick = () => { rounds.push({ name: 'Раунд ' + (rounds.length + 1), n: rounds[rounds.length - 1]?.n || 7, pts: 1 }); drawR(); };
    $$('[data-pre]').forEach(b => b.onclick = () => { rounds = preset(b.dataset.pre); drawR(); });
    $('#via').value = LS.get('si-via', 'auto');
    $('#via').onchange = e => LS.set('si-via', e.target.value);
    $('#b-diag').onclick = () => G.diag.open();
    $('#tgo').onclick = () => {
      const name = $('#tn').value.trim(), c = $('#tc').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!name) return toast('Введите название команды'); if (c.length < 4) return toast('Введите код игры от ведущего');
      LS.set('kb-team', { name, code: c }); location.hash = c; new Team(c, name).start();
    };
    $('#tn').onkeydown = $('#tc').onkeydown = e => { if (e.key === 'Enter') $('#tgo').click(); };
    $('#hgo').onclick = () => {
      if (saved && !confirm('Начать новую игру? Сохранённая игра «' + saved.title + '» будет заменена.')) return;
      rounds = rounds.map(r => ({ name: String(r.name || '').trim() || 'Раунд', n: r.n, pts: r.pts }));
      LS.set('kb-rounds', rounds);
      const S = { v: 1, code: genCode(), title: $('#ht').value.trim() || 'Квиз', rounds, cur: 0, open: false, show: false, autoClose: true, timer: null, teams: {}, key: {}, created: Date.now() };
      new Host(S).start();
    };
    if (saved) $('#hcont').onclick = () => new Host(saved).start();
  }
  function preset(p) {
    if (p === '6x6') return Array.from({ length: 6 }, (_, i) => ({ name: 'Раунд ' + (i + 1), n: 6, pts: 1 }));
    if (p === '4x10') return Array.from({ length: 4 }, (_, i) => ({ name: 'Раунд ' + (i + 1), n: 10, pts: 1 }));
    return ['Разминка', 'Картинки', 'Музыка', 'Кино', 'Блиц', 'Логика', 'Финал'].map((n, i) => ({ name: i + 1 + '. ' + n, n: 7, pts: i === 6 ? 2 : 1 }));
  }

  // =========================== ВЕДУЩИЙ ===========================
  class Host {
    constructor(S) {
      this.S = S; this.links = new Map(); // cid -> link
      this.view = 'q'; this.vr = S.cur; this.net = { p2p: false, relay: 0 };
      for (const t of Object.values(S.teams)) { t.devs = []; t.ans = t.ans || {}; t.sub = t.sub || {}; t.marks = t.marks || {}; t.bonus = t.bonus || 0; }
      window.KB = this;
    }
    start() {
      history.replaceState(null, '', location.pathname + location.search + '#host');
      this.save();
      this.hn = new G.HostNet(this.S.code, link => this.onLink(link), st => { this.net = st; this.drawNet(); });
      this.hn.start();
      this.layout(); this.draw();
      this.tickT = setInterval(() => this.tick(), 500);
      window.addEventListener('beforeunload', e => { if (Object.keys(this.S.teams).length) { e.preventDefault(); e.returnValue = ''; } });
    }
    save() { const S = Object.assign({}, this.S, { teams: {} }); for (const [id, t] of Object.entries(this.S.teams)) S.teams[id] = { name: t.name, ans: t.ans, sub: t.sub, marks: t.marks, bonus: t.bonus, cids: t.cids }; LS.set('kb-host', S); }
    teamOf(c) { return Object.values(this.S.teams).find(t => t.cids.includes(c)); }
    onLink(link) {
      this.links.set(link.cid, link);
      link.onmsg = m => { try { this.onMsg(link, m); } catch (e) { console.error(e); } };
      link.onclose = () => { if (this.links.get(link.cid) === link) this.links.delete(link.cid); const t = this.teamOf(link.cid); if (t) { this.refreshDevs(); this.draw(); } };
    }
    refreshDevs() { for (const t of Object.values(this.S.teams)) t.devs = t.cids.filter(c => this.links.has(c)); }
    onMsg(link, m) {
      const S = this.S; let t = this.teamOf(link.cid);
      if (m.k === 'join') {
        const name = String(m.name || '').trim().slice(0, 40); if (!name) return;
        const same = Object.values(S.teams).find(x => nameKey(x.name) === nameKey(name));
        if (t && same && same !== t) { t.cids = t.cids.filter(c => c !== link.cid); t = null; }
        if (!t && same) { t = same; t.cids.push(link.cid); }
        if (!t) { const id = G.uid(8); t = S.teams[id] = { name, ans: {}, sub: {}, marks: {}, bonus: 0, cids: [link.cid], devs: [] }; toast('Новая команда: ' + name); SND.join(); }
        else if (t.cids.length === 1 && t.name !== name) t.name = name;
        this.refreshDevs(); this.save(); this.draw(); this.sendTeam(t); return;
      }
      if (!t) return link.send({ k: 'who' });
      if (m.k === 'ans') {
        const r = +m.r, q = +m.q; if (r !== S.cur || !S.open || t.sub[r] || !(q >= 0 && q < S.rounds[r].n)) return this.sendTeam(t);
        const v = String(m.t || '').slice(0, 300); if ((t.ans[K(r, q)] || '') === v) return;
        t.ans[K(r, q)] = v; if (t.marks[K(r, q)] != null && this.autoOf(r, q, v) == null) delete t.marks[K(r, q)];
        this.save(); this.drawSoon(); this.sendTeam(t, link.cid); return;
      }
      if (m.k === 'submit') { const r = +m.r; if (r === S.cur && S.open && !t.sub[r]) { t.sub[r] = Date.now(); SND.pop(); this.save(); this.draw(); this.sendTeam(t); } return; }
    }
    // ответ, который совпадает с ключом ведущего — подсказка
    autoOf(r, q, v) { const key = this.S.key[K(r, q)]; if (!key || !v) return null; return FUZ.check(v, [key]) ? 1 : null; }
    table() {
      const S = this.S;
      return Object.entries(S.teams).map(([id, t]) => {
        const by = S.rounds.map((R, r) => { let s = 0; for (let q = 0; q < R.n; q++) s += (t.marks[K(r, q)] || 0) * R.pts; return s; });
        return { id, name: t.name, by, bonus: t.bonus || 0, total: by.reduce((a, b) => a + b, 0) + (t.bonus || 0) };
      }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    }
    teamView(t) {
      const S = this.S;
      const v = { k: 'st', title: S.title, code: S.code, rounds: S.rounds.map(r => ({ name: r.name, n: r.n })), cur: S.cur, open: S.open, show: S.show, left: S.timer ? Math.max(0, S.timer.end - Date.now()) : null, tlen: S.timer ? S.timer.len : 0, name: t.name, ans: t.ans, sub: t.sub, devs: t.devs.length };
      if (S.show) { v.marks = t.marks; v.pts = S.rounds.map(r => r.pts); const tb = this.table(); v.table = tb.map(x => ({ name: x.name, by: x.by, total: x.total, me: S.teams[x.id] === t })); v.bonus = t.bonus; }
      return v;
    }
    sendTeam(t, except) { const v = this.teamView(t); for (const c of t.cids) if (c !== except) { const l = this.links.get(c); if (l) l.send(v); } }
    sendAll() { for (const t of Object.values(this.S.teams)) this.sendTeam(t); for (const [c, l] of this.links) if (!this.teamOf(c)) l.send({ k: 'who' }); }
    commit() { this.save(); this.draw(); this.sendAll(); }
    tick() {
      const S = this.S; if (!S.timer) return;
      const left = S.timer.end - Date.now();
      const el = $('#htimer'); if (el) el.textContent = left > 0 ? clock(left) : '0:00';
      if (left <= 0) { S.timer = null; SND.end(); if (S.autoClose && S.open) { S.open = false; toast('Время вышло — приём ответов закрыт'); } else toast('Время вышло'); this.commit(); }
    }
    // ---------- интерфейс ----------
    layout() {
      document.body.innerHTML = `<div class="kb-app">
        <header class="kb-top"><div class="brand">Бланк<b>ответов</b></div><div class="kb-title">${esc(this.S.title)}</div>
          <div class="kb-code" id="hcode" title="Пригласить">Код: <b>${esc(this.S.code)}</b> 🔗</div><div id="net" class="kb-net dim small"></div>
          <button class="sm sec" id="hmenu">☰</button></header>
        <nav class="kb-tabs" id="htabs"></nav>
        <section class="kb-ctl" id="hctl"></section>
        <div class="kb-views seg"><button data-view="q">✍️ Проверка ответов</button><button data-view="t">🏆 Таблица</button><button data-view="m">👥 Команды</button></div>
        <main id="hmain"></main></div>`;
      document.body.onclick = e => this.click(e);
      document.body.oninput = e => this.input(e);
      document.body.onchange = e => this.change(e);
      document.onkeydown = e => {
        if (e.target.matches('input,textarea,select')) return;
        if (this.view === 'q' && /^[1-9]$/.test(e.key)) { const q = $(`.kb-q[data-q="${+e.key - 1}"]`); if (q) q.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      };
      this.drawNet();
    }
    drawNet() { const n = $('#net'); if (n) n.innerHTML = `${this.net.relay ? '🟢' : '🟠'} ретранслятор${this.net.relay > 1 ? ' ×' + this.net.relay : ''} · ${this.net.p2p ? '🟢' : '⚪'} PeerJS`; n && (n.title = 'Командам хватает ретранслятора: прямой канал поднимается через него и без PeerJS'); }
    drawSoon() { clearTimeout(this.dT); this.dT = setTimeout(() => this.draw(), 250); }
    draw() {
      const S = this.S, vr = this.vr;
      const keep = document.activeElement && document.activeElement.id ? { id: document.activeElement.id, s: document.activeElement.selectionStart } : null;
      const sy = window.scrollY;
      $('#htabs').innerHTML = S.rounds.map((R, r) => {
        const all = Object.values(S.teams), checked = all.length && all.every(t => [...Array(R.n).keys()].every(q => t.marks[K(r, q)] != null || !(t.ans[K(r, q)] || '').trim()));
        const st = r === S.cur ? (S.open ? '🟢' : '⏸') : r < S.cur ? (checked ? '✔' : '•') : '';
        return `<button class="${r === vr ? 'on' : ''} ${r === S.cur ? 'cur' : ''}" data-vr="${r}">${esc(R.name)} <small>${st}</small></button>`;
      }).join('');
      const teams = Object.values(S.teams), nsub = teams.filter(t => t.sub[S.cur]).length;
      const R = S.rounds[S.cur];
      $('#hctl').innerHTML = `<div class="kb-cur"><span class="dim">Сейчас:</span> <b>${esc(R.name)}</b> · ${R.n} ${plural(R.n, 'вопрос', 'вопроса', 'вопросов')} · ${fmt(R.pts)} ${plural(R.pts, 'балл', 'балла', 'баллов')} за ответ
          <span class="kb-state ${S.open ? 'on' : ''}">${S.open ? 'приём ответов открыт' : 'приём закрыт'}</span> <span class="dim">сдали бланк ${nsub} из ${teams.length}</span></div>
        <div class="btns">
          ${S.open ? `<button class="bad" data-h="close">⏹ Закрыть приём</button>` : `<button class="ok" data-h="open">▶ Открыть приём ответов</button>`}
          <span class="kb-timer">${S.timer ? `⏱ <b id="htimer">${clock(S.timer.end - Date.now())}</b> <button class="sm sec" data-h="t0">✕</button> <button class="sm sec" data-h="t+">+30 с</button>` : `⏱ ${[30, 60, 90, 120, 180].map(s => `<button class="sm sec" data-tm="${s}">${s < 60 ? s + ' с' : s / 60 + ' мин'}</button>`).join('')}`}</span>
          <label class="kb-chk"><input type="checkbox" id="hauto" ${S.autoClose ? 'checked' : ''}> закрыть приём, когда время выйдет</label>
          <span class="grow"></span>
          ${S.cur > 0 ? `<button class="sm sec" data-h="prev">← раунд</button>` : ''}
          ${S.cur < S.rounds.length - 1 ? `<button class="sec" data-h="next">Следующий раунд →</button>` : ''}
          <button class="${S.show ? 'warn' : 'sec'}" data-h="show">${S.show ? '🙈 Скрыть результаты' : '👀 Показать результаты командам'}</button>
        </div>`;
      $$('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === this.view));
      const main = $('#hmain');
      if (this.view === 't') main.innerHTML = this.tableHTML();
      else if (this.view === 'm') main.innerHTML = this.teamsHTML();
      else main.innerHTML = this.checkHTML(vr);
      if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
      window.scrollTo(0, sy);
    }
    checkHTML(r) {
      const S = this.S, R = S.rounds[r], teams = Object.entries(S.teams);
      if (!teams.length) return `<div class="kb-empty"><h2>Ждём команды</h2><p>Отправьте игрокам код <b class="kb-big">${esc(S.code)}</b>${inviteURL(S.code) ? ` или ссылку <a href="${esc(inviteURL(S.code))}" target="_blank">${esc(inviteURL(S.code))}</a>` : ' и этот же файл'}.</p></div>`;
      let h = `<div class="kb-qhead"><b>${esc(R.name)}</b> <span class="dim">— впишите правильный ответ, и совпадающие ответы команд подсветятся. Одинаковые ответы собраны в одну строку: отметка ставится всем сразу.</span>
        <button class="sm sec" data-h="autoall" data-r="${r}">✓ Засчитать все совпавшие с правильным</button></div>`;
      for (let q = 0; q < R.n; q++) {
        const groups = new Map(); let empty = [];
        for (const [id, t] of teams) {
          const v = (t.ans[K(r, q)] || '').trim();
          if (!v) { empty.push([id, t]); continue; }
          const g = FUZ.norm(v) || v; if (!groups.has(g)) groups.set(g, { text: v, list: [] }); groups.get(g).list.push([id, t]);
        }
        const key = S.key[K(r, q)] || '';
        const left = teams.filter(([, t]) => (t.ans[K(r, q)] || '').trim() && t.marks[K(r, q)] == null).length;
        h += `<div class="kb-q" data-q="${q}"><div class="kb-qn"><b>${q + 1}</b><input id="key-${r}-${q}" data-key="${r}.${q}" value="${esc(key)}" placeholder="правильный ответ (для подсказки)" autocomplete="off">${left ? `<span class="dim small">не проверено: ${left}</span>` : groups.size ? '<span class="kb-done">✔</span>' : ''}</div>`;
        const arr = [...groups.values()].sort((a, b) => b.list.length - a.list.length);
        for (const g of arr) {
          const ms = new Set(g.list.map(([, t]) => t.marks[K(r, q)])); const m = ms.size === 1 ? [...ms][0] : 'mix';
          const hint = key && FUZ.check(g.text, [key]);
          h += `<div class="kb-ans ${m === 1 ? 'm1' : m === 0.5 ? 'mh' : m === 0 ? 'm0' : ''} ${hint && m == null ? 'hint' : ''}"><div class="kb-at">${esc(g.text)}${hint && m == null ? ' <span class="kb-hint">похоже на верный</span>' : ''}</div>
            <div class="kb-at-teams">${g.list.map(([id, t]) => `<span class="kb-tm" title="${t.marks[K(r, q)] == null ? 'не проверено' : ''}">${esc(t.name)}</span>`).join('')}</div>
            <div class="kb-mk">${MARKS.map(([v, s, c, tt]) => `<button class="sm ${m === v ? c : 'sec'}" title="${tt}" data-mark="${v}" data-r="${r}" data-q="${q}" data-ids="${g.list.map(x => x[0]).join(',')}">${s}</button>`).join('')}</div></div>`;
        }
        if (empty.length) h += `<div class="kb-noans dim small">Без ответа: ${empty.map(([, t]) => esc(t.name)).join(', ')}</div>`;
        h += `</div>`;
      }
      return h;
    }
    tableHTML() {
      const S = this.S, tb = this.table();
      if (!tb.length) return `<div class="kb-empty"><h2>Пока нет команд</h2></div>`;
      return `<div class="kb-tablewrap"><table class="kb-table"><tr><th>#</th><th>Команда</th>${S.rounds.map((R, r) => `<th title="${esc(R.name)}">${r + 1}</th>`).join('')}<th>Бонус</th><th>Итого</th></tr>
        ${tb.map((x, i) => `<tr><td>${i + 1}</td><td class="kb-tn">${esc(x.name)}</td>${x.by.map((s, r) => `<td class="${r > S.cur ? 'dim' : ''}">${r > S.cur && !s ? '' : fmt(s)}</td>`).join('')}<td><input class="kb-bonus" type="number" step="0.5" data-bonus="${x.id}" value="${x.bonus || ''}" placeholder="0"></td><td class="kb-total">${fmt(x.total)}</td></tr>`).join('')}</table></div>
        <div class="btns"><button class="sec" data-h="csv">⬇ Скачать таблицу и ответы (CSV для Excel)</button><button class="sec" data-h="copy">📋 Скопировать итоги текстом</button></div>`;
    }
    teamsHTML() {
      const S = this.S, teams = Object.entries(S.teams);
      return `<div class="kb-teams">${teams.length ? teams.map(([id, t]) => `<div class="kb-team"><span class="kb-dot ${t.devs.length ? 'on' : ''}"></span><b>${esc(t.name)}</b>
        <span class="dim small">${t.devs.length ? 'в сети' + (t.devs.length > 1 ? ', устройств: ' + t.devs.length : '') : 'не в сети'}</span>
        <span class="dim small">${t.sub[S.cur] ? '· сдали бланк' : ''}</span><span class="grow"></span>
        ${t.sub[S.cur] ? `<button class="sm sec" data-unsub="${id}" title="Разрешить исправить бланк этого раунда">↩ Вернуть бланк</button>` : ''}
        <button class="sm sec" data-ren="${id}">✎</button><button class="sm bad" data-del="${id}">Удалить</button></div>`).join('') : '<p class="dim">Команд пока нет.</p>'}</div>
        <div class="kb-invite">${this.inviteHTML()}</div>`;
    }
    inviteHTML() {
      const u = inviteURL(this.S.code);
      return `<h3>Как позвать команды</h3><p>Код игры: <b class="kb-big">${esc(this.S.code)}</b></p>
        ${u ? `<p>Ссылка: <a href="${esc(u)}" target="_blank">${esc(u)}</a> <button class="sm sec" data-h="copylink">Копировать</button></p><div class="qr">${qrSVG(u)}</div>` : `<p class="dim">Игра открыта из файла, поэтому ссылки нет: отправьте командам этот же файл <b>kviz-blank.html</b> и код. Они открывают файл, выбирают «Я в команде» и вводят код.</p>`}`;
    }
    click(e) {
      const S = this.S, b = e.target.closest('button, [data-vr], #hcode'); if (!b) return;
      if (b.id === 'hcode') return modal(this.inviteHTML(), (ev) => { if (ev.target.closest('[data-h=copylink]')) copy(inviteURL(S.code)); });
      if (b.id === 'hmenu') return this.menu();
      if (b.dataset.vr != null) { this.vr = +b.dataset.vr; this.view = 'q'; return this.draw(); }
      if (b.dataset.view) { this.view = b.dataset.view; return this.draw(); }
      if (b.dataset.tm) { const len = +b.dataset.tm * 1000; S.timer = { end: Date.now() + len, len }; if (!S.open) S.open = true; return this.commit(); }
      if (b.dataset.mark != null) {
        const r = +b.dataset.r, q = +b.dataset.q, v = +b.dataset.mark;
        const ids = b.dataset.ids.split(','); const all = ids.every(id => S.teams[id].marks[K(r, q)] === v);
        for (const id of ids) { if (all) delete S.teams[id].marks[K(r, q)]; else S.teams[id].marks[K(r, q)] = v; }
        return this.commit();
      }
      if (b.dataset.del) { const t = S.teams[b.dataset.del]; if (confirm('Удалить команду «' + t.name + '» вместе с ответами?')) { for (const c of t.cids) { const l = this.links.get(c); if (l) l.send({ k: 'who', why: 'del' }); } delete S.teams[b.dataset.del]; this.commit(); } return; }
      if (b.dataset.ren) { const t = S.teams[b.dataset.ren]; const n = prompt('Новое название команды', t.name); if (n && n.trim()) { t.name = n.trim().slice(0, 40); this.commit(); } return; }
      if (b.dataset.unsub) { delete S.teams[b.dataset.unsub].sub[S.cur]; return this.commit(); }
      switch (b.dataset.h) {
        case 'open': S.open = true; this.vr = S.cur; SND.round(); return this.commit();
        case 'close': S.open = false; S.timer = null; this.vr = S.cur; SND.end(); return this.commit();
        case 't0': S.timer = null; return this.commit();
        case 't+': if (S.timer) { S.timer.end += 30000; S.timer.len += 30000; } return this.commit();
        case 'next': case 'prev': {
          if (b.dataset.h === 'next' && S.open && !confirm('Приём ответов в этом раунде ещё открыт. Закрыть его и перейти дальше?')) return;
          S.open = false; S.timer = null; S.cur += b.dataset.h === 'next' ? 1 : -1; this.vr = S.cur; this.view = 'q'; return this.commit();
        }
        case 'show': S.show = !S.show; return this.commit();
        case 'autoall': { const r = +b.dataset.r; let n = 0; for (const t of Object.values(S.teams)) for (let q = 0; q < S.rounds[r].n; q++) { const k = K(r, q); if (t.marks[k] == null && this.autoOf(r, q, (t.ans[k] || '').trim())) { t.marks[k] = 1; n++; } } toast(n ? 'Засчитано ответов: ' + n : 'Нет непроверенных ответов, совпавших с правильными'); return this.commit(); }
        case 'csv': return this.csv();
        case 'copy': return copy(this.table().map((x, i) => `${i + 1}. ${x.name} — ${fmt(x.total)}`).join('\n'));
      }
    }
    input(e) {
      const t = e.target;
      if (t.dataset.key) { this.S.key[t.dataset.key] = t.value; this.save(); clearTimeout(this.kT); this.kT = setTimeout(() => this.draw(), 500); }
    }
    change(e) {
      const t = e.target;
      if (t.id === 'hauto') { this.S.autoClose = t.checked; this.save(); }
      if (t.dataset.bonus) { this.S.teams[t.dataset.bonus].bonus = +String(t.value).replace(',', '.') || 0; this.commit(); }
    }
    menu() {
      const m = modal(`<h2>Игра</h2><div class="btns col">
        <button class="sec" data-m="title">✎ Переименовать игру</button>
        <button class="sec" data-m="rounds">⚙ Изменить число вопросов и баллы раундов</button>
        <button class="sec" data-m="diag">🔧 Проверка связи</button>
        <button class="sec" data-m="csv">⬇ Скачать CSV</button>
        <button class="bad" data-m="exit">🚪 Выйти в меню (игра сохранится)</button></div>`, ev => {
        const b = ev.target.closest('[data-m]'); if (!b) return; m.remove();
        const S = this.S;
        if (b.dataset.m === 'title') { const n = prompt('Название игры', S.title); if (n && n.trim()) { S.title = n.trim(); $('.kb-title').textContent = S.title; this.commit(); } }
        if (b.dataset.m === 'rounds') this.editRounds();
        if (b.dataset.m === 'diag') G.diag.open();
        if (b.dataset.m === 'csv') this.csv();
        if (b.dataset.m === 'exit') { this.save(); location.hash = ''; location.reload(); }
      });
    }
    editRounds() {
      const S = this.S;
      const m = modal(`<h2>Раунды</h2><table class="kb-rt"><tr><th>Раунд</th><th>Вопросов</th><th>Баллов</th></tr>${S.rounds.map((R, r) => `<tr><td><input data-en="${r}" value="${esc(R.name)}"></td><td><input type="number" min="1" max="40" data-eq="${r}" value="${R.n}"></td><td><input type="number" min="0.5" step="0.5" data-ep="${r}" value="${R.pts}"></td></tr>`).join('')}</table>
        <div class="btns"><button class="sm sec" data-e="add">+ раунд</button><span class="grow"></span><button class="ok" data-e="save">Сохранить</button></div>`, ev => {
        const b = ev.target.closest('[data-e]'); if (!b) return;
        if (b.dataset.e === 'add') { S.rounds.push({ name: 'Раунд ' + (S.rounds.length + 1), n: 7, pts: 1 }); m.remove(); return this.editRounds(); }
        $$('[data-en]').forEach(i => S.rounds[+i.dataset.en].name = i.value.trim() || 'Раунд');
        $$('[data-eq]').forEach(i => S.rounds[+i.dataset.eq].n = Math.max(1, Math.min(40, Math.round(+i.value || 1))));
        $$('[data-ep]').forEach(i => S.rounds[+i.dataset.ep].pts = Math.max(0.5, +String(i.value).replace(',', '.') || 1));
        m.remove(); this.commit();
      });
    }
    csv() {
      const S = this.S, tb = this.table(), c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const rows = [['Место', 'Команда', ...S.rounds.map(R => R.name), 'Бонус', 'Итого'].map(c).join(';')];
      tb.forEach((x, i) => rows.push([i + 1, x.name, ...x.by.map(fmt), fmt(x.bonus), fmt(x.total)].map(c).join(';')));
      rows.push('');
      rows.push(['Раунд', 'Вопрос', 'Правильный ответ', ...tb.map(x => x.name)].map(c).join(';'));
      S.rounds.forEach((R, r) => { for (let q = 0; q < R.n; q++) rows.push([R.name, q + 1, S.key[K(r, q)] || '', ...tb.map(x => { const t = S.teams[x.id], m = t.marks[K(r, q)]; const a = t.ans[K(r, q)] || ''; return a ? a + (m === 1 ? ' ✓' : m === 0.5 ? ' ½' : m === 0 ? ' ✗' : '') : ''; })].map(c).join(';')); });
      const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (S.title.replace(/[\\/:*?"<>|]+/g, '_') || 'kviz') + '_' + S.code + '.csv'; a.click();
    }
  }

  // =========================== КОМАНДА ===========================
  class Team {
    constructor(code, name) { this.code = code; this.name = name; this.V = null; this.vr = null; this.dirty = {}; this.sentT = {}; window.KT = this; }
    start() {
      document.body.innerHTML = `<div class="kb-app kb-player"><header class="kb-top"><div class="brand">Бланк<b>ответов</b></div><div class="kb-title" id="ptitle">${esc(this.name)}</div><div id="net" class="kb-net dim small"></div><button class="sm sec" id="pexit" title="Выйти">🚪</button></header>
        <main id="pmain"><div class="kb-empty"><h2>Подключаюсь к игре ${esc(this.code)}…</h2><p id="pstat" class="dim"></p></div></main></div>`;
      $('#pexit').onclick = () => { if (confirm('Выйти из бланка? Ответы останутся у ведущего, вернуться можно с тем же названием команды.')) { this.net.stop(); location.hash = ''; location.reload(); } };
      document.body.oninput = e => this.input(e);
      document.body.onclick = e => this.click(e);
      this.net = new G.ClientNet(this.code, cid, {
        status: s => { const p = $('#pstat'); if (p) p.textContent = s; const n = $('#net'); if (n) n.textContent = s; },
        open: via => { $('#net').textContent = via === 'p2p' ? '🟢 на связи' : '🟢 на связи (ретранслятор)'; this.net.send({ k: 'join', name: this.name }); this.flush(); },
        closed: () => { $('#net').textContent = '🟠 переподключаюсь…'; },
        upgraded: via => { $('#net').textContent = via === 'p2p' ? '🟢 на связи (напрямую)' : '🟢 на связи (ретранслятор)'; },
        msg: m => this.msg(m),
      });
      this.net.start();
      this.tickT = setInterval(() => this.tick(), 500);
    }
    msg(m) {
      if (m.k === 'who') { if (m.why === 'del') { this.V = null; $('#pmain').innerHTML = `<div class="kb-empty"><h2>Ведущий удалил вашу команду из игры</h2><p class="dim">Можно войти снова под другим названием.</p></div>`; return; } return this.net.send({ k: 'join', name: this.name }); }
      if (m.k !== 'st') return;
      const old = this.V; this.V = m; this.recv = Date.now();
      if (m.left != null) this.tEnd = Date.now() + m.left; else this.tEnd = null;
      if (!old || old.cur !== m.cur) this.vr = m.cur;
      // если наш черновик уже у ведущего — снимаем отметку «не отправлено»
      for (const k of Object.keys(this.dirty)) if ((m.ans[k] || '') === this.dirty[k]) delete this.dirty[k];
      const struct = !old || old.cur !== m.cur || old.open !== m.open || old.show !== m.show || JSON.stringify(old.rounds) !== JSON.stringify(m.rounds) || JSON.stringify(old.sub) !== JSON.stringify(m.sub) || JSON.stringify(old.marks) !== JSON.stringify(m.marks) || JSON.stringify(old.table) !== JSON.stringify(m.table) || old.name !== m.name || (old.left == null) !== (m.left == null);
      if (old && old.open !== m.open) SND[m.open ? 'round' : 'end']();
      if (struct) this.draw(); else this.sync();
    }
    tick() {
      const el = $('#ptimer'); if (!el || !this.tEnd) return;
      const left = this.tEnd - Date.now(); el.textContent = clock(left); el.parentElement.classList.toggle('low', left < 15000);
    }
    canEdit(r) { const V = this.V; return V && r === V.cur && V.open && !V.sub[r]; }
    draw() {
      const V = this.V; if (!V) return; const r = this.vr, R = V.rounds[r];
      $('#ptitle').textContent = V.name; document.title = V.title + ' — ' + V.name;
      const edit = this.canEdit(r);
      const status = r !== V.cur ? (r < V.cur ? 'Раунд прошёл' : 'Раунд ещё не начался') : V.sub[r] ? '✅ Бланк сдан. Ждём остальных.' : V.open ? '✍️ Пишите ответы — они сохраняются у ведущего сами.' : 'Приём ответов закрыт. Ждём ведущего.';
      let h = `<div class="kb-gtitle">${esc(V.title)}</div>
        <nav class="kb-tabs">${V.rounds.map((x, i) => `<button class="${i === r ? 'on' : ''} ${i === V.cur ? 'cur' : ''}" data-vr="${i}" ${i > V.cur ? 'disabled' : ''}>${esc(x.name)}</button>`).join('')}</nav>
        <div class="kb-pstat ${edit ? 'on' : ''}">${status}${V.devs > 1 ? ` <span class="dim small">· в команде на связи ${V.devs} ${plural(V.devs, 'устройство', 'устройства', 'устройств')}, бланк общий</span>` : ''}${r === V.cur && this.tEnd ? `<span class="kb-ptimer">⏱ <b id="ptimer">${clock(this.tEnd - Date.now())}</b></span>` : ''}</div>
        <div class="kb-blank">`;
      for (let q = 0; q < R.n; q++) {
        const k = K(r, q), v = this.dirty[k] ?? V.ans[k] ?? '';
        const mk = V.show && V.marks ? V.marks[k] : undefined;
        h += `<label class="kb-row ${mk === 1 ? 'm1' : mk === 0.5 ? 'mh' : mk === 0 ? 'm0' : ''}"><span class="kb-n">${q + 1}</span>
          <input id="a-${r}-${q}" data-k="${k}" value="${esc(v)}" ${edit ? '' : 'readonly'} maxlength="300" placeholder="${edit ? 'ответ' : ''}" autocomplete="off" enterkeyhint="next">
          <span class="kb-mark">${mk === 1 ? '✓' : mk === 0.5 ? '½' : mk === 0 ? '✗' : ''}</span></label>`;
      }
      h += `</div>`;
      if (edit) h += `<div class="btns"><span id="psave" class="dim small"></span><span class="grow"></span><button class="ok big" id="psub">📨 Сдать бланк</button></div><p class="dim small">После сдачи бланк этого раунда поменять нельзя. Если не успеете, ведущий соберёт то, что вписано, когда закроет приём.</p>`;
      if (V.show && V.table) {
        const my = V.table.find(x => x.me);
        h += `<h3 class="kb-h3">🏆 Таблица</h3>${my ? `<p>У вашей команды <b>${fmt(my.total)}</b> ${plural(my.total, 'балл', 'балла', 'баллов')}${V.marks ? `, в этом раунде ${fmt(my.by[r] || 0)}` : ''}.</p>` : ''}
          <div class="kb-tablewrap"><table class="kb-table"><tr><th>#</th><th>Команда</th>${V.rounds.map((x, i) => `<th>${i + 1}</th>`).join('')}<th>Итого</th></tr>${V.table.map((x, i) => `<tr class="${x.me ? 'me' : ''}"><td>${i + 1}</td><td class="kb-tn">${esc(x.name)}</td>${x.by.map((s, j) => `<td>${j > V.cur && !s ? '' : fmt(s)}</td>`).join('')}<td class="kb-total">${fmt(x.total)}</td></tr>`).join('')}</table></div>`;
      }
      const keep = document.activeElement && document.activeElement.id ? { id: document.activeElement.id, s: document.activeElement.selectionStart } : null;
      $('#pmain').innerHTML = h;
      if (keep) { const el = document.getElementById(keep.id); if (el && !el.readOnly) { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
      this.sync();
    }
    // обновить поля, которые сейчас не редактируются (ответы товарищей по команде)
    sync() {
      const V = this.V; if (!V) return;
      $$('.kb-blank input').forEach(i => { if (document.activeElement === i) return; const k = i.dataset.k; const v = this.dirty[k] ?? V.ans[k] ?? ''; if (i.value !== v) i.value = v; });
      const s = $('#psave'); if (s) { const n = Object.keys(this.dirty).length; s.textContent = n ? '⏳ сохраняю…' : '✓ всё сохранено у ведущего'; }
    }
    input(e) {
      const i = e.target; if (!i.dataset.k || i.readOnly) return;
      this.dirty[i.dataset.k] = i.value; this.sync();
      clearTimeout(this.sentT[i.dataset.k]); this.sentT[i.dataset.k] = setTimeout(() => this.flush(), 350);
    }
    flush() {
      if (!this.net || !this.net.send || !this.V) return;
      for (const [k, v] of Object.entries(this.dirty)) { const [r, q] = k.split('.').map(Number); if (this.canEdit(r)) this.net.send({ k: 'ans', r, q, t: v }); else delete this.dirty[k]; }
      clearTimeout(this.retryT); if (Object.keys(this.dirty).length) this.retryT = setTimeout(() => this.flush(), 3000);
    }
    click(e) {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.vr != null) { this.vr = +b.dataset.vr; return this.draw(); }
      if (b.id === 'psub') {
        const V = this.V, r = this.vr, R = V.rounds[r];
        const empty = [...Array(R.n).keys()].filter(q => !String(this.dirty[K(r, q)] ?? V.ans[K(r, q)] ?? '').trim()).length;
        if (!confirm(empty ? `Без ответа ${empty} ${plural(empty, 'вопрос', 'вопроса', 'вопросов')}. Всё равно сдать бланк?` : 'Сдать бланк? Исправить ответы после этого будет нельзя.')) return;
        this.flush(); setTimeout(() => this.net.send({ k: 'submit', r }), 300);
      }
    }
  }
  // Enter в поле ответа → следующее поле
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('.kb-blank input')) return;
    e.preventDefault(); const all = $$('.kb-blank input'); const i = all.indexOf(e.target); if (all[i + 1]) all[i + 1].focus(); else e.target.blur();
  });

  function clock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Скопировано'), () => prompt('Скопируйте:', text)); }
  function qrSVG(text) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (e) { return ''; } }

  // автозапуск: ведущий после обновления страницы сразу возвращается в игру
  if (location.hash === '#host' && LS.get('kb-host', null)) new Host(LS.get('kb-host')).start();
  else landing();
  Object.assign(G, { KBHost: Host, KBTeam: Team });
})();

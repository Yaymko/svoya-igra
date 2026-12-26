'use strict';
// Интерфейс участника: игрок, зритель, ведущий (панель), владелец комнаты.
(function () {
  const { $, $$, esc, LS, SND } = G;

  const keyName = c => ({ Space: 'Пробел', Enter: 'Enter', ShiftLeft: 'Левый Shift', ShiftRight: 'Правый Shift', ControlLeft: 'Левый Ctrl', ControlRight: 'Правый Ctrl', AltLeft: 'Левый Alt', AltRight: 'Правый Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Numpad0: 'Num 0', NumpadEnter: 'Num Enter' }[c] || c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num '));
  class Client {
    constructor(o) {
      Object.assign(this, o); // cid, code, send(msg), isOwnerPage
      this.P = null; this.X = null; this.chat = []; this.unread = 0; this.lastStage = ''; this.lastActions = ''; this.lastPanel = ''; this.falseUntil = 0; this.mediaGot = new Set();
      this.sideTab = 'chat'; this.netMode = '';
      this.layout();
    }
    get me() { return this.P ? this.P.members.find(m => m.id === this.cid) : null; }
    get isHost() { const P = this.P; if (!P) return false; if (this.X) return true; const sh = P.members.some(m => m.role === 'showman' && m.online); return P.owner === this.cid && (P.rules.auto || !sh) ? false : false; }
    get isAdmin() { return this.P && this.P.owner === this.cid; }

    layout() {
      document.body.innerHTML = `<div id="app">
        <header id="top"><div class="brand">Своя<b>игра</b></div><div id="tinfo" class="grow"></div><span id="net" class="chip">…</span>
          <button id="b-invite" class="tb">🔗 <span>Пригласить</span></button><button id="b-side" class="tb">💬<i id="unread"></i></button><button id="b-mute" class="tb" title="Звук">${SND.muted ? '🔇' : '🔊'}</button><button id="b-menu" class="tb" title="Профиль и настройки">☰</button><button id="b-exit" class="tb" title="Выйти в главное меню">🚪</button></header>
        <div id="body"><main id="stagewrap"><div id="stage"><div class="intro"><h1>Подключение…</h1></div></div><div id="sline" class="off"></div></main>
          <aside id="side"><div class="stabs"><button data-tab="host" id="tab-host">🎤 Управление</button><button data-tab="chat" id="tab-chat">💬 Чат</button></div>
            <div id="hostpanel"></div><div id="chatbox"><div id="chatlog"></div><form id="chatf"><input id="chatin" maxlength="300" placeholder="Сообщение…" autocomplete="off"><button>➤</button></form></div></aside></div>
        <div id="timer" class="off"><i></i><span></span></div>
        <div id="players"></div><div id="actions"></div></div>`;
      this.bind();
    }
    bind() {
      $('#b-invite').onclick = () => this.invite();
      const applyVol = () => { $('#b-mute').textContent = SND.muted || !SND.vol ? '🔇' : '🔊'; $$('audio,video').forEach(m => { m.muted = !!SND.muted; m.volume = SND.vol; }); };
      $('#b-exit').onclick = () => this.leave();
      $('#b-mute').onclick = e => {
        e.stopPropagation(); let pop = $('#volpop'); if (pop) { pop.hidden = !pop.hidden; return; }
        pop = document.createElement('div'); pop.id = 'volpop'; pop.className = 'volpop';
        pop.innerHTML = `<label>🎵 Музыка и видео <b id="vv">${Math.round(SND.vol * 100)}%</b><input type="range" min="0" max="100" value="${Math.round(SND.vol * 100)}" id="vvol"></label>
          <label>🔔 Звуки игры <b id="vf">${Math.round(SND.fx * 100)}%</b><input type="range" min="0" max="100" value="${Math.round(SND.fx * 100)}" id="vfx"></label>
          <label class="chk"><input type="checkbox" id="vmute" ${SND.muted ? 'checked' : ''}> Выключить весь звук</label>
          <label class="chk"><input type="checkbox" id="vshow" ${LS.get('si-show', true) ? 'checked' : ''}> 🎉 Шоу-эффекты (конфетти, тряска)</label>`;
        document.body.appendChild(pop);
        const r = $('#b-mute').getBoundingClientRect(); pop.style.top = (r.bottom + 6) + 'px'; pop.style.right = Math.max(6, innerWidth - r.right) + 'px';
        pop.querySelector('#vvol').oninput = ev => { SND.vol = ev.target.value / 100; LS.set('si-vol', SND.vol); pop.querySelector('#vv').textContent = ev.target.value + '%'; applyVol(); };
        pop.querySelector('#vfx').oninput = ev => { SND.fx = ev.target.value / 100; LS.set('si-fx', SND.fx); pop.querySelector('#vf').textContent = ev.target.value + '%'; };
        pop.querySelector('#vshow').onchange = ev => LS.set('si-show', ev.target.checked);
        pop.querySelector('#vmute').onchange = ev => { SND.muted = ev.target.checked; LS.set('si-muted', SND.muted); applyVol(); };
        document.addEventListener('pointerdown', ev => { if (!pop.contains(ev.target) && ev.target.id !== 'b-mute') pop.hidden = true; }, true);
      };
      applyVol();
      $('#b-side').onclick = () => { document.body.classList.toggle('side-open'); this.setTab(this.isHost || this.isAdmin ? this.sideTab : 'chat'); };
      $('#b-menu').onclick = () => this.menu();
      $$('.stabs button').forEach(b => b.onclick = () => this.setTab(b.dataset.tab));
      $('#chatf').onsubmit = e => { e.preventDefault(); const t = $('#chatin').value.trim(); if (t) { this.send({ k: 'chat', text: t }); $('#chatin').value = ''; } };
      $('#stage').addEventListener('click', e => this.stageClick(e));
      $('#actions').addEventListener('click', e => this.actionClick(e));
      $('#actions').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.enter) { e.preventDefault(); const b = $('#' + e.target.dataset.enter); b && b.click(); } });
      $('#hostpanel').addEventListener('click', e => this.panelClick(e));
      $('#hostpanel').addEventListener('change', e => this.panelChange(e));
      $('#players').addEventListener('click', e => { const c = e.target.closest('[data-pid]'); if (c && (this.isHost || this.isAdmin)) this.playerMenu(c.dataset.pid); });
      document.addEventListener('keydown', e => {
        if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('.modal')) return;
        if (e.code === 'ArrowRight' && this.isHost) { e.preventDefault(); this.send({ k: 'host', a: 'next' }); return; }
        if (e.code === (LS.get('si-buzzkey', 'Space')) && (e.target.tagName !== 'BUTTON' || e.code !== 'Space')) { e.preventDefault(); this.doBuzz(); }
      });
      // запасная кнопка «Ответить» на мышке (по умолчанию правая), выбирается в профиле
      const mouseBtn = () => ({ right: 2, middle: 1 })[LS.get('si-buzzmouse', 'right')];
      const playing = () => { const me = this.me; return me && me.role === 'player' && this.P && this.P.v === 'question'; };
      document.addEventListener('mousedown', e => { if (e.button !== mouseBtn() || !playing() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.closest('.modal,#side')) return; e.preventDefault(); this.doBuzz(); });
      document.addEventListener('contextmenu', e => { if (mouseBtn() === 2 && playing() && !/INPUT|TEXTAREA/.test(e.target.tagName) && !e.target.closest('.modal,#side')) e.preventDefault(); });
      document.addEventListener('auxclick', e => { if (e.button === 1 && mouseBtn() === 1 && playing()) e.preventDefault(); });
      this.setTab('chat');
    }
    setTab(t) { this.sideTab = t; $$('.stabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $('#hostpanel').style.display = t === 'host' ? '' : 'none'; $('#chatbox').style.display = t === 'chat' ? '' : 'none'; if (t === 'chat') { this.unread = 0; this.drawUnread(); const l = $('#chatlog'); l.scrollTop = l.scrollHeight; } }
    drawUnread() { const u = $('#unread'); if (u) u.textContent = this.unread ? this.unread : ''; }

    // ---------- входящие ----------
    deliver(d) {
      if (!d || typeof d !== 'object') return;
      switch (d.k) {
        case 'welcome': this.chat = d.chat || []; this.drawChat(); if (d.id) this.cid = d.id; break;
        case 'state': {
          const first = !this.P; const prev = this.P; this.P = d.P; this.X = d.X; this.Pat = Date.now();
          if (first && (this.isHost || this.isAdmin)) this.setTab('host');
          if (prev && prev.v !== d.P.v && d.P.v === 'question') this.falseUntil = 0;
          this.paint(); if (G.fx) G.fx.onState(prev, d.P); if (G.stats) try { G.stats.track(prev, d.P, this.cid); } catch (e) {} break;
        }
        case 'media': G.setMedia(d.key, d.data, d.mime); this.mediaGot.add(d.key); this.drawTop(); break;
        case 'chat': this.chat.push(d.m); if (this.chat.length > 150) this.chat.shift(); this.addChatLine(d.m); if (this.sideTab !== 'chat' || !document.body.classList.contains('side-open') && innerWidth < 900) { this.unread++; this.drawUnread(); } break;
        case 'react': G.flyEmoji(d.e, d.name); break;
        case 'sfx': if (SND[d.s]) SND[d.s](); break;
        case 'replay': G.replayMedia(); break;
        case 'denied': { const p = prompt(d.why === 'bad' ? 'Неверный пароль. Пароль комнаты:' : 'Комната с паролем. Введите пароль:', ''); if (p == null) { location.href = './'; return; } LS.set('si-pwd-' + this.code, p.trim()); if (this.resendHello) this.resendHello(); break; }
        case 'kick': this.kicked = true; document.body.innerHTML = '<div class="landing"><div class="card"><h1>Ведущий удалил вас из игры</h1><p><a href="./">На главную</a></p></div></div>'; this.onKick && this.onKick(); break;
      }
    }
    setNet(mode, text) { this.netMode = mode; const n = $('#net'); if (!n) return; n.textContent = text || (mode === 'p2p' ? '🟢 напрямую' : mode === 'relay' ? '🟡 через ретранслятор' : mode === 'host' ? '🟢 вы — сервер' : '…'); n.title = mode === 'relay' ? 'Прямое соединение не прошло, данные идут через зашифрованный ретранслятор. Медиа может грузиться дольше.' : ''; }
    status(t) { if (!this.P) $('#stage').innerHTML = `<div class="intro"><h1>Подключение</h1><p class="sub">${esc(t)}</p></div>`; this.setNet('', '…'); toast && 0; }

    // ---------- чат ----------
    chatLine(m) {
      const t = new Date(m.t || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (m.sys) return `<div class="cl sys"><i>${t}</i> ${esc(m.text)}</div>`;
      return `<div class="cl"><i>${t}</i> <b style="color:${esc(m.color || '#fff')}">${esc(m.avatar || '')} ${esc(m.name)}</b> ${esc(m.text)}</div>`;
    }
    drawChat() { const l = $('#chatlog'); if (!l) return; l.innerHTML = this.chat.map(m => this.chatLine(m)).join(''); l.scrollTop = l.scrollHeight; }
    addChatLine(m) { const l = $('#chatlog'); if (!l) return; const near = l.scrollHeight - l.scrollTop - l.clientHeight < 80; l.insertAdjacentHTML('beforeend', this.chatLine(m)); if (near) l.scrollTop = l.scrollHeight; }

    // ---------- отрисовка ----------
    paint() {
      const P = this.P; if (!P) return;
      document.body.classList.toggle('is-host', this.isHost || this.isAdmin);
      G.setTimer(P.timer);
      // пауза ведущего или игрок отвечает — вопрос замирает: текст, проявление картинки, звук и видео
      const frozen = !!P.paused || (P.v === 'question' && P.mode === 'simple' && !!P.answerer);
      document.body.classList.toggle('paused', frozen);
      if (frozen && !this.wasFrozen) $$('#stage audio,#stage video').forEach(m => { if (!m.paused) { m.dataset.want = 1; m.pause(); } });
      if (!frozen && this.wasFrozen && P.v === 'question') $$('#stage audio[data-auto],#stage video[data-auto]').forEach(m => m.dataset.ok && !m.ended && !m.closest('.tw-hide') && (m.currentTime > 0 || m.dataset.want) && G.playEl(m));
      this.wasFrozen = frozen;
      let pz = $('#pause');
      if (P.paused && !pz) { pz = document.createElement('div'); pz.id = 'pause'; pz.className = 'pausebar'; pz.textContent = '⏸ Пауза'; $('#stagewrap').appendChild(pz); }
      if (!P.paused && pz) pz.remove();
      if (P.toast && P.toast.id !== this.toastId) { this.toastId = P.toast.id; G.toast(P.toast.text, 6000); }
      const meObj = this.me; const me = { id: this.cid, host: this.isHost, delMode: !!this.delMode && P.v === 'board' };
      const h = G.stageHTML(P, me), hk = h.replace(/ ld"/g, '"');
      if (hk !== this.lastStage) {
        this.lastStage = hk; G.stopTypewriter();
        const st = $('#stage'); st.innerHTML = h; st.scrollTop = 0; st.dataset.v = P.v;
        if (P.v === 'question' && P.rules.partialImg) st.dataset.pimg = (+P.rules.partialT || 3) * 1000; else delete st.dataset.pimg;
        const twKey = P.v === 'question' && P.head ? P.head.theme + '|' + P.head.price + '|' + (P.round && P.round.i) : null;
        if (P.v === 'question' && (P.read || P.readLeft != null)) { const left = P.read ? (P.paused ? P.read.rem : P.read.rem - (Date.now() - (this.Pat || Date.now()))) : P.readLeft, tot = P.read ? P.read.tot : (this.readTot || left); this.readTot = tot; G.typewrite(st, P.rules.speed, twKey, Math.max(0, tot - left)); }
        else if (P.v === 'question' && st.querySelector('[data-hold],[data-waitend]')) G.typewrite(st, 0, twKey, 1e9);
        this.twKey = twKey; this.seqSkipSeen = P.seqSkip || 0;
        G.revealImgs(st);
        G.fillMedia();
      }
      if (P.v === 'question' && (P.seqSkip || 0) > (this.seqSkipSeen || 0)) { for (let k = this.seqSkipSeen || 0; k < P.seqSkip; k++) G.twSkip(); this.seqSkipSeen = P.seqSkip; }
      $$('#stage .opt[data-opt]').forEach(x => x.classList.toggle('bad', P.v === 'question' && !P.textMode && (P.buzz.badOpts || []).includes(x.dataset.opt)));
      G.pauseTypewriter(P.v === 'question' && (!!P.paused || (P.mode === 'simple' && !!P.answerer)));
      this.drawSline(); this.drawPlayers(); this.drawActions(); this.drawTop(); this.drawHostPoints(); this.drawJudge();
      $('#stage').classList.toggle('hideimg', !!(P.rules.hideImg && P.v === 'question' && P.answerer && P.mode === 'simple'));
      if (this.isHost || this.isAdmin) this.drawPanel();
      $('#tab-host').style.display = this.isHost || this.isAdmin ? '' : 'none';
      if (!(this.isHost || this.isAdmin) && this.sideTab === 'host') this.setTab('chat');
      if (meObj && meObj.role === 'player' && P.v === 'board' && P.chooser === this.cid && this.lastChooseNotice !== P.round.i + ':' + Object.keys(P.marks).length + P.v) { this.lastChooseNotice = P.round.i + ':' + Object.keys(P.marks).length + P.v; }
    }
    drawJudge() {
      const P = this.P, X = this.X; let d = $('#jdlg');
      const id = P.answerer, key = id + '|' + (P.head ? P.head.theme + P.head.price : '') + '|' + (P.buzz.wrong || []).length + '|' + (P.said || '');
      const show = this.isHost && X && P.rules.judgeDlg !== false && !P.rules.auto && P.v === 'question' && id && !P.marks[id] && !P.textMode && this.jdlgHide !== key;
      if (!show) { if (d) d.remove(); return; }
      if (d && d.dataset.key === key) return;
      if (d) d.remove();
      const m = P.members.find(x => x.id === id) || { name: '?', avatar: '' };
      const base = P.mode === 'noRisk' ? (+P.head.price || 0) * 2 : +P.head.price || 0;
      const a = (X.answers || {})[id] || {}; const said = a.text || (a.opt ? 'вариант ' + a.opt : '') || (a.pt ? ((X.hints || {})[id] ? '🎯 попал в точку' : '✗ мимо точки') : '');
      d = document.createElement('div'); d.id = 'jdlg'; d.className = 'jdlg'; d.dataset.key = key;
      const K = (ok, k, t) => `<button class="mkb ${ok ? 'ok' : 'bad'}" data-ok="${ok}" data-k="${k}">${t}<small>${ok ? '+' : '−'}${Math.round(base * k)}</small></button>`;
      d.innerHTML = `<div class="jhead">${m.avatar} <b>${esc(m.name)}</b> отвечает${P.head && P.head.price !== '' ? ` · ${esc(String(P.head.price))}` : ''}<button class="jx" data-x title="Скрыть">✕</button></div>
        <div class="jsaid ${said ? '' : 'wait'}">${said ? `${esc(m.name)} ответил: <b>«${esc(said)}»</b>${a.pt ? '' : (X.hints || {})[id] ? ' <em class="okc">🤖 похоже на верный</em>' : ' <em class="badc">🤖 не похоже</em>'}` : `✍ ${esc(m.name)} отвечает голосом или ещё пишет…`}</div>
        <div class="jright">✔ ${(X.right || []).map(esc).join(' / ') || '—'}</div>
        <div class="jrow">${K(1, 0.5, '½ верно')}${K(1, 1, '✓ Верно')}${K(1, 2, '×2 верно')}</div>
        <div class="jrow">${K(0, 0.5, '½ неверно')}${K(0, 1, '✗ Неверно')}${K(0, 2, '×2 неверно')}</div>
        <div class="jrow jz"><button class="mkb warn" data-ok="0" data-k="1" data-z="1">0 · Пас<small>без начисления</small></button></div>
        <div class="jrow jc"><input type="number" id="jamt" value="${base}" step="50"><button class="ok" data-amt="1">+ своё</button><button class="bad" data-amt="0">− своё</button></div>`;
      d.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.x != null) { this.jdlgHide = key; d.remove(); return; }
        if (b.dataset.amt != null) { const v = Math.abs(+$('#jamt').value || 0); if (!v) return; this.send({ k: 'host', a: 'mark', id, ok: b.dataset.amt === '1', amt: v }); return; }
        if (b.dataset.k) this.send({ k: 'host', a: 'mark', id, ok: b.dataset.ok === '1', x: +b.dataset.k, z: b.dataset.z === '1' });
      });
      $('#stagewrap').appendChild(d);
    }
    drawHostPoints() {
      const P = this.P, X = this.X; G.$$('.hpp').forEach(e => e.remove());
      if (!X || P.v !== 'question' || !P.point) return;
      const box = $('#stage .pt'); if (!box) return;
      const r = (X.right[0] || '').split(',').map(Number);
      let h = '';
      if (r.length >= 2 && !isNaN(r[0])) h += `<div class="mk hpp" title="Правильное место (видите только вы)" style="left:${r[0] * 100}%;top:${r[1] * 100}%;opacity:.75"></div>`;
      for (const [id, a] of Object.entries(X.answers || {})) if (a.pt) h += `<div class="pp hpp ${(X.hints || {})[id] ? 'r' : 'w'}" style="left:${a.pt[0] * 100}%;top:${a.pt[1] * 100}%"><span>${esc(G.nameOf(P, id))}</span></div>`;
      box.insertAdjacentHTML('beforeend', h);
    }
    drawTop() {
      const P = this.P; if (!P) return;
      const media = P.roundKeys ? ` · медиа ${Math.min(this.mediaGot.size, P.roundKeys)}/${P.roundKeys}` : '';
      $('#tinfo').innerHTML = `<b>${esc(P.pkg.name)}</b><span class="dim">${P.round && P.v !== 'lobby' ? ' · ' + esc(P.round.name) : ''}${this.netMode === 'host' ? '' : media}</span>`;
    }
    drawSline() {
      const P = this.P, el = $('#sline'); let t = '';
      if (P.v === 'question') {
        if (P.lastJudge && !P.lastJudge.ok && Date.now() - P.lastJudge.n < 6000 && P.mode === 'simple' && !P.answerer) t = `${P.lastJudge.z ? '0️⃣' : '❌'} ${esc(G.nameOf(P, P.lastJudge.id))}${P.lastJudge.text ? ': «' + esc(P.lastJudge.text) + '»' : ''} — ${P.lastJudge.z ? 'пас, без штрафа' : 'неверно'}`;
        else if (P.answerer && P.mode === 'simple') t = `🔔 Отвечает ${G.avHTML(P, P.answerer)} <b>${esc(G.nameOf(P, P.answerer))}</b>${P.said ? `: <span class="said">«${esc(P.said)}»</span>` : ''}`;
        else if (P.answerer) t = `Отвечает ${G.avHTML(P, P.answerer)} <b>${esc(G.nameOf(P, P.answerer))}</b>${P.said ? `: <span class="said">«${esc(P.said)}»</span>` : ''}`;
        else if (P.textMode) t = `✍️ Ответили: ${P.answered.length} из ${P.eligible.length}`;
        else if (P.mode === 'simple' && !P.buzz.open) t = P.read ? '📖 Читаем вопрос…' : (P.rules.manualBuzz ? '⏳ Кнопка откроется по сигналу ведущего' : '');
        else if (P.mode === 'simple' && P.buzz.open) t = '🔔 Кнопка открыта!';
      } else if (P.v === 'answer' && P.lastJudge && !P.textMode) {
        const j = P.lastJudge; t = `${j.ok ? '✅' : '❌'} ${esc(G.nameOf(P, j.id))}${j.text ? ': «' + esc(j.text) + '»' : ''} ${j.d ? (j.d > 0 ? '+' : '') + j.d : ''}`;
      } else if (P.v === 'board' && P.picking && P.board[P.picking.t]) t = `🎯 <b>${esc(P.board[P.picking.t].name)}</b> за <b>${esc(String(P.board[P.picking.t].cells[P.picking.q].p))}</b>`;
      else if (P.v === 'board') t = P.chooser ? `Выбирает ${G.avHTML(P, P.chooser)} <b>${esc(G.nameOf(P, P.chooser))}</b>` : '';
      if (P.appeal) t = `⚖️ Апелляция ${esc(G.nameOf(P, P.appeal.id))}: проголосовали ${P.appeal.n} из ${P.appeal.voters.length}`;
      el.innerHTML = t; el.classList.toggle('off', !t);
    }
    drawPlayers() {
      const P = this.P;
      const show = P.members.filter(m => m.role !== 'spectator');
      const specs = P.members.filter(m => m.role === 'spectator');
      const first = P.v === 'question' ? P.answerer : null;
      const card = m => {
        const cls = [m.role === 'showman' ? 'sm' : '', m.id === P.chooser && m.role === 'player' ? 'ch' : '', m.id === first ? 'bz' : '', m.online ? '' : 'off', P.marks[m.id] || '', m.id === this.cid ? 'me' : ''].join(' ');
        const badge = m.role === 'showman' ? '🎤' : (P.v === 'question' && P.textMode && P.answered && P.answered.includes(m.id) ? '✍️' : P.v === 'stakes' && P.staked && P.staked.includes(m.id) ? '💰' : m.id === P.chooser ? '👑' : '');
        return `<div class="pc ${cls}" data-pid="${esc(m.id)}" style="--c:${esc(m.color)}"><span class="av">${m.avatar}</span><div class="pn"><b>${esc(m.name)}</b>${m.role === 'showman' ? '<small>ведущий</small>' : `<span class="sc">${m.score}</span>`}</div>${badge ? `<i class="bd">${badge}</i>` : ''}</div>`;
      };
      const spec = specs.length ? `<div class="specs" title="${esc(specs.map(s => s.name).join(', '))}">👀 ${specs.length}</div>` : '';
      let h = show.map(card).join('') + spec;
      if (P.rules && P.rules.teams) {
        // командный режим: игроки сгруппированы, у каждой команды общий счёт
        const n = Math.min(4, Math.max(2, P.rules.teams));
        h = show.filter(m => m.role !== 'player').map(card).join('') + G.TEAMS.slice(0, n).map((t, i) => { const ms = show.filter(m => m.role === 'player' && (m.team || 0) === i); return `<div class="team" style="--tc:${t.c}"><div class="tname">${t.i} ${t.n}<b>${ms.reduce((a, m) => a + m.score, 0)}</b></div><div class="tmem">${ms.map(card).join('') || '<span class="dim small">пусто</span>'}</div></div>`; }).join('') + spec;
      }
      if (h !== this.lastPlayers) { this.lastPlayers = h; $('#players').innerHTML = h; }
    }

    teamOut() { const P = this.P; if (!P || !P.rules.teams) return false; const me = P.members.find(m => m.id === this.cid); if (!me) return false; return P.buzz.wrong.some(w => { const x = P.members.find(m => m.id === w); return x && (x.team || 0) === (me.team || 0); }); }
    // ---------- панель действий игрока ----------
    actionsHTML() {
      const P = this.P, me = this.me; if (!me) return '';
      const id = this.cid, isP = me.role === 'player';
      const reacts = `<div class="reacts">${G.REACTIONS.map(e => `<button class="re" data-react="${e}">${e}</button>`).join('')}</div>`;
      let main = '';
      const ansInput = (ph) => {
        if (P.atype === 'select' && P.opts) return `<div class="optbtns">${P.opts.map(o => `<button class="obtn ${(P.buzz.badOpts || []).includes(o.l) ? 'bad' : ''}" ${(P.buzz.badOpts || []).includes(o.l) ? 'disabled' : ''} data-optsend="${esc(o.l)}">${esc(o.l)}</button>`).join('')}</div>`;
        if (P.atype === 'point') return `<span class="st">👆 Кликните по картинке, чтобы указать место</span>`;
        return `<input id="ain" class="ain" placeholder="${esc(ph || 'Ваш ответ…')}" maxlength="300" data-enter="asend" autocomplete="off"><button class="ok" id="asend">Ответить</button>`;
      };
      if (me.role === 'spectator') main = `<span class="st">Вы зритель.</span>${P.v === 'lobby' ? '<button class="sec" data-act="sit">Сесть играть</button>' : ''}`;
      else if (me.role === 'showman') main = `<span class="st">Вы ведущий — управление справа${innerWidth < 900 ? ' (кнопка 💬)' : ''}</span>`;
      else if (P.appeal && P.appeal.voters.includes(id) && !P.appeal.voted.includes(id)) main = `<span class="st">⚖️ Засчитать ответ ${esc(G.nameOf(P, P.appeal.id))}?</span><button class="ok" data-vote="1">Да</button><button class="bad" data-vote="0">Нет</button>`;
      else if (P.v === 'question' && P.mode === 'simple') {
        if (P.answerer === id) main = P.rules.auto ? ansInput() : `<span class="st">🔔 Ваш ответ! Говорите голосом или напишите:</span>${ansInput()}`;
        else if (P.buzz.wrong.includes(id)) main = '<span class="st">Вы уже отвечали на этот вопрос</span>';
        else if (this.teamOut()) main = '<span class="st">Ваша команда уже ответила неверно — ждём других</span>';
        else if (P.answerer) main = `<span class="st">Отвечает ${esc(G.nameOf(P, P.answerer))}…</span>`;
        else if ((P.buzz.pass || []).includes(id)) main = '<span class="st">🙅 Вы спасовали — ждём остальных</span>';
        else main = `<button class="buzz ${P.buzz.open ? '' : 'closed'}" id="buzz">🔔 ОТВЕТИТЬ</button><button class="sec pass" data-act="pass" title="Не знаю — пропустить">🙅 Пас</button><span class="st small">${P.buzz.open ? 'или клавиша ' + esc(keyName(LS.get('si-buzzkey', 'Space'))) + (({ right: 'правая кнопка мыши', middle: 'колёсико мыши', off: '' })[LS.get('si-buzzmouse', 'right')] ? ', ' + ({ right: 'правая кнопка мыши', middle: 'колёсико мыши', off: '' })[LS.get('si-buzzmouse', 'right')] : '') : 'ждите — раньше времени будет фальстарт'}</span>`;
      } else if (P.v === 'question' && P.textMode) {
        if (!P.eligible.includes(id)) main = '<span class="st">В этом вопросе вы не участвуете (нужен счёт больше нуля)</span>';
        else main = (P.answered.includes(id) ? '<span class="st ok">✓ ответ принят, можно изменить</span>' : '') + ansInput();
      } else if (P.v === 'question' && P.answerer === id) main = (P.rules.auto ? '' : '<span class="st">Ваш ответ — голосом или напишите:</span>') + ansInput();
      else if (P.v === 'question' && P.answerer) main = `<span class="st">Отвечает ${esc(G.nameOf(P, P.answerer))}</span>`;
      else if (P.v === 'stakes') {
        if (P.eligible && P.eligible.includes(id) && me.score <= 0) main = `<span class="st ok">Ваша ставка — 1 (счёт ${me.score})</span>`;
        else if (P.eligible && P.eligible.includes(id)) main = `<span class="st">Ставка (1–${me.score}):</span><input id="stk" type="number" min="1" max="${me.score}" value="${Math.min(me.score, Math.max(1, Math.round(me.score / 2)))}" data-enter="ssend"><button class="sec" data-all="1">Всё</button><button class="ok" id="ssend">${P.staked.includes(id) ? 'Изменить' : 'Поставить'}</button>${P.staked.includes(id) ? '<span class="st ok">✓</span>' : ''}`;
        else main = '<span class="st">Ставят игроки со счётом больше нуля</span>';
      } else if (P.v === 'auction' && P.auction.turn === id) {
        const o = P.auction.opts;
        main = `<span class="st">Ваш ход в аукционе:</span>${o.canBid ? `<input id="bidv" type="number" min="${o.minBid}" max="${me.score}" value="${o.minBid}" data-enter="bsend" style="width:110px"><button class="ok" id="bsend">Ставка</button>` : ''}${o.canAll ? `<button class="warn" data-bid="allin">Ва-банк (${o.all})</button>` : ''}<button class="sec" data-bid="pass">Пас</button>`;
      } else if (P.v === 'auction') main = `<span class="st">Торгуется ${esc(G.nameOf(P, P.auction.turn))}…</span>`;
      else if (P.v === 'catPrice' && P.answerer === id) main = `<span class="st">Выберите цену ${P.catRange.min}–${P.catRange.max}:</span><input id="cpv" type="number" min="${P.catRange.min}" max="${P.catRange.max}" step="${P.catRange.step || 1}" value="${P.catRange.max}" data-enter="cpsend"><button class="ok" id="cpsend">ОК</button>`;
      else if (P.v === 'cat' && P.cat.from === id) main = '<span class="st">🐱 Выберите на экране, кому отдать кота</span>';
      else if (P.v === 'board' && P.chooser === id) main = '<span class="st hl">👑 Ваш выбор — нажмите на вопрос на табло</span>';
      else if (P.v === 'finalRemove' && P.removeTurn === id) main = '<span class="st hl">🗑 Ваша очередь — нажмите тему, которую убрать</span>';
      else if (P.v === 'answer' && P.marks[id] === 'w' && P.rules.appeal && !P.appeal && P.rules.auto) main = `<span class="st">Не согласны с проверкой?</span><button class="sec" data-act="appeal">⚖️ Апелляция</button>`;
      else if (P.v === 'lobby') main = this.isAdmin ? `<button class="ok big" data-act="start">▶ Начать игру</button>` : `<span class="st">${isP ? 'Ждём начала игры' : ''}</span><button class="sec" data-act="spectate">Стать зрителем</button>`;
      return `<div class="amain">${main}</div>${reacts}`;
    }
    drawActions() {
      const a = $('#actions'); const h = this.actionsHTML();
      if (h === this.lastActions) return;
      const f = document.activeElement; if (f && a.contains(f) && f.tagName === 'INPUT' && this.sameInputs(h)) return;
      const keep = $('#ain') ? $('#ain').value : null;
      this.lastActions = h; a.innerHTML = h;
      if (keep && $('#ain')) $('#ain').value = keep;
      const ain = $('#ain'); if (ain && this.P.v === 'question' && (this.P.answerer === this.cid || this.P.textMode) && !('ontouchstart' in window)) ain.focus();
    }
    sameInputs(h) { const ids = s => (s.match(/id="(ain|stk|bidv|cpv)"/g) || []).join(); return ids(h) === ids(this.lastActions); }
    actionClick(e) {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.react) { this.send({ k: 'react', e: t.dataset.react }); return; }
      if (t.id === 'buzz') return this.doBuzz();
      if (t.id === 'asend') { const v = $('#ain').value.trim(); if (v) { this.send({ k: 'answer', text: v }); SND.pop(); } return; }
      if (t.dataset.optsend) { this.send({ k: 'answer', opt: t.dataset.optsend }); SND.pop(); $$('.obtn').forEach(b => b.classList.toggle('on', b === t)); return; }
      if (t.id === 'ssend') { this.send({ k: 'stake', v: +$('#stk').value }); return; }
      if (t.dataset.all) { $('#stk').value = this.me.score; return; }
      if (t.id === 'bsend') { this.send({ k: 'bid', v: +$('#bidv').value }); return; }
      if (t.dataset.bid) { this.send({ k: 'bid', v: t.dataset.bid }); return; }
      if (t.id === 'cpsend') { this.send({ k: 'catprice', v: +$('#cpv').value }); return; }
      if (t.dataset.vote) { this.send({ k: 'vote', ok: t.dataset.vote === '1' }); return; }
      if (t.dataset.act === 'pass') { this.send({ k: 'pass' }); return; }
      if (t.dataset.act === 'appeal') this.send({ k: 'appeal' });
      if (t.dataset.act === 'start') this.send({ k: 'host', a: 'start' });
      if (t.dataset.act === 'sit') this.send({ k: 'role', role: 'player' });
      if (t.dataset.act === 'spectate') this.send({ k: 'role', role: 'spectator' });
    }
    doBuzz() {
      const P = this.P, me = this.me; if (!P || !me || me.role !== 'player' || P.v !== 'question' || P.mode !== 'simple' || P.paused || P.answerer) return;
      if (Date.now() < this.falseUntil || P.buzz.wrong.includes(this.cid) || this.teamOut()) return;
      if (!P.buzz.open) { const bt = P.rules.blockT != null ? +P.rules.blockT : 1; this.falseUntil = Date.now() + bt * 1000; G.toast(`⛔ Фальстарт! Кнопка ещё закрыта${bt ? ' — блок на ' + bt + ' с' : ''}`, 1800); const b = $('#buzz'); if (b) { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 500); } return; }
      this.send({ k: 'buzz' }); SND.buzz();
    }
    stageClick(e) {
      const P = this.P; if (!P) return;
      if (this.isHost && this.delMode && P.v === 'board') {
        const dt = e.target.closest('[data-delt]'); if (dt) { this.send({ k: 'host', a: 'delt', t: +dt.dataset.delt }); return; }
        const dc = e.target.closest('[data-cell]'); if (dc) { const [t, q] = dc.dataset.cell.split(',').map(Number); this.send({ k: 'host', a: 'delq', t, q }); return; }
      }
      const sj = e.target.closest('[data-sj]'); if (sj && this.isHost) { this.send({ k: 'host', a: 'mark', id: sj.dataset.sj, ok: sj.dataset.ok === '1', x: 1, z: sj.dataset.z === '1' }); return; }
      if (e.target.closest('[data-card]')) { G.card.open(this.P); return; }
      const c = e.target.closest('[data-cell]');
      if (c && P.v === 'board') { const [t, q] = c.dataset.cell.split(',').map(Number); if (P.chooser === this.cid) this.send({ k: 'pick', t, q }); else if (this.isHost || this.isAdmin && P.rules.auto) this.send({ k: 'host', a: 'pick', t, q }); return; }
      const f = e.target.closest('[data-ft]'); if (f && P.v === 'finalRemove' && !f.classList.contains('x')) { if (P.removeTurn === this.cid) this.send({ k: 'remove', t: +f.dataset.ft }); else if (this.isHost) this.send({ k: 'host', a: 'remove', t: +f.dataset.ft }); return; }
      const g = e.target.closest('[data-give]'); if (g && P.v === 'cat') { if (P.cat.from === this.cid) this.send({ k: 'give', to: g.dataset.give }); else if (this.isHost) this.send({ k: 'host', a: 'give_cat', to: g.dataset.give }); return; }
      const o = e.target.closest('.opt[data-opt]');
      if (o && o.classList.contains('bad')) return;
      if (o && P.v === 'question' && (P.answerer === this.cid || (P.textMode && P.eligible.includes(this.cid)))) { this.send({ k: 'answer', opt: o.dataset.opt }); $$('.opt').forEach(x => x.classList.toggle('picked', x === o)); SND.pop(); return; }
      const im = e.target.closest('.pt img');
      if (im && P.v === 'question' && P.point && (P.answerer === this.cid || (P.textMode && P.eligible.includes(this.cid)))) {
        const r = im.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        this.send({ k: 'answer', pt: [x, y] }); SND.pop();
        let mk = im.parentNode.parentNode.querySelector('.pp.me'); if (!mk) { mk = document.createElement('div'); mk.className = 'pp me'; mk.innerHTML = '<span>вы</span>'; im.parentNode.parentNode.appendChild(mk); }
        mk.style.left = x * 100 + '%'; mk.style.top = y * 100 + '%';
      }
    }

    // ---------- панель ведущего ----------
    drawPanel() {
      const el = $('#hostpanel');
      const f = document.activeElement; if (f && el.contains(f) && /INPUT|SELECT/.test(f.tagName)) return;
      const h = this.panelHTML(); if (h === this.lastPanel) return; this.lastPanel = h;
      const st = el.scrollTop; const open = $$('#hostpanel details[open]').map(d => d.dataset.k);
      el.innerHTML = h; el.scrollTop = st; open.forEach(k => { const d = $(`#hostpanel details[data-k="${k}"]`); if (d) d.open = true; });
    }
    panelHTML() {
      const P = this.P, X = this.X || {}, v = P.v, host = this.isHost, R = P.rules;
      const B = (a, label, cls = 'sec', extra = '') => `<button class="${cls}" data-h="${a}" ${extra}>${label}</button>`;
      const players = P.members.filter(m => m.role === 'player');
      let h = '';
      if (!host && this.isAdmin) h += `<div class="note">Вы создатель комнаты${R.auto ? ' — играет автоведущий' : ''}. Здесь пауза, игроки и настройки.</div>`;
      if (host) h += `<div class="note">⌨ Стрелка → — дальше: вопрос → ответ → табло</div>`;
      h += `<div class="btns">${B('pause', P.paused ? '▶ Продолжить' : '⏸ Пауза', P.paused ? 'warn' : 'sec')}${host ? B('undo', '↩ Отменить начисление', 'sec', P.histN ? '' : 'disabled') : ''}${B('msg', '📢 Всем')}${host ? B('replay', '🔁 Медиа') : ''}</div>`;
      if (host || R.auto) h += `<div class="row">Раунд: <select data-c="round">${P.rounds.map((r, i) => `<option value="${i}" ${P.round && i === P.round.i && v !== 'lobby' ? 'selected' : ''}>${i + 1}. ${esc(r)}</option>`).join('')}</select></div>`;
      if (v === 'lobby') h += `<div class="btns">${B('start', '▶ Начать игру', 'ok big', players.length || !R.auto ? '' : 'disabled')}${B('addbot', '🤖 Добавить бота')}${B('autoteams', R.teams ? '🎲 Перемешать команды' : '👥 Играть командами')}</div><div class="note">${players.length ? 'Игроков: ' + players.length : R.auto ? 'Ждём хотя бы одного игрока (или добавьте ботов)' : 'Можно начать и без игроков — прогнать пакет самому, или добавить ботов'}. Режим: ${R.auto ? '🤖 автоведущий (ответы проверяет компьютер)' : '🎤 живой ведущий'}. Поменять — в «Настройках» ниже.</div>`;
      if (v === 'roundIntro') h += `<div class="btns">${B('board', 'К табло ▶', 'ok')}</div>`;
      if (v === 'roundEnd') h += `<div class="btns">${B('next', 'Следующий раунд ▶', 'ok')}</div>`;
      if (v === 'board') h += `<div class="row">Выбирает: <select data-c="chooser">${players.map(m => `<option value="${esc(m.id)}" ${m.id === P.chooser ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div><div class="note">Вопрос выбирает игрок с 👑 у себя, или кликните по табло сами.</div><div class="btns">${B('delmode', this.delMode ? '✂ Готово' : '✂ Удалить темы/вопросы', this.delMode ? 'warn' : 'sec')}${P.delN ? B('undel', '↩ Вернуть удалённое') : ''}${B('playall', '⏭ Закрыть раунд')}${B('results', '🏆 Итоги')}</div>`;
      if (v === 'cat') h += `<div class="note">🐱 Кота отдаёт ${esc(G.nameOf(P, P.cat.from))}. Можно выбрать за него — кнопки на экране.</div>`;
      if (v === 'catPrice') h += `<div class="row">Цена: <input type="number" data-c="catprice" value="${P.catRange.max}"></div>`;
      if (v === 'auction') h += `<div class="note">Игроки торгуются сами. Ходит: ${esc(G.nameOf(P, P.auction.turn))}</div><div class="btns">${B('bidpass', 'Пас за игрока')}${B('bidall', 'Ва-банк за игрока')}</div>`;
      if (v === 'special' && host) h += `<div class="row">Отвечает: <select data-c="answerer"><option value="">—</option>${players.map(m => `<option value="${esc(m.id)}" ${m.id === P.answerer ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>${P.special && P.special.price != null ? `<div class="row">Цена: <input type="number" data-c="sprice" value="${P.special.price}"></div>` : ''}<div class="btns">${B('showq', 'Показать вопрос ▶', 'ok')}</div>`;
      if (v === 'stakes' && host) { h += '<h4>Ставки</h4>' + (P.eligible || []).map(id => { const a = (X.answers || {})[id] || {}; return `<div class="prow"><span class="n">${esc(G.nameOf(P, id))}</span><input type="number" data-c="stakeset" data-id="${esc(id)}" value="${a.stake ?? ''}" placeholder="ставка"></div>`; }).join('') + `<div class="btns">${B('showq', 'Показать вопрос ▶', 'ok')}${B('stake1', '1️⃣ Всем ставка 1 и вопрос')}</div>`; }
      if ((v === 'question' || v === 'answer') && host) {
        h += `<h4>Ответ</h4><div class="ansbox">${X.atype === 'point' ? 'Место на картинке — появится кружком при показе ответа' : esc((X.right || []).join(' / '))}</div>`;
        if (X.wrong && X.wrong.length) h += `<div class="note bad">Не принимать: ${esc(X.wrong.join(' / '))}</div>`;
        if (X.comment) h += `<div class="note">💬 ${esc(X.comment)}</div>`;
        if (X.say) h += `<div class="note">🗣 Прочитать: ${esc(X.say)}</div>`;
        if (v === 'question' && P.mode === 'simple' && !P.buzz.open && !P.answerer) h += `<div class="btns">${B('openbuzz', '🔔 Открыть кнопку', 'ok')}</div>`;
        h += `<div class="btns">${v === 'question' ? B('reveal', '👁 Показать ответ', 'ok') : ''}${B('board', P.round.final ? '🏆 К итогам' : 'К табло ▶', 'warn')}${B('unplay', '↩ Вернуть вопрос')}</div>`;
        h += `<div class="btns tmr">⏱ ${[5, 10, 20, 30, 60].map(s => `<button class="sec sm" data-h="timer" data-s="${s}">${s}</button>`).join('')}<button class="sec sm" data-h="timer" data-s="0">✕</button></div>`;
        if (P.mode === 'simple' && P.buzz.order.length) h += `<div class="note">Нажали: ${P.buzz.order.map((id, i) => `${i + 1}. ${esc(G.nameOf(P, id))}`).join(', ')}</div>`;
        const ids = P.textMode ? P.eligible : P.answerer ? [P.answerer, ...players.map(m => m.id).filter(id => P.marks[id] && id !== P.answerer)] : players.map(m => m.id);
        h += '<h4>Засчитать</h4>' + ids.map(id => {
          const a = (X.answers || {})[id] || {}, mk = P.marks[id], hint = (X.hints || {})[id];
          const txt = a.text ? `«${esc(a.text)}»` : a.opt ? 'вариант ' + esc(a.opt) : a.pt ? '📍 точка' : '';
          return `<div class="prow"><span class="n">${G.avHTML(P, id)} ${esc(G.nameOf(P, id))}${txt || a.stake != null ? `<small>${txt}${a.stake != null && P.mode !== 'forAll' ? ' · ставка ' + a.stake : ''}${txt ? (hint ? ' <em class="okc">🤖 похоже на верный</em>' : ' <em class="badc">🤖 не похоже</em>') : ''}</small>` : ''}</span>
            </div><div class="mkrow">${[[1, 0.5, '½'], [1, 1, '✓'], [1, 2, '×2'], [0, 0.5, '½'], [0, 1, '✗'], [0, 2, '×2']].map(([ok, k, l]) => { const on = mk === (ok ? 'r' : 'w') && ((P.mk || {})[id] || 1) === k; return `<button class="${on ? (ok ? 'ok' : 'bad') : 'sec'} mkb ${ok ? 'r' : 'w'}" data-h="mark" data-id="${esc(id)}" data-ok="${ok}" data-k="${k}" title="${ok ? 'Верно' : 'Неверно'}${k !== 1 ? ' ×' + k : ''}">${l}</button>`; }).join('')}<button class="${mk === 'z' ? 'warn' : 'sec'} mkb z" data-h="mark" data-id="${esc(id)}" data-ok="0" data-k="1" data-z="1" title="Пас / 0 — без начисления">0</button></div>`;
        }).join('');
      }
      if (v === 'finalRemove') h += '<div class="note">Темы убирают игроки по очереди. Можно убрать за них — кликом по теме на экране.</div>';
      if (v === 'results') h += `<div class="btns">${B('reset', '🔄 Новая игра с этим пакетом')}</div>`;
      // игроки
      h += `<details data-k="pl" open><summary>Участники (${P.members.length})</summary>` + P.members.map(m => `<div class="prow"><span class="n">${m.online ? '🟢' : '⚪'} ${m.avatar} ${esc(m.name)}</span>${m.role === 'player' ? `<input type="number" data-c="score" data-id="${esc(m.id)}" value="${m.score}" ${host ? '' : 'disabled'}>` : ''}<select data-c="role" data-id="${esc(m.id)}">${['player', 'spectator', 'showman'].map(r => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${{ player: 'игрок', spectator: 'зритель', showman: 'ведущий' }[r]}</option>`).join('')}</select>${m.id !== P.owner ? `<button class="sec sq" data-h="kick" data-id="${esc(m.id)}" title="Удалить">✕</button>` : ''}</div>`).join('') + '</details>';
      // настройки
      const num = (k, l) => `<div class="prow"><span class="n">${l}</span><input type="number" min="0" data-c="rule" data-k="${k}" value="${R[k]}"></div>`;
      const chk = (k, l) => `<label class="prow chk"><input type="checkbox" data-c="rule" data-k="${k}" ${R[k] ? 'checked' : ''}><span class="n">${l}</span></label>`;
      h += `<details data-k="rules"><summary>⚙ Настройки игры</summary>${chk('auto', '🤖 Автоведущий (компьютер проверяет ответы)')}${chk('manualBuzz', 'Кнопку открывает ведущий')}${chk('penalty', 'Штраф за неверный ответ')}${chk('appeal', 'Апелляции (при автоведущем)')}${chk('autoNext', 'После ответа само переходить к табло')}${chk('judgeDlg', 'Окно оценки ответа для ведущего')}${chk('falseStart', 'Фальстарты (кнопка открывается после чтения вопроса)')}${chk('penaltyAll', 'Штраф в вопросе для всех')}${chk('finalEveryone', 'Финал: играют все, даже с 0 и минусом (у них ставка 1)')}${chk('finalAll', 'Финал: играть все темы (без удаления)')}${chk('partialImg', 'Картинки в вопросах проявляются сверху вниз')}${chk('hideImg', 'Прятать картинку, пока игрок отвечает')}
        ${num('speed', 'Скорость текста, букв/с (0 — сразу)')}${num('think', 'На раздумье, с')}${num('answer', 'На ответ после кнопки, с')}${num('text', 'На письменный ответ, с')}${num('stakeT', 'На ставку, с')}${num('bidT', 'На ход в аукционе, с')}${num('pickT', 'На выбор вопроса (авто), с')}${num('removeT', 'На удаление темы (авто), с')}${num('showT', 'Показ ответа игрокам при автоведущем, с')}${num('pickShow', 'Подсветка выбранного вопроса перед показом, с (0 — сразу)')}${num('teams', '👥 Команды: сколько команд (0 — каждый сам за себя, 2–4)')}${num('nextT', 'Показ ответа игрокам перед табло, с')}${num('partialT', 'Проявление картинки, с')}${num('blockT', 'Блок за фальстарт, с')}${num('buzzWin', 'Окно одновременного нажатия, мс (0 — кто первый)')}${num('roundMin', 'Время раунда, мин (0 — без лимита)')}<div class="prow"><span class="n">🔒 Пароль комнаты (пусто — без пароля)</span><input type="text" data-c="rule" data-k="pwd" value="${esc((this.X || {}).pwd || '')}" maxlength="40" autocomplete="off"></div>${num('botSkill', 'Боты отвечают верно, %')}${num('maxPlayers', 'Максимум игроков')}
        <div class="note">0 секунд — без таймера.</div></details>`;
      if (host && X.hist && X.hist.length) h += `<details data-k="hist"><summary>История начислений</summary>${X.hist.slice().reverse().map(x => `<div class="note">${esc(G.nameOf(P, x.id))}: ${x.d > 0 ? '+' : ''}${x.d} (${esc(x.why)})</div>`).join('')}</details>`;
      return h;
    }
    panelClick(e) {
      const b = e.target.closest('button[data-h]'); if (!b) return;
      const a = b.dataset.h, id = b.dataset.id, H = o => this.send(Object.assign({ k: 'host' }, o));
      if (a === 'msg') { const t = prompt('Сообщение всем:'); if (t) H({ a: 'msg', text: t }); }
      else if (a === 'next') H({ a: 'round', r: this.P.round.i + 1 });
      else if (a === 'mark') H({ a: 'mark', id, ok: b.dataset.ok === '1', x: +b.dataset.k || 1, z: b.dataset.z === '1' });
      else if (a === 'timer') H({ a: 'timer', s: +b.dataset.s });
      else if (a === 'kick') { if (confirm('Удалить ' + G.nameOf(this.P, id) + ' из игры?')) H({ a: 'kick', id }); }
      else if (a === 'reset') { if (confirm('Начать заново? Счёт обнулится.')) H({ a: 'reset' }); }
      else if (a === 'bidpass') H({ a: 'bid', v: 'pass' });
      else if (a === 'bidall') H({ a: 'bid', v: 'allin' });
      else if (a === 'replay') { G.replayMedia(); H({ a: 'replay' }); }
      else if (a === 'delmode') { this.delMode = !this.delMode; this.lastStage = ''; this.lastPanel = ''; this.paint(); }
      else H({ a });
    }
    panelChange(e) {
      const el = e.target.closest('[data-c]'); if (!el) return;
      const c = el.dataset.c, id = el.dataset.id, H = o => this.send(Object.assign({ k: 'host' }, o));
      if (c === 'round') H({ a: 'round', r: +el.value });
      else if (c === 'chooser') H({ a: 'chooser', id: el.value });
      else if (c === 'answerer') H({ a: 'answerer', id: el.value });
      else if (c === 'sprice') H({ a: 'sprice', v: el.value });
      else if (c === 'catprice') this.send({ k: 'catprice', v: +el.value });
      else if (c === 'stakeset') H({ a: 'stakeset', id, v: el.value });
      else if (c === 'score') H({ a: 'score', id, v: el.value });
      else if (c === 'role') H({ a: 'role', id, role: el.value });
      else if (c === 'rule') H({ a: 'rules', rules: { [el.dataset.k]: el.type === 'checkbox' ? el.checked : el.type === 'text' ? el.value : +el.value } });
      el.blur();
    }
    playerMenu(pid) {
      const P = this.P, m = P.members.find(x => x.id === pid); if (!m) return;
      const mm = G.modal(`<h3>${m.avatar} ${esc(m.name)}</h3><div class="btns col">
        ${this.isHost ? `<button class="sec" data-pm="give">± Начислить / снять очки</button><button class="sec" data-pm="chooser">👑 Сделать выбирающим</button>` : ''}
        ${this.isHost && P.rules.teams && m.role === 'player' ? `<div class="teampick">${G.TEAMS.slice(0, Math.min(4, Math.max(2, P.rules.teams))).map((t, i) => `<button class="${m.team === i ? 'ok' : 'sec'}" data-pm="team" data-tm="${i}">${t.i} ${t.n}</button>`).join('')}</div>` : ''}
        <button class="sec" data-pm="rename">✎ Переименовать</button>
        ${m.role !== 'showman' ? '<button class="sec" data-pm="showman">🎤 Сделать ведущим</button>' : ''}
        ${m.role === 'player' ? '<button class="sec" data-pm="spectator">👀 В зрители</button>' : '<button class="sec" data-pm="player">🎮 В игроки</button>'}
        ${pid !== P.owner ? '<button class="bad" data-pm="kick">✕ Удалить из игры</button>' : ''}</div>`, (e, box) => {
        const b = e.target.closest('[data-pm]'); if (!b) return; const a = b.dataset.pm, H = o => this.send(Object.assign({ k: 'host' }, o));
        if (a === 'give') { const v = Math.round(+prompt('Сколько начислить? (минус — снять)', '100')); if (v) H({ a: 'give', id: pid, v }); }
        else if (a === 'chooser') H({ a: 'chooser', id: pid });
        else if (a === 'team') H({ a: 'team', id: pid, team: +b.dataset.tm });
        else if (a === 'rename') { const n = prompt('Новое имя:', m.name); if (n) H({ a: 'rename', id: pid, name: n }); }
        else if (['showman', 'spectator', 'player'].includes(a)) H({ a: 'role', id: pid, role: a });
        else if (a === 'kick') { if (confirm('Удалить ' + m.name + '?')) H({ a: 'kick', id: pid }); }
        box.remove();
      });
    }

    // ---------- приглашение и меню ----------
    leave() {
      const host = this.netMode === 'host';
      if (!confirm(host ? 'Выйти в главное меню?\nВы сервер комнаты: у игроков игра остановится. Игра сохранится — продолжить можно из «Мои игры».' : 'Выйти из игры в главное меню?')) return;
      window.__leaving = true; if (host && window.ENG) window.ENG.saveGame(true);
      location.href = location.pathname + location.search;
    }
    inviteUrl() { return location.href.split('#')[0].split('?')[0] + (location.search.includes('peerhost') || location.search.includes('relay') ? location.search : '') + '#' + this.code; }
    tvUrl() { const base = location.href.split('#')[0].split('?')[0], q = new URLSearchParams(location.search); q.delete('tv'); const qs = q.toString(); return base + '?tv=1' + (qs ? '&' + qs : '') + '#' + this.code; }
    invite() {
      const url = this.inviteUrl();
      const m = G.modal(`<h3>Позовите друзей</h3><div class="qr">${G.qrSVG(url)}</div><div class="code big">${esc(this.code)}</div>
        <div class="row"><input id="inv" value="${esc(url)}" readonly><button class="ok" id="invc">Копировать</button></div>
        <p class="dim">Откройте ссылку на телефоне или компьютере, введите имя — и вы в игре. Код можно ввести и вручную на главной странице.</p>
        <h4>📺 Режим «телевизор»</h4><p class="dim small">Большой экран без кнопок — табло, вопросы и счёт. Откройте на телевизоре или проекторе (F11 — во весь экран).</p>
        <div class="btns"><button class="sec" id="tvc">📋 Ссылка для ТВ</button><button class="sec" id="tvo">📺 Открыть здесь в новой вкладке</button></div>`);
      m.querySelector('#tvc').onclick = async () => { try { await navigator.clipboard.writeText(this.tvUrl()); G.toast('Ссылка для ТВ скопирована'); } catch (e) { prompt('Ссылка для ТВ:', this.tvUrl()); } };
      m.querySelector('#tvo').onclick = () => window.open(this.tvUrl(), '_blank');
      m.querySelector('#invc').onclick = async () => { try { await navigator.clipboard.writeText(url); G.toast('Ссылка скопирована'); } catch (e) { m.querySelector('#inv').select(); document.execCommand('copy'); G.toast('Ссылка скопирована'); } };
    }
    menu() {
      const me = this.me || {}; const prof = LS.get('si-profile', {});
      const m = G.modal(`<h3>Профиль <small class="dim" style="font-size:11px;font-weight:400">версия ${G.VER}</small></h3><div class="row"><input id="pn" value="${esc(me.name || prof.name || '')}" maxlength="24" placeholder="Имя"></div>
        <div class="avs">${G.AVATARS.map(a => `<button class="avb ${a === (me.avatar || prof.avatar) ? 'on' : ''}" data-av="${a}">${a}</button>`).join('')}</div>
        <div class="cols">${G.COLORS.map(c => `<button class="colb ${c === (me.color || prof.color) ? 'on' : ''}" data-col="${c}" style="background:${c}"></button>`).join('')}</div>
        <div class="row keyrow"><span class="dim">Клавиша кнопки «Ответить»:</span><button class="sec" id="pkey">${esc(keyName(LS.get('si-buzzkey', 'Space')))}</button></div>
        <div class="row keyrow"><span class="dim">И ещё на мышке:</span><select id="pmouse">${[['right', '🖱 Правая кнопка'], ['middle', '🖱 Колёсико (нажатие)'], ['off', 'Не использовать']].map(([v, t]) => `<option value="${v}" ${LS.get('si-buzzmouse', 'right') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="btns"><button class="ok" id="psave">Сохранить</button>${me.role === 'player' ? '<button class="sec" id="pspec">Стать зрителем</button>' : me.role === 'spectator' ? '<button class="sec" id="pplay">Стать игроком</button>' : ''}<button class="sec" id="pstats">📊 Моя статистика</button><button class="sec" id="pdiag">🔧 Проверка связи</button><button class="bad" id="pleave">Выйти из игры</button></div>
        <p class="dim">Связь: ${this.netMode === 'relay' ? 'через ретранслятор' : this.netMode === 'p2p' ? 'напрямую' : this.netMode === 'host' ? 'вы — сервер комнаты' : '—'}</p>`, (e) => {
        const a = e.target.closest('[data-av]'); if (a) { m.querySelectorAll('.avb').forEach(x => x.classList.toggle('on', x === a)); }
        const c = e.target.closest('[data-col]'); if (c) { m.querySelectorAll('.colb').forEach(x => x.classList.toggle('on', x === c)); }
      });
      m.querySelector('#psave').onclick = () => {
        const p = { name: m.querySelector('#pn').value.trim() || me.name, avatar: (m.querySelector('.avb.on') || {}).dataset?.av || me.avatar, color: (m.querySelector('.colb.on') || {}).dataset?.col || me.color };
        LS.set('si-profile', p); this.send(Object.assign({ k: 'profile' }, p)); m.remove();
      };
      m.querySelector('#pmouse').onchange = ev => { LS.set('si-buzzmouse', ev.target.value); this.lastActions = ''; this.drawActions(); };
      m.querySelector('#pstats').onclick = () => { m.remove(); G.stats.open(); };
      m.querySelector('#pdiag').onclick = () => { m.remove(); G.diag.open(); };
      m.querySelector('#pkey').onclick = ev => {
        const btn = ev.currentTarget; btn.textContent = 'нажмите клавишу…';
        const h = e => { e.preventDefault(); e.stopPropagation(); if (e.code !== 'Escape') LS.set('si-buzzkey', e.code); btn.textContent = keyName(LS.get('si-buzzkey', 'Space')); document.removeEventListener('keydown', h, true); this.lastActions = ''; this.drawActions(); };
        document.addEventListener('keydown', h, true);
      };
      const sp = m.querySelector('#pspec'); if (sp) sp.onclick = () => { this.send({ k: 'role', role: 'spectator' }); m.remove(); };
      const pp = m.querySelector('#pplay'); if (pp) pp.onclick = () => { this.send({ k: 'role', role: 'player' }); m.remove(); };
      m.querySelector('#pleave').onclick = () => this.leave();
    }
  }
  Object.defineProperty(Client.prototype, 'isHost', { get() { return !!this.X; } });
  G.Client = Client;
})();

'use strict';
// Движок игры. Живёт в браузере того, кто открыл пакет («сервер» комнаты).
// Все участники (и сам создатель) общаются с ним сообщениями; движок рассылает каждому состояние.
(function () {
  const DEF_RULES = { auto: false, speed: 20, think: 20, answer: 20, text: 45, stakeT: 30, bidT: 20, pickT: 40, removeT: 25, catT: 25, showT: 6, nextT: 4, pickShow: 2, finalEveryone: true, teams: 0, autoNext: true, falseStart: true, judgeDlg: true, blockT: 1, buzzWin: 0, penaltyAll: true, finalAll: false, botSkill: 50, pwd: '', partialImg: false, partialT: 3, roundMin: 0, hideImg: false, penalty: true, manualBuzz: false, appeal: true, maxPlayers: 12 };
  const LABELS = { secret: '🐱 Кот в мешке', stake: '💰 Аукцион', noRisk: '🎁 Вопрос без риска', forAll: '👥 Вопрос для всех', stakeAll: '🎲 Ставки для всех', final: '🏁 Финал' };
  const SPECIAL = ['secret', 'stake', 'noRisk', 'forAll', 'stakeAll'];

  class Engine {
    constructor(pkg, zip, code, ownerCid, rules) {
      this.pkg = pkg; this.zip = zip; this.code = code; this.owner = ownerCid;
      this.links = new Map(); this.buf = {}; this.mq = new Map(); this.flushQ = false;
      const saved = G.LS.get('si-save-' + pkg.id, null);
      this.S = {
        v: 'lobby', round: 0, played: {}, members: [], chooser: null, cur: null, mode: null, special: null, auction: null,
        answerer: null, buzz: { open: false, order: [], wrong: [], t0: 0 }, typed: {}, marks: {}, mk: {}, answers: {}, removed: [], removeTurn: null,
        timer: null, paused: false, readUntil: null, readRem: 0, afterRead: null, hist: [], toast: null, appeal: null, lastJudge: null,
        rules: Object.assign({}, DEF_RULES, G.LS.get('si-rules', {}), rules || {}), chat: [], gid: G.uid(8), t0: Date.now(),
      };
      this.resumable = saved && saved.S && saved.S.members && saved.S.members.length && saved.S.v !== 'lobby' ? saved : null;
      setInterval(() => this.tick(), 100);
    }
    resume() { const s = this.resumable.S; if (!s.gid) { s.gid = G.uid(8); s.t0 = Date.now(); } s.members.forEach(m => m.online = false); s.timer = null; s.paused = false; s.readUntil = null; s.afterRead = null; s.appeal = null; this.S = s; this.code = this.resumable.code || this.code; this.resumable = null; this.commit(); }

    // ---------- участники и связь ----------
    attach(link) {
      link.onmsg = m => { try { this.onMsg(link, m); } catch (e) { console.error(e); } };
      link.onclose = () => { if (this.links.get(link.cid) === link) { this.links.delete(link.cid); const m = this.mem(link.cid); if (m) { m.online = false; this.sys(`${m.name} отключился`); this.commit(); } } };
    }
    mem(id) { return this.S.members.find(m => m.id === id); }
    players() { return this.S.members.filter(m => m.role === 'player'); }
    online(m) { return m && (m.online || m.id === this.owner); }
    isShowman(id) { const m = this.mem(id); return !!m && m.role === 'showman'; }
    canHost(id) { return this.isShowman(id) || (id === this.owner && (this.S.rules.auto || !this.S.members.some(m => m.role === 'showman' && m.online))); }
    sys(text) { this.chatPush({ sys: true, text }); }
    chatPush(m) { m.t = Date.now(); this.S.chat.push(m); if (this.S.chat.length > 120) this.S.chat.shift(); for (const l of this.links.values()) l.send({ k: 'chat', m }); }

    onMsg(link, d) {
      if (!d || typeof d !== 'object') return;
      const S = this.S;
      if (d.k === 'hello') {
        const id = link.cid; let m = this.mem(id);
        const name = String(d.name || 'Игрок').trim().slice(0, 24) || 'Игрок';
        const prof = { name, avatar: G.AVATARS.includes(d.avatar) ? d.avatar : '🦊', color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#3498db' };
        if (!m && S.rules.pwd && id !== this.owner && !link.bot && String(d.pwd || '') !== S.rules.pwd) { link.send({ k: 'denied', why: d.pwd ? 'bad' : 'need' }); return; }
        if (!m) {
          let role = d.role === 'spectator' ? 'spectator' : 'player';
          if (id === this.owner && !S.rules.auto && !S.members.some(x => x.role === 'showman')) role = 'showman';
          if (role === 'player' && this.players().length >= S.rules.maxPlayers) role = 'spectator';
          m = Object.assign({ id, role, online: true, score: 0, st: { r: 0, w: 0, first: 0, rt: 0, rn: 0, best: 0 } }, prof);
          S.members.push(m); this.sys(`${m.avatar} ${m.name} зашёл ${role === 'spectator' ? 'зрителем' : role === 'showman' ? 'ведущим' : 'в игру'}`);
        } else { Object.assign(m, prof); m.online = true; this.sys(`${m.name} вернулся`); }
        const old = this.links.get(id); if (old && old !== link) old.close(true);
        this.links.set(id, link);
        link.send({ k: 'welcome', id, code: this.code, owner: this.owner, chat: S.chat.slice(-60) });
        this.mq.delete(id);
        if (!link.bot) { this.queueMedia(id, this.priorityKeys(), true); this.queueMedia(id, this.roundKeys()); }
        this.commit(); return;
      }
      const id = link.cid, m = this.mem(id); if (!m) return;
      const k = d.k;
      if (k === 'chat') { const t = String(d.text || '').trim().slice(0, 300); if (t) this.chatPush({ from: id, name: m.name, avatar: m.avatar, color: m.color, text: t }); return; }
      if (k === 'react') { if (G.REACTIONS.includes(d.e)) for (const l of this.links.values()) l.send({ k: 'react', e: d.e, name: m.name }); return; }
      if (k === 'profile') { if (d.name) m.name = String(d.name).slice(0, 24); if (G.AVATARS.includes(d.avatar)) m.avatar = d.avatar; if (/^#[0-9a-f]{6}$/i.test(d.color || '')) m.color = d.color; this.commit(); return; }
      if (k === 'role') { // игрок/зритель сам
        if (d.role === 'spectator' && m.role === 'player') m.role = 'spectator';
        else if (d.role === 'player' && m.role === 'spectator' && this.players().length < S.rules.maxPlayers) m.role = 'player';
        this.commit(); return;
      }
      if (k === 'host') { if (this.canHost(id) || id === this.owner) this.hostAct(id, d); return; }
      if (S.paused) return;
      if (k === 'buzz') this.buzz(id);
      else if (k === 'pass') this.pass(id);
      else if (k === 'pick') { if (S.v === 'board' && (S.chooser === id || this.canHost(id))) this.pickQ(+d.t, +d.q); }
      else if (k === 'give') this.giveCat(id, d.to);
      else if (k === 'catprice') this.catPrice(id, +d.v);
      else if (k === 'bid') this.bid(id, d.v);
      else if (k === 'stake') this.stake(id, +d.v);
      else if (k === 'answer') this.answer(id, d);
      else if (k === 'remove') { if (S.v === 'finalRemove' && (S.removeTurn === id || this.canHost(id))) this.removeTheme(+d.t); }
      else if (k === 'appeal') this.startAppeal(id);
      else if (k === 'vote') this.vote(id, !!d.ok);
    }

    // ---------- медиа ----------
    async getMedia(key) {
      if (!this.buf[key]) this.buf[key] = (async () => { const b = await this.zip.read(key); if (!b) return null; const mime = G.mimeOf(key); return await G.shrinkImage(b, mime); })();
      return this.buf[key];
    }
    qKeys(Q) { const ks = []; const add = it => it.key && ks.push(it.key); Q.items.forEach(add); Q.aitems.forEach(add); (Q.opts || []).forEach(o => o.items.forEach(add)); return ks; }
    roundKeys() { const R = this.pkg.rounds[this.S.round]; const ks = []; if (!R) return ks; R.themes.forEach((T, ti) => T.qs.forEach((Q, qi) => { if (!this.S.played[`${this.S.round}.${ti}.${qi}`]) ks.push(...this.qKeys(Q)); })); return ks; }
    priorityKeys() { const ks = []; if (this.pkg.logo && this.pkg.logo.key) ks.push(this.pkg.logo.key); const Q = this.curQ(); if (Q) ks.push(...this.qKeys(Q)); return ks; }
    queueMedia(cid, keys, front) {
      let q = this.mq.get(cid); if (!q) { q = { list: [], sent: new Set(), run: false }; this.mq.set(cid, q); }
      const fresh = keys.filter(k => !q.sent.has(k) && !q.list.includes(k));
      if (front) q.list = [...new Set([...keys.filter(k => !q.sent.has(k)), ...q.list])]; else q.list.push(...fresh);
      if (!q.run) this.pumpMedia(cid, q);
    }
    async pumpMedia(cid, q) {
      q.run = true;
      while (q.list.length) {
        const link = this.links.get(cid); if (!link || this.mq.get(cid) !== q) break;
        const key = q.list.shift(); if (q.sent.has(key)) continue;
        const m = await this.getMedia(key); if (!m) { q.sent.add(key); continue; }
        q.sent.add(key);
        const ok = await link.sendMedia(key, m.mime, m.buf);
        if (!ok) { q.sent.delete(key); q.list.unshift(key); await G.sleep(500); if (!this.links.get(cid)) break; }
      }
      q.run = false;
    }
    pushMedia(keys, front) { for (const cid of this.links.keys()) this.queueMedia(cid, keys, front); }

    // ---------- вспомогательное ----------
    curQ() { const c = this.S.cur; return c ? this.pkg.rounds[c.r].themes[c.t].qs[c.q] : null; }
    curT() { const c = this.S.cur; return c ? this.pkg.rounds[c.r].themes[c.t] : null; }
    R() { return this.pkg.rounds[this.S.round]; }
    textMode() { return ['forAll', 'stakeAll', 'final'].includes(this.S.mode); }
    eligible() {
      const ps = this.players();
      if (this.S.mode === 'forAll') return ps.map(p => p.id);
      if (this.S.mode === 'final' && this.S.rules.finalEveryone) return ps.map(p => p.id);
      if (['stakeAll', 'final'].includes(this.S.mode)) return ps.filter(p => p.score > 0).map(p => p.id);
      if (this.S.answerer) return [this.S.answerer];
      return ps.map(p => p.id);
    }
    amountFor(id) {
      const S = this.S, Q = this.curQ(), a = S.answers[id];
      if (S.mode === 'stakeAll' || S.mode === 'final') return a && a.stake != null ? a.stake : 0;
      if (S.mode === 'stake' || S.mode === 'secret') return S.special && S.special.price != null ? S.special.price : Q.price;
      if (S.mode === 'noRisk') return Q.price * 2;
      return Q.price;
    }
    deltaOf(mk, id, k) { if (mk === 'z') return 0; k = k || (this.S.mk && this.S.mk[id]) || 1; const a = Math.round(this.amountFor(id) * k); if (mk === 'r') return a; if (this.S.mode === 'noRisk') return 0; if (!this.S.rules.penalty && this.S.mode === 'simple') return 0; if (this.S.rules.penaltyAll === false && this.S.mode === 'forAll') return 0; return -a; }
    addScore(id, d, why, mark) { const m = this.mem(id); if (!m || !d) return; m.score += d; this.S.hist.push({ id, d, why, mark: mark || null }); if (this.S.hist.length > 80) this.S.hist.shift(); if (d > m.st.best) m.st.best = d; if (d < (m.st.worst || 0)) m.st.worst = d; }
    startTimer(kind, label, sec) { if (!sec || sec <= 0) { this.S.timer = null; return; } this.S.timer = { kind, label, dur: sec * 1000, end: Date.now() + sec * 1000, rem: sec * 1000, done: false }; }
    lowest(ids) { const ps = (ids || this.players().map(p => p.id)).map(i => this.mem(i)).filter(Boolean); ps.sort((a, b) => a.score - b.score || Math.random() - .5); return ps[0] ? ps[0].id : null; }
    say(text) { this.S.toast = { id: Date.now() + Math.random(), text }; }

    // ---------- таймеры ----------
    tick() {
      const S = this.S; if (S.paused) return;
      const now = Date.now();
      if (this.bots && this.bots.size) this.botTick(now);
      if (S.readUntil && now >= S.readUntil) { S.readUntil = null; const pa = S.afterRead; S.afterRead = null; if (pa && S.v === 'question') { if (pa.buzz) { S.buzz.open = true; S.buzz.t0 = Date.now(); } this.startTimer(pa.kind, pa.label, pa.sec); this.commit(); } }
      if (S.timer && !S.timer.done && !S.timer.hold && now >= S.timer.end) { S.timer.done = true; this.onTimerEnd(S.timer.kind); this.commit(); }
    }
    onTimerEnd(kind) {
      const S = this.S, auto = S.rules.auto;
      if (!['splash', 'intro', 'show'].includes(kind)) for (const l of this.links.values()) l.send({ k: 'sfx', s: 'end' });
      if (kind === 'bid') { const t = S.auction && S.auction.turn; if (t) this.bid(t, 'pass', true); return; }
      if (kind === 'appeal') { this.finishAppeal(); return; }
      if (kind === 'show' && S.v === 'answer') { this.next(); return; }
      if (kind === 'think' && S.v === 'question' && S.mode === 'simple' && !S.answerer) { this.reveal(true); return; }
      if (kind === 'intro' && S.v === 'roundIntro') { this.toBoard(); return; }
      if (!auto) return;
      if (kind === 'pick' && S.v === 'board') { const free = []; this.R().themes.forEach((T, ti) => T.qs.forEach((_, qi) => { if (!S.played[`${S.round}.${ti}.${qi}`]) free.push([ti, qi]); })); if (free.length) { const [t, q] = free[Math.floor(Math.random() * free.length)]; this.say('Время вышло — вопрос выбран случайно'); this.pickQ(t, q); } }
      else if (kind === 'cat' && S.v === 'cat') { const c = this.catCandidates(); if (c.length) this.giveCat(S.chooser, c[Math.floor(Math.random() * c.length)], true); }
      else if (kind === 'catprice' && S.v === 'catPrice') this.catPrice(S.answerer, S.special.range.min, true);
      else if (kind === 'remove' && S.v === 'finalRemove') { const left = this.R().themes.map((_, i) => i).filter(i => !S.removed.includes(i)); this.removeTheme(left[Math.floor(Math.random() * left.length)]); }
      else if (kind === 'stake' && S.v === 'stakes') { for (const id of this.eligible()) if (!S.answers[id] || S.answers[id].stake == null) S.answers[id] = Object.assign(S.answers[id] || {}, { stake: 1 }); this.showQuestion(); }
      else if (kind === 'think' && S.v === 'question' && S.mode === 'simple') this.reveal(true);
      else if (kind === 'answer' && S.v === 'question') { if (this.textMode()) this.autoJudgeAll(); else if (S.answerer) this.judge(S.answerer, false); }
      else if (kind === 'text' && S.v === 'question') this.autoJudgeAll();
      else if (kind === 'roundEnd') this.goRound(S.round + 1);
      else if (kind === 'intro' && S.v === 'roundIntro') this.toBoard();
    }

    // ---------- ход игры ----------
    goRound(r) {
      const S = this.S;
      if (r >= this.pkg.rounds.length) { S.v = 'results'; S.timer = null; this.commit(); return; }
      if (r < 0) return;
      S.roundT0 = Date.now();
      Object.assign(S, { round: r, cur: null, mode: null, special: null, auction: null, answerer: null, marks: {}, mk: {}, answers: {}, typed: {}, removed: [], timer: null, readUntil: null, readHold: 0, afterRead: null, appeal: null, lastJudge: null });
      for (const l of this.links.values()) l.send({ k: 'sfx', s: 'round' });
      const R = this.R();
      if (R.final) {
        const el = this.players().filter(p => p.score > 0 || S.rules.finalEveryone);
        if (!this.players().length) { S.removed = []; S.v = 'board'; this.sys('🧪 Прогон без игроков: финал открыт как табло'); this.commit(); return; }
        if (!el.length) { this.say('В финал никто не прошёл (у всех счёт ≤ 0)'); S.v = 'results'; this.commit(); return; }
        S.v = 'finalRemove'; S.removeOrder = el.sort((a, b) => a.score - b.score).map(p => p.id); S.removeIdx = 0;
        if (R.themes.length === 1 || S.rules.finalAll) this.startFinal(); else { S.removeTurn = S.removeOrder[0]; this.startTimer('remove', 'Убирает тему', S.rules.removeT); }
      } else {
        S.v = 'roundIntro'; this.startTimer('intro', 'Раунд начинается', 4);
        if (!S.chooser || !this.mem(S.chooser) || this.mem(S.chooser).role !== 'player') S.chooser = this.lowest();
      }
      this.pushMedia(this.roundKeys());
      this.commit();
    }
    toBoard() {
      const S = this.S;
      Object.assign(S, { cur: null, mode: null, special: null, auction: null, answerer: null, marks: {}, mk: {}, answers: {}, typed: {}, timer: null, readUntil: null, readHold: 0, afterRead: null, appeal: null, lastJudge: null });
      if (this.R().final && !this.players().length) { const R = this.R(); if (R.themes.some((_, i) => !S.played[`${S.round}.${i}.0`])) { S.v = 'board'; this.commit(); return; } S.v = 'results'; this.commit(); return; }
      if (this.R().final) {
        const R = this.R(), nx = S.rules.finalAll ? R.themes.findIndex((_, i) => !S.played[`${S.round}.${i}.0`] && !S.removed.includes(i)) : -1;
        if (nx >= 0 && this.players().some(p => p.score > 0 || S.rules.finalEveryone)) { this.sys(`🏁 Следующая тема финала: «${R.themes[nx].name}»`); this.openQ(nx, 0); this.commit(); return; }
        S.v = 'results'; this.commit(); return;
      }
      S.v = 'board';
      const left = this.R().themes.some((T, ti) => T.qs.some((_, qi) => !S.played[`${S.round}.${ti}.${qi}`]));
      const over = +S.rules.roundMin > 0 && S.roundT0 && Date.now() - S.roundT0 > S.rules.roundMin * 60000;
      if (over && left) this.sys('⌛ Время раунда вышло');
      if (!left || over) { S.v = 'roundEnd'; if (S.rules.auto) this.startTimer('roundEnd', 'Следующий раунд', 5); }
      else {
        const ch = this.mem(S.chooser);
        if (!ch || ch.role !== 'player' || !this.online(ch)) { const on = this.players().filter(p => this.online(p)); if (on.length) S.chooser = on[Math.floor(Math.random() * on.length)].id; }
        if (S.rules.auto) this.startTimer('pick', 'Выбор вопроса', S.rules.pickT);
      }
      this.commit();
    }
    next() { this.toBoard(); }
    // выбранная клетка сначала подсвечивается на табло, чтобы ведущий успел назвать тему и цену
    pickQ(t, q) {
      const S = this.S, R = this.R(); if (S.v !== 'board' || S.picking || !R.themes[t] || !R.themes[t].qs[q] || S.played[`${S.round}.${t}.${q}`]) return;
      const ms = Math.max(0, +S.rules.pickShow || 0) * 1000; if (!ms) { this.openQ(t, q); return; }
      S.picking = { t, q }; S.timer = null; for (const l of this.links.values()) l.send({ k: 'sfx', s: 'pick' });
      this.sys(`🎯 ${R.themes[t].name} — ${R.themes[t].qs[q].price}`); this.commit();
      const rd = S.round; setTimeout(() => { if (S.picking && S.picking.t === t && S.picking.q === q && S.round === rd) { S.picking = null; if (S.v === 'board') { this.openQ(t, q); this.commit(); } } }, ms);
    }
    openQ(t, q) {
      this.S.picking = null;
      const S = this.S, R = this.R(); const Q = R.themes[t] && R.themes[t].qs[q]; if (!Q) return;
      const key = `${S.round}.${t}.${q}`; if (S.played[key] && !R.final) return;
      S.played[key] = 1; S.cur = { r: S.round, t, q };
      Object.assign(S, { marks: {}, mk: {}, answers: {}, typed: {}, answerer: null, special: null, auction: null, appeal: null, lastJudge: null, timer: null });
      S.buzz = { open: false, order: [], wrong: [], t0: 0 };
      S.mode = R.final ? 'final' : (SPECIAL.includes(Q.type) ? Q.type : 'simple');
      // выбирающего нет (вопрос открыл ведущий) — кота отдаёт / аукцион начинает игрок с наименьшим счётом
      if (this.players().length && !(this.mem(S.chooser) && this.mem(S.chooser).role === 'player')) S.chooser = this.lowest();
      // прогон пакета без игроков: кот, аукцион, ставки и финал показываем сразу как обычный вопрос
      if (S.mode !== 'simple' && S.mode !== 'forAll' && !this.players().length) { S.solo = true; S.mode = 'simple'; this.sys('🧪 Прогон без игроков: ' + (LABELS[R.final ? 'final' : Q.type] || 'вопрос') + ' показан сразу'); } else S.solo = false;
      this.pushMedia(this.qKeys(Q), true);
      const theme = R.themes[t].name;
      if (S.mode === 'secret') {
        const ps = Q.priceSet; let price = Q.price, range = null;
        if (ps && ps.max > 0) { if (ps.max > ps.min) { range = ps; price = ps.min; } else price = ps.max; }
        S.special = { theme: Q.theme || theme, price, range };
        S.v = 'cat'; this.startTimer('cat', 'Кому отдать кота', S.rules.catT);
        if (this.catCandidates().length === 1 && S.rules.auto) this.giveCat(S.chooser, this.catCandidates()[0], true);
      } else if (S.mode === 'stake') {
        S.special = { theme, price: Q.price }; this.startAuction();
      } else if (S.mode === 'noRisk') { S.special = { theme, price: Q.price * 2 }; S.answerer = S.chooser; S.v = 'special'; this.startTimer('splash', '', 3); setTimeout(() => this.afterSplash(), 2500); }
      else if (S.mode === 'forAll') { S.special = { theme, price: Q.price }; S.v = 'special'; this.startTimer('splash', '', 3); setTimeout(() => this.afterSplash(), 2500); }
      else if (S.mode === 'stakeAll' || S.mode === 'final') { S.special = { theme, price: null }; S.v = 'stakes'; this.startTimer('stake', 'На ставку', S.rules.stakeT);
        // у кого 0 или минус — ставка 1 автоматически
        const low = this.eligible().filter(e => (this.mem(e) || {}).score <= 0); low.forEach(e => { S.answers[e] = Object.assign(S.answers[e] || {}, { stake: 1 }); });
        if (low.length) this.sys(`🎲 Ставка 1 автоматически: ${low.map(e => this.mem(e).name).join(', ')}`);
        if (low.length && this.eligible().every(e => S.answers[e] && S.answers[e].stake != null)) this.showQuestion(); }
      else this.showQuestion();
      this.commit();
    }
    afterSplash() { if (this.S.v === 'special' && !this.S.paused) { this.showQuestion(); this.commit(); } else if (this.S.v === 'special') setTimeout(() => this.afterSplash(), 500); }
    catCandidates() { const S = this.S, Q = this.curQ(); return this.players().filter(p => this.online(p) && (Q.sel === 'any' || p.id !== S.chooser || this.players().length === 1)).map(p => p.id); }
    giveCat(from, to, force) {
      const S = this.S; if (S.v !== 'cat') return;
      if (!force && from !== S.chooser && !this.canHost(from)) return;
      if (!this.catCandidates().includes(to) && !this.canHost(from)) return;
      const m = this.mem(to); if (!m) return;
      S.answerer = to; this.sys(`🐱 Кот достаётся: ${m.name}`);
      if (S.special.range) { S.v = 'catPrice'; this.startTimer('catprice', 'Выбор цены', 15); }
      else { S.v = 'special'; this.startTimer('splash', '', 3); setTimeout(() => this.afterSplash(), 2500); }
      this.commit();
    }
    catPrice(id, v, force) {
      const S = this.S; if (S.v !== 'catPrice' || (!force && id !== S.answerer && !this.canHost(id))) return;
      const r = S.special.range; let p = Math.round(v) || r.min; p = Math.max(r.min, Math.min(r.max, p)); if (r.step) p = r.min + Math.round((p - r.min) / r.step) * r.step;
      S.special.price = p; S.v = 'special'; this.startTimer('splash', '', 3); setTimeout(() => this.afterSplash(), 2000); this.commit();
    }
    // --- аукцион: игроки торгуются сами ---
    startAuction() {
      const S = this.S, Q = this.curQ();
      const order = this.players().filter(p => this.online(p)).map(p => p.id);
      const start = Math.max(0, order.indexOf(S.chooser));
      S.auction = { order: [...order.slice(start), ...order.slice(0, start)], passed: [], high: null, allin: false, turn: null, min: Q.price, step: Math.max(100, Q.price >= 1000 ? 200 : 100) };
      S.v = 'auction';
      S.auction.turn = S.auction.order[0] || null; this.startTimer('bid', 'Ставка', S.rules.bidT);
      if (!S.auction.turn) this.endAuction();
    }
    bidOptions(id) {
      const A = this.S.auction, m = this.mem(id); if (!A || !m) return null;
      const minBid = A.high ? A.high.v + A.step : A.min;
      return { canBid: !A.allin && m.score >= minBid, minBid, canAll: m.score > 0 && (!A.high || m.score > A.high.v), all: m.score, canPass: !!A.high || A.order[0] !== id || m.score < A.min };
    }
    bid(id, v, force) {
      const S = this.S, A = S.auction; if (S.v !== 'auction' || !A) return;
      if (!force && A.turn !== id && !this.canHost(id)) return;
      if (this.canHost(id) && A.turn !== id) id = A.turn;
      const m = this.mem(id), o = this.bidOptions(id);
      if (v === 'allin' && o.canAll) { A.high = { id, v: m.score }; A.allin = true; this.sys(`💰 ${m.name}: ва-банк ${m.score}`); }
      else if (v !== 'pass' && v !== 'allin' && o.canBid) { let x = Math.round(+v) || o.minBid; x = Math.max(o.minBid, Math.min(m.score, x)); A.high = { id, v: x }; if (x === m.score) A.allin = true; this.sys(`💰 ${m.name}: ставка ${x}`); }
      else { if (!force && !o.canPass && !o.canAll && !o.canBid) {} A.passed.push(id); this.sys(`💰 ${m.name}: пас`); }
      // следующий
      const active = A.order.filter(x => !A.passed.includes(x));
      if ((A.high && active.length <= 1) || !active.length) return this.endAuction();
      let i = A.order.indexOf(id);
      for (let k = 1; k <= A.order.length; k++) { const n = A.order[(i + k) % A.order.length]; if (!A.passed.includes(n) && !(A.high && A.high.id === n)) { A.turn = n; break; } }
      const no = this.bidOptions(A.turn);
      if (A.allin && !(no && no.canAll)) { A.passed.push(A.turn); return this.bid(A.turn, 'pass', true); }
      this.startTimer('bid', 'Ставка', S.rules.bidT); this.commit();
    }
    endAuction() {
      const S = this.S, A = S.auction;
      if (A.high) { S.answerer = A.high.id; S.special.price = A.high.v; }
      else { const ch = this.mem(S.chooser); S.answerer = ch && ch.role === 'player' ? S.chooser : (A.order[0] || this.lowest()); S.special.price = this.curQ().price; }
      this.sys(`💰 Отвечает ${this.mem(S.answerer).name} за ${S.special.price}`);
      S.v = 'special'; this.startTimer('splash', '', 3); setTimeout(() => this.afterSplash(), 2000); this.commit();
    }
    stake(id, v) {
      const S = this.S; if (S.v !== 'stakes' || !this.eligible().includes(id)) return;
      const m = this.mem(id); let x = Math.round(v) || 0; x = m.score <= 0 ? 1 : Math.max(1, Math.min(x, m.score));
      S.answers[id] = Object.assign(S.answers[id] || {}, { stake: x });
      if (S.rules.auto && this.eligible().every(e => S.answers[e] && S.answers[e].stake != null)) this.showQuestion();
      this.commit();
    }
    showQuestion() {
      const S = this.S, Q = this.curQ();
      Object.assign(S, { v: 'question', marks: {}, mk: {}, timer: null, readUntil: null, readHold: 0, afterRead: null, typed: {} });
      if (S.mode === 'forAll') S.answers = {};
      let pa;
      if (S.mode === 'simple') { S.buzz = { open: false, order: [], wrong: [], t0: 0 }; pa = S.rules.manualBuzz && !S.rules.auto ? null : { buzz: true, kind: 'think', label: 'На раздумье', sec: S.rules.think }; }
      else if (this.textMode()) pa = { kind: 'text', label: 'На ответ', sec: S.rules.text };
      else pa = { kind: 'answer', label: 'Отвечает ' + (this.mem(S.answerer) || {}).name, sec: S.rules.think + S.rules.answer };
      const chars = Q.items.filter(i => i.type === 'text').reduce((n, i) => n + i.v.length, 0);
      const ms = (S.rules.speed > 0 ? chars / S.rules.speed * 1000 + 400 : 0) + G.seqHold(Q.items).reduce((a, g) => a + g + (S.rules.partialImg ? (+S.rules.partialT || 3) * 1000 : 0), 0);
      S.readTot = ms;
      // аудио/видео, которые в пакете проигрываются до конца (waitForFinish) — таймер стартует только после них
      const waitMedia = Q.items.filter(i => ['audio', 'video'].includes(i.type) && i.key && i.wf !== false);
      // шаги показа (для стрелки ведущего «следующий кадр/трек»): текст, кадр, трек — длительности в мс
      const pimg = S.rules.partialImg ? (+S.rules.partialT || 3) * 1000 : 0, gs = G.mediaGroups(Q.items), seq = [], mIdx = new Map();
      gs.forEach((g, gi) => {
        if (g.imgs) { const later = gs.slice(gi + 1).some(x => x.imgs); if (later) seq.push((g.imgs[g.imgs.length - 1].dur || 5000) + pimg); }
        else if (g.it.type === 'text') seq.push(S.rules.speed > 0 ? g.it.v.length / S.rules.speed * 1000 : 0);
        else if (waitMedia.includes(g.it)) { mIdx.set(g.it, seq.length); seq.push(g.it.dur || 0); }
      });
      S.seq = seq; S.seqSkip = 0;
      if (waitMedia.length) { const cur = S.cur; Promise.all(waitMedia.map(i => i.dur ? Promise.resolve(i.dur) : this.mediaMs(i.key))).then(ds => { if (S.cur !== cur || S.v !== 'question') return; let add = 0; waitMedia.forEach((it, k) => { const j = mIdx.get(it); if (j != null && !it.dur) { S.seq[j] = ds[k]; add += ds[k]; } }); if (!add) return; S.readTot += add; if (S.readUntil) S.readUntil += add; else if (S.readHold) S.readHold += add; else if (S.paused && S.readRem) S.readRem += add; this.commit(); }); }
      if ((ms > 400 || waitMedia.length) && pa && pa.buzz && S.rules.falseStart === false) { S.readUntil = Date.now() + Math.max(ms, waitMedia.length ? 1500 : 0); S.afterRead = { kind: pa.kind, label: pa.label, sec: pa.sec }; S.buzz.open = true; S.buzz.t0 = Date.now(); S.timer = null; }
      else if (ms > 400 || waitMedia.length) { S.readUntil = Date.now() + Math.max(ms, waitMedia.length ? 1500 : 0); S.afterRead = pa; }
      else if (pa) { if (pa.buzz) { S.buzz.open = true; S.buzz.t0 = Date.now(); } this.startTimer(pa.kind, pa.label, pa.sec); }
    }
    // ---------- боты: для прогона пакета без живых игроков ----------
    addBot() {
      const S = this.S; this.bots = this.bots || new Map();
      const names = ['Вася', 'Маша', 'Петя', 'Оля', 'Гоша', 'Нина', 'Федя', 'Зоя', 'Лёва', 'Тома'];
      const used = new Set(S.members.map(m => m.name));
      const name = '🤖 ' + (names.find(n => !used.has('🤖 ' + n)) || 'Бот ' + (this.bots.size + 1));
      const id = 'bot-' + G.uid(6);
      const link = { cid: id, bot: true, send() {}, async sendMedia() { return true; }, close() {} };
      this.bots.set(id, link);
      this.onMsg(link, { k: 'hello', role: 'player', name, avatar: G.AVATARS[Math.floor(Math.random() * G.AVATARS.length)], color: G.COLORS[Math.floor(Math.random() * G.COLORS.length)] });
    }
    botSay(id, d) { const l = this.bots && this.bots.get(id); if (l) this.onMsg(l, d); }
    botAnswer(id) {
      const Q = this.curQ(); if (!Q) return {};
      const good = Math.random() * 100 < (+this.S.rules.botSkill || 0);
      if (Q.atype === 'select' && Q.opts) { const r = (Q.right[0] || '').trim(); const ls = Q.opts.map(o => o.l); return { opt: good ? r : (ls.filter(l => l !== r)[Math.floor(Math.random() * Math.max(1, ls.length - 1))] || r) }; }
      if (Q.atype === 'point') { const r = (Q.right[0] || '').split(',').map(Number); return { pt: good && r.length >= 2 && !isNaN(r[0]) ? [r[0] + (Math.random() - .5) * .02, r[1] + (Math.random() - .5) * .02] : [Math.random(), Math.random()] }; }
      return { text: good ? (Q.right[0] || '?') : ['не знаю', 'пас', 'что-то другое', '???'][Math.floor(Math.random() * 4)] };
    }
    botTick(now) {
      const S = this.S; if (S.paused || S.appeal) return;
      const bots = [...this.bots.keys()].filter(id => { const m = this.mem(id); return m && m.role === 'player'; }); if (!bots.length) return;
      const A = S.auction;
      const key = [S.v, S.cur && S.cur.t, S.cur && S.cur.q, S.round, S.chooser, S.buzz.open, S.answerer, S.buzz.wrong.length, A && A.turn, S.removeTurn, Object.keys(S.answers).length, S.readUntil ? 1 : 0].join('|');
      if (key !== this.botKey) { this.botKey = key; this.botAt = now + 1200 + Math.random() * 2300; return; }
      if (now < this.botAt) return;
      this.botAt = now + 1500 + Math.random() * 1500;
      const mine = id => bots.includes(id), rnd = a => a[Math.floor(Math.random() * a.length)];
      if (S.v === 'board' && mine(S.chooser)) {
        const free = []; this.R().themes.forEach((T, ti) => T.qs.forEach((_, qi) => { if (!S.played[`${S.round}.${ti}.${qi}`]) free.push([ti, qi]); }));
        if (free.length) { const [t, q] = rnd(free); this.botSay(S.chooser, { k: 'pick', t, q }); }
      } else if (S.v === 'cat' && mine(S.chooser)) { const c = this.catCandidates(); if (c.length) this.botSay(S.chooser, { k: 'give', to: rnd(c) }); }
      else if (S.v === 'catPrice' && mine(S.answerer)) this.botSay(S.answerer, { k: 'catprice', v: S.special.range.min });
      else if (S.v === 'auction' && A && mine(A.turn)) this.botSay(A.turn, { k: 'bid', v: Math.random() < .3 ? 'min' : 'pass' });
      else if (S.v === 'stakes') { for (const id of this.eligible().filter(mine)) if (!S.answers[id] || S.answers[id].stake == null) { const sc = Math.max(1, this.mem(id).score); this.botSay(id, { k: 'stake', v: Math.max(1, Math.round(sc * (0.2 + Math.random() * 0.6))) }); } }
      else if (S.v === 'finalRemove' && mine(S.removeTurn)) { const left = this.R().themes.map((_, i) => i).filter(i => !S.removed.includes(i)); this.botSay(S.removeTurn, { k: 'remove', t: rnd(left) }); }
      else if (S.v === 'question') {
        if (this.textMode()) { for (const id of this.eligible().filter(mine)) { const a = S.answers[id]; if (!a || !(a.text || a.opt || a.pt)) this.botSay(id, Object.assign({ k: 'answer' }, this.botAnswer(id))); } }
        else if (S.answerer && mine(S.answerer) && !S.marks[S.answerer]) { if (!S.typed[S.answerer]) this.botSay(S.answerer, Object.assign({ k: 'answer' }, this.botAnswer(S.answerer))); }
        else if (S.mode === 'simple' && S.buzz.open && !S.answerer) {
          const can = bots.filter(id => !S.buzz.wrong.includes(id) && !(S.buzz.pass || []).includes(id));
          if (can.length && Math.random() < .55) this.botSay(rnd(can), { k: 'buzz' });
        }
      }
    }
    mediaMs(key) {
      this.durs = this.durs || {};
      if (!this.durs[key]) this.durs[key] = (async () => {
        try {
          const b = await this.zip.read(key); if (!b) return 0;
          const url = URL.createObjectURL(new Blob([b], { type: G.mimeOf(key) }));
          const el = document.createElement(/\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(key) ? 'video' : 'audio'); el.preload = 'metadata';
          const ms = await new Promise(res => { const t = setTimeout(() => res(0), 8000); el.onloadedmetadata = () => { clearTimeout(t); res(isFinite(el.duration) ? Math.round(el.duration * 1000) : 0); }; el.onerror = () => { clearTimeout(t); res(0); }; el.src = url; });
          URL.revokeObjectURL(url); return ms + 300;
        } catch (e) { return 0; }
      })();
      return this.durs[key];
    }
    openBuzz() { const S = this.S; S.readUntil = null; S.afterRead = null; S.buzz.open = true; S.buzz.t0 = Date.now(); this.startTimer('think', 'На раздумье', S.rules.think); this.commit(); }
    // командный режим: если кто-то из команды ответил неверно, команда больше не жмёт на этот вопрос
    teamOut(id) { const S = this.S; if (!S.rules.teams) return false; const m = this.mem(id); if (!m) return false; const t = m.team || 0; return S.buzz.wrong.some(w => { const x = this.mem(w); return x && x.id !== id && (x.team || 0) === t; }); }
    autoTeams() { const S = this.S, n = Math.max(2, +S.rules.teams || 2); const ps = this.players().slice().sort(() => Math.random() - .5); ps.forEach((p, i) => { p.team = i % n; }); }
    buzz(id) {
      const S = this.S, m = this.mem(id);
      if (!m || m.role !== 'player' || S.v !== 'question' || S.mode !== 'simple' || !S.buzz.open || S.buzz.wrong.includes(id) || (S.buzz.pass || []).includes(id) || S.buzz.order.includes(id)) return;
      if (this.teamOut(id)) return;
      S.buzz.order.push(id);
      if (S.buzz.order.length === 1) { m.st.first++; m.st.rt += Date.now() - S.buzz.t0; m.st.rn++; }
      const win = +S.rules.buzzWin || 0;
      if (win > 0 && !S.answerer) { if (S.buzz.order.length === 1) setTimeout(() => this.pickBuzz(), win); this.commit(); return; }
      if (!S.answerer) { this.holdRead(); this.keepThink(); S.answerer = id; S.buzz.open = false; this.startTimer('answer', 'Отвечает ' + m.name, S.rules.answer); for (const l of this.links.values()) l.send({ k: 'sfx', s: 'buzz' }); }
      this.commit();
    }
    pass(id) {
      const S = this.S, m = this.mem(id);
      if (!m || m.role !== 'player' || S.v !== 'question' || S.mode !== 'simple' || S.answerer === id || S.buzz.wrong.includes(id)) return;
      S.buzz.pass = S.buzz.pass || []; if (S.buzz.pass.includes(id)) return; S.buzz.pass.push(id);
      this.sys(`🙅 ${m.name}: пас`); this.checkAllOut();
      this.commit();
    }
    checkAllOut() {
      const S = this.S; if (S.answerer) return false;
      const out = new Set([...S.buzz.wrong, ...(S.buzz.pass || [])]);
      if (this.players().filter(p => this.online(p)).every(p => out.has(p.id))) { this.reveal(true); return true; }
      return false;
    }
    // запоминаем, сколько оставалось на раздумье, — после неверного ответа время идёт дальше с того же места
    keepThink() { const S = this.S, T = S.timer; if (T && T.kind === 'think' && !T.done) S.buzz.left = S.paused ? T.rem : Math.max(0, T.end - Date.now()); }
    holdRead() { const S = this.S; if (S.readUntil && !S.paused) { S.readHold = Math.max(0, S.readUntil - Date.now()); S.readUntil = null; } }
    pickBuzz() {
      const S = this.S; if (S.v !== 'question' || S.answerer || !S.buzz.order.length) return;
      const cand = S.buzz.order.filter(i => !S.buzz.wrong.includes(i)); const id = cand[Math.floor(Math.random() * cand.length)]; if (!id) return;
      const m = this.mem(id); this.holdRead(); this.keepThink(); S.answerer = id; S.buzz.open = false; this.startTimer('answer', 'Отвечает ' + m.name, S.rules.answer);
      if (cand.length > 1) this.sys(`🔔 Нажали почти одновременно: ${cand.map(i => this.mem(i).name).join(', ')} — отвечает ${m.name}`);
      for (const l of this.links.values()) l.send({ k: 'sfx', s: 'buzz' }); this.commit();
    }
    answer(id, d) {
      const S = this.S, Q = this.curQ(); if (S.v !== 'question' || !Q) return;
      const val = { text: d.text != null ? String(d.text).slice(0, 300) : null, opt: d.opt != null ? String(d.opt).slice(0, 4) : null, pt: Array.isArray(d.pt) ? d.pt.slice(0, 2).map(x => Math.min(1, Math.max(0, +x || 0))) : null };
      if (this.textMode()) {
        if (!this.eligible().includes(id)) return;
        S.answers[id] = Object.assign(S.answers[id] || {}, val);
        if (this.eligible().every(e => { const a = S.answers[e]; return a && (a.text || a.opt || a.pt); })) { if (S.rules.auto || Q.atype === 'select') this.autoJudgeAll(); else { this.sys('✍ Все ответили'); this.reveal(true); } }
        this.commit(); return;
      }
      if (val.opt && !this.textMode() && (S.buzz.badOpts || []).includes(val.opt)) return; // этот вариант уже назвали неверно
      if (id !== S.answerer) {
        if (Q.atype === 'point' && S.mode === 'simple') { S.answers[id] = Object.assign(S.answers[id] || {}, val); this.commit(); }
        return;
      }
      S.typed[id] = val; S.answers[id] = Object.assign(S.answers[id] || {}, val);
      // ответ пришёл — ведущий решает, таймер ответа стоит
      if (!S.rules.auto && !(Q.atype === 'select' && val.opt) && S.timer && S.timer.kind === 'answer' && !S.timer.hold) { if (!S.paused) S.timer.rem = Math.max(0, S.timer.end - Date.now()); S.timer.hold = true; S.timer.label = '⚖ Ведущий проверяет ответ ' + ((this.mem(id) || {}).name || ''); }
      if (S.rules.auto || (Q.atype === 'select' && val.opt)) this.judge(id, this.check(val));
      else this.commit();
    }
    check(val) {
      const Q = this.curQ(); if (!val) return false;
      if (Q.atype === 'select' && Q.opts) { const r = (Q.right[0] || '').trim().toUpperCase(); if (val.opt) return val.opt.toUpperCase() === r; if (val.text) { const t = G.FUZ.norm(val.text); const o = Q.opts.find(o => o.l.toUpperCase() === r); return t === r.toLowerCase() || (o && G.FUZ.check(val.text, o.items.filter(i => i.type === 'text').map(i => i.v), [])); } return false; }
      if (Q.atype === 'point') { const r = (Q.right[0] || '').split(',').map(Number); if (!val.pt || r.length < 2 || isNaN(r[0])) return false; return Math.hypot(val.pt[0] - r[0], val.pt[1] - r[1]) <= Math.max(Q.dev, 0.03) * 1.3; }
      if (!val.text) return false;
      return G.FUZ.check(val.text, Q.right, Q.wrong);
    }
    judge(id, ok, byHost, k, zero) {
      const S = this.S, m = this.mem(id); if (!m) return;
      S.mk = S.mk || {}; if (zero) ok = false;
      const st = x => x === 'r' || x === 'w';
      const cur = S.marks[id], want = zero ? 'z' : ok ? 'r' : 'w', curK = S.mk[id] || 1, kk = +k > 0 && +k <= 100 ? +k : 1;
      if (cur) this.addScore(id, -this.deltaOf(cur, id, curK), 'отмена');
      if (cur === want && curK === kk && byHost) { delete S.marks[id]; delete S.mk[id]; if (st(cur)) m.st[cur]--; this.commit(); return; }
      S.mk[id] = kk;
      if (st(cur)) m.st[cur]--;
      S.marks[id] = want; if (st(want)) m.st[want]++;
      const d = this.deltaOf(want, id); this.addScore(id, d, zero ? 'пас (0)' : ok ? 'верно' : 'неверно', want);
      const a = S.answers[id] || {}; const shown = a.text || (a.opt ? 'вариант ' + a.opt : a.pt ? 'точка на картинке' : '');
      S.lastJudge = { id, ok, z: !!zero, text: shown, d, n: Date.now() };
      for (const l of this.links.values()) l.send({ k: 'sfx', s: ok ? 'right' : 'wrong' });
      this.sys(`${zero ? '0️⃣' : ok ? '✅' : '❌'} ${m.name}${shown ? ': «' + shown + '»' : ''} ${d > 0 ? '+' : ''}${d || ''}`);
      if (this.textMode() && S.v === 'answer' && !S.rules.auto && S.rules.autoNext && !this.R().final && this.eligible().every(e => S.marks[e])) this.startTimer('show', 'К табло через', S.rules.nextT);
      if (!this.textMode() && S.v === 'question') {
        if (ok) { S.chooser = id; this.reveal(true); return; }
        if (S.mode === 'simple') {
          S.buzz.wrong.push(id); { const to = S.typed[id]; if (to && to.opt) (S.buzz.badOpts = S.buzz.badOpts || []).push(to.opt); } S.buzz.order = []; S.answerer = null; if (S.readHold) { S.readUntil = Date.now() + S.readHold; S.readHold = 0; }
          const rest = this.players().filter(p => this.online(p) && !S.buzz.wrong.includes(p.id) && !(S.buzz.pass || []).includes(p.id) && !this.teamOut(p.id));
          if (!rest.length) { this.reveal(true); return; }
          S.buzz.open = true; S.buzz.t0 = Date.now(); if (S.buzz.left != null) { const sec = Math.max(3, S.buzz.left / 1000); this.startTimer('think', 'На раздумье', sec); } else if (!S.readUntil) this.startTimer('think', 'На раздумье', S.rules.think); else S.timer = null;
        } else { this.reveal(true); return; }
      }
      this.commit();
    }
    autoJudgeAll() {
      const S = this.S; if (S.v !== 'question') return;
      for (const id of this.eligible()) { const a = S.answers[id]; if (!S.marks[id]) this.judgeSilent(id, !!a && this.check(a)); }
      this.reveal(true);
    }
    judgeSilent(id, ok) { const S = this.S, m = this.mem(id); S.marks[id] = ok ? 'r' : 'w'; m.st[ok ? 'r' : 'w']++; this.addScore(id, this.deltaOf(S.marks[id], id), ok ? 'верно' : 'неверно', S.marks[id]); }
    reveal(go) {
      const S = this.S; S.v = 'answer'; S.buzz.open = false; S.readUntil = null; S.afterRead = null; S.timer = null;
      if (go && !S.rules.auto && S.rules.autoNext && !this.R().final && !(this.textMode() && this.eligible().some(e => !S.marks[e]))) this.startTimer('show', 'К табло через', S.rules.nextT);
      else if (S.rules.auto) this.startTimer('show', this.R().final ? 'Итоги через' : 'Дальше через', this.R().final ? S.rules.showT + 6 : S.rules.showT);
      this.commit();
    }
    // --- апелляция (оспорить «неверно») ---
    startAppeal(id) {
      const S = this.S; if (!S.rules.appeal || S.v !== 'answer' || S.appeal || S.marks[id] !== 'w') return;
      const voters = this.players().filter(p => this.online(p) && p.id !== id).map(p => p.id);
      if (!voters.length) return;
      S.appeal = { id, voters, votes: {}, prevTimer: S.timer };
      this.startTimer('appeal', 'Апелляция: голосуем', 15); this.sys(`⚖️ ${this.mem(id).name} подаёт апелляцию`); this.commit();
    }
    vote(id, ok) { const A = this.S.appeal; if (!A || !A.voters.includes(id)) return; A.votes[id] = ok; if (Object.keys(A.votes).length >= A.voters.length) this.finishAppeal(); else this.commit(); }
    finishAppeal() {
      const S = this.S, A = S.appeal; if (!A) return;
      const yes = Object.values(A.votes).filter(Boolean).length, no = Object.values(A.votes).length - yes;
      S.appeal = null;
      if (yes > no) {
        const m = this.mem(A.id);
        this.addScore(A.id, -this.deltaOf('w', A.id), 'апелляция'); m.st.w--; S.marks[A.id] = 'r'; S.mk[A.id] = 1; m.st.r++; this.addScore(A.id, this.deltaOf('r', A.id), 'апелляция принята', 'r');
        this.sys(`⚖️ Апелляция принята (${yes}:${no}) — ${m.name} получает очки`);
      } else this.sys(`⚖️ Апелляция отклонена (${yes}:${no})`);
      if (S.rules.auto && S.v === 'answer') this.startTimer('show', 'Дальше через', S.rules.showT); else S.timer = null;
      this.commit();
    }
    removeTheme(i) {
      const S = this.S, R = this.R(); if (S.v !== 'finalRemove' || S.removed.includes(i) || !R.themes[i]) return;
      if (R.themes.length - S.removed.length <= 1) return;
      S.removed.push(i); this.sys(`🗑 Убрана тема «${R.themes[i].name}»`);
      if (R.themes.length - S.removed.length === 1) { this.startFinal(); return; }
      S.removeIdx = (S.removeIdx + 1) % S.removeOrder.length; S.removeTurn = S.removeOrder[S.removeIdx];
      this.startTimer('remove', 'Убирает тему', S.rules.removeT); this.commit();
    }
    startFinal() { const R = this.R(); const t = R.themes.findIndex((_, i) => !this.S.removed.includes(i)); this.S.removeTurn = null; this.openQ(t, 0); }

    // ---------- действия ведущего / владельца ----------
    hostAct(id, d) {
      const S = this.S, a = d.a, host = this.canHost(id), owner = id === this.owner;
      const need = x => { if (!x) throw 0; };
      try {
        switch (a) {
          case 'start': need(host || owner); this.goRound(0); return;
          case 'round': need(host); this.goRound(+d.r); return;
          case 'board': need(host); this.toBoard(); return;
          case 'results': need(host); S.v = 'results'; S.timer = null; break;
          case 'pick': need(host); if (S.v === 'board') this.pickQ(+d.t, +d.q); return;
          case 'stake1': need(host); if (S.v === 'stakes') { for (const e of this.eligible()) S.answers[e] = Object.assign(S.answers[e] || {}, { stake: 1 }); this.sys('🎲 Ведущий поставил всем ставку 1'); this.showQuestion(); this.commit(); } return;
          case 'mark': need(host); { let x = d.x; if (d.amt != null) { const base = this.amountFor(d.id) || 1; x = Math.abs(+d.amt) / base; if (!+d.amt) break; } this.judge(d.id, !!d.ok, true, x, !!d.z); } return;
          case 'reveal': need(host); this.reveal(); return;
          case 'showq': need(host); if (['special', 'stakes'].includes(S.v)) this.showQuestion(); break;
          case 'openbuzz': need(host); this.openBuzz(); return;
          case 'unplay': need(host); for (const [pid, mk] of Object.entries(S.marks)) { this.addScore(pid, -this.deltaOf(mk, pid, (S.mk || {})[pid]), 'вопрос возвращён'); const m = this.mem(pid); if (m && m.st[mk] != null) m.st[mk]--; } delete S.played[`${S.cur.r}.${S.cur.t}.${S.cur.q}`]; this.toBoard(); return;
          case 'skip': need(host); this.toBoard(); return;
          case 'playall': need(host); this.R().themes.forEach((T, ti) => T.qs.forEach((_, qi) => S.played[`${S.round}.${ti}.${qi}`] = 1)); this.toBoard(); return;
          case 'pause': need(host || owner); S.paused = !S.paused;
            if (S.timer && !S.timer.hold) { if (S.paused) S.timer.rem = Math.max(0, S.timer.end - Date.now()); else S.timer.end = Date.now() + S.timer.rem; }
            if (S.readUntil) { if (S.paused) S.readRem = Math.max(0, S.readUntil - Date.now()); else S.readUntil = Date.now() + S.readRem; }
            break;
          case 'undo': need(host); { const h = S.hist.pop(); if (h) { const m = this.mem(h.id); if (m) m.score -= h.d; if (h.mark && S.marks[h.id] === h.mark) delete S.marks[h.id]; } } break;
          case 'timer': need(host); if (+d.s > 0) this.startTimer('manual', 'Время', +d.s); else S.timer = null; break;
          case 'chooser': need(host); if (this.mem(d.id)) S.chooser = d.id; break;
          case 'answerer': need(host); if (this.mem(d.id)) S.answerer = d.id; break;
          case 'sprice': need(host); if (S.special) S.special.price = Math.round(+d.v) || 0; break;
          case 'stakeset': need(host); { const v = Math.round(+d.v); if (v > 0) S.answers[d.id] = Object.assign(S.answers[d.id] || {}, { stake: v }); } break;
          case 'give': need(host); { const v = Math.round(+d.v); if (v) this.addScore(d.id, v, 'вручную'); } break;
          case 'score': need(host); { const m = this.mem(d.id); if (m) this.addScore(d.id, (Math.round(+d.v) || 0) - m.score, 'правка счёта'); } break;
          case 'rename': need(host || owner); { const m = this.mem(d.id); if (m && d.name) m.name = String(d.name).slice(0, 24); } break;
          case 'role': need(host || owner); { const m = this.mem(d.id); if (!m) break;
            if (d.role === 'showman') { S.members.forEach(x => { if (x.role === 'showman') x.role = 'player'; }); m.role = 'showman'; S.rules.auto = false; this.sys(`🎤 Ведущий теперь — ${m.name}`); }
            else if (['player', 'spectator'].includes(d.role)) m.role = d.role; } break;
          case 'addbot': need(host || owner); this.addBot(); return;
          case 'team': need(host || owner); { const m = this.mem(d.id); if (m) { m.team = Math.max(0, Math.min(3, +d.team || 0)); this.commit(); } } return;
          case 'autoteams': need(host || owner); if (!S.rules.teams) S.rules.teams = 2; this.autoTeams(); this.sys('🎲 Игроки разбиты на команды'); this.commit(); return;
          case 'kick': need(host || owner); if (this.bots) this.bots.delete(d.id); { const m = this.mem(d.id); if (m && d.id !== this.owner) { S.members = S.members.filter(x => x.id !== d.id); const l = this.links.get(d.id); if (l) { l.send({ k: 'kick' }); setTimeout(() => l.close(true), 300); this.links.delete(d.id); } this.sys(`${m.name} удалён из игры`); } } break;
          case 'msg': need(host || owner); if (d.text) this.say('📢 ' + String(d.text).slice(0, 200)); break;
          case 'rules': need(host || owner); for (const k of Object.keys(DEF_RULES)) if (k in d.rules) { const v = d.rules[k]; S.rules[k] = typeof DEF_RULES[k] === 'boolean' ? !!v : typeof DEF_RULES[k] === 'string' ? String(v || '').trim().slice(0, 40) : Math.max(0, +v || 0); }
            if (S.rules.auto) S.members.forEach(x => { if (x.role === 'showman') x.role = 'player'; });
            else if (!S.members.some(x => x.role === 'showman')) { const o = this.mem(this.owner); if (o) o.role = 'showman'; }
            G.LS.set('si-rules', Object.assign({}, S.rules, { pwd: '' })); break;
          case 'remove': need(host); this.removeTheme(+d.t); return;
          case 'delq': need(host); if (S.v === 'board') { const key = `${S.round}.${+d.t}.${+d.q}`; if (!S.played[key]) { S.played[key] = 1; (S.deleted = S.deleted || []).push({ q: key }); } this.toBoard(); } return;
          case 'delt': need(host); if (S.v === 'board') { S.delThemes = S.delThemes || {}; const tk = `${S.round}.${+d.t}`; S.delThemes[tk] = 1; (S.deleted = S.deleted || []).push({ t: tk });
            this.R().themes[+d.t].qs.forEach((_, qi) => { const key = `${S.round}.${+d.t}.${qi}`; if (!S.played[key]) { S.played[key] = 1; S.deleted.push({ q: key }); } }); this.toBoard(); } return;
          case 'undel': need(host); { const keep = []; for (const x of (S.deleted || [])) { const r = +(x.q || x.t).split('.')[0]; if (r !== S.round) { keep.push(x); continue; } if (x.q) delete S.played[x.q]; if (x.t) delete S.delThemes[x.t]; } S.deleted = keep; } if (S.v === 'roundEnd') S.v = 'board'; this.toBoard(); return;
          case 'next': need(host); if (S.v === 'question' && S.readUntil && S.seq && S.seq.length > 1 && !S.paused) {
            const now = Date.now(), el = S.readTot - (S.readUntil - now); let c = 0, b = null;
            for (const d of S.seq) { c += d; if (c > el + 50) { b = c; break; } }
            if (b != null && b <= S.seq.reduce((x, y) => x + y, 0) + 1) { S.readUntil = now + (S.readTot - b); S.seqSkip = (S.seqSkip || 0) + 1; this.commit(); return; }
            this.reveal();
          } else if (S.v === 'question') this.reveal(); else if (S.v === 'answer') this.next(); else if (['special', 'stakes'].includes(S.v)) this.showQuestion(); else if (S.v === 'roundIntro') this.toBoard(); else if (S.v === 'roundEnd' || S.v === 'lobby') this.goRound(S.v === 'lobby' ? 0 : S.round + 1); else break; return;
          case 'reset': need(owner || host); Object.assign(S, { v: 'lobby', round: 0, played: {}, chooser: null, cur: null, hist: [], timer: null }); S.members.forEach(m => { m.score = 0; m.st = { r: 0, w: 0, first: 0, rt: 0, rn: 0, best: 0 }; }); break;
          case 'bid': need(host); this.bid(id, d.v); return;
          case 'give_cat': need(host); this.giveCat(id, d.to); return;
          case 'replay': need(host); for (const l of this.links.values()) l.send({ k: 'replay' }); return;
        }
      } catch (e) { if (e !== 0) console.error(e); return; }
      this.commit();
    }

    // ---------- список игр (на стартовой странице) ----------
    saveGame(force) {
      const S = this.S; if (S.v === 'lobby' || !S.gid) return;
      const now = Date.now(), done = S.v === 'results';
      if (!force && this.lastGameSave && now - this.lastGameSave < 3000 && this.lastGameV === S.v) { if (!this.gameT) this.gameT = setTimeout(() => { this.gameT = null; this.saveGame(true); }, 3000); return; }
      this.lastGameSave = now; this.lastGameV = S.v;
      const R = this.R();
      const e = { gid: S.gid, pkgId: this.pkg.id, rec: this.recId || null, name: this.pkg.name, code: this.code, t0: S.t0 || now, t: now, done, auto: !!S.rules.auto,
        round: done ? '' : (R ? R.name : ''), ri: S.round, rn: this.pkg.rounds.length,
        players: S.members.filter(m => m.role === 'player' || m.score).map(m => ({ name: m.name, avatar: m.avatar, score: m.score })).sort((a, b) => b.score - a.score) };
      const list = (G.LS.get('si-games', []) || []).filter(g => g.gid !== e.gid);
      list.unshift(e); G.LS.set('si-games', list.slice(0, 60));
    }
    // ---------- рассылка ----------
    commit() { if (this.flushQ) return; this.flushQ = true; queueMicrotask(() => { this.flushQ = false; this.flush(); }); }
    flush() {
      const S = this.S;
      if (S.toast && Date.now() - S.toast.id > 8000) S.toast = null;
      G.LS.set('si-save-' + this.pkg.id, { S, code: this.code });
      this.saveGame();
      const P = this.pub(), X = this.secret();
      for (const [cid, l] of this.links) l.send({ k: 'state', P, X: this.isShowman(cid) || (cid === this.owner && this.canHost(cid) && !S.rules.auto) ? X : null });
    }
    pub() {
      const S = this.S, R = this.R(), Q = this.curQ(), T = this.curT();
      const P = {
        v: S.v, code: this.code, owner: this.owner, pkg: { name: this.pkg.name, authors: this.pkg.authors }, logo: this.pkg.logo && this.pkg.logo.key ? { type: 'image', key: this.pkg.logo.key } : null,
        round: R ? { i: S.round, n: this.pkg.rounds.length, name: R.name, final: R.final, themes: R.themes.map(t => t.name) } : null,
        rounds: this.pkg.rounds.map(r => r.name),
        members: S.members.map(m => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color, role: m.role, online: this.online(m), score: m.score, team: S.rules.teams ? (m.team || 0) : null })),
        picking: S.v === 'board' ? S.picking || null : null, chooser: S.chooser, rules: Object.assign({}, S.rules, { pwd: S.rules.pwd ? 1 : '' }), paused: S.paused, toast: S.toast, mode: S.mode, answerer: S.answerer, marks: S.marks, mk: S.mk || {}, lastJudge: S.lastJudge,
        buzz: { open: S.buzz.open, order: S.buzz.order, wrong: S.buzz.wrong, pass: S.buzz.pass || [], badOpts: S.buzz.badOpts || [] },
        timer: S.timer ? { label: S.timer.label, dur: S.timer.dur, rem: S.paused || S.timer.hold ? S.timer.rem : Math.max(0, S.timer.end - Date.now()), frozen: S.paused || !!S.timer.hold, kind: S.timer.kind } : null,
        said: S.v === 'question' && S.answerer && S.typed[S.answerer] ? (() => { const a = S.typed[S.answerer]; return a.text || (a.opt ? 'вариант ' + a.opt : a.pt ? '📍 точка на картинке' : ''); })() : null, seqSkip: S.v === 'question' ? (S.seqSkip || 0) : 0, readHold: S.v === 'question' && !!S.readHold, read: S.v === 'question' && S.readUntil ? { speed: S.rules.speed, rem: S.paused ? S.readRem : S.readUntil - Date.now(), tot: S.readTot || 0 } : null, readLeft: S.v === 'question' && S.readHold ? S.readHold : null,
        roundKeys: this.roundKeys().length, histN: S.hist.length, delN: (S.deleted || []).filter(x => +(x.q || x.t).split('.')[0] === S.round).length,
        appeal: S.appeal ? { id: S.appeal.id, voters: S.appeal.voters, n: Object.keys(S.appeal.votes).length, voted: Object.keys(S.appeal.votes) } : null,
      };
      if (['board', 'roundEnd'].includes(S.v) && R) P.board = R.themes.map((T2, ti) => ({ name: T2.name, del: !!(S.delThemes || {})[`${S.round}.${ti}`], cells: T2.qs.map((q, qi) => ({ p: q.price, x: !!S.played[`${S.round}.${ti}.${qi}`] })) }));
      if (S.v === 'finalRemove') { P.fthemes = R.themes.map((t, i) => ({ name: t.name, x: S.removed.includes(i) })); P.removeTurn = S.removeTurn; }
      if (S.v === 'auction' && S.auction) { const A = S.auction; P.auction = { turn: A.turn, high: A.high, passed: A.passed, order: A.order, allin: A.allin, opts: this.bidOptions(A.turn) }; }
      if (S.v === 'cat') P.cat = { from: S.chooser, cands: this.catCandidates() };
      if (S.v === 'catPrice') P.catRange = S.special.range;
      if (Q) {
        const rFinal = R.final;
        P.head = { theme: T.name, price: rFinal ? '' : (S.special && S.special.price != null ? S.special.price : Q.price), label: LABELS[S.mode] || '' };
        P.special = S.special ? { theme: S.special.theme, price: S.special.price, label: LABELS[S.mode] } : null;
        P.eligible = this.eligible(); P.textMode = this.textMode();
        P.staked = Object.keys(S.answers).filter(id => S.answers[id].stake != null);
        P.answered = Object.keys(S.answers).filter(id => { const a = S.answers[id]; return a.text || a.opt || a.pt; });
        P.atype = Q.atype;
        const pi = it => ({ type: it.type, v: it.type === 'text' || !it.key ? it.v : '', key: it.key || null, wf: it.wf !== false, dur: it.dur || 0 });
        if (S.v === 'question' || S.v === 'answer') { P.items = Q.items.filter(i => i.type !== 'say').map(pi); P.opts = Q.opts ? Q.opts.map(o => ({ l: o.l, items: o.items.map(pi) })) : null; P.point = Q.atype === 'point'; }
        if (S.v === 'answer') {
          let pt = null; if (P.point) { const a = (Q.right[0] || '').split(',').map(Number); if (a.length >= 2 && !isNaN(a[0])) pt = a; }
          P.ans = { right: Q.right, items: Q.aitems.map(pi), comment: Q.comment, sel: Q.atype === 'select' ? (Q.right[0] || '').trim() : null, pt };
          P.answers = Object.keys(S.answers).filter(id => this.mem(id)).map(id => { const a = S.answers[id]; return { id, name: this.mem(id).name, text: a.text || (a.opt ? a.opt : ''), pt: a.pt, stake: ['stakeAll', 'final'].includes(S.mode) ? a.stake : null, m: S.marks[id] || null }; });
          // финал: ответы открываются по одному, от меньшего счёта к большему (порядок фиксируется при первом показе)
          if (S.mode === 'final' && P.answers.length > 1) {
            const ck = JSON.stringify(S.cur); if (S.finKey !== ck) { S.finKey = ck; S.finOrder = P.answers.map(a => a.id).sort((x, y) => (this.mem(x).score - this.mem(y).score) || 0); }
            const ord = S.finOrder.filter(i => P.answers.some(a => a.id === i)).concat(P.answers.map(a => a.id).filter(i => !S.finOrder.includes(i)));
            const list = ord.map(i => P.answers.find(a => a.id === i)); let n = 0; while (n < list.length && list[n].m) n++;
            P.answers = list.slice(0, Math.min(list.length, n + 1)); P.finHidden = list.length - P.answers.length;
          }
        }
      }
      if (S.v === 'results') P.stats = S.members.filter(m => m.role === 'player').map(m => ({ id: m.id, name: m.name, avatar: m.avatar, score: m.score, r: m.st.r, w: m.st.w, first: m.st.first, rt: m.st.rn ? Math.round(m.st.rt / m.st.rn) : null, best: m.st.best, worst: m.st.worst || 0, acc: m.st.r + m.st.w ? m.st.r / (m.st.r + m.st.w) : null, color: m.color }));
      return P;
    }
    secret() {
      const S = this.S, Q = this.curQ(); if (!Q) return { hist: S.hist.slice(-12), pwd: S.rules.pwd };
      const hints = {}; for (const [id, a] of Object.entries(S.answers)) if (a.text || a.opt || a.pt) hints[id] = this.check(a);
      return { pwd: S.rules.pwd, right: Q.right, wrong: Q.wrong, comment: Q.comment, say: Q.items.filter(i => i.type === 'say').map(i => i.v).join(' '), answers: S.answers, hints, typed: S.typed, hist: S.hist.slice(-12), atype: Q.atype };
    }
  }
  Object.assign(G, { Engine, LABELS, DEF_RULES });
})();

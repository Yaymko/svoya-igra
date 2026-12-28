'use strict';
// Отрисовка «сцены» — одинаково у всех участников.
(function () {
  const { esc } = G;
  const MEDIA = G.MEDIA = {};
  let soundTipShown = false;

  function setMedia(key, buf, mime) { if (!MEDIA[key]) MEDIA[key] = URL.createObjectURL(new Blob([buf], { type: mime })); fillMedia(); }
  function fillMedia() {
    G.$$('[data-key]').forEach(el => {
      const u = MEDIA[el.dataset.key]; if (!u || el.dataset.ok) return;
      el.dataset.ok = 1; el.src = u; if (el.tagName === 'AUDIO' || el.tagName === 'VIDEO') { el.volume = G.SND.vol; el.muted = !!G.SND.muted; } el.closest('.ld') && el.closest('.ld').classList.remove('ld');
      if (el.tagName === 'IMG') { const st = el.closest('#stage'); if (st) revealImgs(st); }
      if ((el.tagName === 'AUDIO' || el.tagName === 'VIDEO') && el.dataset.auto && !el.closest('.tw-hide') && !(el.closest('[data-hold],[data-waitend]') || {}).style?.display) playEl(el);
    });
  }
  document.addEventListener('timeupdate', e => { const m = e.target, b = m.parentElement && m.parentElement.querySelector('.abar i'); if (b && m.duration) b.style.width = (m.currentTime / m.duration * 100) + '%'; }, true);
  document.addEventListener('ended', e => { const b = e.target.parentElement && e.target.parentElement.querySelector('.abar i'); if (b) b.style.width = '100%'; }, true);
  function playEl(m) { if (document.body.classList.contains('paused')) { m.dataset.want = 1; return; } delete m.dataset.want; m.muted = !!G.SND.muted; m.volume = G.SND.vol; m.play().catch(() => soundTip()); }
  function soundTip() {
    if (soundTipShown || G.$('#soundtip')) return; soundTipShown = true;
    const d = document.createElement('div'); d.className = 'overlay'; d.id = 'soundtip'; d.innerHTML = '<div>🔊 Нажмите, чтобы включить звук</div>';
    d.onclick = () => { d.remove(); soundTipShown = false; G.$$('#stage audio[data-auto], #stage video[data-auto]').forEach(m => !m.closest('.tw-hide') && !m.ended && m.play().catch(() => {})); };
    document.body.appendChild(d);
  }
  function replayMedia() { G.$$('#stage audio, #stage video').forEach(m => { m.currentTime = 0; m.play().catch(() => {}); }); }

  function itemHTML(it, auto) {
    if (it.type === 'text' || it.type === 'say') return `<div class="qtext">${esc(it.v)}</div>`;
    let src;
    if (it.key) src = `data-key="${esc(it.key)}"`;
    else if (/^https?:\/\//.test(it.v || '')) src = `src="${esc(it.v)}"`;
    else return `<div class="missing">[нет файла в пакете: ${esc(it.v)}]</div>`;
    const a = auto ? 'data-auto="1"' : '';
    const ld = it.key && !MEDIA[it.key] ? ' ld' : '';
    if (it.type === 'image') return `<div class="mw${ld}"><img class="m" ${src} alt=""></div>`;
    if (it.type === 'audio') return `<div class="mw aud${ld}"><div class="note">🎵</div><audio class="m" ${src} ${a} ${auto ? '' : 'controls'}></audio>${auto ? '<div class="abar"><i></i></div>' : ''}</div>`;
    if (it.type === 'video') return `<div class="mw vid${ld}"><video class="m" ${src} ${a} playsinline ${auto ? '' : 'controls'}></video>${auto ? '<div class="abar"><i></i></div>' : ''}</div>`;
    if (it.type === 'html') return `<div class="mw${ld}"><iframe class="m" ${src} sandbox="allow-scripts"></iframe></div>`;
    return `<div class="qtext">${esc(it.v)}</div>`;
  }
  // группы картинок: подряд идущие с waitForFinish=False — вместе (в строку); иначе — по одной, сменяя друг друга
  function mediaGroups(items) {
    const out = []; let cur = null;
    for (const it of items) {
      if (it.type === 'image') { if (!cur) { cur = { imgs: [] }; out.push(cur); } cur.imgs.push(it); if (it.wf !== false) cur = null; }
      else { cur = null; out.push({ it }); }
    }
    return out;
  }
  const IMG_T = 5000;
  function seqHold(items) {
    const gs = mediaGroups(items), holds = [];
    gs.forEach((g, i) => { if (g.imgs && gs.slice(i + 1).some(x => x.imgs)) { const last = g.imgs[g.imgs.length - 1]; holds.push(last.dur || IMG_T); } });
    return holds;
  }
  function itemsHTML(items, auto, seq) {
    const gs = mediaGroups(items); let h = '';
    gs.forEach((g, i) => {
      if (!g.imgs) {
        const media = ['audio', 'video'].includes(g.it.type), later = gs.slice(i + 1).some(x => x.imgs || (x.it && ['audio', 'video', 'image'].includes(x.it.type)));
        h += seq && media && g.it.wf !== false && later ? `<div class="mgrp" data-waitend="${g.it.dur || 180000}">${itemHTML(g.it, auto)}</div>` : itemHTML(g.it, auto); return;
      }
      const inner = g.imgs.map(x => itemHTML(x, auto)).join('');
      const later = gs.slice(i + 1).some(x => x.imgs);
      const hold = seq && later ? ` data-hold="${g.imgs[g.imgs.length - 1].dur || IMG_T}"` : '';
      h += g.imgs.length > 1 ? `<div class="mrow n${g.imgs.length}"${hold}>${inner}</div>` : (hold ? `<div class="mgrp"${hold}>${inner}</div>` : inner);
    });
    return h;
  }
  const nm = (P, id) => { const m = P.members.find(x => x.id === id); return m ? m.name : '—'; };
  const av = (P, id) => { const m = P.members.find(x => x.id === id); return m ? `<span class="av" style="--c:${esc(m.color)}">${m.avatar}</span>` : ''; };

  function stageHTML(P, me) {
    const head = P.head ? `<div class="head"><span>${esc(P.head.theme)}</span>${P.head.price !== '' && P.head.price != null ? `<b>${esc(P.head.price)}</b>` : ''}${P.head.label ? `<i>${esc(P.head.label)}</i>` : ''}</div>` : '';
    const isHost = me && me.host;
    switch (P.v) {
      case 'lobby': {
        const pl = P.members.filter(m => m.role === 'player'), sp = P.members.filter(m => m.role === 'spectator'), sh = P.members.find(m => m.role === 'showman');
        return `<div class="lobby"><div class="pk">${P.logo ? `<div class="logo">${itemHTML(P.logo)}</div>` : ''}<h1>${esc(P.pkg.name)}</h1>${P.pkg.authors ? `<p class="dim">Авторы: ${esc(P.pkg.authors)}</p>` : ''}
          <p class="dim">${P.rounds.length} раунд(а) · ${P.rules.auto ? '🤖 автоведущий' : '🎤 ведущий: ' + esc(sh ? sh.name : 'ещё нет')}</p></div>
          <div class="seats">${pl.map(m => `<div class="seat">${av(P, m.id)}<b>${esc(m.name)}</b>${m.online ? '' : '<small>не в сети</small>'}</div>`).join('') || '<div class="dim">Ждём игроков…</div>'}</div>
          ${sp.length ? `<p class="dim">Зрители: ${sp.map(m => esc(m.name)).join(', ')}</p>` : ''}
          ${G.TV ? `<div class="tvqr"><div class="qr">${qrSVG(location.href.split('#')[0].split('?')[0] + '#' + P.code)}</div><div><div class="sub">Наведите камеру телефона или введите код на сайте</div><div class="code big">${esc(P.code)}</div></div></div>` : `<div class="invite-hint">Позовите друзей: кнопка <b>🔗 Пригласить</b> вверху — ссылка и QR-код. Код комнаты <b class="code">${esc(P.code)}</b></div>`}</div>`;
      }
      case 'roundIntro': return `<div class="intro"><div class="rnum">Раунд ${P.round.i + 1} из ${P.round.n}</div><h1>${esc(P.round.name)}</h1><div class="tlist">${P.round.themes.map(t => `<span>${esc(t)}</span>`).join('')}</div></div>`;
      case 'roundEnd': return `<div class="intro"><h1>Раунд «${esc(P.round.name)}» окончен</h1>${standings(P)}</div>`;
      case 'board': {
        const canPick = isHost || (me && P.chooser === me.id);
        let h = `<div class="rname">${esc(P.round.name)}</div>${isHost && me.delMode ? '<div class="sub small delhint">✂ Режим удаления: клик по теме — убрать тему, по цене — убрать вопрос</div>' : ''}<div class="board" style="--cols:${Math.max(...P.board.map(t => t.cells.length))}">`;
        const del = isHost && me.delMode;
        P.board.forEach((T, ti) => { if (T.del) return; const pk = P.picking && P.picking.t === ti; h += `<div class="th ${del ? 'can del' : ''} ${pk ? 'pick' : ''}" ${del ? `data-delt="${ti}"` : ''}>${esc(T.name)}</div>` + T.cells.map((c, qi) => c.x ? `<div class="cell x"></div>` : `<div class="cell ${canPick && !P.picking ? 'can' : ''} ${del ? 'del' : ''} ${pk && P.picking.q === qi ? 'pick' : ''}" data-cell="${ti},${qi}">${c.p}</div>`).join(''); });
        return h + '</div>';
      }
      case 'finalRemove': return `<div class="rname">${esc(P.round.name)}</div><div class="sub">Убираем темы по очереди. Сейчас убирает: ${av(P, P.removeTurn)} <b>${esc(nm(P, P.removeTurn))}</b></div><div class="fthemes">` +
        P.fthemes.map((t, i) => `<div class="fth ${t.x ? 'x' : ''} ${!t.x && (isHost || (me && me.id === P.removeTurn)) ? 'can' : ''}" data-ft="${i}">${esc(t.name)}</div>`).join('') + '</div>';
      case 'cat': return head + `<div class="big splash cat">🐱 Кот в мешке!</div><div class="sub">Тема: <b>${esc(P.special.theme)}</b> · цена ${esc(P.special.price)}${P.catRangeTxt || ''}</div>
        <div class="sub">${av(P, P.cat.from)} <b>${esc(nm(P, P.cat.from))}</b> выбирает, кому отдать кота</div>
        ${me && (me.id === P.cat.from || isHost) ? `<div class="pickrow">${P.cat.cands.map(id => `<button class="pbtn" data-give="${esc(id)}">${av(P, id)} ${esc(nm(P, id))}</button>`).join('')}</div>` : ''}`;
      case 'catPrice': return head + `<div class="big">🐱 Выбор цены</div><div class="sub">${esc(nm(P, P.answerer))} выбирает цену от ${P.catRange.min} до ${P.catRange.max}</div>`;
      case 'auction': {
        const A = P.auction;
        return head + `<div class="big splash auc">💰 Аукцион</div><div class="sub">Тема: <b>${esc(P.special.theme)}</b> · стартовая цена ${esc(P.special.price)}</div>
          <div class="bids">${A.order.map(id => `<div class="bid ${A.turn === id ? 'turn' : ''} ${A.passed.includes(id) ? 'pass' : ''} ${A.high && A.high.id === id ? 'high' : ''}">${av(P, id)}<b>${esc(nm(P, id))}</b><span>${A.high && A.high.id === id ? (A.allin && A.high.id === id ? 'ва-банк ' : '') + A.high.v : A.passed.includes(id) ? 'пас' : A.turn === id ? 'думает…' : ''}</span></div>`).join('')}</div>`;
      }
      case 'special': return head + `<div class="big splash">${esc(P.special.label)}</div><div class="sub">Тема: <b>${esc(P.special.theme)}</b>${P.special.price ? ' · цена ' + esc(P.special.price) : ''}</div>` + (P.answerer ? `<div class="sub">Отвечает: ${av(P, P.answerer)} <b>${esc(nm(P, P.answerer))}</b></div>` : '');
      case 'stakes': return head + `<div class="big">🎲 Делайте ставки</div><div class="sub">Тема: <b>${esc(P.head.theme)}</b></div><div class="sub">Ставки сделали: ${P.staked.map(id => esc(nm(P, id))).join(', ') || '—'}</div>`;
      case 'question': case 'answer': {
        const rev = P.v === 'answer'; let h = head;
        if (!rev) {
          if (P.point) h += P.items.map(i => i.type === 'image' ? `<div class="pt">${itemHTML(i)}</div>` : itemHTML(i, true)).join('');
          else h += itemsHTML(P.items, true, true);
          if (P.opts) h += '<div class="opts">' + P.opts.map(o => `<div class="opt" data-opt="${esc(o.l)}"><b>${esc(o.l)}</b>${o.items.map(i => i.type === 'text' ? `<span>${esc(i.v)}</span>` : itemHTML(i)).join('')}</div>`).join('') + '</div>';
          if (P.point) h += '<div class="sub small">Ответ — место на картинке</div>';
          return h;
        }
        if (P.point) {
          h += P.items.filter(i => i.type === 'text').map(i => itemHTML(i)).join('');
          const img = P.items.find(i => i.type === 'image');
          if (img) h += `<div class="pt">${itemHTML(img)}${(P.answers || []).filter(a => a.pt).map(a => `<div class="pp ${a.m === 'r' ? 'r' : a.m === 'w' ? 'w' : ''}" style="left:${a.pt[0] * 100}%;top:${a.pt[1] * 100}%"><span>${esc(a.name)}</span></div>`).join('')}${P.ans.pt ? `<div class="mk" style="left:${P.ans.pt[0] * 100}%;top:${P.ans.pt[1] * 100}%"></div>` : ''}</div>`;
        } else if (P.opts) {
          h += P.items.filter(i => i.type === 'text').map(i => itemHTML(i)).join('');
          h += '<div class="opts">' + P.opts.map(o => `<div class="opt ${P.ans.sel === o.l ? 'right' : ''}"><b>${esc(o.l)}</b>${o.items.map(i => i.type === 'text' ? `<span>${esc(i.v)}</span>` : itemHTML(i)).join('')}</div>`).join('') + '</div>';
        }
        if (!P.point) {
          let at = P.ans.right.join(' / ');
          if (P.ans.sel && P.opts) { const o = P.opts.find(o => o.l === P.ans.sel); at = P.ans.sel + (o ? ' — ' + o.items.filter(i => i.type === 'text').map(i => i.v).join(' ') : ''); }
          h += `<div class="answer">${esc(at)}</div>`;
        }
        if (P.ans.comment) h += `<div class="comment">${esc(P.ans.comment)}</div>`;
        if (P.textMode && P.answers && P.answers.length) h += '<div class="answers">' + P.answers.map(a => `<div class="${a.m || ''}">${av(P, a.id)}<b>${esc(a.name)}</b><span class="grow">${esc(a.text || (a.pt ? '📍' : '—'))}</span>${a.stake != null ? `<span class="dim">ставка ${a.stake}</span>` : ''}${isHost ? `<span class="sj"><button class="${a.m === 'r' ? 'ok' : 'sec'}" data-sj="${esc(a.id)}" data-ok="1" title="Верно">✓</button><button class="${a.m === 'w' ? 'bad' : 'sec'}" data-sj="${esc(a.id)}" data-ok="0" title="Неверно">✗</button><button class="${a.m === 'z' ? 'warn' : 'sec'}" data-sj="${esc(a.id)}" data-ok="0" data-z="1" title="Пас / 0">0</button></span>` : `<span>${a.m === 'r' ? '✅' : a.m === 'w' ? '❌' : a.m === 'z' ? '0️⃣' : ''}</span>`}</div>`).join('') + '</div>';
        if (P.finHidden) h += `<div class="sub small finrest">🔒 Ещё ${P.finHidden} ${P.finHidden === 1 ? 'ответ' : P.finHidden < 5 ? 'ответа' : 'ответов'} — откроется после оценки</div>`;
        h += itemsHTML(P.ans.items, true);
        return h;
      }
      case 'results': return `<div class="intro"><h1>🏆 Итоги игры</h1>${standings(P)}<div class="btns"><button class="ok big" data-card="1">📸 Карточка итогов</button></div>${statsTable(P)}</div>`;
    }
    return '';
  }
  function standings(P) {
    const ps = P.members.filter(m => m.role === 'player').sort((a, b) => b.score - a.score);
    let th = '';
    if (P.rules && P.rules.teams) { const n = Math.min(4, Math.max(2, P.rules.teams)); const ts = G.TEAMS.slice(0, n).map((t, i) => ({ t, ms: ps.filter(m => (m.team || 0) === i) })).map(x => Object.assign(x, { s: x.ms.reduce((a, m) => a + m.score, 0) })).sort((a, b) => b.s - a.s);
      th = `<div class="tstand">${ts.map((x, k) => `<div class="tst ${k === 0 ? 'win' : ''}" style="--tc:${x.t.c}"><span class="place">${['🥇', '🥈', '🥉'][k] || k + 1}</span><b>${x.t.i} ${x.t.n}</b><span class="sc">${x.s}</span><small>${x.ms.map(m => esc(m.name)).join(', ')}</small></div>`).join('')}</div>`; }
    return th + `<div class="podium">${ps.map((m, i) => `<div class="pl p${i}"><span class="place">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="av big" style="--c:${esc(m.color)}">${m.avatar}</span><b>${esc(m.name)}</b><span class="sc">${m.score}</span></div>`).join('')}</div>`;
  }
  function statsTable(P) {
    if (!P.stats || !P.stats.length) return '';
    const best = (k, f) => { let b = null; for (const s of P.stats) if (s[k] != null && (b == null || f(s[k], b[k]))) b = s; return b; };
    const fast = best('rt', (a, b) => a < b), acc = best('r', (a, b) => a > b), big = best('best', (a, b) => a > b), btn = best('first', (a, b) => a > b);
    const award = (b, t, v) => b ? `<div class="award"><span>${t}</span><b>${esc(b.name)}</b><small>${v}</small></div>` : '';
    const AW = G.card ? G.card.awards(P) : [];
    return `<div class="awards">${AW.length ? AW.map(a => award(a[2], a[0] + ' ' + a[1], esc(a[3]))).join('') : award(fast, '⚡ Самая быстрая кнопка', fast && fast.rt != null ? (fast.rt / 1000).toFixed(2) + ' с в среднем' : '') + award(acc, '🎯 Больше всех верных', acc ? acc.r + ' ответов' : '') + award(big, '💎 Самый крупный куш', big ? '+' + big.best : '') + award(btn, '🔔 Чаще всех жал первым', btn ? btn.first + ' раз' : '')}</div>
      <table class="stats"><tr><th>Игрок</th><th>Счёт</th><th>Верно</th><th>Неверно</th><th>Первым</th><th>Реакция</th></tr>${P.stats.sort((a, b) => b.score - a.score).map(s => `<tr><td>${s.avatar} ${esc(s.name)}</td><td>${s.score}</td><td>${s.r}</td><td>${s.w}</td><td>${s.first}</td><td>${s.rt != null ? (s.rt / 1000).toFixed(2) + ' с' : '—'}</td></tr>`).join('')}</table>`;
  }

  // ---------- печатная машинка ----------
  // Показ вопроса по времени: текст по буквам, картинки и звук по очереди (как в .siq).
  // el — сколько мс вопроса уже прошло (по часам ведущего), поэтому после перерисовки состояние то же.
  let TW = null, TWP = false, TWPAt = 0, TWshift = null, TWSKIP = 0;
  function typewrite(root, speed, key, el) {
    clearInterval(TW); TW = null; TWSKIP = 0;
    const items = [...root.children].filter(e => !e.classList.contains('head'));
    const texts = new Map(); items.forEach(e => { if (e.classList.contains('qtext')) { const full = e.textContent; e.textContent = ''; const sp = []; for (const ch of full) { const s = document.createElement('span'); s.className = 'tc'; s.textContent = ch; e.appendChild(s); sp.push(s); } texts.set(e, sp); } });
    if (!texts.size && !root.querySelector('[data-hold],[data-waitend]')) return;
    const cps = speed > 0 ? speed : 0;
    let cur = Date.now() - Math.max(0, el || 0), i = 0, held = null, waitEnd = null, live = (el || 0) < 1500;
    TWshift = d => { cur += d; };
    items.forEach(e => e.classList.add('tw-hide'));
    const step = () => {
      if (TWP) return;
      const now = Date.now();
      while (i < items.length) {
        const e = items[i];
        if (TWSKIP > 0) {
          // ведущий нажал → : текущий шаг (текст / кадр / трек) заканчивается сразу
          TWSKIP--; e.classList.remove('tw-hide');
          if (texts.has(e)) { texts.get(e).forEach(s => s.classList.add('on')); cur = now; i++; continue; }
          if (e.dataset.hold) { delete e.dataset.pend; cur = now - (+e.dataset.hold + (+root.dataset.pimg || 0)); }
          else if (e.dataset.waitend) { e.dataset.done = 1; cur = now; }
          else { i++; continue; }
        }
        if (e.classList.contains('tw-hide')) {
          e.classList.remove('tw-hide');
          if (!texts.has(e) && !e.dataset.waitend && live) e.querySelectorAll('audio[data-auto],video[data-auto]').forEach(m => m.dataset.ok && playEl(m));
        }
        if (texts.has(e)) {
          const sp = texts.get(e), need = cps ? sp.length * 1000 / cps : 0;
          const n = cps ? Math.min(sp.length, Math.floor((now - cur) * cps / 1000)) : sp.length;
          for (let k = 0; k < n; k++) if (!sp[k].classList.contains('on')) sp[k].classList.add('on');
          if (n < sp.length) return;
          cur += need; i++; continue;
        }
        if (e.dataset.hold) {
          const ms = +e.dataset.hold + (+root.dataset.pimg || 0);
          if (held !== e) {
            held = e;
            // картинка ещё грузится у этого игрока — не тратим её время, ждём
            const pend = [...e.querySelectorAll('img')].some(im => !im.dataset.ok || !im.complete || !im.naturalWidth);
            if (pend && now - cur < 1000) { e.dataset.pend = 1; }
          }
          if (e.dataset.pend) { const pend = [...e.querySelectorAll('img')].some(im => !im.dataset.ok || !im.complete || !im.naturalWidth); if (pend && now - cur < 55000) { cur = now; return; } delete e.dataset.pend; }
          if (now - cur < ms) return;
          cur += ms; if (items.slice(i + 1).some(x => x.matches('.mrow,.mgrp,.mw'))) e.style.display = 'none'; held = null; i++; continue;
        }
        if (e.dataset.waitend) {
          const m = e.querySelector('audio,video');
          if (waitEnd !== e) {
            waitEnd = e; e.dataset.done = '';
            if (m) {
              const fin = () => { e.dataset.done = 1; };
              m.addEventListener('ended', fin, { once: true }); m.addEventListener('error', fin, { once: true });
              if (m.dataset.ok) playEl(m); else m.dataset.auto = 1;
            } else e.dataset.done = 1;
          }
          if (!e.dataset.done && now - cur < (+e.dataset.waitend || 180000)) return;
          cur = now; waitEnd = null; if (m) m.pause(); if (items.slice(i + 1).some(x => x.matches('.mrow,.mgrp,.mw'))) e.style.display = 'none'; i++; continue;
        }
        i++;
      }
      clearInterval(TW); TW = null;
    };
    const stepR = () => { step(); revealImgs(root); };
    // перемотка до текущего момента без звука, дальше — вживую
    const wasLive = live; stepR(); live = true;
    if (!wasLive) items.forEach((e, k) => { if (k < i && !texts.has(e)) e.querySelectorAll('audio,video').forEach(m => { m.removeAttribute('data-auto'); }); });
    if (i < items.length) TW = setInterval(stepR, 40);
  }
  // постепенное проявление картинок сверху вниз (настройка «Картинки сверху вниз»)
  function revealImgs(root) {
    if (!root || !root.dataset.pimg) return;
    root.querySelectorAll('img.m:not(.pr)').forEach(im => {
      if (im.closest('.pt,.opt,.tw-hide') || (im.closest('[data-hold],[data-waitend]') || {}).style?.display === 'none') return;
      const go = () => { im.style.animationDuration = (+root.dataset.pimg / 1000) + 's'; im.classList.add('pr'); };
      if (im.complete && im.naturalWidth) go(); else if (!im.dataset.prw) { im.dataset.prw = 1; im.addEventListener('load', () => { if (!im.closest('.tw-hide')) go(); }, { once: true }); }
    });
  }
  function stopTypewriter() { clearInterval(TW); TW = null; }
  function pauseTypewriter(on) { on = !!on; if (on && !TWP) TWPAt = Date.now(); if (!on && TWP && TWshift) TWshift(Date.now() - TWPAt); TWP = on; }

  // ---------- таймер ----------
  let TIM = null;
  function setTimer(T) { TIM = T ? { label: T.label, dur: T.dur, end: Date.now() + T.rem, rem: T.rem, frozen: !!T.frozen, kind: T.kind } : null; drawTimer(); }
  function drawTimer() {
    const el = G.$('#timer'); if (!el) return;
    if (!TIM || ['splash'].includes(TIM.kind)) { el.classList.add('off'); return; }
    el.classList.remove('off');
    const rem = TIM.frozen ? TIM.rem : Math.max(0, TIM.end - Date.now());
    el.firstElementChild.style.width = (TIM.dur ? rem / TIM.dur * 100 : 0) + '%';
    el.classList.toggle('low', rem <= 5000);
    el.lastElementChild.textContent = (TIM.label ? TIM.label + ': ' : '') + (rem > 0 ? Math.ceil(rem / 1000) + ' с' : 'время вышло') + (TIM.frozen && rem > 0 ? ' ⏸' : '');
  }
  setInterval(drawTimer, 200);

  function flyEmoji(e, name) {
    const d = document.createElement('div'); d.className = 'fly'; d.style.left = (10 + Math.random() * 80) + '%';
    d.innerHTML = `<span>${esc(e)}</span><small>${esc(name)}</small>`; document.body.appendChild(d); setTimeout(() => d.remove(), 3000);
  }
  function qrSVG(text) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (e) { return ''; } }

  Object.assign(G, { twSkip: () => { TWSKIP++; }, mediaGroups, revealImgs, seqHold, setMedia, fillMedia, replayMedia, itemHTML, stageHTML, typewrite, stopTypewriter, pauseTypewriter, setTimer, flyEmoji, qrSVG, playEl, avHTML: av, nameOf: nm });
})();

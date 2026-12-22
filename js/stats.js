'use strict';
// Профиль игрока: статистика по всем играм на этом устройстве и ачивки (хранится в localStorage, si-stats).
(function () {
  const KEY = 'si-stats';
  const ACH = [
    ['debut', '🎮', 'Дебют', 'Сыграть первую игру', s => s.games >= 1],
    ['win', '🏆', 'Чемпион', 'Выиграть игру', s => s.wins >= 1],
    ['wins5', '👑', 'Династия', 'Выиграть 5 игр', s => s.wins >= 5],
    ['games10', '🎖', 'Завсегдатай', 'Сыграть 10 игр', s => s.games >= 10],
    ['right50', '📚', 'Эрудит', '50 верных ответов', s => s.right >= 50],
    ['right200', '🧠', 'Ходячая энциклопедия', '200 верных ответов', s => s.right >= 200],
    ['streak3', '🔥', 'В ударе', '3 верных подряд', s => s.streakMax >= 3],
    ['streak5', '☄️', 'Неудержимый', '5 верных подряд', s => s.streakMax >= 5],
    ['big1000', '💎', 'Крупная рыба', '+1000 за один вопрос', s => s.bestGain >= 1000],
    ['fast', '⚡', 'Молния', 'Средняя реакция быстрее 0,8 с за игру', s => s.fastest && s.fastest < 800],
    ['score5000', '💰', 'Богач', '5000 очков за игру', s => s.bestScore >= 5000],
    ['podium5', '🥉', 'Стабильность', '5 раз в тройке', s => s.podiums >= 5],
    ['minus', '🥶', 'Бывает и такое', 'Закончить игру в минусе', s => s.minusGames >= 1],
    ['themes20', '🧭', 'Широкий кругозор', 'Верные ответы в 20 разных темах', s => Object.values(s.themes || {}).filter(t => t.r > 0).length >= 20],
  ];
  const def = () => ({ games: 0, wins: 0, podiums: 0, right: 0, wrong: 0, streak: 0, streakMax: 0, bestGain: 0, bestScore: null, fastest: null, minusGames: 0, total: 0, themes: {}, seen: [], done: [], ach: {}, last: [] });
  const load = () => Object.assign(def(), LS.get(KEY, {}));
  const save = s => { s.seen = s.seen.slice(-400); s.done = s.done.slice(-100); s.last = s.last.slice(-20); LS.set(KEY, s); };

  function unlock(s) {
    for (const [id, ic, name, , ok] of ACH) if (!s.ach[id] && ok(s)) { s.ach[id] = Date.now(); if (G.toast) G.toast(`${ic} Ачивка: «${name}»`, 5000); if (G.fx) G.fx.confetti(60, .5, .2); }
  }
  // вызывается на каждое новое состояние игры
  function track(prev, P, cid) {
    if (!P || !cid) return; const me = P.members.find(m => m.id === cid); if (!me || me.role !== 'player') return;
    const s = load(); let ch = false;
    const mk = P.marks && P.marks[cid];
    if (mk && P.head && (mk === 'r' || mk === 'w') && (P.v === 'question' || P.v === 'answer')) {
      const k = [P.code, P.round, P.head.theme, P.head.price, P.mode].join('|');
      if (!s.seen.includes(k)) {
        s.seen.push(k); ch = true; const th = s.themes[P.head.theme] = s.themes[P.head.theme] || { r: 0, w: 0 };
        if (mk === 'r') { s.right++; th.r++; s.streak++; s.streakMax = Math.max(s.streakMax, s.streak); } else { s.wrong++; th.w++; s.streak = 0; }
      }
    }
    if (P.v === 'results' && P.stats) {
      const k = P.code + '|' + P.stats.map(x => x.score).sort().join(',');
      if (!s.done.includes(k)) {
        s.done.push(k); ch = true; const st = P.stats.find(x => x.id === cid);
        if (st) {
          const ps = P.stats.slice().sort((a, b) => b.score - a.score); const place = ps.findIndex(x => x.id === cid) + 1;
          s.games++; s.total += st.score; if (place === 1 && st.score > 0) s.wins++; if (place <= 3) s.podiums++; if (st.score < 0) s.minusGames++;
          s.bestScore = s.bestScore == null ? st.score : Math.max(s.bestScore, st.score); s.bestGain = Math.max(s.bestGain, st.best || 0);
          if (st.rt != null) s.fastest = s.fastest == null ? st.rt : Math.min(s.fastest, st.rt);
          s.last.push({ t: Date.now(), pkg: P.pkg && P.pkg.name || '', score: st.score, place, n: ps.length });
        }
      }
    }
    if (ch) { unlock(s); save(s); }
  }
  function html() {
    const s = load(), acc = s.right + s.wrong ? Math.round(s.right / (s.right + s.wrong) * 100) : null;
    const th = Object.entries(s.themes).map(([n, t]) => ({ n, r: t.r, w: t.w, a: t.r / Math.max(1, t.r + t.w) })).filter(t => t.r + t.w >= 2);
    const fav = th.slice().sort((a, b) => b.r - a.r || b.a - a.a).slice(0, 5), weak = th.filter(t => t.w > t.r).sort((a, b) => b.w - a.w).slice(0, 3);
    const tile = (v, l) => `<div class="stt"><b>${v}</b><span>${l}</span></div>`;
    return `<div class="stgrid">${tile(s.games, 'игр')}${tile(s.wins, 'побед')}${tile(s.podiums, 'в тройке')}${tile(acc == null ? '—' : acc + '%', 'верных')}${tile(s.right, 'верных ответов')}${tile(s.streakMax, 'лучшая серия')}${tile(s.bestScore == null ? '—' : s.bestScore, 'рекорд за игру')}${tile(s.fastest == null ? '—' : (s.fastest / 1000).toFixed(2) + ' с', 'лучшая реакция')}</div>
      ${fav.length ? `<h4>💪 Любимые темы</h4><div class="stl">${fav.map(t => `<span>${esc(t.n)} <b>${t.r}✓</b></span>`).join('')}</div>` : ''}
      ${weak.length ? `<h4>🤔 Есть куда расти</h4><div class="stl">${weak.map(t => `<span>${esc(t.n)} <b class="badc">${t.w}✗</b></span>`).join('')}</div>` : ''}
      <h4>🏅 Ачивки ${Object.keys(s.ach).length}/${ACH.length}</h4><div class="achs">${ACH.map(([id, ic, n, d]) => `<div class="ach ${s.ach[id] ? 'on' : ''}" title="${esc(d)}"><i>${ic}</i><b>${esc(n)}</b><small>${esc(d)}</small></div>`).join('')}</div>
      ${s.last.length ? `<h4>🕑 Последние игры</h4><div class="stlast">${s.last.slice().reverse().slice(0, 6).map(g => `<div><span>${new Date(g.t).toLocaleDateString('ru-RU')}</span><span class="grow">${esc(g.pkg)}</span><span>${g.place === 1 ? '🥇' : g.place === 2 ? '🥈' : g.place === 3 ? '🥉' : g.place + '/' + g.n}</span><b>${g.score}</b></div>`).join('')}</div>` : ''}
      <p class="dim small">Статистика хранится в этом браузере.</p>`;
  }
  function open() { G.modal(`<h3>📊 Моя статистика</h3>${html()}`).classList.add('statsm'); }
  G.stats = { track, html, open, load };
})();

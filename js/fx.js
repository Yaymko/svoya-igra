'use strict';
// Шоу-эффекты: конфетти, тряска, всплывающие очки, «докрутка» счёта, заставки и фанфары.
(function () {
  const on = () => LS.get('si-show', true) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cv = null, ctx = null, parts = [], raf = 0;
  const COLORS = ['#7c5cff', '#b14dff', '#ff5ca8', '#ffc65c', '#3ba6ff', '#1fbf75', '#ffffff'];

  function confetti(n = 140, x = .5, y = .35) {
    if (!on()) return;
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'fxcv'; document.body.appendChild(cv); ctx = cv.getContext('2d'); }
    cv.width = innerWidth; cv.height = innerHeight;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 10;
      parts.push({ x: x * cv.width, y: y * cv.height, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 6, g: .32 + Math.random() * .12, w: 6 + Math.random() * 7, h: 9 + Math.random() * 9, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: COLORS[i % COLORS.length], life: 0 });
    }
    if (!raf) raf = requestAnimationFrame(step);
  }
  function step() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter(p => p.y < cv.height + 40 && p.life < 260);
    for (const p of parts) {
      p.life++; p.vx *= .985; p.vy = p.vy * .985 + p.g; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - p.life / 260);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 6))); ctx.restore();
    }
    if (parts.length) raf = requestAnimationFrame(step); else { raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); }
  }
  function shake(sel = '#stagewrap') {
    if (!on()) return; const el = document.querySelector(sel); if (!el) return;
    el.classList.remove('fx-shake'); void el.offsetWidth; el.classList.add('fx-shake');
    const f = document.createElement('div'); f.className = 'fx-flash'; document.body.appendChild(f); setTimeout(() => f.remove(), 700);
  }
  // всплывающее «+500» над карточкой игрока и плавная докрутка числа
  function scorePop(id, from, to) {
    const card = document.querySelector(`#players [data-pid="${CSS.escape(id)}"]`); if (!card) return;
    const sc = card.querySelector('.sc'); const d = to - from;
    if (on()) {
      const r = card.getBoundingClientRect(), b = document.createElement('div');
      b.className = 'fx-pop ' + (d > 0 ? 'up' : 'down'); b.textContent = (d > 0 ? '+' : '−') + Math.abs(d);
      b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = r.top + 'px'; document.body.appendChild(b); setTimeout(() => b.remove(), 1600);
      card.classList.remove('fx-glow-up', 'fx-glow-down'); void card.offsetWidth; card.classList.add(d > 0 ? 'fx-glow-up' : 'fx-glow-down');
    }
    if (!sc) return;
    if (!on()) { sc.textContent = to; return; }
    const t0 = performance.now(), dur = Math.min(1200, 400 + Math.abs(d) / 2);
    const tick = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); if (!sc.isConnected) return; sc.textContent = Math.round(from + d * e); if (k < 1) requestAnimationFrame(tick); };
    sc.textContent = from; requestAnimationFrame(tick);
  }
  // фанфары и заставки (синтез, без файлов)
  Object.assign(SND, {
    fanfare() { this.tone([523, 659, 784, 1047], .2, 'triangle', .12); setTimeout(() => this.tone([784, 1047, 1319], .28, 'triangle', .1), 520); },
    cat() { this.tone([880, 660, 990, 740], .13, 'square', .06); },
    auction() { this.tone([392, 392, 523, 659], .16, 'sawtooth', .05); },
    big() { this.tone([523, 784, 1047, 1568], .16, 'triangle', .12); },
    tick() { this.tone([1200], .05, 'square', .04); },
  });

  // сравниваем прошлое и новое состояние и запускаем эффекты
  function onState(prev, P) {
    if (!prev || !P) return;
    const pm = new Map(prev.members.map(m => [m.id, m.score]));
    let best = 0, worst = 0;
    for (const m of P.members) {
      if (m.role !== 'player' || !pm.has(m.id)) continue;
      const a = pm.get(m.id), b = m.score; if (a === b || a == null) continue;
      requestAnimationFrame(() => scorePop(m.id, a, b)); best = Math.max(best, b - a); worst = Math.min(worst, b - a);
    }
    if (best >= 500 || (best > 0 && P.mode === 'final')) { confetti(best >= 1000 ? 220 : 140); SND.big(); }
    else if (best > 0) confetti(40, .5, .45);
    if (worst < 0) shake();
    if (prev.v !== P.v) {
      if (P.v === 'cat') SND.cat(); else if (P.v === 'auction') SND.auction(); else if (P.v === 'special') SND.fanfare();
      if (P.v === 'finalRemove' || (P.v === 'stakes' && P.mode === 'final' && prev.v !== 'finalRemove')) SND.fanfare();
      if (P.v === 'results') { SND.fanfare(); setTimeout(() => confetti(260, .5, .25), 300); }
    }
  }
  G.fx = { confetti, shake, scorePop, onState, on };
})();

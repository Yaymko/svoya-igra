'use strict';
// Карточка итогов: картинка 1080×1350 с подиумом и номинациями — сохранить или отправить в чат.
(function () {
  const W = 1080, H = 1350, FONT = '"Manrope", system-ui, "Segoe UI", Arial, sans-serif';

  function awards(P) {
    const S = (P.stats || []).slice(), out = [];
    const best = (k, f, ok = () => true) => { let b = null; for (const s of S) if (s[k] != null && ok(s) && (b == null || f(s[k], b[k]))) b = s; return b; };
    const fast = best('rt', (a, b) => a < b), acc = best('r', (a, b) => a > b, s => s.r > 0), big = best('best', (a, b) => a > b, s => s.best > 0);
    const btn = best('first', (a, b) => a > b, s => s.first > 0), risk = best('w', (a, b) => a > b, s => s.w > 0), worst = best('worst', (a, b) => a < b, s => s.worst < 0);
    const sharp = best('acc', (a, b) => a > b, s => s.r + s.w >= 3);
    if (fast) out.push(['⚡', 'Самая быстрая рука', fast, (fast.rt / 1000).toFixed(2) + ' с']);
    if (acc) out.push(['🎯', 'Больше всех верных', acc, acc.r + ' ответов']);
    if (big) out.push(['💎', 'Самый крупный куш', big, '+' + big.best]);
    if (sharp) out.push(['🧠', 'Самый точный', sharp, Math.round(sharp.acc * 100) + '% верных']);
    if (btn) out.push(['🔔', 'Чаще всех первым', btn, btn.first + ' раз']);
    if (risk) out.push(['🎲', 'Рисковый', risk, risk.w + ' смелых промахов']);
    if (worst) out.push(['🥶', 'Самый болезненный минус', worst, String(worst.worst)]);
    return out;
  }

  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function fit(c, t, max) { t = String(t); while (t.length > 1 && c.measureText(t).width > max) t = t.slice(0, -2) + '…'; return t; }

  async function draw(P) {
    try { await document.fonts.load('800 40px "Manrope"'); } catch (e) {}
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    // фон
    c.fillStyle = '#07080f'; c.fillRect(0, 0, W, H);
    const glow = (x, y, r, col) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); };
    glow(120, 60, 700, 'rgba(124,92,255,.45)'); glow(1020, 220, 600, 'rgba(255,92,168,.28)'); glow(540, 1400, 800, 'rgba(38,198,218,.22)');
    // шапка
    c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.font = `800 46px ${FONT}`; c.fillText('Своя', 70, 110);
    const wv = c.measureText('Своя').width; const ag = c.createLinearGradient(70 + wv, 0, 70 + wv + 120, 0); ag.addColorStop(0, '#9a7bff'); ag.addColorStop(1, '#ff5ca8'); c.fillStyle = ag; c.fillText('игра', 70 + wv + 4, 110);
    c.fillStyle = '#9a9cc0'; c.font = `600 28px ${FONT}`; c.textAlign = 'right'; c.fillText(new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }), W - 70, 108); c.textAlign = 'left';
    c.fillStyle = '#eef0ff'; c.font = `800 54px ${FONT}`; c.fillText(fit(c, P.pkg && P.pkg.name || 'Итоги игры', W - 140), 70, 200);
    c.fillStyle = '#9a9cc0'; c.font = `600 26px ${FONT}`; c.fillText('ИТОГИ ИГРЫ', 70, 245);
    if (P.rules && P.rules.teams && G.TEAMS) {
      const n = Math.min(4, Math.max(2, P.rules.teams)), pl = P.members.filter(m => m.role === 'player');
      const ts = G.TEAMS.slice(0, n).map((t, i) => ({ t, s: pl.filter(m => (m.team || 0) === i).reduce((a, m) => a + m.score, 0) })).sort((a, b) => b.s - a.s);
      c.textAlign = 'right'; c.font = `800 30px ${FONT}`; c.fillStyle = ts[0].t.c; c.fillText(`Победа: ${ts[0].t.n} — ${ts[0].s}`, W - 70, 245); c.textAlign = 'left';
    }
    // подиум
    const ps = P.members.filter(m => m.role === 'player').sort((a, b) => b.score - a.score);
    const slots = [[1, 390, 300, '#ffc65c'], [0, 70, 240, '#c9d2e8'], [2, 710, 200, '#e0a36b']]; // [место, x, высота, цвет]
    const baseY = 700;
    for (const [i, x, h, col] of slots) {
      const m = ps[i === 1 ? 0 : i === 0 ? 1 : 2]; if (!m) continue; const place = i === 1 ? 1 : i === 0 ? 2 : 3;
      const top = baseY - h; const bg = c.createLinearGradient(0, top, 0, baseY); bg.addColorStop(0, place === 1 ? 'rgba(255,198,92,.35)' : 'rgba(255,255,255,.12)'); bg.addColorStop(1, 'rgba(255,255,255,.03)');
      rr(c, x, top, 300, h + 40, 28); c.fillStyle = bg; c.fill(); c.strokeStyle = place === 1 ? 'rgba(255,198,92,.7)' : 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.stroke();
      // аватар
      c.beginPath(); c.arc(x + 150, top - 70, 70, 0, Math.PI * 2); c.fillStyle = m.color || '#7c5cff'; c.fill(); c.lineWidth = 6; c.strokeStyle = col; c.stroke();
      c.font = `76px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.avatar || '🙂', x + 150, top - 66);
      c.textBaseline = 'alphabetic'; c.font = `800 40px ${FONT}`; c.fillStyle = col; c.fillText(['', '1', '2', '3'][place], x + 150, top + 60);
      c.fillStyle = '#fff'; c.font = `700 34px ${FONT}`; c.fillText(fit(c, m.name, 270), x + 150, top + 112);
      c.fillStyle = place === 1 ? '#ffc65c' : '#eef0ff'; c.font = `800 52px ${FONT}`; c.fillText(String(m.score), x + 150, top + 175);
      c.textAlign = 'left';
    }
    // остальные
    let y = baseY + 90;
    if (ps.length > 3) {
      c.font = `600 28px ${FONT}`; const rest = ps.slice(3, 9).map((m, k) => `${k + 4}. ${m.name} — ${m.score}`);
      c.fillStyle = '#b9bbe0'; let x = 70; for (const t of rest) { const w = c.measureText(t).width + 40; if (x + w > W - 70) { x = 70; y += 44; } c.fillText(t, x, y); x += w; }
      y += 40;
    }
    // номинации
    const aw = awards(P).slice(0, 6); y = Math.max(y + 20, 860);
    c.fillStyle = '#9a9cc0'; c.font = `700 24px ${FONT}`; c.fillText('НОМИНАЦИИ', 70, y); y += 26;
    const cw = (W - 140 - 24) / 2, ch = 116;
    aw.forEach((a, k) => {
      const x = 70 + (k % 2) * (cw + 24), yy = y + Math.floor(k / 2) * (ch + 18);
      rr(c, x, yy, cw, ch, 22); c.fillStyle = 'rgba(255,255,255,.06)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.1)'; c.lineWidth = 2; c.stroke();
      c.font = `46px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(a[0], x + 26, yy + ch / 2); c.textBaseline = 'alphabetic';
      c.fillStyle = '#9a9cc0'; c.font = `600 22px ${FONT}`; c.fillText(fit(c, a[1], cw - 120), x + 96, yy + 38);
      c.fillStyle = '#fff'; c.font = `800 32px ${FONT}`; c.fillText(fit(c, a[2].name, cw - 120), x + 96, yy + 76);
      c.fillStyle = '#c9bdff'; c.font = `600 22px ${FONT}`; c.fillText(fit(c, a[3], cw - 120), x + 96, yy + 104);
    });
    // подвал
    c.fillStyle = '#6f7196'; c.font = `600 22px ${FONT}`; c.textAlign = 'center'; c.fillText('yaymko.github.io/svoya-igra', W / 2, H - 40); c.textAlign = 'left';
    return cv;
  }

  async function open(P) {
    const cv = await draw(P); const url = cv.toDataURL('image/png');
    const name = 'itogi-' + new Date().toISOString().slice(0, 10) + '.png';
    const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="mbox cardbox"><button class="mclose">✕</button><h3>📸 Карточка итогов</h3><img src="${url}" alt="Итоги"><div class="btns"><a class="btn ok" download="${name}" href="${url}">⬇ Скачать</a>${navigator.canShare ? '<button class="sec" id="cshare">📤 Поделиться</button>' : ''}<button class="sec" id="ccopy">📋 Копировать</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('.mclose')) m.remove(); });
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const sh = m.querySelector('#cshare'); if (sh) sh.onclick = async () => { const f = new File([blob], name, { type: 'image/png' }); try { if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: 'Итоги «Своей игры»' }); } catch (e) {} };
    m.querySelector('#ccopy').onclick = async ev => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); ev.target.textContent = '✔ Скопировано'; } catch (e) { ev.target.textContent = 'Не вышло — скачайте'; } };
  }
  G.card = { draw, open, awards };
})();

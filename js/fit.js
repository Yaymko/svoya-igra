'use strict';
// Вопрос всегда помещается в экран без прокрутки: если не влезает — уменьшаем картинки/видео, потом текст.
(function () {
  function fit() {
    const st = document.getElementById('stage'); if (!st || st.querySelector('.board,.lobby')) return;
    let over = st.scrollHeight - st.clientHeight; if (over <= 2) return;
    const media = [...st.querySelectorAll('img.m,video.m')].filter(m => m.offsetHeight > 60 && !m.closest('.opt,.tw-hide') && getComputedStyle(m).display !== 'none');
    // строки с несколькими картинками считаем один раз — у них общая высота
    const rows = new Map(); for (const m of media) { const r = m.closest('.mrow') || m; if (!rows.has(r)) rows.set(r, []); rows.get(r).push(m); }
    let H = 0; for (const [r] of rows) H += r.offsetHeight;
    if (H > 0) {
      const k = Math.max(.3, (H - over - 4) / H);
      for (const [, ms] of rows) for (const m of ms) { const h = Math.max(90, Math.floor(m.offsetHeight * k)); m.style.minHeight = '0'; m.style.maxHeight = h + 'px'; if (m.tagName === 'VIDEO') m.style.height = h + 'px'; }
      over = st.scrollHeight - st.clientHeight; if (over <= 2) return;
    }
    // всё ещё не влезает — уменьшаем шрифт текста вопроса и вариантов
    for (const el of st.querySelectorAll('.qtext,.opt,.answer')) {
      const fs = parseFloat(getComputedStyle(el).fontSize); if (fs > 15) el.style.fontSize = Math.max(15, fs * .88) + 'px';
    }
  }
  let t = 0; const later = () => { cancelAnimationFrame(t); t = requestAnimationFrame(fit); };
  addEventListener('resize', () => { const st = document.getElementById('stage'); if (st) st.querySelectorAll('img.m,video.m,.qtext,.opt,.answer').forEach(e => { e.style.maxHeight = e.style.height = e.style.minHeight = e.style.fontSize = ''; }); later(); });
  document.addEventListener('load', e => { if (e.target.closest && e.target.closest('#stage')) later(); }, true);
  document.addEventListener('loadedmetadata', e => { if (e.target.closest && e.target.closest('#stage')) later(); }, true);
  setInterval(fit, 500);
  G.fitStage = later;
})();

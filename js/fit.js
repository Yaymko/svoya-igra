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
  // видео с «вшитыми» чёрными полосами (горизонтальный ролик внутри вертикального кадра): обрезаем полосы,
  // тогда сама картинка занимает весь блок и становится крупнее
  const cvs = document.createElement('canvas');
  function bars(v) {
    const W = 64, H = Math.max(16, Math.round(64 * v.videoHeight / Math.max(1, v.videoWidth))); cvs.width = W; cvs.height = H;
    const c = cvs.getContext('2d', { willReadFrequently: true }); try { c.drawImage(v, 0, 0, W, H); } catch (e) { return null; }
    const d = c.getImageData(0, 0, W, H).data, lum = (x, y) => { const i = (y * W + x) * 4; return d[i] + d[i + 1] + d[i + 2]; };
    const rowDark = y => { let n = 0; for (let x = 0; x < W; x++) if (lum(x, y) > 60) n++; return n < W * .04; };
    const colDark = x => { let n = 0; for (let y = 0; y < H; y++) if (lum(x, y) > 60) n++; return n < H * .04; };
    let t = 0, b = H - 1, l = 0, r = W - 1; while (t < H / 2 && rowDark(t)) t++; while (b > H / 2 && rowDark(b)) b--; while (l < W / 2 && colDark(l)) l++; while (r > W / 2 && colDark(r)) r--;
    if (t >= b || l >= r) return null; // весь кадр тёмный — не судим
    return { t: t / H, b: (H - 1 - b) / H, l: l / W, r: (W - 1 - r) / W };
  }
  function crop(v) {
    if (!CSS.supports('object-view-box', 'inset(0% 0% 0% 0%)') || !v.videoWidth || v.dataset.cropDone) return;
    const k = bars(v); if (!k) return;
    const prev = v._bars; v._bars = prev ? { t: Math.min(prev.t, k.t), b: Math.min(prev.b, k.b), l: Math.min(prev.l, k.l), r: Math.min(prev.r, k.r) } : k; // берём наименьшие полосы из нескольких кадров
    const B = v._bars; v._n = (v._n || 0) + 1;
    if (B.t + B.b > .12 || B.l + B.r > .12) { const pc = x => Math.max(0, x * 100 - .5).toFixed(1) + '%'; v.style.objectViewBox = `inset(${pc(B.t)} ${pc(B.r)} ${pc(B.b)} ${pc(B.l)})`; later(); }
    else v.style.objectViewBox = '';
    if (v._n >= 4) v.dataset.cropDone = 1;
  }
  document.addEventListener('timeupdate', e => { const v = e.target; if (v.tagName !== 'VIDEO' || !v.closest('#stage')) return; const n = v._n || 0; if (v.currentTime > [.4, 1.2, 2.5, 4][n] || v.ended) crop(v); }, true);
  setInterval(fit, 500);
  G.fitStage = later;
})();

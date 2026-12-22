'use strict';
// Общие помощники: DOM, хранилище, звуки, IndexedDB, сравнение ответов.
const G = window.G = {};
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const uid = (n = 10) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URLP = new URLSearchParams(location.search);

// ---------- звуки (синтез, без файлов) ----------
const SND = {
  ctx: null, muted: LS.get('si-muted', false), vol: LS.get('si-vol', 1), fx: LS.get('si-fx', 1),
  tone(freqs, dur = .18, type = 'sine', vol = .14) {
    if (this.muted || !this.fx) return; vol = Math.max(.001, vol * this.fx);
    try {
      this.ctx = this.ctx || new AudioContext();
      const t0 = this.ctx.currentTime;
      freqs.forEach((f, i) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type; o.frequency.value = f; o.connect(g); g.connect(this.ctx.destination);
        const s = t0 + i * dur * .8; g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(.001, s + dur);
        o.start(s); o.stop(s + dur + .02);
      });
    } catch (e) {}
  },
  buzz() { this.tone([880, 1175], .12, 'square', .08); },
  right() { this.tone([660, 880, 1320], .14, 'triangle'); },
  wrong() { this.tone([300, 200], .22, 'sawtooth', .07); },
  end() { this.tone([440, 330, 247], .16, 'triangle'); },
  pick() { this.tone([587, 784], .11, 'triangle', .07); },
  join() { this.tone([520, 780], .1); },
  round() { this.tone([392, 523, 659, 784], .16, 'triangle'); },
  tick() { this.tone([1000], .05, 'sine', .05); },
  pop() { this.tone([700], .06, 'sine', .06); },
};

// ---------- IndexedDB: недавние пакеты ----------
const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('svoya-igra', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('packs', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('packs', mode); const st = t.objectStore('packs'); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); },
  async list() { try { const all = await this.tx('readonly', st => st.getAll()); return (all || []).map(p => ({ id: p.id, name: p.name, size: p.size, date: p.date })).sort((a, b) => b.date - a.date); } catch (e) { return []; } },
  async get(id) { try { return await this.tx('readonly', st => st.get(id)); } catch (e) { return null; } },
  async put(rec) {
    try {
      await this.tx('readwrite', st => st.put(rec));
      const l = await this.list(); for (const x of l.slice(8)) await this.del(x.id);
    } catch (e) { console.warn('IDB', e); }
  },
  async del(id) { try { await this.tx('readwrite', st => st.delete(id)); } catch (e) {} },
};

// ---------- сравнение ответов (автоведущий и подсказка ведущему) ----------
const FUZ = {
  norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`’‘“”„.,!?;:()\[\]{}<>«»\-–—_*#№+]/g, ' ').replace(/\s+/g, ' ').trim();
  },
  variants(answers) {
    const out = new Set();
    for (const a of answers) {
      for (const part of String(a).split(/\s*[\\/|;]\s*|\s+или\s+/)) {
        const p = part.trim(); if (!p) continue;
        out.add(this.norm(p));
        const noPar = p.replace(/\([^)]*\)/g, ' '); if (noPar.trim()) out.add(this.norm(noPar));
        (p.match(/\(([^)]+)\)/g) || []).forEach(m => out.add(this.norm(m.slice(1, -1))));
      }
    }
    out.delete(''); return [...out];
  },
  lev(a, b) {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  },
  close(ans, v) {
    if (!ans || !v) return false;
    if (ans === v) return true;
    if (/^\d+([.,]\d+)?$/.test(v)) return ans.replace(',', '.').split(' ').includes(v.replace(',', '.'));
    const tol = v.length <= 3 ? 0 : v.length <= 6 ? 1 : v.length <= 12 ? 2 : Math.floor(v.length / 5);
    if (this.lev(ans, v) <= tol) return true;
    // ответ содержит вариант целиком (с небольшим «шумом»)
    if (v.length >= 4 && (' ' + ans + ' ').includes(' ' + v + ' ') && ans.length <= v.length * 2 + 6) return true;
    // фамилия / ключевое слово: ответ — последнее слово варианта
    const words = v.split(' ');
    if (words.length > 1 && ans.length >= 4 && (words[words.length - 1] === ans || this.lev(words[words.length - 1], ans) <= (ans.length > 6 ? 1 : 0))) return true;
    return false;
  },
  check(text, right, wrong) {
    const a = this.norm(text); if (!a) return false;
    if (this.variants(wrong || []).some(v => v === a)) return false;
    return this.variants(right).some(v => this.close(a, v));
  },
};

function toast(text, ms = 4500) {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = text; box.appendChild(d);
  setTimeout(() => d.classList.add('out'), ms - 400); setTimeout(() => d.remove(), ms);
}
function modal(html, onclick) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="mbox">${html}<button class="mclose" data-close>✕</button></div>`;
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.remove(); else if (onclick) onclick(e, m); });
  document.body.appendChild(m); return m;
}
function fmtSize(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + ' МБ' : Math.round(n / 1e3) + ' КБ'; }
const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐨', '🐙', '🦄', '🐧', '🦉', '🐺', '🐻', '🐰', '🐲', '🦖', '🐝', '🦀', '🐳', '🦩', '🐹', '👽', '🤖', '👻', '🎃', '🧙', '🥷', '🧛', '🤠', '😎', '🍕', '🌵', '⚡'];
const COLORS = ['#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#1abc9c', '#3498db', '#9b59b6', '#e84393', '#95a5a6', '#00cec9'];
const REACTIONS = ['😂', '🔥', '👏', '😮', '🤔', '😭', '💀', '❤️'];
const VER = (document.querySelector('script[src*="util.js"]') || { src: '' }).src.split('v=')[1] || 'dev';
const TEAMS = [{ i: '🔴', n: 'Красные', c: '#ff5a6a' }, { i: '🔵', n: 'Синие', c: '#3ba6ff' }, { i: '🟢', n: 'Зелёные', c: '#1fbf75' }, { i: '🟡', n: 'Жёлтые', c: '#ffc65c' }];
Object.assign(G, { TEAMS, VER, $, $$, esc, LS, uid, sleep, URLP, SND, IDB, FUZ, toast, modal, fmtSize, AVATARS, COLORS, REACTIONS });

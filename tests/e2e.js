// Браузерный прогон: ведущий + 2 игрока (один напрямую, второй через ретранслятор).
// Нужны: npm run peer, npm run broker и раздача папки на http://127.0.0.1:8080 (python3 -m http.server 8080).
const { chromium } = require('playwright-core');
const Q = '?peerhost=127.0.0.1&peerport=9000&relay=ws://127.0.0.1:8888';
const BASE = 'http://127.0.0.1:8080/';
const pack = process.argv[2]; if (!pack) { console.log('usage: node e2e.js path/to/pack.siq [host|auto]'); process.exit(1); }
const mode = process.argv[3] || 'host';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  const errs = [];
  const mk = async (name, w = 1400, h = 850) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_|WebSocket|peer/i.test(m.text())) errs.push(name + ' console: ' + m.text()); }); p.on('dialog', d => d.accept('Ведущий')); return p; };
  const host = await mk('host');
  await host.goto(BASE + Q);
  await host.evaluate(() => localStorage.setItem('si-profile', JSON.stringify({ name: 'Алекс', avatar: '🦊', color: '#e74c3c' })));
  await host.goto(BASE + Q);
  if (mode === 'auto') await host.click('[data-mode=auto]');
  await host.setInputFiles('#file', pack);
  await host.waitForSelector('.qr', { timeout: 20000 });
  const code = await host.evaluate(() => ENG.code); console.log('code', code);
  await host.click('.mclose');
  await host.waitForFunction(() => /прямая/.test(document.querySelector('#net').textContent) && document.querySelector('#net').textContent.split('🟢').length >= 3, null, { timeout: 15000 }).catch(() => console.log('net', 'not both'));
  console.log('host net:', await host.textContent('#net'));
  const P = [];
  for (const [n, via] of [['Аня', ''], ['Боря', '&via=relay']]) {
    const p = await mk(n, 1100, 800); await p.goto(BASE + Q + via + '#' + code);
    await p.fill('#jn', n); await p.click('#jgo'); P.push(p);
  }
  await host.waitForFunction(() => ENG.S.members.filter(m => m.role === 'player' && m.online).length >= 2, null, { timeout: 30000 });
  for (const p of P) console.log('player net:', await p.textContent('#net'));
  await host.screenshot({ path: './out/e_lobby.png' });
  await host.click('[data-h=start]');
  await host.waitForTimeout(500);
  await host.evaluate(() => ENG.toBoard());
  await host.waitForTimeout(500);
  const S = () => host.evaluate(() => ENG.S);
  const st = await S(); const ids = st.members.filter(m => m.role === 'player').map(m => m.id);
  const pageOf = id => (mode === 'auto' ? [host, ...P] : P)[ids.indexOf(id)] || null; const ALL = mode === 'auto' ? [host, ...P] : P;
  console.log('players', st.members.map(m => m.name + ':' + m.role).join(', '));
  await host.screenshot({ path: './out/e_board_host.png' });
  // chooser picks a simple question
  const chooser = st.chooser; const cp = pageOf(chooser);
  const simple = await host.evaluate(() => { let o; ENG.R().themes.forEach((T, t) => T.qs.forEach((Q, q) => { if (!o && Q.type === 'simple' && !Q.atype && Q.items.some(i => i.type === 'text')) o = [t, q]; })); return o; });
  await host.evaluate(() => { ENG.S.rules.pickShow = 0; });
  if (cp) { await cp.click(`[data-cell="${simple[0]},${simple[1]}"]`); } else await host.evaluate(([t, q]) => ENG.openQ(t, q), simple);
  await host.waitForTimeout(400);
  console.log('stage', (await S()).v, (await S()).mode);
  await P[0].keyboard.press('Space'); await P[0].waitForTimeout(200); // false start maybe
  await host.evaluate(() => { ENG.S.readUntil = Date.now(); }); await host.waitForTimeout(400);
  await P[1].waitForSelector('#buzz:not(.closed)', { timeout: 10000 });
  await P[1].click('#buzz'); await host.waitForTimeout(800);
  console.log('answerer', (await S()).answerer === ids[ids.length - 1] ? 'Боря' : (await S()).answerer);
  await P[1].fill('#ain', 'какой-то ответ'); await P[1].click('#asend'); await host.waitForTimeout(800);
  await host.screenshot({ path: './out/e_q_host.png' }); await P[1].screenshot({ path: './out/e_q_p.png' });
  if (mode === 'host') { const bid = (await S()).answerer; await host.click(`[data-h=mark][data-id="${bid}"][data-ok="0"][data-k="1"]`); await host.waitForTimeout(500);
    await P[0].waitForSelector('#buzz:not(.closed)', { timeout: 5000 }); await P[0].click('#buzz'); await host.waitForTimeout(500);
    await host.click(`[data-h=mark][data-id="${(await S()).answerer}"][data-ok="1"][data-k="1"]`); await host.waitForTimeout(600); }
  else { await host.waitForTimeout(500); console.log('after wrong: v', (await S()).v, 'buzz open', (await S()).buzz.open); const q = await host.evaluate(() => ENG.curQ().right[0]); await P[0].waitForSelector('#buzz:not(.closed)', { timeout: 5000 }); await P[0].click('#buzz'); await P[0].waitForSelector('#ain'); await P[0].fill('#ain', q); await P[0].click('#asend'); await host.waitForTimeout(700); }
  console.log('after: v', (await S()).v, 'scores', JSON.stringify((await S()).members.map(m => [m.name, m.score])));
  await P[0].screenshot({ path: './out/e_ans_p.png' });
  // reactions + chat
  await P[0].click('[data-react="🔥"]'); await P[1].fill('#chatin', 'привет всем').catch(() => {}); 
  // special types
  const types = await host.evaluate(() => { const out = {}; ENG.pkg.rounds.forEach((R, r) => R.themes.forEach((T, t) => T.qs.forEach((Q, q) => { if (!R.final && !out[Q.type]) out[Q.type] = [r, t, q]; }))); return out; });
  console.log('types', JSON.stringify(types));
  for (const [ty, [r, t, q]] of Object.entries(types)) {
    if (ty === 'simple') continue;
    await host.evaluate(([r, t, q]) => { ENG.S.round = r; ENG.S.v = 'board'; ENG.S.chooser = ENG.players()[0].id; delete ENG.S.played[`${r}.${t}.${q}`]; ENG.openQ(t, q); }, [r, t, q]);
    await host.waitForTimeout(600);
    let s = await S(); console.log('--', ty, 'v=', s.v);
    if (s.v === 'cat') { const from = pageOf(s.chooser); if (from) { await from.click('[data-give]'); } else await host.click('[data-give]'); await host.waitForTimeout(600); s = await S(); if (s.v === 'catPrice') { const ap = pageOf(s.answerer); if (ap) await ap.click('#cpsend'); await host.waitForTimeout(500); } }
    s = await S();
    if (s.v === 'auction') { for (let i = 0; i < 6 && (await S()).v === 'auction'; i++) { const tp = pageOf((await S()).auction.turn); if (!tp) { await host.click('[data-h=bidpass]'); } else if (i === 0) { await tp.click('#bsend'); } else { await tp.click('[data-bid=pass]'); } await host.waitForTimeout(500); } console.log('auction ->', (await S()).answerer, (await S()).special.price); }
    s = await S();
    if (s.v === 'stakes') { for (const p of P) { if (await p.$('#ssend')) await p.click('#ssend'); } await host.waitForTimeout(400); if ((await S()).v === 'stakes' && mode === 'host') await host.click('[data-h=showq]'); }
    await host.waitForTimeout(3000);
    s = await S(); console.log('   now', s.v, 'answerer', s.answerer ? s.members.find(m => m.id === s.answerer).name : '-');
    await host.evaluate(() => { ENG.S.readUntil = Date.now(); }); await host.waitForTimeout(400);
    for (const p of P) { if (await p.$('#ain')) { await p.fill('#ain', 'ответ'); await p.click('#asend'); } else if (await p.$('.obtn')) await p.click('.obtn'); }
    await host.waitForTimeout(600);
    await host.screenshot({ path: `./out/e_${ty}_host.png` });
    if (mode === 'host') { s = await S(); const rows = await host.$$eval('[data-h=mark][data-ok="1"]', els => els.map(e => e.dataset.id)); if (rows[0]) await host.click(`[data-h=mark][data-id="${rows[0]}"][data-ok="1"][data-k="1"]`); await host.waitForTimeout(300); if ((await S()).v === 'question') await host.click('[data-h=reveal]'); }
    else { await host.evaluate(() => ENG.autoJudgeAll && ENG.S.v === 'question' && (ENG.textMode() ? ENG.autoJudgeAll() : ENG.judge(ENG.S.answerer, false))); }
    await host.waitForTimeout(600);
    await P[0].screenshot({ path: `./out/e_${ty}_p.png` });
    console.log('   ', JSON.stringify((await S()).members.map(m => [m.name, m.score])));
    await host.evaluate(() => ENG.toBoard());
  }
  // final
  const fr = await host.evaluate(() => ENG.pkg.rounds.findIndex(R => R.final));
  if (fr >= 0) {
    await host.evaluate(() => ENG.players().forEach(p => { if (p.score <= 0) p.score = 500; }));
    await host.evaluate(fr => ENG.goRound(fr), fr); await host.waitForTimeout(500);
    for (let i = 0; i < 12 && (await S()).v === 'finalRemove'; i++) { const s = await S(); const tp = pageOf(s.removeTurn); const free = await host.$$eval('.fth:not(.x)', e => e.map(x => x.dataset.ft)); if (tp) await tp.click(`.fth[data-ft="${free[0]}"]`); else await host.evaluate(t => ENG.removeTheme(+t), free[0]); await host.waitForTimeout(300); }
    console.log('final stage', (await S()).v);
    for (const p of ALL) if (await p.$('#ssend')) { await p.fill('#stk', '100'); await p.click('#ssend'); }
    await host.waitForTimeout(500); if ((await S()).v === 'stakes' && mode==='host') await host.click('[data-h=showq]'); console.log('after stakes', (await S()).v);
    await host.evaluate(() => { ENG.S.readUntil = Date.now(); }); await host.waitForTimeout(500);
    for (const p of ALL) if (await p.$('#ain')) { await p.fill('#ain', 'финал'); await p.press('#ain', 'Enter'); }
    await host.waitForTimeout(600);
    if (mode === 'host') { await host.waitForTimeout(400); if ((await S()).v === 'question') await host.click('[data-h=reveal]'); await host.waitForTimeout(300); const rows = await host.$$eval('[data-h=mark][data-ok="1"]', els => els.map(e => e.dataset.id)); for (const [i, r] of rows.entries()) await host.click(`[data-h=mark][data-id="${r}"][data-ok="${i % 2 ? 0 : 1}"][data-k="1"]`); await host.waitForTimeout(400); await P[1].screenshot({ path: './out/e_final_ans.png' }); await host.click('[data-h=board]'); }
    else { await host.evaluate(() => ENG.S.v === 'question' && ENG.autoJudgeAll()); await host.waitForTimeout(300); await host.evaluate(() => ENG.next()); }
    await host.waitForTimeout(800);
    console.log('end v', (await S()).v, JSON.stringify((await S()).members.map(m => [m.name, m.score])));
    await P[0].screenshot({ path: './out/e_results.png' });
  }
  console.log('chat lines', await P[0].$$eval('.cl', e => e.length), 'media got', await P[1].evaluate(() => Object.keys(G.MEDIA).length));
  console.log('ERRORS', errs);
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });

// Браузерный прогон бланка ответов: ведущий + 2 команды (одна напрямую, вторая через ретранслятор) + второе устройство команды.
// Нужны: npm run peer, npm run broker и раздача папки на http://127.0.0.1:8080 (python3 -m http.server 8080).
const { chromium } = require('playwright-core');
// NOPEER=1 — сервер PeerJS недоступен (как в РФ): связь только через ретранслятор и прямой канал по его сигналам
const Q = '?peerhost=127.0.0.1&peerport=' + (process.env.NOPEER ? 9 : 9000) + '&relay=ws://127.0.0.1:8888';
const BASE = 'http://127.0.0.1:8080/blank.html';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  const mk = async (name, w = 1300, h = 900) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept()); return p; };
  const host = await mk('host');
  await host.goto(BASE + Q);
  await host.click('[data-pre="6x6"]');
  await host.fill('#ht', 'Тестовый квиз');
  await host.click('#hgo');
  await host.waitForSelector('#hctl');
  const code = await host.evaluate(() => KB.S.code); console.log('code', code);
  await host.waitForFunction(np => (KB.net.p2p || np) && KB.net.relay > 0, !!process.env.NOPEER, { timeout: 15000 }).catch(() => console.log('host net not both'));
  await host.screenshot({ path: 'out/b_host_empty.png' });
  const teams = [['Совы', ''], ['Еноты', '&via=relay'], ['Совы', '&via=relay']];
  const P = []; const t0 = Date.now();
  for (const [n, via] of teams) {
    const p = await mk(n, 420, 860); await p.goto(BASE + Q + via + '#' + code);
    await p.fill('#tn', n); await p.click('#tgo'); P.push(p);
  }
  await host.waitForFunction(() => Object.values(KB.S.teams).reduce((s, t) => s + t.devs.length, 0) === 3, null, { timeout: 30000 });
  console.log('все команды на связи за', ((Date.now() - t0) / 1000).toFixed(1), 'с');
  ok(await host.evaluate(() => Object.values(KB.S.teams).find(t => t.name === 'Совы').devs.length === 2), 'у Сов два устройства');
  if (process.env.NOPEER) { await host.waitForTimeout(3000); for (const p of P) console.log('связь команды:', await p.textContent('#net')); }
  await host.click('[data-tm="60"]'); // таймер открывает приём
  await P[0].waitForSelector('#a-0-0:not([readonly])', { timeout: 10000 });
  ok(await P[0].isVisible('#ptimer'), 'у игрока виден таймер');
  await P[0].fill('#a-0-0', 'Париж'); await P[0].fill('#a-0-1', '1961');
  await P[1].waitForSelector('#a-0-0:not([readonly])'); await P[1].fill('#a-0-0', 'париж'); await P[1].fill('#a-0-1', '1962'); await P[1].fill('#a-0-2', 'Гагарин');
  await host.waitForTimeout(1500);
  ok(await P[2].inputValue('#a-0-0') === 'Париж', 'второе устройство Сов видит ответ товарища');
  await P[2].fill('#a-0-2', 'Юрий Гагарин'); await host.waitForTimeout(1200);
  ok(await P[0].inputValue('#a-0-2') === 'Юрий Гагарин', 'первое устройство Сов видит ответ со второго');
  const ans = await host.evaluate(() => Object.values(KB.S.teams).map(t => t.name + ':' + JSON.stringify(t.ans)).join(' | ')); console.log(ans);
  ok(/Совы:.*Париж.*1961.*Юрий Гагарин/.test(ans) && /Еноты:.*париж.*1962.*Гагарин/.test(ans), 'ответы дошли до ведущего');
  // Еноты сдают бланк
  await P[1].click('#psub'); await host.waitForTimeout(1200);
  ok(await P[1].isVisible('#a-0-0[readonly]'), 'после сдачи бланк Енотов закрыт');
  await P[1].evaluate(() => KT.net.send({ k: 'ans', r: 0, q: 3, t: 'хак' })); await host.waitForTimeout(500);
  ok(await host.evaluate(() => !Object.values(KB.S.teams).find(t => t.name === 'Еноты').ans['0.3']), 'после сдачи ответы не принимаются');
  // ведущий: ключи и проверка
  await host.fill('#key-0-0', 'Париж'); await host.fill('#key-0-2', 'Гагарин'); await host.waitForTimeout(800);
  await host.screenshot({ path: 'out/b_host_check.png', fullPage: true });
  ok(await host.evaluate(() => document.querySelectorAll('.kb-q[data-q="0"] .kb-ans').length === 1), 'одинаковые «Париж/париж» в одной строке');
  await host.click('[data-h=close]'); await host.waitForTimeout(600);
  ok(await P[0].isVisible('#a-0-0[readonly]'), 'после закрытия приёма бланк Сов закрыт');
  await host.click('[data-h=autoall]'); await host.waitForTimeout(300);
  // 1961 верно, 1962 — половина
  await host.click('.kb-q[data-q="1"] .kb-ans:has-text("1961") [data-mark="1"]');
  await host.click('.kb-q[data-q="1"] .kb-ans:has-text("1962") [data-mark="0.5"]');
  await host.waitForTimeout(300);
  const tb = await host.evaluate(() => KB.table().map(x => x.name + '=' + x.total).join(',')); console.log(tb);
  ok(tb === 'Совы=3,Еноты=2.5', 'подсчёт: Совы 3, Еноты 2,5');
  await host.click('[data-h=show]'); await host.waitForTimeout(1000);
  ok(await P[1].isVisible('.kb-table'), 'команды видят таблицу');
  ok((await P[1].textContent('.kb-row.mh .kb-mark')) === '½', 'команды видят свои отметки');
  await P[1].screenshot({ path: 'out/b_player_results.png', fullPage: true });
  await host.click('[data-view=t]'); await host.waitForTimeout(300); await host.screenshot({ path: 'out/b_host_table.png' });
  await host.click('[data-h=next]'); await host.waitForTimeout(600);
  ok(await P[0].evaluate(() => KT.vr) === 1, 'игроки перешли во 2-й раунд');
  // перезагрузка ведущего: игра восстанавливается, игроки переподключаются
  await host.reload(); await host.waitForSelector('#hctl');
  await host.waitForFunction(() => Object.values(KB.S.teams).filter(t => t.devs.length).length === 2, null, { timeout: 40000 }).catch(() => {});
  ok(await host.evaluate(() => KB.table().map(x => x.name + '=' + x.total).join(',')) === 'Совы=3,Еноты=2.5', 'после перезагрузки ведущего счёт на месте');
  ok(await host.evaluate(() => Object.values(KB.S.teams).filter(t => t.devs.length).length) === 2, 'команды переподключились');
  await host.click('[data-h=open]'); await P[1].waitForSelector('#a-1-0:not([readonly])', { timeout: 15000 }); await P[1].fill('#a-1-0', 'Второй раунд'); await host.waitForTimeout(1500);
  ok(await host.evaluate(() => Object.values(KB.S.teams).find(t => t.name === 'Еноты').ans['1.0'] === 'Второй раунд'), 'ответ 2-го раунда после переподключения');
  await P[0].screenshot({ path: 'out/b_player_r2.png' }); await host.screenshot({ path: 'out/b_host_r2.png' });
  console.log('errors:', errs.length ? errs : 'нет');
  await b.close();
})();

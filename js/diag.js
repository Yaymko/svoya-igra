'use strict';
// Проверка связи: что доступно из сети игрока — сервер соединения PeerJS, ретрансляторы MQTT, STUN и TURN.
// Помогает понять, что именно блокирует провайдер.
(function () {
  const T = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('нет ответа за ' + ms / 1000 + ' с')), ms))]);

  async function peerjs() {
    const t0 = performance.now();
    const r = await T(fetch('https://0.peerjs.com/peerjs/id?ts=' + Date.now(), { cache: 'no-store' }), 8000);
    if (!r.ok) throw new Error('HTTP ' + r.status); await r.text(); return Math.round(performance.now() - t0) + ' мс';
  }
  function broker(url) {
    return new Promise((res, rej) => {
      const t0 = performance.now(); let done = false;
      const cl = mqtt.connect(url, { connectTimeout: 7000, reconnectPeriod: 0, clientId: 'diag-' + G.uid(8) });
      const fin = (ok, msg) => { if (done) return; done = true; try { cl.end(true); } catch (e) {} ok ? res(msg) : rej(new Error(msg)); };
      cl.on('connect', () => fin(true, Math.round(performance.now() - t0) + ' мс'));
      cl.on('error', e => fin(false, e && e.message || 'ошибка'));
      setTimeout(() => fin(false, 'нет ответа за 8 с'), 8000);
    });
  }
  function ice(server, want) {
    return new Promise((res, rej) => {
      let pc; try { pc = new RTCPeerConnection({ iceServers: [server], iceTransportPolicy: want === 'relay' ? 'relay' : 'all' }); } catch (e) { return rej(e); }
      const t0 = performance.now(); let done = false;
      const fin = (ok, msg) => { if (done) return; done = true; try { pc.close(); } catch (e) {} ok ? res(msg) : rej(new Error(msg)); };
      pc.onicecandidate = e => { if (e.candidate && e.candidate.candidate.includes(' typ ' + want)) fin(true, Math.round(performance.now() - t0) + ' мс'); if (!e.candidate) fin(false, 'не ответил'); };
      pc.createDataChannel('x'); pc.createOffer().then(o => pc.setLocalDescription(o)).catch(e => fin(false, e.message));
      setTimeout(() => fin(false, 'нет ответа за 7 с'), 7000);
    });
  }
  // ретранслятор не просто подключается, а пересылает сообщения (маленькое и крупное, как картинка)
  function echo(url) {
    return new Promise((res, rej) => {
      const t0 = performance.now(), topic = 'svoyaigra/diag/' + G.uid(10); let got = 0, done = false;
      const cl = mqtt.connect(url, { connectTimeout: 7000, reconnectPeriod: 0, clientId: 'diag-' + G.uid(8) });
      const fin = (ok, msg) => { if (done) return; done = true; try { cl.end(true); } catch (e) {} ok ? res(msg) : rej(new Error(msg)); };
      cl.on('connect', () => cl.subscribe(topic, {}, () => { cl.publish(topic, new Uint8Array(2000)); cl.publish(topic, new Uint8Array(100 * 1024)); }));
      cl.on('message', (t, p) => { got++; if (got === 2) fin(true, 'пересылает, ' + Math.round(performance.now() - t0) + ' мс'); });
      cl.on('error', e => fin(false, e && e.message || 'ошибка'));
      setTimeout(() => fin(false, got ? 'крупные сообщения не проходят' : 'сообщения не проходят'), 10000);
    });
  }
  const TESTS = () => [
    ['Сайт открылся', 'сайт', async () => location.host || 'файл с компьютера'],
    ['Сервер соединения PeerJS', 'p2p', peerjs],
    ...G.NET_BROKERS.map(u => ['Ретранслятор ' + u.replace(/^wss:\/\//, '').replace(/\/mqtt$/, ''), 'relay', () => echo(u)]),
    ...G.NET_ICE.filter(s => String(s.urls).startsWith('stun')).flatMap(s => [].concat(s.urls).slice(0, 1).map(u => ['STUN ' + u.replace(/^stun:/, ''), 'stun', () => ice({ urls: u }, 'srflx')])),
    ...G.NET_ICE.filter(s => String(s.urls).includes('turn:')).map(s => ['TURN ' + [].concat(s.urls)[0].replace(/^turn:/, ''), 'turn', () => ice(s, 'relay')]),
  ];

  async function open() {
    const m = G.modal(`<h3>🔧 Проверка связи</h3><p class="dim small">Проверяем, до чего достаёт ваш интернет. Займёт до 15 секунд.</p><div class="diag"></div><div class="dverdict"></div><div class="btns"><button class="sec" id="dcopy">📋 Скопировать отчёт</button><button class="sec" id="dagain">↻ Ещё раз</button></div>`);
    const box = m.querySelector('.diag'), ver = m.querySelector('.dverdict');
    const run = async () => {
      const tests = TESTS(); box.innerHTML = tests.map((t, i) => `<div class="drow" data-i="${i}"><span class="dst">⏳</span><span class="grow">${esc(t[0])}</span><small class="dim"></small></div>`).join(''); ver.innerHTML = '';
      const res = await Promise.all(tests.map(async (t, i) => {
        const row = box.querySelector(`[data-i="${i}"]`);
        try { const v = await t[2](); row.querySelector('.dst').textContent = '✅'; row.querySelector('small').textContent = v; return [t, true, v]; }
        catch (e) { row.querySelector('.dst').textContent = '❌'; row.querySelector('small').textContent = e.message || 'ошибка'; return [t, false, e.message]; }
      }));
      const ok = k => res.some(([t, o]) => t[1] === k && o);
      const p2p = (ok('p2p') || ok('relay')) && (ok('stun') || ok('turn')), relay = ok('relay');
      ver.innerHTML = p2p || relay ? `<p class="ok">👍 Играть можно: ${p2p ? 'прямое соединение' : ''}${p2p && relay ? ' и ' : ''}${relay ? 'ретранслятор' : ''} работают.</p>` : `<p class="bad">⛔ Ни прямое соединение, ни ретрансляторы недоступны — нужен VPN. Отправьте отчёт ведущему.</p>`;
      const L = LS.get('si-netlog', []);
      m._report = 'Своя игра — проверка связи ' + new Date().toLocaleString('ru-RU') + ' (версия ' + G.VER + ')\n' + res.map(([t, o, v]) => (o ? '✅ ' : '❌ ') + t[0] + ' — ' + v).join('\n') + (L.length ? '\n\nЖурнал входа:\n' + L.slice(-25).join('\n') : '');
      if (L.length) ver.innerHTML += `<details><summary>Журнал последних попыток входа</summary><pre class="nlog">${esc(L.slice(-25).join('\n'))}</pre></details>`;
    };
    m.querySelector('#dagain').onclick = run;
    m.querySelector('#dcopy').onclick = async ev => { try { await navigator.clipboard.writeText(m._report || ''); ev.target.textContent = '✔ Скопировано'; } catch (e) { prompt('Отчёт:', m._report || ''); } };
    run();
  }
  G.diag = { open };
})();

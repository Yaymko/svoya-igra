'use strict';
// Сеть: два пути связи.
//  1) P2P (WebRTC через PeerJS) — быстро, медиа идёт напрямую от ведущего.
//  2) Ретранслятор (MQTT по WSS, публичные брокеры) — если прямое соединение не пробилось.
//     Всё шифруется AES-GCM ключом из кода комнаты.
(function () {
  const PREFIX = 'svoyaigra2-';
  // ретрансляторы: несколько независимых, в том числе на стандартном порту 443 (его реже режут)
  const BROKERS = G.URLP.get('relay') ? [G.URLP.get('relay')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt'];
  const ICE = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: 'stun:stun.sipnet.ru:3478' },
    { urls: 'stun:stun.zadarma.com:3478' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }];
  G.NET_BROKERS = BROKERS; G.NET_ICE = ICE;
  // журнал связи — показывается в «Проверке связи», чтобы понять, на каком шаге не вышло
  const nlog = (...a) => { try { const L = G.LS.get('si-netlog', []); L.push(new Date().toLocaleTimeString('ru-RU') + ' ' + a.join(' ')); G.LS.set('si-netlog', L.slice(-60)); } catch (e) {} };
  G.nlog = nlog;
  const CHUNK = 96 * 1024;

  function peerCfg() {
    const c = { debug: 1, config: { iceServers: ICE } };
    if (G.URLP.get('peerhost')) { c.host = G.URLP.get('peerhost'); c.port = +G.URLP.get('peerport') || 9000; c.path = G.URLP.get('peerpath') || '/'; c.secure = G.URLP.get('peersecure') === '1'; }
    return c;
  }

  // ---------- шифрование для ретранслятора ----------
  const te = new TextEncoder(), td = new TextDecoder();
  async function roomCrypto(code) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('svoya-igra|key|' + code)));
    const key = await crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const t = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('svoya-igra|topic|' + code)));
    const topic = 'svoyaigra/v2/' + [...t.slice(0, 10)].map(x => x.toString(16).padStart(2, '0')).join('');
    return {
      topic,
      async enc(bytes) { const iv = crypto.getRandomValues(new Uint8Array(12)); const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)); const o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; },
      async dec(bytes) { const b = new Uint8Array(bytes); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))); },
    };
  }
  // кадр: [1 байт тип][4 байта длина заголовка][заголовок JSON][данные]
  function frame(type, head, data) {
    const hb = te.encode(JSON.stringify(head)); const d = data ? new Uint8Array(data) : new Uint8Array(0);
    const o = new Uint8Array(5 + hb.length + d.length); o[0] = type; new DataView(o.buffer).setUint32(1, hb.length); o.set(hb, 5); o.set(d, 5 + hb.length); return o;
  }
  function unframe(b) { const l = new DataView(b.buffer, b.byteOffset).getUint32(1); return { type: b[0], head: JSON.parse(td.decode(b.subarray(5, 5 + l))), data: b.subarray(5 + l) }; }

  function connectBroker(url) {
    return new Promise((res, rej) => {
      const cl = mqtt.connect(url, { clientId: 'si_' + G.uid(12), clean: true, reconnectPeriod: 3000, connectTimeout: 8000, keepalive: 30, protocolVersion: 4 });
      let done = false;
      cl.on('connect', () => { if (!done) { done = true; res(cl); } });
      cl.on('error', e => { if (!done) { done = true; try { cl.end(true); } catch (x) {} rej(e); } });
      setTimeout(() => { if (!done) { done = true; try { cl.end(true); } catch (x) {} rej(new Error('timeout')); } }, 9000);
    });
  }
  // Прямой канал WebRTC, сигналы которого идут через ретранслятор (без сервера PeerJS — его режут в РФ)
  const DC_CHUNK = 60 * 1024;
  function waitGather(pc, ms) { return new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); }
  async function dcSendMedia(dc, key, mime, buf) {
    const n = Math.max(1, Math.ceil(buf.byteLength / DC_CHUNK)); const id = G.uid(6);
    for (let i = 0; i < n; i++) { while (dc.readyState === 'open' && dc.bufferedAmount > 1 << 20) await G.sleep(20); if (dc.readyState !== 'open') return false; dc.send(frame(1, { k: 'mc', id, key, mime, i, n }, buf.slice(i * DC_CHUNK, (i + 1) * DC_CHUNK))); }
    return true;
  }
  // Сборка медиа, пришедшего кусками
  function makeAssembler(onMedia) {
    const parts = {};
    return (head, data) => {
      const p = parts[head.id] || (parts[head.id] = { n: head.n, got: 0, chunks: [] });
      if (!p.chunks[head.i]) { p.chunks[head.i] = data.slice(); p.got++; }
      if (p.got === p.n) { delete parts[head.id]; const all = new Uint8Array(p.chunks.reduce((s, c) => s + c.length, 0)); let o = 0; for (const c of p.chunks) { all.set(c, o); o += c.length; } onMedia({ k: 'media', key: head.key, mime: head.mime, data: all.buffer }); }
    };
  }

  // =========================== ВЕДУЩИЙ ===========================
  class HostNet {
    constructor(code, onLink, onStatus) {
      this.code = code; this.onLink = onLink; this.onStatus = onStatus || (() => {});
      this.links = new Map(); this.p2pOk = false; this.relayOk = 0; this.peer = null; this.brokers = [];
      this.pending = new Map(); // cid -> {ctl, media}
    }
    status() { this.onStatus({ p2p: this.p2pOk, relay: this.relayOk }); }
    async start() { this.startP2P(0); this.startRelay(); setInterval(() => this.pingRelay(), 5000); }
    startP2P(tries) {
      if (this.peer) try { this.peer.destroy(); } catch (e) {}
      const peer = this.peer = new Peer(PREFIX + this.code, peerCfg());
      peer.on('open', () => { this.p2pOk = true; this.status(); nlog('ведущий: PeerJS готов'); });
      peer.on('error', err => {
        this.p2pOk = false; this.status();
        if (err.type === 'unavailable-id' && tries < 20) setTimeout(() => this.startP2P(tries + 1), 5000);
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) setTimeout(() => this.startP2P(0), 6000);
      });
      peer.on('disconnected', () => { this.p2pOk = false; this.status(); setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) {} }, 2000); });
      peer.on('connection', conn => {
        const cid = conn.metadata && conn.metadata.cid; if (!cid) return conn.close();
        conn.on('open', () => {
          if (conn.label === 'media') { const l = this.links.get(cid); if (l && l.kind === 'p2p') l.media = conn; else this.pending.set(cid, conn); return; }
          this.addP2P(cid, conn);
        });
        conn.on('error', () => {});
      });
    }
    addP2P(cid, conn) {
      const old = this.links.get(cid); if (old) old.close(true);
      const self = this;
      const link = {
        cid, kind: 'p2p', ctl: conn, media: this.pending.get(cid) || null, closed: false,
        send(m) { if (conn.open) try { conn.send(m); } catch (e) {} },
        async sendMedia(key, mime, buf) {
          const c = this.media && this.media.open ? this.media : conn; if (!c.open) return false;
          while (c.open && ((c.dataChannel && c.dataChannel.bufferedAmount > 1.5e6) || (c.bufferSize || 0) > 40)) await G.sleep(60);
          if (!c.open) return false; c.send({ k: 'media', key, mime, data: buf }); return true;
        },
        close(silent) { if (this.closed) return; this.closed = true; try { conn.close(); } catch (e) {} try { this.media && this.media.close(); } catch (e) {} if (self.links.get(cid) === link) self.links.delete(cid); if (!silent) link.onclose && link.onclose(); },
      };
      this.pending.delete(cid);
      this.links.set(cid, link);
      conn.on('data', d => link.onmsg && link.onmsg(d));
      conn.on('close', () => link.close());
      this.onLink(link);
    }
    async startRelay() {
      this.crypto = await roomCrypto(this.code);
      BROKERS.forEach(async url => {
        try {
          const cl = await connectBroker(url); nlog('ведущий: ретранслятор подключён', url);
          this.brokers.push(cl); this.relayOk++; this.status();
          cl.subscribe(this.crypto.topic + '/h', { qos: 0 });
          cl.on('message', async (topic, payload) => { try { this.onRelay(cl, unframe(await this.crypto.dec(payload))); } catch (e) {} });
          cl.on('offline', () => { this.relayOk = Math.max(0, this.relayOk - 1); this.status(); });
          cl.on('connect', () => { if (!cl._first) { cl._first = true; return; } this.relayOk++; this.status(); cl.subscribe(this.crypto.topic + '/h'); });
          cl._first = true;
        } catch (e) { nlog('ведущий: ретранслятор не отвечает', url, e && e.message); console.warn('relay', url, e.message); }
      });
    }
    async pub(cl, cid, type, head, data) {
      const payload = await this.crypto.enc(frame(type, head, data));
      return new Promise(r => cl.publish(this.crypto.topic + '/c/' + cid, payload, { qos: 0 }, () => r()));
    }
    onRelay(cl, f) {
      const cid = f.head.from; if (!cid) return;
      let link = this.links.get(cid);
      if (f.head.k === 'rhello' || !link || link.kind !== 'relay') {
        if (f.head.k !== 'rhello') return; nlog('ведущий: вход игрока через ретранслятор', cid.slice(0, 6));
        if (link) link.close(true);
        const self = this;
        link = {
          cid, kind: 'relay', cl, closed: false, seen: Date.now(),
          send(m) { if (this.closed) return; if (this.dc && this.dc.readyState === 'open') { try { this.dc.send(frame(0, m)); return; } catch (e) {} } self.pub(this.cl, cid, 0, m).catch(() => {}); },
          async sendMedia(key, mime, buf) {
            if (this.dc && this.dc.readyState === 'open') return dcSendMedia(this.dc, key, mime, buf);
            const n = Math.max(1, Math.ceil(buf.byteLength / CHUNK)); const id = G.uid(6);
            for (let i = 0; i < n; i++) { if (this.closed) return false; await self.pub(this.cl, cid, 1, { k: 'mc', id, key, mime, i, n }, buf.slice(i * CHUNK, (i + 1) * CHUNK)); await G.sleep(15); }
            return true;
          },
          close(silent) { if (this.closed) return; this.closed = true; try { this.pc && this.pc.close(); } catch (e) {} if (self.links.get(cid) === link) self.links.delete(cid); if (!silent) link.onclose && link.onclose(); },
        };
        this.links.set(cid, link);
        link.send({ k: 'rwelcome' });
        this.onLink(link);
        return;
      }
      link.seen = Date.now(); link.cl = cl;
      if (f.head.k === 'rping') return;
      if (f.head.k === 'rtc-offer') { this.rtcAnswer(link, f.head.sdp).catch(e => console.warn('rtc', e)); return; }
      link.onmsg && link.onmsg(f.head);
    }
    async rtcAnswer(link, sdp) {
      try { link.pc && link.pc.close(); } catch (e) {}
      const pc = link.pc = new RTCPeerConnection({ iceServers: ICE });
      pc.ondatachannel = e => {
        const dc = e.channel; dc.binaryType = 'arraybuffer';
        dc.onopen = () => { link.dc = dc; };
        dc.onclose = () => { if (link.dc === dc) link.dc = null; };
        dc.onmessage = ev => { let f; try { f = unframe(new Uint8Array(ev.data)); } catch (x) { return; } link.seen = Date.now(); if (f.head.k === 'rping') return; link.onmsg && link.onmsg(f.head); };
      };
      await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer()); await waitGather(pc, 2500);
      link.send({ k: 'rtc-answer', sdp: pc.localDescription.sdp });
    }
    pingRelay() {
      for (const l of this.links.values()) if (l.kind === 'relay') { if (Date.now() - l.seen > 20000) l.close(); else l.send({ k: 'rping' }); }
    }
  }

  // =========================== ИГРОК ===========================
  class ClientNet {
    constructor(code, cid, h) { this.code = code; this.cid = cid; this.h = h; this.mode = null; this.stopped = false; this.attempt = 0; }
    start() { this.tryConnect(); }
    stop() { this.stopped = true; this.teardown(); }
    teardown() {
      clearInterval(this.pingT); clearInterval(this.watchT);
      try { this.peer && this.peer.destroy(); } catch (e) {} this.peer = null;
      try { this.cl && this.cl.end(true); } catch (e) {} this.cl = null;
      try { this.rtcPc && this.rtcPc.close(); } catch (e) {} this.rtcPc = null; this.dc = null; this.asm = null;
      this.mode = null;
    }
    async tryConnect() {
      if (this.stopped) return;
      this.attempt++;
      const pref = G.URLP.get('via') || G.LS.get('si-via', 'auto');
      // если сервер PeerJS у этого игрока недоступен (так бывает в РФ), сразу идём через ретранслятор — прямой канал всё равно поднимется
      const noPeer = Date.now() - (G.LS.get('si-nopeer', 0) || 0) < 864e5 && this.attempt % 3 !== 0;
      if (pref !== 'relay' && !noPeer) {
        this.h.status('Соединяюсь напрямую…');
        if (await this.tryP2P()) { G.LS.set('si-nopeer', 0); return; }
      }
      if (this.stopped) return;
      this.h.status('Прямое соединение не вышло, подключаюсь через ретранслятор…');
      if (await this.tryRelay()) return;
      this.h.status('❌ Не удалось подключиться (попытка ' + this.attempt + '). Повторяю через 4 с… Проверьте код комнаты и что у ведущего открыта игра.');
      setTimeout(() => this.tryConnect(), 4000);
    }
    tryP2P() {
      return new Promise(res => {
        let done = false; const fin = ok => { if (done) return; done = true; clearTimeout(to); if (!ok) { try { peer.destroy(); } catch (e) {} } res(ok); };
        nlog('игрок: PeerJS, комната', this.code); const peer = new Peer(PREFIX + 'c-' + G.uid(10), peerCfg());
        const to = setTimeout(() => { nlog('PeerJS: таймаут'); fin(false); }, 9000);
        peer.on('error', err => { nlog('PeerJS ошибка:', err.type); if (err.type === 'peer-unavailable') this.h.status('Комната не найдена напрямую…'); if (['network', 'server-error', 'socket-error'].includes(err.type)) G.LS.set('si-nopeer', Date.now()); fin(false); });
        peer.on('open', () => {
          const ctl = peer.connect(PREFIX + this.code, { reliable: true, label: 'ctl', metadata: { cid: this.cid } });
          ctl.on('open', () => {
            if (done) return; fin(true);
            this.peer = peer; this.mode = 'p2p';
            const media = peer.connect(PREFIX + this.code, { reliable: true, label: 'media', metadata: { cid: this.cid } });
            media.on('data', d => this.h.msg(d));
            ctl.on('data', d => this.h.msg(d));
            ctl.on('close', () => this.lost());
            this.send = m => { if (ctl.open) ctl.send(m); };
            this.h.open('p2p');
          });
          ctl.on('error', () => fin(false));
        });
      });
    }
    async tryRelay() {
      this.crypto = this.crypto || await roomCrypto(this.code);
      for (const url of BROKERS) {
        if (this.stopped) return false;
        let cl; try { cl = await connectBroker(url); nlog('ретранслятор подключён:', url); } catch (e) { nlog('ретранслятор не отвечает:', url, e && e.message); continue; }
        const ok = await new Promise(res => {
          const asm = this.asm = this.asm || makeAssembler(m => this.h.msg(m));
          let welcomed = false;
          cl.subscribe(this.crypto.topic + '/c/' + this.cid, { qos: 0 }, () => {
            this.cl = cl; this.lastSeen = Date.now();
            this.send = async m => { try { const p = await this.crypto.enc(frame(0, Object.assign({ from: this.cid }, m))); cl.publish(this.crypto.topic + '/h', p, { qos: 0 }); } catch (e) {} };
            this.send({ k: 'rhello' }); nlog('отправлен вход в комнату через', url);
            setTimeout(() => { if (!welcomed) { nlog('ведущий не ответил через', url, '(6 с)'); try { cl.end(true); } catch (e) {} this.cl = null; res(false); } }, 6000);
          });
          cl.on('message', async (t, payload) => {
            let f; try { f = unframe(await this.crypto.dec(payload)); } catch (e) { return; }
            this.lastSeen = Date.now();
            if (f.type === 1) return asm(f.head, f.data);
            if (f.head.k === 'rwelcome') { if (!welcomed) { welcomed = true; nlog('ведущий ответил через', url, '— вошли'); res(true); } return; }
            if (f.head.k === 'rping') return;
            if (f.head.k === 'rtc-answer') { if (this.rtcPc) this.rtcPc.setRemoteDescription({ type: 'answer', sdp: f.head.sdp }).catch(() => {}); return; }
            this.h.msg(f.head);
          });
        });
        if (ok) {
          this.mode = 'relay';
          this.pingT = setInterval(() => this.send({ k: 'rping' }), 5000);
          this.watchT = setInterval(() => { if (Date.now() - this.lastSeen > 20000) this.lost(); }, 3000);
          this.h.open('relay'); setTimeout(() => this.rtcUpgrade(), 800); return true;
        }
      }
      return false;
    }
    // после входа через ретранслятор пробуем прямой канал: сигналы через тот же ретранслятор, STUN — любые доступные
    async rtcUpgrade() {
      if (this.stopped || this.mode !== 'relay' || G.URLP.get('nortc')) return;
      try {
        const relaySend = this.send; const pc = this.rtcPc = new RTCPeerConnection({ iceServers: ICE });
        const dc = pc.createDataChannel('d', { ordered: true }); dc.binaryType = 'arraybuffer';
        const asm = this.asm || (this.asm = makeAssembler(m => this.h.msg(m)));
        dc.onmessage = ev => { let f; try { f = unframe(new Uint8Array(ev.data)); } catch (x) { return; } this.lastSeen = Date.now(); if (f.type === 1) return asm(f.head, f.data); if (f.head.k === 'rping') return; this.h.msg(f.head); };
        dc.onopen = () => { nlog('прямой канал открыт'); this.dc = dc; this.send = m => { if (dc.readyState === 'open') { try { dc.send(frame(0, m)); return; } catch (e) {} } relaySend(m); }; this.mode = 'relay'; this.h.upgraded && this.h.upgraded('p2p'); };
        dc.onclose = () => { if (this.dc === dc) { this.dc = null; this.send = relaySend; this.h.upgraded && this.h.upgraded('relay'); } };
        await pc.setLocalDescription(await pc.createOffer()); await waitGather(pc, 2500);
        relaySend({ k: 'rtc-offer', sdp: pc.localDescription.sdp }); nlog('прямой канал: предложение отправлено');
        pc.addEventListener('connectionstatechange', () => nlog('прямой канал:', pc.connectionState));
      } catch (e) { console.warn('rtc upgrade', e); }
    }
    lost() { if (this.stopped || !this.mode) return; nlog('связь потеряна (' + this.mode + ')'); this.teardown(); this.h.status('🟠 Связь потеряна, переподключаюсь…'); this.h.closed && this.h.closed(); setTimeout(() => this.tryConnect(), 1500); }
  }
  Object.assign(G, { HostNet, ClientNet, roomCrypto });
})();

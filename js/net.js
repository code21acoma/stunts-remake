// Hra po síti: spojení přes WebRTC (knihovna PeerJS). Zařízení se spárují přes veřejný server PeerJS podle
// čtyřmístného kódu hry; samotná data pak tečou přímo mezi zařízeními (v místní síti po WiFi).
// Zapojení do hvězdy: hostitel ↔ hosté, hostitel přeposílá stav aut ostatním. Hodiny hostitele jsou společné
// (host.now), hosté si posun odhadují měřením odezvy (ping) – podle nich se řídí start, čas závodu a pasti.
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const PREFIX = 'stunts-remake-v1-';
const ERRORS = {
  'unavailable-id': 'Kód hry je obsazený, zkus to znovu.',
  'peer-unavailable': 'Hra s tímto kódem neexistuje – zkontroluj kód (hostitel musí mít hru založenou).',
  network: 'Nepodařilo se spojit se serverem pro párování – je zařízení připojené k internetu?',
  'server-error': 'Server pro párování neodpovídá, zkus to za chvíli.',
  'socket-error': 'Spojení se serverem pro párování selhalo.',
  'socket-closed': 'Spojení se serverem pro párování bylo ukončeno.',
  'browser-incompatible': 'Tento prohlížeč nepodporuje WebRTC (síťovou hru).',
  webrtc: 'Přímé spojení mezi zařízeními se nepodařilo navázat (jsou ve stejné síti?).',
};
export const netError = e => ERRORS[e?.type] || e?.message || String(e);

let loading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  return loading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = PEERJS; s.async = true;
    s.onload = () => (window.Peer ? res(window.Peer) : rej(new Error('Knihovna PeerJS se nenačetla.')));
    s.onerror = () => { loading = null; s.remove(); rej(new Error('Knihovnu pro síťovou hru se nepodařilo stáhnout – chybí připojení k internetu?')); };
    document.head.appendChild(s);
  });
}

export class Net {
  constructor() {
    this.peer = null;
    this.conns = new Map();   // hostitel: id hosta -> spojení
    this.conn = null;         // host: spojení s hostitelem
    this.isHost = false;
    this.offset = 0;          // hodiny hostitele = performance.now() + offset
    this.rtt = Infinity;
    this.on = {};             // obsluha událostí: data(from, msg), join(id), leave(id), lost(), error(e)
    this.timer = null;
  }
  emit(type, ...a) { this.on[type]?.(...a); }
  now() { return performance.now() + this.offset; }

  open(Peer, id) {
    return new Promise((res, rej) => {
      const p = new Peer(id, { debug: 0 });
      const fail = e => { p.destroy(); rej(e); };
      p.once('open', () => {
        p.off('error', fail);
        this.peer = p;
        p.on('error', e => this.emit('error', e));
        // výpadek spojení se serverem pro párování nevadí běžící hře, jen by nešlo přijímat nové hráče
        p.on('disconnected', () => { if (!p.destroyed) try { p.reconnect(); } catch { /* další pokus až příště */ } });
        res();
      });
      p.once('error', fail);
    });
  }

  // založit hru: vrátí čtyřmístný kód
  async host() {
    const Peer = await loadPeer();
    for (let k = 0; ; k++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      try { await this.open(Peer, PREFIX + code); this.code = code; break; }
      catch (e) { if (e.type !== 'unavailable-id' || k >= 4) throw e; }
    }
    this.isHost = true;
    this.peer.on('connection', c => {
      c.on('open', () => { this.conns.set(c.peer, c); this.emit('join', c.peer); });
      c.on('data', d => {
        if (d && d.t === 'ping') return c.send({ t: 'pong', a: d.a, h: performance.now() });
        this.emit('data', c.peer, d);
      });
      c.on('close', () => { if (this.conns.delete(c.peer)) this.emit('leave', c.peer); });
      c.on('error', () => { if (this.conns.delete(c.peer)) this.emit('leave', c.peer); c.close(); });
    });
    return this.code;
  }

  // připojit se ke hře podle kódu
  async join(code) {
    const Peer = await loadPeer();
    await this.open(Peer, undefined);
    this.code = code;
    await new Promise((res, rej) => {
      const c = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      const to = setTimeout(() => { this.peer.off('error', fail); rej(new Error('Hostitel neodpovídá – jste ve stejné síti a má hostitel hru otevřenou?')); }, 12000);
      const fail = e => { clearTimeout(to); rej(e); };
      this.peer.once('error', fail);
      c.on('open', () => { clearTimeout(to); this.peer.off('error', fail); this.conn = c; res(); });
      c.on('data', d => {
        if (d && d.t === 'pong') return this.clock(d);
        this.emit('data', 'host', d);
      });
      c.on('close', () => { if (this.conn) { this.conn = null; this.emit('lost'); } });
      c.on('error', () => { if (this.conn) { this.conn = null; this.emit('lost'); } });
    });
    // měření posunu hodin: zpočátku často, pak jednou za sekundu
    let n = 0;
    const ping = () => { this.send({ t: 'ping', a: performance.now() }); this.timer = setTimeout(ping, n++ < 8 ? 150 : 1000); };
    ping();
  }
  clock(d) {
    const t = performance.now(), rtt = t - d.a;
    // bere se vzorek s nejkratší odezvou (nejpřesnější); limit pomalu povoluje, aby se odhad mohl obnovit
    this.rtt += 0.5;
    if (rtt <= this.rtt) { this.rtt = rtt; this.offset = d.h + rtt / 2 - t; }
  }

  send(msg) { try { this.conn?.open && this.conn.send(msg); } catch { /* spojení se právě zavírá */ } }
  sendTo(id, msg) { const c = this.conns.get(id); try { c?.open && c.send(msg); } catch { /* spojení se právě zavírá */ } }
  broadcast(msg, except) { for (const [id, c] of this.conns) if (id !== except) try { c.open && c.send(msg); } catch { /* viz výše */ } }
  kick(id) { const c = this.conns.get(id); this.conns.delete(id); setTimeout(() => c?.close(), 300); }

  close() {
    clearTimeout(this.timer);
    this.on = {};
    for (const c of this.conns.values()) try { c.close(); } catch { /* už zavřené */ }
    this.conns.clear();
    try { this.conn?.close(); } catch { /* už zavřené */ }
    this.conn = null;
    try { this.peer?.destroy(); } catch { /* už zničené */ }
    this.peer = null;
  }
}

// Zvuky okolí (bez zvukových souborů): ptáci, vítr, diváci na tribunách, voda, oheň, ventilátory, pasti, vlak
// a ozvěna prostoru (tunel, roura, pod mostem). Delší smyčky se spočítají jednou při startu ve vedlejším vlákně.
// Každý druh zvuku má jednu smyčku, která „sedí“ na nejbližším zdroji a podle polohy kamery mění hlasitost, stranu a barvu.
import { H, PENDULUM, HAMMER, SPINNER, trainWarn } from './defs.js';
import { cellCenter } from './track.js';

const RATE = 24000;

// výpočet smyček; běží ve Workeru (proto je celá funkce soběstačná), emit(jméno, [kanály], vzorkovací kmitočet)
function synth(emit, SR, irRate) {
  let seed = 90210;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, nz = () => rnd() * 2 - 1;
  // dvoupólová propust (RBJ); vrací funkci vzorek → vzorek
  const bq = (type, f, q, sr = SR) => {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 / (1 + a);
    const b0 = type === 'bp' ? a : type === 'lp' ? (1 - c) / 2 : (1 + c) / 2, b1 = type === 'bp' ? 0 : type === 'lp' ? 1 - c : -(1 + c), b2 = type === 'bp' ? -a : b0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) * n; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  };
  const pink = () => { let a = 0, b = 0, c = 0; return () => { const w = nz(); a = 0.997 * a + w * 0.0555; b = 0.963 * b + w * 0.2965; c = 0.57 * c + w * 1.0527; return (a + b + c + w * 0.1848) * 0.22; }; };
  // hladká náhodná křivka (cíle každých T s)
  const wander = T => { let a = nz(), b = nz(), k = 0; const n = Math.max(1, Math.round(T * SR)); return () => { if (++k >= n) { k = 0; a = b; b = nz(); } const u = k / n; return a + (b - a) * u * u * (3 - 2 * u); }; };
  const level = (chs, rms) => { let s = 0, n = 0; for (const d of chs) { for (const v of d) s += v * v; n += d.length; } const g = rms / Math.sqrt(s / n + 1e-12); for (const d of chs) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g * 1.2) / 1.2; return chs; };
  // plynulá smyčka: přebytek na konci se prolne do začátku
  const loop = (d, fade) => { const F = Math.round(fade * SR), N = d.length - F, o = d.slice(0, N); for (let i = 0; i < F; i++) { const u = i / F; o[i] = d[i] * Math.sqrt(u) + d[N + i] * Math.sqrt(1 - u); } return o; };
  const make = (sec, chans, fn, fade = 0.4) => { const out = []; for (let c = 0; c < chans; c++) { const d = new Float32Array(Math.round((sec + fade) * SR)); fn(d, c); out.push(loop(d, fade)); } return out; };

  // davový hlas: pilovitý hlasivkový tón se samohláskovými rezonancemi
  const voice = (d, f0, F1, F2, gain, env, vib) => {
    const a = bq('bp', F1, 5), b = bq('bp', F2, 7), w = wander(0.22); let ph = rnd();
    for (let i = 0; i < d.length; i++) {
      const e = env(i / SR); ph += f0 * (1 + vib * w()) / SR; if (ph >= 1) ph -= 1;
      const x = (1 - ph) * (1 - ph) - 0.33 + nz() * 0.12;
      d[i] += (a(x) + 0.6 * b(x)) * e * gain;
    }
  };
  // ruch tribuny: spousta nesrozumitelných hovorů
  emit('crowd', level(make(6, 2, d => {
    const p = pink(), f = bq('bp', 620, 0.6), g = wander(0.9); for (let i = 0; i < d.length; i++) d[i] = f(p()) * (0.8 + 0.25 * g());
    for (let v = 0; v < 13; v++) { const s = wander(0.13 + rnd() * 0.1), r = wander(1.1); voice(d, 95 + rnd() * 150, 420 + rnd() * 380, 1000 + rnd() * 900, 0.2 + rnd() * 0.25, () => Math.max(0, s() + 0.15) * Math.max(0, r() + 0.5), 0.12); }
  }), 0.16), SR);
  // jásot s potleskem
  emit('cheer', level(make(4, 2, d => {
    const p = pink(), f = bq('bp', 950, 0.7); for (let i = 0; i < d.length; i++) d[i] = f(p()) * 1.1;
    for (let v = 0; v < 15; v++) { const r = wander(0.5 + rnd() * 0.5), base = 0.5 + rnd() * 0.4; voice(d, 170 + rnd() * 230, 680 + rnd() * 260, 1100 + rnd() * 500, 0.3, () => Math.max(0, base + 0.5 * r()), 0.09); }
    for (let k = 0; k < 420; k++) { const i0 = Math.floor(rnd() * (d.length - 900)), c = bq('bp', 900 + rnd() * 900, 1.6), a = 0.5 + rnd() * 0.9; for (let i = 0; i < 700; i++) d[i0 + i] += c(nz() * Math.exp(-i / 110)) * a; }
  }), 0.2), SR);
  // tekoucí voda: šum + bublinky (krátké tóny s rostoucí výškou)
  emit('water', level(make(5, 2, d => {
    const p = pink(), f = bq('bp', 520, 0.5), g = wander(0.5); for (let i = 0; i < d.length; i++) d[i] = f(p()) * (0.9 + 0.3 * g());
    for (let k = 0; k < 480; k++) { const n = Math.round(SR * (0.02 + rnd() * 0.06)), i0 = Math.floor(rnd() * (d.length - n)), f0 = 330 + rnd() * rnd() * 1500, a = 0.12 + rnd() * 0.3; let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += f0 * (1 + 0.35 * u) / SR; d[i0 + i] += Math.sin(2 * Math.PI * ph) * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u) * a; } }
  }), 0.15), SR);
  // vítr: poryvy s plovoucí rezonancí
  emit('wind', level(make(9, 2, d => {
    const p = pink(), g = wander(1.7), h = wander(0.6), m = wander(1.3); let lp = 0, bp = 0;
    for (let i = 0; i < d.length; i++) { const f = 2 * Math.sin(Math.PI * (330 + 170 * m()) / SR), x = p(); lp += f * bp; const hp = x - lp - 0.55 * bp; bp += f * hp; d[i] = (lp * 0.7 + bp * 0.5) * (0.55 + 0.4 * g() + 0.12 * h()); }
  }, 1), 0.15), SR);
  // oheň: hučení + praskání
  emit('fire', level(make(4, 1, d => {
    const p = pink(), f = bq('lp', 420, 0.7), g = wander(0.12); for (let i = 0; i < d.length; i++) d[i] = f(p()) * (1 + 0.6 * g());
    for (let k = 0; k < 70; k++) { const i0 = Math.floor(rnd() * (d.length - 700)), c = bq('bp', 700 + rnd() * 1500, 2), a = rnd() * rnd() * 2.2; for (let i = 0; i < 500; i++) d[i0 + i] += c(nz() * Math.exp(-i / 60)) * a; }
  }), 0.15), SR);
  // velký ventilátor: svist modulovaný lopatkami + hukot motoru
  emit('fan', level(make(1.8621, 1, d => {
    const p = pink(), f = bq('bp', 300, 0.6), h = bq('lp', 900, 0.7);
    for (let i = 0; i < d.length; i++) { const t = i / SR, chop = 0.5 + 0.5 * Math.sin(2 * Math.PI * 4.2963 * t); d[i] = h(f(p()) * (0.35 + chop * chop) * 1.8 + 0.1 * Math.sin(2 * Math.PI * 98 * t) + 0.05 * Math.sin(2 * Math.PI * 196 * t)); }
  }, 0.2), 0.16), SR);
  // vlak: dunění a klapání na spojích kolejnic
  emit('train', level(make(1.2, 1, d => {
    const p = pink(), f = bq('lp', 260, 0.8), m = bq('bp', 700, 0.8); for (let i = 0; i < d.length; i++) { const x = p(); d[i] = f(x) * 1.5 + m(x) * 0.35; }
    for (const t0 of [0.05, 0.17, 0.65, 0.77, 1.25, 1.37]) { const i0 = Math.floor(t0 * SR), c = bq('bp', 480, 1.4); for (let i = 0; i < 1600 && i0 + i < d.length; i++) d[i0 + i] += (c(nz()) * 2.2 + Math.sin(2 * Math.PI * 95 * i / SR) * 0.7) * Math.exp(-i / 380); }
  }, 0.2), 0.2), SR);
  // šotolina: jednotlivé kamínky pod koly
  emit('gravel', level(make(3, 1, d => {
    const p = pink(), f = bq('bp', 700, 0.6); for (let i = 0; i < d.length; i++) d[i] = f(p()) * 0.5;
    for (let k = 0; k < 1500; k++) { const n = 60 + Math.floor(rnd() * 260), i0 = Math.floor(rnd() * (d.length - n)), c = bq('bp', 500 + rnd() * 2300, 1.8), a = rnd() * rnd() * 1.9; for (let i = 0; i < n; i++) d[i0 + i] += c(nz() * Math.exp(-i / (n * 0.25))) * a; }
  }), 0.17), SR);
  // kvílení pneumatik: bloky dezénu se střídavě chytají a uklouzávají – několik nestálých tónů a drsný šum
  for (const [name, base] of [['squealF', 690], ['squealR', 585]]) emit(name, level(make(3.4, 1, d => {
    for (const [m, a] of [[1, 1], [1.017, 0.8], [1.31, 0.35], [0.76, 0.3]]) {
      const w1 = wander(0.035), w2 = wander(0.3), am = wander(0.05), am2 = wander(0.4); let ph = rnd();
      for (let i = 0; i < d.length; i++) { ph += base * m * (1 + 0.035 * w1() + 0.05 * w2()) / SR; if (ph >= 1) ph -= 1; const s = Math.sin(2 * Math.PI * ph); d[i] += (s + 0.4 * Math.sin(4 * Math.PI * ph + 0.6) + 0.18 * Math.sin(6 * Math.PI * ph)) * a * Math.max(0.05, 0.62 + 0.45 * am() + 0.3 * am2()); }
    }
    const n1 = bq('bp', base * 1.5, 1.1), h = bq('lp', 3200, 0.7), r = wander(0.03); for (let i = 0; i < d.length; i++) d[i] = h(d[i] * 0.42 + n1(nz()) * (0.9 + 0.5 * r()));
  }), 0.2), SR);

  // ozvěny (impulzní odezvy, stereo): tunel = dlouhý temný dozvuk s odrazy od stěn, venku = krátké odrazy od země a okolí
  const ir = (sec, tau, taps, dark) => [0, 1].map(() => {
    const d = new Float32Array(Math.round(sec * irRate)); let lp = 0;
    for (let i = 0; i < d.length; i++) { const t = i / irRate, k = Math.max(0.03, dark * Math.exp(-t / (tau * 1.4))); lp += (nz() - lp) * k; d[i] = lp / Math.sqrt(k) * Math.exp(-t / tau) * Math.min(1, t / 0.012); }
    for (const [ms, a] of taps) { const i0 = Math.round(ms * (0.94 + rnd() * 0.12) / 1000 * irRate); for (let i = 0; i < 40 && i0 + i < d.length; i++) d[i0 + i] += a * Math.exp(-i / 7) * 2.5; }
    return d;
  });
  emit('irTunnel', ir(1.5, 0.34, [[9, 1], [17, 0.8], [26, 0.7], [38, 0.55], [55, 0.4], [80, 0.3]], 0.4), irRate);
  emit('irOpen', ir(0.42, 0.075, [[6, 0.9], [13, 0.5], [29, 0.35], [61, 0.3], [118, 0.18], [190, 0.1]], 0.35), irRate);
}

const DECO_TREES = { trees: 1, house: 1, river: 1, lake: 1 };
const TUN = { tunnel: 1, tunnelCurve: 1, tunnelBig: 1, tunnelBridge: 1, tunnelPortal: 1 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Ambience {
  constructor(audio) {
    this.audio = audio; const ctx = this.ctx = audio.ctx;
    this.buf = {}; this.loops = {}; this.track = null; this.src = {}; this.inside = 0; this.cheerT = 0; this.birdT = 1.5; this.haz = new Map(); this.last = null; this.on = false;
    this.bus = ctx.createGain(); this.bus.gain.value = 0;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000;
    this.bus.connect(this.lp).connect(audio.master);
    // ozvěny: vstup je společný pro auto i soupeře
    this.revIn = ctx.createGain(); this.wetOpen = ctx.createGain(); this.wetTun = ctx.createGain(); this.wetOpen.gain.value = this.wetTun.gain.value = 0;
    this.ready = new Promise(res => {
      const got = (name, chs, rate) => {
        const b = ctx.createBuffer(chs.length, chs[0].length, rate); chs.forEach((d, c) => b.copyToChannel(d, c)); this.buf[name] = b;
        if (name.startsWith('ir')) { const c = ctx.createConvolver(); c.buffer = b; const w = name === 'irOpen' ? this.wetOpen : this.wetTun; this.revIn.connect(c).connect(w).connect(audio.master); }
        if (name === 'irOpen') { audio.onBuffers?.(this.buf); res(); }   // poslední
      };
      const main = () => synth(got, RATE, ctx.sampleRate);
      try {
        const url = URL.createObjectURL(new Blob([`(${synth.toString()})((n, c, r) => postMessage([n, c, r], c.map(x => x.buffer)), ${RATE}, ${ctx.sampleRate});`], { type: 'application/javascript' }));
        const w = new Worker(url); let any = false;
        w.onmessage = e => { any = true; got(...e.data); if (e.data[0] === 'irOpen') { w.terminate(); URL.revokeObjectURL(url); } };
        w.onerror = () => { w.terminate(); if (!any) main(); };
      } catch { main(); }
    });
  }

  // smyčka na místě ve scéně: zdroj → dolní propust (vzdálenost) → strana → hlasitost
  loop(name, buf = name) {
    if (this.loops[name]) return this.loops[name];
    if (!this.buf[buf]) return null;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.buf[buf]; s.loop = true; s.start(0, Math.random() * s.buffer.duration * 0.9);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
    const pan = ctx.createStereoPanner(), g = ctx.createGain(); g.gain.value = 0;
    s.connect(lp).connect(pan).connect(g).connect(this.bus);
    return this.loops[name] = { s, lp, pan, g };
  }
  setLoop(name, vol, pan = 0, bright = 1, rate = 1, tc = 0.12) {
    const L = this.loops[name] || (vol > 0.002 ? this.loop(name) : null); if (!L) return;
    const t = this.ctx.currentTime;
    L.g.gain.setTargetAtTime(vol, t, tc); L.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, tc);
    L.lp.frequency.setTargetAtTime(500 + 9000 * bright, t, tc); L.s.playbackRate.setTargetAtTime(rate, t, 0.1);
  }

  // rozmístění zdrojů na trati (přepočítá se při změně trati)
  scan(track) {
    this.track = track; this.count = track.tiles.length; this.haz.clear();
    const S = this.src = { stand: [], water: [], tree: [], fire: [] };
    for (const t of track.tiles) {
      const c = cellCenter(t.x, t.y), p = { x: c.x, y: (t.e || 0) * H + 2, z: c.z };
      if (t.type === 'stand') S.stand.push(p);
      if (['river', 'riverCurve', 'lake', 'bridge'].includes(t.type)) S.water.push({ ...p, y: 0 });
      if (t.type === 'fireRing') S.fire.push({ ...p, y: p.y + 3 });
      if (DECO_TREES[t.type]) S.tree.push(p);
    }
  }
  // vzdálenost a strana bodu vůči posluchači
  rel(p) {
    const dx = p.x - this.lx, dy = p.y - this.ly, dz = p.z - this.lz, d = Math.hypot(dx, dy, dz) || 1;
    return { d, pan: (dx * this.rx + dz * this.rz) / d * 0.85 };
  }
  nearest(list) { let b = null; for (const p of list) { const r = this.rel(p); if (!b || r.d < b.d) b = r; } return b; }
  static att(d, ref, pow = 1.6) { return d > ref * 14 ? 0 : 1 / (1 + (d / ref) ** pow); }

  // jednorázový zvuk na místě: vrátí vstupní uzel, nebo null, když by nebyl slyšet
  spot(p, ref, vol, life = 3) {
    const r = this.rel(p), a = Ambience.att(r.d, ref) * vol; if (a < 0.008) return null;
    const ctx = this.ctx, g = ctx.createGain(), pan = ctx.createStereoPanner(), lp = ctx.createBiquadFilter();
    g.gain.value = a; pan.pan.value = clamp(r.pan, -1, 1); lp.type = 'lowpass'; lp.frequency.value = 900 + 9000 * Ambience.att(r.d, ref * 1.5);
    g.connect(lp).connect(pan).connect(this.bus); setTimeout(() => pan.disconnect(), life * 1000);
    return g;
  }
  tone(out, f0, f1, dur, vol, type = 'sine', at = 0, attack = 0.004) {
    const ctx = this.ctx, t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(out, type, f0, f1, dur, vol, q = 0.8, at = 0, attack = 0.003) {
    const ctx = this.ctx, t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.audio.noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.02);
  }

  // ptačí hlasy: měkké hvízdání, výš než 4 kHz nejdou
  bird() {
    const S = this.src.tree, near = S.filter(p => this.rel(p).d < 130);
    const p = near.length ? near[Math.floor(Math.random() * near.length)] : { x: this.lx + (Math.random() - 0.5) * 110, y: this.ly + 6, z: this.lz + (Math.random() - 0.5) * 110 };
    const o = this.spot({ x: p.x + (Math.random() - 0.5) * 20, y: p.y + 5, z: p.z + (Math.random() - 0.5) * 20 }, 45, 1, 4); if (!o) return;
    const k = Math.random(), v = 0.045;
    if (k < 0.12) { for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) { this.tone(o, 640, 625, 0.2, v * 1.3, 'sine', i * 1.15, 0.03); this.tone(o, 520, 505, 0.34, v * 1.3, 'sine', i * 1.15 + 0.33, 0.03); } }   // kukačka
    else if (k < 0.42) { const a = 2300 + Math.random() * 500, n = 4 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) this.tone(o, a * (i % 2 ? 0.84 : 1), a * (i % 2 ? 0.8 : 0.93), 0.11, v * 0.7, 'sine', i * 0.2, 0.015); }   // budníček
    else if (k < 0.8) { let at = 0; for (let i = 0; i < 4 + Math.random() * 4; i++) { const f = 1500 + Math.random() * 1500, d = 0.08 + Math.random() * 0.2; this.tone(o, f, f * (0.8 + Math.random() * 0.5), d, v, 'sine', at, 0.02); at += d * 0.8 + Math.random() * 0.12; } }   // kos
    else { const f = 3000 + Math.random() * 600; for (let i = 0; i < 3; i++) this.tone(o, f, f * 0.72, 0.07, v * 0.6, 'sine', i * 0.12, 0.01); }   // vrabec
  }

  // jásot (start, cíl, průjezd kolem tribuny)
  cheer(sec = 3, s = 1) { this.cheerT = Math.max(this.cheerT, sec); this.cheerS = s; }

  splash() {
    const o = this.audio.sfx; this.noise(o, 'lowpass', 2600, 380, 0.9, 0.5, 0.6, 0, 0.015); this.noise(o, 'bandpass', 1500, 600, 1.3, 0.16, 0.7, 0.12, 0.08); this.tone(o, 120, 45, 0.3, 0.45);
    for (let i = 0; i < 9; i++) { const f = 350 + Math.random() * 700; this.tone(o, f, f * 1.5, 0.07, 0.06, 'sine', 0.25 + Math.random() * 0.8, 0.008); }
  }
  metal(o, base, vol, dur) { for (const [m, a, d] of [[1, 1, 1], [2.37, 0.55, 0.7], [3.81, 0.35, 0.5], [6.1, 0.18, 0.35]]) this.tone(o, base * m * (0.98 + Math.random() * 0.04), base * m * 0.985, dur * d, vol * a); }

  // pohyblivé pasti: rány a sykot podle toho, jak se zrovna pohnuly
  hazards(track, time) {
    let swing = null, train = null, fan = null;
    for (const h of track.hazards) {
      const c = cellCenter(h.tile.x, h.tile.y), p = { x: c.x, y: (h.tile.e || 0) * H + 2, z: c.z }, r = this.rel(p);
      if (r.d > 190) { this.haz.delete(h); continue; }
      const st = this.haz.get(h) || {}; this.haz.set(h, st);
      if (h.kind === 'fans') { if (!fan || r.d < fan.d) fan = r; }
      else if (h.kind === 'pendulum' || h.kind === 'spinner') {
        const q = h.kind === 'pendulum' ? this.rel(h.ball) : r, v = h.kind === 'pendulum' ? Math.min(1.2, h.bvel.length() / (PENDULUM.len * PENDULUM.amp * 2 * Math.PI / PENDULUM.period)) : 0.35 + 0.45 * Math.abs(Math.sin(SPINNER.omega * time)), a = v * v * Ambience.att(q.d, 13);
        if (!swing || a > swing.a) swing = { a, pan: q.pan, v };
      } else if (h.kind === 'crusher') {
        const v = h.boxes[0].vel.length(); if (st.v > 6 && v < 1) { const o = this.spot(p, 22, 1); if (o) { this.tone(o, 95, 38, 0.4, 0.8); this.noise(o, 'lowpass', 1400, 300, 0.25, 0.5); this.metal(o, 182, 0.2, 1.1); } }
        else if (st.v < 0.05 && v > 0.05 && st.v != null) { const o = this.spot(p, 14, 0.5); if (o) this.noise(o, 'bandpass', 1900, 1100, 0.45, 0.35, 0.7, 0, 0.03); }   // vzduch v pístech
        st.v = v;
      } else if (h.kind === 'hammer') {
        h.boxes.forEach((b, i) => { const v = b.vel.y, k = 'v' + i; if (st[k] < -10 && v > -1) { const o = this.spot({ x: b.c.x, y: b.c.y - HAMMER.hy, z: b.c.z }, 24, 1); if (o) { this.tone(o, 80, 30, 0.5, 1); this.noise(o, 'lowpass', 900, 200, 0.3, 0.7); this.metal(o, 134, 0.13, 0.9); } } st[k] = v; });
      } else if (h.kind === 'bollards') {
        h.boxes.forEach((b, i) => { if (i % 4) return; const v = b.vel.y, k = 'v' + i; if (st[k] < 0.5 && v >= 0.5) { const o = this.spot(b.c, 12, 0.6); if (o) { this.noise(o, 'bandpass', 2300, 1300, 0.22, 0.32, 0.8, 0, 0.01); this.metal(o, 340, 0.07, 0.25); } } st[k] = v; });
      } else if (h.kind === 'railroad') {
        const warn = trainWarn(time, h.ph), on = h.boxes[0].on || h.boxes[1]?.on;
        if (warn) { const k = Math.floor(time * 3.4); if (st.k !== k) { st.k = k; const o = this.spot(p, 26, 1); if (o) for (const [f, a] of [[1046, 0.09], [1570, 0.045], [2480, 0.02]]) this.tone(o, f, f, 0.32, a); } }
        if (warn && !st.warn) { const o = this.spot({ x: p.x, y: p.y, z: p.z }, 60, 1, 4); if (o) for (const f of [311, 370, 466]) this.tone(o, f, f * 0.985, 1.1, 0.055, 'sawtooth', 1.1, 0.08); }   // houkačka
        st.warn = warn;
        if (on) { const b = h.boxes[0].on ? h.boxes[0] : h.boxes[1], q = this.rel(b.c); if (!train || q.d < train.d) train = q; }
      }
    }
    this.setLoop('swing', swing ? swing.a * 1.5 : 0, swing?.pan, 0.06 + 0.1 * (swing?.v || 0), 0.8 + 0.7 * (swing?.v || 0), 0.05);
    this.setLoop('train', train ? 1.6 * Ambience.att(train.d, 20) : 0, train?.pan, train ? Ambience.att(train.d, 40) : 0, 1, 0.06);
    this.setLoop('fan', fan ? 0.9 * Ambience.att(fan.d, 14) : 0, fan?.pan, fan ? Ambience.att(fan.d, 30) : 0);
  }

  // jak moc je bod uzavřený (tunel, roura 1; looping, pod mostem částečně)
  enclosed(track, p) {
    const t = track.tileAt(p.x, p.z); if (!t) return 0;
    const y = p.y - (t.e || 0) * H;
    if (TUN[t.type]) { if (y > 6.5) return 0; if (t.type !== 'tunnelPortal') return 1; return clamp((track.local(t, p)[1] + 3) / 8, 0, 1); }
    if (t.type.startsWith('pipe')) return y > -2 && y < 12 ? 0.8 : 0;
    if (t.type === 'cross' && y < 4) return 0.3;
    return /^loop/.test(t.type) ? 0.22 : 0;
  }

  // o = { track, time, cam (kamera), pos, speed, inWater, outside } ; volá se každý snímek
  update(o, dt) {
    if (this.buf.swing === undefined && this.buf.wind) this.buf.swing = this.buf.wind;
    const t = this.ctx.currentTime, set = (param, v, tc = 0.12) => param.setTargetAtTime(v, t, tc);
    if (!this.on) { this.on = true; set(this.bus.gain, 1, 0.4); }
    if (o.track !== this.track || o.track.tiles.length !== this.count) this.scan(o.track);
    const e = o.cam.matrixWorld.elements; this.lx = e[12]; this.ly = e[13]; this.lz = e[14]; const rl = Math.hypot(e[0], e[2]) || 1; this.rx = e[0] / rl; this.rz = e[2] / rl;
    // prostor: ozvěna podle polohy auta (u vzdálených kamer podle kamery)
    const ins = this.enclosed(o.track, o.outside ? { x: this.lx, y: this.ly, z: this.lz } : o.pos);
    if (ins > 0.7 && this.inside < 0.3 && o.speed > 12 && !o.outside) this.noise(this.audio.sfx, 'lowpass', 420, 120, 0.35, Math.min(0.4, o.speed / 110), 0.7, 0, 0.04);   // tlaková rána při vjezdu
    this.inside += (ins - this.inside) * Math.min(1, dt * 8);
    const I = this.inside;
    set(this.wetTun.gain, I * 0.5); set(this.wetOpen.gain, 0.16 * (1 - 0.7 * I));
    set(this.lp.frequency, 18000 * (1 - I) ** 2 + 700); set(this.bus.gain, 1 - 0.6 * I, 0.15);

    const wind = 0.13 + 0.004 * Math.max(0, this.ly); this.setLoop('wind', Math.min(0.26, wind), 0, 0.22, 1, 0.5);
    const s = this.nearest(this.src.stand), sa = s ? Ambience.att(s.d, 34, 1.7) : 0;
    this.setLoop('crowd', sa * 0.95, s ? s.pan * Math.min(1, s.d / 25) : 0, sa);
    // diváci ocení rychlý průjezd
    if (s && s.d < 38 && o.speed > 24 && t > (this.passT || 0)) { this.passT = t + 14; this.cheer(2.4, 0.7); }
    this.cheerT = Math.max(0, this.cheerT - dt);
    const cv = Math.min(1, this.cheerT / 1.2) * (this.cheerS || 1); this.setLoop('cheer', cv * Math.min(1, sa * 1.6) * 1.05, s ? s.pan * Math.min(1, s.d / 25) : 0, sa, 1, 0.22);
    const w = this.nearest(this.src.water), wa = w ? Ambience.att(w.d, 18) : 0; this.setLoop('water', wa * 0.75, w ? w.pan * Math.min(1, w.d / 20) : 0, 0.15 + wa * 0.6);
    const f = this.nearest(this.src.fire), fa = f ? Ambience.att(f.d, 14) : 0; this.setLoop('fire', fa * 1.1, f?.pan, fa);
    this.hazards(o.track, o.time);
    this.birdT -= dt;
    if (this.birdT <= 0) { this.birdT = 1.6 + Math.random() * 4.5; if (I < 0.3) this.bird(); }
    if (o.inWater && !this.wet) this.splash(); this.wet = o.inWater;
  }

  quiet() {
    if (!this.on) return; this.on = false; this.cheerT = 0;
    const t = this.ctx.currentTime; this.bus.gain.setTargetAtTime(0, t, 0.12); this.wetOpen.gain.setTargetAtTime(0, t, 0.2); this.wetTun.gain.setTargetAtTime(0, t, 0.2);
    for (const L of Object.values(this.loops)) L.g.gain.setTargetAtTime(0, t, 0.12);
  }
}

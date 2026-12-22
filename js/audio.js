// Syntetizované zvuky (Web Audio), bez zvukových souborů:
//  motor – AudioWorklet: jednotlivé zážehy válců rozeznívají dvě rezonance výfuku (formanty), zátěž mění barvu
//          a zkreslení, po ubrání plynu ve vysokých otáčkách výfuk prská; profil podle typu auta (počet válců, nerovnoměrnost);
//  turbo (pískání, ufouknutí ventilu), řazení, pneumatiky (kvílení podle skluzu), povrch (tráva, šotolina), valivý hukot,
//  vítr, dopady po skoku, nárazy (tupá rána + kovové zazvonění), motory soupeřů v okolí (stereo + Dopplerův jev),
//  v kokpitu utlumené jako uvnitř auta. Bez AudioWorkletu (starý prohlížeč) zůstane jednoduchý motor z oscilátorů.

// Profily motorů (look.style auta) – fyzikálnější model: zážehy jako hladké tlakové pulzy, každý válec trvale jinak
// silný; pulzy jdou do výfuku (1 nebo 2 větve = řady válců) – vlnovod s odrazy na konci trubky (ozvěna potrubí),
// pak tlumič (dolní propust), dunění karoserie, sání pod plynem, mechanika; omezovač otáček zakoktá.
//  cyl = válce, bank = řada válce v pořadí zážehů (0/1; nepravidelné u V8 s křížovým klikovým hřídelem = bublání),
//  pipe = délky výfuku v ms (pro každou řadu), fb = odraz na konci trubky, damp = tlumení v trubce,
//  muffler = tlumič (Hz), boom = dunění (Hz), width = šířka pulzu (podíl intervalu zážehů), rough = rozdíl válců,
//  jitter = náhodnost, intake = sání, mech = mechanický hluk (diesel klepe), drive = zkreslení, pops = prskání, vol
//  form = rezonance karoserie a výfuku [Hz, jakost, síla] (barva „hlasu“), turb = proudění plynů ve výfuku (chraplavost),
//  lope = neklid volnoběhu, whine = vytí přímo ozubené převodovky
export const ENGINES = {
  // malý městský čtyřválec: tlumený, trochu "šicí stroj"
  hatch:   { cyl: 4, bank: [0], pipe: [5.2], fb: 0.55, damp: 0.45, muffler: 950, boom: 90, width: 0.55, rough: 0.07, jitter: 0.04, intake: 0.16, mech: 0.07, drive: 1.3, pops: 0, vol: 0.9, form: [[240, 2, 0.5], [620, 2.2, 0.35]], turb: 0.5, lope: 0.7, whine: 0 },
  // velký terénní šestiválec turbodiesel: nízký, drsný, klepe
  jeep:    { turbo: 0.7, cyl: 6, bank: [0], pipe: [7.5], fb: 0.62, damp: 0.5, muffler: 560, boom: 55, width: 0.75, rough: 0.12, jitter: 0.08, intake: 0.22, mech: 0.25, drive: 1.9, pops: 0, vol: 1.15, form: [[130, 2, 0.6], [410, 2, 0.4]], turb: 0.7, lope: 1.2, whine: 0 },
  // rallyový čtyřválec turbo: otevřený výfuk, ostrý, při ubrání střílí (antilag)
  rally:   { turbo: 1, cyl: 4, bank: [0], pipe: [3.6], fb: 0.5, damp: 0.3, muffler: 1700, boom: 105, width: 0.48, rough: 0.09, jitter: 0.05, intake: 0.22, mech: 0.08, drive: 2.4, pops: 0, vol: 1, form: [[310, 2.4, 0.6], [880, 2.2, 0.45]], turb: 0.9, lope: 1, whine: 0.8 },
  // závodní plochý šestiválec: dvě řady, vysoké otáčky, kovový řev
  gt3:     { cyl: 6, bank: [0, 1], pipe: [3.1, 3.4], fb: 0.5, damp: 0.28, muffler: 2300, boom: 115, width: 0.45, rough: 0.05, jitter: 0.03, intake: 0.2, mech: 0.08, drive: 2.2, pops: 0, vol: 1, form: [[360, 2.4, 0.55], [1050, 2.4, 0.5]], turb: 0.75, lope: 0.8, whine: 1 },
  // americká V8 s křížovým klikovým hřídelem: nepravidelné pulzy do řad = hluboké bublání
  muscle:  { cyl: 8, bank: [0, 1, 0, 0, 1, 0, 1, 1], pipe: [4.8, 7.4], bankGain: [1, 0.55], fb: 0.62, damp: 0.42, muffler: 720, boom: 48, width: 0.62, rough: 0.22, jitter: 0.06, intake: 0.18, mech: 0.06, drive: 2.3, pops: 0, vol: 1.2, form: [[150, 2, 0.6], [480, 2, 0.45]], turb: 0.8, lope: 1.8, whine: 0 },
  // hypersport: plochá V8 turbo, ostrý a čistý
  hyper:   { turbo: 0.8, cyl: 8, bank: [0, 1], pipe: [2.7, 2.9], fb: 0.48, damp: 0.25, muffler: 2500, boom: 110, width: 0.42, rough: 0.04, jitter: 0.03, intake: 0.2, mech: 0.07, drive: 2.1, pops: 0, vol: 1, form: [[330, 2.4, 0.5], [960, 2.4, 0.5]], turb: 0.7, lope: 0.6, whine: 0.35 },
  // formule: V10, krátké výfuky, ječivý vysoký tón
  formula: { cyl: 10, bank: [0, 1], pipe: [1.5, 1.6], fb: 0.42, damp: 0.2, muffler: 4200, boom: 170, width: 0.36, rough: 0.025, jitter: 0.02, intake: 0.24, mech: 0.07, drive: 1.9, pops: 0, vol: 0.95, form: [[520, 2.2, 0.45], [1300, 2.4, 0.45]], turb: 0.6, lope: 0.6, whine: 0.7 },
};
const DEFAULT_ENGINE = ENGINES.gt3;

// zpracování v audio vlákně: generátor zvuku motoru (parametry rpm, load = plyn 0–1, redline, gain)
const WORKLET = `
class EngineVoice extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'rpm', defaultValue: 900 }, { name: 'load', defaultValue: 0 }, { name: 'redline', defaultValue: 7000 }, { name: 'gain', defaultValue: 0 }, { name: 'view', defaultValue: 0 }];
  }
  constructor(options) {
    super();
    this.seed = 12345 + Math.floor(Math.random() * 1e6);
    this.setEngine((options && options.processorOptions && options.processorOptions.engine) || ${JSON.stringify(DEFAULT_ENGINE)});
    this.port.onmessage = e => this.setEngine(e.data);
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  setEngine(c) {
    this.c = c;
    this.ph = 0; this.k = 0; this.pulses = []; this.pop = 0; this.cut = 0;
    // každý válec trvale trochu jinak silný (jako skutečný motor)
    this.cylGain = []; for (let i = 0; i < c.cyl; i++) this.cylGain.push(1 + c.rough * (this.rnd() * 2 - 1));
    // výfukové větve: zpožďovací linka (vlnovod) + tlumení v trubce
    this.pipes = c.pipe.map(ms => ({ buf: new Float32Array(4096), w: 0, len: Math.max(8, Math.round(ms / 1000 * sampleRate)), lp: 0 }));
    this.pw = 0.05; this.m1 = 0; this.m2 = 0; this.boom = [0, 0]; this.inl = 0; this.mh = 0; this.dc = 0; this.env = 0; this.tn = 0; this.wob = 0; this.inc0 = 0;
    this.fs = (c.form || []).map(([f, q, g]) => { const w = 2 * Math.PI * f / sampleRate, a = Math.sin(w) / (2 * q), n = 1 / (1 + a); return { b: a * n, a1: 2 * Math.cos(w) * n, a2: -(1 - a) * n, g, x1: 0, x2: 0, y1: 0, y2: 0 }; });
  }
  process(inputs, outputs, p) {
    const out = outputs[0], o = out[0];
    if (!o) return true;
    const c = this.c, sr = sampleRate, rpm = p.rpm[0], load = Math.max(0, Math.min(1, p.load[0])), gain = p.gain[0], red = p.redline[0];
    if (gain < 1e-4) { for (let ch = 0; ch < out.length; ch++) out[ch].fill(0); return true; }
    const rn = Math.min(1.05, rpm / red), view = p.view[0];
    // otáčky nikdy nestojí úplně na místě: na volnoběh motor znatelně „dýchá“, ve vysokých skoro ne
    this.wob = this.wob * 0.985 + (this.rnd() - 0.5) * 0.03;
    const idle = Math.max(0, 1 - rn * 1.6), fireHz = rpm / 60 * c.cyl / 2 * (1 + this.wob * (0.12 + (c.lope || 0) * 0.9 * idle * idle)), inc1 = fireHz / sr, inc0 = this.inc0 || inc1, dInc = (inc1 - inc0) / o.length;
    this.inc0 = inc1; let inc = inc0;
    const width = c.width * (0.75 + 0.35 * load), dur = Math.max(6, width / fireHz * sr), turb = (c.turb || 0) * (0.15 + 0.85 * load) * (0.5 + 0.5 * rn);
    // tlumič: dvoupólová dolní propust, pod plynem a ve vysokých otáčkách se otevírá
    const fm = Math.min(sr * 0.45, c.muffler * (1 - 0.2 * view) * (0.55 + 0.45 * load + 0.35 * rn)), wm = Math.tan(Math.PI * fm / sr), km = wm / (1 + wm);
    // dunění karoserie / rezonance tlumiče (pásmová propust)
    const wb = 2 * Math.PI * c.boom / sr, Rb = Math.exp(-Math.PI * 40 / sr), ab = 2 * Rb * Math.cos(wb), bb = -Rb * Rb, gb = (1 - Rb) * 2 * Math.sin(wb);
    const drive = 1 + c.drive * (0.2 + 0.8 * load), limiter = rn > 0.985 && load > 0.5;
    const pre = 0.38 * drive, comp = Math.pow(0.38 * (1 + c.drive) / pre, 0.7);
    const target = 0.23 + 0.11 * load + 0.06 * rn, agcK = 1 - Math.exp(-1 / (0.25 * sr));
    for (let i = 0; i < o.length; i++) {
      inc += dInc; this.ph += inc;
      if (this.ph >= 1) {
        this.ph -= 1;
        const cyl = this.k % c.cyl, bank = c.bank[this.k % c.bank.length] % c.pipe.length;
        this.k++;
        // omezovač otáček: některé zážehy vynechá (koktání)
        if (!(limiter && this.rnd() < 0.45)) {
          const a = this.cylGain[cyl] * (0.42 + 0.58 * load) * (1 + c.jitter * (this.rnd() * 2 - 1));
          if (this.pulses.length < 6) this.pulses.push({ t: this.ph / inc - this.rnd() * c.jitter * dur * 2 * idle, d: dur, a: a * (c.bankGain ? c.bankGain[bank] : 1), b: bank });
        }
        if (load < 0.06 && rn > 0.5 && this.rnd() < c.pops) this.pop = 0.5 + this.rnd() * 0.7;   // prsknutí z výfuku
      }
      // tlakové pulzy válců (zvýšený kosinus) + šum spalování, rozdělené do větví výfuku
      let x0 = 0, x1 = 0;
      for (let j = this.pulses.length - 1; j >= 0; j--) {
        // začátek pulzu leží přesně mezi vzorky (jinak vysoké otáčky „digitálně“ drnčí); náběh rychlý, doběh pomalý
        const q = this.pulses[j], u = q.t > 0 ? Math.pow(q.t / q.d, 0.78) : 0;
        const v = q.a * (0.5 - 0.5 * Math.cos(2 * Math.PI * u)) * (1 + 0.2 * load * (this.rnd() - 0.5));
        if (q.b) x1 += v; else x0 += v;
        if (++q.t >= q.d) this.pulses.splice(j, 1);
      }
      if (this.pop > 0.002) { const n = (this.rnd() * 2 - 1) * this.pop * 1.6; x0 += n; x1 += n; this.pop *= 0.986; }
      // proudění spalin: šum, který sílí s každým pulzem
      this.tn += ((this.rnd() * 2 - 1) - this.tn) * 0.3; x0 *= 1 + turb * this.tn; x1 *= 1 + turb * this.tn;
      // výfukové trubky: vlnovod – odraz na konci trubky (s opačnou fází) a tlumení
      let ex = 0;
      for (let b = 0; b < this.pipes.length; b++) {
        const P = this.pipes[b], r = (P.w - P.len + 4096) & 4095;
        const back = P.buf[r];
        P.lp += (back - P.lp) * (1 - c.damp);
        const y = (b ? x1 : x0) - c.fb * 0.72 * P.lp;
        P.buf[P.w] = y; P.w = (P.w + 1) & 4095;
        ex += y;
      }
      if (this.pipes.length === 1) ex += x1;   // jedna řada – všechny pulzy do jedné trubky
      // tlumič
      this.m1 += (ex - this.m1) * km; this.m2 += (this.m1 - this.m2) * km;
      // dunění (rezonance) z pulzů
      const yb = ab * this.boom[0] + bb * this.boom[1] + ex; this.boom[1] = this.boom[0]; this.boom[0] = yb;
      // sání: šum modulovaný pulzy, pod plynem víc
      this.env += (Math.abs(ex) - this.env) * 0.01;
      this.inl += ((this.rnd() * 2 - 1) - this.inl) * 0.35;
      const intake = this.inl * c.intake * (1 + 1.6 * view) * (0.03 + 0.97 * load) * (0.3 + this.env);
      // mechanika (rozvody, u dieselu klepání): vysokofrekvenční šum v rytmu zážehů
      this.mh = (this.rnd() * 2 - 1) - this.mh * 0.2;
      const mech = this.mh * c.mech * 0.08 * (0.3 + rn) * (0.4 + this.env) * (0.25 + 0.75 * load);
      let s = this.m2 * 1.0 + yb * gb * 0.8 + intake * 0.25 + mech * (1 + view);
      for (const f of this.fs) { const y = f.b * (this.m2 - f.x2) + f.a1 * f.y1 + f.a2 * f.y2; f.x2 = f.x1; f.x1 = this.m2; f.y2 = f.y1; f.y1 = y; s += y * f.g; }
      this.dc += (s - this.dc) * 0.002; s -= this.dc;
      // pomalé vyrovnání hlasitosti: rezonance potrubí mění barvu, ne hlasitost o desítky procent
      this.pw += (s * s - this.pw) * agcK;
      s *= Math.max(0.25, Math.min(4, Math.pow(target / Math.sqrt(this.pw + 1e-9), 0.8)));
      // mírné zkreslení (pod plynem víc); bez plynu se méně zkreslený signál dorovná, aby motor nezmizel
      s = Math.tanh(s * pre) * comp * gain;
      for (let ch = 0; ch < out.length; ch++) out[ch][i] = s;
    }
    return true;
  }
}
registerProcessor('engine-voice', EngineVoice);
`;


import { Ambience } from './ambience.js';

export class Audio {
  constructor() { this.ctx = null; this.enabled = true; this.others = []; this.interior = false; }

  init(offline = null) {   // offline = OfflineAudioContext pro měření (tools/soundtest.js)
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = offline || new C();
    // master → (utlumení v kokpitu) → kompresor → výstup
    this.master = ctx.createGain(); this.master.gain.value = 0.55;
    this.cabin = ctx.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 20000; this.cabin.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    const tame = ctx.createBiquadFilter(); tame.type = 'highshelf'; tame.frequency.value = 2800; tame.gain.value = -7;   // ostré výšky dolů
    this.master.connect(this.cabin).connect(tame).connect(comp).connect(ctx.destination);
    // zvuky auta hráče: u vzdálených kamer (TV, vrtulník) se ztlumí, zatemní a posunou do strany
    this.sfx = ctx.createGain(); this.ownLP = ctx.createBiquadFilter(); this.ownLP.type = 'lowpass'; this.ownLP.frequency.value = 20000; this.ownPan = ctx.createStereoPanner(); this.ownGain = ctx.createGain(); this.ownGain.gain.value = 1.41;   // vyrovnání ztráty 3 dB ve stereo uzlu
    this.sfx.connect(this.ownLP).connect(this.ownPan).connect(this.ownGain).connect(this.master);
    this.othersBus = ctx.createGain(); this.othersBus.connect(this.master);

    // šum (sdílený buffer) pro pneumatiky, povrch, vítr, nárazy
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    const chain = (...nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; };
    const bq = (type, f, q = 1, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
    const gn = v => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // záložní motor z oscilátorů (než se načte AudioWorklet, nebo když ho prohlížeč nemá)
    this.engGain = gn(0); this.engFilter = bq('lowpass', 800, 3);
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh(2.2 * (i / 512 - 1));
    shaper.curve = curve;
    this.oscs = [['sawtooth', 1, 0.5], ['sawtooth', 0.5, 0.45], ['square', 2, 0.12]].map(([type, mul, g]) => {
      const o = ctx.createOscillator(); o.type = type; o.connect(gn(g)).connect(shaper); o.start(); return { o, mul };
    });
    chain(shaper, this.engFilter, this.engGain, this.sfx);

    // pneumatiky: kvílení předních a zadních zvlášť + kamínky šotoliny; smyčky dodá ambience.js, jakmile se spočítají
    this.sqF = gn(0); this.sqR = gn(0); this.gravelGain = gn(0); this.sqTone = bq('lowpass', 2600, 0.6);
    this.sqF.connect(this.sqTone); this.sqR.connect(this.sqTone); this.sqTone.connect(this.sfx); this.gravelGain.connect(this.sfx);
    this.onBuffers = B => {
      const loop = (b, out) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, Math.random()); s.connect(out); return s; };
      this.sqFs = loop(B.squealF, this.sqF); this.sqRs = loop(B.squealR, this.sqR); this.gravelS = loop(B.gravel, this.gravelGain);
    };
    // převodovka s přímými zuby (závodní auta): tichý bzučivý tón podle rychlosti
    this.whineGain = gn(0); this.whineOsc = ctx.createOscillator(); this.whineOsc.type = 'triangle'; this.whineOsc.frequency.value = 200; this.whineOsc.start();
    chain(this.whineOsc, bq('lowpass', 1500, 0.6), this.whineGain, this.sfx);
    // povrch: tráva (tlumené šustění)
    this.grassGain = gn(0); chain(noise(), bq('lowpass', 650, 0.7), this.grassGain, this.sfx);
    // dutý zvuk mostovky pod koly
    this.deckGain = gn(0); chain(noise(), bq('bandpass', 95, 2.2), this.deckGain, this.sfx);
    // valivý hukot pneumatik po asfaltu
    this.rollGain = gn(0); this.rollF = bq('lowpass', 160, 0.8); chain(noise(), this.rollF, this.rollGain, this.sfx);
    // vítr kolem auta
    this.windGain = gn(0); this.windF = bq('bandpass', 500, 0.6); chain(noise(), this.windF, this.windGain, this.master);
    // turbo: pískání (sinus) + svist
    this.turboGain = gn(0); this.turboOsc = ctx.createOscillator(); this.turboOsc.type = 'sine'; this.turboOsc.frequency.value = 3000; this.turboOsc.start();
    this.turboOsc.connect(this.turboGain); this.turboGain.connect(this.sfx);
    this.turboHiss = gn(0); this.turboHissF = bq('bandpass', 4500, 2); chain(noise(), this.turboHissF, this.turboHiss, this.sfx);

    this.ambience = new Ambience(this);
    this.sfx.connect(this.ambience.revIn); this.othersBus.connect(this.ambience.revIn);

    this.prev = { air: 0, gear: 1, boost: 0, throttle: 0, comp: [], bumpT: 0 };
    this.shiftT = 0;
    this.engine = DEFAULT_ENGINE; this.spec = null;
    // hlavní motor jako AudioWorklet (načte se asynchronně)
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      this.ready = ctx.audioWorklet.addModule(url).then(() => {
        this.voice = this.makeVoice(this.sfx);
        this.voice.setEngine(this.engine);
        for (let i = 0; i < 3; i++) this.others.push(this.makeVoice(this.othersBus, true));
      }).catch(() => { /* zůstane záložní motor */ });
    }
  }

  // hlas motoru (AudioWorklet); spatial = s pánováním a vlastní hlasitostí (soupeř)
  makeVoice(out, spatial = false) {
    const ctx = this.ctx;
    const node = new AudioWorkletNode(ctx, 'engine-voice', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { engine: this.engine } });
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 9000;   // vzdálenost tlumí výšky
    if (spatial) { const pan = ctx.createStereoPanner(); tone.connect(pan); pan.connect(out); node.pan = pan;
      // svist vzduchu a pneumatik projíždějícího auta
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 0.5; g.gain.value = 0;
      s.connect(f).connect(g).connect(pan); s.start(0, Math.random()); node.road = g; node.roadF = f;
    } else tone.connect(out);
    node.connect(tone);
    node.tone = tone;
    node.engine = this.engine;
    node.setEngine = e => { if (node.engine !== e) { node.engine = e; node.port.postMessage(e); } };
    node.p = n => node.parameters.get(n);
    return node;
  }

  setMuted(m) { this.enabled = !m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }

  // pohled z kokpitu: zvuky zvenku utlumené karoserií
  setInterior(v) {
    if (!this.ctx || this.interior === v) return;
    this.interior = v;
    this.cabin.frequency.setTargetAtTime(v ? 2600 : 20000, this.ctx.currentTime, 0.08);
  }

  engineFor(spec) { return (spec && ENGINES[spec.look?.style]) || DEFAULT_ENGINE; }

  // view = { name: kamera, dist, pan, doppler } – poslední tři jen u kamer mimo auto (TV, vrtulník)
  update(car, active, view = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, set = (param, v, tc = 0.05) => param.setTargetAtTime(v, t, tc);
    const quiet = () => {
      set(this.engGain.gain, 0, 0.1); [this.sqF, this.sqR, this.whineGain, this.deckGain, this.grassGain, this.gravelGain, this.rollGain, this.windGain, this.turboGain, this.turboHiss].forEach(g => set(g.gain, 0, 0.08));
      if (this.voice) set(this.voice.p('gain'), 0, 0.1);
      for (const v of this.others) { set(v.p('gain'), 0, 0.1); set(v.road.gain, 0, 0.1); }
      this.ambience.quiet();
    };
    if (!active || !car) { quiet(); return; }
    if (car.spec && car.spec !== this.spec) { this.spec = car.spec; this.engine = this.engineFor(car.spec); this.voice?.setEngine(this.engine); }
    const E = this.engine, turbo = E.turbo || 0, redline = car.spec?.redline || this.redline || 7000;
    this.redline = redline;
    const speed = car.speed || 0, onG = car.onGround ? 1 : 0;
    const ext = view?.dist != null, dop = ext ? view.doppler : 1, near = ext ? 1 / (1 + (view.dist / 16) ** 1.35) : 1;
    set(this.ownGain.gain, 1.41 * (ext ? Math.min(1, near * 1.3) : 1), 0.08); set(this.ownPan.pan, ext ? Math.max(-1, Math.min(1, view.pan)) : 0, 0.08); set(this.ownLP.frequency, ext ? 1400 + 15000 * near : 20000, 0.08);
    const front = view && (view.name === 'hood' || view.name === 'cockpit') ? 1 : 0;   // u kapoty je víc slyšet sání a rozvody než výfuk
    const dtA = Math.min(0.1, Math.max(0, t - (this.prevT ?? t))); this.prevT = t;   // čas od minulého snímku

    // řazení: krátké přerušení zapalování (nahoru) / meziplyn (dolů)
    if (car.gear != null && car.gear !== this.prev.gear) {
      if (E.whine && this.prev.gear > 0) this.clunk(0.5 + 0.5 * E.whine);
      if (car.gear > this.prev.gear && this.prev.gear > 0) { this.shiftT = 0.09; if (turbo && this.prev.boost > 0.4) this.blowOff(this.prev.boost * turbo); }
      this.prev.gear = car.gear;
    }
    this.shiftT = Math.max(0, this.shiftT - dtA);
    let load = car.throttle || 0;
    if (this.shiftT > 0) load *= 0.15;

    // motor
    const vol = E.vol * 0.8 * (0.3 + 0.13 * load + 0.06 * Math.min(1, car.rpm / redline));
    if (this.voice) {
      set(this.voice.p('rpm'), car.rpm * dop, 0.035); set(this.voice.p('load'), load, 0.04); this.voice.p('redline').value = redline * dop; set(this.voice.p('view'), front, 0.1);
      set(this.voice.p('gain'), vol * (this.interior ? 1.25 : 1), 0.04);
      set(this.engGain.gain, 0, 0.1);
    } else {
      const f = car.rpm / 60 * 2;
      for (const { o, mul } of this.oscs) set(o.frequency, f * mul, 0.02);
      set(this.engFilter.frequency, 350 + load * 2200 + car.rpm * 0.15);
      set(this.engGain.gain, 0.1 + load * 0.16);
    }

    // vytí převodovky: pod plynem i při brzdění motorem, výška drží jen do ~1,2 kHz
    set(this.whineOsc.frequency, Math.min(1200, 60 + speed * 15) * dop, 0.05);
    set(this.whineGain.gain, (E.whine || 0) * Math.min(1, speed / 18) * (0.35 + 0.65 * load) * (front ? 0.03 : 0.014), 0.06);

    // turbo: tlak roste s otáčkami pod plynem, pískání stoupá s tlakem
    const boostTarget = turbo ? Math.max(0, Math.min(1, (car.rpm / redline - 0.35) / 0.5)) * (car.throttle || 0) : 0;
    this.prev.boost += (boostTarget - this.prev.boost) * (boostTarget > this.prev.boost ? 0.04 : 0.15);
    const boost = this.prev.boost;
    set(this.turboOsc.frequency, 1400 + boost * 2600, 0.05);
    set(this.turboGain.gain, boost * 0.009 * turbo, 0.05);
    set(this.turboHissF.frequency, 2200 + boost * 2200, 0.05);
    set(this.turboHiss.gain, boost * 0.03 * turbo, 0.05);
    if (turbo && this.prev.throttle > 0.6 && (car.throttle || 0) < 0.2 && boost > 0.45) this.blowOff(boost * turbo);
    this.prev.throttle = car.throttle || 0;

    // pneumatiky a povrch podle kol (v záznamu jízdy jen celkový smyk)
    let slipA = 0, slF = 0, slR = 0, nA = 0, grass = 0, gravel = 0, nC = 0;
    if (car.wheels) {
      for (const w of car.wheels) {
        if (!w.contact) continue;
        nC++;
        if (w.ground) grass++;
        else if (w.surf === 'gravel') gravel++;
        else { const s = w.slip || 0; if (w.front ?? w.local?.z > 0) slF = Math.max(slF, s); else slR = Math.max(slR, s); nA++; }
      }
      // podvozek: rány na hrbolech a spárách podle rychlosti stlačení pružin
      let kick = 0; car.wheels.forEach((w, i) => { const c = w.comp ?? 0, v = (c - (this.prev.comp[i] ?? c)) / Math.max(0.005, dtA); this.prev.comp[i] = c; if (w.contact) kick = Math.max(kick, v); });
      if (kick > 1.1 && speed > 4 && t > this.prev.bumpT && this.prev.air < 0.2) { this.prev.bumpT = t + 0.09; this.thump(Math.min(0.55, (kick - 0.8) * 0.2)); }
    } else { slF = slR = slipA = car.skid || 0; nA = onG * 4; nC = nA; }
    const sp = Math.min(1, speed / 6);
    if (this.sqFs) for (const [slip, g, src] of [[slF, this.sqF, this.sqFs], [slR, this.sqR, this.sqRs]]) {
      const q = Math.max(0, slip - 0.25) / 0.75;
      set(g.gain, Math.pow(q, 1.3) * 0.62 * sp * (nA ? 1 : 0), 0.045);
      set(src.playbackRate, (0.8 + 0.22 * q + Math.min(0.16, speed * 0.003)) * dop, 0.06);   // víc skluzu a rychlosti = vyšší tón
    }
    const fG = nC ? grass / nC : 0, fV = nC ? gravel / nC : 0, sv = Math.min(1, speed / 25);
    set(this.grassGain.gain, fG * sv * 0.22 * (0.8 + 0.4 * Math.random()), 0.04);
    set(this.gravelGain.gain, fV * sv * 0.75, 0.04); if (this.gravelS) set(this.gravelS.playbackRate, 0.75 + 0.5 * sv, 0.1);
    set(this.deckGain.gain, (car.onDeck ? 1 : 0) * Math.min(0.5, speed * 0.013) * onG, 0.08);
    set(this.rollGain.gain, (nC ? (nA / nC) : 0) * Math.min(0.12, speed * 0.0035) * onG, 0.08);
    set(this.rollF.frequency, 120 + Math.min(260, speed * 4), 0.1);
    // vítr: sílí s rychlostí (v kokpitu tlumený), ve vzduchu víc
    set(this.windGain.gain, Math.min(0.22, speed * speed / 14000) * (this.interior ? 0.4 : 1) * (onG ? 1 : 1.3) * (ext ? 0.25 * near : 1), 0.2);
    set(this.windF.frequency, 220 + speed * 6, 0.2);

    // dopad po skoku: tupá rána podle délky letu
    if (this.prev.air > 0.25 && onG) this.thump(Math.min(1.5, this.prev.air * 0.9));
    this.prev.air = onG ? 0 : (this.prev.air + dtA);
  }

  // motory ostatních aut v okolí: list = [{ spec, rpm, throttle, dist, pan, doppler }] (nejbližší první)
  updateOthers(list) {
    if (!this.ctx || !this.others.length) return;
    const t = this.ctx.currentTime;
    this.others.forEach((v, i) => {
      const o = list[i];
      if (!o) { v.p('gain').setTargetAtTime(0, t, 0.15); v.road.gain.setTargetAtTime(0, t, 0.15); return; }
      const E = this.engineFor(o.spec);
      v.setEngine(E);
      const att = 1 / (1 + (o.dist / 9) ** 1.6);
      v.p('rpm').setTargetAtTime(o.rpm * o.doppler, t, 0.04);
      v.p('load').setTargetAtTime(o.throttle, t, 0.05);
      v.p('redline').value = (o.spec?.redline || 7000) * o.doppler;
      v.p('gain').setTargetAtTime(E.vol * (0.12 + 0.18 * o.throttle) * att * 0.8, t, 0.06);
      v.road.gain.setTargetAtTime(Math.min(0.5, (o.speed || 0) * 0.009) * att * att, t, 0.06); v.roadF.frequency.setTargetAtTime((350 + (o.speed || 0) * 9) * o.doppler, t, 0.06);
      v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, o.pan)), t, 0.05);
      v.tone.frequency.setTargetAtTime(1500 + 9000 * att, t, 0.1);
    });
  }

  // cvaknutí závodní převodovky
  clunk(s) { this.ambience.tone(this.sfx, 165, 70, 0.07, 0.12 * s); this.ambience.noise(this.sfx, 'bandpass', 1100, 700, 0.05, 0.1 * s, 1.2); }

  // ufouknutí přepouštěcího ventilu turba
  blowOff(s) {
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.5; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.45);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * Math.min(1, s), t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    n.connect(f).connect(g).connect(this.sfx); n.start(t, Math.random()); n.stop(t + 0.55);
    this.prev.boost *= 0.3;
  }

  // tupý dopad (pérování, podvozek)
  thump(s) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    g.gain.setValueAtTime(Math.min(0.9, 0.35 * s), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + 0.32);
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(Math.min(0.5, 0.18 * s), t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    n.connect(f).connect(g2).connect(this.sfx); n.start(t, Math.random()); n.stop(t + 0.18);
  }

  // náraz: tupá rána karoserie + drť plechu; silné nárazy i kovové zazvonění
  bang(strength = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, s = Math.min(3, strength);
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(900 + s * 500, t); f.frequency.exponentialRampToValueAtTime(350, t + 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.min(1, 0.3 * s), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + s * 0.08);
    n.connect(f).connect(g).connect(this.master); n.start(t, Math.random()); n.stop(t + 0.6);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(90 + s * 15, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.2);
    og.gain.setValueAtTime(Math.min(0.8, 0.28 * s), t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.28);
    if (s > 0.9) for (const [fr, a] of [[410, 1], [1130, 0.6], [2650, 0.35], [3770, 0.2]]) {   // plech
      const r = ctx.createOscillator(), rg = ctx.createGain();
      r.frequency.value = fr * (0.92 + Math.random() * 0.16);
      rg.gain.setValueAtTime(0.03 * a * Math.min(2, s), t); rg.gain.exponentialRampToValueAtTime(0.0005, t + 0.35 + 0.25 * a);
      r.connect(rg).connect(this.master); r.start(t); r.stop(t + 0.7);
    }
  }

  // ---------------------------------------------------------------- hudba
  // Vlastní skladba ve stylu her z počátku 90. let (FM zvuk jako karta AdLib/OPL2), generovaná v reálném čase:
  // basa, arpeggio akordů, melodie a bicí. 16 taktů (dvě části), 128 BPM, A moll. Žádný zvukový soubor.
  startMusic() {
    if (!this.ctx || this.music) return;
    const ctx = this.ctx, gain = ctx.createGain();
    gain.gain.value = 0; gain.gain.setTargetAtTime(0.16, ctx.currentTime, 0.4);
    gain.connect(this.master);
    this.music = { gain, next: ctx.currentTime + 0.12, step: 0 };
    this.music.timer = setInterval(() => this.scheduleMusic(), 25);
  }
  stopMusic() {
    const m = this.music;
    if (!m) return;
    clearInterval(m.timer);
    m.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    setTimeout(() => m.gain.disconnect(), 1200);
    this.music = null;
  }
  scheduleMusic() {
    const m = this.music, ctx = this.ctx;
    if (!m) return;
    if (m.next < ctx.currentTime) m.next = ctx.currentTime + 0.05;       // po uspání karty nedohánět
    const s16 = 60 / 128 / 4;
    while (m.next < ctx.currentTime + 0.15) { this.musicStep(m.step, m.next, s16); m.next += s16; m.step = (m.step + 1) % 256; }
  }
  musicStep(step, t, s16) {
    const bar = step >> 4, s = step & 15, out = this.music.gain;
    // akordy (kořen MIDI, typ): část A a část B
    const CH = [[57, 'm'], [53, 'M'], [48, 'M'], [55, 'M'], [57, 'm'], [53, 'M'], [55, 'M'], [52, 'M'],
      [50, 'm'], [57, 'm'], [52, 'M'], [57, 'm'], [53, 'M'], [55, 'M'], [48, 'M'], [52, 'M']];
    const [root, kind] = CH[bar];
    const tones = [0, kind === 'm' ? 3 : 4, 7].map(x => root + x);
    const hz = n => 440 * Math.pow(2, (n - 69) / 12);
    // bicí: kopák na 1 a 3, virbl na 2 a 4, hi-hat v osminách, na konci části přechod
    if (s === 0 || s === 8 || (s === 10 && bar % 2)) this.drum(t, 'kick', out);
    if (s === 4 || s === 12 || (bar % 8 === 7 && s >= 13)) this.drum(t, 'snare', out);
    if (s % 2 === 0) this.drum(t, 'hat', out, s % 4 === 2 ? 0.6 : 0.35);
    // basa: osminy, kořen a oktáva
    if (s % 2 === 0) this.fm(t, hz(root - 12 + (s % 8 === 6 ? 12 : 0)), s16 * 1.8, 0.5, 1, 2.2, out);
    // arpeggio: šestnáctiny přes tóny akordu nahoru a dolů
    const arp = [0, 1, 2, 1][s % 4] + (s >= 8 ? 1 : 0);
    this.square(t, hz(tones[arp % 3] + 12 + (arp > 2 ? 12 : 0)), s16 * 0.9, 0.07, out);
    // melodie: vlastní motiv – rytmus a obrys se mění podle části, tóny z akordu a stupnice A moll
    const rhythm = bar < 8 ? [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0] : [1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0];
    if (rhythm[s]) {
      const scale = [57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76];
      const contour = bar < 8 ? [4, 3, 2, 4, 5, 4, 3, 1] : [2, 4, 6, 7, 6, 4, 5, 3];
      const idx = Math.max(0, Math.min(scale.length - 1, contour[(s >> 1) & 7] + (bar % 4 === 3 ? 2 : 0) + ((bar >> 1) & 1)));
      let n = scale[idx];
      if (s === 0) n = tones[bar % 2 ? 2 : 1] + 12;          // na začátku taktu tón akordu
      this.fm(t, hz(n), s16 * (rhythm[s + 1] ? 1 : 2.6), 0.22, 2, 1.4, out);
    }
  }
  // FM hlas (2 operátory): nosná + modulátor s doznívajícím indexem – typický zvuk OPL2
  fm(t, f, dur, vol, ratio, index, out) {
    const ctx = this.ctx, car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f * ratio;
    mg.gain.setValueAtTime(f * index, t); mg.gain.exponentialRampToValueAtTime(f * index * 0.15 + 1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    mod.connect(mg).connect(car.frequency); car.connect(g).connect(out);
    car.start(t); mod.start(t); car.stop(t + dur + 0.02); mod.stop(t + dur + 0.02);
  }
  square(t, f, dur, vol, out) {
    const ctx = this.ctx, o = ctx.createOscillator(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f; flt.type = 'lowpass'; flt.frequency.value = 2600;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(flt).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  drum(t, kind, out, vol = 1) {
    const ctx = this.ctx;
    if (kind === 'kick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.25);
      return;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noiseBuf;
    f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    const d = kind === 'hat' ? 0.045 : 0.16;
    g.gain.setValueAtTime((kind === 'hat' ? 0.18 : 0.55) * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 1.5); s.stop(t + d + 0.02);
  }

  beep(freq = 660, dur = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  }
}

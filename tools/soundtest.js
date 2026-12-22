// Vývojářský test zvuku: vykreslí zvuk mimo reproduktory (OfflineAudioContext) a změří ho.
// V konzoli prohlížeče: const s = await import('/tools/soundtest.js');
//   await s.engines()                     – motory aut: volnoběh, tah, vysoké otáčky, puštěný plyn
//   await s.drive('kaskader', 'gt', 20)   – jízda autopilota se zvuky okolí (nakreslí i spektrogram, klik = zavřít)
//   await s.play(výsledek)                – přehraje vykreslený zvuk
import * as THREE from 'three';
import { Audio } from '../js/audio.js';
import { CARS, Vehicle } from '../js/physics.js';
import { Track } from '../js/track.js';
import { BUILTIN } from '../js/tracks.js';
import { Autopilot } from '../js/ai.js';

const SR = 44100;

// frame(k, čas, audio) se volá 60× za sekundu zvukového času
export async function render(sec, frame, AudioClass = Audio) {
  const ctx = new OfflineAudioContext(2, Math.round(sec * SR), SR), real = window.AudioContext;
  window.AudioContext = function () { return ctx; }; ctx.resume = ((r) => () => r.call(ctx))(ctx.resume);
  const audio = new AudioClass(); audio.init(); window.AudioContext = real;
  await (audio.ready || new Promise(r => setTimeout(r, 1200))); await audio.ambience?.ready;
  const N = Math.floor(sec * 60) - 1, err = [];
  for (let k = 0; k <= N; k++) ctx.suspend(k / 60).then(() => { try { frame(k, k / 60, audio); } catch (e) { if (err.length < 3) err.push(String(e.stack || e)); } ctx.startRendering ? ctx.resume() : 0; });
  const buf = await ctx.startRendering();
  if (err.length) console.error(err.join('\n'));
  return buf;
}

// spektrum okna (FFT 4096)
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let L = 2; L <= n; L <<= 1) { const a = -2 * Math.PI / L; for (let i = 0; i < n; i += L) for (let k = 0; k < L / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + L / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
}
export function spectrum(d, at, n = 4096) { const re = new Float32Array(n), im = new Float32Array(n); for (let i = 0; i < n; i++) re[i] = (d[at + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); fft(re, im); return re.subarray(0, n / 2).map((v, i) => v * v + im[i] * im[i]); }

// dB = hlasitost, peak = špička, cen = těžiště spektra (Hz), hi = podíl energie nad 3 kHz (%), click = největší skok proti okolí
export function measure(buf, t0, t1) {
  const L = buf.getChannelData(0), R = buf.getChannelData(1), a = Math.floor(t0 * SR), b = Math.min(L.length, Math.floor(t1 * SR)), m = new Float32Array(b - a);
  let s = 0, pk = 0, df = 0, dd = 0, side = 0; for (let i = 0; i < m.length; i++) { m[i] = (L[a + i] + R[a + i]) / 2; s += m[i] ** 2; side += ((L[a + i] - R[a + i]) / 2) ** 2; pk = Math.max(pk, Math.abs(L[a + i]), Math.abs(R[a + i])); if (i) { const q = Math.abs(m[i] - m[i - 1]); df = Math.max(df, q); dd += q * q; } }
  let e = 0, c = 0, h = 0; for (let p = 0; p + 4096 < m.length; p += 4096) spectrum(m, p).forEach((v, i) => { const f = i * SR / 4096; e += v; c += v * f; if (f > 3000) h += v; });
  return { dB: +(10 * Math.log10(s / m.length + 1e-12)).toFixed(1), peak: +pk.toFixed(2), cen: Math.round(c / (e || 1)), hi: +(100 * h / (e || 1)).toFixed(1), click: +(df / Math.sqrt(dd / m.length + 1e-14)).toFixed(1), side: +(100 * side / (s + side + 1e-12)).toFixed(0) };
}

export async function engines(ids = Object.keys(CARS), AudioClass) {
  const out = {};
  for (const id of ids) {
    const spec = CARS[id], red = spec.redline, car = { spec, gear: 1, wheels: null, skid: 0, onGround: true, speed: 0, rpm: 900, throttle: 0 };
    const buf = await render(8, (k, t, audio) => {   // 0–2 volnoběh, 2–5 tah do omezovače, 5–6 držení, 6–8 bez plynu dolů
      car.rpm = t < 2 ? 950 : t < 5 ? 950 + (red - 950) * (t - 2) / 3 : t < 6 ? red * 0.8 : red * (0.8 - 0.25 * (t - 6)); car.throttle = t < 2 ? 0 : t < 6 ? 1 : 0; car.speed = t < 2 ? 0 : Math.min(40, (t - 2) * 10);
      audio.update(car, true);
    }, AudioClass);
    out[id] = { buf, idle: measure(buf, 0.8, 1.9), pull: measure(buf, 3, 4.6), hold: measure(buf, 5.2, 5.95), off: measure(buf, 6.4, 7.9) };
  }
  return out;
}

export async function drive(trackId = 'kaskader', carId = 'gt', sec = 20, { AudioClass, view = 'chase', show = true } = {}) {
  const track = new Track(JSON.parse(JSON.stringify(BUILTIN.find(t => t.id === trackId))), window.__stunts.world.M), car = new Vehicle(CARS[carId]), pose = track.startPose();
  car.reset(pose.p, pose.t); const ai = new Autopilot(track); ai.reset(car.pos);
  const cam = new THREE.PerspectiveCamera(), f = new THREE.Vector3(), log = []; let time = 0;
  const buf = await render(sec, (k, t, audio) => {
    for (let i = 0; i < 4; i++) { track.animate(time); car.step(1 / 240, ai.input(car), track); track.hazardHit(car); time += 1 / 240; }
    f.set(0, 0, 1).applyQuaternion(car.quat); cam.position.copy(car.pos).addScaledVector(f, -7); cam.position.y += 2.8; cam.lookAt(car.pos); cam.updateMatrixWorld();
    audio.update(car, true, { name: view });
    audio.ambience?.update({ track, time, cam, pos: car.pos, speed: car.speed, inWater: car.inWater, outside: false }, 1 / 60);
    if (k === 10) audio.ambience?.cheer(4, 1);
    if (k % 60 === 0) log.push(`${t.toFixed(0)}s ${track.tileAt(car.pos.x, car.pos.z)?.type || '-'} ${(car.speed * 3.6).toFixed(0)}km/h skid${car.skid.toFixed(1)}`);
  }, AudioClass);
  track.dispose?.();
  if (show) draw(buf);
  return { buf, log, sec: Array.from({ length: Math.floor(sec) }, (_, i) => measure(buf, i, i + 1)) };
}

// spektrogram (0–6 kHz, světlejší = silnější)
export function draw(bufs, names = []) {
  bufs = [].concat(bufs); document.getElementById('spectro')?.remove();
  const box = document.createElement('div'); box.id = 'spectro'; box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;overflow:auto;color:#fff;font:12px sans-serif'; box.onclick = () => box.remove();
  bufs.forEach((buf, bi) => {
    const W = 1000, Hh = Math.floor(innerHeight / bufs.length) - 18, c = document.createElement('canvas'); c.width = W; c.height = Hh; c.style.width = '100%'; const g = c.getContext('2d'), im = g.createImageData(W, Hh), d = buf.getChannelData(0);
    for (let x = 0; x < W; x++) { const s = spectrum(d, Math.floor(x / W * (d.length - 4096))); for (let y = 0; y < Hh; y++) { const i = Math.floor((1 - y / Hh) * 6000 / SR * 4096), v = Math.max(0, Math.min(1, (10 * Math.log10(s[i] + 1e-9) + 35) / 85)), o = (y * W + x) * 4; im.data[o] = 255 * Math.min(1, v * 1.8); im.data[o + 1] = 255 * v * v; im.data[o + 2] = 120 * Math.sin(v * 3.1); im.data[o + 3] = 255; } }
    g.putImageData(im, 0, 0); const l = document.createElement('div'); l.textContent = names[bi] || ''; box.append(l, c);
  });
  document.body.append(box);
}
export function play(r) { const buf = r.buf || r, c = new AudioContext(), s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.start(); return s; }

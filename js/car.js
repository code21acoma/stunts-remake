// Procedurální 3D modely aut: oblá karoserie z "loftu" průřezů (superelipsy), prosklená kabina,
// podběhy, kola s disky, světla, spoilery a polepy kreslené do textury. + náhledy aut pro menu.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carDims } from './physics.js';

// profily karoserie: výšky jako podíl celkové výšky auta, s = 0 záď … 1 příď
export const STYLES = {
  coupe: { lower: [[0, 0.44], [0.06, 0.6], [0.3, 0.66], [0.55, 0.66], [0.75, 0.58], [0.92, 0.48], [1, 0.38]],
    cab: [0.2, 0.74], roof: [[0, 0.62], [0.2, 0.93], [0.45, 1.0], [0.68, 0.95], [1, 0.6]], cabW: 0.78, sq: 4.5 },
  hatch: { lower: [[0, 0.46], [0.04, 0.58], [0.5, 0.61], [0.8, 0.585], [0.93, 0.53], [1, 0.45]],
    cab: [0.03, 0.75], roof: [[0, 0.56], [0.05, 0.95], [0.6, 1.0], [0.86, 0.9], [1, 0.57]], cabW: 0.86, sq: 4.8 },
  rally: { lower: [[0, 0.46], [0.05, 0.6], [0.5, 0.63], [0.82, 0.6], [0.94, 0.54], [1, 0.45]],
    cab: [0.08, 0.74], roof: [[0, 0.6], [0.08, 0.96], [0.6, 1.0], [0.86, 0.9], [1, 0.6]], cabW: 0.84, sq: 5 },
  muscle: { lower: [[0, 0.5], [0.05, 0.64], [0.35, 0.68], [0.62, 0.68], [0.9, 0.66], [1, 0.5]],
    cab: [0.24, 0.62], roof: [[0, 0.66], [0.25, 0.96], [0.6, 1.0], [0.82, 0.92], [1, 0.66]], cabW: 0.8, sq: 5.5 },
  gt3: { lower: [[0, 0.5], [0.05, 0.64], [0.3, 0.68], [0.55, 0.66], [0.75, 0.62], [0.92, 0.53], [1, 0.42]],
    cab: [0.22, 0.72], roof: [[0, 0.64], [0.22, 0.95], [0.45, 1.0], [0.68, 0.94], [1, 0.62]], cabW: 0.74, sq: 5 },
  hyper: { lower: [[0, 0.57], [0.1, 0.69], [0.35, 0.69], [0.62, 0.64], [0.84, 0.56], [0.94, 0.48], [1, 0.38]],
    cab: [0.34, 0.8], roof: [[0, 0.64], [0.3, 0.97], [0.55, 1.0], [1, 0.58]], cabW: 0.7, sq: 4.2 },
  pickup: { lower: [[0, 0.52], [0.03, 0.64], [0.5, 0.66], [0.7, 0.66], [0.88, 0.64], [1, 0.5]],
    cab: [0.4, 0.76], roof: [[0, 0.64], [0.07, 0.97], [0.8, 1.0], [1, 0.64]], cabW: 0.9, sq: 5.5 },
};

// hladký obrys mezi body: monotónní kubická křivka (bez vln a bez vyrovnávání do vodorovna v každém bodě)
const _tan = new Map();
export function prof(pts, s) {
  const n = pts.length;
  if (s <= pts[0][0]) return pts[0][1];
  if (s >= pts[n - 1][0]) return pts[n - 1][1];
  let m = _tan.get(pts);
  if (!m) {
    const d = pts.slice(1).map((p, k) => (p[1] - pts[k][1]) / (p[0] - pts[k][0]));
    m = pts.map((p, k) => {
      if (!k) return d[0]; if (k === n - 1) return d[n - 2];
      if (d[k - 1] * d[k] <= 0) return 0;
      const h0 = p[0] - pts[k - 1][0], h1 = pts[k + 1][0] - p[0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      return (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
    });
    _tan.set(pts, m);
  }
  let k = 0; while (s > pts[k + 1][0]) k++;
  const h = pts[k + 1][0] - pts[k][0], t = (s - pts[k][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pts[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (3 * t2 - 2 * t3) * pts[k + 1][1] + (t3 - t2) * h * m[k + 1];
}
const env = (t, p = 4) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), p)), 1 / p);
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

// Kabina: rovné boční stěny mírně skloněné dovnitř (sklon závisí jen na výšce, takže okna jsou rovinná),
// zaoblený přechod do střechy a lehce vypouklé čelní a zadní sklo. sect(t) -> {z, w, yb, yt}, H = výška pro sklon
// Textura u: 0.139–0.36 bok, 0.36–0.405 zaoblení, 0.405–0.595 střecha a skla, dál zrcadlově.
function cabinGeometry(sect, n, lean, H, bow) {
  const half = [];
  for (const u of [0, 0.08]) half.push(u);
  for (let i = 0; i <= 6; i++) half.push(0.139 + 0.221 * i / 6);
  for (let i = 1; i <= 6; i++) half.push(0.36 + 0.045 * i / 6);
  for (let i = 1; i <= 7; i++) half.push(0.405 + 0.095 * i / 7);
  const us = [...half, ...half.slice(0, -1).reverse().map(u => 1 - u)], m = us.length, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, S = sect(t), h = S.yt - S.yb, q = 2 * t - 1, k = Math.sign(q) * sstep(0.55, 1, Math.abs(q)) * bow;
    const side = y => S.w * (1 - lean * (y - S.yb) / H), ys = S.yb + h * 0.9, crown = h * 0.045, xe = side(S.yt), xr = xe - Math.min(0.1, h * 0.17);
    for (const u0 of us) {
      const mir = u0 > 0.5, u = mir ? 1 - u0 : u0; let x, y;
      if (u < 0.139) { x = side(S.yb) * u / 0.139; y = S.yb - 0.14; }
      else if (u <= 0.36) { const a = (u - 0.139) / 0.221; y = u < 0.14 ? S.yb - 0.14 : S.yb + h * 0.9 * a; x = side(y); }
      else if (u < 0.405) { const a = (u - 0.36) / 0.045, b = 1 - a, yc = S.yt - crown; x = b * b * side(ys) + 2 * a * b * side(yc) + a * a * xr; y = b * b * ys + 2 * a * b * yc + a * a * yc; }
      else { const f = (0.5 - u) / 0.095; x = xr * f; y = S.yt - crown * f * f; }
      pos.push(mir ? -x : x, y, S.z - k * (x / S.w) ** 2); uv.push(u0, t);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// loft: průřezy superelipsy podél z; sect(t) -> {z, w, yb, yt}
function loft(sect, n, seg, sq, taper = 0) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, S = sect(t);
    const mid = (S.yb + S.yt) / 2, hh = (S.yt - S.yb) / 2;
    for (let j = 0; j <= seg; j++) {
      const th = -Math.PI / 2 + 2 * Math.PI * j / seg;
      const cy = spow(Math.sin(th), 2 / sq);
      const y = mid + hh * cy;
      const tp = 1 - taper * Math.max(0, cy);
      pos.push(S.w * tp * spow(Math.cos(th), 2 / sq), y, S.z);
      uv.push(j / seg, t);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Obvod průřezu karoserie rozměřený podle skutečné délky, aby se polep na bocích neroztahoval.
// warp: podíl úhlu superelipsy (0 spodek, 0.25 bok, 0.5 střed shora) → podíl délky obvodu; inv naopak; len = obvod v m
function perimeter(D, st) {
  const F = 1600, hh = Math.max(0.2, (prof(st.lower, 0.5) * D.height - D.clear) / 2), l = [0]; let a = null;
  for (let i = 0; i <= F; i++) {
    const th = -Math.PI / 2 + 2 * Math.PI * i / F, b = [D.hw * spow(Math.cos(th), 2 / st.sq), hh * spow(Math.sin(th), 2 / st.sq)];
    if (a) l.push(l[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); a = b;
  }
  const L = l[F];
  return {
    len: L,
    warp: u => { const x = Math.min(1, Math.max(0, u)) * F, i = Math.min(F - 1, Math.floor(x)); return (l[i] + (l[i + 1] - l[i]) * (x - i)) / L; },
    inv: u => { const v = u * L; let i = 0, j = F; while (j - i > 1) { const m = (i + j) >> 1; if (l[m] <= v) i = m; else j = m; } return (i + (v - l[i]) / Math.max(1e-9, l[j] - l[i])) / F; },
  };
}

const hex = c => '#' + c.toString(16).padStart(6, '0');

// polep karoserie. Textura: x = obvod (0 spodek, 0.25 levý bok, 0.5 střed shora, 0.75 pravý bok), y = délka (nahoře příď)
function liveryTexture(spec, D) {
  const L = spec.look, W = 1024, Hh = 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const g = c.getContext('2d');
  const per = STYLES[L.style] ? perimeter(D, STYLES[L.style]) : { len: 2 * (D.width + D.height) * 0.9, warp: u => u };
  const circ = per.len, len = D.len;
  const U = u => per.warp(u) * W, Vy = v => (1 - v) * Hh;
  g.fillStyle = hex(L.base); g.fillRect(0, 0, W, Hh);
  const sideText = (text, u, v, size, color, font = '900') => {
    for (const [uu, rot] of [[u, Math.PI / 2], [1 - u, -Math.PI / 2]]) {
      g.save(); g.translate(U(uu), Vy(v)); g.rotate(rot);
      g.scale(Hh / len / (W / circ), 1);
      g.fillStyle = color; g.font = `${font} ${size}px "Russo One", "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 0, 0); g.restore();
    }
  };
  const roundel = (num, v) => {
    if (!num) return;
    for (const u of [0.25, 0.75]) {
      const rx = 0.24 / circ * W, ry = 0.24 / len * Hh;
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(U(u), Vy(v), rx, ry, 0, 0, 7); g.fill();
      g.strokeStyle = '#111'; g.lineWidth = 3; g.stroke();
    }
    sideText(num, 0.25, v, num.length > 1 ? 62 : 78, '#111');
  };
  const band = (u0, u1, color) => { g.fillStyle = color; g.fillRect(U(u0), 0, U(u1) - U(u0), Hh); g.fillRect(U(1 - u1), 0, U(u1) - U(u0), Hh); };
  switch (L.livery) {
    case 'stripes':
      g.fillStyle = hex(L.accent2); for (const u of [0.468, 0.508]) g.fillRect(U(u), 0, U(u + 0.024) - U(u), Vy(0.025));
      band(0.12, 0.155, hex(L.accent));
      roundel(L.number, 0.6);
      sideText('KARERA', 0.24, 0.44, 38, hex(L.accent2));
      break;
    case 'dots': {
      band(0.165, 0.185, hex(L.accent)); band(0.19, 0.196, hex(L.accent2));
      sideText('FABIE', 0.225, 0.57, 34, hex(L.accent));
      break;
    }
    case 'rally': {
      band(0.0, 0.2, hex(L.accent));
      g.fillStyle = hex(L.accent2);
      for (const s of [1, -1]) {
        g.beginPath();
        const u0 = s > 0 ? 0.2 : 0.8;
        g.moveTo(U(u0), Vy(0.2)); g.lineTo(U(u0 + 0.06 * s), Vy(0.35)); g.lineTo(U(u0 + 0.06 * s), Vy(0.45)); g.lineTo(U(u0), Vy(0.3)); g.fill();
      }
      g.fillStyle = hex(L.accent); g.fillRect(U(0.43), 0, U(0.57) - U(0.43), Hh * 0.25);
      roundel(L.number, 0.55);
      g.save(); g.translate(U(0.5), Vy(0.88)); g.rotate(Math.PI); g.scale(Hh / len / (W / circ), 1);
      g.fillStyle = hex(L.accent); g.font = '900 60px "Russo One", sans-serif'; g.textAlign = 'center'; g.fillText('IMPRESA', 0, 20); g.restore();
      break;
    }
    case 'flames': {
      g.fillStyle = hex(L.accent); for (const u of [0.46, 0.515]) g.fillRect(U(u), Vy(0.965), U(u + 0.025) - U(u), Hh);
      roundel(L.number, 0.35);
      break;
    }
    case 'hyper':
      band(0.0, 0.2, '#15161a');
      band(0.2, 0.208, hex(L.accent2));
      g.fillStyle = hex(L.accent2); g.fillRect(U(0.495), 0, U(0.505) - U(0.495), Hh);
      sideText('ČIRON', 0.245, 0.55, 38, hex(L.accent2));
      break;
    case 'pickup': {
      band(0.0, 0.17, hex(L.accent));
      g.fillStyle = 'rgba(70,50,30,0.55)';
      let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 260; i++) { const u = r() < 0.5 ? r() * 0.14 : 1 - r() * 0.14; g.beginPath(); g.arc(U(u), Vy(r()), 2 + r() * 7, 0, 7); g.fill(); }
      sideText('DEFENDOR', 0.225, 0.6, 80, hex(L.accent2));
      break;
    }
  }
  // černý plastový spodek
  g.fillStyle = '#0e0f11'; g.fillRect(0, 0, U(0.1), Hh); g.fillRect(U(0.9), 0, W - U(0.9), Hh);
  // spáry dveří, kapoty, kufru a nárazníků, víčko nádrže
  const st = STYLES[L.style];
  if (st) {
    const [c0, c1] = st.cab;
    const seams = [c1 - 0.02, (c0 + c1) / 2];
    if (c1 - c0 > 0.45) seams.push(c0 + 0.04);
    const line = (...p) => { g.beginPath(); p.forEach(([u, v], i) => (i ? g.lineTo(U(u), Vy(v)) : g.moveTo(U(u), Vy(v)))); g.stroke(); };
    for (const [w, a, dx] of [[4, 'rgba(0,0,0,0.6)', 0], [1.5, 'rgba(255,255,255,0.25)', 0.0025]]) {   // spára + světlá hrana
      g.strokeStyle = a; g.lineWidth = w;
      for (const m of [u => u + dx, u => 1 - u + dx]) {
        for (const v of seams) line([m(0.13), v + 0.01], [m(0.2), v], [m(0.335), v]);
        line([m(0.13), seams[0] + 0.01], [m(0.13), seams[seams.length - 1] + 0.01]);         // spodní hrana dveří
        line([m(0.395), c1 - 0.01], [m(0.385), 0.9], [m(0.42), 0.945]);                        // kapota
        if (c0 > 0.12) line([m(0.395), c0 + 0.02], [m(0.39), 0.07], [m(0.42), 0.045]);         // kufr
        line([m(0.12), 0.93], [m(0.31), 0.925]); line([m(0.12), 0.07], [m(0.31), 0.075]);   // nárazníky
      }
      line([0.42, 0.945 + dx], [0.58, 0.945 + dx]);
      if (c0 > 0.12) line([0.42, 0.045 + dx], [0.58, 0.045 + dx]);
    }
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 3; g.beginPath(); g.ellipse(U(0.7), Vy(c0 + 0.0), 0.075 / circ * W, 0.075 / len * Hh, 0, 0, 7); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// kabina: okna s černým těsněním, střecha a sloupky v barvě karoserie; vrací i mapu drsnosti (sklo se leskne víc než lak)
function cabinTextures(spec) {
  const S = 1024, U = u => u * S, Vy = v => (1 - v) * S, style = spec.look.style;
  const make = draw => { const c = document.createElement('canvas'); c.width = c.height = S; draw(c.getContext('2d')); return new THREE.CanvasTexture(c); };
  // okno = mnohoúhelník se zaoblenými rohy; u: 0.25 bok, 0.5 střed shora; v: 0 vzadu, 1 vpředu
  const two = ['muscle', 'gt3', 'hyper', 'coupe'].includes(style), b = two ? 0.36 : 0.5;
  const wins = [
    [[0.402, 1.02], [0.598, 1.02], [0.592, 0.795], [0.408, 0.795]],                                  // čelní sklo
    [[0.404, -0.02], [0.596, -0.02], [0.591, style === 'hatch' || style === 'rally' ? 0.09 : 0.25], [0.409, style === 'hatch' || style === 'rally' ? 0.09 : 0.25]],   // zadní sklo
  ];
  for (const m of [u => u, u => 1 - u]) {
    wins.push([[m(0.2), 0.93], [m(0.352), 0.8], [m(0.352), b + 0.02], [m(0.2), b + 0.02]]);     // přední boční
    wins.push([[m(0.2), b - 0.03], [m(0.352), b - 0.03], [m(0.352), two ? 0.24 : 0.13], [m(0.2), two ? 0.12 : 0.07]]);   // zadní boční
  }
  const path = (g, p, r) => {
    g.beginPath();
    p.forEach((q, i) => { const n = p[(i + 1) % p.length], mx = (q[0] + n[0]) / 2, my = (q[1] + n[1]) / 2; if (!i) g.moveTo(U(mx), Vy(my)); const nn = p[(i + 2) % p.length]; g.arcTo(U(n[0]), Vy(n[1]), U((n[0] + nn[0]) / 2), Vy((n[1] + nn[1]) / 2), r); });
    g.closePath();
  };
  const map = make(g => {
    g.fillStyle = hex(style === 'hyper' ? 0x15161a : spec.look.base); g.fillRect(0, 0, S, S);
    if (spec.look.livery === 'stripes') { g.fillStyle = hex(spec.look.accent2); for (const u of [0.434, 0.534]) g.fillRect(U(u), 0, U(0.032), S); }
    if (spec.look.livery === 'flames') { g.fillStyle = hex(spec.look.accent); for (const u of [0.434, 0.541]) g.fillRect(U(u), 0, U(0.025), S); }
    // spáry střechy
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3;
    for (const u of [0.392, 0.608]) { g.beginPath(); g.moveTo(U(u), 0); g.lineTo(U(u), S); g.stroke(); }
    for (const w of wins) {
      path(g, w, 22); g.strokeStyle = '#08090a'; g.lineWidth = 17; g.stroke();
      const gr = g.createLinearGradient(0, 0, S, 0);
      gr.addColorStop(0.18, '#0a1016'); gr.addColorStop(0.35, '#1c2a35'); gr.addColorStop(0.5, '#263846'); gr.addColorStop(0.65, '#1c2a35'); gr.addColorStop(0.82, '#0a1016');
      g.fillStyle = gr; g.fill();
    }
    // siluety sedaček a volantu za čelním sklem, vyhřívání zadního skla
    g.save(); path(g, wins[0], 22); g.clip(); g.fillStyle = 'rgba(0,0,0,0.45)';
    for (const u of [0.453, 0.547]) { g.beginPath(); g.ellipse(U(u), Vy(0.84), 24, 46, 0, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(5,8,10,0.8)'; g.fillRect(0, Vy(0.83), S, Vy(0.79) - Vy(0.83)); g.restore();
    g.save(); path(g, wins[1], 22); g.clip(); g.strokeStyle = 'rgba(170,90,50,0.35)'; g.lineWidth = 2;
    for (let v = 0.01; v < 0.25; v += 0.022) { g.beginPath(); g.moveTo(0, Vy(v)); g.lineTo(S, Vy(v)); g.stroke(); } g.restore();
  });
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const rough = make(g => { g.fillStyle = 'rgb(0,130,0)'; g.fillRect(0, 0, S, S); for (const w of wins) { path(g, w, 22); g.fillStyle = 'rgb(0,18,0)'; g.fill(); } });
  return { map, rough };
}

// mřížka chladiče (šestiúhelníky)
let _mesh = null;
function meshTexture() {
  if (_mesh) return _mesh;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 112;
  const g = cv.getContext('2d'); g.fillStyle = '#050506'; g.fillRect(0, 0, 64, 112); g.strokeStyle = '#4a4e55'; g.lineWidth = 7;
  const hx = (x, y) => { g.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; g.lineTo(x + Math.cos(a) * 37, y + Math.sin(a) * 37); } g.stroke(); };
  for (const [x, y] of [[0, 0], [64, 0], [32, 56], [0, 112], [64, 112], [-32, 56], [96, 56]]) hx(x, y);
  _mesh = new THREE.CanvasTexture(cv); _mesh.wrapS = _mesh.wrapT = THREE.RepeatWrapping; _mesh.colorSpace = THREE.SRGBColorSpace; _mesh.anisotropy = 8;
  _mesh.dispose = () => {};   // sdílená všemi auty
  return _mesh;
}

// Sloučí díly auta podle materiálu (karoserie zvlášť, každé kolo zvlášť): ~150 kusů → ~30, kreslení je pak
// několikrát rychlejší. Promáčkliny pracují s vrcholy, takže jim sloučení nevadí.
export function mergeParts(container, skip) {
  container.updateMatrixWorld(true);
  const inv = container.matrixWorld.clone().invert(), byMat = new Map();
  const walk = o => {
    if (skip.has(o)) return;
    if (o.isMesh) { if (!byMat.has(o.material)) byMat.set(o.material, []); byMat.get(o.material).push(o); }
    o.children.forEach(walk);
  };
  container.children.forEach(walk);
  for (const [mat, list] of byMat) {
    const geos = list.map(o => {
      const g = new THREE.BufferGeometry(), src = o.geometry;
      for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, src.attributes[n] ? src.attributes[n].clone() : new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
      g.setIndex(src.index ? src.index.clone() : [...Array(src.attributes.position.count).keys()]);
      return g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    });
    const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos, false) : geos[0], mat);
    for (const o of list) { o.geometry.dispose(); o.removeFromParent(); }
    container.add(m);
  }
}
// měkký stín přímo pod autem (dotyk s vozovkou)
let _blob = null;
function blobTexture() {
  if (_blob) return _blob;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const g = cv.getContext('2d'), img = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const dx = Math.max(0, Math.abs(x - 31.5) - 17) / 14, dy = Math.max(0, Math.abs(y - 63.5) - 44) / 19;
    img.data[(y * 64 + x) * 4 + 3] = 255 * Math.max(0, 1 - Math.hypot(dx, dy)) ** 1.6;
  }
  g.putImageData(img, 0, 0);
  return (_blob = new THREE.CanvasTexture(cv));
}

// ---------------------------------------------------------------- stavebnice modelu
function makeKit(spec, D, root) {
  const L = spec.look;
  const phys = o => new THREE.MeshPhysicalMaterial(o);
  const std = o => new THREE.MeshStandardMaterial(o);
  const cab = STYLES[L.style] ? cabinTextures(spec) : null;
  const M = {
    livery: STYLES[L.style] ? phys({ map: liveryTexture(spec, D), metalness: 0.2, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.1 }) : null,
    paint: phys({ color: L.base, metalness: 0.2, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
    accent: phys({ color: L.accent, metalness: 0.3, roughness: 0.35, clearcoat: 1 }),
    accent2: phys({ color: L.accent2, metalness: 0.3, roughness: 0.35, clearcoat: 1 }),
    cabin: cab ? phys({ map: cab.map, roughnessMap: cab.rough, roughness: 1, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.05 }) : null,
    mesh: std({ map: meshTexture(), roughness: 0.6, metalness: 0.4 }),
    caliperRed: std({ color: 0xc8281e, roughness: 0.5 }),
    well: std({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }),
    caliper: std({ color: { hatch: 0x8a8f96, jeep: 0x8a8f96, muscle: 0xd83a1a, rally: 0xe63128, gt3: 0xffd21f, hyper: L.accent2, formula: 0x222222 }[L.style] ?? 0xd02020, roughness: 0.45, metalness: 0.3 }),
    glass: phys({ color: 0x16242e, metalness: 0.2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 }),
    trim: std({ color: L.accent === 0xffffff || L.style === 'jeep' ? 0x1a1a1a : L.accent, metalness: 0.3, roughness: 0.5 }),
    black: std({ color: 0x0c0c0c, roughness: 0.75 }),
    carbon: std({ color: 0x1b1d21, metalness: 0.4, roughness: 0.35 }),
    rubber: std({ color: 0x151515, roughness: 0.92 }),
    chrome: std({ color: 0xdddddd, metalness: 1, roughness: 0.16 }),
    steelRim: std({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.35 }),
    head: std({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 1.6 }),
    tail: std({ color: 0x550000, emissive: 0xff1a0a, emissiveIntensity: 0.6 }),
    orange: std({ color: 0xff8a1c, emissive: 0x552200 }),
    plate: null,
  };
  // poznávací značka
  const pc = document.createElement('canvas'); pc.width = 256; pc.height = 56;
  const pg = pc.getContext('2d');
  pg.fillStyle = '#f4f4f4'; pg.fillRect(0, 0, 256, 56); pg.fillStyle = '#1f4fb8'; pg.fillRect(0, 0, 26, 56);
  pg.strokeStyle = '#111'; pg.lineWidth = 4; pg.strokeRect(2, 2, 252, 52);
  pg.fillStyle = '#111'; pg.font = 'bold 34px Arial'; pg.textAlign = 'center'; pg.textBaseline = 'middle';
  pg.fillText(('1S' + (spec.name.length * 7 + 1000)).slice(0, 3) + ' ' + (spec.name.charCodeAt(0) * 37 % 9000 + 1000), 142, 30);
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
  M.plate = std({ map: pt, roughness: 0.5 });

  const add = (geo, m, x = 0, y = 0, z = 0, parent = root) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
  const K = {
    spec, D, L, root, M, add,
    gy: D.groundY, hl: D.hl, hw: D.hw,
    box: (m, w, h, d, x, y, z) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z),
    rbox: (m, w, h, d, x, y, z, r = 0.06) => add(new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.6 && r > 0.03 ? 3 : 1, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), m, x, y, z),
    ell: (m, rx, ry, rz, x, y, z) => { const s = add(new THREE.SphereGeometry(1, 20, 12), m, x, y, z); s.scale.set(rx, ry, rz); return s; },
    cylX: (m, r, len, x, y, z, seg = 18) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); return add(g, m, x, y, z); },
    cylZ: (m, r, len, x, y, z, seg = 18) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateX(Math.PI / 2); return add(g, m, x, y, z); },
    // trubka mezi dvěma body (ramena zavěšení, rám)
    strut: (m, a, b, r = 0.025) => {
      const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A);
      const o = add(new THREE.CylinderGeometry(r, r, d.length(), 8), m);
      o.position.copy(A).add(Bv).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return o;
    },
    plate: (z, y, back) => { const p = add(new THREE.PlaneGeometry(0.52, 0.12), M.plate, 0, y, z); if (back) p.rotation.y = Math.PI; return p; },
    brakeLights: [],
  };
  return K;
}

// pneumatika z rotačního profilu: bočnice s hranou, zaoblené rameno a běhoun s drážkami, volitelně s terénním vzorkem
function tireGeometry(R, w, knobs, slick) {
  const rin = R * 0.62, h = w / 2, e = Math.min(0.05, w * 0.18);
  const half = [[rin, -h * 0.86], [rin + 0.012, -h * 0.97], [R * 0.8, -h * 1.03], [R * 0.82, -h * 1.0], [R - e * 1.5, -h], [R - e * 0.5, -h + e * 0.35], [R - e * 0.08, -h + e * 1.2]];
  const pts = [...half];
  if (!slick && !knobs) for (const x of [-0.5, 0, 0.5]) { const g = w * 0.028, y = x * w * 0.62; pts.push([R, y - g], [R - 0.012, y - g * 0.8], [R - 0.012, y + g * 0.8], [R, y + g]); }
  pts.push(...half.map(([r, y]) => [r, -y]).reverse());
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40);
  g.rotateZ(Math.PI / 2);
  if (!knobs) return g;
  const parts = [g];
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    for (const side of [-1, 1]) {
      const k = new THREE.BoxGeometry(w * 0.3, 0.045, 0.075); k.rotateY(side * 0.35);
      k.translate(side * w * 0.17, R + 0.008, i % 2 ? 0.02 : -0.02); k.rotateX(a); parts.push(k);
      const s = new THREE.BoxGeometry(w * 0.16, 0.06, 0.06); s.translate(side * w * 0.44, R - 0.012, 0.045); s.rotateX(a); parts.push(s);   // postranní špalíky
    }
  }
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

// jedno rameno disku: zužující se hranol od středu k ráfku, vypouklý ven
function spokeGeometry(r0, r1, w0, w1, d, bulge) {
  const g = new THREE.BoxGeometry(d, r1 - r0, 1, 1, 4, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / (r1 - r0) + 0.5;
    p.setXYZ(i, p.getX(i) + bulge * Math.sin(Math.PI * (0.25 + t * 0.6)), r0 + t * (r1 - r0), p.getZ(i) * (w0 + (w1 - w0) * t));
  }
  g.computeVertexNormals();
  return g;
}
// disky podle typu auta: n = počet ramen, pair = zdvojená (rozevření v rad), w0/w1 = šířka u středu / u ráfku
const RIMS = {
  hatch: { n: 7, w0: 0.045, w1: 0.03, bulge: 0.015 },
  rally: { n: 6, pair: 0.16, w0: 0.03, w1: 0.028, bulge: 0.01 },
  gt3: { n: 6, pair: 0.22, w0: 0.026, w1: 0.022, bulge: 0.02, lock: true },
  muscle: { n: 5, w0: 0.085, w1: 0.06, bulge: 0.005, dish: 0.05 },
  hyper: { n: 10, w0: 0.03, w1: 0.018, bulge: 0.025, twist: 0.25, lock: true },
  formula: { n: 12, w0: 0.02, w1: 0.016, bulge: 0.03, lock: true },
};

// kola: typ 'road' (disky podle RIMS), 'formula' (široké), 'offroad' (terénní vzorek, ocelové disky); kotouč a třmen za rameny
function makeWheels(K, o = {}) {
  const { D, M, root, L } = K;
  const R = D.wheelR, type = o.type || 'road', rs = RIMS[L.style] || RIMS.hatch;
  const wF = o.wFront || 0.24 + R * 0.12, wR = o.wRear || wF;
  const wheels = [];
  const restY = D.mountY - (D.rest - D.sag);
  const rimMat = o.rimMat || (type === 'offroad' ? M.steelRim : M.chrome);
  const pos = [[D.track, D.wbF, true], [-D.track, D.wbF, true], [D.track, D.wbR, false], [-D.track, D.wbR, false]];
  for (const [x, z, front] of pos) {
    const tw = front ? wF : wR, sx = Math.sign(x), rimR = R * 0.625;
    const steerG = new THREE.Group();
    steerG.position.set(x, restY, z);
    const spin = new THREE.Group();
    const put = (g, m, px = 0) => { g.translate(px, 0, 0); if (sx < 0) g.rotateY(Math.PI); const me = new THREE.Mesh(g, m); spin.add(me); return me; };   // modeluje se levé kolo (ven = +x)
    const cyl = (r, len, seg = 28, open = false, r2 = r) => new THREE.CylinderGeometry(r, r2, len, seg, 1, open).rotateZ(-Math.PI / 2);
    spin.add(new THREE.Mesh(tireGeometry(R, tw, type === 'offroad', type === 'formula'), M.rubber));
    const face = tw * 0.36;                                     // rovina ramen
    put(cyl(rimR * 0.99, 0.01), M.rubber, -tw * 0.3);           // zadní stěna (tma za disky)
    // ráfek: vnější límec a vnitřní schod
    put(new THREE.LatheGeometry([[rimR * 0.9, -0.05], [rimR * 0.93, 0.0], [rimR * 0.98, 0.035], [rimR * 1.04, 0.045], [rimR * 1.05, 0.03], [rimR * 1.02, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 36).rotateZ(-Math.PI / 2), rimMat, face);
    if (type === 'offroad') {
      put(cyl(rimR * 0.95, 0.05, 28, false, rimR * 0.9), rimMat, face - 0.045);
      put(cyl(rimR * 0.42, 0.07, 20, false, rimR * 0.5), rimMat, face - 0.02);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; put(cyl(0.032, 0.02, 10).translate(0, Math.cos(a) * rimR * 0.72, Math.sin(a) * rimR * 0.72), M.rubber, face - 0.02); }
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; put(cyl(0.013, 0.03, 6).translate(0, Math.cos(a) * 0.075, Math.sin(a) * 0.075), rimMat, face + 0.02); }
      put(cyl(0.045, 0.06, 14), M.rubber, face + 0.02);
    } else {
      const dish = rs.dish || 0;
      put(cyl(R * 0.47, 0.022, 32), M.steelRim, -tw * 0.02);    // brzdový kotouč
      put(cyl(R * 0.22, 0.05, 20), M.rubber, 0);
      for (let k = 0; k < rs.n; k++) for (const p of rs.pair ? [-rs.pair, rs.pair] : [0]) {
        const g = spokeGeometry(0.045, rimR * 0.97, rs.w0, rs.w1, 0.035, rs.bulge);
        if (rs.twist) g.rotateX(0).translate(0, 0, 0.02);
        g.rotateX(k / rs.n * Math.PI * 2 + p * 0.55); put(g, rimMat, face - 0.02 - dish);
      }
      put(cyl(0.062, 0.06, 20, false, 0.07), rimMat, face - 0.02 - dish);
      if (rs.lock) put(cyl(0.03, 0.05, 6), M.caliper, face + 0.015);          // centrální matice
      else for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; put(cyl(0.009, 0.02, 6).translate(0, Math.cos(a) * 0.043, Math.sin(a) * 0.043), M.rubber, face + 0.012 - dish); }
      if (type === 'formula') {                                                // barevný pruh na bočnici (směs)
        for (const s of [1]) put(new THREE.RingGeometry(R * 0.80, R * 0.845, 48).rotateY(Math.PI / 2), M.accent2, s * tw * 0.519);
      } else {                                                                 // třmen: stojí, neotáčí se s kolem
        const cal = new THREE.TorusGeometry(R * 0.43, 0.036, 6, 10, 1.1).rotateZ(Math.PI / 2 - 0.55 + (front ? 1.25 : -1.25)).rotateY(Math.PI / 2);
        const cm = new THREE.Mesh(cal, M.caliper); cm.scale.x = 1.7; cm.position.x = sx * tw * 0.04; steerG.add(cm);
      }
    }
    steerG.add(spin);
    root.add(steerG);
    wheels.push({ steerG, spin, x, z, restY, tw });
  }
  return wheels;
}

// ---------------------------------------------------------------- klasická auta (loft karoserie)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Výškové mapy povrchu ze 4 směrů (rastr 1,5 cm): umožní pokládat světla, mřížky, kliky… přesně na zakřivenou karoserii.
// front/rear(x, y) → z, side(z, y) → |x|, top(x, z) → y
function surfaceMaps(geos) {
  const RES = 0.015, mk = (ia, ib, ic, sg) => {
    const N = 420, H = new Float32Array(N * N).fill(-1e9), o = N / 2;
    for (const g of geos) {
      const p = g.attributes.position.array, ix = g.index.array;
      for (let t = 0; t < ix.length; t += 3) {
        const v = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3], A = v.map(i => p[i + ia] / RES + o), B = v.map(i => p[i + ib] / RES + o), C = v.map(i => p[i + ic] * sg);
        const det = (B[1] - B[2]) * (A[0] - A[2]) + (A[2] - A[1]) * (B[0] - B[2]);
        if (Math.abs(det) < 1e-6) continue;
        for (let b = Math.max(0, Math.floor(Math.min(...B))); b <= Math.min(N - 1, Math.ceil(Math.max(...B))); b++) for (let a = Math.max(0, Math.floor(Math.min(...A))); a <= Math.min(N - 1, Math.ceil(Math.max(...A))); a++) {
          const w0 = ((B[1] - B[2]) * (a - A[2]) + (A[2] - A[1]) * (b - B[2])) / det, w1 = ((B[2] - B[0]) * (a - A[2]) + (A[0] - A[2]) * (b - B[2])) / det, w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
          const c = w0 * C[0] + w1 * C[1] + w2 * C[2]; if (c > H[b * N + a]) H[b * N + a] = c;
        }
      }
    }
    return (x, y) => {
      const a = x / RES + o, b = y / RES + o, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
      let s = 0, w = 0;
      for (const [di, dj, k] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const h = H[(j + dj) * N + i + di]; if (h > -1e8) { s += h * k; w += k; } }
      return w > 0.01 ? s / w * sg : NaN;
    };
  };
  const lazy = (...a) => { let q = null; return (x, y) => (q ||= mk(...a))(x, y); };
  return { front: lazy(0, 1, 2, 1), rear: lazy(0, 1, 2, -1), side: lazy(2, 1, 0, 1), top: lazy(0, 2, 1, 1) };
}

function loftBody(K) {
  const { D, L, M, gy, hl, hw } = K;
  const st = STYLES[L.style] || STYLES.coupe;
  const Hc = D.height, Y = f => gy + f * Hc, zAt = s => -hl + s * D.len;
  const style = L.style, restY = D.mountY - (D.rest - D.sag), Rw = D.wheelR + (L.style === 'rally' ? 0.055 : 0.042), wells = [D.wbF, D.wbR];
  const race = ['gt3', 'rally', 'hyper'].includes(style);

  // --- karoserie: superelipsa po obvodu rozdělená rovnoměrně podle délky, prolis v bocích, blatníky nad koly
  const sect = t => {
    const e = env(t, race && style !== 'rally' ? 6.5 : 8), top = Y(prof(st.lower, t)), bot = gy + D.clear, mid = (top + bot) / 2;
    return { z: zAt(t), w: hw * Math.pow(e, 0.42), yt: mid + (top - mid) * Math.pow(e, 0.3), yb: mid - (mid - bot) * Math.pow(e, 0.3) };
  };
  const NZ = 100, NS = 64, per = perimeter(D, st), ths = Array.from({ length: NS + 1 }, (_, j) => per.inv(j / NS));
  const pos = [], uv = [];
  for (let i = 0; i <= NZ; i++) {
    const q0 = 2 * i / NZ - 1, t = 0.5 + 0.5 * (0.6 * q0 + 0.4 * Math.sin(Math.PI / 2 * q0)), S = sect(Math.min(0.998, Math.max(0.002, t)));   // hustší řezy u přídě a zádě
    const mid = (S.yb + S.yt) / 2, hh = (S.yt - S.yb) / 2, body = sstep(0.05, 0.2, t) * (1 - sstep(0.84, 0.97, t)), door = sstep(0.28, 0.42, t) * (1 - sstep(0.6, 0.72, t));
    for (const u of ths) {
      const th = -Math.PI / 2 + 2 * Math.PI * u, cy = spow(Math.sin(th), 2 / st.sq), cx = spow(Math.cos(th), 2 / st.sq);
      let x = S.w * (1 - 0.06 * Math.max(0, cy)) * cx, y = mid + hh * cy;
      const side = Math.min(1, Math.max(0, (Math.abs(cx) - 0.6) * 4)) * Math.sign(cx);
      // hrana pod okny, prolis dveří, vystouplý práh
      x += side * (body * (0.022 * Math.exp(-(((cy - 0.42) / 0.14) ** 2)) + 0.014 * Math.exp(-(((cy + 0.82) / 0.12) ** 2))) - door * 0.035 * Math.exp(-(((cy + 0.12) / 0.3) ** 2)));
      // blatníky: horní plocha se nad koly zvedne, aby kolo nečouhalo
      if (cy > 0) for (const z0 of wells) {
        const dz = Math.abs(S.z - z0), k = sstep(0.45, 0.8, Math.abs(x) / hw) * sstep(0, 0.3, cy), crest = restY + Rw + 0.03;
        // rameno blatníku: rovná linie ve výšce nad podběhem (vzadu delší), do karoserie se ztrácí pozvolna
        const p = z0 === wells[1] ? 1 - sstep(1.25, 2.4, dz / Rw) : 1 - sstep(0.6, 2.1, dz / Rw), fy = crest - 0.07 * (1 - cy) ** 2;
        if (fy > y) y += (fy - y) * k * p;
      }
      // kapota: dva jemné podélné prolisy
      if (cy > 0.6 && t > st.cab[1]) y += 0.012 * Math.exp(-(((Math.abs(x) - hw * 0.34) / 0.05) ** 2)) * (1 - sstep(0.9, 0.97, t));
      pos.push(x, y, S.z); uv.push(per.warp(u), Math.min(1, Math.max(0, t)));
    }
  }
  // rovné čelo a záď: obrys krajního řezu vyplněný panelem. Barva jde podle výšky, takže lemy jsou vodorovné
  // (dřív se plech sbíhal do bodu a spodní lem se lámal do V)
  const caps = [0, NZ].map(row => {
    const o = row * (NS + 1) * 3, S = sect(row ? 0.998 : 0.002), dir = row ? 1 : -1, mid = (S.yb + S.yt) / 2, hh = (S.yt - S.yb) / 2, p = [], t = [], ix = [], RR = [1, 0.75, 0.5, 0.25, 0];
    for (const r of RR) for (let j = 0; j <= NS; j++) {
      const x = pos[o + j * 3] * r, y = mid + (pos[o + j * 3 + 1] - mid) * r, cy = Math.min(1, Math.max(-1, (y - mid) / hh));
      p.push(x, y, S.z + dir * 0.015 * (1 - r * r));
      t.push(per.warp((Math.asin(spow(cy, st.sq / 2)) + Math.PI / 2) / (2 * Math.PI)), row ? 0.985 : 0.012);
    }
    for (let k = 0; k < RR.length - 1; k++) for (let j = 0; j < NS; j++) { const a = k * (NS + 1) + j, b = a + NS + 1; if (row) ix.push(a, a + 1, b, a + 1, b + 1, b); else ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals();
    K.add(g, M.livery); return g;
  });
  // podběhy: vrcholy na okraji se přitáhnou na kružnici, trojúhelníky uvnitř zmizí
  const n1 = NS + 1, inside = new Uint8Array(pos.length / 3);
  for (let i = 0; i < inside.length; i++) for (const z0 of wells) if (Math.abs(pos[i * 3]) > hw - 0.4 && Math.hypot(pos[i * 3 + 2] - z0, pos[i * 3 + 1] - restY) < Rw) inside[i] = z0 === wells[0] ? 1 : 2;
  const idx = [], snap = new Map();
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NS; j++) {
    const a = i * n1 + j, b = a + n1;
    for (const t of [[a, a + 1, b], [a + 1, b + 1, b]]) {
      const c = t.filter(v => inside[v]).length;
      if (c === 3) continue;
      if (c) for (const v of t) if (inside[v]) for (const o of t) if (!inside[o]) {
        const z0 = wells[inside[v] - 1]; let k0 = 0, k1 = 1;
        const at = (k, q) => pos[v * 3 + q] + (pos[o * 3 + q] - pos[v * 3 + q]) * k;
        for (let n = 0; n < 12; n++) { const k = (k0 + k1) / 2; if (Math.hypot(at(k, 2) - z0, at(k, 1) - restY) < Rw) k0 = k; else k1 = k; }
        const s = snap.get(v) || [0, 0, 0, 0]; for (let q = 0; q < 3; q++) s[q] += at(k1, q); s[3]++; snap.set(v, s);
      }
      idx.push(...t);
    }
  }
  for (const [v, s] of snap) {
    const z0 = wells[inside[v] - 1], dy = s[1] / s[3] - restY, dz = s[2] / s[3] - z0, l = Math.hypot(dy, dz) || 1;
    pos[v * 3] = s[0] / s[3]; pos[v * 3 + 1] = restY + dy / l * Rw; pos[v * 3 + 2] = z0 + dz / l * Rw;
  }
  const bodyG = new THREE.BufferGeometry();
  bodyG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bodyG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bodyG.setIndex(idx); bodyG.computeVertexNormals();
  { // šev textury (j = 0 a j = NS) má mít společnou normálu
    const n = bodyG.attributes.normal; for (let i = 0; i <= NZ; i++) { const a = i * n1, b = a + NS; n.setXYZ(a, 0, -1, 0); n.setXYZ(b, 0, -1, 0); }
  }
  K.add(bodyG, M.livery);

  const [c0, c1] = st.cab;
  const cabG = cabinGeometry(t => {
    const s = c0 + (c1 - c0) * t;
    const belt = Y(prof(st.lower, s)) - 0.1;
    return { z: zAt(s), w: hw * st.cabW * (0.96 + 0.04 * env(t, 3)), yb: belt, yt: Math.max(belt + 0.02, Y(prof(st.roof, t))) };
  }, 40, style === 'hatch' || style === 'rally' ? 0.17 : 0.24, Y(1) - Y(prof(st.lower, (c0 + c1) / 2)) + 0.1, 0.13);
  K.add(cabG, M.cabin);

  // --- pokládání dílů na povrch
  const B = surfaceMaps([bodyG, ...caps]), C = surfaceMaps([cabG]);
  // záplata: superelipsa (střed cx,cy, poloosy rx,ry, n = hranatost, skew = zkosení) promítnutá na karoserii ze směru dir
  const patch = (mat, dir, cx, cy, rx, ry, o = {}) => {
    const f = (o.on || B)[dir], sg = dir === 'rear' || o.neg ? -1 : 1, small = Math.max(rx, ry) < 0.1, NA = small ? 16 : 32, rings = small ? [0, 0.6, 1, 1.0] : [0, 0.3, 0.55, 0.8, 1, 1.0], p = [], t = [], ix = [], n = o.n || 2.5, off = o.off ?? 0.01;
    const h0 = f(cx, cy); if (!isFinite(h0)) return null;
    const out = dir === 'rear' ? -1 : 1, deep = o.deep ?? (dir === 'rear' ? 0.1 : 0.22), ok = h => isFinite(h) && Math.abs(h - h0) < deep;   // díl se nesmí „přelít“ za roh
    rings.forEach((r, k) => {
      for (let a = 0; a < NA; a++) {
        const th = a / NA * Math.PI * 2, u = spow(Math.cos(th), 2 / n) * r, v = spow(Math.sin(th), 2 / n) * r;
        let A = cx + u * rx, Bb = cy + v * ry + u * rx * (o.skew || 0), h = f(A, Bb), q = 1;
        const A1 = A, B1 = Bb;
        while (!ok(h) && q > 0.05) { q -= 0.05; A = cx + (A1 - cx) * q; Bb = cy + (B1 - cy) * q; h = f(A, Bb); }
        if (!ok(h)) h = h0;
        // posun kolmo k povrchu (na šikmých plochách by jinak díl prosvítal)
        const e = 0.022, g1 = f(A + e, Bb), g0 = f(A - e, Bb), k1 = f(A, Bb + e), k0 = f(A, Bb - e);
        let na = ((ok(g0) ? g0 : h) - (ok(g1) ? g1 : h)) / (2 * e), nb = ((ok(k0) ? k0 : h) - (ok(k1) ? k1 : h)) / (2 * e);
        const nl = Math.hypot(na, nb, 1), d = (k === rings.length - 1 ? -0.012 : off) * out / nl;
        A += na * d; Bb += nb * d; h += d;
        if (dir === 'side') p.push(h * sg, Bb, A); else if (dir === 'top') p.push(A, h, Bb); else p.push(A, Bb, h);
        t.push(A * 9, Bb * 9);
      }
      if (k) for (let a = 0; a < NA; a++) { const i = (k - 1) * NA + a, j = (k - 1) * NA + (a + 1) % NA; ix.push(i, i + NA, j, j, i + NA, j + NA); }
    });
    // orientace trojúhelníků ven
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
    const flip = dir === 'rear' || dir === 'top' || (dir === 'side' && !o.neg);
    if (flip) for (let i = 0; i < ix.length; i += 3) { const s = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = s; }
    g.setIndex(ix); g.computeVertexNormals();
    return K.add(g, mat);
  };
  const pair = (mat, dir, cx, cy, rx, ry, o = {}) => { for (const s of [1, -1]) patch(mat, dir, s * cx, cy, rx, ry, { ...o, skew: (o.skew || 0) * s }); };
  const sides = (mat, z, y, rz, ry, o = {}) => { for (const neg of [false, true]) patch(mat, 'side', z, y, rz, ry, { ...o, neg }); };

  // --- podběhy (černý vnitřek) a lemy blatníků
  for (const z0 of wells) for (const s of [1, -1]) {
    const yb = gy + D.clear + 0.02, a0 = Math.asin(Math.max(-0.9, (yb - restY) / Rw)), N = 26, xi = hw - 0.42;
    const strip = (rows, mat) => {   // rows(k) → pole [x, r]
      const p = [], t = [], ix = []; let m = 0;
      for (let k = 0; k <= N; k++) { const a = a0 + (Math.PI - 2 * a0) * k / N, row = rows(a); m = row.length; for (const [x, r] of row) { p.push(s * x, restY + Math.sin(a) * r, z0 + Math.cos(a) * r); t.push(0, 0); } }
      for (let k = 0; k < N; k++) for (let j = 0; j < m - 1; j++) { const a = k * m + j, b = a + m; if (s > 0) ix.push(a, b, a + 1, a + 1, b, b + 1); else ix.push(a, a + 1, b, a + 1, b + 1, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals();
      K.add(g, mat);
    };
    const skin = (a, r) => { const x = B.side(z0 + Math.cos(a) * r, restY + Math.sin(a) * r); return isFinite(x) ? x : hw * 0.9; };
    strip(a => [[xi, 0.02], [xi, Rw], [skin(a, Rw + 0.03) + 0.01, Rw]], M.well);
    const fl = { hatch: 0.018, rally: 0.035, gt3: 0.03, hyper: 0.02, muscle: 0.02 }[style] ?? 0.025;
    const need = D.track + (0.24 + D.wheelR * 0.12) / 2 + 0.012;   // lem sahá aspoň nad vnější hranu pneumatiky
    const plastic = false;
    strip(a => { const x0 = skin(a, Rw + 0.03), x1 = skin(a, Rw + (plastic ? 0.07 : 0.1)), top = Math.max(0, Math.sin(a)), X = Math.max(x0 + fl, x0 + (need - x0) * top); return [[x0 - 0.02, Rw + 0.002], [X, Rw - 0.004], [X + 0.004, Rw + 0.012], ...(plastic ? [[Math.max(X - 0.004, x1 + 0.02), Rw + 0.06], [x1 + 0.014, Rw + 0.068], [x1 - 0.03, Rw + 0.07]] : [[x0 + (X - x0) * 0.75, Rw + 0.045], [x1 - 0.004, Rw + 0.1]])]; }, plastic ? M.black : M.paint);
  }

  // --- příď a záď podle typu
  const noseY = Y(prof(st.lower, 0.93)), clearY = gy + D.clear, tailY = Y(prof(st.lower, 0.05));
  const lamp = (x, y, rx, ry, o, parts) => {   // tmavé pouzdro a v něm světlomety
    pair(M.black, 'front', x, y, rx, ry, o);
    for (const [dx, dy, r1, r2, mat, n] of parts) pair(mat || M.head, 'front', x + dx * rx, y + dy * ry + dx * rx * (o.skew || 0), r1, r2, { n: n || 2, off: 0.015 });
  };
  const slats = (dir, y, rx, ry, k, mat) => { for (let i = 0; i < k; i++) patch(mat, dir, 0, y - ry + (i + 0.5) * 2 * ry / k, rx, 0.006, { n: 8, off: 0.016 }); };
  if (style === 'hatch') {
    lamp(hw * 0.7, noseY - 0.12, hw * 0.2, 0.062, { n: 3.4, skew: 0.12 }, [[-0.35, 0.05, 0.042, 0.042], [0.4, 0.05, 0.036, 0.036], [0, -0.78, hw * 0.16, 0.006, M.head, 6]]);
    patch(M.mesh, 'front', 0, noseY - 0.13, hw * 0.42, 0.035, { n: 5 }); patch(M.chrome, 'front', 0, noseY - 0.12, 0.045, 0.045, { n: 2, off: 0.018 });
    patch(M.mesh, 'front', 0, clearY + 0.17, hw * 0.55, 0.06, { n: 4, off: 0.012 });
    pair(M.head, 'front', hw * 0.72, clearY + 0.17, 0.04, 0.04, { n: 2, off: 0.014 });
    pair(M.black, 'rear', hw * 0.7, tailY - 0.18, 0.08, 0.13, { n: 3 }); pair(M.tail, 'rear', hw * 0.7, tailY - 0.15, 0.06, 0.06, { n: 3, off: 0.016 }); pair(M.orange, 'rear', hw * 0.7, tailY - 0.245, 0.055, 0.02, { n: 4, off: 0.016 });
  } else if (style === 'rally') {
    lamp(hw * 0.71, noseY - 0.12, hw * 0.2, 0.056, { n: 3.4, skew: 0.18 }, [[-0.4, 0, 0.038, 0.038], [0.3, 0, 0.034, 0.034], [0, -0.8, hw * 0.18, 0.007, M.head, 6]]);
    patch(M.mesh, 'front', 0, noseY - 0.16, hw * 0.4, 0.05, { n: 4 }); patch(M.mesh, 'front', 0, clearY + 0.19, hw * 0.62, 0.085, { n: 4, off: 0.012 });
    pair(M.black, 'rear', hw * 0.7, tailY - 0.1, 0.16, 0.06, { n: 3 }); pair(M.tail, 'rear', hw * 0.72, tailY - 0.1, 0.12, 0.018, { n: 6, off: 0.016 }); pair(M.tail, 'rear', hw * 0.7, tailY - 0.068, 0.1, 0.009, { n: 6, off: 0.016 }); pair(M.orange, 'rear', hw * 0.72, tailY - 0.14, 0.1, 0.01, { n: 6, off: 0.016 });
    pair(M.black, 'top', hw * 0.32, zAt(0.82), 0.14, 0.07, { n: 4, off: 0.006 });   // průduchy v kapotě
  } else if (style === 'gt3') {
    lamp(hw * 0.7, noseY - 0.1, hw * 0.21, 0.05, { n: 3, skew: 0.3 }, [[-0.45, 0, 0.032, 0.032], [0, 0.0, 0.032, 0.032], [0.45, 0, 0.032, 0.032], [0, -0.85, hw * 0.2, 0.007, M.head, 6]]);
    patch(M.mesh, 'front', 0, clearY + 0.2, hw * 0.52, 0.085, { n: 4 }); pair(M.mesh, 'front', hw * 0.76, clearY + 0.18, hw * 0.13, 0.075, { n: 4 });
    pair(M.mesh, 'top', hw * 0.3, zAt(0.83), 0.16, 0.16, { n: 5, off: 0.006 });
    for (let i = 0; i < 4; i++) pair(M.black, 'top', hw * 0.79, D.wbF - 0.12 + i * 0.08, 0.1, 0.018, { n: 6, off: 0.006 });   // žaluzie na blatnících
    patch(M.black, 'rear', 0, tailY - 0.1, hw * 0.86, 0.065, { n: 5 }); pair(M.tail, 'rear', hw * 0.66, tailY - 0.075, hw * 0.2, 0.012, { n: 6, off: 0.016 }); pair(M.tail, 'rear', hw * 0.66, tailY - 0.125, hw * 0.2, 0.012, { n: 6, off: 0.016 });
    sides(M.mesh, D.wbR + 0.62, Y(0.42), 0.09, 0.09, { n: 4, skew: 0.3 });
  } else if (style === 'hyper') {
    lamp(hw * 0.66, noseY - 0.06, hw * 0.26, 0.045, { n: 2.4, skew: 0.35 }, [[-0.3, 0.1, hw * 0.12, 0.012, M.head, 6], [0.3, 0.1, hw * 0.1, 0.012, M.head, 6], [0, -0.7, hw * 0.2, 0.006, M.accent2, 6]]);
    pair(M.mesh, 'front', hw * 0.58, clearY + 0.13, hw * 0.3, 0.065, { n: 3, skew: 0.15 }); patch(M.carbon, 'front', 0, clearY + 0.12, hw * 0.2, 0.07, { n: 4 });
    pair(M.black, 'top', hw * 0.36, zAt(0.87), 0.11, 0.2, { n: 3, off: 0.006 });
    patch(M.black, 'rear', 0, tailY - 0.13, hw * 0.8, 0.075, { n: 6, off: 0.022 }); patch(M.tail, 'rear', 0, tailY - 0.08, hw * 0.76, 0.011, { n: 10, off: 0.03 }); pair(M.tail, 'rear', hw * 0.7, tailY - 0.125, 0.03, 0.045, { n: 4, off: 0.03 }); patch(M.mesh, 'rear', 0, tailY - 0.145, hw * 0.5, 0.04, { n: 5, off: 0.028 });
    sides(M.black, D.wbR + 0.72, Y(0.44), 0.28, 0.12, { n: 2.6, skew: 0.25 }); sides(M.mesh, D.wbR + 0.66, Y(0.44), 0.18, 0.085, { n: 2.6, skew: 0.25, off: 0.014 });
    for (let i = 0; i < 6; i++) patch(M.black, 'top', 0, zAt(0.08) + i * 0.09, hw * 0.4 - i * 0.02, 0.022, { n: 8, off: 0.01 });   // žaluzie motoru
  } else if (style === 'muscle') {
    patch(M.black, 'front', 0, noseY - 0.17, hw * 0.86, 0.095, { n: 7 }); slats('front', noseY - 0.17, hw * 0.44, 0.08, 6, M.steelRim);
    for (const dx of [0.6, 0.77]) { pair(M.chrome, 'front', hw * dx, noseY - 0.17, 0.075, 0.075, { n: 2, off: 0.014 }); pair(M.head, 'front', hw * dx, noseY - 0.17, 0.058, 0.058, { n: 2, off: 0.022 }); }
    patch(M.accent2, 'front', 0, noseY - 0.17, 0.05, 0.03, { n: 3, off: 0.024 });
    pair(M.orange, 'front', hw * 0.7, clearY + 0.2, 0.09, 0.02, { n: 5, off: 0.012 });
    patch(M.black, 'rear', 0, tailY - 0.15, hw * 0.86, 0.075, { n: 7 }); for (const dx of [0.42, 0.58, 0.74]) pair(M.tail, 'rear', hw * dx, tailY - 0.15, hw * 0.065, 0.05, { n: 5, off: 0.016 });
    sides(M.black, D.wbF - 0.62, Y(0.42), 0.05, 0.05, { n: 5, skew: 0.3 });
  }
  if (style !== 'rally' && style !== 'muscle') pair(M.orange, 'front', hw * 0.86, clearY + 0.3, 0.02, 0.012, { n: 4, off: 0.01 });

  // --- společné drobnosti: kliky, zrcátka, stěrače, prahy, značky, výfuky
  const doorS = [c1 - 0.02, (c0 + c1) / 2].slice(0, ['muscle', 'gt3', 'hyper', 'coupe'].includes(style) ? 1 : 2);
  for (const v of doorS) { const z = zAt((v === doorS[0] ? (c0 + c1) / 2 : c0 + 0.05) + 0.045); sides(race ? M.black : M.chrome, z, Y(prof(st.lower, 0.45)) - 0.13, 0.075, 0.014, { n: 5, off: 0.02 }); }
  for (const s of [-1, 1]) {
    const mz = zAt(c1 - 0.06), my = Y(prof(st.lower, c1)) + 0.13, mx = hw * st.cabW + 0.13;
    K.strut(M.black, [s * hw * st.cabW * 0.86, my - 0.07, mz], [s * mx, my - 0.02, mz], 0.017);
    K.rbox(style === 'hyper' || style === 'gt3' ? M.carbon : M.paint, 0.19, 0.12, 0.1, s * mx, my, mz + 0.02, 0.04);
    K.rbox(M.chrome, 0.16, 0.09, 0.012, s * mx, my, mz - 0.034, 0.005);
    K.rbox(race ? M.carbon : M.black, 0.05, 0.07, D.wbF - D.wbR - 2 * Rw - 0.06, s * (hw - 0.02), clearY + 0.045, (D.wbF + D.wbR) / 2, 0.02);   // práh
    const wz = zAt(c1 - (c1 - c0) * 0.05), wz2 = zAt(c1 - (c1 - c0) * 0.13), a = [s * 0.08, C.top(s * 0.08, wz) + 0.012, wz], b = [s * 0.08 - 0.42, C.top(s * 0.08 - 0.42, wz2) + 0.012, wz2];
    if (isFinite(a[1]) && isFinite(b[1])) K.strut(M.black, a, b, 0.008);                                                                      // stěrač
  }
  const fz = B.front(0, clearY + 0.1), rz = B.rear(0, tailY - 0.24);
  K.plate((isFinite(fz) ? fz : hl) + (style === 'muscle' ? 0.12 : 0.02), clearY + (style === 'gt3' || style === 'hyper' ? 0.06 : 0.09), false);
  K.plate((isFinite(rz) ? rz : -hl) - 0.02, tailY - (style === 'muscle' ? 0.3 : style === 'hyper' ? 0.34 : 0.26), true);
  const pipe = (x, y, r, m = M.chrome) => {
    const z = Math.min(-hl + 0.1, (isFinite(B.rear(x, y)) ? B.rear(x, y) : -hl + 0.1));
    const g = new THREE.LatheGeometry([[r * 0.8, -0.1], [r * 0.82, 0.07], [r, 0.075], [r, -0.1]].map(([a, b]) => new THREE.Vector2(a, b)), 18).rotateX(-Math.PI / 2);
    K.add(g, m, x, y, z); const d = K.add(new THREE.CircleGeometry(r * 0.82, 14), M.black, x, y, z - 0.03); d.rotation.y = Math.PI;
  };
  K.rbox(M.black, hw * 1.5, 0.12, 0.2, 0, clearY + 0.06, -hl + 0.2, 0.04);

  // --- doplňky podle typu
  const deckY = Y(prof(st.lower, 0.06));
  if (style === 'gt3') {
    // závoďák GT3: přední spoiler, křidélka, difuzor, velké křídlo na labutích krcích, sání na střeše
    K.rbox(M.carbon, hw * 2.02, 0.025, 0.34, 0, clearY + 0.0, hl - 0.1, 0.01);
    for (const s of [-1, 1]) {
      for (const k of [0, 1]) { const fin = K.box(M.carbon, 0.13, 0.012, 0.22, s * (hw * 0.9 + 0.03), clearY + 0.14 + k * 0.11, hl - 0.34 - k * 0.04); fin.rotation.set(0.3, s * 0.3, 0); }
      K.strut(M.chrome, [s * hw * 0.45, clearY + 0.01, hl + 0.02], [s * hw * 0.42, clearY + 0.17, hl - 0.12], 0.007);
    }
    K.box(M.carbon, hw * 1.5, 0.02, 0.5, 0, clearY + 0.06, -hl + 0.15).rotation.x = 0.22;
    for (let i = -3; i <= 3; i++) K.box(M.carbon, 0.014, 0.15, 0.42, i * 0.2, clearY + 0.08, -hl + 0.13);
    const wy = deckY + 0.38, wz = -hl + 0.2;
    const wing = (w, y, z, ch, th, rx, m) => { const g = new THREE.CylinderGeometry(1, 1, w, 20, 1).rotateZ(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getZ(i); p.setXYZ(i, p.getX(i), p.getY(i) * th * (0.55 + 0.45 * u) - 0.25 * th * (1 - u * u), u * ch / 2); } g.computeVertexNormals(); const o = K.add(g, m, 0, y, z); o.rotation.x = rx; return o; };
    wing(hw * 1.88, wy, wz, 0.36, 0.028, 0.1, M.carbon); wing(hw * 1.88, wy + 0.075, wz - 0.19, 0.15, 0.016, 0.45, M.accent2);
    for (const s of [-1, 1]) {
      K.rbox(M.carbon, 0.018, 0.26, 0.5, s * hw * 0.945, wy + 0.0, wz - 0.06, 0.008);
      K.strut(M.carbon, [s * hw * 0.4, deckY - 0.03, wz + 0.4], [s * hw * 0.4, wy + 0.1, wz + 0.2], 0.018); K.strut(M.carbon, [s * hw * 0.4, wy + 0.1, wz + 0.2], [s * hw * 0.4, wy + 0.03, wz + 0.02], 0.018);
      pipe(s * 0.16, clearY + 0.22, 0.05);
    }
    K.rbox(M.carbon, 0.34, 0.1, 0.5, 0, Y(1.0) + 0.02, zAt(0.52), 0.045); K.rbox(M.black, 0.28, 0.06, 0.02, 0, Y(1.0) + 0.025, zAt(0.52) + 0.25, 0.01);
    K.strut(M.black, [0.3, Y(0.98), zAt(0.42)], [0.3, Y(0.98) + 0.32, zAt(0.4)], 0.004);
    K.add(new THREE.TorusGeometry(0.035, 0.009, 6, 16), M.accent2, hw * 0.35, clearY + 0.1, hl - 0.01);
  } else if (style === 'hyper') {
    const wy = deckY + 0.24, wz = -hl + 0.26;
    K.rbox(M.carbon, hw * 1.72, 0.035, 0.3, 0, wy, wz, 0.014).rotation.x = 0.1;
    for (const s of [-1, 1]) {
      K.strut(M.carbon, [s * hw * 0.5, deckY - 0.04, wz + 0.12], [s * hw * 0.5, wy, wz], 0.025);
      K.rbox(M.accent2, 0.02, 0.1, 0.3, s * hw * 0.86, wy + 0.02, wz, 0.008);
      K.rbox(M.carbon, 0.03, 0.05, 1.1, s * (hw + 0.01), clearY + 0.03, 0, 0.012);
    }
    K.rbox(M.carbon, hw * 1.86, 0.025, 0.26, 0, clearY + 0.0, hl - 0.12, 0.01);
    for (let i = -2; i <= 2; i++) K.box(M.carbon, 0.016, 0.16, 0.4, i * 0.26, clearY + 0.09, -hl + 0.16);
    pipe(0.07, tailY - 0.2, 0.05); pipe(-0.07, tailY - 0.2, 0.05);
    K.rbox(M.black, 0.03, 0.07, 0.22, 0, Y(1.0) + 0.0, zAt(0.47), 0.014);   // žraločí ploutev antény
  } else if (style === 'rally') {
    // zadní křídlo na sloupcích, přídavná světla v rámu, lapače nečistot, střešní sání
    const wz = zAt(c0 + 0.0), wy = Y(1.0) + 0.06;
    K.rbox(M.trim, hw * 1.55, 0.035, 0.28, 0, wy, wz, 0.014).rotation.x = 0.12;
    for (const s of [-1, 1]) { K.rbox(M.accent2, 0.02, 0.16, 0.32, s * hw * 0.78, wy - 0.02, wz, 0.008); K.strut(M.black, [s * 0.35, Y(0.9), wz + 0.12], [s * 0.35, wy, wz + 0.03], 0.016); K.box(M.accent2, 0.28, 0.26, 0.012, s * hw * 0.8, clearY + 0.02, D.wbR - Rw - 0.05); K.box(M.accent2, 0.26, 0.24, 0.012, s * hw * 0.8, clearY + 0.02, D.wbF - Rw - 0.05); }
    const lz = zAt(0.925), ly = Y(prof(st.lower, 0.925)) + 0.1;
    K.rbox(M.black, 1.12, 0.05, 0.08, 0, ly - 0.1, lz - 0.03, 0.02);
    for (let i = -1.5; i <= 1.5; i++) { K.cylZ(M.black, 0.105, 0.1, i * 0.27, ly, lz, 20); K.cylZ(M.chrome, 0.098, 0.02, i * 0.27, ly, lz + 0.046, 20); K.cylZ(M.head, 0.085, 0.02, i * 0.27, ly, lz + 0.054, 20); }
    K.rbox(M.black, 0.36, 0.09, 0.32, 0, Y(1.0) + 0.02, zAt(0.52), 0.035); K.rbox(M.mesh, 0.28, 0.05, 0.01, 0, Y(1.0) + 0.03, zAt(0.52) + 0.16, 0.004);
    K.strut(M.black, [0, Y(1.0), zAt(0.3)], [0, Y(1.0) + 0.35, zAt(0.26)], 0.005);
    K.rbox(M.black, hw * 1.7, 0.03, 0.2, 0, clearY + 0.01, hl - 0.12, 0.012);
    K.add(new THREE.TorusGeometry(0.035, 0.009, 6, 16), M.accent2, hw * 0.4, clearY + 0.12, hl + 0.0); K.add(new THREE.TorusGeometry(0.035, 0.009, 6, 16), M.accent2, hw * 0.4, clearY + 0.16, -hl - 0.0);
    pipe(-hw * 0.5, clearY + 0.1, 0.055);
  } else if (style === 'muscle') {
    // sání skrz kapotu, chromované nárazníky, zadní spoiler, dvojité výfuky, kolíky kapoty
    const sy = Y(prof(st.lower, 0.8));
    K.rbox(M.black, 0.6, 0.12, 0.85, 0, sy + 0.03, zAt(0.785), 0.05); K.rbox(M.mesh, 0.5, 0.055, 0.015, 0, sy + 0.05, zAt(0.785) + 0.425, 0.006);
    for (const [y, z] of [[clearY + 0.14, B.front(0, clearY + 0.14)], [clearY + 0.18, B.rear(0, clearY + 0.18)]]) {
      const dir = z > 0 ? 1 : -1; K.rbox(M.chrome, hw * 1.7, 0.09, 0.09, 0, y, z + dir * 0.03, 0.035);
      for (const s of [-1, 1]) { const c = K.rbox(M.chrome, 0.05, 0.09, 0.3, s * hw * 0.9, y, z - dir * 0.09, 0.022); c.rotation.y = s * dir * -0.25; K.rbox(M.chrome, 0.05, 0.14, 0.05, s * hw * 0.36, y + 0.01, z + dir * 0.07, 0.02); }
    }
    K.rbox(M.black, hw * 1.6, 0.035, 0.18, 0, deckY + 0.05, -hl + 0.24, 0.014); for (const s of [-1, 1]) K.rbox(M.black, 0.05, 0.08, 0.16, s * hw * 0.74, deckY + 0.01, -hl + 0.25, 0.02);
    for (const s of [-1, 1]) { pipe(s * hw * 0.55, clearY + 0.03, 0.045); pipe(s * hw * 0.55 - s * 0.1, clearY + 0.03, 0.045); K.cylZ(M.chrome, 0.018, 0.02, s * hw * 0.45, Y(prof(st.lower, 0.93)), zAt(0.925), 10).rotation.x = Math.PI / 2; }
  } else if (style === 'hatch') {
    // střešní nosič s příčníky, zadní spoiler, zadní stěrač, anténa
    for (const s of [-1, 1]) { K.strut(M.chrome, [s * hw * 0.52, Y(1.0) + 0.05, zAt(0.18)], [s * hw * 0.52, Y(1.0) + 0.05, zAt(0.56)], 0.014); for (const q of [0.2, 0.37, 0.54]) K.strut(M.black, [s * hw * 0.52, Y(0.97), zAt(q)], [s * hw * 0.52, Y(1.0) + 0.05, zAt(q)], 0.012); }
    for (const q of [0.27, 0.47]) K.rbox(M.black, hw * 1.06, 0.018, 0.05, 0, Y(1.0) + 0.06, zAt(q), 0.008);
    K.rbox(M.paint, hw * 1.3, 0.035, 0.2, 0, Y(0.975), zAt(c0 + 0.05), 0.016);
    K.strut(M.black, [0, Y(0.99), zAt(0.58)], [0, Y(0.99) + 0.28, zAt(0.52)], 0.005);
    K.rbox(M.black, hw * 1.5, 0.08, 0.06, 0, clearY + 0.07, hl - 0.04, 0.025);
    pipe(hw * 0.45, clearY + 0.03, 0.035);
  }
  return { wheels: { type: 'road', rimMat: style === 'rally' ? new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 0.4, roughness: 0.4 }) : style === 'gt3' || style === 'hyper' ? new THREE.MeshStandardMaterial({ color: style === 'gt3' ? 0x3a3d42 : 0x8d8f98, metalness: 0.85, roughness: 0.3 }) : style === 'hatch' ? M.steelRim : null }, hood: { y: Y(prof(st.lower, c1)) + 0.34, z: zAt(c1) + 0.02 } };
}

// ---------------------------------------------------------------- formule
// společné míry formule pro model i pohled z kokpitu (y0 = spodek auta, hl = půlka délky): oči jezdce, zrcátka, obruba kokpitu
export function formulaPlan(y0, hl) {
  const ny = z => y0 + 0.62 - 0.33 * (z + 0.7) / (hl + 0.4), z0 = -0.5, z1 = 0.5, ry = y0 + 0.605;   // ny = hřbet nosu
  const rim = Array.from({ length: 28 }, (_, i) => {
    const a = i / 28 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), z = THREE.MathUtils.lerp(z0, z1, (Math.sign(c) * Math.abs(c) ** 0.75 + 1) / 2);
    return new THREE.Vector3(0.262 * Math.sign(s) * Math.abs(s) ** 0.62 * THREE.MathUtils.lerp(1.02, 0.86, Math.max(0, z / z1)), z > 0.05 ? THREE.MathUtils.lerp(ry, ny(z1) + 0.012, (z - 0.05) / (z1 - 0.05)) : ry, z);
  });
  return { ny, rim, ry, zF: z1, eye: [0, y0 + 0.82, -0.1], mirror: s => [s * 0.5, y0 + 0.685, 0.68], mw: 0.195, mh: 0.072 };
}
function formulaBody(K) {
  const { D, M, gy, hl } = K;
  const y0 = gy + D.clear, F = formulaPlan(y0, hl);
  // monokok od kokpitu po špičku nosu
  const nose = loft(t => {
    const z = -0.7 + t * (hl - 0.3 + 0.7);
    const w = 0.42 - t * 0.3, top = y0 + 0.62 - t * 0.33, bot = y0 + 0.12 + t * 0.06;
    return { z, w: t > 0.97 ? w * (1 - (t - 0.97) * 25) : w, yb: bot, yt: top };
  }, 30, 28, 3, 0.2);
  K.add(nose, M.paint);
  // pruh po hřbetu nosu
  K.add(loft(t => { const z = 0.6 + t * (hl - 0.62 - 0.6); return { z, w: 0.06 - 0.025 * t, yb: F.ny(z) - 0.03, yt: F.ny(z) + 0.004 }; }, 14, 16, 5), M.accent);
  // kryt motoru se sáním nad hlavou pilota
  const eng = loft(t => {
    const z = -hl + 0.55 + t * (hl - 0.55 - 0.45);
    const air = Math.exp(-(((t - 0.96) / 0.1) ** 2));
    return { z, w: 0.18 + t * 0.26, yb: y0 + 0.12, yt: y0 + 0.42 + t * 0.2 + air * 0.28 };
  }, 30, 28, 3.2, 0.35);
  K.add(eng, M.paint);
  K.box(M.accent, 0.02, 0.3, 1.4, 0, y0 + 0.62, -hl + 1.45);             // žraločí ploutev
  K.ell(M.black, 0.13, 0.055, 0.03, 0, y0 + 0.815, -0.445);              // sání
  // bočnice (sidepody)
  for (const s of [-1, 1]) {
    const pod = loft(t => {
      const z = -1.15 + t * 1.8, e = env(t, 3);
      return { z, w: 0.26 * Math.pow(e, 0.5) * (0.6 + 0.4 * t), yb: y0 + 0.14, yt: y0 + 0.3 + 0.25 * Math.pow(e, 0.4) * t };
    }, 20, 20, 3, 0.1);
    pod.translate(s * 0.58, 0, 0);
    K.add(pod, M.paint);
    // zrcátko natočené k očím jezdce, na dvou vzpěrách
    const [mx, my, mz] = F.mirror(s), sh = K.rbox(M.paint, F.mw + 0.022, F.mh + 0.02, 0.06, mx, my, mz, 0.028);
    sh.lookAt(...F.eye); sh.translateZ(-0.03);
    K.strut(M.carbon, [mx - s * 0.05, my - 0.03, mz + 0.03], [s * 0.26, F.ny(0.62) - 0.03, 0.6], 0.008); K.strut(M.carbon, [mx + s * 0.04, my - 0.03, mz + 0.03], [s * 0.57, y0 + 0.5, 0.56], 0.008);
  }
  // podlaha
  K.rbox(M.carbon, 1.5, 0.04, 2.9, 0, y0 + 0.08, -0.35, 0.015);
  // otevřený kokpit s obrubou a pilot
  K.ell(M.black, 0.235, 0.035, 0.46, 0, y0 + 0.585, 0).rotation.x = 0.09;
  K.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(F.rim, true), 56, 0.02, 8, true), M.black);
  K.ell(M.accent2, 0.13, 0.135, 0.15, 0, y0 + 0.78, -0.17);               // helma
  K.ell(M.black, 0.1, 0.036, 0.05, 0, F.eye[1] - 0.005, -0.055);          // hledí
  K.ell(M.paint, 0.2, 0.08, 0.12, 0, y0 + 0.62, -0.17);                   // ramena
  // přední křídlo
  const fz = hl - 0.3;
  // přední křídlo ze čtyř zakřivených lamel, prohnuté od nosu ke krajům
  const blade = (w, y, z, ch, th, tilt, m, arc = 0) => {
    const g = new THREE.CylinderGeometry(1, 1, w, 20, 16).rotateZ(Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getZ(i), q = Math.abs(p.getX(i)) / (w / 2), yy = p.getY(i) * th * (0.55 + 0.45 * u) - 0.2 * th * (1 - u * u); p.setXYZ(i, p.getX(i), yy + arc * (1 - q) ** 2 + u * ch / 2 * -Math.sin(tilt), u * ch / 2 * Math.cos(tilt) - q * q * 0.1); }
    g.computeVertexNormals(); return K.add(g, m, 0, y, z);
  };
  blade(1.88, y0 + 0.05, fz + 0.12, 0.26, 0.022, 0.03, M.carbon, 0.05);
  blade(1.88, y0 + 0.085, fz - 0.04, 0.2, 0.016, 0.12, M.accent, 0.05);
  blade(1.86, y0 + 0.118, fz - 0.18, 0.17, 0.013, 0.2, M.paint, 0.045);
  blade(1.84, y0 + 0.155, fz - 0.3, 0.14, 0.011, 0.26, M.accent, 0.03);
  for (const s of [-1, 1]) {
    K.rbox(M.paint, 0.022, 0.2, 0.5, s * 0.945, y0 + 0.13, fz - 0.14, 0.01); K.rbox(M.carbon, 0.1, 0.015, 0.4, s * 0.98, y0 + 0.04, fz - 0.14, 0.006);
    K.strut(M.carbon, [s * 0.12, y0 + 0.08, fz + 0.05], [s * 0.08, y0 + 0.26, fz + 0.1], 0.02);
  }
  K.ell(M.paint, 0.115, 0.075, 0.16, 0, y0 + 0.235, hl - 0.34); K.cylZ(M.black, 0.018, 0.04, 0, y0 + 0.235, hl - 0.18, 10);   // špička nosu
  // pruhy na nose, kamera a anténa, bargeboardy, podlaha s hranou, deflektory
  K.rbox(M.black, 0.2, 0.045, 0.07, 0, y0 + 0.965, -0.52, 0.02); K.box(M.accent2, 0.05, 0.03, 0.08, 0, y0 + 0.985, -0.52); K.strut(M.black, [0, y0 + 0.86, -0.52], [0, y0 + 0.96, -0.52], 0.014); K.strut(M.black, [0, F.ny(1.0) - 0.01, 1.0], [0, F.ny(1.0) + 0.085, 0.985], 0.0035);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const b = K.rbox(i % 2 ? M.accent : M.carbon, 0.012, 0.3 - i * 0.03, 0.2, s * (0.42 + i * 0.09), y0 + 0.24, 0.98 - i * 0.07, 0.005); b.rotation.y = s * 0.35; }
    K.rbox(M.carbon, 0.02, 0.06, 1.5, s * 0.78, y0 + 0.12, -0.45, 0.008);
    for (let i = 0; i < 5; i++) K.box(M.black, 0.12, 0.014, 0.03, s * 0.58, y0 + 0.448 - i * 0.0125, -0.05 - i * 0.09);       // žaluzie sidepodů
    K.rbox(M.black, 0.32, 0.19, 0.03, s * 0.58, y0 + 0.4, 0.655, 0.05); K.rbox(M.accent2, 0.3, 0.014, 0.02, s * 0.58, y0 + 0.497, 0.668, 0.006);
  }
  // zadní křídlo
  const rz = -hl + 0.2, ry = y0 + 0.86;
  blade(1.06, ry - 0.02, rz + 0.02, 0.34, 0.026, 0.12, M.carbon); blade(1.06, ry + 0.09, rz - 0.15, 0.2, 0.016, 0.6, M.accent);     // hlavní plocha a klapka DRS
  blade(1.0, ry - 0.36, rz - 0.02, 0.2, 0.016, 0.25, M.carbon); K.cylZ(M.black, 0.02, 0.2, 0, ry + 0.13, rz - 0.08, 10);
  for (const s of [-1, 1]) {
    K.rbox(M.paint, 0.022, 0.46, 0.56, s * 0.54, ry - 0.04, rz - 0.02, 0.01); K.rbox(M.accent2, 0.026, 0.05, 0.56, s * 0.54, ry + 0.14, rz - 0.02, 0.01);
    for (let i = 0; i < 4; i++) K.box(M.black, 0.026, 0.012, 0.22, s * 0.54, ry + 0.06 - i * 0.035, rz + 0.12);
    K.strut(M.carbon, [s * 0.52, ry - 0.24, rz + 0.05], [s * 0.42, y0 + 0.12, rz + 0.12], 0.016);
  }
  for (let i = -3; i <= 3; i++) K.box(M.carbon, 0.012, 0.16, 0.42, i * 0.14, y0 + 0.13, -hl + 0.22);
  { const p = K.cylZ(M.chrome, 0.055, 0.2, 0, y0 + 0.44, -hl + 0.42, 16); void p; K.cylZ(M.black, 0.045, 0.01, 0, y0 + 0.44, -hl + 0.315, 14); }
  K.strut(M.carbon, [0, y0 + 0.45, rz + 0.35], [0, ry, rz + 0.05], 0.03);
  K.rbox(M.carbon, 0.9, 0.18, 0.4, 0, y0 + 0.14, -hl + 0.3, 0.03);      // difuzor
  K.brakeLights.push(K.box(M.tail, 0.14, 0.06, 0.03, 0, y0 + 0.32, -hl + 0.1));
  // zavěšení (ramena ke kolům)
  const restY = D.mountY - (D.rest - D.sag);
  // vnitřní konce jsou zapuštěné v nosu, resp. v krytu motoru, vnější v těhlici uvnitř ráfku
  const engTop = z => y0 + 0.42 + 0.2 * (z + hl - 0.55) / (hl - 1);
  for (const front of [true, false]) for (const s of [-1, 1]) {
    const z = front ? D.wbF : D.wbR, wx = s * (D.track - 0.12), up = q => (front ? F.ny(q) : engTop(q)) - (front ? 0.075 : 0.11);
    for (const d of [-0.22, 0.22]) {
      K.strut(M.carbon, [s * 0.07, y0 + (front ? 0.21 : 0.2), z + d], [wx, restY - 0.08, z], 0.016);
      K.strut(M.carbon, [s * 0.05, up(z + d), z + d], [wx, restY + 0.12, z], 0.016);
    }
    K.strut(M.carbon, [s * 0.05, up(z + 0.1) - 0.02, z + 0.1], [wx, restY - 0.05, z + 0.03], 0.011);                // táhlo tlumiče
    if (front) K.strut(M.carbon, [s * 0.05, up(z + 0.3) - 0.03, z + 0.3], [wx, restY + 0.03, z + 0.11], 0.01);        // tyč řízení
    K.rbox(M.carbon, 0.07, 0.26, 0.11, wx, restY + 0.02, z, 0.02);                                                     // těhlice
  }
  return { wheels: { type: 'formula', wFront: 0.36, wRear: 0.44, rimMat: M.carbon }, arches: false };
}

// ---------------------------------------------------------------- džíp
function jeepBody(K) {
  const { D, M, gy, hl, hw } = K;
  const y0 = gy + D.clear;
  const beltY = y0 + 0.78, hoodY = beltY - 0.02;
  const wz = hl - 1.55;                    // čelní sklo
  // vana karoserie a kapota
  K.rbox(M.paint, hw * 1.72, beltY - y0 - 0.05, D.len - 1.3, 0, (beltY + y0 + 0.05) / 2, -0.62, 0.08);
  K.rbox(M.paint, hw * 1.6, 0.5, 1.5, 0, hoodY - 0.23, hl - 0.8, 0.07);
  // maska se svislými průduchy a kulatými světly
  K.rbox(M.paint, hw * 1.62, 0.62, 0.12, 0, hoodY - 0.28, hl - 0.07, 0.03);
  for (let i = -3; i <= 3; i++) K.rbox(M.black, 0.07, 0.36, 0.04, i * 0.13, hoodY - 0.26, hl - 0.005, 0.02);
  for (const s of [-1, 1]) {
    K.cylZ(M.chrome, 0.13, 0.05, s * hw * 0.62, hoodY - 0.24, hl - 0.01, 22);
    K.cylZ(M.head, 0.105, 0.06, s * hw * 0.62, hoodY - 0.24, hl - 0.0, 22);
    K.ell(M.orange, 0.05, 0.03, 0.02, s * hw * 0.45, hoodY - 0.46, hl - 0.01);
  }
  // čelní sklo v rámu (sklopné jako u džípu)
  const wh = gy + D.height - 0.08 - hoodY;   // rám sahá až ke střeše
  K.rbox(M.paint, hw * 1.64, 0.08, 0.09, 0, hoodY + wh, wz - 0.14, 0.02);
  for (const s of [-1, 1]) {
    K.box(M.paint, 0.07, wh, 0.07, s * hw * 0.78, hoodY + wh / 2, wz - 0.07).rotation.x = -0.12;
    K.strut(M.black, [s * 0.1, hoodY + 0.03, wz - 0.01], [s * 0.1 - 0.4, hoodY + 0.12, wz - 0.03], 0.009);   // stěrače
  }
  const ws = K.add(new THREE.PlaneGeometry(hw * 1.5, wh - 0.05), M.glass, 0, hoodY + wh / 2, wz - 0.07);
  ws.rotation.x = -0.12;
  // tvrdá střecha s okny
  const roofZ0 = wz - 0.15, roofZ1 = -hl + 0.1, rl = roofZ0 - roofZ1;
  K.rbox(M.accent, hw * 1.72, 0.08, rl, 0, gy + D.height - 0.04, (roofZ0 + roofZ1) / 2, 0.04);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[roofZ0 - 0.05, roofZ0 - 1.0], [roofZ0 - 1.12, roofZ1 + 0.15]]) {
      const win = K.add(new THREE.PlaneGeometry(z0 - z1, 0.46), M.glass, s * hw * 0.865, beltY + 0.3, (z0 + z1) / 2);
      win.rotation.y = s * Math.PI / 2;
    }
    for (const z of [roofZ0 - 0.02, roofZ0 - 1.06, roofZ1 + 0.08]) K.box(M.accent, 0.08, gy + D.height - 0.06 - beltY, 0.08, s * hw * 0.83, (beltY + gy + D.height - 0.06) / 2, z);
  }
  K.box(M.accent, hw * 1.72, gy + D.height - 0.06 - beltY, 0.06, 0, (beltY + gy + D.height - 0.06) / 2, roofZ1 + 0.05);
  K.add(new THREE.PlaneGeometry(hw * 1.3, 0.42), M.glass, 0, beltY + 0.32, roofZ1 + 0.02).rotation.y = Math.PI;
  // blatníky (ploché, černé), nášlapy, nárazníky, spáry dveří
  for (const s of [-1, 1]) {
    for (const z of [D.wbF, D.wbR]) {
      // lichoběžníkový blatník: vodorovná střecha a šikmé boky, pod ním tmavý podběh s lemem
      const R = D.wheelR, y = D.mountY - (D.rest - D.sag), fx = s * (hw - 0.02), fw = 0.27, t = R + 0.1, h = R * 0.62;
      K.rbox(M.black, fw, 0.05, h * 2 + 0.04, fx, y + t, z, 0.02);
      for (const q of [-1, 1]) {
        const len = Math.hypot(t - h, t * 0.98), b = K.rbox(M.black, fw, 0.05, len, fx, y + t * 0.52, z + q * (h + (t - h) / 2 + 0.015), 0.02);
        b.rotation.x = q * Math.atan2(t * 0.98, t - h);
      }
      const well = K.add(new THREE.CircleGeometry(R + 0.075, 32), M.well, s * hw * 0.864, y, z); well.rotation.y = s * Math.PI / 2;
      for (let k = -1; k <= 1; k++) K.cylX(M.steelRim, 0.012, 0.01, fx + s * fw / 2, y + t, z + k * h * 0.7, 6);
    }
    // trubkový nášlap, panty a klika dveří, přezky kapoty, prolis boku
    const zf = D.wbF - D.wheelR - 0.2, zr = D.wbR + D.wheelR + 0.2;
    K.strut(M.black, [s * (hw - 0.02), y0 + 0.0, zf], [s * (hw - 0.02), y0 + 0.0, zr], 0.035);
    for (const z of [zf, (zf + zr) / 2, zr]) K.strut(M.black, [s * hw * 0.7, y0 + 0.08, z], [s * (hw - 0.02), y0 + 0.0, z], 0.022);
    for (const z of [wz - 0.16, wz - 1.14]) for (const y of [beltY - 0.12, y0 + 0.2]) K.rbox(M.black, 0.03, 0.05, 0.1, s * hw * 0.87, y, z, 0.01);
    for (const z of [wz + 0.22, hl - 0.32]) K.rbox(M.black, 0.035, 0.12, 0.045, s * hw * 0.81, hoodY - 0.04, z, 0.012);
    K.rbox(M.paint, 0.03, 0.05, D.len - 1.75, s * hw * 0.86, beltY - 0.05, -0.62, 0.014);
    // střešní nosič: podélníky a sloupky
    K.strut(M.black, [s * hw * 0.74, gy + D.height + 0.1, roofZ0 - 0.1], [s * hw * 0.74, gy + D.height + 0.1, roofZ1 + 0.1], 0.018);
    for (const q of [0.06, 0.36, 0.66, 0.94]) K.strut(M.black, [s * hw * 0.74, gy + D.height - 0.02, roofZ0 - rl * q], [s * hw * 0.74, gy + D.height + 0.1, roofZ0 - rl * q], 0.012);
    // rám před maskou (bullbar), přídavná světla, tažná oka
    K.strut(M.black, [s * hw * 0.5, y0 + 0.1, hl + 0.1], [s * hw * 0.42, hoodY - 0.05, hl + 0.12], 0.028);
    K.cylZ(M.black, 0.075, 0.07, s * 0.26, hoodY - 0.02, hl + 0.13, 18); K.cylZ(M.head, 0.06, 0.012, s * 0.26, hoodY - 0.02, hl + 0.168, 18);
    K.add(new THREE.TorusGeometry(0.045, 0.014, 6, 14), M.caliperRed, s * hw * 0.55, y0 - 0.0, hl + 0.14);
    // sedačky
    K.rbox(M.black, 0.42, 0.55, 0.12, s * 0.36, beltY + 0.12, wz - 1.05, 0.05); K.rbox(M.black, 0.24, 0.16, 0.08, s * 0.36, beltY + 0.48, wz - 1.07, 0.03);
    for (const z of [wz - 0.12, wz - 1.1, -hl + 0.62]) K.box(M.black, 0.01, beltY - y0 - 0.15, 0.015, s * hw * 0.865, (beltY + y0) / 2, z);
    K.box(M.chrome, 0.02, 0.03, 0.14, s * hw * 0.87, beltY - 0.12, wz - 0.95);
    K.box(M.black, 0.02, 0.03, 0.14, s * hw * 0.87, beltY - 0.1, wz - 0.25);
    K.brakeLights.push(K.box(M.tail, 0.06, 0.24, 0.1, s * hw * 0.82, beltY - 0.25, -hl + 0.02));
    K.rbox(M.black, 0.08, 0.1, 0.16, s * (hw * 0.8 + 0.12), hoodY + 0.4, wz - 0.1, 0.03);   // zrcátko
  }
  K.rbox(M.black, hw * 2.02, 0.2, 0.22, 0, y0 + 0.08, hl + 0.03, 0.04);
  K.rbox(M.black, hw * 1.9, 0.18, 0.2, 0, y0 + 0.06, -hl + 0.02, 0.04);
  for (const s of [-1, 1]) K.box(M.orange, 0.12, 0.05, 0.05, s * hw * 0.75, y0 + 0.08, hl + 0.14);
  K.cylX(M.steelRim, 0.08, 0.5, 0, y0 + 0.08, hl + 0.17, 14);             // naviják
  K.plate(hl + 0.145, y0 + 0.2, false);
  K.plate(-hl - 0.09, y0 + 0.22, true);
  for (let i = 0; i < 6; i++) K.strut(M.black, [-hw * 0.74, gy + D.height + 0.1, roofZ0 - 0.1 - (rl - 0.2) * i / 5], [hw * 0.74, gy + D.height + 0.1, roofZ0 - 0.1 - (rl - 0.2) * i / 5], 0.012);
  for (let i = -1.5; i <= 1.5; i++) { K.cylZ(M.black, 0.07, 0.07, i * 0.3, gy + D.height + 0.17, roofZ0 - 0.1, 16); K.cylZ(M.head, 0.057, 0.012, i * 0.3, gy + D.height + 0.17, roofZ0 - 0.063, 16); }
  K.strut(M.black, [-hw * 0.42, hoodY - 0.05, hl + 0.12], [hw * 0.42, hoodY - 0.05, hl + 0.12], 0.028);
  K.rbox(M.accent, 0.5, 0.16, 0.7, 0.2, gy + D.height + 0.2, roofZ1 + 0.6, 0.05); K.rbox(M.caliperRed, 0.2, 0.34, 0.4, -0.45, gy + D.height + 0.28, roofZ1 + 0.55, 0.04);   // bedna a kanystr
  // šnorchl podél pravého sloupku, prolis kapoty, volant
  K.strut(M.black, [-hw * 0.84, hoodY - 0.1, wz + 0.3], [-hw * 0.86, hoodY + 0.02, wz + 0.02], 0.04); K.strut(M.black, [-hw * 0.86, hoodY + 0.02, wz + 0.02], [-hw * 0.86, gy + D.height + 0.02, wz - 0.12], 0.035); K.rbox(M.black, 0.1, 0.12, 0.14, -hw * 0.86, gy + D.height + 0.06, wz - 0.1, 0.03);
  K.rbox(M.paint, hw * 0.8, 0.04, 1.25, 0, hoodY + 0.02, hl - 0.82, 0.018);
  const wheel = K.add(new THREE.TorusGeometry(0.18, 0.018, 6, 20), M.black, 0.36, beltY + 0.12, wz - 0.42); wheel.rotation.x = -0.5;
  // rezerva na zadních dveřích
  const spare = new THREE.Group();
  spare.add(new THREE.Mesh(tireGeometry(D.wheelR, 0.3, true), M.rubber));
  const disc = new THREE.CylinderGeometry(D.wheelR * 0.58, D.wheelR * 0.58, 0.3, 20); disc.rotateZ(Math.PI / 2);
  spare.add(new THREE.Mesh(disc, M.steelRim));
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, beltY + 0.02, -hl - 0.2);
  K.root.add(spare);
  return { wheels: { type: 'offroad', wFront: 0.34, wRear: 0.34 }, arches: false, hood: { y: hoodY + 0.4, z: wz + 0.05 } };
}

export function buildCarModel(spec, opts = {}) {
  const D = carDims(spec), L = spec.look;
  const root = new THREE.Group();
  const K = makeKit(spec, D, root);
  const body = L.style === 'formula' ? formulaBody(K) : L.style === 'jeep' ? jeepBody(K) : loftBody(K);
  const wheels = makeWheels(K, body.wheels);
  const mats = Object.values(K.M).filter(Boolean);
  if (body.wheels.rimMat && !mats.includes(body.wheels.rimMat)) mats.push(body.wheels.rimMat);
  mergeParts(root, new Set(wheels.map(w => w.steerG)));
  for (const w of wheels) mergeParts(w.spin, new Set());
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = !opts.ghost; o.receiveShadow = !opts.ghost;
    if (opts.ghost) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.32; o.material.depthWrite = false; }
  });
  // kola a pneumatiky se nemačkají
  const noDent = new Set();
  for (const w of wheels) w.steerG.traverse(o => { if (o.isMesh) noDent.add(o); });
  const headMat = K.M.head, tailMat = K.M.tail;
  let blob = null;
  if (!opts.ghost && !opts.thumb) {
    const bm = new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false });
    mats.push(bm);
    blob = new THREE.Mesh(new THREE.PlaneGeometry(D.width * 1.42, D.len * 1.22).rotateX(-Math.PI / 2), bm);
    blob.renderOrder = 2; blob.userData.blob = true; noDent.add(blob); root.add(blob);
  }
  let tailBroken = false;
  const _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _p = new THREE.Vector3(), _c = new THREE.Vector3();

  let burnt = false;
  return {
    root, wheels, mats: K.M, hood: body.hood || null,
    update(state) {
      for (let i = 0; i < 4; i++) {
        const w = wheels[i], s = state.wheels[i];
        w.steerG.position.y = D.mountY - (D.rest - s.comp);
        w.steerG.rotation.y = i < 2 ? state.steer : 0;
        w.spin.rotation.x = s.spin;
      }
      const b = state.braking > 0.1;
      tailMat.emissiveIntensity = tailBroken ? 0 : b ? 6 : 0.6;
      if (blob) {   // leží na vozovce (podle stlačení pružin), ve skoku zmizí
        const s = state.wheels, avg = (s[0].comp + s[1].comp + s[2].comp + s[3].comp) / 4;
        blob.visible = avg > 0.015;
        blob.position.y = D.mountY - (D.rest - avg) - D.wheelR + 0.05;
        blob.material.opacity = 0.62 * Math.min(1, avg / (D.sag * 0.6));
      }
    },
    // promáčknutí karoserie v místě nárazu (souřadnice auta): p = bod, dir = směr tlaku dovnitř
    dent(p, dir, depth, radius) {
      root.updateMatrixWorld(true);
      const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
      root.traverse(o => {
        if (!o.isMesh || noDent.has(o) || o.userData.noDent) return;
        _m.multiplyMatrices(rootInv, o.matrixWorld);          // mesh -> souřadnice auta
        const g = o.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        _c.copy(g.boundingSphere.center).applyMatrix4(_m);
        if (_c.distanceTo(p) > radius + g.boundingSphere.radius * 1.2) return;
        if (!o.userData.ownGeo) { o.geometry = g.clone(); o.userData.ownGeo = true; }
        const pos = o.geometry.attributes.position;
        _mi.copy(_m).invert();
        let moved = false;
        for (let i = 0; i < pos.count; i++) {
          _p.fromBufferAttribute(pos, i).applyMatrix4(_m);
          const d = _p.distanceTo(p);
          if (d >= radius) continue;
          const f = (1 - d / radius) ** 2 * (0.55 + 0.9 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1));   // pomačkání
          _p.addScaledVector(dir, depth * f).applyMatrix4(_mi);
          pos.setXYZ(i, _p.x, _p.y, _p.z);
          moved = true;
        }
        if (moved) { pos.needsUpdate = true; o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); }
      });
    },
    breakLights(zone) {
      if (zone === 'front') { headMat.emissiveIntensity = 0; headMat.color.setHex(0x333333); }
      if (zone === 'rear') { tailBroken = true; tailMat.emissiveIntensity = 0; }
    },
    setBurnt(v) {
      if (burnt === v) return; burnt = v;
      root.traverse(o => {
        if (!o.isMesh || !o.material.color || o.userData.blob || o.userData.noDent) return;
        if (v) { o.userData.orig = o.material; o.material = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.95, metalness: 0.1 }); }
        else if (o.userData.orig) { o.material.dispose(); o.material = o.userData.orig; }
      });
    },
    dispose() {
      root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      mats.forEach(m => { m.map?.dispose(); m.roughnessMap?.dispose(); m.dispose(); });
    },
  };
}

// ---------------------------------------------------------------- náhledy aut (vlastní malý renderer)
let TH = null;
export function carThumbnail(spec, w = 360, h = 200) {
  if (!TH) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(w, h); r.setPixelRatio(1.5);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x3a3226, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 6, 5); scene.add(sun);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const g = sc.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    TH = { r, scene, shadow, cam: new THREE.PerspectiveCamera(30, w / h, 0.1, 100) };
  }
  const D = carDims(spec);
  const m = buildCarModel(spec, { thumb: true });
  m.update({ steer: 0.25, wheels: [0, 1, 2, 3].map(() => ({ comp: D.sag, spin: 0.3 })), braking: 0 });
  TH.scene.add(m.root);
  TH.shadow.position.y = D.groundY + 0.01; TH.shadow.scale.set(D.width * 1.9, D.len * 1.35, 1);
  const dist = D.len * 1.22 + 1.3;
  TH.cam.position.set(dist * 0.72, D.groundY + dist * 0.32, dist * 0.7);
  TH.cam.lookAt(0, D.groundY + D.height * 0.45, 0);
  TH.r.render(TH.scene, TH.cam);
  const url = TH.r.domElement.toDataURL('image/png');
  TH.scene.remove(m.root);
  m.dispose();
  return url;
}

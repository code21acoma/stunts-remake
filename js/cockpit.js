// Kokpit (pohled z místa řidiče) se živými zpětnými zrcátky. Souřadnice auta: x = doleva, y = nahoru, z = dopředu.
// Před řidičem je vidět skutečná karoserie auta: kokpit si půjčí její vrcholy (tedy i promáčkliny) a vykreslí jen
// trojúhelníky, které z místa řidiče dávají smysl. Každé zrcátko má kameru mířící dozadu a obraz kreslí World.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { carDims } from './physics.js';
import { STYLES, prof, mergeParts, formulaPlan } from './car.js';
import { grainNormals } from './nature.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t;
// ez = oči (podélně), up = oči pod střechou, wheel = typ volantu
const SEAT = {
  hatch: { ez: -0.25, up: 0.24, wheel: 'road', dash: 0x3d4148, low: 0x6f6a62, insert: 'alu', sleeve: 0x3d5a80 },
  jeep: { ez: -0.5, up: 0.3, wheel: 'thin', dash: 0x33362c, low: 0x24261f, insert: 'paint', sleeve: 0x6b5a3a },
  rally: { ez: -0.3, up: 0.24, wheel: 'suede', dash: 0x1b1c1f, low: 0x141518, insert: 'carbon', sleeve: 0x1f4fae },
  gt3: { ez: -0.35, up: 0.2, wheel: 'gt', dash: 0x18191c, low: 0x121316, insert: 'carbon', sleeve: 0xb81d24 },
  muscle: { ez: -0.55, up: 0.2, wheel: 'wood', dash: 0x1d1815, low: 0x2c1d14, insert: 'wood', sleeve: 0x2a2320 },
  hyper: { ez: 0.12, up: 0.19, wheel: 'flat', dash: 0x1b1a20, low: 0x3a2a56, insert: 'alu', sleeve: 0x26262c },
  formula: { ez: -0.45, up: 0, wheel: 'formula', dash: 0x16171a, low: 0x101114, insert: 'carbon', sleeve: 0xc4161c },
};

// ------------------------------------------------------------------ textury (společné, vytvoří se jednou)
const SHARED = {};
const shared = (k, make) => SHARED[k] ||= make();
function canvasTex(w, h, draw, rep) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t;
}
const carbonTex = () => shared('carbon', () => canvasTex(64, 64, g => {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const on = (x + y) % 4 < 2, gr = on ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
    gr.addColorStop(0, '#121316'); gr.addColorStop(0.5, on ? '#3b3e45' : '#26282d'); gr.addColorStop(1, '#121316'); g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8);
  }
}, [2, 2]));
const woodTex = () => shared('wood', () => canvasTex(256, 64, (g, w, h) => {
  g.fillStyle = '#7a4522'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { const y = Math.random() * h, a = 2 + Math.random() * 5, p = Math.random() * 6; g.strokeStyle = `rgba(${Math.random() < 0.6 ? '40,18,6' : '190,120,66'},${0.12 + Math.random() * 0.3})`; g.lineWidth = 0.6 + Math.random() * 1.6; g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / 38 + p) * a); g.stroke(); }
}, [1, 1]));
const grain = () => shared('grain', () => grainNormals(0.7, [3, 3]));

// číselník: 270° (minimum vlevo dole), červené pole od red; pal = barvy
function dialTex(max, major, minor, label, red, div, pal) {
  return canvasTex(384, 384, (g, S) => {
    const c = S / 2, th = v => (135 - 270 * v / max) * Math.PI / 180, pt = (v, r) => [c - Math.sin(th(v)) * r, c - Math.cos(th(v)) * r];
    const bg = g.createRadialGradient(c, c * 0.7, 10, c, c, c); bg.addColorStop(0, pal.bg0); bg.addColorStop(1, pal.bg1); g.fillStyle = bg; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    g.strokeStyle = pal.ring; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 10, Math.PI * 0.75, Math.PI * 0.25); g.stroke();
    if (red < max) { g.strokeStyle = '#e3281d'; g.lineWidth = 13; g.beginPath(); g.arc(c, c, c - 20, -Math.PI / 2 - th(red), Math.PI * 0.25); g.stroke(); }
    g.lineCap = 'round';
    for (let v = 0; v <= max + 1e-6; v += minor) {
      const big = Math.abs(v / major - Math.round(v / major)) < 1e-6, [x0, y0] = pt(v, c - 15), [x1, y1] = pt(v, c - (big ? 46 : 32));
      g.strokeStyle = v >= red ? '#ff5a4a' : pal.ink; g.lineWidth = big ? 6 : 2.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      if (big) { const [tx, ty] = pt(v, c - 76); g.fillStyle = v >= red ? '#ff6a5a' : pal.ink; g.font = pal.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(v / div)), tx, ty); }
    }
    g.fillStyle = pal.dim; g.font = '600 24px Arial'; g.textAlign = 'center'; g.fillText(label, c, c + 96);
  });
}
const PAL = {
  hatch: { bg0: '#20242b', bg1: '#07080a', ring: '#4b515b', ink: '#f4f6f8', dim: '#8f98a3', font: 'bold 38px Arial' },
  jeep: { bg0: '#1d2118', bg1: '#0a0c08', ring: '#6c7355', ink: '#e9e2bd', dim: '#a39f7e', font: 'bold 40px "Arial Narrow", Arial' },
  muscle: { bg0: '#f6f1e2', bg1: '#d8cfb8', ring: '#8a7f68', ink: '#1b1712', dim: '#5c5343', font: 'italic bold 40px Georgia' },
};

export function buildCockpit(spec, model) {
  const D = carDims(spec), L = spec.look, style = SEAT[L.style] ? L.style : 'hatch', C = SEAT[style], open = style === 'formula', race = ['gt3', 'rally', 'hyper'].includes(style), cage = style === 'gt3' || style === 'rally';
  const G = D.groundY, top = G + D.height, redline = spec.redline || 8000, st = STYLES[style], y0 = G + D.clear;
  const zAt = s => -D.hl + s * D.len, low = s => G + prof(st.lower, s) * D.height;
  // čelní sklo dole (zW, yW = výška kapoty) a polovina šířky kabiny
  const zW = st ? zAt(st.cab[1]) : D.hl - 1.55, yW = st ? low(st.cab[1]) : y0 + 0.76, cab = open ? 0.27 : st ? st.cabW * D.hw : D.hw * 0.83;
  const F = open ? formulaPlan(y0, D.hl) : null, E = open ? F.eye[1] : top - C.up, ez = open ? F.eye[2] : C.ez, ex = open ? 0 : Math.min(0.36, cab - 0.34);

  const g = new THREE.Group(), mats = [], texs = [], live = new Set();   // live = pohyblivé díly (neslučují se)
  const mat = (o, phys) => { const m = phys ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o); mats.push(m); return m; };
  const two = THREE.DoubleSide;
  const soft = mat({ color: C.dash, roughness: 0.86, normalMap: grain(), normalScale: new THREE.Vector2(0.5, 0.5), side: two });
  const lowM = mat({ color: C.low, roughness: 0.8, normalMap: grain(), normalScale: new THREE.Vector2(0.4, 0.4), side: two });
  const black = mat({ color: 0x0b0c0e, roughness: 0.55, envMapIntensity: 0.6, side: two }), trim = mat({ color: 0x24272c, roughness: 0.5, metalness: 0.2, side: two });
  const alu = mat({ color: 0xc3c7cd, metalness: 0.95, roughness: 0.32 }), chrome = mat({ color: 0xeceff3, metalness: 1, roughness: 0.12 });
  const carbon = mat({ map: carbonTex(), roughness: 0.28, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1, side: two }, true);
  const wood = mat({ map: woodTex(), roughness: 0.35, clearcoat: 1, side: two }, true);
  const paint = mat({ color: L.base, metalness: 0.2, roughness: 0.45, clearcoat: 0.7, side: two }, true);
  const accent = mat({ color: L.accent2 ?? 0xff7a2a, roughness: 0.45 }), stitch = mat({ color: style === 'hatch' ? 0x9aa1aa : L.accent2 ?? 0xff7a2a, roughness: 0.9 });
  const suede = mat({ color: 0x232429, roughness: 1, normalMap: grain(), envMapIntensity: 0.5 }), lining = mat({ color: race ? 0x3b3d43 : 0xb9bab8, roughness: 1, side: two });
  const glove = mat({ color: { muscle: 0x7a4c2a, jeep: 0x8a7048 }[style] ?? 0x1b1c21, roughness: 0.75, normalMap: grain(), normalScale: new THREE.Vector2(0.4, 0.4) }), sleeve = mat({ color: C.sleeve, roughness: 0.95, normalMap: grain(), normalScale: new THREE.Vector2(0.6, 0.6) });
  const insert = C.insert === 'alu' ? mat({ color: 0xa9aeb6, metalness: 0.55, roughness: 0.5, side: two }) : { paint, carbon, wood }[C.insert];
  const glow = (color, k = 1) => mat({ color: 0x0a0a0a, emissive: color, emissiveIntensity: k, roughness: 0.4 });

  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o; };
  const box = (m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, p = g) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz, p);
  const rbox = (m, w, h, d, r, x, y, z, rx = 0, ry = 0, rz = 0, p = g) => add(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, rx, ry, rz, p);
  const cyl = (m, r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, p = g, seg = 20) => add(new THREE.CylinderGeometry(r0, r1, h, seg), m, x, y, z, rx, ry, rz, p);
  const tube = (m, pts, r, closed = false, p = g, seg = 48) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), seg, r, 10, closed), m, 0, 0, 0, 0, 0, 0, p);
  const bar = (m, a, b, r, p = g, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, a.distanceTo(b), 12), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); p.add(o); return o; };
  // plocha natočená k řidiči; textura se čte zleva doprava z jeho pohledu
  const face = (w, h, m, x, y, z, tilt = 0, p = g) => { const o = add(new THREE.PlaneGeometry(w, h), m, x, y, z, tilt, Math.PI, 0, p); return o; };
  const screen = (w, h, k = 1) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; texs.push(tex); return { c: cv.getContext('2d'), w, h, tex, m: mat({ color: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: k, roughness: 0.25 }) }; };
  // síť z bodů: rows × cols, uv v metrech
  const grid = (m, rows, uvs = 6) => {
    const p = [], uv = [], ix = [], n = rows[0].length; let s = 0;
    rows.forEach((r, i) => { if (i) s += Math.hypot(r[n >> 1][1] - rows[i - 1][n >> 1][1], r[n >> 1][2] - rows[i - 1][n >> 1][2]); r.forEach(q => { p.push(...q); uv.push(q[0] * uvs, s * uvs); }); });
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(ix); q.computeVertexNormals(); return add(q, m);
  };

  // ---------------------------------------------------------------- skutečná karoserie před řidičem
  const views = [];
  {
    const M = model.mats, hide = new Set([M.cabin, M.glass, M.plate, M.head].filter(Boolean)), mz = st ? zAt(st.cab[1] - 0.06) : 0;
    const keep = open ? (x, y, z) => z > -0.6 && !(x < 0.285 && z < 0.47 && y > y0 + 0.35)
      : st ? (x, y, z) => (z > zW - 0.02 || (x > cab - 0.01 && z > ez - 0.5 && y < yW + 0.06)) && !(x > cab * 0.8 && y > yW + 0.05 && Math.abs(z - mz) < 0.17)
        : (x, y, z) => y < yW + 0.07 && (z > zW - 0.01 || (x > cab + 0.02 && z > ez - 0.4));
    for (const src of model.root.children.filter(o => o.isMesh && !o.userData.blob)) {
      const pos = src.geometry.attributes.position, ix = src.geometry.index.array, out = [];
      if (!hide.has(src.material)) for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]], m = f => (pos[f](a) + pos[f](b) + pos[f](c)) / 3;
        const z = m('getZ'); if (!open && z < zW - 0.02 && Math.min(...[a, b, c].map(v => Math.abs(pos.getX(v)))) < cab + 0.004) continue;   // ať boky nepronikají dveřmi
        if (keep(Math.abs(m('getX')), m('getY'), z)) out.push(a, b, c);
      }
      const view = out.length ? new THREE.Mesh(new THREE.BufferGeometry().setIndex(out), src.material) : null;
      // celé auto jako neviditelný předmět, který jen vrhá stín na vozovku
      const caster = [M.livery, M.cabin, M.paint, M.carbon].includes(src.material) ? new THREE.Mesh(src.geometry, mat({ colorWrite: false, depthWrite: false })) : null;
      if (view) { view.receiveShadow = true; g.add(view); live.add(view); }
      if (caster) { caster.castShadow = true; caster.renderOrder = -1; g.add(caster); live.add(caster); }
      if (view || caster) views.push({ src, view, caster, geo: null });
    }
  }
  const syncBody = () => {   // po promáčknutí má model novou geometrii, po výbuchu jiný materiál
    for (const v of views) {
      if (v.geo !== v.src.geometry) { v.geo = v.src.geometry; if (v.view) for (const n of ['position', 'normal', 'uv']) v.view.geometry.setAttribute(n, v.geo.attributes[n]); if (v.caster) v.caster.geometry = v.geo; }
      if (v.view) { if (!v.geo.boundingSphere) v.geo.computeBoundingSphere(); v.view.geometry.boundingSphere = v.geo.boundingSphere; v.view.material = v.src.material; }
    }
  };
  syncBody();

  // ---------------------------------------------------------------- zpětná zrcátka
  const mirrors = [];
  // p = střed skla, w × h rozměry, cam = poloha kamery, yaw = natočení ven, fov svisle
  const mirror = (name, p, w, h, r, cam, yaw, pitch, fov, shell, round = 0.5) => {
    const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: false }), m = new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xe6ebee, fog: false }); mats.push(m);
    const pivot = new THREE.Group(); pivot.position.copy(p); pivot.lookAt(V(ex, E, ez)); g.add(pivot); live.add(pivot);
    const s = new THREE.Shape(), a = w / 2, b = h / 2, q = Math.min(r, b * 0.98); s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.quadraticCurveTo(a, -b, a, -b + q); s.lineTo(a, b - q); s.quadraticCurveTo(a, b, a - q, b); s.lineTo(-a + q, b); s.quadraticCurveTo(-a, b, -a, b - q); s.lineTo(-a, -b + q); s.quadraticCurveTo(-a, -b, -a + q, -b);
    const sg = new THREE.ShapeGeometry(s, 8), sp = sg.attributes.position, su = sg.attributes.uv; for (let i = 0; i < sp.count; i++) su.setXY(i, 0.5 - sp.getX(i) / w, sp.getY(i) / h + 0.5);   // stranově převrácené
    const glass = new THREE.Mesh(sg, m); glass.position.z = 0.002; pivot.add(glass); live.add(glass);
    if (shell) { const depth = name === 'in' ? 0.03 : 0.075, body = new RoundedBoxGeometry(w + 0.022, h + 0.022, depth, 4, Math.min(depth * 0.48, (h + 0.02) * 0.48)); body.translate(0, 0, -depth / 2 + 0.001); add(body, shell, 0, 0, 0, 0, 0, 0, pivot); }   // u formule je kryt součástí karoserie
    const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(s.getSpacedPoints(40).slice(0, -1).map(o => V(o.x, o.y, 0)), true), 60, 0.0035, 6, true); add(rim, black, 0, 0, 0.002, 0, 0, 0, pivot);
    const cm = new THREE.PerspectiveCamera(fov, w / h, 0.12, 6000); cm.position.copy(cam); cm.rotation.order = 'YXZ'; cm.rotation.set(-pitch, -yaw, 0); g.add(cm); live.add(cm);
    mirrors.push({ name, rt, cam: cm, aspect: w / h, pivot, mat: m, fresh: true }); return pivot;
  };
  const rear = [];   // díly viditelné jen ve vnitřním zrcátku (rám zadního okna, opěrky)

  const needles = [], leds = []; let disp = null, gearS = null, info = null, warn = null, hang = null;
  const dY = E - Math.min(0.25, Math.max(0.175, (E - yW) * 0.62 + 0.03)), zD = ez + 0.72;   // horní hrana palubní desky a její čelo
  const dial = (r, x, y, z, max, major, minor, label, red, div, get) => {
    const pal = PAL[style] || PAL.hatch, tex = dialTex(max, major, minor, label, red, div, pal); texs.push(tex);
    add(new THREE.CircleGeometry(r, 48), mat({ color: 0x050505, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: style === 'muscle' ? 0.62 : 0.85, roughness: 0.5 }), x, y, z, 0, Math.PI, 0);
    const hold = new THREE.Group(); hold.position.set(x, y, z - 0.004); hold.rotation.y = Math.PI; g.add(hold); live.add(hold);
    const pivot = new THREE.Group(); hold.add(pivot);
    const nd = new THREE.BufferGeometry(); nd.setAttribute('position', new THREE.Float32BufferAttribute([-r * 0.045, -r * 0.2, 0, r * 0.045, -r * 0.2, 0, r * 0.012, r * 0.8, 0, -r * 0.012, r * 0.8, 0], 3)); nd.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); nd.setIndex([0, 1, 2, 0, 2, 3]); nd.computeVertexNormals();
    pivot.add(new THREE.Mesh(nd, glow(style === 'muscle' ? 0xd01c10 : 0xff4a1c, 1.2)));
    cyl(black, r * 0.13, r * 0.15, 0.008, 0, 0, 0.003, Math.PI / 2, 0, 0, hold);
    add(new THREE.TorusGeometry(r + 0.003, 0.0055, 8, 48), style === 'muscle' || style === 'jeep' ? chrome : trim, x, y, z - 0.003);
    needles.push({ pivot, max, get });
  };

  if (!open) {
    const W = cab - 0.015, bow = x => 0.07 * Math.pow(Math.abs(x) / W, 2.6), cx = ex - 0.38, NX = 28;
    const sweep = (m, pts, n, u = 6) => { const cv = new THREE.CatmullRomCurve3(pts.map(([z, y]) => V(0, y, z))), rows = []; for (let i = 0; i <= n; i++) { const p = cv.getPoint(i / n), r = []; for (let j = 0; j <= NX; j++) { const x = W * (2 * j / NX - 1), k = Math.min(1, Math.max(0, (zW - p.z) / 0.3)); r.push([x, p.y, p.z - bow(x) * k]); } rows.push(r); } return grid(m, rows, u); };
    // --- palubní deska: polstrovaný vršek, ozdobná lišta, spodní část
    sweep(soft, [[zW + 0.03, yW - 0.015], [lerp(zW, zD, 0.45), lerp(yW, dY, 0.62)], [zD + 0.12, dY - 0.002], [zD + 0.02, dY - 0.008], [zD - 0.025, dY - 0.035], [zD - 0.03, dY - 0.07]], 18);
    sweep(insert, [[zD - 0.026, dY - 0.07], [zD - 0.03, dY - 0.095], [zD - 0.024, dY - 0.122]], 4, C.insert === 'wood' ? 1.6 : 5);
    sweep(lowM, [[zD - 0.022, dY - 0.122], [zD - 0.02, dY - 0.19], [zD + 0.005, dY - 0.27], [zD + 0.07, dY - 0.36], [zD + 0.2, dY - 0.45]], 12);
    for (const y of [dY - 0.069, dY - 0.123]) { const pts = []; for (let j = 0; j <= 12; j++) { const x = W * (j / 6 - 1); pts.push(V(x, y, zD - 0.031 - bow(x))); } tube(y > dY - 0.1 ? stitch : chrome, pts, 0.0017, false, g, 40); }
    // výdechy: rámeček, lamely, křížový ovladač; uprostřed dva, po stranách kulaté nebo hranaté
    const vent = (x, y, w, h, roundV) => {
      const z = zD - 0.03 - bow(x);
      if (roundV) { cyl(black, w / 2, w / 2, 0.012, x, y, z, Math.PI / 2); add(new THREE.TorusGeometry(w / 2, 0.0045, 8, 28), style === 'muscle' ? chrome : alu, x, y, z - 0.007); for (let i = -2; i <= 2; i++) box(trim, w * 0.9 * Math.sqrt(1 - (i / 3) ** 2), 0.002, 0.008, x, y + i * w * 0.15, z - 0.008, 0.4); cyl(chrome, 0.006, 0.006, 0.006, x, y, z - 0.012, Math.PI / 2); return; }
      rbox(trim, w + 0.012, h + 0.012, 0.014, 0.006, x, y, z); box(black, w, h, 0.004, x, y, z - 0.006); for (let i = 0; i < 5; i++) box(trim, w, 0.0025, 0.01, x, y - h / 2 + (i + 0.5) * h / 5, z - 0.009, 0.45); box(chrome, 0.012, 0.004, 0.008, x + w * 0.2, y, z - 0.013);
    };
    const rv = ['hyper', 'muscle', 'jeep'].includes(style);
    for (const s of [-1, 1]) { vent(cx + s * 0.058, dY - 0.045, rv ? 0.056 : 0.1, rv ? 0.056 : 0.042, rv); if (s * (W - 0.09) < ex - 0.2 || W - ex > 0.27) vent(s * (W - 0.085), dY - 0.045, rv ? 0.056 : 0.085, 0.042, rv); }

    // --- stínítko a přístroje
    const cw = race ? 0.158 : 0.172, ch = 0.062, back = bow(ex + cw), arch = (k, z0, yb, z = z0 - back) => Array.from({ length: 21 }, (_, j) => { const a = Math.PI * j / 20; return [ex + Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.6) * cw * k, yb + Math.pow(Math.sin(a), 0.7) * ch * k, z]; });
    grid(soft, [arch(0.97, zD - 0.055, dY - 0.02), arch(1, zD - 0.075, dY - 0.018), arch(1.04, zD - 0.07, dY - 0.016), arch(1.02, zD - 0.02, dY - 0.018), arch(0.95, zD + 0.06, dY - 0.03), arch(0.8, zD + 0.17, dY - 0.045)], 5);
    grid(black, [arch(0.97, zD - 0.055, dY - 0.02), arch(0.93, zD - 0.01, dY - 0.024), arch(0.02, zD - 0.008, dY - 0.03)], 5);
    tube(stitch, arch(1.035, zD - 0.0735, dY - 0.0145).map(p => V(...p)), 0.0014, false, g, 40);
    rbox(black, cw * 1.9, 0.15, 0.03, 0.02, ex, dY - 0.055, zD - 0.018 - back);
    const iz = zD - 0.036 - back, iy = dY - 0.052;
    if (race) {
      disp = screen(512, 288, 1.05); rbox(trim, 0.226, 0.132, 0.012, 0.008, ex, iy, iz + 0.004); face(0.212, 0.119, disp.m, ex, iy, iz - 0.0035);
      for (let i = 0; i < 12; i++) { const m = glow(i < 5 ? 0x2cff4a : i < 9 ? 0xffc21a : 0xff2a1a, 0); live.add(add(new THREE.CircleGeometry(0.0055, 14), m, ex + (5.5 - i) * 0.0185, iy + 0.073, iz - 0.004, 0, Math.PI)); leds.push(m); }
    } else {
      const rmax = Math.ceil(redline / 1000 + 1) * 1000, r = 0.06;
      dial(r, ex + 0.073, iy, iz, 280, 40, 10, 'km/h', 1e9, 1, s => s.kmh); dial(r, ex - 0.073, iy, iz, rmax, 1000, 250, '×1000 ot/min', redline, 1000, s => s.rpm);
      if (style !== 'hatch') { dial(0.027, cx + 0.062, dY - 0.16, zD - 0.036, 100, 50, 25, 'olej', 1e9, 1, s => 48 + Math.min(40, s.rpm / 160)); dial(0.027, cx, dY - 0.16, zD - 0.036, 120, 60, 20, '°C', 105, 1, s => 82 + s.damage * 0.4); dial(0.027, cx - 0.062, dY - 0.16, zD - 0.036, 16, 8, 4, 'V', 1e9, 1, () => 13.6); }
      gearS = screen(96, 96, 1); face(0.026, 0.026, gearS.m, ex, iy - 0.032, iz - 0.001);
    }
    warn = glow(0xff7a1a, 0); live.add(add(new THREE.CircleGeometry(0.0052, 14), warn, ex, iy + 0.035, iz - 0.004, 0, Math.PI));

    // --- střed desky: obrazovka, topení, přepínače
    if (['hatch', 'gt3', 'hyper', 'rally'].includes(style)) {
      info = screen(384, 224, 0.75); const y = dY - (style === 'hatch' ? 0.172 : 0.17); rbox(black, 0.178, 0.112, 0.016, 0.008, cx, y, zD - 0.036, -0.08); face(0.166, 0.097, info.m, cx, y, zD - 0.046, -0.08);
    }
    if (race) {   // panel přepínačů s červenými krytkami a tlačítkem startu
      rbox(carbon, 0.2, 0.07, 0.014, 0.006, cx, dY - 0.275, zD - 0.012, -0.25);
      for (let i = 0; i < 6; i++) { const x = cx + 0.08 - i * 0.027; cyl(chrome, 0.0055, 0.0055, 0.008, x, dY - 0.272, zD - 0.022, 1.3); bar(chrome, V(x, dY - 0.272, zD - 0.024), V(x, dY - 0.272 + (i % 2 ? 0.014 : -0.012), zD - 0.042), 0.0028); add(new THREE.CircleGeometry(0.0028, 8), glow(i % 2 ? 0x39ff6a : 0xff3020, i % 2 ? 1.4 : 0.35), x, dY - 0.25, zD - 0.024, 0, Math.PI); if (i === 0 || i === 4) rbox(accent, 0.014, 0.022, 0.012, 0.003, x, dY - 0.262, zD - 0.034, 0.5); }
      cyl(alu, 0.015, 0.015, 0.012, cx - 0.115, dY - 0.21, zD - 0.03, Math.PI / 2); cyl(accent, 0.0115, 0.0115, 0.016, cx - 0.115, dY - 0.21, zD - 0.032, Math.PI / 2);
    } else for (const i of [-1, 0, 1]) { const y = dY - (style === 'hatch' ? 0.265 : 0.225); cyl(trim, 0.019, 0.021, 0.018, cx + i * 0.056, y, zD - 0.028, Math.PI / 2 - 0.1); add(new THREE.TorusGeometry(0.02, 0.0018, 6, 28), chrome, cx + i * 0.056, y, zD - 0.037); box(glow(0xffffff, 0.8), 0.0022, 0.01, 0.002, cx + i * 0.056, y + 0.011, zD - 0.0385, 0, 0, i * 0.7); }
    const fy = dY - 0.46; box(black, W * 2 + 0.1, 0.02, 1.5, 0, fy, zD - 0.45); grid(black, [[dY - 0.05, zD + 0.24], [fy, zD + 0.24]].map(([y, z]) => [-W - 0.05, 0, W + 0.05].map(x => [x, y, z])));
    for (const [x, w] of [[ex - 0.1, 0.05], [ex, 0.075], [ex + 0.11, 0.05]]) { rbox(alu, w, 0.085, 0.01, 0.004, x, fy + 0.13, zD + 0.1, -0.5); bar(black, V(x, fy + 0.13, zD + 0.105), V(x, fy + 0.32, zD + 0.18), 0.007); }
    // --- středový tunel, řadicí páka, ruční brzda
    rbox(lowM, 0.2, 0.2, 0.75, 0.04, cx + 0.01, dY - 0.44, zD - 0.36); const ly = E - 0.4, lz = ez + 0.44, lx = ex - 0.29;
    cyl(suede, 0.016, 0.048, 0.1, lx, ly - 0.13, lz + 0.01, 0.1); bar(chrome, V(lx, ly - 0.1, lz + 0.01), V(lx, ly, lz), 0.0065);
    if (style === 'rally') { bar(alu, V(lx + 0.055, ly - 0.14, lz + 0.02), V(lx + 0.05, ly + 0.05, lz + 0.0), 0.009); cyl(suede, 0.0155, 0.0155, 0.09, lx + 0.05, ly + 0.05, lz, 0.1); cyl(accent, 0.017, 0.017, 0.07, lx, ly + 0.01, lz, 0.08); add(new THREE.SphereGeometry(0.017, 14, 10), accent, lx, ly + 0.045, lz); }
    else if (style === 'muscle') { cyl(wood, 0.014, 0.011, 0.075, lx, ly + 0.01, lz); add(new THREE.SphereGeometry(0.0155, 16, 12), chrome, lx, ly + 0.05, lz); } else { add(new THREE.SphereGeometry(0.0235, 20, 14), style === 'hatch' ? black : style === 'jeep' ? black : alu, lx, ly + 0.012, lz).scale.set(1, 1.15, 1); cyl(chrome, 0.012, 0.012, 0.004, lx, ly + 0.037, lz - 0.004, -0.3); }

    // --- kapotáž okna: sloupky, rám, sklo, stropnice, clony
    const zT = ez + (race || style === 'muscle' ? 0.27 : 0.33), yT = top - 0.05, tw = cab - 0.13, L1 = s => V(s * (cab - 0.005), yW + 0.0, zW - 0.02), L2 = s => V(s * tw, yT, zT);
    for (const s of [-1, 1]) {
      const a = L1(s), b = L2(s), mid = a.clone().lerp(b, 0.5).add(V(s * 0.012, 0.02, 0)); const p = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, b]), 20, 0.03, 12), race ? trim : lining); p.renderOrder = 0;
      tube(black, [a.clone().add(V(-s * 0.03, 0.006, -0.005)), mid.clone().add(V(-s * 0.03, 0.006, -0.005)), b.clone().add(V(-s * 0.03, 0, 0))], 0.006, false, g, 16);
      // dveře: výplň, loketní opěrka, klika, reproduktor
      const yB = Math.max(yW + 0.012, dY - 0.05), z0 = zW - 0.16, z1 = ez - 0.45, rows = [[0, 0], [-0.02, -0.05], [-0.012, -0.14], [-0.03, -0.2], [-0.005, -0.42]].map(([dx, dy]) => Array.from({ length: 9 }, (_, j) => [s * (cab - 0.01 + dx), yB + dy, lerp(z0 + 0.1, z1, j / 8)]));
      grid(soft, rows.slice(0, 3)); grid(lowM, rows.slice(2)); tube(black, [V(s * (cab - 0.008), yB, zW - 0.12), V(s * (cab - 0.004), yB, ez + 0.2), V(s * (cab - 0.008), yB, z1)], 0.011, false, g, 20);
      rbox(soft, 0.07, 0.035, 0.42, 0.015, s * (cab - 0.05), yB - 0.18, ez + 0.2); rbox(chrome, 0.012, 0.018, 0.085, 0.006, s * (cab - 0.04), yB - 0.1, ez + 0.42); cyl(black, 0.045, 0.045, 0.008, s * (cab - 0.028), yB - 0.27, ez + 0.5, 0, 0, Math.PI / 2); box(insert, 0.004, 0.02, 0.6, s * (cab - 0.032), yB - 0.062, ez + 0.2);
      if (style === 'hatch') { bar(black, V(s * (cab - 0.05), yB - 0.15, ez + 0.36), V(s * (cab - 0.055), yB - 0.11, ez + 0.3), 0.005); add(new THREE.SphereGeometry(0.01, 10, 8), black, s * (cab - 0.066), yB - 0.11, ez + 0.3); }
      if (!race) { rbox(lining, 0.3, 0.13, 0.012, 0.005, s > 0 ? ex : -ex, yT - 0.036, zT - 0.05, 1.5); }
      // přichycení na střeše
      tube(race ? trim : lining, [V(s * tw, yT, zT), V(s * (tw + 0.02), yT - 0.0, ez), V(s * (tw + 0.02), yT - 0.01, ez - 0.6)], 0.028, false, g, 12);
    }
    grid(lining, [zT + 0.02, zT - 0.08, ez - 0.2, ez - 0.7].map((z, i) => Array.from({ length: 13 }, (_, j) => { const x = (tw + 0.02) * (j / 6 - 1); return [x, yT + (i ? 0.02 : -0.006) - 0.02 * (x / tw) ** 2, z]; })));
    tube(race ? trim : lining, [V(-tw, yT, zT), V(-tw * 0.5, yT + 0.004, zT + 0.014), V(0, yT + 0.006, zT + 0.018), V(tw * 0.5, yT + 0.004, zT + 0.014), V(tw, yT, zT)], 0.02, false, g, 24);
    const pane = (m, k0, k1, ord) => { const q = new THREE.BufferGeometry(), a = L1(-1).lerp(L2(-1), k0), b = L1(1).lerp(L2(1), k0), c = L1(1).lerp(L2(1), k1), d = L1(-1).lerp(L2(-1), k1); q.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, d].flatMap(o => [o.x, o.y, o.z]), 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0, 1, 1, 1], 2)); q.setIndex([0, 1, 2, 0, 2, 3]); q.computeVertexNormals(); const o = add(q, m); o.renderOrder = ord; live.add(o); };
    pane(mat({ color: 0xa8c8d8, transparent: true, opacity: 0.045, roughness: 0.04, metalness: 0, depthWrite: false, side: two }), 0, 1, 4);
    if (race) { const t = canvasTex(1024, 64, (c, w, h) => { c.fillStyle = hex(L.accent === 0xffffff ? L.accent2 : L.accent); c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'italic 900 40px "Exo 2", Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STUNTS  RACING  TEAM', w / 2, h / 2 + 2); }); texs.push(t); pane(mat({ map: t, roughness: 0.7, side: two }), 0.925, 1, 5); }
    else { const t = canvasTex(4, 64, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(14,34,52,0.55)'); q.addColorStop(1, 'rgba(14,34,52,0)'); c.fillStyle = q; c.fillRect(0, 0, w, h); }); texs.push(t); const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: two }); mats.push(m); pane(m, 0.8, 1, 5); }
    for (const s of [0, 1]) { const x = ex - 0.02 - s * 0.55, a = V(x, yW + 0.012, zW + 0.0), k = Math.min(0.46, x + cab - 0.12); bar(black, a, V(x - k, yW + 0.045, zW - 0.035), 0.0055); bar(trim, a, V(x - k * 0.5, yW + 0.03, zW - 0.012), 0.008); cyl(black, 0.014, 0.018, 0.025, a.x, a.y, a.z); }   // stěrače

    // --- ochranný rám, okenní síť
    if (cage) {
      const cm = mat({ color: style === 'rally' ? 0xe8eaee : L.accent2 ?? 0xc0c4ca, roughness: 0.4, metalness: 0.3 });
      for (const s of [-1, 1]) { tube(cm, [V(s * (cab - 0.07), dY - 0.3, zD + 0.02), V(s * (cab - 0.075), dY + 0.02, zD + 0.02), V(s * (tw - 0.035), yT - 0.045, zT + 0.05), V(s * (tw - 0.03), yT - 0.022, zT - 0.05), V(s * (tw - 0.02), yT - 0.02, ez - 0.6)], 0.016, false, g, 60); bar(cm, V(s * (cab - 0.075), dY - 0.12, zD), V(s * (cab - 0.075), dY - 0.36, ez - 0.3), 0.016); bar(cm, V(s * (cab - 0.075), dY - 0.36, zD), V(s * (cab - 0.075), dY - 0.12, ez - 0.3), 0.016); }
      bar(cm, V(-(tw - 0.03), yT - 0.024, zT + 0.012), V(tw - 0.03, yT - 0.024, zT + 0.012), 0.014);
      if (style === 'gt3') for (let i = 0; i < 6; i++) box(accent, 0.003, 0.02, 0.44, -(cab - 0.03), yW + 0.05 + i * 0.035, ez - 0.05);
    }
    // --- drobnosti: vůně (hatch), kostky (muscle), kompas (džíp)
    const mx = 0, my = E + 0.075, mzI = ez + 0.52;
    if (style === 'hatch' || style === 'muscle') {
      hang = new THREE.Group(); hang.position.set(mx, my - 0.03, mzI + 0.02); g.add(hang); live.add(hang); const str = (x, l) => bar(black, V(x, 0, 0), V(x, -l, 0), 0.001, hang);
      if (style === 'hatch') { str(0, 0.045); const s = new THREE.Shape([[0, 0], [0.016, -0.02], [0.008, -0.02], [0.021, -0.038], [0.01, -0.038], [0.026, -0.058], [0.004, -0.058], [0.004, -0.068], [-0.004, -0.068], [-0.004, -0.058], [-0.026, -0.058], [-0.01, -0.038], [-0.021, -0.038], [-0.008, -0.02], [-0.016, -0.02]].map(p => new THREE.Vector2(...p))); add(new THREE.ShapeGeometry(s), mat({ color: 0x1f9a48, roughness: 0.9, side: two }), 0, -0.043, 0, 0, 0, 0, hang); }
      else for (const s of [-1, 1]) { str(s * 0.018, 0.05 + s * 0.01); const y = -0.068 - s * 0.01; const d = new THREE.Group(); d.position.set(s * 0.018, y, 0); d.rotation.set(0.3, s * 0.6, 0.2); hang.add(d); rbox(mat({ color: 0xf4f1ea, roughness: 1 }), 0.034, 0.034, 0.034, 0.005, 0, 0, 0, 0, 0, 0, d); for (const [a, b] of [[0, 0], [0.009, 0.009], [-0.009, -0.009], [0.009, -0.009], [-0.009, 0.009]]) { cyl(black, 0.0028, 0.0028, 0.001, a, b, -0.0172, Math.PI / 2, 0, 0, d, 8); cyl(black, 0.0028, 0.0028, 0.001, -s * 0.0172, a, b, 0, 0, Math.PI / 2, d, 8); } }
    }
    if (style === 'jeep') { add(new THREE.SphereGeometry(0.026, 20, 14), black, cx + 0.02, dY + 0.03, zD + 0.08); add(new THREE.SphereGeometry(0.0225, 20, 14), glow(0x9adf6a, 0.25), cx + 0.02, dY + 0.033, zD + 0.074); cyl(black, 0.018, 0.026, 0.02, cx + 0.02, dY + 0.006, zD + 0.08); tube(black, [V(-W + 0.1, dY - 0.02, zD - 0.05), V(-W + 0.12, dY - 0.015, zD - 0.085), V(-W + 0.4, dY - 0.015, zD - 0.085), V(-W + 0.42, dY - 0.02, zD - 0.05)], 0.011); }

    // --- zrcátka
    const shell = style === 'gt3' || style === 'hyper' ? carbon : style === 'jeep' ? black : paint, sy = E - 0.085;
    for (const s of [1, -1]) {
      const p = s > 0 ? V(cab + 0.12, sy, ez + 0.77) : V(-(cab + 0.1), sy, Math.max(zW - 0.02, ez + 1.15)), k = s > 0 ? 1 : 1.18, jp = style === 'jeep';
      mirror(s > 0 ? 'left' : 'right', p, (jp ? 0.15 : 0.178) * k, (jp ? 0.15 : 0.108) * k, jp ? 0.03 : 0.035, V(s * (D.hw + 0.06), sy + 0.05, p.z - 0.2), s * 0.13, 0.045, jp ? 30 : 23, shell);
      bar(black, V(s * (cab - 0.01), Math.max(yW, sy - 0.12), p.z + 0.02), V(p.x - s * 0.06, sy - 0.035, p.z + 0.03), 0.013);
    }
    mirror('in', V(mx, my, mzI), 0.25, 0.066, 0.026, V(0, E + 0.09, ez + 0.45), 0, 0.04, 12.5, black);
    bar(black, V(mx, my + 0.02, mzI + 0.02), V(mx * 0.5, yT - 0.0, zT + 0.02), 0.007);
    // rám zadního okna a opěrky hlavy – vidí je jen kamera vnitřního zrcátka
    {
      const zr = ez - 1.05, o = new THREE.Shape([[-2, -1.6], [2, -1.6], [2, 1.2], [-2, 1.2]].map(p => new THREE.Vector2(...p))), hw = 0.56, a = E - 0.2, b = E + 0.185, h = new THREE.Path(); h.moveTo(-hw, a); h.lineTo(hw, a); h.quadraticCurveTo(hw * 0.98, b, hw * 0.82, b); h.lineTo(-hw * 0.82, b); h.quadraticCurveTo(-hw * 0.98, b, -hw, a); o.holes.push(h);
      const dk = mat({ color: 0x141518, roughness: 1, side: two }), f = new THREE.Mesh(new THREE.ShapeGeometry(o, 10), dk); f.position.z = zr; rear.push(f);
      for (const s of [-1, 1]) { const q = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.17, 0.09, 3, 0.04), lowM); q.position.set(s * 0.43, E - 0.05, ez - 0.32); rear.push(q); }
      if (cage) for (const s of [-1, 1]) { const q = bar(accent, V(s * 0.5, E + 0.17, zr + 0.1), V(s * 0.36, E - 0.3, zr + 0.05), 0.02); q.removeFromParent(); rear.push(q); }
      for (const q of rear) { g.add(q); live.add(q); }
    }
  } else {
    // ================================================================ formule
    const { ny, rim, ry, zF } = F;
    // měkké čalounění obruby (samotná obruba je součástí karoserie) a tmavá vana pod ní
    tube(suede, rim, 0.0215, true, g, 90); tube(stitch, rim.map(p => V(p.x * 0.94, p.y + 0.018, p.z * 0.985)), 0.0016, true, g, 90);
    grid(black, [0, 0.1, 0.25, 0.45].map((d, i) => [...rim, rim[0]].map(p => [p.x * (1 - i * 0.05), p.y - d, p.z * (1 - i * 0.04)])), 5);
    for (const s of [-1, 1]) rbox(suede, 0.05, 0.1, 0.34, 0.022, s * 0.25, ry + 0.03, ez - 0.16);   // boční opěrky hlavy
    rbox(carbon, 0.4, 0.13, 0.02, 0.02, 0, ny(zF) - 0.09, zF - 0.05, 0.3);   // přepážka pod volantem
    // skla bočních zrcátek v krytech, které patří ke karoserii (vnitřní zrcátko formule nemá)
    for (const s of [-1, 1]) mirror(s > 0 ? 'left' : 'right', V(...F.mirror(s)), F.mw, F.mh, 0.02, V(s * 0.74, E + 0.02, 0.3), s * 0.09, 0.055, 15.5, null);
    warn = glow(0xff7a1a, 0);
  }

  // ---------------------------------------------------------------- volant
  const type = C.wheel, R = { road: 0.182, thin: 0.192, wood: 0.186, suede: 0.172, flat: 0.176, gt: 0.15, formula: 0.14 }[type], tl = 0.4, wz = ez + (open ? 0.44 : 0.46);
  // horní okraj věnce tak, aby mezi ním a středem byly vidět přístroje
  const wy = open ? E - 0.272 : E - (E - dY + (type === 'gt' ? 0.105 : -0.05)) / 0.69 * (0.46 + Math.sin(tl) * (type === 'gt' ? 0.056 : R)) - Math.cos(tl) * (type === 'gt' ? 0.056 : R);
  const tilt = new THREE.Group(); tilt.position.set(ex, wy, wz); tilt.rotation.x = open ? 0.3 : tl; g.add(tilt); live.add(tilt);
  const col = new THREE.Group(); tilt.add(col); cyl(trim, 0.032, 0.045, 0.2, 0, 0, 0.13, Math.PI / 2, 0, 0, col);
  if (!race && !open) for (const s of [-1, 1]) { bar(black, V(s * 0.03, 0.01, 0.06), V(s * 0.135, 0.03, 0.05), 0.0065, col, 0.009); cyl(chrome, 0.0095, 0.0095, 0.012, s * 0.137, 0.0305, 0.05, 0, 0, Math.PI / 2, col); }   // páčky blinkrů a stěračů
  const spin = new THREE.Group(); tilt.add(spin); live.add(spin);
  let gx = R;   // vodorovná vzdálenost úchopu
  const ring = (fx, fy, m, r, from = 0, to = 1) => { const n = 64, pts = []; for (let i = 0; i <= n; i++) { const a = (from + (to - from) * i / n) * Math.PI * 2; pts.push(V(fx(a), fy(a), 0)); } const closed = to - from > 0.999; if (closed) pts.pop(); return tube(m, pts, r, closed, spin, 96); };
  const btn = (x, y, m, r = 0.0062) => { cyl(black, r * 1.45, r * 1.45, 0.006, x, y, -0.016, Math.PI / 2, 0, 0, spin, 16); cyl(m, r, r, 0.006, x, y, -0.0195, Math.PI / 2, 0, 0, spin, 16); };
  const knob = (x, y, m) => { cyl(black, 0.0125, 0.0125, 0.012, x, y, -0.02, Math.PI / 2, 0, 0, spin, 18); box(m, 0.003, 0.012, 0.003, x, y + 0.004, -0.0268, 0, 0, 0.5, spin); };
  const col4 = [0xff3030, 0x2f8cff, 0xffd21f, 0x35e06a].map(c => mat({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.22 }));
  if (type === 'formula' || type === 'gt') {
    const fw = type === 'formula' ? 0.115 : 0.1, fh = type === 'formula' ? 0.062 : 0.052; gx = type === 'formula' ? 0.14 : 0.15;
    const s = new THREE.Shape(); s.moveTo(-fw * 0.6, -fh); s.lineTo(fw * 0.6, -fh); s.quadraticCurveTo(fw * 0.8, -fh, fw, -fh * 0.3); s.lineTo(fw * 1.08, fh * 0.5); s.quadraticCurveTo(fw, fh, fw * 0.75, fh); s.lineTo(-fw * 0.75, fh); s.quadraticCurveTo(-fw, fh, -fw * 1.08, fh * 0.5); s.lineTo(-fw, -fh * 0.3); s.quadraticCurveTo(-fw * 0.8, -fh, -fw * 0.6, -fh);
    const pl = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }); { const u = pl.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 14); } add(pl, carbon, 0, 0, -0.012, 0, 0, 0, spin);
    for (const q of [-1, 1]) {   // tvarované rukojeti
      const h = type === 'formula' ? 0.062 : 0.09; tube(suede, [V(q * (gx - 0.03), h, 0), V(q * gx, h * 0.8, 0), V(q * (gx + 0.006), 0, 0), V(q * gx, -h * 0.8, 0), V(q * (gx - 0.035), -h * 1.05, 0)], 0.0175, false, spin, 30); tube(stitch, [V(q * (gx - 0.012), h * 0.75, -0.012), V(q * (gx - 0.008), 0, -0.0135), V(q * (gx - 0.012), -h * 0.75, -0.012)], 0.0014, false, spin, 20);
      rbox(carbon, 0.06, 0.042, 0.004, 0.002, q * (gx - 0.045), 0.03, 0.03, 0, 0, 0, spin); rbox(trim, 0.05, 0.036, 0.004, 0.002, q * (gx - 0.045), -0.035, 0.03, 0, 0, 0, spin);   // řadicí a spojková pádla
    }
    if (type === 'gt') { tube(suede, [V(-0.115, -0.094, 0), V(-0.05, -0.108, 0), V(0.05, -0.108, 0), V(0.115, -0.094, 0)], 0.0125, false, spin, 24); cyl(carbon, 0.036, 0.036, 0.01, 0, -0.002, -0.017, Math.PI / 2, 0, 0, spin, 6); cyl(accent, 0.02, 0.02, 0.004, 0, -0.002, -0.023, Math.PI / 2, 0, 0, spin); }
    else {
      disp = screen(512, 288, 1.1); rbox(black, 0.118, 0.07, 0.008, 0.005, 0, 0.012, -0.016, 0, 0, 0, spin); face(0.11, 0.062, disp.m, 0, 0.012, -0.0205, 0, spin);
      for (let i = 0; i < 12; i++) { const m = glow(i < 5 ? 0x2cff4a : i < 9 ? 0xff2a1a : 0x4a7bff, 0); live.add(add(new THREE.CircleGeometry(0.0038, 12), m, (5.5 - i) * 0.0115, 0.0545, -0.0175, 0, Math.PI, 0, spin)); leds.push(m); }
    }
    const f = type === 'formula'; for (const q of [-1, 1]) { btn(q * fw * 0.74, fh * (f ? 0.5 : 0.62), col4[q > 0 ? 0 : 1]); btn(q * fw * (f ? 0.76 : 0.74), fh * (f ? 0.05 : 0.1), col4[q > 0 ? 2 : 3]); btn(q * fw * (f ? 0.7 : 0.66), fh * -0.38, col4[q > 0 ? 1 : 2], 0.005); knob(q * fw * 0.36, -fh * 0.68, q > 0 ? accent : chrome); } knob(0, -fh * (f ? 0.72 : 0.78), chrome);
  } else {
    const flat = type === 'flat' || type === 'suede', bottom = type === 'flat' ? 0.8 : 1, fx = a => Math.sin(a) * R, fy = a => { const y = Math.cos(a) * R; return y < -R * bottom ? -R * bottom : y; };
    const rm = { road: suede, thin: black, wood, suede, flat: suede }[type], rr = { road: 0.0165, thin: 0.0125, wood: 0.0145, suede: 0.0165, flat: 0.0165 }[type]; ring(fx, fy, rm, rr);
    if (type !== 'thin' && type !== 'wood') ring(a => fx(a) * 0.93, a => fy(a) * 0.93, stitch, 0.0014).position.z = -0.0115;
    if (flat) add(new THREE.TorusGeometry(R, rr * 1.06, 10, 8, 0.12), accent, 0, 0, 0, 0, 0, Math.PI / 2 - 0.06, spin);   // značka středu
    if (type === 'wood') for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; cyl(chrome, 0.0032, 0.0032, 0.003, Math.sin(a) * R, Math.cos(a) * R, -0.0142, Math.PI / 2, 0, 0, spin, 8); }
    const spokes = type === 'thin' ? [0.95, 2.2, -0.95, -2.2] : [Math.PI / 2, -Math.PI / 2, Math.PI], sm = { road: trim, thin: black, wood: chrome, suede: alu, flat: alu }[type];
    for (const a of spokes) {
      const L0 = 0.03, L1r = (Math.abs(a) > 3 ? R * bottom : R) - 0.008, w0 = type === 'thin' ? 0.02 : 0.05, w1 = type === 'thin' ? 0.014 : 0.03, s = new THREE.Shape([[-w0 / 2, L0], [w0 / 2, L0], [w1 / 2, L1r], [-w1 / 2, L1r]].map(p => new THREE.Vector2(...p)));
      if (type === 'wood' || type === 'suede') for (let i = 0; i < 3; i++) { const h = new THREE.Path(); h.absarc(0, lerp(0.068, L1r - 0.03, i / 2), 0.0085 - i * 0.0012, 0, 7, true); s.holes.push(h); }   // vylehčovací otvory
      const sg = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1, curveSegments: 10 }); add(sg, sm, 0, 0, -0.004, 0, 0, -a, spin);
    }
    if (type === 'road') { rbox(lowM, 0.12, 0.09, 0.034, 0.016, 0, -0.004, -0.008, 0, 0, 0, spin); for (const q of [-1, 1]) for (const dy of [-0.012, 0.012]) rbox(black, 0.022, 0.014, 0.008, 0.003, q * 0.092, dy, -0.009, 0, 0, 0, spin); add(new THREE.TorusGeometry(0.0135, 0.0022, 8, 28), chrome, 0, 0, -0.0258, 0, 0, 0, spin); box(chrome, 0.018, 0.0035, 0.002, 0, 0, -0.0258, 0, 0, 0.5, spin); }
    else { cyl(type === 'wood' ? chrome : black, 0.038, 0.043, 0.026, 0, 0, -0.008, -Math.PI / 2, 0, 0, spin, 32); cyl(type === 'thin' ? trim : accent, 0.024, 0.024, 0.004, 0, 0, -0.022, Math.PI / 2, 0, 0, spin, 28); if (type !== 'wood') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cyl(chrome, 0.0032, 0.0032, 0.004, Math.cos(a) * 0.032, Math.sin(a) * 0.032, -0.0215, Math.PI / 2, 0, 0, spin, 6); } }
    if (type === 'flat' || type === 'suede') for (const q of [-1, 1]) { rbox(type === 'flat' ? alu : carbon, 0.045, 0.11, 0.005, 0.002, q * 0.115, 0.045, 0.03, 0, 0, q * -0.18, spin); btn(q * 0.075, 0.0, col4[q > 0 ? 0 : 2], 0.005); }
  }
  // ruce v rukavicích: hřbet, klouby, prsty kolem věnce, palec
  const arms = [];
  for (const s of [-1, 1]) {
    const h = new THREE.Group(); h.position.set(s * gx, 0.004, 0); spin.add(h); const ball = (x, y, z, a, b, c, m = glove) => add(new THREE.SphereGeometry(1, 14, 10), m, x, y, z, 0, 0, 0, h).scale.set(a, b, c);
    ball(s * 0.02, -0.004, -0.014, 0.021, 0.04, 0.019); ball(s * 0.03, -0.034, -0.026, 0.02, 0.026, 0.02);
    for (let j = 0; j < 4; j++) { const y = 0.029 - j * 0.0185; bar(glove, V(s * 0.03, y, -0.008), V(s * 0.012, y + 0.002, 0.026), 0.0098, h, 0.0088); ball(s * 0.031, y, -0.009, 0.0108, 0.0098, 0.0108); bar(glove, V(s * 0.012, y + 0.002, 0.026), V(-s * 0.013, y + 0.002, 0.019), 0.0088, h, 0.0076); }
    bar(glove, V(s * 0.014, 0.012, -0.024), V(-s * 0.012, 0.036, -0.021), 0.0112, h, 0.0092); ball(-s * 0.012, 0.036, -0.021, 0.0094, 0.0094, 0.0094); if (race || open) box(accent, 0.013, 0.02, 0.002, s * 0.022, -0.006, -0.0335, 0, 0, 0, h);
    const arm = new THREE.Group(); g.add(arm); live.add(arm);   // předloktí od zápěstí k lokti (osa −y)
    cyl(glove, 0.029, 0.027, 0.05, 0, -0.01, 0, 0, 0, 0, arm); cyl(accent, 0.0325, 0.0325, 0.012, 0, -0.036, 0, 0, 0, 0, arm); cyl(sleeve, 0.034, 0.05, 0.36, 0, -0.22, 0, 0, 0, 0, arm, 18);
    for (let j = 0; j < 3; j++) add(new THREE.TorusGeometry(0.036 + j * 0.004, 0.004, 6, 18), sleeve, 0, -0.07 - j * 0.055, 0, Math.PI / 2 + 0.12 * (j - 1), 0.1 * j, 0, arm);
    arms.push({ arm, wrist: V(s * (gx + 0.034), -0.05, -0.036), elbow: V(ex + s * (open ? 0.24 : 0.27), E - 0.56, ez + 0.13) });
  }
  const _w = V(0, 0, 0), _d = V(0, 0, 0), DOWN = V(0, -1, 0);
  const pose = () => { for (const a of arms) { _w.copy(a.wrist).applyEuler(spin.rotation).applyEuler(tilt.rotation).add(tilt.position); a.arm.position.copy(_w); a.arm.quaternion.setFromUnitVectors(DOWN, _d.subVectors(a.elbow, _w).normalize()); } };
  pose();

  // ---------------------------------------------------------------- sloučení podle materiálu
  mergeParts(spin, live); mergeParts(col, live);
  for (const a of arms) mergeParts(a.arm, live);
  for (const m of mirrors) mergeParts(m.pivot, live);
  if (hang) mergeParts(hang, live);
  mergeParts(g, live);
  g.traverse(o => { o.userData.noDent = true; if (o.isMesh && !views.some(v => v.caster === o)) o.castShadow = false; });

  // ---------------------------------------------------------------- živé přístroje
  const gearTxt = n => (n === 0 ? 'R' : String(n)), fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const drawDisp = s => {
    const { c, w } = disp; c.fillStyle = '#05070a'; c.fillRect(0, 0, 512, 288); c.textBaseline = 'middle';
    for (let i = 0; i < 40; i++) { const on = i / 40 < s.rpm / (redline * 1.02); c.fillStyle = on ? i < 24 ? '#28e05a' : i < 33 ? '#ffc21a' : '#ff2f1f' : '#171b21'; c.fillRect(16 + i * 12, 14, 9, 30); }
    c.fillStyle = '#1b2129'; c.fillRect(178, 58, 156, 160); c.fillStyle = s.rpm > redline * 0.93 ? '#ff4030' : '#ffffff'; c.font = '900 150px Arial'; c.textAlign = 'center'; c.fillText(gearTxt(s.gear), 256, 145);
    c.font = 'bold 68px Arial'; c.fillStyle = '#5fd2ff'; c.textAlign = 'right'; c.fillText(String(Math.round(s.kmh)), 162, 112); c.textAlign = 'left'; c.fillStyle = '#f2f4f6'; c.font = 'bold 48px Arial'; c.fillText((s.rpm / 1000).toFixed(1), 352, 112);
    c.font = 'bold 20px Arial'; c.fillStyle = '#7e8994'; c.textAlign = 'right'; c.fillText('KM/H', 162, 164); c.textAlign = 'left'; c.fillText('×1000 OT/MIN', 352, 164); c.fillText('STAV', 352, 196); c.fillStyle = s.damage > 60 ? '#ff4030' : s.damage > 25 ? '#ffb01f' : '#35e06a'; c.fillText(`${Math.round(100 - s.damage)} %`, 412, 196);
    c.fillStyle = '#10151b'; c.fillRect(0, 228, w, 60); c.font = 'bold 36px Arial'; c.fillStyle = '#ffd84a'; c.fillText(fmt(s.time || 0), 24, 260); c.textAlign = 'right'; c.fillStyle = '#cfd6dd'; c.fillText(s.laps > 1 ? `KOLO ${s.lap}/${s.laps}` : 'KOLO 1/1', 490, 260); disp.tex.needsUpdate = true;
  };
  const drawInfo = s => {   // středová obrazovka: přetížení, teploty, výkon
    const { c } = info, gr = c.createLinearGradient(0, 0, 0, 224); gr.addColorStop(0, '#0f2236'); gr.addColorStop(1, '#070d15'); c.fillStyle = gr; c.fillRect(0, 0, 384, 224);
    c.strokeStyle = '#2c4a66'; c.lineWidth = 2; for (const r of [28, 56, 84]) { c.beginPath(); c.arc(106, 118, r, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(18, 118); c.lineTo(194, 118); c.moveTo(106, 30); c.lineTo(106, 206); c.stroke();
    const k = Math.min(1, 84 / Math.max(1, Math.hypot(s.gx, s.gz) * 28)); c.fillStyle = '#ff5a2a'; c.beginPath(); c.arc(106 + s.gx * 28 * k, 118 + s.gz * 28 * k, 9, 0, 7); c.fill();
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#8fb0cc'; c.font = 'bold 18px Arial'; c.fillText('PŘETÍŽENÍ', 14, 18); [['PLYN', s.throttle, '#35e06a'], ['BRZDA', s.brake, '#ff4030'], ['STAV', 1 - s.damage / 100, '#5fd2ff']].forEach(([n, v, q], i) => { const y = 44 + i * 58; c.fillStyle = '#8fb0cc'; c.fillText(n, 218, y); c.fillStyle = '#182736'; c.fillRect(218, y + 13, 150, 16); c.fillStyle = q; c.fillRect(218, y + 13, 150 * Math.max(0, Math.min(1, v)), 16); });
    info.tex.needsUpdate = true;
  };
  if (gearS) gearS.last = null;
  const eye = V(ex, E, ez); eye.drop = open ? 2.7 : 1.6; eye.side = open ? 0 : -1.05;   // kam se řidič dívá (na 20 m před sebe)
  let last = '', tInfo = 0, sway = 0;
  return {
    group: g, spin, open, eye, mirrors,
    // vrstvy: kokpit 20+i, zadní okno 30+i; kamery zrcátek vidí svět a cizí auta, boční i bok vlastního auta
    setLayers(i) {
      g.traverse(o => o.layers.set(20 + i)); for (const o of rear) o.layers.set(30 + i);
      for (const m of mirrors) { m.cam.layers.set(0); for (const j of [0, 1]) if (j !== i || m.name !== 'in') m.cam.layers.enable(10 + j); if (m.name === 'in') m.cam.layers.enable(30 + i); }
    },
    // úzký obraz (dva hráči vedle sebe): vnitřní zrcátko se posune do zorného pole
    setAspect(a) {
      if (open || Math.abs(a - (this._a || 0)) < 0.01) return; this._a = a;
      const m = mirrors.find(q => q.name === 'in'), half = Math.atan(Math.tan(36 * Math.PI / 180) * a), x = Math.max(0, ex - Math.tan(Math.max(0.08, half - 0.24)) * 0.52); m.pivot.position.x = x; if (hang) hang.position.x = x;
      m.pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, m.pivot.position, V(0, 1, 0)));   // natočit zpět k očím
    },
    // s = { steer, kmh, rpm, gear, damage, time, lap, laps, throttle, brake, gx, gz } (gx, gz = přetížení v g)
    update(s, dt = 0.016) {
      syncBody(); spin.rotation.z = -s.steer * (open ? 2.6 : 3.2); pose();
      for (const n of needles) n.pivot.rotation.z = (135 - 270 * Math.min(1.02, Math.max(0, n.get(s) / n.max))) * Math.PI / 180;
      const lit = Math.round(Math.max(0, Math.min(1, (s.rpm - redline * 0.55) / (redline * 0.43))) * leds.length), blink = s.rpm > redline * 0.97 && (performance.now() / 90 | 0) % 2;
      leds.forEach((m, i) => { m.emissiveIntensity = blink ? 2.6 : i < lit ? 2 : 0.05; });
      if (warn) warn.emissiveIntensity = s.damage > 60 ? ((performance.now() / 300 | 0) % 2 ? 2 : 0.3) : s.damage > 25 ? 1.2 : 0;
      if (hang) { sway += (THREE.MathUtils.clamp(s.gx, -1.5, 1.5) * -0.45 + Math.sin(performance.now() / 170) * Math.min(0.05, s.kmh / 2500) - sway) * Math.min(1, dt * 5); hang.rotation.z = sway; hang.rotation.x = THREE.MathUtils.clamp(s.gz, -1, 1) * 0.3; }
      if (info && (tInfo -= dt) <= 0) { tInfo = 0.1; drawInfo(s); }
      const key = `${Math.round(s.kmh)}|${s.gear}|${Math.round(s.rpm / 100)}|${Math.floor((s.time || 0) * 10)}`; if (key === last) return; last = key;
      if (gearS && gearS.last !== s.gear) { gearS.last = s.gear; const c = gearS.c; c.fillStyle = '#050607'; c.fillRect(0, 0, 96, 96); c.fillStyle = '#ffb02a'; c.font = 'bold 80px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(gearTxt(s.gear), 48, 52); gearS.tex.needsUpdate = true; }
      if (disp) drawDisp(s);
    },
    dispose() { g.traverse(o => o.geometry?.dispose()); mats.forEach(m => m.dispose()); texs.forEach(t => t.dispose()); mirrors.forEach(m => m.rt.dispose()); },
  };
}
const hex = c => '#' + c.toString(16).padStart(6, '0');

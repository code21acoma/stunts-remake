// Modely okolí trati: stromy s listím, keře, kameny, domy (rodinný dům, horská chalupa, stodola, kostelík), tribuna,
// břehy vody a billboard. Barvy jsou ve vrcholech, takže celý dům vystačí s několika materiály (málo vykreslovacích volání).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEAF_UV } from './nature.js';

// nízká kvalita (mobily): méně a větších listů, jednodušší diváci a okna; nastavuje World.setQuality, platí pro nově stavěné dílky
export const detail = { low: false };
const TAU = Math.PI * 2, _c = new THREE.Color(), _d = new THREE.Color();
const rng = seed => { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; for (let i = 0; i < 3; i++) s = s * 16807 % 2147483647; return () => (s = s * 16807 % 2147483647) / 2147483647; };

// obarví celou geometrii jednou barvou
export function paint(g, color) {
  _c.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) _c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
// souřadnice textury v metrech podle orientace plochy (s = kolik metrů zabere jedna dlaždice textury)
function metreUV(g, s) {
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    if (ay > 0.7) u.setXY(i, z / s, x / s); else if (ax > 0.7) u.setXY(i, z / s, y / s); else u.setXY(i, x / s, y / s);
  }
  return g;
}

// ------------------------------------------------------------------ stromy
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  vert(p, n, u, v, c) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c.r, c.g, c.b); return this.p.length / 3 - 1; }
  add(g, color, u, v) {   // cizí geometrie jednou barvou (u, v = pevný bod textury, jinak vlastní)
    const o = this.p.length / 3, a = g.attributes; _c.set(color);
    for (let i = 0; i < a.position.count; i++) { this.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); this.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); this.u.push(u ?? a.uv.getX(i), v ?? a.uv.getY(i)); this.c.push(_c.r, _c.g, _c.b); }
    const ix = g.index ? g.index.array : Array.from({ length: a.position.count }, (_, k) => k); for (const k of ix) this.i.push(o + k);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  }
}
const [CL, FR, SOLID] = LEAF_UV;   // výřezy textury: trs listí, smrková větev, plná barva

// koruna: karty s trsy listí rozložené po povrchu elipsoidu, normály ven ze středu (měkké stínování) a tmavé jádro
function crown(G, r, c, rad, n, size, lo, hi, inner = 0.6) {
  if (detail.low) { n = Math.ceil(n * 0.45); size *= 1.42; }
  const dir = new THREE.Vector3(), pos = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), nn = new THREE.Vector3(), cA = new THREE.Color(lo), cB = new THREE.Color(hi), col = new THREE.Color();
  for (let k = 0; k < n; k++) {
    const y = 1 - 2 * (k + 0.5) / n, t = k * 2.39996 + r() * 0.7, h = Math.sqrt(1 - y * y); dir.set(Math.cos(t) * h, y, Math.sin(t) * h);
    pos.copy(dir).multiply(rad).multiplyScalar(0.7 + 0.28 * r()).add(c);
    nn.copy(dir).add(q.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.3)).normalize();
    a.set(0, 1, 0).cross(nn); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize(); b.copy(nn).cross(a);
    const rot = r() * TAU, ca = Math.cos(rot), sa = Math.sin(rot), s = size * (0.8 + r() * 0.45), base = G.p.length / 3, m = 0.82 + r() * 0.36;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      q.copy(pos).addScaledVector(a, (u * ca - v * sa) * s).addScaledVector(b, (u * sa + v * ca) * s);
      nn.copy(q).sub(c).divide(rad).normalize(); nn.y += 0.25; nn.normalize();
      col.lerpColors(cA, cB, THREE.MathUtils.clamp(0.5 + 0.55 * (q.y - c.y) / rad.y, 0, 1)).multiplyScalar(m);
      G.vert(q, nn, CL[0] + (u + 1) / 2 * (CL[2] - CL[0]), CL[1] + (v + 1) / 2 * (CL[3] - CL[1]), col);
    }
    G.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const core = new THREE.IcosahedronGeometry(1, detail.low ? 0 : 1); core.scale(rad.x * inner, rad.y * inner, rad.z * inner); core.translate(c.x, c.y, c.z);
  G.add(core, _d.set(lo).multiplyScalar(0.8).getHex(), SOLID[0], SOLID[1]);
}
const limb = (B, x0, y0, z0, x1, y1, z1, r0, r1, color, seg = 6) => {
  const a = new THREE.Vector3(x0, y0, z0), d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); B.add(g, color);
};
function broadleaf(seed, kind) {
  const r = rng(seed * 977 + 5), G = new Geo(), B = new Geo(), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const [lo, hi] = { oak: [0x2c4a1c, 0x7da045], linden: [0x33561f, 0x93b552], birch: [0x4a6b27, 0xadc466], maple: [0x4a4a18, 0xb79a3c] }[kind];
  const birch = kind === 'birch', bark = birch ? 0xf2eee4 : 0x8f7359, H = birch ? 3.4 : 2.5, r0 = birch ? 0.17 : 0.33;
  limb(B, 0, -0.1, 0, 0.12, H, 0.05, r0, r0 * 0.7, bark, 8);
  if (!birch) for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(); limb(B, Math.cos(a) * r0 * 0.7, -0.1, Math.sin(a) * r0 * 0.7, 0.02, 0.6, 0.02, r0 * 0.5, r0 * 0.3, bark, 4); }   // kořenové náběhy
  const n = birch ? 4 : 5;
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + r(), out = birch ? 0.55 + r() * 0.4 : 1.5 + r() * 0.7, y = birch ? H + k * 0.95 : H + 0.4 + r() * 1.7, x = Math.cos(a) * out, z = Math.sin(a) * out, R = birch ? 1.25 - k * 0.12 : 1.5 + r() * 0.55;
    limb(B, 0.1, H * (0.72 + 0.06 * k % 0.25), 0.04, x * 0.8, y, z * 0.8, r0 * 0.5, r0 * 0.16, bark, 5);
    crown(G, r, V3(x, y + 0.3, z), V3(R, R * (birch ? 0.95 : 0.82), R), birch ? 20 : 27, birch ? 0.72 : 0.95, lo, hi);
  }
  if (!birch) crown(G, r, V3(0, H + 2.7, 0), V3(2.0, 1.5, 2.0), 30, 1.0, lo, hi);
  return { leaves: G.build(), bark: B.build() };
}
// smrk: husté přesleny svěšených větví (karty míří šikmo dolů, takže se střechovitě překrývají), nahoře kratší a světlejší
function conifer(seed) {
  const r = rng(seed * 613 + 9), G = new Geo(), B = new Geo(), H = 9, y0 = 1.5, lowD = detail.low, K = lowD ? 11 : 18, cA = new THREE.Color(0x23452a), cB = new THREE.Color(0x7ba258), col = new THREE.Color(), nn = new THREE.Vector3();
  limb(B, 0, -0.1, 0, 0.05, H - 0.6, 0, 0.26, 0.05, 0x66503a, 7);
  for (let k = 0; k < K; k++) {
    const t = k / (K - 1), y = y0 + (H - y0 - 0.1) * Math.pow(t, 0.86), len = 2.7 * Math.pow(1 - t, 0.9) + 0.3, m = Math.max(4, Math.round((10 - 6 * t) * (lowD ? 0.72 : 1))), tw = k * 0.83;
    for (let j = 0; j < m; j++) {
      const a = (j + r() * 0.45) / m * TAU + tw, ca = Math.cos(a), sa = Math.sin(a), L = len * (0.82 + r() * 0.36), w = (L * (0.36 + 0.1 * t) + 0.1) * (lowD ? 1.35 : 1), dr = L * (0.5 + 0.16 * r()) * (1 + 0.55 * t) + 0.18 * t, base = G.p.length / 3, br = 0.82 + r() * 0.36;
      for (const f of [0, 0.5, 1]) for (const e of [-1, 0, 1]) {
        // hřbet větve je výš než okraje, konec se mírně zvedá
        const yy = y + 0.22 - dr * (f - 0.16 * f * f * f) - Math.abs(e) * 0.26 * w;
        nn.set(ca * 0.85 - sa * e * 0.45, 0.55, sa * 0.85 + ca * e * 0.45).normalize();
        col.lerpColors(cA, cB, THREE.MathUtils.clamp(0.08 + 0.14 * t + 0.55 * f, 0, 1)).multiplyScalar(br * (0.55 + 0.5 * f));
        G.vert({ x: ca * L * f - sa * w * e, y: yy, z: sa * L * f + ca * w * e }, nn, FR[0] + (e + 1) / 2 * (FR[2] - FR[0]), FR[1] + (0.04 + 0.96 * f) * (FR[3] - FR[1]), col);
      }
      for (const row of [0, 3]) for (const q of [0, 1]) G.i.push(base + row + q, base + row + q + 1, base + row + q + 4, base + row + q, base + row + q + 4, base + row + q + 3);
    }
  }
  // tmavé jádro jen vyplní mezery u kmene
  G.add(new THREE.ConeGeometry(1.0, H - 1.7, 8, 1, true).translate(0, 1.5 + (H - 1.7) / 2, 0), 0x2a4c30, SOLID[0], SOLID[1]);
  return { leaves: G.build(), bark: B.build() };
}
// borovice: vysoký rezavý kmen, ploché chuchvalce jehličí nahoře
function pineTree(seed) {
  const r = rng(seed * 463 + 2), G = new Geo(), B = new Geo(), V3 = (x, y, z) => new THREE.Vector3(x, y, z), H = 6.6, lean = (r() - 0.5) * 0.7;
  limb(B, 0, -0.1, 0, lean * 0.4, 3.2, 0.05, 0.3, 0.22, 0x7a5a44, 8); limb(B, lean * 0.4, 3.15, 0.05, lean, H, 0, 0.22, 0.1, 0xb8703f, 8);
  for (let k = 0; k < 6; k++) {
    const a = k * 2.4 + r(), y = 4.3 + k * 0.55, out = (1.9 - k * 0.27) * (0.8 + r() * 0.35), x = lean * (0.6 + k * 0.07) + Math.cos(a) * out, z = Math.sin(a) * out, R = 1.35 - k * 0.06;
    limb(B, lean * (0.5 + k * 0.08), y - 0.5, 0, x, y, z, 0.09, 0.04, 0xa8683f, 5); crown(G, r, V3(x, y + 0.2, z), V3(R, R * 0.5, R), 16, 0.7, 0x2a4a28, 0x8aa35a);
  }
  crown(G, r, V3(lean, H + 0.9, 0), V3(1.35, 0.75, 1.35), 18, 0.7, 0x2a4a28, 0x8aa35a);
  return { leaves: G.build(), bark: B.build() };
}
function shrub(seed) {
  const r = rng(seed * 331 + 3), G = new Geo();
  for (let k = 0; k < 3; k++) crown(G, r, new THREE.Vector3(Math.cos(k * 2.1) * 0.48, 0.42 + r() * 0.25, Math.sin(k * 2.1) * 0.48), new THREE.Vector3(0.62 + r() * 0.15, 0.55 + r() * 0.12, 0.62), 15, 0.44, 0x3c6028, 0x8fae52, 0.5);
  return { leaves: G.build() };
}
// několik vzorů od každého druhu se spočítá jednou, na trati se jen otáčejí, zvětšují a přibarvují
const VARIANTS = {}, MAKE = { oak: s => broadleaf(s, 'oak'), linden: s => broadleaf(s, 'linden'), birch: s => broadleaf(s, 'birch'), maple: s => broadleaf(s, 'maple'), spruce: s => conifer(s), pine: s => pineTree(s), shrub };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function plant(b, r, kind, x, z, s = 1, y = 0) {
  const list = VARIANTS[kind + detail.low] ||= []; const k = Math.floor(r() * 3), v = list[k] ||= MAKE[kind](k + 1);
  _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, r() * TAU), _s.set(s, s * (0.9 + r() * 0.25), s));
  const tint = [0.86 + r() * 0.26, 0.9 + r() * 0.2, 0.8 + r() * 0.3];
  for (const part of ['bark', 'leaves']) {
    if (!v[part]) continue; const g = v[part].clone().applyMatrix4(_m);
    if (part === 'leaves') { const c = g.attributes.color.array; for (let i = 0; i < c.length; i++) c[i] *= tint[i % 3]; }
    b.add(part, g, false);
  }
  if (kind !== 'shrub') { const t = new THREE.CylinderGeometry(0.2 * s, 0.3 * s, 2.6, 6).translate(x, y + 1.3, z); b.col.push(t); }   // kmen je pevný
}
export function rock(b, r, x, z, s, y = 0) {
  const g = new THREE.IcosahedronGeometry(s, 1), p = g.attributes.position, a = r() * 9;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + 0.2 * Math.sin(X * 3.3 / s + a) * Math.cos(Z * 2.9 / s + a) + 0.12 * Math.sin(Y * 5 / s + a); p.setXYZ(i, X * k * 1.15, Y * k * 0.65, Z * k); }
  g.setIndex(Array.from({ length: p.count }, (_, i) => i)); g.computeVertexNormals(); g.rotateY(a); g.translate(x, y + s * 0.15, z); b.add('rock', g, false);
}
// les: smíšené porosty – každé pole má převahu jednoho druhu
export function grove(b, r) {
  const mix = r(), main = mix < 0.4 ? 'spruce' : mix < 0.55 ? 'pine' : mix < 0.75 ? 'oak' : mix < 0.88 ? 'linden' : 'birch', all = ['spruce', 'oak', 'linden', 'birch', 'maple'], n = 4 + Math.floor(r() * 5), pts = [];
  for (let i = 0, t = 0; i < n && t < 60; t++) {
    const x = (r() - 0.5) * 31, z = (r() - 0.5) * 31; if (pts.some(q => Math.hypot(q[0] - x, q[1] - z) < 4.2)) continue;
    pts.push([x, z]); i++; plant(b, r, r() < 0.72 ? main : all[Math.floor(r() * all.length)], x, z, 0.8 + r() * 0.5);
  }
  for (let i = 0; i < 2 + r() * 3; i++) plant(b, r, 'shrub', (r() - 0.5) * 34, (r() - 0.5) * 34, 0.7 + r() * 0.7);
  if (r() < 0.45) for (let i = 0; i < 1 + r() * 3; i++) rock(b, r, (r() - 0.5) * 32, (r() - 0.5) * 32, 0.35 + r() * 0.6);
}

// ------------------------------------------------------------------ domy
// stavebnice domu s vlastním počátkem a natočením; barva jde do vrcholů
class House {
  constructor(b, x, z, ry) { this.b = b; this.m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); this.parts = {}; }
  geo(mat, g, color, collide = false) { paint(g, color); g.applyMatrix4(this.m); this.b.add(mat, g, collide); }
  box(color, w, h, d, x, y, z, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d); if (o.uv) metreUV(g, o.uv);
    if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); g.translate(x, y, z); this.geo(o.mat || 'paint', g, color, !!o.collide);
  }
  // prvek na stěně domu w × d: f = strana ('z','-z','x','-x'), a = poloha podél stěny, out = předsazení
  on(f, W, D, color, a, y, w, h, t, out, mat) { const s = f[0] === '-' ? -1 : 1; if (f.endsWith('z')) this.box(color, w, h, t, a * s, y, s * (D / 2 + out), { mat }); else this.box(color, t, h, w, s * (W / 2 + out), y, -a * s, { mat }); }
  window(f, W, D, a, y, o = {}) {
    const w = o.w || 1.05, h = o.h || 1.3, fr = o.frame ?? 0xf3f1ea, q = (c, da, dy, ww, hh, t, out, mat) => this.on(f, W, D, c, a + da, y + dy, ww, hh, t, out, mat);
    q(fr, 0, 0, w + 0.18, h + 0.18, 0.1, 0.02); q(0xffffff, 0, 0, w, h, 0.05, 0.06, 'glass');
    q(fr, 0, 0, 0.06, h, 0.06, 0.08); q(fr, 0, h * 0.17, w, 0.05, 0.06, 0.08); q(o.sill ?? 0xcfc9bd, 0, -h / 2 - 0.13, w + 0.36, 0.08, 0.26, 0.1);
    if (o.shutter != null) for (const s of [-1, 1]) { q(o.shutter, s * (w / 2 + 0.36), 0, 0.5, h + 0.12, 0.07, 0.04); if (!detail.low) for (let k = -2; k <= 2; k++) q(_d.set(o.shutter).multiplyScalar(0.72).getHex(), s * (w / 2 + 0.36), k * h * 0.17, 0.38, 0.05, 0.03, 0.085); }
    if (o.flowers) { q(0x6d4526, 0, -h / 2 - 0.06, w + 0.1, 0.2, 0.22, 0.24); for (let k = 0; k < 7; k++) q([0xd8324a, 0xe86a9a, 0x4d7a30, 0xf2f0ea, 0xd8324a, 0x4d7a30, 0xe8452c][k], (k - 3) * w / 6.5, -h / 2 + 0.1 + (k % 2) * 0.05, 0.17, 0.17, 0.2, 0.25); }
  }
  door(f, W, D, a, color, o = {}) {
    const q = (c, da, y, ww, hh, t, out, mat) => this.on(f, W, D, c, a + da, y, ww, hh, t, out, mat);
    q(0xf0ede4, 0, 1.35, 1.35, 2.35, 0.12, 0.02); q(color, 0, 1.3, 1.08, 2.15, 0.1, 0.06); q(0xffffff, 0, 1.85, 0.6, 0.65, 0.04, 0.11, 'glass'); q(0xc9a94c, 0.4, 1.2, 0.06, 0.14, 0.08, 0.13);
    for (let k = 0; k < 2; k++) q(0x9b968c, 0, 0.15 - k * 0.08, 1.8, 0.16, 0.5 + k * 0.4, 0.25 + k * 0.2, 'stone');
    if (o.canopy != null) { q(o.canopy, 0, 2.75, 1.9, 0.1, 0.95, 0.45); for (const s of [-1, 1]) q(0x6d4526, s * 0.8, 2.5, 0.08, 0.5, 0.08, 0.2); }
  }
  // sedlová střecha s přesahem: hřeben podél z, stěny domu W × D končí ve výšce y
  gable(W, D, y, rise, over, tile, wall, wallMat = 'paint', o = {}) {
    const p = Math.atan2(rise, W / 2), hw = W / 2 + over, L = hw / Math.cos(p) + 0.05, t = 0.16;
    for (const s of [-1, 1]) {
      const g = metreUV(new THREE.BoxGeometry(L, t, D + 2 * over, 1, 1, 1), 2.4); g.translate(s * L / 2, t / 2, 0); g.rotateZ(-s * p); g.translate(0, y + rise + 0.02, 0); this.geo('tiles', g, tile, true);
      const ex = s * hw, ey = y + rise - hw * Math.tan(p);   // okap
      this.box(0x8b8f94, 0.13, 0.12, D + 2 * over, ex + s * 0.05, ey + 0.02, 0); this.box(0x8b8f94, 0.09, ey, 0.09, s * (W / 2 + 0.07), ey / 2, D / 2 - 0.12);
      for (const e of [-1, 1]) { const g2 = new THREE.BoxGeometry(L, 0.24, 0.06); g2.translate(s * L / 2, 0.02, e * (D / 2 + over + 0.01)); g2.rotateZ(-s * p); g2.translate(0, y + rise + 0.02, 0); this.geo('paint', g2, o.trim ?? 0x6d4526); }   // štítová prkna
    }
    this.box(_d.set(tile).multiplyScalar(0.8).getHex(), 0.3, 0.16, D + 2 * over + 0.04, 0, y + rise + 0.17, 0);   // hřebenáče
    for (const e of [-1, 1]) {   // štít
      const g = new THREE.BufferGeometry(), v = [[-W / 2, y, 0], [W / 2, y, 0], [0, y + rise, 0]]; if (e < 0) v.reverse();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap(q => [q[0], q[1], e * D / 2]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, e, 0, 0, e, 0, 0, e], 3));
      const S = o.wallUV || 2.4; g.setAttribute('uv', new THREE.Float32BufferAttribute(v.flatMap(q => [q[0] / S, q[1] / S]), 2)); g.setIndex([0, 1, 2]); this.geo(wallMat, g, wall);
    }
  }
  chimney(x, z, y, h) { this.box(0xffffff, 0.7, h, 0.7, x, y + h / 2, z, { mat: 'stone', uv: 2 }); this.box(0xb9b4a8, 0.9, 0.12, 0.9, x, y + h, z); for (const s of [-0.16, 0.16]) this.box(0x9c4a34, 0.2, 0.3, 0.2, x + s, y + h + 0.2, z); }
}
const PLASTER = [0xf2e8d0, 0xefd9a8, 0xe9c3a0, 0xd9e0d0, 0xf4f1ea, 0xc9d6de, 0xe8b88c], TILE = [0xb5533a, 0x9c4430, 0x7a4a3c, 0x6b6d72, 0xa8583a], SHUT = [0x3f6b46, 0x7a3a2a, 0x35566e, 0x6a4a2e];
const pick = (r, a) => a[Math.floor(r() * a.length)];

function familyHouse(b, r, x, z, ry) {
  const H = new House(b, x, z, ry), W = 7.6 + r() * 1.4, D = 9 + r() * 2.5, two = r() < 0.55, h = two ? 5.5 : 3.1, wall = pick(r, PLASTER), tile = pick(r, TILE), sh = r() < 0.7 ? pick(r, SHUT) : null, win = { shutter: sh, flowers: r() < 0.45 };
  H.box(wall, W, h, D, 0, h / 2, 0, { collide: true }); H.box(0xffffff, W + 0.12, 0.6, D + 0.12, 0, 0.3, 0, { mat: 'stone', uv: 2 });
  const rise = W * (0.36 + r() * 0.1); H.gable(W, D, h, rise, 0.6, tile, wall);
  if (two) for (const e of ['z', '-z']) H.on(e, W, D, 0xf3f1ea, 0, 2.9, W, 0.14, 0.05, 0.03);
  for (const y of two ? [1.75, 4.4] : [1.75]) {
    for (const f of ['x', '-x']) for (let k = 0; k < 3; k++) H.window(f, W, D, (k - 1) * D * 0.3, y, win);
    for (const f of ['z', '-z']) for (const s of [-1, 1]) if (!(f === 'z' && y < 2 && s < 0)) H.window(f, W, D, s * W * 0.26, y, win);
  }
  H.door('z', W, D, -W * 0.22, pick(r, [0x6b3a20, 0x2f5a44, 0x7a2520, 0x33485c]), { canopy: tile });
  for (const f of ['z', '-z']) H.window(f, W, D, 0, h + rise * 0.36, { w: 0.8, h: 0.95 });
  H.chimney(W * 0.2, -D * 0.22, h + rise * 0.35, rise * 0.65 + 0.9);
  // vikýř
  if (r() < 0.6) { const dy = h + rise * 0.3, dx = W * 0.27; H.box(wall, 1.7, 1.5, 1.7, dx, dy + 0.55, 0); H.box(tile, 2.3, 0.12, 2.1, dx + 0.12, dy + 1.38, 0, { rz: -0.12, mat: 'tiles', uv: 2.4 }); H.box(0xf3f1ea, 0.06, 1.0, 1.15, dx + 0.86, dy + 0.62, 0); H.box(0xffffff, 0.05, 0.82, 0.95, dx + 0.9, dy + 0.62, 0, { mat: 'glass' }); }
  // garáž
  if (r() < 0.5) { const gx = -W / 2 - 1.75; H.box(wall, 3.5, 2.6, 5.4, gx, 1.3, D / 2 - 3, { collide: true }); H.box(tile, 3.9, 0.16, 5.9, gx, 2.72, D / 2 - 3, { rz: 0.07, mat: 'tiles', uv: 2.4 }); H.box(0xdedad0, 2.7, 2.1, 0.08, gx, 1.07, D / 2 - 0.27); for (let k = 0; k < 4; k++) H.box(0xaaa69c, 2.7, 0.04, 0.03, gx, 0.45 + k * 0.45, D / 2 - 0.22); }
  return { W, D, H };
}
function chalet(b, r, x, z, ry) {
  const H = new House(b, x, z, ry), W = 9, D = 9.5 + r() * 1.5, wood = pick(r, [0x9a6236, 0x7d4d2a, 0xab7544]), tile = pick(r, [0x7a4a3c, 0x6b5a4c, 0x8f4632]);
  H.box(0xf4efe2, W, 2.8, D, 0, 1.4, 0, { collide: true }); H.box(0xffffff, W + 0.14, 0.9, D + 0.14, 0, 0.45, 0, { mat: 'stone', uv: 2 }); H.box(wood, W + 0.2, 2.6, D + 0.2, 0, 4.1, 0, { mat: 'planks', uv: 2, collide: true });
  H.gable(W + 0.2, D + 0.2, 5.4, 2.5, 1.25, tile, wood, 'planks', { wallUV: 2 });
  const flo = { flowers: true, shutter: 0x3f6b46 };
  for (const f of ['x', '-x']) for (let k = 0; k < 3; k++) { H.window(f, W, D, (k - 1) * D * 0.3, 1.8, { shutter: 0x3f6b46 }); H.window(f, W + 0.2, D + 0.2, (k - 1) * D * 0.3, 4.25, flo); }
  for (const s of [-1, 1]) { H.window('z', W, D, s * 2.9, 1.8, { shutter: 0x3f6b46 }); H.window('-z', W, D, s * 2.4, 1.8); H.window('-z', W + 0.2, D + 0.2, s * 2.4, 4.25, flo); H.window('z', W + 0.2, D + 0.2, s * 2.7, 4.35); }
  H.door('z', W, D, 0, 0x5a351c); H.door('z', W + 0.2, D + 0.2, 0, 0x6b3f22); H.window('z', W + 0.2, D + 0.2, 0, 6.5, { w: 0.9, h: 0.9 });
  // balkon s vyřezávaným zábradlím a truhlíky
  const bz = D / 2 + 0.75, dark = _d.set(wood).multiplyScalar(0.75).getHex();
  H.box(dark, W + 0.2, 0.16, 1.4, 0, 2.9, bz); H.box(dark, W + 0.2, 0.1, 0.12, 0, 3.95, bz + 0.62); H.box(dark, W + 0.2, 0.08, 0.1, 0, 3.15, bz + 0.62);
  for (let k = 0; k <= 26; k++) H.box(wood, 0.16, 0.8, 0.05, -W / 2 + k * W / 26, 3.55, bz + 0.62);
  for (const s of [-1, -0.33, 0.33, 1]) H.box(dark, 0.15, 5.5 - 2.9, 0.15, s * W / 2, 4.2, bz + 0.62);
  for (const s of [-1, 1]) for (let k = 0; k < 14; k++) H.box(pick(r, [0xd8324a, 0xe8452c, 0x4d7a30, 0xf0a0b8, 0x4d7a30]), 0.24, 0.24, 0.24, s * (0.9 + k * 0.23), 4.02 + r() * 0.1, bz + 0.76);
  H.chimney(-1.8, -1.5, 6.6, 2.2);
  // hranice dřeva
  for (let k = 0; k < 24; k++) { const g = new THREE.CylinderGeometry(0.14, 0.14, 0.9, 7).rotateZ(Math.PI / 2); g.translate(W / 2 + 0.55, 0.16 + Math.floor(k / 8) * 0.27, -D / 2 + 1 + (k % 8) * 0.3); H.geo('paint', g, pick(r, [0xb98f5c, 0xa57a48, 0x8a6238])); }
  return { W, D, H };
}
function barn(b, r, x, z, ry) {
  const H = new House(b, x, z, ry), W = 8.5, D = 11, red = pick(r, [0x8f3a2a, 0x7d5a3a, 0x6e4a30]), white = 0xe9e4d8;
  H.box(red, W, 4, D, 0, 2, 0, { mat: 'planks', uv: 2, collide: true }); H.box(0xffffff, W + 0.12, 0.5, D + 0.12, 0, 0.25, 0, { mat: 'stone', uv: 2 });
  H.gable(W, D, 4, 3.1, 0.55, pick(r, [0x6b6d72, 0x7a4a3c]), red, 'planks', { wallUV: 2, trim: white });
  for (const s of [-1, 1]) for (const e of [-1, 1]) H.box(white, 0.22, 4, 0.22, s * W / 2, 2, e * D / 2);
  for (const s of [-1, 1]) {   // vrata s kříži
    H.box(_d.set(red).multiplyScalar(0.8).getHex(), 1.75, 3, 0.1, s * 0.9, 1.5, D / 2 + 0.07, { mat: 'planks', uv: 2 });
    for (const [w, h, x1, y, rz] of [[1.75, 0.16, 0, 2.92, 0], [1.75, 0.16, 0, 0.1, 0], [1.75, 0.16, 0, 1.5, 0], [0.16, 3, 0.8, 1.5, 0], [0.16, 3, -0.8, 1.5, 0], [2.1, 0.13, 0, 2.2, 0.68], [2.1, 0.13, 0, 0.8, -0.68]]) H.box(white, w, h, 0.06, s * 0.9 + x1, y, D / 2 + 0.15, { rz: rz * s });
  }
  H.window('z', W, D, 0, 5.2, { w: 1.1, h: 1.1, frame: white }); for (const f of ['x', '-x']) for (let k = 0; k < 3; k++) H.window(f, W, D, (k - 1) * 3.3, 2.4, { w: 0.9, h: 0.8, frame: white });
  for (let k = 0; k < 4; k++) { const g = new THREE.CylinderGeometry(0.75, 0.75, 1.2, 16).rotateZ(Math.PI / 2); g.translate(W / 2 + 1.1, 0.75 + (k === 3 ? 1.28 : 0), k === 3 ? -1.6 : -3.2 + k * 1.6); H.geo('paint', g, 0xc9a552); }   // balíky slámy
  return { W, D, H };
}
function chapel(b, r, x, z, ry) {
  const H = new House(b, x, z, ry), W = 6.4, D = 10, wall = 0xf4efe0, tile = 0x9c4430;
  H.box(wall, W, 5, D, 0, 2.5, -1.5, { collide: true }); H.box(0xffffff, W + 0.14, 0.7, D + 0.14, 0, 0.35, -1.5, { mat: 'stone', uv: 2 });
  const N = new House(b, 0, 0, 0); N.m.copy(H.m).multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.5)); N.gable(W, D, 5, 3.6, 0.45, tile, wall);
  for (const f of ['x', '-x']) for (let k = 0; k < 3; k++) { N.window(f, W, D, (k - 1) * 2.9, 2.9, { w: 0.8, h: 2.2, frame: 0xd8d0bc }); const g = new THREE.CylinderGeometry(0.4, 0.4, 0.08, 14).rotateZ(Math.PI / 2); g.translate((f === 'x' ? 1 : -1) * (W / 2 + 0.06), 4, (f === 'x' ? -1 : 1) * (k - 1) * 2.9); N.geo('glass', g, 0xffffff); }
  const T = 3.2, tz = D / 2 - 1.5 + 1; H.box(wall, T, 11, T, 0, 5.5, tz, { collide: true }); H.box(0xffffff, T + 0.14, 0.8, T + 0.14, 0, 0.4, tz, { mat: 'stone', uv: 2 });
  for (const y of [4.4, 8.2, 11]) H.box(0xd8d0bc, T + 0.3, 0.2, T + 0.3, 0, y, tz);
  const sp = new THREE.ConeGeometry(T * 0.82, 5.4, 4, 1).rotateY(Math.PI / 4); sp.translate(0, 13.75, tz); H.geo('tiles', sp, 0x5d7f6c, true);   // měděná věž
  H.box(0xd4b04a, 0.1, 1.3, 0.1, 0, 17, tz); H.box(0xd4b04a, 0.7, 0.1, 0.1, 0, 17.2, tz);
  for (const [dx, dz, a] of [[0, 1, 0], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) {   // hodiny a okna zvonice
    const face = new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24).rotateX(Math.PI / 2).rotateY(a); face.translate(dx * (T / 2 + 0.05), 7.2, tz + dz * (T / 2 + 0.05)); H.geo('paint', face, 0xfaf7ee);
    for (const [len, ang] of [[0.55, 0.5], [0.38, 2.3]]) { const g = new THREE.BoxGeometry(0.06, len, 0.05).translate(0, len / 2, 0).rotateZ(ang).rotateY(a); g.translate(dx * (T / 2 + 0.12), 7.2, tz + dz * (T / 2 + 0.12)); H.geo('paint', g, 0x1c1c1c); }
    for (const q of [-0.5, 0.5]) H.box(0x2b2622, dz ? 0.6 : 0.08, 1.7, dz ? 0.08 : 0.6, dx * (T / 2 + 0.02) + (dz ? q : 0), 9.7, tz + dz * (T / 2 + 0.02) + (dz ? 0 : q));
  }
  const E = new House(b, 0, 0, 0); E.m.copy(H.m).multiply(new THREE.Matrix4().makeTranslation(0, 0, tz)); E.door('z', T, T, 0, 0x5a351c);
  return { W, D: D + 3, H };
}
export function village(b, r, tile) {
  const t = r(), one = t < 0.62;
  const yaw = () => (r() - 0.5) * 0.24;   // průčelím k cestičce a brance
  if (t < 0.09) chapel(b, r, 0, -2, 0);
  else if (one) { const k = r(); if (k < 0.45) chalet(b, r, 0, -1, yaw()); else if (k < 0.62) barn(b, r, 0, 0, yaw()); else familyHouse(b, r, 1.5, -1, yaw()); }
  else { familyHouse(b, r, -9.2, (r() - 0.5) * 7, yaw()); (r() < 0.45 ? chalet : r() < 0.3 ? barn : familyHouse)(b, r, 9.6, (r() - 0.5) * 7, yaw()); }
  // zahrada: laťkový plot, cestička, keře, stromy
  const F = new House(b, 0, 0, 0), z = 15.5, col = pick(r, [0xf1eee4, 0x8a6238, 0x7a5a3c]), g = one ? 0 : -9;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -17 : g + 1.2, x1 = s < 0 ? g - 1.2 : 17; for (const y of [0.4, 0.85]) F.box(col, x1 - x0, 0.08, 0.05, (x0 + x1) / 2, y, z);
    for (let x = x0; x <= x1; x += 0.36) F.box(col, 0.13, 1.05, 0.04, x, 0.55, z + 0.04);
    for (const x of [x0, x1]) F.box(col, 0.16, 1.25, 0.16, x, 0.62, z);
  }
  for (let k = 0; k < 7; k++) F.box(0xffffff, 1.3, 0.06, 0.95, g + (r() - 0.5) * 0.15, 0.04, z - 0.2 - k * 1.1, { mat: 'stone', uv: 2 });
  for (let i = 0; i < 5; i++) plant(b, r, 'shrub', (i - 2) * 6.6 + (r() - 0.5) * 2, 13.8 + r(), 0.7 + r() * 0.4);
  plant(b, r, pick(r, ['oak', 'linden', 'maple']), -15 + r() * 2, -15 + r() * 3, 0.85 + r() * 0.3); plant(b, r, pick(r, ['linden', 'birch', 'spruce']), 14 + r() * 2, -15 + r() * 3, 0.8 + r() * 0.3);
}

// ------------------------------------------------------------------ tribuna s diváky (čelem k +z)
let seatGeo = null;
export function grandstand(b, r) {
  const F = new House(b, 0, 0, 0), team = pick(r, [0x2f62a8, 0xb8322a, 0x2f7a4c]);
  for (let k = 0; k < 5; k++) { const h = 1 + k * 1.1, z = 10 - k * 2.2; b.box('concrete', 34, h, 2.2, 0, h / 2, z); F.box(k % 2 ? team : 0xe9e6de, 33, 0.09, 0.55, 0, h + 0.42, z - 0.5); F.box(k % 2 ? team : 0xe9e6de, 33, 0.45, 0.07, 0, h + 0.68, z - 0.78); }
  // diváci: nízký model (tělo, hlava, někdy ruce nahoře); fáze poskakování je v souřadnici textury
  const G = new Geo(), body = new THREE.CylinderGeometry(0.2, 0.17, 0.75, 6, 1, true).translate(0, 0.42, 0), head = new THREE.IcosahedronGeometry(0.135, 0).translate(0, 0.96, 0), arm = new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0, 1.0, 0), cap = new THREE.CylinderGeometry(0.1, 0.15, 0.1, 6).translate(0, 1.07, 0);
  const SHIRT = [0xd94f3d, 0xf2c14e, 0x3b82c4, 0xe8e8e8, 0x5fae57, 0x8a5aa8, 0x24272c, 0xe88a3a, team, team], SKIN = [0xe6b893, 0xd9a07a, 0xb57a52, 0xf0c8a8, 0x7a4e34], HAIR = [0x2a1d14, 0x5a3a20, 0xc9a24c, 0x8f8f8f, 0x1a1a1a];
  for (let k = 0; k < 5; k++) for (let x = -16; x <= 16; x += 0.66) {
    if (r() > (detail.low ? 0.6 : 0.86) || Math.abs(Math.abs(x) - 5.5) < 0.5) continue;   // volná místa a uličky
    const ph = r(), y = 1 + k * 1.1 + 0.02, z = 10 - k * 2.2 - 0.32 + (r() - 0.5) * 0.15, px = x + (r() - 0.5) * 0.18, put = (g, c) => { const q = g.clone().translate(px, y, z); G.add(q, c, ph, 0); };
    put(body, pick(r, SHIRT)); put(head, pick(r, SKIN)); put(cap, r() < 0.3 ? team : pick(r, HAIR));
    if (!detail.low && r() < 0.22) for (const s of [-1, 1]) { const a = arm.clone().rotateZ(-s * 0.35).translate(s * 0.05, 0, 0); put(a, pick(r, SKIN)); }
  }
  b.add('people', G.build(), false);
  // konstrukce: sloupy, příhradové vazníky, střecha, zadní stěna, zábradlí, reklamní pás, vlajky
  for (const x of [-16.5, -8.25, 0, 8.25, 16.5]) {
    F.box(0xdfe3e6, 0.32, 10.6, 0.32, x, 5.3, -1.1, { collide: Math.abs(x) > 16 }); F.box(0xc4c9ce, 0.16, 0.16, 13.6, x, 10.95, 5.4, { rx: 0.1 }); F.box(0xc4c9ce, 0.14, 0.14, 13.2, x, 10.25, 5.3, { rx: 0.05 });
    for (let k = 0; k < 7; k++) F.box(0xc4c9ce, 0.08, 0.95, 0.08, x, 10.75 - k * 0.12, -0.6 + k * 1.95, { rx: k % 2 ? 0.75 : -0.75 });
  }
  const roof = new THREE.BoxGeometry(35, 0.18, 14); roof.rotateX(0.1); roof.translate(0, 11.35, 5.5); b.add('paint', paint(roof, 0xe9ecef), false);
  F.box(team, 35.1, 0.7, 0.12, 0, 10.65, 12.45); F.box(0xd6dade, 34, 6, 0.14, 0, 8, -1.15); F.box(team, 34, 0.8, 0.16, 0, 9.4, -1.14);
  for (const y of [1.55, 2.0]) F.box(0xdfe3e6, 34, 0.06, 0.06, 0, y, 11.05); for (let x = -17; x <= 17; x += 2.125) F.box(0xdfe3e6, 0.06, 1.05, 0.06, x, 1.5, 11.05);
  for (let k = 0; k < 8; k++) F.box([0xf2f2f2, 0xf2c14e, 0x24272c, 0xd94f3d][k % 4], 4.1, 0.8, 0.05, -14.9 + k * 4.25, 0.52, 11.14);
  for (let k = 0; k < 7; k++) { const x = -15 + k * 5; F.box(0xdfe3e6, 0.07, 2.6, 0.07, x, 12.3, -0.9); F.box([0xd94f3d, 0xf2f2f2, 0x3b82c4, 0xf2c14e][k % 4], 1.3, 0.75, 0.03, x + 0.68, 13.2, -0.9, { ry: 0.25 }); }
}

// ------------------------------------------------------------------ břehy, jezírko, billboard, zeď
export function reeds(b, r, x, z, n = 14, spread = 1.1) {
  const G = new Geo();
  for (let k = 0; k < n; k++) {
    const g = new THREE.ConeGeometry(0.045, 1.0 + r() * 0.9, 3, 1, true), h = g.parameters.height; g.translate(0, h / 2, 0); g.rotateZ((r() - 0.5) * 0.35); g.rotateY(r() * TAU); const dx = (r() - 0.5) * 2 * spread, dz = (r() - 0.5) * 2 * spread; g.translate(x + dx, 0, z + dz); G.add(g, pick(r, [0x6f8a3c, 0x86984a, 0x5d7a34]));
    if (r() < 0.35) { const q = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 5).translate(x + dx, h * 0.96, z + dz); G.add(q, 0x5a3a20); }
  }
  b.add('paint', G.build(), false);
}
export function riverBanks(b, r, at) {   // at(s, t) → [x, z]: s = strana ±1, t = 0–1 podél břehu
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
    const [x, z] = at(s, (k + r()) / 7), t = r(); if (t < 0.45) reeds(b, r, x, z, 9 + Math.floor(r() * 9)); else if (t < 0.85) { rock(b, r, x, z, 0.3 + r() * 0.5); rock(b, r, x + 0.8, z + 0.5 * (r() - 0.5), 0.2 + r() * 0.25); } else plant(b, r, 'shrub', x, z, 0.8);
  }
}
export function lakeside(b, r) {
  for (let k = 0; k < 16; k++) { const a = (k + r() * 0.6) / 16 * TAU; if (a > 1.2 && a < 1.95) continue; const R = 16.3 + r() * 0.8, x = Math.cos(a) * R, z = Math.sin(a) * R; if (r() < 0.6) reeds(b, r, x, z, 14); else rock(b, r, x, z, 0.35 + r() * 0.55); }
  const F = new House(b, 0, 0, 0);
  for (let k = 0; k < 16; k++) F.box(0x8a6a48, 1.8, 0.07, 0.36, 0, 0.55, 17.4 - k * 0.42); for (const s of [-1, 1]) for (const z of [17, 14.2, 11.4]) F.box(0x5d452e, 0.18, 1.5, 0.18, s * 0.85, 0.35, z);   // molo
  const boat = new THREE.SphereGeometry(1, 14, 8, 0, TAU, Math.PI / 2, Math.PI / 2).scale(0.75, 0.55, 1.9); boat.translate(2.3, 0.42, 12.6); b.add('paint', paint(boat, 0x2f62a8), false); F.box(0xe9e4d8, 1.46, 0.07, 0.3, 2.3, 0.4, 12.4); F.box(0xb98f5c, 1.3, 0.05, 2.6, 2.3, 0.2, 12.6);
  for (let k = 0; k < 14; k++) { const a = r() * TAU, R = 7 + r() * 7.5, x = Math.cos(a) * R, z = Math.sin(a) * R; if (Math.abs(x) < 4 && z > 9) continue; const g = new THREE.CircleGeometry(0.28 + r() * 0.25, 12, 0.3, 5.7).rotateX(-Math.PI / 2).rotateY(r() * 6); g.translate(x, 0.11, z); b.add('paint', paint(g, pick(r, [0x4d7a30, 0x5f8f3c])), false); if (r() < 0.3) F.box(0xf4d6e2, 0.16, 0.12, 0.16, x, 0.18, z, { ry: 0.7 }); }
  plant(b, r, 'birch', -17.6, -15, 0.95); plant(b, r, 'linden', 16.5, -16, 0.9);
}
export function billboardFrame(b) {
  const F = new House(b, 0, 0, 0);
  for (const x of [-6, 6]) { F.box(0xffffff, 1.4, 0.5, 2.2, x, 0.2, 0, { mat: 'stone', uv: 2 }); for (const s of [-1, 1]) F.box(0x7d838a, 0.14, 5.2, 0.14, x, 2.4, s * 0.62, { rx: -s * 0.18 }); for (let k = 0; k < 3; k++) F.box(0x7d838a, 0.1, 0.1, 1.5 - k * 0.3, x, 0.9 + k * 0.9, 0); }
  for (const s of [1, -1]) { F.box(0xc4c9ce, 16.9, 0.18, 0.12, 0, 9.45, s * 0.54); F.box(0xc4c9ce, 16.9, 0.18, 0.12, 0, 3.15, s * 0.54); for (const x of [-8.35, 8.35]) F.box(0xc4c9ce, 0.18, 6.4, 0.12, x, 6.3, s * 0.54);
    F.box(0x7d838a, 16.4, 0.06, 0.8, 0, 2.9, s * 0.95); for (let k = 0; k < 5; k++) { const x = -6.8 + k * 3.4; F.box(0x55595e, 0.06, 0.06, 1.3, x, 9.75, s * 1.0); F.box(0x3a3d41, 0.55, 0.16, 0.28, x, 9.68, s * 1.65, { rx: s * 0.4 }); } }
}

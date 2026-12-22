// Příroda: mraky, povrch krajiny (louka, les, skála, sníh), 3D tráva kolem kamery a stromy.
// Vše procedurální – jediná textura šumu, zbytek počítá grafická karta.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const wind = { value: 0 };     // čas pro vítr a mraky (s)

// opakovatelný šum: R = měkký (fbm), G = jiný fbm, B = jemné zrno
let _noise = null;
export function noiseTexture() {
  if (_noise) return _noise;
  const N = 256, data = new Uint8Array(N * N * 4);
  const h = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const lat = [];
  const grid = (per, s) => (lat[s * 1000 + per] ||= Float32Array.from({ length: per * per }, (_, i) => h(i % per, i / per | 0, s)));
  const f = t => t * t * (3 - 2 * t);
  const fbm = (x, y, s) => {
    let sum = 0, a = 0.5, per = 4;
    for (let o = 0; o < 6; o++, a *= 0.5, per *= 2) {
      const g = grid(per, s), X = x * per, Y = y * per, xi = X | 0, yi = Y | 0, u = f(X - xi), v = f(Y - yi), x1 = (xi + 1) % per, y1 = (yi + 1) % per;
      sum += a * ((g[yi * per + xi] * (1 - u) + g[yi * per + x1] * u) * (1 - v) + (g[y1 * per + xi] * (1 - u) + g[y1 * per + x1] * u) * v);
    }
    return sum;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    data[i] = fbm(x / N, y / N, 1) * 255; data[i + 1] = fbm(x / N, y / N, 2) * 255; data[i + 2] = h(x, y, 3) * 255; data[i + 3] = 255;
  }
  const t = _noise = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// velké barevné skvrny louky – stejné pro zem i stébla, aby tráva splynula s podkladem
const MACRO = `uniform sampler2D tNoise;
  vec3 macroTint(vec2 p){ float a = texture2D(tNoise, p / 610.0).r, b = texture2D(tNoise, p / 130.0).g;
    return mix(vec3(0.74, 0.80, 0.70), vec3(1.28, 0.98, 0.82), smoothstep(0.34, 0.66, a)) * (0.62 + 0.76 * b); }\n`;

// ------------------------------------------------------------------ krajina
export function terrainMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1 });
  m.onBeforeCompile = s => {
    s.uniforms.tNoise = { value: noiseTexture() };
    s.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normal;');
    s.fragmentShader = 'varying vec3 vWP; varying vec3 vWN;\n' + MACRO + s.fragmentShader.replace('#include <map_fragment>', `
      vec2 wp = vWP.xz; float dist = length(vWP - cameraPosition);
      // dvě měřítka textury přes sebe, ať se vzorek viditelně neopakuje
      vec3 near = texture2D(map, wp / 9.0).rgb, far = texture2D(map, wp.yx / 41.0).rgb;
      vec3 col = mix(near, far, 0.35 + 0.4 * smoothstep(15.0, 120.0, dist)) * macroTint(wp);
      if (vWP.y > 1.0) {
        float n1 = texture2D(tNoise, wp / 330.0).r, n2 = texture2D(tNoise, wp / 71.0).g, n3 = texture2D(tNoise, vec2(wp.x + wp.y, vWP.y * 3.0) / 160.0).r;
        n2 = mix(n2, texture2D(tNoise, (wp + vWP.y) / 19.0).r, 0.35);
        float h = vWP.y + (n1 - 0.5) * 130.0 + (n2 - 0.5) * 60.0, slope = 1.0 - normalize(vWN).y;
        vec3 forest = vec3(0.030, 0.066, 0.026) * (0.45 + 1.5 * n2), rock = mix(vec3(0.125, 0.115, 0.105), vec3(0.30, 0.275, 0.245), smoothstep(0.3, 0.7, n3)) * (0.6 + 0.8 * n2);
        vec3 alp = vec3(0.105, 0.135, 0.050) * (0.6 + 0.8 * n1);
        col = mix(col, forest, smoothstep(12.0, 55.0, h));
        col = mix(col, alp, smoothstep(175.0, 235.0, h));
        col = mix(col, rock, max(smoothstep(0.24, 0.40, slope + (n2 - 0.5) * 0.22), smoothstep(270.0, 340.0, h)));
        col = mix(col, vec3(0.60, 0.66, 0.75), smoothstep(375.0, 420.0, h) * (1.0 - smoothstep(0.42, 0.62, slope)));
      }
      diffuseColor.rgb = col;`);
  };
  return m;
}

// ------------------------------------------------------------------ mraky (kopule s kupovitou oblačností)
export function makeClouds(sunDir) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { tNoise: { value: noiseTexture() }, time: wind, sun: { value: sunDir } },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D tNoise; uniform float time; uniform vec3 sun; varying vec3 vP;
      float dens(vec2 p){ p += vec2(time * 0.0009, time * 0.0004);
        float base = texture2D(tNoise, p * 0.11).r, det = texture2D(tNoise, p * 0.47 + 0.3).g, fine = texture2D(tNoise, p * 1.9).r;
        return base * 0.62 + det * 0.27 + fine * 0.13; }
      void main(){
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vP - cameraPosition);
        if (d.y < 0.015) discard;
        vec2 p = d.xz / (d.y + 0.10);
        float v = dens(p), a = smoothstep(0.525, 0.66, v);
        // osvětlení: hustota směrem ke slunci = stín uvnitř mraku; tenké okraje proti slunci svítí
        float v2 = dens(p + normalize(sun.xz) * 0.16), sh = clamp(0.5 + (v - v2) * 5.0, 0.0, 1.0);
        float rim = pow(max(dot(d, sun), 0.0), 10.0) * (1.0 - a);
        vec3 c = mix(vec3(0.42, 0.49, 0.60), vec3(1.02, 0.99, 0.95), sh * (1.0 - 0.45 * smoothstep(0.60, 0.75, v))) + rim * vec3(0.7, 0.66, 0.58);
        float hz = smoothstep(0.015, 0.20, d.y);
        gl_FragColor = vec4(mix(vec3(0.50, 0.60, 0.74), c, hz), a * 0.92 * hz);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.BackSide,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(5200, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  m.renderOrder = -10; m.frustumCulled = false;
  return m;
}

// ------------------------------------------------------------------ vozovka a voda
// velké nepravidelnosti barvy podle polohy ve světě – dlouhá rovná silnice pak nevypadá jako opakovaná dlaždice
export function weathered(m, amount = 1) {
  m.onBeforeCompile = s => {
    s.uniforms.tNoise = { value: noiseTexture() };
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'varying vec3 vWP; uniform sampler2D tNoise;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wq = vWP.xz + vWP.y * vec2(0.7, 0.4);
        float wn = texture2D(tNoise, wq / 53.0).r * 0.6 + texture2D(tNoise, wq / 11.0).g * 0.4;
        diffuseColor.rgb *= 1.0 + (wn - 0.48) * ${(1.3 * amount).toFixed(2)};`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (wn - 0.52) * ${(0.8 * amount).toFixed(2)}, 0.05, 1.0);`);
  };
  m.customProgramCacheKey = () => 'weathered' + amount;
  return m;
}
// jemná zrnitost povrchu jako normálová mapa
export function grainNormals(strength, repeat) {
  const N = 256, h = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 9000; k++) {   // kamínky různé velikosti
    const x = rnd() * N, y = rnd() * N, r = 1 + rnd() * 2.2, a = rnd();
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const q = 1 - (i * i + j * j) / (r * r); if (q <= 0) continue;
      const o = ((y + j + N) % N | 0) * N + ((x + i + N) % N | 0); h[o] = Math.max(h[o], a * Math.sqrt(q));
    }
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * strength, dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * strength, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 4;
    d[o] = 127.5 - dx / l * 127.5; d[o + 1] = 127.5 - dy / l * 127.5; d[o + 2] = 127.5 + 127.5 / l; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
export function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0f3d4c, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.93 });
  m.onBeforeCompile = s => {
    s.uniforms.tNoise = { value: noiseTexture() }; s.uniforms.time = wind;
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = `varying vec3 vWP; uniform sampler2D tNoise; uniform float time;
      float wave(vec2 p){ return texture2D(tNoise, p / 26.0 + vec2(time * 0.016, time * 0.007)).r + 0.45 * texture2D(tNoise, p.yx / 9.0 - vec2(time * 0.021, time * 0.012)).g; }\n` + s.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        float w0 = wave(vWP.xz), fade = 1.0 / (1.0 + length(vViewPosition) * 0.02);
        vec3 wN = normalize(vec3((w0 - wave(vWP.xz + vec2(0.25, 0.0))) * 1.1 * fade, 1.0, (w0 - wave(vWP.xz + vec2(0.0, 0.25))) * 1.1 * fade));
        normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`);
  };
  return m;
}

// ------------------------------------------------------------------ 3D tráva
// Trsy stébel v okolí kamery; při pohybu se „přelévají“ dopředu (poloha se skládá v shaderu, na procesor nic nezbývá).
// Kde je silnice nebo jiný dílek, tráva neroste – určuje to maska = pohled na trať shora.
const MASK = 2048, SPAN = 1700;
export class Grass {
  constructor(scene, count, radius) {
    this.scene = scene; this.radius = radius;
    this.center = { value: new THREE.Vector2() };
    this.mask = { value: null };
    const pos = [], idx = [];
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 7; k++) {   // trs: stébla různě natočená a ohnutá
      const a = k / 7 * 6.283 + rnd(), r = 0.05 + rnd() * 0.24, x = Math.cos(a) * r, z = Math.sin(a) * r, b = rnd() * 6.283;
      const w = 0.018 + rnd() * 0.012, H = 0.55 + rnd() * 0.45, lx = Math.cos(a) * (0.1 + rnd() * 0.2), lz = Math.sin(a) * (0.1 + rnd() * 0.2), dx = Math.cos(b) * w, dz = Math.sin(b) * w, o = pos.length / 3;
      pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x - dx * 0.7 + lx * 0.3, H * 0.55, z - dz * 0.7 + lz * 0.3, x + dx * 0.7 + lx * 0.3, H * 0.55, z + dz * 0.7 + lz * 0.3, x + lx, H, z + lz);
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const S = radius * 2, off = new Float32Array(count * 2), rr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { off[i * 2] = rnd() * S; off[i * 2 + 1] = rnd() * S; rr[i * 3] = rnd() * 6.283; rr[i * 3 + 1] = rnd(); rr[i * 3 + 2] = rnd(); }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
    g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rr, 3));
    g.instanceCount = count;
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tNoise: { value: noiseTexture() }, uC: this.center, uS: { value: S }, uMask: this.mask, time: wind });
      s.vertexShader = `attribute vec2 aOff; attribute vec3 aRnd; uniform vec2 uC; uniform float uS, time; uniform sampler2D uMask; varying vec3 vCol;\n` + MACRO + s.vertexShader
        .replace('#include <begin_vertex>', `
          vec2 o = aOff + floor((uC - aOff) / uS + 0.5) * uS;
          float edge = 1.0 - smoothstep(0.70, 1.0, distance(o, uC) / (uS * 0.5));
          float free = 1.0 - step(0.015, texture2D(uMask, vec2(o.x, -o.y) / ${SPAN.toFixed(1)} + 0.5).r);
          float patchy = texture2D(tNoise, o / 47.0).r;
          float hg = edge * free * (0.14 + 0.20 * aRnd.y) * (0.45 + 1.15 * patchy);
          float cs = cos(aRnd.x), sn = sin(aRnd.x), ty = position.y;
          vec3 transformed = vec3(cs * position.x + sn * position.z, ty * hg, -sn * position.x + cs * position.z);
          float gust = sin(time * 1.9 + o.x * 0.22 + o.y * 0.16) * 0.5 + sin(time * 4.3 + aRnd.x * 3.0) * 0.18 + 0.35;
          transformed.xz += vec2(0.8, 0.45) * gust * ty * ty * hg * 0.55 + o;
          if (hg < 0.02) transformed.y = -5.0;
          vCol = vec3(0.112, 0.200, 0.046) * macroTint(o) * mix(0.62, 1.55, ty) * (0.85 + 0.3 * aRnd.z);
          vCol = mix(vCol, vec3(dot(vCol, vec3(0.6))) * vec3(1.35, 1.15, 0.6), step(0.86, aRnd.z) * 0.6 * ty);`);
      s.fragmentShader = 'varying vec3 vCol;\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vCol;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  // střed porostu kousek před kamerou (za ní by se kreslil zbytečně)
  follow(cam) {
    const e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, k = this.radius * 0.72;
    this.center.value.set(cam.position.x - e[8] / l * k, cam.position.z - e[10] / l * k);
    this.mesh.visible = !!this.mask.value && cam.position.y < 45;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
// maska: vše, co je z tratě vidět shora, bíle
export function renderMask(renderer, group, rt) {
  rt ||= new THREE.WebGLRenderTarget(MASK, MASK, { format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 1000);
  cam.up.set(0, 0, -1); cam.position.set(0, 500, 0); cam.lookAt(0, 0, 0); cam.layers.enableAll();
  const s = new THREE.Scene();
  s.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
  s.children.push(group);   // jen vypůjčit – skupina zůstává ve své scéně
  const old = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(s, cam);
  renderer.setRenderTarget(old); renderer.setClearColor(col, alpha);
  s.overrideMaterial.dispose(); s.children.length = 0;
  return rt;
}

// ------------------------------------------------------------------ stromy
// obarvení vrcholů odspodu nahoru (dole ve stínu koruny tmavší)
export function shadeY(g, y0, y1, lo, hi) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color(lo), b = new THREE.Color(hi), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { k.lerpColors(a, b, THREE.MathUtils.clamp((p.getY(i) - y0) / (y1 - y0), 0, 1)); k.toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// smrk pro vzdálený les: pět pater s roztřepeným okrajem (cípy větví) a kmen
export function spruceGeometry() {
  const tier = (r, h, y, turn) => {
    const g = new THREE.ConeGeometry(r, h, 10, 1, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = i % 11 % 2 ? 0.66 : 1; p.setXYZ(i, p.getX(i) * k, p.getY(i) + (k < 1 ? h * 0.2 : 0), p.getZ(i) * k); }
    g.rotateY(turn); g.computeVertexNormals(); return shadeY(g.translate(0, y, 0), y - h / 2, y + h / 2, 0x142c19, 0x558443);
  };
  const trunk = shadeY(new THREE.CylinderGeometry(0.22, 0.4, 2.4, 5, 1, true).translate(0, 1.1, 0), 0, 3, 0x3a2818, 0x3a2818);
  return mergeGeometries([tier(2.8, 3.4, 3.2, 0), tier(2.35, 3.2, 4.9, 0.3), tier(1.85, 3.0, 6.6, 0.6), tier(1.35, 2.7, 8.2, 0.1), tier(0.8, 2.3, 9.7, 0.4), trunk]);
}
// listnáč pro vzdálený les: hrbolatá koruna ze tří chuchvalců
export function roundTreeGeometry() {
  const blob = (r, x, y, z, seed) => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + 0.17 * Math.sin(X * 3.1 / r + seed) * Math.sin(Z * 3.7 / r + seed) + 0.1 * Math.sin(Y * 5 / r + seed); p.setXYZ(i, X * k, Y * k * 0.85, Z * k); }
    g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2)); g.setIndex(Array.from({ length: p.count }, (_, i) => i)); g.computeVertexNormals(); return shadeY(g.translate(x, y, z), 2.2, 8, 0x26421a, 0x7f9f48);
  };
  const trunk = shadeY(new THREE.CylinderGeometry(0.25, 0.42, 3.4, 5, 1, true).translate(0, 1.6, 0), 0, 3, 0x4a3828, 0x4a3828);
  return mergeGeometries([blob(2.5, -0.9, 4.6, 0.3, 1), blob(2.3, 1.2, 4.9, -0.6, 4), blob(2.1, 0.1, 6.4, 0.2, 8), trunk]);
}

// Textura listí 1024 × 512: vlevo trs listů, uprostřed smrková větev (dole u kmene, nahoře špička), vpravo plný proužek.
// Jen odstíny šedé a průhlednost – barvu dávají vrcholy. LEAF_UV = výřezy [u0, v0, u1, v1].
export const LEAF_UV = [[0.005, 0.01, 0.495, 0.99], [0.51, 0.01, 0.965, 0.99], [0.988, 0.5]];
let _leaf = null;
function leafTexture() {
  if (_leaf) return _leaf;
  const W = 1024, Hh = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d', { willReadFrequently: true });
  let s = 77; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  // trs: větvičky a stovky lístků, pozdější (vrchní) jsou světlejší
  g.strokeStyle = 'rgb(90,90,90)'; g.lineWidth = 4; for (let k = 0; k < 9; k++) { const a = r() * 6.28; g.beginPath(); g.moveTo(256, 256); g.quadraticCurveTo(256 + Math.cos(a + 0.4) * 110, 256 + Math.sin(a + 0.4) * 110, 256 + Math.cos(a) * 195, 256 + Math.sin(a) * 195); g.stroke(); }
  for (let k = 0; k < 430; k++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * (190 + 38 * Math.sin(a * 5 + 1)), x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, L = 15 + r() * 13, v = 120 + 95 * k / 430 + r() * 40 | 0;
    g.save(); g.translate(x, y); g.rotate(a + (r() - 0.5) * 2.2); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(-L * 0.1, -L * 0.62, L, 0); g.quadraticCurveTo(-L * 0.1, L * 0.62, -L, 0); g.fill();
    g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L * 0.8, 0); g.stroke(); g.restore();
  }
  // smrková větev: hlavní prut, postranní větvičky, jehličí
  const ox = 522, bw = 466, cx = ox + bw / 2; g.save(); g.beginPath(); g.rect(ox, 0, bw, Hh); g.clip();
  const needles = (x0, y0, x1, y1, len) => { const n = Math.hypot(x1 - x0, y1 - y0) / 2.6, a = Math.atan2(y1 - y0, x1 - x0); g.strokeStyle = 'rgb(80,72,64)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); for (let i = 0; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = len * (0.75 + r() * 0.5) * (1 - 0.35 * t); for (const sd of [-1, 1]) { const v = 120 + r() * 125 | 0, b = a + sd * (0.75 + r() * 0.35); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); } } };
  for (let k = 0; k < 15; k++) { const t = k / 15, y = 500 - t * 440, L = 215 * (1 - t * 0.8) * (k === 0 ? 0.7 : 1); for (const sd of [-1, 1]) needles(cx, y, cx + sd * L, y - L * (0.42 + r() * 0.2), 24); }
  needles(cx, 511, cx, 16, 26); g.restore();
  g.fillStyle = 'rgb(205,205,205)'; g.fillRect(996, 0, 28, Hh);
  // průhledné body dostanou střední šeď, jinak by okraje listů v dálce tmavly
  const d = g.getImageData(0, 0, W, Hh), a = new Uint8Array(d.data.buffer.slice(0)), out = new Uint8Array(a.length);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((Hh - 1 - y) * W + x) * 4; if (a[i + 3] < 8) { out[o] = out[o + 1] = out[o + 2] = 165; out[o + 3] = 0; } else { out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = a[i + 3]; } }
  const t = _leaf = new THREE.DataTexture(out, W, Hh); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// listí: karty s průhlednou texturou, barva z vrcholů, pohupování ve větru (podle výšky nad zemí)
export function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true });
  m.onBeforeCompile = s => {
    s.uniforms.time = wind;
    s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float sw = max(position.y - 1.5, 0.0) * 0.02;
      transformed.x += sin(time * 1.6 + position.x * 0.35 + position.z * 0.2) * sw + sin(time * 4.3 + position.y * 3.0 + position.x * 2.0) * 0.018; transformed.z += cos(time * 1.3 + position.z * 0.4) * sw * 0.7;`);
    s.fragmentShader = s.fragmentShader
      // zmenšeninám textury v dálce ubývá krytí – dorovnat, aby stromy neřídly
      .replace('#include <alphatest_fragment>', `{ vec2 tx = vMapUv * vec2(1024.0, 512.0); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); diffuseColor.a *= 1.0 + lod * 0.28; }
        #include <alphatest_fragment>`)
      // normála vždy ven z koruny (i na rubu karty), trocha prosvítání proti slunci
      .replace('#include <normal_fragment_maps>', `normal = normalize(vNormal); nonPerturbedNormal = normal;
        diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(-0.55, 0.2, dot(normal, normalize(vViewPosition))));   // spodní a vnitřní strany listů jsou ve stínu`);
  };
  return m;
}
// diváci: část jich poskakuje (fáze je v souřadnici u)
export function peopleMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, defines: { USE_UV: '' } });
  m.onBeforeCompile = s => {
    s.uniforms.time = wind;
    s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = fract(uv.x * 13.7); transformed.y += step(0.45, k) * abs(sin(time * (3.2 + 2.2 * k) + uv.x * 6.28)) * 0.16; transformed.x += sin(time * 1.7 + uv.x * 40.0) * 0.03;`);
  };
  return m;
}

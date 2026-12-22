// Renderer, obloha, světla, terén s horami, kouř pneumatik a stopy smyku.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { makeMaterials } from './materials.js';
import { Post } from './post.js';
import { wind, noiseTexture, terrainMaterial, makeClouds, Grass, renderMask, spruceGeometry, roundTreeGeometry } from './nature.js';
import { detail } from './scenery.js';
import { HALF_MAP, FENCE } from './track.js';

function valueNoise(seed = 1) {
  const p = new Uint8Array(512);
  let s = seed;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const h = (x, y) => p[p[x & 255] + (y & 255)] / 255;
  const f = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = f(x - xi), yf = f(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

// kvalita grafiky: post = úpravy obrazu (záře, barvy), dpr = strop rozlišení, shadow = velikost mapy stínů,
// grass = [počet trsů, dosah v m], forest = podíl stromů vzdáleného lesa
export const QUALITY = [
  { name: 'Nízká', post: false, dpr: 2, shadow: 2048, grass: null, forest: 0.5 },
  { name: 'Střední', post: true, dpr: 1.25, shadow: 2048, grass: [9000, 26], forest: 0.75 },
  { name: 'Vysoká', post: true, dpr: 2, shadow: 4096, grass: [30000, 42], forest: 1 },
];

export class World {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.2, 6000);
    this.M = makeMaterials(r);

    // obloha + prostředí pro odrazy
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(215));
    const sky = new Sky();
    sky.scale.setScalar(20000);
    const u = sky.material.uniforms;
    u.turbidity.value = 4; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    u.sunPosition.value.copy(this.sunDir);
    // sytější a tmavší modř (původní obloha se přeexponovala do bíla)
    sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );',
      'float skyL = dot(retColor, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(max(mix(vec3(skyL), retColor, 1.45), 0.0) * vec3(0.52, 0.60, 0.70), 1.0);');
    this.scene.add(sky);
    const pm = new THREE.PMREMGenerator(r);
    const envScene = new THREE.Scene();
    const sky2 = sky.clone(); envScene.add(sky2);
    // odrazy a světlo z oblohy méně modré než obloha sama, jinak by stíny byly modré
    sky2.material = sky.material.clone(); sky2.material.uniforms.sunPosition.value.copy(this.sunDir);
    sky2.material.fragmentShader = sky.material.fragmentShader.replace('retColor, 1.45', 'retColor, 0.75').replace('vec3(0.52, 0.60, 0.70)', 'vec3(0.60, 0.61, 0.63)');
    // mraky i v odrazech na autech
    this.clouds = makeClouds(this.sunDir); this.scene.add(this.clouds);
    const cl = this.clouds.clone(); cl.renderOrder = 1; envScene.add(cl);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(15000, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4d5143 }));
    ground.position.y = -10; envScene.add(ground);
    this.scene.environment = pm.fromScene(envScene, 0.02).texture;
    this.scene.environmentIntensity = 1.0;

    this.scene.fog = new THREE.Fog(0x8fb0d4, 350, 6500);

    this.hemi = new THREE.HemisphereLight(0xdfe9ff, 0x4d5e33, 0.35);
    this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffecc8, 3.9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 700;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);

    this.buildTerrain();
    this.smoke = new Smoke(this.scene);
    this.skids = new Skids(this.scene);
    this.dprScale = 1;     // snížení rozlišení při nedostatku výkonu (viz main.js)
    this.mirrors = null;   // zpětná zrcátka v kokpitu
    this.blur = 0;         // rozmazání okrajů obrazu podle rychlosti (nastavuje main.js)
    this.post = new Post(r);
    this.setQuality(0);
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    const Q = this.Q = QUALITY[q];
    this.quality = q; detail.low = !Q.post;
    if (this.sun.shadow.mapSize.x !== Q.shadow) { this.sun.shadow.mapSize.set(Q.shadow, Q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.forest.count = Math.floor(this.forestMax * Q.forest); this.forest2.count = Math.floor(this.forest2Max * Q.forest);
    this.grass?.dispose(); this.grass = Q.grass ? new Grass(this.scene, ...Q.grass) : null;
    if (this.grass && this.maskOn) this.setGrassMask(this.maskGroup);
    if (!Q.post) this.post.free();
    this.resize();
  }
  // 3D tráva roste všude kromě dílků dané tratě (null = tráva vypnutá, např. v editoru)
  setGrassMask(group) {
    this.maskGroup = group; this.maskOn = !!group;
    if (!this.grass) return;
    if (group) { group.updateMatrixWorld(true); this.maskRT = renderMask(this.renderer, group, this.maskRT); }
    this.grass.mask.value = group ? this.maskRT.texture : null;
    this.grass.mesh.visible = !!group;
  }

  buildTerrain() {
    const size = 7000, seg = 230;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const n = valueNoise(7);
    const pos = g.attributes.position;
    const flat = HALF_MAP + 60;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const d = Math.max(Math.abs(x), Math.abs(z)) - flat;
      const t = THREE.MathUtils.smoothstep(d, 0, 900);
      let hgt = 0;
      if (t > 0) {
        let a = 1, f = 1 / 700, sum = 0;
        for (let o = 0; o < 5; o++) { sum += a * n(x * f + 31, z * f + 17); a *= 0.5; f *= 2.1; }
        hgt = t * (sum * 520 - 120) + t * t * 180;
        hgt = Math.max(hgt, t * 8);
      }
      pos.setY(i, hgt);
    }
    g.computeVertexNormals();
    this.terrainHeight = (x, z) => {
      const d = Math.max(Math.abs(x), Math.abs(z)) - flat;
      const t = THREE.MathUtils.smoothstep(d, 0, 900);
      if (t <= 0) return 0;
      let a = 1, f = 1 / 700, sum = 0;
      for (let o = 0; o < 5; o++) { sum += a * n(x * f + 31, z * f + 17); a *= 0.5; f *= 2.1; }
      return Math.max(t * (sum * 520 - 120) + t * t * 180, t * 8);
    };
    const mat = terrainMaterial(this.M.makeGrassTexture(1));
    const terrain = new THREE.Mesh(g, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // les kolem mapy (instancované stromy)
    const N = 5200;
    const forest = this.forest = new THREE.InstancedMesh(spruceGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), N);
    const tint = new THREE.Color();
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    // každý čtvrtý strom je listnatý (hlavně níž)
    const forest2 = this.forest2 = new THREE.InstancedMesh(roundTreeGeometry(), forest.material, 1600); let placed2 = 0;
    let placed = 0, tries = 0;
    let seed = 99; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (placed < N && tries++ < N * 6) {
      const x = (rnd() - 0.5) * 2 * (flat + 900), z = (rnd() - 0.5) * 2 * (flat + 900);
      const d = Math.max(Math.abs(x), Math.abs(z));
      if (d < flat - 15) continue;
      const hgt = this.terrainHeight(x, z);
      if (hgt > 190 || n(x / 60, z / 60) < 0.42) continue;
      const s = 0.7 + rnd() * 0.8;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      mm.compose(p.set(x, hgt - 0.3, z), q, sc.set(s, s * (0.8 + rnd() * 0.5), s));
      if (placed2 < 1600 && hgt < 110 && n(x / 90 + 7, z / 90) > 0.5 && rnd() < 0.6) { forest2.setMatrixAt(placed2, mm); forest2.setColorAt(placed2++, tint.setHSL(0.2 + rnd() * 0.1, 0.25 + rnd() * 0.3, 0.6 + rnd() * 0.25)); continue; }
      forest.setMatrixAt(placed, mm);
      forest.setColorAt(placed, tint.setHSL(0.27 + rnd() * 0.09, 0.25 + rnd() * 0.3, 0.55 + rnd() * 0.3));
      placed++;
    }
    forest.count = this.forestMax = placed;
    forest.frustumCulled = false;
    this.scene.add(forest);
    forest2.count = this.forest2Max = placed2; forest2.frustumCulled = false; this.scene.add(forest2);
    // plot kolem mapy
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6, roughness: 0.4 });
    const L = FENCE;
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 6), fenceMat, Math.ceil(8 * L / 8) + 8);
    let k = 0; const m = new THREE.Matrix4();
    for (let s = -L; s <= L; s += 8) for (const [x, z] of [[s, -L], [s, L], [-L, s], [L, s]]) { if (k < posts.count) posts.setMatrixAt(k++, m.makeTranslation(x, 1.1, z)); }
    posts.count = k;
    this.scene.add(posts);
    const railG = new THREE.BoxGeometry(2 * L, 0.08, 0.08);
    for (const y of [0.9, 1.9]) for (const [x, z, ry] of [[0, -L, 0], [0, L, 0], [-L, 0, Math.PI / 2], [L, 0, Math.PI / 2]]) {
      const rm = new THREE.Mesh(railG, fenceMat); rm.position.set(x, y, z); rm.rotation.y = ry; this.scene.add(rm);
    }
  }

  // Stíny kolem bodu p; s kamerou se výřez posune ve směru pohledu (za kamerou stíny nejsou vidět). Střed se
  // zarovná na celé body mapy stínů, jinak by se hrany stínů za jízdy chvěly.
  focusShadow(p, cam = null) {
    const c = this._sf ||= { p: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3() };
    const s = this.sun.shadow.camera.right, texel = 2 * s / this.sun.shadow.mapSize.x;
    c.p.copy(p);
    if (cam) { cam.getWorldDirection(c.x); c.x.y = 0; if (c.x.lengthSq() > 0.01) c.p.addScaledVector(c.x.normalize(), s * 0.5); }
    c.x.set(0, 1, 0).cross(this.sunDir).normalize(); c.y.copy(this.sunDir).cross(c.x);
    for (const a of [c.x, c.y]) { const d = c.p.dot(a); c.p.addScaledVector(a, Math.round(d / texel) * texel - d); }
    this.sun.position.copy(c.p).addScaledVector(this.sunDir, 300);
    this.sun.target.position.copy(c.p);
  }

  setShadowSize(s) {
    const sc = this.sun.shadow.camera;
    sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.updateProjectionMatrix();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.Q.dpr) * this.dprScale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // views = null (celá obrazovka, this.camera) nebo [{camera, focus}] – rozdělená obrazovka vedle sebe (hra pro dva)
  render(dt) {
    const r = this.renderer, W = window.innerWidth, Hh = window.innerHeight, pr = r.getPixelRatio();
    wind.value += dt;
    this.smoke.update(dt, this.views ? this.views[0].camera : this.camera, pr);
    if (!this.views) { this.renderView(this.camera, W * pr, Hh * pr, this.blur); this.renderMirrors(this.camera); return; }
    const n = this.views.length, w = Math.floor(W / n);
    r.setScissorTest(true);
    this.views.forEach((v, i) => {
      const x = w * i;                                  // hráč 1 vlevo, hráč 2 vpravo
      r.setViewport(x, 0, w, Hh); r.setScissor(x, 0, w, Hh);
      v.camera.aspect = w / Hh; v.camera.updateProjectionMatrix();
      if (v.focus) this.focusShadow(v.focus, v.camera); // stíny kolem auta daného hráče
      this.renderView(v.camera, w * pr, Hh * pr, 0);
      if (this.mirrors?.length) { r.setScissorTest(false); this.renderMirrors(v.camera); r.setScissorTest(true); }
    });
    r.setScissorTest(false);
    r.setViewport(0, 0, W, Hh);
  }
  // Zpětná zrcátka hráče s kamerou cam (this.mirrors = [{ list, cam }], viz cockpit.js). Kreslí se až po hlavním obrazu:
  // využijí jeho mapu stínů a ukážou se v dalším snímku. Vnitřní zrcátko se obnovuje v každém snímku a boční se střídají;
  // při nízké kvalitě jedno zrcátko za snímek.
  renderMirrors(cam) {
    const set = this.mirrors?.find(m => m.cam === cam); if (!set) return;
    const r = this.renderer, hi = this.Q.post, n = this.mirrorTick = (this.mirrorTick || 0) + 1, list = set.list, inner = list.find(m => m.name === 'in'), side = list.filter(m => m !== inner);
    const pick = list.some(m => m.fresh) ? list : !inner ? (hi ? side : [side[n % 2]]) : hi ? [inner, side[n % 2]] : [n % 2 ? inner : side[(n >> 1) % 2]];   // formule má jen boční
    const sh = r.shadowMap.autoUpdate, grass = this.grass?.mesh, gv = grass?.visible, sc = this.smoke.points.material.uniforms.scale, s0 = sc.value; r.shadowMap.autoUpdate = false; if (grass) grass.visible = false;
    for (const m of pick) {
      const h = Math.round((m.name === 'in' ? 150 : 210) * (hi ? 1 : 0.6)), w = Math.round(h * m.aspect), smp = hi ? 4 : 0;
      if (m.rt.width !== w || m.rt.height !== h || m.rt.samples !== smp) { m.rt.dispose(); m.rt.samples = smp; m.rt.setSize(w, h); }
      sc.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(m.cam.fov / 2)));
      r.setRenderTarget(m.rt); r.render(this.scene, m.cam); m.fresh = false;
    }
    r.setRenderTarget(null); r.shadowMap.autoUpdate = sh; if (grass) grass.visible = gv; sc.value = s0;
  }
  renderView(cam, w, h, blur) {
    if (this.grass) { cam.updateMatrixWorld(); this.grass.follow(cam); }
    if (!this.Q.post) { this.renderer.render(this.scene, cam); return; }
    this.post.setSize(Math.max(2, Math.floor(w)), Math.max(2, Math.floor(h)));
    this.post.render(this.scene, cam, blur);
  }
}

// ------------------------------------------------------------------ kouř (jeden draw call)
class Smoke {
  constructor(scene) {
    this.N = 500;
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    this.max = new Float32Array(this.N).fill(1);
    this.size = new Float32Array(this.N);
    this.alpha = new Float32Array(this.N);
    this.tint = new Float32Array(this.N);
    this.base = new Float32Array(this.N);   // výška země pod obláčkem
    this.i = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 1));
    g.setAttribute('base', new THREE.BufferAttribute(this.base, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 }, tNoise: { value: noiseTexture() } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float size; attribute float alpha; attribute float tint; varying float vA; varying float vT; varying float vR;
        attribute float base; varying vec2 vH;
        uniform float scale; void main(){ vA = alpha; vH = vec2(position.y - base, size); vT = tint; vR = fract(float(gl_VertexID) * 0.618); vec4 mv = modelViewMatrix * vec4(position,1.0);
        vA *= smoothstep(1.5, 5.0, -mv.z);
        gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D tNoise; varying float vA; varying float vT; varying float vR; varying vec2 vH; void main(){
        #include <logdepthbuf_fragment>
        vec2 c = gl_PointCoord - 0.5; float d = dot(c,c)*4.0;
        if (d > 1.0) discard;
        float puff = texture2D(tNoise, gl_PointCoord * 0.28 + vR * 7.0).r, k = 1.0 - d;
        float a = k * k * vA * smoothstep(0.20, 0.62, puff + k * 0.25) * 0.8;
        float low = smoothstep(0.0, 1.0, vH.x + (0.5 - gl_PointCoord.y) * vH.y);   // u země se rozplyne (jinak ostrá hrana)
        vec3 smoke = vec3(0.62, 0.62, 0.60) * (0.75 + 0.5 * (1.0 - gl_PointCoord.y)), dust = vec3(0.20, 0.13, 0.065) * (0.8 + 0.5 * (1.0 - gl_PointCoord.y));
        vec3 col = vT < 1.5 ? mix(smoke, dust, vT) : vT < 2.5 ? vec3(0.012, 0.011, 0.010) : vec3(5.0, 1.5, 0.22);
        if (vT > 2.5) a = min(1.0, k * k * vA * 1.8);
        gl_FragColor = vec4(col, a * low);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, v, amount = 1, tint = 0) {
    const i = this.i; this.i = (this.i + 1) % this.N;
    this.pos[i * 3] = p.x + (Math.random() - 0.5) * 0.3; this.pos[i * 3 + 1] = p.y + 0.15; this.pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.3;
    this.vel[i * 3] = v.x * 0.3 + (Math.random() - 0.5) * 1.5; this.vel[i * 3 + 1] = 0.6 + Math.random() * 1.2; this.vel[i * 3 + 2] = v.z * 0.3 + (Math.random() - 0.5) * 1.5;
    this.base[i] = p.y;
    this.max[i] = this.life[i] = 1.2 + Math.random() * 1.4;
    this.size[i] = 0.8; this.alpha[i] = 0.5 * amount; this.tint[i] = tint;
  }
  update(dt, camera, pr = 1) {
    this.points.material.uniforms.scale.value = pr * window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.max[i];
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.vel[i * 3] *= 0.97; this.vel[i * 3 + 2] *= 0.97;
      this.size[i] = 0.8 + t * 5.5;
      this.alpha[i] = Math.max(0, (1 - t)) * 0.45 * (this.alpha[i] > 0 ? 1 : 0);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = a.tint.needsUpdate = a.base.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); }
}

// ------------------------------------------------------------------ stopy smyku
class Skids {
  constructor(scene) {
    this.N = 4000;
    this.pos = new Float32Array(this.N * 4 * 3);
    this.col = new Float32Array(this.N * 4 * 4);
    const idx = new Uint32Array(this.N * 6);
    for (let i = 0; i < this.N; i++) { const b = i * 4; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], i * 6); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.i = 0;
    this.last = [null, null, null, null];
  }
  add(w, p, n, side, alpha) {
    const lift = 0.03;
    const L = p.clone().addScaledVector(side, 0.13).addScaledVector(n, lift);
    const R = p.clone().addScaledVector(side, -0.13).addScaledVector(n, lift);
    const last = this.last[w];
    this.last[w] = { L, R, a: alpha };
    if (!last || last.L.distanceTo(L) > 3 || last.L.distanceTo(L) < 0.05) { if (last && last.L.distanceTo(L) < 0.05) this.last[w] = last; return; }
    const i = this.i; this.i = (this.i + 1) % this.N;
    const P = this.pos, C = this.col, b = i * 12;
    [last.L, last.R, L, R].forEach((v, k) => { P[b + k * 3] = v.x; P[b + k * 3 + 1] = v.y; P[b + k * 3 + 2] = v.z; });
    const cb = i * 16;
    [last.a, last.a, alpha, alpha].forEach((a, k) => { C[cb + k * 4] = 0.05; C[cb + k * 4 + 1] = 0.05; C[cb + k * 4 + 2] = 0.05; C[cb + k * 4 + 3] = a * 0.55; });
    const g = this.mesh.geometry.attributes;
    g.position.needsUpdate = true; g.color.needsUpdate = true;
  }
  lift(w) { this.last[w] = null; }
  clear() { this.pos.fill(0); this.col.fill(0); this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.color.needsUpdate = true; this.last = [null, null, null, null]; }
}

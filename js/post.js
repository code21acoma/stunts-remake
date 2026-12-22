// Úpravy obrazu po vykreslení scény: vyhlazená HDR plocha → záře jasných míst (bloom) → tónování, barevné ladění,
// ztmavené rohy a jemné rozmazání okrajů ve vysoké rychlosti. Zapíná se podle kvality grafiky (world.js).
import * as THREE from 'three';

const LEVELS = 5;
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.w = this.h = 0;
    this.rt = null; this.mips = [];
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);

    // zmenšení na polovinu; první krok navíc vybere jen jasná místa (a omezí extrémy – kotouč slunce)
    this.down = pass(`uniform sampler2D tex; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 s(vec2 o){ vec3 c = min(texture2D(tex, vUv + o * px).rgb, vec3(12.0));
        if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.3, 3.0, l) / (1.0 + l * 0.12); } return max(c, vec3(0.0)); }
      void main(){ vec3 c = s(vec2(0.0)) * 4.0 + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0));
        gl_FragColor = vec4(c / 8.0, 1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    // zvětšení s rozmazáním, přičítá se k větší úrovni
    this.up = pass(`uniform sampler2D tex; uniform vec2 px; varying vec2 vUv;
      vec3 s(float x, float y){ return texture2D(tex, vUv + vec2(x, y) * px).rgb; }
      void main(){ vec3 c = s(-1.0,0.0)*2.0 + s(1.0,0.0)*2.0 + s(0.0,-1.0)*2.0 + s(0.0,1.0)*2.0 + s(-1.0,-1.0) + s(1.0,-1.0) + s(-1.0,1.0) + s(1.0,1.0) + s(0.0,0.0)*4.0;
        gl_FragColor = vec4(c / 16.0, 1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.final = pass(`uniform sampler2D tex, glow; uniform float bloom, blur, aspect, time; varying vec2 vUv;
      float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      void main(){
        vec2 d = vUv - 0.5; float rad = length(d * vec2(min(aspect, 1.6), 1.0)), n = rnd(gl_FragCoord.xy);
        vec3 c;
        float k = blur * smoothstep(0.32, 0.95, rad);
        if (k > 0.0005) { c = vec3(0.0); for (int i = 0; i < 8; i++) c += min(texture2D(tex, vUv - d * k * (float(i) + n) / 8.0).rgb, vec3(16.0)); c /= 8.0; }
        else c = texture2D(tex, vUv).rgb;
        c += texture2D(glow, vUv).rgb * bloom;
        c *= 1.0 - 0.28 * smoothstep(0.45, 1.05, rad);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = max(mix(vec3(l), gl_FragColor.rgb, 1.12), vec3(0.0));
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * gl_FragColor.rgb * (3.0 - 2.0 * gl_FragColor.rgb), 0.22);
        gl_FragColor.rgb += (n - 0.5) / 255.0;
      }`, { tex: { value: null }, glow: { value: null }, bloom: { value: 0.32 }, blur: { value: 0 }, aspect: { value: 1 }, time: { value: 0 } },
    { toneMapped: true });
  }

  setSize(w, h) {
    if (w === this.w && h === this.h) return;
    this.free();
    this.w = w; this.h = h;
    const o = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...o, samples: 4 });
    for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { ...o, depthBuffer: false }));
  }
  free() { this.rt?.dispose(); for (const m of this.mips) m.dispose(); this.rt = null; this.mips = []; this.w = this.h = 0; }

  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }

  // scene s kamerou cam → obrazovka (viewport nastavuje volající)
  render(scene, cam, blur) {
    const r = this.r, D = this.down.uniforms, U = this.up.uniforms, F = this.final.uniforms, autoClear = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    r.shadowMap.autoUpdate = false;
    let src = this.rt;
    this.mips.forEach((m, i) => {
      D.tex.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1;
      this.draw(this.down, m); src = m;
    });
    r.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) {
      const s = this.mips[i];
      U.tex.value = s.texture; U.px.value.set(1 / s.width, 1 / s.height);
      this.draw(this.up, this.mips[i - 1]);
    }
    F.tex.value = this.rt.texture; F.glow.value = this.mips[0].texture; F.blur.value = blur; F.aspect.value = this.w / this.h; F.time.value = performance.now() % 1000 / 1000;
    this.draw(this.final, null);
    r.autoClear = autoClear; r.shadowMap.autoUpdate = sh;
  }
}

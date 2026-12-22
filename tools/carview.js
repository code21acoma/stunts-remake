// Vývojářská prohlížečka modelů aut (přes celou stránku, klik = zavřít).
// V konzoli prohlížeče: (await import('/tools/carview.js')).show(['gt', 'rally'])
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCarModel } from '../js/car.js';
import { CARS, carDims } from '../js/physics.js';

const VIEWS = { front: [0.62, 0.26, 0.78], rear: [-0.7, 0.32, -0.75], side: [1, 0.08, 0], top: [0.05, 1, 0.3], nose: [0, 0.12, 1], tail: [0, 0.2, -1] };
let r = null;
export function show(ids = Object.keys(CARS), views = ['front', 'rear'], zoom = 1) {
  document.getElementById('carview')?.remove();
  const box = document.createElement('div');
  box.id = 'carview'; box.style.cssText = `position:fixed;inset:0;z-index:9999;background:#9fb3c8;display:grid;grid-template-columns:repeat(${views.length},1fr)`;
  box.onclick = () => box.remove();
  const w = Math.floor(innerWidth / views.length), h = Math.floor(innerHeight / ids.length);
  r ||= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
  r.setPixelRatio(1); r.setSize(w, h); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb3c8);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight(0xfff0d8, 3); sun.position.set(6, 9, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x55585c })); floor.receiveShadow = true; scene.add(floor);
  const stats = {};
  for (const id of ids) {
    const D = carDims(CARS[id]), m = buildCarModel(CARS[id]);
    m.update({ steer: 0.2, wheels: [0, 1, 2, 3].map(() => ({ comp: D.sag, spin: 0.3 })), braking: 0 });
    scene.add(m.root); floor.position.y = D.groundY;
    let tris = 0, n = 0; m.root.traverse(o => { if (o.isMesh) { n++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    stats[id] = [n, tris];
    for (const v of views) {
      const cam = new THREE.PerspectiveCamera(28, w / h, 0.1, 100), d = new THREE.Vector3(...VIEWS[v]).normalize(), k = (w / h < 1.6 ? 1.6 / (w / h) : 1) / zoom;
      cam.position.copy(d.multiplyScalar(D.len * 1.75 * k)); cam.lookAt(0, D.groundY + D.height * 0.45, 0);
      r.render(scene, cam);
      const img = new Image(); img.src = r.domElement.toDataURL('image/png'); img.style.cssText = `width:${w}px;height:${h}px`; box.append(img);
    }
    scene.remove(m.root); m.dispose();
  }
  document.body.append(box);
  return stats;
}

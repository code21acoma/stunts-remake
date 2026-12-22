// Vývojářská prohlížečka objektů okolí (domy, stromy, tribuna, …) v prostředí hry. Klik = zavřít.
// V konzoli prohlížeče, v menu hry: (await import('/tools/sceneview.js')).show([['house', 3], ['trees', 1]])
// Položka: [typ dílku, seed, směr pohledu ve stupních, vzdálenost, výška kamery, výška cíle]
import * as THREE from 'three';
import { Track } from '../js/track.js';

export function show(items, cols = 2) {
  document.getElementById('sceneview')?.remove();
  const W = window.__stunts.world, r = W.renderer, box = document.createElement('div'), rows = Math.ceil(items.length / cols);
  box.id = 'sceneview'; box.style.cssText = `position:fixed;inset:0;z-index:9999;background:#000;display:grid;grid-template-columns:repeat(${cols},1fr)`;
  box.onclick = () => box.remove();
  const w = Math.floor(innerWidth / cols), h = Math.floor(innerHeight / rows), stats = [];
  const others = W.scene.children.filter(o => o.isGroup && o.visible); for (const o of others) o.visible = false;   // trať a auta z menu
  r.setPixelRatio(2); r.setSize(w, h, false);
  for (const [type, seed = 1, yaw = 30, dist = 34, camY = 9, aimY = 4] of items) {
    const t = { type, x: 10, y: 10, rot: 0, seed, ...(type === 'billboard' ? { text: 'STUNTS' } : {}) };
    const track = new Track({ tiles: [t] }, W.M); W.scene.add(track.group);
    let tris = 0, n = 0; const c = new THREE.Vector3(), bb = new THREE.Box3().setFromObject(track.group); bb.getCenter(c);
    track.group.traverse(o => { if (o.isMesh) { n++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    stats.push([type, seed, n, Math.round(tris)]);
    const cam = new THREE.PerspectiveCamera(48, w / h, 0.2, 6000), a = yaw * Math.PI / 180;
    cam.position.set(c.x + Math.sin(a) * dist, camY, c.z + Math.cos(a) * dist); cam.lookAt(c.x, aimY, c.z); cam.updateMatrixWorld();
    W.focusShadow(c); W.setShadowSize(40);
    r.render(W.scene, cam);
    const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; cv.getContext('2d').drawImage(r.domElement, 0, 0, w * 2, h * 2);   // hned po vykreslení je obsah plátna ještě platný
    cv.style.cssText = `width:${w}px;height:${h}px`; box.append(cv);
    W.scene.remove(track.group);
  }
  for (const o of others) o.visible = true;
  W.setShadowSize(90); W.resize(); document.body.append(box);
  return stats;
}

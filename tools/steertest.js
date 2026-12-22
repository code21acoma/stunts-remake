// Vývojářský test zatáčení: každé auto na rovné ploše s plně vytočeným volantem.
// V konzoli prohlížeče: console.table((await import('/tools/steertest.js')).run())
// Vypisuje úhel (°), o který se směr jízdy stočí za 2 s – na silnici a na trávě, s plynem (P), bez něj (0) a s brzdou (B).
import * as THREE from 'three';
import { Vehicle, CARS } from '../js/physics.js';

const plane = ground => ({
  raycast(o, d, max) {
    if (d.y > -1e-6) return null;
    const t = -o.y / d.y;
    return t >= 0 && t <= max ? { dist: t, point: o.clone().addScaledVector(d, t), normal: new THREE.Vector3(0, 1, 0), ground, surf: ground ? 'grass' : null } : null;
  },
  isWater: () => false,
});

export function turn(id, ground, kmh, throttle, brake = 0, steer = 1, T = 2) {
  const car = new Vehicle(CARS[id]), tr = plane(ground);
  car.reset(new THREE.Vector3(0, -car.d.groundY, 0), new THREE.Vector3(0, 0, 1));
  const idle = { steer: 0, throttle: 0, brake: 0, hold: true, handbrake: false };
  for (let i = 0; i < 240; i++) car.step(1 / 240, idle, tr);
  car.vel.set(0, 0, kmh / 3.6);
  const g = CARS[id].gears, R = car.d.wheelR;
  while (car.gear < g.length && kmh / 3.6 / R * g[car.gear - 1] * CARS[id].final * 9.55 > CARS[id].redline * 0.85) car.gear++;
  let dir = 0, head = 0, pv = Math.atan2(car.vel.x, car.vel.z), maxBeta = 0;
  const f = new THREE.Vector3(); let ph = 0;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  for (let i = 0; i < T * 240; i++) {
    car.step(1 / 240, { steer, throttle, brake, handbrake: false }, tr);
    const v = Math.atan2(car.vel.x, car.vel.z), h = (f.set(0, 0, 1).applyQuaternion(car.quat), Math.atan2(f.x, f.z));
    if (car.speed > 1) dir += wrap(v - pv); pv = v; head += wrap(h - ph); ph = h;
    if (car.speed > 3) maxBeta = Math.max(maxBeta, Math.abs(wrap(h - v)));
  }
  return { dir: Math.round(Math.abs(dir) * 57.3), head: Math.round(Math.abs(head) * 57.3), beta: Math.round(maxBeta * 57.3), v: Math.round(car.speed * 3.6) };
}
export function run(speeds = [20, 50, 90, 140]) {
  const out = {};
  for (const id of Object.keys(CARS)) for (const g of [false, true]) {
    const row = out[id + (g ? ' tráva' : ' silnice')] = {};
    for (const s of speeds) for (const [n, t, b] of [['P', 1, 0], ['0', 0, 0], ['B', 0, 1]]) { const r = turn(id, g, s, t, b); row[s + n] = `${r.dir}/${r.beta}`; }
  }
  return out;
}

// Lightweight procedural HDR-like IBL environment maps via PMREMGenerator.
// Gives clearcoat bodywork, helmet visors, machined metal, and exhaust pipes
// crisp, realistic reflections in both the 3D garage and all track time-of-day modes.
import * as T from './lib/three.module.min.js'

function panel(scene, w, h, d, color, intensity, x, y, z, rx = 0, ry = 0, rz = 0) {
 const mat = new T.MeshBasicMaterial({color: new T.Color(color).multiplyScalar(intensity)})
 const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat)
 mesh.position.set(x, y, z)
 mesh.rotation.set(rx, ry, rz)
 scene.add(mesh)
 return mesh
}

function makeRoom(preset) {
 const s = new T.Scene()
 const geo = new T.SphereGeometry(28, 24, 16)
 const pos = geo.attributes.position
 const cols = new Float32Array(pos.count * 3)
 const top = new T.Color(), mid = new T.Color(), bot = new T.Color(), c = new T.Color()

 if (preset === 'garage') {
  top.set(0xdce6ee); mid.set(0xa4b2bd); bot.set(0x525b63)
 } else if (preset === 'dusk') {
  top.set(0x1b3260); mid.set(0xf5924a); bot.set(0x28211f)
 } else if (preset === 'night') {
  top.set(0x070e1f); mid.set(0x152238); bot.set(0x0a0d12)
 } else {
  // crisp daylight sky + horizon haze + asphalt ground bounce
  top.set(0x2e6ec2); mid.set(0xcde2f2); bot.set(0x32373c)
 }

 for (let i = 0; i < pos.count; i++) {
  const y = pos.getY(i) / 28
  if (y >= 0) c.copy(mid).lerp(top, Math.pow(y, 0.55))
  else c.copy(mid).lerp(bot, Math.pow(-y, 0.42))
  const boost = preset === 'night' ? 0.85 : preset === 'garage' ? 1.05 : 1.15
  cols[i * 3] = c.r * boost
  cols[i * 3 + 1] = c.g * boost
  cols[i * 3 + 2] = c.b * boost
 }
 geo.setAttribute('color', new T.BufferAttribute(cols, 3))
 s.add(new T.Mesh(geo, new T.MeshBasicMaterial({vertexColors: true, side: T.BackSide})))

 if (preset === 'garage') {
  // Bright architectural motorsport workshop softboxes for clean clearcoat highlights.
  for (const z of [-6, 0, 6]) {
   panel(s, 16, 0.35, 1.5, 0xffffff, 4.8, 0, 9.5, z)
  }
  panel(s, 1.2, 3.6, 12, 0xe4f1ff, 2.4, -11, 3.8, 0)
  panel(s, 1.2, 3.6, 12, 0xfff0dc, 2.3, 11, 3.8, 0)
  panel(s, 14, 2.4, 0.5, 0xd8e6f2, 2.1, 0, 4.0, -11)
  panel(s, 14, 1.8, 0.5, 0xb6c4cf, 1.5, 0, 2.6, 11)
 } else if (preset === 'day') {
  // Sun highlight + bright upper sky bands for crisp bodywork & visor reflections.
  const sunDir = new T.Vector3(38, 48, -32).normalize().multiplyScalar(18)
  panel(s, 3.4, 3.4, 3.4, 0xfff4dd, 8.5, sunDir.x, sunDir.y, sunDir.z)
  panel(s, 18, 0.6, 6, 0xe8f4ff, 2.4, -4, 13, 6)
  panel(s, 16, 0.6, 5, 0xffffff, 2.0, 6, 12, 9)
 } else if (preset === 'dusk') {
  const sunDir = new T.Vector3(38, 21, -32).normalize().multiplyScalar(18)
  panel(s, 4.6, 3.2, 3.2, 0xff9a44, 7.5, sunDir.x, sunDir.y, sunDir.z)
  panel(s, 18, 1.4, 4, 0xffbc78, 2.4, 8, 6, -12)
  panel(s, 14, 1.2, 4, 0x7b9cd6, 1.6, -9, 10, 8)
 } else {
  // Track floodlight banks at night.
  for (const [x, z] of [[-8, -7], [8, -7], [-9, 6], [9, 6], [0, -11]]) {
   panel(s, 2.4, 1.0, 2.4, 0xfff1cf, 6.0, x, 11, z)
  }
 }
 return s
}

export function createEnvironmentSet(renderer, presets = ['day', 'dusk', 'night']) {
 const pmrem = new T.PMREMGenerator(renderer)
 pmrem.compileEquirectangularShader()
 const targets = new Map()
 for (const name of presets) {
  const room = makeRoom(name)
  const rt = pmrem.fromScene(room, 0.035)
  room.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() })
  targets.set(name, rt)
 }
 pmrem.dispose()
 return {
  get(name) { return targets.get(name)?.texture || null },
  dispose() { for (const rt of targets.values()) rt.dispose(); targets.clear() }
 }
}

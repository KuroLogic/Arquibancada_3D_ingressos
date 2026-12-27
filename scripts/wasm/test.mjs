import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { performance } from "node:perf_hooks";
const web = existsSync(new URL("../../dist/index.html", import.meta.url))
  ? new URL("../../dist/", import.meta.url) : new URL("../../Curuzu-360/", import.meta.url);
const THREE = await import(new URL("vendor/three.module.min.js", web));
const { createStandPicker } = await import(new URL("wasm/stand-picker.js", web));
const originalFetch = globalThis.fetch;
globalThis.fetch = async input => {
  if (input.protocol === "file:") {
    const path = new URL(input);
    path.search = "";
    return new Response(await fs.readFile(path));
  }
  return originalFetch(input);
};

let seed = 7712;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const opaque = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const glass = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
const geometry = new THREE.BoxGeometry(3, 3, 3, 8, 8, 8);
const meshes = [];
for (let i = 0; i < 180; i++) {
  const mesh = new THREE.Mesh(geometry, i % 5 === 0 ? glass : opaque);
  mesh.position.set(random()*90-45, random()*20, random()*90-45);
  mesh.scale.set(.4+random()*3, .4+random()*3, .4+random()*3);
  mesh.rotation.y = random()*Math.PI;
  mesh.updateMatrixWorld(true);
  meshes.push(mesh);
}
// A glass surface in front of an opaque one; an exact boundary case.
for (let i = 0; i < 2; i++) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 1), i ? opaque : glass);
  mesh.position.set(0, 100, i ? -5 : 0);
  mesh.updateMatrixWorld(true);
  meshes.push(mesh);
}
const bounds = meshes.flatMap(mesh => {
  const box = new THREE.Box3().setFromObject(mesh);
  return [...box.min.toArray(), ...box.max.toArray()];
});
const fast = await createStandPicker(meshes, bounds);
assert.equal(typeof fast, "function");
const picker = new THREE.Raycaster();
const old = () => picker.intersectObjects(meshes, false).find(hit => !hit.object.material.transparent);
const rays = [
  [new THREE.Vector3(0,100,10), new THREE.Vector3(0,0,-1)],
  [new THREE.Vector3(2,100,10), new THREE.Vector3(0,0,-1)],
  [new THREE.Vector3(0,100,10), new THREE.Vector3(0,1,0)]
];
for (let i = 0; i < 2500; i++) {
  const origin = new THREE.Vector3(random()*200-100, random()*80, random()*200-100);
  const target = new THREE.Vector3(random()*90-45, random()*20, random()*90-45);
  rays.push([origin, target.sub(origin).normalize()]);
}
for (const [origin, direction] of rays) {
  picker.set(origin,direction);
  const expected = old();
  const actual = fast(picker);
  assert.equal(actual?.object, expected?.object);
  if (expected) assert.ok(Math.abs(actual.distance - expected.distance) < 1e-10);
}
const timed = fn => {
  const start = performance.now();
  for (const ray of rays) { picker.set(...ray); fn(); }
  return performance.now() - start;
};
timed(old); timed(() => fast(picker));
const reference = [], optimized = [];
for (let i = 0; i < 5; i++) {
  reference.push(timed(old)); optimized.push(timed(() => fast(picker)));
}
const median = values => [...values].sort((a,b)=>a-b)[2];
console.log(JSON.stringify({rays:rays.length, meshes:meshes.length, mismatch:0,
  jsMedianMs:median(reference), wasmMedianMs:median(optimized)}));
globalThis.fetch = originalFetch;

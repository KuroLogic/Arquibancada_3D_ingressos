// Lazy, dependency-free bridge to Rust. The original Three.js picking path
// remains available if WebAssembly is unavailable.
export async function createStandPicker(meshes, bounds) {
  const response = await fetch(new URL("./stand-picker.wasm?v=1", import.meta.url));
  if (!response.ok) throw new Error("Unable to load stand picker");
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  const wasm = instance.exports;
  if (meshes.length > wasm.capacity()) return null;
  const packed = new Float64Array(wasm.memory.buffer, wasm.bounds_ptr(), meshes.length * 6);
  packed.set(bounds);
  const candidates = new Float64Array(wasm.memory.buffer, wasm.results_ptr(), meshes.length * 2);
  const intersections = [];
  const opaque = ({ object, face }) => {
    const material = Array.isArray(object.material) ? object.material[face.materialIndex] : object.material;
    return !material.transparent;
  };
  return function firstOpaqueHit(picker) {
    const { origin, direction } = picker.ray;
    const count = wasm.ray_candidates(meshes.length,
      origin.x, origin.y, origin.z, direction.x, direction.y, direction.z);
    let nearest, nearestIndex = Infinity;
    for (let i = 0; i < count; i++) {
      const index = candidates[i * 2];
      if (nearest && candidates[i * 2 + 1] > nearest.distance + 1e-6) break;
      intersections.length = 0;
      const hit = picker.intersectObject(meshes[index], false, intersections).find(opaque);
      if (hit && (!nearest || hit.distance < nearest.distance ||
          (hit.distance === nearest.distance && index < nearestIndex))) {
        nearest = hit;
        nearestIndex = index;
      }
    }
    return nearest;
  };
}

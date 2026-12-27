import * as THREE from "three";

// The imported Draco model has artwork on four bench roofs. Its base faces
// are at y=2.0648; the artwork was decoded at y=2.063–2.071, sometimes
// *inside* the roof. Keep the original GLB, UVs and all non-roof vertices.
const roofMaterials = new Set(["Web | Sem_Título-1", "Web | Sem_Título-1.001"]);
const roofPoint = new THREE.Vector3();

export function stabilizeSurfaces(model, maxAnisotropy) {
  model.updateMatrixWorld(true);
  const detailedMaps = new Set();
  const fixed = { roofVertices: 0, biasedMaterials: 0 };
  const biased = new Set();

  model.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.length === 1 && roofMaterials.has(materials[0].name)) {
      const position = object.geometry.attributes.position;
      const inverse = object.matrixWorld.clone().invert();
      let changed = false;
      for (let i = 0; i < position.count; i++) {
        roofPoint.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
        if (roofPoint.y < 2.05 || roofPoint.y > 2.08 ||
            roofPoint.z < -41.8 || roofPoint.z > -39.4 ||
            roofPoint.x < -12 || roofPoint.x > 38) continue;
        roofPoint.y = 2.09;
        roofPoint.applyMatrix4(inverse);
        position.setXYZ(i, roofPoint.x, roofPoint.y, roofPoint.z);
        fixed.roofVertices++;
        changed = true;
      }
      if (changed) {
        position.needsUpdate = true;
        object.geometry.computeBoundingBox();
        object.geometry.computeBoundingSphere();
      }
    }
    // Bias only intentional surface artwork and road/field markings. Do not
    // change the depth ordering of structural, glass or vegetation materials.
    for (const material of materials) {
      const name = material.name;
      const decal = roofMaterials.has(name) || name === "Web | textbancofaixada" ||
        name.startsWith("Web | Ext foto ") || name === "Web | VarLogo" ||
        name === "Web | line" || name.startsWith("Web | Ext tinta ");
      if (!decal) continue;
      if (!biased.has(material)) {
        biased.add(material);
        material.polygonOffset = true;
        material.polygonOffsetFactor = -1;
        material.polygonOffsetUnits = -2;
        fixed.biasedMaterials++;
      }
      if (material.map && !detailedMaps.has(material.map)) {
        detailedMaps.add(material.map);
        material.map.anisotropy = Math.min(8, maxAnisotropy);
        material.map.needsUpdate = true;
      }
    }
  });
  return fixed;
}

// A 0.25–1100 range loses millimetres of depth precision in aerial views.
// Keep close-up seating/facade clipping unchanged; increase the near plane
// only in the high aerial orbit, where geometry is safely in the distance.
export function nearClipForView(overview, flying, cameraHeight) {
  if (!overview || flying) return .25;
  return THREE.MathUtils.lerp(.25, 5, THREE.MathUtils.smoothstep(cameraHeight, 16, 42));
}

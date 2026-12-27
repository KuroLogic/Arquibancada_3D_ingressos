import * as THREE from "three";

const streetMaterialsPrefix = "Web | Ext ";

// Every luminaire in the GLB is a separate small box inside one combined
// mesh. Group its vertices in world space to recover the actual lamp heads.
export function lampCenters(luminaires) {
  const positions = luminaires.geometry.getAttribute("position");
  const point = new THREE.Vector3();
  const groups = [];
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(luminaires.matrixWorld);
    let group = groups.find(({ first }) =>
      Math.hypot(first.x - point.x, first.z - point.z) < 1.7 &&
      Math.abs(first.y - point.y) < 1);
    if (!group) {
      group = { first: point.clone(), box: new THREE.Box3() };
      groups.push(group);
    }
    group.box.expandByPoint(point);
  }
  return groups.map(({ box }) => box.getCenter(new THREE.Vector3()));
}

// A lightweight, world-aligned illumination map: warm light pools shade
// the existing roads, sidewalks and the lower parts of surrounding buildings
// without creating dozens of realtime point-light/shadow passes.
export function makeStreetLightField(centers) {
  const resolution = 512;
  const margin = 26;
  const min = new THREE.Vector2(
    Math.min(...centers.map(p => p.x)) - margin,
    Math.min(...centers.map(p => p.z)) - margin
  );
  const size = new THREE.Vector2(
    Math.max(...centers.map(p => p.x)) + margin - min.x,
    Math.max(...centers.map(p => p.z)) + margin - min.y
  );
  const pixels = new Uint8Array(resolution * resolution);
  const { smoothstep } = THREE.MathUtils;
  for (const point of centers) {
    const radius = point.y > 10 ? 24 : 19;
    const fromX = Math.max(0, Math.floor((point.x - radius - min.x) / size.x * resolution));
    const toX = Math.min(resolution - 1, Math.ceil((point.x + radius - min.x) / size.x * resolution));
    const fromY = Math.max(0, Math.floor((point.z - radius - min.y) / size.y * resolution));
    const toY = Math.min(resolution - 1, Math.ceil((point.z + radius - min.y) / size.y * resolution));
    for (let y = fromY; y <= toY; y++) {
      const z = min.y + (y + .5) / resolution * size.y;
      for (let x = fromX; x <= toX; x++) {
        const worldX = min.x + (x + .5) / resolution * size.x;
        const r = Math.hypot(worldX - point.x, z - point.z) / radius;
        if (r >= 1) continue;
        // Keep street lighting outside the stadium footprint.
        const outside = Math.max(Math.abs(worldX) - 71.5, z - 51.5, -65.5 - z);
        const mask = smoothstep(outside, 0, 3);
        const value = Math.exp(-3.7 * r * r) * (1 - smoothstep(r, .63, 1)) * mask;
        const index = y * resolution + x;
        pixels[index] = Math.min(255, pixels[index] + Math.round(value * 255));
      }
    }
  }
  const texture = new THREE.DataTexture(pixels, resolution, resolution, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, min, size };
}

function applyStreetField(material, field, intensity) {
  material.onBeforeCompile = shader => {
    shader.uniforms.streetMap = { value: field.texture };
    shader.uniforms.streetMin = { value: field.min };
    shader.uniforms.streetSize = { value: field.size };
    shader.uniforms.streetIntensity = intensity;
    shader.vertexShader = "varying vec3 streetWorld;\n" + shader.vertexShader.replace(
      "#include <worldpos_vertex>", `
        #include <worldpos_vertex>
        vec4 streetPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          streetPosition = instanceMatrix * streetPosition;
        #endif
        streetWorld = (modelMatrix * streetPosition).xyz;
      `
    );
    shader.fragmentShader = `
      uniform sampler2D streetMap;
      uniform vec2 streetMin;
      uniform vec2 streetSize;
      uniform float streetIntensity;
      varying vec3 streetWorld;
    ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        if (streetIntensity > 0.0) {
          vec2 streetUV = (streetWorld.xz - streetMin) / streetSize;
          float pool = texture2D(streetMap, streetUV).r;
          float heightFade = 1.0 - smoothstep(2.5, 17.0, streetWorld.y);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, .76, .48)
            * pool * heightFade * 1.95 * streetIntensity;
        }
      `);
  };
  material.needsUpdate = true;
}

export function createStreetLighting(scene, model, glow) {
  const exterior = new Set();
  let luminaires;
  model.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.isMeshStandardMaterial || !material.name.startsWith(streetMaterialsPrefix)) continue;
      if (material.name === streetMaterialsPrefix + "luminária") luminaires = object;
      else exterior.add(material);
    }
  });
  if (!luminaires) return { setIntensity() {} };
  const centers = lampCenters(luminaires);
  if (!centers.length) return { setIntensity() {} };

  const intensity = { value: 0 };
  const field = makeStreetLightField(centers);
  for (const material of exterior) applyStreetField(material, field, intensity);

  const lens = luminaires.material;
  lens.emissive.setHex(0xffe2ae);
  lens.emissiveIntensity = 0;
  const points = new THREE.BufferGeometry().setFromPoints(
    centers.map(p => new THREE.Vector3(p.x, p.y - .24, p.z))
  );
  const halos = new THREE.Points(points, new THREE.PointsMaterial({
    map: glow, color: 0xffdfb4, size: 5.8, sizeAttenuation: true,
    opacity: 0, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  }));
  scene.add(halos);

  return {
    setIntensity(value) {
      intensity.value = value;
      lens.emissiveIntensity = 3.3 * value;
      halos.material.opacity = .95 * value;
    }
  };
}

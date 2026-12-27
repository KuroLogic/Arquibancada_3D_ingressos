// Apply the existing frosted crest to both sides of each pitch-side pane.
// Usage: node scripts/aplicar-escudos-vidros.cjs original.glb revised.glb
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

async function run(input, output) {
  const localDist = path.resolve(__dirname, "../dist");
  const web = fs.existsSync(localDist) ? localDist : path.resolve(__dirname, "../Curuzu-360");
  const draco = await require(path.join(web, "vendor/draco/draco_decoder.js"))({});
  const original = fs.readFileSync(input);
  assert.equal(original.toString("ascii", 0, 4), "glTF");
  const headerEnd = 20 + original.readUInt32LE(12);
  const gltf = JSON.parse(original.subarray(20, headerEnd));
  const bins = [original.subarray(headerEnd + 8)];
  let size = bins[0].length;

  function decode(node) {
    const primitive = gltf.meshes[node.mesh].primitives[0];
    const extension = primitive.extensions.KHR_draco_mesh_compression;
    const view = gltf.bufferViews[extension.bufferView];
    const data = bins[0].subarray(view.byteOffset, view.byteOffset + view.byteLength);
    const buffer = new draco.DecoderBuffer();
    const decoder = new draco.Decoder();
    const mesh = new draco.Mesh();
    const face = new draco.DracoInt32Array();
    try {
      buffer.Init(new Int8Array(data), data.length);
      assert.ok(decoder.DecodeBufferToMesh(buffer, mesh).ok());
      const attributes = {};
      for (const [semantic, id] of Object.entries(extension.attributes)) {
        const attribute = decoder.GetAttributeByUniqueId(mesh, id);
        const values = new draco.DracoFloat32Array();
        decoder.GetAttributeFloatForAllPoints(mesh, attribute, values);
        const width = attribute.num_components();
        attributes[semantic] = Array.from({ length: mesh.num_points() }, (_, i) =>
          Array.from({ length: width }, (_, axis) => values.GetValue(i * width + axis)));
        draco.destroy(values);
      }
      const triangles = Array.from({ length: mesh.num_faces() }, (_, index) => {
        decoder.GetFaceFromMesh(mesh, index, face);
        return [face.GetValue(0), face.GetValue(1), face.GetValue(2)];
      });
      return { attributes, triangles, primitive };
    } finally {
      for (const item of [face, mesh, decoder, buffer]) draco.destroy(item);
    }
  }

  function writeAttribute(rows, width, index = false) {
    const values = index ? new Uint16Array(rows.flat()) : new Float32Array(rows.flat());
    const bytes = Buffer.from(values.buffer);
    const bufferView = gltf.bufferViews.push({
      buffer: 0, byteOffset: size, byteLength: bytes.length, ...(index ? { target: 34963 } : {})
    }) - 1;
    const pad = Buffer.alloc((4 - bytes.length % 4) % 4);
    bins.push(bytes, pad);
    size += bytes.length + pad.length;
    const range = fn => Array.from({ length: width }, (_, axis) => fn(...rows.map(row => row[axis])));
    return gltf.accessors.push({
      bufferView, componentType: index ? 5123 : 5126, count: rows.length,
      type: width === 1 ? "SCALAR" : "VEC" + width,
      min: range(Math.min), max: range(Math.max)
    }) - 1;
  }

  const oldDecalNode = gltf.nodes.find(node => node.name?.startsWith("Sem_Título-1.001 | 25_pay16.006"));
  const oldDecal = decode(oldDecalNode);
  // Remove the two triangles showing the old name. Other signs using the
  // same atlas are kept at their exact positions and UVs.
  const isOldSponsor = triangle => triangle.every(index => {
    const [u, v] = oldDecal.attributes.TEXCOORD_0[index];
    return u > .76 && u < .97 && v > .36 && v < .45;
  });
  const remaining = oldDecal.triangles.filter(triangle => !isOldSponsor(triangle));
  assert.equal(oldDecal.triangles.length - remaining.length, 2);
  gltf.meshes[oldDecalNode.mesh].primitives[0] = {
    material: oldDecal.primitive.material, mode: 4,
    attributes: Object.fromEntries(Object.entries(oldDecal.attributes)
      .map(([semantic, rows]) => [semantic, writeAttribute(rows, rows[0].length)])),
    indices: writeAttribute(remaining.flat().map(index => [index]), 1, true)
  };

  // Use the narrow vertical mullions in the original perimeter mesh to
  // position the logos in the real bays, including the corners.
  const frame = decode(gltf.nodes.find(node => node.name?.startsWith("borda_nova2 |")));
  const posts = [];
  for (const triangle of frame.triangles) {
    const points = triangle.map(index => frame.attributes.POSITION[index]);
    const bounds = axis => {
      const values = points.map(point => point[axis]);
      return [Math.min(...values), Math.max(...values)];
    };
    const [x0, x1] = bounds(0);
    const [y0, y1] = bounds(1);
    const [z0, z1] = bounds(2);
    if (y1 - y0 > .5 && y0 > .35 && y0 < 2.5 && y1 > 1.45 && y1 < 3 &&
        x1 - x0 < .25 && z1 - z0 < .25) {
      posts.push([0, 2].map(axis => (points[0][axis] + points[1][axis] + points[2][axis]) / 3));
    }
  }
  // Centre-lines of the audited glass runs, in mesh-local metres.
  const runs = [
    [[-56.46, -40.70], [56.11, -40.70]], [[56.12, -40.70], [60.22, -38.00]],
    [[60.22, -37.98], [60.22, 38.39]], [[60.20, 38.45], [56.11, 41.83]],
    [[-56.50, 41.815], [56.074, 41.815]], [[-57.84, 40.59], [-56.51, 41.82]],
    [[-60.29, 38.33], [-58.91, 39.65]], [[-60.29, -37.97], [-60.295, 38.32]],
    [[-60.29, -37.98], [-56.50, -40.70]]
  ];
  const translations = [], rotations = [];
  for (const [[x0, z0], [x1, z1]] of runs) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const tx = (x1 - x0) / length, tz = (z1 - z0) / length;
    const nx = -tz, nz = tx;
    const distances = posts.flatMap(([x, z]) => {
      const dist = (x - x0) * tx + (z - z0) * tz;
      const offset = (x - x0) * nx + (z - z0) * nz;
      return Math.abs(offset) < .2 && dist > -.2 && dist < length + .2 ? [dist] : [];
    }).sort((a, b) => a - b);
    const clusters = [];
    for (const dist of distances) {
      if (!clusters.length || dist - clusters.at(-1).at(-1) > .19) clusters.push([]);
      clusters.at(-1).push(dist);
    }
    const centers = clusters.map(group => group[Math.floor(group.length / 2)]);
    for (let index = 1; index < centers.length; index++) {
      const center = (centers[index - 1] + centers[index]) / 2;
      const yaw = -Math.atan2(tz, tx);
      for (const side of [-1, 1]) {
        // Sit on the corresponding side of the 3.7 cm glass and keep the
        // crest readable without mirroring its UVs on the back.
        const angle = yaw + (side < 0 ? Math.PI : 0);
        const lift = .033 * side;
        translations.push([x0 + center * tx + lift * nx, 1.49, z0 + center * tz + lift * nz]);
        rotations.push([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]);
      }
    }
  }
  assert.equal(translations.length, 360, "Expected both faces of 180 bays");

  // Select only the crest in the existing 2048 px atlas; keep a clear gap
  // from the text on either side. No additional texture download.
  const u0 = 1748 / 2048, u1 = 1797 / 2048;
  const v0 = 766 / 2048, v1 = 844 / 2048;
  const halfHeight = .235;
  const halfWidth = halfHeight * (u1 - u0) / (v1 - v0);
  const corners = [[-halfWidth,-halfHeight,0], [halfWidth,-halfHeight,0],
    [halfWidth,halfHeight,0], [-halfWidth,halfHeight,0]];
  const uv = [[u0,v1], [u1,v1], [u1,v0], [u0,v0]];
  const vertexOrder = [0,1,2,0,2,3];
  const texture = gltf.materials[oldDecal.primitive.material].pbrMetallicRoughness.baseColorTexture;
  const material = gltf.materials.push({
    name: "Curuzu | escudo fosco dos vidros", alphaMode: "BLEND",
    pbrMetallicRoughness: { baseColorTexture: texture, baseColorFactor: [1,1,1,1],
      metallicFactor: 0, roughnessFactor: .75 }
  }) - 1;
  const mesh = gltf.meshes.push({ name: "Escudos dos vidros", primitives: [{
    material, mode: 4, attributes: {
      POSITION: writeAttribute(vertexOrder.map(i => corners[i]), 3),
      NORMAL: writeAttribute(vertexOrder.map(() => [0,0,1]), 3),
      TEXCOORD_0: writeAttribute(vertexOrder.map(i => uv[i]), 2)
    }
  }] }) - 1;
  const glass = gltf.nodes.find(node => node.name?.startsWith("st049_glas001"));
  const stickers = gltf.nodes.push({ name: "Escudos dos vidros", mesh, rotation: glass.rotation,
    extensions: { EXT_mesh_gpu_instancing: { attributes: {
      TRANSLATION: writeAttribute(translations, 3), ROTATION: writeAttribute(rotations, 4)
    } } }
  }) - 1;
  gltf.scenes[gltf.scene].nodes.push(stickers);
  gltf.buffers[0].byteLength = size;

  function chunk(type, payload, paddingByte) {
    const aligned = (payload.length + 3) & ~3;
    const result = Buffer.alloc(aligned + 8, paddingByte);
    result.writeUInt32LE(aligned, 0);
    result.write(type, 4, "ascii");
    payload.copy(result, 8);
    return result;
  }
  const result = Buffer.concat([original.subarray(0, 12),
    chunk("JSON", Buffer.from(JSON.stringify(gltf)), 32), chunk("BIN\0", Buffer.concat(bins), 0)]);
  result.writeUInt32LE(result.length, 8);
  fs.writeFileSync(output, result);
  console.log(`Placed ${translations.length / 2} original crests, with both sides visible. Added ${result.length - original.length} bytes.`);
}
run(process.argv[2], process.argv[3]).catch(error => { console.error(error); process.exitCode = 1; });

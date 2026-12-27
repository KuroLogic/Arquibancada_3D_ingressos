"""Enrich the v24 web GLB without re-encoding any Draco mesh or texture.

Usage: python3 scripts/ajustar-entorno.py original.glb revised.glb
"""
import json
from math import cos, pi, sin, sqrt
from pathlib import Path
import random
import struct
import sys

source, target = map(Path, sys.argv[1:])
original = source.read_bytes()
assert original[:4] == b'glTF'
json_length = struct.unpack_from('<I', original, 12)[0]
gltf = json.loads(original[20:20 + json_length])
binary = bytearray(original[28 + json_length:])
scene = gltf['scenes'][gltf['scene']]


def accessor_offsets(index, lanes):
    accessor = gltf['accessors'][index]
    view = gltf['bufferViews'][accessor['bufferView']]
    assert accessor['componentType'] == 5126 and view['buffer'] == 0
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    stride = view.get('byteStride', 4 * lanes)
    return [start + i * stride for i in range(accessor['count'])]


def orient_avenue():
    changed = [0, 0]
    for node in gltf['nodes']:
        extension = node.get('extensions', {}).get('EXT_mesh_gpu_instancing')
        if not extension:
            continue
        mesh = gltf['meshes'][node['mesh']]
        material_names = [gltf['materials'][p['material']]['name'] for p in mesh['primitives']]
        if 'Web | Ext farol' not in material_names or 'Web | Ext lanterna' not in material_names:
            continue
        attrs = extension['attributes']
        for position, rotation in zip(accessor_offsets(attrs['TRANSLATION'], 3),
                                      accessor_offsets(attrs['ROTATION'], 4)):
            _, _, z = struct.unpack_from('<3f', binary, position)
            qx, qy, qz, qw = struct.unpack_from('<4f', binary, rotation)
            # Headlights are at local +X. The facade-side view looks towards
            # -Z, so its left points towards -X. Leave cross streets alone.
            forward_x = 1 - 2 * (qy * qy + qz * qz)
            if not (56 < z < 92 and abs(forward_x) > .95):
                continue
            lane = int(z > 74)
            if (forward_x > 0) != bool(lane):
                # Multiply the original orientation by a world Y half-turn.
                struct.pack_into('<4f', binary, rotation, qz, qw, -qx, -qy)
                changed[lane] += 1
    assert changed == [11, 9], f'Expected the original 20 inverted vehicles, got {changed}'
    print(f'Vehicles rotated by carriageway: {changed}')


def attribute(rows, typ, target=None):
    dimensions = int(typ[-1])
    coords = list(zip(*rows))
    assert len(coords) == dimensions
    payload = struct.pack(f'<{len(rows)*dimensions}f', *(c for row in rows for c in row))
    binary.extend(b'\0' * (-len(binary) % 4))
    view = dict(buffer=0, byteOffset=len(binary), byteLength=len(payload))
    if target:
        view['target'] = target
    accessor = dict(bufferView=len(gltf['bufferViews']), componentType=5126,
                    count=len(rows), type=typ, min=list(map(min, coords)), max=list(map(max, coords)))
    gltf['bufferViews'].append(view)
    binary.extend(payload)
    gltf['accessors'].append(accessor)
    return len(gltf['accessors']) - 1


def linear(rgb):
    return tuple(c / 12.92 if c < .04045 else ((c + .055) / 1.055)**2.4
                 for c in (int(rgb[i:i+2], 16) / 255 for i in (0, 2, 4)))


def add_instances(name, points, faces, instances):
    positions, normals = [], []
    for face in faces:
        a, b, c = [points[i] for i in face[:3]]
        u, v = [b[i]-a[i] for i in range(3)], [c[i]-a[i] for i in range(3)]
        n = (u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0])
        magnitude = sqrt(sum(c*c for c in n))
        for i in range(1, len(face)-1):
            positions.extend(points[j] for j in (face[0], face[i], face[i+1]))
            normals.extend([tuple(c/magnitude for c in n)]*3)
    material = len(gltf['materials'])
    gltf['materials'].append(dict(name=name, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.91)))
    mesh = len(gltf['meshes'])
    gltf['meshes'].append(dict(name=name, primitives=[dict(material=material, attributes={
        'POSITION': attribute(positions, 'VEC3', 34962),
        'NORMAL': attribute(normals, 'VEC3', 34962),
    })]))
    scene['nodes'].append(len(gltf['nodes']))
    gltf['nodes'].append(dict(name=name, mesh=mesh, extensions={'EXT_mesh_gpu_instancing': {'attributes': {
        'TRANSLATION': attribute([p for p, _, _ in instances], 'VEC3'),
        'SCALE': attribute([s for _, s, _ in instances], 'VEC3'),
        '_COLOR_0': attribute([linear(c) for _, _, c in instances], 'VEC3'),
    }}}))


orient_avenue()
rng = random.Random(2426)

# Illustrative residential infill. The selected sites fit between the
# existing blocks, clear of the site boundary, sidewalks and carriageways.
lots = [
    (-116, 22), (-132, 6), (-132, 22), (-148, -2), (-156, 14), (-148, -42), (-124, -66), (-156, -26),
    (-115, 119), (-131, 103), (-155, 103), (-115, 151), (-155, 119), (-131, 151), (-139, 167), (-131, 183),
    (-2, 113), (-18, 153), (38, 161), (54, 161),
    (98, 141), (114, 109), (130, 109), (146, 117), (122, 149), (146, 133), (146, 149), (122, 165),
    (-1, -90), (-1, -106), (-1, -122), (-17, -90), (15, -114), (-17, -114), (39, -98), (-33, -114),
    (103, -70), (159, -62), (143, -78), (159, -78), (183, -70), (135, -158), (151, -158),
]
box = [(-.5,0,-.5), (.5,0,-.5), (.5,0,.5), (-.5,0,.5),
       (-.5,1,-.5), (.5,1,-.5), (.5,1,.5), (-.5,1,.5)]
box_faces = [(0,1,2,3), (4,7,6,5), (0,4,5,1), (3,2,6,7), (0,3,7,4), (1,5,6,2)]
roof = [(-.5,0,-.5), (.5,0,-.5), (.5,0,.5), (-.5,0,.5), (0,1,-.39), (0,1,.39)]
roof_faces = [(0,4,1), (3,2,5), (0,3,5,4), (1,4,5,2), (0,1,2,3)]
walls, roofs, trim = [], [], []
for i, (x, z) in enumerate(lots):
    width = rng.uniform(5.1, 7.9)
    depth = rng.uniform(6.9, 9.6)
    height = rng.uniform(2.9, 4.9)
    walls.append(((x, -.025, z), (width, height, depth),
                  rng.choice(('E0D8C3', 'C7D5D1', 'D7C0A4', 'CEE0CE', 'E4E0D8', 'D7DCE4'))))
    roofs.append(((x, height-.035, z), (width+.6, rng.uniform(.85, 1.55), depth+.6),
                  rng.choice(('A55E45', 'B46F53', 'BD8064', '8C5E4B', '79878A'))))
    for side in (-1, 1):
        face = z + side*(depth/2 + .035)
        trim.append(((x-width*.23, .02, face), (.94, 2.06, .12), '5B665F'))
        trim.append(((x+width*.22, 1.18, face), (1.28, 1.1, .12), '49606A'))
        trim.append(((x+width*.22, 1.10, face), (1.47, .10, .25), 'D2C8B6'))
    if i % 4 == 0:
        trim.append(((x-width/2-.02, 1.1, z), (.13, 1.12, 1.31), '52646A'))

# Clusters stay in the raised 5.4 m planted strip. Preserve the gaps for
# crossings and both adjacent bus lanes.
plants = []
for start, end in [(-231,-99), (-65,65), (94,220)]:
    for x in range(start+7, end-6, 14):
        for offset in (-1.1, 0, 1.0):
            plants.append(((x+offset, .09, 74+rng.uniform(-.7,.7)),
                           (rng.uniform(.55,1.28), rng.uniform(.38,.98), rng.uniform(.5,.93)),
                           rng.choice(('527044','6D8A46','466443','819148','617C40'))))
# Faceted foliage is shared across all plantings, with a shaded lower layer
# and each instance varied in color and dimensions.
ring = [(cos(i*pi/3)*.50, .44, sin(i*pi/3)*.5) for i in range(6)]
crown = ring + [(0, .99, 0), (0, 0, 0)]
crown_faces = [(i,6,(i+1)%6) for i in range(6)] + [(i,(i+1)%6,7) for i in range(6)]
add_instances('Entorno | paredes residenciais', box, box_faces, walls)
add_instances('Entorno | telhados residenciais', roof, roof_faces, roofs)
add_instances('Entorno | esquadrias residenciais', box, box_faces, trim)
add_instances('Entorno | forração dos canteiros', crown, crown_faces, plants)

gltf['buffers'][0]['byteLength'] = len(binary)
def chunk(kind, data, pad):
    data = data + pad * (-len(data) % 4)
    return struct.pack('<I4s', len(data), kind) + data

chunks = chunk(b'JSON', json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode(), b' ')
chunks += chunk(b'BIN\0', bytes(binary), b'\0')
target.write_bytes(struct.pack('<4sII', b'glTF', 2, 12 + len(chunks)) + chunks)
print(f'{len(lots)} houses, {len(plants)} plantings, +{target.stat().st_size-len(original):,} bytes')

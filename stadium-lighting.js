import * as THREE from "three";
import { createStreetLighting } from "./street-lighting.js?v=transicao-leve-2";

// The panel positions come from the reflector mesh in the published GLB.
const fixtures = [
  { center: [-69.49, 16.4, 44], aim: [-31, 0, 13], power: 2450 },
  { center: [65.68, 20.13, 46.57], aim: [30, 0, 14], power: 2600 },
  { center: [65.07, 16.4, -46.12], aim: [27, 0, -13], power: 2850 },
  { center: [-28.88, 16.4, 48.76], aim: [-32, 0, -23], power: 1250 },
  { center: [.15, 16.4, 48.76], aim: [0, 0, -21], power: 1600 },
  { center: [25.06, 16.4, 48.76], aim: [29, 0, -21], power: 1480 },
  { center: [-8.2, 17.68, -58.4], aim: [-20, 0, 13], power: 2550, haloSize: 5 },
  { center: [39.8, 17.68, -58.4], aim: [10, 0, 11], power: 2500, haloSize: 5 },
  { center: [55, 17.68, -58.4], aim: [34, 0, 9], power: 2100, haloSize: 5 }
];

// Small reflector banks on the Central stand share three light sources.
const lensCenters = [
  ...fixtures.slice(0, 6).map(({ center }) => center),
  ...[-16.41, -12.28, -7.93, -3.55, .53, 4.69, 35.97, 40.56, 45.42, 50.18, 55, 59.94]
    .map(x => [x, 17.68, -58.4])
];

const skyFragment = `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform float night;
  varying vec3 ray;

  float hash(vec2 p) {
    vec3 h = fract(vec3(p.xyx) * .1031);
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), u.x),
               mix(hash(i + vec2(0,1)), hash(i + vec2(1)), u.x), u.y);
  }

  void main() {
    vec3 d = normalize(ray);
    float altitude = max(d.y, 0.0);
    float dusk = smoothstep(.05,.52,night);
    float dark = smoothstep(.48,1.0,night);
    // A steeper night gradient keeps the skyline distinct even at shallow
    // aerial angles. The exact horizon still blends with the distant ground.
    float dayGradient = 1.0 - exp(-altitude * 3.4);
    float nightGradient = 1.0 - exp(-altitude * 6.0);
    vec3 color = mix(horizon, zenith, mix(dayGradient, nightGradient, dark));
    if (d.y > 0.0) {
      vec3 sunDir = normalize(vec3(-.26,mix(.59,-.24,dusk),.77));
      vec3 moonDir = normalize(vec3(.20,.25,-.95));
      float sun = max(0.0, dot(d,sunDir));
      float warm = sin(dusk * 3.14159);
      color += mix(vec3(1.,.85,.61),vec3(1.,.40,.13),warm) *
        ((.14 + .20 * warm) * pow(sun,16.) + 1.8 * smoothstep(.99986,.99996,sun)) * (1.0-dark);

      if (dark > 0.0) {
        // Restrained amber light pollution near the horizon, not a solid
        // blue fog over the model. Stars remain visible at low elevations.
        float cityGlow = exp(-altitude * 12.0) * smoothstep(0.0,.035,altitude);
        color += vec3(.018,.010,.003) * cityGlow * dark;
        float moon = length(d - moonDir);
        color += vec3(.61,.76,1.) * (.12 * exp(-moon * 25.) +
          .87 * (1.0 - smoothstep(.005, .0065, moon))) * dark;
        vec2 stars = vec2(atan(d.z,d.x) / 6.2831853, altitude) * vec2(340., 135.);
        vec2 cell = floor(stars);
        vec2 offset = vec2(hash(cell + 25.), hash(cell + 67.));
        float magnitude = hash(cell + 93.);
        float radius = mix(.030,.105,pow(magnitude,8.));
        float distanceToStar = length(fract(stars) - mix(vec2(.2),vec2(.8),offset));
        float star = 1.0 - smoothstep(radius * .25, radius + min(.08, fwidth(distanceToStar) * .42), distanceToStar);
        color += vec3(.72,.82,1.) * star * smoothstep(.76,.98,magnitude) * smoothstep(.005,.075,altitude) * .60 * dark;
      }

      vec2 p = d.xz * (4.4 / (altitude + .31)) + vec2(12.83,3.71);
      float vapor = .55 * noise(p) + .24 * noise(p * 2.05)
                  + .13 * noise(p * 4.15) + .06 * noise(p * 8.3);
      float dayClouds = smoothstep(.48,.67,vapor) * smoothstep(.007,.09,altitude);
      float nightClouds = smoothstep(.45,.65,vapor) * smoothstep(.004,.055,altitude);
      float clouds = mix(dayClouds,nightClouds,dark);
      vec3 nightCloud = mix(vec3(.041,.052,.070),vec3(.012,.020,.036),smoothstep(.02,.48,altitude));
      vec3 cloud = mix(mix(vec3(.89,.91,.92),vec3(.73,.37,.31),dusk),nightCloud,dark);
      cloud *= mix(.74,1.13,smoothstep(.46,.72,vapor));
      color = mix(color, cloud, clouds * mix(.84,.77,dark));
    }
    gl_FragColor = vec4(color,1.0);
    #include <colorspace_fragment>
  }
`;

function createSky(scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: {
      horizon: { value: new THREE.Color() },
      zenith: { value: new THREE.Color() },
      night: { value: 0 }
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        // Keep the sky behind every visible building and the distant ground.
        gl_Position.z = gl_Position.w * .999999;
      }
    `,
    fragmentShader: skyFragment
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(830, 36, 20), material);
  // Draw only the exposed sky pixels after opaque geometry has filled depth.
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,0.92)");
  gradient.addColorStop(.19, "rgba(255,255,255,0.52)");
  gradient.addColorStop(.42, "rgba(255,255,255,0.14)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

// Light only the existing panels in the fixture mesh. Their shared material
// also covers fittings elsewhere, so restrict emission in world space.
function illuminateLenses(model, night) {
  const panels = model.getObjectByName("diffuseTexture_24__23_pay14") ??
    model.children.find(child => child.isMesh && child.name.startsWith("diffuseTexture_24"));
  if (!panels?.material?.isMeshStandardMaterial) return;
  const material = panels.material.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.stadiumNight = night;
    shader.vertexShader = "varying vec3 stadiumWorld;\n" + shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      "#include <worldpos_vertex>\nstadiumWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;"
    );
    const checks = lensCenters.map(center =>
      `lit = max(lit, 1.0 - step(1.0, max(max(abs(stadiumWorld.x - (${center[0].toFixed(2)})) / 1.48,
        abs(stadiumWorld.y - ${center[1].toFixed(2)}) / 1.18), abs(stadiumWorld.z - (${center[2].toFixed(2)})) / 1.38)));`
    ).join("\n");
    shader.fragmentShader = "uniform float stadiumNight;\nvarying vec3 stadiumWorld;\n" +
      shader.fragmentShader.replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        if (stadiumNight > 0.0) {
          float lit = 0.0;
          ${checks}
          totalEmissiveRadiance += vec3(.67, .82, 1.) * 3.45 * lit * stadiumNight;
        }
      `);
  };
  panels.material = material;
}

export function createStadiumLighting(scene, model, renderer, sun, hemisphere) {
  const sky = createSky(scene);
  const { horizon, zenith, night } = sky.material.uniforms;
  const texture = glowTexture();
  const lampsEmitting = { value: 0 };
  const lights = fixtures.map(({ center, aim, power, haloSize = 6.8 }) => {
    const lamp = new THREE.SpotLight(0xe0edff, power, 112, .92, .67, 2);
    lamp.target.position.set(...aim);
    const panel = new THREE.Vector3(...center);
    const facing = new THREE.Vector3().subVectors(lamp.target.position, panel).normalize();
    lamp.position.copy(panel).addScaledVector(facing, .45);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, color: 0xcfe9ff, opacity: .65,
      transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, toneMapped: false
    }));
    halo.position.copy(lamp.position).addScaledVector(facing, .25);
    halo.scale.setScalar(haloSize);
    scene.add(lamp, lamp.target, halo);
    return { lamp, halo, facing, power };
  });
  illuminateLenses(model, lampsEmitting);
  const streetLighting = createStreetLighting(scene, model, texture);
  const sight = new THREE.Vector3();

  const palette = [
    [0xb7d6e9, 0x397fc4],
    [0xd0a2a1, 0x4f528d],
    [0x19293d, 0x080f22]
  ].map(pair => pair.map(hex => new THREE.Color(hex)));
  const noonSky = new THREE.Color(0xc7e6ff);
  const nightSky = new THREE.Color(0xabc6f2);
  const ground = new THREE.Color(0xb4a28e);
  const nightGround = new THREE.Color(0x868093);
  const daylight = new THREE.Color(0xffefdb);
  const sunset = new THREE.Color(0xffae78);
  const { lerp, smoothstep } = THREE.MathUtils;

  function setTime(time) {
    night.value = time;
    const segment = time < .52 ? 0 : 1;
    const blend = segment === 0 ? smoothstep(time, 0, .52) : smoothstep(time, .52, 1);
    const dark = smoothstep(time, .28, .98);
    horizon.value.copy(palette[segment][0]).lerp(palette[segment + 1][0], blend);
    zenith.value.copy(palette[segment][1]).lerp(palette[segment + 1][1], blend);
    scene.fog.color.copy(horizon.value);
    // Keep the surrounding blocks legible; reserve the haze for the far
    // edge of the city instead of tinting entire nearby buildings.
    scene.fog.near = lerp(395, 450, dark);
    scene.fog.far = lerp(850, 930, dark);
    scene.environmentIntensity = lerp(.64, .25, dark);
    hemisphere.color.copy(noonSky).lerp(nightSky, dark);
    hemisphere.groundColor.copy(ground).lerp(nightGround, dark);
    hemisphere.intensity = lerp(1.08, .74, dark);
    renderer.toneMappingExposure = lerp(1.08, 1.25, dark);
    sun.color.copy(daylight).lerp(sunset, smoothstep(time, .02, .53));
    sun.intensity = 2.95 * (1 - smoothstep(time, .12, .78));
    // Light visibility changes the renderer's shader program key (light and
    // shadow counts). Keep the same topology throughout the transition; the
    // sun's static shadow map was already generated at mount.

    lampsEmitting.value = smoothstep(time, .42, .83);
    streetLighting.setIntensity(smoothstep(time, .37, .78));
    for (const { lamp, halo, power } of lights) {
      // Only uniforms change. Keep the reflector sprites initialized as well,
      // so the first night frame does not compile a new sprite program.
      lamp.intensity = power * lampsEmitting.value;
      if (!lampsEmitting.value) halo.material.opacity = 0;
    }
  }

  function updateCamera(camera) {
    sky.position.copy(camera.position);
    if (!lampsEmitting.value) return;
    for (const { halo, facing } of lights) {
      sight.subVectors(camera.position, halo.position).normalize();
      halo.material.opacity = .78 * lampsEmitting.value * THREE.MathUtils.smoothstep(facing.dot(sight), -.12, .66);
    }
  }

  setTime(0);
  return { setTime, updateCamera };
}

// Edge positions follow the slope of the seating meshes in the current GLB.
const outlines = {
  central: { color: 0x79dbff, corners: [[-37, .72, -46.6], [61.14, .72, -46.6], [61.14,10.03,-65.12], [-37,10.03,-65.12]] },
  cativas: { color: 0xbcb6ff, corners: [[-59.35,2.96,42.85], [61.28,2.96,42.85], [61.28,6.08,48.39], [-59.35,6.08,48.39]] },
  // In the aerial view, trace the entire covered sector: the front
  // seating/walkway edge, the outer ends, and the rear edge of the roof.
  // The roof is wider than the stepped seating; keeping the front edge
  // outside its overhang makes the selected sector visible from midfield.
  cativasOverview: { color: 0xbcb6ff, corners: [
    [-59.9, 2.70, 41.05], [61.75, 2.70, 41.05],
    [61.75, 2.96, 42.85], [61.75, 8.64, 49.12],
    [-59.9, 8.64, 49.12], [-59.9, 2.96, 42.85]
  ] },
  chaco: { color: 0xffcd91, corners: [[-62.65,.27,-35.9], [-62.65,.27,37.55], [-70.57,4.07,37.55], [-70.57,4.07,-35.9]] },
  curuzu: { color: 0x8ff0c8, corners: [[62.72,.27,-39.1], [62.72,.27,37.8], [70.7,4.08,37.8], [70.7,4.08,-39.1]] }
};

export function createStandHighlight(scene) {
  const group = new THREE.Group();
  const meshes = new Map();
  const darkness = { value: 0 };
  for (const [id, { color, corners }] of Object.entries(outlines)) {
    const edge = new THREE.CurvePath();
    const raised = corners.map(([x, y, z]) => new THREE.Vector3(x, y + .32, z));
    for (const [i, vertex] of raised.entries()) {
      edge.add(new THREE.LineCurve3(vertex, raised[(i + 1) % raised.length]));
    }

    // A bright core and a wide radial, view-facing falloff. The halo stays
    // depth-tested so near walls and roofs correctly cover hidden segments.
    const core = new THREE.Mesh(
      new THREE.TubeGeometry(edge, 180, .24, 8, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), .57),
        toneMapped: false, fog: false
      })
    );
    const daylightColors = {
      central: 0x008fdd, cativas: 0x7565ef, cativasOverview: 0x7565ef,
      chaco: 0xed931c, curuzu: 0x00bb85
    };
    const halo = new THREE.Mesh(
      new THREE.TubeGeometry(edge, 180, 2.15, 16, true),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          tint: { value: new THREE.Color(daylightColors[id]) },
          lightTint: { value: new THREE.Color(color) },
          darkness
        },
        vertexShader: `
          varying vec3 viewNormal;
          varying vec3 viewPosition;
          void main() {
            vec4 point = modelViewMatrix * vec4(position, 1.0);
            viewNormal = normalMatrix * normal;
            viewPosition = -point.xyz;
            gl_Position = projectionMatrix * point;
          }
        `,
        fragmentShader: `
          uniform vec3 tint;
          uniform vec3 lightTint;
          uniform float darkness;
          varying vec3 viewNormal;
          varying vec3 viewPosition;
          void main() {
            float facing = max(dot(normalize(viewNormal), normalize(viewPosition)), 0.0);
            float fade = pow(facing, 2.6);
            float center = smoothstep(.78, 1.0, facing);
            vec3 color = mix(tint, lightTint, darkness * .65);
            color = mix(color, vec3(1.0), center * .91);
            gl_FragColor = vec4(color, fade * .97);
            #include <colorspace_fragment>
          }
        `
      })
    );
    core.visible = halo.visible = false;
    halo.renderOrder = 3;
    meshes.set(id, { core, halo });
    group.add(core, halo);
  }
  scene.add(group);
  return {
    show(hovered, aerial) {
      const edge = hovered === "cativas" && aerial ? "cativasOverview" : hovered;
      for (const [id, { core, halo }] of meshes) {
        core.visible = halo.visible = id === edge;
      }
    },
    setTime(time) { darkness.value = time; }
  };
}

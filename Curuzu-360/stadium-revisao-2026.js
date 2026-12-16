import * as THREE from "three";
import { DRACOLoader } from "./vendor/loaders/DRACOLoader.js";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";

const sectors = {
  curuzu: { marker: [-64, 14, 7], eye: [-65, 4.62, -9], target: [0, .8, 0] },
  chaco: { marker: [65, 14, -5], eye: [65, 4.62, 9], target: [0, .8, 0] },
  central: { marker: [2, 20, -49], eye: [7, 7.52, -50], target: [0, .8, 0] },
  cativas: { marker: [5, 22, 49], eye: [-7, 7.69, 49.6], target: [0, .8, 0] }
};
const places = {
  facade: { eye: [-1.4, 2.95, 68.25], target: [1, 5.35, 55.7], focal: .82 },
  walkway: { eye: [-30, 1.69, 39.36], target: [32, 1.78, 39.6], focal: 1.32 },
  monument: { eye: [60.4, 1.64, -44.55], target: [64.3, 1.25, -46.65], focal: 2.46 },
  p12: { eye: [76.0, 2.1, 66.8], target: [67.4, 2.05, 53.8], focal: 1.31 }
};
const initialOrbit = { yaw: -.69, pitch: .69, distance: 187 };
const aim = new THREE.Vector3(0, 2.5, 0);
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

function viewpoint(pose) {
  const direction = new THREE.Vector3(...pose.target).sub(new THREE.Vector3(...pose.eye));
  const yaw = Math.atan2(direction.x, direction.z);
  return {
    eye: pose.eye,
    centerYaw: yaw,
    yaw,
    pitch: Math.atan2(direction.y, Math.hypot(direction.x, direction.z)),
    zoom: 1
  };
}

export async function mount(canvas, positionMarkers) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    powerPreference: "high-performance"
  });
  renderer.setClearColor(0xb4d5ea);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc0d8e8);
  scene.fog = new THREE.Fog(0xc0d8e8, 186, 455);
  scene.add(new THREE.HemisphereLight(0xc7e6ff, 0xb4a28e, 1.08));
  const sun = new THREE.DirectionalLight(0xffefdb, 2.95);
  sun.position.set(-56, 124, 163);
  sun.castShadow = true;
  const shadowDetail = window.matchMedia("(max-width: 680px)").matches ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowDetail, shadowDetail);
  Object.assign(sun.shadow.camera, { left:-106, right:106, top:101, bottom:-101, near:22, far:425 });
  sun.shadow.normalBias = .09;
  sun.shadow.bias = -.00046;
  sun.shadow.radius = 2;
  scene.add(sun);
  const courtyardBounce = new THREE.PointLight(0xffefd9, 18, 9, 2);
  courtyardBounce.position.set(61.8, 3.2, -45.2);
  scene.add(courtyardBounce);

  // Capture a small outdoor reflection map with a cool sky and warm ground.
  const ambient = new THREE.Scene();
  const domeGeometry = new THREE.SphereGeometry(7, 24, 14);
  const domeMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 ray;
      void main() { ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
    `,
    fragmentShader: `
      varying vec3 ray;
      void main() {
        vec3 d=normalize(ray);
        vec3 horizon=vec3(.66,.76,.84);
        vec3 ground=vec3(.18,.15,.11);
        vec3 upper=vec3(.17,.37,.67);
        vec3 daylight=mix(horizon,upper,smoothstep(0.0,.9,d.y));
        daylight=mix(ground,daylight,smoothstep(-.35,.11,d.y));
        float sun=pow(max(0.0,dot(d,normalize(vec3(-.26,.59,.77)))),42.0);
        gl_FragColor=vec4(daylight+vec3(4.0,3.4,2.6)*sun,1.0);
      }
    `
  });
  ambient.add(new THREE.Mesh(domeGeometry,domeMaterial));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(ambient, .025, .1, 30, { size:128 });
  scene.environment = reflections.texture;
  scene.environmentIntensity = .64;
  pmrem.dispose();
  domeGeometry.dispose();
  domeMaterial.dispose();
  const camera = new THREE.PerspectiveCamera(41, 1, .25, 650);
  const forward = new THREE.Vector3();
  const projected = new THREE.Vector3();

  const decoder = new DRACOLoader();
  decoder.setDecoderPath(new URL("./vendor/draco/", import.meta.url).href);
  decoder.setWorkerLimit(2);
  const loader = new GLTFLoader().setDRACOLoader(decoder);
  try {
    const model = await loader.loadAsync(new URL("./assets/curuzu-revisao-2026.glb", import.meta.url).href);
    model.scene.traverse(object => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      object.receiveShadow = !materials.some(material => material.transparent);
      object.castShadow = object.receiveShadow && !object.name.includes("Horizonte");
    });
    scene.add(model.scene);
    renderer.shadowMap.needsUpdate = true;
  } catch (error) {
    reflections.dispose();
    renderer.dispose();
    throw error;
  } finally {
    decoder.dispose();
  }

  let mode = "overview";
  let sector = "central";
  let orbit = { ...initialOrbit };
  let seat = viewpoint(sectors[sector]);
  let frame = 0;
  let pointer = null;
  let lastWidth = 0;
  let lastHeight = 0;
  let lastRatio = 0;

  function draw() {
    frame = 0;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || renderer.getContext().isContextLost()) return;
    const ratio = Math.min(width < 620 ? 1.25 : 1.6, devicePixelRatio || 1);
    if (width !== lastWidth || height !== lastHeight || ratio !== lastRatio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      lastWidth = width;
      lastHeight = height;
      lastRatio = ratio;
    }
    camera.aspect = width / height;
    camera.up.copy(up);
    const overview = mode === "overview";
    if (overview) {
      const distance = orbit.distance * Math.max(1, 1.27 / camera.aspect);
      const radius = Math.cos(orbit.pitch) * distance;
      camera.position.set(aim.x + Math.sin(orbit.yaw) * radius,
        aim.y + Math.sin(orbit.pitch) * distance, aim.z + Math.cos(orbit.yaw) * radius);
      camera.fov = 41;
      camera.lookAt(aim);
    } else {
      camera.position.set(...seat.eye);
      forward.set(Math.sin(seat.yaw) * Math.cos(seat.pitch), Math.sin(seat.pitch),
        Math.cos(seat.yaw) * Math.cos(seat.pitch));
      const focal = (places[mode]?.focal ?? Math.min(1.24, camera.aspect * 1.12)) * seat.zoom;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(1 / focal));
      camera.lookAt(projected.copy(camera.position).add(forward));
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    positionMarkers(mode, Object.fromEntries(Object.entries(sectors).map(([id, item]) => {
      projected.set(...item.marker).project(camera);
      const x = width * (.5 + projected.x / 2);
      const y = height * (.5 - projected.y / 2);
      return [id, { x, y, visible: projected.z > -1 && projected.z < 1 &&
        x > 35 && x < width - 35 && y > 56 && y < height - 45 }];
    })));
  }

  function drawSoon() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function setView(view, id) {
    mode = view;
    sector = id;
    seat = viewpoint(places[mode] ?? sectors[sector]);
    drawSoon();
  }

  function rotate(x, y) {
    if (mode === "overview") {
      orbit.yaw -= x * .006;
      orbit.pitch = clamp(orbit.pitch + y * .005, .2, 1.35);
    } else {
      seat.yaw = clamp(seat.yaw + x * .0054, seat.centerYaw - 1.35, seat.centerYaw + 1.35);
      seat.pitch = clamp(seat.pitch + y * .0045, -.77, .62);
    }
    drawSoon();
  }

  function zoom(direction) {
    if (mode === "overview") orbit.distance = clamp(orbit.distance * .87 ** direction, 99, 284);
    else seat.zoom = clamp(seat.zoom * 1.14 ** direction, .8, 2);
    drawSoon();
  }

  function reset() {
    orbit = { ...initialOrbit };
    setView(mode, sector);
  }

  canvas.addEventListener("pointerdown", event => {
    if (pointer || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    rotate(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener("lostpointercapture", () => {
    pointer = null;
    canvas.classList.remove("dragging");
  });
  canvas.addEventListener("keydown", event => {
    const rotations = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
    if (Object.hasOwn(rotations, event.key)) rotate(...rotations[event.key]);
    else if (event.key === "+" || event.key === "=") zoom(1);
    else if (event.key === "-") zoom(-1);
    else return;
    event.preventDefault();
  });
  canvas.addEventListener("wheel", event => {
    if (document.activeElement !== canvas) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  new ResizeObserver(drawSoon).observe(canvas);
  draw();
  return { setView, zoom, reset };
}

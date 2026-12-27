import * as THREE from "three";
import { DRACOLoader } from "./vendor/loaders/DRACOLoader.js";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { createStadiumLighting, createStandHighlight } from "./stadium-lighting.js?v=halo-setor-1";

import { stabilizeSurfaces, nearClipForView, detailTurf } from "./stadium-surface-fixes.js?v=entorno-1";

const sectors = {
  curuzu: { eye: [66.6, 4.4, -9], target: [0, .8, 0] },
  chaco: { eye: [-66.6, 4.4, 9], target: [0, .8, 0] },
  central: { eye: [7, 6.4, -55.8], target: [0, .8, 0] },
  cativas: { eye: [-7, 5.8, 46.1], target: [0, .8, 0] }
};
const places = {
  facade: { eye: [-1.4, 2.95, 63.5], target: [1, 5.2, 49.8], focal: .82 },
  monument: { eye: [-48.6, 1.9, -45.2], target: [-52.2, 2.05, -47.6], focal: 1.25 }
};
const initialOrbit = { yaw: -.69, pitch: .69, distance: 187 };
const aim = new THREE.Vector3(0, 2.5, 0);
const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const { lerp, smoothstep } = THREE.MathUtils;

function overviewPosition(orbit, aspect, out) {
  const distance = orbit.distance * Math.max(1, 1.27 / aspect);
  const radius = Math.cos(orbit.pitch) * distance;
  out.set(Math.sin(orbit.yaw) * radius, aim.y + Math.sin(orbit.pitch) * distance,
    Math.cos(orbit.yaw) * radius);
  // Keep the aerial camera outside the tower directly behind Central.
  const clearance = Math.max(Math.abs(out.x - 20) - 13, Math.abs(out.z + 88.5) - 7.5);
  out.y = lerp(Math.max(71, out.y), out.y, smoothstep(clearance, 1, 24));
  return out;
}

function turn(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

// Move in polar coordinates around midfield so the horizon stays level,
// even when the selected stand is directly across the pitch.
function flightPath(start, end, t, out) {
  const a = Math.atan2(start.x, start.z);
  const b = Math.atan2(end.x, end.z);
  const r0 = Math.hypot(start.x, start.z);
  const r1 = Math.hypot(end.x, end.z);
  // Clear the surrounding buildings first at shallow viewing angles.
  // For an interrupted flight only lift if still outside the stadium.
  const lift = start.y > 16 && r0 > 75 ? .26 * smoothstep(90 - start.y, 0, 64) : 0;
  const drop = end.y > 16 && r1 > 75 ? .26 * smoothstep(90 - end.y, 0, 64) : 0;
  const progress = clamp((t - lift) / (1 - lift - drop), 0, 1);
  const angle = a + turn(b - a) * smoothstep(progress, .1, .9);
  const u = .5 - .5 * Math.cos(Math.PI * progress);
  const v = 1 - u;
  // Move over the grass before descending beneath the Cativas roof.
  // The return uses the same arc in reverse.
  const radius = v ** 3 * r0 + 3 * v * u * 16 + u ** 3 * r1;
  const h1 = start.y > 16 ? Math.max(46, start.y * .38) : start.y + 1;
  const h2 = end.y > 16 ? Math.max(46, end.y * .38) : end.y + 1;
  let height = v ** 3 * start.y + 3 * v * u * (v * h1 + u * h2) + u ** 3 * end.y;
  if (r0 > 75 && start.y > 16) height = Math.max(height,
    90 * (1 - smoothstep(u, .36 * smoothstep(r0, 75, 400), .91)));
  if (r1 > 75 && end.y > 16) height = Math.max(height,
    90 * (1 - smoothstep(v, .36 * smoothstep(r1, 75, 400), .91)));
  if (t < lift) height = lerp(start.y, height, smoothstep(t, 0, lift));
  if (t > 1 - drop) height = lerp(end.y, height, smoothstep(1 - t, 0, drop));
  out.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
  return u;
}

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

// World-space limits of the stands in curuzu-patio-chaco.glb. Several
// sections share a mesh, so classify the visible hit, not the mesh name.
const bounds = (min, max) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
const stands = Object.entries({
  central: bounds([-37.6, .7, -65.5], [61.8, 17.5, -44]),
  cativas: bounds([-59.8, 1.7, 40.5], [61.8, 11.5, 51.5]),
  chaco: bounds([-71.7, .6, -38], [-60.3, 7.3, 39]),
  curuzu: bounds([60.3, .6, -40], [71.7, 7.3, 39.6])
});

export async function mount(canvas, selectSector) {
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

  // Start downloading/decoding while creating the environment.
  const decoder = new DRACOLoader();
  decoder.setDecoderPath(new URL("./vendor/draco/", import.meta.url).href);
  const cores = navigator.hardwareConcurrency || 4;
  decoder.setWorkerLimit(Math.min(4, Math.max(2, cores - 3)));
  decoder.preload(typeof WebAssembly === "object" && cores >= 4 ? 2 : 0);
  const loader = new GLTFLoader().setDRACOLoader(decoder);
  const modelPending = loader.loadAsync(new URL("./assets/curuzu-patio-chaco.glb?v=escudos-vidro-1", import.meta.url).href);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb7d6e9, 395, 850);
  const hemisphere = new THREE.HemisphereLight(0xc7e6ff, 0xb4a28e, 1.08);
  scene.add(hemisphere);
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
  const camera = new THREE.PerspectiveCamera(41, 1, .25, 1100);
  const forward = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const picker = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const stadiumMeshes = [];
  const stadiumBounds = [];
  let acceleratedPick = null;

  let lighting;
  try {
    const model = await modelPending;
    const textures = new Set();
    const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    model.scene.traverse(object => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      // Preserve texture detail on oblique surfaces such as the pitch, seats
      // and facade, without enlarging the texture files or adding a post-pass.
      for (const material of materials) {
        const map = material.map;
        if (!map || textures.has(map)) continue;
        textures.add(map);
        map.anisotropy = anisotropy;
        map.needsUpdate = true;
      }
      object.receiveShadow = !materials.some(material => material.transparent);
      object.castShadow = object.receiveShadow && !object.name.includes("Horizonte");
    });
    scene.add(model.scene);
    model.scene.updateMatrixWorld(true);
    stabilizeSurfaces(model.scene, renderer.capabilities.getMaxAnisotropy());
    detailTurf(model.scene);
    const interior = bounds([-72, 0, -66], [72, 22, 53]);
    const box = new THREE.Box3();
    model.scene.traverse(object => {
      if (object.isMesh && box.setFromObject(object).intersectsBox(interior)) {
        stadiumMeshes.push(object);
        stadiumBounds.push(...box.min.toArray(), ...box.max.toArray());
      }
    });
    lighting = createStadiumLighting(scene, model.scene, renderer, sun, hemisphere);
    // The stadium and city are static. Their matrices are already current;
    // keep camera and lighting updates independent of the model transforms.
    model.scene.traverse(object => { object.matrixAutoUpdate = false; });
    scene.matrixAutoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  } catch (error) {
    reflections.dispose();
    renderer.dispose();
    throw error;
  } finally {
    decoder.dispose();
  }

  const highlight = createStandHighlight(scene);
  let mode = "overview";
  let sector = "central";
  highlight.show(null, true);
  let orbit = { ...initialOrbit };
  let seat = viewpoint(sectors[sector]);
  let frame = 0;
  let pointer = null;
  let lastWidth = 0;
  let lastHeight = 0;
  let lastRatio = 0;
  let motionUntil = 0;
  let settleTimer = 0;
  let motionScale = 1;
  let lastAnimatedFrame = 0;
  let slowFrames = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const destination = new THREE.Vector3();
  let flight = null;
  let timeOfDay = 0;
  let timeTransition = null;
  let hoveredStand = null;

  function startFlight(target) {
    const start = camera.position.clone();
    const azimuth = Math.atan2(start.x, start.z);
    const delta = turn(Math.atan2(target.x, target.z) - azimuth);
    camera.getWorldDirection(forward);
    return {
      start, time: performance.now(), fov: camera.fov,
      duration: 1050 + 165 * Math.abs(delta) + Math.min(350, start.distanceTo(target) * 1.6),
      yawOffset: turn(Math.atan2(-forward.x, -forward.z) - azimuth),
      pitchOffset: Math.asin(clamp(forward.y, -1, 1)) -
        Math.atan2(.8 - start.y, Math.hypot(start.x, start.z))
    };
  }

  function markMotion() {
    motionUntil = performance.now() + 150;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(drawSoon, 165);
  }

  function resizeBuffer(width, height, now, animated) {
    // Render at display density when still (including Retina screens), with
    // limited supersampling on standard displays. Use a smaller buffer during
    // movement and cap total pixels rather than penalizing narrow viewports.
    const moving = animated || now < motionUntil;
    const dpr = devicePixelRatio || 1;
    const idleDensity = Math.min(2.25, Math.max(1.5, dpr));
    const motionDensity = Math.min(1.6, Math.max(1.15, dpr));
    const pixelBudget = moving ? 1_100_000 : 2_400_000;
    const density = Math.min(idleDensity, Math.sqrt(pixelBudget / (width * height)));
    const ratio = moving ? Math.min(density, motionDensity) * motionScale : density;

    if (width !== lastWidth || height !== lastHeight || ratio !== lastRatio) {
      // One resize, not an intermediate allocation at the old CSS dimensions.
      renderer.setDrawingBufferSize(width, height, ratio);
      lastWidth = width;
      lastHeight = height;
      lastRatio = ratio;
      return true;
    }
    return false;
  }

  function draw(now = performance.now()) {
    frame = 0;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || renderer.getContext().isContextLost()) return;
    camera.aspect = width / height;
    camera.up.copy(up);
    const overview = mode === "overview";
    if (overview) {
      overviewPosition(orbit, camera.aspect, camera.position);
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
    if (flight) {
      const t = clamp((now - flight.time) / flight.duration, 0, 1);
      if (t >= 1 || reducedMotion.matches) {
        flight = null;
      } else {
        // The normal view calculation above supplies a live destination,
        // including any zoom, drag or resize during the flight.
        destination.copy(camera.position);
        const p = camera.position;
        const u = flightPath(flight.start, destination, t, p);
        const yaw = Math.atan2(p.x, p.z) +
          lerp(flight.yawOffset, overview ? 0 : seat.yaw - seat.centerYaw, u);
        const finalPitch = overview ? Math.atan2(aim.y - destination.y, Math.hypot(destination.x, destination.z)) : seat.pitch;
        const pitchOffset = finalPitch - Math.atan2(.8 - destination.y, Math.hypot(destination.x, destination.z));
        const pitch = Math.atan2(.8 - p.y, Math.hypot(p.x, p.z)) + lerp(flight.pitchOffset, pitchOffset, u);
        camera.rotation.set(pitch, yaw, 0, "YXZ");
        camera.fov = lerp(flight.fov, camera.fov, u);
        drawSoon();
      }
    }
    if (timeTransition) {
      const { start, from, to, duration } = timeTransition;
      const progress = clamp((now - start) / duration, 0, 1);
      timeOfDay = lerp(from, to, smoothstep(progress, 0, 1));
      lighting.setTime(timeOfDay);
      highlight.setTime(timeOfDay);
      if (progress === 1) timeTransition = null;
      else drawSoon();
    }
    const animated = Boolean(flight || timeTransition);
    // Learn from sustained animation frame times, not from idle pauses or
    // isolated shader/resize spikes. Once reduced, hold the new motion scale
    // for the session to avoid repeated framebuffer allocations.
    if (animated && lastAnimatedFrame) {
      slowFrames = now - lastAnimatedFrame > 28 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 4) {
        motionScale = Math.max(.65, motionScale * .85);
        slowFrames = 0;
      }
    } else {
      slowFrames = 0;
    }
    const resized = resizeBuffer(width, height, now, animated);
    lastAnimatedFrame = animated && !resized ? now : 0;
    camera.near = nearClipForView(overview, Boolean(flight), camera.position.y);
    camera.updateProjectionMatrix();
    lighting.updateCamera(camera);
    renderer.render(scene, camera);
  }

  function drawSoon() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function setView(view, id) {
    clearHover();
    const toSeat = view === "seat" && (mode === "overview" || (mode === "seat" && sector !== id));
    const returning = view === "overview" && mode === "seat";
    flight = null;
    if (!reducedMotion.matches && (toSeat || returning)) {
      if (toSeat) destination.set(...sectors[id].eye);
      else overviewPosition(orbit, camera.aspect, destination);
      flight = startFlight(destination);
    }
    mode = view;
    sector = id;
    syncHighlight();
    seat = viewpoint(places[mode] ?? sectors[sector]);
    drawSoon();
  }

  function rotate(x, y) {
    markMotion();
    clearHover();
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
    markMotion();
    clearHover();
    if (mode === "overview") orbit.distance = clamp(orbit.distance * .87 ** direction, 99, 284);
    else seat.zoom = clamp(seat.zoom * 1.14 ** direction, .8, 2);
    drawSoon();
  }

  function reset() {
    orbit = { ...initialOrbit };
    setView(mode, sector);
  }

  function canPickStand() {
    return (mode === "overview" || mode === "seat") && !flight;
  }

  function pickStand(x, y) {
    if (!canPickStand()) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height);
    picker.setFromCamera(ndc, camera);
    const aerial = mode === "overview";
    const canSelect = id => aerial || id !== sector;
    if (!stands.some(([id, box]) => canSelect(id) && picker.ray.intersectsBox(box))) return;
    // A bounding box alone would also catch the sky above stepped rows.
    // Respect foreground occlusion, but allow looking through pitch glass.
    const hit = acceleratedPick ? acceleratedPick(picker) : picker.intersectObjects(stadiumMeshes, false).find(({ object, face }) => {
      const material = Array.isArray(object.material) ? object.material[face.materialIndex] : object.material;
      return !material.transparent;
    });
    if (!hit) return;
    return stands.find(([id, box]) => canSelect(id) && box.containsPoint(hit.point))?.[0];
  }

  function syncHighlight() {
    highlight.show(canPickStand() ? hoveredStand : null, mode === "overview");
  }

  let hoverTimer = 0;
  let mousePoint = null;
  function setHoveredStand(id) {
    if (hoveredStand === id) return;
    hoveredStand = id;
    canvas.style.cursor = id ? "pointer" : "";
    syncHighlight();
    drawSoon();
  }

  function clearHover() {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    mousePoint = null;
    setHoveredStand(null);
  }
  canvas.addEventListener("pointerleave", clearHover);
  window.addEventListener("blur", clearHover);
  canvas.addEventListener("pointerdown", event => {
    clearHover();
    if (pointer) {
      pointer.canPick = false;
      return;
    }
    if (event.button !== 0 || !event.isPrimary) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY,
      canPick: canPickStand(), dragging: false,
      threshold: event.pointerType === "touch" ? 9 : 5 };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", event => {
    if (!pointer) {
      if (canPickStand() && event.pointerType === "mouse") {
        mousePoint = [event.clientX, event.clientY];
        // Throttle picking while retaining the latest position during movement.
        if (!hoverTimer) hoverTimer = setTimeout(() => {
          hoverTimer = 0;
          if (mousePoint) setHoveredStand(pickStand(...mousePoint) ?? null);
        }, 36);
      }
      return;
    }
    if (event.pointerId !== pointer.id) return;
    if (!pointer.dragging && pointer.canPick &&
        Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < pointer.threshold) return;
    pointer.dragging = true;
    rotate(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  function releasePointer(event) {
    if (pointer?.id !== event.pointerId) return;
    const tap = event.type === "pointerup" && pointer.canPick && !pointer.dragging &&
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < pointer.threshold;
    pointer = null;
    canvas.classList.remove("dragging");
    motionUntil = 0;
    clearTimeout(settleTimer);
    drawSoon();
    if (tap) {
      const id = pickStand(event.clientX, event.clientY);
      if (id) selectSector(id);
    }
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, releasePointer);
  }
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
  new ResizeObserver(() => {
    // The first notification often repeats the size already drawn at mount.
    if (canvas.clientWidth !== lastWidth || canvas.clientHeight !== lastHeight) drawSoon();
  }).observe(canvas);
  draw();
  // Initialize Rust after the first image; a blocked module never prevents
  // users from viewing the stadium or selecting a sector.
  canvas.dataset.pickerEngine = "js";
  const initPicker = () => {
    import("./wasm/stand-picker.js?v=1")
      .then(({ createStandPicker }) => createStandPicker(stadiumMeshes, stadiumBounds))
      .then(pick => {
        if (pick) {
          acceleratedPick = pick;
          canvas.dataset.pickerEngine = "wasm";
        }
      })
      .catch(() => { /* preserve the original picking path */ });
  };
  if ("WebAssembly" in window) {
    if ("requestIdleCallback" in window) window.requestIdleCallback(initPicker, { timeout: 1800 });
    else setTimeout(initPicker, 800);
  }
  function setNight(enabled) {
    const to = Number(enabled);
    if (reducedMotion.matches || Math.abs(timeOfDay - to) < .005) {
      timeTransition = null;
      timeOfDay = to;
      lighting.setTime(to);
      highlight.setTime(to);
    } else {
      timeTransition = {
        from: timeOfDay, to, start: performance.now(),
        duration: Math.max(300, 2500 * Math.abs(to - timeOfDay))
      };
    }
    drawSoon();
  }

  return { setView, setNight, zoom, reset };
}

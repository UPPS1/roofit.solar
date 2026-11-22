import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Metres, Y up. This synthetic marketing model is independent of measurement data.
const WIDTH = 8.4;
const LENGTH = 11.8;
const EAVE = 3.35;
const RIDGE = 6.25;
const PITCH = Math.atan2(RIDGE - EAVE, WIDTH / 2);
const SLOPE = Math.hypot(WIDTH / 2 + 0.38, RIDGE - EAVE + 0.38 * Math.tan(PITCH));
type Material = THREE.MeshStandardMaterial;

function material(color: number, roughness = 0.75, metalness = 0): Material {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  mat: Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Repeated architectural details share one draw call and one geometry. */
function instances(
  parent: THREE.Object3D,
  size: [number, number, number],
  positions: [number, number, number][],
  mat: Material,
): void {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...size), mat, positions.length);
  const matrix = new THREE.Matrix4();
  positions.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(...p)));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

function gable(parent: THREE.Object3D, z: number, mat: Material): void {
  const shape = new THREE.Shape();
  shape.moveTo(-WIDTH / 2, EAVE);
  shape.lineTo(WIDTH / 2, EAVE);
  shape.lineTo(0, RIDGE);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.z = z - 0.08;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
}

function windowUnit(parent: THREE.Object3D, width: number, height: number, mullions: number): void {
  const frame = material(0x252a28, 0.45, 0.25);
  const reflection = document.createElement('canvas');
  reflection.width = 64;
  reflection.height = 128;
  const ctx = reflection.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 48, 128);
  sky.addColorStop(0, '#b6c6cb');
  sky.addColorStop(0.42, '#809698');
  sky.addColorStop(0.62, '#485e5e');
  sky.addColorStop(1, '#243331');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 64, 128);
  const reflectionMap = new THREE.CanvasTexture(reflection);
  reflectionMap.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xd7e2df,
    map: reflectionMap,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.8,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.5,
  });
  const interior = material(0x252b28);
  const curtain = material(0xaaa998);
  // Dark recess, slim perimeter frame, and glazing in front of the interior.
  // No opaque stripe or painted crossbar across the glass.
  box(parent, [width, height, 0.03], [0, 0, 0.015], interior);
  for (const side of [-1, 1]) {
    box(parent, [0.055, height + 0.11, 0.15], [side * (width / 2 + 0.0275), 0, 0.075], frame);
    box(parent, [width + 0.11, 0.055, 0.15], [0, side * (height / 2 + 0.0275), 0.075], frame);
    box(parent, [width * 0.09, height - 0.06, 0.012], [side * width * 0.445, 0, 0.05], curtain);
  }
  const glazing = box(parent, [width, height, 0.012], [0, 0, 0.11], glass);
  glazing.castShadow = false;
  for (let i = 1; i <= mullions; i++) {
    box(parent, [0.038, height, 0.07], [-width / 2 + (width * i) / (mullions + 1), 0, 0.14], frame);
  }
  box(parent, [width + 0.19, 0.045, 0.23], [0, -height / 2 - 0.06, 0.08], frame);
}

function buildHouse(): THREE.Group {
  const house = new THREE.Group();
  const plaster = material(0xf0eee2, 0.9);
  const timber = material(0xb88c5b, 0.83);
  const timberLight = material(0xc59b6c, 0.82);
  const roofMat = material(0x202725, 0.58, 0.35);
  const trim = material(0x252e2c, 0.46, 0.5);
  const stone = material(0xc3c4b8, 0.95);
  box(house, [WIDTH + 0.12, 0.24, LENGTH + 0.12], [0, 0.15, 0], stone);
  box(house, [WIDTH, EAVE - 0.24, LENGTH], [0, (EAVE + 0.24) / 2, 0], plaster);
  gable(house, LENGTH / 2, timber);
  gable(house, -LENGTH / 2, plaster);

  // Timber battens terminate precisely at the sloping roof line.
  for (let x = -WIDTH / 2 + 0.09; x < WIDTH / 2; x += 0.18) {
    const height = (WIDTH / 2 - Math.abs(x)) * Math.tan(PITCH) - 0.08;
    if (height > 0)
      box(house, [0.075, height, 0.065], [x, EAVE + height / 2, LENGTH / 2 + 0.12], timberLight);
  }
  const frontGlass = new THREE.Group();
  frontGlass.position.set(-0.95, 1.65, LENGTH / 2 + 0.1);
  house.add(frontGlass);
  windowUnit(frontGlass, 4.8, 2.55, 2);
  box(house, [1.6, 2.95, 0.18], [2.7, 1.76, LENGTH / 2 + 0.08], timber);
  instances(
    house,
    [0.035, 2.85, 0.035],
    Array.from({ length: 12 }, (_, i) => [2.02 + i * 0.12, 1.76, LENGTH / 2 + 0.19]),
    timberLight,
  );
  box(house, [0.045, 0.52, 0.065], [2.25, 1.65, LENGTH / 2 + 0.25], trim);
  const attic = new THREE.Group();
  attic.position.set(0, 4.2, LENGTH / 2 + 0.15);
  house.add(attic);
  windowUnit(attic, 1.52, 0.95, 1);

  for (const z of [-3.75, 0, 3.35]) {
    const unit = new THREE.Group();
    unit.position.set(WIDTH / 2 + 0.075, 1.76, z);
    unit.rotation.y = Math.PI / 2;
    house.add(unit);
    windowUnit(unit, z === 0 ? 2.4 : 1.65, z === 0 ? 2.35 : 1.65, 1);
  }
  for (const z of [-3.3, 2.6]) {
    const unit = new THREE.Group();
    unit.position.set(-WIDTH / 2 - 0.075, 1.8, z);
    unit.rotation.y = -Math.PI / 2;
    house.add(unit);
    windowUnit(unit, 1.6, 1.6, 1);
  }
  const rear = new THREE.Group();
  rear.position.set(0, 1.75, -LENGTH / 2 - 0.09);
  rear.rotation.y = Math.PI;
  house.add(rear);
  windowUnit(rear, 3.2, 2.3, 2);

  // Local roof X runs down the slope, Y is the outward normal.
  for (const side of [-1, 1]) {
    const roof = new THREE.Group();
    roof.position.y = RIDGE + 0.04;
    // Mirror the slope using a rotation about Y, keeping normals outward.
    roof.rotation.set(0, side === 1 ? 0 : Math.PI, -PITCH);
    house.add(roof);
    box(roof, [SLOPE, 0.13, LENGTH + 0.8], [SLOPE / 2, 0, 0], roofMat);
    instances(
      roof,
      [SLOPE, 0.035, 0.018],
      Array.from({ length: 27 }, (_, i) => [SLOPE / 2, 0.083, -6.175 + i * 0.475]),
      roofMat,
    );
    for (const z of [-LENGTH / 2 - 0.42, LENGTH / 2 + 0.42]) {
      box(roof, [SLOPE + 0.025, 0.23, 0.075], [SLOPE / 2, -0.035, z], trim);
    }
    box(roof, [0.18, 0.2, LENGTH + 0.92], [SLOPE, -0.055, 0], trim);
    if (side === 1) {
      const panels: [number, number, number][] = [];
      const cells: [number, number, number][] = [];
      // NuClick 2.0 reference: 475 x 2051 mm roof coverage, two cell columns,
      // 18 half-cell rows; PV glass sits inside the continuous standing seams.
      // https://roofit.solar/solar-roof/solar-roof-panels/
      const pvGlass = material(0x111716, 0.3, 0.2);
      const cellMat = material(0x19211f, 0.32, 0.28);
      for (let row = 0; row < 2; row++) {
        for (let column = 0; column < 22; column++) {
          const x = 0.65 + row * 2.051;
          const z = -4.9875 + column * 0.475;
          panels.push([x + 1.0255, 0.072, z]);
          for (let a = 0; a < 18; a++) {
            for (let b = 0; b < 2; b++) cells.push([x + 0.135 + a * 0.1047, 0.0765, z - 0.105 + b * 0.21]);
          }
        }
      }
      instances(roof, [1.91, 0.006, 0.427], panels, pvGlass);
      instances(roof, [0.1, 0.002, 0.202], cells, cellMat);
    } else {
      for (const z of [-2.5, 2.5]) {
        box(roof, [1.2, 0.08, 0.9], [2.65, 0.13, z], trim);
        box(roof, [1.05, 0.025, 0.75], [2.65, 0.18, z], material(0x718e8c, 0.18, 0.5));
      }
    }
  }
  box(house, [0.15, 0.13, LENGTH + 0.87], [0, RIDGE + 0.15, 0], trim);
  for (const side of [-1, 1]) {
    const x = side * (WIDTH / 2 + 0.42);
    box(house, [0.14, 0.14, LENGTH + 0.9], [x, EAVE - 0.23, 0], trim);
    for (const z of [-LENGTH / 2 + 0.2, LENGTH / 2 - 0.2]) {
      box(house, [0.085, EAVE - 0.35, 0.085], [side * (WIDTH / 2 + 0.12), (EAVE - 0.35) / 2 + 0.15, z], trim);
      box(house, [0.38, 0.085, 0.085], [side * (WIDTH / 2 + 0.25), EAVE - 0.3, z], trim);
    }
  }
  box(house, [0.62, 1.25, 0.7], [-1.5, 5.65, -3.65], roofMat);
  box(house, [0.8, 0.11, 0.88], [-1.5, 6.32, -3.65], trim);
  box(house, [WIDTH + 0.9, 0.16, 2.3], [0.1, 0.15, LENGTH / 2 + 1], timber);
  instances(
    house,
    [WIDTH + 0.9, 0.018, 0.018],
    Array.from({ length: 16 }, (_, i) => [0.1, 0.238, LENGTH / 2 + 0.02 + i * 0.14]),
    timberLight,
  );
  box(house, [3.2, 0.12, 0.5], [-0.7, 0.06, LENGTH / 2 + 2.25], stone);
  return house;
}

/** Transparent radial contact shadow, without an opaque rectangular floor. */
function contactShadow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.45, '#777777');
  gradient.addColorStop(1, '#000000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(17, 21),
    new THREE.MeshBasicMaterial({
      color: 0x25301e,
      alphaMap: new THREE.CanvasTexture(canvas),
      opacity: 0.2,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.05;
  return mesh;
}

export function mountHeroHouse(
  host: HTMLDivElement,
  callbacks: { onReady: () => void; onUnavailable: () => void },
): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    callbacks.onUnavailable();
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const initialPosition = new THREE.Vector3(16, 11, 19);
  const target = new THREE.Vector3(0, 2.7, 0.5);
  camera.position.copy(initialPosition);
  camera.near = 0.1;
  camera.far = 100;
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = Math.PI / 4.5;
  controls.maxPolarAngle = Math.PI / 2.2;
  controls.update();
  // One finger scrolls the page; two fingers rotate, without hijacking mobile scrolling.
  controls.touches.ONE = THREE.TOUCH.PAN;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  renderer.domElement.style.touchAction = 'pan-y';

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.65;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xf5f8ec, 0xb9bd9d, 2));
  const sun = new THREE.DirectionalLight(0xfff3d9, 4.2);
  sun.position.set(-7, 14, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -11;
  sun.shadow.camera.right = sun.shadow.camera.top = 11;
  sun.shadow.camera.far = 45;
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.0002;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd5e7f0, 1.4);
  fill.position.set(10, 6, -6);
  scene.add(fill);
  const house = buildHouse();
  scene.add(house, contactShadow());

  let frame = 0;
  let visible = true;
  let contextLost = false;
  let interacted = false;
  let lastTime = 0;
  let elapsed = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const render = (time: number) => {
    frame = 0;
    if (!visible || document.hidden || contextLost) return;
    if (lastTime) elapsed += Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    if (!motion.matches && !interacted) house.rotation.y = Math.sin(elapsed * 0.22) * 0.075;
    const changed = controls.update();
    renderer.render(scene, camera);
    if ((!motion.matches && !interacted) || changed) requestRender();
  };
  const requestRender = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(9.1, 10.9 / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    requestRender();
  };
  const interact = () => {
    interacted = true;
    requestRender();
  };
  const onKey = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
    event.preventDefault();
    interacted = true;
    house.rotation.y = 0;
    if (event.key === 'Home') {
      camera.position.copy(initialPosition);
      controls.target.copy(target);
    } else {
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (event.key === 'ArrowLeft') spherical.theta -= 0.13;
      if (event.key === 'ArrowRight') spherical.theta += 0.13;
      if (event.key === 'ArrowUp') spherical.phi -= 0.1;
      if (event.key === 'ArrowDown') spherical.phi += 0.1;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
    }
    controls.update();
    requestRender();
  };
  const onVisibility = () => {
    lastTime = 0;
    requestRender();
  };
  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    renderer.domElement.style.visibility = 'hidden';
    callbacks.onUnavailable();
  };
  const onContextRestored = () => {
    contextLost = false;
    renderer.domElement.style.visibility = 'visible';
    requestRender();
    callbacks.onReady();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    lastTime = 0;
    if (visible) requestRender();
  });
  intersection.observe(host);
  controls.addEventListener('start', interact);
  controls.addEventListener('change', requestRender);
  host.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  motion.addEventListener('change', onVisibility);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
  resize();
  renderer.render(scene, camera);
  callbacks.onReady();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    intersection.disconnect();
    controls.removeEventListener('start', interact);
    controls.removeEventListener('change', requestRender);
    controls.dispose();
    host.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    motion.removeEventListener('change', onVisibility);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      if (object instanceof THREE.InstancedMesh) object.dispose();
      for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(mat);
        if ('map' in mat && mat.map instanceof THREE.Texture) textures.add(mat.map);
        if ('alphaMap' in mat && mat.alphaMap instanceof THREE.Texture) textures.add(mat.alphaMap);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((mat) => mat.dispose());
    textures.forEach((texture) => texture.dispose());
    environment.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

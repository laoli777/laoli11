import * as THREE from "./vendor/three.module.min.js";

const canvas = document.getElementById("xinghui-webgl");
const viewport = document.getElementById("debug-scene-viewport");

let renderer;
let scene;
let camera;
let clock;
let running = false;
let floor;
let player;
let playerRig;
let marker;
let runes;
let starDome;
let dust;
let shardLight;
let target = null;
let pendingNpc = -1;
let pendingLocation = null;
let npcs = [];
let locationMarkers = [];
let gameState = null;
let gameMode = false;
let resizeObserver;
let lastRenderAt = 0;
let fpsWindowAt = 0;
let renderFrames = 0;
let renderFps = 0;
const pressedKeys = new Set();

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const walkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.28);
const cyan = new THREE.Color(0x50e8ff);

const NPC_SPECS = [
  ["陆沉", 0x153c52, 0x101723, true],
  ["苏月", 0xe8e5f0, 0x9b79bf],
  ["林星遥", 0xe9e4d7, 0x8f69b8],
  ["顾夜白", 0x224d3c, 0x171b18],
  ["沈青瓷", 0x74518e, 0xb181bf],
  ["齐风", 0x4d5960, 0x20303b],
  ["姜瓷", 0x91bdd5, 0xe7edf0],
  ["季风眠", 0x625b51, 0x34302b, true],
  ["容若", 0x11131a, 0x05070b],
  ["韩昭", 0x376d62, 0x183b36],
  ["楚怀瑾", 0x454953, 0x1c2028],
  ["傅云深", 0x302737, 0x9b7833],
  ["沈吟秋", 0xd8cdb1, 0x786952, true],
  ["秦知非", 0x4f315e, 0xa7a7b1],
  ["谢长留", 0x194456, 0x273541],
];

const NPC_POSITIONS = [
  [0, -1.5, Math.PI], [-8.4, -3.8, 0.45], [5.7, -2.8, -0.55],
  [-10.1, -0.5, 1.15], [8.6, -0.1, -1.0], [-6.1, -5.9, 0.2],
  [9.6, -4.3, -0.8], [-4.2, 0.2, 1.2], [10.5, 2.0, -1.35],
  [-9.5, 3.1, 1.3], [6.8, 3.3, -1.1], [3.6, -6.2, -0.2],
  [-2.9, -4.7, 0.15], [7.9, -6.1, -0.45], [2.9, -3.6, -0.2],
];

function mat(color, roughness = 0.72, metalness = 0.05) {
  if (metalness >= 0.42) return new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return new THREE.MeshToonMaterial({ color });
}

function mesh(geometry, material, cast = true) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = cast;
  object.receiveShadow = true;
  return object;
}

function tagNpc(object, index) {
  object.traverse((child) => { child.userData.npcIndex = index; });
}

function makeLabel(text, color = "#d8efff") {
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 320;
  labelCanvas.height = 72;
  const context = labelCanvas.getContext("2d");
  context.beginPath();
  context.roundRect(18, 8, 284, 54, 24);
  context.fillStyle = "rgba(53, 59, 112, .84)";
  context.fill();
  context.strokeStyle = "rgba(255, 255, 255, .78)";
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = color;
  context.font = "600 30px 'Microsoft YaHei', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 160, 37);
  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(2.15, 0.48, 1);
  sprite.renderOrder = 4;
  return sprite;
}

function addRoleAccessories(root, hips, index, cloth, accent, dark) {
  const addSword = (side = 1) => {
    const sword = new THREE.Group();
    const blade = mesh(new THREE.BoxGeometry(0.055, 1.28, 0.04), mat(0xc7d4dc, 0.2, 0.85));
    blade.position.y = 0.54;
    sword.add(blade);
    const guard = mesh(new THREE.BoxGeometry(0.34, 0.055, 0.08), mat(0xa7893d, 0.3, 0.72));
    guard.position.y = -0.1;
    sword.add(guard);
    sword.position.set(side * 0.7, 0.7, -0.2);
    sword.rotation.z = side * 0.14;
    hips.add(sword);
  };
  const addScroll = () => {
    const scroll = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.82, 10), mat(0xd8c59b, 0.88));
    scroll.rotation.z = Math.PI / 2;
    scroll.position.set(0.42, 1.25, 0.42);
    hips.add(scroll);
  };
  const addVial = (color) => {
    const vialMaterial = new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: 1.15, transparent: true, opacity: 0.72,
      roughness: 0.12, transmission: 0.2,
    });
    const vial = mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.55, 10), vialMaterial);
    vial.position.set(0.48, 1.22, 0.42);
    vial.rotation.z = -0.2;
    hips.add(vial);
  };

  if ([0, 6, 8, 14].includes(index)) {
    const cape = mesh(
      new THREE.PlaneGeometry(1.15, 2.25, 4, 5),
      new THREE.MeshStandardMaterial({ color: index === 6 ? 0xe9eef2 : 0x10151e, roughness: 0.86, side: THREE.DoubleSide }),
    );
    cape.position.set(0, 1.05, -0.42);
    cape.rotation.x = -0.08;
    hips.add(cape);
    root.userData.cape = cape;
  }
  if (index === 1) {
    const longHair = mesh(new THREE.CylinderGeometry(0.25, 0.38, 2.15, 12), mat(0xe8edf2, 0.72));
    longHair.position.set(0, 1.45, -0.32);
    hips.add(longHair);
    root.userData.longHair = longHair;
    addScroll();
  }
  if (index === 2 || index === 9 || index === 14) addSword(index === 9 ? 1 : -1);
  if (index === 3) {
    const book = mesh(new THREE.BoxGeometry(0.7, 0.92, 0.18), mat(0x563822, 0.8));
    book.position.set(-0.43, 1.15, 0.38);
    book.rotation.z = 0.18;
    hips.add(book);
    [-0.13, 0.13].forEach((x) => {
      const lens = mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 16), mat(0xc9ad59, 0.28, 0.75), false);
      lens.position.set(x, 2.3, 0.455);
      hips.add(lens);
    });
  }
  if (index === 4) addVial(0x58c9ff);
  if (index === 5) {
    const spear = mesh(new THREE.CylinderGeometry(0.035, 0.045, 4.3, 8), mat(0x60452e, 0.75));
    spear.position.set(0.68, 1.45, 0.12);
    hips.add(spear);
    const tip = mesh(new THREE.ConeGeometry(0.17, 0.62, 8), mat(0xbecbd2, 0.2, 0.8));
    tip.position.set(0.68, 3.9, 0.12);
    hips.add(tip);
  }
  if (index === 7) {
    const rag = mesh(new THREE.PlaneGeometry(0.8, 0.55), mat(0xb9ae94, 0.95));
    rag.rotation.x = -Math.PI / 2;
    rag.position.set(0.58, -0.12, 0.35);
    hips.add(rag);
  }
  if (index === 8) {
    const hood = mesh(
      new THREE.ConeGeometry(0.65, 1.15, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x070a10, roughness: 0.95, side: THREE.DoubleSide }),
    );
    hood.position.set(0, 2.3, -0.1);
    hips.add(hood);
  }
  if (index === 11) {
    const fan = new THREE.Group();
    for (let i = 0; i < 7; i += 1) {
      const rib = mesh(new THREE.BoxGeometry(0.025, 0.72, 0.02), mat(0xc9ad67, 0.5), false);
      rib.position.y = 0.3;
      rib.rotation.z = (i - 3) * 0.12;
      fan.add(rib);
    }
    fan.position.set(0.48, 1.18, 0.42);
    hips.add(fan);
  }
  if (index === 12) addScroll();
  if (index === 13) addVial(0x8b1d27);
}

function makeHumanoid(spec, index, isPlayer = false) {
  const [name, mainColor, accentColor, kneeling = false] = spec;
  const root = new THREE.Group();
  root.name = name;
  const groundShadow = mesh(
    new THREE.CircleGeometry(kneeling ? 0.88 : 0.62, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
    false,
  );
  groundShadow.rotation.x = -Math.PI / 2;
  groundShadow.position.y = 0.012;
  groundShadow.scale.y = 0.62;
  root.add(groundShadow);
  const skin = mat(index === 0 ? 0xa96f50 : 0xd6a786, 0.9);
  const cloth = mat(mainColor);
  const accent = mat(accentColor, 0.55, index === 0 || index === 5 || index === 14 ? 0.55 : 0.08);
  const dark = mat(0x151820, 0.85);

  const hips = new THREE.Group();
  hips.position.y = kneeling ? 1.03 : 1.5;
  root.add(hips);

  const robe = mesh(new THREE.CylinderGeometry(kneeling ? 0.62 : 0.52, kneeling ? 0.82 : 0.72, kneeling ? 1.15 : 1.55, 10), cloth);
  robe.position.y = 0.38;
  hips.add(robe);

  const torso = mesh(new THREE.CylinderGeometry(0.48, 0.58, 1.25, 10), accent);
  torso.position.y = 1.27;
  hips.add(torso);

  const head = mesh(new THREE.SphereGeometry(0.49, 20, 14), skin);
  head.scale.set(0.94, 1.02, 0.96);
  head.position.y = 2.25;
  hips.add(head);

  const hair = mesh(new THREE.SphereGeometry(0.505, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), dark);
  hair.position.copy(head.position).add(new THREE.Vector3(0, 0.1, -0.13));
  hair.scale.copy(head.scale);
  hips.add(hair);

  const eyes = [];
  [-0.13, 0.13].forEach((x) => {
    const eye = mesh(new THREE.SphereGeometry(0.032, 8, 6), mat(0x0b1118, 0.4), false);
    eye.position.set(x, 2.3, 0.445);
    hips.add(eye);
    eyes.push(eye);
  });

  const arms = [];
  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.53, 1.72, 0);
    const arm = mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.18, 8), cloth);
    arm.position.y = -0.5;
    armPivot.add(arm);
    armPivot.rotation.z = side * (isPlayer ? 0.12 : 0.08);
    hips.add(armPivot);
    arms.push(armPivot);
  });

  const legs = [];
  if (!kneeling) {
    [-1, 1].forEach((side) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.24, -0.15, 0);
      const leg = mesh(new THREE.CylinderGeometry(0.16, 0.19, 1.25, 8), dark);
      leg.position.y = -0.55;
      legPivot.add(leg);
      hips.add(legPivot);
      legs.push(legPivot);
    });
  } else {
    hips.rotation.x = -0.08;
  }

  if (index === 0) {
    const shardMaterial = new THREE.MeshStandardMaterial({
      color: cyan, emissive: cyan, emissiveIntensity: 2.6, roughness: 0.18,
    });
    const shard = mesh(new THREE.OctahedronGeometry(0.34, 0), shardMaterial);
    shard.position.set(0.48, 1.25, 0.44);
    shard.rotation.z = 0.35;
    hips.add(shard);
    root.userData.shard = shard;
  }

  addRoleAccessories(root, hips, index, cloth, accent, dark);

  const label = makeLabel(isPlayer ? "你 · 探查者" : name, isPlayer ? "#ffe49a" : "#d8efff");
  label.position.y = kneeling ? 3.75 : 4.35;
  root.add(label);

  root.userData = {
    ...root.userData, name, index, hips, torso, robe, head, hair, eyes, arms, legs,
    phase: index * 0.73 + 0.4, kneeling, isPlayer,
  };
  if (!isPlayer) tagNpc(root, index);
  return root;
}

function buildRoom() {
  const stone = mat(0x637fc4, 0.9);
  floor = mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.55, 48), stone, false);
  floor.position.y = 0;
  scene.add(floor);

  const wall = mesh(
    new THREE.CylinderGeometry(13.3, 13.3, 8.5, 20, 1, true),
    new THREE.MeshToonMaterial({ color: 0x83acd6, side: THREE.BackSide }),
    false,
  );
  wall.position.y = 4.1;
  scene.add(wall);

  for (let i = 0; i < 14; i += 1) {
    const angle = i / 14 * Math.PI * 2;
    const column = mesh(new THREE.CylinderGeometry(0.42, 0.56, 7.8, 12), mat(0xf2b96d, 0.88));
    column.position.set(Math.sin(angle) * 12.65, 4.1, Math.cos(angle) * 12.65);
    scene.add(column);
  }

  const domeMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x79c8f2, emissive: 0x2757a0, emissiveIntensity: 0.55,
    transparent: true, opacity: 0.28, roughness: 0.18, metalness: 0.15,
    side: THREE.BackSide, depthWrite: false,
  });
  const dome = mesh(new THREE.SphereGeometry(13.25, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMaterial, false);
  dome.position.y = 7.9;
  scene.add(dome);

  const runeMaterial = new THREE.MeshStandardMaterial({
    color: 0xdc7ee8, emissive: 0xad47d7, emissiveIntensity: 1.8,
    transparent: true, opacity: 0.78, side: THREE.DoubleSide,
  });
  runes = new THREE.Group();
  [3.2, 4.35, 5.25].forEach((radius, i) => {
    const ring = mesh(new THREE.RingGeometry(radius, radius + (i === 1 ? 0.08 : 0.045), 96), runeMaterial, false);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.31;
    runes.add(ring);
  });
  for (let i = 0; i < 8; i += 1) {
    const line = mesh(new THREE.BoxGeometry(0.035, 0.02, 4.9), runeMaterial, false);
    line.position.y = 0.325;
    line.rotation.y = i * Math.PI / 4;
    runes.add(line);
  }
  scene.add(runes);

  const starPositions = [];
  for (let i = 0; i < 420; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.42;
    const r = 12.7;
    starPositions.push(Math.cos(theta) * Math.sin(phi) * r, Math.cos(phi) * r + 7.7, Math.sin(theta) * Math.sin(phi) * r);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  starDome = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x9ddcff, size: 0.075, transparent: true, opacity: 0.9 }));
  scene.add(starDome);

  const dustPositions = [];
  for (let i = 0; i < 180; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 11;
    dustPositions.push(Math.cos(a) * r, 0.6 + Math.random() * 7.5, Math.sin(a) * r);
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.Float32BufferAttribute(dustPositions, 3));
  dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: 0xbde8ff, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(dust);

  const table = mesh(new THREE.BoxGeometry(2.4, 0.18, 1.0), mat(0x49301f));
  table.position.set(9.8, 1.25, 5.2);
  scene.add(table);
  [-1, 1].forEach((x) => {
    const leg = mesh(new THREE.BoxGeometry(0.14, 1.25, 0.14), mat(0x3a2418));
    leg.position.set(9.8 + x * 0.85, 0.62, 5.2);
    scene.add(leg);
  });
}

function buildLighting() {
  scene.add(new THREE.HemisphereLight(0xeaf8ff, 0x5c5995, 2.2));
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const moon = new THREE.DirectionalLight(0xffe7bd, 2.6);
  moon.position.set(-4, 15, 14);
  moon.castShadow = false;
  scene.add(moon);
  const violet = new THREE.PointLight(0x7e35d5, 28, 15, 2);
  violet.position.set(0, 2.2, -1.2);
  scene.add(violet);
  shardLight = new THREE.PointLight(0x54eaff, 18, 8, 2);
  shardLight.position.set(0.3, 2, -1.3);
  shardLight.userData.shardLight = true;
  scene.add(shardLight);
}

function buildCharacters() {
  npcs = NPC_SPECS.map((spec, index) => {
    const npc = makeHumanoid(spec, index);
    const [x, z, rotation] = NPC_POSITIONS[index];
    npc.position.set(x, 0.28, z);
    npc.rotation.y = rotation;
    scene.add(npc);
    return npc;
  });

  player = makeHumanoid(["探查者", 0x263c54, 0xb89143], 99, true);
  player.position.set(0, 0.28, 8.4);
  player.rotation.y = Math.PI;
  player.scale.setScalar(0.92);
  playerRig = player.userData;
  scene.add(player);

  marker = mesh(
    new THREE.RingGeometry(0.35, 0.5, 32),
    new THREE.MeshBasicMaterial({ color: 0x70e8ff, transparent: true, opacity: 0.0, side: THREE.DoubleSide }),
    false,
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.34;
  scene.add(marker);
}

function clearLocationMarkers() {
  locationMarkers.forEach((object) => {
    scene.remove(object);
    object.traverse((child) => {
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    });
  });
  locationMarkers = [];
}

function buildLocationMarkers(state) {
  clearLocationMarkers();
  const positions = [
    [0, -1], [-7.6, -6.8], [9.5, 5.0], [-10.3, 4.8],
    [7.2, -6.7], [10.3, -2.2], [-4.8, 5.2], [4.8, 5.7],
  ];
  (state.locations || []).forEach((location, index) => {
    const root = new THREE.Group();
    const [x, z] = positions[index % positions.length];
    root.position.set(x, 0.35, z);
    root.userData.locationId = location.id;
    root.userData.locationIndex = index;
    const material = new THREE.MeshStandardMaterial({
      color: 0x67dff2, emissive: 0x2dbbd7, emissiveIntensity: 2.4,
      transparent: true, opacity: 0.86, roughness: 0.24,
    });
    const orb = mesh(new THREE.IcosahedronGeometry(0.24, 1), material, false);
    orb.position.y = 0.34;
    root.add(orb);
    const halo = mesh(
      new THREE.TorusGeometry(0.43, 0.028, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x71eaff, transparent: true, opacity: 0.72 }),
      false,
    );
    halo.rotation.x = Math.PI / 2;
    root.add(halo);
    const label = makeLabel(location.name, "#9ef4ff");
    label.position.y = 1.15;
    label.scale.set(2.25, 0.51, 1);
    root.add(label);
    root.traverse((child) => { child.userData.locationId = location.id; });
    scene.add(root);
    locationMarkers.push(root);
  });
}

function init() {
  if (renderer || !canvas || !viewport) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x83c9ee);
  scene.fog = new THREE.FogExp2(0xa8d8ee, 0.009);
  camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 70);
  camera.position.set(0, 15.8, 20.5);
  camera.lookAt(0, 1.7, -0.8);
  clock = new THREE.Clock();

  buildRoom();
  buildLighting();
  buildCharacters();
  resize();
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(viewport);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (gameMode && ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      pressedKeys.add(key);
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => pressedKeys.delete(event.key.toLowerCase()));
}

function resize() {
  if (!renderer || !viewport) return;
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  const qualityScale = width >= 1200 ? 0.82 : width >= 900 ? 0.9 : 1;
  renderer.setSize(Math.round(width * qualityScale), Math.round(height * qualityScale), false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function onPointerDown(event) {
  if (!running || event.button !== 0) return;
  event.stopPropagation();
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  if (gameMode) {
    const locationHit = raycaster.intersectObjects(locationMarkers, true)[0];
    if (locationHit) {
      const locationId = locationHit.object.userData.locationId;
      const locationRoot = locationMarkers.find((item) => item.userData.locationId === locationId);
      const approach = player.position.clone().sub(locationRoot.position).setY(0);
      if (approach.lengthSq() < 0.01) approach.set(0, 0, 1);
      approach.normalize().multiplyScalar(1.05);
      setTarget(locationRoot.position.clone().add(approach), -1, locationId);
      return;
    }
  }

  const npcHit = raycaster.intersectObjects(npcs, true)[0];
  if (npcHit) {
    const index = npcHit.object.userData.npcIndex;
    const npcPosition = npcs[index].position;
    const approach = player.position.clone().sub(npcPosition).setY(0);
    if (approach.lengthSq() < 0.01) approach.set(0, 0, 1);
    approach.normalize().multiplyScalar(1.5);
    setTarget(npcPosition.clone().add(approach), index, null);
    return;
  }

  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(walkPlane, hit)) setTarget(hit, -1, null);
}

function setTarget(point, npcIndex, locationId) {
  const radius = Math.hypot(point.x, point.z);
  if (radius > 10.8) point.multiplyScalar(10.8 / radius);
  point.y = 0.28;
  target = point;
  pendingNpc = npcIndex;
  pendingLocation = locationId;
  marker.position.set(point.x, 0.34, point.z);
  marker.material.opacity = 0.82;
}

function updatePlayer(delta, elapsed) {
  let moving = false;
  const manual = new THREE.Vector3(
    (pressedKeys.has("d") || pressedKeys.has("arrowright") ? 1 : 0)
      - (pressedKeys.has("a") || pressedKeys.has("arrowleft") ? 1 : 0),
    0,
    (pressedKeys.has("s") || pressedKeys.has("arrowdown") ? 1 : 0)
      - (pressedKeys.has("w") || pressedKeys.has("arrowup") ? 1 : 0),
  );
  if (manual.lengthSq() > 0) {
    moving = true;
    target = null;
    pendingNpc = -1;
    pendingLocation = null;
    marker.material.opacity = 0;
    manual.normalize();
    player.position.addScaledVector(manual, delta * 3.8);
    const radius = Math.hypot(player.position.x, player.position.z);
    if (radius > 10.8) {
      player.position.x *= 10.8 / radius;
      player.position.z *= 10.8 / radius;
    }
    const desired = Math.atan2(manual.x, manual.z);
    const turn = ((desired - player.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    player.rotation.y += THREE.MathUtils.clamp(turn, -delta * 7.2, delta * 7.2);
  } else if (target) {
    const offset = target.clone().sub(player.position);
    offset.y = 0;
    const distance = offset.length();
    if (distance > 0.12) {
      moving = true;
      const speed = Math.min(4.1, Math.max(1.2, distance * 2.2));
      player.position.addScaledVector(offset.normalize(), Math.min(distance, speed * delta));
      const desired = Math.atan2(offset.x, offset.z);
      let turn = ((desired - player.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      player.rotation.y += THREE.MathUtils.clamp(turn, -delta * 6.8, delta * 6.8);
    } else {
      const clueIndex = pendingNpc;
      const locationId = pendingLocation;
      target = null;
      pendingNpc = -1;
      pendingLocation = null;
      marker.material.opacity = 0;
      if (locationId && gameMode) {
        if (gameState?.phase === "search" && gameState?.me?.searches_left > 0) window.doSearch?.(locationId);
      } else if (clueIndex >= 0 && gameMode) {
        showCharacter(clueIndex);
      } else if (clueIndex >= 0) {
        window.DebugScene?.trigger(clueIndex % 10);
      }
    }
  }

  const stride = Math.sin(elapsed * 10.5) * (moving ? 0.58 : 0.025);
  playerRig.legs.forEach((leg, index) => { leg.rotation.x = stride * (index ? -1 : 1); });
  playerRig.arms.forEach((arm, index) => { arm.rotation.x = stride * (index ? 0.65 : -0.65); });
  playerRig.hips.position.y = 1.5 + (moving ? Math.abs(Math.sin(elapsed * 10.5)) * 0.07 : Math.sin(elapsed * 2.1) * 0.012);
  marker.rotation.z += delta * 1.5;
  if (gameMode) {
    const desiredCamera = new THREE.Vector3(player.position.x, 11.8, player.position.z + 16.8);
    camera.position.lerp(desiredCamera, 1 - Math.exp(-delta * 2.2));
    camera.lookAt(player.position.x, 1.7, player.position.z - 1.4);
  }
}

function updateIdle(elapsed, delta) {
  npcs.forEach((npc, index) => {
    const data = npc.userData;
    const breath = Math.sin(elapsed * 2.05 + data.phase);
    data.torso.scale.y = 1 + breath * 0.008;
    data.robe.rotation.z = Math.sin(elapsed * 0.7 + data.phase) * 0.006;
    data.hair.rotation.z = Math.sin(elapsed * 0.55 + data.phase) * 0.009;
    if (data.cape) data.cape.rotation.z = Math.sin(elapsed * 0.62 + data.phase) * 0.012;
    if (data.longHair) data.longHair.rotation.z = Math.sin(elapsed * 0.58 + data.phase) * 0.014;
    const blinkClock = (elapsed + index * 1.37) % (5.2 + (index % 4) * 0.7);
    const blink = blinkClock < 0.12 ? Math.max(0.08, Math.abs(blinkClock - 0.06) / 0.06) : 1;
    data.eyes.forEach((eye) => { eye.scale.y = blink; });
    if (data.shard) {
      const pulse = 2.1 + Math.sin(elapsed * Math.PI * 0.5) * 1.1;
      data.shard.material.emissiveIntensity = pulse;
      data.shard.rotation.y += delta * 0.18;
    }
  });

  runes.children.forEach((child, index) => {
    child.material.emissiveIntensity = 1.7 + Math.sin(elapsed * 1.25 - index * 0.45) * 0.75;
  });
  starDome.rotation.y += delta * 0.0025;
  dust.rotation.y += delta * 0.008;
  dust.position.y = Math.sin(elapsed * 0.18) * 0.12;
  shardLight.intensity = 17 + Math.sin(elapsed * Math.PI * 0.5) * 5;
  locationMarkers.forEach((object, index) => {
    object.position.y = 0.35 + Math.sin(elapsed * 1.15 + index * 0.6) * 0.06;
    object.rotation.y += delta * 0.38;
  });
}

function showCharacter(index) {
  const character = (gameState?.characters || [])[index];
  if (!character) return;
  const dialog = document.getElementById("xinghui-dialog");
  document.getElementById("xinghui-dialog-name").textContent = character.name;
  document.getElementById("xinghui-dialog-text").textContent = character.public_intro || "对方保持沉默，似乎在观察你的反应。";
  dialog.classList.remove("hidden");
}

function hideCharacter() {
  document.getElementById("xinghui-dialog")?.classList.add("hidden");
}

function animate(now) {
  if (!running) return;
  if (lastRenderAt && now - lastRenderAt < 15.8) return;
  lastRenderAt = now;
  if (!fpsWindowAt) fpsWindowAt = now;
  renderFrames += 1;
  if (now - fpsWindowAt >= 750) {
    renderFps = Math.round(renderFrames * 1000 / (now - fpsWindowAt));
    renderFrames = 0;
    fpsWindowAt = now;
  }
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  updatePlayer(delta, elapsed);
  updateIdle(elapsed, delta);
  renderer.render(scene, camera);
}

function load() {
  init();
  if (!renderer) return;
  if (!gameMode) {
    camera.position.set(0, 15.8, 20.5);
    camera.lookAt(0, 1.7, -0.8);
  }
  running = true;
  lastRenderAt = 0;
  fpsWindowAt = 0;
  renderFrames = 0;
  clock.start();
  resize();
  renderer.setAnimationLoop(animate);
}

function stop() {
  running = false;
  target = null;
  pendingNpc = -1;
  pendingLocation = null;
  hideCharacter();
  if (renderer) renderer.setAnimationLoop(null);
}

function openGame(state) {
  gameMode = true;
  gameState = state;
  document.body.classList.add("game-3d-mode");
  document.getElementById("debug-scene-viewport").dataset.mode = "game";
  load();
  buildLocationMarkers(state);
  const title = document.getElementById("debug-current-scene");
  if (title) title.textContent = `《${state.script?.title || "三维搜证"}》`;
  if (title?.previousElementSibling) title.previousElementSibling.textContent = "搜证";
  const resetButton = document.getElementById("btn-debug-reset");
  const backButton = document.getElementById("btn-debug-back");
  if (state.me?.is_host) {
    resetButton.textContent = "推进至下一阶段";
    resetButton.onclick = () => window.advancePhase?.();
  } else {
    resetButton.textContent = "打开线索板";
    resetButton.onclick = () => { window.closeGame3D?.(); window.switchTab?.("clues"); };
  }
  backButton.textContent = "返回推理界面";
  const total = document.getElementById("debug-object-count");
  if (total) total.textContent = (state.locations || []).length;
  updateGameState(state);
  document.getElementById("debug-scene-viewport")?.focus();
}

function updateGameState(state) {
  gameState = state;
  if (!gameMode) return;
  const round = document.getElementById("game-3d-round");
  const actions = document.getElementById("game-3d-actions");
  const investigated = document.getElementById("debug-investigated-count");
  if (round) round.textContent = state.round || 1;
  if (actions) actions.textContent = state.me?.searches_left ?? 0;
  if (investigated) investigated.textContent = (state.locations || [])
    .reduce((sum, item) => sum + (item.found_count || 0), 0);
  locationMarkers.forEach((markerObject, index) => {
    const found = (state.locations || [])[index]?.found_count || 0;
    const orb = markerObject.children[0];
    if (orb?.material) {
      orb.material.color.setHex(found ? 0x8e7ac7 : 0x67dff2);
      orb.material.emissive.setHex(found ? 0x543698 : 0x2dbbd7);
    }
  });
}

function closeGame() {
  gameMode = false;
  document.body.classList.remove("game-3d-mode");
  pressedKeys.clear();
  gameState = null;
  clearLocationMarkers();
  stop();
}

function travelToLocation(locationId) {
  const locationRoot = locationMarkers.find((item) => item.userData.locationId === locationId);
  if (!locationRoot) return false;
  const approach = player.position.clone().sub(locationRoot.position).setY(0);
  if (approach.lengthSq() < 0.01) approach.set(0, 0, 1);
  approach.normalize().multiplyScalar(1.05);
  setTarget(locationRoot.position.clone().add(approach), -1, locationId);
  return true;
}

window.Xinghui3D = {
  load,
  stop,
  openGame,
  closeGame,
  updateGameState,
  travelToLocation,
  isRunning: () => running,
  isGameMode: () => gameMode,
  debugState: () => ({
    running,
    gameMode,
    renderFps,
    npcCount: npcs.length,
    locationCount: locationMarkers.length,
    player: player ? { x: player.position.x, z: player.position.z } : null,
    target: target ? { x: target.x, z: target.z } : null,
  }),
};
document.getElementById("btn-xinghui-dialog-close")?.addEventListener("click", hideCharacter);
if (document.body.classList.contains("debug-scene-active")
    && document.body.classList.contains("theme-xingqiong-xueyuan")) load();

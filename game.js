import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js";

const stage = document.getElementById("stage");
const startPanel = document.getElementById("startPanel");
const gameOverPanel = document.getElementById("gameOver");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const countdownEl = document.getElementById("countdown");
const speedEl = document.getElementById("speed");
const distanceEl = document.getElementById("distance");
const bestEl = document.getElementById("best");
const finalDistanceEl = document.getElementById("finalDistance");
const healthEl = document.getElementById("health");
const carOptions = document.getElementById("carOptions");
const trackOptions = document.getElementById("trackOptions");

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.domElement.id = "game";
renderer.domElement.setAttribute("aria-label", "3D 레이싱 게임");
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 220);
camera.position.set(0, 8, 15);
camera.lookAt(0, 0, -18);

scene.add(new THREE.HemisphereLight(0xe4f2ff, 0x34313b, 2.1));
const sun = new THREE.DirectionalLight(0xffffff, 3.1);
sun.position.set(-5, 12, 8);
scene.add(sun);

const state = {
  running: false,
  countdown: false,
  distance: 0,
  speed: 0,
  playerX: 0,
  drift: 0,
  boost: 1,
  hp: 3,
  invulnerable: 0,
  obstacles: [],
  particles: [],
  spawnTimer: 0.8,
  edgeSpawn: 0,
  car: localStorage.getItem("neonApexCar") || "mint",
  track: localStorage.getItem("neonApexTrack") || "neon",
  best: Number(localStorage.getItem("neonApexBest") || 0),
};

const carColors = {
  mint: { body: 0x7cf1d2, accent: 0xdffff7 },
  blue: { body: 0x62a4ff, accent: 0xd9edff },
  pink: { body: 0xff72ad, accent: 0xffe1ef },
};
const themes = {
  neon: { sky: 0x16172c, ground: 0x11141c, road: 0x303343, stripe: 0x9baec4, edge: 0xff4da0, prop: 0x674cff, fog: 0x171827 },
  desert: { sky: 0xb86d46, ground: 0x9b5637, road: 0x62554a, stripe: 0xffe1b8, edge: 0xffae58, prop: 0xc98a50, fog: 0xb86d46 },
  snow: { sky: 0xc8dce8, ground: 0xd7e9ef, road: 0x65727a, stripe: 0xe8f8ff, edge: 0x74cfff, prop: 0x608ba3, fog: 0xc8dce8 },
};

const keys = new Set();
if (!carColors[state.car]) state.car = "mint";
if (!themes[state.track]) state.track = "neon";

bestEl.textContent = state.best.toFixed(2);
const trackGroup = new THREE.Group();
scene.add(trackGroup);
const obstacleGroup = new THREE.Group();
scene.add(obstacleGroup);
const particleGroup = new THREE.Group();
scene.add(particleGroup);

function box(parent, size, color, position, options = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({
      color,
      roughness: options.roughness ?? 0.68,
      metalness: options.metalness ?? 0.08,
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 0,
    }),
  );
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((object) => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
      else object.material?.dispose();
    });
  }
}

function buildTrack() {
  clearGroup(trackGroup);
  const theme = themes[state.track];
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(theme.fog, 55, 180);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(230, 220),
    new THREE.MeshStandardMaterial({ color: theme.ground, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.15, -45);
  trackGroup.add(ground);

  box(trackGroup, [13, 0.18, 120], theme.road, [0, -0.04, -37]);
  for (const x of [-6.6, 6.6]) {
    box(trackGroup, [0.24, 0.16, 120], theme.edge, [x, 0.08, -37], { emissive: theme.edge, emissiveIntensity: 0.45 });
  }
  for (const x of [-2.15, 2.15]) {
    for (let i = 0; i < 14; i++) {
      const marker = box(trackGroup, [0.09, 0.025, 3.3], theme.stripe, [x, 0.065, -91 + i * 9]);
      marker.userData.moving = true;
    }
  }

  for (let i = 0; i < 22; i++) {
    const z = -100 + i * 5.2;
    for (const side of [-1, 1]) {
      const x = side * (10 + (i % 3) * 1.5);
      if (state.track === "neon") {
        box(trackGroup, [0.35, 2 + (i % 4) * 0.8, 0.5], theme.prop, [x, 1, z], { emissive: theme.prop, emissiveIntensity: 0.35 });
      } else if (state.track === "desert") {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.7 + (i % 3) * 0.22, 0),
          new THREE.MeshStandardMaterial({ color: theme.prop, roughness: 1 }),
        );
        rock.position.set(x, 0.35, z);
        rock.scale.y = 0.6 + (i % 2) * 0.5;
        trackGroup.add(rock);
      } else {
        const trunk = box(trackGroup, [0.35, 1.3, 0.35], 0x594a40, [x, 0.65, z]);
        const foliage = new THREE.Mesh(
          new THREE.ConeGeometry(1.05, 2.4, 5),
          new THREE.MeshStandardMaterial({ color: i % 2 ? 0xeffaff : 0xbde2f1, roughness: 1 }),
        );
        foliage.position.set(x, 2.1, z);
        trackGroup.add(foliage);
        void trunk;
      }
    }
  }
}

function createKart(color, enemy = false, reverse = false) {
  const root = new THREE.Group();
  const bodyColor = enemy ? 0xef4c72 : color;
  const accentColor = enemy ? 0xffc267 : carColors[state.car].accent;
  box(root, [1.65, 0.46, 2.35], bodyColor, [0, 0.57, 0], { metalness: 0.24, roughness: 0.35 });
  box(root, [1.24, 0.56, 1.05], 0x202231, [0, 0.98, 0.12], { metalness: 0.2 });
  box(root, [1.72, 0.12, 0.2], accentColor, [0, 0.38, -1.02], { emissive: accentColor, emissiveIntensity: 0.28 });
  box(root, [1.9, 0.13, 0.24], 0x171820, [0, 0.66, 1.12]);

  const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x111319, roughness: 0.88 });
  for (const x of [-0.93, 0.93]) {
    for (const z of [-0.72, 0.78]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.27, 16), wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.34, z);
      root.add(wheel);
    }
  }
  if (reverse) root.rotation.y = Math.PI;
  return root;
}

const player = createKart(carColors[state.car].body);
player.position.set(0, 0, 4);
scene.add(player);

function makeObstacle(type, lane, z, speed = 1, movingLane = 0) {
  const root = new THREE.Group();
  if (type === "kart" || type === "oncoming") {
    const kart = createKart(0xef4c72, true, type === "oncoming");
    root.add(kart);
  } else if (type === "cone") {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 1.7, 8),
      new THREE.MeshStandardMaterial({ color: 0xff7b45, roughness: 0.7 }),
    );
    cone.position.y = 0.85;
    root.add(cone);
    box(root, [1.2, 0.18, 0.5], 0xffefcf, [0, 0.55, 0]);
  } else {
    box(root, [3.7, 0.95, 0.8], 0xf1f4f6, [0, 0.52, 0]);
    for (const x of [-1.25, 0, 1.25]) {
      box(root, [0.6, 1, 0.86], 0xef4c72, [x, 0.52, 0.015]);
    }
  }
  root.position.set(lane * 3.15, 0, z);
  obstacleGroup.add(root);
  const obstacle = { root, lane, speed, movingLane, type };
  state.obstacles.push(obstacle);
  return obstacle;
}

function syncCar() {
  const replacement = createKart(carColors[state.car].body);
  clearGroup(player);
  replacement.children.forEach((child) => player.add(child));
  player.position.set(state.playerX, 0, 4);
}

function resize() {
  const { width, height } = stage.getBoundingClientRect();
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
}

function spawnObstacle() {
  const lanes = [-1, 0, 1];
  const difficulty = Math.min(state.distance / 2.5, 1);
  const roll = Math.random();
  state.edgeSpawn += 1;
  const spawnZ = -82;

  if (state.edgeSpawn % 3 === 0) {
    const edgeLane = Math.random() < 0.5 ? -1 : 1;
    makeObstacle(roll < 0.45 ? "cone" : roll < 0.75 ? "kart" : "barrier", edgeLane, spawnZ - 8, 1.12 + difficulty * 0.22);
  }
  if (roll < 0.42) {
    makeObstacle(roll < 0.16 ? "cone" : "kart", lanes[Math.floor(Math.random() * 3)], spawnZ, 1 + Math.random() * 0.18);
  } else if (roll < 0.74) {
    const openLane = lanes[Math.floor(Math.random() * 3)];
    for (const lane of lanes) {
      if (lane !== openLane) makeObstacle(Math.random() < 0.55 ? "barrier" : "kart", lane, spawnZ, 1 + Math.random() * 0.12);
    }
  } else if (roll < 0.92 || difficulty > 0.72) {
    const openLane = lanes[Math.floor(Math.random() * 3)];
    for (const lane of lanes) {
      if (lane !== openLane) makeObstacle("barrier", lane, spawnZ, 1.08);
    }
  } else {
    const lane = lanes[Math.floor(Math.random() * 3)];
    makeObstacle("oncoming", lane, spawnZ, 1.55 + difficulty * 0.35, lane === 0 ? (Math.random() < 0.5 ? -0.3 : 0.3) : -lane * 0.18);
  }
}

function addDriftParticle() {
  if (Math.random() > 0.45) return;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xdffff7, transparent: true }),
  );
  mesh.position.set(player.position.x + (Math.random() - 0.5) * 1.4, 0.2, 5.3);
  scene.add(mesh);
  state.particles.push({ mesh, life: 0.55 });
}

function updateHealth() {
  [...healthEl.children].forEach((heart, index) => {
    heart.classList.toggle("empty", index >= state.hp);
  });
  healthEl.setAttribute("aria-label", `체력 ${state.hp}/3`);
}

function disposeObstacle(obstacle) {
  obstacleGroup.remove(obstacle.root);
  obstacle.root.traverse((object) => {
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
    else object.material?.dispose();
  });
}

function update(dt) {
  const theme = themes[state.track];
  if (state.invulnerable > 0) {
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    player.visible = state.invulnerable === 0 || Math.floor(state.invulnerable * 12) % 2 === 0;
  } else {
    player.visible = true;
  }
  for (const marker of trackGroup.children) {
    if (marker.userData.moving) {
      marker.position.z += dt * (state.running ? state.speed * 0.075 : 1.8);
      if (marker.position.z > 15) marker.position.z -= 126;
    }
  }

  for (const particle of state.particles) {
    particle.life -= dt;
    particle.mesh.position.z += dt * 2;
    particle.mesh.material.opacity = Math.max(0, particle.life / 0.55);
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      particle.mesh.geometry.dispose();
      particle.mesh.material.dispose();
    }
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);

  if (state.running) {
    const left = keys.has("ArrowLeft") || keys.has("a") || keys.has("A");
    const right = keys.has("ArrowRight") || keys.has("d") || keys.has("D");
    const drifting = (keys.has("Shift") || keys.has("ShiftLeft") || keys.has("ShiftRight")) && (left || right);
    const boosting = keys.has(" ") && state.boost > 0;
    const steer = left ? -1 : right ? 1 : 0;
    state.drift += ((drifting ? steer : 0) - state.drift) * Math.min(1, dt * (drifting ? 7 : 6));
    if (boosting) state.boost -= dt * 0.32;
    else state.boost = Math.min(1, state.boost + dt * 0.08);
    if (drifting) state.boost = Math.min(1, state.boost + dt * 0.11);

    const baseSpeed = 205 + Math.min(state.distance * 4, 95);
    const targetSpeed = baseSpeed + (boosting ? 95 : 0);
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 1.8);
    state.distance += state.speed * dt / 3600;
    state.playerX = THREE.MathUtils.clamp(state.playerX + steer * dt * (drifting ? 9.5 : 7.3), -4.4, 4.4);
    player.position.x = THREE.MathUtils.damp(player.position.x, state.playerX, drifting ? 5 : 10, dt);
    player.rotation.z = THREE.MathUtils.damp(player.rotation.z, -state.drift * 0.16, 8, dt);
    if (drifting) addDriftParticle();

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnObstacle();
      state.spawnTimer = Math.max(0.34, 0.92 - state.distance * 0.045) + Math.random() * 0.22;
    }

    for (const obstacle of state.obstacles) {
      obstacle.root.position.z += dt * state.speed * 0.075 * obstacle.speed;
      obstacle.lane = THREE.MathUtils.clamp(obstacle.lane + obstacle.movingLane * dt * 0.42, -1, 1);
      obstacle.root.position.x = obstacle.lane * 3.15;
      const xRadius = obstacle.type === "barrier" ? 1.5 : 1.15;
      if (Math.abs(obstacle.root.position.z - player.position.z) < 1.8 && Math.abs(obstacle.root.position.x - player.position.x) < xRadius + 0.6) {
        obstacle.hit = true;
        if (state.invulnerable <= 0) {
          state.hp = Math.max(0, state.hp - 1);
          state.invulnerable = 1.25;
          updateHealth();
          if (state.hp === 0) endRace();
        }
        break;
      }
    }

    state.obstacles = state.obstacles.filter((obstacle) => {
      if (!obstacle.hit && obstacle.root.position.z < 14) return true;
      disposeObstacle(obstacle);
      return false;
    });

    speedEl.textContent = Math.round(state.speed);
    distanceEl.textContent = state.distance.toFixed(2);
  }

  const targetCameraX = player.position.x * 0.26;
  camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCameraX, 2.5, dt);
  camera.lookAt(player.position.x * 0.18, 0, -20);
  sun.color.setHex(theme.stripe);
  renderer.render(scene, camera);
}

let lastTime = 0;
function loop(time) {
  const dt = Math.min(0.04, (time - lastTime) / 1000 || 0);
  lastTime = time;
  update(dt);
  requestAnimationFrame(loop);
}

async function startRace() {
  if (state.countdown) return;
  state.countdown = true;
  state.running = false;
  startPanel.hidden = true;
  gameOverPanel.hidden = true;
  state.distance = 0;
  state.speed = 0;
  state.boost = 1;
  state.hp = 3;
  state.invulnerable = 0;
  player.visible = true;
  updateHealth();
  state.playerX = 0;
  state.obstacles.forEach((obstacle) => obstacleGroup.remove(obstacle.root));
  state.obstacles = [];
  state.particles.forEach((particle) => scene.remove(particle.mesh));
  state.particles = [];
  state.spawnTimer = 0.8;
  state.edgeSpawn = 0;
  player.position.set(0, 0, 4);
  player.rotation.set(0, 0, 0);
  for (const word of ["3", "2", "1", "GO"]) {
    countdownEl.textContent = word;
    await new Promise((resolve) => setTimeout(resolve, 620));
  }
  countdownEl.textContent = "";
  state.countdown = false;
  state.running = true;
  lastTime = performance.now();
}

function endRace() {
  state.running = false;
  finalDistanceEl.textContent = state.distance.toFixed(2);
  if (state.distance > state.best) {
    state.best = state.distance;
    localStorage.setItem("neonApexBest", String(state.best));
    bestEl.textContent = state.best.toFixed(2);
  }
  gameOverPanel.hidden = false;
}

updateHealth();
window.addEventListener("resize", resize);
window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", " ", "Shift"].includes(event.key)) event.preventDefault();
  keys.add(event.key);
});
window.addEventListener("keyup", (event) => keys.delete(event.key));
startButton.addEventListener("click", startRace);
restartButton.addEventListener("click", startRace);

carOptions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-car]");
  if (!button) return;
  state.car = button.dataset.car;
  carOptions.querySelectorAll("[data-car]").forEach((option) => option.classList.toggle("active", option === button));
  localStorage.setItem("neonApexCar", state.car);
  syncCar();
});
trackOptions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-track]");
  if (!button) return;
  state.track = button.dataset.track;
  trackOptions.querySelectorAll("[data-track]").forEach((option) => option.classList.toggle("active", option === button));
  localStorage.setItem("neonApexTrack", state.track);
  buildTrack();
});

for (const option of carOptions.querySelectorAll("[data-car]")) option.classList.toggle("active", option.dataset.car === state.car);
for (const option of trackOptions.querySelectorAll("[data-track]")) option.classList.toggle("active", option.dataset.track === state.track);
if (!carColors[state.car]) state.car = "mint";
if (!themes[state.track]) state.track = "neon";
buildTrack();
resize();
requestAnimationFrame(loop);

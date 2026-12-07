const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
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
const carOptions = document.getElementById("carOptions");
const trackOptions = document.getElementById("trackOptions");

const state = {
  running: false,
  countdown: false,
  distance: 0,
  speed: 0,
  roadOffset: 0,
  playerX: 0,
  playerTargetX: 0,
  drift: 0,
  boost: 0,
  obstacles: [],
  particles: [],
  lastTime: 0,
  spawnTimer: 0,
  edgeSpawn: 0,
  car: "mint",
  track: "neon",
  best: Number(localStorage.getItem("neonApexBest") || 0),
};

let width = 0;
let height = 0;
let dpr = 1;
const keys = new Set();
bestEl.textContent = state.best.toFixed(2);

const carColors = {
  mint: { body: "#7cf1d2", accent: "#dffff7", wheel: "#9ef0de" },
  blue: { body: "#62a4ff", accent: "#d9edff", wheel: "#78c9ff" },
  pink: { body: "#ff72ad", accent: "#ffe1ef", wheel: "#ff9bc2" },
};

const trackThemes = {
  neon: { skyTop: "#070916", skyBottom: "#242640", ground: "#11141c", roadTop: "#34384a", roadBottom: "#1b1c27", line: "rgba(190, 213, 230, 0.38)", side: "rgba(255, 77, 160, 0.6)" },
  desert: { skyTop: "#44291f", skyBottom: "#b86d46", ground: "#34251c", roadTop: "#62554a", roadBottom: "#302a25", line: "rgba(255, 225, 184, 0.48)", side: "rgba(255, 174, 88, 0.72)" },
  snow: { skyTop: "#8da1b2", skyBottom: "#dceaf0", ground: "#7e929c", roadTop: "#8e9ba3", roadBottom: "#56636b", line: "rgba(232, 248, 255, 0.66)", side: "rgba(116, 207, 255, 0.72)" },
};

function resize() {
  const rect = stage.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!state.running) {
    state.playerX = width / 2;
    state.playerTargetX = state.playerX;
  }
}

function roadBounds(y) {
  const horizon = height * 0.18;
  const t = Math.max(0, Math.min(1, (y - horizon) / (height - horizon)));
  const topWidth = width * 0.16;
  const bottomWidth = Math.min(width * 0.72, 760);
  const roadWidth = topWidth + (bottomWidth - topWidth) * t * t;
  return { left: width / 2 - roadWidth / 2, right: width / 2 + roadWidth / 2, width: roadWidth, t };
}

function toRoadX(lane, y) {
  return width / 2 + lane * roadBounds(y).width * 0.38;
}

function drawBackground() {
  const horizon = height * 0.18;
  const theme = trackThemes[state.track];
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, theme.skyTop);
  sky.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon);

  ctx.fillStyle = "rgba(255, 74, 154, 0.08)";
  for (let i = 0; i < 20; i++) {
    const x = (i * width / 19 + 40) % width;
    ctx.fillRect(x, horizon - 28 - (i % 3) * 18, 2, 22);
  }

  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, horizon, width, height - horizon);
}

function drawRoad() {
  const horizon = height * 0.18;
  const theme = trackThemes[state.track];
  ctx.beginPath();
  ctx.moveTo(width / 2 - width * 0.08, horizon);
  ctx.lineTo(width / 2 + width * 0.08, horizon);
  ctx.lineTo(width / 2 + Math.min(width * 0.36, 380), height);
  ctx.lineTo(width / 2 - Math.min(width * 0.36, 380), height);
  ctx.closePath();

  const roadGradient = ctx.createLinearGradient(0, horizon, 0, height);
  roadGradient.addColorStop(0, theme.roadTop);
  roadGradient.addColorStop(1, theme.roadBottom);
  ctx.fillStyle = roadGradient;
  ctx.fill();

  ctx.strokeStyle = "rgba(236, 245, 255, 0.6)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - width * 0.08, horizon);
  ctx.lineTo(width / 2 - Math.min(width * 0.36, 380), height);
  ctx.moveTo(width / 2 + width * 0.08, horizon);
  ctx.lineTo(width / 2 + Math.min(width * 0.36, 380), height);
  ctx.stroke();

  ctx.setLineDash([20, 30]);
  ctx.lineDashOffset = state.roadOffset;
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - width * 0.04, horizon);
  ctx.lineTo(width / 2 - Math.min(width * 0.18, 190), height);
  ctx.moveTo(width / 2 + width * 0.04, horizon);
  ctx.lineTo(width / 2 + Math.min(width * 0.18, 190), height);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = theme.side;
  for (let i = 0; i < 24; i++) {
    const y = ((i * 55 + state.roadOffset * 2.2) % (height - horizon)) + horizon;
    const road = roadBounds(y);
    ctx.fillRect(road.left - 8, y, 4, 18);
    ctx.fillRect(road.right + 4, y, 4, 18);
  }
}

function drawKart(x, y, scale, enemy = false, reverse = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(state.drift * (enemy ? 0 : 0.16) + (reverse ? Math.PI : 0));

  ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
  ctx.beginPath();
  ctx.ellipse(0, 22, 32, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#090a0d";
  ctx.fillRect(-29, 8, 10, 22);
  ctx.fillRect(19, 8, 10, 22);
  const palette = carColors[state.car];
  ctx.fillStyle = enemy ? "#ffb02e" : palette.wheel;
  ctx.fillRect(-25, 12, 7, 14);
  ctx.fillRect(18, 12, 7, 14);

  ctx.fillStyle = enemy ? "#ef4c72" : palette.body;
  ctx.beginPath();
  ctx.moveTo(-25, 20);
  ctx.quadraticCurveTo(-28, -5, -15, -23);
  ctx.lineTo(-8, -32);
  ctx.lineTo(8, -32);
  ctx.lineTo(15, -23);
  ctx.quadraticCurveTo(28, -5, 25, 20);
  ctx.quadraticCurveTo(0, 31, -25, 20);
  ctx.fill();

  ctx.fillStyle = "#171928";
  ctx.beginPath();
  ctx.moveTo(-11, -18);
  ctx.lineTo(-7, -28);
  ctx.lineTo(7, -28);
  ctx.lineTo(11, -18);
  ctx.lineTo(14, -3);
  ctx.lineTo(-14, -3);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = enemy ? "#ffc267" : palette.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-17, -8);
  ctx.lineTo(-4, -14);
  ctx.moveTo(17, -8);
  ctx.lineTo(4, -14);
  ctx.stroke();

  if (!enemy) {
    ctx.fillStyle = "#07080b";
    ctx.fillRect(-21, -35, 42, 5);
  }
  ctx.restore();
}

function spawnObstacle() {
  const lanes = [-1, 0, 1];
  const difficulty = Math.min(state.distance / 2.5, 1);
  const roll = Math.random();
  state.edgeSpawn += 1;

  if (state.edgeSpawn % 3 === 0) {
    const edgeLane = Math.random() < 0.5 ? -1 : 1;
    state.obstacles.push({
      lane: edgeLane,
      y: height * 0.16,
      type: roll < 0.45 ? "cone" : roll < 0.75 ? "kart" : "barrier",
      speed: 1.12 + difficulty * 0.22,
      movingLane: roll > 0.78 ? -edgeLane * 0.12 : 0,
    });
  }

  if (roll < 0.42) {
    state.obstacles.push({
      lane: lanes[Math.floor(Math.random() * 3)],
      y: height * 0.16,
      type: roll < 0.16 ? "cone" : "kart",
      speed: 1 + Math.random() * 0.18,
      movingLane: 0,
    });
  } else if (roll < 0.74) {
    const blocked = lanes[Math.floor(Math.random() * 3)];
    for (const lane of lanes) {
      if (lane !== blocked) {
        state.obstacles.push({
          lane,
          y: height * (lane === blocked ? 0.16 : 0.16),
          type: Math.random() < 0.55 ? "barrier" : "kart",
          speed: 1 + Math.random() * 0.12,
          movingLane: 0,
        });
      }
    }
  } else if (roll < 0.92 || difficulty > 0.72) {
    const openLane = lanes[Math.floor(Math.random() * 3)];
    for (const lane of lanes) {
      if (lane !== openLane) {
        state.obstacles.push({
          lane,
          y: height * 0.16,
          type: "barrier",
          speed: 1.08,
          movingLane: 0,
        });
      }
    }
  } else {
    const lane = lanes[Math.floor(Math.random() * 3)];
    state.obstacles.push({
      lane,
      y: height * 0.16,
      type: "oncoming",
      speed: 1.55 + difficulty * 0.35,
      movingLane: lane === 0 ? (Math.random() < 0.5 ? -0.3 : 0.3) : -lane * 0.18,
    });
  }
}

function drawObstacle(obstacle, x, y, scale) {
  if (obstacle.type === "kart" || obstacle.type === "oncoming") {
    drawKart(x, y, scale, true, obstacle.type === "oncoming");
    return;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (obstacle.type === "cone") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
    ctx.beginPath();
    ctx.ellipse(0, 18, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff7b45";
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(18, 16);
    ctx.lineTo(-18, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff4dd";
    ctx.beginPath();
    ctx.moveTo(-9, -5);
    ctx.lineTo(9, -5);
    ctx.lineTo(13, 5);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.fillRect(-30, 14, 60, 8);
    ctx.fillStyle = "#f1f4f6";
    ctx.fillRect(-35, -14, 70, 28);
    ctx.fillStyle = "#ef4c72";
    for (let i = -30; i < 30; i += 20) ctx.fillRect(i, -14, 10, 28);
  }
  ctx.restore();
}

function addDriftParticles() {
  if (Math.random() > 0.55) return;
  state.particles.push({
    x: state.playerX + (Math.random() - 0.5) * 34,
    y: height * 0.82 + 24,
    life: 1,
  });
}

function update(dt) {
  if (!state.running) {
    state.particles = state.particles.filter((p) => (p.life -= dt * 2) > 0);
    return;
  }

  const left = keys.has("ArrowLeft") || keys.has("a") || keys.has("A");
  const right = keys.has("ArrowRight") || keys.has("d") || keys.has("D");
  const drifting = (keys.has("Shift") || keys.has("ShiftLeft") || keys.has("ShiftRight")) && (left || right);
  const boosting = keys.has(" ") && state.boost > 0;

  if (drifting) state.drift += ((left ? -1 : 1) - state.drift) * Math.min(1, dt * 8);
  else state.drift += (0 - state.drift) * Math.min(1, dt * 7);

  if (boosting) state.boost -= dt * 0.32;
  else state.boost = Math.min(1, state.boost + dt * 0.08);
  if (drifting) state.boost = Math.min(1, state.boost + dt * 0.11);

  const baseSpeed = 205 + Math.min(state.distance * 4, 95);
  const targetSpeed = baseSpeed + (boosting ? 95 : 0);
  state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 1.8);
  state.distance += state.speed * dt / 3600;
  state.roadOffset += state.speed * dt * (drifting ? 0.8 : 0.58);

  const steer = left ? -1 : right ? 1 : 0;
  if (steer) {
    const steerSpeed = width * (drifting ? 1.15 : 0.82);
    state.playerTargetX += steer * steerSpeed * dt;
  }

  const roadBottom = roadBounds(height);
  state.playerTargetX = Math.max(roadBottom.left + 35, Math.min(roadBottom.right - 35, state.playerTargetX));
  state.playerX += (state.playerTargetX - state.playerX) * Math.min(1, dt * (drifting ? 5 : 10));

  if (drifting) addDriftParticles();
  for (const p of state.particles) p.life -= dt * 1.8;
  state.particles = state.particles.filter((p) => p.life > 0);

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnObstacle();
    state.spawnTimer = Math.max(0.34, 0.92 - state.distance * 0.045) + Math.random() * 0.22;
  }

  for (const obstacle of state.obstacles) {
    obstacle.y += dt * (height * (0.25 + state.speed / 1800)) * obstacle.speed;
    obstacle.lane += obstacle.movingLane * dt * 0.42;
    obstacle.lane = Math.max(-1, Math.min(1, obstacle.lane));
    const obstacleX = toRoadX(obstacle.lane, obstacle.y);
    const playerY = height * 0.82;
    const scale = 0.45 + roadBounds(obstacle.y).t * 0.75;
    const obstacleWidth = obstacle.type === "barrier" ? 52 : 38;
    if (Math.abs(obstacleX - state.playerX) < obstacleWidth * scale + 24 && Math.abs(obstacle.y - playerY) < 52 * scale) {
      endRace();
      return;
    }
  }
  state.obstacles = state.obstacles.filter((obstacle) => obstacle.y < height + 80);
  speedEl.textContent = Math.round(state.speed);
  distanceEl.textContent = state.distance.toFixed(2);
}

function render() {
  ctx.clearRect(0, 0, width, height);
  drawBackground();
  drawRoad();

  for (const p of state.particles) {
    ctx.globalAlpha = p.life * 0.42;
    ctx.fillStyle = "#dfffee";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5 + (1 - p.life) * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const obstacle of [...state.obstacles].sort((a, b) => a.y - b.y)) {
    const scale = 0.45 + roadBounds(obstacle.y).t * 0.75;
    drawObstacle(obstacle, toRoadX(obstacle.lane, obstacle.y), obstacle.y, scale);
  }
  drawKart(state.playerX, height * 0.82, 1.08, false);
}

function loop(time) {
  const dt = Math.min(0.033, (time - state.lastTime) / 1000 || 0);
  state.lastTime = time;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

async function startRace() {
  if (state.countdown) return;
  state.countdown = true;
  startPanel.hidden = true;
  gameOverPanel.hidden = true;
  state.distance = 0;
  state.speed = 0;
  state.boost = 1;
  state.obstacles = [];
  state.particles = [];
  state.spawnTimer = 0.8;
  state.edgeSpawn = 0;
  state.playerX = width / 2;
  state.playerTargetX = width / 2;

  for (const word of ["3", "2", "1", "GO"]) {
    countdownEl.textContent = word;
    await new Promise((resolve) => setTimeout(resolve, 620));
  }
  countdownEl.textContent = "";
  state.countdown = false;
  state.running = true;
  state.lastTime = performance.now();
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
});

trackOptions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-track]");
  if (!button) return;
  state.track = button.dataset.track;
  trackOptions.querySelectorAll("[data-track]").forEach((option) => option.classList.toggle("active", option === button));
  localStorage.setItem("neonApexTrack", state.track);
});

const savedCar = localStorage.getItem("neonApexCar");
const savedTrack = localStorage.getItem("neonApexTrack");
if (savedCar && carColors[savedCar]) {
  state.car = savedCar;
  carOptions.querySelectorAll("[data-car]").forEach((option) => option.classList.toggle("active", option.dataset.car === savedCar));
}
if (savedTrack && trackThemes[savedTrack]) {
  state.track = savedTrack;
  trackOptions.querySelectorAll("[data-track]").forEach((option) => option.classList.toggle("active", option.dataset.track === savedTrack));
}

resize();
requestAnimationFrame(loop);

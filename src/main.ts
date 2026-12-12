import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";
import { CubeState } from "./lib/cubeState";
import { FaceId } from "./lib/types";
import { CubeRenderer, animateScramble } from "./lib/cubeRenderer";
import { Car } from "./lib/car";
import { Environment } from "./lib/environment";
import { resetTileTracking, updateTileNightEffects, createStopSign } from "./lib/tileBuilder";
import { CameraController, CameraMode } from "./lib/cameraController";
import { ParticleManager } from "./lib/particles";
import { AmbientAudio } from "./lib/audio";
import { AirFreshener } from "./lib/airFreshener";
import { TrafficLightManager } from "./lib/trafficLights";
import { PeopleManager } from "./lib/people";

// ===== Scene setup =====
const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
camera.position.set(5, 4, 5);

// OrbitControls for damped auto-camera
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(0, 0, 0);
controls.enabled = false;

// TrackballControls for pause mode
const trackball = new TrackballControls(camera, canvas);
trackball.rotateSpeed = 3.0;
trackball.zoomSpeed = 1.2;
trackball.panSpeed = 0.8;
trackball.noZoom = false;
trackball.noPan = true;
trackball.staticMoving = false;
trackball.dynamicDampingFactor = 0.1;
trackball.target.set(0, 0, 0);
trackball.enabled = false;

let paused = localStorage.getItem("cw-paused") === "true";
if (paused) {
  trackball.enabled = true;
  trackball.target.set(0, 0, 0);
}

// ===== Lighting =====
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(5, 8, 5);
dirLight.castShadow = true;
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x8899ff, 0.3);
fillLight.position.set(-3, 2, -3);
scene.add(fillLight);

// ===== Environment (sky, sun, clouds, stars) =====
const environment = new Environment();
scene.add(environment.group);

// ===== Cube world =====
const cubeState = new CubeState();
const cubeRenderer = new CubeRenderer();

// ===== Systems =====
const cameraCtrl = new CameraController(camera);
const particles = new ParticleManager();
scene.add(particles.group);

const trafficLights = new TrafficLightManager();
scene.add(trafficLights.group);

const people = new PeopleManager();
scene.add(people.group);

const stopSignGroup = new THREE.Group();
scene.add(stopSignGroup);

const audio = new AmbientAudio();
const airFreshener = new AirFreshener();

// ===== Car =====
const car = new Car();
scene.add(car.mesh);
scene.add(camera);

// ===== Build world =====
// Destination markers
const destinationGroup = new THREE.Group();
scene.add(destinationGroup);

function buildDestinationMarkers(): void {
  destinationGroup.clear();
  for (const dest of car.destinations) {
    const node = cubeState.roadPath[dest.pathIdx];
    if (!node) continue;
    const pos = getPathNodeWorldPos(node);
    const { normal } = getPathNodeFaceTransform(node.face);
    // Floating marker above the tile
    const marker = createDestinationMarker(dest.type, dest.visited, normal);
    marker.position.copy(pos).add(normal.clone().multiplyScalar(0.6));
    marker.userData.destIdx = car.destinations.indexOf(dest);
    marker.userData.normal = normal.clone();
    marker.userData.baseY = 0.6;
    destinationGroup.add(marker);
  }
}

function createDestinationMarker(emoji: string, visited: boolean, normal: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();

  // Glowing beacon
  const beaconGeo = new THREE.SphereGeometry(0.08, 8, 8);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: visited ? 0x666666 : 0x00ff88,
    transparent: true,
    opacity: visited ? 0.3 : 0.8,
  });
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  group.add(beacon);

  // Thin line down to surface (along negative face normal)
  const lineEnd = normal.clone().multiplyScalar(-0.5);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    lineEnd,
  ]);
  const lineMat = new THREE.LineBasicMaterial({
    color: visited ? 0x444444 : 0x00ff88,
    transparent: true,
    opacity: 0.5,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  group.add(line);

  return group;
}

/** Get world position of a path node (mirrors Car's nodeToWorldPos) */
function getPathNodeWorldPos(node: { face: FaceId; row: number; col: number }): THREE.Vector3 {
  const localX = (node.col - 1) * 1; // TILE_SIZE = 1
  const localZ = (node.row - 1) * 1;
  const localPos = new THREE.Vector3(localX, 0, localZ);
  const { euler, offset } = getPathNodeFaceTransform(node.face);
  localPos.applyEuler(euler);
  localPos.add(offset);
  return localPos;
}

function getPathNodeFaceTransform(face: FaceId): { euler: THREE.Euler; offset: THREE.Vector3; normal: THREE.Vector3 } {
  const HALF = 1.5;
  switch (face) {
    case "top": return { euler: new THREE.Euler(0, 0, 0), offset: new THREE.Vector3(0, HALF, 0), normal: new THREE.Vector3(0, 1, 0) };
    case "bottom": return { euler: new THREE.Euler(Math.PI, 0, 0), offset: new THREE.Vector3(0, -HALF, 0), normal: new THREE.Vector3(0, -1, 0) };
    case "front": return { euler: new THREE.Euler(Math.PI / 2, 0, 0), offset: new THREE.Vector3(0, 0, HALF), normal: new THREE.Vector3(0, 0, 1) };
    case "back": return { euler: new THREE.Euler(-Math.PI / 2, 0, 0), offset: new THREE.Vector3(0, 0, -HALF), normal: new THREE.Vector3(0, 0, -1) };
    case "right": return { euler: new THREE.Euler(0, 0, -Math.PI / 2), offset: new THREE.Vector3(HALF, 0, 0), normal: new THREE.Vector3(1, 0, 0) };
    case "left": return { euler: new THREE.Euler(0, 0, Math.PI / 2), offset: new THREE.Vector3(-HALF, 0, 0), normal: new THREE.Vector3(-1, 0, 0) };
  }
}

function rebuildWorld(): void {
  resetTileTracking();
  cubeRenderer.rebuild(cubeState);
  // Ensure the group is in the scene for world matrix computation
  if (!cubeRenderer.group.parent) scene.add(cubeRenderer.group);

  // Collect tagged positions
  const positions = cubeRenderer.collectPositions();

  // Particles
  particles.reset();
  particles.chimneyPositions = positions.chimneys;
  particles.treePositions = positions.trees;

  // Traffic lights
  trafficLights.rebuild(positions.intersections);

  // Stop signs
  stopSignGroup.clear();
  for (const { pos, normal } of positions.stopSigns) {
    stopSignGroup.add(createStopSign(pos, normal));
  }

  // People
  people.rebuild(positions.nonRoadTiles);

  // Plan destinations for the car
  car.planDestinations(cubeState);
  buildDestinationMarkers();
}

// Destination visit callback — remove marker
car.onDestinationVisited = (destIdx: number, _type: string) => {
  for (let i = destinationGroup.children.length - 1; i >= 0; i--) {
    const child = destinationGroup.children[i];
    if (child.userData.destIdx === destIdx) {
      destinationGroup.remove(child);
    }
  }
};

rebuildWorld();

console.log("Road path length:", cubeState.roadPath.length);

// Destination HUD
const destHud = document.createElement("div");
destHud.style.cssText = `
  position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%);
  z-index: 100; background: rgba(0,0,0,0.55); backdrop-filter: blur(6px);
  border-radius: 8px; padding: 6px 14px;
  font-family: system-ui, sans-serif; font-size: 13px; color: #eee;
  user-select: none; pointer-events: none;
  transition: opacity 0.3s;
`;
document.body.appendChild(destHud);

function updateDestHud(): void {
  const dests = car.destinations;
  if (dests.length === 0) {
    destHud.style.opacity = "0";
    return;
  }
  destHud.style.opacity = "1";
  const visited = dests.filter((d) => d.visited).length;
  const icons = dests.map((d) => (d.visited ? "✅" : d.type)).join(" ");
  destHud.textContent = `${icons}  (${visited}/${dests.length})`;
}

// ===== Camera tracking =====
let cameraDistance = 7;
const CAMERA_DIST_MIN = 4;
const CAMERA_DIST_MAX = 14;

// Pinch-to-zoom
let pinchStartDist = 0;
let pinchStartCamDist = 7;

canvas.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartCamDist = cameraDistance;
    }
  },
  { passive: true }
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = pinchStartDist / dist;
      cameraDistance = Math.max(
        CAMERA_DIST_MIN,
        Math.min(CAMERA_DIST_MAX, pinchStartCamDist * scale)
      );
    }
  },
  { passive: false }
);

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    cameraDistance = Math.max(
      CAMERA_DIST_MIN,
      Math.min(CAMERA_DIST_MAX, cameraDistance + e.deltaY * 0.005)
    );
  },
  { passive: false }
);

// ===== Game state =====
type GameState = "playing" | "crashing" | "scrambling";
let gameState: GameState = "playing";

async function triggerCrash(): Promise<void> {
  if (gameState !== "playing") return;
  gameState = "crashing";

  // Particle explosion at car position
  particles.spawnCrash(car.getWorldPosition());

  // Wait a beat for explosion to show
  await new Promise((r) => setTimeout(r, 600));

  // Scramble animation
  gameState = "scrambling";
  await animateScramble(cubeRenderer.group);

  // Regenerate
  cubeState.regenerate();
  rebuildWorld();
  car.reset();
  if (typeof applyCameraMode === "function") applyCameraMode();
  gameState = "playing";
}

// ===== Animation loop =====
const timer = new THREE.Timer();

function animate(): void {
  requestAnimationFrame(animate);
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  const elapsed = timer.getElapsed();

  // Day/night always updates
  environment.update(dt, elapsed, ambientLight, dirLight, fillLight);
  const dayFactor = environment.dayFactor;
  updateTileNightEffects(dayFactor, elapsed);
  car.updateNightLights(dayFactor);

  // Traffic lights always cycle
  const lightState = trafficLights.update(dt);

  if (!paused && gameState === "playing") {
    // Check if car should stop at red light
    const atIntersection = car.isAtIntersection(cubeState);
    const stopped = atIntersection && lightState === "red";

    car.update(dt, cubeState, stopped);

    // After visiting all destinations → gentle regeneration
    if (car.allDestinationsVisited && car.destinations.length > 0) {
      cubeState.regenerate();
      rebuildWorld();
      car.reset();
      if (typeof applyCameraMode === "function") applyCameraMode();
    }

    // Fallback: also regenerate after 1 lap if no destinations
    if (car.destinations.length === 0 && car.laps >= 1) {
      cubeState.regenerate();
      rebuildWorld();
      car.reset();
      if (typeof applyCameraMode === "function") applyCameraMode();
    }
  }

  // Update destination HUD
  updateDestHud();

  // Animate destination markers (bob + pulse)
  destinationGroup.children.forEach((marker) => {
    const normal = marker.userData.normal as THREE.Vector3 | undefined;
    if (normal) {
      const bob = Math.sin(elapsed * 2 + marker.userData.destIdx * 1.5) * 0.05;
      const base = marker.userData.baseY as number;
      // Recalculate base position from path node
      const dest = car.destinations[marker.userData.destIdx];
      if (dest) {
        const node = cubeState.roadPath[dest.pathIdx];
        if (node) {
          const pos = getPathNodeWorldPos(node);
          marker.position.copy(pos).add(normal.clone().multiplyScalar(base + bob));
        }
      }
    }
  });

  // Update systems
  const carPos = car.getWorldPosition();
  const carForward = car.getForwardDirection();
  const carMoving =
    gameState === "playing" && !paused && carPos.lengthSq() > 0.01;

  particles.update(dt, dayFactor, carPos, carForward, carMoving);
  people.update(dt);

  // Audio
  audio.update(dt, dayFactor, carMoving);

  // Camera
  if (!paused) {
    cameraCtrl.update(dt, carPos, car.currentTravelDir, car.currentFaceNormal, cameraDistance);
    car.setBodyVisible(cameraCtrl.mode !== "hood");
    airFreshener.update(dt, car.currentTravelDir, car.currentFaceNormal, car.crossedFace);
    // OrbitControls fights hood cam — only use it for follow/topdown/cinematic
    if (cameraCtrl.mode !== "hood") {
      controls.target.set(0, 0, 0);
      controls.update();
    }
  } else {
    trackball.update();
  }

  renderer.render(scene, camera);
}

animate();

// ===== Controls Panel =====
const isMobile = window.innerWidth < 768;

const panel = document.createElement("div");
panel.style.cssText = `
  position: fixed; top: 12px; right: 12px; z-index: 100;
  background: rgba(0,0,0,0.65); backdrop-filter: blur(8px);
  border-radius: 10px; padding: 0;
  font-family: system-ui, sans-serif; font-size: 13px; color: #eee;
  user-select: none; overflow: hidden;
`;

const header = document.createElement("div");
header.style.cssText = `
  padding: 10px 14px; cursor: pointer; display: flex;
  align-items: center; justify-content: space-between;
`;
const title = document.createElement("div");
title.textContent = "🌍 Cube World";
title.style.cssText = "font-weight: 600; font-size: 14px;";
const chevron = document.createElement("span");
chevron.textContent = isMobile ? "▶" : "▼";
chevron.style.cssText =
  "font-size: 10px; color: #aaa; margin-left: 8px; transition: transform 0.2s;";
header.append(title, chevron);
panel.appendChild(header);

const panelBody = document.createElement("div");
panelBody.style.cssText = `
  display: ${isMobile ? "none" : "flex"}; flex-direction: column; gap: 8px;
  padding: 0 14px 12px 14px;
`;
panel.appendChild(panelBody);

let panelOpen = !isMobile;
header.addEventListener("click", () => {
  panelOpen = !panelOpen;
  panelBody.style.display = panelOpen ? "flex" : "none";
  chevron.textContent = panelOpen ? "▼" : "▶";
});

function makeBtn(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.textContent = label;
  const mobilePad = isMobile ? "10px 14px" : "6px 10px";
  const mobileFontSize = isMobile ? "14px" : "12px";
  btn.style.cssText = `
    background: rgba(255,255,255,0.12); color: #eee; border: 1px solid rgba(255,255,255,0.2);
    border-radius: 6px; padding: ${mobilePad}; cursor: pointer; font-size: ${mobileFontSize};
    transition: background 0.15s; -webkit-tap-highlight-color: transparent;
  `;
  btn.addEventListener("mouseenter", () => (btn.style.background = "rgba(255,255,255,0.25)"));
  btn.addEventListener("mouseleave", () => (btn.style.background = "rgba(255,255,255,0.12)"));
  btn.addEventListener("click", onClick);
  return btn;
}

// --- Day/Night controls ---
const dnLabel = document.createElement("div");
dnLabel.textContent = "Day / Night";
dnLabel.style.cssText =
  "font-size: 11px; color: #aaa; text-transform: uppercase; letter-spacing: 0.5px;";
panelBody.appendChild(dnLabel);

const dnRow = document.createElement("div");
dnRow.style.cssText = "display: flex; gap: 4px;";

function setMode(mode: "cycle" | "day" | "night") {
  environment.mode = mode;
  localStorage.setItem("cw-dn-mode", mode);
  updateActiveBtn();
}
const savedMode = localStorage.getItem("cw-dn-mode") as
  | "cycle"
  | "day"
  | "night"
  | null;
if (savedMode && ["cycle", "day", "night"].includes(savedMode)) {
  environment.mode = savedMode;
}
const btnCycle = makeBtn("🔄 Cycle", () => setMode("cycle"));
const btnDay = makeBtn("☀️ Day", () => setMode("day"));
const btnNight = makeBtn("🌙 Night", () => setMode("night"));
dnRow.append(btnCycle, btnDay, btnNight);
panelBody.appendChild(dnRow);

function updateActiveBtn() {
  const active =
    "background: rgba(100,180,255,0.35); border-color: rgba(100,180,255,0.6);";
  const inactive =
    "background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.2);";
  btnCycle.style.cssText = btnCycle.style.cssText.replace(
    /background:.*?;.*?border-color:.*?;/,
    environment.mode === "cycle" ? active : inactive
  );
  btnDay.style.cssText = btnDay.style.cssText.replace(
    /background:.*?;.*?border-color:.*?;/,
    environment.mode === "day" ? active : inactive
  );
  btnNight.style.cssText = btnNight.style.cssText.replace(
    /background:.*?;.*?border-color:.*?;/,
    environment.mode === "night" ? active : inactive
  );
}
updateActiveBtn();

// --- Camera Mode ---
const camLabel = document.createElement("div");
camLabel.textContent = "Camera";
camLabel.style.cssText =
  "font-size: 11px; color: #aaa; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px;";
panelBody.appendChild(camLabel);

const cameraModes: { mode: CameraMode; label: string }[] = [
  { mode: "follow", label: "📷 Follow" },
  { mode: "topdown", label: "🔽 Top-Down" },
  { mode: "cinematic", label: "🎬 Cinematic" },
  { mode: "hood", label: "🚗 Hood Cam" },
];
const savedCamMode = localStorage.getItem("cw-cam-mode") || "follow";
let camModeIdx = Math.max(0, cameraModes.findIndex((m) => m.mode === savedCamMode));

let freshenerEnabled = localStorage.getItem("cw-freshener") !== "false";

function applyCameraMode() {
  const wasHood = cameraCtrl.mode === "hood";
  cameraCtrl.mode = cameraModes[camModeIdx].mode;
  car.setBodyVisible(cameraCtrl.mode !== "hood");
  if (cameraCtrl.mode === "hood" && !wasHood && freshenerEnabled) {
    airFreshener.attachToCamera(camera);
  } else if (cameraCtrl.mode !== "hood" && wasHood) {
    airFreshener.detachFromCamera(camera);
  }
}
applyCameraMode();

const camBtn = makeBtn(cameraModes[camModeIdx].label, () => {
  camModeIdx = (camModeIdx + 1) % cameraModes.length;
  applyCameraMode();
  camBtn.textContent = cameraModes[camModeIdx].label;
  localStorage.setItem("cw-cam-mode", cameraModes[camModeIdx].mode);
});
panelBody.appendChild(camBtn);

// --- Actions ---
const actLabel = document.createElement("div");
actLabel.textContent = "Actions";
actLabel.style.cssText =
  "font-size: 11px; color: #aaa; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px;";
panelBody.appendChild(actLabel);

let debugLabelsOn = false;

function togglePause() {
  paused = !paused;
  localStorage.setItem("cw-paused", String(paused));
  trackball.enabled = paused;
  if (paused) {
    trackball.target.set(0, 0, 0);
  }
  pauseBtn.textContent = paused ? "▶️ Resume" : "⏸️ Pause";
}

const pauseBtn = makeBtn(paused ? "▶️ Resume" : "⏸️ Pause", togglePause);
panelBody.appendChild(pauseBtn);

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  if (e.key === " " || e.code === "Space") {
    e.preventDefault();
    togglePause();
  } else if (e.key === "d" || e.key === "D") {
    debugLabelsOn = !debugLabelsOn;
    cubeRenderer.setDebugLabels(debugLabelsOn);
    // If turning on debug, also pause
    if (debugLabelsOn && !paused) {
      togglePause();
    }
  }
});

panelBody.appendChild(
  makeBtn("🔀 Regenerate World", () => {
    if (gameState !== "playing") return;
    cubeState.regenerate();
    rebuildWorld();
    car.reset();
  if (typeof applyCameraMode === "function") applyCameraMode();
  })
);

// --- Audio ---
const savedMute = localStorage.getItem("cw-mute") !== "false";
const muteBtn = makeBtn(savedMute ? "❌ Sound" : "🔊 Sound", () => {
  audio.init(); // init on first interaction
  const muted = audio.toggleMute();
  localStorage.setItem("cw-mute", String(muted));
  muteBtn.textContent = muted ? "❌ Sound" : "🔊 Sound";
});
panelBody.appendChild(muteBtn);

const freshenerBtn = makeBtn(freshenerEnabled ? "🌲 Freshener" : "❌ Freshener", () => {
  freshenerEnabled = !freshenerEnabled;
  localStorage.setItem("cw-freshener", String(freshenerEnabled));
  freshenerBtn.textContent = freshenerEnabled ? "🌲 Freshener" : "❌ Freshener";
  if (cameraCtrl.mode === "hood") {
    if (freshenerEnabled) airFreshener.attachToCamera(camera);
    else airFreshener.detachFromCamera(camera);
  }
});
panelBody.appendChild(freshenerBtn);

let poiMarkersVisible = localStorage.getItem("cw-poi-markers") !== "false";
destinationGroup.visible = poiMarkersVisible;
const poiBtn = makeBtn(poiMarkersVisible ? "📍 POI Markers" : "❌ POI Markers", () => {
  poiMarkersVisible = !poiMarkersVisible;
  destinationGroup.visible = poiMarkersVisible;
  localStorage.setItem("cw-poi-markers", String(poiMarkersVisible));
  poiBtn.textContent = poiMarkersVisible ? "📍 POI Markers" : "❌ POI Markers";
});
panelBody.appendChild(poiBtn);

// --- GitHub link ---
const ghLink = document.createElement("a");
ghLink.href = "https://github.com/paulrobello/cube-world";
ghLink.target = "_blank";
ghLink.rel = "noopener noreferrer";
ghLink.textContent = "⭐ GitHub";
ghLink.style.cssText = `
  display: block; text-align: center; color: #aaa; font-size: 11px;
  text-decoration: none; padding: 8px 14px; border-top: 1px solid rgba(255,255,255,0.1);
  transition: color 0.15s;
`;
ghLink.addEventListener("mouseenter", () => (ghLink.style.color = "#fff"));
ghLink.addEventListener("mouseleave", () => (ghLink.style.color = "#aaa"));
panel.appendChild(ghLink);

document.body.appendChild(panel);

// Init audio on first user interaction
let audioInited = false;
function initAudioOnce() {
  if (audioInited) return;
  audioInited = true;
  audio.init();
  if (savedMute) audio.toggleMute();
}
canvas.addEventListener("click", initAudioOnce, { once: true });
canvas.addEventListener("touchstart", initAudioOnce, { once: true });

// ===== Resize =====
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ===== Double-click / double-tap to regenerate =====
canvas.addEventListener("dblclick", () => {
  if (gameState !== "playing") return;
  cubeState.regenerate();
  rebuildWorld();
  car.reset();
  if (typeof applyCameraMode === "function") applyCameraMode();
});

let lastTap = 0;
canvas.addEventListener("touchend", (e) => {
  if (e.touches.length === 0 && e.changedTouches.length === 1) {
    const now = Date.now();
    if (now - lastTap < 300) {
      if (gameState === "playing") {
        cubeState.regenerate();
        rebuildWorld();
        car.reset();
  if (typeof applyCameraMode === "function") applyCameraMode();
      }
      lastTap = 0;
    } else {
      lastTap = now;
    }
  }
});

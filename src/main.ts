import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";
import { CubeState } from "./lib/cubeState";
import { CubeRenderer } from "./lib/cubeRenderer";
import { Car } from "./lib/car";
import { Environment } from "./lib/environment";
import { resetTileTracking, updateTileNightEffects } from "./lib/tileBuilder";

// Scene setup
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

// TrackballControls for pause mode (no gimbal lock)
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

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(5, 8, 5);
dirLight.castShadow = true;
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x8899ff, 0.3);
fillLight.position.set(-3, 2, -3);
scene.add(fillLight);

// Environment (sky, sun, clouds, stars)
const environment = new Environment();
scene.add(environment.group);

// Cube world
const cubeState = new CubeState();
const cubeRenderer = new CubeRenderer();
resetTileTracking();
cubeRenderer.rebuild(cubeState);
scene.add(cubeRenderer.group);

// Car
const car = new Car();
scene.add(car.mesh);

// Debug: log the road path
console.log("Road path length:", cubeState.roadPath.length);

// Camera tracking
let cameraDistance = 7;
const CAMERA_DIST_MIN = 4;
const CAMERA_DIST_MAX = 14;

// Pinch-to-zoom support
let pinchStartDist = 0;
let pinchStartCamDist = 7;

canvas.addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) {
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    pinchStartDist = Math.hypot(dx, dy);
    pinchStartCamDist = cameraDistance;
  }
}, { passive: true });

canvas.addEventListener("touchmove", (e) => {
  if (e.touches.length === 2) {
    e.preventDefault();
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    const scale = pinchStartDist / dist;
    cameraDistance = Math.max(CAMERA_DIST_MIN, Math.min(CAMERA_DIST_MAX, pinchStartCamDist * scale));
  }
}, { passive: false });

// Mouse wheel zoom (desktop)
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  cameraDistance = Math.max(CAMERA_DIST_MIN, Math.min(CAMERA_DIST_MAX, cameraDistance + e.deltaY * 0.005));
}, { passive: false });

function updateCamera() {
  const carPos = car.getWorldPosition();
  if (carPos.lengthSq() > 0.01) {
    const carDir = carPos.clone().normalize();
    const targetDir = carDir.clone().add(new THREE.Vector3(0, 0.4, 0)).normalize();
    const targetCamPos = targetDir.multiplyScalar(cameraDistance);

    // Simple vector lerp on the sphere — no quaternion gymnastics
    camera.position.lerp(targetCamPos, 0.015);
    // Keep on sphere surface
    camera.position.normalize().multiplyScalar(cameraDistance);
    controls.target.set(0, 0, 0);
  }
}

// Animation loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const elapsed = clock.elapsedTime;

  // Day/night always updates (even when paused, for mode toggles)
  environment.update(dt, elapsed, ambientLight, dirLight, fillLight);
  const dayFactor = environment.dayFactor;
  updateTileNightEffects(dayFactor, elapsed);
  car.updateNightLights(dayFactor);

  if (!paused) {
    car.update(dt, cubeState);

    // Regenerate world after 1 lap
    if (car.laps >= 1) {
      cubeState.regenerate();
      resetTileTracking();
      cubeRenderer.rebuild(cubeState);
      car.reset();
    }

    updateCamera();
  }
  if (paused) {
    trackball.update();
  } else {
    controls.update();
  }
  renderer.render(scene, camera);
}

animate();

// === Controls Panel ===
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
chevron.style.cssText = "font-size: 10px; color: #aaa; margin-left: 8px; transition: transform 0.2s;";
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
  btn.addEventListener("mouseenter", () => btn.style.background = "rgba(255,255,255,0.25)");
  btn.addEventListener("mouseleave", () => btn.style.background = "rgba(255,255,255,0.12)");
  btn.addEventListener("click", onClick);
  return btn;
}

// Day/Night controls
const dnLabel = document.createElement("div");
dnLabel.textContent = "Day / Night";
dnLabel.style.cssText = "font-size: 11px; color: #aaa; text-transform: uppercase; letter-spacing: 0.5px;";
panelBody.appendChild(dnLabel);

const dnRow = document.createElement("div");
dnRow.style.cssText = "display: flex; gap: 4px;";

function setMode(mode: "cycle" | "day" | "night") {
  environment.mode = mode;
  localStorage.setItem("cw-dn-mode", mode);
  updateActiveBtn();
}
const savedMode = localStorage.getItem("cw-dn-mode") as "cycle" | "day" | "night" | null;
if (savedMode && ["cycle", "day", "night"].includes(savedMode)) {
  environment.mode = savedMode;
}
const btnCycle = makeBtn("🔄 Cycle", () => setMode("cycle"));
const btnDay = makeBtn("☀️ Day", () => setMode("day"));
const btnNight = makeBtn("🌙 Night", () => setMode("night"));
dnRow.append(btnCycle, btnDay, btnNight);
panelBody.appendChild(dnRow);

function updateActiveBtn() {
  const active = "background: rgba(100,180,255,0.35); border-color: rgba(100,180,255,0.6);";
  const inactive = "background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.2);";
  btnCycle.style.cssText = btnCycle.style.cssText.replace(/background:.*?;.*?border-color:.*?;/, environment.mode === "cycle" ? active : inactive);
  btnDay.style.cssText = btnDay.style.cssText.replace(/background:.*?;.*?border-color:.*?;/, environment.mode === "day" ? active : inactive);
  btnNight.style.cssText = btnNight.style.cssText.replace(/background:.*?;.*?border-color:.*?;/, environment.mode === "night" ? active : inactive);
}
updateActiveBtn();

// Actions
const actLabel = document.createElement("div");
actLabel.textContent = "Actions";
actLabel.style.cssText = "font-size: 11px; color: #aaa; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px;";
panelBody.appendChild(actLabel);

const pauseBtn = makeBtn(paused ? "▶️ Resume" : "⏸️ Pause", () => {
  paused = !paused;
  localStorage.setItem("cw-paused", String(paused));
  trackball.enabled = paused;
  if (paused) {
    trackball.target.set(0, 0, 0);
  }
  pauseBtn.textContent = paused ? "▶️ Resume" : "⏸️ Pause";
});
panelBody.appendChild(pauseBtn);

panelBody.appendChild(makeBtn("🔀 Regenerate World", () => {
  cubeState.regenerate();
  resetTileTracking();
  cubeRenderer.rebuild(cubeState);
  car.reset();
}));

document.body.appendChild(panel);

// Resize
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Double-click / double-tap to regenerate road
canvas.addEventListener("dblclick", () => {
  cubeState.regenerate();
  resetTileTracking();
  cubeRenderer.rebuild(cubeState);
  car.reset();
});

let lastTap = 0;
canvas.addEventListener("touchend", (e) => {
  if (e.touches.length === 0 && e.changedTouches.length === 1) {
    const now = Date.now();
    if (now - lastTap < 300) {
      // Double-tap → regenerate
      cubeState.regenerate();
      resetTileTracking();
      cubeRenderer.rebuild(cubeState);
      car.reset();
      lastTap = 0;
    } else {
      lastTap = now;
    }
  }
});

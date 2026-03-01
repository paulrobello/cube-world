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
const cameraDistance = 7;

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

  if (!paused) {
    car.update(dt, cubeState);

    // Day/night cycle
    environment.update(dt, elapsed, ambientLight, dirLight, fillLight);
    const dayFactor = environment.dayFactor;

    // Update tile night effects (windows, street lights, ponds)
    updateTileNightEffects(dayFactor, elapsed);

    // Update car lights
    car.updateNightLights(dayFactor);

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
  btn.style.cssText = `
    background: rgba(255,255,255,0.12); color: #eee; border: 1px solid rgba(255,255,255,0.2);
    border-radius: 6px; padding: 6px 10px; cursor: pointer; font-size: 12px;
    transition: background 0.15s;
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

// Double-click to regenerate road
canvas.addEventListener("dblclick", () => {
  cubeState.regenerate();
  resetTileTracking();
  cubeRenderer.rebuild(cubeState);
  car.reset();
});

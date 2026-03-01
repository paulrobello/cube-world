import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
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

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(0, 0, 0);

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
    const targetPos = targetDir.multiplyScalar(cameraDistance);

    const currentDir = camera.position.clone().normalize();
    const targetDirNorm = targetPos.clone().normalize();

    const currentQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1), currentDir
    );
    const targetQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1), targetDirNorm
    );

    currentQuat.slerp(targetQuat, 0.02);

    const newDir = new THREE.Vector3(0, 0, 1).applyQuaternion(currentQuat);
    camera.position.copy(newDir.multiplyScalar(cameraDistance));
    controls.target.set(0, 0, 0);
  }
}

// Animation loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const elapsed = clock.elapsedTime;

  car.update(dt, cubeState);

  // Day/night cycle
  environment.update(dt, elapsed, ambientLight, dirLight, fillLight);
  const dayFactor = environment.dayFactor;

  // Update tile night effects (windows, street lights, ponds)
  updateTileNightEffects(dayFactor, elapsed);

  // Update car lights
  car.updateNightLights(dayFactor);

  // Regenerate world after 3 laps
  if (car.laps >= 3) {
    cubeState.regenerate();
    resetTileTracking();
    cubeRenderer.rebuild(cubeState);
    car.reset();
  }

  updateCamera();
  controls.update();
  renderer.render(scene, camera);
}

animate();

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

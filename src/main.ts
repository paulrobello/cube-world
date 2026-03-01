import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CubeState } from "./lib/cubeState";
import { CubeRenderer } from "./lib/cubeRenderer";
import { Car } from "./lib/car";

// Scene setup
const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x87ceeb);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();

// Fog for atmosphere
scene.fog = new THREE.FogExp2(0x87ceeb, 0.03);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  100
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

// Cube world
const cubeState = new CubeState();
const cubeRenderer = new CubeRenderer();
cubeRenderer.rebuild(cubeState);
scene.add(cubeRenderer.group);

// Car
const car = new Car();
car.updateWorldPosition();
scene.add(car.mesh);

// Auto-rotate cube periodically
let rotateTimer = 0;
const ROTATE_INTERVAL = 5; // seconds between rotations
let isRotating = false;
let rotationProgress = 0;
const ROTATION_DURATION = 1; // seconds for rotation animation
let pendingRotation: {
  axis: "x" | "y" | "z";
  index: number;
  dir: 1 | -1;
} | null = null;

function scheduleRotation(): void {
  const axes: ("x" | "y" | "z")[] = ["x", "y", "z"];
  pendingRotation = {
    axis: axes[Math.floor(Math.random() * 3)],
    index: Math.floor(Math.random() * 3),
    dir: Math.random() < 0.5 ? 1 : -1,
  };
}

// Scramble and reset on crash
function handleCrash(): void {
  cubeState.scramble(10);
  cubeRenderer.rebuild(cubeState);
  car.reset();
}

// Animation loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  // Camera tracks the car: orbit around cube to keep car in view
  const carWorldPos = car.getWorldPosition();
  // Camera looks at cube center but orbits to face the car
  const carDir = carWorldPos.clone().normalize();
  const cameraTarget = carDir.clone().multiplyScalar(7);
  cameraTarget.y = Math.max(cameraTarget.y, 2); // Keep camera somewhat elevated
  camera.position.lerp(cameraTarget, 0.02);
  controls.target.set(0, 0, 0);

  // Timed slice rotation
  rotateTimer += dt;
  if (rotateTimer >= ROTATE_INTERVAL && !isRotating) {
    scheduleRotation();
    isRotating = true;
    rotationProgress = 0;
    rotateTimer = 0;
  }

  if (isRotating && pendingRotation) {
    rotationProgress += dt;
    if (rotationProgress >= ROTATION_DURATION) {
      // Apply the rotation to state
      cubeState.rotateSlice(
        pendingRotation.axis,
        pendingRotation.index,
        pendingRotation.dir
      );
      cubeRenderer.rebuild(cubeState);
      isRotating = false;
      pendingRotation = null;
    }
  }

  // Update car
  car.update(dt, cubeState);
  if (car.crashed) {
    handleCrash();
  }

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

// Click to manually rotate a random slice
canvas.addEventListener("dblclick", () => {
  if (!isRotating) {
    scheduleRotation();
    isRotating = true;
    rotationProgress = 0;
  }
});

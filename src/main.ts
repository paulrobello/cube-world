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
scene.add(car.mesh);

// Debug: log the road path and visualize car path nodes
console.log("Road path length:", cubeState.roadPath.length);
console.log("Road path:", cubeState.roadPath.map((n, i) =>
  `${i}: ${n.face}[${n.row},${n.col}]`
).join(" → "));

// Debug: show car path as red spheres (should overlap with green road markers)
for (const node of cubeState.roadPath) {
  const localX = (node.col - 1) * 1; // TILE_SIZE
  const localZ = (node.row - 1) * 1;
  const pos = new THREE.Vector3(localX, 0.3, localZ);
  pos.applyEuler(car.getFaceEuler(node.face));
  const HALF = 1.5;
  const normals: Record<string, THREE.Vector3> = {
    top: new THREE.Vector3(0, 1, 0), bottom: new THREE.Vector3(0, -1, 0),
    front: new THREE.Vector3(0, 0, 1), back: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0), left: new THREE.Vector3(-1, 0, 0),
  };
  pos.add(normals[node.face].clone().multiplyScalar(HALF));
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff0000 })
  );
  marker.position.copy(pos);
  scene.add(marker);
}

// Camera tracking
function updateCamera() {
  const carPos = car.getWorldPosition();
  if (carPos.lengthSq() > 0.01) {
    const carDir = carPos.clone().normalize();
    const cameraTarget = carDir.clone().multiplyScalar(7);
    cameraTarget.y = Math.max(cameraTarget.y, 2.5);
    camera.position.lerp(cameraTarget, 0.015);
    controls.target.set(0, 0, 0);
  }
}

// Animation loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  car.update(dt, cubeState);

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

// Double-click to regenerate road (for testing)
canvas.addEventListener("dblclick", () => {
  cubeState.regenerate();
  cubeRenderer.rebuild(cubeState);
  car.reset();
});

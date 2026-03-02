import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { PathNode } from "./roadGenerator";

const TILE_SIZE = 1;
const HALF = 1.5;

/** Car that drives smoothly along the road path on the cube surface */
export class Car {
  mesh: THREE.Group;
  crashed = false;
  laps = 0;

  // Lights
  private headlightL: THREE.PointLight;
  private headlightR: THREE.PointLight;
  private tailLightMatL: THREE.MeshBasicMaterial;
  private tailLightMatR: THREE.MeshBasicMaterial;
  private headlightMeshMatL: THREE.MeshBasicMaterial;
  private headlightMeshMatR: THREE.MeshBasicMaterial;

  // Exposed for camera
  currentFaceNormal = new THREE.Vector3(0, 1, 0);
  currentTravelDir = new THREE.Vector3(0, 0, 1);
  crossedFace = false; // true for one frame when crossing a face edge

  // Path following
  private pathIndex = 0;
  private progress = 0;
  private speed = 1.0;
  private currentSpeed = 1.0;
  private direction = 1;
  private pauseTimer = 0;
  private stopSignTimer = 0;
  private decelerating = false;

  // Braking state (exposed for external use)
  braking = false;

  // Destination system
  destinations: { pathIdx: number; type: string; visited: boolean }[] = [];
  private destinationPauseTimer = 0;
  private currentDestinationIdx = -1;
  /** Fires once per destination visit */
  onDestinationVisited?: (destIdx: number, type: string) => void;
  /** True when all destinations have been visited */
  allDestinationsVisited = false;

  constructor() {
    this.headlightL = new THREE.PointLight(0xffffcc, 0, 3, 3);
    this.headlightR = new THREE.PointLight(0xffffcc, 0, 3, 3);
    this.tailLightMatL = new THREE.MeshBasicMaterial({ color: 0x330000 });
    this.tailLightMatR = new THREE.MeshBasicMaterial({ color: 0x330000 });
    this.headlightMeshMatL = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    this.headlightMeshMatR = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    this.mesh = this.buildCar();
    this.mesh.scale.setScalar(1.17);
  }

  private buildCar(): THREE.Group {
    const car = new THREE.Group();

    // Body — slightly metallic look
    const bodyGeo = new THREE.BoxGeometry(0.25, 0.12, 0.4);
    const bodyMat = new THREE.MeshPhongMaterial({
      color: 0x2266aa,
      specular: 0x4488cc,
      shininess: 80,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.1;
    car.add(body);

    // Cabin — glass-like
    const cabinGeo = new THREE.BoxGeometry(0.2, 0.1, 0.22);
    const cabinMat = new THREE.MeshPhongMaterial({
      color: 0x88bbee,
      specular: 0xffffff,
      shininess: 120,
      transparent: true,
      opacity: 0.7,
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 0.19, -0.03);
    car.add(cabin);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
    const wheelPositions = [
      [-0.14, 0.04, 0.12],
      [0.14, 0.04, 0.12],
      [-0.14, 0.04, -0.12],
      [0.14, 0.04, -0.12],
    ];
    for (const [x, y, z] of wheelPositions) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, y, z);
      car.add(wheel);
    }

    // Headlights (mesh)
    const lightGeo = new THREE.SphereGeometry(0.025, 6, 6);
    const hlL = new THREE.Mesh(lightGeo, this.headlightMeshMatL);
    hlL.position.set(-0.08, 0.1, 0.21);
    car.add(hlL);
    const hlR = new THREE.Mesh(lightGeo, this.headlightMeshMatR);
    hlR.position.set(0.08, 0.1, 0.21);
    car.add(hlR);

    // Headlight point lights
    this.headlightL.position.set(-0.08, 0.1, 0.3);
    this.headlightR.position.set(0.08, 0.1, 0.3);
    car.add(this.headlightL);
    car.add(this.headlightR);

    // Tail lights (red)
    const tailGeo = new THREE.BoxGeometry(0.04, 0.03, 0.01);
    const tailL = new THREE.Mesh(tailGeo, this.tailLightMatL);
    tailL.position.set(-0.08, 0.09, -0.205);
    car.add(tailL);
    const tailR = new THREE.Mesh(tailGeo, this.tailLightMatR);
    tailR.position.set(0.08, 0.09, -0.205);
    car.add(tailR);

    // Shadow (dark ellipse under car)
    const shadowGeo = new THREE.PlaneGeometry(0.3, 0.45);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    car.add(shadow);

    return car;
  }

  /** Update night lighting on the car. dayFactor: 0=night, 1=day */
  updateNightLights(dayFactor: number): void {
    const nightIntensity = 1 - dayFactor;
    // Headlights
    const hlPower = nightIntensity * 0.15;
    this.headlightL.intensity = hlPower;
    this.headlightR.intensity = hlPower;
    const hlColor = new THREE.Color(0x444444).lerp(new THREE.Color(0xffffcc), nightIntensity);
    this.headlightMeshMatL.color.copy(hlColor);
    this.headlightMeshMatR.color.copy(hlColor);

    // Tail lights — bright red when braking, otherwise dim/off day, subtle night
    if (this.braking) {
      this.tailLightMatL.color.setHex(0xff0000);
      this.tailLightMatR.color.setHex(0xff0000);
    } else {
      const tlColor = new THREE.Color(0x330000).lerp(new THREE.Color(0xff2200), nightIntensity);
      this.tailLightMatL.color.copy(tlColor);
      this.tailLightMatR.color.copy(tlColor);
    }
  }

  /** Hide visual meshes but keep lights active (for hood cam) */
  setBodyVisible(visible: boolean): void {
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.visible = visible;
      }
    });
  }

  /** Get the car's forward direction in world space */
  getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.mesh.quaternion);
  }

  /** Check if car is currently on an intersection tile */
  isAtIntersection(cubeState: CubeState): boolean {
    const path = cubeState.roadPath;
    if (path.length === 0) return false;
    const node = path[this.pathIndex];
    if (!node) return false;
    const tile = cubeState.faces[node.face][node.row][node.col];
    return tile.type === "road-cross" || tile.type === "road-tee";
  }

  /** Check if car is on a T-junction (stop sign location) */
  isAtStopSign(cubeState: CubeState): boolean {
    const path = cubeState.roadPath;
    if (path.length === 0) return false;
    const node = path[this.pathIndex];
    if (!node) return false;
    const tile = cubeState.faces[node.face][node.row][node.col];
    return tile.type === "road-tee";
  }

  /** Check if car is approaching a stop (dead-end or stop sign) within N steps */
  private isApproachingStop(cubeState: CubeState, lookAhead: number): boolean {
    const path = cubeState.roadPath;

    // Check if approaching a T-junction (has stop sign)
    for (let i = 1; i <= lookAhead; i++) {
      const idx = this.pathIndex + this.direction * i;
      if (idx < 0 || idx >= path.length) break;
      const node = path[idx];
      const tile = cubeState.faces[node.face][node.row][node.col];
      if (tile.type === "road-tee") return true;
    }
    return false;
  }

  /** Update car each frame */
  update(dt: number, cubeState: CubeState, stopped = false): void {
    this.crossedFace = false;
    if (this.crashed) return;

    // Traffic light stop — car is fully stopped, braking
    if (stopped) {
      this.braking = true;
      this.currentSpeed = Math.max(0, this.currentSpeed - dt * 3.0);
      if (this.currentSpeed < 0.01) return;
    }

    // Dead-end pause
    if (this.pauseTimer > 0) {
      this.pauseTimer -= dt;
      this.braking = true;
      this.currentSpeed = 0;
      return;
    }

    // Stop sign pause
    if (this.stopSignTimer > 0) {
      this.stopSignTimer -= dt;
      this.braking = true;
      this.currentSpeed = 0;
      if (this.stopSignTimer <= 0) {
        this.decelerating = false;
      }
      return;
    }

    // Destination pause
    if (this.destinationPauseTimer > 0) {
      this.destinationPauseTimer -= dt;
      this.braking = true;
      this.currentSpeed = 0;
      if (this.destinationPauseTimer <= 0) {
        this.decelerating = false;
      }
      return;
    }

    // Check if we've arrived at a destination
    if (this.destinations.length > 0) {
      for (let i = 0; i < this.destinations.length; i++) {
        const dest = this.destinations[i];
        if (!dest.visited && Math.abs(this.pathIndex - dest.pathIdx) <= 0) {
          dest.visited = true;
          this.currentDestinationIdx = i;
          this.destinationPauseTimer = 2.0;
          this.currentSpeed = 0;
          this.progress = 0;
          if (this.onDestinationVisited) {
            this.onDestinationVisited(i, dest.type);
          }
          // Check if all visited
          if (this.destinations.every((d) => d.visited)) {
            this.allDestinationsVisited = true;
          }
          break;
        }
      }
    }

    const path = cubeState.roadPath;
    if (path.length < 2) {
      this.crashed = true;
      return;
    }

    // Deceleration/acceleration logic
    const approaching = this.isApproachingStop(cubeState, 3);
    if (approaching && !this.decelerating) {
      this.decelerating = true;
    }

    if (this.decelerating && approaching) {
      // Smooth deceleration
      this.currentSpeed = Math.max(0.05, this.currentSpeed - dt * 3.0);
      this.braking = true;
    } else {
      // Smooth acceleration back to normal
      this.decelerating = false;
      this.currentSpeed = Math.min(this.speed, this.currentSpeed + dt * 3.0);
      this.braking = false;
    }

    // Advance along path
    this.progress += dt * this.currentSpeed;

    while (this.progress >= 1) {
      this.progress -= 1;
      const prevFace = path[this.pathIndex]?.face;
      this.pathIndex += this.direction;
      const newFace = path[Math.max(0, Math.min(path.length - 1, this.pathIndex))]?.face;
      if (prevFace && newFace && prevFace !== newFace) {
        this.crossedFace = true;
      }

      // Bounce at ends (each bounce = half lap, 2 bounces = 1 lap)
      if (this.pathIndex >= path.length - 1) {
        this.pathIndex = path.length - 2;
        this.direction = -1;
        this.progress = 0;
        this.laps += 0.5;
        this.pauseTimer = 0.0;
        this.decelerating = false;
        this.currentSpeed = 0;
        break;
      } else if (this.pathIndex <= 0) {
        this.pathIndex = 1;
        this.direction = 1;
        this.progress = 0;
        this.laps += 0.5;
        this.pauseTimer = 0.0;
        this.decelerating = false;
        this.currentSpeed = 0;
        break;
      }

      // Stop at T-junctions (stop signs)
      const currentNode = path[this.pathIndex];
      if (currentNode) {
        const currentTile = cubeState.faces[currentNode.face][currentNode.row][currentNode.col];
        if (currentTile.type === "road-tee" && this.decelerating) {
          this.stopSignTimer = 1.0;
          this.progress = 0;
          this.currentSpeed = 0;
          break;
        }
      }
    }

    const currIdx = Math.max(0, Math.min(path.length - 1, this.pathIndex));
    const nextIdx = Math.max(0, Math.min(path.length - 1, this.pathIndex + this.direction));

    const currNode = path[currIdx];
    const nextNode = path[nextIdx];
    if (!currNode || !nextNode) return;
    const currPos = this.nodeToWorldPos(currNode);
    const nextPos = this.nodeToWorldPos(nextNode);

    // Interpolate position
    let targetPos: THREE.Vector3;
    if (currNode.face === nextNode.face) {
      targetPos = currPos.clone().lerp(nextPos, this.progress);
    } else {
      const r = currPos.length();
      // Ease the radius inflation: 0 at endpoints, peak at midpoint (smooth sine curve)
      const inflationFactor = 1 + 0.08 * Math.sin(this.progress * Math.PI);
      const rInflated = r * inflationFactor;
      const a = currPos.clone().normalize();
      const b = nextPos.clone().normalize();
      const omega = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
      if (omega > 0.001) {
        const sinO = Math.sin(omega);
        targetPos = a
          .multiplyScalar(Math.sin((1 - this.progress) * omega) / sinO)
          .add(b.clone().multiplyScalar(Math.sin(this.progress * omega) / sinO))
          .multiplyScalar(rInflated);
      } else {
        targetPos = currPos.clone().lerp(nextPos, this.progress);
      }
    }

    // Hover offset along face normal
    const currentFace = this.progress < 0.5 ? currNode.face : nextNode.face;
    const { normal: faceNormal } = getFaceTransform(currentFace);
    targetPos.add(faceNormal.clone().multiplyScalar(0.04));

    // Expose exact travel direction (tangent to face) for camera
    this.currentFaceNormal.copy(faceNormal);
    const rawDir = nextPos.clone().sub(currPos);
    const tangent = rawDir.clone().sub(faceNormal.clone().multiplyScalar(rawDir.dot(faceNormal)));
    if (tangent.lengthSq() > 0.0001) {
      this.currentTravelDir.copy(tangent.normalize());
    }

    this.mesh.position.copy(targetPos);

    // Sanity check after position is set
    const distFromCenter = targetPos.length();
    if (distFromCenter > 2.8 || distFromCenter < 1.0) {
      console.error(`Car off-surface! dist=${distFromCenter.toFixed(2)}, pathIdx=${this.pathIndex}/${path.length}, dir=${this.direction}, face=${currNode.face}[${currNode.row},${currNode.col}]→${nextNode.face}[${nextNode.row},${nextNode.col}], progress=${this.progress.toFixed(3)}, pos=(${targetPos.x.toFixed(2)},${targetPos.y.toFixed(2)},${targetPos.z.toFixed(2)}), currPos=(${currPos.x.toFixed(2)},${currPos.y.toFixed(2)},${currPos.z.toFixed(2)}), nextPos=(${nextPos.x.toFixed(2)},${nextPos.y.toFixed(2)},${nextPos.z.toFixed(2)})`);
    }

    // Orientation: align car's Y to face normal
    const baseQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), faceNormal
    );

    // Then yaw on the face plane to point in move direction
    const moveDir = nextPos.clone().sub(currPos);
    if (moveDir.lengthSq() > 0.001) {
      const forward = moveDir.normalize();
      forward.sub(faceNormal.clone().multiplyScalar(forward.dot(faceNormal))).normalize();

      if (forward.lengthSq() > 0.001) {
        const defaultForward = new THREE.Vector3(0, 0, 1).applyQuaternion(baseQuat);
        const defaultRight = new THREE.Vector3(1, 0, 0).applyQuaternion(baseQuat);

        const cosA = defaultForward.dot(forward);
        const sinA = defaultRight.dot(forward);
        const angle = Math.atan2(sinA, cosA);

        const yawQuat = new THREE.Quaternion().setFromAxisAngle(faceNormal, angle);
        const targetQuat = yawQuat.multiply(baseQuat);
        this.mesh.quaternion.slerp(targetQuat, 0.08);
      }
    } else {
      this.mesh.quaternion.slerp(baseQuat, 0.08);
    }
  }

  private nodeToWorldPos(node: PathNode): THREE.Vector3 {
    const localX = (node.col - 1) * TILE_SIZE;
    const localZ = (node.row - 1) * TILE_SIZE;
    const localPos = new THREE.Vector3(localX, 0, localZ);

    const { euler, offset } = getFaceTransform(node.face);
    localPos.applyEuler(euler);
    localPos.add(offset);

    return localPos;
  }

  getWorldPosition(): THREE.Vector3 {
    return this.mesh.position.clone();
  }

  getFaceEuler(face: FaceId): THREE.Euler {
    return getFaceTransform(face).euler;
  }

  /** Plan random destinations along the road path. Call after world generation. */
  planDestinations(cubeState: CubeState): void {
    this.destinations = [];
    this.allDestinationsVisited = false;
    this.currentDestinationIdx = -1;

    const path = cubeState.roadPath;
    if (path.length < 4) return;

    // Find path indices adjacent to interesting tiles
    const candidates: { pathIdx: number; type: string }[] = [];
    const cardinals: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const poiTypes: Record<string, string> = {
      building: "🏪",
      park: "🌳",
      pond: "🎣",
      trees: "🌲",
      farm: "🌾",
      garden: "🌻",
      construction: "🏗️",
      cemetery: "🪦",
      school: "🏫",
      golf: "⛳",
    };
    const usedTiles = new Set<string>();

    for (let i = 2; i < path.length - 2; i++) {
      const node = path[i];
      for (const [dr, dc] of cardinals) {
        const nr = node.row + dr;
        const nc = node.col + dc;
        if (nr < 0 || nr > 2 || nc < 0 || nc > 2) continue;
        const tile = cubeState.faces[node.face][nr][nc];
        const tileKey = `${node.face}-${nr}-${nc}`;
        if (poiTypes[tile.type] && !usedTiles.has(tileKey)) {
          usedTiles.add(tileKey);
          candidates.push({ pathIdx: i, type: poiTypes[tile.type] });
        }
      }
    }

    if (candidates.length === 0) return;

    // Pick 2-5 random destinations, well-spaced along the path
    const count = Math.min(candidates.length, 2 + Math.floor(Math.random() * 4));
    candidates.sort((a, b) => a.pathIdx - b.pathIdx);

    // Minimum gap between destinations (at least 3 path nodes apart)
    const MIN_GAP = 3;

    // Reserve last candidate as final destination
    const lastCandidate = candidates[candidates.length - 1];

    // Greedily pick spaced-out candidates
    const picked: typeof candidates = [];
    const remaining = candidates.slice(0, -1);

    // Shuffle remaining for variety, then greedily select with gap enforcement
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    // Re-sort by pathIdx after shuffle for greedy forward pass
    remaining.sort((a, b) => a.pathIdx - b.pathIdx);

    let lastPickedIdx = -Infinity;
    for (const c of remaining) {
      if (picked.length >= count - 1) break;
      if (c.pathIdx - lastPickedIdx >= MIN_GAP &&
          lastCandidate.pathIdx - c.pathIdx >= MIN_GAP) {
        picked.push(c);
        lastPickedIdx = c.pathIdx;
      }
    }

    this.destinations = picked.map(d => ({ ...d, visited: false }));
    this.destinations.push({ ...lastCandidate, visited: false });
    this.destinations.sort((a, b) => a.pathIdx - b.pathIdx);
  }

  reset(): void {
    this.pathIndex = 0;
    this.progress = 0;
    this.direction = 1;
    this.crashed = false;
    this.laps = 0;
    this.pauseTimer = 0;
    this.stopSignTimer = 0;
    this.decelerating = false;
    this.currentSpeed = this.speed;
    this.braking = false;
    this.allDestinationsVisited = false;
    this.currentDestinationIdx = -1;
    this.destinationPauseTimer = 0;
  }
}

function getFaceTransform(face: FaceId): { euler: THREE.Euler; offset: THREE.Vector3; normal: THREE.Vector3 } {
  switch (face) {
    case "top":
      return { euler: new THREE.Euler(0, 0, 0), offset: new THREE.Vector3(0, HALF, 0), normal: new THREE.Vector3(0, 1, 0) };
    case "bottom":
      return { euler: new THREE.Euler(Math.PI, 0, 0), offset: new THREE.Vector3(0, -HALF, 0), normal: new THREE.Vector3(0, -1, 0) };
    case "front":
      return { euler: new THREE.Euler(Math.PI / 2, 0, 0), offset: new THREE.Vector3(0, 0, HALF), normal: new THREE.Vector3(0, 0, 1) };
    case "back":
      return { euler: new THREE.Euler(-Math.PI / 2, 0, 0), offset: new THREE.Vector3(0, 0, -HALF), normal: new THREE.Vector3(0, 0, -1) };
    case "right":
      return { euler: new THREE.Euler(0, 0, -Math.PI / 2), offset: new THREE.Vector3(HALF, 0, 0), normal: new THREE.Vector3(1, 0, 0) };
    case "left":
      return { euler: new THREE.Euler(0, 0, Math.PI / 2), offset: new THREE.Vector3(-HALF, 0, 0), normal: new THREE.Vector3(-1, 0, 0) };
  }
}

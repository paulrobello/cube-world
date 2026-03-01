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

  // Path following
  private pathIndex = 0;
  private progress = 0; // 0-1 between current and next path node
  private speed = 1.0; // path nodes per second
  private direction = 1; // 1 = forward, -1 = backward along path

  constructor() {
    this.mesh = this.buildCar();
    this.mesh.scale.setScalar(1.3);
  }

  private buildCar(): THREE.Group {
    const car = new THREE.Group();

    // Body
    const bodyGeo = new THREE.BoxGeometry(0.25, 0.12, 0.4);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2266aa });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.1;
    car.add(body);

    // Cabin
    const cabinGeo = new THREE.BoxGeometry(0.2, 0.1, 0.22);
    const cabinMat = new THREE.MeshLambertMaterial({ color: 0x88bbee });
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

    // Headlights
    const lightGeo = new THREE.SphereGeometry(0.025, 6, 6);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    for (const x of [-0.08, 0.08]) {
      const light = new THREE.Mesh(lightGeo, lightMat);
      light.position.set(x, 0.1, 0.21);
      car.add(light);
    }

    return car;
  }

  /** Update car each frame */
  update(dt: number, cubeState: CubeState): void {
    if (this.crashed) return;

    const path = cubeState.roadPath;
    if (path.length < 2) {
      this.crashed = true;
      return;
    }

    // Advance along path
    this.progress += dt * this.speed;

    while (this.progress >= 1) {
      this.progress -= 1;
      this.pathIndex += this.direction;

      // Bounce at ends
      if (this.pathIndex >= path.length - 1) {
        this.pathIndex = path.length - 2;
        this.direction = -1;
      } else if (this.pathIndex <= 0) {
        this.pathIndex = 1;
        this.direction = 1;
      }
    }

    const currIdx = this.pathIndex;
    const nextIdx = Math.max(0, Math.min(path.length - 1, this.pathIndex + this.direction));

    const currNode = path[currIdx];
    const nextNode = path[nextIdx];
    const currPos = this.nodeToWorldPos(currNode);
    const nextPos = this.nodeToWorldPos(nextNode);

    // Interpolate position
    const targetPos = currPos.clone().lerp(nextPos, this.progress);

    // Add hover offset along face normal
    const currentFace = this.progress < 0.5 ? currNode.face : nextNode.face;
    const faceNormal = getFaceNormal(currentFace);
    targetPos.add(faceNormal.clone().multiplyScalar(0.15));

    this.mesh.position.copy(targetPos);

    // Orientation: align car's local Y to face normal (flat on face)
    const baseQuat = new THREE.Quaternion();
    baseQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceNormal);

    // Then rotate on the face plane to point in move direction
    const moveDir = nextPos.clone().sub(currPos);
    if (moveDir.lengthSq() > 0.001) {
      const forward = moveDir.normalize();
      // Project forward onto face plane
      forward.sub(faceNormal.clone().multiplyScalar(forward.dot(faceNormal))).normalize();

      if (forward.lengthSq() > 0.001) {
        // Find the angle on the face plane between default forward and actual forward
        // Default forward after baseQuat: the car's local +Z maps to world via baseQuat
        const defaultForward = new THREE.Vector3(0, 0, 1).applyQuaternion(baseQuat);
        const defaultRight = new THREE.Vector3(1, 0, 0).applyQuaternion(baseQuat);

        const cosA = defaultForward.dot(forward);
        const sinA = defaultRight.dot(forward);
        const angle = Math.atan2(sinA, cosA);

        const yawQuat = new THREE.Quaternion().setFromAxisAngle(faceNormal, angle);
        const targetQuat = yawQuat.multiply(baseQuat);
        this.mesh.quaternion.slerp(targetQuat, 0.3);
      }
    } else {
      this.mesh.quaternion.slerp(baseQuat, 0.3);
    }
  }

  /** Convert a path node to world position on cube surface */
  private nodeToWorldPos(node: PathNode): THREE.Vector3 {
    // Tile position in face-local XZ plane (same as cubeRenderer)
    const localX = (node.col - 1) * TILE_SIZE;
    const localZ = (node.row - 1) * TILE_SIZE;
    const localPos = new THREE.Vector3(localX, 0, localZ);

    // Apply same face transform as cubeRenderer
    const faceNormal = getFaceNormal(node.face);
    const faceQuat = new THREE.Quaternion();
    faceQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceNormal);

    localPos.applyQuaternion(faceQuat);
    localPos.add(faceNormal.clone().multiplyScalar(HALF));

    return localPos;
  }

  getWorldPosition(): THREE.Vector3 {
    return this.mesh.position.clone();
  }

  reset(): void {
    this.pathIndex = 0;
    this.progress = 0;
    this.direction = 1;
    this.crashed = false;
  }
}

function getFaceNormal(face: FaceId): THREE.Vector3 {
  switch (face) {
    case "top": return new THREE.Vector3(0, 1, 0);
    case "bottom": return new THREE.Vector3(0, -1, 0);
    case "front": return new THREE.Vector3(0, 0, 1);
    case "back": return new THREE.Vector3(0, 0, -1);
    case "right": return new THREE.Vector3(1, 0, 0);
    case "left": return new THREE.Vector3(-1, 0, 0);
  }
}

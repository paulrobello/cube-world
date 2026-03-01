import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { PathNode } from "./roadGenerator";

const TILE_SIZE = 1;
const HALF = 1.5;

/** Car that drives smoothly along the road path on the cube surface */
export class Car {
  mesh: THREE.Group;
  crashed = false; // unused for now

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

  /** Update car each frame — smooth interpolation along path */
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

    // Interpolate between current and next node
    const currIdx = this.pathIndex;
    const nextIdx = this.pathIndex + this.direction;
    const safeNext = Math.max(0, Math.min(path.length - 1, nextIdx));

    const currNode = path[currIdx];
    const nextNode = path[safeNext];
    const currPos = this.nodeToWorldPos(currNode);
    const nextPos = this.nodeToWorldPos(nextNode);

    // If same face: simple lerp (stays on face naturally)
    // If different face: lerp but snap to cube surface
    let targetPos: THREE.Vector3;

    if (currNode.face === nextNode.face) {
      targetPos = currPos.clone().lerp(nextPos, this.progress);
    } else {
      // Cross-face: slerp to arc around the edge
      const r = HALF;
      const a = currPos.clone().normalize();
      const b = nextPos.clone().normalize();
      // Slerp on unit sphere then scale to cube distance
      const omega = Math.acos(Math.min(1, a.dot(b)));
      if (omega > 0.001) {
        const sinO = Math.sin(omega);
        targetPos = a
          .multiplyScalar(Math.sin((1 - this.progress) * omega) / sinO)
          .add(b.multiplyScalar(Math.sin(this.progress * omega) / sinO))
          .multiplyScalar(r);
      } else {
        targetPos = currPos.clone().lerp(nextPos, this.progress);
      }
    }

    // The outward normal is the face offset direction
    const currentFace = this.progress < 0.5 ? currNode.face : nextNode.face;
    const up = getFaceOffset(currentFace).normalize();

    // Hover above surface
    targetPos.add(up.clone().multiplyScalar(0.45));

    this.mesh.position.copy(targetPos);

    // Orientation: start with the face quaternion (puts car flat on face)
    const faceQuat = getFaceQuaternion(currentFace);

    // Then rotate on the face plane to point in move direction
    const moveDir = nextPos.clone().sub(currPos);
    if (moveDir.lengthSq() > 0.001) {
      const forward = moveDir.normalize();
      // Project forward onto the face plane (remove up component)
      forward.sub(up.clone().multiplyScalar(forward.dot(up))).normalize();

      if (forward.lengthSq() > 0.001) {
        const right = new THREE.Vector3().crossVectors(forward, up).normalize();
        const correctedForward = new THREE.Vector3().crossVectors(up, right).normalize();

        const rotMatrix = new THREE.Matrix4().makeBasis(right, up, correctedForward);
        const targetQuat = new THREE.Quaternion().setFromRotationMatrix(rotMatrix);
        this.mesh.quaternion.slerp(targetQuat, 0.3);
      }
    } else {
      // Not moving — just align to face
      this.mesh.quaternion.slerp(faceQuat, 0.3);
    }
  }

  /** Convert a path node to world position on cube surface */
  private nodeToWorldPos(node: PathNode): THREE.Vector3 {
    const localX = (node.col - 1) * TILE_SIZE;
    const localZ = (node.row - 1) * TILE_SIZE;
    const pos = new THREE.Vector3(localX, 0, localZ);

    const faceQuat = getFaceQuaternion(node.face);
    pos.applyQuaternion(faceQuat);
    pos.add(getFaceOffset(node.face));

    return pos;
  }

  /** Get approximate world position for camera tracking */
  getWorldPosition(): THREE.Vector3 {
    return this.mesh.position.clone();
  }

  /** Reset car to start of path */
  reset(): void {
    this.pathIndex = 0;
    this.progress = 0;
    this.direction = 1;
    this.crashed = false;
  }
}

function getFaceQuaternion(face: FaceId): THREE.Quaternion {
  const q = new THREE.Quaternion();
  switch (face) {
    case "top":
      break;
    case "bottom":
      q.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
      break;
    case "front":
      q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      break;
    case "back":
      q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
      break;
    case "right":
      q.setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2));
      break;
    case "left":
      q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
      break;
  }
  return q;
}

function getFaceOffset(face: FaceId): THREE.Vector3 {
  switch (face) {
    case "top":
      return new THREE.Vector3(0, HALF, 0);
    case "bottom":
      return new THREE.Vector3(0, -HALF, 0);
    case "front":
      return new THREE.Vector3(0, 0, HALF);
    case "back":
      return new THREE.Vector3(0, 0, -HALF);
    case "right":
      return new THREE.Vector3(HALF, 0, 0);
    case "left":
      return new THREE.Vector3(-HALF, 0, 0);
  }
}

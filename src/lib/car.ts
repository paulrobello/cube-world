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

  // Path following
  private pathIndex = 0;
  private progress = 0;
  private speed = 1.0;
  private direction = 1;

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

      // Bounce at ends (each bounce = half lap, 2 bounces = 1 lap)
      if (this.pathIndex >= path.length - 1) {
        this.pathIndex = path.length - 2;
        this.direction = -1;
        this.laps += 0.5;
      } else if (this.pathIndex <= 0) {
        this.pathIndex = 1;
        this.direction = 1;
        this.laps += 0.5;
      }
    }

    const currIdx = this.pathIndex;
    const nextIdx = Math.max(0, Math.min(path.length - 1, this.pathIndex + this.direction));

    const currNode = path[currIdx];
    const nextNode = path[nextIdx];
    const currPos = this.nodeToWorldPos(currNode);
    const nextPos = this.nodeToWorldPos(nextNode);

    // Interpolate position
    let targetPos: THREE.Vector3;
    if (currNode.face === nextNode.face) {
      // Same face: simple lerp (stays on face surface)
      targetPos = currPos.clone().lerp(nextPos, this.progress);
    } else {
      // Cross-face: arc around the cube edge using spherical interpolation
      // Normalize to unit sphere, slerp, then scale back to cube distance
      const r = currPos.length();
      const a = currPos.clone().normalize();
      const b = nextPos.clone().normalize();
      const omega = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
      if (omega > 0.001) {
        const sinO = Math.sin(omega);
        targetPos = a
          .multiplyScalar(Math.sin((1 - this.progress) * omega) / sinO)
          .add(b.clone().multiplyScalar(Math.sin(this.progress * omega) / sinO))
          .multiplyScalar(r);
      } else {
        targetPos = currPos.clone().lerp(nextPos, this.progress);
      }
    }

    // Hover offset along face normal
    const currentFace = this.progress < 0.5 ? currNode.face : nextNode.face;
    const { normal: faceNormal, euler: faceEuler } = getFaceTransform(currentFace);
    targetPos.add(faceNormal.clone().multiplyScalar(0.15));

    this.mesh.position.copy(targetPos);

    // Orientation: align car's Y to face normal (car right-side-up on every face)
    const baseQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), faceNormal
    );

    // Then yaw on the face plane to point in move direction
    const moveDir = nextPos.clone().sub(currPos);
    if (moveDir.lengthSq() > 0.001) {
      const forward = moveDir.normalize();
      // Project forward onto face plane
      forward.sub(faceNormal.clone().multiplyScalar(forward.dot(faceNormal))).normalize();

      if (forward.lengthSq() > 0.001) {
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

  /** Convert a path node to world position on cube surface.
   *  Uses the EXACT same transforms as cubeRenderer.rebuild() */
  private nodeToWorldPos(node: PathNode): THREE.Vector3 {
    const localX = (node.col - 1) * TILE_SIZE;
    const localZ = (node.row - 1) * TILE_SIZE;
    const localPos = new THREE.Vector3(localX, 0, localZ);

    // Apply the exact same rotation + translation as cubeRenderer
    const { euler, offset } = getFaceTransform(node.face);
    localPos.applyEuler(euler);
    localPos.add(offset);

    return localPos;
  }

  getWorldPosition(): THREE.Vector3 {
    return this.mesh.position.clone();
  }

  /** Expose face euler for debug */
  getFaceEuler(face: FaceId): THREE.Euler {
    return getFaceTransform(face).euler;
  }

  reset(): void {
    this.pathIndex = 0;
    this.progress = 0;
    this.direction = 1;
    this.crashed = false;
    this.laps = 0;
  }
}

/** Exact same transforms as cubeRenderer.rebuild() */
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

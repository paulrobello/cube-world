import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId, getTileConnections, Dir } from "./types";

const TILE_SIZE = 1;
const HALF = 1.5; // half of 3 tiles

/** Car that drives along roads on the cube surface */
export class Car {
  mesh: THREE.Group;
  // Current position on cube
  face: FaceId = "front";
  row = 1;
  col = 1;
  heading: Dir = "north";
  // Animation
  private progress = 0;
  private speed = 0.8; // tiles per second
  private targetPos = new THREE.Vector3();
  private startPos = new THREE.Vector3();
  crashed = false;

  constructor() {
    this.mesh = this.buildCar();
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

  /** Update car position each frame */
  update(dt: number, cubeState: CubeState): void {
    if (this.crashed) return;

    this.progress += dt * this.speed;

    if (this.progress >= 1) {
      this.progress = 0;
      // Move to next tile
      if (!this.advance(cubeState)) {
        this.crashed = true;
        return;
      }
    }

    // Update 3D position
    this.updateWorldPosition();
  }

  private advance(state: CubeState): boolean {
    const tile = state.faces[this.face][this.row][this.col];
    const connections = getTileConnections(tile);

    // Find exit direction (opposite of where we entered)
    const exitDirs = connections.filter((d) => d !== oppositeDir(this.heading));

    if (exitDirs.length === 0) {
      // Dead end — try any connection
      if (connections.length > 0) {
        this.heading = connections[0];
      } else {
        return false; // No road — crash
      }
    } else {
      // Pick a random valid exit
      this.heading = exitDirs[Math.floor(Math.random() * exitDirs.length)];
    }

    // Move in heading direction
    const { face, row, col } = this.getNextTile();
    const nextTile = state.faces[face]?.[row]?.[col];
    if (!nextTile || !nextTile.type.startsWith("road")) {
      return false; // Crash — went off road
    }

    this.face = face;
    this.row = row;
    this.col = col;
    this.heading = this.getEntryDir(face);
    return true;
  }

  private getNextTile(): { face: FaceId; row: number; col: number } {
    let { row, col, face } = this;

    switch (this.heading) {
      case "north":
        row--;
        break;
      case "south":
        row++;
        break;
      case "east":
        col++;
        break;
      case "west":
        col--;
        break;
    }

    // Handle wrapping to adjacent face
    if (row < 0 || row > 2 || col < 0 || col > 2) {
      return this.wrapToAdjacentFace(face, row, col);
    }

    return { face, row, col };
  }

  private wrapToAdjacentFace(
    face: FaceId,
    row: number,
    col: number
  ): { face: FaceId; row: number; col: number } {
    // Simplified wrapping — wraps to adjacent cube face
    const adjacency: Record<FaceId, Record<Dir, { face: FaceId; transform: (r: number, c: number) => [number, number] }>> = {
      front: {
        north: { face: "top", transform: (_, c) => [2, c] },
        south: { face: "bottom", transform: (_, c) => [0, c] },
        east: { face: "right", transform: (r, _) => [r, 0] },
        west: { face: "left", transform: (r, _) => [r, 2] },
      },
      back: {
        north: { face: "top", transform: (_, c) => [0, 2 - c] },
        south: { face: "bottom", transform: (_, c) => [2, 2 - c] },
        east: { face: "left", transform: (r, _) => [r, 0] },
        west: { face: "right", transform: (r, _) => [r, 2] },
      },
      top: {
        north: { face: "back", transform: (_, c) => [0, 2 - c] },
        south: { face: "front", transform: (_, c) => [0, c] },
        east: { face: "right", transform: (_, c) => [0, c] },
        west: { face: "left", transform: (_, c) => [0, 2 - c] },
      },
      bottom: {
        north: { face: "front", transform: (_, c) => [2, c] },
        south: { face: "back", transform: (_, c) => [2, 2 - c] },
        east: { face: "right", transform: (_, c) => [2, c] },
        west: { face: "left", transform: (_, c) => [2, 2 - c] },
      },
      right: {
        north: { face: "top", transform: (_, c) => [2 - c, 2] },
        south: { face: "bottom", transform: (_, c) => [c, 2] },
        east: { face: "back", transform: (r, _) => [r, 0] },
        west: { face: "front", transform: (r, _) => [r, 2] },
      },
      left: {
        north: { face: "top", transform: (_, c) => [c, 0] },
        south: { face: "bottom", transform: (_, c) => [2 - c, 0] },
        east: { face: "front", transform: (r, _) => [r, 0] },
        west: { face: "back", transform: (r, _) => [r, 2] },
      },
    };

    const clampedRow = Math.max(0, Math.min(2, row));
    const clampedCol = Math.max(0, Math.min(2, col));

    const adj = adjacency[face]?.[this.heading];
    if (!adj) return { face, row: 1, col: 1 };

    const [newRow, newCol] = adj.transform(clampedRow, clampedCol);
    return { face: adj.face, row: newRow, col: newCol };
  }

  private getEntryDir(_newFace: FaceId): Dir {
    // Entry direction is opposite of heading (we entered from the opposite side)
    return oppositeDir(this.heading);
  }

  /** Get the world position the car should be at */
  getWorldPosition(): THREE.Vector3 {
    const localX = (this.col - 1) * TILE_SIZE;
    const localZ = (this.row - 1) * TILE_SIZE;

    // Start at tile position on the flat face (Y=0 is surface)
    const pos = new THREE.Vector3(localX, 0, localZ);

    // Apply face rotation then offset (same as renderer)
    const faceQuat = getFaceQuaternion(this.face);
    pos.applyQuaternion(faceQuat);
    pos.add(getFaceOffset(this.face));

    // Push car outward along face normal so it sits ON the surface
    const normal = getFaceOffset(this.face).normalize();
    pos.add(normal.multiplyScalar(0.12));

    return pos;
  }

  /** Get the world quaternion the car should have */
  getWorldQuaternion(): THREE.Quaternion {
    const faceQuat = getFaceQuaternion(this.face);
    const headingAngle = dirToAngle(this.heading);
    const headingQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, headingAngle, 0)
    );
    return faceQuat.clone().multiply(headingQuat);
  }

  /** Convert face/row/col to world position on cube surface */
  updateWorldPosition(): void {
    const targetPos = this.getWorldPosition();
    const targetQuat = this.getWorldQuaternion();

    this.mesh.position.lerp(targetPos, 0.2);
    this.mesh.quaternion.slerp(targetQuat, 0.2);
  }

  /** Reset car to starting position */
  reset(): void {
    this.face = "front";
    this.row = 1;
    this.col = 1;
    this.heading = "north";
    this.progress = 0;
    this.crashed = false;
    this.updateWorldPosition();
  }
}

function oppositeDir(d: Dir): Dir {
  switch (d) {
    case "north":
      return "south";
    case "south":
      return "north";
    case "east":
      return "west";
    case "west":
      return "east";
  }
}

function dirToAngle(d: Dir): number {
  switch (d) {
    case "north":
      return 0;
    case "east":
      return -Math.PI / 2;
    case "south":
      return Math.PI;
    case "west":
      return Math.PI / 2;
  }
}

/**
 * Must match cubeRenderer.ts face group rotations exactly.
 * Renderer builds tiles flat in XZ (Y up = outward normal),
 * then rotates the face group.
 */
function getFaceQuaternion(face: FaceId): THREE.Quaternion {
  const q = new THREE.Quaternion();
  switch (face) {
    case "top":
      // No rotation — Y already up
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

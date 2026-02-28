import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { buildTileMesh } from "./tileBuilder";

const TILE_SIZE = 1;
const HALF = 1.5;

export class CubeRenderer {
  group: THREE.Group;
  private faceGroups: THREE.Group[] = [];

  constructor() {
    this.group = new THREE.Group();
  }

  rebuild(state: CubeState): void {
    // Clear everything
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.faceGroups = [];

    // Wireframe cube
    const edgeGeo = new THREE.BoxGeometry(3, 3, 3);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x333333,
      transparent: true,
      opacity: 0.3,
    });
    this.group.add(
      new THREE.LineSegments(new THREE.EdgesGeometry(edgeGeo), edgeMat)
    );

    const faces: FaceId[] = [
      "front",
      "back",
      "top",
      "bottom",
      "left",
      "right",
    ];

    for (const faceId of faces) {
      const faceGroup = this.buildFace(state, faceId);
      this.faceGroups.push(faceGroup);
      this.group.add(faceGroup);
    }
  }

  private buildFace(state: CubeState, faceId: FaceId): THREE.Group {
    const grid = state.faces[faceId];
    const face = new THREE.Group();

    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const tile = grid[row][col];
        const tileMesh = buildTileMesh(tile);

        // Compute world position directly on the cube surface
        const localX = (col - 1) * TILE_SIZE;
        const localY = (row - 1) * TILE_SIZE;

        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();

        switch (faceId) {
          case "top":
            // Y+ face: tiles lie flat, normal up
            pos.set(localX, HALF, -localY);
            // No rotation needed
            break;
          case "bottom":
            // Y- face: tiles face down
            pos.set(localX, -HALF, localY);
            quat.setFromEuler(new THREE.Euler(Math.PI, 0, 0));
            break;
          case "front":
            // Z+ face
            pos.set(localX, -localY, HALF);
            quat.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
            break;
          case "back":
            // Z- face
            pos.set(-localX, -localY, -HALF);
            quat.setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.PI));
            break;
          case "right":
            // X+ face
            pos.set(HALF, -localY, -localX);
            quat.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
            // Need to also rotate around the new up to orient tiles
            const rq = new THREE.Quaternion().setFromEuler(
              new THREE.Euler(-Math.PI / 2, -Math.PI / 2, 0)
            );
            quat.copy(rq);
            break;
          case "left":
            // X- face
            pos.set(-HALF, -localY, localX);
            const lq = new THREE.Quaternion().setFromEuler(
              new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0)
            );
            quat.copy(lq);
            break;
        }

        tileMesh.position.copy(pos);
        tileMesh.quaternion.copy(quat);
        face.add(tileMesh);
      }
    }

    return face;
  }
}

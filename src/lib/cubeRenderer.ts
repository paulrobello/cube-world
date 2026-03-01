import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { buildTileMesh } from "./tileBuilder";

const TILE_SIZE = 1;
const HALF = 1.5;

/**
 * For each face:
 * 1. Build tiles flat in XZ plane (y=0 is surface)
 * 2. Put them all in a face group
 * 3. Rotate + translate the face group to sit on the cube
 */
export class CubeRenderer {
  group: THREE.Group;

  constructor() {
    this.group = new THREE.Group();
  }

  rebuild(state: CubeState): void {
    // Clear
    this.group.clear();

    // Solid dark core so gaps don't show sky
    const coreGeo = new THREE.BoxGeometry(2.98, 2.98, 2.98);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    this.group.add(new THREE.Mesh(coreGeo, coreMat));

    // Wireframe
    const edgeGeo = new THREE.BoxGeometry(3, 3, 3);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x444444 });
    this.group.add(
      new THREE.LineSegments(new THREE.EdgesGeometry(edgeGeo), edgeMat)
    );

    const faces: FaceId[] = [
      "top",
      "bottom",
      "front",
      "back",
      "right",
      "left",
    ];

    for (const faceId of faces) {
      const faceGroup = new THREE.Group();

      // Place all 9 tiles flat in XZ, centered at origin
      const grid = state.faces[faceId];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const tile = grid[row][col];
          const mesh = buildTileMesh(tile);
          mesh.position.set((col - 1) * TILE_SIZE, 0, (row - 1) * TILE_SIZE);
          faceGroup.add(mesh);

          // Debug: mark road tiles with a glowing marker (hidden)
          // if (tile.type.startsWith("road")) {
          //   const marker = new THREE.Mesh(
          //     new THREE.SphereGeometry(0.06, 6, 6),
          //     new THREE.MeshBasicMaterial({ color: 0x00ff00 })
          //   );
          //   marker.position.set((col - 1) * TILE_SIZE, 0.2, (row - 1) * TILE_SIZE);
          //   faceGroup.add(marker);
          // }
        }
      }

      // Debug: face indicator — colored sphere + initial letter in corner
      const faceColors: Record<FaceId, number> = {
        top: 0xff0000, bottom: 0x00ff00, front: 0x0000ff,
        back: 0xffff00, right: 0xff00ff, left: 0x00ffff,
      };
      const indicator = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 8, 8),
        new THREE.MeshBasicMaterial({ color: faceColors[faceId] })
      );
      indicator.position.set(-1.2, 0.15, -1.2); // top-left corner of face
      faceGroup.add(indicator);
      // Second smaller sphere offset to make a "pointer" showing face orientation
      const pointer = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.12, 6),
        new THREE.MeshBasicMaterial({ color: faceColors[faceId] })
      );
      pointer.position.set(-1.2, 0.15, -0.9); // points "south" in local space
      faceGroup.add(pointer);

      // Now rotate and position the face group to sit on the cube.
      // After building, tiles are in XZ with +Y as "up" (outward normal).
      // We need to:
      //   1. Rotate the group so +Y points outward for that face
      //   2. Translate along that outward direction by HALF
      switch (faceId) {
        case "top":
          // +Y already up, just translate
          faceGroup.position.set(0, HALF, 0);
          break;
        case "bottom":
          // Flip: +Y should point -Y (rotate 180° around X)
          faceGroup.rotation.set(Math.PI, 0, 0);
          faceGroup.position.set(0, -HALF, 0);
          break;
        case "front":
          // +Y should point +Z: rotate +90° around X
          faceGroup.rotation.set(Math.PI / 2, 0, 0);
          faceGroup.position.set(0, 0, HALF);
          break;
        case "back":
          // +Y should point -Z: rotate -90° around X
          faceGroup.rotation.set(-Math.PI / 2, 0, 0);
          faceGroup.position.set(0, 0, -HALF);
          break;
        case "right":
          // +Y should point +X: rotate +90° around Z
          faceGroup.rotation.set(0, 0, -Math.PI / 2);
          faceGroup.position.set(HALF, 0, 0);
          break;
        case "left":
          // +Y should point -X: rotate -90° around Z
          faceGroup.rotation.set(0, 0, Math.PI / 2);
          faceGroup.position.set(-HALF, 0, 0);
          break;
      }

      this.group.add(faceGroup);
    }
  }
}

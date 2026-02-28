import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { buildTileMesh } from "./tileBuilder";

const TILE_SIZE = 1;
const HALF = 1.5; // half of 3*TILE_SIZE

export class CubeRenderer {
  group: THREE.Group;
  private tileGroups: THREE.Group[] = [];

  constructor() {
    this.group = new THREE.Group();
  }

  /** Rebuild all tile meshes from state */
  rebuild(state: CubeState): void {
    // Remove old tiles
    for (const g of this.tileGroups) {
      this.group.remove(g);
    }
    this.tileGroups = [];

    // Add subtle wireframe cube for reference
    // Remove old edges first
    const oldEdges = this.group.getObjectByName("cubeEdges");
    if (oldEdges) this.group.remove(oldEdges);

    const edgeGeo = new THREE.BoxGeometry(3, 3, 3);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x333333,
      transparent: true,
      opacity: 0.3,
    });
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(edgeGeo),
      edgeMat
    );
    edges.name = "cubeEdges";
    this.group.add(edges);

    const faces: FaceId[] = [
      "front",
      "back",
      "top",
      "bottom",
      "left",
      "right",
    ];

    for (const faceId of faces) {
      const grid = state.faces[faceId];

      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const tile = grid[row][col];
          const tileMesh = buildTileMesh(tile);

          // Local position within the face: col goes right, row goes down
          const localX = (col - 1) * TILE_SIZE;
          const localZ = (row - 1) * TILE_SIZE;

          // Create a group for this tile on the face
          const tileGroup = new THREE.Group();

          // Position tile at its local offset on the face plane
          // Tiles are built lying flat (plane in XZ), so we position in XZ
          tileMesh.position.set(localX, 0, localZ);
          tileGroup.add(tileMesh);

          // Now transform the whole group to sit on the correct cube face
          // Each face: translate out by HALF along the face normal, then rotate
          switch (faceId) {
            case "front":
              // Front face: tiles face +Z
              tileGroup.position.set(0, 0, HALF);
              // No rotation needed — tiles already face up, we want them facing +Z
              tileGroup.rotation.set(Math.PI / 2, 0, 0);
              break;
            case "back":
              tileGroup.position.set(0, 0, -HALF);
              tileGroup.rotation.set(-Math.PI / 2, 0, Math.PI);
              break;
            case "top":
              tileGroup.position.set(0, HALF, 0);
              // Tiles already face up, perfect
              break;
            case "bottom":
              tileGroup.position.set(0, -HALF, 0);
              tileGroup.rotation.set(Math.PI, 0, 0);
              break;
            case "right":
              tileGroup.position.set(HALF, 0, 0);
              tileGroup.rotation.set(0, 0, -Math.PI / 2);
              break;
            case "left":
              tileGroup.position.set(-HALF, 0, 0);
              tileGroup.rotation.set(0, 0, Math.PI / 2);
              break;
          }

          this.tileGroups.push(tileGroup);
          this.group.add(tileGroup);
        }
      }
    }
  }
}

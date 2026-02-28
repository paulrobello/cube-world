import * as THREE from "three";
import { CubeState } from "./cubeState";
import { FaceId } from "./types";
import { buildTileMesh } from "./tileBuilder";

const CUBE_SIZE = 3; // 3x3 tiles per face
const TILE_SIZE = 1;
const HALF = (CUBE_SIZE * TILE_SIZE) / 2;

/** Face placement: position offset and rotation to place tiles on cube faces */
const FACE_CONFIG: Record<
  FaceId,
  { position: THREE.Vector3; rotation: THREE.Euler }
> = {
  front: {
    position: new THREE.Vector3(0, 0, HALF),
    rotation: new THREE.Euler(0, 0, 0),
  },
  back: {
    position: new THREE.Vector3(0, 0, -HALF),
    rotation: new THREE.Euler(0, Math.PI, 0),
  },
  top: {
    position: new THREE.Vector3(0, HALF, 0),
    rotation: new THREE.Euler(-Math.PI / 2, 0, 0),
  },
  bottom: {
    position: new THREE.Vector3(0, -HALF, 0),
    rotation: new THREE.Euler(Math.PI / 2, 0, 0),
  },
  right: {
    position: new THREE.Vector3(HALF, 0, 0),
    rotation: new THREE.Euler(0, Math.PI / 2, 0),
  },
  left: {
    position: new THREE.Vector3(-HALF, 0, 0),
    rotation: new THREE.Euler(0, -Math.PI / 2, 0),
  },
};

export class CubeRenderer {
  group: THREE.Group;
  private tileGroups: Map<string, THREE.Group> = new Map();

  constructor() {
    this.group = new THREE.Group();
    // Add subtle wireframe cube for edges
    const edgeGeo = new THREE.BoxGeometry(
      CUBE_SIZE * TILE_SIZE,
      CUBE_SIZE * TILE_SIZE,
      CUBE_SIZE * TILE_SIZE
    );
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x333333 });
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(edgeGeo),
      edgeMat
    );
    this.group.add(edges);
  }

  /** Rebuild all tile meshes from state */
  rebuild(state: CubeState): void {
    // Remove old tiles
    for (const [, g] of this.tileGroups) {
      this.group.remove(g);
    }
    this.tileGroups.clear();

    const faces: FaceId[] = [
      "front",
      "back",
      "top",
      "bottom",
      "left",
      "right",
    ];
    for (const faceId of faces) {
      const config = FACE_CONFIG[faceId];
      const grid = state.faces[faceId];

      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const tile = grid[row][col];
          const tileMesh = buildTileMesh(tile);

          // Position tile within the face
          const faceGroup = new THREE.Group();
          // Local offset: center of 3x3 grid
          const localX = (col - 1) * TILE_SIZE;
          const localZ = (row - 1) * TILE_SIZE;
          tileMesh.position.set(localX, 0, localZ);
          faceGroup.add(tileMesh);

          // Place face on cube
          faceGroup.position.copy(config.position);
          faceGroup.rotation.copy(config.rotation);

          const key = `${faceId}-${row}-${col}`;
          this.tileGroups.set(key, faceGroup);
          this.group.add(faceGroup);
        }
      }
    }
  }
}

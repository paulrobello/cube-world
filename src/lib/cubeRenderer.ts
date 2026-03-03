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
  debugLabels: THREE.Sprite[] = [];

  constructor() {
    this.group = new THREE.Group();
  }

  setDebugLabels(visible: boolean): void {
    for (const label of this.debugLabels) label.visible = visible;
  }

  rebuild(state: CubeState): void {
    // Clear
    this.group.clear();
    this.debugLabels = [];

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
      faceGroup.userData.faceId = faceId;

      const grid = state.faces[faceId];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const tile = grid[row][col];

          // Orient buildings/schools to face adjacent roads
          // Commercial front = -Z, House front = +Z, School front = +Z
          // roadAngle rotates content so front faces the road direction
          const frontFacing = ["building", "school"];
          if (frontFacing.includes(tile.type)) {
            const isRoad = (r: number, c: number) => {
              if (r < 0 || r > 2 || c < 0 || c > 2) return false;
              return grid[r][c].type.startsWith("road-");
            };
            // Grid directions → tile-local vectors:
            //   row-1 = -Z (north), row+1 = +Z (south)
            //   col+1 = +X (east),  col-1 = -X (west)
            // We want to rotate so front faces that direction.
            // Commercial front is -Z; to rotate -Z to target:
            //   -Z → -Z (north): angle = 0
            //   -Z → +Z (south): angle = π
            //   -Z → +X (east):  angle = -π/2
            //   -Z → -X (west):  angle = π/2
            const rN = isRoad(row - 1, col), rS = isRoad(row + 1, col);
            const rE = isRoad(row, col + 1), rW = isRoad(row, col - 1);
            if (rN) tile.roadAngle = Math.PI;
            else if (rS) tile.roadAngle = 0;
            else if (rE) tile.roadAngle = Math.PI / 2;
            else if (rW) tile.roadAngle = -Math.PI / 2;
            // console.log(`[orient] ${faceId}[${row},${col}] N:${rN} S:${rS} E:${rE} W:${rW} → angle=${tile.roadAngle?.toFixed(2)}`);
          }

          const mesh = buildTileMesh(tile);
          mesh.position.set((col - 1) * TILE_SIZE, 0, (row - 1) * TILE_SIZE);
          faceGroup.add(mesh);

          // Debug label: face[row,col]
          const faceAbbr: Record<string, string> = { top: "T", bottom: "Bt", front: "F", back: "Bk", right: "R", left: "L" };
          const label = this.createTileLabel(`${faceAbbr[faceId]}[${row},${col}]`);
          label.position.set((col - 1) * TILE_SIZE, 0.15, (row - 1) * TILE_SIZE);
          label.visible = false;
          faceGroup.add(label);
          this.debugLabels.push(label);
        }
      }

      switch (faceId) {
        case "top":
          faceGroup.position.set(0, HALF, 0);
          break;
        case "bottom":
          faceGroup.rotation.set(Math.PI, 0, 0);
          faceGroup.position.set(0, -HALF, 0);
          break;
        case "front":
          faceGroup.rotation.set(Math.PI / 2, 0, 0);
          faceGroup.position.set(0, 0, HALF);
          break;
        case "back":
          faceGroup.rotation.set(-Math.PI / 2, 0, 0);
          faceGroup.position.set(0, 0, -HALF);
          break;
        case "right":
          faceGroup.rotation.set(0, 0, -Math.PI / 2);
          faceGroup.position.set(HALF, 0, 0);
          break;
        case "left":
          faceGroup.rotation.set(0, 0, Math.PI / 2);
          faceGroup.position.set(-HALF, 0, 0);
          break;
      }

      this.group.add(faceGroup);
    }
  }

  /**
   * Collect world positions of tagged objects after rebuild.
   * Must call after rebuild and after the group is added to scene.
   */
  collectPositions(): {
    chimneys: THREE.Vector3[];
    trees: THREE.Vector3[];
    intersections: { pos: THREE.Vector3; normal: THREE.Vector3 }[];
    stopSigns: { pos: THREE.Vector3; normal: THREE.Vector3 }[];
    nonRoadTiles: { pos: THREE.Vector3; normal: THREE.Vector3 }[];
  } {
    const chimneys: THREE.Vector3[] = [];
    const trees: THREE.Vector3[] = [];
    const intersections: { pos: THREE.Vector3; normal: THREE.Vector3 }[] = [];
    const stopSigns: { pos: THREE.Vector3; normal: THREE.Vector3 }[] = [];
    const nonRoadTiles: { pos: THREE.Vector3; normal: THREE.Vector3 }[] = [];

    this.group.updateMatrixWorld(true);

    for (const child of this.group.children) {
      if (!child.userData.faceId) continue;
      const faceGroup = child as THREE.Group;
      const faceNormal = new THREE.Vector3(0, 1, 0)
        .applyQuaternion(faceGroup.quaternion)
        .normalize();

      for (const tileObj of faceGroup.children) {
        const tileType = tileObj.userData.tileType as string | undefined;
        if (!tileType) continue;

        const tileWorldPos = new THREE.Vector3();
        tileObj.getWorldPosition(tileWorldPos);

        // Intersections (4-way only for traffic lights)
        if (tileType === "road-cross") {
          intersections.push({ pos: tileWorldPos, normal: faceNormal });
        }

        // Stop signs at T-junctions
        if (tileType === "road-tee") {
          stopSigns.push({ pos: tileWorldPos, normal: faceNormal });
        }

        // Non-road tiles (exclude ponds — no walking on water!)
        if (!tileType.startsWith("road-") && tileType !== "pond") {
          nonRoadTiles.push({ pos: tileWorldPos, normal: faceNormal });
        }

        // Traverse for chimneys and trees
        tileObj.traverse((obj: THREE.Object3D) => {
          if (obj.userData.isChimney) {
            const p = new THREE.Vector3();
            obj.getWorldPosition(p);
            // Offset slightly along face normal for smoke spawn
            p.add(faceNormal.clone().multiplyScalar(0.04));
            chimneys.push(p);
          }
          if (obj.userData.isDeciduousTree) {
            const p = new THREE.Vector3();
            obj.getWorldPosition(p);
            trees.push(p);
          }
        });
      }
    }

    return { chimneys, trees, intersections, stopSigns, nonRoadTiles };
  }

  private createTileLabel(text: string): THREE.Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 64, 32);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.4, 0.2, 1);
    return sprite;
  }
}

/**
 * Animate a scramble sequence on the cube group.
 * Returns a promise that resolves when the animation is complete.
 * The caller should not rebuild or modify the group during the animation.
 */
export function animateScramble(group: THREE.Group): Promise<void> {
  return new Promise((resolve) => {
    const moves = 5;
    const axes = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
    ];

    let currentMove = 0;
    let progress = 0;
    const duration = 0.18; // seconds per move
    let startQuat = group.quaternion.clone();
    let endQuat = new THREE.Quaternion();

    function nextMove() {
      if (currentMove >= moves) {
        group.quaternion.identity();
        resolve();
        return;
      }
      const axis = axes[Math.floor(Math.random() * 3)];
      const dir = Math.random() > 0.5 ? 1 : -1;
      startQuat = group.quaternion.clone();
      const rot = new THREE.Quaternion().setFromAxisAngle(
        axis,
        (dir * Math.PI) / 2
      );
      endQuat = rot.multiply(startQuat.clone());
      progress = 0;
      currentMove++;
    }

    nextMove();

    let lastTime = performance.now();
    function tick() {
      const now = performance.now();
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      progress += dt / duration;
      if (progress >= 1) {
        group.quaternion.copy(endQuat);
        nextMove();
        if (currentMove > moves) return; // resolved in nextMove
      } else {
        // Smooth ease in-out
        const t = progress * progress * (3 - 2 * progress);
        group.quaternion.slerpQuaternions(startQuat, endQuat, t);
      }
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  });
}

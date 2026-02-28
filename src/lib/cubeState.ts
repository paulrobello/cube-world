import { FaceId, FaceGrid, Tile, TileType } from "./types";

/** The state of the entire cube: 6 faces, each with a 3x3 grid */
export class CubeState {
  faces: Record<FaceId, FaceGrid>;

  constructor() {
    this.faces = {
      top: this.generateFace(true),
      bottom: this.generateFace(true),
      front: this.generateFace(true),
      back: this.generateFace(true),
      left: this.generateFace(true),
      right: this.generateFace(true),
    };
    // Ensure initial valid path
    this.ensureConnectedRoad();
  }

  private generateFace(withRoads: boolean): FaceGrid {
    const grid: FaceGrid = [];
    const roadTypes: TileType[] = [
      "road-straight",
      "road-turn",
      "road-cross",
      "road-tee",
    ];
    const sceneryTypes: TileType[] = ["grass", "trees", "building", "pond"];

    for (let row = 0; row < 3; row++) {
      grid[row] = [];
      for (let col = 0; col < 3; col++) {
        if (withRoads && Math.random() < 0.6) {
          const type = roadTypes[Math.floor(Math.random() * roadTypes.length)];
          const rotation = Math.floor(Math.random() * 4) * 90;
          grid[row][col] = { type, rotation };
        } else {
          const type =
            sceneryTypes[Math.floor(Math.random() * sceneryTypes.length)];
          grid[row][col] = { type, rotation: 0 };
        }
      }
    }
    return grid;
  }

  /** Rotate a row or column (like a Rubik's cube slice) */
  rotateSlice(
    axis: "x" | "y" | "z",
    index: number,
    direction: 1 | -1
  ): void {
    // For simplicity, rotate an entire face if index is 0 or 2
    // This modifies the face grids to simulate Rubik's rotation
    if (axis === "y") {
      this.rotateYSlice(index, direction);
    } else if (axis === "x") {
      this.rotateXSlice(index, direction);
    } else {
      this.rotateZSlice(index, direction);
    }
  }

  private rotateYSlice(row: number, dir: 1 | -1): void {
    const { front, right, back, left } = this.faces;
    const r = row;
    if (dir === 1) {
      const tmp = [...front[r]];
      front[r] = [...right[r]];
      right[r] = [...back[r]];
      back[r] = [...left[r]];
      left[r] = tmp;
    } else {
      const tmp = [...front[r]];
      front[r] = [...left[r]];
      left[r] = [...back[r]];
      back[r] = [...right[r]];
      right[r] = tmp;
    }
    if (row === 0) this.rotateFaceGrid("top", dir);
    if (row === 2) this.rotateFaceGrid("bottom", -dir as 1 | -1);
  }

  private rotateXSlice(col: number, dir: 1 | -1): void {
    const { front, top, back, bottom } = this.faces;
    const c = col;
    if (dir === 1) {
      for (let i = 0; i < 3; i++) {
        const tmp = front[i][c];
        front[i][c] = bottom[i][c];
        bottom[i][c] = back[2 - i][2 - c];
        back[2 - i][2 - c] = top[i][c];
        top[i][c] = tmp;
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const tmp = front[i][c];
        front[i][c] = top[i][c];
        top[i][c] = back[2 - i][2 - c];
        back[2 - i][2 - c] = bottom[i][c];
        bottom[i][c] = tmp;
      }
    }
    if (col === 0) this.rotateFaceGrid("left", dir);
    if (col === 2) this.rotateFaceGrid("right", -dir as 1 | -1);
  }

  private rotateZSlice(depth: number, dir: 1 | -1): void {
    const { top, right, bottom, left } = this.faces;
    const d = depth;
    if (dir === 1) {
      for (let i = 0; i < 3; i++) {
        const tmp = top[2 - d][i];
        top[2 - d][i] = left[2 - i][2 - d];
        left[2 - i][2 - d] = bottom[d][2 - i];
        bottom[d][2 - i] = right[i][d];
        right[i][d] = tmp;
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const tmp = top[2 - d][i];
        top[2 - d][i] = right[i][d];
        right[i][d] = bottom[d][2 - i];
        bottom[d][2 - i] = left[2 - i][2 - d];
        left[2 - i][2 - d] = tmp;
      }
    }
    if (depth === 0) this.rotateFaceGrid("front", dir);
    if (depth === 2) this.rotateFaceGrid("back", -dir as 1 | -1);
  }

  private rotateFaceGrid(face: FaceId, dir: 1 | -1): void {
    const g = this.faces[face];
    const n: FaceGrid = [
      [g[0][0], g[0][1], g[0][2]],
      [g[1][0], g[1][1], g[1][2]],
      [g[2][0], g[2][1], g[2][2]],
    ];
    if (dir === 1) {
      // CW
      this.faces[face] = [
        [n[2][0], n[1][0], n[0][0]],
        [n[2][1], n[1][1], n[0][1]],
        [n[2][2], n[1][2], n[0][2]],
      ];
    } else {
      // CCW
      this.faces[face] = [
        [n[0][2], n[1][2], n[2][2]],
        [n[0][1], n[1][1], n[2][1]],
        [n[0][0], n[1][0], n[2][0]],
      ];
    }
    // Also rotate the tile orientations
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const tile = this.faces[face][r][c];
        if (tile.type.startsWith("road")) {
          tile.rotation = (tile.rotation + dir * 90 + 360) % 360;
        }
      }
    }
  }

  /** Scramble the cube (random rotations) */
  scramble(moves = 20): void {
    const axes: ("x" | "y" | "z")[] = ["x", "y", "z"];
    for (let i = 0; i < moves; i++) {
      const axis = axes[Math.floor(Math.random() * 3)];
      const index = Math.floor(Math.random() * 3);
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.rotateSlice(axis, index, dir as 1 | -1);
    }
  }

  /** Basic check: ensure at least some connected road exists */
  private ensureConnectedRoad(): void {
    // Make the center tile of front face a crossroad for a guaranteed start
    this.faces.front[1][1] = { type: "road-cross", rotation: 0 };
    this.faces.top[1][1] = { type: "road-cross", rotation: 0 };
    this.faces.right[1][1] = { type: "road-cross", rotation: 0 };
    this.faces.left[1][1] = { type: "road-cross", rotation: 0 };
    this.faces.back[1][1] = { type: "road-cross", rotation: 0 };
    this.faces.bottom[1][1] = { type: "road-cross", rotation: 0 };
  }
}

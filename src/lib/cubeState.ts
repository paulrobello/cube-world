import * as THREE from "three";
import { FaceId, FaceGrid, Tile } from "./types";
import { generateRoadPath, pathToFaceGrids, PathNode } from "./roadGenerator";

/** The state of the entire cube: 6 faces, each with a 3x3 grid */
export class CubeState {
  faces: Record<FaceId, FaceGrid>;
  roadPath: PathNode[];

  constructor() {
    this.roadPath = generateRoadPath();
    this.faces = pathToFaceGrids(this.roadPath);
  }

  /** Regenerate with a new random road */
  regenerate(): void {
    this.roadPath = generateRoadPath();
    this.faces = pathToFaceGrids(this.roadPath);
  }

  /** Scramble: regenerate road */
  scramble(): void {
    this.regenerate();
  }

  /**
   * Rotate a slice of the cube (Rubik's style).
   * axis: 'x' | 'y' | 'z'
   * index: 0, 1, or 2 (which layer)
   * dir: 1 = clockwise (looking from +axis), -1 = counter-clockwise
   */
  rotateSlice(axis: "x" | "y" | "z", index: number, dir: 1 | -1): void {
    const f = this.faces;

    const getRow = (face: FaceId, r: number): Tile[] =>
      [f[face][r][0], f[face][r][1], f[face][r][2]];
    const getCol = (face: FaceId, c: number): Tile[] =>
      [f[face][0][c], f[face][1][c], f[face][2][c]];
    const setRow = (face: FaceId, r: number, tiles: Tile[]) => {
      f[face][r][0] = tiles[0]; f[face][r][1] = tiles[1]; f[face][r][2] = tiles[2];
    };
    const setCol = (face: FaceId, c: number, tiles: Tile[]) => {
      f[face][0][c] = tiles[0]; f[face][1][c] = tiles[1]; f[face][2][c] = tiles[2];
    };

    if (axis === "y") {
      // Y-axis rotation: horizontal slice (row index)
      // Cycle: front row → right row → back row(reversed) → left row
      const r = index;
      const fr = getRow("front", r);
      const ri = getRow("right", r);
      const ba = getRow("back", 2 - r).reverse();
      const le = getRow("left", r);

      if (dir === 1) {
        setRow("right", r, fr);
        setRow("back", 2 - r, [...ri].reverse());
        setRow("left", r, ba.reverse());
        setRow("front", r, le);
      } else {
        setRow("left", r, fr);
        setRow("back", 2 - r, [...le].reverse());
        setRow("right", r, ba.reverse());
        setRow("front", r, ri);
      }

      // Rotate face if edge layer
      if (index === 0) this.rotateFace("top", dir);
      if (index === 2) this.rotateFace("bottom", -dir as 1 | -1);
    } else if (axis === "x") {
      // X-axis rotation: vertical slice (col index)
      // Cycle: front col → top col → back col(reversed) → bottom col
      const c = index;
      const fr = getCol("front", c);
      const tp = getCol("top", c);
      const ba = getCol("back", 2 - c).reverse();
      const bt = getCol("bottom", c);

      if (dir === 1) {
        setCol("top", c, fr);
        setCol("back", 2 - c, [...tp].reverse());
        setCol("bottom", c, ba.reverse());
        setCol("front", c, bt);
      } else {
        setCol("bottom", c, fr);
        setCol("back", 2 - c, [...bt].reverse());
        setCol("top", c, ba.reverse());
        setCol("front", c, tp);
      }

      if (index === 2) this.rotateFace("right", dir);
      if (index === 0) this.rotateFace("left", -dir as 1 | -1);
    } else {
      // Z-axis rotation: depth slice
      // Cycle: top row → right col → bottom row(reversed) → left col
      const i = index;
      const tp = getRow("top", 2 - i);
      const ri = getCol("right", i);
      const bt = getRow("bottom", i);
      const le = getCol("left", 2 - i);

      if (dir === 1) {
        setCol("right", i, tp);
        setRow("bottom", i, [...ri].reverse());
        setCol("left", 2 - i, bt);
        setRow("top", 2 - i, [...le].reverse());
      } else {
        setCol("left", 2 - i, tp.reverse());
        setRow("bottom", i, le);
        setCol("right", i, bt.reverse());
        setRow("top", 2 - i, ri);
      }

      if (index === 2) this.rotateFace("front", dir);
      if (index === 0) this.rotateFace("back", -dir as 1 | -1);
    }
  }

  /** Rotate a face 90° CW (dir=1) or CCW (dir=-1) */
  private rotateFace(face: FaceId, dir: 1 | -1): void {
    const g = this.faces[face];
    const copy: Tile[][] = g.map(row => row.map(t => ({ ...t })));

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const tile = copy[r][c];
        // Adjust the tile's logical rotation to account for the face rotation
        const rotDelta = dir === 1 ? 90 : -90;
        tile.rotation = ((tile.rotation + rotDelta) % 360 + 360) % 360;
        if (tile.roadAngle !== undefined) {
          tile.roadAngle = tile.roadAngle - THREE.MathUtils.degToRad(rotDelta);
        }
        if (dir === 1) {
          g[c][2 - r] = tile;
        } else {
          g[2 - c][r] = tile;
        }
      }
    }
  }
}

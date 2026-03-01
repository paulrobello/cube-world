import { FaceId, FaceGrid } from "./types";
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

  /** Scramble: just regenerate the road */
  scramble(): void {
    this.regenerate();
  }
}

/** Each face of the 3x3 cube grid */
export type FaceId = "top" | "bottom" | "front" | "back" | "left" | "right";

/** Tile types for the 3x3 grid on each face */
export type TileType =
  | "road-straight"
  | "road-turn"
  | "road-cross"
  | "road-tee"
  | "grass"
  | "trees"
  | "building"
  | "pond"
  | "park"
  | "farm"
  | "garden"
  | "construction"
  | "cemetery"
  | "school"
  | "golf";

/** A single tile on a face grid */
export interface Tile {
  type: TileType;
  rotation: number; // 0, 90, 180, 270
  /** Direct Y rotation angle (radians) for building/school content facing road */
  roadAngle?: number;
}

/** 3x3 grid for a face */
export type FaceGrid = Tile[][];

/** Direction on a face grid */
export type Dir = "north" | "south" | "east" | "west";

/** Road connection info: which edges a tile connects */
export const ROAD_CONNECTIONS: Record<string, Dir[]> = {
  "road-straight-0": ["north", "south"],
  "road-straight-90": ["east", "west"],
  "road-straight-180": ["north", "south"],
  "road-straight-270": ["east", "west"],
  "road-turn-0": ["north", "east"],
  "road-turn-90": ["east", "south"],
  "road-turn-180": ["south", "west"],
  "road-turn-270": ["west", "north"],
  "road-cross-0": ["north", "south", "east", "west"],
  "road-cross-90": ["north", "south", "east", "west"],
  "road-cross-180": ["north", "south", "east", "west"],
  "road-cross-270": ["north", "south", "east", "west"],
  "road-tee-0": ["north", "east", "west"],
  "road-tee-90": ["north", "east", "south"],
  "road-tee-180": ["east", "south", "west"],
  "road-tee-270": ["north", "south", "west"],
};

export function getTileConnections(tile: Tile): Dir[] {
  const key = `${tile.type}-${tile.rotation}`;
  return ROAD_CONNECTIONS[key] ?? [];
}

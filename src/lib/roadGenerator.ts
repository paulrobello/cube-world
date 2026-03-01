import { FaceId, FaceGrid, Tile, Dir } from "./types";

/**
 * Generate a single continuous road path that wraps around the cube.
 * Returns face grids with road tiles along the path and scenery elsewhere.
 */

interface PathNode {
  face: FaceId;
  row: number;
  col: number;
}

const SCENERY_TYPES = ["grass", "trees", "building", "pond"] as const;

/** Adjacency: when leaving a face in a direction, which face/transform do we enter? */
interface FaceEdge {
  face: FaceId;
  transform: (row: number, col: number) => [number, number];
  entryDir: Dir;
}

const ADJACENCY: Record<FaceId, Record<Dir, FaceEdge>> = {
  top: {
    north: { face: "back", transform: (_, c) => [0, 2 - c], entryDir: "north" },
    south: { face: "front", transform: (_, c) => [0, c], entryDir: "north" },
    east: { face: "right", transform: (_, c) => [0, c], entryDir: "north" },
    west: { face: "left", transform: (_, c) => [0, 2 - c], entryDir: "north" },
  },
  front: {
    north: { face: "top", transform: (_, c) => [2, c], entryDir: "south" },
    south: { face: "bottom", transform: (_, c) => [0, c], entryDir: "north" },
    east: { face: "right", transform: (r, _) => [r, 0], entryDir: "west" },
    west: { face: "left", transform: (r, _) => [r, 2], entryDir: "east" },
  },
  right: {
    north: { face: "top", transform: (_, c) => [2 - c, 2], entryDir: "east" },
    south: { face: "bottom", transform: (_, c) => [c, 2], entryDir: "east" },
    east: { face: "back", transform: (r, _) => [r, 0], entryDir: "west" },
    west: { face: "front", transform: (r, _) => [r, 2], entryDir: "east" },
  },
  back: {
    north: { face: "top", transform: (_, c) => [0, 2 - c], entryDir: "north" },
    south: { face: "bottom", transform: (_, c) => [2, 2 - c], entryDir: "south" },
    east: { face: "left", transform: (r, _) => [r, 0], entryDir: "west" },
    west: { face: "right", transform: (r, _) => [r, 2], entryDir: "east" },
  },
  left: {
    north: { face: "top", transform: (_, c) => [c, 0], entryDir: "west" },
    south: { face: "bottom", transform: (_, c) => [2 - c, 0], entryDir: "west" },
    east: { face: "front", transform: (r, _) => [r, 0], entryDir: "west" },
    west: { face: "back", transform: (r, _) => [r, 2], entryDir: "east" },
  },
  bottom: {
    north: { face: "front", transform: (_, c) => [2, c], entryDir: "south" },
    south: { face: "back", transform: (_, c) => [2, 2 - c], entryDir: "south" },
    east: { face: "right", transform: (_, c) => [2, c], entryDir: "south" },
    west: { face: "left", transform: (_, c) => [2, 2 - c], entryDir: "south" },
  },
};

function oppositeDir(d: Dir): Dir {
  const map: Record<Dir, Dir> = { north: "south", south: "north", east: "west", west: "east" };
  return map[d];
}

function moveInDir(row: number, col: number, dir: Dir): [number, number] {
  switch (dir) {
    case "north": return [row - 1, col];
    case "south": return [row + 1, col];
    case "east": return [row, col + 1];
    case "west": return [row, col - 1];
  }
}

function isInBounds(row: number, col: number): boolean {
  return row >= 0 && row < 3 && col >= 0 && col < 3;
}

function nodeKey(face: FaceId, row: number, col: number): string {
  return `${face}-${row}-${col}`;
}

/**
 * Generate a path that loops around the cube visiting multiple faces.
 * Uses a random walk that tries to visit ~20-30 tiles across faces.
 */
export function generateRoadPath(): PathNode[] {
  const path: PathNode[] = [];
  const visited = new Set<string>();

  // Start on top face center
  let face: FaceId = "top";
  let row = 1;
  let col = 1;
  let lastDir: Dir = "south";

  const maxLength = 28; // Target path length

  for (let i = 0; i < maxLength; i++) {
    const key = nodeKey(face, row, col);
    if (visited.has(key)) break; // Hit ourselves, stop
    visited.add(key);
    path.push({ face, row, col });

    // Try directions: prefer continuing, then turn
    const dirs: Dir[] = shuffleWithPreference(lastDir);
    let moved = false;

    for (const dir of dirs) {
      // Don't go back the way we came
      if (dir === oppositeDir(lastDir) && i > 0) continue;

      const [nr, nc] = moveInDir(row, col, dir);

      if (isInBounds(nr, nc)) {
        const nkey = nodeKey(face, nr, nc);
        if (!visited.has(nkey)) {
          row = nr;
          col = nc;
          lastDir = dir;
          moved = true;
          break;
        }
      } else {
        // Cross to adjacent face
        const edge: FaceEdge = ADJACENCY[face][dir];
        const [er, ec] = edge.transform(row, col);
        const nkey = nodeKey(edge.face, er, ec);
        if (!visited.has(nkey)) {
          face = edge.face;
          row = er;
          col = ec;
          lastDir = oppositeDir(edge.entryDir);
          moved = true;
          break;
        }
      }
    }

    if (!moved) break; // Dead end
  }

  return path;
}

function shuffleWithPreference(preferred: Dir): Dir[] {
  const all: Dir[] = ["north", "south", "east", "west"];
  // Put preferred first, shuffle rest
  const rest = all.filter((d) => d !== preferred);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [preferred, ...rest];
}

/**
 * Convert a path into tile types based on entry/exit directions.
 */
export function pathToFaceGrids(
  path: PathNode[]
): Record<FaceId, FaceGrid> {
  const faces: FaceId[] = ["top", "bottom", "front", "back", "left", "right"];
  const grids: Record<FaceId, FaceGrid> = {} as any;

  // Initialize all as scenery
  for (const f of faces) {
    grids[f] = [];
    for (let r = 0; r < 3; r++) {
      grids[f][r] = [];
      for (let c = 0; c < 3; c++) {
        const type = SCENERY_TYPES[Math.floor(Math.random() * SCENERY_TYPES.length)];
        grids[f][r][c] = { type, rotation: 0 };
      }
    }
  }

  // Build direction map: for each path tile, which edges connect?
  // entryDir = edge of THIS tile that connects to the previous tile
  // exitDir = edge of THIS tile that connects to the next tile
  const pathSet = new Map<string, { entry: Dir | null; exit: Dir | null }>();

  for (let i = 0; i < path.length; i++) {
    const node = path[i];
    const key = nodeKey(node.face, node.row, node.col);
    let entry: Dir | null = null;
    let exit: Dir | null = null;

    if (i > 0) {
      // getDirBetween gives dir from prev -> current (prev's perspective)
      // The entry edge on the CURRENT tile is the opposite
      const fromPrev = getDirBetween(path[i - 1], node);
      entry = fromPrev ? oppositeDir(fromPrev) : null;
    }
    if (i < path.length - 1) {
      // getDirBetween gives dir from current -> next (current's perspective)
      // This IS the exit edge
      exit = getDirBetween(node, path[i + 1]);
    }

    pathSet.set(key, { entry, exit });
  }

  // Set road tiles
  for (const [key, dirs] of pathSet) {
    const [face, rowStr, colStr] = key.split("-");
    const row = parseInt(rowStr);
    const col = parseInt(colStr);

    const tile = determineTile(dirs.entry, dirs.exit);
    grids[face as FaceId][row][col] = tile;
  }

  return grids;
}

function getDirBetween(from: PathNode, to: PathNode): Dir | null {
  if (from.face === to.face) {
    // Same face — simple
    if (to.row < from.row) return "north";
    if (to.row > from.row) return "south";
    if (to.col > from.col) return "east";
    if (to.col < from.col) return "west";
  }
  // Cross-face: check adjacency
  for (const dir of ["north", "south", "east", "west"] as Dir[]) {
    const [nr, nc] = moveInDir(from.row, from.col, dir);
    if (!isInBounds(nr, nc)) {
      const edge = ADJACENCY[from.face][dir];
      if (edge.face === to.face) {
        const [er, ec] = edge.transform(from.row, from.col);
        if (er === to.row && ec === to.col) {
          return dir;
        }
      }
    }
  }
  return null;
}

/**
 * Determine road tile type and rotation from entry/exit edges.
 * entry/exit are edges of THIS tile (north/south/east/west).
 * road-straight rotation 0 = connects north-south
 * road-straight rotation 90 = connects east-west
 * road-turn rotation: 0=N+E, 90=E+S, 180=S+W, 270=W+N
 */
function determineTile(entry: Dir | null, exit: Dir | null): Tile {
  // Endpoints (start or end of path)
  if (!entry && exit) return { type: "road-straight", rotation: getStraightRotation(exit) };
  if (entry && !exit) return { type: "road-straight", rotation: getStraightRotation(entry) };
  if (!entry && !exit) return { type: "road-cross", rotation: 0 };

  const edges = new Set([entry!, exit!]);

  // Straight: opposite edges
  if (edges.has("north") && edges.has("south")) {
    return { type: "road-straight", rotation: 0 };
  }
  if (edges.has("east") && edges.has("west")) {
    return { type: "road-straight", rotation: 90 };
  }

  // Turns: adjacent edges
  if (edges.has("north") && edges.has("east")) return { type: "road-turn", rotation: 0 };
  if (edges.has("east") && edges.has("south")) return { type: "road-turn", rotation: 90 };
  if (edges.has("south") && edges.has("west")) return { type: "road-turn", rotation: 180 };
  if (edges.has("west") && edges.has("north")) return { type: "road-turn", rotation: 270 };

  // Fallback
  return { type: "road-straight", rotation: 0 };
}

function getStraightRotation(dir: Dir): number {
  return dir === "east" || dir === "west" ? 90 : 0;
}

/** Export the path for car to follow */
export { PathNode };

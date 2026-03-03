import { FaceId, FaceGrid, Tile, Dir, TileType } from "./types";

interface PathNode {
  face: FaceId;
  row: number;
  col: number;
}

const SCENERY_TYPES = ["grass", "trees", "building", "pond", "park", "farm", "garden", "construction", "cemetery", "school", "golf"] as const;

/**
 * Generate a road path that snakes across the cube faces.
 * For now: generate a simple predictable path that visits multiple faces
 * using known-good adjacency (stepping off edges in cardinal directions).
 */
export function generateRoadPath(): PathNode[] {
  const path: PathNode[] = [];
  const visited = new Set<string>();

  // Randomize starting face and pick an edge cell + direction pointing off-face
  // This ensures the road crosses to another face quickly
  const allFaces: FaceId[] = ["top", "bottom", "front", "back", "left", "right"];
  let face: FaceId = allFaces[Math.floor(Math.random() * allFaces.length)];
  // Pick a random edge position and direction pointing inward (so it traverses face then exits)
  const edgeOptions: { row: number; col: number; dir: Dir }[] = [
    { row: 0, col: Math.floor(Math.random() * 3), dir: "south" },
    { row: 2, col: Math.floor(Math.random() * 3), dir: "north" },
    { row: Math.floor(Math.random() * 3), col: 0, dir: "east" },
    { row: Math.floor(Math.random() * 3), col: 2, dir: "west" },
  ];
  const startEdge = edgeOptions[Math.floor(Math.random() * edgeOptions.length)];
  let row = startEdge.row;
  let col = startEdge.col;
  let dir: Dir = startEdge.dir;

  const maxSteps = 22;

  // Track how many tiles per face to encourage spreading
  const faceTileCount: Record<string, number> = {};
  const MAX_PER_FACE = 3; // soft cap — prefer leaving a face before filling it

  for (let i = 0; i < maxSteps; i++) {
    const key = `${face}-${row}-${col}`;
    if (visited.has(key)) break;
    visited.add(key);
    path.push({ face, row, col });
    faceTileCount[face] = (faceTileCount[face] || 0) + 1;

    // Collect all valid next moves
    const candidates: { face: FaceId; row: number; col: number; dir: Dir; crossesFace: boolean }[] = [];
    const allDirsLocal: Dir[] = [dir, ...getAlternateDirections(dir)];
    for (const tryDir of allDirsLocal) {
      const next = step(face, row, col, tryDir);
      if (next && !visited.has(`${next.face}-${next.row}-${next.col}`)) {
        candidates.push({ ...next, crossesFace: next.face !== face });
      }
    }

    if (candidates.length === 0) break;

    // Prefer cross-face moves when current face is getting crowded
    const currentCount = faceTileCount[face] || 0;
    const crossFace = candidates.filter(c => c.crossesFace);
    const sameFace = candidates.filter(c => !c.crossesFace);

    let chosen: (typeof candidates)[0];

    if (crossFace.length > 0 && (currentCount >= MAX_PER_FACE || Math.random() < 0.45)) {
      // Prefer crossing to a new face
      chosen = crossFace[Math.floor(Math.random() * crossFace.length)];
    } else if (sameFace.length > 0) {
      // Stay on same face — prefer continuing straight (first candidate is current dir)
      const straight = sameFace.find(c => c.dir === dir || (c.face === face));
      chosen = straight || sameFace[Math.floor(Math.random() * sameFace.length)];
    } else {
      chosen = crossFace[Math.floor(Math.random() * crossFace.length)];
    }

    face = chosen.face;
    row = chosen.row;
    col = chosen.col;
    dir = chosen.dir;
  }

  console.log("Road path length:", path.length);

  return path;
}

/** Step one tile in a direction. If off-edge, cross to adjacent face. */
function step(face: FaceId, row: number, col: number, dir: Dir): { face: FaceId; row: number; col: number; dir: Dir } | null {
  const [nr, nc] = moveInDir(row, col, dir);

  if (nr >= 0 && nr < 3 && nc >= 0 && nc < 3) {
    // Still on same face
    return { face, row: nr, col: nc, dir };
  }

  // Off the edge — cross to adjacent face
  const edge = getAdjacentFace(face, dir, row, col);
  if (edge) {
    return { face: edge.face, row: edge.row, col: edge.col, dir: edge.continueDir };
  }
  return null;
}

function moveInDir(row: number, col: number, dir: Dir): [number, number] {
  switch (dir) {
    case "north": return [row - 1, col];
    case "south": return [row + 1, col];
    case "east": return [row, col + 1];
    case "west": return [row, col - 1];
  }
}

function getAlternateDirections(dir: Dir): Dir[] {
  // Return perpendicular directions (shuffled), then opposite
  let perp: Dir[];
  let opp: Dir;
  switch (dir) {
    case "north": perp = ["east", "west"]; opp = "south"; break;
    case "south": perp = ["east", "west"]; opp = "north"; break;
    case "east": perp = ["south", "north"]; opp = "west"; break;
    case "west": perp = ["south", "north"]; opp = "east"; break;
  }
  // Randomly swap perpendicular order
  if (Math.random() > 0.5) perp.reverse();
  return [...perp, opp];
}

/**
 * Face adjacency based on the ACTUAL renderer rotations:
 *
 * Face orientations (euler → what local axes become in world):
 *   top:    (0,0,0)        → X=X, Y=Y(up), Z=Z     — row+ = Z+, col+ = X+
 *   bottom: (PI,0,0)       → X=X, Y=-Y(down), Z=-Z  — row+ = Z-, col+ = X+
 *   front:  (PI/2,0,0)     → X=X, Y=Z(out), Z=-Y    — row+ = Y-, col+ = X+
 *   back:   (-PI/2,0,0)    → X=X, Y=-Z(out), Z=Y    — row+ = Y+, col+ = X+
 *   right:  (0,0,-PI/2)    → X=Y, Y=X(out), Z=Z     — row+ = Z+, col+ = Y+... wait
 *   left:   (0,0,PI/2)     → X=-Y, Y=-X(out), Z=Z   — row+ = Z+, col+ = Y-
 *
 * Rather than compute this by hand (error-prone), let's define adjacency
 * by which world edge is shared.
 *
 * For the cube with HALF=1.5:
 * - top face: y=1.5, spans x∈[-1.5,1.5], z∈[-1.5,1.5]
 * - front face: z=1.5
 * - back face: z=-1.5
 * - right face: x=1.5
 * - left face: x=-1.5
 * - bottom face: y=-1.5
 */
function getAdjacentFace(face: FaceId, dir: Dir, row: number, col: number): { face: FaceId; row: number; col: number; continueDir: Dir } | null {
  // Build a lookup based on face + exit direction
  // Each entry: [targetFace, transformFn(row, col) → [newRow, newCol], continueDir]

  const adj = ADJACENCY[face]?.[dir];
  if (!adj) return null;
  const [newRow, newCol] = adj.transform(row, col);
  return { face: adj.face, row: newRow, col: newCol, continueDir: adj.continueDir };
}

/**
 * Adjacency table — MUST match the renderer euler rotations.
 *
 * Approach: For each face, when you walk off an edge (north/south/east/west),
 * which face do you land on, and what are your new (row, col)?
 *
 * We derive this by tracking where world-space positions map.
 *
 * TOP (y=1.5): tiles at local (col-1, 0, row-1) → world (col-1, 1.5, row-1)
 *   - row=0 is z=-1 (world north=back), row=2 is z=+1 (world south=front)
 *   - col=0 is x=-1 (world west=left), col=2 is x=+1 (world east=right)
 *   north (row=-1): → back face. Top's z=-1.5 edge meets back's... back is z=-1.5.
 *     Back euler(-PI/2,0,0): local(col-1, 0, row-1) → world(col-1, -(row-1), -1.5)
 *     Back's row=0 → world y=+1 (top edge of back), row=2 → world y=-1 (bottom)
 *     Back's col=0 → world x=-1, col=2 → world x=+1
 *     Top tile at (col, row=0): world pos = (col-1, 1.5, -1). Need to find where this maps on back.
 *     Back tile at (c, r): world pos = (c-1, -(r-1), -1.5). The shared edge is where y=1.5 meets z=-1.5.
 *     At the edge: top has z=-1.5 (row before 0), back has y=1.5 (row=0 → y=1).
 *     Hmm, this is getting complicated. Let me just use a computational approach.
 */

interface AdjEntry {
  face: FaceId;
  transform: (row: number, col: number) => [number, number];
  continueDir: Dir;
}

// I'll compute this properly using the actual euler transforms
// For each face+direction, the tile at the edge maps to a specific tile on the adjacent face
const ADJACENCY: Record<FaceId, Record<Dir, AdjEntry>> = {
  top: {
    // Top row=0 (local z=-1) = world z=-1 at y=1.5 → meets BACK face (z=-1.5)
    // Back face: local(c-1, 0, r-1) → world(c-1, -(r-1), -1.5)
    // Back at y=1.5: -(r-1) = 1.5... that's off the face. Edge is y=1 → r=0
    // Top edge tile (r=0, c) has world (c-1, 1.5, -1)
    // Back tile (r=0, c2) has world (c2-1, 1, -1.5)
    // The shared edge line: y=1.5, z=-1.5 → but tiles don't reach there exactly
    // Actually tiles are at grid centers. Adjacent means the next step brings you to the neighbor.
    // Top(r=0, c) going north → Back face. Back's top row (r=0) is at world y=1.
    // When looking at back face from outside (-Z direction), its top-left is similar to top's north edge.
    // With back euler (-PI/2,0,0): row increases → Y increases (downward in world from outside).
    // Top going north at col c: enters back at row=0, col=c (same col since both have X=X)
    north: { face: "back", transform: (_, c) => [2, c], continueDir: "north" },
    // Top row=2 (local z=+1) → meets FRONT face (z=+1.5)
    // Front euler (PI/2,0,0): local(c-1, 0, r-1) → world(c-1, -(r-1)... wait
    // Front: euler(PI/2,0,0) rotates Y→Z, Z→-Y? No, let me recalculate.
    // euler(PI/2, 0, 0) = rotate +90° around X:
    //   X→X, Y→-Z, Z→Y ... wait no.
    //   Rotation matrix for +PI/2 around X: Y→Z, Z→-Y
    //   So local (x, y, z) → world (x, -z, y)... no that's wrong too.
    //   Let me just check: local +Y → world +Z (we verified this!)
    //   local +Z → world -Y (since rotation moves Z toward -Y)
    // Front: local(c-1, 0, r-1) → world(c-1, -(r-1), 0) + offset(0,0,1.5)
    //   = world(c-1, -(r-1), 1.5)
    // So front row=0 → world y=-(-1)=1 (near top), row=2 → world y=-(1)=-1 (near bottom)
    // Front col=0 → world x=-1, col=2 → x=1 (same as top)
    // Top going south at (r=2, c): world pos (c-1, 1.5, 1), enters front at y≈1.5 → front r=0 has y=1
    // So: top(r=2, c) → front(r=0, c)
    south: { face: "front", transform: (_, c) => [0, c], continueDir: "south" },
    // Top col=2 → right face (x=+1.5)
    // Right euler (0,0,-PI/2): rotate -90° around Z: X→Y, Y→-X... wait
    //   -PI/2 around Z: X→-Y, Y→X  ... let me verify: we showed +Y → +X (world)
    //   So local Y→world X. local X→ ?
    //   rot -PI/2 around Z: X→Y, Y→-X (standard). But Three.js euler...
    //   We verified: local +Y → world +X. So Y→X. Then X→-Y? or X→Y?
    //   -90° around Z in right-hand rule: X→Y, Y→-X.
    //   Hmm but we got Y→X, so maybe it's: X→-Y, Y→X (left-hand?)
    //   Three.js uses intrinsic XYZ order. For euler(0,0,-PI/2):
    //   Just Z rotation of -PI/2: cos=-0, sin=-1
    //   x' = x*cos - y*sin = x*0 - y*(-1) = y
    //   y' = x*sin + y*cos = x*(-1) + y*0 = -x
    //   So: X→Y (but wait, x'=y means world_x = local_y, and y'=-x means world_y = -local_x)
    //   Hmm that means local(x,y,z) → world(y, -x, z)
    //   local +Y(0,1,0) → world(1,0,0) = +X ✅
    //   local +X(1,0,0) → world(0,-1,0) = -Y
    //   local +Z(0,0,1) → world(0,0,1) = +Z
    //
    // Right: local(c-1, 0, r-1) → world(0, -(c-1), r-1) + offset(1.5, 0, 0)
    //   = world(1.5, -(c-1), r-1)
    // Right row=0 → world z=-1, row=2 → z=1 (same Z as top)
    // Right col=0 → world y=-(-1)=1 (near top), col=2 → world y=-(1)=-1 (near bottom)
    // Top going east at (r, c=2): world pos (1, 1.5, r-1), enters right at y≈1.5 → right c=0 has y=1
    // Right(r2, c=0): world(1.5, 1, r2-1). For this to match top's z=r-1: r2=r
    // So: top(r, c=2) → right(r, c=0)
    east: { face: "right", transform: (r, _) => [r, 0], continueDir: "east" },
    // Top col=0 → left face (x=-1.5)
    // Left euler (0,0,PI/2): +PI/2 around Z
    //   x' = x*cos - y*sin = x*0 - y*1 = -y
    //   y' = x*sin + y*cos = x*1 + y*0 = x
    //   So local(x,y,z) → world(-y, x, z)
    //   local +Y → world(0,0,... wait: (-1, 0, 0)... no:
    //   local(0,1,0) → world(-1, 0, 0) = -X ✅ (left face outward)
    //   local(1,0,0) → world(0, 1, 0) = +Y
    //   local(0,0,1) → world(0, 0, 1) = +Z
    //
    // Left: local(c-1, 0, r-1) → world(0, c-1, r-1) + offset(-1.5, 0, 0)
    //   = world(-1.5, c-1, r-1)
    // Left row=0 → z=-1, row=2 → z=1 (same Z as top)
    // Left col=0 → y=-1 (near bottom), col=2 → y=1 (near top)
    // Top going west at (r, c=0): world(-1, 1.5, r-1), enters left face
    // Left(r2, c=2): world(-1.5, 1, r2-1). Match z: r2=r. Match y≈1.5 → c=2 gives y=1
    // So: top(r, c=0) → left(r, c=2)
    west: { face: "left", transform: (r, _) => [r, 2], continueDir: "west" },
  },

  front: {
    // Front: local(c-1, 0, r-1) → world(c-1, -(r-1), 1.5)
    // Front row=0 → y=1 (near top), row=2 → y=-1 (near bottom)
    // Front col=0 → x=-1, col=2 → x=1

    // north (row=-1, toward y=1.5): → top face
    // Top: world(c-1, 1.5, r-1). Front at row=0: y=1, going toward y=1.5 → top
    // Top(r2, c2): world(c2-1, 1.5, r2-1). Match x: c2=c. Match z≈1.5 → top r2=2
    // So: front(r=0, c) → top(r=2, c)
    north: { face: "top", transform: (_, c) => [2, c], continueDir: "north" },

    // south (row=3, toward y=-1.5): → bottom face
    // Bottom euler (PI,0,0): local(c-1, 0, r-1) → world(c-1, 0, -(r-1)) rotated PI around X
    //   PI around X: Y→-Y, Z→-Z. So local(x,y,z) → world(x, -y, -z)
    //   Bottom: local(c-1, 0, r-1) → world(c-1, 0, -(r-1)) + offset(0,-1.5,0)
    //   = world(c-1, -1.5, -(r-1))
    // Bottom row=0 → z=-(-1)=1, row=2 → z=-(1)=-1
    // Bottom col=0 → x=-1, col=2 → x=1
    // Front going south at (r=2, c): world(c-1, -1, 1.5) → enters bottom
    // Bottom(r2, c2): world(c2-1, -1.5, -(r2-1)). Match x: c2=c. Match z≈1.5?
    // Hmm z doesn't match. Front is at z=1.5, bottom is at y=-1.5.
    // The shared edge: front's bottom row (y=-1) meets bottom's... which edge?
    // Bottom at z=1 (r=0) → that's the edge near front. So: front(r=2, c) → bottom(r=0, c)
    south: { face: "bottom", transform: (_, c) => [0, c], continueDir: "south" },

    // east (col=3): → right face
    // Front at col=2: world(1, -(r-1), 1.5). Right: world(1.5, -(c-1), r-1)
    // Shared edge at x=1.5,z=1.5? No... the edge between front(x=1) and right(z=1).
    // Right(r2, c2): world(1.5, -(c2-1), r2-1). At edge: we need z≈1.5 on right → no.
    // Hmm, front is the z=1.5 face. Right is x=1.5. They share the edge where x=1.5 AND z=1.5.
    // Front at col=2: x=1. Right at... right's z values: row-1. Right(r2=2): z=1.
    // These don't actually touch at the edge (1 vs 1.5). But the tiles are at grid centers.
    // Adjacency means: front tile at (r, c=2) is next to right tile that's nearest to z=1.5.
    // Right tiles in z: r2=0→z=-1, r2=1→z=0, r2=2→z=1. Nearest to front: r2=2 (z=1).
    // But we also need to match the y coordinate: front at y=-(r-1), right at y=-(c2-1).
    // front(r, c=2) → right(r2=2, c2) where -(c2-1) = -(r-1) → c2 = r
    // Hmm wait, that gives right(2, r). Let me think again...
    // Actually I think the issue is that r2 should match the vertical position.
    // front y = -(r-1). right y = -(c-1). So c_right = r_front.
    // front z = 1.5 (face position). right z = r_right - 1. Nearest to z=1.5 → not possible.
    // The shared edge: front's right column and right's front-facing column.
    // Right face at col=0 has y=-(0-1)=1 (near top). At row varies z.
    // Hmm I need to think about which column/row of right faces toward front.
    // Right face normal is +X. From outside, looking at right face (-X direction):
    //   right local X→world Y (downward), local Z→world Z
    //   So the "left edge" of right face (from outside) is... col=0 → y=1 (top)? or z?
    //   The edge shared with front: where does front's right edge meet right's... face?
    //   Front is at z=1.5. Right is at x=1.5. They share the vertical edge at x=1.5, z=1.5.
    //   Looking at right face from +X: rows go in Z direction, cols go in -Y direction (since X→-Y).
    //   The edge closest to z=1.5 on right: row=2 (z=1). The edge closest to x=1.5 on front: col=2 (x=1).
    //   front(r, 2) neighbors right(2, c2) — but that seems weird.
    //
    // Actually, scrap the manual approach. Let me just compute it programmatically.

    // front(r,2) → right[2, r] — front's right edge meets right's south edge
    east: { face: "right", transform: (r, _) => [2, r], continueDir: "north" },
    // front(r,0) → left[2, 2-r] — front's left edge meets left's south edge
    west: { face: "left", transform: (r, _) => [2, 2 - r], continueDir: "north" },
  },

  back: {
    // Back: euler(-PI/2,0,0). local(x,y,z)→world(x, z, -y).
    //   +Y→(0,0,-1)... wait: -PI/2 around X:
    //   Y→-Z, Z→Y. So local(x,y,z)→world(x, -z, y)? No...
    //   We verified: local +Y → world -Z for euler(-PI/2). Hmm no, we FIXED it:
    //   After the fix, back uses euler(-PI/2,0,0). We verified local +Y → world -Z.
    //   Wait, -Z is the back face normal direction! ✅
    //   euler(-PI/2,0,0): cos(-PI/2)=0, sin(-PI/2)=-1
    //   y' = y*cos - z*sin = y*0 - z*(-1) = z
    //   z' = y*sin + z*cos = y*(-1) + z*0 = -y
    //   So local(x,y,z) → world(x, z, -y)
    //   Back: local(c-1, 0, r-1) → world(c-1, r-1, 0) + offset(0,0,-1.5)
    //   = world(c-1, r-1, -1.5)
    // Back row=0 → y=-1, row=2 → y=1
    // Back col=0 → x=-1, col=2 → x=1

    // north (row=-1, toward y=-1.5): → bottom face
    // Bottom: world(c-1, -1.5, -(r-1))
    // Back at row=0: y=-1. Going north → y more negative → bottom
    // Bottom(r2, c2): world(c2-1, -1.5, -(r2-1)). Match x: c2=c.
    // Back z=-1.5, bottom z=-(r2-1). Nearest: r2=... hmm.
    // Bottom at z=1 (r2=0) is near front, z=-1 (r2=2) is near back.
    // So back(r=0, c) → bottom(r=2, c)
    north: { face: "bottom", transform: (_, c) => [2, c], continueDir: "north" },

    // south (row=3, toward y=1.5): → top face
    // Top: world(c-1, 1.5, r-1). Back at row=2: y=1. Going south → y=1.5 → top
    // Top(r2, c2): world(c2-1, 1.5, r2-1). Match x: c2=c.
    // Back z=-1.5. Top z=r2-1. Nearest to z=-1.5 → r2=0 (z=-1)
    // So back(r=2, c) → top(r=0, c)
    south: { face: "top", transform: (_, c) => [0, c], continueDir: "south" },

    // back(r,2) → right[0, 2-r] — back's right edge meets right's north edge
    east: { face: "right", transform: (r, _) => [0, 2 - r], continueDir: "south" },
    // back(r,0) → left[0, r] — back's left edge meets left's north edge
    west: { face: "left", transform: (r, _) => [0, r], continueDir: "south" },
  },

  right: {
    // Right: euler(0,0,-PI/2). local(x,y,z) → world(y, -x, z)
    //   +offset(1.5, 0, 0) = world(y+1.5, -x, z)... wait, that's wrong.
    //   The offset is applied to the group position, not added to the rotated coords.
    //   Actually the group position IS added: final = rotated + groupPos
    //   Right: local(c-1, 0, r-1) → rotated(0, -(c-1), r-1) + (1.5,0,0)
    //   = world(1.5, -(c-1), r-1)
    // Right row=0→z=-1, row=2→z=1
    // Right col=0→y=1(near top), col=2→y=-1(near bottom)

    // north (row=-1, z→-1.5): → back face
    // Back: world(c-1, r-1, -1.5). Right at row=0: z=-1. Going north → z=-1.5 → back
    // Back(r2, c2): world(c2-1, r2-1, -1.5). Match y: r2-1=-(c-1) → r2=-c+2=2-c
    // Match x... right is at x=1.5, back at x=c2-1. Nearest: c2=2 (x=1)
    // So right(r=0, c) → back(2-c, 2)
    north: { face: "back", transform: (_, c) => [2 - c, 2], continueDir: "west" },

    // south (row=3, z→1.5): → front face
    // Front: world(c-1, -(r-1), 1.5). Right at row=2: z=1. Going south → z=1.5 → front
    // Front(r2, c2): world(c2-1, -(r2-1), 1.5). Match y: -(r2-1) = -(c-1) → r2=c
    // Match x: c2-1 → nearest to x=1.5 → c2=2
    // So right(r=2, c) → front(c, 2)
    south: { face: "front", transform: (_, c) => [c, 2], continueDir: "west" },

    // east (col=3, y→-1.5): → bottom face
    // Bottom: world(c-1, -1.5, -(r-1)). Right at col=2: y=-1. Going east → y=-1.5 → bottom
    // Bottom(r2, c2): world(c2-1, -1.5, -(r2-1)). Match z: -(r2-1) = r-1 → r2=2-r
    // Match x: c2-1 → nearest to x=1.5 → c2=2
    // So right(r, c=2) → bottom(2-r, 2)
    east: { face: "bottom", transform: (r, _) => [2 - r, 2], continueDir: "west" },

    // west (col=-1, y→1.5): → top face
    // Top: world(c-1, 1.5, r-1). Right at col=0: y=1. Going west → y=1.5 → top
    // Top(r2, c2): world(c2-1, 1.5, r2-1). Match z: r2-1 = r-1 → r2=r
    // Match x: c2-1 → nearest to x=1.5 → c2=2
    // So right(r, c=0) → top(r, 2)
    west: { face: "top", transform: (r, _) => [r, 2], continueDir: "west" },
  },

  left: {
    // Left: euler(0,0,PI/2). local(x,y,z) → world(-y, x, z)
    //   Left: local(c-1, 0, r-1) → world(0, c-1, r-1) + (-1.5,0,0)
    //   = world(-1.5, c-1, r-1)
    // Left row=0→z=-1, row=2→z=1
    // Left col=0→y=-1(near bottom), col=2→y=1(near top)

    // north (row=-1, z→-1.5): → back face
    // Back: world(c-1, r-1, -1.5). Left at row=0: z=-1.
    // Back(r2, c2): world(c2-1, r2-1, -1.5). Match y: r2-1 = c-1 → r2=c
    // Match x: c2-1 = -1.5... nearest c2=0 (x=-1)
    // So left(r=0, c) → back(c, 0)
    north: { face: "back", transform: (_, c) => [c, 0], continueDir: "east" },

    // south (row=3, z→1.5): → front face
    // Front: world(c-1, -(r-1), 1.5). Left at row=2: z=1.
    // Front(r2, c2): world(c2-1, -(r2-1), 1.5). Match y: -(r2-1) = c-1 → r2=2-c
    // Match x: c2-1 = -1.5 → c2=0
    // So left(r=2, c) → front(2-c, 0)
    south: { face: "front", transform: (_, c) => [2 - c, 0], continueDir: "east" },

    // east (col=3, y→1.5): → top face
    // Top: world(c-1, 1.5, r-1). Left at col=2: y=1.
    // Top(r2, c2): world(c2-1, 1.5, r2-1). Match z: r2-1 = r-1 → r2=r
    // Match x: c2-1 = -1.5 → c2=0
    // So left(r, c=2) → top(r, 0)
    east: { face: "top", transform: (r, _) => [r, 0], continueDir: "east" },

    // west (col=-1, y→-1.5): → bottom face
    // Bottom: world(c-1, -1.5, -(r-1)). Left at col=0: y=-1.
    // Bottom(r2, c2): world(c2-1, -1.5, -(r2-1)). Match z: -(r2-1) = r-1 → r2=2-r
    // Match x: c2-1 = -1.5 → c2=0
    // So left(r, c=0) → bottom(2-r, 0)
    west: { face: "bottom", transform: (r, _) => [2 - r, 0], continueDir: "east" },
  },

  bottom: {
    // Bottom: euler(PI,0,0). local(x,y,z)→world(x,-y,-z)
    //   Bottom: local(c-1, 0, r-1) → world(c-1, 0, -(r-1)) + (0,-1.5,0)
    //   = world(c-1, -1.5, -(r-1))
    // Bottom row=0→z=1(near front), row=2→z=-1(near back)
    // Bottom col=0→x=-1, col=2→x=1

    // north (row=-1, z→1.5): → front face
    // Front: world(c-1, -(r-1), 1.5). Bottom at row=0: z=1.
    // Front(r2, c2): world(c2-1, -(r2-1), 1.5). Match x: c2=c.
    // Match y: -(r2-1) = -1.5 → r2=2 (y=-1, nearest to bottom)
    // So bottom(r=0, c) → front(2, c)
    north: { face: "front", transform: (_, c) => [2, c], continueDir: "north" },

    // south (row=3, z→-1.5): → back face
    // Back: world(c-1, r-1, -1.5). Bottom at row=2: z=-1.
    // Back(r2, c2): world(c2-1, r2-1, -1.5). Match x: c2=c.
    // Match y: r2-1 = -1.5 → r2=0 (y=-1, nearest to bottom)
    // So bottom(r=2, c) → back(0, c)
    south: { face: "back", transform: (_, c) => [0, c], continueDir: "south" },

    // east (col=3, x→1.5): → right face
    // Right: world(1.5, -(c-1), r-1). Bottom at col=2: x=1.
    // Right(r2, c2): world(1.5, -(c2-1), r2-1). Match z: r2-1 = -(r-1) = 1-r → r2=2-r
    // Match y: -(c2-1) = -1.5 → c2=2 (y=-1)
    // So bottom(r, c=2) → right(2-r, 2)
    east: { face: "right", transform: (r, _) => [2 - r, 2], continueDir: "west" },

    // west (col=-1, x→-1.5): → left face
    // Left: world(-1.5, c-1, r-1). Bottom at col=0: x=-1.
    // Left(r2, c2): world(-1.5, c2-1, r2-1). Match z: r2-1 = -(r-1) → r2=2-r
    // Match y: c2-1 = -1.5 → c2=0 (y=-1)
    // So bottom(r, c=0) → left(2-r, 0)
    west: { face: "left", transform: (r, _) => [2 - r, 0], continueDir: "east" },
  },
};

function oppositeDir(d: Dir): Dir {
  const map: Record<Dir, Dir> = { north: "south", south: "north", east: "west", west: "east" };
  return map[d];
}

function nodeKey(face: FaceId, row: number, col: number): string {
  return `${face}-${row}-${col}`;
}

/**
 * Convert a path into tile types.
 */
export function pathToFaceGrids(path: PathNode[]): Record<FaceId, FaceGrid> {
  const faces: FaceId[] = ["top", "bottom", "front", "back", "left", "right"];
  const grids: Record<FaceId, FaceGrid> = {} as any;

  const NON_POND_SCENERY: TileType[] = ["grass", "trees", "building", "park", "farm", "garden", "construction", "cemetery", "school", "golf"];

  for (const f of faces) {
    grids[f] = [];
    for (let r = 0; r < 3; r++) {
      grids[f][r] = [];
      for (let c = 0; c < 3; c++) {
        // Weighted scenery distribution
        let type: TileType;
        const roll = Math.random();
        if (roll < 0.20) {
          type = "grass";
        } else if (roll < 0.35) {
          type = "trees";
        } else if (roll < 0.48) {
          type = "building";
        } else if (roll < 0.56) {
          type = "pond";
        } else if (roll < 0.64) {
          type = "park";
        } else if (roll < 0.72) {
          type = "farm";
        } else if (roll < 0.80) {
          type = "garden";
        } else if (roll < 0.87) {
          type = "construction";
        } else if (roll < 0.94) {
          type = "cemetery";
        } else if (roll < 0.97) {
          type = "school";
        } else {
          type = "golf";
        }
        grids[f][r][c] = { type, rotation: 0 };
      }
    }
  }

  // Prevent adjacent ponds (including diagonals) — replace with other scenery
  for (const f of faces) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (grids[f][r][c].type !== "pond") continue;
        // Check all 8 neighbors
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= 3 || nc < 0 || nc >= 3) continue;
            if (grids[f][nr][nc].type === "pond") {
              grids[f][nr][nc].type = NON_POND_SCENERY[Math.floor(Math.random() * NON_POND_SCENERY.length)];
            }
          }
        }
      }
    }
  }

  // Determine road tile types based on entry/exit directions
  for (let i = 0; i < path.length; i++) {
    const node = path[i];
    let entry: Dir | null = null;
    let exit: Dir | null = null;

    if (i > 0) {
      entry = getDirFromPrev(path[i - 1], node);
    }
    if (i < path.length - 1) {
      exit = getDirToNext(node, path[i + 1]);
    }

    const tile = determineTile(entry, exit);
    grids[node.face][node.row][node.col] = tile;
  }

  // Build a set of actual path connections to upgrade tiles that are visited multiple times
  // (e.g., path crosses itself at an intersection)
  const connectionMap = new Map<string, Set<Dir>>();
  for (let i = 0; i < path.length; i++) {
    const node = path[i];
    const key = `${node.face}-${node.row}-${node.col}`;
    if (!connectionMap.has(key)) connectionMap.set(key, new Set());
    const dirs = connectionMap.get(key)!;
    if (i > 0) {
      const entry = getDirFromPrev(path[i - 1], node);
      if (entry) dirs.add(entry);
    }
    if (i < path.length - 1) {
      const exit = getDirToNext(node, path[i + 1]);
      if (exit) dirs.add(exit);
    }
  }

  // Re-classify tiles that have more than 2 connections (actual path intersections)
  for (const [key, dirs] of connectionMap) {
    if (dirs.size <= 2) continue;
    const [f, r, c] = key.split("-") as [FaceId, string, string];
    const ri = parseInt(r), ci = parseInt(c);
    if (dirs.size >= 4) {
      grids[f][ri][ci] = { type: "road-cross", rotation: 0 };
    } else if (dirs.size === 3) {
      const hasN = dirs.has("north"), hasS = dirs.has("south");
      const hasE = dirs.has("east"), hasW = dirs.has("west");
      let rot = 0;
      if (!hasW) rot = 0;
      else if (!hasE) rot = 180;
      else if (!hasN) rot = 90;
      else if (!hasS) rot = 270;
      grids[f][ri][ci] = { type: "road-tee", rotation: rot };
    }
  }

  // Rotate scenery tiles so their "front" faces an adjacent road
  const isRoad = (t: TileType) => t.startsWith("road-");
  for (const f of faces) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const tile = grids[f][r][c];
        if (isRoad(tile.type)) continue;
        // Check NSEW neighbors for roads
        const hasRoadN = r > 0 && isRoad(grids[f][r - 1][c].type);
        const hasRoadS = r < 2 && isRoad(grids[f][r + 1][c].type);
        const hasRoadE = c < 2 && isRoad(grids[f][r][c + 1].type);
        const hasRoadW = c > 0 && isRoad(grids[f][r][c - 1].type);
        // Default front faces -Z (north). Rotate to face the road.
        if (hasRoadS) { tile.rotation = 180; tile.roadAngle = 0; }
        else if (hasRoadE) { tile.rotation = 270; tile.roadAngle = Math.PI / 2; }
        else if (hasRoadW) { tile.rotation = 90; tile.roadAngle = -Math.PI / 2; }
        else if (hasRoadN) { tile.rotation = 0; tile.roadAngle = Math.PI; }
        // If multiple roads, prefer south (front of building faces street)
      }
    }
  }

  return grids;
}

/** Get direction FROM prev tile TO current (from current tile's perspective) */
function getDirFromPrev(prev: PathNode, curr: PathNode): Dir | null {
  if (prev.face === curr.face) {
    if (curr.row < prev.row) return "south"; // prev is south of us, so entry from south
    if (curr.row > prev.row) return "north";
    if (curr.col > prev.col) return "west";
    if (curr.col < prev.col) return "east";
  }
  // Cross-face: check which edge of current tile the prev came from
  // This is hard to determine generically, so use a simpler approach:
  // Check all 4 directions from current — if stepping that way leads to prev's face+pos, that's the entry
  for (const dir of ["north", "south", "east", "west"] as Dir[]) {
    const s = step(curr.face, curr.row, curr.col, dir);
    if (s && s.face === prev.face && s.row === prev.row && s.col === prev.col) {
      return dir;
    }
  }
  return null;
}

/** Get direction from current to next (from current tile's perspective) */
function getDirToNext(curr: PathNode, next: PathNode): Dir | null {
  if (curr.face === next.face) {
    if (next.row < curr.row) return "north";
    if (next.row > curr.row) return "south";
    if (next.col > curr.col) return "east";
    if (next.col < curr.col) return "west";
  }
  for (const dir of ["north", "south", "east", "west"] as Dir[]) {
    const s = step(curr.face, curr.row, curr.col, dir);
    if (s && s.face === next.face && s.row === next.row && s.col === next.col) {
      return dir;
    }
  }
  return null;
}

function determineTile(entry: Dir | null, exit: Dir | null): Tile {
  if (!entry && exit) return { type: "road-straight", rotation: getStraightRotation(exit) };
  if (entry && !exit) return { type: "road-straight", rotation: getStraightRotation(entry) };
  if (!entry && !exit) return { type: "road-cross", rotation: 0 };

  const edges = new Set([entry!, exit!]);

  if (edges.has("north") && edges.has("south")) return { type: "road-straight", rotation: 0 };
  if (edges.has("east") && edges.has("west")) return { type: "road-straight", rotation: 90 };

  if (edges.has("north") && edges.has("east")) return { type: "road-turn", rotation: 0 };
  if (edges.has("east") && edges.has("south")) return { type: "road-turn", rotation: 90 };
  if (edges.has("south") && edges.has("west")) return { type: "road-turn", rotation: 180 };
  if (edges.has("west") && edges.has("north")) return { type: "road-turn", rotation: 270 };

  return { type: "road-straight", rotation: 0 };
}

function getStraightRotation(dir: Dir): number {
  return dir === "east" || dir === "west" ? 90 : 0;
}

export { PathNode };

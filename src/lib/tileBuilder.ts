import * as THREE from "three";
import { Tile } from "./types";

const TILE_SIZE = 1;

// Reflective road marking materials (respond to headlights instead of glowing)
const yellowLineMat = new THREE.MeshStandardMaterial({
  color: 0xccaa00,
  roughness: 0.3,
  metalness: 0.1,
});
const whiteLineMat = new THREE.MeshStandardMaterial({
  color: 0xcccccc,
  roughness: 0.3,
  metalness: 0.1,
});

// Shared materials for night-time emissive updates
export const nightEmissives: THREE.MeshLambertMaterial[] = [];
export const windowMaterials: THREE.MeshBasicMaterial[] = [];
export const streetLightMaterials: THREE.MeshBasicMaterial[] = [];

// Shared radial glow texture for street lights
let _streetLightGlowTex: THREE.CanvasTexture | null = null;
function getStreetLightGlowTex(): THREE.CanvasTexture {
  if (!_streetLightGlowTex) {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    const ctx = c.getContext("2d")!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 238, 120, 0.9)");
    grad.addColorStop(0.4, "rgba(255, 220, 80, 0.3)");
    grad.addColorStop(1, "rgba(255, 200, 60, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    _streetLightGlowTex = new THREE.CanvasTexture(c);
  }
  return _streetLightGlowTex;
}
export const pondMeshes: THREE.Mesh[] = [];
export const pondDucks: { mesh: THREE.Group; cx: number; cz: number; radius: number; speed: number; angle: number }[] = [];

/** Reset shared arrays (call before rebuild) */
export function resetTileTracking(): void {
  nightEmissives.length = 0;
  windowMaterials.length = 0;
  streetLightMaterials.length = 0;
  pondMeshes.length = 0;
  pondDucks.length = 0;
  cemeteryGhosts.length = 0;
  fountainParticles.length = 0;
}

/** Build a 3D mesh for a single tile */
export function buildTileMesh(tile: Tile): THREE.Group {
  const group = new THREE.Group();

  switch (tile.type) {
    case "road-straight":
      group.add(createRoadStraight());
      break;
    case "road-turn":
      group.add(createRoadTurn());
      break;
    case "road-cross":
      group.add(createRoadCross());
      break;
    case "road-tee":
      group.add(createRoadTee());
      break;
    case "grass":
      group.add(createGrass());
      break;
    case "trees":
      group.add(createTrees());
      break;
    case "building":
      group.add(createBuilding(tile.roadAngle ?? 0));
      break;
    case "pond":
      group.add(createPond());
      break;
    case "park":
      group.add(createPark());
      break;
    case "farm":
      group.add(createFarm());
      break;
    case "garden":
      group.add(createGarden());
      break;
    case "construction":
      group.add(createConstruction());
      break;
    case "cemetery":
      group.add(createCemetery());
      break;
    case "school":
      group.add(createSchool(tile.roadAngle ?? 0));
      break;
    case "golf":
      group.add(createGolf());
      break;
  }

  group.userData.tileType = tile.type;
  // Buildings and schools use roadAngle for orientation (applied inside createBuilding/createSchool).
  // Don't also apply tile.rotation or they get double-rotated.
  const usesRoadAngle = tile.type === "building" || tile.type === "school";
  if (!usesRoadAngle) {
    group.rotation.y = -THREE.MathUtils.degToRad(tile.rotation);
  }
  return group;
}

let _roadNormalMap: THREE.DataTexture | null = null;
function getRoadNormalMap(): THREE.DataTexture {
  if (_roadNormalMap) return _roadNormalMap;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // Perturb normal slightly for asphalt grain
    const nx = (Math.random() - 0.5) * 0.3;
    const ny = (Math.random() - 0.5) * 0.3;
    const nz = 1.0;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    data[i * 4] = ((nx / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 1] = ((ny / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 2] = ((nz / len) * 0.5 + 0.5) * 255;
    data[i * 4 + 3] = 255;
  }
  _roadNormalMap = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  _roadNormalMap.wrapS = _roadNormalMap.wrapT = THREE.RepeatWrapping;
  _roadNormalMap.repeat.set(2, 2);
  _roadNormalMap.needsUpdate = true;
  return _roadNormalMap;
}

let _roadBumpMap: THREE.DataTexture | null = null;
function getRoadBumpMap(): THREE.DataTexture {
  if (_roadBumpMap) return _roadBumpMap;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // Coarse aggregate + fine grain
    const coarse = Math.random() > 0.85 ? 180 + Math.random() * 75 : 0;
    const fine = Math.random() * 40;
    const v = Math.min(255, coarse + fine);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  _roadBumpMap = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  _roadBumpMap.wrapS = _roadBumpMap.wrapT = THREE.RepeatWrapping;
  _roadBumpMap.repeat.set(2, 2);
  _roadBumpMap.needsUpdate = true;
  return _roadBumpMap;
}

function createBasePlane(color: number, rough = false): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
  const mat = rough
    ? new THREE.MeshStandardMaterial({
        color,
        side: THREE.DoubleSide,
        roughness: 0.98,
        metalness: 0.0,
        normalMap: getRoadNormalMap(),
        normalScale: new THREE.Vector2(0.2, 0.2),
        bumpMap: getRoadBumpMap(),
        bumpScale: 0.01,
      })
    : new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.005;
  return mesh;
}

// ==================== DECORATIVE HELPERS ====================

function addStopSign(g: THREE.Group, x: number, z: number): void {
  // Pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.12, 4),
    new THREE.MeshLambertMaterial({ color: 0x888888 })
  );
  pole.position.set(x, 0.06, z);
  g.add(pole);
  // Octagonal sign
  const sign = new THREE.Mesh(
    new THREE.CircleGeometry(0.018, 8),
    new THREE.MeshLambertMaterial({ color: 0xcc2222, side: THREE.DoubleSide })
  );
  sign.position.set(x, 0.12, z);
  sign.rotation.y = Math.random() * Math.PI;
  g.add(sign);
  // White border
  const border = new THREE.Mesh(
    new THREE.RingGeometry(0.014, 0.018, 8),
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  border.position.copy(sign.position);
  border.position.z += 0.001;
  border.rotation.y = sign.rotation.y;
  g.add(border);
}

function addTrashCan(g: THREE.Group, x: number, z: number): void {
  // Dark green/gray bin
  const color = Math.random() > 0.5 ? 0x335533 : 0x555555;
  const can = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.01, 0.035, 6),
    new THREE.MeshLambertMaterial({ color })
  );
  can.position.set(x, 0.0175, z);
  g.add(can);
  // Lid
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.004, 6),
    new THREE.MeshLambertMaterial({ color: color + 0x111111 })
  );
  lid.position.set(x, 0.037, z);
  g.add(lid);
}

function addBirdBath(g: THREE.Group, x: number, z: number): void {
  // Pedestal
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.012, 0.05, 6),
    new THREE.MeshLambertMaterial({ color: 0xaaaaaa })
  );
  pedestal.position.set(x, 0.025, z);
  g.add(pedestal);
  // Basin
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.015, 0.01, 8),
    new THREE.MeshLambertMaterial({ color: 0x999999 })
  );
  basin.position.set(x, 0.055, z);
  g.add(basin);
  // Water
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.003, 8),
    new THREE.MeshPhysicalMaterial({
      color: 0x4488cc, clearcoat: 1.0, roughness: 0.05,
      transparent: true, opacity: 0.7
    })
  );
  water.position.set(x, 0.058, z);
  g.add(water);
}

function addClothesline(g: THREE.Group, x1: number, z1: number, x2: number, z2: number): void {
  // Two poles
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
  for (const [px, pz] of [[x1, z1], [x2, z2]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 4), poleMat);
    pole.position.set(px, 0.05, pz);
    g.add(pole);
  }
  // Line (thin box between poles)
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.sqrt(dx * dx + dz * dz);
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(len, 0.002, 0.002),
    new THREE.MeshLambertMaterial({ color: 0xcccccc })
  );
  line.position.set((x1 + x2) / 2, 0.095, (z1 + z2) / 2);
  line.rotation.y = Math.atan2(dz, dx);
  g.add(line);
  // Hanging clothes (colored rectangles)
  const clothColors = [0xcc4444, 0x4444cc, 0xffffff, 0x44cc44, 0xcccc44, 0xff88cc];
  const clothCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < clothCount; i++) {
    const t = (i + 0.5) / clothCount;
    const cx = x1 + dx * t;
    const cz = z1 + dz * t;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.015 + Math.random() * 0.01, 0.02 + Math.random() * 0.015),
      new THREE.MeshLambertMaterial({
        color: clothColors[Math.floor(Math.random() * clothColors.length)],
        side: THREE.DoubleSide
      })
    );
    cloth.position.set(cx, 0.08, cz);
    cloth.rotation.y = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.3;
    g.add(cloth);
  }
}

function addStreetSign(g: THREE.Group, x: number, z: number): void {
  // Pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.14, 4),
    new THREE.MeshLambertMaterial({ color: 0x888888 })
  );
  pole.position.set(x, 0.07, z);
  g.add(pole);
  // Sign plate
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.015, 0.003),
    new THREE.MeshLambertMaterial({ color: 0x336633 })
  );
  sign.position.set(x, 0.13, z);
  sign.rotation.y = Math.random() * Math.PI;
  g.add(sign);
}

// ==================== ROAD TILES ====================

function addStreetLight(g: THREE.Group, x: number, z: number, armAngle = 0): void {
  // Pole
  const poleGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.22, 5);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(x, 0.11, z);
  g.add(pole);

  // Arm — rotatable via armAngle (radians around Y)
  const armDx = Math.cos(armAngle) * 0.04;
  const armDz = Math.sin(armAngle) * 0.04;
  const armGeo = new THREE.BoxGeometry(0.1, 0.012, 0.012);
  const arm = new THREE.Mesh(armGeo, poleMat);
  arm.position.set(x + armDx, 0.22, z + armDz);
  arm.rotation.y = armAngle;
  g.add(arm);

  // Lamp head
  const lampDx = Math.cos(armAngle) * 0.08;
  const lampDz = Math.sin(armAngle) * 0.08;
  const lampGeo = new THREE.SphereGeometry(0.025, 6, 6);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
  streetLightMaterials.push(lampMat);
  const lamp = new THREE.Mesh(lampGeo, lampMat);
  lamp.position.set(x + lampDx, 0.21, z + lampDz);
  g.add(lamp);

  // Glow sprite with radial gradient
  const glowMat = new THREE.SpriteMaterial({
    map: getStreetLightGlowTex(),
    color: 0xffdd66,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  streetLightMaterials.push(glowMat as any);
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.set(0.2, 0.2, 1);
  glowSprite.position.set(x + lampDx, 0.21, z + lampDz);
  g.add(glowSprite);
}

function createRoadStraight(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x555555, true));
  // Center line — dashed (pulled inward from edges for better tiling)
  const dashLen = 0.08;
  const gapLen = 0.06;
  const dashGeo = new THREE.BoxGeometry(0.05, 0.004, dashLen);
  for (let z = -0.35; z <= 0.35; z += dashLen + gapLen) {
    const dash = new THREE.Mesh(dashGeo, yellowLineMat);
    dash.position.set(0, 0.003, z);
    g.add(dash);
  }
  // Curbs
  for (const x of [-0.46, 0.46]) {
    const curbGeo = new THREE.BoxGeometry(0.02, 0.004, TILE_SIZE);
    const curbMat = whiteLineMat;
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(x, 0.003, 0);
    g.add(curb);
  }
  // Street light on one side
  if (Math.random() > 0.4) {
    addStreetLight(g, -0.38, Math.random() > 0.5 ? 0.2 : -0.2);
  }
  return g;
}

function createRoadTurn(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x555555, true));

  // Yellow center divider — segmented arc from -Z edge center (0,0,-0.5) to +X edge center (0.5,0,0)
  // Arc centered at inner corner (0.5, 0, -0.5), radius 0.5, from angle π to π/2
  const segments = 8;
  const dividerMat = yellowLineMat;
  const arcCX = 0.5, arcCZ = -0.5, arcR = 0.5;
  for (let i = 0; i < segments; i++) {
    const a0 = Math.PI - (Math.PI / 2) * (i / segments);
    const a1 = Math.PI - (Math.PI / 2) * ((i + 1) / segments);
    const amid = (a0 + a1) / 2;
    const arcLen = arcR * Math.abs(a1 - a0) * 0.5;
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.004, arcLen),
      dividerMat
    );
    seg.position.set(
      arcCX + arcR * Math.cos(amid),
      0.003,
      arcCZ + arcR * Math.sin(amid));
    seg.rotation.y = -(amid - Math.PI / 2);
    g.add(seg);
  }

  const curbMat = whiteLineMat;

  // Outer curbs — full length on both closed edges
  // South curb (+Z edge): from west curb (inclusive) to +X tile edge
  const southCurb = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.004, 0.02), curbMat);
  southCurb.position.set(0.015, 0.003, 0.46);
  g.add(southCurb);
  // West curb (-X edge): from -Z tile edge to south curb (inclusive)
  const westCurb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.97), curbMat);
  westCurb.position.set(-0.46, 0.003, -0.015);
  g.add(westCurb);

  // Inner curb arc — thin white quarter circle at the open corner
  // Inner curb arc — ShapeGeometry ring in XZ plane
  // Shape is drawn in XY, then rotated -PI/2 around X to lay flat
  // After rotation: shape X → world X, shape Y → world Z (negated by rotation)
  const innerR = 0.04;
  const outerR = innerR + 0.01;
  const innerRR = innerR - 0.01;
  const arcShape = new THREE.Shape();
  const pts = 16;
  // In shape space: use arcCX for X, -arcCZ for Y (since rotation flips Z)
  const sx = arcCX, sy = -arcCZ; // (0.5, 0.5)
  for (let i = 0; i <= pts; i++) {
    const angle = Math.PI - (Math.PI / 2) * (i / pts);
    const x = sx + outerR * Math.cos(angle);
    const y = sy - outerR * Math.sin(angle);
    if (i === 0) arcShape.moveTo(x, y); else arcShape.lineTo(x, y);
  }
  for (let i = pts; i >= 0; i--) {
    const angle = Math.PI - (Math.PI / 2) * (i / pts);
    arcShape.lineTo(sx + innerRR * Math.cos(angle), sy - innerRR * Math.sin(angle));
  }
  arcShape.closePath();
  const arcMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(arcShape),
    curbMat
  );
  arcMesh.rotation.x = -Math.PI / 2;
  arcMesh.position.y = 0.003;
  g.add(arcMesh);

  // Arc endpoints connect naturally with adjacent straight road curbs

  // Street light on outer corner
  if (Math.random() > 0.5) {
    addStreetLight(g, -0.36, 0.3);
  }

  return g;
}

function createRoadCross(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x555555, true));
  const dividerMat = yellowLineMat;
  // Short dashed center lines in each direction
  for (const rot of [0, Math.PI / 2]) {
    const lineGeo = new THREE.PlaneGeometry(0.04, 0.8);
    const line = new THREE.Mesh(lineGeo, dividerMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = rot;
    line.position.y = 0.003;
    g.add(line);
  }
  // Corner curb stubs — small L-shaped curbs at each corner
  const curbMat = whiteLineMat;
  for (const [cx, cz] of [[-0.42, -0.42], [-0.42, 0.42], [0.42, -0.42], [0.42, 0.42]]) {
    const stub = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.02), curbMat);
    stub.position.set(cx, 0.003, cz);
    g.add(stub);
  }

  // Stop sign at random corner
  addStopSign(g, Math.random() > 0.5 ? -0.42 : 0.42, Math.random() > 0.5 ? -0.42 : 0.42);

  return g;
}

function createRoadTee(): THREE.Group {
  // Default orientation: straight along Z (N-S), branch to +X (E). Closed on -X (W).
  const g = new THREE.Group();
  g.add(createBasePlane(0x555555, true));
  const dividerMat = yellowLineMat;

  // Center line along Z (north-south)
  const lineGeo = new THREE.PlaneGeometry(0.04, 0.8);
  const line = new THREE.Mesh(lineGeo, dividerMat);
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.003;
  g.add(line);

  // Branch line to +X (east)
  const branchGeo = new THREE.PlaneGeometry(0.4, 0.04);
  const branch = new THREE.Mesh(branchGeo, dividerMat.clone());
  branch.rotation.x = -Math.PI / 2;
  branch.position.set(0.2, 0.003, 0);
  g.add(branch);

  // Curb on the closed side (-X / west) — full length
  const curbMat = whiteLineMat;
  const westCurb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, TILE_SIZE), curbMat);
  westCurb.position.set(-0.42, 0.003, 0);
  g.add(westCurb);

  // Corner stubs on the open sides
  // NE and SE corners (where N-S road meets E branch)
  const neStub = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.02), curbMat);
  neStub.position.set(0.42, 0.03, -0.42);
  g.add(neStub);
  const seStub = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.02), curbMat);
  seStub.position.set(0.42, 0.03, 0.42);
  g.add(seStub);

  // White stop line across the branch entrance
  const stopLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.35, 0.06),
    whiteLineMat
  );
  stopLine.rotation.x = -Math.PI / 2;
  stopLine.position.set(0.15, 0.004, 0);
  g.add(stopLine);

  // White stop lines on the through road (N and S approaches)
  const stopLineN = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.35),
    whiteLineMat
  );
  stopLineN.rotation.x = -Math.PI / 2;
  stopLineN.position.set(0, 0.004, -0.35);
  g.add(stopLineN);

  const stopLineS = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.35),
    whiteLineMat
  );
  stopLineS.rotation.x = -Math.PI / 2;
  stopLineS.position.set(0, 0.004, 0.35);
  g.add(stopLineS);

  // Street sign at closed corner
  addStreetSign(g, -0.40, Math.random() > 0.5 ? -0.40 : 0.40);

  return g;
}

// ==================== NATURE TILES ====================

function createGrassBlade(): THREE.Mesh {
  // Thin tapered triangle blade
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.003, 0);
  shape.lineTo(0.001, 0.008 + Math.random() * 0.007);
  shape.lineTo(-0.001, 0.008 + Math.random() * 0.007);
  shape.lineTo(-0.003, 0);
  const geo = new THREE.ShapeGeometry(shape);
  const hue = 0.28 + Math.random() * 0.08;
  const lightness = 0.25 + Math.random() * 0.15;
  const mat = new THREE.MeshLambertMaterial({
    color: new THREE.Color().setHSL(hue, 0.7, lightness),
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

function createGrass(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));

  // Dense grass blades
  const bladeCount = 60 + Math.floor(Math.random() * 30);
  for (let i = 0; i < bladeCount; i++) {
    const blade = createGrassBlade();
    const x = (Math.random() - 0.5) * 0.85;
    const z = (Math.random() - 0.5) * 0.85;
    blade.position.set(x, 0, z);
    // Random rotation around Y for variety
    blade.rotation.y = Math.random() * Math.PI;
    // Slight lean
    blade.rotation.z = (Math.random() - 0.5) * 0.3;
    g.add(blade);
  }

  // A few cone tufts for volume
  for (let i = 0; i < 4; i++) {
    const x = (Math.random() - 0.5) * 0.7;
    const z = (Math.random() - 0.5) * 0.7;
    const height = 0.01 + Math.random() * 0.012;
    const tuftGeo = new THREE.ConeGeometry(0.018, height, 4);
    const tuftMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.3, 0.6, 0.28 + Math.random() * 0.15),
    });
    const tuft = new THREE.Mesh(tuftGeo, tuftMat);
    tuft.position.set(x, height / 2, z);
    g.add(tuft);
  }

  // Occasionally add flowers
  if (Math.random() > 0.4) {
    const flowerCount = 1 + Math.floor(Math.random() * 3);
    const flowerColors = [0xff6688, 0xffaa44, 0xcc66ff, 0xffff66, 0xff4466, 0x88ccff];
    for (let i = 0; i < flowerCount; i++) {
      const flowerGeo = new THREE.SphereGeometry(0.018, 5, 5);
      const flowerMat = new THREE.MeshLambertMaterial({
        color: flowerColors[Math.floor(Math.random() * flowerColors.length)],
      });
      const flower = new THREE.Mesh(flowerGeo, flowerMat);
      const stemH = 0.04 + Math.random() * 0.04;
      flower.position.set(
        (Math.random() - 0.5) * 0.6,
        stemH + 0.02,
        (Math.random() - 0.5) * 0.6
      );
      g.add(flower);
      // Thin stem
      const stemGeo = new THREE.CylinderGeometry(0.003, 0.003, stemH, 3);
      const stemMat = new THREE.MeshLambertMaterial({ color: 0x3a6b3a });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(flower.position.x, stemH / 2, flower.position.z);
      g.add(stem);
    }
  }
  // Bushes
  const bushCount = Math.floor(Math.random() * 3);
  for (let i = 0; i < bushCount; i++) {
    const bush = createBush();
    bush.position.set((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7);
    g.add(bush);
  }
  return g;
}

function createTrees(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));

  // Ground cover — grass blades
  const bladeCount = 30 + Math.floor(Math.random() * 20);
  for (let i = 0; i < bladeCount; i++) {
    const blade = createGrassBlade();
    blade.position.set((Math.random() - 0.5) * 0.85, 0, (Math.random() - 0.5) * 0.85);
    blade.rotation.y = Math.random() * Math.PI;
    blade.rotation.z = (Math.random() - 0.5) * 0.3;
    g.add(blade);
  }
  // A few flowers
  if (Math.random() > 0.3) {
    const flowerColors = [0xff6688, 0xffaa44, 0xcc66ff, 0xffff66, 0x88ccff];
    const fc = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < fc; i++) {
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 5, 5),
        new THREE.MeshLambertMaterial({ color: flowerColors[Math.floor(Math.random() * flowerColors.length)] })
      );
      const stemH = 0.04 + Math.random() * 0.04;
      flower.position.set((Math.random() - 0.5) * 0.7, stemH + 0.02, (Math.random() - 0.5) * 0.7);
      g.add(flower);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.003, 0.003, stemH, 3),
        new THREE.MeshLambertMaterial({ color: 0x3a6b3a })
      );
      stem.position.set(flower.position.x, stemH / 2, flower.position.z);
      g.add(stem);
    }
  }

  const count = 1 + Math.floor(Math.random() * 2);
  const treePlaced: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    // Find a position with minimum spacing from other trees
    let x = 0, z = 0;
    for (let attempt = 0; attempt < 10; attempt++) {
      x = (Math.random() - 0.5) * 0.6;
      z = (Math.random() - 0.5) * 0.6;
      const tooClose = treePlaced.some(t =>
        Math.hypot(t.x - x, t.z - z) < 0.3
      );
      if (!tooClose) break;
    }
    treePlaced.push({ x, z });
    const roll = Math.random();
    let tree: THREE.Group;
    if (roll < 0.33) {
      tree = createTree(); // pine — always green
    } else if (roll < 0.66) {
      const isFall = Math.random() > 0.6;
      tree = createDeciduousTree(isFall);
    } else {
      tree = createBushyTree();
    }
    tree.position.set(x, 0, z);
    tree.scale.setScalar(0.6 + Math.random() * 0.4);
    g.add(tree);
  }
  // Bushes around trees
  const bushCount = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < bushCount; i++) {
    const bush = createBush();
    bush.position.set((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7);
    g.add(bush);
  }
  return g;
}

function createTree(): THREE.Group {
  const tree = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.03, 0.05, 0.18, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4423 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.09;
  tree.add(trunk);

  const layers = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < layers; i++) {
    const r = 0.14 - i * 0.03;
    const h = 0.1 + Math.random() * 0.03;
    const foliageGeo = new THREE.ConeGeometry(r, h, 6);
    const hue = 0.25 + Math.random() * 0.08;
    const sat = 0.6 + Math.random() * 0.2;
    const light = 0.2 + i * 0.08;
    const foliageMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(hue, sat, light),
    });
    const foliage = new THREE.Mesh(foliageGeo, foliageMat);
    foliage.position.y = 0.18 + i * 0.07;
    tree.add(foliage);
  }
  return tree;
}

function createDeciduousTree(isFall = false): THREE.Group {
  const tree = new THREE.Group();
  tree.userData.isDeciduousTree = !isFall;
  const trunkGeo = new THREE.CylinderGeometry(0.025, 0.04, 0.16, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.08;
  tree.add(trunk);

  const canopyR = 0.1 + Math.random() * 0.06;
  const canopyGeo = new THREE.SphereGeometry(canopyR, 8, 6);
  let hue: number, sat: number, light: number;
  if (isFall) {
    const fallHues = [0.02, 0.05, 0.08, 0.12]; // red, orange, yellow-orange, gold
    hue = fallHues[Math.floor(Math.random() * fallHues.length)];
    sat = 0.7 + Math.random() * 0.3;
    light = 0.35 + Math.random() * 0.15;
  } else {
    hue = 0.25 + Math.random() * 0.1;
    sat = 0.5 + Math.random() * 0.3;
    light = 0.25 + Math.random() * 0.15;
  }
  const canopyMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color().setHSL(hue, sat, light),
  });
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.y = 0.2 + canopyR * 0.3;
  canopy.scale.y = 0.8 + Math.random() * 0.4; // slight oval
  tree.add(canopy);

  // Green trees can have flowers or fruit
  if (!isFall && Math.random() > 0.3) {
    const isFruit = Math.random() > 0.5;
    const dotCount = isFruit ? 4 + Math.floor(Math.random() * 5) : 6 + Math.floor(Math.random() * 6);
    const dotColors = isFruit
      ? [0xff3333, 0xff6600, 0xffcc00] // apples, oranges, lemons
      : [0xff88cc, 0xffffff, 0xffaadd, 0xff66aa, 0xccaaff]; // blossoms
    const dotSize = isFruit ? 0.018 : 0.014;
    for (let i = 0; i < dotCount; i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(dotSize + Math.random() * 0.006, 5, 5),
        new THREE.MeshLambertMaterial({ color: dotColors[Math.floor(Math.random() * dotColors.length)] })
      );
      // Place on canopy surface
      const a = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const surfaceR = canopyR * 0.95;
      dot.position.set(
        Math.sin(phi) * Math.cos(a) * surfaceR,
        canopy.position.y + Math.cos(phi) * surfaceR * (canopy.scale.y || 1),
        Math.sin(phi) * Math.sin(a) * surfaceR
      );
      tree.add(dot);
    }
  }

  return tree;
}

function createBushyTree(): THREE.Group {
  const tree = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.02, 0.035, 0.12, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5230 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.06;
  tree.add(trunk);

  const sphereCount = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < sphereCount; i++) {
    const r = 0.06 + Math.random() * 0.04;
    const geo = new THREE.SphereGeometry(r, 6, 5);
    const hue = 0.25 + Math.random() * 0.08;
    const mat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(hue, 0.6 + Math.random() * 0.2, 0.22 + Math.random() * 0.12),
    });
    const sphere = new THREE.Mesh(geo, mat);
    sphere.position.set(
      (Math.random() - 0.5) * 0.06,
      0.14 + i * 0.04 + Math.random() * 0.02,
      (Math.random() - 0.5) * 0.06,
    );
    tree.add(sphere);
  }
  return tree;
}

function createBush(): THREE.Group {
  const bush = new THREE.Group();
  const count = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    const r = 0.03 + Math.random() * 0.03;
    const geo = new THREE.SphereGeometry(r, 5, 4);
    const hue = 0.25 + Math.random() * 0.1;
    const mat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(hue, 0.6 + Math.random() * 0.2, 0.2 + Math.random() * 0.12),
    });
    const sphere = new THREE.Mesh(geo, mat);
    sphere.position.set((Math.random() - 0.5) * 0.04, r * 0.7, (Math.random() - 0.5) * 0.04);
    bush.add(sphere);
  }
  // Occasional tiny flowers on bush
  if (Math.random() > 0.6) {
    const fc = 2 + Math.floor(Math.random() * 3);
    const colors = [0xff88aa, 0xffaacc, 0xffffff, 0xffff88];
    for (let i = 0; i < fc; i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.008, 4, 4),
        new THREE.MeshLambertMaterial({ color: colors[Math.floor(Math.random() * colors.length)] })
      );
      const a = Math.random() * Math.PI * 2;
      const r2 = 0.02 + Math.random() * 0.02;
      dot.position.set(Math.cos(a) * r2, 0.04 + Math.random() * 0.03, Math.sin(a) * r2);
      bush.add(dot);
    }
  }
  return bush;
}

// ==================== BUILDING TILES ====================

function createBuilding(roadAngle: number): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x888888));

  // Decide: commercial building or residential house
  const isHouse = Math.random() > 0.5;

  // Wrap all content so we can rotate to face the road
  const content = new THREE.Group();
  if (isHouse) {
    createHouse(content);
    // roadAngle already points toward the road; house front is +Z so add π to face it
    content.rotation.y = roadAngle;
  } else {
    createCommercialBuilding(content);
    // Commercial front is -Z, offset by π from roadAngle
    content.rotation.y = Math.PI + roadAngle;
  }
  g.add(content);

  // DEBUG: red arrow showing front direction (hidden)
  // const arrow = new THREE.Mesh(
  //   new THREE.ConeGeometry(0.05, 0.15, 4),
  //   new THREE.MeshBasicMaterial({ color: 0xff0000 })
  // );
  // arrow.position.set(0, 0.4, 0);
  // arrow.rotation.x = Math.PI / 2;
  // const arrowWrap = new THREE.Group();
  // arrowWrap.rotation.y = roadAngle;
  // arrowWrap.add(arrow);
  // g.add(arrowWrap);

  return g;
}

function createCommercialBuilding(g: THREE.Group): void {
  // --- Building style selection ---
  const styles = ['glass', 'brick', 'concrete', 'modern'] as const;
  const style = styles[Math.floor(Math.random() * styles.length)];

  const stylePalettes: Record<string, number[]> = {
    glass:    [0x88bbdd, 0x6699cc, 0x77aacc, 0x99ccee, 0xaaddff],
    brick:    [0xaa5533, 0x994422, 0xbb6644, 0x885533, 0xcc7755],
    concrete: [0xaaaaaa, 0x999999, 0xbbbbbb, 0x888888, 0xcccccc],
    modern:   [0xeeeeee, 0xdddddd, 0xf5f5f5, 0xccccdd, 0xe0e0e0],
  };
  const palette = stylePalettes[style];
  const buildColor = palette[Math.floor(Math.random() * palette.length)];

  // --- Decide if we do a dual-building layout ---
  const doDual = Math.random() < 0.25;

  interface BldgInfo { w: number; h: number; d: number; ox: number; oz: number; }
  const buildings: BldgInfo[] = [];

  if (doDual) {
    // Two smaller buildings offset from each other
    const h1 = 0.12 + Math.random() * 0.2;
    const h2 = 0.12 + Math.random() * 0.2;
    const w1 = 0.15 + Math.random() * 0.1;
    const d1 = 0.2 + Math.random() * 0.1;
    const w2 = 0.15 + Math.random() * 0.1;
    const d2 = 0.2 + Math.random() * 0.1;
    buildings.push({ w: w1, h: h1, d: d1, ox: -0.15, oz: -0.05 });
    buildings.push({ w: w2, h: h2, d: d2, ox: 0.12, oz: 0.08 });
  } else {
    // Single building with dramatic height variation
    const h = style === 'glass' ? 0.25 + Math.random() * 0.45
            : style === 'modern' ? 0.2 + Math.random() * 0.35
            : 0.12 + Math.random() * 0.3;
    const w = 0.25 + Math.random() * 0.2;
    const d = 0.25 + Math.random() * 0.2;
    buildings.push({ w, h, d, ox: 0, oz: 0.02 });
  }

  let tallestH = 0;
  let tallestIdx = 0;

  buildings.forEach((b, idx) => {
    if (b.h > tallestH) { tallestH = b.h; tallestIdx = idx; }

    const buildMat = new THREE.MeshLambertMaterial({ color: buildColor });
    const building = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), buildMat);
    building.position.set(b.ox, b.h / 2, b.oz);
    g.add(building);

    // --- Flat roof with ledge ---
    const roofGeo = new THREE.BoxGeometry(b.w + 0.03, 0.02, b.d + 0.03);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x556666 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(b.ox, b.h + 0.01, b.oz);
    g.add(roof);

    // =====================
    // ROOFTOP DETAILS
    // =====================

    // AC unit cluster (2-3 units)
    if (Math.random() > 0.3) {
      const acMat = new THREE.MeshLambertMaterial({ color: 0x999999 });
      const numAC = 2 + Math.floor(Math.random() * 2);
      const clusterX = b.ox + (Math.random() - 0.5) * b.w * 0.4;
      const clusterZ = b.oz + (Math.random() - 0.5) * b.d * 0.4;
      for (let i = 0; i < numAC; i++) {
        const acSize = 0.03 + Math.random() * 0.03;
        const ac = new THREE.Mesh(
          new THREE.BoxGeometry(acSize, acSize * 0.7, acSize),
          acMat
        );
        ac.position.set(
          clusterX + (i - numAC / 2) * 0.045,
          b.h + 0.02 + acSize * 0.35,
          clusterZ
        );
        g.add(ac);
      }
    }

    // Antenna
    if (Math.random() > 0.5) {
      const antennaGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.12, 4);
      const antennaMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
      const antenna = new THREE.Mesh(antennaGeo, antennaMat);
      const ax = b.ox + (Math.random() - 0.5) * b.w * 0.4;
      const az = b.oz + (Math.random() - 0.5) * b.d * 0.4;
      antenna.position.set(ax, b.h + 0.08, az);
      g.add(antenna);
      const blinkerMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const blinker = new THREE.Mesh(new THREE.SphereGeometry(0.008, 4, 4), blinkerMat);
      blinker.position.set(ax, b.h + 0.14, az);
      g.add(blinker);
    }

    // Water tank (cylinder on stilts)
    if (Math.random() > 0.6) {
      const tankMat = new THREE.MeshLambertMaterial({ color: 0x777777 });
      const tankR = 0.025 + Math.random() * 0.015;
      const tankH = 0.04;
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(tankR, tankR, tankH, 8),
        tankMat
      );
      const tx = b.ox + (Math.random() - 0.5) * b.w * 0.3;
      const tz = b.oz + (Math.random() - 0.5) * b.d * 0.3;
      const stiltsH = 0.03;
      tank.position.set(tx, b.h + stiltsH + tankH / 2 + 0.02, tz);
      g.add(tank);
      // Stilts (4 legs)
      const legMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
      for (let li = 0; li < 4; li++) {
        const angle = (li / 4) * Math.PI * 2;
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.003, 0.003, stiltsH, 4),
          legMat
        );
        leg.position.set(
          tx + Math.cos(angle) * tankR * 0.7,
          b.h + stiltsH / 2 + 0.02,
          tz + Math.sin(angle) * tankR * 0.7
        );
        g.add(leg);
      }
    }

    // Satellite dish
    if (Math.random() > 0.7) {
      const dishMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
      const dish = new THREE.Mesh(
        new THREE.CircleGeometry(0.02, 8),
        dishMat
      );
      dish.position.set(
        b.ox + (Math.random() - 0.5) * b.w * 0.3,
        b.h + 0.04,
        b.oz + (Math.random() - 0.5) * b.d * 0.3
      );
      dish.rotation.x = -Math.PI * 0.3;
      dish.rotation.y = Math.random() * Math.PI * 2;
      g.add(dish);
      // Dish post
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.003, 0.003, 0.03, 4),
        new THREE.MeshLambertMaterial({ color: 0x888888 })
      );
      post.position.set(dish.position.x, b.h + 0.025, dish.position.z);
      g.add(post);
    }

    // Rooftop garden (green patch with bushes)
    if (Math.random() > 0.7 && b.w > 0.25) {
      const gardenMat = new THREE.MeshLambertMaterial({ color: 0x44aa44 });
      const gw = b.w * 0.35;
      const gd = b.d * 0.35;
      const garden = new THREE.Mesh(
        new THREE.BoxGeometry(gw, 0.005, gd),
        gardenMat
      );
      const gx = b.ox + (Math.random() - 0.5) * b.w * 0.3;
      const gz = b.oz + (Math.random() - 0.5) * b.d * 0.3;
      garden.position.set(gx, b.h + 0.025, gz);
      g.add(garden);
      // Tiny bushes on garden
      for (let bi = 0; bi < 3; bi++) {
        const bush = createBush();
        bush.scale.setScalar(0.3);
        bush.position.set(
          gx + (Math.random() - 0.5) * gw * 0.6,
          b.h + 0.035,
          gz + (Math.random() - 0.5) * gd * 0.6
        );
        g.add(bush);
      }
    }

    // Helipad on tallest building (if tall enough)
    if (idx === tallestIdx && b.h > 0.35 && Math.random() > 0.4) {
      // Circle
      const padMat = new THREE.MeshLambertMaterial({ color: 0xffff00 });
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(0.04, 0.05, 16),
        padMat
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(b.ox, b.h + 0.025, b.oz);
      g.add(pad);
      // H marking (two vertical bars + crossbar)
      const hMat = new THREE.MeshLambertMaterial({ color: 0xffff00 });
      const hBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.001, 0.04), hMat);
      hBar1.position.set(b.ox - 0.012, b.h + 0.026, b.oz);
      g.add(hBar1);
      const hBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.001, 0.04), hMat);
      hBar2.position.set(b.ox + 0.012, b.h + 0.026, b.oz);
      g.add(hBar2);
      const hCross = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.001, 0.006), hMat);
      hCross.position.set(b.ox, b.h + 0.026, b.oz);
      g.add(hCross);
    }

    // =====================
    // GROUND LEVEL DETAILS
    // =====================

    // Entry door on front face (negative Z side)
    const doorMat = new THREE.MeshLambertMaterial({ color: 0x443322 });
    const doorW = 0.04;
    const doorH = 0.06;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
    door.position.set(b.ox, doorH / 2, b.oz - b.d / 2 - 0.001);
    g.add(door);

    // Awning/canopy over entrance
    if (Math.random() > 0.3) {
      const awningColors = [0xcc3333, 0x3366cc, 0x33aa55, 0xeeaa22, 0x884488];
      const awningMat = new THREE.MeshLambertMaterial({
        color: awningColors[Math.floor(Math.random() * awningColors.length)],
      });
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(doorW + 0.03, 0.005, 0.03),
        awningMat
      );
      awning.position.set(b.ox, doorH + 0.005, b.oz - b.d / 2 - 0.015);
      g.add(awning);
    }

    // Signage on building front
    if (Math.random() > 0.25) {
      const signColors = [0xff4444, 0x4488ff, 0x44cc44, 0xffaa00, 0xff66cc, 0xffffff];
      const signMat = new THREE.MeshBasicMaterial({
        color: signColors[Math.floor(Math.random() * signColors.length)],
      });
      const signW = 0.06 + Math.random() * 0.06;
      const signH = 0.02 + Math.random() * 0.015;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
      const signY = Math.min(b.h * 0.7, b.h - 0.03);
      sign.position.set(b.ox, signY, b.oz - b.d / 2 - 0.001);
      g.add(sign);
      windowMaterials.push(signMat); // glow at night
    }

    // Windows
    addWindows(g, b.w, b.h, b.d, new THREE.Vector3(b.ox, 0, b.oz));
  });

  // =====================
  // PARKING AREA
  // =====================
  // Place parking on one side of the building(s)
  const parkSide = Math.random() > 0.5 ? 1 : -1;
  const mainB = buildings[0];
  const parkX = mainB.ox + parkSide * (mainB.w / 2 + 0.08);
  const parkZ = mainB.oz;

  // Dark parking surface
  const parkSurfaceMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
  const parkW = 0.12;
  const parkD = 0.18;
  const parkSurface = new THREE.Mesh(
    new THREE.BoxGeometry(parkW, 0.002, parkD),
    parkSurfaceMat
  );
  parkSurface.position.set(parkX, 0.002, parkZ);
  g.add(parkSurface);

  // Parking space lines + parked cars
  const numSpaces = 2 + Math.floor(Math.random() * 3);
  const lineMat = whiteLineMat;
  const carColors = [0xcc2222, 0x2255cc, 0x222222, 0xeeeeee, 0x44aa44, 0xcccc22];
  const spaceLen = parkD / numSpaces;

  for (let i = 0; i <= numSpaces; i++) {
    const lineZ = parkZ - parkD / 2 + i * spaceLen;
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(parkW * 0.8, 0.001, 0.004),
      lineMat
    );
    line.position.set(parkX, 0.004, lineZ);
    g.add(line);
  }

  // Parked cars (tiny colored boxes in some spaces)
  for (let i = 0; i < numSpaces; i++) {
    if (Math.random() > 0.55) continue;
    const carMat = new THREE.MeshLambertMaterial({
      color: carColors[Math.floor(Math.random() * carColors.length)],
    });
    const car = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.02, spaceLen * 0.65),
      carMat
    );
    car.position.set(
      parkX,
      0.013,
      parkZ - parkD / 2 + (i + 0.5) * spaceLen
    );
    g.add(car);
  }

  // Light pole in parking area
  // Arm points toward parking center
  const armAngle = Math.atan2(parkZ - (parkZ - parkD / 2 - 0.02), 0) || Math.PI / 2;
  addStreetLight(g, parkX, parkZ - parkD / 2 - 0.02, armAngle);

  // =====================
  // SIDEWALK along front
  // =====================
  const swMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
  const sw = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 0.8, 0.003, 0.06),
    swMat
  );
  sw.position.set(0, 0.002, -TILE_SIZE * 0.4);
  g.add(sw);

  // =====================
  // DUMPSTER behind building
  // =====================
  if (Math.random() > 0.4) {
    const dumpMat = new THREE.MeshLambertMaterial({ color: 0x334433 });
    const dumpster = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.035, 0.035),
      dumpMat
    );
    dumpster.position.set(
      mainB.ox + (Math.random() - 0.5) * 0.1,
      0.0175,
      mainB.oz + mainB.d / 2 + 0.04
    );
    g.add(dumpster);
  }
}

function addWindows(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  buildingPos: THREE.Vector3
): void {
  const windowMat = new THREE.MeshBasicMaterial({
    color: 0x112233,
    transparent: true,
    opacity: 0.7,
  });
  windowMaterials.push(windowMat);

  const rows = Math.max(1, Math.floor(h / 0.1));
  const cols = Math.max(1, Math.floor(w / 0.1));
  const winW = 0.04;
  const winH = 0.04;

  // Front and back faces
  for (const zSide of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Math.random() > 0.7) continue; // some windows missing
        const wx = ((c + 0.5) / cols - 0.5) * w * 0.8;
        const wy = ((r + 0.5) / rows) * h * 0.8 + h * 0.1;
        const wz = zSide * (d / 2 + 0.001);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), windowMat);
        win.position.set(
          buildingPos.x + wx,
          wy,
          buildingPos.z + wz
        );
        if (zSide < 0) win.rotation.y = Math.PI;
        g.add(win);
      }
    }
  }

  // Side faces
  for (const xSide of [-1, 1]) {
    const sideCols = Math.max(1, Math.floor(d / 0.1));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < sideCols; c++) {
        if (Math.random() > 0.7) continue;
        const wz = ((c + 0.5) / sideCols - 0.5) * d * 0.8;
        const wy = ((r + 0.5) / rows) * h * 0.8 + h * 0.1;
        const wx = xSide * (w / 2 + 0.001);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), windowMat);
        win.position.set(buildingPos.x + wx, wy, buildingPos.z + wz);
        win.rotation.y = xSide > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(win);
      }
    }
  }
}

function createHouse(g: THREE.Group): void {
  const h = 0.12 + Math.random() * 0.08;
  const w = 0.28 + Math.random() * 0.12;
  const d = 0.3 + Math.random() * 0.1;

  // House body — varied colors including some colorful ones
  const houseColors = [0xddccaa, 0xccbbaa, 0xeeddcc, 0xbbaa99, 0xddddcc,
    0xc8d8c8, 0xd4c4b0, 0xccd0dd, 0xe0d0c0, 0xb8c8d8];
  const houseMat = new THREE.MeshLambertMaterial({
    color: houseColors[Math.floor(Math.random() * houseColors.length)],
  });
  const house = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), houseMat);
  house.position.y = h / 2;
  g.add(house);

  // Pitched roof
  const roofH = 0.08 + Math.random() * 0.06;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w / 2 - 0.02, 0);
  roofShape.lineTo(0, roofH);
  roofShape.lineTo(w / 2 + 0.02, 0);
  roofShape.lineTo(-w / 2 - 0.02, 0);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: d + 0.04,
    bevelEnabled: false,
  });
  const roofColors = [0x883322, 0x664433, 0x555555, 0x774422, 0x445566, 0x336644];
  const roofMat = new THREE.MeshLambertMaterial({
    color: roofColors[Math.floor(Math.random() * roofColors.length)],
  });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.set(0, h, -d / 2 - 0.02);
  g.add(roof);

  // Chimney (60% chance)
  if (Math.random() > 0.4) {
    const chimW = 0.03 + Math.random() * 0.02;
    const chimH = 0.06 + Math.random() * 0.04;
    const chimGeo = new THREE.BoxGeometry(chimW, chimH, chimW);
    const chimMat = new THREE.MeshLambertMaterial({
      color: [0x884433, 0x775544, 0x663333][Math.floor(Math.random() * 3)],
    });
    const chimney = new THREE.Mesh(chimGeo, chimMat);
    const chimX = (Math.random() > 0.5 ? 1 : -1) * (w * 0.25 + Math.random() * w * 0.1);
    chimney.position.set(chimX, h + roofH * 0.5 + chimH / 2, -Math.random() * d * 0.3);
    chimney.userData.isChimney = true;
    g.add(chimney);
    // Chimney cap
    const capGeo = new THREE.BoxGeometry(chimW + 0.01, 0.008, chimW + 0.01);
    const cap = new THREE.Mesh(capGeo, chimMat);
    cap.position.set(chimX, h + roofH * 0.5 + chimH + 0.004, chimney.position.z);
    g.add(cap);
    // Dark flue opening on top of chimney
    const flueGeo = new THREE.PlaneGeometry(chimW * 0.65, chimW * 0.65);
    const flue = new THREE.Mesh(flueGeo, new THREE.MeshLambertMaterial({ color: 0x111111 }));
    flue.rotation.x = -Math.PI / 2;
    flue.position.set(chimX, h + roofH * 0.5 + chimH + 0.009, chimney.position.z);
    g.add(flue);
  }

  // Solar panels (30% chance)
  if (Math.random() < 0.3) {
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0x1a2744,
      roughness: 0.15,
      metalness: 0.6,
    });
    const panelW = w * 0.35;
    const panelD = d * 0.3;
    // Place 2-3 panels on one side of the roof slope
    const panelCount = 2 + Math.floor(Math.random() * 2);
    const slopeAngle = Math.atan2(roofH, w / 2);
    const side = Math.random() > 0.5 ? 1 : -1; // left or right slope
    for (let p = 0; p < panelCount; p++) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(panelW, 0.005, panelD),
        panelMat
      );
      // Position along roof slope
      const slopeX = side * w * 0.22;
      const slopeY = h + roofH * 0.35 + 0.01;
      const pz = -d * 0.15 + (p - (panelCount - 1) / 2) * (panelD + 0.01);
      panel.position.set(slopeX, slopeY, pz);
      panel.rotation.z = -side * slopeAngle * 0.7;
      g.add(panel);
      // Grid lines on panel
      const gridLine = new THREE.Mesh(
        new THREE.BoxGeometry(panelW, 0.006, 0.002),
        new THREE.MeshLambertMaterial({ color: 0x334466 })
      );
      gridLine.position.copy(panel.position);
      gridLine.position.y += 0.003;
      gridLine.rotation.z = panel.rotation.z;
      g.add(gridLine);
    }
  }

  // Door — varied styles
  const doorColors = [0x663311, 0x884422, 0x553322, 0x993333, 0x334466];
  const doorMat = new THREE.MeshLambertMaterial({
    color: doorColors[Math.floor(Math.random() * doorColors.length)],
  });
  const doorW = 0.04 + Math.random() * 0.02;
  const doorH = 0.07 + Math.random() * 0.02;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), doorMat);
  const doorX = (Math.random() - 0.5) * w * 0.4;
  door.position.set(doorX, doorH / 2, d / 2 + 0.002);
  g.add(door);

  // Door knob
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.004, 4, 4),
    new THREE.MeshBasicMaterial({ color: 0xccaa44 })
  );
  knob.position.set(doorX + doorW * 0.3, doorH * 0.45, d / 2 + 0.005);
  g.add(knob);

  // Doorstep
  const stepGeo = new THREE.BoxGeometry(doorW + 0.02, 0.01, 0.02);
  const stepMat = new THREE.MeshLambertMaterial({ color: 0x999999 });
  const step = new THREE.Mesh(stepGeo, stepMat);
  step.position.set(doorX, 0.005, d / 2 + 0.01);
  g.add(step);

  // Walkway from door to tile edge
  const walkMat = new THREE.MeshLambertMaterial({ color: 0xaaaaaa });
  const walkSegments = 3 + Math.floor(Math.random() * 3);
  const walkStart = d / 2 + 0.02;
  const walkEnd = 0.48;
  for (let i = 0; i < walkSegments; i++) {
    const t = i / walkSegments;
    const sz = walkEnd - walkStart;
    const segGeo = new THREE.BoxGeometry(0.04, 0.005, sz / walkSegments * 0.7);
    const seg = new THREE.Mesh(segGeo, walkMat);
    seg.position.set(doorX, 0.003, walkStart + t * sz + sz / walkSegments * 0.35);
    g.add(seg);
  }

  // Driveway (40% chance, on the side)
  if (Math.random() > 0.6) {
    const driveX = (Math.random() > 0.5 ? 1 : -1) * (w / 2 + 0.04);
    const driveMat = new THREE.MeshLambertMaterial({ color: 0x777777 });
    const driveGeo = new THREE.BoxGeometry(0.08, 0.003, 0.5);
    const drive = new THREE.Mesh(driveGeo, driveMat);
    drive.position.set(driveX, 0.002, 0.24);
    g.add(drive);
  }

  // House windows (warm glow at night)
  const winMat = new THREE.MeshBasicMaterial({
    color: 0x223344,
    transparent: true,
    opacity: 0.7,
  });
  windowMaterials.push(winMat);
  // Front windows
  const frontWinCount = w > 0.32 ? 3 : 2;
  const winSpacing = w / (frontWinCount + 1);
  for (let i = 1; i <= frontWinCount; i++) {
    const wx = -w / 2 + winSpacing * i;
    if (Math.abs(wx - doorX) < 0.04) continue; // skip if overlaps door
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.035), winMat);
    win.position.set(wx, h * 0.6, d / 2 + 0.002);
    g.add(win);
  }
  // Side windows
  if (Math.random() > 0.3) {
    const sideWinMat = new THREE.MeshBasicMaterial({
      color: 0x223344, transparent: true, opacity: 0.7,
    });
    windowMaterials.push(sideWinMat);
    const side = Math.random() > 0.5 ? 1 : -1;
    for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.035), sideWinMat);
      win.rotation.y = Math.PI / 2;
      win.position.set(side * (w / 2 + 0.002), h * 0.6, -d * 0.2 + i * 0.1);
      g.add(win);
    }
  }

  // Front yard bush (50% chance)
  if (Math.random() > 0.5) {
    const bushCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < bushCount; i++) {
      const bush = createBush();
      const bx = (Math.random() > 0.5 ? 1 : -1) * (w / 2 + 0.02 + Math.random() * 0.06);
      bush.position.set(bx, 0, d / 2 - 0.05 + Math.random() * 0.1);
      g.add(bush);
    }
  }

  // Mailbox (30% chance)
  if (Math.random() > 0.7) {
    const mbX = doorX + (Math.random() > 0.5 ? 0.1 : -0.1);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.08, 4), poleMat);
    pole.position.set(mbX, 0.04, 0.42);
    g.add(pole);
    const boxMat = new THREE.MeshLambertMaterial({
      color: [0x3355aa, 0xaa3333, 0x228833, 0x888888][Math.floor(Math.random() * 4)],
    });
    const mb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.02), boxMat);
    mb.position.set(mbX, 0.09, 0.42);
    g.add(mb);
  }

  // Trash can by the curb (40% chance)
  if (Math.random() < 0.4) {
    const tcX = (Math.random() - 0.5) * 0.3;
    addTrashCan(g, tcX, 0.44);
  }

  // Clothesline in backyard (25% chance)
  if (Math.random() < 0.25) {
    const clx = (Math.random() - 0.5) * 0.2;
    addClothesline(g, clx - 0.1, -0.35, clx + 0.1, -0.35);
  }

  // === NEW FEATURES ===

  // Shutters on front windows (match roof color)
  {
    const shutterMat = new THREE.MeshLambertMaterial({ color: roofMat.color.getHex() });
    const winSpacing2 = w / (frontWinCount + 1);
    for (let i = 1; i <= frontWinCount; i++) {
      const wx = -w / 2 + winSpacing2 * i;
      if (Math.abs(wx - doorX) < 0.04) continue;
      // Left shutter
      const sL = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.038), shutterMat);
      sL.position.set(wx - 0.024, h * 0.6, d / 2 + 0.002);
      g.add(sL);
      // Right shutter
      const sR = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.038), shutterMat);
      sR.position.set(wx + 0.024, h * 0.6, d / 2 + 0.002);
      g.add(sR);
    }
  }

  // Garage (30% chance)
  if (Math.random() < 0.3) {
    const gSide = Math.random() > 0.5 ? 1 : -1;
    const gW = 0.12 + Math.random() * 0.04;
    const gH = h * 0.8;
    const gD = d * 0.7;
    const garageMat = new THREE.MeshLambertMaterial({ color: houseMat.color.getHex() });
    const garage = new THREE.Mesh(new THREE.BoxGeometry(gW, gH, gD), garageMat);
    garage.position.set(gSide * (w / 2 + gW / 2), gH / 2, 0);
    g.add(garage);
    // Garage roof (flat)
    const grMat = new THREE.MeshLambertMaterial({ color: roofMat.color.getHex() });
    const gr = new THREE.Mesh(new THREE.BoxGeometry(gW + 0.02, 0.015, gD + 0.02), grMat);
    gr.position.set(gSide * (w / 2 + gW / 2), gH + 0.007, 0);
    g.add(gr);
    // Garage door
    const gdMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
    const gd = new THREE.Mesh(new THREE.PlaneGeometry(gW * 0.7, gH * 0.75), gdMat);
    gd.position.set(gSide * (w / 2 + gW / 2), gH * 0.4, gD / 2 + 0.002);
    g.add(gd);
  }

  // Porch (40% chance)
  if (Math.random() < 0.4) {
    const porchW = doorW + 0.08;
    const porchD = 0.06;
    const porchH = doorH + 0.02;
    const porchMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
    // Two pillars
    const pillarGeo = new THREE.CylinderGeometry(0.006, 0.006, porchH, 6);
    const pL = new THREE.Mesh(pillarGeo, porchMat);
    pL.position.set(doorX - porchW / 2, porchH / 2, d / 2 + porchD);
    g.add(pL);
    const pR = new THREE.Mesh(pillarGeo, porchMat);
    pR.position.set(doorX + porchW / 2, porchH / 2, d / 2 + porchD);
    g.add(pR);
    // Porch roof
    const prGeo = new THREE.BoxGeometry(porchW + 0.02, 0.01, porchD + 0.02);
    const pr = new THREE.Mesh(prGeo, new THREE.MeshLambertMaterial({ color: roofMat.color.getHex() }));
    pr.position.set(doorX, porchH, d / 2 + porchD / 2);
    g.add(pr);
    // Porch light (small glowing sphere)
    const plMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
    streetLightMaterials.push(plMat);
    const pl = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), plMat);
    pl.position.set(doorX, porchH - 0.02, d / 2 + porchD);
    g.add(pl);
    // Porch floor
    const pf = new THREE.Mesh(new THREE.BoxGeometry(porchW, 0.005, porchD), new THREE.MeshLambertMaterial({ color: 0x999999 }));
    pf.position.set(doorX, 0.003, d / 2 + porchD / 2);
    g.add(pf);
  }

  // Second story (20% chance)
  if (Math.random() < 0.2) {
    const s2W = w * 0.8;
    const s2H = h * 0.7;
    const s2D = d * 0.7;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(s2W, s2H, s2D), houseMat);
    s2.position.set(0, h + s2H / 2, -d * 0.1);
    g.add(s2);
    // Second story roof
    const s2RoofH = 0.05;
    const s2RoofShape = new THREE.Shape();
    s2RoofShape.moveTo(-s2W / 2 - 0.01, 0);
    s2RoofShape.lineTo(0, s2RoofH);
    s2RoofShape.lineTo(s2W / 2 + 0.01, 0);
    s2RoofShape.lineTo(-s2W / 2 - 0.01, 0);
    const s2RoofGeo = new THREE.ExtrudeGeometry(s2RoofShape, { depth: s2D + 0.02, bevelEnabled: false });
    const s2Roof = new THREE.Mesh(s2RoofGeo, roofMat);
    s2Roof.position.set(0, h + s2H, -d * 0.1 - s2D / 2 - 0.01);
    g.add(s2Roof);
    // Second story windows
    const s2WinMat = new THREE.MeshBasicMaterial({ color: 0x223344, transparent: true, opacity: 0.7 });
    windowMaterials.push(s2WinMat);
    const s2WinCount = s2W > 0.25 ? 2 : 1;
    const s2Spacing = s2W / (s2WinCount + 1);
    for (let i = 1; i <= s2WinCount; i++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), s2WinMat);
      win.position.set(-s2W / 2 + s2Spacing * i, h + s2H * 0.55, -d * 0.1 + s2D / 2 + 0.002);
      g.add(win);
    }
  }

  // Bay window (25% chance)
  if (Math.random() < 0.25) {
    const bwW = 0.06;
    const bwH = 0.04;
    const bwD = 0.025;
    const bwX = doorX + (Math.random() > 0.5 ? 1 : -1) * (doorW + 0.04 + Math.random() * 0.03);
    if (Math.abs(bwX) < w / 2 - 0.02) {
      const bwMat = new THREE.MeshLambertMaterial({ color: houseMat.color.getHex() });
      const bw = new THREE.Mesh(new THREE.BoxGeometry(bwW, bwH, bwD), bwMat);
      bw.position.set(bwX, h * 0.55, d / 2 + bwD / 2);
      g.add(bw);
      // Bay window glass
      const bwGlass = new THREE.MeshBasicMaterial({ color: 0x223344, transparent: true, opacity: 0.7 });
      windowMaterials.push(bwGlass);
      const bwFront = new THREE.Mesh(new THREE.PlaneGeometry(bwW - 0.005, bwH - 0.005), bwGlass);
      bwFront.position.set(bwX, h * 0.55, d / 2 + bwD + 0.002);
      g.add(bwFront);
    }
  }

  // Fence (35% chance) — split into two segments with gap for walkway
  if (Math.random() < 0.35) {
    const fenceColor = Math.random() > 0.5 ? 0xeeeeee : 0x886644;
    const fenceMat = new THREE.MeshLambertMaterial({ color: fenceColor });
    const fenceZ = 0.44;
    const fenceH = 0.035;
    const gapHalf = 0.08; // half-width of walkway gap
    const segLen = 0.4 - gapHalf; // each side segment
    const postsPerSeg = 4;
    for (const side of [-1, 1]) {
      const cx = side * (gapHalf + segLen / 2);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.004, 0.004), fenceMat);
      rail.position.set(cx, fenceH * 0.7, fenceZ);
      g.add(rail);
      for (let i = 0; i <= postsPerSeg; i++) {
        const px = cx - segLen / 2 + (segLen / postsPerSeg) * i;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.005, fenceH, 0.005), fenceMat);
        post.position.set(px, fenceH / 2, fenceZ);
        g.add(post);
      }
    }
  }

  // Garden patch (30% chance)
  if (Math.random() < 0.3) {
    const gpX = (Math.random() > 0.5 ? 1 : -1) * (w / 2 + 0.08 + Math.random() * 0.04);
    const gpZ = d / 2 - 0.05 + Math.random() * 0.15;
    const gpW = 0.08 + Math.random() * 0.04;
    const gpD = 0.06 + Math.random() * 0.03;
    // Dirt patch
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(gpW, gpD), new THREE.MeshLambertMaterial({ color: 0x664422 }));
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(gpX, 0.002, gpZ);
    g.add(dirt);
    // Tiny flowers/veggies
    const flowerColors = [0xff4444, 0xffaa22, 0xff66cc, 0x44cc44, 0xffff44];
    for (let i = 0; i < 4 + Math.floor(Math.random() * 5); i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.005, 4, 4),
        new THREE.MeshLambertMaterial({ color: flowerColors[Math.floor(Math.random() * flowerColors.length)] })
      );
      dot.position.set(
        gpX + (Math.random() - 0.5) * gpW * 0.8,
        0.006,
        gpZ + (Math.random() - 0.5) * gpD * 0.8
      );
      g.add(dot);
    }
  }

  // Lawn ornament (15% chance)
  if (Math.random() < 0.15) {
    const loX = (Math.random() - 0.5) * 0.3;
    const loZ = d / 2 + 0.1 + Math.random() * 0.1;
    const loColor = [0xcc3333, 0x3366cc, 0xcccccc, 0xddaa44][Math.floor(Math.random() * 4)];
    const loMat = new THREE.MeshLambertMaterial({ color: loColor });
    if (Math.random() > 0.5) {
      // Bird bath style
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.03, 6), loMat);
      base.position.set(loX, 0.015, loZ);
      g.add(base);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.008, 0.008, 6), loMat);
      bowl.position.set(loX, 0.035, loZ);
      g.add(bowl);
    } else {
      // Gnome style (cone + sphere)
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 6), loMat);
      body.position.set(loX, 0.015, loZ);
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshLambertMaterial({ color: 0xffccaa }));
      head.position.set(loX, 0.035, loZ);
      g.add(head);
    }
  }

  // Tree in yard (40% chance)
  if (Math.random() < 0.4) {
    const tree = Math.random() > 0.5 ? createDeciduousTree(false) : createBushyTree();
    tree.scale.setScalar(0.3 + Math.random() * 0.2);
    const tx = (Math.random() > 0.5 ? 1 : -1) * (w / 2 + 0.08 + Math.random() * 0.1);
    tree.position.set(tx, 0, -d / 2 + Math.random() * 0.15);
    g.add(tree);
  }

  // Trash/recycling bins (25% chance)
  if (Math.random() < 0.25) {
    const binSide = Math.random() > 0.5 ? 1 : -1;
    const binColors = [0x333333, 0x225588, 0x228833];
    for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
      const bin = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.03, 0.015),
        new THREE.MeshLambertMaterial({ color: binColors[i % binColors.length] })
      );
      bin.position.set(binSide * (w / 2 + 0.03), 0.015, -d / 2 + 0.05 + i * 0.025);
      g.add(bin);
    }
  }

  // Dormer window (25% chance — only makes sense on pitched roof)
  if (Math.random() < 0.25) {
    const dmSide = (Math.random() - 0.5) * w * 0.3;
    const dmW = 0.04;
    const dmH = 0.035;
    const dmD = 0.03;
    const dmY = h + roofH * 0.3;
    const dmZ = d * 0.15;
    const dm = new THREE.Mesh(new THREE.BoxGeometry(dmW, dmH, dmD), houseMat);
    dm.position.set(dmSide, dmY, dmZ);
    g.add(dm);
    // Dormer mini-roof
    const dmRoof = new THREE.Mesh(new THREE.BoxGeometry(dmW + 0.01, 0.008, dmD + 0.01), roofMat);
    dmRoof.position.set(dmSide, dmY + dmH / 2 + 0.004, dmZ);
    g.add(dmRoof);
    // Dormer window
    const dmWinMat = new THREE.MeshBasicMaterial({ color: 0x223344, transparent: true, opacity: 0.7 });
    windowMaterials.push(dmWinMat);
    const dmWin = new THREE.Mesh(new THREE.PlaneGeometry(dmW * 0.6, dmH * 0.6), dmWinMat);
    dmWin.position.set(dmSide, dmY, dmZ + dmD / 2 + 0.002);
    g.add(dmWin);
  }

  // Solar panels (15% chance)
  if (Math.random() < 0.15) {
    const panelMat = new THREE.MeshLambertMaterial({ color: 0x222244 });
    const panelCount = 2 + Math.floor(Math.random() * 3);
    const panelW = 0.05;
    const panelD = 0.04;
    for (let i = 0; i < panelCount; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.005, panelD), panelMat);
      const px = -w / 4 + i * (panelW + 0.01);
      // Place on roof slope (approximate Y)
      const pz = -d * 0.15;
      const py = h + roofH * 0.4;
      panel.position.set(px, py, pz);
      panel.rotation.x = -0.15; // slight tilt matching roof
      g.add(panel);
    }
  }
}

// ==================== POND TILE ====================

function createPond(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));

  // Organic pond shape using a wobbly closed curve
  const pondShape = new THREE.Shape();
  const baseR = 0.18 + Math.random() * 0.1;
  const points = 12;
  const radii: number[] = [];
  for (let i = 0; i < points; i++) {
    radii.push(baseR + (Math.random() - 0.5) * 0.1);
  }
  // Offset center slightly
  const cx = (Math.random() - 0.5) * 0.1;
  const cz = (Math.random() - 0.5) * 0.1;
  for (let i = 0; i <= points; i++) {
    const idx = i % points;
    const angle = (idx / points) * Math.PI * 2;
    const r = radii[idx];
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) pondShape.moveTo(x, y);
    else pondShape.lineTo(x, y);
  }

  const pondGeo = new THREE.ShapeGeometry(pondShape);
  const pondMat = new THREE.MeshPhysicalMaterial({
    color: 0x2266aa,
    roughness: 0.05,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const pond = new THREE.Mesh(pondGeo, pondMat);
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(cx, 0.005, cz);
  pondMeshes.push(pond);
  g.add(pond);

  // Scattered rocks — random count, size, and placement around the edge
  const stoneCount = 3 + Math.floor(Math.random() * 6);
  for (let i = 0; i < stoneCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const idx = Math.floor((angle / (Math.PI * 2)) * points);
    const nextIdx = (idx + 1) % points;
    const t = (angle / (Math.PI * 2)) * points - idx;
    const edgeR = radii[idx] * (1 - t) + radii[nextIdx] * t;
    const r = edgeR + 0.01 + Math.random() * 0.06;
    const size = 0.015 + Math.random() * 0.025;
    const stoneGeo = new THREE.SphereGeometry(size, 4 + Math.floor(Math.random() * 3), 4);
    const shade = 0.4 + Math.random() * 0.25;
    const stoneMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.1, 0.1, shade),
    });
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    stone.position.set(
      cx + Math.cos(angle) * r,
      size * 0.3,
      cz + Math.sin(angle) * r
    );
    stone.scale.y = 0.3 + Math.random() * 0.4;
    stone.rotation.y = Math.random() * Math.PI;
    g.add(stone);
  }

  // Bushes near pond
  if (Math.random() > 0.3) {
    const bushCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < bushCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = baseR + 0.12 + Math.random() * 0.1;
      const bush = createBush();
      bush.position.set(cx + Math.cos(angle) * r, 0, cz + Math.sin(angle) * r);
      g.add(bush);
    }
  }

  // A few grass blades near the pond edge
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = baseR + 0.08 + Math.random() * 0.1;
    const blade = createGrassBlade();
    blade.position.set(cx + Math.cos(angle) * r, 0, cz + Math.sin(angle) * r);
    blade.rotation.y = Math.random() * Math.PI;
    g.add(blade);
  }

  // Lily pads floating on the pond surface
  const lilyCount = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < lilyCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * baseR * 0.7;
    const lilyGeo = new THREE.CircleGeometry(0.015 + Math.random() * 0.01, 8);
    const lilyMat = new THREE.MeshLambertMaterial({ color: 0x2d8a4e, side: THREE.DoubleSide });
    const lily = new THREE.Mesh(lilyGeo, lilyMat);
    lily.rotation.x = -Math.PI / 2;
    lily.position.set(cx + Math.cos(angle) * r, 0.008, cz + Math.sin(angle) * r);
    g.add(lily);
    // Small flower on some lily pads
    if (Math.random() > 0.4) {
      const flowerColors = [0xff88aa, 0xffaacc, 0xffffff, 0xffee66];
      const flowerGeo = new THREE.SphereGeometry(0.008, 5, 4);
      const flowerMat = new THREE.MeshLambertMaterial({
        color: flowerColors[Math.floor(Math.random() * flowerColors.length)],
      });
      const flower = new THREE.Mesh(flowerGeo, flowerMat);
      flower.position.set(lily.position.x, 0.014, lily.position.z);
      g.add(flower);
    }
  }

  // Wildflowers around pond edges
  const wildflowerCount = 3 + Math.floor(Math.random() * 4);
  const wildColors = [0xff6688, 0xffaa44, 0xcc66ff, 0xffff66, 0xff4466, 0x88ccff];
  for (let i = 0; i < wildflowerCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = baseR + 0.04 + Math.random() * 0.08;
    const stemH = 0.03 + Math.random() * 0.03;
    const stemGeo = new THREE.CylinderGeometry(0.002, 0.002, stemH, 3);
    const stemMat = new THREE.MeshLambertMaterial({ color: 0x3a6b3a });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    const fx = cx + Math.cos(angle) * r;
    const fz = cz + Math.sin(angle) * r;
    stem.position.set(fx, stemH / 2, fz);
    g.add(stem);
    const flowerGeo = new THREE.SphereGeometry(0.012, 5, 4);
    const flowerMat = new THREE.MeshLambertMaterial({
      color: wildColors[Math.floor(Math.random() * wildColors.length)],
    });
    const flower = new THREE.Mesh(flowerGeo, flowerMat);
    flower.position.set(fx, stemH + 0.01, fz);
    g.add(flower);
  }

  // Ducks
  const duckCount = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < duckCount; i++) {
    const duck = createDuck();
    duck.scale.setScalar(0.5);
    const duckAngle = Math.random() * Math.PI * 2;
    const duckR = baseR * 0.4 + Math.random() * baseR * 0.2;
    duck.position.set(
      cx + Math.cos(duckAngle) * duckR,
      0.012,
      cz + Math.sin(duckAngle) * duckR,
    );
    duck.rotation.y = duckAngle;
    g.add(duck);
    pondDucks.push({
      mesh: duck,
      cx,
      cz,
      radius: duckR,
      speed: 0.15 + Math.random() * 0.2,
      angle: duckAngle,
    });
  }

  return g;
}

function createDuck(): THREE.Group {
  const duck = new THREE.Group();
  // Body — ellipsoid (white/yellow)
  const bodyColor = Math.random() > 0.5 ? 0xffffff : 0xffee88;
  const bodyGeo = new THREE.SphereGeometry(0.018, 6, 5);
  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.scale.set(1, 0.7, 1.3);
  duck.add(body);
  // Head
  const headGeo = new THREE.SphereGeometry(0.01, 5, 4);
  const headMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 0.012, 0.018);
  duck.add(head);
  // Beak — small orange cone
  const beakGeo = new THREE.ConeGeometry(0.004, 0.012, 4);
  const beakMat = new THREE.MeshLambertMaterial({ color: 0xff8800 });
  const beak = new THREE.Mesh(beakGeo, beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.012, 0.032);
  duck.add(beak);
  return duck;
}

// ==================== PARK TILE ====================

function createPark(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));

  // Walking path through the park
  addParkPath(g);

  // Pick 2-4 random park elements
  const elements = [
    "playground", "fountain", "benches", "gazebo",
    "picnic", "flowers", "statue",
  ];
  // Shuffle and pick 2-4
  const shuffled = elements.sort(() => Math.random() - 0.5);
  const count = 2 + Math.floor(Math.random() * 3);
  const chosen = shuffled.slice(0, count);

  // Place elements in quadrants to avoid overlap
  const quadrants = [
    { x: -0.2, z: -0.2 },
    { x: 0.2, z: -0.2 },
    { x: -0.2, z: 0.2 },
    { x: 0.2, z: 0.2 },
  ].sort(() => Math.random() - 0.5);

  for (let i = 0; i < chosen.length; i++) {
    const q = quadrants[i % quadrants.length];
    const ox = q.x + (Math.random() - 0.5) * 0.08;
    const oz = q.z + (Math.random() - 0.5) * 0.08;

    switch (chosen[i]) {
      case "playground": addPlayground(g, ox, oz); break;
      case "fountain": addFountain(g, ox, oz); break;
      case "benches": addBench(g, ox, oz); break;
      case "gazebo": addGazebo(g, ox, oz); break;
      case "picnic": addPicnicTable(g, ox, oz); break;
      case "flowers": addFlowerGarden(g, ox, oz); break;
      case "statue": addStatue(g, ox, oz); break;
    }
  }

  // Scattered grass blades
  const bladeCount = 30 + Math.floor(Math.random() * 20);
  for (let i = 0; i < bladeCount; i++) {
    const blade = createGrassBlade();
    blade.position.set((Math.random() - 0.5) * 0.85, 0, (Math.random() - 0.5) * 0.85);
    blade.rotation.y = Math.random() * Math.PI;
    blade.rotation.z = (Math.random() - 0.5) * 0.3;
    g.add(blade);
  }

  // A tree or two
  if (Math.random() > 0.4) {
    const tree = Math.random() > 0.5 ? createDeciduousTree(false) : createBushyTree();
    tree.scale.setScalar(0.4 + Math.random() * 0.3);
    tree.position.set((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3);
    g.add(tree);
  }

  // Street light
  if (Math.random() > 0.5) {
    addStreetLight(g, -0.38, (Math.random() - 0.5) * 0.3);
  }

  // Bird bath (35% chance)
  if (Math.random() < 0.35) {
    addBirdBath(g, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3);
  }

  return g;
}

function addParkPath(g: THREE.Group): void {
  const pathMat = new THREE.MeshLambertMaterial({ color: 0xbbbbaa });
  // Straight or slightly curved path
  const isHorizontal = Math.random() > 0.5;
  const segments = 5 + Math.floor(Math.random() * 3);
  const curve = (Math.random() - 0.5) * 0.15;

  for (let i = 0; i < segments; i++) {
    const t = (i / (segments - 1)) - 0.5;
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(isHorizontal ? 0.12 : 0.06, 0.003, isHorizontal ? 0.06 : 0.12),
      pathMat
    );
    if (isHorizontal) {
      seg.position.set(t * 0.7, 0.002, Math.sin(t * Math.PI) * curve);
    } else {
      seg.position.set(Math.sin(t * Math.PI) * curve, 0.002, t * 0.7);
    }
    g.add(seg);
  }
}

function addPlayground(g: THREE.Group, ox: number, oz: number): void {
  const metalMat = new THREE.MeshLambertMaterial({ color: 0x4488cc });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b6b3a });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xdd4444 });

  // Play structure as a single unit — a climbing frame with slide
  // Base platform
  const platGeo = new THREE.BoxGeometry(0.08, 0.005, 0.08);
  const plat = new THREE.Mesh(platGeo, woodMat);
  plat.position.set(ox, 0.06, oz);
  g.add(plat);

  // Four support posts
  for (const [dx, dz] of [[-0.035, -0.035], [0.035, -0.035], [-0.035, 0.035], [0.035, 0.035]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 4), metalMat);
    post.position.set(ox + dx, 0.03, oz + dz);
    g.add(post);
  }

  // Roof over platform
  const roofGeo = new THREE.ConeGeometry(0.06, 0.03, 4);
  const roof = new THREE.Mesh(roofGeo, redMat);
  roof.position.set(ox, 0.09, oz);
  roof.rotation.y = Math.PI / 4;
  g.add(roof);

  // Slide coming off one side
  const slideGeo = new THREE.BoxGeometry(0.03, 0.003, 0.1);
  const slide = new THREE.Mesh(slideGeo, redMat);
  slide.position.set(ox, 0.035, oz + 0.08);
  slide.rotation.x = 0.55;
  g.add(slide);

  // Tiny seesaw nearby
  const pivotGeo = new THREE.ConeGeometry(0.008, 0.015, 6);
  const pivot = new THREE.Mesh(pivotGeo, metalMat);
  pivot.position.set(ox - 0.12, 0.0075, oz - 0.04);
  g.add(pivot);
  const beamGeo = new THREE.BoxGeometry(0.08, 0.003, 0.015);
  const beam = new THREE.Mesh(beamGeo, woodMat);
  beam.position.set(ox - 0.12, 0.016, oz - 0.04);
  beam.rotation.z = 0.1; // slightly tilted
  g.add(beam);
}

function addFountain(g: THREE.Group, ox: number, oz: number): void {
  // Circular base
  const baseMat = new THREE.MeshLambertMaterial({ color: 0x999999 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 12), baseMat);
  base.position.set(ox, 0.01, oz);
  g.add(base);

  // Water surface
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2266aa,
    roughness: 0.05,
    metalness: 0.15,
    transparent: true,
    opacity: 0.75,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.005, 12), waterMat);
  water.position.set(ox, 0.02, oz);
  pondMeshes.push(water);
  g.add(water);

  // Central spout column
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.08, 6), baseMat);
  spout.position.set(ox, 0.06, oz);
  g.add(spout);

  // Top piece
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), baseMat);
  top.position.set(ox, 0.1, oz);
  g.add(top);

  // Animated water spray particles
  const sprayMat = new THREE.MeshBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 10; i++) {
    const spray = new THREE.Mesh(new THREE.SphereGeometry(0.004, 4, 4), sprayMat.clone());
    spray.position.set(ox, 0.1, oz);
    spray.userData.fountainParticle = true;
    spray.userData.fx = ox;
    spray.userData.fz = oz;
    spray.userData.angle = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
    spray.userData.phase = Math.random(); // 0-1 lifecycle offset
    spray.userData.speed = 0.8 + Math.random() * 0.4;
    g.add(spray);
    fountainParticles.push(spray);
  }
}

function addBench(g: THREE.Group, ox: number, oz: number): void {
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b6b3a });
  const metalMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
  const angle = Math.random() * Math.PI;

  // Seat
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.02), woodMat);
  seat.position.set(ox, 0.025, oz);
  seat.rotation.y = angle;
  g.add(seat);

  // Back rest
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.004), woodMat);
  back.position.set(
    ox - Math.sin(angle) * 0.01,
    0.04,
    oz - Math.cos(angle) * 0.01
  );
  back.rotation.y = angle;
  g.add(back);

  // Legs
  for (const side of [-0.025, 0.025]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.025, 0.02), metalMat);
    const lx = ox + Math.cos(angle) * side;
    const lz = oz - Math.sin(angle) * side;
    leg.position.set(lx, 0.012, lz);
    leg.rotation.y = angle;
    g.add(leg);
  }
}

function addGazebo(g: THREE.Group, ox: number, oz: number): void {
  const woodMat = new THREE.MeshLambertMaterial({ color: 0xeeddcc });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x884433 });

  // Floor
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.005, 6), woodMat);
  floor.position.set(ox, 0.003, oz);
  g.add(floor);

  // 6 poles
  const poleH = 0.1;
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const r = 0.055;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, poleH, 4), woodMat);
    pole.position.set(ox + Math.cos(angle) * r, poleH / 2, oz + Math.sin(angle) * r);
    g.add(pole);
  }

  // Hexagonal roof (cone)
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.04, 6), roofMat);
  roof.position.set(ox, poleH + 0.02, oz);
  g.add(roof);
}

function addPicnicTable(g: THREE.Group, ox: number, oz: number): void {
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b6b3a });
  const angle = Math.random() * Math.PI;

  // Table top
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.03), woodMat);
  top.position.set(ox, 0.035, oz);
  top.rotation.y = angle;
  g.add(top);

  // Two bench seats
  for (const side of [-0.022, 0.022]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.004, 0.015), woodMat);
    bench.position.set(
      ox - Math.sin(angle) * side,
      0.022,
      oz - Math.cos(angle) * side
    );
    bench.rotation.y = angle;
    g.add(bench);
  }

  // Legs
  for (const sx of [-0.02, 0.02]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.035, 0.04), woodMat);
    const lx = ox + Math.cos(angle) * sx;
    const lz = oz - Math.sin(angle) * sx;
    leg.position.set(lx, 0.017, lz);
    leg.rotation.y = angle;
    g.add(leg);
  }
}

function addFlowerGarden(g: THREE.Group, ox: number, oz: number): void {
  const flowerColors = [0xff6688, 0xffaa44, 0xcc66ff, 0xffff66, 0xff4466, 0x88ccff, 0xff88cc];
  const gardenR = 0.06;

  // Dirt border
  const border = new THREE.Mesh(
    new THREE.RingGeometry(gardenR - 0.01, gardenR, 12),
    new THREE.MeshLambertMaterial({ color: 0x664422 })
  );
  border.rotation.x = -Math.PI / 2;
  border.position.set(ox, 0.002, oz);
  g.add(border);

  // Flowers
  const count = 8 + Math.floor(Math.random() * 8);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * (gardenR - 0.015);
    const stemH = 0.02 + Math.random() * 0.03;

    // Stem
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.002, 0.002, stemH, 3),
      new THREE.MeshLambertMaterial({ color: 0x3a6b3a })
    );
    const fx = ox + Math.cos(angle) * r;
    const fz = oz + Math.sin(angle) * r;
    stem.position.set(fx, stemH / 2, fz);
    g.add(stem);

    // Flower head
    const flower = new THREE.Mesh(
      new THREE.SphereGeometry(0.008 + Math.random() * 0.006, 5, 5),
      new THREE.MeshLambertMaterial({
        color: flowerColors[Math.floor(Math.random() * flowerColors.length)],
      })
    );
    flower.position.set(fx, stemH + 0.005, fz);
    g.add(flower);
  }
}

function addStatue(g: THREE.Group, ox: number, oz: number): void {
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xaaaaaa });

  // Pedestal
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), stoneMat);
  pedestal.position.set(ox, 0.02, oz);
  g.add(pedestal);

  // Body (cylinder)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.06, 6), stoneMat);
  body.position.set(ox, 0.07, oz);
  g.add(body);

  // Head (sphere)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), stoneMat);
  head.position.set(ox, 0.11, oz);
  g.add(head);
}

// ==================== STOP SIGN ====================

export function createStopSign(pos: THREE.Vector3, normal: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();

  // Compute tangent directions
  const up = normal.clone();
  let right = new THREE.Vector3(1, 0, 0);
  if (Math.abs(normal.dot(right)) > 0.9) right.set(0, 0, 1);
  const tangent = new THREE.Vector3().crossVectors(up, right).normalize();

  const basePos = pos.clone()
    .add(tangent.clone().multiplyScalar(0.38))
    .add(up.clone().multiplyScalar(0.005));

  // Pole
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
  const poleGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.25, 5);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  const poleQuat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), up
  );
  pole.quaternion.copy(poleQuat);
  pole.position.copy(basePos).add(up.clone().multiplyScalar(0.125));
  g.add(pole);

  // Octagonal stop sign
  const octShape = new THREE.Shape();
  const signR = 0.06;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 8;
    const x = Math.cos(angle) * signR;
    const y = Math.sin(angle) * signR;
    if (i === 0) octShape.moveTo(x, y);
    else octShape.lineTo(x, y);
  }
  octShape.closePath();

  const signGeo = new THREE.ShapeGeometry(octShape);
  const signMat = new THREE.MeshStandardMaterial({ color: 0xcc0000, side: THREE.DoubleSide, roughness: 0.2, metalness: 0.3 });
  const sign = new THREE.Mesh(signGeo, signMat);

  // Orient sign to face outward from cube face, on top of pole
  const signPos = basePos.clone().add(up.clone().multiplyScalar(0.28));
  sign.position.copy(signPos);

  // Align sign face perpendicular to face normal - sign should face along the road
  const tangent2 = new THREE.Vector3().crossVectors(tangent, up).normalize();
  const m = new THREE.Matrix4().makeBasis(tangent2, up, tangent);
  sign.quaternion.setFromRotationMatrix(m);

  g.add(sign);

  return g;
}

/** Update all night-sensitive materials. dayFactor: 0=night, 1=day */
export function updateTileNightEffects(dayFactor: number, elapsed: number): void {
  const nightIntensity = 1 - dayFactor;

  // Windows: dark during day, warm glow at night
  for (const mat of windowMaterials) {
    const dayColor = new THREE.Color(0x224466);
    const nightColor = new THREE.Color(0xffcc66);
    mat.color.copy(dayColor).lerp(nightColor, nightIntensity * 0.9);
    mat.opacity = THREE.MathUtils.lerp(0.5, 0.95, nightIntensity);
  }

  // Street lights: glow at night
  for (let i = 0; i < streetLightMaterials.length; i++) {
    const mat = streetLightMaterials[i];
    if (mat instanceof THREE.SpriteMaterial) {
      mat.opacity = nightIntensity * 0.7;
    } else {
      const dayC = new THREE.Color(0x888866);
      const nightC = new THREE.Color(0xffee88);
      (mat as THREE.MeshBasicMaterial).color.copy(dayC).lerp(nightC, nightIntensity);
    }
  }

  // Ponds: animated water with ripple effect
  for (const pond of pondMeshes) {
    const mat = pond.material as THREE.MeshPhysicalMaterial;
    const shimmer = Math.sin(elapsed * 2) * 0.05;
    mat.opacity = 0.73 + shimmer;
    mat.roughness = 0.03 + Math.sin(elapsed * 1.3) * 0.02;
    // Gentle bob for ripple feel
    pond.position.y = 0.005 + Math.sin(elapsed * 0.9 + pond.position.x * 5) * 0.002;
  }

  // Fountain particles: arc outward and fall
  for (const p of fountainParticles) {
    const d = p.userData;
    // Cycle 0→1 based on elapsed time
    const cycle = ((elapsed * d.speed + d.phase) % 1);
    // Parabolic arc: rise then fall
    const arcY = 0.1 + cycle * 0.04 - cycle * cycle * 0.08;
    // Spread outward over time
    const spread = cycle * 0.04;
    p.position.set(
      d.fx + Math.cos(d.angle) * spread,
      arcY,
      d.fz + Math.sin(d.angle) * spread
    );
    // Fade out as it falls
    const mat = p.material as THREE.MeshBasicMaterial;
    mat.opacity = (1 - cycle) * 0.6;
  }

  // Cemetery ghosts: bob and pulse opacity at night
  for (const ghost of cemeteryGhosts) {
    const nightIntensity = 1 - dayFactor;
    const ghostOpacity = nightIntensity * (0.4 + Math.sin(elapsed * 1.5 + ghost.phase) * 0.2);
    const parentGroup = ghost.mesh.userData.ghostGroup as THREE.Group | undefined;
    if (parentGroup) {
      parentGroup.visible = nightIntensity > 0.1;
      parentGroup.position.y = ghost.baseY + Math.sin(elapsed * 0.8 + ghost.phase) * 0.03;
      parentGroup.position.x += Math.sin(elapsed * 0.5 + ghost.phase) * 0.0001;
      // Update opacity on all ghost meshes
      parentGroup.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material) {
          const m = child.material as THREE.MeshBasicMaterial;
          if (m.transparent) m.opacity = ghostOpacity;
        }
      });
    }
  }

  // Ducks: circle around pond center
  for (const duck of pondDucks) {
    duck.angle += duck.speed * 0.016; // ~per frame at 60fps
    duck.mesh.position.x = duck.cx + Math.cos(duck.angle) * duck.radius;
    duck.mesh.position.z = duck.cz + Math.sin(duck.angle) * duck.radius;
    duck.mesh.rotation.y = duck.angle + Math.PI / 2;
  }
}

// =====================================================================
// FARM TILE
// =====================================================================
function createFarm(): THREE.Group {
  const g = new THREE.Group();
  // Dirt base
  g.add(createBasePlane(0x8B7355));

  // Crop rows
  const rowColors = [0x5a8c3a, 0x4a7c2a, 0x6a9c4a];
  for (let r = 0; r < 5; r++) {
    const z = -0.35 + r * 0.16;
    const color = rowColors[r % rowColors.length];
    // Row mound
    const moundGeo = new THREE.BoxGeometry(0.75, 0.025, 0.06);
    const moundMat = new THREE.MeshLambertMaterial({ color: 0x6b5b3a });
    const mound = new THREE.Mesh(moundGeo, moundMat);
    mound.position.set(0, 0.012, z);
    g.add(mound);
    // Little crop plants along the row
    const plantCount = 6 + Math.floor(Math.random() * 3);
    for (let p = 0; p < plantCount; p++) {
      const x = -0.32 + (p / plantCount) * 0.64 + (Math.random() - 0.5) * 0.04;
      const height = 0.03 + Math.random() * 0.04;
      const cropGeo = new THREE.ConeGeometry(0.012, height, 4);
      const cropMat = new THREE.MeshLambertMaterial({ color });
      const crop = new THREE.Mesh(cropGeo, cropMat);
      crop.position.set(x, 0.025 + height / 2, z);
      g.add(crop);
    }
  }

  // Barn in corner
  const barnGeo = new THREE.BoxGeometry(0.28, 0.2, 0.22);
  const barnMat = new THREE.MeshLambertMaterial({ color: 0x8B2500 });
  const barn = new THREE.Mesh(barnGeo, barnMat);
  barn.position.set(0.28, 0.1, 0.28);
  g.add(barn);
  // Barn roof
  const roofGeo = new THREE.ConeGeometry(0.2, 0.1, 4);
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.set(0.28, 0.25, 0.28);
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  // Barn door
  const barnDoorGeo = new THREE.BoxGeometry(0.08, 0.12, 0.005);
  const barnDoorMat = new THREE.MeshLambertMaterial({ color: 0x5a1800 });
  const barnDoor = new THREE.Mesh(barnDoorGeo, barnDoorMat);
  barnDoor.position.set(0.28, 0.06, 0.17);
  g.add(barnDoor);

  // Silo
  const siloGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 8);
  const siloMat = new THREE.MeshLambertMaterial({ color: 0xaaaaaa });
  const silo = new THREE.Mesh(siloGeo, siloMat);
  silo.position.set(0.1, 0.14, 0.35);
  g.add(silo);
  const siloCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x999999 })
  );
  siloCap.position.set(0.1, 0.28, 0.35);
  g.add(siloCap);

  return g;
}

// =====================================================================
// GARDEN TILE
// =====================================================================
function createGarden(): THREE.Group {
  const g = new THREE.Group();
  // Light green grass base
  g.add(createBasePlane(0x5a9c5a));

  // Circular flower beds
  const bedColors = [0xff6688, 0xffaa44, 0xcc66ff, 0xff4466, 0xffff66, 0x88ccff];
  const bedPositions = [
    [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]
  ];
  for (const [bx, bz] of bedPositions) {
    // Dirt ring
    const ringGeo = new THREE.RingGeometry(0.08, 0.12, 12);
    const ringMat = new THREE.MeshLambertMaterial({ color: 0x7a6a4a, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(bx, 0.002, bz);
    g.add(ring);

    // Flowers in bed
    const flowerCount = 5 + Math.floor(Math.random() * 4);
    for (let f = 0; f < flowerCount; f++) {
      const angle = (f / flowerCount) * Math.PI * 2 + Math.random() * 0.3;
      const r = 0.04 + Math.random() * 0.06;
      const fx = bx + Math.cos(angle) * r;
      const fz = bz + Math.sin(angle) * r;
      const height = 0.02 + Math.random() * 0.03;
      // Stem
      const stemGeo = new THREE.CylinderGeometry(0.003, 0.003, height, 3);
      const stemMat = new THREE.MeshLambertMaterial({ color: 0x3a7a3a });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(fx, height / 2, fz);
      g.add(stem);
      // Bloom
      const bloomGeo = new THREE.SphereGeometry(0.012, 5, 5);
      const bloomMat = new THREE.MeshLambertMaterial({
        color: bedColors[Math.floor(Math.random() * bedColors.length)]
      });
      const bloom = new THREE.Mesh(bloomGeo, bloomMat);
      bloom.position.set(fx, height + 0.01, fz);
      g.add(bloom);
    }
  }

  // Center fountain
  const basinGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.03, 12);
  const basinMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const basin = new THREE.Mesh(basinGeo, basinMat);
  basin.position.set(0, 0.015, 0);
  g.add(basin);
  // Water in basin
  const waterGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.01, 12);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x4488cc, clearcoat: 1.0, roughness: 0.1, transparent: true, opacity: 0.8
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, 0.03, 0);
  g.add(water);
  // Fountain spout
  const spoutGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6);
  const spoutMat = new THREE.MeshLambertMaterial({ color: 0x777777 });
  const spout = new THREE.Mesh(spoutGeo, spoutMat);
  spout.position.set(0, 0.06, 0);
  g.add(spout);

  // Animated fountain spray
  const gSprayMat = new THREE.MeshBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 8; i++) {
    const spray = new THREE.Mesh(new THREE.SphereGeometry(0.003, 4, 4), gSprayMat.clone());
    spray.position.set(0, 0.09, 0);
    spray.userData.fountainParticle = true;
    spray.userData.fx = 0;
    spray.userData.fz = 0;
    spray.userData.angle = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
    spray.userData.phase = Math.random();
    spray.userData.speed = 0.8 + Math.random() * 0.4;
    g.add(spray);
    fountainParticles.push(spray);
  }

  // Cobblestone path (cross shape)
  const pathMat = new THREE.MeshLambertMaterial({ color: 0x999988 });
  for (const [px, pz] of [[0, -0.35], [0, 0.35], [-0.35, 0], [0.35, 0]] as [number, number][]) {
    const dx = px === 0 ? 0.04 : 0.15;
    const dz = pz === 0 ? 0.04 : 0.15;
    const pathGeo = new THREE.BoxGeometry(dx * 2, 0.005, dz * 2);
    const pathMesh = new THREE.Mesh(pathGeo, pathMat);
    pathMesh.position.set(px / 2, 0.008, pz / 2);
    g.add(pathMesh);
  }

  // Bird bath (30% chance)
  if (Math.random() < 0.3) {
    addBirdBath(g, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2);
  }

  return g;
}

// =====================================================================
// CONSTRUCTION TILE
// =====================================================================
function createConstruction(): THREE.Group {
  const g = new THREE.Group();
  // Dirt/gravel base
  g.add(createBasePlane(0x9a8a6a));

  // Foundation outline
  const foundGeo = new THREE.BoxGeometry(0.5, 0.02, 0.5);
  const foundMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const foundation = new THREE.Mesh(foundGeo, foundMat);
  foundation.position.set(-0.05, 0.01, -0.05);
  g.add(foundation);

  // Steel beams (vertical)
  const beamMat = new THREE.MeshLambertMaterial({ color: 0xcc8833 });
  const beamPositions = [[-0.25, -0.25], [0.15, -0.25], [-0.25, 0.15], [0.15, 0.15]];
  for (const [bx, bz] of beamPositions) {
    const beamGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.25, 5);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, 0.135, bz);
    g.add(beam);
  }

  // Horizontal beam across top
  const hBeamGeo = new THREE.BoxGeometry(0.42, 0.015, 0.015);
  const hBeam = new THREE.Mesh(hBeamGeo, beamMat);
  hBeam.position.set(-0.05, 0.26, -0.25);
  g.add(hBeam);
  const hBeam2 = new THREE.Mesh(hBeamGeo, beamMat);
  hBeam2.position.set(-0.05, 0.26, 0.15);
  g.add(hBeam2);

  // Crane (tall pole + arm)
  const craneMat = new THREE.MeshLambertMaterial({ color: 0xddaa22 });
  const craneBase = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.4, 6), craneMat);
  craneBase.position.set(0.3, 0.2, 0.3);
  g.add(craneBase);
  const craneArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.012, 0.012), craneMat);
  craneArm.position.set(0.12, 0.4, 0.3);
  g.add(craneArm);
  // Crane cable
  const cableGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.15, 3);
  const cableMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
  const cable = new THREE.Mesh(cableGeo, cableMat);
  cable.position.set(0.0, 0.32, 0.3);
  g.add(cable);

  // Orange barriers
  const barrierMat = new THREE.MeshLambertMaterial({ color: 0xff6600 });
  for (let i = 0; i < 3; i++) {
    const x = -0.35 + i * 0.25;
    const barrierGeo = new THREE.BoxGeometry(0.15, 0.04, 0.02);
    const barrier = new THREE.Mesh(barrierGeo, barrierMat);
    barrier.position.set(x, 0.04, 0.4);
    g.add(barrier);
    // Barrier legs
    const legGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.04, 4);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    for (const lx of [-0.05, 0.05]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(x + lx, 0.02, 0.4);
      g.add(leg);
    }
  }

  // Pile of dirt
  const dirtGeo = new THREE.SphereGeometry(0.08, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const dirtMat = new THREE.MeshLambertMaterial({ color: 0x7a6a4a });
  const dirt = new THREE.Mesh(dirtGeo, dirtMat);
  dirt.position.set(0.3, 0, -0.3);
  g.add(dirt);

  return g;
}

// =====================================================================
// CEMETERY TILE (with ghosts tracked for animation)
// =====================================================================
export const cemeteryGhosts: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
export const fountainParticles: THREE.Mesh[] = [];

function createCemetery(): THREE.Group {
  const g = new THREE.Group();
  // Dark grass base
  g.add(createBasePlane(0x3a5a3a));

  // Headstones
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const stoneDarkMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
  const stonePositions = [
    [-0.25, -0.25], [-0.05, -0.25], [0.15, -0.25],
    [-0.25, 0], [-0.05, 0], [0.15, 0],
    [-0.25, 0.25], [0.15, 0.25],
  ];
  for (const [sx, sz] of stonePositions) {
    const mat = Math.random() > 0.5 ? stoneMat : stoneDarkMat;
    const px = sx + (Math.random() - 0.5) * 0.04;
    const pz = sz + (Math.random() - 0.5) * 0.04;
    const style = Math.random();

    if (style < 0.33) {
      // Cross
      const h = 0.06 + Math.random() * 0.03;
      const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.012, h, 0.012), mat);
      vertical.position.set(px, h / 2, pz);
      g.add(vertical);
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.012), mat);
      crossbar.position.set(px, h * 0.7, pz);
      g.add(crossbar);
    } else if (style < 0.66) {
      // Plain square headstone
      const w = 0.035 + Math.random() * 0.02;
      const h = 0.04 + Math.random() * 0.03;
      const stone = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), mat);
      stone.position.set(px, h / 2, pz);
      g.add(stone);
    } else {
      // Rounded headstone (original style)
      const w = 0.04 + Math.random() * 0.02;
      const h = 0.04 + Math.random() * 0.04;
      const stone = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.015), mat);
      stone.position.set(px, h / 2, pz);
      g.add(stone);
      const topGeo = new THREE.SphereGeometry(w / 2, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      const top = new THREE.Mesh(topGeo, mat);
      top.position.set(px, h, pz);
      g.add(top);
    }
  }

  // Spooky dead tree
  const trunkGeo = new THREE.CylinderGeometry(0.01, 0.02, 0.15, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1a });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.set(0.35, 0.075, -0.1);
  g.add(trunk);
  // Bare branches — anchored to trunk top using pivot groups
  const branchMat = new THREE.MeshLambertMaterial({ color: 0x4a3a2a });
  const trunkTopX = 0.35, trunkTopY = 0.15, trunkTopZ = -0.1;
  for (let b = 0; b < 4; b++) {
    const angle = (b / 4) * Math.PI * 2 + Math.random() * 0.5;
    const bLen = 0.06 + Math.random() * 0.04;
    const tiltAngle = 0.5 + Math.random() * 0.4;
    const branchGeo = new THREE.CylinderGeometry(0.002, 0.005, bLen, 3);
    // Offset geometry so bottom of cylinder is at origin
    branchGeo.translate(0, bLen / 2, 0);
    const branch = new THREE.Mesh(branchGeo, branchMat);
    // Place at trunk top, rotate outward
    branch.position.set(trunkTopX, trunkTopY, trunkTopZ);
    branch.rotation.z = Math.cos(angle) * tiltAngle;
    branch.rotation.x = Math.sin(angle) * tiltAngle;
    g.add(branch);
  }

  // Ghosts (translucent floating figures)
  const ghostCount = 1 + Math.floor(Math.random() * 2);
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0xccddff,
    transparent: true,
    opacity: 0.35,
  });
  for (let i = 0; i < ghostCount; i++) {
    const gx = (Math.random() - 0.5) * 0.5;
    const gz = (Math.random() - 0.5) * 0.5;
    const ghostGroup = new THREE.Group();

    // Ghost body (tapered cone)
    const bodyGeo = new THREE.ConeGeometry(0.025, 0.07, 6);
    const body = new THREE.Mesh(bodyGeo, ghostMat);
    body.position.y = 0.035;
    ghostGroup.add(body);

    // Ghost head
    const headGeo = new THREE.SphereGeometry(0.018, 6, 6);
    const head = new THREE.Mesh(headGeo, ghostMat);
    head.position.y = 0.075;
    ghostGroup.add(head);

    // Eyes (dark)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x222244 });
    const eyeGeo = new THREE.SphereGeometry(0.005, 4, 4);
    for (const ex of [-0.007, 0.007]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(ex, 0.078, 0.015);
      ghostGroup.add(eye);
    }

    ghostGroup.position.set(gx, 0.08, gz);

    // Track ghost body mesh for animation (bob + fade)
    cemeteryGhosts.push({
      mesh: body,
      baseY: 0.08,
      phase: Math.random() * Math.PI * 2,
    });

    // Store reference to group for position animation
    body.userData.ghostGroup = ghostGroup;

    g.add(ghostGroup);
  }

  // Iron fence segments along edges
  const fenceMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  for (let i = 0; i < 8; i++) {
    const x = -0.4 + (i / 7) * 0.8;
    const postGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.06, 4);
    const post = new THREE.Mesh(postGeo, fenceMat);
    post.position.set(x, 0.03, -0.45);
    g.add(post);
    // Spike top
    const spikeGeo = new THREE.ConeGeometry(0.006, 0.015, 4);
    const spike = new THREE.Mesh(spikeGeo, fenceMat);
    spike.position.set(x, 0.065, -0.45);
    g.add(spike);
  }
  // Horizontal rail
  const railGeo = new THREE.BoxGeometry(0.82, 0.004, 0.004);
  const rail = new THREE.Mesh(railGeo, fenceMat);
  rail.position.set(0, 0.04, -0.45);
  g.add(rail);

  return g;
}

// =====================================================================
// SCHOOL TILE
// =====================================================================
function createSchool(roadAngle: number): THREE.Group {
  const g = new THREE.Group();
  // Grass base
  g.add(createBasePlane(0x4a7c59));

  // School front faces +Z; roadAngle points toward road
  const content = new THREE.Group();
  content.rotation.y = roadAngle;
  g.add(content);

  // School building (brick red)
  const buildingGeo = new THREE.BoxGeometry(0.45, 0.18, 0.3);
  const buildingMat = new THREE.MeshLambertMaterial({ color: 0x994433 });
  const building = new THREE.Mesh(buildingGeo, buildingMat);
  building.position.set(0, 0.09, -0.15);
  content.add(building);

  // Roof
  const roofGeo = new THREE.BoxGeometry(0.48, 0.02, 0.33);
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x5a3a2a });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, 0.19, -0.15);
  content.add(roofMesh);

  // Windows (lit at night)
  const winMat = new THREE.MeshBasicMaterial({ color: 0x88bbdd });
  windowMaterials.push(winMat);
  for (let wx = 0; wx < 3; wx++) {
    const winGeo = new THREE.BoxGeometry(0.06, 0.05, 0.005);
    const win = new THREE.Mesh(winGeo, winMat);
    win.position.set(-0.12 + wx * 0.12, 0.11, -0.005);
    content.add(win);
  }

  // Door
  const doorGeo = new THREE.BoxGeometry(0.06, 0.08, 0.005);
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x664422 });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 0.04, 0.0);
  content.add(door);

  // Flag pole
  const poleGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.25, 4);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(0.28, 0.125, 0.1);
  content.add(pole);
  // Flag
  const flagGeo = new THREE.PlaneGeometry(0.06, 0.035);
  const flagMat = new THREE.MeshLambertMaterial({ color: 0xdd3333, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0.31, 0.23, 0.1);
  content.add(flag);

  // Playground area (front yard) — reuse park playground style
  addPlayground(content, 0, 0.3);

  return g;
}

// =====================================================================
// GOLF COURSE TILE — single hole
// =====================================================================
function createGolf(): THREE.Group {
  const g = new THREE.Group();

  // Light green fairway base
  g.add(createBasePlane(0x5aaa5a));

  // Putting green (lighter circle) — center-right
  const greenMat = new THREE.MeshLambertMaterial({ color: 0x66cc66 });
  const green = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), greenMat);
  green.rotation.x = -Math.PI / 2;
  green.position.set(0.08, 0.002, 0.08);
  g.add(green);

  // Hole
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.008, 8),
    new THREE.MeshLambertMaterial({ color: 0x111111 })
  );
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(0.08, 0.003, 0.08);
  g.add(hole);

  // Flag pin
  const pin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.002, 0.002, 0.1, 4),
    new THREE.MeshLambertMaterial({ color: 0xcccccc })
  );
  pin.position.set(0.08, 0.05, 0.08);
  g.add(pin);

  // Flag
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.025, 0.01);
  flagShape.lineTo(0, 0.02);
  const flag = new THREE.Mesh(
    new THREE.ShapeGeometry(flagShape),
    new THREE.MeshLambertMaterial({ color: 0xdd2222, side: THREE.DoubleSide })
  );
  flag.position.set(0.08, 0.08, 0.08);
  g.add(flag);

  // Sand bunker — organic pond shape with sand texture, top-left
  {
    const bunkerShape = new THREE.Shape();
    const bPts = 10;
    const bBaseR = 0.05 + Math.random() * 0.02;
    const bRadii: number[] = [];
    for (let i = 0; i < bPts; i++) bRadii.push(bBaseR + (Math.random() - 0.5) * 0.02);
    for (let i = 0; i <= bPts; i++) {
      const idx = i % bPts;
      const angle = (idx / bPts) * Math.PI * 2;
      const x = Math.cos(angle) * bRadii[idx];
      const y = Math.sin(angle) * bRadii[idx];
      if (i === 0) bunkerShape.moveTo(x, y); else bunkerShape.lineTo(x, y);
    }
    const bunkerMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(bunkerShape),
      new THREE.MeshLambertMaterial({ color: 0xddcc88 })
    );
    bunkerMesh.rotation.x = -Math.PI / 2;
    bunkerMesh.position.set(-0.12, 0.004, -0.12);
    g.add(bunkerMesh);
  }

  // Water hazard — organic pond shape, bottom-left
  {
    const hazardShape = new THREE.Shape();
    const hPts = 10;
    const hBaseR = 0.04 + Math.random() * 0.02;
    const hRadii: number[] = [];
    for (let i = 0; i < hPts; i++) hRadii.push(hBaseR + (Math.random() - 0.5) * 0.02);
    for (let i = 0; i <= hPts; i++) {
      const idx = i % hPts;
      const angle = (idx / hPts) * Math.PI * 2;
      const x = Math.cos(angle) * hRadii[idx];
      const y = Math.sin(angle) * hRadii[idx];
      if (i === 0) hazardShape.moveTo(x, y); else hazardShape.lineTo(x, y);
    }
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x2266aa, clearcoat: 1.0, roughness: 0.05,
      metalness: 0.15, transparent: true, opacity: 0.78,
      clearcoatRoughness: 0.1,
    });
    const water = new THREE.Mesh(new THREE.ShapeGeometry(hazardShape), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(-0.15, 0.005, 0.15);
    pondMeshes.push(water);
    g.add(water);
  }

  // One small tree in corner
  const tree = createDeciduousTree(false);
  tree.scale.setScalar(0.18);
  tree.position.set(0.3, 0, -0.3);
  g.add(tree);

  // Golf ball
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.005, 6, 6),
    new THREE.MeshLambertMaterial({ color: 0xffffff })
  );
  ball.position.set(-0.05, 0.005, 0);
  g.add(ball);

  // Grass blades on fairway
  for (let i = 0; i < 20; i++) {
    const blade = createGrassBlade();
    blade.position.set((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7);
    blade.rotation.y = Math.random() * Math.PI;
    g.add(blade);
  }

  return g;
}

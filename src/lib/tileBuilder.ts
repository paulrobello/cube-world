import * as THREE from "three";
import { Tile, TileType } from "./types";

const TILE_SIZE = 1;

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
      group.add(createBuilding());
      break;
    case "pond":
      group.add(createPond());
      break;
  }

  group.rotation.y = THREE.MathUtils.degToRad(tile.rotation);
  return group;
}

function createBasePlane(color: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
  const mat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.005; // Slight offset to prevent z-fighting with objects on top
  return mesh;
}

function createRoadStraight(): THREE.Group {
  const g = new THREE.Group();
  // Road base
  g.add(createBasePlane(0x666666));
  // Center line (dashed yellow)
  const lineGeo = new THREE.PlaneGeometry(0.04, 0.8);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  const line = new THREE.Mesh(lineGeo, lineMat);
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.01;
  g.add(line);
  // White edge lines
  for (const x of [-0.4, 0.4]) {
    const edgeGeo = new THREE.PlaneGeometry(0.03, TILE_SIZE);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(x, 0.005, 0);
    g.add(edge);
  }
  // 3D curbs (visible from any angle)
  for (const x of [-0.42, 0.42]) {
    const curbGeo = new THREE.BoxGeometry(0.08, 0.06, TILE_SIZE);
    const curbMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(x, 0.03, 0);
    g.add(curb);
  }
  // Raised center divider (3D, visible from any angle)
  const dividerGeo = new THREE.BoxGeometry(0.05, 0.04, 0.7);
  const dividerMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  const divider = new THREE.Mesh(dividerGeo, dividerMat);
  divider.position.set(0, 0.02, 0);
  g.add(divider);
  // Grass shoulders
  for (const x of [-0.47, 0.47]) {
    const shoulderGeo = new THREE.PlaneGeometry(0.06, TILE_SIZE);
    const shoulderMat = new THREE.MeshLambertMaterial({ color: 0x4a7c59 });
    const shoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(x, -0.001, 0);
    g.add(shoulder);
  }
  return g;
}

function createRoadTurn(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x666666));
  // Curved center line using a tube for consistent width
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0.01, -0.4),
    new THREE.Vector3(0, 0.01, 0),
    new THREE.Vector3(0.4, 0.01, 0)
  );
  const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.02, 4, false);
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  g.add(new THREE.Mesh(tubeGeo, tubeMat));
  // Outer curb (corner)
  const outerCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.42, 0.015, -0.5),
    new THREE.Vector3(-0.42, 0.015, -0.42),
    new THREE.Vector3(-0.5, 0.015, -0.42)
  );
  // Inner curb
  const innerCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.42, 0.015, -0.5),
    new THREE.Vector3(0.42, 0.015, 0.42),
    new THREE.Vector3(0.5, 0.015, 0.42)
  );
  const curbMat = new THREE.MeshLambertMaterial({ color: 0xcccccc });
  g.add(new THREE.Mesh(new THREE.TubeGeometry(outerCurve, 8, 0.03, 4, false), curbMat));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(innerCurve, 12, 0.03, 4, false), curbMat));
  return g;
}

function createRoadCross(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x666666));
  // Cross pattern lines
  for (const rot of [0, Math.PI / 2]) {
    const lineGeo = new THREE.PlaneGeometry(0.04, 0.8);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = rot;
    line.position.y = 0.01;
    g.add(line);
  }
  return g;
}

function createRoadTee(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x666666));
  // Straight line
  const lineGeo = new THREE.PlaneGeometry(0.04, 0.8);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  const line = new THREE.Mesh(lineGeo, lineMat);
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.01;
  g.add(line);
  // Branch
  const branchGeo = new THREE.PlaneGeometry(0.4, 0.04);
  const branchMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  const branch = new THREE.Mesh(branchGeo, branchMat);
  branch.rotation.x = -Math.PI / 2;
  branch.position.set(0.2, 0.005, 0);
  g.add(branch);
  return g;
}

function createGrass(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));
  // Random grass tufts
  for (let i = 0; i < 5; i++) {
    const x = (Math.random() - 0.5) * 0.7;
    const z = (Math.random() - 0.5) * 0.7;
    const height = 0.05 + Math.random() * 0.08;
    const tuftGeo = new THREE.ConeGeometry(0.03, height, 4);
    const tuftMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.3, 0.6, 0.3 + Math.random() * 0.2),
    });
    const tuft = new THREE.Mesh(tuftGeo, tuftMat);
    tuft.position.set(x, height / 2, z);
    g.add(tuft);
  }
  return g;
}

function createTrees(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));
  // 1-2 low-poly trees
  const count = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 0.5;
    const z = (Math.random() - 0.5) * 0.5;
    const tree = createTree();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(0.6 + Math.random() * 0.4);
    g.add(tree);
  }
  return g;
}

function createTree(): THREE.Group {
  const tree = new THREE.Group();
  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.15, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8b6914 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.075;
  tree.add(trunk);
  // Foliage layers
  for (let i = 0; i < 3; i++) {
    const r = 0.12 - i * 0.03;
    const h = 0.1;
    const foliageGeo = new THREE.ConeGeometry(r, h, 6);
    const foliageMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.28, 0.7, 0.25 + i * 0.08),
    });
    const foliage = new THREE.Mesh(foliageGeo, foliageMat);
    foliage.position.y = 0.15 + i * 0.07;
    tree.add(foliage);
  }
  return tree;
}

function createBuilding(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x999999));
  // Simple box building
  const h = 0.15 + Math.random() * 0.2;
  const w = 0.3 + Math.random() * 0.2;
  const d = 0.3 + Math.random() * 0.2;
  const buildGeo = new THREE.BoxGeometry(w, h, d);
  const colors = [0xcc9966, 0xbbbbbb, 0xaa8855, 0x99aabb];
  const buildMat = new THREE.MeshLambertMaterial({
    color: colors[Math.floor(Math.random() * colors.length)],
  });
  const building = new THREE.Mesh(buildGeo, buildMat);
  building.position.y = h / 2;
  g.add(building);
  // Roof
  const roofGeo = new THREE.BoxGeometry(w + 0.04, 0.03, d + 0.04);
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x664433 });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = h + 0.015;
  g.add(roof);
  return g;
}

function createPond(): THREE.Group {
  const g = new THREE.Group();
  g.add(createBasePlane(0x4a7c59));
  // Water surface
  const pondGeo = new THREE.CircleGeometry(0.25, 16);
  const pondMat = new THREE.MeshLambertMaterial({
    color: 0x4488cc,
    transparent: true,
    opacity: 0.7,
  });
  const pond = new THREE.Mesh(pondGeo, pondMat);
  pond.rotation.x = -Math.PI / 2;
  pond.position.y = 0.003;
  g.add(pond);
  return g;
}

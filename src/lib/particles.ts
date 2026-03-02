import * as THREE from "three";

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
}

function makePointsMesh(
  color: number,
  size: number,
  opacity: number,
  additive = false
): { points: THREE.Points; geo: THREE.BufferGeometry; mat: THREE.PointsMaterial } {
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  return { points, geo, mat };
}

function syncGeo(geo: THREE.BufferGeometry, particles: Particle[]): void {
  const n = particles.length;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = particles[i].x;
    pos[i * 3 + 1] = particles[i].y;
    pos[i * 3 + 2] = particles[i].z;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
}

export class ParticleManager {
  group: THREE.Group;

  // Source positions (set after rebuild)
  chimneyPositions: THREE.Vector3[] = [];
  treePositions: THREE.Vector3[] = [];

  private exhaust: Particle[] = [];
  private exhaustGeo: THREE.BufferGeometry;

  private fireflies: Particle[] = [];
  private fireflyGeo: THREE.BufferGeometry;
  private fireflyMat: THREE.PointsMaterial;

  private leaves: Particle[] = [];
  private leafGeo: THREE.BufferGeometry;

  private smoke: Particle[] = [];
  private smokeGeo: THREE.BufferGeometry;

  private crash: Particle[] = [];
  private crashGeo: THREE.BufferGeometry;

  constructor() {
    this.group = new THREE.Group();

    const ex = makePointsMesh(0x999999, 0.025, 0.4);
    this.exhaustGeo = ex.geo;
    this.group.add(ex.points);

    const ff = makePointsMesh(0xccff66, 0.04, 0.8, true);
    this.fireflyGeo = ff.geo;
    this.fireflyMat = ff.mat;
    this.group.add(ff.points);

    const lf = makePointsMesh(0xcc8833, 0.025, 0.7);
    this.leafGeo = lf.geo;
    this.group.add(lf.points);

    const sm = makePointsMesh(0xaaaaaa, 0.03, 0.35);
    this.smokeGeo = sm.geo;
    this.group.add(sm.points);

    const cr = makePointsMesh(0xff8800, 0.05, 0.9, true);
    this.crashGeo = cr.geo;
    this.group.add(cr.points);
  }

  spawnCrash(position: THREE.Vector3): void {
    for (let i = 0; i < 40; i++) {
      this.crash.push({
        x: position.x,
        y: position.y,
        z: position.z,
        vx: (Math.random() - 0.5) * 4,
        vy: Math.random() * 4,
        vz: (Math.random() - 0.5) * 4,
        life: 0.8 + Math.random() * 0.5,
        maxLife: 1.3,
      });
    }
  }

  update(
    dt: number,
    dayFactor: number,
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    carMoving: boolean
  ): void {
    // === Exhaust puffs ===
    if (carMoving && Math.random() < 0.4) {
      const outward = carPos.clone().normalize();
      // Right side of car (cross forward × outward)
      const rightVec = carForward.clone().cross(outward).normalize();
      const off = carForward.clone().multiplyScalar(-0.22).add(rightVec.clone().multiplyScalar(-0.06));
      this.exhaust.push({
        x: carPos.x + off.x,
        y: carPos.y + off.y,
        z: carPos.z + off.z,
        vx: outward.x * 0.2 + (Math.random() - 0.5) * 0.15,
        vy: outward.y * 0.2 + (Math.random() - 0.5) * 0.15,
        vz: outward.z * 0.2 + (Math.random() - 0.5) * 0.15,
        life: 0.6,
        maxLife: 0.6,
      });
    }
    while (this.exhaust.length > 25) this.exhaust.shift();

    // === Fireflies (night) ===
    if (dayFactor < 0.3 && this.fireflies.length < 18 && Math.random() < 0.03) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 1.5;
      this.fireflies.push({
        x: Math.cos(a) * r,
        y: (Math.random() - 0.5) * 3,
        z: Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 0.2,
        vy: (Math.random() - 0.5) * 0.1,
        vz: (Math.random() - 0.5) * 0.2,
        life: 3 + Math.random() * 5,
        maxLife: 6,
      });
    }
    this.fireflyMat.opacity =
      dayFactor < 0.3 ? ((0.3 - dayFactor) / 0.3) * 0.8 : 0;

    // === Falling leaves ===
    if (
      this.treePositions.length > 0 &&
      this.leaves.length < 25 &&
      Math.random() < 0.04
    ) {
      const t =
        this.treePositions[
          Math.floor(Math.random() * this.treePositions.length)
        ];
      // Face normal = normalized tree position (trees sit on cube surface)
      const fn = t.clone().normalize();
      // "Fall" direction is negative face normal (toward cube)
      const fallSpeed = 0.05 + Math.random() * 0.05;
      // Lateral drift perpendicular to face normal
      const perp1 = new THREE.Vector3(1, 0, 0);
      if (Math.abs(fn.dot(perp1)) > 0.9) perp1.set(0, 1, 0);
      const tangent1 = new THREE.Vector3().crossVectors(fn, perp1).normalize();
      const tangent2 = new THREE.Vector3().crossVectors(fn, tangent1).normalize();
      const drift1 = (Math.random() - 0.5) * 0.15;
      const drift2 = (Math.random() - 0.5) * 0.15;
      this.leaves.push({
        x: t.x + tangent1.x * (Math.random() - 0.5) * 0.15 + fn.x * 0.12,
        y: t.y + tangent1.y * (Math.random() - 0.5) * 0.15 + fn.y * 0.12,
        z: t.z + tangent1.z * (Math.random() - 0.5) * 0.15 + fn.z * 0.12,
        vx: -fn.x * fallSpeed + tangent1.x * drift1 + tangent2.x * drift2,
        vy: -fn.y * fallSpeed + tangent1.y * drift1 + tangent2.y * drift2,
        vz: -fn.z * fallSpeed + tangent1.z * drift1 + tangent2.z * drift2,
        life: 3,
        maxLife: 3,
      });
    }

    // === Chimney smoke ===
    for (const cp of this.chimneyPositions) {
      if (this.smoke.length >= 50) break;
      if (Math.random() < 0.06) {
        const n = cp.clone().normalize();
        this.smoke.push({
          x: cp.x,
          y: cp.y,
          z: cp.z,
          vx: n.x * 0.12 + (Math.random() - 0.5) * 0.04,
          vy: n.y * 0.12 + (Math.random() - 0.5) * 0.04,
          vz: n.z * 0.12 + (Math.random() - 0.5) * 0.04,
          life: 2.0,
          maxLife: 2.0,
        });
      }
    }

    // === Update all particles ===
    this.tickList(this.exhaust, dt, 0);
    this.tickList(this.crash, dt, 3.0);
    this.tickList(this.smoke, dt, 0);

    // Firefly wobble
    for (const p of this.fireflies) {
      p.vx += (Math.random() - 0.5) * dt * 0.6;
      p.vz += (Math.random() - 0.5) * dt * 0.6;
      p.vx *= 0.98;
      p.vz *= 0.98;
    }
    this.tickList(this.fireflies, dt, 0);

    // Leaf drift (gentle sinusoidal wobble)
    for (const p of this.leaves) {
      const wobble = dt * 0.08;
      p.vx += Math.sin(p.life * 3) * wobble;
      p.vy += Math.sin(p.life * 2.7) * wobble;
      p.vz += Math.cos(p.life * 2.3) * wobble;
    }
    this.tickList(this.leaves, dt, 0);

    // Sync geometries
    syncGeo(this.exhaustGeo, this.exhaust);
    syncGeo(this.fireflyGeo, this.fireflies);
    syncGeo(this.leafGeo, this.leaves);
    syncGeo(this.smokeGeo, this.smoke);
    syncGeo(this.crashGeo, this.crash);
  }

  private tickList(list: Particle[], dt: number, gravity: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (gravity) p.vy -= gravity * dt;
      p.life -= dt;
      if (p.life <= 0) list.splice(i, 1);
    }
  }

  reset(): void {
    this.exhaust.length = 0;
    this.fireflies.length = 0;
    this.leaves.length = 0;
    this.smoke.length = 0;
    this.crash.length = 0;
    this.chimneyPositions = [];
    this.treePositions = [];
  }
}

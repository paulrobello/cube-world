import * as THREE from "three";

interface Person {
  mesh: THREE.Group;
  normal: THREE.Vector3;
  tangent1: THREE.Vector3;
  tangent2: THREE.Vector3;
  basePos: THREE.Vector3;
  offsetX: number;
  offsetZ: number;
  vx: number;
  vz: number;
  timer: number;
}

export class PeopleManager {
  group: THREE.Group;
  private people: Person[] = [];

  constructor() {
    this.group = new THREE.Group();
  }

  rebuild(
    nonRoadTiles: { pos: THREE.Vector3; normal: THREE.Vector3 }[]
  ): void {
    this.group.clear();
    this.people = [];

    for (const { pos, normal } of nonRoadTiles) {
      if (Math.random() > 0.85) continue; // 85% chance per tile
      const count = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const person = this.createPerson(pos, normal);
        this.people.push(person);
        this.group.add(person.mesh);
      }
    }
  }

  private createPerson(
    tilePos: THREE.Vector3,
    normal: THREE.Vector3
  ): Person {
    const g = new THREE.Group();

    const skinColors = [0xffccaa, 0xddaa88, 0xbb8866, 0x886644, 0xaa7755];
    const shirtColors = [
      0xcc3333, 0x3366cc, 0x33aa55, 0xcccc22, 0xcc66cc, 0xffffff, 0x222222,
      0xff8844, 0x6644aa,
    ];
    const skinColor = skinColors[Math.floor(Math.random() * skinColors.length)];
    const shirtColor =
      shirtColors[Math.floor(Math.random() * shirtColors.length)];

    // Body
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.006, 0.022, 4),
      new THREE.MeshLambertMaterial({ color: shirtColor })
    );
    body.position.y = 0.018;
    g.add(body);

    // Head
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.005, 5, 4),
      new THREE.MeshLambertMaterial({ color: skinColor })
    );
    head.position.y = 0.035;
    g.add(head);

    // Legs
    const legMat = new THREE.MeshLambertMaterial({ color: 0x333355 });
    for (const x of [-0.003, 0.003]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.002, 0.002, 0.012, 3),
        legMat
      );
      leg.position.set(x, 0.006, 0);
      g.add(leg);
    }

    // Compute tangent frame for the face
    const up = normal.clone();
    let right = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.dot(right)) > 0.9) right.set(0, 0, 1);
    const t1 = new THREE.Vector3().crossVectors(up, right).normalize();
    const t2 = new THREE.Vector3().crossVectors(up, t1).normalize();

    // Orient to stand on surface
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      up
    );
    g.quaternion.copy(quat);

    // Random position within tile bounds
    const ox = (Math.random() - 0.5) * 0.3;
    const oz = (Math.random() - 0.5) * 0.3;

    const worldPos = tilePos
      .clone()
      .add(t1.clone().multiplyScalar(ox))
      .add(t2.clone().multiplyScalar(oz));
    g.position.copy(worldPos);

    return {
      mesh: g,
      normal: up,
      tangent1: t1,
      tangent2: t2,
      basePos: tilePos.clone(),
      offsetX: ox,
      offsetZ: oz,
      vx: (Math.random() - 0.5) * 0.04,
      vz: (Math.random() - 0.5) * 0.04,
      timer: 1 + Math.random() * 3,
    };
  }

  update(dt: number): void {
    for (const p of this.people) {
      p.timer -= dt;
      if (p.timer <= 0) {
        // Change direction
        p.timer = 1.5 + Math.random() * 3;
        p.vx = (Math.random() - 0.5) * 0.04;
        p.vz = (Math.random() - 0.5) * 0.04;
      }

      // Move within tile bounds
      p.offsetX += p.vx * dt;
      p.offsetZ += p.vz * dt;

      // Clamp to tile
      const limit = 0.35;
      if (Math.abs(p.offsetX) > limit) {
        p.offsetX = Math.sign(p.offsetX) * limit;
        p.vx *= -1;
      }
      if (Math.abs(p.offsetZ) > limit) {
        p.offsetZ = Math.sign(p.offsetZ) * limit;
        p.vz *= -1;
      }

      // Update world position
      p.mesh.position
        .copy(p.basePos)
        .add(p.tangent1.clone().multiplyScalar(p.offsetX))
        .add(p.tangent2.clone().multiplyScalar(p.offsetZ));
    }
  }
}

import * as THREE from "three";

export type LightState = "green" | "yellow" | "red";

interface TrafficLightUnit {
  group: THREE.Group;
  redMat: THREE.MeshBasicMaterial;
  yellowMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
}

export class TrafficLightManager {
  group: THREE.Group;
  private lights: TrafficLightUnit[] = [];
  private cycleTime = 0;
  private state: LightState = "green";

  constructor() {
    this.group = new THREE.Group();
  }

  rebuild(
    intersections: { pos: THREE.Vector3; normal: THREE.Vector3 }[]
  ): void {
    this.group.clear();
    this.lights = [];

    for (const { pos, normal } of intersections) {
      const tl = this.createUnit(pos, normal);
      this.lights.push(tl);
      this.group.add(tl.group);
    }
  }

  private createUnit(
    pos: THREE.Vector3,
    normal: THREE.Vector3
  ): TrafficLightUnit {
    const g = new THREE.Group();

    // Compute tangent directions on the face
    const up = normal.clone();
    let right = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.dot(right)) > 0.9) right.set(0, 0, 1);
    const tangent = new THREE.Vector3().crossVectors(up, right).normalize();

    // Position: offset from tile center to the edge
    const basePos = pos
      .clone()
      .add(tangent.clone().multiplyScalar(0.38))
      .add(up.clone().multiplyScalar(0.005));

    // Pole
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
    const poleGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.22, 5);
    const pole = new THREE.Mesh(poleGeo, poleMat);

    // Orient pole along face normal
    const poleQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      up
    );
    pole.quaternion.copy(poleQuat);
    pole.position.copy(basePos).add(up.clone().multiplyScalar(0.11));
    g.add(pole);

    // Housing
    const housingGeo = new THREE.BoxGeometry(0.035, 0.09, 0.025);
    const housingMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.quaternion.copy(poleQuat);
    housing.position.copy(basePos).add(up.clone().multiplyScalar(0.27));
    g.add(housing);

    // Light bulbs
    const lightGeo = new THREE.SphereGeometry(0.01, 6, 6);
    const redMat = new THREE.MeshBasicMaterial({ color: 0x330000 });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0x333300 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x003300 });

    const offsets = [0.025, 0, -0.025]; // red, yellow, green (top to bottom)
    const mats = [redMat, yellowMat, greenMat];

    for (let i = 0; i < 3; i++) {
      const bulb = new THREE.Mesh(lightGeo, mats[i]);
      bulb.position
        .copy(basePos)
        .add(up.clone().multiplyScalar(0.27 + offsets[i]));
      bulb.quaternion.copy(poleQuat);
      g.add(bulb);
    }

    return { group: g, redMat, yellowMat, greenMat };
  }

  update(dt: number): LightState {
    this.cycleTime += dt;
    const cycle = this.cycleTime % 8;

    if (cycle < 4) this.state = "green";
    else if (cycle < 5.5) this.state = "yellow";
    else this.state = "red";

    const rOn = this.state === "red" ? 0xff0000 : 0x330000;
    const yOn = this.state === "yellow" ? 0xffcc00 : 0x333300;
    const gOn = this.state === "green" ? 0x00ff00 : 0x003300;

    for (const tl of this.lights) {
      tl.redMat.color.setHex(rOn);
      tl.yellowMat.color.setHex(yOn);
      tl.greenMat.color.setHex(gOn);
    }

    return this.state;
  }

  get currentState(): LightState {
    return this.state;
  }
}

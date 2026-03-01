import * as THREE from "three";

/**
 * Pine tree air freshener that dangles from the rearview mirror in hood cam.
 * Simple pendulum physics — swings with lateral acceleration (turns).
 */
export class AirFreshener {
  group: THREE.Group;
  private swing = 0; // current angle in radians
  private swingVel = 0; // angular velocity
  private lastTravelDir = new THREE.Vector3();
  private lastFaceNormal = new THREE.Vector3();

  // Pendulum params
  private readonly gravity = 8;
  private readonly damping = 0.92;
  private readonly lateralScale = 12;
  private readonly maxSwing = Math.PI / 4; // 45°

  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 999;
    this.buildTree();
  }

  private buildTree(): void {
    // String
    const stringGeo = new THREE.CylinderGeometry(0.002, 0.002, 0.08, 4);
    const stringMat = new THREE.MeshBasicMaterial({ color: 0x555555, depthTest: false });
    const string = new THREE.Mesh(stringGeo, stringMat);
    string.position.y = -0.04;
    this.group.add(string);

    // Pine tree shape — flat triangle
    const treeShape = new THREE.Shape();
    treeShape.moveTo(0, 0);
    treeShape.lineTo(-0.025, -0.05);
    treeShape.lineTo(0.025, -0.05);
    treeShape.closePath();

    const treeGeo = new THREE.ShapeGeometry(treeShape);
    const treeMat = new THREE.MeshBasicMaterial({
      color: 0x2d8c3c,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const tree = new THREE.Mesh(treeGeo, treeMat);
    tree.position.y = -0.105;
    this.group.add(tree);

    // Trunk — tiny rectangle
    const trunkGeo = new THREE.PlaneGeometry(0.008, 0.012);
    const trunkMat = new THREE.MeshBasicMaterial({
      color: 0x6b4226,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = -0.06;
    tree.add(trunk);
  }

  update(dt: number, travelDir: THREE.Vector3, faceNormal: THREE.Vector3): void {
    if (!this.group.visible || dt <= 0) return;

    // Compute lateral acceleration from change in travel direction
    if (this.lastTravelDir.lengthSq() > 0.01) {
      // Cross product of old and new travel dir gives turn direction
      const cross = new THREE.Vector3().crossVectors(this.lastTravelDir, travelDir);
      // Dot with face normal gives signed turn magnitude
      const turnAmount = cross.dot(faceNormal);
      this.swingVel += turnAmount * this.lateralScale;
    }

    this.lastTravelDir.copy(travelDir);
    this.lastFaceNormal.copy(faceNormal);

    // Pendulum physics
    this.swingVel -= Math.sin(this.swing) * this.gravity * dt;
    this.swingVel *= this.damping;
    this.swing += this.swingVel * dt;
    this.swing = THREE.MathUtils.clamp(this.swing, -this.maxSwing, this.maxSwing);

    // Apply rotation — swing around the Z axis (left/right from driver's perspective)
    this.group.rotation.z = this.swing;
  }

  /** Attach to camera for hood cam */
  attachToCamera(camera: THREE.Camera): void {
    camera.add(this.group);
    // Position: hanging from top-right of view, past near clip plane
    this.group.position.set(0.06, 0.05, -0.3);
    this.group.scale.setScalar(1.5);
    this.group.visible = true;
  }

  detachFromCamera(camera: THREE.Camera): void {
    camera.remove(this.group);
    this.group.visible = false;
    this.swing = 0;
    this.swingVel = 0;
  }
}

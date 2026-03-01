import * as THREE from "three";

/**
 * Pine tree air freshener that dangles from the rearview mirror in hood cam.
 * Simple pendulum physics — swings with lateral acceleration (turns).
 */
export class AirFreshener {
  /** Attach this to the camera */
  group: THREE.Group;
  /** Pivot point at the top — rotation applied here for swing */
  private pivot: THREE.Group;

  private swing = 0;
  private swingVel = 0;
  private lastTravelDir = new THREE.Vector3();

  private readonly gravity = 8;
  private readonly damping = 0.93;
  private readonly lateralScale = 15;
  private readonly maxSwing = Math.PI / 5;

  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 999;

    // Pivot at the attachment point (top of string)
    this.pivot = new THREE.Group();
    this.group.add(this.pivot);

    this.buildTree();
  }

  private buildTree(): void {
    const mat = (color: number) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      });
      return m;
    };
    const setOrder = (mesh: THREE.Mesh) => { mesh.renderOrder = 9999; };

    // String hanging down from pivot (0,0,0)
    const stringGeo = new THREE.CylinderGeometry(0.001, 0.001, 0.04, 3);
    const string = new THREE.Mesh(stringGeo, mat(0x444444));
    setOrder(string);
    string.position.y = -0.02;
    this.pivot.add(string);

    // Tree body — triangle hanging below string
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(-0.015, -0.03);
    shape.lineTo(0.015, -0.03);
    shape.closePath();
    const tree = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(0x2d8c3c));
    setOrder(tree);
    tree.position.y = -0.04;
    this.pivot.add(tree);

    // Small trunk
    const trunk = new THREE.Mesh(new THREE.PlaneGeometry(0.005, 0.008), mat(0x6b4226));
    setOrder(trunk);
    trunk.position.y = -0.035;
    tree.add(trunk);
  }

  update(dt: number, travelDir: THREE.Vector3, faceNormal: THREE.Vector3): void {
    if (!this.group.visible || dt <= 0) return;

    if (this.lastTravelDir.lengthSq() > 0.01) {
      const cross = new THREE.Vector3().crossVectors(this.lastTravelDir, travelDir);
      const turnAmount = cross.dot(faceNormal);
      this.swingVel += turnAmount * this.lateralScale;
    }
    this.lastTravelDir.copy(travelDir);

    // Pendulum
    this.swingVel -= Math.sin(this.swing) * this.gravity * dt;
    this.swingVel *= this.damping;
    this.swing += this.swingVel * dt;
    this.swing = THREE.MathUtils.clamp(this.swing, -this.maxSwing, this.maxSwing);

    // Swing left/right in camera space (Z axis = into screen, X = right)
    // Rotate pivot around Z for pendulum swing
    this.pivot.rotation.z = this.swing;
  }

  attachToCamera(camera: THREE.Camera): void {
    camera.add(this.group);
    // In camera local space: X=right, Y=up, -Z=forward
    // Small dangling freshener, slightly right of center
    this.group.position.set(0.005, 0.012, -0.12);
    this.group.scale.setScalar(0.12);
    this.group.visible = true;
  }

  detachFromCamera(camera: THREE.Camera): void {
    camera.remove(this.group);
    this.group.visible = false;
    this.swing = 0;
    this.swingVel = 0;
  }
}

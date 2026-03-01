import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;

  private camera: THREE.PerspectiveCamera;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  update(
    dt: number,
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    cameraDistance: number
  ): void {
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance);
        break;
      case "topdown":
        this.updateTopDown(carPos, cameraDistance, carForward);
        break;
      case "cinematic":
        this.updateCinematic(dt, cameraDistance);
        break;
      case "hood":
        this.updateHood();
        break;
    }
  }

  private updateFollow(carPos: THREE.Vector3, dist: number): void {
    if (carPos.lengthSq() > 0.01) {
      const carDir = carPos.clone().normalize();
      const targetDir = carDir
        .clone()
        .add(new THREE.Vector3(0, 0.4, 0))
        .normalize();
      const targetCamPos = targetDir.multiplyScalar(dist);
      this.camera.position.lerp(targetCamPos, 0.015);
      this.camera.position.normalize().multiplyScalar(dist);
    }
    this.camera.lookAt(0, 0, 0);
  }

  private updateTopDown(carPos: THREE.Vector3, dist: number, carForward: THREE.Vector3): void {
    const normal = carPos.clone().normalize();
    const target = carPos.clone().add(normal.clone().multiplyScalar(dist * 0.6));
    this.camera.position.lerp(target, 0.04);
    this.camera.lookAt(carPos);
    this.camera.up.copy(carForward);
  }

  private updateCinematic(dt: number, dist: number): void {
    this.cinematicAngle += dt * 0.15;
    const target = new THREE.Vector3(
      Math.cos(this.cinematicAngle) * dist,
      dist * 0.5,
      Math.sin(this.cinematicAngle) * dist
    );
    this.camera.position.lerp(target, 0.02);
    this.camera.lookAt(0, 0, 0);
  }

  attachHoodCam(carMesh: THREE.Object3D): void {
    carMesh.add(this.camera);
    // Car faces +Z. Camera default looks -Z. Rotate 180° on Y to look +Z.
    // Tilt down slightly (-0.15 rad ≈ -8°) to see road ahead, not sky.
    this.camera.position.set(0, 0.35, -0.4);
    this.camera.rotation.set(-0.15, Math.PI, 0);
    this.camera.up.set(0, 1, 0);
    this._hoodParent = carMesh;
  }

  detachHoodCam(): void {
    if (this._hoodParent) {
      // Get world position before detaching
      const worldPos = new THREE.Vector3();
      this.camera.getWorldPosition(worldPos);
      this._hoodParent.remove(this.camera);
      this.camera.position.copy(worldPos);
      this.camera.up.set(0, 1, 0);
      this._hoodParent = null;
    }
  }

  private _hoodParent: THREE.Object3D | null = null;

  get isHoodAttached(): boolean {
    return this._hoodParent !== null;
  }

  private updateHood(): void {
    // Camera is parented to car — nothing to do, transforms are automatic
  }
}

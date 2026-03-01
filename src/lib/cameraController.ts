import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;
  private camera: THREE.PerspectiveCamera;
  private _hoodParent: THREE.Object3D | null = null;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  get isHoodAttached(): boolean {
    return this._hoodParent !== null;
  }

  attachHoodCam(carMesh: THREE.Object3D): void {
    carMesh.add(this.camera);
    // Car local: Y=up from road, Z=forward. Camera default looks -Z.
    // Position above hood, looking forward (+Z)
    this.camera.position.set(0, 0.4, 0.05);
    this.camera.rotation.set(0, Math.PI, 0);
    this._hoodParent = carMesh;
  }

  detachHoodCam(): void {
    if (this._hoodParent) {
      const worldPos = new THREE.Vector3();
      this.camera.getWorldPosition(worldPos);
      this._hoodParent.remove(this.camera);
      this.camera.position.copy(worldPos);
      this.camera.rotation.set(0, 0, 0);
      this.camera.up.set(0, 1, 0);
      this._hoodParent = null;
    }
  }

  update(
    dt: number,
    carPos: THREE.Vector3,
    travelDir: THREE.Vector3,
    faceNormal: THREE.Vector3,
    cameraDistance: number
  ): void {
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance);
        break;
      case "topdown":
        this.updateTopDown(carPos, cameraDistance, travelDir);
        break;
      case "cinematic":
        this.updateCinematic(dt, cameraDistance);
        break;
      case "hood":
        // Camera is parented — nothing to compute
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
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
  }

  private updateTopDown(carPos: THREE.Vector3, dist: number, travelDir: THREE.Vector3): void {
    const normal = carPos.clone().normalize();
    const target = carPos.clone().add(normal.clone().multiplyScalar(dist * 0.6));
    this.camera.position.lerp(target, 0.04);
    this.camera.up.copy(travelDir);
    this.camera.lookAt(carPos);
  }

  private updateCinematic(dt: number, dist: number): void {
    this.cinematicAngle += dt * 0.15;
    const target = new THREE.Vector3(
      Math.cos(this.cinematicAngle) * dist,
      dist * 0.5,
      Math.sin(this.cinematicAngle) * dist
    );
    this.camera.position.lerp(target, 0.02);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
  }
}

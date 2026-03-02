import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;
  private camera: THREE.PerspectiveCamera;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  /** Smoothed travel direction for follow cam (persists across frames) */
  private _followTravelDir = new THREE.Vector3(0, 0, 1);

  update(
    dt: number,
    carPos: THREE.Vector3,
    travelDir: THREE.Vector3,
    faceNormal: THREE.Vector3,
    cameraDistance: number
  ): void {
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance, faceNormal, travelDir);
        break;
      case "topdown":
        this.updateTopDown(carPos, cameraDistance, travelDir);
        break;
      case "cinematic":
        this.updateCinematic(dt, cameraDistance);
        break;
      case "hood":
        this.updateHood(carPos, travelDir, faceNormal);
        break;
    }
  }

  private _followUp = new THREE.Vector3(0, 1, 0);

  private updateFollow(carPos: THREE.Vector3, dist: number, faceNormal: THREE.Vector3, travelDir: THREE.Vector3): void {
    // Smoothly track face normal and travel direction
    this._followUp.lerp(faceNormal, 0.04).normalize();
    this._followTravelDir.lerp(travelDir, 0.04).normalize();

    if (carPos.lengthSq() > 0.01) {
      // Camera behind the car (opposite travel dir), raised along face normal
      const targetCamPos = carPos.clone()
        .add(this._followTravelDir.clone().multiplyScalar(-1.5))
        .add(this._followUp.clone().multiplyScalar(1.0))
        .normalize()
        .multiplyScalar(dist);
      this.camera.position.lerp(targetCamPos, 0.03);
      this.camera.position.normalize().multiplyScalar(dist);
    }

    this.camera.up.copy(this._followUp);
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

  private updateHood(carPos: THREE.Vector3, travelDir: THREE.Vector3, faceNormal: THREE.Vector3): void {
    // Exact position: behind car along travel direction, raised along face normal
    const targetPos = carPos.clone()
      .add(faceNormal.clone().multiplyScalar(0.3))
      .add(travelDir.clone().multiplyScalar(-0.3));

    // Look well ahead
    const targetLook = carPos.clone()
      .add(faceNormal.clone().multiplyScalar(0.1))
      .add(travelDir.clone().multiplyScalar(2.0));

    // Smooth follow — fast enough to not lag, slow enough to not snap
    this.camera.position.lerp(targetPos, 0.15);
    this.camera.up.lerp(faceNormal, 0.15);

    // Smooth look direction via quaternion slerp
    const targetQuat = new THREE.Quaternion();
    const dummy = this.camera.clone();
    dummy.position.copy(this.camera.position);
    dummy.up.copy(this.camera.up);
    dummy.lookAt(targetLook);
    targetQuat.copy(dummy.quaternion);
    this.camera.quaternion.slerp(targetQuat, 0.12);
  }
}

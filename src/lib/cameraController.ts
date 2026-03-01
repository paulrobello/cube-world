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
    carQuat: THREE.Quaternion,
    cameraDistance: number
  ): void {
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance);
        break;
      case "topdown":
        this.updateTopDown(cameraDistance);
        break;
      case "cinematic":
        this.updateCinematic(dt, cameraDistance);
        break;
      case "hood":
        this.updateHood(carPos, carQuat);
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

  private updateTopDown(dist: number): void {
    const target = new THREE.Vector3(0, dist, 0.01);
    this.camera.position.lerp(target, 0.03);
    this.camera.lookAt(0, 0, 0);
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

  private updateHood(carPos: THREE.Vector3, carQuat: THREE.Quaternion): void {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(carQuat);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(carQuat);
    // Position above and slightly ahead of the car
    const camPos = carPos.clone()
      .add(up.clone().multiplyScalar(0.35))
      .add(forward.clone().multiplyScalar(0.15));
    this.camera.position.lerp(camPos, 0.12);
    const lookTarget = this.camera.position.clone().add(forward.clone().multiplyScalar(2));
    this.camera.lookAt(lookTarget);
  }
}

import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;
  private lastCarPos = new THREE.Vector3();
  private smoothMoveDir = new THREE.Vector3(0, 0, 1);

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
    // Track movement direction for hood cam
    const delta = carPos.clone().sub(this.lastCarPos);
    if (delta.lengthSq() > 0.00001) {
      this.smoothMoveDir.lerp(delta.normalize(), 0.1).normalize();
    }
    this.lastCarPos.copy(carPos);
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance);
        break;
      case "topdown":
        this.updateTopDown(carPos, cameraDistance);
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

  private updateTopDown(carPos: THREE.Vector3, dist: number): void {
    // Position camera above the car along its face normal (outward from cube center)
    const normal = carPos.clone().normalize();
    const target = normal.multiplyScalar(dist);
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

  private updateHood(carPos: THREE.Vector3, _carQuat: THREE.Quaternion): void {
    // Use face normal as "up" and actual movement direction as "forward"
    const up = carPos.clone().normalize();
    const forward = this.smoothMoveDir.clone();
    // Remove any component along the normal so forward is tangent to the face
    forward.sub(up.clone().multiplyScalar(forward.dot(up))).normalize();

    // Position: above the car, slightly behind
    const camPos = carPos.clone()
      .add(up.clone().multiplyScalar(0.3))
      .add(forward.clone().multiplyScalar(-0.1));
    this.camera.position.lerp(camPos, 0.12);

    // Look ahead along the road
    const lookTarget = carPos.clone()
      .add(up.clone().multiplyScalar(0.15))
      .add(forward.clone().multiplyScalar(1.5));
    this.camera.lookAt(lookTarget);
  }
}

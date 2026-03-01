import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;
  private lastCarPos = new THREE.Vector3();
  private smoothForward = new THREE.Vector3(1, 0, 0);

  private camera: THREE.PerspectiveCamera;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  update(
    dt: number,
    carPos: THREE.Vector3,
    _carQuat: THREE.Quaternion,
    cameraDistance: number
  ): void {
    // Compute tangential movement direction (projected onto face plane)
    const delta = carPos.clone().sub(this.lastCarPos);
    if (delta.lengthSq() > 0.000001) {
      const normal = carPos.clone().normalize();
      // Remove radial component to get pure tangential movement
      const tangent = delta.clone().sub(normal.clone().multiplyScalar(delta.dot(normal)));
      if (tangent.lengthSq() > 0.000001) {
        this.smoothForward.lerp(tangent.normalize(), 0.08).normalize();
      }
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
        this.updateHood(carPos, cameraDistance);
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
    // Directly above the car, looking down at the car (not the origin)
    const normal = carPos.clone().normalize();
    const target = carPos.clone().add(normal.clone().multiplyScalar(dist * 0.6));
    this.camera.position.lerp(target, 0.04);
    // Look at the car, not the cube center
    const lookAt = carPos.clone();
    this.camera.lookAt(lookAt);
    // Fix the camera "up" so it doesn't spin — use the tangential forward as reference
    this.camera.up.copy(this.smoothForward);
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

  private updateHood(carPos: THREE.Vector3, _dist: number): void {
    const normal = carPos.clone().normalize();
    const forward = this.smoothForward.clone();

    // Position: slightly behind and above the car
    const camPos = carPos.clone()
      .add(normal.clone().multiplyScalar(0.25))
      .add(forward.clone().multiplyScalar(-0.05));
    this.camera.position.lerp(camPos, 0.15);

    // Look well ahead along the road
    const lookTarget = carPos.clone()
      .add(normal.clone().multiplyScalar(0.1))
      .add(forward.clone().multiplyScalar(2.0));
    this.camera.lookAt(lookTarget);

    // Up direction is the face normal
    this.camera.up.copy(normal);
  }
}

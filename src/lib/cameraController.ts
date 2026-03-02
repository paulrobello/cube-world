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
    travelDir: THREE.Vector3,
    faceNormal: THREE.Vector3,
    cameraDistance: number
  ): void {
    switch (this.mode) {
      case "follow":
        this.updateFollow(carPos, cameraDistance, faceNormal);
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

  private updateFollow(carPos: THREE.Vector3, dist: number, faceNormal: THREE.Vector3): void {
    if (carPos.lengthSq() > 0.01) {
      const carDir = carPos.clone().normalize();
      // Offset camera along face normal instead of fixed Y
      const targetDir = carDir
        .clone()
        .add(faceNormal.clone().multiplyScalar(0.4))
        .normalize();
      const targetCamPos = targetDir.multiplyScalar(dist);
      this.camera.position.lerp(targetCamPos, 0.015);
      this.camera.position.normalize().multiplyScalar(dist);
    }
    // Slerp the up vector using face normal to avoid sudden flips
    const targetUp = faceNormal.clone();
    this.camera.up.lerp(targetUp, 0.02).normalize();

    // Smooth look direction via quaternion slerp instead of instant lookAt
    const dummy = this.camera.clone();
    dummy.up.copy(this.camera.up);
    dummy.lookAt(0, 0, 0);
    this.camera.quaternion.slerp(dummy.quaternion, 0.03);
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

import * as THREE from "three";

export type CameraMode = "follow" | "topdown" | "cinematic" | "hood";

export class CameraController {
  mode: CameraMode = "follow";
  private cinematicAngle = 0;
  private camera: THREE.PerspectiveCamera;

  // Follow camera persistent state
  private _followUp = new THREE.Vector3(0, 1, 0);
  private _followTravelDir = new THREE.Vector3(0, 0, 1);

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

  private updateFollow(carPos: THREE.Vector3, dist: number, faceNormal: THREE.Vector3, travelDir: THREE.Vector3): void {
    // Smoothly track vectors with simple lerp + normalize (safe, no quaternion edge cases)
    // Cap angular change per frame for up vector and travel dir
    const maxAngle = 0.02; // radians per frame (~1.1°)
    const slerpClamped = (from: THREE.Vector3, to: THREE.Vector3, limit: number) => {
      const angle = from.angleTo(to);
      if (angle < 0.001) return;
      const t = Math.min(limit / angle, 1.0);
      from.lerp(to, t).normalize();
    };
    slerpClamped(this._followUp, faceNormal, maxAngle);
    slerpClamped(this._followTravelDir, travelDir, maxAngle);

    if (carPos.lengthSq() > 0.01) {
      // Target: behind car, raised along face normal
      const targetCamPos = carPos.clone()
        .add(this._followTravelDir.clone().multiplyScalar(-1.5))
        .add(this._followUp.clone().multiplyScalar(1.0))
        .normalize()
        .multiplyScalar(dist);

      // Lerp position, then re-project onto sphere
      // Cap maximum movement per frame to prevent whipping
      const maxMove = 0.04; // max distance per frame
      const diff = targetCamPos.clone().sub(this.camera.position);
      const diffLen = diff.length();
      if (diffLen > maxMove) {
        diff.multiplyScalar(maxMove / diffLen);
        this.camera.position.add(diff);
      } else {
        this.camera.position.lerp(targetCamPos, 0.03);
      }
      this.camera.position.normalize().multiplyScalar(dist);
    }

    this.camera.up.copy(this._followUp);
    // Smooth look rotation via quaternion slerp
    const prevQuat = this.camera.quaternion.clone();
    this.camera.lookAt(0, 0, 0);
    const targetQuat = this.camera.quaternion.clone();
    this.camera.quaternion.copy(prevQuat).slerp(targetQuat, 0.08);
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
    const targetPos = carPos.clone()
      .add(faceNormal.clone().multiplyScalar(0.3))
      .add(travelDir.clone().multiplyScalar(-0.3));

    const targetLook = carPos.clone()
      .add(faceNormal.clone().multiplyScalar(0.1))
      .add(travelDir.clone().multiplyScalar(2.0));

    this.camera.position.lerp(targetPos, 0.15);
    this.camera.up.lerp(faceNormal, 0.15);

    const dummy = this.camera.clone();
    dummy.position.copy(this.camera.position);
    dummy.up.copy(this.camera.up);
    dummy.lookAt(targetLook);
    this.camera.quaternion.slerp(dummy.quaternion, 0.12);
  }
}

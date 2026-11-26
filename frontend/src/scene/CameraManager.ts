import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { cameraRigs, type SceneCamera } from './cameraViews';

export class CameraManager {
  readonly camera = new PerspectiveCamera(62, 1, 0.065, 2400);
  private readonly lookAt = new Vector3();

  resize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  follow(mode: SceneCamera, car: Object3D) {
    const rig = cameraRigs[mode];
    if (this.camera.fov !== rig.fov) {
      this.camera.fov = rig.fov;
      this.camera.near = rig.near;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(...rig.position);
    car.localToWorld(this.camera.position);
    this.lookAt.set(...rig.target);
    car.localToWorld(this.lookAt);
    this.camera.lookAt(this.lookAt);
  }
}

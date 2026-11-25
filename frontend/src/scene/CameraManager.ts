import { Object3D, PerspectiveCamera, Vector3 } from 'three';

export type SceneCamera = 'cockpit' | 'chase' | 'aerial';

type Rig = { position: [number, number, number]; target: [number, number, number]; fov: number; near: number };
const rigs: Record<SceneCamera, Rig> = {
  cockpit: { position: [-0.49, 1.31, 0], target: [34, -0.35, 0], fov: 62, near: 0.065 },
  chase: { position: [-9.7, 4.05, 0.05], target: [12, 0.7, 0], fov: 55, near: 0.25 },
  aerial: { position: [-37, 72, 24], target: [23, 0, 0], fov: 52, near: 0.8 },
};

export class CameraManager {
  readonly camera = new PerspectiveCamera(62, 1, 0.065, 2400);
  private readonly lookAt = new Vector3();

  resize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  follow(mode: SceneCamera, car: Object3D) {
    const rig = rigs[mode];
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

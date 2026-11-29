import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { cameraRigs, type SceneCamera } from './cameraViews';
import type { CircuitTrack } from '../circuitMap';
import { pointAt } from '../physics/referenceDriver';
import { roadHeight } from '../physics/roadProfile';

export class CameraManager {
  readonly camera = new PerspectiveCamera(62, 1, 0.065, 2400);
  private readonly lookAt = new Vector3();
  private readonly positions: Vector3[];
  private tvCamera?: Vector3;

  constructor(track?: CircuitTrack) {
    this.positions = !track ? [] : Array.from({ length: Math.ceil(track.length_m / 185) }, (_, index) => {
      const station = index * 185;
      const p = pointAt(track, station), next = pointAt(track, station + 12);
      const angle = Math.atan2(next[1] - p[1], next[0] - p[0]);
      const side = index % 2 ? 1 : -1;
      return new Vector3(p[0] - side * 20 * Math.sin(angle), roadHeight(track, station) + 6.4,
        -p[1] - side * 20 * Math.cos(angle));
    });
  }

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
    if (mode === 'tv' && this.positions.length) {
      const subject = car.getWorldPosition(this.lookAt);
      let nearest = this.positions[0];
      for (const position of this.positions) if (position.distanceToSquared(subject) < nearest.distanceToSquared(subject)) nearest = position;
      if (!this.tvCamera || this.tvCamera.distanceTo(subject) > nearest.distanceTo(subject) + 16) this.tvCamera = nearest;
      this.camera.position.copy(this.tvCamera);
      subject.y += 0.65;
      this.camera.lookAt(subject);
      return;
    }
    this.tvCamera = undefined;
    this.camera.position.set(...rig.position);
    car.localToWorld(this.camera.position);
    this.lookAt.set(...rig.target);
    car.localToWorld(this.lookAt);
    this.camera.lookAt(this.lookAt);
  }

  followPit(car: Object3D, side: number) {
    if (this.camera.fov !== 50 || this.camera.near !== 0.1) {
      this.camera.fov = 50;
      this.camera.near = 0.1;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(4.65, 4.4, -side * 6.4);
    car.localToWorld(this.camera.position);
    this.lookAt.set(0.26, 0.38, 0);
    car.localToWorld(this.lookAt);
    this.camera.lookAt(this.lookAt);
  }
}

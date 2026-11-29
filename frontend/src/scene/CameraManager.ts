import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { cameraRigs, type SceneCamera } from './cameraViews';
import type { CircuitTrack } from '../circuitMap';
import { pointAt } from '../physics/referenceDriver';
import { roadHeight } from '../physics/roadProfile';

export class CameraManager {
  readonly camera = new PerspectiveCamera(62, 1, 0.065, 2400);
  private readonly lookAt = new Vector3();
  private readonly secondCar = new Vector3();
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

  follow(mode: SceneCamera, car: Object3D, rival?: Object3D) {
    const rig = cameraRigs[mode];
    if (mode === 'tv' && this.positions.length) {
      const subject = car.getWorldPosition(this.lookAt);
      let span = 0;
      if (rival) {
        rival.getWorldPosition(this.secondCar);
        span = subject.distanceTo(this.secondCar);
        subject.lerp(this.secondCar, 0.48);
      }
      let nearest = this.positions[0];
      for (const position of this.positions) if (position.distanceToSquared(subject) < nearest.distanceToSquared(subject)) nearest = position;
      if (!this.tvCamera || this.tvCamera.distanceTo(subject) > nearest.distanceTo(subject) + 16) this.tvCamera = nearest;
      this.camera.position.copy(this.tvCamera);
      const distance = this.tvCamera.distanceTo(subject);
      const groupFov = span > 0 ? 2 * Math.atan2((span * 0.60 + 3) / Math.min(1, this.camera.aspect), distance) * 180 / Math.PI : rig.fov;
      this.setProjection(Math.min(76, Math.max(rig.fov, groupFov)), rig.near);
      subject.y += 0.65;
      this.camera.lookAt(subject);
      return;
    }
    this.setProjection(rig.fov, rig.near);
    this.tvCamera = undefined;
    this.camera.position.set(...rig.position);
    car.localToWorld(this.camera.position);
    this.lookAt.set(...rig.target);
    car.localToWorld(this.lookAt);
    this.camera.lookAt(this.lookAt);
  }

  followPit(car: Object3D, side: number) {
    this.setProjection(50, 0.1);
    this.camera.position.set(4.65, 4.4, -side * 6.4);
    car.localToWorld(this.camera.position);
    this.lookAt.set(0.26, 0.38, 0);
    car.localToWorld(this.lookAt);
    this.camera.lookAt(this.lookAt);
  }

  private setProjection(fov: number, near: number) {
    if (this.camera.fov === fov && this.camera.near === near) return;
    this.camera.fov = fov;
    this.camera.near = near;
    this.camera.updateProjectionMatrix();
  }
}

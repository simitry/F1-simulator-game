import { Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { circuitNames, loadCircuit, type CircuitId } from '../circuits';
import { CameraManager } from './CameraManager';
import type { SceneCamera } from './cameraViews';
import { buildCar, poseCar } from './carModel';
import { buildTrackMeshes } from './trackMeshes';

test('construit les surfaces 3D depuis les mêmes bords sur les quatre tracés', async () => {
  for (const id of Object.keys(circuitNames) as CircuitId[]) {
    const track = await loadCircuit(id);
    const [road, rails] = buildTrackMeshes(track, id === 'jeddah').children;
    if (!(road instanceof Mesh) || !(rails instanceof Mesh)) throw new Error('Surfaces de piste absentes.');
    const position = road.geometry.getAttribute('position');
    for (const [index, point] of [track.geometry.left_boundary[0], track.geometry.right_boundary[0]].entries()) {
      expect(position.getX(index)).toBeCloseTo(point[0], 3);
      expect(position.getZ(index)).toBeCloseTo(-point[1], 3);
    }
    expect(position.count).toBeGreaterThanOrEqual(6 * track.validation.segment_count);
    expect(position.array.every(Number.isFinite)).toBe(true);
    expect(rails.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
  }
});

test('convertit le cap du moteur en orientation 3D sans modifier la pose lors du changement de caméra', () => {
  const car = buildCar();
  const snapshot = Object.freeze({ x: 27, y: 51, heading: Math.PI / 2, steering: 0.16, frontAxle: 1.75, rearAxle: 1.85 });
  poseCar(car, snapshot, 0.4);
  const camera = new CameraManager();
  camera.resize(800, 500);
  const worldForward = car.root.localToWorld(new Vector3(1, 0, 0));
  expect(worldForward.distanceTo(new Vector3(27, 0, -52))).toBeLessThan(1e-9);
  expect(car.wheels.filter((wheel) => wheel.front).every((wheel) => wheel.pivot.rotation.y === snapshot.steering)).toBe(true);
  const views: SceneCamera[] = ['cockpit', 'chase', 'aerial'];
  const positions = views.map((view) => {
    camera.follow(view, car.root);
    expect(car.root.position.toArray()).toEqual([27, 0, -51]);
    expect(car.root.rotation.y).toEqual(snapshot.heading);
    return camera.camera.position.clone();
  });
  expect(positions[0].distanceTo(positions[1])).toBeGreaterThan(4);
  expect(positions[2].y).toBeGreaterThan(50);
});

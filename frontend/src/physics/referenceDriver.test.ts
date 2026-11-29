import { expect, test } from 'vitest';
import { monzaCircuit } from '../circuits';
import { gridPose, ReferenceDriver } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

const stoppedCar = {
  ...gridPose(monzaCircuit, 0, 0),
  tick: 0, time: 0, forward: 0, lateral: 0, yawRate: 0, drag: 0, rolling: 0,
  frontAxle: 1.8, rearAxle: 1.8,
  tyres: { water: 0.68, compound: 1, temperature: 60, wear: 0, age: 0, grip: 0.56, slip: 0 },
} as VehicleSnapshot;

test('respecte la limite du trafic exprimée en vitesse réelle sur le mouillé', () => {
  const driver = new ReferenceDriver(monzaCircuit);
  driver.drive(stoppedCar, { lane: 0, pace: 1, limit: Infinity, trafficLimit: 12 });
  expect(driver.telemetry.targetSpeed).toBe(12);
});

test('redémarre après une file immobilisée plus de deux secondes et demie', () => {
  const driver = new ReferenceDriver(monzaCircuit);
  const queue = { lane: 0, pace: 1, limit: Infinity, trafficLimit: 0 };
  for (let tick = 0; tick < 180; tick += 3) {
    driver.drive({ ...stoppedCar, tick, time: tick / 60 }, queue);
  }
  expect(driver.telemetry.status).toBe('tracking');
  expect(driver.drive({ ...stoppedCar, tick: 180, time: 3 }, { ...queue, trafficLimit: 12 }).throttle).toBeGreaterThan(0);
});

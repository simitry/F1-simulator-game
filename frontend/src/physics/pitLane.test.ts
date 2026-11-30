import { expect, test } from 'vitest';
import { circuitNames, loadCircuit, type CircuitId } from '../circuits';
import { limitPitEntry, pitLaneFor, pitLimitMps } from './pitLane';

test('place les dix boxes hors de la voie de circulation sur chaque tracé', async () => {
  for (const id of Object.keys(circuitNames) as CircuitId[]) {
    const pit = pitLaneFor(await loadCircuit(id));
    expect(pit.garages).toHaveLength(10);
    for (const garage of pit.garages) {
      const parked = pit.locate(garage);
      const passing = pit.locate(pit.pose(garage.along));
      expect(pit.inBox(parked, garage)).toBe(true);
      expect(pit.inBox(passing, garage)).toBe(false);
      expect(Math.abs(parked.offset - passing.offset)).toBeGreaterThan(3.5);
      expect(garage.outline).toHaveLength(4);
    }
  }
});

test('freine à l’entrée sans braquer et garde l’allure jusqu’à l’approche du box', async () => {
  const pit = pitLaneFor(await loadCircuit('monza'));
  const player = { throttle: 1, brake: 0, steering: 0.19 };
  const frame = { forward: 36, lateral: 0 };
  expect(limitPitEntry(frame, player)).toEqual({ throttle: 0, brake: 1, steering: player.steering });
  const box = pit.garageFor('redbull');
  function target(distance: number) {
    const pose = pit.pose(box.along - distance);
    const vehicle = { ...pose, forward: pitLimitMps - 0.65, lateral: 0, frontAxle: 1.75, rearAxle: 1.85, yawRate: 0 };
    return pit.command(vehicle, pit.locate(vehicle), box.along, Infinity, true, { box, leaving: false, lateStop: true }).targetSpeed;
  }
  expect(target(65)).toBeCloseTo(pitLimitMps - 0.65);
  expect(target(20)).toBeCloseTo(Math.sqrt(54));
  expect(pit.pastGarages(box.along + 19)).toBe(false);
  expect(pit.pastGarages(box.along + 20)).toBe(true);
});

import { expect, test } from 'vitest';
import { loadCircuit } from '../circuits';
import { CornerMonitor } from './cornerMonitor';
import { pointAt } from './referenceDriver';

test('garde les maxima du dernier passage complet et compte les inversions significatives', async () => {
  const track = await loadCircuit('silverstone');
  const section = track.focusSection!;
  const monitor = new CornerMonitor(track, section);
  expect(section.start_m).toBeCloseTo(3537.416, 3);
  expect(section.end_m).toBeCloseTo(4205.276, 3);
  for (let distance = 0; distance < section.end_m + 30; distance += 2) {
    const [x, y] = pointAt(track, distance);
    const accelerationY = distance < section.start_m || distance > section.end_m ? 50
      : distance < 3700 ? 8 : distance < 3850 ? -6 : distance < 4000 ? 0.2 : 9;
    monitor.sample({ x, y, time: distance / 30, forward: 30, lateral: 0, accelerationY, frontTyreX: 0,
      frontTyreY: 340 * accelerationY, rearTyreY: 425 * accelerationY, steering: 0, collisionCount: 0 });
  }
  const result = monitor.snapshot()!;
  expect(result.completed).toBe(true);
  expect(result.duration).toBeCloseTo((section.end_m - section.start_m) / 30);
  expect(result.leftG).toBeCloseTo(9 / 9.80665);
  expect(result.rightG).toBeCloseTo(6 / 9.80665);
  expect(result.tyreForce).toBe(6885);
  expect(result.reversals).toBe(2);
  expect(result.contacts).toBe(0);
});

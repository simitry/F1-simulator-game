import { expect, test } from 'vitest';
import { mergeSpeedLimit } from './pitMerge';

test('garde son allure si le créneau de réinsertion est libre', () => {
  expect(mergeSpeedLimit(40, 20, [{ time: -0.3, speed: 30 }, { time: 4.5, speed: 30 }])).toBe(Infinity);
});

test('ralentit en roulant pour laisser passer une voiture devant le créneau suivant', () => {
  const limit = mergeSpeedLimit(36, 20, [{ time: 4, speed: 30 }, { time: 1.6, speed: 30 }]);
  expect(limit).toBeGreaterThan(10);
  expect(limit).toBeLessThan(20);
  expect(36 / limit).toBeGreaterThan(2.15);
});

test('laisse le freinage arrêter la voiture si le créneau est fermé au point de passage', () => {
  expect(mergeSpeedLimit(2, 10, [{ time: 0.3, speed: 30 }])).toBe(0);
});

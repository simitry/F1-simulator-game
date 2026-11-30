import { expect, test } from 'vitest';
import { startSignal, startingTime } from './startingLights';
import { fullGrid } from './raceTactics';

test('allume cinq feux successifs puis les éteint au départ', () => {
  const green = startingTime(5793);
  expect([0, 0.65, 1.25, 1.85, 2.45].map((time) => startSignal(time, green)?.lights)).toEqual([1, 2, 3, 4, 5]);
  expect(startSignal(green - 1 / 60, green)?.green).toBe(false);
  expect(startSignal(green, green)).toEqual({ lights: 0, green: true });
  expect(startSignal(green + 1.4, green)).toBeUndefined();
});

test('attribue les emplacements suivant les résultats de tous les pilotes', () => {
  const grid = fullGrid(undefined, ['ALO', 'PIA', 'VER']);
  expect(grid).toHaveLength(20);
  expect(grid.slice(0, 3).map(({ code, distance, side }) => [code, distance, side]))
    .toEqual([['ALO', 0, -1], ['PIA', -12, 1], ['VER', -24, -1]]);
});

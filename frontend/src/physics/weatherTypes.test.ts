import { expect, test } from 'vitest';
import { startingCompound } from './weatherTypes';

test('choisit les pneus de départ selon la piste et la pluie active', () => {
  expect(startingCompound(0.08, 0.05)).toBe(1);
  expect(startingCompound(0.44, 0)).toBe(3);
  expect(startingCompound(0.72, 0)).toBe(4);
  expect(startingCompound(0.55, 0.95)).toBe(4);
});

import { expect, test } from 'vitest';
import { compileNetwork, inputCount, NeatPopulation } from './neat';

test('fait évoluer une population reproductible avec des nœuds cachés et des innovations homologues', () => {
  const evolve = () => {
    const evolution = new NeatPopulation(24, 2024);
    const inputs = new Float64Array(inputCount).fill(0.33);
    const ids = new Map<number, string>();
    let hasHidden = false;
    for (let generation = 0; generation < 20; generation++) {
      for (const genome of evolution.genomes) {
        const { pedal, steering } = compileNetwork(genome)(inputs);
        expect(Number.isFinite(pedal) && Number.isFinite(steering)).toBe(true);
        hasHidden ||= genome.hidden.length > 0;
        for (const { from, to, innovation } of genome.links) {
          const pair = from + '-' + to;
          expect(ids.get(innovation) ?? pair).toBe(pair);
          ids.set(innovation, pair);
        }
        genome.fitness = pedal - Math.abs(steering);
      }
      evolution.evolve();
      expect(evolution.genomes).toHaveLength(24);
    }
    expect(hasHidden).toBe(true);
    expect(ids.size).toBeGreaterThan((inputCount + 1) * 2);
    return evolution.genomes;
  };
  expect(evolve()).toEqual(evolve());
});

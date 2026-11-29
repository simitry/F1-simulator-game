import { expect, test } from 'vitest';
import { circuitNames, loadCircuit, type CircuitId } from '../circuits';
import { pitLaneFor } from './pitLane';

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

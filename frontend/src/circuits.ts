import monza from '../../data/circuits/monza/2024/circuit.json';
import type { CircuitTrack } from './circuitMap';

export const circuitNames = {
  monza: 'Monza',
  spa: 'Spa-Francorchamps',
  silverstone: 'Silverstone',
  jeddah: 'Jeddah',
} as const;

export type CircuitId = keyof typeof circuitNames;
export const monzaCircuit: CircuitTrack = monza;

const load: Record<CircuitId, () => Promise<{ default: CircuitTrack }>> = {
  monza: async () => ({ default: monzaCircuit }),
  spa: () => import('../../data/circuits/spa/2024/circuit.json'),
  silverstone: () => import('../../data/circuits/silverstone/2024/circuit.json'),
  jeddah: () => import('../../data/circuits/jeddah/2024/circuit.json'),
};

export async function loadCircuit(id: CircuitId): Promise<CircuitTrack> {
  return (await load[id]()).default;
}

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
  spa: async () => {
    const [{ default: circuit }, { default: elevation }] = await Promise.all([
      import('../../data/circuits/spa/2024/circuit.json'), import('../../data/circuits/spa/2024/elevation.json'),
    ]);
    return { default: { ...circuit, elevation,
      focusSection: { label: 'Eau Rouge / Raidillon', start_m: 1025, end_m: 1480 } } };
  },
  silverstone: async () => {
    const { default: circuit } = await import('../../data/circuits/silverstone/2024/circuit.json');
    const maggotts = circuit.segments.find(({ name }) => name === 'Maggotts');
    const chapel = circuit.segments.filter(({ name }) => name === 'Chapel Curve').at(-1);
    if (!maggotts || !chapel) throw new Error('Enchaînement de Silverstone absent du tracé.');
    return { default: { ...circuit, focusSection: {
      label: 'Maggotts–Becketts–Chapel', start_m: maggotts.start_m, end_m: chapel.end_m,
    } } };
  },
  jeddah: async () => {
    const { default: circuit } = await import('../../data/circuits/jeddah/2024/circuit.json');
    return { default: { ...circuit, focusSection: { label: 'Virages 1–2', start_m: 425, end_m: 548 } } };
  },
};

const loaded = new Map<CircuitId, Promise<CircuitTrack>>();

export function loadCircuit(id: CircuitId): Promise<CircuitTrack> {
  const previous = loaded.get(id);
  if (previous) return previous;
  const pending = load[id]().then(({ default: track }) => track).catch((error: unknown) => {
    loaded.delete(id);
    throw error;
  });
  loaded.set(id, pending);
  return pending;
}

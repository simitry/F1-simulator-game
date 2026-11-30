import monza from '../../data/circuits/monza/2024/circuit.json';
import type { CircuitTrack } from './circuitMap';

export const circuitNames = {
  monza: 'Monza',
  spa: 'Spa-Francorchamps',
  silverstone: 'Silverstone',
  jeddah: 'Jeddah',
  bahrain: 'Bahreïn',
  melbourne: 'Albert Park',
  suzuka: 'Suzuka',
  shanghai: 'Shanghai',
  miami: 'Miami',
  imola: 'Imola',
  monaco: 'Monaco',
  montreal: 'Montréal',
  barcelona: 'Barcelone',
  spielberg: 'Red Bull Ring',
  hungaroring: 'Hungaroring',
  zandvoort: 'Zandvoort',
  baku: 'Bakou',
  singapore: 'Marina Bay',
  austin: 'Austin',
  mexico: 'Mexico',
  interlagos: 'Interlagos',
  'las-vegas': 'Las Vegas',
  lusail: 'Lusail',
  'yas-marina': 'Yas Marina',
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
  bahrain: () => import('../../data/circuits/bahrain/2024/circuit.json'),
  melbourne: () => import('../../data/circuits/melbourne/2024/circuit.json'),
  suzuka: () => import('../../data/circuits/suzuka/2024/circuit.json'),
  shanghai: () => import('../../data/circuits/shanghai/2024/circuit.json'),
  miami: () => import('../../data/circuits/miami/2024/circuit.json'),
  imola: () => import('../../data/circuits/imola/2024/circuit.json'),
  monaco: async () => {
    const [{ default: circuit }, { default: environment }] = await Promise.all([
      import('../../data/circuits/monaco/2024/circuit.json'), import('../../data/circuits/monaco/2024/environment.json'),
    ]);
    return { default: { ...circuit, environment } };
  },
  montreal: () => import('../../data/circuits/montreal/2024/circuit.json'),
  barcelona: () => import('../../data/circuits/barcelona/2024/circuit.json'),
  spielberg: () => import('../../data/circuits/spielberg/2024/circuit.json'),
  hungaroring: () => import('../../data/circuits/hungaroring/2024/circuit.json'),
  zandvoort: () => import('../../data/circuits/zandvoort/2024/circuit.json'),
  baku: () => import('../../data/circuits/baku/2024/circuit.json'),
  singapore: () => import('../../data/circuits/singapore/2024/circuit.json'),
  austin: () => import('../../data/circuits/austin/2024/circuit.json'),
  mexico: () => import('../../data/circuits/mexico/2024/circuit.json'),
  interlagos: () => import('../../data/circuits/interlagos/2024/circuit.json'),
  'las-vegas': () => import('../../data/circuits/las-vegas/2024/circuit.json'),
  lusail: () => import('../../data/circuits/lusail/2024/circuit.json'),
  'yas-marina': () => import('../../data/circuits/yas-marina/2024/circuit.json'),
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

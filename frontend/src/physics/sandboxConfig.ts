import type { CircuitTrack } from '../circuitMap';
import type { CircuitId } from '../circuits';
import type { ExperimentVehicle } from './wasmTypes';

const sandboxPresets = {
  monza: { title: 'Freinage tardif à la première chicane', station: 860, speed: 255, duration: 25, rain: 0, delay: 0, obstacle: 0 },
  spa: { title: 'Averse et changement de gomme', station: 0, speed: 0, duration: 1300, rain: 84, delay: 35, obstacle: 0 },
  silverstone: { title: 'Duel dans Maggotts–Becketts–Chapel', station: 3505, speed: 116, duration: 65, rain: 0, delay: 0, obstacle: 0 },
  jeddah: { title: 'Voiture arrêtée après le virage', station: 386, speed: 0, duration: 45, rain: 0, delay: 0, obstacle: 542 },
} as const;

const genericPreset = { title: 'Essai libre du circuit', station: 0, speed: 0, duration: 240, rain: 0, delay: 0, obstacle: 0 };

export function sandboxPreset(circuit: CircuitId) {
  return sandboxPresets[circuit as keyof typeof sandboxPresets] ?? genericPreset;
}

export const decisionRates = [5, 10, 15, 20, 30, 60];

export const bounds = {
  station: [0, 8000], lane: [-2, 2], speed: [0, 360], mass: [600, 1400], power: [100, 950],
  grip: [0.35, 1.4], compound: [0, 4], temperature: [-5, 145], wear: [0, 100], humidity: [0, 100], rain: [0, 100],
  delay: [0, 600], seed: [0, 4294967295], sensorRange: [3, 120], decisionHz: [5, 60], duration: [5, 1800], obstacle: [0, 8000],
} satisfies Record<string, [number, number]>;

type Settings = Record<keyof typeof bounds, number>;
export type SandboxSetup = Settings & { schema: 1; circuit: CircuitId };

export function defaultSandbox(circuit: CircuitId): SandboxSetup {
  const { title: _, ...preset } = sandboxPreset(circuit);
  return { schema: 1, circuit, ...preset, lane: 0, mass: 798, power: 550, grip: 1, compound: 1,
    temperature: 82, wear: 0, humidity: circuit === 'spa' ? 82 : 46, seed: 2024, sensorRange: 120, decisionHz: 20 };
}

export function parseSandbox(value: unknown, track: CircuitTrack): SandboxSetup {
  if (typeof value !== 'object' || value === null) throw new Error('Scénario invalide.');
  const source = value as Record<string, unknown>;
  if (source.schema !== 1 || source.circuit !== track.id) throw new Error('Sélectionne d’abord le circuit de ce scénario.');
  const values = defaultSandbox(track.id as CircuitId);
  for (const key of Object.keys(bounds) as (keyof Settings)[]) {
    const [min, max] = bounds[key];
    const item = source[key];
    if (typeof item !== 'number' || !Number.isFinite(item) || item < min || item > max) throw new Error('Réglage invalide ou hors limites.');
    values[key] = item;
  }
  if (!Number.isInteger(values.compound) || !Number.isInteger(values.seed) || !decisionRates.includes(values.decisionHz)
    || values.station >= track.length_m || values.obstacle >= track.length_m) throw new Error('Réglage invalide pour ce circuit.');
  if (track.id === 'jeddah' && values.obstacle < values.station + 12) throw new Error('Place la voiture arrêtée au moins 12 m après le départ.');
  return values;
}

export function experimentVehicle(setup: SandboxSetup, station: number, parked = false): ExperimentVehicle {
  return { speed: parked ? 0 : setup.speed / 3.6, mass: setup.mass, power: setup.power * 1000,
    grip: setup.grip, range: setup.sensorRange, station };
}

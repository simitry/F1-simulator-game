import type { Genome } from './neat';

export type TrainingConfig = { population: number; generations: number; seed: number };
export type LapSample = [x: number, y: number, speed: number, time: number];
export type TrainingResult = {
  distance: number;
  lapTime?: number;
  fitness: number;
  trace: LapSample[];
  genome: Genome;
};
export type Generation = {
  index: number;
  candidates: number;
  species: number;
  median: number;
  best: number;
  champion: TrainingResult;
};
export type TrainingCommand = { type: 'start'; config: TrainingConfig; track: import('../circuitMap').CircuitTrack }
  | { type: 'pause' | 'resume' };
export type TrainingUpdate = { type: 'generation'; value: Generation }
  | { type: 'candidate'; generation: number; index: number }
  | { type: 'done' | 'paused' }
  | { type: 'error'; message: string };

import type { Genome } from './neat';
import type { VehicleSnapshot } from '../physics/wasmTypes';

export type TrainingConfig = { population: number; generations: number; seed: number };
export type LapSample = [x: number, y: number, speed: number, time: number];
export type TrialEnd = 'lap' | 'collision' | 'offTrack' | 'stalled' | 'reverse' | 'timeLimit';
export type TrainingFrame = { vehicle: VehicleSnapshot; distance: number };
export type Candidate = { generation: number; index: number };
export type LiveTrial = Candidate & { frame: TrainingFrame; end?: TrialEnd };
export type TrainingReplay = Candidate & { frames: TrainingFrame[]; end: TrialEnd };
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
  outcomes: Partial<Record<TrialEnd, number>>;
  champion: TrainingResult;
};
export type TrainingCommand = { type: 'start'; config: TrainingConfig; track: import('../circuitMap').CircuitTrack }
  | { type: 'pause' | 'resume' };
export type TrainingUpdate = { type: 'generation'; value: Generation }
  | { type: 'candidate'; generation: number; index: number }
  | { type: 'live'; value: LiveTrial }
  | { type: 'replay'; value: TrainingReplay }
  | { type: 'done' | 'paused' }
  | { type: 'error'; message: string };

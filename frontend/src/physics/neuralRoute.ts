export const driverNames = {
  VER: 'Max Verstappen',
  HAM: 'Lewis Hamilton',
  LEC: 'Charles Leclerc',
  NOR: 'Lando Norris',
} as const;

export type DriverCode = keyof typeof driverNames;

export interface ModelMetadata {
  brake_threshold: number;
  normalization: { mean: number[]; scale: number[]; min: number[]; max: number[] };
  layers: { weights: number[][]; bias: number[] }[];
  profile: Record<string, { samples: number; laps: number; speed_kmh_quantiles: number[];
    mean_throttle_pct: number; braking_fraction: number }>;
  evaluation: Record<string, { model: { speed_mae_kmh: number; speed_above_200_mae_kmh?: number | null;
    throttle_mae_pct: number; brake: { f1: number } } }>;
  onnx: { sha256: string; check: { observations: number[]; predictions: number[] } };
}

export interface ModelManifest {
  schema_version: number;
  dataset: string;
  architecture: number[];
  offsets_m: number[];
  smoothing_m: number[];
  splits: Record<string, string[]>;
  models: Record<DriverCode, ModelMetadata>;
}

export interface NeuralPrediction {
  station: number;
  speed: number;
  throttle: number;
  brake: number;
  observations: Float32Array;
  normalized: Float32Array;
  hidden: [Float32Array, Float32Array];
}

export interface NeuralOutput {
  predictions: Float32Array;
  normalized: Float32Array;
  hidden_1: Float32Array;
  hidden_2: Float32Array;
}

export class NeuralRoute {
  readonly driver: DriverCode;
  readonly manifest: ModelManifest;
  readonly inferenceMs: number;
  readonly step: number;
  readonly rows: number;
  private readonly input: Float32Array;
  private readonly output: NeuralOutput;

  constructor(
    driver: DriverCode, manifest: ModelManifest, inferenceMs: number,
    step: number, input: Float32Array, output: NeuralOutput,
  ) {
    this.driver = driver;
    this.manifest = manifest;
    this.inferenceMs = inferenceMs;
    this.step = step;
    this.input = input;
    this.output = output;
    this.rows = input.length / manifest.architecture[0];
  }

  get model() {
    return this.manifest.models[this.driver];
  }

  sample(station: number): NeuralPrediction {
    const index = Math.round(station / this.step) % this.rows;
    const [inputSize, firstSize, secondSize, outputSize] = this.manifest.architecture;
    const row = (values: Float32Array, size: number) => values.subarray(index * size, (index + 1) * size);
    const [speed, throttle, brake] = row(this.output.predictions, outputSize);
    return {
      station: this.step * index, speed, throttle, brake,
      observations: row(this.input, inputSize), normalized: row(this.output.normalized, inputSize),
      hidden: [row(this.output.hidden_1, firstSize), row(this.output.hidden_2, secondSize)],
    };
  }
}

export type PaceCorrection = 'none' | 'reference-limit' | 'minimum-pace' | 'recovering' | 'blocked' | 'race' | 'grip';

export interface PaceIntervention {
  reason: Exclude<PaceCorrection, 'none'>;
  before: number;
  after: number;
}

export interface NeuralTelemetry {
  inference: NeuralRoute;
  prediction: NeuralPrediction;
  requestedSpeed: number;
  correction: PaceCorrection;
  interventions: PaceIntervention[];
  decisions: number;
  applied: number;
}

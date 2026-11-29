import type { CircuitTrack } from '../circuitMap';
import { clamp, gridPose, projectPosition, sectorDistances, timingOrigin, wrap } from './referenceDriver';
import type { VehiclePose, VehicleSetup, VehicleSnapshot } from './wasmTypes';
import type { WeatherSetup } from './weatherTypes';

export const trialRunup = 120;
const maxSamples = 6001;
// Temps, distance, est, nord, cap, altitude, braquage, vitesse et frein.
type LapSample = [number, number, number, number, number, number, number, number, number];
export type TrialGhost = VehiclePose & { elevation: number; steering: number; speed: number };
export type SectorSignals = { minimum: number; brakeAt?: number };
export type TrialLap = { time: number; sectors: number[]; signals: SectorSignals[]; samples: LapSample[] };
export type TrialView = { station: number; time?: number; sectors: number[]; delta?: number; ghost?: TrialGhost;
  best?: TrialLap; last?: TrialLap; invalid: boolean; lastInvalid: boolean };

function search(samples: LapSample[], target: number, column: 0 | 1) {
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][column] <= target) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  return { a, b, mix: clamp((target - a[column]) / Math.max(1e-7, b[column] - a[column]), 0, 1) };
}

function sample(frame: VehicleSnapshot, time: number, distance: number): LapSample {
  return [time, distance, frame.x, frame.y, frame.heading, frame.road?.elevation ?? 0, frame.steering,
    Math.hypot(frame.forward, frame.lateral), frame.brake];
}

const blend = (a: number, b: number, weight: number) => a + (b - a) * weight;
const blendAngle = (a: number, b: number, weight: number) => a + (wrap(b - a + Math.PI, 2 * Math.PI) - Math.PI) * weight;

function loadLap(key: string, length: number): TrialLap | undefined {
  try {
    const stored: TrialLap = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!stored || !Number.isFinite(stored.time) || stored.time <= 0 || stored.sectors?.length !== 3
      || !stored.sectors.every((time) => Number.isFinite(time) && time > 0) || stored.signals?.length !== 3
      || !Array.isArray(stored.samples) || stored.samples.length < 2 || stored.samples.length > maxSamples) return undefined;
    if (!stored.signals.every((signal) => signal && Number.isFinite(signal.minimum) && signal.minimum >= 0
      && (signal.brakeAt === undefined || Number.isFinite(signal.brakeAt) && signal.brakeAt >= 0 && signal.brakeAt <= length))) return undefined;
    if (!stored.samples.every((row, i) => Array.isArray(row) && row.length === 9 && row.every(Number.isFinite)
      && (i === 0 || row[0] > stored.samples[i - 1][0] && row[1] > stored.samples[i - 1][1]))) return undefined;
    if (stored.samples[0][1] !== 0 || stored.samples.at(-1)?.[1] !== length) return undefined;
    return stored;
  } catch { return undefined; }
}

export class TimeTrial {
  private readonly gates: number[];
  private readonly key: string;
  private progress = -trialRunup;
  private station: number;
  private previous: VehicleSnapshot;
  private started?: number;
  private samples: LapSample[] = [];
  private splits: number[] = [];
  private signals: SectorSignals[] = [];
  private invalid = false;
  private lastInvalid = false;
  private best?: TrialLap;
  private last?: TrialLap;

  constructor(private readonly track: CircuitTrack, initial: VehicleSnapshot, weather: WeatherSetup, setup?: VehicleSetup) {
    this.gates = sectorDistances(track);
    this.station = wrap(timingOrigin(track) - trialRunup, track.length_m);
    this.previous = initial;
    const tuning = setup && (setup.wing !== 1 || setup.brakeBias !== 0.58) ? `/${setup.wing}/${setup.brakeBias}` : '';
    const tyres = weather.tyreSelection === 'automatic' ? 'automatic' : weather.compound;
    this.key = `f1-trial-v1/${track.id}/${weather.mode}/${tyres}/${weather.seed}/${weather.rain}${tuning}`;
    this.best = loadLap(this.key, track.length_m);
  }

  static pose(track: CircuitTrack) { return gridPose(track, -trialRunup, 0); }

  private crossing(from: number, to: number, distance: number, current: VehicleSnapshot) {
    return blend(this.previous.time, current.time, clamp((distance - from) / Math.max(1e-7, to - from), 0, 1));
  }

  private start(frame: VehicleSnapshot, time: number, fraction: number) {
    this.started = time;
    this.splits = [];
    this.signals = this.gates.map(() => ({ minimum: Infinity }));
    this.invalid = false;
    this.samples = [this.atCrossing(frame, time, 0, fraction)];
  }

  private atCrossing(frame: VehicleSnapshot, time: number, progress: number, fraction: number) {
    const buffer = sample(frame, time - (this.started ?? time), progress);
    const previous = sample(this.previous, 0, 0);
    for (let i = 2; i < buffer.length; i++) buffer[i] = i === 4
      ? blendAngle(previous[i], buffer[i], fraction) : blend(previous[i], buffer[i], fraction);
    return buffer;
  }

  private complete(frame: VehicleSnapshot, time: number, fraction: number) {
    this.lastInvalid = this.invalid;
    if (this.invalid || this.started === undefined) return;
    const end = this.atCrossing(frame, time, this.track.length_m, fraction);
    const lap = { time: time - this.started,
      sectors: this.splits.map((split, i) => split - (this.splits[i - 1] ?? 0)),
      signals: this.signals, samples: [...this.samples, end] };
    this.last = lap;
    if (!this.best || lap.time < this.best.time) {
      this.best = lap;
      try { localStorage.setItem(this.key, JSON.stringify(lap)); } catch { /* Record conservé pendant la session. */ }
    }
  }

  observe(frame: VehicleSnapshot) {
    const length = this.track.length_m;
    const projected = projectPosition(this.track, frame.x, frame.y, this.station);
    const step = wrap(projected.station - this.station + length / 2, length) - length / 2;
    this.station = projected.station;
    const before = this.progress;
    this.progress += step;
    const timeDelta = frame.time - this.previous.time;
    const fractionAt = (time: number) => clamp((time - this.previous.time) / Math.max(1e-7, timeDelta), 0, 1);
    if (this.started === undefined && before < 0 && this.progress >= 0) {
      const time = this.crossing(before, this.progress, 0, frame);
      this.start(frame, time, fractionAt(time));
    }
    if (this.started !== undefined) {
      if ((frame.terrain?.outside ?? 0) > 0.8 || frame.contact || Math.abs(step) > 8 || this.samples.length >= maxSamples - 1) this.invalid = true;
      if (this.progress < -3) {
        this.started = undefined;
        this.splits = [];
      } else {
        const sector = this.splits.length;
        const signal = this.signals[sector];
        signal.minimum = Math.min(signal.minimum, Math.hypot(frame.forward, frame.lateral));
        if (signal.brakeAt === undefined && frame.brake > 0.18) signal.brakeAt = Math.max(0, this.progress);
        const gate = this.gates[sector];
        if (before < gate && this.progress >= gate) {
          const time = this.crossing(before, this.progress, gate, frame);
          this.splits.push(time - this.started);
          if (gate === length) {
            this.complete(frame, time, fractionAt(time));
            this.progress -= length;
            this.start(frame, time, fractionAt(time));
          }
        }
        if (!this.invalid && frame.tick % 6 === 0 && this.progress > this.samples.at(-1)![1] + 0.01 && frame.time > this.started) {
          this.samples.push(sample(frame, frame.time - this.started, this.progress));
        }
      }
    }
    this.previous = frame;
  }

  view(): TrialView {
    const time = this.started === undefined ? undefined : this.previous.time - this.started;
    let ghost: TrialGhost | undefined, delta: number | undefined;
    if (this.best && time !== undefined) {
      const distance = search(this.best.samples, this.progress, 1);
      delta = time - blend(distance.a[0], distance.b[0], distance.mix);
      if (time <= this.best.time) {
        const { a, b, mix } = search(this.best.samples, time, 0);
        ghost = { x: blend(a[2], b[2], mix), y: blend(a[3], b[3], mix), heading: blendAngle(a[4], b[4], mix),
          elevation: blend(a[5], b[5], mix), steering: blend(a[6], b[6], mix), speed: blend(a[7], b[7], mix) };
      }
    }
    return { station: this.station, time, sectors: this.splits.map((split, i) => split - (this.splits[i - 1] ?? 0)),
      ghost, delta, invalid: this.invalid, lastInvalid: this.lastInvalid, best: this.best, last: this.last };
  }
}

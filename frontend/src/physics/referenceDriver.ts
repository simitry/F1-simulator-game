import type { CircuitTrack, Point } from '../circuitMap';
import type { NeuralRoute, NeuralTelemetry, PaceIntervention } from './neuralRoute';
import type { DriverInput, VehiclePose, VehicleSnapshot } from './wasmTypes';

export const DEFAULT_DECISION_TICKS = 3;
const TOP_SPEED = 62;
const LATERAL_ACCELERATION = 6;
const PLANNED_BRAKING = 5;
const TWO_PI = 2 * Math.PI;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const wrap = (value: number, length: number) => (value % length + length) % length;
const angleDelta = (angle: number) => wrap(angle + Math.PI, TWO_PI) - Math.PI;
const lerp = (a: number, b: number, weight: number) => a + (b - a) * weight;

export function indexAt(stations: number[], station: number) {
  let lo = 0;
  let hi = stations.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (stations[mid] <= station) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function pointAt(track: CircuitTrack, station: number): readonly [number, number] {
  const { centerline, stations_m: stations } = track.geometry;
  const distance = wrap(station, track.length_m);
  const i = indexAt(stations, distance);
  const weight = (distance - stations[i]) / (stations[i + 1] - stations[i]);
  const a = centerline[i];
  const b = centerline[i + 1];
  return [lerp(a[0], b[0], weight), lerp(a[1], b[1], weight)];
}

export function startingPose(track: CircuitTrack): VehiclePose {
  const station = (track.start_line ?? track.control_line).s_m;
  const [x, y] = pointAt(track, station);
  const [aheadX, aheadY] = pointAt(track, station + 100);
  return { x, y, heading: Math.atan2(aheadY - y, aheadX - x) };
}

export function gridPose(track: CircuitTrack, distance: number, lane: number): VehiclePose {
  const station = (track.start_line ?? track.control_line).s_m + distance;
  const [x, y] = pointAt(track, station);
  const [aheadX, aheadY] = pointAt(track, station + 8);
  const heading = Math.atan2(aheadY - y, aheadX - x);
  return { x: x - lane * Math.sin(heading), y: y + lane * Math.cos(heading), heading };
}

export function geometryObservations(track: CircuitTrack, offsets: number[], smoothing: number[]) {
  const count = Math.ceil(track.length_m / 5);
  const step = track.length_m / count;
  const values = new Float32Array(count * offsets.length);
  const { stations_m: stations, curvature_per_m: curvature } = track.geometry;
  for (let row = 0; row < count; row++) {
    for (const [column, offset] of offsets.entries()) {
      let sum = 0;
      for (const smoothingOffset of smoothing) {
        const station = wrap(row * step + offset + smoothingOffset, track.length_m);
        const index = indexAt(stations, station);
        const weight = (station - stations[index]) / (stations[index + 1] - stations[index]);
        sum += Math.abs(lerp(curvature[index], curvature[index + 1], weight));
      }
      values[row * offsets.length + column] = sum / smoothing.length;
    }
  }
  return { values, step, count };
}

function speedProfile(track: CircuitTrack): number[] {
  const { stations_m: stations, curvature_per_m: curvature } = track.geometry;
  const count = stations.length - 1;
  const squared = curvature.slice(0, count).map((value) =>
    clamp(LATERAL_ACCELERATION / Math.max(0.0001, Math.abs(value)), 36, TOP_SPEED ** 2));
  // Deux passages couvrent les freinages dont la distance chevauche la fermeture de l’anneau.
  for (let i = 2 * count - 1; i >= 0; i--) {
    const index = i % count;
    const length = stations[index + 1] - stations[index];
    squared[index] = Math.min(squared[index], squared[(index + 1) % count] + 2 * PLANNED_BRAKING * length);
  }
  return [...squared, squared[0]];
}

interface Projection {
  segment: number;
  station: number;
  lateralError: number;
  heading: number;
  point: Point;
}

export function projectPosition(track: CircuitTrack, x: number, y: number, stationHint: number): Projection {
  const { centerline, stations_m: stations } = track.geometry;
  const segmentHint = indexAt(stations, wrap(stationHint, track.length_m));
  const count = centerline.length - 1;
  let nearest: Projection | undefined;
  let nearestDistance = Infinity;
  for (let offset = -12; offset <= 12; offset++) {
    const segment = (segmentHint + offset + count) % count;
    const [ax, ay] = centerline[segment];
    const [bx, by] = centerline[segment + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const weight = clamp(((x - ax) * dx + (y - ay) * dy) / lengthSquared, 0, 1);
    const px = ax + weight * dx;
    const py = ay + weight * dy;
    const distance = (x - px) ** 2 + (y - py) ** 2;
    if (distance >= nearestDistance) continue;
    nearestDistance = distance;
    nearest = {
      segment, station: lerp(stations[segment], stations[segment + 1], weight),
      heading: Math.atan2(dy, dx), lateralError: (dx * (y - py) - dy * (x - px)) / Math.sqrt(lengthSquared),
      point: [px, py],
    };
  }
  if (!nearest) throw new Error('La position n’a pas pu être projetée sur le tracé.');
  return nearest;
}

export type DriverStatus = 'tracking' | 'recovering' | 'blocked';

export interface ReferenceTelemetry {
  station: number;
  progress: number;
  raceDistance?: number;
  laps: number;
  lastLap?: number;
  bestLap?: number;
  targetSpeed: number;
  target: Point;
  projection: Point;
  lateralError: number;
  headingError: number;
  status: DriverStatus;
  neural?: NeuralTelemetry;
}

export interface DriveOptions {
  lane: number;
  pace: number;
  limit: number;
}

export function pursuitSteering(state: VehicleSnapshot, target: Point, speed: number) {
  const cosine = Math.cos(state.heading);
  const sine = Math.sin(state.heading);
  const rx = target[0] - state.x + state.rearAxle * cosine;
  const ry = target[1] - state.y + state.rearAxle * sine;
  const curvature = 2 * (-rx * sine + ry * cosine) / Math.max(1, rx * rx + ry * ry);
  const wheelbase = state.frontAxle + state.rearAxle + 0.00068 * speed ** 2;
  return clamp(Math.atan(wheelbase * curvature), -0.42, 0.42);
}

export class ReferenceDriver {
  private readonly track: CircuitTrack;
  private readonly neural?: NeuralRoute;
  private readonly start: number;
  private readonly squaredSpeed: number[];
  private previousStation: number;
  private lastDecisionTick = -1;
  private progress = 0;
  private lapStarted = 0;
  private integral = 0;
  private previousSpeed = 0;
  private acceleration = 0;
  private stalledTime = 0;
  private readonly decisionTicks: number;
  private readonly decisionSeconds: number;
  private neuralDecisions = 0;
  private neuralApplied = 0;
  private action: DriverInput = { throttle: 0, brake: 0, steering: 0 };
  telemetry: ReferenceTelemetry;

  constructor(track: CircuitTrack, neural?: NeuralRoute, gridDistance?: number, decisionTicks = DEFAULT_DECISION_TICKS) {
    this.track = track;
    this.neural = neural;
    this.start = (track.start_line ?? track.control_line).s_m;
    this.previousStation = wrap(this.start + (gridDistance ?? 0), track.length_m);
    this.progress = gridDistance ?? 0;
    this.decisionTicks = decisionTicks;
    this.decisionSeconds = decisionTicks / 60;
    this.squaredSpeed = speedProfile(track);
    const point = pointAt(track, this.start);
    this.telemetry = {
      station: this.previousStation, progress: 0, raceDistance: gridDistance, laps: 0, targetSpeed: 0, target: point, projection: point,
      lateralError: 0, headingError: 0, status: 'tracking',
    };
  }

  get completedTime() { return this.lapStarted; }

  private targetSpeed(station: number) {
    const distance = wrap(station, this.track.length_m);
    const stations = this.track.geometry.stations_m;
    const index = indexAt(stations, distance);
    const ratio = (distance - stations[index]) / (stations[index + 1] - stations[index]);
    return Math.sqrt(lerp(this.squaredSpeed[index], this.squaredSpeed[index + 1], ratio));
  }

  private clock(state: VehicleSnapshot, station: number) {
    const { length_m: length } = this.track;
    const increment = wrap(station - this.previousStation + length / 2, length) - length / 2;
    this.progress += increment;
    this.previousStation = station;
    const { laps, lastLap, bestLap } = this.telemetry;
    const crossed = this.progress >= (laps + 1) * length;
    const lapTime = crossed
      ? state.time - this.decisionSeconds * (this.progress - (laps + 1) * length) / increment - this.lapStarted
      : lastLap;
    if (crossed && lapTime !== undefined) this.lapStarted += lapTime;
    return { increment, laps: laps + Number(crossed), lastLap: lapTime,
      bestLap: lapTime === undefined ? bestLap : Math.min(bestLap ?? Infinity, lapTime) };
  }

  observePit(state: VehicleSnapshot, station: number, target: Point, projection: Point, targetSpeed: number) {
    if (state.tick % this.decisionTicks !== 0 || state.tick === this.lastDecisionTick) return;
    this.lastDecisionTick = state.tick;
    const { laps, lastLap, bestLap } = this.clock(state, station);
    this.stalledTime = 0;
    this.integral = 0;
    this.previousSpeed = Math.hypot(state.forward, state.lateral);
    this.acceleration = 0;
    this.telemetry = { station, laps, lastLap, bestLap, target, projection, targetSpeed,
      progress: Math.max(0, this.progress), raceDistance: this.progress, lateralError: 0, headingError: 0, status: 'tracking' };
  }

  drive(state: VehicleSnapshot, options?: DriveOptions): DriverInput {
    if (state.tick % this.decisionTicks !== 0 || state.tick === this.lastDecisionTick || this.telemetry.status === 'blocked') {
      return this.action;
    }
    this.lastDecisionTick = state.tick;

    const projected = projectPosition(this.track, state.x, state.y, this.previousStation);
    const { increment, laps, lastLap, bestLap } = this.clock(state, projected.station);

    const speed = Math.hypot(state.forward, state.lateral);
    const headingError = angleDelta(state.heading - projected.heading);
    const lane = options?.lane ?? 0;
    const recovering = Math.abs(projected.lateralError - lane) > (options ? 2.5 : 1.65)
      || Math.abs(headingError) > 0.55 || Boolean(state.contact);
    this.stalledTime = speed < 0.4 && increment < 0.02 && (options?.limit ?? Infinity) > 2
      ? this.stalledTime + this.decisionSeconds : 0;
    const status: DriverStatus = this.stalledTime >= 2.5 ? 'blocked' : recovering ? 'recovering' : 'tracking';

    const lookahead = recovering ? 6.2 : clamp(4.5 + 0.19 * speed, 6.2, 16.5);
    const targetStation = projected.station + lookahead;
    const drawn = pointAt(this.track, targetStation);
    let target = drawn;
    if (lane !== 0) {
      const ahead = pointAt(this.track, targetStation + 2);
      const angle = Math.atan2(ahead[1] - drawn[1], ahead[0] - drawn[0]);
      target = [drawn[0] - lane * Math.sin(angle), drawn[1] + lane * Math.cos(angle)];
    }
    const steering = pursuitSteering(state, target, speed);

    const planned = this.targetSpeed(projected.station + 3 + speed * 0.16);
    let neural: NeuralTelemetry | undefined;
    let targetSpeed = status === 'blocked' ? 0 : recovering ? Math.min(7, planned) : planned;
    const interventions: PaceIntervention[] = [];
    if (this.neural) {
      const prediction = this.neural.sample(projected.station);
      const threshold = this.neural.model.brake_threshold;
      const brakeFactor = 1 - 0.22 * Math.max(0, prediction.brake - threshold);
      const requestedSpeed = 0.68 * prediction.speed * (0.90 + 0.10 * prediction.throttle) * brakeFactor;
      const minimum = 0.70 * planned;
      if (status === 'tracking') {
        targetSpeed = clamp(requestedSpeed, minimum, planned);
        if (requestedSpeed !== targetSpeed) interventions.push({ reason: requestedSpeed > planned ? 'reference-limit' : 'minimum-pace',
          before: requestedSpeed, after: targetSpeed });
      } else {
        interventions.push({ reason: status, before: requestedSpeed, after: targetSpeed });
      }
      neural = { inference: this.neural, prediction, requestedSpeed, correction: 'none', interventions, decisions: 0, applied: 0 };
    }
    if (options && status !== 'blocked') {
      const capped = Math.min(targetSpeed * options.pace, options.limit);
      if (neural && Math.abs(capped - targetSpeed) > 0.01) interventions.push({ reason: 'race', before: targetSpeed, after: capped });
      targetSpeed = capped;
    }
    if (state.tyres && state.tyres.grip < 1 && status !== 'blocked') {
      const adapted = targetSpeed * Math.sqrt(state.tyres.grip);
      if (neural && targetSpeed - adapted > 0.01) interventions.push({ reason: 'grip', before: targetSpeed, after: adapted });
      targetSpeed = adapted;
    }
    if (neural) {
      neural.correction = interventions.at(-1)?.reason ?? 'none';
      neural.decisions = ++this.neuralDecisions;
      if (!interventions.length) this.neuralApplied++;
      neural.applied = this.neuralApplied;
    }
    const error = targetSpeed - speed;
    this.integral = Math.abs(error) > 10 ? 0 : clamp(this.integral + error * this.decisionSeconds, -8, 8);
    this.acceleration = lerp(this.acceleration, (speed - this.previousSpeed) / this.decisionSeconds, 0.25);
    this.previousSpeed = speed;
    const request = 1.35 * error + 0.22 * this.integral - 0.10 * this.acceleration;
    const accelerationPedal = request / 8 - (state.drag + state.rolling + (state.road?.forceX ?? 0)) / 13000;
    this.action = {
      throttle: status === 'blocked' ? 0 : clamp(accelerationPedal, 0, 1),
      brake: status === 'blocked' ? 1 : clamp(-accelerationPedal * 0.50, 0, 1),
      steering,
    };
    this.telemetry = {
      station: projected.station, progress: Math.max(0, this.progress), raceDistance: options ? this.progress : undefined,
      laps, lastLap, bestLap,
      targetSpeed, target, projection: projected.point, lateralError: projected.lateralError, headingError, status, neural,
    };
    return this.action;
  }
}

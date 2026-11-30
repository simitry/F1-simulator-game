import type { CircuitTrack, Point } from '../circuitMap';
import type { DriverCode, NeuralRoute, NeuralTelemetry, PaceIntervention } from './neuralRoute';
import type { DriverInput, VehiclePose, VehicleSnapshot } from './wasmTypes';
import lineSettings from './models/line-settings.json' with { type: 'json' };

export const DEFAULT_DECISION_TICKS = 3;
const TOP_SPEED = 94;
const PLANNED_BRAKING = 12;
const TWO_PI = 2 * Math.PI;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const wrap = (value: number, length: number) => (value % length + length) % length;
export const timingOrigin = (track: CircuitTrack) => (track.start_line ?? track.control_line).s_m;

export function sectorDistances(track: CircuitTrack) {
  return [...track.sector_markers.map((marker) => wrap(marker.s_m - timingOrigin(track), track.length_m)).sort((a, b) => a - b), track.length_m];
}
const angleDelta = (angle: number) => wrap(angle + Math.PI, TWO_PI) - Math.PI;
const lerp = (a: number, b: number, weight: number) => a + (b - a) * weight;

export const driverStyles = {
  VER: { steer: 0.96, brakeLead: -1.0, passGap: 9.8, closing: 0.7, description: 'Entrée de virage incisive et défense ferme' },
  HAM: { steer: 1.00, brakeLead: -2.0, passGap: 9.1, closing: 0.35, description: 'Freinage tardif et attaques quand une ouverture se présente' },
  LEC: { steer: 0.98, brakeLead: -0.5, passGap: 9.6, closing: 0.62, description: 'Mise en rotation rapide et dépassements opportunistes' },
  NOR: { steer: 1.025, brakeLead: 0.8, passGap: 10.8, closing: 1.1, description: 'Braquage progressif et dépassements préparés' },
} satisfies Record<DriverCode, { steer: number; brakeLead: number; passGap: number; closing: number; description: string }>;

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

interface RacingLine {
  sample(station: number, lane?: number): Point;
  offset(station: number): number;
  speed(station: number, grip: number): number;
}

export interface LineSetup {
  clearance: number;
  weights: readonly number[];
  spans: readonly number[];
  centering: number;
  brakeAero: number;
  lateralBase: number;
  lateralAero: number;
}

export const baselineLine: LineSetup = {
  clearance: 3.8, weights: [1, 1], spans: [2, 5], centering: 0.32, brakeAero: 0, lateralBase: 13.8, lateralAero: 0.0022,
};
const savedLines: Record<string, Partial<LineSetup>> = lineSettings;
const racingLines = new WeakMap<CircuitTrack, RacingLine>();

export function racingLine(track: CircuitTrack, candidate?: LineSetup): RacingLine {
  const cached = candidate ? undefined : racingLines.get(track);
  if (cached) return cached;
  const setup = candidate ?? { ...baselineLine, ...savedLines[track.id] };
  const count = Math.ceil(track.length_m / 3);
  const step = track.length_m / count;
  const index = (i: number) => (i + count) % count;
  const axis = Array.from({ length: count }, (_, i) => pointAt(track, i * step));
  const normals = axis.map((_, i): Point => {
    const a = axis[index(i - 2)];
    const b = axis[index(i + 2)];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
  });
  const margin = Math.max(0, track.geometry.width_m / 2 - setup.clearance);
  let offsets = new Float64Array(count);
  let next = new Float64Array(count);
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const place = () => {
    for (let i = 0; i < count; i++) {
      x[i] = axis[i][0] + normals[i][0] * offsets[i];
      y[i] = axis[i][1] + normals[i][1] * offsets[i];
    }
  };
  // Décalages bornés, minimisation de la flexion à deux échelles.
  for (let iteration = 0; iteration < 220; iteration++) {
    place();
    for (let i = 0; i < count; i++) {
      let gradient = 0;
      for (const [j, span] of setup.spans.entries()) {
        const a = index(i - span), b = index(i + span), c = index(i - 2 * span), d = index(i + 2 * span);
        gradient += setup.weights[j] * (normals[i][0] * (6 * x[i] - 4 * (x[a] + x[b]) + x[c] + x[d])
          + normals[i][1] * (6 * y[i] - 4 * (y[a] + y[b]) + y[c] + y[d]));
      }
      next[i] = clamp(offsets[i] - 0.028 * (gradient + setup.centering * offsets[i]), -margin, margin);
    }
    [offsets, next] = [next, offsets];
  }
  place();
  const curvature = axis.map((_, i) => {
    const a = index(i - 3), b = index(i + 3);
    const ax = x[i] - x[a], ay = y[i] - y[a], bx = x[b] - x[i], by = y[b] - y[i];
    return Math.abs(2 * (ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(ax + bx, ay + by)));
  });
  const interpolate = (values: Float64Array, station: number) => {
    const position = wrap(station, track.length_m) / step;
    const row = Math.floor(position) % count;
    return lerp(values[row], values[index(row + 1)], position - Math.floor(position));
  };
  const profiles = new Map<number, Float64Array>();
  function profile(level: number) {
    const previous = profiles.get(level);
    if (previous) return previous;
    const grip = level / 20;
    const squared = Float64Array.from(curvature, (value) =>
      clamp(setup.lateralBase * grip / Math.max(0.0001, value - setup.lateralAero * grip), 25, TOP_SPEED ** 2));
    for (let i = 2 * count - 1; i >= 0; i--) {
      const row = i % count;
      const downstream = squared[index(row + 1)];
      const brake = grip * (PLANNED_BRAKING + setup.brakeAero * downstream);
      squared[row] = Math.min(squared[row], downstream + 2 * brake * step);
    }
    profiles.set(level, squared);
    return squared;
  }
  const normalX = Float64Array.from(normals, (normal) => normal[0]);
  const normalY = Float64Array.from(normals, (normal) => normal[1]);
  const result: RacingLine = {
    offset: (station) => interpolate(offsets, station),
    sample(station, lane = 0) {
      return [interpolate(x, station) + lane * interpolate(normalX, station), interpolate(y, station) + lane * interpolate(normalY, station)];
    },
    speed(station, grip) {
      const level = clamp(grip, 0.2, 1) * 20;
      const a = interpolate(profile(Math.floor(level)), station);
      const b = interpolate(profile(Math.ceil(level)), station);
      return Math.sqrt(lerp(a, b, level - Math.floor(level)));
    },
  };
  if (!candidate) racingLines.set(track, result);
  return result;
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
  centerline?: boolean;
  parallelLane?: boolean;
  neuralFloor?: number;
  trafficLimit?: number;
}

export function pursuitSteering(state: Pick<VehicleSnapshot, 'x' | 'y' | 'heading' | 'frontAxle' | 'rearAxle' | 'yawRate'>,
  target: Point, speed: number, damping = 0) {
  const cosine = Math.cos(state.heading);
  const sine = Math.sin(state.heading);
  const rx = target[0] - state.x + state.rearAxle * cosine;
  const ry = target[1] - state.y + state.rearAxle * sine;
  const curvature = 2 * (-rx * sine + ry * cosine) / Math.max(1, rx * rx + ry * ry);
  const wheelbase = state.frontAxle + state.rearAxle + 0.00068 * speed ** 2;
  return clamp(Math.atan(wheelbase * curvature) + damping * (speed * curvature - state.yawRate), -0.42, 0.42);
}

export class ReferenceDriver {
  private readonly track: CircuitTrack;
  private readonly neural?: NeuralRoute;
  private readonly start: number;
  private readonly line: RacingLine;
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

  constructor(track: CircuitTrack, neural?: NeuralRoute, gridDistance?: number,
    decisionTicks = DEFAULT_DECISION_TICKS, lineSetup?: LineSetup) {
    this.track = track;
    this.neural = neural;
    this.start = (track.start_line ?? track.control_line).s_m;
    this.previousStation = wrap(this.start + (gridDistance ?? 0), track.length_m);
    this.progress = gridDistance ?? 0;
    this.decisionTicks = decisionTicks;
    this.decisionSeconds = decisionTicks / 60;
    this.line = racingLine(track, lineSetup);
    const point = pointAt(track, this.start);
    this.telemetry = {
      station: this.previousStation, progress: 0, raceDistance: gridDistance, laps: 0, targetSpeed: 0, target: point, projection: point,
      lateralError: 0, headingError: 0, status: 'tracking',
    };
  }

  get completedTime() { return this.lapStarted; }

  setTimingStart(seconds: number) { this.lapStarted = seconds; }

  observeManual(state: VehicleSnapshot) {
    const pose = projectPosition(this.track, state.x, state.y, this.previousStation);
    this.observePit(state, pose.station, pose.point, pose.point, Math.hypot(state.forward, state.lateral));
    this.telemetry.lateralError = pose.lateralError;
    this.telemetry.headingError = angleDelta(state.heading - pose.heading);
  }

  private targetSpeed(station: number, grip = 1) {
    return this.line.speed(station, grip);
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
    const laneLimit = this.track.geometry.width_m / 2 - 1.85;
    const weight = options?.centerline ? 0 : options?.parallelLane ? 1 : 1 - 0.85 * clamp(Math.abs(lane) / 1.65, 0, 1);
    const desiredOffset = (station: number) => clamp(weight * this.line.offset(station) + lane, -laneLimit, laneLimit);
    const lineError = projected.lateralError - desiredOffset(projected.station);
    const recovering = Math.abs(lineError) > (options ? 2.45 : 1.85)
      || Math.abs(headingError) > 0.55 || Boolean(state.contact) || (state.terrain?.outside ?? 0) > 0.1;
    const speedLimit = Math.min(options?.limit ?? Infinity, options?.trafficLimit ?? Infinity);
    this.stalledTime = speed < 0.4 && increment < 0.02 && speedLimit > 2
      ? this.stalledTime + this.decisionSeconds : 0;
    const status: DriverStatus = this.stalledTime >= 2.5 ? 'blocked' : recovering ? 'recovering' : 'tracking';

    const style = this.neural ? driverStyles[this.neural.driver] : undefined;
    const styleWeight = clamp(((state.tyres?.grip ?? 1) - 0.52) / 0.38, 0, 1);
    const lookahead = options?.centerline ? clamp(4.5 + 0.19 * speed, 6.2, 16.5)
      : clamp((4.2 + 0.33 * speed) * lerp(1, style?.steer ?? 1, styleWeight), 6.2, recovering ? 17 : 28);
    const targetStation = projected.station + lookahead;
    const lineOffset = this.line.offset(targetStation);
    const target = this.line.sample(targetStation, desiredOffset(targetStation) - lineOffset);
    const steering = pursuitSteering(state, target, speed, options?.centerline ? 0 : 0.10);

    const speedStation = projected.station + 3 + speed * 0.27 + (style?.brakeLead ?? 0) * styleWeight;
    const planned = this.targetSpeed(speedStation);
    let neural: NeuralTelemetry | undefined;
    let targetSpeed = status === 'blocked' ? 0 : recovering ? Math.min(7, planned) : planned;
    const interventions: PaceIntervention[] = [];
    if (this.neural) {
      const prediction = this.neural.sample(projected.station);
      const threshold = this.neural.model.brake_threshold;
      const brakeFactor = 1 - 0.05 * Math.max(0, prediction.brake - threshold);
      const requestedSpeed = lerp(planned, prediction.speed * (0.98 + 0.02 * prediction.throttle) * brakeFactor, 0.30);
      const minimum = (options?.neuralFloor ?? 0.89) * planned;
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
      const adapted = targetSpeed * this.targetSpeed(speedStation, state.tyres.grip) / planned;
      if (neural && targetSpeed - adapted > 0.01) interventions.push({ reason: 'grip', before: targetSpeed, after: adapted });
      targetSpeed = adapted;
    }
    if (options?.trafficLimit !== undefined && options.trafficLimit < targetSpeed) {
      if (neural) interventions.push({ reason: 'race', before: targetSpeed, after: options.trafficLimit });
      targetSpeed = options.trafficLimit;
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

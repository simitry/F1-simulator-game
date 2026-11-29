import type { CircuitTrack, Point } from '../circuitMap';
import { clamp, pointAt, pursuitSteering, wrap } from './referenceDriver';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';
import { constructors, teamOrder, type Team } from './roster';

const APPROACH = 64;
const EXTENSION = 42;
export const pitLimitKmh = 80;
export const pitLimitMps = pitLimitKmh / 3.6;
const SAMPLE = 3;
const lanes = new WeakMap<CircuitTrack, PitLane>();

export function pitLaneFor(track: CircuitTrack) {
  let lane = lanes.get(track);
  if (!lane) {
    lane = new PitLane(track);
    lanes.set(track, lane);
  }
  return lane;
}

function interpolate(a: Point, b: Point, ratio: number): Point {
  return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio];
}

function length(a: Point, b: Point) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function stations(points: Point[]) {
  const result = [0];
  for (let i = 1; i < points.length; i++) result.push(result[i - 1] + length(points[i - 1], points[i]));
  return result;
}

function sample(points: Point[], distances: number[], target: number) {
  if (target <= 0) return points[0];
  if (target >= distances[distances.length - 1]) return points[points.length - 1];
  let low = 0;
  let high = distances.length - 1;
  while (high - low > 1) {
    const mid = (high + low) >>> 1;
    if (distances[mid] <= target) low = mid;
    else high = mid;
  }
  return interpolate(points[low], points[high], (target - distances[low]) / (distances[high] - distances[low]));
}

function project(points: Point[], distances: number[], point: Point, hint?: number) {
  let best = { segment: 0, along: 0, point: points[0], error: Infinity };
  const first = hint === undefined ? 0 : Math.max(0, hint - 12);
  const last = hint === undefined ? points.length - 2 : Math.min(points.length - 2, hint + 12);
  for (let i = first; i <= last; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const fraction = clamp(((point[0] - ax) * dx + (point[1] - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    const projected = interpolate(points[i], points[i + 1], fraction);
    const error = length(projected, point);
    if (error < best.error) best = { segment: i, along: distances[i] + fraction * (distances[i + 1] - distances[i]), point: projected, error };
  }
  return best;
}

export class PitLane {
  readonly points: Point[];
  readonly left_boundary: Point[] = [];
  readonly right_boundary: Point[] = [];
  readonly entry: number;
  readonly exit: number;
  readonly pitLoss: number;
  readonly mergePriority?: { hold: number; station: number };
  private readonly distances: number[];
  private readonly limits: number[];
  private readonly openLimits: number[];
  private readonly entryStation: number;
  private readonly timingDistance: number;
  private readonly timingStation: number;
  private readonly exitStation: number;
  private readonly laneStart: number;
  private readonly laneEnd: number;
  readonly garages;
  readonly gates;

  constructor(private readonly track: CircuitTrack) {
    const axis = track.pit_lane.centerline;
    const main = track.geometry;
    const entry = project(main.centerline, main.stations_m, axis[0]).along;
    const exit = project(main.centerline, main.stations_m, axis[axis.length - 1]).along;
    this.entry = wrap(entry - 29, track.length_m);
    this.exit = wrap(exit + 24, track.length_m);
    this.entryStation = entry - APPROACH;
    this.exitStation = this.entryStation + wrap(exit + EXTENSION - this.entryStation, track.length_m);
    const raw = [
      ...Array.from({ length: 16 }, (_, i) => pointAt(track, this.entryStation + i * APPROACH / 16)),
      ...axis,
      ...Array.from({ length: 12 }, (_, i) => pointAt(track, exit + (i + 1) * EXTENSION / 12)),
    ];
    const rawDistances = stations(raw);
    const rawLength = rawDistances[rawDistances.length - 1];
    const count = Math.ceil(rawLength / SAMPLE);
    this.points = Array.from({ length: count + 1 }, (_, i) => {
      const center = rawLength * i / count;
      const window = Math.min(center, rawLength - center, 6);
      return interpolate(sample(raw, rawDistances, center), interpolate(
        sample(raw, rawDistances, center - window), sample(raw, rawDistances, center + window), 0.5), 0.50);
    });
    this.distances = stations(this.points);
    this.laneStart = project(this.points, this.distances, axis[0]).along;
    this.laneEnd = project(this.points, this.distances, axis[axis.length - 1]).along;
    const startLine = (track.start_line ?? track.control_line).s_m;
    this.timingStation = this.entryStation + wrap(startLine - this.entryStation, track.length_m);
    this.timingDistance = project(this.points, this.distances, pointAt(track, startLine)).along;
    // À Monza, le couloir converge avec la trajectoire avant son extrémité cartographiée.
    if (track.id === 'monza') {
      const merge = this.pose(this.laneEnd - 34);
      this.mergePriority = { hold: this.laneEnd - 82, station: project(main.centerline, main.stations_m, [merge.x, merge.y]).along };
    }
    this.pitLoss = 2.8 + Math.max(8, (this.laneEnd - this.laneStart) / 18 - (this.exitStation - this.entryStation) / 33);
    const curvatureLimits = this.points.map((point, i) => {
      const distance = this.distances[i];
      const before = this.points[Math.max(0, i - 2)];
      const after = this.points[Math.min(this.points.length - 1, i + 2)];
      const dx = after[0] - before[0];
      const dy = after[1] - before[1];
      const chord = Math.hypot(dx, dy);
      const halfWidth = Math.max(4.65, Math.min(main.width_m / 2,
        4.65 + Math.max(this.laneStart - distance, distance - this.laneEnd, 0) / 8));
      this.left_boundary.push([point[0] - dy / chord * halfWidth, point[1] + dx / chord * halfWidth]);
      this.right_boundary.push([point[0] + dy / chord * halfWidth, point[1] - dx / chord * halfWidth]);
      const a = length(before, point);
      const b = length(point, after);
      const curvature = a && b ? 2 * Math.abs((point[0] - before[0]) * dy - (point[1] - before[1]) * dx) / (a * b * chord) : 0;
      return 2.65 / Math.max(0.0001, curvature);
    });
    const brakes = (cap: number) => {
      const limits = curvatureLimits.map((limit) => Math.min(cap ** 2, limit));
      for (let i = limits.length - 2; i >= 0; i--) {
        limits[i] = Math.min(limits[i], limits[i + 1] + 2.9 * (this.distances[i + 1] - this.distances[i]));
      }
      return limits;
    };
    this.limits = brakes(pitLimitMps - 0.65);
    this.openLimits = brakes(110 / 3.6);
    const facility = (along: number) => {
      const pose = this.pose(along);
      const distanceToTrack = (side: number) => {
        const x = pose.x + side * Math.sin(pose.heading) * 7;
        const y = pose.y - side * Math.cos(pose.heading) * 7;
        return project(main.centerline, main.stations_m, [x, y]).error;
      };
      return { ...pose, side: distanceToTrack(1) > distanceToTrack(-1) ? 1 : -1 };
    };
    this.garages = teamOrder.map((team) => ({ team, ...constructors[team], ...facility(this.boxFor(team)) }));
    this.gates = [facility(this.laneStart), facility(this.laneEnd)] as const;
  }

  station(along: number) {
    const end = this.distances[this.distances.length - 1];
    const split = this.timingStation < this.exitStation && this.timingDistance > 1 && this.timingDistance < end - 1;
    const station = !split ? this.entryStation + along / end * (this.exitStation - this.entryStation)
      : along <= this.timingDistance ? this.entryStation + along / this.timingDistance * (this.timingStation - this.entryStation)
        : this.timingStation + (along - this.timingDistance) / (end - this.timingDistance) * (this.exitStation - this.timingStation);
    return wrap(station, this.track.length_m);
  }

  locate(frame: Pick<VehicleSnapshot, 'x' | 'y'>, hint?: number) {
    return project(this.points, this.distances, [frame.x, frame.y], hint);
  }

  box(index: number) {
    return this.laneStart + 0.60 * (this.laneEnd - this.laneStart) - 15 * index;
  }

  boxFor(team: Team) { return this.box(teamOrder.indexOf(team)); }

  pose(along: number) {
    const [x, y] = sample(this.points, this.distances, along);
    const a = sample(this.points, this.distances, along - 2), b = sample(this.points, this.distances, along + 2);
    return { x, y, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), station: this.station(along) };
  }

  inSpeedZone(along: number) { return along >= this.laneStart && along <= this.laneEnd; }

  sharesTrack(along: number) {
    return along < this.laneStart + 32 || along > this.laneEnd - (this.mergePriority ? 58 : 24);
  }

  capture(frame: VehicleSnapshot) {
    if ((frame.terrain?.outside ?? 0) < 0.50) return;
    const location = this.locate(frame);
    if (!this.inSpeedZone(location.along) || location.error > 2.10) return;
    const { heading } = this.pose(location.along);
    if (frame.forward < -0.3 || Math.cos(frame.heading - heading) < 0.67) return;
    return location;
  }

  released(along: number) {
    return along >= this.laneEnd + 24;
  }

  command(frame: VehicleSnapshot, location: ReturnType<PitLane['locate']>, stop: number, queue: number, limiter = true) {
    const speed = Math.max(0, frame.forward);
    const ahead = Math.min(this.limits.length - 1, location.segment + 2);
    const targetSpeed = Math.min(Math.sqrt((limiter ? this.limits : this.openLimits)[ahead]), queue,
      Math.sqrt(2.7 * Math.max(0, stop - location.along)));
    const target = sample(this.points, this.distances, location.along + clamp(4 + 0.21 * speed, 5, 9));
    const steering = pursuitSteering(frame, target, speed);
    const error = targetSpeed - speed;
    const grade = frame.road?.forceX ?? 0;
    const totalSpeed = Math.hypot(frame.forward, frame.lateral);
    const overspeed = limiter && totalSpeed > pitLimitMps;
    const input: DriverInput = { throttle: overspeed ? 0 : clamp(error * 0.21 - grade / 13000, 0, 0.55),
      brake: clamp((overspeed ? (totalSpeed - targetSpeed) * 0.52 : -error * 0.26) + grade / 27000, 0, 1), steering };
    return { input, target, targetSpeed };
  }
}

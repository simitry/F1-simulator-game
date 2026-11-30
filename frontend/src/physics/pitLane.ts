import type { CircuitTrack, Point } from '../circuitMap';
import { clamp, pointAt, projectPosition, pursuitSteering, racingLine, wrap } from './referenceDriver';
import { roadHeight } from './roadProfile';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';
import { constructors, teamOrder, type Team } from './roster';

const APPROACH = 64;
const EXTENSION = 72;
export const pitLimitKmh = 80;
export const pitLimitMps = pitLimitKmh / 3.6;
const SAMPLE = 3;
const SERVICE_OFFSET = 3.75;
const SERVICE_EDGE = 7.15;
export const pitQueueGap = 8;
const lanes = new WeakMap<CircuitTrack, PitLane>();

export type PitBox = { along: number; offset: number };

export function limitPitEntry(frame: Pick<VehicleSnapshot, 'forward' | 'lateral'>, input: DriverInput): DriverInput {
  const error = Math.hypot(frame.forward, frame.lateral) - (pitLimitMps - 0.65);
  return { ...input, throttle: Math.min(input.throttle, clamp(-error * 0.27, 0, 1)),
    brake: Math.max(input.brake, clamp(error * 0.52, 0, 1)) };
}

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

function ease(value: number) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function offsetPoint({ x, y, heading }: { x: number; y: number; heading: number }, lateral: number, forward = 0): Point {
  return [x + lateral * Math.sin(heading) + forward * Math.cos(heading),
    y - lateral * Math.cos(heading) + forward * Math.sin(heading)];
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
  readonly merge: { along: number; station: number };
  private readonly distances: number[];
  private readonly limits: number[];
  private readonly openLimits: number[];
  private readonly entryStation: number;
  private readonly timingDistance: number;
  private readonly timingStation: number;
  private readonly exitStation: number;
  private readonly laneStart: number;
  private readonly laneEnd: number;
  private readonly boxRange?: [number, number];
  readonly garages;
  readonly gates;
  readonly surface: { points: Point[]; left: Point[]; right: Point[]; outline: Point[]; elevations?: number[] };

  constructor(private readonly track: CircuitTrack) {
    const axis = track.pit_lane.centerline;
    const main = track.geometry;
    const entry = project(main.centerline, main.stations_m, axis[0]).along;
    const exit = project(main.centerline, main.stations_m, axis[axis.length - 1]).along;
    this.entry = wrap(entry - 29, track.length_m);
    this.exit = wrap(exit + EXTENSION - 12, track.length_m);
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
    const axisDistances = stations(axis);
    const boxes = track.pit_lane.boxes_m;
    if (boxes?.length === 2) {
      const first = project(this.points, this.distances, sample(axis, axisDistances, boxes[0])).along;
      const last = project(this.points, this.distances, sample(axis, axisDistances, boxes[1])).along;
      if (last - first > 100) this.boxRange = [first, last];
    }
    const startLine = (track.start_line ?? track.control_line).s_m;
    this.timingStation = this.entryStation + wrap(startLine - this.entryStation, track.length_m);
    this.timingDistance = project(this.points, this.distances, pointAt(track, startLine)).along;
    const line = racingLine(track);
    const mergeAlong = this.distances.find((along, i) => {
      if (along < this.laneEnd - 90) return false;
      const [x, y] = this.points[i];
      const road = projectPosition(track, x, y, this.station(along));
      return Math.min(Math.abs(road.lateralError), Math.abs(road.lateralError - line.offset(road.station))) < 4.25;
    }) ?? this.laneEnd;
    const merge = this.pose(mergeAlong);
    this.merge = { along: mergeAlong, station: projectPosition(track, merge.x, merge.y, merge.station).station };
    this.pitLoss = 2.8 + Math.max(8, (this.laneEnd - this.laneStart) / 18 - (this.exitStation - this.entryStation) / 33);
    const facility = (along: number) => {
      const pose = this.pose(along);
      const distance = (side: number) => project(main.centerline, main.stations_m, offsetPoint(pose, side * 7)).error;
      return { ...pose, side: distance(1) > distance(-1) ? 1 : -1 };
    };
    const garageSide = facility(this.box(4)).side;
    const exitSide = facility(Math.max(this.laneStart, this.merge.along - 20)).side;
    const firstBox = this.box(teamOrder.length - 1);
    const lastBox = this.box(0);
    const elevationAt = (point: Point) => {
      const elevations = track.elevation?.pit_m;
      if (!elevations) return 0;
      const { along, segment } = project(axis, axisDistances, point);
      const fraction = (along - axisDistances[segment]) / (axisDistances[segment + 1] - axisDistances[segment]);
      return elevations[segment] + fraction * (elevations[segment + 1] - elevations[segment]);
    };
    const curvatureLimits = this.points.map((point, i) => {
      const distance = this.distances[i];
      const before = this.points[Math.max(0, i - 2)];
      const after = this.points[Math.min(this.points.length - 1, i + 2)];
      const dx = after[0] - before[0];
      const dy = after[1] - before[1];
      const chord = Math.hypot(dx, dy);
      const halfWidth = Math.max(4.65, Math.min(main.width_m / 2,
        4.65 + Math.max(this.laneStart - distance, distance - this.laneEnd, 0) / 8));
      const apron = (SERVICE_EDGE - 4.65) * Math.min(ease((distance - firstBox + 48) / 19), ease((lastBox + 43 - distance) / 19));
      const exitWidth = 1.8 * Math.min(ease((distance - this.merge.along + 24) / 19), ease((this.laneEnd + 57 - distance) / 24));
      const leftWidth = halfWidth + (garageSide < 0 ? apron : 0) + (exitSide < 0 ? exitWidth : 0);
      const rightWidth = halfWidth + (garageSide > 0 ? apron : 0) + (exitSide > 0 ? exitWidth : 0);
      this.left_boundary.push([point[0] - dy / chord * leftWidth, point[1] + dx / chord * leftWidth]);
      this.right_boundary.push([point[0] + dy / chord * rightWidth, point[1] - dx / chord * rightWidth]);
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
    this.garages = teamOrder.map((team) => {
      const along = this.boxFor(team);
      const offset = garageSide * SERVICE_OFFSET;
      const pose = this.pose(along);
      const [x, y] = offsetPoint(pose, offset);
      const box = { ...pose, x, y };
      const outline = [[-3.8, -1.48], [3.8, -1.48], [3.8, 1.48], [-3.8, 1.48]]
        .map(([forward, lateral]) => offsetPoint(box, lateral, forward));
      return { team, ...constructors[team], ...box, side: garageSide, along, offset, outline, elevation: elevationAt([x, y]) };
    });
    this.gates = [this.laneStart, this.laneEnd].map((along) => {
      const pose = facility(along);
      return { ...pose, elevation: elevationAt([pose.x, pose.y]) };
    });
    const paved = [this.laneStart, ...this.distances.filter((distance) => distance > this.laneStart)];
    const points = paved.map((along) => sample(this.points, this.distances, along));
    const left = paved.map((along) => sample(this.left_boundary, this.distances, along));
    const right = paved.map((along) => sample(this.right_boundary, this.distances, along));
    this.surface = {
      points, left, right, outline: [...left, ...right.slice().reverse()],
      elevations: track.elevation ? points.map((point, index) => {
        const along = paved[index];
        const blend = ease((along - this.laneEnd) / 34);
        const station = projectPosition(track, point[0], point[1], this.station(along)).station;
        return (1 - blend) * elevationAt(point) + blend * roadHeight(track, station);
      }) : undefined,
    };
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
    const projected = project(this.points, this.distances, [frame.x, frame.y], hint);
    const a = this.points[projected.segment], b = this.points[projected.segment + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const offset = ((frame.x - projected.point[0]) * dy - (frame.y - projected.point[1]) * dx) / Math.hypot(dx, dy);
    return { ...projected, offset };
  }

  box(index: number) {
    if (this.boxRange) return this.boxRange[1] - (this.boxRange[1] - this.boxRange[0]) * index / (teamOrder.length - 1);
    return this.laneStart + 0.60 * (this.laneEnd - this.laneStart) - 15 * index;
  }

  boxFor(team: Team) { return this.box(teamOrder.indexOf(team)); }

  garageFor(team: Team) { return this.garages[teamOrder.indexOf(team)]; }

  inBox(location: ReturnType<PitLane['locate']>, box: PitBox) {
    return Math.abs(location.along - box.along) < 2.2 && Math.abs(location.offset - box.offset) < 0.90;
  }

  pose(along: number) {
    const [x, y] = sample(this.points, this.distances, along);
    const a = sample(this.points, this.distances, along - 2), b = sample(this.points, this.distances, along + 2);
    return { x, y, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), station: this.station(along) };
  }

  inSpeedZone(along: number) { return along >= this.laneStart && along <= this.laneEnd; }

  sharesTrack(along: number) {
    return along < this.laneStart + 32 || along > this.merge.along - 26;
  }

  keyboardEntry(frame: VehicleSnapshot) {
    if (frame.forward < -0.3) return;
    const location = this.locate(frame);
    if (location.along < this.laneStart || this.pastGarages(location.along) || location.error > 3.6) return;
    const { heading } = this.pose(location.along);
    if (Math.cos(frame.heading - heading) < 0.67) return;
    const road = projectPosition(this.track, frame.x, frame.y, this.station(location.along));
    if (length(road.point, [frame.x, frame.y]) < Math.max(this.track.geometry.width_m * 0.32, location.error + 0.9)) return;
    const speed = Math.hypot(frame.forward, frame.lateral);
    const closeToBoxes = location.along >= this.box(teamOrder.length - 1) - 42;
    const takeover = location.error <= 2.10 && (frame.terrain?.outside ?? 0) >= 0.50
      && (speed <= pitLimitMps + 2.5 || closeToBoxes);
    return { location, takeover };
  }

  pastGarages(along: number) { return along >= this.box(0) + 20; }

  released(along: number) {
    return along >= this.distances[this.distances.length - 1] - 12;
  }

  command(frame: Pick<VehicleSnapshot, 'x' | 'y' | 'heading' | 'frontAxle' | 'rearAxle' | 'yawRate' | 'forward' | 'lateral' | 'tyres' | 'road'>,
    location: ReturnType<PitLane['locate']>, stop: number, queue: number, limiter = true,
    route?: { box: PitBox; leaving: boolean; lateStop?: boolean }) {
    const speed = Math.max(0, frame.forward);
    const ahead = Math.min(this.limits.length - 1, location.segment + 2);
    const limited = limiter && location.along <= this.laneEnd;
    const remaining = Math.max(0, stop - location.along);
    const grip = clamp(frame.tyres?.grip ?? 1, 0.60, 1);
    const stopping = route?.lateStop && remaining > 20 ? 54 + 14 * grip * (remaining - 20) : 2.7 * remaining;
    const targetSpeed = Math.min(Math.sqrt((limited ? this.limits : this.openLimits)[ahead]), queue, Math.sqrt(stopping));
    const lookahead = location.along + clamp(4 + 0.21 * speed, 5, 9);
    const target = route ? offsetPoint(this.pose(lookahead), route.box.offset * (route.leaving
      ? 1 - ease((lookahead - route.box.along - 1) / 17)
      : ease((lookahead - route.box.along + 20) / 18))) : sample(this.points, this.distances, lookahead);
    const steering = pursuitSteering(frame, target, speed);
    const error = targetSpeed - speed;
    const grade = frame.road?.forceX ?? 0;
    const totalSpeed = Math.hypot(frame.forward, frame.lateral);
    const overspeed = limited && totalSpeed > pitLimitMps;
    const input: DriverInput = { throttle: overspeed ? 0 : clamp(error * 0.21 - grade / 13000, 0, 0.55),
      brake: clamp((overspeed ? (totalSpeed - targetSpeed) * 0.52 : -error * 0.26) + grade / 27000, 0, 1), steering };
    return { input, target, targetSpeed };
  }
}

import type { CircuitTrack } from '../circuitMap';
import { clamp, driverStyles, pointAt, racingLine, wrap, type DriveOptions, type ReferenceTelemetry } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';
import { driverProfile, roster, type RaceCode } from './roster';

export const raceGrid = [
  { code: 'VER', color: '#689dff', distance: 0, side: -1, pace: 1 },
  { code: 'HAM', color: '#5de4d3', distance: -12, side: 1, pace: 1 },
  { code: 'LEC', color: '#ff7371', distance: -24, side: -1, pace: 1 },
  { code: 'NOR', color: '#ffc14d', distance: -36, side: 1, pace: 1 },
] as const;

export type GridEntry = { code: RaceCode; color: string; distance: number; side: number; pace: number };
export function fullGrid(qualifyingTime?: (code: (typeof raceGrid)[number]['code']) => number | undefined,
  qualified?: readonly RaceCode[]): GridEntry[] {
  const leaders = qualifyingTime ? [...raceGrid].sort((a, b) =>
    (qualifyingTime(a.code) ?? Infinity) - (qualifyingTime(b.code) ?? Infinity)) : raceGrid;
  const order = qualified ? [...new Set([...qualified, ...roster])] : [...leaders.map(({ code }) => code), ...roster.slice(raceGrid.length)];
  return order.map((code, index) => ({
    code, color: raceGrid.find((entry) => entry.code === code)?.color ?? driverProfile(code).accent,
    distance: index === 0 ? 0 : -12 * index, side: index % 2 === 0 ? -1 : 1, pace: 1,
  }));
}
export type RaceAction = 'Libre' | 'Suit' | 'Dépasse' | 'Défend';
type PassPlan = { opponent: number; side: number; until: number; yielding?: boolean };
export type DriverTarget = DriveOptions & { action: RaceAction; side: number; pass?: PassPlan; retryAt?: number; drs?: boolean; boost?: boolean };
export type RaceObservation = { frame: VehicleSnapshot; guide: ReferenceTelemetry; inPit?: boolean; pitTransition?: boolean; canPass?: boolean };

export function gridLane(track: CircuitTrack) {
  return Math.min(1.83, (track.geometry.width_m / 2 - 2.5) * 0.68);
}

const passOffset = 3.3;
const passingSight = [30, 60, 100, 145, 200, 255, 315];

function passingCorridor(track: CircuitTrack, line: ReturnType<typeof racingLine>, station: number, horizon: number) {
  const start = pointAt(track, station), early = pointAt(track, station + 22);
  const tangent = [early[0] - start[0], early[1] - start[1]];
  const axisLength = Math.hypot(...tangent);
  let previous = early;
  let minimum = line.offset(station), maximum = minimum;
  for (const interval of passingSight) {
    const ahead = Math.min(interval, horizon);
    const point = pointAt(track, station + ahead), value = line.offset(station + ahead);
    const dx = point[0] - previous[0], dy = point[1] - previous[1];
    if (tangent[0] * dx + tangent[1] * dy < 0.979 * axisLength * Math.hypot(dx, dy)) return;
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
    if (ahead === horizon) break;
    previous = point;
  }
  const halfWidth = track.geometry.width_m / 2 - 1.95;
  return { left: maximum + passOffset <= halfWidth, right: minimum - passOffset >= -halfWidth };
}

function fullGridTargets(track: CircuitTrack, cars: RaceObservation[], old: DriverTarget[], grid: readonly GridEntry[]) {
  const line = racingLine(track);
  const occupiedPassingZones = new Set(old.flatMap((target, index) => target.pass ? [index] : []));
  return cars.map(({ frame, guide, inPit, canPass = true }, index): DriverTarget => {
    const speed = Math.max(0, frame.forward);
    const water = frame.tyres?.water ?? 0, grip = frame.tyres?.grip ?? 1;
    const lowGrip = grip < 0.61;
    const station = guide.station;
    const progress = guide.raceDistance ?? grid[index].distance;
    const aheadPose = pointAt(track, station + 22), next = pointAt(track, station + 44), here = pointAt(track, station);
    const bend = Math.abs((aheadPose[0] - here[0]) * (next[1] - aheadPose[1]) - (aheadPose[1] - here[1]) * (next[0] - aheadPose[0])) > 46;
    const singleLine = water > 0.70 || (bend && water > 0.55);
    const nearby = cars.flatMap(({ frame: other, guide: route, inPit: otherInPit, pitTransition }, id) => {
      const dx = other.x - frame.x, dy = other.y - frame.y;
      if (id === index || inPit || otherInPit || dx * dx + dy * dy > 140 ** 2) return [];
      const distance = wrap((route.raceDistance ?? grid[id].distance) - progress + track.length_m / 2, track.length_m) - track.length_m / 2;
      if (Math.abs(distance) > 125) return [];
      const front = Math.max(0, other.forward);
      const beside = -dx * Math.sin(frame.heading) + dy * Math.cos(frame.heading);
      const offset = pitTransition && Math.abs(distance) < 55 ? guide.lateralError + beside : route.lateralError;
      return [{ id, distance, front, offset, pitTransition,
        braking: Math.min(0, other.accelerationX) }];
    });
    const closest = nearby.filter(({ distance }) => distance > 0).sort((a, b) => a.distance - b.distance);
    const current = old[index];
    let pass = current.pass;
    const potentiallyDry = water < 0.28 && grip > 0.67;
    const approachSpeed = line.speed(station + Math.max(28, speed * 1.2), grip);
    const brakingZone = bend || approachSpeed + 3 < speed || Math.abs(frame.yawRate) > 0.20;
    const style = driverStyles[grid[index].code as keyof typeof driverStyles];
    const opponentId = pass?.opponent;
    const opponent = nearby.find(({ id }) => id === opponentId);
    const approachingCar = nearby.some(({ distance, offset }) => distance > -15 && distance < 15
      && Math.abs(offset - line.offset(station + distance)) < 2.4);
    if (!pass || !opponent || inPit || (opponent.distance < -13 && !approachingCar)) {
      pass = undefined;
    } else if (pass.yielding || frame.tick > pass.until || !canPass || !potentiallyDry || brakingZone) {
      const returnGap = Math.max(24, 14 + (speed - opponent.front) * 1.35);
      pass = opponent.distance > returnGap && !approachingCar ? undefined : { ...pass, yielding: true };
    }
    const retryAt = current.pass && !pass ? frame.tick + 180 : current.retryAt;

    if (canPass && !pass && frame.tick >= (retryAt ?? 0) && potentiallyDry && progress > 155 && speed > 26 && !brakingZone
      && !nearby.some(({ id, distance }) => Math.abs(distance) < 62 && occupiedPassingZones.has(id))
      && !closest.some(({ distance, pitTransition }) => pitTransition && distance < 85)
      && Math.abs(guide.headingError) < 0.13 && (frame.terrain?.outside ?? 0) < 0.2) {
      const leader = closest.find((other) => Math.abs(other.offset - guide.lateralError) < 2.65);
      const reach = clamp(speed * 2.5 + 26, 100, 245);
      if (leader && leader.distance > (style?.passGap ?? 10) && leader.distance < Math.min(65, 17 + speed * 0.69)
        && speed >= leader.front - 5 && line.speed(station + reach, grip) >= Math.max(speed - 5, 0.89 * approachSpeed)) {
        const corridor = passingCorridor(track, line, station, reach);
        const offset = line.offset(station + 35);
        const sides = leader.offset > offset ? [-1, 1] : [1, -1];
        const available = sides.find((side) => (side > 0 ? corridor?.left : corridor?.right)
          && Math.abs(offset + side * passOffset - leader.offset) >= 2.75
          && nearby.every((other) => {
            if (other.id === leader.id || other.distance < -16 || other.distance > leader.distance + 16) return true;
            const intent = old[other.id].pass;
            return Math.abs(other.offset - offset - side * passOffset) > 2.65 && intent?.side !== side;
          }));
        if (available) {
          pass = { opponent: leader.id, side: available, until: frame.tick + 420 };
          occupiedPassingZones.add(index);
        }
      }
    }

    const wanted = pass ? pass.side * passOffset : 0;
    const lane = current.lane + clamp(wanted - current.lane, water > 0.4 ? -0.11 : -0.16, water > 0.4 ? 0.11 : 0.16);
    const follow = closest.find((other) => (!pass && !other.pitTransition && (brakingZone || !potentiallyDry))
      || Math.abs(other.offset - guide.lateralError) < (other.pitTransition ? 4.0 : 2.78)
      || (!pass && Math.abs(lane) < 0.35 && Math.abs(other.offset - line.offset(station + other.distance)) < 2.25));
    const brakingForJeddah = track.id === 'jeddah' && grip < 0.81 && station > 2860 && station < 3230;
    let limit = brakingForJeddah ? Math.sqrt(21.5 ** 2 + 13 * Math.max(0, 3020 - station)) : Infinity;
    if (track.id === 'jeddah' && water > 0.32 && station > 4350 && station < 4690) {
      limit = Math.min(limit, Math.sqrt(17.5 ** 2 + 8.8 * Math.max(0, 4495 - station)));
    }
    let trafficLimit = Infinity;
    if (follow) {
      const headway = lowGrip || water > 0.30 ? 0.79 : follow.pitTransition ? 0.69 : brakingZone ? 0.42 : frame.time < 16 ? 0.37 : 0.17;
      const closing = Math.max(0, speed - follow.front);
      const waterGap = (lowGrip ? 18 : 10) * water * clamp(speed / 18, 0, 1);
      const gap = 7.5 + waterGap + headway * speed + (brakingZone || follow.pitTransition ? 0.35 * closing : 0);
      trafficLimit = Math.max(0, follow.front + 0.36 * follow.braking + (follow.distance - gap) * 0.62);
    }
    if (pass?.yielding && opponent && opponent.distance > -8) {
      trafficLimit = Math.min(trafficLimit, Math.max(3, opponent.front + 0.28 * opponent.braking - 3));
    }
    const front = frame.rays[0];
    if (front.opponent !== undefined && !cars[front.opponent]?.inPit && front.distance < (lowGrip ? 34 : 24)) {
      const obstacleSpeed = cars[front.opponent]?.frame.forward ?? 0;
      trafficLimit = Math.min(trafficLimit, Math.max(0, obstacleSpeed + (front.distance - (lowGrip ? 10 : 6.5)) * 0.62));
    }
    const clearToPass = Boolean(pass && !pass.yielding) && !brakingZone && potentiallyDry && Math.abs(lane) > 2.45 && speed > 26
      && line.speed(station + speed * 1.1, grip) >= speed - 5 && Math.min(limit, trafficLimit) > speed + 0.8;
    const catching = !pass && follow && potentiallyDry && progress > 800 && !brakingZone && speed > 39
      && follow.distance > 26 && follow.distance < 83 && Math.min(limit, trafficLimit) > speed + 1.5
      && line.speed(station + speed * 2.25, grip) >= Math.max(speed + 1, 0.94 * approachSpeed);
    const pace = (singleLine || lowGrip ? 0.87 : 1) * (clearToPass ? 1.06 : pass && brakingZone ? 0.90 : 1);
    return { side: pass?.side ?? current.side, lane, parallelLane: progress > 120, neuralFloor: 0.974,
      limit, trafficLimit, pace, pass, retryAt, drs: clearToPass || Boolean(catching), boost: clearToPass,
      action: pass && !pass.yielding ? 'Dépasse' : follow || pass ? 'Suit' : 'Libre' };
  });
}

export function raceTargets(track: CircuitTrack, cars: RaceObservation[], old: DriverTarget[], grid: readonly GridEntry[] = raceGrid) {
  if (cars.length > raceGrid.length) return fullGridTargets(track, cars, old, grid);
  return cars.map(({ frame, guide }, index): DriverTarget => {
    const cosine = Math.cos(frame.heading);
    const sine = Math.sin(frame.heading);
    const nearby = cars.flatMap(({ frame: other, guide: route, inPit, pitTransition }, id) => {
      if (id === index || inPit) return [];
      const dx = other.x - frame.x;
      const dy = other.y - frame.y;
      if (dx * dx + dy * dy > 90 ** 2) return [];
      const length = dx * cosine + dy * sine;
      const progress = route.raceDistance !== undefined && guide.raceDistance !== undefined
        ? route.raceDistance - guide.raceDistance : length;
      return [{ length, progress, lateral: -dx * sine + dy * cosine, speed: Math.max(0, other.forward), guide: route, pitTransition }];
    });
    const water = frame.tyres?.water ?? 0;
    const lowGrip = (frame.tyres?.grip ?? 1) < 0.61;
    const [start, middle, end] = [0, 20, 43].map((offset) => pointAt(track, guide.station + offset));
    const bend = Math.abs((middle[0] - start[0]) * (end[1] - middle[1]) - (middle[1] - start[1]) * (end[0] - middle[0])) > 46;
    const singleLine = water > 0.70 || (bend && water > 0.55);
    const ahead = nearby.filter(({ progress }) => progress > 0 && progress < 65).sort((a, b) => a.progress - b.progress);
    const ownLane = ahead.find(({ lateral, guide: other, progress }) => bend || singleLine || Math.abs(lateral) < 2.65
      || (progress > 18 && Math.abs(other.lateralError - guide.lateralError) < 2.9));
    const back = nearby.some(({ length, lateral }) => length < 0 && length > -16 && Math.abs(lateral) < 2.6);
    const target = old[index];
    const style = driverStyles[grid[index].code as keyof typeof driverStyles] ?? { passGap: 10.3, closing: 0.85 };
    const straight = !bend && Math.abs(frame.yawRate) < 0.17 && Math.abs(guide.headingError) < 0.13;
    let side = target.side;
    let action: RaceAction = back ? 'Défend' : 'Libre';
    if (ownLane) {
      const otherSide = -side;
      const blocked = nearby.some(({ length, guide: other }) =>
        length > -9 && length < 17 && other.lateralError * otherSide > -0.4);
      if (straight && !singleLine && !blocked && (!lowGrip || ownLane.speed < 2)
        && ownLane.progress > style.passGap && frame.forward >= ownLane.speed + style.closing) {
        side = otherSide;
        action = 'Dépasse';
      } else {
        action = 'Suit';
      }
    } else if (ahead.some(({ length }) => length < 22)) {
      action = 'Dépasse';
    }
    const alongside = nearby.some(({ length }) => Math.abs(length) < 13);
    const defend = action === 'Défend' && grid[index].code === 'VER' && straight && !lowGrip && !ownLane;
    const maxLane = gridLane(track) * (singleLine ? 0 : action === 'Dépasse' || alongside ? straight ? 1 : 0.84 : defend ? 0.45 : 0);
    const laneChange = water > 0.55 ? 0.042 : 0.095;
    const lane = target.lane + Math.max(-laneChange, Math.min(laneChange, side * maxLane - target.lane));
    // The linked bends on the 2024 Jeddah reconstruction tighten after the first apex.
    const brakingForJeddah = track.id === 'jeddah' && (frame.tyres?.grip ?? 1) < 0.81
      && guide.station > 2860 && guide.station < 3230;
    let limit = brakingForJeddah ? Math.sqrt(21.5 ** 2 + 13 * Math.max(0, 3020 - guide.station)) : Infinity;
    const gap = 8 + (lowGrip || singleLine ? 13 : 5) * water + (bend ? 0.22 : 0.12) * frame.forward;
    if (ownLane && action !== 'Dépasse') {
      const margin = ownLane.progress - gap;
      limit = Math.min(limit, Math.max(0, ownLane.speed + margin * 0.47));
    }
    const front = frame.rays[0];
    if (front.opponent !== undefined && front.distance < (lowGrip ? 35 : 27)) {
      const speed = cars[front.opponent].frame.forward;
      limit = Math.min(limit, Math.max(0, speed + (front.distance - (lowGrip ? 11 : 7)) * 0.62));
    }
    const rejoining = nearby.filter((other) => other.pitTransition && other.length > 0 && other.length < 65
      && Math.abs(other.lateral) < 3.8).sort((a, b) => a.length - b.length)[0];
    const trafficLimit = rejoining ? Math.max(0, rejoining.speed + (rejoining.length - 7 - 0.58 * frame.forward) * 0.63) : undefined;
    return { side, lane, pace: grid[index].pace * (singleLine || lowGrip ? 0.87 : 1), limit, trafficLimit, action };
  });
}

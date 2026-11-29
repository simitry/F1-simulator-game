import type { CircuitTrack } from '../circuitMap';
import { driverStyles, pointAt, wrap, type DriveOptions, type ReferenceTelemetry } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';
import { driverProfile, roster, type RaceCode } from './roster';

export const raceGrid = [
  { code: 'VER', color: '#689dff', distance: 0, side: -1, pace: 1 },
  { code: 'HAM', color: '#5de4d3', distance: -12, side: 1, pace: 1 },
  { code: 'LEC', color: '#ff7371', distance: -24, side: -1, pace: 1 },
  { code: 'NOR', color: '#ffc14d', distance: -36, side: 1, pace: 1 },
] as const;

export type GridEntry = { code: RaceCode; color: string; distance: number; side: number; pace: number };
export const fullGrid: GridEntry[] = roster.map((code, index) => index < raceGrid.length ? raceGrid[index] : ({
  code, color: driverProfile(code).accent, distance: -12 * index, side: index % 2 === 0 ? -1 : 1, pace: 1,
}));
export type RaceAction = 'Libre' | 'Suit' | 'Dépasse' | 'Défend';
export type DriverTarget = DriveOptions & { action: RaceAction; side: number };
export type RaceObservation = { frame: VehicleSnapshot; guide: ReferenceTelemetry };

export function gridLane(track: CircuitTrack) {
  return Math.min(1.83, (track.geometry.width_m / 2 - 2.5) * 0.68);
}

export function raceTargets(track: CircuitTrack, cars: RaceObservation[], old: DriverTarget[], grid: readonly GridEntry[] = raceGrid) {
  const dense = cars.length > raceGrid.length;
  return cars.map(({ frame, guide }, index): DriverTarget => {
    const cosine = Math.cos(frame.heading);
    const sine = Math.sin(frame.heading);
    const nearby = cars.flatMap(({ frame: other, guide: route }, id) => {
      if (id === index) return [];
      const dx = other.x - frame.x;
      const dy = other.y - frame.y;
      if (dx * dx + dy * dy > (dense ? 145 : 90) ** 2) return [];
      const length = dx * cosine + dy * sine;
      const separation = route.raceDistance !== undefined && guide.raceDistance !== undefined
        ? route.raceDistance - guide.raceDistance : length;
      const progress = dense ? wrap(separation + track.length_m / 2, track.length_m) - track.length_m / 2 : separation;
      return [{ length, progress, lateral: -dx * sine + dy * cosine, speed: Math.max(0, other.forward), guide: route }];
    });
    const water = frame.tyres?.water ?? 0;
    const lowGrip = (frame.tyres?.grip ?? 1) < 0.61;
    const [start, middle, end] = [0, 20, 43].map((offset) => pointAt(track, guide.station + offset));
    const bend = Math.abs((middle[0] - start[0]) * (end[1] - middle[1]) - (middle[1] - start[1]) * (end[0] - middle[0])) > 46;
    const singleLine = water > 0.70 || (bend && water > 0.55);
    const ahead = nearby.filter(({ progress }) => progress > 0 && progress < (dense ? 130 : 65)).sort((a, b) => a.progress - b.progress);
    const ownLane = ahead.find(({ lateral, guide: other, progress }) => dense || bend || singleLine || Math.abs(lateral) < 2.65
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
      const overtakingSpace = !dense || (frame.time >= 12 && ownLane.progress < 34 && frame.forward > 23
        && frame.forward - ownLane.speed > 4 && frame.rays[side < 0 ? 5 : 6].distance > 6.5
        && (guide.raceDistance ?? 0) > 500);
      if (overtakingSpace && straight && !singleLine && !blocked && (!lowGrip || ownLane.speed < 2)
        && ownLane.progress > style.passGap && frame.forward >= ownLane.speed + style.closing) {
        side = otherSide;
        action = 'Dépasse';
      } else {
        action = 'Suit';
      }
    } else if (!dense && ahead.some(({ length }) => length < 22)) {
      action = 'Dépasse';
    }
    const alongside = nearby.some(({ length }) => Math.abs(length) < 13);
    const defend = action === 'Défend' && grid[index].code === 'VER' && straight && !lowGrip && !ownLane;
    const maxLane = gridLane(track) * (singleLine ? 0 : action === 'Dépasse' || (!dense && alongside) ? straight ? 1 : 0.84 : defend ? 0.45 : 0);
    const laneChange = water > 0.55 ? 0.042 : 0.095;
    const lane = target.lane + Math.max(-laneChange, Math.min(laneChange, side * maxLane - target.lane));
    // The linked bends on the 2024 Jeddah reconstruction tighten after the first apex.
    const brakingForJeddah = track.id === 'jeddah' && (frame.tyres?.grip ?? 1) < 0.81
      && guide.station > 2860 && guide.station < 3230;
    let limit = brakingForJeddah ? Math.sqrt(21.5 ** 2 + 13 * Math.max(0, 3020 - guide.station)) : Infinity;
    if (dense && track.id === 'jeddah' && water > 0.32 && guide.station > 4350 && guide.station < 4690) {
      limit = Math.min(limit, Math.sqrt(17.5 ** 2 + 8.8 * Math.max(0, 4495 - guide.station)));
    }
    const gap = dense ? 6.6 + (lowGrip ? 16 : 8) * water + 0.79 * Math.max(0, frame.forward) + (bend ? 3 : 0)
      : 8 + (lowGrip || singleLine ? 13 : 5) * water + (bend ? 0.22 : 0.12) * frame.forward;
    if (ownLane && action !== 'Dépasse') {
      const margin = ownLane.progress - gap;
      limit = Math.min(limit, Math.max(0, ownLane.speed + margin * (dense ? 0.64 : 0.47)));
    }
    const front = frame.rays[0];
    if (front.opponent !== undefined && front.distance < (lowGrip ? 35 : 27)) {
      const speed = cars[front.opponent].frame.forward;
      limit = Math.min(limit, Math.max(0, speed + (front.distance - (lowGrip ? 11 : 7)) * 0.62));
    }
    return { side, lane, pace: grid[index].pace * (singleLine || lowGrip ? 0.87 : 1), limit, action };
  });
}

import type { CircuitTrack } from '../circuitMap';
import type { DriveOptions, ReferenceTelemetry } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

export const raceGrid = [
  { code: 'VER', color: '#689dff', distance: 0, side: -1, pace: 0.86 },
  { code: 'HAM', color: '#5de4d3', distance: -12, side: 1, pace: 0.92 },
  { code: 'LEC', color: '#ff7371', distance: -24, side: -1, pace: 0.98 },
  { code: 'NOR', color: '#ffc14d', distance: -36, side: 1, pace: 1 },
] as const;

export type RaceCode = typeof raceGrid[number]['code'];
export type RaceAction = 'Libre' | 'Suit' | 'Dépasse' | 'Défend';
export type DriverTarget = DriveOptions & { action: RaceAction; side: number };
export type RaceObservation = { frame: VehicleSnapshot; guide: ReferenceTelemetry };

export function gridLane(track: CircuitTrack) {
  return Math.min(1.83, (track.geometry.width_m / 2 - 2.5) * 0.68);
}

export function raceTargets(track: CircuitTrack, cars: RaceObservation[], old: DriverTarget[]) {
  return cars.map(({ frame, guide }, index): DriverTarget => {
    const cosine = Math.cos(frame.heading);
    const sine = Math.sin(frame.heading);
    const nearby = cars.flatMap(({ frame: other, guide: route }, id) => {
      if (id === index) return [];
      const dx = other.x - frame.x;
      const dy = other.y - frame.y;
      if (dx * dx + dy * dy > 50 ** 2) return [];
      return [{ length: dx * cosine + dy * sine, lateral: -dx * sine + dy * cosine, speed: other.forward, guide: route }];
    });
    const ahead = nearby.filter(({ length }) => length > 0 && length < 38).sort((a, b) => a.length - b.length);
    const ownLane = ahead.find(({ lateral }) => Math.abs(lateral) < 2.5);
    const back = nearby.some(({ length, lateral }) => length < 0 && length > -16 && Math.abs(lateral) < 2.6);
    const target = old[index];
    const straight = Math.abs(frame.yawRate) < 0.26 && Math.abs(guide.headingError) < 0.18;
    let side = target.side;
    let action: RaceAction = back ? 'Défend' : 'Libre';
    if (ownLane) {
      const otherSide = -side;
      const blocked = nearby.some(({ length, guide: other }) =>
        length > -9 && length < 17 && other.lateralError * otherSide > -0.4);
      if (straight && !blocked && ownLane.length > 7 && frame.forward >= ownLane.speed - 0.6) {
        side = otherSide;
        action = 'Dépasse';
      } else {
        action = 'Suit';
      }
    } else if (ahead.some(({ length }) => length < 22)) {
      action = 'Dépasse';
    }
    const maxLane = gridLane(track) * (straight ? 1 : 0.84);
    const lane = target.lane + Math.max(-0.095, Math.min(0.095, side * maxLane - target.lane));
    let limit = Infinity;
    const gap = 8 + 4 * (frame.tyres?.water ?? 0);
    if (ownLane) limit = Math.max(0, ownLane.speed + (ownLane.length - gap) * 0.36);
    const front = frame.rays[0];
    if (front.opponent !== undefined && front.distance < 17) {
      const speed = cars[front.opponent].frame.forward;
      limit = Math.min(limit, Math.max(0, speed + (front.distance - 6) * 0.47));
    }
    return { side, lane, pace: raceGrid[index].pace, limit, action };
  });
}

import type { CircuitTrack, Point } from './circuitMap';
import { pointAt, racingLine, wrap } from './physics/referenceDriver';
import { pitLaneFor } from './physics/pitLane';

type BrakingMarker = { station: number; point: Point; heading: number; distance: number };
const cache = new WeakMap<CircuitTrack, BrakingMarker[]>();

export function brakingMarkers(track: CircuitTrack) {
  const existing = cache.get(track);
  if (existing) return existing;
  const line = racingLine(track);
  const pit = track.id === 'spa' ? pitLaneFor(track) : undefined;
  const markers: BrakingMarker[] = [];
  let previous = -300;
  for (let station = 20; station < track.length_m; station += 10) {
    if (station - previous < 275 || line.speed(station, 1) - line.speed(station + 34, 1) < 12) continue;
    previous = station;
    for (const distance of [150, 100, 50]) {
      const s = wrap(station + 30 - distance, track.length_m);
      const p = pointAt(track, s), next = pointAt(track, s + 8);
      const heading = Math.atan2(next[1] - p[1], next[0] - p[0]);
      const offset = track.geometry.width_m / 2 + (track.id === 'jeddah' ? 2.45 : 3.3);
      const points = [1, -1].map((side) => [p[0] - side * offset * Math.sin(heading), p[1] + side * offset * Math.cos(heading)]);
      const point = points.find(([x, y]) => track.pit_lane.centerline.every(([px, py]) => Math.hypot(px - x, py - y) > 5.5)
        && (!pit || pit.locate({ x, y }).error > track.geometry.width_m / 2 + .55));
      if (point) markers.push({ station: s, point, heading, distance });
    }
  }
  cache.set(track, markers);
  return markers;
}

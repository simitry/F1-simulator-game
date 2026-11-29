import type { CircuitTrack } from '../circuitMap';
import { clamp, indexAt, projectPosition, wrap } from './referenceDriver';

function interpolate(a: number, b: number, ratio: number) {
  return a + (b - a) * ratio;
}

export function roadHeight(track: CircuitTrack, station: number) {
  if (!track.elevation) return 0;
  const position = wrap(station, track.length_m);
  const { stations_m: stations } = track.geometry;
  const { road_m: heights } = track.elevation;
  const i = indexAt(stations, position);
  return interpolate(heights[i], heights[i + 1], (position - stations[i]) / (stations[i + 1] - stations[i]));
}

export class RoadProfile {
  private station: number;

  constructor(private readonly track: CircuitTrack, station?: number) {
    this.station = station ?? (track.start_line ?? track.control_line).s_m;
  }

  reset(station = (this.track.start_line ?? this.track.control_line).s_m) {
    this.station = station;
  }

  sample(x: number, y: number, pitStation?: number) {
    const { track } = this;
    const elevation = track.elevation;
    if (!elevation) return undefined;
    const point = projectPosition(track, x, y, pitStation ?? this.station);
    this.station = pitStation ?? point.station;
    const height = roadHeight(track, point.station);
    const grade = (roadHeight(track, point.station + 5) - roadHeight(track, point.station - 5)) / 10;
    const gradeX = Math.cos(point.heading) * grade;
    const gradeY = Math.sin(point.heading) * grade;
    let result = { elevation: elevation.datum_m + height, gradeX, gradeY };
    if (pitStation === undefined) return result;
    const axis = track.pit_lane.centerline;
    let closest = Infinity;
    for (let i = 0; i < axis.length - 1; i++) {
      const [ax, ay] = axis[i];
      const [bx, by] = axis[i + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const squared = dx * dx + dy * dy;
      const ratio = clamp(((x - ax) * dx + (y - ay) * dy) / squared, 0, 1);
      const distance = Math.hypot(x - ax - ratio * dx, y - ay - ratio * dy);
      if (distance >= closest) continue;
      closest = distance;
      const beyondEntry = i === 0 && ratio === 0;
      const beyondExit = i === axis.length - 2 && ratio === 1;
      const weight = beyondEntry || beyondExit ? clamp(1 - distance / 7, 0, 1) : 1;
      const pitGrade = (elevation.pit_m[i + 1] - elevation.pit_m[i]) / squared;
      result = { elevation: elevation.datum_m + interpolate(height, interpolate(elevation.pit_m[i], elevation.pit_m[i + 1], ratio), weight),
        gradeX: interpolate(gradeX, dx * pitGrade, weight), gradeY: interpolate(gradeY, dy * pitGrade, weight) };
    }
    return result;
  }
}

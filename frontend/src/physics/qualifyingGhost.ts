import type { CircuitTrack } from '../circuitMap';
import type { DriverCode } from './neuralRoute';
import { clamp, timingOrigin, wrap } from './referenceDriver';
import { roadHeight } from './roadProfile';
import type { TrialGhost, TrialLap } from './timeTrial';
import archive from './historical-traces.json';

type HistorySample = [station: number, speed: number, throttle: number, brake: number, position: string];
type HistoryPoint = [time: number, station: number, east: number, north: number, speed: number];
type QualifyingLap = { lap_s: number; samples: (HistorySample | null)[]; ghost?: HistoryPoint[] };
const circuits = archive.circuits as unknown as Record<string, Record<DriverCode, QualifyingLap>>;

export function qualifyingLap(track: CircuitTrack, driver: DriverCode) { return circuits[track.id]?.[driver]; }

function bracket(points: readonly number[][], coordinate: number, index: number) {
  let low = 0, high = points.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (points[mid][index] <= coordinate) low = mid;
    else high = mid;
  }
  const a = points[low], b = points[high];
  const mix = clamp((coordinate - a[index]) / Math.max(0.001, b[index] - a[index]), 0, 1);
  return { a, b, mix };
}

const sortedByStation = new WeakMap<QualifyingLap, HistoryPoint[]>();
function historyAt(lap: QualifyingLap, station: number) {
  if (!lap.ghost || lap.ghost.length < 2) return undefined;
  let sorted = sortedByStation.get(lap);
  if (!sorted) {
    sorted = lap.ghost.slice().sort((a, b) => a[1] - b[1]);
    sortedByStation.set(lap, sorted);
  }
  const { a, b, mix } = bracket(sorted, station, 1);
  return { time: a[0] + mix * (b[0] - a[0]), speed: a[4] + mix * (b[4] - a[4]) };
}

export function qualifyingGhost(track: CircuitTrack, driver: DriverCode, elapsed: number): TrialGhost | undefined {
  const lap = qualifyingLap(track, driver);
  const samples = lap?.ghost;
  if (!samples || samples.length < 2 || elapsed > lap.lap_s) return undefined;
  const offset = historyAt(lap, timingOrigin(track))?.time ?? 0;
  const time = wrap(elapsed + offset, lap.lap_s);
  const first = samples[0], last = samples.at(-1)!;
  const edge = time < first[0] ? [[last[0] - lap.lap_s, ...last.slice(1)], first]
    : time > last[0] ? [last, [first[0] + lap.lap_s, ...first.slice(1)]] : samples;
  const { a, b, mix } = bracket(edge, time, 0);
  const blend = (i: number) => a[i] + (b[i] - a[i]) * mix;
  const station = a[1] + mix * (wrap(b[1] - a[1] + track.length_m / 2, track.length_m) - track.length_m / 2);
  return { x: blend(2), y: blend(3), heading: Math.atan2(b[3] - a[3], b[2] - a[2]),
    elevation: (track.elevation?.datum_m ?? 0) + roadHeight(track, station), speed: blend(4), steering: 0 };
}

export function qualifyingDelta(track: CircuitTrack, driver: DriverCode, elapsed: number, station: number) {
  const lap = qualifyingLap(track, driver);
  if (!lap) return undefined;
  const pass = historyAt(lap, station), start = historyAt(lap, timingOrigin(track));
  return pass && start ? elapsed - wrap(pass.time - start.time, lap.lap_s) : undefined;
}

export function cornerReview(track: CircuitTrack, lap: TrialLap, driver: DriverCode) {
  const historical = qualifyingLap(track, driver);
  if (!historical?.ghost?.length) return [];
  const { stations_m, curvature_per_m } = track.geometry;
  const curves: { start: number; end: number }[] = [];
  for (let i = 1; i < stations_m.length - 1; i++) {
    if (Math.abs(curvature_per_m[i]) < 0.012) continue;
    const station = stations_m[i];
    const last = curves.at(-1);
    if (last && station - last.end < 31) last.end = station;
    else curves.push({ start: station, end: station });
  }
  return curves.flatMap(({ start, end }, index) => {
    if (end - start < 7) return [];
    const from = Math.max(6, start - 25), to = Math.min(track.length_m - 6, end + 37);
    const begin = wrap(from - timingOrigin(track), track.length_m), finish = wrap(to - timingOrigin(track), track.length_m);
    if (finish <= begin) return [];
    const actual = (station: number) => {
      const { a, b, mix } = bracket(lap.samples, station, 1);
      return { time: a[0] + mix * (b[0] - a[0]), speed: a[7] + mix * (b[7] - a[7]) };
    };
    const observedStart = historyAt(historical, from), observedEnd = historyAt(historical, to);
    if (!observedStart || !observedEnd || observedEnd.time <= observedStart.time) return [];
    const personalEnd = actual(finish);
    const realBrake = historical.samples.find((row) => row && row[0] >= from && row[0] <= end && row[3]);
    const ownBrake = lap.samples.find((row) => row[1] >= begin && row[1] <= finish && row[8] > 0.18);
    return [{ label: track.segments?.find((item) => item.name && item.start_m <= start && item.end_m >= end)?.name
      ?? `Virage à ${Math.round(start)} m`, index, delta: personalEnd.time - actual(begin).time - (observedEnd.time - observedStart.time),
      speedDelta: (personalEnd.speed - observedEnd.speed) * 3.6,
      brakeDelta: realBrake && ownBrake ? ownBrake[1] - begin - (realBrake[0] - from) : undefined }];
  }).sort((a, b) => b.delta - a.delta);
}

import type { CircuitTrack, Point } from './circuitMap';

type BarrierKind = 'concrete' | 'guardrail' | 'impact';
export type BarrierSpan = { a: Point; b: Point; index: number; side: number; kind: BarrierKind };
type TracksideZone = { names: string[]; material: 'gravel' | 'paved'; width: number };

const profiles: Record<string, { setback: number; zones: TracksideZone[] }> = {
  monza: { setback: 9, zones: [
    { names: ['Lesmo 1', 'Lesmo 2', 'Variante Ascari', 'Curva Alboreto'], material: 'gravel', width: 15 },
    { names: ['Variante del Rettifilo', 'Variante della Roggia'], material: 'paved', width: 8 },
  ] },
  spa: { setback: 9, zones: [
    { names: ['La Source', 'Bruxelles'], material: 'gravel', width: 14 },
    { names: ['Eau Rouge', 'Raidillon', 'Les Combes', 'Chicane'], material: 'paved', width: 12 },
  ] },
  silverstone: { setback: 13, zones: [
    { names: ['Copse', 'Maggotts', 'Becketts', 'Chapel Curve', 'Abbey'], material: 'paved', width: 18 },
    { names: ['Stowe', 'Vale'], material: 'gravel', width: 17 },
  ] },
  jeddah: { setback: 3.5, zones: [] },
};

export function lateralPoint(center: Point, boundary: Point, distance: number): Point {
  const dx = boundary[0] - center[0], dy = boundary[1] - center[1];
  const scale = distance / Math.hypot(dx, dy);
  return [boundary[0] + dx * scale, boundary[1] + dy * scale];
}

function trimOffsetLoops(edges: (Point | undefined)[]) {
  for (let i = 0; i < edges.length - 3; i++) {
    const a = edges[i], end = edges[i + 1];
    if (!a || !end) continue;
    let b: Point = end;
    for (let j = i + 2; j < Math.min(i + 24, edges.length - 1); j++) {
      const c = edges[j], d = edges[j + 1];
      if (!c || !d) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const ex = d[0] - c[0], ey = d[1] - c[1];
      const determinant = dx * ey - dy * ex;
      if (Math.abs(determinant) < 1e-6) continue;
      const x = c[0] - a[0], y = c[1] - a[1];
      const t = (x * ey - y * ex) / determinant;
      const u = (x * dy - y * dx) / determinant;
      if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) continue;
      const junction: Point = [a[0] + t * dx, a[1] + t * dy];
      edges.fill(undefined, i + 2, j);
      edges[i + 1] = junction;
      edges[j] = junction;
      b = junction;
    }
  }
}

// Index the segments of both drivable routes, including the gaps into the pits.
function roadClearance(points: Point[], radius: number) {
  const cellSize = 16;
  const cells = new Map<string, (readonly [Point, Point])[]>();
  const cell = (value: number) => Math.floor(value / cellSize);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    for (let x = cell(Math.min(a[0], b[0]) - radius); x <= cell(Math.max(a[0], b[0]) + radius); x++) {
      for (let y = cell(Math.min(a[1], b[1]) - radius); y <= cell(Math.max(a[1], b[1]) + radius); y++) {
        const key = `${x},${y}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push([a, b]);
      }
    }
  }
  return ([x, y]: Point) => (cells.get(`${cell(x)},${cell(y)}`) ?? []).every(([a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const along = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return (x - a[0] - along * dx) ** 2 + (y - a[1] - along * dy) ** 2 >= radius ** 2;
  });
}

type Runoff = { material: TracksideZone['material']; width: number };
export type Floodlight = { base: Point; head: Point; heading: number };
type Trackside = { barriers: BarrierSpan[]; runoff: (Runoff | undefined)[][]; floodlights: Floodlight[] };
const cache = new WeakMap<CircuitTrack, Trackside>();

export function trackSurroundings(track: CircuitTrack): Trackside {
  const stored = cache.get(track);
  if (stored) return stored;
  const { centerline, left_boundary, right_boundary, stations_m, curvature_per_m, width_m } = track.geometry;
  const profile = profiles[track.id] ?? profiles.monza;
  const jeddah = track.id === 'jeddah';
  const urban = jeddah || ['monaco', 'baku', 'singapore', 'las-vegas', 'miami'].includes(track.id);
  const clearTrack = roadClearance(centerline, width_m / 2 + 1.55);
  const clearPit = roadClearance(track.pit_lane.centerline, (track.pit_lane.width_m ?? 6) / 2 + 2.15);
  const clear = (point: Point) => clearTrack(point) && clearPit(point);
  const barriers: BarrierSpan[] = [];
  const zones = (track.segments ?? []).flatMap((segment) => {
    const zone = profile.zones.find(({ names }) => segment.name !== null && names.includes(segment.name));
    return zone ? [{ ...zone, start: segment.start_m, end: segment.end_m }] : [];
  });
  const runoff = [left_boundary, right_boundary].map((boundary, side) => {
    const outward = side === 0 ? -1 : 1;
    const targets = stations_m.map((station, i) => {
      const zone = zones.find(({ start, end }) => station >= start && station <= end);
      const curved = [-2, -1, 0, 1, 2].some((offset) =>
        outward * curvature_per_m[(i + offset + centerline.length - 1) % (centerline.length - 1)] > 0.004);
      if (!zone || !curved) return undefined;
      const width = zone.width * Math.min(1, (station - zone.start + 10) / 24, (zone.end - station + 10) / 24);
      return { material: zone.material, width };
    });
    const edges = boundary.map((point, i) => {
      const station = stations_m[i];
      const extraApron = jeddah ? 3.5 * Math.max(0, Math.min(1, (station - 870) / 80, (1120 - station) / 80)) : 0;
      const setback = Math.max((urban && !jeddah ? 3.9 : profile.setback) + extraApron, (targets[i]?.width ?? 0) + 2);
      const desired = lateralPoint(centerline[i], point, setback);
      if (clear(desired)) return desired;
      const close = lateralPoint(centerline[i], point, urban ? 2.9 : 4.0);
      return clear(close) ? close : undefined;
    });
    if (track.id === 'spa') trimOffsetLoops(edges);
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1];
      if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.08) continue;
      if (![0.25, 0.5, 0.75].every((t) => clear([a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t]))) continue;
      const kind: BarrierKind = urban ? 'concrete' : targets[i] ? 'impact' : 'guardrail';
      barriers.push({ a, b, index: i, side, kind });
    }
    return targets.map((target, i) => {
      if (!target) return undefined;
      const outer = lateralPoint(centerline[i], boundary[i], target.width);
      return clearPit(outer) && clearTrack(outer) ? target : undefined;
    });
  });
  const floodlights: Floodlight[] = [];
  if (jeddah || track.night) {
    let last = -40;
    for (let i = 0; i < centerline.length - 1; i++) {
      if (stations_m[i] - last < 33 || track.length_m - stations_m[i] < 14) continue;
      const sides = floodlights.length % 2 === 0 ? [left_boundary, right_boundary] : [right_boundary, left_boundary];
      for (const boundary of sides) {
        const base = lateralPoint(centerline[i], boundary[i], 5.6);
        if (!clear(base)) continue;
        const head = lateralPoint(centerline[i], boundary[i], 3.6);
        floodlights.push({ base, head, heading: Math.atan2(head[1] - base[1], head[0] - base[0]) });
        last = stations_m[i];
        break;
      }
    }
  }
  const result = { barriers, runoff, floodlights };
  cache.set(track, result);
  return result;
}

import type { CircuitTrack, Point } from './circuitMap';
import { pitLaneFor } from './physics/pitLane';

type Quad = [Point, Point, Point, Point];
type Marking = { arrows: Quad[]; divider: { edge: Point[]; from: number; to: number } };
const cache = new WeakMap<CircuitTrack, Marking>();

export const pitEntryPaint = '#ffe6a3';

export function pitEntryMarking(track: CircuitTrack) {
  if (track.id !== 'spa') return undefined;
  const existing = cache.get(track);
  if (existing) return existing;
  const lane = pitLaneFor(track);
  const gate = lane.gates[0];
  const start = lane.locate(gate).along;
  const arrows = [-27, -13, 4, 21].flatMap((distance) => {
    const { x, y, heading } = lane.pose(start + distance);
    const dx = Math.cos(heading), dy = Math.sin(heading);
    const offset = gate.side * Math.min(2.6, Math.max(0, (21 - distance) / 9));
    const toWorld = (along: number, across: number): Point =>
      [x + along * dx + (offset + across) * dy, y + along * dy - (offset + across) * dx];
    return [-1, 1].map((side): Quad => [toWorld(2.35, 0), toWorld(1.20, 0), toWorld(-.70, side * 1.18), toWorld(-1.85, side * 1.18)]);
  });
  const indexAt = (distance: number) => lane.surface.points.findIndex(([x, y]) => lane.locate({ x, y }).along >= start + distance);
  const marking = { arrows, divider: { edge: gate.side > 0 ? lane.surface.left : lane.surface.right, from: indexAt(11), to: indexAt(33) } };
  cache.set(track, marking);
  return marking;
}

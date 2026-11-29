import { clamp } from './referenceDriver';

export type MergeTraffic = { time: number; speed: number };

export function mergeSpeedLimit(distance: number, speed: number, traffic: readonly MergeTraffic[]) {
  const normalTime = distance / Math.max(9, speed);
  let arrival = normalTime;
  for (const car of [...traffic].sort((a, b) => a.time - b.time)) {
    const behind = 0.86 + 0.034 * Math.max(0, car.speed - speed);
    const ahead = Math.max(0.60, 12 / Math.max(8, car.speed));
    if (arrival >= car.time - behind && arrival <= car.time + ahead) arrival = car.time + ahead + 0.08;
  }
  if (arrival === normalTime) return Infinity;
  const rolling = distance / Math.max(0.1, arrival);
  const braking = Math.sqrt(5 * Math.max(0, distance - 3));
  return Math.min(rolling * clamp(distance / 12, 0.15, 1), braking);
}

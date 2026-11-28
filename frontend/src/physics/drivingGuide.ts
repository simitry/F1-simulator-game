import type { CircuitTrack, Point } from '../circuitMap';
import { clamp, racingLine } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

export type GuidePoint = { point: Point; station: number; color: string };

export function drivingGuide(track: CircuitTrack, station: number, vehicle: VehicleSnapshot): GuidePoint[] {
  const line = racingLine(track);
  const speed = Math.hypot(vehicle.forward, vehicle.lateral);
  const grip = clamp((vehicle.tyres?.grip ?? 1) * (vehicle.terrain?.grip ?? 1) * (1 - 0.42 * (vehicle.damage?.suspension ?? 0)), 0.2, 1);
  const length = clamp(42 + 1.3 * speed, 45, 148);
  return Array.from({ length: 28 }, (_, i) => {
    const distance = i * length / 27;
    const s = station + distance;
    const target = line.speed(s + 5 + 0.17 * speed, grip);
    const approach = Math.sqrt(Math.max(0, speed ** 2 + 2 * distance * (vehicle.throttle * 1.5 - vehicle.brake * 9) * grip));
    const difference = approach - target;
    const color = difference > 3.0 ? '#ff6057' : difference > -1.2 ? '#ffbf63' : '#66e5ad';
    return { point: line.sample(s), station: s, color };
  });
}

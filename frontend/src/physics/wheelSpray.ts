import type { VehicleSnapshot } from './wasmTypes';

export function sprayStrength(frame: VehicleSnapshot) {
  const water = Math.max(0, (frame.tyres?.water ?? 0) - 0.025);
  const speed = Math.max(0, Math.abs(frame.forward) - 4);
  const tread = (frame.tyres?.compound ?? 0) >= 3 ? 1.22 : 1;
  return Math.min(1, water * 3 * (speed / (speed + 28)) ** 1.35 * tread);
}

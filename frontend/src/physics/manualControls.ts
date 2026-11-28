import type { DriverInput, VehicleSnapshot } from './wasmTypes';

export function manualControls(state: VehicleSnapshot, keys: ReadonlySet<string>): DriverInput {
  const speed = Math.hypot(state.forward, state.lateral);
  const grip = Math.min(1, state.tyres?.grip ?? 1);
  const wheelbase = state.frontAxle + state.rearAxle;
  const slowCorner = Math.min(1, Math.max(0, (30 - speed) / 14));
  const turnDemand = 11.5 + 8.5 * slowCorner;
  const limit = Math.min(0.42, Math.atan(turnDemand * grip * (wheelbase + 0.00050 * speed ** 2) / Math.max(1, speed ** 2)));
  const direction = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'));
  const target = direction * limit;
  const steering = state.steering + Math.max(-0.045, Math.min(0.045, target - state.steering));
  const reverse = keys.has('KeyR');
  const brake = keys.has('ArrowDown') || (reverse && state.forward > 0.4);
  const cornering = Math.min(1, Math.max(Math.abs(state.yawRate * speed) / (13 * grip),
    Math.abs(state.lateral) / (0.16 * Math.max(4, Math.abs(state.forward)))));
  const throttle = !brake && keys.has('ArrowUp') ? Math.max(0.23, grip * (1 - 0.62 * cornering)) : 0;
  return {
    throttle: brake ? 0 : reverse ? -0.35 : Math.max(0, Math.min(throttle, state.throttle + 0.09)),
    brake: brake ? Math.min(1 - 0.42 * cornering, state.brake + 0.14) : 0,
    steering,
  };
}

import type { DriverInput, VehicleSnapshot } from './wasmTypes';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function manualControls(state: VehicleSnapshot, keys: ReadonlySet<string>): DriverInput {
  const speed = Math.hypot(state.forward, state.lateral);
  const grip = Math.min(1, state.tyres?.grip ?? 1) * (state.terrain?.grip ?? 1);
  const wheelbase = state.frontAxle + state.rearAxle;
  const slowCorner = clamp((30 - speed) / 14, 0, 1);
  const fastCorner = clamp((speed - 26) / 42, 0, 1);
  const turnDemand = (11.5 + 9.5 * slowCorner + 8 * fastCorner) * grip;
  const wheelAngle = Math.atan(turnDemand * (wheelbase + 0.00050 * speed ** 2) / Math.max(1, speed ** 2));
  const direction = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'));
  const yawCorrection = 0.032 * fastCorner * (direction * turnDemand / Math.max(4, speed) - state.yawRate);
  const target = clamp(direction * wheelAngle + yawCorrection, -0.42, 0.42);
  const sensitivity = direction === 0 ? 0.56 - 0.24 * fastCorner : 0.23 + 0.43 * slowCorner + 0.05 * fastCorner;
  const steering = state.steering + clamp((target - state.steering) * sensitivity, -0.050, 0.050);
  const reverse = keys.has('KeyR');
  const brake = keys.has('ArrowDown') || (reverse && state.forward > 0.4);
  const accelerating = keys.has('ArrowUp') && !reverse;
  const load = 798 * 9.80665 + state.downforce;
  const capacity = 1.65 * grip * load;
  const lateral = 798 * Math.max(Math.abs(state.yawRate * speed), Math.abs(state.accelerationY));
  const cornering = clamp(lateral / capacity, 0, 1);
  const drift = clamp(Math.abs(state.lateral) / (0.16 * Math.max(4, Math.abs(state.forward))), 0, 1);
  const throttle = !brake && accelerating ? Math.max(0.20, grip * (1 - 0.62 * Math.max(cornering, drift))) : 0;
  const lateralReserve = direction === 0 ? cornering : Math.max(0.35, cornering);
  const availableBrake = Math.sqrt(1 - Math.min(0.94, lateralReserve) ** 2);
  const pressure = brake ? Math.min(1, 0.96 * capacity * availableBrake / 30000) : 0;
  const nextBrake = !brake && (accelerating || reverse) ? 0
    : state.brake + clamp(pressure - state.brake, -0.19, 0.105);
  return {
    throttle: brake ? 0 : reverse ? -0.35 : Math.max(0, Math.min(throttle, state.throttle + 0.09)),
    brake: nextBrake,
    steering,
  };
}

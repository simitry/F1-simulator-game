import type { DriverInput, VehicleSnapshot } from './wasmTypes';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function manualControls(state: VehicleSnapshot, keys: ReadonlySet<string>, pad?: Pick<Gamepad, 'axes' | 'buttons'>): DriverInput {
  const speed = Math.hypot(state.forward, state.lateral);
  const grip = Math.min(1, state.tyres?.grip ?? 1) * (state.terrain?.grip ?? 1);
  const wheelbase = state.frontAxle + state.rearAxle;
  const load = 798 * 9.80665 + state.downforce;
  const capacity = 1.65 * grip * load;
  const slowCorner = clamp((30 - speed) / 14, 0, 1);
  const middleSpeed = clamp((speed - 23) / 13, 0, 1);
  const fastCorner = clamp((speed - 26) / 42, 0, 1);
  const topSpeed = clamp((speed - 62) / 17, 0, 1);
  const slowDemand = (11.5 + 9.5 * slowCorner + 4.1 * middleSpeed) * grip;
  const fastDemand = (0.85 - 0.07 * topSpeed) * capacity / 798;
  const turnDemand = slowDemand + fastCorner * (fastDemand - slowDemand);
  const wheelAngle = Math.atan(turnDemand * (wheelbase + 0.00050 * speed ** 2) / Math.max(1, speed ** 2));
  const stick = -(pad?.axes[0] ?? 0);
  const analog = Math.sign(stick) * clamp((Math.abs(stick) - 0.075) / 0.925, 0, 1);
  const direction = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight')) || analog;
  const yawCorrection = (0.040 - 0.008 * topSpeed) * fastCorner * (direction * turnDemand / Math.max(4, speed) - state.yawRate);
  const slowStability = clamp((speed - 14) / 9, 0, 1) * (1 - fastCorner);
  const yawLimit = direction === 0 ? 0 : 0.79 * capacity / (798 * Math.max(4, speed));
  const excessYaw = state.yawRate - clamp(state.yawRate, -yawLimit, yawLimit);
  const sideslip = Math.atan2(state.lateral, Math.max(4, state.forward));
  const excessSlip = sideslip - clamp(sideslip, -0.035, 0.035);
  const stabilization = (0.20 * fastCorner + 0.18 * slowStability) * excessSlip - 0.10 * slowStability * excessYaw;
  const target = clamp(direction * wheelAngle + yawCorrection + stabilization, -0.42, 0.42);
  const sensitivity = direction === 0 ? 0.56 - 0.24 * fastCorner : 0.39 + 0.31 * slowCorner - 0.075 * fastCorner;
  const maxChange = 0.064 - 0.014 * fastCorner;
  const steering = state.steering + clamp((target - state.steering) * sensitivity, -maxChange, maxChange);
  const reverse = keys.has('KeyR') || Boolean(pad?.buttons[1]?.pressed);
  const braking = keys.has('ArrowDown') || (reverse && state.forward > 0.4) ? 1 : pad?.buttons[6]?.value ?? 0;
  const brake = braking > 0.04;
  const demand = reverse ? 0 : keys.has('ArrowUp') ? 1 : pad?.buttons[7]?.value ?? 0;
  const accelerating = demand > 0.04;
  const lateral = 798 * Math.max(Math.abs(state.yawRate * speed), Math.abs(state.accelerationY));
  const cornering = clamp(lateral / capacity, 0, 1);
  const drift = clamp(Math.abs(state.lateral) / (0.16 * Math.max(4, Math.abs(state.forward))), 0, 1);
  const throttle = !brake && accelerating ? demand * Math.max(0.20, grip * (1 - 0.62 * Math.max(cornering, drift))) : 0;
  const lateralReserve = direction === 0 ? cornering : Math.max(0.35, cornering);
  const availableBrake = Math.sqrt(1 - Math.min(0.94, lateralReserve) ** 2);
  const hardStop = direction === 0 ? clamp((speed - 45) / 32, 0, 1) * grip : 0;
  const pressure = brake ? braking * Math.min(1, (0.96 + 0.04 * hardStop) * capacity * availableBrake / 30000) : 0;
  const nextBrake = !brake && (accelerating || reverse) ? 0
    : state.brake + clamp(pressure - state.brake, -0.19, 0.105 + 0.09 * hardStop);
  return {
    throttle: brake ? 0 : reverse ? -0.35 : Math.max(0, Math.min(throttle, state.throttle + 0.09)),
    brake: nextBrake,
    steering,
  };
}

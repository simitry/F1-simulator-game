export const WHEEL_RADIUS_M = 0.345;

const ratios = [15.5, 11.6, 9.1, 7.4, 6.3, 5.5, 4.9, 4.4];

export function estimatedTransmission(forward: number, throttle = 0) {
  const idle = 3100 + 1050 * throttle * Math.max(0, 1 - forward / 12);
  if (forward < 0.12) return { gear: 'N', rpm: idle };
  const wheelRpm = forward * 60 / (2 * Math.PI * WHEEL_RADIUS_M);
  const gear = ratios.findIndex((ratio) => ratio * wheelRpm <= 11100);
  const index = gear === -1 ? ratios.length - 1 : gear;
  const rpm = Math.min(12000, Math.max(idle, ratios[index] * wheelRpm));
  return { gear: String(index + 1), rpm };
}

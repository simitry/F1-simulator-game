export const WHEEL_RADIUS_M = 0.345;

const ratios = [15.5, 11.6, 9.1, 7.4, 6.3, 5.5, 4.9, 4.4];

export function estimatedTransmission(forward: number) {
  if (forward < 0.12) return { gear: 'N', rpm: 3100 };
  const wheelRpm = forward * 60 / (2 * Math.PI * WHEEL_RADIUS_M);
  const gear = ratios.findIndex((ratio) => ratio * wheelRpm <= 11100);
  const index = gear === -1 ? ratios.length - 1 : gear;
  const rpm = Math.max(3100, Math.round(ratios[index] * wheelRpm / 100) * 100);
  return { gear: String(index + 1), rpm };
}

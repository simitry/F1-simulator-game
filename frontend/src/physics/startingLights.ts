export type StartSignal = { lights: number; green: boolean; reaction?: number };

export const holdForStart = { throttle: 0, brake: 1, steering: 0 };

export function startingTime(length: number) {
  return Math.round((3.65 + (Math.round(length) % 13) * 0.035) * 60) / 60;
}

export function startSignal(time: number, greenAt: number, reaction?: number): StartSignal | undefined {
  if (greenAt <= 0 || time >= greenAt + 1.4) return reaction === undefined ? undefined : { lights: 0, green: false, reaction };
  return time >= greenAt ? { lights: 0, green: true, reaction }
    : { lights: Math.min(5, 1 + Math.floor(time / 0.60)), green: false };
}

import type { CircuitTrack } from '../circuitMap';
import { clamp, gridPose, ReferenceDriver } from './referenceDriver';
import { WasmEngine } from './wasmEngine';
import { experimentVehicle, type SandboxSetup } from './sandboxConfig';
import type { WeatherSession } from './weatherSession';
import type { DriverInput } from './wasmTypes';

const START = 386;
const OBSTACLE = 542;
const EXIT = 578;
const STOP = { throttle: 0, brake: 1, steering: 0 };

export type PerceptionStatus = 'approach' | 'braking' | 'passing' | 'clear' | 'contact' | 'stopped';

export interface PerceptionReading {
  status: PerceptionStatus;
  detected?: { time: number; distance: number; ttc?: number };
  wall?: number;
  visible?: number;
  brakePeak: number;
  side?: 'left' | 'right';
}

export class JeddahExercise {
  private readonly driver: ReferenceDriver;
  private lane = 0;
  private reading: PerceptionReading = { status: 'approach', brakePeak: 0 };
  private frame;
  private parked;

  private constructor(track: CircuitTrack, private readonly car: WasmEngine, private readonly obstacle: WasmEngine,
    private readonly setup?: SandboxSetup) {
    this.driver = new ReferenceDriver(track, undefined, (setup?.station ?? START) - (track.start_line ?? track.control_line).s_m,
      setup ? 60 / setup.decisionHz : undefined);
    this.frame = car.snapshot();
    this.parked = obstacle.snapshot();
  }

  static async create(track: CircuitTrack, setup?: SandboxSetup, manual = false) {
    const start = (track.start_line ?? track.control_line).s_m;
    const station = manual ? start - 85 : setup?.station ?? START;
    const parkedAt = manual ? start - 8 : setup?.obstacle ?? OBSTACLE;
    const layout = manual ? 'runoff' : 'walls';
    const car = await WasmEngine.create(gridPose(track, station - start, setup?.lane ?? 0), track,
      setup && experimentVehicle(setup, station), layout);
    let obstacle: WasmEngine | undefined;
    try {
      obstacle = await WasmEngine.create(gridPose(track, parkedAt - start, manual ? 0 : -1.15), track,
        setup && experimentVehicle(setup, parkedAt, true), layout);
      return new JeddahExercise(track, car, obstacle, setup);
    } catch (error) {
      obstacle?.dispose();
      car.dispose();
      throw error;
    }
  }

  get view() {
    return { frame: this.frame, parked: this.parked, guide: this.driver.telemetry, perception: this.reading };
  }

  get finished() {
    return ['clear', 'contact', 'stopped'].includes(this.reading.status);
  }

  dispose() {
    this.car.dispose();
    this.obstacle.dispose();
  }

  prepareWeather(weather: WeatherSession) {
    weather.prepare([this.car, this.obstacle], [this.setup?.station ?? START, this.setup?.obstacle ?? OBSTACLE]);
    this.frame = this.car.snapshot();
    this.parked = this.obstacle.snapshot();
  }

  stepCars(input: DriverInput) {
    WasmEngine.stepGroup([this.car, this.obstacle], [input, STOP]);
    this.frame = this.car.snapshot();
    this.parked = this.obstacle.snapshot();
  }

  step(weather?: WeatherSession) {
    if (this.finished) return;
    const { frame } = this;
    const fore = frame.rays.slice(0, 5).filter((ray) => ray.opponent === 1);
    const nearest = fore.reduce<typeof fore[number] | undefined>((best, next) => !best || next.distance < best.distance ? next : best, undefined);
    const wall = frame.rays[0];
    const next = { ...this.reading, visible: nearest?.distance };
    if (wall.hit && wall.opponent === undefined && !next.detected) next.wall = Math.min(next.wall ?? Infinity, wall.distance);
    if (nearest && !next.detected) {
      const closing = frame.forward * Math.cos(nearest.angle);
      next.detected = { time: frame.time, distance: nearest.distance, ttc: closing > 0.5 ? nearest.distance / closing : undefined };
      next.status = 'braking';
    }
    const slow = nearest ? Math.sqrt(2.2 * Math.max(0, nearest.distance - 4.3)) : 7;
    if (next.detected && !next.side && frame.forward <= 8.5) {
      const left = frame.rays[5].distance;
      const right = frame.rays[6].distance;
      const side = (nearest?.angle ?? 0) > 0.01 || left < 3.6 ? 'right' : 'left';
      if ((side === 'left' ? left : right) > 3.6) {
        next.side = side;
        next.status = 'passing';
      }
    }
    const laneTarget = next.side ? next.side === 'left' ? 2.35 : -2.35 : 0;
    this.lane += clamp(laneTarget - this.lane, -0.034, 0.034);
    const crossing = next.side && Math.abs(this.driver.telemetry.lateralError - this.lane) < 0.65 && Math.abs(this.lane) > 1.6;
    const limit = !next.detected ? 23 : crossing ? 7 : Math.min(Math.max(next.side ? 2.4 : 0, slow), 6.8);
    const input = this.driver.drive(frame, { lane: this.lane, pace: 0.90, limit, centerline: true });
    weather?.step([this.car, this.obstacle], [frame, this.parked]);
    this.stepCars(input);
    if (next.detected) next.brakePeak = Math.max(next.brakePeak, this.frame.brake);
    if (this.frame.contact) next.status = 'contact';
    else if (next.side && (this.setup
      ? (this.driver.telemetry.raceDistance ?? 0) > this.setup.obstacle + 28
      : this.driver.telemetry.station > EXIT)) next.status = 'clear';
    else if (this.frame.time >= (this.setup?.duration ?? 45) || this.driver.telemetry.status === 'blocked') next.status = 'stopped';
    this.reading = next;
  }
}

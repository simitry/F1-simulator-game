import type { CircuitTrack } from '../circuitMap';
import type { DriverCode } from './neuralRoute';
import { gridLane, raceGrid, raceTargets, type DriverTarget, type RaceAction } from './raceTactics';
import { gridPose, ReferenceDriver, type ReferenceTelemetry } from './referenceDriver';
import { WasmEngine } from './wasmEngine';
import type { VehicleSnapshot } from './wasmTypes';
import type { WeatherSession } from './weatherSession';

export interface RaceEntry {
  code: DriverCode;
  color: string;
  frame: VehicleSnapshot;
  guide: ReferenceTelemetry;
  action: RaceAction;
  rank: number;
  gap: number;
  finish?: number;
}

export interface RaceView {
  entries: RaceEntry[];
  selected: DriverCode;
  overtakes: number;
  finished: boolean;
}

export class RaceSession {
  readonly track: CircuitTrack;
  private readonly cars: WasmEngine[];
  private readonly drivers: ReferenceDriver[];
  private readonly passes = new Map<number, number>();
  private frames: VehicleSnapshot[];
  private targets: DriverTarget[];
  private finishes: (number | undefined)[] = Array(4).fill(undefined);
  private overtakes = 0;
  private followed = 0;

  private constructor(track: CircuitTrack, cars: WasmEngine[], drivers: ReferenceDriver[]) {
    this.track = track;
    this.cars = cars;
    this.drivers = drivers;
    this.frames = cars.map((car) => car.snapshot());
    this.targets = raceGrid.map(({ side, pace }) => ({ side, pace, lane: side * gridLane(track), limit: Infinity, action: 'Libre' }));
  }

  static async create(track: CircuitTrack) {
    const { loadNeuralRoute } = await import('./neuralInference');
    const cars: WasmEngine[] = [];
    const drivers: ReferenceDriver[] = [];
    try {
      for (const driver of raceGrid) {
        const model = await loadNeuralRoute(track, driver.code);
        const pose = gridPose(track, driver.distance, driver.side * gridLane(track));
        cars.push(await WasmEngine.create(pose, track.geometry));
        drivers.push(new ReferenceDriver(track, model, driver.distance));
      }
      return new RaceSession(track, cars, drivers);
    } catch (error) {
      cars.forEach((car) => car.dispose());
      throw error;
    }
  }

  dispose() {
    this.cars.forEach((car) => car.dispose());
  }

  get finished() {
    return this.finishes.every((time) => time !== undefined);
  }

  get focus() {
    return { frame: this.frames[this.followed], guide: this.drivers[this.followed].telemetry };
  }

  select(code: DriverCode) {
    this.followed = raceGrid.findIndex((driver) => driver.code === code);
  }

  private distance(index: number) {
    return this.drivers[index].telemetry.raceDistance ?? raceGrid[index].distance;
  }

  prepareWeather(weather: WeatherSession) {
    weather.prepare(this.cars);
  }

  step(weather?: WeatherSession | null) {
    if (this.frames[0].tick % 3 === 0) {
      this.targets = raceTargets(this.track, this.frames.map((frame, i) => ({ frame, guide: this.drivers[i].telemetry })), this.targets);
    }
    const commands = this.drivers.map((driver, i) => {
      const action = driver.drive(this.frames[i], this.targets[i]);
      if (this.finishes[i] === undefined && driver.telemetry.laps) this.finishes[i] = driver.telemetry.lastLap;
      return action;
    });
    weather?.step(this.cars, this.frames);
    WasmEngine.stepRace(this.cars, commands);
    this.frames = this.cars.map((car) => car.snapshot());
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const key = i * 4 + j;
        const first = this.distance(i);
        const second = this.distance(j);
        const delta = first - second;
        if (Math.abs(delta) < 1.5) continue;
        const old = this.passes.get(key);
        const sign = Math.sign(delta);
        if (old !== undefined && old !== sign && Math.min(first, second) >= 0
          && this.finishes[i] === undefined && this.finishes[j] === undefined) this.overtakes++;
        this.passes.set(key, sign);
      }
    }
  }

  view(): RaceView {
    const order = this.frames.map((_, index) => index);
    order.sort((a, b) => {
      const finalA = this.finishes[a];
      const finalB = this.finishes[b];
      if (finalA !== undefined || finalB !== undefined) return (finalA ?? Infinity) - (finalB ?? Infinity);
      return this.distance(b) - this.distance(a) || a - b;
    });
    const leader = this.distance(order[0]);
    return {
      entries: order.map((index, rank) => ({
        code: raceGrid[index].code, color: raceGrid[index].color,
        frame: this.frames[index], guide: this.drivers[index].telemetry, action: this.targets[index].action,
        rank: rank + 1, gap: Math.max(0, leader - this.distance(index)), finish: this.finishes[index],
      })),
      selected: raceGrid[this.followed].code, overtakes: this.overtakes, finished: this.finished,
    };
  }
}

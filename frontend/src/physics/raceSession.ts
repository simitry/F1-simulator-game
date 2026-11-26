import type { CircuitTrack } from '../circuitMap';
import type { DriverCode } from './neuralRoute';
import { gridLane, raceGrid, raceTargets, type DriverTarget, type RaceAction } from './raceTactics';
import { gridPose, ReferenceDriver, wrap, type ReferenceTelemetry } from './referenceDriver';
import { PitLane } from './pitLane';
import { StrategyAgent, type StrategyDecision } from './strategyAgent';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';
import type { WeatherSession } from './weatherSession';

export type PitStatus = 'Entrée prévue' | 'Voie des stands' | 'Changement de pneus' | 'Sortie des stands';

interface PitVisit {
  compound: number;
  status: PitStatus;
  along: number;
  segment?: number;
  serviceUntil?: number;
  started: number;
  lastMoving: number;
}

export interface PitEvent {
  time: number;
  code: DriverCode;
  status: PitStatus | 'Piste rejointe';
  compound: number;
}

export interface RaceEntry {
  code: DriverCode;
  color: string;
  frame: VehicleSnapshot;
  guide: ReferenceTelemetry;
  action: RaceAction;
  rank: number;
  gap: number;
  finish?: number;
  retired?: boolean;
  pit?: PitStatus;
  stops: number;
  strategy?: StrategyDecision;
}

export interface RaceView {
  entries: RaceEntry[];
  selected: DriverCode;
  overtakes: number;
  finished: boolean;
  laps: number;
  events: readonly PitEvent[];
}

export class RaceSession {
  readonly track: CircuitTrack;
  private readonly cars: WasmEngine[];
  private readonly drivers: ReferenceDriver[];
  private readonly passes = new Map<number, number>();
  private frames: VehicleSnapshot[];
  private targets: DriverTarget[];
  private finishes: (number | undefined)[] = Array(4).fill(undefined);
  private readonly retirements = new Set<number>();
  private readonly agents = raceGrid.map(() => new StrategyAgent());
  private readonly choices: (StrategyDecision | undefined)[] = raceGrid.map(() => undefined);
  private readonly visits: (PitVisit | undefined)[] = raceGrid.map(() => undefined);
  private readonly stops = raceGrid.map(() => 0);
  private readonly lastStop = raceGrid.map(() => -Infinity);
  private readonly lastMoving = raceGrid.map(() => 0);
  private readonly pit: PitLane;
  private events: PitEvent[] = [];
  private overtakes = 0;
  private followed = 0;

  private constructor(track: CircuitTrack, cars: WasmEngine[], drivers: ReferenceDriver[], private readonly laps: number) {
    this.track = track;
    this.cars = cars;
    this.drivers = drivers;
    this.pit = new PitLane(track);
    this.frames = cars.map((car) => car.snapshot());
    this.targets = raceGrid.map(({ side, pace }) => ({ side, pace, lane: side * gridLane(track), limit: Infinity, action: 'Libre' }));
  }

  static async create(track: CircuitTrack, laps: number) {
    const { loadNeuralRoute } = await import('./neuralInference');
    const cars: WasmEngine[] = [];
    const drivers: ReferenceDriver[] = [];
    try {
      for (const driver of raceGrid) {
        const model = await loadNeuralRoute(track, driver.code);
        const pose = gridPose(track, driver.distance, driver.side * gridLane(track));
        cars.push(await WasmEngine.create(pose, track));
        drivers.push(new ReferenceDriver(track, model, driver.distance));
      }
      return new RaceSession(track, cars, drivers, laps);
    } catch (error) {
      cars.forEach((car) => car.dispose());
      throw error;
    }
  }

  dispose() {
    this.cars.forEach((car) => car.dispose());
  }

  get finished() {
    return this.finishes.every((time, index) => time !== undefined || this.retirements.has(index));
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

  private log(index: number, status: PitEvent['status'], compound: number) {
    this.events = [...this.events.slice(-39), { time: this.frames[index].time, code: raceGrid[index].code, status, compound }];
  }

  private distanceToEntry(index: number) {
    return wrap(this.pit.entry - this.drivers[index].telemetry.station, this.track.length_m);
  }

  private updateStrategy(weather: WeatherSession) {
    const forecast = weather.snapshot();
    for (const [i, frame] of this.frames.entries()) {
      const tyres = frame.tyres;
      if (!tyres || this.visits[i] || this.finishes[i] !== undefined || this.retirements.has(i)) continue;
      const distance = this.distance(i);
      const nextEntry = this.distanceToEntry(i);
      const traffic = this.frames.filter((other, id) => id !== i && this.finishes[id] === undefined
        && !this.retirements.has(id) && Math.hypot(other.x - frame.x, other.y - frame.y) < 55).length;
      const decision = this.agents[i].evaluate({ time: frame.time, weather: forecast, water: tyres.water, wear: tyres.wear,
        slip: tyres.slip, nextEntry: nextEntry / this.track.length_m,
        remaining: Math.max(0, this.laps - Math.max(0, distance) / this.track.length_m),
        lapEstimate: Math.min(this.drivers[i].telemetry.bestLap ?? Infinity, this.track.length_m / 23),
        pitLoss: this.pit.pitLoss, trafficLoss: 1.6 * traffic,
        preview: (water, speed) => this.cars[i].previewGrip(water, speed),
      });
      this.choices[i] = decision;
      if (decision.choice.compound !== undefined && nextEntry < 185 && nextEntry > 20
        && distance - this.lastStop[i] > 0.75 * this.track.length_m) {
        const compound = decision.choice.compound;
        this.visits[i] = { compound, status: 'Entrée prévue', along: 0, started: frame.time, lastMoving: frame.time };
        this.log(i, 'Entrée prévue', compound);
      }
    }
  }

  private drivePit(index: number, visit: PitVisit): DriverInput | undefined {
    const frame = this.frames[index];
    const machine = this.cars[index];
    if (visit.status === 'Entrée prévue') {
      const remaining = this.distanceToEntry(index);
      if (remaining > 3 && remaining < 200) {
        return this.drivers[index].drive(frame, { ...this.targets[index], lane: 0,
          limit: Math.min(this.targets[index].limit, Math.sqrt(17 ** 2 + 2 * 3.2 * remaining)) });
      }
      if (remaining > this.track.length_m - 20 || remaining <= 3) {
        machine.loadTrack(this.pit, true);
        visit.status = 'Voie des stands';
        this.log(index, visit.status, visit.compound);
      } else {
        this.visits[index] = undefined;
        return undefined;
      }
    }
    const location = this.pit.locate(frame, visit.segment);
    visit.along = location.along;
    visit.segment = location.segment;
    const box = this.pit.box(index);
    const speed = Math.hypot(frame.forward, frame.lateral);
    if (speed > 0.6) visit.lastMoving = frame.time;
    if (visit.status === 'Voie des stands' && Math.abs(box - visit.along) < 2.2 && speed < 0.55) {
      visit.status = 'Changement de pneus';
      visit.serviceUntil = frame.tick + 168;
      this.log(index, visit.status, visit.compound);
    }
    if (visit.status === 'Changement de pneus' && visit.serviceUntil !== undefined && frame.tick >= visit.serviceUntil) {
      machine.setTyres(visit.compound);
      visit.status = 'Sortie des stands';
      this.stops[index]++;
      this.lastStop[index] = this.distance(index);
      this.log(index, visit.status, visit.compound);
    }
    if (visit.status === 'Sortie des stands' && this.pit.released(visit.along)) {
      machine.loadTrack(this.track.geometry);
      this.visits[index] = undefined;
      this.log(index, 'Piste rejointe', visit.compound);
      return undefined;
    }
    let queue = Infinity;
    for (const [otherIndex, other] of this.visits.entries()) {
      if (!other || otherIndex === index || other.segment === undefined || this.retirements.has(otherIndex)) continue;
      const gap = other.along - visit.along;
      if (gap > 0 && gap < 40) queue = Math.min(queue, Math.max(0, this.frames[otherIndex].forward + 0.56 * (gap - 8)));
    }
    const command = this.pit.command(frame, location, visit.status === 'Voie des stands' ? box : Infinity, queue);
    const servicing = visit.status === 'Changement de pneus';
    this.drivers[index].observePit(frame, this.pit.station(visit.along), command.target, location.point, servicing ? 0 : command.targetSpeed);
    if (frame.time - visit.lastMoving > 24 || frame.time - visit.started > 180) this.retirements.add(index);
    return servicing ? { throttle: 0, brake: 1, steering: 0 } : command.input;
  }

  step(weather?: WeatherSession | null) {
    if (weather && this.frames[0].tick % 60 === 0) this.updateStrategy(weather);
    if (this.frames[0].tick % 3 === 0) {
      this.targets = raceTargets(this.track, this.frames.map((frame, i) => ({ frame, guide: this.drivers[i].telemetry })), this.targets);
    }
    const commands = this.drivers.map((driver, i) => {
      if (this.retirements.has(i)) return { throttle: 0, brake: 1, steering: 0 };
      const frame = this.frames[i];
      const visit = this.visits[i];
      const pitCommand = visit ? this.drivePit(i, visit) : undefined;
      const target = this.targets[i];
      const choice = this.choices[i]?.choice.action;
      const pace = target.pace * (choice === 'manage' ? 0.965 : choice === 'push' ? 1.015 : 1);
      const action = pitCommand ?? driver.drive(frame, { ...target, pace });
      if (this.finishes[i] === undefined && driver.telemetry.laps >= this.laps) this.finishes[i] = driver.completedTime;
      if (visit || Math.hypot(frame.forward, frame.lateral) > 0.6) this.lastMoving[i] = frame.time;
      if (!pitCommand && this.finishes[i] === undefined
        && (driver.telemetry.status === 'blocked' || frame.time - this.lastMoving[i] > 24)) this.retirements.add(i);
      return action;
    });
    const pitStations = this.visits.map((visit) => visit?.segment === undefined ? undefined : this.pit.station(visit.along));
    this.cars.forEach((car, i) => car.updateRoad(this.frames[i], pitStations[i]));
    weather?.step(this.cars, this.frames, pitStations);
    WasmEngine.stepGroup(this.cars, commands);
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
          && !this.visits[i] && !this.visits[j] && !this.retirements.has(i) && !this.retirements.has(j)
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
      if (this.retirements.has(a) !== this.retirements.has(b)) return Number(this.retirements.has(a)) - Number(this.retirements.has(b));
      return this.distance(b) - this.distance(a) || a - b;
    });
    const leader = Math.min(this.distance(order[0]), this.track.length_m * this.laps);
    return {
      entries: order.map((index, rank) => ({
        code: raceGrid[index].code, color: raceGrid[index].color,
        frame: this.frames[index], guide: this.drivers[index].telemetry, action: this.targets[index].action,
        rank: rank + 1, gap: Math.max(0, leader - this.distance(index)), finish: this.finishes[index],
        retired: this.retirements.has(index), pit: this.visits[index]?.status, stops: this.stops[index], strategy: this.choices[index],
      })),
      selected: raceGrid[this.followed].code, overtakes: this.overtakes, finished: this.finished, laps: this.laps, events: this.events,
    };
  }
}

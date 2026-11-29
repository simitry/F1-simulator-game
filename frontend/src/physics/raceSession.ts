import type { CircuitTrack } from '../circuitMap';
import type { DriverCode } from './neuralRoute';
import { gridLane, raceGrid, raceTargets, type DriverTarget, type GridEntry, type RaceAction } from './raceTactics';
import { clamp, DEFAULT_DECISION_TICKS, gridPose, ReferenceDriver, wrap, type ReferenceTelemetry } from './referenceDriver';
import { PitLane } from './pitLane';
import { StrategyAgent, type StrategyDecision } from './strategyAgent';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSetup, VehicleSnapshot } from './wasmTypes';
import type { WeatherSession } from './weatherSession';
import { experimentVehicle, type SandboxSetup } from './sandboxConfig';

export type PitStatus = 'Entrée prévue' | 'Voie des stands' | 'Changement de pneus' | 'Sortie des stands';

interface PitVisit {
  compound: number;
  repair?: boolean;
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
  repairing?: boolean;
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
  grid: DriverCode[];
  section?: string;
  player?: DriverCode;
  pendingPit?: boolean;
  yellow?: { station: number; source: DriverCode; local: boolean };
}

type Player = { code: DriverCode; setup: VehicleSetup };
const YELLOW_LIMIT = 95 / 3.6;

export class RaceSession {
  readonly track: CircuitTrack;
  private readonly cars: WasmEngine[];
  private readonly drivers: ReferenceDriver[];
  private readonly passes = new Map<number, number>();
  private frames: VehicleSnapshot[];
  private targets: DriverTarget[];
  private readonly finishes: (number | undefined)[];
  private readonly retirements = new Set<number>();
  private readonly agents: StrategyAgent[];
  private readonly choices: (StrategyDecision | undefined)[];
  private readonly visits: (PitVisit | undefined)[];
  private readonly stops: number[];
  private readonly lastStop: number[];
  private readonly lastMoving: number[];
  private readonly pit: PitLane;
  private readonly sectionGoal?: number;
  private events: PitEvent[] = [];
  private overtakes = 0;
  private followed = 0;
  private pending?: { compound: number; repair: boolean };
  private yellow?: { index: number; station: number };

  private constructor(track: CircuitTrack, cars: WasmEngine[], drivers: ReferenceDriver[], private readonly laps: number,
    private readonly grid: readonly GridEntry[], private readonly setup?: SandboxSetup, private readonly player?: Player) {
    this.track = track;
    this.cars = cars;
    this.drivers = drivers;
    this.pit = new PitLane(track);
    if (setup?.circuit === 'silverstone' && track.focusSection) {
      const gate = track.focusSection.end_m + 45;
      this.sectionGoal = gate + (setup.station >= gate ? track.length_m : 0) - (track.start_line ?? track.control_line).s_m;
    }
    this.frames = cars.map((car) => car.snapshot());
    this.targets = grid.map(({ side, pace }) => ({ side, pace, lane: side * gridLane(track), limit: Infinity, action: 'Libre' }));
    this.finishes = grid.map(() => undefined);
    this.agents = grid.map(() => new StrategyAgent());
    this.choices = grid.map(() => undefined);
    this.visits = grid.map(() => undefined);
    this.stops = grid.map(() => 0);
    this.lastStop = grid.map(() => -Infinity);
    this.lastMoving = grid.map(() => 0);
    if (player) this.select(player.code);
  }

  static async create(track: CircuitTrack, laps: number, setup?: SandboxSetup, player?: Player) {
    const { loadNeuralRoute } = await import('./neuralInference');
    const cars: WasmEngine[] = [];
    const drivers: ReferenceDriver[] = [];
    const grid: readonly GridEntry[] = setup?.circuit === 'silverstone' ? [
      { ...raceGrid[0], pace: 0.84 }, { ...raceGrid[3], distance: -13, pace: 0.84 },
    ] : raceGrid;
    const origin = (track.start_line ?? track.control_line).s_m;
    try {
      for (const driver of grid) {
        const model = player?.code === driver.code ? undefined : await loadNeuralRoute(track, driver.code);
        const distance = (setup ? setup.station - origin : 0) + driver.distance;
        const lane = clamp((setup?.lane ?? 0) + driver.side * gridLane(track), -2.9, 2.9);
        const pose = gridPose(track, distance, lane);
        cars.push(await WasmEngine.create(pose, track, setup && experimentVehicle(setup, wrap(origin + distance, track.length_m))));
        if (player?.code === driver.code) cars.at(-1)!.setSetup(player.setup);
        drivers.push(new ReferenceDriver(track, model, distance, setup ? 60 / setup.decisionHz : DEFAULT_DECISION_TICKS));
      }
      return new RaceSession(track, cars, drivers, laps, grid, setup, player);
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

  get playerFrame() { return this.frames[this.grid.findIndex(({ code }) => code === this.player?.code)]; }
  get playerStation() { return this.drivers[this.grid.findIndex(({ code }) => code === this.player?.code)]?.telemetry.station; }

  requestService(compound: number, repair: boolean) {
    const index = this.grid.findIndex(({ code }) => code === this.player?.code);
    if (index < 0 || !Number.isInteger(compound) || compound < 0 || compound > 4 || this.visits[index] || this.finishes[index] !== undefined) return;
    this.pending = { compound, repair };
  }

  select(code: DriverCode) {
    const index = this.grid.findIndex((driver) => driver.code === code);
    if (index >= 0) this.followed = index;
  }

  private distance(index: number) {
    return this.drivers[index].telemetry.raceDistance ?? this.grid[index].distance;
  }

  prepareWeather(weather: WeatherSession) {
    weather.prepare(this.cars, this.drivers.map((driver) => driver.telemetry.station));
    if (this.setup) this.frames = this.cars.map((car) => car.snapshot());
  }

  private log(index: number, status: PitEvent['status'], compound: number) {
    this.events = [...this.events.slice(-39), { time: this.frames[index].time, code: this.grid[index].code, status, compound }];
  }

  private distanceToEntry(index: number) {
    return wrap(this.pit.entry - this.drivers[index].telemetry.station, this.track.length_m);
  }

  private scheduleStop(index: number, compound: number, repair = false) {
    const time = this.frames[index].time;
    this.visits[index] = { compound, repair, status: 'Entrée prévue', along: 0, started: time, lastMoving: time };
    this.log(index, 'Entrée prévue', compound);
  }

  private updateYellow() {
    const index = this.frames.findIndex((frame, i) => frame.time > 4 && frame.time - this.lastMoving[i] > 2.1
      && Math.hypot(frame.forward, frame.lateral) < 0.55 && !this.visits[i] && this.finishes[i] === undefined
      && (frame.terrain?.outside ?? 0) < 0.8 && (frame.collisionCount > 0 || this.distance(i) > 20));
    this.yellow = index < 0 ? undefined : { index, station: this.drivers[index].telemetry.station };
  }

  private yellowDistance(index: number) {
    return this.yellow && this.yellow.index !== index
      ? wrap(this.yellow.station - this.drivers[index].telemetry.station + 45, this.track.length_m) - 45 : Infinity;
  }

  private updateStrategy(weather: WeatherSession) {
    const forecast = weather.snapshot();
    for (const [i, frame] of this.frames.entries()) {
      const tyres = frame.tyres;
      if (!tyres || this.visits[i] || this.finishes[i] !== undefined || this.retirements.has(i)) continue;
      if (this.grid[i].code === this.player?.code) continue;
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
      const repair = (frame.damage?.frontWing ?? 0) > 0.46 && this.laps - distance / this.track.length_m > 0.22;
      const replacement = decision.choice.compound ?? (repair || tyres.wear > 0.76 ? tyres.compound : undefined);
      if (replacement !== undefined && nextEntry < 185 && nextEntry > 20
        && distance - this.lastStop[i] > 0.75 * this.track.length_m) {
        this.scheduleStop(i, replacement, repair);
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
        machine.loadTrack(this.pit, 'pit');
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
      const repair = visit.repair && (frame.damage?.frontWing ?? 0) > 0.01;
      visit.repair = repair;
      visit.serviceUntil = frame.tick + (repair ? 420 : 168);
      this.log(index, visit.status, visit.compound);
    }
    if (visit.status === 'Changement de pneus' && visit.serviceUntil !== undefined && frame.tick >= visit.serviceUntil) {
      machine.setTyres(visit.compound);
      if (visit.repair) machine.repairWing();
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

  step(weather?: WeatherSession | null, playerInput?: DriverInput) {
    if (weather && this.setup?.circuit !== 'silverstone' && this.frames[0].tick % 60 === 0) this.updateStrategy(weather);
    const decisionTicks = this.setup ? 60 / this.setup.decisionHz : DEFAULT_DECISION_TICKS;
    if (this.frames[0].tick % decisionTicks === 0) {
      this.updateYellow();
      this.targets = raceTargets(this.track, this.frames.map((frame, i) => ({ frame, guide: this.drivers[i].telemetry })), this.targets, this.grid);
    }
    const commands = this.drivers.map((driver, i) => {
      if (this.retirements.has(i)) return { throttle: 0, brake: 1, steering: 0 };
      const frame = this.frames[i];
      const human = this.grid[i].code === this.player?.code;
      if (human && !this.visits[i]) {
        driver.observeManual(frame);
        const entry = this.distanceToEntry(i);
        if (this.pending && entry > 38 && entry < 185) {
          this.scheduleStop(i, this.pending.compound, this.pending.repair);
          this.pending = undefined;
        }
      }
      const visit = this.visits[i];
      const pitCommand = visit ? this.drivePit(i, visit) : undefined;
      const target = this.targets[i];
      const choice = this.choices[i]?.choice.action;
      const pace = target.pace * (choice === 'manage' ? 0.965 : choice === 'push' ? 1.015 : 1);
      const ahead = this.yellowDistance(i);
      const yellowLimit = ahead <= 125 ? YELLOW_LIMIT : ahead < 220 ? Math.sqrt(YELLOW_LIMIT ** 2 + 3.2 * (ahead - 125)) : Infinity;
      let caution = { ...target, pace, limit: Math.min(target.limit, yellowLimit) };
      if (ahead >= -4 && ahead < 32 && frame.rays[0].opponent === this.yellow?.index) {
        const left = frame.rays[5].distance, right = frame.rays[6].distance;
        caution = { ...caution, lane: left > right ? 2.5 : -2.5, limit: 4.5 };
      }
      const action = pitCommand ?? (human ? playerInput ?? { throttle: 0, brake: 0, steering: 0 } : driver.drive(frame, caution));
      if (this.finishes[i] === undefined) {
        if (this.sectionGoal === undefined && driver.telemetry.laps >= this.laps) this.finishes[i] = driver.completedTime;
        if (this.sectionGoal !== undefined && this.distance(i) >= this.sectionGoal) this.finishes[i] = frame.time;
      }
      if (visit || Math.hypot(frame.forward, frame.lateral) > 0.6) this.lastMoving[i] = frame.time;
      if (!human && !pitCommand && this.finishes[i] === undefined
        && (driver.telemetry.status === 'blocked' || frame.time - this.lastMoving[i] > 24)) this.retirements.add(i);
      return action;
    });
    const pitStations = this.visits.map((visit) => visit?.segment === undefined ? undefined : this.pit.station(visit.along));
    this.cars.forEach((car, i) => car.updateRoad(this.frames[i], pitStations[i]));
    weather?.step(this.cars, this.frames, pitStations);
    WasmEngine.stepGroup(this.cars, commands);
    this.frames = this.cars.map((car) => car.snapshot());
    for (let i = 0; i < this.grid.length; i++) {
      for (let j = i + 1; j < this.grid.length; j++) {
        const key = i * this.grid.length + j;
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
        code: this.grid[index].code, color: this.grid[index].color,
        frame: this.frames[index], guide: this.drivers[index].telemetry, action: this.targets[index].action,
        rank: rank + 1, gap: Math.max(0, leader - this.distance(index)), finish: this.finishes[index],
        retired: this.retirements.has(index), pit: this.visits[index]?.status, stops: this.stops[index], strategy: this.choices[index],
        repairing: this.visits[index]?.status === 'Changement de pneus' && this.visits[index]?.repair,
      })),
      selected: this.grid[this.followed].code, overtakes: this.overtakes, finished: this.finished, laps: this.laps, events: this.events,
      grid: this.grid.map(({ code }) => code), section: this.setup?.circuit === 'silverstone' ? this.track.focusSection?.label : undefined,
      player: this.player?.code, pendingPit: Boolean(this.pending),
      yellow: this.yellow && { station: this.yellow.station, source: this.grid[this.yellow.index].code, local: this.yellowDistance(this.followed) <= 160 },
    };
  }
}

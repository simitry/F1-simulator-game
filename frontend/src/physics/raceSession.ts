import type { CircuitTrack } from '../circuitMap';
import { driverNames, type DriverCode } from './neuralRoute';
import { driverProfile, type RaceCode } from './roster';
import { fullGrid, gridLane, raceGrid, raceTargets, type DriverTarget, type GridEntry, type RaceAction } from './raceTactics';
import { clamp, DEFAULT_DECISION_TICKS, gridPose, ReferenceDriver, wrap, type ReferenceTelemetry } from './referenceDriver';
import { pitLaneFor, pitLimitKmh, pitLimitMps, pitQueueGap, type PitLane } from './pitLane';
import { mergeSpeedLimit } from './pitMerge';
import { pitNeed, StrategyAgent, type PitReason, type StrategyDecision } from './strategyAgent';
import { teamStrategy } from './teamStrategy';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSetup, VehicleSnapshot } from './wasmTypes';
import type { WeatherSession } from './weatherSession';
import { experimentVehicle, type SandboxSetup } from './sandboxConfig';
import { holdAtBox, stopDuration } from './pitService';
import type { RaceMoment, TvShot } from './raceDirector';

export type PitStatus = 'Entrée prévue' | 'Voie des stands' | 'Changement de pneus' | 'Sortie des stands';

interface PitVisit {
  compound: number;
  repair?: boolean;
  status: PitStatus;
  along: number;
  offset?: number;
  segment?: number;
  leavingBox?: boolean;
  serviceUntil?: number;
  serviceFrom?: number;
  started: number;
  lastMoving: number;
  reason: PitReason;
  entryLap: number;
  doubleStack?: boolean;
  forcedLimiter?: boolean;
  wing?: boolean;
}

export interface PitEvent {
  time: number;
  code: RaceCode;
  status: PitStatus | 'Piste rejointe';
  compound: number;
  reason?: PitReason;
  lap: number;
  doubleStack?: boolean;
}

export interface RaceEntry {
  code: RaceCode;
  color: string;
  frame: VehicleSnapshot;
  guide: ReferenceTelemetry;
  action: RaceAction;
  rank: number;
  gap: number;
  gapTime?: number;
  lapsBehind?: number;
  finish?: number;
  retired?: boolean;
  pit?: PitStatus;
  repairing?: boolean;
  servicingWing?: boolean;
  serviceTime?: number;
  distanceToBox?: number;
  nextCompound?: number;
  controller?: 'ONNX hybride' | 'Règles';
  serviceProgress?: number;
  penalty?: number;
  pitSpeed?: number;
  stops: number;
  strategy?: StrategyDecision;
  pitReason?: PitReason;
  disqualified?: boolean;
}

export interface RaceView {
  entries: RaceEntry[];
  selected: RaceCode;
  overtakes: number;
  finished: boolean;
  laps: number;
  elapsed?: number;
  events: readonly PitEvent[];
  moments?: readonly RaceMoment[];
  tvShot?: TvShot;
  grid: RaceCode[];
  section?: string;
  player?: RaceCode;
  pendingPit?: boolean;
  yellow?: { station: number; source: RaceCode; local: boolean };
  start?: { lights: number; green: boolean; reaction?: number };
  penalties?: readonly RacePenalty[];
  pitLimiter?: boolean;
  autoStrategy?: boolean;
}

export type RacePenalty = { time: number; code: RaceCode; reason: 'Départ anticipé' | 'Excès de vitesse aux stands'; seconds: number; speed?: number };

type Player = { code: RaceCode; setup: VehicleSetup };
const YELLOW_LIMIT = 95 / 3.6;
const HOLD = { throttle: 0, brake: 1, steering: 0 };
const TIMING_SPACING = 50;
const SHARED_BOX_WAIT_GAP = 6.8;

function repairableDamage({ damage }: VehicleSnapshot) {
  return damage ? Math.max(damage.frontWing, damage.suspension, damage.powertrain) : 0;
}

export class RaceSession {
  readonly track: CircuitTrack;
  private readonly cars: WasmEngine[];
  private readonly drivers: ReferenceDriver[];
  private readonly passes = new Map<number, number>();
  private frames: VehicleSnapshot[];
  private targets: DriverTarget[];
  private readonly finishes: (number | undefined)[];
  private readonly retirements = new Set<number>();
  private readonly disqualifications = new Set<number>();
  private readonly agents: StrategyAgent[];
  private readonly teammates: number[];
  private readonly choices: (StrategyDecision | undefined)[];
  private readonly visits: (PitVisit | undefined)[];
  private readonly stops: number[];
  private readonly timing: { distance: number; time: number; crossings: number[] }[];
  private readonly lastMoving: number[];
  private readonly pit: PitLane;
  private readonly sectionGoal?: number;
  private events: PitEvent[] = [];
  private moments: RaceMoment[] = [];
  private readonly contactTicks = new Map<number, number>();
  private overtakes = 0;
  private followed = 0;
  private pending?: { compound: number; repair: boolean };
  private yellow?: { index: number; station: number };
  private readonly greenAt: number;
  private readonly gridPoses: { x: number; y: number }[];
  private readonly penaltyTimes: number[];
  private readonly pitSpeed: (number | undefined)[];
  private readonly speeding: { ticks: number; penalized: boolean }[];
  private penalties: RacePenalty[] = [];
  private jumped = false;
  private reaction?: number;
  private pitLimiter = true;
  private autoStrategy = true;

  private constructor(track: CircuitTrack, cars: WasmEngine[], drivers: ReferenceDriver[], private readonly laps: number,
    private readonly grid: readonly GridEntry[], strategySeed: number, private readonly setup?: SandboxSetup,
    private readonly player?: Player) {
    this.track = track;
    this.cars = cars;
    this.drivers = drivers;
    this.pit = pitLaneFor(track);
    if (setup?.circuit === 'silverstone' && track.focusSection) {
      const gate = track.focusSection.end_m + 45;
      this.sectionGoal = gate + (setup.station >= gate ? track.length_m : 0) - (track.start_line ?? track.control_line).s_m;
    }
    this.frames = cars.map((car) => car.snapshot());
    this.gridPoses = this.frames.map(({ x, y }) => ({ x, y }));
    this.greenAt = setup ? 0 : Math.round((3.65 + (Math.round(track.length_m) % 13) * 0.035) * 60) / 60;
    drivers.forEach((driver) => driver.setTimingStart(this.greenAt));
    this.timing = grid.map(({ distance }) => ({ distance, time: this.greenAt, crossings: [] }));
    this.penaltyTimes = grid.map(() => 0);
    this.pitSpeed = grid.map(() => undefined);
    this.speeding = grid.map(() => ({ ticks: 0, penalized: false }));
    this.targets = grid.map(({ side, pace }) => ({ side, pace, lane: side * gridLane(track), limit: Infinity, action: 'Libre' }));
    this.finishes = grid.map(() => undefined);
    const teams = grid.map(({ code }) => driverProfile(code).team);
    this.teammates = teams.map((team, index) => teams.findIndex((other, i) => i !== index && other === team));
    this.agents = grid.map(({ code }, index) => new StrategyAgent(setup ? undefined
      : teamStrategy(code, laps, strategySeed, grid[this.teammates[index]]?.code)));
    this.choices = grid.map(() => undefined);
    this.visits = grid.map(() => undefined);
    this.stops = grid.map(() => 0);
    this.lastMoving = grid.map(() => 0);
    if (player) this.select(player.code);
  }

  static async create(track: CircuitTrack, laps: number, setup?: SandboxSetup, player?: Player, completeGrid = false, strategySeed = 2024) {
    const { loadNeuralRoute } = await import('./neuralInference');
    const history = completeGrid ? await import('./qualifyingGhost') : undefined;
    const cars: WasmEngine[] = [];
    const drivers: ReferenceDriver[] = [];
    const grid: readonly GridEntry[] = setup?.circuit === 'silverstone' ? [
      { ...raceGrid[0], pace: 0.84 }, { ...raceGrid[3], distance: -13, pace: 0.84 },
    ] : history ? fullGrid((code) => history.qualifyingLap(track, code)?.lap_s) : raceGrid;
    const origin = (track.start_line ?? track.control_line).s_m;
    try {
      for (const driver of grid) {
        const model = player?.code === driver.code || !Object.hasOwn(driverNames, driver.code)
          ? undefined : await loadNeuralRoute(track, driver.code as DriverCode);
        const distance = (setup ? setup.station - origin : 0) + driver.distance;
        const lane = clamp((setup?.lane ?? 0) + driver.side * gridLane(track), -2.9, 2.9);
        const pose = gridPose(track, distance, lane);
        cars.push(await WasmEngine.create(pose, track, setup && experimentVehicle(setup, wrap(origin + distance, track.length_m))));
        if (player?.code === driver.code) cars.at(-1)!.setSetup(player.setup);
        drivers.push(new ReferenceDriver(track, model, distance, setup ? 60 / setup.decisionHz : DEFAULT_DECISION_TICKS));
      }
      return new RaceSession(track, cars, drivers, laps, grid, strategySeed, setup, player);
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

  setPitLimiter(on: boolean) { this.pitLimiter = on; }

  setAutoStrategy(on: boolean) {
    this.autoStrategy = on;
    if (on) this.pending = undefined;
  }

  requestService(compound: number, repair: boolean) {
    const index = this.grid.findIndex(({ code }) => code === this.player?.code);
    if (index < 0 || !Number.isInteger(compound) || compound < 0 || compound > 4 || this.visits[index]
      || this.finishes[index] !== undefined || this.retirements.has(index)) return;
    this.pending = { compound, repair };
  }

  select(code: RaceCode) {
    const index = this.grid.findIndex((driver) => driver.code === code);
    if (index >= 0) this.followed = index;
  }

  private distance(index: number) {
    return this.drivers[index].telemetry.raceDistance ?? this.grid[index].distance;
  }

  private recordTiming(index: number, time: number) {
    const sample = this.timing[index];
    const distance = this.distance(index);
    const advance = distance - sample.distance;
    for (let gate = (sample.crossings.length + 1) * TIMING_SPACING; gate <= distance && advance > 0; gate += TIMING_SPACING) {
      sample.crossings.push(sample.time + clamp((gate - sample.distance) / advance, 0, 1) * (time - sample.time));
    }
    sample.distance = distance;
    sample.time = time;
  }

  prepareWeather(weather: WeatherSession) {
    weather.prepare(this.cars, this.drivers.map((driver) => driver.telemetry.station));
    if (this.setup) this.frames = this.cars.map((car) => car.snapshot());
  }

  private log(index: number, status: PitEvent['status'], compound: number) {
    const visit = this.visits[index];
    this.events = [...this.events.slice(-39), { time: this.frames[index].time, code: this.grid[index].code,
      status, compound, reason: visit?.reason, lap: visit?.entryLap ?? this.drivers[index].telemetry.laps + 1, doubleStack: visit?.doubleStack }];
  }

  private distanceToEntry(index: number) {
    return wrap(this.pit.entry - this.drivers[index].telemetry.station, this.track.length_m);
  }

  private scheduleStop(index: number, compound: number, repair = false, reason: PitReason = 'Arrêt demandé', doubleStack = false) {
    const time = this.frames[index].time;
    const entryLap = this.drivers[index].telemetry.laps + 1;
    this.visits[index] = { compound, repair, status: 'Entrée prévue', along: 0, started: time, lastMoving: time, reason, entryLap, doubleStack };
    this.log(index, 'Entrée prévue', compound);
  }

  private penalize(index: number, reason: RacePenalty['reason'], speed?: number) {
    const seconds = 5;
    const time = Math.max(0, this.frames[index].time - this.greenAt);
    this.penaltyTimes[index] += seconds;
    this.penalties = [...this.penalties, { time, code: this.grid[index].code, reason, seconds, speed }];
  }

  private updatePitSpeed() {
    for (const [index, frame] of this.frames.entries()) {
      const visit = this.visits[index];
      const human = this.grid[index].code === this.player?.code;
      const location = visit?.segment !== undefined ? this.pit.locate(frame, visit.segment)
        : human && (frame.terrain?.outside ?? 0) > 1.4 ? this.pit.locate(frame) : undefined;
      const outsideVisit = visit?.segment === undefined;
      const inZone = location !== undefined && this.pit.inSpeedZone(location.along)
        && (!outsideVisit || location.error < (this.track.pit_lane.width_m ?? 6) / 2);
      const detector = this.speeding[index];
      this.pitSpeed[index] = inZone ? 3.6 * Math.hypot(frame.forward, frame.lateral) : undefined;
      if (!inZone) {
        detector.ticks = 0;
        detector.penalized = false;
        continue;
      }
      const speed = this.pitSpeed[index]!;
      detector.ticks = speed > pitLimitKmh + 0.05 ? detector.ticks + 1 : 0;
      if (detector.ticks >= 3 && !detector.penalized && this.finishes[index] === undefined) {
        detector.penalized = true;
        this.penalize(index, 'Excès de vitesse aux stands', speed);
      }
    }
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
    const ordered = this.frames.map((frame, index) => {
      const entry = this.distanceToEntry(index);
      const eta = entry / clamp(frame.forward, 16, 60);
      return { frame, index, entry, eta };
    }).sort((a, b) => a.eta - b.eta);
    for (const { frame, index: i, entry: nextEntry, eta } of ordered) {
      const tyres = frame.tyres;
      if (!tyres || this.visits[i] || this.finishes[i] !== undefined || this.retirements.has(i)) continue;
      const human = this.grid[i].code === this.player?.code;
      const distance = this.distance(i);
      const remaining = Math.max(0, this.laps - distance / this.track.length_m);
      const entryDistance = (distance + nextEntry) / this.track.length_m;
      const afterEntry = this.laps - entryDistance;
      const entryLap = Math.floor(entryDistance) + 1;
      const required = !this.setup && this.laps >= 3 && this.stops[i] === 0;
      const deadline = required && entryLap >= this.laps - 1;
      const damage = repairableDamage(frame);
      const boxDelay = this.boxDelay(i, eta);
      const traffic = this.frames.filter((other, id) => id !== i && this.finishes[id] === undefined
        && !this.retirements.has(id) && Math.hypot(other.x - frame.x, other.y - frame.y) < 55).length;
      const decision = this.agents[i].evaluate({ time: frame.time, weather: forecast, water: tyres.water, wear: tyres.wear,
        slip: tyres.slip, compound: tyres.compound, nextEntry: nextEntry / this.track.length_m,
        remaining,
        lapEstimate: this.drivers[i].telemetry.bestLap ?? this.track.length_m / 35,
        pitLoss: this.pit.pitLoss, trafficLoss: 1.6 * traffic, boxDelay,
        preview: (water, speed) => this.cars[i].previewGrip(water, speed),
      });
      const quotaDue = required && entryLap >= (decision.team?.firstStopLap ?? this.laps - 1);
      const need = pitNeed(decision, tyres.compound, damage, afterEntry, quotaDue);
      this.choices[i] = { ...decision, stopReason: need?.reason, stopCompound: need?.compound };
      if (!need || nextEntry >= 185 || nextEntry <= 10 || (human && (this.pending || !this.autoStrategy))) continue;
      const canWait = !deadline && afterEntry > 1.15 && damage < 0.24 && tyres.wear < 0.70
        && (need.reason !== 'Changement de météo' || (decision.forecast < 0.65 && tyres.grip > 0.62));
      if (boxDelay <= 1.3 || !canWait) {
        this.scheduleStop(i, need.compound, damage >= 0.24, need.reason, boxDelay > 1.3);
      }
    }
  }

  private boxDelay(index: number, eta: number) {
    const teammate = this.teammates[index], visit = this.visits[teammate];
    if (!visit || visit.status === 'Sortie des stands' || this.retirements.has(teammate)) return 0;
    const box = this.pit.boxFor(driverProfile(this.grid[index].code).team);
    const frame = this.frames[teammate];
    const ourArrival = eta + box / 18;
    const otherArrival = visit.segment === undefined ? this.distanceToEntry(teammate) / clamp(frame.forward, 16, 60) + box / 18
      : Math.max(0, box - visit.along) / 18;
    const service = visit.serviceUntil === undefined ? stopDuration(frame, Boolean(visit.repair)) / 60
      : Math.max(0, visit.serviceUntil - frame.tick) / 60;
    return ourArrival + service < otherArrival ? 0 : Math.max(0, otherArrival + service - ourArrival);
  }

  private pitMergeLimit(index: number, along: number, speed: number) {
    const { merge } = this.pit;
    const remaining = merge.along - along;
    if (remaining <= 0 || remaining > 104) return Infinity;
    const length = this.track.length_m;
    const traffic = this.frames.flatMap((other, id) => {
      if (id === index || this.visits[id]?.segment !== undefined || this.retirements.has(id)) return [];
      const distance = wrap(merge.station - this.drivers[id].telemetry.station + length / 2, length) - length / 2;
      if (distance < -28 || distance > 340) return [];
      return [{ time: distance / clamp(other.forward, 6, 92), speed: Math.max(0, other.forward) }];
    });
    return mergeSpeedLimit(remaining, speed, traffic);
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
    const box = this.pit.garageFor(driverProfile(this.grid[index].code).team);
    const speed = Math.hypot(frame.forward, frame.lateral);
    visit.offset = location.offset;
    if (speed > 0.6) visit.lastMoving = frame.time;
    const teammateIndex = this.teammates[index];
    const teammate = this.visits[teammateIndex];
    const boxBusy = teammate && (teammate.status === 'Changement de pneus'
      || (teammate.status === 'Sortie des stands' && teammate.along < box.along + pitQueueGap));
    if (visit.status === 'Voie des stands' && !boxBusy && this.pit.inBox(location, box) && speed < 0.55) {
      visit.status = 'Changement de pneus';
      const repair = visit.repair && repairableDamage(frame) > 0.01;
      visit.repair = repair;
      visit.wing = repair && (frame.damage?.frontWing ?? 0) > 0.01;
      visit.serviceFrom = frame.tick;
      visit.serviceUntil = frame.tick + stopDuration(frame, Boolean(repair));
      this.log(index, visit.status, visit.compound);
    }
    if (visit.status === 'Changement de pneus' && visit.serviceUntil !== undefined && frame.tick >= visit.serviceUntil) {
      machine.setTyres(visit.compound);
      if (visit.repair) machine.repairDamage();
      visit.status = 'Sortie des stands';
      this.stops[index]++;
      this.log(index, visit.status, visit.compound);
    }
    if (visit.status === 'Sortie des stands' && this.pit.released(visit.along)) {
      machine.loadTrack(this.track.geometry);
      this.log(index, 'Piste rejointe', visit.compound);
      this.visits[index] = undefined;
      return undefined;
    }
    const leaving = visit.status === 'Sortie des stands' && visit.serviceFrom !== undefined;
    let queue = Infinity, mergingTraffic = false;
    for (const [otherIndex, other] of this.visits.entries()) {
      if (!other || otherIndex === index || other.segment === undefined || this.retirements.has(otherIndex)) continue;
      const gap = other.along - visit.along;
      const otherOffset = other.offset ?? 0;
      const otherSpeed = Math.max(0, this.frames[otherIndex].forward);
      const rejoining = (leaving && visit.leavingBox && visit.along < box.along + 19 && Math.abs(otherOffset) < 2.35)
        || (other.leavingBox && Math.abs(location.offset) < 2.35 && Math.abs(otherOffset) < 3.25);
      if (gap > 0 && gap < 40 && (rejoining || Math.abs(otherOffset - location.offset) < 2.65)) {
        const braking = 0.23 * Math.min(0, this.frames[otherIndex].accelerationX);
        const spacing = boxBusy && otherIndex === teammateIndex ? SHARED_BOX_WAIT_GAP : pitQueueGap;
        queue = Math.min(queue, Math.max(0, otherSpeed + braking + 0.56 * (gap - spacing)));
      }
      if (Math.abs(otherOffset) < 2.35 && gap > -(otherSpeed > 1 ? Math.max(13, 2.7 * otherSpeed + 8) : 4)
        && gap < (otherSpeed < 8 ? 21 : 10)) mergingTraffic = true;
    }
    const limiter = visit.forcedLimiter || this.grid[index].code !== this.player?.code || this.pitLimiter;
    const enteringBox = visit.status === 'Voie des stands';
    const waitingForBox = enteringBox && boxBusy;
    const stop = enteringBox ? box.along - (waitingForBox ? SHARED_BOX_WAIT_GAP : 0) : Infinity;
    if (!enteringBox) {
      queue = Math.min(queue, this.pitMergeLimit(index, location.along, speed));
      const front = frame.rays[0];
      if (front.opponent !== undefined && front.distance < 32 && this.visits[front.opponent]?.segment === undefined
        && this.pit.sharesTrack(location.along)) {
        const leader = this.frames[front.opponent];
        queue = Math.min(queue, Math.max(0, leader.forward + (front.distance - 9) * 0.56));
      }
    }
    if (leaving && !mergingTraffic) visit.leavingBox = true;
    const waitingToMerge = leaving && !visit.leavingBox;
    const route = enteringBox || leaving ? { box, leaving } : undefined;
    const command = this.pit.command(frame, location, stop, queue, limiter, route);
    const servicing = visit.status === 'Changement de pneus';
    this.drivers[index].observePit(frame, this.pit.station(visit.along), command.target, location.point, servicing || waitingToMerge ? 0 : command.targetSpeed);
    if (waitingForBox || waitingToMerge || queue < 0.8) visit.lastMoving = frame.time;
    if (frame.time - visit.lastMoving > 24 || frame.time - visit.started > 180) this.retirements.add(index);
    return servicing || waitingToMerge ? holdAtBox : command.input;
  }

  private integrate(commands: DriverInput[], weather?: WeatherSession | null) {
    const pitStations = this.visits.map((visit) => visit?.segment === undefined ? undefined : this.pit.station(visit.along));
    this.cars.forEach((car, i) => car.updateRoad(this.frames[i], pitStations[i]));
    weather?.step(this.cars, this.frames, pitStations);
    WasmEngine.stepGroup(this.cars, commands);
    this.frames = this.cars.map((car) => car.snapshot());
  }

  step(weather?: WeatherSession | null, playerInput?: DriverInput) {
    const now = this.frames[0].time;
    const playerIndex = this.grid.findIndex(({ code }) => code === this.player?.code);
    if (now < this.greenAt) {
      const commands = this.grid.map((_, i) => i === playerIndex && playerInput?.throttle ? { ...playerInput, launch: true } : HOLD);
      this.integrate(commands, weather);
      if (playerIndex >= 0 && !this.jumped) {
        const frame = this.frames[playerIndex], origin = this.gridPoses[playerIndex];
        if (Math.hypot(frame.x - origin.x, frame.y - origin.y) > 0.38) {
          this.jumped = true;
          this.penalize(playerIndex, 'Départ anticipé');
        }
      }
      return;
    }
    if (playerIndex >= 0 && !this.jumped && this.reaction === undefined && (playerInput?.throttle ?? 0) > 0.05) {
      this.reaction = now - this.greenAt;
    }
    if (weather && this.setup?.circuit !== 'silverstone' && this.frames[0].tick % 60 === 0) this.updateStrategy(weather);
    const decisionTicks = this.setup ? 60 / this.setup.decisionHz : DEFAULT_DECISION_TICKS;
    if (this.frames[0].tick % decisionTicks === 0) {
      this.updateYellow();
      this.targets = raceTargets(this.track, this.frames.map((frame, i) => {
        const visit = this.visits[i];
        const inPit = visit?.segment !== undefined && !this.pit.sharesTrack(visit.along);
        return {
          frame, guide: this.drivers[i].telemetry, inPit, pitTransition: Boolean(visit) && !inPit,
          canPass: i !== playerIndex && !visit && this.finishes[i] === undefined && !this.retirements.has(i)
            && this.yellowDistance(i) > 220,
        };
      }), this.targets, this.grid);
    }
    const commands = this.drivers.map((driver, i) => {
      if (this.retirements.has(i)) return HOLD;
      const frame = this.frames[i];
      const human = this.grid[i].code === this.player?.code;
      if (human && !this.visits[i]) {
        driver.observeManual(frame);
        const entry = this.distanceToEntry(i);
        const location = this.pit.capture(frame);
        if (location) {
          const strategy = this.choices[i];
          const recommended = this.autoStrategy ? strategy?.stopCompound ?? strategy?.bestStop?.compound : undefined;
          const compound = this.pending?.compound ?? recommended ?? frame.tyres?.compound ?? 1;
          const repair = this.pending?.repair ?? true;
          this.scheduleStop(i, compound, repair);
          const visit = this.visits[i]!;
          visit.along = location.along;
          visit.offset = location.offset;
          visit.segment = location.segment;
          visit.forcedLimiter = true;
          visit.status = location.along > this.pit.boxFor(driverProfile(this.grid[i].code).team) + 1 ? 'Sortie des stands' : 'Voie des stands';
          this.cars[i].loadTrack(this.pit, 'pit');
          this.log(i, visit.status, visit.compound);
          this.pending = undefined;
        } else if (this.pending && entry > 38 && entry < 185) {
          this.scheduleStop(i, this.pending.compound, this.pending.repair);
          this.pending = undefined;
        }
      }
      const visit = this.visits[i];
      const pitCommand = visit ? this.drivePit(i, visit) : undefined;
      const target = this.targets[i];
      const choice = this.choices[i]?.choice.action;
      const pace = target.pace * (choice === 'manage' ? this.grid.length > 4 ? 0.986 : 0.965 : choice === 'push' ? 1.015 : 1)
        * (this.choices[i]?.rainPace ?? 1);
      const ahead = this.yellowDistance(i);
      const yellowLimit = ahead <= 125 ? YELLOW_LIMIT : ahead < 220 ? Math.sqrt(YELLOW_LIMIT ** 2 + 3.2 * (ahead - 125)) : Infinity;
      let caution = { ...target, pace, limit: Math.min(target.limit, yellowLimit) };
      if (ahead >= -4 && ahead < 32 && frame.rays[0].opponent === this.yellow?.index) {
        const left = frame.rays[5].distance, right = frame.rays[6].distance;
        caution = { ...caution, lane: left > right ? 2.5 : -2.5, limit: 4.5 };
      }
      let action = pitCommand ?? (human ? playerInput ?? { throttle: 0, brake: 0, steering: 0 } : driver.drive(frame, caution));
      if (!human && !visit && ahead > 220 && target.drs) action = { ...action, drs: true, boost: target.boost };
      if (this.finishes[i] === undefined && frame.tick % decisionTicks === 0) this.recordTiming(i, frame.time);
      const pitSpeed = this.pitSpeed[i];
      if (human && !pitCommand && this.pitLimiter && pitSpeed !== undefined) {
        const error = pitSpeed / 3.6 - (pitLimitMps - 0.65);
        action = { ...action, throttle: Math.min(action.throttle, clamp(-error * 0.21, 0, 1)),
          brake: Math.max(action.brake, clamp(error * 0.26, 0, 1)) };
      }
      if (this.finishes[i] === undefined) {
        if (this.sectionGoal === undefined && driver.telemetry.laps >= this.laps) {
          if (!this.setup && this.laps >= 3 && this.stops[i] === 0) this.disqualifications.add(i);
          this.finishes[i] = Math.max(0, driver.completedTime - this.greenAt);
        }
        if (this.sectionGoal !== undefined && this.distance(i) >= this.sectionGoal) this.finishes[i] = frame.time;
      }
      if (visit || Math.hypot(frame.forward, frame.lateral) > 0.6) this.lastMoving[i] = frame.time;
      if (!human && !pitCommand && this.finishes[i] === undefined
        && (driver.telemetry.status === 'blocked' || frame.time - this.lastMoving[i] > 24)) this.retirements.add(i);
      return now < this.greenAt + 4 && !this.setup ? { ...action, launch: true } : action;
    });
    this.integrate(commands, weather);
    this.updatePitSpeed();
    const moments: RaceMoment[] = [];
    for (const [index, frame] of this.frames.entries()) {
      const hit = frame.contact;
      if (!hit || Math.hypot(hit.impulseX, hit.impulseY) < 900 || frame.tick - (this.contactTicks.get(index) ?? -Infinity) < 240) continue;
      const opponent = hit.opponent;
      this.contactTicks.set(index, frame.tick);
      if (opponent !== undefined) this.contactTicks.set(opponent, frame.tick);
      moments.push({ kind: 'incident', tick: frame.tick, code: this.grid[index].code,
        rival: opponent === undefined ? undefined : this.grid[opponent]?.code });
    }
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
          && this.finishes[i] === undefined && this.finishes[j] === undefined) {
          this.overtakes++;
          const a = this.frames[i], b = this.frames[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) <= 42) {
            moments.push({ kind: 'overtake', tick: a.tick, code: this.grid[sign > 0 ? i : j].code,
              rival: this.grid[sign > 0 ? j : i].code });
          }
        }
        this.passes.set(key, sign);
      }
    }
    if (moments.length) this.moments = [...this.moments, ...moments].slice(-20);
  }

  view(): RaceView {
    const corrected = (index: number) => this.finishes[index] === undefined ? undefined : this.finishes[index]! + this.penaltyTimes[index];
    const order = this.frames.map((_, index) => index);
    order.sort((a, b) => {
      if (this.disqualifications.has(a) !== this.disqualifications.has(b)) return Number(this.disqualifications.has(a)) - Number(this.disqualifications.has(b));
      const finalA = corrected(a);
      const finalB = corrected(b);
      if (finalA !== undefined || finalB !== undefined) return (finalA ?? Infinity) - (finalB ?? Infinity);
      if (this.retirements.has(a) !== this.retirements.has(b)) return Number(this.retirements.has(a)) - Number(this.retirements.has(b));
      return this.distance(b) - this.distance(a) || a - b;
    });
    const leader = Math.min(this.distance(order[0]), this.track.length_m * this.laps);
    const leaderTiming = this.timing[order[0]].crossings;
    const gapTime = (index: number) => {
      const crossings = this.timing[index].crossings;
      const gate = Math.min(leaderTiming.length, crossings.length) - 1;
      return gate < 0 ? undefined : Math.max(0, crossings[gate] - leaderTiming[gate]);
    };
    const time = this.frames[0].time;
    return {
      entries: order.map((index, rank) => ({
        code: this.grid[index].code, color: this.grid[index].color,
        frame: this.frames[index], guide: this.drivers[index].telemetry, action: this.targets[index].action,
        rank: rank + 1, gap: Math.max(0, leader - this.distance(index)), gapTime: gapTime(index),
        lapsBehind: Math.floor(Math.max(0, leader - this.distance(index)) / this.track.length_m), finish: corrected(index),
        retired: this.retirements.has(index), disqualified: this.disqualifications.has(index), pit: this.visits[index]?.status,
        pitReason: this.visits[index]?.reason, stops: this.stops[index], strategy: this.choices[index],
        repairing: this.visits[index]?.status === 'Changement de pneus' && this.visits[index]?.repair,
        servicingWing: Boolean(this.visits[index]?.wing && this.visits[index]?.status === 'Changement de pneus'),
        serviceTime: this.visits[index]?.status === 'Changement de pneus'
          ? (this.frames[index].tick - this.visits[index]!.serviceFrom!) / 60 : undefined,
        nextCompound: this.visits[index]?.compound,
        distanceToBox: this.visits[index]?.status === 'Voie des stands'
          ? this.pit.boxFor(driverProfile(this.grid[index].code).team) - this.visits[index]!.along : undefined,
        controller: this.grid[index].code === this.player?.code ? undefined
          : Object.hasOwn(driverNames, this.grid[index].code) ? 'ONNX hybride' : 'Règles',
        serviceProgress: this.serviceProgress(index), penalty: this.penaltyTimes[index], pitSpeed: this.pitSpeed[index],
      })),
      selected: this.grid[this.followed].code, overtakes: this.overtakes, finished: this.finished, laps: this.laps, events: this.events,
      moments: this.moments,
      elapsed: Math.max(0, time - this.greenAt),
      grid: this.grid.map(({ code }) => code), section: this.setup?.circuit === 'silverstone' ? this.track.focusSection?.label : undefined,
      player: this.player?.code, pendingPit: Boolean(this.pending),
      yellow: this.yellow && { station: this.yellow.station, source: this.grid[this.yellow.index].code, local: this.yellowDistance(this.followed) <= 160 },
      start: this.greenAt > 0 && time < this.greenAt + 1.4
        ? { lights: time >= this.greenAt ? 0 : Math.min(5, 1 + Math.floor(time / 0.60)), green: time >= this.greenAt, reaction: this.reaction }
        : this.reaction === undefined ? undefined : { lights: 0, green: false, reaction: this.reaction },
      penalties: this.penalties, pitLimiter: this.pitLimiter, autoStrategy: this.autoStrategy,
    };
  }

  private serviceProgress(index: number) {
    const visit = this.visits[index];
    return visit?.status === 'Changement de pneus' && visit.serviceUntil !== undefined && visit.serviceFrom !== undefined
      ? clamp((this.frames[index].tick - visit.serviceFrom) / (visit.serviceUntil - visit.serviceFrom), 0, 1) : undefined;
  }
}

import createModule from './generated/f1_engine.mjs';
import wasmUrl from './generated/f1_engine.wasm?url';
import type { CircuitTrack } from '../circuitMap';
import { trackSurroundings } from '../trackSurroundings';
import type { DriverInput, ExperimentVehicle, PhysicsModule, VehiclePose, VehicleSetup, VehicleSnapshot } from './wasmTypes';
import type { WeatherSnapshot } from './weatherTypes';
import { RoadProfile } from './roadProfile';

const SNAPSHOT_SIZE = 96;
const RAY_OFFSET = 37;
const RACE_OFFSET = 61;
let runtime: Promise<PhysicsModule> | undefined;
const trackLayouts = { walls: 0, pit: 1, runoff: 2 } as const;
type TrackLayout = keyof typeof trackLayouts;

function loadRuntime(): Promise<PhysicsModule> {
  if (!runtime) {
    runtime = createModule({ locateFile: () => wasmUrl }).then((module) => {
      if (module._f1_abi_version() !== 14 || module._f1_snapshot_size() !== SNAPSHOT_SIZE) {
        throw new Error('Version du pont WebAssembly incompatible.');
      }
      return module;
    }).catch((error: unknown) => {
      runtime = undefined;
      throw error;
    });
  }
  return runtime;
}

export class WasmEngine {
  private handle: number;
  private road?: RoadProfile;

  private constructor(private readonly module: PhysicsModule, pose: VehiclePose, settings?: ExperimentVehicle) {
    this.handle = settings ? module._f1_create_experiment(pose.x, pose.y, pose.heading,
      settings.speed, settings.mass, settings.power, settings.grip, settings.range) : module._f1_create(pose.x, pose.y, pose.heading);
    if (!this.handle) throw new Error('Le moteur a rejeté la pose initiale.');
  }

  static async create(pose: VehiclePose, track: CircuitTrack, settings?: ExperimentVehicle, layout: TrackLayout = 'runoff'): Promise<WasmEngine> {
    const engine = new WasmEngine(await loadRuntime(), pose, settings);
    try {
      engine.loadTrack(track.geometry, layout);
      if (layout === 'runoff') engine.loadBarriers(track);
      if (track.elevation) engine.road = new RoadProfile(track, settings?.station);
      engine.updateRoad(pose);
      return engine;
    } catch (error) {
      engine.dispose();
      throw error;
    }
  }

  loadTrack({ left_boundary, right_boundary, overpass }: Pick<CircuitTrack['geometry'], 'left_boundary' | 'right_boundary' | 'overpass'>, layout: TrackLayout = 'runoff') {
    const buffer = this.module._f1_track_buffer(this.handle, left_boundary.length, right_boundary.length);
    if (!buffer) throw new Error('Les limites de piste n’ont pas pu être chargées.');
    const heap = this.module.HEAPF64;
    let index = buffer / Float64Array.BYTES_PER_ELEMENT;
    for (const boundary of [left_boundary, right_boundary]) {
      for (const [x, y] of boundary) {
        heap[index++] = x;
        heap[index++] = y;
      }
    }
    const layoutCode = layout === 'runoff' && overpass ? 3 : trackLayouts[layout];
    if (!this.module._f1_set_track(this.handle, layoutCode)) throw new Error('Géométrie des limites invalide.');
  }

  private loadBarriers(track: CircuitTrack) {
    const { barriers } = trackSurroundings(track);
    if (!barriers.length) return;
    const buffer = this.module._f1_barrier_buffer(this.handle, barriers.length);
    if (!buffer) throw new Error('Le moteur ne peut pas charger les barrières.');
    const heap = this.module.HEAPF64;
    let index = buffer / Float64Array.BYTES_PER_ELEMENT;
    for (const { a, b } of barriers) {
      heap[index++] = a[0];
      heap[index++] = a[1];
      heap[index++] = b[0];
      heap[index++] = b[1];
    }
    if (!this.module._f1_set_barriers(this.handle)) throw new Error('Géométrie des barrières invalide.');
  }

  dispose() {
    this.module._f1_destroy(this.handle);
    this.handle = 0;
  }

  reset(pose: VehiclePose, station?: number) {
    if (!this.module._f1_reset(this.handle, pose.x, pose.y, pose.heading)) {
      throw new Error('La réinitialisation du moteur a échoué.');
    }
    this.road?.reset(station);
    this.updateRoad(pose);
  }

  updateRoad(pose: VehiclePose, pitStation?: number) {
    const road = this.road?.sample(pose.x, pose.y, pitStation);
    if (road && !this.module._f1_set_road(this.handle, road.elevation, road.gradeX, road.gradeY)) {
      throw new Error('Relief indisponible.');
    }
  }

  step(input: DriverInput) {
    this.module._f1_power_aids(this.handle, Number(Boolean(input.drs)), Number(Boolean(input.boost)), Number(Boolean(input.launch)));
    if (!this.module._f1_step(this.handle, input.throttle, input.brake, input.steering)) {
      throw new Error('Le moteur a rejeté la commande.');
    }
  }

  static stepGroup(grid: readonly WasmEngine[], actions: readonly DriverInput[]) {
    if (grid.length < 2 || grid.length > 20 || actions.length !== grid.length) throw new Error('Groupe de monoplaces invalide.');
    const [first] = grid;
    const module = first.module;
    const ptr = module._f1_group_commands(first.handle);
    const group = module._f1_group_handles(first.handle);
    if (!ptr || !group) throw new Error('Commandes de course indisponibles.');
    let index = ptr / Float64Array.BYTES_PER_ELEMENT;
    for (const [car, command] of actions.entries()) {
      module.HEAPU32[group / Uint32Array.BYTES_PER_ELEMENT + car] = grid[car].handle;
      module._f1_power_aids(grid[car].handle, Number(Boolean(command.drs)), Number(Boolean(command.boost)), Number(Boolean(command.launch)));
      module.HEAPF64[index++] = command.throttle;
      module.HEAPF64[index++] = command.brake;
      module.HEAPF64[index++] = command.steering;
    }
    if (!module._f1_grid_step(first.handle, grid.length)) {
      throw new Error('Le moteur a rejeté le pas groupé.');
    }
  }

  createWeather(zones: number, mode: number, seed: number, rain: number) {
    return new WasmWeather(this.module, zones, mode, seed, rain);
  }

  setTyres(compound: number) {
    if (!this.module._f1_tyre_set(this.handle, compound)) throw new Error('Composé indisponible.');
  }

  setTyreCondition(temperature: number, wear: number) {
    if (!this.module._f1_tyre_condition(this.handle, temperature, wear)) throw new Error('État des pneus invalide.');
  }

  previewGrip(water: number, speed: number) {
    const pointer = this.module._f1_tyre_grips(this.handle, water, speed);
    if (!pointer) throw new Error('Prévision d’adhérence indisponible.');
    const index = pointer / Float64Array.BYTES_PER_ELEMENT;
    return this.module.HEAPF64.slice(index, index + 6);
  }

  setWeather(weather: WasmWeather | null, zone: number, lane = 0) {
    if (!this.module._f1_weather_apply(weather?.handle ?? 0, this.handle, zone, lane)) throw new Error('Surface indisponible.');
  }

  setSetup({ wing, brakeBias }: VehicleSetup) {
    if (!this.module._f1_setup_vehicle(this.handle, wing, brakeBias)) throw new Error('Réglage de monoplace invalide.');
  }

  repairDamage() {
    if (!this.module._f1_repair_damage(this.handle)) throw new Error('Réparation impossible.');
  }

  snapshot(): VehicleSnapshot {
    const ptr = this.module._f1_snapshot(this.handle);
    if (!ptr) throw new Error('Instantané WebAssembly indisponible.');
    const start = ptr / Float64Array.BYTES_PER_ELEMENT;
    const values = this.module.HEAPF64.subarray(start, start + SNAPSHOT_SIZE);
    const [tick, time, x, y, heading, forward, lateral, yawRate, throttle, brake, steering,
      driveForce, brakeForce, drag, rolling, downforce, forceX, forceY, accelerationX, accelerationY,
      dragY, rollingY, frontTyreX, frontTyreY, rearTyreY, frontAxle, rearAxle, collisionRadius,
      hit, contactX, contactY, normalX, normalY, penetration, impulseX, impulseY, collisionCount] = values;
    const rays = [];
    for (let index = RAY_OFFSET; index < RACE_OFFSET; index += 3) {
      const opponent = values[RACE_OFFSET + 2 + (index - RAY_OFFSET) / 3];
      rays.push({ angle: values[index], distance: values[index + 1], hit: Boolean(values[index + 2]),
        opponent: opponent < 0 ? undefined : opponent });
    }
    const [contactOpponent, vehicleContactCount] = values.subarray(RACE_OFFSET);
    const [surface, water, compound, temperature, wear, age, grip, slip] = values.subarray(71);
    const [elevation, gradeX, gradeY, roadForceX, roadForceY] = values.subarray(79);
    const [outside, groundGrip, frontWing, suspension, powertrain, charge, drs, deploying, wake, frontSlip, rearSlip, launchSpin] = values.subarray(84);
    const tyres = surface ? { water, compound, temperature, wear, age, grip, slip } : undefined;
    const contact = hit ? { x: contactX, y: contactY, normalX, normalY, penetration, impulseX, impulseY,
      opponent: contactOpponent < 0 ? undefined : contactOpponent } : undefined;
    return { tick, time, x, y, heading, forward, lateral, yawRate, throttle, brake, steering,
      driveForce, brakeForce, drag, rolling, downforce, forceX, forceY, accelerationX, accelerationY,
      dragY, rollingY, frontTyreX, frontTyreY, rearTyreY, frontAxle, rearAxle, collisionRadius, collisionCount,
      vehicleContactCount, contact, rays, tyres, terrain: { outside, grip: groundGrip }, damage: { frontWing, suspension, powertrain },
      energy: { charge, drs: Boolean(drs), deploying: Boolean(deploying) },
      handling: { wake, frontSlip, rearSlip, launchSpin },
      road: this.road ? { elevation, gradeX, gradeY, forceX: roadForceX, forceY: roadForceY } : undefined };
  }
}

export class WasmWeather {
  readonly handle: number;

  constructor(private readonly module: PhysicsModule, readonly zones: number, mode: number, seed: number, rain: number) {
    this.handle = module._f1_weather_create(zones, mode, seed, rain);
    if (!this.handle) throw new Error('Météo indisponible.');
  }

  dispose() {
    this.module._f1_weather_destroy(this.handle);
  }

  prepareExperiment(humidity: number, rain: number, delay: number) {
    if (!this.module._f1_weather_experiment(this.handle, humidity, rain, delay)) throw new Error('Météo du scénario invalide.');
  }

  load(records: number[][]) {
    const buffer = this.module._f1_weather_records(this.handle, records.length);
    if (!buffer) throw new Error('Relevé météo indisponible.');
    this.module.HEAPF64.set(records.flat(), buffer / Float64Array.BYTES_PER_ELEMENT);
    if (!this.module._f1_weather_use_records(this.handle)) throw new Error('Relevé météo invalide.');
  }

  step(cells: number[]) {
    const buffer = this.module._f1_weather_cells(this.handle);
    if (!buffer || cells.length > 20) throw new Error('Grille météo invalide.');
    this.module.HEAP32.set(cells, buffer / Int32Array.BYTES_PER_ELEMENT);
    this.module._f1_weather_grid_step(this.handle, cells.length);
  }

  snapshot(): WeatherSnapshot {
    const ptr = this.module._f1_weather_snapshot(this.handle);
    if (!ptr) throw new Error('Relevé météo indisponible.');
    const start = ptr / Float64Array.BYTES_PER_ELEMENT;
    const [time, air, track, humidity, wind, rain, water, visibility] = this.module.HEAPF64.subarray(start, start + 8);
    const zones = Array.from({ length: this.zones }, (_, i) => ({
      water: this.module.HEAPF64[start + 8 + 3 * i], rain: this.module.HEAPF64[start + 9 + 3 * i],
      lineWater: this.module.HEAPF64[start + 10 + 3 * i],
    }));
    return { time, air, track, humidity, wind, rain, water, visibility, zones };
  }
}

import type { TyreSnapshot } from './weatherTypes';

export interface PhysicsModule {
  HEAPF64: Float64Array;
  HEAPU32: Uint32Array;
  HEAP32: Int32Array;
  _f1_abi_version(): number;
  _f1_snapshot_size(): number;
  _f1_create(x: number, y: number, heading: number): number;
  _f1_create_experiment(x: number, y: number, heading: number, speed: number, mass: number, power: number, grip: number, range: number): number;
  _f1_destroy(handle: number): void;
  _f1_reset(handle: number, x: number, y: number, heading: number): number;
  _f1_step(handle: number, throttle: number, brake: number, steering: number): number;
  _f1_snapshot(handle: number): number;
  _f1_track_buffer(handle: number, leftCount: number, rightCount: number): number;
  _f1_set_track(handle: number, layout: number): number;
  _f1_barrier_buffer(handle: number, count: number): number;
  _f1_set_barriers(handle: number): number;
  _f1_group_commands(first: number): number;
  _f1_group_step(first: number, second: number, third: number, fourth: number): number;
  _f1_group_handles(first: number): number;
  _f1_grid_step(first: number, count: number): number;
  _f1_weather_create(cells: number, mode: number, seed: number, rain: number): number;
  _f1_weather_destroy(weather: number): void;
  _f1_weather_experiment(weather: number, humidity: number, rain: number, delay: number): number;
  _f1_weather_records(weather: number, count: number): number;
  _f1_weather_use_records(weather: number): number;
  _f1_weather_step(weather: number, a: number, b: number, c: number, d: number): void;
  _f1_weather_cells(weather: number): number;
  _f1_weather_grid_step(weather: number, count: number): void;
  _f1_weather_apply(weather: number, car: number, zone: number, lane: number): number;
  _f1_setup_vehicle(car: number, wing: number, brakeBias: number): number;
  _f1_power_aids(car: number, drs: number, boost: number, launch: number): void;
  _f1_repair_damage(car: number): number;
  _f1_weather_snapshot(weather: number): number;
  _f1_tyre_set(car: number, compound: number): number;
  _f1_tyre_condition(car: number, temperature: number, wear: number): number;
  _f1_tyre_grips(car: number, water: number, speed: number): number;
  _f1_set_road(car: number, elevation: number, gradeX: number, gradeY: number): number;
}

export interface VehiclePose {
  x: number;
  y: number;
  heading: number;
}

export interface ExperimentVehicle {
  speed: number;
  mass: number;
  power: number;
  grip: number;
  range: number;
  station: number;
}

export interface DriverInput {
  throttle: number;
  brake: number;
  steering: number;
  drs?: boolean;
  boost?: boolean;
  launch?: boolean;
}

export type VehicleSetup = { wing: number; brakeBias: number };

export interface TrackRay {
  angle: number;
  distance: number;
  hit: boolean;
  opponent?: number;
}

export interface TrackContact {
  x: number;
  y: number;
  normalX: number;
  normalY: number;
  penetration: number;
  impulseX: number;
  impulseY: number;
  opponent?: number;
}

export interface VehicleSnapshot extends VehiclePose, DriverInput {
  tick: number;
  time: number;
  forward: number;
  lateral: number;
  yawRate: number;
  driveForce: number;
  brakeForce: number;
  drag: number;
  rolling: number;
  downforce: number;
  forceX: number;
  forceY: number;
  accelerationX: number;
  accelerationY: number;
  dragY: number;
  rollingY: number;
  frontTyreX: number;
  frontTyreY: number;
  rearTyreY: number;
  frontAxle: number;
  rearAxle: number;
  collisionRadius: number;
  collisionCount: number;
  vehicleContactCount: number;
  tyres?: TyreSnapshot;
  road?: { elevation: number; gradeX: number; gradeY: number; forceX: number; forceY: number };
  contact?: TrackContact;
  terrain?: { outside: number; grip: number };
  damage?: { frontWing: number; suspension: number; powertrain: number };
  energy?: { charge: number; drs: boolean; deploying: boolean };
  handling?: { wake: number; frontSlip: number; rearSlip: number; launchSpin: number };
  rays: TrackRay[];
}

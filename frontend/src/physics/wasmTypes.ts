export interface PhysicsModule {
  HEAPF64: Float64Array;
  _f1_abi_version(): number;
  _f1_snapshot_size(): number;
  _f1_create(x: number, y: number, heading: number): number;
  _f1_destroy(handle: number): void;
  _f1_reset(handle: number, x: number, y: number, heading: number): number;
  _f1_step(handle: number, throttle: number, brake: number, steering: number): number;
  _f1_snapshot(handle: number): number;
  _f1_track_buffer(handle: number, leftCount: number, rightCount: number): number;
  _f1_set_track(handle: number): number;
  _f1_group_commands(first: number): number;
  _f1_group_step(first: number, second: number, third: number, fourth: number): number;
}

export interface VehiclePose {
  x: number;
  y: number;
  heading: number;
}

export interface DriverInput {
  throttle: number;
  brake: number;
  steering: number;
}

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
  contact?: TrackContact;
  rays: TrackRay[];
}

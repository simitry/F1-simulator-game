export interface PhysicsModule {
  HEAPF64: Float64Array;
  _f1_abi_version(): number;
  _f1_snapshot_size(): number;
  _f1_create(x: number, y: number, heading: number): number;
  _f1_destroy(handle: number): void;
  _f1_reset(handle: number, x: number, y: number, heading: number): number;
  _f1_step(handle: number, throttle: number, brake: number, steering: number): number;
  _f1_snapshot(handle: number): number;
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
}

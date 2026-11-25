import createModule from './generated/f1_engine.mjs';
import wasmUrl from './generated/f1_engine.wasm?url';
import type { CircuitTrack } from '../circuitMap';
import type { DriverInput, PhysicsModule, VehiclePose, VehicleSnapshot } from './wasmTypes';

const SNAPSHOT_SIZE = 61;
const RAY_OFFSET = 37;
let runtime: Promise<PhysicsModule> | undefined;

function loadRuntime(): Promise<PhysicsModule> {
  if (!runtime) {
    runtime = createModule({ locateFile: () => wasmUrl }).then((module) => {
      if (module._f1_abi_version() !== 2 || module._f1_snapshot_size() !== SNAPSHOT_SIZE) {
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

  private constructor(private readonly module: PhysicsModule, pose: VehiclePose) {
    this.handle = module._f1_create(pose.x, pose.y, pose.heading);
    if (!this.handle) throw new Error('Le moteur a rejeté la pose initiale.');
  }

  static async create(pose: VehiclePose, geometry: CircuitTrack['geometry']): Promise<WasmEngine> {
    const engine = new WasmEngine(await loadRuntime(), pose);
    try {
      engine.loadTrack(geometry);
      return engine;
    } catch (error) {
      engine.dispose();
      throw error;
    }
  }

  private loadTrack({ left_boundary, right_boundary }: CircuitTrack['geometry']) {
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
    if (!this.module._f1_set_track(this.handle)) throw new Error('Géométrie des limites invalide.');
  }

  dispose() {
    this.module._f1_destroy(this.handle);
    this.handle = 0;
  }

  reset(pose: VehiclePose) {
    if (!this.module._f1_reset(this.handle, pose.x, pose.y, pose.heading)) {
      throw new Error('La réinitialisation du moteur a échoué.');
    }
  }

  step(input: DriverInput) {
    if (!this.module._f1_step(this.handle, input.throttle, input.brake, input.steering)) {
      throw new Error('Le moteur a rejeté la commande.');
    }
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
    for (let index = RAY_OFFSET; index < SNAPSHOT_SIZE; index += 3) {
      rays.push({ angle: values[index], distance: values[index + 1], hit: Boolean(values[index + 2]) });
    }
    const contact = hit ? { x: contactX, y: contactY, normalX, normalY, penetration, impulseX, impulseY } : undefined;
    return { tick, time, x, y, heading, forward, lateral, yawRate, throttle, brake, steering,
      driveForce, brakeForce, drag, rolling, downforce, forceX, forceY, accelerationX, accelerationY,
      dragY, rollingY, frontTyreX, frontTyreY, rearTyreY, frontAxle, rearAxle, collisionRadius, collisionCount, contact, rays };
  }
}

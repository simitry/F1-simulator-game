import createModule from './generated/f1_engine.mjs';
import wasmUrl from './generated/f1_engine.wasm?url';
import type { DriverInput, PhysicsModule, VehiclePose, VehicleSnapshot } from './wasmTypes';

const SNAPSHOT_SIZE = 20;
let runtime: Promise<PhysicsModule> | undefined;

function loadRuntime(): Promise<PhysicsModule> {
  if (!runtime) {
    runtime = createModule({ locateFile: () => wasmUrl }).then((module) => {
      if (module._f1_abi_version() !== 1 || module._f1_snapshot_size() !== SNAPSHOT_SIZE) {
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

  static async create(pose: VehiclePose): Promise<WasmEngine> {
    return new WasmEngine(await loadRuntime(), pose);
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
    const [tick, time, x, y, heading, forward, lateral, yawRate, throttle, brake, steering,
      driveForce, brakeForce, drag, rolling, downforce, forceX, forceY, accelerationX, accelerationY] =
      this.module.HEAPF64.subarray(start, start + SNAPSHOT_SIZE);
    return { tick, time, x, y, heading, forward, lateral, yawRate, throttle, brake, steering,
      driveForce, brakeForce, drag, rolling, downforce, forceX, forceY, accelerationX, accelerationY };
  }
}

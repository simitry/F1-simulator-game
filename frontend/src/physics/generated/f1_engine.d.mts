import type { PhysicsModule } from '../wasmTypes';

export default function createModule(options: {
  locateFile: (name: string) => string;
}): Promise<PhysicsModule>;

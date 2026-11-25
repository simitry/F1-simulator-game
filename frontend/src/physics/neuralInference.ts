import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import ortLoader from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import type { CircuitTrack } from '../circuitMap';
import report from './models/manifest.json';
import ver from './models/VER.onnx?url';
import ham from './models/HAM.onnx?url';
import lec from './models/LEC.onnx?url';
import nor from './models/NOR.onnx?url';
import { NeuralRoute, type DriverCode, type ModelManifest } from './neuralRoute';
import { geometryObservations } from './referenceDriver';

const assets = { VER: ver, HAM: ham, LEC: lec, NOR: nor };
const manifest: ModelManifest = report;
const cache = new WeakMap<CircuitTrack, Map<DriverCode, Promise<NeuralRoute>>>();

env.wasm.numThreads = 1;
env.wasm.wasmPaths = {
  wasm: new URL(ortWasm, document.baseURI).href,
  mjs: new URL(ortLoader, document.baseURI).href,
};

async function infer(track: CircuitTrack, driver: DriverCode) {
  if (manifest.schema_version !== 1 || manifest.architecture[0] !== manifest.offsets_m.length) {
    throw new Error('Schéma des observations neuronales incompatible.');
  }
  const { values, step, count } = geometryObservations(track, manifest.offsets_m, manifest.smoothing_m);
  const [inputs, first, second, outputs] = manifest.architecture;
  const session = await InferenceSession.create(assets[driver], { executionProviders: ['wasm'] });
  const observations = new Tensor('float32', values, [count, inputs]);
  try {
    const began = performance.now();
    const result = await session.run({ observations });
    const duration = performance.now() - began;
    try {
      function read(name: string, width: number) {
        const tensor = result[name];
        if (!tensor || tensor.dims[0] !== count || tensor.dims[1] !== width
          || !(tensor.data instanceof Float32Array) || !tensor.data.every(Number.isFinite)) {
          throw new Error('Sortie ONNX invalide.');
        }
        return tensor.data.slice();
      }
      return new NeuralRoute(driver, manifest, duration, step, values, {
        predictions: read('predictions', outputs), normalized: read('normalized', inputs),
        hidden_1: read('hidden_1', first), hidden_2: read('hidden_2', second),
      });
    } finally {
      Object.values(result).forEach((tensor) => tensor.dispose());
    }
  } finally {
    observations.dispose();
    await session.release();
  }
}

export function loadNeuralRoute(track: CircuitTrack, driver: DriverCode) {
  let routes = cache.get(track);
  if (!routes) {
    routes = new Map();
    cache.set(track, routes);
  }
  const loaded = routes.get(driver);
  if (loaded) return loaded;
  const route = infer(track, driver);
  routes.set(driver, route);
  void route.catch(() => cache.get(track)?.delete(driver));
  return route;
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import createModule from '../../frontend/src/physics/generated/f1_engine.mjs';

const executable = process.argv[2];
assert.ok(executable, 'Usage : node simulation_core/tests/wasm_parity.mjs <exécutable natif>');

const wasmBinary = await readFile(new URL('../../frontend/src/physics/generated/f1_engine.wasm', import.meta.url));
const engine = await createModule({ wasmBinary });
assert.equal(engine._f1_abi_version(), 1);
assert.equal(engine._f1_snapshot_size(), 20);
assert.equal(engine._f1_create(NaN, 0, 0), 0);

const pose = [123.4, -520.5, 0.6];
const native = execFileSync(executable, pose.map(String), { encoding: 'utf8' });
const trace = native.trim().split(/\r?\n/).slice(1).map(row => row.split(',').map(Number));
assert.equal(trace.length, 601);
const snapshotColumns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18];
const car = engine._f1_create(...pose);
const otherCar = engine._f1_create(0, 0, 0);
assert.ok(car && otherCar && car !== otherCar);

function snapshot(handle) {
  const start = engine._f1_snapshot(handle) / Float64Array.BYTES_PER_ELEMENT;
  return engine.HEAPF64.subarray(start, start + 20);
}

let maximumError = 0;
try {
  for (const [tick, nativeValues] of trace.entries()) {
    if (tick > 0) {
      assert.equal(engine._f1_step(car, Number(tick <= 360), Number(tick > 360), 0), 1);
    }
    const values = snapshot(car);
    assert.equal(nativeValues.length, snapshotColumns.length);
    for (const [column, index] of snapshotColumns.entries()) {
      const error = Math.abs(values[index] - nativeValues[column]);
      assert.ok(error <= 1e-8, `Écart natif/Wasm au pas ${tick}, colonne ${column} : ${error}`);
      maximumError = Math.max(maximumError, error);
    }
  }
  assert.equal(snapshot(otherCar)[0], 0);
  assert.equal(engine._f1_step(car, NaN, 0, 0), 0);
  assert.equal(snapshot(car)[0], 600);
  assert.equal(engine._f1_reset(car, ...pose), 1);
  assert.deepEqual(Array.from(snapshot(car).subarray(0, 5)), [0, 0, ...pose]);
  assert.equal(engine._f1_step(car, 1, 0, 0.10), 1);
  assert.equal(snapshot(car)[10], 0.10);
} finally {
  engine._f1_destroy(otherCar);
  engine._f1_destroy(car);
}

console.log(`${trace.length} instantanés comparés sur ${snapshotColumns.length} champs. Écart absolu maximal ${maximumError}.`);

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import createModule from '../../frontend/src/physics/generated/f1_engine.mjs';
import { gridPose } from '../../frontend/src/physics/referenceDriver.ts';

const executable = process.argv[2];
assert.ok(executable, 'Usage : node simulation_core/tests/wasm_parity.mjs <exécutable natif>');

const wasmBinary = await readFile(new URL('../../frontend/src/physics/generated/f1_engine.wasm', import.meta.url));
const engine = await createModule({ wasmBinary });
assert.equal(engine._f1_abi_version(), 14);
assert.equal(engine._f1_snapshot_size(), 96);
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
  return engine.HEAPF64.subarray(start, start + engine._f1_snapshot_size());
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

  assert.equal(engine._f1_reset(otherCar, 0, 0, Math.PI / 2), 1);
  const bounds = [[-20, -6], [220, -6], [220, 36], [-20, 36], [-20, -6],
    [-10, 6], [210, 6], [210, 24], [-10, 24], [-10, 6]];
  const buffer = engine._f1_track_buffer(otherCar, 5, 5) / Float64Array.BYTES_PER_ELEMENT;
  assert.ok(buffer);
  engine.HEAPF64.set(bounds.flat(), buffer);
  assert.equal(engine._f1_set_track(otherCar), 1);
  assert.equal(snapshot(otherCar)[38], 6);
  assert.equal(snapshot(otherCar)[39], 1);
  for (let tick = 0; tick < 120 && snapshot(otherCar)[28] === 0; tick++) {
    assert.equal(engine._f1_step(otherCar, 1, 0, 0), 1);
  }
  const hit = snapshot(otherCar);
  assert.equal(hit[28], 1);
  assert.equal(hit[30], 6);
  assert.equal(hit[32], -1);
  assert.equal(hit[36], 1);
  assert.equal(hit[5], 0);
  assert.ok(hit[35] < 0);
  assert.equal(engine._f1_reset(otherCar, 0, 0, Math.PI / 2), 1);
  assert.equal(snapshot(otherCar)[36], 0);
  assert.equal(snapshot(otherCar)[38], 6);
  const runoff = engine._f1_track_buffer(otherCar, 5, 5) / Float64Array.BYTES_PER_ELEMENT;
  engine.HEAPF64.set(bounds.flat(), runoff);
  assert.equal(engine._f1_set_track(otherCar, 2), 1);
  for (let tick = 0; tick < 120 && snapshot(otherCar)[84] < 1; tick++) {
    assert.equal(engine._f1_step(otherCar, 1, 0, 0), 1);
  }
  const offTrack = snapshot(otherCar);
  assert.ok(offTrack[3] > 7 && offTrack[5] > 7 && offTrack[84] > 1 && offTrack[85] < 1);
  assert.equal(offTrack[36], 0);
  const barriers = engine._f1_barrier_buffer(otherCar, 1) / Float64Array.BYTES_PER_ELEMENT;
  assert.ok(barriers);
  engine.HEAPF64.set([-20, 12, 25, 12], barriers);
  assert.equal(engine._f1_set_barriers(otherCar), 1);
  assert.equal(engine._f1_reset(otherCar, 0, 0, Math.PI / 2), 1);
  assert.equal(snapshot(otherCar)[38], 12);
  for (let tick = 0; tick < 180 && snapshot(otherCar)[28] === 0; tick++) assert.equal(engine._f1_step(otherCar, 1, 0, 0), 1);
  assert.equal(snapshot(otherCar)[28], 1);
  assert.equal(snapshot(otherCar)[30], 12);
  assert.ok(snapshot(otherCar)[84] > 2);
  assert.equal(engine._f1_set_road(car, 412, -0.17, 0), 1);
  assert.equal(engine._f1_step(car, 0, 0, 0), 1);
  assert.equal(snapshot(car)[79], 412);
  assert.equal(snapshot(car)[80], -0.17);
  assert.ok(snapshot(car)[82] > 1000);
  const track = JSON.parse(await readFile(new URL('../../data/circuits/jeddah/2024/circuit.json', import.meta.url), 'utf8'));
  const { left_boundary, right_boundary } = track.geometry;
  const limits = engine._f1_track_buffer(otherCar, left_boundary.length, right_boundary.length) / Float64Array.BYTES_PER_ELEMENT;
  engine.HEAPF64.set([...left_boundary, ...right_boundary].flat(), limits);
  assert.equal(engine._f1_set_track(otherCar, 0), 1);
  const start = gridPose(track, 386, 0);
  assert.equal(engine._f1_reset(otherCar, start.x, start.y, start.heading), 1);
  for (let tick = 0; tick < 250 && snapshot(otherCar)[28] === 0; tick++) assert.equal(engine._f1_step(otherCar, 1, 0, 0), 1);
  const corner = snapshot(otherCar);
  assert.equal(corner[28], 1);
  assert.equal(corner[61], -1);
  const [, , , , heading, forward, lateral] = corner;
  const east = forward * Math.cos(heading) - lateral * Math.sin(heading);
  const north = forward * Math.sin(heading) + lateral * Math.cos(heading);
  assert.ok(Math.abs(east * corner[31] + north * corner[32]) < 1e-8);
  assert.ok(Math.hypot(forward, lateral) > 1, 'Un choc oblique conserve une vitesse tangentielle');
  console.log(`Collision simulée au premier enchaînement de Jeddah après ${corner[1].toFixed(2)} s.`);
  const power = engine._f1_create_experiment(0, 0, 0, 55, 798, 550000, 1, 120);
  try {
    assert.ok(power);
    assert.equal(engine._f1_setup_vehicle(power, 1.12, 0.63), 1);
    engine._f1_power_aids(power, 1, 1);
    assert.equal(engine._f1_step(power, 1, 0, 0), 1);
    const deployed = snapshot(power)[89];
    assert.ok(deployed < 0.7 && snapshot(power)[90] === 1 && snapshot(power)[91] === 1);
    assert.equal(engine._f1_step(power, 0, 1, 0), 1);
    assert.ok(snapshot(power)[89] > deployed && snapshot(power)[90] === 0 && snapshot(power)[91] === 0);
  } finally {
    engine._f1_destroy(power);
  }

  const follower = engine._f1_create_experiment(0, 0, 0, 55, 798, 550000, 1, 120);
  const leader = engine._f1_create_experiment(25, 0, 0, 55, 798, 550000, 1, 120);
  const launcher = engine._f1_create_experiment(0, 0, 0, 5, 798, 550000, 1, 120);
  try {
    assert.ok(follower && leader && launcher);
    for (const handle of [follower, leader]) {
      const pointer = engine._f1_track_buffer(handle, 5, 5) / Float64Array.BYTES_PER_ELEMENT;
      engine.HEAPF64.set(bounds.flat(), pointer);
      assert.equal(engine._f1_set_track(handle, 2), 1);
    }
    const commands = engine._f1_group_commands(follower) / Float64Array.BYTES_PER_ELEMENT;
    engine.HEAPF64.set([1, 0, 0, 1, 0, 0], commands);
    assert.equal(engine._f1_group_step(follower, leader, 0, 0), 1);
    const trailing = snapshot(follower), leading = snapshot(leader);
    assert.ok(Math.abs(trailing[92] - 40 / 51) < 1e-9);
    assert.equal(leading[92], 0);
    assert.ok(Math.abs(trailing[13]) < Math.abs(leading[13]));
    assert.ok(trailing[15] < leading[15]);
    assert.equal(trailing[95], 0);
    engine._f1_power_aids(launcher, 0, 0, 1);
    assert.equal(engine._f1_step(launcher, 1, 0, 0), 1);
    assert.ok(snapshot(launcher)[95] > 0.2);
    engine._f1_power_aids(launcher, 0, 0, 0);
    assert.equal(engine._f1_step(launcher, 1, 0, 0), 1);
    assert.equal(snapshot(launcher)[95], 0);
  } finally {
    for (const handle of [follower, leader, launcher]) engine._f1_destroy(handle);
  }
} finally {
  engine._f1_destroy(otherCar);
  engine._f1_destroy(car);
}

console.log(`${trace.length} instantanés comparés sur ${snapshotColumns.length} champs. Écart absolu maximal ${maximumError}.`);
console.log('Transfert des bords, rayons, dégagement franchissable et réponse du collider WebAssembly vérifiés.');
console.log('Traînée et appui dans le sillage, ainsi que le patinage transitoire au départ, vérifiés.');

const grid = Array.from({ length: 20 }, (_, index) => engine._f1_create(-9 * index, 0, 0));
const weather = engine._f1_weather_create(1, 1, 2024, 0);
try {
  assert.ok(grid.every(Boolean) && weather);
  const handles = engine._f1_group_handles(grid[0]) / Uint32Array.BYTES_PER_ELEMENT;
  const commands = engine._f1_group_commands(grid[0]) / Float64Array.BYTES_PER_ELEMENT;
  const cells = engine._f1_weather_cells(weather) / Int32Array.BYTES_PER_ELEMENT;
  engine.HEAPU32.set(grid, handles);
  engine.HEAPF64.set(grid.flatMap(() => [1, 0, 0]), commands);
  engine.HEAP32.set(grid.map(() => 1), cells);
  for (let tick = 0; tick < 30; tick++) engine._f1_weather_grid_step(weather, 20);
  const zone = engine._f1_weather_snapshot(weather) / Float64Array.BYTES_PER_ELEMENT + 8;
  assert.ok(engine.HEAPF64[zone + 2] < engine.HEAPF64[zone]);
  assert.equal(engine._f1_grid_step(grid[0], 21), 0);
  assert.equal(engine._f1_grid_step(grid[0], 20), 1);
  assert.ok(grid.every((handle) => snapshot(handle)[0] === 1));
  assert.ok(snapshot(grid.at(-1))[63] >= 0);
} finally {
  grid.forEach((handle) => engine._f1_destroy(handle));
  engine._f1_weather_destroy(weather);
}
console.log('Vingt voitures synchronisées, capteurs de la dernière voiture et météo groupée vérifiés.');

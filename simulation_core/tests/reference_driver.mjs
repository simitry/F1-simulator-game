import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import createModule from '../../frontend/src/physics/generated/f1_engine.mjs';
import { ReferenceDriver, startingPose } from '../../frontend/src/physics/referenceDriver.ts';

const root = new URL('../../', import.meta.url);
const binary = await readFile(new URL('frontend/src/physics/generated/f1_engine.wasm', root));
const module = await createModule({ wasmBinary: binary });
assert.equal(module._f1_abi_version(), 2);

function snapshot(handle) {
  const start = module._f1_snapshot(handle) / Float64Array.BYTES_PER_ELEMENT;
  const values = module.HEAPF64.subarray(start, start + module._f1_snapshot_size());
  const [tick, time, x, y, heading, forward, lateral, , , , , , , drag, rolling] = values;
  return {
    tick, time, x, y, heading, forward, lateral, drag, rolling,
    frontAxle: values[25], rearAxle: values[26], contact: Boolean(values[28]), collisions: values[36],
  };
}

function run(track, laps, displaced = false) {
  const { x, y, heading } = startingPose(track);
  const offset = displaced ? 1.95 : 0;
  const handle = module._f1_create(
    x + offset * Math.sin(heading), y - offset * Math.cos(heading), heading - (displaced ? 0.18 : 0),
  );
  assert.ok(handle);
  try {
    const { left_boundary, right_boundary } = track.geometry;
    const start = module._f1_track_buffer(handle, left_boundary.length, right_boundary.length) / Float64Array.BYTES_PER_ELEMENT;
    assert.ok(start);
    module.HEAPF64.set([...left_boundary, ...right_boundary].flat(), start);
    assert.equal(module._f1_set_track(handle), 1);
    const pilot = new ReferenceDriver(track);
    const lapTimes = [];
    let brakes = false;
    let recovered = false;
    let maxError = 0;
    let maxSpeed = 0;
    for (let tick = 0; tick <= 750 * 60; tick++) {
      const state = snapshot(handle);
      const input = pilot.drive(state);
      const { status, lateralError, laps: completed, lastLap } = pilot.telemetry;
      assert.equal(state.collisions, 0, `${track.name}, contact à ${state.time} s`);
      assert.notEqual(status, 'blocked', `${track.name}, pilote bloqué à ${state.time} s`);
      if (tick === 0 && displaced) assert.equal(status, 'recovering');
      if (displaced && state.time < 5 && status === 'tracking' && Math.abs(lateralError) < 0.15) recovered = true;
      if (input.brake > 0.03) brakes = true;
      maxError = Math.max(maxError, Math.abs(lateralError));
      maxSpeed = Math.max(maxSpeed, 3.6 * Math.hypot(state.forward, state.lateral));
      if (completed > lapTimes.length) {
        assert.ok(lastLap > 60 && lastLap < 400, 'Le chrono doit correspondre à un tour complet');
        lapTimes.push(lastLap);
      }
      if (completed === laps) break;
      assert.equal(module._f1_step(handle, input.throttle, input.brake, input.steering), 1);
    }
    assert.equal(lapTimes.length, laps);
    assert.equal(pilot.telemetry.bestLap, Math.min(...lapTimes));
    assert.ok(brakes, 'Le pilote doit freiner');
    assert.ok(maxError < (displaced ? 2.1 : 1.2), 'L’erreur latérale dépasse le seuil du scénario');
    if (displaced) assert.ok(recovered, 'La récupération doit ramener le pilote sur l’axe en moins de 5 s');
    const times = lapTimes.map((time) => time.toFixed(3)).join(', ');
    console.log(`${track.name}${displaced ? ' (départ décalé)' : ''} · ${times} s · écart maximal ${maxError.toFixed(3)} m · pointe ${maxSpeed.toFixed(1)} km/h · 0 contact`);
  } finally {
    module._f1_destroy(handle);
  }
}

for (const circuit of ['monza', 'spa', 'silverstone', 'jeddah']) {
  const track = JSON.parse(await readFile(new URL(`data/circuits/${circuit}/2024/circuit.json`, root), 'utf8'));
  run(track, circuit === 'monza' ? 3 : 1);
  if (circuit === 'monza') run(track, 1, true);
}

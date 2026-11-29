import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import createModule from '../../frontend/src/physics/generated/f1_engine.mjs';
import { baselineLine, sectorDistances, geometryObservations, gridPose, projectPosition, pursuitSteering, racingLine, ReferenceDriver, startingPose } from '../../frontend/src/physics/referenceDriver.ts';
import { manualControls } from '../../frontend/src/physics/manualControls.ts';
import { NeuralRoute } from '../../frontend/src/physics/neuralRoute.ts';
import { trackSurroundings } from '../../frontend/src/trackSurroundings.ts';

const root = new URL('../../', import.meta.url);
const binary = await readFile(new URL('frontend/src/physics/generated/f1_engine.wasm', root));
const module = await createModule({ wasmBinary: binary });
assert.equal(module._f1_abi_version(), 14);

function loadTrack(handle, track) {
  const { left_boundary, right_boundary } = track.geometry;
  const start = module._f1_track_buffer(handle, left_boundary.length, right_boundary.length) / Float64Array.BYTES_PER_ELEMENT;
  assert.ok(start);
  module.HEAPF64.set([...left_boundary, ...right_boundary].flat(), start);
  assert.equal(module._f1_set_track(handle, 2), 1);
  const { barriers } = trackSurroundings(track);
  const barrierStart = module._f1_barrier_buffer(handle, barriers.length) / Float64Array.BYTES_PER_ELEMENT;
  assert.ok(barrierStart);
  module.HEAPF64.set(barriers.flatMap(({ a, b }) => [...a, ...b]), barrierStart);
  assert.equal(module._f1_set_barriers(handle), 1);
}

function snapshot(handle) {
  const start = module._f1_snapshot(handle) / Float64Array.BYTES_PER_ELEMENT;
  const values = module.HEAPF64.subarray(start, start + module._f1_snapshot_size());
  const [tick, time, x, y, heading, forward, lateral, , , , , , , drag, rolling] = values;
  return {
    tick, time, x, y, heading, forward, lateral, drag, rolling, yawRate: values[7],
    throttle: values[8], brake: values[9], steering: values[10], tyres: values[71] ? { grip: values[77] } : undefined,
    brakeForce: values[12], downforce: values[15], accelerationX: values[18], accelerationY: values[19],
    terrain: { outside: values[84], grip: values[85] },
    lateralTyreForce: values[22] * Math.sin(values[10]) + values[23] * Math.cos(values[10]) + values[24],
    frontAxle: values[25], rearAxle: values[26], contact: Boolean(values[28]), collisions: values[36],
  };
}

function run(track, laps, displaced = false, neural, candidate) {
  const { x, y, heading } = startingPose(track);
  const offset = displaced ? 1.95 : 0;
  const handle = module._f1_create(
    x + offset * Math.sin(heading), y - offset * Math.cos(heading), heading - (displaced ? 0.18 : 0),
  );
  assert.ok(handle);
  try {
    loadTrack(handle, track);
    const pilot = new ReferenceDriver(track, neural, undefined, undefined, candidate);
    const lapTimes = [];
    let brakes = false;
    let recovered = false;
    let maxError = 0;
    let maxSpeed = 0;
    let speedSum = 0;
    let squaredError = 0;
    let brakingSteps = 0;
    let samples = 0;
    let learnedDecisions = 0;
    let guardedDecisions = 0;
    const gates = sectorDistances(track);
    let marks = [];
    const blankSignals = () => gates.map(() => ({ minimum: Infinity }));
    let signals = blankSignals();
    let splits = [], sectorSignals = [];
    let lastDecision = { time: 0, distance: 0 };
    let lapClock = 0;
    const maggotts = track.segments.find(({ name }) => name === 'Maggotts');
    const chapel = track.segments.filter(({ name }) => name === 'Chapel Curve').at(-1);
    const cornerLoads = { left: 0, right: 0, sign: 0, reversals: 0, force: 0 };
    for (let tick = 0; tick <= 750 * 60; tick++) {
      const state = snapshot(handle);
      const input = pilot.drive(state);
      const { status, lateralError, progress, laps: completed, lastLap } = pilot.telemetry;
      assert.equal(state.collisions, 0, `${track.name}, contact à ${state.time} s`);
      assert.equal(state.terrain.outside, 0, `${track.name}, sortie de piste à ${state.time} s`);
      assert.notEqual(status, 'blocked', `${track.name}, pilote bloqué à ${state.time} s`);
      if (displaced && state.time < 5 && status === 'tracking'
        && Math.abs(lateralError - racingLine(track).offset(pilot.telemetry.station)) < 0.25) recovered = true;
      if (input.brake > 0.03) brakes = true;
      if (tick % 3 === 0 && pilot.telemetry.neural) {
        if (pilot.telemetry.neural.correction === 'none') learnedDecisions++;
        else guardedDecisions++;
      }
      maxError = Math.max(maxError, Math.abs(lateralError));
      const speedKmh = 3.6 * Math.hypot(state.forward, state.lateral);
      const sector = marks.length;
      const signal = signals[sector];
      signal.minimum = Math.min(signal.minimum, speedKmh / 3.6);
      if (signal.brakeAt === undefined && state.brake > 0.18) signal.brakeAt = progress - lapTimes.length * track.length_m;
      if (state.tick % 3 === 0) {
        const gate = lapTimes.length * track.length_m + gates[sector];
        if (sector < gates.length - 1 && progress >= gate && progress > lastDecision.distance) {
          marks.push(lastDecision.time + (state.time - lastDecision.time) * (gate - lastDecision.distance) / (progress - lastDecision.distance) - lapClock);
        }
        lastDecision = { time: state.time, distance: progress };
      }
      maxSpeed = Math.max(maxSpeed, speedKmh);
      speedSum += speedKmh;
      squaredError += lateralError * lateralError;
      brakingSteps += Number(state.brake > 0.05);
      samples++;
      if (maggotts && chapel && pilot.telemetry.station >= maggotts.start_m && pilot.telemetry.station < chapel.end_m) {
        const lateralG = state.accelerationY / 9.80665;
        cornerLoads.left = Math.max(cornerLoads.left, lateralG);
        cornerLoads.right = Math.max(cornerLoads.right, -lateralG);
        cornerLoads.force = Math.max(cornerLoads.force, Math.abs(state.lateralTyreForce));
        if (Math.abs(lateralG) >= 0.28) {
          const sign = Math.sign(lateralG);
          if (cornerLoads.sign && sign !== cornerLoads.sign) cornerLoads.reversals++;
          cornerLoads.sign = sign;
        }
      }
      if (completed > lapTimes.length) {
        assert.ok(lastLap > 60 && lastLap < 400, 'Le chrono doit correspondre à un tour complet');
        lapTimes.push(lastLap);
        splits = [...marks, lastLap].map((time, i) => time - (marks[i - 1] ?? 0));
        sectorSignals = signals.map(({ minimum, brakeAt }) => ({ minimum: Number(minimum.toFixed(3)),
          ...(brakeAt === undefined ? {} : { brakeAt: Number(brakeAt.toFixed(1)) }) }));
        marks = [];
        signals = blankSignals();
        lapClock += lastLap;
      }
      if (completed === laps) break;
      assert.equal(module._f1_step(handle, input.throttle, input.brake, input.steering), 1);
    }
    assert.equal(lapTimes.length, laps);
    assert.equal(pilot.telemetry.bestLap, Math.min(...lapTimes));
    assert.ok(brakes, 'Le pilote doit freiner');
    assert.ok(maxError > 0.7 && maxError < track.geometry.width_m / 2 - 1.15, 'La trajectoire doit laisser une marge au bord');
    assert.ok(maxSpeed > 250, 'La monoplace doit dépasser 250 km/h en pointe sur le sec');
    if (displaced) assert.ok(recovered, 'La récupération doit ramener le pilote sur la trajectoire en moins de 5 s');
    if (neural) {
      assert.ok(learnedDecisions > 100, 'Le réseau doit modifier les décisions en boucle fermée');
      assert.ok(guardedDecisions > 100, 'Les corrections du pilote de référence doivent intervenir et être visibles');
    }
    const times = lapTimes.map((time) => time.toFixed(3)).join(', ');
    const decisions = neural ? ` · ${neural.driver} · ${learnedDecisions} cibles neuronales · ${guardedDecisions} corrigées` : '';
    if (!candidate) console.log(`${track.name}${displaced ? ' (départ décalé)' : ''} · ${times} s · écart maximal ${maxError.toFixed(3)} m · pointe ${maxSpeed.toFixed(1)} km/h · 0 contact${decisions}`);
    if (maggotts && chapel) {
      const { left, right, reversals, force } = cornerLoads;
      assert.ok(left > 0.45 && right > 0.45 && reversals >= 3 && force > 4000, 'Les forces doivent alterner dans Maggotts–Becketts–Chapel');
      if (!candidate) console.log(`  Maggotts–Becketts–Chapel · ${left.toFixed(3)} g vers la gauche · ${right.toFixed(3)} g vers la droite · ${(force / 1000).toFixed(3)} kN · ${reversals} inversions`);
    }
    const rounded = (value) => Number(value.toFixed(4));
    return { lap_s: rounded(lapTimes[0]), flying_lap_s: lapTimes.length > 1 ? rounded(lapTimes.at(-1)) : null,
      flying_sectors_s: splits.map(rounded), flying_sector_signals: sectorSignals,
      mean_speed_kmh: rounded(speedSum / samples), peak_speed_kmh: rounded(maxSpeed),
      max_offset_m: rounded(maxError), rms_offset_m: rounded(Math.sqrt(squaredError / samples)),
      brake_fraction: rounded(brakingSteps / samples), contacts: 0, applied: learnedDecisions, corrected: guardedDecisions };
  } finally {
    module._f1_destroy(handle);
  }
}

async function readTrack(circuit) {
  return JSON.parse(await readFile(new URL(`data/circuits/${circuit}/2024/circuit.json`, root), 'utf8'));
}

function jeddahManualCorner(track) {
  // Entrée et sortie de T1 sur la géométrie partagée de Jeddah, en mètres depuis la ligne de contrôle.
  const pose = gridPose(track, 411, 0);
  const car = module._f1_create_experiment(pose.x, pose.y, pose.heading, 60 / 3.6, 798, 550000, 1, 120);
  const weather = module._f1_weather_create(1, 0, 2024, 0);
  assert.ok(car && weather);
  try {
    loadTrack(car, track);
    assert.equal(module._f1_weather_apply(weather, car, 0), 1);
    let station = 411;
    let minimum = Infinity;
    let fullSteering = 0;
    for (let tick = 0; tick < 600 && station < 468; tick++) {
      const frame = snapshot(car);
      assert.equal(frame.collisions, 0, 'Contact au premier virage de Jeddah');
      assert.equal(frame.terrain.outside, 0, 'Sortie de piste au premier virage de Jeddah');
      station = projectPosition(track, frame.x, frame.y, station).station;
      const speed = Math.hypot(frame.forward, frame.lateral);
      if (station >= 435 && station <= 455) {
        minimum = Math.min(minimum, speed * 3.6);
        fullSteering = Math.max(fullSteering, Math.abs(frame.steering));
      }
      const towardCorner = pursuitSteering(frame, racingLine(track).sample(station + 6), speed);
      const keys = new Set();
      if (towardCorner > 0.022) keys.add('ArrowLeft');
      if (towardCorner < -0.022) keys.add('ArrowRight');
      if (speed * 3.6 < 60) keys.add('ArrowUp');
      const input = manualControls(frame, keys);
      assert.equal(module._f1_step(car, input.throttle, input.brake, input.steering), 1);
    }
    assert.ok(station >= 468 && minimum >= 55 && minimum <= 61 && fullSteering > 0.20,
      'Le clavier doit passer T1 à environ 60 km/h avec une marge de braquage');
    console.log(`Jeddah T1 au clavier · minimum ${minimum.toFixed(1)} km/h · braquage ${fullSteering.toFixed(3)} rad · 0 contact`);
  } finally {
    module._f1_weather_destroy(weather);
    module._f1_destroy(car);
  }
}

function manualBraking(rain, from = 200, to = 80) {
  const car = module._f1_create_experiment(0, 0, 0, from / 3.6, 798, 550000, 1, 120);
  const weather = module._f1_weather_create(1, 4, 2024, rain);
  assert.ok(car && weather);
  const keys = new Set(['ArrowDown']);
  try {
    assert.equal(module._f1_weather_apply(weather, car, 0), 1);
    const first = manualControls(snapshot(car), keys);
    assert.ok(first.brake > 0 && first.brake <= 0.20 && first.throttle === 0);
    let previousForce = 0;
    let peakG = 0;
    let previous = snapshot(car);
    for (let tick = 0; tick < 600; tick++) {
      const frame = snapshot(car);
      peakG = Math.max(peakG, -frame.accelerationX / 9.80665);
      if (frame.forward <= to / 3.6) {
        const crossing = (previous.forward - to / 3.6) / (previous.forward - frame.forward);
        return { distance: previous.x + crossing * (frame.x - previous.x), time: previous.time + crossing / 60, peakG };
      }
      const input = manualControls(frame, keys);
      assert.equal(input.steering, 0);
      if (tick < 4) assert.ok(frame.brakeForce >= previousForce, 'La pression doit monter progressivement');
      previousForce = frame.brakeForce;
      previous = frame;
      assert.equal(module._f1_step(car, input.throttle, input.brake, input.steering), 1);
    }
    throw new Error(`Le freinage clavier doit atteindre ${to} km/h.`);
  } finally {
    module._f1_weather_destroy(weather);
    module._f1_destroy(car);
  }
}

function manualTurn(rain, kmh = 220, stick) {
  const car = module._f1_create_experiment(0, 0, 0, kmh / 3.6, 798, 550000, 1, 120);
  const weather = module._f1_weather_create(1, 4, 2024, rain);
  assert.ok(car && weather);
  const keys = new Set(stick === undefined ? ['ArrowUp', 'ArrowLeft'] : ['ArrowUp']);
  try {
    assert.equal(module._f1_weather_apply(weather, car, 0), 1);
    let slip = 0;
    let turnIn = 0;
    for (let tick = 0; tick < 105; tick++) {
      if (tick === 45) keys.delete('ArrowLeft');
      const frame = snapshot(car);
      if (tick === 12) turnIn = frame.heading;
      const angle = Math.abs(Math.atan2(frame.lateral, frame.forward));
      slip = Math.max(slip, angle);
      const pad = stick === undefined || tick >= 45 ? undefined : { axes: [-stick], buttons: [] };
      const input = manualControls(frame, keys, pad);
      assert.equal(module._f1_step(car, input.throttle, input.brake, input.steering), 1);
    }
    const end = snapshot(car);
    assert.ok(Math.abs(end.yawRate) < 0.03, 'Le volant doit se recentrer après relâchement.');
    assert.ok(slip < (kmh < 90 ? 0.13 : 0.07), `Le braquage à ${kmh} km/h doit conserver une dérive modérée.`);
    return { heading: end.heading, slip, turnIn };
  } finally {
    module._f1_weather_destroy(weather);
    module._f1_destroy(car);
  }
}

const circuitIds = ['monza', 'spa', 'silverstone', 'jeddah'];
const compareIndex = process.argv.indexOf('--compare');
const optimizeIndex = process.argv.indexOf('--optimize');
if (optimizeIndex >= 0) {
  const shapes = [baselineLine,
    { ...baselineLine, clearance: 3.1, centering: 0.24 },
    { ...baselineLine, clearance: 2.65, centering: 0.18, spans: [2, 6], weights: [0.95, 0.90] },
    { ...baselineLine, clearance: 2.45, centering: 0.14, spans: [2, 7], weights: [1.05, 0.76] }];
  const shared = shapes.flatMap((shape) => [0, 0.0009, 0.00155].flatMap((brakeAero) => [
    { ...shape, brakeAero }, { ...shape, brakeAero, lateralBase: 14.6, lateralAero: 0.00255 },
    { ...shape, brakeAero, lateralBase: 15.7, lateralAero: 0.0030 },
  ]));
  const selected = {};
  const current = JSON.parse(await readFile(new URL('frontend/src/physics/models/line-settings.json', root), 'utf8'));
  for (const circuit of circuitIds) {
    const track = await readTrack(circuit);
    const baseline = current[circuit] ?? baselineLine;
    const adjustments = [-0.12, 0, 0.12].flatMap((clearance) => [-0.035, 0, 0.035].flatMap((centering) =>
      [0, 0.00022].map((brakeAero) => ({ ...baseline, clearance: baseline.clearance + clearance,
        centering: baseline.centering + centering, brakeAero: baseline.brakeAero + brakeAero }))));
    const candidates = [...new Map([baseline, ...shared, ...adjustments].map((candidate) => [JSON.stringify(candidate), candidate])).values()];
    let best;
    let previous;
    let accepted = 0;
    for (const candidate of candidates) {
      try {
        const result = run(track, 2, false, undefined, candidate);
        previous ??= result.flying_lap_s;
        accepted++;
        if (!best || result.flying_lap_s < best.result.flying_lap_s) best = { candidate, result };
      } catch (error) {
        if (error.code !== 'ERR_ASSERTION') throw error;
      }
    }
    assert.ok(best);
    selected[circuit] = best.candidate;
    console.log(`${circuit} · ${accepted}/${candidates.length} trajectoires admissibles · ${previous} → ${best.result.flying_lap_s} s · ${JSON.stringify(best.candidate)}`);
  }
  if (process.argv[optimizeIndex + 1]) await writeFile(process.argv[optimizeIndex + 1], JSON.stringify(selected, null, 2) + '\n');
} else if (process.argv.includes('--neural') || compareIndex >= 0) {
  const require = createRequire(new URL('frontend/package.json', root));
  const { env, InferenceSession, Tensor } = require('onnxruntime-web');
  env.wasm.numThreads = 1;
  const modelFolder = new URL('frontend/src/physics/models/', root);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', modelFolder), 'utf8'));
  const monza = await readTrack('monza');
  const heldOut = await readTrack('jeddah');
  const circuits = [monza, await readTrack('spa'), await readTrack('silverstone'), heldOut];
  const benchmark = { schema_version: 2, dataset: manifest.dataset,
    model_hashes: Object.fromEntries(Object.entries(manifest.models).map(([code, model]) => [code, model.onnx.sha256])),
    circuits: Object.fromEntries(circuits.map((track) => [track.id, { baseline: null, profiles: {} }])) };
  if (compareIndex >= 0) {
    for (const track of circuits) benchmark.circuits[track.id].baseline = run(track, 2);
  }
  for (const [driver, model] of Object.entries(manifest.models)) {
    const binary = await readFile(new URL(`${driver}.onnx`, modelFolder));
    assert.equal(createHash('sha256').update(binary).digest('hex'), model.onnx.sha256);
    const session = await InferenceSession.create(binary, { executionProviders: ['wasm'] });
    try {
      const fixture = model.onnx.check;
      const check = await session.run({ observations: new Tensor('float32', fixture.observations, [1, fixture.observations.length]) });
      for (const [index, value] of check.predictions.data.entries()) {
        assert.ok(Math.abs(value - fixture.predictions[index]) < 0.0001, `Parité export ${driver}`);
      }
      for (const track of compareIndex >= 0 ? circuits : driver === 'VER' ? [monza, heldOut] : [monza]) {
        const { values, step, count } = geometryObservations(track, manifest.offsets_m, manifest.smoothing_m);
        const outputs = await session.run({ observations: new Tensor('float32', values, [count, manifest.architecture[0]]) });
        const route = new NeuralRoute(driver, manifest, 0, step, values,
          Object.fromEntries(Object.entries(outputs).map(([name, tensor]) => [name, tensor.data])));
        benchmark.circuits[track.id].profiles[driver] = run(track, compareIndex >= 0 ? 2 : 1, false, route);
      }
    } finally {
      await session.release();
    }
  }
  if (compareIndex >= 0) {
    const path = process.argv[compareIndex + 1];
    if (path) await writeFile(path, JSON.stringify(benchmark) + '\n', 'utf8');
  }
} else {
  for (const circuit of circuitIds) {
    const track = await readTrack(circuit);
    run(track, circuit === 'monza' ? 3 : 1);
    if (circuit === 'monza') run(track, 1, true);
    if (circuit === 'jeddah') jeddahManualCorner(track);
  }
  const dry = manualBraking(0).distance;
  const wet = manualBraking(0.90).distance;
  assert.ok(dry > 55 && dry < 105 && wet > dry * 1.18 && wet < 200);
  console.log(`Freinage clavier de 200 à 80 km/h · ${dry.toFixed(1)} m sur sec · ${wet.toFixed(1)} m sous forte pluie, pneus Medium`);
  const jeddahBrake = manualBraking(0, 325, 116);
  assert.ok(Math.abs(jeddahBrake.distance - 115) <= 4, 'Le freinage plat de 325 à 116 km/h doit approcher la référence Brembo à Jeddah.');
  assert.ok(Math.abs(jeddahBrake.peakG - 4.5) < 0.65);
  console.log(`Essai sec 325 à 116 km/h · ${jeddahBrake.distance.toFixed(1)} m · ${jeddahBrake.time.toFixed(2)} s · ${jeddahBrake.peakG.toFixed(2)} g au maximum`);
  const slow = manualTurn(0, 75);
  const slowWet = manualTurn(0.90, 75);
  assert.ok(slow.heading < 0.85 && slowWet.heading < slow.heading, 'Le lacet doit rester contrôlé à la sortie d’un virage lent.');
  const middle = manualTurn(0, 120);
  const padSmall = manualTurn(0, 120, 0.30), padLarge = manualTurn(0, 120, 0.55);
  assert.ok(middle.turnIn > 0.053 && middle.heading > 0.32, 'Le clavier doit répondre dès l’entrée en courbe à 120 km/h.');
  assert.equal(manualTurn(0, 120, 0.07).heading, 0);
  assert.ok(padSmall.heading > 0.08 && padLarge.heading > padSmall.heading && padLarge.heading < middle.heading,
    'Le stick doit braquer progressivement après la zone morte.');
  console.log(`Braquage clavier à 120 km/h · cap ${(180 * middle.turnIn / Math.PI).toFixed(1)}° après 0,2 s`);
  const dryTurn = manualTurn(0);
  const wetTurn = manualTurn(0.90);
  assert.ok(dryTurn.heading > 0.15 && dryTurn.heading < 0.32 && wetTurn.heading > 0.075 && wetTurn.heading < dryTurn.heading);
  console.log(`Braquage clavier à 220 km/h · cap ${(180 * dryTurn.heading / Math.PI).toFixed(1)}° sur sec · ${(180 * wetTurn.heading / Math.PI).toFixed(1)}° sous forte pluie`);
  const fast = manualTurn(0, 290);
  assert.ok(fast.heading > 0.18 && fast.heading < 0.33, 'Le braquage doit utiliser l’appui disponible à 290 km/h.');
  console.log(`Braquage clavier à 290 km/h · cap ${(180 * fast.heading / Math.PI).toFixed(1)}° sur sec`);
}

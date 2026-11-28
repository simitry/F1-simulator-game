import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gridPose } from '../../frontend/src/physics/referenceDriver.ts';

const current = new URL('../../frontend/src/physics/generated/f1_engine.mjs', import.meta.url);
const baseline = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : undefined;
const circuit = JSON.parse(await readFile(new URL('../../data/circuits/jeddah/2024/circuit.json', import.meta.url), 'utf8'));
const { left_boundary: left, right_boundary: right } = circuit.geometry;

async function lane(url) {
  const { default: load } = await import(url.href);
  const binary = new URL(url);
  binary.pathname = binary.pathname.replace(/\.mjs$/, '.wasm');
  const engine = await load({ wasmBinary: await readFile(binary) });
  const grid = [310, 550, 2900, 5000].map((station) => {
    const pose = gridPose(circuit, station, 0);
    const handle = engine._f1_create(pose.x, pose.y, pose.heading);
    assert.ok(handle);
    const buffer = engine._f1_track_buffer(handle, left.length, right.length) / 8;
    engine.HEAPF64.set([...left, ...right].flat(), buffer);
    assert.equal(engine._f1_set_track(handle, 0), 1);
    return handle;
  });
  return { engine, grid, times: [] };
}

const versions = await Promise.all((baseline ? [baseline, current] : [current]).map(lane));
try {
  for (let round = 0; round < 8; round++) {
    const order = round % 2 === 0 ? versions : [...versions].reverse();
    for (const { engine, grid, times } of order) {
      const start = performance.now();
      for (let tick = 0; tick < 6000; tick++) engine._f1_group_step(...grid);
      if (round > 0) times.push(performance.now() - start);
    }
  }
  function snapshot({ engine, grid }, index) {
    const start = engine._f1_snapshot(grid[index]) / 8;
    return Array.from(engine.HEAPF64.subarray(start, start + engine._f1_snapshot_size()));
  }
  let sharedFields;
  if (baseline) {
    sharedFields = Math.min(...versions.map(({ engine }) => engine._f1_snapshot_size()));
    for (let index = 0; index < 4; index++) {
      assert.deepEqual(snapshot(versions[0], index).slice(0, sharedFields), snapshot(versions[1], index).slice(0, sharedFields));
    }
  }
  const medians = versions.map(({ times }) => times.sort((a, b) => a - b)[3]);
  if (baseline) console.log(`Référence ${medians[0].toFixed(1)} ms · gain ×${(medians[0] / medians[1]).toFixed(2)} · ${sharedFields} champs communs identiques.`);
  console.log(`Moteur courant · ${medians.at(-1).toFixed(1)} ms pour 6 000 pas en groupe à Jeddah.`);
} finally {
  for (const { engine, grid } of versions) grid.forEach((handle) => engine._f1_destroy(handle));
}

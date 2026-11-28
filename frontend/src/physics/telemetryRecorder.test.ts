import { expect, test } from 'vitest';
import { monzaCircuit } from '../circuits';
import { defaultSandbox, parseSandbox } from './sandboxConfig';
import { channel, columns, exportTelemetry, TelemetryRecorder } from './telemetryRecorder';
import type { VehicleSnapshot } from './wasmTypes';

test('valide les scénarios versionnés selon les dimensions du circuit', () => {
  const setup = defaultSandbox('monza');
  expect(parseSandbox(JSON.parse(JSON.stringify(setup)), monzaCircuit)).toEqual(setup);
  expect(() => parseSandbox({ ...setup, station: 7000 }, monzaCircuit)).toThrow();
  expect(() => parseSandbox({ ...setup, decisionHz: 17 }, monzaCircuit)).toThrow();
  expect(() => parseSandbox({ ...setup, rain: null }, monzaCircuit)).toThrow();
  expect(() => parseSandbox(defaultSandbox('jeddah'), monzaCircuit)).toThrow();
});

test('borne la mémoire, garde les données manquantes et archive un essai séparément', () => {
  const recorder = new TelemetryRecorder(2);
  const setup = { mode: 'sandbox', scenario: defaultSandbox('monza') };
  const frame = { tick: 0, time: 0, x: 2, y: 3, forward: 40, lateral: 0, throttle: 0, brake: 1, steering: 0,
    accelerationX: -9, accelerationY: 0, forceX: -7182, forceY: 0, collisionCount: 0 } as VehicleSnapshot;
  recorder.begin(setup);
  for (const tick of [0, 6, 12, 12]) recorder.sample('solo', { ...frame, tick, time: tick / 60 }, tick);
  const result = recorder.read()[0];
  expect(result.traces[0].samples.map((row) => row[channel.tick])).toEqual([6, 12]);
  expect(result.traces[0].samples[0][channel.rain_fraction]).toBeNull();
  expect(result.traces[0].samples[0]).toHaveLength(columns.length);
  const json = JSON.parse(exportTelemetry(monzaCircuit, result, 'json'));
  expect(json.source).toBe('simulation');
  expect(json.setup.scenario).toEqual(setup.scenario);
  const csv = exportTelemetry(monzaCircuit, result, 'csv');
  expect(csv).toContain('simulation,monza,2024,solo,6,0.1,6,2,3,40');
  recorder.begin({ mode: 'demo' });
  recorder.sample('solo', frame, 0);
  expect(recorder.read().map(({ number }) => number)).toEqual([2, 1]);
});

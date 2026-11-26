import { expect, test } from 'vitest';
import { audibleVolume, initialAudioSettings, listenerMix, SoundEvents, soundTelemetry, type SoundFrame } from './acoustics';

const frame = (sample: Partial<SoundFrame> = {}): SoundFrame => ({
  tick: 0, x: 0, y: 0, heading: 0, forward: 0, lateral: 0, yawRate: 0, steering: 0,
  frontAxle: 1.75, rearAxle: 1.85, throttle: 0, driveForce: 0, brakeForce: 0, ...sample,
});

test('fait monter le régime et distingue la fréquence des V8 et V10', () => {
  const idle = soundTelemetry(frame(), 'map', 'v8');
  const moving = frame({ forward: 22, throttle: 1, driveForce: 8700 });
  const v8 = soundTelemetry(moving, 'map', 'v8');
  const v10 = soundTelemetry(moving, 'map', 'v10');
  expect(v8.rpm).toBeGreaterThan(idle.rpm);
  expect(v8.load).toBeGreaterThan(idle.load);
  expect(v8.gear).toBe('1');
  expect(v8.firingHz).toBeCloseTo(v8.rpm * 4 / 60, 5);
  expect(v10.firingHz / v8.firingHz).toBeCloseTo(1.25);
  expect(listenerMix('aerial').attenuation).toBeLessThan(listenerMix('chase').attenuation);
  expect(listenerMix('cockpit').cutoff).toBeLessThan(listenerMix('chase').cutoff);
});

test('module les pneus selon le glissement et sépare les catégories du mixage', () => {
  const straight = soundTelemetry(frame({ forward: 18 }), 'map', 'v8');
  const corner = soundTelemetry(frame({ forward: 18, lateral: 2.2, yawRate: 0.25, brakeForce: 4500 }), 'map', 'v8');
  expect(straight.roll).toBeGreaterThan(0);
  expect(straight.squeal).toBe(0);
  expect(corner.squeal).toBeGreaterThan(0.6);
  const mix = { ...initialAudioSettings, solo: 'tyres' as const };
  expect(audibleVolume(mix, 'tyres')).toBe(initialAudioSettings.groups.tyres);
  expect(audibleVolume(mix, 'engine')).toBe(0);
});

test('dédoublonne les impacts et les rapports, puis oublie la session au retour au départ', () => {
  const events = new SoundEvents();
  const contact = { x: 0, y: -4, normalX: 0, normalY: 1, penetration: 0.01, impulseX: 300, impulseY: 11000 };
  events.read(frame({ tick: 24, forward: 20 }));
  const next = frame({ tick: 25, forward: 29 });
  expect(events.read(next)).toEqual([{ kind: 'upshift', tick: 25, from: '1', to: '2' }]);
  expect(events.read(next)).toEqual([]);
  expect(events.read(frame({ tick: 35, forward: 20 }))[0]?.kind).toBe('downshift');
  const hit = events.read(frame({ tick: 36, contact }));
  expect(hit[0]).toMatchObject({ kind: 'impact', pan: 1, tick: 36 });
  expect(events.read(frame({ tick: 37, contact }))).toEqual([]);
  expect(events.read(frame({ tick: 0 }))).toEqual([]);
  expect(events.read(frame({ tick: 1, contact: { ...contact, impulseX: 10, impulseY: 10 } }))).toEqual([]);
  expect(events.read(frame({ tick: 2, contact }))).toHaveLength(1);
});

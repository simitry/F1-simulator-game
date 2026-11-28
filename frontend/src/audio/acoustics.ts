import type { VehicleSnapshot } from '../physics/wasmTypes';
import { cameraRigs, type CircuitCamera } from '../scene/cameraViews';
import { estimatedTransmission } from '../scene/vehiclePresentation';

export const engineProfiles = {
  v8: { label: 'V8 atmosphérique', cylinders: 8 },
  v10: { label: 'V10 atmosphérique', cylinders: 10 },
} as const;

export type EngineProfile = keyof typeof engineProfiles;
export type SoundGroup = 'engine' | 'tyres' | 'contacts' | 'wind';

export const groupLabels: Record<SoundGroup, string> = {
  engine: 'Moteur et rapports', tyres: 'Pneus', contacts: 'Contacts', wind: 'Vent',
};

export const soundGroups = Object.keys(groupLabels) as SoundGroup[];

export interface AudioSettings {
  profile: EngineProfile;
  master: number;
  groups: Record<SoundGroup, number>;
  solo: SoundGroup | 'all';
}

export const initialAudioSettings: AudioSettings = {
  profile: 'v8', master: 0.55, groups: { engine: 0.85, tyres: 0.7, contacts: 0.8, wind: 0.35 }, solo: 'all',
};

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export type SoundFrame = Pick<VehicleSnapshot, 'tick' | 'x' | 'y' | 'heading' | 'forward' | 'lateral'
  | 'yawRate' | 'steering' | 'frontAxle' | 'rearAxle' | 'throttle' | 'driveForce' | 'brakeForce' | 'contact'>;

export function audibleVolume(settings: AudioSettings, group: SoundGroup) {
  return settings.solo === 'all' || settings.solo === group ? settings.groups[group] : 0;
}

export function listenerMix(camera: CircuitCamera) {
  const distance = camera === 'map' ? 16 : camera === 'follow' ? 12 : Math.hypot(...cameraRigs[camera].position);
  return { distance, attenuation: 1 / (1 + distance / 23), cutoff: camera === 'cockpit' ? 2400 : camera === 'aerial' ? 3900 : 6700 };
}

export function soundTelemetry(frame: SoundFrame, camera: CircuitCamera, profile: EngineProfile) {
  const transmission = estimatedTransmission(frame.forward, frame.throttle);
  const speed = Math.hypot(frame.forward, frame.lateral);
  const referenceSpeed = Math.max(5, Math.abs(frame.forward));
  const frontSlip = frame.steering * frame.forward / referenceSpeed
    - Math.atan2(frame.lateral + frame.frontAxle * frame.yawRate, referenceSpeed);
  const rearSlip = -Math.atan2(frame.lateral - frame.rearAxle * frame.yawRate, referenceSpeed);
  const slip = Math.max(Math.abs(frontSlip), Math.abs(rearSlip));
  const contact = frame.contact;
  const scrape = contact ? Math.abs(contact.impulseX * contact.normalY - contact.impulseY * contact.normalX) : 0;
  return {
    ...transmission, ...listenerMix(camera), speed, slip,
    firingHz: transmission.rpm / 60 * engineProfiles[profile].cylinders / 2,
    load: clamp01(0.65 * Math.abs(frame.throttle) + 0.35 * Math.abs(frame.driveForce) / 13000),
    roll: clamp01(speed / 60),
    squeal: clamp01((slip - 0.018) / 0.12 + frame.brakeForce / 52000) * clamp01((speed - 1) / 11),
    scrape: clamp01(scrape / 1500),
  };
}

export type SoundEvent =
  | { kind: 'upshift' | 'downshift'; tick: number; from: string; to: string }
  | { kind: 'impact'; tick: number; impulse: number; pan: number; x: number; y: number };

export class SoundEvents {
  private tick = -1;
  private gear = 'N';
  private shiftAt = -Infinity;
  private impactAt = -Infinity;

  reset() {
    this.tick = -1;
    this.gear = 'N';
    this.shiftAt = -Infinity;
    this.impactAt = -Infinity;
  }

  read(frame: SoundFrame): SoundEvent[] {
    if (frame.tick === this.tick) return [];
    if (frame.tick < this.tick) this.reset();
    const events: SoundEvent[] = [];
    const { gear } = estimatedTransmission(frame.forward, frame.throttle);
    if (this.tick >= 0 && Number.isInteger(Number(gear)) && Number.isInteger(Number(this.gear))
      && gear !== this.gear && frame.tick - this.shiftAt >= 8) {
      events.push({ kind: Number(gear) > Number(this.gear) ? 'upshift' : 'downshift', tick: frame.tick, from: this.gear, to: gear });
      this.shiftAt = frame.tick;
    }
    const contact = frame.contact;
    if (this.tick >= 0 && contact && frame.tick - this.impactAt >= 10) {
      const impulse = Math.hypot(contact.impulseX, contact.impulseY);
      if (impulse >= 220) {
        const sideways = Math.sin(frame.heading) * (contact.x - frame.x) - Math.cos(frame.heading) * (contact.y - frame.y);
        const pan = 2 * clamp01(0.5 + sideways / 8) - 1;
        events.push({ kind: 'impact', tick: frame.tick, impulse, pan, x: contact.x, y: contact.y });
        this.impactAt = frame.tick;
      }
    }
    this.tick = frame.tick;
    this.gear = gear;
    return events;
  }
}

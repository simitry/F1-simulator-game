import { clamp } from './referenceDriver';
import type { PitBox, PitLane } from './pitLane';
import { driverProfile, type RaceCode } from './roster';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';
import type { WasmEngine } from './wasmEngine';

export type PitPhase = 'Voie des stands' | 'Changement de pneus' | 'Sortie des stands';
export type PitVisual = { code: RaceCode; frame: VehicleSnapshot; pit?: PitPhase | 'Entrée prévue';
  serviceTime?: number; serviceProgress?: number; servicingWing?: boolean; distanceToBox?: number; repairing?: boolean;
  nextCompound?: number; automatic?: boolean };

export const holdAtBox = { throttle: 0, brake: 1, steering: 0 };

export function stopDuration(frame: VehicleSnapshot, repair: boolean) {
  if (!repair || !frame.damage) return 168;
  const { frontWing, suspension, powertrain } = frame.damage;
  return Math.max(suspension, powertrain) > 0.01 ? 720 : frontWing > 0.01 ? 420 : 168;
}

export function serviceMotion(time?: number) {
  const clock = time ?? -1;
  return {
    tyre: clamp(Math.min((clock - 0.28) / 0.45, (2.67 - clock) / 0.44), 0, 1),
    remove: clamp((clock - 0.84) / 0.50, 0, 1),
    fit: clamp((clock - 1.52) / 0.50, 0, 1),
    wing: clamp(Math.min((clock - 0.35) / 1.0, (5.90 - clock) / 0.95), 0, 1),
    wheelOff: clock >= 1.00 && clock < 1.98,
    wingOff: clock >= 1.25 && clock < 4.50,
  };
}

export class ManualPit {
  private status: PitPhase = 'Voie des stands';
  private arrival?: number;
  private duration = 168;
  private wing = false;
  private compound = 1;
  private manualExit = false;
  private readonly box: PitBox;
  private location: ReturnType<PitLane['locate']>;

  private constructor(private readonly lane: PitLane, private readonly code: RaceCode,
    location: ReturnType<PitLane['locate']>) {
    this.box = lane.garageFor(driverProfile(code).team);
    this.location = location;
    if (location.along > this.box.along + 1) this.status = 'Sortie des stands';
  }

  static capture(lane: PitLane, entry: ReturnType<PitLane['locate']>, code: RaceCode, engine: WasmEngine) {
    engine.loadTrack(lane, 'pit');
    return new ManualPit(lane, code, entry);
  }

  command(frame: VehicleSnapshot, engine: WasmEngine): DriverInput | undefined {
    this.location = this.lane.locate(frame, this.location.segment);
    const { along } = this.location;
    if (this.status === 'Voie des stands' && this.lane.inBox(this.location, this.box) && Math.hypot(frame.forward, frame.lateral) < 0.55) {
      this.status = 'Changement de pneus';
      this.arrival = frame.tick;
      this.duration = stopDuration(frame, true);
      this.wing = (frame.damage?.frontWing ?? 0) > 0.01;
      const water = frame.tyres?.water ?? 0;
      this.compound = water >= 0.60 ? 4 : water >= 0.22 ? 3
        : (frame.tyres?.wear ?? 0) > 0.62 ? 2 : Math.min(frame.tyres?.compound ?? 1, 2);
    }
    if (this.status === 'Changement de pneus') {
      if (frame.tick - this.arrival! < this.duration) return holdAtBox;
      engine.setTyres(this.compound);
      if (this.duration > 168) engine.repairDamage();
      this.status = 'Sortie des stands';
    }
    this.manualExit ||= this.status === 'Sortie des stands' && this.lane.pastGarages(along);
    if (this.manualExit) return;
    const enteringBox = this.status === 'Voie des stands';
    const route = enteringBox || this.arrival !== undefined ? { box: this.box, leaving: !enteringBox, lateStop: enteringBox } : undefined;
    return this.lane.command(frame, this.location, enteringBox ? this.box.along : Infinity, Infinity, true, route).input;
  }

  get station() { return this.lane.station(this.location.along); }
  get complete() { return this.manualExit && this.lane.released(this.location.along); }

  view(frame: VehicleSnapshot): PitVisual {
    const serviceTime = this.status === 'Changement de pneus' ? (frame.tick - this.arrival!) / 60 : undefined;
    return { code: this.code, frame, pit: this.status, automatic: !this.manualExit, nextCompound: this.compound, repairing: serviceTime !== undefined && this.duration > 168,
      servicingWing: serviceTime !== undefined && this.wing,
      serviceTime, serviceProgress: serviceTime === undefined ? undefined : clamp(serviceTime * 60 / this.duration, 0, 1),
      distanceToBox: this.status === 'Voie des stands' ? this.box.along - this.location.along : undefined };
  }
}

import type { CircuitSection, CircuitTrack } from '../circuitMap';
import { projectPosition, wrap } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

const GRAVITY = 9.80665;
const MIN_SIGNIFICANT_G = 0.28;

export type CornerSample = Pick<VehicleSnapshot, 'time' | 'x' | 'y' | 'forward' | 'lateral' | 'accelerationY' |
  'frontTyreX' | 'frontTyreY' | 'rearTyreY' | 'steering' | 'collisionCount'>;

export interface CornerPass {
  started: number;
  duration: number;
  completed: boolean;
  leftG: number;
  rightG: number;
  tyreForce: number;
  minSpeed: number;
  maxSpeed: number;
  reversals: number;
  contacts: number;
}

interface Reading {
  pass: CornerPass;
  contactsBefore: number;
  side: number;
}

export function lateralAcceleration(sample: Pick<CornerSample, 'accelerationY'>) {
  return sample.accelerationY / GRAVITY;
}

export class CornerMonitor {
  private station: number;
  private active?: Reading;
  private previous?: CornerPass;
  private previousTime = 0;

  constructor(private readonly track: CircuitTrack, private readonly section: CircuitSection, station?: number) {
    this.station = station ?? (track.start_line ?? track.control_line).s_m;
  }

  sample(frame: CornerSample) {
    const prior = this.station;
    const station = projectPosition(this.track, frame.x, frame.y, prior).station;
    const delta = wrap(station - prior + this.track.length_m / 2, this.track.length_m) - this.track.length_m / 2;
    const { start_m: start, end_m: end } = this.section;
    const crossing = (gate: number) => this.previousTime + (frame.time - this.previousTime) * (gate - prior) / delta;
    if (delta > 0 && prior < start && station >= start && station < end) {
      this.active = { contactsBefore: frame.collisionCount, side: 0, pass: { started: crossing(start), duration: 0, completed: false,
        leftG: 0, rightG: 0, tyreForce: 0, minSpeed: Infinity, maxSpeed: 0, reversals: 0, contacts: 0 } };
    }
    const active = this.active;
    if (active && station >= start && station < end) {
      const g = lateralAcceleration(frame);
      const tyre = frame.frontTyreX * Math.sin(frame.steering) + frame.frontTyreY * Math.cos(frame.steering) + frame.rearTyreY;
      const speed = Math.hypot(frame.forward, frame.lateral) * 3.6;
      const pass = active.pass;
      pass.duration = frame.time - pass.started;
      pass.leftG = Math.max(pass.leftG, g);
      pass.rightG = Math.max(pass.rightG, -g);
      pass.tyreForce = Math.max(pass.tyreForce, Math.abs(tyre));
      pass.minSpeed = Math.min(pass.minSpeed, speed);
      pass.maxSpeed = Math.max(pass.maxSpeed, speed);
      pass.contacts = frame.collisionCount - active.contactsBefore;
      if (Math.abs(g) >= MIN_SIGNIFICANT_G) {
        const side = Math.sign(g);
        if (active.side && active.side !== side) pass.reversals++;
        active.side = side;
      }
    } else if (active) {
      if (delta > 0 && prior < end && station >= end) {
        active.pass.duration = crossing(end) - active.pass.started;
        active.pass.completed = true;
        this.previous = active.pass;
      }
      this.active = undefined;
    }
    this.station = station;
    this.previousTime = frame.time;
  }

  snapshot() {
    return this.active ? { ...this.active.pass } : this.previous;
  }
}

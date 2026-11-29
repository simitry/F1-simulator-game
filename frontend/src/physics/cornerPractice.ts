import type { CircuitSection, CircuitTrack } from '../circuitMap';
import { gridPose, projectPosition, timingOrigin, wrap } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

export function practiceSections(track: CircuitTrack): CircuitSection[] {
  if (track.id === 'jeddah') return [
    track.focusSection ?? { label: 'Virages 1–2', start_m: 425, end_m: 548 },
    { label: 'Premier enchaînement rapide', start_m: 870, end_m: 1110 },
    { label: 'Dernier virage', start_m: 5680, end_m: 5960 },
  ];
  const sections: CircuitSection[] = [];
  for (const { name, start_m, end_m } of track.segments ?? []) {
    if (!name || /straight|rettifilo di partenza|kemmel/i.test(name) || end_m - start_m >= 720) continue;
    const previous = sections.at(-1);
    if (previous?.label === name && previous.end_m === start_m) previous.end_m = end_m;
    else sections.push({ label: name, start_m, end_m });
  }
  return track.focusSection ? [track.focusSection, ...sections] : sections;
}

export type PracticeResult = { time: number; exitSpeed: number; brakeAt?: number; valid: boolean };
export type PracticeView = { label: string; time?: number; result?: PracticeResult; previous?: PracticeResult };

export class CornerPractice {
  readonly start: number;
  readonly pose;
  private station: number;
  private entry?: number;
  private time?: number;
  private brakeAt?: number;
  private invalid = false;
  private result?: PracticeResult;

  constructor(private readonly track: CircuitTrack, private readonly section: CircuitSection, private readonly previous?: PracticeResult) {
    this.start = wrap(section.start_m - 155, track.length_m);
    this.station = this.start;
    this.pose = gridPose(track, this.start - timingOrigin(track), 0);
  }

  observe(frame: VehicleSnapshot): PracticeView {
    const previous = wrap(this.station - this.start, this.track.length_m);
    const projected = projectPosition(this.track, frame.x, frame.y, this.station);
    this.station = projected.station;
    const distance = wrap(this.station - this.start, this.track.length_m);
    const forward = distance >= previous && distance - previous < 8;
    if (!this.result && distance < 155 + this.section.end_m - this.section.start_m + 10) {
      this.invalid ||= Boolean(frame.contact) || (frame.terrain?.outside ?? 0) > 0.8;
      if (this.brakeAt === undefined && frame.brake > 0.18) this.brakeAt = distance - 155;
      if (this.entry === undefined && forward && previous <= 155 && distance >= 155) this.entry = frame.time;
      if (this.entry !== undefined) {
        this.time = frame.time - this.entry;
        if (forward && distance >= 155 + this.section.end_m - this.section.start_m) {
          this.result = { time: this.time, exitSpeed: Math.hypot(frame.forward, frame.lateral), brakeAt: this.brakeAt, valid: !this.invalid };
        }
      }
    }
    return this.view();
  }

  view(): PracticeView { return { label: this.section.label, previous: this.previous, time: this.time, result: this.result }; }
}

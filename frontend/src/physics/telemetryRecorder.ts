import type { CircuitTrack } from '../circuitMap';
import { estimatedTransmission } from '../scene/vehiclePresentation';
import type { RaceCode } from './roster';
import type { RaceEntry } from './raceSession';
import type { ReferenceTelemetry } from './referenceDriver';
import type { VehicleSetup, VehicleSnapshot } from './wasmTypes';
import type { SandboxSetup } from './sandboxConfig';
import type { WeatherSetup, WeatherSnapshot } from './weatherTypes';

export type VehicleId = RaceCode | 'solo' | 'obstacle';
export type RunSetup = { mode: string; weather?: WeatherSetup; scenario?: SandboxSetup; laps?: number; strategySeed?: number;
  vehicleSetup?: VehicleSetup; startTime?: number; driver?: RaceCode; startingGrid?: readonly RaceCode[] };

export const columns = ['tick', 'time_s', 'station_estimated_m', 'east_m', 'north_m', 'speed_mps', 'throttle_fraction', 'brake_fraction',
  'steering_rad', 'rpm_estimated', 'gear_estimated', 'acceleration_x_mps2', 'acceleration_y_mps2', 'force_x_n', 'force_y_n',
  'water_fraction', 'rain_fraction', 'humidity_fraction', 'grip_ratio', 'tyre_compound', 'tyre_temperature_c', 'tyre_wear_fraction',
  'lap', 'last_lap_s', 'gap_m', 'contacts', 'inference_batch_ms', 'off_track_m_capped', 'ground_grip_ratio',
  'front_wing_damage', 'suspension_damage', 'powertrain_damage', 'ers_charge_fraction', 'drs_open', 'ers_deploying',
  'wake_estimated_fraction', 'front_slip_rad', 'rear_slip_rad', 'launch_spin_estimated_fraction', 'pit_speed_mps', 'race_penalty_s'] as const;
export const channel = Object.fromEntries(columns.map((name, index) => [name, index])) as Record<typeof columns[number], number>;
export type Sample = (number | null)[];

export interface VehicleTrace { vehicle: VehicleId; samples: Sample[] }
export interface TelemetryRun { number: number; setup: RunSetup; traces: VehicleTrace[] }

const CAPACITY = 18001;

class TraceBuffer {
  readonly samples: Sample[] = [];
  private next = 0;
  private tick = -1;

  write(sample: Sample, capacity: number) {
    if (sample[channel.tick] === this.tick) return;
    this.tick = sample[channel.tick]!;
    this.samples[this.next] = sample;
    this.next = (this.next + 1) % capacity;
  }

  read() {
    if (this.next === this.samples.length) return this.samples.slice();
    return [...this.samples.slice(this.next), ...this.samples.slice(0, this.next)];
  }
}

export class TelemetryRecorder {
  private run?: { number: number; setup: RunSetup; traces: Map<VehicleId, TraceBuffer> };
  private earlier?: TelemetryRun;
  private number = 0;

  constructor(private readonly capacity = CAPACITY) {}

  begin(setup: RunSetup) {
    this.seal();
    this.run = { number: ++this.number, setup, traces: new Map() };
  }

  seal() {
    if (this.run?.traces.size) this.earlier = this.readRun();
    this.run = undefined;
  }

  private readRun(): TelemetryRun | undefined {
    if (!this.run?.traces.size) return undefined;
    const { number, setup, traces } = this.run;
    return { number, setup, traces: Array.from(traces, ([vehicle, buffer]) => ({ vehicle, samples: buffer.read() })) };
  }

  read() {
    return [this.readRun(), this.earlier].filter((value): value is TelemetryRun => value !== undefined);
  }

  sample(vehicle: VehicleId, frame: VehicleSnapshot, station: number, weather?: WeatherSnapshot, guide?: ReferenceTelemetry, race?: RaceEntry) {
    if (!this.run) return;
    let buffer = this.run.traces.get(vehicle);
    if (!buffer) {
      buffer = new TraceBuffer();
      this.run.traces.set(vehicle, buffer);
    }
    const { gear, rpm } = estimatedTransmission(frame.forward, frame.throttle);
    buffer.write([frame.tick, frame.time, station, frame.x, frame.y, Math.hypot(frame.forward, frame.lateral), frame.throttle,
      frame.brake, frame.steering, rpm, gear === 'R' ? -1 : gear === 'N' ? 0 : Number(gear), frame.accelerationX, frame.accelerationY,
      frame.forceX, frame.forceY, frame.tyres?.water ?? null, weather?.rain ?? null, weather?.humidity ?? null,
      frame.tyres?.grip ?? null, frame.tyres?.compound ?? null, frame.tyres?.temperature ?? null, frame.tyres?.wear ?? null,
      guide ? guide.laps + 1 : null, guide?.lastLap ?? null, race?.gap ?? null, frame.collisionCount,
      guide?.neural?.inference.inferenceMs ?? null, frame.terrain?.outside ?? null, frame.terrain?.grip ?? null,
      frame.damage?.frontWing ?? null, frame.damage?.suspension ?? null, frame.damage?.powertrain ?? null,
      frame.energy?.charge ?? null, frame.energy ? Number(frame.energy.drs) : null, frame.energy ? Number(frame.energy.deploying) : null,
      frame.handling?.wake ?? null, frame.handling?.frontSlip ?? null, frame.handling?.rearSlip ?? null,
      frame.handling?.launchSpin ?? null, race?.pitSpeed === undefined ? null : race.pitSpeed / 3.6, race?.penalty ?? null], this.capacity);
  }
}

export function exportTelemetry(track: CircuitTrack, run: TelemetryRun, format: 'csv' | 'json') {
  if (format === 'json') return JSON.stringify({ schema: 1, source: 'simulation', step_s: 1 / 60,
    circuit: track.id, season: track.season, length_m: track.length_m, columns,
    estimated: ['rpm_estimated', 'gear_estimated', 'station_estimated_m', 'wake_estimated_fraction', 'launch_spin_estimated_fraction'],
    missing: null, ...run }, null, 2);
  const csv = ['source,circuit,season,vehicle,' + columns.join(',')];
  for (const { vehicle, samples } of run.traces) {
    for (const row of samples) csv.push(['simulation', track.id, track.season, vehicle, ...row].join(','));
  }
  return csv.join('\r\n') + '\r\n';
}

export function downloadText(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

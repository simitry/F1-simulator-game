import type { CircuitTrack } from '../circuitMap';
import { JeddahExercise } from './jeddahExercise';
import { RaceSession } from './raceSession';
import { gridPose, projectPosition } from './referenceDriver';
import { experimentVehicle, parseSandbox, type SandboxSetup } from './sandboxConfig';
import { WasmEngine } from './wasmEngine';
import type { VehicleSnapshot } from './wasmTypes';
import { WeatherSession } from './weatherSession';

type Experiment = { kind: 'brake'; car: WasmEngine } | { kind: 'race'; session: RaceSession }
  | { kind: 'obstacle'; session: JeddahExercise };

export interface SandboxResult {
  distance: number;
  peakBrake: number;
  status: 'running' | 'stopped' | 'contact' | 'complete' | 'limit';
}

export class SandboxSession {
  private state: VehicleSnapshot;
  private along: number;
  private distance = 0;
  private peakBrake = 0;

  private constructor(readonly track: CircuitTrack, readonly setup: SandboxSetup, readonly weather: WeatherSession,
    private readonly experiment: Experiment, state: VehicleSnapshot) {
    this.state = state;
    this.along = setup.station;
  }

  static async create(track: CircuitTrack, setup: SandboxSetup, host: WasmEngine) {
    setup = parseSandbox(setup, track);
    const weather = new WeatherSession(track, host, { mode: 'custom', compound: setup.compound, seed: setup.seed,
      rain: setup.rain / 100 }, setup);
    let experiment: Experiment | undefined;
    try {
      if (setup.circuit === 'monza') {
        const distance = setup.station - (track.start_line ?? track.control_line).s_m;
        const car = await WasmEngine.create(gridPose(track, distance, setup.lane), track, experimentVehicle(setup, setup.station), 'walls');
        experiment = { kind: 'brake', car };
        weather.prepare([car]);
        return new SandboxSession(track, setup, weather, experiment, car.snapshot());
      }
      if (setup.circuit === 'jeddah') {
        const session = await JeddahExercise.create(track, setup);
        experiment = { kind: 'obstacle', session };
        session.prepareWeather(weather);
        return new SandboxSession(track, setup, weather, experiment, session.view.frame);
      }
      const session = await RaceSession.create(track, setup.circuit === 'spa' ? 2 : 1, setup);
      experiment = { kind: 'race', session };
      session.prepareWeather(weather);
      return new SandboxSession(track, setup, weather, experiment, session.focus.frame);
    } catch (error) {
      if (experiment?.kind === 'brake') experiment.car.dispose();
      else experiment?.session.dispose();
      weather.dispose();
      throw error;
    }
  }

  get race() { return this.experiment.kind === 'race' ? this.experiment.session : undefined; }
  get obstacle() { return this.experiment.kind === 'obstacle' ? this.experiment.session.view : undefined; }
  get frame() { return this.race?.focus.frame ?? this.obstacle?.frame ?? this.state; }
  get guide() { return this.race?.focus.guide ?? this.obstacle?.guide; }
  get station() { return this.guide?.station ?? this.along; }

  get result(): SandboxResult {
    let status: SandboxResult['status'] = this.race?.finished || this.obstacle?.perception.status === 'clear' ? 'complete' : 'running';
    if (this.obstacle?.perception.status === 'contact' || (this.experiment.kind === 'brake' && this.state.contact)) status = 'contact';
    if (this.obstacle?.perception.status === 'stopped' || (this.experiment.kind === 'brake' && this.state.tick > 0
      && Math.hypot(this.state.forward, this.state.lateral) < 0.12 && !this.state.contact)) status = 'stopped';
    if (status === 'running' && this.frame.time >= this.setup.duration) status = 'limit';
    return { distance: this.distance, peakBrake: this.peakBrake, status };
  }

  get finished() { return this.result.status !== 'running'; }

  step() {
    const experiment = this.experiment;
    if (experiment.kind === 'race') experiment.session.step(this.weather);
    else if (experiment.kind === 'obstacle') experiment.session.step(this.weather);
    else {
      const previous = this.state;
      this.weather.step([experiment.car], [previous]);
      experiment.car.updateRoad(previous);
      experiment.car.step({ throttle: 0, brake: 1, steering: 0 });
      this.state = experiment.car.snapshot();
      this.distance += Math.hypot(this.state.x - previous.x, this.state.y - previous.y);
      this.peakBrake = Math.max(this.peakBrake, this.state.brakeForce);
      this.along = projectPosition(this.track, this.state.x, this.state.y, this.along).station;
    }
  }

  dispose() {
    if (this.experiment.kind === 'brake') this.experiment.car.dispose();
    else this.experiment.session.dispose();
    this.weather.dispose();
  }
}

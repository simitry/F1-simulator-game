import type { CircuitTrack } from '../circuitMap';
import { projectPosition } from './referenceDriver';
import type { WasmEngine, WasmWeather } from './wasmEngine';
import type { VehicleSnapshot } from './wasmTypes';
import archive from './weather-history.json';
import { weatherModes, type WeatherSetup } from './weatherTypes';
import type { SandboxSetup } from './sandboxConfig';

const history = archive.circuits as Record<string, { records: number[][] }>;

export class WeatherSession {
  private readonly model: WasmWeather;
  private readonly track: CircuitTrack;
  private readonly compound: number;
  private readonly stations = new WeakMap<WasmEngine, number>();

  constructor(track: CircuitTrack, car: WasmEngine, setup: WeatherSetup, private readonly experiment?: SandboxSetup) {
    this.track = track;
    this.compound = setup.compound;
    this.model = car.createWeather(Math.ceil(track.length_m / 220), weatherModes[setup.mode].value, setup.seed, setup.rain);
    try {
      if (experiment) this.model.prepareExperiment(experiment.humidity / 100, experiment.rain / 100, experiment.delay);
      if (setup.mode === 'historical') {
        const records = history[track.id]?.records;
        if (!records?.length) throw new Error('Relevé météo absent.');
        this.model.load(records);
      }
    } catch (error) {
      this.model.dispose();
      throw error;
    }
  }

  prepare(cars: readonly WasmEngine[], starts?: number[]) {
    cars.forEach((car, index) => {
      car.setTyres(this.compound);
      const station = starts?.[index] ?? this.experiment?.station;
      if (station !== undefined) {
        this.stations.set(car, station);
        car.setWeather(this.model, this.zone(station));
      }
      if (this.experiment) {
        car.setTyreCondition(this.experiment.temperature, this.experiment.wear / 100);
      }
    });
  }

  private zone(station: number) {
    const normalized = ((station % this.track.length_m) + this.track.length_m) % this.track.length_m;
    return Math.min(this.model.zones - 1, Math.floor(normalized / this.track.length_m * this.model.zones));
  }

  step(cars: readonly WasmEngine[], frames: readonly VehicleSnapshot[], pitStations?: (number | undefined)[]) {
    const seed = (this.track.start_line ?? this.track.control_line).s_m;
    const zones = cars.map((car, i) => {
      const frame = frames[i];
      const station = pitStations?.[i] ?? projectPosition(this.track, frame.x, frame.y, this.stations.get(car) ?? seed).station;
      this.stations.set(car, station);
      return this.zone(station);
    });
    this.model.step(zones);
    cars.forEach((car, i) => car.setWeather(this.model, zones[i]));
  }

  snapshot() {
    return this.model.snapshot();
  }

  dispose() {
    this.model.dispose();
  }
}

import type { CircuitTrack } from '../circuitMap';
import { clamp, projectPosition, racingLine, timingOrigin } from './referenceDriver';
import type { WasmEngine, WasmWeather } from './wasmEngine';
import type { VehicleSnapshot } from './wasmTypes';
import archive from './weather-history.json';
import { startingCompound, weatherModes, type WeatherSetup } from './weatherTypes';
import type { SandboxSetup } from './sandboxConfig';

const history = archive.circuits as Record<string, { records: number[][] }>;

export const hasWeatherHistory = (track: CircuitTrack) => Boolean(history[track.id]?.records.length);

export class WeatherSession {
  private readonly model: WasmWeather;
  private readonly track: CircuitTrack;
  private readonly stations = new WeakMap<WasmEngine, number>();

  constructor(track: CircuitTrack, car: WasmEngine, private readonly setup: WeatherSetup, private readonly experiment?: SandboxSetup) {
    this.track = track;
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
    const initial = this.setup.tyreSelection === 'automatic' ? this.model.snapshot() : undefined;
    cars.forEach((car, index) => {
      const station = starts?.[index] ?? this.experiment?.station ?? timingOrigin(this.track);
      const zone = this.zone(station);
      const surface = initial?.zones[zone];
      car.setTyres(surface ? startingCompound(surface.water, surface.rain) : this.setup.compound);
      this.stations.set(car, station);
      car.setWeather(this.model, zone);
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
    const line = racingLine(this.track);
    const cells = cars.map((car, i) => {
      const frame = frames[i];
      const projected = projectPosition(this.track, frame.x, frame.y, this.stations.get(car) ?? seed);
      const station = pitStations?.[i] ?? projected.station;
      this.stations.set(car, station);
      const lane = pitStations?.[i] === undefined && (frame.terrain?.outside ?? 0) === 0
        ? clamp(1 - Math.abs(projected.lateralError - line.offset(station)) / 2.2, 0, 1) : 0;
      return { zone: this.zone(station), lane };
    });
    this.model.step(cells.map(({ zone, lane }, i) => zone + (lane > 0.43 && frames[i].forward > 7 ? this.model.zones : 0)));
    cars.forEach((car, i) => car.setWeather(this.model, cells[i].zone, cells[i].lane));
  }

  snapshot() {
    return this.model.snapshot();
  }

  dispose() {
    this.model.dispose();
  }
}

import type { CircuitTrack } from '../circuitMap';
import { projectPosition } from './referenceDriver';
import type { WasmEngine, WasmWeather } from './wasmEngine';
import type { VehicleSnapshot } from './wasmTypes';
import archive from './weather-history.json';
import { weatherModes, type WeatherSetup } from './weatherTypes';

const history = archive.circuits as Record<string, { records: number[][] }>;

export class WeatherSession {
  private readonly model: WasmWeather;
  private readonly track: CircuitTrack;
  private readonly compound: number;
  private readonly stations = new WeakMap<WasmEngine, number>();

  constructor(track: CircuitTrack, car: WasmEngine, setup: WeatherSetup) {
    this.track = track;
    this.compound = setup.compound;
    this.model = car.createWeather(Math.ceil(track.length_m / 220), weatherModes[setup.mode].value, setup.seed, setup.rain);
    try {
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

  prepare(cars: readonly WasmEngine[]) {
    for (const car of cars) car.setTyres(this.compound);
  }

  step(cars: readonly WasmEngine[], frames: readonly VehicleSnapshot[], pitStations?: (number | undefined)[]) {
    const seed = (this.track.start_line ?? this.track.control_line).s_m;
    const zones = cars.map((car, i) => {
      const frame = frames[i];
      const station = pitStations?.[i] ?? projectPosition(this.track, frame.x, frame.y, this.stations.get(car) ?? seed).station;
      this.stations.set(car, station);
      return Math.min(this.model.zones - 1, Math.floor(station / this.track.length_m * this.model.zones));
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

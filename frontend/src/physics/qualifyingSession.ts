import type { CircuitTrack } from '../circuitMap';
import { driverNames, type DriverCode } from './neuralRoute';
import { gridPose, ReferenceDriver, timingOrigin, wrap } from './referenceDriver';
import { roster, type RaceCode } from './roster';
import { WasmEngine } from './wasmEngine';
import { WeatherSession } from './weatherSession';
import type { WeatherSetup } from './weatherTypes';
import type { VehicleSetup } from './wasmTypes';

export type QualifyingRow = { code: RaceCode; time?: number };
const runup = 110;

export async function qualify(track: CircuitTrack, weather: WeatherSetup, signal: AbortSignal,
  publish: (rows: QualifyingRow[]) => void, player?: { code: RaceCode; setup: VehicleSetup }) {
  const { loadNeuralRoute } = await import('./neuralInference');
  const rows: QualifyingRow[] = [];
  const station = wrap(timingOrigin(track) - runup, track.length_m);
  let slice = performance.now();
  for (const [i, code] of roster.entries()) {
    signal.throwIfAborted();
    const model = Object.hasOwn(driverNames, code) ? await loadNeuralRoute(track, code as DriverCode).catch(() => undefined) : undefined;
    signal.throwIfAborted();
    const car = await WasmEngine.create(gridPose(track, -runup, 0), track,
      { speed: 21, mass: 798, power: 550000, grip: 1, range: 120, station });
    let conditions: WeatherSession | undefined;
    let time: number | undefined;
    try {
      if (code === player?.code) car.setSetup(player.setup);
      conditions = new WeatherSession(track, car, weather);
      conditions.prepare([car], [station]);
      const driver = new ReferenceDriver(track, model, -runup);
      // Small reproducible differences in the simulated flying-lap pace.
      const pace = 0.977 + ((i * 13 + Math.round(track.length_m)) % 23) * 0.0016;
      let progress = -runup, observedAt = 0, started = false;
      for (let tick = 0; tick < Math.ceil(track.length_m / 13 * 60); tick++) {
        const frame = car.snapshot();
        const command = driver.drive(frame, { pace, lane: 0, limit: Infinity });
        const position = driver.telemetry.raceDistance ?? progress;
        if (!started && progress < 0 && position >= 0) {
          driver.setTimingStart(observedAt + (frame.time - observedAt) * (-progress / (position - progress)));
          started = true;
        }
        if (frame.collisionCount || driver.telemetry.status === 'blocked' || (started && (frame.terrain?.outside ?? 0) > 0.8)) break;
        if (driver.telemetry.laps) {
          time = driver.telemetry.lastLap;
          break;
        }
        if (position !== progress) { progress = position; observedAt = frame.time; }
        car.updateRoad(frame);
        conditions.step([car], [frame]);
        car.step(command);
        if (performance.now() - slice > 15) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          signal.throwIfAborted();
          slice = performance.now();
        }
      }
    } finally {
      conditions?.dispose();
      car.dispose();
    }
    rows.push({ code, time });
    publish([...rows].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity)));
  }
}

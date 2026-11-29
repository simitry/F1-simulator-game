import { clamp } from './referenceDriver';
import type { WeatherSnapshot } from './weatherTypes';

export interface StrategyOption {
  action: 'continue' | 'manage' | 'push' | 'pit';
  compound?: number;
  cost: number;
}

export interface StrategyDecision {
  time: number;
  options: StrategyOption[];
  choice: StrategyOption;
  water: number;
  forecast: number;
  wear: number;
  remaining: number;
  lapEstimate: number;
  pitLoss: number;
  trafficLoss: number;
  bestStop?: StrategyOption;
  estimatedTyreLaps?: number;
  projectedWear?: number;
  stopReason?: PitReason;
}

export type PitReason = 'Dégâts' | 'Pneus usés' | 'Usure prévue' | 'Changement de météo' | 'Arrêt obligatoire' | 'Arrêt demandé';

export function pitNeed(decision: StrategyDecision, current: number, damage: number, remainingAfterEntry: number,
  required: boolean): { reason: PitReason; compound: number } | undefined {
  if (remainingAfterEntry <= 0) return;
  const best = decision.bestStop?.compound ?? current;
  const wetChange = decision.choice.compound !== undefined && ((current <= 2 && best >= 3 && decision.forecast >= 0.19)
    || (current >= 3 && best <= 2 && decision.forecast < 0.13)
    || (current === 3 && best === 4 && decision.forecast > 0.60)
    || (current === 4 && best === 3 && decision.forecast < 0.37));
  const durable = best <= 2 && remainingAfterEntry > 0.45 ? Math.max(1, best) : best;
  if (damage >= 0.24) return { reason: 'Dégâts', compound: durable };
  if (decision.wear >= 0.76) return { reason: 'Pneus usés', compound: durable };
  if (wetChange) return { reason: 'Changement de météo', compound: best };
  if (decision.wear >= 0.28 && (decision.projectedWear ?? 0) >= 0.91 && remainingAfterEntry > 0.18) {
    return { reason: 'Usure prévue', compound: decision.wear > 0.55 && durable <= 2 && remainingAfterEntry > 1.25 ? 2 : durable };
  }
  if (required) return { reason: 'Arrêt obligatoire', compound: durable };
}

interface StrategyInput {
  time: number;
  weather: WeatherSnapshot;
  water: number;
  wear: number;
  slip: number;
  nextEntry: number;
  remaining: number;
  lapEstimate: number;
  pitLoss: number;
  trafficLoss: number;
  preview: (water: number, speed: number) => Float64Array;
}

export class StrategyAgent {
  private sample?: { time: number; water: number; trend: number; wear: number; wearRate: number };

  evaluate(input: StrategyInput): StrategyDecision {
    const { time, weather, wear, slip, nextEntry, remaining, lapEstimate, pitLoss, trafficLoss } = input;
    const water = 0.74 * weather.water + 0.26 * input.water;
    const previous = this.sample;
    const trend = previous && time > previous.time
      ? 0.83 * previous.trend + 0.17 * (water - previous.water) / (time - previous.time) : 0;
    const elapsed = time - (previous?.time ?? time);
    const wearRate = previous && elapsed > 0 && wear >= previous.wear
      ? 0.86 * previous.wearRate + 0.14 * (wear - previous.wear) / elapsed : 0;
    this.sample = { time, water, trend, wear, wearRate };
    const forecast = clamp(water + clamp(25 * trend, -0.14, 0.14), 0, 1);
    const grip = input.preview(forecast, 42);
    const horizon = Math.min(2, remaining);
    const beforeEntry = Math.min(nextEntry, horizon);
    const afterEntry = horizon - beforeEntry;
    const loss = (value: number) => lapEstimate * (1 / Math.sqrt(value) - 1) * 0.68;
    const baseline = horizon * lapEstimate;
    const degradation = horizon * lapEstimate * (0.07 * wear ** 2 + 0.05 * Math.max(0, slip - 0.07));
    const normal = baseline + horizon * loss(grip[0]) + degradation;
    const options: StrategyOption[] = [
      { action: 'continue', cost: normal },
      { action: 'manage', cost: normal + horizon * lapEstimate * (0.035 - 0.067 * wear - 0.084 * Math.max(0, forecast - 0.35)) },
      { action: 'push', cost: normal + horizon * lapEstimate * (-0.018 + 0.058 * wear + 0.16 * forecast) + trafficLoss },
    ];
    if (afterEntry > 0.12) {
      for (let compound = 0; compound < 5; compound++) {
        const longevity = [1.5, 0.6, 0.1, 0.9, 1.2][compound] * afterEntry ** 2;
        options.push({ action: 'pit', compound, cost: baseline + pitLoss + trafficLoss + 2.5
          + beforeEntry * loss(grip[0]) + afterEntry * loss(grip[compound + 1]) + longevity });
      }
    }
    const choice = options.reduce((best, option) => option.cost < best.cost ? option : best);
    const bestStop = options.filter(({ action }) => action === 'pit').sort((a, b) => a.cost - b.cost)[0];
    const estimatedTyreLaps = wearRate > 0.00006 ? Math.max(0, 0.76 - wear) / (wearRate * lapEstimate) : undefined;
    const projectedWear = wearRate > 0.00006 ? wear + Math.min(0.5, wearRate * lapEstimate) * remaining : undefined;
    return { time, options, choice, water, forecast, wear, remaining, lapEstimate, pitLoss, trafficLoss, bestStop, estimatedTyreLaps, projectedWear };
  }
}

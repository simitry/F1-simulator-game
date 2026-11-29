import { clamp } from './referenceDriver';
import type { TeamStrategy } from './teamStrategy';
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
  stopCompound?: number;
  team?: TeamStrategy;
  weatherStop?: number;
  rainPace?: number;
  boxDelay?: number;
  stintPlan?: { compound: number; nextCompound?: number; nextStopIn?: number; oneStop: number; twoStops?: number };
}

export type PitReason = 'Dégâts' | 'Pneus usés' | 'Usure prévue' | 'Changement de météo' | 'Arrêt obligatoire'
  | 'Arrêt demandé' | 'Stratégie à deux arrêts';

export function pitNeed(decision: StrategyDecision, current: number, damage: number, remainingAfterEntry: number,
  required: boolean): { reason: PitReason; compound: number } | undefined {
  if (remainingAfterEntry <= 0) return;
  const best = decision.bestStop?.compound ?? current;
  const legacyWetChange = decision.choice.compound !== undefined && ((current <= 2 && best >= 3 && decision.forecast >= 0.19)
    || (current >= 3 && best <= 2 && decision.forecast < 0.13)
    || (current === 3 && best === 4 && decision.forecast > 0.60)
    || (current === 4 && best === 3 && decision.forecast < 0.37));
  const weatherTyre = decision.team ? decision.weatherStop : legacyWetChange ? best : undefined;
  const durable = best <= 2 && remainingAfterEntry > 0.45 ? Math.max(1, best) : best;
  const replacement = weatherTyre ?? decision.stintPlan?.compound ?? durable;
  if (damage >= 0.24) return { reason: 'Dégâts', compound: replacement };
  if (decision.wear >= 0.76) return { reason: 'Pneus usés', compound: replacement };
  if (weatherTyre !== undefined) return { reason: 'Changement de météo', compound: weatherTyre };
  const nextStintSafe = decision.team && remainingAfterEntry > 1.15
    && (decision.estimatedTyreLaps ?? 0) > 1.22 + 0.18 * (1 - decision.team.risk);
  if (!nextStintSafe && decision.wear >= 0.28 && (decision.projectedWear ?? 0) >= 0.91 && remainingAfterEntry > 0.18) {
    return { reason: 'Usure prévue', compound: decision.stintPlan?.compound
      ?? (decision.wear > 0.55 && durable <= 2 && remainingAfterEntry > 1.25 ? 2 : durable) };
  }
  if (required) {
    return { reason: decision.stintPlan?.nextStopIn ? 'Stratégie à deux arrêts' : 'Arrêt obligatoire', compound: replacement };
  }
}

interface StrategyInput {
  time: number;
  weather: WeatherSnapshot;
  water: number;
  wear: number;
  slip: number;
  compound?: number;
  nextEntry: number;
  remaining: number;
  lapEstimate: number;
  pitLoss: number;
  trafficLoss: number;
  boxDelay?: number;
  preview: (water: number, speed: number) => Float64Array;
}

// Taux d’usure relatifs des slicks selon les coefficients du moteur.
const slickWear = [22, 16, 11];

function compareStints(grip: Float64Array, input: StrategyInput, remaining: number, wearPerLap: number, risk: number) {
  const compound = input.compound ?? 1;
  const stint = (laps: number) => slickWear.map((rate, candidate) => {
    const endWear = wearPerLap * rate / slickWear[compound] * laps;
    const averageGrip = grip[candidate + 1] * (1 - 0.36 * Math.min(1, endWear / 2));
    const cost = laps * input.lapEstimate * (0.32 + 0.68 / Math.sqrt(averageGrip)
      + 0.22 * Math.max(0, endWear - 0.74) ** 2);
    return { compound: candidate, cost };
  }).reduce((best, option) => option.cost < best.cost ? option : best);
  const pitCost = input.pitLoss + 2.5;
  const single = stint(remaining);
  const plan: NonNullable<StrategyDecision['stintPlan']> = { compound: single.compound, oneStop: single.cost + pitCost };
  let double: { first: number; second: number; lap: number; cost: number } | undefined;
  for (let lap = 1; lap <= remaining - 0.55; lap++) {
    const first = stint(lap), second = stint(remaining - lap);
    const cost = first.cost + second.cost + 2 * pitCost;
    if (!double || cost < double.cost) double = { first: first.compound, second: second.compound, lap, cost };
  }
  if (!double) return plan;
  plan.twoStops = double.cost;
  if (double.cost + 3 - 2 * risk < plan.oneStop) {
    return { ...plan, compound: double.first, nextCompound: double.second, nextStopIn: double.lap };
  }
  return plan;
}

export class StrategyAgent {
  private sample?: { time: number; water: number; trend: number; wear: number; wearRate: number };

  constructor(private readonly team?: TeamStrategy) {}

  evaluate(input: StrategyInput): StrategyDecision {
    const { time, weather, wear, slip, nextEntry, remaining, lapEstimate, pitLoss, trafficLoss, compound: current,
      boxDelay = 0 } = input;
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
    const risk = this.team?.risk ?? 0;
    const horizon = Math.min(2, remaining);
    const beforeEntry = Math.min(nextEntry, horizon);
    const afterEntry = horizon - beforeEntry;
    const loss = (value: number) => lapEstimate * (1 / Math.sqrt(value) - 1) * 0.68;
    const baseline = horizon * lapEstimate;
    const degradation = horizon * lapEstimate * (0.07 * wear ** 2 + 0.05 * Math.max(0, slip - 0.07));
    const normal = baseline + horizon * loss(grip[0]) + degradation;
    const options: StrategyOption[] = [
      { action: 'continue', cost: normal },
      { action: 'manage', cost: normal + horizon * lapEstimate * (0.035 - 0.067 * wear
        - (0.084 - 0.032 * risk) * Math.max(0, forecast - 0.35)) },
      { action: 'push', cost: normal + horizon * lapEstimate * (-0.018 + 0.058 * wear + 0.16 * forecast) + trafficLoss },
    ];
    if (afterEntry > 0.12) {
      for (let compound = 0; compound < 5; compound++) {
        const longevity = [1.5, 0.6, 0.1, 0.9, 1.2][compound] * afterEntry ** 2;
        options.push({ action: 'pit', compound, cost: baseline + pitLoss + trafficLoss + boxDelay + 2.5
          + beforeEntry * loss(grip[0]) + afterEntry * loss(grip[compound + 1]) + longevity });
      }
    }
    const choice = options.reduce((best, option) => option.cost < best.cost ? option : best);
    const stops = options.filter(({ action }) => action === 'pit').sort((a, b) => a.cost - b.cost);
    const crossover = 0.56 + 0.14 * risk;
    const standingWater = forecast >= 0.70 || input.water >= 0.75;
    const wetTyre = standingWater || forecast >= crossover || grip[4] < 0.88 * grip[5] ? 4 : 3;
    const bestStop = this.team && forecast >= 0.19 + 0.055 * risk
      ? stops.find(({ compound }) => compound === wetTyre) : stops[0];
    const stay = Math.min(...options.filter(({ action }) => action !== 'pit').map(({ cost }) => cost));
    let weatherStop: number | undefined;
    if (this.team && current !== undefined && bestStop && bestStop.compound !== current) {
      const target = bestStop.compound!;
      const changing = (current <= 2 && target >= 3 && forecast >= 0.19 + 0.055 * risk)
        || (current >= 3 && target <= 2 && forecast < 0.13 + 0.035 * risk)
        || (current === 3 && target === 4 && (standingWater || forecast >= crossover + 0.025))
        || (current === 4 && target === 3 && forecast <= crossover - 0.09);
      const safety = target === 4 && standingWater;
      if (changing && (bestStop.cost < stay - 2 * risk || safety)) weatherStop = target;
    }
    const estimatedTyreLaps = wearRate > 0.00006 ? Math.max(0, 0.76 - wear) / (wearRate * lapEstimate) : undefined;
    const projectedWear = wearRate > 0.00006 ? wear + Math.min(0.5, wearRate * lapEstimate) * remaining : undefined;
    const stintPlan = this.team && current !== undefined && current <= 2 && forecast < 0.12 && remaining - nextEntry > 0.5 && wearRate > 0.00006
      ? compareStints(grip, input, remaining - nextEntry, clamp(wearRate * lapEstimate, 0.03, 0.5), risk) : undefined;
    const rainPace = forecast > 0.20 && current !== undefined && current >= 3 && slip < 0.11 && input.water < 0.69
      ? 1 + 0.012 * risk : 1;
    return { time, options, choice, water, forecast, wear, remaining, lapEstimate, pitLoss, trafficLoss, bestStop,
      estimatedTyreLaps, projectedWear, team: this.team, weatherStop, rainPace, boxDelay, stintPlan };
  }
}

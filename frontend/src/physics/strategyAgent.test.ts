import { describe, expect, it } from 'vitest';
import { pitNeed, StrategyAgent } from './strategyAgent';
import { teamStrategy } from './teamStrategy';
import type { WeatherSnapshot } from './weatherTypes';

function evaluate(water: number, wear: number, remaining: number, grip: number[], agent = new StrategyAgent(), compound?: number, time = 200) {
  const weather: WeatherSnapshot = { time, air: 18, track: 24, humidity: 0.8, wind: 3,
    rain: water, water, visibility: 1, zones: [] };
  return agent.evaluate({ time, weather, water, wear, slip: 0.04, compound,
    nextEntry: 0.04, remaining, lapEstimate: 220, pitLoss: 22, trafficLoss: 1.5,
    preview: () => Float64Array.from(grip) });
}

describe('stratégie de pneus', () => {
  it('garde les gommes récentes sur le sec, puis change une gomme usée', () => {
    expect(evaluate(0, 0.05, 2, [0.95, 1.02, 0.96, 0.91, 0.93, 0.87]).choice.action).not.toBe('pit');
    expect(evaluate(0, 0.8, 2, [0.62, 1.02, 0.96, 0.91, 0.93, 0.87]).choice.compound).toBe(0);
  });

  it('évalue les changements selon l’adhérence prévue et le temps restant', () => {
    const grip = [0.41, 0.47, 0.45, 0.44, 0.75, 0.83];
    expect(evaluate(0.8, 0.21, 1.6, grip).choice.compound).toBe(4);
    expect(evaluate(0.42, 0.24, 2, [0.57, 0.73, 0.71, 0.70, 0.87, 0.84]).choice.compound).toBe(3);
    expect(evaluate(0.8, 0.21, 0.10, grip).options.every(({ action }) => action !== 'pit')).toBe(true);
  });

  it('garde le train en course même si un autre slick paraît plus rapide', () => {
    const cheap = evaluate(0, 0.27, 2, [0.68, 1.05, 0.95, 0.91, 0.63, 0.60]);
    expect(cheap.choice.action).toBe('pit');
    expect(pitNeed(cheap, 1, 0, 1.9, false)).toBeUndefined();
    expect(pitNeed(cheap, 1, 0, 1.9, true)).toEqual({ reason: 'Arrêt obligatoire', compound: 1 });
  });

  it('programme l’arrêt pour les dégâts, l’usure et une gomme qui ne tiendra pas', () => {
    const fresh = evaluate(0, 0.13, 2, [0.92, 1.05, 0.95, 0.91, 0.63, 0.60]);
    const worn = evaluate(0, 0.8, 2, [0.62, 1.02, 0.96, 0.91, 0.93, 0.87]);
    expect(pitNeed(fresh, 1, 0.25, 0.05, false)?.reason).toBe('Dégâts');
    expect(pitNeed(worn, 1, 0, 0.7, false)?.reason).toBe('Pneus usés');
    expect(pitNeed({ ...fresh, wear: 0.35, projectedWear: 0.94 }, 1, 0, 1.7, false)?.reason).toBe('Usure prévue');
    expect(pitNeed(worn, 1, 0.30, -0.03, true)).toBeUndefined();
  });

  it('monte les pneus pluie et garde le train tant que les conditions restent stables', () => {
    const storm = evaluate(0.8, 0.21, 1.6, [0.41, 0.47, 0.45, 0.44, 0.75, 0.83]);
    expect(pitNeed(storm, 1, 0, 1.55, false)).toEqual({ reason: 'Changement de météo', compound: 4 });
    expect(pitNeed(storm, 4, 0, 1.55, false)).toBeUndefined();
  });

  it('reproduit le plan avec la même graine et échelonne les premiers arrêts', () => {
    const first = teamStrategy('VER', 10, 2024, 'PER');
    expect(teamStrategy('VER', 10, 2024, 'PER')).toEqual(first);
    expect(teamStrategy('VER', 10, 17, 'PER')).not.toEqual(first);
    const pairs = [['VER', 'PER'], ['PER', 'VER'], ['HAM', 'RUS'], ['LEC', 'SAI']] as const;
    const laps = pairs.map(([code, teammate]) => teamStrategy(code, 3, 2024, teammate).firstStopLap);
    expect(new Set(laps)).toEqual(new Set([1, 2]));
  });

  it('différencie les pneus des équipes dans une averse puis réévalue après un arrêt', () => {
    const redBull = new StrategyAgent({ risk: 0.85, firstStopLap: 2 });
    const sauber = new StrategyAgent({ risk: -0.8, firstStopLap: 1 });
    const grip = [0.49, 0.55, 0.53, 0.52, 0.81, 0.83];
    const red = evaluate(0.55, 0.1, 3, grip, redBull, 1);
    const green = evaluate(0.55, 0.1, 3, grip, sauber, 1);
    expect(pitNeed(red, 1, 0, 2.9, false)?.compound).toBe(3);
    expect(pitNeed(green, 1, 0, 2.9, false)?.compound).toBe(4);
    const storm = evaluate(0.76, 0.1, 2, [0.64, 0.48, 0.46, 0.45, 0.70, 0.83], redBull, 3, 360);
    expect(pitNeed(storm, 3, 0, 1.9, false)).toEqual({ reason: 'Changement de météo', compound: 4 });
  });

  it('compare un et deux arrêts selon l’usure accumulée sur un relais long', () => {
    const agent = new StrategyAgent({ risk: 0.2, firstStopLap: 3 });
    const grip = [0.86, 1.02, 0.96, 0.91, 0.62, 0.57];
    evaluate(0, 0.21, 8, grip, agent, 1);
    const decision = evaluate(0, 0.39, 7.7, grip, agent, 1, 220);
    expect(decision.stintPlan?.nextStopIn).toBeGreaterThan(0);
    expect(decision.stintPlan?.twoStops).toBeLessThan(decision.stintPlan!.oneStop);
    expect(pitNeed(decision, 1, 0, 7.6, true)?.compound).toBe(decision.stintPlan!.compound);
  });
});

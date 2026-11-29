import { describe, expect, it } from 'vitest';
import { pitNeed, StrategyAgent } from './strategyAgent';
import type { WeatherSnapshot } from './weatherTypes';

function evaluate(water: number, wear: number, remaining: number, grip: number[]) {
  const weather: WeatherSnapshot = { time: 200, air: 18, track: 24, humidity: 0.8, wind: 3,
    rain: water, water, visibility: 1, zones: [] };
  return new StrategyAgent().evaluate({ time: weather.time, weather, water, wear, slip: 0.04,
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
});

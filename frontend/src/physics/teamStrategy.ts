import { clamp } from './referenceDriver';
import { driverProfile, type RaceCode, type Team } from './roster';

// Préférences fictives des constructeurs dans la simulation.
const teams = {
  redbull: { risk: 0.82, firstStop: 0.49 },
  mercedes: { risk: -0.30, firstStop: 0.45 },
  ferrari: { risk: 0.43, firstStop: 0.40 },
  mclaren: { risk: 0.12, firstStop: 0.43 },
  aston: { risk: -0.16, firstStop: 0.55 },
  alpine: { risk: 0.58, firstStop: 0.36 },
  williams: { risk: 0.23, firstStop: 0.57 },
  rb: { risk: 0.32, firstStop: 0.38 },
  sauber: { risk: -0.77, firstStop: 0.52 },
  haas: { risk: -0.55, firstStop: 0.46 },
} satisfies Record<Team, { risk: number; firstStop: number }>;

export interface TeamStrategy {
  risk: number;
  firstStopLap: number;
}

function draw(seed: number, key: string) {
  let hash = seed ^ 0x811c9dc5;
  for (const byte of key) hash = Math.imul(hash ^ byte.charCodeAt(0), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000 - 0.5;
}

export function teamStrategy(code: RaceCode, laps: number, seed: number, teammate?: RaceCode): TeamStrategy {
  const { team } = driverProfile(code);
  const base = teams[team];
  const risk = clamp(base.risk + 0.42 * draw(seed, team) + 0.14 * draw(seed, code), -1, 1);
  const shared = base.firstStop + 0.20 * draw(seed, team + '-stop');
  const split = teammate ? (code < teammate ? 1 : -1) * (draw(seed, team + '-order') < 0 ? -1 : 1)
    * (laps <= 5 ? 0.15 : 0.065) : 0;
  const fraction = shared + split + 0.10 * draw(seed, code + '-stop');
  return { risk, firstStopLap: clamp(Math.round(laps * fraction), 1, Math.max(1, laps - 1)) };
}

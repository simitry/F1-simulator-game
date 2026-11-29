export const constructors = {
  redbull: { name: 'Red Bull', chassis: 'RB20', color: '#182d67', accent: '#f4c336', detail: '#eb3748', shape: [0.94, 0.90, 1.03, 0.94] },
  mercedes: { name: 'Mercedes', chassis: 'W15', color: '#b5c5c8', accent: '#35d8b7', detail: '#222829', shape: [0.92, 1.05, 0.97, 1.07] },
  ferrari: { name: 'Ferrari', chassis: 'SF-24', color: '#c52028', accent: '#ffe653', detail: '#f6e7d6', shape: [1.02, 1.10, 0.94, 1.06] },
  mclaren: { name: 'McLaren', chassis: 'MCL38', color: '#ff850f', accent: '#151a22', detail: '#66c8fd', shape: [0.96, 0.93, 1.07, 0.93] },
  aston: { name: 'Aston Martin', chassis: 'AMR24', color: '#126c61', accent: '#c3e556', detail: '#91d1bd', shape: [1.03, 0.99, 1.06, 0.97] },
  alpine: { name: 'Alpine', chassis: 'A524', color: '#1d5cb7', accent: '#f084b7', detail: '#eceaf8', shape: [0.98, 0.96, 1.08, 1.09] },
  williams: { name: 'Williams', chassis: 'FW46', color: '#2855ad', accent: '#54ccf6', detail: '#e8eff7', shape: [1.09, 0.92, 0.99, 0.92] },
  rb: { name: 'RB', chassis: 'VCARB 01', color: '#334ac0', accent: '#edf0f8', detail: '#de4b55', shape: [0.95, 0.98, 1.04, 1.04] },
  sauber: { name: 'Kick Sauber', chassis: 'C44', color: '#24282a', accent: '#59ef36', detail: '#a5f879', shape: [0.99, 1.07, 0.96, 1.02] },
  haas: { name: 'Haas', chassis: 'VF-24', color: '#d5d9dc', accent: '#ce2538', detail: '#33343c', shape: [1.08, 1.03, 0.98, 0.96] },
} as const;

export type Team = keyof typeof constructors;
export const teamOrder = Object.keys(constructors) as Team[];

const drivers = {
  VER: ['Max Verstappen', 'redbull', 1], HAM: ['Lewis Hamilton', 'mercedes', 44],
  LEC: ['Charles Leclerc', 'ferrari', 16], NOR: ['Lando Norris', 'mclaren', 4],
  PER: ['Sergio Pérez', 'redbull', 11], RUS: ['George Russell', 'mercedes', 63],
  SAI: ['Carlos Sainz', 'ferrari', 55], PIA: ['Oscar Piastri', 'mclaren', 81],
  ALO: ['Fernando Alonso', 'aston', 14], STR: ['Lance Stroll', 'aston', 18],
  GAS: ['Pierre Gasly', 'alpine', 10], OCO: ['Esteban Ocon', 'alpine', 31],
  ALB: ['Alexander Albon', 'williams', 23], SAR: ['Logan Sargeant', 'williams', 2],
  TSU: ['Yuki Tsunoda', 'rb', 22], RIC: ['Daniel Ricciardo', 'rb', 3],
  BOT: ['Valtteri Bottas', 'sauber', 77], ZHO: ['Zhou Guanyu', 'sauber', 24],
  HUL: ['Nico Hülkenberg', 'haas', 27], MAG: ['Kevin Magnussen', 'haas', 20],
} as const satisfies Record<string, readonly [string, Team, number]>;

export type RaceCode = keyof typeof drivers;
export const roster = Object.keys(drivers) as RaceCode[];
export const driverProfile = (code: RaceCode) => {
  const [name, team, number] = drivers[code];
  const { name: teamName, ...car } = constructors[team];
  return { ...car, name, teamName, team, number };
};

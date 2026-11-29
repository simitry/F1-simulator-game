export const weatherModes = {
  reference: { label: 'Référence · adhérence fixe', value: -1 },
  dry: { label: 'Sec', value: 0 },
  wet: { label: 'Piste humide', value: 1 },
  dynamic: { label: 'Pluie évolutive', value: 2 },
  historical: { label: 'Relevé historique 2024', value: 3 },
  custom: { label: 'Pluie personnalisée', value: 4 },
} as const;

export const compounds = ['Tendre', 'Medium', 'Dur', 'Intermédiaire', 'Pluie'];
export const compoundColors = ['#ee5349', '#efd13f', '#e6e8e9', '#5ecf61', '#4a9bf7'];

export type TyreSelection = 'automatic' | 'manual';

export interface WeatherSetup {
  mode: keyof typeof weatherModes;
  compound: number;
  seed: number;
  rain: number;
  tyreSelection?: TyreSelection;
}

export const defaultWeather: WeatherSetup = { mode: 'dry', compound: 1, seed: 2024, rain: 0.62, tyreSelection: 'automatic' };

export function startingCompound(water: number, rain: number) {
  const forecast = Math.max(water, 0.85 * rain);
  if (forecast < 0.19) return 1;
  return forecast < 0.67 ? 3 : 4;
}

export interface WeatherSnapshot {
  time: number;
  air: number;
  track: number;
  humidity: number;
  wind: number;
  rain: number;
  water: number;
  visibility: number;
  zones: { water: number; rain: number; lineWater?: number }[];
}

export interface TyreSnapshot {
  water: number;
  compound: number;
  temperature: number;
  wear: number;
  age: number;
  grip: number;
  slip: number;
}

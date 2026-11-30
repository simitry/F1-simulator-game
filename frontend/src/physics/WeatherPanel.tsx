import { compounds, weatherModes, type TyreSelection, type TyreSnapshot, type WeatherSetup, type WeatherSnapshot } from './weatherTypes';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const percent = (value: number) => `${number.format(value * 100)} %`;

export function weatherLabel(weather: WeatherSnapshot) {
  if (weather.rain >= 0.65) return 'Pluie intense';
  if (weather.rain >= 0.33) return 'Pluie modérée';
  if (weather.rain >= 0.02) return 'Pluie légère';
  if (weather.water >= 0.08) return 'Piste en assèchement';
  return weather.humidity >= 0.70 ? 'Nuageux' : 'Sec';
}

export function TyreSelectionControl({ label, value, onChange, disabled }: {
  label: string; value: TyreSelection; onChange: (value: TyreSelection) => void; disabled?: boolean;
}) {
  return <label className="circuit-choice">{label}
    <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as TyreSelection)}>
      <option value="automatic">Stratégie automatique</option>
      <option value="manual">Choisir mes pneus</option>
    </select>
  </label>;
}

export function WeatherControls({ setup, onChange, locked, weather, tyres, historicalAvailable }: {
  setup: WeatherSetup;
  onChange: (setup: WeatherSetup) => void;
  locked: boolean;
  weather?: WeatherSnapshot;
  tyres?: TyreSnapshot;
  historicalAvailable: boolean;
}) {
  const tyreSelection = setup.tyreSelection ?? 'manual';
  return (
    <details className="weather-controls control-drawer">
      <summary>Météo et pneus</summary>
      <div className="weather-options">
        <label className="circuit-choice">Scénario météo
          <select disabled={locked} value={setup.mode}
            onChange={(event) => onChange({ ...setup, mode: event.target.value as WeatherSetup['mode'] })}>
            {Object.entries(weatherModes).map(([key, mode]) => <option key={key} value={key} disabled={key === 'historical' && !historicalAvailable}>
              {key === 'historical' && !historicalAvailable ? `${mode.label} · relevés indisponibles` : mode.label}
            </option>)}
          </select>
        </label>
        <TyreSelectionControl label="Gestion des pneus" value={tyreSelection} disabled={locked}
          onChange={(tyreSelection) => onChange({ ...setup, tyreSelection })} />
        {tyreSelection === 'manual' && <label className="circuit-choice">Composé au départ
          <select disabled={locked} value={setup.compound}
            onChange={(event) => onChange({ ...setup, compound: Number(event.target.value) })}>
            {compounds.map((name, i) => <option key={name} value={i}>{name}</option>)}
          </select>
        </label>}
        {setup.mode === 'dynamic' && (
          <label className="circuit-choice">Graine
            <input type="number" min={0} max={4294967295} disabled={locked} value={setup.seed}
              onChange={(event) => onChange({ ...setup, seed: Math.max(0, Math.min(4294967295, Math.trunc(event.target.valueAsNumber || 0))) })} />
          </label>
        )}
        {setup.mode === 'custom' && (
          <label className="circuit-choice">Intensité de pluie · {percent(setup.rain)}
            <input type="range" min={0} max={1} step={0.01} disabled={locked} value={setup.rain}
              aria-label="Intensité de pluie" onChange={(event) => onChange({ ...setup, rain: event.target.valueAsNumber })} />
          </label>
        )}
      </div>
      {setup.mode === 'historical' && (
        <p className="simulation-hint">OpenF1 2024 · températures et pluie relevées, intensité estimée.</p>
      )}
      {setup.mode === 'reference' && <p className="simulation-hint">En course, ce réglage utilise une météo sèche simulée.</p>}
      {weather && <p className="simulation-hint">{weatherLabel(weather)} · eau moyenne {percent(weather.water)}</p>}
      {tyres && <p className="simulation-hint">{compounds[tyres.compound]} · {number.format(tyres.temperature)} °C · usure {percent(tyres.wear)}</p>}
      <p className="simulation-hint">Réglages appliqués au prochain départ.</p>
    </details>
  );
}

export function WeatherDiagnostics({ weather, tyres }: { weather: WeatherSnapshot; tyres?: TyreSnapshot }) {
  return (
    <section className="diagnostic-card weather-diagnostics" aria-labelledby="weather-heading">
      <div className="diagnostic-header">
        <h4 id="weather-heading">Diagnostic météo et pneus</h4>
        <span>{weatherLabel(weather)}</span>
      </div>
      <div className="weather-zone-list" aria-label="Humidité par portion, dans l’ordre des stations">
        {weather.zones.map((zone, i) => (
          <span key={i} title={`Portion ${i + 1} · eau ${percent(zone.water)} · sur la ligne ${percent(zone.lineWater ?? zone.water)} · pluie ${percent(zone.rain)}`}
            style={{ backgroundColor: `rgba(105, 180, 255, ${0.10 + 0.88 * zone.water})` }} />
        ))}
      </div>
      <div className="weather-measures">
        <dl className="diagnostic-contact">
          <dt>Air / piste</dt><dd>{number.format(weather.air)} / {number.format(weather.track)} °C</dd>
          <dt>Humidité de l’air</dt><dd>{percent(weather.humidity)}</dd>
          <dt>Vent simulé</dt><dd>{number.format(weather.wind)} m/s</dd>
          <dt>Visibilité relative</dt><dd>{percent(weather.visibility)}</dd>
          <dt>Pluie moyenne</dt><dd data-rain={weather.rain}>{percent(weather.rain)}</dd>
          <dt>Eau moyenne</dt><dd data-water={weather.water}>{percent(weather.water)}</dd>
        </dl>
        {tyres && (
          <dl className="diagnostic-contact">
            <dt>Composé</dt><dd>{compounds[tyres.compound]}</dd>
            <dt>Âge simulé</dt><dd>{number.format(tyres.age)} s</dd>
            <dt>Usure</dt><dd data-wear={tyres.wear}>{percent(tyres.wear)}</dd>
            <dt>Température</dt><dd>{number.format(tyres.temperature)} °C</dd>
            <dt>Eau sous la voiture</dt><dd>{percent(tyres.water)}</dd>
            <dt>Facteur d’adhérence</dt><dd data-grip={tyres.grip}>{percent(tyres.grip)}</dd>
            <dt>Dérive maximale des essieux</dt><dd>{number.format(tyres.slip * 180 / Math.PI)}°</dd>
          </dl>
        )}
      </div>
    </section>
  );
}

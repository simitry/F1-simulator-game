import { useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import type { CircuitId } from '../circuits';
import { bounds, decisionRates, defaultSandbox, parseSandbox, sandboxPresets, type SandboxSetup } from './sandboxConfig';
import type { SandboxResult } from './sandboxSession';
import { downloadText } from './telemetryRecorder';
import { compounds } from './weatherTypes';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const outcome = { running: 'En cours', complete: 'Scénario terminé', stopped: 'Monoplace arrêtée',
  contact: 'Contact enregistré', limit: 'Durée maximale atteinte' } as const;

export function SandboxPanel({ track, locked, result, start }: {
  track: CircuitTrack;
  locked: boolean;
  result?: SandboxResult;
  start: (setup: SandboxSetup, headless?: boolean) => void;
}) {
  const circuit = track.id as CircuitId;
  const key = `f1-sandbox-v1-${circuit}`;
  const [setup, setSetup] = useState(() => defaultSandbox(circuit));
  const [message, setMessage] = useState('');

  function action(work: () => void) {
    try { work(); } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action indisponible.');
    }
  }

  function field(name: keyof typeof bounds, label: string, step = 1, max = bounds[name][1]) {
    return <label className="circuit-choice">{label}
      <input type="number" value={Number.isNaN(setup[name]) ? '' : setup[name]} min={bounds[name][0]} max={max} step={step}
        onChange={(event) => setSetup({ ...setup, [name]: event.target.valueAsNumber })} />
    </label>;
  }

  function apply(text: string) {
    setSetup(parseSandbox(JSON.parse(text), track));
    setMessage('Scénario restauré.');
  }

  return (
    <section className="sandbox-panel" aria-labelledby="sandbox-heading">
      <h3 id="sandbox-heading">{sandboxPresets[circuit].title}</h3>
      <form onSubmit={(event) => { event.preventDefault(); action(() => { setMessage(''); start(parseSandbox(setup, track)); }); }}>
        <fieldset disabled={locked}>
          <legend>Conditions initiales</legend>
          <div className="sandbox-fields">
            {field('station', 'Position sur l’axe (m)', 0.1, Math.floor(track.length_m))}
            {field('speed', 'Vitesse initiale (km/h)')}
            {circuit === 'jeddah' && field('obstacle', 'Position de la voiture arrêtée (m)', 0.1, Math.floor(track.length_m))}
            <label className="circuit-choice">Composé au départ
              <select value={setup.compound} onChange={(event) => setSetup({ ...setup, compound: Number(event.target.value) })}>
                {compounds.map((compound, index) => <option key={compound} value={index}>{compound}</option>)}
              </select>
            </label>
            {field('rain', 'Intensité de pluie (%)')}
            {field('delay', 'Début de la pluie (s)')}
          </div>
          {circuit === 'spa' && setup.station > 0 && <p className="simulation-hint">Le premier chrono couvre le segment jusqu’à la ligne.</p>}
          <details className="sandbox-options">
            <summary>Réglages avancés</summary>
            <div className="sandbox-fields">
              {field('lane', 'Décalage latéral (m)', 0.1)}
              {field('mass', 'Masse (kg)')}
              {field('power', 'Puissance aux roues (kW)')}
              {field('grip', 'Multiplicateur d’adhérence', 0.01)}
              {field('temperature', 'Température de gomme (°C)')}
              {field('wear', 'Usure initiale (%)')}
              {field('humidity', 'Humidité de l’air (%)')}
              {field('seed', 'Graine météo')}
              {field('sensorRange', 'Portée des capteurs (m)')}
              <label className="circuit-choice">Décisions du pilote (Hz)
                <select value={setup.decisionHz} onChange={(event) => setSetup({ ...setup, decisionHz: Number(event.target.value) })}>
                  {decisionRates.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
                </select>
              </label>
              {field('duration', 'Durée maximale (s)')}
            </div>
          </details>
          <div className="simulation-actions">
            <button type="submit">Lancer le scénario</button>
            <button type="button" onClick={() => action(() => {
              setMessage('');
              start(parseSandbox(setup, track), true);
            })}>Calculer sans animation</button>
            <button type="button" onClick={() => action(() => {
              localStorage.setItem(key, JSON.stringify(parseSandbox(setup, track)));
              setMessage('Scénario sauvegardé dans ce navigateur.');
            })}>Sauvegarder</button>
            <button type="button" onClick={() => action(() => {
              const saved = localStorage.getItem(key);
              if (!saved) throw new Error('Aucun scénario sauvegardé pour ce circuit.');
              apply(saved);
            })}>Restaurer</button>
            <button type="button" onClick={() => action(() => downloadText(`scenario-${circuit}.json`,
              JSON.stringify(parseSandbox(setup, track), null, 2), 'application/json'))}>Exporter le scénario</button>
            <button type="button" onClick={() => { setSetup(defaultSandbox(circuit)); setMessage('Préréglage restauré.'); }}>Préréglage</button>
          </div>
          <label className="circuit-choice sandbox-import">Importer un scénario JSON
            <input type="file" accept=".json,application/json" onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (!file) return;
              if (file.size > 16_384) { setMessage('Fichier de scénario trop volumineux.'); return; }
              void file.text().then((text) => action(() => apply(text))).catch(() => setMessage('Fichier illisible.'));
            }} />
          </label>
        </fieldset>
      </form>
      {message && <p className="simulation-hint" role="status">{message}</p>}
      {result && <dl className="diagnostic-contact" data-sandbox-result={result.status}>
        <dt>Résultat</dt><dd>{outcome[result.status]}</dd>
        {circuit === 'monza' && <>
          <dt>Distance parcourue pendant le freinage</dt><dd data-stop-distance={result.distance}>{number.format(result.distance)} m</dd>
          <dt>Effort maximal au freinage</dt><dd>{number.format(result.peakBrake / 1000)} kN</dd>
        </>}
      </dl>}
    </section>
  );
}

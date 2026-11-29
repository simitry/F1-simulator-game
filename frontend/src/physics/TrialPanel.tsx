import { useMemo, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { cornerReview, qualifyingDelta } from './qualifyingGhost';
import { driverNames, type DriverCode } from './neuralRoute';
import type { SectorSignals, TrialView } from './timeTrial';
import benchmark from './models/benchmark.json';
import historical from './historical-traces.json';

const simulated = benchmark.circuits as Record<string, { profiles: Record<DriverCode,
  { flying_sectors_s?: number[]; flying_sector_signals?: SectorSignals[] }> }>;
const qualifying = historical.circuits as Record<string, Record<DriverCode, { sectors_s?: (number | null)[] }>>;
const decimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const metric = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

function seconds(time?: number | null) { return time == null ? '—' : `${decimal.format(time)} s`; }

function lapTime(time?: number) {
  if (time === undefined) return '—';
  const ms = Math.round(time * 1000);
  return `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`;
}

export default function TrialPanel({ track, trial, ghostSource }: {
  track: CircuitTrack; trial: TrialView; ghostSource: DriverCode | 'personal';
}) {
  const [driver, setDriver] = useState<DriverCode>('VER');
  const reference = simulated[track.id]?.profiles[driver];
  const official = qualifying[track.id]?.[driver]?.sectors_s;
  const last = trial.last;
  const delta = ghostSource === 'personal' ? trial.delta
    : trial.time === undefined ? undefined : qualifyingDelta(track, ghostSource, trial.time, trial.station);
  const review = useMemo(() => last ? cornerReview(track, last, driver) : [], [track, last, driver]);
  const status = trial.time === undefined ? 'Prends de la vitesse. Le chrono part sur la ligne.'
    : trial.invalid ? 'Tour invalidé. Continue jusqu’à la ligne pour relancer le chrono.'
      : trial.lastInvalid ? 'Tour précédent invalidé' : undefined;
  return <section className="trial-panel" aria-labelledby="trial-heading" data-trial-time={trial.time} data-trial-best={trial.best?.time}>
    <h3 id="trial-heading">Contre-la-montre</h3>
    <dl className="simulation-readout">
      <dt>Tour en cours</dt><dd>{lapTime(trial.time)}</dd>
      <dt>Record personnel</dt><dd>{lapTime(trial.best?.time)}</dd>
      <dt>{ghostSource === 'personal' ? 'Écart au fantôme' : 'Écart estimé au fantôme'}</dt>
      <dd className={delta === undefined ? undefined : delta < 0 ? 'trial-ahead' : 'trial-behind'}>
        {delta === undefined ? '—' : `${delta < 0 ? '−' : '+'}${seconds(Math.abs(delta))}`}</dd>
    </dl>
    {status && <p className="simulation-hint" role="status">{status}</p>}
    <label className="circuit-choice">Pilote de comparaison
      <select value={driver} onChange={(event) => setDriver(event.target.value as DriverCode)}>
        {Object.entries(driverNames).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
    <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Chronos par secteur">
      <table className="diagnostic-table">
        <thead><tr><th>Secteur</th><th>En cours</th><th>Dernier valide</th><th>Pilote simulé (sec)</th><th>Qualif. 2024</th></tr></thead>
        <tbody>{[0, 1, 2].map((i) => <tr key={i}><th scope="row">S{i + 1}</th>
          <td>{seconds(trial.sectors[i])}</td><td>{seconds(last?.sectors[i])}</td>
          <td>{seconds(reference?.flying_sectors_s?.[i])}</td><td>{seconds(official?.[i])}</td></tr>)}</tbody>
      </table>
    </div>
    <p className="simulation-hint">Secteurs simulés sur des repères cartographiques estimés. Qualifications 2024 issues des relevés.</p>
    {last && <details>
      <summary>Freinage et vitesses du dernier tour</summary>
      <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Freinage par secteur">
        <table className="diagnostic-table">
          <thead><tr><th>Secteur</th><th>Vitesse min. personnelle / pilote simulé</th><th>Premier freinage personnel / pilote simulé</th></tr></thead>
          <tbody>{[0, 1, 2].map((i) => {
            const mine = last.signals[i], other = reference?.flying_sector_signals?.[i];
            const speed = (value?: number) => value === undefined ? '—' : `${metric.format(value * 3.6)} km/h`;
            const position = (value?: number) => value === undefined ? '—' : `${metric.format(value)} m`;
            return <tr key={i}><th scope="row">S{i + 1}</th><td>{speed(mine?.minimum)} / {speed(other?.minimum)}</td>
              <td>{position(mine?.brakeAt)} / {position(other?.brakeAt)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p className="simulation-hint">Distances le long du tour depuis la ligne de départ.</p>
    </details>}
    {last && <details>
      <summary>Coach · Analyse virage par virage</summary>
      <p className="simulation-hint">Écarts estimés par rapport au tour de {driverNames[driver]} en qualification 2024.</p>
      {review.length === 0 ? <p>Pas assez de positions comparables pour ce tour.</p> : <>
        <ol>
          {review.filter(({ delta }) => delta > 0).slice(0, 3).map((entry) => <li key={entry.index}>
            {entry.label} · +{decimal.format(entry.delta)} s
            {entry.brakeDelta !== undefined && ` · freinage ${metric.format(Math.abs(entry.brakeDelta))} m plus ${entry.brakeDelta < 0 ? 'tôt' : 'tard'}`}
            {entry.speedDelta < -1 && ` · sortie ${metric.format(-entry.speedDelta)} km/h plus lente`}
          </li>)}
        </ol>
        <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Écarts par virage">
          <table className="diagnostic-table">
            <thead><tr><th>Virage</th><th>Écart temps</th><th>Écart freinage</th><th>Écart vitesse sortie</th></tr></thead>
            <tbody>{review.slice().sort((a, b) => a.index - b.index).map((entry) => <tr key={entry.index}>
              <th scope="row">{entry.label}</th><td>{seconds(entry.delta)}</td>
              <td>{entry.brakeDelta === undefined ? '—' : `${metric.format(entry.brakeDelta)} m`}</td>
              <td>{metric.format(entry.speedDelta)} km/h</td>
            </tr>)}</tbody>
          </table>
        </div>
        <a href="#run-telemetry">Voir les courbes de vitesse et de freinage</a>
      </>}
    </details>}
  </section>;
}

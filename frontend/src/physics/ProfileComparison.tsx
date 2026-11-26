import { useState } from 'react';
import { driverNames, type DriverCode, type ModelManifest } from './neuralRoute';
import manifestJson from './models/manifest.json';
import benchmark from './models/benchmark.json';

const manifest: ModelManifest = manifestJson;
const drivers = Object.keys(driverNames) as DriverCode[];
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });

const current = benchmark.schema_version === 1 && benchmark.dataset === manifest.dataset
  && drivers.every((code) => benchmark.model_hashes[code] === manifest.models[code].onnx.sha256);

export default function ProfileComparison({ trackId }: { trackId: string }) {
  const [circuit, setCircuit] = useState<keyof typeof benchmark.circuits>(trackId === 'jeddah' ? 'jeddah' : 'monza');
  const track = benchmark.circuits[circuit];
  const rows = [{ code: 'rules', label: 'Pilote à règles', values: track.baseline },
    ...drivers.map((code) => ({ code, label: driverNames[code], values: track.profiles[code] }))];
  return (
    <>
      <div className="profile-comparison-section">
        <h3>Un tour, monoplaces identiques</h3>
        <label className="circuit-choice">Circuit du benchmark
          <select value={circuit} onChange={(event) => setCircuit(event.target.value as typeof circuit)}>
            <option value="monza">Monza · entraînement</option>
            <option value="jeddah">Jeddah · circuit tenu à l’écart</option>
          </select>
        </label>
        <p className="diagnostic-note">Tours simulés en solo, même voiture, départ arrêté et adhérence fixe.</p>
        {current ? <div className="comparison-scroll" tabIndex={0} aria-label="Résultats des tours simulés" role="region">
          <table className="diagnostic-table profile-comparison-table">
            <thead><tr><th scope="col">Pilote</th><th scope="col">Tour</th><th scope="col">Vitesse de pointe</th>
              <th scope="col">Écart max. à l’axe</th><th scope="col">Frein actif</th><th scope="col">Contacts</th>
              <th scope="col">Cibles suivies</th></tr></thead>
            <tbody>{rows.map(({ code, label, values }) => (
              <tr key={code} data-compare={code}>
                <th scope="row">{label}</th><td>{number.format(values.lap_s)} s</td>
                <td>{number.format(values.peak_speed_kmh)} km/h</td><td>{number.format(values.max_offset_m)} m</td>
                <td>{percent.format(values.brake_fraction)}</td><td>{values.contacts}</td>
                <td>{values.applied + values.corrected > 0
                  ? percent.format(values.applied / (values.applied + values.corrected)) : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div> : <p role="status">Les mesures de tour attendent un benchmark avec les modèles actuels.</p>}
      </div>
      <div className="profile-comparison-section">
        <h3>Prédictions sur les qualifications de Jeddah 2024</h3>
        <p className="diagnostic-note">La séance est réservée au test. Spa sert à la sélection des modèles.</p>
        <div className="comparison-scroll" tabIndex={0} aria-label="Erreurs sur le relevé de qualifications" role="region">
          <table className="diagnostic-table profile-comparison-table">
            <thead><tr><th scope="col">Pilote</th><th scope="col">Erreur vitesse</th><th scope="col">Erreur accélérateur</th>
              <th scope="col">Score F1 du freinage</th></tr></thead>
            <tbody>{drivers.map((code) => {
              const { speed_mae_kmh, throttle_mae_pct, brake } = manifest.models[code].evaluation.test.model;
              return <tr key={code}><th scope="row">{driverNames[code]}</th><td>{number.format(speed_mae_kmh)} km/h</td>
                <td>{number.format(throttle_mae_pct)} points</td><td>{percent.format(brake.f1)}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}

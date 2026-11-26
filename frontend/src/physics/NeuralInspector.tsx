import { useState } from 'react';
import { driverNames, type NeuralTelemetry, type PaceCorrection } from './neuralRoute';
import type { VehicleSnapshot } from './wasmTypes';
import { NetworkConnections } from './NetworkConnections';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const corrections: Record<PaceCorrection, string> = {
  'none': 'Cible du modèle appliquée',
  'reference-limit': 'Plafond de vitesse du pilote à règles',
  'minimum-pace': 'Seuil de vitesse du pilote à règles',
  'recovering': 'Récupération à règles',
  'blocked': 'Arrêt du pilote à règles',
  'race': 'Allure adaptée à la course',
  'grip': 'Allure réduite selon l’adhérence',
};
const layerNames = ['Couche cachée 1', 'Couche cachée 2', 'Sortie'];
const outputNames = ['Vitesse', 'Accélérateur', 'Frein actif'];

export function NeuralInspector({ neural, speedTarget, vehicle }: {
  neural: NeuralTelemetry;
  speedTarget: number;
  vehicle: VehicleSnapshot;
}) {
  const [layer, setLayer] = useState(0);
  const [selected, setSelected] = useState(0);
  const { inference, prediction, requestedSpeed, correction, interventions } = neural;
  const { manifest, model } = inference;
  const outputs = [prediction.speed / 105, prediction.throttle, prediction.brake];
  const values = [prediction.hidden[0], prediction.hidden[1], outputs][layer];
  const inputs = [prediction.normalized, ...prediction.hidden][layer];
  const intensity = Math.max(1, ...values);
  const current = model.layers[layer];
  const outOfTraining = manifest.offsets_m.filter((_, index) => prediction.observations[index] < model.normalization.min[index]
    || prediction.observations[index] > model.normalization.max[index]).length;
  const profile = model.profile.train;
  const testCircuit = manifest.splits.test.join(', ');
  const test = model.evaluation.test.model;

  return (
    <section id="neural-inspector" className="diagnostics neural-inspector" aria-labelledby="neural-heading">
      <div className="diagnostic-header">
        <h3 id="neural-heading">Inspecteur neuronal</h3>
        <span>{driverNames[inference.driver]} · MLP {manifest.architecture.join(' → ')}</span>
      </div>
      <p className="diagnostic-note">
        ONNX · {inference.rows.toLocaleString('fr-FR')} positions calculées en {number.format(inference.inferenceMs)} ms.
        {' '}Échantillon utilisé à la station {number.format(prediction.station)} m.
      </p>
      <div className="diagnostic-measures neural-measures">
        <div className="diagnostic-card">
          <h4>Observations géométriques</h4>
          <table className="diagnostic-table">
            <thead><tr><th>Décalage</th><th>Courbure (km⁻¹)</th><th>Normalisée</th></tr></thead>
            <tbody>{manifest.offsets_m.map((offset, index) => (
              <tr key={offset}>
                <th scope="row">{offset > 0 ? '+' : ''}{offset} m</th>
                <td>{number.format(1000 * prediction.observations[index])}</td>
                <td>{number.format(prediction.normalized[index])}</td>
              </tr>
            ))}</tbody>
          </table>
          {outOfTraining > 0 && <p className="diagnostic-note">{outOfTraining} valeur{outOfTraining > 1 && 's'} hors de la plage d’entraînement.</p>}
        </div>
        <div className="diagnostic-card">
          <h4>Prédictions du réseau</h4>
          <dl className="diagnostic-contact">
            <dt>Vitesse historique estimée</dt><dd>{number.format(3.6 * prediction.speed)} km/h</dd>
            <dt>Accélérateur estimé</dt><dd>{number.format(100 * prediction.throttle)} %</dd>
            <dt>Score de frein actif</dt><dd>{number.format(prediction.brake)}</dd>
          </dl>
          <p className="diagnostic-note">Le score indique un état de freinage, avec seuil {number.format(model.brake_threshold)}.</p>
        </div>
        <div className="diagnostic-card">
          <h4>Décision du simulateur</h4>
          <dl className="diagnostic-contact">
            <dt>Allure demandée</dt><dd>{number.format(requestedSpeed * 3.6)} km/h</dd>
            <dt>Allure retenue</dt><dd>{number.format(speedTarget * 3.6)} km/h</dd>
            <dt>Accélérateur appliqué</dt><dd>{number.format(100 * vehicle.throttle)} %</dd>
            <dt>Frein appliqué</dt><dd>{number.format(100 * vehicle.brake)} %</dd>
            <dt>Braquage à règles</dt><dd>{number.format(vehicle.steering * 180 / Math.PI)}°</dd>
          </dl>
          <p className="neural-correction" data-correction={correction}>{corrections[correction]}</p>
          {interventions.length > 0 && <ol className="neural-interventions" aria-label="Corrections dans l’ordre d’application">
            {interventions.map(({ reason, before, after }) => <li key={reason}>
              {corrections[reason]} · {number.format(before * 3.6)} → {number.format(after * 3.6)} km/h
            </li>)}
          </ol>}
          <p className="diagnostic-note" data-ai-decisions={neural.decisions}>
            {neural.applied.toLocaleString('fr-FR')} cibles suivies sur {neural.decisions.toLocaleString('fr-FR')} décisions.
          </p>
        </div>
      </div>
      <div className="diagnostic-card neural-network">
        <h4>Activations et poids</h4>
        <label className="circuit-choice">
          Couche à inspecter
          <select value={layer} onChange={(event) => { setLayer(Number(event.target.value)); setSelected(0); }}>
            {layerNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
        <div className="neural-nodes" aria-label="Neurones de la couche sélectionnée">
          {Array.from(values, (value, index) => (
            <button key={index} type="button" aria-pressed={selected === index}
              aria-label={layer === 2 ? outputNames[index] : `Neurone ${index + 1}`}
              title={number.format(value)} onClick={() => setSelected(index)}
              style={{ backgroundColor: `rgba(143, 220, 255, ${0.08 + 0.44 * value / intensity})` }}>
              {layer === 2 ? outputNames[index] : index + 1}
            </button>
          ))}
        </div>
        <p className="diagnostic-note">{layer === 2 && selected === 0 ? 'Sortie normalisée' : 'Activation'} {number.format(values[selected])}</p>
        <NetworkConnections weights={current.weights[selected]} bias={current.bias[selected]} values={inputs}
          selection={layer === 2 ? outputNames[selected] : `Neurone ${selected + 1}`}
          sourceLabel={(origin) => layer === 0 ? `${manifest.offsets_m[origin]} m` : `Neurone ${origin + 1}`} />
      </div>
      <details className="neural-profile">
        <summary>Profil d’entraînement et résultats</summary>
        <p>
          {profile.samples.toLocaleString('fr-FR')} mesures sur {profile.laps} tours.
          {' '}Vitesse médiane {number.format(profile.speed_kmh_quantiles[1])} km/h,
          {' '}accélérateur moyen {number.format(profile.mean_throttle_pct)} %,
          {' '}frein actif sur {number.format(100 * profile.braking_fraction)} % des mesures.
        </p>
        <p>
          Séance de test {testCircuit} · erreur moyenne de vitesse {number.format(test.speed_mae_kmh)} km/h,
          {' '}d’accélérateur {number.format(test.throttle_mae_pct)} points,
          {' '}F1 frein {number.format(test.brake.f1)}.
        </p>
      </details>
    </section>
  );
}

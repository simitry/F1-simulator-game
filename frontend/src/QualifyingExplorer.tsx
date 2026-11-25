import { useState } from 'react';
import type { QualifyingDataset } from './qualifyingDataset';

const counts = new Intl.NumberFormat('fr-FR');
const seconds = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export function QualifyingExplorer({ dataset }: { dataset: QualifyingDataset }) {
  const [selectedCircuit, setSelectedCircuit] = useState(dataset.sessions[0].circuit);
  const session = dataset.sessions.find(({ circuit }) => circuit === selectedCircuit) ?? dataset.sessions[0];
  const drivers = Object.entries(session.drivers).sort(
    ([, left], [, right]) => left.display_lap.lap_time_s - right.display_lap.lap_time_s,
  );

  return (
    <section aria-labelledby="qualifying-heading">
      <div className="qualifying-header">
        <h2 id="qualifying-heading">Trajectoires en qualifications {dataset.season}</h2>
        <label className="circuit-choice">
          Circuit
          <select value={session.circuit} onChange={(event) => setSelectedCircuit(event.target.value)}>
            {dataset.sessions.map(({ circuit, name }) => (
              <option key={circuit} value={circuit}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="telemetry-layout">
        <figure className="telemetry-chart">
          <a href={session.imageUrl} target="_blank" rel="noreferrer">
            <img
              src={session.imageUrl}
              alt={`Trajectoires OpenF1 des quatre pilotes à ${session.name}, dans un repère local approximatif.`}
              width="1650"
              height="1050"
            />
            <span>Ouvrir le graphique en grand</span>
          </a>
          <figcaption>
            Positions OpenF1 dans un repère local approximatif. Le cercle marque le premier point reçu.
          </figcaption>
        </figure>
        <section className="lap-results" aria-labelledby="qualifying-results-heading">
          <h3 id="qualifying-results-heading">{session.name} · Tours affichés</h3>
          <table>
            <thead>
              <tr>
                <th scope="col">Pilote</th>
                <th scope="col">Chrono</th>
                <th scope="col">Positions</th>
              </tr>
            </thead>
            <tbody>
              {drivers.map(([code, driver]) => (
                <tr key={code}>
                  <th scope="row">{driver.name}</th>
                  <td>{seconds.format(driver.display_lap.lap_time_s)} s</td>
                  <td>{counts.format(driver.display_lap.position_samples)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="dataset-totals">
            {counts.format(dataset.rows.laps)} tours et {counts.format(dataset.rows.telemetry)} mesures
            voiture au total sur les quatre circuits.
          </p>
        </section>
      </div>
    </section>
  );
}

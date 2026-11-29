import { CircuitExplorer } from './CircuitExplorer';
import { QualifyingExplorer } from './QualifyingExplorer';
import type { CircuitTrack } from './circuitMap';
import type { MonzaTelemetry } from './monzaTelemetry';
import type { QualifyingDataset } from './qualifyingDataset';

const seconds = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

function MonzaOverview({ telemetry }: { telemetry?: MonzaTelemetry }) {
  const drivers = Object.entries(telemetry?.drivers ?? {}).sort(
    ([, left], [, right]) => left.lap_time_s - right.lap_time_s,
  );

  return (
    <>
      {telemetry ? (
        <div className="telemetry-layout">
          <figure className="telemetry-chart">
            <a href={telemetry.imageUrl} target="_blank" rel="noreferrer">
              <img
                src={telemetry.imageUrl}
                alt="Vitesse, accélérateur et état du freinage au fil du tour pour les quatre pilotes de Monza."
                width="1650"
                height="1200"
              />
              <span>Ouvrir le graphique en grand</span>
            </a>
            <figcaption>
              Mesures observées via {telemetry.source}. Le début de chaque tour est estimé.
            </figcaption>
          </figure>
          <section className="lap-results" aria-labelledby="lap-results-heading">
            <h3 id="lap-results-heading">Tours affichés</h3>
            <table>
              <thead>
                <tr>
                  <th scope="col">Pilote</th>
                  <th scope="col">Chrono</th>
                  <th scope="col">Mesures</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map(([code, driver]) => (
                  <tr key={code}>
                    <th scope="row">{driver.name}</th>
                    <td>{seconds.format(driver.lap_time_s)} s</td>
                    <td>{driver.samples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      ) : (
        <section className="lap-results">
          <p>Générez le relevé OpenF1 depuis la racine du projet, puis redémarrez Vite.</p>
          <pre><code>{'.\\.venv\\Scripts\\python.exe -m experiments.plot_monza_openf1'}</code></pre>
        </section>
      )}
    </>
  );
}

export function App({
  telemetry,
  qualifying,
  track,
}: {
  telemetry?: MonzaTelemetry;
  qualifying?: QualifyingDataset;
  track?: CircuitTrack;
}) {
  const history = qualifying ? (
    <>
      <QualifyingExplorer dataset={qualifying} />
      {telemetry && (
        <details className="history-details">
          <summary>Vitesse, accélérateur et freinage à Monza</summary>
          <MonzaOverview telemetry={telemetry} />
        </details>
      )}
    </>
  ) : track && !telemetry ? (
    <p>Les courbes de qualifications 2024 sont intégrées au panneau <a href="#run-telemetry">Télémétrie et comparaison historique</a>.</p>
  ) : (
    <section aria-labelledby="monza-heading">
      <h2 id="monza-heading">Qualifications de Monza 2024</h2>
      <MonzaOverview telemetry={telemetry} />
    </section>
  );

  return (
    <main className="workspace">
      <header className="page-header">
        <div className="identity-mark" aria-hidden="true"><i /><i /><i /></div>
        <div><h1>F1 Neural Racing Simulator</h1>
          {!track && <p>Données de qualifications</p>}</div>
      </header>
      {track ? (
        <>
          <CircuitExplorer initial={track} />
          <details className="history-details">
            <summary>Trajectoires et télémétrie historiques</summary>
            {history}
          </details>
        </>
      ) : history}
    </main>
  );
}

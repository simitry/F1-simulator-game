import type { MonzaTelemetry } from './monzaTelemetry';

const seconds = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export function App({ telemetry }: { telemetry?: MonzaTelemetry }) {
  const drivers = Object.entries(telemetry?.drivers ?? {}).sort(
    ([, left], [, right]) => left.lap_time_s - right.lap_time_s,
  );

  return (
    <main className="workspace">
      <header className="page-header">
        <h1>F1 Neural Racing Simulator</h1>
        <p>Phase 0 · Télémétrie historique</p>
      </header>
      <h2>Qualifications de Monza 2024</h2>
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
    </main>
  );
}

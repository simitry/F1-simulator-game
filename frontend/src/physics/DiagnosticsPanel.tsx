import { TelemetryChart, type Series } from './TelemetryChart';
import { diagnosticVectors, vectorScale, type DiagnosticLayers } from './diagnosticVectors';
import type { ReferenceTelemetry } from './referenceDriver';
import type { VehicleSnapshot } from './wasmTypes';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const format = (value: number) => number.format(Math.abs(value) < 0.005 ? 0 : value);
const layersList: [keyof DiagnosticLayers, string][] = [
  ['vectors', 'Vecteurs'], ['sensors', 'Rayons'], ['boundaries', 'Limites et colliders'], ['trajectory', 'Trajectoire'],
];
const speedSeries: Series[] = [
  { label: 'Vitesse', color: '#82c7ff', value: (sample) => Math.hypot(sample.forward, sample.lateral) * 3.6 },
];
const pedalSeries: Series[] = [
  { label: 'Accélérateur', color: '#86f6a6', value: (sample) => sample.throttle * 100 },
  { label: 'Frein', color: '#ff7575', value: (sample) => sample.brake * 100 },
];
const forceSeries: Series[] = [
  { label: 'Longitudinale', color: '#ffe089', value: (sample) => sample.forceX / 1000 },
  { label: 'Latérale', color: '#ffac70', value: (sample) => sample.forceY / 1000 },
];
const elevationSeries: Series[] = [{ label: 'Altitude', color: '#93e8d8', value: (sample) => sample.road?.elevation ?? 0 }];

export function DiagnosticsPanel({ vehicle, history, layers, setLayers, scale, setScale, reference, perspective, historyNote }: {
  vehicle: VehicleSnapshot;
  history: VehicleSnapshot[];
  layers: DiagnosticLayers;
  setLayers: (layers: DiagnosticLayers) => void;
  scale: number;
  setScale: (scale: number) => void;
  reference?: ReferenceTelemetry;
  perspective: boolean;
  historyNote?: string;
}) {
  const samples = history[history.length - 1]?.tick === vehicle.tick ? history : [...history, vehicle];
  const topSpeed = Math.max(100, ...samples.map(speedSeries[0].value));
  const forceLimit = Math.max(8, ...samples.map((sample) => Math.max(Math.abs(sample.forceX), Math.abs(sample.forceY)) / 1000));
  const chartSpeedLimit = Math.ceil(topSpeed / 100) * 100;
  const chartForceLimit = Math.ceil(forceLimit / 4) * 4;
  const altitude = vehicle.road ? samples.map(elevationSeries[0].value) : [];
  const grade = vehicle.road ? vehicle.road.gradeX * Math.cos(vehicle.heading) + vehicle.road.gradeY * Math.sin(vehicle.heading) : 0;

  return (
    <section id="diagnostics" className="diagnostics" aria-labelledby="diagnostic-heading">
      <div className="diagnostic-header">
        <h3 id="diagnostic-heading">Diagnostic de simulation</h3>
        <span>Pas {format(vehicle.tick)} · {format(vehicle.time)} s</span>
      </div>
      <fieldset className="diagnostic-layers">
        <legend>Calques du rendu</legend>
        {layersList.map(([key, label]) => (
          <label key={key}>
            <input type="checkbox" checked={layers[key]} onChange={(event) => setLayers({ ...layers, [key]: event.target.checked })} />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="diagnostic-measures">
        <div className="diagnostic-card">
          <h4>Vecteurs dans le repère voiture</h4>
          <label className="diagnostic-scale">
            Échelle ×{format(scale)}
            <input type="range" min="0.5" max="4" step="0.5" value={scale}
              aria-label="Échelle des vecteurs" onChange={(event) => setScale(event.target.valueAsNumber)} />
          </label>
          <table className="diagnostic-table">
            <thead><tr><th scope="col">Grandeur</th><th scope="col">Avant / gauche</th></tr></thead>
            <tbody>
              {diagnosticVectors(vehicle).map((vector) => (
                <tr key={vector.label}>
                  <th scope="row"><span className="diagnostic-swatch" style={{ background: vector.color }} />{vector.label}</th>
                  <td>{format(vector.x)} / {format(vector.y)} {vector.unit}</td>
                </tr>
              ))}
              <tr><th scope="row">Appui vers le sol</th><td>{format(vehicle.downforce)} N</td></tr>
            </tbody>
          </table>
          <p className="diagnostic-note">
            À ×1, {perspective ? '6 m dans la scène' : '28 px'} représentent {format(vectorScale.N)} N, {vectorScale['m/s']} m/s,
            {' '}{vectorScale['m/s²']} m/s² ou {format(vectorScale['N·s'])} N·s.
          </p>
        </div>
        <div className="diagnostic-card">
          <h4>Capteurs de piste et de trafic</h4>
          <table className="diagnostic-table">
            <thead><tr><th scope="col">Angle relatif</th><th scope="col">Distance</th></tr></thead>
            <tbody>
              {vehicle.rays.map((ray) => (
                <tr key={ray.angle}>
                  <th scope="row">{Math.round(ray.angle * 180 / Math.PI)}°</th>
                  <td>{ray.hit ? `${format(ray.distance)} m${ray.opponent === undefined ? ' · bord' : ' · voiture'}` : `Libre sur ${ray.distance} m`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="diagnostic-note">Angles positifs vers la gauche. Mesures sur les bords estimés.</p>
        </div>
        <div className="diagnostic-card">
          <h4>Collisions</h4>
          <dl className="diagnostic-contact">
            <dt>Rayon du collider</dt><dd>{format(vehicle.collisionRadius)} m</dd>
            <dt>Pas avec contact</dt><dd>{format(vehicle.collisionCount)}</dd>
            <dt>Contacts entre voitures</dt><dd>{format(vehicle.vehicleContactCount)}</dd>
            <dt>Contact à ce pas</dt><dd data-contact={Boolean(vehicle.contact)}>{vehicle.contact ? 'Actif' : 'Aucun'}</dd>
            {(vehicle.terrain?.outside ?? 0) > 0.1 && vehicle.terrain && <>
              <dt>Écart au bord plafonné</dt><dd>{format(vehicle.terrain.outside)} m</dd>
              <dt>Adhérence relative du sol</dt><dd>{format(vehicle.terrain.grip * 100)} %</dd>
            </>}
            {vehicle.contact && (
              <>
                <dt>Point E / N</dt><dd>{format(vehicle.contact.x)} / {format(vehicle.contact.y)} m</dd>
                <dt>Normale E / N</dt><dd>{format(vehicle.contact.normalX)} / {format(vehicle.contact.normalY)}</dd>
                <dt>Pénétration</dt><dd>{format(vehicle.contact.penetration)} m</dd>
                <dt>Impulsion E / N</dt><dd>{format(vehicle.contact.impulseX)} / {format(vehicle.contact.impulseY)} N·s</dd>
              </>
            )}
          </dl>
          <p className="diagnostic-note">Le contact bloque la monoplace sur le dernier point sûr.</p>
        </div>
        {reference && (
          <div className="diagnostic-card">
            <h4>Suivi du pilote</h4>
            <dl className="diagnostic-contact">
              <dt>Station sur l’axe</dt><dd>{format(reference.station)} m</dd>
              <dt>Écart latéral signé</dt><dd>{format(reference.lateralError)} m</dd>
              <dt>Erreur de cap</dt><dd>{format(reference.headingError * 180 / Math.PI)}°</dd>
            </dl>
            {layers.trajectory && <p className="diagnostic-note">Le point violet indique la cible de direction et le point blanc la projection sur l’axe.</p>}
          </div>
        )}
        {vehicle.road && <div className="diagnostic-card">
          <h4>Relief estimé</h4>
          <dl className="diagnostic-contact">
            <dt>Altitude</dt><dd data-altitude={vehicle.road.elevation}>{format(vehicle.road.elevation)} m</dd>
            <dt>Pente dans le sens de la voiture</dt><dd data-grade={grade}>{format(100 * grade)} %</dd>
          </dl>
        </div>}
      </div>
      <div className="diagnostic-charts">
        <TelemetryChart title="Vitesse simulée" unit="km/h" samples={samples} series={speedSeries} min={0} max={chartSpeedLimit} />
        <TelemetryChart title="Commandes appliquées" unit="%" samples={samples} series={pedalSeries} min={0} max={100} />
        <TelemetryChart title="Force résultante" unit="kN" samples={samples} series={forceSeries} min={-chartForceLimit} max={chartForceLimit} />
        {vehicle.road && <TelemetryChart title="Altitude estimée" unit="m" samples={samples} series={elevationSeries}
          min={Math.floor((Math.min(...altitude) - 1) / 5) * 5} max={Math.ceil((Math.max(...altitude) + 1) / 5) * 5} />}
      </div>
      <p className="diagnostic-note">{historyNote ?? 'L’historique couvre jusqu’à 60 s. Les courbes et la trajectoire sont échantillonnées à 10 Hz, avec le dernier pas affiché.'}</p>
    </section>
  );
}

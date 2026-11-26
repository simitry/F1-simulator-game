import type { CircuitSection } from '../circuitMap';
import { lateralAcceleration, type CornerPass } from './cornerMonitor';
import { TelemetryChart, type Series } from './TelemetryChart';
import type { VehicleSnapshot } from './wasmTypes';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const lateralSeries: Series[] = [{ label: 'Accélération latérale signée', color: '#ffe08c', value: lateralAcceleration }];

export function CornerPassPanel({ section, pass, history }: { section: CircuitSection; pass?: CornerPass; history: VehicleSnapshot[] }) {
  const samples = pass ? history.filter((sample) => sample.time >= pass.started && sample.time <= pass.started + pass.duration) : [];
  const maxG = pass ? Math.max(1, Math.ceil(Math.max(pass.leftG, pass.rightG))) : 1;
  return (
    <section className="lap-results corner-pass-panel" aria-labelledby="corner-pass-heading" data-completed={pass?.completed ?? false}>
      <h3 id="corner-pass-heading">{section.label}</h3>
      {pass ? (
        <>
          <p className="simulation-hint">{pass.completed ? 'Dernier passage' : 'Passage en cours'} · {number.format(pass.duration)} s simulées</p>
          <dl className="diagnostic-contact">
            <dt>Pointe d’accélération à gauche</dt><dd data-left-g={pass.leftG}>{number.format(pass.leftG)} g</dd>
            <dt>Pointe d’accélération à droite</dt><dd data-right-g={pass.rightG}>{number.format(pass.rightG)} g</dd>
            <dt>Effort latéral maximal des pneus</dt><dd data-tyre-force={pass.tyreForce}>{number.format(pass.tyreForce / 1000)} kN</dd>
            <dt>Vitesse min. / max.</dt><dd>{number.format(pass.minSpeed)} / {number.format(pass.maxSpeed)} km/h</dd>
            <dt>Inversions d’effort latéral</dt><dd data-reversals={pass.reversals}>{pass.reversals}</dd>
            <dt>Pas avec contact</dt><dd>{pass.contacts}</dd>
          </dl>
          {samples.length > 1 && <TelemetryChart title="Accélération latérale" unit="g" samples={samples} series={lateralSeries} min={-maxG} max={maxG} />}
          <p className="diagnostic-note">Signe positif vers la gauche. Inversions comptées au-delà de 0,28 g.</p>
        </>
      ) : <p className="simulation-hint">Les mesures commencent au passage de l’entrée de Maggotts.</p>}
    </section>
  );
}

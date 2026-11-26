import type { PerceptionReading, PerceptionStatus } from './jeddahExercise';

const pretty = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const phases: Record<PerceptionStatus, string> = {
  approach: 'Approche du virage', braking: 'Obstacle détecté · freinage', passing: 'Évitement en cours',
  clear: 'Obstacle franchi', contact: 'Contact détecté', stopped: 'Monoplace immobilisée',
};

export function PerceptionPanel({ reading }: { reading: PerceptionReading }) {
  const { detected, side, wall, brakePeak, visible, status } = reading;
  const display = (value: number | undefined, unit: string) => value === undefined ? '—' : `${pretty.format(value)} ${unit}`;
  return (
    <section className="diagnostic-card perception-panel" aria-labelledby="perception-heading" data-perception={status}>
      <h4 id="perception-heading">Obstacle en virage · Jeddah</h4>
      <p className="simulation-hint">{phases[status]}{side && ` · passage à ${side === 'left' ? 'gauche' : 'droite'}`}</p>
      <dl className="diagnostic-contact">
        <dt>Barrière la plus proche avant détection</dt><dd>{display(wall, 'm')}</dd>
        <dt>Première détection de la voiture</dt><dd data-detected={detected?.distance}>{detected
          ? `${display(detected.distance, 'm')} à ${display(detected.time, 's')}` : 'Non détectée'}</dd>
        <dt>Temps estimé avant collision à la détection</dt><dd>{display(detected?.ttc, 's')}</dd>
        <dt>Obstacle sur un rayon avant</dt><dd>{display(visible, 'm')}</dd>
        <dt>Frein maximal depuis la détection</dt><dd data-perception-brake={brakePeak}>{display(brakePeak * 100, '%')}</dd>
      </dl>
      <p className="diagnostic-note">Le temps estimé suppose une vitesse de rapprochement constante. Exercice sur le sec à adhérence fixe.</p>
    </section>
  );
}

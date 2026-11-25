import type { useSimulation } from './useSimulation';

const format = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

function lapTime(seconds?: number) {
  if (seconds === undefined) return '—';
  const milliseconds = Math.round(seconds * 1000);
  const minutes = Math.floor(milliseconds / 60000);
  const remainder = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0');
  return `${minutes}:${remainder},${String(milliseconds % 1000).padStart(3, '0')}`;
}

export function SimulationControls({
  simulation,
  focusMap,
}: {
  simulation: ReturnType<typeof useSimulation>;
  focusMap: () => void;
}) {
  const { ready, snapshot, reference, mode, playing, error, finished } = simulation;
  const blocked = reference?.status === 'blocked';
  const recovering = reference?.status === 'recovering';
  const status = error ?? (ready
    ? (blocked ? 'Pilote immobilisé' : playing ? recovering ? 'Retour vers l’axe' : 'En cours'
      : finished ? 'Essai terminé' : mode ? 'En pause' : 'Prêt')
    : 'Chargement du moteur');
  const speed = snapshot ? Math.hypot(snapshot.forward, snapshot.lateral) * 3.6 : undefined;

  return (
    <section className="simulation-controls" aria-labelledby="simulation-heading">
      <h3 id="simulation-heading">Monoplace WebAssembly</h3>
      <p role={error ? 'alert' : 'status'} className="simulation-status">{status}</p>
      <div className="simulation-actions">
        <button type="button" disabled={!ready || playing} onClick={() => simulation.start('reference')}>
          Pilote autonome
        </button>
        <button type="button" disabled={!ready || playing} onClick={() => simulation.start('demo')}>
          Lancer l’essai
        </button>
        <button type="button" disabled={!ready || playing} onClick={() => { simulation.start('manual'); focusMap(); }}>
          Conduire au clavier
        </button>
        <button type="button" disabled={!mode || finished || blocked || Boolean(error)} onClick={() => {
          if (playing) simulation.pause();
          else {
            simulation.resume();
            if (mode === 'manual') focusMap();
          }
        }}>
          {playing ? 'Mettre en pause' : 'Reprendre'}
        </button>
        <button type="button" disabled={!mode || playing || finished || blocked || Boolean(error)}
          onClick={simulation.advanceOne}
          title={mode === 'manual' ? 'Avancer de 1/60 s avec la dernière commande appliquée' : 'Avancer de 1/60 s'}>
          Avancer d’un pas
        </button>
        <button type="button" disabled={!ready || !mode} onClick={simulation.reset}>Réinitialiser</button>
      </div>
      {mode === 'manual' && <p className="simulation-hint">↑ accélérer · ↓ freiner · ← → braquer</p>}
      {mode === 'reference' && <p className="simulation-hint">Pilote de référence à règles</p>}
      {snapshot && (
        <dl className="simulation-readout" data-tick={snapshot.tick} data-forward={snapshot.forward}>
          <dt>Vitesse</dt><dd>{format.format(speed ?? 0)} km/h</dd>
          <dt>Temps simulé</dt><dd>{format.format(snapshot.time)} s</dd>
          <dt>Pas physique</dt><dd>{snapshot.tick.toLocaleString('fr-FR')}</dd>
        </dl>
      )}
      {reference && (
        <dl className="reference-readout" data-laps={reference.laps}>
          <dt>Progression du tour</dt>
          <dd>{format.format(100 * (reference.progress % simulation.trackLength) / simulation.trackLength)} %</dd>
          <dt>Tours terminés</dt><dd>{reference.laps}</dd>
          <dt>Dernier tour</dt><dd>{lapTime(reference.lastLap)}</dd>
          <dt>Meilleur tour</dt><dd>{lapTime(reference.bestLap)}</dd>
          <dt>Vitesse cible</dt><dd>{format.format(3.6 * reference.targetSpeed)} km/h</dd>
        </dl>
      )}
    </section>
  );
}

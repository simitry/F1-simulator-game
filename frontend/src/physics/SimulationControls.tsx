import type { useSimulation } from './useSimulation';

const format = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function SimulationControls({
  simulation,
  focusMap,
}: {
  simulation: ReturnType<typeof useSimulation>;
  focusMap: () => void;
}) {
  const { ready, snapshot, mode, playing, error, finished } = simulation;
  const status = error ?? (ready
    ? (playing ? 'En cours' : finished ? 'Essai terminé' : mode ? 'En pause' : 'Prêt')
    : 'Chargement du moteur');
  const speed = snapshot ? Math.hypot(snapshot.forward, snapshot.lateral) * 3.6 : undefined;

  return (
    <section className="simulation-controls" aria-labelledby="simulation-heading">
      <h3 id="simulation-heading">Monoplace WebAssembly</h3>
      <p role={error ? 'alert' : 'status'} className="simulation-status">{status}</p>
      <div className="simulation-actions">
        <button type="button" disabled={!ready || playing} onClick={() => simulation.start('demo')}>
          Lancer l’essai
        </button>
        <button type="button" disabled={!ready || playing} onClick={() => { simulation.start('manual'); focusMap(); }}>
          Conduire au clavier
        </button>
        <button type="button" disabled={!mode || finished || Boolean(error)} onClick={() => {
          if (playing) simulation.pause();
          else {
            simulation.resume();
            if (mode === 'manual') focusMap();
          }
        }}>
          {playing ? 'Mettre en pause' : 'Reprendre'}
        </button>
        <button type="button" disabled={!mode || playing || finished || Boolean(error)}
          onClick={simulation.advanceOne}
          title={mode === 'manual' ? 'Avancer de 1/60 s avec la dernière commande appliquée' : 'Avancer de 1/60 s'}>
          Avancer d’un pas
        </button>
        <button type="button" disabled={!ready || !mode} onClick={simulation.reset}>Réinitialiser</button>
      </div>
      {mode === 'manual' && <p className="simulation-hint">↑ accélérer · ↓ freiner · ← → braquer</p>}
      {snapshot && (
        <dl className="simulation-readout" data-tick={snapshot.tick} data-forward={snapshot.forward}>
          <dt>Vitesse</dt><dd>{format.format(speed ?? 0)} km/h</dd>
          <dt>Temps simulé</dt><dd>{format.format(snapshot.time)} s</dd>
          <dt>Pas physique</dt><dd>{snapshot.tick.toLocaleString('fr-FR')}</dd>
        </dl>
      )}
    </section>
  );
}

import { useState } from 'react';
import { driverNames, type DriverCode } from './neuralRoute';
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
  focusViewport,
  onExercise,
}: {
  simulation: ReturnType<typeof useSimulation>;
  focusViewport: () => void;
  onExercise?: () => void;
}) {
  const { ready, snapshot, reference, mode, playing, error, finished } = simulation;
  const { loadingModel, modelError } = simulation;
  const [profile, setProfile] = useState<DriverCode>('VER');
  const blocked = reference?.status === 'blocked';
  const recovering = reference?.status === 'recovering';
  const status = error ?? (ready
    ? (finished ? mode === 'race' ? 'Course terminée' : mode === 'exercise' ? 'Exercice terminé' : 'Essai terminé'
      : blocked && mode !== 'race' ? 'Pilote immobilisé' : playing ? recovering ? 'Retour vers l’axe' : 'En cours' : mode ? 'En pause' : 'Prêt')
    : 'Chargement du moteur');
  const speed = snapshot ? Math.hypot(snapshot.forward, snapshot.lateral) * 3.6 : undefined;

  return (
    <section className="simulation-controls" aria-labelledby="simulation-heading">
      <h3 id="simulation-heading">Monoplace WebAssembly</h3>
      <p role={error ? 'alert' : 'status'} className="simulation-status">{status}</p>
      <label className="circuit-choice race-length">
        Durée de course
        <select value={simulation.raceLaps} disabled={playing || loadingModel}
          onChange={(event) => simulation.setRaceLaps(Number(event.target.value))}>
          {[1, 2, 3, 5].map((laps) => <option key={laps} value={laps}>{laps} tour{laps > 1 && 's'}</option>)}
        </select>
      </label>
      <div className="simulation-actions">
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => void simulation.startRace()}>
          Course à 4
        </button>
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => simulation.start('reference')}>
          Pilote autonome
        </button>
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => simulation.start('demo')}>
          Lancer l’essai
        </button>
        {onExercise && <button type="button" disabled={!ready || playing || loadingModel} onClick={onExercise}>Obstacle en virage</button>}
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => { simulation.start('manual'); focusViewport(); }}>
          Conduire au clavier
        </button>
        <button type="button" disabled={!mode || finished || (blocked && mode !== 'race') || loadingModel || Boolean(error)} onClick={() => {
          if (playing) simulation.pause();
          else {
            simulation.resume();
            if (mode === 'manual') focusViewport();
          }
        }}>
          {playing ? 'Mettre en pause' : 'Reprendre'}
        </button>
        <button type="button" disabled={!mode || playing || finished || (blocked && mode !== 'race') || loadingModel || Boolean(error)}
          onClick={simulation.advanceOne}
          title={mode === 'manual' ? 'Avancer de 1/60 s avec la dernière commande appliquée' : 'Avancer de 1/60 s'}>
          Avancer d’un pas
        </button>
        <button type="button" disabled={!ready || !mode} onClick={simulation.reset}>Réinitialiser</button>
      </div>
      <div className="neural-controls">
        <label className="circuit-choice">
          Profil de télémétrie
          <select value={profile} disabled={playing || loadingModel} onChange={(event) => setProfile(event.target.value as DriverCode)}>
            {Object.entries(driverNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <button type="button" disabled={!ready || playing || loadingModel}
          onClick={() => void simulation.startNeural(profile)}>Pilote neuronal</button>
        {loadingModel && <p role="status">Préparation de la simulation…</p>}
        {modelError && <p role="alert">{modelError}</p>}
      </div>
      {mode === 'manual' && <p className="simulation-hint">↑ accélérer · ↓ freiner · ← → braquer</p>}
      {mode === 'reference' && <p className="simulation-hint">Pilote de référence à règles</p>}
      {reference?.neural && (
        <p className="simulation-hint">
          Profil appris · {driverNames[reference.neural.inference.driver]} · <a href="#neural-inspector">Voir l’inférence</a>
        </p>
      )}
      {snapshot && (
        <dl className="simulation-readout" data-tick={snapshot.tick} data-forward={snapshot.forward}>
          <dt>Vitesse</dt><dd>{format.format(speed ?? 0)} km/h</dd>
          <dt>Temps simulé</dt><dd>{format.format(snapshot.time)} s</dd>
          <dt>Pas physique</dt><dd>{snapshot.tick.toLocaleString('fr-FR')}</dd>
        </dl>
      )}
      {reference && mode !== 'exercise' && (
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

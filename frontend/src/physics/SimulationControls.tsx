import { useState } from 'react';
import { driverNames, type DriverCode } from './neuralRoute';
import type { useSimulation } from './useSimulation';
import { driverStyles } from './referenceDriver';
import type { CircuitSection, CircuitTrack } from '../circuitMap';
import { practiceSections } from './cornerPractice';
import { driverProfile, roster, type RaceCode } from './roster';

const format = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const timeRate = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function lapTime(seconds?: number) {
  if (seconds === undefined) return '—';
  const milliseconds = Math.round(seconds * 1000);
  const minutes = Math.floor(milliseconds / 60000);
  const remainder = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0');
  return `${minutes}:${remainder},${String(milliseconds % 1000).padStart(3, '0')}`;
}

export function SimulationControls({
  simulation,
  track,
  focusViewport,
  onExercise,
  onTrial,
  onManual,
  onKeyboardRace,
  sandbox = false,
}: {
  simulation: ReturnType<typeof useSimulation>;
  track: CircuitTrack;
  focusViewport: () => void;
  onExercise?: (manual?: boolean) => void;
  onTrial?: () => void;
  onManual?: () => void;
  onKeyboardRace?: () => void;
  sandbox?: boolean;
}) {
  const { ready, snapshot, reference, mode, playing, error, finished } = simulation;
  const { loadingModel, modelError } = simulation;
  const qualification = simulation.qualification;
  const [profile, setProfile] = useState<DriverCode>('VER');
  const [corner, setCorner] = useState(0);
  const sections = practiceSections(track);
  const practice = simulation.practice;
  const tuning = simulation.vehicleSetup;
  const blocked = reference?.status === 'blocked' && mode !== 'race' && mode !== 'sandbox';
  const recovering = reference?.status === 'recovering';
  const status = error ?? (loadingModel ? 'Préparation de la simulation…' : ready
    ? (finished ? mode === 'race' ? 'Course terminée' : mode === 'exercise' ? 'Exercice terminé'
      : mode === 'sandbox' ? 'Scénario terminé' : 'Essai terminé'
      : blocked ? 'Pilote immobilisé' : playing ? simulation.headless ? 'Calcul sans animation'
        : recovering ? 'Retour sur la trajectoire' : 'En cours' : mode ? 'En pause' : 'Prêt')
    : 'Chargement du moteur');
  const speed = snapshot ? Math.hypot(snapshot.forward, snapshot.lateral) * 3.6 : undefined;
  const canStep = Boolean(mode && !playing && !finished && !blocked && !loadingModel && !error);

  return (
    <section className="simulation-controls" aria-labelledby="simulation-heading">
      <h3 id="simulation-heading">Contrôle de course</h3>
      <p role={error ? 'alert' : 'status'} className="simulation-status">{status}</p>
      {!sandbox && <label className="circuit-choice race-length">
        Durée de course
        <select value={simulation.raceLaps} disabled={playing || loadingModel || Boolean(qualification)}
          onChange={(event) => simulation.setRaceLaps(Number(event.target.value))}>
          {Array.from({ length: 20 }, (_, index) => index + 1).map((laps) => (
            <option key={laps} value={laps}>{laps} tour{laps > 1 && 's'}</option>
          ))}
        </select>
      </label>}
      {!sandbox && <label className="circuit-choice race-driver-choice">Pilote au clavier · 2024
        <select value={simulation.raceDriver} disabled={Boolean(mode) || loadingModel || Boolean(qualification)}
          onChange={(event) => simulation.setRaceDriver(event.target.value as RaceCode)}>
          {roster.map((code) => {
            const profile = driverProfile(code);
            return <option key={code} value={code}>{profile.name} · {profile.chassis}</option>;
          })}
        </select>
      </label>}
      <div className="simulation-actions">
        {qualification && <>
          <button className="main-action" type="button" disabled={!qualification.complete || loadingModel} onClick={() => {
            void simulation.startRace(qualification.player, true, qualification.rows.map(({ code }) => code)).then(() => {
              if (qualification.player) onKeyboardRace?.();
            });
          }}>Lancer la course</button>
          <button type="button" onClick={simulation.cancelQualifying}>Quitter la qualification</button>
        </>}
        {!sandbox && !qualification && <>
        <button className="main-action" type="button" disabled={!ready || playing || loadingModel} onClick={() => void simulation.prepareQualifying()}>
          Course à 20
        </button>
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => void simulation.startRace(undefined, false)}>
          Course à 4
        </button>
        <button type="button" disabled={!ready || playing || loadingModel}
          onClick={() => void simulation.prepareQualifying(simulation.raceDriver)}>Course à 20 au clavier</button>
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => simulation.start('reference')}>
          Pilote autonome
        </button>
        <button type="button" disabled={!ready || playing || loadingModel} onClick={() => simulation.start('demo')}>
          Lancer l’essai
        </button>
        {onExercise && <>
          <button type="button" disabled={!ready || playing || loadingModel} onClick={() => onExercise()}>Obstacle en virage</button>
          <button type="button" disabled={!ready || playing || loadingModel} onClick={() => onExercise(true)}>Collision au clavier</button>
        </>}
        <button type="button" disabled={!ready || playing || loadingModel} onClick={onManual}>
          Conduire au clavier
        </button>
        {onTrial && <button type="button" disabled={!ready || playing || loadingModel} onClick={onTrial}>Contre-la-montre</button>}
        </>}
        <button type="button" disabled={!mode || finished || blocked || loadingModel || Boolean(error)} onClick={() => {
          if (playing) simulation.pause();
          else {
            simulation.resume();
            if (mode === 'manual' || mode === 'trial' || mode === 'practice' || simulation.race?.player) focusViewport();
          }
        }}>
          {playing ? 'Mettre en pause' : 'Reprendre'}
        </button>
        <button type="button" disabled={!canStep}
          onClick={() => simulation.advancePaused('tick')}
          title={mode === 'manual' ? 'Avancer de 1/60 s avec la dernière commande appliquée' : 'Avancer de 1/60 s'}>
          Avancer d’un pas
        </button>
        {sandbox && <>
          <button type="button" disabled={!canStep} onClick={() => simulation.advancePaused('second')}>Avancer d’une seconde</button>
          <button type="button" disabled={!canStep || !reference} onClick={() => simulation.advancePaused('decision')}>Avancer d’une décision</button>
        </>}
        <button type="button" disabled={!ready || !mode} onClick={simulation.reset}>Réinitialiser</button>
      </div>
      <label className="circuit-choice simulation-rate">Vitesse de lecture
        <select value={simulation.rate} disabled={simulation.headless && playing} onChange={(event) => simulation.setRate(Number(event.target.value))}>
          {[0.25, 0.5, 1, 2, 5].map((rate) => <option key={rate} value={rate}>×{timeRate.format(rate)}</option>)}
        </select>
      </label>
      {!sandbox && !qualification && <div className="neural-controls">
        <label className="circuit-choice">
          Profil de télémétrie
          <select value={profile} disabled={playing || loadingModel} onChange={(event) => setProfile(event.target.value as DriverCode)}>
            {Object.entries(driverNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <button type="button" disabled={!ready || playing || loadingModel}
          onClick={() => void simulation.startNeural(profile)}>Pilote neuronal</button>
      </div>}
      {modelError && <p role="alert">{modelError}</p>}
      {!sandbox && !qualification && <details open={practice ? true : undefined}>
        <summary>Entraînement par virage et réglages</summary>
        {sections.length > 0 && <div className="neural-controls">
          <label className="circuit-choice">Virage
            <select value={corner} disabled={playing} onChange={(event) => setCorner(Number(event.target.value))}>
              {sections.map((section: CircuitSection, index) => <option key={section.start_m + '-' + index} value={index}>{section.label}</option>)}
            </select>
          </label>
          <button type="button" disabled={!ready || playing || loadingModel} onClick={() => {
            simulation.startPractice(sections[corner]);
            focusViewport();
          }}>{practice ? 'Refaire le virage' : 'Entraînement par virage'}</button>
        </div>}
        {practice && <dl className="reference-readout" data-practice-time={practice.result?.time}>
          <dt>{practice.label}</dt><dd>{practice.time === undefined ? 'Prise d’élan' : `${timeRate.format(practice.time)} s`}</dd>
          {practice.result && <>
            <dt>Passage</dt><dd>{practice.result.valid ? 'Valide' : 'Invalidé par une sortie ou un contact'}</dd>
            <dt>Vitesse de sortie</dt><dd>{format.format(practice.result.exitSpeed * 3.6)} km/h</dd>
            <dt>Freinage depuis l’entrée</dt><dd>{practice.result.brakeAt === undefined ? '—' : `${format.format(practice.result.brakeAt)} m`}</dd>
            {practice.previous && <><dt>Passage précédent</dt><dd>{timeRate.format(practice.previous.time)} s · {format.format(practice.previous.exitSpeed * 3.6)} km/h
              {practice.previous.brakeAt !== undefined && ` · frein à ${format.format(practice.previous.brakeAt)} m`}</dd></>}
          </>}
        </dl>}
        <label className="circuit-choice">Appui au prochain départ · {format.format(tuning.wing * 100)} %
          <input type="range" min="0.84" max="1.16" step="0.02" value={tuning.wing} disabled={playing}
            onChange={(event) => simulation.setVehicleSetup({ ...tuning, wing: Number(event.target.value) })} />
        </label>
        <label className="circuit-choice">Freinage avant · {format.format(tuning.brakeBias * 100)} %
          <input type="range" min="0.50" max="0.68" step="0.01" value={tuning.brakeBias} disabled={playing}
            onChange={(event) => simulation.setVehicleSetup({ ...tuning, brakeBias: Number(event.target.value) })} />
        </label>
      </details>}
      {(mode === 'manual' || mode === 'trial' || mode === 'practice' || simulation.race?.player) && <>
        <p className="simulation-hint">↑ accélérer · ↓ freiner · ← → braquer · R reculer · D DRS · E ERS</p>
        <p className="simulation-hint">Manette standard · stick gauche, gâchettes, boutons X et A pour DRS et ERS.</p>
        {snapshot?.energy && <dl className="reference-readout"><dt>Batterie ERS</dt><dd>{format.format(snapshot.energy.charge * 100)} %
          {snapshot.energy.deploying && ' · Déploiement'}</dd><dt>DRS</dt><dd>{snapshot.energy.drs ? 'Ouvert' : 'Fermé'}</dd></dl>}
      </>}
      {mode === 'reference' && <p className="simulation-hint">Pilote de référence à règles</p>}
      {reference?.neural && (
        <p className="simulation-hint">
          Profil appris · {driverNames[reference.neural.inference.driver]} · <a href="#neural-inspector">Voir l’inférence</a>
        </p>
      )}
      {reference?.neural && <p className="simulation-hint">Style simulé · {driverStyles[reference.neural.inference.driver].description}</p>}
      {snapshot && (
        <dl className="simulation-readout" data-tick={snapshot.tick} data-forward={snapshot.forward} data-outside={snapshot.terrain?.outside ?? 0}>
          <dt>Vitesse</dt><dd>{format.format(speed ?? 0)} km/h</dd>
          <dt>Temps simulé</dt><dd>{format.format(snapshot.time)} s</dd>
          <dt>Pas physique</dt><dd>{snapshot.tick.toLocaleString('fr-FR')}</dd>
          {(snapshot.terrain?.outside ?? 0) > 0.1 && <><dt>Surface</dt><dd>Hors piste</dd></>}
          {snapshot.damage && Math.max(...Object.values(snapshot.damage)) > 0.01 && <>
            <dt>Aileron avant</dt><dd>{format.format(100 * snapshot.damage.frontWing)} % de dégâts</dd>
            <dt>Suspension</dt><dd>{format.format(100 * snapshot.damage.suspension)} % de dégâts</dd>
            <dt>Groupe moteur</dt><dd>{format.format(100 * snapshot.damage.powertrain)} % de dégâts</dd>
          </>}
        </dl>
      )}
      {reference && mode !== 'exercise' && (!sandbox || simulation.race?.laps === 2) && (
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

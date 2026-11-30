import type { RaceView } from './raceSession';
import { compounds } from './weatherTypes';
import { useState } from 'react';
import { pitLimitKmh } from './pitLane';
import { TyreSelectionControl } from './WeatherPanel';

const numbers = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function RaceStandings({ race, requestService, onLimiter, onAutoStrategy }: {
  race: RaceView; requestService?: (compound: number, repair: boolean) => void;
  onLimiter?: (on: boolean) => void; onAutoStrategy?: (on: boolean) => void;
}) {
  const [compound, setCompound] = useState(1);
  const [repair, setRepair] = useState(true);
  const player = race.entries.find((entry) => entry.code === race.player);
  const focus = race.entries.find((car) => car.code === race.selected);
  const ahead = focus?.frame.rays[0];
  const aheadCode = ahead?.opponent === undefined ? undefined : race.grid[ahead.opponent];
  const opponent = race.entries.find((entry) => entry.code === aheadCode);
  const closing = focus && opponent ? focus.frame.forward - opponent.frame.forward : 0;
  const canRequest = !player?.pit && !race.pendingPit && player?.finish === undefined && !player?.retired;
  const advisedCompound = player?.strategy?.stopCompound ?? player?.strategy?.bestStop?.compound;
  const automatic = race.autoStrategy ?? true;
  return (
    <section className="race-standings" aria-labelledby="race-heading">
      <h3 id="race-heading">{race.section ?? `Stratégie · ${race.selected}`}</h3>
      <p className="simulation-hint">
        {race.overtakes} dépassement{race.overtakes !== 1 && 's'}
        {' · '}{focus?.repairing ? 'Changement de pneus et réparations' : focus?.pit ?? focus?.action}
      </p>
      {(focus?.pitReason ?? focus?.strategy?.stopReason) && <p className="strategy-call">Motif · {focus?.pitReason ?? focus?.strategy?.stopReason}</p>}
      {race.yellow && <p className="race-yellow" role="status">{race.yellow.local ? 'Drapeau jaune · lève le pied' : 'Drapeau jaune signalé'} · {race.yellow.source}</p>}
      {race.start?.reaction !== undefined && <p className="simulation-hint">Réaction aux feux · {(race.start.reaction * 1000).toFixed(0)} ms</p>}
      {player && requestService && <div className="neural-controls">
        <TyreSelectionControl label="Stratégie de ma voiture" value={automatic ? 'automatic' : 'manual'}
          disabled={player.finish !== undefined || player.retired} onChange={(value) => onAutoStrategy?.(value === 'automatic')} />
        {automatic ? <p className="simulation-hint">La simulation recommande un arrêt et choisit les pneus quand tu entres.</p> : <>
          <label className="circuit-choice">Pneus au prochain arrêt
            <select value={compound} onChange={(event) => setCompound(Number(event.target.value))}>
              {compounds.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select>
          </label>
          <label><input type="checkbox" checked={repair} onChange={(event) => setRepair(event.target.checked)} /> Réparer les dégâts</label>
          <button type="button" disabled={!canRequest}
            onClick={() => requestService(compound, repair)}>{race.pendingPit ? 'Arrêt demandé' : player.pit ?? 'Demander un arrêt'}</button>
          {advisedCompound !== undefined && advisedCompound !== compound && <button type="button" disabled={!canRequest}
            onClick={() => requestService(advisedCompound, repair)}>
            Demander {compounds[advisedCompound]}</button>}
        </>}
        <button type="button" aria-pressed={race.pitLimiter ?? true} onClick={() => onLimiter?.(!race.pitLimiter)}>
          Limiteur des stands · {race.pitLimiter ? 'actif' : 'désactivé'}</button>
        <p className="simulation-hint">{pitLimitKmh} km/h jusqu’aux derniers garages · P pour basculer le limiteur d’approche.</p>
        {race.pendingPit && <p className="simulation-hint">Engage la voie des stands au clavier pour effectuer ton arrêt.</p>}
      </div>}
      {ahead && opponent && (
        <p className="simulation-hint">
          Capteur avant · {opponent.code} à {numbers.format(ahead.distance)} m
          {closing > 0.1 && ` · rapprochement ${numbers.format(ahead.distance / closing)} s`}
        </p>
      )}
    </section>
  );
}

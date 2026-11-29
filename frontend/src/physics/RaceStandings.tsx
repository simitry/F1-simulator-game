import { driverNames, type DriverCode } from './neuralRoute';
import type { RaceView } from './raceSession';
import { compounds } from './weatherTypes';
import { useState } from 'react';

const numbers = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function RaceStandings({ race, onFocus, requestService }: {
  race: RaceView; onFocus: (code: DriverCode) => void; requestService?: (compound: number, repair: boolean) => void;
}) {
  const [compound, setCompound] = useState(1);
  const [repair, setRepair] = useState(true);
  const player = race.entries.find((entry) => entry.code === race.player);
  const focus = race.entries.find((car) => car.code === race.selected);
  const ahead = focus?.frame.rays[0];
  const aheadCode = ahead?.opponent === undefined ? undefined : race.grid[ahead.opponent];
  const opponent = race.entries.find((entry) => entry.code === aheadCode);
  const closing = focus && opponent ? focus.frame.forward - opponent.frame.forward : 0;
  return (
    <section className="race-standings" aria-labelledby="race-heading">
      <h3 id="race-heading">{race.section ?? `Course simulée · ${race.laps} tour${race.laps > 1 ? 's' : ''}`}</h3>
      <table>
        <thead><tr><th scope="col">Pos.</th><th scope="col">Pilote suivi</th><th scope="col">Arrêts</th><th scope="col">Écart / temps</th></tr></thead>
        <tbody>
          {race.entries.map((car) => (
            <tr key={car.code} data-driver={car.code} data-tick={car.frame.tick}>
              <td>{car.rank}</td>
              <th scope="row">
                <button type="button" aria-pressed={race.selected === car.code} title={driverNames[car.code]}
                  onClick={() => onFocus(car.code)}>
                  <span aria-hidden="true" style={{ backgroundColor: car.color }} />{car.code}{car.code === race.player && ' · Toi'}
                </button>
              </th>
              <td data-stops={car.stops} title={car.frame.tyres ? compounds[car.frame.tyres.compound] : undefined}>{car.stops}</td>
              <td>{car.retired ? 'Abandon' : car.finish === undefined ? car.rank === 1 ? 'En tête' : `+${numbers.format(car.gap)} m`
                : `${numbers.format(car.finish)} s`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="simulation-hint">
        {race.overtakes} dépassement{race.overtakes !== 1 && 's'}
        {' · '}{focus?.repairing ? 'Remplacement des pneus et de l’aileron' : focus?.pit ?? focus?.action}
      </p>
      {race.yellow && <p className="race-yellow" role="status">{race.yellow.local ? 'Drapeau jaune · lève le pied' : 'Drapeau jaune signalé'} · {race.yellow.source}</p>}
      {player && requestService && <div className="neural-controls">
        <label className="circuit-choice">Pneus au prochain arrêt
          <select value={compound} onChange={(event) => setCompound(Number(event.target.value))}>
            {compounds.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={repair} onChange={(event) => setRepair(event.target.checked)} /> Réparer l’aileron si endommagé</label>
        <button type="button" disabled={Boolean(player.pit || race.pendingPit || player.finish !== undefined)}
          onClick={() => requestService(compound, repair)}>{race.pendingPit ? 'Arrêt demandé' : player.pit ?? 'Demander un arrêt'}</button>
        {race.pendingPit && <p className="simulation-hint">Le pilote des stands prend le relais à l’approche de l’entrée.</p>}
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

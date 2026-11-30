import { driverProfile, type RaceCode } from './roster';
import type { RaceEntry, RaceView } from './raceSession';
import { fullGrid } from './raceTactics';
import { compounds } from './weatherTypes';
import type { Qualification } from './useSimulation';

const tyreCodes = ['S', 'M', 'H', 'I', 'W'];
const seconds = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const gridPreview = fullGrid();

function lapTime(value: number) {
  const milliseconds = Math.round(value * 1000);
  return `${Math.floor(milliseconds / 60000)}:${seconds.format((milliseconds % 60000) / 1000).padStart(6, '0')}`;
}

function interval(car?: RaceEntry) {
  if (!car) return '—';
  if (car.disqualified) return 'DSQ';
  if (car.retired) return 'AB';
  if (car.finish !== undefined) return lapTime(car.finish);
  if (car.pit && car.pit !== 'Entrée prévue') return 'STANDS';
  if (car.rank === 1) return 'Leader';
  if (car.lapsBehind) return `+${car.lapsBehind} tr`;
  return car.gapTime === undefined ? '—' : `+${seconds.format(car.gapTime)}`;
}

export function TimingTower({ race, qualification, selectedLaps, playing, tyre, replay, onFocus }: {
  race?: RaceView; qualification?: Qualification; selectedLaps: number; playing: boolean; tyre: number; replay: boolean; onFocus: (code: RaceCode) => void;
}) {
  if (qualification) return <aside className="timing-tower" aria-label="Qualification simulée">
    <div className="tower-header"><span>Qualification</span><span className="tower-state" role="status">
      {qualification.complete ? 'Grille prête' : `${qualification.rows.length} / 20`}</span></div>
    <p className="tower-rule">Un tour lancé simulé par pilote.</p>
    <div className="timing-scroll"><table className="timing-table">
      <thead><tr><th scope="col">Pos</th><th scope="col">Pilote</th><th scope="col">Temps</th></tr></thead>
      <tbody>{qualification.rows.map(({ code, time }, index) => <tr key={code} data-driver={code}
        className={code === qualification.player ? 'tower-selected' : undefined}
        style={{ '--team-color': driverProfile(code).accent } as React.CSSProperties}>
        <td>{index + 1}</td><th scope="row" title={driverProfile(code).name}>{code}{code === qualification.player && ' · Toi'}</th>
        <td>{time === undefined ? 'Sans chrono' : lapTime(time)}</td>
      </tr>)}</tbody>
    </table></div>
  </aside>;
  const total = race?.laps ?? selectedLaps;
  const lap = Math.min(total, (race?.entries[0]?.guide.laps ?? 0) + 1);
  const status = replay ? 'Replay' : race?.finished ? 'Arrivée' : race?.yellow ? 'Drapeau jaune'
    : race?.start?.lights ? 'Départ' : race ? playing ? 'En course' : 'En pause' : 'Grille';
  const rows = race?.entries ?? gridPreview;
  const fastest = Math.min(...(race?.entries.map((row) => row.guide.bestLap ?? Infinity) ?? []));
  return <aside className="timing-tower" aria-label="Classement de course">
    <div className="tower-header"><span>Chronométrage</span><span className={race?.yellow ? 'tower-state yellow' : 'tower-state'}>{status}</span></div>
    <div className="tower-lap"><span>Tour</span><strong>{race ? lap : '—'}</strong><span>/ {total}</span></div>
    <div className="timing-scroll"><table className="timing-table">
      <thead><tr><th scope="col">Pos</th><th scope="col">Pilote</th><th scope="col">Écart / temps</th><th scope="col">Pneu</th></tr></thead>
      <tbody>{rows.map((row) => {
        const car = 'frame' in row ? row : undefined;
        const compound = car?.frame.tyres?.compound ?? (car ? undefined : tyre);
        return <tr key={row.code} data-driver={row.code} data-tick={car?.frame.tick} className={row.code === race?.selected ? 'tower-selected' : undefined}
          style={{ '--team-color': row.color } as React.CSSProperties}>
          <td>{car?.rank ?? '—'}</td>
          <th scope="row"><button type="button" disabled={!race || replay} aria-pressed={race?.selected === row.code}
            title={driverProfile(row.code).name + ' · ' + driverProfile(row.code).chassis}
            onClick={() => onFocus(row.code)}>{row.code}{race?.player === row.code && <small>Toi</small>}{car?.controller === 'Règles' && <small title="Pilote à règles">R</small>}</button>
            <span className={car?.guide.lastLap !== undefined && car.guide.lastLap === fastest ? 'tower-fastest' : 'tower-last-lap'}
              title="Dernier tour simulé">{car?.guide.lastLap === undefined ? '' : lapTime(car.guide.lastLap)}</span></th>
          <td title={car?.disqualified ? 'Arrêt obligatoire non effectué' : undefined}>{interval(car)}
            <span className="tower-stop" data-stops={car?.stops ?? 0}>{car?.stops ? `${car.stops} arrêt${car.stops === 1 ? '' : 's'}` : ''}</span>
            {Boolean(car?.penalty) && <small className="tower-penalty" title={car?.finish === undefined ? 'Pénalité' : 'Pénalité comprise dans le temps'}>
              +{car?.penalty} s</small>}</td>
          <td>{compound === undefined ? '—' : <span className={`tower-tyre tyre-${compound}`} title={compounds[compound]}>{tyreCodes[compound]}</span>}</td>
        </tr>;
      })}</tbody>
    </table></div>
    {race?.entries.some((entry) => entry.controller === 'Règles') && <p className="tower-rule">R · Pilotage à règles</p>}
    {total >= 3 && <p className="tower-rule">1 arrêt minimum par pilote</p>}
    {!!race?.penalties?.length && <details className="tower-incidents">
      <summary>Pénalités <strong>{race.penalties.length}</strong></summary>
      <ul className="penalty-list" aria-label="Pénalités">{race.penalties.slice(-8).reverse().map((event, index) => <li
        key={`${event.time}-${event.code}-${index}`}>{event.code} · {event.reason} · +{event.seconds} s</li>)}</ul>
    </details>}
  </aside>;
}

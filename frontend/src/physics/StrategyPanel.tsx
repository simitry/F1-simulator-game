import type { RaceView } from './raceSession';
import { driverProfile } from './roster';
import type { StrategyOption } from './strategyAgent';
import { compounds } from './weatherTypes';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 });

function label(option: StrategyOption) {
  if (option.compound !== undefined) return `Arrêt · ${compounds[option.compound]}`;
  return { continue: 'Continuer', manage: 'Préserver les pneus', push: 'Accélérer', pit: 'Entrer aux stands' }[option.action];
}

export function StrategyPanel({ race }: { race: RaceView }) {
  const focus = race.entries.find((entry) => entry.code === race.selected);
  const decision = focus?.strategy;
  const suggestedCompound = decision?.stopCompound ?? decision?.bestStop?.compound;
  const boxDelay = decision?.boxDelay ?? 0;
  const events = race.events.slice(-12).reverse();
  return (
    <section className="lap-results strategy-panel" aria-labelledby="strategy-heading">
      <h3 id="strategy-heading">Stratégie · {race.selected} · {driverProfile(race.selected).teamName}</h3>
      {decision ? (
        <>
          <p className="simulation-hint">
            {focus?.pit ?? decision.stopReason ?? 'Rester en piste'} · décision à {number.format(decision.time)} s
          </p>
          <dl className="strategy-assumptions">
            <dt>Eau estimée · actuelle / prévision</dt><dd>{percent.format(decision.water)} / {percent.format(decision.forecast)}</dd>
            <dt>Usure au moment de la décision</dt><dd>{percent.format(decision.wear)}</dd>
            <dt>Tours restants · horizon du calcul</dt><dd>{number.format(decision.remaining)} / {number.format(Math.min(2, decision.remaining))}</dd>
            <dt>Temps au tour de référence</dt><dd>{number.format(decision.lapEstimate)} s</dd>
            <dt>Perte estimée aux stands · trafic</dt><dd>{number.format(decision.pitLoss)} s · {number.format(decision.trafficLoss)} s</dd>
            {decision.estimatedTyreLaps !== undefined && <><dt>Tours avant une forte usure (estimés)</dt><dd>{number.format(decision.estimatedTyreLaps)}</dd></>}
            {decision.team && <><dt>Tendance simulée de l’équipe</dt>
              <dd>{decision.team.risk > 0.33 ? 'Audacieuse' : decision.team.risk < -0.33 ? 'Prudente' : 'Équilibrée'}</dd></>}
            {decision.team && focus?.stops === 0 && race.laps >= 3 && <>
              <dt>Tour visé pour le premier arrêt</dt><dd>{decision.team.firstStopLap}</dd>
            </>}
            {boxDelay > 1.3 && <><dt>Attente estimée au box partagé</dt><dd>{number.format(boxDelay)} s</dd></>}
            {suggestedCompound !== undefined && <><dt>Composé privilégié</dt><dd>{compounds[suggestedCompound]}</dd></>}
            {decision.stintPlan?.twoStops !== undefined && <><dt>Temps estimé depuis l’entrée · un / deux arrêts</dt>
              <dd>{number.format(decision.stintPlan.oneStop)} s / {number.format(decision.stintPlan.twoStops)} s</dd></>}
            {decision.stintPlan?.nextStopIn !== undefined && decision.stintPlan.nextCompound !== undefined && <>
              <dt>Plan estimé à deux arrêts</dt>
              <dd>{compounds[decision.stintPlan.compound]} puis {compounds[decision.stintPlan.nextCompound]} après {decision.stintPlan.nextStopIn} tr</dd>
            </>}
          </dl>
          <table>
            <thead><tr><th scope="col">Option évaluée</th><th scope="col">Temps estimé sur l’horizon</th></tr></thead>
            <tbody>{decision.options.map((option) => (
              <tr key={option.compound ?? option.action}>
                <th scope="row">{option === decision.choice ? <strong>{label(option)}</strong> : label(option)}</th>
                <td>{number.format(option.cost)} s</td>
              </tr>
            ))}</tbody>
          </table>
        </>
      ) : <p className="simulation-hint">Les décisions sont calculées en course avec la météo et les pneus actifs.</p>}
      {events.length > 0 && <details open>
        <summary>Journal des stands</summary>
        <ul aria-label="Journal des stands">
          {events.map((event) => <li key={`${event.time}-${event.code}-${event.status}`} data-event={event.status}
            data-driver={event.code} data-compound={event.compound} data-time={event.time}>
            Tour {event.lap} · {number.format(event.time)} s · {event.code} · {event.status} · {compounds[event.compound]}
            {event.reason && ` · ${event.reason}`}
            {event.doubleStack && ' · Double arrêt d’équipe'}
          </li>)}
        </ul>
      </details>}
    </section>
  );
}

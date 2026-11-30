import { useEffect, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { wrap } from './referenceDriver';
import type { RaceView } from './raceSession';
import { pitLimitKmh } from './pitLane';
import type { VehicleSnapshot } from './wasmTypes';
import { compounds, type WeatherSnapshot } from './weatherTypes';
import type { PitVisual } from './pitService';
import type { StartSignal } from './startingLights';

export function RaceSignals({ frame, race, pit, manualStart }: { frame?: VehicleSnapshot; race?: RaceView; pit?: PitVisual; manualStart?: StartSignal }) {
  const start = race?.start ?? manualStart;
  const selected = race?.entries.find((entry) => entry.code === race.selected);
  const speed = pit ? pit.automatic === false ? undefined : Math.hypot(pit.frame.forward, pit.frame.lateral) * 3.6
    : selected?.pitSpeed;
  const handling = frame?.handling;
  const front = Math.abs(handling?.frontSlip ?? 0), rear = Math.abs(handling?.rearSlip ?? 0);
  const fast = (frame?.forward ?? 0) > 10;
  const grip = fast && rear > 0.068 && rear > front * 1.24 ? 'Survirage · l’arrière décroche'
    : fast && front > 0.085 && front > rear * 1.35 && Math.abs(frame?.steering ?? 0) > 0.02
      ? 'Sous-virage · l’avant élargit' : undefined;
  const air = (handling?.wake ?? 0) > 0.30 ? Math.abs(frame?.yawRate ?? 0) > 0.20 ? 'Air perturbé' : 'Aspiration' : undefined;
  const spin = (handling?.launchSpin ?? 0) > 0.11;
  if ((!start || (!start.green && !start.lights)) && !pit && !selected?.manualPitExit && speed === undefined && !grip && !air && !spin) return null;
  return <div className="race-signal-overlay">
    {start && (start.green || start.lights > 0) && <div className="race-start" data-lights={start.lights} data-green={start.green}
      role="status" aria-label={start.green ? 'Départ donné' : `${start.lights} feux rouges allumés`}>
      {Array.from({ length: 5 }, (_, index) => <span key={index} className={index < start.lights ? 'race-light lit' : 'race-light'} />)}
      <strong>{start.green ? 'Départ !' : 'Attends l’extinction'}</strong>
    </div>}
    {speed !== undefined && <strong className={speed > pitLimitKmh + 0.05 ? 'drive-signal over-limit' : 'drive-signal'}
      data-pit-speed={speed}>{Math.round(speed)} / {pitLimitKmh} km/h · Stands</strong>}
    {pit && <span className="drive-signal" data-pit-phase={pit.pit}>{pit.servicingWing ? 'Pneus et aileron' : pit.pit} · {pit.automatic === false ? 'Commandes rendues' : 'Pilotage automatique'}</span>}
    {selected?.manualPitExit && <span className="drive-signal" data-pit-phase={selected.pit}>Sortie des stands · Commandes rendues</span>}
    {air && <span className="drive-signal">{air}</span>}
    {grip && <span className="drive-signal grip-warning">{grip}</span>}
    {spin && <span className="drive-signal grip-warning">Patinage · module l’accélérateur</span>}
  </div>;
}

export function RaceRadio({ race, weather, track, playing }: { race: RaceView; weather?: WeatherSnapshot; track: CircuitTrack; playing: boolean }) {
  const [voice, setVoice] = useState(false);
  const [hasLocalVoice, setHasLocalVoice] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const last = useRef(new Map<string, number>());
  const mostRecent = useRef(-Infinity);
  const entry = race.entries.find(({ code }) => code === (race.player ?? race.selected));
  const tick = entry?.frame.tick ?? 0;
  const previousTick = useRef(tick);

  useEffect(() => {
    const speech = window.speechSynthesis;
    if (!speech) return;
    const check = () => setHasLocalVoice(speech.getVoices().some((option) => option.localService && option.lang.startsWith('fr')));
    check();
    speech.addEventListener('voiceschanged', check);
    return () => speech.removeEventListener('voiceschanged', check);
  }, []);

  useEffect(() => {
    if (!playing || !entry) return;
    if (tick < previousTick.current) {
      last.current.clear();
      mostRecent.current = -Infinity;
      setMessages([]);
    }
    previousTick.current = tick;
    const time = entry.frame.time;
    const penalty = race.penalties?.filter((item) => item.code === entry.code).at(-1);
    const station = entry.guide.station;
    const road = weather?.zones;
    const nextRain = road?.[Math.floor(wrap(station + 310, track.length_m) / track.length_m * road.length)]?.rain;
    const currentRain = road?.[Math.floor(wrap(station, track.length_m) / track.length_m * road.length)]?.rain;
    const close = race.entries.find((other) => {
      const distance = (entry.guide.raceDistance ?? 0) - (other.guide.raceDistance ?? 0);
      return other.code !== entry.code && !other.pit && !other.retired && distance > 4 && distance < 34
        && other.frame.forward - entry.frame.forward > 3;
    });
    const wear = entry.frame.tyres?.wear ?? 0;
    const strategy = entry.strategy?.stopCompound;
    const cues: [string, string, number, boolean][] = [
      [`penalty-${penalty?.time}-${penalty?.reason}`, `${penalty?.reason}. Pénalité de cinq secondes.`, Infinity, Boolean(penalty)],
      ['yellow', 'Drapeau jaune devant. Lève le pied.', 24, Boolean(race.yellow?.local)],
      [`pit-${entry.stops}`, `Rentre aux stands à cette entrée. ${entry.pitReason ?? ''}`, Infinity, entry.pit === 'Entrée prévue'],
      ['rain', 'La pluie augmente dans la prochaine portion.', 90, (nextRain ?? 0) > 0.34 && (nextRain ?? 0) - (currentRain ?? 0) > 0.12],
      ['strategy', `On recommande les pneus ${strategy !== undefined ? compounds[strategy] : ''} au prochain arrêt.`, 40,
        strategy !== undefined && !entry.pit && !race.pendingPit],
      ['wear', 'Tes pneus sont usés. Prépare un arrêt.', 40, wear >= 0.68 && !entry.pit && !race.pendingPit],
      ['traffic', 'Une voiture se rapproche derrière toi.', 30, Boolean(close) && (entry.frame.forward > 18) && !entry.pit],
    ];
    if (time - mostRecent.current < 4) return;
    const cue = cues.find(([key, , interval, active]) => {
      const previous = last.current.get(key);
      return active && (previous === undefined || time - previous > interval);
    });
    if (!cue) return;
    const [key, message] = cue;
    last.current.set(key, time);
    mostRecent.current = time;
    setMessages((old) => [...old.slice(-2), message]);
    if (voice) {
      const french = window.speechSynthesis?.getVoices().find((candidate) => candidate.localService && candidate.lang.startsWith('fr'));
      if (french) {
        const line = new SpeechSynthesisUtterance(message);
        line.voice = french;
        window.speechSynthesis.speak(line);
      }
    }
  }, [entry, playing, race, tick, track.length_m, voice, weather]);

  useEffect(() => {
    if (!voice) return;
    return () => window.speechSynthesis?.cancel();
  }, [voice]);

  return <section className="race-radio" aria-label="Radio de l’équipe">
    <div className="simulation-actions"><h3>Radio</h3>
      {hasLocalVoice && <button type="button" aria-pressed={voice} onClick={() => {
        if (voice) window.speechSynthesis.cancel();
        setVoice(!voice);
      }}>{voice ? 'Couper la voix' : 'Activer la voix'}</button>}
    </div>
    {messages.length > 0 && <ul aria-live="polite">{messages.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}</ul>}
  </section>;
}

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { drawCircuit, type CircuitTrack, type MapView, type Point } from '../circuitMap';
import { DiagnosticsPanel } from '../physics/DiagnosticsPanel';
import { initialLayers } from '../physics/diagnosticVectors';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import { CircuitSceneView } from '../scene/CircuitSceneView';
import type { LiveTrial, TrainingFrame, TrainingReplay, TrialEnd } from './trainingTypes';

const cameras = [
  ['map', 'Carte 2D'], ['follow', 'Suivi 2D'], ['chase', 'Poursuite 3D'], ['aerial', 'Vue aérienne 3D'],
] as const;
type Camera = (typeof cameras)[number][0];

export const trialEndLabels: Record<TrialEnd, string> = {
  lap: 'Tour terminé', collision: 'Collision', offTrack: 'Sortie de piste',
  stalled: 'Progression interrompue', reverse: 'Recul', timeLimit: 'Temps maximal',
};

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

function TrainingMap({ track, frame, follow, trail, diagnostics }: {
  track: CircuitTrack; frame?: TrainingFrame; follow: boolean; trail?: Point[]; diagnostics?: MapView['diagnostics'];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useEffectEvent(() => {
    if (ref.current) drawCircuit(ref.current, track, {
      zoom: 1, pan: [0, 0], showCenter: false, showPit: false, follow, vehicle: frame?.vehicle, trail, diagnostics,
    });
  });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const resize = new ResizeObserver(() => draw());
    resize.observe(canvas);
    return () => resize.disconnect();
  }, []);
  useEffect(() => { draw(); }, [track, frame, follow, trail, diagnostics]);
  return <canvas ref={ref} className="training-map" role="img"
    aria-label={`${follow ? 'Suivi de la monoplace' : 'Vue d’ensemble'} à ${track.name}`} />;
}

function TrainingTelemetry({ frame, live, end }: { frame: TrainingFrame; live: boolean; end?: TrialEnd }) {
  const car = frame.vehicle;
  const progress = number.format(frame.distance);
  return <div className="training-telemetry">
    <dl>
      <div><dt>Vitesse</dt><dd>{integer.format(3.6 * Math.hypot(car.forward, car.lateral))} km/h</dd></div>
      <div><dt>Temps simulé</dt><dd>{number.format(car.time)} s</dd></div>
      <div><dt>Progression valide</dt><dd>{progress} m</dd></div>
      <div><dt>Braquage</dt><dd>{number.format(car.steering * 180 / Math.PI)}°</dd></div>
    </dl>
    <div className="training-pedals">
      <label>Accélérateur <meter min={0} max={1} value={car.throttle} /> <span>{integer.format(100 * car.throttle)} %</span></label>
      <label>Frein <meter min={0} max={1} value={car.brake} /> <span>{integer.format(100 * car.brake)} %</span></label>
    </div>
    {end && <p className="simulation-hint">{live ? 'Fin de l’essai' : 'Résultat de l’essai'} · {trialEndLabels[end]}</p>}
  </div>;
}

export function TrainingViewport({ track, live, liveHistory, best }: {
  track: CircuitTrack; live?: LiveTrial; liveHistory?: VehicleSnapshot[]; best?: TrainingReplay;
}) {
  const [camera, setCamera] = useState<Camera>('map');
  const [replay, setReplay] = useState<TrainingReplay>();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [layers, setLayers] = useState(initialLayers);
  const [scale, setScale] = useState(1);
  const frame = replay?.frames[index] ?? live?.frame;
  const trial = replay ?? live;
  const lastIndex = replay ? replay.frames.length - 1 : 0;
  const trail = useMemo(() => replay?.frames.map(({ vehicle }): Point => [vehicle.x, vehicle.y]), [replay]);
  const autoplay = playing && index < lastIndex;
  const scene = camera === 'chase' || camera === 'aerial';
  const diagnostics = useMemo<MapView['diagnostics']>(() => {
    if (!showDiagnostics || !frame) return;
    const history = replay
      ? replay.frames.slice(Math.max(0, index - 600), index + 1).map((sample) => sample.vehicle)
      : liveHistory ?? [frame.vehicle];
    return { history, layers, scale };
  }, [showDiagnostics, frame, replay, index, liveHistory, layers, scale]);
  useEffect(() => {
    if (!autoplay || !replay) return;
    const delay = 1000 * (replay.frames[index + 1].vehicle.time - replay.frames[index].vehicle.time);
    const timer = window.setTimeout(() => setIndex(index + 1), delay);
    return () => window.clearTimeout(timer);
  }, [autoplay, replay, index]);

  function showBest() {
    if (!best) return;
    setReplay(best);
    setIndex(0);
    setPlaying(false);
  }

  return <div className="training-viewport" data-training-source={replay ? 'replay' : 'live'}
    data-training-tick={frame?.vehicle.tick} data-training-candidate={trial?.index}>
    <div className="panel-strip"><strong>{track.name}</strong>
      {trial && <span>Candidat {trial.index}</span>}</div>
    <div className="training-view-options">
      <div className="map-controls" role="group" aria-label="Source de l’observation">
        <button type="button" aria-pressed={!replay} onClick={() => { setPlaying(false); setReplay(undefined); }}>Suivi des essais</button>
        <button type="button" aria-pressed={Boolean(replay)} disabled={!best} onClick={showBest}>Meilleur essai</button>
        <button type="button" aria-pressed={showDiagnostics} disabled={!frame}
          onClick={() => setShowDiagnostics(!showDiagnostics)}>Diagnostic</button>
      </div>
      <div className="map-controls" role="group" aria-label="Caméras de l’entraînement">
        {cameras.map(([value, label]) => (
          <button type="button" key={value} aria-pressed={camera === value} disabled={value !== 'map' && !frame}
            onClick={() => setCamera(value)}>{label}</button>
        ))}
      </div>
    </div>
    {scene && frame ? <CircuitSceneView track={track} vehicle={frame.vehicle} camera={camera} diagnostics={diagnostics}
      solidBoundary={false} driver="VER" quality="low" focusOnReady={false} backToMap={() => setCamera('map')} />
      : <TrainingMap track={track} frame={frame} follow={camera === 'follow'} trail={diagnostics ? undefined : trail} diagnostics={diagnostics} />}
    {replay && (
      <div className="training-replay">
        <button type="button" onClick={() => {
          if (index >= lastIndex) setIndex(0);
          setPlaying(!autoplay);
        }}>{autoplay ? 'Mettre la relecture en pause' : 'Lire le meilleur essai'}</button>
        <label>Avancement de la relecture
          <input type="range" min={0} max={lastIndex} value={index} onChange={(event) => {
            setPlaying(false);
            setIndex(Number(event.currentTarget.value));
          }} />
        </label>
      </div>
    )}
    {frame && <TrainingTelemetry frame={frame} live={!replay} end={trial?.end} />}
    {frame && diagnostics && <DiagnosticsPanel vehicle={frame.vehicle} history={diagnostics.history} layers={layers}
      setLayers={setLayers} scale={scale} setScale={setScale} perspective={scene} historyNote={replay
        ? 'Relecture simulée · Échantillons à 10 Hz sur les 60 dernières secondes de l’essai.'
        : 'Aperçu simulé · Les courbes suivent les instantanés disponibles du candidat affiché.'} />}
  </div>;
}

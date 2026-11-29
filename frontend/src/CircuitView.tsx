import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AudioControls, type RaceAudio } from './audio/AudioControls';
import { AudioDiagnostics } from './audio/AudioDiagnostics';
import { drawCircuit, type CircuitTrack } from './circuitMap';
import { initialLayers } from './physics/diagnosticVectors';
import { DiagnosticsPanel } from './physics/DiagnosticsPanel';
import { CornerPassPanel } from './physics/CornerPassPanel';
import { NeuralInspector } from './physics/NeuralInspector';
import { RaceStandings } from './physics/RaceStandings';
import { StrategyPanel } from './physics/StrategyPanel';
import { SimulationControls } from './physics/SimulationControls';
import { PerceptionPanel } from './physics/PerceptionPanel';
import { SandboxPanel } from './physics/SandboxPanel';
import { useSimulation } from './physics/useSimulation';
import { drivingGuide } from './physics/drivingGuide';
import { WeatherControls, WeatherDiagnostics } from './physics/WeatherPanel';
import type { CircuitCamera } from './scene/cameraViews';
import { CircuitSceneView } from './scene/CircuitSceneView';
import type { GraphicsQuality } from './scene/cameraViews';

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 5;
const LENGTH = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const cameras: [CircuitCamera, string][] = [
  ['map', 'Carte 2D'], ['follow', 'Suivi 2D'], ['cockpit', 'Cockpit'], ['chase', 'Poursuite'], ['aerial', 'Aérienne'],
];
const ProfileComparison = lazy(() => import('./physics/ProfileComparison'));
const TelemetryPanel = lazy(() => import('./physics/TelemetryPanel'));
const TrialPanel = lazy(() => import('./physics/TrialPanel'));

export function CircuitView({ track, audio, sandbox = false }: { track: CircuitTrack; audio: RaceAudio; sandbox?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; pan: [number, number] }>(null);
  const [zoom, setZoom] = useState(1);
  const [camera, setCamera] = useState<CircuitCamera>('map');
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [showCenter, setShowCenter] = useState(true);
  const [showRacingLine, setShowRacingLine] = useState(false);
  const [showTrialGuide, setShowTrialGuide] = useState(true);
  const [showPit, setShowPit] = useState(true);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [marker, setMarker] = useState<number>();
  const [quality, setQuality] = useState<GraphicsQuality>('medium');
  const [diagnosticLayers, setDiagnosticLayers] = useState(initialLayers);
  const [vectorScale, setVectorScale] = useState(1);
  const simulation = useSimulation(track, audio.observe);
  const { snapshot, history, reference, race, weather, obstacle, perception, trial } = simulation;
  const mapVisible = camera === 'map' || camera === 'follow';
  const solidBoundary = simulation.mode === 'exercise' || (simulation.mode === 'sandbox' && (track.id === 'monza' || track.id === 'jeddah'));
  const focusOnReady = (simulation.mode === 'manual' || simulation.mode === 'trial') && simulation.playing;
  const guidePoints = showTrialGuide && trial && snapshot ? drivingGuide(track, trial.station, snapshot) : undefined;
  const diagnostics = showDiagnostics ? { layers: diagnosticLayers, history, scale: vectorScale, reference } : undefined;
  const { sync: syncAudio, reset: resetAudio } = audio;

  useEffect(() => () => resetAudio(), [resetAudio]);
  useEffect(() => {
    syncAudio(snapshot, simulation.playing && !simulation.headless, camera);
  }, [snapshot, simulation.playing, simulation.headless, camera, syncAudio, audio.status]);

  function focusViewport() {
    viewportRef.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }

  function selectCamera(next: CircuitCamera) {
    if (next === camera) return;
    setCamera(next);
    setZoom(1);
    setPan([0, 0]);
    drag.current = null;
    simulation.clearKeys();
  }

  const renderMap = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (canvas) drawCircuit(canvas, track, {
      zoom, pan, showCenter, showRacingLine, showPit, vehicle: snapshot, follow: camera === 'follow', diagnostics, race, weather, obstacle, marker,
      guidePoints, ghost: trial?.ghost, solidBoundary,
    });
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => renderMap());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [mapVisible]);

  useEffect(() => {
    renderMap();
  }, [track, camera, zoom, pan, showCenter, showRacingLine, showPit, snapshot, diagnostics, race, weather, obstacle, marker, guidePoints, trial, solidBoundary]);

  useEffect(() => {
    if (mapVisible && focusOnReady) canvasRef.current?.focus({ preventScroll: true });
  }, [camera, mapVisible, focusOnReady]);

  return (
    <section aria-labelledby="circuit-map-heading">
      <div className="qualifying-header circuit-view-header">
        <h2 id="circuit-map-heading">{track.name} · {track.season}</h2>
        <div className="view-toolbar">
          <div className="map-controls camera-controls" role="group" aria-label="Caméras">
            {cameras.map(([id, label]) => (
              <button key={id} type="button" disabled={id !== 'map' && !snapshot}
                aria-pressed={camera === id} onClick={() => selectCamera(id)}>{label}</button>
            ))}
          </div>
          <div className="map-controls" role="group" aria-label="Outils de la vue">
            {mapVisible && (
              <>
                <button type="button" aria-label="Réduire le zoom" disabled={zoom <= MIN_ZOOM}
                  onClick={() => setZoom(Math.max(MIN_ZOOM, zoom / 1.35))}>−</button>
                <button type="button" aria-label="Augmenter le zoom" disabled={zoom >= MAX_ZOOM}
                  onClick={() => setZoom(Math.min(MAX_ZOOM, zoom * 1.35))}>+</button>
                <button type="button" onClick={() => { setZoom(1); setPan([0, 0]); }}>Recentrer</button>
              </>
            )}
            {!mapVisible && <label className="quality-choice">Qualité 3D
              <select value={quality} onChange={(event) => setQuality(event.target.value as GraphicsQuality)}>
                <option value="low">Économie</option><option value="medium">Standard</option><option value="high">Détaillée</option>
              </select>
            </label>}
            <button type="button" disabled={!snapshot} aria-pressed={showDiagnostics}
              onClick={() => setShowDiagnostics(!showDiagnostics)}>Diagnostic</button>
            {trial && <button type="button" aria-pressed={showTrialGuide} onClick={() => setShowTrialGuide(!showTrialGuide)}>Aide de trajectoire</button>}
            <button type="button" aria-pressed={audio.status === 'on'} onClick={audio.toggle}>
              {audio.status === 'on' ? 'Couper le son' : audio.status === 'starting' ? 'Activation du son…' : 'Activer le son'}
            </button>
          </div>
        </div>
      </div>
      <div className="telemetry-layout">
        <figure ref={viewportRef} className="circuit-figure"
          onKeyDown={(event) => {
            if (event.target instanceof HTMLCanvasElement && simulation.key(event.code, true)) event.preventDefault();
          }}
          onKeyUp={(event) => {
            if (event.target instanceof HTMLCanvasElement && simulation.key(event.code, false)) event.preventDefault();
          }}
          onBlur={(event) => { if (event.target instanceof HTMLCanvasElement) simulation.clearKeys(); }}>
          {mapVisible ? (
            <canvas
              ref={canvasRef}
              role="img"
              tabIndex={0}
              aria-label={`Carte de ${track.name} ${track.season}${camera === 'follow' ? ', suivi de la monoplace' : ''}. Le nord est en haut.`}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pan };
              }}
              onPointerMove={(event) => {
                const start = drag.current;
                if (start?.id === event.pointerId) {
                  setPan([start.pan[0] + event.clientX - start.x, start.pan[1] + event.clientY - start.y]);
                }
              }}
              onLostPointerCapture={() => { drag.current = null; }}
            />
          ) : snapshot && (
            <CircuitSceneView track={track} vehicle={snapshot} camera={camera} diagnostics={diagnostics} race={race} weather={weather} obstacle={obstacle}
              guidePoints={guidePoints} ghost={trial?.ghost}
              solidBoundary={solidBoundary}
              quality={quality} focusOnReady={focusOnReady} backToMap={() => selectCamera('map')} />
          )}
          <figcaption>
            {guidePoints && <span className="guide-key">Vert · allure adaptée. Orange · relâche. Rouge · freine.</span>}
            <a href={track.source.attribution_url}>{track.source.attribution}</a>
            {' · '}
            <a href={track.source.licence_url}>{track.source.licence}</a>
            {track.elevation && <> · <a href="https://registry.opendata.aws/copernicus-dem/">Relief Copernicus DEM</a></>}
          </figcaption>
        </figure>
        <div className="lap-results circuit-info">
          {sandbox ? <SandboxPanel track={track} locked={!simulation.ready || simulation.playing || simulation.loadingModel}
            result={simulation.sandboxResult} start={(setup, headless) => {
              void simulation.startSandbox(setup, headless).then((started) => {
                if (started) {
                  if (camera === 'map') selectCamera('follow');
                  setShowDiagnostics(true);
                  setMarker(undefined);
                }
              });
            }} /> : <WeatherControls setup={simulation.weatherSetup} onChange={simulation.setWeatherSetup}
            locked={simulation.playing || simulation.loadingModel} weather={weather} tyres={snapshot?.tyres} />}
          <SimulationControls simulation={simulation} sandbox={sandbox} focusViewport={focusViewport} onTrial={() => {
            if (camera === 'map') selectCamera('follow');
            simulation.start('trial');
            focusViewport();
          }} onExercise={track.id === 'jeddah' ? (manual) => {
            void simulation.startExercise(manual).then((started) => {
              if (started) {
                if (camera === 'map') selectCamera('follow');
                if (manual) focusViewport();
                else setShowDiagnostics(true);
              }
            });
          } : undefined} />
          {trial && <Suspense fallback={<p role="status">Chargement des chronos…</p>}><TrialPanel trackId={track.id} trial={trial} /></Suspense>}
          {perception && <PerceptionPanel reading={perception} />}
          {race && <RaceStandings race={race} onFocus={(code) => {
            if (code !== race.selected) resetAudio();
            simulation.selectDriver(code);
          }} />}
          <AudioControls audio={audio} />
          {showDiagnostics && <a className="diagnostic-jump" href="#diagnostics">Voir les mesures et les graphiques</a>}
          <h3>{track.name}</h3>
          <dl>
            <dt>Longueur cartographiée</dt><dd>{LENGTH.format(track.length_m)} m</dd>
            <dt>Longueur officielle</dt><dd>{LENGTH.format(track.nominal_length_m)} m</dd>
            <dt>Largeur estimée</dt><dd>{track.geometry.width_m} m</dd>
            <dt>Sens</dt><dd>{track.direction === 'clockwise' ? 'Horaire' : 'Antihoraire'}</dd>
            <dt>Segments</dt><dd>{LENGTH.format(track.validation.segment_count)}</dd>
          </dl>
          {mapVisible && <fieldset className="map-layers">
            <legend>Calques</legend>
            <label>
              <input type="checkbox" checked={showCenter}
                onChange={(event) => setShowCenter(event.target.checked)} />
              <span className="map-swatch map-swatch--center" aria-hidden="true" /> Ligne centrale
            </label>
            <label>
              <input type="checkbox" checked={showRacingLine}
                onChange={(event) => setShowRacingLine(event.target.checked)} />
              <span className="map-swatch map-swatch--racing" aria-hidden="true" /> Trajectoire optimisée
            </label>
            {showRacingLine && <p className="simulation-hint">Orange · freinage prévu sur le sec</p>}
            <label>
              <input type="checkbox" checked={showPit}
                onChange={(event) => setShowPit(event.target.checked)} />
              <span className="map-swatch map-swatch--pit" aria-hidden="true" /> Voie des stands
            </label>
          </fieldset>}
          <p className="dataset-totals">
            Les bords et les repères de chronométrage sont estimés.
            {!mapVisible && (track.elevation ? ' Le terrain utilise un modèle altimétrique à 30 m.'
              : track.id === 'jeddah' ? ' Les lampes et barrières sont stylisées.' : ' La scène 3D représente un décor stylisé sur un sol plan.')}
            {track.elevation && <> <span>{track.elevation.attribution}</span></>}
            {track.source.references?.timing_marker_spread_m && (
              <> Écart maximal entre les quatre tours utilisés pour placer les repères{' '}
                {Math.round(Math.max(...track.source.references.timing_marker_spread_m))} m.</>
            )}
          </p>
        </div>
      </div>
      <details className="diagnostics telemetry-lab" id="run-telemetry" onToggle={(event) => setShowTelemetry(event.currentTarget.open)}>
        <summary>Télémétrie et comparaison historique</summary>
        {showTelemetry && <Suspense fallback={<p role="status">Chargement des mesures…</p>}>
          <TelemetryPanel track={track} recorder={simulation.recorder} version={simulation.traceVersion} pin={(station) => {
            setMarker(station);
            if (camera !== 'map') selectCamera('map');
          }} />
        </Suspense>}
      </details>
      <details className="diagnostics profile-comparison" id="neural-comparison"
        onToggle={(event) => setShowComparison(event.currentTarget.open)}>
        <summary>Comparer les quatre pilotes</summary>
        {showComparison && <Suspense fallback={<p role="status">Chargement du comparatif…</p>}>
          <ProfileComparison trackId={track.id} />
        </Suspense>}
      </details>
      {showDiagnostics && snapshot && (
        <>
          <DiagnosticsPanel vehicle={snapshot} history={history} layers={diagnosticLayers} reference={reference}
            setLayers={setDiagnosticLayers} scale={vectorScale} setScale={setVectorScale} perspective={!mapVisible} />
          <AudioDiagnostics audio={audio} frame={snapshot} camera={camera} playing={simulation.playing} />
          {weather && <WeatherDiagnostics weather={weather} tyres={snapshot.tyres} />}
          {race && <StrategyPanel race={race} />}
          {track.id === 'silverstone' && track.focusSection && <CornerPassPanel section={track.focusSection}
            pass={simulation.cornerPass} history={history} />}
        </>
      )}
      {snapshot && reference?.neural && (
        <NeuralInspector key={reference.neural.inference.driver} neural={reference.neural}
          speedTarget={reference.targetSpeed} vehicle={snapshot} />
      )}
    </section>
  );
}

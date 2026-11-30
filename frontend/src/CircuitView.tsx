import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AudioControls, type RaceAudio } from './audio/AudioControls';
import { AudioDiagnostics } from './audio/AudioDiagnostics';
import { drawCircuit, type CircuitTrack } from './circuitMap';
import { circuitEnvironment } from './circuitEnvironment';
import { initialLayers } from './physics/diagnosticVectors';
import { DiagnosticsPanel } from './physics/DiagnosticsPanel';
import { CornerPassPanel } from './physics/CornerPassPanel';
import { NeuralInspector } from './physics/NeuralInspector';
import { RaceStandings } from './physics/RaceStandings';
import { TimingTower } from './physics/TimingTower';
import type { TvShot } from './physics/raceDirector';
import { RaceRadio, RaceSignals } from './physics/RaceSignals';
import { StrategyPanel } from './physics/StrategyPanel';
import { lapTime, SimulationControls } from './physics/SimulationControls';
import { PerceptionPanel } from './physics/PerceptionPanel';
import { SandboxPanel } from './physics/SandboxPanel';
import { useSimulation, type ReplayFrame } from './physics/useSimulation';
import { drivingGuide } from './physics/drivingGuide';
import { driverNames, type DriverCode } from './physics/neuralRoute';
import { WeatherControls, WeatherDiagnostics } from './physics/WeatherPanel';
import { hasWeatherHistory } from './physics/weatherSession';
import type { CircuitCamera } from './scene/cameraViews';
import { CircuitSceneView } from './scene/CircuitSceneView';
import type { GraphicsQuality } from './scene/cameraViews';

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 5;
const LENGTH = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const cameras: [CircuitCamera, string][] = [
  ['map', 'Carte 2D'], ['follow', 'Suivi 2D'], ['cockpit', 'Cockpit'], ['chase', 'Poursuite'], ['aerial', 'Aérienne'], ['tv', 'Caméra TV'],
];
const ProfileComparison = lazy(() => import('./physics/ProfileComparison'));
const TelemetryPanel = lazy(() => import('./physics/TelemetryPanel'));
const TrialPanel = lazy(() => import('./physics/TrialPanel'));
const tvLabels: Record<TvShot['kind'], string> = {
  start: 'Départ', rotation: 'En piste', battle: 'Duel', overtake: 'Dépassement',
  incident: 'Incident', pit: 'Arrêt aux stands', finish: 'Arrivée',
};

export function CircuitView({ track, audio, sandbox = false }: { track: CircuitTrack; audio: RaceAudio; sandbox?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; pan: [number, number] }>(null);
  const [zoom, setZoom] = useState(1);
  const [camera, setCamera] = useState<CircuitCamera>('map');
  const [autoTv, setAutoTv] = useState(true);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [showCenter, setShowCenter] = useState(true);
  const [showRacingLine, setShowRacingLine] = useState(false);
  const [showGuide, setShowGuide] = useState(() => {
    try { return localStorage.getItem('f1-driving-guide') === 'on'; } catch { return false; }
  });
  const [showPit, setShowPit] = useState(true);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [marker, setMarker] = useState<number>();
  const [quality, setQuality] = useState<GraphicsQuality>('medium');
  const [diagnosticLayers, setDiagnosticLayers] = useState(initialLayers);
  const [vectorScale, setVectorScale] = useState(1);
  const [ghostSource, setGhostSource] = useState<DriverCode | 'personal'>('personal');
  const [historicalGhost, setHistoricalGhost] = useState<typeof import('./physics/qualifyingGhost').qualifyingGhost>();
  const [replay, setReplay] = useState<ReplayFrame[]>();
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const simulation = useSimulation(track, audio.observe, audio.reset);
  const { history, reference, perception, trial } = simulation;
  const selectedReplay = !simulation.playing ? replay?.[replayIndex] : undefined;
  const snapshot = selectedReplay?.frame ?? simulation.snapshot;
  const raceFrame = selectedReplay ? selectedReplay.race : simulation.race;
  const race = !selectedReplay && !autoTv && raceFrame?.tvShot ? { ...raceFrame, tvShot: undefined } : raceFrame;
  const tvAvailable = camera === 'tv' && race?.entries.length === 20 && !race.player;
  const tvShot = tvAvailable ? race.tvShot : undefined;
  const pit = selectedReplay ? selectedReplay.pit : simulation.manualPit;
  const pitCamera = (pit ?? race?.entries.find((entry) => entry.code === race.selected))?.serviceTime !== undefined;
  const weather = selectedReplay ? selectedReplay.weather : simulation.weather;
  const obstacle = selectedReplay ? selectedReplay.obstacle : simulation.obstacle;
  const ghost = !selectedReplay && trial && (ghostSource === 'personal' ? trial.ghost
    : trial.time === undefined ? undefined : historicalGhost?.(track, ghostSource, trial.time));
  const mapVisible = camera === 'map' || camera === 'follow';
  const solidBoundary = simulation.mode === 'exercise' || (simulation.mode === 'sandbox' && (track.id === 'monza' || track.id === 'jeddah'));
  const focusOnReady = (simulation.mode === 'manual' || simulation.mode === 'trial' || simulation.mode === 'practice' || Boolean(simulation.race?.player)) && simulation.playing;
  const guidePoints = showGuide && snapshot ? drivingGuide(track, selectedReplay?.station ?? simulation.station, snapshot) : undefined;
  const diagnostics = showDiagnostics ? { layers: diagnosticLayers, history, scale: vectorScale, reference } : undefined;
  const speed = snapshot === undefined ? undefined : Math.round(3.6 * Math.hypot(snapshot.forward, snapshot.lateral));
  const { sync: syncAudio, reset: resetAudio } = audio;

  useEffect(() => () => resetAudio(), [resetAudio]);
  useEffect(() => {
    if (ghostSource === 'personal' || historicalGhost) return;
    let active = true;
    void import('./physics/qualifyingGhost').then(({ qualifyingGhost }) => {
      if (active) setHistoricalGhost(() => qualifyingGhost);
    }).catch(() => { if (active) setGhostSource('personal'); });
    return () => { active = false; };
  }, [ghostSource, historicalGhost]);
  useEffect(() => {
    if (!replaying || !replay || simulation.playing || replayIndex >= replay.length - 1) return;
    const delay = Math.max(18, (replay[replayIndex + 1].frame.time - replay[replayIndex].frame.time) * 2000);
    const timer = window.setTimeout(() => setReplayIndex(replayIndex + 1), delay);
    return () => window.clearTimeout(timer);
  }, [replaying, replay, replayIndex, simulation.playing]);
  useEffect(() => {
    if (simulation.playing && replay) {
      setReplay(undefined);
      setReplaying(false);
    }
  }, [simulation.playing, replay]);
  useEffect(() => {
    syncAudio(snapshot, simulation.playing && !simulation.headless, camera);
  }, [snapshot, simulation.playing, simulation.headless, camera, syncAudio, audio.status]);

  function focusViewport() {
    viewportRef.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }

  function openReplay(incident: boolean) {
    const frames = simulation.readReplay(incident);
    if (!frames.length) return;
    simulation.pause();
    setReplay(frames);
    setReplayIndex(0);
    setReplaying(true);
  }

  function selectCamera(next: CircuitCamera) {
    if (next === camera) return;
    setCamera(next);
    simulation.setTvDirection(next === 'tv' && autoTv);
    setZoom(1);
    setPan([0, 0]);
    drag.current = null;
    simulation.clearKeys();
  }

  const renderMap = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (canvas) drawCircuit(canvas, track, {
      zoom, pan, showCenter, showRacingLine: showRacingLine || (showGuide && camera === 'map'), showPit,
      vehicle: snapshot, follow: camera === 'follow', diagnostics, race, weather, obstacle, marker,
      guidePoints, ghost: ghost || undefined, solidBoundary, driver: simulation.raceDriver, pit,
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
  }, [track, camera, zoom, pan, showCenter, showRacingLine, showGuide, showPit, snapshot, diagnostics, race, weather, obstacle, marker,
    guidePoints, ghost, solidBoundary, simulation.raceDriver, pit]);

  useEffect(() => {
    if (mapVisible && focusOnReady) canvasRef.current?.focus({ preventScroll: true });
  }, [camera, mapVisible, focusOnReady]);

  return (
    <section className="broadcast" aria-labelledby="circuit-map-heading" data-circuit={track.id}>
      <div className="qualifying-header circuit-view-header">
        <div><p className="panel-label">{track.season} · {LENGTH.format(track.nominal_length_m / 1000)} km</p>
          <h2 id="circuit-map-heading">{track.name}</h2></div>
        <div className="view-toolbar">
          <div className="map-controls camera-controls" role="group" aria-label="Caméras">
            {cameras.map(([id, label]) => (
              <button key={id} type="button" disabled={id !== 'map' && !snapshot}
                aria-pressed={camera === id} onClick={() => selectCamera(id)}>{label}</button>
            ))}
            {tvAvailable && !selectedReplay && <button type="button" aria-pressed={autoTv} onClick={() => {
              setAutoTv(!autoTv);
              simulation.setTvDirection(!autoTv);
            }}>Réalisation auto</button>}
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
            <button type="button" aria-pressed={showGuide} onClick={() => {
              setShowGuide(!showGuide);
              try { localStorage.setItem('f1-driving-guide', showGuide ? 'off' : 'on'); } catch { /* Option conservée pour la session. */ }
            }}>Aide de trajectoire</button>
            {simulation.mode && <button type="button" disabled={!simulation.hasReplay} onClick={() => openReplay(false)}>Replay · 15 s</button>}
            {simulation.mode && <button type="button" disabled={!simulation.hasIncidentReplay} onClick={() => openReplay(true)}>Dernier incident</button>}
            <button type="button" aria-pressed={audio.status === 'on'} onClick={audio.toggle}>
              {audio.status === 'on' ? 'Couper le son' : audio.status === 'starting' ? 'Activation du son…' : 'Activer le son'}
            </button>
          </div>
        </div>
      </div>
      <div className={sandbox ? 'broadcast-deck sandbox-deck' : 'broadcast-deck'}>
        {!sandbox && <TimingTower race={race} qualification={simulation.qualification} selectedLaps={simulation.raceLaps} playing={simulation.playing}
          tyre={simulation.weatherSetup.compound} replay={Boolean(selectedReplay)} onFocus={(code) => {
            if (tvAvailable) {
              setAutoTv(false);
              simulation.setTvDirection(false);
            }
            if (code !== race?.selected) resetAudio();
            simulation.selectDriver(code);
          }} />}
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
              guidePoints={guidePoints} ghost={ghost || undefined} driver={simulation.raceDriver} pit={pit}
              manualStart={selectedReplay ? undefined : simulation.manualStart}
              solidBoundary={solidBoundary}
              quality={quality} focusOnReady={focusOnReady} backToMap={() => selectCamera('map')} />
          )}
          <div className="viewport-overlays">
            <RaceSignals frame={snapshot} race={race} pit={pit} manualStart={selectedReplay ? undefined : simulation.manualStart} />
            <div className="viewport-telemetry">
              <div className="viewport-readout">
                <span>{selectedReplay ? 'Replay' : pitCamera && !mapVisible ? 'Caméra des stands' : cameras.find(([id]) => id === camera)?.[1]}</span>
                {speed !== undefined && <span><strong>{speed}</strong> km/h</span>}
              </div>
              {tvAvailable && race && <div className="tv-caption" data-tv-shot={tvShot?.kind ?? 'manual'} data-tv-driver={race.selected}>
                <span>{tvShot ? tvLabels[tvShot.kind] : 'Pilote suivi'}</span>
                <strong>{race.selected}{tvShot?.rival ? ' / ' + tvShot.rival : ''}</strong>
              </div>}
              {(!selectedReplay && simulation.manualClock || race?.elapsed !== undefined) && <div className="drive-clock" aria-label="Chronométrage simulé">
                <span>{race ? 'Course' : 'Session'}</span>
                <time>{lapTime(race?.elapsed ?? simulation.manualClock?.session)}</time>
                {!race && simulation.manualClock && <>
                  <span>Tour {simulation.manualClock.count}</span><time>{lapTime(simulation.manualClock.lap)}</time>
                  {simulation.manualClock.last !== undefined && <><span>Dernier tour</span><time>{lapTime(simulation.manualClock.last)}</time></>}
                </>}
              </div>}
            </div>
          </div>
          <figcaption>
            {guidePoints && <span className="guide-key">Vert · allure adaptée. Orange · relâche. Rouge · freine.</span>}
            {race?.yellow?.local && <span className="guide-key race-yellow" role="status">Drapeau jaune · voiture immobilisée</span>}
            <a href={track.source.attribution_url}>{track.source.attribution}</a>
            {' · '}
            <a href={track.source.licence_url}>ODbL-1.0</a>
            {track.source.licence.includes('MIT') && <> · <a href={`${import.meta.env.BASE_URL}licenses/f1-circuits-MIT.txt`}>MIT</a></>}
            {track.elevation && <> · <a href="https://registry.opendata.aws/copernicus-dem/">Relief Copernicus DEM</a></>}
          </figcaption>
        </figure>
        <div className="lap-results circuit-info broadcast-controls" aria-label="Réglages et statistiques">
          {selectedReplay && replay && <section className="replay-panel" aria-label="Replay au ralenti">
            <h3>Replay ×0,5</h3>
            <input type="range" min="0" max={replay.length - 1} value={replayIndex} aria-label="Position du replay"
              onChange={(event) => { setReplayIndex(Number(event.target.value)); setReplaying(false); }} />
            <p>Temps simulé · {selectedReplay.frame.time.toFixed(1)} s · Aileron {Math.round((selectedReplay.frame.damage?.frontWing ?? 0) * 100)} %</p>
            {selectedReplay.frame.contact && <p>Point d’impact · {selectedReplay.frame.contact.x.toFixed(1)} m est · {selectedReplay.frame.contact.y.toFixed(1)} m nord</p>}
            <div className="simulation-actions">
              <button type="button" onClick={() => { if (replayIndex === replay.length - 1) { setReplayIndex(0); setReplaying(true); } else setReplaying(!replaying); }}>
                {replaying && replayIndex < replay.length - 1 ? 'Pause replay' : 'Lire le replay'}</button>
              <button type="button" onClick={() => { setReplay(undefined); setReplaying(false); }}>Quitter le replay</button>
            </div>
          </section>}
          {sandbox && <SandboxPanel track={track} locked={!simulation.ready || simulation.playing || simulation.loadingModel}
            result={simulation.sandboxResult} start={(setup, headless) => {
              void simulation.startSandbox(setup, headless).then((started) => {
                if (started) {
                  if (camera === 'map') selectCamera('follow');
                  setShowDiagnostics(true);
                  setMarker(undefined);
                }
              });
            }} />}
          <SimulationControls simulation={simulation} track={track} sandbox={sandbox} focusViewport={focusViewport} onKeyboardRace={() => {
            if (camera === 'map') selectCamera('follow');
            focusViewport();
          }} onManual={() => {
            if (camera === 'map') selectCamera('follow');
            simulation.start('manual');
            focusViewport();
          }} onTrial={() => {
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
          {trial && <>
            <label className="circuit-choice">Fantôme
              <select value={ghostSource} onChange={(event) => setGhostSource(event.target.value as DriverCode | 'personal')}>
                <option value="personal">Record personnel</option>
                {Object.entries(driverNames).map(([code, name]) => <option key={code} value={code}>{name} · Qualifications 2024</option>)}
              </select>
            </label>
            {ghostSource !== 'personal' && <p className="simulation-hint">Position et temps interpolés à partir des relevés OpenF1.</p>}
            <Suspense fallback={<p role="status">Chargement des chronos…</p>}><TrialPanel track={track} trial={trial} ghostSource={ghostSource} /></Suspense>
          </>}
          {perception && <PerceptionPanel reading={perception} />}
          {race && <RaceStandings race={race} onLimiter={selectedReplay ? undefined : (on) => {
            simulation.setPitLimiter(on);
            focusViewport();
          }} onAutoStrategy={selectedReplay ? undefined : simulation.setAutoStrategy} requestService={selectedReplay ? undefined : (compound, repair) => {
            simulation.requestService(compound, repair);
            focusViewport();
          }} />}
          {race && !selectedReplay && <RaceRadio race={race} weather={weather} track={track} playing={simulation.playing} />}
          {!sandbox && <WeatherControls setup={simulation.weatherSetup} onChange={simulation.setWeatherSetup} historicalAvailable={hasWeatherHistory(track)}
            locked={simulation.playing || simulation.loadingModel || Boolean(simulation.qualification)} weather={weather} tyres={snapshot?.tyres} />}
          <details className="control-drawer"><summary>Son</summary><AudioControls audio={audio} /></details>
          {showDiagnostics && <a className="diagnostic-jump" href="#diagnostics">Voir les mesures et les graphiques</a>}
          <details className="control-drawer"><summary>Circuit et calques</summary>
          <h3>{track.name}</h3>
          <dl>
            <dt>Longueur cartographiée</dt><dd>{LENGTH.format(track.length_m)} m</dd>
            <dt>Longueur officielle</dt><dd>{LENGTH.format(track.nominal_length_m)} m</dd>
            <dt>Largeur estimée</dt><dd>{track.geometry.width_m} m</dd>
            <dt>Sens</dt><dd>{track.direction === 'clockwise' ? 'Horaire' : 'Antihoraire'}</dd>
            <dt>Segments</dt><dd>{LENGTH.format(track.validation.segment_count)}</dd>
            <dt>Décor</dt><dd>{circuitEnvironment(track).profile.name}</dd>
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
              : track.night || track.id === 'jeddah' ? ' Les lampes et barrières sont stylisées.' : ' La scène 3D représente un décor stylisé sur un sol plan.')}
            {track.geometry.overpass && ' Le pont est projeté à plat dans cette version.'}
            {!hasWeatherHistory(track) && ' La météo et les chronos de qualification 2024 ne sont pas archivés pour ce tracé.'}
            {track.elevation && <> <span>{track.elevation.attribution}</span></>}
            {track.source.references?.timing_marker_spread_m && (
              <> Écart maximal entre les quatre tours utilisés pour placer les repères{' '}
                {Math.round(Math.max(...track.source.references.timing_marker_spread_m))} m.</>
            )}
          </p>
          </details>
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

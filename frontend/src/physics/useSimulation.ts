import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import type { DriverCode, NeuralRoute } from './neuralRoute';
import { ReferenceDriver, startingPose, type ReferenceTelemetry } from './referenceDriver';
import type { RaceSession, RaceView } from './raceSession';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';
import { WeatherSession } from './weatherSession';
import { defaultWeather, type WeatherSnapshot } from './weatherTypes';
import { CornerMonitor, type CornerPass } from './cornerMonitor';
import type { JeddahExercise, PerceptionReading } from './jeddahExercise';

const STEP_SECONDS = 1 / 60;
const ACCELERATION_TICKS = 360;
const DEMO_TICKS = 600;
const HISTORY_INTERVAL = 6;
const HISTORY_LIMIT = 600;
const arrows = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
type Mode = 'demo' | 'manual' | 'reference' | 'neural' | 'race' | 'exercise';
type SingleMode = Exclude<Mode, 'race' | 'exercise'>;
type DirectMode = 'demo' | 'manual';

function controls(mode: DirectMode, tick: number, keys: Set<string>): DriverInput {
  if (mode === 'demo') {
    return tick < ACCELERATION_TICKS
      ? { throttle: 1, brake: 0, steering: 0 }
      : { throttle: 0, brake: 1, steering: 0 };
  }
  return {
    throttle: Number(keys.has('ArrowUp')),
    brake: Number(keys.has('ArrowDown')),
    steering: 0.10 * (Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))),
  };
}

export function useSimulation(track: CircuitTrack, onStep?: (frame: VehicleSnapshot) => void) {
  const pose = useMemo(() => startingPose(track), [track]);
  const keys = useRef(new Set<string>());
  const running = useRef(false);
  const modelRequest = useRef(0);
  const driver = useRef<ReferenceDriver | null>(null);
  const race = useRef<RaceSession | null>(null);
  const exercise = useRef<JeddahExercise | null>(null);
  const environment = useRef<WeatherSession | null>(null);
  const [engine, setEngine] = useState<WasmEngine>();
  const [snapshot, setSnapshot] = useState<VehicleSnapshot>();
  const [reference, setReference] = useState<ReferenceTelemetry>();
  const [raceView, setRaceView] = useState<RaceView>();
  const [obstacle, setObstacle] = useState<VehicleSnapshot>();
  const [perception, setPerception] = useState<PerceptionReading>();
  const [history, setHistory] = useState<VehicleSnapshot[]>([]);
  const [error, setError] = useState<string>();
  const [mode, setMode] = useState<Mode>();
  const [playing, setPlaying] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [modelError, setModelError] = useState<string>();
  const [weatherSetup, setWeatherSetup] = useState(defaultWeather);
  const [weather, setWeather] = useState<WeatherSnapshot>();
  const [raceLaps, setRaceLaps] = useState(1);
  const [cornerPass, setCornerPass] = useState<CornerPass>();
  const cornerMonitors = useMemo(() => new Map<DriverCode | 'solo', CornerMonitor>(), [track]);

  function observeCorners(frame: VehicleSnapshot, code: DriverCode | 'solo') {
    if (track.id !== 'silverstone' || !track.focusSection) return;
    let monitor = cornerMonitors.get(code);
    if (!monitor) {
      monitor = new CornerMonitor(track, track.focusSection);
      cornerMonitors.set(code, monitor);
    }
    monitor.sample(frame);
  }

  useEffect(() => {
    let cancelled = false;
    let instance: WasmEngine | undefined;
    void WasmEngine.create(pose, track).then((created) => {
      if (cancelled) {
        created.dispose();
        return;
      }
      instance = created;
      const initial = created.snapshot();
      setHistory([initial]);
      setSnapshot(initial);
      setEngine(created);
    }).catch(() => {
      if (!cancelled) setError('Le moteur WebAssembly n’a pas pu démarrer.');
    });
    return () => {
      cancelled = true;
      modelRequest.current += 1;
      race.current?.dispose();
      race.current = null;
      exercise.current?.dispose();
      exercise.current = null;
      environment.current?.dispose();
      environment.current = null;
      instance?.dispose();
    };
  }, [pose, track]);

  function advance(engine: WasmEngine, mode: Mode, current: VehicleSnapshot, singleStep = false) {
    const pilot = driver.current;
    if (mode === 'exercise') {
      if (!exercise.current) throw new Error('L’exercice est indisponible.');
      exercise.current.step();
      const { frame, guide, parked, perception } = exercise.current.view;
      setReference(guide);
      setPerception(perception);
      setObstacle(parked);
      onStep?.(frame);
      record(frame);
      return frame;
    }
    if (mode === 'race') {
      if (!race.current) throw new Error('La course est indisponible.');
      race.current.step(environment.current);
      const { frame, guide } = race.current.focus;
      const view = race.current.view();
      setReference(guide);
      setRaceView(view);
      for (const entry of view.entries) {
        if (entry.finish === undefined && !entry.retired) observeCorners(entry.frame, entry.code);
      }
      if (frame.tick % HISTORY_INTERVAL === 0) setCornerPass(cornerMonitors.get(view.selected)?.snapshot());
      onStep?.(frame);
      record(frame);
      return frame;
    }
    let input: DriverInput;
    if (mode === 'reference' || mode === 'neural') {
      if (!pilot) throw new Error('Le pilote de référence est indisponible.');
      input = pilot.drive(current);
    } else {
      input = mode === 'manual' && singleStep ? current : controls(mode, current.tick, keys.current);
    }
    environment.current?.step([engine], [current]);
    engine.updateRoad(current);
    engine.step(input);
    const next = engine.snapshot();
    observeCorners(next, 'solo');
    if (next.tick % HISTORY_INTERVAL === 0) setCornerPass(cornerMonitors.get('solo')?.snapshot());
    onStep?.(next);
    if (pilot) {
      pilot.drive(next);
      setReference(pilot.telemetry);
    }
    record(next);
    return next;
  }

  function record(frame: VehicleSnapshot) {
    if (environment.current && frame.tick % HISTORY_INTERVAL === 0) setWeather(environment.current.snapshot());
    if (frame.tick % HISTORY_INTERVAL === 0) {
      setHistory((samples) => [...samples.slice(1 - HISTORY_LIMIT), frame]);
    }
  }

  useEffect(() => {
    if (!engine || !mode || !playing) return;
    const activeEngine = engine;
    const activeMode = mode;
    let pending = 0;
    let previous: number | undefined;
    let frameId: number;
    let current = activeEngine.snapshot();
    function frame(timestamp: number) {
      if (!running.current) return;
      pending += Math.min((timestamp - (previous ?? timestamp)) / 1000, 0.1);
      previous = timestamp;
      try {
        let dirty = false;
        while (pending >= STEP_SECONDS) {
          current = advance(activeEngine, activeMode, current);
          pending -= STEP_SECONDS;
          dirty = true;
          if ((activeMode === 'demo' && current.tick >= DEMO_TICKS) || driver.current?.telemetry.status === 'blocked'
            || race.current?.finished || exercise.current?.finished) {
            setSnapshot(current);
            running.current = false;
            setPlaying(false);
            return;
          }
        }
        if (dirty) setSnapshot(current);
        frameId = requestAnimationFrame(frame);
      } catch {
        running.current = false;
        setError('Le moteur a interrompu la simulation.');
        setPlaying(false);
      }
    }
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [engine, mode, playing, onStep]);

  function reset() {
    if (!engine) return false;
    modelRequest.current += 1;
    running.current = false;
    setPlaying(false);
    setLoadingModel(false);
    setModelError(undefined);
    try {
      environment.current?.dispose();
      environment.current = null;
      setWeather(undefined);
      engine.setWeather(null, 0);
      engine.reset(pose);
      race.current?.dispose();
      race.current = null;
      exercise.current?.dispose();
      exercise.current = null;
      setObstacle(undefined);
      setPerception(undefined);
      setRaceView(undefined);
      cornerMonitors.clear();
      setCornerPass(undefined);
      const initial = engine.snapshot();
      setHistory([initial]);
      setSnapshot(initial);
      driver.current = null;
      setReference(undefined);
      keys.current.clear();
      setError(undefined);
      setMode(undefined);
      return true;
    } catch {
      setError('Le moteur n’a pas pu être réinitialisé.');
      return false;
    }
  }

  function prepareWeather(engine: WasmEngine, session?: RaceSession) {
    if (weatherSetup.mode === 'reference') return true;
    let next: WeatherSession | undefined;
    try {
      next = new WeatherSession(track, engine, weatherSetup);
      if (session) session.prepareWeather(next);
      else next.prepare([engine]);
      setWeather(next.snapshot());
      environment.current = next;
      return true;
    } catch {
      next?.dispose();
      setError('Ce scénario météo n’a pas pu démarrer.');
      return false;
    }
  }

  function start(next: Exclude<SingleMode, 'neural'>): void;
  function start(next: 'neural', route: NeuralRoute): void;
  function start(next: SingleMode, route?: NeuralRoute) {
    if (!engine || !reset() || !prepareWeather(engine)) return;
    if (next === 'reference' || next === 'neural') {
      const pilot = new ReferenceDriver(track, route);
      driver.current = pilot;
      pilot.drive(engine.snapshot());
      setReference(pilot.telemetry);
    }
    setMode(next);
    running.current = true;
    setPlaying(true);
  }

  async function startExercise() {
    if (!engine || running.current || loadingModel || track.id !== 'jeddah') return false;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { JeddahExercise } = await import('./jeddahExercise');
      const session = await JeddahExercise.create(track);
      if (modelRequest.current !== request || !reset()) {
        session.dispose();
        return false;
      }
      exercise.current = session;
      const { frame, guide, parked, perception } = session.view;
      setMode('exercise');
      setSnapshot(frame);
      setReference(guide);
      setHistory([frame]);
      setObstacle(parked);
      setPerception(perception);
      running.current = true;
      setPlaying(true);
      return true;
    } catch {
      if (modelRequest.current === request) {
        setModelError('L’exercice de perception n’a pas pu démarrer.');
        setLoadingModel(false);
      }
      return false;
    }
  }

  async function startRace() {
    if (!engine || running.current || loadingModel) return;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { RaceSession } = await import('./raceSession');
      const session = await RaceSession.create(track, raceLaps);
      if (modelRequest.current !== request || !reset() || !prepareWeather(engine, session)) {
        session.dispose();
        return;
      }
      race.current = session;
      setMode('race');
      setRaceView(session.view());
      setSnapshot(session.focus.frame);
      setReference(session.focus.guide);
      setHistory([session.focus.frame]);
      running.current = true;
      setPlaying(true);
    } catch {
      if (modelRequest.current !== request) return;
      setModelError('La course requiert les quatre profils ONNX. Réessaie son chargement.');
      setLoadingModel(false);
    }
  }

  async function startNeural(code: DriverCode) {
    if (!engine || running.current || loadingModel) return;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { loadNeuralRoute } = await import('./neuralInference');
      const route = await loadNeuralRoute(track, code);
      if (modelRequest.current === request) start('neural', route);
    } catch {
      if (modelRequest.current !== request) return;
      setModelError('Modèle ONNX indisponible. Le pilote à règles reste accessible.');
      setLoadingModel(false);
    }
  }

  return {
    snapshot, history, reference, trackLength: track.length_m, ready: Boolean(engine), mode, playing, error, reset, start,
    loadingModel, modelError, startNeural, startRace, race: raceView, raceLaps, setRaceLaps,
    weather, weatherSetup, setWeatherSetup, cornerPass, startExercise, obstacle, perception,
    finished: mode === 'race' ? raceView?.finished === true : mode === 'exercise' ? exercise.current?.finished === true
      : mode === 'demo' && (snapshot?.tick ?? 0) >= DEMO_TICKS,
    selectDriver(code: DriverCode) {
      const session = race.current;
      if (!session) return;
      session.select(code);
      const { frame, guide } = session.focus;
      setSnapshot(frame);
      setReference(guide);
      setHistory([frame]);
      setRaceView(session.view());
      setCornerPass(cornerMonitors.get(code)?.snapshot());
    },
    pause() {
      keys.current.clear();
      running.current = false;
      setPlaying(false);
    },
    resume() {
      running.current = true;
      setPlaying(true);
    },
    advanceOne() {
      if (!engine || !mode || running.current || error || driver.current?.telemetry.status === 'blocked') return;
      try {
        const current = engine.snapshot();
        if (mode === 'demo' && current.tick >= DEMO_TICKS) return;
        setSnapshot(advance(engine, mode, current, true));
      } catch {
        setError('Le moteur a interrompu la simulation.');
      }
    },
    clearKeys() { keys.current.clear(); },
    key(code: string, down: boolean) {
      if (mode !== 'manual' || !playing || !arrows.has(code)) return false;
      if (down) keys.current.add(code);
      else keys.current.delete(code);
      return true;
    },
  };
}

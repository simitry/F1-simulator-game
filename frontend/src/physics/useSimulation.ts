import { manualControls } from './manualControls';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitSection, CircuitTrack } from '../circuitMap';
import type { DriverCode, NeuralRoute } from './neuralRoute';
import type { RaceCode } from './roster';
import { ManualPit, type PitVisual } from './pitService';
import { limitPitEntry, pitLaneFor } from './pitLane';
import { DEFAULT_DECISION_TICKS, indexAt, projectPosition, ReferenceDriver, startingPose, timingOrigin, wrap, type ReferenceTelemetry } from './referenceDriver';
import type { RaceSession, RaceView } from './raceSession';
import { RaceDirector } from './raceDirector';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSetup, VehicleSnapshot } from './wasmTypes';
import { WeatherSession } from './weatherSession';
import { defaultWeather, type WeatherSnapshot } from './weatherTypes';
import { CornerMonitor, type CornerPass } from './cornerMonitor';
import type { JeddahExercise, PerceptionReading } from './jeddahExercise';
import type { SandboxResult, SandboxSession } from './sandboxSession';
import type { SandboxSetup } from './sandboxConfig';
import { TelemetryRecorder, type RunSetup, type VehicleId } from './telemetryRecorder';
import { TimeTrial, trialRunup, type TrialView } from './timeTrial';
import { CornerPractice, type PracticeResult, type PracticeView } from './cornerPractice';
import { holdForStart, startingTime, startSignal } from './startingLights';
import type { QualifyingRow } from './qualifyingSession';

const STEP_SECONDS = 1 / 60;
const ACCELERATION_TICKS = 360;
const DEMO_TICKS = 600;
const HISTORY_INTERVAL = 6;
const HISTORY_LIMIT = 600;
const drivingKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyR', 'KeyD', 'KeyE']);
type Mode = 'demo' | 'manual' | 'trial' | 'practice' | 'reference' | 'neural' | 'race' | 'exercise' | 'sandbox';
type SingleMode = Exclude<Mode, 'race' | 'exercise' | 'sandbox' | 'practice'>;
type DirectMode = 'demo' | 'manual' | 'trial' | 'practice';
export type Qualification = { player?: RaceCode; rows: QualifyingRow[]; complete: boolean };
const defaultSetup: VehicleSetup = { wing: 1, brakeBias: 0.58 };
export type ReplayFrame = { frame: VehicleSnapshot; station: number; race?: RaceView; obstacle?: VehicleSnapshot; weather?: WeatherSnapshot;
  pit?: PitVisual };

function controls(track: CircuitTrack, station: number, mode: DirectMode, state: VehicleSnapshot, keys: Set<string>): DriverInput {
  if (mode === 'demo') {
    return state.tick < ACCELERATION_TICKS
      ? { throttle: 1, brake: 0, steering: 0 }
      : { throttle: 0, brake: 1, steering: 0 };
  }
  const pad = Array.from(navigator.getGamepads?.() ?? []).find((gamepad) => gamepad?.mapping === 'standard') ?? undefined;
  const drs = keys.has('KeyD') || pad?.buttons[2]?.pressed;
  const zones = track.geometry;
  return { ...manualControls(state, keys, pad), boost: keys.has('KeyE') || pad?.buttons[0]?.pressed,
    drs: drs && [0, 18, 40, 65, 95].every((ahead) =>
      Math.abs(zones.curvature_per_m[indexAt(zones.stations_m, wrap(station + ahead, track.length_m))]) < 0.0024) };
}

export function useSimulation(track: CircuitTrack, onStep?: (frame: VehicleSnapshot) => void, onCameraCut?: () => void) {
  const pose = useMemo(() => startingPose(track), [track]);
  const keys = useRef(new Set<string>());
  const running = useRef(false);
  const modelRequest = useRef(0);
  const driver = useRef<ReferenceDriver | null>(null);
  const trial = useRef<TimeTrial | null>(null);
  const practice = useRef<CornerPractice | null>(null);
  const practiceKey = useRef('');
  const previousPractice = useRef(new Map<string, PracticeResult>());
  const replay = useRef<ReplayFrame[]>([]);
  const incidentReplay = useRef<ReplayFrame[]>([]);
  const lastIncident = useRef(-Infinity);
  const lastOvertakes = useRef(0);
  const latestRace = useRef<RaceView | undefined>(undefined);
  const race = useRef<RaceSession | null>(null);
  const tvDirector = useRef<RaceDirector | undefined>(undefined);
  const manualPit = useRef<ManualPit | undefined>(undefined);
  const manualChrono = useRef<ReferenceDriver | undefined>(undefined);
  const qualifyingRun = useRef<AbortController | null>(null);
  const exercise = useRef<JeddahExercise | null>(null);
  const laboratory = useRef<SandboxSession | null>(null);
  const environment = useRef<WeatherSession | null>(null);
  const [engine, setEngine] = useState<WasmEngine>();
  const [snapshot, setSnapshot] = useState<VehicleSnapshot>();
  const [trialView, setTrialView] = useState<TrialView>();
  const [practiceView, setPracticeView] = useState<PracticeView>();
  const [vehicleSetup, setVehicleSetup] = useState(defaultSetup);
  const [reference, setReference] = useState<ReferenceTelemetry>();
  const [raceView, setRaceView] = useState<RaceView>();
  const [qualification, setQualification] = useState<Qualification>();
  const [obstacle, setObstacle] = useState<VehicleSnapshot>();
  const [perception, setPerception] = useState<PerceptionReading>();
  const [history, setHistory] = useState<VehicleSnapshot[]>([]);
  const [error, setError] = useState<string>();
  const [mode, setMode] = useState<Mode>();
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [headless, setHeadless] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [modelError, setModelError] = useState<string>();
  const [weatherSetup, setWeatherSetup] = useState(defaultWeather);
  const [weather, setWeather] = useState<WeatherSnapshot>();
  const [raceLaps, setRaceLaps] = useState(1);
  const [raceDriver, setRaceDriver] = useState<RaceCode>('VER');
  const [cornerPass, setCornerPass] = useState<CornerPass>();
  const [sandboxResult, setSandboxResult] = useState<SandboxResult>();
  const cornerMonitors = useMemo(() => new Map<RaceCode | 'solo', CornerMonitor>(), [track]);
  const recorder = useMemo(() => new TelemetryRecorder(), [track]);
  const [traceVersion, setTraceVersion] = useState(0);
  const stationHint = useRef((track.start_line ?? track.control_line).s_m);
  const observedWeather = useRef<WeatherSnapshot | undefined>(undefined);
  const latestFrame = useRef<VehicleSnapshot | undefined>(undefined);
  const weatherForTrace = () => laboratory.current?.weather ?? environment.current;
  const manualGreen = startingTime(track.length_m);

  function observeCorners(frame: VehicleSnapshot, code: RaceCode | 'solo', station?: number) {
    if (track.id !== 'silverstone' || !track.focusSection) return;
    let monitor = cornerMonitors.get(code);
    if (!monitor) {
      monitor = new CornerMonitor(track, track.focusSection, station);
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
      latestFrame.current = initial;
      setHistory([initial]);
      setSnapshot(initial);
      setEngine(created);
    }).catch(() => {
      if (!cancelled) setError('Le moteur WebAssembly n’a pas pu démarrer.');
    });
    return () => {
      cancelled = true;
      modelRequest.current += 1;
      qualifyingRun.current?.abort();
      race.current?.dispose();
      race.current = null;
      exercise.current?.dispose();
      exercise.current = null;
      laboratory.current?.dispose();
      laboratory.current = null;
      environment.current?.dispose();
      environment.current = null;
      instance?.dispose();
    };
  }, [pose, track]);

  function capture(frame: VehicleSnapshot, vehicle: VehicleId, guide?: ReferenceTelemetry, station?: number) {
    const projected = station ?? guide?.station ?? projectPosition(track, frame.x, frame.y, stationHint.current).station;
    stationHint.current = projected;
    recorder.sample(vehicle, frame, projected, observedWeather.current, guide);
  }

  function recordTrace(frame: VehicleSnapshot, final = false, silent = false) {
    if (!final && frame.tick % HISTORY_INTERVAL !== 0) return;
    const conditions = weatherForTrace()?.snapshot();
    observedWeather.current = conditions;
    const group = laboratory.current?.race ?? race.current;
    const test = laboratory.current?.obstacle ?? exercise.current?.view;
    if (group) {
      for (const entry of group.view().entries) {
        recorder.sample(entry.code, entry.frame, entry.guide.station, conditions, entry.guide, entry);
      }
    } else if (test) {
      capture(test.frame, 'solo', test.guide);
      capture(test.parked, 'obstacle', undefined, laboratory.current?.setup.obstacle ?? 542);
    } else {
      capture(frame, driver.current?.telemetry.neural?.inference.driver ?? 'solo', driver.current?.telemetry, laboratory.current?.station);
    }
    if (final || (!silent && frame.tick % 30 === 0)) setTraceVersion((version) => version + 1);
  }

  function beginTrace(meta: RunSetup, frame: VehicleSnapshot) {
    recorder.begin(meta);
    recordTrace(frame, true);
    latestFrame.current = frame;
  }

  function raceUpdate(session: RaceSession, publish = true) {
    let view = session.view();
    const shot = view.entries.length === 20 && !view.player ? tvDirector.current?.update(view) : undefined;
    if (shot) {
      if (shot.code !== view.selected) {
        onCameraCut?.();
        session.select(shot.code);
        view = session.view();
        setHistory([]);
      }
      view.tvShot = shot;
    }
    const { frame, guide } = session.focus;
    latestRace.current = view;
    for (const entry of view.entries) {
      if (entry.finish === undefined && !entry.retired) observeCorners(entry.frame, entry.code, entry.guide.station);
    }
    if (publish) {
      setReference(guide);
      setRaceView(view);
      if (frame.tick % HISTORY_INTERVAL === 0 || session.finished) setCornerPass(cornerMonitors.get(view.selected)?.snapshot());
    }
    return frame;
  }

  function showSandbox(session: SandboxSession) {
    const frame = session.race ? raceUpdate(session.race) : session.frame;
    if (session.obstacle) {
      setReference(session.obstacle.guide);
      setPerception(session.obstacle.perception);
      setObstacle(session.obstacle.parked);
    }
    setSandboxResult(session.result);
    return frame;
  }

  function advance(engine: WasmEngine, mode: Mode, current: VehicleSnapshot, singleStep = false) {
    const pilot = driver.current;
    if (mode === 'sandbox') {
      const session = laboratory.current;
      if (!session) throw new Error('Le sandbox est indisponible.');
      session.step();
      const frame = showSandbox(session);
      onStep?.(frame);
      record(frame);
      return frame;
    }
    if (mode === 'exercise' || (mode === 'manual' && exercise.current)) {
      if (!exercise.current) throw new Error('L’exercice est indisponible.');
      if (mode === 'manual') exercise.current.stepCars(singleStep ? current : controls(track, stationHint.current, mode, current, keys.current));
      else exercise.current.step();
      const { frame, guide, parked, perception } = exercise.current.view;
      if (mode === 'exercise') {
        setReference(guide);
        setPerception(perception);
      }
      setObstacle(parked);
      onStep?.(frame);
      record(frame);
      return frame;
    }
    if (mode === 'race') {
      if (!race.current) throw new Error('La course est indisponible.');
      const player = race.current.playerFrame;
      const station = player && race.current.playerStation;
      const input = player && station !== undefined ? singleStep ? player : controls(track, station, 'manual', player, keys.current) : undefined;
      race.current.step(environment.current, input);
      const frame = raceUpdate(race.current);
      onStep?.(frame);
      record(frame);
      return frame;
    }
    let input: DriverInput;
    if (mode === 'reference' || mode === 'neural') {
      if (!pilot) throw new Error('Le pilote de référence est indisponible.');
      input = pilot.drive(current);
    } else {
      input = mode !== 'demo' && singleStep ? current : controls(track, stationHint.current, mode, current, keys.current);
    }
    if (mode === 'manual' && current.time < manualGreen) input = holdForStart;
    else if (mode === 'manual') {
      if (!manualPit.current) {
        const lane = pitLaneFor(track);
        const entry = lane.keyboardEntry(current);
        if (entry?.takeover) manualPit.current = ManualPit.capture(lane, entry.location, raceDriver, engine);
        else if (entry) input = limitPitEntry(current, input);
      }
      if (manualPit.current) {
        const automatic = manualPit.current.command(current, engine);
        if (automatic) input = automatic;
        if (manualPit.current.complete) {
          engine.loadTrack(track.geometry);
          manualPit.current = undefined;
        }
      }
    }
    const pitStation = manualPit.current?.station;
    environment.current?.step([engine], [current], [pitStation]);
    engine.updateRoad(current, pitStation);
    engine.step(input);
    const next = engine.snapshot();
    if (mode === 'manual' && manualChrono.current && current.time >= manualGreen) {
      if (pitStation === undefined) manualChrono.current.observeManual(next);
      else manualChrono.current.observePit(next, pitStation, [next.x, next.y], [next.x, next.y], Math.max(0, next.forward));
    }
    if (mode === 'trial' && trial.current) {
      trial.current.observe(next);
      setTrialView(trial.current.view());
    }
    if (practice.current && mode === 'practice') {
      const view = practice.current.observe(next);
      if (view.result) previousPractice.current.set(practiceKey.current, view.result);
      setPracticeView(view);
    }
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
    latestFrame.current = frame;
    recordTrace(frame);
    const focusedRace = latestRace.current;
    const involved = focusedRace?.entries.find((entry) => entry.frame.contact);
    const contact = (frame.contact || involved) && frame.tick - lastIncident.current > 80;
    if (contact || frame.tick % HISTORY_INTERVAL === 0) {
      const view = focusedRace;
      const parked = laboratory.current?.obstacle?.parked ?? exercise.current?.view.parked;
      const pass = (view?.overtakes ?? 0) > lastOvertakes.current;
      if (contact) lastIncident.current = frame.tick;
      if (view) lastOvertakes.current = view.overtakes;
      const station = view?.entries.find(({ code }) => code === view.selected)?.guide.station
        ?? projectPosition(track, frame.x, frame.y, stationHint.current).station;
      replay.current.push({ frame, station, race: view, obstacle: parked, weather: observedWeather.current, pit: manualPit.current?.view(frame) });
      while (replay.current[0].frame.tick < frame.tick - 15 * 60) replay.current.shift();
      if (contact || pass) {
        const participant = involved?.code;
        incidentReplay.current = replay.current.map((entry) => {
          const vehicle = participant && entry.race?.entries.find(({ code }) => code === participant);
          return vehicle && entry.race && participant ? { ...entry, frame: vehicle.frame, station: vehicle.guide.station,
            race: { ...entry.race, selected: participant } } : entry;
        });
      }
    }
    if (frame.tick % HISTORY_INTERVAL === 0) {
      if (observedWeather.current) setWeather(observedWeather.current);
      setHistory((samples) => [...samples.slice(1 - HISTORY_LIMIT), frame]);
    }
  }

  function halted(mode: Mode, frame: VehicleSnapshot) {
    return (mode === 'demo' && frame.tick >= DEMO_TICKS) || driver.current?.telemetry.status === 'blocked'
      || race.current?.finished || exercise.current?.finished || laboratory.current?.finished
      || (mode === 'practice' && Boolean(practice.current?.view().result));
  }

  useEffect(() => {
    if (!engine || !mode || !playing) return;
    if (headless && mode === 'sandbox') {
      const session = laboratory.current;
      if (!session) return;
      const active = session;
      let timer: number;
      function runBatch() {
        if (!running.current) return;
        try {
          const end = performance.now() + 12;
          do {
            active.step();
            if (track.id === 'silverstone' && active.race) raceUpdate(active.race, false);
            latestFrame.current = active.frame;
            recordTrace(active.frame, false, true);
          } while (!active.finished && performance.now() < end);
          if (active.finished) {
            const final = showSandbox(active);
            recordTrace(final, true);
            setWeather(observedWeather.current);
            setHistory([final]);
            setSnapshot(final);
            running.current = false;
            setPlaying(false);
            return;
          }
          timer = window.setTimeout(runBatch, 0);
        } catch {
          running.current = false;
          setError('Le moteur a interrompu le calcul du scénario.');
          setPlaying(false);
        }
      }
      timer = window.setTimeout(runBatch, 0);
      return () => window.clearTimeout(timer);
    }
    const activeEngine = engine;
    const activeMode = mode;
    let pending = 0;
    let previous: number | undefined;
    let frameId: number;
    let current = latestFrame.current ?? activeEngine.snapshot();
    function frame(timestamp: number) {
      if (!running.current) return;
      pending += Math.min((timestamp - (previous ?? timestamp)) / 1000, 0.1) * rate;
      previous = timestamp;
      try {
        let dirty = false;
        while (pending >= STEP_SECONDS) {
          current = advance(activeEngine, activeMode, current);
          pending -= STEP_SECONDS;
          dirty = true;
          if (halted(activeMode, current)) {
            recordTrace(current, true);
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
  }, [engine, mode, playing, onStep, onCameraCut, rate, headless]);

  function reset() {
    if (!engine) return false;
    modelRequest.current += 1;
    qualifyingRun.current?.abort();
    qualifyingRun.current = null;
    setQualification(undefined);
    running.current = false;
    setPlaying(false);
    setHeadless(false);
    setLoadingModel(false);
    setModelError(undefined);
    try {
      if (mode && latestFrame.current) recordTrace(latestFrame.current, true);
      recorder.seal();
      setTraceVersion((version) => version + 1);
      observedWeather.current = undefined;
      stationHint.current = (track.start_line ?? track.control_line).s_m;
      environment.current?.dispose();
      environment.current = null;
      setWeather(undefined);
      engine.setWeather(null, 0);
      if (manualPit.current) engine.loadTrack(track.geometry);
      manualPit.current = undefined;
      manualChrono.current = undefined;
      engine.reset(pose);
      race.current?.dispose();
      race.current = null;
      if (tvDirector.current) tvDirector.current = new RaceDirector();
      exercise.current?.dispose();
      exercise.current = null;
      laboratory.current?.dispose();
      laboratory.current = null;
      setSandboxResult(undefined);
      setObstacle(undefined);
      setPerception(undefined);
      setRaceView(undefined);
      cornerMonitors.clear();
      setCornerPass(undefined);
      const initial = engine.snapshot();
      latestFrame.current = initial;
      setHistory([initial]);
      setSnapshot(initial);
      driver.current = null;
      trial.current = null;
      setTrialView(undefined);
      practice.current = null;
      setPracticeView(undefined);
      replay.current = [];
      incidentReplay.current = [];
      lastIncident.current = -Infinity;
      lastOvertakes.current = 0;
      latestRace.current = undefined;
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

  function prepareWeather(engine: WasmEngine, session?: RaceSession, station?: number, preset = weatherSetup) {
    if (preset.mode === 'reference') return true;
    let next: WeatherSession | undefined;
    try {
      next = new WeatherSession(track, engine, preset);
      if (session) session.prepareWeather(next);
      else next.prepare([engine], station === undefined ? undefined : [station]);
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
    if (!engine || !reset()) return;
    const tuning = next === 'manual' || next === 'trial' ? vehicleSetup : defaultSetup;
    engine.setSetup(tuning);
    const station = next === 'trial' ? wrap(timingOrigin(track) - trialRunup, track.length_m) : undefined;
    if (station !== undefined) {
      engine.reset(TimeTrial.pose(track), station);
      stationHint.current = station;
    }
    if (!prepareWeather(engine, undefined, station)) return;
    if (next === 'manual') {
      manualChrono.current = new ReferenceDriver(track, undefined, 0, 1);
      manualChrono.current.setTimingStart(manualGreen);
    }
    if (next === 'trial') {
      const initial = engine.snapshot();
      trial.current = new TimeTrial(track, initial, weatherSetup, tuning);
      setTrialView(trial.current.view());
      setSnapshot(initial);
      setHistory([initial]);
    }
    if (next === 'reference' || next === 'neural') {
      const pilot = new ReferenceDriver(track, route);
      driver.current = pilot;
      pilot.drive(engine.snapshot());
      setReference(pilot.telemetry);
    }
    setMode(next);
    beginTrace({ mode: next, weather: weatherSetup, vehicleSetup: tuning,
      startTime: next === 'manual' ? manualGreen : undefined, driver: next === 'manual' ? raceDriver : undefined }, engine.snapshot());
    running.current = true;
    setPlaying(true);
  }

  function startPractice(section: CircuitSection) {
    if (!engine || !reset()) return;
    practiceKey.current = JSON.stringify([section.start_m, section.end_m, weatherSetup, vehicleSetup]);
    const session = new CornerPractice(track, section, previousPractice.current.get(practiceKey.current));
    engine.reset(session.pose, session.start);
    engine.setSetup(vehicleSetup);
    stationHint.current = session.start;
    if (!prepareWeather(engine, undefined, session.start)) return;
    const initial = engine.snapshot();
    practice.current = session;
    setPracticeView(session.view());
    setMode('practice');
    setSnapshot(initial);
    setHistory([initial]);
    beginTrace({ mode: 'practice', weather: weatherSetup, vehicleSetup }, initial);
    running.current = true;
    setPlaying(true);
  }

  async function startExercise(manual = false) {
    if (!engine || running.current || loadingModel || track.id !== 'jeddah') return false;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { JeddahExercise } = await import('./jeddahExercise');
      const session = await JeddahExercise.create(track, undefined, manual);
      if (modelRequest.current !== request || !reset()) {
        session.dispose();
        return false;
      }
      exercise.current = session;
      const { frame, guide, parked, perception } = session.view;
      const next = manual ? 'manual' : 'exercise';
      setMode(next);
      setSnapshot(frame);
      if (!manual) {
        setReference(guide);
        setPerception(perception);
      }
      setHistory([frame]);
      setObstacle(parked);
      beginTrace({ mode: next }, frame);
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

  async function startSandbox(setup: SandboxSetup, withoutAnimation = false) {
    if (!engine || running.current || loadingModel) return false;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { SandboxSession } = await import('./sandboxSession');
      const session = await SandboxSession.create(track, setup, engine);
      if (modelRequest.current !== request || !reset()) {
        session.dispose();
        return false;
      }
      laboratory.current = session;
      setMode('sandbox');
      setHeadless(withoutAnimation);
      setSnapshot(session.frame);
      setHistory([session.frame]);
      setRaceView(session.race?.view());
      setReference(session.guide);
      setObstacle(session.obstacle?.parked);
      setPerception(session.obstacle?.perception);
      setSandboxResult(session.result);
      setWeather(session.weather.snapshot());
      beginTrace({ mode: 'sandbox', scenario: session.setup, laps: setup.circuit === 'spa' ? 2 : undefined }, session.frame);
      running.current = true;
      setPlaying(true);
      return true;
    } catch {
      if (modelRequest.current === request) {
        setModelError('Ce scénario n’a pas pu démarrer. Vérifie ses réglages et le chargement des profils.');
        setLoadingModel(false);
      }
      return false;
    }
  }

  function cancelQualifying() {
    modelRequest.current += 1;
    qualifyingRun.current?.abort();
    qualifyingRun.current = null;
    setLoadingModel(false);
    setQualification(undefined);
  }

  async function prepareQualifying(player?: RaceCode) {
    if (!engine || running.current || loadingModel || qualifyingRun.current || !reset()) return;
    const request = new AbortController();
    qualifyingRun.current = request;
    setLoadingModel(true);
    setQualification({ player, rows: [], complete: false });
    const preset = weatherSetup.mode === 'reference' ? { ...weatherSetup, mode: 'dry' as const } : weatherSetup;
    let rows: QualifyingRow[] = [];
    try {
      const { qualify } = await import('./qualifyingSession');
      await qualify(track, preset, request.signal, (results) => {
        rows = results;
        setQualification({ player, rows, complete: false });
      }, player ? { code: player, setup: vehicleSetup } : undefined);
      if (!request.signal.aborted) setQualification({ player, rows, complete: true });
    } catch {
      if (!request.signal.aborted) {
        setQualification(undefined);
        setModelError('La qualification n’a pas pu se terminer.');
      }
    } finally {
      if (qualifyingRun.current === request && !request.signal.aborted) {
        qualifyingRun.current = null;
        setLoadingModel(false);
      }
    }
  }

  async function startRace(player?: RaceCode, completeGrid = true, grid?: readonly RaceCode[]) {
    if (!engine || running.current || loadingModel) return;
    const request = ++modelRequest.current;
    setLoadingModel(true);
    setModelError(undefined);
    try {
      const { RaceSession } = await import('./raceSession');
      const strategySeed = Math.floor(Math.random() * 2 ** 32);
      const session = await RaceSession.create(track, raceLaps, undefined,
        player ? { code: player, setup: vehicleSetup } : undefined, completeGrid, strategySeed, grid);
      const preset = weatherSetup.mode === 'reference' ? { ...weatherSetup, mode: 'dry' as const } : weatherSetup;
      if (modelRequest.current !== request || !reset() || !prepareWeather(engine, session, undefined, preset)) {
        session.dispose();
        return;
      }
      session.setAutoStrategy(preset.tyreSelection !== 'manual');
      race.current = session;
      setMode('race');
      setRaceView(session.view());
      setSnapshot(session.focus.frame);
      setReference(session.focus.guide);
      setHistory([session.focus.frame]);
      beginTrace({ mode: player ? 'player-race' : 'race', weather: preset, laps: raceLaps, strategySeed,
        vehicleSetup: player ? vehicleSetup : undefined, startTime: startingTime(track.length_m), driver: player,
        startingGrid: session.view().grid }, session.focus.frame);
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
    station: snapshot ? projectPosition(track, snapshot.x, snapshot.y, trialView?.station ?? reference?.station ?? stationHint.current).station
      : timingOrigin(track),
    loadingModel, modelError, startNeural, startRace, qualification, prepareQualifying, cancelQualifying, race: raceView, raceLaps, setRaceLaps,
    weather, weatherSetup, setWeatherSetup, cornerPass, startExercise, obstacle, perception,
    raceDriver, setRaceDriver,
    manualPit: snapshot && manualPit.current?.view(snapshot),
    manualStart: snapshot && manualChrono.current ? startSignal(snapshot.time, manualGreen) : undefined,
    manualClock: snapshot && manualChrono.current ? { session: Math.max(0, snapshot.time - manualGreen),
      lap: Math.max(0, snapshot.time - manualChrono.current.completedTime),
      count: manualChrono.current.telemetry.laps + 1, last: manualChrono.current.telemetry.lastLap } : undefined,
    vehicleSetup, setVehicleSetup, startPractice, practice: practiceView,
    requestService(compound: number, repair: boolean) {
      if (!race.current) return;
      race.current.requestService(compound, repair);
      setRaceView(race.current.view());
    },
    setPitLimiter(on: boolean) {
      race.current?.setPitLimiter(on);
      if (race.current) setRaceView(race.current.view());
    },
    setAutoStrategy(on: boolean) {
      race.current?.setAutoStrategy(on);
      if (race.current) setRaceView(race.current.view());
    },
    hasReplay: replay.current.length > 0, hasIncidentReplay: incidentReplay.current.length > 0,
    readReplay(incident: boolean) { return (incident ? incidentReplay.current : replay.current).slice(); },
    setTvDirection(enabled: boolean) {
      if (enabled) tvDirector.current ??= new RaceDirector();
      else tvDirector.current = undefined;
    },
    rate, setRate, startSandbox, sandboxResult, recorder, traceVersion, headless, trial: trialView,
    finished: mode === 'race' ? raceView?.finished === true : mode === 'exercise' ? exercise.current?.finished === true
      : mode === 'sandbox' ? Boolean(sandboxResult && sandboxResult.status !== 'running')
        : mode === 'practice' ? Boolean(practiceView?.result)
        : mode === 'demo' && (snapshot?.tick ?? 0) >= DEMO_TICKS,
    selectDriver(code: RaceCode) {
      const session = laboratory.current?.race ?? race.current;
      if (!session) return;
      session.select(code);
      const { frame, guide } = session.focus;
      setSnapshot(frame);
      latestFrame.current = frame;
      setReference(guide);
      setHistory([frame]);
      setRaceView(session.view());
      setCornerPass(cornerMonitors.get(code)?.snapshot());
    },
    pause() {
      keys.current.clear();
      running.current = false;
      setPlaying(false);
      if (headless && laboratory.current) {
        const frame = showSandbox(laboratory.current);
        setHistory([frame]);
        setSnapshot(frame);
        setWeather(laboratory.current.weather.snapshot());
      }
      if (latestFrame.current) recordTrace(latestFrame.current, true);
    },
    resume() {
      running.current = true;
      setPlaying(true);
    },
    advancePaused(amount: 'tick' | 'second' | 'decision') {
      if (!engine || !mode || running.current || error || driver.current?.telemetry.status === 'blocked') return;
      try {
        let current = latestFrame.current ?? engine.snapshot();
        const interval = laboratory.current ? 60 / laboratory.current.setup.decisionHz : DEFAULT_DECISION_TICKS;
        const remainder = current.tick % interval;
        const steps = amount === 'second' ? 60 : amount === 'decision' ? interval - remainder + Number(remainder !== 0) : 1;
        for (let i = 0; i < steps && !halted(mode, current); i++) current = advance(engine, mode, current, true);
        recordTrace(current, true);
        setSnapshot(current);
      } catch {
        setError('Le moteur a interrompu la simulation.');
      }
    },
    clearKeys() { keys.current.clear(); },
    key(code: string, down: boolean) {
      if (code === 'KeyP' && raceView?.player && playing) {
        if (down && !keys.current.has(code)) {
          keys.current.add(code);
          race.current?.setPitLimiter(!raceView.pitLimiter);
        } else if (!down) keys.current.delete(code);
        return true;
      }
      if ((mode !== 'manual' && mode !== 'trial' && mode !== 'practice' && !raceView?.player) || !playing || !drivingKeys.has(code)) return false;
      if (down) keys.current.add(code);
      else keys.current.delete(code);
      return true;
    },
  };
}

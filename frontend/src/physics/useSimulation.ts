import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { ReferenceDriver, startingPose, type ReferenceTelemetry } from './referenceDriver';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehicleSnapshot } from './wasmTypes';

const STEP_SECONDS = 1 / 60;
const ACCELERATION_TICKS = 360;
const DEMO_TICKS = 600;
const HISTORY_INTERVAL = 6;
const HISTORY_LIMIT = 600;
const arrows = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
type Mode = 'demo' | 'manual' | 'reference';

function controls(mode: Exclude<Mode, 'reference'>, tick: number, keys: Set<string>): DriverInput {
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

export function useSimulation(track: CircuitTrack) {
  const pose = useMemo(() => startingPose(track), [track]);
  const keys = useRef(new Set<string>());
  const running = useRef(false);
  const driver = useRef<ReferenceDriver | null>(null);
  const [engine, setEngine] = useState<WasmEngine>();
  const [snapshot, setSnapshot] = useState<VehicleSnapshot>();
  const [reference, setReference] = useState<ReferenceTelemetry>();
  const [history, setHistory] = useState<VehicleSnapshot[]>([]);
  const [error, setError] = useState<string>();
  const [mode, setMode] = useState<Mode>();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let instance: WasmEngine | undefined;
    void WasmEngine.create(pose, track.geometry).then((created) => {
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
      instance?.dispose();
    };
  }, [pose, track.geometry]);

  function advance(engine: WasmEngine, mode: Mode, current: VehicleSnapshot, singleStep = false) {
    const pilot = driver.current;
    let input: DriverInput;
    if (mode === 'reference') {
      if (!pilot) throw new Error('Le pilote de référence est indisponible.');
      input = pilot.drive(current);
    } else {
      input = mode === 'manual' && singleStep ? current : controls(mode, current.tick, keys.current);
    }
    engine.step(input);
    const next = engine.snapshot();
    if (mode === 'reference' && pilot) {
      pilot.drive(next);
      setReference(pilot.telemetry);
    }
    if (next.tick % HISTORY_INTERVAL === 0) {
      setHistory((samples) => [...samples.slice(1 - HISTORY_LIMIT), next]);
    }
    return next;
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
          if ((activeMode === 'demo' && current.tick >= DEMO_TICKS) || driver.current?.telemetry.status === 'blocked') {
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
  }, [engine, mode, playing]);

  function reset() {
    if (!engine) return false;
    running.current = false;
    setPlaying(false);
    try {
      engine.reset(pose);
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

  function start(next: Mode) {
    if (!reset()) return;
    if (next === 'reference') {
      const pilot = new ReferenceDriver(track);
      driver.current = pilot;
      setReference(pilot.telemetry);
    }
    setMode(next);
    running.current = true;
    setPlaying(true);
  }

  return {
    snapshot, history, reference, trackLength: track.length_m, ready: Boolean(engine), mode, playing, error, reset, start,
    finished: mode === 'demo' && (snapshot?.tick ?? 0) >= DEMO_TICKS,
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

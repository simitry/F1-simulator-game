import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { WasmEngine } from './wasmEngine';
import type { DriverInput, VehiclePose, VehicleSnapshot } from './wasmTypes';

const STEP_SECONDS = 1 / 60;
const ACCELERATION_TICKS = 360;
const DEMO_TICKS = 600;
const HISTORY_INTERVAL = 6;
const HISTORY_LIMIT = 600;
const arrows = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
type Mode = 'demo' | 'manual';

function initialPose(track: CircuitTrack): VehiclePose {
  const { centerline, stations_m: stations } = track.geometry;
  const length = track.length_m;
  function sample(distance: number) {
    const station = distance % length;
    const after = stations.findIndex((value) => value > station);
    const left = centerline[after - 1];
    const right = centerline[after];
    const fraction = (station - stations[after - 1]) / (stations[after] - stations[after - 1]);
    return [left[0] + (right[0] - left[0]) * fraction, left[1] + (right[1] - left[1]) * fraction];
  }
  const station = (track.start_line ?? track.control_line).s_m;
  const [x, y] = sample(station);
  const [aheadX, aheadY] = sample(station + 100);
  return { x, y, heading: Math.atan2(aheadY - y, aheadX - x) };
}

function controls(mode: Mode, tick: number, keys: Set<string>): DriverInput {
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
  const pose = useMemo(() => initialPose(track), [track]);
  const keys = useRef(new Set<string>());
  const running = useRef(false);
  const [engine, setEngine] = useState<WasmEngine>();
  const [snapshot, setSnapshot] = useState<VehicleSnapshot>();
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

  function advance(engine: WasmEngine, input: DriverInput) {
    engine.step(input);
    const next = engine.snapshot();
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
          current = advance(activeEngine, controls(activeMode, current.tick, keys.current));
          pending -= STEP_SECONDS;
          dirty = true;
          if (activeMode === 'demo' && current.tick >= DEMO_TICKS) {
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
    setMode(next);
    running.current = true;
    setPlaying(true);
  }

  return {
    snapshot, history, ready: Boolean(engine), mode, playing, error, reset, start,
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
      if (!engine || !mode || running.current || error) return;
      try {
        const current = engine.snapshot();
        if (mode === 'demo' && current.tick >= DEMO_TICKS) return;
        const input = mode === 'demo' ? controls(mode, current.tick, keys.current) : current;
        setSnapshot(advance(engine, input));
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

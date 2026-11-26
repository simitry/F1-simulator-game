import { useCallback, useEffect, useRef, useState } from 'react';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { CircuitCamera } from '../scene/cameraViews';
import { initialAudioSettings, type SoundEvent } from './acoustics';
import { RacingSound } from './RacingSound';

export type AudioActivity = { last?: SoundEvent; shifts: number; impacts: number };
const emptyActivity: AudioActivity = { shifts: 0, impacts: 0 };

export function useRaceAudio() {
  const session = useRef<{ context: AudioContext; sound: RacingSound }>(null);
  const request = useRef(0);
  const enabled = useRef(false);
  const suspendTimer = useRef<number>(undefined);
  const tick = useRef(0);
  const [status, setStatus] = useState<'off' | 'starting' | 'on' | 'unavailable'>('off');
  const [settings, setSettings] = useState(initialAudioSettings);
  const [activity, setActivity] = useState(emptyActivity);

  const dispose = useCallback(() => {
    const current = session.current;
    session.current = null;
    enabled.current = false;
    clearTimeout(suspendTimer.current);
    if (current) {
      try { current.sound.dispose(); } catch { /* Le navigateur peut avoir déjà arrêté le graphe. */ }
      void current.context.close().catch(() => {});
    }
  }, []);

  useEffect(() => () => {
    request.current++;
    dispose();
  }, [dispose]);

  const unavailable = useCallback(() => {
    dispose();
    setStatus('unavailable');
  }, [dispose]);

  function toggle() {
    const started = ++request.current;
    clearTimeout(suspendTimer.current);
    if (status === 'on' || status === 'starting') {
      enabled.current = false;
      setStatus('off');
      const current = session.current;
      if (!current) return;
      try {
        current.sound.silence();
      } catch {
        dispose();
        return;
      }
      suspendTimer.current = window.setTimeout(() => {
        if (session.current === current && !enabled.current) void current.context.suspend().catch(() => {});
      }, 120);
      return;
    }
    setStatus('starting');
    try {
      if (!session.current) {
        const context = new AudioContext();
        try {
          session.current = { context, sound: new RacingSound(context) };
        } catch (error) {
          void context.close().catch(() => {});
          throw error;
        }
      }
      const current = session.current;
      void current.context.resume().then(() => {
        if (request.current !== started) return;
        if (current.context.state !== 'running') {
          unavailable();
          return;
        }
        enabled.current = true;
        setStatus('on');
      }).catch(() => {
        if (request.current === started) unavailable();
      });
    } catch {
      unavailable();
    }
  }

  const reset = useCallback(() => {
    tick.current = 0;
    try {
      session.current?.sound.silence();
    } catch {
      unavailable();
    }
    setActivity(emptyActivity);
  }, [unavailable]);

  const sync = useCallback((frame: VehicleSnapshot | undefined, playing: boolean, camera: CircuitCamera) => {
    if (frame && frame.tick < tick.current) reset();
    tick.current = frame?.tick ?? 0;
    try {
      session.current?.sound.update(frame, enabled.current && playing, camera, settings);
    } catch {
      unavailable();
    }
  }, [reset, settings, unavailable]);

  const observe = useCallback((frame: VehicleSnapshot) => {
    if (!enabled.current || !session.current) return;
    try {
      const events = session.current.sound.observe(frame);
      if (!events.length) return;
      const impacts = events.filter((event) => event.kind === 'impact').length;
      setActivity((old) => ({
        last: events[events.length - 1],
        shifts: old.shifts + events.length - impacts,
        impacts: old.impacts + impacts,
      }));
    } catch {
      unavailable();
    }
  }, [unavailable]);

  return { status, settings, setSettings, activity, toggle, reset, sync, observe };
}

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { CircuitTrack, MapView } from '../circuitMap';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { RaceView } from '../physics/raceSession';
import type { WeatherSnapshot } from '../physics/weatherTypes';
import type { GraphicsQuality, SceneCamera } from './cameraViews';
import type { createTrackScene } from './trackScene';
import { estimatedTransmission } from './vehiclePresentation';

const cameraLabels: Record<SceneCamera, string> = {
  cockpit: 'Vue du cockpit',
  chase: 'Vue de poursuite',
  aerial: 'Vue aérienne',
};

const rpmFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

function SceneHud({ vehicle, cockpit }: { vehicle: VehicleSnapshot; cockpit: boolean }) {
  const speed = Math.round(Math.hypot(vehicle.forward, vehicle.lateral) * 3.6);
  const { gear, rpm } = estimatedTransmission(vehicle.forward, vehicle.throttle);
  return (
    <div className="scene-hud" aria-label="Télémétrie de la monoplace">
      <div className="scene-speed"><strong>{speed}</strong> <span>km/h</span></div>
      {cockpit && (
        <>
          <dl className="scene-transmission" aria-label="Transmission estimée">
            <div><dt>Rapport estimé</dt><dd>{gear}</dd></div>
            <div><dt>Régime estimé</dt><dd>{rpmFormat.format(rpm)} <span>tr/min</span></dd></div>
          </dl>
          <div className="scene-pedals">
            <label>{vehicle.throttle < 0 ? 'Recul' : 'Accélérateur'} <meter min={0} max={1} value={Math.abs(vehicle.throttle)} /></label>
            <label>Frein <meter min={0} max={1} value={vehicle.brake} /></label>
          </div>
        </>
      )}
    </div>
  );
}

export function CircuitSceneView({ track, vehicle, camera, diagnostics, race, weather, obstacle, playing, solidBoundary, quality, focusOnReady, backToMap }: {
  track: CircuitTrack;
  vehicle: VehicleSnapshot;
  camera: SceneCamera;
  diagnostics?: MapView['diagnostics'];
  race?: RaceView;
  weather?: WeatherSnapshot;
  obstacle?: VehicleSnapshot;
  playing: boolean;
  solidBoundary: boolean;
  quality: GraphicsQuality;
  focusOnReady: boolean;
  backToMap: () => void;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReturnType<typeof createTrackScene> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'lost'>('loading');

  const draw = useEffectEvent(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.canvas.setAttribute('aria-label', `${cameraLabels[camera]}, ${track.name}`);
    scene.draw(vehicle, camera, diagnostics, race, weather, obstacle, solidBoundary);
  });
  const focus = useEffectEvent(() => {
    if (focusOnReady) sceneRef.current?.canvas.focus({ preventScroll: true });
  });

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    let cancelled = false;
    let scene: ReturnType<typeof createTrackScene> | undefined;
    let observer: ResizeObserver | undefined;
    setStatus('loading');
    void import('./trackScene').then(({ createTrackScene }) => {
      if (cancelled) return;
      scene = createTrackScene(track, () => {
        sceneRef.current = null;
        setStatus('lost');
      }, quality);
      sceneRef.current = scene;
      surface.appendChild(scene.canvas);
      const resize = () => {
        scene?.resize(surface.clientWidth, surface.clientHeight);
        draw();
      };
      observer = new ResizeObserver(resize);
      observer.observe(surface);
      resize();
      focus();
      setStatus('ready');
    }).catch(() => {
      if (cancelled) return;
      observer?.disconnect();
      scene?.dispose();
      scene = undefined;
      sceneRef.current = null;
      setStatus('unavailable');
    });
    return () => {
      cancelled = true;
      observer?.disconnect();
      sceneRef.current = null;
      scene?.dispose();
    };
  }, [track, quality]);

  useEffect(() => { draw(); }, [vehicle, camera, diagnostics, race, weather, obstacle, solidBoundary]);
  useEffect(() => { focus(); }, [camera, focusOnReady]);

  return (
    <div className="scene-stage" data-camera={camera} data-scene-status={status}>
      <div ref={surfaceRef} className="scene-surface" />
      {status === 'loading' && <p className="scene-status" role="status">Chargement de la scène 3D…</p>}
      {(status === 'unavailable' || status === 'lost') && (
        <div className="scene-status">
          <p role="alert">{status === 'lost' ? 'Le navigateur a interrompu le rendu 3D.' : 'La scène 3D nécessite WebGL 2.'}</p>
          <button type="button" onClick={backToMap}>Revenir à la carte 2D</button>
        </div>
      )}
      {status === 'ready' && (
        <>
          {weather && weather.rain >= 0.02 && (
            <div className="scene-rain" style={{ opacity: weather.rain * 0.46, animationPlayState: playing ? 'running' : 'paused' }} aria-hidden="true" />
          )}
          <div key={camera} className="scene-transition" aria-hidden="true" />
          <SceneHud vehicle={vehicle} cockpit={camera === 'cockpit'} />
        </>
      )}
    </div>
  );
}

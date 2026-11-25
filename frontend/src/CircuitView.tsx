import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { drawCircuit, type CircuitTrack } from './circuitMap';
import { initialLayers } from './physics/diagnosticVectors';
import { DiagnosticsPanel } from './physics/DiagnosticsPanel';
import { NeuralInspector } from './physics/NeuralInspector';
import { SimulationControls } from './physics/SimulationControls';
import { useSimulation } from './physics/useSimulation';

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 5;
const LENGTH = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function CircuitView({ track }: { track: CircuitTrack }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; pan: [number, number] }>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [showCenter, setShowCenter] = useState(true);
  const [showPit, setShowPit] = useState(true);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnosticLayers, setDiagnosticLayers] = useState(initialLayers);
  const [vectorScale, setVectorScale] = useState(1);
  const simulation = useSimulation(track);
  const { snapshot, history, reference } = simulation;

  const renderMap = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (canvas) drawCircuit(canvas, track, {
      zoom, pan, showCenter, showPit, vehicle: snapshot,
      diagnostics: showDiagnostics ? { layers: diagnosticLayers, history, scale: vectorScale, reference } : undefined,
    });
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => renderMap());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    renderMap();
  }, [track, zoom, pan, showCenter, showPit, snapshot, showDiagnostics, diagnosticLayers, history, vectorScale, reference]);

  return (
    <section aria-labelledby="circuit-map-heading">
      <div className="qualifying-header">
        <h2 id="circuit-map-heading">{track.name} · {track.season}</h2>
        <div className="map-controls" role="group" aria-label="Zoom de la carte">
          <button type="button" aria-label="Réduire le zoom" disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom(Math.max(MIN_ZOOM, zoom / 1.35))}>−</button>
          <button type="button" aria-label="Augmenter le zoom" disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom(Math.min(MAX_ZOOM, zoom * 1.35))}>+</button>
          <button type="button" onClick={() => { setZoom(1); setPan([0, 0]); }}>Recentrer</button>
          <button type="button" disabled={!snapshot} aria-pressed={showDiagnostics}
            onClick={() => setShowDiagnostics(!showDiagnostics)}>Diagnostic</button>
        </div>
      </div>
      <div className="telemetry-layout">
        <figure className="circuit-figure">
          <canvas
            ref={canvasRef}
            role="img"
            tabIndex={0}
            aria-label={`Carte de ${track.name} ${track.season}, des stands et des secteurs. Le nord est en haut.`}
            onKeyDown={(event) => {
              if (simulation.key(event.code, true)) event.preventDefault();
            }}
            onKeyUp={(event) => {
              if (simulation.key(event.code, false)) event.preventDefault();
            }}
            onBlur={simulation.clearKeys}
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
          <figcaption>
            <a href={track.source.attribution_url}>{track.source.attribution}</a>
            {' · '}
            <a href={track.source.licence_url}>{track.source.licence}</a>
          </figcaption>
        </figure>
        <div className="lap-results circuit-info">
          <SimulationControls simulation={simulation} focusMap={() => canvasRef.current?.focus({ preventScroll: true })} />
          {showDiagnostics && <a className="diagnostic-jump" href="#diagnostics">Voir les mesures et les graphiques</a>}
          <h3>{track.name}</h3>
          <dl>
            <dt>Longueur cartographiée</dt><dd>{LENGTH.format(track.length_m)} m</dd>
            <dt>Longueur officielle</dt><dd>{LENGTH.format(track.nominal_length_m)} m</dd>
            <dt>Largeur estimée</dt><dd>{track.geometry.width_m} m</dd>
            <dt>Sens</dt><dd>{track.direction === 'clockwise' ? 'Horaire' : 'Antihoraire'}</dd>
            <dt>Segments</dt><dd>{LENGTH.format(track.validation.segment_count)}</dd>
          </dl>
          <fieldset className="map-layers">
            <legend>Calques</legend>
            <label>
              <input type="checkbox" checked={showCenter}
                onChange={(event) => setShowCenter(event.target.checked)} />
              <span className="map-swatch map-swatch--center" aria-hidden="true" /> Ligne centrale
            </label>
            <label>
              <input type="checkbox" checked={showPit}
                onChange={(event) => setShowPit(event.target.checked)} />
              <span className="map-swatch map-swatch--pit" aria-hidden="true" /> Voie des stands
            </label>
          </fieldset>
          <p className="dataset-totals">
            Les bords et les repères de chronométrage sont estimés.
            {track.source.references?.timing_marker_spread_m && (
              <> Écart maximal entre les quatre tours utilisés pour placer les repères{' '}
                {Math.round(Math.max(...track.source.references.timing_marker_spread_m))} m.</>
            )}
          </p>
        </div>
      </div>
      {showDiagnostics && snapshot && (
        <DiagnosticsPanel vehicle={snapshot} history={history} layers={diagnosticLayers} reference={reference}
          setLayers={setDiagnosticLayers} scale={vectorScale} setScale={setVectorScale} />
      )}
      {snapshot && reference?.neural && (
        <NeuralInspector key={reference.neural.inference.driver} neural={reference.neural}
          speedTarget={reference.targetSpeed} vehicle={snapshot} />
      )}
    </section>
  );
}

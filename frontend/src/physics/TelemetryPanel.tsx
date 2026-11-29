import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { driverNames, type DriverCode } from './neuralRoute';
import { driverProfile } from './roster';
import { channel, downloadText, exportTelemetry, type Sample, type TelemetryRecorder, type VehicleId } from './telemetryRecorder';
import source from './historical-traces.json';

const metrics = {
  speed_mps: ['Vitesse', 'km/h', 3.6, 1], throttle_fraction: ['Accélérateur', '%', 100, 2],
  brake_fraction: ['Frein', '%', 100, 3], steering_rad: ['Braquage', '°', 180 / Math.PI, 0],
  rpm_estimated: ['Régime estimé', 'tr/min', 1, 0], gear_estimated: ['Rapport estimé', '', 1, 0],
  acceleration_x_mps2: ['Accélération longitudinale', 'm/s²', 1, 0], acceleration_y_mps2: ['Accélération latérale', 'm/s²', 1, 0],
  force_x_n: ['Force longitudinale', 'kN', 0.001, 0], force_y_n: ['Force latérale', 'kN', 0.001, 0],
  grip_ratio: ['Adhérence', '%', 100, 0], tyre_temperature_c: ['Température des pneus', '°C', 1, 0],
  tyre_wear_fraction: ['Usure des pneus', '%', 100, 0], water_fraction: ['Eau sous la voiture', '%', 100, 0],
  rain_fraction: ['Pluie moyenne', '%', 100, 0], humidity_fraction: ['Humidité de l’air', '%', 100, 0],
  last_lap_s: ['Dernier tour', 's', 1, 0], gap_m: ['Écart au leader', 'm', 1, 0], inference_batch_ms: ['Inférence ONNX par lot', 'ms', 1, 0],
  off_track_m_capped: ['Distance hors piste plafonnée', 'm', 1, 0], ground_grip_ratio: ['Adhérence relative du sol', '%', 100, 0],
  front_wing_damage: ['Dégâts de l’aileron avant', '%', 100, 0], suspension_damage: ['Dégâts de suspension', '%', 100, 0],
  powertrain_damage: ['Dégâts du groupe moteur', '%', 100, 0],
  ers_charge_fraction: ['Charge ERS', '%', 100, 0], drs_open: ['DRS ouvert', '', 1, 0], ers_deploying: ['Déploiement ERS', '', 1, 0],
  wake_estimated_fraction: ['Intensité estimée du sillage', '%', 100, 0], front_slip_rad: ['Dérive avant', '°', 180 / Math.PI, 0],
  rear_slip_rad: ['Dérive arrière', '°', 180 / Math.PI, 0], launch_spin_estimated_fraction: ['Patinage estimé au départ', '%', 100, 0],
  pit_speed_mps: ['Vitesse aux stands', 'km/h', 3.6, 0], race_penalty_s: ['Pénalité cumulée', 's', 1, 0],
} as const;
type Metric = keyof typeof metrics;
type Slot = { x: number; y: number; station: number } | null;
interface Curve { label: string; color: string; points: Slot[]; observed?: boolean }
interface HistoricalLap { lap_s: number; coverage: number; session: number; lap: number; samples: (null | (number | string)[])[] }

const archive = source.circuits as Record<string, Record<DriverCode, HistoricalLap>>;
const names = Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const fmt = (n: number) => names.format(n);
const bins = 360;
const labelFor = (id: VehicleId) => id === 'solo' ? 'Monoplace' : id === 'obstacle' ? 'Voiture arrêtée' : driverProfile(id).name;

function curveFor(samples: Sample[], metric: Metric, axis: 'station' | 'time', end: number, lap: number | null) {
  const points: Slot[] = Array(bins).fill(null);
  const scale = metrics[metric][2];
  for (const sample of samples) {
    if (lap !== null && sample[channel.lap] !== lap) continue;
    const station = sample[channel.station_estimated_m];
    const x = axis === 'station' ? station : sample[channel.time_s];
    const y = sample[channel[metric]];
    if (x === null || y === null || station === null || x > end || x < 0) continue;
    const bin = Math.min(bins - 1, Math.floor(x * bins / end));
    const previous = points[bin];
    const center = (bin + 0.5) * end / bins;
    if (!previous || Math.abs(x - center) < Math.abs(previous.x - center)) points[bin] = { x, y: scale * y, station };
  }
  return points;
}

function Drawing({ curves, range, unit, axis, cursor, pick }: {
  curves: Curve[]; range: number; unit: string; axis: 'time' | 'station'; cursor: number | undefined; pick: (x: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const target = canvas;
    function draw() {
      const context = target.getContext('2d');
      const { clientWidth: width, clientHeight: height } = target;
      if (!context || width <= 110 || height <= 45) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (target.width !== w || target.height !== h) { target.width = w; target.height = h; }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const all = curves.flatMap((curve) => curve.points.filter((point): point is NonNullable<Slot> => point !== null));
      const min = Math.min(0, ...all.map((point) => point.y));
      const max = Math.max(1, ...all.map((point) => point.y));
      const left = 50, right = width - 16, top = 15, bottom = height - 30;
      const xPos = (value: number) => left + (right - left) * value / range;
      const yPos = (value: number) => bottom - (bottom - top) * (value - min) / (max - min);
      context.font = '11px system-ui';
      context.fillStyle = '#c1ced5';
      for (let i = 0; i <= 4; i++) {
        const y = min + (max - min) * i / 4;
        context.strokeStyle = '#394852';
        context.beginPath(); context.moveTo(left, yPos(y)); context.lineTo(right, yPos(y)); context.stroke();
        context.textAlign = 'right'; context.fillText(fmt(y), left - 5, yPos(y) + 4);
        context.textAlign = i === 4 ? 'right' : i === 0 ? 'left' : 'center';
        context.fillText(`${fmt(range * i / 4)} ${axis === 'station' ? 'm' : 's'}`, xPos(range * i / 4), bottom + 20);
      }
      for (const curve of curves) {
        context.strokeStyle = curve.color;
        context.fillStyle = curve.color;
        context.lineWidth = 1.8;
        context.beginPath();
        let previous: NonNullable<Slot> | undefined;
        // L’échantillonnage conserve des trous. Une ligne relie seulement deux mesures voisines.
        for (const point of curve.points) {
          if (!point) { if (curve.observed) previous = undefined; continue; }
          const x = xPos(point.x), y = yPos(point.y);
          if (previous && point.x - previous.x <= range / 35) context.lineTo(x, y);
          else context.moveTo(x, y);
          context.fillRect(x - 1, y - 1, 2, 2);
          previous = point;
        }
        context.stroke();
      }
      if (cursor !== undefined) {
        context.beginPath(); context.strokeStyle = '#f3f5f6'; context.lineWidth = 1;
        context.moveTo(xPos(cursor), top); context.lineTo(xPos(cursor), bottom); context.stroke();
      }
    }
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(target);
    return () => observer.disconnect();
  }, [curves, range, axis, cursor]);
  return <canvas ref={canvasRef} role="img" aria-label={`Courbes de télémétrie ${unit}`}
    onPointerDown={(event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 66) return;
      pick(Math.max(0, Math.min(range, (event.clientX - rect.left - 50) * range / (rect.width - 66))));
    }} />;
}

export default function TelemetryPanel({ track, recorder, version, pin }: {
  track: CircuitTrack; recorder: TelemetryRecorder; version: number; pin: (station: number) => void;
}) {
  const runs = useMemo(() => recorder.read(), [recorder, version]);
  const [vehicle, setVehicle] = useState<VehicleId | ''>('');
  const [other, setOther] = useState('');
  const [realDriver, setRealDriver] = useState<DriverCode>('VER');
  const [metric, setMetric] = useState<Metric>('speed_mps');
  const [axis, setAxis] = useState<'station' | 'time'>('station');
  const [lap, setLap] = useState('');
  const [secondLap, setSecondLap] = useState('');
  const [previous, setPrevious] = useState(true);
  const [historical, setHistorical] = useState(true);
  const [picked, setPicked] = useState<number>();
  const [exportRun, setExportRun] = useState('');
  const newest = runs[0];
  const trace = newest?.traces.find((candidate) => candidate.vehicle === vehicle) ?? newest?.traces[0];
  const laps = useMemo(() => [...new Set(trace?.samples.map((row) => row[channel.lap]).filter((lap) => lap !== null))], [trace]);
  const selected = Number(lap) || null;
  const compared = Number(secondLap) || null;
  const reference = archive[track.id]?.[realDriver];
  const last = runs[1];
  const olderTrace = last?.traces.find((candidate) => candidate.vehicle === trace?.vehicle) ?? last?.traces[0];
  const otherTrace = newest?.traces.find((candidate) => candidate.vehicle === other && candidate.vehicle !== trace?.vehicle);
  const end = axis === 'station' ? track.length_m : Math.max(1, ...[trace, otherTrace, previous ? olderTrace : undefined]
    .map((item) => item?.samples.at(-1)?.[channel.time_s] ?? 0));
  const [title, unit, scale, refColumn] = metrics[metric];
  const curves = useMemo(() => {
    const lines: Curve[] = [];
    if (trace) lines.push({ label: `Simulé · essai ${newest.number} · ${labelFor(trace.vehicle)}`, color: '#81d7ff',
      points: curveFor(trace.samples, metric, axis, end, selected) });
    if (trace && compared !== null && compared !== selected) lines.push({ label: `Simulé · tour ${compared} · ${labelFor(trace.vehicle)}`,
      color: '#ffe08c', points: curveFor(trace.samples, metric, axis, end, compared) });
    if (otherTrace) lines.push({ label: `Simulé · ${labelFor(otherTrace.vehicle)}`, color: '#e697ff',
      points: curveFor(otherTrace.samples, metric, axis, end, selected) });
    if (previous && last && olderTrace) lines.push({ label: `Simulé · essai ${last.number} · ${labelFor(olderTrace.vehicle)}`,
      color: '#88e2a2', points: curveFor(olderTrace.samples, metric, axis, end, selected) });
    if (axis === 'station' && historical && refColumn && reference) lines.push({ label: `Observé · ${driverNames[realDriver]}`, color: '#ffb981', observed: true,
      points: reference.samples.map((sample) => sample ? { x: Number(sample[0]), y: scale * Number(sample[refColumn]), station: Number(sample[0]) } : null) });
    return lines;
  }, [axis, compared, end, historical, last, metric, newest, otherTrace, olderTrace, previous, realDriver, refColumn, reference, scale, selected, trace]);
  const chosenRun = runs.find((run) => String(run.number) === exportRun) ?? newest;
  const cursor = picked === undefined ? undefined : Math.min(picked, end);
  const hasMeasurements = curves.some((curve) => curve.points.some((point) => point !== null));
  function nearby(curve: Curve, x: number) {
    return curve.points.reduce<Slot>((best, item) => item && (!best || Math.abs(item.x - x) < Math.abs(best.x - x)) ? item : best, null);
  }
  function pick(x: number) {
    setPicked(x);
    const match = curves.map((curve) => nearby(curve, x)).find((point) => point !== null);
    if (match) pin(axis === 'station' ? x : match.station);
  }

  return <>
    <div className="telemetry-tools">
      <label className="circuit-choice">Grandeur
        <select value={metric} onChange={(event) => setMetric(event.target.value as Metric)}>
          {Object.entries(metrics).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label className="circuit-choice">Axe horizontal
        <select value={axis} onChange={(event) => { setAxis(event.target.value as typeof axis); setPicked(undefined); }}>
          <option value="station">Position sur la piste</option><option value="time">Temps simulé</option>
        </select>
      </label>
      <label className="circuit-choice">Véhicule simulé
        <select value={trace?.vehicle ?? ''} disabled={!trace} onChange={(event) => { setVehicle(event.target.value as VehicleId); setLap(''); setSecondLap(''); }}>
          {!trace && <option value="">Aucune mesure</option>}
          {newest?.traces.map(({ vehicle }) => <option key={vehicle} value={vehicle}>{labelFor(vehicle)}</option>)}
        </select>
      </label>
      {newest?.traces.length > 1 && <label className="circuit-choice">Deuxième véhicule simulé
        <select value={otherTrace?.vehicle ?? ''} onChange={(event) => setOther(event.target.value)}>
          <option value="">Aucun</option>
          {newest.traces.filter((candidate) => candidate.vehicle !== trace?.vehicle).map(({ vehicle }) =>
            <option key={vehicle} value={vehicle}>{labelFor(vehicle)}</option>)}
        </select>
      </label>}
      {laps.length > 0 && <label className="circuit-choice">Tour simulé
        <select value={lap} onChange={(event) => setLap(event.target.value)}>
          <option value="">Tous les passages</option>{laps.map((turn) => <option key={turn} value={turn}>Tour {turn}</option>)}
        </select>
      </label>}
      {laps.length > 1 && <label className="circuit-choice">Tour à comparer
        <select value={secondLap} onChange={(event) => setSecondLap(event.target.value)}>
          <option value="">Aucun</option>{laps.map((turn) => <option key={turn} value={turn}>Tour {turn}</option>)}
        </select>
      </label>}
      {axis === 'station' && refColumn !== 0 && <label className="circuit-choice">Pilote observé · OpenF1
        <select value={realDriver} onChange={(event) => setRealDriver(event.target.value as DriverCode)}>
          {Object.entries(driverNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>}
    </div>
    <div className="telemetry-checks">
      {axis === 'station' && refColumn !== 0 && <label><input type="checkbox" checked={historical}
        onChange={(event) => setHistorical(event.target.checked)} /> Tour observé</label>}
      {last && <label><input type="checkbox" checked={previous}
        onChange={(event) => setPrevious(event.target.checked)} /> Essai {last.number}</label>}
    </div>
    {hasMeasurements ? <figure className="diagnostic-chart telemetry-figure">
      <figcaption>{title}{unit && ` (${unit})`}</figcaption>
      <Drawing curves={curves} range={end} unit={unit} axis={axis} cursor={cursor} pick={pick} />
      <ul className="diagnostic-legend">{curves.map((curve) => <li key={curve.label}>
        <span style={{ background: curve.color }} aria-hidden="true" />{curve.label}
        {cursor !== undefined && (() => {
          const point = nearby(curve, cursor);
          return point && Math.abs(point.x - cursor) <= end / 35 ? ` · ${fmt(point.y)} ${unit}` : ' · —';
        })()}
      </li>)}</ul>
      <label className="circuit-choice telemetry-cursor">Position du repère ({axis === 'station' ? 'm' : 's'})
        <input type="range" min={0} max={end} step={axis === 'station' ? 1 : 0.1} value={cursor ?? 0}
          onChange={(event) => pick(event.target.valueAsNumber)} />
      </label>
      {cursor !== undefined && <a href="#circuit-map-heading">Voir le repère sur la carte</a>}
    </figure> : <p className="diagnostic-note">Aucune mesure disponible pour cette grandeur dans la sélection.</p>}
    {axis === 'station' && historical && refColumn !== 0 && reference && <p className="diagnostic-note">
      Qualification {source.season}, tour {reference.lap}, chrono observé {fmt(reference.lap_s)} s.
      {' '}Les positions sont estimées sur l’axe. Couverture {reference.coverage}/{source.bins} portions.
      {metric === 'brake_fraction' && ' Le relevé indique un frein actif ou inactif. La simulation indique la fraction de pédale.'}
      {' '}<a href="https://openf1.org/docs/">Source OpenF1</a>
    </p>}
    {chosenRun && <div className="telemetry-tools export-controls">
      <label className="circuit-choice">Essai à exporter
        <select value={String(chosenRun.number)} onChange={(event) => setExportRun(event.target.value)}>
          {runs.map((run) => <option key={run.number} value={run.number}>Essai {run.number}</option>)}
        </select>
      </label>
      {(['csv', 'json'] as const).map((format) => <button key={format} type="button" onClick={() => downloadText(
        `telemetrie-${track.id}-essai-${chosenRun.number}.${format}`, exportTelemetry(track, chosenRun, format),
        format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
      )}>Exporter {format.toUpperCase()}</button>)}
    </div>}
  </>;
}

import { useEffect, useRef, useState } from 'react';
import type { CircuitTrack, Point } from '../circuitMap';
import type { Generation, TrainingCommand, TrainingConfig, TrainingResult, TrainingUpdate } from './trainingTypes';

type Status = 'Prêt' | 'En cours' | 'En pause' | 'Terminé' | 'Arrêté' | 'Erreur';
const initial: TrainingConfig = { population: 32, generations: 45, seed: 2024 };
const distance = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0, style: 'unit', unit: 'meter' });
const time = (seconds?: number) => seconds === undefined ? '—' : `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(3).padStart(6, '0')}`;

function TrainingMap({ track, result }: { track: CircuitTrack; result?: TrainingResult }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const points = track.geometry.centerline;
    const minX = Math.min(...points.map(([x]) => x)), minY = Math.min(...points.map(([, y]) => y));
    const maxX = Math.max(...points.map(([x]) => x)), maxY = Math.max(...points.map(([, y]) => y));
    const draw = () => {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const scale = Math.min((width - 60) / (maxX - minX), (height - 64) / (maxY - minY));
      const project = ([x, y]: Point): [number, number] =>
        [width / 2 + (x - (minX + maxX) / 2) * scale, height / 2 - (y - (minY + maxY) / 2) * scale];
      const line = (path: Point[], color: string, weight: number) => {
        context.beginPath();
        context.moveTo(...project(path[0]));
        path.slice(1).forEach((point) => context.lineTo(...project(point)));
        context.strokeStyle = color;
        context.lineWidth = weight;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.stroke();
      };
      const lineStart = track.start_line ?? track.control_line;
      line(points, '#2e3844', 9);
      line(points, '#566172', 1.25);
      line([lineStart.left, lineStart.right], '#f8fafc', 2);
      if (result?.trace.length) {
        line(result.trace, '#ed664d', 4);
        context.beginPath();
        context.arc(...project(result.trace.at(-1)!), 5, 0, Math.PI * 2);
        context.fillStyle = '#ffe6b8';
        context.fill();
      }
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [track, result]);
  return <canvas ref={ref} className="training-map" role="img" aria-label={`Tracé et meilleur parcours simulé à ${track.name}`} />;
}

export default function TrainingLab({ track }: { track: CircuitTrack }) {
  const [config, setConfig] = useState(initial);
  const [runConfig, setRunConfig] = useState(initial);
  const [status, setStatus] = useState<Status>('Prêt');
  const [progress, setProgress] = useState({ generation: 0, index: 0 });
  const [history, setHistory] = useState<Omit<Generation, 'champion'>[]>([]);
  const [result, setResult] = useState<TrainingResult>();
  const [error, setError] = useState<string>();
  const [pausePending, setPausePending] = useState(false);
  const worker = useRef<Worker>(null);
  const running = status === 'En cours' || status === 'En pause';
  const issue = (command: TrainingCommand) => worker.current?.postMessage(command);

  useEffect(() => () => worker.current?.terminate(), []);

  function stop(next: Status) {
    worker.current?.terminate();
    worker.current = null;
    setPausePending(false);
    setStatus(next);
  }

  function start() {
    setProgress({ generation: 1, index: 0 });
    setRunConfig(config);
    setHistory([]);
    setResult(undefined);
    setError(undefined);
    try {
      const next = new Worker(new URL('./trainer.worker.ts', import.meta.url), { type: 'module' });
      worker.current = next;
      next.onmessage = ({ data }: MessageEvent<TrainingUpdate>) => {
        if (worker.current !== next) return;
        if (data.type === 'candidate') setProgress(data);
        if (data.type === 'generation') {
          const { champion, ...reading } = data.value;
          setResult(champion);
          setHistory((previous) => [...previous, reading]);
        }
        if (data.type === 'paused') { setStatus('En pause'); setPausePending(false); }
        if (data.type === 'done') stop('Terminé');
        if (data.type === 'error') { setError(data.message); stop('Erreur'); }
      };
      next.onerror = (event) => { setError(event.message || 'Le moteur d’entraînement est indisponible.'); stop('Erreur'); };
      setStatus('En cours');
      issue({ type: 'start', config, track });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Le navigateur ne peut pas démarrer le calcul.');
      stop('Erreur');
    }
  }

  function exportGenome() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ schema: 1, algorithm: 'NEAT', source: 'simulation',
      circuit: track.id, season: track.season, config: runConfig, result }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `neat-${track.id}-${runConfig.seed}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const latest = history.at(-1);
  return <section className="training-lab" aria-labelledby="training-heading">
    <header className="training-heading"><div><p className="panel-label">Apprentissage autonome</p>
      <h2 id="training-heading">Laboratoire NEAT</h2></div><strong className="status-label" role="status">{status}</strong></header>
    <div className="training-grid">
      <div className="training-preview">
        <div className="panel-strip"><strong>{track.name}</strong><span>Meilleur parcours simulé</span></div>
        <TrainingMap track={track} result={result} />
        <dl className="training-metrics">
          <div><dt>Distance valide</dt><dd>{result ? distance.format(result.distance) : '—'}</dd></div>
          <div><dt>Tour complet</dt><dd>{time(result?.lapTime)}</dd></div>
          <div><dt>Espèces</dt><dd>{latest?.species ?? '—'}</dd></div>
          <div><dt>Nœuds cachés</dt><dd>{result?.genome.hidden.length ?? '—'}</dd></div>
        </dl>
      </div>
      <aside className="training-controls">
        <h3>Session d’entraînement</h3>
        <p>Le pilote apprend par essais. Il reçoit les distances de ses capteurs et l’état de la voiture. Le score récompense la progression dans les limites de la piste.</p>
        <div className="training-fields">
          <label>Population<select disabled={running} value={config.population} onChange={(e) => {
            const population = Number(e.currentTarget.value);
            setConfig((current) => ({ ...current, population }));
          }}>
            {[16, 32, 48, 64].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Générations<select disabled={running} value={config.generations} onChange={(e) => {
            const generations = Number(e.currentTarget.value);
            setConfig((current) => ({ ...current, generations }));
          }}>
            {[10, 25, 45, 80, 150].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Graine<input disabled={running} type="number" min={0} max={2147483647} value={config.seed}
            onChange={(e) => setConfig({ ...config, seed: Math.trunc(Math.max(0, Math.min(2147483647, Number(e.target.value)))) })} /></label>
        </div>
        <div className="simulation-actions training-actions">
          <button className="main-action" type="button" disabled={running} onClick={start}>Lancer l’entraînement</button>
          {running && <>
            <button type="button" disabled={pausePending} onClick={() => {
              if (status === 'En pause') { issue({ type: 'resume' }); setStatus('En cours'); }
              else { setPausePending(true); issue({ type: 'pause' }); }
            }}>{status === 'En pause' ? 'Reprendre' : 'Pause'}</button>
            <button type="button" onClick={() => stop('Arrêté')}>Arrêter</button>
          </>}
          <button type="button" disabled={!result} onClick={exportGenome}>Exporter le pilote</button>
        </div>
        {progress.generation > 0 && <div className="training-progress">
          <label htmlFor="neat-progress">Génération {progress.generation}/{runConfig.generations} · candidat {progress.index}/{runConfig.population}</label>
          <progress id="neat-progress" max={runConfig.generations * runConfig.population}
            value={(progress.generation - 1) * runConfig.population + progress.index} />
        </div>}
        {error && <p role="alert">{error}</p>}
        {!!history.length && <div className="training-log">
          <table><caption>Résultats par génération</caption>
            <thead><tr><th>Gén.</th><th>Meilleure distance</th><th>Médiane</th></tr></thead>
            <tbody>{history.slice().reverse().map((line) => <tr key={line.index}><td>{line.index}</td>
              <td>{distance.format(line.best)}</td><td>{distance.format(line.median)}</td></tr>)}</tbody>
          </table>
        </div>}
      </aside>
    </div>
  </section>;
}

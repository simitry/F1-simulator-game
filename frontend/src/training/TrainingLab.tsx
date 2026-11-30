import { useEffect, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { downloadText } from '../physics/telemetryRecorder';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { LiveTrial, TrainingCommand, TrainingConfig, TrainingReplay, TrainingReport, TrainingUpdate, TrialEnd } from './trainingTypes';
import { TrainingViewport, trialEndLabels } from './TrainingViewport';

type Status = 'Prêt' | 'En cours' | 'En pause' | 'Tour validé' | 'Arrêté' | 'Erreur';
const initial: TrainingConfig = { population: 32, seed: 2024 };
const distance = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0, style: 'unit', unit: 'meter' });
const time = (seconds?: number) => seconds === undefined ? '—' : `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(3).padStart(6, '0')}`;
const score = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export default function TrainingLab({ track }: { track: CircuitTrack }) {
  const [config, setConfig] = useState(initial);
  const [runConfig, setRunConfig] = useState(initial);
  const [status, setStatus] = useState<Status>('Prêt');
  const [report, setReport] = useState<TrainingReport>();
  const [live, setLive] = useState<{ trial: LiveTrial; history: VehicleSnapshot[] }>();
  const [best, setBest] = useState<TrainingReplay>();
  const [run, setRun] = useState(0);
  const [error, setError] = useState<string>();
  const [pausePending, setPausePending] = useState(false);
  const worker = useRef<Worker>(null);
  const running = status === 'En cours' || status === 'En pause';
  const result = report?.champion;
  const issue = (command: TrainingCommand) => worker.current?.postMessage(command);

  useEffect(() => () => worker.current?.terminate(), []);

  function stop(next: Status) {
    worker.current?.terminate();
    worker.current = null;
    setPausePending(false);
    setStatus(next);
  }

  function start() {
    setRun((current) => current + 1);
    setRunConfig(config);
    setReport(undefined);
    setLive(undefined);
    setBest(undefined);
    setError(undefined);
    try {
      const next = new Worker(new URL('./trainer.worker.ts', import.meta.url), { type: 'module' });
      worker.current = next;
      next.onmessage = ({ data }: MessageEvent<TrainingUpdate>) => {
        if (worker.current !== next) return;
        if (data.type === 'live') setLive((previous) => {
          const trial = data.value;
          const frame = trial.frame.vehicle;
          if (previous?.trial.generation !== trial.generation || previous.trial.index !== trial.index) {
            return { trial, history: [frame] };
          }
          const history = previous.history.slice(-600).filter((sample) => sample.time >= frame.time - 60 && sample.tick < frame.tick);
          return { trial, history: [...history, frame] };
        });
        if (data.type === 'replay') setBest(data.value);
        if (data.type === 'report') setReport(data.value);
        if (data.type === 'paused') { setStatus('En pause'); setPausePending(false); }
        if (data.type === 'done') stop('Tour validé');
        if (data.type === 'error') { setError(data.message); stop('Erreur'); }
      };
      next.onerror = (event) => {
        if (worker.current !== next) return;
        setError(event.message || 'Le moteur d’entraînement est indisponible.');
        stop('Erreur');
      };
      setStatus('En cours');
      issue({ type: 'start', config, track });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Le navigateur ne peut pas démarrer le calcul.');
      stop('Erreur');
    }
  }

  function exportGenome() {
    if (!result) return;
    downloadText(`neat-${track.id}-${runConfig.seed}.json`, JSON.stringify({ schema: 2, algorithm: 'NEAT', source: 'simulation',
      circuit: track.id, season: track.season, objective: 'valid-lap', config: runConfig, result }, null, 2), 'application/json');
  }

  return <section className="training-lab" aria-labelledby="training-heading">
    <header className="training-heading"><div><p className="panel-label">Apprentissage autonome</p>
      <h2 id="training-heading">Laboratoire NEAT</h2></div><strong className="status-label" role="status">{status}</strong></header>
    <div className="training-grid">
      <div className="training-preview">
        <TrainingViewport key={run} track={track} live={live?.trial} liveHistory={live?.history} best={best} />
        <dl className="training-metrics">
          <div><dt>Parcours du meilleur essai</dt><dd>{result ? distance.format(result.distance) : '—'}</dd></div>
          <div><dt>Tour du meilleur essai</dt><dd>{time(result?.lapTime)}</dd></div>
          <div><dt>Espèces</dt><dd>{report?.species ?? '—'}</dd></div>
          <div><dt>Nœuds cachés</dt><dd>{result?.genome.hidden.length ?? '—'}</dd></div>
        </dl>
      </div>
      <aside className="training-controls">
        <h3>Session d’entraînement</h3>
        <p>Le pilote apprend par essais à partir de ses capteurs et de l’état de la voiture. L’entraînement s’arrête au premier tour autonome valide.</p>
        <div className="training-fields">
          <label>Population<select disabled={running} value={config.population} onChange={(e) => {
            const population = Number(e.currentTarget.value);
            setConfig((current) => ({ ...current, population }));
          }}>
            {[16, 32, 48, 64].map((value) => <option key={value}>{value}</option>)}</select></label>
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
        {error && <p role="alert">{error}</p>}
        {result && <dl className="training-network">
          <div><dt>Score du meilleur génome</dt><dd>{score.format(result.fitness)}</dd></div>
          <div><dt>Connexions actives</dt><dd>{result.genome.links.filter((link) => link.enabled).length}/{result.genome.links.length}</dd></div>
          {report?.median !== undefined && <div><dt>Distance médiane de la dernière population évaluée</dt><dd>{distance.format(report.median)}</dd></div>}
        </dl>}
        {report && <details className="training-outcomes" open>
          <summary>Motifs de fin depuis le lancement</summary>
          <dl>{Object.entries(report.outcomes).map(([end, count]) => (
            <div key={end}><dt>{trialEndLabels[end as TrialEnd]}</dt><dd>{count}</dd></div>
          ))}</dl>
        </details>}
      </aside>
    </div>
  </section>;
}

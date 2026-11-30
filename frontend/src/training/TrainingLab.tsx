import { useEffect, useRef, useState } from 'react';
import type { CircuitTrack } from '../circuitMap';
import { downloadText } from '../physics/telemetryRecorder';
import type { Generation, LiveTrial, TrainingCommand, TrainingConfig, TrainingReplay, TrainingResult, TrainingUpdate, TrialEnd } from './trainingTypes';
import { TrainingViewport, trialEndLabels } from './TrainingViewport';

type Status = 'Prêt' | 'En cours' | 'En pause' | 'Terminé' | 'Arrêté' | 'Erreur';
const initial: TrainingConfig = { population: 32, generations: 45, seed: 2024 };
const distance = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0, style: 'unit', unit: 'meter' });
const time = (seconds?: number) => seconds === undefined ? '—' : `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(3).padStart(6, '0')}`;
const score = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export default function TrainingLab({ track }: { track: CircuitTrack }) {
  const [config, setConfig] = useState(initial);
  const [runConfig, setRunConfig] = useState(initial);
  const [status, setStatus] = useState<Status>('Prêt');
  const [progress, setProgress] = useState({ generation: 0, index: 0 });
  const [history, setHistory] = useState<Omit<Generation, 'champion'>[]>([]);
  const [result, setResult] = useState<TrainingResult>();
  const [live, setLive] = useState<LiveTrial>();
  const [best, setBest] = useState<TrainingReplay>();
  const [run, setRun] = useState(0);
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
    setRun((current) => current + 1);
    setProgress({ generation: 1, index: 0 });
    setRunConfig(config);
    setHistory([]);
    setResult(undefined);
    setLive(undefined);
    setBest(undefined);
    setError(undefined);
    try {
      const next = new Worker(new URL('./trainer.worker.ts', import.meta.url), { type: 'module' });
      worker.current = next;
      next.onmessage = ({ data }: MessageEvent<TrainingUpdate>) => {
        if (worker.current !== next) return;
        if (data.type === 'candidate') setProgress(data);
        if (data.type === 'live') setLive(data.value);
        if (data.type === 'replay') setBest(data.value);
        if (data.type === 'generation') {
          const { champion, ...reading } = data.value;
          setResult(champion);
          setHistory((previous) => [...previous, reading]);
        }
        if (data.type === 'paused') { setStatus('En pause'); setPausePending(false); }
        if (data.type === 'done') stop('Terminé');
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
    downloadText(`neat-${track.id}-${runConfig.seed}.json`, JSON.stringify({ schema: 1, algorithm: 'NEAT', source: 'simulation',
      circuit: track.id, season: track.season, config: runConfig, result }, null, 2), 'application/json');
  }

  const latest = history.at(-1);
  return <section className="training-lab" aria-labelledby="training-heading">
    <header className="training-heading"><div><p className="panel-label">Apprentissage autonome</p>
      <h2 id="training-heading">Laboratoire NEAT</h2></div><strong className="status-label" role="status">{status}</strong></header>
    <div className="training-grid">
      <div className="training-preview">
        <TrainingViewport key={run} track={track} live={live} best={best} />
        <dl className="training-metrics">
          <div><dt>Parcours du meilleur essai</dt><dd>{result ? distance.format(result.distance) : '—'}</dd></div>
          <div><dt>Tour du meilleur essai</dt><dd>{time(result?.lapTime)}</dd></div>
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
        {result && <dl className="training-network">
          <div><dt>Score du meilleur génome</dt><dd>{score.format(result.fitness)}</dd></div>
          <div><dt>Connexions actives</dt><dd>{result.genome.links.filter((link) => link.enabled).length}/{result.genome.links.length}</dd></div>
        </dl>}
        {latest && <details className="training-outcomes" open>
          <summary>Génération {latest.index} · motifs de fin</summary>
          <dl>{Object.entries(latest.outcomes).map(([end, count]) => (
            <div key={end}><dt>{trialEndLabels[end as TrialEnd]}</dt><dd>{count}/{latest.candidates}</dd></div>
          ))}</dl>
        </details>}
        {!!history.length && <div className="training-log">
          <table><caption>Résultats par génération</caption>
            <thead><tr><th>Gén.</th><th>Meilleure distance</th><th>Médiane</th><th>Tours</th></tr></thead>
            <tbody>{history.slice().reverse().map((line) => <tr key={line.index}><td>{line.index}</td>
              <td>{distance.format(line.best)}</td><td>{distance.format(line.median)}</td><td>{line.outcomes.lap ?? 0}</td></tr>)}</tbody>
          </table>
        </div>}
      </aside>
    </div>
  </section>;
}

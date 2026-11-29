import { lazy, Suspense, useRef, useState } from 'react';
import { useRaceAudio } from './audio/useRaceAudio';
import { CircuitView } from './CircuitView';
import { circuitNames, loadCircuit, type CircuitId } from './circuits';
import type { CircuitTrack } from './circuitMap';

const TrainingLab = lazy(() => import('./training/TrainingLab'));

export function CircuitExplorer({ initial }: { initial: CircuitTrack }) {
  const [track, setTrack] = useState(initial);
  const [selected, setSelected] = useState(initial.id);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState<'race' | 'training' | 'sandbox'>('race');
  const request = useRef(0);
  const audio = useRaceAudio();

  async function select(id: CircuitId) {
    const current = ++request.current;
    setSelected(id);
    setError(false);
    try {
      const circuit = await loadCircuit(id);
      if (current === request.current) setTrack(circuit);
    } catch {
      if (current === request.current) {
        setSelected(track.id);
        setError(true);
      }
    }
  }

  return (
    <>
      <div className="workspace-nav">
        <nav className="map-controls mode-controls" aria-label="Espace de travail">
          <button type="button" aria-pressed={mode === 'race'} onClick={() => setMode('race')}>Simulation</button>
          <button type="button" aria-pressed={mode === 'training'} onClick={() => setMode('training')}>Entraînement NEAT</button>
        </nav>
        <label className="circuit-choice map-circuit-choice">
          Circuit
          <select value={selected} onChange={(event) => void select(event.target.value as CircuitId)}>
            {Object.entries(circuitNames).map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">Le tracé demandé est indisponible.</p>}
      {mode === 'training' ? <Suspense fallback={<p role="status">Chargement du laboratoire…</p>}>
        <TrainingLab key={track.id} track={track} />
      </Suspense> : <CircuitView key={track.id + '-' + mode} track={track} audio={audio} sandbox={mode === 'sandbox'} />}
      {mode !== 'training' && <div className="map-controls secondary-mode">
        <button type="button" aria-pressed={mode === 'sandbox'} onClick={() => setMode(mode === 'sandbox' ? 'race' : 'sandbox')}>
          {mode === 'sandbox' ? 'Retour à la simulation' : 'Scénarios expérimentaux'}</button>
      </div>}
    </>
  );
}

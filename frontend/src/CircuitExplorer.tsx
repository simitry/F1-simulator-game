import { useRef, useState } from 'react';
import { useRaceAudio } from './audio/useRaceAudio';
import { CircuitView } from './CircuitView';
import { circuitNames, loadCircuit, type CircuitId } from './circuits';
import type { CircuitTrack } from './circuitMap';

export function CircuitExplorer({ initial }: { initial: CircuitTrack }) {
  const [track, setTrack] = useState(initial);
  const [selected, setSelected] = useState(initial.id);
  const [error, setError] = useState(false);
  const [sandbox, setSandbox] = useState(false);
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
      <div className="map-controls mode-controls" role="group" aria-label="Espace de travail">
        <button type="button" aria-pressed={!sandbox} onClick={() => setSandbox(false)}>Simulation</button>
        <button type="button" aria-pressed={sandbox} onClick={() => setSandbox(true)}>Sandbox</button>
      </div>
      <label className="circuit-choice map-circuit-choice">
        Circuit cartographié
        <select value={selected} onChange={(event) => void select(event.target.value as CircuitId)}>
          {Object.entries(circuitNames).map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
      </label>
      {error && <p role="alert">Le tracé demandé est indisponible.</p>}
      <CircuitView key={track.id + (sandbox ? '-sandbox' : '')} track={track} audio={audio} sandbox={sandbox} />
    </>
  );
}

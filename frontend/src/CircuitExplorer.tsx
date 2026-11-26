import { useRef, useState } from 'react';
import { useRaceAudio } from './audio/useRaceAudio';
import { CircuitView } from './CircuitView';
import { circuitNames, loadCircuit, type CircuitId } from './circuits';
import type { CircuitTrack } from './circuitMap';

export function CircuitExplorer({ initial }: { initial: CircuitTrack }) {
  const [track, setTrack] = useState(initial);
  const [selected, setSelected] = useState(initial.id);
  const [error, setError] = useState(false);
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
      <label className="circuit-choice map-circuit-choice">
        Circuit cartographié
        <select value={selected} onChange={(event) => void select(event.target.value as CircuitId)}>
          {Object.entries(circuitNames).map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
      </label>
      {error && <p role="alert">Le tracé demandé est indisponible.</p>}
      <CircuitView key={track.id} track={track} audio={audio} />
    </>
  );
}

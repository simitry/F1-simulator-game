import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { monzaCircuit } from './circuits';
import { monzaTelemetry } from './monzaTelemetry';
import { qualifyingDataset } from './qualifyingDataset';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Point de montage React introuvable.');
}

createRoot(root).render(
  <StrictMode>
    <App telemetry={monzaTelemetry} qualifying={qualifyingDataset} track={monzaCircuit} />
  </StrictMode>,
);

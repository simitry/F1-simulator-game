import { useMemo, useState } from 'react';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
type WeightFilter = 'all' | 'positive' | 'negative';

export function NetworkConnections({ weights, bias, values, sourceLabel, selection }: {
  weights: number[];
  bias: number;
  values: Float32Array;
  sourceLabel: (index: number) => string;
  selection: string;
}) {
  const [filter, setFilter] = useState<WeightFilter>('all');
  const [limit, setLimit] = useState(6);
  const connections = useMemo(() => weights.map((weight, index) => ({ weight, index }))
    .filter(({ weight }) => filter === 'all' ? weight !== 0 : filter === 'positive' ? weight > 0 : weight < 0)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, limit), [weights, filter, limit]);
  const magnitude = Math.max(0.01, ...weights.map(Math.abs));
  const sum = weights.reduce((total, weight, index) => total + weight * values[index], bias);
  const height = Math.max(120, 25 * (connections.length + 1));
  const center = height / 2;

  return (
    <>
      <div className="neural-filters">
        <label className="circuit-choice">Poids affichés
          <select value={filter} onChange={(event) => setFilter(event.target.value as WeightFilter)}>
            <option value="all">Par amplitude</option>
            <option value="positive">Positifs</option>
            <option value="negative">Négatifs</option>
          </select>
        </label>
        <label className="circuit-choice">Nombre maximal de connexions
          <select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
            {[6, 9, 12].map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
      </div>
      <p className="diagnostic-note">Biais {number.format(bias)} · somme pondérée estimée {number.format(sum)}</p>
      {connections.length ? <div className="network-connections">
        <svg viewBox={`0 0 370 ${height}`} role="img" aria-label={`Connexions entrantes vers ${selection}`}>
          {connections.map(({ weight, index }, row) => {
            const y = (row + 1) * height / (connections.length + 1);
            const positive = weight > 0;
            const color = positive ? '#75dbc7' : '#f29884';
            return <g key={index} data-weight-sign={positive ? 'positive' : 'negative'}>
              <path d={`M 115 ${y} C 173 ${y}, 213 ${center}, 276 ${center}`} fill="none" stroke={color}
                strokeWidth={1 + 4 * Math.abs(weight) / magnitude} strokeDasharray={positive ? undefined : '5 4'} />
              <circle cx="115" cy={y} r="3" fill={color} />
              <text x="104" y={y + 4} textAnchor="end">{sourceLabel(index)}</text>
            </g>;
          })}
          <circle cx="284" cy={center} r="8" fill="#91dfff" />
          <text x="299" y={center + 4}>{selection}</text>
        </svg>
        <table className="diagnostic-table network-weights">
          <thead><tr><th scope="col">Origine</th><th scope="col">Poids</th><th scope="col">Contribution</th></tr></thead>
          <tbody>{connections.map(({ weight, index }) => (
            <tr key={index} data-negative={weight < 0}><th scope="row">{sourceLabel(index)}</th>
              <td>{weight > 0 ? '+' : ''}{number.format(weight)}</td><td>{number.format(weight * values[index])}</td>
            </tr>
          ))}</tbody>
        </table>
      </div> : <p className="diagnostic-note">Aucun poids ne correspond à ce filtre.</p>}
    </>
  );
}

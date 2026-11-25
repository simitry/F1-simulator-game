interface QualifyingDriver {
  name: string;
  laps: number;
  display_lap: {
    lap_time_s: number;
    position_samples: number;
  };
}

interface ReportSession {
  circuit: string;
  name: string;
  trajectory_plot: string;
  drivers: Record<string, QualifyingDriver>;
}

interface QualifyingReport {
  dataset_id: string;
  season: number;
  input_latest_retrieved_at: string;
  rows: { laps: number; telemetry: number; positions: number };
  sessions: ReportSession[];
}

export interface QualifyingSession extends ReportSession {
  imageUrl: string;
}

export interface QualifyingDataset extends QualifyingReport {
  sessions: QualifyingSession[];
}

const reports = import.meta.glob<QualifyingReport>(
  '../../reports/local/qualifying-2024/*/coverage.json',
  { eager: true, import: 'default' },
);
const charts = import.meta.glob<string>(
  '../../reports/local/qualifying-2024/*/*.png',
  { eager: true, import: 'default', query: '?url' },
);

const latest = Object.entries(reports)
  .sort(([, left], [, right]) => right.input_latest_retrieved_at.localeCompare(left.input_latest_retrieved_at))
  .find(([path, report]) => (
    report.sessions.length > 0
    && report.sessions.every(({ trajectory_plot }) => charts[path.replace('coverage.json', trajectory_plot)])
  ));

export const qualifyingDataset: QualifyingDataset | undefined = latest
  ? {
      ...latest[1],
      sessions: latest[1].sessions.map((session) => ({
        ...session,
        imageUrl: charts[latest[0].replace('coverage.json', session.trajectory_plot)],
      })),
    }
  : undefined;

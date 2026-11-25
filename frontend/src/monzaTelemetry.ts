interface DriverResult {
  name: string;
  lap_time_s: number;
  samples: number;
}

interface MonzaReport {
  source: string;
  drivers: Record<string, DriverResult>;
}

export interface MonzaTelemetry extends MonzaReport {
  imageUrl: string;
}

const reports = import.meta.glob<MonzaReport>(
  '../../reports/local/monza-openf1/*/summary.json',
  { eager: true, import: 'default' },
);
const charts = import.meta.glob<string>(
  '../../reports/local/monza-openf1/*/telemetry.png',
  { eager: true, import: 'default', query: '?url' },
);

const latestReport = Object.keys(reports)
  .sort()
  .reverse()
  .find((path) => charts[path.replace('summary.json', 'telemetry.png')]);

export const monzaTelemetry: MonzaTelemetry | undefined = latestReport
  ? {
      ...reports[latestReport],
      imageUrl: charts[latestReport.replace('summary.json', 'telemetry.png')],
    }
  : undefined;

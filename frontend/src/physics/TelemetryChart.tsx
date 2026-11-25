import { useEffect, useEffectEvent, useRef } from 'react';
import type { VehicleSnapshot } from './wasmTypes';

export interface Series {
  label: string;
  color: string;
  value: (sample: VehicleSnapshot) => number;
}

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const time = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function TelemetryChart({ title, unit, samples, series, min, max }: {
  title: string;
  unit: string;
  samples: VehicleSnapshot[];
  series: Series[];
  min: number;
  max: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draw = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!context || width <= 60 || height <= 40 || samples.length === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelsWide = Math.round(width * ratio);
    const pixelsHigh = Math.round(height * ratio);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const left = 35;
    const right = width - 18;
    const top = 12;
    const bottom = height - 26;
    const start = samples[0].time;
    const end = Math.max(start + 1, samples[samples.length - 1].time);
    const step = (max - min) / 4;
    const atX = (time: number) => left + (right - left) * (time - start) / (end - start);
    const atY = (value: number) => bottom - (bottom - top) * (value - min) / (max - min);
    context.font = '11px system-ui';
    context.fillStyle = '#b8c8d2';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    context.lineWidth = 1;
    for (let index = 0; index <= 4; index++) {
      const value = min + index * step;
      const y = atY(value);
      context.strokeStyle = value === 0 ? '#5b6c76' : '#34424a';
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.fillText(number.format(value), left - 5, y);
    }
    context.textAlign = 'center';
    context.fillText(`${time.format(start)} s`, left, height - 9);
    context.fillText(`${time.format(end)} s`, right - 4, height - 9);

    for (const channel of series) {
      context.strokeStyle = channel.color;
      context.fillStyle = channel.color;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(atX(start), atY(channel.value(samples[0])));
      for (const sample of samples) context.lineTo(atX(sample.time), atY(channel.value(sample)));
      context.stroke();
      const last = samples[samples.length - 1];
      context.beginPath();
      context.arc(atX(last.time), atY(channel.value(last)), 2.5, 0, Math.PI * 2);
      context.fill();
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { draw(); }, [samples, series, min, max]);

  return (
    <figure className="diagnostic-chart">
      <figcaption>{title} <span>({unit})</span></figcaption>
      <canvas ref={canvasRef} role="img" aria-label={`${title} en fonction du temps, en ${unit}`} />
      <ul className="diagnostic-legend">
        {series.map((channel) => (
          <li key={channel.label}>
            <span style={{ background: channel.color }} aria-hidden="true" />{channel.label}
          </li>
        ))}
      </ul>
    </figure>
  );
}

import type { MapView, Point } from '../circuitMap';
import { diagnosticVectors, vectorScale } from './diagnosticVectors';
import type { VehicleSnapshot } from './wasmTypes';

export function drawDiagnostics(
  context: CanvasRenderingContext2D,
  project: (point: Point) => [number, number],
  metersToPixels: number,
  vehicle: VehicleSnapshot,
  { history, layers, scale, reference }: NonNullable<MapView['diagnostics']>,
) {
  const origin = project([vehicle.x, vehicle.y]);
  const contact = vehicle.contact;

  function dot(point: Point, radius: number, color: string) {
    context.beginPath();
    context.arc(point[0], point[1], radius, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
  }

  function segment(start: Point, end: Point, color: string, width = 1) {
    context.beginPath();
    context.moveTo(start[0], start[1]);
    context.lineTo(end[0], end[1]);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function arrow(start: Point, dx: number, dy: number, color: string) {
    const length = Math.hypot(dx, dy);
    if (length < 2) return;
    const [x, y] = [start[0] + dx, start[1] + dy];
    const head = Math.min(6, length / 2);
    const [u, v] = [head * dx / length, head * dy / length];
    segment(start, [x, y], color, 1.8);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x - u - v * 0.5, y - v + u * 0.5);
    context.lineTo(x - u + v * 0.5, y - v - u * 0.5);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  }

  context.save();
  if (layers.trajectory && history.length > 0) {
    context.beginPath();
    context.moveTo(...project([history[0].x, history[0].y]));
    for (const sample of history) context.lineTo(...project([sample.x, sample.y]));
    context.lineTo(...origin);
    context.strokeStyle = '#46f1dc';
    context.lineWidth = 2.2;
    context.stroke();
    if (reference) {
      const target = project(reference.target);
      const nearest = project(reference.projection);
      context.setLineDash([3, 3]);
      segment(origin, target, '#cfadff', 1.5);
      context.setLineDash([]);
      dot(nearest, 2.5, '#f4f8fb');
      dot(target, 3.5, '#cfadff');
    }
  }

  if (layers.sensors) {
    for (const ray of vehicle.rays) {
      const bearing = vehicle.heading + ray.angle;
      const end = project([
        vehicle.x + ray.distance * Math.cos(bearing), vehicle.y + ray.distance * Math.sin(bearing),
      ]);
      const color = ray.opponent !== undefined ? '#ffbc70' : '#8fdcff';
      segment(origin, end, ray.hit ? color : '#597181');
      if (ray.hit) dot(end, 2, color);
    }
  }

  if (layers.boundaries) {
    context.beginPath();
    context.arc(...origin, vehicle.collisionRadius * metersToPixels, 0, 2 * Math.PI);
    context.strokeStyle = contact ? '#ff7575' : '#ffd08a';
    context.lineWidth = 1;
    context.stroke();
    if (contact) {
      const point = project([contact.x, contact.y]);
      dot(point, 3.5, '#ff7575');
      arrow(point, 16 * contact.normalX, -16 * contact.normalY, '#f4f8fb');
      if (layers.vectors) {
        const factor = 28 * scale / vectorScale['N·s'];
        arrow(point, contact.impulseX * factor, -contact.impulseY * factor, '#ff7575');
      }
    }
  }

  if (layers.vectors) {
    const cosine = Math.cos(vehicle.heading);
    const sine = Math.sin(vehicle.heading);
    for (const vector of diagnosticVectors(vehicle)) {
      const start = project([vehicle.x + vector.axle * cosine, vehicle.y + vector.axle * sine]);
      const factor = 28 * scale / vectorScale[vector.unit];
      arrow(start, factor * (vector.x * cosine - vector.y * sine), -factor * (vector.x * sine + vector.y * cosine), vector.color);
    }
  }
  context.restore();
}

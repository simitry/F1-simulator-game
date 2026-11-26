import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three';
import type { MapView, Point } from '../circuitMap';
import { diagnosticVectors, vectorScale } from '../physics/diagnosticVectors';
import type { VehicleSnapshot } from '../physics/wasmTypes';

export function buildSceneDiagnostics(datum = 0) {
  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array(1400 * 3), 3).setUsage(DynamicDrawUsage);
  const colors = new Float32BufferAttribute(new Float32Array(1400 * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const lines = new LineSegments(geometry, new LineBasicMaterial({ vertexColors: true }));
  lines.frustumCulled = false;
  const tint = new Color();

  function draw(vehicle: VehicleSnapshot, diagnostics: MapView['diagnostics']) {
    lines.visible = Boolean(diagnostics);
    if (!diagnostics) return;
    const { layers, scale, history, reference } = diagnostics;
    const origin = [vehicle.x, vehicle.y];
    const surface = (sample: VehicleSnapshot) => sample.road ? sample.road.elevation - datum : 0;
    const ground = surface(vehicle);
    let count = 0;
    function line(a: Point, b: Point, color: string, height: number, first = ground, last = first) {
      tint.set(color);
      positions.setXYZ(count, a[0], first + height, -a[1]);
      colors.setXYZ(count++, tint.r, tint.g, tint.b);
      positions.setXYZ(count, b[0], last + height, -b[1]);
      colors.setXYZ(count++, tint.r, tint.g, tint.b);
    }

    if (layers.trajectory && history.length) {
      let previous: Point = [history[0].x, history[0].y];
      let previousHeight = surface(history[0]);
      for (const sample of history) {
        const point = [sample.x, sample.y];
        const height = surface(sample);
        line(previous, point, '#63dbc1', 0.065, previousHeight, height);
        previous = point;
        previousHeight = height;
      }
      line(previous, origin, '#63dbc1', 0.065, previousHeight, ground);
      if (reference) line(origin, reference.target, '#cfadff', 0.19);
    }
    if (layers.sensors) {
      for (const ray of vehicle.rays) {
        const angle = vehicle.heading + ray.angle;
        line(origin, [origin[0] + ray.distance * Math.cos(angle), origin[1] + ray.distance * Math.sin(angle)],
          ray.opponent !== undefined ? '#ffbc70' : ray.hit ? '#bae6fa' : '#7a9ca8', 0.16);
      }
    }
    if (layers.boundaries) {
      const circle = Array.from({ length: 25 }, (_, i) => {
        const angle = i * Math.PI / 12;
        return [origin[0] + vehicle.collisionRadius * Math.cos(angle), origin[1] + vehicle.collisionRadius * Math.sin(angle)];
      });
      for (let i = 0; i < 24; i++) line(circle[i], circle[i + 1], vehicle.contact ? '#ff7575' : '#ffd08a', 0.15);
      const { contact } = vehicle;
      if (contact) {
        const point = [contact.x, contact.y];
        line(point, [contact.x + 3 * contact.normalX, contact.y + 3 * contact.normalY], '#ff7575', 0.42);
        if (layers.vectors) {
          const length = 6 * scale / vectorScale['N·s'];
          line(point, [contact.x + contact.impulseX * length, contact.y + contact.impulseY * length], '#ffa993', 0.42);
        }
      }
    }
    if (layers.vectors) {
      const cos = Math.cos(vehicle.heading);
      const sin = Math.sin(vehicle.heading);
      for (const vector of diagnosticVectors(vehicle)) {
        const start = [origin[0] + vector.axle * cos, origin[1] + vector.axle * sin];
        const length = 6 * scale / vectorScale[vector.unit];
        line(start, [start[0] + (vector.x * cos - vector.y * sin) * length,
          start[1] + (vector.x * sin + vector.y * cos) * length], vector.color, 0.43);
      }
    }
    geometry.setDrawRange(0, count);
    positions.needsUpdate = true;
    colors.needsUpdate = true;
  }
  return { lines, draw };
}

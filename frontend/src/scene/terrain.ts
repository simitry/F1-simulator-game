import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshLambertMaterial } from 'three';
import type { CircuitTrack, Point } from '../circuitMap';

export function buildTerrain(track: CircuitTrack) {
  if (!track.elevation) return undefined;
  const { terrain, road_m, pit_m } = track.elevation;
  const { east_m: east, north_m: north, step_m: step, cols, heights_dm } = terrain;
  const rows = heights_dm.length / cols;
  const heights = heights_dm.map((height) => height / 10);
  const corrections = heights.map(() => Infinity);
  const radius = step * 1.1;

  function clearRoad(points: Point[], elevations: number[]) {
    for (const [i, [x, y]] of points.entries()) {
      const col = Math.round((x - east) / step);
      const row = Math.round((y - north) / step);
      for (let j = Math.max(0, row - 2); j <= Math.min(rows - 1, row + 2); j++) {
        for (let k = Math.max(0, col - 2); k <= Math.min(cols - 1, col + 2); k++) {
          const distance = Math.hypot(east + k * step - x, north + j * step - y);
          if (distance > radius) continue;
          const index = j * cols + k;
          corrections[index] = Math.min(corrections[index], elevations[i] - 0.32 + 0.04 * distance);
        }
      }
    }
  }

  clearRoad(track.geometry.centerline, road_m);
  clearRoad(track.pit_lane.centerline, pit_m);
  heights.forEach((height, index) => { heights[index] = Math.min(height, corrections[index]); });
  const points: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const green = new Color('#536448');
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      points.push(east + col * step, heights[index], -(north + row * step));
      const shade = 0.91 + 0.07 * Math.sin(row * 0.9) * Math.sin(col * 0.7) + 0.06 * Math.sin(index * 0.81);
      colors.push(green.r * shade, green.g * shade, green.b * shade);
      if (col + 1 < cols && row + 1 < rows) indices.push(index, index + 1, index + cols, index + 1, index + cols + 1, index + cols);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    mesh: new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true })),
    height(x: number, y: number) {
      const u = (x - east) / step;
      const v = (y - north) / step;
      const col = Math.min(cols - 2, Math.max(0, Math.floor(u)));
      const row = Math.min(rows - 2, Math.max(0, Math.floor(v)));
      const a = u - col;
      const b = v - row;
      const index = row * cols + col;
      return a + b <= 1
        ? (1 - a - b) * heights[index] + a * heights[index + 1] + b * heights[index + cols]
        : (a + b - 1) * heights[index + cols + 1] + (1 - b) * heights[index + 1] + (1 - a) * heights[index + cols];
    },
  };
}

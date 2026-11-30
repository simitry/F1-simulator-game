import { BufferGeometry, Color, Float32BufferAttribute, Mesh } from 'three';
import type { CircuitElevation, CircuitTrack } from '../circuitMap';
import { groundMaterial } from './groundMaterial';
import { buildTrackSurface } from './trackMeshes';

type SurfaceVertex = { u: number; v: number; y: number };
const clearance = 0.16;

function clipFace(vertices: SurfaceVertex[], distance: (point: SurfaceVertex) => number) {
  if (!vertices.length) return vertices;
  const clipped: SurfaceVertex[] = [];
  let previous = vertices.at(-1)!;
  let from = distance(previous);
  for (const point of vertices) {
    const to = distance(point);
    if ((from < 0) !== (to < 0)) {
      const ratio = from / (from - to);
      clipped.push({ u: previous.u + ratio * (point.u - previous.u), v: previous.v + ratio * (point.v - previous.v),
        y: previous.y + ratio * (point.y - previous.y) });
    }
    if (to >= 0) clipped.push(point);
    from = to;
    previous = point;
  }
  return clipped;
}

function triangleHeight(heights: number[], index: number, cols: number, u: number, v: number, upper: boolean) {
  return upper ? (u + v - 1) * heights[index + cols + 1] + (1 - v) * heights[index + 1] + (1 - u) * heights[index + cols]
    : (1 - u - v) * heights[index] + u * heights[index + 1] + v * heights[index + cols];
}

function clearSurface(terrain: CircuitElevation['terrain'], heights: number[], positions: readonly number[]) {
  const { east_m: east, north_m: north, step_m: step, cols, heights_dm } = terrain;
  const rows = heights_dm.length / cols;
  for (let offset = 0; offset < positions.length; offset += 9) {
    const face = [offset, offset + 3, offset + 6].map((i) => ({
      u: (positions[i] - east) / step, v: (-positions[i + 2] - north) / step, y: positions[i + 1],
    }));
    const columns = face.map(({ u }) => u);
    const lines = face.map(({ v }) => v);
    const colMax = Math.min(cols - 2, Math.floor(Math.max(...columns)));
    const rowMax = Math.min(rows - 2, Math.floor(Math.max(...lines)));
    for (let row = Math.max(0, Math.floor(Math.min(...lines))); row <= rowMax; row++) {
      const band = clipFace(clipFace(face, ({ v }) => v - row), ({ v }) => row + 1 - v);
      for (let col = Math.max(0, Math.floor(Math.min(...columns))); col <= colMax; col++) {
        const cell = clipFace(clipFace(band, ({ u }) => u - col), ({ u }) => col + 1 - u);
        if (!cell.length) continue;
        const index = row * cols + col;
        for (const upper of [false, true]) {
          const overlap = clipFace(cell, ({ u, v }) => (upper ? 1 : -1) * (u + v - col - row - 1));
          // The height difference is linear over the overlap, so its maximum is at a vertex.
          const excess = Math.max(0, ...overlap.map(({ u, v, y }) => triangleHeight(heights, index, cols, u - col, v - row, upper) - y + clearance));
          if (excess > 0) {
            heights[index + 1] -= excess;
            heights[index + cols] -= excess;
            heights[upper ? index + cols + 1 : index] -= excess;
          }
        }
      }
    }
  }
}

export function buildTerrain(track: CircuitTrack, surface?: readonly number[]) {
  if (!track.elevation) return undefined;
  const { terrain } = track.elevation;
  const { east_m: east, north_m: north, step_m: step, cols, heights_dm } = terrain;
  const rows = heights_dm.length / cols;
  const heights = heights_dm.map((height) => height / 10);
  clearSurface(terrain, heights, surface ?? buildTrackSurface(track, Boolean(track.night)).triangles);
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
    mesh: new Mesh(geometry, groundMaterial()),
    height(x: number, y: number) {
      const u = (x - east) / step;
      const v = (y - north) / step;
      const col = Math.min(cols - 2, Math.max(0, Math.floor(u)));
      const row = Math.min(rows - 2, Math.max(0, Math.floor(v)));
      const a = u - col;
      const b = v - row;
      const index = row * cols + col;
      return triangleHeight(heights, index, cols, a, b, a + b > 1);
    },
  };
}

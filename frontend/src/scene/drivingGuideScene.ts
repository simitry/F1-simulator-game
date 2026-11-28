import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial } from 'three';
import type { CircuitTrack } from '../circuitMap';
import type { GuidePoint } from '../physics/drivingGuide';
import { roadHeight } from '../physics/roadProfile';

export function buildGuideMesh(track: CircuitTrack) {
  const geometry = new BufferGeometry();
  const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.82, depthWrite: false });
  const xyz = new BufferAttribute(new Float32Array(27 * 6 * 3), 3).setUsage(DynamicDrawUsage);
  const rgb = new BufferAttribute(new Float32Array(27 * 6 * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', xyz);
  geometry.setAttribute('color', rgb);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const color = new Color();
  return {
    mesh,
    update(points?: GuidePoint[]) {
      mesh.visible = Boolean(points?.length);
      if (!points?.length) return;
      let cursor = 0;
      const edges = points.map(({ station, point }, i) => {
        const previous = points[Math.max(0, i - 1)].point;
        const next = points[Math.min(points.length - 1, i + 1)].point;
        const dx = next[0] - previous[0], dy = next[1] - previous[1];
        const width = 0.24 / Math.max(0.1, Math.hypot(dx, dy));
        return { point, y: roadHeight(track, station) + 0.079, ox: -dy * width, oz: -dx * width };
      });
      for (let i = 0; i < edges.length - 1; i++) {
        color.set(points[i + 1].color);
        const a = edges[i], b = edges[i + 1];
        for (const [end, side] of [[a, -1], [a, 1], [b, -1], [b, -1], [a, 1], [b, 1]] as const) {
          xyz.setXYZ(cursor, end.point[0] + side * end.ox, end.y, -end.point[1] + side * end.oz);
          rgb.setXYZ(cursor++, color.r, color.g, color.b);
        }
      }
      geometry.setDrawRange(0, cursor);
      xyz.needsUpdate = true;
      rgb.needsUpdate = true;
    },
  };
}

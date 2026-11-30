type Vertex = { x: number; y: number; height: number };
type Face = { a: Vertex; b: Vertex; c: Vertex; left: number; right: number; bottom: number; top: number };
type Contact = { gap: number; height: number };

const cellSize = 24;
const cell = (value: number) => Math.floor(value / cellSize);

function closestEdge(a: Vertex, b: Vertex, x: number, y: number): Contact {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { gap: (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2, height: a.height + t * (b.height - a.height) };
}

export class SurfaceSampler {
  private readonly faces = new Map<string, Face[]>();

  constructor(positions: readonly number[], private readonly reach: number) {
    for (let offset = 0; offset < positions.length; offset += 9) {
      const [a, b, c] = [offset, offset + 3, offset + 6].map((i) => ({ x: positions[i], y: -positions[i + 2], height: positions[i + 1] }));
      const face = { a, b, c, left: Math.min(a.x, b.x, c.x), right: Math.max(a.x, b.x, c.x),
        bottom: Math.min(a.y, b.y, c.y), top: Math.max(a.y, b.y, c.y) };
      for (let u = cell(face.left - reach); u <= cell(face.right + reach); u++) {
        for (let v = cell(face.bottom - reach); v <= cell(face.top + reach); v++) {
          const key = `${u}:${v}`;
          const faces = this.faces.get(key);
          if (faces) faces.push(face);
          else this.faces.set(key, [face]);
        }
      }
    }
  }

  nearest(x: number, y: number) {
    const faces = this.faces.get(`${cell(x)}:${cell(y)}`);
    if (!faces) return;
    let best: Contact | undefined;
    let limit = this.reach ** 2;
    for (const { a, b, c, left, right, bottom, top } of faces) {
      if (Math.max(left - x, x - right, 0) ** 2 + Math.max(bottom - y, y - top, 0) ** 2 > limit) continue;
      const ax = b.x - a.x, ay = b.y - a.y, bx = c.x - a.x, by = c.y - a.y;
      const area = ax * by - ay * bx;
      if (Math.abs(area) < 1e-7) continue;
      const t = ((x - a.x) * by - (y - a.y) * bx) / area;
      const s = (ax * (y - a.y) - ay * (x - a.x)) / area;
      if (t >= 0 && s >= 0 && t + s <= 1) {
        const height = a.height + t * (b.height - a.height) + s * (c.height - a.height);
        if (!best || limit > 0 || height < best.height) best = { gap: 0, height };
        limit = 0;
      } else if (limit > 0) {
        for (const edge of [closestEdge(a, b, x, y), closestEdge(b, c, x, y), closestEdge(c, a, x, y)]) {
          if (edge.gap > limit) continue;
          best = edge;
          limit = edge.gap;
        }
      }
    }
    if (best) return { distance: Math.sqrt(best.gap), height: best.height };
  }
}

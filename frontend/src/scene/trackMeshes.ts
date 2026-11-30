import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, MeshStandardMaterial,
} from 'three';
import type { CircuitTrack, Point } from '../circuitMap';
import { roadHeight } from '../physics/roadProfile';
import { pitLaneFor } from '../physics/pitLane';
import { lateralPoint, trackSurroundings } from '../trackSurroundings';
import { pitEntryMarking, pitEntryPaint } from '../pitEntryMarking';
import { SurfaceSampler } from './surfaceSampler';

type SegmentColor = (index: number) => Color | undefined;
type RoadWeather = { wetness: { value: number }; intensity: { value: number }; time: { value: number } };
type ElevationFit = (point: Point, height: number) => number;

class MeshStrip {
  private positions: number[] = [];
  private colors: number[] = [];
  private pavement: number[] = [];

  get triangles(): readonly number[] { return this.positions; }

  quad(a: Point, b: Point, c: Point, d: Point, low: number, high: number, color: Color, start = 0, end = start, paved = false,
    fit?: ElevationFit) {
    const corners = [a, b, c, b, d, c];
    const elevations = [start + low, start + high, end + low, start + high, end + high, end + low];
    for (const [index, point] of corners.entries()) {
      this.positions.push(point[0], fit?.(point, elevations[index]) ?? elevations[index], -point[1]);
      this.colors.push(color.r, color.g, color.b);
      this.pavement.push(Number(paved));
    }
  }

  ribbon(first: Point[], second: Point[], height: number, color: SegmentColor, upperHeight = height, elevations?: number[], paved = false,
    fit?: ElevationFit) {
    for (let i = 0; i < first.length - 1; i++) {
      const paint = color(i);
      if (paint) this.quad(first[i], second[i], first[i + 1], second[i + 1], height, upperHeight, paint,
        elevations?.[i], elevations?.[i + 1], paved, fit);
    }
  }

  mesh(weather?: RoadWeather, smooth = false) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    if (smooth) {
      const normals = geometry.getAttribute('normal');
      const shared = new Map<string, number[]>();
      const keys: string[] = [];
      for (let i = 0; i < normals.count; i++) {
        const offset = i * 3;
        const key = `${Math.round(this.positions[offset] * 1000)}:${Math.round(this.positions[offset + 1] * 1000)}:${Math.round(this.positions[offset + 2] * 1000)}`;
        keys.push(key);
        const direction = normals.getY(i) < 0 ? -1 : 1;
        const sum = shared.get(key) ?? [0, 0, 0];
        sum[0] += direction * normals.getX(i);
        sum[1] += direction * normals.getY(i);
        sum[2] += direction * normals.getZ(i);
        shared.set(key, sum);
      }
      keys.forEach((key, i) => {
        const [x, y, z] = shared.get(key)!;
        const norm = Math.hypot(x, y, z);
        if (norm > 1e-6) {
          const scale = (normals.getY(i) < 0 ? -1 : 1) / norm;
          normals.setXYZ(i, x * scale, y * scale, z * scale);
        }
      });
    }
    if (!weather) return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
    geometry.setAttribute('pavement', new Float32BufferAttribute(this.pavement, 1));
    const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.91 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.trackWetness = weather.wetness;
      shader.uniforms.trackRain = weather.intensity;
      shader.uniforms.trackTime = weather.time;
      shader.vertexShader = 'attribute float pavement; varying vec3 trackSurface;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        trackSurface = vec3(position.xz, pavement);
      `);
      shader.fragmentShader = `
        uniform float trackWetness;
        uniform float trackRain;
        uniform float trackTime;
        varying vec3 trackSurface;
        float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float roadNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(roadHash(i), roadHash(i + vec2(1., 0.)), f.x),
            mix(roadHash(i + vec2(0., 1.)), roadHash(i + 1.), f.x), f.y);
        }
        float impactGlint(vec2 point, float footprint) {
          vec2 grid = point * 3.1;
          vec2 cell = floor(grid);
          float clock = trackTime * mix(0.84, 1.39, roadHash(cell + 21.3)) + roadHash(cell + 5.9);
          float age = fract(clock);
          vec2 event = cell + 13.17 * floor(clock);
          vec2 origin = mix(vec2(0.23), vec2(0.77), vec2(roadHash(event), roadHash(event + 9.1)));
          float radius = length(fract(grid) - origin) / 3.1;
          float wave = 0.010 + 0.20 * age;
          float width = clamp(footprint * 0.60, 0.004, 0.022);
          float ring = 1.0 - smoothstep(width * 0.35, width, abs(radius - wave));
          float splash = (1.0 - smoothstep(0.007, 0.026, radius)) * (1.0 - smoothstep(0.01, 0.09, age));
          float fallsHere = smoothstep(0.0, 0.12, trackRain - roadHash(event + 3.3));
          return fallsHere * (ring * (1.0 - smoothstep(0.04, 0.26, age)) + 0.65 * splash);
        }
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 surfacePoint = trackSurface.xy;
        float grain = mix(0.81, 1.24, roadNoise(surfacePoint * 15.0));
        grain = mix(grain, 1.0, smoothstep(0.03, 0.19, length(fwidth(surfacePoint))));
        float patches = roadNoise(surfacePoint * vec2(0.45, 0.31));
        float wet = trackWetness * trackSurface.z;
        float film = wet * smoothstep(0.20, 0.78, patches + wet * 0.32);
        diffuseColor.rgb *= mix(1.0, grain * mix(0.90, 1.13, patches), trackSurface.z);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.49, 0.60, 0.72), wet * (0.72 + 0.28 * patches));
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor *= 1.0 - 0.83 * film;
      `).replace('#include <opaque_fragment>', `
        float glancing = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.8);
        outgoingLight += vec3(0.20, 0.25, 0.31) * film * glancing * 0.37;
        float footprint = length(fwidth(surfacePoint));
        if (trackRain >= 0.02 && trackSurface.z > 0.5 && footprint < 0.13) {
          float impact = impactGlint(surfacePoint, footprint) * (1.0 - smoothstep(0.035, 0.13, footprint));
          outgoingLight += vec3(0.24, 0.30, 0.35) * impact * (0.09 + 0.37 * wet) * (0.44 + 0.56 * glancing);
        }
        #include <opaque_fragment>
      `);
    };
    return new Mesh(geometry, material);
  }
}

function offsetBoundary(center: Point[], boundary: Point[], offset: number): Point[] {
  return boundary.map((point, index) => lateralPoint(center[index], point, offset));
}

export function clearOf(points: Point[], x: number, y: number, distance: number) {
  return points.every((point) => (point[0] - x) ** 2 + (point[1] - y) ** 2 >= distance ** 2);
}

function addGate(strips: MeshStrip, gate: CircuitTrack['control_line'], finish: boolean, height: number, fit?: ElevationFit) {
  const dx = (gate.right[0] - gate.left[0]) / 14;
  const dy = (gate.right[1] - gate.left[1]) / 14;
  const length = Math.hypot(dx, dy);
  const rx = -dy / length * 0.6;
  const ry = dx / length * 0.6;
  const white = new Color('#ece7d7');
  const dark = new Color('#181b20');
  for (let row = 0; row < (finish ? 2 : 1); row++) {
    for (let column = 0; column < 14; column++) {
      const x = gate.left[0] + dx * column + rx * row;
      const y = gate.left[1] + dy * column + ry * row;
      strips.quad([x, y], [x + dx, y + dy], [x + rx, y + ry], [x + rx + dx, y + ry + dy],
        0.049, 0.049, finish && (column + row) % 2 ? dark : white, height, height, false, fit);
    }
  }
}

export function buildTrackSurface(track: CircuitTrack, night: boolean) {
  const { centerline, left_boundary: left, right_boundary: right, stations_m, curvature_per_m } = track.geometry;
  const pit = track.pit_lane.centerline;
  const roadElevation = track.elevation?.road_m;
  const spa = track.id === 'spa' && Boolean(roadElevation);
  const asphalt = new Color(night ? '#3f4b61' : '#383e43');
  const asphaltVariation = new Color(night ? '#404d63' : '#3a4045');
  const paint = new Color('#e6e2d7');
  const red = new Color(night ? '#ea5046' : '#d84235');
  const shoulder = new Color(night ? '#414d61' : '#617265');
  const runoff = new Color(night ? '#58657b' : '#777973');
  const britishVerge = new Color('#427761');
  const pavedRunoff = new Color('#676f78');
  const gravel = [new Color('#a9987e'), new Color('#b2a28a'), new Color('#a3927a')];
  const surroundings = trackSurroundings(track);
  const strip = new MeshStrip();
  const complex = track.id === 'silverstone' ? track.focusSection : undefined;
  const inComplex = (index: number) => complex !== undefined
    && stations_m[index] >= complex.start_m && stations_m[index] < complex.end_m;

  strip.ribbon(left, right, 0.022, (index) => spa || index % 9 < 4 ? asphalt : asphaltVariation, undefined, roadElevation, true);
  const mainDeck = spa ? new SurfaceSampler(strip.triangles, 10) : undefined;
  let pitDeck: SurfaceSampler | undefined;
  if (pit.length > 1) {
    const lane = pitLaneFor(track);
    const { points, left: pitLeft, right: pitRight, elevations } = lane.surface;
    const from = strip.triangles.length;
    if (mainDeck) {
      const fitPit: ElevationFit = ([x, y], height) => {
        const road = mainDeck.nearest(x, y);
        if (!road) return height;
        const t = road.distance / 10;
        const blend = t * t * (3 - 2 * t);
        return height * blend + (road.height + .038) * (1 - blend);
      };
      let band = pitLeft;
      for (let i = 1; i <= 5; i++) {
        const next = i === 5 ? pitRight : pitLeft.map(([x, y], j) =>
          [x + (pitRight[j][0] - x) * i / 5, y + (pitRight[j][1] - y) * i / 5]);
        strip.ribbon(band, next, .018, () => asphalt, undefined, elevations, true, fitPit);
        band = next;
      }
    } else strip.ribbon(pitLeft, pitRight, 0.018, () => asphaltVariation, undefined, elevations, true);
    const deck = spa ? new SurfaceSampler(strip.triangles.slice(from), 1) : undefined;
    pitDeck = deck;
    const entry = pitEntryMarking(track);
    const entryPaint = new Color(pitEntryPaint);
    const fitPaint: ElevationFit | undefined = deck && (([x, y], height) => {
      const road = deck.nearest(x, y);
      return road ? road.height + .025 : height;
    });
    const fitEntry: ElevationFit = ([x, y], height) => {
      const surfaces = [mainDeck?.nearest(x, y), deck?.nearest(x, y)];
      const levels = surfaces.flatMap((surface) => surface && surface.distance < .03 ? [surface.height] : []);
      return Math.max(height, ...levels) + .055;
    };
    for (const edge of [pitLeft, pitRight]) {
      strip.ribbon(edge, offsetBoundary(points, edge, -0.13), 0.039, (i) => {
        if (entry?.divider.edge === edge && i >= entry.divider.from && i < entry.divider.to) return;
        if (mainDeck && [edge[i], edge[i + 1]].some(([x, y]) => (mainDeck.nearest(x, y)?.distance ?? Infinity) < .4)) return;
        return paint;
      }, undefined, elevations, false, fitPaint);
    }
    if (entry) {
      const { edge, from, to } = entry.divider;
      strip.ribbon(edge, offsetBoundary(points, edge, -.30), 0, (i) => i >= from && i < to && (i - from) % 2 === 0
        ? entryPaint : undefined, undefined, undefined, false, fitEntry);
      for (const [a, b, c, d] of entry.arrows) strip.quad(a, b, c, d, 0, 0, entryPaint, 0, 0, false, fitEntry);
    }
    for (const { outline, elevation, accent } of lane.garages) {
      const color = new Color(accent).lerp(paint, 0.58);
      for (const [index, first] of outline.entries()) {
        const next = outline[(index + 1) % outline.length];
        const dx = next[0] - first[0], dy = next[1] - first[1];
        const width = 0.12 / Math.hypot(dx, dy);
        const inside = (point: Point) => [point[0] - dy * width, point[1] + dx * width];
        strip.quad(first, inside(first), next, inside(next), 0.076, 0.076, color, elevation, elevation, false, fitPaint);
      }
    }
  }
  for (const [sideIndex, side] of [left, right].entries()) {
    const sign = sideIndex === 0 ? 1 : -1;
    const meetsPit = (edge: Point[], index: number) => pitDeck && [edge[index], edge[index + 1]]
      .some(([x, y]) => (pitDeck.nearest(x, y)?.distance ?? Infinity) < .12);
    const verge = offsetBoundary(centerline, side, 1.7);
    strip.ribbon(side, verge, 0.012, (index) => inComplex(index) ? britishVerge : shoulder, undefined, roadElevation, night);
    const outside = offsetBoundary(centerline, side, 5.5);
    const broad = offsetBoundary(centerline, side, 9.1);
    const detail = surroundings.runoff[sideIndex];
    const runoffEnd = outside.map((point, index) => detail[index]
      ? lateralPoint(centerline[index], side[index], detail[index].width) : inComplex(index) ? broad[index] : point);
    strip.ribbon(verge, runoffEnd, 0.009, (index) => {
      if (meetsPit(verge, index) || meetsPit(runoffEnd, index)) return undefined;
      if (detail[index] && detail[index + 1]) return detail[index].material === 'paved' ? pavedRunoff : undefined;
      if (detail[index] || detail[index + 1] || night) return undefined;
      const [x, y] = outside[index];
      const threshold = inComplex(index) ? 0.0038 : 0.009;
      return -sign * curvature_per_m[index] > threshold && clearOf(pit, x, y, 5)
        ? inComplex(index) ? pavedRunoff : runoff : undefined;
    }, undefined, roadElevation, true);
    strip.ribbon(verge, runoffEnd, 0.012, (index) => detail[index]?.material === 'gravel' && detail[index + 1]?.material === 'gravel'
      ? gravel[spa ? 0 : (index * 7 + Math.floor(index / 3)) % gravel.length] : undefined, undefined, roadElevation);
    if (track.id === 'monza') {
      const [from, to] = sideIndex === 0 ? [967, 1013] : [2152, 2195];
      strip.ribbon(offsetBoundary(centerline, side, 1), offsetBoundary(centerline, side, 3.5), 0.023,
        (index) => stations_m[index] >= from && stations_m[index + 1] <= to ? gravel[index % gravel.length] : undefined);
    }
    strip.ribbon(side, offsetBoundary(centerline, side, -0.16), 0.046, (index) => meetsPit(side, index) ? undefined : paint, undefined, roadElevation);
    const kerb = offsetBoundary(centerline, side, 0.9);
    const wideKerb = offsetBoundary(centerline, side, 1.45);
    const kerbEdge = kerb.map((point, index) => inComplex(index) ? wideKerb[index] : point);
    strip.ribbon(side, kerbEdge, 0.055, (index) => !meetsPit(side, index) && !meetsPit(kerbEdge, index)
      && sign * curvature_per_m[index] > (inComplex(index) ? 0.005 : 0.012)
      ? Math.floor(stations_m[index] / 3.6) % 2 ? red : paint
      : undefined, undefined, roadElevation);
  }
  if (night) {
    for (const { a, b, side, index } of surroundings.barriers) {
      const boundary = side === 0 ? left : right;
      const inner = lateralPoint(centerline[index], boundary[index], 1.7);
      const next = lateralPoint(centerline[index + 1], boundary[index + 1], 1.7);
      strip.quad(inner, a, next, b, 0.011, 0.011, pavedRunoff, 0, 0, true);
    }
  }
  const fitGate: ElevationFit | undefined = mainDeck && (([x, y], height) => {
    const road = mainDeck.nearest(x, y);
    return road ? road.height + .026 : height;
  });
  addGate(strip, track.control_line, true, roadHeight(track, track.control_line.s_m), fitGate);
  if (track.start_line) addGate(strip, track.start_line, false, roadHeight(track, track.start_line.s_m), fitGate);
  return strip;
}

export function buildTrackMeshes(track: CircuitTrack, night: boolean,
  weather: RoadWeather = { wetness: { value: 0 }, intensity: { value: 0 }, time: { value: 0 } },
  groundHeight?: (x: number, y: number) => number, surface = buildTrackSurface(track, night)) {
  const group = new Group();
  const spa = track.id === 'spa' && Boolean(track.elevation);
  group.add(surface.mesh(weather, spa));
  const { centerline, left_boundary: left, right_boundary: right, stations_m } = track.geometry;
  const roadElevation = track.elevation?.road_m;
  const surroundings = trackSurroundings(track);

  const rails = new MeshStrip();
  const concrete = new Color('#8995a3'), joint = new Color('#5c697b');
  const zinc = new Color('#a9aba4'), rib = new Color('#626b6d');
  const cream = new Color('#d3d5d4'), rubber = new Color('#353c44'), redBlock = new Color('#ad3a32');
  for (const { a, b, kind, index } of surroundings.barriers) {
    const roadA = roadElevation?.[index] ?? 0, roadB = roadElevation?.[index + 1] ?? 0;
    const terrainA = groundHeight?.(a[0], a[1]) ?? roadA;
    const terrainB = groundHeight?.(b[0], b[1]) ?? roadB;
    const start = spa ? terrainA - 0.04 : Math.max(roadA - 0.25, terrainA);
    const end = spa ? terrainB - 0.04 : Math.max(roadB - 0.25, terrainB);
    const height = kind === 'concrete' ? 1.18 : kind === 'impact' ? 1.04 : 0.84;
    const pattern = Math.floor(stations_m[index] / 10);
    const color = kind === 'concrete' ? index % 5 === 0 ? joint : concrete
      : kind === 'impact' ? pattern % 4 === 0 ? redBlock : pattern % 2 ? rubber : cream : zinc;
    const lipA = lateralPoint(centerline[index], a, 0.22);
    const lipB = lateralPoint(centerline[index + 1], b, 0.22);
    rails.quad(a, a, b, b, kind === 'guardrail' ? 0.25 : 0.018, height, color, start, end);
    rails.quad(a, lipA, b, lipB, height, height, kind === 'concrete' ? concrete : rib, start, end);
    if (kind === 'guardrail') {
      rails.quad(a, a, b, b, 0.47, 0.55, rib, start, end);
      if (index % 2 === 0) {
        const post: Point = [a[0] + (b[0] - a[0]) * 0.065, a[1] + (b[1] - a[1]) * 0.065];
        rails.quad(a, a, post, post, 0.018, 0.91, rib, start);
      }
    }
  }
  const barriers = rails.mesh();
  barriers.name = 'track-barriers';
  group.add(barriers);
  if (track.id === 'monza' || night) {
    const exercise = new MeshStrip();
    for (const edge of [left, right]) exercise.ribbon(edge, edge, 0.04, () => concrete, night ? 1.18 : 0.84, roadElevation);
    const walls = exercise.mesh();
    walls.name = 'exercise-barriers';
    walls.visible = false;
    group.add(walls);
  }
  return group;
}

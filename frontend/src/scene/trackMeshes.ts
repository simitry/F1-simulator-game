import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, MeshStandardMaterial,
} from 'three';
import type { CircuitTrack, Point } from '../circuitMap';
import { roadHeight } from '../physics/roadProfile';

type SegmentColor = (index: number) => Color | undefined;
type RoadWeather = { wetness: { value: number }; intensity: { value: number }; time: { value: number } };

class MeshStrip {
  private positions: number[] = [];
  private colors: number[] = [];
  private pavement: number[] = [];

  quad(a: Point, b: Point, c: Point, d: Point, low: number, high: number, color: Color, start = 0, end = start, paved = false) {
    const corners = [a, b, c, b, d, c];
    const elevations = [start + low, start + high, end + low, start + high, end + high, end + low];
    for (const [index, point] of corners.entries()) {
      this.positions.push(point[0], elevations[index], -point[1]);
      this.colors.push(color.r, color.g, color.b);
      this.pavement.push(Number(paved));
    }
  }

  ribbon(first: Point[], second: Point[], height: number, color: SegmentColor, upperHeight = height, elevations?: number[], paved = false) {
    for (let i = 0; i < first.length - 1; i++) {
      const paint = color(i);
      if (paint) this.quad(first[i], second[i], first[i + 1], second[i + 1], height, upperHeight, paint,
        elevations?.[i], elevations?.[i + 1], paved);
    }
  }

  mesh(weather?: RoadWeather) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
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
  return boundary.map(([east, north], index) => {
    const [x, y] = center[index];
    const dx = east - x;
    const dy = north - y;
    const scale = offset / Math.hypot(dx, dy);
    return [east + dx * scale, north + dy * scale];
  });
}

function laneEdges(path: Point[], width: number): [Point[], Point[]] {
  const directions = path.map((point, index) => {
    const before = path[Math.max(0, index - 1)];
    const after = path[Math.min(path.length - 1, index + 1)];
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const factor = width / (2 * (Math.hypot(dx, dy) || 1));
    return { point, dx: -dy * factor, dy: dx * factor };
  });
  return [
    directions.map(({ point, dx, dy }) => [point[0] + dx, point[1] + dy]),
    directions.map(({ point, dx, dy }) => [point[0] - dx, point[1] - dy]),
  ];
}

export function clearOf(points: Point[], x: number, y: number, distance: number) {
  return points.every((point) => (point[0] - x) ** 2 + (point[1] - y) ** 2 >= distance ** 2);
}

function addGate(strips: MeshStrip, gate: CircuitTrack['control_line'], finish: boolean, height: number) {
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
        0.049, 0.049, finish && (column + row) % 2 ? dark : white, height);
    }
  }
}

export function buildTrackMeshes(track: CircuitTrack, night: boolean,
  weather: RoadWeather = { wetness: { value: 0 }, intensity: { value: 0 }, time: { value: 0 } }) {
  const group = new Group();
  const { centerline, left_boundary: left, right_boundary: right, stations_m, curvature_per_m } = track.geometry;
  const pit = track.pit_lane.centerline;
  const roadElevation = track.elevation?.road_m;
  const asphalt = new Color(night ? '#3f4b61' : '#383e43');
  const asphaltVariation = new Color(night ? '#404d63' : '#3a4045');
  const paint = new Color('#e6e2d7');
  const red = new Color(night ? '#ea5046' : '#d84235');
  const shoulder = new Color(night ? '#414d61' : '#617265');
  const runoff = new Color(night ? '#58657b' : '#777973');
  const britishVerge = new Color('#427761');
  const pavedRunoff = new Color('#676f78');
  const strip = new MeshStrip();
  const complex = track.id === 'silverstone' ? track.focusSection : undefined;
  const inComplex = (index: number) => complex !== undefined
    && stations_m[index] >= complex.start_m && stations_m[index] < complex.end_m;

  strip.ribbon(left, right, 0.022, (index) => index % 9 < 4 ? asphalt : asphaltVariation, undefined, roadElevation, true);
  if (pit.length > 1) {
    const [pitLeft, pitRight] = laneEdges(pit, track.pit_lane.width_m ?? 6);
    strip.ribbon(pitLeft, pitRight, 0.018, () => asphaltVariation, undefined, track.elevation?.pit_m, true);
  }
  for (const [side, sign] of [[left, 1], [right, -1]] as const) {
    const verge = offsetBoundary(centerline, side, 1.7);
    strip.ribbon(side, verge, 0.012, (index) => inComplex(index) ? britishVerge : shoulder, undefined, roadElevation);
    const outside = offsetBoundary(centerline, side, 5.5);
    const broad = offsetBoundary(centerline, side, 9.1);
    const runoffEnd = outside.map((point, index) => inComplex(index) ? broad[index] : point);
    strip.ribbon(verge, runoffEnd, 0.009, (index) => {
      const [x, y] = outside[index];
      const threshold = inComplex(index) ? 0.0038 : 0.009;
      return -sign * curvature_per_m[index] > threshold && clearOf(pit, x, y, 5)
        ? inComplex(index) ? pavedRunoff : runoff : undefined;
    }, undefined, roadElevation, true);
    strip.ribbon(side, offsetBoundary(centerline, side, -0.16), 0.046, () => paint, undefined, roadElevation);
    const kerb = offsetBoundary(centerline, side, 0.9);
    const wideKerb = offsetBoundary(centerline, side, 1.45);
    const kerbEdge = kerb.map((point, index) => inComplex(index) ? wideKerb[index] : point);
    strip.ribbon(side, kerbEdge, 0.055, (index) => sign * curvature_per_m[index] > (inComplex(index) ? 0.005 : 0.012)
      ? Math.floor(stations_m[index] / 3.6) % 2 ? red : paint
      : undefined, undefined, roadElevation);
  }
  addGate(strip, track.control_line, true, roadHeight(track, track.control_line.s_m));
  if (track.start_line) addGate(strip, track.start_line, false, roadHeight(track, track.start_line.s_m));
  group.add(strip.mesh(weather));

  const rails = new MeshStrip();
  const railColor = new Color(night ? '#667385' : '#a9afa8');
  const reflector = new Color('#dcecff');
  const seam = new Color('#394455');
  for (const boundary of [left, right]) {
    const edge = night ? boundary : offsetBoundary(centerline, boundary, 4.3);
    rails.ribbon(edge, edge, 0.04, (index) => {
      const [x, y] = edge[index];
      if (night) return clearOf(pit, x, y, 5.6) ? Math.floor(stations_m[index] / 23) % 2 ? seam : railColor : undefined;
      return clearOf(centerline, x, y, track.geometry.width_m / 2 + 0.72) && clearOf(pit, x, y, 4.5)
        ? railColor : undefined;
    }, night ? 1.45 : 0.78, roadElevation);
    if (night) {
      const inner = offsetBoundary(centerline, boundary, -0.025);
      const clear = (index: number) => clearOf(pit, edge[index][0], edge[index][1], 5.6);
      rails.ribbon(inner, inner, 1.19, (index) => clear(index) && Math.floor(stations_m[index] / 8) % 3 === 0
        ? reflector : undefined, 1.28);
      rails.ribbon(edge, offsetBoundary(centerline, boundary, 0.24), 1.45,
        (index) => clear(index) ? seam : undefined);
    }
  }
  const barriers = rails.mesh();
  barriers.name = 'track-barriers';
  group.add(barriers);
  return group;
}

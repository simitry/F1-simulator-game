import { BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry,
  ShaderMaterial } from 'three';
import type { CircuitTrack } from '../circuitMap';
import { brakingMarkers } from '../trackMarkers';
import { racingLine } from '../physics/referenceDriver';
import { roadHeight } from '../physics/roadProfile';
import type { WeatherSnapshot } from '../physics/weatherTypes';

export function buildTrackDetails(track: CircuitTrack, groundHeight?: (x: number, y: number) => number) {
  const group = new Group();
  const maps = new Map<number, CanvasTexture>();
  const materials = new Map<number, MeshBasicMaterial>();
  const board = new PlaneGeometry(1.05, 0.60);
  const support = groundHeight && new BoxGeometry(.07, 1.0, .07);
  const metal = support && new MeshBasicMaterial({ color: '#738078' });
  for (const { station, point: [x, y], heading, distance } of brakingMarkers(track)) {
    let material = materials.get(distance);
    if (!material) {
      const tile = document.createElement('canvas');
      tile.width = 128;
      tile.height = 72;
      const ctx = tile.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#eeeef0';
      ctx.fillRect(0, 0, 128, 72);
      ctx.strokeStyle = '#24292d';
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, 120, 64);
      ctx.fillStyle = '#171b20';
      ctx.font = 'bold 47px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(String(distance), 64, 38);
      const texture = new CanvasTexture(tile);
      maps.set(distance, texture);
      material = new MeshBasicMaterial({ map: texture, side: DoubleSide });
      materials.set(distance, material);
    }
    const sign = new Mesh(board, material);
    const ground = groundHeight?.(x, y) ?? roadHeight(track, station);
    sign.position.set(x, ground + 1.0, -y);
    sign.rotation.y = heading - Math.PI / 2;
    group.add(sign);
    if (support && metal) {
      const post = new Mesh(support, metal);
      post.position.set(x, ground + .45, -y);
      group.add(post);
    }
  }
  if (!group.children.length) {
    board.dispose();
    support?.dispose();
    metal?.dispose();
  }

  const line = racingLine(track);
  const stations = track.geometry.stations_m;
  const samples = stations.map((station) => line.sample(station));
  const positions: number[] = [], centers: number[] = [], along: number[] = [];
  const edges = samples.map((point, i) => {
    const before = samples[i ? i - 1 : samples.length - 2], after = samples[i + 1] ?? samples[1];
    const dx = after[0] - before[0], dy = after[1] - before[1];
    const scale = 1.65 / (Math.hypot(dx, dy) || 1);
    return [-1, 1].map((side) => [point[0] - side * dy * scale, roadHeight(track, stations[i]) + 0.034,
      -point[1] - side * dx * scale]);
  });
  for (let i = 0; i < edges.length - 1; i++) {
    for (const [j, side] of [[i, 0], [i, 1], [i + 1, 0], [i, 1], [i + 1, 1], [i + 1, 0]]) {
      positions.push(...edges[j][side]);
      centers.push(side);
      along.push(stations[j] / track.length_m);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('crossing', new Float32BufferAttribute(centers, 1));
  geometry.setAttribute('course', new Float32BufferAttribute(along, 1));
  const zoneCount = Math.ceil(track.length_m / 220);
  const drying = new Float32Array(zoneCount);
  const tread = new ShaderMaterial({ side: DoubleSide, transparent: true, depthWrite: false, uniforms: { drying: { value: drying } },
    vertexShader: `
      attribute float crossing;
      attribute float course;
      varying vec2 linePosition;
      varying float depth;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        linePosition = vec2(crossing, course);
        depth = -eye.z;
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform float drying[${zoneCount}];
      varying vec2 linePosition;
      varying float depth;
      void main() {
        float across = 1.0 - smoothstep(0.20, 0.50, abs(linePosition.x - 0.5));
        float station = fract(linePosition.y) * ${zoneCount}.0 - 0.5;
        int cell = int(mod(floor(station) + ${zoneCount}.0, ${zoneCount}.0));
        float dry = mix(drying[cell], drying[(cell + 1) % ${zoneCount}], fract(station));
        float fade = 1.0 - smoothstep(100.0, 360.0, depth);
        gl_FragColor = vec4(mix(vec3(0.017, 0.020, 0.023), vec3(0.25, 0.29, 0.31), min(1.0, dry * 6.0)),
          across * (0.16 + min(0.50, dry * 2.6)) * fade);
        #include <colorspace_fragment>
      }
    `,
  });
  group.add(new Mesh(geometry, tread));
  return { group, update(weather?: WeatherSnapshot) {
    drying.forEach((_, i) => { const zone = weather?.zones[i]; drying[i] = zone ? zone.water - (zone.lineWater ?? zone.water) : 0; });
  }, dispose() { maps.forEach((map) => map.dispose()); } };
}

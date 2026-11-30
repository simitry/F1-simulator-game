import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, Vector3,
} from 'three';
import type { CircuitTrack } from '../circuitMap';
import { gridPose, startingPose, timingOrigin } from '../physics/referenceDriver';
import { clearOf } from './trackMeshes';
import { buildTerrain } from './terrain';
import { groundMaterial } from './groundMaterial';
import { trackSurroundings } from '../trackSurroundings';
import { circuitEnvironment, sceneryNoise as noise } from '../circuitEnvironment';
import { buildEnvironmentScene } from './environmentScene';

function ground(track: CircuitTrack) {
  const xs = track.geometry.centerline.map((point) => point[0]);
  const ys = track.geometry.centerline.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const surface = new PlaneGeometry(maxX - minX + 2000, maxY - minY + 2000, 32, 32);
  const color = new Color(circuitEnvironment(track).profile.ground);
  const colors = [];
  for (let index = 0; index < surface.getAttribute('position').count; index++) {
    const shade = 0.94 + 0.15 * noise(index);
    colors.push(color.r * shade, color.g * shade, color.b * shade);
  }
  surface.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(surface, groundMaterial());
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((minX + maxX) / 2, -0.055, -(minY + maxY) / 2);
  return mesh;
}

function grandstands(track: CircuitTrack, night: boolean, height: (x: number, y: number) => number) {
  const group = new Group();
  const pose = startingPose(track);
  const dx = Math.cos(pose.heading);
  const dy = Math.sin(pose.heading);
  const concrete = new MeshLambertMaterial({ color: night ? '#9ca3aa' : '#aeb1a4' });
  const seats = new MeshLambertMaterial({ color: '#547589' });
  const roof = new MeshLambertMaterial({ color: night ? '#26364e' : '#d3d6ca' });
  function box(length: number, height: number, width: number, material: MeshLambertMaterial) {
    return new Mesh(new BoxGeometry(length, height, width), material);
  }
  for (const side of [-1, 1]) {
    const x = pose.x + 34 * dx - side * 24 * dy;
    const y = pose.y + 34 * dy + side * 24 * dx;
    if (![-22, 0, 22].every((length) => clearOf(track.pit_lane.centerline, x + dx * length, y + dy * length, 8)
      && clearOf(track.geometry.centerline, x + dx * length, y + dy * length, 14))) continue;
    const stand = new Group();
    stand.position.set(x, height(x, y), -y);
    stand.rotation.y = pose.heading;
    for (let level = 0; level < 6; level++) {
      const terrace = box(47, 0.38, 1.15, level % 2 ? seats : concrete);
      terrace.position.set(0, 0.65 + level * 0.44, -side * level * 0.92);
      stand.add(terrace);
    }
    const canopy = box(51, 0.20, 7.3, roof);
    canopy.position.set(0, 5.0, -side * 2.3);
    stand.add(canopy);
    for (const longitudinal of [-22, 0, 22]) {
      const support = box(0.21, 4.9, 0.28, concrete);
      support.position.set(longitudinal, 2.43, -side * 5.8);
      stand.add(support);
    }
    group.add(stand);
  }
  return group;
}

function clearOfStands(stands: Group, x: number, y: number) {
  return stands.children.every((stand) => {
    const dx = x - stand.position.x;
    const dy = y + stand.position.z;
    const cosine = Math.cos(stand.rotation.y);
    const sine = Math.sin(stand.rotation.y);
    return Math.abs(dx * cosine + dy * sine) > 30 || Math.abs(-dx * sine + dy * cosine) > 12;
  });
}

function circuitLandmark(track: CircuitTrack, height: (x: number, y: number) => number) {
  const result = new Group();
  if (track.id !== 'spa' && track.id !== 'silverstone') return result;
  const spa = track.id === 'spa';
  const station = spa ? 1210 : 115;
  const pose = gridPose(track, station - timingOrigin(track), 0);
  const dy = Math.sin(pose.heading), dx = Math.cos(pose.heading);
  const footprint = spa ? [-32, -16, 0, 16, 32] : [-20, 0, 20];
  const candidates = (spa ? [36, 44, 52] : [38]).flatMap((distance) => [-1, 1].map((side) => ({
    side, x: pose.x - side * dy * distance, y: pose.y + side * dx * distance,
  }))).filter(({ x, y }) => footprint.every((step) =>
    clearOf(track.geometry.centerline, x + step * dx, y + step * dy, 18)
    && clearOf(track.pit_lane.centerline, x + step * dx, y + step * dy, 12)));
  if (!spa) {
    const pitDistance = (x: number, y: number) => Math.min(...track.pit_lane.centerline.map(([px, py]) => Math.hypot(x - px, y - py)));
    candidates.sort((a, b) => pitDistance(a.x, a.y) - pitDistance(b.x, b.y));
  }
  const location = candidates[0];
  if (!location) return result;
  const ground = height(location.x, location.y);
  result.position.set(location.x, ground, -location.y);
  result.rotation.y = pose.heading;
  const concrete = new MeshLambertMaterial({ color: '#aab0af' });
  const steel = new MeshLambertMaterial({ color: spa ? '#434b46' : '#dadddf' });
  const glazing = new MeshLambertMaterial({ color: '#496574' });
  function add(size: [number, number, number], x: number, y: number, z: number, material: MeshLambertMaterial) {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.position.set(x, y, z);
    result.add(mesh);
    return mesh;
  }
  if (spa) {
    result.name = 'Tribune du Raidillon';
    for (const along of [-21, 0, 21]) {
      const levels = [-10.4, 0, 10.4].flatMap((end) => [-6, 0, 6].map((across) =>
        height(location.x + (along + end) * dx + across * dy, location.y + (along + end) * dy - across * dx) - ground));
      const bottom = Math.min(...levels) - .25;
      const platform = Math.max(...levels) + .35;
      add([20.8, platform - bottom, 12], along, (platform + bottom) / 2, 0, concrete);
      for (let tier = 0; tier < 9; tier++) {
        add([20, .42, 1.15], along, platform + .24 + tier * .44, -location.side * (tier * 1.12 - 4.8), tier % 3 ? glazing : concrete);
      }
      add([20.9, .26, 14], along, platform + 6.2, 0, steel).rotation.x = .06 * location.side;
      for (const support of [-9.4, 9.4]) add([.26, 6.1, .26], along + support, platform + 3.05, -location.side * 5.4, steel);
    }
  } else {
    add([68, 4.2, 12], 0, 2.1, 0, concrete);
    add([62, 2.8, 11], 0, 5.4, 0, glazing);
    for (const [x, y, tilt] of [[-25, 8.3, 0.15], [0, 7.5, -0.06], [24, 9.0, 0.17]]) {
      add([29, 0.48, 14], x, y, 0, steel).rotation.z = tilt;
    }
  }
  return result;
}

function nightPitBuilding(track: CircuitTrack) {
  const group = new Group();
  const pit = track.pit_lane.centerline;
  for (const fraction of [0.46, 0.60, 0.33]) {
    const index = Math.floor(pit.length * fraction);
    const [x, y] = pit[index];
    const a = pit[index - 1], b = pit[index + 1];
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const dx = Math.cos(heading), dy = Math.sin(heading);
    const side = [-1, 1].find((s) => [-37, 0, 37].every((d) =>
      clearOf(track.geometry.centerline, x - s * dy * 15 + d * dx, y + s * dx * 15 + d * dy, 18)
      && clearOf(pit, x - s * dy * 15 + d * dx, y + s * dx * 15 + d * dy, 9)));
    if (side === undefined) continue;
    group.position.set(x - side * dy * 15, 0, -y - side * dx * 15);
    group.rotation.y = heading;
    const neutral = new MeshLambertMaterial({ color: '#858e9a' });
    const lintel = new MeshLambertMaterial({ color: '#3b495c' });
    const litWindows = new MeshBasicMaterial({ color: '#c0c9bc' });
    const doors = new InstancedMesh(new BoxGeometry(5.1, 2.8, 0.24), litWindows, 11);
    const matrix = new Object3D();
    const floor = new Mesh(new BoxGeometry(73, 4, 10), neutral);
    const glass = new Mesh(new BoxGeometry(71, 2.3, 9.3), lintel);
    const canopy = new Mesh(new BoxGeometry(76, 0.34, 12), neutral);
    floor.position.y = 2;
    glass.position.y = 5.15;
    canopy.position.y = 6.40;
    for (let door = 0; door < doors.count; door++) {
      matrix.position.set((door - 5) * 6.4, 1.55, side * 5.08);
      matrix.updateMatrix();
      doors.setMatrixAt(door, matrix.matrix);
    }
    group.add(floor, glass, canopy, doors);
    break;
  }
  return group;
}

function trees(track: CircuitTrack, stands: Group, groundHeight: (x: number, y: number) => number, step: number) {
  const group = new Group();
  group.name = 'végétation';
  const { centerline, left_boundary, right_boundary } = track.geometry;
  const placements: { x: number; y: number; scale: number; index: number }[] = [];
  for (let i = 0; i < centerline.length - 1; i += step) {
    const [x, y] = centerline[i];
    for (const [side, border] of [left_boundary, right_boundary].entries()) {
      const [ex, ey] = border[i];
      const width = Math.hypot(ex - x, ey - y);
      for (let row = 0; row < 2; row++) {
        const index = i * 4 + side * 2 + row;
        const gap = 22 + row * 20 + noise(index) * 21;
        const tx = x + (ex - x) * gap / width;
        const ty = y + (ey - y) * gap / width;
        if (clearOf(centerline, tx, ty, 15) && clearOf(track.pit_lane.centerline, tx, ty, 13)
          && clearOfStands(stands, tx, ty)) {
          placements.push({ x: tx, y: ty, scale: 0.72 + 0.72 * noise(index + 300), index });
        }
      }
    }
  }
  const stems = new InstancedMesh(new CylinderGeometry(0.14, 0.22, 2.8, 6),
    new MeshLambertMaterial({ color: '#635548' }), placements.length);
  const foliage = new InstancedMesh(new ConeGeometry(track.id === 'spa' ? 2.5 : 3.4, 7, 6),
    new MeshLambertMaterial({ color: '#45654d' }), placements.length);
  const secondLayer = new InstancedMesh(new ConeGeometry(track.id === 'spa' ? 1.7 : 2.5, 5, 6),
    new MeshLambertMaterial({ color: '#536f4d' }), placements.length);
  const matrix = new Object3D();
  const hue = new Color();
  placements.forEach(({ x, y, scale, index }, instance) => {
    matrix.scale.setScalar(scale);
    matrix.rotation.y = noise(index + 100);
    for (const [mesh, height] of [[stems, 1.42], [foliage, 4.35], [secondLayer, 6.25]] as const) {
      matrix.position.set(x, groundHeight(x, y) + height * scale, -y);
      matrix.updateMatrix();
      mesh.setMatrixAt(instance, matrix.matrix);
    }
    hue.setRGB(0.83 + 0.15 * noise(index + 65), 0.80 + 0.20 * noise(index + 72), 0.78);
    foliage.setColorAt(instance, hue);
    secondLayer.setColorAt(instance, hue);
  });
  group.add(stems, foliage, secondLayer);
  return group;
}

function lamps(track: CircuitTrack) {
  const group = new Group();
  const fixtures = trackSurroundings(track).floodlights;
  const height = 11.8;
  const steel = new MeshLambertMaterial({ color: '#6c7c94' });
  const poles = new InstancedMesh(new CylinderGeometry(0.14, 0.29, height, 7), steel, fixtures.length);
  const arms = new InstancedMesh(new BoxGeometry(2.4, 0.19, 0.26), steel, fixtures.length);
  const housings = new InstancedMesh(new BoxGeometry(0.65, 0.29, 2.75), steel, fixtures.length);
  const panels = new InstancedMesh(new BoxGeometry(0.51, 0.10, 0.74),
    new MeshBasicMaterial({ color: '#e7faff' }), fixtures.length * 3);
  const dummy = new Object3D();
  const positions = fixtures.map(({ base: [x, y], head: [hx, hy], heading }, index) => {
    dummy.rotation.set(0, heading, 0);
    dummy.position.set(x, height / 2, -y);
    dummy.updateMatrix();
    poles.setMatrixAt(index, dummy.matrix);
    dummy.position.set((x + hx) / 2, height - 0.10, -(y + hy) / 2);
    dummy.updateMatrix();
    arms.setMatrixAt(index, dummy.matrix);
    dummy.position.set(hx, height, -hy);
    dummy.updateMatrix();
    housings.setMatrixAt(index, dummy.matrix);
    for (let bulb = -1; bulb <= 1; bulb++) {
      const offset = bulb * 0.90;
      dummy.position.set(hx + Math.sin(heading) * offset, height - 0.17, -hy + Math.cos(heading) * offset);
      dummy.updateMatrix();
      panels.setMatrixAt(index * 3 + bulb + 1, dummy.matrix);
    }
    return new Vector3(hx, height - 0.20, -hy);
  });
  group.add(poles, arms, housings, panels);
  return { group, positions };
}

export function buildScenery(track: CircuitTrack, night: boolean, surface?: readonly number[]) {
  const group = new Group();
  const terrain = buildTerrain(track, surface);
  const height = terrain?.height ?? (() => 0);
  const stands = grandstands(track, night, height);
  const lighting = night ? lamps(track) : undefined;
  const landmark = circuitLandmark(track, height);
  if (landmark.children.length) stands.add(landmark);
  const environment = buildEnvironmentScene(track, night, height);
  const profile = circuitEnvironment(track).profile;
  group.add(terrain?.mesh ?? ground(track), stands, environment.group);
  if (lighting) group.add(lighting.group);
  if (profile.trees) group.add(trees(track, stands, height, profile.trees));
  if (night) group.add(nightPitBuilding(track));
  return { group, groundHeight: terrain?.height, lampPositions: lighting?.positions ?? [], tunnel: environment.tunnel, profile };
}

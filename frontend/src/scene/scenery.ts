import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshLambertMaterial, Object3D, PlaneGeometry, Vector3,
} from 'three';
import type { CircuitTrack } from '../circuitMap';
import { startingPose } from '../physics/referenceDriver';
import { clearOf } from './trackMeshes';
import { buildTerrain } from './terrain';
import { groundMaterial } from './groundMaterial';

function noise(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function ground(track: CircuitTrack, night: boolean) {
  const xs = track.geometry.centerline.map((point) => point[0]);
  const ys = track.geometry.centerline.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const surface = new PlaneGeometry(maxX - minX + 2000, maxY - minY + 2000, 32, 32);
  const color = new Color(night ? '#746756' : track.id === 'spa' ? '#465744' : '#6a7955');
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

function trees(track: CircuitTrack, stands: Group, groundHeight: (x: number, y: number) => number) {
  const group = new Group();
  const { centerline, left_boundary, right_boundary } = track.geometry;
  const placements: { x: number; y: number; scale: number; index: number }[] = [];
  const step = track.id === 'silverstone' ? 14 : 8;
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

function lamps(track: CircuitTrack, stands: Group) {
  const group = new Group();
  const positions: Vector3[] = [];
  const { centerline, left_boundary, right_boundary } = track.geometry;
  for (let index = 0; index < centerline.length - 1; index += 12) {
    const [x, y] = centerline[index];
    const [ex, ey] = (index % 24 === 0 ? left_boundary : right_boundary)[index];
    const factor = 14 / Math.hypot(ex - x, ey - y);
    const nx = x + (ex - x) * factor;
    const ny = y + (ey - y) * factor;
    if (clearOf(centerline, nx, ny, 8) && clearOf(track.pit_lane.centerline, nx, ny, 5)
      && clearOfStands(stands, nx, ny)) {
      positions.push(new Vector3(nx, 0, -ny));
    }
  }
  const poles = new InstancedMesh(new CylinderGeometry(0.12, 0.22, 9, 6),
    new MeshLambertMaterial({ color: '#6c7c94' }), positions.length);
  const tops = new InstancedMesh(new BoxGeometry(1.8, 0.26, 0.74), new MeshLambertMaterial({
    color: '#e1edff', emissive: '#9ebcff', emissiveIntensity: 1.1,
  }), positions.length);
  const dummy = new Object3D();
  positions.forEach((point, index) => {
    dummy.position.set(point.x, 4.5, point.z);
    dummy.updateMatrix();
    poles.setMatrixAt(index, dummy.matrix);
    dummy.position.y = 9;
    dummy.updateMatrix();
    tops.setMatrixAt(index, dummy.matrix);
  });
  group.add(poles, tops);
  return { group, positions };
}

export function buildScenery(track: CircuitTrack, night: boolean) {
  const group = new Group();
  const terrain = buildTerrain(track);
  const height = terrain?.height ?? (() => 0);
  const stands = grandstands(track, night, height);
  const lighting = night ? lamps(track, stands) : undefined;
  group.add(terrain?.mesh ?? ground(track, night), stands, lighting?.group ?? trees(track, stands, height));
  return { group, lampPositions: lighting?.positions ?? [] };
}

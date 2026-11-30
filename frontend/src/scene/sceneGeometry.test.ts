import { Color, Mesh, Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { circuitNames, loadCircuit, type CircuitId } from '../circuits';
import { CameraManager } from './CameraManager';
import type { SceneCamera } from './cameraViews';
import { buildCar, poseCar } from './carModel';
import { buildTrackMeshes, buildTrackSurface } from './trackMeshes';
import { SurfaceSampler } from './surfaceSampler';
import { pitLaneFor } from '../physics/pitLane';
import { buildTerrain } from './terrain';
import { buildScenery } from './scenery';
import { roadHeight } from '../physics/roadProfile';
import { pointAt } from '../physics/referenceDriver';
import { roster } from '../physics/roster';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import { trackSurroundings } from '../trackSurroundings';
import { buildFloodlightMap } from './floodlightMap';
import { buildWheelSpray } from './wheelSprayScene';
import { circuitEnvironment, tunnelPath } from '../circuitEnvironment';
import type { Point } from '../circuitMap';
import { pitEntryMarking, pitEntryPaint } from '../pitEntryMarking';

test('construit les surfaces 3D depuis les mêmes bords sur les 24 tracés de 2024', async () => {
  const calendar = Object.keys(circuitNames) as CircuitId[];
  expect(calendar).toHaveLength(24);
  for (const id of calendar) {
    const track = await loadCircuit(id);
    const [road, rails] = buildTrackMeshes(track, id === 'jeddah').children;
    if (!(road instanceof Mesh) || !(rails instanceof Mesh)) throw new Error('Surfaces de piste absentes.');
    const position = road.geometry.getAttribute('position');
    for (const [index, point] of [track.geometry.left_boundary[0], track.geometry.right_boundary[0]].entries()) {
      expect(position.getX(index)).toBeCloseTo(point[0], 3);
      expect(position.getZ(index)).toBeCloseTo(-point[1], 3);
    }
    expect(position.count).toBeGreaterThanOrEqual(6 * track.validation.segment_count);
    expect(position.array.every(Number.isFinite)).toBe(true);
    const physical = trackSurroundings(track).barriers;
    const railPositions = rails.geometry.getAttribute('position');
    expect(physical.length).toBeGreaterThan(track.validation.segment_count);
    expect(railPositions.array.every(Number.isFinite)).toBe(true);
    expect(railPositions.getX(0)).toBeCloseTo(physical[0].a[0], 3);
    expect(railPositions.getZ(0)).toBeCloseTo(-physical[0].a[1], 3);
    for (const { a, index, side } of physical) {
      const white = [track.geometry.left_boundary, track.geometry.right_boundary][side][index];
      expect(Math.hypot(a[0] - white[0], a[1] - white[1])).toBeGreaterThan(1.7);
    }
  }
});

test('distingue les décors de tous les sites et couvre le tunnel à Monaco', async () => {
  const grounds = new Set<string>();
  for (const id of Object.keys(circuitNames) as CircuitId[]) {
    const track = await loadCircuit(id);
    const environment = circuitEnvironment(track);
    grounds.add(environment.profile.name);
    expect(environment.objects.length).toBeGreaterThan(0);
    if (id !== 'monaco') continue;
    const scenery = buildScenery(track, false);
    const range = environment.tunnel!;
    expect(environment.profile.trees).toBe(0);
    expect(environment.water).toHaveLength(2);
    expect(scenery.group.getObjectByName('tunnel-louis-II')).toBeDefined();
    expect(scenery.group.getObjectByName('végétation')).toBeUndefined();
    const middle = tunnelPath(track, range)[20];
    expect(scenery.tunnel?.inside(middle[0], middle[1])).toBe(true);
    expect(scenery.tunnel?.inside(...pointAt(track, 0))).toBe(false);
  }
  expect(grounds.size).toBe(24);
});

test('convertit le cap du moteur en orientation 3D sans modifier la pose lors du changement de caméra', () => {
  const car = buildCar();
  const snapshot = Object.freeze({ x: 27, y: 51, heading: Math.PI / 2, steering: 0.16, frontAxle: 1.75, rearAxle: 1.85 });
  poseCar(car, snapshot, 0.4);
  const camera = new CameraManager();
  camera.resize(800, 500);
  const worldForward = car.root.localToWorld(new Vector3(1, 0, 0));
  expect(worldForward.distanceTo(new Vector3(27, 0, -52))).toBeLessThan(1e-9);
  expect(car.wheels.filter((wheel) => wheel.front).every((wheel) => wheel.pivot.rotation.y === snapshot.steering)).toBe(true);
  const views: SceneCamera[] = ['cockpit', 'chase', 'aerial'];
  const positions = views.map((view) => {
    camera.follow(view, car.root, 0);
    expect(car.root.position.toArray()).toEqual([27, 0, -51]);
    expect(car.root.rotation.y).toEqual(snapshot.heading);
    return camera.camera.position.clone();
  });
  expect(positions[0].distanceTo(positions[1])).toBeGreaterThan(4);
  expect(positions[2].y).toBeGreaterThan(50);
});

test('garde le même angle TV deux secondes pour la voiture suivie', async () => {
  const track = await loadCircuit('monza');
  const camera = new CameraManager(track);
  const car = new Object3D();
  const [startX, startY] = pointAt(track, 0);
  car.position.set(startX, 0, -startY);
  camera.follow('tv', car, 60);
  const firstAngle = camera.camera.position.clone();
  const [nextX, nextY] = pointAt(track, 185);
  car.position.set(nextX, 0, -nextY);
  camera.follow('tv', car, 179);
  expect(camera.camera.position.toArray()).toEqual(firstAngle.toArray());
  camera.follow('tv', car, 180);
  expect(camera.camera.position.distanceTo(firstAngle)).toBeGreaterThan(100);
  const otherCar = new Object3D();
  otherCar.position.set(startX, 0, -startY);
  camera.follow('tv', otherCar, 181);
  expect(camera.camera.position.toArray()).toEqual(firstAngle.toArray());
});

test('rend les projections d’eau de toute la grille à vingt voitures', () => {
  const particlesPerCar = 48;
  const spray = buildWheelSpray(particlesPerCar, 0, false);
  const grid = roster.map((_, index) => ({
    x: index * 12, y: 0, time: 8, forward: 42, heading: 0, yawRate: 0, frontAxle: 1.8, rearAxle: 1.8,
    tyres: { water: 0.64, compound: 3 },
  } as VehicleSnapshot));
  try {
    expect(spray.update(grid)).toBe(roster.length * particlesPerCar);
    expect(spray.points.geometry.drawRange.count).toBe(roster.length * particlesPerCar);
    expect(spray.update([])).toBe(0);
    expect(spray.points.visible).toBe(false);
  } finally {
    spray.dispose();
  }
});

test('reprend le profil de Spa sur l’asphalte et utilise l’altitude du moteur pour la monoplace', async () => {
  const track = await loadCircuit('spa');
  const elevation = track.elevation!;
  expect(elevation.road_m).toHaveLength(track.geometry.centerline.length);
  expect(elevation.pit_m).toHaveLength(track.pit_lane.centerline.length);
  expect(roadHeight(track, 0)).toBeCloseTo(roadHeight(track, track.length_m), 6);
  expect(roadHeight(track, 1480) - roadHeight(track, 1025)).toBeGreaterThan(30);
  const [road] = buildTrackMeshes(track, false).children as Mesh[];
  expect(road.geometry.getAttribute('position').getY(0)).toBeCloseTo(elevation.road_m[0] + 0.022, 3);
  const terrain = buildTerrain(track)!;
  const { cols, heights_dm } = elevation.terrain;
  expect(terrain.mesh.geometry.getAttribute('position').count).toBe((cols * 2 - 1) * (heights_dm.length / cols * 2 - 1));
  const car = buildCar();
  poseCar(car, { x: 42, y: 15, heading: 0, steering: 0, frontAxle: 1.75, rearAxle: 1.85,
    road: { elevation: 401, gradeX: 0.14, gradeY: 0, forceX: -1085, forceY: 0 } }, 0, elevation.datum_m);
  expect(car.root.position.y).toBe(401 - elevation.datum_m);
  expect(car.root.localToWorld(new Vector3(1, 0, 0)).y).toBeGreaterThan(car.root.position.y);
});

test('le terrain de Spa dégage toute la chaussée, les stands et les accotements', async () => {
  const track = await loadCircuit('spa');
  const surface = buildTrackSurface(track, false);
  const terrain = buildTerrain(track, surface.triangles)!;
  const [road] = buildTrackMeshes(track, false, undefined, terrain.height, surface).children as Mesh[];
  const position = road.geometry.getAttribute('position');
  let minimum = Infinity;
  for (let vertex = 0; vertex < position.count; vertex += 3) {
    const a = new Vector3().fromBufferAttribute(position, vertex);
    const b = new Vector3().fromBufferAttribute(position, vertex + 1);
    const c = new Vector3().fromBufferAttribute(position, vertex + 2);
    const point = new Vector3();
    for (let u = 0; u <= 4; u++) {
      for (let v = 0; v <= 4 - u; v++) {
        point.copy(a).multiplyScalar(u / 4).addScaledVector(b, v / 4).addScaledVector(c, (4 - u - v) / 4);
        minimum = Math.min(minimum, point.y - terrain.height(point.x, -point.z));
      }
    }
  }
  expect(minimum).toBeGreaterThan(0.15);
  const grid = track.elevation!.terrain;
  expect(terrain.height(grid.east_m, grid.north_m)).toBe(grid.heights_dm[0] / 10);
});

test('raccorde l’entrée et la sortie des stands de Spa à la chaussée et lisse les jonctions', async () => {
  const track = await loadCircuit('spa');
  const surface = buildTrackSurface(track, false);
  const mainEnd = (track.geometry.centerline.length - 1) * 18;
  const main = new SurfaceSampler(surface.triangles.slice(0, mainEnd), 1);
  const lane = pitLaneFor(track).surface;
  const pitEnd = mainEnd + (lane.points.length - 1) * 18 * 5;
  const pit = new SurfaceSampler(surface.triangles.slice(mainEnd, pitEnd), 1);
  for (const [x, y] of [lane.points[0], lane.points.at(-1)!]) {
    const racing = main.nearest(x, y)!;
    const access = pit.nearest(x, y)!;
    expect(racing.distance).toBeCloseTo(0, 5);
    expect(access.distance).toBeCloseTo(0, 5);
    expect(access.height - racing.height).toBeCloseTo(.038, 2);
  }
  const mesh = surface.mesh(undefined, true);
  const positions = mesh.geometry.getAttribute('position');
  const normals = mesh.geometry.getAttribute('normal');
  for (let index = 0; index < mainEnd / 3 - 6; index += 6) {
    for (const [a, b] of [[index + 2, index + 6], [index + 4, index + 7]]) {
      expect(new Vector3().fromBufferAttribute(positions, a)).toEqual(new Vector3().fromBufferAttribute(positions, b));
      const first = new Vector3().fromBufferAttribute(normals, a);
      const second = new Vector3().fromBufferAttribute(normals, b);
      expect(Math.abs(first.dot(second))).toBeCloseTo(1, 5);
    }
  }
});

test('retire les boucles des glissières partagées de Spa dans les virages serrés', async () => {
  const track = await loadCircuit('spa');
  const { barriers } = trackSurroundings(track);
  const cross = ([ax, ay]: Point, [bx, by]: Point, [x, y]: Point) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const overlaps = barriers.some(({ a, b }, i) => {
    for (let j = i + 1; j < barriers.length; j++) {
      const { a: c, b: d } = barriers[j];
      if (cross(a, b, c) * cross(a, b, d) < -1e-8 && cross(c, d, a) * cross(c, d, b) < -1e-8) return true;
    }
    return false;
  });
  expect(overlaps).toBe(false);
});

test('pose les flèches et la ligne d’entrée des stands de Spa au-dessus de l’asphalte', async () => {
  const track = await loadCircuit('spa');
  const entry = pitEntryMarking(track)!;
  const lane = pitLaneFor(track);
  const gate = lane.locate(lane.gates[0]).along;
  expect(lane.locate({ x: entry.arrows[0][0][0], y: entry.arrows[0][0][1] }).along).toBeLessThan(gate - 20);
  expect(entry.divider.from).toBeGreaterThan(0);
  expect(entry.divider.to).toBeGreaterThan(entry.divider.from);

  const surface = buildTrackSurface(track, false);
  const mainEnd = (track.geometry.centerline.length - 1) * 18;
  const pitEnd = mainEnd + (lane.surface.points.length - 1) * 18 * 5;
  const trackDeck = new SurfaceSampler(surface.triangles.slice(0, mainEnd), .1);
  const pitDeck = new SurfaceSampler(surface.triangles.slice(mainEnd, pitEnd), .1);
  const geometry = surface.mesh().geometry;
  const positions = geometry.getAttribute('position');
  const colours = geometry.getAttribute('color');
  const paint = new Color(pitEntryPaint);
  let triangles = 0;
  for (let i = 0; i < positions.count; i += 3) {
    if (Math.abs(colours.getZ(i) - paint.b) > 1e-5 || Math.abs(colours.getX(i) - paint.r) > 1e-5) continue;
    const a = new Vector3().fromBufferAttribute(positions, i);
    const b = new Vector3().fromBufferAttribute(positions, i + 1);
    const c = new Vector3().fromBufferAttribute(positions, i + 2);
    const sample = a.add(b).add(c).multiplyScalar(1 / 3);
    const decks = [trackDeck.nearest(sample.x, -sample.z), pitDeck.nearest(sample.x, -sample.z)];
    const ground = Math.max(...decks.flatMap((deck) => deck && deck.distance < .03 ? [deck.height] : []));
    expect(sample.y - ground).toBeGreaterThan(.006);
    expect(sample.y - ground).toBeLessThan(.14);
    triangles++;
  }
  expect(triangles).toBeGreaterThanOrEqual(entry.arrows.length * 2 + 6);
});

test('ajoute les dégagements du complexe de Silverstone sur le maillage partagé', async () => {
  const track = await loadCircuit('silverstone');
  const [detailed] = buildTrackMeshes(track, false).children as Mesh[];
  const [base] = buildTrackMeshes({ ...track, focusSection: undefined }, false).children as Mesh[];
  const detailedPositions = detailed.geometry.getAttribute('position');
  const basePositions = base.geometry.getAttribute('position');
  expect(detailedPositions.count).toBeGreaterThan(basePositions.count);
  const asphalt = (track.geometry.centerline.length - 1) * 18;
  expect(detailedPositions.array.slice(0, asphalt)).toEqual(basePositions.array.slice(0, asphalt));
});

test('éclaire Jeddah sur tout le tour avec les mêmes mâts en 2D et en 3D', async () => {
  const track = await loadCircuit('jeddah');
  const { floodlights } = trackSurroundings(track);
  const { lampPositions } = buildScenery(track, true);
  expect(lampPositions.length).toBeGreaterThan(145);
  expect(lampPositions).toHaveLength(floodlights.length);
  expect(lampPositions[0].x).toBeCloseTo(floodlights[0].head[0]);
  expect(lampPositions[0].y).toBeCloseTo(11.6);
  expect(lampPositions[0].z).toBeCloseTo(-floodlights[0].head[1]);

  const lighting = buildFloodlightMap(floodlights);
  const { data, width, height } = lighting.texture.image;
  if (data === null) throw new Error('Carte d’éclairage vide.');
  const { x, y, z, w } = lighting.area;
  const energyAt = (east: number, north: number) => {
    const column = Math.floor((east - x) / z * width);
    const row = Math.floor((-north - y) / w * height);
    return data[row * width + column];
  };
  expect(floodlights.every(({ head: [east, north] }) => energyAt(east, north) > 225)).toBe(true);
  const illuminated = track.geometry.centerline.filter(([east, north]) => energyAt(east, north) > 40);
  expect(illuminated.length / track.geometry.centerline.length).toBeGreaterThan(0.98);
  expect(data[0]).toBe(0);
  lighting.dispose();
});

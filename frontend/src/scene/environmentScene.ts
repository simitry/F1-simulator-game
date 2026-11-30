import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Shape, ShapeGeometry, SphereGeometry, TorusGeometry } from 'three';
import type { CircuitTrack, Point } from '../circuitMap';
import { circuitEnvironment, sceneryNoise, tunnelPath, type SceneryObject } from '../circuitEnvironment';
import { gridPose } from '../physics/referenceDriver';

type Piece = { size: [number, number, number]; position: [number, number, number]; yaw: number; colour: string };

function batch(items: Piece[], geometry: BufferGeometry = new BoxGeometry(), luminous = false) {
  const mesh = new InstancedMesh(geometry, luminous ? new MeshBasicMaterial({ color: 'white' }) : new MeshLambertMaterial({ color: 'white' }), items.length);
  const matrix = new Object3D();
  const colour = new Color();
  items.forEach((item, index) => {
    matrix.position.set(...item.position);
    matrix.scale.set(...item.size);
    matrix.rotation.y = item.yaw;
    matrix.updateMatrix();
    mesh.setMatrixAt(index, matrix.matrix);
    mesh.setColorAt(index, colour.set(item.colour));
  });
  return mesh;
}

function covers(point: Point, polygon: Point[]) {
  const [x, y] = point;
  let inside = false;
  let previous = polygon.at(-1)!;
  for (const [east, north] of polygon) {
    if ((north > y) !== (previous[1] > y)
      && x < east + (previous[0] - east) * (y - north) / (previous[1] - north)) inside = !inside;
    previous = [east, north];
  }
  return inside;
}

function waterMesh(polygon: Point[], night: boolean) {
  const shape = new Shape();
  shape.moveTo(polygon[0][0], polygon[0][1]);
  for (const [x, y] of polygon.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const water = new Mesh(new ShapeGeometry(shape), new MeshLambertMaterial({ color: night ? '#243e60' : '#36798c' }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.020;
  return water;
}

function align(feature: SceneryObject, height: number, size: Piece['size'], [along, rise, across]: Piece['position'], colour: string): Piece {
  const cos = Math.cos(feature.heading), sin = Math.sin(feature.heading);
  return { size, position: [feature.x + along * cos + across * sin, height + rise, -feature.y - along * sin + across * cos],
    yaw: feature.heading, colour };
}

function buildTunnel(track: CircuitTrack, range: { start: number; end: number }) {
  const roof = new Group(), sides = new Group();
  roof.name = 'Louis-II · plafond et éclairage';
  sides.name = 'Louis-II · murs et galeries';
  const points = tunnelPath(track, range);
  const dimensions = points.map(([x, y], index) => {
    const p = points[Math.max(0, index - 1)], q = points[Math.min(points.length - 1, index + 1)];
    const heading = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const offset = track.geometry.width_m / 2 + 2.6;
    const dx = offset * Math.sin(heading), dy = offset * Math.cos(heading);
    return { x, y, heading, left: [x - dx, y + dy] as const, right: [x + dx, y - dy] as const };
  });
  const ceiling: number[] = [], wall: number[] = [];
  const quad = (store: number[], a: Point, ah: number, b: Point, bh: number, c: Point, ch: number, d: Point, dh: number) => {
    for (const [[x, y], height] of [[a, ah], [b, bh], [c, ch], [a, ah], [c, ch], [d, dh]] as const) store.push(x, height, -y);
  };
  for (let i = 1; i < dimensions.length; i++) {
    const a = dimensions[i - 1], b = dimensions[i];
    quad(ceiling, a.left, 6.4, a.right, 6.4, b.right, 6.4, b.left, 6.4);
    quad(ceiling, a.left, 7.2, a.right, 7.2, b.right, 7.2, b.left, 7.2);
    for (const side of ['left', 'right'] as const) quad(ceiling, a[side], 6.4, a[side], 7.2, b[side], 7.2, b[side], 6.4);
    quad(wall, a.left, .1, a.left, 6.4, b.left, 6.4, b.left, .1);
    quad(wall, a.right, .08, a.right, 1.24, b.right, 1.24, b.right, .08);
  }
  const material = new MeshLambertMaterial({ color: '#999184', side: DoubleSide });
  const surface = (coordinates: number[]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
    geometry.computeVertexNormals();
    return new Mesh(geometry, material);
  };
  roof.add(surface(ceiling));
  sides.add(surface(wall));
  const lights: Piece[] = [], pillars: Piece[] = [];
  dimensions.forEach(({ x, y, right, heading }, i) => {
    if (i % 2 === 0) pillars.push({ position: [right[0], 3.55, -right[1]], size: [1.15, 5.7, 0.9], colour: '#b1a797', yaw: heading });
    if (i % 3 === 1) for (const side of [-1, 1]) lights.push({ position: [x - 3.2 * side * Math.sin(heading), 6.32,
      -y - 3.2 * side * Math.cos(heading)], size: [2.65, .14, .26], colour: '#ffe5ac', yaw: heading });
  });
  sides.add(batch(pillars));
  roof.add(batch(lights, new BoxGeometry(), true));
  const group = new Group();
  group.name = 'tunnel-louis-II';
  group.add(roof, sides);
  const inside = (x: number, y: number) => points.some(([px, py]) => Math.hypot(px - x, py - y) <= track.geometry.width_m * .8);
  return { group, roof, inside };
}

export function buildStartingGantry(track: CircuitTrack, heightAt: (x: number, y: number) => number) {
  const pose = gridPose(track, 32, 0);
  const width = track.geometry.width_m + 6;
  const group = new Group();
  group.name = 'Portique de départ';
  group.position.set(pose.x, heightAt(pose.x, pose.y), -pose.y);
  group.rotation.y = pose.heading;
  const steel = new MeshLambertMaterial({ color: '#585e66' });
  const body = new Mesh(new BoxGeometry(1, 0.92, width), steel);
  body.position.y = 6.1;
  group.add(body);
  for (const side of [-1, 1]) {
    const post = new Mesh(new BoxGeometry(.38, 6, .42), steel);
    post.position.set(0, 3, side * width / 2);
    group.add(post);
  }
  const lens = new SphereGeometry(.29, 14, 10);
  const lights = Array.from({ length: 5 }, (_, i) => {
    const light = new Mesh(lens, new MeshBasicMaterial({ color: '#260e11' }));
    light.position.set(-.56, 6.0, (i - 2) * 1.08);
    light.scale.x = .21;
    group.add(light);
    return light;
  });
  return { group, update(count: number) {
    lights.forEach((light, index) => light.material.color.set(index < count ? '#ff2923' : '#260e11'));
  } };
}

export function buildEnvironmentScene(track: CircuitTrack, night: boolean, heightAt: (x: number, y: number) => number) {
  const data = circuitEnvironment(track);
  const group = new Group();
  group.name = data.profile.name;
  const blocks: Piece[] = [], panes: Piece[] = [], round: Piece[] = [], columns: Piece[] = [];
  for (const water of data.water) group.add(waterMesh(water, night));
  for (const [i, item] of data.objects.entries()) {
    const { width: w, depth: d, height: h, kind } = item;
    let ground = heightAt(item.x, item.y);
    if (track.id === 'spa' && kind === 'stands') {
      const corners = [-w / 2, 0, w / 2].flatMap((along) => [-d / 2, 0, d / 2].map((across) => {
        const [x, , z] = align(item, 0, [0, 0, 0], [along, 0, across], item.colour).position;
        return heightAt(x, -z);
      }));
      const bottom = Math.min(...corners) - .25;
      ground = Math.max(...corners) + .2;
      blocks.push(align(item, bottom, [w, ground - bottom, d], [0, (ground - bottom) / 2, 0], '#aab0af'));
    }
    const put = (size: Piece['size'], position: Piece['position'], colour = item.colour, collection = blocks) =>
      collection.push(align(item, ground, size, position, colour));
    const glass = night ? '#727fa1' : '#536772';
    if (kind === 'building' || kind === 'hotel') {
      put([w, h, d], [0, h / 2, 0]);
      put([w * .82, 1.1, d * .81], [0, h + .55, 0], '#998d82');
      const bands = Math.min(10, Math.floor(h / 3.6));
      for (let floor = 1; floor <= bands; floor++) {
        const y = floor * h / (bands + 1);
        const tint = night && (i + floor) % 3 === 0 ? '#e3c59c' : glass;
        for (const side of [-1, 1]) {
          put([w * .78, 0.75, 0.07], [0, y, side * (d / 2 + 0.06)], tint, panes);
          put([0.07, 0.75, d * .76], [side * (w / 2 + 0.06), y, 0], tint, panes);
        }
      }
      if (kind === 'hotel') {
        put([w * 1.09, h * .09, d * 1.16], [0, h * .79, 0], '#aacada');
        put([w * 1.04, h * .09, d * 1.12], [0, h * .40, 0], '#c2d3dd');
      }
    } else if (kind === 'wheel') {
      const radius = h * .42;
      const wheel = new Group();
      wheel.position.set(item.x, ground + h * .55, -item.y);
      wheel.rotation.y = item.heading;
      const steel = new MeshLambertMaterial({ color: item.colour });
      wheel.add(new Mesh(new TorusGeometry(radius, .62, 8, 40), steel));
      const pod = new BoxGeometry(3.6, 2.5, 2.7);
      const beam = new BoxGeometry(.20, radius, .20);
      for (let n = 0; n < 12; n++) {
        const angle = n * Math.PI / 6;
        const cabin = new Mesh(pod, steel), spoke = new Mesh(beam, steel);
        cabin.position.set(radius * Math.sin(angle), radius * Math.cos(angle), 0);
        spoke.position.copy(cabin.position).multiplyScalar(.5);
        spoke.rotation.z = -angle;
        wheel.add(cabin, spoke);
      }
      group.add(wheel);
      put([5.3, h * .55, 8.5], [0, h * .275, 0], '#d1cdc6', columns);
    } else if (kind === 'stadium' && track.id === 'miami') {
      put([w, h * .58, d], [0, h * .29, 0], '#d5dfdb');
      put([w * .54, .45, d * .48], [0, h * .58, 0], '#42774f');
      for (const side of [-1, 1]) {
        put([w * 1.02, .95, d * .22], [0, h * .92, d * .39 * side], '#e8efeb');
        put([w * .20, .95, d * .56], [w * .41 * side, h * .92, 0], '#e8efeb');
        for (const longitudinal of [-1, 1]) {
          put([3.6, h * 1.08, 3.6], [w * .46 * longitudinal, h * .54, d * .43 * side], '#a3d7d7');
        }
      }
    } else if (kind === 'tower') {
      put([w * .33, h * .86, d * .4], [0, h * .43, 0], item.colour, columns);
      put([w, h * .08, d], [0, h * .88, 0], '#d4d7d8');
      put([w * .86, h * .09, d * .85], [0, h * .95, 0], glass);
      put([w * .08, h * .18, d * .07], [w * .12, h * 1.08, d * .08], '#d2735d');
    } else if (kind === 'sphere' || kind === 'hill') {
      put([w, kind === 'hill' ? h * 2 : h, d], [0, kind === 'hill' ? -1 : h * .52, 0],
        kind === 'sphere' ? '#c780c7' : item.colour, round);
    } else {
      const stands = kind === 'stands' || kind === 'stadium';
      const tiers = stands ? 6 : kind === 'wall' ? 4 : 3;
      for (let tier = 0; tier < tiers; tier++) {
        const ratio = tier / tiers;
        put([w * (1 - ratio * .18), h / tiers, d * (1 - ratio * .58)],
          [0, (tier + .5) * h / tiers, stands ? -ratio * d * .19 : 0], tier % 2 ? '#90a0a7' : item.colour);
      }
      if (kind === 'wall') for (let project = -3; project <= 3; project++) {
        put([w / 18, h * .18, d * .47], [project * w / 8, h * 1.06, 0]);
      }
      else put([w * 1.09, h * .10, d * (kind === 'stadium' ? .77 : .68)], [0, h * 1.05, -d * .09], '#d4d9d6');
    }
  }

  if (track.environment) {
    for (let i = 0; i < 53; i++) {
      const x = 160 + 320 * sceneryNoise(i + 60), y = -92 + 236 * sceneryNoise(i + 58);
      if (!covers([x, y], track.environment.harbour)) continue;
      const yaw = -0.5 + (i % 3) * .26;
      const size = 7 + 13 * sceneryNoise(i + 11);
      blocks.push({ size: [size, .65, size * .20], position: [x, .4, -y], yaw, colour: '#e1e5df' });
      blocks.push({ size: [size * .47, 1.6, size * .14], position: [x, 1.51, -y], yaw, colour: '#e7dabc' });
    }
  }
  if (blocks.length) group.add(batch(blocks));
  if (panes.length) group.add(batch(panes, new BoxGeometry(), night));
  if (round.length) group.add(batch(round, new SphereGeometry(.5, 22, 12)));
  if (columns.length) group.add(batch(columns, new CylinderGeometry(.5, .5, 1, 12)));
  const tunnel = data.tunnel ? buildTunnel(track, data.tunnel) : undefined;
  if (tunnel) group.add(tunnel.group);
  return { group, tunnel };
}

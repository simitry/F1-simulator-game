import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, SphereGeometry } from 'three';
import type { CircuitTrack } from '../circuitMap';
import { pitLaneFor, pitLimitKmh, type PitLane } from '../physics/pitLane';
import type { RaceView } from '../physics/raceSession';
import { driverProfile } from '../physics/roster';
import { serviceMotion, type PitVisual } from '../physics/pitService';
import { clamp } from '../physics/referenceDriver';
import { clearOf } from './trackMeshes';

export function buildPitCrew(track: CircuitTrack, groundHeight?: (x: number, y: number) => number) {
  const group = new Group();
  const pit = pitLaneFor(track);
  const crews: { garage: PitLane['garages'][number]; wheels: ReturnType<typeof wheelMechanic>[];
    wing: ReturnType<typeof makeWingCrew>; marshal: Group }[] = [];
  const helmet = new SphereGeometry(0.135, 10, 7);
  const body = new BoxGeometry(0.33, 0.52, 0.27);
  const legs = new BoxGeometry(0.22, 0.58, 0.23);
  const tyre = new CylinderGeometry(0.32, 0.32, 0.21, 12);
  const dark = new MeshLambertMaterial({ color: '#272a33' });
  const helmetColor = new MeshLambertMaterial({ color: '#eff4f1' });
  const wall = new MeshLambertMaterial({ color: '#566773' });
  const arm = new BoxGeometry(0.12, 0.31, 0.13);
  const gunBody = new BoxGeometry(0.19, 0.12, 0.10);
  const paddleMaterial = new MeshBasicMaterial({ color: '#f34e36' });

  function label(text: string, color: string, size: [number, number]) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Le panneau des stands ne peut pas être dessiné.');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = '#fff';
    ctx.font = '700 41px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 41);
    const map = new CanvasTexture(canvas);
    return new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ map, side: DoubleSide }));
  }

  function anchor(pose: ReturnType<PitLane['pose']> & { elevation: number }) {
    const root = new Group();
    root.position.set(pose.x, pose.elevation, -pose.y);
    root.rotation.y = pose.heading;
    group.add(root);
    return root;
  }

  function person(uniform: MeshLambertMaterial) {
    const root = new Group();
    const chest = new Mesh(body, uniform), lower = new Mesh(legs, dark), visor = new Mesh(helmet, helmetColor);
    chest.position.y = 1.01;
    lower.position.y = 0.34;
    visor.position.y = 1.42;
    const hands = [-1, 1].map((side) => {
      const pivot = new Group();
      pivot.position.set(side * 0.22, 1.16, 0);
      const upper = new Mesh(arm, uniform);
      upper.position.y = -0.13;
      pivot.add(upper);
      root.add(pivot);
      return pivot;
    });
    root.add(chest, lower, visor);
    return { root, hands };
  }

  function wheelMechanic(uniform: MeshLambertMaterial, front: number, access: number) {
    const tech = person(uniform);
    tech.root.position.x = (front > 0 ? 1.62 : -1.83) + 0.13;
    const gun = new Mesh(gunBody, dark);
    gun.position.set(0, -0.28, 0);
    tech.hands[1].add(gun);
    const fresh = new Mesh(tyre, dark), removed = new Mesh(tyre, dark);
    for (const wheel of [fresh, removed]) {
      wheel.rotation.x = Math.PI / 2;
      wheel.position.y = 0.33;
    }
    fresh.visible = removed.visible = false;
    return { ...tech, front, access, fresh, removed };
  }

  function makeWingCrew(uniform: MeshLambertMaterial) {
    const workers = [person(uniform), person(uniform)];
    const part = new Group();
    const panel = new Mesh(new BoxGeometry(0.65, 0.09, 2.10), dark);
    const edge = new Mesh(new BoxGeometry(0.22, 0.07, 1.83), uniform);
    edge.position.set(-0.15, 0.09, 0);
    part.add(panel, edge);
    part.visible = false;
    return { workers, part };
  }

  for (const garagePose of pit.garages) {
    const root = anchor(garagePose);
    const { side, name, accent } = garagePose;
    const apron = Math.abs(garagePose.offset);
    const color = accent;
    const uniform = new MeshLambertMaterial({ color });
    const garage = new Mesh(new BoxGeometry(10.3, 3.5, 2.9), wall);
    garage.position.set(0, 1.75, side * (8.1 - apron));
    const banner = label(name.toUpperCase(), color, [3.8, 0.72]);
    banner.position.set(0, 2.66, side * (6.63 - apron));
    banner.rotation.y = side > 0 ? Math.PI : 0;
    root.add(garage, banner);
    const wheels: ReturnType<typeof wheelMechanic>[] = [];
    for (const direction of [-1, 1]) {
      for (const wheelSide of [-1, 1]) {
        const mechanic = wheelMechanic(uniform, direction, wheelSide);
        root.add(mechanic.root, mechanic.fresh, mechanic.removed);
        wheels.push(mechanic);
      }
    }
    const wing = makeWingCrew(uniform);
    root.add(wing.part, ...wing.workers.map(({ root }) => root));
    const marshal = person(uniform).root;
    marshal.position.x = 4.3;
    const paddle = new Mesh(new BoxGeometry(0.07, 0.22, 0.30), paddleMaterial);
    paddle.position.set(-0.23, 1.19, side * -0.28);
    marshal.add(paddle);
    root.add(marshal);
    crews.push({ garage: garagePose, wheels, wing, marshal });
  }
  for (const [index, pose] of pit.gates.entries()) {
    const clearance = track.geometry.width_m / 2 + .8;
    const offset = groundHeight && [clearance, clearance + 2, clearance + 4, clearance + 6, clearance + 8]
      .flatMap((distance) => [distance * pose.side, -distance * pose.side])
      .find((distance) => {
        const x = pose.x + distance * Math.sin(pose.heading), y = pose.y - distance * Math.cos(pose.heading);
        return clearOf(track.geometry.centerline, x, y, clearance) && clearOf(pit.surface.points, x, y, clearance);
      });
    const x = pose.x + (offset ?? 0) * Math.sin(pose.heading);
    const y = pose.y - (offset ?? 0) * Math.cos(pose.heading);
    const root = anchor({ ...pose, x, y, elevation: groundHeight?.(x, y) ?? pose.elevation });
    const board = label(index === 0 ? String(pitLimitKmh) : 'FIN ' + pitLimitKmh,
      index === 0 ? '#9d262b' : '#51565e', [1.22, 0.58]);
    const across = offset === undefined ? pose.side * 3.9 : 0;
    board.position.set(groundHeight ? -.06 : 0, 1.55, across);
    board.rotation.y = -Math.PI / 2;
    root.add(board);
    const entrance = track.id === 'spa' && index === 0;
    if (entrance) {
      const direction = pose.side > 0 ? '↗' : '↖';
      const sign = label(`STANDS ${direction}`, '#183a56', [3.45, 1.06]);
      sign.position.set(-.06, 2.64, across);
      sign.rotation.y = board.rotation.y;
      root.add(sign);
    }
    if (groundHeight) {
      const height = entrance ? 2.73 : 1.55;
      const post = new Mesh(new BoxGeometry(.08, height, .08), wall);
      post.position.set(0, height / 2 - .055, across);
      root.add(post);
    }
  }

  function update(race?: RaceView, manual?: PitVisual) {
    const active = new Map<PitLane['garages'][number]['team'], PitVisual>();
    for (const entry of manual ? [manual] : race?.entries ?? []) {
      if (!entry.pit) continue;
      const team = driverProfile(entry.code).team;
      const current = active.get(team);
      if (entry.serviceTime !== undefined || current === undefined || (current.serviceTime === undefined
        && (entry.distanceToBox ?? Infinity) < (current.distanceToBox ?? Infinity))) active.set(team, entry);
    }
    for (const { garage, wheels, wing, marshal } of crews) {
      const entry = active.get(garage.team);
      const { side } = garage;
      const apron = Math.abs(garage.offset);
      const time = entry?.serviceTime ?? -1;
      const axis = (entry?.frame.x ?? garage.x) - garage.x, north = (entry?.frame.y ?? garage.y) - garage.y;
      const parked = time >= 0;
      const x = parked ? clamp(axis * Math.cos(garage.heading) + north * Math.sin(garage.heading), -2.5, 2.5) : 0;
      const z = parked ? clamp(axis * Math.sin(garage.heading) - north * Math.cos(garage.heading), -1.4, 1.4) : 0;
      const motion = serviceMotion(time);
      const approach = entry?.distanceToBox === undefined ? 0 : clamp((19 - entry.distanceToBox) / 14, 0, 1);
      marshal.position.z = side * (5.65 - apron - 2.1 * Math.max(approach, clamp(1 - time / 0.55, 0, 1) * Number(parked)));
      for (const { root, hands, front, access, fresh, removed } of wheels) {
        const axle = front > 0 ? entry?.frame.frontAxle ?? 1.62 : -(entry?.frame.rearAxle ?? 1.83);
        const waiting = side * (5.24 - apron + 0.74 * Number(access === 1));
        const wheel = z + access * 0.93;
        root.position.x = axle + x + 0.12;
        root.position.z = waiting + (wheel + 0.78 * access - waiting) * motion.tyre;
        root.rotation.y = access * Math.PI / 2;
        root.scale.y = 1 - 0.27 * motion.tyre;
        for (const hand of hands) hand.rotation.x = 1.27 * motion.tyre + (parked && time < 2.2 ? Math.sin(time * 20) * 0.10 * motion.tyre : 0);
        fresh.visible = time >= 0.58 && time < 1.99;
        removed.visible = time >= 1.00 && time < 2.62;
        fresh.position.set(axle + x, 0.33 + 0.24 * (1 - motion.fit), wheel + access * 1.16 * (1 - motion.fit));
        removed.position.set(axle + x, 0.33 + 0.22 * motion.remove, wheel + access * 0.31 + motion.remove * 1.38 * access);
      }
      const wingMotion = entry?.servicingWing ? motion.wing : 0;
      const mechanical = entry?.repairing && (entry.serviceProgress ?? 1) < 0.95 && time > 6
        ? clamp((time - 6) / 0.9, 0, 1) : 0;
      for (const [index, tech] of wing.workers.entries()) {
        tech.root.position.x = (2.91 + x) * wingMotion - (0.5 + index * 0.86) * mechanical;
        tech.root.position.z = side * (5.6 - apron + index * 0.76) * (1 - Math.max(wingMotion, mechanical))
          + (z + (index ? 1.16 : -1.16)) * wingMotion + side * 1.85 * mechanical;
        tech.root.scale.y = 1 - 0.26 * Math.max(wingMotion, mechanical);
        for (const hand of tech.hands) hand.rotation.x = 1.15 * Math.max(wingMotion, mechanical);
      }
      const carry = time < 2.65 ? clamp((time - 1.26) / 1.35, 0, 1) : 1 - clamp((time - 3.06) / 1.45, 0, 1);
      wing.part.visible = Boolean(entry?.servicingWing && motion.wingOff);
      wing.part.position.set(2.43 + x + 0.52 * carry, 0.20 + 0.43 * carry, z + side * 3.85 * carry);
      wing.part.rotation.x = time < 2.65 ? -0.25 * carry : 0;
    }
  }
  update();
  return { group, count: crews.length * 7, update };
}

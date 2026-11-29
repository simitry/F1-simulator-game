import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, SphereGeometry } from 'three';
import type { CircuitTrack } from '../circuitMap';
import type { DriverCode } from '../physics/neuralRoute';
import { pitCrewActivity, pitLaneFor, pitLimitKmh, type PitLane } from '../physics/pitLane';
import type { RaceView } from '../physics/raceSession';
import { roadHeight } from '../physics/roadProfile';

export function buildPitCrew(track: CircuitTrack) {
  const group = new Group();
  const pit = pitLaneFor(track);
  const textures: CanvasTexture[] = [];
  const crew = new Map<DriverCode, { side: number; people: Group[]; tyres: Mesh[] }>();
  const helmet = new SphereGeometry(0.135, 10, 7);
  const body = new BoxGeometry(0.33, 0.52, 0.27);
  const legs = new BoxGeometry(0.22, 0.58, 0.23);
  const tyre = new CylinderGeometry(0.32, 0.32, 0.21, 12);
  const dark = new MeshLambertMaterial({ color: '#272a33' });
  const helmetColor = new MeshLambertMaterial({ color: '#eff4f1' });
  const wall = new MeshLambertMaterial({ color: '#566773' });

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
    textures.push(map);
    return new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ map, side: DoubleSide }));
  }

  function altitude(pose: ReturnType<PitLane['pose']>) {
    const heights = track.elevation?.pit_m;
    if (!heights) return roadHeight(track, pose.station);
    let best = 0;
    let distance = Infinity;
    for (const [i, [x, y]] of track.pit_lane.centerline.entries()) {
      const d = (x - pose.x) ** 2 + (y - pose.y) ** 2;
      if (d < distance) { distance = d; best = i; }
    }
    return heights[best];
  }

  function anchor(pose: ReturnType<PitLane['pose']>) {
    const root = new Group();
    root.position.set(pose.x, altitude(pose), -pose.y);
    root.rotation.y = pose.heading;
    group.add(root);
    return root;
  }

  for (const garagePose of pit.garages) {
    const root = anchor(garagePose);
    const { code, side, name, color } = garagePose;
    const uniform = new MeshLambertMaterial({ color });
    const garage = new Mesh(new BoxGeometry(10.3, 3.5, 2.9), wall);
    garage.position.set(0, 1.75, side * 8.1);
    const banner = label(name.toUpperCase(), color, [3.8, 0.72]);
    banner.position.set(0, 2.66, side * 6.63);
    banner.rotation.y = side > 0 ? Math.PI : 0;
    root.add(garage, banner);
    const people: Group[] = [], tyres: Mesh[] = [];
    for (const direction of [-1, 1]) {
      for (const wheelSide of [-1, 1]) {
        const person = new Group();
        const chest = new Mesh(body, uniform), lower = new Mesh(legs, dark), visor = new Mesh(helmet, helmetColor);
        chest.position.y = 1.01;
        lower.position.y = 0.34;
        visor.position.y = 1.42;
        person.position.x = direction * 2.3 + wheelSide * 0.32;
        person.add(chest, lower, visor);
        const spare = new Mesh(tyre, dark);
        spare.rotation.x = Math.PI / 2;
        spare.position.x = direction * 2.3 + wheelSide * 0.78;
        spare.position.y = 0.32;
        root.add(person, spare);
        people.push(person);
        tyres.push(spare);
      }
    }
    crew.set(code, { side, people, tyres });
  }
  for (const [index, pose] of pit.gates.entries()) {
    const root = anchor(pose);
    const board = label(index === 0 ? String(pitLimitKmh) : 'FIN ' + pitLimitKmh,
      index === 0 ? '#9d262b' : '#51565e', [1.22, 0.58]);
    board.position.set(0, 1.55, pose.side * 3.9);
    board.rotation.y = -Math.PI / 2;
    root.add(board);
  }

  function update(race?: RaceView) {
    for (const [code, { side, people, tyres }] of crew) {
      const entry = race?.entries.find((item) => item.code === code);
      const work = pitCrewActivity(entry?.serviceProgress);
      people.forEach((person, index) => {
        const access = index % 2 === 0 ? -1 : 1;
        person.position.z = side * (5.29 + 0.42 * (index % 2)) * (1 - work) + access * 1.72 * work;
        person.scale.y = 1 - 0.22 * work;
        tyres[index].position.z = person.position.z + side * (0.44 - 0.22 * work);
      });
    }
  }
  update();
  return { group, count: crew.size * 4, update, dispose() { textures.forEach((texture) => texture.dispose()); } };
}

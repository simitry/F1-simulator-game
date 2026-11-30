import type { CircuitTrack, Point } from './circuitMap';
import { gridPose, pointAt, timingOrigin } from './physics/referenceDriver';

type Area = 'forest' | 'field' | 'mountain' | 'desert' | 'dunes' | 'city' | 'harbour' | 'island';
type Landmark = 'stands' | 'wheel' | 'stadium' | 'tower' | 'hangar' | 'wall' | 'hotel' | 'sphere' | 'pavilion' | 'lake';
type Feature = readonly [kind: Landmark, fraction: number, side: number, scale?: number];
type Profile = { area: Area; ground: string; colour: string; trees: number; name: string; features: readonly Feature[] };
const profiles: Record<string, Profile> = {
  monza: { area: 'forest', ground: '#526440', colour: '#806752', trees: 6, name: 'Parc et ancien anneau', features: [['stands', .1, 1], ['wall', .58, -1, 1.4]] },
  spa: { area: 'forest', ground: '#485842', colour: '#735e52', trees: 4, name: 'Ardennes et tribunes du Raidillon', features: [['stands', .19, -1, 1.5]] },
  silverstone: { area: 'field', ground: '#66704f', colour: '#abb5b9', trees: 0, name: 'Ancien aérodrome et Silverstone Wing', features: [['hangar', .25, -1, 1.6], ['hangar', .63, 1]] },
  jeddah: { area: 'harbour', ground: '#5d6269', colour: '#b5ac9c', trees: 0, name: 'Corniche et front de mer', features: [['hotel', .18, -1, 1.5], ['lake', .46, 1, 1.8], ['tower', .68, -1]] },
  bahrain: { area: 'desert', ground: '#a18761', colour: '#d3b78e', trees: 0, name: 'Désert de Sakhir et tour', features: [['tower', .06, -1, .95], ['pavilion', .89, 1, 1.2]] },
  melbourne: { area: 'island', ground: '#596b49', colour: '#a99a84', trees: 15, name: 'Lac et parc d’Albert Park', features: [['lake', .42, -1, 2.15], ['stands', .85, 1]] },
  suzuka: { area: 'forest', ground: '#626a43', colour: '#f2ded1', trees: 8, name: 'Grande roue et collines de Suzuka', features: [['wheel', .14, 1, 1.0], ['stands', .35, -1]] },
  shanghai: { area: 'field', ground: '#686c52', colour: '#9dabb4', trees: 18, name: 'Pavillons et tribunes de Shanghai', features: [['pavilion', .08, -1, 1.8], ['lake', .56, 1, 1.1]] },
  miami: { area: 'city', ground: '#63666a', colour: '#6ba3ac', trees: 0, name: 'Stade et paddock de Miami', features: [['stadium', .32, -1, 1.7], ['lake', .53, -1, .6], ['pavilion', .72, 1]] },
  imola: { area: 'mountain', ground: '#667044', colour: '#a26e56', trees: 11, name: 'Collines et bâtiments en brique', features: [['wall', .23, 1], ['pavilion', .67, -1, 1.15]] },
  monaco: { area: 'harbour', ground: '#77736a', colour: '#d1b99b', trees: 0, name: 'Monte-Carlo, Port Hercule et tunnel Louis-II', features: [] },
  montreal: { area: 'island', ground: '#586b53', colour: '#bbc5bf', trees: 10, name: 'Île Notre-Dame et bassin olympique', features: [['lake', .34, -1, 1.8], ['pavilion', .6, 1], ['lake', .8, 1, 1.4]] },
  barcelona: { area: 'mountain', ground: '#7d7548', colour: '#ce9774', trees: 16, name: 'Collines catalanes et tribunes rouges', features: [['stands', .15, -1, 1.7], ['pavilion', .72, 1]] },
  spielberg: { area: 'mountain', ground: '#607552', colour: '#bf7d5e', trees: 10, name: 'Vallée de Spielberg et montagnes de Styrie', features: [['stands', .27, 1, 1.5], ['pavilion', .08, -1]] },
  hungaroring: { area: 'mountain', ground: '#77794d', colour: '#b58266', trees: 10, name: 'Cuvette boisée de Mogyoród', features: [['stands', .09, 1], ['wall', .44, -1, 1.5]] },
  zandvoort: { area: 'dunes', ground: '#9b8c63', colour: '#bd9c72', trees: 0, name: 'Dunes littorales de Zandvoort', features: [['lake', .63, 1, 1.4], ['stands', .87, -1]] },
  baku: { area: 'city', ground: '#777471', colour: '#c6a678', trees: 0, name: 'Vieille ville et remparts de Bakou', features: [['wall', .46, 1, 1.6], ['hotel', .74, -1]] },
  singapore: { area: 'harbour', ground: '#575c66', colour: '#b8bac8', trees: 0, name: 'Marina Bay, ponts et Singapore Flyer', features: [['wheel', .91, 1, 2.1], ['lake', .45, -1, 1.5], ['hotel', .66, 1, 1.6]] },
  austin: { area: 'field', ground: '#796f49', colour: '#db674b', trees: 22, name: 'Tour d’observation et collines du Texas', features: [['tower', .65, -1, 1.5], ['stands', .12, 1, 1.25]] },
  mexico: { area: 'city', ground: '#686c67', colour: '#a45755', trees: 0, name: 'Tribunes du Foro Sol', features: [['stadium', .9, 1, .9], ['stands', .90, -1, 1.3]] },
  interlagos: { area: 'mountain', ground: '#606d4d', colour: '#a1a59b', trees: 13, name: 'Collines d’Interlagos et skyline de São Paulo', features: [['hotel', .43, -1, 1.8], ['stands', .87, 1, 1.25], ['lake', .34, 1, 1.2]] },
  'las-vegas': { area: 'city', ground: '#63616a', colour: '#a38caa', trees: 0, name: 'Strip, casinos et sphère lumineuse', features: [['sphere', .32, 1, 1.4], ['tower', .62, -1, 1.4], ['hotel', .78, 1, 1.3]] },
  lusail: { area: 'desert', ground: '#a39172', colour: '#b1bdd0', trees: 0, name: 'Désert et paddock de Lusail', features: [['pavilion', .04, -1, 1.8], ['hangar', .77, 1, 1.3]] },
  'yas-marina': { area: 'harbour', ground: '#7b7268', colour: '#b7cfe0', trees: 0, name: 'Marina et hôtel de Yas Island', features: [['hotel', .83, -1, 1.3], ['lake', .75, 1, 1.1], ['pavilion', .44, -1]] },
};

export type SceneryObject = { kind: Landmark | 'building' | 'hill'; x: number; y: number; heading: number;
  width: number; depth: number; height: number; colour: string };
export type CircuitEnvironment = { profile: Profile; objects: SceneryObject[]; water: Point[][]; tunnel: { start: number; end: number } | undefined };
const cache = new WeakMap<CircuitTrack, CircuitEnvironment>();
// Repères projetés dans le même référentiel local que les circuits.
const landmarks: Record<string, Partial<Record<Landmark, readonly [number, number]>>> = {
  bahrain: { tower: [100.3, 408.9] },
  miami: { stadium: [-128.2, -169.1] },
  singapore: { wheel: [-104.8, -256.8] },
  'las-vegas': { sphere: [-19.7, 1326.5] },
  austin: { tower: [219.3, 97.5] },
  suzuka: { wheel: [-552.7, 77.2] },
  'yas-marina': { hotel: [-48, -319] },
};

export function sceneryNoise(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function sceneryLocation(track: CircuitTrack, station: number, side: number, gap: number) {
  const pose = gridPose(track, station - timingOrigin(track), 0);
  return { x: pose.x - side * gap * Math.sin(pose.heading), y: pose.y + side * gap * Math.cos(pose.heading), heading: pose.heading };
}

function shape(x: number, y: number, heading: number, width: number, depth: number): Point[] {
  return Array.from({ length: 24 }, (_, i) => {
    const angle = 2 * Math.PI * i / 24;
    const length = Math.cos(angle) * width / 2, span = Math.sin(angle) * depth / 2;
    return [x + Math.cos(heading) * length - Math.sin(heading) * span, y + Math.sin(heading) * length + Math.cos(heading) * span];
  });
}

export function circuitEnvironment(track: CircuitTrack): CircuitEnvironment {
  const existing = cache.get(track);
  if (existing) return existing;
  const profile = profiles[track.id] ?? profiles.monza;
  const objects: SceneryObject[] = [];
  const water: Point[][] = [];
  const clear = (x: number, y: number, margin: number) =>
    [track.geometry.centerline, track.pit_lane.centerline].every((points) => points.every((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 > margin ** 2));
  for (const [kind, fraction, side, scale = 1] of profile.features) {
    const [width, depth, height] = ({ stands: [76, 22, 12], wheel: [72, 19, 67], stadium: [100, 76, 33], tower: [26, 24, 60],
      hangar: [83, 36, 16], wall: [64, 17, 17], hotel: [84, 30, 37], sphere: [61, 61, 58], pavilion: [62, 24, 16], lake: [276, 125, 0] })[kind]
      .map((size) => size * scale);
    const clearance = Math.hypot(width, depth) / 2 + (kind === 'lake' ? 13 : 10);
    const station = fraction * track.length_m;
    let place = sceneryLocation(track, station, side, clearance + 8);
    for (let step = 0; step < 20 && !clear(place.x, place.y, clearance); step++) {
      place = sceneryLocation(track, station, side, clearance + 20 + step * 12);
    }
    const landmark = landmarks[track.id]?.[kind];
    if (landmark) place = { ...place, x: landmark[0], y: landmark[1] };
    if (kind === 'lake') water.push(shape(place.x, place.y, place.heading, width, depth));
    else objects.push({ kind, ...place, width, depth, height, colour: profile.colour });
  }

  if (track.environment) {
    water.push(track.environment.harbour, shape(56.2, -40.9, -.36, 42, 22));
    const facades = ['#d8cab5', '#a5a39d', '#ca9e84', '#b7b0a3', '#ddd2b4', '#a49590', '#9a9eab'];
    track.environment.buildings.forEach(([id, x, y, width, depth, height, heading]) => objects.push({ kind: 'building',
      x, y, width, depth, height, heading, colour: facades[id % facades.length] }));
  } else if (profile.area === 'city' || profile.area === 'harbour') {
    const count = Math.ceil(track.length_m / 90);
    for (let i = 0; i < count; i++) {
      const station = i * track.length_m / count;
      for (const side of [-1, 1]) {
        const n = i * 4 + side;
        const width = 22 + 32 * sceneryNoise(n), depth = 17 + 20 * sceneryNoise(n + 1);
        const place = sceneryLocation(track, station, side, 36 + 56 * sceneryNoise(n + 5));
        if (clear(place.x, place.y, Math.hypot(width, depth) / 2 + 9)) {
          objects.push({ kind: 'building', ...place, width, depth, height: 11 + 78 * sceneryNoise(n + 7), colour: profile.colour });
        }
      }
    }
  } else if (['mountain', 'desert', 'dunes'].includes(profile.area)) {
    const mountain = profile.area === 'mountain';
    const count = Math.ceil(track.length_m / 190);
    for (let i = 0; i < count; i++) {
      const width = 64 + 185 * sceneryNoise(i + 4);
      for (const side of [-1, 1]) {
        const place = sceneryLocation(track, i * track.length_m / count, side, width + 80 + 150 * sceneryNoise(i + side));
        if (clear(place.x, place.y, width * .68 + 15)) objects.push({ kind: 'hill', ...place, width, depth: width * .7,
          height: (mountain ? 30 : 7) + width * (mountain ? .41 : .10), colour: profile.ground });
      }
    }
  }

  const tunnel = track.environment?.tunnel_m;
  const result = { profile, objects, water, tunnel: tunnel ? { start: tunnel[0], end: tunnel[1] } : undefined };
  cache.set(track, result);
  return result;
}

export function tunnelPath(track: CircuitTrack, range: { start: number; end: number }) {
  const count = Math.ceil((range.end - range.start) / 5);
  return Array.from({ length: count + 1 }, (_, i) => pointAt(track, range.start + (range.end - range.start) * i / count));
}

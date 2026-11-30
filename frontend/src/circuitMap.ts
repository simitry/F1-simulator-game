import { drawDiagnostics } from './physics/drawDiagnostics';
import type { DiagnosticLayers } from './physics/diagnosticVectors';
import type { ReferenceTelemetry } from './physics/referenceDriver';
import type { RaceView } from './physics/raceSession';
import type { VehicleSnapshot } from './physics/wasmTypes';
import type { WeatherSnapshot } from './physics/weatherTypes';
import { sprayStrength } from './physics/wheelSpray';
import { clamp, indexAt, pointAt, racingLine } from './physics/referenceDriver';
import type { GuidePoint } from './physics/drivingGuide';
import type { TrialGhost } from './physics/timeTrial';
import { lateralPoint, trackSurroundings } from './trackSurroundings';
import { brakingMarkers } from './trackMarkers';
import { pitEntryMarking, pitEntryPaint } from './pitEntryMarking';
import { pitLaneFor, pitLimitKmh } from './physics/pitLane';
import { driverProfile, type RaceCode } from './physics/roster';
import { serviceMotion, type PitVisual } from './physics/pitService';
import { circuitEnvironment, tunnelPath } from './circuitEnvironment';

export type Point = readonly number[];

const raceGuideCache = new WeakMap<CircuitTrack, { path: Point[]; braking: Point[][] }>();

function raceGuide(track: CircuitTrack) {
  const cached = raceGuideCache.get(track);
  if (cached) return cached;
  const line = racingLine(track);
  const stations = track.geometry.stations_m;
  const path = stations.map((station) => line.sample(station));
  const braking: Point[][] = [];
  let section: Point[] | undefined;
  for (let i = 0; i < stations.length - 1; i++) {
    const decrease = line.speed(stations[i], 1) - line.speed(stations[i] + 9, 1);
    if (decrease < 1.35) {
      section = undefined;
    } else {
      if (!section) {
        section = [path[i]];
        braking.push(section);
      }
      section.push(path[i + 1]);
    }
  }
  const guide = { path, braking };
  raceGuideCache.set(track, guide);
  return guide;
}

interface CrossLine {
  s_m: number;
  left: Point;
  right: Point;
}

export interface CircuitElevation {
  datum_m: number;
  road_m: number[];
  pit_m: number[];
  terrain: { east_m: number; north_m: number; step_m: number; cols: number; heights_dm: number[] };
  source: string;
  attribution: string;
}

export interface CircuitSection {
  label: string;
  start_m: number;
  end_m: number;
}

export interface MappedEnvironment {
  source: string;
  snapshot: string;
  tunnel_ways: number[];
  tunnel_m: number[];
  shoreline_ways: number[];
  harbour: Point[];
  buildings: number[][];
}

export interface CircuitTrack {
  id: string;
  name: string;
  layout: string;
  season: number;
  length_m: number;
  nominal_length_m: number;
  direction: string;
  night?: boolean;
  geometry: {
    width_m: number;
    overpass?: boolean;
    centerline: Point[];
    stations_m: number[];
    curvature_per_m: number[];
    left_boundary: Point[];
    right_boundary: Point[];
  };
  pit_lane: { centerline: Point[]; length_m: number; width_m?: number | null; boxes_m?: number[] };
  control_line: CrossLine;
  start_line: CrossLine | null;
  sector_markers: (CrossLine & { number: number })[];
  segments?: { name: string | null; start_m: number; end_m: number }[];
  sectors: { number: number; start_m: number; end_m: number }[];
  source: {
    attribution: string;
    attribution_url: string;
    licence: string;
    licence_url: string;
    snapshot_utc: string;
    references?: Record<string, unknown> & { timing_marker_spread_m?: number[] };
  };
  validation: { segment_count: number };
  elevation?: CircuitElevation;
  focusSection?: CircuitSection;
  environment?: MappedEnvironment;
}

export interface MapView {
  zoom: number;
  pan: [number, number];
  showCenter: boolean;
  showRacingLine?: boolean;
  guidePoints?: GuidePoint[];
  ghost?: TrialGhost;
  solidBoundary?: boolean;
  showPit: boolean;
  vehicle?: VehicleSnapshot;
  trail?: Point[];
  follow?: boolean;
  race?: RaceView;
  driver?: RaceCode;
  pit?: PitVisual;
  obstacle?: VehicleSnapshot;
  marker?: number;
  weather?: WeatherSnapshot;
  diagnostics?: { layers: DiagnosticLayers; history: VehicleSnapshot[]; scale: number; reference?: ReferenceTelemetry };
}

const extents = new WeakMap<CircuitTrack, { lowX: number; lowY: number; highX: number; highY: number }>();

function circuitExtent(track: CircuitTrack) {
  const cached = extents.get(track);
  if (cached) return cached;
  const { geometry, pit_lane } = track;
  const extent = { lowX: Infinity, lowY: Infinity, highX: -Infinity, highY: -Infinity };
  for (const boundary of [geometry.left_boundary, geometry.right_boundary, pit_lane.centerline]) {
    for (const [x, y] of boundary) {
      extent.lowX = Math.min(extent.lowX, x);
      extent.highX = Math.max(extent.highX, x);
      extent.lowY = Math.min(extent.lowY, y);
      extent.highY = Math.max(extent.highY, y);
    }
  }
  extents.set(track, extent);
  return extent;
}

export function drawCircuit(canvas: HTMLCanvasElement, track: CircuitTrack, view: MapView) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const drawing = canvas.getContext('2d');
  if (!drawing || !width || !height) return;
  const context = drawing;

  const ratio = window.devicePixelRatio || 1;
  const pixelsWide = Math.round(width * ratio);
  const pixelsHigh = Math.round(height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = '#11171b';
  context.fillRect(0, 0, width, height);

  const { geometry } = track;
  const scenery = circuitEnvironment(track);
  const { lowX, highX, lowY, highY } = circuitExtent(track);
  const padding = Math.min(width, height) * 0.1;
  const overview = Math.min(
    (width - 2 * padding) / (highX - lowX),
    (height - 2 * padding) / (highY - lowY),
  );
  const followed = view.follow ? view.vehicle : undefined;
  const scale = view.zoom * (followed ? Math.min(width, height) / 150 : overview);
  const centerX = followed ? followed.x + 24 * Math.cos(followed.heading) / view.zoom : (lowX + highX) / 2;
  const centerY = followed ? followed.y + 24 * Math.sin(followed.heading) / view.zoom : (lowY + highY) / 2;
  const offsetX = width / 2 + view.pan[0] - centerX * scale;
  const offsetY = height / 2 + view.pan[1] + centerY * scale;
  function project([east, north]: Point): [number, number] {
    return [offsetX + east * scale, offsetY - north * scale];
  }

  function path(points: Point[], closed = false) {
    context.moveTo(...project(points[0]));
    for (let index = 1; index < points.length; index++) context.lineTo(...project(points[index]));
    if (closed) context.closePath();
  }

  function line(points: Point[], color: string, size: number, dash: number[] = []) {
    context.beginPath();
    path(points);
    context.strokeStyle = color;
    context.lineWidth = size;
    context.setLineDash(dash);
    context.stroke();
    context.setLineDash([]);
  }

  canvas.dataset.environment = scenery.profile.area;
  canvas.dataset.tunnelAvailable = String(Boolean(scenery.tunnel));
  context.save();
  context.globalAlpha = view.follow ? 0.85 : 0.40;
  context.fillStyle = scenery.profile.ground;
  context.fillRect(0, 0, width, height);
  for (const region of scenery.water) {
    context.beginPath();
    path(region, true);
    context.fillStyle = track.night ? '#26476b' : '#367e94';
    context.fill();
  }
  for (const item of scenery.objects) {
    const [x, y] = project([item.x, item.y]);
    const radius = Math.max(item.width, item.depth) * scale;
    if (x < -radius || y < -radius || x > width + radius || y > height + radius) continue;
    context.save();
    context.translate(x, y);
    context.rotate(-item.heading);
    context.fillStyle = item.colour;
    if (item.kind === 'hill' || item.kind === 'sphere') {
      context.beginPath();
      context.ellipse(0, 0, item.width * scale / 2, item.depth * scale / 2, 0, 0, 2 * Math.PI);
      context.fill();
    } else {
      context.fillRect(-item.width * scale / 2, -item.depth * scale / 2, item.width * scale, item.depth * scale);
      if (item.width * scale >= 6) {
        context.strokeStyle = '#262a2d';
        context.lineWidth = 0.8;
        context.strokeRect(-item.width * scale / 2, -item.depth * scale / 2, item.width * scale, item.depth * scale);
      }
    }
    context.restore();
  }
  context.restore();

  const { barriers, runoff, floodlights } = trackSurroundings(track);
  if (view.follow) {
    for (const material of ['paved', 'gravel'] as const) {
      context.beginPath();
      for (const [side, boundary] of [geometry.left_boundary, geometry.right_boundary].entries()) {
        const zones = runoff[side];
        for (let i = 0; i < zones.length - 1; i++) {
          const a = zones[i], b = zones[i + 1];
          if (a?.material !== material || b?.material !== material) continue;
          const [x, y] = project(boundary[i]);
          if (x < -100 || x > width + 100 || y < -100 || y > height + 100) continue;
          path([
            boundary[i], lateralPoint(geometry.centerline[i], boundary[i], a.width),
            lateralPoint(geometry.centerline[i + 1], boundary[i + 1], b.width), boundary[i + 1],
          ], true);
        }
      }
      context.fillStyle = material === 'gravel' ? '#827963' : '#555d64';
      context.fill();
    }
  }
  context.beginPath();
  path(geometry.left_boundary, true);
  path(geometry.right_boundary, true);
  const trackFill = track.id === 'jeddah' ? '#475d76' : '#57716b';
  context.fillStyle = trackFill;
  context.fill('evenodd');
  if (view.follow && floodlights.length) {
    context.save();
    context.clip('evenodd');
    const radius = 23 * scale;
    for (const { head } of floodlights) {
      const [x, y] = project(head);
      if (x < -radius || x > width + radius || y < -radius || y > height + radius) continue;
      const light = context.createRadialGradient(x, y, 0, x, y, radius);
      light.addColorStop(0, '#c6e1ff85');
      light.addColorStop(1, '#c6e1ff00');
      context.fillStyle = light;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    context.restore();
  }
  context.lineJoin = 'round';
  if (scenery.tunnel) {
    const covered = tunnelPath(track, scenery.tunnel);
    line(covered, '#726a5e', Math.max(3, (geometry.width_m + 3) * scale));
    line(covered, '#dfcb9f', Math.max(1, 0.44 * scale), [5, 4]);
    if (!view.follow) {
      const [x, y] = project(covered[Math.floor(covered.length / 2)]);
      context.font = '700 10px system-ui';
      context.fillStyle = '#f7e4bb';
      context.fillText('Tunnel Louis-II', x + 7, y + 13);
    }
  }
  const showColliders = view.diagnostics?.layers.boundaries;
  const edgeColor = showColliders && view.solidBoundary ? '#ffd08a' : track.id === 'jeddah' ? '#bdcce9' : '#cbe5de';
  const edgeWidth = view.follow ? 1.4 : 1;
  if (!view.solidBoundary) {
    context.beginPath();
    for (const { a, b } of barriers) {
      const first = project(a), second = project(b);
      if (Math.max(first[0], second[0]) < -3 || Math.min(first[0], second[0]) > width + 3
        || Math.max(first[1], second[1]) < -3 || Math.min(first[1], second[1]) > height + 3) continue;
      context.moveTo(...first);
      context.lineTo(...second);
    }
    context.strokeStyle = showColliders ? '#ffd08a' : track.id === 'jeddah' ? '#8698b3' : '#82919a';
    context.lineWidth = view.follow ? 2.3 : 0.85;
    context.stroke();
  }
  if (view.follow && floodlights.length) {
    context.fillStyle = '#e5f4ff';
    for (const { base } of floodlights) {
      const [x, y] = project(base);
      if (x >= 0 && x <= width && y >= 0 && y <= height) context.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
  canvas.dataset.barriers = String(view.solidBoundary ? 0 : barriers.length);
  line(geometry.left_boundary, edgeColor, edgeWidth);
  line(geometry.right_boundary, edgeColor, edgeWidth);
  const zones = view.weather?.zones;
  if (zones?.some((zone) => zone.water >= 0.02)) {
    let first = 0;
    for (const [i, zone] of zones.entries()) {
      const last = track.length_m * (i + 1) / zones.length;
      let end = first;
      while (end < geometry.centerline.length - 1 && geometry.stations_m[end] < last) end++;
      if (end > first && zone.water >= 0.02) {
        line(geometry.centerline.slice(first, end + 1), `rgb(112 181 255 / ${0.22 + zone.water * 0.67})`,
          Math.max(2, Math.min(7, 0.6 * geometry.width_m * scale)));
        const difference = zone.water - (zone.lineWater ?? zone.water);
        if (view.follow && difference > 0.012) {
          const course = racingLine(track);
          line(geometry.stations_m.slice(first, end + 1).map((station) => course.sample(station)),
            `rgb(147 170 180 / ${Math.min(0.7, 3.4 * difference)})`, 2.8 * scale);
        }
      }
      first = end;
    }
  }
  if (view.showCenter) line(geometry.centerline, '#71dbc2', 1.4, [5, 4]);
  if (view.showRacingLine) {
    const guide = raceGuide(track);
    line(guide.path, '#e6ccff', 1.8);
    for (const braking of guide.braking) line(braking, '#ffa46e', 2.2);
  }
  if (view.guidePoints) {
    for (let index = 1; index < view.guidePoints.length; index++) {
      const a = view.guidePoints[index - 1], b = view.guidePoints[index];
      line([a.point, b.point], b.color, 3);
    }
  }
  canvas.dataset.guide = String(view.guidePoints?.length ?? 0);
  if (view.trail && view.trail.length > 1) line(view.trail, '#ff795f', view.follow ? 2 : 2.6);
  const lane = pitLaneFor(track);
  const pitEntrance = pitEntryMarking(track);
  if (view.showPit || scale >= 1) {
    context.beginPath();
    path(lane.surface.outline, true);
    context.fillStyle = pitEntrance ? trackFill : '#454b53';
    context.fill();
  }
  if (view.showPit) line(lane.surface.points, '#ffbb74', 1.2, [6, 4]);
  if (pitEntrance && scale >= 1) {
    context.fillStyle = pitEntryPaint;
    for (const [a, b, c, d] of pitEntrance.arrows) {
      context.beginPath();
      path([a, b, d, c], true);
      context.fill();
    }
    const { edge, from, to } = pitEntrance.divider;
    for (let i = from; i < to; i += 2) line([edge[i], edge[i + 1]], pitEntryPaint, Math.max(1, scale * .30));
  }
  if (scale >= 1) {
    const toSide = ({ x, y, heading }: { x: number; y: number; heading: number }, offset: number) =>
      project([x + offset * Math.sin(heading), y - offset * Math.cos(heading)]);
    context.save();
    context.font = '700 9px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const garage of lane.garages) {
      const apron = Math.abs(garage.offset);
      const [x, y] = toSide(garage, garage.side * (8.1 - apron));
      if (x < -40 || x > width + 40 || y < -20 || y > height + 20) continue;
      context.beginPath();
      path(garage.outline, true);
      context.strokeStyle = garage.accent;
      context.lineWidth = 1.2;
      context.stroke();
      const labelWidth = Math.max(context.measureText(garage.name).width + 8, 32);
      context.fillStyle = garage.color;
      context.fillRect(x - labelWidth / 2, y - 7, labelWidth, 14);
      context.fillStyle = '#fff';
      context.fillText(garage.name, x, y);
      const team = view.race?.entries.filter((car) => car.pit && driverProfile(car.code).team === garage.team);
      const entry = view.pit && driverProfile(view.pit.code).team === garage.team ? view.pit
        : team?.find((car) => car.serviceTime !== undefined) ?? team?.find((car) => (car.distanceToBox ?? Infinity) < 19);
      const motion = serviceMotion(entry?.serviceTime);
      if (scale < 2) continue;
      for (const end of [-1, 1]) for (const side of [-1, 1]) {
        const along = end * 2.3;
        const person = { ...garage, x: garage.x + along * Math.cos(garage.heading), y: garage.y + along * Math.sin(garage.heading) };
        const [px, py] = toSide(person, garage.side * (5.3 - apron + 0.5 * side) * (1 - motion.tyre) + side * 1.72 * motion.tyre);
        context.fillRect(px - 1.5, py - 1.5, 3, 3);
        if (motion.wheelOff) {
          const [wx, wy] = toSide(person, side * (1.28 + 1.15 * motion.remove));
          context.fillStyle = '#1a1c20';
          context.fillRect(wx - 1.65, wy - 1.65, 3.3, 3.3);
          context.fillStyle = '#fff';
        }
      }
      if (entry?.servicingWing && motion.wingOff) {
        const part = { ...garage, x: garage.x + 2.45 * Math.cos(garage.heading), y: garage.y + 2.45 * Math.sin(garage.heading) };
        const [px, py] = toSide(part, garage.side * (1 - motion.wing) * 3.7);
        context.fillStyle = garage.accent;
        context.fillRect(px - 2.5, py - 1.5, 5, 3);
      }
      if (entry?.distanceToBox !== undefined && entry.distanceToBox < 19) {
        const marshal = { ...garage, x: garage.x + 4.3 * Math.cos(garage.heading), y: garage.y + 4.3 * Math.sin(garage.heading) };
        const lateral = garage.side * (0.4 + 1.6 * clamp(entry.distanceToBox / 19, 0, 1));
        const [px, py] = toSide(marshal, lateral);
        context.fillStyle = '#ff9a70';
        context.fillRect(px - 2, py - 2, 4, 4);
      }
    }
    for (const [index, gate] of lane.gates.entries()) {
      const [x, y] = toSide(gate, gate.side * 3.9);
      if (x < -22 || x > width + 22 || y < -12 || y > height + 12) continue;
      context.fillStyle = index === 0 ? '#a0252a' : '#434a50';
      const limit = pitEntrance ? `Stands · ${pitLimitKmh}` : String(pitLimitKmh);
      const label = index === 0 ? limit : 'Fin ' + pitLimitKmh;
      const labelWidth = Math.max(34, context.measureText(label).width + 10);
      context.fillRect(x - labelWidth / 2, y - 7, labelWidth, 14);
      context.fillStyle = '#fff';
      context.fillText(label, x, y);
    }
    context.restore();
  }
  if (view.follow) {
    for (const marker of brakingMarkers(track)) {
      const [x, y] = project(marker.point);
      if (x < -18 || x > width + 18 || y < -14 || y > height + 14) continue;
      context.fillStyle = '#f1f3ef';
      context.fillRect(x - 11.5, y - 6, 23, 12);
      context.fillStyle = '#15191b';
      context.font = 'bold 9px system-ui';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(marker.distance), x, y + 0.5);
    }
  }
  if (view.race?.yellow) {
    const [x, y] = project(pointAt(track, view.race.yellow.station));
    context.fillStyle = '#ffdc63';
    context.beginPath();
    context.moveTo(x, y - 11);
    context.lineTo(x - 8, y + 3);
    context.lineTo(x + 8, y + 3);
    context.fill();
  }
  if (track.focusSection) {
    const { label, start_m, end_m } = track.focusSection;
    const first = indexAt(geometry.stations_m, start_m);
    const last = indexAt(geometry.stations_m, end_m);
    const accent = '#ffe08c';
    line([pointAt(track, start_m), ...geometry.centerline.slice(first + 1, last + 1), pointAt(track, end_m)], accent, 3);
    const [markerX, markerY] = project(pointAt(track, (start_m + end_m) / 2));
    context.font = '600 12px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 4;
    context.strokeStyle = '#11171b';
    context.strokeText(label, markerX, markerY - 15);
    context.fillStyle = accent;
    context.fillText(label, markerX, markerY - 15);
  }

  function marker(gate: CrossLine, text: string, color: string) {
    const dx = gate.left[0] - gate.right[0];
    const dy = gate.left[1] - gate.right[1];
    const extension = 7 / Math.hypot(dx, dy) / scale;
    const left = [gate.left[0] + dx * extension, gate.left[1] + dy * extension];
    const right = [gate.right[0] - dx * extension, gate.right[1] - dy * extension];
    line([left, right], color, 2);
    const [markerX, markerY] = project(left);
    context.font = '600 13px system-ui';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    context.lineWidth = 4;
    context.strokeStyle = '#11171b';
    context.strokeText(text, markerX - 5, markerY);
    context.fillStyle = color;
    context.fillText(text, markerX - 5, markerY);
  }

  marker(track.control_line, 'Contrôle', '#f1f6f9');
  if (track.start_line) marker(track.start_line, 'Départ', '#f1f6f9');
  for (const sector of track.sector_markers) marker(sector, `S${sector.number}`, '#82c7ff');
  let spraying = 0;
  if (view.ghost) {
    context.save();
    context.translate(...project([view.ghost.x, view.ghost.y]));
    context.rotate(-view.ghost.heading);
    context.fillStyle = '#8cdaff75';
    context.strokeStyle = '#b7eaff';
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(8, 0);
    context.lineTo(-5, -4.5);
    context.lineTo(-5, 4.5);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }
  canvas.dataset.ghost = String(Boolean(view.ghost));
  function car(vehicle: VehicleSnapshot, color: string, code?: string, stop?: PitVisual, paint = color) {
    const origin = project([vehicle.x, vehicle.y]);
    if (origin[0] < -32 || origin[0] > width + 32 || origin[1] < -32 || origin[1] > height + 32) return;
    context.save();
    context.translate(...origin);
    if (scale < 0.7 && view.race && code !== view.race.selected) {
      context.beginPath();
      context.arc(0, 0, 2.8, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.restore();
      return;
    }
    context.rotate(-vehicle.heading);
    const spray = sprayStrength(vehicle);
    if (spray > 0.005) {
      spraying++;
      const trail = Math.max(13, Math.min(100, Math.abs(vehicle.forward) * 0.62 * scale));
      const direction = Math.sign(vehicle.forward);
      for (let i = 0; i < 14; i++) {
        const phase = (i * 0.61803398875 + vehicle.time * (0.76 + 0.09 * (i % 5))) % 1;
        const x = -direction * (5 + phase * trail);
        const y = (i % 2 ? 1 : -1) * (3 + phase * (2 + 7 * spray));
        const radius = 2 + phase * (4 + 8 * spray);
        const color = context.createRadialGradient(x, y, 0, x, y, radius);
        color.addColorStop(0, `rgba(214,236,255,${spray * 0.53 * (1 - phase)})`);
        color.addColorStop(1, 'rgba(214,236,255,0)');
        context.fillStyle = color;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }
    context.fillStyle = color;
    context.strokeStyle = '#11171b';
    context.lineWidth = 1;
    context.strokeRect(-7, -6, 2, 12);
    context.fillRect(-7, -6, 2, 12);
    const motion = serviceMotion(stop?.serviceTime);
    const wing = stop?.servicingWing && (stop.serviceTime ?? 0) >= 4.5 ? 0 : vehicle.damage?.frontWing ?? 0;
    if (wing < 0.94 && (!stop?.servicingWing || !motion.wingOff)) {
      context.strokeRect(7 - wing * 2, -6 + wing * 4, 2, 12 - wing * 5);
      context.fillRect(7 - wing * 2, -6 + wing * 4, 2, 12 - wing * 5);
    }
    context.fillStyle = '#172126';
    for (const y of motion.wheelOff ? [] : [-5.7, 2.6]) {
      context.fillRect(-5.6, y, 4.6, 3.1);
      context.fillRect(3.1, y, 3.7, 3.1);
    }
    context.fillStyle = paint;
    context.beginPath();
    context.moveTo(8, -0.9);
    context.lineTo(2, -1.4);
    context.lineTo(-1, -3.1);
    context.lineTo(-6, -1.6);
    context.lineTo(-6, 1.6);
    context.lineTo(-1, 3.1);
    context.lineTo(2, 1.4);
    context.lineTo(8, 0.9);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#252d38';
    context.fillRect(-2.7, -0.9, 4.2, 1.8);
    context.restore();
    if (code) {
      context.font = '700 11px system-ui';
      context.textAlign = 'left';
      context.lineWidth = 3;
      context.strokeText(code, origin[0] + 8, origin[1] + 14);
      context.fillStyle = color;
      context.fillText(code, origin[0] + 8, origin[1] + 14);
    }
  }

  if (view.vehicle) {
    const vehicle = view.vehicle;
    const diagnostics = view.diagnostics;
    if (diagnostics) {
      drawDiagnostics(context, project, scale, vehicle, diagnostics);
    }
    if (view.race) {
      for (const entry of view.race.entries) {
        if (entry.code !== view.race.selected) car(entry.frame, entry.color, entry.code, entry, driverProfile(entry.code).color);
      }
      const focus = view.race.entries.find((entry) => entry.code === view.race?.selected);
      if (focus) car(focus.frame, focus.color, focus.code, focus, driverProfile(focus.code).color);
    } else {
      if (view.obstacle) car(view.obstacle, '#ffbc65', 'Immobilisée');
      const livery = view.driver ? driverProfile(view.driver) : undefined;
      car(vehicle, livery?.accent ?? '#ff8d79', undefined, view.pit, livery?.color);
    }
  }
  canvas.dataset.spraying = String(spraying);
  const rain = view.weather?.rain ?? 0;
  const drops = rain < 0.02 ? 0 : Math.round(Math.min(345, width * height / 2900) * Math.sqrt(rain));
  if (drops) {
    const wind = view.weather?.wind ?? 0;
    const clock = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (view.vehicle?.time ?? view.weather?.time ?? 0);
    context.lineCap = 'round';
    for (let layer = 0; layer < 3; layer++) {
      const tail = new Path2D();
      const heads = new Path2D();
      for (let drop = layer; drop < drops; drop += 3) {
        const size = (drop * 0.43857928777) % 1;
        const speed = 0.32 + 0.14 * layer + 0.38 * size;
        const x = ((drop * 0.75487766625 + clock * (0.018 + 0.014 * size)) % 1) * (width + 18) - 9;
        const y = ((drop * 0.569840291 + clock * speed) % 1) * (height + 25) - 13;
        const length = 3 + 3.2 * layer + 7 * size ** 2;
        const slant = 0.3 + wind * 0.27;
        tail.moveTo(x, y);
        tail.lineTo(x + 0.65 * slant, y + 0.65 * length);
        heads.moveTo(x + 0.65 * slant, y + 0.65 * length);
        heads.lineTo(x + slant, y + length);
      }
      context.lineWidth = 0.55 + 0.13 * layer;
      context.strokeStyle = `rgba(188,217,243,${rain * (0.08 + 0.035 * layer)})`;
      context.stroke(tail);
      context.strokeStyle = `rgba(206,231,249,${rain * (0.17 + 0.075 * layer)})`;
      context.stroke(heads);
    }
    context.lineCap = 'butt';
  }
  canvas.dataset.rainDrops = String(drops);

  if (view.marker !== undefined) {
    const [x, y] = project(pointAt(track, view.marker));
    context.beginPath();
    context.arc(x, y, 7, 0, Math.PI * 2);
    context.fillStyle = '#ffe08c';
    context.fill();
    context.strokeStyle = '#172026';
    context.lineWidth = 2;
    context.stroke();
    canvas.dataset.telemetryMarker = String(view.marker);
  } else delete canvas.dataset.telemetryMarker;

  const scaleMeters = [500, 200, 100, 50, 20, 10, 5, 2, 1].find((meters) => meters * scale <= 94) ?? 1;
  const bar = scaleMeters * scale;
  context.fillStyle = '#d5dee6';
  context.fillRect(16, height - 19, bar, 2);
  context.fillRect(16, height - 22, 2, 7);
  context.fillRect(16 + bar, height - 22, 2, 7);
  context.font = '13px system-ui';
  context.textAlign = 'left';
  context.textBaseline = 'bottom';
  context.fillText(`${scaleMeters} m`, 16, height - 25);
  context.fillText('↑ N', 16, 26);
}

import {
  BackSide, CanvasTexture, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Line, Mesh, Scene,
  ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Material, type Object3D,
} from 'three';
import type { CircuitTrack, MapView } from '../circuitMap';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import type { RaceView } from '../physics/raceSession';
import type { WeatherSnapshot } from '../physics/weatherTypes';
import { CameraManager } from './CameraManager';
import type { GraphicsQuality, SceneCamera } from './cameraViews';
import { buildCar, poseCar } from './carModel';
import { buildSceneDiagnostics } from './sceneDiagnostics';
import { buildScenery } from './scenery';
import { buildStartingGantry } from './environmentScene';
import type { StartSignal } from '../physics/startingLights';
import { buildTrackMeshes, buildTrackSurface } from './trackMeshes';
import { WHEEL_RADIUS_M } from './vehiclePresentation';
import { buildWheelSpray } from './wheelSprayScene';
import { buildRain } from './rainScene';
import { buildGuideMesh } from './drivingGuideScene';
import type { GuidePoint } from '../physics/drivingGuide';
import type { TrialGhost } from '../physics/timeTrial';
import { trackSurroundings } from '../trackSurroundings';
import { buildFloodlightGlows, buildFloodlightMap } from './floodlightMap';
import { buildTrackDetails } from './trackDetails';
import { buildPitCrew } from './pitCrewScene';
import { driverProfile, type RaceCode } from '../physics/roster';
import type { PitVisual } from '../physics/pitService';
import { pitLaneFor } from '../physics/pitLane';

function skyDome(night: boolean, horizon: Color) {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: horizon },
      upper: { value: new Color(night ? '#142440' : '#5d9bcc') },
      glow: { value: new Color(night ? '#93acd7' : '#ffedc5').multiplyScalar(night ? 0.22 : 1) },
      sun: { value: new Vector3(-0.36, 0.42, -0.83).normalize() },
      storm: { value: 0 }, time: { value: 0 },
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 upper;
      uniform vec3 glow;
      uniform vec3 sun;
      uniform float storm;
      uniform float time;
      varying vec3 ray;
      float cloudHash(vec2 p) { return fract(sin(dot(p, vec2(27.1, 76.3))) * 43758.5453); }
      float cloudNoise(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(cloudHash(i), cloudHash(i + vec2(1., 0.)), f.x),
          mix(cloudHash(i + vec2(0., 1.)), cloudHash(i + 1.), f.x), f.y);
      }
      void main() {
        vec3 direction = normalize(ray);
        vec3 gradient = mix(horizon, upper, smoothstep(-0.03, 0.72, direction.y));
        float alignment = max(dot(direction, sun), 0.0);
        vec3 lighting = glow * (0.17 * pow(alignment, 12.0) + 0.65 * pow(alignment, 680.0));
        vec2 wind = vec2(time * 0.008, time * -0.003);
        vec2 layer = 2.8 * direction.xz / max(0.12, direction.y + 0.3) + wind;
        float clouds = 0.62 * cloudNoise(layer) + 0.27 * cloudNoise(layer * 2.3) + 0.11 * cloudNoise(layer * 5.0);
        float mask = smoothstep(0.57 - 0.40 * storm, 0.79 - 0.28 * storm, clouds)
          * smoothstep(-0.025, 0.18, direction.y);
        vec3 cloudColor = mix(horizon * (0.62 + clouds * 0.85), horizon * (0.25 + clouds * 0.49), storm);
        gl_FragColor = vec4(mix(gradient + lighting * (1.0 - storm), cloudColor, mask), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new Mesh(new SphereGeometry(900, 24, 16), material);
  dome.renderOrder = -1;
  return { dome, uniforms: material.uniforms };
}

export function createTrackScene(track: CircuitTrack, onContextLost: () => void, quality: GraphicsQuality = 'medium', driver: RaceCode = 'VER') {
  const renderer = new WebGLRenderer({ antialias: quality !== 'low' });
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = renderer.domElement;
  function contextLost(event: Event) {
    event.preventDefault();
    onContextLost();
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.tabIndex = 0;
  canvas.dataset.quality = quality;
  canvas.setAttribute('role', 'img');
  const camera = new CameraManager(track);
  const scene = new Scene();
  const night = track.id === 'jeddah' || Boolean(track.night);
  const fixtures = night ? trackSurroundings(track).floodlights : [];
  const floodlights = fixtures.length ? buildFloodlightMap(fixtures) : undefined;
  let lampGlows: ReturnType<typeof buildFloodlightGlows> | undefined;
  let details: ReturnType<typeof buildTrackDetails> | undefined;
  let pitCrew: ReturnType<typeof buildPitCrew> | undefined;
  const horizon = new Color(night ? '#192845' : '#d5e2d9');
  const clearHorizon = horizon.clone();
  const wetHorizon = new Color(night ? '#28374e' : '#a6b4bc');
  const fogNear = night ? 105 : 125;
  const fogFar = night ? 510 : 690;
  scene.fog = new Fog(horizon, fogNear, fogFar);
  const sky = skyDome(night, horizon);
  const car = buildCar(undefined, driverProfile(driver));
  const stoppedCar = night ? buildCar('#ffbc65') : undefined;
  if (floodlights) canvas.dataset.floodlights = String(fixtures.length);
  const fleet = new Map<string, ReturnType<typeof buildCar>>();
  const wheels = new Map<ReturnType<typeof buildCar>, { tick: number; angle: number }>();
  const datum = track.elevation?.datum_m ?? 0;
  const debug = buildSceneDiagnostics(datum);
  const spray = buildWheelSpray(quality === 'low' ? 48 : quality === 'high' ? 128 : 88, datum, night);
  const rain = buildRain(quality === 'low' ? 1750 : quality === 'high' ? 5500 : 3650, night);
  const guide = buildGuideMesh(track);
  let ghostCar: ReturnType<typeof buildCar> | undefined;
  const roadWeather = { wetness: { value: 0 }, intensity: { value: 0 }, time: { value: 0 } };
  const daylight = night ? 0.38 : 1.8;
  const sunlight = new DirectionalLight(night ? '#9bbbf5' : '#fff0cb', daylight);
  const ambient = new HemisphereLight(night ? '#98aacc' : '#e3f4ff', night ? '#6f7791' : '#a19475', night ? 1.10 : 2.0);
  let tunnel: ReturnType<typeof buildScenery>['tunnel'];
  let gantry: ReturnType<typeof buildStartingGantry>;
  function present(model: ReturnType<typeof buildCar>, frame: VehicleSnapshot, stop?: PitVisual) {
    const previous = wheels.get(model);
    const elapsed = previous ? (frame.tick - previous.tick) / 60 : 0;
    const angle = elapsed < 0 ? 0 : ((previous?.angle ?? 0) - elapsed * frame.forward / WHEEL_RADIUS_M) % (2 * Math.PI);
    wheels.set(model, { tick: frame.tick, angle });
    poseCar(model, frame, angle, datum, stop?.serviceTime, stop?.servicingWing, stop?.nextCompound);
    model.tailLight.emissiveIntensity = 0.12 + 2.2 * (frame.tyres?.water ?? 0) + 1.5 * frame.brake;
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', contextLost);
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    scene.traverse((object) => {
      if ((object instanceof Mesh || object instanceof Line) && object !== rain.streaks) {
        geometries.add(object.geometry);
        const entries = Array.isArray(object.material) ? object.material : [object.material];
        entries.forEach((material) => materials.add(material));
      }
      if (object instanceof InstancedMesh) object.dispose();
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => {
      if ('map' in material && material.map instanceof CanvasTexture) material.map.dispose();
      material.dispose();
    });
    floodlights?.dispose();
    lampGlows?.dispose();
    details?.dispose();
    spray.dispose();
    rain.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  let barriers: Object3D | undefined;
  let exerciseBarriers: Object3D | undefined;
  try {
    sunlight.position.set(-140, 220, -335);
    scene.add(sky.dome, car.root, debug.lines, spray.points, rain.streaks, guide.mesh, sunlight, ambient);
    const surface = buildTrackSurface(track, night);
    const scenery = buildScenery(track, night, surface.triangles);
    gantry = buildStartingGantry(track, scenery.groundHeight ?? (() => 0));
    scene.add(gantry.group);
    tunnel = scenery.tunnel;
    canvas.dataset.environment = scenery.profile.area;
    canvas.dataset.tunnelAvailable = String(Boolean(tunnel));
    if (scenery.lampPositions.length) {
      lampGlows = buildFloodlightGlows(scenery.lampPositions);
      scene.add(lampGlows.points);
      canvas.dataset.visibleFixtures = String(scenery.lampPositions.length);
    }
    const trackMeshes = buildTrackMeshes(track, night, roadWeather, scenery.groundHeight, surface);
    barriers = trackMeshes.getObjectByName('track-barriers');
    exerciseBarriers = trackMeshes.getObjectByName('exercise-barriers');
    scene.add(trackMeshes, scenery.group);
    const spaGround = track.id === 'spa' ? scenery.groundHeight : undefined;
    details = buildTrackDetails(track, spaGround);
    scene.add(details.group);
    pitCrew = buildPitCrew(track, spaGround);
    scene.add(pitCrew.group);
    canvas.dataset.pitCrew = String(pitCrew.count);
    if (stoppedCar) scene.add(stoppedCar.root);
    floodlights?.apply(scene);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    canvas,
    resize(width: number, height: number) {
      if (!width || !height) return;
      const limit = quality === 'low' ? 1 : quality === 'high' ? 2 : 1.5;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, limit));
      renderer.setSize(width, height, false);
      camera.resize(width, height);
      if (lampGlows) lampGlows.uniforms.height.value = canvas.height;
      spray.resize(canvas.height);
      rain.resize(canvas.width, canvas.height);
    },
    draw(snapshot: VehicleSnapshot, mode: SceneCamera, diagnostics: MapView['diagnostics'], race?: RaceView,
      weather?: WeatherSnapshot, obstacle?: VehicleSnapshot, solidBoundary = false, guidePoints?: GuidePoint[], ghost?: TrialGhost,
      pit?: PitVisual, manualStart?: StartSignal) {
      let subject = car;
      if (barriers) barriers.visible = !solidBoundary;
      if (exerciseBarriers) exerciseBarriers.visible = solidBoundary;
      car.root.visible = !race;
      for (const model of fleet.values()) model.root.visible = Boolean(race);
      if (race) {
        for (const entry of race.entries) {
          let model = fleet.get(entry.code);
          if (!model) {
            model = buildCar(entry.color, driverProfile(entry.code));
            floodlights?.apply(model.root);
            fleet.set(entry.code, model);
            scene.add(model.root);
          }
          present(model, entry.frame, entry);
          if (entry.code === race.selected) subject = model;
        }
      } else {
        present(car, snapshot, pit);
      }
      if (stoppedCar) {
        stoppedCar.root.visible = Boolean(obstacle);
        if (obstacle) present(stoppedCar, obstacle);
      }
      if (ghost && !ghostCar) {
        ghostCar = buildCar('#8cd6ff');
        floodlights?.apply(ghostCar.root);
        ghostCar.root.traverse((node) => {
          if (!(node instanceof Mesh)) return;
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            material.transparent = true;
            material.opacity = 0.33;
            material.depthWrite = false;
          }
          node.renderOrder = 1;
        });
        scene.add(ghostCar.root);
      }
      if (ghostCar) {
        ghostCar.root.visible = Boolean(ghost);
        if (ghost) poseCar(ghostCar, { ...ghost, frontAxle: snapshot.frontAxle, rearAxle: snapshot.rearAxle,
          road: snapshot.road && { ...snapshot.road, elevation: ghost.elevation } }, -snapshot.time * ghost.speed / WHEEL_RADIUS_M, datum);
      }
      guide.update(guidePoints);
      gantry.update((race?.start ?? manualStart)?.lights ?? 0);
      const service = pit ?? race?.entries.find((entry) => entry.code === race.selected);
      const atBox = service?.serviceTime !== undefined;
      const insideTunnel = tunnel?.inside(snapshot.x, snapshot.y) ?? false;
      if (tunnel) tunnel.roof.visible = mode !== 'aerial' || !insideTunnel;
      const rivalCode = mode === 'tv' && !atBox ? race?.tvShot?.rival : undefined;
      const rival = rivalCode ? fleet.get(rivalCode)?.root : undefined;
      const paired = rival && subject.root.position.distanceToSquared(rival.position) <= 44 ** 2 ? rival : undefined;
      if (atBox) {
        const garage = pitLaneFor(track).garages.find(({ team }) => team === driverProfile(service.code).team);
        camera.followPit(subject.root, garage?.side ?? 1);
      } else camera.follow(mode === 'tv' && insideTunnel ? 'chase' : mode, subject.root, snapshot.tick, paired);
      sky.dome.position.copy(camera.camera.position);
      const intensity = weather?.rain ?? 0;
      const visibleRain = insideTunnel ? 0 : intensity;
      const localWater = snapshot.tyres?.water ?? 0;
      const clock = reduceMotion ? 0 : snapshot.time;
      roadWeather.wetness.value = Math.max(localWater, (weather?.water ?? 0) * 0.65);
      roadWeather.intensity.value = visibleRain;
      roadWeather.time.value = clock;
      details?.update(weather);
      pitCrew?.update(race, pit);
      sky.uniforms.storm.value = intensity;
      sky.uniforms.time.value = clock;
      if (lampGlows) lampGlows.uniforms.visibility.value = weather?.visibility ?? 1;
      if (scene.fog instanceof Fog) {
        const visibility = weather?.visibility ?? 1;
        horizon.copy(clearHorizon).lerp(wetHorizon, Math.max(intensity, 0.35 * localWater));
        scene.fog.color.copy(horizon);
        sunlight.intensity = daylight * (1 - 0.70 * intensity) * (insideTunnel && mode !== 'aerial' ? 0.14 : 1);
        ambient.intensity = insideTunnel && mode !== 'aerial' ? 0.92 : night ? 1.10 : 2.0;
        scene.fog.near = fogNear * visibility;
        scene.fog.far = fogFar * visibility;
      }
      debug.draw(snapshot, diagnostics);
      canvas.dataset.rainDrops = String(rain.update(camera.camera, Math.max(subject.root.position.y, camera.camera.position.y - 10),
        clock, visibleRain, weather?.wind ?? 0, snapshot.forward, snapshot.heading));
      canvas.dataset.wetness = roadWeather.wetness.value.toFixed(3);
      canvas.dataset.sprayParticles = String(spray.update(race ? race.entries.map((entry) => entry.frame) : [snapshot]));
      renderer.render(scene, camera.camera);
      canvas.dataset.tick = String(snapshot.tick);
      canvas.dataset.tunnel = String(insideTunnel);
      canvas.dataset.boundary = solidBoundary ? 'exercise' : 'barriers';
      canvas.dataset.cars = race ? String(race.entries.length) : obstacle ? '2' : '1';
      canvas.dataset.chassis = subject.root.name;
      canvas.dataset.pitCamera = String(atBox);
      if (paired && rivalCode) canvas.dataset.tvRival = rivalCode;
      else delete canvas.dataset.tvRival;
      canvas.dataset.wheels = String(subject.wheels.filter(({ pivot }) => pivot.visible).length);
      canvas.dataset.wing = String(subject.frontWing.visible);
      canvas.dataset.ghost = String(Boolean(ghost));
      canvas.dataset.guide = String(guidePoints?.length ?? 0);
      if (snapshot.road) canvas.dataset.elevation = String(snapshot.road.elevation);
    },
    dispose,
  };
}

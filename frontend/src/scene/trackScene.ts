import {
  BackSide, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Line, Mesh, PointLight, Scene,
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
import { buildTrackMeshes } from './trackMeshes';
import { WHEEL_RADIUS_M } from './vehiclePresentation';
import { buildWheelSpray } from './wheelSprayScene';

function skyDome(night: boolean, horizon: Color) {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: horizon },
      upper: { value: new Color(night ? '#142440' : '#5d9bcc') },
      glow: { value: new Color(night ? '#93acd7' : '#ffedc5').multiplyScalar(night ? 0.22 : 1) },
      sun: { value: new Vector3(-0.36, 0.42, -0.83).normalize() },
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
      varying vec3 ray;
      void main() {
        vec3 direction = normalize(ray);
        vec3 gradient = mix(horizon, upper, smoothstep(-0.03, 0.72, direction.y));
        float alignment = max(dot(direction, sun), 0.0);
        vec3 lighting = glow * (0.17 * pow(alignment, 12.0) + 0.65 * pow(alignment, 680.0));
        gl_FragColor = vec4(gradient + lighting, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new Mesh(new SphereGeometry(900, 24, 16), material);
  dome.renderOrder = -1;
  return dome;
}

export function createTrackScene(track: CircuitTrack, onContextLost: () => void, quality: GraphicsQuality = 'medium') {
  const renderer = new WebGLRenderer({ antialias: quality !== 'low' });
  const canvas = renderer.domElement;
  function contextLost(event: Event) {
    event.preventDefault();
    onContextLost();
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.tabIndex = 0;
  canvas.dataset.quality = quality;
  canvas.setAttribute('role', 'img');
  const camera = new CameraManager();
  const scene = new Scene();
  const night = track.id === 'jeddah';
  const horizon = new Color(night ? '#192845' : '#d5e2d9');
  const clearHorizon = horizon.clone();
  const wetHorizon = new Color(night ? '#28374e' : '#a6b4bc');
  scene.fog = new Fog(horizon, night ? 85 : 125, night ? 370 : 690);
  const sky = skyDome(night, horizon);
  const car = buildCar();
  const stoppedCar = night ? buildCar('#ffbc65') : undefined;
  const lights = night ? Array.from({ length: quality === 'low' ? 2 : 3 }, () => new PointLight('#dbe9ff', 0, 62, 2)) : [];
  const fleet = new Map<string, ReturnType<typeof buildCar>>();
  const wheels = new Map<ReturnType<typeof buildCar>, { tick: number; angle: number }>();
  const datum = track.elevation?.datum_m ?? 0;
  const debug = buildSceneDiagnostics(datum);
  const spray = buildWheelSpray(quality === 'low' ? 48 : quality === 'high' ? 128 : 88, datum, night);
  const daylight = night ? 0.55 : 1.8;
  const sunlight = new DirectionalLight(night ? '#9bbbf5' : '#fff0cb', daylight);
  function present(model: ReturnType<typeof buildCar>, frame: VehicleSnapshot) {
    const previous = wheels.get(model);
    const elapsed = previous ? (frame.tick - previous.tick) / 60 : 0;
    const angle = elapsed < 0 ? 0 : ((previous?.angle ?? 0) - elapsed * frame.forward / WHEEL_RADIUS_M) % (2 * Math.PI);
    wheels.set(model, { tick: frame.tick, angle });
    poseCar(model, frame, angle, datum);
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', contextLost);
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Line) {
        geometries.add(object.geometry);
        const entries = Array.isArray(object.material) ? object.material : [object.material];
        entries.forEach((material) => materials.add(material));
      }
      if (object instanceof InstancedMesh) object.dispose();
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    spray.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  let lampPositions: Vector3[];
  let barriers: Object3D | undefined;
  try {
    sunlight.position.set(-140, 220, -335);
    const ambient = new HemisphereLight(night ? '#98aacc' : '#e3f4ff', night ? '#6f7791' : '#a19475', night ? 1.45 : 2.0);
    scene.add(sky, car.root, debug.lines, spray.points, sunlight, ambient, ...lights);
    const scenery = buildScenery(track, night);
    lampPositions = scenery.lampPositions;
    const trackMeshes = buildTrackMeshes(track, night);
    barriers = trackMeshes.getObjectByName('track-barriers');
    scene.add(trackMeshes, scenery.group);
    if (stoppedCar) scene.add(stoppedCar.root);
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
      spray.resize(canvas.height);
    },
    draw(snapshot: VehicleSnapshot, mode: SceneCamera, diagnostics: MapView['diagnostics'], race?: RaceView,
      weather?: WeatherSnapshot, obstacle?: VehicleSnapshot, solidBoundary = false) {
      let subject = car;
      if (barriers) barriers.visible = solidBoundary;
      car.root.visible = !race;
      for (const model of fleet.values()) model.root.visible = Boolean(race);
      if (race) {
        for (const entry of race.entries) {
          let model = fleet.get(entry.code);
          if (!model) {
            model = buildCar(entry.color);
            fleet.set(entry.code, model);
            scene.add(model.root);
          }
          present(model, entry.frame);
          if (entry.code === race.selected) subject = model;
        }
      } else {
        present(car, snapshot);
      }
      if (stoppedCar) {
        stoppedCar.root.visible = Boolean(obstacle);
        if (obstacle) present(stoppedCar, obstacle);
      }
      camera.follow(mode, subject.root);
      if (night) {
        const nearby = lampPositions.map((point) => ({ point, distance: point.distanceToSquared(subject.root.position) }))
          .sort((a, b) => a.distance - b.distance).slice(0, lights.length);
        lights.forEach((light, index) => {
          const fixture = nearby[index];
          light.intensity = fixture ? 700 * Math.max(0, 1 - fixture.distance / 72 ** 2) : 0;
          if (fixture) light.position.copy(fixture.point).setY(8.75);
        });
        canvas.dataset.nightLights = String(lights.length);
      }
      sky.position.copy(camera.camera.position);
      if (scene.fog instanceof Fog) {
        const visibility = weather?.visibility ?? 1;
        const localWater = snapshot.tyres?.water ?? 0;
        horizon.copy(clearHorizon).lerp(wetHorizon, Math.max(weather?.rain ?? 0, 0.35 * localWater));
        scene.fog.color.copy(horizon);
        sunlight.intensity = daylight * (1 - 0.55 * (weather?.rain ?? 0));
        scene.fog.near = (night ? 85 : 125) * visibility;
        scene.fog.far = (night ? 370 : 690) * visibility;
      }
      debug.draw(snapshot, diagnostics);
      canvas.dataset.sprayParticles = String(spray.update(race ? race.entries.map((entry) => entry.frame) : [snapshot]));
      renderer.render(scene, camera.camera);
      canvas.dataset.tick = String(snapshot.tick);
      canvas.dataset.boundary = solidBoundary ? 'barriers' : 'runoff';
      canvas.dataset.cars = race ? String(race.entries.length) : obstacle ? '2' : '1';
      if (snapshot.road) canvas.dataset.elevation = String(snapshot.road.elevation);
    },
    dispose,
  };
}

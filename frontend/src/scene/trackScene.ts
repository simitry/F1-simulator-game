import {
  BackSide, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Line, Mesh, Scene,
  ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Material,
} from 'three';
import type { CircuitTrack, MapView } from '../circuitMap';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import { CameraManager } from './CameraManager';
import type { SceneCamera } from './cameraViews';
import { buildCar, poseCar } from './carModel';
import { buildSceneDiagnostics } from './sceneDiagnostics';
import { buildScenery } from './scenery';
import { buildTrackMeshes } from './trackMeshes';
import { WHEEL_RADIUS_M } from './vehiclePresentation';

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

export function createTrackScene(track: CircuitTrack, onContextLost: () => void) {
  const renderer = new WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  function contextLost(event: Event) {
    event.preventDefault();
    onContextLost();
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  const camera = new CameraManager();
  const scene = new Scene();
  const night = track.id === 'jeddah';
  const horizon = new Color(night ? '#465372' : '#d5e2d9');
  scene.fog = new Fog(horizon, night ? 85 : 125, night ? 370 : 690);
  const sky = skyDome(night, horizon);
  const car = buildCar();
  const debug = buildSceneDiagnostics();
  let lastTick: number | undefined;
  let wheelSpin = 0;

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
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  try {
    const sunlight = new DirectionalLight(night ? '#b8cdfd' : '#fff0cb', night ? 1.2 : 1.8);
    sunlight.position.set(-140, 220, -335);
    const ambient = new HemisphereLight(night ? '#9bafd7' : '#e3f4ff', night ? '#8c817f' : '#a19475', night ? 1.85 : 2.0);
    scene.add(sky, car.root, debug.lines, sunlight, ambient);
    scene.add(buildTrackMeshes(track, night), buildScenery(track, night));
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    canvas,
    resize(width: number, height: number) {
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      camera.resize(width, height);
    },
    draw(snapshot: VehicleSnapshot, mode: SceneCamera, diagnostics: MapView['diagnostics']) {
      const elapsed = lastTick === undefined ? 0 : (snapshot.tick - lastTick) / 60;
      wheelSpin = elapsed < 0 ? 0 : (wheelSpin - elapsed * snapshot.forward / WHEEL_RADIUS_M) % (2 * Math.PI);
      lastTick = snapshot.tick;
      poseCar(car, snapshot, wheelSpin);
      camera.follow(mode, car.root);
      sky.position.copy(camera.camera.position);
      debug.draw(snapshot, diagnostics);
      renderer.render(scene, camera.camera);
      canvas.dataset.tick = String(snapshot.tick);
    },
    dispose,
  };
}

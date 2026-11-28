import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CircleGeometry, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, TorusGeometry, TubeGeometry, Vector3, type Material,
} from 'three';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import { WHEEL_RADIUS_M } from './vehiclePresentation';

type Profile = readonly [x: number, halfWidth: number, base: number, top: number];
type Wheel = { pivot: Group; spin: Group; front: boolean };

function hull(profiles: Profile[], material: Material) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [index, [x, width, base, top]] of profiles.entries()) {
    positions.push(
      x, base, -width * 0.72, x, base, width * 0.72,
      x, base + 0.06, width, x, top, width * 0.66,
      x, top, -width * 0.66, x, base + 0.06, -width,
    );
    if (index === 0) continue;
    for (let side = 0; side < 6; side++) {
      const a = (index - 1) * 6 + side;
      const b = (index - 1) * 6 + (side + 1) % 6;
      indices.push(a, b, a + 6, b, b + 6, a + 6);
    }
  }
  const end = (profiles.length - 1) * 6;
  for (let side = 1; side < 5; side++) {
    indices.push(0, side + 1, side, end, end + side, end + side + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const faceted = geometry.toNonIndexed();
  geometry.dispose();
  faceted.computeVertexNormals();
  return new Mesh(faceted, material);
}

export function buildCar(paint = '#dd543e') {
  const root = new Group();
  const livery = new MeshPhysicalMaterial({ color: paint, side: DoubleSide, roughness: 0.38, clearcoat: 0.85, clearcoatRoughness: 0.30 });
  const trim = new MeshLambertMaterial({ color: '#f7a46a', side: DoubleSide });
  const carbon = new MeshLambertMaterial({ color: '#242830', side: DoubleSide });
  const rubber = new MeshStandardMaterial({ color: '#15181c', roughness: 0.82 });
  const alloy = new MeshLambertMaterial({ color: '#69717d' });
  const display = new MeshLambertMaterial({ color: '#94d3c6', emissive: '#3a9383', emissiveIntensity: 0.3 });
  const tailLight = new MeshBasicMaterial({ color: '#620e15' });
  const tailEmitter = new MeshLambertMaterial({ color: '#b62831', emissive: '#f82b30', emissiveIntensity: 0.12 });
  const wheels: Wheel[] = [];
  const frontWing = new Group();
  frontWing.position.x = 2.4;
  root.add(frontWing);

  function box(
    parent: Group, dimensions: [number, number, number], position: [number, number, number],
    material: Material,
  ) {
    const mesh = new Mesh(new BoxGeometry(...dimensions), material);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }

  function tube(points: [number, number, number][], radius: number, material: MeshLambertMaterial) {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
    return new Mesh(new TubeGeometry(curve, 12, radius, 6, false), material);
  }

  const shade = new Mesh(new CircleGeometry(1, 20), new MeshBasicMaterial({
    color: '#171819', transparent: true, opacity: 0.35, depthWrite: false,
  }));
  shade.rotation.x = -Math.PI / 2;
  shade.scale.set(2.7, 1.03, 1);
  shade.position.y = 0.051;
  root.add(shade);
  const floor = box(root, [3.2, 0.046, 1.53], [-0.40, 0.098, 0], carbon);
  floor.scale.x = 1.05;

  root.add(
    hull([[-2.52, 0.38, 0.22, 0.59], [-1.9, 0.57, 0.21, 0.70], [-0.7, 0.66, 0.18, 0.75],
      [0.37, 0.54, 0.18, 0.66], [1.17, 0.37, 0.18, 0.51], [2.22, 0.26, 0.21, 0.37],
      [2.67, 0.17, 0.26, 0.34]], livery),
    hull([[-2.16, 0.47, 0.13, 0.20], [-1.30, 0.77, 0.12, 0.22], [0.56, 0.72, 0.12, 0.23],
      [1.35, 0.39, 0.16, 0.24]], carbon),
    hull([[0.63, 0.17, 0.62, 0.66], [1.20, 0.12, 0.48, 0.53], [2.18, 0.09, 0.36, 0.39],
      [2.58, 0.055, 0.332, 0.353]], trim),
  );
  for (const side of [-1, 1]) {
    const pod = hull([[-1.65, 0.12, 0.26, 0.40], [-0.9, 0.30, 0.24, 0.54], [0.38, 0.24, 0.25, 0.49],
      [0.72, 0.13, 0.29, 0.44]], livery);
    pod.position.z = side * 0.46;
    root.add(pod);
    box(frontWing, [0.54, 0.28, 0.060], [0.03, 0.23, side * 1.04], livery);
    box(root, [0.47, 0.40, 0.07], [-2.51, 0.93, side * 0.76], livery);
    box(root, [0.18, 0.065, 0.24], [0.39, 0.86, side * 0.61], carbon);
    for (let vent = 0; vent < 4; vent++) {
      const slit = box(root, [0.055, 0.015, 0.24], [-0.6 - 0.12 * vent, 0.495 - 0.017 * vent, side * 0.62], carbon);
      slit.rotation.y = side * 0.19;
    }
    for (const height of [0.25, 0.41]) {
      root.add(tube([[1.26, height - 0.08, side * 0.32], [1.68, height, side * 0.57], [1.77, height, side * 0.86]], 0.022, carbon));
      root.add(tube([[-1.29, height - 0.03, side * 0.31], [-1.76, height, side * 0.62], [-1.85, height, side * 0.87]], 0.026, carbon));
    }
    const diffuser = box(root, [0.58, 0.17, 0.038], [-2.26, 0.155, side * 0.52], carbon);
    diffuser.rotation.z = -0.12;
  }
  box(frontWing, [0.70, 0.065, 2.10], [0.02, 0.155, 0], carbon);
  box(frontWing, [0.32, 0.055, 2.05], [-0.14, 0.245, 0], trim);
  box(frontWing, [0.16, 0.025, 1.83], [-0.11, 0.195, 0], livery);
  box(root, [0.45, 0.065, 1.56], [-2.47, 1.04, 0], carbon);
  box(root, [0.35, 0.050, 1.53], [-2.42, 0.86, 0], trim);
  box(root, [0.14, 0.035, 1.42], [-2.52, 0.95, 0], livery);
  box(root, [0.11, 0.42, 0.12], [-2.37, 0.68, 0], carbon);
  box(root, [0.08, 0.12, 0.16], [-2.56, 0.50, 0], tailLight);
  for (const side of [-1, 0, 1]) box(root, [0.028, 0.073, 0.025], [-2.61, 0.50, side * 0.044], tailEmitter);

  const cockpit = new Mesh(new CylinderGeometry(0.41, 0.34, 0.068, 10), carbon);
  cockpit.position.set(-0.28, 0.722, 0);
  cockpit.scale.x = 1.55;
  root.add(cockpit);
  box(root, [0.20, 0.31, 0.46], [-0.77, 0.86, 0], carbon);
  root.add(
    tube([[-0.86, 0.81, -0.43], [-0.31, 1.10, -0.45], [0.48, 1.10, -0.38], [0.85, 1.09, 0],
      [0.48, 1.10, 0.38], [-0.31, 1.10, 0.45], [-0.86, 0.81, 0.43]], 0.036, carbon),
    tube([[0.94, 0.56, 0], [0.90, 0.82, 0], [0.85, 1.09, 0]], 0.028, carbon),
  );

  const steeringWheel = new Group();
  steeringWheel.position.set(0.37, 0.90, 0);
  steeringWheel.rotation.z = 0.12;
  box(steeringWheel, [0.11, 0.15, 0.45], [0, 0, 0], carbon);
  box(steeringWheel, [0.012, 0.062, 0.155], [-0.06, 0.034, 0], display);
  for (const side of [-1, 1]) {
    box(steeringWheel, [0.10, 0.18, 0.068], [0, 0, side * 0.235], carbon);
    box(steeringWheel, [0.020, 0.028, 0.039], [-0.064, -0.034, side * 0.145], trim);
  }
  root.add(steeringWheel);

  const tyre = new CylinderGeometry(WHEEL_RADIUS_M, WHEEL_RADIUS_M, 0.35, 28, 1);
  tyre.rotateX(Math.PI / 2);
  const hub = new CylinderGeometry(0.185, 0.185, 0.023, 10);
  hub.rotateX(Math.PI / 2);
  const rim = new TorusGeometry(0.200, 0.018, 5, 14);
  const sidewall = new TorusGeometry(0.301, 0.011, 4, 28);
  const wheelRing = new MeshStandardMaterial({ color: '#434650', roughness: 0.84 });
  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const pivot = new Group();
      pivot.position.set(front ? 1.75 : -1.85, WHEEL_RADIUS_M + 0.022, side * 0.91);
      const spin = new Group();
      const face = side * (front ? 0.182 : 0.20);
      const tyreMesh = new Mesh(tyre, rubber);
      tyreMesh.scale.z = front ? 1 : 1.14;
      const hubMesh = new Mesh(hub, carbon);
      const rimMesh = new Mesh(rim, alloy);
      hubMesh.position.z = face;
      rimMesh.position.z = face + side * 0.01;
      const sidewallMesh = new Mesh(sidewall, wheelRing);
      sidewallMesh.position.z = face - side * 0.008;
      spin.add(tyreMesh, hubMesh, rimMesh, sidewallMesh);
      for (let spoke = 0; spoke < 5; spoke++) {
        const bar = box(spin, [0.028, 0.31, 0.011], [0, 0, face + side * 0.02], alloy);
        bar.rotation.z = Math.PI * spoke / 5;
      }
      pivot.add(spin);
      root.add(pivot);
      wheels.push({ pivot, spin, front });
    }
  }
  return { root, wheels, steeringWheel, tailLight: tailEmitter, frontWing };
}

export function poseCar(
  car: ReturnType<typeof buildCar>,
  snapshot: Pick<VehicleSnapshot, 'x' | 'y' | 'heading' | 'steering' | 'frontAxle' | 'rearAxle' | 'road' | 'damage'>,
  spin: number,
  datum = 0,
) {
  const grade = snapshot.road ? snapshot.road.gradeX * Math.cos(snapshot.heading) + snapshot.road.gradeY * Math.sin(snapshot.heading) : 0;
  car.root.position.set(snapshot.x, snapshot.road ? snapshot.road.elevation - datum : 0, -snapshot.y);
  car.root.rotation.set(0, snapshot.heading, Math.atan(grade), 'YZX');
  car.root.updateMatrixWorld(true);
  car.steeringWheel.rotation.x = -2.7 * snapshot.steering;
  const wing = snapshot.damage?.frontWing ?? 0;
  car.frontWing.rotation.x = 0.38 * wing;
  car.frontWing.rotation.z = -0.31 * wing;
  car.frontWing.visible = wing < 0.94;
  for (const { pivot, spin: wheel, front } of car.wheels) {
    pivot.position.x = front ? snapshot.frontAxle : -snapshot.rearAxle;
    pivot.rotation.y = front ? snapshot.steering : 0;
    pivot.rotation.x = Math.sign(pivot.position.z) * (snapshot.damage?.suspension ?? 0) * 0.16;
    wheel.rotation.z = spin;
  }
}

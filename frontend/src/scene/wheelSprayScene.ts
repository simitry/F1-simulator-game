import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { sprayStrength } from '../physics/wheelSpray';
import type { VehicleSnapshot } from '../physics/wasmTypes';
import { roster } from '../physics/roster';

export function buildWheelSpray(particlesPerCar: number, datum: number, night: boolean) {
  const capacity = particlesPerCar * roster.length;
  const positions = new Float32Array(capacity * 3);
  const appearance = new Float32Array(capacity * 2);
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const mist = new BufferAttribute(appearance, 2).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('mist', mist);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { height: { value: 540 }, light: { value: night ? 0.46 : 0.75 } },
    vertexShader: `
      attribute vec2 mist;
      uniform float height;
      varying float density;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.0);
        density = mist.y;
        gl_PointSize = clamp(height * projectionMatrix[1][1] * mist.x / max(0.2, -point.z), 1.0, 132.0);
        gl_Position = projectionMatrix * point;
      }
    `,
    fragmentShader: `
      uniform float light;
      varying float density;
      void main() {
        float radius = length(gl_PointCoord - vec2(0.5)) * 2.0;
        float fade = 1.0 - smoothstep(0.06, 1.0, radius);
        gl_FragColor = vec4(vec3(0.84, 0.92, 1.0) * light, density * fade * fade);
        #include <colorspace_fragment>
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  const seeds = Array.from({ length: particlesPerCar }, (_, i) => (i * 0.61803398875) % 1);
  return {
    points,
    resize(height: number) { material.uniforms.height.value = height; },
    update(frames: readonly VehicleSnapshot[]) {
      let cursor = 0;
      for (const frame of frames) {
        if (cursor === capacity) break;
        const strength = sprayStrength(frame);
        if (strength <= 0.005) continue;
        const speed = frame.forward;
        const elevation = (frame.road?.elevation ?? datum) - datum;
        for (let i = 0; i < particlesPerCar; i++) {
          const seed = seeds[i];
          const lifetime = 0.48 + 0.58 * seeds[(i + 5) % particlesPerCar];
          const phase = (frame.time / lifetime + seed) % 1;
          const age = phase * lifetime;
          const angle = frame.heading - frame.yawRate * age * 0.46;
          const wheel = i % 4;
          const along = (wheel < 2 ? -frame.rearAxle : frame.frontAxle) - speed * age * (0.55 + 0.36 * seed);
          const side = (wheel % 2 ? 1 : -1) * (0.91 + phase * (0.28 + seed * (1.8 + strength)));
          const dx = Math.cos(angle) * along - Math.sin(angle) * side;
          const dy = Math.sin(angle) * along + Math.cos(angle) * side;
          positions.set([frame.x + dx, elevation + dx * (frame.road?.gradeX ?? 0) + dy * (frame.road?.gradeY ?? 0)
            + 0.23 + phase * (0.30 + strength * (1.2 + 1.7 * seed)), -frame.y - dy], cursor * 3);
          appearance.set([0.26 + phase * (0.85 + 2.18 * strength), strength * (1 - phase) ** 1.25 * 0.31], cursor * 2);
          cursor++;
        }
      }
      geometry.setDrawRange(0, cursor);
      points.visible = cursor > 0;
      if (cursor) {
        position.needsUpdate = true;
        mist.needsUpdate = true;
      }
      return cursor;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

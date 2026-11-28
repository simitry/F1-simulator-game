import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector2, Vector3, type Camera } from 'three';

export function buildRain(capacity: number, night: boolean) {
  const geometry = new BufferGeometry();
  const drops = new Float32Array(capacity * 6 * 3);
  const corners = new Float32Array(capacity * 6 * 2);
  const strip = [-1, 0, 1, 0, -1, 1, -1, 1, 1, 0, 1, 1];
  for (let drop = 0; drop < capacity; drop++) {
    const x = (drop * 0.75487766625) % 1;
    const y = (drop * 0.56984029100) % 1;
    const z = (drop * 0.43857928777) % 1;
    drops.set([x, y, z, x, y, z, x, y, z, x, y, z, x, y, z, x, y, z], drop * 18);
    corners.set(strip, drop * 12);
  }
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(drops.length), 3));
  geometry.setAttribute('drop', new Float32BufferAttribute(drops, 3));
  geometry.setAttribute('corner', new Float32BufferAttribute(corners, 2));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    uniforms: {
      anchor: { value: new Vector3() }, time: { value: 0 }, rain: { value: 0 }, wind: { value: 0 }, windTravel: { value: 0 },
      viewport: { value: new Vector2(960, 540) }, motion: { value: new Vector3() },
      rainBrightness: { value: night ? 0.55 : 0.78 },
    },
    vertexShader: `
      attribute vec3 drop;
      attribute vec2 corner;
      uniform vec3 anchor;
      uniform float time;
      uniform float rain;
      uniform float wind;
      uniform float windTravel;
      uniform vec2 viewport;
      uniform vec3 motion;
      varying float alpha;
      varying vec2 stripCoord;
      void main() {
        float size = pow(fract(dot(drop, vec3(2.17, 7.29, 11.2))), 1.9);
        float phase = drop.z * 6.283;
        float gust = 0.76 + 0.22 * sin(time * 0.66 + phase);
        float drift = windTravel + wind * (0.22 / 0.66) * (cos(phase) - cos(time * 0.66 + phase));
        vec3 windDirection = vec3(0.60, 0.0, -0.22);
        vec3 fall = vec3(0.0, -mix(3.1, 9.6, size), 0.0);
        vec3 velocity = fall + windDirection * wind * gust;
        vec3 volume = vec3(55.0, 21.0, 55.0);
        vec3 origin = anchor + vec3(0.0, 5.7, 0.0);
        vec3 point = origin + mod(drop * volume + fall * time + windDirection * drift - origin + volume * 0.5, volume) - volume * 0.5;
        float bottom = point.y - anchor.y;
        vec2 edge = 0.5 * volume.xz - abs(point.xz - anchor.xz);
        vec4 eye = viewMatrix * vec4(point, 1.0);
        float distance = length(eye.xyz);
        alpha = smoothstep(0.9, 3.8, distance) * (1.0 - smoothstep(16.0, 38.0, distance))
          * smoothstep(-0.18, 0.83, bottom) * (1.0 - smoothstep(10.0, 15.5, bottom))
          * smoothstep(0.0, 5.0, min(edge.x, edge.y)) * (0.25 + 0.60 * rain) * mix(0.48, 1.0, size);
        vec3 tail = point - (velocity - motion) * mix(0.012, 0.033, size);
        vec4 a = projectionMatrix * viewMatrix * vec4(tail, 1.0);
        vec4 b = projectionMatrix * eye;
        stripCoord = corner;
        if (a.w < 0.8 || b.w < 0.8) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 tangent = (b.xy / b.w - a.xy / a.w) * viewport;
        vec2 crosswise = vec2(-tangent.y, tangent.x) / max(0.1, length(tangent));
        vec4 clip = mix(a, b, corner.y);
        float diameter = mix(0.0013, 0.0047, size);
        float width = clamp(0.85 + diameter * viewport.y * projectionMatrix[1][1] / max(1.0, 2.0 * distance), 0.9, 2.35);
        clip.xy += crosswise * corner.x * width * clip.w / viewport;
        gl_Position = clip;
      }
    `,
    fragmentShader: `
      uniform float rainBrightness;
      varying float alpha;
      varying vec2 stripCoord;
      void main() {
        float across = 1.0 - smoothstep(0.12, 1.0, abs(stripCoord.x));
        float along = smoothstep(0.0, 0.76, stripCoord.y) * (1.0 - smoothstep(0.87, 1.0, stripCoord.y));
        float coverage = across * along;
        gl_FragColor = vec4(vec3(0.79, 0.88, 0.95) * rainBrightness, alpha * coverage);
        #include <colorspace_fragment>
      }
    `,
  });
  const streaks = new Mesh(geometry, material);
  streaks.frustumCulled = false;
  streaks.renderOrder = 3;
  let previousTime = 0;
  let previousWind = 0;
  let travel = 0;
  return {
    streaks,
    resize(width: number, height: number) { material.uniforms.viewport.value.set(width, height); },
    update(camera: Camera, elevation: number, time: number, rain: number, wind: number, speed: number, heading: number) {
      const count = rain < 0.02 ? 0 : Math.round(capacity * Math.sqrt(rain));
      streaks.visible = count > 0;
      geometry.setDrawRange(0, count * 6);
      material.uniforms.anchor.value.set(camera.position.x, elevation, camera.position.z);
      material.uniforms.time.value = time;
      material.uniforms.rain.value = rain;
      material.uniforms.wind.value = wind;
      travel = time < previousTime ? time * wind * 0.76 : travel + (time - previousTime) * (previousWind + wind) * 0.38;
      previousTime = time;
      previousWind = wind;
      material.uniforms.windTravel.value = travel;
      material.uniforms.motion.value.set(0.54 * speed * Math.cos(heading), 0, -0.54 * speed * Math.sin(heading));
      return count;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

import { DataTexture, LinearFilter, Mesh, MeshLambertMaterial, MeshStandardMaterial, RedFormat, Vector4, type Object3D } from 'three';
import type { Floodlight } from '../trackSurroundings';

const resolution = 3;
const reach = 38;

export function buildFloodlightMap(fixtures: Floodlight[]) {
  const heads = fixtures.map(({ head: [east, north] }) => [east, -north]);
  const minX = Math.min(...heads.map(([x]) => x)) - reach - resolution;
  const minZ = Math.min(...heads.map(([, z]) => z)) - reach - resolution;
  const width = Math.ceil((Math.max(...heads.map(([x]) => x)) + reach + resolution - minX) / resolution);
  const height = Math.ceil((Math.max(...heads.map(([, z]) => z)) + reach + resolution - minZ) / resolution);
  const energy = new Float32Array(width * height);
  for (const [x, z] of heads) {
    const left = Math.max(0, Math.floor((x - reach - minX) / resolution));
    const right = Math.min(width - 1, Math.floor((x + reach - minX) / resolution));
    const top = Math.max(0, Math.floor((z - reach - minZ) / resolution));
    const bottom = Math.min(height - 1, Math.floor((z + reach - minZ) / resolution));
    for (let row = top; row <= bottom; row++) {
      const dz = minZ + (row + 0.5) * resolution - z;
      for (let column = left; column <= right; column++) {
        const dx = minX + (column + 0.5) * resolution - x;
        const coverage = Math.max(0, 1 - (dx * dx + dz * dz) / (reach * reach));
        energy[row * width + column] += coverage * (0.13 + 0.82 * coverage * coverage);
      }
    }
  }

  const pixels = Uint8Array.from(energy, (level) => Math.round(255 * Math.min(1, level)));
  const texture = new DataTexture(pixels, width, height, RedFormat);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const area = new Vector4(minX, minZ, width * resolution, height * resolution);
  const lit = new WeakSet<MeshLambertMaterial | MeshStandardMaterial>();

  function apply(object: Object3D) {
    object.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!(material instanceof MeshLambertMaterial || material instanceof MeshStandardMaterial) || lit.has(material)) continue;
        lit.add(material);
        const programKey = material.customProgramCacheKey();
        const compile = material.onBeforeCompile;
        material.customProgramCacheKey = () => `${programKey}/floodlight-map`;
        material.onBeforeCompile = (shader, renderer) => {
          compile.call(material, shader, renderer);
          shader.uniforms.floodlightMap = { value: texture };
          shader.uniforms.floodlightArea = { value: area };
          shader.vertexShader = 'varying vec3 floodlightPoint;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
            #include <worldpos_vertex>
            vec4 floodlightPosition = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              floodlightPosition = instanceMatrix * floodlightPosition;
            #endif
            floodlightPoint = (modelMatrix * floodlightPosition).xyz;
          `);
          shader.fragmentShader = `
            uniform sampler2D floodlightMap;
            uniform vec4 floodlightArea;
            varying vec3 floodlightPoint;
          ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
            vec2 floodlightUv = (floodlightPoint.xz - floodlightArea.xy) / floodlightArea.zw;
            float floodlightEnergy = texture2D(floodlightMap, floodlightUv).r;
            float floodlightAngle = mix(0.48, 1.0, clamp(dot(normal, viewMatrix[1].xyz), 0.0, 1.0));
            outgoingLight += floodlightEnergy * floodlightAngle * diffuseColor.rgb * vec3(0.95, 1.15, 1.48);
            #include <opaque_fragment>
          `);
        };
      }
    });
  }

  return { texture, area, apply, dispose: () => texture.dispose() };
}

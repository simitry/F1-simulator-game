import { MeshLambertMaterial } from 'three';

export function groundMaterial() {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 groundPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      groundPoint = (modelMatrix * vec4(position, 1.0)).xz;
    `);
    shader.fragmentShader = `
      varying vec2 groundPoint;
      float groundHash(vec2 p) { return fract(sin(dot(p, vec2(138.3, 211.7))) * 43758.54); }
      float groundNoise(vec2 p) {
        vec2 cell = floor(p), blend = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(groundHash(cell), groundHash(cell + vec2(1., 0.)), blend.x),
          mix(groundHash(cell + vec2(0., 1.)), groundHash(cell + 1.), blend.x), blend.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float detail = groundNoise(groundPoint * 5.7);
      float patches = groundNoise(groundPoint * 0.16);
      float fade = 1.0 - smoothstep(0.07, 0.35, length(fwidth(groundPoint)));
      diffuseColor.rgb *= mix(vec3(0.81, 0.84, 0.81), vec3(1.17, 1.14, 1.05), patches)
        * mix(1.0, mix(0.73, 1.27, detail), fade);
    `);
  };
  return material;
}

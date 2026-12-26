import * as THREE from 'three';
import { __glsl_chunks_common__, __glsl_chunks_noise__ } from '../_glsl.js';
import { SolarUniforms } from './_solar.js';

export class OvercastClouds extends THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  constructor(skyRadius: number) {
    super(
      new THREE.SphereGeometry(skyRadius * 0.97, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthTest: true,
        depthWrite: false,
        uniforms: {
          sunDirection: SolarUniforms.sunDirection,
          uTime: { value: 0 },
        },
        vertexShader: /* glsl */ `
          #include <logdepthbuf_pars_vertex>
          ${__glsl_chunks_common__}
          varying vec3 vDirection;

          void main() {
            vDirection = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          uniform vec3 sunDirection;
          uniform float uTime;
          varying vec3 vDirection;

          ${__glsl_chunks_noise__}

          void main() {
            #include <logdepthbuf_fragment>
            vec3 direction = normalize(vDirection);
            if (direction.y < -0.1) discard;

            vec2 drift = vec2(uTime * 0.0015, uTime * 0.0007);
            vec2 uv = direction.xz * 3.2 + drift;
            float detail = perlinNoise(uv) * 0.65
              + perlinNoise(uv * 2.4 - drift * 0.5) * 0.35;
            float daylight = smoothstep(-0.2, 0.12, sunDirection.y);
            vec3 darkCloud = mix(vec3(0.025, 0.032, 0.045), vec3(0.34, 0.36, 0.39), daylight);
            vec3 lightCloud = mix(vec3(0.065, 0.075, 0.095), vec3(0.64, 0.66, 0.68), daylight);
            vec3 cloud = mix(darkCloud, lightCloud, clamp(0.55 + detail * 0.9, 0.0, 1.0));
            gl_FragColor = vec4(cloud, 1.0);
          }
        `,
      }),
    );
    this.name = 'overcast-clouds';
    this.renderOrder = -95;
  }

  update(deltaTime: number): void {
    this.material.uniforms.uTime.value += deltaTime;
  }

  dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

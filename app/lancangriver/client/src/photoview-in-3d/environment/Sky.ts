import * as THREE from 'three';
import { getMoonIllumination, getMoonPosition } from 'suncalc';
import type { LatLng } from '@/calc/types';
import { DEFAULT_DAYTIME, setSolarDaytime, SolarUniforms } from './_solar.js';
import { __glsl_chunks_common__ } from '../_glsl.js';

export type SkyOptions = {
  r: number;
  DAYTIME?: string;
};

export type SolarMeshOptions = {
  /** Celestial sphere radius */
  r: number;
  /** Relative angular size of the sun disc. Default 0.04 (approx 2.3 degrees) */
  sizeRatio?: number;
};

export class SolarMesh extends THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> {
  readonly updatePosition: () => void;

  constructor({ r, sizeRatio = 0.04 }: SolarMeshOptions) {
    const sunRadius = r * sizeRatio;
    const geometry = new THREE.CircleGeometry(sunRadius, 48);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...SolarUniforms,
        coreColor: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: /* glsl */ `
        #include <logdepthbuf_pars_vertex>

        ${__glsl_chunks_common__}

        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>

        uniform vec3 coreColor;
        uniform vec3 coronaColor;
        uniform vec3 flareColor;
        varying vec2 vUv;

        void main() {
          #include <logdepthbuf_fragment>
          vec2 center = vUv - vec2(0.5);
          float dist = length(center) * 2.0;

          if (dist > 1.0) discard;

          // 1. Intensely bright inner core disc
          float core = 1.0 - smoothstep(0.0, 0.25, dist);

          // 2. Soft golden corona
          float corona = 1.0 - smoothstep(0.15, 0.65, dist);

          // 3. Diffuse atmospheric outer flare
          float flare = pow(1.0 - smoothstep(0.35, 1.0, dist), 2.0);

          vec3 col = coreColor * (core * 1.6) + coronaColor * (corona * 0.9) + flareColor * (flare * 0.5);
          float alpha = clamp(core * 1.0 + corona * 0.8 + flare * 0.4, 0.0, 1.0);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    super(geometry, material);
    this.name = 'solar-mesh';

    // Set renderOrder after sky sphere (-100) and place slightly inside radius (0.985 * r) to prevent z-fighting
    this.renderOrder = -90;

    this.updatePosition = () => {
      const sunDir = SolarUniforms.sunDirection.value;
      this.visible = sunDir.y > -0.08;
      const distance = r * 0.985;
      this.position.copy(sunDir).multiplyScalar(distance);
      this.lookAt(0, 0, 0);
    };

    this.updatePosition();
    this.onBeforeRender = this.updatePosition;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class LunarMesh extends THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> {
  constructor(private readonly skyRadius: number) {
    const geometry = new THREE.CircleGeometry(skyRadius * 0.0045, 48);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      uniforms: {
        lightDirection: { value: new THREE.Vector3(0, 0, 1) },
      },
      vertexShader: /* glsl */ `
        #include <logdepthbuf_pars_vertex>
        ${__glsl_chunks_common__}
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform vec3 lightDirection;
        varying vec2 vUv;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 p = (vUv - 0.5) * 2.0;
          float radiusSquared = dot(p, p);
          if (radiusSquared > 1.0) discard;
          vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - radiusSquared)));
          float illumination = smoothstep(-0.02, 0.02, dot(normal, lightDirection));
          float edge = 1.0 - smoothstep(0.97, 1.0, radiusSquared);
          gl_FragColor = vec4(vec3(0.92, 0.92, 0.86), illumination * edge * 0.9);
        }
      `,
    });

    super(geometry, material);
    this.name = 'lunar-mesh';
    this.renderOrder = -90;
    this.visible = false;
  }

  setDateTime(date: Date, location: LatLng): void {
    const { altitude, azimuth, parallacticAngle } =
      getMoonPosition(date, location.lat, location.lng);
    const { fraction, angle } = getMoonIllumination(date);
    if (![altitude, azimuth, parallacticAngle, fraction, angle].every(Number.isFinite)) {
      throw new Error('Could not calculate the moon position and illumination.');
    }

    const elevation = THREE.MathUtils.degToRad(altitude);
    const bearing = THREE.MathUtils.degToRad(azimuth);
    const direction = new THREE.Vector3(
      Math.cos(elevation) * Math.sin(bearing),
      Math.sin(elevation),
      -Math.cos(elevation) * Math.cos(bearing),
    );
    this.position.copy(direction).multiplyScalar(this.skyRadius * 0.985);
    const orientation = new THREE.Matrix4().lookAt(
      new THREE.Vector3(), this.position, new THREE.Vector3(0, 1, 0),
    );
    this.quaternion.setFromRotationMatrix(orientation);

    // SunCalc's limb angle is anticlockwise from the local zenith.
    const limbAngle = THREE.MathUtils.degToRad(angle - parallacticAngle);
    const depth = THREE.MathUtils.clamp(2 * fraction - 1, -1, 1);
    const lateral = Math.sqrt(1 - depth * depth);
    this.material.uniforms.lightDirection.value.set(
      -Math.sin(limbAngle) * lateral, Math.cos(limbAngle) * lateral, depth,
    );
    this.visible = altitude > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class Sky extends THREE.Mesh<THREE.SphereGeometry, SkyMaterial> {
  readonly solarMesh: SolarMesh;
  readonly lunarMesh: LunarMesh;

  constructor({ DAYTIME = DEFAULT_DAYTIME, r }: SkyOptions) {
    if (DAYTIME) {
      setSolarDaytime(DAYTIME);
    }

    super(new THREE.SphereGeometry(r, 64, 64), new SkyMaterial(r));
    this.renderOrder = -100;

    const skyUniforms = this.material.uniforms;

    skyUniforms['turbidity'].value = 1;
    skyUniforms['rayleigh'].value = 1;
    skyUniforms['mieCoefficient'].value = 0.002;
    skyUniforms['mieDirectionalG'].value = 0.6;

    this.solarMesh = new SolarMesh({ r });
    this.lunarMesh = new LunarMesh(r);
    this.add(this.solarMesh, this.lunarMesh);

    const moonScale = new THREE.Vector3();
    this.onBeforeRender = () => {
      skyUniforms.moonVisible.value = this.lunarMesh.visible ? 1 : 0;
      if (this.lunarMesh.visible) {
        this.lunarMesh.getWorldPosition(skyUniforms.moonPosition.value);
        this.lunarMesh.getWorldDirection(skyUniforms.moonNormal.value);
        this.lunarMesh.getWorldScale(moonScale);
        skyUniforms.moonRadius.value = this.lunarMesh.geometry.parameters.radius * moonScale.x;
      }
    };
  }

  update(time: number) {
    this.material.uniforms.uTime.value = time;
  }

  setOvercast(overcast: boolean): void {
    this.solarMesh.material.visible = !overcast;
    this.lunarMesh.material.visible = !overcast;
  }

  setHaze(strength: number): void {
    this.material.uniforms.weatherHaze.value = strength;
  }

  dispose() {
    this.solarMesh.dispose();
    this.lunarMesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

class SkyMaterial extends THREE.ShaderMaterial {
  constructor(r: number = 1) {
    super({
      side: THREE.BackSide,
      wireframe: false,
      depthWrite: true,
      vertexShader: /*glsl */ `
        #include <logdepthbuf_pars_vertex>
        uniform float radius;

        varying float vAlt;
        varying vec3 vPos;
        varying vec3 vWorldPos;

        ${__glsl_chunks_common__}

        void main() {
          vPos = position;
          vAlt = position.y / radius;
          vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /*glsl */ `
        #include <logdepthbuf_pars_fragment>

        uniform vec3 skyZenith;
        uniform vec3 skyHorizon;
        uniform vec3 skyHaze;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        uniform vec3 moonPosition;
        uniform vec3 moonNormal;
        uniform float moonRadius;
        uniform float moonVisible;
        uniform float uTime;
        uniform float weatherOvercast;
        uniform float weatherHaze;

        varying float vAlt;
        varying vec3 vPos;
        varying vec3 vWorldPos;

        vec3 twilightHorizon(vec3 color, float sunFacing, float twilight) {
          float warmth = smoothstep(0.0, 0.02, color.r - color.b);
          float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
          vec3 cool = luminance * vec3(0.82, 0.96, 1.20);
          float facingSun = smoothstep(-0.3, 0.9, sunFacing);
          return mix(color, mix(cool, color, facingSun), twilight * warmth);
        }

        float starHash(vec3 cell) {
          return fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
        }

        float starsAt(vec3 direction) {
          vec3 a = abs(direction);
          vec2 uv;
          float face;
          if (a.x >= a.y && a.x >= a.z) {
            uv = direction.yz / a.x;
            face = direction.x > 0.0 ? 0.0 : 1.0;
          } else if (a.y >= a.z) {
            uv = direction.xz / a.y;
            face = direction.y > 0.0 ? 2.0 : 3.0;
          } else {
            uv = direction.xy / a.z;
            face = direction.z > 0.0 ? 4.0 : 5.0;
          }
          vec2 grid = uv * 75.0;
          vec3 cell = vec3(floor(grid), face);
          float brightness = starHash(cell);
          vec2 center = 0.2 + 0.6 * vec2(
            starHash(cell + vec3(13.0, 0.0, 0.0)),
            starHash(cell + vec3(0.0, 17.0, 0.0))
          );
          float distanceToStar = length(fract(grid) - center);
          float radius = mix(0.09, 0.2, starHash(cell + vec3(0.0, 0.0, 23.0)));
          float antialias = fwidth(distanceToStar);
          float disc = 1.0 - smoothstep(radius - antialias, radius + antialias, distanceToStar);
          return disc * step(0.98, brightness) *
            mix(0.35, 0.9, starHash(cell + vec3(19.0, 7.0, 0.0)));
        }

        void main() {
          #include <logdepthbuf_fragment>

          // 1. Normalized viewing direction to sky dome
          vec3 viewDir = normalize(vPos);
          vec3 lightDir = normalize(sunDirection);

          // 2. Solar phase forward scattering (warm sunset glow around the sun)
          float cosAngle = dot(viewDir, lightDir);
          float sunProximity = max(0.0, cosAngle);
          float sunGlow = pow(sunProximity, 4.0) * smoothstep(0.45, -0.05, vAlt)
            * smoothstep(-0.1, 0.0, vAlt);

          // 3. Vertical atmospheric gradient (horizon haze -> horizon -> zenith)
          float twilight = smoothstep(-0.208, -0.105, lightDir.y) *
            (1.0 - smoothstep(0.105, 0.31, lightDir.y));
          float horizontalLength = length(viewDir.xz) * length(lightDir.xz);
          float sunFacing = dot(viewDir.xz, lightDir.xz) / max(horizontalLength, 0.0001);
          float skyFactor = smoothstep(-0.05, 0.35, vAlt);
          vec3 verticalGradient = mix(
            twilightHorizon(skyHaze, sunFacing, twilight),
            mix(twilightHorizon(skyHorizon, sunFacing, twilight), skyZenith, skyFactor),
            smoothstep(0.0, 0.15, skyFactor)
          );
          // Continue the atmosphere below the horizon instead of exposing the background.
          verticalGradient *= mix(0.65, 1.0, smoothstep(-1.0, 0.0, vAlt));

          // 4. Blend warm directional sun glow into the sky
          vec3 sky = mix(verticalGradient, sunColor, sunGlow * 0.75 * (1.0 - weatherOvercast));
          float skyLuminance = dot(verticalGradient, vec3(0.2126, 0.7152, 0.0722));
          sky = mix(sky, vec3(skyLuminance * 0.8), weatherOvercast);
          float hazeLuminance = dot(skyHaze, vec3(0.2126, 0.7152, 0.0722)) * 0.8;
          vec3 hazeColor = mix(skyHaze, vec3(hazeLuminance), weatherOvercast);
          sky = mix(sky, hazeColor, weatherHaze * (1.0 - smoothstep(0.0, 0.22, viewDir.y)));

          float night = 1.0 - smoothstep(-0.208, -0.035, lightDir.y);
          if (night > 0.0 && viewDir.y > 0.02) {
            float stars = starsAt(viewDir) * night * smoothstep(0.02, 0.2, viewDir.y);
            if (stars > 0.0 && moonVisible > 0.5) {
              vec3 ray = normalize(vWorldPos - cameraPosition);
              float denominator = dot(ray, moonNormal);
              if (abs(denominator) > 0.00001) {
                float distanceToMoon = dot(moonPosition - cameraPosition, moonNormal) / denominator;
                vec3 intersection = cameraPosition + ray * distanceToMoon;
                if (distanceToMoon > 0.0 && distance(intersection, moonPosition) < moonRadius) {
                  stars = 0.0;
                }
              }
            }
            sky += vec3(0.8, 0.85, 1.0) * stars * (1.0 - weatherOvercast);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
      uniforms: {
        ...SolarUniforms,
        moonPosition: { value: new THREE.Vector3() },
        moonNormal: { value: new THREE.Vector3() },
        moonRadius: { value: 0 },
        moonVisible: { value: 0 },
        radius: { value: r },
        turbidity: { value: 2 },
        rayleigh: { value: 3.5 },
        mieCoefficient: { value: 0.002 },
        mieDirectionalG: { value: 0.8 },
        uTime: { value: 0 },
        weatherHaze: { value: 0 },
      },
    });
  }
}

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CloudLayer } from '../photoview-in-3d/environment/_cloud';
import { Sky } from '../photoview-in-3d/environment/Sky';
import {
  setSolarPreviewElevation,
  SolarUniforms,
  type SolarColorKeyframe,
} from '../photoview-in-3d/environment/_solar';
import { tileFragmentShader } from '../photoview-in-3d/terrain/_tile';

const terrainVertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  varying vec2 vUv;
  varying float vViewZ;
  varying vec3 vWorldPosition;
  varying vec3 vTerrainNormal;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vTerrainNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * worldPosition;
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }
`;

function createTerrain() {
  const geometry = new THREE.PlaneGeometry(9000, 9000, 160, 160);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const ridge = 1100 * Math.exp(-((x + 600) ** 2 / 4_000_000 + z ** 2 / 10_000_000));
    const hills = 450 * Math.exp(-((x - 1900) ** 2 + (z + 1800) ** 2) / 3_000_000);
    const detail = 100 * Math.sin(x / 420) * Math.cos(z / 620);
    positions.setY(i, ridge + hills + detail);
  }
  geometry.computeVertexNormals();

  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const variation = 12 * Math.sin(x / 23) * Math.cos(y / 31)
        + 6 * Math.sin(x / 7) * Math.sin(y / 9);
      const index = (y * size + x) * 4;
      pixels[index] = 110 + variation;
      pixels[index + 1] = 120 + variation;
      pixels[index + 2] = 100 + variation;
      pixels[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...SolarUniforms,
      satelliteTexture: { value: texture },
      hasSatellite: { value: 1 },
      idColor: { value: new THREE.Color() },
      saturation: { value: 3 },
      contrast: { value: 0.8 },
      brightness: { value: 0.78 },
    },
    vertexShader: terrainVertexShader,
    fragmentShader: tileFragmentShader,
  });
  return { mesh: new THREE.Mesh(geometry, material), texture };
}

export function createPreview(mount: HTMLDivElement) {
  const scene = new THREE.Scene();
  scene.background = SolarUniforms.skyHorizon.value;
  const camera = new THREE.PerspectiveCamera(48, 1, 1, 100_000);
  camera.position.set(5500, 3300, 7500);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 700, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minDistance = 2500;
  controls.maxDistance = 16000;

  const sky = new Sky({ r: 35_000 });
  scene.add(sky);
  const terrain = createTerrain();
  scene.add(terrain.mesh);

  const cloud = new CloudLayer({
    sizeMeters: 6500,
    altitudeMeters: 2200,
    displacementMeters: 450,
    sphereRadiusMeters: 40_000,
    uvScale: 5.5,
    coverage: 0.66,
    opacity: 0.75,
    cloudColor: new THREE.Color(0xffffff),
    cloudShadowColor: new THREE.Color(0x94acc4),
  });
  cloud.position.set(1800, 0, -1800);
  cloud.material.side = THREE.DoubleSide;
  scene.add(cloud);

  const setElevation = (value: number, keyframes?: readonly SolarColorKeyframe[]) => {
    setSolarPreviewElevation(value, keyframes);
    sky.solarMesh.updatePosition();
  };
  setElevation(16);

  const resize = () => {
    const { clientWidth, clientHeight } = mount;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();

  const timer = new THREE.Timer();
  renderer.setAnimationLoop(() => {
    timer.update();
    cloud.update(timer.getDelta());
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    setElevation,
    dispose() {
      renderer.setAnimationLoop(null);
      timer.dispose();
      observer.disconnect();
      controls.dispose();
      terrain.mesh.geometry.dispose();
      terrain.mesh.material.dispose();
      terrain.texture.dispose();
      const demTexture = cloud.material.uniforms.demAtlas.value;
      if (demTexture instanceof THREE.Texture) demTexture.dispose();
      cloud.dispose();
      sky.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

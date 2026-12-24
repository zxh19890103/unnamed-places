import * as THREE from 'three';
import cloudAtlasUrl from '/clouds_in-one.png?url';
import { SolarUniforms } from './_solar.js';

const CLOUD_COVERAGE_SCALE = 2;
const CLOUD_HEIGHT_ABOVE_DEM_MEDIAN = 800;

export type CloudOptions = {
  groundBounds: THREE.Box3;
  altitude: readonly [number, number];
  size: readonly [number, number];
  count: number;
  seed: number;
  opacity: number;
};

export function terrainCloudOptions(groundBounds: THREE.Box3): CloudOptions {
  const size = groundBounds.getSize(new THREE.Vector3());
  return {
    groundBounds,
    // DEM-normalized terrain has median elevation at 0 m, so hold clouds
    // 800 m above the median terrain elevation.
    altitude: [CLOUD_HEIGHT_ABOVE_DEM_MEDIAN, CLOUD_HEIGHT_ABOVE_DEM_MEDIAN],
    size: [500, 1_500],
    count: Math.min(80, Math.max(
      1,
      Math.round((size.x * size.z / 25_000_000) * 10 * CLOUD_COVERAGE_SCALE ** 2),
    )),
    seed: 42,
    opacity: 0.9,
  };
}

function seededRandom(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createClouds(
  scene: THREE.Scene,
  render: () => void,
  options: CloudOptions,
  loader: THREE.TextureLoader,
) {
  const group = new THREE.Group();
  group.name = 'atlas-clouds';
  const textures: THREE.Texture[] = [];
  const materials = new Map<number, THREE.SpriteMaterial>();
  const random = seededRandom(options.seed);
  let disposed = false;

  const center = options.groundBounds.getCenter(new THREE.Vector3());
  const extent = options.groundBounds.getSize(new THREE.Vector3()).multiplyScalar(CLOUD_COVERAGE_SCALE);
  const padding = options.size[1] / Math.SQRT2;
  const bounds = new THREE.Box3(
    new THREE.Vector3(center.x - extent.x / 2 - padding, options.altitude[0] - padding,
      center.z - extent.z / 2 - padding),
    new THREE.Vector3(center.x + extent.x / 2 + padding, options.altitude[1] + padding,
      center.z + extent.z / 2 + padding),
  );
  scene.add(group);

  const atlas = loader.load(
    cloudAtlasUrl,
    (texture) => {
      if (disposed) return;
      texture.colorSpace = THREE.SRGBColorSpace;

      for (let i = 0; i < options.count; i += 1) {
        const cell = Math.floor(random() * 25);
        let material = materials.get(cell);
        if (!material) {
          const map = texture.clone();
          map.repeat.set(1 / 5, 1 / 5);
          map.offset.set((cell % 5) / 5, (4 - Math.floor(cell / 5)) / 5);
          map.needsUpdate = true;
          textures.push(map);
          material = new THREE.SpriteMaterial({
            map, transparent: true, opacity: options.opacity, depthWrite: false,
            toneMapped: false,
          });
          materials.set(cell, material);
        }
        const sprite = new THREE.Sprite(material);
        sprite.onBeforeRender = () => {
          sprite.material.color.copy(SolarUniforms.sunColor.value)
            .lerp(SolarUniforms.sunAmbient.value, 0.25);
        };
        sprite.position.set(
          center.x + (random() - 0.5) * extent.x,
          THREE.MathUtils.lerp(options.altitude[0], options.altitude[1], random()),
          center.z + (random() - 0.5) * extent.z,
        );
        const size = THREE.MathUtils.lerp(options.size[0], options.size[1], random());
        sprite.scale.set(size, size, 1);
        group.add(sprite);
      }
      render();
    },
    undefined,
    (error) => console.error('Failed to load photo viewer cloud atlas:', error),
  );

  return {
    group,
    bounds,
    dispose: () => {
      disposed = true;
      scene.remove(group);
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      atlas.dispose();
    },
  };
}

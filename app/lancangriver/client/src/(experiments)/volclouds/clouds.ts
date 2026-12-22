import * as THREE from 'three';
import cloudAtlasUrl from '/clouds_in-one.png?url';

export type CloudOptions = {
  worldSize: number;
  altitude: readonly [number, number];
  size: readonly [number, number];
  count: number;
  seed: number;
  opacity: number;
};

function seededRandom(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createClouds(scene: THREE.Scene, render: () => void, options: CloudOptions) {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const materials = new Map<number, THREE.SpriteMaterial>();
  const random = seededRandom(options.seed);
  let disposed = false;

  scene.add(group);

  const atlas = new THREE.TextureLoader().load(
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
            map,
            transparent: true,
            opacity: options.opacity,
            depthWrite: false,
          });
          materials.set(cell, material);
        }

        const sprite = new THREE.Sprite(material);
        const x = (random() - 0.5) * options.worldSize;
        const z = (random() - 0.5) * options.worldSize;
        const altitude = THREE.MathUtils.lerp(options.altitude[0], options.altitude[1], random());
        const size = THREE.MathUtils.lerp(options.size[0], options.size[1], random());
        sprite.position.set(x, altitude, z);
        sprite.scale.set(size, size, 1);
        group.add(sprite);
      }

      render();
    },
    undefined,
    (error) => console.error('Failed to load cloud atlas:', error),
  );

  return () => {
    disposed = true;
    scene.remove(group);
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    atlas.dispose();
  };
}

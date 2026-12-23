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

export type CloudPlacementStats = {
  requested: number;
  placed: number;
  blocked: number;
  unavailable: number;
};

const TERRAIN_CLEARANCE = 100;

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
  terrainBounds: THREE.Box3,
  demMedian: number,
  sampleTerrain: (x: number, z: number) => number | null,
  onStats: (stats: CloudPlacementStats) => void,
) {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const materials = new Map<number, THREE.SpriteMaterial>();
  const random = seededRandom(options.seed);
  let disposed = false;
  let placed = 0;
  let blocked = 0;
  let unavailable = 0;
  const rejectedMarkers: THREE.Mesh[] = [];
  const markerGeometry = new THREE.SphereGeometry(90, 8, 6);
  const blockedMaterial = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const unavailableMaterial = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

  const minX = Math.max(terrainBounds.min.x, -options.worldSize / 2);
  const maxX = Math.min(terrainBounds.max.x, options.worldSize / 2);
  const minZ = Math.max(terrainBounds.min.z, -options.worldSize / 2);
  const maxZ = Math.min(terrainBounds.max.z, options.worldSize / 2);
  scene.add(group);

  const atlas = new THREE.TextureLoader().load(
    cloudAtlasUrl,
    (texture) => {
      if (disposed) return;
      texture.colorSpace = THREE.SRGBColorSpace;

      for (let i = 0; i < options.count; i += 1) {
        const x = THREE.MathUtils.lerp(minX, maxX, random());
        const z = THREE.MathUtils.lerp(minZ, maxZ, random());
        const altitude = THREE.MathUtils.lerp(options.altitude[0], options.altitude[1], random());
        const size = THREE.MathUtils.lerp(options.size[0], options.size[1], random());
        const footprintRadius = size / 2;
        const samples: number[] = [];

        for (let sample = 0; sample < 9; sample += 1) {
          const angle = (sample / 8) * Math.PI * 2;
          const sampleX = x + (sample === 0 ? 0 : Math.cos(angle) * footprintRadius);
          const sampleZ = z + (sample === 0 ? 0 : Math.sin(angle) * footprintRadius);
          const elevation = sampleTerrain(sampleX, sampleZ);
          if (elevation === null) break;
          samples.push(elevation);
        }

        if (samples.length < 9) {
          unavailable += 1;
          const marker = new THREE.Mesh(markerGeometry, unavailableMaterial);
          marker.position.set(x, altitude - demMedian, z);
          rejectedMarkers.push(marker);
          continue;
        }

        const terrainMax = Math.max(...samples);
        if (altitude - size / 2 <= terrainMax + TERRAIN_CLEARANCE) {
          blocked += 1;
          const marker = new THREE.Mesh(markerGeometry, blockedMaterial);
          marker.position.set(x, samples[0] - demMedian + 100, z);
          rejectedMarkers.push(marker);
          continue;
        }

        placed += 1;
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
            toneMapped: false,
          });
          materials.set(cell, material);
        }

        const sprite = new THREE.Sprite(material);
        sprite.position.set(x, altitude - demMedian, z);
        sprite.scale.set(size, size, 1);
        group.add(sprite);
      }

      rejectedMarkers.forEach((marker) => group.add(marker));
      onStats({ requested: options.count, placed, blocked, unavailable });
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
    markerGeometry.dispose();
    blockedMaterial.dispose();
    unavailableMaterial.dispose();
    atlas.dispose();
  };
}

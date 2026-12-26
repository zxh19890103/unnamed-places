import * as THREE from 'three';
import cloudAtlasUrl from '/clouds_in-one.png?url';
import { SolarUniforms } from './_solar.js';
import { SCENE_WEATHER_CONFIG } from './sceneWeatherConfig';
import { cloudCenterAltitude, placeCloudsForCoverage } from './cloudCoverage';

const CLOUD_COVERAGE_SCALE = 2;
const CLOUD_MIN_BASE_ASL = 1_500;
const CLOUD_MIN_CLEARANCE = 800;
const MANUAL_HORIZON_CLOUDS = 300;

export type CloudOptions = {
  groundBounds: THREE.Box3;
  baseAltitude: number;
  size: readonly [number, number];
  count: number;
  seed: number;
  opacity: number;
  cloudGrey: number;
  coverage: number | null;
  skyRadius: number;
  onCoverageMeasured?: (target: number, measured: number) => void;
  onCoverageError?: (error: unknown) => void;
};

export function cloudyAppearance(coveragePercent: number) {
  if (!Number.isFinite(coveragePercent) || coveragePercent < 0 || coveragePercent > 100) {
    throw new Error('Cloud coverage must be a percentage between 0 and 100.');
  }
  const points = SCENE_WEATHER_CONFIG.cloudyAppearance;
  for (const [index, point] of points.entries()) {
    if (
      !Number.isFinite(point.coveragePercent) || point.coveragePercent < 0 ||
      point.coveragePercent > 100 ||
      (index > 0 && point.coveragePercent <= points[index - 1].coveragePercent) ||
      !Number.isFinite(point.coverage) || point.coverage < 0 || point.coverage > 100 ||
      !Number.isFinite(point.cloudGrey) || point.cloudGrey < 0 || point.cloudGrey > 1 ||
      !Number.isFinite(point.terrainDim) || point.terrainDim < 0 || point.terrainDim > 1
    ) {
      throw new Error('Invalid cloudy appearance configuration.');
    }
  }
  if (coveragePercent <= points[0].coveragePercent) return points[0];
  for (let index = 1; index < points.length; index += 1) {
    const lower = points[index - 1];
    const upper = points[index];
    if (coveragePercent <= upper.coveragePercent) {
      const fraction = (coveragePercent - lower.coveragePercent) /
        (upper.coveragePercent - lower.coveragePercent);
      return {
        coverage: THREE.MathUtils.lerp(lower.coverage, upper.coverage, fraction),
        cloudGrey: THREE.MathUtils.lerp(lower.cloudGrey, upper.cloudGrey, fraction),
        terrainDim: THREE.MathUtils.lerp(lower.terrainDim, upper.terrainDim, fraction),
      };
    }
  }
  return points[points.length - 1];
}

export function terrainCloudOptions(
  groundBounds: THREE.Box3, skyRadius: number, demMedian: number,
  coverage: number | null = null, cloudGrey = 0,
): CloudOptions {
  if (!Number.isFinite(demMedian)) throw new Error('Terrain median elevation is unavailable.');
  const size = groundBounds.getSize(new THREE.Vector3());
  const base = Math.max(CLOUD_MIN_BASE_ASL - demMedian, CLOUD_MIN_CLEARANCE);
  const baseCount = Math.min(80, Math.max(
    1,
    Math.round((size.x * size.z / 25_000_000) * 10 * CLOUD_COVERAGE_SCALE ** 2),
  ));
  return {
    groundBounds,
    baseAltitude: base,
    size: [500, 1_500],
    count: baseCount,
    seed: 42,
    opacity: 0.9,
    cloudGrey,
    coverage,
    skyRadius,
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
  const materials = new Map<number, THREE.MeshBasicMaterial>();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const random = seededRandom(options.seed);
  const greyTint = new THREE.Color();
  let disposed = false;

  const center = options.groundBounds.getCenter(new THREE.Vector3());
  const extent = options.groundBounds.getSize(new THREE.Vector3()).multiplyScalar(CLOUD_COVERAGE_SCALE);
  const padding = options.size[1] / Math.SQRT2;
  const reachX = Math.max(extent.x / 2, options.skyRadius * 0.95);
  const reachZ = Math.max(extent.z / 2, options.skyRadius * 0.95);
  const bounds = new THREE.Box3(
    new THREE.Vector3(center.x - reachX - padding, options.baseAltitude, center.z - reachZ - padding),
    new THREE.Vector3(center.x + reachX + padding, options.baseAltitude + 2 * padding, center.z + reachZ + padding),
  );
  scene.add(group);

  const atlas = loader.load(
    cloudAtlasUrl,
    (texture) => {
      if (disposed) return;
      texture.colorSpace = THREE.SRGBColorSpace;

      let placements: Array<{ cell: number; x: number; y: number; z: number; size: number }>;
      if (options.coverage === null) {
        placements = Array.from({ length: options.count }, () => {
          const cell = Math.floor(random() * 25);
          const x = (random() - 0.5) * extent.x;
          const z = (random() - 0.5) * extent.z;
          const size = THREE.MathUtils.lerp(options.size[0], options.size[1], random());
          return {
            cell, x, y: cloudCenterAltitude(options.baseAltitude, size), z, size,
          };
        });
        for (let attempt = 0, added = 0; attempt < MANUAL_HORIZON_CLOUDS * 10 &&
            added < MANUAL_HORIZON_CLOUDS; attempt += 1) {
          const size = THREE.MathUtils.lerp(options.size[0], options.size[1], random());
          const y = cloudCenterAltitude(options.baseAltitude, size);
          const elevation = THREE.MathUtils.lerp(0.04, 0.25, random());
          const distance = y / elevation;
          if (distance > options.skyRadius * 0.95) continue;
          const angle = random() * Math.PI * 2;
          const horizontal = distance * Math.sqrt(1 - elevation * elevation);
          const x = Math.cos(angle) * horizontal;
          const z = Math.sin(angle) * horizontal;
          if (Math.abs(x) < extent.x / 2 && Math.abs(z) < extent.z / 2) continue;
          placements.push({ cell: Math.floor(random() * 25), x, y, z, size });
          added += 1;
        }
      } else {
        let measured: ReturnType<typeof placeCloudsForCoverage>;
        try {
          if (!(texture.image instanceof HTMLImageElement)) {
            throw new Error('Cloud atlas image is unavailable for coverage measurement.');
          }
          measured = placeCloudsForCoverage(
            texture.image, options.coverage, options.baseAltitude, options.skyRadius,
            options.size, options.opacity, random,
          );
        } catch (error) {
          console.error('Failed to measure cloud coverage:', error);
          options.onCoverageError?.(error);
          return;
        }
        placements = measured.placements;
        options.onCoverageMeasured?.(options.coverage, measured.achievedPercent);
        if (Math.abs(measured.achievedPercent - options.coverage) > 3) {
          console.warn(`Cloud coverage target ${options.coverage.toFixed(1)}% reached ${measured.achievedPercent.toFixed(1)}% at the reference point.`);
        }
      }

      const byCell = new Map<number, typeof placements>();
      for (const placement of placements) {
        const cellPlacements = byCell.get(placement.cell) ?? [];
        cellPlacements.push(placement);
        byCell.set(placement.cell, cellPlacements);
      }
      const transform = new THREE.Object3D();
      for (const [cell, cellPlacements] of byCell) {
        const map = texture.clone();
        map.repeat.set(1 / 5, 1 / 5);
        map.offset.set((cell % 5) / 5, (4 - Math.floor(cell / 5)) / 5);
        if (options.coverage !== null) {
          // Mipmaps blend atlas cells and make their alpha differ from the coverage mask.
          map.generateMipmaps = false;
          map.minFilter = THREE.LinearFilter;
        }
        map.needsUpdate = true;
        textures.push(map);
        const material = new THREE.MeshBasicMaterial({
          map, transparent: true, opacity: options.opacity, depthWrite: false,
          toneMapped: false,
        });
        material.onBeforeCompile = (shader) => {
          shader.uniforms.cloudFogScale = { value: SCENE_WEATHER_CONFIG.cloudFogScale };
          shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
             mvPosition.xy += transformed.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
             gl_Position = projectionMatrix * mvPosition;`,
          );
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform float cloudFogScale;')
            .replace(
              '#include <fog_fragment>',
              THREE.ShaderChunk.fog_fragment.replaceAll('fogDensity', '(fogDensity * cloudFogScale)'),
            );
        };
        materials.set(cell, material);
        const batch = new THREE.InstancedMesh(geometry, material, cellPlacements.length);
        batch.frustumCulled = false;
        batch.onBeforeRender = () => {
          material.color.copy(SolarUniforms.sunColor.value)
            .lerp(SolarUniforms.sunAmbient.value, 0.25);
          const color = material.color;
          const grey = (color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722) * 0.7;
          color.lerp(greyTint.setRGB(grey, grey, grey), options.cloudGrey);
        };
        cellPlacements.forEach((placement, index) => {
          transform.position.set(center.x + placement.x, placement.y, center.z + placement.z);
          transform.scale.set(placement.size, placement.size, 1);
          transform.updateMatrix();
          batch.setMatrixAt(index, transform.matrix);
        });
        batch.instanceMatrix.needsUpdate = true;
        group.add(batch);
      }
      render();
    },
    undefined,
    (error) => {
      if (disposed) return;
      console.error('Failed to load photo viewer cloud atlas:', error);
      options.onCoverageError?.(error);
    },
  );

  return {
    group,
    bounds,
    dispose: () => {
      disposed = true;
      scene.remove(group);
      group.children.forEach((child) => {
        if (child instanceof THREE.InstancedMesh) child.dispose();
      });
      materials.forEach((material) => material.dispose());
      geometry.dispose();
      textures.forEach((texture) => texture.dispose());
      atlas.dispose();
    },
  };
}

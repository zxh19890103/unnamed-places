import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setSolarPreviewElevation } from '@/photoview-in-3d/environment/_solar';
import { TileGrid, type LatLng } from '@/photoview-in-3d/terrain/_tile';
import {
  createClouds,
  type CloudOptions,
  type CloudPlacementStats,
} from './clouds.js';

import '@/styles.css';

const INITIAL_LOCATION: LatLng = { lat: 35.3606, lng: 138.7274 };

// Cloud altitudes are above sea level; world size controls the sampled XZ area.
const cloudOptions: CloudOptions = {
  worldSize: 10_000,
  altitude: [1_500, 2_000],
  size: [500, 1_500],
  count: 40,
  seed: 42,
  opacity: 0.9,
};

type CloudPreview = {
  setOptions: (options: CloudOptions) => void;
  dispose: () => void;
};

function createPreview(
  mount: HTMLDivElement,
  initialOptions: CloudOptions,
  onStats: (stats: CloudPlacementStats) => void,
  onTerrainStatus: (status: string) => void,
): CloudPreview {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#87ceeb');

  const camera = new THREE.PerspectiveCamera(50, 1, 10, 150_000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);
  setSolarPreviewElevation(35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 100;
  controls.maxDistance = 100_000;
  controls.target.set(0, 0, 0);

  const grid = new TileGrid(new THREE.TextureLoader(), { chip: INITIAL_LOCATION });
  scene.add(grid);
  camera.position.set(grid.tileSizeMeters * 3, grid.tileSizeMeters * 2, grid.tileSizeMeters * 3);
  controls.update();

  let options = initialOptions;
  let lastLoadedTileCount = -1;
  let disposeClouds: (() => void) | null = null;
  let disposed = false;

  const render = () => renderer.render(scene, camera);
  const rebuildClouds = (force = false) => {
    if (disposed) return;
    const loadedTileCount = grid.demAtlas.loadedTileCount;
    onTerrainStatus(
      loadedTileCount > 0
        ? `Real DEM samples loaded from ${loadedTileCount} zoom-14 tiles.`
        : 'Waiting for DEM tiles from the local raster service...',
    );
    if (!force && loadedTileCount === lastLoadedTileCount) return;
    lastLoadedTileCount = loadedTileCount;

    disposeClouds?.();
    disposeClouds = createClouds(
      scene,
      render,
      options,
      grid.box,
      grid.demAtlas.demMedian,
      (x, z) => grid.demAtlas.sampleElevationFromOffset(x, z, grid.worldCenterLatlng),
      onStats,
    );
    render();
  };

  const onTerrainChanged = () => rebuildClouds();
  grid.onReady = () => {
    grid.onEyesMove(camera);
    rebuildClouds(true);
  };
  grid.addEventListener('terrainChanged', onTerrainChanged);
  controls.addEventListener('change', () => grid.onEyesMove(camera));

  const resize = () => {
    if (!mount.clientWidth || !mount.clientHeight) return;
    camera.aspect = mount.clientWidth / mount.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    setOptions(nextOptions) {
      options = nextOptions;
      rebuildClouds(true);
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      grid.removeEventListener('terrainChanged', onTerrainChanged);
      controls.dispose();
      disposeClouds?.();
      grid.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<CloudPreview | null>(null);
  const [options, setOptions] = useState(cloudOptions);
  const [placementStats, setPlacementStats] = useState<CloudPlacementStats>({
    requested: cloudOptions.count,
    placed: 0,
    blocked: 0,
    unavailable: cloudOptions.count,
  });
  const [terrainStatus, setTerrainStatus] = useState('Loading real terrain and DEM...');

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    try {
      const preview = createPreview(mount, options, setPlacementStats, setTerrainStatus);
      previewRef.current = preview;
      return () => {
        previewRef.current = null;
        preview.dispose();
      };
    } catch (error) {
      console.error('Failed to create DEM cloud preview:', error);
      setTerrainStatus(error instanceof Error ? error.message : 'Could not create terrain preview.');
    }
  }, []);

  useEffect(() => {
    previewRef.current?.setOptions(options);
  }, [options]);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <h1 className="sr-only">Volume Clouds Experiment</h1>
      <div ref={mountRef} className="h-full w-full" />
      <section
        aria-label="Cloud controls"
        className="absolute left-3 top-3 max-h-[calc(100vh-1.5rem)] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-jade-border bg-jade-panel/95 p-4 text-jade-text shadow-lg"
      >
        <h2 className="mb-2 text-sm font-semibold">Cloud / DEM overlap debug</h2>
        <p className="mb-2 text-xs leading-5 text-jade-text-muted">
          Mount Fuji terrain · real zoom-14 DEM · cloud altitude above sea level. Red markers overlap
          terrain; amber markers need DEM data.
        </p>
        <p className="mb-3 text-xs leading-5 text-jade-text-muted" aria-live="polite">
          {terrainStatus}
        </p>
        <div className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-live="polite">
          <span className="text-green-700">Placed: {placementStats.placed}</span>
          <span className="text-red-600">Blocked: {placementStats.blocked}</span>
          <span className="text-amber-700">No DEM: {placementStats.unavailable}</span>
        </div>
        <div className="space-y-3">
          <Parameter label="World size (m)" value={options.worldSize} min={1_000} max={50_000} step={500}
            onChange={(worldSize) => setOptions((current) => ({ ...current, worldSize }))} />
          <Parameter label="Minimum altitude (m ASL)" value={options.altitude[0]} min={0} max={10_000} step={100}
            onChange={(value) => setOptions((current) => ({
              ...current, altitude: [value, Math.max(value, current.altitude[1])],
            }))} />
          <Parameter label="Maximum altitude (m ASL)" value={options.altitude[1]} min={0} max={10_000} step={100}
            onChange={(value) => setOptions((current) => ({
              ...current, altitude: [Math.min(value, current.altitude[0]), value],
            }))} />
          <Parameter label="Minimum size (m)" value={options.size[0]} min={100} max={5_000} step={100}
            onChange={(value) => setOptions((current) => ({
              ...current, size: [value, Math.max(value, current.size[1])],
            }))} />
          <Parameter label="Maximum size (m)" value={options.size[1]} min={100} max={5_000} step={100}
            onChange={(value) => setOptions((current) => ({
              ...current, size: [Math.min(value, current.size[0]), value],
            }))} />
          <Parameter label="Cloud count" value={options.count} min={0} max={200} step={1}
            onChange={(count) => setOptions((current) => ({ ...current, count }))} />
          <Parameter label="Seed" value={options.seed} min={0} max={1_000} step={1}
            onChange={(seed) => setOptions((current) => ({ ...current, seed }))} />
          <Parameter label="Opacity" value={options.opacity} min={0} max={1} step={0.01}
            onChange={(opacity) => setOptions((current) => ({ ...current, opacity }))} />
        </div>
      </section>
    </main>
  );
}

function Parameter({ label, value, min, max, step, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs">
      <span className="flex justify-between gap-2">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </span>
      <input
        type="range"
        className="mt-1 block w-full accent-jade-river"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

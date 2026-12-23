import { useEffect, useRef, useState, type FormEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BASE_URL } from '@/calc/constants';
import { setSolarPreviewElevation } from '../photoview-in-3d/environment/_solar';
import { TileGrid, type LatLng } from '../photoview-in-3d/terrain/_tile';

const INITIAL_LOCATION = { lat: 28.43833, lng: 98.68333 };

function createPreview(
  mount: HTMLDivElement,
  location: LatLng,
  onStatus: (status: string) => void,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d6e5ec');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100_000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);
  setSolarPreviewElevation(35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.01;
  controls.minDistance = 10;
  controls.maxDistance = 30_000;

  const grid = new TileGrid(new THREE.TextureLoader(), { chip: location });
  scene.add(grid);
  camera.position.set(grid.tileSizeMeters * 2, grid.tileSizeMeters, grid.tileSizeMeters * 2);
  controls.update();

  let wireframe = false;
  let stitching = true;
  const refresh = () => {
    grid.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.ShaderMaterial) {
        object.material.wireframe = wireframe;
        if (object.material.uniforms.seamsEnabled) {
          object.material.uniforms.seamsEnabled.value = stitching ? 1 : 0;
        }
      }
    });
    const { edges, readyTiles, pendingTiles, maxBefore, maxAfter, maxHorizontal, durationMs } =
      grid.seamDiagnostics;
    onStatus(
      `Terrain at camera target: ${grid.getTourTerrainStatus(controls.target)}. ` +
      `Visible DEM-ready tiles: ${readyTiles}; unavailable: ${pendingTiles}. Shared edges: ${edges}. ` +
      `Computed height gap: ${maxBefore.toFixed(2)} m before, ` +
      `${maxAfter.toFixed(4)} m after stitching. Maximum horizontal gap: ${maxHorizontal.toFixed(4)} m. ` +
      `Reconciliation: ${durationMs.toFixed(0)} ms.`,
    );
  };
  grid.onReady = () => {
    grid.onEyesMove(camera);
    refresh();
  };
  grid.addEventListener('terrainChanged', refresh);
  controls.addEventListener('change', () => grid.onEyesMove(camera));

  const resize = () => {
    if (!mount.clientWidth || !mount.clientHeight) return;
    camera.aspect = mount.clientWidth / mount.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(mount.clientWidth, mount.clientHeight);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    setWireframe(value: boolean) {
      wireframe = value;
      refresh();
    },
    setStitching(value: boolean) {
      stitching = value;
      refresh();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      grid.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<ReturnType<typeof createPreview> | null>(null);
  const [latitude, setLatitude] = useState(String(INITIAL_LOCATION.lat));
  const [longitude, setLongitude] = useState(String(INITIAL_LOCATION.lng));
  const [location, setLocation] = useState<LatLng>(INITIAL_LOCATION);
  const [wireframe, setWireframe] = useState(false);
  const [stitching, setStitching] = useState(true);
  const [status, setStatus] = useState('Loading terrain...');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    setStatus('Loading terrain...');
    setError(null);
    try {
      const preview = createPreview(mountRef.current, location, setStatus);
      previewRef.current = preview;
      preview.setWireframe(wireframe);
      preview.setStitching(stitching);
      return () => {
        previewRef.current = null;
        preview.dispose();
      };
    } catch (failure) {
      console.error('Failed to create terrain seam preview:', failure);
      setError(failure instanceof Error ? failure.message : 'Unable to create the 3D preview.');
    }
  }, [location]);

  useEffect(() => {
    previewRef.current?.setWireframe(wireframe);
  }, [wireframe]);

  useEffect(() => {
    previewRef.current?.setStitching(stitching);
  }, [stitching]);

  const loadLocation = (event: FormEvent) => {
    event.preventDefault();
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (
      !latitude.trim() ||
      !longitude.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 85 ||
      Math.abs(lng) > 180
    ) {
      setError('Enter a latitude between -85 and 85 and a longitude between -180 and 180.');
      return;
    }
    setLocation({ lat, lng });
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-jade-foundation text-jade-text">
      <div ref={mountRef} className="h-full w-full" aria-label="3D terrain seam preview" />
      <section className="absolute left-4 top-4 max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-jade-border bg-jade-panel/95 p-4 shadow-xl">
        <h1 className="text-lg font-semibold">Terrain Seam Debugger</h1>
        <p className="mt-1 text-sm text-jade-text-muted">
          Drag to orbit and scroll to change LOD. Uses the real terrain grid and local raster service.
        </p>
        <form className="mt-4 space-y-3" onSubmit={loadLocation}>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              Latitude
              <input
                className="mt-1 w-full rounded border border-jade-border bg-white px-2 py-1"
                value={latitude}
                onChange={(event) => setLatitude(event.target.value)}
              />
            </label>
            <label className="text-sm">
              Longitude
              <input
                className="mt-1 w-full rounded border border-jade-border bg-white px-2 py-1"
                value={longitude}
                onChange={(event) => setLongitude(event.target.value)}
              />
            </label>
          </div>
          <button
            type="submit"
            className="rounded bg-jade-river px-3 py-1.5 text-sm font-medium text-white"
          >
            Load location
          </button>
        </form>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={wireframe}
            onChange={(event) => setWireframe(event.target.checked)}
          />
          Show mesh wireframe
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={stitching}
            onChange={(event) => setStitching(event.target.checked)}
          />
          Apply seam stitching
        </label>
        <p className="mt-3 text-sm" role="status">{status}</p>
        <p className="mt-1 text-xs text-jade-text-muted">
          Raster service: {BASE_URL}. Tile failures are reported in the browser console.
        </p>
        {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
      </section>
    </main>
  );
}

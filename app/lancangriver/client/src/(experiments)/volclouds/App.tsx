import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createClouds, type CloudOptions } from './clouds.js';

import '@/styles.css';

// World dimensions and cloud altitudes are in meters.
const cloudOptions: CloudOptions = {
  worldSize: 10_000,
  altitude: [1_500, 2_500],
  size: [1_000, 2_000],
  count: 40,
  seed: 42,
  opacity: 0.9,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const updateSceneRef = useRef<((options: CloudOptions) => void) | null>(null);
  const [options, setOptions] = useState(cloudOptions);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);

    const camera = new THREE.PerspectiveCamera(45, 1, 10, cloudOptions.worldSize * 10);
    camera.position.set(4_000, 2_500, 8_000);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1_000, 0);
    controls.update();
    const geometry = new THREE.BoxGeometry(300, 300, 300);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const box = new THREE.Mesh(geometry, material);
    box.position.y = 150;
    scene.add(box);

    const groundGeometry = new THREE.PlaneGeometry(cloudOptions.worldSize, cloudOptions.worldSize);
    const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x759d72 });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const grid = new THREE.GridHelper(cloudOptions.worldSize, 10, 0x587d58, 0x87a985);
    grid.position.y = 1;
    scene.add(grid);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const sunlight = new THREE.DirectionalLight(0xffffff, 2);
    sunlight.position.set(3, 5, 4);
    scene.add(sunlight);

    const render = () => renderer.render(scene, camera);
    let disposeClouds: (() => void) | null = null;
    updateSceneRef.current = (nextOptions) => {
      disposeClouds?.();
      const scale = nextOptions.worldSize / cloudOptions.worldSize;
      ground.scale.set(scale, scale, 1);
      grid.scale.set(scale, 1, scale);
      camera.far = Math.max(
        100_000,
        nextOptions.worldSize * 10,
        nextOptions.altitude[1] * 2 + nextOptions.size[1],
      );
      camera.updateProjectionMatrix();
      disposeClouds = createClouds(scene, render, nextOptions);
      render();
    };
    const resize = () => {
      const { clientWidth, clientHeight } = mount;
      if (!clientWidth || !clientHeight) return;
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight);
      render();
    };

    controls.addEventListener('change', render);
    window.addEventListener('resize', resize);
    resize();

    return () => {
      window.removeEventListener('resize', resize);
      controls.removeEventListener('change', render);
      controls.dispose();
      updateSceneRef.current = null;
      disposeClouds?.();
      geometry.dispose();
      material.dispose();
      groundGeometry.dispose();
      groundMaterial.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    updateSceneRef.current?.(options);
  }, [options]);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <h1 className="sr-only">Volume Clouds Experiment</h1>
      <div ref={mountRef} className="h-full w-full" />
      <section
        aria-label="Cloud controls"
        className="absolute left-3 top-3 max-h-[calc(100vh-1.5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-jade-border bg-jade-panel/95 p-4 text-jade-text shadow-lg"
      >
        <h2 className="mb-3 text-sm font-semibold">Cloud controls</h2>
        <div className="space-y-3">
          <Parameter label="World size (m)" value={options.worldSize} min={1_000} max={50_000} step={500}
            onChange={(worldSize) => setOptions((current) => ({ ...current, worldSize }))} />
          <Parameter label="Minimum altitude (m)" value={options.altitude[0]} min={0} max={10_000} step={100}
            onChange={(value) => setOptions((current) => ({
              ...current, altitude: [value, Math.max(value, current.altitude[1])],
            }))} />
          <Parameter label="Maximum altitude (m)" value={options.altitude[1]} min={0} max={10_000} step={100}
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

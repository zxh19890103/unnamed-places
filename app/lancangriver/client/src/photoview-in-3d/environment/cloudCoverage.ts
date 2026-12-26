import * as THREE from 'three';

type CloudPlacement = { cell: number; x: number; y: number; z: number; size: number };
type Face = { forward: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; startY: number };
type Sample = {
  face: number; x: number; y: number; direction: THREE.Vector3; weight: number; region: number;
};

const RESOLUTION = 96;
const AZIMUTH_REGIONS = 8;
const ELEVATION_REGIONS = 4;
const ALPHA_THRESHOLD = 0.2;
const MAX_SPRITES = 5000;
const MAX_ATTEMPTS = 240000;
const COVERAGE_TOLERANCE = 0.01;
const REGION_STALL_SCALE = 256;
const FACES: Face[] = [
  { forward: new THREE.Vector3(0, 1, 0), right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 0, -1), startY: 0 },
  { forward: new THREE.Vector3(1, 0, 0), right: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0), startY: RESOLUTION / 2 },
  { forward: new THREE.Vector3(-1, 0, 0), right: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), startY: RESOLUTION / 2 },
  { forward: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0), startY: RESOLUTION / 2 },
  { forward: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), startY: RESOLUTION / 2 },
];

const SAMPLES: Sample[] = [];
const REGIONS = Array.from(
  { length: AZIMUTH_REGIONS * ELEVATION_REGIONS },
  () => ({ samples: [] as Sample[], weight: 0 }),
);
const INDEX = new Int32Array(FACES.length * RESOLUTION * RESOLUTION).fill(-1);
let totalWeight = 0;
for (const [faceIndex, face] of FACES.entries()) {
  for (let y = face.startY; y < RESOLUTION; y += 1) {
    for (let x = 0; x < RESOLUTION; x += 1) {
      const u = (2 * (x + 0.5)) / RESOLUTION - 1;
      const v = (2 * (y + 0.5)) / RESOLUTION - 1;
      const weight = (1 + u * u + v * v) ** -1.5;
      const direction = face.forward.clone()
        .addScaledVector(face.right, u).addScaledVector(face.up, v).normalize();
      const azimuth = (Math.atan2(direction.z, direction.x) + Math.PI) / (2 * Math.PI);
      const region = Math.min(AZIMUTH_REGIONS - 1, Math.floor(azimuth * AZIMUTH_REGIONS)) +
        Math.min(ELEVATION_REGIONS - 1, Math.floor(direction.y * ELEVATION_REGIONS)) * AZIMUTH_REGIONS;
      const sample = { face: faceIndex, x, y, direction, weight, region };
      INDEX[faceIndex * RESOLUTION * RESOLUTION + y * RESOLUTION + x] = SAMPLES.length;
      SAMPLES.push(sample);
      REGIONS[region].samples.push(sample);
      REGIONS[region].weight += weight;
      totalWeight += weight;
    }
  }
}

export function cloudCenterAltitude(base: number, size: number): number {
  // Half the sprite diagonal bounds its vertical extent at any camera angle.
  return base + size / Math.SQRT2;
}

export function placeCloudsForCoverage(
  image: HTMLImageElement,
  targetPercent: number,
  baseAltitude: number,
  skyRadius: number,
  sizeRange: readonly [number, number],
  opacity: number,
  random: () => number,
): { placements: CloudPlacement[]; achievedPercent: number } {
  if (!Number.isFinite(targetPercent) || targetPercent < 0 || targetPercent > 100) {
    throw new Error('Cloud coverage target must be between 0 and 100 percent.');
  }
  if (targetPercent === 0) return { placements: [], achievedPercent: 0 };
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Cannot measure cloud atlas transparency.');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const mask = new Float32Array(SAMPLES.length);
  const placements: CloudPlacement[] = [];
  let coveredWeight = 0;
  const targetWeight = totalWeight * targetPercent / 100;
  const maxDistance = skyRadius * 0.95;
  const minimumY = cloudCenterAltitude(baseAltitude, sizeRange[0]) / maxDistance;
  if (minimumY >= 1) throw new Error('The sky is too small to place clouds above the reference point.');
  const regions = REGIONS.map((region) => {
    const samples = region.samples.filter((sample) => sample.direction.y >= minimumY);
    const eligibleWeight = samples.reduce((sum, sample) => sum + sample.weight, 0);
    const projectedWeight = samples.reduce(
      (sum, sample) => sum + sample.weight * sample.direction.y ** 2, 0,
    );
    return {
      samples,
      // Distant sprites cover less solid angle, so their regions need more candidates.
      selectionWeight: projectedWeight > 0
        ? eligibleWeight ** 2 / (region.weight * projectedWeight)
        : 0,
    };
  });
  const regionCoverage = new Float64Array(REGIONS.length);
  const regionStalls = new Uint32Array(REGIONS.length);
  const targetFraction = targetPercent / 100;

  for (let attempt = 0; attempt < MAX_ATTEMPTS && placements.length < MAX_SPRITES &&
      coveredWeight < targetWeight - totalWeight * COVERAGE_TOLERANCE; attempt += 1) {
    // Deprioritize regions that cannot make progress near the sky boundary.
    const regionWeights = regions.map((region, index) => region.selectionWeight *
      (0.001 + Math.max(0, targetFraction - regionCoverage[index] / REGIONS[index].weight) ** 2) *
      (REGION_STALL_SCALE / (REGION_STALL_SCALE + regionStalls[index])) ** 2);
    let remaining = random() * regionWeights.reduce((sum, weight) => sum + weight, 0);
    let regionIndex = 0;
    while (regionIndex < regionWeights.length - 1 && remaining >= regionWeights[regionIndex]) {
      remaining -= regionWeights[regionIndex];
      regionIndex += 1;
    }
    regionStalls[regionIndex] += 1;
    const candidates = regions[regionIndex].samples;
    if (candidates.length === 0) continue;
    const sample = candidates[Math.floor(random() * candidates.length)];
    if (random() > sample.weight) continue;
    if (mask[INDEX[sample.face * RESOLUTION * RESOLUTION + sample.y * RESOLUTION + sample.x]] >= ALPHA_THRESHOLD) continue;

    // Limit nearby sprites' apparent size so they do not dominate the sky.
    const maxSize = Math.min(
      sizeRange[1], sizeRange[0] / sample.direction.y,
      Math.SQRT2 * (sample.direction.y * maxDistance - baseAltitude),
    );
    if (maxSize < sizeRange[0]) continue;
    const size = THREE.MathUtils.lerp(sizeRange[0], maxSize, random());
    const cloudAltitude = cloudCenterAltitude(baseAltitude, size);
    const distance = cloudAltitude / sample.direction.y;
    const position = sample.direction.clone().multiplyScalar(distance);
    const cell = Math.floor(random() * 25);
    const changes: Array<{ index: number; alpha: number }> = [];
    let gain = 0;

    for (const [faceIndex, face] of FACES.entries()) {
      const depth = position.dot(face.forward);
      if (depth <= 0) continue;
      const centerX = position.dot(face.right) / depth;
      const centerY = position.dot(face.up) / depth;
      const half = size / (2 * depth);
      const minX = Math.max(0, Math.ceil((centerX - half + 1) * RESOLUTION / 2 - 0.5));
      const maxX = Math.min(RESOLUTION - 1, Math.floor((centerX + half + 1) * RESOLUTION / 2 - 0.5));
      const minY = Math.max(face.startY, Math.ceil((centerY - half + 1) * RESOLUTION / 2 - 0.5));
      const maxY = Math.min(RESOLUTION - 1, Math.floor((centerY + half + 1) * RESOLUTION / 2 - 0.5));

      for (let y = minY; y <= maxY; y += 1) {
        const v = (2 * (y + 0.5) / RESOLUTION - 1 - centerY) / (2 * half) + 0.5;
        const py = Math.min(canvas.height - 1, Math.floor((Math.floor(cell / 5) + 1 - v) * canvas.height / 5));
        for (let x = minX; x <= maxX; x += 1) {
          const index = INDEX[faceIndex * RESOLUTION * RESOLUTION + y * RESOLUTION + x];
          const ray = SAMPLES[index];
          if (depth / ray.direction.dot(face.forward) >= skyRadius) continue;
          const u = (2 * (x + 0.5) / RESOLUTION - 1 - centerX) / (2 * half) + 0.5;
          const px = Math.min(canvas.width - 1, Math.floor((cell % 5 + u) * canvas.width / 5));
          const alpha = pixels[(py * canvas.width + px) * 4 + 3] / 255 * opacity;
          if (alpha <= 0) continue;
          const combined = mask[index] + alpha * (1 - mask[index]);
          changes.push({ index, alpha: combined });
          if (mask[index] < ALPHA_THRESHOLD && combined >= ALPHA_THRESHOLD) gain += ray.weight;
        }
      }
    }
    if (gain === 0 || coveredWeight + gain > targetWeight + totalWeight * COVERAGE_TOLERANCE) continue;
    const previousRegionCoverage = regionCoverage[regionIndex];
    for (const change of changes) {
      if (mask[change.index] < ALPHA_THRESHOLD && change.alpha >= ALPHA_THRESHOLD) {
        const ray = SAMPLES[change.index];
        regionCoverage[ray.region] += ray.weight;
      }
      mask[change.index] = change.alpha;
    }
    if (regionCoverage[regionIndex] > previousRegionCoverage) regionStalls[regionIndex] = 0;
    coveredWeight += gain;
    placements.push({ cell, x: position.x, y: cloudAltitude, z: position.z, size });
  }

  return { placements, achievedPercent: coveredWeight / totalWeight * 100 };
}

import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';

export async function flyToTourPhoto(
  viewer: PhotoviewViewer,
  photo: PhotoRecord,
  speed: number,
  signal: AbortSignal,
): Promise<boolean> {
  const chip = viewer.photosManager.chip;
  if (!chip) throw new Error('Select a photo chip before starting a journey.');
  await chip.ready;
  if (signal.aborted || viewer.photosManager.chip !== chip) return false;
  const marker = chip.photos.find((item) => item.rec.id === photo.id)?.marker;
  if (!marker) throw new Error('The journey photo marker could not be loaded.');

  const target = marker.position.clone();
  const start = viewer.camera.position.clone();
  const startTarget = viewer.currentControls.target.clone();
  const position = target.clone().add(new THREE.Vector3(0, 900, 900));
  if (
    startTarget.distanceToSquared(target) < 1 &&
    Math.abs(start.x - target.x) < 1 &&
    Math.abs(start.z - position.z) < 1 &&
    start.y >= position.y - 1
  ) return true;
  const bounds = new THREE.Box2().setFromPoints(
    [start, target, position].map((point) => new THREE.Vector2(point.x, point.z)),
  ).expandByScalar(100);
  const ground = viewer.tileGrid?.getMaximumGroundElevation(bounds);
  const clearance = Math.max(target.y, ground ?? target.y);
  position.y = Math.max(position.y, clearance + 600);
  if (start.distanceToSquared(position) < 1 && startTarget.distanceToSquared(target) < 1) return true;

  // Lift before crossing the terrain, then settle into the same oblique pose at every stop.
  const cruiseY = Math.max(start.y, position.y, clearance + 900);
  const duration = 1800 / speed;
  const legs = [
    { position: new THREE.Vector3(start.x, cruiseY, start.z), target: startTarget, duration: duration * 0.2 },
    { position: new THREE.Vector3(position.x, cruiseY, position.z), target, duration: duration * 0.55 },
    { position, target, duration: duration * 0.25 },
  ];
  for (const leg of legs) {
    if (signal.aborted || !await viewer.animateCameraTo(leg.position, leg.target, leg.duration, signal)) return false;
  }
  return true;
}

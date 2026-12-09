import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import type { TourCameraHeight } from './_tour';

const MIN_TRAVEL_METERS = 20;
const MIN_LOOK_AHEAD = 160;
const MAX_VIEW_PITCH = THREE.MathUtils.degToRad(60);
const REAR_OFFSET_RATIO = 0.5;
const FRAME_MARGIN = 0.1;
const OVERLAY_MARGIN = 20;

function horizontalDistanceSquared(from: THREE.Vector3, to: THREE.Vector3) {
  return (to.x - from.x) ** 2 + (to.z - from.z) ** 2;
}

function clampViewPitch(direction: THREE.Vector3): THREE.Vector3 {
  const horizontal = Math.hypot(direction.x, direction.z);
  const pitch = THREE.MathUtils.clamp(Math.atan2(direction.y, horizontal), -MAX_VIEW_PITCH, MAX_VIEW_PITCH);
  const heading = horizontal > 1e-6
    ? new THREE.Vector3(direction.x / horizontal, 0, direction.z / horizontal)
    : new THREE.Vector3(0, 0, -1);
  return heading.multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
}

function safeFramePoint(viewer: PhotoviewViewer, projected: THREE.Vector3): THREE.Vector2 | null {
  const canvas = viewer.renderer.domElement.getBoundingClientRect();
  if (canvas.width <= 0 || canvas.height <= 0) return null;
  const left = canvas.left + canvas.width * FRAME_MARGIN;
  const right = canvas.right - canvas.width * FRAME_MARGIN;
  const top = canvas.top + canvas.height * FRAME_MARGIN;
  const bottom = canvas.bottom - canvas.height * FRAME_MARGIN;
  const point = new THREE.Vector2(
    canvas.left + (projected.x + 1) * canvas.width / 2,
    canvas.top + (1 - projected.y) * canvas.height / 2,
  );
  const overlays = Array.from(document.querySelectorAll(
    '#photo-tour-controls, [aria-label="Current journey photo"], [aria-label="Current photo capture time"], ' +
    '[aria-label="Photo view actions"], [aria-label="3D map controls"]',
  )).map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      left: rect.left - OVERLAY_MARGIN, right: rect.right + OVERLAY_MARGIN,
      top: rect.top - OVERLAY_MARGIN, bottom: rect.bottom + OVERLAY_MARGIN,
    }));
  const xs = [THREE.MathUtils.clamp(point.x, left, right), ...overlays.flatMap((rect) => [rect.left, rect.right])]
    .map((x) => THREE.MathUtils.clamp(x, left, right));
  const ys = [THREE.MathUtils.clamp(point.y, top, bottom), ...overlays.flatMap((rect) => [rect.top, rect.bottom])]
    .map((y) => THREE.MathUtils.clamp(y, top, bottom));
  let nearest: THREE.Vector2 | null = null;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      if (overlays.some((rect) => x > rect.left && x < rect.right && y > rect.top && y < rect.bottom)) continue;
      const candidate = new THREE.Vector2(x, y);
      const candidateDistance = candidate.distanceToSquared(point);
      if (candidateDistance < distance) {
        nearest = candidate;
        distance = candidateDistance;
      }
    }
  }
  return nearest && new THREE.Vector2(
    (nearest.x - canvas.left) * 2 / canvas.width - 1,
    1 - (nearest.y - canvas.top) * 2 / canvas.height,
  );
}

function frameNextMarker(
  viewer: PhotoviewViewer,
  position: THREE.Vector3,
  direction: THREE.Vector3,
  next: THREE.Vector3,
): THREE.Vector3 {
  const camera = viewer.camera.clone();
  camera.position.copy(position);
  let result = direction.clone();
  for (let attempt = 0; attempt < 8; attempt++) {
    camera.lookAt(position.clone().add(result));
    camera.updateMatrixWorld();
    const local = camera.worldToLocal(next.clone());
    if (local.z >= -1e-6) {
      const marker = next.clone().sub(position);
      const currentYaw = Math.atan2(result.x, -result.z);
      const markerYaw = Math.atan2(marker.x, -marker.z);
      const yawDelta = Math.atan2(Math.sin(markerYaw - currentYaw), Math.cos(markerYaw - currentYaw));
      const frameAngle = Math.atan(
        Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * (1 - 2 * FRAME_MARGIN),
      );
      const yaw = markerYaw - Math.sign(yawDelta || 1) * frameAngle;
      const horizontal = Math.hypot(result.x, result.z);
      result.set(Math.sin(yaw) * horizontal, result.y, -Math.cos(yaw) * horizontal);
      continue;
    }
    const projected = next.clone().project(camera);
    const desired = safeFramePoint(viewer, projected);
    if (!desired || Math.hypot(projected.x - desired.x, projected.y - desired.y) < 1e-4) break;
    const safeRay = new THREE.Vector3(desired.x, desired.y, 0.5).unproject(camera).sub(position).normalize();
    const markerRay = next.clone().sub(position).normalize();
    const correction = new THREE.Quaternion().setFromUnitVectors(safeRay, markerRay);
    const corrected = clampViewPitch(result.clone().applyQuaternion(correction));
    if (corrected.distanceToSquared(result) < 1e-10) break;
    result = corrected;
  }
  return result;
}

export class FirstPersonCamera {
  private pose: {
    position: THREE.Vector3;
    anchor: THREE.Vector3;
    rearHeading: THREE.Vector3;
    height: TourCameraHeight;
  } | null = null;

  reset() {
    this.pose = null;
  }

  async flyTo(
    viewer: PhotoviewViewer,
    photos: readonly PhotoRecord[],
    index: number,
    speed: number,
    signal: AbortSignal,
    cameraHeight: TourCameraHeight = 360,
  ): Promise<boolean> {
    const chip = viewer.photosManager.chip;
    if (!chip) throw new Error('Select a photo chip before starting a journey.');
    await chip.ready;
    if (signal.aborted || viewer.photosManager.chip !== chip) return false;
    const markers = new Map(chip.photos.map((item) => [item.rec.id, item.marker.position]));
    const points = photos.map((photo) => {
      const point = markers.get(photo.id);
      if (!point) throw new Error('A first-person journey marker could not be loaded.');
      return point;
    });
    const point = points[index];
    if (!point) throw new Error('The first-person journey photo is unavailable.');

    const stay = this.pose &&
      viewer.camera.position.distanceToSquared(this.pose.position) < 1 &&
      horizontalDistanceSquared(this.pose.anchor, point) < MIN_TRAVEL_METERS ** 2;
    const anchor = stay ? this.pose.anchor.clone() : point.clone();
    const next = points.slice(index + 1).find((candidate) =>
      horizontalDistanceSquared(anchor, candidate) >= MIN_TRAVEL_METERS ** 2,
    );
    const viewOffset = viewer.currentControls.target.clone().sub(viewer.camera.position);
    const viewDirection = clampViewPitch(viewOffset);
    const viewHeading = viewDirection.clone().setY(0).normalize();
    // Keep nearby photos at one anchor instead of orbiting around duplicate locations.
    const rearHeading = stay ? this.pose.rearHeading.clone() : viewHeading;
    const position = anchor.clone().addScaledVector(rearHeading, -cameraHeight * REAR_OFFSET_RATIO);
    if (stay && this.pose.height === cameraHeight) {
      position.copy(this.pose.position);
    } else {
      const ground = viewer.tileGrid?.getMaximumGroundElevation(new THREE.Box2(
        new THREE.Vector2(position.x - 16, position.z - 16),
        new THREE.Vector2(position.x + 16, position.z + 16),
      ));
      position.y = Math.max(anchor.y, ground ?? anchor.y) + cameraHeight;
    }
    const travelOffset = viewDirection.multiplyScalar(Math.max(MIN_LOOK_AHEAD, viewOffset.length()));

    if (stay && this.pose.height !== cameraHeight) {
      const target = position.clone().add(travelOffset);
      if (signal.aborted || !await viewer.animateCameraTo(position, target, 700 / speed, signal, true)) return false;
    } else if (!stay) {
      const start = viewer.camera.position.clone();
      const bounds = new THREE.Box2().setFromPoints([
        new THREE.Vector2(start.x, start.z), new THREE.Vector2(position.x, position.z),
      ]).expandByScalar(16);
      const ground = viewer.tileGrid?.getMaximumGroundElevation(bounds);
      const cruiseY = Math.max(start.y, position.y, (ground ?? point.y) + cameraHeight);
      const duration = 1800 / speed;
      const legs = [
        { position: new THREE.Vector3(start.x, cruiseY, start.z), duration: duration * 0.2 },
        { position: new THREE.Vector3(position.x, cruiseY, position.z), duration: duration * 0.55 },
        { position, duration: duration * 0.25 },
      ];
      for (const leg of legs) {
        const target = leg.position.clone().add(travelOffset);
        if (signal.aborted || !await viewer.animateCameraTo(
          leg.position, target, leg.duration, signal, true,
        )) return false;
      }
    }

    if (next) {
      const currentDirection = clampViewPitch(viewer.currentControls.target.clone().sub(viewer.camera.position));
      const direction = frameNextMarker(viewer, position, currentDirection, next);
      if (direction.distanceToSquared(currentDirection) > 1e-10) {
        const target = position.clone().addScaledVector(direction, Math.max(MIN_LOOK_AHEAD, travelOffset.length()));
        if (signal.aborted || !await viewer.animateCameraTo(position, target, 700 / speed, signal, true)) return false;
      }
    }
    if (signal.aborted) return false;
    this.pose = { position: viewer.camera.position.clone(), anchor, rearHeading, height: cameraHeight };
    return true;
  }
}

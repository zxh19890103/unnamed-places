import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';

const MIN_TRAVEL_METERS = 20;
const CAMERA_HEIGHT = 360;
const MIN_LOOK_AHEAD = 160;
const MAX_VIEW_PITCH = THREE.MathUtils.degToRad(60);

function horizontalDistanceSquared(from: THREE.Vector3, to: THREE.Vector3) {
  return (to.x - from.x) ** 2 + (to.z - from.z) ** 2;
}

function lookAhead(position: THREE.Vector3, heading: THREE.Vector3, destination?: THREE.Vector3) {
  const horizontalDistance = destination
    ? Math.sqrt(horizontalDistanceSquared(position, destination))
    : MIN_LOOK_AHEAD;
  const distance = Math.max(MIN_LOOK_AHEAD, horizontalDistance);
  const slope = destination
    ? (destination.y - position.y) / horizontalDistance
    : -20 / MIN_LOOK_AHEAD;
  const target = position.clone().addScaledVector(heading, distance);
  target.y += distance * THREE.MathUtils.clamp(slope, -Math.tan(MAX_VIEW_PITCH), Math.tan(MAX_VIEW_PITCH));
  return target;
}

export class FirstPersonCamera {
  private pose: { position: THREE.Vector3; heading: THREE.Vector3 } | null = null;

  reset() {
    this.pose = null;
  }

  async flyTo(
    viewer: PhotoviewViewer,
    photos: readonly PhotoRecord[],
    index: number,
    speed: number,
    signal: AbortSignal,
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
      horizontalDistanceSquared(this.pose.position, point) < MIN_TRAVEL_METERS ** 2;
    const position = stay ? this.pose.position.clone() : point.clone();
    if (!stay) {
      const ground = viewer.tileGrid?.getMaximumGroundElevation(new THREE.Box2(
        new THREE.Vector2(point.x - 16, point.z - 16),
        new THREE.Vector2(point.x + 16, point.z + 16),
      ));
      position.y = Math.max(point.y, ground ?? point.y) + CAMERA_HEIGHT;
    }
    const next = points.slice(index + 1).find((candidate) =>
      horizontalDistanceSquared(position, candidate) >= MIN_TRAVEL_METERS ** 2,
    );
    const heading = next
      ? new THREE.Vector3(next.x - position.x, 0, next.z - position.z).normalize()
      : this.pose?.heading.clone() ?? new THREE.Vector3(0, 0, -1);

    if (!stay) {
      const start = viewer.camera.position.clone();
      const travelHeading = this.pose && horizontalDistanceSquared(start, position) >= MIN_TRAVEL_METERS ** 2
        ? new THREE.Vector3(position.x - start.x, 0, position.z - start.z).normalize()
        : heading;
      const viewOffset = viewer.currentControls.target.clone().sub(start);
      const horizontalLookDistance = Math.hypot(viewOffset.x, viewOffset.z);
      const pitch = THREE.MathUtils.clamp(
        Math.atan2(viewOffset.y, horizontalLookDistance), -MAX_VIEW_PITCH, MAX_VIEW_PITCH,
      );
      const travelDistance = Math.max(MIN_LOOK_AHEAD, horizontalLookDistance);
      const travelOffset = travelHeading.clone().multiplyScalar(travelDistance);
      travelOffset.y = travelDistance * Math.tan(pitch);
      const bounds = new THREE.Box2().setFromPoints([
        new THREE.Vector2(start.x, start.z), new THREE.Vector2(position.x, position.z),
      ]).expandByScalar(16);
      const ground = viewer.tileGrid?.getMaximumGroundElevation(bounds);
      const cruiseY = Math.max(start.y, position.y, (ground ?? point.y) + CAMERA_HEIGHT);
      const duration = 1800 / speed;
      const legs = [
        { position: new THREE.Vector3(start.x, cruiseY, start.z), duration: duration * 0.2 },
        { position: new THREE.Vector3(position.x, cruiseY, position.z), duration: duration * 0.55 },
        { position, duration: duration * 0.25 },
      ];
      for (const leg of legs) {
        // Translate the view ray with the camera instead of diving toward the arrival marker.
        const target = leg.position.clone().add(travelOffset);
        if (signal.aborted || !await viewer.animateCameraTo(
          leg.position, target, leg.duration, signal, true,
        )) return false;
      }
    }

    // Keep the arrival heading at the final stop; otherwise turn only after reaching the stop.
    if (next || !this.pose) {
      const target = lookAhead(position, heading, next);
      if (viewer.currentControls.target.distanceToSquared(target) > 1e-6) {
        if (signal.aborted || !await viewer.animateCameraTo(position, target, 700 / speed, signal, true)) return false;
      }
    }
    if (signal.aborted) return false;
    const direction = viewer.currentControls.target.clone().sub(viewer.camera.position).setY(0).normalize();
    this.pose = { position: viewer.camera.position.clone(), heading: direction };
    return true;
  }
}

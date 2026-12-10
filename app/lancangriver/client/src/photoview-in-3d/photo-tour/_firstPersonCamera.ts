import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import { latLngToMetersOffset } from '../_fns';
import type { TourCameraHeight } from './_tour';

const MIN_TRAVEL_METERS = 20;
const MIN_LOOK_AHEAD = 160;
const MIN_TURN_ANGLE = THREE.MathUtils.degToRad(3);
const MAX_VIEW_PITCH = THREE.MathUtils.degToRad(60);
const REAR_OFFSET_RATIO = 0.65;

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

  async orientToNext(
    viewer: PhotoviewViewer,
    current: PhotoRecord,
    next: PhotoRecord,
    speed: number,
    signal: AbortSignal,
  ): Promise<'oriented' | 'nearby' | 'aborted'> {
    if (signal.aborted) return 'aborted';
    const chip = viewer.photosManager.chip;
    const point = chip?.photos.find((item) => item.rec.id === current.id)?.marker.position;
    if (!chip || !point) throw new Error('The current journey marker is unavailable.');
    let nextPoint = chip.photos.find((item) => item.rec.id === next.id)?.marker.position;
    if (!nextPoint) {
      // Other chips use different local origins; only their geographic direction is available here.
      const offset = latLngToMetersOffset(next.lat, next.lng, current.lat, current.lng);
      nextPoint = point.clone().add(new THREE.Vector3(offset.x, 0, offset.z));
    }
    if (horizontalDistanceSquared(this.pose?.anchor ?? point, nextPoint) < MIN_TRAVEL_METERS ** 2) {
      return 'nearby';
    }
    const position = viewer.camera.position.clone();
    const viewOffset = viewer.currentControls.target.clone().sub(position);
    const direction = clampViewPitch(nextPoint.clone().sub(position));
    const angle = clampViewPitch(viewOffset).angleTo(direction);
    if (angle >= MIN_TURN_ANGLE) {
      const duration = THREE.MathUtils.lerp(700, 1400, angle / Math.PI) / speed;
      const target = position.clone().addScaledVector(direction, Math.max(MIN_LOOK_AHEAD, viewOffset.length()));
      if (!await viewer.animateCameraTo(position, target, duration, signal, true)) return 'aborted';
    }
    return signal.aborted ? 'aborted' : 'oriented';
  }

  async flyTo(
    viewer: PhotoviewViewer,
    photo: PhotoRecord,
    speed: number,
    signal: AbortSignal,
    cameraHeight: TourCameraHeight = 360,
  ): Promise<boolean> {
    const chip = viewer.photosManager.chip;
    if (!chip) throw new Error('Select a photo chip before starting a journey.');
    await chip.ready;
    if (signal.aborted || viewer.photosManager.chip !== chip) return false;
    const point = chip.photos.find((item) => item.rec.id === photo.id)?.marker.position;
    if (!point) throw new Error('The first-person journey marker could not be loaded.');

    const pose = this.pose;
    const atPose = pose && viewer.camera.position.distanceToSquared(pose.position) < 1;
    const stay = atPose && horizontalDistanceSquared(pose.anchor, point) < MIN_TRAVEL_METERS ** 2;
    const anchor = stay ? pose.anchor.clone() : point.clone();
    const viewOffset = viewer.currentControls.target.clone().sub(viewer.camera.position);
    const viewDirection = clampViewPitch(viewOffset);
    const rearHeading = stay ? pose.rearHeading.clone() :
      atPose ? point.clone().sub(pose.anchor).setY(0).normalize() : viewDirection.clone().setY(0).normalize();
    const position = anchor.clone().addScaledVector(rearHeading, -cameraHeight * REAR_OFFSET_RATIO);
    if (stay && pose.height === cameraHeight) {
      position.copy(pose.position);
    } else {
      const ground = viewer.tileGrid?.getMaximumGroundElevation(new THREE.Box2(
        new THREE.Vector2(position.x - 16, position.z - 16),
        new THREE.Vector2(position.x + 16, position.z + 16),
      ));
      position.y = Math.max(anchor.y, ground ?? anchor.y) + cameraHeight;
    }
    const lookDistance = Math.max(MIN_LOOK_AHEAD, position.distanceTo(point));
    const observationDirection = clampViewPitch(point.clone().sub(position));
    const observationTarget = position.clone().addScaledVector(observationDirection, lookDistance);
    const travelOffset = viewDirection.multiplyScalar(Math.max(MIN_LOOK_AHEAD, viewOffset.length()));

    if (stay) {
      const angle = clampViewPitch(viewOffset).angleTo(observationDirection);
      if (pose.height !== cameraHeight || angle >= MIN_TURN_ANGLE) {
        if (!await viewer.animateCameraTo(position, observationTarget, 700 / speed, signal, true)) return false;
      }
    } else {
      const start = viewer.camera.position.clone();
      const bounds = new THREE.Box2().setFromPoints([
        new THREE.Vector2(start.x, start.z), new THREE.Vector2(position.x, position.z),
      ]).expandByScalar(16);
      const ground = viewer.tileGrid?.getMaximumGroundElevation(bounds);
      const cruiseY = Math.max(start.y, position.y, (ground ?? point.y) + cameraHeight);
      const duration = 1800 / speed;
      const cruisePosition = new THREE.Vector3(position.x, cruiseY, position.z);
      const liftPosition = new THREE.Vector3(start.x, cruiseY, start.z);
      const legs = [
        { position: liftPosition, target: liftPosition.clone().add(travelOffset), duration: duration * 0.2 },
        { position: cruisePosition, target: cruisePosition.clone().add(travelOffset), duration: duration * 0.3 },
        { position, target: observationTarget, duration: duration * 0.5 },
      ];
      for (const leg of legs) {
        if (signal.aborted || !await viewer.animateCameraTo(
          leg.position, leg.target, leg.duration, signal, true,
        )) return false;
      }
    }

    if (signal.aborted) return false;
    this.pose = { position: viewer.camera.position.clone(), anchor, rearHeading, height: cameraHeight };
    return true;
  }
}

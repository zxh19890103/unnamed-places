import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import { photoDisplayTime } from '../photo-utils/_photoTime';

export const MARKER_WIDTH = 0.045;
export const MARKER_HEIGHT = 0.0675;

type MarkerBounds = {
  photo: PhotoRecord;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export type PhotoMarkerGroup = {
  key: string;
  photos: PhotoRecord[];
  bounds: MarkerBounds[];
  x: number;
  y: number;
};

export function buildPhotoMarkerGroups(
  photos: ReadonlyArray<{ rec: PhotoRecord; marker: THREE.Sprite }>,
  camera: THREE.PerspectiveCamera,
): PhotoMarkerGroup[] {
  const bounds: MarkerBounds[] = [];
  for (const { rec, marker } of photos) {
    if (!marker.visible) continue;
    const point = marker.getWorldPosition(new THREE.Vector3()).project(camera);
    if (point.z < -1 || point.z > 1) continue;
    // Use the normal footprint, never the hover/selection enlargement.
    const width = MARKER_WIDTH * camera.projectionMatrix.elements[0];
    const height = MARKER_HEIGHT * camera.projectionMatrix.elements[5];
    const left = point.x - marker.center.x * width;
    const bottom = point.y - marker.center.y * height;
    const box = { photo: rec, left, right: left + width, bottom, top: bottom + height };
    if (box.right >= -1 && box.left <= 1 && box.top >= -1 && box.bottom <= 1) bounds.push(box);
  }
  bounds.sort((a, b) => a.left - b.left || a.photo.id.localeCompare(b.photo.id));
  const parents = bounds.map((_, index) => index);
  const root = (index: number): number => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  for (let i = 0; i < bounds.length; i++) {
    for (let j = i + 1; j < bounds.length && bounds[j].left <= bounds[i].right; j++) {
      if (bounds[j].bottom <= bounds[i].top && bounds[j].top >= bounds[i].bottom) {
        parents[root(j)] = root(i);
      }
    }
  }
  const groups = new Map<number, MarkerBounds[]>();
  bounds.forEach((box, index) => {
    const key = root(index);
    const group = groups.get(key);
    if (group) group.push(box);
    else groups.set(key, [box]);
  });
  return [...groups.values()].map((group): PhotoMarkerGroup => {
    const photos = group.map((box) => box.photo).sort((a, b) =>
      (photoDisplayTime(a) ?? Infinity) - (photoDisplayTime(b) ?? Infinity) ||
      a.id.localeCompare(b.id),
    );
    const extent = group.reduce((extent, box) => ({
      left: Math.min(extent.left, box.left),
      right: Math.max(extent.right, box.right),
      bottom: Math.min(extent.bottom, box.bottom),
      top: Math.max(extent.top, box.top),
    }), { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity });
    return {
      key: JSON.stringify(photos.map((photo) => photo.id)),
      photos,
      bounds: group,
      x: (extent.left + extent.right) / 2,
      y: (extent.bottom + extent.top) / 2,
    };
  });
}

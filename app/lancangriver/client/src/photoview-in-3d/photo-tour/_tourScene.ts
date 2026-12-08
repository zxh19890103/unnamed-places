import * as THREE from 'three';
import type { PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import type { TileGrid } from '../terrain/_tile';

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

export class TourRoute {
  private readonly group = new THREE.Group();
  private readonly remaining = this.createLine('#91a5a0', 0.35);
  private readonly visited = this.createLine('#6ee7b7', 0.9);
  private readonly active = this.createLine('#f9a8d4', 1);
  private segments: number[][] = [];
  private index = 0;
  private visitedIds: ReadonlySet<string> = new Set();
  private readonly grid: TileGrid | null;

  constructor(
    private readonly viewer: PhotoviewViewer,
    private readonly photos: readonly PhotoRecord[],
  ) {
    this.grid = viewer.tileGrid;
    this.group.name = 'photo-tour-route';
    this.group.add(this.remaining, this.visited, this.active);
    try {
      this.rebuild();
    } catch (error) {
      this.dispose();
      throw error;
    }
    viewer.scene.add(this.group);
    this.grid?.addEventListener('terrainChanged', this.rebuild);
  }

  private createLine(color: string, opacity: number) {
    const line = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false }),
    );
    line.renderOrder = 99990;
    line.frustumCulled = false;
    return line;
  }

  private rebuild = () => {
    const markers = new Map(this.viewer.photosManager.chip?.photos.map((item) => [item.rec.id, item.marker.position]));
    this.segments = this.photos.slice(1).map((photo, index) => {
      const from = markers.get(this.photos[index].id);
      const to = markers.get(photo.id);
      if (!from || !to) throw new Error('A journey route marker is missing.');
      const bounds = new THREE.Box2().setFromPoints([
        new THREE.Vector2(from.x, from.z), new THREE.Vector2(to.x, to.z),
      ]).expandByScalar(16);
      const ground = this.grid?.getMaximumGroundElevation(bounds);
      const height = Math.max(from.y, to.y, ground ?? -Infinity) + 12;
      return [from.x, height, from.z, to.x, height, to.z];
    });
    this.setPositions(this.remaining, this.segments.flat());
    this.updateProgress();
  };

  private setPositions(line: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>, positions: number[]) {
    const previous = line.geometry;
    line.geometry = new THREE.BufferGeometry();
    line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    previous.dispose();
  }

  update(index: number, visitedIds: ReadonlySet<string>, visible: boolean) {
    this.index = index;
    this.visitedIds = visitedIds;
    this.group.visible = visible;
    this.updateProgress();
  }

  private updateProgress() {
    this.setPositions(this.visited, this.segments.flatMap((segment, index) =>
      this.visitedIds.has(this.photos[index].id) && this.visitedIds.has(this.photos[index + 1].id) ? segment : [],
    ));
    this.setPositions(this.active, this.index > 0 ? this.segments[this.index - 1] ?? [] : []);
  }

  dispose() {
    this.grid?.removeEventListener('terrainChanged', this.rebuild);
    this.group.removeFromParent();
    for (const line of [this.remaining, this.visited, this.active]) {
      line.geometry.dispose();
      line.material.dispose();
    }
  }
}

import { JourneyGeoNode, PhotoRecord } from '@/photos/types';
import * as THREE from 'three';
import { LatLng, THUMB_ELEVATION_ZOOM } from './_tile';
import {
  fetchTileAltitude,
  getPhotoUrl,
  latLngToMetersOffset,
  latLngToTileUv,
  latLngToTileXY,
} from './_fns';
import { DEG_TO_RAD } from '@/_3dtiles';
import { BASE_URL } from '@/calc/constants';
import { photoMarkerColor } from './_photoMarkerColors';

function computeVerticalFov(
  focalLength35mm: number | null,
  focalLength: number | null,
  fallback = 45,
): number {
  const fl = focalLength35mm ?? focalLength;
  if (!fl) return fallback;
  const rad = 2 * Math.atan(12 / fl);
  return (rad * 180) / Math.PI;
}

const CAMERA_ALTITUDE_DEG = 12 * DEG_TO_RAD;
const CAMERA_DISTANCE = 3800;
const MARKER_LIFT = 8;

function createMarkerTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Failed to create photo marker canvas');

  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(32, 88);
  context.lineTo(32, 49);
  context.lineWidth = 8;
  context.strokeStyle = '#172d29';
  context.stroke();
  context.lineWidth = 3;
  context.strokeStyle = '#f6f5e9';
  context.stroke();

  context.beginPath();
  context.arc(32, 31, 21, 0, Math.PI * 2);
  context.fillStyle = '#172d29';
  context.fill();
  context.beginPath();
  context.arc(32, 31, 17, 0, Math.PI * 2);
  context.fillStyle = '#f6f5e9';
  context.fill();
  context.beginPath();
  context.arc(32, 31, 12, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function sampleElevation(image: ImageData, u: number, v: number): number {
  const x = Math.max(0, Math.min(image.width - 1, Math.floor(u * image.width)));
  const y = Math.max(0, Math.min(image.height - 1, Math.floor((1 - v) * image.height)));
  const index = (y * image.width + x) * 4;
  return image.data[index] * 256 + image.data[index + 1] + image.data[index + 2] / 256 - 32768;
}

type PhotoViewMovingState = 'noops' | 'there' | 'coming' | 'going';

type AnimationFuncState = 'alive' | 'killed' | 'dead';
type AnimationFunc = (delta: number, elapsedMs: number, durationMs: number) => AnimationFuncState;

type AnimationCallbacks = {
  onStart: () => void;
  onComplete: () => void;
};

type Animation = {
  id: number;
  func: AnimationFunc;
  state: AnimationFuncState;
  startMs: number;
  elapsedMs: number;
  durationMs: number;
  callbacks: AnimationCallbacks;
};

class PhotoView {
  exifr: ExifData;

  fov: number;
  aspect: number;
  photoHeight: number;

  animationId: number;

  original: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private texture01: THREE.Texture;

  marker: THREE.Sprite;

  movingState: PhotoViewMovingState = 'noops';

  get isComing() {
    return this.original && this.movingState === 'coming';
  }

  get isGoing() {
    return this.original && this.movingState === 'going';
  }

  setMovingState(state: PhotoViewMovingState, animationId: number) {
    switch (state) {
      case 'coming': {
        this.movingState = state;
        this.animationId = animationId;
        break;
      }
      case 'going': {
        this.movingState = state;
        this.animationId = animationId;
        break;
      }
      case 'noops': {
        this.movingState = state;
        this.animationId = -1;
        break;
      }
      case 'there': {
        this.movingState = state;
        this.animationId = -1;
        break;
      }
    }
  }

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly camera: THREE.PerspectiveCamera,
    readonly rec: PhotoRecord,
    readonly chip: ChipView,
    readonly worldCenterLatlng: LatLng,
  ) {}

  createComingAnimation(): AnimationFunc {
    const { fov, photoHeight, camera } = this;

    const startPosition = new THREE.Vector3();
    const startQuaternion = new THREE.Quaternion();

    this.marker.getWorldPosition(startPosition);
    camera.getWorldQuaternion(startQuaternion);

    const startFov = camera.fov;

    const fovRad = (fov * Math.PI) / 180;
    const distance = photoHeight / 2 / Math.tan(fovRad / 2);

    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    const endPosition = camera.position.clone().add(direction.multiplyScalar(distance));

    const endQuaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(camera.position, endPosition, new THREE.Vector3(0, 1, 0)),
    );

    const lerp = (alpha: number) => {
      const _fov = THREE.MathUtils.lerp(startFov, fov, alpha);

      this.original.position.lerpVectors(startPosition, endPosition, alpha);
      this.original.quaternion.slerpQuaternions(startQuaternion, endQuaternion, alpha);

      camera.fov = _fov;
      camera.updateProjectionMatrix();
    };

    return (delta: number, elapsed: number, duration: number) => {
      const t = Math.min(elapsed / duration, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      lerp(eased);

      if (eased >= 1) {
        return 'dead';
      }

      return 'alive';
    };
  }

  createGoingAnimation(): AnimationFunc {
    const { camera } = this;

    const startPosition = new THREE.Vector3();
    const startQuaternion = new THREE.Quaternion();

    this.original.getWorldPosition(startPosition);
    this.original.getWorldQuaternion(startQuaternion);

    const startFov = camera.fov;
    const fov = 53.1;

    const endPosition = new THREE.Vector3();
    const endQuaternion = new THREE.Quaternion();

    this.marker.getWorldPosition(endPosition);
    camera.getWorldQuaternion(endQuaternion);

    const lerp = (alpha: number) => {
      const _fov = THREE.MathUtils.lerp(startFov, fov, alpha);

      this.original.position.lerpVectors(startPosition, endPosition, alpha);
      this.original.quaternion.slerpQuaternions(startQuaternion, endQuaternion, alpha);

      camera.fov = _fov;
      camera.updateProjectionMatrix();
    };

    return (delta: number, elapsed: number, duration: number) => {
      const t = Math.min(elapsed / duration, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      lerp(eased);

      if (eased >= 1) {
        return 'dead';
      }

      return 'alive';
    };
  }

  buildMarker(material: THREE.SpriteMaterial, elevation: number) {
    const photo = this.rec;
    const offset = latLngToMetersOffset(
      photo.lat,
      photo.lng,
      this.worldCenterLatlng.lat,
      this.worldCenterLatlng.lng,
    );

    const marker = new THREE.Sprite(material);
    marker.center.set(0.5, 0);
    marker.scale.set(0.045, 0.0675, 1);
    marker.position.set(offset.x, elevation + MARKER_LIFT, offset.z);
    marker.renderOrder = 99999;
    this.marker = marker;
  }

  async buildOriginal() {
    try {
      if (this.original) {
        console.log(`Original is already created!`);
        return;
      }
      await this._buildOrignal();
    } catch (err_) {
      console.log(err_);
    }
  }

  private async _buildOrignal() {
    const filePath = this.rec.filePath;

    const encodedPath = encodeURIComponent(filePath);
    const exifResponse = await fetch(`${BASE_URL}/photos/exif/${encodedPath}`);

    if (!exifResponse.ok) {
      const body = (await exifResponse.json().catch(() => ({}))) as {
        error?: { reason?: string };
      };
      throw new Error(body.error?.reason ?? `HTTP ${exifResponse.status} for ${filePath}`);
    }

    const { exif } = (await exifResponse.json()) as { exif: ExifData };
    this.exifr = exif;

    const textureLoader = this.textureLoader;
    const texture = await new Promise<THREE.Texture>((resolve, reject) => {
      textureLoader.load(
        getPhotoUrl('original', filePath),
        (tex) => resolve(tex),
        undefined,
        (err) => reject(err),
      );
    });

    texture.colorSpace = THREE.SRGBColorSpace;
    this.texture01 = texture;

    const image = texture.image as { width: number; height: number };
    const width = exif.imageWidth ?? image.width ?? 1;
    const height = exif.imageHeight ?? image.height ?? 1;
    const aspect = width / height;

    const fov = computeVerticalFov(exif.focalLengthIn35mmFormat, exif.focalLength);

    const meshHeight = 128;
    const meshWidth = meshHeight * aspect;
    const geometry = new THREE.PlaneGeometry(meshWidth, meshHeight);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 999999;

    const photo = this.rec;
    const chip = this.chip;

    const offset = latLngToMetersOffset(photo.lat, photo.lng, chip.lat, chip.lng);

    mesh.position.set(offset.x, meshHeight / 2, offset.z);

    this.original = mesh;
    this.fov = fov;
    this.aspect = aspect;
    this.photoHeight = meshHeight;

    return { fov, aspect, exif, planeHeight: meshHeight };
  }

  dispose() {
    this.disposeOrignal();
  }

  disposeOrignal() {
    if (this.original) {
      this.original.geometry.dispose();
      this.original.material.dispose();

      this.original = null;
    }

    this.texture01?.dispose();

    this.exifr = null;
    this.aspect = 1;
    this.fov = 45;
    this.photoHeight = 1;

    this.movingState = 'noops';
    this.animationId = -1;
  }
}

class ChipView {
  readonly photos: PhotoView[] = [];

  markers: THREE.Group;
  private readonly markerMaterials = new Map<string, THREE.SpriteMaterial>();
  private isDisposed = false;

  readonly lat: number;
  readonly lng: number;

  constructor(
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
    readonly textureLoader: THREE.TextureLoader,
    readonly geoNode: JourneyGeoNode,
    readonly worldCenterLatlng: LatLng,
  ) {
    this.lat = geoNode.representativeLat;
    this.lng = geoNode.representativeLng;

    void this.ini().catch((error) => {
      console.error('Failed to load photo marker elevations:', error);
    });
  }

  private async ini() {
    const { geoNode, camera } = this;

    const altitude = CAMERA_DISTANCE * Math.sin(CAMERA_ALTITUDE_DEG);
    const forward = CAMERA_DISTANCE * Math.cos(CAMERA_ALTITUDE_DEG);
    camera.position.set(0, altitude, forward);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    const centerTile = latLngToTileXY(
      this.worldCenterLatlng.lat,
      this.worldCenterLatlng.lng,
      THUMB_ELEVATION_ZOOM,
    );
    const tiles = new Map<string, { x: number; y: number }>();
    for (const photo of geoNode.photos) {
      const tile = latLngToTileXY(photo.lat, photo.lng, THUMB_ELEVATION_ZOOM);
      const x = Math.floor(tile.x);
      const y = Math.floor(tile.y);
      tiles.set(`${x}/${y}`, { x, y });
    }

    const [centerAltitude, images] = await Promise.all([
      fetchTileAltitude(THUMB_ELEVATION_ZOOM, Math.floor(centerTile.x), Math.floor(centerTile.y)),
      Promise.all(
        [...tiles].map(
          async ([key, tile]) => [key, await this.loadElevationImage(tile.x, tile.y)] as const,
        ),
      ),
    ]);
    if (this.isDisposed) return;

    const elevationImages = new Map(images);
    this.markers = new THREE.Group();
    this.scene.add(this.markers);

    for (const photo of geoNode.photos) {
      const tile = latLngToTileXY(photo.lat, photo.lng, THUMB_ELEVATION_ZOOM);
      const x = Math.floor(tile.x);
      const y = Math.floor(tile.y);
      const image = elevationImages.get(`${x}/${y}`);
      if (!image) throw new Error(`Missing photo elevation tile ${x}/${y}`);
      const uv = latLngToTileUv(photo.lat, photo.lng, THUMB_ELEVATION_ZOOM, x, y);
      const pv = new PhotoView(
        this.textureLoader,
        this.camera,
        photo,
        this,
        this.worldCenterLatlng,
      );
      const color = photoMarkerColor(photo);
      let material = this.markerMaterials.get(color);
      if (!material) {
        material = new THREE.SpriteMaterial({
          map: createMarkerTexture(color),
          sizeAttenuation: false,
          depthTest: true,
          depthWrite: false,
          toneMapped: false,
        });
        this.markerMaterials.set(color, material);
      }
      pv.buildMarker(material, sampleElevation(image, uv.u, uv.v) - centerAltitude.median);
      this.markers.add(pv.marker);
      this.photos.push(pv);
    }
  }

  public findPvById(id: string) {
    return this.photos.find((p) => p.rec.id === id) ?? null;
  }

  public getPv(rec: PhotoRecord) {
    return this.photos.find((p) => p.rec === rec) ?? null;
  }

  private async loadElevationImage(x: number, y: number): Promise<ImageData> {
    const url = `${BASE_URL}/raster/dem/${THUMB_ELEVATION_ZOOM}/${x}/${y}.png`;
    const texture = await this.textureLoader.loadAsync(url);
    try {
      const image = texture.image as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Failed to create photo elevation canvas');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    } finally {
      texture.dispose();
    }
  }

  dispose() {
    this.isDisposed = true;
    if (this.markers) this.scene.remove(this.markers);

    for (const pv of this.photos) {
      pv.dispose();
    }

    for (const material of this.markerMaterials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.markerMaterials.clear();
  }
}

export type PhotosManagerEventMap = {
  update: {};
  photoArrived: { photo: PhotoRecord };
  photoDeparted: { photo?: PhotoRecord };
};

export class PhotosManager extends THREE.EventDispatcher<PhotosManagerEventMap> {
  private animations: Animation[] = [];

  get readyForPrint(): boolean {
    return (!this.chip || !!this.chip.markers) && (!this.selected || !!this.selected.original);
  }

  readonly worldCenterLatlng: LatLng;

  selected: PhotoView;

  /**
   * chip is geo node;
   */
  chip: ChipView;
  tile: { x: number; y: number };
  elevation: number;

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
  ) {
    super();
  }

  select(rec: PhotoRecord) {
    // remove the last selected
    if (this.selected) {
      if (this.selected.rec === rec) {
        switch (this.selected.movingState) {
          case 'going': {
            this.stopAnimation(this.selected.animationId);
            this.selected.animationId = -1;
            break;
          }
          case 'coming':
            return;
          case 'there': {
            this.movePhotoToThumbnail(this.selected);
            return;
          }
          case 'noops':
            break;
        }
      } else {
        switch (this.selected.movingState) {
          case 'going': {
            break;
          }
          case 'coming': {
            this.movePhotoToThumbnail(this.selected);
            break;
          }
          case 'there': {
            this.movePhotoToThumbnail(this.selected);
            break;
          }
          case 'noops': {
            break;
          }
        }
      }
    }

    const pv = this.chip.getPv(rec);
    if (!pv) return;

    this.selected = pv;
    this.dispatchEvent({ type: 'update' });

    pv.buildOriginal().then(() => {
      if (pv.original) {
        this.scene.add(pv.original);

        if (pv.isComing) return;

        this.movePhotoToCamera(pv);
      } else {
        console.log('no?');
      }
    });
  }

  private destoryPv(pv: PhotoView) {
    if (pv.animationId > -1) {
      this.stopAnimation(pv.animationId);
      pv.animationId = -1;
    }

    if (pv.original) {
      this.scene.remove(pv.original);
      pv.disposeOrignal();
    }
  }

  private destorySelected() {
    if (!this.selected) return;

    const departedPhoto = this.selected.rec;
    this.destoryPv(this.selected);
    this.selected = null;
    this.dispatchEvent({ type: 'photoDeparted', photo: departedPhoto });
  }

  playAnimation(delta: number) {
    const animations: Animation[] = [];

    for (const animation of this.animations) {
      if (!animation) continue;
      if (typeof animation.func !== 'function') continue;

      if (animation.state === 'dead') {
        if (animation.callbacks.onComplete) {
          setTimeout(animation.callbacks.onComplete);
        }
        continue;
      }

      if (animation.state === 'killed') {
        continue;
      }

      if (animation.startMs === null) {
        animation.startMs = performance.now();
        if (animation.callbacks.onStart) {
          setTimeout(animation.callbacks.onStart);
        }
      }

      const deltaMs = delta * 1000;
      animation.elapsedMs += deltaMs;

      const state = animation.func(deltaMs, animation.elapsedMs, animation.durationMs);
      animation.state = state;
      animations.push(animation);
    }

    this.animations = animations;
  }

  /**
   * @param func
   * @param duration in sec
   * @returns
   */
  private createAnimation(func: AnimationFunc, duration = 3, options?: AnimationCallbacks) {
    const animtion: Animation = {
      id: this.globalAnimationId++,
      durationMs: duration * 1000,
      func,
      startMs: null,
      elapsedMs: 0,
      state: 'alive',
      callbacks: {
        ...options,
      },
    };

    return animtion;
  }

  private stopAnimation(id: number) {
    if (id === -1) return;
    const animtion = this.animations.find((a) => a.id === id);
    if (!animtion) return;
    animtion.state = 'killed';
  }

  private globalAnimationId = 0;

  private movePhotoToCamera(pv: PhotoView) {
    if (!pv.original) return;

    this.stopAnimation(pv.animationId);

    const animation = this.createAnimation(pv.createComingAnimation(), 3, {
      onStart: () => {
        if (pv.animationId === animation.id) {
          throw new Error(`animation id ${animation.id} already in array.`);
        }

        pv.setMovingState('coming', animation.id);
      },
      onComplete: () => {
        pv.setMovingState('there', animation.id);
        this.dispatchEvent({ type: 'photoArrived', photo: pv.rec });
      },
    });

    this.animations.push(animation);
  }

  private movePhotoToThumbnail(pv: PhotoView) {
    if (!pv.original) return;

    this.stopAnimation(pv.animationId);

    const animation = this.createAnimation(pv.createGoingAnimation(), 1, {
      onStart: () => {
        if (pv.animationId === animation.id) {
          throw new Error(`animation id ${animation.id} already in array.`);
        }

        pv.setMovingState('going', animation.id);
        this.dispatchEvent({ type: 'photoDeparted', photo: pv.rec });
      },
      onComplete: () => {
        pv.setMovingState('noops', animation.id);
        this.destoryPv(pv);
      },
    });

    this.animations.push(animation);
  }

  private loadChip(geoNode: JourneyGeoNode) {
    this.chip = new ChipView(
      this.scene,
      this.camera,
      this.textureLoader,
      geoNode,
      this.worldCenterLatlng,
    );
  }

  private destoryChip() {
    this.chip?.dispose();
    this.chip = null;
  }

  async openChip(geoNode: JourneyGeoNode, center: LatLng) {
    if (this.chip?.geoNode === geoNode) {
      return;
    }

    // @ts-ignore
    this.worldCenterLatlng = center;

    this.destorySelected();
    this.destoryChip();
    this.loadChip(geoNode);

    this.dispatchEvent({ type: 'update' });
  }

  closeChip() {
    this.destorySelected();
    this.destoryChip();
  }
}

export type ExifData = {
  filePath: string;
  fileName: string;
  sizeBytes: number;
  make: string | null;
  model: string | null;
  lensMake: string | null;
  lensModel: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  orientation: string | null;
  focalLength: number | null;
  focalLengthIn35mmFormat: number | null;
  fNumber: number | null;
  exposureTime: number | null;
  iso: number | null;
  exposureProgram: string | null;
  meteringMode: string | null;
  flash: string | null;
  whiteBalance: string | null;
  dateTimeOriginal: string | null;
  createDate: string | null;
  offsetTime: string | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  gpsImgDirection: number | null;
  gpsImgDirectionRef: string | null;
  software: string | null;
  hasMotionPhoto: boolean;
};

import type { JourneyGeoNode, PhotoRecord } from '@/photos/types';
import * as THREE from 'three';
import { type LatLng, THUMB_ELEVATION_ZOOM } from '../terrain/_tile';
import {
  fetchTileAltitude,
  getPhotoUrl,
  latLngToMetersOffset,
  latLngToTileUv,
  latLngToTileXY,
} from '../_fns';
import { BASE_URL } from '@/calc/constants';
import { photoMarkerColor } from './_photoMarkerColors';
import {
  buildPhotoMarkerGroups,
  MARKER_WIDTH,
  MARKER_HEIGHT,
  type PhotoMarkerGroup,
} from './_photoMarkerGroups';

const MARKER_LIFT = 8;
const MARKER_RENDER_ORDER = 99999;
type MarkerState = 'normal' | 'hover' | 'selected' | 'visited' | 'next' | 'following';
const MARKER_STATE_STYLES: Record<MarkerState, { scale: number; accent: string }> = {
  normal: { scale: 1, accent: '#f6f5e9' },
  hover: { scale: 1.15, accent: '#a7f3d0' },
  selected: { scale: 1.3, accent: '#d94f83' },
  visited: { scale: 0.85, accent: '#7da79b' },
  next: { scale: 1.22, accent: '#38bdf8' },
  following: { scale: 1.1, accent: '#fbbf24' },
};
const PHOTO_HEIGHT_METERS = 128;
const PHOTO_BORDER_METERS = 1;
const PHOTO_OUTER_RADIUS_METERS = 4;
const PHOTO_GROUND_LIFT = 30;
const PHOTO_TRANSITION_MS = 250;
const PHOTO_MIN_SCALE = 0.9;

const photoVertexShader = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>

  varying vec2 vPhotoUv;

  void main() {
    vPhotoUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }
`;

const photoFragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>

  uniform sampler2D uPhotoTexture;
  uniform vec2 uOuterSize;
  uniform float uBorderWidth;
  uniform float uOuterRadius;
  uniform float uOpacity;
  varying vec2 vPhotoUv;

  float roundedRectangleDistance(vec2 point, vec2 halfSize, float radius) {
    vec2 offset = abs(point) - halfSize + radius;
    return length(max(offset, 0.0)) + min(max(offset.x, offset.y), 0.0) - radius;
  }

  void main() {
    #include <logdepthbuf_fragment>

    vec2 point = (vPhotoUv - 0.5) * uOuterSize;
    float outerDistance = roundedRectangleDistance(point, uOuterSize * 0.5, uOuterRadius);

    vec2 innerSize = max(uOuterSize - 2.0 * uBorderWidth, vec2(0.00001));
    float innerRadius = min(max(uOuterRadius - uBorderWidth, 0.0), min(innerSize.x, innerSize.y) * 0.5);
    float innerDistance = roundedRectangleDistance(point, innerSize * 0.5, innerRadius);
    float innerAA = max(fwidth(innerDistance), 0.00001);
    float imageCoverage = 1.0 - smoothstep(-innerAA, innerAA, innerDistance);
    vec2 imageUv = clamp(point / innerSize + 0.5, 0.0, 1.0);
    // Match the previous opaque photo material; only the outer edge uses alpha.
    vec3 imageColor = texture2D(uPhotoTexture, imageUv).rgb;
    #ifdef DECODE_PHOTO_VIDEO
      // Video textures require shader-side sRGB decoding.
      imageColor = sRGBTransferEOTF(vec4(imageColor, 1.0)).rgb;
    #endif
    float outerAA = max(fwidth(outerDistance), 0.00001);
    float outerCoverage = 1.0 - smoothstep(-outerAA, 0.0, outerDistance);
    if (outerDistance >= 0.0) discard;

    gl_FragColor = vec4(mix(vec3(1.0), imageColor, imageCoverage), outerCoverage * uOpacity);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

type PhotoUniforms = {
  uPhotoTexture: THREE.IUniform<THREE.Texture>;
  uOuterSize: THREE.IUniform<THREE.Vector2>;
  uBorderWidth: THREE.IUniform<number>;
  uOuterRadius: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
};

class PhotoPlane extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  displayScale = 1;

  constructor(
    geometry: THREE.PlaneGeometry,
    material: THREE.ShaderMaterial,
    readonly photoUniforms: PhotoUniforms,
    readonly videoElement: HTMLVideoElement | null,
  ) {
    super(geometry, material);
  }
}

function createMarkerTexture(color: string, state: MarkerState): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Failed to create photo marker canvas');
  const accent = MARKER_STATE_STYLES[state].accent;

  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(32, 88);
  context.lineTo(32, 49);
  context.lineWidth = 8;
  context.strokeStyle = '#172d29';
  context.stroke();
  context.lineWidth = 3;
  context.strokeStyle = accent;
  context.stroke();

  context.beginPath();
  context.arc(32, 31, 21, 0, Math.PI * 2);
  context.fillStyle = '#172d29';
  context.fill();
  context.beginPath();
  context.arc(32, 31, 17, 0, Math.PI * 2);
  context.fillStyle = accent;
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

function disposePhotoPlane(plane: PhotoPlane): void {
  if (plane.videoElement) {
    plane.videoElement.pause();
    plane.videoElement.removeAttribute('src');
    plane.videoElement.load();
  }
  plane.removeFromParent();
  plane.geometry.dispose();
  plane.photoUniforms.uPhotoTexture.value.dispose();
  plane.material.dispose();
}

class PhotoView {
  original: PhotoPlane | null = null;
  marker: THREE.Sprite;
  readonly markerColor: string;

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly rec: PhotoRecord,
    readonly worldCenterLatlng: LatLng,
  ) {
    this.markerColor = photoMarkerColor(rec);
  }

  buildMarker(material: THREE.SpriteMaterial, elevation: number) {
    const offset = latLngToMetersOffset(
      this.rec.lat,
      this.rec.lng,
      this.worldCenterLatlng.lat,
      this.worldCenterLatlng.lng,
    );

    const marker = new THREE.Sprite(material);
    marker.center.set(0.5, 0);
    marker.scale.set(MARKER_WIDTH, MARKER_HEIGHT, 1);
    marker.position.set(offset.x, elevation + MARKER_LIFT, offset.z);
    marker.renderOrder = MARKER_RENDER_ORDER;
    this.marker = marker;
  }

  async buildOriginal(): Promise<PhotoPlane> {
    let texture: THREE.Texture;
    let videoElement: HTMLVideoElement | null = null;
    let width: number;
    let height: number;
    if (this.rec.mediaType === 'video') {
      videoElement = document.createElement('video');
      videoElement.crossOrigin = 'anonymous';
      videoElement.preload = 'auto';
      videoElement.playsInline = true;
      videoElement.poster = getPhotoUrl('thumb', this.rec.filePath);
      videoElement.src = getPhotoUrl('original', this.rec.filePath);
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          cleanup();
          reject(new Error('Loading the original video timed out.'));
        }, 30_000);
        const cleanup = () => {
          window.clearTimeout(timer);
          videoElement?.removeEventListener('loadedmetadata', loaded);
          videoElement?.removeEventListener('error', failed);
        };
        const loaded = () => {
          cleanup();
          resolve();
        };
        const failed = () => {
          cleanup();
          reject(new Error('Could not load the original video.'));
        };
        videoElement?.addEventListener('loadedmetadata', loaded, { once: true });
        videoElement?.addEventListener('error', failed, { once: true });
        videoElement?.load();
      }).catch((error: unknown) => {
        videoElement?.pause();
        videoElement?.removeAttribute('src');
        videoElement?.load();
        throw error;
      });
      width = videoElement.videoWidth;
      height = videoElement.videoHeight;
      texture = new THREE.VideoTexture(videoElement);
    } else {
      texture = await this.textureLoader.loadAsync(getPhotoUrl('original', this.rec.filePath));
      const image = texture.image as { width: number; height: number };
      width = image.width;
      height = image.height;
    }

    if (!(width > 0 && height > 0)) {
      texture.dispose();
      videoElement?.pause();
      videoElement?.removeAttribute('src');
      videoElement?.load();
      throw new Error('The original media has invalid dimensions.');
    }
    texture.colorSpace = THREE.SRGBColorSpace;

    const outerSize = new THREE.Vector2(
      (PHOTO_HEIGHT_METERS * width) / height + 2 * PHOTO_BORDER_METERS,
      PHOTO_HEIGHT_METERS + 2 * PHOTO_BORDER_METERS,
    );
    const uniforms: PhotoUniforms = {
      uPhotoTexture: { value: texture },
      uOuterSize: { value: outerSize },
      uBorderWidth: { value: PHOTO_BORDER_METERS },
      uOuterRadius: {
        value: Math.min(PHOTO_OUTER_RADIUS_METERS, outerSize.x / 2, outerSize.y / 2),
      },
      uOpacity: { value: 1 },
    };
    const geometry = new THREE.PlaneGeometry(outerSize.x, outerSize.y);
    const material = new THREE.ShaderMaterial({
      defines: videoElement ? { DECODE_PHOTO_VIDEO: 1 } : {},
      uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), ...uniforms },
      vertexShader: photoVertexShader,
      fragmentShader: photoFragmentShader,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: true,
      transparent: true,
      depthWrite: true,
    });
    const mesh = new PhotoPlane(geometry, material, uniforms, videoElement);
    mesh.name = 'ground-photo';
    mesh.renderOrder = MARKER_RENDER_ORDER + 4;
    const offset = latLngToMetersOffset(
      this.rec.lat,
      this.rec.lng,
      this.worldCenterLatlng.lat,
      this.worldCenterLatlng.lng,
    );
    mesh.position.set(offset.x, 0, offset.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    return mesh;
  }

  dispose() {
    if (this.original) disposePhotoPlane(this.original);
    this.original = null;
  }
}

class ChipView {
  readonly photos: PhotoView[] = [];
  readonly ready: Promise<void>;
  markers: THREE.Group | null = null;
  private readonly markerMaterials = new Map<string, THREE.SpriteMaterial>();
  private isDisposed = false;

  constructor(
    readonly scene: THREE.Scene,
    readonly textureLoader: THREE.TextureLoader,
    readonly geoNode: JourneyGeoNode,
    readonly worldCenterLatlng: LatLng,
    onReady: () => void,
  ) {
    this.ready = this.ini();
    void this.ready
      .then(() => {
        if (!this.isDisposed) onReady();
      })
      .catch((error) => {
        if (!this.isDisposed) console.error('Failed to load photo marker elevations:', error);
      });
  }

  private async ini() {
    const centerTile = latLngToTileXY(
      this.worldCenterLatlng.lat,
      this.worldCenterLatlng.lng,
      THUMB_ELEVATION_ZOOM,
    );
    const tiles = new Map<string, { x: number; y: number }>();
    for (const photo of this.geoNode.photos) {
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

    for (const photo of this.geoNode.photos) {
      const tile = latLngToTileXY(photo.lat, photo.lng, THUMB_ELEVATION_ZOOM);
      const x = Math.floor(tile.x);
      const y = Math.floor(tile.y);
      const image = elevationImages.get(`${x}/${y}`);
      if (!image) throw new Error(`Missing photo elevation tile ${x}/${y}`);
      const uv = latLngToTileUv(photo.lat, photo.lng, THUMB_ELEVATION_ZOOM, x, y);
      const pv = new PhotoView(this.textureLoader, photo, this.worldCenterLatlng);
      const material = this.getMarkerMaterial(pv.markerColor, 'normal');
      pv.buildMarker(material, sampleElevation(image, uv.u, uv.v) - centerAltitude.median);
      this.markers.add(pv.marker);
      this.photos.push(pv);
    }
  }

  private getMarkerMaterial(color: string, state: MarkerState): THREE.SpriteMaterial {
    const key = `${color}:${state}`;
    let material = this.markerMaterials.get(key);
    if (!material) {
      material = new THREE.SpriteMaterial({
        map: createMarkerTexture(color, state),
        sizeAttenuation: false,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        opacity: state === 'visited' ? 0.55 : 1,
      });
      this.markerMaterials.set(key, material);
    }
    return material;
  }

  updateMarkerStates(
    hoveredIds: ReadonlySet<string>,
    selectedId: string | null,
    visitedIds: ReadonlySet<string>,
    nextId: string | null,
    followingId: string | null,
  ): void {
    for (const photo of this.photos) {
      const state: MarkerState =
        photo.rec.id === selectedId
          ? 'selected'
          : photo.rec.id === nextId
            ? 'next'
            : photo.rec.id === followingId
              ? 'following'
              : hoveredIds.has(photo.rec.id)
                ? 'hover'
                : visitedIds.has(photo.rec.id)
                  ? 'visited'
                  : 'normal';
      const material = this.getMarkerMaterial(photo.markerColor, state);
      if (photo.marker.material === material) continue;
      photo.marker.material = material;
      const scale = MARKER_STATE_STYLES[state].scale;
      photo.marker.scale.set(MARKER_WIDTH * scale, MARKER_HEIGHT * scale, 1);
      photo.marker.renderOrder =
        MARKER_RENDER_ORDER +
        (state === 'selected' ? 3 : state === 'next' ? 2 : state === 'following' ? 1 : 0);
    }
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
    this.markers?.removeFromParent();
    for (const pv of this.photos) pv.dispose();
    for (const material of this.markerMaterials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.markerMaterials.clear();
  }
}

export type PhotosManagerEventMap = {
  update: {};
  photoSelected: { photo: PhotoRecord | null };
  photoArrived: { photo: PhotoRecord };
  photoDisplayed: { photo: PhotoRecord };
  photoDeparted: { photo?: PhotoRecord };
  photoFailed: { message: string };
  photoLoadingChanged: { photo: PhotoRecord | null };
  videoPlaybackChanged: { photo: PhotoRecord | null; blocked: boolean };
};

export class PhotosManager extends THREE.EventDispatcher<PhotosManagerEventMap> {
  selected: PhotoView | null = null;
  selectedPhoto: PhotoRecord | null = null;
  chip: ChipView | null = null;
  private selectionRevision = 0;
  photoRequested = false;
  private selectedPhotoDisplayed = false;
  private hoveredPhotoIds = new Set<string>();
  private tourPhotoId: string | null = null;
  private tourVisitedIds: ReadonlySet<string> = new Set();
  private tourNextId: string | null = null;
  private tourFollowingId: string | null = null;
  private markerGroups: PhotoMarkerGroup[] = [];
  private markerGroupCamera = new THREE.Matrix4();
  private markerGroupChip: ChipView | null = null;
  private incoming: { plane: PhotoPlane; from: number; startedAt: number } | null = null;
  private outgoing: { plane: PhotoPlane; from: number; startedAt: number } | null = null;

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
    private readonly groundElevation: (bounds: THREE.Box2) => number | null,
    private readonly preparePhotoDisplay: (plane: PhotoPlane) => void,
    private readonly shouldAnimate: () => boolean,
  ) {
    super();
  }

  get readyForPrint(): boolean {
    return (
      (!this.chip || !!this.chip.markers) &&
      (!this.photoRequested || !!this.selected?.original?.visible)
    );
  }

  get photoLoading(): boolean {
    return this.photoRequested && !this.selectedPhotoDisplayed;
  }

  get videoPlaying(): boolean {
    const video = this.selected?.original?.videoElement;
    return !!video && !video.paused && !video.ended;
  }

  selectMarker(rec: PhotoRecord): void {
    const chip = this.chip;
    const photo = chip?.geoNode.photos.find((item) => item.id === rec.id);
    if (!photo) {
      const message = 'The selected photo is not in the current location.';
      console.error(message);
      this.dispatchEvent({ type: 'photoFailed', message });
      return;
    }
    this.hidePhoto();
    this.selectedPhoto = photo;
    this.updateMarkerStates();
    this.dispatchEvent({ type: 'photoSelected', photo });
  }

  async showPhoto(): Promise<void> {
    const chip = this.chip;
    const rec = this.selectedPhoto;
    if (!chip || !rec || this.photoRequested) return;
    const revision = this.selectionRevision;
    this.photoRequested = true;
    try {
      this.dispatchEvent({ type: 'photoLoadingChanged', photo: rec });
      this.updateMarkerStates();
      await chip.ready;
      if (revision !== this.selectionRevision || chip !== this.chip) return;
      const pv = chip.photos.find((photo) => photo.rec.id === rec.id);
      if (!pv) throw new Error('The selected photo is not in the current location.');
      const plane = await pv.buildOriginal();
      if (revision !== this.selectionRevision || chip !== this.chip) {
        disposePhotoPlane(plane);
        return;
      }
      pv.original = plane;
      this.selected = pv;
      this.scene.add(plane);
      this.updateGroundPlacement();
      this.dispatchEvent({ type: 'photoArrived', photo: pv.rec });
      if (plane.videoElement) this.playSelectedVideo();
      this.dispatchEvent({ type: 'update' });
    } catch (error) {
      if (revision !== this.selectionRevision || chip !== this.chip) return;
      console.error('Failed to display original photo:', error);
      this.hidePhoto();
      this.dispatchEvent({
        type: 'photoFailed',
        message: error instanceof Error ? error.message : 'Failed to display original photo.',
      });
    }
  }

  playSelectedVideo(): void {
    const photo = this.selectedPhoto;
    const video = this.selected?.original?.videoElement;
    if (!photo || !video) return;
    const isCurrentVideo = () =>
      this.selectedPhoto?.id === photo.id && this.selected?.original?.videoElement === video;
    void video
      .play()
      .then(() => {
        if (isCurrentVideo())
          this.dispatchEvent({ type: 'videoPlaybackChanged', photo, blocked: false });
      })
      .catch((error: unknown) => {
        if (!isCurrentVideo()) return;
        if (
          typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          error.name === 'NotAllowedError'
        ) {
          this.dispatchEvent({ type: 'videoPlaybackChanged', photo, blocked: true });
          return;
        }
        console.error('Video playback failed:', error);
        this.dispatchEvent({ type: 'videoPlaybackChanged', photo, blocked: false });
        this.dispatchEvent({
          type: 'photoFailed',
          message: `Video playback failed. ${error instanceof Error ? error.message : 'Unsupported video format.'}`,
        });
      });
  }

  updateGroundPlacement(): void {
    const plane = this.selected?.original;
    if (!plane) return;
    const wasVisible = plane.visible;
    if (!this.selectedPhotoDisplayed) {
      this.preparePhotoDisplay(plane);
      plane.displayScale = plane.scale.x;
    }
    const { width, height } = plane.geometry.parameters;
    const scaledWidth = width * plane.displayScale;
    const scaledHeight = height * plane.displayScale;
    const bounds = new THREE.Box2(
      new THREE.Vector2(plane.position.x - scaledWidth / 2, plane.position.z - scaledHeight / 2),
      new THREE.Vector2(plane.position.x + scaledWidth / 2, plane.position.z + scaledHeight / 2),
    );
    const elevation = this.groundElevation(bounds);
    plane.visible = elevation !== null;
    if (elevation !== null) {
      plane.position.y = elevation + PHOTO_GROUND_LIFT;
      if (!this.selectedPhotoDisplayed) {
        this.selectedPhotoDisplayed = true;
        if (this.shouldAnimate()) {
          this.setPhotoTransitionProgress(plane, 0);
          this.incoming = { plane, from: 0, startedAt: performance.now() };
        }
        this.dispatchEvent({ type: 'photoLoadingChanged', photo: null });
        this.dispatchEvent({ type: 'photoDisplayed', photo: this.selected.rec });
      }
    }
    if (plane.visible !== wasVisible) this.dispatchEvent({ type: 'update' });
  }

  photoGroupAtPointer(mouse: THREE.Vector2): PhotoMarkerGroup | null {
    const photos = this.chip?.photos;
    if (!photos?.length) return null;
    this.camera.updateWorldMatrix(true, false);
    this.scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);
    if (this.photoIntersection(raycaster)) return null;
    const cameraMatrix = new THREE.Matrix4().multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    if (this.markerGroupChip !== this.chip || !cameraMatrix.equals(this.markerGroupCamera)) {
      this.markerGroups = buildPhotoMarkerGroups(photos, this.camera);
      this.markerGroupCamera.copy(cameraMatrix);
      this.markerGroupChip = this.chip;
    }
    return (
      this.markerGroups.find((group) =>
        group.bounds.some(
          (box) =>
            mouse.x >= box.left &&
            mouse.x <= box.right &&
            mouse.y >= box.bottom &&
            mouse.y <= box.top,
        ),
      ) ?? null
    );
  }

  setHoveredPhotos(photos: readonly PhotoRecord[]): void {
    const ids = new Set(photos.map((photo) => photo.id));
    if (
      ids.size === this.hoveredPhotoIds.size &&
      [...ids].every((id) => this.hoveredPhotoIds.has(id))
    )
      return;
    this.hoveredPhotoIds = ids;
    this.updateMarkerStates();
  }

  setTourProgress(
    photoId: string | null,
    visitedIds: ReadonlySet<string>,
    nextId: string | null,
    followingId: string | null,
  ): void {
    this.tourPhotoId = photoId;
    this.tourVisitedIds = visitedIds;
    this.tourNextId = nextId;
    this.tourFollowingId = followingId;
    this.updateMarkerStates();
  }

  private updateMarkerStates(): void {
    this.chip?.updateMarkerStates(
      this.hoveredPhotoIds,
      this.tourPhotoId ?? this.selectedPhoto?.id ?? null,
      this.tourVisitedIds,
      this.tourNextId,
      this.tourFollowingId,
    );
    this.dispatchEvent({ type: 'update' });
  }

  photoContainsPointer(mouse: THREE.Vector2): boolean {
    this.camera.updateWorldMatrix(true, false);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);
    return this.photoIntersection(raycaster) !== null;
  }

  private photoIntersection(raycaster: THREE.Raycaster): THREE.Intersection<PhotoPlane> | null {
    const plane = this.selected?.original;
    if (!plane?.visible) return null;
    plane.updateWorldMatrix(true, false);
    const hit = raycaster.intersectObject<PhotoPlane>(plane, false)[0];
    const uv = hit?.uv;
    if (!uv) return null;
    const size = plane.photoUniforms.uOuterSize.value;
    const radius = plane.photoUniforms.uOuterRadius.value;
    const x = Math.abs((uv.x - 0.5) * size.x) - size.x / 2 + radius;
    const y = Math.abs((uv.y - 0.5) * size.y) - size.y / 2 + radius;
    const distance =
      Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - radius;
    return distance < 0 ? hit : null;
  }

  private setPhotoTransitionProgress(plane: PhotoPlane, progress: number): void {
    plane.photoUniforms.uOpacity.value = progress;
    plane.scale.setScalar(plane.displayScale * THREE.MathUtils.lerp(PHOTO_MIN_SCALE, 1, progress));
    plane.material.depthWrite = progress === 1;
  }

  updateAnimations(now: number): boolean {
    const hadAnimation = !!this.incoming || !!this.outgoing;
    for (const direction of ['incoming', 'outgoing'] as const) {
      const transition = this[direction];
      if (!transition) continue;
      const progress = this.shouldAnimate()
        ? THREE.MathUtils.clamp((now - transition.startedAt) / PHOTO_TRANSITION_MS, 0, 1)
        : 1;
      const eased = THREE.MathUtils.smoothstep(progress, 0, 1);
      const end = direction === 'incoming' ? 1 : 0;
      this.setPhotoTransitionProgress(
        transition.plane,
        THREE.MathUtils.lerp(transition.from, end, eased),
      );
      if (progress === 1) {
        this[direction] = null;
        if (direction === 'outgoing') disposePhotoPlane(transition.plane);
      }
    }
    return hadAnimation;
  }

  finishAnimations(): void {
    if (this.incoming) {
      this.setPhotoTransitionProgress(this.incoming.plane, 1);
      this.incoming = null;
    }
    if (this.outgoing) {
      disposePhotoPlane(this.outgoing.plane);
      this.outgoing = null;
    }
  }

  hidePhoto(animate = true): void {
    if (!this.photoRequested && !this.selected) return;
    this.selectionRevision += 1;
    this.photoRequested = false;
    this.selectedPhotoDisplayed = false;
    const selected = this.selected;
    const photo = selected?.rec;
    const plane = selected?.original;
    plane?.videoElement?.pause();
    this.incoming = null;
    if (this.outgoing) {
      disposePhotoPlane(this.outgoing.plane);
      this.outgoing = null;
    }
    if (plane && plane.visible && animate && this.shouldAnimate()) {
      selected.original = null;
      plane.material.depthWrite = false;
      this.outgoing = {
        plane,
        from: plane.photoUniforms.uOpacity.value,
        startedAt: performance.now(),
      };
    } else {
      selected?.dispose();
    }
    this.selected = null;
    this.dispatchEvent({ type: 'videoPlaybackChanged', photo: null, blocked: false });
    this.dispatchEvent({ type: 'photoLoadingChanged', photo: null });
    this.updateMarkerStates();
    if (photo) this.dispatchEvent({ type: 'photoDeparted', photo });
  }

  openChip(geoNode: JourneyGeoNode, center: LatLng): void {
    this.closeChip();
    this.chip = new ChipView(this.scene, this.textureLoader, geoNode, center, () =>
      this.updateMarkerStates(),
    );
    this.dispatchEvent({ type: 'update' });
  }

  closeChip(): void {
    this.tourPhotoId = null;
    this.tourVisitedIds = new Set();
    this.tourNextId = null;
    this.tourFollowingId = null;
    this.hoveredPhotoIds.clear();
    this.markerGroupChip = null;
    this.markerGroups = [];
    this.hidePhoto(false);
    this.finishAnimations();
    this.selectedPhoto = null;
    this.chip?.dispose();
    this.chip = null;
    this.dispatchEvent({ type: 'photoSelected', photo: null });
    this.dispatchEvent({ type: 'update' });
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

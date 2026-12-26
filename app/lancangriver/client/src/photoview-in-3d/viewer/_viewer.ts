import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';

import { BASE_URL } from '@/calc/constants.js';
import { getDateForLocalTimeAtLatLng } from '@/calc/timezone';
import { metersOffsetToLatLng } from '../_fns';
import type { JourneyGeoNode, PhotoRecord } from '@/photos/types';
import { Sky } from '../environment/Sky.js';
import { OvercastClouds } from '../environment/overcastClouds.js';
import { buildHighwaysGroup, disposeHighwaysGroup } from '../vectors/_highways.js';
import { PhotosManager } from '../photos/_photo.js';
import { disposeGridTile, type LatLng, TileGeometry, TileGrid } from '../terrain/_tile.js';
import { buildWatersGroup, disposeWatersGroup, updateWatersAnimation } from '../vectors/_waters.js';
import {
  buildNaturalWatersGroup,
  disposeNaturalWatersGroup,
  updateNaturalWatersAnimation,
} from '../vectors/_naturalWaters.js';
import { buildPlacesGroup, disposePlacesGroup, type PlacesGroup } from '../vectors/_places.js';
import {
  buildNaturalWaterLabelsGroup,
  disposeNaturalWaterLabelsGroup,
  type NaturalWaterLabelsGroup,
} from '../vectors/_naturalWaterLabels.js';
import {
  buildRoadLabelsGroup,
  disposeRoadLabelsGroup,
  type RoadLabelsGroup,
} from '../vectors/_roadLabels.js';
import {
  buildWaterwayLabelsGroup,
  disposeWaterwayLabelsGroup,
  type WaterwayLabelsGroup,
} from '../vectors/_waterwayLabels.js';
import {
  CloudSystem,
  CloudShadowUniforms,
  type CloudSystemOptions,
} from '../environment/_cloud.js';
import {
  DEFAULT_DAYTIME,
  setSolarDateTime,
  setSolarDaytime,
  SolarUniforms,
} from '../environment/_solar.js';
import { captureTime } from '../photo-utils/_photoDaylight';
import {
  DEFAULT_HIGHWAY_WIDTH_SCALE,
  DEFAULT_WATERWAY_WIDTH_SCALE,
  HIGHWAY_WIDTHS_METERS,
  WATERWAY_WIDTHS_METERS,
} from '../terrain/osm-mask/_bwOSMMaskAtlas.js';
import {
  CAMERA_ALTITUDE_RAD,
  CAMERA_DISTANCE,
  INITIAL_CAMERA_ALTITUDE_RAD,
  INITIAL_CAMERA_AUTO_ROTATE,
  INITIAL_CAMERA_AUTO_ROTATE_SPEED,
  INITIAL_CAMERA_DISTANCE,
} from './_cameraSettings.js';
import { CameraTransition } from './_cameraTransition.js';
import type { PhotoMarkerGroup } from '../photos/_photoMarkerGroups';
import { EXPLORE_LOCATIONS } from '../_exploreLocations';
import { cloudyAppearance, createClouds, terrainCloudOptions } from '../environment/clouds.js';
import { SCENE_WEATHER_CONFIG } from '../environment/sceneWeatherConfig';

const CLOUD_MODE: 'atlas' | 'procedural' = 'atlas';
const PHOTO_VIEWPORT_FRACTION = 0.6;
const CAMERA_TRANSITION_MS = 700;
const PHOTO_HOVER_SETTLE_MS = 200;

export type VectorLayerName = 'roads' | 'waterways' | 'naturalWater' | 'places';
export type LineVectorLayerName = 'roads' | 'waterways';
export type LineVectorLayerMode = 'off' | 'labels' | 'labels-and-lines';
export type SceneWeather = 'sunny' | 'overcast';

export type PhotoMarkerPreviewState = {
  key: string;
  photos: PhotoRecord[];
  x: number;
  y: number;
  pinned: boolean;
};

export interface PhotoviewViewerOptions {
  initialChip?: LatLng;
  onTileGridEyesMove?: (camera: THREE.PerspectiveCamera) => void;
  onPhotoMarkerPreview?: (preview: PhotoMarkerPreviewState | null) => void;
  label_roads?: string[];
  labelRoads?: string[];
  label_waterways?: string[];
  labelWaterways?: string[];
}

type ViewerEvents = {
  cameraInterrupted: {};
  sceneChanged: {};
  locationChanged: {};
  autoRotateChanged: { enabled: boolean };
  cloudCoverageChanged: {
    targetPercent: number | null; measuredPercent: number | null; errorMessage: string | null;
  };
};

export class PhotoviewViewer extends THREE.EventDispatcher<ViewerEvents> {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly textureLoader: THREE.TextureLoader;

  readonly orbitControls: OrbitControls;
  readonly mapControls: MapControls;
  private _currentControls: OrbitControls | MapControls;

  private _tileGrid: TileGrid | null = null;

  readonly photosManager: PhotosManager;

  private highwaysGroup: THREE.Group | null = null;
  private watersGroup: THREE.Group | null = null;
  private naturalWatersGroup: THREE.Group | null = null;
  private placesGroup: PlacesGroup | null = null;
  private naturalWaterLabelsGroup: NaturalWaterLabelsGroup | null = null;
  private roadLabelsGroup: RoadLabelsGroup | null = null;
  private waterwayLabelsGroup: WaterwayLabelsGroup | null = null;
  private cloudSystem: CloudSystem | null = null;
  private atlasClouds: ReturnType<typeof createClouds> | null = null;
  private overcastClouds: OvercastClouds | null = null;
  private overcastRenderElapsed = 0;
  private cloudsEnabled = true;
  private hazeEnabled = true;
  private weather: SceneWeather = 'sunny';
  private haze: keyof typeof SCENE_WEATHER_CONFIG.haze = 'clear';
  private sunnyCoverage: number | null = null;
  private sunnyCloudGrey = 0;
  private sunnyCloudCover: number | null = null;
  private tileGridReady = false;
  private sky: Sky | null = null;

  private animationId = 0;
  private timer = new THREE.Timer();
  private vectorAbortController: AbortController | null = null;
  private resizeHandler: () => void;
  private isDisposed = false;
  private printActive = false;
  private texturesLoading = false;
  private vectorLoad: Promise<void> = Promise.resolve();
  private lineVectorLayerModes: Record<LineVectorLayerName, LineVectorLayerMode> = {
    roads: 'off',
    waterways: 'off',
  };
  private vectorLayerVisibility: Record<Exclude<VectorLayerName, LineVectorLayerName>, boolean> = {
    naturalWater: false,
    places: false,
  };
  private photoPointer: { id: number; x: number; y: number; dragged: boolean } | null = null;
  private photoHoverPointer: { x: number; y: number } | null = null;
  private photoHoverFrame = 0;
  private photoHoverTimer: number | null = null;
  private photoHoverSuppressed = false;
  private photoHoverSettleAt = 0;
  private cameraGestureActive = false;
  private markerInteractionEnabled = true;
  private markerPreview: PhotoMarkerPreviewState | null = null;
  private markerPreviewEntered = false;
  private photoSelectionRevision = 0;
  private currentTimeSunlight = false;
  private photoSunlight: PhotoRecord | null = null;
  private readonly cameraTransition = new CameraTransition();
  private cameraTransitionComplete: ((finished: boolean) => void) | null = null;
  private readonly cameraPointers = new Map<number, { x: number; y: number }>();
  private updatingControlsInFrame = false;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    private readonly mountEl: HTMLDivElement,
    private readonly options: PhotoviewViewerOptions = {},
  ) {
    super();
    const loadingManager = new THREE.LoadingManager();
    loadingManager.onStart = () => {
      this.texturesLoading = true;
    };
    loadingManager.onLoad = () => {
      this.texturesLoading = false;
    };
    this.textureLoader = new THREE.TextureLoader(loadingManager);

    this.scene = new THREE.Scene();
    SolarUniforms.weatherOvercast.value = 0;
    SolarUniforms.weatherTerrainDim.value = 0;
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(
      SolarUniforms.skyHaze.value, SCENE_WEATHER_CONFIG.haze.clear.density,
    );

    const aspect = mountEl.clientWidth / mountEl.clientHeight;
    this.camera = new THREE.PerspectiveCamera(53.1, aspect, 0.1, 150_000);
    this.setInitialCameraView();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(mountEl.clientWidth, mountEl.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.5;
    this.renderer.domElement.className = 'block h-full w-full';
    mountEl.appendChild(this.renderer.domElement);

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.target.set(0, 0, 0);
    this.orbitControls.enableDamping = true;
    this.orbitControls.enablePan = true;
    this.orbitControls.screenSpacePanning = false;
    this.orbitControls.update();
    this.orbitControls.enabled = true;

    this.mapControls = new MapControls(this.camera, this.renderer.domElement);
    this.mapControls.target.set(0, 0, 0);
    this.mapControls.enableDamping = true;
    this.mapControls.enablePan = true;
    this.mapControls.screenSpacePanning = false;
    this.mapControls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.mapControls.update();
    this.mapControls.enabled = false;

    this._currentControls = this.orbitControls;

    this.photosManager = new PhotosManager(
      this.textureLoader,
      this.scene,
      this.camera,
      (bounds) => this._tileGrid?.getMaximumGroundElevation(bounds) ?? null,
      (plane) => {
        const distance = this.camera.position.distanceTo(this._currentControls.target);
        const viewport = this.camera.getViewSize(distance, new THREE.Vector2());
        const { width, height } = plane.geometry.parameters;
        const scale = PHOTO_VIEWPORT_FRACTION * Math.min(viewport.x / width, viewport.y / height);
        plane.scale.setScalar(scale);
      },
      () => !this.printActive && !this.reducedMotion.matches,
    );
    this.photosManager.addEventListener('update', this.renderScene);
    this.photosManager.addEventListener('update', this.schedulePhotoHover);
    this.orbitControls.addEventListener('change', this.onMarkerCameraChange);
    this.mapControls.addEventListener('change', this.onMarkerCameraChange);
    this.orbitControls.addEventListener('start', this.onMarkerControlsStart);
    this.mapControls.addEventListener('start', this.onMarkerControlsStart);
    this.orbitControls.addEventListener('end', this.onMarkerControlsEnd);
    this.mapControls.addEventListener('end', this.onMarkerControlsEnd);
    this.renderer.domElement.addEventListener('pointerdown', this.onPhotoPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPhotoPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPhotoPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPhotoPointerCancel);
    this.renderer.domElement.addEventListener('pointerleave', this.onPhotoPointerLeave);
    this.renderer.domElement.addEventListener('wheel', this.onCameraWheel, { passive: true });

    // this.scene.add(new THREE.AxesHelper(20_000));

    const initialChip = options.initialChip ?? EXPLORE_LOCATIONS[0];
    this.setupTileGrid(initialChip);
    this.orbitControls.autoRotateSpeed = INITIAL_CAMERA_AUTO_ROTATE_SPEED;
    this.setAutoRotate(INITIAL_CAMERA_AUTO_ROTATE && !this.reducedMotion.matches);

    const onControlsEnd = () => {
      this._tileGrid?.onEyesMove(this.camera);
      this.options.onTileGridEyesMove?.(this.camera);
    };
    this.orbitControls.addEventListener('end', onControlsEnd);
    this.mapControls.addEventListener('end', onControlsEnd);

    this.resizeHandler = () => {
      if (this.printActive || this.isDisposed) return;
      const width = this.mountEl.clientWidth;
      const height = this.mountEl.clientHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.placesGroup?.updateViewport(width, height);
      this.naturalWaterLabelsGroup?.updateViewport(width, height);
      this.roadLabelsGroup?.updateViewport(width, height);
      this.waterwayLabelsGroup?.updateViewport(width, height);
      this.onMarkerCameraChange();
    };
    window.addEventListener('resize', this.resizeHandler);

    this.startAnimationLoop();
  }

  get tileGrid(): TileGrid | null {
    return this._tileGrid;
  }

  get currentControls(): OrbitControls | MapControls {
    return this._currentControls;
  }

  get autoRotate(): boolean {
    return this._currentControls.autoRotate;
  }

  private setAutoRotate(enabled: boolean): void {
    if (this._currentControls.autoRotate === enabled) return;
    this._currentControls.autoRotate = enabled;
    this.dispatchEvent({ type: 'autoRotateChanged', enabled });
  }

  toggleAutoRotate(): void {
    if (this.isDisposed || this.printActive) return;
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.cancelCameraTransition();
    this.setAutoRotate(!this.autoRotate);
  }

  updatePrintViewport(width: number, height: number) {
    this.placesGroup?.updateViewport(width, height);
    this.naturalWaterLabelsGroup?.updateViewport(width, height);
    this.roadLabelsGroup?.updateViewport(width, height);
    this.waterwayLabelsGroup?.updateViewport(width, height);
  }

  private get sceneTexturesReady(): boolean {
    let ready = true;
    this.scene.traverse((object) => {
      if (!(
        object instanceof THREE.Mesh ||
        object instanceof THREE.Sprite ||
        object instanceof THREE.Points ||
        object instanceof THREE.Line
      ))
        return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        const textures: unknown[] = Object.values(material);
        if (material instanceof THREE.ShaderMaterial) {
          textures.push(...Object.values(material.uniforms).map((uniform) => uniform.value));
        }
        if (textures.some((value) => value instanceof THREE.Texture && !value.source.data)) {
          ready = false;
        }
      }
    });
    return ready;
  }

  /** Freeze animation and interaction, then wait for the current scene's resources and LOD. */
  async prepareForPrint(signal: AbortSignal): Promise<() => void> {
    if (this.isDisposed) throw new Error('The viewer has been closed.');
    if (this.printActive) throw new Error('An image export is already running.');
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.photoSelectionRevision++;
    this.cancelCameraTransition();
    this.photosManager.finishAnimations();
    this.printActive = true;
    this.cameraGestureActive = false;
    this.clearPhotoHover();
    const orbitEnabled = this.orbitControls.enabled;
    const mapEnabled = this.mapControls.enabled;
    this.orbitControls.enabled = false;
    this.mapControls.enabled = false;
    const grid = this._tileGrid;
    grid?.onEyesMove(this.camera);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (grid) grid.printPaused = false;
      this.printActive = false;
      if (this.isDisposed) return;
      this.orbitControls.enabled = orbitEnabled;
      this.mapControls.enabled = mapEnabled;
      this.timer.reset();
      this.resizeHandler();
      if (this.currentTimeSunlight && !this.photoSunlight) this.applyBaseSunlight();
      else this.renderer.render(this.scene, this.camera);
    };
    try {
      const deadline = performance.now() + 60_000;
      let vectorsReady = false;
      void this.vectorLoad.then(() => {
        vectorsReady = true;
      });
      while (
        !grid?.readyForPrint ||
        !vectorsReady ||
        this.texturesLoading ||
        !this.sceneTexturesReady ||
        !this.photosManager.readyForPrint
      ) {
        signal.throwIfAborted();
        if (this.isDisposed || this._tileGrid !== grid) {
          throw new Error('The scene changed or closed during export.');
        }
        if (performance.now() > deadline) {
          throw new Error(
            'Scene loading timed out. Check failed terrain/imagery requests and retry.',
          );
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
      }
      signal.throwIfAborted();
      if (this.isDisposed || this._tileGrid !== grid) {
        throw new Error('The scene changed or closed during export.');
      }
      grid.printPaused = true;
      return release;
    } catch (error) {
      release();
      throw error;
    }
  }

  switchControls(mode: 'orbit' | 'map') {
    const targetControls = mode === 'orbit' ? this.orbitControls : this.mapControls;
    if (this._currentControls === targetControls) return;
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.cancelCameraTransition();

    this.cameraGestureActive = false;
    targetControls.target.copy(this._currentControls.target);
    targetControls.autoRotate = this._currentControls.autoRotate;
    targetControls.autoRotateSpeed = this._currentControls.autoRotateSpeed;
    this._currentControls.autoRotate = false;

    this._currentControls.enabled = false;
    targetControls.enabled = true;

    this._currentControls = targetControls;
    this._currentControls.update(0);
  }

  private setInitialCameraView() {
    this.camera.position.set(
      0,
      INITIAL_CAMERA_DISTANCE * Math.sin(INITIAL_CAMERA_ALTITUDE_RAD),
      INITIAL_CAMERA_DISTANCE * Math.cos(INITIAL_CAMERA_ALTITUDE_RAD),
    );
    this.camera.lookAt(0, 0, 0);
  }

  resetCameraView(animate = true) {
    if (this.isDisposed || this.printActive) return;
    this.setAutoRotate(false);
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.photoSelectionRevision++;
    const position = new THREE.Vector3(
      0,
      CAMERA_DISTANCE * Math.sin(CAMERA_ALTITUDE_RAD),
      CAMERA_DISTANCE * Math.cos(CAMERA_ALTITUDE_RAD),
    );
    this.moveCamera(position, new THREE.Vector3(), false, animate);
  }

  private notifyCameraMoved() {
    this._tileGrid?.onEyesMove(this.camera);
    this.options.onTileGridEyesMove?.(this.camera);
  }

  private cancelCameraTransition() {
    if (this.cameraTransition.cancel()) this.notifyCameraMoved();
    const complete = this.cameraTransitionComplete;
    this.cameraTransitionComplete = null;
    complete?.(false);
  }

  animateCameraTo(
    position: THREE.Vector3,
    target: THREE.Vector3,
    duration: number,
    signal: AbortSignal,
    interpolateDirection = false,
  ): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    if (this.isDisposed || this.printActive) {
      return Promise.reject(
        new Error('Camera navigation is unavailable while exporting or after closing the viewer.'),
      );
    }
    this.photoSelectionRevision++;
    return new Promise((resolve) => {
      const cancel = () => this.cancelCameraTransition();
      signal.addEventListener('abort', cancel, { once: true });
      this.moveCamera(
        position,
        target,
        true,
        true,
        duration,
        (finished) => {
          signal.removeEventListener('abort', cancel);
          resolve(finished);
        },
        interpolateDirection,
      );
    });
  }

  private moveCamera(
    position: THREE.Vector3,
    target: THREE.Vector3,
    translateOnly: boolean,
    animate = true,
    duration = CAMERA_TRANSITION_MS,
    onComplete?: (finished: boolean) => void,
    interpolateDirection = false,
  ) {
    this.cancelCameraTransition();
    const start = {
      position: this.camera.position.clone(),
      target: this._currentControls.target.clone(),
    };
    for (const controls of [this.orbitControls, this.mapControls]) {
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      try {
        controls.update(0);
      } finally {
        controls.enableDamping = damping;
      }
      controls.target.copy(start.target);
    }
    this.camera.position.copy(start.position);
    this.camera.lookAt(start.target);
    const now = performance.now();
    const changed =
      start.position.distanceToSquared(position) > 1e-12 ||
      start.target.distanceToSquared(target) > 1e-12;
    this.cameraTransitionComplete = onComplete ?? null;
    this.cameraTransition.start(
      start,
      { position, target },
      translateOnly,
      animate && changed && !this.reducedMotion.matches ? duration : 0,
      now,
      interpolateDirection,
    );
    this.updateCameraTransition(now);
    this._currentControls.update(0);
    this.renderScene();
  }

  private updateCameraTransition(now: number): boolean {
    const view = this.cameraTransition.update(this.reducedMotion.matches ? Infinity : now);
    if (!view) return false;
    this.onMarkerCameraChange();
    this.camera.position.copy(view.position);
    this.orbitControls.target.copy(view.target);
    this.mapControls.target.copy(view.target);
    this.camera.lookAt(view.target);
    if (view.finished) {
      this.notifyCameraMoved();
      const complete = this.cameraTransitionComplete;
      this.cameraTransitionComplete = null;
      complete?.(true);
    }
    return true;
  }

  setDaytime(timeStr: string) {
    this.photoSunlight = null;
    setSolarDaytime(timeStr);
    if (this._tileGrid) {
      const location = this._tileGrid.chip;
      this.sky?.lunarMesh.setDateTime(getDateForLocalTimeAtLatLng(location, timeStr), location);
    }
    this.syncSolarAppearance();
  }

  setCurrentTimeSunlight(enabled: boolean, instant = new Date()) {
    if (enabled && !this._tileGrid) throw new Error('Current sunlight requires a scene location.');
    this.currentTimeSunlight = enabled;
    if (!this.photoSunlight && !this.printActive) this.applyBaseSunlight(instant);
  }

  setPhotoSunlight(photo: PhotoRecord | null) {
    if (!photo) {
      this.photoSunlight = null;
      this.applyBaseSunlight();
      return;
    }
    const time = captureTime(photo);
    if (time === null) throw new Error('Photo sunlight requires a capture time with a timezone.');
    const date = new Date(time);
    const location = { lat: photo.lat, lng: photo.lng };
    setSolarDateTime(date, location);
    this.sky?.lunarMesh.setDateTime(date, location);
    this.photoSunlight = photo;
    this.syncSolarAppearance();
  }

  private applyBaseSunlight(instant = new Date()) {
    if (this.currentTimeSunlight) {
      if (!this._tileGrid) throw new Error('Current sunlight requires a scene location.');
      setSolarDateTime(instant, this._tileGrid.chip);
      this.sky?.lunarMesh.setDateTime(instant, this._tileGrid.chip);
    } else {
      setSolarDaytime(DEFAULT_DAYTIME);
      if (this._tileGrid) {
        const location = this._tileGrid.chip;
        const date = getDateForLocalTimeAtLatLng(location, DEFAULT_DAYTIME, instant);
        this.sky?.lunarMesh.setDateTime(date, location);
      }
    }
    this.syncSolarAppearance();
  }

  private syncSolarAppearance() {
    if (this.scene.fog instanceof THREE.FogExp2 || this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(SolarUniforms.skyHaze.value);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = this.hazeEnabled
          ? SCENE_WEATHER_CONFIG.haze[this.haze].density : 0;
      }
      if (this.weather === 'overcast') {
        const color = this.scene.fog.color;
        const luminance = (color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722) * 0.8;
        color.setRGB(luminance, luminance, luminance);
      }
    }
    this.sky?.setHaze(this.hazeEnabled ? SCENE_WEATHER_CONFIG.haze[this.haze].skyStrength : 0);
    this.sky?.solarMesh.updatePosition();
    this.renderScene();
  }

  async openGeoNode(geoNode: JourneyGeoNode): Promise<void> {
    this.dispatchEvent({ type: 'sceneChanged' });
    this.clearPhotoHover();
    const chip: LatLng = {
      lat: geoNode.representativeLat,
      lng: geoNode.representativeLng,
    };

    const tileGrid = this.setupTileGrid(chip);
    this.photosManager.openChip(geoNode, tileGrid.worldCenterLatlng);
    this.resetCameraView(false);
  }

  renderAtLatLng(
    latlng: LatLng,
    { preserveCamera = false }: { preserveCamera?: boolean } = {},
  ): void {
    this.dispatchEvent({ type: 'sceneChanged' });
    this.clearPhotoHover();
    this.photoSelectionRevision++;
    this.cancelCameraTransition();
    this.photosManager.closeChip();
    const autoRotate = this.autoRotate;
    const previousChip = this._tileGrid?.chip;
    const defaultLocation = EXPLORE_LOCATIONS[0];
    const returningToDefault =
      latlng.lat === defaultLocation.lat &&
      latlng.lng === defaultLocation.lng &&
      (previousChip?.lat !== latlng.lat || previousChip.lng !== latlng.lng);
    this.setupTileGrid(latlng);
    if (preserveCamera) {
      this.setAutoRotate(autoRotate);
      if (returningToDefault) {
        const target = this._currentControls.target;
        const direction = this.camera.position.clone().sub(target);
        if (direction.lengthSq() === 0)
          direction.set(0, 0, 1).applyQuaternion(this.camera.quaternion);
        this.camera.position.copy(target).add(direction.setLength(INITIAL_CAMERA_DISTANCE));
        this.onMarkerCameraChange();
        this.renderScene();
      }
      this.notifyCameraMoved();
      return;
    }
    this.camera.position.set(0, 15_000, 20_000);
    this.camera.lookAt(0, 0, 0);
    this.orbitControls.target.set(0, 0, 0);
    this.orbitControls.update();
    this.mapControls.target.set(0, 0, 0);
    this.mapControls.update();
  }

  closeGeoNode() {
    this.dispatchEvent({ type: 'sceneChanged' });
    this.clearPhotoHover();
    this.photoSelectionRevision++;
    this.cancelCameraTransition();
    this.photosManager.closeChip();
  }

  selectPhoto(
    photo: PhotoRecord,
    source: 'timeline' | 'marker' | 'photo-map' | 'tour' = 'timeline',
  ) {
    if (source === 'marker' && !this.markerInteractionEnabled) return;
    if (source !== 'tour') this.dispatchEvent({ type: 'cameraInterrupted' });
    this.dismissMarkerPreview();
    const revision = ++this.photoSelectionRevision;
    const showPhoto =
      source === 'marker' ||
      (source === 'timeline' && (photo.mediaType === 'video' || this.photosManager.photoRequested));
    const keepShownPhoto =
      source === 'timeline' &&
      this.photosManager.photoRequested &&
      this.photosManager.selectedPhoto?.id === photo.id;
    if (source === 'timeline') this.cancelCameraTransition();
    if (
      !keepShownPhoto &&
      (source !== 'marker' || this.photosManager.selectedPhoto?.id !== photo.id)
    ) {
      this.photosManager.selectMarker(photo);
    }
    if (showPhoto && this.photosManager.selectedPhoto?.id === photo.id) {
      void this.photosManager.showPhoto();
    }
    if (source === 'timeline' && this.photosManager.selectedPhoto?.id === photo.id) {
      const chip = this.photosManager.chip;
      if (!chip) return;
      void chip.ready
        .then(() => {
          if (
            this.isDisposed ||
            this.printActive ||
            this.photosManager.chip !== chip ||
            this.photoSelectionRevision !== revision ||
            this.photosManager.selectedPhoto?.id !== photo.id
          )
            return;
          const marker = chip.photos.find((item) => item.rec.id === photo.id)?.marker;
          if (marker) this.centerOffscreenMarker(marker);
        })
        .catch((error) => {
          console.error('Failed to center photo marker:', error);
        });
    }
  }

  private centerOffscreenMarker(marker: THREE.Sprite) {
    this.camera.updateWorldMatrix(true, false);
    marker.updateWorldMatrix(true, false);
    const markerPosition = marker.getWorldPosition(new THREE.Vector3());
    const scale = marker.getWorldScale(new THREE.Vector3());
    const projected = markerPosition.clone().project(this.camera);
    const offsetX = (0.5 - marker.center.x) * scale.x;
    const offsetY = (0.5 - marker.center.y) * scale.y;
    projected.x += offsetX * this.camera.projectionMatrix.elements[0];
    projected.y += offsetY * this.camera.projectionMatrix.elements[5];
    if (
      projected.x >= -1 &&
      projected.x <= 1 &&
      projected.y >= -1 &&
      projected.y <= 1 &&
      projected.z >= -1 &&
      projected.z <= 1
    )
      return;

    const cameraPosition = this.camera.position.clone();
    const target = this._currentControls.target.clone();
    const distance = cameraPosition.distanceTo(target);
    const markerCenter = markerPosition
      .add(
        new THREE.Vector3(1, 0, 0)
          .applyQuaternion(this.camera.quaternion)
          .multiplyScalar(offsetX * distance),
      )
      .add(
        new THREE.Vector3(0, 1, 0)
          .applyQuaternion(this.camera.quaternion)
          .multiplyScalar(offsetY * distance),
      );
    const translation = markerCenter.sub(target);

    this.moveCamera(cameraPosition.add(translation), target.add(translation), true);
  }

  focusPhoto() {
    this.focusSelectedPhoto();
  }

  private focusSelectedPhoto = () => {
    const plane = this.photosManager.selected?.original;
    if (this.isDisposed || this.printActive || !plane?.visible) return;
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.photoSelectionRevision++;
    const viewport = this.camera.getViewSize(1, new THREE.Vector2());
    const { width, height } = plane.geometry.parameters;
    const scaledWidth = width * plane.displayScale;
    const scaledHeight = height * plane.displayScale;
    // Keep north at screen top without placing Y-up controls exactly at their pole.
    const direction = new THREE.Vector3(0, 1, 0.00001).normalize();
    const distance =
      Math.max(scaledWidth / viewport.x, (scaledHeight * direction.y) / viewport.y) /
        PHOTO_VIEWPORT_FRACTION +
      (scaledHeight * direction.z) / 2;
    const target = plane.position.clone();
    const position = target.clone().addScaledVector(direction, distance);
    this.moveCamera(position, target, false);
  };

  private onPhotoPointerDown = (event: PointerEvent) => {
    if (!this.markerInteractionEnabled) {
      this.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.photoPointer = null;
      return;
    }
    if (event.button === 0 && this.isPreviewMarkerPointer(event)) {
      cancelAnimationFrame(this.photoHoverFrame);
      this.photoHoverFrame = 0;
      this.cancelPhotoHoverTimer();
    } else {
      this.clearPhotoHover();
    }
    this.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.printActive || !event.isPrimary || event.button !== 0) {
      this.photoPointer = null;
      return;
    }
    this.photoPointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
  };

  private onPhotoPointerMove = (event: PointerEvent) => {
    const cameraPointer = this.cameraPointers.get(event.pointerId);
    if (
      cameraPointer &&
      (event.buttons !== 0 || event.pointerType === 'touch') &&
      Math.hypot(event.clientX - cameraPointer.x, event.clientY - cameraPointer.y) > 5
    ) {
      this.dispatchEvent({ type: 'cameraInterrupted' });
      this.photoSelectionRevision++;
      this.cancelCameraTransition();
      this.cameraPointers.delete(event.pointerId);
    }
    if (!this.markerInteractionEnabled) return;
    this.rememberPhotoHoverPointer(event);
    const pointer = this.photoPointer;
    if (
      pointer?.id === event.pointerId &&
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5
    ) {
      pointer.dragged = true;
    }
    if (event.buttons !== 0) {
      if (!pointer || pointer.dragged) this.suppressTransientPhotoHover();
      return;
    }
    if (!event.isPrimary || event.pointerType === 'touch') return;
    this.schedulePhotoHover();
  };

  private onPhotoPointerUp = (event: PointerEvent) => {
    this.cameraPointers.delete(event.pointerId);
    const pointer = this.photoPointer;
    this.photoPointer = null;
    if (!this.markerInteractionEnabled) return;
    this.rememberPhotoHoverPointer(event);
    this.schedulePhotoHover();
    if (
      !pointer ||
      pointer.id !== event.pointerId ||
      pointer.dragged ||
      this.printActive ||
      this.isDisposed ||
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5
    )
      return;
    const mouse = this.photoPointerNdc(event.clientX, event.clientY);
    const group = this.photosManager.photoGroupAtPointer(mouse);
    if (group?.photos.length === 1) {
      this.selectPhoto(group.photos[0], 'marker');
      if (this.photoHoverEnabled) this.publishMarkerPreview(this.markerGroupPreview(group, false));
    } else if (group) {
      cancelAnimationFrame(this.photoHoverFrame);
      this.photoHoverFrame = 0;
      if (event.pointerType === 'touch') {
        this.cancelPhotoHoverTimer();
        this.publishMarkerPreview(this.markerGroupPreview(group, true));
      }
    } else if (!this.photosManager.photoContainsPointer(mouse)) {
      this.dispatchEvent({ type: 'cameraInterrupted' });
      this.dismissMarkerPreview();
      this.photosManager.hidePhoto();
    }
  };

  private onPhotoPointerCancel = (event: PointerEvent) => {
    this.cameraPointers.delete(event.pointerId);
    this.photoPointer = null;
    this.clearPhotoHover();
  };

  private onCameraWheel = () => {
    this.dispatchEvent({ type: 'cameraInterrupted' });
    this.onMarkerCameraChange();
    this.photoSelectionRevision++;
    this.cancelCameraTransition();
  };

  private photoPointerNdc(x: number, y: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      (-(y - rect.top) / rect.height) * 2 + 1,
    );
  }

  private rememberPhotoHoverPointer(event: PointerEvent) {
    if (!event.isPrimary || event.pointerType === 'touch') return;
    const mouse = this.photoPointerNdc(event.clientX, event.clientY);
    this.photoHoverPointer =
      Math.abs(mouse.x) <= 1 && Math.abs(mouse.y) <= 1
        ? { x: event.clientX, y: event.clientY }
        : null;
  }

  private get photoHoverEnabled(): boolean {
    return (
      this.markerInteractionEnabled &&
      !this.isDisposed &&
      !this.printActive &&
      !this.photoHoverSuppressed &&
      !this.cameraGestureActive
    );
  }

  private schedulePhotoHover = () => {
    if (
      !this.photoHoverEnabled ||
      this.markerPreview?.pinned ||
      this.markerPreviewEntered ||
      this.photoHoverFrame ||
      !this.photoHoverPointer
    )
      return;
    this.photoHoverFrame = requestAnimationFrame(() => {
      this.photoHoverFrame = 0;
      if (!this.photoHoverEnabled || this.markerPreview?.pinned || this.markerPreviewEntered)
        return;
      const pointer = this.photoHoverPointer;
      const mouse = pointer ? this.photoPointerNdc(pointer.x, pointer.y) : null;
      const group =
        mouse &&
        Math.abs(mouse.x) <= 1 &&
        Math.abs(mouse.y) <= 1 &&
        !this.photoPointer &&
        !this.printActive
          ? this.photosManager.photoGroupAtPointer(mouse)
          : null;
      this.photosManager.setHoveredPhotos(group?.photos ?? []);
      this.renderer.domElement.style.cursor = group ? 'pointer' : '';
      if (group && this.markerPreview?.key === group.key) {
        this.cancelPhotoHoverTimer();
        this.publishMarkerPreview(this.markerGroupPreview(group, false));
      } else {
        this.queueMarkerPreview(group);
      }
    });
  };

  private clearPhotoHover = () => {
    this.photoHoverPointer = null;
    this.suppressTransientPhotoHover();
    this.publishMarkerPreview(null);
  };

  private suppressTransientPhotoHover() {
    this.markerPreviewEntered = false;
    cancelAnimationFrame(this.photoHoverFrame);
    this.photoHoverFrame = 0;
    this.cancelPhotoHoverTimer();
    this.photosManager.setHoveredPhotos([]);
    this.renderer.domElement.style.cursor = '';
    if (!this.markerPreview?.pinned) this.publishMarkerPreview(null);
  }

  private markerGroupPreview(group: PhotoMarkerGroup, pinned: boolean): PhotoMarkerPreviewState {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      key: group.key,
      photos: group.photos,
      x: rect.left + ((group.x + 1) * rect.width) / 2,
      y: rect.top + ((1 - group.y) * rect.height) / 2,
      pinned,
    };
  }

  private publishMarkerPreview(preview: PhotoMarkerPreviewState | null) {
    const previous = this.markerPreview;
    if (
      previous?.key === preview?.key &&
      previous?.x === preview?.x &&
      previous?.y === preview?.y &&
      previous?.pinned === preview?.pinned
    )
      return;
    this.markerPreview = preview;
    this.options.onPhotoMarkerPreview?.(preview);
  }

  private cancelPhotoHoverTimer() {
    if (this.photoHoverTimer !== null) window.clearTimeout(this.photoHoverTimer);
    this.photoHoverTimer = null;
  }

  private queueMarkerPreview(group: PhotoMarkerGroup | null) {
    if (!this.photoHoverEnabled || this.markerPreview?.pinned) return;
    if (group) {
      this.cancelPhotoHoverTimer();
      this.publishMarkerPreview(this.markerGroupPreview(group, false));
      return;
    }
    if (!this.markerPreview) {
      this.cancelPhotoHoverTimer();
      return;
    }
    if (this.photoHoverTimer !== null) return;
    this.photoHoverTimer = window.setTimeout(() => {
      this.photoHoverTimer = null;
      if (!this.photoHoverEnabled || this.markerPreview?.pinned || this.markerPreviewEntered)
        return;
      this.publishMarkerPreview(null);
    }, 300);
  }

  private onPhotoPointerLeave = () => {
    this.photoHoverPointer = null;
    cancelAnimationFrame(this.photoHoverFrame);
    this.photoHoverFrame = 0;
    if (this.markerPreview?.pinned || this.markerPreviewEntered) return;
    this.photosManager.setHoveredPhotos([]);
    this.renderer.domElement.style.cursor = '';
    this.queueMarkerPreview(null);
  };

  private onMarkerCameraChange = () => {
    if (this.isDisposed) return;
    this.photoHoverSettleAt = performance.now() + PHOTO_HOVER_SETTLE_MS;
    this.photoHoverSuppressed = true;
    this.suppressTransientPhotoHover();
  };

  private onMarkerControlsStart = () => {
    this.cameraGestureActive = true;
  };

  private onMarkerControlsEnd = () => {
    this.cameraGestureActive = false;
    this.schedulePhotoHover();
  };

  enterMarkerPreview = () => {
    if (!this.photoHoverEnabled && !this.markerPreview?.pinned) return;
    this.markerPreviewEntered = true;
    this.cancelPhotoHoverTimer();
    cancelAnimationFrame(this.photoHoverFrame);
    this.photoHoverFrame = 0;
  };

  leaveMarkerPreview = () => {
    this.markerPreviewEntered = false;
    if (!this.markerPreview?.pinned) this.queueMarkerPreview(null);
  };

  private isPreviewMarkerPointer(event: PointerEvent): boolean {
    const preview = this.markerPreview;
    return (
      event.isPrimary &&
      event.pointerType !== 'touch' &&
      event.target === this.renderer.domElement &&
      !!preview &&
      preview.photos.length > 1 &&
      this.photosManager.photoGroupAtPointer(this.photoPointerNdc(event.clientX, event.clientY))
        ?.key === preview.key
    );
  }

  dismissMarkerPreview = (event?: PointerEvent) => {
    if (event && this.isPreviewMarkerPointer(event)) return;
    this.markerPreviewEntered = false;
    this.cancelPhotoHoverTimer();
    this.publishMarkerPreview(null);
    this.photosManager.setHoveredPhotos([]);
  };

  setMarkerInteractionEnabled(enabled: boolean): void {
    if (this.isDisposed || this.markerInteractionEnabled === enabled) return;
    this.markerInteractionEnabled = enabled;
    if (!enabled) {
      this.photoPointer = null;
      this.clearPhotoHover();
    }
  }

  setCloudsEnabled(enabled: boolean): void {
    if (this.isDisposed) return;
    this.cloudsEnabled = enabled;
    if (!enabled) {
      this.removeClouds();
    } else if (this.tileGridReady && !this.cloudSystem && !this.atlasClouds && !this.overcastClouds) {
      this.addClouds();
    }
    this.renderScene();
  }

  setHazeEnabled(enabled: boolean): void {
    if (this.isDisposed || this.hazeEnabled === enabled) return;
    this.hazeEnabled = enabled;
    this.syncSolarAppearance();
  }

  setWeather(weather: SceneWeather, cloudCoverPercent?: number, weatherCode?: number): void {
    const coverage = weather === 'sunny' ? cloudCoverPercent ?? null : null;
    const appearance = coverage === null ? null : cloudyAppearance(coverage);
    const haze = weatherCode === 45 || weatherCode === 48
      ? 'fog' : weather === 'overcast' ? 'overcast' : 'clear';
    const cloudsChanged = this.weather !== weather || this.sunnyCloudCover !== coverage;
    if (this.isDisposed || (!cloudsChanged && this.haze === haze)) return;
    this.weather = weather;
    this.haze = haze;
    this.sunnyCloudCover = coverage;
    this.sunnyCoverage = appearance?.coverage ?? null;
    this.sunnyCloudGrey = appearance?.cloudGrey ?? 0;
    SolarUniforms.weatherOvercast.value = weather === 'overcast' ? 1 : 0;
    SolarUniforms.weatherTerrainDim.value = appearance?.terrainDim ?? 0;
    this.sky?.setOvercast(weather === 'overcast');
    if (cloudsChanged) {
      this.removeClouds();
      if (this.cloudsEnabled && this.tileGridReady) this.addClouds();
    }
    this.syncSolarAppearance();
  }

  setVectorLayerVisible(layer: VectorLayerName, visible: boolean): void {
    if (layer === 'roads' || layer === 'waterways') {
      this.setLineVectorLayerMode(layer, visible ? 'labels-and-lines' : 'off');
      return;
    }
    if (this.vectorLayerVisibility[layer] === visible) return;
    this.vectorLayerVisibility[layer] = visible;

    switch (layer) {
      case 'naturalWater':
        if (this.naturalWatersGroup) this.naturalWatersGroup.visible = visible;
        if (this.naturalWaterLabelsGroup) this.naturalWaterLabelsGroup.visible = visible;
        break;
      case 'places':
        if (this.placesGroup) this.placesGroup.visible = visible;
        break;
    }
    this.renderScene();
  }

  setLineVectorLayerMode(layer: LineVectorLayerName, mode: LineVectorLayerMode): void {
    if (this.lineVectorLayerModes[layer] === mode) return;
    this.lineVectorLayerModes[layer] = mode;
    const lines = layer === 'roads' ? this.highwaysGroup : this.watersGroup;
    const labels = layer === 'roads' ? this.roadLabelsGroup : this.waterwayLabelsGroup;
    if (lines) lines.visible = mode === 'labels-and-lines';
    if (labels) labels.visible = mode !== 'off';
    this.renderScene();
  }

  /**
   * Add the configured cloud renderer, using the current terrain dimensions.
   */
  addClouds(options: CloudSystemOptions = {}): CloudSystem | THREE.Group | OvercastClouds | null {
    this.removeClouds();

    if (this.weather === 'overcast') {
      if (!this.sky || !this.tileGridReady)
        throw new Error('Overcast clouds require a ready sky.');
      this.overcastClouds = new OvercastClouds(this.sky.geometry.parameters.radius);
      this.sky.add(this.overcastClouds);
      return this.overcastClouds;
    }

    if (CLOUD_MODE === 'atlas') {
      if (!this._tileGrid || !this.tileGridReady)
        throw new Error('Atlas clouds require ready terrain bounds.');
      if (!this.sky) throw new Error('Cloud coverage requires a ready sky.');
      if (this._tileGrid.demMedianElevation === null) {
        const errorMessage = 'Terrain median elevation is unavailable; cannot place cloud sprites.';
        console.error(errorMessage);
        this.dispatchEvent({
          type: 'cloudCoverageChanged', targetPercent: null, measuredPercent: null, errorMessage,
        });
        return null;
      }
      const cloudOptions = terrainCloudOptions(
        this._tileGrid.getTerrainBounds(),
        this.sky.geometry.parameters.radius * this.sky.scale.x,
        this._tileGrid.demMedianElevation,
        this.sunnyCoverage,
        this.sunnyCloudGrey,
      );
      cloudOptions.onCoverageMeasured = (target, measured) => {
        this.dispatchEvent({
          type: 'cloudCoverageChanged', targetPercent: target, measuredPercent: measured,
          errorMessage: null,
        });
      };
      cloudOptions.onCoverageError = (error) => {
        this.dispatchEvent({
          type: 'cloudCoverageChanged', targetPercent: null, measuredPercent: null,
          errorMessage: error instanceof Error ? error.message : 'Could not load cloud sprites.',
        });
      };
      this.atlasClouds = createClouds(
        this.scene,
        this.renderScene,
        cloudOptions,
        this.textureLoader,
      );
      return this.atlasClouds.group;
    }

    const worldSize = this._tileGrid?.loadedWorldSizeMeters ?? 25_000;
    CloudShadowUniforms.cloudWorldSize.value = worldSize * 1.8;
    const system = new CloudSystem({
      sizeMeters: worldSize,
      demAtlas: this._tileGrid?.demAtlas,
      worldCenterLatlng: this._tileGrid?.worldCenterLatlng,
      ...options,
    });

    this.cloudSystem = system;
    CloudShadowUniforms.cloudShadowDarkness.value = 0.58;
    this.scene.add(system);
    return system;
  }

  /**
   * Remove and dispose the current cloud system.
   */
  removeClouds(): void {
    this.dispatchEvent({
      type: 'cloudCoverageChanged', targetPercent: null, measuredPercent: null, errorMessage: null,
    });
    this.overcastClouds?.dispose();
    this.overcastClouds = null;
    this.overcastRenderElapsed = 0;
    this.atlasClouds?.dispose();
    this.atlasClouds = null;
    if (this.cloudSystem) {
      this.scene.remove(this.cloudSystem);
      this.cloudSystem.dispose();
      this.cloudSystem = null;
    }
    CloudShadowUniforms.cloudShadowDarkness.value = 0.0;
  }

  get clouds(): CloudSystem | THREE.Group | OvercastClouds | null {
    return this.overcastClouds ?? this.cloudSystem ?? this.atlasClouds?.group ?? null;
  }

  readLatLng = (mouse: THREE.Vector2): LatLng | null => {
    if (!this.camera || !this._tileGrid) {
      return null;
    }

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);

    const terrainMeshes: THREE.Mesh<TileGeometry>[] = [];
    this._tileGrid.traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry instanceof TileGeometry) {
        terrainMeshes.push(object);
      }
    });

    // Debug box helpers can produce NaN intersections when their height is zero.
    const hit = raycaster
      .intersectObjects(terrainMeshes, false)
      .find(
        ({ distance, point }) =>
          Number.isFinite(distance) &&
          Number.isFinite(point.x) &&
          Number.isFinite(point.y) &&
          Number.isFinite(point.z),
      );
    if (!hit) {
      return null;
    }

    const center = this._tileGrid.worldCenterLatlng;
    return metersOffsetToLatLng(hit.point.x, hit.point.z, center.lat, center.lng);
  };

  private setupTileGrid(chip: LatLng): TileGrid {
    this.setAutoRotate(false);
    this.cleanupVectors();
    this.tileGridReady = false;
    this.removeClouds();

    const previousTileGrid = this._tileGrid;
    const tileGrid = new TileGrid(this.textureLoader, { chip });

    this.scene.add(tileGrid);
    if (previousTileGrid) {
      disposeGridTile(previousTileGrid);
    }
    this._tileGrid = tileGrid;
    if (this.currentTimeSunlight && !this.photoSunlight) this.applyBaseSunlight();
    tileGrid.addEventListener('terrainChanged', () => {
      if (this.isDisposed || this._tileGrid !== tileGrid) return;
      this.photosManager.updateGroundPlacement();
      this.renderScene();
    });
    tileGrid.addEventListener('terrainBoundsChanged', () => {
      if (this.isDisposed || this._tileGrid !== tileGrid || !this.tileGridReady || !this.sky)
        return;
      const scale = tileGrid.getSkyRadius(this.sky.position) / this.sky.geometry.parameters.radius;
      this.sky.scale.setScalar(Math.max(this.sky.scale.x, scale));
      if (this.atlasClouds) this.addClouds();
    });
    tileGrid.onReady = () => {
      if (this.isDisposed || this._tileGrid !== tileGrid) return;
      this.tileGridReady = true;
      this.removeSky();
      const center = tileGrid.box.getCenter(new THREE.Vector3());
      const sky = new Sky({
        DAYTIME: DEFAULT_DAYTIME,
        r: Math.max(SCENE_WEATHER_CONFIG.skyRadius, tileGrid.getSkyRadius(center)),
      });
      this.sky = sky;
      sky.setOvercast(this.weather === 'overcast');
      this.scene.add(sky);
      sky.position.copy(center);

      if (this.photoSunlight) this.setPhotoSunlight(this.photoSunlight);
      else this.applyBaseSunlight();
      this.setCloudsEnabled(this.cloudsEnabled);
    };

    this.vectorLoad = this.fetchVectors(tileGrid);

    this.dispatchEvent({ type: 'locationChanged' });
    return tileGrid;
  }

  private cleanupVectors() {
    if (this.highwaysGroup) {
      this.scene.remove(this.highwaysGroup);
      disposeHighwaysGroup(this.highwaysGroup);
      this.highwaysGroup = null;
    }

    if (this.watersGroup) {
      this.scene.remove(this.watersGroup);
      disposeWatersGroup(this.watersGroup);
      this.watersGroup = null;
    }

    if (this.naturalWatersGroup) {
      this.scene.remove(this.naturalWatersGroup);
      disposeNaturalWatersGroup(this.naturalWatersGroup);
      this.naturalWatersGroup = null;
    }

    if (this.placesGroup) {
      this.scene.remove(this.placesGroup);
      disposePlacesGroup(this.placesGroup);
      this.placesGroup = null;
    }

    if (this.naturalWaterLabelsGroup) {
      this.scene.remove(this.naturalWaterLabelsGroup);
      disposeNaturalWaterLabelsGroup(this.naturalWaterLabelsGroup);
      this.naturalWaterLabelsGroup = null;
    }

    if (this.roadLabelsGroup) {
      this.scene.remove(this.roadLabelsGroup);
      disposeRoadLabelsGroup(this.roadLabelsGroup);
      this.roadLabelsGroup = null;
    }

    if (this.waterwayLabelsGroup) {
      this.scene.remove(this.waterwayLabelsGroup);
      disposeWaterwayLabelsGroup(this.waterwayLabelsGroup);
      this.waterwayLabelsGroup = null;
    }
  }

  private removeSky() {
    if (this.sky) {
      this.scene.remove(this.sky);
      this.sky.dispose();
      this.sky = null;
    }
  }

  private async fetchVectors(tileGrid: TileGrid) {
    if (this.vectorAbortController) {
      this.vectorAbortController.abort();
    }
    const abortController = new AbortController();
    this.vectorAbortController = abortController;
    const { signal } = abortController;

    const { west, south, east, north } = tileGrid.bbox;
    const highwaysUrl = `${BASE_URL}/vector/highways?bbox=${west},${south},${east},${north}`;
    const watersUrl = `${BASE_URL}/vector/waters?bbox=${west},${south},${east},${north}`;
    const naturalWaterUrl = `${BASE_URL}/vector/natural_water?bbox=${west},${south},${east},${north}`;
    const placesUrl = `${BASE_URL}/vector/places?bbox=${west},${south},${east},${north}`;

    try {
      const [highwaysRes, watersRes, naturalWaterRes, placesRes] = await Promise.all([
        fetch(highwaysUrl, { signal }),
        fetch(watersUrl, { signal }),
        fetch(naturalWaterUrl, { signal }),
        fetch(placesUrl, { signal }),
      ]);

      if (signal.aborted || this.isDisposed) return;

      let highwaysData: GeoJSON.FeatureCollection | null = null;
      if (highwaysRes.ok) {
        highwaysData = await highwaysRes.json();
        if (!signal.aborted && !this.isDisposed && this._tileGrid === tileGrid) {
          if (this.highwaysGroup) {
            this.scene.remove(this.highwaysGroup);
            disposeHighwaysGroup(this.highwaysGroup);
          }

          this.highwaysGroup = buildHighwaysGroup(
            highwaysData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            -0.0,
          );
          this.highwaysGroup.visible = this.lineVectorLayerModes.roads === 'labels-and-lines';

          this.scene.add(this.highwaysGroup);

          if (this.roadLabelsGroup) {
            this.scene.remove(this.roadLabelsGroup);
            disposeRoadLabelsGroup(this.roadLabelsGroup);
          }
          this.roadLabelsGroup = buildRoadLabelsGroup(
            highwaysData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            7.5,
            { value: new THREE.Vector2(this.mountEl.clientWidth, this.mountEl.clientHeight) },
            {
              label_roads: this.options.label_roads ?? this.options.labelRoads,
            },
          );
          this.roadLabelsGroup.visible = this.lineVectorLayerModes.roads !== 'off';
          this.scene.add(this.roadLabelsGroup);
        }
      }

      let naturalWatersData: GeoJSON.FeatureCollection | null = null;

      if (naturalWaterRes.ok) {
        naturalWatersData = await naturalWaterRes.json();
      }

      let watersData: GeoJSON.FeatureCollection | null = null;
      if (watersRes.ok) {
        watersData = await watersRes.json();

        if (!signal.aborted && !this.isDisposed && this._tileGrid === tileGrid) {
          if (this.watersGroup) {
            this.scene.remove(this.watersGroup);
            disposeWatersGroup(this.watersGroup);
          }

          this.watersGroup = buildWatersGroup(
            watersData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            tileGrid.satelliteAtlas,
            1.0,
            naturalWatersData,
          );
          this.watersGroup.visible = this.lineVectorLayerModes.waterways === 'labels-and-lines';

          this.scene.add(this.watersGroup);

          if (this.waterwayLabelsGroup) {
            this.scene.remove(this.waterwayLabelsGroup);
            disposeWaterwayLabelsGroup(this.waterwayLabelsGroup);
          }

          this.waterwayLabelsGroup = buildWaterwayLabelsGroup(
            watersData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            0.8,
            { value: new THREE.Vector2(this.mountEl.clientWidth, this.mountEl.clientHeight) },
            {
              label_waterways: this.options.label_waterways ?? this.options.labelWaterways,
            },
          );
          this.waterwayLabelsGroup.visible = this.lineVectorLayerModes.waterways !== 'off';
          this.scene.add(this.waterwayLabelsGroup);
        }
      }

      if (naturalWaterRes.ok) {
        if (!signal.aborted && !this.isDisposed && this._tileGrid === tileGrid) {
          if (this.naturalWatersGroup) {
            this.scene.remove(this.naturalWatersGroup);
            disposeNaturalWatersGroup(this.naturalWatersGroup);
          }
          this.naturalWatersGroup = buildNaturalWatersGroup(
            naturalWatersData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            tileGrid.satelliteAtlas,
            3.0,
          );
          this.naturalWatersGroup.visible = this.vectorLayerVisibility.naturalWater;
          this.scene.add(this.naturalWatersGroup);

          if (this.naturalWaterLabelsGroup) {
            this.scene.remove(this.naturalWaterLabelsGroup);
            disposeNaturalWaterLabelsGroup(this.naturalWaterLabelsGroup);
          }
          this.naturalWaterLabelsGroup = buildNaturalWaterLabelsGroup(
            naturalWatersData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            0.5,
            { value: new THREE.Vector2(this.mountEl.clientWidth, this.mountEl.clientHeight) },
          );
          this.naturalWaterLabelsGroup.visible = this.vectorLayerVisibility.naturalWater;
          this.scene.add(this.naturalWaterLabelsGroup);
        }
      }

      if (placesRes.ok) {
        const placesData: GeoJSON.FeatureCollection = await placesRes.json();
        if (!signal.aborted && !this.isDisposed && this._tileGrid === tileGrid) {
          if (this.placesGroup) {
            this.scene.remove(this.placesGroup);
            disposePlacesGroup(this.placesGroup);
          }
          this.placesGroup = buildPlacesGroup(
            placesData,
            tileGrid.worldCenterLatlng,
            tileGrid.demAtlas,
            0.5,
            { value: new THREE.Vector2(this.mountEl.clientWidth, this.mountEl.clientHeight) },
          );
          this.placesGroup.visible = this.vectorLayerVisibility.places;
          this.scene.add(this.placesGroup);
        }
      }

      if (
        !signal.aborted &&
        !this.isDisposed &&
        this._tileGrid === tileGrid &&
        tileGrid.bwOSMMaskAtlas
      ) {
        tileGrid.bwOSMMaskAtlas.clear();

        if (naturalWatersData) {
          tileGrid.bwOSMMaskAtlas.drawPolygons(naturalWatersData);
        }

        if (watersData) {
          tileGrid.bwOSMMaskAtlas.drawLines(watersData, {
            propertyKey: 'waterway',
            widthTable: WATERWAY_WIDTHS_METERS,
            widthScale: DEFAULT_WATERWAY_WIDTH_SCALE,
          });
        }

        if (highwaysData) {
          tileGrid.bwOSMMaskAtlas.drawLines(highwaysData, {
            propertyKey: 'highway',
            widthTable: HIGHWAY_WIDTHS_METERS,
            widthScale: DEFAULT_HIGHWAY_WIDTH_SCALE,
          });
        }

        tileGrid.bwOSMMaskAtlas.flush(this.renderer);
      }
    } catch (error: any) {
      if (error?.name === 'AbortError' || signal.aborted) {
        return;
      }
      console.error('Failed to fetch vectors:', error);
    } finally {
      if (!signal.aborted && this._tileGrid === tileGrid) {
        this.renderScene();
      }
    }
  }

  private renderScene = () => {
    if (this.printActive || this.isDisposed) return;
    this.renderer.render(this.scene, this.camera);
  };

  private onControlsChange = () => {
    if (!this.updatingControlsInFrame) this.renderScene();
  };

  private startAnimationLoop() {
    const animate = () => {
      if (this.isDisposed) return;
      this.animationId = requestAnimationFrame(animate);
      if (this.printActive) return;

      const deltaTime = this.timer.getDelta();
      updateWatersAnimation(this.watersGroup, deltaTime);
      updateNaturalWatersAnimation(this.naturalWatersGroup, deltaTime);

      if (this.cloudSystem) {
        this.cloudSystem.update(deltaTime);
      }
      let overcastChanged = false;
      if (this.overcastClouds && !this.reducedMotion.matches) {
        this.overcastClouds.update(deltaTime);
        this.overcastRenderElapsed += deltaTime;
        if (this.overcastRenderElapsed >= 1 / 30) {
          this.overcastRenderElapsed %= 1 / 30;
          overcastChanged = true;
        }
      }

      const now = performance.now();
      const cameraChanged = this.updateCameraTransition(now);
      const photoChanged = this.photosManager.updateAnimations(now);
      this.updatingControlsInFrame = true;
      let controlsChanged: boolean;
      try {
        controlsChanged = this._currentControls.update(deltaTime);
      } finally {
        this.updatingControlsInFrame = false;
      }
      if (
        this.photoHoverSuppressed &&
        !this.cameraGestureActive &&
        now >= this.photoHoverSettleAt
      ) {
        this.photoHoverSuppressed = false;
        this.schedulePhotoHover();
      }
      // VideoTexture updates independently of camera and control changes.
      if (
        cameraChanged || photoChanged || controlsChanged || this.photosManager.videoPlaying ||
        overcastChanged
      )
        this.renderScene();
      this.timer.update();
    };

    this.mapControls.addEventListener('change', this.onControlsChange);
    this.orbitControls.addEventListener('change', this.onControlsChange);
    animate();
  }

  dispose() {
    this.dispatchEvent({ type: 'sceneChanged' });
    this.cancelCameraTransition();
    this.isDisposed = true;
    this.clearPhotoHover();
    cancelAnimationFrame(this.animationId);

    if (this.vectorAbortController) {
      this.vectorAbortController.abort();
    }

    window.removeEventListener('resize', this.resizeHandler);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPhotoPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPhotoPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onPhotoPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPhotoPointerCancel);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPhotoPointerLeave);
    this.renderer.domElement.removeEventListener('wheel', this.onCameraWheel);
    this.photosManager.closeChip();
    this.photosManager.removeEventListener('update', this.renderScene);
    this.photosManager.removeEventListener('update', this.schedulePhotoHover);

    this.orbitControls.dispose();
    this.mapControls.dispose();
    this.orbitControls.removeEventListener('change', this.onControlsChange);
    this.mapControls.removeEventListener('change', this.onControlsChange);
    this.orbitControls.removeEventListener('change', this.onMarkerCameraChange);
    this.mapControls.removeEventListener('change', this.onMarkerCameraChange);
    this.orbitControls.removeEventListener('start', this.onMarkerControlsStart);
    this.mapControls.removeEventListener('start', this.onMarkerControlsStart);
    this.orbitControls.removeEventListener('end', this.onMarkerControlsEnd);
    this.mapControls.removeEventListener('end', this.onMarkerControlsEnd);

    if (this._tileGrid) {
      disposeGridTile(this._tileGrid);
      this._tileGrid = null;
    }

    this.removeSky();
    this.removeClouds();
    this.cleanupVectors();

    this.renderer.dispose();
    if (this.mountEl.contains(this.renderer.domElement)) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}

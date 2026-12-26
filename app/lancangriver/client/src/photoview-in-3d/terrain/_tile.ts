import * as THREE from 'three';

import { BASE_URL } from '@/calc/constants.js';

import '@/styles.css';

import {
  tileMetersAtLatitude,
  tileXYToLatLng,
  latLngToTileXY,
  fetchTileAltitude,
} from '../_fns';
import { __glsl_chunks_common__, __glsl_chunks_cbs__ } from '../_glsl';
import {
  loadProcessedDem,
  createDemDataTexture,
  computeDemNormals,
  createDemNormalTexture,
} from './_demDecode';
import { DemAtlas } from './_demAtlas';
import { SatelliteAtlas } from './_satelliteAtlas';
import { BwOSMMaskAtlas } from './osm-mask/_bwOSMMaskAtlas';
import { SolarUniforms } from '../environment/_solar.js';
import { CloudShadowUniforms } from '../environment/_cloud.js';
import {
  TERRAIN_SEGMENTS,
  stitchTerrainEdges,
  type SeamDiagnostics,
  type SeamTile,
} from './_terrainSeams';

type TileEvents = THREE.Object3DEventMap & {
  terrianReady: {};
  terrainChanged: {};
  terrainBoundsChanged: {};
};

const MAX_ZOOM = 20;
const TILE_SKIRT_METERS = 10;
const SKY_RADIUS_MARGIN = 1.01; // Allow for the faceted sphere surface.

export const TILE_ZOOM = 15;
export const THUMB_ELEVATION_ZOOM = 11;
export const DEM_CLAMP_THRESHOLD_METERS = 1500;
const ZOOM_DISTANCE_SCALE_METERS = 84_000_000;

const distToZoomLevel = (dist: number) => {
  const raw = Math.floor(Math.log2(ZOOM_DISTANCE_SCALE_METERS / dist));
  if (Number.isNaN(raw)) return 0;
  const zoom = Math.max(0, Math.min(raw, MAX_ZOOM));
  return zoom;
};

export class TileGeometry extends THREE.BufferGeometry {
  readonly skirtTopIndices: number[] = [];

  constructor(size: number, segments = TERRAIN_SEGMENTS, skirt = TILE_SKIRT_METERS) {
    super();

    const segmentCount = Math.max(1, Math.floor(segments));
    const halfSize = size / 2;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const addVertex = (x: number, y: number, z: number, u: number, v: number) => {
      positions.push(x, y, z);
      uvs.push(u, v);
    };

    for (let row = 0; row <= segmentCount; row += 1) {
      const z = -halfSize + (row / segmentCount) * size;

      for (let col = 0; col <= segmentCount; col += 1) {
        const x = -halfSize + (col / segmentCount) * size;
        const u = col / segmentCount;
        const v = 1.0 - row / segmentCount;

        addVertex(x, 0, z, u, v);
      }
    }

    for (let row = 0; row < segmentCount; row += 1) {
      for (let col = 0; col < segmentCount; col += 1) {
        const a = row * (segmentCount + 1) + col;
        const b = a + 1;
        const c = a + segmentCount + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    if (skirt > 0) {
      const rowStride = segmentCount + 1;
      const gridIndex = (row: number, col: number) => row * rowStride + col;

      // Closed perimeter loop ordered so skirt walls face outward (N → W → S → E).
      const perimeter: number[] = [];
      for (let col = segmentCount; col > 0; col -= 1) perimeter.push(gridIndex(0, col));
      for (let row = 0; row < segmentCount; row += 1) perimeter.push(gridIndex(row, 0));
      for (let col = 0; col < segmentCount; col += 1) perimeter.push(gridIndex(segmentCount, col));
      for (let row = segmentCount; row > 0; row -= 1) perimeter.push(gridIndex(row, segmentCount));

      const skirtStart = positions.length / 3;
      this.skirtTopIndices.push(...perimeter);
      for (const topIndex of perimeter) {
        addVertex(
          positions[topIndex * 3],
          -skirt,
          positions[topIndex * 3 + 2],
          uvs[topIndex * 2],
          uvs[topIndex * 2 + 1],
        );
      }

      for (let i = 0; i < perimeter.length; i += 1) {
        const next = (i + 1) % perimeter.length;
        const t0 = perimeter[i];
        const t1 = perimeter[next];
        const s0 = skirtStart + i;
        const s1 = skirtStart + next;
        indices.push(t0, s0, t1, t1, s0, s1);
      }
    }

    this.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    this.setAttribute(
      'seamHeight',
      new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2),
    );
    this.setIndex(indices);
    this.computeVertexNormals();
    this.computeBoundingSphere();
  }
}

class TileSegment extends THREE.Mesh<TileGeometry, THREE.ShaderMaterial> {
  readonly worldPosition: THREE.Vector3;
  readonly satelliteTexture: THREE.Texture;
  /** True once the satellite image has loaded or failed; either way it no longer blocks LOD swaps. */
  satelliteSettled = false;

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly zoom: number,
    readonly x: number,
    readonly y: number,
    readonly worldCenterLatlng: LatLng,
    chip: LatLng,
    demMedian: number,
    demMin: number,
    demAvg: number,
    sizeMeters: number,
    demTextureUniform: { value: THREE.Texture },
    demNormalTextureUniform: { value: THREE.Texture },
    demUvOffset: THREE.Vector2,
    demUvScale: THREE.Vector2,
    onSatelliteSettled: () => void,
    readonly satelliteAtlas?: SatelliteAtlas,
    readonly bwOSMMaskAtlas?: BwOSMMaskAtlas,
  ) {
    const center = latLngToTileXY(worldCenterLatlng.lat, worldCenterLatlng.lng, zoom);
    const offset = {
      x: (x + 0.5 - center.x) * sizeMeters,
      z: (y + 0.5 - center.y) * sizeMeters,
    };

    // Loader callbacks are async, so `segment` is assigned (after super) before they run.
    let segment: TileSegment | undefined;

    const settle = (loaded: boolean) => {
      if (!segment) return;
      material.uniforms.hasSatellite.value = loaded ? 1 : 0;
      segment.satelliteSettled = true;
      onSatelliteSettled();
    };

    const satelliteUrl = `${BASE_URL}/raster/satellite/${zoom}/${x}/${y}.jpeg`;
    const satelliteTexture = textureLoader.load(
      satelliteUrl,
      () => {
        settle(true);
        if (this.zoom === 14 && satelliteAtlas) {
          const source = satelliteTexture.image as CanvasImageSource | undefined;
          if (source) {
            const sample = SatelliteAtlas.sampleImageToTile(source, satelliteAtlas.tilePixelSize);
            satelliteAtlas.updateTile(x, y, sample);
          }
        }
      },
      undefined,
      (error) => {
        console.error(`Failed to load satellite tile ${zoom}/${x}/${y}`, error);
        settle(false);
      },
    );
    satelliteTexture.colorSpace = THREE.NoColorSpace;
    satelliteTexture.minFilter = THREE.LinearFilter;
    satelliteTexture.magFilter = THREE.LinearFilter;

    const atlasUvOffset = new THREE.Vector2(0, 0);
    const atlasUvScale = new THREE.Vector2(0, 0);

    if (bwOSMMaskAtlas) {
      const scale = 2 ** (zoom - bwOSMMaskAtlas.zoom);
      atlasUvScale.set(1 / (bwOSMMaskAtlas.cols * scale), 1 / (bwOSMMaskAtlas.rows * scale));
      atlasUvOffset.set(
        (x / scale - bwOSMMaskAtlas.minTileX) / bwOSMMaskAtlas.cols,
        1.0 - ((y + 1) / scale - bwOSMMaskAtlas.minTileY) / bwOSMMaskAtlas.rows,
      );
    }

    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
        ...SolarUniforms,
        ...CloudShadowUniforms,
        satelliteTexture: { value: satelliteTexture },
        hasSatellite: { value: 0 },
        idColor: { value: new THREE.Color(Math.floor(Math.random() * 0xffffff)) },
        demTexture: demTextureUniform,
        demNormalTexture: demNormalTextureUniform,
        seamsEnabled: { value: 1 },
        demUvOffset: { value: demUvOffset },
        demUvScale: { value: demUvScale },
        demAvg: { value: demAvg },
        demMedian: { value: demMedian },
        // bwOSMMaskAtlas: bwOSMMaskAtlas ? bwOSMMaskAtlas.textureUniform : { value: null },
        // osmSdfAtlas: bwOSMMaskAtlas ? bwOSMMaskAtlas.sdfTextureUniform : { value: null },
        // hasBwOSMMask: { value: bwOSMMaskAtlas ? 1.0 : 0.0 },
        // isFineLod: { value: 1.0 },
        // sdfThreshold: { value: 0.0 },
        // sdfHalfWidth: { value: 1.0 },
        // atlasUvOffset: { value: atlasUvOffset },
        // atlasUvScale: { value: atlasUvScale },
        osmMaskColor: { value: new THREE.Color(0x38bdf8) },
        osmMaskOpacity: { value: 0.85 },
        saturation: { value: 3.0 },
        contrast: { value: 0.8 },
        brightness: { value: 0.78 },
      },
      vertexShader: tileVertexShader,
      fragmentShader: tileFragmentShader,
      fog: true,
      side: THREE.FrontSide,
      transparent: false,
    });

    const geometry = new TileGeometry(sizeMeters);
    geometry.translate(offset.x, 0, offset.z);

    super(geometry, material);

    segment = this;

    this.satelliteTexture = satelliteTexture;
    this.worldPosition = new THREE.Vector3(offset.x, demMedian, offset.z);
    this.frustumCulled = false;
  }
}

class TileGridCell extends THREE.Group {
  tileMesh?: TileSegment;

  public targetZoom: number;
  private subCells: TileGridCell[] = [];
  private isDisposed = false;
  private demTextureUniform: { value: THREE.Texture };
  private demNormalTextureUniform: { value: THREE.Texture };
  private ownsDemTexture = false;
  private demTextureOwner?: TileGridCell;
  private demUvOffset = new THREE.Vector2(0, 0);
  private demUvScale = new THREE.Vector2(1, 1);
  private _demReady = false;
  private _demFailed = false;

  readonly volume: THREE.Box3;

  /**
   * The center of tile at the world space.
   */
  private worldPosition = new THREE.Vector3();

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    readonly zoom: number,
    readonly x: number,
    readonly y: number,
    readonly worldCenterLatlng: LatLng,
    readonly chip: LatLng,
    readonly demMedian: number,
    readonly demMin: number,
    readonly demAvg: number,
    readonly tileSizeMeters: number,
    readonly onTextureReady: () => void,
    readonly onBoundsChange: ((volume: THREE.Box3) => void) | undefined,
    readonly clampThreshold = DEM_CLAMP_THRESHOLD_METERS,
    parentCell?: TileGridCell,
    readonly demAtlas?: DemAtlas,
    readonly satelliteAtlas?: SatelliteAtlas,
    readonly bwOSMMaskAtlas?: BwOSMMaskAtlas,
    readonly fixedLod = false,
  ) {
    super();

    const center = latLngToTileXY(worldCenterLatlng.lat, worldCenterLatlng.lng, zoom);
    const offset = {
      x: (x + 0.5 - center.x) * tileSizeMeters,
      z: (y + 0.5 - center.y) * tileSizeMeters,
    };

    this.worldPosition.set(offset.x, 0, offset.z);

    const half = tileSizeMeters / 2;

    this.volume = new THREE.Box3(
      new THREE.Vector3(offset.x - half, 0, offset.z - half),
      new THREE.Vector3(offset.x + half, 0, offset.z + half),
    );
    this.onBoundsChange?.(this.volume);

    // this.add(new THREE.Box3Helper(this.volume));

    this.targetZoom = zoom;
    const { demTextureUniform, demNormalTextureUniform } = this.initDemTexture(parentCell);
    this.demTextureUniform = demTextureUniform;
    this.demNormalTextureUniform = demNormalTextureUniform;
    this.createTileMesh();
  }

  get gridKey() {
    return `${this.zoom}/${this.x}/${this.y}`;
  }

  get readyForPrint(): boolean {
    return (
      this.ready &&
      this.tileMesh?.material.uniforms.hasSatellite.value === 1 &&
      this.subCells.every((cell) => cell.readyForPrint)
    );
  }

  private initDemTexture(parentCell?: TileGridCell): {
    demTextureUniform: { value: THREE.Texture };
    demNormalTextureUniform: { value: THREE.Texture };
  } {
    if (this.zoom > 15) {
      let parent = parentCell;

      while (parent) {
        if (parent.zoom === 15) {
          const scale = 2 ** (this.zoom - parent.zoom);
          const tileOffsetX = this.x - parent.x * scale;
          const tileOffsetY = this.y - parent.y * scale;

          this.demTextureOwner = parent;
          this.demUvOffset.set(tileOffsetX / scale, 1 - (tileOffsetY + 1) / scale);
          this.demUvScale.set(1 / scale, 1 / scale);
          return {
            demTextureUniform: parent.demTextureUniform,
            demNormalTextureUniform: parent.demNormalTextureUniform,
          };
        }

        parent = parent.parentCell;
      }

      throw new Error(`Missing zoom-15 DEM source for tile ${this.zoom}/${this.x}/${this.y}`);
    }

    const demUrl = `${BASE_URL}/raster/dem/${this.zoom}/${this.x}/${this.y}.png`;
    this.ownsDemTexture = true;

    // 1x1 placeholder texture filled with demMin
    const placeholder = createDemDataTexture({ value: this.demMin });
    const demTextureUniform = { value: placeholder };
    const demNormalTextureUniform = { value: createDemNormalTexture() };

    loadProcessedDem(demUrl, {
      mean: this.demAvg,
      threshold: this.clampThreshold,
      tileSizeMeters: this.tileSizeMeters,
    })
      .then((result) => {
        if (this.isDisposed) return;

        if (this.zoom === 14 && this.demAtlas) {
          this.demAtlas.updateTile(this.x, this.y, result);
        }

        // Use the source cell's geographic size, not a child tile's cropped DEM extent.
        const metersPerTexel = new THREE.Vector2(
          this.tileSizeMeters / result.width,
          this.tileSizeMeters / result.height,
        );
        const normals = computeDemNormals(result, metersPerTexel);
        const processedNormalTexture = createDemNormalTexture({ ...result, normals });
        const processedTexture = createDemDataTexture(result);
        const oldTexture = demTextureUniform.value;
        const oldNormalTexture = demNormalTextureUniform.value;
        demTextureUniform.value = processedTexture;
        demNormalTextureUniform.value = processedNormalTexture;
        oldTexture.dispose();
        oldNormalTexture.dispose();

        this._demReady = true;
        this.onTextureReady();
      })
      .catch((error) => {
        if (this.isDisposed) return;
        this._demFailed = true;
        console.error(`Failed to load CPU DEM tile ${this.zoom}/${this.x}/${this.y}`, error);
        this.onTextureReady();
      });

    return { demTextureUniform, demNormalTextureUniform };
  }

  private get demReady(): boolean {
    return this.demTextureOwner ? this.demTextureOwner.demReady : this._demReady;
  }

  get seamTile(): SeamTile | null {
    const texture = this.demTextureUniform.value;
    if (!this.demReady || !this.tileMesh) return null;
    if (!(texture instanceof THREE.DataTexture)) {
      throw new Error(`Invalid DEM texture for terrain tile ${this.gridKey}`);
    }
    return {
      zoom: this.zoom,
      x: this.x,
      y: this.y,
      geometry: this.tileMesh.geometry,
      dem: texture,
      uvOffset: this.demUvOffset,
      uvScale: this.demUvScale,
    };
  }

  private get demFailed(): boolean {
    return this.demTextureOwner ? this.demTextureOwner.demFailed : this._demFailed;
  }

  get tourTerrainStatus(): 'loading' | 'ready' | 'failed' {
    const satelliteSettled = !!this.tileMesh?.satelliteSettled;
    if (!(this.demReady || this.demFailed) || !satelliteSettled) return 'loading';
    return this.demFailed || this.tileMesh?.material.uniforms.hasSatellite.value !== 1
      ? 'failed'
      : 'ready';
  }

  getMaximumGroundElevation(bounds: THREE.Box2): number | null {
    if (!this.demReady) return null;
    const texture = this.demTextureUniform.value;
    if (!(texture instanceof THREE.DataTexture) || !this.tileMesh) return null;
    const { data, width, height } = texture.image;
    if (!(data instanceof Float32Array)) return null;

    // Include neighboring mesh vertices and bilinear texels contributing to the footprint.
    const padding = this.tileSizeMeters / TERRAIN_SEGMENTS;
    const minX = Math.max(this.volume.min.x, bounds.min.x - padding);
    const maxX = Math.min(this.volume.max.x, bounds.max.x + padding);
    const minZ = Math.max(this.volume.min.z, bounds.min.y - padding);
    const maxZ = Math.min(this.volume.max.z, bounds.max.y + padding);
    const minU = (minX - this.volume.min.x) / this.tileSizeMeters;
    const maxU = (maxX - this.volume.min.x) / this.tileSizeMeters;
    const minV = (this.volume.max.z - maxZ) / this.tileSizeMeters;
    const maxV = (this.volume.max.z - minZ) / this.tileSizeMeters;
    const startX = Math.max(
      0,
      Math.floor((minU * this.demUvScale.x + this.demUvOffset.x) * width - 0.5),
    );
    const endX = Math.min(
      width - 1,
      Math.ceil((maxU * this.demUvScale.x + this.demUvOffset.x) * width - 0.5),
    );
    const startY = Math.max(
      0,
      Math.floor((minV * this.demUvScale.y + this.demUvOffset.y) * height - 0.5),
    );
    const endY = Math.min(
      height - 1,
      Math.ceil((maxV * this.demUvScale.y + this.demUvOffset.y) * height - 0.5),
    );
    let maximum = -Infinity;
    for (let y = startY; y <= endY; y += 1) {
      for (let x = startX; x <= endX; x += 1) {
        maximum = Math.max(maximum, data[y * width + x] - this.demMedian);
      }
    }
    const geometry = this.tileMesh.geometry;
    const positions = geometry.getAttribute('position');
    const seams = geometry.getAttribute('seamHeight');
    for (const index of geometry.skirtTopIndices) {
      const x = positions.getX(index);
      const z = positions.getZ(index);
      if (seams.getY(index) > 0 && x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        maximum = Math.max(maximum, seams.getX(index) - this.demMedian);
      }
    }
    return Number.isFinite(maximum) ? maximum : null;
  }

  /** A cell can be displayed once both its DEM and its satellite image have settled. */
  private get ready(): boolean {
    return this.demReady && !!this.tileMesh?.satelliteSettled;
  }

  private get parentCell() {
    return this.parent instanceof TileGridCell ? this.parent : undefined;
  }

  createTileMesh() {
    if (this.tileMesh) return;

    this.tileMesh = new TileSegment(
      this.textureLoader,
      this.zoom,
      this.x,
      this.y,
      this.worldCenterLatlng,
      this.chip,
      this.demMedian,
      this.demMin,
      this.demAvg,
      this.tileSizeMeters,
      this.demTextureUniform,
      this.demNormalTextureUniform,
      this.demUvOffset,
      this.demUvScale,
      () => {
        if (this.isDisposed) return;
        this.onTextureReady();
      },
      this.satelliteAtlas,
      this.bwOSMMaskAtlas,
    );

    this.add(this.tileMesh);
  }

  private ensureSubCells() {
    if (this.subCells.length > 0 || this.zoom >= MAX_ZOOM) return;

    const childZoom = this.zoom + 1;
    const childTileSizeMeters = this.tileSizeMeters / 2;

    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const child = new TileGridCell(
          this.textureLoader,
          childZoom,
          this.x * 2 + col,
          this.y * 2 + row,
          this.worldCenterLatlng,
          this.chip,
          this.demMedian,
          this.demMin,
          this.demAvg,
          childTileSizeMeters,
          this.onTextureReady,
          this.onBoundsChange,
          this.clampThreshold,
          this,
          this.demAtlas,
          this.satelliteAtlas,
          this.bwOSMMaskAtlas,
        );
        this.subCells.push(child);
        this.add(child);
      }
    }
  }

  private disposeSubCells() {
    for (const cell of this.subCells) {
      cell.disposeSubtree();
    }
    this.subCells = [];
  }

  private disposeTileMesh() {
    if (!this.tileMesh) return;

    this.remove(this.tileMesh);
    disposeAnyMesh(this.tileMesh);
    this.tileMesh = undefined;
  }

  disposeSubtree() {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.disposeSubCells();
    this.disposeTileMesh();

    if (this.ownsDemTexture) {
      this.demTextureUniform.value.dispose();
      this.demNormalTextureUniform.value.dispose();
      this.ownsDemTexture = false;
    }

    this.parent?.remove(this);
  }

  private getDistanceToCamera(camera: THREE.PerspectiveCamera) {
    const camPos = camera.position;
    return this.volume.distanceToPoint(camPos);
  }

  reconcile(camera: THREE.PerspectiveCamera): boolean {
    if (this.fixedLod) return this.ready;

    const viewDistance = Math.max(this.getDistanceToCamera(camera), 300);
    const targetZoom = Math.max(this.zoom, distToZoomLevel(viewDistance));

    this.targetZoom = targetZoom;

    if (targetZoom <= this.zoom) {
      this.disposeSubCells();
      this.tileMesh.visible = true;
      return this.ready;
    }

    this.ensureSubCells();
    if (this.subCells.length === 0) {
      this.tileMesh.visible = true;
      return this.ready;
    }

    let subCellsReady = true;

    for (const cell of this.subCells) {
      subCellsReady = cell.reconcile(camera) && subCellsReady;
    }

    for (const cell of this.subCells) {
      cell.visible = subCellsReady;
    }

    this.tileMesh.visible = !subCellsReady;
    return subCellsReady || this.ready;
  }
}

export class TileGrid extends THREE.Group<TileEvents> {
  readonly tileSizeMeters: number;
  readonly expand: number;

  readonly loadedWorldSizeMeters: number;

  readonly chip: LatLng;
  readonly box: THREE.Box3;

  readonly bbox: BBox;

  readonly clampThreshold: number;

  readonly worldCenter: THREE.Vector3;
  readonly worldCenterLatlng: LatLng;

  readonly zoom0: number;
  readonly demAtlas: DemAtlas;
  demMedianElevation: number | null = null;
  readonly satelliteAtlas: SatelliteAtlas;
  readonly bwOSMMaskAtlas: BwOSMMaskAtlas;
  private isDisposed = false;
  private readonly terrainBounds = new THREE.Box3();
  seamDiagnostics: SeamDiagnostics = {
    edges: 0,
    readyTiles: 0,
    pendingTiles: 0,
    maxBefore: 0,
    maxAfter: 0,
    maxHorizontal: 0,
    durationMs: 0,
  };

  constructor(
    readonly textureLoader: THREE.TextureLoader,
    { chip, zoom = 14, expand = 2, clampThreshold = DEM_CLAMP_THRESHOLD_METERS }: TileGridOptions,
  ) {
    super();

    this.chip = chip;
    this.zoom0 = zoom;
    this.clampThreshold = clampThreshold;

    const tileXY = latLngToTileXY(chip.lat, chip.lng, zoom);

    const centerX = Math.floor(tileXY.x);
    const centerY = Math.floor(tileXY.y);
    const terrainExpand = expand + 1;
    const worldCenterLatlng = tileXYToLatLng(centerX + 0.5, centerY + 0.5, zoom);
    this.worldCenterLatlng = worldCenterLatlng;

    this.demAtlas = new DemAtlas({
      centerX,
      centerY,
      expand: terrainExpand,
      zoom,
      demMedian: 0,
    });
    this.satelliteAtlas = new SatelliteAtlas({
      centerX,
      centerY,
      expand: terrainExpand,
      zoom,
      tilePixelSize: 256,
    });
    this.bwOSMMaskAtlas = new BwOSMMaskAtlas({
      centerX,
      centerY,
      centerLat: worldCenterLatlng.lat,
      expand: terrainExpand,
      zoom,
      tilePixelSize: 256,
    });

    // const debugPlane = new THREE.Mesh(
    //   new THREE.PlaneGeometry(1280, 1280, 1, 1),
    //   new THREE.MeshBasicMaterial({
    //     map: this.satelliteAtlas.texture,
    //     side: THREE.FrontSide,
    //   }),
    // );

    // debugPlane.rotateX(-0.5 * Math.PI);
    // debugPlane.position.y += 1000;

    // this.add(debugPlane);

    // const debugPlane2 = new THREE.Mesh(
    //   new THREE.PlaneGeometry(1280, 1280, 1, 1),
    //   new THREE.ShaderMaterial({
    //     uniforms: {
    //       uSdfTexture: this.bwOSMMaskAtlas.sdfTextureUniform,
    //     },
    //     vertexShader: /* glsl */ `
    //       #include <logdepthbuf_pars_vertex>
    //        ${__glsl_common__}
    //       varying vec2 vUv;
    //       void main() {
    //         vUv = uv;
    //         gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    //         #include <logdepthbuf_vertex>
    //       }
    //     `,
    //     fragmentShader: /* glsl */ `
    //       #include <logdepthbuf_pars_fragment>
    //       uniform sampler2D uSdfTexture;
    //       varying vec2 vUv;

    //       void main() {
    //         #include <logdepthbuf_fragment>
    //         float dist = texture2D(uSdfTexture, vUv).r;

    //         vec3 color;
    //         if (dist < 0.0) {
    //           // Inside road/waterway/lake (negative): cyan near boundary, navy deep inside
    //           float t = clamp(-dist / 30.0, 0.0, 1.0);
    //           color = mix(vec3(0.0, 0.75, 1.0), vec3(0.02, 0.06, 0.22), t);
    //         } else {
    //           // Outside on land (positive): warm gray near boundary to dark terrain
    //           float t = clamp(dist / 30.0, 0.0, 1.0);
    //           color = mix(vec3(0.75, 0.75, 0.75), vec3(0.18, 0.18, 0.18), t);
    //         }

    //         // Metric contour lines every 5 meters within the narrow band
    //         float isoline = abs(fract(dist / 5.0 + 0.5) - 0.5);
    //         if (isoline < 0.08 && abs(dist) < 40.0) {
    //           color = mix(color, vec3(1.0, 1.0, 1.0), 0.35);
    //         }

    //         // Exact zero boundary (shoreline / road edge) in bright red
    //         if (abs(dist) < 1.0) {
    //           color = vec3(1.0, 0.15, 0.15);
    //         }

    //         gl_FragColor = vec4(color, 1.0);
    //       }
    //     `,
    //     side: THREE.DoubleSide,
    //   }),
    // );

    // debugPlane2.rotateX(-0.5 * Math.PI);
    // debugPlane2.position.y += 500;

    // this.add(debugPlane2);

    const tileSizeMeters = tileMetersAtLatitude(worldCenterLatlng.lat, zoom);

    this.worldCenter = new THREE.Vector3(0, 0, 0);

    this.tileSizeMeters = tileSizeMeters;
    this.expand = expand;

    this.loadedWorldSizeMeters = Math.sqrt(2 * Math.pow(tileSizeMeters * 2 * (expand + 1), 2)) / 2;

    const nw = tileXYToLatLng(centerX - expand, centerY - expand, zoom);
    const se = tileXYToLatLng(centerX + expand + 1, centerY + expand + 1, zoom);

    this.bbox = {
      west: nw.lng,
      north: nw.lat,
      east: se.lng,
      south: se.lat,
    };

    const elevationTileXY = latLngToTileXY(
      worldCenterLatlng.lat,
      worldCenterLatlng.lng,
      THUMB_ELEVATION_ZOOM,
    );

    const elevationTileX = Math.floor(elevationTileXY.x);
    const elevationTileY = Math.floor(elevationTileXY.y);

    const box = new THREE.Box3();
    this.box = box;

    fetchTileAltitude(THUMB_ELEVATION_ZOOM, elevationTileX, elevationTileY)
      .then((altitude) => {
        if (!Number.isFinite(altitude.median)) throw new Error('Invalid terrain median elevation.');
        this.demMedianElevation = altitude.median;
        return { median: altitude.median, min: altitude.min, avg: altitude.avg };
      })
      .catch((error: unknown) => {
        console.error('Failed to obtain terrain median elevation:', error);
        return { median: 0, min: 0, avg: 0 };
      })
      .then(({ min: demMin, avg: demAvg, median }) => {
        if (this.isDisposed) return;

        this.demAtlas.setDemMedian(median);

        console.log({ demMin, demAvg, median });

        const xyMax = 2 ** zoom - 1;
        const onTextureReady = () => {
          if (this.latestCamera) this.scheduleLodUpdate(this.latestCamera, 0);
          else this.scheduleSeamUpdate();
        };
        // Processed DEM values are clamped around the mean; placeholders and skirts need separate bounds.
        const minHeight =
          Math.min(demMin, demAvg - this.clampThreshold) - median - TILE_SKIRT_METERS;
        const maxHeight = Math.max(demMin, demAvg + this.clampThreshold) - median;
        const onBoundsChange = (volume: THREE.Box3) => {
          const bounds = this.terrainBounds;
          if (
            volume.min.x >= bounds.min.x &&
            volume.min.z >= bounds.min.z &&
            volume.max.x <= bounds.max.x &&
            volume.max.z <= bounds.max.z
          )
            return;
          bounds.expandByPoint(new THREE.Vector3(volume.min.x, minHeight, volume.min.z));
          bounds.expandByPoint(new THREE.Vector3(volume.max.x, maxHeight, volume.max.z));
          this.dispatchEvent({ type: 'terrainBoundsChanged' });
        };

        for (let row = -terrainExpand; row <= terrainExpand; row += 1) {
          for (let col = -terrainExpand; col <= terrainExpand; col += 1) {
            const x = centerX + col;
            const y = centerY + row;
            const isOuterRing = Math.abs(row) > expand || Math.abs(col) > expand;

            if (x < 0 || x > xyMax || y < 0 || y > xyMax) {
              continue;
            }

            const mesh = new TileGridCell(
              textureLoader,
              zoom,
              x,
              y,
              worldCenterLatlng,
              chip,
              median,
              demMin,
              demAvg,
              tileSizeMeters,
              onTextureReady,
              isOuterRing ? undefined : onBoundsChange,
              this.clampThreshold,
              undefined,
              this.demAtlas,
              this.satelliteAtlas,
              this.bwOSMMaskAtlas,
              isOuterRing,
            );

            if (!isOuterRing) box.union(mesh.volume);
            this.add(mesh);
          }
        }

        this.add(new THREE.Box3Helper(this.box));
        this.onReady?.();
        this.dispatchEvent({ type: 'terrainChanged' });
      });
  }

  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestCamera: THREE.PerspectiveCamera | null = null;
  printPaused = false;

  getTerrainBounds(): THREE.Box3 {
    if (this.terrainBounds.isEmpty())
      throw new Error('Cannot read terrain bounds before terrain is ready.');
    return this.terrainBounds.clone();
  }

  getSkyRadius(center: THREE.Vector3): number {
    if (this.terrainBounds.isEmpty())
      throw new Error('Cannot size the sky before terrain bounds are ready.');
    const bounds = this.terrainBounds;
    const x = Math.max(Math.abs(bounds.min.x - center.x), Math.abs(bounds.max.x - center.x));
    const y = Math.max(Math.abs(bounds.min.y - center.y), Math.abs(bounds.max.y - center.y));
    const z = Math.max(Math.abs(bounds.min.z - center.z), Math.abs(bounds.max.z - center.z));
    return Math.hypot(x, y, z) * SKY_RADIUS_MARGIN;
  }

  get readyForPrint(): boolean {
    const cells = this.children.filter((child) => child instanceof TileGridCell);
    return this.timer === null && cells.length > 0 && cells.every((cell) => cell.readyForPrint);
  }

  getTourTerrainStatus(point: THREE.Vector3): 'loading' | 'ready' | 'failed' | 'outside' {
    const cells = this.children.filter((child) => child instanceof TileGridCell);
    if (cells.length === 0) return 'loading';
    let found = false;
    let loading = false;
    let failed = false;
    this.traverseVisible((child) => {
      if (!(child instanceof TileGridCell) || !child.tileMesh?.visible) return;
      if (
        point.x < child.volume.min.x ||
        point.x > child.volume.max.x ||
        point.z < child.volume.min.z ||
        point.z > child.volume.max.z
      )
        return;
      found = true;
      const current = child.tourTerrainStatus;
      loading ||= current === 'loading';
      failed ||= current === 'failed';
    });
    if (!found) return 'outside';
    if (loading) return 'loading';
    return failed ? 'failed' : 'ready';
  }

  getMaximumGroundElevation(bounds: THREE.Box2): number | null {
    let maximum = -Infinity;
    let pending = false;
    this.traverseVisible((child) => {
      if (!(child instanceof TileGridCell) || !child.tileMesh?.visible) return;
      const footprint = new THREE.Box2(
        new THREE.Vector2(child.volume.min.x, child.volume.min.z),
        new THREE.Vector2(child.volume.max.x, child.volume.max.z),
      );
      if (!footprint.intersectsBox(bounds)) return;
      const elevation = child.getMaximumGroundElevation(bounds);
      if (elevation === null) pending = true;
      else maximum = Math.max(maximum, elevation);
    });
    return !pending && Number.isFinite(maximum) ? maximum : null;
  }

  private scheduleSeamUpdate() {
    if (this.isDisposed || this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.isDisposed) return;
      this.updateSeams();
      this.dispatchEvent({ type: 'terrainChanged' });
    }, 0);
  }

  private scheduleLodUpdate(camera: THREE.PerspectiveCamera, delay = 600) {
    if (this.isDisposed || this.printPaused) return;

    this.latestCamera = camera;

    if (this.timer !== null) {
      clearTimeout(this.timer);
    }

    this.timer = setTimeout(() => {
      const currentCamera = this.latestCamera;
      this.timer = null;
      if (!currentCamera) return;

      for (const child of this.children) {
        if (child instanceof TileGridCell) {
          child.reconcile(currentCamera);
        }
      }
      this.updateSeams();
      this.dispatchEvent({ type: 'terrainChanged' });
    }, delay);
  }

  private updateSeams() {
    const tiles: SeamTile[] = [];
    let pendingTiles = 0;
    this.traverseVisible((child) => {
      if (child instanceof TileGridCell && child.tileMesh?.visible) {
        const tile = child.seamTile;
        if (tile) tiles.push(tile);
        else pendingTiles += 1;
      }
    });
    const started = performance.now();
    this.seamDiagnostics = stitchTerrainEdges(tiles);
    this.seamDiagnostics.durationMs = performance.now() - started;
    this.seamDiagnostics.pendingTiles = pendingTiles;
  }

  onEyesMove(camera: THREE.PerspectiveCamera) {
    this.scheduleLodUpdate(camera);
  }

  private markDisposed() {
    this.isDisposed = true;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.latestCamera = null;
  }

  dispose() {
    this.markDisposed();
    this.demAtlas.dispose();
    this.satelliteAtlas.dispose();
    this.bwOSMMaskAtlas.dispose();

    for (const child of [...this.children]) {
      if (child instanceof TileGridCell) {
        child.disposeSubtree();
      } else {
        child.traverse((descendant) => {
          if (descendant instanceof THREE.Mesh) disposeAnyMesh(descendant);
        });
      }
    }

    this.parent?.remove(this);
  }

  onReady: () => void;
}

export type LatLng = { lat: number; lng: number };

export type BBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

type TileGridOptions = {
  chip: LatLng;
  zoom?: number;
  expand?: number;
  useCpuDem?: boolean;
  clampThreshold?: number;
};

export function disposeGridTile(tile: TileGrid | null) {
  if (!tile) return;

  if (tile instanceof TileGrid) {
    tile.dispose();
  }
}

function disposeAnyMesh(mesh: THREE.Mesh) {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  materials.forEach((material) => {
    if (material instanceof THREE.MeshBasicMaterial && material.map) {
      material.map.dispose();
    }
    if (mesh instanceof TileSegment) {
      mesh.satelliteTexture.dispose();
    } else if (material instanceof THREE.ShaderMaterial) {
      for (const uniform of Object.values(material.uniforms)) {
        if (uniform.value instanceof THREE.Texture) {
          uniform.value.dispose();
        }
      }
    }
    material.dispose();
  });
}

const tileVertexShader = /*glsl */ `
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>

  uniform sampler2D demTexture;
  uniform sampler2D demNormalTexture;
  uniform vec2 demUvOffset;
  uniform vec2 demUvScale;
  uniform float demAvg;
  uniform float demMedian;
  uniform float seamsEnabled;

  attribute vec2 seamHeight;
  varying vec2 vUv;
  varying float vViewZ;
  varying vec3 vWorldPosition;
  varying vec3 vTerrainNormal;

  ${__glsl_chunks_common__}

  float sampleDem(vec2 st) {
    return texture2D(demTexture, st).r;
  }

  void main() {
    vUv = uv;
    vec2 demUv = uv * demUvScale + demUvOffset;
    
    float elevation = mix(sampleDem(demUv), seamHeight.x, seamHeight.y * seamsEnabled);
    float raise = elevation - demMedian;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    worldPosition.y += raise;

    vWorldPosition = worldPosition.xyz;

    vec3 localNormal = normalize(texture2D(demNormalTexture, demUv).xyz);
    vTerrainNormal = normalize((modelMatrix * vec4(localNormal, 0.0)).xyz);

    vec4 mvPosition = viewMatrix * worldPosition;
    vViewZ = -mvPosition.z;

    gl_Position = projectionMatrix * mvPosition;

    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }
`;

export const tileFragmentShader = /*glsl */ `
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>

  uniform sampler2D satelliteTexture;
  uniform float hasSatellite;

  uniform vec3 idColor;
  uniform float brightness;
  uniform float saturation;
  uniform float contrast;

  uniform vec3 sunDirection;
  uniform vec3 sunColor;
  uniform vec3 sunAmbient;
  uniform vec3 terrainLightFloor;
  uniform float weatherOvercast;
  uniform float weatherTerrainDim;

  uniform float demMedian;

  varying vec2 vUv;
  varying float vViewZ;
  varying vec3 vWorldPosition;
  varying vec3 vTerrainNormal;

  ${__glsl_chunks_cbs__}

  void main() {
    #include <logdepthbuf_fragment>
    float dist = vViewZ;

    if (hasSatellite < 0.5) {
      // Placeholder while the satellite image is loading or after it failed.
      gl_FragColor = vec4(idColor, 1.0);
      #include <fog_fragment>
      return;
    }

    vec4 color = texture2D(satelliteTexture, vUv);

    vec3 finalColor = applySaturation(color.rgb, saturation);
    finalColor = applyContrast(finalColor, contrast);
    finalColor = applyBrightness(finalColor, brightness);

    // 1. Atmospheric sun shading (Option B: DEM-derived normal + dual-tone hillshading)
    vec3 normal = normalize(vTerrainNormal);
    vec3 lightDir = normalize(sunDirection);
    float NdotL = dot(normal, lightDir);

    // Smooth transition from shadowed slope to sunlit ridge
    float sunFactor = smoothstep(0.1, 0.55, NdotL);
    vec3 sunTint = sunColor * 1.5;

    vec3 hillshade = mix(sunAmbient, sunTint, sunFactor);
    // Floor illumination, not imagery, so satellite contrast remains visible.
    hillshade = max(hillshade, terrainLightFloor);
    // lightDir.y is sin(elevation): fade in from -18 to 0 degrees, out from 8 to 34.
    float lowSunFill = 0.16
      * smoothstep(-0.309016994, 0.0, lightDir.y)
      * (1.0 - smoothstep(0.139173101, 0.559192903, lightDir.y));
    hillshade += min(vec3(lowSunFill), max(vec3(1.5) - hillshade, vec3(0.0)));
    float diffuse = dot(max(sunAmbient, terrainLightFloor), vec3(0.2126, 0.7152, 0.0722)) * 0.9;
    hillshade = mix(hillshade, vec3(diffuse), weatherOvercast);
    hillshade *= 1.0 - weatherTerrainDim * (1.0 - weatherOvercast);
    finalColor *= hillshade;

    gl_FragColor = vec4(finalColor, 1.0);

    #include <fog_fragment>
  }
`;

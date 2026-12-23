import * as THREE from 'three';
import { LatLng, latLngToTileXY, metersOffsetToLatLng, tileMetersAtLatitude } from '../_fns';
import type { ProcessedDemResult } from './_demDecode';

export type DemAtlasOptions = {
  centerX: number;
  centerY: number;
  expand?: number;
  zoom?: number;
  demMedian?: number;
  demAvg?: number;
  demMin?: number;
};

export class DemAtlas {
  readonly texture: THREE.DataTexture;
  readonly atlasData: Float32Array;
  readonly atlasWidth: number;
  readonly atlasHeight: number;
  readonly tilePixelSize = 256;

  readonly minTileX: number;
  readonly minTileY: number;
  readonly cols: number;
  readonly rows: number;
  readonly zoom: number;

  readonly demMedianUniform: { value: number };
  readonly textureUniform: { value: THREE.Texture };
  private readonly loadedTiles = new Set<string>();

  private isDisposed = false;

  constructor({
    centerX,
    centerY,
    expand = 2,
    zoom = 14,
    demMedian = 0,
  }: DemAtlasOptions) {
    this.zoom = zoom;
    this.demMedianUniform = { value: demMedian };

    this.minTileX = centerX - expand;
    this.minTileY = centerY - expand;
    this.cols = expand * 2 + 1;
    this.rows = expand * 2 + 1;

    this.atlasWidth = this.cols * this.tilePixelSize;
    this.atlasHeight = this.rows * this.tilePixelSize;

    // Fill atlas with demMedian so elevation - demMedian starts at 0.0 before tiles load
    this.atlasData = new Float32Array(this.atlasWidth * this.atlasHeight);
    this.atlasData.fill(demMedian);

    this.texture = new THREE.DataTexture(
      this.atlasData,
      this.atlasWidth,
      this.atlasHeight,
      THREE.RedFormat,
      THREE.FloatType,
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;

    this.textureUniform = { value: this.texture };
  }

  get demMedian(): number {
    return this.demMedianUniform.value;
  }

  get loadedTileCount(): number {
    return this.loadedTiles.size;
  }

  setDemMedian(value: number): void {
    const prev = this.demMedianUniform.value;
    this.demMedianUniform.value = value;

    // Update unfilled placeholder pixels if needed
    if (prev === 0 && value !== 0) {
      for (let i = 0; i < this.atlasData.length; i += 1) {
        if (this.atlasData[i] === 0) {
          this.atlasData[i] = value;
        }
      }
      this.texture.needsUpdate = true;
    }
  }

  /**
   * Copy decoded DEM tile data into the atlas.
   */
  updateTile(tileX: number, tileY: number, dem: ProcessedDemResult): void {
    if (this.isDisposed) return;

    const col = tileX - this.minTileX;
    const row = tileY - this.minTileY;

    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) {
      return;
    }

    const tw = dem.width;
    const th = dem.height;
    const srcData = dem.data;

    const startX = col * this.tilePixelSize;
    // Row 0 is North (top of map), corresponding to highest V in DataTexture
    const rowFromBottom = this.rows - 1 - row;
    const startY = rowFromBottom * this.tilePixelSize;

    for (let ty = 0; ty < th; ty += 1) {
      const srcOffset = ty * tw;
      const dstOffset = (startY + ty) * this.atlasWidth + startX;
      for (let tx = 0; tx < tw; tx += 1) {
        this.atlasData[dstOffset + tx] = srcData[srcOffset + tx];
      }
    }

    this.loadedTiles.add(`${tileX}/${tileY}`);
    this.texture.needsUpdate = true;
  }

  /**
   * Convert geographic lat/lng to normalized UV coordinate within the atlas [0, 1].
   */
  getDemUv(lat: number, lng: number): { u: number; v: number } {
    const tileXY = latLngToTileXY(lat, lng, this.zoom);
    const u = (tileXY.x - this.minTileX) / this.cols;
    const v = 1.0 - (tileXY.y - this.minTileY) / this.rows;
    return {
      u: Math.min(1.0, Math.max(0.0, u)),
      v: Math.min(1.0, Math.max(0.0, v)),
    };
  }

  getDemUvFromOffset(x: number, z: number, worldCenterLatlng: LatLng): { u: number; v: number } {
    const { lat, lng } = metersOffsetToLatLng(x, z, worldCenterLatlng.lat, worldCenterLatlng.lng);
    return this.getDemUv(lat, lng);
  }

  sampleElevationFromOffset(x: number, z: number, worldCenterLatlng: LatLng): number | null {
    const center = latLngToTileXY(worldCenterLatlng.lat, worldCenterLatlng.lng, this.zoom);
    const tileSizeMeters = tileMetersAtLatitude(worldCenterLatlng.lat, this.zoom);
    const tileX = center.x + x / tileSizeMeters;
    const tileY = center.y + z / tileSizeMeters;
    const u = (tileX - this.minTileX) / this.cols;
    const v = 1 - (tileY - this.minTileY) / this.rows;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;

    const pixelX = THREE.MathUtils.clamp(u * this.atlasWidth - 0.5, 0, this.atlasWidth - 1);
    const pixelY = THREE.MathUtils.clamp(v * this.atlasHeight - 0.5, 0, this.atlasHeight - 1);
    const x0 = Math.floor(pixelX);
    const y0 = Math.floor(pixelY);
    const x1 = Math.min(x0 + 1, this.atlasWidth - 1);
    const y1 = Math.min(y0 + 1, this.atlasHeight - 1);
    const samples = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ] as const;

    for (const [sampleX, sampleY] of samples) {
      const col = Math.floor(sampleX / this.tilePixelSize);
      const rowFromBottom = Math.floor(sampleY / this.tilePixelSize);
      const tileId = `${this.minTileX + col}/${this.minTileY + this.rows - 1 - rowFromBottom}`;
      if (!this.loadedTiles.has(tileId)) return null;
    }

    const tx = pixelX - x0;
    const ty = pixelY - y0;
    const top = THREE.MathUtils.lerp(
      this.atlasData[y0 * this.atlasWidth + x0],
      this.atlasData[y0 * this.atlasWidth + x1],
      tx,
    );
    const bottom = THREE.MathUtils.lerp(
      this.atlasData[y1 * this.atlasWidth + x0],
      this.atlasData[y1 * this.atlasWidth + x1],
      tx,
    );
    const elevation = THREE.MathUtils.lerp(top, bottom, ty);
    return Number.isFinite(elevation) ? elevation : null;
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.texture.dispose();
  }
}

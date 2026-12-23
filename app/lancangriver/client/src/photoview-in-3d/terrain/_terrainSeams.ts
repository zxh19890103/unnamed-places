import * as THREE from 'three';

export const TERRAIN_SEGMENTS = 128;
const COORDINATE_ZOOM = 27;

export type SeamTile = {
  zoom: number;
  x: number;
  y: number;
  geometry: THREE.BufferGeometry & { readonly skirtTopIndices: number[] };
  dem: THREE.DataTexture;
  uvOffset: THREE.Vector2;
  uvScale: THREE.Vector2;
};

export type SeamDiagnostics = {
  edges: number;
  readyTiles: number;
  pendingTiles: number;
  maxBefore: number;
  maxAfter: number;
  maxHorizontal: number;
  durationMs: number;
};

type Edge = {
  tile: SeamTile;
  vertical: boolean;
  positive: boolean;
  fixed: number;
  start: number;
  end: number;
  step: number;
};

type Pair = { a: Edge; b: Edge; start: number; end: number; coarse: Edge };

function sampleDem(tile: SeamTile, x: number, y: number): number {
  const { data, width, height } = tile.dem.image;
  if (!(data instanceof Float32Array)) {
    throw new Error(`Invalid DEM data for terrain tile ${tile.zoom}/${tile.x}/${tile.y}`);
  }
  const scale = 2 ** (COORDINATE_ZOOM - tile.zoom);
  const u = (x / scale - tile.x) * tile.uvScale.x + tile.uvOffset.x;
  const v = (1 - (y / scale - tile.y)) * tile.uvScale.y + tile.uvOffset.y;
  const tx = THREE.MathUtils.clamp(u * width - 0.5, 0, width - 1);
  const ty = THREE.MathUtils.clamp(v * height - 0.5, 0, height - 1);
  const x0 = Math.floor(tx);
  const y0 = Math.floor(ty);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const sx = tx - x0;
  const sy = ty - y0;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(data[y0 * width + x0], data[y0 * width + x1], sx),
    THREE.MathUtils.lerp(data[y1 * width + x0], data[y1 * width + x1], sx),
    sy,
  );
}

function point(edge: Edge, along: number): [number, number] {
  return edge.vertical ? [edge.fixed, along] : [along, edge.fixed];
}

function vertexIndex(edge: Edge, along: number): number {
  const i = Math.round((along - edge.start) / edge.step);
  if (edge.vertical) return i * (TERRAIN_SEGMENTS + 1) + (edge.positive ? TERRAIN_SEGMENTS : 0);
  return (edge.positive ? TERRAIN_SEGMENTS : 0) * (TERRAIN_SEGMENTS + 1) + i;
}

function heightAt(edge: Edge, along: number, stitched: boolean): number {
  const n = Math.min(
    TERRAIN_SEGMENTS - 1,
    Math.max(0, Math.floor((along - edge.start) / edge.step)),
  );
  const start = edge.start + n * edge.step;
  const weight = (along - start) / edge.step;
  const values = edge.tile.geometry.getAttribute('seamHeight');
  const height = (position: number) => {
    const index = vertexIndex(edge, position);
    if (stitched && values.getY(index) > 0) return values.getX(index);
    const [x, y] = point(edge, position);
    return sampleDem(edge.tile, x, y);
  };
  return THREE.MathUtils.lerp(height(start), height(start + edge.step), weight);
}

function positionAt(edge: Edge, along: number): THREE.Vector2 {
  const n = Math.min(
    TERRAIN_SEGMENTS - 1,
    Math.max(0, Math.floor((along - edge.start) / edge.step)),
  );
  const start = edge.start + n * edge.step;
  const weight = (along - start) / edge.step;
  const position = edge.tile.geometry.getAttribute('position');
  const a = vertexIndex(edge, start);
  const b = vertexIndex(edge, start + edge.step);
  return new THREE.Vector2(
    THREE.MathUtils.lerp(position.getX(a), position.getX(b), weight),
    THREE.MathUtils.lerp(position.getZ(a), position.getZ(b), weight),
  );
}

/**
 * Stitch the visible quadtree edges. Coordinates are integral through zoom 20,
 * including the 128 mesh segments, so shared anchors do not depend on load order.
 */
export function stitchTerrainEdges(tiles: SeamTile[]): SeamDiagnostics {
  const groups = new Map<string, { negative: Edge[]; positive: Edge[] }>();
  const add = (edge: Edge) => {
    const key = `${edge.vertical ? 'v' : 'h'}/${edge.fixed}`;
    let group = groups.get(key);
    if (!group) {
      group = { negative: [], positive: [] };
      groups.set(key, group);
    }
    (edge.positive ? group.positive : group.negative).push(edge);
  };

  for (const tile of tiles) {
    const attribute = tile.geometry.getAttribute('seamHeight');
    (attribute.array as Float32Array).fill(0);
    const size = 2 ** (COORDINATE_ZOOM - tile.zoom);
    const x = tile.x * size;
    const y = tile.y * size;
    const step = size / TERRAIN_SEGMENTS;
    add({ tile, vertical: true, positive: false, fixed: x, start: y, end: y + size, step });
    add({ tile, vertical: true, positive: true, fixed: x + size, start: y, end: y + size, step });
    add({ tile, vertical: false, positive: false, fixed: y, start: x, end: x + size, step });
    add({ tile, vertical: false, positive: true, fixed: y + size, start: x, end: x + size, step });
  }

  const pairs: Pair[] = [];
  for (const { negative, positive } of groups.values()) {
    negative.sort((a, b) => a.start - b.start);
    positive.sort((a, b) => a.start - b.start);
    let i = 0;
    let j = 0;
    while (i < negative.length && j < positive.length) {
      const a = negative[i];
      const b = positive[j];
      const start = Math.max(a.start, b.start);
      const end = Math.min(a.end, b.end);
      if (start < end) pairs.push({ a, b, start, end, coarse: a.step >= b.step ? a : b });
      if (a.end <= b.end) i += 1;
      if (b.end <= a.end) j += 1;
    }
  }

  const anchors = new Map<
    string,
    { x: number; y: number; tiles: Set<SeamTile>; height: number; priority: number }
  >();
  const keyAt = (edge: Edge, along: number) => point(edge, along).join('/');
  const addAnchor = (pair: Pair, along: number) => {
    const [x, y] = point(pair.coarse, along);
    const key = `${x}/${y}`;
    let anchor = anchors.get(key);
    if (!anchor) {
      anchor = { x, y, tiles: new Set(), height: 0, priority: 0 };
      anchors.set(key, anchor);
    }
    anchor.tiles.add(pair.coarse.tile);
    if (along >= pair.start && along <= pair.end) {
      anchor.tiles.add(pair.a.tile);
      anchor.tiles.add(pair.b.tile);
    }
  };
  for (const pair of pairs) {
    const { coarse, start, end } = pair;
    const first = coarse.start + Math.floor((start - coarse.start) / coarse.step) * coarse.step;
    const last = coarse.start + Math.ceil((end - coarse.start) / coarse.step) * coarse.step;
    for (let along = first; along <= last; along += coarse.step) addAnchor(pair, along);
    addAnchor(pair, start);
    addAnchor(pair, end);
  }
  for (const anchor of anchors.values()) {
    for (const tile of anchor.tiles) anchor.height += sampleDem(tile, anchor.x, anchor.y);
    anchor.height /= anchor.tiles.size;
  }

  // A fine-tile corner on a coarse edge must lie on that edge's rendered line segment.
  pairs.sort((a, b) => b.coarse.step - a.coarse.step);
  for (const pair of pairs) {
    const fine = pair.a.step <= pair.b.step ? pair.a : pair.b;
    for (let along = pair.start; along <= pair.end; along += fine.step) {
      const anchor = anchors.get(keyAt(pair.coarse, along));
      if (!anchor || anchor.priority >= pair.coarse.step) continue;
      const n = Math.floor((along - pair.coarse.start) / pair.coarse.step);
      const left = pair.coarse.start + n * pair.coarse.step;
      if (along !== left) {
        const a = anchors.get(keyAt(pair.coarse, left));
        const b = anchors.get(keyAt(pair.coarse, left + pair.coarse.step));
        if (!a || !b) throw new Error('Missing terrain seam anchor');
        anchor.height = THREE.MathUtils.lerp(a.height, b.height, (along - left) / pair.coarse.step);
      }
      anchor.priority = pair.coarse.step;
    }
  }

  let maxBefore = 0;
  for (const pair of pairs) {
    const fine = pair.a.step <= pair.b.step ? pair.a : pair.b;
    for (let along = pair.start; along <= pair.end; along += fine.step) {
      maxBefore = Math.max(
        maxBefore,
        Math.abs(heightAt(pair.a, along, false) - heightAt(pair.b, along, false)),
      );
    }
    for (const edge of [pair.a, pair.b]) {
      const attribute = edge.tile.geometry.getAttribute('seamHeight');
      const first = edge.start + Math.ceil((pair.start - edge.start) / edge.step) * edge.step;
      for (let along = first; along <= pair.end; along += edge.step) {
        const n = Math.min(
          Math.floor((along - pair.coarse.start) / pair.coarse.step),
          TERRAIN_SEGMENTS - 1,
        );
        const left = pair.coarse.start + n * pair.coarse.step;
        const right = left + pair.coarse.step;
        const a = anchors.get(keyAt(pair.coarse, left));
        const b = anchors.get(keyAt(pair.coarse, right));
        if (!a || !b) throw new Error('Missing terrain seam anchor');
        const elevation = THREE.MathUtils.lerp(
          a.height,
          b.height,
          (along - left) / pair.coarse.step,
        );
        attribute.setXY(vertexIndex(edge, along), elevation, 1);
      }
    }
  }

  let maxAfter = 0;
  let maxHorizontal = 0;
  for (const pair of pairs) {
    const fine = pair.a.step <= pair.b.step ? pair.a : pair.b;
    for (let along = pair.start; along <= pair.end; along += fine.step) {
      maxAfter = Math.max(
        maxAfter,
        Math.abs(heightAt(pair.a, along, true) - heightAt(pair.b, along, true)),
      );
      maxHorizontal = Math.max(
        maxHorizontal,
        positionAt(pair.a, along).distanceTo(positionAt(pair.b, along)),
      );
    }
  }
  for (const tile of tiles) {
    const attribute = tile.geometry.getAttribute('seamHeight');
    const start = (TERRAIN_SEGMENTS + 1) ** 2;
    tile.geometry.skirtTopIndices.forEach((top, index) => {
      attribute.setXY(start + index, attribute.getX(top), attribute.getY(top));
    });
    attribute.needsUpdate = true;
  }
  return {
    edges: pairs.length,
    readyTiles: tiles.length,
    pendingTiles: 0,
    maxBefore,
    maxAfter,
    maxHorizontal,
    durationMs: 0,
  };
}

import { useLayoutEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import { usePhotoMapTiles } from '../photo-map/usePhotoMapTiles';
import { LOCATION_PREVIEW_DURATIONS, type LocationPreview } from './usePhotoTour';
import { formatTourDistance } from './_tourLabels';
import 'leaflet/dist/leaflet.css';

type Rectangle = { left: number; top: number; right: number; bottom: number };

const OVERLAY_SELECTOR =
  '#photo-tour-controls, figure[aria-label="Current journey media"], [aria-label="Current photo capture time"]';
const MAX_MAP_LATITUDE = 85.0511287798;
const ENDPOINT_CLEARANCE = 48;
const ARROW_GAP = 4;
const ROUTE_OUTLINE_WIDTH = 11;
const HEAD_STROKE_WIDTH = 4;

function detachedShaft(sections: L.Point[][], tip: L.Point, before: L.Point): L.Point[][] | null {
  const back = before.subtract(tip).divideBy(before.distanceTo(tip));
  const right = L.point(back.y, -back.x);
  // Leaflet rounds projected vertices and the marker anchor to CSS pixels.
  tip = tip.round();
  sections = sections.map((section) => section.map((point) => point.round()));
  const head = [[0, 0], [11, 20], [0, 15], [-11, 20]].map(([x, y]) =>
    tip.add(right.multiplyBy(x)).add(back.multiplyBy(y)),
  );
  // Distances are between centerlines; include the head border and the round shaft cap.
  const clearance = ARROW_GAP + HEAD_STROKE_WIDTH / 2 + ROUTE_OUTLINE_WIDTH / 2;
  const distance = (a: L.Point, b: L.Point) => {
    let nearest = Infinity;
    for (let i = 0; i < head.length; i++) {
      const c = head[i];
      const d = head[(i + 1) % head.length];
      const cross = (p: L.Point, q: L.Point, r: L.Point) =>
        (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
      nearest = Math.min(nearest,
        L.LineUtil.pointToSegmentDistance(a, c, d),
        L.LineUtil.pointToSegmentDistance(b, c, d),
        L.LineUtil.pointToSegmentDistance(c, a, b),
        L.LineUtil.pointToSegmentDistance(d, a, b),
      );
    }
    return nearest;
  };
  const terminal = sections[sections.length - 1];
  if (distance(terminal[0], terminal[0]) <= clearance) return null;
  // Never join across endpoint-clipped breaks or leave another section underneath the head.
  for (const section of sections.slice(0, -1)) {
    for (let i = 1; i < section.length; i++) {
      if (distance(section[i - 1], section[i]) < clearance) return null;
    }
  }
  for (let i = 1; i < terminal.length; i++) {
    const a = terminal[i - 1];
    const b = terminal[i];
    if (a.distanceTo(b) < 1e-8 || distance(a, b) >= clearance) continue;
    let low = 0;
    let high = 1;
    for (let step = 0; step < 24; step++) {
      const middle = (low + high) / 2;
      if (distance(a, a.add(b.subtract(a).multiplyBy(middle))) < clearance) high = middle;
      else low = middle;
    }
    const end = a.add(b.subtract(a).multiplyBy(low));
    if (i === 1 && a.distanceTo(end) < 0.01) return null;
    return [...sections.slice(0, -1), [...terminal.slice(0, i), end]];
  }
  return null;
}

function geodesic(start: L.LatLng, end: L.LatLng): L.LatLng[] {
  const vector = (point: L.LatLng): [number, number, number] => {
    const lat = point.lat * Math.PI / 180;
    const lng = point.lng * Math.PI / 180;
    return [Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat)];
  };
  const a = vector(start);
  const b = vector(end);
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const angle = Math.acos(dot);
  let tangent = b.map((value, i) => value - dot * a[i]);
  let length = Math.hypot(...tangent);
  if (length < 1e-10) {
    const axis = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const projection = axis[0] * a[0] + axis[1] * a[1] + axis[2] * a[2];
    tangent = axis.map((value, i) => value - projection * a[i]);
    length = Math.hypot(...tangent);
  }
  tangent = tangent.map((value) => value / length);
  const count = Math.max(1, Math.ceil(angle / (Math.PI / 180)));
  const path: L.LatLng[] = [];
  let previousLng = start.lng;
  for (let i = 0; i <= count; i++) {
    const position = angle * i / count;
    const x = a[0] * Math.cos(position) + tangent[0] * Math.sin(position);
    const y = a[1] * Math.cos(position) + tangent[1] * Math.sin(position);
    const z = a[2] * Math.cos(position) + tangent[2] * Math.sin(position);
    let lng = Math.atan2(y, x) * 180 / Math.PI;
    lng += 360 * Math.round((previousLng - lng) / 360);
    const lat = Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI));
    path.push(L.latLng(lat, lng));
    previousLng = lng;
  }
  return path;
}

function outsideEndpoints(a: L.Point, b: L.Point, endpoints: L.Point[]): Array<[number, number]> {
  let intervals: Array<[number, number]> = [[0, 1]];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const squaredLength = dx * dx + dy * dy;
  if (squaredLength < 1e-12) return [];
  for (const endpoint of endpoints) {
    const x = a.x - endpoint.x;
    const y = a.y - endpoint.y;
    const projection = -(x * dx + y * dy) / squaredLength;
    const discriminant = projection * projection -
      (x * x + y * y - ENDPOINT_CLEARANCE * ENDPOINT_CLEARANCE) / squaredLength;
    if (discriminant <= 0) continue;
    const radius = Math.sqrt(discriminant);
    const from = projection - radius;
    const to = projection + radius;
    intervals = intervals.flatMap(([low, high]) => {
      if (to <= low || from >= high) return [[low, high]];
      const result: Array<[number, number]> = [];
      if (from > low) result.push([low, Math.min(from, high)]);
      if (to < high) result.push([Math.max(to, low), high]);
      return result;
    });
  }
  return intervals;
}

function visibleMapArea(width: number, height: number): Rectangle {
  const obstacles = Array.from(document.querySelectorAll(OVERLAY_SELECTOR)).map((element) => {
    const bounds = element.getBoundingClientRect();
    return {
      left: Math.max(0, bounds.left - 12),
      right: Math.min(width, bounds.right + 12),
      top: Math.max(0, bounds.top - 12),
      bottom: Math.min(height, bounds.bottom + 12),
    };
  });
  const xs = [0, width, ...obstacles.flatMap((r) => [r.left, r.right])];
  const ys = [0, height, ...obstacles.flatMap((r) => [r.top, r.bottom])];
  let best = { left: 0, top: 0, right: width, bottom: height };
  let bestArea = 0;
  for (const left of xs)
    for (const right of xs)
      for (const top of ys)
        for (const bottom of ys) {
          if (right <= left || bottom <= top) continue;
          if (
            obstacles.some(
              (r) => left < r.right && right > r.left && top < r.bottom && bottom > r.top,
            )
          )
            continue;
          const area = (right - left) * (bottom - top);
          if (area > bestArea) {
            bestArea = area;
            best = { left, top, right, bottom };
          }
        }
  return best;
}

export function TourLocationMap({ preview, paused, onReady }: {
  preview: LocationPreview;
  paused: boolean;
  onReady: (preview: LocationPreview) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const updateDirectionRef = useRef<(() => void) | null>(null);
  const previewRef = useRef(preview);
  const [area, setArea] = useState<Rectangle | null>(null);
  const { origin, destination } = preview;
  const distance = formatTourDistance(
    L.latLng(origin.representativeLat, origin.representativeLng).distanceTo(
      L.latLng(destination.representativeLat, destination.representativeLng),
    ),
  );
  previewRef.current = preview;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      center: [origin.representativeLat, origin.representativeLng],
      zoom: 2,
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
      zoomSnap: 0,
    });
    map.attributionControl.addAttribution(
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    );
    map.attributionControl.getContainer()?.style.setProperty('pointer-events', 'auto');
    mapRef.current = map;

    const path = geodesic(
      L.latLng(origin.representativeLat, origin.representativeLng),
      L.latLng(destination.representativeLat, destination.representativeLng),
    );
    const start = path[0];
    const end = path[path.length - 1];
    const direction = L.layerGroup();
    const middle = (path.length - 1) / 2;
    const midpoint = map.unproject(
      map.project(path[Math.floor(middle)]).add(map.project(path[Math.ceil(middle)])).divideBy(2),
    );
    const distanceLabel = document.createElement('span');
    distanceLabel.textContent = distance;
    distanceLabel.className =
      'block w-max -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-black/80 px-2 py-1 font-suse-mono text-base tabular-nums text-white shadow-lg sm:text-lg';
    L.marker(midpoint, {
      icon: L.divIcon({
        html: distanceLabel,
        className: 'pointer-events-none',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1000,
    }).addTo(direction);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const endpoint = (point: L.LatLng, color: string) => {
      L.circleMarker(point, {
        radius: 21,
        color: '#ffffff',
        weight: 4,
        fillColor: color,
        fillOpacity: 0.25,
        interactive: false,
      }).addTo(direction);
      L.circleMarker(point, {
        radius: 13,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
        interactive: false,
      }).addTo(direction);
    };
    endpoint(start, '#0f766e');
    endpoint(end, '#b45309');
    const lotus = getComputedStyle(document.documentElement).getPropertyValue('--jade-lotus').trim();
    const outline = L.polyline([], {
      color: '#ffffff',
      weight: ROUTE_OUTLINE_WIDTH,
      opacity: 0.9,
      interactive: false,
      smoothFactor: 0,
    }).addTo(direction);
    const line = L.polyline([], {
      color: lotus, weight: 5, interactive: false, smoothFactor: 0,
    }).addTo(direction);
    const arrow = document.createElement('div');
    arrow.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4 L25 24 L14 19 L3 24 Z" fill="${lotus}" stroke="white" stroke-width="${HEAD_STROKE_WIDTH}" stroke-linejoin="round" paint-order="stroke"/></svg>`;
    const arrowMarker = L.marker(start, {
      icon: L.divIcon({ html: arrow, className: '', iconSize: [28, 28], iconAnchor: [14, 4] }),
      interactive: false,
      keyboard: false,
    }).addTo(direction);
    const updateDirection = () => {
      const current = previewRef.current;
      const elapsed = typeof current.activeSince === 'number' ? performance.now() - current.activeSince : 0;
      const remaining = Math.max(0, current.remaining - elapsed);
      distanceLabel.style.visibility = current.phase === 'entering' || current.phase === 'arrow'
        ? 'hidden' : 'visible';
      if (wrapperRef.current) {
        const opacity = reducedMotion.matches ? 1
          : current.phase === 'entering' ? 1 - remaining / LOCATION_PREVIEW_DURATIONS.entering
          : current.phase === 'exiting' ? remaining / LOCATION_PREVIEW_DURATIONS.exiting
          : 1;
        wrapperRef.current.style.opacity = String(Math.max(0, Math.min(1, opacity)));
      }
      const progress = reducedMotion.matches ? 1
        : current.phase === 'entering' ? 0
        : current.phase === 'arrow' ? Math.max(0, Math.min(1, 1 - remaining / LOCATION_PREVIEW_DURATIONS.arrow))
        : 1;
      const projected = path.map((point) => map.project(point));
      const endpoints = [projected[0], projected[projected.length - 1]];
      const progressIndex = progress * (path.length - 1);
      const sections: L.Point[][] = [];
      for (let i = 0; i < path.length - 1 && i < progressIndex; i++) {
        const a = projected[i];
        const b = projected[i + 1];
        const fraction = Math.min(1, progressIndex - i);
        const current = a.add(b.subtract(a).multiplyBy(fraction));
        for (const [from, to] of outsideEndpoints(a, current, endpoints)) {
          const delta = current.subtract(a);
          const first = a.add(delta.multiplyBy(from));
          const last = a.add(delta.multiplyBy(to));
          const section = sections[sections.length - 1];
          if (section && section[section.length - 1].distanceTo(first) < 0.01) section.push(last);
          else sections.push([first, last]);
        }
      }
      const drawShaft = (shaft: L.Point[][]) => {
        const latLngs = shaft.map((section) => section.map((point) => map.unproject(point)));
        outline.setLatLngs(latLngs);
        line.setLatLngs(latLngs);
      };
      drawShaft(sections);
      const lastSection = sections[sections.length - 1];
      if (!lastSection || lastSection.length < 2) {
        arrowMarker.setOpacity(0);
        return;
      }
      const tip = lastSection[lastSection.length - 1];
      let before = lastSection[lastSection.length - 2];
      for (let i = lastSection.length - 2; i > 0 && before.distanceTo(tip) < 1; i--) before = lastSection[i - 1];
      if (before.distanceTo(tip) < 0.01) {
        arrowMarker.setOpacity(0);
        return;
      }
      const shaft = detachedShaft(sections, tip, before);
      if (!shaft) {
        arrowMarker.setOpacity(0);
        return;
      }
      drawShaft(shaft);
      arrowMarker.setLatLng(map.unproject(tip));
      arrowMarker.setOpacity(1);
      arrow.style.transformOrigin = '14px 4px';
      arrow.style.transform = `rotate(${Math.atan2(tip.x - before.x, before.y - tip.y)}rad)`;
    };
    updateDirectionRef.current = updateDirection;
    direction.addTo(map);
    map.on('zoomend moveend', updateDirection);

    const fit = () => {
      map.invalidateSize({ pan: false });
      const { x: width, y: height } = map.getSize();
      const area = visibleMapArea(width, height);
      setArea((previous) =>
        previous &&
        previous.left === area.left &&
        previous.top === area.top &&
        previous.right === area.right &&
        previous.bottom === area.bottom
          ? previous
          : area,
      );
      const attribution = map.attributionControl.getContainer();
      const corner = attribution?.parentElement;
      if (corner && attribution) {
        corner.style.right = `${width - area.right}px`;
        corner.style.bottom = `${height - area.bottom}px`;
        attribution.style.maxWidth = `${area.right - area.left}px`;
        attribution.style.whiteSpace = 'normal';
      }
      map.fitBounds(L.latLngBounds(path), {
        paddingTopLeft: [area.left + 45, area.top + 55],
        paddingBottomRight: [width - area.right + 45, height - area.bottom + 45],
        maxZoom: 14,
        animate: false,
      });
      updateDirection();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    const overlayPositions = new MutationObserver(fit);
    const observeOverlays = () => {
      overlayPositions.disconnect();
      document.querySelectorAll(OVERLAY_SELECTOR).forEach((element) => {
        observer.observe(element);
        overlayPositions.observe(element, { attributes: true, attributeFilter: ['class', 'style'] });
      });
    };
    observeOverlays();
    const overlayChanges = new MutationObserver((records) => {
      if (!records.some((record) => [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)].some(
        (node) => node instanceof Element && (node.matches(OVERLAY_SELECTOR) || node.querySelector(OVERLAY_SELECTOR)),
      ))) return;
      observeOverlays();
      fit();
    });
    overlayChanges.observe(document.body, { childList: true });
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target instanceof Element && event.target.matches(OVERLAY_SELECTOR)) fit();
    };
    document.addEventListener('transitionend', onTransitionEnd);
    fit();
    return () => {
      observer.disconnect();
      overlayPositions.disconnect();
      overlayChanges.disconnect();
      document.removeEventListener('transitionend', onTransitionEnd);
      map.off('zoomend moveend', updateDirection);
      updateDirectionRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [origin, destination, distance]);

  useLayoutEffect(() => {
    updateDirectionRef.current?.();
    onReady(preview);
    if (paused || (preview.phase !== 'arrow' && preview.phase !== 'entering' && preview.phase !== 'exiting')) return;
    let frame: number;
    const animate = () => {
      updateDirectionRef.current?.();
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [preview, paused, onReady]);

  const tiles = usePhotoMapTiles(mapRef, true);

  return (
    <div
      ref={wrapperRef}
      style={{ opacity: preview.phase === 'entering' ? 0 : 1 }}
      className="pointer-events-none fixed inset-0 z-10 isolate bg-stone-100"
    >
      <div
        ref={containerRef}
        role="img"
        aria-label={`Geodesic direction from A: ${origin.node.displayLabel} to B: ${destination.node.displayLabel}, ${distance}`}
        className="absolute inset-0"
      />
      {area && (tiles.loading || tiles.error) && (
        <p
          role="status"
          style={{ left: area.left + 4, top: area.top + 4 }}
          className="absolute z-1000 rounded bg-stone-900/90 px-2 py-1 text-xs text-white"
        >
          {tiles.error ? 'Map imagery unavailable.' : 'Loading map imagery...'}
        </p>
      )}
    </div>
  );
}

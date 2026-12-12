import { useLayoutEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import { usePhotoMapTiles } from '../photo-map/usePhotoMapTiles';
import type { LocationPreview } from './usePhotoTour';
import 'leaflet/dist/leaflet.css';

type Rectangle = { left: number; top: number; right: number; bottom: number };

const OVERLAY_SELECTOR =
  '#photo-tour-controls, figure[aria-label="Current journey photo"], [aria-label="Current photo capture time"]';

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
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const updateDirectionRef = useRef<(() => void) | null>(null);
  const previewRef = useRef(preview);
  const [area, setArea] = useState<Rectangle | null>(null);
  const { origin, destination } = preview;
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

    const start = L.latLng(origin.representativeLat, origin.representativeLng);
    const end = L.latLng(
      destination.representativeLat,
      destination.representativeLng +
        360 * Math.round((start.lng - destination.representativeLng) / 360),
    );
    const direction = L.layerGroup();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const endpoint = (point: L.LatLng, label: string, color: string) => {
      const marker = L.circleMarker(point, {
        radius: 16,
        color: '#ffffff',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
        interactive: false,
      }).addTo(direction);
      const text = document.createElement('span');
      text.textContent = label;
      marker
        .bindTooltip(text, {
          permanent: true,
          direction: 'top',
          offset: [0, -9],
          interactive: false,
        });
    };
    endpoint(start, `A: ${origin.displayLabel}`, '#0f766e');
    endpoint(end, `B: ${destination.displayLabel}`, '#b45309');
    const outline = L.polyline([start, start], {
      color: '#ffffff',
      weight: 9,
      opacity: 0.9,
      interactive: false,
    }).addTo(direction);
    const line = L.polyline([start, start], {
      color: '#0f766e', weight: 5, interactive: false,
    }).addTo(direction);
    const arrow = document.createElement('div');
    arrow.style.cssText =
      'width:0;height:0;border-left:10px solid transparent;border-right:10px solid transparent;border-bottom:20px solid #0f766e;filter:drop-shadow(0 0 2px white);';
    const arrowMarker = L.marker(start, {
      icon: L.divIcon({ html: arrow, className: '', iconSize: [20, 20], iconAnchor: [10, 10] }),
      interactive: false,
    }).addTo(direction);
    const updateDirection = () => {
      const current = previewRef.current;
      const elapsed = typeof current.activeSince === 'number' ? performance.now() - current.activeSince : 0;
      const progress = current.phase === 'overview' || reducedMotion.matches
        ? 1 : Math.max(0, Math.min(1, (6000 - current.remaining + elapsed) / 6000));
      const a = map.project(start);
      const b = map.project(end);
      const position = a.multiplyBy(1 - progress).add(b.multiplyBy(progress));
      const tip = map.unproject(position);
      outline.setLatLngs([start, tip]);
      line.setLatLngs([start, tip]);
      arrowMarker.setLatLng(tip);
      arrow.style.transform = `rotate(${Math.atan2(b.x - a.x, a.y - b.y)}rad)`;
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
      map.fitBounds(L.latLngBounds([start, end]), {
        paddingTopLeft: [area.left + 45, area.top + 55],
        paddingBottomRight: [width - area.right + 45, height - area.bottom + 45],
        maxZoom: 14,
        animate: false,
      });
      updateDirection();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    const observeOverlays = () => {
      document.querySelectorAll(OVERLAY_SELECTOR).forEach((element) => observer.observe(element));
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
      overlayChanges.disconnect();
      document.removeEventListener('transitionend', onTransitionEnd);
      map.off('zoomend moveend', updateDirection);
      updateDirectionRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [origin, destination]);

  useLayoutEffect(() => {
    updateDirectionRef.current?.();
    onReady(preview);
    if (paused || preview.phase !== 'arrow') return;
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
    <div className="pointer-events-none fixed inset-0 z-10 isolate bg-stone-100">
      <div
        ref={containerRef}
        role="img"
        aria-label={`Straight-line direction from A: ${origin.displayLabel} to B: ${destination.displayLabel}`}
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

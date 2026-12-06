import { useEffect, useMemo, useRef, useState } from 'react';
import { Cross1Icon, InfoCircledIcon } from '@radix-ui/react-icons';
import * as L from 'leaflet';
import type { PhotoRecord } from '@/photos/types';
import type { BBox } from '../terrain/_tile';
import { MAP_CATEGORIES, MAP_CATEGORY_LABELS, hasPhotoLocation } from './_photoMap';
import { createPhotoMapMarkers, MAX_SPREAD_PHOTOS } from './_photoMapMarkers';
import { usePhotoMapLayers } from './usePhotoMapLayers';
import { usePhotoMapTiles } from './usePhotoMapTiles';
import { Tooltip } from '@/_components/Tooltip';
import { ToggleSwitch } from '@/_components/ToggleSwitch';
import { Popover } from '@/_components/Popover';
import 'leaflet/dist/leaflet.css';

interface PhotoMapPanelProps {
  photos: PhotoRecord[];
  activePhotoId: string;
  osmBbox: BBox | null;
  onSelect: (photo: PhotoRecord) => void;
  onClose: () => void;
}

export function PhotoMapPanel({
  photos,
  activePhotoId,
  osmBbox,
  onSelect,
  onClose,
}: PhotoMapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<ReturnType<typeof createPhotoMapMarkers> | null>(null);
  const [showTiles, setShowTiles] = useState(false);
  const [showVectors, setShowVectors] = useState(true);
  const [blockedSpreadCount, setBlockedSpreadCount] = useState<number | null>(null);
  const locatedPhotos = useMemo(() => photos.filter(hasPhotoLocation), [photos]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      center: [0, 0],
      zoom: 2,
      minZoom: 1,
      maxZoom: 19,
      preferCanvas: true,
      zoomControl: false,
      attributionControl: true,
    });
    L.control.scale({
      position: 'bottomleft',
      metric: true,
      imperial: false,
      maxWidth: 100,
    }).addTo(map);
    map.attributionControl.addAttribution(
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    );
    for (const [pane, zIndex] of [
      ['natural_water', 210],
      ['waters', 220],
      ['highways', 230],
      ['labels', 350],
      ['places', 400],
      ['legs', 450],
      ['photos', 500],
    ] as const) {
      map.createPane(`photo-map-${pane}`).style.zIndex = String(zIndex);
    }
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const { loading: tilesLoading, error: tilesError } = usePhotoMapTiles(mapRef, showTiles);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = createPhotoMapMarkers(map, locatedPhotos, onSelect, setBlockedSpreadCount);
    markersRef.current = markers;
    return () => {
      markers.dispose();
      markersRef.current = null;
    };
  }, [locatedPhotos, onSelect]);

  useEffect(() => {
    markersRef.current?.setActive(activePhotoId);
  }, [activePhotoId, locatedPhotos, onSelect]);

  const { results, bboxKey, pending, failures, featureCount, retry } = usePhotoMapLayers(
    mapRef,
    osmBbox,
    showVectors,
  );
  const invalidCount = photos.length - locatedPhotos.length;
  const activeHasLocation = locatedPhotos.some((photo) => photo.id === activePhotoId);

  return (
    <aside
      id="photo-map-panel"
      data-photo-map
      aria-label="Chip photo map"
      className="flex w-150 shrink-0 flex-col border-r border-white/10 bg-stone-800/80 text-xs text-jade-text"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 p-3">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-white">Photo map</h3>
          <Popover
            title="Photo map guide"
            content={
              <>
                <p>
                  Hover or focus filled dots to reveal cameras. Click a group count to zoom in.
                  Only groups of up to {MAX_SPREAD_PHOTOS} photos can spread. Click the expanded
                  group count to collapse it.
                </p>
                <p>
                  Hollow rings: exact locations (not clickable). Solid dots: selectable photos. Amber fills
                  and dashed connector lines: spread photos.
                </p>
              </>
            }
          >
            <button
              type="button"
              aria-label="Photo map guide"
              className="flex size-7 cursor-pointer items-center justify-center text-white/70 hover:text-white focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <InfoCircledIcon aria-hidden="true" />
            </button>
          </Popover>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => markersRef.current?.fitAll()}
            disabled={!locatedPhotos.length}
            className="cursor-pointer rounded border border-white/20 px-2 py-1 text-white hover:bg-white/10 disabled:cursor-default disabled:opacity-40"
          >
            Fit all
          </button>
          <Tooltip label="Toggle OpenTopoMap raster tiles">
            <ToggleSwitch
              label="Tiles"
              checked={showTiles}
              onCheckedChange={setShowTiles}
              className="text-white"
            />
          </Tooltip>
          <Tooltip label="Toggle OpenStreetMap vectors and labels">
            <ToggleSwitch
              label="Vectors"
              checked={showVectors}
              onCheckedChange={setShowVectors}
              className="text-white"
            />
          </Tooltip>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo map"
            className="cursor-pointer text-white/70 hover:text-white"
          >
            <Cross1Icon />
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        aria-label="Photo locations"
        className="relative isolate min-h-40 flex-1 bg-white!"
      />
      <div
        className="max-h-44 shrink-0 space-y-1 overflow-y-auto border-t border-white/10 p-3 text-white/70"
        aria-live="polite"
      >
        <p>{locatedPhotos.length} photo locations.</p>
        {blockedSpreadCount !== null && (
          <p role="status" className="text-amber-200">
            Zoom limit reached for {blockedSpreadCount} overlapping photos. Groups above{' '}
            {MAX_SPREAD_PHOTOS} photos stay grouped. Select a photo from the filmstrip.
          </p>
        )}
        {showTiles && tilesLoading && <p role="status">Loading OpenTopoMap tiles...</p>}
        {showTiles && tilesError && (
          <p className="text-amber-200">
            Some OpenTopoMap tiles failed to load. Toggle Tiles off and on to retry.
          </p>
        )}
        {!locatedPhotos.length && <p>No photos have valid coordinates.</p>}
        {invalidCount > 0 && (
          <p>
            {invalidCount} photos have invalid coordinates and remain available in the filmstrip.
          </p>
        )}
        {locatedPhotos.length > 0 && !activeHasLocation && (
          <p>The selected photo has no valid map location.</p>
        )}
        {showVectors && !bboxKey && (
          <p>OSM vector bounds are unavailable. Vector data was not requested.</p>
        )}
        {pending > 0 && <p role="status">Loading {pending} OSM layers...</p>}
        {showVectors &&
          bboxKey &&
          pending === 0 &&
          featureCount === 0 &&
          failures.length < MAP_CATEGORIES.length && (
            <p>No loaded OSM features returned for this chip.</p>
          )}
        {failures.map((category) => (
          <p key={category} className="text-amber-200">
            {MAP_CATEGORY_LABELS[category]}: {results[category]?.error}
          </p>
        ))}
        {failures.length > 0 && (
          <button type="button" onClick={retry} className="cursor-pointer underline text-amber-200">
            Retry failed layers
          </button>
        )}
      </div>
    </aside>
  );
}

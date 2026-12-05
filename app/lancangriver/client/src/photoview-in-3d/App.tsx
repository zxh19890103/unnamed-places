import { useEffect, useRef, useState } from 'react';
import {
  DownloadIcon,
  EnterFullScreenIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  GlobeIcon,
  ImageIcon,
  LayersIcon,
  MoveIcon,
  RowsIcon,
  SewingPinIcon,
  SymbolIcon,
  TargetIcon,
} from '@radix-ui/react-icons';
import type {
  JourneyBuildResult,
  JourneyDayNode,
  JourneyGeoNode,
  JourneyPhotosCapacities,
  PhotoChipSelection,
  PhotoRecord,
} from '@/photos/types';
import { createGeoNodeFromChip } from '@/photos/chips';
import { JourneyPanel } from '@/photos/JourneyPanel';
import '@/styles.css';

import { PhotoviewViewer, type VectorLayerName } from './_viewer.js';
import { LoadFlatMap, LoadLatlngSyncMap } from './_map.js';
import { OsmJobsCreate } from './_osm.js';
import { Button, IconButton, Popover, ToggleSwitch, Tooltip } from '@/_components';
import { downloadScenePng } from './print';
import { PhotoModal } from './PhotoModal';
import { sortPhotosByTime } from './_photoTime';
import { MARKER_TIME_COLORS, NIGHT_MARKER_COLOR, UNKNOWN_MARKER_COLOR } from './_photoMarkerColors';
import type { BBox } from './_tile';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewer, setViewer] = useState<PhotoviewViewer | null>(null);
  const [controlsMode, setControlsMode] = useState<'orbit' | 'map'>('orbit');
  const printAbortRef = useRef<AbortController | null>(null);
  const [printProgress, setPrintProgress] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoState, setPhotoState] = useState({
    selected: false,
    requested: false,
    loading: false,
    visible: false,
  });

  const [currentGeoNode, setCurrentGeoNode] = useState<JourneyGeoNode>(null);
  const [currentPhoto, setCurrentPhoto] = useState<PhotoRecord>(null);
  const [result, setResult] = useState<JourneyBuildResult>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalActivePhoto, setModalActivePhoto] = useState<PhotoRecord | null>(null);
  const [modalPhotos, setModalPhotos] = useState<PhotoRecord[]>([]);
  const [modalOsmBbox, setModalOsmBbox] = useState<BBox | null>(null);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const instance = new PhotoviewViewer(mountEl);
    setViewer(instance);

    const handleSelected = (e: { photo: PhotoRecord | null }) => {
      setCurrentPhoto(e.photo);
      setPhotoError(null);
    };
    const handlePhotoFailed = (e: { message: string }) => setPhotoError(e.message);
    const handlePhotoLoading = (e: { photo: PhotoRecord | null }) => {
      if (e.photo) setPhotoError(null);
    };
    const handlePhotoUpdate = () => {
      const manager = instance.photosManager;
      setPhotoState({
        selected: !!manager.selectedPhoto,
        requested: manager.photoRequested,
        loading: manager.photoLoading,
        visible: !!manager.selected?.original?.visible,
      });
    };

    instance.photosManager.addEventListener('photoSelected', handleSelected);
    instance.photosManager.addEventListener('photoFailed', handlePhotoFailed);
    instance.photosManager.addEventListener('photoLoadingChanged', handlePhotoLoading);
    instance.photosManager.addEventListener('update', handlePhotoUpdate);

    return () => {
      instance.photosManager.removeEventListener('photoSelected', handleSelected);
      instance.photosManager.removeEventListener('photoFailed', handlePhotoFailed);
      instance.photosManager.removeEventListener('photoLoadingChanged', handlePhotoLoading);
      instance.photosManager.removeEventListener('update', handlePhotoUpdate);
      printAbortRef.current?.abort();
      instance.dispose();
      setViewer(null);
    };
  }, []);

  const handlePrint = async () => {
    if (!viewer || printAbortRef.current) return;
    const controller = new AbortController();
    printAbortRef.current = controller;
    setPrintError(null);
    setPrintProgress('Preparing A2 PNG...');
    try {
      await downloadScenePng(viewer, controller.signal, setPrintProgress);
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error('Failed to export scene PNG:', error);
        setPrintError(error instanceof Error ? error.message : 'Image export failed.');
      }
    } finally {
      printAbortRef.current = null;
      setPrintProgress(null);
    }
  };

  const handlePhotoSelect = (photo: PhotoRecord, _geoNode: JourneyGeoNode) => {
    setPhotoError(null);
    setCurrentPhoto(photo);
    viewer?.selectPhoto(photo);
  };

  const handleGeoOpen = async (geoNode: JourneyGeoNode) => {
    setPhotoError(null);
    setCurrentGeoNode(geoNode);
    await viewer?.openGeoNode(geoNode);
  };

  const handleGeoOpenByKey = (key: string) => {
    const node = result?.geoNodes.find((n) => n.chipKey === key);
    if (node) {
      handleGeoOpen(node);
    }
  };

  const handlePhotoChipSelect = (selection: PhotoChipSelection) => {
    if (!result?.lodHierarchy) {
      handleGeoOpenByKey(selection.chipId);
      return;
    }

    if (
      result.lodHierarchy.revision &&
      selection.revision &&
      result.lodHierarchy.revision !== selection.revision
    ) {
      console.warn('Ignoring stale photo-chip selection from outdated revision');
      return;
    }

    const { chipId, selectionType, photoIds, representativePhotoId } = selection;
    const photos: PhotoRecord[] = [];
    for (const id of photoIds) {
      const p = result.lodHierarchy.photoMap.get(id);
      if (p) photos.push(p);
    }
    if (photos.length === 0) return;

    const chip = result.lodHierarchy.allChips.get(chipId);
    const fallbackChip = {
      id: chipId,
      level: 0,
      x: 0,
      y: 0,
      parentId: null,
      childIds: [],
      photoCount: photos.length,
      representativePhotoId,
      representativeLat: selection.representativeLat,
      representativeLng: selection.representativeLng,
      bounds: {
        minLat: selection.representativeLat,
        maxLat: selection.representativeLat,
        minLng: selection.representativeLng,
        maxLng: selection.representativeLng,
      },
    };

    const geoNode = createGeoNodeFromChip(chip ?? fallbackChip, photos);
    handleGeoOpen(geoNode);

    if (selectionType === 'single-photo') {
      const targetPhoto = result.lodHierarchy.photoMap.get(representativePhotoId) ?? photos[0];
      if (targetPhoto) {
        handlePhotoSelect(targetPhoto, geoNode);
      }
    }
  };

  const handleGeoClose = () => {
    setPhotoError(null);
    setIsModalOpen(false);
    setModalActivePhoto(null);
    setModalPhotos([]);
    setModalOsmBbox(null);
    setCurrentGeoNode(null);
    viewer?.closeGeoNode();
  };

  const nodePhotos = currentGeoNode?.photos ?? [];
  const availablePhotos = currentGeoNode ? nodePhotos : (result?.records ?? []);
  const hasAvailablePhotos = availablePhotos.length > 0;

  const handleOpenPhotoModal = () => {
    if (!hasAvailablePhotos) return;
    const photos = [...availablePhotos];
    const initialPhoto = currentGeoNode ? photos[0] : sortPhotosByTime(photos)[0];
    const bbox = currentGeoNode ? viewer?.tileGrid?.bbox : null;
    setModalOsmBbox(bbox ? { ...bbox } : null);
    setModalPhotos(photos);
    setModalActivePhoto(initialPhoto);
    setIsModalOpen(true);
  };

  const [isLocating, setIsLocating] = useState(false);

  const handleCurrentGeo = () => {
    if (!viewer) return;

    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const { latitude, longitude } = position.coords;
        handleGeoClose();
        viewer.renderAtLatLng({ lat: latitude, lng: longitude });
      },
      (error) => {
        setIsLocating(false);
        console.warn('Geolocation error:', error);
        alert(`Failed to get current location: ${error.message}`);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  const [cloudsVisible, setCloudsVisible] = useState(true);

  useEffect(() => {
    viewer?.setCloudsEnabled(cloudsVisible);
  }, [viewer, cloudsVisible]);

  const [vectorLayersVisible, setVectorLayersVisible] = useState<
    Record<VectorLayerName, boolean>
  >({
    roads: false,
    waterways: false,
    naturalWater: false,
    places: false,
  });

  const toggleClouds = () => {
    if (!viewer) return;
    setCloudsVisible((previous) => !previous);
  };

  const toggleVectorLayer = (layer: VectorLayerName) => {
    setVectorLayersVisible((previous) => ({ ...previous, [layer]: !previous[layer] }));
  };

  useEffect(() => {
    if (!viewer) return;
    (Object.keys(vectorLayersVisible) as VectorLayerName[]).forEach((layer) => {
      viewer.setVectorLayerVisible(layer, vectorLayersVisible[layer]);
    });
  }, [viewer, vectorLayersVisible]);

  const switchToOrbitCtrls = () => {
    viewer?.switchControls('orbit');
    setControlsMode('orbit');
  };

  const switchToMapCtrls = () => {
    viewer?.switchControls('map');
    setControlsMode('map');
  };

  const capacities: JourneyPhotosCapacities = {
    scene: (viewer?.scene ?? null) as any,
    photo: currentPhoto,
    geoNode: currentGeoNode,
    onDaySelect: (_day: JourneyDayNode) => {},
    onGeoOpen: handleGeoOpen,
    onGeoClose: handleGeoClose,
    onPhotoSelect: handlePhotoSelect,
    onLoaded: (journey) => {
      printAbortRef.current?.abort();
      handleGeoClose();
      setCurrentPhoto(null);
      setResult(journey);
    },
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-jade-foundation">
      <div className="contents" inert={printProgress !== null}>
        <div ref={mountRef} className="h-full w-full" aria-label="Photo view in 3D scene" />

        {photoState.loading && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="pointer-events-none fixed left-1/2 top-4 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-jade-border-soft bg-jade-panel px-3 py-2 text-sm text-jade-text shadow-lg"
          >
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-jade-border-soft border-t-jade-river motion-reduce:animate-none"
            />
            Loading photo...
          </div>
        )}

        <div className="pointer-events-auto fixed right-4 top-4 z-20">
          <JourneyPanel motions={false} byDay={false} capacities={capacities} />
        </div>

        <div
          role="group"
          aria-label="3D map controls"
          className="fixed bottom-36 left-1/2 z-20 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/20 bg-slate-950/95 p-1.5 shadow-2xl backdrop-blur-md sm:bottom-20 xl:bottom-4"
        >
          <Tooltip label="Orbit">
            <button
              type="button"
              onClick={switchToOrbitCtrls}
              aria-label="Orbit"
              aria-pressed={controlsMode === 'orbit'}
              className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${controlsMode === 'orbit' ? 'bg-emerald-300 text-slate-950' : 'text-white hover:bg-white/15'}`}
            >
              <GlobeIcon className="size-5" aria-hidden="true" />
            </button>
          </Tooltip>
          <Tooltip label="Map">
            <button
              type="button"
              onClick={switchToMapCtrls}
              aria-label="Map"
              aria-pressed={controlsMode === 'map'}
              className={`flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${controlsMode === 'map' ? 'bg-emerald-300 text-slate-950' : 'text-white hover:bg-white/15'}`}
            >
              <MoveIcon className="size-5" aria-hidden="true" />
            </button>
          </Tooltip>
          <Popover
            title="Layers"
            side="top"
            align="center"
            width={160}
            content={
              <>
                <Tooltip label="Clouds" side="left">
                  <ToggleSwitch
                    label="Clouds"
                    icon={
                      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 20 10a4 4 0 0 1-1 8Z" />
                      </svg>
                    }
                    checked={cloudsVisible}
                    onCheckedChange={toggleClouds}
                    className="flex w-full justify-between text-jade-text"
                  />
                </Tooltip>
                {(
                  [
                    ['roads', 'Roads', <RowsIcon className="size-5" />],
                    ['waterways', 'Waterways', <SymbolIcon className="size-5" />],
                    ['naturalWater', 'Natural', (
                      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M2 7q2.5-3 5 0t5 0t5 0t5 0M2 12q2.5-3 5 0t5 0t5 0t5 0M2 17q2.5-3 5 0t5 0t5 0t5 0" />
                      </svg>
                    )],
                    ['places', 'Places', <SewingPinIcon className="size-5" />],
                  ] as const
                ).map(([layer, label, icon]) => (
                  <Tooltip key={layer} label={label} side="left">
                    <ToggleSwitch
                      label={label}
                      icon={icon}
                      checked={vectorLayersVisible[layer]}
                      onCheckedChange={() => toggleVectorLayer(layer)}
                      className="flex w-full justify-between text-jade-text"
                    />
                  </Tooltip>
                ))}
              </>
            }
          >
            <button
              type="button"
              aria-label="Layers"
              className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <LayersIcon className="size-5" aria-hidden="true" />
            </button>
          </Popover>
        </div>

        <div
          role="group"
          aria-label="Photo view actions"
          className="fixed left-4 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-3"
        >
          <Tooltip label={isLocating ? 'Locating...' : 'Current location'} side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label={isLocating ? 'Locating...' : 'Current location'}
                disabled={!viewer || isLocating}
                onClick={handleCurrentGeo}
              >
                <TargetIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip label={photoState.requested ? 'Hide photo' : 'Show photo'} side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="Photo visibility"
                aria-pressed={photoState.requested}
                disabled={!viewer || !photoState.selected}
                onClick={() => {
                  if (photoState.requested) viewer?.photosManager.hidePhoto();
                  else void viewer?.photosManager.showPhoto();
                }}
              >
                {photoState.requested
                  ? <EyeOpenIcon className="size-5" aria-hidden="true" />
                  : <EyeClosedIcon className="size-5" aria-hidden="true" />}
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip label="Focus photo" side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="Focus photo"
                disabled={!viewer || !photoState.visible}
                onClick={() => viewer?.focusPhoto()}
              >
                <EnterFullScreenIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip
            label={
              hasAvailablePhotos
                ? `View Original Photo (${availablePhotos.length}) — ${currentGeoNode ? 'Selected chip' : 'All loaded photos'}`
                : 'View Original Photo — No photos available'
            }
            side="right"
          >
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="View Original Photo"
                disabled={!hasAvailablePhotos}
                onClick={handleOpenPhotoModal}
              >
                <ImageIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip label="Export A2 PNG" side="right">
            <span className="inline-flex">
              <IconButton
                size="lg"
                aria-label="Export A2 PNG"
                disabled={!viewer || printProgress !== null}
                onClick={handlePrint}
              >
                <DownloadIcon className="size-5" aria-hidden="true" />
              </IconButton>
            </span>
          </Tooltip>
          {result && (
            <LoadFlatMap
              data={result}
              onChipKeySelect={handleGeoOpenByKey}
              onPhotoChipSelect={handlePhotoChipSelect}
            />
          )}
          {viewer && <OsmJobsCreate viewer={viewer} />}
        </div>

        {currentGeoNode && (
          <div
            className="fixed bottom-36 left-20 z-10 w-64 rounded-xl border border-white/20 bg-slate-950/95 p-3 text-xs text-white shadow-xl sm:bottom-20"
            role="group"
            aria-label="Photo marker capture time legend"
          >
            <p className="mb-2 font-medium">Time between sunrise and sunset</p>
            <div
              className="h-2 rounded-full"
              style={{
                backgroundImage: `linear-gradient(to right, ${MARKER_TIME_COLORS.join(', ')})`,
              }}
              aria-hidden="true"
            />
            <div className="mt-1 flex justify-between text-slate-200">
              <span>Sunrise</span>
              <span>Midpoint</span>
              <span>Sunset</span>
            </div>
            <div className="mt-2 flex gap-4 text-slate-200">
              <span className="flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: NIGHT_MARKER_COLOR }}
                />
                Outside range
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: UNKNOWN_MARKER_COLOR }}
                />
                Unavailable
              </span>
            </div>
          </div>
        )}

        <div className="fixed left-4 top-4 z-30">
          {viewer && (
            <LoadLatlngSyncMap latlngReader={viewer.readLatLng} controls={viewer.currentControls} />
          )}
        </div>

        {(printError || photoError) && (
          <div className="fixed bottom-4 right-4 z-20 max-w-sm space-y-2">
            {printError && (
              <p role="alert" className="rounded-lg bg-jade-panel p-3 text-sm text-jade-error">
                {printError}
              </p>
            )}
            {photoError && (
              <p role="alert" className="rounded-lg bg-jade-panel p-3 text-sm text-jade-error">
                {photoError}
              </p>
            )}
          </div>
        )}
      </div>

      {printProgress !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-jade-foundation/95"
          role="dialog"
          aria-modal="true"
          aria-label="Exporting scene"
          onKeyDown={(event) => {
            if (event.key === 'Escape') printAbortRef.current?.abort();
          }}
        >
          <div className="space-y-4 rounded-2xl border border-slate-700 bg-jade-panel p-6 text-center">
            <h2 className="font-share-tech-mono text-lg">A2 landscape PNG</h2>
            <p role="status" className="text-sm">
              {printProgress}
            </p>
            <Button autoFocus onClick={() => printAbortRef.current?.abort()}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {isModalOpen && modalActivePhoto && (
        <PhotoModal
          photo={modalActivePhoto}
          photos={modalPhotos}
          osmBbox={modalOsmBbox}
          onClose={() => {
            setIsModalOpen(false);
            setModalActivePhoto(null);
            setModalPhotos([]);
            setModalOsmBbox(null);
          }}
        />
      )}
    </div>
  );
}

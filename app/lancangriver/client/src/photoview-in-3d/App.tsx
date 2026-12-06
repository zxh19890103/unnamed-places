import { useRef, useState } from 'react';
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

import { LoadLatlngSyncMap } from './_map.js';
import { Button } from '@/_components';
import { downloadScenePng } from './print';
import { PhotoModal } from './PhotoModal';
import { sortPhotosByTime } from './_photoTime';
import type { BBox } from './_tile';
import { MapControlsBar } from './controls/MapControlsBar';
import { PhotoActions } from './controls/PhotoActions';
import { CaptureTimeLegend } from './controls/CaptureTimeLegend';
import { usePhotoViewer } from './usePhotoViewer';

export default function App() {
  const printAbortRef = useRef<AbortController | null>(null);
  const { mountRef, viewer, currentPhoto, setCurrentPhoto, photoError, setPhotoError, photoState } =
    usePhotoViewer(printAbortRef);
  const [controlsMode, setControlsMode] = useState<'orbit' | 'map'>('orbit');
  const [printProgress, setPrintProgress] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  const [currentGeoNode, setCurrentGeoNode] = useState<JourneyGeoNode>(null);
  const [result, setResult] = useState<JourneyBuildResult>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalActivePhoto, setModalActivePhoto] = useState<PhotoRecord | null>(null);
  const [modalPhotos, setModalPhotos] = useState<PhotoRecord[]>([]);
  const [modalOsmBbox, setModalOsmBbox] = useState<BBox | null>(null);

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

  const switchControls = (mode: 'orbit' | 'map') => {
    viewer?.switchControls(mode);
    setControlsMode(mode);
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

        <MapControlsBar
          viewer={viewer}
          controlsMode={controlsMode}
          onControlsModeChange={switchControls}
        />
        <PhotoActions
          viewer={viewer}
          photoState={photoState}
          isLocating={isLocating}
          photoCount={availablePhotos.length}
          hasCurrentGeoNode={!!currentGeoNode}
          isPrinting={printProgress !== null}
          result={result}
          onCurrentGeo={handleCurrentGeo}
          onOpenPhotoModal={handleOpenPhotoModal}
          onPrint={handlePrint}
          onGeoOpenByKey={handleGeoOpenByKey}
          onPhotoChipSelect={handlePhotoChipSelect}
        />
        {currentGeoNode && <CaptureTimeLegend />}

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

import { useEffect, useRef, useState } from 'react';
import tzLookup from 'tz-lookup';
import type { PhotoRecord } from '@/photos/types';
import { JourneyPanel } from '@/photos/JourneyPanel';
import '@/styles.css';

import { LoadLatlngSyncMap } from './controls/_map.js';
import { Button } from '@/_components';
import { downloadScenePng } from './print';
import { PhotoModal } from './photo-modal/PhotoModal';
import { sortPhotosByTime } from './photo-utils/_photoTime';
import type { BBox } from './terrain/_tile';
import { MapControlsBar } from './controls/MapControlsBar';
import { PhotoActions } from './controls/PhotoActions';
import { CaptureTimeLegend } from './controls/CaptureTimeLegend';
import { usePhotoViewer } from './viewer/usePhotoViewer';
import { usePhotoJourney } from './usePhotoJourney';
import { PhotoMarkerPreview } from './photos/PhotoMarkerPreview';
import { PhotoTour } from './photo-tour/PhotoTour';
import { ExploreLocationInfo } from './ExploreLocationInfo';
import { EXPLORE_LOCATIONS, type ExploreLocation } from './_exploreLocations';
import type { LatLng } from './terrain/_tile';
import { useSceneWeather } from './environment/useSceneWeather';

export default function App() {
  const printAbortRef = useRef<AbortController | null>(null);
  const {
    mountRef,
    viewer,
    currentPhoto,
    setCurrentPhoto,
    photoError,
    setPhotoError,
    photoState,
    photoMarkerPreview,
    videoPlaybackPrompt,
  } = usePhotoViewer(printAbortRef);
  const [controlsMode, setControlsMode] = useState<'orbit' | 'map'>('orbit');
  const [printProgress, setPrintProgress] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [isTourActive, setIsTourActive] = useState(false);
  const [tourPhoto, setTourPhoto] = useState<PhotoRecord | null>(null);
  const [isTourMinimized, setIsTourMinimized] = useState(false);
  const weather = useSceneWeather(viewer, isTourActive, tourPhoto);
  const [currentTimeSunlight, setCurrentTimeSunlight] = useState(false);
  const [sunlightClock, setSunlightClock] = useState<{
    label: string;
    instant: string;
    timeZone: string;
  } | null>(null);
  const [exploreLocation, setExploreLocation] = useState<ExploreLocation | null>(
    EXPLORE_LOCATIONS[0],
  );

  useEffect(() => {
    if (!viewer || !currentTimeSunlight) return;
    let timer: number | undefined;
    const updateSunlight = () => {
      window.clearTimeout(timer);
      try {
        const location = viewer.tileGrid?.chip;
        if (!location) throw new Error('Current sunlight requires a scene location.');
        const instant = new Date();
        const timeZone = tzLookup(location.lat, location.lng);
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          day: 'numeric',
          month: 'numeric',
        }).formatToParts(instant);
        const part = (type: Intl.DateTimeFormatPartTypes) => {
          const value = parts.find((item) => item.type === type)?.value;
          if (!value) throw new Error(`Could not format local ${type}.`);
          return value;
        };
        viewer.setCurrentTimeSunlight(true, instant);
        setSunlightClock({
          label: `${part('hour')}:${part('minute')} ${Number(part('day'))}/${Number(part('month'))}`,
          instant: instant.toISOString(),
          timeZone,
        });
        timer = window.setTimeout(updateSunlight, 60_000 - (Date.now() % 60_000));
      } catch (error) {
        console.error('Failed to update current-time sunlight:', error);
        setPhotoError(
          error instanceof Error ? error.message : 'Could not update current-time sunlight.',
        );
        setCurrentTimeSunlight(false);
      }
    };
    const handleVisibility = () => {
      if (!document.hidden) updateSunlight();
    };
    viewer.addEventListener('locationChanged', updateSunlight);
    document.addEventListener('visibilitychange', handleVisibility);
    updateSunlight();
    return () => {
      window.clearTimeout(timer);
      viewer.removeEventListener('locationChanged', updateSunlight);
      document.removeEventListener('visibilitychange', handleVisibility);
      viewer.setCurrentTimeSunlight(false);
    };
  }, [viewer, currentTimeSunlight, setPhotoError]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalActivePhoto, setModalActivePhoto] = useState<PhotoRecord | null>(null);
  const [modalPhotos, setModalPhotos] = useState<PhotoRecord[]>([]);
  const [modalOsmBbox, setModalOsmBbox] = useState<BBox | null>(null);

  const closePhotoModal = () => {
    setIsModalOpen(false);
    setModalActivePhoto(null);
    setModalPhotos([]);
    setModalOsmBbox(null);
  };

  const {
    currentGeoNode,
    result,
    availablePhotos,
    handleGeoOpen,
    handleGeoClose,
    handleGeoOpenByKey,
    handlePhotoChipSelect,
    capacities,
  } = usePhotoJourney({
    viewer,
    currentPhoto,
    setCurrentPhoto,
    setPhotoError,
    closePhotoModal,
    onJourneyReload: () => printAbortRef.current?.abort(),
    onGeoOpen: () => setExploreLocation(null),
  });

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

  const photoOnlyRecords = availablePhotos.filter((photo) => photo.mediaType !== 'video');
  const hasAvailablePhotos = photoOnlyRecords.length > 0;

  const handleOpenPhotoModal = () => {
    if (!hasAvailablePhotos) return;
    const photos = [...photoOnlyRecords];
    const initialPhoto = currentGeoNode ? photos[0] : sortPhotosByTime(photos)[0];
    const bbox = currentGeoNode ? viewer?.tileGrid?.bbox : null;
    setModalOsmBbox(bbox ? { ...bbox } : null);
    setModalPhotos(photos);
    setModalActivePhoto(initialPhoto);
    setIsModalOpen(true);
  };

  const [isLocating, setIsLocating] = useState(false);

  const navigateToLocation = (location: LatLng, preserveCamera = false) => {
    if (!viewer) return;
    handleGeoClose();
    viewer.renderAtLatLng(location, { preserveCamera });
  };

  const handleExploreSelect = (location: ExploreLocation) => {
    if (!viewer) return;
    navigateToLocation(location, true);
    setExploreLocation(location);
  };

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
        navigateToLocation({ lat: latitude, lng: longitude });
        setExploreLocation(null);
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

  const showExploreInfo =
    viewer &&
    exploreLocation &&
    !currentGeoNode &&
    !isTourActive &&
    !isModalOpen &&
    printProgress === null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-jade-foundation">
      <div className="contents" inert={printProgress !== null}>
        <div ref={mountRef} className="h-full w-full" aria-label="Photo view in 3D scene" />

        {photoMarkerPreview && (
          <PhotoMarkerPreview
            key={photoMarkerPreview.key}
            preview={photoMarkerPreview}
            onSelect={(photo) => viewer?.selectPhoto(photo, 'marker')}
            onDismiss={(event) => viewer?.dismissMarkerPreview(event)}
            onPointerEnter={() => viewer?.enterMarkerPreview()}
            onPointerLeave={() => viewer?.leaveMarkerPreview()}
          />
        )}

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
            Loading {currentPhoto?.mediaType === 'video' ? 'video' : 'photo'}...
          </div>
        )}

        {videoPlaybackPrompt && currentPhoto?.mediaType === 'video' && !isTourActive && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto fixed bottom-6 left-1/2 z-40 -translate-x-1/2"
          >
            <Button onClick={() => viewer?.photosManager.playSelectedVideo()}>
              Play video with sound
            </Button>
          </div>
        )}

        <div
          hidden={isTourActive}
          className={`pointer-events-auto fixed right-4 top-4 z-20 ${
            showExploreInfo
              ? '[&>section]:flex [&>section]:max-h-[45dvh] [&>section]:flex-col [&>section>div]:shrink-0 [&>section>div.overflow-auto]:min-h-0 [&>section>div.overflow-auto]:shrink'
              : 'max-sm:[&>section>div.overflow-auto]:max-h-[calc(100dvh-14rem)]'
          }`}
        >
          <JourneyPanel motions={false} byDay={false} slateSelection capacities={capacities} />
        </div>

        <MapControlsBar
          hidden={isTourMinimized}
          viewer={viewer}
          controlsMode={controlsMode}
          onControlsModeChange={switchControls}
          weather={weather.mode}
          onWeatherChange={weather.setManualMode}
          exploreHidden={isTourActive || isModalOpen || printProgress !== null}
          exploreLocation={exploreLocation}
          onExploreSelect={handleExploreSelect}
        />

        <PhotoActions
          hidden={isTourMinimized}
          viewer={viewer}
          photoState={photoState}
          selectedMediaType={currentPhoto?.mediaType ?? null}
          isLocating={isLocating}
          photoCount={photoOnlyRecords.length}
          hasCurrentGeoNode={!!currentGeoNode}
          isPrinting={printProgress !== null}
          disabled={isTourActive}
          currentTimeSunlight={currentTimeSunlight}
          automaticWeather={weather.currentWeatherEnabled}
          sunlightClock={sunlightClock}
          result={result}
          onCurrentGeo={handleCurrentGeo}
          onToggleAutomaticWeather={weather.toggleAutomatic}
          onToggleCurrentTimeSunlight={() => {
            setPhotoError(null);
            setSunlightClock(null);
            setCurrentTimeSunlight((previous) => !previous);
          }}
          onOpenPhotoModal={handleOpenPhotoModal}
          onPrint={handlePrint}
          onGeoOpenByKey={handleGeoOpenByKey}
          onPhotoChipSelect={handlePhotoChipSelect}
        >
          {viewer && (
            <PhotoTour
              viewer={viewer}
              geoNode={currentGeoNode}
              journey={result}
              onOpenGeoNode={handleGeoOpen}
              blocked={isModalOpen || printProgress !== null}
              onActiveChange={setIsTourActive}
              onMinimizedChange={setIsTourMinimized}
              onTourPhotoChange={setTourPhoto}
              photoWeatherEnabled={weather.photoWeatherEnabled}
              onPhotoWeatherChange={weather.setPhotoWeatherEnabled}
            />
          )}
        </PhotoActions>

        {currentGeoNode && !isTourMinimized && <CaptureTimeLegend />}

        <div className="fixed left-4 top-4 z-30">
          {viewer && !isTourMinimized && (
            <LoadLatlngSyncMap
              disabled={isTourActive}
              latlngReader={viewer.readLatLng}
              controls={viewer.currentControls}
            />
          )}
        </div>

        {(printError || photoError || showExploreInfo || weather.mode === 'auto') && (
          <div className="pointer-events-none fixed bottom-[16px] right-[16px] z-45 flex max-h-[45dvh] w-[352px] max-w-[calc(100vw-96px)] flex-col gap-2">
            {(printError || photoError) && (
              <div className="pointer-events-auto max-h-[25dvh] shrink-0 space-y-2 overflow-y-auto wrap-break-word">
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
            {weather.mode === 'auto' && (
              <div className="pointer-events-auto rounded-lg bg-jade-panel p-3 text-xs text-jade-text shadow-lg">
                <p role="status" aria-live="polite">
                  {weather.status.kind === 'loading' && `Loading ${weather.status.source === 'photo' ? 'photo-time' : 'current'} weather; scene unchanged.`}
                  {weather.status.kind === 'error' && `Weather unavailable: ${weather.status.message} Scene unchanged.`}
                  {weather.status.kind === 'ready' && `Estimated ${weather.status.source === 'photo' ? 'photo-time' : 'current'} weather: ${weather.status.sample.weather === 'overcast' ? 'rain / thunderstorm' : 'clear / cloudy'}, ${weather.status.sample.cloudCover}% cloud cover (${new Date(weather.status.sample.time).toISOString().replace('T', ' ').slice(0, 16)} UTC).${[45, 48].includes(weather.status.sample.weatherCode) ? ' Fog is approximated with haze.' : ''}${weather.status.sample.unsupportedCondition ? ' Snow is not rendered.' : ''}`}
                </p>
                {weather.coverage && weather.status.kind === 'ready' &&
                  weather.status.sample.weather === 'sunny' && (
                  <p>
                    Estimated sprite coverage at terrain center: {weather.coverage.measured.toFixed(1)}%
                    {' '}(target {weather.coverage.target.toFixed(1)}%).
                  </p>
                )}
                {weather.coverageError && weather.status.kind === 'ready' &&
                  weather.status.sample.weather === 'sunny' && (
                  <p>Cloud sprites unavailable: {weather.coverageError}</p>
                )}
                Weather data by{' '}
                <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                  Open-Meteo
                </a>{' '}
                (<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)
              </div>
            )}
            {showExploreInfo && <ExploreLocationInfo location={exploreLocation} />}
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
          onClose={closePhotoModal}
        />
      )}
    </div>
  );
}

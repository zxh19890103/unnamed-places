import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross1Icon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
} from '@radix-ui/react-icons';
import { Button, IconButton, Tooltip } from '@/_components';
import type { JourneyBuildResult, JourneyGeoNode, PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import {
  formatTourTime,
  type TourSpeed,
  type TourCameraHeight,
  type TourPhotoSize,
} from './_tour';
import { usePhotoTour } from './usePhotoTour';
import { TourPhotoOverlay } from './TourPhotoOverlay';
import { TourLocationMap } from './TourLocationMap';
import { TourElapsedTimeLabel } from './TourElapsedTimeLabel';
import { TourLocationAddress } from './TourLocationAddress';
import { TourBgMusicPlay } from './BgMusic';
import { TourOpeningTitle } from './TourOpeningTitle';

type Props = {
  viewer: PhotoviewViewer;
  geoNode: JourneyGeoNode | null;
  journey: JourneyBuildResult | null;
  onOpenGeoNode: (node: JourneyGeoNode) => Promise<void>;
  blocked: boolean;
  onActiveChange: (active: boolean) => void;
  onMinimizedChange: (minimized: boolean) => void;
  onTourPhotoChange: (photo: PhotoRecord | null) => void;
  photoWeatherEnabled: boolean;
  onPhotoWeatherChange: (enabled: boolean) => void;
};

export function PhotoTour({
  viewer,
  geoNode,
  journey,
  onOpenGeoNode,
  blocked,
  onActiveChange,
  onMinimizedChange,
  onTourPhotoChange,
  photoWeatherEnabled,
  onPhotoWeatherChange,
}: Props) {
  const {
    data,
    chipData,
    allData,
    state,
    music,
    dispatch,
    active,
    loading,
    worldLoading,
    departurePhase,
    elapsedLabel,
    onElapsedLabelTyped,
    onPhotoPresented,
    onVideoEnded,
    onVideoError,
    locationPreview,
    addressLocation,
    onPreviewReady,
    onOpeningComplete,
    openingLocationCount,
    start,
    pause,
    select,
    exit,
  } = usePhotoTour(viewer, geoNode, journey, onOpenGeoNode, blocked);
  const [isMinimized, setIsMinimized] = useState(false);
  const [photoFolded, setPhotoFolded] = useState(false);
  const minimized = active && isMinimized;
  useLayoutEffect(() => {
    viewer.setMarkerInteractionEnabled(!active);
    return () => viewer.setMarkerInteractionEnabled(true);
  }, [viewer, active]);
  useEffect(() => {
    onMinimizedChange(minimized);
    return () => onMinimizedChange(false);
  }, [minimized, onMinimizedChange]);
  useEffect(() => {
    onActiveChange(active);
    return () => onActiveChange(false);
  }, [active, onActiveChange]);
  useEffect(() => {
    if (!active) {
      setIsMinimized(false);
      setPhotoFolded(false);
    }
  }, [active]);
  const stop = data.stops[state.firstPerson ? state.photoIndex : state.index];
  const opening = state.status === 'opening';
  useEffect(() => {
    onTourPhotoChange(active && !opening ? stop?.photo ?? null : null);
  }, [active, opening, stop?.photo, onTourPhotoChange]);
  useEffect(() => () => onTourPhotoChange(null), [onTourPhotoChange]);
  const canStart = chipData.stops.length >= 2;
  const unavailable =
    chipData.stops.length === 0
      ? 'No media with valid location and capture time.'
      : 'At least 2 media items with valid location and capture time are needed.';
  const excluded =
    data.excluded > 0
      ? `${data.excluded} media items excluded: ${data.missingLocation} with invalid or missing location; ${data.missingTime} with missing, invalid, or timezone-less capture time. An item may have both issues.`
      : '';
  const chipActive = active && state.mode === 'chip';
  const allActive = active && state.mode === 'all';
  const selectedPhoto = viewer.photosManager.selectedPhoto;
  const selectedEligible =
    !selectedPhoto || allData.stops.some((item) => item.photo.id === selectedPhoto.id);
  const canStartAll = allData.stops.length > 0 && selectedEligible;
  const actionLabel = chipActive ? 'End Photo Journey' : 'Start Photo Journey';
  const label = canStart ? actionLabel : `${unavailable} ${excluded}`.trim();
  const allLabel = allActive ? 'End All Photos Journey' : 'Start All Photos Journey';
  const allTooltip = canStartAll
    ? allLabel
    : selectedEligible
      ? 'No media with valid location and capture time.'
      : 'The selected item needs a valid location and capture time.';
  const moving = state.autoplay || state.status === 'flying' || state.viewChanging;
  const playbackLabel = moving ? 'Pause' : state.status === 'ended' ? 'Replay' : 'Resume';
  const PlaybackIcon = moving ? PauseIcon : PlayIcon;
  const handlePlayback = () => {
    if (moving) pause();
    else if (state.status === 'ended') start(state.mode, true);
    else dispatch({ type: 'resume' });
  };
  const status = opening
    ? 'Opening journey'
    : locationPreview
    ? state.status === 'paused'
      ? 'Paused'
      : 'Showing location map'
    : loading
      ? 'Loading next location'
      : state.viewChanging
        ? 'Adjusting view'
        : state.status === 'flying'
          ? 'Flying to photo'
          : state.status === 'holding'
            ? departurePhase === 'orienting'
              ? 'Facing next photo'
              : departurePhase === 'looking-ahead'
                ? 'Looking ahead'
                : state.firstPerson
                  ? 'Observing current photo'
                  : 'Playing'
            : state.status === 'ended'
              ? 'Journey complete'
              : 'Paused';

  return (
    <>
      {!minimized && geoNode && (
        <Tooltip label={label} side="right">
          <span className="inline-flex">
            <IconButton
              size="lg"
              aria-label={actionLabel}
              aria-expanded={chipActive}
              aria-controls={chipActive ? 'photo-tour-controls' : undefined}
              disabled={blocked || !canStart || allActive}
              onClick={() => (chipActive ? exit() : start('chip'))}
              variant={chipActive ? 'selected' : 'default'}
            >
              <PlayIcon className="size-5" aria-hidden="true" />
            </IconButton>
          </span>
        </Tooltip>
      )}
      {opening &&
        !blocked &&
        stop &&
        createPortal(
          <TourOpeningTitle
            key={state.run}
            run={state.run}
            firstPhoto={stop.photo}
            lastPhoto={data.stops[data.stops.length - 1].photo}
            photoCount={data.stops.length - state.index}
            locationCount={openingLocationCount}
            onComplete={onOpeningComplete}
          />,
          document.body,
        )}
      {!minimized && journey && (
        <Tooltip label={allTooltip} side="right">
          <span className="inline-flex">
            <IconButton
              size="lg"
              aria-label={allLabel}
              aria-expanded={allActive}
              aria-controls={allActive ? 'photo-tour-controls' : undefined}
              disabled={blocked || !canStartAll || chipActive}
              onClick={() => (allActive ? exit() : start('all'))}
              variant={allActive ? 'selected' : 'default'}
            >
              <div
                aria-hidden="true"
                className=" bg-jade-lotus-800/55 size-6 rounded-full text-center leading-6 text-white absolute -top-1 -right-2 text-[9px] font-bold"
              >
                All
              </div>
              <PlayIcon className="size-5" aria-hidden="true" />
            </IconButton>
          </span>
        </Tooltip>
      )}
      {active &&
        !blocked &&
        elapsedLabel &&
        createPortal(
          <TourElapsedTimeLabel
            key={`${elapsedLabel.run}:${elapsedLabel.photoId}`}
            label={elapsedLabel}
            onTyped={onElapsedLabelTyped}
          />,
          document.body,
        )}
      {createPortal(
        <TourLocationAddress
          visit={active ? addressLocation : null}
          run={state.run}
          blocked={blocked}
          photo={active && !opening && stop && state.autoplay ? stop.photo : null}
        />,
        document.body,
      )}
      {active &&
        !blocked &&
        locationPreview &&
        createPortal(
          <TourLocationMap
            preview={locationPreview}
            paused={state.status === 'paused'}
            onReady={onPreviewReady}
          />,
          document.body,
        )}
      {active &&
        !opening &&
        !blocked &&
        stop &&
        createPortal(
          <TourPhotoOverlay
            photo={stop.photo}
            run={state.run}
            navigation={state.navigation}
            size={state.photoSize}
            addressVisible={Boolean(addressLocation)}
            onPresented={onPhotoPresented}
            playing={state.status === 'holding' && state.autoplay}
            onVideoEnded={onVideoEnded}
            onVideoError={onVideoError}
            onSizeChange={(size) => dispatch({ type: 'photo-size', size })}
            folded={photoFolded}
            onFoldedChange={setPhotoFolded}
          />,
          document.body,
        )}
      {active &&
        !blocked &&
        worldLoading &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            data-tour-world-loading
            className="pointer-events-none fixed bottom-4 left-1/2 z-45 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-jade-border-soft bg-black/80 px-3 py-2 text-sm text-white shadow-lg"
          >
            <span
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
            />
            Loading next location...
          </div>,
          document.body,
        )}
      {active &&
        stop &&
        createPortal(
          <aside
            id="photo-tour-controls"
            aria-label="Photo Journey controls"
            hidden={blocked}
            className={
              (opening ? 'z-48 ' : 'z-45 ') + (isMinimized
                ? 'fixed bottom-4 left-4 w-fit max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-500 ring ring-offset-1 bg-jade-panel/95 px-3 py-2 text-sm text-jade-text shadow-2xl backdrop-blur-md'
                : `fixed left-18 top-1/2 max-h-[calc(100dvh-2rem)] w-72 max-w-[calc(100vw-5.5rem)] -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl border border-slate-500 ring ring-offset-1 bg-jade-panel/95 p-4 text-sm text-jade-text shadow-2xl backdrop-blur-md max-sm:translate-y-0 ${locationPreview ? 'max-[1100px]:top-auto max-[1100px]:bottom-4 max-[1100px]:max-h-[30dvh] max-[1100px]:translate-y-0' : `max-sm:top-[calc(24dvh+6rem)] ${addressLocation ? 'max-sm:max-h-[calc(76dvh-14rem)]' : 'max-sm:max-h-[calc(76dvh-7rem)]'}`}`)
            }
          >
            <header
              className={
                isMinimized
                  ? 'flex flex-col items-center gap-2'
                  : 'flex items-start justify-between gap-2'
              }
            >
              {isMinimized ? (
                <p
                  role="status"
                  aria-live="polite"
                  aria-label={`Photo ${state.index + 1} of ${data.stops.length}`}
                  className="shrink-0 whitespace-nowrap text-center font-mono tabular-nums"
                >
                  {state.index + 1}/{data.stops.length}
                </p>
              ) : (
                <div>
                  <h2 className="font-share-tech-mono text-lg">Photo Journey</h2>
                  <p className="text-xs text-jade-text-muted">
                    {state.mode === 'all'
                      ? `All photos${geoNode ? ` · ${geoNode.displayLabel}` : ''}`
                      : geoNode?.displayLabel}
                  </p>
                </div>
              )}
              <div className="flex items-center gap-2">
                {isMinimized && (
                  <IconButton
                    size="xs"
                    variant="selected"
                    aria-label={playbackLabel}
                    onClick={handlePlayback}
                  >
                    <PlaybackIcon aria-hidden="true" />
                  </IconButton>
                )}
                <IconButton
                  size="xs"
                  variant="secondary"
                  aria-label={
                    isMinimized ? 'Restore Photo Journey panel' : 'Minimize Photo Journey panel'
                  }
                  aria-expanded={!isMinimized}
                  aria-controls="photo-tour-controls-content"
                  onClick={() => setIsMinimized((value) => !value)}
                >
                  {isMinimized ? (
                    <ChevronRightIcon aria-hidden="true" />
                  ) : (
                    <ChevronLeftIcon aria-hidden="true" />
                  )}
                </IconButton>
                {!isMinimized && (
                  <IconButton
                    size="xs"
                    variant="secondary"
                    aria-label="Exit Photo Journey"
                    onClick={() => exit()}
                  >
                    <Cross1Icon aria-hidden="true" />
                  </IconButton>
                )}
              </div>
            </header>
            <div id="photo-tour-controls-content" hidden={isMinimized} className="space-y-4">
              <div role="status" aria-live="polite" className="space-y-0.5 text-xs">
                <p>{status}</p>
                <p
                  aria-label={`Photo ${state.index + 1} of ${data.stops.length}`}
                  className="font-mono tabular-nums"
                >
                  {state.index + 1}/{data.stops.length}
                </p>
              </div>
              <div
                aria-label="Upcoming marker colors"
                className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-jade-text-muted"
              >
                <span className="flex items-center gap-1">
                  <span aria-hidden="true" className="size-2 rounded-full bg-sky-400" />
                  Next
                </span>
                <span className="flex items-center gap-1">
                  <span aria-hidden="true" className="size-2 rounded-full bg-amber-400" />
                  Following
                </span>
              </div>
              <p className="text-xs text-jade-text-muted">{formatTourTime(stop.photo)}</p>
              <div className="flex items-center justify-between gap-2">
                <IconButton
                  variant="secondary"
                  aria-label="Previous journey item"
                  disabled={state.index === 0}
                  onClick={() => select(state.index - 1)}
                >
                  <ChevronLeftIcon aria-hidden="true" />
                </IconButton>
                <Button variant="selected" onClick={handlePlayback}>
                  <PlaybackIcon aria-hidden="true" />
                  {playbackLabel}
                </Button>
                <IconButton
                  variant="secondary"
                  aria-label="Next journey item"
                  disabled={state.index === data.stops.length - 1}
                  onClick={() => select(state.index + 1)}
                >
                  <ChevronRightIcon aria-hidden="true" />
                </IconButton>
              </div>
              <label className="block space-y-1 text-xs">
                <span>Journey timeline</span>
                <input
                  type="range"
                  min={0}
                  max={data.stops.length - 1}
                  value={state.index}
                  onChange={(event) => select(Number(event.target.value))}
                  aria-label="Journey timeline"
                  aria-valuetext={`Photo ${state.index + 1} of ${data.stops.length}: ${formatTourTime(stop.photo)}`}
                  className="w-full cursor-pointer accent-slate-800"
                />
                <span className="flex justify-between gap-2 text-jade-text-muted">
                  <span>Earliest</span>
                  <span>Latest</span>
                </span>
              </label>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-xs text-jade-text-muted">Playback speed</legend>
                <div className="flex gap-2">
                  {([0.5, 1, 2] satisfies TourSpeed[]).map((speed) => (
                    <Button
                      key={speed}
                      size="sm"
                      variant={state.speed === speed ? 'selected' : 'secondary'}
                      aria-pressed={state.speed === speed}
                      onClick={() => dispatch({ type: 'speed', speed })}
                    >
                      {speed}x
                    </Button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-xs text-jade-text-muted">Photo size</legend>
                <div className="flex gap-2">
                  {(['sm', 'md', 'lg'] satisfies TourPhotoSize[]).map((size) => (
                    <Button
                      key={size}
                      size="sm"
                      variant={state.photoSize === size ? 'selected' : 'secondary'}
                      aria-pressed={state.photoSize === size}
                      onClick={() => dispatch({ type: 'photo-size', size })}
                    >
                      {size}
                    </Button>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-2 text-xs">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={state.showVisited}
                    onChange={(event) => dispatch({ type: 'visited', value: event.target.checked })}
                    className="accent-slate-800"
                  />
                  Highlight visited markers
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={state.firstPerson}
                    onChange={(event) =>
                      dispatch({ type: 'first-person', value: event.target.checked })
                    }
                    className="accent-slate-800"
                  />
                  First person view
                </label>
                <fieldset disabled={!state.firstPerson} className="space-y-2 disabled:opacity-50">
                  <legend className="text-jade-text-muted">Camera height</legend>
                  <div className="flex flex-wrap gap-2">
                    {([300, 600, 1200, 2400] satisfies TourCameraHeight[]).map((height) => (
                      <Button
                        key={height}
                        size="sm"
                        variant={state.cameraHeight === height ? 'selected' : 'secondary'}
                        aria-pressed={state.cameraHeight === height}
                        onClick={() => dispatch({ type: 'camera-height', height })}
                      >
                        {height} m
                      </Button>
                    ))}
                  </div>
                </fieldset>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={state.photoSunlight}
                    onChange={(event) =>
                      dispatch({ type: 'photo-sunlight', value: event.target.checked })
                    }
                    className="accent-slate-800"
                  />
                  Use photo-time sunlight
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={photoWeatherEnabled}
                    onChange={(event) => onPhotoWeatherChange(event.target.checked)}
                    className="accent-slate-800"
                  />
                  Use photo-time weather
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={state.waitForTiles}
                    onChange={(event) =>
                      dispatch({ type: 'wait-for-tiles', value: event.target.checked })
                    }
                    className="accent-slate-800"
                  />
                  Wait for terrain and satellite tiles before continuing
                </label>
              </div>
              <Button size="sm" variant="secondary" onClick={() => start(state.mode, true)}>
                <ResetIcon aria-hidden="true" /> Restart Journey
              </Button>
              {music.source && (
                <TourBgMusicPlay
                  source={music.source}
                  playing={active && state.autoplay && !blocked}
                />
              )}
              {music.error && (
                <p role="alert" className="text-xs text-jade-error">
                  {music.error}
                </p>
              )}
              {excluded && <p className="text-xs text-jade-text-muted">{excluded}</p>}
              {state.error && (
                <p role="alert" className="text-xs text-jade-error">
                  {state.error}
                </p>
              )}
              <p className="text-xs text-jade-text-muted">Drag or zoom to pause. Escape exits.</p>
            </div>
          </aside>,
          document.body,
        )}
    </>
  );
}

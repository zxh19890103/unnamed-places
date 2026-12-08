import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeftIcon, ChevronRightIcon, ClockIcon, Cross1Icon, PauseIcon, PlayIcon, ResetIcon,
} from '@radix-ui/react-icons';
import { Button, IconButton, Tooltip } from '@/_components';
import type { JourneyGeoNode, PhotoRecord } from '@/photos/types';
import type { PhotoviewViewer } from '../viewer/_viewer';
import { getPhotoUrl } from '../_fns';
import { formatTourPlaybackTime, formatTourTime, type TourSpeed } from './_tour';
import { usePhotoTour } from './usePhotoTour';

function TourPhoto({ photo }: { photo: PhotoRecord }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="space-y-2">
      {failed ? (
        <p role="status" className="rounded-lg bg-jade-foundation p-4 text-jade-text-muted">
          Photo preview unavailable.
        </p>
      ) : (
        <img
          src={getPhotoUrl('thumb', photo.filePath)}
          alt={`Journey photo taken ${formatTourTime(photo)}`}
          onError={() => setFailed(true)}
          className="h-36 w-full rounded-lg bg-jade-foundation object-contain"
        />
      )}
      <figcaption className="space-y-1">
        <p className="break-words text-jade-text">{photo.filePath.split(/[\\/]/).pop()}</p>
        <p className="text-xs text-jade-text-muted">{formatTourTime(photo)}</p>
      </figcaption>
    </figure>
  );
}

type Props = {
  viewer: PhotoviewViewer;
  geoNode: JourneyGeoNode;
  blocked: boolean;
};

export function PhotoTour({ viewer, geoNode, blocked }: Props) {
  const { data, state, dispatch, active, start, pause, select, exit } =
    usePhotoTour(viewer, geoNode.photos, blocked);
  const stop = data.stops[state.index];
  const canStart = data.stops.length >= 2;
  const unavailable = data.stops.length === 0
    ? 'No photos with valid location and capture time.'
    : 'At least 2 photos with valid location and capture time are needed.';
  const excluded = data.excluded > 0
    ? `${data.excluded} photos excluded: ${data.missingLocation} with invalid or missing location; ${data.missingTime} with missing, invalid, or timezone-less capture time. A photo may have both issues.`
    : '';
  const actionLabel = active ? 'End Photo Journey' : 'Start Photo Journey';
  const label = canStart ? actionLabel : `${unavailable} ${excluded}`.trim();
  const moving = state.autoplay || state.status === 'flying' || state.viewChanging;
  const status = state.viewChanging ? 'Adjusting view' : state.status === 'flying' ? 'Flying to photo'
    : state.status === 'holding' ? 'Playing'
    : state.status === 'ended' ? 'Journey complete' : 'Paused';

  return (
    <>
      <Tooltip label={label} side="right">
        <span className="inline-flex">
          <IconButton
            size="lg"
            aria-label={actionLabel}
            aria-expanded={active}
            aria-controls={active ? 'photo-tour-controls' : undefined}
            disabled={blocked || !canStart}
            onClick={() => active ? exit() : start()}
            variant={active ? 'primary' : 'default'}
          >
            <PlayIcon className="size-5" aria-hidden="true" />
          </IconButton>
        </span>
      </Tooltip>
      {active && !blocked && stop && state.autoplay && createPortal(
        <div
          role="status"
          aria-label="Current photo capture time"
          aria-atomic="true"
          className="pointer-events-none fixed left-1/2 top-6 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border border-jade-border-soft bg-black/[0.78] px-3 py-2 font-share-tech-mono text-lg tabular-nums text-white shadow-lg backdrop-blur-md sm:gap-3 sm:px-4 sm:text-2xl lg:text-3xl"
        >
          <ClockIcon aria-hidden="true" className="size-5 shrink-0 sm:size-7" />
          <time dateTime={stop.photo.takenAt ?? undefined}>{formatTourPlaybackTime(stop.photo)}</time>
        </div>,
        document.body,
      )}
      {active && !blocked && stop && createPortal(
        <aside
          id="photo-tour-controls"
          aria-label="Photo Journey controls"
          className="fixed left-18 top-1/2 z-20 max-h-[calc(100dvh-2rem)] w-72 max-w-[calc(100vw-5.5rem)] -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl border border-jade-border-soft bg-jade-panel/95 p-4 text-sm text-jade-text shadow-2xl backdrop-blur-md"
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-share-tech-mono text-lg">Photo Journey</h2>
              <p className="text-xs text-jade-text-muted">{geoNode.displayLabel}</p>
            </div>
            <IconButton size="xs" variant="secondary" aria-label="Exit Photo Journey" onClick={() => exit()}>
              <Cross1Icon aria-hidden="true" />
            </IconButton>
          </header>
          <p role="status" aria-live="polite" className="text-xs">
            {status} · Photo {state.index + 1} of {data.stops.length}
          </p>
          <TourPhoto key={stop.photo.id} photo={stop.photo} />
          <div className="flex items-center justify-between gap-2">
            <IconButton
              variant="secondary"
              aria-label="Previous journey photo"
              disabled={state.index === 0}
              onClick={() => select(state.index - 1)}
            >
              <ChevronLeftIcon aria-hidden="true" />
            </IconButton>
            <Button
              variant="primary"
              onClick={() => {
                if (moving) pause();
                else if (state.status === 'ended') start();
                else dispatch({ type: 'resume' });
              }}
            >
              {moving ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
              {moving ? 'Pause' : state.status === 'ended' ? 'Replay' : 'Resume'}
            </Button>
            <IconButton
              variant="secondary"
              aria-label="Next journey photo"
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
              className="w-full cursor-pointer accent-jade-river"
            />
            <span className="flex justify-between gap-2 text-jade-text-muted">
              <span>Earliest</span><span>Latest</span>
            </span>
          </label>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs text-jade-text-muted">Playback speed</legend>
            <div className="flex gap-2">
              {([0.5, 1, 2] satisfies TourSpeed[]).map((speed) => (
                <Button
                  key={speed}
                  size="sm"
                  variant={state.speed === speed ? 'primary' : 'secondary'}
                  aria-pressed={state.speed === speed}
                  onClick={() => dispatch({ type: 'speed', speed })}
                >
                  {speed}x
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={state.showRoute} onChange={(event) => dispatch({ type: 'route', value: event.target.checked })} className="accent-jade-river" />
              Show route
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={state.showVisited} onChange={(event) => dispatch({ type: 'visited', value: event.target.checked })} className="accent-jade-river" />
              Highlight visited markers
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={state.firstPerson} onChange={(event) => dispatch({ type: 'first-person', value: event.target.checked })} className="accent-jade-river" />
              First person view
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={state.photoSunlight} onChange={(event) => dispatch({ type: 'photo-sunlight', value: event.target.checked })} className="accent-jade-river" />
              Use photo-time sunlight
            </label>
          </div>
          <Button size="sm" variant="secondary" onClick={start}>
            <ResetIcon aria-hidden="true" /> Restart Journey
          </Button>
          {excluded && <p className="text-xs text-jade-text-muted">{excluded}</p>}
          {state.error && <p role="alert" className="text-xs text-jade-error">{state.error}</p>}
          <p className="text-xs text-jade-text-muted">Drag or zoom to pause. Escape exits.</p>
        </aside>,
        document.body,
      )}
    </>
  );
}

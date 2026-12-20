import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { ChevronUpIcon } from '@radix-ui/react-icons';
import { Button, IconButton } from '@/_components';
import type { PhotoRecord } from '@/photos/types';
import { getPhotoUrl } from '../_fns';
import { formatTourTime, type TourPhotoSize } from './_tour';

const PHOTO_WIDTHS: Record<TourPhotoSize, number> = { sm: 420, md: 600, lg: 960 };
const MOBILE_PHOTO_WIDTHS: Record<TourPhotoSize, string> = {
  sm: 'max-sm:!w-[min(420px,calc(100vw-2rem),max(140px,24dvh))]',
  md: 'max-sm:!w-[min(600px,calc(100vw-2rem),max(160px,32dvh))]',
  lg: 'max-sm:!w-[min(960px,calc(100vw-2rem),max(180px,40dvh))]',
};
const FADE_MS = 500;
const PHOTO_LOAD_TIMEOUT_MS = 10_000;

type Layer = { key: number; photo: PhotoRecord; phase: 'loading' | 'shown' | 'leaving' };
type State = { layers: Layer[]; targetId: PhotoRecord['id']; failed: boolean; seq: number };
type Action =
  | { type: 'show'; photo: PhotoRecord }
  | { type: 'loaded'; key: number }
  | { type: 'failed'; key: number }
  | { type: 'removed'; key: number }
  | { type: 'prune' };

const leaveShown = (layers: Layer[]) =>
  layers.map((layer): Layer => (layer.phase === 'shown' ? { ...layer, phase: 'leaving' } : layer));

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'show': {
      if (action.photo.id === state.targetId) return state;
      // Superseded pending photos are dropped so only the latest one can appear.
      const layers = state.layers.filter((layer) => layer.phase !== 'loading');
      const alreadyShown = layers.some(
        (layer) => layer.phase === 'shown' && layer.photo.id === action.photo.id,
      );
      const seq = state.seq + 1;
      return {
        targetId: action.photo.id,
        failed: false,
        seq,
        layers: alreadyShown
          ? layers
          : [...layers, { key: seq, photo: action.photo, phase: 'loading' }],
      };
    }
    case 'loaded':
    case 'failed': {
      const layer = state.layers.find((item) => item.key === action.key);
      if (!layer || layer.phase !== 'loading' || layer.photo.id !== state.targetId) return state;
      const layers = leaveShown(state.layers);
      return action.type === 'loaded'
        ? {
            ...state,
            layers: layers.map((item) =>
              item.key === action.key ? { ...item, phase: 'shown' } : item,
            ),
          }
        : { ...state, failed: true, layers: layers.filter((item) => item.key !== action.key) };
    }
    case 'removed':
      return {
        ...state,
        layers: state.layers.filter((item) => item.key !== action.key || item.phase !== 'leaving'),
      };
    case 'prune':
      return { ...state, layers: state.layers.filter((item) => item.phase !== 'leaving') };
  }
}

const init = (photo: PhotoRecord): State => ({
  layers: [{ key: 0, photo, phase: 'loading' }],
  targetId: photo.id,
  failed: false,
  seq: 0,
});

export function TourPhotoOverlay({
  photo,
  run,
  size,
  addressVisible,
  onSizeChange,
  folded,
  onFoldedChange,
  playing,
  onVideoEnded,
  onVideoError,
  onPresented,
}: {
  photo: PhotoRecord;
  run: number;
  size: TourPhotoSize;
  addressVisible: boolean;
  onSizeChange: (size: TourPhotoSize) => void;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  playing: boolean;
  onVideoEnded: (photoId: string, run: number) => void;
  onVideoError: (photoId: string, run: number, message: string) => void;
  onPresented: (photoId: string) => void;
}) {
  const [{ layers, failed, targetId }, dispatch] = useReducer(reducer, photo, init);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    dispatch({ type: 'show', photo });
    setAutoplayBlocked(false);
    setVideoFailed(false);
  }, [photo]);

  useEffect(() => {
    if (photo.mediaType !== 'video') return;
    const video = videoRef.current;
    if (!video) return;
    if (!playing) {
      video.pause();
      return;
    }

    void video
      .play()
      .then(() => setAutoplayBlocked(false))
      .catch((error: unknown) => {
        if (
          typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          error.name === 'NotAllowedError'
        ) {
          setAutoplayBlocked(true);
          return;
        }
        const message = error instanceof Error ? error.message : 'Video playback failed.';
        console.error('Journey video playback failed:', error);
        setVideoFailed(true);
        onVideoError(photo.id, run, message);
      });
    return () => video.pause();
  }, [photo.id, photo.mediaType, run, playing, onVideoError]);

  const playVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    void video
      .play()
      .then(() => setAutoplayBlocked(false))
      .catch((error: unknown) => {
        if (
          typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          error.name === 'NotAllowedError'
        ) {
          setAutoplayBlocked(true);
          return;
        }
        const message = error instanceof Error ? error.message : 'Video playback failed.';
        console.error('Journey video playback failed:', error);
        setVideoFailed(true);
        onVideoError(photo.id, run, message);
      });
  };

  const pending = layers.find((layer) => layer.phase === 'loading' && layer.photo.id === targetId);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      console.error('Loading journey media timed out:', pending.photo.id);
      dispatch({ type: 'failed', key: pending.key });
      if (pending.photo.mediaType === 'video') {
        setVideoFailed(true);
        onVideoError(pending.photo.id, run, 'Loading the journey video timed out.');
      }
    }, PHOTO_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [pending, onVideoError, run]);

  const presented =
    targetId === photo.id &&
    (photo.mediaType === 'video'
      ? layers.some((layer) => layer.phase === 'shown' && layer.photo.id === targetId)
      : failed || layers.some((layer) => layer.phase === 'shown' && layer.photo.id === targetId));
  useLayoutEffect(() => {
    if (presented) onPresented(targetId);
  }, [presented, targetId, run, onPresented]);

  // Fallback for when transitionend does not fire (reduced motion, hidden tab).
  const leavingKeys = layers
    .filter((layer) => layer.phase === 'leaving')
    .map((layer) => layer.key)
    .join(',');
  useEffect(() => {
    if (!leavingKeys) return;
    const timer = window.setTimeout(() => dispatch({ type: 'prune' }), FADE_MS + 200);
    return () => window.clearTimeout(timer);
  }, [leavingKeys]);

  const hasShown = layers.some((layer) => layer.phase === 'shown');
  const loading = !failed && !hasShown;

  return (
    <figure
      aria-label="Current journey media"
      aria-busy={loading || (photo.mediaType === 'video' && !presented)}
      style={{
        width: folded
          ? 'min(120px, calc(100vw - 2rem))'
          : `min(${PHOTO_WIDTHS[size]}px, calc(100vw - 24rem))`,
      }}
      className={`pointer-events-none fixed right-4 top-6 z-40 m-0 aspect-[4/3] ${addressVisible ? 'max-h-[calc(100dvh-10rem)]' : 'max-h-[calc(100dvh-6rem)]'} overflow-hidden rounded-2xl border border-jade-border-soft bg-black/80 shadow-2xl backdrop-blur-md max-sm:top-20 ${folded ? '' : MOBILE_PHOTO_WIDTHS[size]}`}
    >
      {(loading || failed || videoFailed) && (
        <p
          role="status"
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-4 text-center text-sm text-white"
        >
          {failed || videoFailed
            ? `${photo.mediaType === 'video' ? 'Video' : 'Photo'} unavailable.`
            : `Loading ${photo.mediaType === 'video' ? 'video' : 'photo'}...`}
        </p>
      )}
      {layers.map((layer) =>
        layer.photo.mediaType === 'video' ? (
          <video
            key={layer.key}
            ref={layer.photo.id === photo.id ? videoRef : undefined}
            src={getPhotoUrl('original', layer.photo.filePath)}
            poster={getPhotoUrl('thumb', layer.photo.filePath)}
            aria-label={`Journey video captured ${formatTourTime(layer.photo)}`}
            aria-hidden={layer.phase !== 'shown' || undefined}
            playsInline
            autoPlay
            muted
            preload="auto"
            onLoadedData={() => dispatch({ type: 'loaded', key: layer.key })}
            onEnded={() => onVideoEnded(layer.photo.id, run)}
            onError={() => {
              const message = 'Could not load the journey video.';
              console.error('Failed to load journey video:', layer.photo.id);
              dispatch({ type: 'failed', key: layer.key });
              setVideoFailed(true);
              onVideoError(layer.photo.id, run, message);
            }}
            onTransitionEnd={(event) => {
              if (event.propertyName === 'opacity' && layer.phase === 'leaving')
                dispatch({ type: 'removed', key: layer.key });
            }}
            className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${layer.phase === 'shown' ? 'opacity-100' : 'opacity-0'}`}
          />
        ) : (
          <img
            key={layer.key}
            src={getPhotoUrl('original', layer.photo.filePath)}
            alt={`Journey photo taken ${formatTourTime(layer.photo)}`}
            aria-hidden={layer.phase !== 'shown' || undefined}
            decoding="async"
            draggable={false}
            onLoad={() => dispatch({ type: 'loaded', key: layer.key })}
            onError={() => {
              console.error('Failed to load journey photo overlay:', layer.photo.id);
              dispatch({ type: 'failed', key: layer.key });
            }}
            onTransitionEnd={(event) => {
              if (event.propertyName === 'opacity' && layer.phase === 'leaving')
                dispatch({ type: 'removed', key: layer.key });
            }}
            className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${layer.phase === 'shown' ? 'opacity-100' : 'opacity-0'}`}
          />
        ),
      )}
      {photo.mediaType === 'video' && autoplayBlocked && !videoFailed && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
          <button
            type="button"
            onClick={playVideo}
            className="pointer-events-auto rounded-lg bg-black/80 px-4 py-2 text-sm text-white"
          >
            Play video with sound
          </button>
        </div>
      )}
      {folded ? (
        <button
          type="button"
          aria-label={failed ? 'Restore photo preview; photo unavailable' : 'Restore photo preview'}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onKeyUp={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onFoldedChange(false);
          }}
          className="pointer-events-auto absolute inset-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
        />
      ) : (
        <div
          role="group"
          aria-label="Photo preview controls"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onKeyUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          className="pointer-events-auto absolute right-2 top-2 flex items-center gap-1 rounded-2xl bg-black/70 p-1"
        >
          {(['sm', 'md', 'lg'] satisfies TourPhotoSize[]).map((option) => (
            <Button
              key={option}
              size="xs"
              variant={size === option ? 'selected' : 'secondary'}
              aria-label={`${{ sm: 'Small', md: 'Medium', lg: 'Large' }[option]} photo preview`}
              aria-pressed={size === option}
              onClick={() => onSizeChange(option)}
            >
              {option}
            </Button>
          ))}
          <IconButton
            size="xs"
            variant="secondary"
            aria-label="Fold photo preview"
            onClick={() => onFoldedChange(true)}
          >
            <ChevronUpIcon aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </figure>
  );
}

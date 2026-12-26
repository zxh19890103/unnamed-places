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
const VIDEO_IDLE_TIMEOUT_MS = 30_000;
const VIDEO_LOAD_MAX_TIMEOUT_MS = 5 * 60_000;

type Layer = {
  key: number;
  photo: PhotoRecord;
  phase: 'loading' | 'shown' | 'leaving';
  videoSource: 'original' | 'preparing' | 'compatible';
};
type State = { layers: Layer[]; targetId: PhotoRecord['id']; failed: boolean; seq: number };
type Action =
  | { type: 'show'; photo: PhotoRecord }
  | { type: 'loaded'; key: number }
  | { type: 'failed'; key: number }
  | { type: 'prepare-video'; key: number; onlyIfLoading?: boolean }
  | { type: 'compatible-video'; key: number }
  | { type: 'retry-video'; photo: PhotoRecord }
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
          : [
              ...layers,
              { key: seq, photo: action.photo, phase: 'loading', videoSource: 'original' },
            ],
      };
    }
    case 'prepare-video': {
      const layer = state.layers.find((item) => item.key === action.key);
      if (
        !layer ||
        layer.photo.id !== state.targetId ||
        layer.photo.mediaType !== 'video' ||
        layer.phase === 'leaving' ||
        layer.videoSource !== 'original' ||
        (action.onlyIfLoading && layer.phase !== 'loading')
      )
        return state;
      return {
        ...state,
        layers: state.layers.map((item) =>
          item.key === action.key ? { ...item, phase: 'loading', videoSource: 'preparing' } : item,
        ),
      };
    }
    case 'compatible-video':
      return {
        ...state,
        layers: state.layers.map((item) =>
          item.key === action.key &&
          item.photo.id === state.targetId &&
          item.phase === 'loading' &&
          item.videoSource === 'preparing'
            ? { ...item, videoSource: 'compatible' }
            : item,
        ),
      };
    case 'retry-video': {
      if (state.targetId !== action.photo.id || action.photo.mediaType !== 'video') return state;
      const seq = state.seq + 1;
      return {
        ...state,
        failed: false,
        seq,
        layers: [
          ...state.layers.filter(
            (layer) => layer.photo.id !== action.photo.id && layer.phase !== 'loading',
          ),
          { key: seq, photo: action.photo, phase: 'loading', videoSource: 'original' },
        ],
      };
    }
    case 'loaded':
    case 'failed': {
      const layer = state.layers.find((item) => item.key === action.key);
      if (
        !layer ||
        layer.phase !== 'loading' ||
        layer.photo.id !== state.targetId ||
        (action.type === 'loaded' && layer.videoSource === 'preparing')
      )
        return state;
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
  layers: [{ key: 0, photo, phase: 'loading', videoSource: 'original' }],
  targetId: photo.id,
  failed: false,
  seq: 0,
});

export function TourPhotoOverlay({
  photo,
  run,
  navigation,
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
  navigation: number;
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
  const videoResume = useRef<{ key: number; time: number } | null>(null);
  const previousNavigation = useRef(navigation);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const activeVideoLayer = layers.find(
    (layer) =>
      layer.photo.id === photo.id && layer.photo.mediaType === 'video' && layer.phase !== 'leaving',
  );

  useEffect(() => {
    dispatch({ type: 'show', photo });
    setAutoplayBlocked(false);
    setVideoFailed(false);
    videoResume.current = null;
  }, [photo]);

  useEffect(() => {
    if (previousNavigation.current === navigation) return;
    previousNavigation.current = navigation;
    if ((failed || videoFailed) && targetId === photo.id && photo.mediaType === 'video') {
      dispatch({ type: 'retry-video', photo });
      setVideoFailed(false);
      setAutoplayBlocked(false);
      videoResume.current = null;
    }
  }, [navigation, failed, videoFailed, targetId, photo]);

  useEffect(() => {
    if (photo.mediaType !== 'video') return;
    const video = videoRef.current;
    if (!video || !activeVideoLayer) return;
    if (!playing || activeVideoLayer.videoSource === 'preparing') {
      video.pause();
      return;
    }

    let cancelled = false;
    void video
      .play()
      .then(() => {
        if (!cancelled) setAutoplayBlocked(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (
          typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          error.name === 'NotAllowedError'
        ) {
          setAutoplayBlocked(true);
          return;
        }
        if (
          error instanceof DOMException &&
          error.name === 'NotSupportedError' &&
          activeVideoLayer.videoSource === 'original'
        ) {
          dispatch({ type: 'prepare-video', key: activeVideoLayer.key });
          return;
        }
        const message = error instanceof Error ? error.message : 'Video playback failed.';
        console.error('Journey video playback failed:', error);
        setVideoFailed(true);
        onVideoError(photo.id, run, message);
      });
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [
    photo.id,
    photo.mediaType,
    run,
    playing,
    onVideoError,
    activeVideoLayer?.key,
    activeVideoLayer?.videoSource,
  ]);

  const playVideo = () => {
    const video = videoRef.current;
    if (!video || !activeVideoLayer) return;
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
        if (
          error instanceof DOMException &&
          error.name === 'NotSupportedError' &&
          activeVideoLayer.videoSource === 'original'
        ) {
          dispatch({ type: 'prepare-video', key: activeVideoLayer.key });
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
    if (!pending || pending.photo.id !== photo.id) return;
    if (pending.photo.mediaType === 'video' && pending.videoSource === 'preparing') {
      const controller = new AbortController();
      let finished = false;
      void fetch(getPhotoUrl('compatible', pending.photo.filePath), {
        method: 'POST',
        signal: controller.signal,
      })
        .then((response) => {
          finished = true;
          if (response.status === 503) {
            throw new Error('Video conversion is busy. Please retry the journey.');
          }
          if (!response.ok) {
            throw new Error(`Could not prepare compatible video (HTTP ${response.status}).`);
          }
          dispatch({ type: 'compatible-video', key: pending.key });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message =
            error instanceof Error ? error.message : 'Could not prepare compatible video.';
          console.error('Failed to prepare journey video:', error);
          dispatch({ type: 'failed', key: pending.key });
          setVideoFailed(true);
          onVideoError(pending.photo.id, run, message);
        });
      return () => {
        if (!finished) controller.abort();
      };
    }
    const fail = () => {
      if (pending.photo.mediaType === 'video') {
        if (videoRef.current && videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          dispatch({ type: 'loaded', key: pending.key });
          return;
        }
        if (pending.videoSource === 'original') {
          console.warn(
            'Journey video loading stalled; trying a compatible version:',
            pending.photo.id,
          );
          dispatch({ type: 'prepare-video', key: pending.key, onlyIfLoading: true });
          return;
        }
        console.error('Loading compatible journey video timed out:', pending.photo.id);
        dispatch({ type: 'failed', key: pending.key });
        setVideoFailed(true);
        onVideoError(pending.photo.id, run, 'Loading the compatible journey video stalled.');
      } else {
        console.error('Loading journey photo timed out:', pending.photo.id);
        dispatch({ type: 'failed', key: pending.key });
      }
    };
    if (pending.photo.mediaType !== 'video') {
      const timer = window.setTimeout(fail, PHOTO_LOAD_TIMEOUT_MS);
      return () => window.clearTimeout(timer);
    }
    const video = videoRef.current;
    let idleTimer: number;
    const resetIdleTimer = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(fail, VIDEO_IDLE_TIMEOUT_MS);
    };
    resetIdleTimer();
    const maximumTimer = window.setTimeout(fail, VIDEO_LOAD_MAX_TIMEOUT_MS);
    video?.addEventListener('progress', resetIdleTimer);
    video?.addEventListener('loadedmetadata', resetIdleTimer);
    return () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(maximumTimer);
      video?.removeEventListener('progress', resetIdleTimer);
      video?.removeEventListener('loadedmetadata', resetIdleTimer);
    };
  }, [pending, onVideoError, run, photo.id]);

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
  const preparingVideo = pending?.videoSource === 'preparing';

  return (
    <div
      style={{
        width: folded
          ? 'min(120px, calc(100vw - 2rem))'
          : `min(${PHOTO_WIDTHS[size]}px, calc(100vw - 24rem))`,
      }}
      className={`pointer-events-none fixed right-4 top-6 z-40 max-sm:top-20 ${folded ? '' : MOBILE_PHOTO_WIDTHS[size]}`}
    >
      <figure
        aria-label="Current journey media"
        aria-busy={loading || (photo.mediaType === 'video' && !presented)}
        className={`relative m-0 aspect-[4/3] w-full ${addressVisible ? 'max-h-[calc(100dvh-10rem)]' : 'max-h-[calc(100dvh-6rem)]'} overflow-hidden rounded-md border-2 border-slate-900 bg-black shadow-xl shadow-black/40`}
      >
        {(loading || failed || videoFailed || preparingVideo) && (
          <p
            role="status"
            className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-4 text-center text-sm text-white"
          >
            {failed || videoFailed
              ? `${photo.mediaType === 'video' ? 'Video' : 'Photo'} unavailable.`
              : preparingVideo
                ? 'Preparing compatible video...'
                : `Loading ${photo.mediaType === 'video' ? 'video' : 'photo'}...`}
          </p>
        )}
        {layers.map((layer) =>
          layer.photo.mediaType === 'video' ? (
            <video
              key={layer.key}
              ref={layer.photo.id === photo.id ? videoRef : undefined}
              src={
                layer.videoSource === 'preparing'
                  ? undefined
                  : getPhotoUrl(layer.videoSource, layer.photo.filePath)
              }
              poster={getPhotoUrl('thumb', layer.photo.filePath)}
              aria-label={`Journey video captured ${formatTourTime(layer.photo)}`}
              aria-hidden={layer.phase !== 'shown' || undefined}
              playsInline
              muted
              preload="auto"
              onLoadedMetadata={(event) => {
                const resume = videoResume.current;
                if (layer.videoSource !== 'compatible' || resume?.key !== layer.key) return;
                const video = event.currentTarget;
                if (resume.time > 0) {
                  video.currentTime = Number.isFinite(video.duration)
                    ? Math.min(resume.time, video.duration)
                    : resume.time;
                }
                videoResume.current = null;
              }}
              onLoadedData={() => dispatch({ type: 'loaded', key: layer.key })}
              onEnded={() => onVideoEnded(layer.photo.id, run)}
              onError={(event) => {
                if (
                  layer.photo.id !== photo.id ||
                  layer.photo.id !== targetId ||
                  layer.phase === 'leaving'
                )
                  return;
                const mediaError = event.currentTarget.error;
                if (layer.videoSource === 'preparing') return;
                if (
                  layer.videoSource === 'original' &&
                  (mediaError?.code === MediaError.MEDIA_ERR_DECODE ||
                    mediaError?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED)
                ) {
                  videoResume.current = { key: layer.key, time: event.currentTarget.currentTime };
                  dispatch({ type: 'prepare-video', key: layer.key });
                  return;
                }
                const message = 'Could not load the journey video.';
                console.error('Failed to load journey video:', layer.photo.id, mediaError);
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
            className="pointer-events-auto absolute inset-0 cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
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
            className="pointer-events-auto absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-black/70 p-1 transition-opacity duration-150 focus-within:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:opacity-75 [@media(hover:hover)]:hover:opacity-100"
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
      {!folded && (
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 600 24"
          className="block h-auto w-full drop-shadow-[0_0_4px_rgba(255,255,255,0.7)]"
        >
          <path d="M92 0h14L88 18l-17 3-5-3z" fill="#334155" />
          <path d="M66 18l5 3 17-3v3l-18 3-6-3z" fill="#0f172a" />
          <path d="M508 0h-14l18 18 17 3 5-3z" fill="#334155" />
          <path d="M534 18l-5 3-17-3v3l18 3 6-3z" fill="#0f172a" />
          <path d="M92 1h10M508 1h-10" fill="none" stroke="#64748b" strokeWidth="1.5" />
        </svg>
      )}
    </div>
  );
}

import { useEffect, useLayoutEffect, useReducer } from 'react';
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
  layers.map((layer): Layer => layer.phase === 'shown' ? { ...layer, phase: 'leaving' } : layer);

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'show': {
      if (action.photo.id === state.targetId) return state;
      // Superseded pending photos are dropped so only the latest one can appear.
      const layers = state.layers.filter((layer) => layer.phase !== 'loading');
      const alreadyShown = layers.some((layer) => layer.phase === 'shown' && layer.photo.id === action.photo.id);
      const seq = state.seq + 1;
      return {
        targetId: action.photo.id,
        failed: false,
        seq,
        layers: alreadyShown ? layers : [...layers, { key: seq, photo: action.photo, phase: 'loading' }],
      };
    }
    case 'loaded':
    case 'failed': {
      const layer = state.layers.find((item) => item.key === action.key);
      if (!layer || layer.phase !== 'loading' || layer.photo.id !== state.targetId) return state;
      const layers = leaveShown(state.layers);
      return action.type === 'loaded'
        ? { ...state, layers: layers.map((item) => item.key === action.key ? { ...item, phase: 'shown' } : item) }
        : { ...state, failed: true, layers: layers.filter((item) => item.key !== action.key) };
    }
    case 'removed':
      return { ...state, layers: state.layers.filter((item) => item.key !== action.key || item.phase !== 'leaving') };
    case 'prune':
      return { ...state, layers: state.layers.filter((item) => item.phase !== 'leaving') };
  }
}

const init = (photo: PhotoRecord): State =>
  ({ layers: [{ key: 0, photo, phase: 'loading' }], targetId: photo.id, failed: false, seq: 0 });

export function TourPhotoOverlay({ photo, run, size, addressVisible, onSizeChange, folded, onFoldedChange, onPresented }: {
  photo: PhotoRecord;
  run: number;
  size: TourPhotoSize;
  addressVisible: boolean;
  onSizeChange: (size: TourPhotoSize) => void;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  onPresented: (photoId: string) => void;
}) {
  const [{ layers, failed, targetId }, dispatch] = useReducer(reducer, photo, init);

  useEffect(() => {
    dispatch({ type: 'show', photo });
  }, [photo]);

  const pending = layers.find((layer) => layer.phase === 'loading' && layer.photo.id === targetId);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      console.error('Loading journey photo overlay timed out:', pending.photo.id);
      dispatch({ type: 'failed', key: pending.key });
    }, PHOTO_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const presented = targetId === photo.id && (failed || layers.some((layer) =>
    layer.phase === 'shown' && layer.photo.id === targetId));
  useLayoutEffect(() => {
    if (presented) onPresented(targetId);
  }, [presented, targetId, run, onPresented]);

  // Fallback for when transitionend does not fire (reduced motion, hidden tab).
  const leavingKeys = layers.filter((layer) => layer.phase === 'leaving').map((layer) => layer.key).join(',');
  useEffect(() => {
    if (!leavingKeys) return;
    const timer = window.setTimeout(() => dispatch({ type: 'prune' }), FADE_MS + 200);
    return () => window.clearTimeout(timer);
  }, [leavingKeys]);

  const hasShown = layers.some((layer) => layer.phase === 'shown');
  const loading = !failed && !hasShown;

  return (
    <figure
      aria-label="Current journey photo"
      aria-busy={loading}
      style={{ width: folded ? 'min(120px, calc(100vw - 2rem))' : `min(${PHOTO_WIDTHS[size]}px, calc(100vw - 24rem))` }}
      className={`pointer-events-none fixed right-4 top-6 z-20 m-0 aspect-[4/3] ${addressVisible ? 'max-h-[calc(100dvh-10rem)]' : 'max-h-[calc(100dvh-6rem)]'} overflow-hidden rounded-2xl border border-jade-border-soft bg-black/80 shadow-2xl backdrop-blur-md max-sm:top-20 ${folded ? '' : MOBILE_PHOTO_WIDTHS[size]}`}
    >
      {(loading || failed) && (
        <p role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-4 text-center text-sm text-white">
          {failed ? 'Photo unavailable.' : 'Loading photo...'}
        </p>
      )}
      {layers.map((layer) => (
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
            if (event.propertyName === 'opacity' && layer.phase === 'leaving') dispatch({ type: 'removed', key: layer.key });
          }}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${layer.phase === 'shown' ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
      {folded ? (
        <button
          type="button"
          aria-label={failed ? 'Restore photo preview; photo unavailable' : 'Restore photo preview'}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onKeyUp={(event) => event.stopPropagation()}
          onClick={(event) => { event.stopPropagation(); onFoldedChange(false); }}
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
          <IconButton size="xs" variant="secondary" aria-label="Fold photo preview" onClick={() => onFoldedChange(true)}>
            <ChevronUpIcon aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </figure>
  );
}

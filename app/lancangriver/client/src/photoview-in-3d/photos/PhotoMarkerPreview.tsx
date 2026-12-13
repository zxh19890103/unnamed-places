import { useEffect, useRef, useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { getPhotoUrl } from '../_fns';
import { photoDisplayTime } from '../photo-utils/_photoTime';
import type { PhotoMarkerPreviewState } from '../viewer/_viewer';

type Props = {
  preview: PhotoMarkerPreviewState;
  onSelect: (photo: PhotoRecord) => void;
  onDismiss: (event?: PointerEvent) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
};

export function PhotoMarkerPreview({ preview, onSelect, onDismiss, onPointerEnter, onPointerLeave }: Props) {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const ref = useRef<HTMLDivElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    if (preview.photos.length === 1) return;
    const element = ref.current;
    const previousFocus = document.activeElement;
    if (preview.pinned) element?.querySelector<HTMLButtonElement>('button[data-photo-choice]')?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) dismissRef.current(event);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismissRef.current();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      const restoreFocus = element?.contains(document.activeElement);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [preview.pinned, preview.photos.length]);

  const grouped = preview.photos.length > 1;
  const displayedPhotos = preview.photos.slice(0, 12);
  const omittedCount = preview.photos.length - displayedPhotos.length;
  const margin = 8;
  const gap = 16;
  const availableWidth = Math.max(1, viewport.width - margin * 2);
  const cellGap = 8;
  const gridPadding = 18;
  const columns = Math.max(1, Math.min(4, preview.photos.length,
    Math.floor((availableWidth - gridPadding + cellGap) / (100 + cellGap))));
  const maxWidth = grouped
    ? Math.min(availableWidth, columns * 100 + (columns - 1) * cellGap + gridPadding)
    : Math.min(240, availableWidth);
  const cellWidth = Math.max(1, (maxWidth - gridPadding - (columns - 1) * cellGap) / columns);
  const maxHeight = Math.min(grouped ? 320 : 180, viewport.height - margin * 2);
  const preferredLeft = preview.x + gap + maxWidth <= viewport.width - margin
    ? preview.x + gap
    : preview.x - gap - maxWidth;
  const left = Math.max(margin, Math.min(
    preferredLeft,
    viewport.width - margin - maxWidth,
  ));
  const top = Math.max(margin, Math.min(
    preview.y - maxHeight / 2,
    viewport.height - margin - maxHeight,
  ));
  const bridgeLeft = preview.x < left ? preview.x - left : maxWidth;
  const bridgeWidth = preview.x < left
    ? left - preview.x
    : Math.max(0, preview.x - left - maxWidth);

  return (
    <div
      ref={ref}
      role={grouped ? 'dialog' : 'tooltip'}
      onPointerEnter={grouped ? onPointerEnter : undefined}
      onPointerLeave={grouped ? onPointerLeave : undefined}
      aria-label={grouped ? `${preview.photos.length} overlapping photos, showing ${displayedPhotos.length}` : 'Photo preview'}
      className={`fixed z-30 w-max ${grouped ? 'pointer-events-auto' : 'pointer-events-none'} ${
        grouped ? 'flex flex-col rounded-xl border border-jade-border-soft bg-jade-panel shadow-lg' : ''
      }`}
      style={{ left, top, width: grouped ? maxWidth : undefined, maxWidth, maxHeight }}
    >
      {grouped ? (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-y-0"
            style={{ left: bridgeLeft, width: bridgeWidth }}
          />
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 text-xs text-jade-text">
            <span>{preview.photos.length} photos</span>
            {preview.pinned ? (
              <button type="button" aria-label="Close photo chooser" className="cursor-pointer text-jade-error" onClick={() => onDismiss()}>
                Close
              </button>
            ) : <span>Choose a photo</span>}
          </div>
          <div
            className="grid auto-rows-max min-h-0 overflow-y-auto overscroll-contain p-2 pt-0"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: cellGap }}
          >
            {displayedPhotos.map((photo) => {
              const fileName = photo.filePath.split('/').pop() ?? photo.filePath;
              const time = photoDisplayTime(photo);
              const label = photo.captureDateTimeLocal?.replace('T', ' ') ??
                (time === null ? 'Unknown capture time' : new Date(time).toLocaleString());
              return (
                <button
                  key={photo.id}
                  type="button"
                  data-photo-choice
                  aria-label={`View ${fileName}, ${label}`}
                  title={`${fileName}, ${label}`}
                  className="relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg bg-jade-control text-left hover:ring-2 hover:ring-jade-river focus-visible:outline-2 focus-visible:outline-jade-river"
                  onClick={() => onSelect(photo)}
                >
                  <PreviewImage photo={photo} maxWidth={cellWidth} maxHeight={cellWidth} fillCell />
                  <span className="absolute inset-x-0 bottom-0 bg-black/76 px-2 py-1 text-xs text-white">
                    <span className="block truncate">{fileName}</span>
                    <span className="block truncate">{label}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {omittedCount > 0 && (
            <p className="shrink-0 px-3 pb-2 text-xs text-jade-text-muted">
              {omittedCount} more {omittedCount === 1 ? 'photo' : 'photos'} not shown. Zoom in to explore them.
            </p>
          )}
        </>
      ) : (
        <PreviewImage photo={preview.photos[0]} maxWidth={maxWidth} maxHeight={maxHeight} />
      )}
    </div>
  );
}

function PreviewImage({ photo, maxWidth, maxHeight, fillCell = false }: {
  photo: PhotoRecord;
  maxWidth: number;
  maxHeight: number;
  fillCell?: boolean;
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  if (status === 'error') return (
    <p className="rounded-xl bg-jade-panel p-2 text-xs text-jade-error">Thumbnail could not be loaded.</p>
  );
  return (
    <div
      aria-busy={status === 'loading'}
      className={`relative overflow-hidden ${fillCell ? 'h-full w-full' : 'w-fit rounded-xl shadow-lg'}`}
      style={!fillCell && status === 'loading' ? { width: maxWidth, height: maxHeight } : undefined}
    >
      <img
        src={getPhotoUrl('thumb', photo.filePath)}
        alt={photo.filePath.split('/').pop() ?? photo.filePath}
        className={`block transition-opacity duration-200 motion-reduce:transition-none ${
          fillCell ? 'h-full w-full object-cover' : 'h-auto w-auto'
        } ${status === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        style={{ maxWidth, maxHeight }}
        onLoad={() => setStatus('loaded')}
        onError={() => {
          console.warn('Failed to load marker preview thumbnail:', photo.filePath);
          setStatus('error');
        }}
      />
      {status === 'loading' && (
        <span
          role="status"
          aria-label={`Loading thumbnail for ${photo.filePath.split('/').pop() ?? photo.filePath}`}
          className="absolute inset-0 flex items-center justify-center bg-jade-control"
        >
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-jade-border-soft border-t-jade-river motion-reduce:animate-none" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

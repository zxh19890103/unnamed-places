import { useEffect, useRef, useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { getPhotoUrl } from '../_fns';
import { photoDisplayTime } from '../photo-utils/_photoTime';
import type { PhotoMarkerPreviewState } from '../viewer/_viewer';

type Props = {
  preview: PhotoMarkerPreviewState;
  onSelect: (photo: PhotoRecord) => void;
  onDismiss: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPin: () => void;
};

export function PhotoMarkerPreview({ preview, onSelect, onDismiss, onPointerEnter, onPointerLeave, onPin }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (preview.photos.length === 1) return;
    const element = ref.current;
    const previousFocus = document.activeElement;
    if (preview.pinned) element?.querySelector<HTMLButtonElement>('button[data-photo-choice]')?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) dismissRef.current();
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
  const margin = 8;
  const gap = 16;
  const maxWidth = Math.min(240, window.innerWidth - margin * 2);
  const maxHeight = Math.min(grouped ? 320 : 180, window.innerHeight - margin * 2);
  const preferredLeft = preview.x + gap + maxWidth <= window.innerWidth - margin
    ? preview.x + gap
    : preview.x - gap - maxWidth;
  const left = Math.max(margin, Math.min(
    preferredLeft,
    window.innerWidth - margin - maxWidth,
  ));
  const top = Math.max(margin, Math.min(
    preview.y - maxHeight / 2,
    window.innerHeight - margin - maxHeight,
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
      aria-label={grouped ? `${preview.photos.length} overlapping photos` : 'Photo preview'}
      className={`fixed z-30 w-max ${grouped ? 'pointer-events-auto' : 'pointer-events-none'} ${
        grouped ? 'flex flex-col rounded-xl border border-jade-border-soft bg-jade-panel shadow-lg' : ''
      }`}
      style={{ left, top, maxWidth, maxHeight }}
    >
      {grouped ? (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-y-0"
            style={{ left: bridgeLeft, width: bridgeWidth }}
            onClick={onPin}
          />
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 text-xs text-jade-text">
            <span>{preview.photos.length} photos</span>
            {preview.pinned ? (
              <button type="button" aria-label="Close photo chooser" className="cursor-pointer text-jade-error" onClick={onDismiss}>
                Close
              </button>
            ) : <span>Choose a photo</span>}
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain p-2 pt-0" style={{ width: maxWidth }}>
            {preview.photos.map((photo) => {
              const fileName = photo.filePath.split('/').pop() ?? photo.filePath;
              const time = photoDisplayTime(photo);
              const label = photo.captureDateTimeLocal?.replace('T', ' ') ??
                (time === null ? 'Unknown capture time' : new Date(time).toLocaleString());
              const content = (
                <>
                  <PreviewImage photo={photo} maxWidth={maxWidth - 18} maxHeight={150} />
                  <span className="block break-all pt-1 text-xs text-jade-text">{label}</span>
                  <span className="block break-all text-xs text-jade-text-muted">{fileName}</span>
                </>
              );
              return (
                <button
                  key={photo.id}
                  type="button"
                  data-photo-choice
                  aria-label={`View ${fileName}, ${label}`}
                  className="mb-2 block w-full cursor-pointer rounded-lg p-1 text-left hover:bg-jade-control focus-visible:outline-2 focus-visible:outline-jade-river"
                  onClick={() => onSelect(photo)}
                >
                  {content}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <PreviewImage photo={preview.photos[0]} maxWidth={maxWidth} maxHeight={maxHeight} />
      )}
    </div>
  );
}

function PreviewImage({ photo, maxWidth, maxHeight }: { photo: PhotoRecord; maxWidth: number; maxHeight: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return (
    <p className="rounded-xl bg-jade-panel p-2 text-xs text-jade-error">Thumbnail could not be loaded.</p>
  );
  return (
    <img
      src={getPhotoUrl('thumb', photo.filePath)}
      alt={photo.filePath.split('/').pop() ?? photo.filePath}
      className="block h-auto w-auto rounded-xl shadow-lg"
      style={{ maxWidth, maxHeight }}
      onError={() => {
        console.warn('Failed to load marker preview thumbnail:', photo.filePath);
        setFailed(true);
      }}
    />
  );
}

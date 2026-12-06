import { useState } from 'react';
import { getPhotoUrl } from '../_fns';
import type { PhotoMarkerHover } from '../viewer/_viewer';

export function PhotoMarkerPreview({ hover }: { hover: PhotoMarkerHover }) {
  const [failed, setFailed] = useState(false);
  const margin = 8;
  const gap = 16;
  const maxWidth = Math.min(240, window.innerWidth - margin * 2);
  const maxHeight = Math.min(180, window.innerHeight - margin * 2);
  const preferredLeft = hover.x + gap + maxWidth <= window.innerWidth - margin
    ? hover.x + gap
    : hover.x - gap - maxWidth;
  const left = Math.max(margin, Math.min(
    preferredLeft,
    window.innerWidth - margin - maxWidth,
  ));
  const top = Math.max(margin, Math.min(
    hover.y - maxHeight / 2,
    window.innerHeight - margin - maxHeight,
  ));
  const fileName = hover.photo.filePath.split('/').pop() ?? hover.photo.filePath;

  return (
    <div
      role="tooltip"
      aria-label={`Photo preview: ${fileName}`}
      className="pointer-events-none fixed z-20 w-max"
      style={{ left, top, maxWidth, maxHeight }}
    >
      {failed ? (
        <p className="rounded-xl bg-jade-panel p-2 text-xs text-jade-error">
          Thumbnail could not be loaded.
        </p>
      ) : (
        <img
          src={getPhotoUrl('thumb', hover.photo.filePath)}
          alt={fileName}
          className="block h-auto w-auto rounded-xl shadow-lg"
          style={{ maxWidth, maxHeight }}
          onError={() => {
            console.warn('Failed to load marker preview thumbnail:', hover.photo.filePath);
            setFailed(true);
          }}
        />
      )}
    </div>
  );
}

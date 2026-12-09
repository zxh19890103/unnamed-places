import { useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { getPhotoUrl } from '../_fns';
import { formatTourTime, type TourPhotoSize } from './_tour';

const PHOTO_WIDTHS: Record<TourPhotoSize, number> = { sm: 420, md: 600, lg: 960 };

export function TourPhotoOverlay({ photo, size }: { photo: PhotoRecord; size: TourPhotoSize }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');

  return (
    <figure
      aria-label="Current journey photo"
      aria-busy={status === 'loading'}
      style={{ width: `min(${PHOTO_WIDTHS[size]}px, calc(100vw - 24rem))` }}
      className="pointer-events-none fixed right-4 top-6 z-20 m-0 aspect-[4/3] max-h-[calc(100dvh-6rem)] overflow-hidden rounded-2xl border border-jade-border-soft bg-black/80 shadow-2xl backdrop-blur-md max-sm:top-20 max-sm:h-[24dvh] max-sm:!w-[calc(100vw-6rem)]"
    >
      {status !== 'loaded' && (
        <p role="status" className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white">
          {status === 'failed' ? 'Photo unavailable.' : 'Loading photo...'}
        </p>
      )}
      {status !== 'failed' && (
        <img
          src={getPhotoUrl('original', photo.filePath)}
          alt={`Journey photo taken ${formatTourTime(photo)}`}
          decoding="async"
          draggable={false}
          onLoad={() => setStatus('loaded')}
          onError={() => {
            console.error('Failed to load journey photo overlay:', photo.id);
            setStatus('failed');
          }}
          className={`h-full w-full object-contain transition-opacity duration-200 motion-reduce:transition-none ${status === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </figure>
  );
}

import { useLayoutEffect, useRef } from 'react';
import { Button } from '@/_components';
import type { PhotoRecord } from '@/photos/types';
import { tourCaptureDay } from './_tour';

type Props = {
  run: number;
  firstPhoto: PhotoRecord;
  lastPhoto: PhotoRecord;
  photoCount: number;
  locationCount: number;
  onComplete: (run: number) => void;
};

function formatOpeningDate(photo: PhotoRecord): string {
  const day = tourCaptureDay(photo);
  return day === null
    ? 'Capture date unavailable'
    : new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(day * 86_400_000));
}

export function TourOpeningTitle({
  run,
  firstPhoto,
  lastPhoto,
  photoCount,
  locationCount,
  onComplete,
}: Props) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    let cancelled = false;
    let timer: number | undefined;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reducedMotion ? 0 : 250,
      easing: 'ease-out',
    });
    void fade.finished.then(() => {
      if (!cancelled) timer = window.setTimeout(() => onComplete(run), 6000);
    }).catch((error: unknown) => {
      if (cancelled && error instanceof DOMException && error.name === 'AbortError') return;
      console.error('Photo Journey opening fade failed:', error);
      if (!cancelled) timer = window.setTimeout(() => onComplete(run), 6000);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      fade.cancel();
    };
  }, [run, onComplete]);

  const firstDate = formatOpeningDate(firstPhoto);
  const lastDate = formatOpeningDate(lastPhoto);
  return (
    <>
      <div
        aria-hidden="true"
        data-tour-opening-backdrop
        className="pointer-events-none fixed inset-0 z-46 bg-slate-900/15 backdrop-blur-md"
      />
      <div className="pointer-events-none fixed inset-0 z-47 flex items-center justify-center p-4">
        <div
          ref={card}
          data-tour-opening
          className="pointer-events-auto w-max max-w-full rounded-2xl bg-amber-50/95 px-12 py-8 text-center text-slate-800 shadow-lg backdrop-blur-md"
        >
          <div role="status" aria-live="polite" aria-atomic="true">
            <p className="text-[10px] font-medium tracking-[0.25em] text-slate-500">
              A JOURNEY THROUGH TIME
            </p>
            <h2 className="mt-3 text-4xl leading-snug">Photo Journey</h2>
            <div aria-hidden="true" className="my-4 flex items-center justify-center gap-2">
              <span className="h-px w-12 bg-slate-300" />
              <span className="size-1.5 rounded-full bg-jade-lotus" />
              <span className="h-px w-12 bg-slate-300" />
            </div>
            <p className="text-sm text-slate-600">
              {firstDate === lastDate ? firstDate : `${firstDate} to ${lastDate}`}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {photoCount} {photoCount === 1 ? 'media item' : 'media items'}
              {' / '}
              {locationCount} {locationCount === 1 ? 'location' : 'locations'}
            </p>
          </div>
          <Button
            size="sm"
            variant="selected"
            className="mt-5"
            aria-label="Skip journey opening"
            onClick={() => onComplete(run)}
          >
            Skip
          </Button>
        </div>
      </div>
    </>
  );
}

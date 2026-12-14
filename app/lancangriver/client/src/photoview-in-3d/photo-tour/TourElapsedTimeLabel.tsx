import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { tourCaptureDay } from './_tour';
import { formatTourElapsed } from './_tourLabels';
import { waitForTransition } from './_worldTransition';

type ElapsedTimeLabel = {
  photoId: string;
  run: number;
  text: string;
  expiresAt: number;
};

export function useTourElapsedTimeLabel(
  stop: { photo: PhotoRecord; time: number } | null,
  run: number,
  blocked: boolean,
) {
  const photoId = stop?.photo.id ?? null;
  const time = stop?.time ?? null;
  const calendarDay = stop ? tourCaptureDay(stop.photo) : null;
  const previous = useRef({ photoId, time, calendarDay, run });
  const timer = useRef<number | null>(null);
  const current = useRef<ElapsedTimeLabel | null>(null);
  const [label, setLabel] = useState<ElapsedTimeLabel | null>(null);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { photoId, time, calendarDay, run };
    if (!blocked && from.photoId === photoId && from.run === run) return;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const text = !blocked && photoId !== null && time !== null &&
      from.photoId !== null && from.photoId !== photoId && from.time !== null && from.run === run
      ? formatTourElapsed(from.time, time, from.calendarDay, calendarDay)
      : null;
    const presentation = text && photoId !== null
      ? { photoId, run, text, expiresAt: performance.now() + 4000 }
      : null;
    current.current = presentation;
    setLabel(presentation);
    if (presentation) {
      const expiry = window.setTimeout(() => {
        if (timer.current !== expiry) return;
        timer.current = null;
        current.current = null;
        setLabel(null);
      }, 4000);
      timer.current = expiry;
    }
  }, [photoId, time, calendarDay, run, blocked]);

  useLayoutEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    current.current = null;
  }, []);

  const waitForLabel = useCallback(async (signal: AbortSignal) => {
    const presentation = current.current;
    while (presentation && current.current === presentation) {
      const remaining = presentation.expiresAt - performance.now();
      if (remaining <= 0) break;
      if (!await waitForTransition(remaining, signal)) return false;
    }
    return !signal.aborted;
  }, []);

  return { elapsedLabel: label, waitForElapsedLabel: waitForLabel };
}

export function TourElapsedTimeLabel({ label }: { label: ElapsedTimeLabel }) {
  return (
    <div
      role="status"
      aria-label="Elapsed time between photos"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none rounded-2xl px-1 bg-jade-100/60 fixed left-1/2 top-1/2 z-30 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 animate-[tour-elapsed-fade_4s_ease-in-out_both] text-center text-xl text-jade-950 motion-reduce:animate-none sm:text-3xl"
    >
      {label.text}
    </div>
  );
}

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { PhotoRecord } from '@/photos/types';
import { tourCaptureDay } from './_tour';
import { formatTourElapsed } from './_tourLabels';

const TYPING_INTERVAL_MS = 80;
const FINAL_HOLD_MS = 2000;

type ElapsedTimeLabel = {
  photoId: string;
  run: number;
  text: string;
  reducedMotion: boolean;
};

type ElapsedPresentation = ElapsedTimeLabel & {
  completed: Promise<boolean>;
  finish: (completed: boolean) => void;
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
  const current = useRef<ElapsedPresentation | null>(null);
  const [label, setLabel] = useState<ElapsedTimeLabel | null>(null);

  const finishCurrent = useCallback((completed: boolean) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const presentation = current.current;
    current.current = null;
    presentation?.finish(completed);
  }, []);

  useLayoutEffect(() => {
    const from = previous.current;
    if (from.run !== run) {
      previous.current = { photoId: null, time: null, calendarDay: null, run };
    }
    if (!blocked && photoId !== null && from.photoId === photoId && from.run === run) return;
    finishCurrent(false);
    if (blocked || photoId === null) {
      setLabel(null);
      return;
    }
    previous.current = { photoId, time, calendarDay, run };
    const text =
      !blocked &&
      photoId !== null &&
      time !== null &&
      from.photoId !== null &&
      from.photoId !== photoId &&
      from.time !== null &&
      from.run === run
        ? formatTourElapsed(from.time, time, from.calendarDay, calendarDay)
        : null;
    let presentation: ElapsedPresentation | null = null;
    if (text && photoId !== null) {
      let finish!: (completed: boolean) => void;
      const completed = new Promise<boolean>((resolve) => {
        finish = resolve;
      });
      presentation = {
        photoId,
        run,
        text,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        completed,
        finish,
      };
    }
    current.current = presentation;
    setLabel(presentation);
  }, [photoId, time, calendarDay, run, blocked, finishCurrent]);

  useLayoutEffect(() => () => finishCurrent(false), [finishCurrent]);

  const onLabelTyped = useCallback(
    (typed: ElapsedTimeLabel) => {
      if (current.current !== typed || timer.current !== null) return;
      timer.current = window.setTimeout(() => {
        if (current.current !== typed) return;
        finishCurrent(true);
        setLabel(null);
      }, FINAL_HOLD_MS);
    },
    [finishCurrent],
  );

  const waitForLabel = useCallback(
    (signal: AbortSignal): Promise<boolean> => {
      if (signal.aborted) return Promise.resolve(false);
      const presentation = current.current;
      if (!presentation) return Promise.resolve(true);
      return new Promise((resolve) => {
        const finish = (completed: boolean) => {
          signal.removeEventListener('abort', abort);
          resolve(completed && !signal.aborted);
        };
        const abort = () => {
          if (current.current === presentation) {
            finishCurrent(false);
            setLabel(null);
          }
          finish(false);
        };
        signal.addEventListener('abort', abort, { once: true });
        void presentation.completed.then(finish);
      });
    },
    [finishCurrent],
  );

  return {
    elapsedLabel: label,
    onElapsedLabelTyped: onLabelTyped,
    waitForElapsedLabel: waitForLabel,
  };
}

export function TourElapsedTimeLabel({
  label,
  onTyped,
}: {
  label: ElapsedTimeLabel;
  onTyped: (label: ElapsedTimeLabel) => void;
}) {
  const [characters, setCharacters] = useState(label.reducedMotion ? label.text.length : 0);

  useLayoutEffect(() => {
    if (characters === label.text.length) {
      onTyped(label);
      return;
    }
    const timer = window.setTimeout(() => setCharacters(characters + 1), TYPING_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [characters, label, onTyped]);

  return (
    <div
      id="photo-tour-elapsed-label"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed left-1/2 top-1/2 z-30 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-amber-50/95 px-6 py-4 text-center text-slate-800 shadow-lg backdrop-blur-md sm:px-8 sm:py-5"
    >
      <span className="sr-only">{label.text}</span>
      <div aria-hidden="true">
        <div className="text-[10px] font-medium tracking-[0.25em] text-slate-500">
          TIME PASSES
        </div>
        <div className="my-3 flex items-center justify-center gap-2">
          <span className="h-px w-8 bg-slate-300" />
          <span className="size-1.5 rounded-full bg-jade-lotus" />
          <span className="h-px w-8 bg-slate-300" />
        </div>
        <div className="grid text-2xl leading-snug sm:text-3xl">
          <span className="invisible col-start-1 row-start-1">{label.text}</span>
          <span className="col-start-1 row-start-1">{label.text.slice(0, characters)}</span>
        </div>
      </div>
    </div>
  );
}

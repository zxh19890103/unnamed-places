import { useLayoutEffect, useRef, useState } from 'react';
import { formatTourElapsed } from './_tourLabels';

type Props = {
  photoId: string;
  time: number;
  calendarDay: number | null;
  blocked: boolean;
};

export function TourElapsedTimeLabel({ photoId, time, calendarDay, blocked }: Props) {
  const previous = useRef({ photoId, time, calendarDay });
  const timer = useRef<number | null>(null);
  const [label, setLabel] = useState<string | null>(null);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { photoId, time, calendarDay };
    if (!blocked && from.photoId === photoId) return;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const text = !blocked && from.photoId !== photoId
      ? formatTourElapsed(from.time, time, from.calendarDay, calendarDay) : null;
    setLabel(text);
    if (text) {
      const expiry = window.setTimeout(() => {
        if (timer.current !== expiry) return;
        timer.current = null;
        setLabel(null);
      }, 4000);
      timer.current = expiry;
    }
  }, [photoId, time, calendarDay, blocked]);

  useLayoutEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  if (blocked || !label) return null;
  return (
    <div
      key={photoId}
      role="status"
      aria-label="Elapsed time between photos"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none rounded-2xl px-1 bg-jade-100/60 fixed left-1/2 top-1/2 z-30 max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 animate-[tour-elapsed-fade_4s_ease-in-out_both] text-center text-xl text-jade-950 motion-reduce:animate-none sm:text-3xl"
    >
      {label}
    </div>
  );
}

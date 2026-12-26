import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ClockIcon, SewingPinIcon } from '@radix-ui/react-icons';
import type { PhotoRecord } from '@/photos/types';
import { lookupAddress } from '../_reverseGeocode';
import { formatTourPlaybackTime, type TourVisit } from './_tour';

type Address = { primary: string; secondary: string };
const UNAVAILABLE: Address = { primary: 'Address unavailable', secondary: '' };

export function TourLocationAddress({ visit, run, blocked, photo }: {
  visit: TourVisit | null;
  run: number;
  blocked: boolean;
  photo: PhotoRecord | null;
}) {
  const cache = useRef<{ run: number; values: Map<string, Address> }>({ run, values: new Map() });
  if (cache.current.run !== run) cache.current = { run, values: new Map() };
  const inFlight = useRef(new Map<string, Promise<Address>>());
  const [result, setResult] = useState<{ key: string; run: number; address: Address } | null>(null);
  const [characters, setCharacters] = useState(0);
  const key = !blocked ? visit?.key ?? null : null;
  const address = result?.run === run && result.key === key ? result.address : null;
  const text = address ? [address.primary, address.secondary].filter(Boolean).join('\n') : '';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    if (!visit || key === null) return;
    let current = true;
    const controller = new AbortController();
    const cached = cache.current.values.get(key);
    setResult(cached ? { key, run, address: cached } : null);
    setCharacters(0);
    if (!cached) {
      let timedOut = false;
      const timeout = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 10_000);
      const requestKey = `${run}:${key}`;
      const request = inFlight.current.get(requestKey) ??
        lookupAddress({ lat: visit.representativeLat, lng: visit.representativeLng }, controller.signal);
      inFlight.current.set(requestKey, request);
      void request.then((value) => {
        if (!current || controller.signal.aborted || cache.current.run !== run) return;
        cache.current.values.set(key, value);
        setResult({ key, run, address: value });
      }).catch((error: unknown) => {
        if (!current || (controller.signal.aborted && !timedOut)) return;
        console.error('Photo Journey address lookup failed:', timedOut ? 'request timed out' : error);
        setResult({ key, run, address: UNAVAILABLE });
      }).finally(() => window.clearTimeout(timeout));
      return () => {
        current = false;
        window.clearTimeout(timeout);
        controller.abort();
        if (inFlight.current.get(requestKey) === request) inFlight.current.delete(requestKey);
      };
    }
    return () => { current = false; controller.abort(); };
  }, [key, run, visit]);

  useEffect(() => {
    if (!address) return;
    if (reducedMotion) {
      setCharacters(text.length);
      return;
    }
    if (characters < text.length) {
      const timer = window.setTimeout(() => setCharacters((value) => value + 1), 50);
      return () => window.clearTimeout(timer);
    }
  }, [address, text, characters, reducedMotion]);

  if (blocked || (key === null && photo === null)) return null;
  const visible = reducedMotion ? text : text.slice(0, characters);
  const [primary, secondary] = visible.split('\n');
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{text.replace('\n', ', ')}</span>
      <div
        data-tour-location-label
        className="pointer-events-none fixed left-4 top-4 z-45 w-fit max-w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-300 bg-white/95 px-3 py-2.5 text-sm text-slate-800 shadow-lg backdrop-blur-md"
      >
        {key !== null && (
          <div aria-hidden="true" className="flex items-start gap-2">
            <SewingPinIcon className="mt-0.5 size-4 shrink-0 text-slate-500" />
            <div className="min-w-0 whitespace-pre-line break-words">
              {address ? (
                <>
                  <div className="font-semibold leading-snug">{primary}</div>
                  {secondary && <div className="mt-0.5 text-xs leading-relaxed text-slate-500">{secondary}</div>}
                </>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="size-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700 motion-reduce:animate-none" />
                  Loading address...
                </div>
              )}
            </div>
          </div>
        )}
        {photo && (
          <div
            role="status"
            aria-label="Current photo capture time"
            aria-atomic="true"
            className={`flex items-center gap-2 text-xs tabular-nums text-slate-600 ${key !== null ? 'mt-2 border-t border-slate-200 pt-2' : ''}`}
          >
            <ClockIcon aria-hidden="true" className="size-4 shrink-0" />
            <time dateTime={photo.takenAt ?? undefined}>
              {formatTourPlaybackTime(photo)}
            </time>
          </div>
        )}
      </div>
    </>
  );
}

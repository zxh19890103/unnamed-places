import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lookupAddress } from '../_reverseGeocode';
import type { TourVisit } from './_tour';

type Address = { primary: string; secondary: string };
const UNAVAILABLE: Address = { primary: 'Address unavailable', secondary: '' };

export function TourLocationAddress({ visit, run, blocked }: {
  visit: TourVisit | null;
  run: number;
  blocked: boolean;
}) {
  const cache = useRef<{ run: number; values: Map<string, Address> }>({ run, values: new Map() });
  if (cache.current.run !== run) cache.current = { run, values: new Map() };
  const inFlight = useRef(new Map<string, Promise<Address>>());
  const element = useRef<HTMLDivElement>(null);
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

  if (key === null) return null;
  const visible = reducedMotion ? text : text.slice(0, characters);
  const [primary, secondary] = visible.split('\n');
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{text.replace('\n', ', ')}</span>
      <div
        ref={element}
        aria-hidden="true"
        className="pointer-events-none fixed bottom-4 right-4 z-30 max-w-[calc(100vw-2rem)] whitespace-pre-line rounded-2xl border border-slate-500 bg-jade-panel/95 px-3 py-2 text-center text-sm text-jade-text shadow-lg backdrop-blur-md"
      >
        {address ? (
          <>
            <div className="font-semibold">{primary}</div>
            {secondary && <div className="text-xs text-jade-text-muted">{secondary}</div>}
          </>
        ) : (
          <div className="flex items-center justify-center gap-2">
            <span className="size-4 animate-spin rounded-full border-2 border-slate-400 border-t-jade-text motion-reduce:animate-none" />
            Loading address...
          </div>
        )}
      </div>
    </>
  );
}

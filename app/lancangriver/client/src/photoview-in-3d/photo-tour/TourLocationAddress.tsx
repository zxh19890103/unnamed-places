import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fetchGeoReverse } from '@/jobs/api';
import type { JourneyGeoNode } from '@/photos/types';
import { hasPhotoLocation } from '../photo-map/_photoMap';

type Address = { primary: string; secondary: string };
type Position = { left: number; top: number; width: number };
const UNAVAILABLE: Address = { primary: 'Address unavailable', secondary: '' };
const FIELDS = [
  'hamlet', 'village', 'town', 'locality', 'municipality', 'city_district',
  'district', 'city', 'county', 'state_district', 'state', 'province', 'region', 'country',
];
let nextRequestTime = 0;

function formatAddress(value: unknown): Address {
  if (!value || typeof value !== 'object' || !('address' in value) ||
      !value.address || typeof value.address !== 'object' || Array.isArray(value.address)) {
    throw new Error('Reverse geocoder returned no usable address.');
  }
  const address = value.address as Record<string, unknown>;
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const field of FIELDS) {
    const raw = address[field];
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    const key = name.toLocaleLowerCase();
    if (name && !seen.has(key)) {
      seen.add(key);
      parts.push(name);
    }
  }
  if (!parts.length) throw new Error('Reverse geocoder returned no administrative names.');
  return { primary: parts[0], secondary: parts.slice(1).join(' · ') };
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    const abort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function lookup(node: JourneyGeoNode, signal: AbortSignal): Promise<Address> {
  const photos = node.photos.filter(hasPhotoLocation);
  if (!photos.length) throw new Error('Journey location has no valid photo coordinates.');
  const lat = photos.reduce((sum, photo) => sum + photo.lat, 0) / photos.length;
  const lng = photos.reduce((sum, photo) => sum + photo.lng, 0) / photos.length;
  while (performance.now() < nextRequestTime) {
    await wait(nextRequestTime - performance.now(), signal);
  }
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  nextRequestTime = performance.now() + 1000;
  return formatAddress(await fetchGeoReverse(lat, lng, signal));
}

export function TourLocationAddress({ node, run, blocked, elapsedVisible }: {
  node: JourneyGeoNode | null;
  run: number;
  blocked: boolean;
  elapsedVisible: boolean;
}) {
  const cache = useRef<{ run: number; values: Map<string, Address> }>({ run, values: new Map() });
  if (cache.current.run !== run) cache.current = { run, values: new Map() };
  const inFlight = useRef(new Map<string, Promise<Address>>());
  const element = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ key: string; run: number; address: Address } | null>(null);
  const [characters, setCharacters] = useState(0);
  const [corner, setCorner] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const key = !blocked ? node?.chipKey ?? null : null;
  const address = result?.run === run && result.key === key ? result.address : null;
  const text = address ? [address.primary, address.secondary].filter(Boolean).join('\n') : '';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    if (!node || !key) return;
    let current = true;
    const controller = new AbortController();
    const cached = cache.current.values.get(key);
    setResult(cached ? { key, run, address: cached } : null);
    setCharacters(0);
    setCorner(false);
    setPosition(null);
    if (!cached) {
      let timedOut = false;
      const timeout = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 10_000);
      const requestKey = `${run}:${key}`;
      const request = inFlight.current.get(requestKey) ?? lookup(node, controller.signal);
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
  }, [key, run, node]);

  useEffect(() => {
    if (!address) return;
    if (reducedMotion) {
      setCharacters(text.length);
      setCorner(true);
      return;
    }
    if (characters < text.length) {
      const timer = window.setTimeout(() => setCharacters((value) => value + 1), 50);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setCorner(true), 2000);
    return () => window.clearTimeout(timer);
  }, [address, text, characters, reducedMotion]);

  useLayoutEffect(() => {
    if (!key || !element.current) return;
    const selector = '#photo-tour-elapsed-label, #photo-tour-controls:not([hidden]), figure[aria-label="Current journey photo"], [aria-label="Current photo capture time"], [data-tour-world-loading]';
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.current;
      if (!box) return;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const obstacles = Array.from(document.querySelectorAll(selector), (item) => item.getBoundingClientRect())
        .filter((rect) => rect.width && rect.height);
      const xs = [16, width - 16, ...obstacles.flatMap((rect) => [Math.max(16, rect.left - 12), Math.min(width - 16, rect.right + 12)])];
      const ys = [16, height - 16, ...obstacles.flatMap((rect) => [Math.max(16, rect.top - 12), Math.min(height - 16, rect.bottom + 12)])];
      const elapsed = document.getElementById('photo-tour-elapsed-label')?.getBoundingClientRect();
      const targetTop = Math.max(height / 2 + 32, (elapsed?.bottom ?? 0) + 12);
      let best: Position | null = null;
      let bestScore = Infinity;
      for (const left of xs) for (const right of xs) for (const top of ys) for (const bottom of ys) {
        const availableWidth = right - left;
        const availableHeight = bottom - top;
        if (availableWidth < Math.min(120, width - 32) || availableHeight < box.offsetHeight) continue;
        if (obstacles.some((rect) => left < rect.right + 12 && right > rect.left - 12 &&
          top < rect.bottom + 12 && bottom > rect.top - 12)) continue;
        const candidateWidth = Math.min(352, availableWidth);
        const x = Math.max(left, Math.min(right - candidateWidth, corner ? width - 16 - candidateWidth : (width - candidateWidth) / 2));
        const y = Math.max(top, Math.min(bottom - box.offsetHeight, corner ? height - 16 - box.offsetHeight : targetTop));
        const dx = corner ? width - 16 - (x + candidateWidth) : x + candidateWidth / 2 - width / 2;
        const dy = corner ? height - 16 - (y + box.offsetHeight) : y - targetTop;
        const score = dx * dx + dy * dy + (!corner && y < targetTop ? height * height : 0);
        if (score < bestScore) { best = { left: x, top: y, width: candidateWidth }; bestScore = score; }
      }
      const next = best ?? { left: 16, top: targetTop, width: Math.min(352, width - 32) };
      setPosition((previous) => previous?.left === next.left && previous.top === next.top && previous.width === next.width ? previous : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    const attributes = new MutationObserver(schedule);
    const observe = () => {
      resize.disconnect();
      if (element.current) resize.observe(element.current);
      document.querySelectorAll(selector).forEach((item) => {
        resize.observe(item);
        attributes.observe(item, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      });
      schedule();
    };
    const children = new MutationObserver(observe);
    children.observe(document.body, { childList: true });
    observe();
    update();
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      attributes.disconnect();
      children.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [key, corner, elapsedVisible]);

  if (!key) return null;
  const visible = reducedMotion ? text : text.slice(0, characters);
  const [primary, secondary] = visible.split('\n');
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{text.replace('\n', ', ')}</span>
      <div
        ref={element}
        aria-hidden="true"
        style={position ? { left: position.left, top: position.top, width: position.width }
          : { left: '50%', top: 'calc(50% + 2rem)', transform: 'translateX(-50%)' }}
        className="pointer-events-none fixed z-30 max-w-[calc(100vw-2rem)] whitespace-pre-line rounded-xl border border-jade-border-soft bg-black/80 px-3 py-2 text-center text-sm text-white shadow-lg transition-[left,top] duration-700 ease-in-out motion-reduce:transition-none"
      >
        {address ? (
          <>
            <div className="font-semibold">{primary}</div>
            {secondary && <div className="text-xs text-white/80">{secondary}</div>}
          </>
        ) : (
          <div className="flex items-center gap-2">
            <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
            Loading address...
          </div>
        )}
      </div>
    </>
  );
}

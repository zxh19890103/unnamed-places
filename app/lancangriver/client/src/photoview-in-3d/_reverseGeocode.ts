import { fetchGeoReverse } from '@/jobs/api';
import type { LatLng } from './terrain/_tile';

type Address = { primary: string; secondary: string };

const FIELDS = [
  'hamlet',
  'village',
  'town',
  'locality',
  'municipality',
  'city_district',
  'county',
  'district',
  'city',
  'region',
  'state_district',
  'state',
  'province',
  'country',
];
let nextRequestTime = 0;

function formatAddress(value: unknown): Address {
  if (
    !value ||
    typeof value !== 'object' ||
    !('address' in value) ||
    !value.address ||
    typeof value.address !== 'object' ||
    Array.isArray(value.address)
  ) {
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

export async function lookupAddress({ lat, lng }: LatLng, signal: AbortSignal): Promise<Address> {
  while (performance.now() < nextRequestTime) {
    await wait(nextRequestTime - performance.now(), signal);
  }
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  nextRequestTime = performance.now() + 1000;
  return formatAddress(await fetchGeoReverse(lat, lng, signal));
}

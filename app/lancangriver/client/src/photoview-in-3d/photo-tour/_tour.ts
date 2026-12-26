import type { JourneyGeoNode, PhotoRecord } from '@/photos/types';
import { hasPhotoLocation } from '../photo-map/_photoMap';
import { captureTime } from '../photo-utils/_photoDaylight';

export function buildPhotoTour(photos: readonly PhotoRecord[]) {
  let missingLocation = 0;
  let missingTime = 0;
  const stops: Array<{ photo: PhotoRecord; time: number }> = [];
  for (const photo of photos) {
    const located = hasPhotoLocation(photo);
    const time = captureTime(photo);
    if (!located) missingLocation++;
    if (time === null) missingTime++;
    if (located && time !== null) stops.push({ photo, time });
  }
  stops.sort((a, b) => a.time - b.time ||
    (a.photo.id < b.photo.id ? -1 : a.photo.id > b.photo.id ? 1 : 0));
  return { stops, missingLocation, missingTime, excluded: photos.length - stops.length };
}

export type TourVisit = {
  key: string;
  node: JourneyGeoNode;
  representativeLat: number;
  representativeLng: number;
};

export function buildTourVisits(
  stops: ReadonlyArray<{ photo: PhotoRecord }>,
  locations: ReadonlyMap<string, JourneyGeoNode>,
): Array<TourVisit | null> {
  const visits: Array<TourVisit | null> = [];
  for (let start = 0; start < stops.length;) {
    const node = locations.get(stops[start].photo.id);
    if (!node) {
      visits.push(null);
      start++;
      continue;
    }
    let end = start;
    let lat = 0;
    let lng = 0;
    while (end < stops.length && locations.get(stops[end].photo.id)?.chipKey === node.chipKey) {
      lat += stops[end].photo.lat;
      lng += stops[end].photo.lng;
      end++;
    }
    const visit: TourVisit = {
      key: String(start),
      node,
      representativeLat: lat / (end - start),
      representativeLng: lng / (end - start),
    };
    while (start < end) { visits.push(visit); start++; }
  }
  return visits;
}

export type TourSpeed = 0.5 | 1 | 2;
export type TourCameraHeight = 300 | 600 | 1200 | 2400;
export type TourPhotoSize = 'sm' | 'md' | 'lg';
export type TourMode = 'chip' | 'all';
export type TourState = {
  status: 'idle' | 'opening' | 'flying' | 'holding' | 'paused' | 'ended';
  mode: TourMode;
  autoplay: boolean;
  index: number;
  photoIndex: number;
  run: number;
  navigation: number;
  speed: TourSpeed;
  showVisited: boolean;
  firstPerson: boolean;
  cameraHeight: TourCameraHeight;
  photoSize: TourPhotoSize;
  photoSunlight: boolean;
  waitForTiles: boolean;
  viewChanging: boolean;
  visited: ReadonlySet<string>;
  error: string | null;
};

export const initialTourState: TourState = {
  status: 'idle',
  mode: 'chip',
  autoplay: false,
  index: 0,
  photoIndex: 0,
  run: 0,
  navigation: 0,
  speed: 1,
  showVisited: true,
  firstPerson: false,
  cameraHeight: 300,
  photoSize: 'md',
  photoSunlight: false,
  waitForTiles: true,
  viewChanging: false,
  visited: new Set(),
  error: null,
};

type TourAction =
  | { type: 'start'; mode: TourMode; index: number }
  | { type: 'opening-complete'; run: number }
  | { type: 'exit' | 'pause' | 'resume' | 'end' }
  | { type: 'select'; index: number; autoplay?: boolean }
  | { type: 'arrive'; id: string }
  | { type: 'speed'; speed: TourSpeed }
  | { type: 'visited'; value: boolean }
  | { type: 'first-person'; value: boolean }
  | { type: 'camera-height'; height: TourCameraHeight }
  | { type: 'photo-size'; size: TourPhotoSize }
  | { type: 'photo-sunlight'; value: boolean }
  | { type: 'wait-for-tiles'; value: boolean }
  | { type: 'view-ready' }
  | { type: 'fail'; message: string };

export function tourReducer(state: TourState, action: TourAction): TourState {
  switch (action.type) {
    case 'start':
      return { ...state, mode: action.mode, status: 'opening', autoplay: true, index: action.index, photoIndex: action.index, run: state.run + 1, navigation: state.navigation + 1, visited: new Set(), viewChanging: false, error: null };
    case 'opening-complete':
      return state.status === 'opening' && state.run === action.run
        ? { ...state, status: 'flying' }
        : state;
    case 'exit':
      return { ...initialTourState, run: state.run, speed: state.speed, showVisited: state.showVisited, firstPerson: state.firstPerson, cameraHeight: state.cameraHeight, photoSize: state.photoSize, photoSunlight: state.photoSunlight, waitForTiles: state.waitForTiles };
    case 'pause':
      return state.status === 'idle' || (state.status === 'ended' && !state.viewChanging) ? state :
        { ...state, status: state.status === 'ended' ? 'ended' : 'paused', autoplay: false, viewChanging: false };
    case 'resume':
      return { ...state, status: 'flying', autoplay: true, navigation: state.navigation + 1, viewChanging: false, error: null };
    case 'select':
      return { ...state, index: action.index, photoIndex: state.firstPerson ? state.photoIndex : action.index, navigation: state.navigation + 1, status: 'flying', autoplay: action.autoplay ?? false, viewChanging: false, error: null };
    case 'arrive':
      return {
        ...state,
        status: state.autoplay ? 'holding' : 'paused',
        photoIndex: state.index,
        viewChanging: false,
        visited: new Set([...state.visited, action.id]),
      };
    case 'end':
      return { ...state, status: 'ended', autoplay: false };
    case 'speed':
      return { ...state, speed: action.speed };
    case 'visited':
      return { ...state, showVisited: action.value };
    case 'first-person':
      return {
        ...state,
        firstPerson: action.value,
        photoIndex: state.index,
        viewChanging: state.status !== 'idle',
        navigation: state.navigation + 1,
        error: null,
      };
    case 'view-ready':
      return { ...state, viewChanging: false };
    case 'camera-height':
      return {
        ...state,
        cameraHeight: action.height,
        viewChanging: state.firstPerson && state.status !== 'idle',
        navigation: state.navigation + 1,
        error: null,
      };
    case 'photo-size':
      return { ...state, photoSize: action.size };
    case 'photo-sunlight':
      return { ...state, photoSunlight: action.value };
    case 'wait-for-tiles':
      return { ...state, waitForTiles: action.value };
    case 'fail':
      return { ...state, status: 'paused', autoplay: false, viewChanging: false, error: action.message };
  }
}

export function formatTourTime(photo: PhotoRecord): string {
  const local = photo.captureDateTimeLocal;
  if (local) return `${local.replace('T', ' ')}${photo.captureOffset ? ` ${photo.captureOffset}` : ''}`;
  const time = captureTime(photo);
  return time === null ? 'Capture time unavailable' : new Date(time).toLocaleString();
}

function tourCaptureDate(photo: PhotoRecord): Date | null {
  const time = captureTime(photo);
  if (time === null) return null;
  const local = photo.captureDateTimeLocal;
  const date = new Date(local ? `${local}Z` : time);
  if (!Number.isFinite(date.getTime())) {
    console.warn('Invalid photo-local capture time for journey clock:', photo.id);
    return null;
  }
  return date;
}

export function tourCaptureDay(photo: PhotoRecord): number | null {
  const date = tourCaptureDate(photo);
  if (!date) return null;
  const local = photo.captureDateTimeLocal;
  const day = new Date(0);
  day.setUTCFullYear(
    local ? date.getUTCFullYear() : date.getFullYear(),
    local ? date.getUTCMonth() : date.getMonth(),
    local ? date.getUTCDate() : date.getDate(),
  );
  return day.getTime() / 86_400_000;
}

export function formatTourPlaybackTime(photo: PhotoRecord): string {
  const date = tourCaptureDate(photo);
  if (!date) return 'Capture time unavailable';
  const local = photo.captureDateTimeLocal;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    ...(local ? { timeZone: 'UTC' } : {}),
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.weekday} ${parts.month}/${parts.day}/${parts.year.padStart(4, '0')} ${parts.hour}:${parts.minute} ${parts.dayPeriod.toUpperCase()}`;
}

export const JOURNEY_MUSIC_KEY = 'lancangriver.journey-music.v1';
const CHANGE_EVENT = 'journey-music-changed';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]+$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be',
]);

export type MusicSource = { kind: 'video'; id: string } | { kind: 'playlist'; id: string };
export type MusicPreferences = { version: 1; source: MusicSource; revision: string };
export const DEFAULT_MUSIC_SOURCE: MusicSource = { kind: 'video', id: 'Ze522tfDxvQ' };

function isMusicSource(value: unknown): value is MusicSource {
  return typeof value === 'object' && value !== null && 'kind' in value && 'id' in value &&
    typeof value.id === 'string' &&
    (value.kind === 'video' ? VIDEO_ID.test(value.id) : value.kind === 'playlist' && PLAYLIST_ID.test(value.id));
}

export function formatMusicSource(source: MusicSource): string {
  return source.kind === 'video'
    ? `https://www.youtube.com/watch?v=${source.id}`
    : `https://www.youtube.com/playlist?list=${source.id}`;
}

export function parseMusicSource(input: string): MusicSource {
  const value = input.trim();
  if (VIDEO_ID.test(value)) return { kind: 'video', id: value };
  const invalid = () => new Error('Enter a YouTube video ID or an HTTPS YouTube video or playlist URL.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  if (url.protocol !== 'https:' || !YOUTUBE_HOSTS.has(url.hostname) ||
      url.username || url.password || url.port) throw invalid();
  const parameter = (name: string) => {
    const values = url.searchParams.getAll(name);
    if (new Set(values).size > 1) throw new Error(`Conflicting YouTube ${name} identifiers.`);
    return values[0] ?? null;
  };
  const video = parameter('v');
  const playlist = parameter('list');
  const path = url.pathname.replace(/\/$/, '');
  const pathVideo = url.hostname === 'youtu.be'
    ? path.match(/^\/([A-Za-z0-9_-]{11})$/)?.[1]
    : path.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})$/)?.[1];
  const supported = url.hostname === 'youtu.be'
    ? !!pathVideo
    : !!pathVideo || path === '/watch' || path === '/playlist' || path === '/embed/videoseries';
  if (!supported || (pathVideo && video !== null && video !== pathVideo)) throw invalid();
  if (playlist !== null) {
    if (!PLAYLIST_ID.test(playlist)) throw new Error('The YouTube playlist identifier is missing or invalid.');
    return { kind: 'playlist', id: playlist };
  }
  const id = pathVideo ?? (path === '/watch' ? video : null);
  if (!id || !VIDEO_ID.test(id)) throw invalid();
  return { kind: 'video', id };
}

export function readMusicPreferences(): MusicPreferences {
  const saved = localStorage.getItem(JOURNEY_MUSIC_KEY);
  if (saved === null) return { version: 1, source: { ...DEFAULT_MUSIC_SOURCE }, revision: 'default' };
  let value: unknown;
  try {
    value = JSON.parse(saved);
  } catch {
    throw new Error('Saved background music could not be read. Restore the default in Photo Settings.');
  }
  if (typeof value !== 'object' || value === null ||
      !('version' in value) || value.version !== 1 ||
      !('revision' in value) || typeof value.revision !== 'string' || !value.revision ||
      !('source' in value) || !isMusicSource(value.source)) {
    throw new Error('Saved background music is invalid. Restore the default in Photo Settings.');
  }
  return { version: 1, source: value.source, revision: value.revision };
}

export function saveMusicPreferences(source: MusicSource): MusicPreferences {
  if (!isMusicSource(source)) throw new Error('The background music source is invalid.');
  const preferences: MusicPreferences = { version: 1, source, revision: crypto.randomUUID() };
  localStorage.setItem(JOURNEY_MUSIC_KEY, JSON.stringify(preferences));
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return preferences;
}

export function subscribeMusicPreferences(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === JOURNEY_MUSIC_KEY || event.key === null) listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', listener);
  window.addEventListener('pageshow', listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', listener);
    window.removeEventListener('pageshow', listener);
  };
}

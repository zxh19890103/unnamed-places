import type { PhotoRecord } from '@/photos/types';
import { captureTime } from '../photo-utils/_photoDaylight';
import type { SceneWeather } from '../viewer/_viewer';

type Location = { lat: number; lng: number };

export type WeatherSample = {
  weather: SceneWeather;
  cloudCover: number;
  weatherCode: number;
  time: number;
  unsupportedCondition: 'fog' | 'snow' | null;
};

const CURRENT_CACHE_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const WEATHER_CODES = new Set([
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77,
  80, 81, 82, 85, 86, 95, 96, 99,
]);
const RAIN_AND_STORM_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const FOG_CODES = new Set([45, 48]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Open-Meteo returned an invalid response.');
  }
  return value as Record<string, unknown>;
}

function sample(cloudCover: unknown, weatherCode: unknown, time: unknown): WeatherSample {
  if (
    typeof cloudCover !== 'number' || !Number.isFinite(cloudCover) ||
    cloudCover < 0 || cloudCover > 100 ||
    typeof weatherCode !== 'number' || !WEATHER_CODES.has(weatherCode) ||
    typeof time !== 'number' || !Number.isFinite(new Date(time * 1000).getTime())
  ) {
    throw new Error('Open-Meteo returned incomplete or unsupported weather data.');
  }
  return {
    weather: RAIN_AND_STORM_CODES.has(weatherCode) ? 'overcast' : 'sunny',
    cloudCover,
    weatherCode,
    time: time * 1000,
    unsupportedCondition: FOG_CODES.has(weatherCode) ? 'fog' : SNOW_CODES.has(weatherCode) ? 'snow' : null,
  };
}

function validLocation(location: Location): Location {
  if (
    !Number.isFinite(location.lat) || Math.abs(location.lat) > 90 ||
    !Number.isFinite(location.lng) || Math.abs(location.lng) > 180
  ) {
    throw new Error('Weather requires a valid scene location.');
  }
  return location;
}

function locationCell(location: Location): Location {
  validLocation(location);
  return {
    lat: Math.round(location.lat * 10) / 10,
    lng: Math.round(location.lng * 10) / 10,
  };
}

export class WeatherService {
  private readonly cache = new Map<string, { data: unknown; expires: number }>();
  private active: { key: string; controller: AbortController; promise: Promise<unknown> } | null =
    null;

  private request(key: string, url: string, expires: number, force = false): Promise<unknown> {
    if (this.active && this.active.key !== key) this.cancel();
    if (this.active?.key === key) return this.active.promise;
    const cached = this.cache.get(key);
    if (!force && cached && cached.expires > Date.now()) return Promise.resolve(cached.data);
    if (force) this.cache.delete(key);

    const controller = new AbortController();
    const promise = (async (): Promise<unknown> => {
      let timedOut = false;
      const timer = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Open-Meteo returned HTTP ${response.status}.`);
        const data: unknown = await response.json();
        if (controller.signal.aborted) throw new DOMException('Request cancelled.', 'AbortError');
        this.cache.set(key, { data, expires });
        return data;
      } catch (error) {
        if (timedOut) throw new Error('The Open-Meteo request timed out.');
        throw error;
      } finally {
        window.clearTimeout(timer);
        if (this.active?.controller === controller) this.active = null;
      }
    })();
    this.active = { key, controller, promise };
    return promise;
  }

  async current(location: Location, force = false): Promise<WeatherSample> {
    validLocation(location);
    const params = new URLSearchParams({
      latitude: String(location.lat),
      longitude: String(location.lng),
      current: 'cloud_cover,weather_code',
      timeformat: 'unixtime',
      timezone: 'GMT',
    });
    const key = `current:${location.lat}:${location.lng}`;
    try {
      const data = record(await this.request(
        key, `https://api.open-meteo.com/v1/forecast?${params}`, Date.now() + CURRENT_CACHE_MS, force,
      ));
      const current = record(data.current);
      return sample(current.cloud_cover, current.weather_code, current.time);
    } catch (error) {
      this.cache.delete(key);
      throw error;
    }
  }

  async historical(photo: PhotoRecord): Promise<WeatherSample> {
    const instant = captureTime(photo);
    if (instant === null) throw new Error('The photo needs a valid capture time with a timezone.');
    if (instant > Date.now()) throw new Error('Historical weather is unavailable for future photos.');
    const hour = Math.floor(instant / 3_600_000) * 3_600;
    const date = new Date(hour * 1000).toISOString().slice(0, 10);
    if (date < '1940-01-01') throw new Error('Historical weather is unavailable before 1940.');
    const cell = locationCell(photo);
    const recent = Date.now() - instant < 5 * 24 * 3_600_000;
    const base = recent
      ? 'https://api.open-meteo.com/v1/forecast'
      : 'https://archive-api.open-meteo.com/v1/archive';
    const params = new URLSearchParams({
      latitude: String(cell.lat),
      longitude: String(cell.lng),
      start_date: date,
      end_date: date,
      hourly: 'cloud_cover,weather_code',
      timeformat: 'unixtime',
      timezone: 'GMT',
    });
    const key = `historical:${cell.lat}:${cell.lng}:${date}`;
    try {
      const data = record(await this.request(
        key, `${base}?${params}`, recent ? Date.now() + CURRENT_CACHE_MS : Infinity,
      ));
      const hourly = record(data.hourly);
      if (!Array.isArray(hourly.time) || !Array.isArray(hourly.cloud_cover) ||
          !Array.isArray(hourly.weather_code)) {
        throw new Error('Open-Meteo returned incomplete hourly weather.');
      }
      const index = hourly.time.indexOf(hour);
      if (index < 0) throw new Error('Weather is unavailable for the photo capture hour.');
      return sample(hourly.cloud_cover[index], hourly.weather_code[index], hourly.time[index]);
    } catch (error) {
      this.cache.delete(key);
      throw error;
    }
  }

  cancel(): void {
    this.active?.controller.abort();
    this.active = null;
  }
}

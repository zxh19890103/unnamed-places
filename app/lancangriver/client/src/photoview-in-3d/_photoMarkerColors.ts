import { getTimes } from 'suncalc';
import tzLookup from 'tz-lookup';
import { getDateForLocalDateTimeAtLatLng } from '@/calc/timezone';
import type { PhotoRecord } from '@/photos/types';

export const MARKER_TIME_COLORS = [
  '#f04b46',
  '#fa8a31',
  '#f3d63e',
  '#37b96a',
  '#3488e8',
  '#5656bd',
  '#a458cd',
] as const;

export const NIGHT_MARKER_COLOR = '#475569';
export const UNKNOWN_MARKER_COLOR = '#a8a29e';

export function photoMarkerColor(photo: PhotoRecord): string {
  const { lat, lng, captureDateTimeLocal, captureOffset } = photo;
  if (
    !captureDateTimeLocal ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lng) ||
    Math.abs(lng) > 180
  )
    return UNKNOWN_MARKER_COLOR;

  const match = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}$/.exec(captureDateTimeLocal);
  if (!match) return UNKNOWN_MARKER_COLOR;
  const date = match[1];
  const location = { lat, lng };
  let capture: Date | null;
  let noon: Date | null;
  let eventDate: (instant: Date) => string;

  if (captureOffset !== null && captureOffset !== undefined) {
    const offsetMatch = /^([+-])(\d{2}):(\d{2})$/.exec(captureOffset);
    if (
      !offsetMatch ||
      Number(offsetMatch[2]) > 14 ||
      Number(offsetMatch[3]) > 59 ||
      (Number(offsetMatch[2]) === 14 && Number(offsetMatch[3]) !== 0)
    ) {
      return UNKNOWN_MARKER_COLOR;
    }
    const offsetMinutes =
      (offsetMatch[1] === '-' ? -1 : 1) * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3]));
    capture = new Date(`${captureDateTimeLocal}${captureOffset}`);
    noon = new Date(`${date}T12:00:00${captureOffset}`);
    if (
      !Number.isFinite(capture.getTime()) ||
      new Date(capture.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 19) !==
        captureDateTimeLocal
    )
      return UNKNOWN_MARKER_COLOR;
    eventDate = (instant) =>
      new Date(instant.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
  } else {
    capture = getDateForLocalDateTimeAtLatLng(location, captureDateTimeLocal);
    noon = getDateForLocalDateTimeAtLatLng(location, `${date}T12:00:00`);
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tzLookup(lat, lng),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    eventDate = (instant) => {
      const parts = formatter.formatToParts(instant);
      const part = (type: string) => parts.find((value) => value.type === type)?.value;
      return `${part('year')}-${part('month')}-${part('day')}`;
    };
  }
  if (
    !capture ||
    !noon ||
    !Number.isFinite(capture.getTime()) ||
    !Number.isFinite(noon.getTime())
  ) {
    return UNKNOWN_MARKER_COLOR;
  }

  // SunCalc uses a UTC solar-day anchor, which may differ from the photo's local date.
  const dayMs = 24 * 60 * 60 * 1000;
  const solarDay = [-1, 0, 1]
    .map((offset) => getTimes(new Date(noon.getTime() + offset * dayMs), lat, lng))
    .find((times) => eventDate(times.solarNoon) === date);
  const sunrise = solarDay?.sunrise?.getTime();
  const sunset = solarDay?.sunset?.getTime();
  if (
    sunrise === undefined ||
    sunset === undefined ||
    !Number.isFinite(sunrise) ||
    !Number.isFinite(sunset) ||
    sunrise >= sunset
  ) {
    return UNKNOWN_MARKER_COLOR;
  }

  const captureMs = capture.getTime();
  if (captureMs < sunrise || captureMs > sunset) {
    return NIGHT_MARKER_COLOR;
  }

  const position = ((captureMs - sunrise) / (sunset - sunrise)) * (MARKER_TIME_COLORS.length - 1);
  const lowerIndex = Math.floor(position);
  const start = MARKER_TIME_COLORS[lowerIndex];
  const end = MARKER_TIME_COLORS[Math.min(lowerIndex + 1, MARKER_TIME_COLORS.length - 1)];
  const fraction = position - lowerIndex;
  const channels = [1, 3, 5].map((index) => {
    const from = parseInt(start.slice(index, index + 2), 16);
    const to = parseInt(end.slice(index, index + 2), 16);
    return Math.round(from + (to - from) * fraction)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

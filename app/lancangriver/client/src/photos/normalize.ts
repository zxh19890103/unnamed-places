import type { PhotoMediaType, PhotoRecord, RawPhotoRecord } from './types';

export function normalizePhotoRecords(raw: RawPhotoRecord[]): PhotoRecord[] {
  return raw
    .filter((item) => typeof item.filePath === 'string')
    .map((item) => {
      const lat = item.lat ?? item.latitude;
      const lng = item.lng ?? item.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return null;
      }

      const mediaType: PhotoMediaType = item.mediaType === 'video' ? 'video' : 'photo';
      return {
        id: item.id ?? item.filePath!,
        filePath: item.filePath!,
        mediaType,
        lat,
        lng,
        takenAt: item.takenAt ?? null,
        captureTimeLocal: typeof item.captureTimeLocal === 'string' ? item.captureTimeLocal : null,
        captureDateTimeLocal:
          typeof item.captureDateTimeLocal === 'string' ? item.captureDateTimeLocal : null,
        captureOffset: typeof item.captureOffset === 'string' ? item.captureOffset : null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

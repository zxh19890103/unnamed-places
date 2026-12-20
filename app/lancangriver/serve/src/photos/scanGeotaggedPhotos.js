import { readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import exifr from 'exifr';
import { readMp4Metadata } from './mp4.js';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.heic', '.webp']);
const VIDEO_EXTENSIONS = new Set(['.mp4']);

function localCaptureDateTime(value) {
  if (typeof value !== 'string') return null;
  const match =
    /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, yearText, monthText, dayText, hours, minutes, seconds] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysPerMonth[month - 1]) return null;
  if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
  return `${yearText}-${monthText}-${dayText}T${hours}:${minutes}:${seconds}`;
}

export async function scanGeotaggedPhotos(root, options = {}) {
  const canonicalRoot = await realpath(root);
  const directories = [canonicalRoot];
  const records = [];
  const warn = (filePath, reason) => options.onWarning?.({ path: filePath, reason });
  const checkCancelled = () => options.signal?.throwIfAborted();

  while (directories.length > 0) {
    checkCancelled();
    const directory = directories.pop();
    let entries;

    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (directory === canonicalRoot) throw error;
      warn(directory, 'Directory could not be read');
      continue;
    }

    const files = [];
    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory() && options.recursive) directories.push(filePath);
      const extension = path.extname(filePath).toLowerCase();
      if (entry.isFile() && (IMAGE_EXTENSIONS.has(extension) || VIDEO_EXTENSIONS.has(extension))) {
        files.push(filePath);
      }
    }

    for (let offset = 0; offset < files.length; offset += 4) {
      checkCancelled();
      const batch = await Promise.all(
        files.slice(offset, offset + 4).map(async (filePath) => {
          if (VIDEO_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            try {
              const metadata = await (options.readMp4Metadata ?? readMp4Metadata)(
                filePath,
                options.signal,
              );
              if (!metadata) return null;
              return {
                id: filePath,
                filePath,
                mediaType: 'video',
                ...metadata,
                captureTimeLocal: null,
                captureDateTimeLocal: null,
                captureOffset: null,
              };
            } catch (error) {
              if (options.signal?.aborted) throw error;
              warn(filePath, 'Video metadata could not be read');
              return null;
            }
          }

          let bytes;
          let exif;
          try {
            bytes = await readFile(filePath);
            exif = await exifr.parse(bytes, { gps: true, exif: true });
          } catch {
            warn(filePath, 'Photo metadata could not be read');
            return null;
          }

          if (!Number.isFinite(exif?.latitude) || !Number.isFinite(exif?.longitude)) {
            return null;
          }

          const takenAt =
            exif.DateTimeOriginal instanceof Date && !Number.isNaN(exif.DateTimeOriginal.getTime())
              ? exif.DateTimeOriginal.toISOString()
              : null;

          let captureTimeLocal = null;
          let captureDateTimeLocal = null;
          let captureOffset = null;
          if (exif.DateTimeOriginal) {
            try {
              const rawExif = await exifr.parse(bytes, {
                pick: ['DateTimeOriginal', 'OffsetTimeOriginal'],
                reviveValues: false,
              });
              captureDateTimeLocal = localCaptureDateTime(rawExif?.DateTimeOriginal);
              captureTimeLocal = captureDateTimeLocal?.slice(11) ?? null;
              captureOffset =
                typeof rawExif?.OffsetTimeOriginal === 'string'
                  ? rawExif.OffsetTimeOriginal.trim()
                  : null;
            } catch (error) {
              console.error('Failed to read photo capture time:', error);
              warn(filePath, 'Photo capture time could not be read');
            }
          }

          return {
            id: filePath,
            filePath,
            lat: exif.latitude,
            lng: exif.longitude,
            takenAt,
            captureTimeLocal,
            captureDateTimeLocal,
            captureOffset,
          };
        }),
      );
      checkCancelled();
      records.push(...batch.filter(Boolean));
    }
  }

  return records.sort((first, second) => first.id.localeCompare(second.id));
}

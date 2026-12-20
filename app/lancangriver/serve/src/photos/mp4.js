import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);
const FFMPEG_TIMEOUT_MS = 30_000;

function unescapeFfmetadata(value) {
  return value.replace(/\\([\\;#=])/g, '$1');
}

function parseFfmetadata(text) {
  const metadata = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const equals = line.indexOf('=');
    if (equals <= 0) continue;
    metadata[line.slice(0, equals)] = unescapeFfmetadata(line.slice(equals + 1));
  }
  return metadata;
}

function parseLocation(value) {
  const match = /^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)\/?$/.exec(value ?? '');
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    return null;
  }
  return { lat, lng };
}

export function parseMp4Metadata(text) {
  const tags = parseFfmetadata(text);
  const location = parseLocation(tags.location ?? tags['location-eng']);
  const time = Date.parse(tags.creation_time ?? '');
  if (!location) return null;
  return {
    ...location,
    takenAt: Number.isFinite(time) ? new Date(time).toISOString() : null,
  };
}

function getFfmpegPath() {
  if (!ffmpegPath) throw new Error('Bundled FFmpeg is unavailable on this platform.');
  return ffmpegPath;
}

export async function readMp4Metadata(filePath, signal) {
  const { stdout } = await execFileAsync(
    getFfmpegPath(),
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      filePath,
      '-map_metadata',
      '0',
      '-f',
      'ffmetadata',
      'pipe:1',
    ],
    {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      signal,
      timeout: FFMPEG_TIMEOUT_MS,
      windowsHide: true,
    },
  );
  return parseMp4Metadata(stdout);
}

export async function createMp4Thumbnail(filePath, signal) {
  const { stdout } = await execFileAsync(
    getFfmpegPath(),
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      filePath,
      '-ss',
      '1',
      '-vf',
      'scale=128:128:force_original_aspect_ratio=decrease',
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ],
    {
      encoding: 'buffer',
      maxBuffer: 4 * 1024 * 1024,
      signal,
      timeout: FFMPEG_TIMEOUT_MS,
      windowsHide: true,
    },
  );
  return sharp(stdout)
    .resize({ width: 128, height: 128, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

export async function createCompatibleMp4(filePath, outputPath, signal) {
  await execFileAsync(
    getFfmpegPath(),
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-i',
      filePath,
      '-map',
      '0:V:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '2',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      '-n',
      outputPath,
    ],
    {
      maxBuffer: 1024 * 1024,
      signal,
      timeout: 30 * 60_000,
      windowsHide: true,
    },
  );
}

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { createCompatibleMp4 } from './mp4.js';

const MAX_CONVERSIONS = 2;

export function createVideoCompatibilityStore(photosRoot, transcode = createCompatibleMp4) {
  const jobs = new Map();
  let running = 0;
  const cacheDir = resolve(photosRoot, 'video');

  async function cachePath(filePath) {
    if (extname(filePath).toLowerCase() !== '.mp4') {
      throw Object.assign(new Error('Only MP4 videos can be converted.'), {
        code: 'INVALID_VIDEO',
      });
    }
    const source = await stat(filePath);
    if (!source.isFile()) {
      throw Object.assign(new Error('Video is not a file.'), { code: 'INVALID_VIDEO' });
    }
    const key = createHash('sha256')
      .update(JSON.stringify(['h264-v1', filePath, source.size, source.mtimeMs, source.ctimeMs]))
      .digest('hex');
    return { path: resolve(cacheDir, `${key}.mp4`), source };
  }

  async function getCached(filePath) {
    const entry = await cachePath(filePath);
    try {
      const cached = await stat(entry.path);
      if (!cached.isFile() || cached.size === 0) {
        throw new Error('The cached video is empty or invalid.');
      }
      return entry.path;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function prepare(filePath, signal) {
    if (signal.aborted) throw new DOMException('Video preparation aborted.', 'AbortError');
    const entry = await cachePath(filePath);
    const cached = await getCached(filePath);
    if (cached) return cached;
    if (signal.aborted) throw new DOMException('Video preparation aborted.', 'AbortError');

    let job = jobs.get(entry.path);
    if (!job) {
      if (running >= MAX_CONVERSIONS) {
        throw Object.assign(new Error('Video conversion is busy. Please retry.'), {
          code: 'VIDEO_CONVERSION_BUSY',
        });
      }
      const controller = new AbortController();
      const temporaryPath = resolve(cacheDir, `${randomUUID()}.tmp`);
      job = { controller, waiters: 0, finished: false, promise: null };
      const currentJob = job;
      jobs.set(entry.path, currentJob);
      running++;
      currentJob.promise = (async () => {
        try {
          await mkdir(cacheDir, { recursive: true });
          await transcode(filePath, temporaryPath, controller.signal);
          if (controller.signal.aborted) {
            throw new DOMException('Video preparation aborted.', 'AbortError');
          }
          const output = await stat(temporaryPath);
          if (!output.isFile() || output.size === 0) {
            throw new Error('Video conversion produced no output.');
          }
          const current = await stat(filePath);
          if (
            current.size !== entry.source.size ||
            current.mtimeMs !== entry.source.mtimeMs ||
            current.ctimeMs !== entry.source.ctimeMs
          ) {
            throw new Error('The original video changed during conversion. Please retry.');
          }
          if (controller.signal.aborted) {
            throw new DOMException('Video preparation aborted.', 'AbortError');
          }
          await rename(temporaryPath, entry.path);
          return entry.path;
        } finally {
          try {
            await unlink(temporaryPath);
          } catch (error) {
            if (error.code !== 'ENOENT') console.error('Could not remove temporary video:', error);
          }
          currentJob.finished = true;
          running--;
          if (jobs.get(entry.path) === currentJob) jobs.delete(entry.path);
        }
      })();
    }

    job.waiters++;
    const currentJob = job;
    return new Promise((resolvePromise, reject) => {
      let settled = false;
      const release = () => {
        if (settled) return false;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        currentJob.waiters--;
        if (!currentJob.finished && currentJob.waiters === 0) {
          if (jobs.get(entry.path) === currentJob) jobs.delete(entry.path);
          currentJob.controller.abort();
        }
        return true;
      };
      const onAbort = () => {
        if (release()) reject(new DOMException('Video preparation aborted.', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      currentJob.promise.then(
        (path) => {
          if (release()) resolvePromise(path);
        },
        (error) => {
          if (release()) reject(error);
        },
      );
      if (signal.aborted) onAbort();
    });
  }

  return { getCached, prepare };
}

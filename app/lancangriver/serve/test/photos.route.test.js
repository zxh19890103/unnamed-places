import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { get as httpGet, request as httpRequest } from 'node:http';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import sharp from 'sharp';
import exifr from 'exifr';
import { createApp } from '../src/server.js';
import { scanGeotaggedPhotos } from '../src/photos/scanGeotaggedPhotos.js';
import { parseMp4Metadata } from '../src/photos/mp4.js';
import { createVideoCompatibilityStore } from '../src/photos/videoCompatibility.js';

vi.mock('exifr', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, default: { ...actual.default } };
});

describe('photo directory browsing and recursive scanning', () => {
  let temporaryRoot;
  let browseRoot;

  beforeAll(async () => {
    temporaryRoot = await realpath(await mkdtemp(join(tmpdir(), 'photo-folders-')));
    browseRoot = join(temporaryRoot, 'allowed');
    await mkdir(join(browseRoot, 'nested'), { recursive: true });
    await mkdir(join(temporaryRoot, 'outside'));
    await writeFile(join(browseRoot, 'first.jpg'), 'first fixture');
    await writeFile(join(browseRoot, 'nested', 'second.jpg'), 'second fixture');
    await symlink(join(temporaryRoot, 'outside'), join(browseRoot, 'escape'));
    await symlink(browseRoot, join(browseRoot, 'loop'));
    await symlink(browseRoot, join(temporaryRoot, 'alias'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  const browseApp = () => createApp({ photoBrowseRoots: [browseRoot] });

  it.each(['~/Documents', '["~/Documents"]', '[]', '{}'])(
    'explains invalid browse root configuration: %s',
    async (configuredRoots) => {
      vi.stubEnv('PHOTO_BROWSE_ROOTS', configuredRoots);
      const response = await request(createApp()).get('/photos/directories');
      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INVALID_PHOTO_BROWSE_ROOTS');
      expect(response.body.error.reason).toContain('JSON array of absolute paths');
    },
  );

  it('uses the configured environment roots', async () => {
    vi.stubEnv('PHOTO_BROWSE_ROOTS', JSON.stringify([browseRoot]));
    const response = await request(createApp()).get('/photos/directories');
    expect(response.status).toBe(200);
    expect(response.body.path).toBe(browseRoot);
  });

  it('lists only directories and stops parent navigation at the allowed root', async () => {
    const response = await request(browseApp()).get('/photos/directories');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      path: browseRoot,
      parent: null,
      roots: [browseRoot],
      directories: [
        { name: 'nested', path: join(browseRoot, 'nested'), hasVisibleSubfolders: false },
      ],
      nextOffset: null,
    });
  });

  it('only counts visible real subdirectories when deciding if a folder can be opened', async () => {
    const root = join(temporaryRoot, 'subfolder-metadata');
    await mkdir(join(root, 'branch', 'child'), { recursive: true });
    await mkdir(join(root, 'hidden-only', '.hidden'), { recursive: true });
    await mkdir(join(root, 'empty'));
    await symlink(join(root, 'branch'), join(root, 'hidden-only', 'linked'));

    const response = await request(createApp({ photoBrowseRoots: [root] })).get(
      '/photos/directories',
    );

    expect(response.status).toBe(200);
    expect(response.body.directories).toEqual([
      { name: 'branch', path: join(root, 'branch'), hasVisibleSubfolders: true },
      { name: 'empty', path: join(root, 'empty'), hasVisibleSubfolders: false },
      { name: 'hidden-only', path: join(root, 'hidden-only'), hasVisibleSubfolders: false },
    ]);
  });

  it('allows the configured client origin', async () => {
    const response = await request(browseApp())
      .get('/photos/directories')
      .set('Origin', 'http://localhost:5173');
    expect(response.status).toBe(200);
  });

  it('rejects unknown origins and hosts', async () => {
    expect(
      (await request(browseApp()).get('/photos/directories').set('Origin', 'https://example.com'))
        .status,
    ).toBe(403);
    expect(
      (await request(browseApp()).get('/photos/directories').set('Host', 'example.com')).status,
    ).toBe(403);
  });

  it('rejects traversal and symlink escapes', async () => {
    for (const directory of [join(browseRoot, '..'), join(browseRoot, 'escape')]) {
      const response = await request(browseApp())
        .get('/photos/directories')
        .query({ path: directory });
      expect(response.status).toBe(403);
    }
  });

  it('reports missing paths and non-directories', async () => {
    for (const directory of [join(browseRoot, 'missing'), join(browseRoot, 'first.jpg')]) {
      const response = await request(browseApp())
        .get('/photos/directories')
        .query({ path: directory });
      expect(response.status).toBe(400);
    }
  });

  it('paginates large directory listings', async () => {
    const paginatedRoot = join(temporaryRoot, 'paginated');
    await mkdir(paginatedRoot);
    await Promise.all(
      Array.from({ length: 101 }, (_, index) =>
        mkdir(join(paginatedRoot, String(index).padStart(3, '0'))),
      ),
    );
    const app = createApp({ photoBrowseRoots: [paginatedRoot] });
    const first = await request(app).get('/photos/directories');
    const second = await request(app)
      .get('/photos/directories')
      .query({ offset: first.body.nextOffset });
    expect(first.body.directories).toHaveLength(100);
    expect(second.body.directories).toEqual([
      { name: '100', path: join(paginatedRoot, '100'), hasVisibleSubfolders: false },
    ]);
    expect(second.body.nextOffset).toBeNull();
  });

  it('keeps shallow scanning as default, includes nested photos on request, and skips symlinks', async () => {
    vi.spyOn(exifr, 'parse').mockResolvedValue({
      latitude: 0,
      longitude: 0,
      DateTimeOriginal: new Date('2024-01-02T03:04:05Z'),
    });
    const shallow = await scanGeotaggedPhotos(browseRoot);
    const recursive = await scanGeotaggedPhotos(browseRoot, { recursive: true });
    const aliased = await scanGeotaggedPhotos(join(temporaryRoot, 'alias'), { recursive: true });
    expect(shallow).toHaveLength(1);
    expect(recursive).toHaveLength(2);
    expect(aliased).toEqual(recursive);
    expect(recursive[0]).toMatchObject({ lat: 0, lng: 0, takenAt: '2024-01-02T03:04:05.000Z' });
  });

  it('scans geotagged MP4 records through the video metadata reader', async () => {
    const root = join(temporaryRoot, 'video-metadata');
    const videoPath = join(root, 'clip.mp4');
    await mkdir(root);
    await writeFile(videoPath, 'video fixture');
    const readMp4Metadata = vi.fn().mockResolvedValue({
      lat: 24.8602,
      lng: 102.7912,
      takenAt: '2026-02-27T07:06:30.000Z',
    });

    const [video] = await scanGeotaggedPhotos(root, { readMp4Metadata });

    expect(readMp4Metadata).toHaveBeenCalledWith(videoPath, undefined);
    expect(video).toMatchObject({
      id: videoPath,
      filePath: videoPath,
      mediaType: 'video',
      lat: 24.8602,
      lng: 102.7912,
      takenAt: '2026-02-27T07:06:30.000Z',
    });
  });

  it('warns and excludes videos whose metadata cannot be read', async () => {
    const root = join(temporaryRoot, 'bad-video-metadata');
    const videoPath = join(root, 'clip.mp4');
    await mkdir(root);
    await writeFile(videoPath, 'video fixture');
    const onWarning = vi.fn();

    const videos = await scanGeotaggedPhotos(root, {
      readMp4Metadata: vi.fn().mockRejectedValue(new Error('Invalid MP4')),
      onWarning,
    });

    expect(videos).toEqual([]);
    expect(onWarning).toHaveBeenCalledWith({
      path: videoPath,
      reason: 'Video metadata could not be read',
    });
  });

  it('parses QuickTime location and creation time', () => {
    const metadata = parseMp4Metadata(
      ';FFMETADATA1\ncreation_time=2026-02-27T07:06:30.000000Z\nlocation=+24.8602+102.7912/\n',
    );

    expect(metadata).toEqual({
      lat: 24.8602,
      lng: 102.7912,
      takenAt: '2026-02-27T07:06:30.000Z',
    });
  });

  it('rejects invalid GPS location metadata', () => {
    expect(parseMp4Metadata(';FFMETADATA1\nlocation=+91.0+102.0/\n')).toBeNull();
  });

  it('preserves the original EXIF camera clock independently of the server timezone', async () => {
    const root = join(temporaryRoot, 'camera-clock');
    await mkdir(root);
    await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#333333' },
    })
      .jpeg()
      .withExif({
        IFD2: { DateTimeOriginal: '2024:07:01 06:30:45', OffsetTimeOriginal: '+08:00' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '23/1 0/1 0/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '102/1 0/1 0/1',
        },
      })
      .toFile(join(root, 'photo.jpg'));

    const [photo] = await scanGeotaggedPhotos(root);
    expect(photo).toMatchObject({
      lat: 23,
      lng: 102,
      takenAt: new Date(2024, 6, 1, 6, 30, 45).toISOString(),
      captureTimeLocal: '06:30:45',
      captureDateTimeLocal: '2024-07-01T06:30:45',
      captureOffset: '+08:00',
    });
  });

  it('keeps the photo and warns if the raw camera clock cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(exifr, 'parse').mockImplementation(async (_filePath, options) => {
      if (options.reviveValues === false) throw new Error('Bad EXIF');
      return { latitude: 23, longitude: 102, DateTimeOriginal: new Date('2024-01-02T03:04:05Z') };
    });
    const onWarning = vi.fn();
    const [photo] = await scanGeotaggedPhotos(browseRoot, { onWarning });
    expect(photo.captureTimeLocal).toBeNull();
    expect(photo.captureDateTimeLocal).toBeNull();
    expect(onWarning).toHaveBeenCalledWith({
      path: join(browseRoot, 'first.jpg'),
      reason: 'Photo capture time could not be read',
    });
  });

  it('preserves the local date when the EXIF timezone offset is missing', async () => {
    vi.spyOn(exifr, 'parse').mockImplementation(async (_filePath, options) => ({
      latitude: 23,
      longitude: 102,
      DateTimeOriginal:
        options.reviveValues === false ? '2024:07:01 06:30:45' : new Date('2024-07-01T06:30:45Z'),
    }));
    const [photo] = await scanGeotaggedPhotos(browseRoot);
    expect(photo).toMatchObject({
      captureDateTimeLocal: '2024-07-01T06:30:45',
      captureOffset: null,
    });
  });

  it('marks malformed EXIF dates as unavailable instead of using a guessed time', async () => {
    vi.spyOn(exifr, 'parse').mockImplementation(async (_filePath, options) => ({
      latitude: 23,
      longitude: 102,
      DateTimeOriginal:
        options.reviveValues === false ? '2024:02:30 12:00:00' : new Date('2024-03-01T12:00:00Z'),
    }));
    const [photo] = await scanGeotaggedPhotos(browseRoot);
    expect(photo.captureTimeLocal).toBeNull();
  });

  it('keeps valid photos when another photo has unreadable metadata', async () => {
    vi.spyOn(exifr, 'parse').mockImplementation(async (bytes) => {
      if (bytes.toString() === 'first fixture') throw new Error('Bad EXIF');
      return { latitude: 23, longitude: 112 };
    });
    const onWarning = vi.fn();
    const photos = await scanGeotaggedPhotos(browseRoot, { recursive: true, onWarning });
    expect(photos).toHaveLength(1);
    expect(onWarning).toHaveBeenCalledWith({
      path: join(browseRoot, 'first.jpg'),
      reason: 'Photo metadata could not be read',
    });
  });

  it('parses both metadata passes from the same buffer without opening a parser-owned file', async () => {
    const parse = vi.spyOn(exifr, 'parse').mockImplementation(async (bytes, options) => {
      expect(Buffer.isBuffer(bytes)).toBe(true);
      expect(bytes.toString()).toBe('first fixture');
      return {
        latitude: 23,
        longitude: 102,
        DateTimeOriginal:
          options.reviveValues === false ? '2024:07:01 06:30:45' : new Date('2024-07-01T06:30:45Z'),
      };
    });

    const [photo] = await scanGeotaggedPhotos(browseRoot);
    expect(photo.captureDateTimeLocal).toBe('2024-07-01T06:30:45');
    expect(parse).toHaveBeenCalledTimes(2);
    expect(parse.mock.calls[0][0]).toBe(parse.mock.calls[1][0]);
  });

  it('stops scanning when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const parse = vi.spyOn(exifr, 'parse');
    await expect(
      scanGeotaggedPhotos(browseRoot, { recursive: true, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(parse).not.toHaveBeenCalled();
  });

  it('passes recursion through the API and bounds warning details', async () => {
    const scan = vi.fn(async (_root, options) => {
      for (let index = 0; index < 60; index += 1)
        options.onWarning({ path: String(index), reason: 'Unreadable' });
      return [];
    });
    const response = await request(createApp({ scanGeotaggedPhotos: scan }))
      .get('/photos/geotagged')
      .query({ root: browseRoot, recursive: 'true' });
    expect(response.status).toBe(200);
    expect(scan.mock.calls[0][1].recursive).toBe(true);
    expect(response.body.warningCount).toBe(60);
    expect(response.body.warnings).toHaveLength(50);
  });

  it('reports permission failures separately from empty folders', async () => {
    const scan = vi.fn().mockRejectedValue(Object.assign(new Error('Denied'), { code: 'EACCES' }));
    const response = await request(createApp({ scanGeotaggedPhotos: scan }))
      .get('/photos/geotagged')
      .query({ root: browseRoot });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ROOT_UNREADABLE');
  });
});

describe('GET /photos/geotagged', () => {
  it('returns normalized records', async () => {
    const scanGeotaggedPhotos = vi.fn().mockResolvedValue([
      {
        id: '1',
        filePath: '/tmp/a.jpg',
        lat: 40.746,
        lng: 14.498,
        takenAt: null,
      },
    ]);

    const app = createApp({ scanGeotaggedPhotos });
    const response = await request(app).get('/photos/geotagged').query({ root: '/tmp' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      photos: [
        {
          id: '1',
          filePath: '/tmp/a.jpg',
          lat: 40.746,
          lng: 14.498,
          takenAt: null,
        },
      ],
    });
  });

  it('returns 400 when root is missing', async () => {
    const app = createApp({ scanGeotaggedPhotos: vi.fn() });
    const response = await request(app).get('/photos/geotagged');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_ROOT');
  });

  it('returns an empty photos list when scanner returns none', async () => {
    const scanGeotaggedPhotos = vi.fn().mockResolvedValue([]);
    const app = createApp({ scanGeotaggedPhotos });

    const response = await request(app).get('/photos/geotagged').query({ root: '/tmp' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ photos: [] });
  });

  it('returns 400 when root directory does not exist', async () => {
    const error = new Error('no such file or directory');
    error.code = 'ENOENT';
    const scanGeotaggedPhotos = vi.fn().mockRejectedValue(error);
    const app = createApp({ scanGeotaggedPhotos });

    const response = await request(app).get('/photos/geotagged').query({ root: '/tmp/photos' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'ROOT_NOT_FOUND',
        reason: 'Query param root must point to an existing directory',
      },
    });
  });

  it('returns 500 when scanner throws unexpected error', async () => {
    const scanGeotaggedPhotos = vi.fn().mockRejectedValue(new Error('unexpected failure'));
    const app = createApp({ scanGeotaggedPhotos });

    const response = await request(app).get('/photos/geotagged').query({ root: '/tmp' });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'PHOTOS_SCAN_FAILED',
        reason: 'Internal server error',
      },
    });
  });
});

describe('GET /photos/exif/:id', () => {
  let temporaryRoot;
  let imagePath;

  beforeAll(async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'photo-exif-'));
    imagePath = join(temporaryRoot, 'sample.jpg');
    await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#333333' },
    })
      .jpeg()
      .withExif({ IFD0: { Make: 'Test Camera' } })
      .toFile(imagePath);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  it('reads EXIF from a buffer while preserving the response', async () => {
    const parse = vi.spyOn(exifr, 'parse');
    const response = await request(createApp()).get(
      `/photos/exif/${encodeURIComponent(imagePath)}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.exif).toMatchObject({
      filePath: imagePath,
      fileName: 'sample.jpg',
      make: 'Test Camera',
    });
    expect(Buffer.isBuffer(parse.mock.calls[0][0])).toBe(true);
  });

  it('reports parsing errors without giving the parser a file handle', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const parse = vi.spyOn(exifr, 'parse').mockRejectedValue(new Error('Bad EXIF'));
    const response = await request(createApp()).get(
      `/photos/exif/${encodeURIComponent(imagePath)}`,
    );

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('PHOTO_EXIF_FAILED');
    expect(Buffer.isBuffer(parse.mock.calls[0][0])).toBe(true);
  });
});

describe('GET /photos/original/:id', () => {
  const fixtureDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    'fixtures',
    'photos-original',
  );
  const imagePath = resolve(fixtureDir, 'sample.jpg');

  afterAll(async () => {
    await rm(fixtureDir, { recursive: true, force: true });
  });

  it('returns original bytes when file exists', async () => {
    await mkdir(fixtureDir, { recursive: true });
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    await writeFile(imagePath, jpegBytes);

    const app = createApp();
    const response = await request(app).get(`/photos/original/${encodeURIComponent(imagePath)}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.from(response.body)).toEqual(jpegBytes);
  });

  it('returns 404 when file does not exist', async () => {
    const missingPath = resolve(fixtureDir, 'missing.jpg');
    const app = createApp();
    const response = await request(app).get(`/photos/original/${encodeURIComponent(missingPath)}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'PHOTO_FILE_NOT_FOUND',
        reason: 'Photo file does not exist',
      },
    });
  });

  it('streams MP4 byte ranges with video content type', async () => {
    const videoPath = resolve(fixtureDir, 'sample.mp4');
    const bytes = Buffer.from('0123456789');
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(videoPath, bytes);

    const response = await request(createApp())
      .get(`/photos/original/${encodeURIComponent(videoPath)}`)
      .set('Range', 'bytes=2-5');

    expect(response.status).toBe(206);
    expect(response.headers['content-type']).toContain('video/mp4');
    expect(response.headers['content-range']).toBe('bytes 2-5/10');
    expect(response.headers['accept-ranges']).toBe('bytes');
    expect(Buffer.from(response.body)).toEqual(bytes.subarray(2, 6));
  });

  it('returns 416 for an unsatisfiable MP4 byte range', async () => {
    const videoPath = resolve(fixtureDir, 'sample.mp4');
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(videoPath, Buffer.from('0123456789'));

    const response = await request(createApp())
      .get(`/photos/original/${encodeURIComponent(videoPath)}`)
      .set('Range', 'bytes=10-11');

    expect(response.status).toBe(416);
    expect(response.headers['content-range']).toBe('bytes */10');
  });

  it('closes the video stream when a client disconnects', async () => {
    const videoPath = resolve(fixtureDir, 'disconnect.mp4');
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(videoPath, Buffer.alloc(16 * 1024 * 1024));
    const stream = new Readable({
      read() {
        this.push(Buffer.alloc(64 * 1024));
      },
    });
    const server = createApp({ createVideoReadStream: () => stream }).listen(0);
    await once(server, 'listening');
    try {
      const closed = once(stream, 'close');
      await new Promise((resolvePromise, reject) => {
        const client = httpGet(
          {
            host: '127.0.0.1',
            port: server.address().port,
            path: `/photos/original/${encodeURIComponent(videoPath)}`,
            headers: { Range: 'bytes=0-' },
          },
          (response) => {
            response.once('data', () => {
              response.destroy();
              resolvePromise();
            });
          },
        );
        client.once('error', reject);
      });
      await Promise.race([
        closed,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Stream remained open')), 1000),
        ),
      ]);
      expect(stream.destroyed).toBe(true);
    } finally {
      stream.destroy();
      await new Promise((resolvePromise) => server.close(resolvePromise));
    }
  });

  it('reports an early video stream failure as JSON', async () => {
    const videoPath = resolve(fixtureDir, 'failed-stream.mp4');
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(videoPath, 'video');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const app = createApp({
        createVideoReadStream: () =>
          new Readable({
            read() {
              this.destroy(new Error('Read failed'));
            },
          }),
      });
      const response = await request(app)
        .get(`/photos/original/${encodeURIComponent(videoPath)}`)
        .set('Range', 'bytes=0-');
      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.body.error.code).toBe('PHOTO_ORIGINAL_FAILED');
    } finally {
      log.mockRestore();
    }
  });
});

describe('compatible video cache', () => {
  let temporaryRoot;
  let videoPath;

  beforeAll(async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'photo-video-cache-'));
    videoPath = join(temporaryRoot, 'source.mp4');
    await writeFile(videoPath, 'source');
  });

  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prepares once, streams cached ranges, and invalidates when the source changes', async () => {
    const transcode = vi.fn(async (_source, output) => writeFile(output, 'compatible'));
    const app = createApp({
      photosRoot: join(temporaryRoot, 'cache'),
      createCompatibleMp4: transcode,
    });
    const url = `/photos/compatible/${encodeURIComponent(videoPath)}`;
    expect((await request(app).get(url)).status).toBe(404);
    expect((await request(app).post(url)).status).toBe(204);
    expect((await request(app).post(url)).status).toBe(204);
    expect(transcode).toHaveBeenCalledTimes(1);
    const response = await request(app).get(url).set('Range', 'bytes=0-5');
    expect(response.status).toBe(206);
    expect(Buffer.from(response.body).toString()).toBe('compat');
    await writeFile(videoPath, 'changed source');
    expect((await request(app).get(url)).status).toBe(404);
    expect((await request(app).post(url)).status).toBe(204);
    expect(transcode).toHaveBeenCalledTimes(2);
  });

  it('shares conversion until its last interested caller cancels', async () => {
    const abortSeen = vi.fn();
    let markStarted;
    const started = new Promise((resolvePromise) => {
      markStarted = resolvePromise;
    });
    const transcode = vi.fn((_source, _output, signal) => {
      markStarted();
      return new Promise((_, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            abortSeen();
            reject(new Error('Cancelled'));
          },
          { once: true },
        );
      });
    });
    const store = createVideoCompatibilityStore(join(temporaryRoot, 'cancel-cache'), transcode);
    const first = new AbortController();
    const second = new AbortController();
    const firstResult = store.prepare(videoPath, first.signal);
    const secondResult = store.prepare(videoPath, second.signal);
    const firstFailure = expect(firstResult).rejects.toMatchObject({ name: 'AbortError' });
    const secondFailure = expect(secondResult).rejects.toMatchObject({ name: 'AbortError' });
    await started;
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
    await vi.waitFor(() => expect(transcode).toHaveBeenCalledTimes(1));
    first.abort();
    await firstFailure;
    expect(abortSeen).not.toHaveBeenCalled();
    second.abort();
    await secondFailure;
    expect(abortSeen).toHaveBeenCalledTimes(1);
  });

  it('cancels conversion when the preparing HTTP client disconnects', async () => {
    let markStarted;
    let markAborted;
    const started = new Promise((resolvePromise) => {
      markStarted = resolvePromise;
    });
    const aborted = new Promise((resolvePromise) => {
      markAborted = resolvePromise;
    });
    const transcode = vi.fn((_source, _output, signal) => {
      markStarted();
      return new Promise((_, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            markAborted();
            reject(new Error('Cancelled'));
          },
          { once: true },
        );
      });
    });
    const server = createApp({
      photosRoot: join(temporaryRoot, 'http-cancel-cache'),
      createCompatibleMp4: transcode,
    }).listen(0);
    await once(server, 'listening');
    let client;
    try {
      client = httpRequest({
        host: '127.0.0.1',
        port: server.address().port,
        path: `/photos/compatible/${encodeURIComponent(videoPath)}`,
        method: 'POST',
      });
      client.on('error', () => {});
      client.end();
      await started;
      client.destroy();
      await Promise.race([
        aborted,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Conversion was not cancelled')), 1000),
        ),
      ]);
      expect(transcode).toHaveBeenCalledTimes(1);
    } finally {
      client?.destroy();
      await new Promise((resolvePromise) => server.close(resolvePromise));
    }
  });

  it('reports conversion failures and allows a later retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const transcode = vi
      .fn()
      .mockRejectedValueOnce(new Error('Invalid video'))
      .mockImplementationOnce(async (_source, output) => writeFile(output, 'compatible'));
    const app = createApp({
      photosRoot: join(temporaryRoot, 'failure-cache'),
      createCompatibleMp4: transcode,
    });
    const url = `/photos/compatible/${encodeURIComponent(videoPath)}`;
    expect((await request(app).post(url)).body.error.code).toBe('VIDEO_CONVERSION_FAILED');
    expect((await request(app).get(url)).status).toBe(404);
    expect((await request(app).post(url)).status).toBe(204);
    expect(transcode).toHaveBeenCalledTimes(2);
  });
});

describe('GET /photos/thumb/:id', () => {
  const fixtureDir = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'photos-thumb');
  const imagePath = resolve(fixtureDir, 'sample.png');
  const videoPath = resolve(fixtureDir, 'sample.mp4');
  const photosRoot = resolve(fixtureDir, '.photos-cache');

  afterAll(async () => {
    await rm(fixtureDir, { recursive: true, force: true });
  });

  it('creates and caches a webp thumb', async () => {
    await mkdir(fixtureDir, { recursive: true });

    const pngBytes = await sharp({
      create: {
        width: 10,
        height: 10,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    await writeFile(imagePath, pngBytes);

    const app = createApp({ photosRoot });
    const id = encodeURIComponent(imagePath);

    const first = await request(app).get(`/photos/thumb/${id}`);
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toContain('image/webp');

    const second = await request(app).get(`/photos/thumb/${id}`);
    expect(second.status).toBe(200);
    expect(second.headers['content-type']).toContain('image/webp');
  });

  it('returns 404 when source image does not exist', async () => {
    const missingPath = resolve(fixtureDir, 'missing.png');
    const app = createApp({ photosRoot });
    const response = await request(app).get(`/photos/thumb/${encodeURIComponent(missingPath)}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'PHOTO_FILE_NOT_FOUND',
        reason: 'Photo file does not exist',
      },
    });
  });

  it('creates and caches a fixed video thumbnail', async () => {
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(videoPath, Buffer.from('video fixture'));
    const thumbnail = Buffer.from('webp-thumbnail');
    const createMp4Thumbnail = vi.fn().mockResolvedValue(thumbnail);
    const app = createApp({ photosRoot, createMp4Thumbnail });
    const id = encodeURIComponent(videoPath);

    const first = await request(app).get(`/photos/thumb/${id}`);
    const second = await request(app).get(`/photos/thumb/${id}`);

    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toContain('image/webp');
    expect(Buffer.from(first.body)).toEqual(thumbnail);
    expect(second.status).toBe(200);
    expect(createMp4Thumbnail).toHaveBeenCalledTimes(1);
  });
});

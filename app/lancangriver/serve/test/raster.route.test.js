import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/server.js';
import { zxyToBBox } from '../src/routes/raster.js';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wn8wXYAAAAASUVORK5CYII=',
  'base64',
);

describe('zxyToBBox', () => {
  it('returns the EPSG:4326 bbox for a z11 tile', () => {
    expect(zxyToBBox(11, 1024, 768)).toEqual([0, 40.84706035607122, 0.17578125, 40.97989806962013]);
  });
});

describe('GET /raster/satellite/:z/:x/:y', () => {
  it('delegates satellite loading and returns json metadata', async () => {
    const fetchTile = vi.fn().mockResolvedValue({
      created: true,
      path: '/tmp/.tiles/11/1024/768/satellite.jpeg',
    });
    const app = createApp({
      raster: {
        fetchSatelliteTile: fetchTile,
      },
    });

    const response = await request(app).get('/raster/satellite/11/1024/768');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      ok: true,
      kind: 'satellite',
      path: '/tmp/.tiles/11/1024/768/satellite.jpeg',
      created: true,
    });
    expect(fetchTile).toHaveBeenCalledWith(11, 1024, 768);
  });
});

describe('satellite download fallback', () => {
  it.each([
    { statuses: [200], scales: [4] },
    { statuses: [404, 200], scales: [4, 2] },
    { statuses: [404, 404, 200], scales: [4, 2, 1] },
  ])('tries scales $scales and caches the successful image', async ({ statuses, scales }) => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-satellite-'));
    const image = Buffer.from('satellite image');
    const fetchImpl = vi.fn();
    for (const status of statuses) {
      fetchImpl.mockResolvedValueOnce(new Response(status === 200 ? image : null, { status }));
    }

    try {
      const app = createApp({ raster: { rasterRoot: tempRoot, fetchImpl } });
      const first = await request(app).get('/raster/satellite/14/13369/7137.jpeg');
      const cached = await request(app).get('/raster/satellite/14/13369/7137.jpeg');

      expect(first.status).toBe(200);
      expect(first.body).toEqual(image);
      expect(cached.status).toBe(200);
      expect(cached.body).toEqual(image);
      expect(fetchImpl.mock.calls.map(([url]) => Number(url.match(/&scale=(\d+)/)[1]))).toEqual(scales);
      expect(await readFile(join(tempRoot, '14', '13369', '7137', 'satellite.jpeg'))).toEqual(image);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it.each([
    { statuses: [404, 404, 404], scales: [4, 2, 1] },
    { statuses: [404, 503], scales: [4, 2] },
  ])('returns an error without caching for upstream statuses $statuses', async ({ statuses, scales }) => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-satellite-'));
    const fetchImpl = vi.fn();
    for (const status of statuses) {
      fetchImpl.mockResolvedValueOnce(new Response(null, { status }));
    }

    try {
      const app = createApp({ raster: { rasterRoot: tempRoot, fetchImpl } });
      const response = await request(app).get('/raster/satellite/14/13369/7137');

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('SATELLITE_TILE_FAILED');
      expect(fetchImpl.mock.calls.map(([url]) => Number(url.match(/&scale=(\d+)/)[1]))).toEqual(scales);
      await expect(readFile(join(tempRoot, '14', '13369', '7137', 'satellite.jpeg')))
        .rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('does not retry a network failure', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-satellite-'));
    const fetchImpl = vi.fn().mockRejectedValue(new Error('network failure'));

    try {
      const app = createApp({ raster: { rasterRoot: tempRoot, fetchImpl } });
      const response = await request(app).get('/raster/satellite/14/13369/7137');

      expect(response.status).toBe(500);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('does not retry an identical custom template URL', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-satellite-'));
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));

    try {
      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchImpl,
          satelliteUrlTemplate: 'https://tiles.example/{z}/{x}/{y}.jpeg',
        },
      });
      const response = await request(app).get('/raster/satellite/14/13369/7137');

      expect(response.status).toBe(500);
      expect(fetchImpl).toHaveBeenCalledExactlyOnceWith('https://tiles.example/14/13369/7137.jpeg');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/satellite/:z/:x/:y/clean.jpeg', () => {
  it('downloads the satellite tile and streams the cleaned image payload', async () => {
    const fetchTile = vi.fn().mockResolvedValue({
      path: '/tmp/.tiles/11/1024/768/satellite.jpeg',
    });
    const cleanSatelliteTile = vi.fn().mockResolvedValue(Buffer.from('cleaned-png'));
    const app = createApp({
      raster: {
        fetchSatelliteTile: fetchTile,
        cleanSatelliteTile,
      },
    });

    const response = await request(app).get('/raster/satellite/11/1024/768/clean.jpeg');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/image\/png/);
    expect(response.body).toEqual(Buffer.from('cleaned-png'));
    expect(fetchTile).toHaveBeenCalledWith(11, 1024, 768);
    expect(cleanSatelliteTile).toHaveBeenCalledWith(
      '/tmp/.tiles/11/1024/768/satellite.jpeg',
      expect.any(Object),
    );
  });
});

describe('GET /raster/dem/:z/:x/:y.png', () => {
  it('downloads and streams a dem png when it is missing locally', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-'));
    const fetchTile = vi.fn().mockResolvedValue({
      path: join(tempRoot, '11', '1024', '768', 'dem.png'),
      cached: false,
    });

    try {
      const pngPath = join(tempRoot, '11', '1024', '768', 'dem.png');
      await mkdir(join(tempRoot, '11', '1024', '768'), { recursive: true });
      await writeFile(pngPath, ONE_PIXEL_PNG);

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchDemPngTile: fetchTile,
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768.png');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/image\/png/);
      expect(response.body.length).toBeGreaterThan(0);
      expect(fetchTile).toHaveBeenCalledWith(11, 1024, 768);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
  it('rejects dem zoom levels above 15', async () => {
    const app = createApp({
      raster: {
        fetchDemPngTile: vi.fn(),
        fetchSatelliteTile: vi.fn(),
      },
    });

    const response = await request(app).get('/raster/dem/16/0/0.png');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'DEM_ZOOM_TOO_HIGH',
        reason: 'DEM tiles only support zoom levels up to 15',
      },
    });
  });
});

describe('GET /raster/dem/:z/:x/:y', () => {
  it('returns dem png metadata from local zxy folder', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-'));

    try {
      const pngPath = join(tempRoot, '11', '1024', '768', 'dem.png');
      await mkdir(join(tempRoot, '11', '1024', '768'), { recursive: true });
      await writeFile(pngPath, Buffer.from('png'));

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ok: true,
        kind: 'dem',
        pngPath,
        pngCached: true,
      });
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/dem/:z/:x/:y/altitude', () => {
  it('computes altitude stats and persists a sidecar json file', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-altitude-'));

    try {
      const tileDir = join(tempRoot, '11', '1024', '768');
      const pngPath = join(tileDir, 'dem.png');
      const altitudePath = join(tileDir, 'dem.altitude.v2.json');

      await mkdir(tileDir, { recursive: true });

      const pngBuffer = await sharp({
        create: {
          width: 2,
          height: 2,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 1 },
        },
      })
        .raw()
        .toBuffer();

      const pixels = Buffer.from(pngBuffer);
      pixels[0] = 128;
      pixels[1] = 0;
      pixels[2] = 0;
      pixels[3] = 255;
      pixels[4] = 128;
      pixels[5] = 0;
      pixels[6] = 128;
      pixels[7] = 255;
      pixels[8] = 129;
      pixels[9] = 0;
      pixels[10] = 0;
      pixels[11] = 255;
      pixels[12] = 129;
      pixels[13] = 0;
      pixels[14] = 128;
      pixels[15] = 255;

      const demPng = await sharp(pixels, { raw: { width: 2, height: 2, channels: 4 } })
        .png()
        .toBuffer();

      await writeFile(pngPath, demPng);

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/altitude');

      expect(response.status).toBe(200);
      expect(response.body.ok).toBe(true);
      expect(response.body.kind).toBe('dem-altitude');
      expect(response.body.path).toBe(altitudePath);
      expect(response.body.cached).toBe(false);
      expect(response.body.min).toBeCloseTo(0, 8);
      expect(response.body.max).toBeCloseTo(256.5, 8);
      expect(response.body.avg).toBeCloseTo(128.25, 8);
      expect(response.body.median).toBeCloseTo(128.25, 8);

      const sidecar = JSON.parse(
        await import('node:fs/promises').then(({ readFile }) => readFile(altitudePath, 'utf8')),
      );
      expect(sidecar).toEqual({
        min: response.body.min,
        max: response.body.max,
        avg: response.body.avg,
        median: response.body.median,
      });

      const cachedResponse = await request(app).get('/raster/dem/11/1024/768/altitude');
      expect(cachedResponse.status).toBe(200);
      expect(cachedResponse.body.cached).toBe(true);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/dem/:z/:x/:y/png', () => {
  it('returns dem png metadata from local zxy folder', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-'));

    try {
      const pngPath = join(tempRoot, '11', '1024', '768', 'dem.png');
      await mkdir(join(tempRoot, '11', '1024', '768'), { recursive: true });
      await writeFile(pngPath, Buffer.from('png'));

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/png');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ok: true,
        kind: 'dem-png',
        path: pngPath,
        cached: true,
      });
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/dem/:z/:x/:y/compose.png', () => {
  it('rejects invalid extent query values', async () => {
    const app = createApp({
      raster: {
        fetchDemPngTile: vi.fn(),
        fetchSatelliteTile: vi.fn(),
      },
    });

    const response = await request(app).get('/raster/dem/11/1024/768/compose.png?extent=0');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_EXTENT',
        reason: 'extent must be an integer >= 1',
      },
    });
  });

  it('streams composed png bytes and defaults extent to 1', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-compose-'));
    const composeSpy = vi.fn().mockImplementation(async (_z, _x, _y, _extent) => {
      const outputPath = join(tempRoot, 'composed', 'dem', '11', '1024', '768', 'e1.png');
      await mkdir(join(tempRoot, 'composed', 'dem', '11', '1024', '768'), { recursive: true });
      await writeFile(outputPath, ONE_PIXEL_PNG);

      return {
        outputPath,
        cached: false,
      };
    });

    try {
      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          composeDemNeighborhood: composeSpy,
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/compose.png');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/image\/png/);
      expect(response.headers['content-type']).not.toMatch(/application\/json/);
      expect(response.body.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(composeSpy).toHaveBeenCalledWith(11, 1024, 768, 1, 1);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('passes through explicit extent to compose flow', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-compose-'));
    const composeSpy = vi.fn().mockImplementation(async (_z, _x, _y, _extent) => {
      const outputPath = join(tempRoot, 'composed', 'dem', '11', '1024', '768', 'e2.png');
      await mkdir(join(tempRoot, 'composed', 'dem', '11', '1024', '768'), { recursive: true });
      await writeFile(outputPath, ONE_PIXEL_PNG);

      return {
        outputPath,
        cached: false,
      };
    });

    try {
      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          composeDemNeighborhood: composeSpy,
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/compose.png?extent=2');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/image\/png/);
      expect(composeSpy).toHaveBeenCalledWith(11, 1024, 768, 2, 1);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('scales composed image dimensions to 1/scale', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-compose-scale-'));

    try {
      const rasterRoot = join(tempRoot, 'tiles');

      const app = createApp({
        raster: {
          rasterRoot,
          fetchDemPngTile: vi.fn(async (_z, x, y) => {
            const tilePath = join(rasterRoot, '11', String(x), String(y), 'dem.png');
            await mkdir(join(rasterRoot, '11', String(x), String(y)), { recursive: true });

            const tileBuffer = await sharp({
              create: {
                width: 256,
                height: 256,
                channels: 4,
                background: { r: x % 255, g: y % 255, b: 120, alpha: 1 },
              },
            })
              .png()
              .toBuffer();

            await writeFile(tilePath, tileBuffer);

            return {
              path: tilePath,
              cached: false,
            };
          }),
        },
      });

      const response = await request(app).get(
        '/raster/dem/11/1024/768/compose.png?extent=1&scale=2',
      );

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/image\/png/);

      const meta = await sharp(response.body).metadata();
      expect(meta.width).toBe(384);
      expect(meta.height).toBe(384);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/dem/:z/:x/:y/scale/:s.png', () => {
  it('rejects invalid scale values', async () => {
    const app = createApp({
      raster: {
        fetchDemPngTile: vi.fn(),
        fetchSatelliteTile: vi.fn(),
      },
    });

    const response = await request(app).get('/raster/dem/11/1024/768/scale/0.png');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_SCALE',
        reason: 'scale must be an integer >= 1',
      },
    });
  });

  it('composes descendant DEM tiles into a cached scaled png', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-raster-scale-'));
    const rasterRoot = join(tempRoot, 'tiles');
    const fetchDemPngTile = vi.fn(async (_z, x, y) => {
      const tilePath = join(rasterRoot, String(_z), String(x), String(y), 'dem.png');
      await mkdir(join(rasterRoot, String(_z), String(x), String(y)), { recursive: true });

      const tileBuffer = await sharp({
        create: {
          width: 256,
          height: 256,
          channels: 4,
          background: { r: x % 255, g: y % 255, b: 120, alpha: 1 },
        },
      })
        .png()
        .toBuffer();

      await writeFile(tilePath, tileBuffer);

      return { path: tilePath, cached: false };
    });

    try {
      const app = createApp({
        raster: {
          rasterRoot,
          fetchDemPngTile,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const firstResponse = await request(app).get('/raster/dem/11/1024/768/scale/1.png');
      expect(firstResponse.status).toBe(200);
      expect(firstResponse.headers['content-type']).toMatch(/image\/png/);

      const scaledPath = join(tempRoot, '.composed', 'scaled', '11', '1024', '768', 'dem@1.png');
      expect(
        await import('node:fs/promises').then(({ access }) =>
          access(scaledPath)
            .then(() => true)
            .catch(() => false),
        ),
      ).toBe(true);
      expect(fetchDemPngTile).toHaveBeenCalledTimes(4);

      const secondResponse = await request(app).get('/raster/dem/11/1024/768/scale/1.png');
      expect(secondResponse.status).toBe(200);
      expect(fetchDemPngTile).toHaveBeenCalledTimes(4);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('GET /raster/dem/:z/:x/:y/derivatives.png', () => {
  it('returns image/png for valid tile', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-derivatives-'));

    try {
      const tileDir = join(tempRoot, '11', '1024', '768');
      const pngPath = join(tileDir, 'dem.png');

      await mkdir(tileDir, { recursive: true });

      // Create a simple 2x2 DEM PNG (Terrarium format)
      const pngBuffer = await sharp({
        create: {
          width: 2,
          height: 2,
          channels: 4,
          background: { r: 128, g: 100, b: 128, alpha: 255 },
        },
      })
        .png()
        .toBuffer();

      await writeFile(pngPath, pngBuffer);

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/derivatives.png');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/image\/png/);
      expect(response.body).toBeDefined();
      expect(response.body.length).toBeGreaterThan(0);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('caches derivatives and returns cached on second request', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-derivatives-cache-'));

    try {
      const tileDir = join(tempRoot, '11', '1024', '768');
      const pngPath = join(tileDir, 'dem.png');

      await mkdir(tileDir, { recursive: true });

      const pngBuffer = await sharp({
        create: {
          width: 2,
          height: 2,
          channels: 4,
          background: { r: 128, g: 100, b: 128, alpha: 255 },
        },
      })
        .png()
        .toBuffer();

      await writeFile(pngPath, pngBuffer);

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response1 = await request(app).get('/raster/dem/11/1024/768/derivatives.png');
      expect(response1.status).toBe(200);

      const response2 = await request(app).get('/raster/dem/11/1024/768/derivatives.png');
      expect(response2.status).toBe(200);

      // Both responses should have identical body (same cached file)
      expect(response1.body.equals(response2.body)).toBe(true);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('rejects z > 15 with 400 status', async () => {
    const app = createApp({
      raster: {
        fetchSatelliteTile: vi.fn(),
      },
    });

    const response = await request(app).get('/raster/dem/16/512/512/derivatives.png');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('DEM_ZOOM_TOO_HIGH');
  });

  it('returns 400 for invalid coordinates', async () => {
    const app = createApp({
      raster: {
        fetchSatelliteTile: vi.fn(),
      },
    });

    const response = await request(app).get('/raster/dem/10/abc/512/derivatives.png');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_TILE_COORDINATES');
  });

  it('returns 500 when DEM fetch fails', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-derivatives-fail-'));

    try {
      // Create a tile dir but no DEM, and mock fetch to fail
      const tileDir = join(tempRoot, '11', '1024', '768');
      await mkdir(tileDir, { recursive: true });

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchDemPngTile: vi.fn().mockRejectedValue(new Error('Network error')),
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/derivatives.png');

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('DERIVATIVES_COMPUTE_FAILED');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('packs channel values in 0..255 range', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'lancangriver-derivatives-range-'));

    try {
      const tileDir = join(tempRoot, '11', '1024', '768');
      const pngPath = join(tileDir, 'dem.png');

      await mkdir(tileDir, { recursive: true });

      // Create a DEM with varied elevation
      const pngBuffer = await sharp({
        create: {
          width: 3,
          height: 3,
          channels: 4,
          background: { r: 130, g: 100, b: 100, alpha: 255 },
        },
      })
        .png()
        .toBuffer();

      await writeFile(pngPath, pngBuffer);

      const app = createApp({
        raster: {
          rasterRoot: tempRoot,
          fetchSatelliteTile: vi.fn(),
        },
      });

      const response = await request(app).get('/raster/dem/11/1024/768/derivatives.png');

      expect(response.status).toBe(200);

      // Verify PNG structure and channel values
      const meta = await sharp(response.body).metadata();
      expect(meta.format).toBe('png');
      expect(meta.width).toBe(3);
      expect(meta.height).toBe(3);
      expect(meta.channels).toBe(4); // RGBA

      // Extract pixel data and verify channel range
      const { data } = await sharp(response.body).raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i++) {
        expect(data[i]).toBeGreaterThanOrEqual(0);
        expect(data[i]).toBeLessThanOrEqual(255);
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/server.js';
import { startRasterProcess } from '../src/rasterProcess.js';

describe('isolated raster service', () => {
  let rasterService;
  let root;

  afterEach(async () => {
    if (rasterService) await rasterService.stop();
    if (root) await rm(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('preserves raster responses, query strings, and other routes', async () => {
    root = await mkdtemp(join(tmpdir(), 'raster-process-'));
    const tileDir = join(root, '12', '0', '0');
    await mkdir(tileDir, { recursive: true });
    await sharp({
      create: { width: 256, height: 256, channels: 3, background: '#808080' },
    })
      .png()
      .toFile(join(tileDir, 'dem.png'));
    rasterService = await startRasterProcess({ rasterRoot: root, onUnexpectedExit: vi.fn() });
    const app = createApp({ rasterRouter: rasterService.router });

    const tile = await request(app).get('/raster/dem/12/0/0.png');
    expect(tile.status).toBe(200);
    expect(tile.headers['content-type']).toMatch(/image\/png/);
    expect(tile.body.length).toBeGreaterThan(0);

    const invalid = await request(app).get('/raster/dem/12/0/0/compose.png?extent=0');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_EXTENT');
    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('reports an unavailable raster process rather than falling back', async () => {
    rasterService = await startRasterProcess({ onUnexpectedExit: vi.fn() });
    const app = createApp({ rasterRouter: rasterService.router });
    await rasterService.stop();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(app).get('/raster/dem/12/0/0.png');
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('RASTER_SERVICE_UNAVAILABLE');
  });
});

import { createServer } from 'node:http';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp, createPhotoApp, startHttpServers } from '../src/server.js';

async function listen(server, host = 'localhost') {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host ?? undefined, resolve);
  });
  return server.address().port;
}

async function close(server) {
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}

describe('photo listener', () => {
  let servers;
  let root;
  let blocker;

  afterEach(async () => {
    if (servers) await servers.stop();
    if (blocker?.listening) await close(blocker);
    if (root) await rm(root, { recursive: true, force: true });
    servers = undefined;
    blocker = undefined;
    root = undefined;
  });

  it('serves photos on both origins while keeping the new listener photo-only', async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'photo-listener-')));
    const photoPath = join(root, 'photo.jpg');
    await sharp({ create: { width: 4, height: 4, channels: 3, background: '#808080' } })
      .jpeg()
      .toFile(photoPath);
    const options = { photosRoot: root, photoBrowseRoots: [root] };
    servers = await startHttpServers({
      app: createApp(options),
      photoApp: createPhotoApp(options),
      port: 0,
      photoPort: 0,
    });
    const mainUrl = `http://localhost:${servers.server.address().port}`;
    const photoUrl = `http://localhost:${servers.photoServer.address().port}`;
    const photoIpv4Url = `http://127.0.0.1:${servers.photoServer.address().port}`;
    const photoId = encodeURIComponent(photoPath);

    for (const url of [mainUrl, photoUrl, photoIpv4Url]) {
      const original = await request(url)
        .get(`/photos/original/${photoId}`)
        .set('Origin', 'http://localhost:5173');
      expect(original.status).toBe(200);
      expect(original.headers['content-type']).toMatch(/image\/jpeg/);
      expect(original.headers['access-control-allow-origin']).toBe('*');
      const thumbnail = await request(url).get(`/photos/thumb/${photoId}`);
      expect(thumbnail.status).toBe(200);
      expect(thumbnail.headers['content-type']).toMatch(/image\/webp/);
    }

    expect((await request(mainUrl).get('/health')).status).toBe(200);
    expect((await request(photoUrl).get('/health')).status).toBe(404);
    expect(
      (await request(photoUrl).get('/photos/directories').set('Origin', 'http://localhost:5173'))
        .status,
    ).toBe(200);
    expect(
      (await request(photoUrl).get('/photos/directories').set('Origin', 'https://example.com'))
        .status,
    ).toBe(403);
    expect((await request(photoUrl).get('/photos/directories').set('Host', 'example.com')).status)
      .toBe(403);

    await servers.stop();
    expect(servers.server.listening).toBe(false);
    expect(servers.photoServer.listening).toBe(false);
    expect(servers.photoServerIpv6.listening).toBe(false);
  });

  it('fails when the photo port is already in use', async () => {
    blocker = createServer();
    const photoPort = await listen(blocker, '127.0.0.1');
    await expect(
      startHttpServers({ app: createApp(), photoApp: createPhotoApp(), port: 0, photoPort }),
    ).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('releases the IPv4 listener when the photo port is occupied on IPv6', async (context) => {
    blocker = createServer();
    let photoPort;
    try {
      photoPort = await listen(blocker, '::1');
    } catch (error) {
      if (error.code === 'EAFNOSUPPORT' || error.code === 'EADDRNOTAVAIL') context.skip();
      throw error;
    }
    await expect(
      startHttpServers({ app: createApp(), photoApp: createPhotoApp(), port: 0, photoPort }),
    ).rejects.toMatchObject({ code: 'EADDRINUSE' });

    const replacement = createServer();
    await new Promise((resolve, reject) => {
      replacement.once('error', reject);
      replacement.listen(photoPort, '127.0.0.1', resolve);
    });
    await close(replacement);
  });

  it('closes the photo listener if the main port cannot be opened', async () => {
    blocker = createServer();
    const port = await listen(blocker, null);
    const reservation = createServer();
    const photoPort = await listen(reservation);
    await close(reservation);

    await expect(
      startHttpServers({ app: createApp(), photoApp: createPhotoApp(), port, photoPort }),
    ).rejects.toMatchObject({ code: 'EADDRINUSE' });

    for (const host of ['127.0.0.1', 'localhost']) {
      const replacement = createServer();
      await new Promise((resolve, reject) => {
        replacement.once('error', reject);
        replacement.listen(photoPort, host, resolve);
      });
      await close(replacement);
    }
  });

  it('rejects equal main and photo ports even if their bindings could coexist', async () => {
    await expect(
      startHttpServers({ app: createApp(), photoApp: createPhotoApp(), port: 4051, photoPort: 4051 }),
    ).rejects.toThrow('Main API port and photo port must differ');
  });
});

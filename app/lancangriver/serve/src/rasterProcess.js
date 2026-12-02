import { fork } from 'node:child_process';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';

function createRasterProxy(port) {
  const router = Router();

  router.use('/raster', (req, res) => {
    const upstream = request({
      hostname: '127.0.0.1',
      port,
      method: req.method,
      path: req.originalUrl,
      headers: { ...req.headers, host: `127.0.0.1:${port}` },
    });

    upstream.on('response', (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.on('error', (error) => res.destroy(error));
      response.on('aborted', () => res.destroy());
      response.pipe(res);
    });
    upstream.on('error', (error) => {
      if (res.destroyed) return;
      console.error('Raster service request failed:', error);
      if (res.headersSent) {
        res.destroy(error);
      } else {
        res.status(503).json({
          error: { code: 'RASTER_SERVICE_UNAVAILABLE', reason: 'Raster service unavailable' },
        });
      }
    });
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => {
      if (!res.writableFinished) upstream.destroy();
    });
    req.pipe(upstream);
  });

  return router;
}

export async function startRasterProcess({ onUnexpectedExit, rasterRoot } = {}) {
  const child = fork(fileURLToPath(new URL('./rasterChild.js', import.meta.url)), [], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  let stopping = false;
  let ready = false;
  let rejectStartup;
  const startup = new Promise((resolve, reject) => {
    rejectStartup = reject;
    child.once('message', (message) => {
      if (!Number.isInteger(message?.port) || message.port < 1 || message.port > 65535) {
        reject(new Error('Raster service returned an invalid listening port'));
        return;
      }
      ready = true;
      resolve(message.port);
    });
  });
  const fail = (error) => {
    if (stopping) return;
    if (ready) {
      if (onUnexpectedExit) onUnexpectedExit(error);
      else console.error(error);
    } else rejectStartup(error);
  };
  child.on('error', fail);
  child.on('exit', (code, signal) => {
    fail(new Error(`Raster service exited (code=${code}, signal=${signal})`));
  });

  const stop = async () => {
    stopping = true;
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {
      await exited;
    } finally {
      clearTimeout(timeout);
    }
  };

  let timeout;
  try {
    child.send({ rasterRoot });
    const port = await Promise.race([
      startup,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Raster service startup timed out')), 10_000);
      }),
    ]);
    return { router: createRasterProxy(port), stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

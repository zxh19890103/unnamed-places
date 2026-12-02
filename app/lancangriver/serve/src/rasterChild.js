import './env.js';
import express from 'express';
import { createRasterRouter } from './routes/raster.js';

let server;
let shuttingDown = false;

process.once('message', ({ rasterRoot }) => {
  const app = express();
  app.use(createRasterRouter(rasterRoot ? { raster: { rasterRoot } } : {}));
  server = app.listen(0, '127.0.0.1', () => {
    process.send({ port: server.address().port });
  });
  server.on('error', (error) => {
    console.error('Raster service failed:', error);
    process.exit(1);
  });
});

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!server) process.exit(0);
  server.close(() => process.exit(0));
  server.closeAllConnections();
}

process.on('SIGTERM', shutdown);
process.on('disconnect', shutdown);

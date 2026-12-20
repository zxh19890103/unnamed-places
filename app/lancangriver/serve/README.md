# Lancangriver Service (`serve`)

Express service for health checks, vector and highway vector tile queries, raster (satellite/DEM) tile fetch + cache, reverse geocoding, local photo/video metadata, and vector ingest jobs.

## Prerequisites

- Node.js 18+
- npm
- Optional for `/vector`: Postgres/PostGIS running and populated with `public.vector_features`
- Optional for DEM endpoints: OpenTopography API key

## Install

From `app/lancangriver/serve`:

```bash
npm install
```

## Run

From `app/lancangriver/serve`:

```bash
npm run dev
```

Development mode reloads the service when files under `src/` change and retries
after a crash with a one-second delay. Stop it with Ctrl+C. `npm start` runs the
service without the development watcher or automatic retries.

The main API listens on port `4050` by default. The same service also starts a
loopback-only photo listener at `http://localhost:4051`; the client uses it for
photo requests. Existing `/photos` routes remain available on the main API.
Both listeners must start successfully: if either port is unavailable, the service
reports the error and shuts down. Stop the service to close both listeners.

The service starts a supervised raster child process on a private loopback port and
proxies `/raster` requests to it. The public API and tile cache locations remain
unchanged. If the child exits unexpectedly, the service shuts down with an error;
development mode retries automatically, while `npm start` requires a manual
restart. Stopping the service also stops the child.

For an uncached satellite tile, the raster service requests scale 4 and falls
back to scale 2, then scale 1, only when the preceding request returns 404.
The first successful image is cached under the existing tile path; other errors
are reported without retrying at a different scale. Existing cached tiles are
reused as-is.

One-shot vector ingest job by canonical zoom-12 key:

```bash
npm run osm:ingest:job -- --key 12/3456/1523
```

Use Overture Maps instead of Overpass for ingest:

```bash
pip install overturemaps
export VECTOR_INGEST_SOURCE=overture
npm run osm:ingest:job -- --key 12/3456/1523
```

Queue only (do not ingest immediately):

```bash
npm run osm:ingest:job -- --key 12/3456/1523 --enqueue-only
```

Run a highways-only ingest job for the same canonical z12 key:

```bash
npm run osm:ingest:highways:job -- --key 12/3456/1523
```

## Migrations

From `app/lancangriver/serve`:

```bash
export DATABASE_URL='postgres://lancangriver:lancangriver_dev_password@localhost:5432/lancangriver'
npm run migrate:db
```

This applies SQL files in `src/sql/migrations/` and creates the service tables and indexes, including `public.vector_features` and `public.z12geoinfo`.

## Environment Variables

- `PORT`: main service port (default `4050`); must not conflict with photo port `4051`
- `DATABASE_URL`: required for `/vector` (example: `postgres://user:pass@localhost:5432/lancangriver`)
- `OPENTOPOGRAPHY_API_KEY` or `OPEN_TOPOGRAPHY_API_KEY`: required for DEM tile download
- `VECTOR_INGEST_SOURCE` (optional): `osm` (default) or `overture`
- `OSM_OVERPASS_ENDPOINT` (optional): override Overpass API endpoint for OSM ingest jobs
- `CESIUM_ION_ACCESS_TOKEN` or `CESIUM_ACCESS_TOKEN` (optional): used by the Cesium reverse geocode route
- `CESIUM_REVERSE_GEOCODE_ENDPOINT` (optional): override the Cesium reverse geocode endpoint
- `NOMINATIM_REVERSE_ENDPOINT` (optional): override the Nominatim reverse geocoding endpoint
- `NOMINATIM_USER_AGENT` (optional): set a custom user agent for Nominatim requests
- `OVERTUREMAPS_CMD` (optional): override overture CLI command (default `overturemaps`)
- `OVERTURE_ALLOW_PARTIAL` (optional): `true` (default) allows building-only ingest if water fetch fails; set `false` to fail job on water fetch errors
- `OVERTURE_WATER_INLAND_ONLY` (optional): `true` to exclude ocean/sea water features
- `OVERTURE_WATER_POLYGONS_ONLY` (optional): `true` to keep only Polygon/MultiPolygon water geometries
- `OVERTURE_USE_STAC` (optional): `true` (default). Set `false` to always use `--no-stac` for direct dataset access.
- `OVERTURE_STAC_FALLBACK_TO_NO_STAC` (optional): `true` (default) retries once with `--no-stac` when STAC index access fails.
- `OVERTURE_RELEASE` (optional): pin a specific release version (for example `2026-07-22.0`).
- `OVERTURE_CONNECT_TIMEOUT` (optional): CLI connect timeout in seconds (default `20`).
- `OVERTURE_REQUEST_TIMEOUT` (optional): CLI request timeout in seconds (default `120`).
- `OVERTURE_DOWNLOAD_RETRIES` (optional): retry count for retryable network/STAC failures (default `1`).
- `OVERTURE_DOWNLOAD_RETRY_DELAY_MS` (optional): delay between retries in milliseconds (default `1500`).
- `SATELLITE_URL_TEMPLATE` (optional): override Google satellite URL template
- `OPENTOPOGRAPHY_URL_TEMPLATE` (optional): override DEM URL template

## Photo folders

- `GET /photos/directories[?path=...&offset=0]` returns canonical `path`, allowed
  `roots`, `parent`, directory-only `directories`, and `nextOffset`. Listings are
  sorted and paginated at 100 directories. Each entry's `hasVisibleSubfolders`
  indicates whether it has a non-dot-prefixed directory child, or is `null` if
  the entry cannot be inspected. Symlinks are omitted, and canonical paths
  outside the allowed locations are rejected.
- `GET /photos/geotagged?root=...&recursive=true` scans nested folders with bounded
  metadata concurrency, skips symlinks, and returns `photos`, up to 50 `warnings`,
  and the full `warningCount`. The response includes geotagged MP4 records with
  `mediaType: "video"` and GPS/capture metadata. Omitting `recursive=true` preserves
  shallow scanning and the response shape. Client disconnection cancels further scan work.
- `GET /photos/thumb/:id` extracts and caches an MP4 thumbnail from the one-second
  frame. `GET /photos/original/:id` streams MP4 with `video/mp4` and byte-range
  support; image response behavior remains unchanged.
- For browsers that cannot decode an original MP4, `POST /photos/compatible/:id`
  prepares an H.264/AAC MP4 and `GET /photos/compatible/:id` streams the prepared
  file with byte-range support. Conversion is limited to two concurrent jobs per
  photo router and is cancelled when all waiting clients disconnect. The first
  preparation can take time and disk space; completed versions are cached in
  `.photos/video/` and regenerated when the source changes. The source is never
  modified. Conversion has a 30-minute limit; requests beyond the concurrency
  limit return 503. Old cached versions can be removed when no longer needed.
- Each scanned photo also includes `captureTimeLocal` (`HH:mm:ss` or `null`), read
  from the original EXIF `DateTimeOriginal` camera clock without timezone conversion.
  `captureDateTimeLocal` retains the full local date and time, and `captureOffset`
  contains `OffsetTimeOriginal` when available. The existing `takenAt` field is unchanged.
- Missing or unreadable selected roots return an error. Unreadable nested
  directories and unreadable image/video metadata generate warnings while valid
  media continues loading. Videos without GPS are skipped. Source files are never modified.
- Photo scans and the EXIF endpoint parse in-memory buffers after Node closes the
  source file, avoiding parser-owned file handles leaking when metadata is corrupt.
- MP4 metadata extraction and thumbnail generation use `ffmpeg-static`. This
  package is GPL-3.0-or-later; review its bundled license and distribution
  obligations when packaging the application.

Browser directory browsing defaults to the current user's home directory. Optional
`PHOTO_BROWSE_ROOTS` is a nonempty JSON array of existing absolute paths, for example
`["/Users/example","/Volumes/Photos"]`. This controls browsing locations, not the
saved photo source selection. Restart the service after changing configuration.

The new browse route accepts loopback clients with a localhost/loopback Host and
trusted Origin only. Default origins are `http://localhost:5173`,
`http://127.0.0.1:5173`, and their port-5174 equivalents. Optional
`PHOTO_BROWSE_ORIGINS` replaces this list with comma-separated exact origins.
Non-browser local clients without an Origin header are also accepted.

This remains a local-only photo workflow. Existing photo image/EXIF endpoints are
not a complete filesystem access sandbox and retain their existing behavior;
do not expose the service to untrusted networks. OS access permissions still
apply, including macOS Files and Folders permissions for Documents and Desktop.

## Prefetch Tiles

```bash
export OPENTOPOGRAPHY_API_KEY='YOUR_KEY'
npm run prefetch:tiles -- --bbox 99.0,21.0,101.5,23.0 --zoom 11 --concurrency 6
```

Optional flags:

- `--root <dir>`
- `--skip-satellite`
- `--skip-dem`
- `--force`

## Test

```bash
npm test
```

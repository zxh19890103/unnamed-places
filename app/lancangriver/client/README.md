# Lancangriver Client (`client`)

Browser client for exploring Lancangriver map, terrain, imagery, and vector data.

## Tech Stack

- Vite for development, bundling, and multiple HTML entry points.
- TypeScript with ES modules.
- React 19 for application and interface UI.
- Three.js for the 3D globe, terrain tiles, materials, and scene controls.
- Leaflet for the flat map view and map interactions.
- Vitest for unit tests.
- Tailwind CSS and the Tailwind Vite plugin for utility styling.
- Radix UI primitives for tabs, tooltips, and icons.
- `@mapbox/vector-tile` and `pbf` for decoding vector tile data.
- `lil-gui` for development controls and diagnostics.
- `suncalc` and `tz-lookup` for sun and timezone calculations.
- `clsx` for composing UI class names.

## Prerequisites

- Node.js 18+
- npm
- Service running (main API: `http://localhost:4050`; photos: `http://localhost:4051`);
  see the [service README](../serve/README.md) for setup.

Run the following client commands from `app/lancangriver/client`.

## Install

```bash
npm install
```

## Run (Dev)

```bash
npm run dev
```

For Electron development, run `npm run dev` from the repository root to start
the client, service, and Electron together. Electron waits up to 15 seconds for
the client at `http://localhost:5173` before reporting a startup error.
`npm start` and `npm run dev:electron` require the client to be started separately.
If using a different client URL, set `ELECTRON_RENDERER_URL` when launching Electron.

## Build

```bash
npm run build
```

## Typecheck and Test

```bash
npm run typecheck
npm test
```

## Pages and navigation

Electron's native **Menu** provides Home, Photos, Jobs, Create Jobs, Settings, and
About as separate entries. The production build includes these pages with relative
assets for packaged Electron.
The standalone `/about` page introduces the app, its features, and its technology.
For terrain debugging, open `/terrain-seams` on the Vite dev server with the local
raster service running. It renders the terrain grid independently, with coordinate
inputs, wireframe and stitching toggles, and measured edge gaps before and after stitching.
Unloaded or failed DEM tiles are excluded from those measurements. Shading and
satellite imagery boundaries are not corrected by terrain-height stitching.

## Knowledge guides

Feature-specific behavior, configuration, and implementation details live in
[`docs/knowledge/`](./docs/knowledge/). Add or update the relevant guide as features
grow; keep this README focused on client-wide setup and navigation.

### PhotoView and settings

| Topic | Guide |
| --- | --- |
| Page modules and responsibilities | [PhotoView architecture](./docs/knowledge/photoview-architecture.md) |
| Default terrain, curated destinations, descriptions, and startup camera | [Exploration](./docs/knowledge/exploration.md) |
| Terrain and cloud color preview | [Solar color tuning](./docs/knowledge/solar-color-tuning.md) |
| Candidate weather APIs and scene considerations | [Scene weather](./docs/knowledge/scene-weather.md) |
| Folder selection, saved sources, and OS permissions | [Photo settings](./docs/knowledge/photo-settings.md) |
| YouTube source preferences and journey audio | [Background music](./docs/knowledge/background-music.md) |
| Ground photo cards, selection, scene controls, and daylight colors | [Scene photos](./docs/knowledge/scene-photos.md) |
| Hover, grouped thumbnails, and touch choosers | [Marker previews](./docs/knowledge/marker-previews.md) |
| Original-photo collections and snapshots | [Photo modal](./docs/knowledge/photo-modal.md) |
| Camera Buddy markers, grouping, tiles, and OSM vectors | [Photo modal map](./docs/knowledge/photo-map.md) |
| Map-based moments, sequence links, and stacks inside the modal | [Modal journey panel](./docs/knowledge/modal-journey.md) |
| Daylight glows, calendar navigation, density, and selection indicators | [Filmstrip timeline](./docs/knowledge/filmstrip-timeline.md) |
| A2 PNG capture, cancellation, and printing | [Print export](./docs/knowledge/print-export.md) |

### Animated 3D Photo Journey

This playback feature is separate from the original-photo modal's journey panel.

| Topic | Guide |
| --- | --- |
| Starting, playback controls, interruptions, and marker highlights | [Journey playback](./docs/knowledge/journey-playback.md) |
| Visits, cross-location seeks, direction, distance, and map phases | [Journey navigation](./docs/knowledge/journey-navigation.md) |
| Capture clock, gap labels, addresses, and current-photo preview | [Journey presentation](./docs/knowledge/journey-presentation.md) |
| First-person camera, height presets, and photo-time sunlight | [Journey camera](./docs/knowledge/journey-camera.md) |

### Developer references

- [Photo-chip LOD design](./docs/photochips-lod.md)
- [Repository overview](../../../README.md)

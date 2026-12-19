# PhotoView architecture

[`src/photoview-in-3d/App.tsx`](../../src/photoview-in-3d/App.tsx) composes the page and coordinates
the photo modal and export. `usePhotoJourney.ts` manages journey and photo selection.
The `viewer/` folder contains the 3D viewer and the `usePhotoViewer.ts` hook,
which owns viewer setup, photo event subscriptions, and cleanup.

The `controls/` folder contains the map controls, photo actions, map windows,
OSM job action, and capture-time legend; layer visibility state stays with the
map controls.
The photo modal and its filmstrip, timeline, and viewport are grouped in
`photo-modal/`. Its map panel, layers, markers, and shared map utilities are
grouped in `photo-map/`.
Shared photo-time and daylight utilities are grouped in `photo-utils/`.
The 3D vector-layer builders and labels are grouped in `vectors/`. Terrain
tiles, DEM processing, imagery atlases, and the OSM mask and SDF are grouped in
`terrain/`; shared shader utilities remain in the page directory.
The 3D photo manager and its marker-color helper are grouped in `photos/`.
Sky, cloud, and solar modules are grouped in `environment/`.
The sky sphere encloses the terrain's horizontal and displaced elevation bounds,
including any larger bounds introduced by terrain LOD.
Animated 3D Photo Journey playback lives in the isolated `photo-tour/` folder;
it is separate from the original-photo modal's `photo-journey/` map panel.

[Back to client README](../../README.md)

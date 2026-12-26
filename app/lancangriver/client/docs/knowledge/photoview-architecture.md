# PhotoView architecture

[`src/photoview-in-3d/App.tsx`](../../src/photoview-in-3d/App.tsx) composes the page and coordinates
the photo modal and export. `usePhotoJourney.ts` manages journey and photo selection.
The `viewer/` folder contains the 3D viewer and the `usePhotoViewer.ts` hook,
which owns viewer setup, photo event subscriptions, and cleanup.

The `controls/` folder contains the map controls, photo actions, map windows,
OSM job action, and capture-time legend; layer visibility state stays with the
map controls.
In the 3D Layers menu, Roads and Waterways each have independent Off, Labels,
and Labels + lines modes. Both default to Off; the selected modes remain active
when the scene location changes. Natural water and Places retain their switches.
The photo modal and its filmstrip, timeline, and viewport are grouped in
`photo-modal/`. Its map panel, layers, markers, and shared map utilities are
grouped in `photo-map/`.
Shared photo-time and daylight utilities are grouped in `photo-utils/`.
The 3D vector-layer builders and labels are grouped in `vectors/`. Terrain
tiles, DEM processing, imagery atlases, and the OSM mask and SDF are grouped in
`terrain/`; shared shader utilities remain in the page directory.
The 3D photo manager and its marker-color helper are grouped in `photos/`.
Sky, cloud, and solar modules are grouped in `environment/`.
The Layers menu provides manual Sunny and Overcast weather modes; see
[Scene weather](./scene-weather.md) for their rendering behavior.
At sunrise and sunset, horizon and haze colors transition from warm toward the
sun to cool opposite it; the directional effect fades outside twilight. The
separate sun glow remains unchanged.
The moon uses SunCalc's position and illumination for the current-time or photo
sunlight instant and location. In the default stylized daytime mode it uses
today's local date at the default time; the stylized sun is not astronomical.
The moon is hidden below the horizon and does not illuminate the terrain.
The decorative star field is fixed to the sky and fades in as the sun drops
between approximately 2 and 12 degrees below the horizon. Stars are masked by
the moon's disc and remain behind clouds and terrain.
The sky sphere is sized from the 5x5 core terrain's horizontal and displaced
elevation bounds, including any larger core bounds introduced by terrain LOD.
The outer ring of the loaded 7x7 grid and cloud bounds do not enlarge the sky.
The sky renders before terrain and writes depth, so terrain and clouds beyond
the sky dome are occluded.
Atlas cloud placement spans 2x the 5x5 core terrain bounds in each horizontal
dimension, with cloud count scaled by the footprint area (up to its existing
80-sprite cap).
The viewer defaults to atlas cloud sprites from
[`environment/clouds.ts`](../../src/photoview-in-3d/environment/clouds.ts); set
`CLOUD_MODE` in [`viewer/_viewer.ts`](../../src/photoview-in-3d/viewer/_viewer.ts)
to `'procedural'` to use the existing cloud
system instead. The Clouds toggle controls either mode; no tuning panel is added.
Atlas clouds cover the terrain's XZ bounds with a 25% margin, sit 800 m above
the terrain DEM median, and have widths of 0.5–1.5 km. Cloud scene Y is fixed
at 800 m in DEM-normalized terrain coordinates, rather than at a fixed
sea-level altitude. Their seeded count
scales at ten clouds per 25 square kilometers, capped at 80, with opacity 0.9.
They rebuild when core terrain bounds grow without changing the sky enclosure.
The viewer's texture loader tracks atlas loading for exports. Procedural terrain
cloud shadows are disabled in atlas mode because they do not match the sprites.
Atlas sprites multiply their texture colors by a solar tint (75% direct sunlight,
25% ambient sky color), refreshed before rendering to follow daylight changes.
Sprite tone mapping stays disabled; terrain tone mapping and exposure remain unchanged.
Animated 3D Photo Journey playback lives in the isolated `photo-tour/` folder;
it is separate from the original-photo modal's `photo-journey/` map panel.

[Back to client README](../../README.md)

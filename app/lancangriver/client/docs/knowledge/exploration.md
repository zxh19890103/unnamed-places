# Default terrain and curated exploration

Without an explicit `initialChip`, the terrain view starts on the forested slopes
near Baihualing in Yunnan's Gaoligong Mountains at `25.3000, 98.7900`.
This does not select a photo chip.
The **Explore locations** popover in the bottom map controls lists the ordered destinations in
[`_exploreLocations.ts`](../../src/photoview-in-3d/_exploreLocations.ts). Add an
`{ lat, lng, label, description }` entry to that list to offer another destination; its first
entry also defines the default startup location. Labels are displayed directly
without reverse-geocoding requests. The current curated destination is highlighted;
selecting a destination closes the popover.
Each destination requires a non-empty English description, stored locally
alongside its coordinates and label without a description lookup.

The bottom-right information panel shows the default destination at startup
and updates when a curated exploration button is selected. Photo-chip navigation
and successful current-location navigation clear it, even at matching coordinates;
closing a photo chip does not restore it until a curated destination is selected.
It is hidden during Photo Journeys (including minimized playback), the
original-photo modal, and PNG export, returning only if the curated selection
remains eligible. The responsive panel shares a non-overlapping stack with errors
and scrolls when its text exceeds the available space.

The buttons preserve the current camera view and auto-rotation state when
switching destinations. Returning to the default destination restores the
initial camera distance while preserving its direction. They are hidden during
Photo Journeys, the original-photo modal, and PNG export.

## Startup camera

The initial camera starts 4,500 scene meters from the origin at a 26-degree
elevation angle. These startup settings are separate from the unchanged
3,800-meter / 45-degree defaults used by **Reset camera**.
`INITIAL_CAMERA_AUTO_ROTATE` in `viewer/_cameraSettings.ts` enables orbit rotation
for the initial scene, unless reduced motion is preferred.
`INITIAL_CAMERA_AUTO_ROTATE_SPEED` sets its speed to `0.3`, 15% of Three.js's
default speed of `2`. **Auto rotation** in the bottom map controls toggles this
camera rotation in both Orbit and Map modes. Resetting the camera, opening a
photo location, or using current-location navigation turns it off.

[Back to client README](../../README.md)

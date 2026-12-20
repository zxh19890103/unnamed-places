# Photos and controls in the 3D scene

## Selection and ground photo cards

In the 3D photo view, clicking a still-photo timeline thumbnail selects its photo-location
marker without loading the original when photos are hidden. When a photo is
shown or loading, a thumbnail click switches to that photo instead; clicking
the same photo keeps it shown or loading without restarting. Clicking a marker selects it and shows its
original photo. Selecting a video from the timeline or clicking its marker
creates a horizontal, north-up video card and starts playback with sound. If the
browser blocks autoplay, use the **Play video with sound** button. The left-side
media visibility button shows or hides the selected marker's photo or video, and
is disabled when no marker is selected. Showing a media item renders a horizontal,
north-up card centered at its GPS location. Photos preserve their image aspect ratio;
videos use their encoded frame dimensions. The card's base dimensions use a
128-metre image height, with a GLSL 1-metre white border and rounded corners
with a 4-metre outer radius (clamped for narrow images). The full card, including
the border and corners, is uniformly scaled when first displayed to fit within
60% of the viewport width and height at the current camera distance.
The scaled footprint is included in terrain clearance.
It is lifted above a conservative maximum terrain
height beneath its footprint, including neighboring terrain vertices, and updates
its clearance when terrain detail changes. On slopes it can float above lower
ground. It is not a georeferenced aerial overlay.

Selecting a timeline thumbnail leaves the camera unchanged if its marker is on
the 3D canvas; otherwise, the camera and target move together to center the
marker without changing the viewing direction or distance. The move, Reset
camera, and Focus photo use a 700 ms eased transition. Dragging or zooming
interrupts camera movement, and a new camera action starts from the current view.
Marker selection and
showing the photo otherwise leave the camera unchanged. Opening a photo location
starts at the same 45-degree, 3,800-metre view as Reset camera.
The "Focus photo" toolbar action explicitly moves
above a displayed card to a north-up, nearly vertical view, preserving the
card's world size and adjusting the camera distance to fit the full card within
60% of the viewport width and height, regardless of prior zoom adjustments with
Orbit or Map controls. It is disabled while loading or when no card is visible.
Without focusing, a ground photo may appear tilted or partly off-screen.
After display, the card's world size stays fixed: later zooming changes its
screen size normally. Both Orbit and Map controls target the card when focused.
Later terrain updates do not rescale the card or refocus the camera.
Selecting a different timeline thumbnail replaces the displayed or loading media
while preserving the visibility mode. Clicking another marker replaces the card;
clicking the same photo keeps its displayed card, while selecting the same video
restarts playback. Clicking the photo or its border keeps it visible;
photo-location markers render over terrain, but the displayed card covers them.
Covered markers do not intercept photo clicks; markers outside the card or
visible through its transparent rounded corners remain clickable.

## Dismissal and loading

Clicking another visible marker replaces the card. Clicking elsewhere on the 3D canvas,
including empty sky or a transparent rounded corner, hides the card without
moving the camera or clearing the marker selection. Dragging and clicking other
UI controls do not hide it. Closing or changing the selected location clears the
selection and removes the card. Hiding invalidates pending media loads, so late-loading content cannot reappear.
Image/video loading errors are displayed on the page and leave the marker selected
for retry. The card waits for terrain
elevation data before becoming visible.
A ground photo fades and scales from 90% to its full size over 250 ms when
shown, and reverses the effect when hidden. The full-size footprint determines
terrain clearance throughout. Closing a location removes its photo immediately.
Reduced-motion preferences make camera and photo transitions instant.
A non-blocking loading indicator appears at the top center until
the selected card is first visible, including terrain preparation. It clears on
failure, dismissal, or location changes. Superseded image loads cannot clear
the indicator for a newer selection.

## Toolbars, terrain picking, and clouds

The left-side PhotoView toolbar provides icon buttons for the current location,
showing or hiding and focusing the displayed media, original photos, PNG export, the photo map, and
creating OSM jobs. Hover or focus an available button to see its label.

The **Current local-time sunlight** sun button uses the current instant and
scene location to calculate the sun position. While selected, it refreshes once
per minute and when the scene location changes. Its label shows the current
local clock at that location as `HH:mm D/M`, even if photo-time sunlight
temporarily overrides the scene lighting. Select it again to restore the
approximate default lighting at 13:40. The calculation uses the actual instant,
regardless of the browser's timezone; the scene's lighting is an approximation.
The button is disabled during Photo Journey, where photo-time sunlight can
temporarily override it.

The bottom toolbar's **Reset camera** restores the startup view over the current
terrain grid: 3,800 scene meters from its center at a 45-degree elevation angle,
looking north. It preserves the current location, selected photo, layer visibility,
and Orbit/Map control mode.

The top-left mini-map follows clicks on the 3D terrain. Terrain picking excludes
debug helpers; clicks that miss the terrain leave the map and marker unchanged.
Click coordinates use the same tile-center geographic origin as terrain and photo
markers, rather than the requested chip location. Picking still intersects the
CPU mesh, not the elevation displaced by the terrain shader.

The Clouds ON/OFF control preserves your preference across terrain reloads.
Clouds are created only after the current terrain is ready and clouds are enabled;
repeated clicks apply the latest preference without recreating an existing system.

## Daylight marker colors

In `/photoview-in-3d`, photo marker centers follow a rainbow from local sunrise
to sunset, calculated from each photo's capture date and coordinates. The EXIF
timezone offset is used when present; otherwise the timezone is estimated from
the location. Slate blue marks photos outside daylight, while gray marks missing
or invalid data and dates without sunrise or sunset, including polar day/night.
Timezone estimates assume the camera clock matched the photo location; daylight
saving transitions can make some local times ambiguous or nonexistent.

[Marker previews](./marker-previews.md) | [Original-photo modal](./photo-modal.md) |
[Client README](../../README.md)
